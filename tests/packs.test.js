/**
 * The compendium sources in packs/src: every entry is complete, cites its
 * page (docs/LEGAL.md), and holds data the sheets can use. Prerequisites
 * must parse into terms that name real feats, class tables must describe
 * every ability they list, and links between entries must resolve.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FEAT_TREES, GRANT_TYPES, SKILLS } from "../module/config.js";
import { abilityKey, abilityLevels, maxClassLevel } from "../module/rules/classes.js";
import { grantKeys } from "../module/rules/grants.js";
import { parsePrerequisites, referencedFeats } from "../module/rules/prerequisites.js";
import { ROOT, readPack } from "../scripts/files.js";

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
			expect(doc._key).toMatch(new RegExp(`^!(items|folders)!${doc._id}$`));
		}
	});

	it("put each entry in a folder that exists", () => {
		for (const docs of Object.values(documents)) {
			const folders = new Set(docs.filter((doc) => doc._key.startsWith("!folders!")).map((doc) => doc._id));
			for (const doc of docs) if (doc.folder) expect(folders.has(doc.folder), doc.name).toBe(true);
		}
	});

	it("cite the book and page on every entry (OGL §8)", () => {
		for (const { doc } of everyItem) expect(doc.system.source, doc.name).toMatch(/^Spycraft 2\.0 Rulebook p\d+$/);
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

	it("give only expert classes prerequisites, naming real feats", () => {
		for (const doc of items("classes")) {
			expect(Boolean(doc.system.prerequisites), doc.name).toBe(doc.system.tier === "expert");
			for (const name of referencedFeats(parsePrerequisites(doc.system.prerequisites))) {
				expect(featExists(name), `${doc.name} needs "${name}"`).toBe(true);
			}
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

	it("give every Specialty a bonus feat (p23)", () => {
		for (const doc of items("specialties")) {
			const feats = doc.system.grants.filter((grant) => grant.type === "feat");
			expect(feats, doc.name).toHaveLength(1);
			const named = feats[0].text;
			if (!/^any /i.test(named)) expect(featExists(named), `${doc.name}: ${named}`).toBe(true);
		}
	});
});
