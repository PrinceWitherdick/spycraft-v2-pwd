/**
 * What each organization Site serves (Table 6.21, p395; p396; M143): an operational Site gives a member +4 and half
 * the delivery time with its own kind of Request only, not every Request of its gear category. Pure functions with no
 * Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 *
 * An entry is a gear pick as the pick catalog lists it (module/apps/pack-entries.js pickCatalog): its document `type`,
 * its pick `category` letter, `name`, `gearKind` and `system` (a weapon's `category`, a vehicle's `vehicleType`).
 *
 * The kinds are read from what the gear chapter lists each pick as:
 * - weapons by their table: melee and hurled weapons are the close-range ones (Dojo); handguns, rifles, shotguns and
 *   submachine guns the firearms (Firing Range); the rest (machine guns, flamethrowers, explosives, mortars, grenade,
 *   missile and rocket launchers, the weapons a Tactical, Indirect Fire, Guided or Explosives proficiency fires) the
 *   heavy weapons (Military Depot);
 * - vehicles by how they move (Airstrip, Harbor, Motor Pool), and Gadget Mechanisms at either lab, the Housing being
 *   chosen once the Mechanism arrives;
 * - the Resources, Security and Tradecraft picks by the kind their name gives (module/rules/gear-kinds.js).
 *
 * Table 6.21 lists the Media Studio's Invitation requests under Resources, but invitations are Security picks
 * (Table 4.12, p233), so the Site follows the pick.
 */

import { gearKindOf } from "./gear-kinds.js";
import { SITES } from "./organizations.js";
import { supportVariant } from "./resource-picks.js";
import { movementOf } from "./vehicles.js";
import { WEAPON_CATEGORIES } from "./weapons.js";

/** The proficiencies of the firearms (Tables 4.36–4.51): handguns, rifles (with the SAW), shotguns and SMGs. */
const FIREARM_PROFICIENCIES = Object.freeze(["handgun", "rifle", "shotgun", "submachineGun"]);

/** The melee and hurled weapon categories (Tables 4.30–4.35): the close-range weapons. */
const CLOSE_RANGE = Object.freeze(["unarmed", "blunt", "exoticBlunt", "edged", "exoticEdged", "hurled", "exoticHurled"]);

/**
 * Which kind of weapon request a weapon is (Table 6.21).
 * @param {string} category A key of WEAPON_CATEGORIES.
 * @returns {"closeRange"|"firearm"|"heavy"|null}
 */
export function weaponRequestKind(category) {
	if (CLOSE_RANGE.includes(category)) return "closeRange";
	const row = WEAPON_CATEGORIES[category];
	if (!row || category === "gadget") return null;
	return FIREARM_PROFICIENCIES.includes(row.proficiency) ? "firearm" : "heavy";
}

/** @param {string} name @param {string} start @returns {boolean} Whether a pick's name begins with the word. */
const named = (name, start) => new RegExp(`^\\s*${start}\\b`, "i").test(String(name ?? ""));

/** @param {{name?: string, gearKind?: string}} entry @returns {object} What the pick works as (gearKindOf). */
const kinds = (entry) => (entry.type === "gear" ? gearKindOf(entry.gearKind ?? entry.system?.gearKind ?? "", entry.name) : {});

/**
 * What each Site's requests are, as a test of a pick (Table 6.21). Ammunition, which no compendium lists, counts with
 * the firearms and the heavy weapons both.
 */
const SERVES = Object.freeze({
	advancedGarage: (entry) => entry.type === "mechanism",
	advancedLab: (entry) => entry.type === "mechanism",
	airstrip: (entry) => entry.type === "vehicle" && movementOf(entry.system?.vehicleType) === "air",
	armory: (entry) => entry.type === "armor",
	classroom: (entry) => kinds(entry).resourceKind === "skillTraining",
	cloningLab: (entry) => kinds(entry).pickKind === "bodies" && supportVariant("bodies", entry.name) === "clone",
	comsecCenter: (entry) => entry.type === "gear" && named(entry.name, "code"),
	dojo: (entry) => entry.type === "weapon" && weaponRequestKind(entry.system?.category) === "closeRange",
	firingRange: (entry) => entry.type === "ammunition" || (entry.type === "weapon" && weaponRequestKind(entry.system?.category) === "firearm"),
	harbor: (entry) => entry.type === "vehicle" && movementOf(entry.system?.vehicleType) === "water",
	hospital: (entry) => kinds(entry).pickKind === "medicalAssistance",
	// Contagions: the poisons and diseases of Table 4.70 (p289–290).
	hotLab: (entry) => ["poison", "diseaseSample"].includes(kinds(entry).pickKind),
	lawOffices: (entry) => entry.type === "gear" && named(entry.name, "legal help"),
	mediaStudio: (entry) => entry.type === "gear" && named(entry.name, "invitation"),
	militaryDepot: (entry) => entry.type === "ammunition" || (entry.type === "weapon" && weaponRequestKind(entry.system?.category) === "heavy"),
	motorPool: (entry) => entry.type === "vehicle" && movementOf(entry.system?.vehicleType) === "ground",
	prison: (entry) => kinds(entry).pickKind === "detention",
	recordsOffice: (entry) => entry.type === "gear" && named(entry.name, "dossier"),
	satelliteNetwork: (entry) => kinds(entry).pickKind === "reconnaissance",
	trainingGround: (entry) => kinds(entry).resourceKind === "featTraining"
});

/**
 * The gear categories a Site's requests come from: its Table 6.21 category, but Security for the Media Studio's
 * invitations (Table 4.12).
 * @param {string} key A key of SITES.
 * @returns {string[]} Category letters.
 */
export function siteCategories(key) {
	if (key === "mediaStudio") return ["S"];
	return [...(SITES[key] ?? [])];
}

/**
 * Whether a Site serves a pick: whether a Request for it takes the Site's +4 and half time (p396).
 * @param {string} key A key of SITES.
 * @param {object} entry A pick catalog entry.
 * @returns {boolean}
 */
export function siteServes(key, entry) {
	if (!entry || !SERVES[key]) return false;
	return siteCategories(key).includes(entry.category) && SERVES[key](entry);
}

/** The Sites whose Gadget requests are for one kind of Housing, which is chosen once the Mechanism arrives (Table 6.21). */
export const HOUSING_SITES = Object.freeze({ advancedGarage: "vehicle", advancedLab: "other" });
