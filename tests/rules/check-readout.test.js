import { describe, expect, it } from "vitest";
import { offStandard, readoutFormula, takeOutcome } from "../../module/rules/check-readout.js";

const MINUS = "−";

describe("readoutFormula", () => {
	it("rolls the die with a bonus", () => expect(readoutFormula({ take: 0, bonus: 10 })).toBe("1d20 + 10"));
	it("puts 10 or 20 in place of the die when taken", () => {
		expect(readoutFormula({ take: 10, bonus: 10 })).toBe("10 + 10");
		expect(readoutFormula({ take: 20, bonus: 3 })).toBe("20 + 3");
	});
	it("writes a penalty with a real minus sign", () => expect(readoutFormula({ bonus: -2 })).toBe(`1d20 ${MINUS} 2`));
	it("shows only the die without a bonus", () => {
		expect(readoutFormula({ bonus: null })).toBe("1d20");
		expect(readoutFormula({ take: 10 })).toBe("10");
	});
	it("writes a zero bonus as + 0", () => expect(readoutFormula({ bonus: 0 })).toBe("1d20 + 0"));
});

describe("offStandard", () => {
	const field = (over) => ({ type: "text", value: "", checked: false, first: null, hidden: false, ...over });

	it("counts a ticked box, not an unticked one", () => {
		expect(offStandard([field({ type: "checkbox", checked: true })])).toBe(1);
		expect(offStandard([field({ type: "checkbox" })])).toBe(0);
	});
	it("counts a number that isn't 0 or empty", () => {
		expect(offStandard([field({ type: "number", value: "2" })])).toBe(1);
		expect(offStandard([field({ type: "number", value: "-1" })])).toBe(1);
		expect(offStandard([field({ type: "number", value: "0" })])).toBe(0);
		expect(offStandard([field({ type: "number", value: "" })])).toBe(0);
	});
	it("counts a select off its first option", () => {
		expect(offStandard([field({ type: "select-one", value: "10", first: "0" })])).toBe(1);
		expect(offStandard([field({ type: "select-one", value: "0", first: "0" })])).toBe(0);
		expect(offStandard([field({ type: "select-one", value: "", first: "" })])).toBe(0);
	});
	it("leaves out hidden controls and hidden inputs", () => {
		expect(offStandard([field({ type: "checkbox", checked: true, hidden: true })])).toBe(0);
		expect(offStandard([field({ type: "hidden", value: "x" })])).toBe(0);
	});
	it("reads a control's own standard when it names one", () => {
		expect(offStandard([field({ type: "checkbox", checked: true, standard: "on" })])).toBe(0);
		expect(offStandard([field({ type: "checkbox", checked: false, standard: "on" })])).toBe(1);
		expect(offStandard([field({ type: "number", value: "1", standard: "1" })])).toBe(0);
		expect(offStandard([field({ type: "number", value: "2", standard: "1" })])).toBe(1);
		expect(offStandard([field({ type: "select-one", value: "M", first: "", standard: "M" })])).toBe(0);
	});
	it("adds them up", () => {
		expect(offStandard([
			field({ type: "checkbox", checked: true }),
			field({ type: "number", value: "3" }),
			field({ type: "select-one", value: "secret", first: "active" }),
			field({ type: "checkbox" })
		])).toBe(3);
	});
});

describe("takeOutcome", () => {
	it("meets the DC at or above it", () => {
		expect(takeOutcome({ take: 10, bonus: 5, dc: 15 })).toBe("meets");
		expect(takeOutcome({ take: 20, bonus: 5, dc: 15 })).toBe("meets");
	});
	it("falls short below it", () => expect(takeOutcome({ take: 10, bonus: 4, dc: 15 })).toBe("short"));
	it("says nothing when the die is rolled", () => expect(takeOutcome({ take: 0, bonus: 5, dc: 15 })).toBe(null));
	it("says nothing without a DC or a bonus", () => {
		expect(takeOutcome({ take: 10, bonus: 5, dc: null })).toBe(null);
		expect(takeOutcome({ take: 10, bonus: null, dc: 15 })).toBe(null);
	});
});
