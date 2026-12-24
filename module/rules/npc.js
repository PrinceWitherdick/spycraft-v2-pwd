/**
 * An NPC's numbers (p443–454): each statistic is a grade I–X read off Table
 * 7.11 at the Threat Level, shifted by the NPC's Tier; qualities, origins and
 * attributes change them from there; and the grades, qualities and gear add
 * up to the NPC's XP reward. Pure functions with no Foundry dependency. Page
 * numbers are PDF page indexes (printed page + 2).
 */

import { ATTRIBUTES, PROFICIENCIES, SKILLS } from "../config.js";
import { gcDie } from "./action-dice.js";
import { permanentLoss } from "./attribute-damage.js";
import { classBanned } from "./campaign-bans.js";
import { combatProfile, defenseParts, initiativeParts, injurySpeed, saveParts, skillBonuses, temporaryAttributes } from "./character.js";
import { checkRanges, focusRanks, formatRanges } from "./checks.js";
import { sizeModifier } from "./combat.js";
import { conditionModifiers, losesDexForRanks, vulnerableOnlyFlatFooted, withClimbingFeats } from "./conditions.js";
import { actionDice, attributeModifier, resultCap } from "./core-tables.js";
import { buildUpTracks, deathThreshold, itemCondition, sizedWounds } from "./damage.js";
import { grantNames, totalGrants } from "./grants.js";
import { heldGear } from "./gear-rules.js";
import { abilitySource, derivedContextOf, derivedModifiers, featCountByTree, expandSourceRules, heldFeats, heldOrigins, readCell, resolveSourceRules, ruleEffects, sourceGrants, withRuleResistances } from "./feat-rules.js";
import { abilityKey, readAbility } from "./classes.js";
import {
	CONSTRUCT_IMMUNITIES,
	NPC_QUALITIES,
	SKILLED_LIMIT,
	VILLAIN_DEFENSES,
	ALTERNATE_IDENTITY,
	activeQualities,
	augmentedNames,
	burrowing,
	entryRank,
	extendedTraining,
	featLimit,
	qualityEffects,
	qualityWarnings,
	qualityXp
} from "./npc-qualities.js";
import { MAX_GRADE, MIN_GRADE, gradeBonus, gradeHealth, npcThreatLevel, skillGradeBonus } from "./npc-tables.js";
import { drainedGrade, drainedLevels } from "./drain.js";
import { GADGET_FLIGHT, withGadgetFlight } from "./gadgets.js";
import { APPEARANCE_SKILLS, ORIGIN_RESULT_CAP_LIMIT } from "./skills.js";
import { lifestyleBenefits } from "./wealth.js";
import { crowdRow } from "./social.js";
import { partnerVitalityGrade } from "./partners.js";
import { scentRange, scentSenses } from "./senses.js";
import { wholeNumber } from "./modifiers.js";

/** NPC types (p443). */
export const NPC_CATEGORIES = Object.freeze(["standard", "special", "animal"]);

/** An NPC's attributes are all 10 unless a quality says otherwise; an animal's Int starts at 2 (p447, p454). */
export const NPC_ATTRIBUTE = 10;
export const ANIMAL_INT = 2;

/** An animal's Int may rise to 6 at most; any attribute stays within 2–30 (p447, p450, p453). */
export const ANIMAL_INT_MAX = 6;
export const ATTRIBUTE_RANGE = Object.freeze({ min: 2, max: 30 });

/**
 * The graded statistics in the stat block's order (p445). A standard NPC or
 * animal has a Damage save and no vitality or wounds; a special NPC the
 * reverse. Wealth is graded too, and may be "None" (grade 0).
 */
export const NPC_GRADES = Object.freeze(["initiative", "attack", "defense", "resilience", "damageSave", "vitality", "competence", "wealth"]);

/** The grades Table 7.11 turns into bonuses. */
export const NPC_STATS = Object.freeze(["initiative", "attack", "defense", "resilience", "damageSave", "competence"]);

/** The skills an animal may have ranks in (p447). Search's check is Perception. */
export const ANIMAL_SKILLS = Object.freeze([
	"acrobatics", "athletics", "blend", "intimidate", "notice", "search", "resolve", "senseMotive", "sneak", "survival", "tactics"
]);

/**
 * Whether a character's check threats stay threats, never activated as critical successes: a standard NPC's, unless
 * it's a prodigy (p450, p454).
 * @param {{type?: string, system?: {special?: boolean, prodigy?: boolean}}|null|undefined} actor
 * @returns {boolean}
 */
export const checkNoCritical = (actor) => actor?.type === "npc" && !actor.system?.special && !actor.system?.prodigy;

/** The checks an animal may make (p447). */
export const ANIMAL_CHECKS = Object.freeze([
	"ambush", "awareness", "balance", "climb", "coercion", "escape", "falling", "foraging", "forcedMarch", "jump", "hide",
	"maneuverFoot", "morale", "powerLifting", "resistImpress", "resistIntimidate", "resistManipulate", "perception", "smash",
	"speedPush", "stashItemScenery", "stealth", "swim", "tumble", "tracking"
]);

/**
 * The combat actions an animal may take (p447), by ACTIONS key: the usual ones, a Grapple (though not of a second
 * opponent), and final attacks as they come. An augmented animal with an attached firearm adds the firearm's, and one
 * of Int 5 or 6 the cleverer ones.
 */
export const ANIMAL_ACTIONS = Object.freeze({
	usual: Object.freeze([
		"standardAttack", "standardMove", "bullRush", "calledShot", "cheapShot", "coupDeGrace", "crouch", "delay", "disarm",
		"dropProne", "fightDefensively", "press", "refresh", "regroup", "run", "standUp", "threaten", "trip", "withdraw",
		"grapple", "finalAttack"
	]),
	firearm: Object.freeze(["autofire", "coverFire", "strafe", "suppressiveFire"]),
	clever: Object.freeze(["anticipate", "bounce", "burst", "draw", "pummel", "ready", "standOff", "tire"]),
	cleverInt: 5
});

/**
 * Whether an animal may take a combat action (p447).
 * @param {string} action A key of ACTIONS.
 * @param {object} [input]
 * @param {number} [input.int=2]       Its Intelligence score.
 * @param {boolean} [input.firearm=false] It attacks with a firearm attached by the augmented quality.
 * @returns {boolean}
 */
export function animalAllows(action, { int = 2, firearm = false } = {}) {
	if (ANIMAL_ACTIONS.usual.includes(action)) return true;
	if (firearm && ANIMAL_ACTIONS.firearm.includes(action)) return true;
	return int >= ANIMAL_ACTIONS.cleverInt && ANIMAL_ACTIONS.clever.includes(action);
}

/** An animal's Training DC: 30 if wild, else 30 − Wis, at least 15 (p447). */
export const TRAINING_DC = Object.freeze({ wild: 30, min: 15 });

/** Improved hearing and scent reach Wis × 10 ft., improved vision Wis × 20 ft. (p450). */
export const SENSE_RANGE = Object.freeze({ hearing: 10, scent: 10, vision: 20 });

/** A diving animal holds its breath for 15 × Con minutes (p449). */
export const DIVING_MINUTES = 15;

/**
 * @param {"standard"|"special"|"animal"} category
 * @returns {Record<string, number>} Each attribute's score before any quality (p447, p454).
 */
export function defaultAttributes(category) {
	return Object.fromEntries(ATTRIBUTES.map((key) => [key, category === "animal" && key === "int" ? ANIMAL_INT : NPC_ATTRIBUTE]));
}

/**
 * How far an NPC's attributes stand from their starting scores (p447, p454): what the superior (+) and inferior (−)
 * attribute qualities changed, each point 1 XP (p450, p453).
 * @param {Record<string, number>|undefined} scores Its scores; one missing is at its start.
 * @param {"standard"|"special"|"animal"} category
 * @returns {Record<string, number>}
 */
export function attributeShifts(scores, category) {
	return Object.fromEntries(Object.entries(defaultAttributes(category)).map(([key, start]) => [key, (scores?.[key] ?? start) - start]));
}

/* -------------------------------------------- */
/*  Equipment (p445–447)                        */
/* -------------------------------------------- */

/** The kinds of gear a stat block lists. */
export const EQUIPMENT_KINDS = Object.freeze(["weapon", "gear", "vehicle"]);

/**
 * What an NPC carries of one kind under big budget or shoe string (p408, p410; M125), which move every gear pick's
 * Caliber, NPCs' too. A step up moves each item a Caliber higher, and one pushed past V stays V and brings 1 more
 * Caliber I item of the kind; a step down moves each a Caliber lower, and one pushed below I is lost. The XP the GC
 * spent stays as entered.
 * @param {number[]} counts Items by Caliber, I to V.
 * @param {number} [shift=0] The campaign's caliberShift.
 * @returns {number[]}
 */
export function shiftedEquipment(counts, shift = 0) {
	const held = Array.from({ length: 5 }, (_, index) => wholeNumber(counts?.[index]));
	const steps = Math.trunc(Number(shift) || 0);
	if (steps > 0) {
		const past = held.slice(5 - Math.min(steps, 5)).reduce((sum, count) => sum + count, 0);
		const moved = [...Array(Math.min(steps, 5)).fill(0), ...held].slice(0, 5);
		moved[4] += past;
		moved[0] += past;
		return moved;
	}
	if (steps < 0) return [...held.slice(Math.min(-steps, 5)), ...Array(Math.min(-steps, 5)).fill(0)];
	return held;
}

/** The item types each equipment kind's picks are filled with (p445–447). */
export const EQUIPMENT_ITEM_TYPES = Object.freeze({ weapon: ["weapon"], gear: ["armor", "gear", "kit"], vehicle: ["vehicle"] });

/**
 * The equipment picks an NPC hasn't filled yet (p445–447): each kind's picks by Caliber, less the items it owns of that
 * kind and Caliber. An item with no Caliber fills a Caliber I pick; extra items never go below 0.
 * @param {Record<string, number[]>} allowed Picks by kind, I to V (as carried, after any Caliber shift).
 * @param {{type: string, caliber?: number}[]} owned The NPC's items.
 * @returns {Record<string, number[]>}
 */
export function equipmentToPick(allowed, owned = []) {
	return Object.fromEntries(EQUIPMENT_KINDS.map((kind) => {
		const left = Array.from({ length: 5 }, (_, index) => wholeNumber(allowed?.[kind]?.[index]));
		for (const item of owned) {
			if (!EQUIPMENT_ITEM_TYPES[kind].includes(item.type)) continue;
			const index = wholeNumber(item.caliber, { min: 1, max: 5 }) - 1;
			if (left[index] > 0) left[index] -= 1;
		}
		return [kind, left];
	}));
}

/** XP per item beyond the starting ones, per Caliber raised, and back per starting item removed (p447). */
export const EQUIPMENT_XP = Object.freeze({ extra: 1, raise: 1, removed: -2 });

/** Where a squad weapon or item sits in the counts by Caliber: Caliber V (p452–453). */
const SQUAD_CALIBER = 4;

/**
 * A group's squad weapons and items, 1 per application of each quality (p452–453).
 * @param {{key: string, rank?: number}[]} qualities
 * @returns {{weapon: number, gear: number}}
 */
export function squadEquipment(qualities) {
	const ranks = (key) => (qualities ?? []).filter((entry) => entry.key === key).reduce((sum, entry) => sum + entryRank(entry), 0);
	return { weapon: ranks("squadWeapon"), gear: ranks("squadItem") };
}

/** Stockpiles per weapon an NPC carries (p447): 1 standard, 3 special. Each 2 more cost 1 XP. */
export const AMMO_STOCKPILES = Object.freeze({ standard: 1, special: 3, perXp: 2 });

/**
 * What an NPC starts with before the GC changes anything (p445, p447): 1
 * Caliber I weapon and 1 Caliber I gear pick, and 1 Caliber I vehicle for a
 * special NPC or an NPC group. Animals start with nothing.
 * @param {"standard"|"special"|"animal"} category
 * @param {boolean} [group=false]
 * @returns {Record<string, number>}
 */
export function startingEquipment(category, group = false) {
	if (category === "animal") return { weapon: 0, gear: 0, vehicle: 0 };
	return { weapon: 1, gear: 1, vehicle: category === "special" || group ? 1 : 0 };
}

/**
 * @typedef {object} EquipmentInput
 * @property {number[]} weapon  Items by Caliber: [Caliber I, II, III, IV, V].
 * @property {number[]} gear
 * @property {number[]} vehicle
 * @property {number} [ammo=0]  Stockpiles beyond those it carries.
 */

/**
 * What an NPC's gear adds to its XP reward (p447): +1 per item beyond the
 * starting ones, +1 per Caliber above I, −2 per starting item given up, and
 * +1 per 2 extra ammunition stockpiles. A group's squad weapons and items
 * (p452–453) are Caliber V pieces its quality already paid for, so that
 * many Caliber V ones cost nothing here.
 * @param {EquipmentInput} equipment
 * @param {"standard"|"special"|"animal"} category
 * @param {boolean} [group=false]
 * @param {{weapon?: number, gear?: number}} [squad] Squad weapons and items, by kind.
 * @returns {{kinds: Record<string, {count: number, start: number, xp: number}>, ammo: number, total: number}}
 */
export function equipmentXp(equipment, category, group = false, squad = {}) {
	const start = startingEquipment(category, group);
	const kinds = {};
	let total = 0;
	for (const kind of EQUIPMENT_KINDS) {
		const counts = (equipment?.[kind] ?? []).map((count) => Math.max(0, Math.trunc(Number(count) || 0)));
		const free = Math.min(Math.max(0, Math.trunc(squad[kind] ?? 0)), counts[SQUAD_CALIBER] ?? 0);
		if (free) counts[SQUAD_CALIBER] -= free;
		const count = counts.reduce((sum, value) => sum + value, 0);
		const raises = counts.reduce((sum, value, index) => sum + value * index, 0);
		const xp = EQUIPMENT_XP.extra * Math.max(0, count - start[kind])
			+ EQUIPMENT_XP.removed * Math.max(0, start[kind] - count)
			+ EQUIPMENT_XP.raise * raises;
		kinds[kind] = { count, start: start[kind], xp };
		total += xp;
	}
	const ammo = Math.ceil(Math.max(0, Math.trunc(Number(equipment?.ammo) || 0)) / AMMO_STOCKPILES.perXp);
	return { kinds, ammo, total: total + ammo };
}

/* -------------------------------------------- */
/*  XP (p454)                                   */
/* -------------------------------------------- */

/** A special NPC's reward counts 4 times toward the mission (p454). */
export const SPECIAL_XP_MULTIPLIER = 4;

/** The GC may nudge any NPC's reward by up to 10 either way (p457). */
export const XP_ADJUSTMENT_LIMIT = 10;

/**
 * What brings a sample NPC's reward to the one its stat block prints (p455–458). The book's rewards don't all follow
 * its formula (p454): most stand within the GC's ±10 (p457) and are stored as that adjustment, but a few stand
 * further off with nothing in the block to account for it (the black bear's 36 XP against 61, p458). Those keep the
 * printed reward as written: the adjustment goes as far as it may, and the rest is the print's own gap.
 * @param {number|null} printed  The block's XP, or null when it prints none.
 * @param {number} computed      The formula's reward, with no adjustment.
 * @returns {{adjustment: number, printGap: number}}
 */
export function xpAsPrinted(printed, computed) {
	if (printed === null || printed === undefined || !Number.isFinite(Number(printed))) return { adjustment: 0, printGap: 0 };
	const gap = Math.trunc(Number(printed)) - Math.trunc(Number(computed) || 0);
	const adjustment = Math.max(-XP_ADJUSTMENT_LIMIT, Math.min(XP_ADJUSTMENT_LIMIT, gap));
	return { adjustment, printGap: gap - adjustment };
}

/**
 * A 'full' special NPC antagonist adds 300 XP to the mission for each scene
 * it appears in (p454), and so does a standard NPC the GC promotes (p400).
 */
export const FULL_SPECIAL_XP = 300;

/**
 * An NPC may use an ability or resource that costs Reputation or Net Worth:
 * its reward for the mission rises by a quarter of the Reputation cost,
 * rounded up, and it counts as exposed by as much (p454).
 * @param {number} cost
 * @returns {number}
 */
export const reputationXp = (cost) => Math.ceil(Math.max(0, Math.trunc(Number(cost) || 0)) / 4);

/**
 * The grades that count toward the base reward: every graded statistic the
 * NPC has, Wealth included (p454). An animal has no Competence (p447).
 * @param {"standard"|"special"|"animal"} category
 * @returns {string[]}
 */
export function countedGrades(category) {
	return NPC_GRADES.filter((key) => {
		if (key === "vitality") return category === "special";
		if (key === "damageSave") return category !== "special";
		if (key === "competence") return category !== "animal";
		return true;
	});
}

/**
 * @typedef {object} XpInput
 * @property {"standard"|"special"|"animal"} category
 * @property {boolean} [group=false]
 * @property {Record<string, number>} grades   Keyed by NPC_GRADES; Wealth 0 is "None".
 * @property {{key: string, rank?: number, choice?: string}[]} [qualities]
 * @property {{skill: string, grade: number}[]} [skilled]
 * @property {Record<string, number>} [attributes] Scores the GC set, before any Talent.
 * @property {number} [feats=0]
 * @property {boolean} [specialty=false]
 * @property {boolean} [talent=false]
 * @property {EquipmentInput} [equipment]
 * @property {number} [adjustment=0]            The GC's nudge, ±10 (p457).
 * @property {number} [printGap=0]              A sample NPC's printed reward, where it stands further from the formula
 *   than the GC's nudge reaches (xpAsPrinted).
 * @property {{cost: number}[]} [reputationCosts] Reputation costs it has paid this mission (p454).
 * @property {boolean} [promoted=false]          A standard NPC the GC promoted for the mission (p400).
 */

/**
 * An NPC's XP reward (p448, p454): the sum of its grades, then gear and
 * qualities. Qualities can't take it below half the grades' sum (rounded
 * up), and no reward is negative. A special NPC's reward counts ×4 toward
 * the mission; each NPC type counts once however many turn up. Reputation
 * it spends adds a quarter of the cost for the mission (p454). A promoted
 * NPC counts as a 'full' special NPC instead, 300 XP a scene (`perScene`,
 * p400, p454).
 * @param {XpInput} input
 */
export function npcXp(input) {
	const { category } = input;
	const base = countedGrades(category).reduce((sum, key) => sum + Math.max(0, Math.trunc(input.grades?.[key] ?? 0)), 0);
	const gear = equipmentXp(input.equipment, category, input.group, input.group ? squadEquipment(input.qualities) : {});
	const attributes = Object.values(attributeShifts(input.attributes, category)).reduce((sum, shift) => sum + shift, 0);
	const parts = {
		entries: (input.qualities ?? []).reduce((sum, entry) => sum + qualityXp(entry), 0),
		skilled: (input.skilled ?? []).reduce((sum, entry) => sum + NPC_QUALITIES.skilled.xp * Math.max(0, Math.trunc(entry.grade ?? 0)), 0),
		attributes,
		feats: NPC_QUALITIES.feat.xp * (input.feats ?? 0),
		specialty: input.specialty ? NPC_QUALITIES.specialty.xp : 0,
		talent: input.talent ? NPC_QUALITIES.talented.xp : 0
	};
	const qualities = Object.values(parts).reduce((sum, value) => sum + value, 0);
	const beforeQualities = base + gear.total;
	let reward = beforeQualities + qualities;
	const floor = Math.ceil(base / 2);
	const floored = qualities < 0 && reward < Math.min(beforeQualities, floor);
	if (floored) reward = Math.min(beforeQualities, floor);
	const adjustment = Math.max(-XP_ADJUSTMENT_LIMIT, Math.min(XP_ADJUSTMENT_LIMIT, Math.trunc(input.adjustment ?? 0)));
	const reputation = (input.reputationCosts ?? []).reduce((sum, entry) => sum + reputationXp(entry.cost), 0);
	const printGap = Math.trunc(Number(input.printGap) || 0);
	const total = Math.max(0, reward + adjustment + printGap) + reputation;
	const promoted = Boolean(input.promoted) && category !== "special";
	return {
		base,
		gear,
		parts,
		qualities,
		floored,
		adjustment,
		printGap,
		reputation,
		total,
		perScene: promoted,
		mission: promoted ? FULL_SPECIAL_XP : category === "special" ? total * SPECIAL_XP_MULTIPLIER : total
	};
}

/* -------------------------------------------- */
/*  Deriving an NPC                              */
/* -------------------------------------------- */

/**
 * @typedef {object} NpcInput
 * @property {"standard"|"special"|"animal"} category
 * @property {boolean} [group=false]
 * @property {number} threatLevel             The mission's Threat Level.
 * @property {number} [tier=3]
 * @property {boolean} [commander=false]      This member leads its squad (the commander quality).
 * @property {Record<string, number>} grades  Keyed by NPC_GRADES.
 * @property {Record<string, number>} [attributes] Scores the GC set.
 * @property {{key: string, rank?: number, choice?: string}[]} [qualities]
 * @property {{skill: string, grade: number, focus?: string}[]} [skilled]
 * @property {EquipmentInput} [equipment]
 * @property {object[]} [grants]              The Talent's and Specialty's grants.
 * @property {object[]} [featItems]           Its feats' data (id, name, grants, rules, choice, pick), as rule sources.
 * @property {{id: string, name: string, rules: object[]}[]} [origins] The Talent and Specialty, for their rules.
 * @property {object[]} [gearItems]           Its gear (gear-rules.js gearEntryOf), whose rules join its feats'.
 * @property {number} [feats=0]
 * @property {boolean} [specialty=false]
 * @property {boolean} [talent=false]
 * @property {number} [xpAdjustment=0]
 * @property {number} [xpPrintGap=0]         A sample NPC's printed reward beyond the adjustment's reach (xpAsPrinted).
 * @property {{damage: number}} [vitality]
 * @property {{damage: number}} [wounds]
 * @property {string[]} [conditions]
 * @property {number} [stress=0]
 * @property {number} [subdual=0]
 * @property {{key: string, attribute?: string}[]} [injuries] Critical injuries still healing (Table 5.5, p334).
 * @property {boolean} [promoted=false]       A standard NPC or animal the GC promoted to special for the mission (p400).
 * @property {boolean} [partner=false]        An agent's animal partner: a special character, its vitality grade a step
 *   higher (Animal Partner, p203; M96).
 * @property {boolean} [alternateForm=false]  It's in its alternate identity or form (p448).
 * @property {{cost: number, exposure?: string}[]} [reputationCosts] Reputation costs it paid this mission (p454).
 * @property {number} [failedSaves=0]         A construct's failed Damage saves, as an item's (p449, p226).
 * @property {number} [drained=0]             Levels drained (p342–343).
 */

/**
 * An NPC's class ability qualities as rule sources (p448), from the abilities'
 * written data: the stage the quality names ("Evasion II"), and its Threat
 * Level standing in for the class level. One without data does nothing.
 * @param {{choice: string, definition: {name: string, grants?: object[], rules?: object[]}|null}[]} abilities
 * @param {number} threatLevel
 * @returns {import("./feat-rules.js").RuleSource[]}
 */
export function npcAbilities(abilities, threatLevel) {
	return abilities.filter((entry) => entry.definition).map(({ choice, definition }) => abilitySource(`ability:npc:${abilityKey(choice)}`, definition, {
		numeral: readAbility(choice).numeral || 1, classLevel: threatLevel, gained: 1, cell: readCell(choice), optionCount: {}
	}));
}
/** deriveNpc's skilled quality by skill: its best bonus, which also counts as ranks, and its focuses (p452, p454). */
function skilledBonuses(skilled, gradeDrop, threatLevel) {
	const skilledBy = {};
	for (const entry of skilled) {
		if (!SKILLS[entry.skill]) continue;
		const bonus = skillGradeBonus(drainedGrade(entry.grade, gradeDrop), threatLevel);
		const current = skilledBy[entry.skill];
		skilledBy[entry.skill] = {
			bonus: Math.max(current?.bonus ?? 0, bonus),
			focuses: [...(current?.focuses ?? []), ...(entry.focus ? [entry.focus] : [])]
		};
	}
	return skilledBy;
}

/** deriveNpc's skills as the sheet lists them: the better of Competence and the skilled quality (p452, p454). */
function npcSkills({ skilledBy, animal, ranksOf, training, lentTraining, disguised, crowd, insight, grants, appearanceMod, mod, conditions }) {
	return Object.fromEntries(Object.entries(SKILLS).map(([key, config]) => {
		const skilled = skilledBy[key];
		const available = !animal || ANIMAL_SKILLS.includes(key);
		const ranks = ranksOf(key);
		// Extended training's Drive focuses (p449).
		const focuses = new Set([...(skilled?.focuses ?? []), ...(key === "drive" ? training.focuses : []), ...(disguised ? [] : lentTraining.focuses[key] ?? [])]);
		const focus = crowd ? { ranks, untrained: false } : config.focus ? focusRanks(ranks, focuses.size > 0) : { ranks, untrained: ranks === 0 };
		const skillInsight = insight(key);
		const threatIncrease = grants.threat[key] ?? 0;
		const ranges = formatRanges(checkRanges({ threatIncrease, untrained: focus.untrained }));
		const baseCap = resultCap(ranks);
		const capIncrease = grants.resultCap[key] ?? 0;
		const appearance = APPEARANCE_SKILLS.includes(key) ? appearanceMod : 0;
		const flat = focus.ranks + skillInsight + appearance;
		return [key, {
			ranks,
			misc: 0,
			focuses,
			fortes: [],
			available,
			// Skills the skilled quality names are the NPC's class skills (p454).
			classSkill: Boolean(skilled),
			skilled: skilled?.bonus ?? null,
			insight: skillInsight,
			// Whose it is, for the card (F-167).
			...(skillInsight && grantNames(grants, key) ? { insightName: grantNames(grants, key) } : {}),
			appearance,
			threatIncrease,
			bonuses: skillBonuses({ attributes: config.attributes, flat, mod, conditions }),
			resultCap: capIncrease > 0 ? Math.max(baseCap, Math.min(ORIGIN_RESULT_CAP_LIMIT, baseCap + capIncrease)) : baseCap,
			threatRange: ranges.threat,
			untrained: focus.untrained,
			errorRange: ranges.error
		}];
	}));
}

/**
 * Everything an NPC's sheet and rolls use (p443–454).
 *
 * - Statistics are Table 7.11's at the NPC's Threat Level: the mission's,
 *   shifted by Tier and, for a squad's commander, by 2.
 * - A superior or inferior attribute, and a Talent's, change the numbers
 *   that use it during play rather than the stat block (p450, p453), so
 *   attribute modifiers add on top.
 * - Options that change vitality or wounds apply to a special NPC as written;
 *   a standard NPC's or animal's Damage save moves by 1 per wound point or 2
 *   vitality points instead (p454). Con does the same, since wound points
 *   follow Con.
 * - A special NPC's wounds are scaled by its Size (Table 5.13, p351): the
 *   table's figure with the Con shift, times the Size's fraction. A standard
 *   NPC's or animal's Damage save is unaffected by Size (p349).
 * - A standard NPC or animal the GC promotes takes damage as a special
 *   character for the mission (p400), its vitality and wounds read at the
 *   grade its stat block gives "Damage save or v/wp" (p445).
 * - In its alternate identity or form an NPC has grade I in every statistic
 *   and no quality but that one (p448); its XP reward stays the real one's.
 * @param {NpcInput} input
 */
export function deriveNpc(input) {
	const category = NPC_CATEGORIES.includes(input.category) ? input.category : "standard";
	const promoted = Boolean(input.promoted) && category !== "special";
	// An animal partner is a special character (p203).
	const partner = Boolean(input.partner) && category === "animal";
	const special = category === "special" || promoted || partner;
	// A special NPC is one person; standard NPCs and animals may come as a group (p445).
	const group = category !== "special" && !partner && Boolean(input.group);
	const animal = category === "animal";
	const allEntries = input.qualities ?? [];
	const disguised = Boolean(input.alternateForm) && allEntries.some((entry) => entry.key === "alternateIdentity");
	// A lost item takes its removable quality away (p450); an alternate form has only that quality (p448).
	const entries = disguised ? allEntries.filter((entry) => entry.key === "alternateIdentity") : activeQualities(allEntries);
	const keys = new Set(entries.map((entry) => entry.key));
	const levelled = npcThreatLevel(input.threatLevel ?? 1, {
		tier: input.tier, commander: Boolean(input.commander) && keys.has("commander")
	});
	// A drain (p342–343) costs a special NPC levels, its Threat Level standing in for them, never below 1; a standard
	// NPC or animal 1 from each grade instead (its qualities go in the entries, activeQualities).
	const drainedBy = special ? drainedLevels(levelled, input.drained ?? 0) : 0;
	const threatLevel = levelled - drainedBy;
	const gradeDrop = special ? 0 : Math.max(0, Math.trunc(input.drained ?? 0));
	const grade = (key) => (disguised ? MIN_GRADE
		: Math.min(MAX_GRADE, Math.max(MIN_GRADE, drainedGrade(Math.trunc(input.grades?.[key] ?? MIN_GRADE), gradeDrop))));
	const stats = Object.fromEntries(NPC_STATS.map((key) => [key, gradeBonus(key, grade(key), threatLevel)]));
	// An animal never has a Competence bonus (p447).
	if (animal) stats.competence = 0;
	const effects = qualityEffects(entries, { threatLevel });

	// Conditions, less those a construct never gains (p449).
	const statuses = (input.conditions ?? []).filter((key) => !effects.construct || !CONSTRUCT_IMMUNITIES.includes(key));
	// A held status's own numbers on top (a doubled Cheap Shot's, an Atemi's; M65).
	const conditions = conditionModifiers(statuses, input.conditionAdds ?? []);

	// Attributes: the GC's scores, then the Talent's adjustments (p453), then conditions and critical injuries.
	const defaults = defaultAttributes(category);
	const scores = Object.fromEntries(ATTRIBUTES.map((key) => [key, input.attributes?.[key] ?? defaults[key]]));
	// Superior and inferior attributes, a Talent and a Specialty are qualities the alternate form lacks.
	const formScores = disguised ? defaults : scores;
	// Feats bring grants and rules as an agent's do (module/rules/feat-rules.js); an alternate form has none.
	const sources = disguised ? [] : [...heldFeats(input.featItems ?? []), ...heldOrigins(input.origins ?? []), ...npcAbilities(input.classAbilities ?? [], threatLevel)];
	// Its weapon proficiencies: every one for an NPC that fights; for a non-combatant, its fists and natural attacks and
	// what extended training gives (p449–450).
	const training = extendedTraining(entries);
	// A Pointman's Lead may share a focus or weapon proficiency with an ally for the session (p42; M138).
	const lentTraining = { proficiencies: input.lentTraining?.proficiencies ?? [], focuses: input.lentTraining?.focuses ?? {} };
	const proficiencies = effects.traits?.includes("nonCombatant") ? [...new Set(["unarmed", ...training.proficiencies, ...lentTraining.proficiencies])] : [...PROFICIENCIES];
	// Its gear in use brings rules too (module/rules/gear-rules.js).
	sources.push(...heldGear(input.gearItems ?? [], { proficiencies }));
	// Options that count starting action dice read Table 1.3's count at the Threat Level, the NPC's Career Level (p454).
	const startingDice = actionDice(threatLevel).count;

	// Skills (p452, p454): the better of Competence and the skilled quality, which also counts as ranks.
	const skilledBy = skilledBonuses(disguised ? [] : input.skilled ?? [], gradeDrop, threatLevel);
	// A crowd of standard NPCs has one skill bonus for every check, Table 2.7's, held here as its ranks (p103–104).
	const crowd = category === "standard" ? crowdRow(input.crowd) : null;
	const ranksOf = (key) => {
		if (crowd) return crowd.bonus;
		if (animal && !ANIMAL_SKILLS.includes(key)) return 0;
		return Math.max(stats.competence, skilledBy[key]?.bonus ?? 0);
	};
	// Its ranks in each skill, for formulas such as @ranks.sneak.
	const ranks = Object.fromEntries(Object.keys(SKILLS).map((key) => [key, ranksOf(key)]));
	const featGrants = sourceGrants(sources, { careerLevel: threatLevel, startingDice, ranks });
	const grants = totalGrants(disguised ? [] : [...(input.grants ?? []), ...featGrants], threatLevel, { scores: formScores });
	const originGrants = totalGrants(disguised ? [] : input.grants ?? [], threatLevel, { scores: formScores });
	const temporary = temporaryAttributes(conditions, input.injuries, input.attributeDamage);
	// Its feats' changes to attribute scores while their circumstances hold (a rage).
	// The sources' rules as far as they stand whatever the numbers, expanded once for both resolutions below.
	const expanded = expandSourceRules(sources);
	const raised = derivedModifiers(resolveSourceRules(expanded, { careerLevel: threatLevel, startingDice, ranks }), { statuses, marks: input.marks ?? [] });
	for (const key of ATTRIBUTES) temporary[key] += raised[key] ?? 0;
	const lastingLoss = permanentLoss(input.attributeDamage);
	const attributes = Object.fromEntries(ATTRIBUTES.map((key) => {
		const talent = grants.attributes[key] ?? 0;
		const value = Math.max(0, formScores[key] + talent + temporary[key] - lastingLoss[key]);
		return [key, { value, mod: attributeModifier(value), talent, conditions: temporary[key] }];
	}));
	const mod = (key) => attributes[key].mod;
	const size = sizeModifier(effects.size);
	// Its feats' rules, their formulas worked out with its numbers; and what they add to derived numbers.
	const rules = resolveSourceRules(expanded, {
		careerLevel: threatLevel,
		startingDice,
		ranks,
		markValue: input.markValues ?? {},
		mod: Object.fromEntries(ATTRIBUTES.map((key) => [key, mod(key)])),
		score: Object.fromEntries(ATTRIBUTES.map((key) => [key, attributes[key].value])),
		bab: stats.attack,
		bdb: stats.defense,
		base: { fortitude: stats.resilience, reflex: stats.resilience, will: stats.resilience },
		featCount: featCountByTree(input.featItems)
	});
	const derivedContext = { ...derivedContextOf(input, rules, { feats: input.featItems ?? [] }), statuses };
	const derivedBy = derivedModifiers(rules, derivedContext);
	// What its rules do to it whatever the roll (the "actor" effects, module/rules/feat-rules.js).
	const featEffects = ruleEffects(rules, "actor", derivedContext).effects;
	const fromRules = (key) => derivedBy[key] ?? 0;
	const insight = (target) => (grants.insight[target] ?? 0) + (grants.bonus[target] ?? 0) + fromRules(target);

	// Health (p454): a special NPC's table values, or a Damage save for everyone else.
	const woundShift = (attributes.con.value - NPC_ATTRIBUTE) + grants.wounds + fromRules("wounds");
	// A promoted NPC reads its v/wp at the grade its stat block gives the Damage save (p445).
	// An animal partner's vitality grade is a step higher than its stat block's (p203).
	const healthGrade = promoted && !partner ? grade("damageSave") : partner ? partnerVitalityGrade(grade("vitality")) : grade("vitality");
	const health = special ? gradeHealth(healthGrade, threatLevel) : { vitality: 0, wounds: 0 };
	const vitalityMax = special ? Math.max(0, health.vitality + grants.vitality + fromRules("vitality")) : 0;
	// A special character's wounds are scaled by Size (Table 5.13, p351; p349): the table's figure and the Con shift stand
	// for the Con a Medium character's wounds equal, and wounds an option adds come on top. A standard NPC's or animal's
	// Damage save is unaffected by Size (p349), so woundShift carries no Size term.
	const woundsMax = special
		? Math.max(1, sizedWounds(health.wounds + (attributes.con.value - NPC_ATTRIBUTE), effects.size) + grants.wounds + fromRules("wounds"))
		: 0;
	const damageSave = stats.damageSave + (special ? 0 : woundShift + Math.trunc(grants.vitality / 2));

	const saves = Object.fromEntries(Object.entries(saveParts({ base: { fortitude: stats.resilience, reflex: stats.resilience, will: stats.resilience }, mod, insight, conditions }))
		.map(([key, save]) => [key, save.insight && grantNames(grants, key) ? { ...save, insightName: grantNames(grants, key) } : save]));

	// Its Wealth grade stands for its Lifestyle, so the Lifestyle row's Appearance modifier is its own (p445, p218; M137).
	// Wealth "None" (grade 0) gives none; an alternate form has grade I.
	const wealthGrade = disguised ? MIN_GRADE : Math.trunc(Number(input.grades?.wealth) || 0) > 0 ? grade("wealth") : 0;
	const appearanceMod = wealthGrade > 0 ? lifestyleBenefits(wealthGrade).appearance ?? 0 : 0;

	// Skills as the sheet lists them (p452, p454).
	const skills = npcSkills({ skilledBy, animal, ranksOf, training, lentTraining, disguised, crowd, insight, grants, appearanceMod, mod, conditions });

	// Check bonuses from qualities; an animal adds its trained qualities to Morale (p447).
	const checkBonuses = { ...effects.checkBonuses };
	if (animal && effects.trained) checkBonuses.morale = (checkBonuses.morale ?? 0) + effects.trained;

	const resistanceMap = withRuleResistances(effects.resistances, derivedBy);
	// A Speed Push in force adds to it (p119).
	// Caltrops' Speed penalty to the end of the scene (p307) comes in as `hampered`, and a Cheap Shot's (p357) as a status.
	// Each broken or maimed leg costs 20 ft. (Table 5.5, p334).
	const speed = Math.max(0, effects.speed + grants.speed + fromRules("speed") + (input.exertion?.speed ?? 0) - (input.hampered ?? 0)
		- injurySpeed(input.injuries) + conditions.speed);
	// The reward counts every entry the NPC was built with, whatever form it's in.
	const xp = npcXp({
		category,
		group,
		grades: input.grades,
		qualities: allEntries,
		skilled: input.skilled,
		attributes: scores,
		feats: input.feats,
		specialty: input.specialty,
		talent: input.talent,
		equipment: input.equipment,
		adjustment: input.xpAdjustment,
		printGap: input.xpPrintGap,
		reputationCosts: input.reputationCosts,
		promoted
	});
	const wis = attributes.wis.value;

	return {
		special,
		promoted,
		// An agent's animal partner (p203); the stored `partner` is the holder's id.
		isPartner: partner,
		disguised,
		animal,
		// The Threat Level the NPC meets, and the one its statistics are read at.
		threatLevels: { met: input.threatLevel ?? 1, used: threatLevel },
		// An NPC's Career Level is the Threat Level (p454).
		careerLevel: threatLevel,
		// Table 2.7's row for a crowd, null for anyone else (p104).
		crowdRow: crowd,
		stats,
		attributes,
		size: effects.size,
		defense: defenseParts({
			classBonus: stats.defense, dexMod: mod("dex"), origin: grants.defense + fromRules("defense"), conditions, size, dodge: fromRules("dodge"),
			// Uncanny Dodge keeps the Dex bonus while only flat-footed (p86).
			keepDex: Boolean(featEffects.keepDex) && vulnerableOnlyFlatFooted(statuses),
			// An NPC's skill bonus counts as its ranks (p452).
			loseDex: losesDexForRanks(conditions, (skill) => skills[skill]?.ranks ?? 0)
		}),
		attackBonus: { melee: stats.attack + mod("str") + size, ranged: stats.attack + mod("dex") + size },
		// The damage reduction quality is the NPC's own toughness, not armor (p449); NPCs wear no armor items.
		combat: combatProfile({
			baseAttack: stats.attack, sizeModifier: size, naturalDr: effects.dr, resistances: resistanceMap,
			dr: { melee: fromRules("drMelee"), ranged: fromRules("drRanged") }
		}),
		initiative: ((parts) => (parts.insight && grantNames(grants, "initiative") ? { ...parts, insightName: grantNames(grants, "initiative") } : parts))(
			initiativeParts({ base: stats.initiative, dexMod: mod("dex"), insight: insight("initiative"), conditions })),
		saves,
		// Conditions that hurt saves hurt the Damage save too.
		damageSaveTotal: damageSave + conditions.save,
		knowledge: threatLevel + mod("int") + insight("knowledge"),
		knowledgeInsight: insight("knowledge"),
		knowledgeInsightName: grantNames(grants, "knowledge"),
		vitality: { max: vitalityMax, value: vitalityMax - (input.vitality?.damage ?? 0) },
		wounds: { max: woundsMax, value: woundsMax - (input.wounds?.damage ?? 0), dead: deathThreshold(effects.size) },
		skills,
		checkBonuses,
		dr: effects.dr,
		resistanceMap,
		susceptible: effects.susceptible,
		tough: special ? 0 : effects.tough,
		treacherous: !special && effects.treacherous,
		prodigy: category === "standard" && effects.prodigy,
		construct: effects.construct,
		allThumbs: keys.has("allThumbs"),
		villain: effects.villain,
		// The GC's die for the NPC: by villain rank, a step up per story-critical (p453–454).
		gcDie: gcDie(effects.villain, effects.storyCritical),
		criticalDefense: VILLAIN_DEFENSES[effects.villain],
		fearDc: effects.fearDc,
		unnerving: effects.unnerving,
		foil: effects.foil,
		terrains: effects.terrains,
		traits: effects.traits,
		// An animal's 'trained' qualities, which help its Morale checks (p447).
		trained: animal ? effects.trained : 0,
		// A construct never makes Resolve/Morale checks (p449).
		noMorale: effects.construct,
		// A standing construct's Damage saves are an item's, and it breaks and is destroyed as one (p449, p226).
		constructCondition: effects.construct && !special ? itemCondition(input.failedSaves ?? 0, effects.size) : null,
		// Improved senses' ranges, in feet, and how long a diver holds its breath, in minutes (p449–450).
		senses: {
			hearing: keys.has("improvedHearing") ? wis * SENSE_RANGE.hearing : 0,
			// Everyone's scent range, Wis × 1 ft.; improved scent's, or a feat's, makes smell serve as eyes and ears (p352; M100).
			...scentSenses(scentRange({
				wis, perWis: Math.max(keys.has("improvedScent") ? SENSE_RANGE.scent : 0, featEffects.scentPerWis ?? 0), extra: featEffects.senseFeet
			})),
			vision: keys.has("improvedVision") ? wis * SENSE_RANGE.vision : 0,
			breath: keys.has("diving") ? attributes.con.value * DIVING_MINUTES : 0
		},
		trainingDc: animal ? (effects.trained ? Math.max(TRAINING_DC.min, TRAINING_DC.wild - attributes.wis.value) : TRAINING_DC.wild) : null,
		speed: conditions.speedHalf ? Math.floor(speed / 2) : speed,
		// Its flight quality's, or a Flight Mechanism's switched on (p449, p281).
		flightSpeed: Math.max(effects.flightSpeed, featEffects.gadgetFlight ? GADGET_FLIGHT.speed : 0),
		// What it tunnels through, burrowing (p448).
		burrow: keys.has("burrow") ? burrowing(attributes.str.value) : null,
		// Extended training's weapon proficiencies, which count for a non-combatant (p449–450).
		extraProficiencies: training.proficiencies,
		// The weapon proficiencies its attacks and weapon qualities go by (module/rules/weapons.js attackBasics).
		proficiencies,
		// The items augmented fits it with: readied as a free action and never disarmed (p448).
		augmented: augmentedNames(entries),
		// What its alternate identity adds to the DCs of checks to see through it, while it's in it (p448).
		seeThroughDc: disguised ? ALTERNATE_IDENTITY.dc : 0,
		// Iron Will counts Wis and Con 3 higher for the thresholds, as an agent's (p176).
		...buildUpTracks({
			stress: input.stress, subdual: input.subdual,
			wis: attributes.wis.value + fromRules("stressThreshold"), con: attributes.con.value + fromRules("subdualThreshold")
		}),
		// Spider Basics takes climbing's +2 off what attackers gain (p198).
		conditionEffects: withGadgetFlight(withClimbingFeats(conditions, featEffects), featEffects),
		// Sneak attack dice from feats, which the attack dialog starts from (p341).
		sneakAttack: derivedBy.sneakAttack ?? 0,
		origin: { feats: originGrants.feats, notes: originGrants.notes },
		// Its feats' rules, for the rolls (module/actions/feat-rules.js).
		rules,
		featEffects,
		// The weapon proficiencies it has the forte in, from its feats (Weapon Focus, p178), which attacks read.
		proficiencyFortes: new Set(featEffects.proficiencyFortes ?? []),
		xp,
		warnings: [
			...npcWarnings({ ...input, category, group, scores, keys: new Set(allEntries.map((entry) => entry.key)) }),
			// A drain shows until it's recovered (p343).
			...(drainedBy || gradeDrop ? [{ key: special ? "drainedLevels" : "drainedGrades", data: { levels: drainedBy || gradeDrop, level: threatLevel } }] : [])
		]
	};
}

/**
 * An NPC's class ability qualities that only classes left out of the campaign have (p67).
 * @param {{classes?: string[]}|null|undefined} bans What the GC left out (module/rules/campaign-bans.js).
 * @param {{choice: string, definition: {classes?: string[]}|null}[]} [abilities] The qualities, with their written data.
 * @returns {string[]} The abilities' names as the qualities give them.
 */
export function bannedClassAbilities(bans, abilities = []) {
	if (!bans?.classes?.length) return [];
	return [...new Set(abilities.filter(({ definition }) => definition?.classes?.length && definition.classes.every((name) => classBanned(bans, name)))
		.map(({ choice }) => choice))];
}

/**
 * Problems with an NPC's build, as localization keys under
 * spycraft.npc.warnings with data.
 * @param {NpcInput & {scores: Record<string, number>, keys: Set<string>}} input
 * @returns {{key: string, data?: object}[]}
 */
export function npcWarnings(input) {
	const { category, scores, keys } = input;
	const warnings = qualityWarnings(input.qualities ?? [], { category, group: input.group });
	for (const key of ATTRIBUTES) {
		const score = scores[key];
		if (score < ATTRIBUTE_RANGE.min || score > ATTRIBUTE_RANGE.max) warnings.push({ key: "attributeRange", data: { attribute: key } });
	}
	if (category === "animal") {
		if (scores.int > ANIMAL_INT_MAX) warnings.push({ key: "animalInt", data: { max: ANIMAL_INT_MAX } });
		for (const entry of input.skilled ?? []) {
			if (!ANIMAL_SKILLS.includes(entry.skill)) warnings.push({ key: "animalSkill", data: { skill: entry.skill } });
		}
		if (input.specialty || input.talent) warnings.push({ key: "animalOrigin" });
		const gear = EQUIPMENT_KINDS.some((kind) => (input.equipment?.[kind] ?? []).some((count) => count > 0));
		if (gear) warnings.push({ key: "animalGear" });
	}
	const skilledLimit = SKILLED_LIMIT[category];
	if ((input.skilled ?? []).length > skilledLimit) warnings.push({ key: "tooManySkills", data: { max: skilledLimit } });
	const feats = featLimit(keys);
	if ((input.feats ?? 0) > feats) warnings.push({ key: "tooManyFeats", data: { max: feats } });
	if (input.commander && !keys.has("commander")) warnings.push({ key: "commanderQuality" });
	// A class the GC left out for the agents is left out for NPCs too, unless the setting or the story gives a reason
	// (p67): a class ability quality whose classes are all left out is named, and still works.
	const banned = bannedClassAbilities(input.bans, input.classAbilities);
	if (banned.length) warnings.push({ key: "classAbilityBanned", data: { names: banned.join(", ") } });
	return warnings;
}
