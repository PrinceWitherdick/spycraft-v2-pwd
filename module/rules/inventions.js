/**
 * Inventions (p153–156): erecting a structure with Science (Engineering)
 * checks (Table 2.40), and creating a new disease with Science (Genetics) or
 * a new poison with Science (Pharmacology) checks (Table 2.41). Each is a
 * Complex Task whose Challenges and per-Challenge DC and error range come
 * from what's built. Pure functions with no Foundry dependency. Page numbers
 * are PDF page indexes (printed page + 2).
 */

import { contagion, isDisease } from "./contagions.js";
import { TIME_UNITS } from "./time.js";

/** Each Science focus and what it invents (p153). */
export const INVENTION_FOCUSES = Object.freeze({ engineering: "structure", genetics: "disease", pharmacology: "poison" });

/** No Complex Task has more than 10 Challenges (p101, p155). */
export const MAX_CHALLENGES = 10;

/* -------------------------------------------- */
/*  Structures (Table 2.40)                     */
/* -------------------------------------------- */

/**
 * Table 2.40's scope rows (p153), by the most 5-ft. squares each covers, counting every floor but not stairs.
 * Anything over 10 squares may only be built slowly.
 */
export const STRUCTURE_SCOPES = Object.freeze([
	{ max: 10, dc: 15, error: 0 },
	{ max: 50, dc: 20, error: 1 },
	{ max: 200, dc: 25, error: 2 },
	{ max: 1000, dc: 30, error: 3 },
	{ max: Infinity, dc: 35, error: 4 }
]);

/** Table 2.40's construction materials (p153): DC modifier and error range increase. */
export const STRUCTURE_MATERIALS = Object.freeze({
	ice: { dc: 2, error: 3 },
	dirt: { dc: 3, error: 1 },
	clay: { dc: 4, error: 1 },
	glass: { dc: 4, error: 2 },
	drywall: { dc: 6, error: 0 },
	wood: { dc: 7, error: 0 },
	concrete: { dc: 12, error: 0 },
	stone: { dc: 14, error: 1 },
	iron: { dc: 16, error: 1 },
	reinforcedConcrete: { dc: 18, error: 1 },
	steel: { dc: 20, error: 1 }
});

/**
 * What a structure built slowly costs per 5-ft. square, and a quick one's time per square in minutes; a slow one
 * takes a week a Challenge (p153). A threat gives back, and an error costs, a quarter of the total (at least
 * $1,000 back).
 */
export const STRUCTURE_COSTS = Object.freeze({ perSquare: 1000, quickMinutesPerSquare: 1, slowWeeksPerChallenge: 1, threatRefundMin: 1000 });

/** Repairing a structure (p153): $250 and 4 hours a broken 5-ft. square, with no check. */
export const STRUCTURE_REPAIR = Object.freeze({ perSquare: 250, hoursPerSquare: 4 });

/**
 * Repairing some of a structure's broken squares (p153): no check, $250 and 4 hours a square. A structure with every
 * square broken is destroyed, and can only be built again.
 * @param {object} input
 * @param {number} input.squares The broken squares to repair.
 * @param {number} [input.broken] Its broken squares in all; at least `squares`.
 * @param {number} [input.total]  Its squares in all; when every one is broken, it's destroyed.
 * @returns {{squares: number, cost: number, hours: number}|{refused: "noSquares"|"destroyed"}}
 */
export function structureRepair({ squares, broken, total }) {
	const count = Math.trunc(Number(squares)) || 0;
	if (count < 1) return { refused: "noSquares" };
	const down = Math.max(count, Math.trunc(Number(broken)) || 0);
	const all = Math.trunc(Number(total)) || 0;
	if (all > 0 && down >= all) return { refused: "destroyed" };
	return { squares: count, cost: count * STRUCTURE_REPAIR.perSquare, hours: count * STRUCTURE_REPAIR.hoursPerSquare };
}

/**
 * A structure's Engineering Complex Task (Table 2.40, p153).
 * @param {object} input
 * @param {number} input.squares  Floor squares on every floor, stairs left out.
 * @param {string} input.material A key of STRUCTURE_MATERIALS.
 * @param {boolean} input.slow    A slow check: permanent, $1,000 a square, a week a Challenge. A quick one is free,
 *   temporary (gone when the mission ends) and takes a minute a square.
 * @returns {{dc: number, error: number, challenges: number, cost: number, minutes: number|null, weeks: number|null,
 *   permanent: boolean, threatRefund: number, errorCost: number}|{refused: "slowOnly"|"noSquares"|"material"}}
 */
export function structureTask({ squares, material, slow }) {
	const count = Math.trunc(Number(squares)) || 0;
	if (count < 1) return { refused: "noSquares" };
	const stuff = STRUCTURE_MATERIALS[material];
	if (!stuff) return { refused: "material" };
	const scope = STRUCTURE_SCOPES.find((entry) => count <= entry.max);
	if (!slow && count > STRUCTURE_SCOPES[0].max) return { refused: "slowOnly" };
	// A Challenge for every 10 squares, rounded down, at least 1 (and a Complex Task has 10 at most).
	const challenges = Math.min(MAX_CHALLENGES, Math.max(1, Math.floor(count / 10)));
	const cost = slow ? count * STRUCTURE_COSTS.perSquare : 0;
	return {
		dc: scope.dc + stuff.dc,
		error: scope.error + stuff.error,
		challenges,
		cost,
		minutes: slow ? null : count * STRUCTURE_COSTS.quickMinutesPerSquare,
		weeks: slow ? challenges * STRUCTURE_COSTS.slowWeeksPerChallenge : null,
		permanent: Boolean(slow),
		threatRefund: slow ? Math.max(STRUCTURE_COSTS.threatRefundMin, Math.floor(cost / 4)) : 0,
		errorCost: slow ? Math.ceil(cost / 4) : 0
	};
}

/* -------------------------------------------- */
/*  Contagions (Table 2.41)                     */
/* -------------------------------------------- */

/** Each kind of contagion: the skill's focus, the base DC and error range of every Challenge, and its investment (p154, p156). */
export const CONTAGION_KINDS = Object.freeze({
	disease: { check: "genetics", dc: 20, error: 2, investment: "high" },
	poison: { check: "pharmacology", dc: 20, error: 1, investment: "low" }
});

/**
 * Table 2.41's grades (p155): [Challenges, DC modifier, error range increase] for grades 1–9 of the onset time
 * and of the save DC, and 1–8 of damage.
 */
const GRADED = Object.freeze([[0, 0, 0], [1, 0, 0], [1, 5, 0], [1, 5, 1], [1, 10, 1], [1, 10, 2], [2, 15, 2], [2, 15, 3], [2, 20, 3]]);
export const ONSET_GRADES = GRADED;
export const SAVE_GRADES = GRADED;
export const DAMAGE_GRADES = Object.freeze([[1, 0, 0], [1, 5, 0], [1, 5, 1], [1, 10, 1], [1, 10, 2], [2, 15, 2], [2, 15, 3], [2, 20, 3]]);

/** The onset times by grade (p155): a disease's and a poison's, as formula and unit. */
export const ONSET_TIMES = Object.freeze({
	disease: ["1d4 year", "3d4 month", "2d4 month", "1d4 month", "2d4 week", "1d4 week", "3d4 day", "2d4 day", "1d4 day"],
	poison: ["1d4 day", "3d4 hour", "2d4 hour", "1d4 hour", "2d4 minute", "1d4 minute", "3d4 round", "2d4 round", "1d4 round"]
});

/** The Fortitude save DC by grade (p155): 12 at grade 1, 2 more each grade. */
export const saveDcOf = (grade) => 10 + 2 * grade;

/** Damage by grade (p155): attribute damage, or lethal damage. */
export const DAMAGE_AMOUNTS = Object.freeze({
	attribute: ["1", "1d2", "1d3", "1d4", "1d6", "1d8", "1d12", "2d6"],
	lethal: ["1d4", "1d6", "2d4", "2d6", "3d6", "4d6", "5d6", "6d6"]
});

/**
 * Table 2.41's ** note (p155): a contagion's bleeding lasts until it's stopped, and once it is, each hour after has a
 * 1 in 6 chance that it begins again. `on` is the d6's face that restarts it, and `seconds` the time between rolls.
 * The table sets no end to the hours.
 */
export const BLEEDING_RELAPSE = Object.freeze({ on: 1, faces: 6, seconds: TIME_UNITS.hour });

/**
 * The whole hours gone by since a stopped bleed was last rolled for, each owed a roll (BLEEDING_RELAPSE).
 * @param {number} checked Game time, in seconds, when it was stopped or last rolled for.
 * @param {number} now Game time now.
 * @returns {number}
 */
export function relapseHours(checked, now) {
	const passed = (Number(now) || 0) - (Number(checked) || 0);
	return passed > 0 ? Math.floor(passed / BLEEDING_RELAPSE.seconds) : 0;
}

/**
 * The hour a stopped bleed begins again, from one d6 rolled for each hour in turn (p155 **): the first to show a 1.
 * The hours after it aren't rolled for, the bleeding being back.
 * @param {number[]} rolls One d6 for each hour, in order.
 * @returns {number} The hour, counted from 1, or 0 when it stays stopped.
 */
export function firstRelapse(rolls) {
	return (rolls ?? []).findIndex((face) => face === BLEEDING_RELAPSE.on) + 1;
}

/**
 * The conditions a contagion may inflict (p155): grade, Challenges, DC modifier, error range increase. Those
 * marked `secondaryOnly` may not be chosen for the primary phase (∆). Bleeding and fatigue keep their own
 * durations; the others last 1d6 days (disease) or rounds (poison) unless made longer. Bleeding, once stopped, may
 * begin again (`relapse`, the table's ** note).
 */
export const CONTAGION_CONDITIONS = Object.freeze({
	bleeding: { grade: 1, challenges: 1, dc: 0, error: 0, timed: false, relapse: BLEEDING_RELAPSE },
	fatigued: { grade: 1, challenges: 1, dc: 5, error: 0, timed: false },
	drunk: { grade: 2, challenges: 1, dc: 5, error: 1, timed: true },
	frightened: { grade: 2, challenges: 1, dc: 5, error: 1, timed: true },
	fixated: { grade: 3, challenges: 1, dc: 5, error: 1, timed: true },
	deafened: { grade: 3, challenges: 1, dc: 5, error: 1, timed: true },
	baffled: { grade: 4, challenges: 1, dc: 10, error: 1, timed: true },
	blinded: { grade: 4, challenges: 1, dc: 10, error: 1, timed: true },
	nauseated: { grade: 5, challenges: 1, dc: 10, error: 2, timed: true },
	sickened: { grade: 5, challenges: 1, dc: 10, error: 2, timed: true },
	exhausted: { grade: 6, challenges: 2, dc: 15, error: 2, timed: true },
	paralyzed: { grade: 6, challenges: 2, dc: 15, error: 2, timed: true },
	dazed: { grade: 7, challenges: 2, dc: 15, error: 3, timed: true },
	enraged: { grade: 7, challenges: 2, dc: 15, error: 3, timed: true },
	stunned: { grade: 7, challenges: 2, dc: 15, error: 3, timed: true },
	incompetent: { grade: 7, challenges: 2, dc: 20, error: 3, timed: true },
	frenzied: { grade: 8, challenges: 2, dc: 20, error: 3, timed: true },
	unconscious: { grade: 8, challenges: 2, dc: 20, error: 3, timed: true, secondaryOnly: true },
	drained: { grade: 9, challenges: 4, dc: 30, error: 4, timed: false, secondaryOnly: true }
});

/** Making attribute damage permanent (p155 *): half or all of it, with the DC, error range and time it adds. */
export const PERMANENCE = Object.freeze({
	none: { dc: 0, error: 0, time: 1 },
	half: { dc: 10, error: 2, time: 2 },
	all: { dc: 20, error: 4, time: 4 }
});

/** A timed condition's duration (p155 †): 1d6 days or rounds, or longer for more Challenges and DC. */
export const CONDITION_DURATIONS = Object.freeze({
	base: { challenges: 0, dc: 0, disease: "day", poison: "round" },
	longer: { challenges: 2, dc: 15, disease: "week", poison: "minute" },
	longest: { challenges: 4, dc: 30, disease: "month", poison: "hour" }
});

/** The special effects (p155): a contagious disease, and earned immunity. */
export const CONTAGION_SPECIALS = Object.freeze({
	contagious: { challenges: 0, dc: 10, error: 2 },
	immunity: { challenges: 0, dc: -10, error: -1 }
});

/** Each grade the secondary onset or save is reduced from its automatic grade takes 5 off the DC and 1 off the error range (p155). */
export const SECONDARY_REDUCTION = Object.freeze({ dc: -5, error: -1 });

/** Repeating the grade-1 attribute damage in the same phase costs 5 DC and 1 error range more each time after the first (Ω, p155). */
export const REPEAT_SMALL_DAMAGE = Object.freeze({ dc: 5, error: 1 });

/** Spending more time and money: each step takes 5 off the DC and 1 off the error range, not below DC 20 or 2 (p154, p156). */
export const INVESTMENT_STEP = Object.freeze({ dc: -5, error: -1, minDc: 20, minError: 2 });

/**
 * A DC and error range after spending more steps (INVESTMENT_STEP): never below DC 20 or error range 2, nor raising either.
 * @param {number} dc
 * @param {number} error
 * @param {number} steps
 * @returns {{dc: number, error: number}}
 */
const invest = (dc, error, steps) => ({
	dc: Math.max(Math.min(dc, INVESTMENT_STEP.minDc), dc + steps * INVESTMENT_STEP.dc),
	error: Math.max(Math.min(error, INVESTMENT_STEP.minError), error + steps * INVESTMENT_STEP.error)
});

/**
 * @typedef {object} ContagionEffectChoice
 * @property {"attribute"|"lethal"|"condition"} type
 * @property {number} [grade]       Damage's grade, 1–8.
 * @property {string} [attribute]   An attribute key for attribute damage.
 * @property {"none"|"half"|"all"} [permanent] For attribute damage.
 * @property {string} [condition]   A key of CONTAGION_CONDITIONS.
 * @property {"base"|"longer"|"longest"} [duration] For a timed condition.
 */

/**
 * @typedef {object} ContagionDesign
 * @property {"disease"|"poison"} kind
 * @property {number} onset           The primary onset's grade, 1–9.
 * @property {number} save            The primary save DC's grade, 1–9.
 * @property {ContagionEffectChoice[]} primary   At least one.
 * @property {ContagionEffectChoice[]} secondary At least one.
 * @property {number} [secondaryOnsetCut=0] Grades the secondary onset is made slower than its automatic grade.
 * @property {number} [secondarySaveCut=0]  Grades the secondary save DC is made lower than its automatic grade.
 * @property {boolean} [contagious=false]   Spreads from person to person (a disease's).
 * @property {boolean} [immunity=false]     Can only ever affect a character once.
 * @property {number} [steps=0]             Times the time and money are raised by their minimums.
 */

/**
 * What one effect costs (p155).
 * @param {ContagionEffectChoice} effect
 * @returns {{challenges: number, dc: number, error: number, time: number}|null} Null for an effect the phase can't take.
 */
function effectCost(effect, phase) {
	if (effect.type === "condition") {
		const condition = CONTAGION_CONDITIONS[effect.condition];
		if (!condition || (condition.secondaryOnly && phase === "primary")) return null;
		const duration = condition.timed ? CONDITION_DURATIONS[effect.duration ?? "base"] ?? CONDITION_DURATIONS.base : CONDITION_DURATIONS.base;
		return {
			challenges: condition.challenges + duration.challenges,
			dc: condition.dc + duration.dc,
			error: condition.error,
			time: 1
		};
	}
	const grade = DAMAGE_GRADES[Math.trunc(effect.grade) - 1];
	if (!grade || !["attribute", "lethal"].includes(effect.type)) return null;
	const permanence = effect.type === "attribute" ? PERMANENCE[effect.permanent ?? "none"] ?? PERMANENCE.none : PERMANENCE.none;
	return { challenges: grade[0], dc: grade[1] + permanence.dc, error: grade[2] + permanence.error, time: permanence.time };
}

/**
 * A new contagion's Genetics or Pharmacology Complex Task (Table 2.41, p154–156): the sum of every choice's
 * Challenges, DC modifier and error range on the kind's base, and the secondary phase's grades.
 * @param {ContagionDesign} design
 * @returns {{dc: number, error: number, challenges: number, timeFactor: number, caliber: number,
 *   secondaryOnset: number, secondarySave: number}|{refused: string}}
 *   `timeFactor` multiplies the Project Investment's time (permanent damage, and each investment step, which also
 *   multiplies the money). Refusals: "kind", "grade", "effects", "effect", "tooMany".
 */
export function contagionTask(design) {
	const kind = CONTAGION_KINDS[design.kind];
	if (!kind) return { refused: "kind" };
	const onset = ONSET_GRADES[Math.trunc(design.onset) - 1];
	const save = SAVE_GRADES[Math.trunc(design.save) - 1];
	if (!onset || !save) return { refused: "grade" };
	if (!design.primary?.length || !design.secondary?.length) return { refused: "effects" };
	let challenges = onset[0] + save[0];
	let dc = kind.dc + onset[1] + save[1];
	let error = kind.error + onset[2] + save[2];
	let timeFactor = 1;
	for (const phase of ["primary", "secondary"]) {
		let smallRepeats = 0;
		for (const effect of design[phase]) {
			const cost = effectCost(effect, phase);
			if (!cost) return { refused: "effect" };
			challenges += cost.challenges;
			dc += cost.dc;
			error += cost.error;
			timeFactor = Math.max(timeFactor, cost.time);
			if (effect.type === "attribute" && Math.trunc(effect.grade) === 1 && smallRepeats++ > 0) {
				dc += REPEAT_SMALL_DAMAGE.dc;
				error += REPEAT_SMALL_DAMAGE.error;
			}
		}
	}
	for (const special of ["contagious", "immunity"]) {
		if (!design[special]) continue;
		challenges += CONTAGION_SPECIALS[special].challenges;
		dc += CONTAGION_SPECIALS[special].dc;
		error += CONTAGION_SPECIALS[special].error;
	}
	// The secondary phase comes 2 onset grades faster and 1 save grade harder, each at most 9, unless cut (p155).
	const autoOnset = Math.min(9, Math.trunc(design.onset) + 2);
	const autoSave = Math.min(9, Math.trunc(design.save) + 1);
	const onsetCut = Math.min(autoOnset - 1, Math.max(0, Math.trunc(design.secondaryOnsetCut ?? 0)));
	const saveCut = Math.min(autoSave - 1, Math.max(0, Math.trunc(design.secondarySaveCut ?? 0)));
	dc += (onsetCut + saveCut) * SECONDARY_REDUCTION.dc;
	error += (onsetCut + saveCut) * SECONDARY_REDUCTION.error;
	challenges = Math.max(2, challenges);
	if (challenges > MAX_CHALLENGES) return { refused: "tooMany" };
	const steps = Math.max(0, Math.trunc(design.steps ?? 0));
	({ dc, error } = invest(dc, error, steps));
	timeFactor *= steps + 1;
	return {
		dc, error: Math.max(1, error), challenges, timeFactor, caliber: Math.ceil(challenges / 2),
		secondaryOnset: autoOnset - onsetCut, secondarySave: autoSave - saveCut
	};
}

/** Attribute abbreviations as Table 4.70 prints them, for a phase's text. */
const ATTRIBUTE_ABBR = Object.freeze({ str: "Str", dex: "Dex", con: "Con", int: "Int", wis: "Wis", cha: "Cha" });

/**
 * A finished contagion in the shape module/rules/contagions.js runs (Table 4.70's): each phase's onset, save DC
 * and effect, with the effect's text as the table would print it. A phase may hold several conditions, and its
 * lethal damage adds up. Untimed conditions (bleeding, fatigue, drain) last until lost as usual.
 * @param {ContagionDesign} design
 * @returns {{group: string, complexity: string, caliber: number, contagious: boolean, once: boolean,
 *   primary: object, secondary: object}|null} Null for a design contagionTask refuses.
 */
export function inventedContagion(design) {
	const task = contagionTask(design);
	if (task.refused) return null;
	const unitOf = (key) => CONDITION_DURATIONS[key ?? "base"]?.[design.kind] ?? CONDITION_DURATIONS.base[design.kind];
	const phase = (onsetGrade, saveGrade, list) => {
		const [formula, unit] = ONSET_TIMES[design.kind][onsetGrade - 1].split(" ");
		const attributes = [];
		const conditions = [];
		const lethal = [];
		const text = [];
		for (const effect of list) {
			if (effect.type === "lethal") {
				lethal.push(DAMAGE_AMOUNTS.lethal[effect.grade - 1]);
				text.push(`${DAMAGE_AMOUNTS.lethal[effect.grade - 1]} lethal`);
			} else if (effect.type === "attribute") {
				const permanent = effect.permanent ?? "none";
				const amount = DAMAGE_AMOUNTS.attribute[effect.grade - 1];
				attributes.push({ attribute: effect.attribute, amount, permanent });
				text.push(`${amount} ${ATTRIBUTE_ABBR[effect.attribute]}${{ none: "", half: "†", all: "††" }[permanent]}`);
			} else {
				const timed = CONTAGION_CONDITIONS[effect.condition].timed;
				const entry = timed ? { id: effect.condition, duration: "1d6", unit: unitOf(effect.duration) } : { id: effect.condition, duration: null, unit: null };
				conditions.push(entry);
				const name = effect.condition[0].toUpperCase() + effect.condition.slice(1);
				text.push(timed ? `${name} for 1d6 ${entry.unit}s` : name);
			}
		}
		return {
			onset: { formula, unit },
			dc: saveDcOf(saveGrade),
			effect: { attributes, condition: null, conditions, lethal: lethal.length ? lethal.join(" + ") : null },
			text: text.join(", ")
		};
	};
	return {
		group: design.kind === "disease" ? "disease" : "invented",
		complexity: `${task.dc}/+${task.error}`,
		caliber: task.caliber,
		// The Challenges it took, which a vaccine against it takes too (p156).
		challenges: task.challenges,
		contagious: Boolean(design.contagious),
		once: Boolean(design.immunity),
		primary: phase(Math.trunc(design.onset), Math.trunc(design.save), design.primary),
		secondary: phase(task.secondaryOnset, task.secondarySave, design.secondary)
	};
}
/**
 * Culturing a disease or brewing a poison already in Table 4.70 (p154, p156): a Challenge for every 3 points of
 * its highest save DC (at least 2, at most 10), each at the DC and error range its complexity prints, the error
 * range on the check's own. Spending more works as for a new one.
 * @param {{complexity: string, primary: {dc: number}, secondary: {dc: number}}} entry
 * @param {"disease"|"poison"} kind
 * @param {number} [steps=0]
 * @returns {{dc: number, error: number, challenges: number, timeFactor: number, caliber: number}|null}
 */
export function knownContagionTask(entry, kind, steps = 0) {
	const match = /^(\d+)\/\+(\d+)$/.exec(String(entry?.complexity ?? ""));
	const base = CONTAGION_KINDS[kind];
	if (!match || !base) return null;
	const challenges = Math.min(MAX_CHALLENGES, Math.max(2, Math.floor(Math.max(entry.primary.dc, entry.secondary.dc) / 3)));
	const count = Math.max(0, Math.trunc(steps) || 0);
	const { dc, error } = invest(Number(match[1]), base.error + Number(match[2]), count);
	return { dc, error, challenges, timeFactor: count + 1, caliber: Math.ceil(challenges / 2) };
}

/* -------------------------------------------- */
/*  Science retries, team gear, vaccines, food   */
/* -------------------------------------------- */

/**
 * What each failed try at a Challenge adds to the next one's error range, by Science focus (p154, p157): Genetics,
 * Pharmacology and Super-Science add 2 a try, lingering until that Challenge is done rather than for the scene.
 */
export const SCIENCE_RETRY_RISE = Object.freeze({ genetics: 2, pharmacology: 2, superScience: 2 });

/**
 * The retry rise a Science focus's Complex Task takes (SCIENCE_RETRY_RISE).
 * @param {string} focus
 * @returns {number}
 */
export const retryRiseFor = (focus) => SCIENCE_RETRY_RISE[focus] ?? 0;

/** A teammate's invented poison gained with a gear pick comes with 3 uses (p156). */
export const TEAM_POISON_USES = 3;

/**
 * A vaccine's Pharmacology Complex Task (p156–157): the same DC, error range and Challenges as the Genetics task that
 * makes the disease. An invented disease keeps its own; one from Table 4.70 is cultured as knownContagionTask works
 * it out. Spending more works as for a disease.
 * @param {string} id The disease's contagion id.
 * @param {number} [steps=0]
 * @returns {{dc: number, error: number, challenges: number, timeFactor: number, caliber: number}|null} Null for anything
 *   but a disease.
 */
export function vaccineTask(id, steps = 0) {
	const entry = contagion(id);
	if (!entry || !isDisease(id)) return null;
	if (!String(id).startsWith("invented.")) return knownContagionTask(entry, "disease", steps);
	const match = /^(\d+)\/\+(\d+)$/.exec(String(entry.complexity ?? ""));
	if (!match) return null;
	// One invented before its Challenges were kept took twice its Caliber, near enough.
	const challenges = Math.min(MAX_CHALLENGES, Math.max(2, Math.trunc(entry.challenges) || 2 * (Math.trunc(entry.caliber) || 1)));
	const count = Math.max(0, Math.trunc(steps) || 0);
	const { dc, error } = invest(Number(match[1]), Number(match[2]), count);
	return { dc, error, challenges, timeFactor: count + 1, caliber: Math.ceil(challenges / 2) };
}

/** Growing food (p154): a 1-month Genetics check with no DC or cost. */
export const FOOD_TIME = Object.freeze({ count: 1, unit: "month" });

/**
 * The food a Genetics check grows (p154): man-days equal to its result, in 1 month. A threat takes 2 weeks and an error
 * 2 months; a critical success grows twice the result, and a critical failure nothing.
 * @param {number} result
 * @param {string} tier The card's resultTier.
 * @returns {{manDays: number, time: {count: number, unit: string}}}
 */
export function foodGrown(result, tier) {
	const value = Math.max(0, Math.trunc(Number(result)) || 0);
	if (tier === "criticalFailure") return { manDays: 0, time: FOOD_TIME };
	if (tier === "criticalSuccess") return { manDays: value * 2, time: FOOD_TIME };
	if (tier === "threat") return { manDays: value, time: { count: 2, unit: "week" } };
	if (tier === "error") return { manDays: value, time: { count: 2, unit: "month" } };
	return { manDays: value, time: FOOD_TIME };
}
