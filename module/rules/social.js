/**
 * What social checks, morale and crowds do (M27, p102, p121–171): crowds
 * (Table 2.7), bribes' minimums and DCs, the deception and request tables
 * (Tables 2.26 and 2.31), the disposition shifts each social check makes and
 * how long they last, Harassment's stress, Morale checks and their effects
 * (Table 2.38), and Rally (Table 2.49). Pure functions with no Foundry
 * dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { succeeded } from "./check-card.js";
import { TIME_UNITS } from "./time.js";
import { DISPOSITION_ORDER, dispositionOrNeutral, missionAfter, releaseHolds } from "./disposition.js";
import { tierStress } from "./medicine.js";

export { releaseHolds } from "./disposition.js";

/* -------------------------------------------- */
/*  Crowds (Table 2.7, p104)                      */
/* -------------------------------------------- */

/**
 * Table 2.7: Crowds. Ten or more standard NPCs may be one target (the Crowd
 * tag, p103): each crowd has one skill bonus and an error range modifier, for
 * checks it makes and checks aimed at it, and a minimum bribe per average
 * Career Level. Fewer than 10 count one by one. `least` is the smallest
 * number of people in the row.
 */
export const CROWDS = Object.freeze([
	{ least: 10, rating: 1, bonus: 5, error: 0, bribe: 500 },
	{ least: 26, rating: 2, bonus: 10, error: 0, bribe: 1500 },
	{ least: 51, rating: 3, bonus: 15, error: 1, bribe: 2500 },
	{ least: 101, rating: 4, bonus: 20, error: 1, bribe: 5000 },
	{ least: 501, rating: 5, bonus: 25, error: 1, bribe: 25000 },
	{ least: 1001, rating: 6, bonus: 30, error: 2, bribe: 50000 },
	{ least: 5001, rating: 7, bonus: 35, error: 2, bribe: 250000 },
	{ least: 25001, rating: 8, bonus: 40, error: 2, bribe: 1000000 },
	{ least: 100001, rating: 9, bonus: 45, error: 3, bribe: 5000000 },
	{ least: 500001, rating: 10, bonus: 50, error: 3, bribe: 10000000 }
]);

/**
 * A crowd's row of Table 2.7.
 * @param {number} count How many people.
 * @returns {{least: number, rating: number, bonus: number, error: number, bribe: number}|null} Null below 10.
 */
export function crowdRow(count) {
	const people = Math.trunc(Number(count) || 0);
	let row = null;
	for (const entry of CROWDS) if (people >= entry.least) row = entry;
	return row;
}

/* -------------------------------------------- */
/*  Bribes (p123–124, p165)                       */
/* -------------------------------------------- */

/**
 * The Bribe check (p123): each special NPC takes $250 × its Wealth (at least
 * $100), each standard NPC $50 × its Career Level, a crowd Table 2.7's
 * minimum × its average Career Level. The DC is the original check's + 10,
 * 5 less for each further minimum added to the offer, 25 less at most.
 *
 * The two Bribe checks differ in one thing. Bureaucracy's (p123) cuts the DC for each further minimum of money alone.
 * Streetwise's (p165) cuts it each time the money and the time spent both rise by their base minimums, so each 5 off
 * the DC also adds the check's base time, 1 full action (`timeSkills`, `time`).
 */
export const BRIBE = Object.freeze({
	special: 250,
	specialLeast: 100,
	standard: 50,
	dc: 10,
	cut: 5,
	maxCut: 25,
	// The Bribe checks whose DC comes down only as the time rises with the money (Streetwise's, p165), and the base time
	// each step adds: the check's own, 1 full action.
	timeSkills: Object.freeze(["streetwise"]),
	time: Object.freeze({ count: 1, unit: "full" }),
	// A failure, error or critical failure multiplies the minimum until the mission ends or a bribe succeeds (p123–124).
	multipliers: Object.freeze({ failure: 5, error: 20, criticalFailure: 50 })
});

/**
 * The least a bribe may offer (p123).
 * @param {object} target
 * @param {boolean} [target.special=false]
 * @param {number} [target.wealth=0]      A special NPC's Wealth grade.
 * @param {number} [target.careerLevel=1] A standard NPC's, or a crowd's average.
 * @param {number} [target.crowd=0]       How many people, for a crowd.
 * @param {number} [target.count=1]       How many standard NPCs (up to 10) or special NPCs are bribed together.
 * @param {number} [multiplier=1]         What earlier failures did to it.
 * @returns {number}
 */
export function bribeMinimum({ special = false, wealth = 0, careerLevel = 1, crowd = 0, count = 1 } = {}, multiplier = 1) {
	const level = Math.max(1, Math.trunc(careerLevel) || 1);
	const row = special ? null : crowdRow(crowd);
	const each = row ? row.bribe * level
		: special ? Math.max(BRIBE.specialLeast, BRIBE.special * (Math.trunc(wealth) || 0))
			: BRIBE.standard * level;
	const people = row ? 1 : Math.max(1, Math.trunc(count) || 1);
	return each * people * Math.max(1, multiplier || 1);
}

/**
 * A Bribe check's DC from the original check's and the money offered (p123).
 * @param {object} input
 * @param {number} input.dc      The original check's DC.
 * @param {number} input.offer
 * @param {number} input.minimum From bribeMinimum.
 * @returns {{dc: number, cut: number, short: boolean}} `short` when the offer is under the minimum: the bribe
 *   fails at once and the time is wasted.
 */
export function bribeDc({ dc, offer, minimum }) {
	const base = (Math.trunc(dc) || 0) + BRIBE.dc;
	if (!(offer >= minimum) || !(minimum > 0)) return { dc: base, cut: 0, short: true };
	const cut = Math.min(BRIBE.maxCut, BRIBE.cut * (Math.floor(offer / minimum) - 1));
	return { dc: base - cut, cut, short: false };
}

/**
 * How long a Bribe check takes once its DC is bought down. Streetwise's takes its base time again for each 5 off the
 * DC, since the money and the time rise together (p165); Bureaucracy's rises with the money alone, so it keeps its
 * 1 full action (p123).
 * @param {object} input
 * @param {string} input.skill "streetwise" or "bureaucracy".
 * @param {number} [input.cut=0] What the offer took off the DC (bribeDc).
 * @returns {{count: number, unit: string}}
 */
export function bribeTime({ skill, cut = 0 }) {
	const steps = BRIBE.timeSkills.includes(skill) ? Math.max(0, Math.floor((Number(cut) || 0) / BRIBE.cut)) : 0;
	return { count: BRIBE.time.count * (1 + steps), unit: BRIBE.time.unit };
}

/**
 * What a Bribe check's tier does to the target's minimum (p123–124).
 * @param {string} tier
 * @param {number} [current=1] The multiplier in force.
 * @returns {number} 1 once a bribe succeeds; otherwise the largest multiplier earned, as they don't compound.
 */
export function bribeMultiplier(tier, current = 1) {
	if (succeeded(tier)) return 1;
	return Math.max(current || 1, BRIBE.multipliers[tier] ?? 1);
}

/* -------------------------------------------- */
/*  Deception and requests (Tables 2.26, 2.31)    */
/* -------------------------------------------- */

const none = Object.freeze({ modifier: 0, error: 0 });
const side = (modifier, error) => Object.freeze({ modifier, error });

/**
 * Table 2.26: Character Deception (p123): each row's check modifier and error range increase for the deceiver
 * (`roller`) and for the target's Sense Motive/Detect Lie check (`target`).
 */
export const DECEPTION = Object.freeze({
	benefit: Object.freeze({
		none: { roller: side(-6, 2), target: none },
		slight: { roller: none, target: none },
		moderate: { roller: none, target: side(-4, 1) },
		enormous: { roller: none, target: side(-6, 2) }
	}),
	risk: Object.freeze({
		none: { roller: none, target: side(-6, 2) },
		slight: { roller: none, target: none },
		moderate: { roller: side(-4, 1), target: none },
		extreme: { roller: side(-6, 2), target: none },
		deadly: { roller: side(-10, 4), target: none }
	}),
	nature: Object.freeze({
		trustworthy: { roller: none, target: side(-6, 2) },
		believable: { roller: none, target: side(-4, 1) },
		unremarkable: { roller: none, target: none },
		questionable: { roller: side(-4, 1), target: none },
		suspect: { roller: side(-6, 2), target: none }
	})
});

/** The rows a deception starts at: the plain middle of each part of Table 2.26. */
export const DECEPTION_DEFAULTS = Object.freeze({ benefit: "slight", risk: "slight", nature: "unremarkable" });

/**
 * Table 2.31: Requesting Assistance (p135), for Impress/Persuasion and
 * Intimidate/Coercion. `time` adds to the base time, as full actions or
 * minutes; `half` halves the base time (rounded down). `weapon` rows need a
 * weapon when demanded with Coercion.
 */
export const REQUEST = Object.freeze({
	// Rows by how many targets, against Charisma bonus × 2 to × 5, each at least 1 to 4.
	targets: Object.freeze([
		{ times: 2, least: 1, base: { dice: 1, unit: "fullActions" }, roller: none, target: none },
		{ times: 3, least: 2, base: { dice: 2, unit: "fullActions" }, roller: side(-4, 1), target: none },
		{ times: 4, least: 3, base: { dice: 3, unit: "fullActions" }, roller: side(-6, 2), target: none },
		{ times: 5, least: 4, base: { dice: 4, unit: "minutes" }, roller: side(-8, 3), target: none },
		{ times: Infinity, least: Infinity, base: { dice: 5, unit: "minutes" }, roller: side(-10, 4), target: none }
	]),
	action: Object.freeze({
		none: { half: true, roller: none, target: side(-4, 1) },
		minor: { roller: none, target: none },
		moderate: { time: { amount: 1, unit: "fullActions" }, roller: side(-4, 1), target: none },
		major: { time: { amount: 5, unit: "fullActions" }, roller: side(-6, 2), target: none },
		extreme: { time: { amount: 1, unit: "minutes" }, roller: side(-8, 3), target: none, weapon: true },
		incredible: { time: { amount: 5, unit: "minutes" }, roller: side(-10, 4), target: none, weapon: true }
	}),
	duration: Object.freeze({
		action: { roller: none, target: side(-2, 0) },
		hour: { roller: none, target: none },
		hours: { time: { amount: 1, unit: "fullActions" }, roller: side(-4, 1), target: none },
		day: { time: { amount: 5, unit: "fullActions" }, roller: side(-6, 2), target: none },
		week: { time: { amount: 1, unit: "minutes" }, roller: side(-8, 3), target: none, weapon: true },
		longer: { time: { amount: 5, unit: "minutes" }, roller: side(-10, 4), target: none, weapon: true }
	}),
	// Coercion only: +2 for each Size category the roller is larger than the target.
	sizeStep: 2
});

/** The rows a request starts at. */
export const REQUEST_DEFAULTS = Object.freeze({ action: "minor", duration: "hour" });

/**
 * Which row of Table 2.31's targets a number of targets falls in.
 * @param {number} count
 * @param {number} chaMod
 * @returns {number} The row's index.
 */
export function requestTargetsRow(count, chaMod) {
	const people = Math.max(1, Math.trunc(count) || 1);
	return REQUEST.targets.findIndex((row) => people <= Math.max(row.least, row.times * (Math.trunc(chaMod) || 0)));
}

/**
 * Add up the modifiers some table rows give each side.
 * @param {{roller: {modifier: number, error: number}, target: {modifier: number, error: number}}[]} rows
 */
function sumSides(rows) {
	const add = (key) => rows.reduce((sum, row) => ({ modifier: sum.modifier + row[key].modifier, error: sum.error + row[key].error }), { modifier: 0, error: 0 });
	return { roller: add("roller"), target: add("target") };
}

/**
 * What Table 2.26 gives a deception (p121).
 * @param {{benefit?: string, risk?: string, nature?: string}} rows
 * @returns {{roller: {modifier: number, error: number}, target: {modifier: number, error: number}}}
 */
export function deceptionModifiers(rows = {}) {
	return sumSides(["benefit", "risk", "nature"].map((part) => DECEPTION[part][rows[part]] ?? DECEPTION[part][DECEPTION_DEFAULTS[part]]));
}

/**
 * What Table 2.31 gives a request (p133–135). Coercion ignores the number of
 * targets and the time, and adds Size (p134).
 * @param {object} input
 * @param {"persuasion"|"coercion"} input.check
 * @param {number} [input.count=1]
 * @param {number} [input.chaMod=0]
 * @param {string} [input.action]
 * @param {string} [input.duration]
 * @param {number} [input.sizeSteps=0] Size categories the roller is larger than the target.
 * @returns {{roller: {modifier: number, error: number}, target: {modifier: number, error: number}, weapon: boolean,
 *   time: {base: {dice: number, unit: string}|null, half: boolean, extra: {amount: number, unit: string}[]}}}
 */
export function requestModifiers({ check, count = 1, chaMod = 0, action, duration, sizeSteps = 0 }) {
	const coercion = check === "coercion";
	const actionRow = REQUEST.action[action] ?? REQUEST.action[REQUEST_DEFAULTS.action];
	const durationRow = REQUEST.duration[duration] ?? REQUEST.duration[REQUEST_DEFAULTS.duration];
	const targetsRow = coercion ? null : REQUEST.targets[requestTargetsRow(count, chaMod)];
	const sums = sumSides([...(targetsRow ? [targetsRow] : []), actionRow, durationRow]);
	if (coercion && sizeSteps > 0) sums.roller.modifier += REQUEST.sizeStep * Math.trunc(sizeSteps);
	return {
		...sums,
		weapon: coercion && Boolean(actionRow.weapon || durationRow.weapon),
		time: {
			base: targetsRow?.base ?? null,
			half: Boolean(actionRow.half),
			extra: coercion ? [] : [actionRow.time, durationRow.time].filter(Boolean)
		}
	};
}

/** A Persuasion or Coercion check whose Table 2.31 modifier is this or lower bars the target only for the scene (p136). */
export const SCENE_BAR_MODIFIER = -6;

/* -------------------------------------------- */
/*  Disposition shifts (p121–141)                 */
/* -------------------------------------------- */

/**
 * @typedef {object} Shift
 * @property {number} steps         Grades, positive for better.
 * @property {"scene"|"mission"|null} lasts Null for good.
 * @property {"fail"|"succeed"} [endsOn] It also ends when the roller's next check of this kind against the target
 *   fails or succeeds.
 * @property {number} [after]       Domination: grades from where the check found it, set for good as it ends (p137).
 */

/**
 * @typedef {object} ShiftOption
 * @property {string} key
 * @property {number} dice
 * @property {"roller"|"gc"} payer
 * @property {Shift[]} shifts      In place of the tier's own.
 * @property {string} [note]
 * @property {boolean} [adversarial] The disposition drops to Adversarial (Coercion, p136).
 */

/**
 * @typedef {object} SocialEffect
 * @property {Shift[]} shifts
 * @property {ShiftOption[]} options Alternatives someone may pay action dice for.
 * @property {{value: number, endsOn: "fail"|"succeed"}|null} range The roller's error range with this kind of check
 *   against the target, until the scene ends or the next one fails or succeeds.
 * @property {"scene"|"mission"|null} bar The roller may not try this again against the target until then.
 * @property {string[]} notes Keys of what else the GC should know.
 */

/** Social checks that read a target, by "skill.check", with their kind. Both Bribe checks are one kind. */
export const SOCIAL_CHECKS = Object.freeze({
	"bluff.deception": "deception",
	"impress.influence": "influence",
	"impress.performance": "performance",
	"impress.persuasion": "persuasion",
	"intimidate.coercion": "coercion",
	"intimidate.domination": "domination",
	"manipulate.harassment": "harassment",
	"manipulate.slander": "slander",
	"networking.endorsement": "endorsement",
	"bureaucracy.bribe": "bribe",
	"streetwise.bribe": "bribe"
});

/**
 * The check each kind is opposed by, as "skill.check" (p121–141). Harassment's and Slander's Resist Manipulate is a
 * Sense Motive check in Table 2.9, though Harassment's text names Resolve.
 */
export const OPPOSED_BY = Object.freeze({
	deception: "senseMotive.detectLie",
	influence: "resolve.resistImpress",
	performance: "resolve.resistImpress",
	persuasion: "resolve.resistImpress",
	coercion: "resolve.resistIntimidate",
	domination: "resolve.resistIntimidate",
	harassment: "senseMotive.resistManipulate",
	slander: "senseMotive.resistManipulate",
	endorsement: "senseMotive.resistManipulate"
});

/** Kinds whose error range grows by 2 for each failure against the same target this mission (their Retry entries). */
export const RETRY_ERROR = Object.freeze({ influence: 2, performance: 2, persuasion: 2, coercion: 2, domination: 2, slander: 2, endorsement: 2 });

/**
 * How far a kind may move a disposition: Influence and Performance no better than Supportive, Domination no better
 * than Friendly (p134, p137), Slander no worse than Hostile (p140), Endorsement no better than Supportive (p146).
 */
export const SHIFT_LIMITS = Object.freeze({
	influence: { best: "supportive" },
	endorsement: { best: "supportive" },
	performance: { best: "supportive" },
	domination: { best: "friendly" },
	slander: { worst: "hostile" }
});

/** Kinds made quickly or slowly, with the time of each (p134, p137). */
export const PACES = Object.freeze({
	influence: { quick: "1 minute", slow: "10 minutes" },
	performance: { quick: "10 minutes", slow: "1 hour" },
	domination: { quick: "1 full action", slow: "1 minute" }
});

/** PACES' times as a check's time (module/rules/checks.js checkTime), so the card can count them (F-096). */
export const PACE_TIMES = Object.freeze({
	influence: { quick: { count: 1, unit: "minute" }, slow: { count: 10, unit: "minute" } },
	performance: { quick: { count: 10, unit: "minute" }, slow: { count: 1, unit: "hour" } },
	domination: { quick: { count: 1, unit: "full" }, slow: { count: 1, unit: "minute" } }
});

const shift = (steps, lasts, extra = {}) => ({ steps, lasts, ...extra });

/**
 * What a social check's tier does (p121–141).
 * @param {string} kind A SOCIAL_CHECKS kind.
 * @param {string} tier From resultTier.
 * @param {object} [options]
 * @param {"quick"|"slow"} [options.pace="quick"]
 * @param {number} [options.tableModifier=0] Table 2.31's modifier for the roller (Persuasion, Coercion).
 * @param {boolean} [options.honorable=false] A Bribe's target made honorable (p124).
 * @returns {SocialEffect}
 */
export function socialEffect(kind, tier, { pace = "quick", tableModifier = 0, honorable = false } = {}) {
	const effect = { shifts: [], options: [], range: null, bar: null, notes: [] };
	const slow = pace === "slow";
	const won = succeeded(tier);
	// Threats lower the error range and errors raise it, against the same target (none for Influence's threat).
	const rangeOn = { threat: { value: -1, endsOn: "fail" }, error: { value: 2, endsOn: "succeed" } };
	const barFor = () => (tableModifier <= SCENE_BAR_MODIFIER ? "scene" : "mission");
	switch (kind) {
		case "deception":
			if (tier === "threat") effect.range = rangeOn.threat;
			if (tier === "criticalSuccess") effect.shifts.push(shift(1, "scene", { endsOn: "fail" }));
			if (tier === "error") effect.range = rangeOn.error;
			if (tier === "criticalFailure") effect.shifts.push(shift(-1, "scene", { endsOn: "succeed" }));
			break;
		case "influence":
		case "performance":
			if (tier === "success" || tier === "threat") effect.shifts.push(shift(1, slow ? "mission" : "scene"));
			if (tier === "threat") effect.notes.push("halfTime");
			if (tier === "criticalSuccess") {
				effect.shifts.push(shift(slow ? 2 : 1, "mission"));
				if (slow) effect.options.push({ key: "bond", dice: 3, payer: "roller", shifts: [shift(1, null)] });
			}
			if (tier === "error") effect.range = rangeOn.error;
			if (tier === "criticalFailure") {
				effect.shifts.push(shift(-1, "scene"));
				effect.options.push({ key: "dislike", dice: 2, payer: "gc", shifts: [shift(-1, "mission")] });
				effect.options.push({ key: "dislikeForGood", dice: 3, payer: "gc", shifts: [shift(-1, null)] });
			}
			break;
		case "persuasion":
			if (won) effect.notes.push(tier === "criticalSuccess" ? "twoActions" : "oneAction");
			if (tier === "threat") effect.notes.push("halfTime");
			if (tier === "error") {
				effect.range = rangeOn.error;
				effect.notes.push("informsIfQuestioned");
			}
			if (tier === "criticalFailure") {
				effect.bar = barFor();
				effect.notes.push("informsAtOnce");
			}
			break;
		case "coercion":
			// Every Coercion check worsens the target's disposition until the scene ends, and once a mission the GC may
			// make it last (p134). A critical success's lasting −2 stands in for it.
			if (tier === "criticalSuccess") {
				effect.shifts.push(shift(-2, null));
				effect.notes.push("cowed");
				effect.options.push({ key: "revenge", dice: 2, payer: "gc", shifts: [shift(-2, null)], note: "revenge" });
			} else {
				effect.shifts.push(shift(-1, "scene"));
				effect.options.push({ key: "lasting", dice: 2, payer: "gc", shifts: [shift(-1, null)], oncePerMission: true });
			}
			if (won && tier !== "criticalSuccess") effect.notes.push("oneAction");
			if (tier === "threat") effect.notes.push("halfTime");
			if (tier === "error") {
				effect.range = { value: 1, endsOn: "succeed" };
				effect.notes.push("informsIfQuestioned");
			}
			if (tier === "criticalFailure") {
				effect.bar = barFor();
				effect.notes.push("stonewalls", "informsAtOnce");
				effect.options.push({ key: "adversarial", dice: 3, payer: "gc", shifts: [], adversarial: true, note: "revenge" });
			}
			break;
		case "domination":
			if (tier === "success" || tier === "threat") {
				effect.shifts.push(slow ? shift(1, "mission", { after: -2 }) : shift(1, "scene", { after: -1 }));
			}
			if (tier === "threat") effect.range = rangeOn.threat;
			if (tier === "criticalSuccess") {
				effect.shifts.push(slow ? shift(2, "mission") : shift(1, "mission", { after: -2 }));
				if (slow) effect.options.push({ key: "dread", dice: 3, payer: "roller", shifts: [shift(1, null)] });
			}
			if (!won) effect.shifts.push(shift(-1, "mission"));
			if (tier === "error") effect.range = rangeOn.error;
			if (tier === "criticalFailure") {
				effect.options.push({ key: "grudge", dice: 2, payer: "gc", shifts: [shift(-1, null)] });
				effect.options.push({ key: "grudgeAttack", dice: 3, payer: "gc", shifts: [shift(-1, null)], note: "attacks" });
			}
			break;
		case "slander":
			if (tier === "success" || tier === "threat") effect.shifts.push(shift(-1, "mission"));
			if (tier === "threat") effect.range = rangeOn.threat;
			if (tier === "criticalSuccess") {
				effect.shifts.push(shift(-2, "mission"));
				effect.options.push({ key: "lastingGrudge", dice: 3, payer: "roller", shifts: [shift(-1, null)] });
			}
			if (tier === "error") effect.range = rangeOn.error;
			// The first target may not be slandered again this mission, by anyone (p141).
			if (tier === "criticalFailure") effect.bar = "mission";
			break;
		case "endorsement":
			// The first target's disposition toward the second (p146–147). Its threat, error and critical failure carry
			// on against the target through the check's lingering results (module/rules/check-tags.js).
			if (tier === "success" || tier === "threat") effect.shifts.push(shift(1, "mission"));
			if (tier === "criticalSuccess") {
				effect.shifts.push(shift(2, "mission"));
				effect.options.push({ key: "endorsementBond", dice: 3, payer: "roller", shifts: [shift(1, null)] });
			}
			break;
		case "harassment":
			if (tier === "threat") effect.range = rangeOn.threat;
			if (tier === "error") effect.range = rangeOn.error;
			if (tier === "criticalFailure") effect.bar = "mission";
			break;
		case "bribe":
			if (won) effect.notes.push(tier === "criticalSuccess" ? "originalCritical" : tier === "threat" ? "originalThreat" : "originalSuccess");
			if (tier === "error") effect.notes.push("tightwad");
			if (tier === "criticalFailure") effect.notes.push("miser");
			// Failing to bribe an honorable target costs a grade until the mission ends or a bribe succeeds, or for good
			// on a critical failure (p124).
			if (honorable && tier === "criticalFailure") effect.shifts.push(shift(-1, null));
			else if (honorable && !won) effect.shifts.push(shift(-1, "mission", { endsOn: "succeed" }));
			break;
		default:
			break;
	}
	return effect;
}

/**
 * Hold a shift within a kind's limits (SHIFT_LIMITS): the steps that may still be taken from a grade.
 * @param {string} kind
 * @param {string} grade
 * @param {number} steps
 * @returns {number}
 */
export function limitShift(kind, grade, steps) {
	const limits = SHIFT_LIMITS[kind];
	const index = DISPOSITION_ORDER.indexOf(dispositionOrNeutral(grade));
	if (steps > 0 && limits?.best) return Math.max(0, Math.min(steps, index - DISPOSITION_ORDER.indexOf(limits.best)));
	if (steps < 0 && limits?.worst) return Math.min(0, Math.max(steps, index - DISPOSITION_ORDER.indexOf(limits.worst)));
	return steps;
}

/**
 * Which earlier holds a new check of their kind ends (p121–141): those that end when such a check fails or succeeds.
 * @param {{check: string, endsOn?: string}[]} holds
 * @param {string} kind
 * @param {boolean} won
 * @returns {boolean[]} For each hold, whether it ends.
 */
export const endedHolds = (holds, kind, won) => holds.map((hold) => hold.check === kind && hold.endsOn === (won ? "succeed" : "fail"));

/**
 * A disposition entry with the earlier holds a new check of their kind ends let go (endedHolds), their shifts undone.
 * @param {{grade: string, holds?: object[]}} current
 * @param {string} kind
 * @param {boolean} won
 * @returns {{entry: object, ended: boolean}}
 */
export function releaseEndedHolds(current, kind, won) {
	const holds = current.holds ?? [];
	const ending = endedHolds(holds, kind, won);
	const ended = holds.filter((_, at) => ending[at]);
	// Domination's `after` lasting the mission only is undone as it ends (No Hard Feelings, p79; F-222).
	const temporary = (Math.trunc(current.temporary ?? 0) || 0) + missionAfter(ended);
	return {
		entry: { ...current, grade: releaseHolds(current.grade, ended), holds: holds.filter((_, at) => !ending[at]), ...(temporary ? { temporary } : {}) },
		ended: ending.some(Boolean)
	};
}

/**
 * Harassment's stress (p140): 1d6 + the key attribute's modifier (at least 1),
 * or 2d6 + twice it (at least 3) on a critical success.
 * @param {string} tier
 * @param {number} mod
 * @returns {{formula: string, least: number}|null}
 */
export const harassmentStress = (tier, mod) => tierStress(tier, mod);

/** Harassment's stress doesn't wear off until 3 days pass without another Harassment check against the target (p140). */
export const HARASSMENT_HOLD_SECONDS = 3 * TIME_UNITS.day;

/**
 * The least stress a harassed character can recover to.
 * @param {{stress: number, at: number}|null|undefined} record What Harassment has dealt, and when the last check was.
 * @param {number} now World time in seconds.
 * @returns {number}
 */
export function harassmentFloor(record, now) {
	if (!record?.stress || now - (record.at ?? -Infinity) >= HARASSMENT_HOLD_SECONDS) return 0;
	return record.stress;
}

/* -------------------------------------------- */
/*  Morale (Table 2.38, p149–150)                 */
/* -------------------------------------------- */

/**
 * Table 2.38's trigger events (p150): the DC and error range of the most severe one in effect. Outnumbered rows are
 * by how many opponents for each of the character's side.
 */
export const MORALE_TRIGGERS = Object.freeze({
	autofire: { dc: 15, error: 0 },
	outnumbered: { dc: 15, error: 0 },
	quarterDown: { dc: 15, error: 0 },
	outnumbered2: { dc: 20, error: 1 },
	halfDown: { dc: 20, error: 1 },
	tacticalWeapon: { dc: 20, error: 1 },
	heavyAutofire: { dc: 25, error: 2 },
	outnumbered3: { dc: 25, error: 2 },
	threeQuartersDown: { dc: 25, error: 2 },
	outnumbered4: { dc: 30, error: 3 },
	superiorDown: { dc: 30, error: 3 },
	tacticalWeapons: { dc: 30, error: 3 },
	outnumbered5: { dc: 40, error: 4 },
	suicidalOrder: { dc: 40, error: 4 },
	triumph: { dc: 40, error: 4 },
	hopeless: { dc: 50, error: 5 }
});

/** Table 2.38's outnumbered rows (p150), worst first: opponents for each of the character's side, at least. */
export const MORALE_ODDS = Object.freeze([
	{ at: 5, key: "outnumbered5" },
	{ at: 4, key: "outnumbered4" },
	{ at: 3, key: "outnumbered3" },
	{ at: 2, key: "outnumbered2" }
]);

/** Table 2.38's incapacitated rows (p150): the share of the group down, rounded down, worst first. */
export const MORALE_DOWN = Object.freeze([
	{ share: 3 / 4, key: "threeQuartersDown" },
	{ share: 1 / 2, key: "halfDown" },
	{ share: 1 / 4, key: "quarterDown" }
]);

/**
 * The trigger event a fight's numbers bring for one character (Table 2.38, p150): how badly they're outnumbered, how
 * much of their group is incapacitated (its share rounded down, and at least one), and whether their superior is
 * down. Only the most severe counts, so it's the one with the highest DC (the first such in the table on a tie).
 * @param {object} input
 * @param {number} input.odds  Their side's able characters for each able opponent (oddsFor): 0.5 is outnumbered 2 to 1,
 *   Infinity none against them.
 * @param {number} [input.groupSize=0] Everyone in their group, them included, down or not.
 * @param {number} [input.downCount=0] How many of those are incapacitated.
 * @param {boolean} [input.superiorDown=false]
 * @returns {string|null} A MORALE_TRIGGERS key, or null when nothing calls for a Morale check.
 */
export function moraleTriggerFrom({ odds, groupSize = 0, downCount = 0, superiorDown = false }) {
	const found = [];
	// Outnumbered is opponents against them: the inverse of their own side's advantage.
	const against = odds > 0 ? 1 / odds : odds === 0 ? Infinity : 0;
	if (against > 1) found.push(MORALE_ODDS.find((row) => against >= row.at - 1e-9)?.key ?? "outnumbered");
	const down = Math.max(0, Math.trunc(downCount) || 0);
	const size = Math.max(0, Math.trunc(groupSize) || 0);
	if (down > 0 && size > 0) {
		const row = MORALE_DOWN.find((entry) => down >= Math.max(1, Math.floor(size * entry.share)));
		if (row) found.push(row.key);
	}
	if (superiorDown) found.push("superiorDown");
	if (!found.length) return null;
	const order = Object.keys(MORALE_TRIGGERS);
	return found.reduce((worst, key) => {
		const a = MORALE_TRIGGERS[worst];
		const b = MORALE_TRIGGERS[key];
		return b.dc > a.dc || (b.dc === a.dc && order.indexOf(key) < order.indexOf(worst)) ? key : worst;
	});
}

/**
 * Table 2.38's most recent morale effect in the same combat or scene. The table's "withdrawal" is the two mildest
 * effects, reservation and extraction (Rally's example turns a withdrawal into a retreat, p171).
 */
export const MORALE_RECENT = Object.freeze({
	success: { dc: -5, error: 0 },
	withdrawal: { dc: 0, error: 0 },
	retreat: { dc: 5, error: 0 },
	rout: { dc: 10, error: 1 },
	surrender: { dc: 20, error: 3 }
});

/** Table 2.38's NPCs' disposition toward their leader, by grade. */
export const MORALE_LEADER = Object.freeze({
	helpful: { dc: -20, error: 0 },
	supportive: { dc: -15, error: 0 },
	friendly: { dc: -10, error: 0 },
	intrigued: { dc: -5, error: 0 },
	neutral: { dc: 0, error: 0 },
	aloof: { dc: 5, error: 1 },
	unfriendly: { dc: 10, error: 2 },
	hostile: { dc: 15, error: 3 },
	adversarial: { dc: 20, error: 4 }
});

/**
 * The morale effects (p150), by how far the check fell short: each lasts until the combat ends or a Morale check
 * succeeds. Past reservation, the character may pay `dice` action dice to take `stress` instead.
 */
export const MORALE_EFFECTS = Object.freeze([
	{ key: "reservation", upTo: 5, dice: 0, stress: "1d6" },
	{ key: "extraction", upTo: 10, dice: 1, stress: "1d6" },
	{ key: "retreat", upTo: 15, dice: 1, stress: "2d4" },
	{ key: "rout", upTo: 20, dice: 2, stress: "2d6" },
	{ key: "surrender", upTo: Infinity, dice: 3, stress: "2d6" }
]);

/** The effects' order, mildest first. */
export const MORALE_ORDER = Object.freeze(MORALE_EFFECTS.map((effect) => effect.key));

/** The effects that last, as statuses: reservation is only its stress. */
export const MORALE_STATUSES = Object.freeze(["extraction", "retreat", "rout", "surrender"]);

/**
 * The morale effect a failed Morale check brings.
 * @param {number} shortBy The DC less the result, at least 1.
 * @returns {typeof MORALE_EFFECTS[number]}
 */
export const moraleEffect = (shortBy) => MORALE_EFFECTS.find((effect) => shortBy <= effect.upTo);

/**
 * Table 2.38's and Table 2.49's name for an effect.
 * @param {string|null} key A MORALE_ORDER key, or "success".
 * @returns {string|null}
 */
export const moraleGroup = (key) => (key === "reservation" || key === "extraction" ? "withdrawal" : key ?? null);

/**
 * A Morale check's DC and error range (Table 2.38).
 * @param {object} input
 * @param {string} input.trigger A MORALE_TRIGGERS key: only the most severe event counts.
 * @param {string|null} [input.recent] The most recent morale effect this combat or scene, or "success".
 * @param {string|null} [input.leader] An NPC's disposition toward its leader.
 * @returns {{dc: number, error: number}}
 */
export function moraleDc({ trigger, recent = null, leader = null }) {
	const parts = [MORALE_TRIGGERS[trigger] ?? MORALE_TRIGGERS.outnumbered, MORALE_RECENT[moraleGroup(recent)], MORALE_LEADER[leader]].filter(Boolean);
	return parts.reduce((sum, part) => ({ dc: sum.dc + part.dc, error: sum.error + part.error }), { dc: 0, error: 0 });
}

/**
 * The effect one grade worse (Rally's critical failure, p171): a withdrawal becomes a retreat.
 * @param {string} key
 * @returns {string}
 */
export function worsenMorale(key) {
	const index = Math.max(MORALE_ORDER.indexOf("retreat") - 1, MORALE_ORDER.indexOf(key));
	return MORALE_ORDER[Math.min(MORALE_ORDER.length - 1, index + 1)];
}

/**
 * The milder of two effects, for a Rally's bonus Morale check, which can't leave the targets worse off (p171).
 * @param {string} effect
 * @param {string} current
 * @returns {string}
 */
export const milderMorale = (effect, current) => (MORALE_ORDER.indexOf(effect) <= MORALE_ORDER.indexOf(current) ? effect : current);

/* -------------------------------------------- */
/*  Rally (Table 2.49, p171)                      */
/* -------------------------------------------- */

/** Table 2.49: what the targets' morale effect adds to a Rally's DC and error range. */
export const RALLY = Object.freeze({
	withdrawal: { dc: 0, error: 0 },
	retreat: { dc: 5, error: 0 },
	rout: { dc: 10, error: 1 },
	surrender: { dc: 20, error: 3 }
});

/** A Rally's DC before its targets' effect: 10 + the crowd's skill bonus (p171). */
export const RALLY_BASE = 10;

/**
 * A Rally's DC and error range against one target (p171).
 * @param {object} input
 * @param {number} input.bonus  The crowd's skill bonus (Table 2.7), or one person's own Morale bonus.
 * @param {string} input.effect The target's morale effect.
 * @returns {{dc: number, error: number}}
 */
export function rallyDc({ bonus, effect }) {
	const row = RALLY[moraleGroup(effect)] ?? RALLY.withdrawal;
	return { dc: RALLY_BASE + (Math.trunc(bonus) || 0) + row.dc, error: row.error };
}

/**
 * What a Rally does for one target (p171): with success, a bonus Morale check whose DC drops by half the margin
 * (the whole margin on a threat); a critical success shrugs off the effect at once; a critical failure worsens it.
 * @param {string} tier
 * @param {number} margin The Rally's result less this target's DC.
 * @returns {{kind: "bonusCheck", cut: number}|{kind: "shrugOff"}|{kind: "worsen"}|{kind: "error"}|{kind: "none"}}
 */
export function rallyEffect(tier, margin) {
	if (tier === "criticalFailure") return { kind: "worsen" };
	if (tier === "criticalSuccess") return { kind: "shrugOff" };
	if (tier === "error") return { kind: "error" };
	if (margin < 0 || !succeeded(tier)) return { kind: "none" };
	return { kind: "bonusCheck", cut: tier === "threat" ? margin : Math.floor(margin / 2) };
}
