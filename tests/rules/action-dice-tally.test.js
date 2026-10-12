import { describe, expect, it } from "vitest";
import { tallySpentDice } from "../../module/rules/action-dice.js";

describe("tallySpentDice (p501)", () => {
	const current = { value: 4, spent: 1 };

	it("takes a typed spent count out of the pool", () => {
		expect(tallySpentDice(current, 3)).toEqual({ value: 2, spent: 3 });
	});

	it("gives dice back when the spent count is lowered", () => {
		expect(tallySpentDice(current, 0)).toEqual({ value: 5, spent: 0 });
	});

	it("spends no more than the pool holds", () => {
		expect(tallySpentDice(current, 9)).toEqual({ value: 0, spent: 5 });
		expect(tallySpentDice({ value: 0, spent: 2 }, 5), "an empty pool spends nothing").toEqual({ value: 0, spent: 2 });
	});

	it("leaves an unchanged count alone", () => {
		expect(tallySpentDice(current, 1)).toEqual(current);
	});
});
