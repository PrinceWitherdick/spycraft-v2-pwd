/**
 * M95: patch-ups and pathogens. Pure functions with no Foundry globals. Page
 * numbers are PDF page indexes (printed page + 2).
 * - Bandage (p174): the healer's career level counts with the patient's for First Aid's vitality only with a first aid
 *   kit, and Medicine's error range in combat rises by only half as much.
 * - A contagion's maker (p154, p157): each Genetics or Pharmacology Challenge that errs while culturing or inventing a
 *   disease or poison exposes the maker to its lowest secondary effect, with no save. Disease Basics and Poison Basics
 *   (p210–211) keep the maker safe from their kind.
 * - Disease Basics' sample (p210, Table 3.2): a disease sample Possession, from the diseases the career level allows.
 */

import { CONTAGION_CONDITIONS } from "./inventions.js";
import { COMBAT_ERROR } from "./medicine.js";

/* -------------------------------------------- */
/*  Bandage (p174)                               */
/* -------------------------------------------- */

/**
 * What a Medicine check's error range rises by (p143–145): in combat for First Aid and Stabilize, and Surgery with
 * combat breaking out in sight. Bandage halves it: +1 for First Aid and Stabilize, +3 for Surgery (p174).
 * @param {"firstAid"|"stabilize"|"surgery"} kind
 * @param {object} input
 * @param {boolean} input.inCombat
 * @param {boolean} [input.halved=false] The healer's `medicineCombatHalf`.
 * @returns {number}
 */
export function medicineCombatError(kind, { inCombat, halved = false }) {
	if (!inCombat) return 0;
	const base = COMBAT_ERROR[kind] ?? 0;
	return halved ? Math.floor(base / 2) : base;
}

/** The kit Bandage's healing needs (p174), as Table 2.9's gear names it. */
const FIRST_AID_KIT = "First Aid Kit";

/**
 * Whether a healer has a first aid kit (p174). An NPC's gear picks aren't items, so it's taken to have one (p445).
 * @param {Record<string, number>|null|undefined} kits The best grade of each kit owned (deriveLoadout's).
 * @param {object} [options]
 * @param {boolean} [options.npc=false]
 * @returns {boolean}
 */
export function hasFirstAidKit(kits, { npc = false } = {}) {
	if (npc) return true;
	return Object.keys(kits ?? {}).some((name) => name.toLowerCase() === FIRST_AID_KIT.toLowerCase());
}

/**
 * The career level First Aid's vitality is worked out from (p144): the patient's, with Bandage's healer's added while
 * the healer has a first aid kit (p174).
 * @param {object} input
 * @param {number} [input.patient=1] The patient's career level.
 * @param {number} [input.healer=0] The healer's.
 * @param {boolean} [input.bandage=false] The healer's `firstAidLevel`.
 * @param {boolean} [input.kit=false] hasFirstAidKit, as the check was rolled.
 * @returns {number}
 */
export function firstAidCareerLevel({ patient = 1, healer = 0, bandage = false, kit = false }) {
	return (Number(patient) || 1) + (bandage && kit ? Math.max(0, Number(healer) || 0) : 0);
}

/* -------------------------------------------- */
/*  A contagion's maker (p154, p157)             */
/* -------------------------------------------- */

/**
 * A dice formula's average ("1d8" is 4.5, "2" is 2), for ranking a contagion's effects.
 * @param {string} formula
 * @returns {number}
 */
export function averageOf(formula) {
	let total = 0;
	for (const term of String(formula ?? "").replace(/\s+/g, "").split("+").filter(Boolean)) {
		const dice = term.match(/^(\d*)d(\d+)$/i);
		if (dice) total += (Number(dice[1]) || 1) * (Number(dice[2]) + 1) / 2;
		else total += Number(term) || 0;
	}
	return total;
}

/**
 * A contagion phase's lowest effect (p154, p157): of its attribute damage and lethal damage, the one with the lowest
 * average, the first listed on a tie. A phase that deals no damage brings its lowest-grade condition (Table 2.41's
 * grades) in place of one.
 * @param {import("./contagions.js").ContagionEffect|null|undefined} effect
 * @returns {import("./contagions.js").ContagionEffect|null} Holding just that one, or null for a phase with none.
 */
export function lowestEffect(effect) {
	if (!effect) return null;
	const damage = [
		...(effect.attributes ?? []).map((loss) => ({ value: averageOf(loss.amount), effect: { attributes: [loss], condition: null, conditions: [], lethal: null } })),
		// An invented contagion's lethal effects are joined into one formula (module/rules/inventions.js inventedContagion).
		...String(effect.lethal ?? "").split(" + ").filter(Boolean)
			.map((part) => ({ value: averageOf(part), effect: { attributes: [], condition: null, conditions: [], lethal: part } }))
	];
	if (damage.length) return damage.reduce((low, entry) => (entry.value < low.value ? entry : low)).effect;
	const conditions = [effect.condition, ...(effect.conditions ?? [])].filter(Boolean);
	if (!conditions.length) return null;
	const grade = (condition) => CONTAGION_CONDITIONS[condition.id]?.grade ?? Infinity;
	const low = conditions.reduce((best, condition) => (grade(condition) < grade(best) ? condition : best));
	return { attributes: [], condition: low, conditions: [], lethal: null };
}

/**
 * Whether a Challenge's error exposes the maker of a contagion (p154, p157): culturing, brewing or inventing a disease
 * or a poison, unless Disease Basics or Poison Basics keeps them safe from that kind (p210–211). A vaccine's error
 * exposes its maker to the disease it's against (p157), which the feats don't cover: they guard making a disease or
 * preparing one for use. Asked only of errors.
 * @param {object} input
 * @param {string} [input.type] The invention's type: "contagion" or "known" make one, and "vaccine" fights one;
 *   "structure" doesn't.
 * @param {"disease"|"poison"|string} [input.kind]
 * @param {string[]} [input.safe=[]] The maker's `labSafe` kinds.
 * @returns {"exposed"|"safe"|null} Null when the error exposes nobody.
 */
export function makerExposure({ type, kind, safe = [] }) {
	if (type === "vaccine") return "exposed";
	if (!["contagion", "known"].includes(type) || !["disease", "poison"].includes(kind)) return null;
	return (safe ?? []).includes(kind) ? "safe" : "exposed";
}

/* -------------------------------------------- */
/*  Disease Basics' sample (p210)                */
/* -------------------------------------------- */

/** Table 3.2 (p210): the career level each disease sample is open from, by Table 4.70's `disease` key. */
export const DISEASE_SAMPLES = Object.freeze([
	{ level: 1, keys: Object.freeze(["chickenpox", "cold", "eColi", "minorInfection"]) },
	{ level: 4, keys: Object.freeze(["influenza"]) },
	{ level: 7, keys: Object.freeze(["pneumonia"]) },
	{ level: 10, keys: Object.freeze(["dengueFever", "moderateInfection"]) },
	{ level: 13, keys: Object.freeze(["measles"]) },
	{ level: 16, keys: Object.freeze(["hantavirus", "typhusFever"]) },
	{ level: 19, keys: Object.freeze(["marburg"]) }
]);

/**
 * The disease samples a career level may choose from (Table 3.2, p210): each row's from its level on.
 * @param {number} careerLevel
 * @returns {string[]} Contagion ids, `disease.<key>`.
 */
export function diseaseSampleOptions(careerLevel) {
	const level = Number(careerLevel) || 0;
	return DISEASE_SAMPLES.filter((row) => level >= row.level).flatMap((row) => row.keys.map((key) => `disease.${key}`));
}

/** The name a disease sample Possession goes by, which module/rules/covert-gear.js covertKind reads it from. */
export const SAMPLE_PREFIX = "Disease sample";
