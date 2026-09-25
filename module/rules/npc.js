/**
 * An NPC's numbers (p443–454): each statistic is a grade I–X read off Table
 * 7.11 at the Threat Level, shifted by the NPC's Tier; qualities, origins and
 * attributes change them from there; and the grades, qualities and gear add
 * up to the NPC's XP reward. Pure functions with no Foundry dependency. Page
 * numbers are PDF page indexes (printed page + 2).
 */

import { ATTRIBUTES, SKILLS } from "../config.js";
import { gcDie } from "./action-dice.js";
import { combatProfile, defenseParts, initiativeParts, saveParts, skillBonuses, temporaryAttributes } from "./character.js";
import { checkRanges, focusRanks, formatRanges } from "./checks.js";
import { sizeModifier } from "./combat.js";
import { conditionModifiers } from "./conditions.js";
import { attributeModifier, resultCap } from "./core-tables.js";
import { buildUpTracks, deathThreshold } from "./damage.js";
import { totalGrants } from "./grants.js";
import {
	CONSTRUCT_IMMUNITIES,
	NPC_QUALITIES,
	SKILLED_LIMIT,
	VILLAIN_DEFENSES,
	featLimit,
	qualityEffects,
	qualityWarnings,
	qualityXp
} from "./npc-qualities.js";
import { MAX_GRADE, MIN_GRADE, gradeBonus, gradeHealth, npcThreatLevel, skillGradeBonus } from "./npc-tables.js";
import { ORIGIN_RESULT_CAP_LIMIT } from "./skills.js";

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

/** The checks an animal may make (p447). */
export const ANIMAL_CHECKS = Object.freeze([
	"ambush", "awareness", "balance", "climb", "coercion", "escape", "falling", "foraging", "forcedMarch", "jump", "hide",
	"maneuverFoot", "morale", "powerLifting", "resistImpress", "resistIntimidate", "resistManipulate", "perception", "smash",
	"speedPush", "stashItemScenery", "stealth", "swim", "tumble", "tracking"
]);

/** An animal's Training DC: 30 if wild, else 30 − Wis, at least 15 (p447). */
export const TRAINING_DC = Object.freeze({ wild: 30, min: 15 });

/**
 * @param {"standard"|"special"|"animal"} category
 * @returns {Record<string, number>} Each attribute's score before any quality (p447, p454).
 */
export function defaultAttributes(category) {
	return Object.fromEntries(ATTRIBUTES.map((key) => [key, category === "animal" && key === "int" ? ANIMAL_INT : NPC_ATTRIBUTE]));
}

/* -------------------------------------------- */
/*  Equipment (p445–447)                        */
/* -------------------------------------------- */

/** The kinds of gear a stat block lists. */
export const EQUIPMENT_KINDS = Object.freeze(["weapon", "gear", "vehicle"]);

/** XP per item beyond the starting ones, per Caliber raised, and back per starting item removed (p447). */
export const EQUIPMENT_XP = Object.freeze({ extra: 1, raise: 1, removed: -2 });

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
 * +1 per 2 extra ammunition stockpiles.
 * @param {EquipmentInput} equipment
 * @param {"standard"|"special"|"animal"} category
 * @param {boolean} [group=false]
 * @returns {{kinds: Record<string, {count: number, start: number, xp: number}>, ammo: number, total: number}}
 */
export function equipmentXp(equipment, category, group = false) {
	const start = startingEquipment(category, group);
	const kinds = {};
	let total = 0;
	for (const kind of EQUIPMENT_KINDS) {
		const counts = (equipment?.[kind] ?? []).map((count) => Math.max(0, Math.trunc(Number(count) || 0)));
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
/*  XP (p452)                                   */
/* -------------------------------------------- */

/** A special NPC's reward counts 4 times toward the mission (p452). */
export const SPECIAL_XP_MULTIPLIER = 4;

/** The GC may nudge any NPC's reward by up to 10 either way (p457). */
export const XP_ADJUSTMENT_LIMIT = 10;

/**
 * The grades that count toward the base reward: every graded statistic the
 * NPC has, Wealth included (p452). An animal has no Competence (p447).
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
 */

/**
 * An NPC's XP reward (p448, p452): the sum of its grades, then gear and
 * qualities. Qualities can't take it below half the grades' sum (rounded
 * up), and no reward is negative. A special NPC's reward counts ×4 toward
 * the mission; each NPC type counts once however many turn up.
 * @param {XpInput} input
 */
export function npcXp(input) {
	const { category } = input;
	const base = countedGrades(category).reduce((sum, key) => sum + Math.max(0, Math.trunc(input.grades?.[key] ?? 0)), 0);
	const gear = equipmentXp(input.equipment, category, input.group);
	const defaults = defaultAttributes(category);
	const attributes = ATTRIBUTES.reduce((sum, key) => sum + ((input.attributes?.[key] ?? defaults[key]) - defaults[key]), 0);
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
	const total = Math.max(0, reward + adjustment);
	return {
		base,
		gear,
		parts,
		qualities,
		floored,
		adjustment,
		total,
		mission: category === "special" ? total * SPECIAL_XP_MULTIPLIER : total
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
 * @property {number} [feats=0]
 * @property {boolean} [specialty=false]
 * @property {boolean} [talent=false]
 * @property {number} [xpAdjustment=0]
 * @property {{damage: number}} [vitality]
 * @property {{damage: number}} [wounds]
 * @property {string[]} [conditions]
 * @property {number} [stress=0]
 * @property {number} [subdual=0]
 * @property {{key: string, attribute?: string}[]} [injuries] Critical injuries still healing (Table 5.5, p334).
 */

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
 * @param {NpcInput} input
 */
export function deriveNpc(input) {
	const category = NPC_CATEGORIES.includes(input.category) ? input.category : "standard";
	const special = category === "special";
	// A special NPC is one person; standard NPCs and animals may come as a group (p445).
	const group = !special && Boolean(input.group);
	const animal = category === "animal";
	const entries = input.qualities ?? [];
	const keys = new Set(entries.map((entry) => entry.key));
	const threatLevel = npcThreatLevel(input.threatLevel ?? 1, {
		tier: input.tier, commander: Boolean(input.commander) && keys.has("commander")
	});
	const grade = (key) => Math.min(MAX_GRADE, Math.max(MIN_GRADE, Math.trunc(input.grades?.[key] ?? MIN_GRADE)));
	const stats = Object.fromEntries(NPC_STATS.map((key) => [key, gradeBonus(key, grade(key), threatLevel)]));
	// An animal never has a Competence bonus (p447).
	if (animal) stats.competence = 0;
	const effects = qualityEffects(entries, { threatLevel });

	// Conditions, less those a construct never gains (p449).
	const statuses = (input.conditions ?? []).filter((key) => !effects.construct || !CONSTRUCT_IMMUNITIES.includes(key));
	const conditions = conditionModifiers(statuses);

	// Attributes: the GC's scores, then the Talent's adjustments (p453), then conditions and critical injuries.
	const defaults = defaultAttributes(category);
	const scores = Object.fromEntries(ATTRIBUTES.map((key) => [key, input.attributes?.[key] ?? defaults[key]]));
	const grants = totalGrants(input.grants ?? [], threatLevel, { scores });
	const temporary = temporaryAttributes(conditions, input.injuries);
	const attributes = Object.fromEntries(ATTRIBUTES.map((key) => {
		const talent = grants.attributes[key] ?? 0;
		const value = Math.max(0, scores[key] + talent + temporary[key]);
		return [key, { value, mod: attributeModifier(value), talent, conditions: temporary[key] }];
	}));
	const mod = (key) => attributes[key].mod;
	const insight = (target) => (grants.insight[target] ?? 0) + (grants.bonus[target] ?? 0);
	const size = sizeModifier(effects.size);

	// Health (p454): a special NPC's table values, or a Damage save for everyone else.
	const woundShift = (attributes.con.value - NPC_ATTRIBUTE) + grants.wounds;
	const health = special ? gradeHealth(grade("vitality"), threatLevel) : { vitality: 0, wounds: 0 };
	const vitalityMax = special ? Math.max(0, health.vitality + grants.vitality) : 0;
	const woundsMax = special ? Math.max(1, health.wounds + woundShift) : 0;
	const damageSave = stats.damageSave + (special ? 0 : woundShift + Math.trunc(grants.vitality / 2));

	const saves = saveParts({ base: { fortitude: stats.resilience, reflex: stats.resilience, will: stats.resilience }, mod, insight, conditions });

	// Skills (p452, p454): the better of Competence and the skilled quality, which also counts as ranks.
	const skilledBy = {};
	for (const entry of input.skilled ?? []) {
		if (!SKILLS[entry.skill]) continue;
		const bonus = skillGradeBonus(entry.grade, threatLevel);
		const current = skilledBy[entry.skill];
		skilledBy[entry.skill] = {
			bonus: Math.max(current?.bonus ?? 0, bonus),
			focuses: [...(current?.focuses ?? []), ...(entry.focus ? [entry.focus] : [])]
		};
	}
	const skills = Object.fromEntries(Object.entries(SKILLS).map(([key, config]) => {
		const skilled = skilledBy[key];
		const available = !animal || ANIMAL_SKILLS.includes(key);
		const ranks = available ? Math.max(stats.competence, skilled?.bonus ?? 0) : 0;
		const focuses = new Set(skilled?.focuses ?? []);
		const focus = config.focus ? focusRanks(ranks, focuses.size > 0) : { ranks, untrained: ranks === 0 };
		const skillInsight = insight(key);
		const threatIncrease = grants.threat[key] ?? 0;
		const ranges = formatRanges(checkRanges({ threatIncrease, untrained: focus.untrained }));
		const baseCap = resultCap(ranks);
		const capIncrease = grants.resultCap[key] ?? 0;
		const flat = focus.ranks + skillInsight;
		return [key, {
			ranks,
			misc: 0,
			focuses,
			fortes: new Set(),
			available,
			// Skills the skilled quality names are the NPC's class skills (p454).
			classSkill: Boolean(skilled),
			skilled: skilled?.bonus ?? null,
			insight: skillInsight,
			appearance: 0,
			threatIncrease,
			bonuses: skillBonuses({ attributes: config.attributes, flat, mod, conditions }),
			resultCap: capIncrease > 0 ? Math.max(baseCap, Math.min(ORIGIN_RESULT_CAP_LIMIT, baseCap + capIncrease)) : baseCap,
			threatRange: ranges.threat,
			untrained: focus.untrained,
			errorRange: ranges.error
		}];
	}));

	// Check bonuses from qualities; an animal adds its trained qualities to Morale (p447).
	const checkBonuses = { ...effects.checkBonuses };
	if (animal && effects.trained) checkBonuses.morale = (checkBonuses.morale ?? 0) + effects.trained;

	const resistanceMap = { ...effects.resistances };
	const speed = Math.max(0, effects.speed + grants.speed);
	const xp = npcXp({
		category,
		group,
		grades: input.grades,
		qualities: entries,
		skilled: input.skilled,
		attributes: scores,
		feats: input.feats,
		specialty: input.specialty,
		talent: input.talent,
		equipment: input.equipment,
		adjustment: input.xpAdjustment
	});

	return {
		special,
		animal,
		// The Threat Level the NPC meets, and the one its statistics are read at.
		threatLevels: { met: input.threatLevel ?? 1, used: threatLevel },
		// An NPC's Career Level is the Threat Level (p454).
		careerLevel: threatLevel,
		stats,
		attributes,
		size: effects.size,
		defense: defenseParts({ classBonus: stats.defense, dexMod: mod("dex"), origin: grants.defense, conditions, size }),
		attackBonus: { melee: stats.attack + mod("str") + size, ranged: stats.attack + mod("dex") + size },
		// The damage reduction quality is the NPC's own toughness, not armor (p449); NPCs wear no armor items.
		combat: combatProfile({ baseAttack: stats.attack, sizeModifier: size, naturalDr: effects.dr, resistances: resistanceMap }),
		initiative: initiativeParts({ base: stats.initiative, dexMod: mod("dex"), insight: insight("initiative"), conditions }),
		saves,
		// Conditions that hurt saves hurt the Damage save too.
		damageSaveTotal: damageSave + conditions.save,
		knowledge: threatLevel + mod("int") + insight("knowledge"),
		knowledgeInsight: insight("knowledge"),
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
		trainingDc: animal ? (effects.trained ? Math.max(TRAINING_DC.min, TRAINING_DC.wild - attributes.wis.value) : TRAINING_DC.wild) : null,
		speed: conditions.speedHalf ? Math.floor(speed / 2) : speed,
		flightSpeed: effects.flightSpeed,
		...buildUpTracks({ stress: input.stress, subdual: input.subdual, wis: attributes.wis.value, con: attributes.con.value }),
		conditionEffects: conditions,
		origin: { feats: grants.feats, notes: grants.notes },
		xp,
		warnings: npcWarnings({ ...input, category, group, scores, keys })
	};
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
	return warnings;
}
