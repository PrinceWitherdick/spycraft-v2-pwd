import { describe, expect, it } from "vitest";
import { damageFormulaWords, formulaWords, isFormula, keyWords } from "../../module/rules/formula-words.js";

// A stand-in for the sheet's labels (module/sheets/grant-labels.js), so the words read plainly here.
const PHRASES = {
	roundDown: ({ value }) => `${value}, rounded down`,
	roundUp: ({ value }) => `${value}, rounded up`,
	upTo: ({ value, limit }) => `${value}, up to ${limit}`,
	atLeast: ({ value, limit }) => `${value}, at least ${limit}`,
	lower: ({ a, b }) => `the lower of ${a} and ${b}`,
	higher: ({ a, b }) => `the higher of ${a} and ${b}`
};
const label = (kind, data) => (kind === "ref" ? `<${data.path}>` : PHRASES[kind](data));
const read = (formula) => formulaWords(formula, label);

describe("formula words (item sheets' What it does)", () => {
	it("names a single reference, and calls it simple", () => {
		expect(read("@mod.cha")).toEqual({ text: "<mod.cha>", simple: true });
		expect(read("@ranks.@option")).toEqual({ text: "<ranks.@option>", simple: true });
	});

	it("reads rounding and limits as phrases", () => {
		expect(read("min(5, floor(@ranks.investigation / 5))")).toEqual({ text: "<ranks.investigation> ÷ 5, rounded down, up to 5", simple: false });
		expect(read("ceil(@classLevel / 2)").text).toBe("<classLevel> ÷ 2, rounded up");
		expect(read("max(1, @mod.wis)").text).toBe("<mod.wis>, at least 1");
		expect(read("min(5, floor(max(@ranks.acrobatics, @ranks.drive) / 5))").text)
			.toBe("(the higher of <ranks.acrobatics> and <ranks.drive>) ÷ 5, rounded down, up to 5");
	});

	it("brackets a phrase inside arithmetic", () => {
		expect(read("1 + floor(@careerLevel / 4)").text).toBe("1 + (<careerLevel> ÷ 4, rounded down)");
		expect(read("5 + min(1, floor(@caliber / 3)) + floor(@caliber / 5)").text)
			.toBe("5 + (<caliber> ÷ 3, rounded down, up to 1) + (<caliber> ÷ 5, rounded down)");
		expect(read("5 + @featCount.terrain").text).toBe("5 + <featCount.terrain>");
		expect(read("2 + 2 * floor(@classLevel / 20)").text).toBe("2 + 2 × (<classLevel> ÷ 20, rounded down)");
	});

	it("writes a penalty with a minus sign, however the formula spells it", () => {
		expect(read("0 - @featCount.covert")).toEqual({ text: "−<featCount.covert>", simple: true });
		expect(read("-max(0, @mod.int)")).toEqual({ text: "−(<mod.int>, at least 0)", simple: true });
		expect(read("0 - max(1, @mod.wis)").text).toBe("−(<mod.wis>, at least 1)");
		expect(read("@mod.cha - @mod.str").text).toBe("<mod.cha> − <mod.str>");
		expect(read("-@markValue.expertise").text).toBe("−<markValue.expertise>");
	});

	it("keeps dice as dice", () => {
		expect(read("{@gained}d4").text).toBe("<gained>d4");
		expect(read("{@numeral + 1}d6").text).toBe("(<numeral> + 1)d6");
	});

	it("names the references in place when it can't read the rest", () => {
		expect(read("@numeral ?? 2").text).toBe("<numeral> ?? 2");
		expect(read("sqrt(@bab)").text).toBe("sqrt(<bab>)");
	});

	it("tells formulas from numbers and plain words", () => {
		expect(isFormula("@bab")).toBe(true);
		expect(isFormula("max(0, 2)")).toBe(true);
		expect(isFormula("adjacent")).toBe(false);
		expect(isFormula(3)).toBe(false);
	});

	it("puts a key in words", () => {
		expect(keyWords("maneuverVehicle")).toBe("maneuver vehicle");
		expect(keyWords("ranged-attack")).toBe("ranged attack");
	});
});

describe("damageFormulaWords (F-144)", () => {
	const label = (kind, { formula, fraction }) => `${kind}[${formula}|${fraction}]`;

	it("says a halved damage in words, the formula inside kept", () => {
		expect(damageFormulaWords("ceil((1d6 + 7) * 0.5)", label)).toBe("halfUp[1d6 + 7|0.5]");
		expect(damageFormulaWords("max(1, floor((2d6 + 1) / 2))", label)).toBe("halfDown[2d6 + 1|0.5]");
		expect(damageFormulaWords("floor((3d6) * 0.25)", label)).toBe("partDown[3d6|0.25]");
	});

	it("reads a part with a bracket of its own, and leaves a plain formula alone", () => {
		expect(damageFormulaWords("ceil(((1d6 + 2) * 2) * 0.5)", label)).toBe("halfUp[(1d6 + 2) * 2|0.5]");
		expect(damageFormulaWords("1d10 + 2", label)).toBe("1d10 + 2");
		expect(damageFormulaWords(undefined, label)).toBeUndefined();
	});
});
