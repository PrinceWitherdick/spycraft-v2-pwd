/**
 * The record of a Dramatic Conflict (M162): each round as it was played, the GC's hand nudges of the Lead, the Lead's
 * path, what the ending card tells of it, what an undone step leaves behind, and the step's main action for Enter.
 * Pure functions, no Foundry globals. The rounds are p365's: Choose, Reveal, Roll, Advantages; nothing here changes
 * a rule.
 */
import { SIDES } from "./conflicts.js";
import { parseDc } from "./modifiers.js";

/**
 * @typedef {object} RoundRecord
 * @property {"round"} kind
 * @property {number} round
 * @property {{a: string, b: string}} strategies The Strategies revealed, by key.
 * @property {{a: number|null, b: number|null}} results Each side's check result.
 * @property {string} winner The side that won the round, or "" for no contest.
 * @property {number} margin
 * @property {Record<string, number>} advantages The winner's Advantages, by key.
 * @property {number} from The Lead at the reveal.
 * @property {number} to The Lead once the Advantages were applied.
 * @property {boolean} noContest Both sides' help went wrong (p93).
 */

/**
 * @typedef {object} NudgeRecord
 * @property {"nudge"} kind
 * @property {number} round The round it was made in.
 * @property {number} from
 * @property {number} to
 */

/**
 * A round as the conflict holds it once its result is known (after the Advantages are applied, a no-contest resolve,
 * or a round that ended the conflict).
 * @param {object} conflict The conflict after the step. `roundLead` is the Lead at the reveal.
 * @returns {RoundRecord|null} Null for a round with no Strategies revealed (a paused or held round, a quick version).
 */
export function roundRecord(conflict) {
	const strategies = conflict?.strategies ?? {};
	if (!SIDES.every((side) => strategies[side])) return null;
	const outcome = conflict.outcome ?? null;
	const lead = parseDc(conflict.lead) ?? 5;
	return {
		kind: "round",
		round: parseDc(conflict.round) ?? 1,
		strategies: { a: strategies.a, b: strategies.b },
		results: Object.fromEntries(SIDES.map((side) => [side, parseDc(conflict.results?.[side]?.result)])),
		winner: SIDES.includes(outcome?.winner) ? outcome.winner : "",
		margin: parseDc(outcome?.margin) ?? 0,
		advantages: { ...(conflict.applied?.choices ?? {}) },
		from: parseDc(conflict.roundLead) ?? lead,
		to: lead,
		noContest: !outcome
	};
}

/**
 * The history with a round's record in it: one record a round, a later one (a round resolved again) in its place.
 * @param {object[]|undefined} history
 * @param {RoundRecord|null} record
 * @returns {object[]}
 */
export function withRecord(history, record) {
	const list = Array.isArray(history) ? [...history] : [];
	if (!record) return list;
	const at = list.findIndex((entry) => entry.kind === "round" && entry.round === record.round);
	if (at >= 0) list[at] = record;
	else list.push(record);
	return list;
}

/**
 * Whether the history holds a round's record already.
 * @param {object[]|undefined} history
 * @param {number} round
 * @returns {boolean}
 */
export const hasRoundRecord = (history, round) => Array.isArray(history) && history.some((entry) => entry.kind === "round" && entry.round === round);

/**
 * The history with the GC's hand nudge of the Lead in it. Nudges in the same round between the same two points of
 * play fold into one: three clicks of + are one move of 3.
 * @param {object[]|undefined} history
 * @param {{round: number, from: number, to: number}} nudge
 * @returns {object[]}
 */
export function withNudge(history, { round, from, to }) {
	const list = Array.isArray(history) ? [...history] : [];
	if (from === to) return list;
	const last = list.at(-1);
	if (last?.kind === "nudge" && last.round === round) {
		if (last.from === to) list.pop();
		else list[list.length - 1] = { ...last, to };
		return list;
	}
	list.push({ kind: "nudge", round, from, to });
	return list;
}

/**
 * The Lead's path: where it started, then each place a round or a nudge left it, dropping steps that didn't move it.
 * @param {object[]|undefined} history
 * @param {number|null} [start] The Lead at the first reveal; the first record's `from` without it.
 * @returns {number[]}
 */
export function leadPath(history, start = null) {
	const list = Array.isArray(history) ? history : [];
	const first = parseDc(start) ?? list[0]?.from ?? null;
	if (first == null) return [];
	const path = [first];
	for (const entry of list) {
		if (entry.from !== path.at(-1)) path.push(entry.from);
		if (entry.to !== path.at(-1)) path.push(entry.to);
	}
	return path;
}

/**
 * The last change of the Lead, by a round or the GC's nudge, or null with none yet.
 * @param {object[]|undefined} history
 * @returns {{from: number, to: number}|null}
 */
export function lastStep(history) {
	const moved = (Array.isArray(history) ? history : []).findLast((entry) => entry.to !== entry.from);
	return moved ? { from: moved.from, to: moved.to } : null;
}

/**
 * How long the Lead's tile takes to slide along the bar, in milliseconds: longer the further it goes, to a point.
 * @param {{from: number, to: number}} slide
 * @returns {number}
 */
export function slideMs({ from, to }) {
	return Math.min(1000, 450 + 75 * Math.abs(to - from));
}

/**
 * Where the Lead's tile is, partway through its slide: quick to set out, easing in.
 * @param {{from: number, to: number, started: number}} slide
 * @param {number} now On the same clock as `started`.
 * @returns {number} The Lead, with a fraction between two cells.
 */
export function slidePosition({ from, to, started }, now) {
	const part = Math.max(0, Math.min(1, (now - started) / slideMs({ from, to })));
	return to - (to - from) * (1 - part) ** 3;
}

/**
 * Which way the Lead last moved: -1 toward 0 (the Predator's end), 1 toward 10 (the Prey's), 0 not at all yet.
 * @param {object[]|undefined} history
 * @returns {-1|0|1}
 */
export function lastMove(history) {
	const moved = lastStep(history);
	return moved ? Math.sign(moved.to - moved.from) : 0;
}

/**
 * The Advantages the winner took across the conflict, most first: what turned it, for the ending card. Each round's
 * picks stand on their own (F-046): Lead ×5 in two rounds is ×5 twice, each moving the Lead as ×5 does, not ×10.
 * @param {object[]|undefined} history
 * @param {string} winner The winning side, or "none".
 * @returns {{key: string, count: number, rounds: number}[]} `count`: taken in one round; `rounds`: how many rounds.
 */
export function turningAdvantages(history, winner) {
	if (!SIDES.includes(winner)) return [];
	const totals = new Map();
	for (const entry of Array.isArray(history) ? history : []) {
		if (entry.kind !== "round" || entry.winner !== winner) continue;
		for (const [key, raw] of Object.entries(entry.advantages ?? {})) {
			const count = Number(raw) || 0;
			if (count <= 0) continue;
			const id = `${key}|${count}`;
			totals.set(id, { key, count, rounds: (totals.get(id)?.rounds ?? 0) + 1 });
		}
	}
	return [...totals.values()].sort((a, b) => b.count * b.rounds - a.count * a.rounds || a.key.localeCompare(b.key) || b.count - a.count);
}

/**
 * The history with an ending move that sets the Lead and plays on (Keep tabs, p388; F-046): kept as an entry of its own,
 * so the Lead's path and the story show it.
 * @param {object[]|undefined} history
 * @param {{round: number, from: number, to: number, move: string}} reset
 * @returns {object[]}
 */
export function withReset(history, { round, from, to, move }) {
	return [...(Array.isArray(history) ? history : []), { kind: "reset", round, from, to, move }];
}

/**
 * The rounds the strip under the board offers, in order: each round played, and the GC's nudges, each with which way
 * it moved the Lead.
 * @param {object[]|undefined} history
 * @returns {{index: number, kind: string, round: number, move: -1|0|1}[]}
 */
export function historyStrip(history) {
	return (Array.isArray(history) ? history : []).map((entry, index) => ({
		index, kind: entry.kind, round: entry.round, move: Math.sign((entry.to ?? 0) - (entry.from ?? 0))
	}));
}

// ---------- Undo the last step ----------

/** The steps the GC's client can take back, one at a time: the round's four buttons and a group's (M162 item 2). */
export const UNDOABLE = Object.freeze(["reveal", "resolve", "advantages", "nextRound", "groupReveal", "groupResolve", "groupNext"]);

/**
 * What a step did outside the conflict that undoing it doesn't take back, in the order the GC's list shows them.
 * `card` is always there: a round's card stays in the chat.
 */
export const LEFTOVERS = Object.freeze(["stress", "dice", "damage", "status", "intel", "uses", "money", "fuel", "time", "cards", "card"]);

/**
 * The leftovers a step noted, in LEFTOVERS order, with the chat card last.
 * @param {Iterable<string>} noted
 * @returns {string[]}
 */
export function undoLeftovers(noted) {
	const set = new Set(noted ?? []);
	set.add("card");
	return LEFTOVERS.filter((key) => set.has(key));
}

/**
 * Why the last step can't be undone now, as the last key of a localization key, or "" when it can.
 * @param {{action: string, after: Record<string, {round: number, step: string, status: string}>}|null|undefined} entry
 *   What the GC's client kept: each conflict's round, step and status as the step left it.
 * @param {Record<string, {round: number, step: string, status: string}|null>} now The same conflicts as they are now.
 * @returns {string} "none", "ended", "moved" or "".
 */
export function undoRefusal(entry, now) {
	if (!entry) return "none";
	for (const [id, after] of Object.entries(entry.after ?? {})) {
		const current = now?.[id];
		if (!current) return "none";
		// Across an ending: the step ended it, or the conflict has ended since.
		if (after.status !== "active" || current.status !== "active") return "ended";
		// A later round or step has been taken since: that one's the last step now, or it can't be told apart.
		if (current.round !== after.round || current.step !== after.step) return "moved";
	}
	return "";
}

// ---------- Keys ----------

/** Each stage's main action, which Enter takes when its button is there and enabled (M162 item 6). */
const MAIN_ACTIONS = Object.freeze({
	choose: ["reveal", "groupReveal"],
	reveal: ["reveal", "groupReveal"],
	roll: ["resolve", "groupResolve"],
	advantages: ["applyAdvantages"],
	checks: ["resolvePrompts"],
	next: ["nextRound", "groupNext"]
});

/**
 * The step's main action among the buttons shown.
 * @param {string} stage stageOf(conflict)
 * @param {{action: string, disabled?: boolean}[]} buttons
 * @param {{enabledOnly?: boolean}} [options] `enabledOnly: false` finds it before it's enabled too (the button that leads).
 * @returns {string} The action, or "".
 */
export function mainAction(stage, buttons, { enabledOnly = true } = {}) {
	const wanted = MAIN_ACTIONS[stage] ?? [];
	const button = (buttons ?? []).find((entry) => wanted.includes(entry.action) && !(enabledOnly && entry.disabled));
	return button?.action ?? "";
}

/**
 * Whether a key press takes the step's main action: Enter alone, not typed into a field or pressed on a button or link
 * (which Enter works itself).
 * @param {{key: string, altKey?: boolean, ctrlKey?: boolean, metaKey?: boolean, shiftKey?: boolean, isComposing?: boolean}} event
 * @param {string} tag The focused element's tag name, upper case.
 * @returns {boolean}
 */
export function entersMain(event, tag) {
	if (event.key !== "Enter" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return false;
	return !["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A", "SUMMARY"].includes(String(tag ?? "").toUpperCase());
}

// ---------- My Strategies, outside a conflict ----------

/** The roles an agent may look at a hand for. */
export const PRACTICE_ROLES = Object.freeze(["predator", "prey"]);

/**
 * The sides of a conflict built only to read an agent's hand (M162 item 5): the agent, and the vehicle they'd take, on
 * the side of the role asked, with nobody across from them. Side a is always the Predator.
 * @param {string} role "predator" or "prey".
 * @param {string} agent The agent's UUID.
 * @param {string} [vehicle] A vehicle's UUID, or "".
 * @returns {{a: {actors: string[], roller: string}, b: {actors: string[], roller: string}}}
 */
export function practiceSides(role, agent, vehicle = "") {
	const own = { actors: [agent, ...(vehicle ? [vehicle] : [])], roller: agent };
	const empty = { actors: [], roller: "" };
	return role === "prey" ? { a: empty, b: own } : { a: own, b: empty };
}
