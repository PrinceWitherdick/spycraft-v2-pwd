import { describe, expect, it } from "vitest";
import { advantageMessage, advantageMoreMessage } from "../../module/rules/conflict-view.js";
import { advantageStep } from "../../module/rules/conflicts.js";

describe("advantageStep: what each extra pick of an Advantage adds", () => {
	it("grows a chase Attack by +2 and 1 threat a pick (p369)", () => {
		expect(advantageStep("chase", "attack")).toEqual({ bonus: { every: 1, amount: 2 }, threat: { every: 1, amount: 1 } });
	});

	it("moves the Lead 1 more every 2 extra picks (p369)", () => {
		expect(advantageStep("chase", "lead")).toEqual({ amount: { every: 2, amount: 1 } });
	});

	it("caps Access Point at 4 hours and Free Time at 3 (p379)", () => {
		expect(advantageStep("infiltration", "accessPoint")).toEqual({ hours: { every: 2, amount: 1, max: 4 } });
		expect(advantageStep("infiltration", "freeTime")).toEqual({ hours: { every: 2, amount: 1, max: 3 } });
	});

	it("warms or cools 1 more grade every 3 extra picks (p382, p389)", () => {
		expect(advantageStep("seduction", "charm")).toEqual({ grades: { every: 3, amount: 1 } });
		expect(advantageStep("seduction", "disappoint")).toEqual({ grades: { every: 3, amount: 1 } });
	});

	it("draws 1 more secret every 2 picks with Slip, and deepens the lie by 2 a pick (p372's example)", () => {
		expect(advantageStep("interrogation", "slip")).toEqual({ secrets: { every: 2, amount: 1 }, penalty: { every: 1, amount: 2 } });
	});

	it("lowers a Crisis's DC for the winner, to each conflict's floor (p369, p372, p379, p384, p389)", () => {
		expect(advantageStep("chase", "crisis")).toEqual({ dc: { every: 1, amount: 5, floor: 10 } });
		expect(advantageStep("brainwashing", "crisis")).toEqual({ dc: { every: 1, amount: 2, floor: 5 } });
		expect(advantageStep("infiltration", "crisis")).toEqual({ dc: { every: 1, amount: 4, floor: 20 } });
		expect(advantageStep("manhunt", "crisis")).toBeNull();
	});

	it("raises a Trace or Probe DC by 5 a pick, and counts a Profile's Lead 1 lower every 2 (p375–376, p387)", () => {
		expect(advantageStep("hacking", "trace")).toEqual({ dc: { every: 1, amount: 5 } });
		expect(advantageStep("manhunt", "profile")).toEqual({ lead: { every: 2, amount: 1 } });
	});

	it("takes 1 more publicity off with each extra manhunt Pause (p387)", () => {
		expect(advantageStep("manhunt", "pause")).toEqual({ rounds: { every: 1, amount: 1 }, publicity: { every: 1, amount: 1 } });
		expect(advantageStep("chase", "pause")).toEqual({ rounds: { every: 1, amount: 1 } });
	});

	it("gives nothing for an Advantage that doesn't grow", () => {
		for (const key of ["swap", "victory", "twist", "halt", "raid"]) expect(advantageStep("chase", key)).toBeNull();
	});
});

describe("the messages", () => {
	const keys = new Set(["spycraft.conflict.advantageOnce.any.attack", "spycraft.conflict.advantageMore.any.attack", "spycraft.conflict.advantageMore.manhunt.pause"]);
	const has = (key) => keys.has(key);

	it("reads an Advantage chosen once in its own words, where it has them", () => {
		expect(advantageMessage("chase", "attack", 1, has).text).toBe("spycraft.conflict.advantageOnce.any.attack");
		expect(advantageMessage("chase", "attack", 2, has).text).toBe("spycraft.conflict.advantageText.any.attack");
	});

	it("flattens the growth for a string", () => {
		expect(advantageMoreMessage("chase", "attack", has)).toEqual({
			text: "spycraft.conflict.advantageMore.any.attack", data: { bonus: 2, bonusEvery: 1, threat: 1, threatEvery: 1 }
		});
		expect(advantageMoreMessage("manhunt", "pause", has).text).toBe("spycraft.conflict.advantageMore.manhunt.pause");
		expect(advantageMoreMessage("chase", "swap", has)).toBeNull();
		expect(advantageMoreMessage("chase", "lead", has)).toBeNull();
	});
});
