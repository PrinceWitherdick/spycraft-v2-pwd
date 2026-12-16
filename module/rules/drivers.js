/**
 * Drivers, mounts and familiar vehicles (M76): the Wheelman's Vehicle Familiarity and what it opens (p53–54), Rough
 * Riding's off-road travel (Scout, Wheelman; p46, p53), and the Chase feats that change how a vehicle or mount is
 * driven: Bail Out!, Mount Up, One Hand on the Wheel and Simulator Jockey (p193–195). Pure functions with no Foundry
 * dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { hasQuality } from "./gear-codes.js";
import { wholeNumber } from "./modifiers.js";

// ---------- Vehicle Familiarity (p53) ----------

/** The actor flag holding the vehicles and mounts a Wheelman picked as familiar, and the mission they were picked in. */
export const FAMILIAR_PICKS_FLAG = "familiarVehicles";

/**
 * How many vehicles or mounts a character may be familiar with at once, by Vehicle Familiarity's stage: 1, a second
 * from stage III (Level 12) and a third from stage V (Level 20).
 * @param {number} stage The ability's numeral, 1 to 5.
 * @returns {number}
 */
export const familiarLimit = (stage) => (stage >= 5 ? 3 : stage >= 3 ? 2 : 1);

/** The flag on a vehicle holding the seconds each character has operated it, by UUID (p53; M126). */
export const OPERATED_FLAG = "operated";

/**
 * The hours a character must have operated a mission-gear vehicle or mount before picking it as familiar (p53; M126):
 * twice the highest Caliber of it and its installed weapons and gadgets; half that, rounded down, from Vehicle
 * Familiarity II; 1 hour from IV. Lifestyle vehicles and those chosen with Favored Gear need none.
 * @param {{caliber: number, stage?: number}} input
 * @returns {number}
 */
export function familiarHoursNeeded({ caliber, stage = 1 }) {
	const base = 2 * wholeNumber(caliber, { min: 1 });
	if (stage >= 4) return 1;
	return stage >= 2 ? Math.floor(base / 2) : base;
}

/**
 * Add time a character spent at the controls to a vehicle's record.
 * @param {Record<string, number>|undefined} stored Seconds by operatorKey.
 * @param {string} driver
 * @param {number} seconds
 * @returns {Record<string, number>}
 */
export const addOperated = (stored, driver, seconds) => ({ ...(stored ?? {}), [operatorKey(driver)]: (Number(stored?.[operatorKey(driver)]) || 0) + Math.max(0, Number(seconds) || 0) });

/**
 * A driver's key in a vehicle's record: their UUID without its dots, which a flag would read as nesting.
 * @param {string} uuid
 * @returns {string}
 */
export const operatorKey = (uuid) => String(uuid ?? "").replaceAll(".", "_");

/**
 * @typedef {object} FamiliarPicks
 * @property {string} mission The mission count they were picked in.
 * @property {string[]} vehicles Their UUIDs, the oldest first.
 */

/**
 * The vehicles picked as familiar this mission: a pick from an earlier mission has lapsed, since the choice is made at
 * the start of each mission.
 * @param {FamiliarPicks|null|undefined} picks
 * @param {string} mission
 * @returns {string[]}
 */
export const familiarThisMission = (picks, mission) => (picks?.mission === mission ? [...(picks.vehicles ?? [])] : []);

/**
 * The picks after choosing a vehicle as familiar. One already picked changes nothing; past the stage's limit, the
 * oldest pick gives way to it ("only 1 specific vehicle or mount at a time").
 * @param {FamiliarPicks|null|undefined} picks
 * @param {string} vehicle Its UUID.
 * @param {string} mission
 * @param {number} limit familiarLimit's.
 * @returns {{picks: FamiliarPicks, dropped: string[], added: boolean}}
 */
export function pickFamiliar(picks, vehicle, mission, limit) {
	const current = familiarThisMission(picks, mission);
	if (current.includes(vehicle)) return { picks: { mission, vehicles: current }, dropped: [], added: false };
	const vehicles = [...current, vehicle];
	const dropped = vehicles.splice(0, Math.max(0, vehicles.length - Math.max(1, limit)));
	return { picks: { mission, vehicles }, dropped, added: true };
}

/**
 * Whether the picks name a vehicle this mission, by any of the UUIDs it goes by (an unlinked token's own, and the
 * world actor it was made from).
 * @param {FamiliarPicks|null|undefined} picks
 * @param {string} mission
 * @param {string[]} uuids
 * @returns {boolean}
 */
export function isFamiliar(picks, mission, uuids) {
	const current = familiarThisMission(picks, mission);
	return uuids.some((uuid) => uuid && current.includes(uuid));
}

/**
 * The bonus a vehicle gains to Defense and Damage saves from those familiar with it: the best one, since bonuses of one
 * ability don't add up.
 * @param {number[]} bonuses Each familiar character's Vehicle Familiarity bonus.
 * @returns {number}
 */
export const familiarBonus = (bonuses) => Math.max(0, ...bonuses.map((bonus) => Math.trunc(Number(bonus) || 0)));

// ---------- Rough Riding (p46, p53) ----------

/**
 * A vehicle's qualities as Table 4.76 reads them under a driver with Rough Riding: the off-road quality added when the
 * driver's Rough Riding covers its category (the Scout's any ground vehicle, the Wheelman's mounts too). A tracked
 * vehicle reads its own column already.
 * @param {{code: string, param?: string}[]} qualities
 * @param {string} vehicleType
 * @param {string[]|null|undefined} types The categories the driver's Rough Riding covers.
 * @returns {{code: string, param?: string}[]}
 */
export function roughRidden(qualities, vehicleType, types) {
	if (!(types ?? []).includes(vehicleType) || hasQuality(qualities, "ORD") || hasQuality(qualities, "TRK")) return qualities;
	return [...qualities, { code: "ORD" }];
}

// ---------- Mount Up (p194) ----------

/**
 * A ridden mount's Defense under Mount Up: the rider's own when it's higher.
 * @param {number} mount The mount's Defense as it stands.
 * @param {number|null|undefined} rider The rider's Defense, or null without Mount Up.
 * @returns {number}
 */
export const mountDefense = (mount, rider) => (Number.isFinite(rider) ? Math.max(mount, rider) : mount);

// ---------- Simulator Jockey (p195) ----------

/**
 * Whether operating a drone keeps a character from Regrouping: it does (the drone quality, p294), unless they handle
 * drones as if they were in them (Simulator Jockey: "you may take the Regroup action while operating a drone", p195).
 * @param {object} input
 * @param {boolean} input.drone They operate a drone.
 * @param {boolean} [input.droneControl=false] They hold Simulator Jockey.
 * @returns {boolean}
 */
export const droneBarsRegroup = ({ drone, droneControl = false }) => Boolean(drone) && !droneControl;

// ---------- Bail Out! (p193) ----------

/** The Prey's chase Strategy Bail Out! opens at any time. */
export const BAIL_OUT_STRATEGY = "longGone";

/**
 * A chase Prey's Strategies under Bail Out!: Long Gone may be attempted whatever its requirements. One opened this way
 * is marked `bailOut`, and `opened` by it, since choosing it means a crash at the end of the round (the card says so,
 * F-088).
 * @param {{strategy: {key: string}, met: boolean|null}[]} options
 * @param {object} input
 * @param {string} input.type The conflict's type.
 * @param {string} input.role The side's role.
 * @param {boolean} input.bailOut The side's roller holds Bail Out!.
 * @returns {{strategy: {key: string}, met: boolean|null, bailOut?: boolean, opened?: string}[]}
 */
export function bailOutOptions(options, { type, role, bailOut }) {
	if (type !== "chase" || role !== "prey" || !bailOut) return options;
	return options.map((option) => (option.strategy.key === BAIL_OUT_STRATEGY && option.met === false ? { ...option, met: true, bailOut: true, opened: "bailOut" } : option));
}

/**
 * The sides of a chase that chose Long Gone through Bail Out! this round, and so crash as it ends.
 * @param {{round: number, bailingOut?: Record<string, number>}} conflict
 * @returns {string[]}
 */
export const bailingOutSides = (conflict) => Object.entries(conflict?.bailingOut ?? {})
	.filter(([, round]) => round === conflict.round).map(([side]) => side);
