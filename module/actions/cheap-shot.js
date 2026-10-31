import { appendControls, flagState, postNote } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { CHEAP_SHOT, CHEAP_SHOT_STATUSES, CHEAP_SHOT_WEAKNESSES, cheapShotDc, cheapShotStatus } from "../rules/conditions.js";
import { SYSTEM_ID } from "../system-id.js";
import { sceneEpoch } from "./check-results.js";
import { addStatusWithAdds, removeStatuses } from "./conditions.js";
import { cheapShotAdds, cheapShotRefusal, cheapShotTotal } from "../rules/hit-triggers.js";
import { registerSaveConsequence } from "./damage.js";
import { shownName } from "./scene.js";

/**
 * Cheap Shot (p357). A hit leaves its target with the weakness the attacker picked: −2 with checks keyed to one
 * attribute, or −10 ft. Speed. It lasts the scene, or until a Fortitude save at DC 20, 2 lower for each minute since,
 * tried once a minute. A character suffers only 1 Cheap Shot a scene.
 *
 * Since M65 an attacker's feats may double it with an unarmed attack (Submission Basics), worsen it against a vulnerable
 * target (Crippling Strike), or land another this scene with a different penalty (Submission Supremacy; p190, p196):
 * the status carries the extra in its `adds` flag. One save shakes off every Cheap Shot held, at the DC the latest
 * leaves.
 *
 * Flags: an actor's `cheapShot` ({scene, at, tried, weaknesses}): the scene count and game time the latest landed,
 * the last try at the save, and the weaknesses landed this scene. A note's `cheapShot` ({actor}) carries the save's
 * button.
 */

/** The actor's and the note's flag, and the save's consequence type. */
const KEY = "cheapShot";

/** The scene the world is in, as End Scene counts them. */
const sceneNumber = () => Number(sceneEpoch());

/**
 * Whether a character has already suffered a Cheap Shot this scene (p357).
 * @param {Actor} actor
 * @returns {boolean}
 */
export const cheapShotThisScene = (actor) => actor?.getFlag(SYSTEM_ID, KEY)?.scene === sceneNumber();

/**
 * The weaknesses Cheap Shots have landed on a character this scene.
 * @param {Actor} actor
 * @returns {string[]}
 */
const landedThisScene = (actor) => {
	const state = actor?.getFlag(SYSTEM_ID, KEY);
	if (state?.scene !== sceneNumber()) return [];
	// A flag from before M65 knew only that one had landed.
	return state.weaknesses ?? ["?"];
};

/**
 * Land a Cheap Shot on its target: the weakness's status, unless one already landed this scene, and a card with the
 * Fortitude save that shakes it off. Whoever applies the hit, which is the GC or the target's owner.
 * @param {Actor} actor The target.
 * @param {string} weakness One of CHEAP_SHOT_WEAKNESSES.
 * @param {string} [attacker] The attacker's name, for the card.
 * @param {object} [options] What the attacker's feats do to it (M65).
 * @param {boolean} [options.doubled=false] Submission Basics with an unarmed attack doubles its penalty (p190).
 * @param {boolean} [options.crippling=false] Crippling Strike against a vulnerable target: −1 or −5 ft. more (p196).
 * @param {boolean} [options.repeat=false] Submission Supremacy: another this scene, with a different penalty (p190).
 */
export async function landCheapShot(actor, weakness, attacker = "", { doubled = false, crippling = false, repeat = false } = {}) {
	if (!actor || !CHEAP_SHOT_WEAKNESSES.includes(weakness)) return;
	const name = shownName(actor);
	const landed = landedThisScene(actor);
	const refusal = cheapShotRefusal(landed, weakness, repeat);
	if (refusal) {
		await postNote(actor, t(refusal === "already" ? "spycraft.cheapShot.already" : "spycraft.cheapShot.sameWeakness", { name }));
		return;
	}
	const adds = cheapShotAdds(weakness, { doubled, crippling });
	await Promise.all([
		addStatusWithAdds(actor, cheapShotStatus(weakness), adds),
		actor.setFlag(SYSTEM_ID, KEY, { scene: sceneNumber(), at: game.time.worldTime, tried: null, weaknesses: [...landed, weakness] })
	]);
	const total = cheapShotTotal(weakness, adds);
	const what = weakness === "speed" ? t("spycraft.cheapShot.speed", { feet: -total })
		: t("spycraft.cheapShot.checks", { value: total, attribute: t(`spycraft.attributes.${weakness}`) });
	await postNote(actor, t("spycraft.cheapShot.landed", { name, attacker: attacker || t("spycraft.cheapShot.someone"), what, dc: CHEAP_SHOT.dc }),
		{ flags: { [KEY]: { actor: actor.uuid } } });
}

/**
 * Whether the character still suffers a Cheap Shot.
 * @param {Actor} actor
 * @returns {boolean}
 */
const suffering = (actor) => CHEAP_SHOT_STATUSES.some((id) => actor?.statuses?.has(id));

/**
 * Roll the Fortitude save against a Cheap Shot, at most once a minute of game time (p357).
 * @param {Actor} actor
 */
export async function rollCheapShotSave(actor) {
	if (!suffering(actor)) return warn("spycraft.cheapShot.gone", { name: actor.name });
	const state = actor.getFlag(SYSTEM_ID, KEY) ?? {};
	const now = game.time.worldTime;
	if (state.tried != null && now - state.tried < 60) return warn("spycraft.cheapShot.notYet", { name: actor.name });
	await actor.setFlag(SYSTEM_ID, KEY, { ...state, tried: now });
	const { rollSave } = await import("./save.js");
	return rollSave(actor, CHEAP_SHOT.save, {
		dc: cheapShotDc(now - (state.at ?? now)), reason: t("spycraft.cheapShot.reason"), consequence: { type: KEY, onSuccess: true }
	});
}

/**
 * The save's Apply: passing ends the Cheap Shot.
 * @param {Actor} actor
 * @param {object} _consequence
 * @param {{message: ChatMessage, lines: string[]}} context
 */
async function resolveCheapShot(actor, _consequence, { message, lines }) {
	if (!cardOutcome(cardState(message)).success) {
		lines.push(t("spycraft.cheapShot.still", { name: shownName(actor) }));
		return;
	}
	await removeStatuses(actor, [...CHEAP_SHOT_STATUSES]);
	lines.push(t("spycraft.cheapShot.shaken", { name: shownName(actor) }));
}

/**
 * The card's save button, for the target's owners while the Cheap Shot lasts.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCard(message, html) {
	const state = flagState(message, KEY);
	const actor = state ? fromUuidSync(state.actor) : null;
	if (!actor?.isOwner || !suffering(actor)) return;
	appendControls(html, [{ action: "save", icon: "fa-solid fa-shield-heart", label: t("spycraft.cheapShot.button") }],
		"cheapShotAction", () => rollCheapShotSave(actor));
}

/** Hook up the card's button and the save's Apply. */
export function registerCheapShot() {
	registerSaveConsequence(KEY, resolveCheapShot);
	Hooks.on("renderChatMessageHTML", activateCard);
}
