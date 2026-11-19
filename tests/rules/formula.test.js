import { describe, expect, it } from "vitest";
import { resolveValue } from "../../module/rules/feat-rules.js";
import { readFormula } from "../../module/rules/formula.js";
import { formulaWords } from "../../module/rules/formula-words.js";

/** Reads a formula back with its brackets shown. */
const shape = (strict) => ({
	strict,
	isCall: (token, next) => next === "(" && /^[a-z]+$/.test(token ?? ""),
	call: (name, args) => `${name}<${args.join(";")}>`,
	atom: (token) => token ?? "?",
	negate: (value) => `neg ${value}`,
	binary: (operator, left, right) => `[${left}${operator}${right}]`
});
const label = (kind, data) => (kind === "ref" ? data.path : `${kind}(${Object.values(data).join(",")})`);

describe("readFormula", () => {
	it("binds products tighter than sums, left to right", () => {
		expect(readFormula(["1", "+", "2", "*", "3", "-", "4"], shape(true))).toBe("[[1+[2*3]]-4]");
	});

	it("reads calls, brackets and signs", () => {
		expect(readFormula(["min", "(", "5", ",", "-", "(", "1", ")", ")"], shape(true))).toBe("min<5;neg 1>");
	});

	it("refuses what's left over or unclosed only when strict", () => {
		expect(() => readFormula(["1", ")"], shape(true))).toThrow();
		expect(() => readFormula(["(", "1"], shape(true))).toThrow();
		expect(readFormula(["1", ")"], shape(false))).toBe("1");
		expect(readFormula(["(", "1"], shape(false))).toBe("1");
	});
});

describe("the formula's two readers", () => {
	it("work out a formula, forgiving what they can't read", () => {
		expect(resolveValue("1 + floor(7 / 2)")).toBe(4);
		expect(resolveValue("min(5, 9) - +2")).toBe(3);
		expect(resolveValue("4 / 0")).toBe(0);
		expect(resolveValue("constructor(1)")).toBe(0);
	});

	it("say a formula, and keep the text of one they can't", () => {
		expect(formulaWords("min(5, floor(@ranks.x / 5))", label).text).toBe("upTo(roundDown(ranks.x ÷ 5),5)");
		expect(formulaWords("{@gained}d4", label).text).toBe("gainedd4");
		expect(formulaWords("1 +", label)).toEqual({ text: "1 +", simple: false });
	});
});
