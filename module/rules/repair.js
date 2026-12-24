/**
 * Item Complexity, and the Electronics and Mechanics Repair and Sabotage checks
 * (p129–130, p143, p226). A Repair check's DC and error range are its item's
 * Complexity; Sabotage has no DC, its result instead being damage the item
 * saves against. Pure functions with no Foundry dependency. Page numbers are
 * PDF page indexes (printed page + 2).
 */

import { GEAR_TYPES } from "../config.js";
import { succeeded } from "./check-card.js";
import { damageSaveDc } from "./damage.js";
import { parseNumber } from "./gear-codes.js";
import { gearKindOf } from "./gear-kinds.js";

/**
 * Whether an item is electronic or mechanical, for which skill works on it
 * (p129, p143): gear picks and gadget Mechanisms are electronic; weapons, armor,
 * vehicles, upgrades and ammunition mechanical; a kit either. Security gear is
 * the Security skill's, so neither. Acids and explosives are Science (Chemistry)'s alone, which Mechanics leaves to it
 * (p139, p151), so they're "chemistry".
 * @param {{type: string, name?: string, system: {category?: string, gearKind?: string}}} item
 * @returns {string[]} "electronics", "mechanics", both, or "chemistry".
 */
export function itemSkills(item) {
	if (chemistryItem(item)) return ["chemistry"];
	if (item.type === "kit") return ["electronics", "mechanics"];
	if (item.type === "gear") return item.system.category === "S" ? [] : ["electronics"];
	if (item.type === "mechanism") return ["electronics"];
	return GEAR_TYPES.includes(item.type) ? ["mechanics"] : [];
}

/**
 * Whether electrical damage harms an item (p338; M150): only one repaired with the Electronics skill, which takes it as
 * lethal damage.
 * @param {{type: string, name?: string, system: {category?: string, gearKind?: string}}} item
 * @returns {boolean}
 */
export const shockedItem = (item) => itemSkills(item).includes("electronics");

/**
 * Whether Science (Chemistry) works on an item (p151): an explosive weapon or an acid.
 * @param {{type: string, name?: string, system: {category?: string, gearKind?: string}}} item
 * @returns {boolean}
 */
export function chemistryItem({ type, name = "", system = {} }) {
	if (type === "weapon") return system.category === "explosive";
	return type === "gear" && gearKindOf(system.gearKind ?? "", name).itemKind === "acid";
}

/** How far a Notice or Search check reaches to spot sabotage on someone's gear, in feet: the system's own reading. */
export const SPOT_REACH = 30;

/** The checks that may spot sabotage (p130, p143). */
export const SPOT_CHECKS = Object.freeze([{ skill: "notice", check: "awareness" }, { skill: "search", check: "perception" }]);

/**
 * An item's Complexity column as a DC and error range modifier (p226): "25/+1";
 * "13+(2×TL)/+0", which reads the Threat Level; "10 or 15/+0", whose first DC
 * is taken. An item's Complexity error range modifier changes checks made on
 * the item, never checks made with it.
 * @param {string|null|undefined} text
 * @param {number} [threatLevel=1]
 * @returns {{dc: number|null, error: number}}
 */
export function complexityOf(text, threatLevel = 1) {
	const value = String(text ?? "").replace(/[−–]/g, "-").trim();
	const slash = value.lastIndexOf("/");
	const [dcText, errorText] = slash < 0 ? [value, ""] : [value.slice(0, slash), value.slice(slash + 1)];
	const error = parseNumber(errorText) ?? 0;
	const formula = dcText.replace(/\s+/g, "").match(/^(\d+)\+\((\d+)[×x*]TL\)$/i);
	if (formula) return { dc: Number(formula[1]) + Number(formula[2]) * Math.max(0, threatLevel), error };
	const first = dcText.match(/^\s*(\d+)/);
	return { dc: first ? Number(first[1]) : null, error };
}

/**
 * What a Repair check does (p129, p143). Success fixes a broken item; a threat
 * or critical success does it in 1/2 or 1/4 of the time (at least 30 or 15
 * minutes). An error makes the item save, DC 10 + 3 a Caliber beyond the first.
 * A critical failure means it can't be repaired, or, with 3 action dice spent on
 * it, destroys it.
 * @param {string} tier The card's resultTier.
 * @param {object} [options]
 * @param {number} [options.caliber=1] The item's Caliber.
 * @param {number} [options.errorDice=0] Action dice spent activating the critical failure.
 * @returns {{fixed: boolean, time: number, minimumMinutes: number|null, saveDc: number|null, barred: boolean, destroyed: boolean}}
 */
export function repairOutcome(tier, { caliber = 1, errorDice = 0 } = {}) {
	const outcome = { fixed: false, time: 1, minimumMinutes: null, saveDc: null, barred: false, destroyed: false };
	switch (tier) {
		case "criticalSuccess": return { ...outcome, fixed: true, time: 1 / 4, minimumMinutes: 15 };
		case "threat": return { ...outcome, fixed: true, time: 1 / 2, minimumMinutes: 30 };
		case "success": return { ...outcome, fixed: true };
		case "error": return { ...outcome, saveDc: repairErrorDc(caliber) };
		case "criticalFailure": return { ...outcome, barred: true, destroyed: errorDice >= REPAIR_DESTROY_DICE };
		default: return outcome;
	}
}

/** Action dice that make a Repair check's critical failure destroy the item (p129, p143). */
export const REPAIR_DESTROY_DICE = 3;

/**
 * The Damage save a Repair error forces (p129, p143): DC 10 + 3 per Caliber beyond the first.
 * @param {number} caliber
 * @returns {number}
 */
export const repairErrorDc = (caliber) => 10 + 3 * Math.max(0, (caliber || 1) - 1);

/**
 * What a Sabotage check does to its item (p130, p143). Its result is damage the
 * item saves against (10 + half of it). Saved, the sabotage fails. Failed by up
 * to 4, it fails too, though the saboteur may leave the item broken. Failed by 5
 * or more, it takes: checks made with the item get +1 error range for every 2 it
 * failed by (at most +10), the saboteur may turn its operator's errors into
 * critical failures, and may pick a time it stops working. Either way the result
 * is the DC to notice the sabotage.
 * @param {object} input
 * @param {number} input.result The Sabotage check's result.
 * @param {number} input.save   The item's Damage save result.
 * @returns {{dc: number, failedBy: number, outcome: "saved"|"disable"|"sabotaged", error: number, spotDc: number}}
 */
export function sabotageOutcome({ result, save }) {
	const dc = damageSaveDc(result);
	const failedBy = Math.max(0, dc - save);
	const base = { dc, failedBy, spotDc: result, error: 0 };
	if (save >= dc) return { ...base, outcome: "saved" };
	if (failedBy < SABOTAGE_TAKES) return { ...base, outcome: "disable" };
	return { ...base, outcome: "sabotaged", error: Math.min(SABOTAGE_MAX_ERROR, Math.floor(failedBy / 2)) };
}

/** How much a Damage save must fail by for sabotage to take, and the most error range it adds (p130, p143). */
export const SABOTAGE_TAKES = 5;
export const SABOTAGE_MAX_ERROR = 10;

/**
 * What an item's sabotage adds to the error range of checks and attacks made
 * with it (p130, p143), until a Repair check clears it.
 * @param {{error?: number}|null|undefined} sabotage The item's `system.sabotage`.
 * @returns {number}
 */
export const sabotageError = (sabotage) => (sabotage ? Math.max(0, sabotage.error ?? 0) : 0);

/**
 * Whether a Repair check may be made on an item (p129, p143): broken, or
 * sabotaged and found, or faulty from a failed Modify or Optimize check (which
 * counts as broken though it still works, p129, p142), or it has lost a quality to
 * a critical hit, which the check restores (an ornamented weapon's, p304; M121), and
 * neither destroyed nor barred by a critical failure.
 * @param {{condition: string, sabotage?: object|null, repairBarred?: boolean, fault?: object|null, scarred?: boolean}} item
 * @returns {boolean}
 */
export function repairable({ condition, sabotage = null, repairBarred = false, fault = null, scarred = false }) {
	if (repairBarred || condition === "destroyed") return false;
	return condition === "broken" || Boolean(fault) || Boolean(sabotage?.spotted) || Boolean(scarred);
}

/**
 * Whether a Mechanics/Repair check may be made on a vehicle (p143; F-216): broken by failed Damage saves (p226), or
 * harmed by Table 4.72's results, which stay until it's repaired "as if it were broken" (p292–293), or with critical
 * hits it has taken (p296); never once destroyed, nor once a Repair check's critical failure has barred it ("Retry: Yes,
 * unless you suffer a critical failure", p143).
 * @param {{state?: string, harm?: Record<string, number|boolean>, criticalsTaken?: number, repairBarred?: boolean}} vehicle
 *   Its derived `state` (intact, broken or destroyed), its `harm`, critical hits, and whether a critical failure barred it.
 * @returns {boolean}
 */
export function vehicleRepairable({ state = "intact", harm = {}, criticalsTaken = 0, repairBarred = false }) {
	if (repairBarred || state === "destroyed") return false;
	return state === "broken" || Object.values(harm ?? {}).some((value) => (typeof value === "boolean" ? value : Number(value) > 0)) || Number(criticalsTaken) > 0;
}

/**
 * What a Disable check does to its item (p128, p141): like Sabotage it has no
 * DC, and the item saves against the result as damage. Failing, it's disabled,
 * though not broken. An error spares it the save; a critical failure can't
 * disable it, though the character's own tests say it worked.
 * @param {object} input
 * @param {string} input.tier The card's resultTier.
 * @param {number} input.result
 * @param {number|null} [input.save] The item's Damage save result, when it made one.
 * @returns {{dc: number, disabled: boolean, saves: boolean}}
 */
export function disableOutcome({ tier, result, save = null }) {
	const dc = damageSaveDc(result);
	if (tier === "error" || tier === "criticalFailure") return { dc, disabled: false, saves: false };
	return { dc, disabled: save != null && save < dc, saves: true };
}

/**
 * A Modify check's DC and error range (p129, p142): the item's or the
 * upgrade's Complexity, whichever DC and whichever error range are higher.
 * @param {{dc: number|null, error: number}} item
 * @param {{dc: number|null, error: number}} upgrade
 * @returns {{dc: number|null, error: number}}
 */
export function modifyComplexity(item, upgrade) {
	const dcs = [item?.dc, upgrade?.dc].filter((dc) => dc != null);
	return { dc: dcs.length ? Math.max(...dcs) : null, error: Math.max(item?.error ?? 0, upgrade?.error ?? 0) };
}

/** The most a Modify check's critical failure may worsen the item's error range (p129, p142). */
export const MODIFY_MAX_ERROR = 4;

/**
 * What a Modify check does (p129, p142). Success attaches the upgrade, in 1/2
 * or 1/4 of the time on a threat or critical success. An error destroys
 * materials worth half the upgrade's cost; a critical failure all of them. The
 * GC may instead spend action dice on the critical failure to worsen the item's
 * error range by as many (at most +4): it can still be used, but counts as
 * broken until repaired.
 * @param {string} tier
 * @param {object} [options]
 * @param {number} [options.errorDice=0]
 * @returns {{installed: boolean, time: number, cost: number, fault: number}}
 *   `cost` is the share of the upgrade's cost paid again; `fault` the error range the item takes.
 */
export function modifyOutcome(tier, { errorDice = 0 } = {}) {
	switch (tier) {
		case "criticalSuccess": return { installed: true, time: 1 / 4, cost: 0, fault: 0 };
		case "threat": return { installed: true, time: 1 / 2, cost: 0, fault: 0 };
		case "success": return { installed: true, time: 1, cost: 0, fault: 0 };
		case "error": return { installed: false, time: 1, cost: 1 / 2, fault: 0 };
		case "criticalFailure": return errorDice > 0
			? { installed: false, time: 1, cost: 0, fault: Math.min(MODIFY_MAX_ERROR, errorDice) }
			: { installed: false, time: 1, cost: 1, fault: 0 };
		default: return { installed: false, time: 1, cost: 0, fault: 0 };
	}
}

/**
 * What a Modify error or critical failure costs in money (p129, p142; M140): an error, half the upgrade's cost again,
 * rounded up, to go on; a critical failure, the whole cost again before a retry. Null when the upgrade has no price on
 * record (one that came as a gear pick, Q5), which leaves it to the GC.
 * @param {number|null} cost The upgrade's street value.
 * @param {number} share modifyOutcome's `cost`: 1/2 or 1.
 * @returns {number|null}
 */
export function modifyCharge(cost, share) {
	if (!Number.isFinite(cost) || cost <= 0 || !(share > 0)) return null;
	return Math.ceil(cost * share);
}

/** Optimizing never takes a Power Rating past 10 (p122, p129, p142). */
export const OPTIMIZE_MAX = 10;

/**
 * An Optimize check's DC (p122, p129, p142): 15 + the original Power Rating × 5,
 * or × 3 for the Computers check on a computer.
 * @param {number} power The item's original Power Rating.
 * @param {object} [options]
 * @param {boolean} [options.computer=false]
 * @returns {number}
 */
export const optimizeDc = (power, { computer = false } = {}) => 15 + Math.max(0, power ?? 0) * (computer ? 3 : 5);

/**
 * The Damage save an optimized item makes after each check that uses the boost,
 * and on an Optimize error (p122, p129, p142): 15 + its original Power Rating × 3.
 * @param {number} power
 * @returns {number}
 */
export const optimizeSaveDc = (power) => 15 + 3 * Math.max(0, power ?? 0);

/**
 * What an Optimize check does (p122, p129, p142). Success boosts the Power
 * Rating by 1 until the item is shut off, set back, or the scene ends. Beating
 * the DC by 10 or more, or a threat, gives one benefit: another +1, or no more
 * saves after the first it makes; a critical success both. An error makes it
 * save at once; a critical failure costs it 2 Power Rating, and though it still
 * works it counts as broken until repaired. A threat that beats the DC by 10 or more, which already has its benefit,
 * takes half the time instead (p125).
 * @param {string} tier
 * @param {object} input
 * @param {number} input.result
 * @param {number} input.dc
 * @returns {{boosted: boolean, benefits: number, save: boolean, lost: number, time: number}} `time`: the share of the
 *   usual time the check took.
 */
export function optimizeOutcome(tier, { result, dc }) {
	if (tier === "criticalFailure") return { boosted: false, benefits: 0, save: false, lost: 2, time: 1 };
	if (tier === "error") return { boosted: false, benefits: 0, save: true, lost: 0, time: 1 };
	if (!succeeded(tier)) return { boosted: false, benefits: 0, save: false, lost: 0, time: 1 };
	const wide = result - dc >= 10;
	const benefits = tier === "criticalSuccess" ? 2 : (tier === "threat" || wide) ? 1 : 0;
	return { boosted: true, benefits, save: false, lost: 0, time: tier === "threat" && wide ? 0.5 : 1 };
}

/**
 * The boost an item's Optimize check gives now (p122, p129, p142): none once
 * the scene it was made in has ended.
 * @param {{boost?: number, scene?: string}|null|undefined} optimized The item's `system.optimized`.
 * @param {string} scene The current scene's epoch.
 * @returns {number}
 */
export const optimizedBoost = (optimized, scene) => (optimized && String(optimized.scene) === String(scene) ? Math.max(0, optimized.boost ?? 0) : 0);

/**
 * A vehicle's Power Ratings (p291, p366, p368): Acceleration and Turning. It's the one kind of item with more than one,
 * so of the two only one may be optimized at any time (p129, p142). A gear item's or a computer's Power Rating column
 * holds a single rating, so that rule never binds for them.
 */
export const VEHICLE_POWER_RATINGS = Object.freeze(["acceleration", "turning"]);

/**
 * The one Power Rating of a vehicle that an Optimize check boosts now (p142), or null. The vehicle's `system.optimized`
 * names a single rating, and a new check's outcome replaces the last (p142, Retry), so two are never boosted at once.
 * @param {{rating?: string, boost?: number, scene?: string}|null|undefined} optimized
 * @param {string} scene The current scene's epoch.
 * @returns {"acceleration"|"turning"|null}
 */
export function optimizedRating(optimized, scene) {
	return optimizedBoost(optimized, scene) > 0 && VEHICLE_POWER_RATINGS.includes(optimized.rating) ? optimized.rating : null;
}

/**
 * A vehicle's two Power Ratings with an Optimize check's boost on the one it names (p142), never past 10.
 * @param {{acceleration: number, turning: number}} ratings As they stand without it.
 * @param {{rating?: string, boost?: number, scene?: string}|null|undefined} optimized
 * @param {string} scene The current scene's epoch.
 * @returns {{acceleration: number, turning: number}}
 */
export function optimizedVehicle(ratings, optimized, scene) {
	const rating = optimizedRating(optimized, scene);
	const out = { acceleration: ratings.acceleration ?? 0, turning: ratings.turning ?? 0 };
	// A rating already past 10 some other way isn't cut back.
	if (rating) out[rating] = Math.max(out[rating], Math.min(OPTIMIZE_MAX, out[rating] + optimizedBoost(optimized, scene)));
	return out;
}

/**
 * An item's Power Rating with its boost and its faults: never past 10 from a
 * boost, never below 0 from a fault.
 * @param {number|null} power The rating before either.
 * @param {object} [changes]
 * @param {number} [changes.boost=0]
 * @param {number} [changes.lost=0]
 * @returns {number|null}
 */
export function workingPower(power, { boost = 0, lost = 0 } = {}) {
	if (power == null) return null;
	const boosted = boost ? Math.min(OPTIMIZE_MAX, power + boost) : power;
	return Math.max(Math.min(0, power), boosted - Math.max(0, lost));
}

/**
 * Whether a check or attack made with an optimized item calls for its Damage save (p122, p129, p142; M141): after each
 * one made at the boosted Power Rating this scene, until a save is passed with the benefit that spares the rest.
 * @param {{boost?: number, scene?: string, noSaves?: boolean, saved?: boolean}|null|undefined} optimized The item's
 *   `system.optimized`.
 * @param {string} scene The current scene's epoch.
 * @returns {boolean}
 */
export const optimizedSaveDue = (optimized, scene) => optimizedBoost(optimized, scene) > 0 && !(optimized.noSaves && optimized.saved);

/**
 * What a failed Sabotage or Disable check gives away (p128–130, p141–143; M141). A Sabotage error is plain to any
 * opponent who next uses the item ("opponent"); a Disable error only spares the item its save, and tells no one. A
 * critical failure of either fails, and the character's own tests say it worked until an opponent uses the item or
 * the scene ends ("fooled"). Anything else tells nothing more than the GC's card.
 * @param {"sabotage"|"disable"} kind
 * @param {string|null} tier
 * @returns {"opponent"|"fooled"|null}
 */
export function tamperTell(kind, tier) {
	if (tier === "criticalFailure") return "fooled";
	if (tier === "error" && kind === "sabotage") return "opponent";
	return null;
}
