/**
 * Contagions (module/rules/contagions.js): contagion damage p337 and Table
 * 4.70 p289–290.
 */
import { describe, expect, it } from "vitest";
import {
	CONTAGIONS,
	contagion,
	contagionFromName,
	contagionSave,
	contagionStep,
	dosePenalty,
	parseEffect,
	parseTime,
	splitLoss,
	toSeconds
} from "../../module/rules/contagions.js";

describe("Table 4.70", () => {
	it("has every row, each with two readable phases", () => {
		const groups = Object.values(CONTAGIONS).reduce((counts, entry) => ({ ...counts, [entry.group]: (counts[entry.group] ?? 0) + 1 }), {});
		expect(groups).toEqual({ disease: 30, basic: 14, improved: 14, advanced: 14 });
		for (const entry of Object.values(CONTAGIONS)) {
			expect(entry.primary.dc).toBeLessThan(entry.secondary.dc);
			expect(entry.complexity).toMatch(/^\d+\/\+\d+$/);
		}
	});

	it("keeps spot-checked rows as printed", () => {
		const ebola = CONTAGIONS["disease.ebola"];
		expect(ebola.primary.dc).toBe(28);
		expect(ebola.secondary.effect.attributes).toEqual([
			{ attribute: "con", amount: "2d6", permanent: "all" },
			{ attribute: "str", amount: "2d6", permanent: "half" }
		]);
		expect(ebola.contagious).toBe(true);
		expect(CONTAGIONS["disease.chickenpox"].once).toBe(true);
		const knockout = CONTAGIONS["advanced.knockoutPoison"];
		expect(knockout.primary.onset).toEqual({ formula: "1d4", unit: "round" });
		expect(knockout.secondary.effect.condition).toEqual({ id: "unconscious", duration: "1d6", unit: "hour" });
		expect(CONTAGIONS["improved.lethalPoison"].primary.effect.lethal).toBe("3d6");
	});

	it("makes riot gas's blister agent blind in every phase", () => {
		const gas = contagion("gas.blisterAgent");
		expect(gas.primary.effect.condition.id).toBe("blinded");
		expect(gas.secondary.effect.condition.id).toBe("blinded");
		expect(CONTAGIONS["basic.blisterAgent"].primary.effect.condition.id).toBe("deafened");
	});
});

describe("reading the table", () => {
	it("reads onsets", () => {
		expect(parseTime("3d4 days")).toEqual({ formula: "3d4", unit: "day" });
		expect(() => parseTime("soon")).toThrow();
	});

	it("reads effects", () => {
		expect(parseEffect("1 Con, 1d4 Str†")).toEqual({
			attributes: [{ attribute: "con", amount: "1", permanent: "none" }, { attribute: "str", amount: "1d4", permanent: "half" }],
			condition: null,
			lethal: null
		});
		expect(parseEffect("Drunk for 1d6 hours").condition).toEqual({ id: "drunk", duration: "1d6", unit: "hour" });
		expect(parseEffect("2d6 lethal").lethal).toBe("2d6");
	});

	it("finds a contagion from a name", () => {
		expect(contagionFromName("Poison, knockout (improved)")).toBe("improved.knockoutPoison");
		expect(contagionFromName("Truth serum")).toBe("basic.truthSerum");
		expect(contagionFromName("Anthrax")).toBe("disease.anthrax");
		expect(contagionFromName("Nothing at all")).toBeNull();
	});
});

describe("running a contagion", () => {
	it("costs −1 per extra dose, to −10", () => {
		expect(dosePenalty(1)).toBe(0);
		expect(dosePenalty(3)).toBe(-2);
		expect(dosePenalty(20)).toBe(-10);
		expect(contagionSave(CONTAGIONS["basic.lethalPoison"], "secondary", 2)).toEqual({ dc: 14, modifier: -1 });
	});

	it("is shrugged off on a save, and moves to the secondary phase on a failure", () => {
		expect(contagionStep("primary", true)).toEqual({ cured: true, effect: null, next: null });
		expect(contagionStep("primary", false)).toEqual({ cured: false, effect: "primary", next: "secondary" });
		expect(contagionStep("secondary", false)).toEqual({ cured: false, effect: "secondary", next: "secondary" });
	});

	it("splits permanent attribute damage", () => {
		expect(splitLoss(5, "half")).toEqual({ temporary: 3, permanent: 2 });
		expect(splitLoss(5, "all")).toEqual({ temporary: 0, permanent: 5 });
		expect(splitLoss(5, "none")).toEqual({ temporary: 5, permanent: 0 });
	});

	it("counts time in 6-second rounds", () => {
		expect(toSeconds(3, "round")).toBe(18);
		expect(toSeconds(2, "day")).toBe(172800);
	});
});
