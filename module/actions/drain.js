import { appendControls, flagState, postNote, postNotes } from "../chat/cards.js";
import { MISSION_END_ORDER, registerMissionEnd } from "./mission-steps.js";
import { cardState } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { keyedQueue } from "../queries.js";
import { cardOutcome } from "../rules/check-card.js";
import { DRAIN_RECOVERY, drainRecoveryDc, drainRoom, restoredQualities } from "../rules/drain.js";
import { MAX_GRADE } from "../rules/npc-tables.js";
import { NPC_QUALITIES, activeQualities } from "../rules/npc-qualities.js";
import { SYSTEM_ID } from "../system-id.js";
import { addStatus, ownStatuses, removeStatuses } from "./conditions.js";
import { actorsInPlay, shownName } from "./scene.js";

/**
 * The drained condition in play (p342–343; the rules are in module/rules/drain.js):
 * - the drained status and the levels drained move together: the status arriving (a stress threshold, Table 5.8, or a
 *   hand on the token HUD or a sheet's conditions) drains the first level, and taking it off by hand gives every level
 *   back;
 * - each later drain takes another, the status held already (drainAgain): a failed stress save, a contagion;
 * - an NPC sheet's "Drain a level" does it by hand: a special NPC's Threat Level, or a standard NPC's grades and a
 *   quality the GC picks. An agent has no such button: their drains are rare enough to go by the status alone;
 * - at a mission's end, a card for each drained character rolls Resolve (Wis) at DC 15 + 5 a level, and success
 *   recovers the latest level.
 *
 * Flags: a recovery card's `drainRecovery` ({actor, dc, rolled, recovered}); a recovery check's `drainRecovery`
 * ({note}).
 */

/** The status, and the flag on recovery cards and their checks. */
const STATUS = "drained";
const FLAG = "drainRecovery";

/** Drains run one after another for each character, so two at once (a save and a contagion) each take a level. */
const drains = keyedQueue();

/** @param {Actor} actor @returns {boolean} A standard NPC or animal: grades and a quality, not levels (p343). */
const standardCharacter = (actor) => actor.type === "npc" && !actor.system.special;

/**
 * How many more levels a drain may take from a character: never below Level 1 (p343). A standard character has no
 * levels, so its grades bottom out instead.
 * @param {Actor} actor
 * @returns {number}
 */
function roomFor(actor) {
	const system = actor.system;
	if (actor.type === "agent") return drainRoom(system.drain?.recorded ?? system.advancement.length, system.drained);
	if (standardCharacter(actor)) return drainRoom(MAX_GRADE, system.drained);
	// A special NPC's Career Level is already the drained Threat Level.
	return drainRoom(system.careerLevel ?? 1, 0);
}

/**
 * Ask the GC which quality a standard NPC loses to a drain (p343).
 * @param {Actor} actor
 * @returns {Promise<number|null|undefined>} The entry's index, null for none, undefined if cancelled.
 */
async function pickQuality(actor) {
	const entries = actor.system.qualities;
	const active = new Set(activeQualities(entries));
	const options = entries.map((entry, index) => ({ entry, index }))
		.filter(({ entry }) => active.has(entry) && NPC_QUALITIES[entry.key])
		.map(({ entry, index }) => {
			const name = t(`spycraft.npc.qualityNames.${entry.key}`);
			const label = [name, entry.rank > 1 ? String(entry.rank) : "", entry.choice ? `(${entry.choice})` : ""].filter(Boolean).join(" ");
			return { value: index, label };
		});
	if (!options.length) return null;
	const { chooseOption } = await import("./check.js");
	const picked = await chooseOption({
		title: t("spycraft.drain.pickTitle", { name: actor.name }), label: t("spycraft.drain.pickLabel"), options,
		hint: t("spycraft.drain.pickHint"), ok: t("spycraft.drain.pickOk")
	});
	return picked == null ? undefined : Number(picked);
}

/**
 * Drain a character of a level (p342–343): an agent's latest Career Level, a special NPC's Threat Level, or a
 * standard NPC's grades and a quality of the GC's choice. GM only.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {boolean} [options.status=true] Give the drained status too; false when it's the status arriving that drains.
 * @returns {Promise<boolean>} Whether a level was drained.
 */
export async function drainLevel(actor, { status = true } = {}) {
	if (!game.user.isGM || !["agent", "npc"].includes(actor?.type)) return false;
	return drains(actor.uuid, () => takeLevel(actor, status));
}

/**
 * Drain a character by a save or a contagion (p341, p155, p190): the status, whose arrival drains the first level, or
 * another level if they hold it already, as a character loses levels each time they're drained (p342). GM only.
 *
 * A later drain isn't waited for: a standard NPC's asks the GC which quality goes, and the card or the clock that
 * brought it shouldn't stand still until they answer.
 * @param {Actor} actor
 * @returns {Promise<void>}
 */
async function drainAgain(actor) {
	if (!ownStatuses(actor).has(STATUS)) {
		await addStatus(actor, STATUS);
		return;
	}
	drainLevel(actor, { status: false }).catch((error) => console.error(error));
}

/**
 * Drain a character when what's given them is the drained condition, which each time costs a level (drainAgain).
 * @param {Actor} actor
 * @param {string} condition The condition a save or a contagion gives.
 * @returns {Promise<boolean>} Whether it was; any other condition is the caller's to give.
 */
export async function drainedBy(actor, condition) {
	if (condition !== STATUS) return false;
	await drainAgain(actor);
	return true;
}

/**
 * Take a level from a character, its turn in the queue come.
 * @param {Actor} actor
 * @param {boolean} status Give the drained status too.
 * @returns {Promise<boolean>} Whether a level was drained.
 */
async function takeLevel(actor, status) {
	if (actor.system.construct) {
		warn("spycraft.drain.construct", { name: actor.name });
		return false;
	}
	if (!roomFor(actor)) {
		warn("spycraft.drain.floor", { name: actor.name });
		return false;
	}
	const drained = actor.system.drained + 1;
	const update = { "system.drained": drained };
	let lost = "";
	if (standardCharacter(actor)) {
		const index = await pickQuality(actor);
		if (index === undefined) return false;
		if (index !== null) {
			const qualities = foundry.utils.deepClone(actor._source.system.qualities);
			qualities[index].drained = drained;
			update["system.qualities"] = qualities;
			lost = t(`spycraft.npc.qualityNames.${qualities[index].key}`);
		}
	}
	await actor.update(update);
	if (status) await addStatus(actor, STATUS, { swap: false });
	const name = shownName(actor);
	const text = standardCharacter(actor)
		? t(lost ? "spycraft.drain.drainedQuality" : "spycraft.drain.drainedGrades", { name, quality: lost })
		: t("spycraft.drain.drainedLevel", { name, level: actor.system.careerLevel });
	await postNote(actor, text);
	return true;
}

/**
 * Give a character back their latest drained level, or every one (p343). GM only.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {boolean} [options.all=false] Every level, as taking the status off by hand does.
 * @param {boolean} [options.status=true] Take the status off once none are left; false when it's already gone.
 * @returns {Promise<boolean>} Whether a level came back.
 */
export async function recoverLevel(actor, { all = false, status = true } = {}) {
	if (!game.user.isGM || !(actor?.system.drained > 0)) return false;
	const drained = all ? 0 : actor.system.drained - 1;
	const update = { "system.drained": drained };
	if (standardCharacter(actor)) {
		const source = actor._source.system.qualities;
		const qualities = restoredQualities(source, drained);
		if (qualities.some((entry, index) => entry !== source[index])) update["system.qualities"] = qualities;
	}
	await actor.update(update);
	if (!drained && status) await removeStatuses(actor, [STATUS]);
	const name = shownName(actor);
	await postNote(actor, drained ? t("spycraft.drain.recoveredOne", { name, count: drained }) : t("spycraft.drain.recoveredAll", { name }));
	return true;
}

/**
 * The status arriving drains the first level (Table 5.8's "Drained (1 level)", p341). Active GM.
 * @param {ActiveEffect} effect
 */
async function onStatusAdded(effect) {
	const actor = effect.parent;
	if (!game.user.isActiveGM || !(actor instanceof Actor) || !effect.statuses?.has(STATUS)) return;
	if (actor.system.drained > 0) return;
	if (!(await drainLevel(actor, { status: false })) && !actor.system.drained) await removeStatuses(actor, [STATUS]);
}

/**
 * The status taken off by hand (or by a cure) gives every level back. Active GM.
 * @param {ActiveEffect} effect
 */
async function onStatusRemoved(effect) {
	const actor = effect.parent;
	if (!game.user.isActiveGM || !(actor instanceof Actor) || !effect.statuses?.has(STATUS)) return;
	if (ownStatuses(actor).has(STATUS) || !(actor.system.drained > 0)) return;
	await recoverLevel(actor, { all: true, status: false });
}

/* -------------------------------------------- */
/*  Recovery at a mission's end                  */
/* -------------------------------------------- */

/**
 * At a mission's end, a card for each drained character, whose button rolls the recovery check (p343). GM only.
 * @returns {Promise<number>} The cards posted.
 */
export async function offerDrainRecovery() {
	if (!game.user.isGM) return 0;
	const drained = [...new Set([...game.actors.filter((actor) => actor.type === "agent"), ...actorsInPlay({ allScenes: true, type: "npc" })])]
		.filter((actor) => actor.system.drained > 0);
	await postNotes(drained.map((actor) => {
		const dc = drainRecoveryDc(actor.system.drained);
		return {
			actor, text: t("spycraft.drain.offer", { name: shownName(actor), count: actor.system.drained, dc }),
			options: { flags: { [FLAG]: { actor: actor.uuid, dc, rolled: false, recovered: false } } }
		};
	}));
	return drained.length;
}

/**
 * Roll a recovery card's Resolve (Wis) check.
 * @param {ChatMessage} message The recovery card.
 */
async function rollRecovery(message) {
	const state = flagState(message, FLAG);
	const actor = fromUuidSync(state?.actor ?? "");
	if (!actor) return warn("spycraft.check.gone");
	if (!actor.isOwner) return warn("spycraft.dice.notOwner", { name: actor.name });
	if (!(actor.system.drained > 0)) return warn("spycraft.drain.notDrained", { name: actor.name });
	const { rollQuickCheck } = await import("./check.js");
	return rollQuickCheck(actor, {
		skill: DRAIN_RECOVERY.skill, attribute: DRAIN_RECOVERY.attribute, dc: state.dc,
		reason: t("spycraft.drain.reason"), extra: { [FLAG]: { note: message.id } }
	});
}

/**
 * The recovery card's button, for the character's owners until it's rolled.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateRecovery(message, html) {
	const state = flagState(message, FLAG);
	if (!state?.actor || state.rolled) return;
	const actor = fromUuidSync(state.actor);
	if (!actor?.isOwner) return;
	appendControls(html, [{ action: "recover", icon: "fa-solid fa-brain", label: t("spycraft.drain.roll", { dc: state.dc }) }],
		"drainAction", () => rollRecovery(message));
}

/**
 * A recovery check marks its card rolled, so it's made once, and its success recovers the latest level; a boost
 * that turns it into a success later recovers it then. Active GM.
 * @param {ChatMessage} message
 */
async function settleRecovery(message) {
	if (!game.user.isActiveGM) return;
	const link = cardState(message)?.[FLAG];
	const note = link?.note ? game.messages.get(link.note) : null;
	const state = flagState(note, FLAG);
	if (!state) return;
	const changes = {};
	if (!state.rolled) changes[`flags.${SYSTEM_ID}.${FLAG}.rolled`] = true;
	if (!state.recovered && cardOutcome(cardState(message)).success === true) {
		changes[`flags.${SYSTEM_ID}.${FLAG}.recovered`] = true;
		await note.update(changes);
		const actor = fromUuidSync(state.actor);
		if (actor) await recoverLevel(actor);
		return;
	}
	if (Object.keys(changes).length) await note.update(changes);
}

/** Called during init. */
export function registerDrain() {
	// End Mission offers each drained character a roll to recover their latest level (p343).
	registerMissionEnd(() => offerDrainRecovery(), { order: MISSION_END_ORDER.drain });
	Hooks.on("createActiveEffect", (effect) => onStatusAdded(effect).catch((error) => console.error(error)));
	Hooks.on("deleteActiveEffect", (effect) => onStatusRemoved(effect).catch((error) => console.error(error)));
	Hooks.on("renderChatMessageHTML", activateRecovery);
	Hooks.on("createChatMessage", (message) => settleRecovery(message).catch((error) => console.error(error)));
	Hooks.on("updateChatMessage", (message) => settleRecovery(message).catch((error) => console.error(error)));
}
