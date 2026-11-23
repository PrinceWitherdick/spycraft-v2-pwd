/**
 * Vehicle upgrades and weapon mounts (Tables 4.28–4.29, p247, p298–299, p283):
 * what the upgrades installed in a vehicle do to its columns, which upgrades
 * fit which vehicles, and where its weapons go: its standard weapon spots by
 * Size, hardpoints (and a hidden turret's), and firmpoints for personal machine
 * guns and launchers. Pure: no Foundry globals. Page numbers are PDF page
 * indexes (printed page + 2).
 */

import { SIZE_ORDER, hasQuality, parseNumber, parseQualities, plain, qualityValue } from "./gear-codes.js";
import { gainQuality, qualitiesText } from "./gear-rules.js";
import { OPPOSED_VEHICLE_QUALITIES } from "./weapons.js";
import { PERSONAL_VEHICLES, movementOf, rangeHours } from "./vehicles.js";
import { footprintSquares } from "./gear-fit.js";

// ---------- Weapon mounts (p299, p295–296, p283) ----------

/**
 * Vehicle weapons a vehicle may carry by its Size (p299): 1 at Medium, 3 at Large, and 3 more a Size after that
 * ("6 at Huge, 9 at Gargantuan"), so the Sizes run in their usual order here. Smaller vehicles carry none.
 * @param {string} size A Size letter.
 * @returns {number}
 */
export function vehicleWeaponSpots(size) {
	const steps = SIZE_ORDER.indexOf(size) - SIZE_ORDER.indexOf("M");
	if (!(steps >= 0) || !SIZE_ORDER.includes(size)) return 0;
	return steps === 0 ? 1 : 3 * steps;
}

/**
 * The personal weapons a firmpoint takes (p295): a non-vehicular machine gun, grenade launcher or missile launcher.
 * Squad automatic weapons count as machine guns.
 */
export const FIRMPOINT_CATEGORIES = Object.freeze(["saw", "gpmg", "hmg", "grenadeLauncher", "missileLauncher"]);

/**
 * @typedef {object} VehicleMounts  Where a vehicle's weapons can go.
 * @property {number} spots       Vehicle weapons of any kind, by its Size (p299).
 * @property {number} hardpoints  Hardpoint-mounted weapons beyond those (HDP, p296).
 * @property {number} hidden      Hidden hardpoints a turret Mechanism adds (p283).
 * @property {number} firmpoints  Personal machine guns and launchers (FMP, p295).
 */

/**
 * Where a vehicle's weapons can go.
 * @param {object} input
 * @param {string} input.size A Size letter.
 * @param {{code: string, param?: string}[]} [input.qualities] As its upgrades leave them.
 * @param {number} [input.hidden=0] Hidden hardpoints.
 * @returns {VehicleMounts}
 */
export function vehicleMounts({ size, qualities = [], hidden = 0 }) {
	return {
		spots: vehicleWeaponSpots(size),
		hardpoints: Math.max(0, qualityValue(qualities, "HDP") ?? 0),
		hidden: Math.max(0, Math.trunc(hidden) || 0),
		firmpoints: Math.max(0, qualityValue(qualities, "FMP") ?? 0)
	};
}

/**
 * @typedef {object} MountedWeapon  A weapon installed in a vehicle, as the mounts read it.
 * @property {string} id
 * @property {string} [name]
 * @property {boolean} vehicleWeapon A vehicle weapon (Table 4.29) rather than a personal one.
 * @property {string} category       Its weapon category.
 * @property {{code: string}[]} [qualities] Hardpoint mounted (HDM) may go on a hardpoint.
 * @property {number} [hardpoints]   The hardpoints a hardpoint-mounted weapon takes with its installed reloads (1 if
 *   not given; module/rules/weapon-handling.js hardpointsNeeded).
 */

/**
 * Put a vehicle's weapons on its mounts (p295–296, p299, p283). Hardpoint-mounted vehicle weapons fill the hardpoints
 * first, then the hidden ones, then the standard spots; other vehicle weapons take the standard spots. A personal
 * weapon needs a firmpoint, and only machine guns and launchers take one. What doesn't fit is `over`.
 * @param {VehicleMounts} mounts
 * @param {MountedWeapon[]} weapons
 * @returns {{placed: {id: string, mount: "hardpoint"|"hidden"|"spot"|"firmpoint"}[], over: {id: string, name: string,
 *   reason: "full"|"notFirmpoint"}[], used: {spots: number, hardpoints: number, hidden: number, firmpoints: number}}}
 */
export function mountWeapons(mounts, weapons = []) {
	const free = { hardpoint: mounts.hardpoints, hidden: mounts.hidden, spot: mounts.spots, firmpoint: mounts.firmpoints };
	const placed = [];
	const over = [];
	const take = (weapon, order) => {
		const mount = order.find((kind) => free[kind] > 0);
		if (!mount) return false;
		free[mount] -= 1;
		placed.push({ id: weapon.id, mount });
		return true;
	};
	// Each full reload installed with a hardpoint-mounted weapon takes 1 more hardpoint (p303), hidden ones counting.
	const takeHardpoints = (weapon, count) => {
		if (free.hardpoint + free.hidden < count) return false;
		const fromOpen = Math.min(free.hardpoint, count);
		free.hardpoint -= fromOpen;
		free.hidden -= count - fromOpen;
		placed.push({ id: weapon.id, mount: fromOpen ? "hardpoint" : "hidden" });
		return true;
	};
	const vehicle = weapons.filter((weapon) => weapon.vehicleWeapon);
	const hardpointMounted = (weapon) => hasQuality(weapon.qualities ?? [], "HDM");
	for (const weapon of [...vehicle.filter(hardpointMounted), ...vehicle.filter((weapon) => !hardpointMounted(weapon))]) {
		const needed = hardpointMounted(weapon) ? Math.max(1, weapon.hardpoints ?? 1) : 0;
		const fits = needed > 1 ? takeHardpoints(weapon, needed) : take(weapon, needed ? ["hardpoint", "hidden", "spot"] : ["spot"]);
		if (!fits) over.push({ id: weapon.id, name: weapon.name ?? "", reason: "full" });
	}
	for (const weapon of weapons.filter((entry) => !entry.vehicleWeapon)) {
		if (!FIRMPOINT_CATEGORIES.includes(weapon.category)) over.push({ id: weapon.id, name: weapon.name ?? "", reason: "notFirmpoint" });
		else if (!take(weapon, ["firmpoint"])) over.push({ id: weapon.id, name: weapon.name ?? "", reason: "full" });
	}
	return {
		placed,
		over,
		used: {
			spots: mounts.spots - free.spot, hardpoints: mounts.hardpoints - free.hardpoint, hidden: mounts.hidden - free.hidden,
			firmpoints: mounts.firmpoints - free.firmpoint
		}
	};
}

// ---------- What upgrades do (p298–299) ----------

/**
 * A speed after a percentage change (p298–299): an increase of 10% rounded up, a decrease rounded down.
 * @param {number|null} value
 * @param {number} percent
 * @returns {number|null}
 */
export function speedAfter(value, percent) {
	if (value === null || value === undefined || !percent) return value ?? null;
	return percent > 0 ? value + Math.ceil((value * percent) / 100) : Math.max(0, value - Math.floor((value * -percent) / 100));
}

/** An unpowered vehicle's Acceleration Rating never rises above this (p297). */
export const UNPOWERED_MAX_ACCELERATION = 5;

/**
 * A quality list with one vehicle quality gained (p294): nothing if it's there already, and both lost if its opposite
 * is. Redundant systems' locations add up, as Security Package II's do to stage I's (p299).
 * @param {{code: string, param: string}[]} list
 * @param {{code: string, param: string}} quality
 * @returns {{code: string, param: string}[]}
 */
export function gainVehicleQuality(list, quality) {
	const held = list.find((entry) => entry.code === quality.code);
	if (held && quality.code === "RDD") {
		const parts = [...new Set([...String(held.param ?? "").split(","), ...String(quality.param ?? "").split(",")].map((part) => part.trim()).filter(Boolean))];
		return list.map((entry) => (entry === held ? { ...entry, param: parts.join(", ") } : entry));
	}
	return gainQuality(list, quality, { opposites: OPPOSED_VEHICLE_QUALITIES });
}

/**
 * A quality list with a counted quality raised (firmpoints, hardpoints), or gained at that count.
 * @param {{code: string, param: string}[]} list
 * @param {string} code
 * @param {number} amount
 * @returns {{code: string, param: string}[]}
 */
function addCount(list, code, amount) {
	if (!amount) return list;
	const current = qualityValue(list, code) ?? 0;
	return [...list.filter((entry) => entry.code !== code), { code, param: String(current + amount) }];
}

/**
 * @typedef {object} VehicleColumns  A vehicle's numbers as its columns print them.
 * @property {number|null} acceleration
 * @property {number|null} turning
 * @property {number|null} cruise
 * @property {number|null} top
 * @property {number|null} save      Its Damage save bonus.
 * @property {string} range          Its range column: hours at cruising MPH, or a span such as "5 days".
 * @property {{code: string, param: string}[]} qualityList
 */

/**
 * @typedef {object} InstalledUpgrade  One upgrade in a vehicle, as upgradedVehicle reads it.
 * @property {string} name
 * @property {object} effects  Its "item" effects (module/rules/gear-rules.js upgradeEffects).
 * @property {string} [choice] What was chosen when it went in: a terrain (camouflage) or a hazard (weatherproofing).
 */

/**
 * A vehicle as its upgrades leave it (p298–299), each upgrade applied in turn: Acceleration and Turning Ratings
 * raised or lowered; top MPH up 10% rounded up, or down a share rounded down (cruising MPH never above it); the fuel
 * range cut by hours (at least 1); the Damage save bonus raised, or cut by a share rounded down; qualities gained
 * (an opposite cancels both, and "@choice" in one reads the upgrade's choice); firmpoints and hidden hardpoints
 * added. An unpowered vehicle's Acceleration stays at 5 or less (p297).
 * @param {VehicleColumns & {vehicleType?: string}} vehicle Its type tells whether ground-only changes apply.
 * @param {InstalledUpgrade[]} [upgrades]
 * @returns {VehicleColumns & {qualities: string, hidden: number, tireTurning: number|null, raceTires: boolean,
 *   snowTires: boolean, partitionDr: number, accelerationBoost: boolean}} Snow tires and a seat shield's DR (M146) are
 *   read where the vehicle stands and between those aboard (module/rules/vehicles.js vehicleHazards, the damage card).
 */
export function upgradedVehicle(vehicle, upgrades = []) {
	let { acceleration, turning, cruise, top, save, range } = vehicle;
	let list = (vehicle.qualityList ?? []).map((quality) => ({ ...quality }));
	let hidden = 0;
	let tireTurning = null;
	let raceTires = false;
	let snowTires = false;
	let partitionDr = 0;
	let accelerationBoost = false;
	const add = (value, change) => (value === null || value === undefined || !change ? value ?? null : Math.max(0, value + change));
	for (const { effects = {}, choice = "" } of upgrades) {
		acceleration = add(acceleration, effects.vehicleAcceleration ?? 0);
		turning = add(turning, effects.vehicleTurning ?? 0);
		// An emergency service package's reinforced bumper and suspension help only a ground vehicle (p298).
		if (movementOf(vehicle.vehicleType ?? "standardGround") === "ground") turning = add(turning, effects.groundTurning ?? 0);
		top = speedAfter(top, effects.vehicleTopPercent ?? 0);
		if (effects.vehicleSavePercent && save !== null && save !== undefined) {
			save += Math.sign(effects.vehicleSavePercent) * Math.floor((Math.abs(save) * Math.abs(effects.vehicleSavePercent)) / 100);
		}
		if (effects.vehicleSave && save !== null && save !== undefined) save += effects.vehicleSave;
		if (effects.vehicleFuelHours) range = fuelRangeAfter(range, effects.vehicleFuelHours);
		for (const text of effects.gainQualities ?? []) {
			const written = String(text).replace(/@choice/g, plain(choice) || "any one");
			for (const quality of parseQualities(written)) list = gainVehicleQuality(list, quality);
		}
		const lose = new Set((effects.loseQualities ?? []).map((code) => String(code).toUpperCase()));
		if (lose.size) list = list.filter((quality) => !lose.has(quality.code));
		list = addCount(list, "FMP", effects.firmpoints ?? 0);
		hidden += Math.max(0, effects.hiddenHardpoints ?? 0);
		if (effects.tireTurning) tireTurning = Math.min(tireTurning ?? Infinity, effects.tireTurning);
		raceTires ||= Boolean(effects.raceTires);
		snowTires ||= Boolean(effects.snowTires);
		partitionDr = Math.max(partitionDr, Math.trunc(Number(effects.partitionDr) || 0));
		accelerationBoost ||= Boolean(effects.accelerationBoost);
	}
	if (hasQuality(list, "UNP") && acceleration !== null && acceleration !== undefined) acceleration = Math.min(acceleration, UNPOWERED_MAX_ACCELERATION);
	if (cruise !== null && cruise !== undefined && top !== null && top !== undefined) cruise = Math.min(cruise, top);
	return {
		acceleration, turning, cruise, top, save, range, qualityList: list, qualities: qualitiesText(list), hidden,
		tireTurning: Number.isFinite(tireTurning) ? tireTurning : null, raceTires, snowTires, partitionDr, accelerationBoost
	};
}

/**
 * A fuel range after an upgrade takes hours off it (Top Speed Increase II, p299): at least 1 hour. A range written in
 * other units (a dirigible's days) is left as printed.
 * @param {string} range
 * @param {number} hours Hours added; negative takes them off.
 * @returns {string}
 */
export function fuelRangeAfter(range, hours) {
	const text = plain(range ?? "");
	if (!/^\d+(\.\d+)?\s*(hrs?\.?|hours?)?$/i.test(text)) return range ?? "";
	const value = parseNumber(text);
	return String(Math.max(1, value + hours));
}

// ---------- Race tires (p298; M146) ----------

/** Race tires' change to a ground vehicle's Turning Rating: +1 on a paved road, −1 on any other surface (Q19). */
export const RACE_TIRES_TURNING = Object.freeze({ paved: 1, other: -1 });

/**
 * A ground vehicle's Turning Rating on race tires where it stands (p298; M146): 1 more on a paved road, 1 less on any
 * other surface (the page says only "decreases"; Q19's −1). The map has no roads, so a paved road is read as ground
 * whose terrain costs Maneuver checks nothing, as the tires' traction damage reads it (vehicleRound); weather doesn't
 * change it. Never below 0. Any other vehicle, or one with no Turning Rating, keeps its own.
 * @param {number|null|undefined} turning Its Turning Rating as it stands.
 * @param {object} where
 * @param {string} where.movement movementOf's.
 * @param {boolean} where.terrainPenalty vehicleHazards' `terrainPenalty` where it stands.
 * @returns {number|null}
 */
export function raceTireTurning(turning, { movement, terrainPenalty }) {
	if (turning === null || turning === undefined || movement !== "ground") return turning ?? null;
	return Math.max(0, turning + (terrainPenalty ? RACE_TIRES_TURNING.other : RACE_TIRES_TURNING.paved));
}

// ---------- A police package's seat shield (p298; M146) ----------

/**
 * The DR/— a seat shield (a police emergency service package's clear partition between the front and rear seats)
 * puts between an attacker and a target (p298; M146): its DR when both are aboard the same vehicle that has one, else
 * 0. Which seats they're in isn't on record, so the GC says whether the hit came through it.
 * @param {object} input
 * @param {string|null|undefined} input.attacker The vehicle the attacker is aboard, by UUID.
 * @param {string|null|undefined} input.target  The vehicle the target is aboard.
 * @param {number} [input.dr=0] That vehicle's `partitionDr`.
 * @returns {number}
 */
export function partitionDrBetween({ attacker, target, dr = 0 }) {
	const value = Math.max(0, Math.trunc(Number(dr) || 0));
	return attacker && target && attacker === target ? value : 0;
}

// ---------- Acceleration boost (p298) ----------

/**
 * A vehicle's Acceleration and qualities while its acceleration boost runs (p298): the Rating raised by what's left
 * of the 1d4, and the flammable (no blast) quality.
 * @param {{acceleration: number|null, qualityList: object[]}} vehicle
 * @param {number} boost What's left of the boost.
 * @returns {{acceleration: number|null, qualityList: object[], boosted: boolean}}
 */
export function boostedVehicle({ acceleration, qualityList }, boost) {
	const left = Math.max(0, Math.trunc(boost) || 0);
	if (!left) return { acceleration, qualityList, boosted: false };
	let rating = acceleration === null || acceleration === undefined ? acceleration : acceleration + left;
	if (hasQuality(qualityList, "UNP") && rating !== null && rating !== undefined) rating = Math.min(rating, UNPOWERED_MAX_ACCELERATION);
	return { acceleration: rating, qualityList: gainVehicleQuality(qualityList, { code: "FLM", param: "no blast" }), boosted: true };
}

/** A boosted vehicle's Maneuver checks have this much more error range (p298). */
export const BOOST_MANEUVER_ERROR = 1;

/**
 * What triggering an acceleration boost does (p298): the Rating rises by the 1d4 rolled, and a natural 1 empties the
 * system until it's refilled.
 * @param {number} roll The d4.
 * @returns {{boost: number, empty: boolean}}
 */
export const boostRolled = (roll) => ({ boost: Math.max(1, Math.trunc(roll) || 1), empty: Math.trunc(roll) === 1 });

// ---------- Which upgrades fit (p247, p298–299) ----------

/** The upgrades whose fit the book limits beyond Table 4.28's N/A cells, by their names. */
const UPGRADE_KEYS = Object.freeze([
	["technical", /technical/i], ["ergonomic", /^ergonomic seating/i], ["offRoad", /^off-road suspension/i],
	["emergency", /^emergency service package/i], ["weatherproofing", /^weatherproofing/i], ["convertible", /^convertible roof/i],
	["tires", /tires$/i]
]);

/**
 * Which special case an upgrade is, from its name.
 * @param {string} name
 * @returns {string} One of UPGRADE_KEYS' keys, or "".
 */
export const upgradeKey = (name) => UPGRADE_KEYS.find(([, pattern]) => pattern.test(plain(name ?? "")))?.[0] ?? "";

/** Table 4.17's mounts and animal-drawn vehicles take no upgrades at all (its ** note, p238). */
export const NO_UPGRADE_TYPE = "mount";

/** The vehicle types an emergency service package fits (p298): standard, personal or commercial ground vehicles, helicopters and standard watercraft. */
const EMERGENCY_TYPES = Object.freeze(["personalGround", "standardGround", "heavyGround", "rotaryWing", "standardWater"]);

/**
 * @typedef {object} UpgradeTarget  The vehicle an upgrade goes in, as the fit checks read it.
 * @property {string} vehicleType
 * @property {string} size   A Size letter.
 * @property {string} [fuel] A FUEL_TYPES letter.
 * @property {{code: string}[]} qualityList Its printed qualities.
 * @property {boolean} [requested] Whether it was requested from the Faction or Freelance network this mission, as a
 *   mission pick or Request; left out when that isn't known (a vehicle actor).
 */

/**
 * Why an upgrade can't go in a vehicle (Table 4.28 and its notes, p247, p298–299), or "" when it can:
 * - "notForKind": its column for the vehicle's kind (ground, air, water) reads N/A;
 * - "engine": an engine modification in a muscle-, wind- or un-powered vehicle, or one with a nuclear reactor;
 * - "tires": tires on anything but a Large or smaller non-personal ground vehicle without off-road or tracked;
 * - "ergonomic": ergonomic seating in a personal vehicle or one with ejection seats;
 * - "offRoad": an off-road suspension in anything but a standard ground vehicle;
 * - "emergency": an emergency service package outside the vehicles it's made for;
 * - "technical": a technical conversion in a personal or air vehicle (a helicopter with the weapons quality too),
 *   or more of them than 1 per Size above Small (only Large or bigger take more than one);
 * - "twice": a second weatherproofing;
 * - "mount": any upgrade on a mount or animal-drawn vehicle, which take none (Table 4.17 **, p238);
 * - "factory": a factory upgrade in a vehicle that wasn't requested (Table 4.28 ††, p247; M140).
 * @param {UpgradeTarget} vehicle
 * @param {{name: string, group?: string, ground?: object, air?: object, water?: object}} upgrade
 * @param {{name: string}[]} [others] The other upgrades already in it.
 * @returns {string}
 */
export function upgradeMisfit(vehicle, upgrade, others = []) {
	if (vehicle.vehicleType === NO_UPGRADE_TYPE) return "mount";
	const movement = movementOf(vehicle.vehicleType);
	const column = upgrade[movement] ?? {};
	if (plain(column.streetValue ?? "").toUpperCase() === "N/A") return "notForKind";
	if (vehicle.requested === false && /factory/i.test(upgrade.name ?? "")) return "factory";
	const qualities = vehicle.qualityList ?? [];
	const personal = PERSONAL_VEHICLES.includes(vehicle.vehicleType);
	const key = upgradeKey(upgrade.name);
	const same = others.filter((other) => upgradeKey(other.name) === key && key).length;
	if (/engine/i.test(upgrade.group ?? "") && (["MUS", "UNP", "WND"].some((code) => hasQuality(qualities, code)) || vehicle.fuel === "N")) return "engine";
	switch (key) {
		case "tires":
			if (movement !== "ground" || personal || SIZE_ORDER.indexOf(vehicle.size) > SIZE_ORDER.indexOf("L")
				|| hasQuality(qualities, "ORD") || hasQuality(qualities, "TRK")) return "tires";
			break;
		case "ergonomic":
			if (personal || hasQuality(qualities, "EJS")) return "ergonomic";
			break;
		case "offRoad":
			if (vehicle.vehicleType !== "standardGround") return "offRoad";
			break;
		case "emergency":
			if (!EMERGENCY_TYPES.includes(vehicle.vehicleType)) return "emergency";
			break;
		case "technical": {
			const helicopter = vehicle.vehicleType === "rotaryWing";
			if (personal || (movement === "air" && !helicopter) || (helicopter && hasQuality(qualities, "WPN"))) return "technical";
			const large = SIZE_ORDER.indexOf(vehicle.size) >= SIZE_ORDER.indexOf("L");
			const most = large ? SIZE_ORDER.indexOf(vehicle.size) - SIZE_ORDER.indexOf("S") : 1;
			if (same + 1 > most) return "technical";
			break;
		}
		case "weatherproofing":
			if (same) return "twice";
			break;
	}
	return "";
}

/**
 * Why each of a vehicle's upgrades can't go in it (upgradeMisfit), each judged against those listed before it.
 * @param {UpgradeTarget} vehicle
 * @param {{name: string, group?: string, ground?: object, air?: object, water?: object}[]} upgrades In install order.
 * @returns {string[]} A reason for each upgrade, "" when it fits.
 */
export const upgradeMisfits = (vehicle, upgrades = []) => upgrades.map((upgrade, index) => upgradeMisfit(vehicle, upgrade, upgrades.slice(0, index)));

// ---------- Options a vehicle is taken with (Table 4.19 *, p240) ----------

/** What each trailer a tractor-trailer tows may be (the list under Table 4.19, p240). */
export const TRAILER_KINDS = Object.freeze(["boxCooler", "carTransport", "flatbed", "tanker"]);

/** The trailers a tractor-trailer tows, in order, as an owned one stores each one's kind. */
export const TRAILER_SLOTS = Object.freeze(["first", "second", "third"]);

/** A tractor-trailer tows up to 3 trailers (p298); a sleeper cab and each trailer take 1 of its upgrades (Table 4.19 *, p240). */
export const TRAILER_MAX = TRAILER_SLOTS.length;
export const OPTION_UPGRADES = 1;

/**
 * The key of a printed option row: "Sleeper cab" is "sleeperCab", "2 trailers" is "trailers2" (Table 4.19, p240).
 * @param {string} name The row's name without its "+".
 * @returns {string} "" for a row that's neither.
 */
export function optionKey(name) {
	const text = plain(name ?? "").trim().toLowerCase();
	if (/^sleeper cab$/.test(text)) return "sleeperCab";
	const trailers = /^(\d+) trailers?$/.exec(text);
	return trailers ? `trailers${trailers[1]}` : "";
}

/**
 * @typedef {object} VehicleOption One of the option rows printed under a vehicle (Table 4.19, p240).
 * @property {string} key  optionKey's.
 * @property {string} name As printed, without the "+".
 * @property {string} [size]
 * @property {string} [occupancy]
 * @property {string} [accelerationTurning]
 * @property {string} [mph]
 * @property {string} [defenseSave]
 * @property {string} [cargo]
 * @property {string} [rangeFuel] A change to the hours of fuel, such as "–15/D".
 * @property {string} [qualities]
 */

/**
 * The trailers a tractor-trailer tows, as chosen.
 * @param {Record<string, string>|string[]|null|undefined} trailers Each trailer's kind, "" for none.
 * @returns {string[]} The TRAILER_KINDS taken, three at most.
 */
export function trailersTaken(trailers) {
	const list = Array.isArray(trailers) ? trailers : Object.values(trailers ?? {});
	return list.filter((kind) => TRAILER_KINDS.includes(kind)).slice(0, TRAILER_MAX);
}

/**
 * The most trailers a vehicle's printed options let it tow: Table 4.19 lists 1 and 2 at Caliber II, and 3 at Caliber
 * III alone (p240).
 * @param {VehicleOption[]} [options]
 * @returns {number} 0 for a vehicle that tows none.
 */
export function trailerLimit(options = []) {
	return Math.max(0, ...(options ?? []).map((option) => Number(/^trailers(\d+)$/.exec(option.key ?? "")?.[1] ?? 0)));
}

/**
 * The upgrades a vehicle's chosen options take (Table 4.19 *, p240): 1 for the sleeper cab, and 1 for each trailer.
 * The cab comes with 2, so a cab with more options than that pays for the rest as any upgrade is paid for.
 * @param {object} chosen
 * @param {boolean} [chosen.sleeperCab]
 * @param {Record<string, string>|string[]} [chosen.trailers]
 * @param {VehicleOption[]} [options] The vehicle's printed options; one it doesn't list costs nothing, as it can't be taken.
 * @returns {number}
 */
export function optionUpgrades({ sleeperCab = false, trailers = [] } = {}, options = []) {
	const has = (key) => (options ?? []).some((option) => option.key === key);
	const towed = Math.min(trailersTaken(trailers).length, trailerLimit(options));
	return ((sleeperCab && has("sleeperCab") ? 1 : 0) + towed) * OPTION_UPGRADES;
}

/** The text columns an option row may change. */
const OPTION_COLUMNS = Object.freeze(["size", "occupancy", "accelerationTurning", "mph", "defenseSave", "cargo"]);

/**
 * A vehicle's printed columns with its chosen options (Table 4.19, p240, p298): each option's row gives the vehicle's
 * statistics with it, so a printed cell replaces the cab's, the sleeper cab's first and then the trailers' row for how
 * many are towed. The qualities a row lists are gained. A row's Range/Fuel cell is a signed change to the hours of
 * fuel ("–15"), which add up and leave at least 1 hour, as a fuel range cut does elsewhere (p299). The trailers' own
 * cargo is each trailer's, so the cab's stays.
 * @param {Record<string, string>} columns The vehicle's own text columns.
 * @param {VehicleOption[]} [options] Its printed option rows.
 * @param {object} [chosen]
 * @param {boolean} [chosen.sleeperCab]
 * @param {Record<string, string>|string[]} [chosen.trailers]
 * @returns {Record<string, string>|null} The columns as taken; null when no option applies.
 */
export function optionedColumns(columns, options = [], { sleeperCab = false, trailers = [] } = {}) {
	const towed = Math.min(trailersTaken(trailers).length, trailerLimit(options));
	const rows = [sleeperCab ? "sleeperCab" : "", towed ? `trailers${towed}` : ""]
		.map((key) => (key ? (options ?? []).find((option) => option.key === key) : null)).filter(Boolean);
	if (!rows.length) return null;
	const out = Object.fromEntries([...OPTION_COLUMNS, "rangeFuel", "qualities"].map((key) => [key, columns[key] ?? ""]));
	let list = parseQualities(out.qualities);
	let hours = 0;
	for (const row of rows) {
		for (const key of OPTION_COLUMNS) if (plain(row[key] ?? "").trim()) out[key] = row[key];
		for (const quality of parseQualities(row.qualities ?? "")) list = gainVehicleQuality(list, quality);
		hours += parseNumber(String(row.rangeFuel ?? "").split("/")[0]) ?? 0;
	}
	out.qualities = qualitiesText(list);
	if (hours) {
		const [range = "", fuel = ""] = String(out.rangeFuel).split("/");
		out.rangeFuel = [fuelRangeAfter(range, hours), fuel].filter((part) => part !== "").join("/");
	}
	return out;
}

// ---------- An agent's vehicles ----------

/**
 * The upgrade effects a vehicle reads, beside a weapon's (module/rules/feat-rules.js EFFECTS, scope "item").
 */
export const VEHICLE_UPGRADE_EFFECTS = Object.freeze([
	"vehicleAcceleration", "vehicleTurning", "groundTurning", "vehicleTopPercent", "vehicleFuelHours", "vehicleSave", "vehicleSavePercent",
	"firmpoints", "hiddenHardpoints", "tireTurning", "raceTires", "snowTires", "partitionDr", "accelerationBoost", "fuelLoads"
]);

/**
 * @typedef {object} VehicleProblems  What's wrong with an agent's vehicles.
 * @property {{vehicle: string, weapon: string, reason: string}[]} mounts   Weapons that don't fit, by name.
 * @property {{vehicle: string, upgrade: string, reason: string}[]} misfits Upgrades that can't go in, by name.
 * @property {string[]} turrets Hidden turrets housed in something other than a vehicle, by name.
 * @property {Record<string, ReturnType<typeof mountWeapons>>} placed By vehicle id.
 */

/**
 * What's wrong with the vehicles an agent owns (p283, p295–299): weapons installed past their mounts or on a
 * firmpoint that can't take them, upgrades that can't go in their vehicle (upgradeMisfit, each against those listed
 * before it), and hidden turret Mechanisms housed in anything but a vehicle.
 * @param {object[]} inventory The agent's items as module/rules/gear.js reads them (OwnedGear), with a vehicle's
 *   `mounts`, `vehicleType`, `printedQualities` and `fuel`; a weapon's `weaponCategory` and `qualityList`; an
 *   upgrade's `target`, `group` and `variants`; and a Mechanism's `turret`.
 * @returns {VehicleProblems}
 */
export function vehicleGearProblems(inventory = []) {
	const byId = new Map(inventory.map((item) => [item.id, item]));
	const problems = { mounts: [], misfits: [], turrets: [], placed: {} };
	for (const vehicle of inventory.filter((item) => item.type === "vehicle")) {
		const weapons = inventory.filter((item) => item.type === "weapon" && item.installedIn === vehicle.id)
			.map((item) => ({
				id: item.id, name: item.name, vehicleWeapon: Boolean(item.vehicleWeapon), category: item.weaponCategory ?? "", qualities: item.qualityList ?? [],
				hardpoints: item.hardpoints ?? 1
			}));
		const placed = mountWeapons(vehicle.mounts ?? vehicleMounts({ size: vehicle.size }), weapons);
		problems.placed[vehicle.id] = placed;
		// A vehicle with no Size on record can't be judged.
		if (vehicle.size) for (const entry of placed.over) problems.mounts.push({ vehicle: vehicle.name, weapon: entry.name, reason: entry.reason });
		const target = {
			vehicleType: vehicle.vehicleType ?? "", size: vehicle.size ?? "", fuel: vehicle.fuel ?? "", qualityList: vehicle.printedQualities ?? [],
			...(typeof vehicle.requested === "boolean" ? { requested: vehicle.requested } : {})
		};
		const upgrades = inventory.filter((item) => item.type === "upgrade" && item.target === "vehicle" && item.installedIn === vehicle.id);
		upgradeMisfits(target, upgrades.map((upgrade) => ({ name: upgrade.name, group: upgrade.group, ...(upgrade.variants ?? {}) }))).forEach((reason, index) => {
			if (reason) problems.misfits.push({ vehicle: vehicle.name, upgrade: upgrades[index].name, reason });
		});
	}
	for (const mechanism of inventory.filter((item) => item.type === "mechanism" && item.turret)) {
		if (byId.get(mechanism.housing)?.type !== "vehicle") problems.turrets.push(mechanism.name);
	}
	return problems;
}


// ---------- What an upgrade costs and takes (Table 4.28's notes, p247; M140) ----------

/**
 * A vehicle's Sizes over Large, which a "/×N" multiplier counts (Table 4.28 †, p247). The Sizes run in their usual
 * order (Table 5.13), as p296's Rugged and p299's weapon spots count them, so a Gargantuan vehicle is 2 over Large.
 * @param {string} size A Size letter.
 * @returns {number}
 */
export const sizesOverLarge = (size) => Math.max(0, SIZE_ORDER.indexOf(size) - SIZE_ORDER.indexOf("L"));

/**
 * Dollars as a vehicle table prints them: "$600", "R$1,500", "$4.5 million", "R$6 billion".
 * @param {string} text
 * @returns {number|null}
 */
export function printedDollars(text) {
	const value = plain(text ?? "").toLowerCase().replace(/^r\s*/, "").replace(/,/g, "");
	const match = value.match(/^\$\s*(\d+(?:\.\d+)?)\s*(million|billion)?$/);
	if (!match) return null;
	const scale = { million: 1e6, billion: 1e9 }[match[2]] ?? 1;
	return Math.round(Number(match[1]) * scale);
}

/** What each hour of a full load costs, by the vehicle's kind (Table 4.28's fuel row, p247). */
export const FUEL_LOAD_RATES = Object.freeze({ ground: 10, air: 250, water: 25 });

/**
 * The full loads of fuel an upgrade holds (Table 4.28, p247; M140): its `fuelLoads` rule's, 2 for the fuel upgrade.
 * @param {{rules?: object[]}} upgrade An upgrade's system data.
 * @returns {number}
 */
export const fuelLoadsIn = (upgrade) => Math.max(0, Number(upgrade?.rules?.find((rule) => rule.kind === "effect" && rule.key === "fuelLoads")?.value) || 0);

/**
 * What refuelling a vehicle costs (Table 4.28's fuel row and its ∆ note, p247): $10 an hour of its range for a ground
 * vehicle, $250 for an air vehicle and $25 for a watercraft, a range in days or years counted in hours (a passenger
 * dirigible's 5 days is $30,000). Null when its range isn't a time: pedalled, N/A or unknown.
 * @param {string} range Its range, as derived (system.range): "7", "5 days".
 * @param {string} movement "ground", "air" or "water".
 * @returns {number|null}
 */
export function refuelCost(range, movement) {
	const hours = rangeHours(range);
	const rate = FUEL_LOAD_RATES[movement];
	return hours == null || !rate ? null : Math.ceil(hours * rate);
}

/**
 * @typedef {object} UpgradeTerms  What a vehicle upgrade costs and takes in one vehicle (Table 4.28's notes, p247).
 * @property {number|null} value   The street value, worked out; null when it can't be (a percentage of a vehicle with
 *   no street value on record, or a count of tires).
 * @property {""|"tire"|"square"} per What the value is for, when it isn't for the whole vehicle: each tire, or each
 *   5-ft. square when the footprint isn't known.
 * @property {number|null} percent A percentage of the vehicle's street value, as printed.
 * @property {string} time    The install time, worked out: "12 hrs", "15 min per tire"; "" with none (N/A, a factory's).
 * @property {number} multiplier What the "/×N" multipliers came to: N once per Size over Large.
 * @property {boolean} factory Only when the vehicle is requested (††).
 * @property {boolean} fuel    The fuel row, whose value is a load's (refuelCost).
 * @property {boolean} notForKind Its column reads N/A.
 */

/**
 * What a vehicle upgrade costs and how long it takes in a vehicle (Table 4.28's notes, p247): a percentage is that
 * share of the vehicle's base street value, rounded up; "/×N" multiplies the value or the time by N once per Size the
 * vehicle is over Large; "per tire" stays a price each; "per 5-ft. sq." is a price for each square of its footprint.
 * Factory upgrades (††) fit only a vehicle requested from the Faction or Freelance network. The rule's arithmetic, not
 * its example: $5,000/×2 in a Gargantuan vehicle is $20,000 (2 Sizes over Large).
 * @param {{name: string, ground?: object, air?: object, water?: object}} upgrade
 * @param {{vehicleType: string, size: string, footprint?: string, value?: number|null, range?: string}} vehicle
 *   `value` is its base street value.
 * @returns {UpgradeTerms}
 */
export function vehicleUpgradeTerms(upgrade, vehicle) {
	const movement = movementOf(vehicle.vehicleType);
	const column = upgrade[movement] ?? {};
	const over = sizesOverLarge(vehicle.size);
	const terms = {
		value: null, per: "", percent: null, time: "", multiplier: 1, factory: /factory/i.test(upgrade.name ?? ""), fuel: false,
		notForKind: plain(column.streetValue ?? "").toUpperCase() === "N/A"
	};
	const price = plain(column.streetValue ?? "").replace(/,/g, "");
	const times = (match) => (match ? Number(match) ** over : 1);
	let match;
	if ((match = price.match(/^(\d+(?:\.\d+)?)\s*%$/))) {
		terms.percent = Number(match[1]);
		terms.value = Number.isFinite(vehicle.value) && vehicle.value > 0 ? Math.ceil(vehicle.value * terms.percent / 100) : null;
	} else if ((match = price.match(/^\$(\d+)\s*(?:\/\s*[×x]\s*(\d+))?$/i))) {
		terms.multiplier = times(match[2]);
		terms.value = Number(match[1]) * terms.multiplier;
	} else if ((match = price.match(/^\$(\d+)\s*per\s+tire$/i))) {
		terms.value = Number(match[1]);
		terms.per = "tire";
	} else if ((match = price.match(/^\$(\d+)\s*per\s+5-ft\.?\s*sq\.?$/i))) {
		const squares = footprintSquares(vehicle.footprint);
		terms.value = Number(match[1]) * (squares ? squares.width * squares.height : 1);
		if (!squares) terms.per = "square";
	} else if (/^\$\d+\s*[×x]\s*range$/i.test(price)) {
		terms.fuel = true;
		terms.value = refuelCost(vehicle.range ?? "", movement);
	}
	terms.time = workedTime(column.time, over);
	return terms;
}

/**
 * An install time as Table 4.28 prints it, with its "/×N" worked out for a vehicle some Sizes over Large: "3 days/×2"
 * in a Huge vehicle is "6 days". A time with no unit ("72/×2") is in hours, as its neighbours are. "" for N/A or none.
 * @param {string} text
 * @param {number} over Sizes over Large.
 * @returns {string}
 */
export function workedTime(text, over) {
	const value = plain(text ?? "");
	if (!value || value.toUpperCase() === "N/A") return "";
	const match = value.match(/^(\d+(?:\.\d+)?)\s*([a-z.]*)\s*\/\s*[×x]\s*(\d+)$/i);
	if (!match) return value;
	const amount = Number(match[1]) * Number(match[3]) ** over;
	return `${amount} ${match[2] || "hrs"}`;
}
