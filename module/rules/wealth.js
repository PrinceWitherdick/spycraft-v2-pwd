/**
 * Wealth, Lifestyle, Possessions and Spending Cash (p217–219), and the
 * Faction or Freelance standing (p62, p219). Pure functions with no Foundry
 * dependency. Page numbers are PDF page indexes (printed page + 2).
 */

/** Each Wealth statistic starts at 1 and can't go above 10 (p217). */
export const WEALTH_STAT_MIN = 1;
export const WEALTH_STAT_MAX = 10;

/** The three Wealth statistics a character splits their Wealth between (p217), in the record sheet's order (p502). */
export const WEALTH_STATS = Object.freeze(["lifestyle", "spendingCash", "possessions"]);

/**
 * Wealth: the class Wealth total plus the Charisma modifier, if positive (p217).
 * @param {number} classWealth
 * @param {number} chaMod
 * @returns {number}
 */
export function wealthScore(classWealth, chaMod) {
	return classWealth + Math.max(0, chaMod);
}

/**
 * Wealth points put into the three statistics above their starting 1 each.
 * The book's first example (p217) has a Wealth of 3 become 2/2/2.
 * @param {{lifestyle: number, possessions: number, spendingCash: number}} stats
 * @returns {number}
 */
export function wealthAllocated(stats) {
	return WEALTH_STATS.reduce((total, key) => total + (stats[key] - WEALTH_STAT_MIN), 0);
}

/**
 * Table 4.1 (p218), by Lifestyle 1–10: how many people the home houses, the
 * Caliber of personal vehicle, and the Appearance modifier. Lifestyles 5 and
 * 10 may instead take `alternatives` options from lower Lifestyles.
 */
export const LIFESTYLE = Object.freeze([
	{ housing: 2, vehicle: 1, appearance: -2 },
	{ housing: 4, vehicle: 1, appearance: -1 },
	{ housing: 6, vehicle: 1, appearance: 0 },
	{ housing: 8, vehicle: 2, appearance: 0 },
	{ housing: 10, vehicle: 2, appearance: 1, alternatives: 2 },
	{ housing: 15, vehicle: 3, appearance: 1 },
	{ housing: 25, vehicle: 3, appearance: 2 },
	{ housing: 50, vehicle: 4, appearance: 2 },
	{ housing: 75, vehicle: 4, appearance: 3 },
	{ housing: 100, vehicle: 4, appearance: 4, alternatives: 3 }
]);

/**
 * @param {number} lifestyle 1–10.
 * @returns {{housing: number, vehicle: number, appearance: number, alternatives?: number}}
 */
export function lifestyleBenefits(lifestyle) {
	return LIFESTYLE[clampStat(lifestyle) - 1];
}

/** The homes a Lifestyle 10 character may keep from lower Lifestyles, three at most, as an agent stores them (Table 4.1 *, p218). */
export const HOME_SLOTS = Object.freeze(["first", "second", "third"]);

/**
 * The lower Lifestyles whose options a Lifestyle 5 or 10 character may take instead of their own (Table 4.1 *, p218):
 * any lower one but those that grant options themselves, so a Lifestyle 10 character can't take Lifestyle 5's "any two".
 * @param {number} lifestyle 1–10.
 * @returns {{count: number, from: number[]}} `count` 0 and none for a Lifestyle with no such choice.
 */
export function lifestyleOptions(lifestyle) {
	const own = clampStat(lifestyle);
	const count = LIFESTYLE[own - 1].alternatives ?? 0;
	if (!count) return { count: 0, from: [] };
	return { count, from: LIFESTYLE.map((row, index) => (row.alternatives ? 0 : index + 1)).filter((level) => level && level < own) };
}

/**
 * The homes an agent has chosen, as lifestyleHomes reads them: only the slots their Lifestyle has a choice for. What was
 * chosen at another Lifestyle stays stored but counts for nothing, since the sheet shows no select to clear it with: a
 * third home once Lifestyle 10 has fallen to 5, or any home at a Lifestyle with no such choice.
 * @param {number} lifestyle 1–10.
 * @param {Record<string, number>|null|undefined} stored The lower Lifestyle chosen in each of HOME_SLOTS, 0 for none.
 * @returns {number[]}
 */
export function homeChoices(lifestyle, stored) {
	return HOME_SLOTS.slice(0, lifestyleOptions(lifestyle).count).map((slot) => Math.trunc(Number(stored?.[slot])) || 0);
}

/**
 * The personal vehicles a Lifestyle gives (Table 4.1, p218): one up to its Caliber, or at Lifestyles 5 and 10 the
 * "any two" or "any three" vehicle options of lower Lifestyles. The options chosen can't be identical (Table 4.1 *),
 * and a vehicle option is its Caliber, so each one taken is a different Caliber: II and I at Lifestyle 5; IV, III and
 * II at Lifestyle 10. A vehicle of a lower Caliber may fill any of them (p218).
 * @param {number} lifestyle 1–10.
 * @returns {{count: number, caliber: number, calibers: number[]}} How many, the best Caliber, and each one's.
 */
export function personalVehicles(lifestyle) {
	const benefits = lifestyleBenefits(lifestyle);
	const { count, from } = lifestyleOptions(lifestyle);
	if (!count) return { count: 1, caliber: benefits.vehicle, calibers: [benefits.vehicle] };
	const offered = [...new Set(from.map((level) => LIFESTYLE[level - 1].vehicle))].sort((a, b) => b - a).slice(0, count);
	// The Lifestyle's own vehicle is the other choice, and is never worse than the best of the options.
	const calibers = offered.length > 1 ? offered : [benefits.vehicle];
	return { count: calibers.length, caliber: Math.max(benefits.vehicle, ...calibers), calibers };
}

/**
 * The homes a Lifestyle 5 or 10 character keeps instead of their own (Table 4.1 *, p218): each the home of a lower
 * Lifestyle, no two the same, none one that grants options itself, and no more than the "any two" or "any three".
 * @param {number} lifestyle 1–10.
 * @param {number[]} [chosen] The lower Lifestyles whose homes were chosen.
 * @returns {{allowed: number, from: number[], homes: {lifestyle: number, housing: number}[], housing: number,
 *   invalid: number[]}} The valid homes in order, the people they house together, and the choices that can't be taken
 *   (a repeat, one that isn't lower, one that grants options, or one past the count).
 */
export function lifestyleHomes(lifestyle, chosen = []) {
	const { count, from } = lifestyleOptions(lifestyle);
	const homes = [];
	const invalid = [];
	for (const value of chosen ?? []) {
		const level = Math.trunc(Number(value)) || 0;
		if (!level) continue;
		if (!from.includes(level) || homes.some((home) => home.lifestyle === level) || homes.length >= count) invalid.push(level);
		else homes.push({ lifestyle: level, housing: LIFESTYLE[level - 1].housing });
	}
	return { allowed: count, from, homes, housing: homes.reduce((sum, home) => sum + home.housing, 0), invalid };
}

/**
 * Table 4.2 (p219), by Possessions 1–10: personal gear picks as
 * `{count, caliber}`, highest Caliber first.
 */
export const POSSESSIONS = Object.freeze([
	[[1, 2], [2, 1]],
	[[1, 2], [3, 1]],
	[[1, 3], [1, 2], [3, 1]],
	[[1, 3], [2, 2], [3, 1]],
	[[1, 3], [2, 2], [4, 1]],
	[[2, 3], [2, 2], [4, 1]],
	[[2, 3], [3, 2], [4, 1]],
	[[2, 3], [3, 2], [5, 1]],
	[[3, 3], [3, 2], [5, 1]],
	[[1, 4], [3, 3], [3, 2], [5, 1]]
].map((picks) => Object.freeze(picks.map(([count, caliber]) => Object.freeze({ count, caliber })))));

/**
 * @param {number} possessions 1–10.
 * @returns {{count: number, caliber: number}[]}
 */
export function possessionPicks(possessions) {
	return POSSESSIONS[clampStat(possessions) - 1];
}

/**
 * Cash at the start of each mission: $100 × Spending Cash × Spending Cash (p219).
 * @param {number} spendingCash
 * @returns {number} Dollars.
 */
export function missionCash(spendingCash) {
	return 100 * spendingCash * spendingCash;
}

/** Faction characters start with 2 Reputation, Freelancers with $100,000 Net Worth, at any level (p62, p219). */
export const STARTING_REPUTATION = 2;
export const STARTING_NET_WORTH = 100000;

/**
 * What the GC may divide every Net Worth value by: the numbers the book names. Its Net Worth sidebar suggests 5, 10,
 * 100 or even 1,000 (p223), and the mission rewards' note 1/100 or 1/1,000 (p442); 1 is the standard scale.
 */
export const NET_WORTH_DIVISORS = Object.freeze([1, 5, 10, 100, 1000]);

/** @param {unknown} scale @returns {number} The scale, when it's one of NET_WORTH_DIVISORS; any other counts as 1. */
export const netWorthDivisor = (scale) => (NET_WORTH_DIVISORS.includes(Number(scale)) ? Number(scale) : 1);

/**
 * The starting Net Worth at the GC's Net Worth scale (p223, p442; M125).
 * @param {number} [scale=1] One of NET_WORTH_DIVISORS; any other counts as 1.
 * @returns {number}
 */
export const startingNetWorth = (scale = 1) => Math.round(STARTING_NET_WORTH / netWorthDivisor(scale));

/**
 * A Caliber as the book writes it, I to V.
 * @param {number} caliber
 * @returns {string}
 */
export function caliberNumeral(caliber) {
	return ["", "I", "II", "III", "IV", "V"][caliber] ?? String(caliber);
}

/**
 * Possessions written the way Table 4.2 does, e.g. "1/II, 3/I".
 * @param {{count: number, caliber: number}[]} picks
 * @returns {string}
 */
export function formatPossessions(picks) {
	return picks.map(({ count, caliber }) => `${count}/${caliberNumeral(caliber)}`).join(", ");
}

/* -------------------------------------------- */
/*  Moving Wealth between statistics (p217)      */
/* -------------------------------------------- */

/** Wealth moved between statistics costs 2 points for each 1 it gains (p217). */
export const REDISTRIBUTION_COST = 2;

/**
 * Move Wealth from one statistic to another between missions (p217): each point gained costs 2 from the other, which
 * can't drop below 1, and the gaining one can't pass 10. The point given up beyond each gained is lost.
 * @param {{lifestyle: number, possessions: number, spendingCash: number}} stats
 * @param {string} from A key of WEALTH_STATS.
 * @param {string} to   Another.
 * @param {number} gain Points wanted in `to`.
 * @returns {{gain: number, from: number, to: number, lost: number}} The points gained (fewer than asked when the
 *   statistics can't take them), both new scores and the points lost.
 */
export function redistributeWealth(stats, from, to, gain) {
	if (from === to || !WEALTH_STATS.includes(from) || !WEALTH_STATS.includes(to)) return { gain: 0, from: stats[from], to: stats[to], lost: 0 };
	const most = Math.min(Math.floor((stats[from] - WEALTH_STAT_MIN) / REDISTRIBUTION_COST), WEALTH_STAT_MAX - stats[to]);
	const taken = Math.max(0, Math.min(Math.trunc(gain) || 0, most));
	return { gain: taken, from: stats[from] - REDISTRIBUTION_COST * taken, to: stats[to] + taken, lost: (REDISTRIBUTION_COST - 1) * taken };
}

/* -------------------------------------------- */
/*  Cashing in (p222)                            */
/* -------------------------------------------- */

/** Each Reserve Common Item given up brings (1d20 + the Wisdom modifier) × $25, already on the agent (p222). */
export const RESERVE_ITEM_CASH = 25;

/**
 * What one Reserve Common Item given up brings (p222). A low Wisdom can't make it cost money.
 * @param {number} d20
 * @param {number} wisMod
 * @returns {number} Dollars.
 */
export const reserveItemCash = (d20, wisMod) => Math.max(0, d20 + wisMod) * RESERVE_ITEM_CASH;

/**
 * Money with a percentage added, rounded up: Financier's 20% on Reputation, Net Worth, a Reserve pick or a Reserve
 * Common Item cashed in (p25).
 * @param {number} amount Dollars.
 * @param {number} percent
 * @returns {number}
 */
export const withBonus = (amount, percent) => (percent > 0 ? Math.ceil(amount * (100 + percent) / 100) : amount);

/* -------------------------------------------- */
/*  Selling (p222–224)                           */
/* -------------------------------------------- */

/**
 * What an agent can sell themselves with Streetwise/Haggle (p222–223), and what each costs. The starting price falls
 * to 3/4 of street value when sold within `quick`, and to 1/4 within `rushed` ([count, unit]).
 * - `home` and `vehicle` lose that share of the Wealth points in Lifestyle, rounded up.
 * - `possession` and `commonItem` lose 1 Possessions point for each `every` sold, the first `free` each mission costing
 *   nothing. A Common Item's street value is the GC's, at most `maxValue`.
 * Mission gear and mission Common Items sell the same way, but cost Reputation or Net Worth instead (saleLoss, p224).
 */
export const SALES = Object.freeze({
	home: Object.freeze({ quick: [1, "month"], rushed: [1, "week"], lifestyleShare: 1 / 3 }),
	vehicle: Object.freeze({ quick: [1, "week"], rushed: [1, "day"], lifestyleShare: 1 / 4 }),
	possession: Object.freeze({ quick: [1, "day"], rushed: [1, "hour"], every: 3 }),
	commonItem: Object.freeze({ quick: [1, "hour"], rushed: [10, "minute"], every: 5, maxValue: 250 })
});

/** How soon a sale must close: in its own time, within the quick time, or within the rushed one (p222–223). */
export const SALE_HASTE = Object.freeze({ standard: 1, quick: 3 / 4, rushed: 1 / 4 });

/**
 * A sale's starting price before haggling (p222–223), rounded up.
 * @param {number} streetValue
 * @param {keyof SALE_HASTE} [haste="standard"]
 * @returns {number}
 */
export function saleStartingPrice(streetValue, haste = "standard") {
	return Math.ceil(Math.max(0, streetValue) * (SALE_HASTE[haste] ?? 1));
}

/**
 * The Wealth an agent loses selling their own things (p222–223): a share of the points in Lifestyle for the home or
 * personal vehicle, or every 3rd Possession (5th Common Item) sold in a mission costs a point of Possessions. No
 * statistic drops below 1.
 * @param {keyof SALES} kind
 * @param {object} input
 * @param {number} input.lifestyle
 * @param {number} input.possessions
 * @param {number} [input.sold=0] Of this kind already sold this mission.
 * @returns {{stat: "lifestyle"|"possessions", points: number}}
 */
export function saleWealthLoss(kind, { lifestyle, possessions, sold = 0 }) {
	const sale = SALES[kind];
	if (sale?.lifestyleShare) {
		const invested = Math.max(0, lifestyle - WEALTH_STAT_MIN);
		return { stat: "lifestyle", points: Math.min(invested, Math.ceil(invested * sale.lifestyleShare)) };
	}
	const due = sale?.every && (Math.trunc(sold) + 1) % sale.every === 0 ? 1 : 0;
	return { stat: "possessions", points: Math.min(Math.max(0, possessions - WEALTH_STAT_MIN), due) };
}

/* -------------------------------------------- */
/*  Reputation and Net Worth for picks (p223)    */
/* -------------------------------------------- */

/**
 * Whether one agent can pay a pick's Reputation or Net Worth in full (Table 4.6, p223): one agent pays it all, in one
 * currency, from what they have.
 * @param {number} have  The agent's Reputation or Net Worth.
 * @param {number} cost
 * @returns {boolean}
 */
export const canAffordPick = (have, cost) => cost > 0 && have >= cost;

/** One Reputation point is worth this much Net Worth (p223, and the vehicle tables' notes, p242–246). */
const NET_WORTH_PER_POINT = 50000;

/**
 * What an item that only Reputation or Net Worth buys costs (p227): the pick tables print it as "15/$750,000",
 * Reputation then Net Worth (Tables 4.9–4.15, p229–237). The vehicle tables print the Reputation alone, and the Net
 * Worth is that × $50,000 (p242–246), which is also what a missing or unreadable Net Worth falls back to.
 * @param {string|number|null|undefined} text
 * @returns {{reputation: number, netWorth: number}|null} Null when no cost is printed.
 */
export function parseStandingCost(text) {
	const [first, second = ""] = String(text ?? "").split("/");
	const reputation = Number.parseInt(first.replace(/[^\d]/g, ""), 10);
	if (!Number.isFinite(reputation) || reputation <= 0) return null;
	const dollars = Number.parseInt(second.replace(/[^\d]/g, ""), 10);
	return { reputation, netWorth: Number.isFinite(dollars) && dollars > 0 ? dollars : reputation * NET_WORTH_PER_POINT };
}

/**
 * A Reputation cost as the pick tables print one, with its Net Worth: 15 is "15/$750,000" (p242).
 * @param {number} reputation
 * @returns {string} "" for none.
 */
export function standingCostText(reputation) {
	const points = Math.trunc(Number(reputation)) || 0;
	return points > 0 ? `${points}/$${(points * NET_WORTH_PER_POINT).toLocaleString("en-US")}` : "";
}

/**
 * A Wealth statistic with what feats and origins add, 10 at most (Silver Spoon, Pack Rat, Home Sweet Home, p199). A 0 stays 0.
 * @param {number} value
 * @returns {number}
 */
export function raisedStat(value) {
	return Math.min(WEALTH_STAT_MAX, Math.trunc(Number(value)) || 0);
}

function clampStat(value) {
	return Math.min(WEALTH_STAT_MAX, Math.max(WEALTH_STAT_MIN, Math.trunc(value) || WEALTH_STAT_MIN));
}
