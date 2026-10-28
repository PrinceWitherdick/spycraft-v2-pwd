/**
 * Vehicles outside chases (p291–295, p336–337, p367): getting in and out,
 * bailing out, speed and Table 4.74's acceleration, losing control (spin-outs
 * and forced landings), crashes and collisions, Table 4.75's signature and
 * Table 4.76's hazards, and the fuel a round burns. Pure functions with no
 * Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { collisionDamage } from "./collisions.js";
import { hasQuality, plain } from "./gear-codes.js";
import { wholeNumber } from "./modifiers.js";

// ---------- Kinds of vehicle ----------

/** The personal vehicle categories (Table 4.71, p291). */
export const PERSONAL_VEHICLES = Object.freeze(["personalGround", "personalAir", "personalWater"]);

/** The air vehicle categories. */
export const AIR_VEHICLES = Object.freeze(["personalAir", "performanceAir", "serviceAir", "rotaryWing"]);

/** The water vehicle categories. */
export const WATER_VEHICLES = Object.freeze(["personalWater", "standardWater", "ship", "submarine"]);

/**
 * How a vehicle moves, for Tables 4.75 and 4.76: on the ground, in the air or on the water. Mounts and
 * animal-drawn vehicles go on the ground.
 * @param {string} vehicleType A VEHICLE_TYPES key (module/config.js).
 * @returns {"ground"|"air"|"water"}
 */
export function movementOf(vehicleType) {
	if (AIR_VEHICLES.includes(vehicleType)) return "air";
	if (WATER_VEHICLES.includes(vehicleType)) return "water";
	return "ground";
}

// ---------- Getting in and out ----------

/** Entering or leaving takes a move action and this many feet of its movement (p291, p294). */
export const ENTRY_FEET = Object.freeze({ personal: 5, capital: 60, other: 10 });

/**
 * The feet of movement getting into or out of a vehicle costs (p291): 5 ft. for a personal vehicle, 60 ft. with
 * the capital scale quality, and 10 ft. for any other.
 * @param {string} vehicleType
 * @param {{code: string}[]} [qualities]
 * @returns {number}
 */
export function entryFeet(vehicleType, qualities = []) {
	if (hasQuality(qualities, "CAP")) return ENTRY_FEET.capital;
	return PERSONAL_VEHICLES.includes(vehicleType) ? ENTRY_FEET.personal : ENTRY_FEET.other;
}

/** Bailing out of any vehicle at any time: a Reflex save at this DC, and the bonus 5-ft. step next count (p291). */
export const BAIL_OUT_DC = 15;

// ---------- Speed ----------

/**
 * The speed a vehicle travels at (MPH): none when it isn't moving; otherwise the speed recorded, or its cruising
 * speed when none is, and never past its top speed.
 * @param {{moving: boolean, speed?: number|null, cruise?: number|null, top?: number|null}} vehicle
 * @returns {number}
 */
export function currentSpeed({ moving, speed = null, cruise = null, top = null }) {
	if (!moving) return 0;
	const recorded = Number.isFinite(speed) && speed > 0 ? speed : cruise ?? 0;
	return Math.max(0, Number.isFinite(top) && top > 0 ? Math.min(recorded, top) : recorded);
}

/**
 * Table 4.74: Acceleration to Distance (p293), by Acceleration Rating: the fraction of top MPH gained in the first
 * round of speeding up, and in each round after.
 */
export const ACCELERATION = Object.freeze([
	{ upTo: 0, first: 1 / 10, after: 1 / 20 },
	{ upTo: 3, first: 1 / 5, after: 1 / 10 },
	{ upTo: 6, first: 1 / 4, after: 1 / 5 },
	{ upTo: 9, first: 1 / 3, after: 1 / 4 },
	{ upTo: Infinity, first: 1 / 2, after: 1 / 3 }
]);

/** A drawn vehicle speeds up with its team's Acceleration Rating less this (Table 4.74 *). */
export const DRAWN_ACCELERATION = 2;

/**
 * What a round of speeding up adds (Table 4.74, p293), rounded down, and the speed it leaves, never past the top.
 * A vehicle at a standstill is in its first round; one already moving is past it.
 * @param {object} input
 * @param {number} input.speed  MPH now.
 * @param {number} input.top    Top MPH.
 * @param {number} input.rating Acceleration Rating.
 * @param {boolean} [input.drawn=false] Pulled by animals or another vehicle, whose Rating this is.
 * @returns {{gain: number, speed: number, first: boolean}}
 */
export function accelerate({ speed, top, rating, drawn = false }) {
	const from = wholeNumber(speed);
	const limit = wholeNumber(top);
	const effective = Math.max(0, (Math.trunc(rating) || 0) - (drawn ? DRAWN_ACCELERATION : 0));
	const row = ACCELERATION.find((entry) => effective <= entry.upTo);
	const first = from === 0;
	const gain = Math.floor(limit * (first ? row.first : row.after));
	return { gain, speed: Math.min(limit, from + gain), first };
}

// ---------- Fuel ----------

/** Each combat or chase round burns a minute of fuel (p227, p367). */
export const FUEL_PER_ROUND = 1;

/** Each hour of travel above cruising MPH burns this many hours of fuel (p227). */
export const FAST_FUEL_RATE = 2;

/**
 * How fast a vehicle on the move burns fuel, in hours of fuel an hour (p227): 2 above its cruising MPH, else 1. One
 * with no cruising speed on record burns at the usual rate.
 * @param {number} speed MPH.
 * @param {number|null} cruise
 * @returns {number}
 */
export const fuelBurnRate = (speed, cruise) => (Number.isFinite(cruise) && speed > cruise ? FAST_FUEL_RATE : 1);

/**
 * The minutes of fuel some time on the move burns (p227): a minute a minute at or under cruising MPH, 2 above it.
 * Nothing standing still. Fractions are kept, so a short tick of the clock isn't lost.
 * @param {object} input
 * @param {number} input.seconds The time travelled.
 * @param {number} input.speed   MPH.
 * @param {number|null} input.cruise
 * @returns {number}
 */
export function travelFuelMinutes({ seconds, speed, cruise }) {
	if (!(seconds > 0) || !(speed > 0)) return 0;
	return (seconds / 60) * fuelBurnRate(speed, cruise);
}

/** The R/F column's spans in hours (p227, p239–247): days, years, and rounds (a dragster's "2r", p239 *). */
const RANGE_UNITS = Object.freeze({ day: 24, year: 24 * 365, round: 1 / 60 });

/**
 * A vehicle's R/F range in hours of fuel (p227): its endurance at cruising speed, a plain number of hours unless it
 * names days, years or rounds (a round burns a minute). Null for none: "N/A" (no engine), "PD" (pedal power), a blank,
 * or a trailer's change to its tractor's range ("−15").
 * @param {string|null|undefined} text The range part of the R/F column, e.g. "7", "60 days", "2r".
 * @returns {number|null}
 */
export function rangeHours(text) {
	const value = plain(text ?? "").toLowerCase().replace(/,/g, "").replace(/\*+$/, "").trim();
	const match = value.match(/^(\d+(?:\.\d+)?)\s*(r|rounds?|days?|years?|h|hrs?\.?|hours?)?$/);
	if (!match) return null;
	const amount = Number(match[1]);
	const unit = match[2] ?? "";
	if (unit.startsWith("r")) return amount * RANGE_UNITS.round;
	if (unit.startsWith("d")) return amount * RANGE_UNITS.day;
	if (unit.startsWith("y")) return amount * RANGE_UNITS.year;
	return amount;
}

// ---------- Losing control and crashing ----------

/** Spin-outs and forced landings (p293): the Maneuver check's DC at or under cruising MPH, and faster. */
export const LOSS_OF_CONTROL_DC = Object.freeze({ cruising: 20, faster: 35 });

/**
 * The Maneuver check's DC to bring a vehicle out of trouble safely (p293): 20 at or under its cruising MPH, 35
 * faster.
 * @param {number} speed
 * @param {number|null} cruise
 * @returns {number}
 */
export const lossOfControlDc = (speed, cruise) => (Number.isFinite(cruise) && speed > cruise ? LOSS_OF_CONTROL_DC.faster : LOSS_OF_CONTROL_DC.cruising);

/**
 * @typedef {object} VehicleSnapshot  What decides whether a vehicle loses control (lossOfControl).
 * @property {boolean} moving
 * @property {string} state        itemCondition's: intact, broken or destroyed.
 * @property {boolean} immobilized
 * @property {number|null} fuel    Hours left, null when it lists none.
 * @property {boolean} rotors      Its rotors have shattered.
 */

/**
 * Whether a change leaves a moving vehicle out of control (p292–293), outside a chase: destroyed, or its rotors
 * shattered, it crashes; broken, or for an air vehicle immobilized or out of fuel, its driver makes a Maneuver
 * check to stop safely or crash.
 * @param {VehicleSnapshot} before
 * @param {VehicleSnapshot} after
 * @param {boolean} air An air vehicle.
 * @returns {{cause: "destroyed"|"rotors"|"broken"|"immobilized"|"fuel", crash: boolean}|null}
 */
export function lossOfControl(before, after, air) {
	if (!before?.moving || !after) return null;
	if (after.state === "destroyed" && before.state !== "destroyed") return { cause: "destroyed", crash: true };
	if (after.rotors && !before.rotors) return { cause: "rotors", crash: true };
	if (after.state === "broken" && before.state === "intact") return { cause: "broken", crash: false };
	if (air && after.immobilized && !before.immobilized) return { cause: "immobilized", crash: false };
	if (air && before.fuel > 0 && after.fuel !== null && after.fuel <= 0) return { cause: "fuel", crash: false };
	return null;
}

/** A participant on foot who crashes takes this lethal collision damage (p367). */
export const FOOT_CRASH = "1d4";

/**
 * The collision damage a crashing vehicle takes (p367, p336): its own Size's row of Table 5.6 at its speed, as
 * though it struck something immovable. Null below 10 MPH.
 * @param {string} size A SIZES letter.
 * @param {number} mph
 * @returns {ReturnType<typeof collisionDamage>}
 */
export const crashDamage = (size, mph) => collisionDamage({ size, mph });

/**
 * A crash's Reflex save for each occupant (p367): its DC is half the damage the vehicle took, rounded down.
 * @param {number} damage The vehicle's.
 * @returns {number}
 */
export const crashSaveDc = (damage) => Math.floor(Math.max(0, damage) / 2);

/**
 * The damage a crash deals someone aboard (p367, p294, p191): nothing with a successful save, otherwise half the
 * vehicle's, rounded down. Bail Out! takes 1 off for each of the crash's dice, to no less than 1 a die (and never
 * more than without it); its 1 a die on a success is no worse than nothing, so a success still takes nothing.
 * A passenger trap adds 1 a die to what a failed save costs (p296). Advanced passenger protection's DR/— comes off last.
 * @param {object} input
 * @param {number} input.damage  The vehicle's.
 * @param {boolean} input.saved
 * @param {number} [input.dice=0] The crash's dice.
 * @param {boolean} [input.bailOut=false] The occupant has Bail Out!
 * @param {number} [input.protection=0] The vehicle's advanced passenger protection.
 * @param {boolean} [input.trap=false] The vehicle is a passenger trap.
 * @returns {number}
 */
export function crashOccupantDamage({ damage, saved, dice = 0, bailOut = false, protection = 0, trap = false }) {
	if (saved) return 0;
	const half = Math.floor(Math.max(0, damage) / 2);
	const cut = bailOut && dice > 0 ? Math.min(half, Math.max(dice, half - dice)) : half;
	return Math.max(0, cut + (trap && cut > 0 ? Math.max(0, dice) : 0) - Math.max(0, protection || 0));
}

/**
 * The number of dice in a formula like "4d6" (0 for a flat number).
 * @param {string} formula
 * @returns {number}
 */
export const diceIn = (formula) => Number(String(formula ?? "").match(/^(\d+)d\d+/)?.[1] ?? 0);

/**
 * @typedef {object} Collider  One side of a collision.
 * @property {string} size  A SIZES letter.
 * @property {boolean} [character=false] A character rather than an object or vehicle.
 * @property {boolean} [immovable=false] Something the GC calls immovable, which takes no damage.
 */

/**
 * The damage each side of a collision takes (p336–337): each by the other's Size and the relative speed, from Table
 * 5.6. Something immovable hits back as though it were the mover's own Size, and takes nothing itself.
 * @param {Collider} mover
 * @param {Collider} struck
 * @param {number} mph The relative speed.
 * @returns {{mover: ReturnType<typeof collisionDamage>, struck: ReturnType<typeof collisionDamage>}}
 */
export function collision(mover, struck, mph) {
	return {
		mover: struck.immovable
			? collisionDamage({ size: mover.size, mph })
			: collisionDamage({ size: struck.size, mph, character: Boolean(struck.character) }),
		struck: struck.immovable ? null : collisionDamage({ size: mover.size, mph, character: Boolean(mover.character) })
	};
}

// ---------- Signature (Table 4.75) ----------

/**
 * Table 4.75: Vehicle Signature (p294), by actual or signature Size. The table lists Colossal before Gargantuan,
 * as the rest of the vehicle chapter does, and has no Diminutive row: it's read as Tiny, and a nuisance as Fine.
 */
export const SIGNATURE_DEFENSE = Object.freeze({ N: 50, F: 50, D: 45, T: 45, S: 40, M: 35, L: 30, H: 25, C: 20, G: 15, E: 10, V: 5 });

/** Table 4.75: moving faster than cruising MPH. */
export const SIGNATURE_FAST = -5;

/** Table 4.75: by the Maneuvering Room (Table 6.1). */
export const SIGNATURE_ROOM = Object.freeze({ open: 5, close: 0, crowded: -5, tight: -10 });

/** The signatures each kind of vehicle has (p293): water vehicles add sonar. */
export const SIGNATURE_KINDS = Object.freeze({
	ground: Object.freeze(["radar", "thermal"]),
	air: Object.freeze(["radar", "thermal"]),
	water: Object.freeze(["radar", "sonar", "thermal"])
});

/**
 * The signature Sizes a vehicle's high- or low-observable quality lists (p294), as "sonar G, thermal E".
 * @param {{code: string, param?: string}[]} qualities
 * @returns {Record<string, string>} Size letters by signature kind.
 */
export function listedSignatures(qualities = []) {
	const sizes = {};
	for (const quality of qualities.filter((entry) => entry.code === "HOB" || entry.code === "LOB")) {
		for (const part of plain(quality.param ?? "").split(",")) {
			const match = part.trim().match(/^(radar|sonar|thermal)\s+([NFDTSMLHGCEV])$/i);
			if (match) sizes[match[1].toLowerCase()] = match[2].toUpperCase();
		}
	}
	return sizes;
}

/**
 * A vehicle's signature Defense and DC against one kind of sensor (Table 4.75, p293–294): by its listed signature
 * Size for that kind, else its actual Size; 5 less moving faster than cruising MPH; and the Maneuvering Room's
 * modifier, when there is one. Null for a kind it hasn't (sonar out of the water).
 * @param {object} input
 * @param {string} input.kind     radar, sonar or thermal.
 * @param {string} input.size     Its actual Size.
 * @param {string} input.movement movementOf's.
 * @param {{code: string, param?: string}[]} [input.qualities]
 * @param {boolean} [input.fast=false] Faster than its cruising MPH.
 * @param {string|null} [input.room=null] A Maneuvering Room grade.
 * @param {number} [input.jamming=0] Size categories active jamming gear adds to its radar signature (p296).
 * @returns {number|null}
 */
export function signatureDefense({ kind, size, movement, qualities = [], fast = false, room = null, jamming = 0 }) {
	if (!(SIGNATURE_KINDS[movement] ?? SIGNATURE_KINDS.ground).includes(kind)) return null;
	const letter = grownSignature(listedSignatures(qualities)[kind] ?? size, kind === "radar" ? jamming : 0);
	const base = SIGNATURE_DEFENSE[letter] ?? SIGNATURE_DEFENSE.M;
	return base + (fast ? SIGNATURE_FAST : 0) + (SIGNATURE_ROOM[room] ?? 0);
}

/** Table 4.75's rows in order, for a signature that grows by Size categories: it has no Nuisance or Diminutive row. */
const SIGNATURE_ROWS = Object.freeze(["F", "T", "S", "M", "L", "H", "C", "G", "E", "V"]);

/**
 * A signature Size grown by some Size categories along Table 4.75's rows (active jamming gear, p296).
 * @param {string} letter
 * @param {number} steps
 * @returns {string}
 */
export function grownSignature(letter, steps) {
	if (!steps) return letter;
	const row = { N: "F", D: "T" }[letter] ?? letter;
	const index = SIGNATURE_ROWS.indexOf(row);
	if (index < 0) return letter;
	return SIGNATURE_ROWS[Math.min(SIGNATURE_ROWS.length - 1, index + steps)];
}

/** The signature kind each self-guidance tracks (Table 4.78, p302). */
export const GUIDANCE_SIGNATURE = Object.freeze({ infrared: "thermal", radar: "radar", sonar: "sonar" });

/**
 * Whether a self-guided weapon can pick a vehicle out at all (p293): radar can't see a ground vehicle through
 * ground clutter, and nothing but sonar finds a vehicle by sonar.
 * @param {string} guidance A self-guidance kind.
 * @param {string} movement movementOf's.
 * @returns {boolean}
 */
export function guidanceFinds(guidance, movement) {
	const kind = GUIDANCE_SIGNATURE[guidance];
	if (!kind) return true;
	if (kind === "radar" && movement === "ground") return false;
	return (SIGNATURE_KINDS[movement] ?? SIGNATURE_KINDS.ground).includes(kind);
}

// ---------- Hazards (Table 4.76) ----------

/**
 * Table 4.76's cells are written as the book prints them: a modifier, "**" where the vehicle may not go, a "D"
 * for †† (a Damage result each round faster than half its cruising MPH) and an "S" for ∆ (its cruising and top
 * MPH fall 25%).
 * @param {string|number} cell
 * @returns {{value: number, impassable: boolean, damage: boolean, slow: boolean}}
 */
export function hazardCell(cell) {
	const text = String(cell ?? "0");
	if (text === "**") return { value: 0, impassable: true, damage: false, slow: false };
	return { value: Number.parseInt(text, 10) || 0, impassable: false, damage: text.includes("D"), slow: text.includes("S") };
}

/** Table 4.76's terrain types (p295), by the map's terrains (module/rules/npc-qualities.js TERRAINS). */
export const HAZARD_TERRAINS = Object.freeze({
	aquatic: { ground: "0", air: "0", water: "0" },
	arctic: { ground: "-1", air: "0", water: "-1" },
	desert: { ground: "-1", air: "-1", water: "0" },
	forest: { ground: "0", air: "0", water: "0" },
	jungle: { ground: "-2", air: "0", water: "0" },
	mountain: { ground: "-1", air: "-1", water: "0" },
	plains: { ground: "0", air: "0", water: "0" },
	swamp: { ground: "-2", air: "0", water: "-1" }
});

/**
 * Table 4.76's terrain modifiers (p295). A ground vehicle's cells are without the off-road or tracked qualities,
 * with off-road, and tracked.
 */
export const HAZARD_GROUND = Object.freeze({
	broken: { ground: ["**", "-5D", "-2D"], air: "0", water: "-1S" },
	rough: { ground: ["-2", "0", "0"], air: "0", water: "-2S" },
	rugged: { ground: ["-5S", "-2", "0"], air: "0", water: "-4S" },
	shifting: { ground: ["**", "-3S", "-1S"], air: "0", water: "0" },
	slippery: { ground: ["-5S", "-2", "0"], air: "0", water: "0" }
});

/**
 * Table 4.76's weather (p295), in four groups the GC sets apart: fog or smoke, rain or snow, storms and wind. Those
 * marked `shrinks` (∆∆) ease by 1 for each Size above Large.
 */
export const HAZARD_WEATHER = Object.freeze({
	fog: {
		shrinks: false,
		levels: { light: { ground: ["-1", "-1", "-1"], air: "-1", water: "-1" }, moderate: { ground: ["-2", "-2", "-2"], air: "-2", water: "-2" }, dense: { ground: ["-3", "-3", "-3"], air: "-3", water: "-3" } }
	},
	precipitation: {
		shrinks: true,
		levels: { light: { ground: ["-1", "0", "0"], air: "0", water: "0" }, moderate: { ground: ["-2", "1", "0"], air: "-1", water: "0" }, heavy: { ground: ["-3", "-2", "1"], air: "-2", water: "-1" } }
	},
	storm: {
		shrinks: false,
		levels: {
			blizzard: { ground: ["-6", "-5", "-4"], air: "-6", water: "-4" },
			dustStorm: { ground: ["-5", "-4", "-3"], air: "-3", water: "-3" },
			hurricane: { ground: ["-6", "-5", "-4"], air: "-12", water: "-10" },
			snowstorm: { ground: ["-4", "-3", "-2"], air: "-3", water: "-2" },
			thunderstorm: { ground: ["-3", "-2", "-1"], air: "-6", water: "-3" }
		}
	},
	wind: {
		shrinks: true,
		levels: {
			light: { ground: ["0", "0", "0"], air: "-1", water: "0" },
			moderate: { ground: ["0", "0", "0"], air: "-2", water: "0" },
			strong: { ground: ["-1", "-1", "-1"], air: "-3", water: "-2" },
			severe: { ground: ["-3", "-3", "-3"], air: "-6", water: "-4" },
			tornado: { ground: ["-5", "-5", "-5"], air: "-12", water: "-10" }
		}
	}
});

/** The weather groups, in the order the GC sets them. */
export const WEATHER_GROUPS = Object.freeze(Object.keys(HAZARD_WEATHER));

/** Stabilized: each weather penalty eases by this much (p296). */
export const STABILIZED_EASE = 2;

/** Sizes above Large, in the vehicle chapter's order (Colossal before Gargantuan), for ∆∆. */
const ABOVE_LARGE = Object.freeze({ H: 1, C: 2, G: 3, E: 4, V: 5 });

/** Speed lost to a ∆ hazard: cruising and top MPH fall 25%, rounded down (p295). */
export const HAZARD_SLOW = 0.75;

/**
 * @typedef {object} HazardReading  What Table 4.76 does to a vehicle where it is now.
 * @property {number} modifier   With every Maneuver check.
 * @property {number} error      Error range added to them (†: ground and air vehicles).
 * @property {boolean} impassable It may not go here.
 * @property {boolean} damage    A Damage result each round faster than half its cruising MPH (††).
 * @property {boolean} slow      Its cruising and top MPH fall 25% (∆).
 * @property {boolean} terrainPenalty The terrain or ground, not the weather, costs its Maneuver checks (race tires, p298).
 * @property {{key: string, value: number}[]} parts What each hazard gives, for the sheet.
 */

/**
 * What the terrain and weather do to a vehicle (Table 4.76, p294–295). All of it adds up. A ground vehicle reads
 * its column by the off-road and tracked qualities; environmental tolerance makes it immune to the hazard its
 * quality names; rain, snow and wind ease for vehicles bigger than Large, and each weather penalty eases by 2 for a
 * stabilized vehicle (p296). Ground and air vehicles widen their error range by a third of the total penalty,
 * rounded down.
 * @param {object} input
 * @param {string} input.movement movementOf's.
 * @param {{code: string, param?: string}[]} [input.qualities]
 * @param {string} [input.size]
 * @param {string} [input.terrain] A HAZARD_TERRAINS key.
 * @param {string} [input.ground]  A HAZARD_GROUND key.
 * @param {Partial<Record<string, string>>} [input.weather] A level for each WEATHER_GROUPS key that has one.
 * @returns {HazardReading}
 */
export function vehicleHazards({ movement, qualities = [], size = "M", terrain = "", ground = "", weather = {} }) {
	const column = hasQuality(qualities, "TRK") ? 2 : hasQuality(qualities, "ORD") ? 1 : 0;
	const immune = qualities.filter((quality) => quality.code === "ENV").map((quality) => plain(quality.param ?? "").toLowerCase().replace(/\s+/g, ""));
	// "ENV (desert)" names the hazard by its row: a terrain, a terrain modifier or a kind of weather.
	const isImmune = (key) => immune.includes(key.split(".").pop().toLowerCase());
	const pick = (row) => (movement === "ground" ? (Array.isArray(row.ground) ? row.ground[column] : row.ground) : row[movement]);
	const parts = [];
	const reading = { modifier: 0, error: 0, impassable: false, damage: false, slow: false, terrainPenalty: false, parts };
	const stabilized = hasQuality(qualities, "STB");
	const add = (key, row, shrinks = false, weather = false) => {
		if (!row || isImmune(key)) return;
		const cell = hazardCell(pick(row));
		let value = cell.value;
		if (shrinks && value < 0) value = Math.min(0, value + (ABOVE_LARGE[size] ?? 0));
		if (weather && stabilized && value < 0) value = Math.min(0, value + STABILIZED_EASE);
		reading.impassable ||= cell.impassable;
		reading.damage ||= cell.damage;
		reading.slow ||= cell.slow;
		reading.terrainPenalty ||= !weather && value < 0;
		reading.modifier += value;
		if (value || cell.impassable || cell.damage || cell.slow) parts.push({ key, value });
	};
	add(terrain, HAZARD_TERRAINS[terrain]);
	add(ground, HAZARD_GROUND[ground]);
	for (const group of WEATHER_GROUPS) {
		const level = weather?.[group];
		const entry = HAZARD_WEATHER[group];
		if (level && entry.levels[level]) add(`${group}.${level}`, entry.levels[level], entry.shrinks, true);
	}
	if (movement !== "water" && reading.modifier < 0) reading.error = Math.floor(-reading.modifier / 3);
	return reading;
}

/**
 * A vehicle's cruising and top MPH where a ∆ hazard slows it (p295).
 * @param {{cruise: number|null, top: number|null}} speeds
 * @param {boolean} slow
 * @returns {{cruise: number|null, top: number|null}}
 */
export function hazardSpeeds({ cruise, top }, slow) {
	const cut = (value) => (slow && Number.isFinite(value) ? Math.floor(value * HAZARD_SLOW) : value ?? null);
	return { cruise: cut(cruise), top: cut(top) };
}

/**
 * Whether a vehicle in †† terrain takes a Damage result this round (p295): it travels faster than half its
 * cruising MPH, rounded up.
 * @param {number} speed
 * @param {number|null} cruise
 * @returns {boolean}
 */
export const hazardDamages = (speed, cruise) => Number.isFinite(cruise) && speed > Math.ceil(cruise / 2);

// ---------- Maneuver checks ----------

/**
 * The Maneuver check a vehicle's driver makes (Table 4.71, p291, p294): Acrobatics for a personal vehicle,
 * Survival for a mount or animal-drawn vehicle, Tactics with the crew or capital scale qualities, and Drive for
 * the rest.
 * @param {string} vehicleType
 * @param {{code: string}[]} [qualities]
 * @returns {{skill: string, check: string}}
 */
export function maneuverCheck(vehicleType, qualities = []) {
	if (hasQuality(qualities, "CRW") || hasQuality(qualities, "CAP")) return { skill: "tactics", check: "maneuverCrewedVehicle" };
	if (vehicleType === "mount") return { skill: "survival", check: "maneuverAnimal" };
	if (PERSONAL_VEHICLES.includes(vehicleType)) return { skill: "acrobatics", check: "maneuverPersonalVehicle" };
	return { skill: "drive", check: "maneuverVehicle" };
}

/** The Maneuver checks of Table 2.9 a vehicle's driver makes. */
export const VEHICLE_MANEUVER_CHECKS = Object.freeze(["maneuverPersonalVehicle", "maneuverVehicle", "maneuverAnimal", "maneuverCrewedVehicle"]);

/** A drone's Maneuver checks have this much more error range (p294, p127). */
export const DRONE_MANEUVER_ERROR = 1;

/** A drone's Maneuver checks have their result cap cut by this much (Drive, p127). */
export const DRONE_MANEUVER_CAP = -10;

/**
 * The rules a vehicle gives its driver's Maneuver checks (p291–298), as a rule source's rules: the hazards' modifier
 * and error range; the error range Lift damage, a drone and a running acceleration boost add; a drone's result cap
 * 10 lower (p127); an untrained driver's
 * Table 4.71 penalty (or, for a trained-only vehicle, a note that they can't make the check); and the action dice an
 * error costs to activate.
 * @param {object} input
 * @param {string} input.name The vehicle's name, for the card.
 * @param {HazardReading|null} [input.hazards]
 * @param {number} [input.liftError=0]
 * @param {boolean} [input.drone=false]
 * @param {number} [input.boostError=0] A running acceleration boost's (p298).
 * @param {{penalty: number, allowed: boolean}|null} [input.untrained] untrainedManeuver's, when the driver is untrained.
 * @param {number} [input.errorCost=0] maneuverErrorCost's.
 * @returns {object[]}
 */
export function maneuverRules({ name, hazards = null, liftError = 0, drone = false, boostError = 0, untrained = null, errorCost = 0 }) {
	const rules = [];
	const when = { check: [...VEHICLE_MANEUVER_CHECKS] };
	if (hazards?.modifier) rules.push({ id: "vehicle-hazards", kind: "modifier", roll: "skill", value: hazards.modifier, when, text: `${name}: terrain and weather` });
	const error = (hazards?.error ?? 0) + Math.max(0, liftError) + (drone ? DRONE_MANEUVER_ERROR : 0) + Math.max(0, boostError);
	if (error) rules.push({ id: "vehicle-error", kind: "modifier", roll: "skill", field: "error", value: error, when, text: `${name}: error range` });
	if (drone) rules.push({ id: "vehicle-droneCap", kind: "modifier", roll: "skill", field: "cap", value: DRONE_MANEUVER_CAP, when, text: `${name}: drone result cap` });
	if (untrained && !untrained.allowed) rules.push({ id: "vehicle-trainedOnly", kind: "note", when, text: `${name} is trained only: an untrained driver can't make this check` });
	else if (untrained?.penalty) rules.push({ id: "vehicle-untrained", kind: "modifier", roll: "skill", value: untrained.penalty, when, text: `${name}: untrained` });
	if (errorCost) rules.push({ id: "vehicle-errorCost", kind: "effect", key: "errorCost", value: errorCost, when });
	return rules;
}

// ---------- Chases ----------

/**
 * The range of an attack on a chase participant (p367): the Lead in feet, with the Smash points the target's pilot
 * holds added to the Lead first.
 * @param {object} input
 * @param {number} input.lead
 * @param {number} input.perLead Feet per Lead point (Table 6.2).
 * @param {number} [input.smash=0] The target's Smash points.
 * @returns {number}
 */
export const chaseRangeFeet = ({ lead, perLead, smash = 0 }) => Math.max(0, (Math.trunc(lead) || 0) + wholeNumber(smash)) * perLead;

/** The Prey's Defense for spending a Smash point, until the start of their next Initiative Count (p367). */
export const SMASH_DEFENSE = 4;
