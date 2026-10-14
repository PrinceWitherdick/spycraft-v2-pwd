import { describe, expect, it } from "vitest";
import {
	MENTAL_RECOVERY,
	STABILIZE_DC,
	contagionEffect,
	firstAidDc,
	firstAidEffect,
	improvedStressRow,
	rAndREffect,
	stabilizeEffect,
	stressRow,
	surgeryAttributeDc,
	surgeryEffect,
	surgeryRecoveryHours,
	therapyEffect,
	treatmentEffect
} from "../../module/rules/medicine.js";
import { resultTier } from "../../module/rules/check-card.js";

const outcome = (over) => ({ success: true, threat: false, error: false, critical: false, criticalFailure: false, ...over });

describe("a settled check's tier (p98)", () => {
	it("tells threats, criticals, errors and critical failures apart", () => {
		expect(resultTier(outcome({ success: null }))).toBeNull();
		expect(resultTier(outcome({}))).toBe("success");
		expect(resultTier(outcome({ threat: true }))).toBe("threat");
		expect(resultTier(outcome({ threat: true, critical: true }))).toBe("criticalSuccess");
		expect(resultTier(outcome({ success: false }))).toBe("failure");
		expect(resultTier(outcome({ success: false, error: true }))).toBe("error");
		expect(resultTier(outcome({ success: false, error: true, criticalFailure: true }))).toBe("criticalFailure");
	});

	it("settles a check with no DC on its roll alone", () => {
		expect(resultTier(outcome({ success: null, threat: true }), { noDc: true })).toBe("threat");
		expect(resultTier(outcome({ success: null, error: true }), { noDc: true })).toBe("error");
		expect(resultTier(outcome({ success: null }), { noDc: true })).toBe("success");
	});
});

describe("First Aid (p143–144)", () => {
	it("sets a standard patient's DC by its accumulated damage", () => {
		expect(firstAidDc({ standard: true, damage: 12 })).toBe(27);
	});

	it("sets a special patient's DC by half the vitality lost, at most 30, and 10 more for wounds", () => {
		expect(firstAidDc({ standard: false, vitalityLost: 7 })).toBe(19);
		expect(firstAidDc({ standard: false, vitalityLost: 60 })).toBe(30);
		expect(firstAidDc({ standard: false, vitalityLost: 60, woundsLost: 2 })).toBe(40);
	});

	it("heals a special patient by Career Level and dice", () => {
		expect(firstAidEffect("success", { standard: false, careerLevel: 4 })).toEqual({ heal: { subdual: "1d4 + 1", wounds: "1d4 + 1", vitality: 4 } });
		expect(firstAidEffect("threat", { standard: false, careerLevel: 4 }).heal.vitality).toBe(4);
		expect(firstAidEffect("criticalSuccess", { standard: false, careerLevel: 4 }).heal).toMatchObject({ wounds: "2d4", vitality: 8 });
	});

	it("hurts on an error or critical failure, and does nothing on a plain failure", () => {
		expect(firstAidEffect("error", { standard: false })).toEqual({ harm: { lethal: 1, subdual: "1d6" } });
		expect(firstAidEffect("criticalFailure", { standard: false })).toEqual({ harm: { lethal: "1d4", subdual: "1d6" } });
		expect(firstAidEffect("failure", { standard: false })).toEqual({});
	});

	it("halves or clears a standard patient's damage, or adds to it", () => {
		expect(firstAidEffect("success", { standard: true })).toEqual({ sceneDamage: "half" });
		expect(firstAidEffect("criticalSuccess", { standard: true })).toEqual({ sceneDamage: "all" });
		expect(firstAidEffect("criticalFailure", { standard: true })).toEqual({ sceneHarm: "1d8 + 2" });
	});
});

describe("Stabilize (p144)", () => {
	it("is DC 15 for the dying", () => expect(STABILIZE_DC).toBe(15));

	it("stabilizes at 0 wounds, or conscious on a threat or critical success", () => {
		expect(stabilizeEffect("success")).toEqual({ wounds: 0, conscious: false });
		expect(stabilizeEffect("threat")).toEqual({ wounds: 1, conscious: true });
		expect(stabilizeEffect("criticalSuccess")).toEqual({ wounds: "1d4 + 1", conscious: true });
		expect(stabilizeEffect("error")).toEqual({ lose: 1 });
		expect(stabilizeEffect("criticalFailure")).toEqual({ dies: true });
	});

	it("holds a poison a round and lowers its DC, or longer on a threat", () => {
		expect(contagionEffect("success", { result: 22, dc: 19, kind: "poison", unit: "round" }))
			.toEqual({ hold: { count: 1, unit: "round" }, dcShift: -1, staved: true });
		expect(contagionEffect("threat", { result: 25, dc: 19, kind: "poison", unit: "round" }).hold).toEqual({ count: 6, unit: "round" });
	});

	it("holds a disease an increment, or days on a threat, and cures on a critical success", () => {
		expect(contagionEffect("success", { result: 16, dc: 14, kind: "disease", unit: "day" }).hold).toEqual({ count: 1, unit: "day" });
		expect(contagionEffect("threat", { result: 18, dc: 14, kind: "disease", unit: "week" }).hold).toEqual({ count: 4, unit: "day" });
		expect(contagionEffect("criticalSuccess", { result: 30, dc: 14, kind: "disease", unit: "day" })).toEqual({ cured: true });
		expect(contagionEffect("criticalFailure", { result: 1, dc: 14, kind: "disease", unit: "day" })).toEqual({ exposed: true, barred: true });
	});
});

describe("Surgery (p144–145)", () => {
	it("sets an attribute's DC by its damage", () => {
		expect(surgeryAttributeDc({ temporary: 2, permanent: 1 })).toBe(25);
	});

	it("heals temporary or permanent damage, or makes it worse", () => {
		expect(surgeryEffect("success", { type: "attribute" })).toEqual({ temporary: "1d4" });
		expect(surgeryEffect("success", { type: "attribute", part: "permanent" })).toEqual({ permanent: 1 });
		expect(surgeryEffect("criticalSuccess", { type: "attribute", part: "permanent" })).toEqual({ permanent: "1d4 + 1" });
		expect(surgeryEffect("criticalFailure", { type: "attribute" })).toEqual({ worsen: 1 });
	});

	it("shortens a critical injury, or lengthens it by the dice spent", () => {
		expect(surgeryEffect("success", { type: "injury" })).toEqual({ shorten: 2 });
		expect(surgeryEffect("criticalSuccess", { type: "injury" })).toEqual({ shorten: "all" });
		expect(surgeryEffect("criticalFailure", { type: "injury" }, 3)).toEqual({ lengthen: 3 });
	});

	it("keeps the patient sickened a day less per 5 over the DC, halved on a threat and doubled on an error", () => {
		expect(surgeryRecoveryHours("success", 5, 11)).toBe(72);
		expect(surgeryRecoveryHours("success", 2, 20)).toBe(24);
		expect(surgeryRecoveryHours("threat", 2, 20)).toBe(12);
		expect(surgeryRecoveryHours("error", 3, 0)).toBe(144);
	});
});

describe("Therapy and R&R (p145, p151)", () => {
	it("reads Table 2.34 from the worst stress condition held", () => {
		expect(stressRow([])).toBe("none");
		expect(stressRow(["shaken1", "shaken3"])).toBe("shaken3");
		expect(MENTAL_RECOVERY[stressRow(["drained"])]).toEqual({ dc: 60, error: 4 });
		expect(MENTAL_RECOVERY.brainwashing).toEqual({ dc: 40, error: 2 });
	});

	it("recovers stress by the healer's Wisdom, or conditioning episodes", () => {
		expect(therapyEffect("success", { wisMod: 2 })).toEqual({ recover: { formula: "1d6 + 2", min: 1 } });
		expect(therapyEffect("criticalSuccess", { wisMod: -1 })).toEqual({ recover: { formula: "2d6 - 2", min: 3 } });
		expect(therapyEffect("success", { wisMod: 2, conditioning: true })).toEqual({ episodes: 1 });
		expect(therapyEffect("error", { wisMod: 2 })).toEqual({ harm: "1d6" });
	});

	it("improves a stress condition a grade when stress falls below its threshold", () => {
		// Wis 10: shaken II stands above 20 stress.
		expect(improvedStressRow("shaken2", 25, 10)).toBe("shaken2");
		expect(improvedStressRow("shaken2", 18, 10)).toBe("shaken1");
		expect(improvedStressRow("shaken1", 4, 10)).toBe("none");
		expect(improvedStressRow("drained", 0, 10)).toBe("drained");
	});

	it("gives R&R its own dice", () => {
		expect(rAndREffect("success")).toEqual({ recover: { formula: "1d4", min: 0 } });
		expect(rAndREffect("criticalFailure")).toEqual({ harm: "2d4" });
	});
});

describe("Treatment (p145)", () => {
	it("multiplies the day's natural healing, stops it, or hurts", () => {
		expect(treatmentEffect("success")).toEqual({ rate: 2 });
		expect(treatmentEffect("threat")).toEqual({ rate: 3 });
		expect(treatmentEffect("criticalSuccess")).toEqual({ rate: 5 });
		expect(treatmentEffect("error")).toEqual({ rate: 0 });
		expect(treatmentEffect("criticalFailure")).toEqual({ harm: "1d6 + 1" });
	});
});
