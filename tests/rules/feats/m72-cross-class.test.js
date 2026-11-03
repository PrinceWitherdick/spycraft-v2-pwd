/**
 * M72: the Pointman's and Schemer's cross-class abilities (p42, p81).
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { deriveAgent } from "../../../module/rules/agent.js";
import { abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import {
	CROSS_CLASS_LIST, buildCrossClass, crossClassKey, crossClassProblems, crossClassSlots, crossClassUpdate
} from "../../../module/rules/cross-class.js";
import { heldAbilities, ruleEffects, sourceGrants, sourceRules } from "../../../module/rules/feat-rules.js";
import { totalGrants } from "../../../module/rules/grants.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");
const classDoc = (name) => CLASSES.find((doc) => doc.name === name);
const crossAbility = (name) => classDoc(name).system.abilities.find((ability) => ability.name === "Cross-Class Ability");

/** A Pointman's (or Schemer's) abilities as rule sources at a class level, with cross-class picks and their own. */
function sources(level, picks, { name = "Pointman", native } = {}) {
	const doc = classDoc(name);
	const cls = { id: "c", name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: picks }, native });
}
const pick = (option) => ({ ability: "cross-class ability", option });
const crossSources = (list) => list.filter((source) => /:.+: /.test(source.ref));

describe("the cross-class list (p42)", () => {
	it("is current on the Pointman and the Schemer", () => {
		expect(crossClassUpdate(classDoc("Pointman"), CLASSES)).toBeNull();
		expect(crossClassUpdate(classDoc("Schemer"), CLASSES)).toBeNull();
		expect(crossAbility("Schemer").crossClass).toEqual(crossAbility("Pointman").crossClass);
	});

	it("offers every base class ability on the list, with no note left", () => {
		const ability = crossAbility("Pointman");
		expect(ability.options).toHaveLength(CROSS_CLASS_LIST.length);
		expect(ability.options).toHaveLength(42);
		expect(ability.rules.filter((rule) => rule.kind === "note")).toEqual([]);
		expect(crossAbility("Schemer").rules.filter((rule) => rule.kind === "note")).toEqual([]);
	});

	it("counts each at the lowest class level its class gains it at", () => {
		const entries = buildCrossClass(CLASSES);
		const level = (key) => entries.find((entry) => entry.key === key).level;
		expect(level("advocate: absolute certainty")).toBe(1);
		expect(level("faceman: 1000 faces")).toBe(1);
		expect(level("scout: sneak attack")).toBe(4);
		expect(level("soldier: armor use")).toBe(4);
		expect(entries.find((entry) => entry.key === "wheelman: crash course").label).toBe("Wheelman: Driving School (Crash Course)");
		expect(crossClassKey("Scientist", "Ph.D.")).toBe("scientist: phd");
	});
});

describe("a cross-class pick's rules (p42)", () => {
	it("comes only once picked, at the emulated class level", () => {
		expect(crossSources(sources(6, []))).toEqual([]);
		const [l337] = crossSources(sources(6, [pick("hacker: 'l337")]));
		expect(l337.name).toBe("'L337");
		expect(l337.context.classLevel).toBe(1);
		const rules = sourceRules([l337]);
		expect(rules.find((rule) => rule.key === "autoSucceed").value).toBe(1);
	});

	it("takes the list's grade: Trap Door once a session, Rough Living +1, Sneak Attack 1 die", () => {
		const list = crossSources(sources(12, [pick("hacker: trap door"), pick("scout: rough living"), pick("scout: sneak attack")]));
		const byName = (name) => list.find((source) => source.name === name);
		expect(byName("Trap Door").context.cell).toMatchObject({ uses: 1, per: "session" });
		expect(byName("Rough Living").context.cell.bonus).toBe(1);
		expect(byName("Sneak Attack").context.gained).toBe(1);
		expect(ruleEffects(sourceRules([byName("Sneak Attack")]), "actor", {})).toBeDefined();
	});

	it("gains a grade each time one with grades is picked", () => {
		const [study] = crossSources(sources(9, [pick("scientist: intense study"), pick("scientist: intense study")]));
		expect(study.context.gained).toBe(2);
		const [once] = crossSources(sources(9, [pick("advocate: networks"), pick("advocate: networks")]));
		expect(once.context.gained).toBe(1);
	});

	it("takes its own options under its key: Ph.D.'s skill", () => {
		const list = crossSources(sources(6, [pick("scientist: phd"), { ability: "scientist: phd", option: "medicine" }]));
		expect(list[0].options).toEqual(["medicine"]);
		expect(totalGrants(sourceGrants(list), 10).maxRank).toEqual({ medicine: 5 });
		const entry = crossAbility("Pointman").crossClass.find((item) => item.key === "scientist: phd");
		expect(crossClassSlots(entry, 1)).toBe(1);
		expect(crossClassSlots(crossAbility("Pointman").crossClass.find((item) => item.key === "hacker: 'l337"), 1)).toBe(0);
	});

	it("adds nothing for an ability held from the class's own levels", () => {
		const native = new Set(["soldier: fight on"]);
		expect(crossSources(sources(6, [pick("soldier: fight on")], { native }))).toEqual([]);
	});

	it("works for the Schemer too", () => {
		expect(crossSources(sources(4, [pick("sleuth: human nature")], { name: "Schemer" })).map((source) => source.name)).toEqual(["Human Nature"]);
	});
});

describe("cross-class problems (p42)", () => {
	const entries = buildCrossClass(CLASSES);

	it("flags a pick taken too often, and one already held", () => {
		const result = crossClassProblems(entries, ["advocate: networks", "advocate: networks", "scientist: intense study", "scientist: intense study", "soldier: fight on"], new Set(["soldier: fight on"]));
		expect(result).toEqual({ repeated: ["Advocate: Networks"], held: ["Soldier: Fight On"] });
	});

	it("warns on the agent", () => {
		const table = (length) => Array.from({ length }, () => ({ bab: 0, fortitude: 0, reflex: 0, will: 0, defense: 0, initiative: 0, wealth: 0, gear: "", abilities: "" }));
		const operator = { name: "Operator", tier: "base", vitalityDie: 10, skillPoints: 4, proficiencies: 4, classSkills: [], table: table(20) };
		const pointman = classDoc("Pointman");
		const classes = {
			operator,
			pointman: { name: "Pointman", tier: pointman.system.tier, vitalityDie: 8, skillPoints: 6, proficiencies: 0, classSkills: pointman.system.classSkills,
				table: pointman.system.table, abilities: pointman.system.abilities, picks: [pick("advocate: networks"), pick("advocate: networks")] }
		};
		const advancement = [...Array(6).fill("operator"), ...Array(6).fill("pointman")].map((cls) => ({ class: cls, vitality: 5, attribute: "" }));
		const result = deriveAgent({
			attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 10, bonus: 0 }])),
			advancement, classes, grants: [], skills: {}, feats: [], wealth: { lifestyle: 0, possessions: 0, spendingCash: 0 }, interestsTaken: 0, xp: 0
		});
		expect(result.warnings.find((entry) => entry.key === "spycraft.warnings.crossClassRepeated")?.data).toEqual({ names: "Advocate: Networks" });
	});
});
