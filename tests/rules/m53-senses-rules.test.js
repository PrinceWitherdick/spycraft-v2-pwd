import { describe, expect, it } from "vitest";
import {
	AMBIENT_NOISE, SENSE_WEATHER, senseCheck, senseConditions, senseIncrements, senseRange
} from "../../module/rules/map-reading.js";
import { HAZARD_WEATHER } from "../../module/rules/vehicles.js";

describe("Table 5.14's weather and noise (p353)", () => {
	it("has a row for every weather level the scene's flags offer", () => {
		for (const [group, { levels }] of Object.entries(HAZARD_WEATHER)) {
			expect(Object.keys(SENSE_WEATHER[group]).sort(), group).toEqual(Object.keys(levels).sort());
		}
	});

	it("gives the printed noise rows", () => {
		expect(AMBIENT_NOISE.none).toEqual({ hearing: 20, hear: 0 });
		expect(AMBIENT_NOISE.extreme).toEqual({ hearing: -20, hear: -4 });
	});

	it("reads clear, quiet weather as no change", () => {
		expect(senseConditions()).toEqual({ visual: 0, hearing: 0, vision: 0, hear: 0, defense: 0 });
	});

	it("reads one weather row and adds the noise", () => {
		expect(senseConditions({ weather: { fog: "dense" }, noise: "heavy" })).toEqual({ visual: -40, hearing: -10, vision: -4, hear: -2, defense: 4 });
		expect(senseConditions({ weather: { wind: "tornado" } })).toMatchObject({ hearing: -60, hear: -12, defense: 0 });
		expect(senseConditions({ weather: { storm: "hurricane" } })).toMatchObject({ visual: -80, hearing: -30, vision: -8, hear: 0, defense: 8 });
	});

	it("drowns out sound in rain but not in snow", () => {
		expect(senseConditions({ weather: { precipitation: "heavy" } })).toMatchObject({ hearing: -20, hear: -4, vision: -4 });
		expect(senseConditions({ weather: { precipitation: "heavy" }, snow: true })).toMatchObject({ hearing: 0, hear: -4, vision: -4 });
	});

	it("takes the worst of the set groups in each column rather than adding them", () => {
		const stormy = senseConditions({ weather: { storm: "thunderstorm", precipitation: "heavy", wind: "strong" } });
		expect(stormy).toEqual({ visual: -60, hearing: -20, vision: -6, hear: -4, defense: 6 });
	});

	it("counts smoke already stood in against fog once, at the thicker", () => {
		expect(senseConditions({ weather: { fog: "moderate" }, smoke: 4 })).toMatchObject({ vision: 0, defense: 0 });
		expect(senseConditions({ weather: { fog: "dense" }, smoke: 1 })).toMatchObject({ vision: -3, defense: 3 });
		// Smoke takes nothing off other weather.
		expect(senseConditions({ weather: { storm: "blizzard" }, smoke: 4 })).toMatchObject({ vision: -6, defense: 6 });
	});

	it("ignores levels it doesn't know", () => {
		expect(senseConditions({ weather: { fog: "soup", mist: "light" }, noise: "deafening" })).toEqual(senseConditions());
	});
});

describe("sight and hearing ranges (p352, p450)", () => {
	it("sees in Wis × 10 ft. increments and hears in Wis × 5 ft. ones", () => {
		expect(senseIncrements({ wis: 12 })).toEqual({ visual: 120, hearing: 60, blinded: false });
	});

	it("uses an improved sense's own base", () => {
		expect(senseIncrements({ wis: 12, vision: 240, hearing: 120 })).toEqual({ visual: 240, hearing: 120, blinded: false });
	});

	it("shrinks with the light, weather and noise", () => {
		const conditions = senseConditions({ weather: { fog: "dense" }, noise: "moderate" });
		expect(senseIncrements({ wis: 12, light: -30, conditions })).toEqual({ visual: 50, hearing: 55, blinded: false });
	});

	it("reaches nothing at 0 ft. or less, blinds below 0 ft., and has no visual increment in pitch black (p353 *; M115)", () => {
		const conditions = senseConditions({ weather: { storm: "hurricane" } });
		// 60 ft. − 80 ft. is below 0: blinded until it improves.
		expect(senseIncrements({ wis: 6, conditions })).toEqual({ visual: 0, hearing: 0, blinded: true });
		// 80 ft. − 80 ft. is 0, which reaches nothing but doesn't blind.
		expect(senseIncrements({ wis: 8, conditions }).blinded).toBe(false);
		// Pitch black leaves no increment at all; its own row's −8 and +8 cover it, not blinded's.
		expect(senseIncrements({ wis: 12, light: null })).toMatchObject({ visual: null, blinded: false });
	});

	it("takes −2 an increment past the first, out to 10", () => {
		expect(senseRange(100, 120)).toEqual({ penalty: 0, increments: 1, out: false });
		expect(senseRange(250, 120)).toEqual({ penalty: -4, increments: 3, out: false });
		expect(senseRange(1200, 120)).toEqual({ penalty: -18, increments: 10, out: false });
		expect(senseRange(1201, 120)).toEqual({ penalty: -18, increments: 11, out: true });
		expect(senseRange(null, 120).penalty).toBe(0);
	});
});

describe("Vision and Hearing checks (p352–353)", () => {
	const rain = senseConditions({ weather: { precipitation: "moderate" }, noise: "heavy" });

	it("gives a Vision check the vision side and a Hearing check the hearing side", () => {
		expect(senseCheck({ tags: ["VIS"], conditions: rain })).toEqual({ modifier: -2, out: false, sense: "vision" });
		expect(senseCheck({ tags: ["HER"], conditions: rain })).toEqual({ modifier: -4, out: false, sense: "hearing" });
		expect(senseCheck({ tags: ["INT"], conditions: rain })).toEqual({ modifier: 0, out: false, sense: null });
	});

	it("adds the light to the vision side", () => {
		expect(senseCheck({ tags: ["VIS"], conditions: rain, light: -4 }).modifier).toBe(-6);
	});

	it("adds the distance in the roller's own increments", () => {
		const increments = { visual: 120, hearing: 60 };
		expect(senseCheck({ tags: ["VIS"], conditions: senseConditions(), increments, feet: 300 }).modifier).toBe(-4);
		expect(senseCheck({ tags: ["HER"], conditions: senseConditions(), increments, feet: 300 }).modifier).toBe(-8);
	});

	it("lets a check with both tags use the better sense", () => {
		const increments = { visual: 120, hearing: 60 };
		expect(senseCheck({ tags: ["VIS", "HER"], conditions: senseConditions(), increments, feet: 300 })).toEqual({ modifier: -4, out: false, sense: "vision" });
		// In pitch black the ears do better.
		expect(senseCheck({ tags: ["VIS", "HER"], conditions: senseConditions(), increments, feet: 50, light: -8 })).toMatchObject({ modifier: 0, sense: "hearing" });
	});

	it("is out of reach only when every sense the check uses is", () => {
		const increments = { visual: 120, hearing: 60 };
		expect(senseCheck({ tags: ["VIS", "HER"], conditions: senseConditions(), increments, feet: 900 })).toMatchObject({ out: false, sense: "vision" });
		expect(senseCheck({ tags: ["VIS", "HER"], conditions: senseConditions(), increments, feet: 1500 })).toMatchObject({ out: true });
	});

	it("leaves pitch black's missing visual increment to the light's penalty", () => {
		expect(senseCheck({ tags: ["VIS"], conditions: senseConditions(), increments: { visual: null, hearing: 60 }, feet: 500, light: -8 })).toEqual({ modifier: -8, out: false, sense: "vision" });
	});

	it("reaches no one some way off with a sense shrunk to nothing, and uses the other", () => {
		const blizzard = senseConditions({ weather: { storm: "blizzard" } });
		const increments = senseIncrements({ wis: 8, light: -30, conditions: blizzard });
		expect(increments.visual).toBe(0);
		expect(senseCheck({ tags: ["VIS"], conditions: blizzard, increments, feet: 2000 })).toMatchObject({ out: true });
		expect(senseCheck({ tags: ["VIS", "HER"], conditions: blizzard, increments, feet: 100 })).toEqual({ modifier: -4, out: false, sense: "hearing" });
		expect(senseCheck({ tags: ["VIS"], conditions: blizzard, increments })).toMatchObject({ out: false, modifier: -6 });
	});
});
