import { describe, expect, it } from "vitest";
import {
	DEVICE_GROUPS,
	SECURITY_DEVICES,
	areaSize,
	deviceNumbers,
	findDevice,
	lockDamage,
	sensorContest,
	trapAttack,
	trapDamage,
	trapSaveDamage,
	trapThreat
} from "../../module/rules/security.js";

describe("Table 7.9 (p440–441)", () => {
	it("has every lock, sensor and trap the table lists", () => {
		expect(DEVICE_GROUPS).toEqual(["locks", "sensors", "traps"]);
		expect(Object.keys(SECURITY_DEVICES.locks)).toHaveLength(16);
		expect(Object.keys(SECURITY_DEVICES.sensors)).toHaveLength(13);
		expect(Object.keys(SECURITY_DEVICES.traps)).toHaveLength(26);
		expect(findDevice("klaxon")).toMatchObject({ group: "traps" });
		expect(findDevice("nothing")).toBeNull();
		expect(deviceNumbers("nothing", 2)).toBeNull();
	});

	it("scales a lock by its Power Rating", () => {
		expect(deviceNumbers("vaultLock", 4)).toMatchObject({ group: "locks", xp: 40, open: 30, save: 20, detect: null, disable: null, breakOnly: false });
		const reader = deviceNumbers("badgeReader", 3);
		expect(reader).toMatchObject({ open: 16, save: 3, xp: 6, breakOnly: true });
		expect(reader.opens.map((check) => `${check.skill}.${check.check}`)).toEqual(["security.disable", "falsify.forgery"]);
		expect(deviceNumbers("puzzleBox", 2).opens).toEqual([{ skill: "analysis", check: null, attribute: "int" }]);
		expect(deviceNumbers("voicePrintScanner", 2).opens.map((check) => check.skill)).toEqual(["security", "bluff"]);
	});

	it("scales a sensor, with how it's set off", () => {
		expect(deviceNumbers("motionSensor", 3)).toMatchObject({
			group: "sensors", xp: 24, detect: 22, disable: 19, awareness: 6, trips: "opposed", opposed: ["acrobatics"], area: { kind: "cone", feet: 75 }
		});
		expect(deviceNumbers("noiseSensor", 2)).toMatchObject({ awareness: 6, opposed: ["blend", "sneak"], area: { kind: "radius", feet: 20 } });
		expect(deviceNumbers("metalDetector", 2)).toMatchObject({ detect: null, disable: 16, awareness: null, trips: "auto" });
		expect(deviceNumbers("tripwire", 3)).toMatchObject({ trips: "save", saveDc: 13, area: { kind: "line", squares: 3 } });
		expect(deviceNumbers("laserTripwire", 3)).toMatchObject({ saveDc: 18, area: { kind: "line", squares: 6 } });
		expect(deviceNumbers("videoCamera", 1).watched).toBe(true);
	});

	it("scales a trap's attack or save, damage, shots and threat", () => {
		expect(deviceNumbers("laserTurret", 5)).toMatchObject({
			group: "traps", xp: 50, detect: 25, disable: 30, attack: 10, damage: "5d6", types: ["laser"], repeats: true, shots: 25, threat: 3,
			area: { kind: "range", feet: 125 }
		});
		expect(deviceNumbers("acidJet", 2)).toMatchObject({ saveDc: 12, damage: "2d6", types: ["acid"], area: { kind: "range", feet: 5 } });
		expect(deviceNumbers("acidJet", 8).area.feet).toBe(8);
		expect(deviceNumbers("buzzSaw", 3)).toMatchObject({ attack: 6, damage: "5d6", threat: 1, shots: 15 });
		expect(deviceNumbers("crushingWall", 2)).toMatchObject({ auto: true, delayed: true, damage: "4d6", area: { kind: "squares", squares: 12 } });
		expect(deviceNumbers("electrifiedSurface", 3)).toMatchObject({ damage: "3d10", types: ["electric"] });
		expect(deviceNumbers("netGun", 2)).toMatchObject({ attack: 6, damage: "", condition: "entangled" });
		expect(deviceNumbers("cageTrap", 3)).toMatchObject({ saveDc: 13, cage: { save: 9, disable: 16 }, wild: true });
		expect(deviceNumbers("gasVent", 2)).toMatchObject({ none: true, special: "contagion" });
		expect(deviceNumbers("klaxon", 2)).toMatchObject({ alarm: true, none: true });
		expect(deviceNumbers("strobeFlash", 2)).toMatchObject({ saveDc: 14, damage: "2d6", types: ["flash"] });
	});

	it("multiplies an automated explosive's XP by its dice, at most 10 (§§)", () => {
		expect(deviceNumbers("explosive", 2, { dice: 4 }).xp).toBe(64);
		expect(deviceNumbers("explosive", 2, { dice: 14 }).xp).toBe(160);
	});

	it("takes a hider's Stash Item result as the Detect DC and Defense (∆, p439)", () => {
		expect(deviceNumbers("pressurePlate", 2, { hidden: 27 })).toMatchObject({ detect: 27, defense: 27, disable: 18 });
		expect(deviceNumbers("pressurePlate", 2)).toMatchObject({ detect: 16, defense: 16 });
	});

	it("works out target areas and damage dice", () => {
		expect(areaSize({ kind: "squares", base: 10, squares: 1 }, 3)).toEqual({ kind: "squares", squares: 13 });
		expect(areaSize({ kind: "portal" }, 3)).toEqual({ kind: "portal" });
		expect(trapDamage({ per: 2, add: 0, die: 8 }, 3)).toBe("6d8");
		expect(trapDamage(undefined, 3)).toBe("");
		expect(trapDamage({ per: 1, add: 0, die: 6 }, 0)).toBe("");
		expect(trapThreat({ increment: true }, 1)).toBe(1);
		expect(trapThreat({ increment: true }, 7)).toBe(4);
		expect(trapThreat({}, 7)).toBe(1);
	});
});

describe("security devices in play (p439)", () => {
	it("pits a sensor's Awareness against the character's skill, ties to the higher bonus", () => {
		expect(sensorContest({ result: 20, bonus: 6 }, { result: 18, bonus: 9 })).toBe("tripped");
		expect(sensorContest({ result: 15, bonus: 6 }, { result: 18, bonus: 2 })).toBe("evaded");
		expect(sensorContest({ result: 18, bonus: 6 }, { result: 18, bonus: 9 })).toBe("evaded");
		expect(sensorContest({ result: 18, bonus: 9 }, { result: 18, bonus: 6 })).toBe("tripped");
		expect(sensorContest({ result: 18, bonus: 6 }, { result: 18, bonus: 6 })).toBe("again");
	});

	it("rolls a trap's Standard Attack with error range 1", () => {
		expect(trapAttack({ natural: 12, bonus: 6, defense: 17 })).toEqual({ total: 18, hit: true, threat: false, error: false });
		expect(trapAttack({ natural: 1, bonus: 30, defense: 10 })).toMatchObject({ hit: false, error: true });
		expect(trapAttack({ natural: 20, bonus: 0, defense: 25 })).toMatchObject({ hit: false, threat: false });
		expect(trapAttack({ natural: 19, bonus: 10, defense: 15, threat: 3 })).toMatchObject({ hit: true, threat: true });
		expect(trapAttack({ natural: 19, bonus: 10, defense: 15 })).toMatchObject({ hit: true, threat: false });
	});

	it("halves a trap's damage, rounded down, on a successful Reflex save", () => {
		expect(trapSaveDamage(9, true)).toBe(4);
		expect(trapSaveDamage(9, false)).toBe(9);
	});

	it("leaves nothing of a trap's damage on a made save with Evasion, and half on a failed one from stage II (p39; F-198)", () => {
		expect(trapSaveDamage(32, true, { evasion: 1 })).toBe(0);
		expect(trapSaveDamage(32, false, { evasion: 1 })).toBe(32);
		expect(trapSaveDamage(32, false, { evasion: 2 })).toBe(16);
		expect(trapSaveDamage(32, true, { evasion: 3, flatFooted: true })).toBe(16);
	});

	it("opens a broken lock unless breaking it only stops it being opened (†)", () => {
		expect(lockDamage({ result: 12, dc: 15, breakOnly: false })).toEqual({ broken: true, opens: true });
		expect(lockDamage({ result: 12, dc: 15, breakOnly: true })).toEqual({ broken: true, opens: false });
		expect(lockDamage({ result: 15, dc: 15, breakOnly: false })).toEqual({ broken: false, opens: false });
	});
});
