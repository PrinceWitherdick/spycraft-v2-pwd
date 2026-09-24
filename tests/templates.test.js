import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative } from "node:path";
import Handlebars from "handlebars";
import { describe, expect, it } from "vitest";
import {
	ARMOR_SLOTS,
	ATTRIBUTES,
	CLASS_TIERS,
	GEAR_CATEGORIES,
	GEAR_TYPES,
	GRANT_TYPES,
	INSIGHT_TARGETS,
	PROFICIENCIES,
	SAVES,
	SKILLS,
	UPGRADE_TARGETS,
	VEHICLE_TYPES
} from "../module/config.js";
import { GC_DICE } from "../module/rules/action-dice.js";
import { CHECK_MODIFIER_LABELS, TAKE_REFUSALS } from "../module/rules/checks.js";
import { CHECK_MODES, CHECKS } from "../module/rules/checks-table.js";
import { CLASS_TABLE_NUMBERS } from "../module/rules/classes.js";
import { GROUP_MODES, GROUP_ROLES, TEAM_NEEDS } from "../module/rules/group-checks.js";
import { MODIFIER_TYPES } from "../module/rules/modifiers.js";
import { OPEN_KEYS } from "../module/rules/grants.js";
import { WEALTH_STATS } from "../module/rules/wealth.js";
import { ARMOR_TYPES, DELIVERY_TIMES, KIT_GRADES, LOADS, PICK_SOURCES } from "../module/rules/gear.js";
import { DAMAGE_TYPES, SIZES } from "../module/rules/gear-codes.js";
import { FIRE_MODES, VEHICLE_QUALITIES, WEAPON_CATEGORIES, WEAPON_QUALITIES } from "../module/rules/weapons.js";
import { GEAR_FLAGS, GEAR_LINKS, gearColumnLabels } from "../module/sheets/gear-columns.js";

// The agent sheet's tabs; the sheet itself needs Foundry to import.
const AgentSheetTabs = ["main", "skills", "career", "gear", "wealth", "notes"];

const root = join(import.meta.dirname, "..");
const systemManifest = JSON.parse(readFileSync(join(root, "system.json"), "utf8"));
const lang = JSON.parse(readFileSync(join(root, "languages/en.json"), "utf8"));

/** @returns {string[]} Every file under `dir` with the given extension. */
function walk(dir, extension) {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return walk(path, extension);
		return extname(entry.name) === extension ? [path] : [];
	});
}

const lookup = (key) => key.split(".").reduce((node, part) => node?.[part], lang);
const templates = walk(join(root, "templates"), ".hbs");
const scripts = [...walk(join(root, "module"), ".js"), join(root, "spycraft.js")];

describe("templates", () => {
	it.each(templates.map((file) => [relative(root, file), file]))("%s compiles", (_name, file) => {
		expect(() => Handlebars.precompile(readFileSync(file, "utf8"))).not.toThrow();
	});
});

describe("localization", () => {
	const quoted = [...templates, ...scripts].flatMap((file) =>
		[...readFileSync(file, "utf8").matchAll(/["'](spycraft\.[\w.]+)["']/g)].map((match) => match[1]));

	// Keys built at runtime from the config lists.
	const under = (prefix, keys) => keys.map((key) => `spycraft.${prefix}.${key}`);
	const describedGrants = Object.keys(GRANT_TYPES).filter((type) => !GRANT_TYPES[type].text);
	const built = [
		...under("attributes", ATTRIBUTES),
		...under("attributesAbbr", ATTRIBUTES),
		...under("skills", Object.keys(SKILLS)),
		...under("saves", Object.keys(SAVES)),
		...under("proficiencies", PROFICIENCIES),
		...under("insightTargets", INSIGHT_TARGETS),
		...under("tiers", CLASS_TIERS),
		...under("wealth", WEALTH_STATS),
		...under("classTable", CLASS_TABLE_NUMBERS),
		...under("agent.tabs", AgentSheetTabs),
		...under("grants.types", Object.keys(GRANT_TYPES)),
		...under("grants.describe", describedGrants),
		...under("grants.keys", OPEN_KEYS),
		...under("grants", ["unchosen", "rises", "risesEachLevel"]),
		...under("checks", [...new Set(CHECKS.map((check) => check.key))]),
		...under("check.modes", CHECK_MODES),
		...under("check.types", Object.keys(MODIFIER_TYPES)),
		...under("check.modifiers", CHECK_MODIFIER_LABELS),
		...under("check.cantTake", TAKE_REFUSALS),
		...under("dice.gcDie", Object.keys(GC_DICE)),
		...under("group.modes", GROUP_MODES),
		...under("group.roles", GROUP_ROLES),
		...under("group.needs", TEAM_NEEDS),
		...under("group.teamRoller", TEAM_NEEDS),
		...under("gearCategories", Object.keys(GEAR_CATEGORIES)),
		...under("pickSources", ["none", ...PICK_SOURCES]),
		...under("weaponCategories", Object.keys(WEAPON_CATEGORIES)),
		...under("fireModes", Object.keys(FIRE_MODES)),
		...under("vehicleTypes", VEHICLE_TYPES),
		...under("upgradeTargets", UPGRADE_TARGETS),
		...under("armorSlots", ARMOR_SLOTS),
		...under("armorTypes", Object.keys(ARMOR_TYPES)),
		...under("loads", LOADS),
		...under("sizes", Object.keys(SIZES)),
		...under("damageTypes", [...new Set(Object.values(DAMAGE_TYPES))]),
		...under("deliveryLocations", Object.keys(DELIVERY_TIMES)),
		...under("loadout.groups", GEAR_TYPES),
		...under("gear.kitEffects", Object.keys(KIT_GRADES)),
		...under("gearColumns", [...gearColumnLabels(), "caliber", "category", "weaponCategory", "slot", "armorType", "grade", "target",
			"vehicleType", "ground", "air", "water", "stockpiles"]),
		...under("gear", [...Object.values(GEAR_FLAGS).flat(), ...Object.values(GEAR_LINKS).flat().map((link) => link.label ?? link.key)]),
		...Object.keys(WEAPON_QUALITIES).flatMap((code) => under(`weaponQualities.${code}`, ["name", "hint"])),
		...Object.keys(VEHICLE_QUALITIES).flatMap((code) => under(`vehicleQualities.${code}`, ["name", "hint"])),
		...under("request", ["minutes", "hours"])
	];

	// Quoted keys that name a group of keys, such as a tab label prefix.
	const prefixes = new Set(["spycraft.agent.tabs"]);

	it.each([...new Set([...quoted, ...built])].filter((key) => !prefixes.has(key)))("%s exists", (key) => {
		expect(typeof lookup(key)).toBe("string");
	});

	it.each([...prefixes])("%s is a group of keys", (key) => {
		expect(typeof lookup(key)).toBe("object");
	});

	it("passes a value for every placeholder a template's string has", () => {
		for (const file of templates) {
			for (const [, key] of readFileSync(file, "utf8").matchAll(/\{\{localize ["'](spycraft\.[\w.]+)["']\s*\}\}/g)) {
				expect(lookup(key), `${relative(root, file)}: ${key}`).not.toMatch(/\{\w+\}/);
			}
		}
	});

	it("names every document type", () => {
		for (const [documentName, types] of Object.entries(systemManifest.documentTypes)) {
			for (const type of Object.keys(types)) {
				expect(lang.TYPES[documentName]?.[type], `${documentName}.${type}`).toBeTypeOf("string");
			}
		}
	});
});
