import { describe, expect, it } from "vitest";
import { checkChance, offStandard, readoutFormula, takeOutcome } from "../../module/rules/check-readout.js";
import { chanceOfSuccess } from "../../module/rules/core-tables.js";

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
	it("reads a box against the standard it names, off held as standard too (Impale's declined finesse, F-117)", () => {
		expect(offStandard([field({ type: "checkbox", checked: false, standard: "on" })])).toBe(1);
		expect(offStandard([field({ type: "checkbox", checked: true, standard: "on" })])).toBe(0);
		expect(offStandard([field({ type: "checkbox", checked: false, standard: "" })])).toBe(0);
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
	// The result cap holds when a check is taken (p100).
	it("holds a taken result to the cap", () => {
		expect(takeOutcome({ take: 20, bonus: 5, dc: 20, cap: 15 })).toBe("short");
		expect(takeOutcome({ take: 10, bonus: 5, dc: 15, cap: 15 })).toBe("meets");
	});
});

// F-050: the odds hold to the result cap. A threat lifts it only on a check that already succeeds under it (p90, p98).
describe("checkChance", () => {
	it("is Table 7.1's with no cap", () => {
		for (const [dc, bonus] of [[15, 3], [21, 1], [10, 12], [30, 2]]) expect(checkChance({ dc, bonus })).toBe(chanceOfSuccess(dc, bonus));
	});
	it("is Table 7.1's when the cap is out of reach", () => expect(checkChance({ dc: 16, bonus: 10, cap: 40 })).toBe(75));
	it("is 0 when the cap is below the DC, even with a threat (book check, p98)", () => {
		// Untrained, cap 15, +10 against DC 16: every roll is held to 15, and a natural 20 fails too, so it can't threaten.
		expect(checkChance({ dc: 16, bonus: 10, cap: 15 })).toBe(0);
		expect(checkChance({ dc: 16, bonus: 10, cap: 15, threat: 18 })).toBe(0);
	});
	it("is Table 7.1's when the cap reaches the DC", () => expect(checkChance({ dc: 15, bonus: 10, cap: 15 })).toBe(chanceOfSuccess(15, 10)));
	it("is 0 when no roll reaches it, the threat range gone", () => expect(checkChance({ dc: 21, bonus: 1, cap: 15, threat: 21 })).toBe(0));
	it("is 0 when even a threat falls short", () => expect(checkChance({ dc: 25, bonus: 1, cap: 15 })).toBe(0));
	// Flawless Search and its kin: a failure but an error succeeds against a DC up to the class level + 20 (p49; F-210).
	it("counts a sure success as every roll but an error", () => {
		// Snoop 20, Search +13 against DC 40: only a natural 1 fails.
		expect(checkChance({ dc: 40, bonus: 13, error: 1, autoSucceed: 40 })).toBe(95);
		// A wider error range fails more.
		expect(checkChance({ dc: 35, bonus: 5, error: 3, autoSucceed: 40 })).toBe(85);
	});
	it("leaves the sure success out past its reach", () => expect(checkChance({ dc: 41, bonus: 13, error: 1, autoSucceed: 40 })).toBe(0));
	it("still counts a roll in the error range that beats the DC", () => expect(checkChance({ dc: 5, bonus: 13, error: 1, autoSucceed: 40 })).toBe(100));
});
