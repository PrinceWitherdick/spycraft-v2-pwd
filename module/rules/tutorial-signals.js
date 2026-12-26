/**
 * What the tutorial's coach hears (M213, docs/plans/m213-m215-tutorial.md §4.3): a check or damage card, a fight or a
 * character's health, as it was and as it is, read into the small plain signals module/rules/tutorial.js waits for. The
 * coach's own glue, not the book's rules. Pure: module/actions/tutorial.js listens to Foundry and works out who's who.
 *
 * Foundry's hooks give a document as it is after a change, never as it was, so each reader comes with a small mark to
 * keep and compare the next one with.
 */
import { cardOutcome } from "./check-card.js";

/**
 * @typedef {import("./tutorial.js").Signal} Signal
 *
 * @typedef {(uuid: string|null|undefined) => string|null} WhoIs A character's part in the run ("agent", "guard",
 *   "porter"), or null for one that isn't in it.
 */

/** A success as a signal says it; undefined while it isn't known, which no pattern's outcome matches. */
const outcomeOf = (success) => (success === true ? "success" : success === false ? "failure" : undefined);

/** Which of the check card's four kinds a card is. */
const kindOf = (state) => (state.attack ? "attack" : state.initiative ? "initiative" : state.save ? "save" : "check");

/**
 * What to keep of a check card, to tell what its next change was.
 * @param {object} state A card's state (module/rules/check-card.js).
 * @param {boolean|null} [noticed] For a check to go unseen, whether anyone noticed, once everyone has rolled; null
 *   until then. Its card has no DC to say so itself.
 * @returns {{boosts: number, threat: boolean, error: boolean, success: boolean|null}}
 */
export function checkMark(state, noticed = null) {
	const { criticalFailure, success } = cardOutcome(state);
	return {
		boosts: state.boosts?.length ?? 0,
		threat: state.threatDice > 0 || Boolean(state.threatActivated),
		error: criticalFailure,
		success: state.apply?.kind === "detection" ? (noticed === null ? null : !noticed) : success
	};
}

/** What a player may hear of a secret roll: whose it was and what for, and nothing of how it went or that hints at it. */
const TOLD_OF_SECRETS = Object.freeze(["signal", "who", "actor", "kind", "secret", "target", "skill", "check"]);

/**
 * Whether only the GC's browser can say what a signal means for a player: a secret roll, whose card may never reach
 * theirs, and a result that rests on rolls only the GC may see.
 * @param {Signal} signal
 * @returns {boolean}
 */
export const gcSettles = (signal) => Boolean(signal.secret) || signal.signal === "settled";

/**
 * A signal as a player may hear it.
 * @param {Signal} signal
 * @returns {Signal|null} Null for a result that's the GC's browser's to say.
 */
export function forPlayer(signal) {
	if (signal.signal === "settled") return null;
	return signal.secret ? Object.fromEntries(Object.entries(signal).filter(([key]) => TOLD_OF_SECRETS.includes(key))) : signal;
}

/**
 * What a check card says, new or changed.
 * @param {object} state
 * @param {object} options
 * @param {WhoIs} options.whoIs
 * @param {ReturnType<typeof checkMark>|null} [options.before] The card's mark before; null for a new card.
 * @param {ReturnType<typeof checkMark>} [options.after]
 * @returns {Signal[]} None for a roll by someone who isn't in the run.
 */
export function checkSignals(state, { whoIs, before = null, after = checkMark(state) }) {
	const who = whoIs(state?.actor);
	if (!who) return [];
	const kind = kindOf(state);
	const { threat, error, critical, capped } = cardOutcome(state);
	const said = {
		who, actor: state.actor, kind, outcome: outcomeOf(after.success), natural: state.natural, threat, error, critical, capped: Boolean(capped),
		secret: state.mode === "secret",
		...(kind === "attack" ? { target: whoIs(state.attack.target?.uuid) } : { skill: state.skill, check: state.check })
	};
	if (!before) return [{ signal: kind, ...said }];
	return [
		...(after.boosts > before.boosts ? ["boost"] : []),
		...(after.threat && !before.threat ? ["threatSpent"] : []),
		...(after.error && !before.error ? ["errorSpent"] : []),
		...(before.success === null && after.success !== null ? ["settled"] : [])
	].map((signal) => ({ signal, ...said }));
}

/**
 * What a damage card says, new or changed.
 * @param {object} state A damage card's state (module/chat/damage-card.js).
 * @param {object} options
 * @param {WhoIs} options.whoIs
 * @param {number|null} [options.before] How many had it applied before; null for a new card.
 * @returns {Signal[]}
 */
export function damageSignals(state, { whoIs, before = null }) {
	const from = { who: whoIs(state?.attacker), target: whoIs(state?.target) };
	const applied = (state?.applied ?? []).slice(before ?? 0).map((entry) => whoIs(entry.uuid)).filter(Boolean);
	return [
		...(before === null && (from.who || from.target) ? [{ signal: "damage", ...from }] : []),
		...applied.map((target) => ({ signal: "damageApplied", who: from.who, target }))
	];
}

/**
 * What a roll request says as it's posted (module/chat/request-card.js): one for each of the run's characters asked.
 * @param {{kind: string, skill?: string, check?: string|null, save?: string, dc: number|null, participants: {actor: string}[]}} state
 * @param {{whoIs: WhoIs}} options
 * @returns {Signal[]}
 */
export function requestSignals(state, { whoIs }) {
	return (state?.participants ?? []).map((entry) => whoIs(entry.actor)).filter(Boolean)
		.map((target) => ({ signal: "request", kind: state.kind, skill: state.skill, check: state.check, dc: state.dc, target }));
}

/**
 * @typedef {{round: number, turn: string|null, who: string|null}} FightMark A fight: its round, 0 before it begins, the
 *   combatant whose turn it is, and their part in the run.
 */

/**
 * What changed in a fight.
 * @param {FightMark|null} before Null when it's new here.
 * @param {FightMark|null} after  Null once it's deleted.
 * @returns {Signal[]}
 */
export function fightSignals(before, after) {
	const was = before?.round ?? 0;
	if (!after) return was > 0 ? [{ signal: "fightEnd", round: was }] : [];
	const { round, turn, who } = after;
	if (!(round > 0)) return [];
	return [
		...(was > 0 ? [] : [{ signal: "fightStart", round }]),
		...(round !== was ? [{ signal: "round", round }] : []),
		...(turn && (round !== was || turn !== before.turn) ? [{ signal: "turn", who, round }] : [])
	];
}

/**
 * @typedef {{vitality: number, wounds: number, down: boolean}} HealthMark
 */

/**
 * What changed in a character's health.
 * @param {string} who
 * @param {HealthMark|null|undefined} before
 * @param {HealthMark} after
 * @returns {Signal[]}
 */
export function healthSignals(who, before, after) {
	if (!before) return [];
	return [
		...["vitality", "wounds"].filter((track) => after[track] > before[track]).map((track) => ({ signal: "healed", who, track })),
		...(after.down && !before.down ? [{ signal: "down", who }] : [])
	];
}
