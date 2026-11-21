/**
 * Vehicle damage (p291–293). Each time a vehicle suffers a critical hit, the
 * attacker rolls 1d20 on Table 4.72 for its category; a result that can't be
 * applied is rolled again. The vehicle suffers the effect once per Damage
 * save the hit made it fail, and never more than one result per attack. A
 * vehicle Called Shot picks the result instead, and its failed saves then do
 * nothing else. Lost Ratings, MPH, fuel and Lift are stored as damage taken
 * (`harm`), and the vehicle's numbers are worked out from its printed ones.
 * Pure functions with no Foundry dependency. Page numbers are PDF page
 * indexes (printed page + 2).
 */

import { damageSaveDc } from "./damage.js";
import { plain } from "./gear-codes.js";
import { rangeHours } from "./vehicles.js";
import { wholeNumber } from "./modifiers.js";

/** Table 4.72's results. */
export const VEHICLE_DAMAGE_RESULTS = Object.freeze([
	"animal", "cargo", "controls", "engine", "flotation", "fuel", "lift", "occupant", "rotors", "traction", "gear"
]);

/** The table's abbreviations. */
const CODES = Object.freeze({
	Animal: "animal", Cargo: "cargo", Cont: "controls", Eng: "engine", Flot: "flotation", Fuel: "fuel",
	Lift: "lift", Occ: "occupant", Rotors: "rotors", Tract: "traction", "W/G": "gear"
});

/** Table 4.72's columns, in the book's order, as VEHICLE_TYPES keys (module/config.js). */
const COLUMNS = Object.freeze([
	"personalGround", "standardGround", "heavyGround", "mount", "personalAir", "performanceAir",
	"serviceAir", "rotaryWing", "personalWater", "standardWater", "ship", "submarine"
]);

/** Table 4.72, row by row for 1–20 (p292): PGV SGV HGV M/AD PSA PFA SVA RWA PSW STW SHP SUB. */
const ROWS = Object.freeze([
	"Cargo Cargo Cargo Animal Cargo Cargo Cargo Cargo Cargo Cargo Cargo Cargo",
	"Cont Cargo Cargo Animal Cont Cont Cargo Cargo Cont Cargo Cargo Cont",
	"Cont Cargo Cont Animal Cont Cont Cargo Cargo Cont Cargo Cargo Cont",
	"Cont Cont Cont Animal Cont Cont Cargo Cont Cont Cont Cargo Eng",
	"Cont Cont Cont Cargo Eng Cont Cont Cont Cont Cont Cont Eng",
	"Eng Cont Eng Cargo Eng Eng Cont Cont Eng Cont Cont Eng",
	"Eng Eng Eng Cargo Eng Eng Eng Cont Eng Eng Eng Flot",
	"Eng Eng Eng Cargo Fuel Eng Eng Eng Eng Eng Eng Flot",
	"Fuel Eng Fuel Cont Fuel Eng Eng Eng Flot Eng Flot Flot",
	"Fuel Fuel Fuel Occ Lift Fuel Fuel Eng Flot Flot Flot Flot",
	"Occ Fuel Fuel Occ Lift Fuel Fuel Fuel Flot Flot Flot Flot",
	"Occ Occ Occ Occ Lift Fuel Fuel Fuel Fuel Flot Fuel Flot",
	"Occ Occ Occ Occ Lift Lift Lift Fuel Fuel Fuel Fuel Fuel",
	"Occ Occ Tract Tract Occ Lift Lift Occ Occ Fuel Occ Fuel",
	"Occ Tract Tract Tract Occ Lift Lift Occ Occ Occ Occ Occ",
	"Tract Tract Tract Tract Occ Occ Occ Occ Occ Occ Occ Occ",
	"Tract Tract W/G W/G Occ Occ Occ Rotors Occ Occ W/G Occ",
	"Tract W/G W/G W/G Occ W/G Occ W/G Occ W/G W/G W/G",
	"W/G W/G W/G W/G W/G W/G W/G W/G W/G W/G W/G W/G",
	"W/G W/G W/G W/G W/G W/G W/G W/G W/G W/G W/G W/G"
]);

/** Table 4.72 by vehicle category: the result for each roll of 1–20, index 0 for a 1. */
export const VEHICLE_DAMAGE_TABLE = Object.freeze(Object.fromEntries(COLUMNS.map((type, column) => [
	type,
	Object.freeze(ROWS.map((row) => CODES[row.split(" ")[column]]))
])));

/**
 * What a tire's Damage save adds by the vehicle's Size (p293): nothing for
 * Small or smaller, then +1, +2 and +4, and +6 for Colossal or larger. The
 * vehicle chapter lists Colossal below Gargantuan (Tables 4.73 and 4.75), so
 * Gargantuan counts as larger than Colossal here.
 */
export const TIRE_SAVE_BONUS = Object.freeze({ M: 1, L: 2, H: 4, C: 6, G: 6, E: 6, V: 6 });

/** Fuel that explodes, by its Table 4.73 column (p293). Diesel, oil, nuclear fuel and batteries can't. */
export const EXPLOSIVE_FUELS = Object.freeze({ G: "gas", A: "gas", P: "gas", V: "avGas", J: "jetFuel" });

/**
 * Table 4.73: a vehicle's fuel exploding (p293), by fuel and Size: the
 * explosive fire damage and its blast increment in 5-ft. squares. The
 * Size rows are as printed, Colossal before Gargantuan.
 */
export const VEHICLE_EXPLOSIONS = Object.freeze({
	gas: Object.freeze({
		ap: 8,
		sizes: Object.freeze({ S: ["2d4", 1], M: ["3d4", 1], L: ["3d6", 2], H: ["4d6", 2], C: ["5d6", 3], G: ["6d6", 3], E: ["7d6", 4], V: ["8d6", 5] })
	}),
	avGas: Object.freeze({
		ap: 12,
		sizes: Object.freeze({ S: ["2d8", 1], M: ["3d8", 1], L: ["4d8", 2], H: ["5d8", 2], C: ["6d8", 3], G: ["7d8", 3], E: ["8d8", 4], V: ["9d8", 5] })
	}),
	jetFuel: Object.freeze({
		ap: 16,
		sizes: Object.freeze({ S: ["2d10", 3], M: ["3d10", 4], L: ["4d10", 5], H: ["5d10", 6], C: ["6d10", 8], G: ["7d10", 10], E: ["8d10", 12], V: ["9d10", 15] })
	})
});

/** What an engine hit leaves of each MPH value: 75%, rounded down, once per failed save (p292). */
export const ENGINE_MPH = 0.75;

/** A tire punctured costs 2 Turning (p293). */
export const TIRE_TURNING = 2;

/**
 * @typedef {object} VehicleHarm  What vehicle damage results have done, as stored on the vehicle.
 * @property {number} acceleration Acceleration Rating lost.
 * @property {number} turning      Turning Rating lost.
 * @property {number} engine       Engine hits, each taking 25% off the MPH values.
 * @property {number} fuel         Hours of fuel lost.
 * @property {number} lift         Error range added to Maneuver checks.
 * @property {number} tires        Tires punctured.
 * @property {number} flooded      Compartments flooded.
 * @property {boolean} rotors      The rotors have shattered.
 */

/**
 * A vehicle's stored harm, with every part present.
 * @param {Partial<VehicleHarm>} [harm]
 * @returns {VehicleHarm}
 */
export function harmOf(harm = {}) {
	const count = (key) => Math.max(0, Math.trunc(harm?.[key] ?? 0));
	return {
		acceleration: count("acceleration"), turning: count("turning"), engine: count("engine"), fuel: count("fuel"),
		lift: count("lift"), tires: count("tires"), flooded: count("flooded"), rotors: Boolean(harm?.rotors)
	};
}

/**
 * Hours of fuel as a card or sheet shows them: to the hundredth, since minutes burned leave fractions.
 * @param {number} hours
 * @returns {number}
 */
export const fuelShown = (hours) => Math.round(hours * 100) / 100;

/**
 * @typedef {object} VehicleState  A vehicle's numbers after its harm.
 * @property {number|null} acceleration
 * @property {number|null} turning
 * @property {number|null} cruise
 * @property {number|null} top
 * @property {number|null} fuelHours Hours of fuel left, in part once rounds have burned minutes of it; null when
 *   the vehicle lists none.
 * @property {number} liftError
 * @property {boolean} immobilized Harm took Acceleration or Turning to 0: it can't move until repaired.
 * @property {boolean} rotorsShattered
 */

/**
 * A vehicle's numbers once its harm is taken off the printed ones (p292–293), and the fuel it has burned: a minute
 * each combat or chase round, and its travel on the clock, twice as fast above cruising MPH (p227, p367).
 * @param {{acceleration: number|null, turning: number|null, cruise: number|null, top: number|null, range?: string}} printed
 * @param {Partial<VehicleHarm>} [harm]
 * @param {number} [burned=0] Minutes of fuel used.
 * @returns {VehicleState}
 */
export function harmedVehicle(printed, harm, burned = 0) {
	const lost = harmOf(harm);
	const less = (value, by) => (value === null || value === undefined ? null : Math.max(0, value - by));
	const mph = (value) => {
		if (value === null || value === undefined) return null;
		let result = value;
		for (let index = 0; index < lost.engine; index++) result = Math.floor(result * ENGINE_MPH);
		return result;
	};
	// Hours of fuel, from days, years or rounds where the column names them (p227, p239).
	const range = rangeHours(printed.range);
	const acceleration = less(printed.acceleration, lost.acceleration);
	const turning = less(printed.turning, lost.turning);
	return {
		acceleration,
		turning,
		cruise: mph(printed.cruise),
		top: mph(printed.top),
		fuelHours: range === null ? null : Math.max(0, range * 60 - lost.fuel * 60 - Math.max(0, burned || 0)) / 60,
		liftError: lost.lift,
		immobilized: (lost.acceleration > 0 && acceleration === 0) || (lost.turning > 0 && turning === 0),
		rotorsShattered: lost.rotors
	};
}

/**
 * Whether a result can be applied to a vehicle as it is now; one that can't
 * is rolled again (p291): cargo needs cargo aboard, an occupant someone
 * aboard, gear some fitted, and an animal one pulling it. What isn't known
 * (an older vehicle's undefined counts) is taken to be there.
 * @param {string} result
 * @param {VehicleState & {cargo?: string, cargoAboard?: string, cargoItems?: number, occupants?: number, gear?: number,
 *   draftAnimals?: number|null}} vehicle `cargoItems` counts the items stowed in it as cargo.
 * @returns {boolean}
 */
export function canApplyVehicleDamage(result, vehicle) {
	switch (result) {
		// Cargo stowed as items is there whatever the Cargo column says: a passenger seat carries it too (p227; M121).
		case "cargo": return vehicle.cargoItems > 0
			|| (plain(vehicle.cargo ?? "") !== "" && (vehicle.cargoAboard === undefined || plain(vehicle.cargoAboard) !== ""));
		case "occupant": return vehicle.occupants === undefined || vehicle.occupants > 0;
		case "gear": return vehicle.gear === undefined || vehicle.gear > 0;
		case "animal": return vehicle.draftAnimals == null || vehicle.draftAnimals > 0;
		case "controls":
		case "traction": return (vehicle.turning ?? 0) > 0;
		case "engine": return (vehicle.acceleration ?? 0) > 0 || (vehicle.cruise ?? 0) > 0 || (vehicle.top ?? 0) > 0;
		case "fuel": return (vehicle.fuelHours ?? 0) > 0;
		case "rotors": return !vehicle.rotorsShattered;
		default: return VEHICLE_DAMAGE_RESULTS.includes(result);
	}
}

/**
 * Roll on Table 4.72 until a result applies (p291), leaving out any the GM
 * has rerolled away. After 20 tries it gives up on the last.
 * @param {string} vehicleType A VEHICLE_TYPES key.
 * @param {(result: string) => boolean} applies
 * @param {() => number|Promise<number>} d20
 * @param {string[]} [excluded=[]] Results already rejected.
 * @returns {Promise<{roll: number, result: string, rolls: number[], applies: boolean}>}
 */
export async function rollVehicleDamage(vehicleType, applies, d20, excluded = []) {
	const column = VEHICLE_DAMAGE_TABLE[vehicleType] ?? VEHICLE_DAMAGE_TABLE.standardGround;
	const rolls = [];
	let result = "";
	for (let tries = 0; tries < 20; tries++) {
		const roll = Math.min(20, Math.max(1, Math.trunc(await d20())));
		rolls.push(roll);
		result = column[roll - 1];
		if (!excluded.includes(result) && applies(result)) return { roll, result, rolls, applies: true };
	}
	return { roll: rolls.at(-1), result, rolls, applies: false };
}

/**
 * The results a vehicle Called Shot may pick from: its category's column.
 * @param {string} vehicleType
 * @returns {string[]}
 */
export function vehicleDamageChoices(vehicleType) {
	return [...new Set(VEHICLE_DAMAGE_TABLE[vehicleType] ?? VEHICLE_DAMAGE_TABLE.standardGround)];
}

/**
 * The damage a random piece of cargo, gear, occupant or draft animal takes:
 * the attack's damage less the vehicle's Damage save bonus, which the
 * attack's armor-piercing lowers first where the book says so (p292–293).
 * @param {object} input
 * @param {number} input.damage
 * @param {number} input.saveBonus  The vehicle's Damage save bonus.
 * @param {number|"all"|null} [input.ap]
 * @param {boolean} [input.pierce=false] AP lowers the save bonus first.
 * @param {number} [input.minimum=1]
 * @returns {number}
 */
export function passedOnDamage({ damage, saveBonus, ap = null, pierce = false, minimum = 1 }) {
	const bonus = Math.max(0, saveBonus ?? 0);
	const shield = pierce ? (ap === "all" ? 0 : Math.max(0, bonus - Math.max(0, ap ?? 0))) : bonus;
	return Math.max(minimum, Math.trunc(damage) - shield);
}

/** A blast reaches 1 more random occupant for each this many feet of its blast increment (p292). */
export const BLAST_OCCUPANT_FEET = 5;

/**
 * How many more random occupants a blast's occupant result hits (p292; M121): 1 for each 5 ft. of its blast increment,
 * to no more than half those aboard, rounded down.
 * @param {number} feet   The attack's blast increment.
 * @param {number} aboard How many are in the vehicle.
 * @returns {number}
 */
export function blastOccupants(feet, aboard) {
	const reach = Math.floor(Math.max(0, Number(feet) || 0) / BLAST_OCCUPANT_FEET);
	return Math.max(0, Math.min(reach, Math.floor(wholeNumber(aboard) / 2)));
}

/**
 * A fuel explosion (Table 4.73, p293): the damage roll, multiplied by the
 * hours of fuel left (at least 1), its blast and armor-piercing. Null when the
 * fuel doesn't explode.
 * @param {string} fuel A FUEL_TYPES letter.
 * @param {string} size A SIZES letter; smaller than Small counts as Small.
 * @param {number|null} hours Fuel left.
 * @returns {{formula: string, multiplier: number, blast: number, ap: number, column: string}|null}
 */
export function vehicleExplosion(fuel, size, hours) {
	const column = EXPLOSIVE_FUELS[fuel];
	if (!column) return null;
	const table = VEHICLE_EXPLOSIONS[column];
	const [formula, blast] = table.sizes[size] ?? table.sizes.S;
	return { formula, multiplier: Math.max(1, Math.floor(hours ?? 0)), blast, ap: table.ap, column };
}

/**
 * @param {string} key
 * @param {object} [data]
 * @returns {{key: string, data?: object}}
 */
const message = (key, data) => (data ? { key, data } : { key });

/**
 * @typedef {object} VehicleDamagePlan
 * @property {VehicleHarm} harm   The harm to store.
 * @property {{key: string, data?: object}[]} lines For the card.
 * @property {{target: string, amount: number, standard?: number, count: number, extra?: number}[]} passedOn
 *   Damage for random cargo, gear, occupants or draft animals; `standard` is an
 *   occupant standard NPC's when armor-piercing makes it differ, and `extra` how
 *   many more occupants a blast hits each time.
 * @property {{formula: string, multiplier: number, blast: number, ap: number}|null} explosion
 * @property {boolean} crashed The rotors shattered: the aircraft crashes (p365).
 */

/**
 * What a Table 4.72 result does, once per failed save (p292–293). Rotors and
 * tires make Damage saves of their own, so the dice come in as a function.
 * @param {object} input
 * @param {string} input.result
 * @param {number} input.failures  Damage saves the hit made the vehicle fail.
 * @param {VehicleState} input.vehicle Its numbers now.
 * @param {Partial<VehicleHarm>} input.harm Its harm so far.
 * @param {number} input.damage    The attack's damage.
 * @param {number|"all"|null} [input.ap]
 * @param {number} input.saveBonus The vehicle's Damage save bonus.
 * @param {string} [input.size]    A SIZES letter.
 * @param {string} [input.fuel]    A FUEL_TYPES letter.
 * @param {boolean} [input.onFire=false] The vehicle is burning, or the attack set it alight.
 * @param {boolean} [input.blast=false]
 * @param {number|null} [input.tireTurning] Turning a punctured tire costs: run-flat tires' 1 (p299), else (unset) 2.
 * @param {boolean} [input.tracked=false] Tracked: a traction result saves against half the damage (p296).
 * @param {boolean} [input.groundEffect=false] A ground effect vehicle: each flotation result counts twice (p295).
 * @param {number|null} [input.blastFeet=null] The attack's blast increment in feet, when it's known.
 * @param {number|null} [input.aboard=null] How many are in the vehicle, when it's known: with the blast's increment,
 *   the occupant result's `extra` is how many more of them each application hits (blastOccupants).
 * @param {(formula: string) => number|Promise<number>} roll
 * @returns {Promise<VehicleDamagePlan>}
 */
export async function planVehicleDamage({
	result, failures, vehicle, harm, damage, ap = null, saveBonus, size = "", fuel = "", onFire = false, blast = false,
	tireTurning = null, tracked = false, groundEffect = false, blastFeet = null, aboard = null
}, roll) {
	const next = harmOf(harm);
	const lines = [];
	const passedOn = [];
	let explosion = null;
	let crashed = false;
	const times = Math.max(1, Math.trunc(failures));
	let acceleration = vehicle.acceleration ?? 0;
	let turning = vehicle.turning ?? 0;
	const lose = (rating, amount) => {
		const current = rating === "acceleration" ? acceleration : turning;
		const lost = Math.min(current, amount);
		next[rating] += lost;
		if (rating === "acceleration") acceleration -= lost;
		else turning -= lost;
		if (lost) lines.push(message(`spycraft.vehicleDamage.lose.${rating}`, { amount: lost, now: current - lost }));
		if (lost && current - lost === 0) lines.push(message("spycraft.vehicleDamage.immobilized"));
	};
	const pass = (target, { pierce = false, minimum = 1 } = {}) => {
		const amount = passedOnDamage({ damage, saveBonus, ap, pierce, minimum });
		// Only a standard NPC occupant has armor-piercing lower the save bonus (p293).
		const standard = target === "occupant" ? passedOnDamage({ damage, saveBonus, ap, pierce: true, minimum }) : amount;
		passedOn.push({ target, amount, count: times, ...(standard !== amount ? { standard } : {}) });
		lines.push(message(`spycraft.vehicleDamage.passed.${target}`, { amount, count: times }));
		if (standard !== amount) lines.push(message("spycraft.vehicleDamage.passed.standard", { amount: standard }));
	};

	switch (result) {
		case "animal":
			pass("animal", { minimum: 0 });
			break;
		case "cargo":
			pass("cargo", { pierce: true });
			break;
		case "gear":
			pass("gear", { pierce: true });
			break;
		case "occupant": {
			pass("occupant");
			// A blast reaches more of them (p292): counted when its increment and who's aboard are known, else left to the GC.
			const known = blast && Number.isFinite(blastFeet) && Number.isFinite(aboard);
			if (known) {
				const extra = blastOccupants(blastFeet, aboard);
				passedOn.at(-1).extra = extra;
				if (extra) lines.push(message("spycraft.vehicleDamage.passed.blastExtra", { extra, feet: blastFeet }));
			} else if (blast) lines.push(message("spycraft.vehicleDamage.passed.blast"));
			break;
		}
		case "controls":
			lose("turning", times);
			break;
		case "engine":
			next.engine += times;
			lines.push(message("spycraft.vehicleDamage.engine", { count: times }));
			lose("acceleration", times);
			break;
		case "flotation": {
			const effect = groundEffect ? times * 2 : times;
			lose("acceleration", effect);
			lose("turning", effect);
			next.flooded += groundEffect ? 2 : 1;
			lines.push(message("spycraft.vehicleDamage.flooded"));
			break;
		}
		case "fuel": {
			// An hour a failed save; a part-hour left after rounds of burning goes as a whole one.
			const lost = Math.min(times, Math.ceil(vehicle.fuelHours ?? 0));
			next.fuel += lost;
			const left = Math.max(0, (vehicle.fuelHours ?? 0) - lost);
			lines.push(message("spycraft.vehicleDamage.fuel", { amount: lost, left: fuelShown(left) }));
			if (onFire) {
				explosion = vehicleExplosion(fuel, size, left);
				lines.push(message(explosion ? "spycraft.vehicleDamage.explodes" : "spycraft.vehicleDamage.noExplosion"));
			}
			break;
		}
		case "lift":
			next.lift += times;
			lines.push(message("spycraft.vehicleDamage.lift", { amount: next.lift }));
			break;
		case "rotors": {
			const amount = passedOnDamage({ damage, saveBonus });
			const dc = damageSaveDc(amount);
			for (let index = 0; index < times && !crashed; index++) {
				const total = await roll(`1d20 + ${Math.max(0, saveBonus ?? 0)}`);
				crashed = total < dc;
				lines.push(message(crashed ? "spycraft.vehicleDamage.rotorsFail" : "spycraft.vehicleDamage.rotorsHold", { result: total, dc }));
			}
			if (crashed) next.rotors = true;
			break;
		}
		case "traction": {
			// Each tire hit saves against the attack's full damage, with a bonus by Size (p293); a tracked vehicle's
			// against half (p296).
			const dc = damageSaveDc(tracked ? Math.floor(damage / 2) : damage);
			const bonus = TIRE_SAVE_BONUS[size] ?? 0;
			for (let index = 0; index < times; index++) {
				const total = await roll(`1d20 + ${bonus}`);
				if (total >= dc) {
					lines.push(message("spycraft.vehicleDamage.tireHolds", { result: total, dc }));
					continue;
				}
				next.tires += 1;
				lines.push(message("spycraft.vehicleDamage.tireBursts", { result: total, dc }));
				lose("turning", Math.max(0, tireTurning || TIRE_TURNING));
			}
			break;
		}
	}
	return { harm: next, lines, passedOn, explosion, crashed };
}

/**
 * The harm a result added to a vehicle, so a reroll or Baby It can take it back.
 * @param {object} before The vehicle's harm before the result.
 * @param {object} after  Its harm after.
 * @returns {object}
 */
export function harmAdded(before, after) {
	const from = harmOf(before);
	const to = harmOf(after);
	return Object.fromEntries(Object.keys(to).map((key) => [key, key === "rotors" ? to.rotors && !from.rotors : to[key] - from[key]]));
}

/**
 * A vehicle's harm with a result's taken back off (harmWith's inverse).
 * @param {object} harm   The vehicle's harm now.
 * @param {object} added  What the result added.
 * @returns {object}
 */
export function harmWithout(harm, added) {
	const now = harmOf(harm);
	return Object.fromEntries(Object.keys(now).map((key) => [key, key === "rotors"
		? now.rotors && !added.rotors
		: Math.max(0, now[key] - (added[key] ?? 0))]));
}

// ---------- Baby It (p193; M108) ----------

/**
 * A vehicle's harm with a held-off critical hit's harm put back (Baby It, p193): what the result added, on top of what
 * the vehicle has taken since.
 * @param {object} harm The vehicle's harm now.
 * @param {object} added What the result added (the card's `added`).
 * @returns {object}
 */
export function harmWith(harm, added) {
	const now = harmOf(harm);
	return Object.fromEntries(Object.keys(now).map((key) => [key, key === "rotors"
		? now.rotors || Boolean(added?.rotors)
		: now[key] + Math.max(0, Math.trunc(Number(added?.[key]) || 0))]));
}

/**
 * The critical hits Baby It holds off a vehicle that land now (p193): each held since an earlier scene. Unless repaired,
 * the vehicle suffers them at the start of the next scene.
 * @param {{scene: string|number}[]} held The vehicle's held-off hits.
 * @param {string|number} scene The scene's epoch now.
 * @returns {{due: object[], kept: object[]}}
 */
export function babiedDue(held, scene) {
	const entries = Array.isArray(held) ? held : [];
	const due = entries.filter((entry) => String(entry.scene) !== String(scene));
	return { due, kept: entries.filter((entry) => !due.includes(entry)) };
}
