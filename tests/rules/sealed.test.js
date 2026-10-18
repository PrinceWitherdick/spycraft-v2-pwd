import { describe, expect, it } from "vitest";
import { airSupplyOf, breachDamage, keepsOut, sealedSuit, worseBreach } from "../../module/rules/sealed.js";

const suitRules = [{ id: "airSupply", kind: "effect", key: "airSupply", value: 30 }, { id: "sealed", kind: "note", text: "Sealed" }];
const resistanceList = [{ type: "AC", value: 15 }, { type: "CN", value: "all" }, { type: "VC", value: 4 }];

describe("sealed armor (p286)", () => {
	it("reads an item's air supply", () => {
		expect(airSupplyOf(suitRules)).toBe(30);
		expect(airSupplyOf([])).toBeNull();
	});

	it("keeps its protection while it holds", () => {
		const suit = sealedSuit({ rules: suitRules, airUsed: 12, dr: { melee: 1, ranged: 0 }, resistanceList });
		expect(suit).toMatchObject({ sealed: true, breached: false, air: 30, airLeft: 18 });
		expect(suit.resistanceList).toHaveLength(3);
	});

	it("halves its DR and loses its \"all\" resistances once breached", () => {
		const suit = sealedSuit({ rules: suitRules, breach: 6, dr: { melee: 5, ranged: 3 }, resistanceList });
		expect(suit).toMatchObject({ breached: true, dr: { melee: 2, ranged: 1 } });
		expect(suit.resistanceList.map((entry) => entry.type)).toEqual(["AC", "VC"]);
	});

	it("isn't breached when it isn't sealed", () => {
		expect(sealedSuit({ rules: [], breach: 6, dr: { melee: 5, ranged: 3 } }).breached).toBe(false);
	});

	it("is breached by a physical attack that costs vitality or wounds, at the damage done", () => {
		expect(breachDamage({ lost: 7, types: ["lethal"] })).toBe(7);
		expect(breachDamage({ lost: 0, types: ["lethal"] })).toBe(0);
		expect(breachDamage({ lost: 4, types: ["heat"] })).toBe(0);
		expect(breachDamage({ lost: 4, types: ["lethal"], attack: false })).toBe(0);
		expect(worseBreach(7, 3)).toBe(7);
	});

	it("keeps contagions out while it marks them \"all\", unless swallowed or carried in by a wound", () => {
		expect(keepsOut({ CN: "all" }, "inhalation")).toBe(true);
		expect(keepsOut({ CN: "all" }, "")).toBe(true);
		expect(keepsOut({ CN: "all" }, "ingestion")).toBe(false);
		expect(keepsOut({ CN: 10 }, "inhalation")).toBe(false);
		expect(keepsOut({ contagion: "all" }, "contact")).toBe(true);
	});
});
