import { CHEAP_SHOT } from "./conditions.js";

/**
 * Hits, threats and drops (M65): what a hit, a threat or an opponent dropped gives the attacker or their team.
 * Pure: module/actions/hit-triggers.js reads the cards and combatants and keeps the records.
 * - A drop: a special character's wounds brought from above 0 to 0 or less, or a standard character knocked out or
 *   killed (Stone Cold p207, Glint of Madness p205, Overrun p46, Stare Down p68).
 * - Intimidate bonuses: Stone Cold's +1 a drop for the combat, at most +4 (p207), and Backhand's +4 morale against
 *   one opponent for 1 minute (p68).
 * - Overrun's final attacks, up to the Scout's class level in all (p46).
 * - Autofire Mastery's +2 for teammates' ranged attacks on an opponent for 1 full round, once a round per opponent
 *   (p182), and Brawling Supremacy's final attack for 2 non-final unarmed hits on one opponent in a round (p187).
 * - Gun-Fu's vengeance: an opponent's hit may be dealt back by the next attack on them, with an unarmed strike or a
 *   handgun (p86).
 * - Cheap Shot's add-ons: Crippling Strike's extra −1 or −5 ft. against a vulnerable opponent (p196), Submission
 *   Basics' doubled penalties with an unarmed attack, and Submission Supremacy's more than one a scene, each with a
 *   different penalty (p190).
 * - Undermine: a won Taunt bars the target's action dice and costs them the Cha modifier with Initiative and skill
 *   checks, for 1 round per Style feat (p207).
 * - Atemi: 1 temporary point of Str, Dex or Wis on a threat or critical until the scene ends, never below half the
 *   score, rounded up (p190).
 */

/**
 * Statuses that mean a character is down: knocked out, dying, dead or destroyed (p333–334). A standard character's
 * failed Damage save, or a special one fallen (module/actions/companions.js).
 */
export const DOWN_STATUSES = Object.freeze(["unconscious", "dying", "dead", "destroyed"]);

/**
 * Whether a hit dropped its target: a special character's wounds from above 0 to 0 or less ("decreases an opponent's
 * wound points to 0 or below", p207), or a standard character, who has no wound points, knocked out or killed (p334).
 * @param {object} input
 * @param {"special"|"standard"|"item"|null} input.kind How the target takes damage.
 * @param {{wounds?: number, statuses?: Iterable<string>}} input.before
 * @param {{wounds?: number, statuses?: Iterable<string>}} input.after
 * @returns {boolean}
 */
export function droppedBy({ kind, before, after }) {
	if (kind === "special") return (before?.wounds ?? 0) > 0 && (after?.wounds ?? 0) <= 0;
	if (kind !== "standard") return false;
	const down = (statuses) => [...(statuses ?? [])].some((id) => DOWN_STATUSES.includes(id));
	return !down(before?.statuses) && down(after?.statuses);
}

/** Stone Cold (p207): +1 with Intimidate checks for each opponent dropped this combat, at most +4. */
export const STONE_COLD = Object.freeze({ per: 1, max: 4 });

/**
 * Stone Cold's bonus for the drops so far this combat.
 * @param {number} drops
 * @param {number} [max=STONE_COLD.max] The rule's own limit.
 * @returns {number}
 */
export const dropBonus = (drops, max = STONE_COLD.max) => Math.max(0, Math.min(Math.trunc(Number(max) || 0), Math.trunc(Number(drops) || 0) * STONE_COLD.per));

/** Backhand (p68): a subdual unarmed hit gives +4 morale with Intimidate checks against that opponent for 1 minute. */
export const BACKHAND = Object.freeze({ value: 4, seconds: 60 });

/**
 * A character's Backhand bonuses, with one for this opponent put in or lengthened, and those run out dropped.
 * @param {{opponent: string, until: number}[]} entries
 * @param {string} opponent
 * @param {number} now Game time in seconds.
 * @returns {{opponent: string, until: number}[]}
 */
export function withBackhand(entries, opponent, now) {
	const kept = (entries ?? []).filter((entry) => entry.until > now && entry.opponent !== opponent);
	return [...kept, { opponent, until: now + BACKHAND.seconds }];
}

/**
 * Whether a character holds a Backhand bonus against an opponent now.
 * @param {{opponent: string, until: number}[]} entries
 * @param {string} opponent
 * @param {number} now
 * @returns {boolean}
 */
export const backhandAgainst = (entries, opponent, now) => Boolean(opponent) && (entries ?? []).some((entry) => entry.opponent === opponent && entry.until > now);

/**
 * Overrun's final attacks left (p46): up to the Scout's class level, made by them and their teammates together.
 * @param {number} used
 * @param {number} limit
 * @returns {number}
 */
export const overrunLeft = (used, limit) => Math.max(0, Math.trunc(Number(limit) || 0) - Math.max(0, Math.trunc(Number(used) || 0)));

/**
 * Autofire Mastery (p182): teammates' ranged attacks on the opponent gain +2 (the rule's `teamMark`) for 1 full round.
 * A shooter's team marks with one more for an opponent, or null when that opponent was marked this round already
 * (once a round per opponent, p182).
 * @param {{source: string, opponent: string, value: number, round: number}[]} marks
 * @param {{source: string, opponent: string, value: number, round: number}} entry
 * @returns {object[]|null}
 */
export function withTeamMark(marks, entry) {
	const held = marks ?? [];
	if (held.some((mark) => mark.opponent === entry.opponent && mark.round === entry.round)) return null;
	return [...held.filter((mark) => mark.opponent !== entry.opponent), entry];
}

/**
 * The bonus a ranged attack on an opponent gains from teammates' marks: the best one, since they're the same bonus.
 * @param {{opponent: string, value: number}[][]} teammates Each teammate's marks.
 * @param {string} opponent
 * @returns {number}
 */
export function teamMarkBonus(teammates, opponent) {
	const values = (teammates ?? []).flat().filter((mark) => mark?.opponent === opponent).map((mark) => Math.trunc(mark.value) || 0);
	return values.length ? Math.max(0, ...values) : 0;
}

/**
 * A character's unarmed hits this combat with one card's put in (a hit) or taken out (a miss, or a boost that turned
 * it), and other rounds' dropped.
 * @param {{card: string, opponent: string, round: number}[]} hits
 * @param {{card: string, opponent: string, round: number}} entry
 * @param {boolean} hit
 * @returns {object[]}
 */
export function withUnarmedHit(hits, entry, hit) {
	const kept = (hits ?? []).filter((item) => item.card !== entry.card && item.round === entry.round);
	return hit ? [...kept, entry] : kept;
}

/**
 * The card whose hit is a character's second non-final unarmed hit on an opponent this round, which gives Brawling
 * Supremacy's final attack (p187); null before then. Only the second gives one: the book gives 1 final attack.
 * @param {{card: string, opponent: string, round: number}[]} hits In the order they landed.
 * @param {string} opponent
 * @param {number} round
 * @returns {string|null}
 */
export function secondHitCard(hits, opponent, round) {
	const theirs = (hits ?? []).filter((item) => item.opponent === opponent && item.round === round);
	return theirs[1]?.card ?? null;
}

/**
 * Whether an attack may deal Gun-Fu's vengeance (p86): one that hits with an unarmed strike or a handgun.
 * @param {{kind?: string, category?: string, proficiency?: string}|null|undefined} weapon The attack card's featWeapon.
 * @returns {boolean}
 */
export const vengeanceWeapon = (weapon) => weapon?.kind === "unarmed" || weapon?.proficiency === "handgun" || weapon?.category === "handgun";

/**
 * A character's vengeance records with an opponent's latest hit put in: the next attack on them may deal this much.
 * @param {{opponent: string, amount: number}[]} entries
 * @param {string} opponent
 * @param {number} amount
 * @returns {{opponent: string, amount: number}[]}
 */
export function withVengeance(entries, opponent, amount) {
	const kept = (entries ?? []).filter((entry) => entry.opponent !== opponent);
	return amount > 0 ? [...kept, { opponent, amount: Math.trunc(amount) }] : kept;
}

/**
 * What a Cheap Shot adds to its weakness's usual −2 or −10 ft. (p357): as much again when Submission Basics doubles it
 * with an unarmed attack (p190), and Crippling Strike's −1 or −5 ft. against a vulnerable opponent (p196). Crippling
 * Strike's extra comes from the feat, not the trick, so it isn't doubled. Null when it adds nothing.
 * @param {string} weakness An attribute key, or "speed".
 * @param {{doubled?: boolean, crippling?: boolean}} [options]
 * @returns {object|null} Condition effects to add on top of the status's own.
 */
export function cheapShotAdds(weakness, { doubled = false, crippling = false } = {}) {
	const speed = weakness === "speed";
	const amount = (doubled ? (speed ? CHEAP_SHOT.speed : CHEAP_SHOT.checks) : 0) + (crippling ? (speed ? CRIPPLING_STRIKE.speed : CRIPPLING_STRIKE.checks) : 0);
	if (!amount) return null;
	return speed ? { speed: amount } : { skillAttributes: { [weakness]: amount }, attackAttributes: { [weakness]: amount } };
}

/**
 * A Cheap Shot's whole penalty: its weakness's usual −2 or −10 ft. (p357), and what cheapShotAdds puts on top.
 * @param {string} weakness An attribute key, or "speed".
 * @param {object|null} adds cheapShotAdds' result.
 * @returns {number} The checks' penalty, or the feet off Speed, both negative.
 */
export function cheapShotTotal(weakness, adds) {
	if (weakness === "speed") return CHEAP_SHOT.speed + (adds?.speed ?? 0);
	return CHEAP_SHOT.checks + (adds?.skillAttributes?.[weakness] ?? 0);
}

/** Crippling Strike's extra penalties (p196). */
export const CRIPPLING_STRIKE = Object.freeze({ checks: -1, speed: -5 });

/**
 * Why a Cheap Shot can't land, or null when it can (p357, p190): a character suffers 1 a scene, unless the attacker's
 * Submission Supremacy lets them land more, each with a different penalty.
 * @param {string[]} landed The weaknesses already landed on the character this scene.
 * @param {string} weakness
 * @param {boolean} repeat The attacker may Cheap Shot them again.
 * @returns {"already"|"sameWeakness"|null}
 */
export function cheapShotRefusal(landed, weakness, repeat) {
	if (!landed?.length) return null;
	if (!repeat) return "already";
	return landed.includes(weakness) ? "sameWeakness" : null;
}

/**
 * Undermine's hold on a Taunt's loser (p207): no action dice, and a morale penalty of the taunter's Cha modifier with
 * Initiative and skill checks, for 1 round per Style feat the taunter has.
 * @param {{chaMod: number, styleFeats: number}} input
 * @returns {{rounds: number, adds: object|null}}
 */
export function undermineHold({ chaMod, styleFeats }) {
	const penalty = Math.max(0, Math.trunc(Number(chaMod) || 0));
	return { rounds: Math.max(1, Math.trunc(Number(styleFeats) || 0)), adds: penalty ? { initiative: -penalty, skill: -penalty } : null };
}

/** The attributes an Atemi may lower (p190). */
export const ATEMI_ATTRIBUTES = Object.freeze(["str", "dex", "wis"]);

/**
 * How much an Atemi takes off an attribute (p190): its point, but never below half the score before any Atemi,
 * rounded up.
 * @param {object} input
 * @param {number} input.score The score as it stands, earlier Atemis included.
 * @param {number} input.already What earlier Atemis this scene took off it.
 * @param {number} [input.amount=1]
 * @returns {number}
 */
export function atemiLoss({ score, already = 0, amount = 1 }) {
	const normal = Math.trunc(Number(score) || 0) + Math.max(0, Math.trunc(Number(already) || 0));
	const floor = Math.ceil(normal / 2);
	return Math.max(0, Math.min(Math.trunc(amount), Math.trunc(Number(score) || 0) - floor));
}

/**
 * Condition effects added together, as a status that's gained again adds its numbers (an Atemi's on top of the last).
 * @param {object|null|undefined} first
 * @param {object|null|undefined} second
 * @returns {object}
 */
export function sumAdds(first, second) {
	const total = {};
	for (const source of [first, second]) {
		for (const [key, value] of Object.entries(source ?? {})) {
			if (typeof value === "number") total[key] = (total[key] ?? 0) + value;
			else if (value && typeof value === "object") total[key] = sumAdds(total[key], value);
		}
	}
	return total;
}
