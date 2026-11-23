/**
 * GC events (p401–406): impromptu obstacles and crises the GC buys with
 * action dice, with Table 7.2 (hazards) and Table 7.3 (Nature's Fury). Pure
 * functions with no Foundry dependency. Page numbers are PDF page indexes
 * (printed page + 2).
 */

import { CONTAGIONS } from "./contagions.js";
import { wholeNumber } from "./modifiers.js";

/** The most dice one event usually costs; an extremely dangerous disease breaks the limit (Table 7.2 *). */
export const EVENT_DICE_LIMIT = 4;

/**
 * Each event (p401–406): its page, and whether the book names triggers for it.
 * Every event costs 1 die or more, up to EVENT_DICE_LIMIT (hazardMax for a
 * hazard), before a trigger takes 1 off. `when`
 * limits when it may come: Under Review only at the start of a mission's
 * Intel Phase, a Surprise Chase only while the team moves and a Surprise
 * Combat only while it doesn't.
 */
export const GC_EVENTS = Object.freeze({
	endangeredBystanders: { page: 401, triggers: true },
	hazard: { page: 401, triggers: true },
	markedForDeath: { page: 401, triggers: true },
	mistakenIdentity: { page: 401, triggers: true },
	naturesFury: { page: 402, triggers: false },
	responsibility: { page: 402, triggers: false },
	rivalApproach: { page: 404, triggers: true },
	shoddyItem: { page: 405, triggers: true },
	surpriseChase: { page: 405, triggers: true, when: "moving" },
	surpriseCombat: { page: 405, triggers: true, when: "still" },
	thief: { page: 405, triggers: true },
	underReview: { page: 406, triggers: true, when: "intel" },
	undesiredAttention: { page: 406, triggers: true },
	wanted: { page: 406, triggers: true }
});

/** The events in the book's order. */
export const EVENT_KEYS = Object.freeze(Object.keys(GC_EVENTS));

/**
 * What an event costs the GC (p401): the dice chosen, 1 fewer if any of its
 * triggers has happened (only 1 fewer however many have), never below 0.
 * Prompted by a Subplot or another rule, it costs nothing.
 * @param {number} dice
 * @param {object} [options]
 * @param {boolean} [options.triggered=false]
 * @param {boolean} [options.prompted=false]
 * @returns {number}
 */
export function eventCost(dice, { triggered = false, prompted = false } = {}) {
	if (prompted) return 0;
	return Math.max(0, wholeNumber(dice) - (triggered ? 1 : 0));
}

/* -------------------------------------------- */
/*  Table 7.2: Hazards (p402)                    */
/* -------------------------------------------- */

/**
 * Table 7.2 by hazard and dice. An explosion's Ground Zero is `distance`
 * squares from 1 chosen character (0: that character is Ground Zero); random
 * fire is 1 attack with a grade's NPC attack bonus and any firearm of the
 * Caliber; a runaway vehicle targets `targets` characters with a grade's NPC
 * skill bonus and any vehicle of the Caliber; security impedes them with a
 * device of the Power Rating. Contagion's dice run to 8: past 4, only to
 * support the plot (*).
 */
export const HAZARDS = Object.freeze({
	contagion: Object.freeze({ dice: [1, 2, 3, 4, 5, 6, 7, 8] }),
	explosion: Object.freeze({
		1: { distance: "3d4", damage: "2d10", increment: 1 },
		2: { distance: "2d4", damage: "4d10", increment: 1 },
		3: { distance: "1d4", damage: "6d10", increment: 2 },
		4: { distance: "", damage: "8d10", increment: 2 }
	}),
	randomFire: Object.freeze({
		1: { grade: 2, caliber: 1 },
		2: { grade: 4, caliber: 2 },
		3: { grade: 6, caliber: 3 },
		4: { grade: 8, caliber: 4 }
	}),
	runawayVehicle: Object.freeze({
		1: { grade: 2, caliber: 1, targets: "1d4" },
		2: { grade: 4, caliber: 2, targets: "1d4" },
		3: { grade: 6, caliber: 3, targets: "1d4" },
		4: { grade: 8, caliber: 4, targets: "1d4" }
	}),
	security: Object.freeze({ 1: { pr: 2 }, 2: { pr: 4 }, 3: { pr: 6 }, 4: { pr: 8 } })
});

/** The hazards, in the table's order. */
export const HAZARD_KINDS = Object.freeze(Object.keys(HAZARDS));

/**
 * The highest dice a hazard may cost: 8 for contagion, 4 for the rest (*).
 * @param {string} kind
 * @returns {number}
 */
export const hazardMax = (kind) => (kind === "contagion" ? 8 : EVENT_DICE_LIMIT);

/** A contagion's Complexity DC, the number before the slash ("50/+3"). */
const complexityOf = (entry) => Number.parseInt(String(entry.complexity), 10) || 0;

/**
 * The advanced poisons a 3-die and a 4-die contagion hazard may be (Table 7.2).
 */
const ADVANCED_POISONS = Object.freeze({
	3: ["dementiaPoison", "fearPoison", "necrotizingPoison", "neurotoxin", "psychotropicPoison", "truthSerum", "weakeningPoison"],
	4: ["blisterAgent", "hallucinogen", "knockoutPoison", "lethalPoison", "paralyticPoison", "radiationPoison"]
});

/** Each contagion hazard's diseases, by Complexity DC, and the named disease it may be instead. */
const DISEASE_BANDS = Object.freeze({
	1: { max: 50 },
	2: { min: 55, max: 60 },
	3: { min: 65, max: 70 },
	4: { min: 75, max: 80 },
	5: { min: 85, max: 90, named: "encephalitis" },
	6: { min: 95, max: 105, named: "tuberculosis" },
	7: { min: 110, max: 125, named: "bubonicPlague" },
	8: { min: 130, named: "ebola" }
});

/**
 * The contagions a contagion hazard of so many dice may expose characters
 * to (Table 7.2), as `group.key` ids of Table 4.70: any basic poison (1), any
 * improved one (2), or the advanced poisons it names (3, 4); or a disease
 * whose Complexity DC falls in its band, or the disease it names (5–8).
 * @param {number} dice
 * @returns {string[]}
 */
export function hazardContagions(dice) {
	const level = Math.min(8, Math.max(1, Math.trunc(dice) || 1));
	const band = DISEASE_BANDS[level];
	return Object.entries(CONTAGIONS).filter(([, entry]) => {
		if (entry.group === "disease") {
			const dc = complexityOf(entry);
			return entry.key === band.named || (dc >= (band.min ?? 0) && dc <= (band.max ?? Infinity));
		}
		if (level === 1) return entry.group === "basic";
		if (level === 2) return entry.group === "improved";
		return entry.group === "advanced" && Boolean(ADVANCED_POISONS[level]?.includes(entry.key));
	}).map(([id]) => id);
}

/* -------------------------------------------- */
/*  Table 7.3: Nature's Fury (p403–404)          */
/* -------------------------------------------- */

/**
 * @typedef {object} FuryIntensity
 * @property {string} key
 * @property {number|null} dice   Its cost, or null for one only another intensity brings ("—").
 * @property {{formula: string, unit: string}|null} duration
 * @property {boolean} [each]     Its save and damage come each round, not once.
 * @property {{key: string, dc: number, half?: boolean}} [save] Failing it brings the damage and condition; a
 *   `half` save instead halves damage that comes either way (rounded down).
 * @property {{formula: string, types: string[]}} [damage]
 * @property {string} [condition] What a failed save (or the effect itself, without one) leaves.
 * @property {boolean} [always]   The condition comes whatever the save does (a bury zone's buried).
 * @property {{max: number, to: string, or?: string[]}[]} [worsen] Halfway through, the GC's d10 at or under `max` brings `to`,
 *   or one of `or` as suits the place (a severe wind's dust storm or tornado).
 * @property {number} [penalty]   Attack and Dex-based skill checks, for an earthquake.
 */

/**
 * Table 7.3: Nature's Fury (p403–404), each kind's intensities at the
 * characters' location. Effects the system can't apply on its own (vision,
 * hearing, flames put out, a pushed character's fall) are in the card's text.
 * The book's volcanic eruption rows run together: the moderate row's bomb is
 * read as costing 3 dice, as the others' cost their intensity, and the major
 * row prints no vision change or deafening save, which are left to the GC.
 */
export const NATURES_FURY = Object.freeze({
	earthquake: [
		{ key: "tremor", dice: 1, duration: { formula: "1", unit: "round" }, penalty: -2, save: { key: "reflex", dc: 10 }, damage: { formula: "1d4", types: ["lethal", "stress"] }, condition: "sprawled" },
		{ key: "minor", dice: 2, duration: { formula: "1d4", unit: "round" }, penalty: -4, each: true, save: { key: "reflex", dc: 15 }, damage: { formula: "1d4", types: ["lethal", "stress"] }, condition: "sprawled" },
		{ key: "moderate", dice: 3, duration: { formula: "2d4", unit: "round" }, penalty: -6, each: true, save: { key: "reflex", dc: 20 }, damage: { formula: "1d4", types: ["lethal", "stress"] }, condition: "sprawled" },
		{ key: "major", dice: 4, duration: { formula: "3d4", unit: "round" }, penalty: -8, each: true, save: { key: "reflex", dc: 25 }, damage: { formula: "1d4", types: ["lethal", "stress"] }, condition: "sprawled" }
	],
	fog: [
		{ key: "light", dice: 1, duration: { formula: "1d4", unit: "hour" }, worsen: [{ max: 1, to: "moderate" }] },
		{ key: "moderate", dice: 2, duration: { formula: "2d4", unit: "hour" }, worsen: [{ max: 1, to: "dense" }] },
		{ key: "dense", dice: 3, duration: { formula: "3d4", unit: "hour" } }
	],
	landslide: [
		{ key: "indirectSlide", dice: 1, duration: null, save: { key: "reflex", dc: 15 }, damage: { formula: "3d6", types: ["lethal", "stress"] }, condition: "buried" },
		{ key: "directSlide", dice: 2, duration: null, save: { key: "reflex", dc: 20 }, damage: { formula: "6d6", types: ["lethal", "stress"] }, condition: "buried" },
		{ key: "indirectBury", dice: 3, duration: null, save: { key: "reflex", dc: 15, half: true }, damage: { formula: "4d6", types: ["lethal", "stress"] }, condition: "buried", always: true },
		{ key: "directBury", dice: 4, duration: null, save: { key: "reflex", dc: 20, half: true }, damage: { formula: "8d6", types: ["lethal", "stress"] }, condition: "buried", always: true }
	],
	lightning: [
		{ key: "distant", dice: 1, duration: null },
		{ key: "local", dice: 2, duration: null, damage: { formula: "1d6", types: ["stress"] } },
		{ key: "near", dice: 3, duration: null, save: { key: "fortitude", dc: 10 }, damage: { formula: "2d6", types: ["flash", "bang", "stress"] }, condition: "sprawled", damageAlways: true },
		{ key: "direct", dice: 4, duration: null, save: { key: "fortitude", dc: 20 }, damage: { formula: "3d6", types: ["flash", "bang", "stress"] }, condition: "sprawled", damageAlways: true }
	],
	rainSnow: [
		{ key: "light", dice: 1, duration: { formula: "3d20", unit: "minute" }, worsen: [{ max: 1, to: "moderate" }] },
		{ key: "moderate", dice: 2, duration: { formula: "1d4", unit: "hour" }, worsen: [{ max: 1, to: "heavy" }] },
		{ key: "heavy", dice: 3, duration: { formula: "2d4", unit: "hour" }, worsen: [{ max: 1, to: "storm" }] },
		{ key: "storm", dice: 4, duration: { formula: "3d4", unit: "hour" }, worsen: [{ max: 1, to: "hurricane" }, { max: 2, to: "flashFlood" }] },
		{ key: "flashFlood", dice: null, duration: null, save: { key: "reflex", dc: 15 }, damage: { formula: "3d6", types: ["subdual"] }, condition: "sprawled", damageAlways: true },
		{ key: "flashFreeze", dice: null, duration: null, damage: { formula: "3d6", types: ["cold"] } },
		{ key: "hurricane", dice: null, duration: { formula: "3d4", unit: "hour" }, worsen: [{ max: 4, to: "flashFlood" }] },
		{ key: "blizzard", dice: null, duration: { formula: "3d4", unit: "hour" }, worsen: [{ max: 4, to: "flashFreeze" }] }
	],
	volcano: [
		{ key: "gentle", dice: 1, duration: { formula: "1d6", unit: "hour" }, save: { key: "fortitude", dc: 10 }, damage: { formula: "1d6", types: ["stress"] }, condition: "deafened", damageAlways: true, bomb: 1 },
		{ key: "minor", dice: 2, duration: { formula: "2d6", unit: "hour" }, save: { key: "fortitude", dc: 15 }, damage: { formula: "2d6", types: ["stress"] }, condition: "deafened", damageAlways: true, bomb: 2 },
		{ key: "moderate", dice: 3, duration: { formula: "3d6", unit: "hour" }, save: { key: "fortitude", dc: 20 }, damage: { formula: "3d6", types: ["stress"] }, condition: "deafened", damageAlways: true, bomb: 3, worsen: [{ max: 1, to: "poisonGas" }] },
		{ key: "major", dice: 4, duration: { formula: "4d6", unit: "hour" }, damage: { formula: "4d6", types: ["stress"] }, bomb: 4, worsen: [{ max: 1, to: "poisonGas" }] },
		{ key: "poisonGas", dice: null, duration: null }
	],
	wind: [
		{ key: "light", dice: 1, duration: { formula: "3d20", unit: "minute" }, worsen: [{ max: 1, to: "moderate" }] },
		{ key: "moderate", dice: 2, duration: { formula: "1d4", unit: "hour" }, worsen: [{ max: 1, to: "strong" }] },
		{ key: "strong", dice: 3, duration: { formula: "2d4", unit: "hour" }, save: { key: "fortitude", dc: 15 }, condition: "sprawled", worsen: [{ max: 1, to: "severe" }] },
		{ key: "severe", dice: 4, duration: { formula: "3d4", unit: "hour" }, save: { key: "fortitude", dc: 20 }, condition: "sprawled", worsen: [{ max: 1, to: "dustStorm", or: ["tornado"] }] },
		{ key: "dustStorm", dice: null, duration: { formula: "3d4", unit: "hour" }, save: { key: "fortitude", dc: 20 }, condition: "sprawled" },
		{ key: "tornado", dice: null, duration: { formula: "1d12", unit: "minute" }, save: { key: "fortitude", dc: 30 } }
	]
});

/** The kinds of Nature's Fury, in the table's order. */
export const FURY_KINDS = Object.freeze(Object.keys(NATURES_FURY));

/**
 * One intensity of a kind of Nature's Fury.
 * @param {string} kind
 * @param {string} key
 * @returns {FuryIntensity|null}
 */
export const furyIntensity = (kind, key) => NATURES_FURY[kind]?.find((entry) => entry.key === key) ?? null;

/**
 * What the GC's halfway d10 brings (Table 7.3): the first worsening whose
 * number the roll is at or under, or null. A storm's 1 is a hurricane or
 * blizzard and its 2 a flash flood or freeze, as suits the weather.
 * @param {FuryIntensity} intensity
 * @param {number} roll
 * @param {object} [options]
 * @param {boolean} [options.snow=false] Rain/snow fell as snow: the storm worsens to a blizzard or a flash freeze.
 * @returns {string|null} The intensity's key.
 */
export function furyWorsens(intensity, roll, { snow = false } = {}) {
	return furyWorsenChoices(intensity, roll, { snow })[0] ?? null;
}

/** What a rain or a storm worsens to when it falls as snow (Table 7.3). */
const AS_SNOW = Object.freeze({ hurricane: "blizzard", flashFlood: "flashFreeze" });

/**
 * Every intensity the GC's halfway d10 may bring (Table 7.3; M137), for the GC to choose among when there's more than
 * one: a severe wind's 1 is a dust storm or a tornado as suits the terrain (p404), and a storm's worsening is a hurricane
 * or a blizzard, a flash flood or a flash freeze, as it falls as rain or snow.
 * @param {FuryIntensity} intensity
 * @param {number} roll
 * @param {object} [options]
 * @param {boolean} [options.snow] Whether it falls as snow; unknown offers both.
 * @returns {string[]} Intensity keys; empty when it holds.
 */
export function furyWorsenChoices(intensity, roll, { snow } = {}) {
	const found = (intensity?.worsen ?? []).find((entry) => roll <= entry.max);
	if (!found) return [];
	const snowy = AS_SNOW[found.to];
	if (snowy) return snow === true ? [snowy] : snow === false ? [found.to] : [found.to, snowy];
	return [found.to, ...(found.or ?? [])];
}

/**
 * What one intensity does to one character (Table 7.3): the save they make,
 * whether its damage comes, halved or not, and whether its condition does.
 * @param {FuryIntensity} intensity
 * @param {boolean|null} saved Null when there's no save.
 * @returns {{damage: boolean, half: boolean, condition: boolean}}
 */
export function furyOutcome(intensity, saved) {
	if (!intensity.save) return { damage: Boolean(intensity.damage), half: false, condition: Boolean(intensity.condition) };
	if (intensity.save.half) return { damage: Boolean(intensity.damage), half: Boolean(saved), condition: Boolean(intensity.condition) };
	return {
		damage: Boolean(intensity.damage) && (intensity.damageAlways || !saved),
		half: false,
		condition: Boolean(intensity.condition) && (intensity.always || !saved)
	};
}

/* -------------------------------------------- */
/*  The other events (p401–406)                  */
/* -------------------------------------------- */

/**
 * Endangered Bystanders (p401): the d12s' total endangered, or 5 a die; their
 * statistics Tier IV, 1 lower for each die spent so (at least Tier I). No more
 * than 4 dice in all.
 * @param {object} input
 * @param {number} input.dice      Dice spent on how many.
 * @param {number} [input.lower=0] Dice spent lowering the Tier.
 * @returns {{tier: number, perDie: number, total: number}}
 */
export function bystanders({ dice, lower = 0 }) {
	const count = wholeNumber(dice);
	const down = wholeNumber(lower);
	return { tier: Math.max(1, BYSTANDER_TIER - down), perDie: 5, total: count + down };
}

/** Bystanders' base Tier and the most it drops (p401). */
export const BYSTANDER_TIER = 4;

/**
 * Marked for Death (p401): an assassin of the Tier the dice bought, who makes
 * 1 attempt on the character's life.
 * @param {number} dice
 * @returns {number} The Tier, I–V.
 */
export const assassinTier = (dice) => wholeNumber(dice, { min: 1, max: 5 });

/** The most Challenges a Mistaken Identity or Undesired Attention task has (p401, p406). */
export const EVENT_TASK_MOST = 5;

/** What each later Challenge adds to the DC (p401, p406). */
export const EVENT_TASK_STEP = 2;

/** What a failed Mistaken Identity task adds to each DC when it begins again (p402). */
export const MISTAKEN_RETRY = 5;

/**
 * A Mistaken Identity or Undesired Attention Complex Task (p401–402, p406):
 * 1 Challenge and 1 more a die, at most 5; the first DC 10 + the mission's
 * Threat Level, each one after 2 higher. A Mistaken Identity begun again
 * after failing has every DC 5 higher each time.
 * @param {object} input
 * @param {number} input.dice
 * @param {number} input.threatLevel
 * @param {number} [input.retries=0] Times a Mistaken Identity has failed and begun again.
 * @returns {{challenges: number, dc: number, step: number, dcs: number[]}}
 */
export function eventTask({ dice, threatLevel, retries = 0 }) {
	const challenges = Math.min(EVENT_TASK_MOST, 1 + wholeNumber(dice));
	const dc = 10 + wholeNumber(threatLevel) + MISTAKEN_RETRY * wholeNumber(retries);
	return { challenges, dc, step: EVENT_TASK_STEP, dcs: Array.from({ length: challenges }, (_, index) => dc + EVENT_TASK_STEP * index) };
}

/**
 * The exposure a failed Undesired Attention task costs each character (p406):
 * 3 Reputation or $150,000 of Net Worth a die.
 * @param {number} dice
 * @returns {{reputation: number, netWorth: number}}
 */
export const undesiredExposure = (dice) => ({ reputation: 3 * wholeNumber(dice), netWorth: 150000 * wholeNumber(dice) });

/**
 * The checks an Undesired Attention task allows next (p406): never the check
 * the last Challenge used, nor one used for half the Challenges (rounded up)
 * already.
 * @param {string[]} used The checks used so far, in order, as "skill.check" keys.
 * @param {number} challenges
 * @returns {{last: string|null, spent: string[]}} The check just used, and those used as often as allowed.
 */
export function attentionLimits(used, challenges) {
	const cap = Math.ceil(Math.max(1, challenges) / 2);
	const counts = new Map();
	for (const key of used) counts.set(key, (counts.get(key) ?? 0) + 1);
	return { last: used.at(-1) ?? null, spent: [...counts].filter(([, count]) => count >= cap).map(([key]) => key) };
}

/**
 * A Responsibility (p402): a Tier II NPC or a fragile item, which lingers a
 * scene a die (at least 1), and is wanted dead, caught or destroyed by 1 Tier
 * III NPC a die (at least 1). No more than 4 dice in all.
 * @param {object} input
 * @param {number} input.scenes  Dice spent on its scenes.
 * @param {number} input.hunters Dice spent on those after it.
 * @returns {{scenes: number, hunters: number, tier: number, hunterTier: number, itemSave: number}}
 */
export function responsibility({ scenes, hunters }) {
	return { scenes: Math.max(1, Math.trunc(scenes) || 0), hunters: Math.max(1, Math.trunc(hunters) || 0), tier: 2, hunterTier: 3, itemSave: 10 };
}

/** The contact grades a Rival Approach may offer, by dice (p404). */
export const RIVAL_CONTACTS = Object.freeze(["acquaintance", "associate", "confederate", "partner"]);

/**
 * A Rival Approach (p404–405): a sample special NPC of the dice's Tier, who
 * offers each character a contact of the dice's grade (good for one call) to
 * fail an objective, or 1 Reputation or $50,000 a die to join them. The whole
 * team must accept.
 * @param {number} dice
 * @returns {{tier: number, contact: string, reputation: number, netWorth: number}}
 */
export function rivalApproach(dice) {
	const count = wholeNumber(dice, { min: 1, max: 4 });
	return { tier: count, contact: RIVAL_CONTACTS[count - 1], reputation: count, netWorth: 50000 * count };
}

/** Shoddy dice past which an item is worthless (p405). */
export const WORTHLESS = 4;

/**
 * A Shoddy or Worthless Item (p405): 1–3 dice add 2 a die to the error range
 * of every attack and skill check made with it; 4 make it worthless.
 * @param {number} dice
 * @returns {{error: number, worthless: boolean}}
 */
export function shoddyItem(dice) {
	const count = wholeNumber(dice);
	return count >= WORTHLESS ? { error: 0, worthless: true } : { error: 2 * count, worthless: false };
}

/**
 * The error range a shoddy item adds to the attacks and checks made with it.
 * @param {number} shoddy The dice the event spent on it.
 * @returns {number}
 */
export const shoddyError = (shoddy) => shoddyItem(shoddy).error;

/**
 * A Surprise Chase or Surprise Combat (p405): 1 pursuer or combatant a die (at
 * least 1), and the dice that raise every NPC's Tier; no more than 4 in all.
 * Chase: Tier II hunters, each with 1d4 Tier I hired guns aboard (no more than
 * the vehicle holds) if the team rides. Combat: Tier II soldiers-for-hire, each
 * leading 1d4 Tier I hired guns.
 * @param {object} input
 * @param {number} input.count Dice spent on how many.
 * @param {number} [input.raise=0] Dice spent raising their Tiers.
 * @returns {{leaders: number, leaderTier: number, followers: string, followerTier: number, total: number}}
 */
export function surprise({ count, raise = 0 }) {
	const up = wholeNumber(raise);
	const leaders = Math.max(1, Math.trunc(count) || 0);
	return { leaders, leaderTier: Math.min(5, 2 + up), followers: "1d4", followerTier: Math.min(5, 1 + up), total: wholeNumber(count) + up };
}

/**
 * A Thief (p405): base Tier III, 1 higher a die (at most V); 3 Caliber II items
 * suited to the plan, 1 more a die; their Caliber 1 higher a die. No more than
 * 4 dice in all.
 * @param {object} input
 * @param {number} [input.tier=0]
 * @param {number} [input.items=0]
 * @param {number} [input.caliber=0]
 * @returns {{tier: number, items: number, caliber: number, total: number}}
 */
export function thief({ tier = 0, items = 0, caliber = 0 }) {
	const counts = { tier: wholeNumber(tier), items: wholeNumber(items), caliber: wholeNumber(caliber) };
	return { tier: Math.min(5, 3 + counts.tier), items: 3 + counts.items, caliber: Math.min(5, 2 + counts.caliber), total: counts.tier + counts.items + counts.caliber };
}

/**
 * The sample NPCs an event brings (p401–406; M125), by their names in the npcs compendium. `null` is a pick the GC
 * makes among the samples, the book naming none: Surprise Combat's soldier-for-hire, a Thief, a Responsibility,
 * those hunting it, and a Rival Approach's rival.
 */
export const CAST_SAMPLES = Object.freeze({
	hiredGun: "Hired Gun", hunter: "Hunter", assassin: "Assassin", bystander: "Bystander", observer: "Observer",
	martialArtsMaster: "Martial Arts Master", martialArtsMook: "Martial Arts Mook", streetBrawler: "Street Brawler", streetFighter: "Street Fighter"
});

/**
 * Who an event brings, as groups (p401–406; M125). Each group is `{role, npc, tier, count, each}`: the sample's name
 * (null for the GC's pick, `special` saying whether a special one), its Tier, how many (a number, or a formula rolled
 * for each of the group it follows, `each`), and `note` keys for what the card says besides.
 * @param {string} event A key of GC_EVENTS.
 * @param {object} input What the event's form chose.
 * @param {number} [input.dice=1]   Dice for the count.
 * @param {number} [input.raise=0]  Dice raising every Tier (Surprise Chase or Combat).
 * @param {number} [input.tier]     A Thief's Tier dice, or a Rival Approach's dice.
 * @param {number} [input.lower=0]  Endangered Bystanders' dice lowering the Tier.
 * @param {number} [input.count]    How many bystanders were endangered.
 * @param {number} [input.hunters=1] A Responsibility's hunters.
 * @param {object} [context]
 * @param {boolean} [context.armed=true]  The team carries weapons (Surprise Combat).
 * @param {"master"|"brawler"} [context.style="master"] Unarmed foes: a martial arts master and mooks, or a street
 *   brawler and street fighters.
 * @param {boolean} [context.driving=false] The team drives (Surprise Chase).
 * @param {number} [context.seats=4] The most passengers each hunter's vehicle holds.
 * @returns {{role: string, npc: string|null, special?: boolean, tier: number, count: number|string, each?: boolean, cap?: number, note?: string}[]}
 */
export function eventCast(event, input = {}, { armed = true, style = "master", driving = false, seats = 4 } = {}) {
	const dice = wholeNumber(input.dice, { min: 1 });
	switch (event) {
		case "surpriseCombat": {
			const party = surprise({ count: dice, raise: input.raise ?? 0 });
			const [leader, follower] = armed ? [null, CAST_SAMPLES.hiredGun]
				: style === "brawler" ? [CAST_SAMPLES.streetBrawler, CAST_SAMPLES.streetFighter] : [CAST_SAMPLES.martialArtsMaster, CAST_SAMPLES.martialArtsMook];
			return [
				{ role: "leader", npc: leader, special: true, tier: party.leaderTier, count: party.leaders, note: armed ? "armedLike" : "" },
				{ role: "squad", npc: follower, tier: party.followerTier, count: party.followers, each: true }
			];
		}
		case "surpriseChase": {
			const party = surprise({ count: dice, raise: input.raise ?? 0 });
			return [
				{ role: "hunter", npc: CAST_SAMPLES.hunter, tier: party.leaderTier, count: party.leaders, note: driving ? "sameVehicle" : "" },
				...(driving ? [{ role: "passengers", npc: CAST_SAMPLES.hiredGun, tier: party.followerTier, count: party.followers, each: true, cap: wholeNumber(seats), note: "caliberBelow" }] : [])
			];
		}
		case "markedForDeath": return [{ role: "assassin", npc: CAST_SAMPLES.assassin, tier: assassinTier(dice), count: 1 }];
		case "thief": return [{ role: "thief", npc: null, special: true, tier: thief({ tier: input.tier ?? 0 }).tier, count: 1 }];
		case "responsibility": {
			const parts = responsibility({ scenes: 1, hunters: input.hunters ?? 1 });
			return [
				{ role: "responsibility", npc: null, special: false, tier: parts.tier, count: 1 },
				{ role: "hunter", npc: null, special: false, tier: parts.hunterTier, count: parts.hunters }
			];
		}
		case "endangeredBystanders": {
			const party = bystanders({ dice: input.dice ?? 0, lower: input.lower ?? 0 });
			return [{ role: "bystander", npc: CAST_SAMPLES.bystander, tier: party.tier, count: Math.max(1, Math.trunc(Number(input.count)) || party.perDie * wholeNumber(input.dice, { min: 1 })) }];
		}
		case "rivalApproach": return [{ role: "rival", npc: null, special: true, tier: rivalApproach(input.tier ?? dice).tier, count: 1 }];
		case "underReview": return [{ role: "observer", npc: CAST_SAMPLES.observer, tier: 3, count: 1 }];
		default: return [];
	}
}

/** What a Thief's trigger reads as a prize (p405): Caliber III or higher, or a street value over $50,000. */
export const THIEF_PRIZE = Object.freeze({ caliber: 3, value: 50000 });

/**
 * Whether an item is a Thief's prize (p405): Caliber III or higher, or an actual cost over $50,000.
 * @param {{caliber: number, price: number}} item
 * @returns {boolean}
 */
export const thiefPrize = (item) => (Number(item?.caliber) || 0) >= THIEF_PRIZE.caliber || (Number(item?.price) || 0) > THIEF_PRIZE.value;

/**
 * Whether gear an agent just gained is one the Thief's trigger logs (p405; M137): a prize gained outside the Intel
 * Phase. The mission bundle's gear is the GC's own offer, which the team accepts as the Intel Phase's (p219, p431), so
 * it never counts, even when the GC hands it out after the phase.
 * @param {{caliber: number, price: number, source?: string}} item `source`: its pick source.
 * @param {boolean} inIntelPhase
 * @returns {boolean}
 */
export const prizeGained = (item, inIntelPhase) => !inIntelPhase && item?.source !== "bundle" && thiefPrize(item);

/**
 * A Thief's trigger (p405; M125, M137): a prize the team gained outside the Intel Phase, in the previous or the current
 * mission. The gains are logged as they arrive (module/actions/gear-arrivals.js), so an Intel Phase pick never counts.
 * @param {{name: string, caliber: number, price: number, mission: number|string}[]} prizes The logged gains.
 * @param {{mission: number|string}} now
 * @returns {{name: string, caliber: number, price: number}|null} The latest prize, or null.
 */
export const thiefTrigger = (prizes, now) => (prizes ?? []).filter((entry) => {
	const back = Number(now?.mission) - Number(entry.mission);
	return back >= 0 && back <= 1 && thiefPrize(entry);
}).at(-1) ?? null;

/**
 * Under Review's gear trigger (p406; M125): the team brought home no more than half its gear picks last mission.
 * @param {{picked: number, home: number}|null} gear
 * @returns {boolean}
 */
export const gearHomeTrigger = (gear) => (Number(gear?.picked) || 0) > 0 && 2 * (Number(gear.home) || 0) <= Number(gear.picked);

/**
 * The objectives a mission's ledger left ignored (p406; M125): neither met nor failed.
 * @param {{done?: boolean, failed?: boolean}[]} objectives
 * @returns {number}
 */
export const ignoredObjectives = (objectives) => (objectives ?? []).filter((objective) => !objective.done && !objective.failed).length;

/** Undesired Attention's blast (p406): a public explosion of 20 damage or more. */
export const ATTENTION_BLAST = 20;

/**
 * Whether a blast logged this mission sets off Undesired Attention (p406; M125, M137): 20 damage or more, at any time in
 * the current mission.
 * @param {{scene: number, mission: number, damage: number}[]} blasts
 * @param {{scene: number, mission: number}} now
 * @returns {boolean}
 */
export const blastTrigger = (blasts, now) => loggedThisMission((blasts ?? []).filter((entry) => (Number(entry.damage) || 0) >= ATTENTION_BLAST), now);

/**
 * Whether something logged happened in the current mission, in any scene of it.
 * @param {{mission: number|string}[]} log
 * @param {{mission: number|string}} now
 * @returns {boolean}
 */
export const loggedThisMission = (log, now) => (log ?? []).some((entry) => String(entry.mission) === String(now.mission));

/**
 * Whether something logged happened this scene or the last (p405–406; M125): an opponent escaping, for a Surprise
 * Chase or Combat.
 * The epochs may be stored as numeric strings, so they're compared as numbers.
 * @param {{scene: number|string, mission: number|string}[]} log
 * @param {{scene: number|string, mission: number|string}} now
 * @param {number} [scenes=1] How many scenes back count, 0 for this one only.
 * @returns {boolean}
 */
export const loggedRecently = (log, now, scenes = 1) => (log ?? []).some((entry) => {
	const back = Number(now.scene) - Number(entry.scene);
	return String(entry.mission) === String(now.mission) && back >= 0 && back <= scenes;
});

/** The lowest Caliber a team under review is held to (p406). */
export const REVIEW_CALIBER_FLOOR = 2;

/** What each Under Review die costs on Profession/Accomplishment checks (p406). */
export const REVIEW_PENALTY = Object.freeze({ modifier: -2, error: 1 });

/** No review in force. */
export const NO_REVIEW = Object.freeze({ dice: 0, streak: 0, mission: 0 });

/**
 * A stored review with anything missing filled in: the dice spent, the
 * objectives met in a row since, and the mission count it began in.
 * @param {object} stored
 * @returns {{dice: number, streak: number, mission: number}}
 */
export function normalizeReview(stored) {
	const value = stored && typeof stored === "object" ? stored : {};
	return { dice: wholeNumber(value.dice, { max: EVENT_DICE_LIMIT }), streak: wholeNumber(value.streak), mission: wholeNumber(value.mission) };
}

/**
 * The highest Caliber a team under review may pick its gear at (p406): 1 lower
 * a die, never below II, and never above what it was.
 * @param {number} caliber The mission's.
 * @param {number} dice
 * @returns {number}
 */
export function reviewCaliber(caliber, dice) {
	if (!(dice > 0)) return caliber;
	return Math.min(caliber, Math.max(REVIEW_CALIBER_FLOOR, caliber - Math.trunc(dice)));
}

/**
 * What a review does to a Profession/Accomplishment check (p406): −2 and 1
 * more error range a die.
 * @param {number} dice
 * @returns {{modifier: number, error: number}}
 */
export const reviewAccomplishment = (dice) => ({
	modifier: REVIEW_PENALTY.modifier * wholeNumber(dice),
	error: REVIEW_PENALTY.error * wholeNumber(dice)
});

/**
 * A review's progress after an objective is met or failed (p406): it ends
 * once the team meets as many objectives in a row as the dice spent; failing
 * one starts the count again. It carries over between missions.
 * @param {{dice: number, streak: number}} review
 * @param {"met"|"failed"} outcome
 * @returns {{dice: number, streak: number, ended: boolean}}
 */
export function reviewProgress(review, outcome) {
	const streak = outcome === "met" ? (review.streak ?? 0) + 1 : 0;
	return { dice: review.dice, streak, ended: streak >= review.dice };
}

/**
 * Wanted (p406): a Tier II detective hunts the team for the rest of the
 * mission, with Tier II officers, one for each character known to be on it.
 * Each time the team escapes by violence another hunt comes: Tier III SWAT,
 * then Tier IV, then Tier V from the fourth on.
 * @param {number} escapes Violent escapes so far.
 * @returns {{tier: number, wave: number, shoots: boolean}}
 */
export function wantedWave(escapes) {
	const wave = wholeNumber(escapes) + 1;
	return { tier: Math.min(5, 1 + wave), wave, shoots: wave > 1 };
}

/**
 * What the team's backers charge each character to spring them from custody
 * before the next mission (p406): 10 Reputation or $1,000,000, or twice that
 * if they attacked the police.
 * @param {boolean} attackedPolice
 * @returns {{reputation: number, netWorth: number}}
 */
export const springPrice = (attackedPolice) => (attackedPolice ? { reputation: 20, netWorth: 2000000 } : { reputation: 10, netWorth: 1000000 });

/**
 * The incident becoming wanted is (Table 7.7, p438): localized for 1 die,
 * citywide for 2, national for 3 and international for 4.
 * @param {number} dice
 * @returns {string|null} A key of the incidents objective's infractions.
 */
export const wantedIncident = (dice) => [null, "localized", "citywide", "national", "international"][Math.min(4, wholeNumber(dice))];

/* -------------------------------------------- */
/*  Triggers                                     */
/* -------------------------------------------- */

/**
 * The checks whose errors trigger each event (p401–402), as skills or
 * "skill.check" keys. Marked for Death's "Computers/Access System" names no
 * check this system's table has, so a Computers error of any kind counts.
 */
export const ERROR_TRIGGERS = Object.freeze({
	markedForDeath: ["computers", "investigation.canvassArea", "networking.contact", "streetwise.blackMarket", "streetwise.bribe"],
	mistakenIdentity: ["cultures", "impress", "intimidate", "manipulate", "networking"]
});

/**
 * Whether an error recorded this mission is with one of the listed checks.
 * @param {{skill: string, check?: string|null}} error
 * @param {string[]} listed
 * @returns {boolean}
 */
export const errorMatches = (error, listed) => listed.some((key) => key === error.skill || key === `${error.skill}.${error.check ?? ""}`);

/**
 * The exposure a set of charges added up to, by the objectives they broke.
 * @param {{group: string, reputation?: number, netWorth?: number}[]} charges
 * @param {string[]} [groups] Only these objectives; all when left out.
 * @returns {{reputation: number, netWorth: number}}
 */
export function exposureTotal(charges, groups) {
	return (charges ?? []).filter((charge) => !groups || groups.includes(charge.group)).reduce((sum, charge) => ({
		reputation: sum.reputation + (charge.reputation ?? 0),
		netWorth: sum.netWorth + (charge.netWorth ?? 0)
	}), { reputation: 0, netWorth: 0 });
}

/**
 * Exposure triggers (p404–406): a total of so much Reputation or Net Worth lost.
 * @param {{reputation: number, netWorth: number}} total
 * @param {{reputation: number, netWorth: number}} limit
 * @param {number} [money=1] The campaign's multiplier on Net Worth amounts (p409, p442), which the Net Worth line moves with.
 * @returns {boolean}
 */
export const exposureReaches = (total, limit, money = 1) => total.reputation >= limit.reputation || total.netWorth >= limit.netWorth * money;

/** The exposure each trigger asks for (p404–406). */
export const EXPOSURE_TRIGGERS = Object.freeze({
	// Any one character, last mission.
	rivalApproach: { reputation: 2, netWorth: 100000 },
	// The team together, last mission.
	underReview: { reputation: 10, netWorth: 500000 },
	// The team together this mission, from incidents, noise and anonymity.
	undesiredAttention: { reputation: 4, netWorth: 200000, groups: ["incidents", "noise", "anonymity"] }
});
