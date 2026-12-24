/**
 * The compendium sources in packs/src: every entry is complete, cites its
 * page (docs/LEGAL.md), and holds data the sheets can use. Prerequisites
 * must parse into terms that name real feats, class tables must describe
 * every ability they list, and links between entries must resolve.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GM_TOOLKIT_IMAGE } from "../module/actions/gm-toolkit.js";
import { REQUEST_MACRO_COMMAND, REQUEST_MACRO_IMAGE, TOOLKIT_MACRO_COMMAND } from "../module/actions/toolkit-macro.js";
import { NEW_AGENT_IMAGE, NEW_AGENT_MACRO_COMMAND } from "../module/apps/new-agent-macro.js";
import { IMPORT_MACRO_COMMAND, IMPORT_MACRO_IMG } from "../module/importer/macro.js";
import { ARMOR_SLOTS, ATTRIBUTES, FEAT_TREES, GRANT_TYPES, ORIGIN_CATEGORIES, ORIGIN_TYPES, SKILLS, UPGRADE_TARGETS, VEHICLE_TYPES } from "../module/config.js";
import { CHECKS } from "../module/rules/checks-table.js";
import { ARCHETYPES } from "../module/archetypes/index.js";
import { EFFECT_KINDS } from "../module/rules/effect-catalogue.js";
import { abilityKey, abilityLevels, maxClassLevel } from "../module/rules/classes.js";
import { unknownQualities } from "../module/rules/gear-codes.js";
import { grantKeys, totalGrants, upgradeOriginGrants } from "../module/rules/grants.js";
import { deriveNpc } from "../module/rules/npc.js";
import { EFFECTS, EFFECT_KEYS, FEAT_RULE_FIELDS } from "../module/rules/feat-rules.js";
import { ruleProblems } from "../module/rules/rule-problems.js";
import { GEAR_RULE_FIELDS } from "../module/rules/gear-rules.js";
import { NPC_QUALITIES } from "../module/rules/npc-qualities.js";
import { GOALS, SITES, TURNING_POINTS, deriveOrganization } from "../module/rules/organizations.js";
import { STRATEGIES, findStrategy } from "../module/rules/conflict-strategies.js";
import { CONFLICT_KEYS } from "../module/rules/conflicts.js";
import { EXPECTED_PAGES, sourcePage } from "../module/rules/book-text.js";
import { BOOK_LIST, EXPANSIONS, sourceBook } from "../module/rules/books.js";
import { parsePrerequisites, referencedFeats } from "../module/rules/prerequisites.js";
import { VEHICLE_QUALITIES, VEHICLE_WEAPON_TYPES, WEAPON_CATEGORIES, WEAPON_QUALITIES } from "../module/rules/weapons.js";
import { VEHICLE_UPGRADE_EFFECTS } from "../module/rules/vehicle-upgrades.js";
import { SYSTEM_ID, SYSTEM_PATH } from "../module/system-id.js";
import { TEST_MACROS, TEST_MACRO_FLAG, TEST_MACRO_IMG } from "../module/test-macros.js";
import { ROOT, folderChain, readPack, systemFile } from "../scripts/files.js";
import { escapeRegExp } from "../scripts/parse/text.js";
import { PLACEHOLDER_CLASS_ICONS } from "../scripts/parse/documents.js";

const { packs } = JSON.parse(readFileSync(join(ROOT, "system.json"), "utf8"));

/** Every document in a pack's sources. */
const load = (name) => [...readPack(name)].map(([file, doc]) => ({ file, ...doc }));

const documents = Object.fromEntries(packs.map((pack) => [pack.name, load(pack.name)]));
const items = (name) => documents[name].filter((doc) => doc._key.startsWith("!items!"));
const everyItem = Object.entries(documents).flatMap(([pack, docs]) => docs.filter((doc) => doc._key.startsWith("!items!")).map((doc) => ({ pack, doc })));

/** Every piece of text an entry shows. */
const textsOf = (doc) => [doc.system.description, ...(doc.system.abilities ?? []).map((ability) => ability.description)];

const featNames = new Set(items("feats").map((doc) => doc.name.toLowerCase()));
/** A named feat exists, allowing a chosen parenthetical: "Extra Gear (Security)" is Extra Gear. */
const featExists = (name) => [name, name.replace(/ \([^)]*\)$/, "")].some((candidate) => featNames.has(candidate.toLowerCase()));

describe("compendium sources", () => {
	it("hold the whole of M3", () => {
		expect(items("classes")).toHaveLength(30);
		expect(items("talents")).toHaveLength(28);
		expect(items("specialties")).toHaveLength(40);
		expect(items("feats")).toHaveLength(314);
	});

	it.each(packs.map((pack) => [pack.name]))("%s: ids are unique and keys match them", (name) => {
		const ids = documents[name].map((doc) => doc._id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const doc of documents[name]) {
			expect(doc._id).toMatch(/^[A-Za-z0-9]{16}$/);
			expect(doc._key).toMatch(new RegExp(`^!(items|folders|actors|macros|journal)!${doc._id}$`));
		}
	});

	it("put each entry in a folder that exists", () => {
		for (const docs of Object.values(documents)) {
			const folders = new Set(docs.filter((doc) => doc._key.startsWith("!folders!")).map((doc) => doc._id));
			for (const doc of docs) if (doc.folder) expect(folders.has(doc.folder), doc.name).toBe(true);
		}
	});

	it("cite the book and page on every entry (OGL §8)", () => {
		const titles = BOOK_LIST.map((book) => escapeRegExp(book.title)).join("|");
		const source = new RegExp(`^(?:${titles}) p\\d+$`);
		for (const { doc } of everyItem) expect(doc.system.source, doc.name).toMatch(source);
	});

	it("hold each supplement's gear, cited within its pages, in a folder named for it", () => {
		for (const book of EXPANSIONS) {
			const own = everyItem.filter(({ doc }) => sourceBook(doc.system.source).key === book.key);
			expect(own.length, book.title).toBeGreaterThan(0);
			for (const { pack, doc } of own) {
				expect(sourcePage(doc.system.source), doc.name).toBeLessThanOrEqual(book.pages);
				// The folder it sits in, or one above that, is the book's.
				const folders = new Map(documents[pack].filter((d) => d._key.startsWith("!folders!")).map((d) => [d._id, d]));
				const names = folderChain(folders, doc.folder).map((folder) => folder.name);
				expect(names, `${doc.name} in ${names.join(" / ")}`).toContain(book.short);
			}
		}
	});

	it("describe every entry", () => {
		for (const { doc } of everyItem) expect(doc.system.description.trim(), doc.name).not.toBe("");
	});

	it("keep product names out of the text", () => {
		for (const { doc } of everyItem) {
			for (const text of textsOf(doc)) {
				expect(text.replace(/@UUID\[[^\]]*\]/g, ""), doc.name).not.toMatch(/\b(Spycraft|AEG|Alderac|Crafty Games)\b/i);
			}
		}
	});

	it("write \"an\" before a vowel's sound: \"an Analysis check\", \"an academic theme\" (F-098, F-212)", () => {
		const slips = [];
		for (const { doc } of everyItem) {
			for (const text of textsOf(doc)) {
				for (const match of String(text ?? "").matchAll(/\b[Aa] (Analysis|Acrobatics|Athletics|Electronics|Investigation|Impress|Intimidate|academic|exotic|entertainment|opponent|ally|enemy|item|action|attack)\b/g)) slips.push(`${doc.name}: ${match[0]}`);
			}
		}
		expect(slips).toEqual([]);
	});

	it("link only to entries that exist", () => {
		const ids = new Map(Object.entries(documents).map(([pack, docs]) => [pack, new Set(docs.map((doc) => doc._id))]));
		for (const { doc } of everyItem) {
			for (const text of textsOf(doc)) {
				for (const [, pack, id] of text.matchAll(/@UUID\[Compendium\.[\w-]+\.(\w+)\.Item\.(\w+)\]/g)) {
					expect(ids.get(pack)?.has(id), `${doc.name} links ${pack}.${id}`).toBe(true);
				}
			}
		}
	});

	it("show only pictures the system has", () => {
		for (const doc of Object.values(documents).flat()) {
			if (doc.img?.startsWith(`${SYSTEM_PATH}/`)) expect(existsSync(systemFile(doc.img)), doc.name).toBe(true);
		}
	});
});

describe("feats (p172–211)", () => {
	it("belong to a tree", () => {
		for (const doc of items("feats")) expect(FEAT_TREES, doc.name).toContain(doc.system.tree);
	});

	it("have prerequisites that name real feats", () => {
		for (const doc of items("feats")) {
			for (const name of referencedFeats(parsePrerequisites(doc.system.prerequisites))) {
				expect(featExists(name.replace(/ \(any\)$/, "")), `${doc.name} needs "${name}"`).toBe(true);
			}
		}
	});
});

describe("classes (p32–87)", () => {
	it.each(items("classes").map((doc) => [doc.name, doc]))("%s has a full table", (_name, doc) => {
		expect(doc.system.table).toHaveLength(maxClassLevel(doc.system.tier));
		expect(doc.system.classSkills.length).toBeGreaterThan(0);
		for (const skill of doc.system.classSkills) expect(Object.keys(SKILLS)).toContain(skill);
	});

	it.each(items("classes").map((doc) => [doc.name, doc]))("%s describes every ability its table names", (_name, doc) => {
		const described = new Map(doc.system.abilities.map((ability) => [abilityKey(ability.name), ability.description]));
		// Bonus feats are a class feature every table shares, but they still get a description.
		for (const { key, text } of abilityLevels(doc.system.table)) {
			expect(described.get(key)?.trim(), `${doc.name}: ${text}`).toBeTruthy();
		}
		expect(described.has(abilityKey(doc.system.coreAbility)), `${doc.name} core ability`).toBe(true);
	});

	it("count each ability's uses by the period its words give (F-215, F-262)", () => {
		const row = (name, level) => items("classes").find((doc) => doc.name === name).system.table[level - 1].abilities;
		// Global Search is per mission at Level 20 too (p48); Cunning Plan per scene, Renaissance Man per mission (p81).
		expect(row("Sleuth", 20)).toMatch(/global search 2\/mission/i);
		const schemer = items("classes").find((doc) => doc.name === "Schemer").system.table.map((entry) => entry.abilities).join(", ");
		expect(schemer).not.toMatch(/(cunning plan|renaissance man) \d\/session/i);
		expect(schemer).toMatch(/cunning plan 2\/scene/i);
		expect(schemer).toMatch(/renaissance man 2\/mission/i);
		// Behind the Scenes reaches DC 20, 30 and 40, as its words say (p32; Alex's ruling, 2026-12-13).
		const advocate = items("classes").find((doc) => doc.name === "Advocate").system.table.map((entry) => entry.abilities).join(", ");
		for (const dc of [20, 30, 40]) expect(advocate).toContain(`(DC ${dc})`);
		expect(advocate).not.toContain("(DC 10)");
	});

	it("give each class a picture of its own", () => {
		for (const doc of items("classes")) {
			expect(PLACEHOLDER_CLASS_ICONS, doc.name).not.toContain(doc.img);
			// A picture set by hand is kept (scripts/parse/documents.js), but one of the system's own must be there.
			if (doc.img.startsWith(`${SYSTEM_PATH}/`)) expect(existsSync(systemFile(doc.img)), doc.img).toBe(true);
		}
		expect(new Set(items("classes").map((doc) => doc.img)).size, "no two classes share a picture").toBe(items("classes").length);
	});

	it("give only expert classes prerequisites, naming real feats", () => {
		for (const doc of items("classes")) {
			expect(Boolean(doc.system.prerequisites), doc.name).toBe(doc.system.tier === "expert");
			for (const name of referencedFeats(parsePrerequisites(doc.system.prerequisites))) {
				expect(featExists(name), `${doc.name} needs "${name}"`).toBe(true);
			}
		}
	});
});

/**
 * Each gear type's `system` fields, as module/data-models/gear.js defines
 * them. The models need Foundry to load, so the lists are kept here; a field
 * added to a model needs adding here and to the parser (scripts/parse/gear.js).
 * A weapon's `animation` is written by hand where it's set, and kept by a re-parse.
 */
const GEAR_BASE = ["description", "source", "caliber", "weight", "quantity", "complexity", "year", "streetValue", "includes", "pick", "carried"];
const GEAR_FIELDS = {
	gear: [...GEAR_BASE, "category", "powerRating", "cap", "range", "sizeHands", "battery", "damageSave", "reputation", "reputationOnly", "perTeam"],
	kit: [...GEAR_BASE, "kit", "grade", "size", "portable"],
	mechanism: [...GEAR_BASE, "powerRating", "cap", "range", "sizeHands", "battery", "damageSave", "housing", "reputation", "reputationOnly"],
	weapon: [...GEAR_BASE, "category", "damage", "errorThreat", "ammo", "recoil", "range", "sizeHands", "qualities", "subCategory", "upgrades",
		"upgradeCost", "time", "installedIn"],
	armor: [...GEAR_BASE, "slot", "armorType", "damageReduction", "resistances", "defensePenalty", "armorCheckPenalty", "speed", "noticeDc",
		"upgrades", "traumaPlates", "worn"],
	upgrade: [...GEAR_BASE, "slot", "worn", "target", "cost", "availableFor", "location", "time", "group", "ground", "air", "water", "damageReduction",
		"resistances", "defensePenalty", "armorCheckPenalty", "speed", "noticeDc", "damage", "errorThreat", "sizeHands", "qualities", "installedIn"],
	ammunition: [...GEAR_BASE, "availableFor", "damage", "errorThreat", "qualities", "cost", "firstStockpile", "stockpiles", "weapon"],
	vehicle: [...GEAR_BASE, "vehicleType", "size", "occupancy", "accelerationTurning", "mph", "defenseSave", "upgrades", "cargo", "rangeFuel",
		"qualities", "maxDepth", "perTeam", "reputation", "reputationOnly", "optionRows"]
};

/**
 * Qualities the book prints that neither catalog lists (p226–227, p303–304):
 * the smoke grenade's smoke cloud, the automatic grenade launchers' NAP and
 * two launchers' ACS sights. They're kept as printed.
 */
const PRINTED_QUALITIES = new Set(["Smoke (25 ft. radius)", "NAP (1 optic)", "ACS (4x telescopic sight, 9× night vision sight)", "ACS (2× telescopic sight)"]);

/** Kits no skill check names as its Gear, though the kit list has them (p215–217). */
const KITS_WITHOUT_CHECKS = new Set(["Chemistry Kit"]);

/** The parts of a quality list that don't parse to a code in the catalog, other than those printed ones. */
const unlistedQualities = (text, catalog) => unknownQualities(text, catalog).filter((part) => !PRINTED_QUALITIES.has(part));

describe("gear (p213–323)", () => {
	const gearItems = ["gear", "gadgets", "armor", "weapons", "vehicles", "upgrades"].flatMap((pack) => items(pack).map((doc) => ({ pack, doc })));
	/** The rulebook's entries of a type; the supplements' are counted apart (module/rules/books.js). */
	const count = (pack, type) => items(pack).filter((doc) => doc.type === type && sourceBook(doc.system.source).core).length;
	/** The folders of what no pick buys: the Common Items and the trailers (M120). */
	const unpicked = new Set(["gear", "vehicles"].flatMap((pack) => documents[pack])
		.filter((doc) => doc._key.startsWith("!folders!") && ["Common Items", "Trailers"].includes(doc.name)).map((doc) => doc._id));

	it("hold every pick table, kit and upgrade", () => {
		// M120 adds the 5 sample Common Items with rules (p214; scripts/parse/gear.js COMMON_ITEMS).
		expect(count("gear", "gear")).toBe(254);
		expect(count("gear", "kit")).toBe(48);
		expect(count("gadgets", "mechanism")).toBe(108);
		expect(count("armor", "armor")).toBe(43);
		expect(count("weapons", "weapon")).toBe(456);
		// M120 keeps the tractor-trailer's 4 option rows on the tractor itself (Table 4.19, p240).
		expect(count("vehicles", "vehicle")).toBe(205);
		// With the two the book describes but no table lists: the bows' optic mount (p319) and tactical goggles (p287;
		// scripts/parse/gear.js EXTRA_UPGRADES).
		expect(count("upgrades", "upgrade")).toBe(156);
		expect(count("upgrades", "weapon")).toBe(62);
		// M119 adds the missile, BS-1 grenade and vehicle-reload rows the footnotes give (scripts/parse/gear.js EXTRA_AMMUNITION).
		expect(count("upgrades", "ammunition")).toBe(175);
	});

	it("keep exactly their model's fields", () => {
		for (const { doc } of gearItems) {
			// Rules are written only for the entries that have them (module/rules/gear-rules.js), with their version.
			const written = GEAR_RULE_FIELDS.filter((key) => key in doc.system);
			expect(written.length === 0 || written.length === GEAR_RULE_FIELDS.length, `${doc.name}: rules and rulesVersion`).toBe(true);
			// So is the animation a weapon names where its category can't tell (module/rules/effect-catalogue.js).
			if ("animation" in doc.system) expect(doc.type === "weapon" && EFFECT_KINDS.includes(doc.system.animation), `${doc.name}: animation`).toBe(true);
			const keys = Object.keys(doc.system).filter((key) => !GEAR_RULE_FIELDS.includes(key) && key !== "animation");
			expect(keys.sort(), `${doc.name} (${doc.type})`).toEqual([...GEAR_FIELDS[doc.type]].sort());
			expect(Object.keys(doc.system.pick).sort()).toEqual(["category", "source"]);
		}
	});

	it("sit at a Caliber the tables have", () => {
		for (const { doc } of gearItems) {
			expect(doc.system.caliber, doc.name).toBeGreaterThanOrEqual(0);
			expect(doc.system.caliber, doc.name).toBeLessThanOrEqual(5);
			// Vehicle weapons are bought with vehicle upgrades, not picks (p248).
			const picked = ["gear", "weapon", "armor", "vehicle", "mechanism", "kit"].includes(doc.type) && doc.system.category !== "vehicle";
			// No pick buys a Common Item (p214) or a trailer, which comes with its tractor for an upgrade (Table 4.19 *, p240; M120).
			if (picked && !unpicked.has(doc.folder)) expect(doc.system.caliber, doc.name).toBeGreaterThanOrEqual(1);
			if (unpicked.has(doc.folder)) expect(doc.system.caliber, doc.name).toBe(0);
		}
		expect(gearItems.filter(({ doc }) => unpicked.has(doc.folder)).map(({ doc }) => doc.name).sort()).toEqual([
			"Binoculars", "Fatigues", "Flashlight", "Tactical/headset radio, basic", "Torch",
			"Trailer, box/cooler", "Trailer, car transport", "Trailer, flatbed", "Trailer, tanker"
		]);
	});

	it("give weapons a category and qualities from the catalog", () => {
		for (const { doc } of gearItems.filter(({ doc }) => doc.type === "weapon")) {
			expect(Object.keys(WEAPON_CATEGORIES), doc.name).toContain(doc.system.category);
			expect(unlistedQualities(doc.system.qualities, WEAPON_QUALITIES), doc.name).toEqual([]);
			if (doc.system.category === "vehicle") expect(Object.keys(VEHICLE_WEAPON_TYPES), doc.name).toContain(doc.system.subCategory);
		}
	});

	it("give vehicles a type and qualities from the catalog", () => {
		for (const doc of items("vehicles")) {
			expect(VEHICLE_TYPES, doc.name).toContain(doc.system.vehicleType);
			expect(unlistedQualities(doc.system.qualities, VEHICLE_QUALITIES), doc.name).toEqual([]);
		}
	});

	it("give armor a slot, and list only included items that exist", () => {
		const names = new Set(items("armor").map((doc) => doc.name));
		for (const doc of items("armor")) {
			expect(ARMOR_SLOTS, doc.name).toContain(doc.system.slot);
			for (const name of doc.system.includes) expect(names.has(name), `${doc.name} includes ${name}`).toBe(true);
		}
	});

	it("aim upgrades at a weapon, armor or a vehicle", () => {
		for (const doc of items("upgrades").filter((entry) => entry.type === "upgrade")) expect(UPGRADE_TARGETS, doc.name).toContain(doc.system.target);
	});

	it("give armor upgrades worn on their own a slot other than armor (p286–288)", () => {
		const upgrades = items("upgrades").filter((entry) => entry.type === "upgrade");
		for (const doc of upgrades) {
			expect(doc.system.target === "armor" ? ["", "helmet", "shield", "other"] : [""], doc.name).toContain(doc.system.slot);
		}
		const slotted = upgrades.filter((doc) => doc.system.slot).map((doc) => doc.system.slot);
		expect(slotted.filter((slot) => slot === "helmet")).toHaveLength(7);
		expect(slotted.filter((slot) => slot === "shield")).toHaveLength(3);
	});

	it("name kits the way skill checks do", () => {
		const gear = new Set(CHECKS.flatMap((check) => [check.gear ?? []].flat()));
		for (const doc of items("gear").filter((entry) => entry.type === "kit")) {
			expect(gear.has(doc.system.kit) || KITS_WITHOUT_CHECKS.has(doc.system.kit), doc.system.kit).toBe(true);
			expect(doc.system.kit).not.toMatch(/’/);
		}
	});
});

describe("origins (p19–28)", () => {
	it.each([...items("talents"), ...items("specialties")].map((doc) => [doc.name, doc]))("%s has valid grants", (_name, doc) => {
		expect(doc.system.grants.length).toBeGreaterThan(0);
		for (const grant of doc.system.grants) {
			const config = GRANT_TYPES[grant.type];
			expect(config, `${doc.name}: ${grant.type}`).toBeDefined();
			if (config.keys) expect(grantKeys(grant.type), `${doc.name}: ${grant.type}`).toContain(grant.key);
			if (config.text) expect(grant.text, `${doc.name}: ${grant.type}`).not.toBe("");
			expect(grant.choice).toBe("");
		}
	});

	it("each have one of their half's types for the builder's filter, and every type is used", () => {
		for (const type of ORIGIN_TYPES) {
			const docs = items(type === "talent" ? "talents" : "specialties");
			for (const doc of docs) expect(ORIGIN_CATEGORIES[type], doc.name).toContain(doc.system.category);
			for (const category of ORIGIN_CATEGORIES[type]) expect(docs.some((doc) => doc.system.category === category), category).toBe(true);
		}
	});

	it("write contacts, fortes, Spending Cash and raised maximum ranks as grants, not notes (p20–28)", () => {
		const embedded = documents.npcs.flatMap((doc) => doc.items ?? []).filter((item) => ["talent", "specialty"].includes(item.type));
		for (const doc of [...items("talents"), ...items("specialties"), ...embedded]) {
			expect(upgradeOriginGrants(doc.system.grants), doc.name).toBe(doc.system.grants);
		}
		const contacts = (name) => totalGrants([...items("talents"), ...items("specialties")].find((doc) => doc.name === name).system.grants, 1).contacts;
		expect(contacts("Shrewd")).toBe(2);
		expect(contacts("Journalist")).toBe(2);
		expect(contacts("Wanderer")).toBe(1);
	});

	it("write their in-play benefits as rules that pass the checks (M40)", () => {
		const problems = [];
		for (const doc of [...items("talents"), ...items("specialties")]) {
			// Test Subject's rules belong to its options (M112).
			const options = (doc.system.options ?? []).map((option) => option.key);
			for (const rule of doc.system.rules ?? []) problems.push(...ruleProblems(rule, { options }).map((problem) => `${doc.name}: ${problem}`));
			if (doc.system.rules?.length) expect(doc.system.rulesVersion, doc.name).toBeGreaterThan(0);
		}
		expect(problems).toEqual([]);
	});

	it("leave as notes only what's the GC's to settle (M40)", () => {
		const notes = [...items("talents"), ...items("specialties")].flatMap((doc) => doc.system.grants
			.filter((grant) => grant.type === "note").map((grant) => `${doc.name}: ${grant.text.split(" ").slice(0, 3).join(" ")}`));
		// A religion the GC approves, and Test Subject's approval (p27). Financier's cashing in is a rule (M41), Test
		// Subject's ceiling of 20 the attribute grant's `max` (M105), and its NPC qualities its options (M112).
		expect(notes.sort()).toEqual(["Clergyman: Choose 1 organized", "Test Subject: GC approval required"]);
	});

	it("name the weapon proficiencies and focuses they grant (p20–28; M112)", () => {
		const origin = (name) => [...items("talents"), ...items("specialties")].find((doc) => doc.name === name);
		const named = (name) => origin(name).system.grants.filter((grant) => grant.type === "proficiency").map((grant) => grant.key);
		expect(Object.fromEntries(["Burly", "Criminal", "Doctor", "Hunter", "Outdoorsman", "Serviceman", "Soldier of Fortune", "Special Ops", "Warrior", "Orphaned"]
			.map((name) => [name, named(name)]))).toEqual({
			Burly: ["unarmed"], Criminal: ["handgun"], Doctor: ["edged"], Hunter: ["rifle"], Outdoorsman: ["hurled"],
			Serviceman: ["handgun", "rifle"], "Soldier of Fortune": ["tactical"], "Special Ops": ["explosives"], Warrior: ["hurled", "unarmed"],
			// Orphaned's is any 1 (p22), a count added to the allowance.
			Orphaned: [""]
		});
		for (const doc of [...items("talents"), ...items("specialties")]) {
			for (const grant of doc.system.grants.filter((entry) => entry.type === "proficiency" && entry.key)) {
				expect(grantKeys("proficiency"), doc.name).toContain(grant.key);
				expect(grant.value, doc.name).toBe(1);
			}
		}
		const focus = (name) => origin(name).system.grants.filter((grant) => grant.type === "focus").map((grant) => `${grant.key}: ${grant.text}`);
		expect(focus("Financier")).toEqual(["science: Economy"]);
		expect(focus("Tradesman")).toEqual(["science: Fabrication"]);
		// The Outdoorsman's text says "Animal-Driven"; the Drive skill's focus is "Animal-Drawn" (p26, p126).
		expect(focus("Outdoorsman")).toEqual(["drive: Mounts and Animal-Drawn Vehicles"]);
		expect(focus("Hot Rodder")).toEqual(["drive: Standard Ground Vehicles"]);
		expect(focus("Pilot")).toEqual(["drive: any air vehicle category"]);
		expect(focus("Sailor")).toEqual(["drive: any water vehicle category"]);
		expect(focus("Thrill-Seeker")).toEqual(["drive: any personal vehicle category"]);
	});

	it("offer Test Subject's 19 NPC qualities, 2 to pick, each with a rule (p27; M112)", () => {
		const doc = items("specialties").find((entry) => entry.name === "Test Subject");
		expect(doc.system.optionCount).toBe(2);
		expect(doc.system.options).toHaveLength(19);
		for (const option of doc.system.options) expect(doc.system.rules.some((rule) => rule.option === option.key), option.key).toBe(true);
		// M138 played the last four notes: an alternate identity, the built-in item, the Size and the natural attack.
		expect(doc.system.rules.filter((rule) => rule.kind === "note").map((rule) => rule.option)).toEqual([]);
	});

	it("give the Talents' first wound point at Level 1, and cap Test Subject's rise at 20 (p20–27; M105)", () => {
		for (const name of ["Burly", "Gonzo", "Grizzled"]) {
			const wounds = items("talents").find((doc) => doc.name === name).system.grants.filter((grant) => grant.type === "wounds");
			expect(wounds.map((grant) => grant.minLevel), name).toEqual([1]);
		}
		const rise = items("specialties").find((doc) => doc.name === "Test Subject").system.grants.find((grant) => grant.key === "highest");
		expect(rise.max).toBe(20);
	});

	it("hand out free picks that are in the packs, at the Caliber named (p20)", () => {
		for (const doc of [...items("talents"), ...items("specialties")]) {
			for (const rule of (doc.system.rules ?? []).filter((entry) => entry.freePick?.name)) {
				const { pack, name, caliber } = rule.freePick;
				expect(items(pack).some((entry) => entry.name === name && entry.system.caliber === caliber), `${doc.name}: ${name}`).toBe(true);
			}
		}
	});

	it("keep the sample NPCs' copies of an origin up to date with it", () => {
		const origins = new Map([...items("talents"), ...items("specialties")].map((doc) => [`${doc.type}:${doc.name}`, doc]));
		for (const npc of documents.npcs) {
			for (const item of (npc.items ?? []).filter((entry) => origins.has(`${entry.type}:${entry.name}`))) {
				const source = origins.get(`${item.type}:${item.name}`);
				expect(item.system.rulesVersion ?? 0, `${npc.name}: ${item.name}`).toBe(source.system.rulesVersion ?? 0);
				expect(item.system.rules ?? [], `${npc.name}: ${item.name}`).toEqual(source.system.rules ?? []);
			}
		}
	});

	it("keep the sample NPCs' feats up to date with the feats pack (M97)", () => {
		// npm run parse -- --only npcs copies them in again; syncRules brings a world's copies up only once imported.
		const feats = new Map(items("feats").map((doc) => [doc._id, doc]));
		for (const npc of documents.npcs) {
			for (const item of (npc.items ?? []).filter((entry) => entry.type === "feat")) {
				const id = item._stats?.compendiumSource?.split(".").pop();
				const source = feats.get(id);
				expect(source, `${npc.name}: ${item.name}`).toBeDefined();
				for (const key of FEAT_RULE_FIELDS) expect(item.system[key], `${npc.name}: ${item.name} ${key}`).toEqual(source.system[key]);
			}
		}
	});

	it("give every Specialty a bonus feat (p23)", () => {
		for (const doc of items("specialties")) {
			const feats = doc.system.grants.filter((grant) => grant.type === "feat");
			expect(feats, doc.name).toHaveLength(1);
			const named = feats[0].text;
			if (!/^any /i.test(named)) expect(featExists(named), `${doc.name}: ${named}`).toBe(true);
		}
	});
});

describe("sample NPCs and animals (p455–458), and the gear's NPCs (p285, p291)", () => {
	const actors = documents.npcs.filter((doc) => doc._key.startsWith("!actors!"));
	/** What the NPC model hands deriveNpc for a pack source. */
	const input = (doc) => ({
		...doc.system,
		threatLevel: 10,
		attributes: Object.fromEntries(Object.entries(doc.system.attributes).map(([key, { base }]) => [key, base])),
		equipment: Object.fromEntries(Object.entries(doc.system.equipment)
			.map(([kind, counts]) => [kind, kind === "ammo" ? counts : Object.values(counts)])),
		grants: doc.items.filter((item) => ["talent", "specialty"].includes(item.type)).flatMap((item) => item.system.grants),
		feats: doc.items.filter((item) => item.type === "feat").length,
		specialty: doc.items.some((item) => item.type === "specialty"),
		talent: doc.items.some((item) => item.type === "talent")
	});

	it("hold all 51 NPCs, 26 animals, the security drone and the vehicle crew member, citing their page", () => {
		expect(actors).toHaveLength(79);
		expect(actors.filter((doc) => doc.system.category === "animal")).toHaveLength(26);
		for (const doc of actors) expect(doc.system.source, doc.name).toMatch(/^Spycraft 2\.0 Rulebook p(45[5-8]|285|291)$/);
		expect(actors.find((doc) => doc.name === "Security Drone")?.system.source).toBe("Spycraft 2.0 Rulebook p285");
		expect(actors.find((doc) => doc.name === "Vehicle Crew Member")?.system.source).toBe("Spycraft 2.0 Rulebook p291");
	});

	it("each show a picture of their own as portrait and token", () => {
		for (const doc of actors) {
			expect(doc.img, doc.name).toBe(`${SYSTEM_PATH}/assets/icons/npcs/${doc.file.replace(/\.json$/, ".svg")}`);
			expect(doc.prototypeToken.texture?.src, doc.name).toBe(doc.img);
		}
		expect(new Set(actors.map((doc) => doc.img)).size, "no two NPCs share a picture").toBe(actors.length);
	});

	it("embed feats and origins under their own keys", () => {
		for (const doc of actors) {
			for (const item of doc.items) expect(item._key, `${doc.name}: ${item.name}`).toBe(`!actors.items!${doc._id}.${item._id}`);
		}
	});

	// The book's own samples that break its rules, which the sheet flags as printed.
	const EXPECTED_WARNINGS = {
		// Four skilled skills; a standard NPC may have 3 (p452).
		Ninja: ["tooManySkills"],
		// Seven; a special NPC may have 5.
		Observer: ["tooManySkills"],
		// Commander without being a minion (p449).
		"Special Forces Trooper": ["restriction.minion"],
		// Animals with Int above 6 (p447): the samples print them so (p458).
		"Dog, Lap": ["animalInt"],
		"Dog, Work": ["animalInt"],
		Gorilla: ["animalInt"],
		"Horse, Arabian": ["animalInt"],
		// Four skilled skills; an animal may have 3 (p452).
		"Bear, Polar": ["tooManySkills"],
		Tiger: ["tooManySkills"],
		// Five skills, one an animal can't have (Sleight of Hand), and Int 14.
		Monkey: ["animalInt", "animalSkill", "tooManySkills"],
		// A kick and a slam, of the row Table 7.12 gives only 1 attack from (p451).
		"Martial Arts Master": ["sharedRow"],
		"Martial Arts Mook": ["sharedRow"]
		// The race horse's fleet +50 ft. is within fleet's +60 ft. (p449, p458; M144), so it has none.
	};

	it("show the reward their stat block prints, the three the GC's ±10 can't reach too", () => {
		const reward = (name) => {
			const doc = actors.find((entry) => entry.name === name);
			return { total: deriveNpc(input(doc)).xp.total, gap: doc.system.xpPrintGap ?? 0 };
		};
		// Their printed rewards (p455, p456, p458), further from the formula than ±10: the rest is the print's own gap.
		expect(reward("Academic")).toEqual({ total: 8, gap: -1 });
		expect(reward("Tool-Pusher")).toEqual({ total: 9, gap: -3 });
		expect(reward("Bear, Black")).toEqual({ total: 36, gap: -15 });
		// The rest stand within the adjustment, and hold no gap.
		expect(reward("Bear, Brown")).toEqual({ total: 79, gap: 0 });
		expect(reward("Shark, Great White")).toEqual({ total: 60, gap: 0 });
		expect(actors.filter((doc) => doc.system.xpPrintGap).map((doc) => doc.name).sort()).toEqual(["Academic", "Bear, Black", "Tool-Pusher"]);
		for (const doc of actors) expect(Math.abs(doc.system.xpAdjustment), doc.name).toBeLessThanOrEqual(10);
	});

	it("keep the work dog's seek on command, its target left to the GC (p452, p458)", () => {
		const dog = actors.find((doc) => doc.name === "Dog, Work");
		expect(dog.system.qualities.filter((entry) => entry.key === "seekOnCommand")).toEqual([{ key: "seekOnCommand", rank: 1, choice: "" }]);
		expect(deriveNpc(input(dog)).xp.total).toBe(38);
	});

	it("keep which attack of Table 7.12's shared rows each has (p451)", () => {
		const attacks = (name) => actors.find((doc) => doc.name === name).system.qualities
			.filter((entry) => entry.key === "naturalAttack").map((entry) => `${entry.choice} ${entry.rank}`);
		expect(attacks("Camel")).toEqual(["bite 2", "kick 3"]);
		expect(attacks("Martial Arts Mook")).toEqual(["kick 3", "slam 3"]);
		expect(attacks("Martial Arts Master")).toEqual(["kick 4", "slam 4"]);
		expect(attacks("Elephant")).toEqual(["gore 5", "slam 5", "trample 5"]);
		expect(attacks("Bear, Black")).toEqual(["bite 3", "claw 3"]);
	});

	it("take only qualities the catalog has, and build without warnings", () => {
		for (const doc of actors) {
			for (const entry of doc.system.qualities) expect(NPC_QUALITIES[entry.key], `${doc.name}: ${entry.key}`).toBeDefined();
			expect(deriveNpc(input(doc)).warnings.map((warning) => warning.key), doc.name).toEqual(EXPECTED_WARNINGS[doc.name] ?? []);
		}
	});
});

describe("sample Agencies (p396–397)", () => {
	const agencies = documents.organizations.filter((doc) => doc._key.startsWith("!actors!"));

	it("hold all four, each citing its page", () => {
		expect(agencies.map((doc) => doc.name).sort()).toEqual([
			"Global Protectorate", "Isolated Cell", "Servant of a Minor Power", "Transnational Intelligence Service"
		]);
		for (const doc of agencies) expect(doc.system.source, doc.name).toMatch(/^Spycraft 2\.0 Rulebook p39[67]$/);
	});

	it("use every Rating as the book spends it", () => {
		for (const doc of agencies) {
			const derived = deriveOrganization(doc.system);
			expect(derived.imageSpent, doc.name).toBe(doc.system.ratings.image);
			expect(derived.toolsSpent, doc.name).toBe(derived.toolsAllowed);
			expect(doc.system.goals, doc.name).toHaveLength(doc.system.ratings.goals);
			expect(doc.system.turningPoints, doc.name).toHaveLength(doc.system.ratings.history);
			expect(doc.system.sites, doc.name).toHaveLength(doc.system.ratings.sites);
			// The book leaves the Global Protectorate's Triumphant check to the GC.
			const expected = doc.system.turningPoints.some((point) => point.key === "triumphant") ? ["triumphantCheck"] : [];
			expect(derived.warnings.map((warning) => warning.key.split(".").at(-1)), doc.name).toEqual(expected);
		}
	});

	it("name only table entries", () => {
		for (const doc of agencies) {
			for (const goal of doc.system.goals) expect(GOALS, doc.name).toHaveProperty(goal.key);
			for (const point of doc.system.turningPoints) expect(TURNING_POINTS, doc.name).toHaveProperty(point.key);
			for (const site of doc.system.sites) expect(SITES, doc.name).toHaveProperty(site.key);
		}
	});
});

describe("premade agents (scripts/premades.js)", () => {
	const agents = documents.agents.filter((doc) => doc._key.startsWith("!actors!"));
	const lang = JSON.parse(readFileSync(join(ROOT, "languages/en.json"), "utf8"));
	const archetypeOf = (doc) => ARCHETYPES.find(({ key }) => key === doc.flags?.[SYSTEM_ID]?.archetype);
	const itemIds = new Map(Object.entries(documents).map(([pack, docs]) => [pack, new Set(docs.map((doc) => doc._id))]));

	it("hold one agent for each archetype", () => {
		expect(agents.map((doc) => doc.flags[SYSTEM_ID].archetype).sort()).toEqual(ARCHETYPES.map(({ key }) => key).sort());
		for (const doc of agents) expect(doc.type, doc.name).toBe("agent");
	});

	it("are built at Level 1 by their archetype's plan", () => {
		for (const doc of agents) {
			const archetype = archetypeOf(doc);
			const named = (type) => doc.items.filter((item) => item.type === type).map((item) => item.name);
			expect(doc.system.advancement, doc.name).toHaveLength(1);
			expect(doc.items.find((item) => item._id === doc.system.advancement[0].class)?.name, doc.name).toBe(archetype.classes[0]);
			expect(named("class"), doc.name).toEqual([archetype.classes[0]]);
			expect(named("talent"), doc.name).toEqual([archetype.talent]);
			expect(named("specialty"), doc.name).toEqual([archetype.specialty]);
			expect(named("feat").length, doc.name).toBeGreaterThan(0);
			for (const key of ATTRIBUTES) expect(doc.system.attributes[key].base, `${doc.name} ${key}`).toBe(archetype.attributes[key]);
			expect(doc.items.some((item) => item.system.pick?.source === "possession"), `${doc.name} Possessions`).toBe(true);
			expect(doc.system.proficiencies.length, `${doc.name} proficiencies`).toBeGreaterThan(0);
		}
	});

	it("wear the armor and helmets the build puts on (F-003)", () => {
		for (const doc of agents) {
			for (const item of doc.items.filter((entry) => entry.type === "armor" || (entry.type === "upgrade" && /^Helmet\b/.test(entry.name)))) {
				expect(item.system.worn, `${doc.name}: ${item.name}`).toBe(true);
			}
		}
	});

	it("embed items under their own keys, naming the compendium entries they came from", () => {
		for (const doc of agents) {
			const ids = new Set(doc.items.map((item) => item._id));
			expect(ids.size, doc.name).toBe(doc.items.length);
			for (const item of doc.items) {
				expect(item._key, `${doc.name}: ${item.name}`).toBe(`!actors.items!${doc._id}.${item._id}`);
				const source = item._stats?.compendiumSource;
				// Contacts and subplots are made on the agent; everything else comes from a pack.
				if (["contact", "subplot"].includes(item.type)) continue;
				const [, pack, id] = String(source).match(/^Compendium\.[\w-]+\.(\w+)\.Item\.(\w+)$/) ?? [];
				expect(itemIds.get(pack)?.has(id), `${doc.name}: ${item.name} from ${source}`).toBe(true);
			}
			for (const id of [doc.system.gear.primaryWeapon, doc.system.gear.secondaryWeapon].filter(Boolean)) expect(ids.has(id), `${doc.name} weapon box`).toBe(true);
		}
	});

	it("have names and code names of their own, not the characters that inspired them (docs/LEGAL.md)", () => {
		const inspirations = Object.values(lang.spycraft.archetypes).map((entry) => entry?.inspiredBy).filter(Boolean).join(" ").toLowerCase();
		const names = agents.flatMap((doc) => [doc.name, doc.system.details.codeName]);
		expect(new Set(names).size).toBe(names.length);
		for (const doc of agents) {
			expect(doc.system.details.codeName, doc.name).toBeTruthy();
			for (const word of `${doc.name} ${doc.system.details.codeName}`.split(/\s+/)) {
				expect(inspirations, `${doc.name}: ${word}`).not.toMatch(new RegExp(`\\b${word.toLowerCase()}\\b`));
			}
		}
	});
});

describe("macros", () => {
	const lang = JSON.parse(readFileSync(join(ROOT, "languages/en.json"), "utf8"));
	const text = (key) => key.split(".").reduce((value, part) => value?.[part], lang);

	/** The macros the system gives a world, so the compendium's copies run and look the same. */
	const SEEDED = [
		{ name: "spycraft.gmToolkit.name", command: TOOLKIT_MACRO_COMMAND, img: GM_TOOLKIT_IMAGE },
		{ name: "spycraft.rollRequest.appTitle", command: REQUEST_MACRO_COMMAND, img: REQUEST_MACRO_IMAGE },
		{ name: "spycraft.builder.newAgent", command: NEW_AGENT_MACRO_COMMAND, img: NEW_AGENT_IMAGE },
		{ name: "spycraft.importer.macroName", command: IMPORT_MACRO_COMMAND, img: IMPORT_MACRO_IMG }
	];

	/** The test macros, whose scripts are files in tests/macros (module/test-macros.js). */
	const TESTS = TEST_MACROS.map(({ name, src }) => ({ name, command: readFileSync(systemFile(src), "utf8").trim(), img: TEST_MACRO_IMG }));

	const macros = documents.macros.filter((doc) => doc._key.startsWith("!macros!"));
	const shape = ({ name, type, command, img }) => ({ name, type, command, img });

	it("hold each macro the system gives a world", () => {
		expect(macros).toHaveLength(SEEDED.length + TESTS.length);
		for (const macro of [...SEEDED, ...TESTS]) {
			expect(macros.map(shape), `${text(macro.name)}: copy its script into packs/src/macros`).toContainEqual({ ...macro, name: text(macro.name), type: "script" });
		}
	});

	it("mark the test macros, so an imported copy's script follows its file", () => {
		for (const { key, name } of TEST_MACROS) {
			const macro = macros.find((doc) => doc.name === text(name));
			expect(macro?.flags?.[SYSTEM_ID]?.[TEST_MACRO_FLAG], text(name)).toBe(key);
		}
	});

	it("name an author, which Foundry 13's server requires of a macro (F-005)", () => {
		for (const macro of macros) expect(macro.author, macro.name).toMatch(/^[A-Za-z0-9]{16}$/);
	});

	it("keep the test macros in their own folder", () => {
		const folder = documents.macros.find((doc) => doc._key.startsWith("!folders!"));
		expect(folder).toMatchObject({ name: text("spycraft.testMacros.folder"), type: "Macro" });
		for (const macro of macros) expect(macro.folder, macro.name).toBe(macro.img === TEST_MACRO_IMG ? folder._id : null);
	});
});

describe("Dramatic Conflict Strategies", () => {
	const strategies = () => items("strategies");
	const folders = () => documents.strategies.filter((doc) => doc._key.startsWith("!folders!"));

	it("hold every card, foldered by conflict (p478–493)", () => {
		expect(strategies()).toHaveLength(STRATEGIES.length);
		expect(STRATEGIES).toHaveLength(137);
		expect(folders()).toHaveLength(CONFLICT_KEYS.length);
		const counts = Object.fromEntries(CONFLICT_KEYS.map((type) => [type, 0]));
		const folderType = new Map(folders().map((folder) => [folder._id, folder.name]));
		for (const doc of strategies()) {
			counts[doc.system.conflict] += 1;
			expect(folderType.get(doc.folder)?.toLowerCase(), doc.name).toBe(doc.system.conflict);
		}
		expect(counts).toEqual({ chase: 24, brainwashing: 18, hacking: 17, infiltration: 26, interrogation: 12, manhunt: 25, seduction: 15 });
	});

	it("name a Strategy the rules know, and cite its card", () => {
		for (const doc of strategies()) {
			const row = findStrategy(doc.system.conflict, doc.system.key);
			expect(row, doc.name).not.toBeNull();
			expect(sourcePage(doc.system.source), doc.name).toBe(row.page);
		}
	});

	it("give Set Up an entry in each conflict that has it", () => {
		const setUps = strategies().filter((doc) => doc.system.key === "setUp");
		expect(setUps.length).toBe(STRATEGIES.filter((row) => row.key === "setUp").length);
		expect(new Set(setUps.map((doc) => doc.system.conflict)).size).toBe(setUps.length);
	});
});

describe("guides (the journal pack)", () => {
	const entries = () => documents.journal.filter((doc) => doc._key.startsWith("!journal!"));
	const pages = () => entries().flatMap((entry) => entry.pages.map((page) => ({ entry, page })));
	/** A page's words, with the markup dropped. */
	const words = (html) => html.replace(/<[^>]+>/g, " ");
	/** The elements whose tags must open and close in step. */
	const PAIRED = ["p", "h2", "h3", "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td", "strong", "em"];

	it("hold the player's guide, the GC's guide and the rules quick reference, each with several pages", () => {
		expect(entries().map((entry) => entry.name).sort()).toEqual(["GC's Guide", "Player's Guide", "Rules Quick Reference"]);
		for (const entry of entries()) expect(entry.pages.length, entry.name).toBeGreaterThanOrEqual(3);
	});

	it("key each page under its entry, as HTML text pages in order", () => {
		const ids = pages().map(({ page }) => page._id);
		expect(new Set(ids).size).toBe(ids.length);
		for (const { entry, page } of pages()) {
			expect(page._id).toMatch(/^[A-Za-z0-9]{16}$/);
			expect(page._key).toBe(`!journal.pages!${entry._id}.${page._id}`);
			expect(page, `${entry.name}: ${page.name}`).toMatchObject({ type: "text", text: { format: 1 } });
			expect(page.name.trim(), entry.name).not.toBe("");
			expect(words(page.text.content).trim(), `${entry.name}: ${page.name}`).not.toBe("");
		}
		for (const entry of entries()) {
			const sorts = entry.pages.map((page) => page.sort);
			expect(sorts, entry.name).toEqual([...sorts].sort((a, b) => a - b));
		}
	});

	it("state the rules the live test found wrong as the book has them (F-081)", () => {
		const reference = entries().find((entry) => entry.name === "Rules Quick Reference");
		const page = (name) => words(reference.pages.find((entry) => entry.name === name).text.content);
		expect(page("Action dice"), "2 GC dice a step of Caliber (p400)").toContain("2 dice a step");
		expect(page("Conditions"), "deafened cuts result caps (p342)").toMatch(/Result cap 10 lower on Hearing checks/);
		expect(page("Chases and Dramatic Conflicts"), "the higher Rating (p377)").toContain("whichever is higher");
		expect(page("Damage, vitality and wounds"), "permanent, to the highest (p334)").toContain("permanent −2 to the highest of Str, Dex and Con");
	});

	it("close every tag they open", () => {
		for (const { entry, page } of pages()) {
			for (const tag of PAIRED) {
				const opened = page.text.content.match(new RegExp(`<${tag}[ >]`, "g"))?.length ?? 0;
				const closed = page.text.content.match(new RegExp(`</${tag}>`, "g"))?.length ?? 0;
				expect(closed, `${entry.name}: ${page.name} <${tag}>`).toBe(opened);
			}
		}
	});

	it("say GC, never GM, and hold no unlocalized text or product names", () => {
		for (const { entry, page } of pages()) {
			for (const text of [page.name, words(page.text.content)]) {
				expect(text, `${entry.name}: ${page.name}`).not.toMatch(/\bGMs?\b/);
				// Localization keys, Handlebars and format placeholders, and what a failed lookup prints.
				expect(text, `${entry.name}: ${page.name}`).not.toMatch(/\bspycraft\.\w|\{\{|\{\w+\}|\bundefined\b|\bNaN\b|\[object Object\]/);
				expect(text, `${entry.name}: ${page.name}`).not.toMatch(/\b(Spycraft|AEG|Alderac|Crafty Games)\b/i);
			}
		}
	});

	it("cite only pages the book has", () => {
		for (const { entry, page } of pages()) {
			for (const [, first, last] of words(page.text.content).matchAll(/\bp(\d+)(?:–(\d+))?\b/g)) {
				for (const cited of [first, last].filter(Boolean).map(Number)) {
					expect(cited, `${entry.name}: ${page.name}`).toBeGreaterThan(0);
					expect(cited, `${entry.name}: ${page.name}`).toBeLessThanOrEqual(EXPECTED_PAGES);
				}
			}
		}
	});
});

/**
 * What's wrong with a feat's or ability's grants and rules.
 * @param {string} name
 * @param {object} data {grants, rules, options}
 * @returns {string[]}
 */
function ruleDataProblems(name, data) {
	const problems = [];
	const options = (data.options ?? []).map((option) => option.key);
	for (const grant of data.grants ?? []) {
		const config = GRANT_TYPES[grant.type];
		if (!config) problems.push(`${name}: grant type ${grant.type}`);
		else {
			// "@option" is each option chosen, for a grant marked `eachOption`, whose options must be keys it may take.
			const each = grant.eachOption && grant.key === "@option";
			if (each && !options.every((option) => grantKeys(grant.type).includes(option))) problems.push(`${name}: ${grant.type} options`);
			if (config.keys && grant.key !== "@pick" && !each && !grantKeys(grant.type).includes(grant.key)) problems.push(`${name}: ${grant.type} key ${grant.key}`);
			if (config.text && !grant.text) problems.push(`${name}: ${grant.type} needs text`);
		}
		if (grant.option && !options.includes(grant.option)) problems.push(`${name}: grant option ${grant.option}`);
	}
	const ids = new Set();
	for (const rule of data.rules ?? []) {
		problems.push(...ruleProblems(rule, { options }).map((problem) => `${name}: ${problem}`));
		if (rule.id !== undefined) {
			if (ids.has(rule.id)) problems.push(`${name}: duplicate rule id ${rule.id}`);
			ids.add(rule.id);
		}
		// "@pick" is a choice made later: a feat's pick, or a gadget Mechanism's when it's requested (p283). "@optionPicks"
		// is an option's own picks, which only a rule for an option that asks for some may name (Hard-Wired's, M73).
		const picksOf = (data.options ?? []).find((option) => option.key === rule.option)?.picks?.count > 0;
		for (const skill of [rule.when?.skill ?? []].flat()) {
			if (skill === "@optionPicks" ? !picksOf : skill !== "@pick" && !(skill in SKILLS)) problems.push(`${name}: unknown skill ${skill}`);
		}
	}
	return problems;
}

describe("feats and class abilities as data (module/rules/feat-rules.js)", () => {
	it("hold only valid grants and rules", () => {
		const problems = [
			...items("feats").flatMap((doc) => ruleDataProblems(doc.name, doc.system)),
			...items("classes").flatMap((doc) => doc.system.abilities.flatMap((ability) => ruleDataProblems(`${doc.name}/${ability.name}`, ability)))
		];
		expect(problems).toEqual([]);
	});

	it("cover every feat and every class ability", () => {
		// The Cross-Class Ability's picks are other classes' abilities, with theirs (M72).
		const empty = (data) => !(data.grants?.length || data.rules?.length || data.crossClass?.length);
		const missing = [
			...items("feats").filter((doc) => empty(doc.system)).map((doc) => doc.name),
			...items("classes")
				.flatMap((doc) => doc.system.abilities.filter(empty).map((ability) => `${doc.name}/${ability.name}`))
		];
		expect(missing).toEqual([]);
	});

	it("give a stance, trick, limited use, choice or repeat to every feat whose text says so", () => {
		const text = (doc) => String(doc.system.description).replace(/<[^>]+>/g, " ");
		const problems = [];
		for (const doc of items("feats")) {
			const rules = doc.system.rules ?? [];
			if (/per session|per mission|per scene|each session|each mission|each scene|per combat/i.test(text(doc)) && !rules.some((rule) => rule.uses || rule.limit || rule.oncePerOpponent)) {
				problems.push(`${doc.name}: uses`);
			}
			if (/^Pick (one|1)\b/i.test(text(doc).trim()) && !(doc.system.options?.length || doc.system.pickKind)) problems.push(`${doc.name}: options`);
			if (/take this feat (more than once|up to \d+ times)/i.test(text(doc)) && !doc.system.repeatable) problems.push(`${doc.name}: repeatable`);
			// "Up to 3 times" caps the copies (p178, p193; M138).
			const cap = /take this feat up to (\d+) times/i.exec(text(doc));
			if ((doc.system.maxTimes ?? null) !== (cap ? Number(cap[1]) : null)) problems.push(`${doc.name}: maxTimes`);
			if (doc.system.repeatsDiffer && !doc.system.repeatable) problems.push(`${doc.name}: repeatsDiffer without repeatable`);
		}
		expect(problems).toEqual([]);
	});

	it("use only effects the code reads, so none does nothing unseen", () => {
		// The code, less the EFFECTS table that names every key.
		const code = readdirSync("module", { recursive: true }).filter((file) => file.endsWith(".js"))
			.map((file) => readFileSync(join("module", file), "utf8").replace(/export const EFFECTS = Object\.freeze\(\{[\s\S]*?\n\}\);/, ""))
			.join("\n");
		// Every key is a single word, so the code's words hold it exactly when a \b-bounded search would find it.
		expect(EFFECT_KEYS.every((key) => /^\w+$/.test(key))).toBe(true);
		const words = new Set(code.match(/\w+/g));
		expect(EFFECT_KEYS.filter((key) => !words.has(key))).toEqual([]);
	});
});

describe("gear as data (module/rules/gear-rules.js)", () => {
	const GEAR_PACKS = ["weapons", "armor", "gear", "gadgets", "upgrades", "vehicles"];
	const withRules = GEAR_PACKS.flatMap((pack) => items(pack)).filter((doc) => doc.system.rules?.length);
	const checkKeys = new Set(CHECKS.map((check) => `${check.skill}.${check.key}`));
	// What changes a weapon. An item's air supply is its own number, held by suits and tanks (module/rules/sealed.js).
	// An item's own effects that gear and armor read off themselves: a suit's air (p286), and the recording devices,
	// voice modulator, Media-safe Mechanism, taps and tap detectors of M82 (p280, p282, p288).
	// M120: the hours switched off in which a battery recharges by itself (the security drone's, p233).
	// M140: recharging free from a ready power source (Table 4.9 †, p229).
	// M145: a kit serving as another too (First Aid Kit III's Surgery Kit I, p216), a TEMPEST interceptor (p280) and a
	// laser microphone (p279). A diving hardsuit's weight underwater, which the loadout reads off the suit (p286).
	const OWN_GEAR_EFFECTS = new Set(["airSupply", "records", "voiceMask", "mediaSafe", "tapLine", "tapDetector", "rechargeOff", "rechargePlugged", "alsoKit",
		"tempestTap", "laserListen", "underwaterWeight"]);
	const itemScoped = new Set(Object.entries(EFFECTS).filter(([key, effect]) => effect.scope === "item" && !OWN_GEAR_EFFECTS.has(key)).map(([key]) => key));
	/** Weapon upgrades the ammunition rules already carry out (Table 4.81, module/rules/ammo.js). */
	const BY_AMMO = new Set(["Ammunition, hot-loaded", "Ammunition, subsonic"]);

	it("hold only valid rules, naming checks the table has", () => {
		const problems = withRules.flatMap((doc) => ruleDataProblems(doc.name, doc.system));
		for (const doc of withRules) {
			for (const rule of doc.system.rules) {
				for (const entry of [rule.when?.check ?? []].flat()) {
					if (String(entry).includes(".") && !checkKeys.has(entry)) problems.push(`${doc.name}: unknown check ${entry}`);
				}
				// A vehicle upgrade gains vehicle qualities (p298–299); "@choice" stands for what was chosen as it went in.
				const catalog = doc.system.target === "vehicle" ? VEHICLE_QUALITIES : WEAPON_QUALITIES;
				if (rule.key === "gainQualities") problems.push(...unlistedQualities(rule.value.join(", ").replaceAll("@choice", "any one"), catalog).map((code) => `${doc.name}: ${code}`));
			}
			if (!(doc.system.rulesVersion > 0)) problems.push(`${doc.name}: rulesVersion`);
		}
		expect(problems).toEqual([]);
	});

	it("bind rules to a weapon only on weapons and weapon upgrades", () => {
		const weaponish = (doc) => doc.type === "weapon" || (doc.type === "upgrade" && doc.system.target === "weapon");
		// Vehicle upgrades, and Mechanisms a vehicle houses (a hidden turret), change their vehicle (p283, p298–299).
		const vehicleish = (doc) => (doc.type === "upgrade" && doc.system.target === "vehicle") || doc.type === "mechanism";
		const vehicleRule = (rule) => VEHICLE_UPGRADE_EFFECTS.includes(rule.key) || rule.key === "gainQualities";
		// Armor upgrades may change their armor's weight (Weight reduction, p287).
		const weightRule = (doc, rule) => doc.type === "upgrade" && doc.system.target === "armor" && ["weightScale", "weightRoundUp"].includes(rule.key);
		// Worn gear may count its DR only against Called Shots (tactical glasses, p235; M137), or be made for one wearer (a
		// plate harness, personal tailoring, p286–287; M146).
		const armorRule = (doc, rule) => (doc.type === "armor" || (doc.type === "upgrade" && doc.system.target === "armor"))
			&& ["drOnly", "fittedWearer"].includes(rule.key);
		const misplaced = withRules.filter((doc) => !weaponish(doc))
			.filter((doc) => doc.system.rules.some((rule) => rule.when?.item !== undefined
				|| (itemScoped.has(rule.key) && !(vehicleish(doc) && vehicleRule(rule)) && !weightRule(doc, rule) && !armorRule(doc, rule))))
			.map((doc) => doc.name);
		expect(misplaced).toEqual([]);
	});

	it("cover every weapon upgrade of Table 4.60 (p317–321)", () => {
		const missing = items("upgrades").filter((doc) => doc.type === "upgrade" && ["Firearm Upgrades", "Melee and Hurled Weapon Upgrades"].includes(doc.system.group))
			.filter((doc) => !BY_AMMO.has(doc.name) && !doc.system.rules?.length).map((doc) => doc.name);
		expect(missing).toEqual([]);
	});
});
