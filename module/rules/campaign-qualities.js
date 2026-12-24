/**
 * Campaign qualities (p407–410): switches that bend the core rules to suit a
 * genre. Each carries an XP modifier for the missions it's scripted into, a
 * price in GC action dice where the GC may add it during play, and whether
 * it's only for whole seasons. `campaignEffects` folds the active ones into
 * one plain object of overrides that the other rules modules take as an
 * option, so they stay pure. Page numbers are PDF page indexes (printed page + 2).
 */

import { DIE_STEPS } from "./action-dice.js";
import { CQB_RANGE } from "./combat.js";
import { MAX_LEVEL, narrowedError } from "./core-tables.js";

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
	blackAndWhite: { xp: 0, gcDice: null, applied: true, page: 408 },
	bleak: { xp: 75, gcDice: null, applied: true, page: 408 },
	blockbuster: { xp: 0, gcDice: 2, applied: true, page: 408 },
	bloodbath: { xp: 0, gcDice: 2, applied: true, page: 408 },
	bottomlessClip: { xp: -25, gcDice: 1, applied: true, page: 408 },
	bulletproof: { xp: -75, gcDice: 1, applied: true, page: 408 },
	cakewalk: { xp: -75, gcDice: 1, applied: true, page: 408 },
	catchPhrase: { xp: -25, gcDice: 1, applied: true, page: 408 },
	theCircuit: { xp: 0, gcDice: null, seasons: true, applied: true, feats: "chase", page: 408 },
	clandestine: { xp: 0, gcDice: null, seasons: true, applied: true, feats: "covert", page: 408 },
	comedyOfErrors: { xp: 75, gcDice: 3, applied: true, page: 408 },
	commonSpectacle: { xp: -25, gcDice: null, seasons: true, applied: true, page: 408 },
	corrupt: { xp: -25, gcDice: 1, applied: true, page: 408 },
	diplomatic: { xp: -25, gcDice: 1, applied: true, page: 408 },
	eliteOps: { xp: 0, gcDice: null, seasons: true, applied: true, feats: "basicSkill", page: 408 },
	faction: { xp: 0, gcDice: null, seasons: true, applied: true, page: 409 },
	fastAttributes: { xp: -75, gcDice: null, seasons: true, applied: true, page: 409 },
	fastFeats: { xp: -50, gcDice: null, seasons: true, applied: true, page: 409 },
	fastGrowth: { xp: 0, gcDice: null, seasons: true, applied: true, page: 409 },
	fastInterests: { xp: -25, gcDice: null, seasons: true, applied: true, page: 409 },
	fastProficiencies: { xp: -25, gcDice: null, seasons: true, applied: true, page: 409 },
	featPurchase: { xp: 0, gcDice: null, seasons: true, applied: true, page: 409 },
	fragile: { xp: 0, gcDice: null, seasons: true, applied: true, page: 409 },
	freelance: { xp: 0, gcDice: null, seasons: true, applied: true, page: 409 },
	gladiators: { xp: 0, gcDice: null, seasons: true, applied: true, page: 409 },
	theGreatGame: { xp: 0, gcDice: null, seasons: true, applied: true, feats: "tradecraft", page: 409 },
	gritty: { xp: 100, gcDice: 4, applied: true, page: 409 },
	guerillaWarfare: { xp: 0, gcDice: null, seasons: true, applied: true, feats: "terrain", page: 409 },
	gunmen: { xp: 0, gcDice: null, seasons: true, applied: true, page: 409 },
	historical: { xp: 0, gcDice: null, seasons: true, applied: true, page: 409 },
	hybrid: { xp: 0, gcDice: null, seasons: true, applied: true, page: 409 },
	jackOfAllTrades: { xp: 0, gcDice: null, seasons: true, applied: true, page: 409 },
	theMarket: { xp: 0, gcDice: null, seasons: true, applied: true, feats: "gear", page: 409 },
	mellow: { xp: -75, gcDice: null, applied: true, page: 409 },
	mercenary: { xp: 0, gcDice: null, seasons: true, applied: true, feats: "basicCombat", page: 410 },
	modular: { xp: 0, gcDice: null, seasons: true, applied: true, page: 410 },
	omniCompetent: { xp: -100, gcDice: 1, applied: true, page: 410 },
	paranoid: { xp: 0, gcDice: 2, applied: true, page: 410 },
	rareSpectacle: { xp: 25, gcDice: 4, applied: true, page: 410 },
	revolvingDoor: { xp: 0, gcDice: null, seasons: true, applied: true, page: 410 },
	routine: { xp: 0, gcDice: null, seasons: true, applied: true, page: 410 },
	shoeStringBudget: { xp: 0, gcDice: null, seasons: true, applied: true, page: 410 },
	slowAttributes: { xp: 75, gcDice: null, seasons: true, applied: true, page: 410 },
	slowFeats: { xp: 50, gcDice: null, seasons: true, applied: true, page: 410 },
	slowGrowth: { xp: 0, gcDice: null, seasons: true, applied: true, page: 410 },
	slowInterests: { xp: 25, gcDice: null, seasons: true, applied: true, page: 410 },
	slowProficiencies: { xp: 25, gcDice: null, seasons: true, applied: true, page: 410 },
	smallScreen: { xp: 25, gcDice: null, seasons: true, applied: true, page: 410 },
	soap: { xp: 0, gcDice: null, seasons: true, applied: true, page: 410 },
	speedFrame: { xp: -25, gcDice: 1, applied: true, page: 410 },
	spirited: { xp: -50, gcDice: null, applied: true, page: 410 },
	strangeProvidence: { xp: 0, gcDice: null, seasons: true, applied: true, feats: "chance", page: 410 },
	styleOverSubstance: { xp: 0, gcDice: null, seasons: true, applied: true, feats: "style", page: 410 },
	subtle: { xp: -50, gcDice: 2, applied: true, page: 410 },
	tense: { xp: 75, gcDice: 3, applied: true, page: 410 },
	thriller: { xp: 25, gcDice: null, applied: true, page: 410 },
	violent: { xp: 50, gcDice: 2, applied: true, page: 410 },
	virtuous: { xp: 25, gcDice: 1, applied: true, page: 410 },
	wireFu: { xp: -25, gcDice: 1, applied: true, page: 410 }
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
 * What adding a genre's suggestions does to the qualities in play (p411–424). A genre's list is a menu: light-hearted
 * suggests both cakewalk and comedy of errors (p418), which can't be in play together. So a suggestion that clashes
 * with another of the genre's, or with one already in play, is left for the GC to choose; the rest are added.
 * @param {Iterable<string>} suggested The genre's qualities.
 * @param {Iterable<string>} inPlay    The qualities ticked or in play already.
 * @returns {{add: string[], left: string[]}} The suggestions to tick, and those left out, in the genre's order.
 */
export function genreSuggestions(suggested, inPlay) {
	const active = new Set(inPlay);
	const fresh = [...new Set(suggested)].filter((key) => !active.has(key));
	const add = [];
	const left = [];
	for (const key of fresh) {
		const clashes = qualityConflicts([...active, ...fresh]).some((pair) => pair.includes(key));
		(clashes ? left : add).push(key);
	}
	return { add, left };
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
 * @property {boolean} debtSubplot       Every player character starts with a Debt Subplot (shoe string).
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
 * @property {boolean} freeMovement      Player and special characters move in any direction, straight up through the air
 *   included, and fall when a move doesn't end on a stable surface (wire fu, p410; M144).
 * @property {number} money              The multiplier on Net Worth amounts: Historical money's, over the GC's scale (p442).
 * @property {string[]} featTrees        Trees any feat choice may be spent on.
 * @property {number} natureBonus        Black and white's bonus against a character of the opposite nature.
 * @property {boolean} saveNegates       A player character's successful save for half resists the effect entirely (blockbuster).
 * @property {boolean} interruptedBlasts An explosion's damage grows when its increments are interrupted; not under blockbuster.
 * @property {boolean} autoCriticals     A player or special character's threat on a hit is a critical unless they pay 1 die (bloodbath).
 * @property {number|null} bottomlessStockpile Weapons whose stockpile holds this many shots or more never run out.
 * @property {boolean} catchPhrase
 * @property {number} featPurchase       XP per Career Level a feat costs at a mission's end; 0 when feats can't be bought.
 * @property {string[]} rangedDefenseTrees Trees whose feats each add 1 to Defense against ranged attacks (gladiators).
 * @property {boolean} noStandOffJoin    Nobody may interrupt or join a Stand Off.
 * @property {boolean} aimWhileMoving    Aim and Brace survive movement short of a Run (gunmen).
 * @property {number|null} year          The historical quality's year.
 * @property {number} modularFeatCost    Attribute points a feat costs at creation, or a feat choice given up returns (modular).
 * @property {{surprise: number, persuade: number}} paranoid Morale modifiers: surprise checks, and checks to shift or convince.
 * @property {{reputation: number, netWorth: number}|null} revival A fallen agent's price to return next mission (revolving door).
 * @property {boolean} cakewalkPicks     Each agent picks checks up to their Int modifier each Intel Phase.
 * @property {boolean} honorableBribes   The GC may spend dice to make a bribe's target honorable; not under corrupt.
 */

/**
 * The Net Worth scales the GC may play at: standard, or every value divided by 5, 10, 100 or 1,000, the numbers the
 * Net Worth sidebar suggests (p223; the mission rewards' note names the last two, p442). The same list as
 * module/rules/wealth.js NET_WORTH_DIVISORS.
 */
export const NET_WORTH_SCALES = Object.freeze([1, 5, 10, 100, 1000]);

/**
 * The multiplier on every Net Worth amount (p409, p442; M125): Historical money's, divided by the GC's scale, so all Net
 * Worth rewards and modifiers fall by the same fraction. Stored Net Worth stays as it is.
 * @param {number} multiplier Historical money's (Table 7.4), or 1.
 * @param {number} [scale=1] One of NET_WORTH_SCALES; any other counts as 1.
 * @returns {number}
 */
export const netWorthMoney = (multiplier, scale = 1) => (Number(multiplier) || 1) / (NET_WORTH_SCALES.includes(Number(scale)) ? Number(scale) : 1);

/** The effects with no quality in play. */
export const NO_CAMPAIGN = Object.freeze(campaignEffects([]));

/**
 * Fold the active qualities into one set of overrides. Unknown keys are ignored.
 * @param {Iterable<string>} keys
 * @param {object} [options]
 * @param {number|null} [options.year] The historical quality's year.
 * @param {number} [options.netWorthScale=1] The GC's smaller Net Worth scale (p442; M125): 100 or 1000 divides every
 *   Net Worth amount by it, as `money` carries it.
 * @returns {CampaignEffects}
 */
export function campaignEffects(keys, { year = null, netWorthScale = 1 } = {}) {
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
		debtSubplot: has("shoeStringBudget"),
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
		freeMovement: has("wireFu"),
		money: netWorthMoney(has("historical") ? historicalMultiplier(year) : 1, netWorthScale),
		featTrees: active.map((key) => CAMPAIGN_QUALITIES[key].feats).filter(Boolean),
		natureBonus: has("blackAndWhite") ? 2 : 0,
		saveNegates: has("blockbuster"),
		interruptedBlasts: !has("blockbuster"),
		autoCriticals: has("bloodbath"),
		bottomlessStockpile: has("bottomlessClip") ? 5 : null,
		catchPhrase: has("catchPhrase"),
		featPurchase: has("featPurchase") ? 1000 : 0,
		rangedDefenseTrees: has("gladiators") ? ["meleeCombat", "unarmedCombat"] : [],
		noStandOffJoin: has("gladiators"),
		aimWhileMoving: has("gunmen"),
		year: has("historical") && Number.isFinite(year) ? year : null,
		modularFeatCost: has("modular") ? 2 : 0,
		paranoid: has("paranoid") ? { surprise: 4, persuade: -4 } : { surprise: 0, persuade: 0 },
		revival: has("revolvingDoor") ? { reputation: 200, netWorth: 10000000 } : null,
		cakewalkPicks: has("cakewalk"),
		honorableBribes: !has("corrupt")
	};
}


/**
 * Where CQB Range ends (p329): 30 ft., or where gladiators (20 ft.) or gunmen
 * (60 ft.) put it (p409).
 * @param {CampaignEffects} effects
 * @returns {number}
 */
export const cqbRange = (effects) => effects.cqb ?? CQB_RANGE;

/**
 * The range band a distance falls in (p329): Melee Range within Reach, CQB
 * Range beyond it up to CQB's edge, and past that none.
 * @param {number|null} feet
 * @param {object} options
 * @param {number} options.reach
 * @param {number} [options.cqb=CQB_RANGE]
 * @returns {"melee"|"cqb"|"long"|null} Null when the distance isn't known.
 */
export function rangeBand(feet, { reach, cqb = CQB_RANGE }) {
	if (!(feet > 0)) return null;
	if (feet <= reach) return "melee";
	return feet <= cqb ? "cqb" : "long";
}

/**
 * Black and white's bonus (p408): +2 to an action or attack meant to harm or
 * hinder a character of the opposite nature. Either one without a nature gets nothing.
 * @param {CampaignEffects} effects
 * @param {string} own    "good", "evil" or "".
 * @param {string} target
 * @returns {number}
 */
export function natureBonus(effects, own, target) {
	if (!effects.natureBonus || !own || !target) return 0;
	return own !== target ? effects.natureBonus : 0;
}

/**
 * The shots a weapon's stockpile holds (p225, p321): a magazine, belt or drum
 * weapon's load and each reload; an internal supply's load and its loose shots.
 * @param {{shots: number, reloads: number, type: string}|null} option The ammo code picked.
 * @returns {number}
 */
export function stockpileShots(option) {
	if (!option) return 0;
	return option.type === "supply" ? option.shots + option.reloads : option.shots * (option.reloads + 1);
}

/**
 * Whether bottomless clip spares a weapon counting its shots (p408): one whose
 * stockpile holds 5 shots or more.
 * @param {CampaignEffects} effects
 * @param {{shots: number, reloads: number, type: string}|null} option
 * @returns {boolean}
 */
export const bottomlessClip = (effects, option) => effects.bottomlessStockpile != null && stockpileShots(option) >= effects.bottomlessStockpile;

/**
 * Catch phrase (p408): a morale bonus to Defense and Resist checks of twice
 * the Charisma modifier, at least +1, for half the Career Level in rounds,
 * rounded up (at least 1).
 * @param {number} chaMod
 * @param {number} careerLevel
 * @returns {{bonus: number, rounds: number}}
 */
export function catchPhrase(chaMod, careerLevel) {
	return { bonus: Math.max(1, 2 * chaMod), rounds: Math.max(1, Math.ceil(careerLevel / 2)) };
}

/**
 * Whether a feat fits a feat choice (p408–410): a choice limited to one tree
 * takes a feat of that tree, or of any tree a quality opens to every choice.
 * @param {CampaignEffects} effects
 * @param {string} tree       The feat's tree.
 * @param {string} choiceTree The tree the choice is limited to; "" for any feat.
 * @returns {boolean}
 */
export function featFitsChoice(effects, tree, choiceTree) {
	if (!choiceTree || tree === choiceTree) return true;
	return effects.featTrees.includes(tree);
}

/**
 * Feat purchase (p409): at a mission's end an agent may give up 1,000 XP per
 * Career Level for a feat, but not drop below the XP their level needs.
 * @param {CampaignEffects} effects
 * @param {object} input
 * @param {number} input.xp
 * @param {number} input.careerLevel
 * @param {number} input.levelXp The XP the current Career Level needs, with fast or slow growth.
 * @returns {{cost: number, allowed: boolean}}
 */
export function featPurchase(effects, { xp, careerLevel, levelXp }) {
	const cost = effects.featPurchase * Math.max(1, careerLevel);
	return { cost, allowed: effects.featPurchase > 0 && careerLevel > 0 && xp - cost >= levelXp };
}

/**
 * Gladiators' bonus to Defense against ranged attacks (p409): 1 for each
 * Melee Combat and Unarmed Combat feat.
 * @param {CampaignEffects} effects
 * @param {string[]} trees The character's feats' trees.
 * @returns {number}
 */
export const rangedDefenseBonus = (effects, trees) => trees.filter((tree) => effects.rangedDefenseTrees.includes(tree)).length;

/**
 * An item's Caliber under historical (p409): one not yet introduced in the
 * season's year counts as a gadget 1 Caliber higher, at most V. A miniature gear pick reaches as many years past it as
 * the Ahead of its Time Mechanisms in its Housing allow (p281).
 * @param {CampaignEffects} effects
 * @param {number} caliber
 * @param {number|null} introduced The year the item came to be; null if always known.
 * @param {number} [ahead=0] The years past the season's year it may come from as it is.
 * @returns {number}
 */
export function historicalCaliber(effects, caliber, introduced, ahead = 0) {
	if (effects.year == null || !Number.isFinite(introduced) || introduced <= effects.year + (Number(ahead) || 0)) return caliber;
	return Math.min(5, caliber + 1);
}

/**
 * Checks paranoid changes (p410): Blend/Stealth and Sneak/Hide made for
 * surprise, and checks to shift a disposition or talk someone into acting,
 * as `skill.check` keys.
 */
export const PARANOID_SURPRISE_CHECKS = Object.freeze(["blend.stealth", "sneak.hide"]);
export const PARANOID_PERSUADE_CHECKS = Object.freeze([
	"impress.influence", "impress.performance", "impress.persuasion", "intimidate.coercion", "intimidate.domination",
	"manipulate.slander", "networking.endorsement", "bureaucracy.bribe", "streetwise.bribe"
]);

/**
 * Paranoid's morale modifier with a check (p410): +4 for a player or special
 * character's surprise check, −4 for anyone's check to shift a disposition or
 * talk someone into acting.
 * @param {CampaignEffects} effects
 * @param {object} input
 * @param {string} input.skill
 * @param {string|null} input.check
 * @param {boolean} [input.surprise=false] Made to find who gets the surprise round.
 * @param {boolean} [input.player=false]   A player or special character.
 * @returns {number}
 */
export function paranoidModifier(effects, { skill, check, surprise = false, player = false }) {
	const key = `${skill}.${check}`;
	if (surprise && player && PARANOID_SURPRISE_CHECKS.includes(key)) return effects.paranoid.surprise;
	if (PARANOID_PERSUADE_CHECKS.includes(key)) return effects.paranoid.persuade;
	return 0;
}

/**
 * Modular (p410): feats bought (positive) or feat choices given up
 * (negative) at creation, and what that does to the point buy.
 * @param {CampaignEffects} effects
 * @param {number} traded
 * @returns {{feats: number, points: number}}
 */
export function modularTrade(effects, traded) {
	if (!effects.modularFeatCost) return { feats: 0, points: 0 };
	const feats = Math.trunc(traded) || 0;
	return { feats, points: -feats * effects.modularFeatCost };
}

/**
 * Cakewalk's Intel-Phase picks (p408): up to the Int modifier's worth of
 * checks, each with 2 less error range (never below 1) and no doubled time
 * to take 10.
 * @param {CampaignEffects} effects
 * @param {number} intMod
 * @returns {number}
 */
export const cakewalkLimit = (effects, intMod) => (effects.cakewalkPicks ? Math.max(0, intMod) : 0);

/** A cakewalk pick's error range cut (p408). */
export const CAKEWALK_ERROR = 2;

/**
 * An error range top after a cakewalk pick: 2 lower, never below 1 by the cut.
 * @param {number} error
 * @returns {number}
 */
export const cakewalkError = (error) => narrowedError(error, CAKEWALK_ERROR);

/**
 * Revolving door (p410): what bringing a fallen agent back costs in the
 * currency they track, scaled by historical money for Net Worth.
 * @param {CampaignEffects} effects
 * @param {"reputation"|"netWorth"} key
 * @returns {number|null} Null when the quality isn't in play.
 */
export function revivalCost(effects, key) {
	if (!effects.revival) return null;
	return key === "netWorth" ? Math.round(effects.revival.netWorth * effects.money) : effects.revival.reputation;
}

/**
 * How many more levels an agent may gain before the next mission (p409):
 * 1 between missions, 2 under fast growth. No limit before the first mission.
 * @param {CampaignEffects} effects
 * @param {number} careerLevel
 * @param {number|null} missionLevel The Career Level when the last mission paid out.
 * @returns {number}
 */
export function levelsLeft(effects, careerLevel, missionLevel) {
	if (missionLevel == null) return Infinity;
	return Math.max(0, missionLevel + effects.levelsBetweenMissions - careerLevel);
}

/**
 * A hit on a character after blockbuster and wire fu (p408, p410): a player
 * character's successful save for half resists it entirely (null), and a
 * player or special character's falling damage is halved, rounded down.
 * @template {{amounts: number[], types?: string[], half?: boolean}} H
 * @param {CampaignEffects} effects
 * @param {H} hit
 * @param {object} target
 * @param {boolean} [target.player=false]
 * @param {boolean} [target.special=false] A player or special character.
 * @returns {H|null}
 */
export function campaignHit(effects, hit, { player = false, special = false } = {}) {
	if (hit.half && player && effects.saveNegates) return null;
	const falling = (hit.types ?? []).length > 0 && hit.types.every((type) => type === "falling");
	if (falling && (player || special) && effects.fallingDamage !== 1) {
		return { ...hit, amounts: hit.amounts.map((amount) => Math.floor(amount * effects.fallingDamage)) };
	}
	return hit;
}

/**
 * Whether a move under wire fu ends in a fall (p410; M144): a player or special character moving freely whose move
 * ends above the ground, with no flying Speed to hold them there, is subject to the falling rules. Whether they stand
 * on something stable up there (a roof, a ledge) is the GC's, so this only says the GC should ask. A move that stays at
 * the height it started from (along a roof the GC already let stand) asks nothing new.
 * @param {object} move
 * @param {boolean} move.freeMovement The campaign's (wire fu).
 * @param {boolean} move.eligible     A player or special character.
 * @param {number} move.elevation     Where the move ended, in feet above the ground.
 * @param {number|null} [move.from=null] Where it started, when known.
 * @param {number} [move.flightSpeed=0]
 * @returns {boolean}
 */
export const wireFuFalls = ({ freeMovement, eligible, elevation, from = null, flightSpeed = 0 }) => Boolean(freeMovement && eligible)
	&& Number(elevation) > 0 && !(Number(flightSpeed) > 0) && (from == null || Number(from) !== Number(elevation));

/**
 * The Challenges a Complex Task needs (p101, p410): speed-frame takes one off
 * (never below 1), thriller adds one (past 10 if need be).
 * @param {CampaignEffects} effects
 * @param {number} challenges
 * @returns {number}
 */
export const complexChallenges = (effects, challenges) => Math.max(1, challenges + effects.complexChallenges);

/**
 * A Lead Advantage's effect in a Dramatic Conflict (p410): 1 more under
 * speed-frame, 1 less (never below 0) under thriller.
 * @param {CampaignEffects} effects
 * @param {number} value
 * @returns {number}
 */
export const leadAdvantage = (effects, value) => Math.max(0, value + effects.leadAdvantage);

/** What a level after the first gives in place of the vitality die's roll under the fragile quality, by die (p409). */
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
	return moveDc(dc, campaignDcShift(effects, options));
}

/**
 * A DC moved by a campaign shift (campaignDcShift): a cut never takes it
 * below the minimum (or lower than it was).
 * @param {number|null} dc
 * @param {{change: number, minimum: number|null}|null|undefined} shift
 * @returns {number|null}
 */
export function moveDc(dc, shift) {
	if (dc == null || !shift?.change) return dc;
	const moved = dc + shift.change;
	return shift.change < 0 ? Math.max(Math.min(dc, shift.minimum ?? -Infinity), moved) : moved;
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
 * @param {boolean} [check.picked=false] One of the roller's cakewalk picks this mission (p408).
 * @returns {{errorIncrease: number, errorLimit: number|null, triumphAt: number, noTake10: boolean, take10Time: number,
 *   cakewalk: boolean, choices: {noCap: boolean, allActive: boolean, halvePenalties: boolean}}}
 *   With `cakewalk`, the assembled error range goes through cakewalkError.
 */
export function campaignCheck(effects, { skill, attribute, scores, picked = false }) {
	const values = Object.values(scores ?? {});
	const lowest = values.length ? Math.min(...values) : null;
	const lowestKey = effects.lowestAttributeError && lowest != null && scores[attribute] === lowest;
	const cakewalk = Boolean(picked && effects.cakewalkPicks);
	return {
		errorIncrease: (skill === "medicine" ? effects.medicine.error : 0) + (lowestKey ? effects.lowestAttributeError : 0),
		errorLimit: effects.errorActivationLimit,
		triumphAt: effects.triumph,
		noTake10: effects.noTake10,
		// A cakewalk pick takes 10 in the usual time (p408); comedy of errors makes it 4 times as long.
		take10Time: cakewalk ? 1 : effects.take10Time,
		cakewalk,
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
