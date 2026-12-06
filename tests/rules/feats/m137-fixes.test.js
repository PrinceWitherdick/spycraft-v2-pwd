/**
 * M137: pack rules that disagreed with the book. Each rule is read from the packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { abilitySource, heldAbilities, sourceRules } from "../../../module/rules/feat-rules.js";
import { abilityLevels } from "../../../module/rules/classes.js";

const CLASSES = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const classDoc = (file) => JSON.parse(readFileSync(`${CLASSES}${file}.json`, "utf8"));

/** A class ability's rules, as a character holding it at a class level with the options given would have them. */
function abilityRules(file, name, { options = [], classLevel = 10, numeral = 1, context = {} } = {}) {
	const definition = classDoc(file).system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${file}:${name}`, definition, { options, numeral, classLevel, gained: 1, cell: {}, optionCount: {} })], context);
}

describe("M137 the Sniper's 2-handed firearms and hurled weapons (p82)", () => {
	const knife = { kind: "hurled", hands: 1, ranged: true, melee: false };
	const rifle = { kind: "firearm", hands: 2, ranged: true, melee: false };
	const pistol = { kind: "firearm", hands: 1, ranged: true, melee: false };
	const launcher = { kind: "explosive", hands: 2, ranged: true, melee: false };
	const rules = () => [
		...abilityRules("sniper", "Surprise Shot").filter((rule) => rule.id === "threat"),
		...abilityRules("sniper", "Ranged Sneak Attack").filter((rule) => ["dice", "more"].includes(rule.id)),
		...abilityRules("sniper", "Perfect Killer", { options: ["oneShot"] }).filter((rule) => rule.id === "oneShot"),
		...abilityRules("sniper", "Magic Touch").filter((rule) => rule.id === "attack")
	];
	const weaponPasses = (rule, weapon) => matchWhen({ weapon: rule.when.weapon }, { weapon });

	it("finds the five rules", () => {
		expect(rules().map((rule) => rule.id)).toEqual(["threat", "dice", "more", "oneShot", "attack"]);
	});

	it("reach a 1-handed hurled weapon and a 2-handed firearm", () => {
		for (const rule of rules()) {
			expect(weaponPasses(rule, knife), rule.id).toBe(true);
			expect(weaponPasses(rule, rifle), rule.id).toBe(true);
		}
	});

	it("skip a 2-handed explosive and a 1-handed firearm", () => {
		for (const rule of rules()) {
			expect(weaponPasses(rule, launcher), rule.id).toBe(false);
			expect(weaponPasses(rule, pistol), rule.id).toBe(false);
		}
	});

	it("keep their bracing and flat-footed conditions", () => {
		const [threat, dice] = rules();
		expect(threat.when.targetStatus).toBe("flatFooted");
		expect(dice.when.braced).toBe(true);
	});
});

describe("Magic Touch as play builds it (p82: +1 from Sniper 5, +2 from Sniper 9)", () => {
	const sniper = classDoc("sniper").system;
	/** The Magic Touch attack rule's value for a Sniper of this class level, built through heldAbilities. */
	const attackAt = (level) => {
		const classes = [{ id: "s", name: "Sniper", level, abilities: abilityLevels(sniper.table.slice(0, level)) }];
		const rule = sourceRules(heldAbilities({ classes, sources: { s: sniper.abilities } }))
			.find((entry) => entry.ref === "ability:s:magic touch/attack");
		return Number(rule?.value) || 0;
	};

	it("adds nothing before Level 5", () => {
		expect(attackAt(4)).toBe(0);
	});

	it("adds 1 from Level 5 to Level 8", () => {
		for (const level of [5, 6, 7, 8]) expect(attackAt(level), level).toBe(1);
	});

	it("adds 2 at Levels 9 and 10", () => {
		for (const level of [9, 10]) expect(attackAt(level), level).toBe(2);
	});
});
