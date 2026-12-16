import { projectInvestment, INVESTMENT_SIZE_MULTIPLIERS } from "./check-fields.js";
import { gearKindOf } from "./gear-kinds.js";
import { INVESTMENT_STEP, MAX_CHALLENGES } from "./inventions.js";
import { complexityOf } from "./repair.js";

/**
 * Building an item as a Complex Task: Electronics and Mechanics Build (p128, p141), Science (Fabrication) for weapons,
 * weapon upgrades, armor and ammunition (p154), Science (Programming) for software (p157), and Science
 * (Super-Science) for gadgets (p157). An item takes 2 Challenges a Caliber, each at its Complexity's DC and error
 * range, and each Challenge spends the Project Investment its Complexity sets on Table 2.8. Pure functions with no
 * Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

/**
 * The checks that build items, by "skill.check": the Project Investment each pays (Table 2.8, p104), whether it
 * spends money, and its page. Fabrication builds by the Mechanics Build check's rules (p154), so its investment is
 * Build's; Programming follows Build too but costs nothing but time (p157). Chemistry builds acids and explosives by the
 * same Mechanics rules (p151), so its investment is Build's as well.
 */
export const BUILD_CHECKS = Object.freeze({
	"electronics.build": { level: "medium", money: true, page: 128 },
	"mechanics.build": { level: "medium", money: true, page: 141 },
	"science.chemistry": { level: "medium", money: true, page: 151 },
	"science.fabrication": { level: "medium", money: true, page: 154 },
	"science.programming": { level: "medium", money: false, page: 157 },
	"science.superScience": { level: "high", money: true, page: 157, gadget: true }
});

/** A Super-Science check's base DC (p157). Each step of more time and money takes INVESTMENT_STEP off, never below this. */
export const SUPER_SCIENCE_DC = 20;

/** A Build or Fabrication threat gives back half the Challenge's money, rounded down, at least this (p128, p141). */
export const BUILD_REFUND_MINIMUM = 50;

/** A Programming threat halves the Challenge's time, to at least 1 hour; an error doubles it (p157). */
export const PROGRAMMING_TIME = Object.freeze({ threat: 0.5, error: 2, minimum: { count: 1, unit: "hour" } });

/** A Super-Science threat halves the Challenge's time, rounded up, to at least 1 week (p157). */
export const SUPER_SCIENCE_TIME = Object.freeze({ threat: 0.5, minimum: { count: 1, unit: "week" } });

/** A Super-Science error's explosion: 1d6 explosive damage a Challenge completed, blast increment 1 (p157). */
export const SUPER_SCIENCE_BLAST = Object.freeze({ die: "d6", increment: 1 });

/**
 * @typedef {object} BuildEntry An item as the catalog lists it: its type, name and system data.
 * @property {string} type
 * @property {string} [name]
 * @property {object} [system]
 */

/**
 * The checks that may build an item (p128, p141, p151, p154, p157). Weapons, weapon and armor upgrades, armor and
 * ammunition are Fabrication's, but explosives and acids are Chemistry's; software is Programming's and Mechanisms
 * Super-Science's; vehicles are Mechanics'. Electronic gear is Electronics'. Security and Tradecraft gear, and kits,
 * may be electronic or mechanical, so either Build check serves. Resource picks, and vehicle upgrades (Modify's, not
 * Build's), are never built.
 * @param {BuildEntry} entry
 * @returns {string[]} BUILD_CHECKS keys.
 */
export function buildChecksFor({ type, name = "", system = {} }) {
	switch (type) {
		case "mechanism": return ["science.superScience"];
		case "weapon": return system.category === "explosive" ? ["science.chemistry"] : ["science.fabrication"];
		case "armor":
		case "ammunition": return ["science.fabrication"];
		case "upgrade": return ["weapon", "armor"].includes(system.target || "weapon") ? ["science.fabrication"] : [];
		case "vehicle": return ["mechanics.build"];
		case "kit": return ["electronics.build", "mechanics.build"];
		case "gear": {
			const kind = gearKindOf(system.gearKind ?? "", name);
			if (kind.software) return ["science.programming"];
			if (kind.itemKind === "acid") return ["science.chemistry"];
			if (system.category === "R" || kind.resourceKind) return [];
			if (system.category === "E" || kind.computer || kind.jammer) return ["electronics.build"];
			return ["electronics.build", "mechanics.build"];
		}
		default: return [];
	}
}


/**
 * The Size a build's investment counts (p103): Large or bigger multiplies it; anything smaller counts as Medium.
 * @param {string} size A SIZES letter.
 * @returns {string} A key of INVESTMENT_SIZE_MULTIPLIERS, or "M".
 */
export const investmentSize = (size) => (size in INVESTMENT_SIZE_MULTIPLIERS ? size : "M");

/**
 * How many Challenges an item takes: twice its Caliber (p128, p141, p157). An item with no Caliber, such as an
 * upgrade or ammunition, takes 1, the fewest the book allows.
 * @param {number} caliber
 * @returns {number}
 */
export const buildChallenges = (caliber) => Math.max(1, 2 * (Math.trunc(Number(caliber)) || 0));

/**
 * A gadget's numbers from its Mechanisms (p157, p280): its Complexity is the highest DC and the highest error range of
 * any of them, and its Challenges add up, twice each Mechanism's Caliber.
 * @param {{complexity: string, caliber: number}[]} mechanisms
 * @param {number} [threatLevel=1]
 * @returns {{complexity: string, challenges: number}|{refused: "noMechanisms"}} The complexity has no DC when none of
 *   its Mechanisms prints one.
 */
export function gadgetBuild(mechanisms, threatLevel = 1) {
	if (!mechanisms?.length) return { refused: "noMechanisms" };
	let dc = null;
	let error = 0;
	let challenges = 0;
	for (const mechanism of mechanisms) {
		const parts = complexityOf(mechanism.complexity, threatLevel);
		if (parts.dc != null) dc = Math.max(dc ?? 0, parts.dc);
		error = Math.max(error, parts.error);
		challenges += buildChallenges(mechanism.caliber);
	}
	return { complexity: `${dc ?? ""}/+${error}`, challenges };
}

/**
 * @typedef {object} BuildTask
 * @property {number} dc          Each Challenge's DC, Size included.
 * @property {number} error       What the Complexity adds to each Challenge's error range.
 * @property {number} challenges
 * @property {number} cost        Money spent on each Challenge.
 * @property {{formula: string, unit: string}} time Time spent on each Challenge.
 * @property {number} multiplier  What Size and more investment multiply the time and money by.
 * @property {string} level       Table 2.8's column.
 * @property {number} tableDc     The DC Table 2.8 is read at.
 * @property {number} [powerCut] How much lower Master Key counted software's Power Rating for the DC, when it lowered it (p38).
 */

/**
 * An item's build as a Complex Task (p101, p103–104, p128, p141, p154, p157). Each Challenge is at the item's
 * Complexity DC, with its error range added. Large or bigger multiplies the DC, time and money (p103). A Super-Science
 * check starts at DC 20, and each step of more time and money (each a further multiple of the first) takes 5 off the
 * DC and 1 off the error range, never below DC 20 nor the check's own error range; Table 2.8 is read at the DC before
 * the steps (p157's example).
 * @param {object} input
 * @param {string} input.check        A key of BUILD_CHECKS.
 * @param {string} input.complexity   The item's, as printed: "25/+1".
 * @param {number} [input.caliber=0]
 * @param {number} [input.challenges] A gadget's, from gadgetBuild; else the Caliber's.
 * @param {string} [input.size="M"]   A SIZES letter.
 * @param {number} [input.steps=0]    Super-Science's extra investment.
 * @param {number} [input.threatLevel=1] For a Complexity that reads it.
 * @param {number|null} [input.power=null] Software's Power Rating, its lowest where the pick spans a range.
 * @param {number} [input.powerCut=0] How much lower the programmer counts software's Power Rating for the DC (Master Key,
 *   p38; F-278): each Challenge is at the DC of software that much lower (softwareDc), never above its own. Only the DC:
 *   Table 2.8's time is read at the printed one, and the error range stays.
 * @returns {BuildTask|{refused: "check"|"noComplexity"|"tooMany"}}
 */
export function buildTask({ check, complexity, caliber = 0, challenges, size = "M", steps = 0, threatLevel = 1, power = null, powerCut = 0 }) {
	const rules = BUILD_CHECKS[check];
	if (!rules) return { refused: "check" };
	const parts = complexityOf(complexity, threatLevel);
	if (parts.dc == null && !rules.gadget) return { refused: "noComplexity" };
	const count = challenges ?? buildChallenges(caliber);
	if (count > MAX_CHALLENGES) return { refused: "tooMany" };
	let dc = parts.dc ?? SUPER_SCIENCE_DC;
	let error = parts.error;
	let factor = 1;
	if (rules.gadget) {
		dc = Math.max(SUPER_SCIENCE_DC, dc);
		const extra = Math.max(0, Math.trunc(Number(steps)) || 0);
		factor = extra + 1;
		error = Math.max(Math.min(error, 0), error + extra * INVESTMENT_STEP.error);
		const tableDc = dc;
		dc = Math.max(Math.min(dc, SUPER_SCIENCE_DC), dc + extra * INVESTMENT_STEP.dc);
		return withInvestment({ rules, dc, tableDc, error, count, size, factor });
	}
	const cut = check === "science.programming" && Number.isFinite(power) && powerCut > 0 ? Math.min(dc, softwareDc(power - powerCut)) : dc;
	return { ...withInvestment({ rules, dc: cut, tableDc: dc, error, count, size, factor }), ...(cut < dc ? { powerCut } : {}) };
}

/**
 * Software's DC by its Power Rating, as the gear tables give computer software's Complexity (p228): 5 + 5 a Power
 * Rating (Power Rating 1, DC 10; 8, DC 45), at least DC 5.
 * @param {number} power
 * @returns {number}
 */
export const softwareDc = (power) => 5 + 5 * Math.max(0, Math.trunc(Number(power)) || 0);

/**
 * The lowest Power Rating a printed one names ("1–2" is 1), or null for none.
 * @param {string|number} rating
 * @returns {number|null}
 */
export function lowestPower(rating) {
	const found = String(rating ?? "").match(/\d+/);
	return found ? Number(found[0]) : null;
}

/**
 * A build's numbers with Table 2.8's time and money.
 * @returns {BuildTask}
 */
function withInvestment({ rules, dc, tableDc, error, count, size, factor }) {
	const base = projectInvestment({ dc: tableDc, level: rules.level });
	const sized = INVESTMENT_SIZE_MULTIPLIERS[investmentSize(size)] ?? 1;
	const multiplier = sized * factor;
	return {
		dc: dc * sized,
		error,
		challenges: count,
		cost: rules.money ? base.cost * multiplier : 0,
		time: { formula: multiplier > 1 ? `(${base.time.formula}) * ${multiplier}` : base.time.formula, unit: base.time.unit },
		multiplier,
		level: rules.level,
		tableDc
	};
}

/**
 * What a Challenge's threat gives back: half the money spent on it, rounded down, at least $50 (p128, p141).
 * @param {number} invested
 * @returns {number}
 */
export const buildRefund = (invested) => (invested > 0 ? Math.max(BUILD_REFUND_MINIMUM, Math.floor(invested / 2)) : 0);

/**
 * What a Challenge's error costs to go on: half the money spent on it again, rounded up (p128, p141).
 * @param {number} invested
 * @returns {number}
 */
export const buildErrorCost = (invested) => Math.ceil(Math.max(0, invested) / 2);

/**
 * @typedef {object} BuildOutcome What a Challenge's threat or error does beyond the Complex Task's count.
 * @property {number} refund      Money back.
 * @property {number} extraCost   Money to pay to go on.
 * @property {number|null} timeFactor What the Challenge's time is multiplied by.
 * @property {{count: number, unit: string}|null} minimumTime
 * @property {boolean} roundUp    The halved time rounds up, not down.
 * @property {string|null} blast  An explosion's damage dice, at the builder.
 */

/**
 * What a Challenge's tier does (p128, p141, p154, p157): Build and Fabrication give money back on a threat and cost
 * more on an error; Programming's threat halves the time and its error doubles it; Super-Science's threat halves the
 * time, and its error blows up, 1d6 a Challenge completed. Critical successes and failures move the task's count.
 * @param {string} check A key of BUILD_CHECKS.
 * @param {string} tier  The card's resultTier.
 * @param {object} [options]
 * @param {number} [options.invested=0] Money spent on the Challenge.
 * @param {number} [options.done=0]     Challenges completed.
 * @returns {BuildOutcome}
 */
export function buildOutcome(check, tier, { invested = 0, done = 0 } = {}) {
	const outcome = { refund: 0, extraCost: 0, timeFactor: null, minimumTime: null, roundUp: false, blast: null };
	if (check === "science.programming") {
		if (tier === "threat") return { ...outcome, timeFactor: PROGRAMMING_TIME.threat, minimumTime: PROGRAMMING_TIME.minimum };
		if (tier === "error") return { ...outcome, timeFactor: PROGRAMMING_TIME.error };
		return outcome;
	}
	if (check === "science.superScience") {
		if (tier === "threat") return { ...outcome, timeFactor: SUPER_SCIENCE_TIME.threat, minimumTime: SUPER_SCIENCE_TIME.minimum, roundUp: true };
		if (tier === "error") {
			const count = Math.max(0, Math.trunc(done) || 0);
			return { ...outcome, blast: count ? `${count}${SUPER_SCIENCE_BLAST.die}` : null };
		}
		return outcome;
	}
	if (tier === "threat") return { ...outcome, refund: buildRefund(invested) };
	if (tier === "error") return { ...outcome, extraCost: buildErrorCost(invested) };
	return outcome;
}

/**
 * Whether a failed build hurts its maker: a Fabrication critical failure that undoes the count below 0 makes the
 * weapon go off or slip, dealing its full damage; armor and ammunition do no harm (p154).
 * @param {string} check
 * @param {string} type The item's type.
 * @returns {boolean}
 */
export const fabricationMishap = (check, type) => check === "science.fabrication" && type === "weapon";

/**
 * What a failed Chemistry build does to its maker (p151–152): a critical failure that undoes the count below 0 spills
 * the acid or sets the explosive off on them, with its full effect.
 * @param {string} check
 * @param {BuildEntry} entry The item being built.
 * @returns {"blast"|"acid"|null}
 */
export function chemistryMishap(check, { type, name = "", system = {} } = {}) {
	if (check !== "science.chemistry") return null;
	if (type === "weapon" && system.category === "explosive") return "blast";
	if (type === "gear" && gearKindOf(system.gearKind ?? "", name).itemKind === "acid") return "acid";
	return null;
}
