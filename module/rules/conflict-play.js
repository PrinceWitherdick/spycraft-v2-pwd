/**
 * Dramatic Conflicts beyond one character a side (Chapter 6, p365–390):
 * cooperating groups, chase "chains" and manhunts with several hunters,
 * Impact's collisions, what Advantages and endings do to dispositions and
 * cover identities, and a chase run alongside combat. Pure functions with no
 * Foundry dependency; module/actions/conflict.js applies them. Page numbers
 * are PDF page indexes (printed page + 2).
 */

import { cooperativeBonus, helperDc, teamRollers } from "./checks.js";
import { collisionDamage } from "./collisions.js";
import { FADE_MAX, FADE_NEW, beyondFirst, otherRole, shredAmount } from "./conflicts.js";
import { DISPOSITION_ORDER, dispositionOrNeutral } from "./disposition.js";

// ---------- Several characters a side ----------

/**
 * How a group of several pairs runs (p366, p385): a "chain", where each group
 * chases the one ahead of it and the pairs go front to back, or several
 * hunters after one Prey, where the pairs go from the lowest Lead to the
 * highest. Every pair finishes a step before any starts the next.
 */
export const PURSUITS = Object.freeze(["single", "chain", "hunters"]);

/** The conflicts where several pairs may share one conflict (p366, p385). */
export const PURSUIT_TYPES = Object.freeze(["chase", "manhunt"]);

/**
 * Whether a conflict is being played: active, and not a lasting seduction waiting between its rounds (p60, p379).
 * @param {object|null|undefined} conflict
 * @returns {boolean}
 */
export const beingPlayed = (conflict) => conflict?.status === "active" && conflict.step !== "held";

/**
 * The pairs a pursuit makes from its groups (p366, p385). `prey` is the
 * front group; `hunters` are the other groups in order, the nearest first.
 * In a chain each hunter chases the group ahead of it; otherwise each hunts
 * the Prey.
 * @param {"single"|"chain"|"hunters"} pursuit
 * @param {number} hunters How many hunting groups there are.
 * @returns {{predator: number, prey: number|"prey"}[]} Each pair's hunter index, and its Prey: "prey" or a hunter index.
 */
export function pursuitPairs(pursuit, hunters) {
	const count = pursuit === "single" ? Math.min(1, hunters) : hunters;
	return Array.from({ length: count }, (_, index) => ({
		predator: index,
		prey: pursuit === "chain" && index > 0 ? index - 1 : "prey"
	}));
}

/**
 * The order a group's pairs resolve each step in (p366, p385): a chain front
 * to back, hunters from the lowest Lead up (then as they were set up).
 * @template {{lead: number, group?: {kind: string, order: number}}} Pair
 * @param {Pair[]} pairs
 * @returns {Pair[]}
 */
export function pairOrder(pairs) {
	const order = (pair) => pair.group?.order ?? 0;
	return [...pairs].sort((a, b) => (a.group?.kind === "hunters" ? a.lead - b.lead : 0) || order(a) - order(b));
}

/** How far each step of a round has got, for keeping a group's pairs together. */
// A lasting seduction held between its rounds waits as a round not begun; a quick version is under way (M157).
const STEP_RANK = Object.freeze({ choose: 0, paused: 0, held: 0, roll: 1, quick: 1, advantages: 2, prompts: 3, outside: 4 });

/**
 * Whether every pair still running has reached a step (p366, p385): no pair
 * starts the next step until all have finished this one.
 * @param {{status: string, step: string}[]} pairs
 * @param {string} step
 * @returns {boolean}
 */
export const pairsReached = (pairs, step) => pairs.every((pair) => pair.status !== "active" || STEP_RANK[pair.step] >= STEP_RANK[step]);

/**
 * A cooperating side's check (p93, p365): its leader's DC for helpers, and
 * what they add once they've rolled.
 * @param {object} input
 * @param {number|null} input.leaderResult The leader's result before any help, or null before it's rolled.
 * @param {{success: boolean|null, critical?: boolean, criticalFailure?: boolean}[]} input.helpers Those who've rolled.
 * @param {number} [input.boost=0] What the leader's rules add to the synergy, when there is some (Student, p27).
 * @param {number} [input.max] The leader's synergy maximum, when a feat raises it (Always Get Your Man, p208).
 * @returns {{helperDc: number|null, synergy: number, unnamed: number, ruined: boolean}}
 */
export function sideHelp({ leaderResult, helpers, boost = 0, max = undefined }) {
	// An opposed check has no DC, so the helpers' comes from the leader's result (p93).
	const dc = leaderResult == null ? null : helperDc({ dc: null, leaderResult });
	const help = cooperativeBonus(helpers.map((helper) => ({ ...helper, success: Boolean(helper.success) })), max);
	return { helperDc: dc, ...help, synergy: help.synergy > 0 ? help.synergy + boost : help.synergy };
}

/**
 * Who makes a splintered side's team check (p93, p372): the member with the
 * lowest bonus, the first of those tied.
 * @template {{id: string, bonus: number}} Member
 * @param {Member[]} members
 * @returns {Member|null}
 */
export function splinterRoller(members) {
	return teamRollers(members, "worst")[0] ?? null;
}

// ---------- Impact ----------

/**
 * @typedef {object} Participant
 * @property {boolean} foot     On foot, not in a vehicle.
 * @property {string} size      Size letter: the vehicle's, or the character's on foot.
 * @property {number} result    Their opposed check result this round.
 */

/**
 * @typedef {object} Collision
 * @property {string|null} formula A roll formula, or null for a flat amount.
 * @property {number} amount       A flat amount (a vehicle hit by the other side's check result), else 0.
 * @property {number} minus        Taken off the total, never below 0.
 * @property {string[]} types
 * @property {number} ap
 * @property {boolean} takedown
 */

/**
 * The collision damage an Impact Advantage chosen `count` times deals to its
 * winner and the opponent they pick (p369): by Table 5.6 when either is on
 * foot, at the chase's speed; 1d4 lethal, and 1d4 more per extra pick, when
 * both are; and each vehicle takes the other side's check result when both
 * drive. Each extra pick takes 4 off the winner's damage.
 * @param {object} input
 * @param {number} input.count
 * @param {number|null} input.speed The chase's speed in MPH (chaseSpeed).
 * @param {Participant} input.winner
 * @param {Participant} input.loser
 * @returns {{winner: Collision|null, loser: Collision|null}}
 */
export function impactDamage({ count, speed, winner, loser }) {
	const reduction = 4 * beyondFirst(count);
	const hit = (target, source) => {
		// Two on foot just hit each other: lethal damage, not collision (p369).
		if (target.foot && source.foot) return { formula: `${count}d4`, amount: 0, minus: 0, types: ["lethal"], ap: 0, takedown: false };
		if (!target.foot && !source.foot) {
			const ap = collisionDamage({ size: source.size, mph: speed ?? 0 })?.ap ?? 0;
			return { formula: null, amount: Math.max(0, source.result ?? 0), minus: 0, types: ["collision"], ap, takedown: false };
		}
		// One on foot: the vehicle hits the walker as an object, the walker hits the vehicle as a character.
		const damage = collisionDamage({ size: source.size, mph: speed ?? 0, character: source.foot });
		return damage ? { ...damage, amount: 0, minus: 0 } : null;
	};
	const winnerHit = hit(winner, loser);
	return {
		winner: winnerHit && reduction ? { ...winnerHit, minus: reduction } : winnerHit,
		loser: hit(loser, winner)
	};
}

// ---------- Dispositions ----------

/**
 * How far a Charm or Disappoint Advantage moves a disposition, and the limit
 * it stops at (p383, p389): an interrogation's Charm to Friendly at best, a
 * seduction's to Supportive, a Disappointment to Hostile at worst. Each
 * moves 1 grade, and 1 more for every 3 picks beyond the first. An
 * interrogation's Charm is the loser's feeling toward the winner and lasts
 * until the scene ends; a seduction's Charm and Disappoint are the Prey's
 * toward the Predator and last until the mission ends.
 * @param {string} type
 * @param {string} key "charm" or "disappoint".
 * @param {number} count
 * @param {string} winner The winning role.
 * @returns {{from: string, toward: string, steps: number, limit: string, lasts: "scene"|"mission"}|null}
 */
export function dispositionShift(type, key, count, winner) {
	if (count <= 0) return null;
	const grades = 1 + beyondFirst(count, 3);
	if (type === "interrogation" && key === "charm") return { from: otherRole(winner), toward: winner, steps: grades, limit: "friendly", lasts: "scene" };
	if (type !== "seduction") return null;
	if (key === "charm") return { from: "prey", toward: "predator", steps: grades, limit: "supportive", lasts: "mission" };
	if (key === "disappoint") return { from: "prey", toward: "predator", steps: -grades, limit: "hostile", lasts: "mission" };
	return null;
}

/**
 * Which way a conflict's disposition change moves a player character or villain, who has no disposition and takes a
 * personal shift instead (p460; M159): one step, by the shift's sign, or for a grade set outright, by whether it's
 * better or worse than neutral. A shift counts once, however many grades it carries.
 * @param {{steps?: number, grade?: string|null}} shift
 * @returns {-1|0|1}
 */
export function personalShiftSign({ steps = 0, grade = null } = {}) {
	if (grade) {
		const index = DISPOSITION_ORDER.indexOf(grade);
		const neutral = DISPOSITION_ORDER.indexOf("neutral");
		// Better grades come first.
		return index < 0 || index === neutral ? 0 : index < neutral ? 1 : -1;
	}
	return Math.sign(Math.trunc(Number(steps) || 0));
}

/**
 * A disposition after a shift that stops at a limit: never past it, and never
 * back from a grade already beyond it.
 * @param {string} grade
 * @param {number} steps Positive is better.
 * @param {string} limit
 * @returns {string}
 */
export function limitedShift(grade, steps, limit) {
	const index = DISPOSITION_ORDER.indexOf(dispositionOrNeutral(grade));
	const bound = DISPOSITION_ORDER.indexOf(limit);
	// Better grades come first, so improving lowers the index.
	if (steps > 0) return DISPOSITION_ORDER[index <= bound ? index : Math.max(bound, index - steps)];
	return DISPOSITION_ORDER[index >= bound ? index : Math.min(bound, index - steps)];
}

/**
 * The disposition a seduction's end leaves the Prey feeling toward the
 * Predator (p389): Helpful if the Predator wins, Adversarial if the Prey does.
 * @param {string} type
 * @param {"predator"|"prey"} winner
 * @returns {string|null}
 */
export const endingDisposition = (type, winner) => (type === "seduction" ? (winner === "predator" ? "helpful" : "adversarial") : null);

// ---------- Cover identities ----------

/**
 * @typedef {object} Identity A cover identity: an item's id and its Power Rating.
 * @property {string} id
 * @property {number} rating
 */

/**
 * What a Shred does to a side's cover identities (p372, p381, p387): the
 * lowest loses 1, and 1 more for every 2 picks beyond the first; one that
 * reaches 0 is blown, and the rest goes to the next lowest.
 * Permanent Record takes the winner's Wisdom modifier more (at least 1, p76; M93).
 * @param {Identity[]} identities
 * @param {number} count
 * @param {number} [extra=0] What the winner's abilities take off beyond it.
 * @returns {{id: string, from: number, to: number, blown: boolean}[]} The identities it changes.
 */
export function shredIdentities(identities, count, extra = 0) {
	let left = shredAmount(count, extra);
	const queue = identities.filter((entry) => entry.rating > 0).sort((a, b) => a.rating - b.rating).map((entry) => ({ ...entry }));
	const changed = new Map();
	while (left > 0 && queue.length) {
		const entry = queue[0];
		const record = changed.get(entry.id) ?? { id: entry.id, from: entry.rating, to: entry.rating, blown: false };
		record.to -= 1;
		entry.rating -= 1;
		left -= 1;
		if (record.to <= 0) {
			record.blown = true;
			queue.shift();
		}
		changed.set(entry.id, record);
	}
	return [...changed.values()];
}

/**
 * What a Fade does to a side's cover identities (p379, p387): the lowest
 * gains 1, and 1 more for every 2 picks beyond the first, up to 7; with none,
 * the side gains one at 2.
 * @param {Identity[]} identities
 * @param {number} count
 * @returns {{change: {id: string, from: number, to: number}|null, create: number|null}}
 */
export function fadeIdentities(identities, count) {
	const live = identities.filter((entry) => entry.rating > 0).sort((a, b) => a.rating - b.rating);
	// With none, the new identity is the lowest, so the extra picks raise it too (p379, p387; M157).
	if (!live.length) return { change: null, create: Math.min(FADE_MAX, FADE_NEW + beyondFirst(count, 2)) };
	const lowest = live[0];
	// Raised to 7 at most, never lowered (M157).
	const to = Math.max(lowest.rating, Math.min(FADE_MAX, lowest.rating + 1 + beyondFirst(count, 2)));
	return { change: to === lowest.rating ? null : { id: lowest.id, from: lowest.rating, to }, create: null };
}

// ---------- Alongside combat ----------

/**
 * What a chase run alongside combat does as the combat moves on (p367):
 * Strategies are chosen before the first Initiative Count of each combat
 * round, so a new combat round starts the next Conflict round; the opposed
 * check comes at the start of the (first) Predator's Initiative Count, so the
 * Strategies are revealed then; and outside actions fill the rest of the round.
 * @param {object} input
 * @param {string} input.step       The conflict's step.
 * @param {boolean} input.newRound  A combat round has just begun.
 * @param {boolean} input.predatorTurn The (first) Predator's Initiative Count has just come up.
 * @param {boolean} input.picked    Every pair has picked its Strategies.
 * @returns {"nextRound"|"reveal"|"remindPicks"|null}
 */
export function combatCue({ step, newRound, predatorTurn, picked }) {
	if (newRound && ["outside", "paused"].includes(step)) return "nextRound";
	if (predatorTurn && step === "choose") return picked ? "reveal" : "remindPicks";
	return null;
}
