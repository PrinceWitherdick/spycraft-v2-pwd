import { describe, expect, it } from "vitest";
import {
	BUILD_CHECKS,
	buildChallenges,
	buildChecksFor,
	buildErrorCost,
	buildOutcome,
	buildRefund,
	buildTask,
	fabricationMishap,
	gadgetBuild,
	lowestPower,
	softwareDc
} from "../../module/rules/building.js";
import { itemSize } from "../../module/rules/gear-codes.js";
import { findCheck } from "../../module/rules/checks-table.js";

describe("which check builds an item (p128, p141, p151, p154, p157)", () => {
	it("names checks the table has", () => {
		for (const key of Object.keys(BUILD_CHECKS)) {
			const [skill, check] = key.split(".");
			expect(findCheck(skill, check)?.complex, key).toBe(true);
		}
	});

	it("gives weapons, weapon and armor upgrades, armor and ammunition to Fabrication, and explosives to Chemistry (p151)", () => {
		expect(buildChecksFor({ type: "weapon", system: { category: "rifle" } })).toEqual(["science.fabrication"]);
		expect(buildChecksFor({ type: "weapon", system: { category: "explosive" } })).toEqual(["science.chemistry"]);
		expect(buildChecksFor({ type: "armor" })).toEqual(["science.fabrication"]);
		expect(buildChecksFor({ type: "ammunition" })).toEqual(["science.fabrication"]);
		expect(buildChecksFor({ type: "upgrade", system: { target: "weapon" } })).toEqual(["science.fabrication"]);
		expect(buildChecksFor({ type: "upgrade", system: { target: "armor" } })).toEqual(["science.fabrication"]);
		expect(buildChecksFor({ type: "upgrade", system: { target: "vehicle" } })).toEqual([]);
	});

	it("gives vehicles to Mechanics, gadgets to Super-Science and software to Programming", () => {
		expect(buildChecksFor({ type: "vehicle" })).toEqual(["mechanics.build"]);
		expect(buildChecksFor({ type: "mechanism" })).toEqual(["science.superScience"]);
		expect(buildChecksFor({ type: "gear", name: "Smoke program", system: { category: "E", gearKind: "software" } })).toEqual(["science.programming"]);
	});

	it("gives electronic gear to Electronics, and security, tradecraft and kits to either Build check", () => {
		expect(buildChecksFor({ type: "gear", name: "Smoke radio", system: { category: "E" } })).toEqual(["electronics.build"]);
		expect(buildChecksFor({ type: "gear", name: "Smoke lock", system: { category: "S" } })).toEqual(["electronics.build", "mechanics.build"]);
		expect(buildChecksFor({ type: "kit", name: "Smoke kit" })).toEqual(["electronics.build", "mechanics.build"]);
	});

	it("never builds resource picks, and gives acids to Chemistry (p151)", () => {
		expect(buildChecksFor({ type: "gear", name: "Animal, trained", system: { category: "R" } })).toEqual([]);
		expect(buildChecksFor({ type: "gear", name: "Acid, mild", system: { category: "S" } })).toEqual(["science.chemistry"]);
		expect(buildChecksFor({ type: "feat" })).toEqual([]);
	});

	it("reads an item's Size as its type prints it", () => {
		expect(itemSize({ type: "vehicle", system: { size: "L (2×3, D —)" } })).toBe("L");
		expect(itemSize({ type: "gear", system: { sizeHands: "S/1h" } })).toBe("S");
		expect(itemSize({ type: "kit", system: { size: "Small" } })).toBe("S");
		expect(itemSize({ type: "gear", system: {} })).toBe("");
	});
});

describe("a build's Complex Task (p101, p103–104)", () => {
	it("takes 2 Challenges a Caliber, and 1 for an item without one", () => {
		expect(buildChallenges(1)).toBe(2);
		expect(buildChallenges(5)).toBe(10);
		expect(buildChallenges(0)).toBe(1);
	});

	it("sets each Challenge at the Complexity, with Table 2.8's Medium time and money", () => {
		expect(buildTask({ check: "electronics.build", complexity: "25/+1", caliber: 2 })).toMatchObject({
			dc: 25, error: 1, challenges: 4, cost: 1000, time: { formula: "2d4", unit: "hour" }, multiplier: 1
		});
	});

	it("doubles the DC, time and money for a Large item (p103)", () => {
		expect(buildTask({ check: "mechanics.build", complexity: "20/+1", caliber: 1, size: "L" })).toMatchObject({
			dc: 40, cost: 500, time: { formula: "(1d4) * 2", unit: "hour" }
		});
		// Smaller than Medium counts as Medium.
		expect(buildTask({ check: "mechanics.build", complexity: "20/+1", caliber: 1, size: "S" })).toMatchObject({ dc: 20, cost: 250 });
	});

	it("spends no money on Programming (p157)", () => {
		expect(buildTask({ check: "science.programming", complexity: "15/+0", caliber: 1 })).toMatchObject({
			dc: 15, cost: 0, time: { formula: "1", unit: "hour" }
		});
	});

	it("counts software's Power Rating lower for the DC with Master Key, not its time or error range (F-278, p38, p157, p228)", () => {
		expect([softwareDc(1), softwareDc(5), softwareDc(8), softwareDc(-2)]).toEqual([10, 30, 45, 5]);
		expect([lowestPower("1–2"), lowestPower("8"), lowestPower("")]).toEqual([1, 8, null]);
		const plain = buildTask({ check: "science.programming", complexity: "45/+3", caliber: 5, power: 8 });
		const keyed = buildTask({ check: "science.programming", complexity: "45/+3", caliber: 5, power: 8, powerCut: 3 });
		expect(keyed).toMatchObject({ dc: 30, error: 3, tableDc: 45, powerCut: 3, time: plain.time });
		expect(plain.powerCut).toBeUndefined();
		// Another build check, or no Power Rating to count from, is left alone.
		expect(buildTask({ check: "electronics.build", complexity: "45/+3", caliber: 5, power: 8, powerCut: 3 }).dc).toBe(45);
		expect(buildTask({ check: "science.programming", complexity: "45/+3", caliber: 5, power: null, powerCut: 3 }).dc).toBe(45);
	});

	it("refuses an item with no Complexity, or more than 10 Challenges", () => {
		expect(buildTask({ check: "electronics.build", complexity: "", caliber: 1 })).toEqual({ refused: "noComplexity" });
		expect(buildTask({ check: "electronics.build", complexity: "20/+1", challenges: 12 })).toEqual({ refused: "tooMany" });
		expect(buildTask({ check: "science.fabrication", complexity: "20/+1", caliber: 1, challenges: 11 })).toEqual({ refused: "tooMany" });
		expect(buildTask({ check: "athletics.smash", complexity: "20/+1", caliber: 1 })).toEqual({ refused: "check" });
	});
});

describe("a gadget's Super-Science task (p157, p280)", () => {
	it("takes the highest Complexity of its Mechanisms and adds up their Challenges", () => {
		expect(gadgetBuild([{ complexity: "30/+2", caliber: 2 }, { complexity: "/+0", caliber: 1 }, { complexity: "25/+3", caliber: 1 }]))
			.toEqual({ complexity: "30/+3", challenges: 8 });
		expect(gadgetBuild([])).toEqual({ refused: "noMechanisms" });
	});

	it("matches the book's DC 60 gadget, and each step of more investment", () => {
		const base = { check: "science.superScience", complexity: "60/+5", challenges: 10 };
		expect(buildTask(base)).toMatchObject({ dc: 60, error: 5, cost: 500000, time: { formula: "4d4", unit: "month" } });
		expect(buildTask({ ...base, steps: 1 })).toMatchObject({ dc: 55, error: 4, cost: 1000000, time: { formula: "(4d4) * 2", unit: "month" } });
		expect(buildTask({ ...base, steps: 2 })).toMatchObject({ dc: 50, error: 3, cost: 1500000 });
	});

	it("starts at DC 20, and never steps below it nor the check's own error range", () => {
		expect(buildTask({ check: "science.superScience", complexity: "/+0", challenges: 2 })).toMatchObject({ dc: 20, error: 0 });
		expect(buildTask({ check: "science.superScience", complexity: "25/+1", challenges: 2, steps: 3 })).toMatchObject({ dc: 20, error: 0, cost: 10000 * 4 });
	});

	it("refuses a gadget of more than 10 Challenges", () => {
		const gadget = gadgetBuild([{ complexity: "30/+2", caliber: 3 }, { complexity: "30/+2", caliber: 3 }]);
		expect(buildTask({ check: "science.superScience", ...gadget })).toEqual({ refused: "tooMany" });
	});
});

describe("what a Challenge's threat or error does", () => {
	it("gives back half a Build Challenge's money on a threat, at least $50, and costs half again on an error", () => {
		expect(buildRefund(1000)).toBe(500);
		expect(buildRefund(60)).toBe(50);
		expect(buildRefund(0)).toBe(0);
		expect(buildErrorCost(1001)).toBe(501);
		expect(buildOutcome("electronics.build", "threat", { invested: 1000 })).toMatchObject({ refund: 500, extraCost: 0 });
		expect(buildOutcome("science.fabrication", "error", { invested: 250 })).toMatchObject({ refund: 0, extraCost: 125 });
		expect(buildOutcome("mechanics.build", "success", { invested: 250 })).toMatchObject({ refund: 0, extraCost: 0 });
	});

	it("halves or doubles a Programming Challenge's time", () => {
		expect(buildOutcome("science.programming", "threat")).toMatchObject({ timeFactor: 0.5, minimumTime: { count: 1, unit: "hour" } });
		expect(buildOutcome("science.programming", "error")).toMatchObject({ timeFactor: 2, refund: 0 });
	});

	it("halves a Super-Science Challenge's time, and blows up 1d6 a Challenge completed on an error", () => {
		expect(buildOutcome("science.superScience", "threat")).toMatchObject({ timeFactor: 0.5, roundUp: true, minimumTime: { count: 1, unit: "week" } });
		expect(buildOutcome("science.superScience", "error", { done: 3 })).toMatchObject({ blast: "3d6" });
		expect(buildOutcome("science.superScience", "error", { done: 0 })).toMatchObject({ blast: null });
	});

	it("hurts the maker only of a weapon whose Fabrication fails for good (p154)", () => {
		expect(fabricationMishap("science.fabrication", "weapon")).toBe(true);
		expect(fabricationMishap("science.fabrication", "armor")).toBe(false);
		expect(fabricationMishap("mechanics.build", "weapon")).toBe(false);
	});
});
