import { describe, expect, it } from "vitest";
import { depthShielded } from "../../module/rules/diving.js";
import { airOnDemand, sealedSuit } from "../../module/rules/sealed.js";

describe("a diving hardsuit ignores depth to 2,000 ft. (p286; M148)", () => {
	it("shields a dive no deeper than the suit holds out to", () => {
		expect(depthShielded({ depth: 300, deepest: 300 }, 2000)).toBe(true);
		expect(depthShielded({ depth: 300, deepest: 2100 }, 2000)).toBe(false);
		expect(depthShielded({ depth: 300, deepest: 300 }, null)).toBe(false);
		expect(depthShielded(null, 2000)).toBe(false);
	});
});

describe("a military flight suit's emergency oxygen (p287; M148)", () => {
	const rules = [{ kind: "effect", key: "airSupply", value: 15, onDemand: true }];

	it("holds 15 minutes, drawn only on demand", () => {
		expect(sealedSuit({ rules }).air).toBe(15);
		expect(airOnDemand(rules)).toBe(true);
		expect(airOnDemand([{ kind: "effect", key: "airSupply", value: 90 }])).toBe(false);
	});
});

describe("10-Second Solution stays out of Complex Tasks and Dramatic Conflicts (p45; M148)", async () => {
	const { readFileSync } = await import("node:fs");
	const { matchWhen } = await import("../../module/rules/feat-conditions.js");
	const scientist = JSON.parse(readFileSync("packs/src/classes/scientist.json", "utf8"));
	const found = [];
	const walk = (node) => {
		if (Array.isArray(node)) node.forEach(walk);
		else if (node && typeof node === "object") {
			if (node.box === "twenty") found.push(node);
			Object.values(node).forEach(walk);
		}
	};
	walk(scientist);

	it("applies to an Int-based check outside both", () => {
		expect(found).toHaveLength(2);
		for (const rule of found) {
			expect(matchWhen(rule.when, { attribute: "int", complexTask: "", conflict: null })).toBe(true);
			expect(matchWhen(rule.when, { attribute: "int", complexTask: "challenge", conflict: null })).toBe(false);
			expect(matchWhen(rule.when, { attribute: "int", complexTask: "", conflict: { type: "chase" } })).toBe(false);
		}
	});
});

describe("Stealth's key attribute follows the crowd (p120; M148)", async () => {
	const { stealthAttributes } = await import("../../module/rules/detection.js");

	it("is Dexterity among fewer than 10 people and Charisma among more", () => {
		expect(stealthAttributes(1)).toEqual(["dex"]);
		expect(stealthAttributes(9)).toEqual(["dex"]);
		expect(stealthAttributes(10)).toEqual(["cha"]);
	});

	it("lets Mingling Basics always use Dexterity (p197)", () => {
		expect(stealthAttributes(40, { alwaysDex: true })).toEqual(["cha", "dex"]);
	});
});
