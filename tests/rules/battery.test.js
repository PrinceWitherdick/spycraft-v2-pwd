import { describe, expect, it } from "vitest";
import { mechanismKind } from "../../module/rules/gadgets.js";
import {
	FRESH_POWER, batteryStatus, parseBattery, plugIn, pluggedRecharging, rechargeCost, restedPower, runsDry, settleRoll, spendUse, switchOff, switchOn,
	timedDue, unplug
} from "../../module/rules/battery.js";
import { readPack } from "../../scripts/files.js";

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

describe("a battery that can't run past its charge (M137, Table 4.10 ††, p230–231)", () => {
	const emp = { ...parseBattery("1 use"), noOverrun: true };

	it("spends its one use, then refuses with no roll until recharged", () => {
		const first = spendUse(emp, FRESH_POWER);
		expect(first).toMatchObject({ roll: false, empty: false });
		expect(first.power.depleted).toBe(true);
		expect(spendUse(emp, first.power)).toEqual({ power: null, roll: false, empty: true });
		expect(spendUse(emp, FRESH_POWER).empty).toBe(false);
	});

	it("is the EMP Mechanism's alone", () => {
		expect(mechanismKind("EMP").noOverrun).toBe(true);
		expect(mechanismKind("EMP hardening (device)").noOverrun).toBe(false);
		expect(mechanismKind("Healing").noOverrun).toBe(false);
	});
});
describe("recharging from a ready power source (Table 4.9 †, p229; M140)", () => {
	const hour = 3600;
	const radio = pluggedRecharging(parseBattery("8 hrs."), true);

	it("takes 1/4 of the battery life, rounded up to the hour", () => {
		expect(radio).toEqual({ kind: "time", seconds: 8 * hour, rechargePlug: 2 * hour });
		expect(pluggedRecharging(parseBattery("10 hrs."), true).rechargePlug).toBe(3 * hour);
		expect(pluggedRecharging(parseBattery("2 hrs."), true).rechargePlug).toBe(hour);
	});

	it("leaves other batteries alone", () => {
		expect(pluggedRecharging(parseBattery("8 hrs."), undefined)).toEqual({ kind: "time", seconds: 8 * hour });
		expect(pluggedRecharging(parseBattery("3 uses"), true)).toEqual({ kind: "uses", uses: 3 });
	});

	it("is full after 2 of a radio's 8 hours plugged in, not before, and plugging in switches it off", () => {
		const dry = { ...FRESH_POWER, on: true, since: 0, used: 8 * hour, depleted: true, rolls: 3 };
		const plugged = plugIn(dry, 100);
		expect(plugged).toMatchObject({ on: false, plugged: true, offSince: 100 });
		expect(restedPower(radio, plugged, 100 + 2 * hour - 1)).toMatchObject({ depleted: true });
		expect(restedPower(radio, plugged, 100 + 2 * hour)).toEqual({ ...FRESH_POWER, plugged: true, offSince: 100 });
		expect(batteryStatus(radio, plugged, 100 + 2 * hour)).toMatchObject({ left: 8 * hour, depleted: false });
	});

	it("keeps what the charging gave back when unplugged, and nothing when it wasn't plugged in", () => {
		const plugged = plugIn({ ...FRESH_POWER, used: 5 * hour }, 0);
		expect(unplug(radio, plugged, 3 * hour)).toEqual({ ...FRESH_POWER, offSince: 0 });
		expect(unplug(radio, plugged, hour)).toMatchObject({ used: 5 * hour, plugged: false });
		expect(restedPower(radio, { ...FRESH_POWER, used: 5 * hour, offSince: 0 }, 9 * hour).used).toBe(5 * hour);
	});

	it("unplugs it when it's switched on", () => {
		expect(switchOn(plugIn(FRESH_POWER, 0), 10).power).toMatchObject({ on: true, plugged: false });
	});

	it("is on every †-marked row: the laptops, tactical radios and headsets, receivers and transceivers", () => {
		const names = [...readPack("gear").values()].filter((doc) => doc.system?.rules?.some((rule) => rule.key === "rechargePlugged")).map((doc) => doc.name);
		expect(names).toHaveLength(12);
		expect([...new Set(names)].sort()).toEqual([
			"Computer, laptop", "Radio, tactical or headset", "Radio, tactical or headset (encrypted)", "Receiver, audio/video", "Transceiver, audio/video"
		]);
	});
});
