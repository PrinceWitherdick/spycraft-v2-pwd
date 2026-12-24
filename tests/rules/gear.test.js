import { describe, expect, it } from "vitest";
import {
	ENCUMBRANCE,
	LIQUIDATION,
	ammunitionCost,
	bundleXpCost,
	caliberMoved,
	caliberRecord,
	caliberRiseReserve,
	carryingCapacity,
	checkGearEffect,
	commonItemAllowance,
	defaultPickCategory,
	deliveryTime,
	mayDelayDetails,
	deriveLoadout,
	fitPossessions,
	gadgetKnowledgeDc,
	gearTagEffect,
	isPickable,
	kitGradeForCaliber,
	liftLimits,
	liquidateWealth,
	loadFor,
	missionPicks,
	pickModeCaliber,
	pickPrice,
	picksUsed,
	possessionRoom,
	requestCalibers,
	reserveLimit,
	saleLoss,
	teamPickCaliber,
	tradeDown,
	MISSION_SOURCES,
	PERSONAL_SOURCES,
	PICK_SOURCES,
	upgradedPiece,
	upgradesPerPick,
	wornProtection
} from "../../module/rules/gear.js";

describe("pick sources (p219–224)", () => {
	it("keeps Possessions and the Lifestyle vehicle, and returns the rest", () => {
		expect(PERSONAL_SOURCES).toEqual(["possession", "lifestyle"]);
		// Every source is one or the other, but for the gear Long-Term Gear keeps (p224, module/rules/long-term-gear.js).
		expect([...MISSION_SOURCES, ...PERSONAL_SOURCES, "kept"].sort()).toEqual([...PICK_SOURCES].sort());
	});

	it("gives each item type the category its pick counts against (p213)", () => {
		expect(defaultPickCategory("gear", "T")).toBe("T");
		expect(defaultPickCategory("mechanism")).toBe("G");
		expect(defaultPickCategory("weapon", "handgun")).toBe("W");
		expect(defaultPickCategory("weapon", "vehicle")).toBe("V");
		expect(defaultPickCategory("armor")).toBe("S");
		expect(defaultPickCategory("vehicle")).toBe("V");
		expect(defaultPickCategory("ammunition")).toBe("W");
		// A kit may come from any category (p217).
		expect(defaultPickCategory("kit")).toBe("");
	});

	it("buys Caliber I and up with a pick, but not upgrades, ammunition or vehicle weapons (p214, p301)", () => {
		expect(isPickable({ type: "gear", system: { caliber: 1 } })).toBe(true);
		expect(isPickable({ type: "weapon", system: { caliber: 2, category: "servicePistol" } })).toBe(true);
		expect(isPickable({ type: "gear", system: { caliber: 0 } })).toBe(false);
		expect(isPickable({ type: "weapon", system: { caliber: 3, category: "vehicle" } })).toBe(false);
		expect(isPickable({ type: "upgrade", system: { caliber: 1 } })).toBe(false);
		expect(isPickable({ type: "ammunition", system: { caliber: 1 } })).toBe(false);
	});
});
import { possessionPicks } from "../../module/rules/wealth.js";
import { standingValue } from "../../module/rules/mission.js";

describe("mission picks (p220–221)", () => {
	const classPicks = { R: 2, T: 2 };

	it("gives the class codes' picks, as in the book's 2R, 2T example", () => {
		const picks = missionPicks({ classPicks, chaMod: 0, allegiance: "faction", used: { R: 2, T: 1 } });
		expect(picks.total).toEqual({ allowed: 4, spent: 3 });
		expect(picks.over).toBe(false);
	});

	it("takes a Charisma penalty from the total", () => {
		const picks = missionPicks({ classPicks, chaMod: -1, allegiance: "faction", used: { R: 2, T: 2 } });
		expect(picks.total.allowed).toBe(3);
		expect(picks.over).toBe(true);
	});

	it("spends Charisma picks only in the allegiance's categories", () => {
		const freelance = missionPicks({ classPicks, chaMod: 2, allegiance: "freelance", used: { W: 1, E: 1 } });
		expect(freelance.charisma).toMatchObject({ bonus: 2, used: 2 });
		expect(freelance.over).toBe(false);
		const faction = missionPicks({ classPicks, chaMod: 2, allegiance: "faction", used: { W: 1 } });
		expect(faction.categories.find((category) => category.key === "W").over).toBe(1);
		expect(faction.over).toBe(true);
		expect(missionPicks({ classPicks, chaMod: 2, allegiance: "faction", used: { G: 1, V: 1 } }).over).toBe(false);
	});

	it("counts Reserve picks, a team pick given and picks traded for upgrades", () => {
		const picks = missionPicks({ classPicks, chaMod: 0, allegiance: "faction", used: { R: 1 }, reserve: { T: 1 }, teamPick: "R", trades: { T: 1 } });
		expect(picks.total.spent).toBe(4);
		expect(picks.over).toBe(false);
	});

	it("lets a team pick reach 1 Caliber higher, but no further than V", () => {
		expect(teamPickCaliber(2)).toBe(3);
		expect(teamPickCaliber(5)).toBe(5);
	});
});

describe("Common Items and the Reserve (p219–223)", () => {
	it("gives Wisdom's score at creation and a third of it each mission", () => {
		expect(commonItemAllowance(15)).toEqual({ creation: 15, mission: 5 });
		expect(commonItemAllowance(10)).toEqual({ creation: 10, mission: 4 });
		expect(commonItemAllowance(1).mission).toBe(1);
	});

	it("holds back no more than the Wisdom modifier", () => {
		expect(reserveLimit(3)).toBe(3);
		expect(reserveLimit(-1)).toBe(0);
	});

	it("adds 1 pick and 3 Items per Caliber rise, as in the I to III example", () => {
		expect(caliberRiseReserve(2)).toEqual({ picks: 2, items: 6 });
		expect(caliberRiseReserve(-1)).toEqual({ picks: 0, items: 0 });
	});
});

describe("Possessions (Table 4.2, p219)", () => {
	const slots = possessionPicks(2); // 1/II, 3/I

	it("fits lower Calibers into higher picks when the low ones run out", () => {
		expect(fitPossessions(slots, [2, 1, 1, 1]).unplaced).toBe(0);
		expect(fitPossessions(slots, [1, 1, 1, 1]).unplaced).toBe(0);
	});

	it("reports what doesn't fit", () => {
		const fitted = fitPossessions(slots, [2, 2, 3]);
		expect(fitted.unplaced).toBe(2);
		expect(fitted.slots).toEqual([{ caliber: 2, count: 1, used: 1 }, { caliber: 1, count: 3, used: 0 }]);
	});

	it("finds the highest Caliber one more Possession may have", () => {
		expect(possessionRoom(slots, [])).toBe(2);
		// The Caliber II pick is taken, but a Caliber I item in it can move down.
		expect(possessionRoom(slots, [1])).toBe(2);
		expect(possessionRoom(slots, [2])).toBe(1);
		expect(possessionRoom(slots, [2, 1, 1, 1])).toBe(0);
		expect(possessionRoom(possessionPicks(10), [])).toBe(4);
	});
});

describe("upgrades and trades (p214)", () => {
	it("gives 2 × Caliber upgrades per pick, 6 at Caliber III", () => {
		expect(upgradesPerPick(3)).toBe(6);
	});

	it("trades a pick down a Caliber with 1 or 2 upgrades", () => {
		expect(tradeDown(1)).toBeNull();
		expect(tradeDown(3)).toEqual({ caliber: 2, upgrades: 1 });
		expect(tradeDown(4)).toEqual({ caliber: 3, upgrades: 2 });
	});

	it("puts a split pick's items 2 Calibers below it and a traded-down item 1 below (p214, p228)", () => {
		expect(pickModeCaliber("split", 3)).toBe(1);
		expect(pickModeCaliber("down", 3)).toBe(2);
		expect(pickModeCaliber("", 3)).toBe(3);
	});

	it("lets two items from split picks share one pick", () => {
		expect(picksUsed([{ mode: "split" }, { mode: "split" }, { mode: "" }])).toBe(2);
		expect(picksUsed([{ mode: "split" }, { mode: "split" }, { mode: "split" }])).toBe(2);
		expect(picksUsed([{ mode: "down" }])).toBe(1);
	});
});

describe("ammunition costs (p322)", () => {
	const fmj = { upgrades: 1, commonItems: 3 };
	const ap = { upgrades: 2, commonItems: 6 };

	it("costs each extra stockpile its upgrades or Common Items", () => {
		expect(ammunitionCost({ cost: fmj, stockpiles: 1 })).toMatchObject({ upgrades: 1, commonItems: 0 });
		expect(ammunitionCost({ cost: ap, stockpiles: 2, paidWith: "commonItems" })).toMatchObject({ upgrades: 0, commonItems: 12 });
		expect(ammunitionCost({ cost: ap, stockpiles: 2 })).toMatchObject({ upgrades: 4 });
	});

	it("pays in upgrades where no Common Item price is listed", () => {
		expect(ammunitionCost({ cost: { upgrades: 1, commonItems: null }, stockpiles: 1, paidWith: "commonItems" }))
			.toMatchObject({ upgrades: 1, commonItems: 0 });
	});

	it("turns a weapon's first stockpile for 1 upgrade or 3 Common Items less, or free for a first-stockpile choice", () => {
		expect(ammunitionCost({ cost: ap, stockpiles: 0, conversions: 1 })).toMatchObject({ upgrades: 1, conversion: 1 });
		expect(ammunitionCost({ cost: { upgrades: 4, commonItems: 12 }, stockpiles: 0, conversions: 1, paidWith: "commonItems" }))
			.toMatchObject({ commonItems: 9 });
		expect(ammunitionCost({ cost: fmj, stockpiles: 0, conversions: 1, firstStockpile: true })).toMatchObject({ upgrades: 0, commonItems: 0 });
	});
});

describe("mission bundles (p431)", () => {
	it("costs 10 XP × Caliber per pick and 1 per Common Item", () => {
		expect(bundleXpCost([1, 2, 2, 2])).toBe(70);
		expect(bundleXpCost([4], 3)).toBe(43);
	});
});

describe("kits and the Gear tags (p103, p215–217)", () => {
	it("penalizes a Gear check without gear and fails a Gear Only one", () => {
		expect(gearTagEffect({ tags: ["GER"], grade: 0 })).toEqual({ gear: -4, cap: 0, fails: false });
		expect(gearTagEffect({ tags: ["GRO"], grade: 0 }).fails).toBe(true);
		expect(gearTagEffect({ tags: ["VIS"], grade: 0 })).toEqual({ gear: 0, cap: 0, fails: false });
	});

	it("adds each grade's benefit", () => {
		expect(gearTagEffect({ tags: ["GER"], grade: 1 })).toEqual({ gear: 0, cap: 0, fails: false });
		expect(gearTagEffect({ tags: ["GER"], grade: 2 })).toEqual({ gear: 1, cap: 0, fails: false });
		expect(gearTagEffect({ tags: ["GRO"], grade: 3 })).toEqual({ gear: 1, cap: 5, fails: false });
	});

	it("counts the agent's best kit for a check left to their own gear", () => {
		const row = { tags: ["GER"], gear: "Forensics Kit" };
		expect(checkGearEffect({ row, kits: { "forensics kit": 2 } })).toEqual({ gear: 1, cap: 0, fails: false, name: "Forensics Kit" });
		expect(checkGearEffect({ row, kits: {} })).toMatchObject({ gear: -4, fails: false });
		expect(checkGearEffect({ row, kits: { "Forensics Kit": 3 }, choice: "0" })).toMatchObject({ gear: -4 });
	});

	it("assumes other gear at hand, unless the player says it isn't", () => {
		const row = { tags: ["GRO"], gear: "Computer" };
		expect(checkGearEffect({ row, kits: {} })).toMatchObject({ gear: 0, fails: false });
		expect(checkGearEffect({ row, kits: {}, choice: "0" }).fails).toBe(true);
		expect(checkGearEffect({ row: null, kits: {} })).toEqual({ gear: 0, cap: 0, fails: false, name: "" });
	});

	it("counts the best of several kits that each serve", () => {
		const row = { tags: ["GER"], gear: ["Electronics Kit", "Mechanics Kit"] };
		expect(checkGearEffect({ row, kits: { "Electronics Kit": 2 } })).toEqual({ gear: 1, cap: 0, fails: false, name: "Electronics Kit or Mechanics Kit" });
		expect(checkGearEffect({ row, kits: { "Electronics Kit": 1, "Mechanics Kit": 3 } })).toMatchObject({ gear: 1, cap: 5 });
		expect(checkGearEffect({ row, kits: { "Forensics Kit": 3 } })).toMatchObject({ gear: -4 });
	});

	it("looks only for the kit on a check with both Gear tags", () => {
		const row = { tags: ["GER", "GRO"], gear: "Lockpicks", gearBonus: "Security Kit" };
		expect(checkGearEffect({ row, kits: {} })).toMatchObject({ gear: -4, fails: false, name: "Security Kit" });
		expect(checkGearEffect({ row, kits: { "Security Kit": 3 } })).toMatchObject({ gear: 1, cap: 5 });
	});

	it("waives going without gear a feat frees, while a kit used still counts (Spider Basics, p198; F-129)", () => {
		const row = { tags: ["ACP", "GER", "HDO", "VIS"], gear: "Climbing Kit" };
		expect(checkGearEffect({ row, kits: {}, freed: true })).toEqual({ gear: 0, cap: 0, fails: false, name: "Climbing Kit" });
		expect(checkGearEffect({ row, kits: { "Climbing Kit": 3 }, choice: "0", freed: true })).toMatchObject({ gear: 0, fails: false });
		expect(checkGearEffect({ row, kits: { "Climbing Kit": 2 }, freed: true })).toMatchObject({ gear: 1, cap: 0 });
		expect(checkGearEffect({ row, kits: { "Climbing Kit": 3 }, freed: true })).toMatchObject({ gear: 1, cap: 5 });
		expect(checkGearEffect({ row: { tags: ["GRO"], gear: ["First Aid Kit"] }, kits: {}, choice: "0", freed: true }).fails).toBe(false);
	});

	it("buys a kit grade up to the pick's Caliber, at most III", () => {
		expect(kitGradeForCaliber(1)).toBe(1);
		expect(kitGradeForCaliber(5)).toBe(3);
	});
});

describe("in the field (p221–223)", () => {
	it("requests Calibers I–IV, never above the mission's", () => {
		expect(requestCalibers(2)).toEqual([1, 2]);
		expect(requestCalibers(5)).toEqual([1, 2, 3, 4]);
	});

	it("halves delivery for delayed details and quarters it for electronic funds, rounding up", () => {
		expect(deliveryTime(7, "delayedDetails")).toBe(4);
		expect(deliveryTime(7, "electronicFunds")).toBe(2);
		expect(deliveryTime(7)).toBe(7);
	});

	it("lets mission gear's details be left for later only as it's chosen, in the Intel Phase (p222)", () => {
		for (const source of ["mission", "team", "bundle"]) expect(mayDelayDetails({ inPhase: true, source }), source).toBe(true);
		expect(mayDelayDetails({ inPhase: false, source: "mission" }), "after the phase").toBe(false);
		for (const source of ["possession", "lifestyle", "request", "reputation", ""]) expect(mayDelayDetails({ inPhase: true, source }), source).toBe(false);
	});

	it("prices picks in Reputation or Net Worth (Table 4.6)", () => {
		expect(pickPrice(1)).toEqual({ reputation: 2, netWorth: 100000 });
		expect(pickPrice(5)).toEqual({ reputation: 10, netWorth: 500000 });
		// At a 1/100 Net Worth scale every Net Worth value falls the same (p442; F-060); Reputation doesn't.
		expect(standingValue("netWorth", pickPrice(1), 1 / 100)).toBe(1000);
		expect(standingValue("netWorth", pickPrice(3), 1 / 1000)).toBe(300);
		expect(standingValue("reputation", pickPrice(3), 1 / 1000)).toBe(6);
	});

	it("liquidates Wealth, Reputation and Net Worth", () => {
		expect(LIQUIDATION.wealthPoint(3)).toBe(30000);
		expect(LIQUIDATION.reputation(2)).toBe(10000);
		expect(LIQUIDATION.netWorth(55001)).toBe(5501);
	});

	it("liquidates Wealth points one at a time, at the score each stands at (p222)", () => {
		// 3 then 2: $30,000 + $20,000.
		expect(liquidateWealth(3, 2)).toEqual({ points: 2, cash: 50000, score: 1, bought: 2, granted: 0, before: 3, after: 1 });
		// No statistic goes below 1 (p224).
		expect(liquidateWealth(3, 5)).toEqual({ points: 2, cash: 50000, score: 1, bought: 2, granted: 0, before: 3, after: 1 });
		expect(liquidateWealth(1, 1)).toEqual({ points: 0, cash: 0, score: 1, bought: 0, granted: 0, before: 1, after: 1 });
		expect(liquidateWealth(4, 0)).toEqual({ points: 0, cash: 0, score: 4, bought: 0, granted: 0, before: 4, after: 4 });
		expect(liquidateWealth(4, -2)).toEqual({ points: 0, cash: 0, score: 4, bought: 0, granted: 0, before: 4, after: 4 });
	});

	// F-059 (book check, p222 and p224): a point pays at the statistic's current score and lowers that score by 1. The
	// book sells points from the statistic without setting apart an origin's or a feat's, so those go too, after the
	// bought ones, down to 1.
	it("liquidates at the current score, granted points included (p222)", () => {
		// Lifestyle 4 bought, +1 granted: 5 in all, so the first point pays $50,000 and leaves 4.
		expect(liquidateWealth(4, 1, 1)).toEqual({ points: 1, cash: 50000, score: 3, bought: 1, granted: 0, before: 5, after: 4 });
		// Bought 1 and +2 granted: 3, then 2, then 1; the granted points go once the bought ones are spent.
		expect(liquidateWealth(1, 1, 2)).toEqual({ points: 1, cash: 30000, score: 1, bought: 0, granted: 1, before: 3, after: 2 });
		expect(liquidateWealth(2, 9, 2)).toEqual({ points: 3, cash: 40000 + 30000 + 20000, score: 1, bought: 1, granted: 2, before: 4, after: 1 });
		// Raised to 10 at most (p199): bought 10 and 2 granted stands at 10. A point sold leaves 9, so the two bought
		// points past the cap go with it.
		expect(liquidateWealth(10, 1, 2)).toEqual({ points: 1, cash: 100000, score: 7, bought: 3, granted: 0, before: 10, after: 9 });
		expect(liquidateWealth(10, 2, 1)).toEqual({ points: 2, cash: 100000 + 90000, score: 7, bought: 3, granted: 0, before: 10, after: 8 });
	});

	it("charges standing for selling mission gear (p224)", () => {
		expect(saleLoss(25000)).toEqual({ reputation: 1, netWorth: 50000 });
		expect(saleLoss(120000)).toEqual({ reputation: 3, netWorth: 100000 });
	});
});

describe("carrying (Tables 4.3–4.4, p220)", () => {
	it("reads Table 4.3, and multiplies by 4 per 10 points above 29", () => {
		expect(carryingCapacity(10)).toEqual({ light: 33, medium: 66, heavy: 100, extreme: 200 });
		// The book's example: Strength 36 carries 4 × Strength 26.
		expect(carryingCapacity(36)).toEqual({ light: 1224, medium: 2452, heavy: 3680, extreme: 7360 });
		expect(carryingCapacity(0).extreme).toBe(0);
	});

	it("lifts the heavy load overhead, twice it off the ground and pushes five times it (p219)", () => {
		expect(liftLimits(carryingCapacity(10).heavy)).toEqual({
			overHead: 100, offGround: 200, pushDrag: 500, pushDragGood: 1000, pushDragPoor: 250, rubble: 500, rubbleShovel: 1000
		});
	});

	it("finds the load", () => {
		expect(loadFor(10, 33)).toBe("light");
		expect(loadFor(10, 34)).toBe("medium");
		expect(loadFor(10, 201)).toBe("overloaded");
	});

	it("scales the table by Size, since it's for a Medium character (Table 5.13, p351)", () => {
		// Small is 3/4 and Tiny 1/2 by the Size table, rounded up; the gear text's Small ×1/2 (p219) is not followed.
		expect(carryingCapacity(10, "S")).toEqual({ light: 25, medium: 50, heavy: 75, extreme: 150 });
		expect(carryingCapacity(10, "T")).toEqual({ light: 17, medium: 33, heavy: 50, extreme: 100 });
		expect(carryingCapacity(10, "D")).toEqual({ light: 9, medium: 17, heavy: 25, extreme: 50 });
		expect(carryingCapacity(10, "L")).toEqual({ light: 66, medium: 132, heavy: 200, extreme: 400 });
		expect(carryingCapacity(10, "F").heavy).toBe(13);
		expect(carryingCapacity(36, "H").light).toBe(4896);
		expect(loadFor(10, 34, "S")).toBe("medium");
		expect(loadFor(10, 34, "T")).toBe("heavy");
		expect(loadFor(10, 34, "L")).toBe("light");
	});

	it("carries 50% more at each load on 4 or more legs, rounded up (p349)", () => {
		expect(carryingCapacity(10, "M", { legs: 4 })).toEqual({ light: 50, medium: 99, heavy: 150, extreme: 300 });
		// After Size: a Small dog's 25 lb. light load becomes 37.5, rounded up.
		expect(carryingCapacity(10, "S", { legs: 4 }).light).toBe(38);
		expect(carryingCapacity(10, "L", { legs: 6 }).heavy).toBe(300);
		expect(carryingCapacity(10, "M", { legs: 2 })).toEqual(carryingCapacity(10));
		expect(carryingCapacity(10, "M", { legs: 0 })).toEqual(carryingCapacity(10));
		expect(loadFor(10, 40, "M", { legs: 4 })).toBe("light");
	});

	it("stops an overloaded character moving", () => {
		expect(ENCUMBRANCE.overloaded.speed).toBeNull();
		expect(ENCUMBRANCE.extreme.condition).toBe("vulnerable");
	});
});

describe("worn armor (p220, p227, p286)", () => {
	// As ArmorModel reads them from the printed "4/2", "EX4", "–2" and so on.
	const vest = { type: "P", dr: { melee: 4, ranged: 2 }, resistances: [{ type: "EX", value: 4 }], defense: -2, acp: -1 };
	const helmet = { type: "", dr: { melee: 1, ranged: 1 }, helmet: true };
	const shield = { type: "", dr: { melee: 3, ranged: 3 }, defense: 3, acp: -5, speed: -10 };

	it("stacks DR and resistances, counting a helmet only over armor", () => {
		expect(wornProtection([vest, helmet]).dr).toEqual({ melee: 5, ranged: 3 });
		expect(wornProtection([helmet]).dr).toEqual({ melee: 0, ranged: 0 });
		const sealed = { ...vest, resistances: [{ type: "EX", value: 4 }, { type: "CN", value: "all" }] };
		expect(wornProtection([vest, sealed]).resistances).toEqual({ EX: 8, CN: "all" });
	});

	it("keeps DR made only for the eyes or head out of the total, for a Called Shot (M137, p235, p287)", () => {
		const glasses = { type: "", dr: { melee: 2, ranged: 2 }, resistances: [{ type: "FL", value: 4 }], drOnly: "calledShot" };
		const worn = wornProtection([vest, glasses]);
		expect(worn.dr).toEqual({ melee: 4, ranged: 2 });
		expect(worn.calledShotDr).toEqual({ melee: 2, ranged: 2 });
		// The fire resistance stays always on.
		expect(worn.resistances.FL).toBe(4);
		expect(wornProtection([vest]).calledShotDr).toEqual({ melee: 0, ranged: 0 });
	});

	it("keeps only the worst Defense and armor check penalties, with encumbrance", () => {
		expect(wornProtection([vest], "light")).toMatchObject({ defense: -2, acp: -1 });
		expect(wornProtection([vest], "heavy")).toMatchObject({ defense: -3, acp: -4 });
	});

	it("adds a shield's Defense bonus and every Speed penalty", () => {
		expect(wornProtection([vest, shield], "medium")).toMatchObject({ defense: 1, acp: -5, speed: -15 });
		expect(wornProtection([vest], "overloaded").speed).toBeNull();
	});

	it("puts a helmet's armor check penalty on Vision checks instead (p235)", () => {
		expect(wornProtection([vest, { ...helmet, acp: -4 }])).toMatchObject({ acp: -1, vision: -4 });
		expect(wornProtection([{ ...helmet, acp: -4 }])).toMatchObject({ acp: 0, vision: -4 });
	});

	it("fits installed upgrades to a piece, never turning a penalty into a bonus (p287–288)", () => {
		const plates = { type: "", dr: { melee: 1, ranged: 1 }, defense: -1 };
		const tailoring = { type: "", defense: 1, acp: 1 };
		expect(upgradedPiece(vest, [plates])).toMatchObject({ dr: { melee: 5, ranged: 3 }, defense: -3, acp: -1 });
		expect(upgradedPiece(vest, [tailoring, tailoring])).toMatchObject({ defense: 0, acp: 0 });
		expect(upgradedPiece(shield, [tailoring]).defense).toBe(4);
	});
});

describe("gadgets (Table 4.66, p280)", () => {
	it("lowers the Knowledge DC by 2 per Mechanism after the first", () => {
		expect(gadgetKnowledgeDc("T", 1)).toBe(36);
		expect(gadgetKnowledgeDc("T", 2)).toBe(34);
		expect(gadgetKnowledgeDc("?", 1)).toBeNull();
	});
});

describe("deriveLoadout", () => {
	const stored = {
		reserve: { picks: { T: 1 }, items: 1, bonusPicks: 0, bonusItems: 0 },
		teamPick: "",
		upgradeTrades: {},
		commonItems: 10,
		missionItems: 5
	};
	const item = (overrides) => ({ id: overrides.name ?? "x", type: "gear", caliber: 1, category: "", source: "", weight: 0, quantity: 1, carried: true, ...overrides });
	const base = {
		stored,
		classPicks: { R: 1, T: 2, W: 1 },
		strength: 10,
		wisdom: 14,
		wisMod: 2,
		chaMod: 0,
		allegiance: "faction",
		missionCaliber: 2,
		possessions: 2
	};

	it("counts mission items against the picks and checks their Caliber", () => {
		const loadout = deriveLoadout({
			...base,
			inventory: [
				item({ name: "pistol", type: "weapon", category: "W", source: "mission", caliber: 3, upgrades: 1, weight: 2 }),
				item({ name: "bug", category: "T", source: "mission", weight: 0.1, quantity: 4 }),
				item({ name: "kit", type: "kit", kit: "Forensics Kit", grade: 2, source: "mission" })
			]
		});
		expect(loadout.picks.total).toEqual({ allowed: 4, spent: 3 });
		expect(loadout.tooHigh).toEqual(["pistol"]);
		expect(loadout.kits).toEqual({ "Forensics Kit": 2 });
		expect(loadout.carrying.weight).toBe(2.4);
		expect(loadout.warnings.map((warning) => warning.key)).toEqual([
			"spycraft.warnings.pickCategory", "spycraft.warnings.caliberOver"
		]);
	});

	it("lets gear picked before the Caliber fell keep the peak, but holds gear picked since to the Caliber now (p223)", () => {
		const fell = { ...base, missionCaliber: 2, peakCaliber: 3, caliberFellAt: 1000 };
		const inventory = [
			item({ name: "before", type: "weapon", category: "W", source: "mission", caliber: 3, pickedAt: 500 }),
			item({ name: "after", category: "T", source: "request", caliber: 3, pickedAt: 2000 })
		];
		const loadout = deriveLoadout({ ...fell, inventory });
		expect(loadout.tooHigh).toEqual(["after"]);
		expect(loadout.warnings.find((warning) => warning.key === "spycraft.warnings.caliberOver").data).toEqual({ count: 1, caliber: 2 });
		expect(loadout.teamCaliber).toBe(3);
		// With no fall recorded, the peak holds for everything, as before.
		expect(deriveLoadout({ ...fell, caliberFellAt: 0, inventory }).tooHigh).toEqual([]);
	});

	it("records when the Caliber fell, and keeps it through a rise (p223)", () => {
		const fresh = caliberRecord(null, "2");
		expect(fresh).toEqual({ mission: "2", peak: 0, roseScene: "", fellAt: 0 });
		const fallen = caliberMoved(fresh, 3, 2, "4", 1000);
		expect(fallen).toMatchObject({ peak: 3, fellAt: 1000, roseScene: "" });
		expect(caliberMoved(fallen, 2, 3, "5", 2000)).toMatchObject({ peak: 3, fellAt: 1000, roseScene: "5" });
		expect(caliberRecord({ mission: "2", peak: 3, roseScene: "", fellAt: 1000 }, "2").fellAt).toBe(1000);
		expect(caliberRecord({ mission: "1", peak: 3, fellAt: 1000 }, "2").fellAt).toBe(0);
	});

	it("keeps a Faction agent's mission gear within the organization's Tools (p221, p396)", () => {
		const loadout = deriveLoadout({
			...base,
			missionCaliber: 4,
			toolLimits: { E: 2, G: 2, R: 4, S: 2, T: 3, V: 2, W: 2 },
			inventory: [
				item({ name: "rifle", type: "weapon", category: "W", source: "mission", caliber: 3 }),
				item({ name: "bug", category: "T", source: "mission", caliber: 3 }),
				item({ name: "car", type: "vehicle", category: "V", source: "possession", caliber: 3 })
			]
		});
		expect(loadout.tooHigh).toEqual(["rifle"]);
		expect(loadout.warnings.map((warning) => warning.key)).toContain("spycraft.warnings.toolsOver");
		// Without an organization nothing but the mission's Caliber limits it.
		expect(deriveLoadout({ ...base, missionCaliber: 4, inventory: [item({ name: "rifle", category: "W", source: "mission", caliber: 3 })] }).tooHigh)
			.toEqual([]);
	});

	it("holds bundle gear to neither the mission's Caliber nor the Tools, since the GC may add any pick (p431)", () => {
		const loadout = deriveLoadout({
			...base,
			missionCaliber: 2,
			toolLimits: { E: 1, G: 1, R: 1, S: 1, T: 1, V: 1, W: 1 },
			inventory: [item({ name: "rifle", type: "weapon", category: "W", source: "bundle", caliber: 4 })]
		});
		expect(loadout.tooHigh).toEqual([]);
		expect(loadout.warnings.map((warning) => warning.key)).not.toContain("spycraft.warnings.caliberOver");
		expect(loadout.warnings.map((warning) => warning.key)).not.toContain("spycraft.warnings.toolsOver");
	});

	it("checks the Reserve, Common Items, Possessions and upgrades", () => {
		const loadout = deriveLoadout({
			...base,
			stored: { ...stored, reserve: { picks: { T: 2 }, items: 1, bonusPicks: 0, bonusItems: 0 }, commonItems: 15, missionItems: 6 },
			inventory: [
				item({ name: "car", type: "vehicle", category: "V", source: "possession", caliber: 2 }),
				item({ name: "boat", type: "vehicle", category: "V", source: "possession", caliber: 2 }),
				item({ name: "sight", type: "upgrade", category: "W", cost: 2 })
			]
		});
		expect(loadout.reserve).toEqual({ limit: 2, held: 3, extraItems: 0, extraHeld: 0 });
		expect(loadout.commonItems).toEqual({ allowed: { creation: 14, mission: 5 }, taken: { creation: 15, mission: 6 }, ammunition: 0 });
		expect(loadout.upgrades.W).toEqual({ allowed: 0, used: 2, traded: 0, bonus: 0, over: true });
		expect(loadout.warnings.map((warning) => warning.key)).toEqual([
			"spycraft.warnings.possessionsOver", "spycraft.warnings.commonItemsOver", "spycraft.warnings.missionItemsOver",
			"spycraft.warnings.reserveOver", "spycraft.warnings.upgradesOver"
		]);
	});

	it("limits the personal vehicles to what Lifestyle gives (Table 4.1, p218)", () => {
		const car = (name, caliber) => item({ name, type: "vehicle", category: "V", source: "lifestyle", caliber });
		expect(deriveLoadout({ ...base, inventory: [car("car", 1)] }).vehicles).toBeNull();
		const one = deriveLoadout({ ...base, lifestyle: 3, inventory: [car("car", 1)] });
		expect(one.vehicles).toEqual({ allowed: 1, caliber: 1, calibers: [1], held: 1, over: 0, room: 0 });
		expect(one.warnings).toEqual([]);
		const tooGood = deriveLoadout({ ...base, lifestyle: 3, inventory: [car("jet", 2)] });
		expect(tooGood.warnings).toEqual([{ key: "spycraft.warnings.lifestyleVehicleOver", data: { count: 1, allowed: 1, caliber: 1 } }]);
		// Lifestyle 5 may take any two options from lower Lifestyles instead.
		expect(deriveLoadout({ ...base, lifestyle: 5, inventory: [car("car", 2), car("boat", 1)] }).vehicles.over).toBe(0);
		expect(deriveLoadout({ ...base, lifestyle: 5, inventory: [car("car", 2), car("boat", 1), car("bike", 1)] }).vehicles.over).toBe(1);
		// The options chosen can't be identical (Table 4.1 *): one Caliber II vehicle and one Caliber I, not two of II (M120).
		expect(deriveLoadout({ ...base, lifestyle: 5, inventory: [car("car", 2), car("boat", 2)] }).vehicles.over).toBe(1);
		expect(deriveLoadout({ ...base, lifestyle: 10, inventory: [car("jet", 4), car("yacht", 3), car("car", 2)] }).vehicles.over).toBe(0);
		expect(deriveLoadout({ ...base, lifestyle: 10, inventory: [car("jet", 4), car("yacht", 4), car("car", 2)] }).vehicles.over).toBe(1);
		// The room left is the best place still open, which what picks a vehicle offers (the builder's gear step): with
		// the Caliber II place taken at Lifestyle 5, only a Caliber I vehicle still fits.
		const room = (lifestyle, ...calibers) => deriveLoadout({ ...base, lifestyle, inventory: calibers.map((caliber, index) => car(`car ${index}`, caliber)) }).vehicles.room;
		expect([room(5), room(5, 2), room(5, 1), room(5, 2, 1), room(5, 2, 2)]).toEqual([2, 1, 2, 0, 0]);
		expect([room(10), room(10, 4), room(10, 4, 3), room(10, 2, 2), room(10, 4, 3, 2)]).toEqual([4, 3, 2, 4, 0]);
		expect([room(4), room(4, 1)]).toEqual([2, 0]);
		// Only a vehicle can be one.
		expect(deriveLoadout({ ...base, lifestyle: 5, inventory: [item({ name: "watch", source: "lifestyle" })] }).vehicles.over).toBe(1);
	});

	it("buys vehicle weapons with Vehicle upgrades, not picks (p301)", () => {
		const loadout = deriveLoadout({
			...base,
			inventory: [
				item({ name: "jeep", type: "vehicle", category: "V", source: "mission", upgrades: 2 }),
				item({ name: "cannon", type: "weapon", category: "V", source: "mission", caliber: 0, cost: 2, vehicleWeapon: true, installedIn: "jeep" })
			]
		});
		expect(loadout.picks.categories.find((category) => category.key === "V").spent).toBe(1);
		expect(loadout.upgrades.V).toMatchObject({ allowed: 2, used: 2, over: false });
		expect(loadout.itemUpgrades.jeep).toEqual({ allowed: 2, used: 2, over: false });
	});

	it("gives a miniature gear pick its gadget's Upgraded upgrades, and no other item (p281; M122)", () => {
		const loadout = deriveLoadout({
			...base,
			inventory: [
				item({ name: "pistol", type: "weapon", category: "W", source: "mission", gadgetUpgrades: 3 }),
				item({ name: "rifle", type: "weapon", category: "W", source: "mission" }),
				item({ name: "laser", type: "upgrade", category: "W", cost: 2, installedIn: "pistol" })
			]
		});
		expect(loadout.itemUpgrades.pistol).toEqual({ allowed: 3, used: 2, over: false });
		expect(loadout.itemUpgrades.rifle).toBeUndefined();
		expect(loadout.upgrades.W).toMatchObject({ allowed: 3, used: 2, over: false });
	});

	it("keeps upgrades to the item they came with (p214)", () => {
		const inventory = [
			item({ name: "ruger", type: "weapon", category: "W", source: "mission" }),
			item({ name: "walther", type: "weapon", category: "W", source: "mission", upgrades: 1 }),
			item({ name: "suppressor", type: "upgrade", category: "W", cost: 1, installedIn: "ruger" })
		];
		const loadout = deriveLoadout({ ...base, inventory });
		// The Walther's upgrade can't go on the Ruger, though the category has as many as it uses.
		expect(loadout.upgrades.W).toMatchObject({ allowed: 1, used: 1, over: true });
		expect(loadout.itemUpgrades).toEqual({ ruger: { allowed: 0, used: 1, over: true }, walther: { allowed: 1, used: 0, over: false } });
		expect(loadout.warnings).toContainEqual({ key: "spycraft.warnings.upgradesOver", data: { categories: "W" } });
		// Upgrades from a traded pick go on any Weapon.
		const traded = deriveLoadout({ ...base, stored: { ...stored, upgradeTrades: { W: 1 } }, inventory });
		expect(traded.upgrades.W).toMatchObject({ allowed: 5, traded: 4, over: false });
		expect(traded.itemUpgrades.ruger.over).toBe(false);
	});

	it("counts ammunition against its weapon's upgrades, or this mission's Common Items (p322)", () => {
		const pistol = item({ name: "pistol", type: "weapon", category: "W", source: "mission", upgrades: 1, stockpileAmmo: "hollow" });
		const ap = { name: "ap", type: "ammunition", category: "W", caliber: 0, weapon: "pistol", stockpiles: 1, ammoCost: { upgrades: 2, commonItems: 6 } };
		const hollow = { name: "hollow", type: "ammunition", category: "W", caliber: 0, stockpiles: 0, ammoCost: { upgrades: 1, commonItems: 3 } };
		const upgrades = deriveLoadout({ ...base, inventory: [pistol, item(ap), item(hollow)] });
		// 2 for the extra stockpile and 0 to turn the first stockpile into hollow points (1 − 1).
		expect(upgrades.itemUpgrades.pistol).toEqual({ allowed: 1, used: 2, over: true });
		const items = deriveLoadout({ ...base, inventory: [pistol, item({ ...ap, paidWith: "commonItems" }), item(hollow)] });
		expect(items.itemUpgrades.pistol).toEqual({ allowed: 1, used: 0, over: false });
		expect(items.commonItems).toMatchObject({ taken: { mission: 5 + 6 }, ammunition: 6 });
		expect(items.warnings.map((warning) => warning.key)).toContain("spycraft.warnings.missionItemsOver");
	});

	it("counts split picks in pairs and traded-down picks with their upgrades (p214, p228)", () => {
		const loadout = deriveLoadout({
			...base,
			missionCaliber: 3,
			classPicks: { ...base.classPicks, E: 1 },
			inventory: [
				item({ name: "bug", category: "E", source: "mission", caliber: 1, mode: "split" }),
				item({ name: "scanner", category: "E", source: "mission", caliber: 1, mode: "split" }),
				item({ name: "pistol", type: "weapon", category: "W", source: "mission", caliber: 2, mode: "down" }),
				item({ name: "sight", type: "upgrade", category: "W", cost: 1, installedIn: "pistol" })
			]
		});
		expect(loadout.picks.categories.find((category) => category.key === "E").spent).toBe(1);
		expect(loadout.tooHigh).toEqual([]);
		expect(loadout.itemUpgrades.pistol).toEqual({ allowed: 1, used: 1, over: false });
		expect(loadout.warnings).toEqual([]);
	});

	it("holds split and traded-down items below the mission's Caliber, in the categories that offer them", () => {
		const loadout = deriveLoadout({
			...base,
			missionCaliber: 3,
			inventory: [
				item({ name: "radio", category: "E", source: "mission", caliber: 2, mode: "split" }),
				item({ name: "rifle", type: "weapon", category: "W", source: "mission", caliber: 3, mode: "down" }),
				item({ name: "knife", type: "weapon", category: "W", source: "mission", caliber: 1, mode: "split" }),
				item({ name: "bug", category: "E", source: "mission", caliber: 1, mode: "down" })
			]
		});
		expect(loadout.tooHigh).toEqual(["radio", "rifle"]);
		expect(loadout.warnings).toContainEqual({ key: "spycraft.warnings.pickModeCategory", data: { count: 2 } });
	});

	it("counts Mechanisms against their housing's Size (Table 4.66)", () => {
		const loadout = deriveLoadout({
			...base,
			inventory: [
				item({ name: "watch", size: "D" }),
				...["a", "b", "c"].map((name) => item({ name, type: "mechanism", category: "G", housing: "watch" })),
				item({ name: "d", type: "mechanism", category: "G", housing: "a lighter" })
			]
		});
		expect(loadout.housings).toEqual({
			watch: { count: 3, size: "D", commonItem: false, max: 2 },
			"a lighter": { count: 1, size: "", commonItem: true, max: null }
		});
		expect(loadout.warnings.map((warning) => warning.key)).toEqual(["spycraft.warnings.housingsOver", "spycraft.warnings.housingsUnsized"]);
	});

	it("takes a housing's Size from its Mechanisms when it has none on record", () => {
		const loadout = deriveLoadout({
			...base,
			inventory: [
				item({ name: "vest", type: "armor" }),
				item({ name: "a", type: "mechanism", category: "G", housing: "vest", housingSize: "M" }),
				item({ name: "b", type: "mechanism", category: "G", housing: "a lighter", housingSize: "T" }),
				item({ name: "c", type: "mechanism", category: "G", housing: "a lighter" })
			]
		});
		expect(loadout.housings.vest).toMatchObject({ count: 1, max: 3 });
		expect(loadout.housings["a lighter"]).toMatchObject({ count: 2, max: 2 });
		expect(loadout.warnings).toEqual([]);
	});

	it("carries by the agent's Size (Table 5.13, p351)", () => {
		const inventory = [item({ name: "pack", weight: 40 })];
		expect(deriveLoadout({ ...base, inventory }).carrying.load).toBe("medium");
		expect(deriveLoadout({ ...base, size: "T", inventory }).carrying).toMatchObject({ load: "heavy", capacity: { heavy: 50 } });
	});

	it("wears armor and carries weight, leaving vehicles and fixed kits out", () => {
		const loadout = deriveLoadout({
			...base,
			inventory: [
				item({ name: "vest", type: "armor", worn: true, slot: "armor", armorType: "P", dr: { melee: 4, ranged: 2 }, defense: -2, acp: -1, weight: 40 }),
				item({ name: "lab", type: "kit", kit: "Chemistry Kit", grade: 3, portable: false, weight: 0 }),
				item({ name: "van", type: "vehicle", weight: 5000 })
			]
		});
		expect(loadout.carrying).toMatchObject({ weight: 40, load: "medium" });
		expect(loadout.protection).toMatchObject({ dr: { melee: 4, ranged: 2 }, defense: -2, acp: -2 });
		expect(loadout.warnings.map((warning) => warning.key)).toEqual(["spycraft.warnings.encumbered"]);
	});

	it("wears Table 4.14's protective gear and fits its upgrades to what they're installed in", () => {
		const loadout = deriveLoadout({
			...base,
			inventory: [
				item({ name: "vest", type: "armor", worn: true, slot: "armor", armorType: "P", dr: { melee: 4, ranged: 2 }, defense: -2, acp: -1 }),
				item({ name: "plates", type: "upgrade", installedIn: "vest", dr: { melee: 1, ranged: 1 }, defense: -1 }),
				item({ name: "helmet", type: "upgrade", worn: true, slot: "helmet", dr: { melee: 1, ranged: 1 }, acp: -2 }),
				item({ name: "shield", type: "upgrade", worn: false, slot: "shield", dr: { melee: 4, ranged: 3 }, defense: 2 })
			]
		});
		expect(loadout.protection).toMatchObject({ dr: { melee: 6, ranged: 4 }, defense: -3, acp: -1, vision: -2 });
		// A helmet from the upgrades counts for a Called Shot as much as one from the armor table (p357).
		expect(loadout.protection).toMatchObject({ armorType: "P", helmet: true });
	});

	it("reports no armor or helmet when none is worn", () => {
		expect(deriveLoadout({ ...base, inventory: [] }).protection).toMatchObject({ armorType: "", helmet: false });
	});

	it("weighs nothing for a stack used up", () => {
		const loadout = deriveLoadout({ ...base, inventory: [item({ name: "grenades", weight: 5, quantity: 0 })] });
		expect(loadout.carrying.weight).toBe(0);
	});
});

describe("gear restrictions and burned agents (p439, p442)", () => {
	const stored = { reserve: { picks: {}, items: 0, bonusPicks: 0, bonusItems: 0 }, teamPick: "", upgradeTrades: {}, commonItems: 0, missionItems: 0 };
	const item = (overrides) => ({ id: overrides.name ?? "x", type: "gear", caliber: 1, category: "", source: "", weight: 0, quantity: 1, carried: true, ...overrides });
	const base = { stored, classPicks: { R: 1, T: 2, W: 1 }, strength: 10, wisdom: 10, wisMod: 0, chaMod: 0, allegiance: "faction", missionCaliber: 2, possessions: 2 };

	it("takes the player's choice of picks off the total", () => {
		const picks = missionPicks({ classPicks: { R: 2, T: 2 }, chaMod: 0, allegiance: "faction", used: { R: 2, T: 1 }, restricted: { picks: 1 } });
		expect(picks.total.allowed).toBe(3);
		expect(picks.over).toBe(false);
		expect(picks.restricted.picks).toBe(1);
		expect(missionPicks({ classPicks: { R: 2, T: 2 }, chaMod: 0, allegiance: "faction", used: { R: 2, T: 2 }, restricted: { picks: 1 } }).over).toBe(true);
	});

	it("takes the GC's choice from the category named, or the total when it has none", () => {
		const picks = missionPicks({ classPicks: { R: 2, T: 2 }, chaMod: 0, allegiance: "faction", used: { R: 2, T: 1 }, restricted: { categories: { R: 1 } } });
		expect(picks.categories.find((category) => category.key === "R")).toMatchObject({ class: 1, over: 1 });
		expect(picks.over).toBe(true);
		const elsewhere = missionPicks({ classPicks: { R: 2, T: 2 }, chaMod: 0, allegiance: "faction", used: { R: 2, T: 1 }, restricted: { categories: { W: 1 } } });
		expect(elsewhere.total.allowed).toBe(3);
		expect(elsewhere.over).toBe(false);
		expect(elsewhere.restricted.taken).toBe(1);
	});

	it("warns of picks restricted and of weapons outside the GC's list", () => {
		const loadout = deriveLoadout({
			...base,
			restrictions: { picks: 1, categories: {}, weapons: ["service pistol"], gadgets: null },
			inventory: [
				item({ name: "Service Pistol", id: "a", type: "weapon", category: "W", source: "mission" }),
				item({ name: "Hunting Rifle", id: "b", type: "weapon", category: "W", source: "mission" }),
				item({ name: "Knife", id: "c", type: "weapon", category: "W", source: "possession" }),
				item({ name: "Shotgun", id: "d", type: "weapon", category: "W", source: "team" })
			]
		});
		expect(loadout.restricted).toEqual(["b", "d"]);
		expect(loadout.picks.total.allowed).toBe(3);
		expect(loadout.warnings.map((warning) => warning.key)).toEqual(expect.arrayContaining([
			"spycraft.warnings.picksRestricted", "spycraft.warnings.restrictedOptions", "spycraft.warnings.picksOver"
		]));
	});

	it("leaves a burned agent no mission picks (p442)", () => {
		const loadout = deriveLoadout({ ...base, burned: true, inventory: [item({ name: "bug", category: "T", source: "mission" })] });
		expect(loadout.picks.total.allowed).toBe(0);
		expect(loadout.picks.over).toBe(true);
		expect(loadout.warnings.find((warning) => warning.key === "spycraft.warnings.burned")?.data).toEqual({ count: 1 });
	});

	it("counts no worthless kit, and names the best kit's item (p405)", () => {
		const loadout = deriveLoadout({
			...base,
			inventory: [
				item({ name: "good", id: "good", type: "kit", kit: "Forensics Kit", grade: 1 }),
				item({ name: "junk", id: "junk", type: "kit", kit: "Forensics Kit", grade: 3, shoddy: 4 })
			]
		});
		expect(loadout.kits).toEqual({ "Forensics Kit": 1 });
		expect(loadout.kitItems).toEqual({ "Forensics Kit": "good" });
	});

	it("counts First Aid Kit III's field surgical tools as a Surgery Kit I (p216; M145)", () => {
		const aid = item({ name: "aid", id: "aid", type: "kit", kit: "First Aid Kit", grade: 3, alsoKit: { kit: "Surgery Kit", grade: 1 } });
		const loadout = deriveLoadout({ ...base, inventory: [aid] });
		expect(loadout.kits).toEqual({ "First Aid Kit": 3, "Surgery Kit": 1 });
		expect(loadout.kitItems).toEqual({ "First Aid Kit": "aid", "Surgery Kit": "aid" });
		expect(checkGearEffect({ row: { tags: ["GER"], gear: "Surgery Kit" }, kits: loadout.kits })).toMatchObject({ gear: 0, fails: false });
		// A real Surgery Kit II beats it.
		const both = deriveLoadout({ ...base, inventory: [aid, item({ name: "surgery", id: "surgery", type: "kit", kit: "Surgery Kit", grade: 2 })] });
		expect(both.kits["Surgery Kit"]).toBe(2);
		expect(both.kitItems["Surgery Kit"]).toBe("surgery");
	});

	it("charges a dart gun's upgrade for a Caliber II poison (p257, p265; M145)", () => {
		const gun = (poisonUpgrades) => item({ name: "dart", id: "dart", type: "weapon", category: "W", source: "mission", upgrades: 1, poisonUpgrades });
		expect(deriveLoadout({ ...base, inventory: [gun(0)] }).upgrades.W.used).toBe(0);
		expect(deriveLoadout({ ...base, inventory: [gun(1)] }).upgrades.W.used).toBe(1);
	});
});
