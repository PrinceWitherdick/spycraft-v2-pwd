import { describe, expect, it } from "vitest";
import { LIQUIDATION, pickPrice, saleLoss } from "../../module/rules/gear.js";
import {
	canAffordPick,
	redistributeWealth,
	reserveItemCash,
	saleStartingPrice,
	saleWealthLoss,
	withBonus
} from "../../module/rules/wealth.js";

describe("moving Wealth between statistics (p217)", () => {
	it("gains 1 point for every 2 given up, as the book's example does", () => {
		// Lifestyle 4, Possessions 4, Spending Cash 4: 2 Possessions become 1 Spending Cash.
		const stats = { lifestyle: 4, possessions: 4, spendingCash: 4 };
		expect(redistributeWealth(stats, "possessions", "spendingCash", 1)).toEqual({ gain: 1, from: 2, to: 5, lost: 1 });
	});

	it("never takes a statistic below 1 or above 10", () => {
		expect(redistributeWealth({ lifestyle: 4, possessions: 4, spendingCash: 4 }, "lifestyle", "possessions", 3).gain).toBe(1);
		expect(redistributeWealth({ lifestyle: 9, possessions: 9, spendingCash: 4 }, "lifestyle", "possessions", 3).gain).toBe(1);
		expect(redistributeWealth({ lifestyle: 2, possessions: 4, spendingCash: 4 }, "lifestyle", "possessions", 1).gain).toBe(0);
	});

	it("moves nothing to the same statistic", () => {
		expect(redistributeWealth({ lifestyle: 5, possessions: 1, spendingCash: 1 }, "lifestyle", "lifestyle", 1).gain).toBe(0);
	});
});

describe("cashing in (p222, p25)", () => {
	it("gives (1d20 + Wisdom modifier) × $25 for a Reserve Common Item, never less than nothing", () => {
		expect(reserveItemCash(15, 2)).toBe(425);
		expect(reserveItemCash(1, -3)).toBe(0);
	});

	it("prices Reputation and Net Worth", () => {
		expect(LIQUIDATION.reputation(3)).toBe(15000);
		expect(LIQUIDATION.netWorth(55555)).toBe(5556);
	});

	it("adds Financier's 20%, rounded up", () => {
		expect(withBonus(15000, 20)).toBe(18000);
		expect(withBonus(425, 20)).toBe(510);
		expect(withBonus(5556, 20)).toBe(6668);
		expect(withBonus(5556, 0)).toBe(5556);
	});
});

describe("selling (p222–224)", () => {
	it("drops the starting price for a quick or rushed sale, rounded up", () => {
		// The book's light SUV: $25,000 sold in less than a day.
		expect(saleStartingPrice(25000, "rushed")).toBe(6250);
		expect(saleStartingPrice(25001, "quick")).toBe(18751);
		expect(saleStartingPrice(250)).toBe(250);
	});

	it("takes a share of Lifestyle for the home or vehicle", () => {
		// Lifestyle 2 drops by 1/4 of its 1 point, rounded up, to 1.
		expect(saleWealthLoss("vehicle", { lifestyle: 2, possessions: 1 })).toEqual({ stat: "lifestyle", points: 1 });
		expect(saleWealthLoss("home", { lifestyle: 8, possessions: 1 })).toEqual({ stat: "lifestyle", points: 3 });
		expect(saleWealthLoss("home", { lifestyle: 1, possessions: 1 }).points).toBe(0);
	});

	it("takes a point of Possessions for every 3rd Possession and 5th Common Item in a mission", () => {
		const lost = (kind, sold) => saleWealthLoss(kind, { lifestyle: 1, possessions: 5, sold }).points;
		expect([0, 1, 2, 3, 4, 5].map((sold) => lost("possession", sold))).toEqual([0, 0, 1, 0, 0, 1]);
		expect([0, 1, 2, 3, 4, 9].map((sold) => lost("commonItem", sold))).toEqual([0, 0, 0, 0, 1, 1]);
		expect(saleWealthLoss("possession", { lifestyle: 1, possessions: 1, sold: 2 }).points).toBe(0);
	});

	it("costs standing for mission gear sold", () => {
		expect(saleLoss(30000)).toEqual({ reputation: 1, netWorth: 50000 });
		expect(saleLoss(120000)).toEqual({ reputation: 3, netWorth: 100000 });
	});
});

describe("Reputation and Net Worth for picks (Table 4.6, p223)", () => {
	it("costs 2 Reputation or $100,000 a Caliber, paid in full by one agent", () => {
		expect(pickPrice(1)).toEqual({ reputation: 2, netWorth: 100000 });
		expect(pickPrice(5)).toEqual({ reputation: 10, netWorth: 500000 });
		// The book's Kevin: 2 Reputation buys 1 Caliber I pick.
		expect(canAffordPick(2, pickPrice(1).reputation)).toBe(true);
		expect(canAffordPick(3, pickPrice(2).reputation)).toBe(false);
	});
});
