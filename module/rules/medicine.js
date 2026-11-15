/**
 * What Medicine and R&R checks do (p143–145, p151): First Aid's healing once
 * a scene, Stabilize for the dying and the poisoned, Surgery on attribute
 * damage and critical injuries, Treatment's healing rate and its fight with
 * disease, and Therapy and R&R against stress, with Table 2.34. Pure functions
 * with no Foundry dependency: they say what to roll and change, and the
 * caller rolls the dice. Page numbers are PDF page indexes (printed page + 2).
 */

import { succeeded } from "./check-card.js";
import { TIME_UNITS } from "./time.js";
import { thresholdsExceeded } from "./damage.js";
import { withModifier } from "./grapple.js";

/**
 * Stress a successful check moves, by its tier, as Therapy recovers it and Harassment deals it (p140, p145): 1d6 + a
 * modifier (at least 1), or 2d6 + twice it (at least 3) on a critical success.
 * @param {string} tier
 * @param {number} mod
 * @returns {{formula: string, least: number}|null} Null when the check failed.
 */
export function tierStress(tier, mod) {
	const value = Math.trunc(mod) || 0;
	if (tier === "criticalSuccess") return { formula: withModifier("2d6", value * 2), least: 3 };
	if (succeeded(tier)) return { formula: withModifier("1d6", value), least: 1 };
	return null;
}

/**
 * The error range First Aid and Stabilize gain in combat, and Surgery when
 * combat breaks out in sight (p143–145).
 */
export const COMBAT_ERROR = Object.freeze({ firstAid: 2, stabilize: 2, surgery: 6 });

/* -------------------------------------------- */
/*  First Aid (p143–144)                         */
/* -------------------------------------------- */

/** A special patient's First Aid DC: 15 + half the vitality lost, at most 30, and 10 more once wounds are lost. */
export const FIRST_AID = Object.freeze({ base: 15, max: 30, wounds: 10 });

/**
 * First Aid's DC for a patient (p143–144): a standard character's is 15 + the
 * damage it has accumulated; a special character's 15 + half the vitality
 * lost (rounded up, at most 30), 10 more if any wounds are lost.
 * @param {object} patient
 * @param {boolean} patient.standard
 * @param {number} [patient.damage=0]       A standard character's accumulated damage.
 * @param {number} [patient.vitalityLost=0]
 * @param {number} [patient.woundsLost=0]
 * @returns {number}
 */
export function firstAidDc({ standard, damage = 0, vitalityLost = 0, woundsLost = 0 }) {
	if (standard) return FIRST_AID.base + Math.max(0, damage);
	const dc = Math.min(FIRST_AID.max, FIRST_AID.base + Math.ceil(Math.max(0, vitalityLost) / 2));
	return dc + (woundsLost > 0 ? FIRST_AID.wounds : 0);
}

/**
 * @typedef {object} TreatmentEffect
 * @property {Record<string, string|number>} [heal]  Points regained by track (vitality, wounds, subdual, stress), as
 *   numbers or dice formulas.
 * @property {Record<string, string|number>} [harm]  Damage dealt by type (lethal, subdual, stress).
 * @property {number|"half"|"all"} [sceneDamage]      A standard character's accumulated damage lost: a number, half or all.
 * @property {string|number} [sceneHarm]             Accumulated damage a standard character gains.
 * @property {string[]} [notes]                       Keys under spycraft.medicine.notes for what the card can't apply.
 */

/**
 * What First Aid does (p144). A special patient regains 1d4+1 subdual, 1d4+1
 * wounds and their Career Level in vitality, or on a critical success 2d4
 * wounds and twice their Career Level in vitality; an error costs 1 lethal and
 * 1d6 subdual, a critical failure 1d4 lethal and 1d6 subdual. A standard
 * patient loses half its accumulated damage, or all of it on a critical
 * success, and gains 1d8 on an error or 1d8+2 on a critical failure.
 * @param {string} tier resultTier's.
 * @param {{standard: boolean, careerLevel?: number}} patient
 * @returns {TreatmentEffect}
 */
export function firstAidEffect(tier, { standard, careerLevel = 1 }) {
	const level = Math.max(1, careerLevel);
	if (standard) {
		if (tier === "criticalSuccess") return { sceneDamage: "all" };
		if (succeeded(tier)) return { sceneDamage: "half" };
		if (tier === "error") return { sceneHarm: "1d8" };
		if (tier === "criticalFailure") return { sceneHarm: "1d8 + 2" };
		return {};
	}
	// A critical success names bigger wounds and vitality; the success's subdual still comes back with them.
	if (tier === "criticalSuccess") return { heal: { subdual: "1d4 + 1", wounds: "2d4", vitality: level * 2 } };
	if (succeeded(tier)) return { heal: { subdual: "1d4 + 1", wounds: "1d4 + 1", vitality: level } };
	if (tier === "error") return { harm: { lethal: 1, subdual: "1d6" } };
	if (tier === "criticalFailure") return { harm: { lethal: "1d4", subdual: "1d6" } };
	return {};
}

/* -------------------------------------------- */
/*  Stabilize (p144)                             */
/* -------------------------------------------- */

/** Stabilizing a dying special character is DC 15; treating poison is 5 + its save DC (p144). */
export const STABILIZE_DC = 15;
export const POISON_DC_BONUS = 5;

/** How many times Stabilize may stave off a poison, and Treatment a disease (p144–145). */
export const STAVE_LIMIT = Object.freeze({ poison: 10, disease: 5 });

/**
 * What stabilizing a dying character does (p144): success stabilizes them at
 * 0 wounds, unconscious; a threat at 1 wound and a critical success at
 * 1d4+1, both conscious. An error costs another wound; a critical failure
 * sends them into shock and kills them.
 * @param {string} tier
 * @returns {{wounds?: string|number, conscious?: boolean, lose?: number, dies?: boolean}}
 */
export function stabilizeEffect(tier) {
	switch (tier) {
		case "criticalSuccess": return { wounds: "1d4 + 1", conscious: true };
		case "threat": return { wounds: 1, conscious: true };
		case "success": return { wounds: 0, conscious: false };
		case "error": return { lose: 1 };
		case "criticalFailure": return { dies: true };
		default: return {};
	}
}

/**
 * What Stabilize does to a poison, or Treatment to a disease (p144–145). A
 * success holds the onset for one increment (a round for poison, one of the
 * disease's own units) and lowers the save DC by 1; a threat holds it for as
 * many increments (rounds or days) as the result beat the DC by; a critical
 * success cures it. An error runs the onset out; a critical failure exposes
 * the healer and allows no more checks against it.
 * @param {string} tier
 * @param {object} input
 * @param {number} input.result
 * @param {number} input.dc
 * @param {"poison"|"disease"} input.kind
 * @param {string} input.unit  The contagion's onset unit, which a disease's success holds it for.
 * @returns {{hold?: {count: number, unit: string}, dcShift?: number, cured?: boolean, runOut?: boolean, exposed?: boolean,
 *   barred?: boolean, staved?: boolean}}
 */
export function contagionEffect(tier, { result, dc, kind, unit }) {
	switch (tier) {
		case "criticalSuccess": return { cured: true };
		case "threat": return { hold: { count: Math.max(1, result - dc), unit: kind === "poison" ? "round" : "day" }, staved: true };
		case "success": return { hold: { count: 1, unit: kind === "poison" ? "round" : unit }, dcShift: -1, staved: true };
		case "error": return { runOut: true };
		case "criticalFailure": return { exposed: true, barred: true };
		default: return {};
	}
}

/* -------------------------------------------- */
/*  Surgery (p144–145)                           */
/* -------------------------------------------- */

/** Surgery on an attribute is DC 10 + 5 per point of damage to it (p144). */
export const SURGERY_ATTRIBUTE = Object.freeze({ base: 10, per: 5 });

/**
 * Surgery's DC against attribute damage (p144): 10 + 5 per point the
 * attribute has lost, temporary and permanent.
 * @param {{temporary: number, permanent: number}} damage
 * @returns {number}
 */
export const surgeryAttributeDc = (damage) => SURGERY_ATTRIBUTE.base + SURGERY_ATTRIBUTE.per * (Math.max(0, damage?.temporary ?? 0) + Math.max(0, damage?.permanent ?? 0));

/**
 * What Surgery does (p144–145). On an attribute: success heals 1d4 temporary
 * points or 1 permanent one, a critical success all the temporary points or
 * 1d4+1 permanent ones, and a critical failure costs 1 permanent point. On a
 * critical injury: success takes 2 off its healing time, a critical success
 * all of it, and a critical failure adds 1 per die spent on it.
 * @param {string} tier
 * @param {object} subject
 * @param {"attribute"|"injury"} subject.type
 * @param {"temporary"|"permanent"} [subject.part="temporary"] The attribute's damage the surgeon works on.
 * @param {number} [errorDice=0]  Dice spent activating a critical failure.
 * @returns {{temporary?: string|number|"all", permanent?: string|number, worsen?: number, shorten?: number|"all", lengthen?: number}}
 */
export function surgeryEffect(tier, subject, errorDice = 0) {
	if (subject.type === "injury") {
		if (tier === "criticalSuccess") return { shorten: "all" };
		if (succeeded(tier)) return { shorten: 2 };
		if (tier === "criticalFailure") return { lengthen: Math.max(1, errorDice) };
		return {};
	}
	const permanent = subject.part === "permanent";
	if (tier === "criticalSuccess") return permanent ? { permanent: "1d4 + 1" } : { temporary: "all" };
	if (succeeded(tier)) return permanent ? { permanent: 1 } : { temporary: "1d4" };
	if (tier === "criticalFailure") return { worsen: 1 };
	return {};
}

/**
 * How long a patient stays sickened after any Surgery check (p145): 1d4+1
 * days, a day less per 5 the result beat the DC by (at least 1 day); half
 * that on a threat (at least 12 hours), twice it on an error. A critical
 * result replaces the threat's or error's effect, so it keeps the base time (p98).
 * @param {string} tier
 * @param {number} days The 1d4+1 rolled.
 * @param {number} margin Result − DC.
 * @returns {number} Hours.
 */
export function surgeryRecoveryHours(tier, days, margin) {
	const base = Math.max(1, days - Math.floor(Math.max(0, margin) / 5)) * 24;
	if (tier === "threat") return Math.max(12, Math.floor(base / 2));
	if (tier === "error") return base * 2;
	return base;
}

/* -------------------------------------------- */
/*  Therapy and R&R (p145, p151)                 */
/* -------------------------------------------- */

/**
 * Table 2.34: Mental Recovery (p145). The DC and error range increase for a
 * stress condition, or a mental conditioning episode, being treated.
 */
export const MENTAL_RECOVERY = Object.freeze({
	none: { dc: 15, error: 0 },
	shaken1: { dc: 20, error: 0 },
	mistakenBelief: { dc: 20, error: 0 },
	shaken2: { dc: 30, error: 1 },
	seduction: { dc: 30, error: 1 },
	shaken3: { dc: 40, error: 2 },
	brainwashing: { dc: 40, error: 2 },
	shaken4: { dc: 50, error: 3 },
	programmedAction: { dc: 50, error: 3 },
	drained: { dc: 60, error: 4 }
});

/** The mental conditioning episodes Therapy can treat (Table 2.34). */
export const CONDITIONING = Object.freeze(["mistakenBelief", "seduction", "brainwashing", "programmedAction"]);

/** The actor flag holding a character's recorded conditioning episodes (M116). */
export const CONDITIONING_FLAG = "conditioning";

/**
 * @typedef {object} ConditioningEpisode One recorded episode of mental conditioning.
 * @property {string} id
 * @property {string} kind One of CONDITIONING.
 * @property {string} [source] What caused it, such as the Dramatic Conflict's name.
 * @property {number} [at] The world time it was recorded.
 */

/**
 * The episodes a Therapy success clears (p145; M116): the one treated, and on a critical success a second, the oldest
 * of the same kind first, then the oldest of any.
 * @param {ConditioningEpisode[]} episodes
 * @param {string} treated The treated episode's id.
 * @param {number} count How many go: 1, or 2 on a critical success.
 * @returns {{left: ConditioningEpisode[], cleared: ConditioningEpisode[]}}
 */
export function clearedEpisodes(episodes, treated, count) {
	const list = [...(episodes ?? [])];
	const first = list.find((episode) => episode.id === treated);
	if (!first || count < 1) return { left: list, cleared: [] };
	const rest = list.filter((episode) => episode !== first);
	const more = [...rest.filter((episode) => episode.kind === first.kind), ...rest.filter((episode) => episode.kind !== first.kind)]
		.slice(0, Math.max(0, count - 1));
	const cleared = [first, ...more];
	return { left: list.filter((episode) => !cleared.includes(episode)), cleared };
}

/** The stress conditions, worst last: Table 2.34's rows for them. */
const STRESS_ROWS = Object.freeze(["shaken1", "shaken2", "shaken3", "shaken4", "drained"]);

/**
 * The Table 2.34 row for a character's stress condition: the worst they hold, or none.
 * @param {Iterable<string>} statuses
 * @returns {string}
 */
export function stressRow(statuses) {
	const held = new Set(statuses);
	return STRESS_ROWS.findLast((id) => held.has(id)) ?? "none";
}

/** Therapy's error range grows by 2 for each retry in a scene (p145). */
export const THERAPY_RETRY_ERROR = 2;

/**
 * What Therapy does (p145): success recovers 1d6 + the healer's Wis modifier
 * stress (at least 1) or one conditioning episode; a critical success 2d6 +
 * twice the modifier (at least 3) or two episodes. An error adds 1d6 stress, a
 * critical failure 2d6.
 * @param {string} tier
 * @param {{wisMod: number, conditioning?: boolean}} input
 * @returns {{recover?: {formula: string, min: number}, episodes?: number, harm?: string}}
 */
export function therapyEffect(tier, { wisMod, conditioning = false }) {
	if (succeeded(tier)) {
		if (conditioning) return { episodes: tier === "criticalSuccess" ? 2 : 1 };
		const { formula, least } = tierStress(tier, wisMod);
		return { recover: { formula, min: least } };
	}
	if (tier === "error") return { harm: "1d6" };
	if (tier === "criticalFailure") return { harm: "2d6" };
	return {};
}

/** What an Interest may add to each R&R check, when the GC allows it (p151). */
export const R_AND_R_INTEREST = 1;

/**
 * What R&R does (p151): 1d4 stress recovered, 2d4 on a critical success; an
 * error adds 1d4, a critical failure 2d4.
 * @param {string} tier
 * @returns {{recover?: {formula: string, min: number}, harm?: string}}
 */
export function rAndREffect(tier) {
	if (tier === "criticalSuccess") return { recover: { formula: "2d4", min: 0 } };
	if (succeeded(tier)) return { recover: { formula: "1d4", min: 0 } };
	if (tier === "error") return { harm: "1d4" };
	if (tier === "criticalFailure") return { harm: "2d4" };
	return {};
}

/**
 * The stress condition after Therapy takes stress away (p145): if the
 * patient isn't drained and their stress falls below their condition's
 * threshold, the condition improves 1 grade (shaken III to shaken II).
 * @param {string} row stressRow's, before.
 * @param {number} stress The stress left.
 * @param {number} wis   The stress threshold.
 * @returns {string} The row after.
 */
export function improvedStressRow(row, stress, wis) {
	const index = STRESS_ROWS.indexOf(row);
	if (index < 0 || row === "drained") return row;
	// Shaken N stands at N thresholds exceeded (Table 5.8).
	if (thresholdsExceeded(stress, wis) >= index + 1) return row;
	return index === 0 ? "none" : STRESS_ROWS[index - 1];
}

/** The statuses a Table 2.34 stress row stands for. */
export const stressRowStatuses = (row) => (STRESS_ROWS.includes(row) ? [row] : []);

/* -------------------------------------------- */
/*  Treatment (p145)                             */
/* -------------------------------------------- */

/** Treating an injured special character is DC 15 (p145). */
export const TREATMENT_DC = 15;

/**
 * What Treatment does for an injured special character (p145): their natural
 * healing rate for the day is doubled, tripled on a threat, ×5 on a critical
 * success. An error stops natural healing that day; a critical failure deals
 * 1d6+1 lethal damage.
 * @param {string} tier
 * @returns {{rate?: number, harm?: string}}
 */
export function treatmentEffect(tier) {
	switch (tier) {
		case "criticalSuccess": return { rate: 5 };
		case "threat": return { rate: 3 };
		case "success": return { rate: 2 };
		case "error": return { rate: 0 };
		case "criticalFailure": return { harm: "1d6 + 1" };
		default: return {};
	}
}

/**
 * The day of the game clock a time falls in, for Treatment's "current day".
 * @param {number} seconds World time.
 * @returns {number}
 */
export const gameDay = (seconds) => Math.floor(Math.max(0, seconds) / TIME_UNITS.day);
