import { describe, expect, it } from "vitest";
import { historicalCaliber } from "../../module/rules/campaign-qualities.js";
import { actionBarred, conditionModifiers } from "../../module/rules/conditions.js";
import { footRatings } from "../../module/rules/conflicts.js";
import { NATURES_FURY } from "../../module/rules/events.js";
import {
	AHEAD_YEARS,
	DEFAULT_WALL_SAVE,
	GADGET_FLIGHT,
	UPGRADED_UPGRADES,
	hologramDc,
	mechanismKind,
	miniatureChanges,
	proteusMisfits,
	weatherGrade,
	weatherOptions,
	withGadgetFlight,
	xRayLimit,
	xRaySees
} from "../../module/rules/gadgets.js";
import { gadgetFlightTurns } from "../../module/rules/movement.js";
import { scenerySaveBonus } from "../../module/rules/damage.js";

describe("Flight (p281)", () => {
	it("flies at 60 ft., 30 ft. climbing, and rates Acceleration and Turning at 4", () => {
		expect(GADGET_FLIGHT).toMatchObject({ speed: 60, climbing: 30, minimum: 30, dc: 25, ratings: 4 });
		const flying = withGadgetFlight(conditionModifiers([]), { gadgetFlight: true });
		expect(footRatings(1, 3, { rating: flying.footRatings })).toEqual({ acceleration: 4, turning: 4 });
		expect(footRatings(1, 3)).toEqual({ acceleration: 1, turning: 3 });
	});

	it("bars Aim and Brace, naming the gadget, and halves the flier's dodge", () => {
		expect(GADGET_FLIGHT.barred).toEqual(["aim", "brace"]);
		const flying = withGadgetFlight(conditionModifiers(["entangled"]), { gadgetFlight: true });
		expect(["aim", "brace", "refresh", "run"].map((action) => actionBarred(flying, action))).toEqual([true, true, true, false]);
		expect(flying.barredWhy).toEqual({ aim: "spycraft.gadgets.flight.barred", brace: "spycraft.gadgets.flight.barred" });
		expect(flying.halveDodge).toBe(true);
	});

	it("leaves a character not flying on one as they were", () => {
		const mods = conditionModifiers(["entangled"]);
		expect(withGadgetFlight(mods, {})).toBe(mods);
	});

	it("counts each turn past 45° for a Tumble check, and flags one past 90°", () => {
		const straight = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 60, y: 0 }];
		expect(gadgetFlightTurns(straight, GADGET_FLIGHT)).toEqual({ sharp: 0, tooSharp: false });
		// A 45° turn is allowed freely; 60° needs the check; 90° needs it too and is the most allowed.
		const gentle = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 60, y: 30 }];
		expect(gadgetFlightTurns(gentle, GADGET_FLIGHT)).toEqual({ sharp: 0, tooSharp: false });
		const square = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 30 }];
		expect(gadgetFlightTurns(square, GADGET_FLIGHT)).toEqual({ sharp: 1, tooSharp: false });
		const back = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 0, y: 5 }];
		expect(gadgetFlightTurns(back, GADGET_FLIGHT).tooSharp).toBe(true);
	});
});

describe("Hologram (p281)", () => {
	it("is seen through at DC 5 × the Power Rating", () => {
		expect(hologramDc({ power: 5 })).toBe(25);
		expect(hologramDc({ power: 4, images: 1 })).toBe(20);
	});

	it("loses 1 Power Rating for each image beyond the first, to no less than 0", () => {
		expect(hologramDc({ power: 5, images: 3 })).toBe(15);
		expect(hologramDc({ power: 2, images: 9 })).toBe(0);
	});
});

describe("X-ray vision (p283)", () => {
	it("sees through Damage saves totalling up to 8 a Power Rating", () => {
		expect([2, 3, 4].map(xRayLimit)).toEqual([16, 24, 32]);
		expect(xRaySees(16, [10, 6])).toBe(true);
		expect(xRaySees(16, [10, 7])).toBe(false);
		expect(xRaySees(24, [])).toBe(true);
	});

	it("takes a wall the GC hasn't set as drywall 4–7 in. thick (Table 4.8, p226)", () => {
		expect(DEFAULT_WALL_SAVE).toBe(scenerySaveBonus({ material: "drywall", thickness: "inch4" }));
	});
});

describe("Weather control (p283, Table 7.3)", () => {
	it("tells the models apart by name", () => {
		expect(weatherGrade("Weather control, apocalyptic")).toBe("apocalyptic");
		expect(weatherGrade("Weather control, constrained")).toBe("constrained");
	});

	it("offers what its Power Rating's dice pay for, and the constrained model's three extras", () => {
		const options = weatherOptions("constrained", 3).map((option) => `${option.kind}.${option.key}`);
		expect(options).toContain("earthquake.moderate");
		expect(options).not.toContain("earthquake.major");
		for (const extra of ["rainSnow.flashFlood", "rainSnow.blizzard", "wind.dustStorm"]) expect(options).toContain(extra);
		expect(options).not.toContain("wind.tornado");
	});

	it("lets the apocalyptic model make anything in the table", () => {
		const options = weatherOptions("apocalyptic", 4).map((option) => `${option.kind}.${option.key}`);
		for (const key of ["earthquake.major", "wind.tornado", "rainSnow.hurricane", "volcano.poisonGas"]) expect(options).toContain(key);
	});

	it("lets the apocalyptic model make every priced effect too, whatever its Power Rating", () => {
		const options = weatherOptions("apocalyptic", 0);
		const rows = Object.values(NATURES_FURY).reduce((count, entries) => count + entries.length, 0);
		expect(options).toHaveLength(rows);
		expect(options.some((option) => option.dice > 0)).toBe(true);
	});
});

describe("Upgraded and Ahead of its Time (p281)", () => {
	it("give a miniature gear pick 3 upgrades each, and a decade a Caliber", () => {
		const changes = miniatureChanges({
			key: "gearPickMiniature", caliber: 2, options: [{ key: "upgraded" }, { key: "upgraded" }, { key: "aheadOfItsTime", caliber: 2 }]
		});
		expect(changes.upgrades).toBe(2 * UPGRADED_UPGRADES);
		expect(changes.aheadYears).toBe(2 * AHEAD_YEARS);
	});

	it("do nothing for a miniature Common Item", () => {
		const changes = miniatureChanges({ key: "commonItemMiniature", options: [{ key: "upgraded" }, { key: "aheadOfItsTime", caliber: 3 }] });
		expect(changes).toMatchObject({ upgrades: 0, aheadYears: 0 });
	});

	it("keep a later item's Caliber in a historical season while its year is within reach (p409)", () => {
		const season = { year: 1940 };
		expect(historicalCaliber(season, 2, 1955)).toBe(3);
		expect(historicalCaliber(season, 2, 1955, 20)).toBe(2);
		expect(historicalCaliber(season, 2, 1965, 20)).toBe(3);
	});
});

describe("Proteus modification (p282)", () => {
	it("is a choice of second Housing", () => {
		expect(mechanismKind("Proteus modification").choice).toBe("secondHousing");
	});

	it("wants the same Size and the Mechanism's Caliber, a Common Item counting as Caliber I", () => {
		expect(proteusMisfits({ housingSize: "T", secondSize: "T", caliber: 3, secondCaliber: 3 })).toEqual([]);
		expect(proteusMisfits({ housingSize: "T", secondSize: "S", caliber: 3, secondCaliber: 3 })).toEqual(["size"]);
		expect(proteusMisfits({ housingSize: "T", secondSize: "", caliber: 1, secondCaliber: null })).toEqual([]);
		expect(proteusMisfits({ housingSize: "T", secondSize: "T", caliber: 2, secondCaliber: null })).toEqual(["caliber"]);
	});
});
