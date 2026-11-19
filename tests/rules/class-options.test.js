import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { optionsDiffer, optionsForSlot } from "../../module/rules/classes.js";

const options = ["a", "b", "c"].map((key) => ({ key }));
const keys = (list) => list.map(({ key }) => key);
const CLASSES = new URL("../../packs/src/classes/", import.meta.url);
const classDocs = readdirSync(CLASSES).filter((file) => file.endsWith(".json"))
	.map((file) => JSON.parse(readFileSync(new URL(file, CLASSES), "utf8")))
	.filter((doc) => doc.type === "class");

describe("picking a class ability's options", () => {
	it("leaves every option open when they may repeat (Fight On, p51)", () => {
		expect(optionsDiffer({ slots: "" })).toBe(false);
		expect(keys(optionsForSlot({ slots: "", options }, ["a"], 1))).toEqual(["a", "b", "c"]);
	});

	it("offers each slot what the others haven't taken, and its own (Mad Skillz, p38)", () => {
		const ability = { slots: "distinct", options };
		expect(optionsDiffer(ability)).toBe(true);
		expect(keys(optionsForSlot(ability, ["a", "b"], 0))).toEqual(["a", "c"]);
		expect(keys(optionsForSlot(ability, ["a", "b"], 2))).toEqual(["c"]);
	});

	it("keeps a repeat already made, so it isn't lost", () => {
		expect(keys(optionsForSlot({ slots: "distinct", options }, ["a", "a"], 1))).toEqual(["a", "b", "c"]);
	});

	it("treats a table entry's slots as different choices (Versatility, p41)", () => {
		expect(keys(optionsForSlot({ slots: "cell", options }, ["c"], 1))).toEqual(["a", "b"]);
	});

	it("lets a cross-class pick repeat once a grade (p42)", () => {
		const ability = { slots: "distinct", options, crossClass: [{ key: "a", grades: 2 }, { key: "b", grades: 1 }] };
		expect(keys(optionsForSlot(ability, ["a", "b"], 2))).toEqual(["a", "c"]);
		expect(keys(optionsForSlot(ability, ["a", "a", "b"], 3))).toEqual(["c"]);
	});

	it("says of every long list in the classes how its picks work", () => {
		const unsaid = classDocs.flatMap((doc) => doc.system.abilities
			.filter((ability) => ability.options?.length > 2 && !["cell", "distinct", "once"].includes(ability.slots))
			.map((ability) => `${doc.name}: ${ability.name}`));
		expect(unsaid).toEqual([]);
	});
});

describe("the conditions the packs' rules name", () => {
	const labels = JSON.parse(readFileSync(new URL("../../languages/en.json", import.meta.url), "utf8")).spycraft.featRules.when;
	const named = new Set();
	const visit = (node) => {
		if (Array.isArray(node)) return node.forEach(visit);
		if (!node || typeof node !== "object") return undefined;
		if (node.when && typeof node.when === "object" && !Array.isArray(node.when)) Object.keys(node.when).forEach((key) => named.add(key));
		return Object.values(node).forEach(visit);
	};
	const PACKS = new URL("../../packs/src/", import.meta.url);
	for (const entry of readdirSync(PACKS, { recursive: true })) {
		if (String(entry).endsWith(".json")) visit(JSON.parse(readFileSync(new URL(String(entry).replaceAll("\\", "/"), PACKS), "utf8")));
	}

	it("each have words for the item sheets' rule lines", () => {
		expect(named.size).toBeGreaterThan(0);
		expect([...named].filter((key) => !(key in labels))).toEqual([]);
	});
});
