/**
 * How some weapons are handled beyond their columns (Chapter 4): launchers'
 * full-action attacks and steeper range penalty, hurled weapons readied one at
 * a time, caltrops, the vehicle-weapon qualities that change what a weapon
 * costs or where it's mounted, and the upgrades a weapon's qualities allow.
 * Pure data and functions with no Foundry dependency. Page numbers are PDF page
 * indexes (printed page + 2).
 */

import { hasQuality } from "./gear-codes.js";

/**
 * Weapons whose Standard Attack takes a full action: personal missile and
 * rocket launchers (p316–317), and the vehicle artillery guns, bombs, cannons,
 * torpedoes, missile and rocket launchers (p299–300). Vehicle flamethrowers,
 * grenade launchers and machine guns follow their personal rules.
 */
export const FULL_ACTION_WEAPONS = Object.freeze({
	categories: Object.freeze(["missileLauncher", "rocketLauncher"]),
	vehicle: Object.freeze(["artillery", "bomb", "cannon", "missileLauncher", "rocketLauncher", "torpedo"])
});

/**
 * The time an attack with a weapon takes, when the weapon sets it: a full
 * action for a launcher's or heavy vehicle weapon's Standard Attack (p299–300,
 * p316–317). Null leaves the action's own time.
 * @param {object} input
 * @param {string} input.category A key of WEAPON_CATEGORIES.
 * @param {string} [input.subCategory] A vehicle weapon's type.
 * @param {string} input.action A key of ACTIONS.
 * @returns {"full"|null}
 */
export function weaponAttackTime({ category, subCategory = "", action }) {
	if (action !== "standardAttack") return null;
	const full = category === "vehicle" ? FULL_ACTION_WEAPONS.vehicle.includes(subCategory) : FULL_ACTION_WEAPONS.categories.includes(category);
	return full ? "full" : null;
}

/**
 * Whether a vehicle weapon is fired by multi-tasking (p299, p367, p100; M121): in a chase, whoever drives or pilots has 1
 * half action a round, and fires a vehicle weapon whose attack takes a full action by multi-tasking. One that takes a
 * half action, by itself or by the pilot's own abilities (Gunnery, p53), fits the half action and is fired as usual.
 * @param {object} input
 * @param {boolean} input.piloting The attacker drives or pilots a vehicle in a chase.
 * @param {string} input.category  The weapon's category.
 * @param {string} input.time      What the attack costs: free, half, full or round.
 * @returns {boolean}
 */
export const chaseMultitask = ({ piloting, category, time }) => Boolean(piloting) && category === "vehicle" && (time === "full" || time === "round");

/**
 * A combatant's flag: the round in which they fired a vehicle weapon by multi-tasking, whose Maneuver checks of theirs
 * are multi-tasked too (p100: each check made while multi-tasking takes the penalties).
 */
export const PILOT_MULTITASK_FLAG = "pilotMultitask";

/** The range penalty per increment past the first: −2 as standard (p349), −3 for mortars and rocket launchers (p317). */
export const RANGE_STEP = Object.freeze({ standard: 2, heavy: 3 });

/**
 * The range penalty a weapon takes per increment past the first: −3 for
 * mortars and rocket launchers, a vehicle's rocket launchers among them
 * (p300, p317), −2 for everything else.
 * @param {{category?: string, subCategory?: string}} weapon
 * @returns {number}
 */
export function rangeStep({ category = "", subCategory = "" } = {}) {
	const heavy = category === "mortar" || category === "rocketLauncher" || (category === "vehicle" && subCategory === "rocketLauncher");
	return heavy ? RANGE_STEP.heavy : RANGE_STEP.standard;
}

/**
 * Hurled weapons that are readied one at a time (p306): grenades (HG) and
 * molotov cocktails and thrown bombs (MG). Each takes 1 half action to ready
 * before it's thrown, so one not in hand takes 2 half actions to throw.
 */
export const READIED_SINGLY = Object.freeze(["HG", "MG"]);

/**
 * Whether a weapon is one of those readied one at a time (p306).
 * @param {{category?: string, subCategory?: string}} system
 * @returns {boolean}
 */
export function readiedSingly(system) {
	return system?.category === "hurled" && READIED_SINGLY.includes(system.subCategory ?? "");
}

/** An item's name without the count a pick brings, "(×3)". */
export const bareName = (name) => String(name ?? "").replace(/\s*\(×\d+\)\s*$/, "");

/**
 * What's left of a stack of grenades, molotov cocktails or thrown bombs once
 * one is thrown: its new count and name, or nothing left.
 * @param {{name: string, quantity: number}} item
 * @returns {{quantity: number, name: string, gone: boolean}}
 */
export function afterThrow({ name, quantity }) {
	const left = Math.max(0, (Math.trunc(Number(quantity)) || 1) - 1);
	const bare = bareName(name);
	return { quantity: left, name: left > 1 ? `${bare} (×${left})` : bare, gone: left === 0 };
}

/**
 * Caltrops (p307): a set attacks a square, never a character. Anyone entering
 * the square makes a Reflex save or takes the damage and a Speed penalty to the
 * end of the scene. A second set in the same square adds nothing, and picking
 * up a square's caltrops takes 5 full rounds.
 */
export const CALTROPS = Object.freeze({ save: "reflex", dc: 12, damage: "1d4", types: Object.freeze(["lethal"]), speed: 5, clearRounds: 5 });

/**
 * Where gathering a square's caltrops stands (p307; M119): a full round at a time in a fight, all 5 at once outside one.
 * @param {number} spent The full rounds spent so far, this one included.
 * @returns {{spent: number, done: boolean, left: number}}
 */
export function caltropsGathered(spent) {
	const sofar = Math.max(0, Math.trunc(Number(spent) || 0));
	return sofar >= CALTROPS.clearRounds ? { spent: 0, done: true, left: 0 } : { spent: sofar, done: false, left: CALTROPS.clearRounds - sofar };
}

/**
 * A stack of thrown weapons with one more back in it (caltrops picked up, p307; M119): its count and name, as afterThrow
 * writes them.
 * @param {{name: string, quantity: number}} item
 * @returns {{quantity: number, name: string}}
 */
export function afterGather({ name, quantity }) {
	const count = Math.max(0, Math.trunc(Number(quantity)) || 0) + 1;
	const bare = bareName(name);
	return { quantity: count, name: count > 1 ? `${bare} (×${count})` : bare };
}

/**
 * Whether a thrown boomerang comes back (p307; M146): on a miss that isn't an error. A hit, an error, or a throw with
 * no result to miss by (no one targeted) leaves it where it fell.
 * @param {{success?: boolean|null, error?: boolean}} outcome An attack card's (module/rules/check-card.js cardOutcome).
 * @returns {boolean}
 */
export const boomerangReturns = (outcome) => outcome?.success === false && !outcome.error;

/**
 * Whether a boomerang that's coming back is back yet (p307; M146): it reaches the thrower's square at the end of the
 * round it was thrown in, so in a fight not before that fight's round has moved on. Thrown outside a fight, or in a fight
 * that's over or gone, it's back at once.
 * @param {{combat?: string, round?: number}} thrown The fight and round it was thrown in, as its card keeps them.
 * @param {{combat: string, round: number}|null} now That fight now, or null when it's over or gone.
 * @returns {boolean}
 */
export function boomerangBack(thrown, now) {
	if (!thrown?.combat || !now || now.combat !== thrown.combat) return true;
	return Number(now.round) > Number(thrown.round);
}

/**
 * A boomerang out of the thrower's hand once thrown (p307; M146): one of a stack leaves the stack one fewer, as a
 * grenade's does (afterThrow); the last one lies where it fell (dropped), so it can be caught or picked up again.
 * @param {{name: string, quantity: number}} item
 * @returns {{ready?: "dropped", quantity?: number, name?: string}} The item's changes.
 */
export function afterBoomerang({ name, quantity }) {
	const count = Math.trunc(Number(quantity)) || 1;
	if (count <= 1) return { ready: "dropped" };
	const left = afterThrow({ name, quantity: count });
	return { quantity: left.quantity, name: left.name };
}

/**
 * A boomerang caught as it comes back (p307; M146): a free action that puts it in hand again, or 1 back in its stack.
 * @param {{name: string, quantity: number, ready?: string}} item
 * @returns {{ready?: "drawn", quantity?: number, name?: string}} The item's changes.
 */
export function caughtBoomerang({ name, quantity, ready }) {
	if (ready === "dropped") return { ready: "drawn" };
	return afterGather({ name, quantity });
}

/** Actor flag: the scene count a character failed a save against caltrops in, which slows them to its end. */
export const CALTROPS_SPEED_FLAG = "caltropsSpeed";

/**
 * The Speed caltrops take off a character who failed their save: the penalty
 * while it's still the scene it was taken in, nothing after (p307).
 * @param {string|number|null|undefined} takenIn The scene count it was taken in.
 * @param {string|number} scene The scene count now.
 * @returns {number} Feet.
 */
export function caltropsSpeed(takenIn, scene) {
	return takenIn != null && takenIn !== "" && String(takenIn) === String(scene) ? CALTROPS.speed : 0;
}

/**
 * How a vehicle weapon with the towable or tripod-mountable quality may be
 * acquired, and the share of its base price it adds (p304).
 */
export const WEAPON_MOUNTS = Object.freeze({
	towed: Object.freeze({ quality: "TOW", percent: 25 }),
	tripod: Object.freeze({ quality: "TPD", percent: 10 })
});

/**
 * The mounts a weapon may be acquired with, by its qualities (p304).
 * @param {{code: string}[]} qualities
 * @returns {string[]} Keys of WEAPON_MOUNTS.
 */
export function mountsFor(qualities = []) {
	return Object.entries(WEAPON_MOUNTS).filter(([, mount]) => hasQuality(qualities, mount.quality)).map(([key]) => key);
}

/**
 * A price with a mount's share added, rounded up (p304): a towed weapon costs
 * 25% more, a tripod-mounted one 10%.
 * @param {number|null} price
 * @param {string} mount A key of WEAPON_MOUNTS, or "".
 * @returns {number|null}
 */
export function mountedPrice(price, mount) {
	const share = WEAPON_MOUNTS[mount]?.percent ?? 0;
	if (price == null || !Number.isFinite(Number(price)) || !share) return price;
	// Whole hundredths first, so 2 × 1.1 isn't 2.2000000000000006.
	return Math.ceil((Number(price) * (100 + share)) / 100);
}

/**
 * A street value with a mount's share added (p304), written as the table
 * writes it: "R$10,000" becomes "R$12,500". A value with no amount stays.
 * @param {string} text
 * @param {string} mount
 * @returns {string}
 */
export function mountedStreetValue(text, mount) {
	const value = String(text ?? "");
	const match = value.match(/^(\D*?)([\d,]+)(.*)$/);
	if (!match || !WEAPON_MOUNTS[mount]) return value;
	const amount = mountedPrice(Number(match[2].replace(/,/g, "")), mount);
	return `${match[1]}${amount.toLocaleString("en-US")}${match[3]}`;
}

/**
 * The hardpoints a hardpoint-mounted weapon takes on a vehicle (p303): 1, and
 * 1 more for each full reload installed with it. A cruise missile takes 2 for
 * each (p300). Null for a weapon without the quality, which hardpoints don't take.
 * @param {object} input
 * @param {{code: string}[]} input.qualities
 * @param {number} [input.reloads=0] Full reloads installed with it.
 * @param {number} [input.each=1] The hardpoints each load takes (the `hardpointsEach` effect).
 * @returns {number|null}
 */
export function hardpointsNeeded({ qualities = [], reloads = 0, each = 1 }) {
	if (!hasQuality(qualities, "HDM")) return null;
	return Math.max(1, Math.trunc(Number(each)) || 1) * (1 + Math.max(0, Math.trunc(Number(reloads)) || 0));
}

/**
 * The full reloads a weapon's ammo code comes with (p225): a magazine, belt or drum's reloads, or an internal
 * supply's loose shots in whole fills (a 4S4 launcher's 4 missiles are 1 full reload).
 * @param {{type: string, shots: number, reloads: number}|null} option module/rules/ammo.js parseAmmo's.
 * @returns {number}
 */
export function fullReloads(option) {
	if (!option) return 0;
	if (option.type !== "S") return Math.max(0, option.reloads);
	return option.shots > 0 ? Math.floor(option.reloads / option.shots) : 0;
}

/**
 * The qualities an upgrade's "Available For" requires its weapon to have:
 * "any firearm with the TBR quality" needs a threaded barrel (p304, Table 4.60).
 * @param {string} availableFor
 * @returns {string[]} Quality codes.
 */
export function qualitiesRequired(availableFor) {
	return [...String(availableFor ?? "").matchAll(/\bwith the ([A-Z]{3}) quality/g)].map((match) => match[1]);
}

/**
 * The qualities an installed upgrade needs that its weapon lacks.
 * @param {string} availableFor The upgrade's.
 * @param {{code: string}[]|string[]} qualities The weapon's, with its upgrades.
 * @returns {string[]}
 */
export function missingQualities(availableFor, qualities = []) {
	const held = new Set((qualities ?? []).map((quality) => (typeof quality === "string" ? quality : quality.code)));
	return qualitiesRequired(availableFor).filter((code) => !held.has(code));
}
