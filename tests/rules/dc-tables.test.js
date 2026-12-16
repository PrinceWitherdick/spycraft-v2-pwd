import { describe, expect, it } from "vitest";
import { DC_TABLES, cardReading, quickEnough, readTable, tableDc, tablesFor } from "../../module/rules/dc-tables.js";
import { findCheck } from "../../module/rules/checks-table.js";

const pick = (group, row, count) => ({ group, row, ...(count === undefined ? {} : { count }) });
const rowOf = (table, group, key) => DC_TABLES[table].groups.find((entry) => entry.key === group).rows.find((entry) => entry.key === key);

describe("the Chapter 2 DC tables", () => {
	it("serve real Table 2.9 checks, each table once", () => {
		const seen = new Set();
		for (const [name, table] of Object.entries(DC_TABLES)) {
			for (const key of table.checks) {
				const [skill, check] = key.split(".");
				expect(findCheck(skill, check), `${name}: ${key}`).toBeTruthy();
				expect(seen.has(key), key).toBe(false);
				seen.add(key);
			}
		}
	});

	it("keep row keys unique within each group", () => {
		for (const table of Object.values(DC_TABLES)) {
			for (const group of table.groups) {
				expect(new Set(group.rows.map((row) => row.key)).size).toBe(group.rows.length);
			}
		}
	});

	it("prints Table 2.10 (p108)", () => {
		expect(rowOf("balance", "surface", "slope46to60")).toMatchObject({ dc: 30, error: 2 });
		expect(rowOf("balance", "conditions", "slippery")).toMatchObject({ dcMod: 10, error: 1 });
	});

	it("prints Table 2.19 (p115)", () => {
		expect(rowOf("climb", "surface", "overhang")).toMatchObject({ dc: 40, error: 3 });
		expect(rowOf("climb", "surface", "sheer")).toMatchObject({ kit: true });
	});

	it("prints Table 2.24 (p120)", () => {
		expect(rowOf("swim", "water", "whitewater")).toMatchObject({ dc: 40, error: 3 });
		expect(rowOf("swim", "encumbrance", "extreme")).toMatchObject({ impossible: true });
	});

	it("prints Table 2.28 (p127) for every Maneuver check", () => {
		expect(DC_TABLES.maneuver.checks).toHaveLength(5);
		expect(rowOf("maneuver", "room", "crowded")).toMatchObject({ dc: 30, error: 2 });
		expect(rowOf("maneuver", "flame", "through")).toMatchObject({ dcMod: 20, error: 3 });
	});

	it("prints Table 2.32 (p138) and Table 2.44 (p164)", () => {
		expect(rowOf("canvassArea", "area", "continent")).toMatchObject({ dc: 40, error: 3, cost: 2000000 });
		expect(rowOf("blackMarket", "area", "city")).toMatchObject({ dc: 20, error: 1, cost: 100000, caliber: 4 });
		expect(rowOf("blackMarket", "rarity", "unique")).toMatchObject({ dcMod: 15, error: 3, timeFactor: 5 });
		expect(rowOf("blackMarket", "risk", "deadly")).toMatchObject({ dcMod: 20, error: 3, costFactor: 5 });
	});

	it("finds a check's tables", () => {
		expect(tablesFor("athletics", "swim")).toEqual(["swim"]);
		expect(tablesFor("drive", "maneuverVehicle")).toEqual(["maneuver"]);
		expect(tablesFor("medicine", "firstAid")).toEqual([]);
		expect(tablesFor("athletics", null)).toEqual([]);
	});
});

describe("cardReading", () => {
	const picks = [pick("area", "city"), pick("rarity", "rare"), pick("risk", "none")];

	it("reads a card's picks from the table it names", () => {
		expect(cardReading({ dcTable: { name: "blackMarket", picks } }, "blackMarket")).toEqual(readTable(DC_TABLES.blackMarket, picks));
	});

	it("reads nothing from a card without picks from that table", () => {
		expect(cardReading({ dcTable: { name: "blackMarket", picks } }, "skydiving")).toBeNull();
		expect(cardReading({ dcTable: { name: "noSuchTable", picks } }, "noSuchTable")).toBeNull();
		expect(cardReading({}, "blackMarket")).toBeNull();
		expect(cardReading(null, "blackMarket")).toBeNull();
	});

	it("reads a card with the table but no picks as an empty reading", () => {
		expect(cardReading({ dcTable: { name: "blackMarket" } }, "blackMarket")).toEqual(readTable(DC_TABLES.blackMarket, []));
	});
});

describe("readTable", () => {
	it("sets the base DC and adds the modifiers", () => {
		const reading = readTable(DC_TABLES.swim, [pick("water", "rough"), pick("encumbrance", "heavy"), pick("towing", "one")]);
		expect(reading).toMatchObject({ dc: 35, dcMod: 15, error: 2, missing: [], impossible: false });
	});

	it("counts per-unit rows, up to their caps", () => {
		const tracking = (days) => readTable(DC_TABLES.tracking, [pick("surface", "soft"), pick("time", "days", days)]);
		expect(tracking(2)).toMatchObject({ dc: 30, error: 3 });
		expect(tracking(5)).toMatchObject({ dc: 35, error: 4 });
	});

	it("lists required groups left unpicked", () => {
		expect(readTable(DC_TABLES.swim, []).missing).toEqual(["water"]);
		expect(readTable(DC_TABLES.swim, []).dc).toBeNull();
	});

	it("flags impossible rows and those only a kit allows", () => {
		expect(readTable(DC_TABLES.swim, [pick("water", "calm"), pick("encumbrance", "overloaded")]).impossible).toBe(true);
		expect(readTable(DC_TABLES.climb, [pick("surface", "sheer")]).kit).toBe(true);
	});

	it("adds the observer's side of a disguise", () => {
		const reading = readTable(DC_TABLES.disguise, [pick("disguise", "major"), pick("familiarity", "friend"), pick("attitude", "suspicious")]);
		expect(reading).toMatchObject({ dc: null, opposed: true, modifier: -4, error: 1, observer: { modifier: 6, error: 0 } });
	});

	it("works out the Black Market's time and cost (Table 2.44, p164)", () => {
		const reading = readTable(DC_TABLES.blackMarket, [pick("area", "city"), pick("rarity", "rare"), pick("risk", "none")]);
		expect(reading).toMatchObject({ dc: 20, error: 3, cost: 25000, caliber: 4, times: ["city"], timeFactor: 2 });
	});

	it("spends the base cost again for each extra spend, not below DC 20 (Table 2.32, p138)", () => {
		const extra = (count, area = "narrow") => readTable(DC_TABLES.canvassArea, [
			pick("area", area), pick("information", "rumors"), pick("risk", "extreme"), pick("spending", "extraMoney", count)
		]);
		// Narrow at extreme risk: DC 40, $200; each extra $200 takes 5 off.
		expect(extra(1)).toMatchObject({ dc: 35, cost: 400 });
		expect(extra(4)).toMatchObject({ dc: 20, cost: 1000 });
		expect(extra(6).dc).toBe(20);
		// Wide at extreme risk is DC 25: the extra money stops at 20.
		expect(extra(3, "wide").dc).toBe(20);
	});

	it("keeps a large group's tracks from going under DC 15 (Table 2.48, p169)", () => {
		expect(readTable(DC_TABLES.tracking, [pick("surface", "soft"), pick("target", "largeGroup")]).dc).toBe(15);
		expect(readTable(DC_TABLES.tracking, [pick("surface", "verySoft"), pick("target", "largeGroup")]).dc).toBe(15);
		expect(readTable(DC_TABLES.tracking, [pick("surface", "verySoft"), pick("size", "H")]).dc).toBe(7);
	});

	it("reads a row otherwise under a circumstance that holds, and lets a failure without a roll win", () => {
		// A made-up table, to show the reading's rules apart from any of the book's.
		const table = {
			table: "test", page: 0, checks: [], groups: [
				{ key: "senses", pick: "one", rows: [{ key: "dulled", modifier: -6, error: 2, instead: { moving: { modifier: -12, error: 4 } } }] },
				{ key: "settled", pick: "many", rows: [{ key: "seen", auto: "failure" }, { key: "walled", auto: "success" }] }
			]
		};
		expect(readTable(table, [pick("senses", "dulled")])).toMatchObject({ modifier: -6, error: 2 });
		expect(readTable(table, [pick("senses", "dulled")], { circumstances: ["moving"] })).toMatchObject({ modifier: -12, error: 4 });
		expect(readTable(table, [pick("senses", "dulled")], { circumstances: ["swimming"] })).toMatchObject({ modifier: -6, error: 2 });
		expect(readTable(table, [pick("settled", "walled")]).auto).toBe("success");
		expect(readTable(table, [pick("settled", "seen"), pick("settled", "walled")]).auto).toBe("failure");
	});

	it("adds its modifiers to a typed DC when no row sets one", () => {
		const reading = readTable(DC_TABLES.balance, [pick("conditions", "slippery")]);
		expect(tableDc(reading, 15)).toBe(25);
		expect(tableDc(reading, null)).toBeNull();
		expect(tableDc(readTable(DC_TABLES.balance, [pick("surface", "flat")]), 40)).toBe(5);
	});

	it("reads a feat's changes to its own rows: one read as another, then scaled and added to", () => {
		// A made-up table and changes, to show the reading's rules apart from any feat's.
		const table = {
			key: "test", table: "test", page: 0, checks: [], groups: [
				{ key: "room", pick: "one", rows: [{ key: "tight", dc: 40, error: 3 }, { key: "close", dc: 20, error: 1 }] },
				{ key: "noise", pick: "many", rows: [{ key: "loud", dcMod: 10, modifier: -8, error: 3, observerModifier: 2 }] }
			]
		};
		const picks = [pick("room", "tight"), pick("noise", "loud")];
		const changes = [
			{ table: "test", group: "room", row: "tight", as: "close" },
			{ table: "test", group: "room", row: "close", dcMod: -5 },
			{ table: "test", group: "noise", scale: 0.5 },
			{ table: "test", group: "noise", row: "loud", error: -1, observerModifier: -4 },
			{ table: "other", group: "noise", row: "loud", scale: 0 }
		];
		const reading = readTable(table, picks, { changes });
		expect(reading).toMatchObject({ dc: 20 - 5 + 10, error: 1 + 0, modifier: -4, observer: { modifier: -2, error: 0 }, dcShift: -25 });
		expect(reading.picks).toEqual(picks);
		expect(readTable(table, picks)).toMatchObject({ dc: 50, dcShift: 0 });
		expect(DC_TABLES.maneuver.key).toBe("maneuver");
	});
});

describe("Quick Change's 2d4 minutes or less (p36, Table 2.29 p131; F-264)", () => {
	const read = (picks) => readTable(DC_TABLES.disguise, picks);
	it("keeps a moderate disguise and nothing more", () => {
		expect(quickEnough(read([{ group: "disguise", row: "moderate" }]))).toBe(true);
	});

	it("refuses a major one, or one with any alteration", () => {
		expect(quickEnough(read([{ group: "disguise", row: "major" }]))).toBe(false);
		expect(quickEnough(read([{ group: "disguise", row: "moderate" }, { group: "alterations", row: "sex" }]))).toBe(false);
		expect(read([{ group: "disguise", row: "major" }, { group: "alterations", row: "sex" }]).minutes).toBe(30);
	});

	it("keeps a check with no table time", () => {
		expect(quickEnough(read([]))).toBe(true);
	});
});
