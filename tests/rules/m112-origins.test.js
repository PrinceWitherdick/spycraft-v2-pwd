/**
 * M112: origins and cross-class picks as named grants. Origins name the weapon proficiencies and focuses they grant
 * (p20–28), Test Subject picks 2 NPC qualities (p27; the qualities p448–453), and a cross-class pick of a legacy
 * ability stacks with the same ability from the agent's classes (p31, p42–43). Page numbers are PDF pages.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { deriveAgent } from "../../module/rules/agent.js";
import { legacyAbilities } from "../../module/rules/classes.js";
import { crossClassLegacy, foldedCrossClass } from "../../module/rules/cross-class.js";
import { SHIFT_CHECKS } from "../../module/rules/disposition.js";
import { apartBest, apartModifiers, derivedModifiers, heldOrigins, ruleEffects, sourceRules, withApartResistances } from "../../module/rules/feat-rules.js";
import { focusLimitMatches, grantedProficiencies, namedFocus, totalGrants, unmetFocusLimits } from "../../module/rules/grants.js";
import { originPickProblems, originPickSlots, withOriginPick } from "../../module/rules/origin-options.js";

const packDir = (name) => fileURLToPath(new URL(`../../packs/src/${name}/`, import.meta.url));
const pack = (name) => readdirSync(packDir(name)).map((file) => JSON.parse(readFileSync(`${packDir(name)}${file}`, "utf8")));
const ORIGINS = [...pack("talents"), ...pack("specialties")];
const CLASSES = pack("classes").filter((doc) => doc.type === "class");
const origin = (name) => ORIGINS.find((doc) => doc.name === name);
const classDoc = (name) => CLASSES.find((doc) => doc.name === name);

/** An agent's input with these origins, classes (by name, levels in order) and choices. */
function agent({ origins = [], levels = [], picks = {}, proficiencies = [], proficiencyFortes = [], skills = {} } = {}) {
	const names = [...new Set(levels)];
	const classes = Object.fromEntries(names.map((name) => {
		const doc = classDoc(name);
		return [name, {
			name, tier: doc.system.tier, vitalityDie: doc.system.vitalityDie, skillPoints: doc.system.skillPoints, proficiencies: doc.system.proficiencies,
			classSkills: doc.system.classSkills, table: doc.system.table, abilities: doc.system.abilities, picks: picks[name] ?? []
		}];
	}));
	const docs = origins.map((entry) => (typeof entry === "string" ? origin(entry) : entry));
	return deriveAgent({
		attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 12, bonus: 0 }])),
		advancement: levels.map((cls) => ({ class: cls, vitality: 5, attribute: "" })),
		classes,
		grants: docs.flatMap((doc) => doc.system.grants.filter((grant) => !grant.option || (doc.system.picks ?? []).some((entry) => entry.option === grant.option))),
		origins: docs.map((doc, index) => ({ id: `o${index}`, name: doc.name, rules: doc.system.rules ?? [], options: doc.system.options ?? [], optionCount: doc.system.optionCount ?? 0, picks: doc.system.picks ?? [] })),
		skills, feats: [], proficiencies, proficiencyFortes,
		wealth: { lifestyle: 0, possessions: 0, spendingCash: 0 }, interestsTaken: 0, xp: 0
	});
}
const warningKeys = (result) => result.warnings.map((entry) => entry.key);

describe("origin weapon proficiencies (p20–28)", () => {
	it("hold a named proficiency outright, apart from the allowance (Burly's Unarmed, p20)", () => {
		const totals = totalGrants(origin("Burly").system.grants, 1);
		expect(totals.proficiencyGrants).toEqual(["unarmed"]);
		expect(totals.proficiencies).toBe(0);
		// Orphaned's any 1 (p22) still adds to the allowance.
		expect(totalGrants(origin("Orphaned").system.grants, 1).proficiencies).toBe(1);
	});

	it("give a forte in a proficiency two origins name (Burly and Warrior's Unarmed, p20, p28)", () => {
		const grants = [...origin("Burly").system.grants, ...origin("Warrior").system.grants];
		expect(grantedProficiencies(grants)).toEqual({ held: ["unarmed", "hurled"], fortes: ["unarmed"] });
		expect(grantedProficiencies(origin("Serviceman").system.grants)).toEqual({ held: ["handgun", "rifle"], fortes: [] });
	});

	it("leave a Burly agent the class's whole allowance, and don't count Unarmed ticked by hand", () => {
		const plain = agent({ levels: ["Soldier"] });
		const burly = agent({ origins: ["Burly"], levels: ["Soldier"], proficiencies: ["unarmed", "rifle"] });
		expect(burly.allowances.proficiencies).toEqual({ allowed: plain.allowances.proficiencies.allowed, taken: 1 });
		expect(burly.proficiencyGrants).toEqual({ held: ["unarmed"], fortes: [] });
		// Feats' prerequisites see it held.
		expect(burly.prerequisiteFacts.proficiencies).toEqual(expect.arrayContaining(["unarmed", "rifle"]));
		// A Burly agent can't tick Rifle in Unarmed's place: Rifle uses the allowance like any other.
		expect(agent({ origins: ["Burly"], levels: ["Soldier"] }).allowances.proficiencies.taken).toBe(0);
	});

	it("don't count the forte a second naming gives either", () => {
		const result = agent({ origins: ["Burly", "Warrior"], levels: ["Soldier"], proficiencyFortes: ["unarmed"] });
		expect(result.proficiencyGrants.fortes).toEqual(["unarmed"]);
		expect(result.allowances.proficiencies.taken).toBe(0);
	});
});

describe("origin focuses (p24–28)", () => {
	it("match a named focus, or a Drive focus of the vehicles named (p126)", () => {
		expect(focusLimitMatches("Economy", "Economy")).toBe(true);
		expect(focusLimitMatches("Economy", "Chemistry")).toBe(false);
		expect(focusLimitMatches("any air vehicle category", "Rotary-Wing Aircraft")).toBe(true);
		expect(focusLimitMatches("any air vehicle category", "Personal Watercraft")).toBe(false);
		expect(focusLimitMatches("any water vehicle category", "Submarines")).toBe(true);
		// Thrill-Seeker's personal vehicles are on the ground, in the air and on the water.
		for (const focus of ["Personal Ground Vehicles", "Personal Aircraft", "Personal Watercraft"]) expect(focusLimitMatches("any personal vehicle category", focus)).toBe(true);
		expect(focusLimitMatches("any personal vehicle category", "Standard Ground Vehicles")).toBe(false);
		// A focus's own name takes it alone, though it names a kind of vehicle too (Hot Rodder, p25).
		expect(focusLimitMatches("Standard Ground Vehicles", "Personal Ground Vehicles")).toBe(false);
	});

	it("need a focus of its own for each limit", () => {
		expect(unmetFocusLimits({ drive: ["Standard Ground Vehicles", "any personal vehicle category"] }, { drive: ["Standard Ground Vehicles"] }))
			.toEqual([{ skill: "drive", limit: "any personal vehicle category" }]);
		expect(unmetFocusLimits({ drive: ["any ground vehicle category", "Standard Ground Vehicles"] }, { drive: ["Standard Ground Vehicles", "Heavy Ground Vehicles"] })).toEqual([]);
	});

	it("name the focus the builder ticks: Financier's Economy, Outdoorsman's mounts, not Pilot's any air vehicle", () => {
		const named = (name) => origin(name).system.grants.map(namedFocus).filter(Boolean);
		expect(named("Financier")).toEqual(["Economy"]);
		expect(named("Tradesman")).toEqual(["Fabrication"]);
		expect(named("Outdoorsman")).toEqual(["Mounts and Animal-Drawn Vehicles"]);
		expect(named("Hot Rodder")).toEqual(["Standard Ground Vehicles"]);
		expect(named("Pilot")).toEqual([]);
	});

	it("warn while no focus held meets the limit", () => {
		const without = agent({ origins: ["Financier"], levels: ["Soldier"], skills: { science: { focuses: ["Chemistry"] } } });
		expect(without.warnings.find((entry) => entry.key === "spycraft.warnings.originFocusLimit")?.data).toEqual({ limits: "Science (Economy)" });
		const held = agent({ origins: ["Financier"], levels: ["Soldier"], skills: { science: { focuses: ["Economy"] } } });
		expect(warningKeys(held)).not.toContain("spycraft.warnings.originFocusLimit");
		// The granted focus still adds to the skill's focuses.
		expect(held.skills.science.focusesEarned).toBe(without.skills.science.focusesEarned);
		const pilot = agent({ origins: ["Pilot"], levels: ["Soldier"], skills: { drive: { focuses: ["Standard Ground Vehicles"] } } });
		expect(pilot.warnings.find((entry) => entry.key === "spycraft.warnings.originFocusLimit")?.data).toEqual({ limits: "Drive (any air vehicle category)" });
	});

	it("warn while the origin's forte is in another focus (p26; F-331)", () => {
		const forte = (focus) => agent({ origins: ["Pilot"], levels: ["Soldier"], skills: { drive: { focuses: ["Personal Aircraft", "Standard Ground Vehicles"], fortes: [{ focus, detail: "" }] } } });
		expect(forte("Standard Ground Vehicles").warnings.find((entry) => entry.key === "spycraft.warnings.originForteLimit")?.data)
			.toEqual({ limits: "Drive (your air vehicle Drive focus)" });
		expect(warningKeys(forte("Personal Aircraft"))).not.toContain("spycraft.warnings.originForteLimit");
		const rodder = agent({ origins: ["Hot Rodder"], levels: ["Soldier"], skills: { drive: { focuses: ["Standard Ground Vehicles", "Personal Ground Vehicles"], fortes: [{ focus: "Personal Ground Vehicles", detail: "" }] } } });
		expect(warningKeys(rodder)).toContain("spycraft.warnings.originForteLimit");
	});
});

describe("Test Subject's NPC qualities (p27, p448–453)", () => {
	const testSubject = (picks) => ({ ...origin("Test Subject"), system: { ...origin("Test Subject").system, picks } });

	it("count the picks still to make, and flag a repeat or a missing terrain", () => {
		expect(originPickProblems(testSubject([]).system)).toEqual({ open: 2, problems: 0 });
		expect(originPickProblems(testSubject([{ option: "fleet" }, { option: "fleet" }]).system)).toEqual({ open: 0, problems: 1 });
		expect(originPickProblems(testSubject([{ option: "camouflaged", pick: "" }, { option: "aquatic" }]).system)).toEqual({ open: 0, problems: 1 });
		expect(originPickProblems(testSubject([{ option: "camouflaged", pick: "forest" }, { option: "aquatic" }]).system)).toEqual({ open: 0, problems: 0 });
		expect(warningKeys(agent({ origins: [testSubject([{ option: "fleet" }])], levels: ["Soldier"] }))).toContain("spycraft.warnings.originPicksOpen");
	});

	it("keep the slots in place as they change", () => {
		const system = testSubject([]).system;
		expect(originPickSlots(system)).toEqual([{ option: "", pick: "" }, { option: "", pick: "" }]);
		const second = withOriginPick(system, 1, "option", "camouflaged");
		expect(second).toEqual([{ option: "", pick: "" }, { option: "camouflaged", pick: "" }]);
		const terrain = withOriginPick({ ...system, picks: second }, 1, "pick", "swamp");
		expect(terrain[1]).toEqual({ option: "camouflaged", pick: "swamp" });
		// A new option clears the old one's terrain.
		expect(withOriginPick({ ...system, picks: terrain }, 1, "option", "fleet")[1]).toEqual({ option: "fleet", pick: "" });
	});

	it("bring the rules of the qualities picked alone, each with its own pick", () => {
		const doc = testSubject([{ option: "camouflaged", pick: "forest" }, { option: "fleet" }]);
		const sources = heldOrigins([{ id: "t", name: doc.name, rules: doc.system.rules, options: doc.system.options, picks: doc.system.picks }]);
		expect(sources.map((source) => source.ref)).toEqual(["origin:t", "origin:t:camouflaged", "origin:t:fleet"]);
		const rules = sourceRules(sources);
		expect(rules.map((rule) => rule.ref)).toEqual(["origin:t:camouflaged/camouflaged", "origin:t:fleet/fleet"]);
		expect(rules[0]).toMatchObject({ value: 4, when: { check: ["stealth", "hide"], terrain: "forest" }, name: "Test Subject (Camouflaged (1 terrain))" });
	});

	it("give the agent fleet's 10 ft. and damage resistance against the type picked (p449)", () => {
		const plain = agent({ origins: [testSubject([])], levels: ["Soldier"] });
		const result = agent({ origins: [testSubject([{ option: "fleet" }, { option: "damageResistance", pick: "fireResistance" }])], levels: ["Soldier"] });
		expect(result.speed - plain.speed).toBe(10);
		expect(result.combat.resistances.fire).toBe(4);
		expect(warningKeys(result)).not.toContain("spycraft.warnings.originPicksOpen");
	});

	it("give damage reduction 2 against melee and ranged, and low-light vision (p449–450)", () => {
		const plain = agent({ origins: [testSubject([])], levels: ["Soldier"] });
		const result = agent({ origins: [testSubject([{ option: "damageReduction" }, { option: "lowLightVision" }])], levels: ["Soldier"] });
		expect(result.combat.dr.melee - plain.combat.dr.melee).toBe(2);
		expect(result.combat.dr.ranged - plain.combat.dr.ranged).toBe(2);
		expect(result.featEffects.lowLightVision).toBe(true);
	});

	it("don't combine damage reduction or resistance with the same benefit from armor or a class ability (p448)", () => {
		const options = origin("Test Subject").system.options;
		const rules = origin("Test Subject").system.rules.filter((rule) => ["damageReduction", "damageResistance"].includes(rule.option));
		expect(rules.every((rule) => rule.apart === true)).toBe(true);
		expect(options.length).toBe(19);
		const quality = [
			{ kind: "modifier", roll: "derived", target: "drMelee", value: 2, apart: true },
			{ kind: "modifier", roll: "derived", target: "fireResistance", value: 4, apart: true }
		];
		const classDr = { kind: "modifier", roll: "derived", target: "drMelee", value: 1 };
		// The quality's benefit is set apart, not added to the rest.
		expect(derivedModifiers([...quality, classDr], {})).toEqual({ drMelee: 1 });
		const apart = apartModifiers([...quality, classDr], {});
		expect(apart).toEqual({ drMelee: 2, fireResistance: 4 });
		// Armor DR 3 and a class ability's 1 make 4, which beats the quality's 2; with none, the quality's 2 counts.
		expect(apartBest(3 + 1, apart.drMelee)).toBe(4);
		expect(apartBest(0, apart.drMelee)).toBe(2);
		expect(apartBest(1, apart.drMelee)).toBe(2);
		// Fire resistance 6 from armor beats 4; 2 gives way to 4; total resistance stays total.
		expect(withApartResistances({ fire: 6 }, apart)).toEqual({ fire: 6 });
		expect(withApartResistances({ fire: 2, cold: 3 }, apart)).toEqual({ fire: 4, cold: 3 });
		expect(withApartResistances({ fire: "all" }, apart)).toEqual({ fire: "all" });
	});

	it("give improved senses their ranges, and the NPC qualities play reads (p448–450)", () => {
		const senses = agent({ origins: [testSubject([{ option: "improvedScent" }, { option: "improvedVision" }])], levels: ["Soldier"] });
		// Wis 12: a scent range of 120 ft. and a visual range of 240 ft.
		expect(senses.senses).toMatchObject({ scent: 120, keenScent: true, vision: 240 });
		expect(senses.featEffects.npcQualities).toEqual(["improvedVision"]);
		const hearing = agent({ origins: [testSubject([{ option: "improvedHearing" }, { option: "aquatic" }])], levels: ["Soldier"] });
		expect(hearing.senses.hearing).toBe(120);
		expect(hearing.featEffects.npcQualities).toEqual(["aquatic"]);
		const burrow = agent({ origins: [testSubject([{ option: "burrow" }, { option: "unnerving" }])], levels: ["Soldier"] });
		// The burrow quality's tunnelling at half Str 12 (p448), and unnerving I's 1d4 stress (p453).
		expect(burrow.burrow).not.toBeNull();
		expect(burrow.featEffects.unnerving).toBe(1);
	});

	it("give fearless, strong-minded and seductive their check bonuses (p449, p452–453)", () => {
		const rules = (picks) => agent({ origins: [testSubject(picks)], levels: ["Soldier"] }).rules;
		const effect = (list, check) => list.filter((rule) => rule.kind === "modifier" && rule.roll === "skill"
			&& [rule.when?.check].flat().includes(check)).map((rule) => rule.value);
		const steady = rules([{ option: "fearless" }, { option: "strongMinded" }]);
		expect(effect(steady, "morale")).toEqual([4]);
		for (const check of ["resistImpress", "resistIntimidate", "resistManipulate"]) expect(effect(steady, check)).toEqual([4]);
		const seductive = rules([{ option: "seductive" }, { option: "fleet" }]).filter((rule) => rule.ref.includes(":seductive/"));
		// Checks made to shift disposition, not every check a disposition changes (p452; F-329): the same list an NPC's
		// quality goes by (module/rules/disposition.js), Persuasion in it by p459's own list.
		expect(seductive.map((rule) => rule.when)).toEqual([
			{ check: [...SHIFT_CHECKS], conflict: false },
			{ conflict: "seduction" }
		]);
	});

	// M138: the four that were notes are played (p27, p448–451).
	it("make a hulking agent a Size larger, and a natural attack an action with its pick", () => {
		const result = agent({ origins: [testSubject([{ option: "hulking" }, { option: "naturalAttack", pick: "claw" }])], levels: ["Soldier"] });
		expect(result.rules.filter((rule) => rule.kind === "note" && rule.source === "origin")).toEqual([]);
		expect(result.sizeCategory).toBe("L");
		// Large takes −1 to attacks (Table 5.13, p351).
		const plain = agent({ origins: [testSubject([{ option: "fleet" }, { option: "seductive" }])], levels: ["Soldier"] });
		expect(result.attack.melee).toBe(plain.attack.melee - 1);
		const action = result.rules.find((rule) => rule.kind === "action" && rule.key === "naturalWeapon");
		expect(action.naturalWeapon).toEqual({ attack: "claw", caliber: 2 });
		const { effects } = ruleEffects(result.rules, "actor", {});
		expect(effects.npcQualities).toBeUndefined();
		const augmented = agent({ origins: [testSubject([{ option: "augmented" }, { option: "alternateIdentity" }])], levels: ["Soldier"] });
		expect(ruleEffects(augmented.rules, "actor", {}).effects.augmentedItem).toBe(true);
		expect(augmented.sizeCategory).toBe("M");
		expect(augmented.rules.filter((rule) => rule.kind === "action").map((rule) => rule.status ?? rule.ends)).toEqual(["alternateIdentity", "alternateIdentity"]);
	});
});

describe("cross-class legacy abilities (p31, p42–43)", () => {
	const pick = (option) => ({ ability: "cross-class ability", option });
	const explorerPointman = (picks = []) => agent({ levels: [...Array(4).fill("Explorer"), ...Array(6).fill("Pointman")], picks: { Pointman: picks } });

	it("add a cross-class pick's numeral to the same ability from a real class: Explorer 4 / Pointman 6 with Uncanny Dodge I", () => {
		expect(explorerPointman().legacy["uncanny dodge"]).toEqual({ stage: 1, cap: 5, classes: ["Explorer"] });
		expect(explorerPointman().featEffects.neverFlanked).toBeUndefined();
		const result = explorerPointman([pick("intruder: uncanny dodge")]);
		expect(result.legacy["uncanny dodge"]).toEqual({ stage: 2, cap: 5, classes: ["Explorer", "Intruder"] });
		// Uncanny Dodge II: never flanked (p35).
		expect(result.featEffects.neverFlanked).toBe(true);
		// The pick counts in the Explorer's ability, not as a second one.
		expect(result.rules.filter((rule) => rule.key === "keepDex").map((rule) => rule.ref)).toEqual(["ability:Explorer:uncanny dodge/keep"]);
	});

	it("don't stack a pick from the class whose own levels give the ability, which warns (p42)", () => {
		const result = explorerPointman([pick("explorer: uncanny dodge")]);
		expect(result.legacy["uncanny dodge"]).toEqual({ stage: 1, cap: 5, classes: ["Explorer"] });
		expect(warningKeys(result)).toContain("spycraft.warnings.crossClassHeld");
	});

	it("keep a pick its own source while no class holds the ability, at its own numeral", () => {
		const result = agent({ levels: Array(6).fill("Pointman"), picks: { Pointman: [pick("intruder: uncanny dodge")] } });
		expect(result.legacy["uncanny dodge"]).toEqual({ stage: 1, cap: 1, classes: ["Intruder"] });
		expect(result.rules.filter((rule) => rule.key === "keepDex").map((rule) => rule.ref)).toEqual(["ability:Pointman:intruder: uncanny dodge/keep"]);
		expect(result.featEffects.neverFlanked).toBeUndefined();
	});

	it("let real levels in the emulated class take over once they give as much (p43)", () => {
		const table = (cells) => cells.map((abilities) => ({ abilities }));
		const pickSource = { name: "Intruder", level: 4, table: table(["", "", "", "Uncanny dodge I"]) };
		// 4 Intruder levels give uncanny dodge I as the pick does: the two don't add.
		expect(legacyAbilities([pickSource, { name: "Intruder", level: 4, table: table(["", "", "", "Uncanny dodge I", "", "", "", "Uncanny dodge II"]) }])["uncanny dodge"].stage).toBe(1);
		// At 8 they give II, which takes over.
		expect(legacyAbilities([pickSource, { name: "Intruder", level: 8, table: table(["", "", "", "Uncanny dodge I", "", "", "", "Uncanny dodge II"]) }])["uncanny dodge"].stage).toBe(2);
	});

	it("make a source only of picks of legacy abilities, and fold those already held", () => {
		const pointman = classDoc("Pointman");
		const cls = { level: 6, abilities: [{ key: "cross-class ability" }], definitions: pointman.system.abilities, picks: [pick("intruder: uncanny dodge"), pick("advocate: networks"), pick("explorer: uncanny dodge")] };
		const sources = crossClassLegacy([cls]);
		expect(sources.map(({ name, level, key }) => ({ name, level, key }))).toEqual([
			{ name: "Explorer", level: 4, key: "explorer: uncanny dodge" }, { name: "Intruder", level: 4, key: "intruder: uncanny dodge" }
		].sort((a, b) => pointman.system.abilities.find((entry) => entry.crossClass).crossClass.findIndex((entry) => entry.key === a.key)
			- pointman.system.abilities.find((entry) => entry.crossClass).crossClass.findIndex((entry) => entry.key === b.key)));
		// Below Level 6 the Pointman has no Cross-Class Ability yet.
		expect(crossClassLegacy([{ ...cls, level: 5, abilities: [] }])).toEqual([]);
		// Of two picks of one ability, the second counts in the first's stage.
		expect([...foldedCrossClass(sources, [])]).toEqual([sources[1].key]);
		expect([...foldedCrossClass(sources, ["uncanny dodge"])]).toEqual(sources.map((source) => source.key));
	});
});
