import { describe, expect, it } from "vitest";
import { CODE_BOOST, codeProgress, finishedCode } from "../../module/rules/codes.js";
import { ITEM_DEFENSE, itemDefense } from "../../module/rules/combat.js";
import { CONTAMINATED_SAVE_MARGIN, DOSABLE_STATUSES, INJECTOR_SAVE_BASE, weaponExposure } from "../../module/rules/contagions.js";
import { DISABLE_TASK_POWER, deviceDisable, disableChallenges } from "../../module/rules/security.js";
import { MORALE_TRIGGERS, moraleDc, moraleTriggerFrom } from "../../module/rules/social.js";

describe("morale triggers (Table 2.38, p150)", () => {
	it("reads being outnumbered from the side's odds", () => {
		expect(moraleTriggerFrom({ odds: 1 }), "even").toBe(null);
		expect(moraleTriggerFrom({ odds: Infinity }), "no opponents").toBe(null);
		expect(moraleTriggerFrom({ odds: 2 / 3 }), "3 against 2").toBe("outnumbered");
		expect(moraleTriggerFrom({ odds: 1 / 2 }), "2 to 1").toBe("outnumbered2");
		expect(moraleTriggerFrom({ odds: 2 / 5 }), "5 against 2").toBe("outnumbered2");
		expect(moraleTriggerFrom({ odds: 1 / 3 })).toBe("outnumbered3");
		expect(moraleTriggerFrom({ odds: 1 / 4 })).toBe("outnumbered4");
		expect(moraleTriggerFrom({ odds: 1 / 7 }), "5 to 1 or more").toBe("outnumbered5");
		expect(moraleTriggerFrom({ odds: 0 }), "no one able left").toBe("outnumbered5");
	});

	it("reads the share of the group incapacitated, rounded down and at least one", () => {
		expect(moraleTriggerFrom({ odds: 1, groupSize: 8, downCount: 1 }), "1 of 8").toBe(null);
		expect(moraleTriggerFrom({ odds: 1, groupSize: 8, downCount: 2 })).toBe("quarterDown");
		expect(moraleTriggerFrom({ odds: 1, groupSize: 8, downCount: 4 })).toBe("halfDown");
		expect(moraleTriggerFrom({ odds: 1, groupSize: 8, downCount: 6 })).toBe("threeQuartersDown");
		expect(moraleTriggerFrom({ odds: 1, groupSize: 3, downCount: 1 }), "1½ rounds down to 1").toBe("halfDown");
		expect(moraleTriggerFrom({ odds: 1, groupSize: 3, downCount: 0 }), "no one down").toBe(null);
	});

	it("takes only the most severe trigger, by its DC", () => {
		expect(moraleTriggerFrom({ odds: 2 / 3, groupSize: 4, downCount: 2 }), "half down beats under 2 to 1").toBe("halfDown");
		expect(moraleTriggerFrom({ odds: 1 / 2, groupSize: 4, downCount: 1, superiorDown: true }), "the superior down").toBe("superiorDown");
		expect(moraleTriggerFrom({ odds: 1 / 6, superiorDown: true }), "5 to 1 beats the superior").toBe("outnumbered5");
		expect(moraleDc({ trigger: moraleTriggerFrom({ odds: 1, superiorDown: true }) })).toEqual({ dc: 30, error: 3 });
		expect(MORALE_TRIGGERS.threeQuartersDown).toEqual({ dc: 25, error: 2 });
	});
});

describe("an item's Defense (p103, p331)", () => {
	it("is 5 + Size standing still, 10 + Size moving, the holder's Defense + Size carried", () => {
		expect(ITEM_DEFENSE).toEqual({ stationary: 5, moving: 10 });
		expect(itemDefense({ size: "M" })).toBe(5);
		expect(itemDefense({ size: "T", state: "stationary" }), "Tiny's +2").toBe(7);
		expect(itemDefense({ size: "D", state: "moving" }), "Diminutive's +4").toBe(14);
		expect(itemDefense({ size: "H", state: "moving" }), "Huge's −2").toBe(8);
		expect(itemDefense({ size: "T", state: "carried", holderDefense: 16 })).toBe(18);
		expect(itemDefense({ size: "", state: "carried", holderDefense: 12 }), "no Size counts as Medium").toBe(12);
	});
});

describe("disabling a placed device (p158–159)", () => {
	it("is a Complex Task from Power Rating 2, a Challenge a point", () => {
		expect(DISABLE_TASK_POWER).toBe(2);
		expect(disableChallenges(1)).toBe(0);
		expect(disableChallenges(2)).toBe(2);
		expect(disableChallenges(7)).toBe(7);
	});

	it("disables at the DC; an error trips a linked system; a critical failure bars and fools", () => {
		expect(deviceDisable({ tier: "success", result: 22, dc: 20 })).toMatchObject({ disabled: true, trips: false, time: 1 });
		expect(deviceDisable({ tier: "failure", result: 18, dc: 20 }).disabled).toBe(false);
		expect(deviceDisable({ tier: "threat", result: 25, dc: 20 }).time, "½ the time").toBe(1 / 2);
		expect(deviceDisable({ tier: "criticalSuccess", result: 25, dc: 20 }).time, "¼ the time").toBe(1 / 4);
		expect(deviceDisable({ tier: "error", result: 25, dc: 20 }), "an error never disables").toMatchObject({ disabled: false, trips: true, bars: false });
		expect(deviceDisable({ tier: "criticalFailure", result: 25, dc: 20 })).toMatchObject({ disabled: false, trips: true, bars: true, fooled: true });
		expect(deviceDisable({ tier: "success", result: 30, dc: 20, barred: true }), "barred").toMatchObject({ disabled: false, fooled: true, trips: false });
	});
});

describe("a code's boost (p156)", () => {
	const check = (result, tier = "success", extra = {}) => ({ kind: "new", result, tier, ...extra });

	it("costs 2 more dice and adds 1 action die to the lowest result", () => {
		expect(CODE_BOOST).toEqual({ dice: 2, rolled: 1 });
		const progress = codeProgress([check(30), check(26), check(28, "criticalSuccess", { boost: 5 })]);
		expect(progress.results, "26 raised to 31").toEqual([30, 31, 28, 28]);
		expect(finishedCode(progress.results).dc).toBe(28);
	});

	it("goes on the critical success's own result when that's the lowest, and does nothing unboosted", () => {
		expect(codeProgress([check(30), check(24, "criticalSuccess", { boost: 4 })]).results).toEqual([30, 28, 24]);
		expect(codeProgress([check(30), check(24, "criticalSuccess")]).results).toEqual([30, 24, 24]);
	});
});

describe("contagions on weapons (p303, p337)", () => {
	it("an injector exposes on lost wounds, else a Reflex save at 10 + the damage before DR", () => {
		expect(INJECTOR_SAVE_BASE).toBe(10);
		expect(weaponExposure({ injector: true, wounds: 1, damage: 6 })).toEqual({ exposed: true, save: null });
		expect(weaponExposure({ injector: true, wounds: 0, damage: 6 })).toEqual({ exposed: false, save: { key: "reflex", dc: 16 } });
		expect(weaponExposure({ injector: true, special: false, damage: 9 }).save?.dc, "a standard character saves too").toBe(19);
	});

	it("any other contaminated weapon needs lethal damage that costs a wound, or a standard Damage save made by 5 or less", () => {
		expect(CONTAMINATED_SAVE_MARGIN).toBe(5);
		expect(weaponExposure({ wounds: 1 }).exposed).toBe(true);
		expect(weaponExposure({ wounds: 0 }).exposed, "vitality only").toBe(false);
		expect(weaponExposure({ lethal: false, wounds: 3 }).exposed, "subdual").toBe(false);
		expect(weaponExposure({ special: false, savedBy: 5 }).exposed).toBe(true);
		expect(weaponExposure({ special: false, savedBy: 0 }).exposed).toBe(true);
		expect(weaponExposure({ special: false, savedBy: 6 }).exposed, "saved well").toBe(false);
		expect(weaponExposure({ special: false, savedBy: null }).exposed, "failed the save").toBe(false);
	});

	it("doses a held, helpless, sleeping or unconscious target with no attack", () => {
		expect(DOSABLE_STATUSES).toEqual(expect.arrayContaining(["held", "helpless", "sleeping", "unconscious"]));
	});
});
