import { cardState } from "../chat/check-card.js";
import { hitUuids } from "../rules/animation-preset.js";
import { cardOutcome } from "../rules/check-card.js";
import { MARKS, newMarks } from "../rules/effect-catalogue.js";
import { SETTINGS, getSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { mark } from "./effects.js";
import { actorToken } from "./scene.js";

/**
 * The marks an attack card's buttons set off (M158): a critical hit's on its target as it's activated, an error's on
 * the attacker. They come after the roll, when the dice are spent on the card (module/rules/check-card.js changeCard),
 * so they're found by the card's outcome before and after each update. The client that makes the update plays them,
 * and Sequencer shows them to everyone. A world setting turns them off.
 */

/** The update option carrying a card's outcome before the update, on the client making it. */
const BEFORE = `${SYSTEM_ID}MarkOutcome`;

/**
 * The token of the actor with a uuid, on this scene.
 * @param {string|undefined} uuid
 * @returns {Token|null}
 */
const tokenAt = (uuid) => (uuid ? actorToken(globalThis.fromUuidSync(uuid))?.object ?? null : null);

/**
 * Who an attack's critical hit marks: those it hit (hitUuids: its target, or each Strafe target its result beat), or its
 * target when none counts as hit.
 * @param {object} state
 * @param {object} outcome
 * @returns {Token[]}
 */
function criticalTargets(state, outcome) {
	const hit = hitUuids(state, outcome);
	const uuids = hit?.length ? hit : [state.attack.target?.uuid];
	return uuids.map(tokenAt).filter(Boolean);
}

/**
 * Play the marks an update to an attack card set off.
 * @param {ChatMessage} message
 * @param {{critical: boolean, criticalFailure: boolean}} before
 */
function playMarks(message, before) {
	const state = cardState(message);
	if (!state?.attack) return;
	const outcome = cardOutcome(state);
	const marks = newMarks(before, outcome);
	if (marks.critical) {
		for (const token of criticalTargets(state, outcome)) {
			void mark(token, MARKS.critical.path, MARKS.critical.scale);
		}
	}
	if (marks.error) {
		const attacker = tokenAt(state.actor);
		if (attacker) void mark(attacker, MARKS.error.path, MARKS.error.scale);
	}
}

/** Called during init. */
export function registerAttackMarks() {
	Hooks.on("preUpdateChatMessage", (message, _changes, options) => {
		const state = cardState(message);
		if (!state?.attack || !getSetting(SETTINGS.effectMarks)) return;
		const { critical, criticalFailure } = cardOutcome(state);
		options[BEFORE] = { critical, criticalFailure };
	});
	Hooks.on("updateChatMessage", (message, _changes, options, userId) => {
		if (userId !== game.user.id || !options[BEFORE]) return;
		try {
			playMarks(message, options[BEFORE]);
		} catch (error) {
			console.error(`${SYSTEM_ID} | Couldn't mark the attack`, error);
		}
	});
}
