/**
 * Buying skill ranks, focuses and the numbers a skill shows on the sheet
 * (Chapter 2). Pure functions with no Foundry dependency. Page numbers are
 * PDF page indexes (printed page + 2).
 */

import { maxSkillRank } from "./core-tables.js";
import { wholeNumber } from "./modifiers.js";

/**
 * Skill points per rank (p89): 1 in a class skill, 2 cross-class. Which
 * skills are class skills depends on the Career Level spending the points
 * (see spendSkillPoints). Well-Rounded prices a skill's first 3 ranks at 1
 * whatever the skill (p203).
 * @param {boolean} classSkill
 * @param {number} [rank=Infinity]  Which rank of the skill this is, 1 for the first.
 * @param {number} [cheapRanks=0]   Ranks up to which every rank costs 1.
 * @returns {number}
 */
export function rankCost(classSkill, rank = Infinity, cheapRanks = 0) {
	return classSkill || rank <= cheapRanks ? 1 : 2;
}

/**
 * What some ranks of one skill cost, bought on top of those already held (p89, p203).
 * @param {number} ranks
 * @param {number} before        Ranks held before these.
 * @param {boolean} classSkill
 * @param {number} [cheapRanks=0] Ranks up to which every rank costs 1 (Well-Rounded).
 * @returns {number}
 */
export function ranksCost(ranks, before, classSkill, cheapRanks = 0) {
	if (classSkill) return ranks;
	const cheap = Math.max(0, Math.min(ranks, cheapRanks - before));
	return cheap + 2 * (ranks - cheap);
}

/**
 * The points a character's rules set aside for one skill each (Field of Expertise's key skill, Plausible
 * Deniability's Bureaucracy, p76, p86): `skillPointsFor` effects, each naming its `skill`, their values worked out.
 * @param {object[]} rules As module/rules/feat-rules.js sourceRules gives them.
 * @returns {{skill: string, points: number}[]}
 */
export function earmarkedSkillPoints(rules) {
	return (rules ?? []).filter((rule) => rule.kind === "effect" && rule.key === "skillPointsFor" && rule.skill)
		.map((rule) => ({ skill: rule.skill, points: Math.max(0, Number(rule.value) || 0) }))
		.filter((entry) => entry.points > 0);
}

/**
 * What one more rank of a skill costs from I Can Swim's banked points before a check (p202), or null when it can't
 * be bought: no banked points, the skill at its maximum, or too few points left. Points for that skill alone (Field
 * of Expertise's) count too.
 * @param {object} input
 * @param {number|null} input.banked The points banked, null without the feat.
 * @param {number} [input.earmarked=0] Points left that must buy this skill's ranks.
 * @param {number} input.cost       The next rank's price.
 * @param {number} input.ranks
 * @param {number} input.max
 * @returns {number|null}
 */
export function bankedRankCost({ banked, earmarked = 0, cost, ranks, max }) {
	if (banked == null || ranks >= max) return null;
	return cost <= banked + Math.max(0, earmarked) ? cost : null;
}

/**
 * Ranks held with Talented's pairs counted (p203): each rank bought in one skill of a pair also gives one in the
 * other, neither past its maximum. The ranks a pair gives don't give more in turn.
 * Only the ranks bought while the feat is held count: a pair's third entry is the Career Level the feat was taken
 * at, and `boughtSince` gives the ranks a skill was bought from then (F-196).
 * @param {Record<string, number>} held   Ranks bought, per skill.
 * @param {(string|number)[][]} pairs    The pairs of skills, each from a Basic Skill feat, and the level it came at.
 * @param {(key: string) => number} maxOf The most ranks a skill may hold.
 * @param {(key: string, level: number) => number} [boughtSince] The ranks of a skill bought from a Career Level on.
 * @returns {Record<string, number>} A new record, or `held` itself with no pairs.
 */
export function pairedRanks(held, pairs, maxOf, boughtSince = (key) => held[key] ?? 0) {
	if (!pairs?.length) return held;
	const result = { ...held };
	const gained = {};
	for (const [a, b, since = 1] of pairs) {
		if (!a || !b || a === b) continue;
		gained[a] = (gained[a] ?? 0) + boughtSince(b, since);
		gained[b] = (gained[b] ?? 0) + boughtSince(a, since);
	}
	for (const [key, more] of Object.entries(gained)) {
		const own = held[key] ?? 0;
		result[key] = Math.max(own, Math.min(maxOf(key), own + more));
	}
	return result;
}

/**
 * @typedef {object} SkillLevel  One Career Level as it spends skill points.
 * @property {number} budget                 The level's skill points: its class's, with the Int of the time, plus the origin's.
 * @property {Iterable<string>} classSkills  Class skills for the points this level gives: its class's, the origin's and
 *   any a campaign quality adds.
 * @property {Record<string, number>} [maxBonus] Skills whose maximum rank an origin raises at this level (p24–25).
 */

/**
 * Most ranks a skill may hold at a Career Level: Level + 3 (p89), plus any
 * rise the origin gives it there.
 * @param {SkillLevel} level
 * @param {number} index The level's index (Level 1 is 0).
 * @param {string} key
 * @returns {number}
 */
const levelMax = (level, index, key) => maxSkillRank(index + 1) + (level.maxBonus?.[key] ?? 0);

/**
 * The ranks an agent holds in each skill: those bought at the Career Levels
 * they have. Ranks recorded against a level since lost don't count, and a
 * Level 0 character holds none (p29).
 * @param {Record<string, number[]>} bought Ranks bought per skill at each Career Level, Level 1 first.
 * @param {number} careerLevel
 * @returns {Record<string, number>}
 */
export function ranksHeld(bought, careerLevel) {
	return Object.fromEntries(Object.entries(bought).map(([key, perLevel]) => [key,
		(perLevel ?? []).slice(0, careerLevel).reduce((sum, ranks) => sum + (ranks || 0), 0)]));
}

/**
 * Spend each Career Level's skill points on the ranks bought with them. A
 * level's points are priced by the class that gave them: 1 per rank in that
 * class's skills, 2 per rank in any other (p66, p89). A level's points are its
 * own, so what one level leaves unspent doesn't pay for another's ranks. No
 * skill may have more than Career Level + 3 ranks, counting only the levels up
 * to the one the ranks were bought at (p89).
 *
 * Bonus skill points (Training, Evolved Mind, Hyperconscious, p80, p203) belong
 * to no level: they buy 1 rank a point whatever the skill, so they pay first for
 * the cross-class ranks of a level that's short, earliest level first.
 *
 * Points that must buy one skill's ranks (Field of Expertise's key skill, Plausible Deniability's Bureaucracy,
 * p76, p86) pay that skill's costs first, a point for a point, earliest level first: its class-skill ranks, then
 * its cross-class ones. What they don't pay for is left for that skill.
 * @param {object} input
 * @param {SkillLevel[]} input.levels         One per Career Level, Level 1 first.
 * @param {Record<string, number[]>} input.bought Ranks bought per skill at each Career Level.
 * @param {number} [input.bonus=0]            Bonus skill points.
 * @param {{skill: string, points: number}[]} [input.earmarked] Points for one skill each.
 * @param {number} [input.cheapRanks=0]       Ranks up to which every rank costs 1 (Well-Rounded, p203).
 * @param {number} [input.cheapFrom=1]        The Career Level from which they do: the one Well-Rounded was taken at.
 * @returns {{
 *   levels: {budget: number, spent: number, remaining: number, bonus?: number}[],
 *   budget: number, spent: number,
 *   bonus: {total: number, used: number},
 *   earmarked: {skill: string, total: number, used: number}[],
 *   overspent: number[],
 *   overMax: string[],
 *   stale: number,
 *   waiting: number
 * }} `overspent` lists the Career Levels spending more than they have, `overMax` the skills over
 *   the limit at some level, `stale` the ranks recorded against levels the agent no longer has, and
 *   `waiting` those a Level 0 agent has recorded for Level 1, which count once it's taken. A level's `bonus` is the
 *   bonus points it used, and its `remaining` counts what they paid for. `earmarked` has one entry per skill.
 */
export function spendSkillPoints({ levels, bought, bonus = 0, earmarked = [], cheapRanks = 0, cheapFrom = 1 }) {
	const classSets = levels.map((level) => new Set(level.classSkills));
	const spending = levels.map((level) => ({ budget: level.budget, spent: 0, remaining: level.budget }));
	const cross = levels.map(() => 0);
	// What each level spent on each skill: the ranks, and how many of them cost 2.
	const parts = levels.map(() => ({}));
	const overMax = [];
	let stale = 0;
	let waiting = 0;
	for (const [key, perLevel] of Object.entries(bought)) {
		let held = 0;
		let over = false;
		(perLevel ?? []).forEach((ranks, index) => {
			if (!ranks) return;
			if (!levels.length && index === 0) {
				waiting += ranks;
				return;
			}
			if (index >= levels.length) {
				stale += ranks;
				return;
			}
			const classSkill = classSets[index].has(key);
			// Well-Rounded prices only the ranks bought once it's held (p203; F-196).
			const cost = ranksCost(ranks, held, classSkill, index + 1 >= cheapFrom ? cheapRanks : 0);
			spending[index].spent += cost;
			cross[index] += cost - ranks;
			parts[index][key] = { ones: ranks - (cost - ranks), twos: cost - ranks };
			held += ranks;
			if (held > levelMax(levels[index], index, key)) over = true;
		});
		if (over) overMax.push(key);
	}
	// Points for one skill, merged by skill.
	const marked = new Map();
	for (const { skill, points } of earmarked ?? []) {
		if (skill && points > 0) marked.set(skill, (marked.get(skill) ?? 0) + points);
	}
	const earmarkedUsed = [...marked].map(([skill, total]) => {
		let left = total;
		spending.forEach((level, index) => {
			const part = parts[index][skill];
			if (!part || !left) return;
			const ones = Math.min(left, part.ones);
			part.ones -= ones;
			left -= ones;
			// A cross-class rank takes 2 of them; an odd point left pays half of one.
			const twos = Math.min(left, 2 * part.twos);
			const whole = Math.floor(twos / 2);
			part.twos -= whole;
			cross[index] -= whole;
			left -= twos;
			level.spent -= ones + twos;
		});
		return { skill, total, used: total - left };
	});
	let pool = Math.max(0, bonus);
	let covered = 0;
	spending.forEach((level, index) => {
		const short = level.spent - level.budget;
		if (short <= 0 || !pool) return;
		// A bonus point buys a cross-class rank whole (saving 2) or a class skill's rank (saving 1).
		const needed = short <= 2 * cross[index] ? Math.ceil(short / 2) : cross[index] + (short - 2 * cross[index]);
		const used = Math.min(pool, needed);
		const value = Math.min(short, used <= cross[index] ? 2 * used : 2 * cross[index] + (used - cross[index]));
		level.bonus = used;
		level.spent -= value;
		covered += used;
		pool -= used;
	});
	for (const level of spending) level.remaining = level.budget - level.spent;
	const sum = (list, field) => list.reduce((total, entry) => total + entry[field], 0);
	return {
		levels: spending,
		budget: sum(spending, "budget") + Math.max(0, bonus) + sum(earmarkedUsed, "total"),
		spent: sum(spending, "spent") + covered + sum(earmarkedUsed, "used"),
		bonus: { total: Math.max(0, bonus), used: covered },
		earmarked: earmarkedUsed,
		overspent: spending.flatMap((level, index) => (level.remaining < 0 ? [index + 1] : [])),
		overMax,
		stale,
		waiting
	};
}

/**
 * The Career Levels that bought ranks in other skills while a skill that must
 * come first was short of its maximum there (Unlocked Potential, p203).
 * @param {SkillLevel[]|{maxBonus?: Record<string, number>}[]} levels One per Career Level, Level 1 first.
 * @param {Record<string, number[]>} bought Ranks bought per skill at each Career Level.
 * @param {string[]} first The skills that come first.
 * @returns {number[]}
 */
export function maxFirstProblems(levels, bought, first) {
	const wanted = (first ?? []).filter(Boolean);
	if (!wanted.length) return [];
	return levels.flatMap((level, index) => {
		const short = wanted.some((key) => (bought[key] ?? []).slice(0, index + 1).reduce((sum, ranks) => sum + (ranks || 0), 0)
			< levelMax(level, index, key));
		const elsewhere = Object.entries(bought).some(([key, perLevel]) => !wanted.includes(key) && (perLevel?.[index] ?? 0) > 0);
		return short && elsewhere ? [index + 1] : [];
	});
}

/**
 * One Career Level's spending, as a respec walks through the levels in turn
 * (p66, p89): for each skill, the ranks held before the level, those bought
 * at it, what those cost at its class's prices, and the most it may hold
 * there; and the level's points spent and left.
 * @param {object} input
 * @param {SkillLevel[]} input.levels         One per Career Level, Level 1 first.
 * @param {Record<string, number[]>} input.bought Ranks bought per skill at each Career Level.
 * @param {number} input.index                The level's index (Level 1 is 0).
 * @param {number} [input.cheapRanks=0]       Ranks up to which every rank costs 1 (Well-Rounded, p203).
 * @returns {{
 *   budget: number, spent: number, remaining: number,
 *   skills: Record<string, {before: number, here: number, after: number, cost: number, classSkill: boolean, max: number, over: boolean}>
 * }} Each skill's `cost` is its next rank's.
 */
export function levelSpending({ levels, bought, index, cheapRanks = 0 }) {
	const level = levels[index];
	const classSkills = new Set(level.classSkills);
	const skills = {};
	let spent = 0;
	for (const [key, perLevel] of Object.entries(bought)) {
		const list = perLevel ?? [];
		const before = list.slice(0, index).reduce((sum, ranks) => sum + (ranks || 0), 0);
		const here = list[index] || 0;
		const classSkill = classSkills.has(key);
		const cost = rankCost(classSkill, before + here + 1, cheapRanks);
		const max = levelMax(level, index, key);
		spent += ranksCost(here, before, classSkill, cheapRanks);
		skills[key] = { before, here, after: before + here, cost, classSkill, max, over: before + here > max };
	}
	return { budget: level.budget, spent, remaining: level.budget - spent, skills };
}

/**
 * One skill's per-level record with the ranks bought at one Career Level set.
 * @param {number[]} perLevel Ranks bought at each Career Level.
 * @param {number} index      The Career Level's index (Level 1 is 0).
 * @param {number} ranks
 * @returns {number[]}
 */
export function setRanksAt(perLevel, index, ranks) {
	const result = Array.from({ length: Math.max(perLevel.length, index + 1) }, (_, other) => perLevel[other] || 0);
	result[index] = wholeNumber(ranks);
	return trimmed(result);
}

/**
 * A per-level record without the trailing zeros, which carry nothing.
 * @param {number[]} perLevel
 * @returns {number[]}
 */
function trimmed(perLevel) {
	const result = [...perLevel];
	while (result.length && !result.at(-1)) result.pop();
	return result;
}

/**
 * Spread a skill's ranks over Career Levels when nothing says which level
 * bought them (agents from before ranks were recorded per level): as early as
 * the rank limit allows, the rest at the last level.
 * @param {number} ranks
 * @param {number} careerLevel
 * @returns {number[]}
 */
export function spreadRanks(ranks, careerLevel) {
	const levels = Math.max(1, careerLevel);
	const result = [];
	let left = wholeNumber(ranks);
	for (let index = 0; index < levels; index++) {
		const room = maxSkillRank(index + 1) - result.reduce((sum, count) => sum + count, 0);
		const placed = index === levels - 1 ? left : Math.min(left, Math.max(0, room));
		result.push(placed);
		left -= placed;
	}
	return trimmed(result);
}

/**
 * Buy the given totals again, level by level, as cheaply as the levels' own
 * points and class skills allow: first every rank a level can buy as a class
 * skill, starting with the skills the fewest levels count as class skills,
 * then the rest cross-class wherever points are left, earliest first. Ranks
 * that fit nowhere go to the last level, where they show as overspent. The
 * rank limit at each level is kept (p89).
 * @param {object} input
 * @param {Record<string, number>} input.totals
 * @param {SkillLevel[]} input.levels
 * @param {number} [input.cheapRanks=0] Ranks up to which every rank costs 1 (Well-Rounded, p203).
 * @returns {Record<string, number[]>} Ranks bought per skill at each Career Level.
 */
export function distributeRanks({ totals, levels, cheapRanks = 0 }) {
	const count = levels.length;
	const classSets = levels.map((level) => new Set(level.classSkills));
	const budget = levels.map((level) => level.budget);
	const placed = Object.fromEntries(Object.keys(totals).map((key) => [key, Array(count).fill(0)]));
	const left = { ...totals };
	/** Most ranks of a skill level `index` can still add without breaking a later level's limit. */
	const room = (key, index) => {
		let least = Infinity;
		let held = placed[key].slice(0, index).reduce((sum, ranks) => sum + ranks, 0);
		for (let later = index; later < count; later++) {
			held += placed[key][later];
			least = Math.min(least, levelMax(levels[later], later, key) - held);
		}
		return Math.max(0, least);
	};
	const buy = (key, index, cost) => {
		const ranks = Math.min(left[key], room(key, index), Math.floor(Math.max(0, budget[index]) / cost));
		placed[key][index] += ranks;
		left[key] -= ranks;
		budget[index] -= ranks * cost;
	};
	const scarcity = (key) => classSets.filter((set) => set.has(key)).length;
	const order = Object.keys(totals).sort((a, b) => scarcity(a) - scarcity(b));
	for (let index = 0; index < count; index++) {
		for (const key of order) if (classSets[index].has(key)) buy(key, index, 1);
	}
	// Well-Rounded's first ranks cost 1 cross-class too, so they're bought a rank at a time.
	const heldBy = (key, index) => placed[key].slice(0, index + 1).reduce((sum, ranks) => sum + ranks, 0);
	for (let index = 0; index < count; index++) {
		for (const key of order) {
			if (classSets[index].has(key)) continue;
			while (cheapRanks > 0 && left[key] > 0 && heldBy(key, index) < cheapRanks && room(key, index) > 0 && budget[index] >= 1) {
				placed[key][index] += 1;
				left[key] -= 1;
				budget[index] -= 1;
			}
			buy(key, index, 2);
		}
	}
	if (count) for (const key of order) placed[key][count - 1] += left[key];
	return Object.fromEntries(Object.entries(placed).map(([key, perLevel]) => [key, trimmed(perLevel)]));
}

/** The highest a result cap may be raised by an origin (Table 1.2, p21). */
export const ORIGIN_RESULT_CAP_LIMIT = 60;

/**
 * Skills whose checks take the Lifestyle Appearance modifier (p218).
 */
export const APPEARANCE_SKILLS = Object.freeze(["cultures", "impress", "networking", "profession"]);

/** Every skill's threat range starts at 20 (p98). */
export const BASE_THREAT = 20;

/** Every skill's error range starts at 1 (p98); being untrained widens it by 2 (p94). */
export const BASE_ERROR = 1;
export const UNTRAINED_ERROR = 2;

/**
 * Focuses a focus skill earns on its own: 1 at Career Level 1 and 1 for
 * every 4 ranks bought (p100).
 * @param {number} ranks
 * @param {number} careerLevel
 * @returns {number}
 */
export function focusesEarned(ranks, careerLevel) {
	return (careerLevel >= 1 ? 1 : 0) + Math.floor(ranks / 4);
}

/**
 * Focuses the character may spread across focus skills as they like: the Int
 * modifier at Career Level 1, if positive (p100).
 * @param {number} intModAtFirstLevel
 * @param {number} careerLevel
 * @returns {number}
 */
export function freeFocuses(intModAtFirstLevel, careerLevel) {
	return careerLevel >= 1 ? Math.max(0, intModAtFirstLevel) : 0;
}

/**
 * A character's bonus with a skill from its sheet's bonuses, one an attribute (module/rules/character.js
 * skillBonuses): the attribute's, or the best of them without it.
 * @param {{attribute: string, total: number}[]} bonuses
 * @param {string} [attribute]
 * @returns {number|null} Null without any bonus.
 */
export function bonusWith(bonuses, attribute) {
	const entry = (bonuses ?? []).find((each) => each.attribute === attribute);
	const value = entry ? Number(entry.total) : Math.max(...(bonuses ?? []).map((each) => Number(each.total)).filter(Number.isFinite), -Infinity);
	return Number.isFinite(value) ? value : null;
}

/**
 * Posing as a member of a profession, or spotting such a pose (p148): with 1 or more Profession ranks, the Profession
 * bonus may stand in for the check's own. By check key, "skill.check".
 */
export const PROFESSION_POSE = Object.freeze({
	pose: Object.freeze(["bluff.deception", "falsify.disguise"]),
	spot: Object.freeze(["notice.awareness", "search.perception", "senseMotive.detectLie"]),
	ranks: 1
});

/**
 * What using the Profession bonus in place of a check's own adds to it (p148): the best Profession bonus less the
 * check's, or null when the pose rule doesn't cover the check or the character hasn't the ranks.
 * @param {string} skill
 * @param {string} check
 * @param {object} input
 * @param {number} input.professionRanks
 * @param {number} input.professionBonus The best of the character's Profession bonuses.
 * @param {number} input.ownBonus        The check's own skill bonus, with the attribute chosen.
 * @returns {number|null}
 */
export function professionPoseModifier(skill, check, { professionRanks, professionBonus, ownBonus }) {
	return professionPoseApplies(skill, check, professionRanks) ? professionBonus - ownBonus : null;
}

/**
 * Whether the Profession bonus may stand in for a check's own (p148): a posing or spotting check, with the ranks.
 * @param {string} skill
 * @param {string} check
 * @param {number} professionRanks
 * @returns {boolean}
 */
export function professionPoseApplies(skill, check, professionRanks) {
	const key = `${skill}.${check}`;
	return [...PROFESSION_POSE.pose, ...PROFESSION_POSE.spot].includes(key) && professionRanks >= PROFESSION_POSE.ranks;
}

/**
 * Whether the Profession bonus may stand in for a check now (p148; M141): the page gives it "when you assume a disguise
 * or cover identity" as a member of the profession, and to someone detecting one. The Disguise check makes the
 * disguise, so it always may; Deception only while the character wears a disguise or cover identity; the spotting
 * checks only against someone who does. Whether the profession matches the one posed as is the GC's call.
 * @param {string} key "skill.check".
 * @param {{wearing?: boolean, facing?: boolean}} input Whether the roller is in a disguise or cover identity, and
 *   whether the check is against someone who is.
 * @returns {boolean}
 */
export function professionPoseInPlay(key, { wearing = false, facing = false } = {}) {
	if (key === "falsify.disguise") return true;
	if (PROFESSION_POSE.pose.includes(key)) return Boolean(wearing);
	return PROFESSION_POSE.spot.includes(key) && Boolean(facing);
}
