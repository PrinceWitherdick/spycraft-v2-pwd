import { describe, expect, it } from "vitest";
import {
	ENCUMBRANCE,
	LIQUIDATION,
	bundleXpCost,
	caliberRiseReserve,
	carryingCapacity,
	checkGearEffect,
	commonItemAllowance,
	deliveryTime,
	deriveLoadout,
	fitPossessions,
	gadgetKnowledgeDc,
	gearTagEffect,
	kitGradeForCaliber,
	liftLimits,
	loadFor,
	missionPicks,
	pickPrice,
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
		expect([...MISSION_SOURCES, ...PERSONAL_SOURCES].sort()).toEqual([...PICK_SOURCES].sort());
	});
});
import { possessionPicks } from "../../module/rules/wealth.js";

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

	it("prices picks in Reputation or Net Worth (Table 4.6)", () => {
		expect(pickPrice(1)).toEqual({ reputation: 2, netWorth: 100000 });
		expect(pickPrice(5)).toEqual({ reputation: 10, netWorth: 500000 });
	});

	it("liquidates Wealth, Reputation and Net Worth", () => {
		expect(LIQUIDATION.wealthPoint(3)).toBe(30000);
		expect(LIQUIDATION.reputation(2)).toBe(10000);
		expect(LIQUIDATION.netWorth(55001)).toBe(5501);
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
		expect(liftLimits(carryingCapacity(10).heavy)).toEqual({ overHead: 100, offGround: 200, pushDrag: 500 });
	});

	it("finds the load", () => {
		expect(loadFor(10, 33)).toBe("light");
		expect(loadFor(10, 34)).toBe("medium");
		expect(loadFor(10, 201)).toBe("overloaded");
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
		expect(loadout.reserve).toEqual({ limit: 2, held: 3 });
		expect(loadout.commonItems).toEqual({ allowed: { creation: 14, mission: 5 }, taken: { creation: 15, mission: 6 } });
		expect(loadout.upgrades.W).toEqual({ allowed: 0, used: 2 });
		expect(loadout.warnings.map((warning) => warning.key)).toEqual([
			"spycraft.warnings.possessionsOver", "spycraft.warnings.commonItemsOver", "spycraft.warnings.missionItemsOver",
			"spycraft.warnings.reserveOver", "spycraft.warnings.upgradesOver"
		]);
	});

	it("buys vehicle weapons with Vehicle upgrades, not picks (p301)", () => {
		const loadout = deriveLoadout({
			...base,
			inventory: [
				item({ name: "jeep", type: "vehicle", category: "V", source: "mission", upgrades: 2 }),
				item({ name: "cannon", type: "weapon", category: "V", source: "mission", caliber: 0, cost: 2, vehicleWeapon: true })
			]
		});
		expect(loadout.picks.categories.find((category) => category.key === "V").spent).toBe(1);
		expect(loadout.upgrades.V).toEqual({ allowed: 2, used: 2 });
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
		expect(loadout.housings).toEqual({ watch: { count: 3, max: 2 } });
		expect(loadout.warnings.map((warning) => warning.key)).toEqual(["spycraft.warnings.housingsOver"]);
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
