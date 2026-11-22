/**
 * M137: pack rules that disagreed with the book. Each rule is read from the packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { abilitySource, sourceRules } from "../../../module/rules/feat-rules.js";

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
