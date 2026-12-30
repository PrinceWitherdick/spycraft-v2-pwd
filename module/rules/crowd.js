/**
 * Running a crowd (M154): the GC's side of a fight with many opponents. Who rolls one Initiative check together
 * (p325), whose turn the tracker passes over because they can't act (p342–344), one word for how hurt a character
 * looks, a standard NPC's health as a bar from its scene damage (p334), and who a group attack's members aim at.
 * Pure functions; page numbers are PDF pages (printed page + 2).
 */
import { damageSaveDc } from "./damage.js";

/** The words a player may see for an NPC's health, from unhurt to down (Q2, answered 2026-11-26). */
export const HEALTH_WORDS = Object.freeze(["unhurt", "hurt", "badlyHurt", "down"]);

/** How much of an NPC's health players see: nothing, a word, or the token's bars. */
export const NPC_HEALTH_MODES = Object.freeze(["none", "word", "bars"]);

/** Conditions that put a character down, out of the fight for now or for good (p342–344). */
const DOWN = Object.freeze(["dead", "dying", "unconscious", "helpless", "broken"]);

/** The Damage save's DC a standard NPC's bar runs down to: at 20 or more, most saves fail (p334). */
const STANDARD_BAR_DC = 20;

/** The scene damage that makes a standard NPC's Damage save DC 20 (p334), the full length of its bar. */
export const STANDARD_BAR_CAP = (() => {
	let damage = 0;
	while (damageSaveDc(damage) < STANDARD_BAR_DC) damage++;
	return damage;
})();

/**
 * A standard NPC's health as a bar (p334): what's left of the scene damage that makes its Damage save DC 20. Scene
 * damage past that keeps it at 0.
 * @param {number} sceneDamage
 * @returns {{value: number, max: number}}
 */
export function standardHealthBar(sceneDamage) {
	const max = STANDARD_BAR_CAP;
	return { value: max - Math.min(max, Math.max(0, Number(sceneDamage) || 0)), max };
}

/**
 * The failed Damage saves tough still absorbs this scene (p334): its pips.
 * @param {number} tough The times the quality is applied.
 * @param {number} toughUsed
 * @returns {number}
 */
export const toughLeft = (tough, toughUsed) => Math.max(0, (Number(tough) || 0) - (Number(toughUsed) || 0));

/**
 * The one word for how hurt a character looks (Q2): down once a condition takes them out of the fight; for a special
 * character, badly hurt once wounds are lost or vitality is at a quarter or less, hurt once vitality is lost; for a
 * standard one, badly hurt once its Damage save is at DC 15 or tough has absorbed a failure, hurt with any damage
 * this scene.
 * @param {object} input
 * @param {"special"|"standard"} input.kind
 * @param {Iterable<string>} [input.statuses]
 * @param {{value: number, max: number}} [input.vitality]
 * @param {{value: number, max: number}} [input.wounds]
 * @param {number} [input.sceneDamage=0]
 * @param {number} [input.toughUsed=0]
 * @returns {"unhurt"|"hurt"|"badlyHurt"|"down"}
 */
export function healthWord({ kind, statuses = [], vitality, wounds, sceneDamage = 0, toughUsed = 0 }) {
	const held = new Set(statuses);
	if (DOWN.some((id) => held.has(id))) return "down";
	if (kind === "standard") {
		if (toughUsed > 0 || damageSaveDc(sceneDamage) >= 15) return "badlyHurt";
		return sceneDamage > 0 ? "hurt" : "unhurt";
	}
	const vitalityMax = Math.max(0, vitality?.max ?? 0);
	const vitalityValue = vitality?.value ?? vitalityMax;
	const woundsMax = Math.max(0, wounds?.max ?? 0);
	if (woundsMax && (wounds?.value ?? woundsMax) < woundsMax) return "badlyHurt";
	if (vitalityMax && vitalityValue <= vitalityMax / 4) return "badlyHurt";
	return vitalityValue < vitalityMax ? "hurt" : "unhurt";
}

/**
 * Whether a player sees an NPC's health word, by the world setting.
 * @param {string} mode One of NPC_HEALTH_MODES.
 * @returns {boolean}
 */
export const showsWord = (mode) => mode === "word" || mode === "bars";

/**
 * The next turn the tracker gives, and those it passes over on the way (p325, p342–344): in a surprise round only
 * those who won it; with Foundry's Skip Defeated, not the defeated; with passing over on, not those who can't act,
 * whose turns still start and end so durations and saves run.
 * @param {{id: string, defeated?: boolean, unable?: boolean}[]} turns In Initiative order.
 * @param {number} from The turn now, -1 before the first.
 * @param {object} [options]
 * @param {Set<string>|null} [options.eligible] The surprise round's.
 * @param {boolean} [options.skipDefeated=false]
 * @param {boolean} [options.passing=false]
 * @returns {{next: number|null, passed: string[]}} `next` null when the round is over.
 */
export function nextActingTurn(turns, from, { eligible = null, skipDefeated = false, passing = false } = {}) {
	const passed = [];
	for (let index = Math.max(-1, from) + 1; index < turns.length; index++) {
		const entry = turns[index];
		if (eligible && !eligible.has(entry.id)) continue;
		if (skipDefeated && entry.defeated) continue;
		if (passing && entry.unable) {
			passed.push(entry.id);
			continue;
		}
		return { next: index, passed };
	}
	return { next: null, passed };
}

/**
 * How Initiative is rolled for a list of combatants (p325): each player's character rolls its own check; everyone
 * else, whatever side they're on, rolls one check with the others of its kind (the same actor).
 * @param {{id: string, playerOwned: boolean, kind: string}[]} entries
 * @returns {{own: string[], groups: string[][]}}
 */
export function initiativeRolls(entries) {
	const own = entries.filter((entry) => entry.playerOwned).map((entry) => entry.id);
	const groups = [...Map.groupBy(entries.filter((entry) => !entry.playerOwned), (entry) => entry.kind).values()]
		.map((group) => group.map((entry) => entry.id));
	return { own, groups };
}

/**
 * The combatants a surprise picker's quick choice ticks: every opponent of the agents, or every agent.
 * @param {{id: string, side: number, agent: boolean}[]} entries `side` below 0 for the GC's opponents.
 * @param {"opponents"|"agents"} pick
 * @returns {string[]}
 */
export function surprisePick(entries, pick) {
	return entries.filter((entry) => (pick === "agents" ? entry.agent : entry.side < 0)).map((entry) => entry.id);
}

/**
 * The nearest opponent a group attack's member can see (M154), when the GC targets no one: the closest by the grid,
 * ties to the first listed. `seen` may be a function, asked nearest first only until one is seen, as seeing is the
 * costly test.
 * @param {{id: string, feet: number|null, seen: boolean|(() => boolean)}[]} candidates
 * @returns {string|null}
 */
export function nearestSeen(candidates) {
	const near = candidates.filter((candidate) => Number.isFinite(candidate.feet)).sort((a, b) => a.feet - b.feet);
	return near.find((candidate) => (typeof candidate.seen === "function" ? candidate.seen() : candidate.seen))?.id ?? null;
}

/**
 * Whether several tokens may attack together (M154): two or more, all of one actor, none of them a vehicle.
 * @param {{actorId: string|null, type: string}[]} tokens
 * @returns {boolean}
 */
export function attacksTogether(tokens) {
	if (tokens.length < 2) return false;
	const first = tokens[0].actorId;
	return Boolean(first) && tokens.every((token) => token.actorId === first && token.type !== "vehicle");
}

/**
 * A group attack card's row for one member's attack card (M154): hit, miss, a threat or error to look at, or not
 * rolled, and whether its damage is rolled yet.
 * @param {{success: boolean|null, threat?: boolean, critical?: boolean, error?: boolean}} outcome cardOutcome's.
 * @param {boolean} damaged Whether its damage is rolled.
 * @param {boolean} [live] Whether its threat could still be made critical (forgoesCritical).
 * @returns {{result: "hit"|"miss"|"open", threat: boolean, error: boolean, damaged: boolean, live: boolean}}
 */
export function groupRow(outcome, damaged, live = false) {
	const result = outcome.success === true ? "hit" : outcome.success === false ? "miss" : "open";
	return { result, threat: Boolean(outcome.threat || outcome.critical), error: Boolean(outcome.error), damaged: Boolean(damaged), live: result === "hit" && !damaged && live };
}

/**
 * A group attack card's counts: hits, misses, and the hits whose damage is still to roll.
 * @param {ReturnType<typeof groupRow>[]} rows
 * @returns {{hits: number, misses: number, waiting: number, live: number}}
 */
export function groupCounts(rows) {
	const hits = rows.filter((row) => row.result === "hit");
	return { hits: hits.length, misses: rows.filter((row) => row.result === "miss").length, waiting: hits.filter((row) => !row.damaged).length, live: rows.filter((row) => row.live).length };
}
