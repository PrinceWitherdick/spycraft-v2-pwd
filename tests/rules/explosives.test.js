import { describe, expect, it } from "vitest";
import {
	SETTING, bombBlastFeet, bombBuild, bombDamage, capExposure, chargeTriggers, detonatorOf, directional, disarmDc, explosiveForm,
	settingTime, susceptibleTypes, wiring
} from "../../module/rules/explosives.js";
import { parseQualities } from "../../module/rules/gear-codes.js";

describe("setting a charge (p314)", () => {
	it("takes a minute, halved by a threat, 2 rounds on a critical, doubled by an error", () => {
		expect(SETTING.rounds).toBe(10);
		expect(settingTime({})).toEqual({ rounds: 10, detonates: false });
		expect(settingTime({ threat: true })).toEqual({ rounds: 5, detonates: false });
		expect(settingTime({ threat: true, critical: true })).toEqual({ rounds: 2, detonates: false });
		expect(settingTime({ error: true })).toEqual({ rounds: 20, detonates: false });
		expect(settingTime({ error: true, criticalFailure: true })).toEqual({ rounds: null, detonates: true });
	});

	it("sets the disarm DC at the result + 4", () => {
		expect(disarmDc(23)).toBe(27);
		expect(disarmDc(null)).toBeNull();
		expect(SETTING.noKit).toBe(-4);
	});

	it("tells charges and mines from raw explosives and bombs", () => {
		expect(explosiveForm("Charge, breaching")).toBe("charge");
		expect(explosiveForm("Mine, Bouncing Betty")).toBe("charge");
		expect(explosiveForm("ANFO, 50 lbs. (×2)")).toBe("raw");
		expect(explosiveForm("Bomb (ANFO ×4)")).toBe("bomb");
		expect(explosiveForm("Mine, anti-tank", "raw")).toBe("raw");
	});
});

describe("detonators and blasting caps (p315)", () => {
	it("read each detonator's kind and triggers from its name", () => {
		expect(detonatorOf("Detonator, blasting cap (electric) (×3)")).toEqual({ cap: true, electric: true, triggers: [] });
		expect(detonatorOf("Detonator, blasting cap (non-electric) (×3)")).toEqual({ cap: true, electric: false, triggers: [] });
		expect(detonatorOf("Detonator, radio (×3)")).toEqual({ cap: false, electric: true, triggers: ["remote"] });
		expect(detonatorOf("Detonator, timer (×3)")).toEqual({ cap: false, electric: true, triggers: ["timer"] });
		expect(detonatorOf("Detonator, fuse (×3)").triggers).toEqual(["timer"]);
		expect(detonatorOf("Detonator, underwater fuse (×3)").electric).toBe(false);
		expect(detonatorOf("Detonator, dual-mode (×3)").triggers).toEqual(["contact"]);
		expect(detonatorOf("Detonator, pressure (booby trap) (×3)").triggers).toEqual(["contact", "removal"]);
		expect(detonatorOf("Detonator, tripwire (booby trap) (×3)").triggers).toEqual(["removal"]);
		expect(detonatorOf("Detonator, tripwire (×3)").triggers).toEqual(["contact"]);
		expect(detonatorOf("Det cord, 1 ft. (×3)")).toBeNull();
	});

	it("give pre-made charges and mines their own triggers", () => {
		expect(chargeTriggers("Charge, satchel")).toEqual(["timer"]);
		expect(chargeTriggers("Charge, breaching")).toEqual(["remote"]);
		expect(chargeTriggers("Mine, directional")).toEqual(["remote", "contact"]);
		expect(chargeTriggers("Mine, anti-tank")).toEqual(["contact"]);
		expect(directional("Mine, directional")).toBe(true);
	});

	it("pair every detonator with a cap of its kind", () => {
		const radio = detonatorOf("Detonator, radio");
		const timer = detonatorOf("Detonator, timer");
		const electricCap = detonatorOf("Detonator, blasting cap (electric)");
		const plainCap = detonatorOf("Detonator, blasting cap (non-electric)");
		expect(wiring([radio, timer, electricCap, electricCap]).ok).toBe(true);
		expect(wiring([radio, plainCap]).ok).toBe(false);
		expect(wiring([radio, timer, electricCap]).unpaired).toBe(1);
		expect(wiring([electricCap]).ok).toBe(false);
	});

	it("make a carried cap save against the damage that can set it off", () => {
		const electricCap = detonatorOf("Detonator, blasting cap (electric)");
		const plainCap = detonatorOf("Detonator, blasting cap (non-electric)");
		expect(capExposure(electricCap, ["electric"], 9)).toBe(9);
		expect(capExposure(electricCap, ["fire"], 9)).toBeNull();
		expect(capExposure(plainCap, ["fire"], 9)).toBe(9);
		expect(capExposure(plainCap, ["falling"], 9)).toBe(4);
		expect(capExposure(plainCap, ["lethal"], 9)).toBeNull();
	});

	it("read a susceptible explosive's damage types", () => {
		expect(susceptibleTypes(parseQualities("BLS (15 ft.), SUS (explosive, falling)"))).toEqual(["explosive", "falling"]);
		expect(susceptibleTypes(parseQualities("BLS (5 ft.)"))).toEqual([]);
	});
});

describe("building a bomb (p315)", () => {
	it("grows the dice, then the die, then +2 a unit (the book's ANFO examples)", () => {
		expect(bombDamage("5d6", 1)).toBe("5d6");
		expect(bombDamage("5d6", 4)).toBe("8d6");
		expect(bombDamage("5d6", 6)).toBe("10d6");
		expect(bombDamage("5d6", 7)).toBe("10d8");
		expect(bombDamage("5d6", 8)).toBe("10d10");
		expect(bombDamage("5d6", 10)).toBe("10d12 + 2");
		expect(bombDamage("2d10 fire", 3)).toBe("2d10 fire");
	});

	it("adds a square of blast increment per 3 full extra units", () => {
		expect(bombBlastFeet("15 ft.", 1)).toBe(15);
		expect(bombBlastFeet("15 ft.", 4)).toBe(20);
		expect(bombBlastFeet("15 ft.", 6)).toBe(20);
		expect(bombBlastFeet("15 ft.", 8)).toBe(25);
	});

	it("takes the highest complexity, +1 per part and unit, and twice the Caliber in Challenges (the safe house example)", () => {
		const build = bombBuild({
			explosive: { complexity: "17/+0", caliber: 2 },
			parts: [
				{ complexity: "22/+1", caliber: 0 }, { complexity: "15/+0", caliber: 0 },
				{ complexity: "20/+1", caliber: 0 }, { complexity: "15/+0", caliber: 0 }
			],
			units: 4
		});
		expect(build).toEqual({ dc: 30, error: 1, caliber: 2, challenges: 4 });
	});
});
