/**
 * Weapon categories, upgrade locations and the weapon and vehicle quality
 * catalogs (Chapter 4). Pure data and functions with no Foundry dependency.
 * Page numbers are PDF page indexes (printed page + 2).
 */

import { PROFICIENCIES } from "../config.js";
import { wholeNumber } from "./modifiers.js";
import { qualityParam } from "./gear-codes.js";

/** Fire modes by the letters the non-standard fire modes quality uses (p301, p304). */
export const FIRE_MODES = Object.freeze({ S: "single", B: "burst", F: "fullAuto" });

/**
 * Table 4.77: Weapon Basics (p301). Each category's proficiency, key
 * attribute, untrained attack penalty, Damage save bonus and fire modes.
 * - Grenade launchers use Tactical with Dex at targets in sight and Indirect
 *   with Int out of sight, so they list both (`indirect`).
 * - `suppressive`: SAWs and machine guns cover Str mod + 2 squares with
 *   Suppressive Fire. `fixedModes`: no effect may add fire modes.
 * - Vehicle weapons vary by type (VEHICLE_WEAPON_TYPES); their row fixes the save.
 */
export const WEAPON_CATEGORIES = Object.freeze({
	unarmed: { proficiency: "unarmed", attribute: "str", untrained: -2, save: null, modes: [] },
	blunt: { proficiency: "blunt", attribute: "str", untrained: -2, save: 10, modes: [] },
	exoticBlunt: { proficiency: "exoticBlunt", attribute: "str", untrained: -6, save: 5, modes: [] },
	edged: { proficiency: "edged", attribute: "str", untrained: -4, save: 8, modes: [] },
	exoticEdged: { proficiency: "exoticEdged", attribute: "str", untrained: -8, save: 6, modes: [] },
	hurled: { proficiency: "hurled", attribute: "dex", untrained: -2, save: 4, modes: [] },
	exoticHurled: { proficiency: "exoticHurled", attribute: "dex", untrained: -6, save: 3, modes: [] },
	backupPistol: { proficiency: "handgun", attribute: "dex", untrained: -6, save: 10, modes: ["S"] },
	holdoutPistol: { proficiency: "handgun", attribute: "dex", untrained: -6, save: 8, modes: ["S"] },
	servicePistol: { proficiency: "handgun", attribute: "dex", untrained: -4, save: 10, modes: ["S"] },
	serviceRevolver: { proficiency: "handgun", attribute: "dex", untrained: -4, save: 11, modes: ["S"] },
	backupRevolver: { proficiency: "handgun", attribute: "dex", untrained: -6, save: 10, modes: ["S"] },
	huntingRevolver: { proficiency: "handgun", attribute: "dex", untrained: -4, save: 11, modes: ["S"] },
	lightSmg: { proficiency: "submachineGun", attribute: "dex", untrained: -4, save: 6, modes: ["S", "B", "F"] },
	heavySmg: { proficiency: "submachineGun", attribute: "dex", untrained: -4, save: 8, modes: ["S", "B", "F"] },
	semiAutoRifle: { proficiency: "rifle", attribute: "dex", untrained: -4, save: 10, modes: ["S"] },
	assaultRifle: { proficiency: "rifle", attribute: "dex", untrained: -6, save: 10, modes: ["S", "B", "F"] },
	boltActionRifle: { proficiency: "rifle", attribute: "dex", untrained: -4, save: 10, modes: ["S"] },
	breakActionShotgun: { proficiency: "shotgun", attribute: "dex", untrained: -4, save: 8, modes: ["S"] },
	pumpActionShotgun: { proficiency: "shotgun", attribute: "dex", untrained: -4, save: 10, modes: ["S"] },
	semiAutoShotgun: { proficiency: "shotgun", attribute: "dex", untrained: -4, save: 10, modes: ["S"] },
	saw: { proficiency: "rifle", attribute: "dex", untrained: -6, save: 10, modes: ["B", "F"], suppressive: true },
	gpmg: { proficiency: "tactical", attribute: "dex", untrained: -8, save: 10, modes: ["B", "F"], suppressive: true },
	hmg: { proficiency: "tactical", attribute: "dex", untrained: -8, save: 10, modes: ["B", "F"], suppressive: true },
	flamethrower: { proficiency: "tactical", attribute: "dex", untrained: -8, save: 5, modes: ["S", "B", "F"] },
	explosive: { proficiency: "explosives", attribute: "int", untrained: -8, save: 2, modes: [] },
	mortar: { proficiency: "indirectFire", attribute: "int", untrained: -12, save: 11, modes: ["S"], fixedModes: true },
	grenadeLauncher: {
		proficiency: "tactical", attribute: "dex", untrained: -6, save: 8, modes: ["S"],
		indirect: { proficiency: "indirectFire", attribute: "int", untrained: -10 }
	},
	missileLauncher: { proficiency: "guided", attribute: "int", untrained: -10, save: 7, modes: ["S"], fixedModes: true },
	rocketLauncher: { proficiency: "tactical", attribute: "dex", untrained: -8, save: 7, modes: ["S"], fixedModes: true },
	vehicle: { proficiency: "vehicleWeapon", attribute: "dex", untrained: null, save: 14, modes: [] },
	// A gadget's Attack Mechanism (p281): a standard ranged attack that names no proficiency, so none is needed.
	gadget: { proficiency: null, attribute: "dex", untrained: 0, save: null, modes: ["S"] }
});

/** A vehicle weapon fired at a target out of sight uses Indirect with Int, at the same untrained penalty (p299–300). */
const OUT_OF_SIGHT = (untrained) => ({ proficiency: "indirectFire", attribute: "int", untrained });

/**
 * Vehicle weapons by type (p299–300): the proficiency, key attribute and
 * untrained penalty. Flamethrowers, grenade launchers and machine guns (Gatling
 * guns among them) otherwise follow the personal weapon's rules, its untrained
 * penalty and fire modes included. `indirect` is what applies out of the line of sight.
 * - `modes` (M119): artillery, bombs, cannons and torpedoes fire Single-Shot only "regardless of character abilities
 *   and other effects" (`fixedModes`), as missile launchers do by the personal rules (p316); rocket launchers fire
 *   Single-Shot, Burst or Full Auto (p300); machine guns follow the heavy machine gun's Burst and Full Auto (p300), a
 *   Gatling's Full Auto only (p303).
 */
export const VEHICLE_WEAPON_TYPES = Object.freeze({
	artillery: { proficiency: "vehicleWeapon", attribute: "dex", untrained: -12, indirect: OUT_OF_SIGHT(-12), modes: ["S"], fixedModes: true },
	bomb: { proficiency: "indirectFire", attribute: "int", untrained: -14, modes: ["S"], fixedModes: true },
	cannon: { proficiency: "vehicleWeapon", attribute: "dex", untrained: -12, indirect: OUT_OF_SIGHT(-12), modes: ["S"], fixedModes: true },
	flamethrower: { proficiency: "vehicleWeapon", attribute: "dex", untrained: WEAPON_CATEGORIES.flamethrower.untrained, modes: WEAPON_CATEGORIES.flamethrower.modes },
	grenadeLauncher: { proficiency: "vehicleWeapon", attribute: "dex", untrained: WEAPON_CATEGORIES.grenadeLauncher.untrained, modes: WEAPON_CATEGORIES.grenadeLauncher.modes },
	machineGun: { proficiency: "vehicleWeapon", attribute: "dex", untrained: WEAPON_CATEGORIES.hmg.untrained, modes: WEAPON_CATEGORIES.hmg.modes },
	missileLauncher: { proficiency: "guided", attribute: "int", untrained: -14, modes: ["S"], fixedModes: true },
	rocketLauncher: { proficiency: "vehicleWeapon", attribute: "dex", untrained: -12, indirect: OUT_OF_SIGHT(-12), modes: ["S", "B", "F"] },
	torpedo: { proficiency: "guided", attribute: "int", untrained: -14, modes: ["S"], fixedModes: true }
});

/**
 * The row whose fire modes a weapon follows: its vehicle weapon type's for a vehicle weapon (M119, p299–300), its
 * category's otherwise.
 * @param {string} category
 * @param {string} [subCategory]
 * @returns {{modes?: string[], fixedModes?: boolean}}
 */
export function fireModeRow(category, subCategory = "") {
	if (category === "vehicle") return VEHICLE_WEAPON_TYPES[subCategory] ?? WEAPON_CATEGORIES.vehicle;
	return WEAPON_CATEGORIES[category] ?? {};
}

/** The type each of Table 4.29's name prefixes stands for (p246–249). */
const VEHICLE_WEAPON_NAMES = Object.freeze({
	artillery: "artillery", bomb: "bomb", cannon: "cannon", flamethrower: "flamethrower", "gatling gun": "machineGun",
	"grenade launcher": "grenadeLauncher", "machine gun": "machineGun", "missile launcher": "missileLauncher",
	"rocket launcher": "rocketLauncher", torpedo: "torpedo"
});

/**
 * A vehicle weapon's type from its name, which Table 4.29 starts with the
 * type: "Cannon, 90mm", "Gatling gun, 20mm".
 * @param {string} name
 * @returns {string} A key of VEHICLE_WEAPON_TYPES, or "".
 */
export function vehicleWeaponType(name) {
	return VEHICLE_WEAPON_NAMES[String(name).split(",")[0].trim().toLowerCase()] ?? "";
}

/** A melee or hurled weapon's sub-category codes (p227, "Sub-Category (SC)"). */
export const WEAPON_SUB_CATEGORIES = Object.freeze(["AX", "BW", "CL", "FL", "HG", "HM", "KN", "MG", "PA", "PD", "SP", "ST", "SW", "TW", "WP"]);

/**
 * What kind of weapon it is, for a reader who doesn't know the model ("Walther PPK" is a holdout pistol): a melee or
 * hurled weapon's sub-category (Knife, Hand Grenade; p227), else its category (Service Pistol, Explosive; p301). A
 * vehicle weapon has none, since Table 4.29 starts its name with its type (p246–249), and nor does Unarmed.
 * @param {{category?: string, subCategory?: string}} [weapon]
 * @returns {string} A localization key (spycraft.weaponSubCategories.* or spycraft.weaponCategories.*), or "".
 */
export function weaponTypeKey({ category = "", subCategory = "" } = {}) {
	if (category === "vehicle" || category === "unarmed") return "";
	const sub = String(subCategory ?? "").trim().toUpperCase();
	if (WEAPON_SUB_CATEGORIES.includes(sub)) return `spycraft.weaponSubCategories.${sub}`;
	return Object.hasOwn(WEAPON_CATEGORIES, category) ? `spycraft.weaponCategories.${category}` : "";
}

/**
 * Table 4.80: Firearm Upgrade Locations (p317). Every firearm has an optics
 * location; these are the rail and underbarrel counts, which the non-standard
 * upgrade locations quality overrides. Rail and underbarrel upgrades exclude
 * each other unless the table allows both.
 */
export const UPGRADE_LOCATIONS = Object.freeze({
	backupPistol: { rail: 0, underbarrel: 0 },
	holdoutPistol: { rail: 0, underbarrel: 0 },
	servicePistol: { rail: 1, underbarrel: 0 },
	backupRevolver: { rail: 0, underbarrel: 0 },
	huntingRevolver: { rail: 1, underbarrel: 0 },
	serviceRevolver: { rail: 0, underbarrel: 0 },
	assaultRifle: { rail: 1, underbarrel: 1 },
	boltActionRifle: { rail: 1, underbarrel: 1 },
	semiAutoRifle: { rail: 1, underbarrel: 1 },
	breakActionShotgun: { rail: 1, underbarrel: 0 },
	pumpActionShotgun: { rail: 1, underbarrel: 0 },
	semiAutoShotgun: { rail: 1, underbarrel: 0 },
	lightSmg: { rail: 1, underbarrel: 0 },
	heavySmg: { rail: 1, underbarrel: 0 },
	saw: { rail: 1, underbarrel: 1 },
	gpmg: { rail: 1, underbarrel: 1 },
	hmg: { rail: 0, underbarrel: 0 }
});

/** Handgun, rifle, shotgun, submachine gun and machine gun categories: the firearms, which Table 4.80 lists. */
export const FIREARM_CATEGORIES = Object.freeze(Object.keys(UPGRADE_LOCATIONS));

/** Categories that can't take any weapon upgrade in the book (p317). */
export const NO_UPGRADE_CATEGORIES = Object.freeze(["explosive", "grenadeLauncher", "missileLauncher", "rocketLauncher"]);

/**
 * Weapon qualities (p303–304), by the code the tables use. `param` says what
 * follows in parentheses: a "number" (AP (3)), a "bonus" (TRP (+2)), a
 * "penalty" (INA (–2)) or free "text" (BLS (10 ft.), NFM (B/F)).
 */
export const WEAPON_QUALITIES = Object.freeze({
	ACC: { key: "accurized" },
	AIR: { key: "antiAircraft" },
	AP: { key: "armorPiercing", param: "number" },
	BLS: { key: "blast", param: "text" },
	BLD: { key: "bleed" },
	BLK: { key: "bulky" },
	CLS: { key: "collapsibleStock" },
	CMP: { key: "composite" },
	DEP: { key: "dependable" },
	DST: { key: "discreet" },
	FIN: { key: "finesse" },
	FRG: { key: "fragile" },
	GAT: { key: "gatling" },
	GAR: { key: "guard", param: "bonus" },
	GUI: { key: "guided", param: "text" },
	HDM: { key: "hardpointMounted" },
	HOK: { key: "hook", param: "bonus" },
	IMP: { key: "imprecise" },
	INA: { key: "inaccurate", param: "penalty" },
	IND: { key: "indirectFire" },
	INJ: { key: "injector" },
	INS: { key: "integralSuppressor" },
	KEN: { key: "keen", param: "bonus" },
	NKL: { key: "knuckles" },
	MAC: { key: "manualAction", param: "number" },
	MAS: { key: "massive" },
	NUL: { key: "nonStandardUpgradeLocations", param: "text" },
	NFM: { key: "nonStandardFireModes", param: "text" },
	ONE: { key: "oneShot" },
	ORN: { key: "ornamented" },
	OVH: { key: "overheat" },
	QKY: { key: "quirky" },
	RCH: { key: "reach", param: "number" },
	RGD: { key: "rugged" },
	SAF: { key: "safeAction" },
	SLA: { key: "slowAttack" },
	SLD: { key: "slowLoading", param: "number" },
	SPA: { key: "superiorAccuracy" },
	SUR: { key: "sureGrip" },
	SUS: { key: "susceptible", param: "text" },
	TKD: { key: "takedown" },
	TBR: { key: "threadedBarrel" },
	TOW: { key: "towable" },
	TRO: { key: "trainedOnly" },
	TPD: { key: "tripodMountable" },
	TRP: { key: "tripping", param: "bonus" },
	UNR: { key: "unreliable" },
	UPG: { key: "upgrades", param: "text" },
	// The Bag Full of Guns supplements' qualities (module/rules/books.js): This Is My Rifle p4 (LUG, MOD, NSP), Red Heat p3
	// (SUB), This Is My Gun p3 (CMF, MIN, MOD, PUN, SPL, 2RB) and Dragon's Fury p3 (PUN, SPL).
	CMF: { key: "camouflaged", param: "text" },
	LUG: { key: "limitedUpgrades" },
	MIN: { key: "minimumRange", param: "text" },
	MOD: { key: "modular", param: "text" },
	NSP: { key: "nonStandardProficiencies", param: "text" },
	PUN: { key: "punishing" },
	SPL: { key: "splash" },
	SUB: { key: "submersible", param: "text" },
	"2RB": { key: "twoRoundBurst" }
});

/**
 * Weapon qualities that cancel each other (p303): gaining the opposite of
 * one a weapon has loses both. Superior accuracy can't join imprecise or
 * inaccurate either.
 */
export const OPPOSED_WEAPON_QUALITIES = Object.freeze([
	["ACC", "IMP"], ["ACC", "INA"], ["BLK", "DST"], ["DEP", "UNR"], ["RGD", "FRG"]
]);

/** Vehicle qualities (p294–297), by code, with the same `param` meanings. */
export const VEHICLE_QUALITIES = Object.freeze({
	APP: { key: "advancedPassengerProtection", param: "number" },
	CMF: { key: "camouflaged", param: "text" },
	CAP: { key: "capitalScale" },
	CHF: { key: "chaffAndFlares", param: "text" },
	COM: { key: "comfortable" },
	CRW: { key: "crew", param: "text" },
	DEP: { key: "dependable" },
	DRN: { key: "drone", param: "text" },
	DUC: { key: "dualControls" },
	EJS: { key: "ejectionSeats" },
	ENV: { key: "environmentalTolerance", param: "text" },
	FSS: { key: "fireSuppressionSystem" },
	FMP: { key: "firmpoints", param: "number" },
	FLM: { key: "flammable" },
	FOR: { key: "forgiving" },
	GEV: { key: "groundEffectVehicle" },
	HDP: { key: "hardpoints", param: "number" },
	HAR: { key: "heavyArmor", param: "number" },
	HOB: { key: "highObservable" },
	HOT: { key: "hot" },
	JAM: { key: "jammingGear", param: "text" },
	LSP: { key: "lifeSupport", param: "text" },
	LVQ: { key: "livingQuarters", param: "text" },
	LOB: { key: "lowObservable" },
	LUX: { key: "luxury" },
	MUS: { key: "musclePowered" },
	ORD: { key: "offRoad" },
	OPN: { key: "open", param: "text" },
	PTP: { key: "passengerTrap" },
	PDC: { key: "pointDefenseCluster", param: "text" },
	PVI: { key: "poorVisibility" },
	RAR: { key: "reactiveArmor", param: "text" },
	RDD: { key: "redundantSystems" },
	RGD: { key: "rugged" },
	SEN: { key: "sensors", param: "text" },
	STB: { key: "stabilized" },
	TRK: { key: "tracked" },
	TRO: { key: "trainedOnly" },
	UNC: { key: "uncomfortable" },
	UNF: { key: "unforgiving" },
	UNP: { key: "unpowered" },
	UNR: { key: "unreliable" },
	VTL: { key: "verticalTakeoffAndLanding" },
	WPN: { key: "weapons", param: "text" },
	WND: { key: "windPowered" }
});

/** Vehicle qualities that cancel each other the same way (p294). */
export const OPPOSED_VEHICLE_QUALITIES = Object.freeze([
	["COM", "UNC"], ["DEP", "UNR"], ["FOR", "UNF"], ["HOB", "LOB"]
]);

/**
 * The critical hits that cost a vehicle or weapon a quality until it's repaired (p296, p304; M121): hot and ornamented
 * go with any critical hit, luxury with the second.
 */
export const SCARRED_AT = Object.freeze({ HOT: 1, ORN: 1, LUX: 2 });

/**
 * A vehicle's or weapon's qualities once the critical hits it has suffered take their toll (p296, p304): it loses hot
 * and ornamented at 1, and luxury at 2, until a Mechanics/Repair check restores them.
 * @param {{code: string, param?: string}[]} list Its qualities.
 * @param {number} crits Critical hits suffered since it was last repaired.
 * @returns {{qualities: {code: string, param?: string}[], lost: string[]}} What's left, and the codes lost.
 */
export function scarredQualities(list, crits) {
	const count = wholeNumber(crits);
	const gone = (quality) => count >= (SCARRED_AT[quality.code] ?? Infinity);
	const qualities = list ?? [];
	return { qualities: qualities.filter((quality) => !gone(quality)), lost: [...new Set(qualities.filter(gone).map((quality) => quality.code))] };
}

/**
 * A weapon's fire modes: its category's (a vehicle weapon's type's, M119), unless the non-standard fire modes
 * quality lists others, e.g. NFM (B/F) (p304).
 * @param {string} category A key of WEAPON_CATEGORIES.
 * @param {{code: string, param?: string}[]} [qualities] As parseQualities returns them.
 * @param {string} [subCategory] A vehicle weapon's type, a key of VEHICLE_WEAPON_TYPES.
 * @returns {string[]} Letters of FIRE_MODES.
 */
export function fireModes(category, qualities = [], subCategory = "") {
	const nfm = qualities.find((quality) => quality.code === "NFM");
	if (nfm?.param) return [...new Set(nfm.param.toUpperCase().split(/[^SBF]+/).filter(Boolean))];
	return [...(fireModeRow(category, subCategory).modes ?? [])];
}

/**
 * A firearm's upgrade locations: optics always, rail and underbarrel from
 * Table 4.80 unless the non-standard upgrade locations quality says
 * otherwise, e.g. NUL (2R/1U), where U allows underbarrel or rail (p304).
 * @param {string} category
 * @param {{code: string, param?: string}[]} [qualities]
 * @returns {{optics: number, rail: number, underbarrel: number}|null} Null for non-firearms.
 */
export function upgradeLocations(category, qualities = []) {
	const nul = qualities.find((quality) => quality.code === "NUL");
	// A launcher the book prints "NAP (1 optic)" on (Table 4.57, read as NUL, M119) has the optics it names and nothing else.
	if (!FIREARM_CATEGORIES.includes(category)) {
		const optics = Number(String(nul?.param ?? "").match(/(\d+)\s*optic/i)?.[1] ?? 0);
		return optics ? { optics, rail: 0, underbarrel: 0 } : null;
	}
	if (nul?.param) {
		const count = (letter) => Number(nul.param.toUpperCase().match(new RegExp(`(\\d+)\\s*${letter}\\b`))?.[1] ?? 0);
		const optics = Number(nul.param.match(/(\d+)\s*optic/i)?.[1] ?? 1);
		return { optics, rail: count("R"), underbarrel: count("U") };
	}
	return { optics: 1, ...UPGRADE_LOCATIONS[category] };
}

/**
 * @typedef {object} AttackAs
 * @property {string} proficiency
 * @property {string} attribute
 * @property {number} untrained The penalty without the proficiency.
 * @property {boolean} ranged    Fired at its range increment, as a firearm is, though its category is a melee one.
 * @property {number|null} maxIncrements The most range increments it reaches.
 */

/**
 * A weapon's own way of being attacked with, from its `attackAs` effect (Table 4.30's notes, p252; M137): pepper spray
 * uses Handgun with Dex at −2 untrained; the ranged stun gun Blunt with Dex at −4 in melee, and Handgun with Dex at −4
 * fired, out to 4 range increments. Null when the effect is missing or names no known proficiency or attribute.
 * @param {unknown} value
 * @param {{proficiencies: string[], attributes: string[]}} known
 * @returns {AttackAs|null}
 */
export function attackAsOf(value, { proficiencies, attributes }) {
	if (!value || typeof value !== "object") return null;
	if (!proficiencies.includes(value.proficiency) || !attributes.includes(value.attribute)) return null;
	const most = Math.trunc(Number(value.maxIncrements));
	return {
		proficiency: value.proficiency, attribute: value.attribute, untrained: Math.min(0, Math.trunc(Number(value.untrained)) || 0),
		ranged: Boolean(value.ranged), maxIncrements: most > 0 ? most : null
	};
}


/** The words a non-standard proficiencies quality may use for a proficiency, by its key (NSP; F-063). */
const NSP_WORDS = Object.freeze({ indirect: "indirectFire", "indirect fire": "indirectFire", smg: "submachineGun", "submachine gun": "submachineGun" });

/**
 * The category a weapon with non-standard proficiencies is handled as (NSP, Bag Full of Guns: This Is My Rifle p4;
 * F-063): the first in Table 4.77 whose proficiency the brackets name, with the second named as its out-of-sight one
 * when there is one ("tactical/indirect" is a grenade launcher), so its proficiency, attribute and untrained penalty
 * are that category's. Null when the weapon's own category already is, or the brackets name none.
 * @param {string} category The weapon's own.
 * @param {string|null|undefined} param The quality's brackets.
 * @returns {string|null} A key of WEAPON_CATEGORIES.
 */
export function nonStandardCategory(category, param) {
	const named = String(param ?? "").toLowerCase().split("/").map((word) => word.trim()).filter(Boolean)
		.map((word) => NSP_WORDS[word] ?? PROFICIENCIES.find((key) => key.toLowerCase() === word.replace(/\s+/g, "")) ?? null);
	if (!named.length || named.includes(null)) return null;
	const [sighted, outOfSight = null] = named;
	const fits = (row) => row.proficiency === sighted && (row.indirect?.proficiency ?? null) === outOfSight;
	if (WEAPON_CATEGORIES[category] && fits(WEAPON_CATEGORIES[category])) return null;
	return Object.keys(WEAPON_CATEGORIES).find((key) => fits(WEAPON_CATEGORIES[key])) ?? null;
}

/**
 * How a character attacks with a weapon of a category (Table 4.77, p301):
 * the attribute, and the penalty if they lack the proficiency. A vehicle
 * weapon's type decides these instead (p299–300). The quirky quality adds 4
 * to that penalty and trained only forbids untrained attacks (p304).
 * @param {string} category
 * @param {object} options
 * @param {string[]} options.proficiencies The attacker's proficiencies.
 * @param {{code: string}[]} [options.qualities]
 * @param {string} [options.subCategory]     A vehicle weapon's type, a key of VEHICLE_WEAPON_TYPES.
 * @param {boolean} [options.indirect=false] A grenade launcher or vehicle weapon fired out of sight.
 * @param {AttackAs|null} [options.as=null] The weapon's own proficiency, attribute and penalty (attackAsOf).
 * @returns {{proficiency: string, attribute: string, trained: boolean, penalty: number, allowed: boolean}}
 */
export function attackBasics(category, { proficiencies, qualities = [], subCategory = "", indirect = false, as = null }) {
	const vehicle = category === "vehicle" ? VEHICLE_WEAPON_TYPES[subCategory] : null;
	// A weapon with non-standard proficiencies is handled as the category they name (NSP; F-063).
	const handledAs = vehicle ? null : nonStandardCategory(category, qualityParam(qualities, "NSP"));
	const base = vehicle ?? WEAPON_CATEGORIES[handledAs ?? category] ?? WEAPON_CATEGORIES.unarmed;
	const sighted = indirect && base.indirect ? { ...base, ...base.indirect } : base;
	const row = as && !indirect ? { ...sighted, proficiency: as.proficiency, attribute: as.attribute, untrained: as.untrained } : sighted;
	const trained = row.proficiency === null || proficiencies.includes(row.proficiency);
	const has = (code) => qualities.some((quality) => quality.code === code);
	const penalty = trained ? 0 : (row.untrained ?? 0) - (has("QKY") ? 4 : 0);
	return { proficiency: row.proficiency, attribute: row.attribute, trained, penalty, allowed: trained || !has("TRO") };
}

/** A camouflaged weapon's bonus in its terrain (CMF, Bag Full of Guns: This Is My Gun p3; F-063). */
export const CAMOUFLAGED_BONUS = 1;

/**
 * The rules a camouflaged weapon gives its carrier (CMF; F-063): in the terrain its finish matches, +1 to hide it in the
 * scenery (Sneak/Stash Item) and to set an ambush with it (Tactics/Ambush). The map can't say what terrain the
 * character is in, so each is a box the roller ticks.
 * @param {{name: string, qualities: {code: string, param?: string}[]}[]} weapons The carried weapons.
 * @returns {object[]}
 */
export function camouflagedRules(weapons) {
	return weapons.flatMap(({ name, qualities }, index) => {
		const quality = (qualities ?? []).find((entry) => entry.code === "CMF");
		if (!quality) return [];
		const terrain = String(quality.param ?? "").trim();
		return [{
			id: `camouflaged-${index}`, kind: "modifier", roll: "skill", value: CAMOUFLAGED_BONUS,
			when: { check: ["sneak.stashItemScenery", "tactics.ambush"], ask: true },
			text: terrain ? `${name}, in its terrain (${terrain})` : `${name}, in its terrain`
		}];
	});
}

/**
 * A modular weapon's configurations (MOD, Bag Full of Guns: This Is My Gun p3, This Is My Rifle p4; F-063) are the
 * catalogue's entries named for the weapon and then the configuration: "FN S.C.A.R.-L (Mk. 16), 5.56×45mm NATO, Sniper".
 * @param {string} name
 * @returns {{base: string, configuration: string}}
 */
export function modularName(name) {
	const text = String(name ?? "").trim();
	const cut = text.lastIndexOf(", ");
	return cut < 0 ? { base: text, configuration: "" } : { base: text.slice(0, cut), configuration: text.slice(cut + 2) };
}

/**
 * The other configurations of a modular weapon among the catalogue's names (MOD; F-063).
 * @param {string} name The weapon's.
 * @param {string[]} names The catalogue's.
 * @returns {string[]}
 */
export function modularConfigurations(name, names) {
	const { base, configuration } = modularName(name);
	if (!configuration) return [];
	return names.filter((other) => other !== name && modularName(other).base === base && modularName(other).configuration);
}

/**
 * The fields of an owned modular weapon that are its own rather than its configuration's (MOD; code review): its pick
 * and where it is, its rounds and magazines, whether it's in hand, its harm and repairs, and what was done to it. A
 * rebuild keeps them, so it neither reloads nor repairs the weapon, nor puts it away (module/actions/modular.js).
 */
export const MODULAR_KEPT_FIELDS = Object.freeze([
	"carried", "installedIn", "pick", "quantity", "includedWith", "awaySince", "power",
	"failedSaves", "shoddy", "sabotage", "repairBarred", "disabled", "optimized", "fault", "criticalsTaken",
	"ammoChoice", "shots", "reloads", "partials", "loadedAmmo", "magazine", "secondShots", "secondAmmo", "secondMagazine",
	"chambers", "stockpileAmmo", "hardpointReloads", "heat",
	"ready", "apart", "assemblySpent", "switched", "unwound", "windSpent", "mountedOn", "standalone", "mount", "scale"
]);

/**
 * A configuration's stat line, as a modular weapon rebuilt into it takes it: the catalogue entry's system data without
 * the fields that stay the weapon's own (MODULAR_KEPT_FIELDS; MOD, F-063).
 * @param {object} system The configuration's system data.
 * @returns {object}
 */
export function modularStatLine(system) {
	return Object.fromEntries(Object.entries(system ?? {}).filter(([key]) => !MODULAR_KEPT_FIELDS.includes(key)));
}
