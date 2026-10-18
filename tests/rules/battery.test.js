import { describe, expect, it } from "vitest";
import {
	FRESH_POWER, batteryStatus, parseBattery, rechargeCost, runsDry, settleRoll, spendUse, switchOff, switchOn, timedDue
} from "../../module/rules/battery.js";

describe("the Battery column (p225)", () => {
	it("reads times in the ways the tables print them", () => {
		expect(parseBattery("8 hrs.")).toEqual({ kind: "time", seconds: 8 * 3600 });
		expect(parseBattery("1 hr.")).toEqual({ kind: "time", seconds: 3600 });
		expect(parseBattery("24 hours")).toEqual({ kind: "time", seconds: 86400 });
		expect(parseBattery("10 min.")).toEqual({ kind: "time", seconds: 600 });
		expect(parseBattery("3 rounds")).toEqual({ kind: "time", seconds: 18 });
	});

	it("reads uses, and doses or shots as a supply", () => {
		expect(parseBattery("3 uses")).toEqual({ kind: "uses", uses: 3 });
		expect(parseBattery("1 use each")).toEqual({ kind: "uses", uses: 1 });
		expect(parseBattery("3 doses")).toEqual({ kind: "doses", uses: 3 });
		expect(parseBattery("4 shots")).toEqual({ kind: "doses", uses: 4 });
	});

	it("isn't a battery when it's blank or a gadget's multiplier", () => {
		expect(parseBattery("")).toBeNull();
		expect(parseBattery("×2")).toBeNull();
		expect(parseBattery(undefined)).toBeNull();
	});
});

describe("running down (p225)", () => {
	const radio = parseBattery("2 hrs.");
	const camera = parseBattery("2 uses");

	it("counts a timed item's charge while it's on", () => {
		const { power } = switchOn(FRESH_POWER, 1000);
		expect(batteryStatus(radio, power, 1000 + 1800)).toMatchObject({ left: 5400, on: true, depleted: false });
		const off = switchOff(power, 1000 + 1800);
		expect(off).toMatchObject({ on: false, used: 1800 });
		expect(batteryStatus(radio, off, 99999).left).toBe(5400);
	});

	it("comes due at the end of its charge, depleted", () => {
		const { power } = switchOn({ ...FRESH_POWER, used: 3600 }, 0);
		expect(timedDue(radio, power, 3599).due).toBe(false);
		const due = timedDue(radio, power, 4000);
		expect(due).toMatchObject({ due: true, at: 3600 });
		expect(due.power).toMatchObject({ depleted: true, used: 7200 });
	});

	it("spends uses, then asks for the d20 once depleted", () => {
		const first = spendUse(camera, FRESH_POWER);
		expect(first.power).toMatchObject({ used: 1, depleted: false });
		const second = spendUse(camera, first.power);
		expect(second.power).toMatchObject({ used: 2, depleted: true });
		expect(spendUse(camera, second.power)).toEqual({ power: null, roll: true, empty: false });
	});

	it("uses doses up for good", () => {
		const doses = parseBattery("1 dose");
		const { power } = spendUse(doses, FRESH_POWER);
		expect(spendUse(doses, power)).toEqual({ power: null, roll: false, empty: true });
	});

	it("runs dry at or below twice the uses since it was depleted", () => {
		expect(runsDry(2, 1)).toBe(true);
		expect(runsDry(3, 1)).toBe(false);
		expect(runsDry(6, 3)).toBe(true);
	});

	it("aborts a dry use and keeps the item off until it's recharged", () => {
		const settled = settleRoll(radio, { ...FRESH_POWER, on: true, since: 0, depleted: true, rolls: 1 }, 3, 500);
		expect(settled.dry).toBe(true);
		expect(settled.power).toMatchObject({ on: false, dry: true, rolls: 2 });
		expect(switchOn(settled.power, 600)).toEqual({ power: null, roll: false, dry: true });
		expect(spendUse(camera, settled.power).empty).toBe(true);
	});

	it("runs a timed item for its battery life again after a good roll", () => {
		const settled = settleRoll(radio, { ...FRESH_POWER, on: true, since: 0, used: 7200, depleted: true }, 15, 7200);
		expect(settled.power).toMatchObject({ on: true, since: 7200, used: 0, rolls: 1, depleted: true, dry: false });
		expect(timedDue(radio, settled.power, 7200 + 7199).due).toBe(false);
	});

	it("rolls when a depleted item is turned on again", () => {
		expect(switchOn({ ...FRESH_POWER, depleted: true }, 0).roll).toBe(true);
		expect(switchOn(FRESH_POWER, 0).roll).toBe(false);
	});
});

describe("recharging (p226)", () => {
	it("costs a Common Item or a hundredth of the street value", () => {
		expect(rechargeCost({ price: 1250, caliber: 2 })).toEqual({ commonItems: 1, dollars: 13, pickCaliber: null });
	});

	it("costs 3 Common Items or a pick a Caliber lower without a street value", () => {
		expect(rechargeCost({ price: null, caliber: 3 })).toEqual({ commonItems: 3, dollars: null, pickCaliber: 2 });
		expect(rechargeCost({ price: 0, caliber: 1 })).toEqual({ commonItems: 3, dollars: null, pickCaliber: 1 });
	});
});
