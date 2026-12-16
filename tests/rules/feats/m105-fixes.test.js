/**
 * M105: pack rules that disagreed with the book. Each rule is read from the packs and held to its page.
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

describe("M105 Vehicular Instinct (Wheelman, p54)", () => {
	const rule = () => abilityRules("wheelman", "Drivers Only", { options: ["vehicularInstinct"] }).find((entry) => entry.id === "vehicularInstinct");
	const vehicle = { category: "vehicle", vehicleMounted: true };

	it("adds its 1d4 to a vehicle weapon's attack within 1 range increment, melee included", () => {
		expect(rule().value).toBe("1d4");
		expect(matchWhen(rule().when, { weapon: vehicle, increments: 1 })).toBe(true);
	});

	it("gives a ranged attack beyond the first increment nothing", () => {
		expect(matchWhen(rule().when, { weapon: vehicle, increments: 2 })).toBe(false);
		expect(matchWhen(rule().when, { weapon: { category: "handgun", vehicleMounted: false }, increments: 1 })).toBe(false);
	});
});
