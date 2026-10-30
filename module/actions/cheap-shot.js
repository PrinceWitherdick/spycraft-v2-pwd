import { appendControls, flagState, postNote } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { CHEAP_SHOT, CHEAP_SHOT_STATUSES, CHEAP_SHOT_WEAKNESSES, cheapShotDc, cheapShotStatus } from "../rules/conditions.js";
import { SYSTEM_ID } from "../system-id.js";
import { sceneEpoch } from "./check-results.js";
import { addStatus, removeStatuses } from "./conditions.js";
import { registerSaveConsequence } from "./damage.js";
import { shownName } from "./scene.js";

/**
 * Cheap Shot (p357). A hit leaves its target with the weakness the attacker picked: −2 with checks keyed to one
 * attribute, or −10 ft. Speed. It lasts the scene, or until a Fortitude save at DC 20, 2 lower for each minute since,
 * tried once a minute. A character suffers only 1 Cheap Shot a scene.
 *
 * Flags: an actor's `cheapShot` ({scene, at, tried}): the scene count and game time it landed, and the last try at
 * the save. A note's `cheapShot` ({actor}) carries the save's button.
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
 * Land a Cheap Shot on its target: the weakness's status, unless one already landed this scene, and a card with the
 * Fortitude save that shakes it off. Whoever applies the hit, which is the GC or the target's owner.
 * @param {Actor} actor The target.
 * @param {string} weakness One of CHEAP_SHOT_WEAKNESSES.
 * @param {string} [attacker] The attacker's name, for the card.
 */
export async function landCheapShot(actor, weakness, attacker = "") {
	if (!actor || !CHEAP_SHOT_WEAKNESSES.includes(weakness)) return;
	const name = shownName(actor);
	if (cheapShotThisScene(actor)) {
		await postNote(actor, t("spycraft.cheapShot.already", { name }));
		return;
	}
	await addStatus(actor, cheapShotStatus(weakness));
	await actor.setFlag(SYSTEM_ID, KEY, { scene: sceneNumber(), at: game.time.worldTime, tried: null });
	const what = weakness === "speed" ? t("spycraft.cheapShot.speed", { feet: -CHEAP_SHOT.speed })
		: t("spycraft.cheapShot.checks", { value: CHEAP_SHOT.checks, attribute: t(`spycraft.attributes.${weakness}`) });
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
