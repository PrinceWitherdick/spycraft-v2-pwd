/**
 * Spare keys and long jumps (M99): a vehicle's jump off a ramp and Get Radical!'s longer one (p127, p194), and the
 * Wheelman's Spare Keys (p54). It's All Relative's eased focus costs (p83) are in module/rules/checks.js focusRanks.
 * Pure functions with no Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { pickFamiliar, familiarThisMission } from "./drivers.js";
import { fittedToVehicle } from "./vehicles.js";
import { wholeNumber } from "./modifiers.js";

// ---------- Jumping a vehicle (p127) ----------

/** Table 2.28's stunt rows that are jumps, and whether the vehicle went straight for the whole round before. */
export const JUMP_ROWS = Object.freeze({ jumpStraight: true, jumpTurning: false });

/** The flag on a vehicle pick traded in from the agent's own gear, back at the mission's end: {mission} (p54; M126). */
export const TRADED_FLAG = "tradedIn";

/** The flag on an agent naming the vehicle a Trade-In brought, which they're familiar with: {name, mission}. */
export const TRADE_IN_FAMILIAR = "tradeInFamiliar";

/** Trade-In's hours until the replacement is ready (Wheelman, p54; M126). */
export const TRADE_IN_HOURS = 1;

/** The pick sources a traded-in vehicle comes back from at the mission's end: an agent's own (p54). */
export const TRADE_IN_KEPT = Object.freeze(["possession", "lifestyle"]);

/**
 * The vehicles a Trade-In may bring (p54): those costing no more picks than the one handed back, read as no higher a
 * Caliber, since a vehicle pick is one pick of its Caliber.
 * @param {{caliber?: number}[]} entries
 * @param {number} caliber The traded-in vehicle's.
 * @returns {object[]}
 */
export function tradeInChoices(entries, caliber) {
	const most = wholeNumber(caliber, { min: 1 });
	return (entries ?? []).filter((entry) => (Math.trunc(Number(entry.caliber)) || 1) <= most);
}

/**
 * The jump row a Maneuver check's table picks name, if any.
 * @param {{group: string, row: string}[]|null|undefined} picks
 * @returns {"jumpStraight"|"jumpTurning"|null}
 */
export function jumpRow(picks) {
	const row = (picks ?? []).find((pick) => pick?.group === "stunt" && pick.row in JUMP_ROWS)?.row;
	return row ?? null;
}

/**
 * How far a vehicle clears with a successful jump (p127): after a whole round in a straight line, 1/5 of its Speed
 * plus 1/10 for every 3 the check beat the DC by; otherwise 1/10 plus 1/10 for every 5. Each part is rounded up. Get
 * Radical! adds half again, rounded up (p194).
 * @param {object} input
 * @param {number} input.speed Its current Speed (MPH).
 * @param {boolean} input.straight It went straight for the whole round before the jump.
 * @param {number} input.margin The check's result less the DC.
 * @param {number} [input.bonus=0] The percentage the distance grows by (Get Radical!'s 50).
 * @returns {number} Feet, or 0 for a failed check or a vehicle standing still.
 */
export function vehicleJumpFeet({ speed, straight, margin, bonus = 0 }) {
	const mph = Math.max(0, Number(speed) || 0);
	if (!mph || !(margin >= 0)) return 0;
	const tenth = Math.ceil(mph / 10);
	const feet = (straight ? Math.ceil(mph / 5) : tenth) + Math.floor(margin / (straight ? 3 : 5)) * tenth;
	return Math.ceil(feet * (100 + Math.max(0, Number(bonus) || 0)) / 100);
}

// ---------- Spare Keys (p54) ----------

/**
 * The vehicle data a replacement drops from the one it replaces: who's aboard, where it was going and what had
 * happened to it, the critical hits that cost it qualities and the hours it had travelled among them (p296; M121).
 * "An identical replacement" is the vehicle as it was made.
 */
export const FRESH_VEHICLE = Object.freeze({
	driver: "", occupants: [], cargoAboard: "", moving: false, speed: null, fuelUsed: 0, failedSaves: 0,
	harm: { acceleration: 0, turning: 0, engine: 0, fuel: 0, lift: 0, tires: 0, flooded: 0, rotors: false },
	onFire: false, countermeasures: "", boost: 0, boostEmpty: false, jamming: false, redundantSpent: [],
	criticalsTaken: 0, travelSeconds: 0
});

/**
 * A vehicle's data as its identical replacement: as made, with no one aboard, and what's fitted to it (its upgrades and
 * Mechanisms) whole again, the Damage saves a weapon/gear result made them fail forgotten (p293). The cargo stowed in
 * the lost one isn't part of the vehicle, and goes with it, as its typed cargo does (M121). The system's flags (another
 * Wheelman's improvements, a familiarity) stay with the one lost.
 * @param {object} data The lost vehicle's data (Actor#toObject).
 * @param {string} systemId
 * @returns {object} New data without an id.
 */
export function replacementData(data, systemId) {
	const { _id, folder: _folder, sort: _sort, _stats, ...rest } = data ?? {};
	const flags = { ...(rest.flags ?? {}) };
	delete flags[systemId];
	return {
		...rest,
		system: { ...(rest.system ?? {}), ...structuredClone(FRESH_VEHICLE) },
		items: (rest.items ?? []).filter(fittedToVehicle).map(({ _id: _itemId, ...item }) => ({
			...item,
			...(item.system ? {
				system: {
					...item.system,
					...("condition" in item.system ? { condition: "intact" } : {}),
					...("failedSaves" in item.system ? { failedSaves: 0 } : {})
				}
			} : {})
		})),
		effects: [],
		flags
	};
}

/**
 * The familiar picks once a replacement has come (p54): it takes the lost vehicle's place, or with the lost one picked
 * no longer (another pick took its place since), joins them as a new pick would.
 * @param {import("./drivers.js").FamiliarPicks|null|undefined} picks
 * @param {object} input
 * @param {string} input.mission
 * @param {string} input.replaces The lost vehicle's UUID.
 * @param {string} input.made The replacement's.
 * @param {number} input.limit familiarLimit's.
 * @returns {import("./drivers.js").FamiliarPicks}
 */
export function swapFamiliar(picks, { mission, replaces, made, limit }) {
	const current = familiarThisMission(picks, mission);
	if (current.includes(replaces)) return { mission, vehicles: current.map((uuid) => (uuid === replaces ? made : uuid)) };
	return pickFamiliar(picks, made, mission, limit).picks;
}
