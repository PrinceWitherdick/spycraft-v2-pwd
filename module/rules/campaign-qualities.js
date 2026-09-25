/**
 * Campaign qualities (p407–410): switches that bend the core rules to suit a
 * genre. Each carries an XP modifier for the missions it's scripted into, a
 * price in GC action dice where the GC may add it during play, and whether
 * it's only for whole seasons. `campaignEffects` folds the active ones into
 * one plain object of overrides that the other rules modules take as an
 * option, so they stay pure. Page numbers are PDF page indexes (printed page + 2).
 */

import { DIE_STEPS } from "./action-dice.js";
import { MAX_LEVEL } from "./core-tables.js";

/**
 * @typedef {object} CampaignQuality
 * @property {number} xp            Added to the base XP reward of each mission it's scripted into (p407, p437).
 * @property {number|null} gcDice   GC action dice to add it during a mission's Intel Phase (p400); null if it can't be added that way.
 * @property {boolean} [seasons]    Only for whole seasons, never a single mission.
 * @property {boolean} [applied]    The system applies what it does (or most of it: docs/design/architecture.md
 *   lists what's left to the table); otherwise the sheet reminds.
 * @property {string} [feats]       The feat tree a "feat choice" quality opens (The Circuit and the like).
 * @property {number} page
 */

/** @type {Record<string, CampaignQuality>} */
export const CAMPAIGN_QUALITIES = Object.freeze({
	bigBudget: { xp: 0, gcDice: null, seasons: true, applied: true, page: 408 },
	blackAndWhite: { xp: 0, gcDice: null, page: 408 },
	bleak: { xp: 75, gcDice: null, applied: true, page: 408 },
	blockbuster: { xp: 0, gcDice: 2, page: 408 },
	bloodbath: { xp: 0, gcDice: 2, page: 408 },
	bottomlessClip: { xp: -25, gcDice: 1, page: 408 },
	bulletproof: { xp: -75, gcDice: 1, applied: true, page: 408 },
	cakewalk: { xp: -75, gcDice: 1, applied: true, page: 408 },
	catchPhrase: { xp: -25, gcDice: 1, page: 408 },
	theCircuit: { xp: 0, gcDice: null, seasons: true, feats: "chase", page: 408 },
	clandestine: { xp: 0, gcDice: null, seasons: true, feats: "covert", page: 408 },
	comedyOfErrors: { xp: 75, gcDice: 3, applied: true, page: 408 },
	commonSpectacle: { xp: -25, gcDice: null, seasons: true, applied: true, page: 408 },
	corrupt: { xp: -25, gcDice: 1, applied: true, page: 408 },
	diplomatic: { xp: -25, gcDice: 1, applied: true, page: 408 },
	eliteOps: { xp: 0, gcDice: null, seasons: true, feats: "basicSkill", page: 408 },
	faction: { xp: 0, gcDice: null, seasons: true, applied: true, page: 409 },
	fastAttributes: { xp: -75, gcDice: null, seasons: true, applied: true, page: 409 },
	fastFeats: { xp: -50, gcDice: null, seasons: true, applied: true, page: 409 },
	fastGrowth: { xp: 0, gcDice: null, seasons: true, applied: true, page: 409 },
	fastInterests: { xp: -25, gcDice: null, seasons: true, applied: true, page: 409 },
	fastProficiencies: { xp: -25, gcDice: null, seasons: true, applied: true, page: 409 },
	featPurchase: { xp: 0, gcDice: null, seasons: true, page: 409 },
	fragile: { xp: 0, gcDice: null, seasons: true, applied: true, page: 409 },
	freelance: { xp: 0, gcDice: null, seasons: true, applied: true, page: 409 },
	gladiators: { xp: 0, gcDice: null, seasons: true, page: 409 },
	theGreatGame: { xp: 0, gcDice: null, seasons: true, feats: "tradecraft", page: 409 },
	gritty: { xp: 100, gcDice: 4, applied: true, page: 409 },
	guerillaWarfare: { xp: 0, gcDice: null, seasons: true, feats: "terrain", page: 409 },
	gunmen: { xp: 0, gcDice: null, seasons: true, applied: true, page: 409 },
	historical: { xp: 0, gcDice: null, seasons: true, page: 409 },
	hybrid: { xp: 0, gcDice: null, seasons: true, page: 409 },
	jackOfAllTrades: { xp: 0, gcDice: null, seasons: true, applied: true, page: 409 },
	theMarket: { xp: 0, gcDice: null, seasons: true, feats: "gear", page: 409 },
	mellow: { xp: -75, gcDice: null, applied: true, page: 409 },
	mercenary: { xp: 0, gcDice: null, seasons: true, feats: "basicCombat", page: 410 },
	modular: { xp: 0, gcDice: null, seasons: true, page: 410 },
	omniCompetent: { xp: -100, gcDice: 1, applied: true, page: 410 },
	paranoid: { xp: 0, gcDice: 2, page: 410 },
	rareSpectacle: { xp: 25, gcDice: 4, applied: true, page: 410 },
	revolvingDoor: { xp: 0, gcDice: null, seasons: true, page: 410 },
	routine: { xp: 0, gcDice: null, seasons: true, page: 410 },
	shoeStringBudget: { xp: 0, gcDice: null, seasons: true, applied: true, page: 410 },
	slowAttributes: { xp: 75, gcDice: null, seasons: true, applied: true, page: 410 },
	slowFeats: { xp: 50, gcDice: null, seasons: true, applied: true, page: 410 },
	slowGrowth: { xp: 0, gcDice: null, seasons: true, applied: true, page: 410 },
	slowInterests: { xp: 25, gcDice: null, seasons: true, applied: true, page: 410 },
	slowProficiencies: { xp: 25, gcDice: null, seasons: true, applied: true, page: 410 },
	smallScreen: { xp: 25, gcDice: null, seasons: true, applied: true, page: 410 },
	soap: { xp: 0, gcDice: null, seasons: true, applied: true, page: 410 },
	speedFrame: { xp: -25, gcDice: 1, page: 410 },
	spirited: { xp: -50, gcDice: null, applied: true, page: 410 },
	strangeProvidence: { xp: 0, gcDice: null, seasons: true, feats: "chance", page: 410 },
	styleOverSubstance: { xp: 0, gcDice: null, seasons: true, feats: "style", page: 410 },
	subtle: { xp: -50, gcDice: 2, applied: true, page: 410 },
	tense: { xp: 75, gcDice: 3, applied: true, page: 410 },
	thriller: { xp: 25, gcDice: null, page: 410 },
	violent: { xp: 50, gcDice: 2, applied: true, page: 410 },
	virtuous: { xp: 25, gcDice: 1, applied: true, page: 410 },
	wireFu: { xp: -25, gcDice: 1, page: 410 }
});

/**
 * Qualities that can't be in play together. The book forbids Faction with
 * Freelance (p409); the others pull the same number opposite ways, so taking
 * both would only cancel out or contradict (a die that never explodes and also
 * explodes on a 1).
 */
export const EXCLUSIVE_QUALITIES = Object.freeze([
	["faction", "freelance", "hybrid"],
	["bigBudget", "shoeStringBudget"],
	["bleak", "spirited"],
	["bulletproof", "gritty"],
	["cakewalk", "comedyOfErrors"],
	["commonSpectacle", "rareSpectacle"],
	["corrupt", "virtuous"],
	["fastAttributes", "slowAttributes"],
	["fastFeats", "slowFeats"],
	["fastGrowth", "slowGrowth"],
	["fastInterests", "slowInterests"],
	["fastProficiencies", "slowProficiencies"],
	["gladiators", "gunmen"],
	["mellow", "tense"],
	["speedFrame", "thriller"]
].map((group) => Object.freeze(group)));

/**
 * The qualities each genre suggests (p411–424). The GC may change the list.
 */
export const GENRES = Object.freeze({
	apocalyptic: ["freelance", "gritty", "paranoid"],
	chopSockey: ["historical", "commonSpectacle", "violent", "wireFu"],
	conspiracy: ["clandestine", "paranoid", "rareSpectacle", "thriller"],
	espionage: ["bigBudget", "blockbuster", "faction", "theGreatGame", "omniCompetent"],
	horror: ["bleak", "fastGrowth", "fragile", "tense"],
	lightHearted: ["bottomlessClip", "bulletproof", "cakewalk", "comedyOfErrors", "revolvingDoor", "soap"],
	military: ["faction", "gritty", "historical", "mercenary", "tense"],
	nearFuture: ["bigBudget", "fastAttributes", "freelance", "modular", "styleOverSubstance"],
	pulp: ["blackAndWhite", "diplomatic", "gladiators", "historical", "spirited"],
	street: ["bloodbath", "corrupt", "freelance", "gritty"],
	western: ["blackAndWhite", "gritty", "historical", "shoeStringBudget", "violent"]
});

/**
 * Table 7.4: Historical Money Conversions (p409), by the first year of each band.
 */
export const HISTORICAL_MONEY = Object.freeze([
	{ from: 1875, multiplier: 0.01 },
	{ from: 1901, multiplier: 0.025 },
	{ from: 1910, multiplier: 0.03 },
	{ from: 1920, multiplier: 0.05 },
	{ from: 1930, multiplier: 0.06 },
	{ from: 1950, multiplier: 0.1 },
	{ from: 1960, multiplier: 0.2 },
	{ from: 1970, multiplier: 0.3 },
	{ from: 1980, multiplier: 0.6 },
	{ from: 1990, multiplier: 1 }
]);

/**
 * What money is worth in a year under the historical quality (Table 7.4).
 * Years before the table's first band use its first row.
 * @param {number|null} year
 * @returns {number}
 */
export function historicalMultiplier(year) {
	if (!Number.isFinite(year)) return 1;
	let multiplier = HISTORICAL_MONEY[0].multiplier;
	for (const row of HISTORICAL_MONEY) if (year >= row.from) multiplier = row.multiplier;
	return multiplier;
}

/**
 * @param {string} key
 * @returns {boolean} Whether a key names a quality.
 */
export const isCampaignQuality = (key) => Object.hasOwn(CAMPAIGN_QUALITIES, key);

/**
 * Pairs of qualities that can't both be active, as the keys given.
 * @param {Iterable<string>} keys
 * @returns {[string, string][]}
 */
export function qualityConflicts(keys) {
	const active = new Set(keys);
	const conflicts = [];
	for (const group of EXCLUSIVE_QUALITIES) {
		const present = group.filter((key) => active.has(key));
		for (let i = 1; i < present.length; i++) conflicts.push([present[0], present[i]]);
	}
	return conflicts;
}

/**
 * The XP a set of qualities scripted into a mission or season adds to its
 * base XP reward (p407, p437).
 * @param {Iterable<string>} keys
 * @returns {number}
 */
export function qualitiesXp(keys) {
	let total = 0;
	for (const key of new Set(keys)) total += CAMPAIGN_QUALITIES[key]?.xp ?? 0;
	return total;
}

/**
 * The levels on which a progression pays out: from `first`, then every
 * `every` levels, up to Level 20.
 * @param {number} first
 * @param {number} every
 * @returns {number[]}
 */
export function progressionLevels(first, every) {
	const levels = [];
	for (let level = first; level <= MAX_LEVEL; level += Math.max(1, every)) levels.push(level);
	return levels;
}

/**
 * How often Table 1.3's progressions pay out (p29), and how fast and slow
 * qualities change them (p409–410): attribute points come every 4 levels,
 * feats at Level 1 and every 3, Interests at 2 and every 4, proficiencies at 3
 * and every 2. "1 per 3 career levels" is read as moving the spacing and
 * keeping each progression's first level where the standard one puts it,
 * except for attributes, whose first point comes at the spacing itself.
 */
export const PROGRESSIONS = Object.freeze({
	attributes: { every: 4, fast: 3, slow: 5 },
	feats: { every: 3, fast: 2, slow: 4 },
	interests: { first: 2, every: 4, fast: 3, slow: 5 },
	proficiencies: { first: 3, every: 2, fast: 1, slow: 4 }
});

/**
 * @typedef {object} CampaignEffects
 * @property {string[]} keys             The active qualities.
 * @property {number} xpScale            XP needed for each level (fast growth ½, slow growth ×2).
 * @property {number} levelsBetweenMissions
 * @property {{attributes: number[], feats: number[], interests: number[], proficiencies: number[]}} levels
 * @property {number} pointBuy           Points to buy attributes with (small screen 32).
 * @property {number|null} maxStartingScore No starting score above this, the Talent included (small screen 18).
 * @property {number} startingWealth     Added to each player and special character's Wealth (big budget +4).
 * @property {number} caliberShift       Added to the Caliber of every gear pick (big budget +1, shoe string −1).
 * @property {number} sessionDice        Added to each player character's starting action dice, never below 0.
 * @property {number} dieSteps           Player characters' action die steps up this many sizes.
 * @property {"max"|"both"|"none"} explode How player characters' action dice explode.
 * @property {number} triumph            A skill check result of this or more is a Triumph.
 * @property {number} triumphXp          A Triumph's XP bonus.
 * @property {{injury: number, severe: number}} massiveDamage Damage from one hit that calls for the Fortitude save,
 *   and that also risks −9 wounds (p333, p408–409).
 * @property {number} criticalInjuryCost  Added to the dice to activate a critical injury on a player or special character.
 * @property {{dc: number, error: number}} medicine  Changes to every Medicine check.
 * @property {{dc: number, minimum: number}} skillDc  A change to every skill check's DC, and the least it can go.
 * @property {number} lowestAttributeError Error range added to checks keyed on the roller's lowest attribute.
 * @property {number|null} errorActivationLimit Most dice that may activate a skill check's error.
 * @property {number} take10Time         Times the usual time taking 10 takes.
 * @property {boolean} noTake10
 * @property {boolean} noResultCaps
 * @property {boolean} allActive         Every check is active.
 * @property {boolean} halvePenalties
 * @property {number} stress             Stress damage multiplier.
 * @property {number} attackThreat       Added to every attack's threat range.
 * @property {number} attack             Added to every attack check.
 * @property {number|null} cqb           CQB range's far edge in feet, when a quality changes it.
 * @property {number} rangeIncrements    Range increment multiplier.
 * @property {number} blastIncrement     Blast increment multiplier.
 * @property {boolean} allClassSkills
 * @property {boolean} fragile           Player and special characters gain little vitality after Level 1.
 * @property {number} subplots           Added to how many Subplots a character may have at once.
 * @property {boolean} noCrossroads
 * @property {"faction"|"freelance"|"hybrid"|null} allegiance
 * @property {number} dispositionBonus   Added to a positive disposition's check bonus.
 * @property {number} honorExposure      Honor code exposure penalty multiplier.
 * @property {number} leadAdvantage      Added to each Lead Advantage in a Dramatic Conflict.
 * @property {number} complexChallenges  Added to the Challenges each Complex Task needs.
 * @property {number} fallingDamage      Falling damage multiplier for player and special characters.
 * @property {number} money              Historical money multiplier.
 * @property {string[]} featTrees        Trees any feat choice may be spent on.
 */

/** The effects with no quality in play. */
export const NO_CAMPAIGN = Object.freeze(campaignEffects([]));

/**
 * Fold the active qualities into one set of overrides. Unknown keys are ignored.
 * @param {Iterable<string>} keys
 * @param {object} [options]
 * @param {number|null} [options.year] The historical quality's year.
 * @returns {CampaignEffects}
 */
export function campaignEffects(keys, { year = null } = {}) {
	const active = [...new Set(keys)].filter(isCampaignQuality);
	const has = (key) => active.includes(key);
	const pace = (key) => {
		const rule = PROGRESSIONS[key];
		const name = key[0].toUpperCase() + key.slice(1);
		const every = has(`fast${name}`) ? rule.fast : has(`slow${name}`) ? rule.slow : rule.every;
		if (key === "feats") return [1, ...progressionLevels(every, every)];
		return progressionLevels(rule.first ?? every, every);
	};
	const pick = (pairs, fallback) => pairs.find(([key]) => has(key))?.[1] ?? fallback;

	return {
		keys: active,
		xpScale: pick([["fastGrowth", 0.5], ["slowGrowth", 2]], 1),
		levelsBetweenMissions: has("fastGrowth") ? 2 : 1,
		levels: { attributes: pace("attributes"), feats: pace("feats"), interests: pace("interests"), proficiencies: pace("proficiencies") },
		pointBuy: has("smallScreen") ? 32 : 36,
		maxStartingScore: has("smallScreen") ? 18 : null,
		startingWealth: has("bigBudget") ? 4 : 0,
		caliberShift: pick([["bigBudget", 1], ["shoeStringBudget", -1]], 0),
		sessionDice: pick([["bleak", -2], ["spirited", 2]], 0),
		dieSteps: has("spirited") ? 1 : 0,
		explode: pick([["bleak", "none"], ["spirited", "both"]], "max"),
		triumph: pick([["commonSpectacle", 60], ["rareSpectacle", 90]], 75),
		triumphXp: has("commonSpectacle") ? 0.05 : 0.1,
		massiveDamage: pick([["bulletproof", { injury: 36, severe: 61 }], ["gritty", { injury: 16, severe: 26 }]], { injury: 25, severe: 50 }),
		criticalInjuryCost: pick([["bulletproof", 1], ["gritty", -1]], 0),
		medicine: pick([["bulletproof", { dc: -5, error: -2 }], ["gritty", { dc: 5, error: 2 }]], { dc: 0, error: 0 }),
		skillDc: { dc: pick([["cakewalk", -5], ["comedyOfErrors", 5]], 0), minimum: 10 },
		lowestAttributeError: has("comedyOfErrors") ? 2 : 0,
		errorActivationLimit: has("comedyOfErrors") ? 2 : null,
		take10Time: has("comedyOfErrors") ? 4 : 2,
		noTake10: has("tense"),
		noResultCaps: has("omniCompetent"),
		allActive: has("omniCompetent"),
		halvePenalties: has("omniCompetent"),
		stress: pick([["mellow", 0.5], ["tense", 2]], 1),
		attackThreat: has("violent") ? 2 : 0,
		attack: has("subtle") ? -1 : 0,
		cqb: pick([["gladiators", 20], ["gunmen", 60]], null),
		rangeIncrements: has("gunmen") ? 2 : 1,
		blastIncrement: has("blockbuster") ? 3 : 1,
		allClassSkills: has("jackOfAllTrades"),
		fragile: has("fragile"),
		subplots: has("soap") ? 1 : 0,
		noCrossroads: has("routine"),
		allegiance: pick([["faction", "faction"], ["freelance", "freelance"], ["hybrid", "hybrid"]], null),
		dispositionBonus: has("diplomatic") ? 1 : 0,
		honorExposure: pick([["corrupt", 0.5], ["virtuous", 2]], 1),
		leadAdvantage: pick([["speedFrame", 1], ["thriller", -1]], 0),
		complexChallenges: pick([["speedFrame", -1], ["thriller", 1]], 0),
		fallingDamage: has("wireFu") ? 0.5 : 1,
		money: has("historical") ? historicalMultiplier(year) : 1,
		featTrees: active.map((key) => CAMPAIGN_QUALITIES[key].feats).filter(Boolean)
	};
}

/** The fixed vitality a level after the first gives under the fragile quality, by vitality die (p409). */
export const FRAGILE_VITALITY = Object.freeze({ 8: 2, 10: 3, 12: 4 });

/**
 * How far the campaign moves a skill check's DC (p408–409): cakewalk or
 * comedy of errors, and bulletproof or gritty for Medicine.
 * @param {CampaignEffects} effects
 * @param {object} [options]
 * @param {boolean} [options.medicine=false]
 * @returns {{change: number, minimum: number|null}} `minimum` is the least a cut may bring it to; null when it rises or stays.
 */
export function campaignDcShift(effects, { medicine = false } = {}) {
	const change = effects.skillDc.dc + (medicine ? effects.medicine.dc : 0);
	return { change, minimum: change < 0 ? effects.skillDc.minimum : null };
}

/**
 * A skill check's DC after cakewalk or comedy of errors (p408): 5 lower, but
 * never below 10 by that cut, or 5 higher. Medicine checks move as bulletproof
 * and gritty say, too.
 * @param {number|null} dc
 * @param {CampaignEffects} effects
 * @param {object} [options]
 * @param {boolean} [options.medicine=false]
 * @returns {number|null}
 */
export function campaignDc(dc, effects, options = {}) {
	if (dc == null) return dc;
	const { change } = campaignDcShift(effects, options);
	if (!change) return dc;
	const moved = dc + change;
	return change < 0 ? Math.max(Math.min(dc, effects.skillDc.minimum), moved) : moved;
}

/**
 * What the campaign does to one skill check (p408–410): the error range
 * bulletproof and gritty move for Medicine, comedy of errors' +2 on checks
 * keyed on the roller's lowest attribute (ties count) and its 2-die limit on
 * activating an error, and omni-competent's choices for assembleCheck.
 * @param {CampaignEffects} effects
 * @param {object} check
 * @param {string} check.skill
 * @param {string} check.attribute The check's key attribute.
 * @param {Record<string, number>} check.scores The roller's six scores.
 * @returns {{errorIncrease: number, errorLimit: number|null, triumphAt: number, noTake10: boolean, choices: {noCap: boolean, allActive: boolean, halvePenalties: boolean}}}
 */
export function campaignCheck(effects, { skill, attribute, scores }) {
	const values = Object.values(scores ?? {});
	const lowest = values.length ? Math.min(...values) : null;
	const lowestKey = effects.lowestAttributeError && lowest != null && scores[attribute] === lowest;
	return {
		errorIncrease: (skill === "medicine" ? effects.medicine.error : 0) + (lowestKey ? effects.lowestAttributeError : 0),
		errorLimit: effects.errorActivationLimit,
		triumphAt: effects.triumph,
		noTake10: effects.noTake10,
		choices: { noCap: effects.noResultCaps, allActive: effects.allActive, halvePenalties: effects.halvePenalties }
	};
}

/**
 * A stress total after mellow (half, rounded down, at least 1) or tense (double) (p409–410).
 * @param {number} stress
 * @param {CampaignEffects} effects
 * @returns {number}
 */
export function campaignStress(stress, effects) {
	if (stress <= 0 || effects.stress === 1) return stress;
	if (effects.stress < 1) return Math.max(1, Math.floor(stress * effects.stress));
	return Math.round(stress * effects.stress);
}

/**
 * A skill check penalty under omni-competent (p410): half, rounded toward 0, at least −1.
 * @param {number} value
 * @param {CampaignEffects} effects
 * @returns {number}
 */
export function campaignPenalty(value, effects) {
	if (!effects.halvePenalties || value >= 0) return value;
	return Math.min(-1, -Math.floor(-value / 2));
}

/**
 * An action die after spirited steps it up (p410): d4 to d6 and so on, at most d12.
 * @param {number} die
 * @param {number} steps
 * @returns {number}
 */
export function stepDie(die, steps) {
	const index = DIE_STEPS.indexOf(die);
	if (index < 0 || !steps) return die;
	return DIE_STEPS[Math.min(DIE_STEPS.length - 1, Math.max(0, index + steps))];
}
