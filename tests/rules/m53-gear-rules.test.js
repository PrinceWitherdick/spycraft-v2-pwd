import { describe, expect, it } from "vitest";
import { decipherDc, isEncrypted } from "../../module/rules/electronics.js";
import { codePowerFor } from "../../module/rules/gear-feats.js";
import { deriveLoadout } from "../../module/rules/gear.js";
import { gearManipulations, unbuckledDr } from "../../module/rules/grapple.js";
import { deviceNumbers, doorBound, turnsArea } from "../../module/rules/security.js";

// M53: Manipulate Opponent's Gear and unbuckled armor (p359), encrypted radios (p279), and moving a security
// device's area (Table 7.9, p440–441).

describe("Manipulate Opponent's Gear (p359)", () => {
	it("never acts on weapons, ammunition, vehicles, or gear concealed, covered, stashed or left behind", () => {
		expect(gearManipulations({ type: "weapon" })).toEqual([]);
		expect(gearManipulations({ type: "ammunition" })).toEqual([]);
		expect(gearManipulations({ type: "vehicle" })).toEqual([]);
		expect(gearManipulations({ type: "gear", concealed: true, battery: "time" })).toEqual([]);
		expect(gearManipulations({ type: "gear", carried: false })).toEqual([]);
		expect(gearManipulations(null)).toEqual([]);
	});

	it("switches a timed item on or off, powers a computer up or down, and uses an item with uses", () => {
		expect(gearManipulations({ type: "gear", battery: "time", on: false })).toEqual(["switchOn", "other"]);
		expect(gearManipulations({ type: "mechanism", battery: "time", on: true })).toEqual(["switchOff", "other"]);
		expect(gearManipulations({ type: "gear", computer: true })).toEqual(["powerDown", "other"]);
		expect(gearManipulations({ type: "gear", computer: true, poweredDown: true, battery: "time" })).toEqual(["switchOn", "powerUp", "other"]);
		expect(gearManipulations({ type: "kit", battery: "uses" })).toEqual(["use", "other"]);
	});

	it("unbuckles worn armor that isn't already, and anything else is the GC's to judge", () => {
		expect(gearManipulations({ type: "armor", worn: true })).toEqual(["unbuckle", "other"]);
		expect(gearManipulations({ type: "armor", worn: true, unbuckled: true })).toEqual(["other"]);
		expect(gearManipulations({ type: "armor", worn: false })).toEqual(["other"]);
		expect(gearManipulations({ type: "gear" })).toEqual(["other"]);
	});

	it("halves unbuckled armor's DR, rounded down", () => {
		expect(unbuckledDr(5)).toBe(2);
		expect(unbuckledDr(1)).toBe(0);
		expect(unbuckledDr({ melee: 3, ranged: 4 })).toEqual({ melee: 1, ranged: 2 });
		expect(unbuckledDr(null)).toBe(0);
	});
});

describe("unbuckled armor in the loadout (p359)", () => {
	const stored = { reserve: { picks: {}, items: 0, bonusPicks: 0, bonusItems: 0 }, teamPick: "", upgradeTrades: {}, commonItems: 0, missionItems: 0 };
	const base = { stored, classPicks: { S: 2 }, strength: 10, wisdom: 10, wisMod: 0, chaMod: 0, allegiance: "faction", missionCaliber: 2, possessions: 0 };
	const item = (overrides) => ({ id: overrides.name, type: "armor", caliber: 1, category: "S", source: "mission", weight: 0, quantity: 1, carried: true, ...overrides });
	const vest = (overrides = {}) => item({ name: "vest", slot: "armor", armorType: "P", worn: true, dr: { melee: 3, ranged: 3 }, upgrades: 1, ...overrides });
	const plate = item({ name: "plate", type: "upgrade", slot: "", installedIn: "vest", cost: 1, caliber: 0, dr: { melee: 2, ranged: 2 } });

	it("halves the DR as worn, the upgrades built into it included, rounded down once", () => {
		expect(deriveLoadout({ ...base, inventory: [vest(), plate] }).protection.dr).toEqual({ melee: 5, ranged: 5 });
		expect(deriveLoadout({ ...base, inventory: [vest({ unbuckled: true }), plate] }).protection.dr).toEqual({ melee: 2, ranged: 2 });
	});
});

describe("encrypted radios (p279)", () => {
	it("knows an encrypted radio by its name", () => {
		expect(isEncrypted({ name: "Radio, tactical or headset (encrypted)" })).toBe(true);
		expect(isEncrypted("SATCOM Terminal (×2, encrypted)")).toBe(true);
		expect(isEncrypted({ name: "Radio, base" })).toBe(false);
		expect(isEncrypted(null)).toBe(false);
	});

	it("asks DC 5 × the radio's Power Rating, the SATCOM terminal's 40, which Cryptographer counts 2 lower (p210)", () => {
		expect(decipherDc(8)).toBe(40);
		expect(decipherDc(5)).toBe(25);
		expect(decipherDc(codePowerFor(5, { codePowerCut: 2 }))).toBe(15);
	});
});

describe("moving a security device (Table 7.9)", () => {
	it("binds locks, contact plates and portal sensors to a door", () => {
		expect(doorBound(deviceNumbers("deadBolt", 2).area)).toBe(true);
		expect(doorBound(deviceNumbers("contactPlate", 2).area)).toBe(true);
		expect(doorBound(deviceNumbers("circuitWires", 2).area)).toBe(true);
		expect(doorBound(deviceNumbers("heatSensor", 2).area)).toBe(false);
		expect(doorBound(null)).toBe(false);
	});

	it("asks which way a cone or a line or block of squares points", () => {
		expect(turnsArea(deviceNumbers("motionSensor", 2).area)).toBe(true);
		expect(turnsArea(deviceNumbers("tripwire", 2).area)).toBe(true);
		expect(turnsArea(deviceNumbers("pressurePlate", 2).area)).toBe(true);
		expect(turnsArea(deviceNumbers("klaxon", 2).area)).toBe(false);
	});
});
