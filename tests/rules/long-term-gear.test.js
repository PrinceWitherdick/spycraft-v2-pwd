import { describe, expect, it } from "vitest";
import { deriveLoadout } from "../../module/rules/gear.js";
import {
	KEEPABLE_SOURCES,
	KEPT_SOURCE,
	atMissionEnd,
	carriedCash,
	countsAsKept,
	keptGearValue,
	longTermGearApplies
} from "../../module/rules/long-term-gear.js";

/** A loadout with nothing in it but what a test gives. */
const loadout = (input = {}) => deriveLoadout({
	inventory: [],
	stored: { reserve: { picks: {}, bonusPicks: 0, items: 0, bonusItems: 0 }, teamPick: "", upgradeTrades: {}, commonItems: 0, missionItems: 0 },
	classPicks: { W: 2, T: 1 },
	strength: 10,
	wisdom: 12,
	wisMod: 1,
	chaMod: 0,
	allegiance: "freelance",
	missionCaliber: 2,
	possessions: 0,
	...input
});

const item = (id, source, extra = {}) => ({ id, name: id, type: "gear", source, category: "W", caliber: 1, quantity: 1, weight: 0, carried: true, price: 0, ...extra });
const keys = (derived) => derived.warnings.map((warning) => warning.key);

describe("Long-Term Gear (the sidebar on p224)", () => {
	it("holds only for Freelance characters, and only when the world plays it", () => {
		expect(longTermGearApplies({ setting: true, allegiance: "freelance" })).toBe(true);
		expect(longTermGearApplies({ setting: true, allegiance: "faction" })).toBe(false);
		expect(longTermGearApplies({ setting: false, allegiance: "freelance" })).toBe(false);
	});

	it("keeps what an agent chose, was sent or built, and gives back the bundle's and an origin's gear", () => {
		for (const source of KEEPABLE_SOURCES) expect(atMissionEnd(source), source).toBe("keep");
		expect(KEEPABLE_SOURCES).toEqual(["mission", "team", "request", "reputation", "assembly"]);
		for (const source of ["bundle", "origin"]) expect(atMissionEnd(source), source).toBe("return");
		// Kept already, the agent's by Wealth, or found: left as it is.
		for (const source of [KEPT_SOURCE, "possession", "lifestyle", ""]) expect(atMissionEnd(source), source || "found").toBe("stay");
	});

	it("values the gear kept, leaving out what Wealth gives and what was found", () => {
		expect(countsAsKept(KEPT_SOURCE)).toBe(true);
		expect(countsAsKept("mission")).toBe(true);
		for (const source of ["possession", "lifestyle", "bundle", "origin", ""]) expect(countsAsKept(source), source || "found").toBe(false);
		const items = [
			{ source: KEPT_SOURCE, price: 2000, quantity: 3 },
			{ source: "mission", price: 500 },
			{ source: "possession", price: 9000 },
			{ source: "", price: 9000 },
			{ source: KEPT_SOURCE, price: null }
		];
		expect(keptGearValue(items)).toBe(6500);
		expect(keptGearValue([])).toBe(0);
	});

	it("carries the cash on hand into the next mission", () => {
		expect(carriedCash(1250)).toBe(1250);
		expect(carriedCash(0)).toBe(0);
		expect(carriedCash(-40)).toBe(0);
	});

	it("holds the picks brought to their total alone, whatever their categories", () => {
		// Three picks in all, all three spent on Weapons, though only two are Weapon picks.
		const inventory = [item("a", "mission"), item("b", "mission"), item("c", "mission")];
		const usual = loadout({ inventory });
		expect(usual.picks.over, "over in Weapons by the usual count").toBe(true);
		const kept = loadout({ inventory, longTerm: { netWorth: 100000 } });
		expect(kept.picks.over, "within the total").toBe(false);
		expect(kept.picks.categories.every((category) => category.over === 0)).toBe(true);
		expect(keys(kept)).not.toContain("spycraft.warnings.picksOver");
		// A fourth is one too many.
		const four = loadout({ inventory: [...inventory, item("d", "mission")], longTerm: { netWorth: 100000 } });
		expect(four.picks.over).toBe(true);
		expect(keys(four)).toContain("spycraft.warnings.picksOver");
	});

	it("doesn't count gear left behind as a pick, and holds what's brought to no Caliber", () => {
		const inventory = [item("stash", KEPT_SOURCE, { caliber: 5 }), item("brought", "mission", { caliber: 5 })];
		const kept = loadout({ inventory, longTerm: { netWorth: 100000 } });
		expect(kept.picks.total.spent).toBe(1);
		expect(kept.tooHigh, "no Caliber limit under the variant").toEqual([]);
		expect(loadout({ inventory: [item("brought", "mission", { caliber: 5 })] }).tooHigh, "the usual limit").toEqual(["brought"]);
	});

	it("warns when the gear kept is worth more than the Net Worth", () => {
		const inventory = [item("stash", KEPT_SOURCE, { price: 60000 }), item("brought", "mission", { price: 50000 }), item("own", "possession", { price: 900000 })];
		const within = loadout({ inventory, longTerm: { netWorth: 110000 } });
		expect(within.longTerm).toEqual({ value: 110000, netWorth: 110000, over: false });
		expect(keys(within)).not.toContain("spycraft.warnings.longTerm.overNetWorth");
		const over = loadout({ inventory, longTerm: { netWorth: 100000 } });
		expect(over.longTerm.over).toBe(true);
		expect(keys(over)).toContain("spycraft.warnings.longTerm.overNetWorth");
		// Without the variant nothing is valued.
		expect(loadout({ inventory }).longTerm).toBe(null);
	});

	it("has every Common Item chosen in the Intel Phase: none held for a Gear check, and a Caliber rise's chosen too", () => {
		const stored = { reserve: { picks: {}, bonusPicks: 0, items: 2, bonusItems: 3 }, teamPick: "", upgradeTrades: {}, commonItems: 0, missionItems: 0 };
		// Wisdom 12 gives 4 a mission; a Caliber rise's 3 are chosen with them under the variant.
		expect(loadout({ stored }).commonItems.allowed.mission).toBe(4);
		const kept = loadout({ stored, longTerm: { netWorth: 0 } });
		expect(kept.commonItems.allowed.mission).toBe(7);
		expect(keys(kept)).toContain("spycraft.warnings.longTerm.reserveItems");
		expect(keys(loadout({ stored }))).not.toContain("spycraft.warnings.longTerm.reserveItems");
	});
});
