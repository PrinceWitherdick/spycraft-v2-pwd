import { describe, expect, it } from "vitest";
import {
	NATURES_FURY,
	TORNADO,
	WIND,
	WIND_DIRECTIONS,
	furyAsksFall,
	furyClock,
	furyClockDue,
	furyIntensity,
	furyOutcome,
	furyWeather,
	pushedBy,
	quakeAdds,
	responsibilityLeaves,
	responsibilityUntil,
	runawayHits,
	volcanicBomb,
	rolledWindDirection,
	windAngle,
	windArrowShown,
	windAttack,
	windFireSave,
	windHeading,
	windSlows
} from "../../module/rules/events.js";
import { NATURE_CONTAGIONS, contagion } from "../../module/rules/contagions.js";
import { collisionDamage } from "../../module/rules/collisions.js";
import { errandFits, errandLimit, mountCapacity, mountHolds } from "../../module/rules/npc-qualities.js";
import { campaignEffects, wireFuFalls } from "../../module/rules/campaign-qualities.js";
import { joinOffered } from "../../module/rules/disposition.js";
import { HAZARD_WEATHER } from "../../module/rules/vehicles.js";
import { conditionModifiers } from "../../module/rules/conditions.js";

describe("Nature's Fury's weather (Table 7.3, p403–404; M144)", () => {
	it("sets the scene's weather groups for fog, rain or snow, storms and wind", () => {
		expect(furyWeather(furyIntensity("fog", "dense"))).toEqual({ fog: "dense" });
		expect(furyWeather(furyIntensity("rainSnow", "heavy"))).toEqual({ precipitation: "heavy" });
		expect(furyWeather(furyIntensity("rainSnow", "storm"))).toEqual({ storm: "thunderstorm" });
		expect(furyWeather(furyIntensity("rainSnow", "storm"), { snow: true })).toEqual({ storm: "snowstorm" });
		expect(furyWeather(furyIntensity("rainSnow", "hurricane"))).toEqual({ storm: "hurricane", wind: "severe" });
		expect(furyWeather(furyIntensity("rainSnow", "blizzard"))).toEqual({ storm: "blizzard", wind: "strong" });
		expect(furyWeather(furyIntensity("wind", "dustStorm"))).toEqual({ storm: "dustStorm", wind: "severe" });
		expect(furyWeather(furyIntensity("wind", "tornado"))).toEqual({ wind: "tornado" });
		expect(furyWeather(furyIntensity("earthquake", "major"))).toEqual({});
	});

	it("sets only levels Table 5.14's weather flags know", () => {
		for (const rows of Object.values(NATURES_FURY)) {
			for (const row of rows) {
				for (const [group, level] of Object.entries(furyWeather(row, { snow: true }))) expect(HAZARD_WEATHER[group].levels, `${row.key} ${group}`).toHaveProperty(level);
			}
		}
	});

	it("asks rain or snow only for rain or snow that sets the sky, never for a blizzard", () => {
		expect(furyAsksFall("rainSnow", furyIntensity("rainSnow", "light"))).toBe(true);
		expect(furyAsksFall("rainSnow", furyIntensity("rainSnow", "blizzard"))).toBe(false);
		expect(furyAsksFall("rainSnow", furyIntensity("rainSnow", "flashFlood"))).toBe(false);
		expect(furyAsksFall("wind", furyIntensity("wind", "strong"))).toBe(false);
	});

	it("ends after its rolled duration, and turns halfway once", () => {
		const clock = furyClock({ start: 1000, count: 3, unit: "hour" });
		expect(clock).toEqual({ start: 1000, halfway: 1000 + 5400, ends: 1000 + 10800 });
		expect(furyClockDue(clock, 2000)).toEqual({ halfway: false, ended: false });
		expect(furyClockDue(clock, 6400)).toEqual({ halfway: true, ended: false });
		expect(furyClockDue({ ...clock, halfwayDone: true }, 6400)).toEqual({ halfway: false, ended: false });
		expect(furyClockDue(clock, 11800, false)).toEqual({ halfway: false, ended: true });
		expect(furyClock({ start: 0, count: 7, unit: "minute" }).halfway).toBe(210);
	});
});

describe("the wind (Table 7.3, p404; M144)", () => {
	it("costs hurled attacks, then other ranged ones, and never melee", () => {
		expect(windAttack("light", { ranged: true, hurled: true })).toEqual({ modifier: -2, barred: false });
		expect(windAttack("light", { ranged: true, hurled: false })).toEqual({ modifier: 0, barred: false });
		expect(windAttack("strong", { ranged: true, hurled: false })).toEqual({ modifier: -2, barred: false });
		expect(windAttack("severe", { ranged: true, hurled: true })).toEqual({ modifier: -8, barred: false });
		expect(windAttack("severe", { ranged: false, hurled: false })).toEqual({ modifier: 0, barred: false });
		expect(windAttack("", { ranged: true, hurled: true })).toEqual({ modifier: 0, barred: false });
	});

	it("makes hurled attacks impossible in a tornado, and other ranged ones −8", () => {
		expect(windAttack("tornado", { ranged: true, hurled: true }).barred).toBe(true);
		expect(windAttack("tornado", { ranged: true, hurled: false })).toEqual({ modifier: -8, barred: false });
	});

	it("slows by 5, 10 and 15 ft., and a tornado leaves only the bonus step", () => {
		expect(["light", "moderate", "strong", "severe"].map(windSlows)).toEqual([0, 5, 10, 15]);
		expect(windSlows("tornado")).toBe(Infinity);
		expect(windSlows("")).toBe(0);
	});

	it("costs the saves that stop a fire spreading 2 a level", () => {
		expect(["light", "moderate", "strong", "severe"].map(windFireSave)).toEqual([-2, -4, -6, -8]);
		expect(WIND.tornado.fire).toBe(0);
	});
});

describe("the wind's direction (p297, p403–404; M144)", () => {
	it("names the eight compass points as canvas angles, north at the top", () => {
		expect(WIND_DIRECTIONS).toEqual(["n", "ne", "e", "se", "s", "sw", "w", "nw"]);
		expect(WIND_DIRECTIONS.map(windAngle)).toEqual([270, 315, 0, 45, 90, 135, 180, 225]);
		expect(windAngle("")).toBe(null);
		expect(windAngle("up")).toBe(null);
	});

	it("rolls a direction on a d8, 1 north and on clockwise", () => {
		expect([1, 2, 3, 4, 5, 6, 7, 8].map(rolledWindDirection)).toEqual(WIND_DIRECTIONS);
	});

	it("shows the arrow from a moderate wind up, the first that slows anyone", () => {
		expect(["light", "moderate", "strong", "severe", "tornado"].map(windArrowShown)).toEqual([false, true, true, true, true]);
		expect(windArrowShown("")).toBe(false);
	});

	it("heads a sailing vehicle with, across or against the wind by the way it travels (p297)", () => {
		// The wind blows east (0°).
		expect(windHeading(0, 0)).toBe("with");
		expect(windHeading(0, 45)).toBe("with");
		expect(windHeading(0, -45)).toBe("with");
		expect(windHeading(0, 90)).toBe("across");
		expect(windHeading(0, 270)).toBe("across");
		expect(windHeading(0, 135)).toBe("against");
		expect(windHeading(0, 180)).toBe("against");
		// Angles past a full turn read the same.
		expect(windHeading(270, -90)).toBe("with");
		expect(windHeading(315, 135)).toBe("against");
	});
});

describe("Nature's Fury's other pieces (Table 7.3, p403–404; M144)", () => {
	it("blows a strong wind's failed save 1d6 × 5 ft. at 1d6 a 10 ft., a severe one's × 10, a flood's 3d6 × 10 at 1d6 a 30 ft.", () => {
		expect(pushedBy(furyIntensity("wind", "strong").push, 3)).toEqual({ feet: 15, dice: 1 });
		expect(pushedBy(furyIntensity("wind", "severe").push, 3)).toEqual({ feet: 30, dice: 3 });
		expect(pushedBy(furyIntensity("rainSnow", "flashFlood").push, 10)).toEqual({ feet: 100, dice: 3 });
		expect(furyIntensity("rainSnow", "hurricane").push).toEqual(furyIntensity("wind", "severe").push);
		expect(furyIntensity("rainSnow", "blizzard").save).toEqual({ key: "fortitude", dc: 15 });
	});

	it("strikes 4d10+20 electrical and fire on a near or direct strike, sprawling on a direct one", () => {
		expect(furyIntensity("lightning", "near").strike).toEqual({ formula: "4d10 + 20", types: ["electrical", "fire"] });
		expect(furyIntensity("lightning", "direct").strike.sprawls).toBe(true);
		expect(furyIntensity("lightning", "local").strike).toBeUndefined();
	});

	it("drops a volcanic bomb of 1d10 fire and stress a die the eruption costs", () => {
		expect(volcanicBomb(furyIntensity("volcano", "gentle").bomb)).toEqual({ dice: 1, formula: "1d10", types: ["fire", "stress"] });
		expect(volcanicBomb(furyIntensity("volcano", "major").bomb).formula).toBe("4d10");
	});

	it("makes volcanic gas a contagion: 1d4 rounds, DC 15, 1d2 Con and fatigued; then 1d4 minutes, DC 20, 1d4 Con", () => {
		const gas = contagion(furyIntensity("volcano", "poisonGas").contagion);
		expect(gas).toBe(NATURE_CONTAGIONS["nature.volcanicGas"]);
		expect(gas.primary.onset).toEqual({ formula: "1d4", unit: "round" });
		expect(gas.primary.dc).toBe(15);
		expect(gas.primary.effect.attributes).toEqual([{ attribute: "con", amount: "1d2", permanent: "none" }]);
		expect(gas.primary.effect.conditions.map((entry) => entry.id)).toEqual(["fatigued"]);
		expect(gas.secondary.onset).toEqual({ formula: "1d4", unit: "minute" });
		expect(gas.secondary.dc).toBe(20);
		expect(gas.secondary.effect.attributes[0].amount).toBe("1d4");
	});

	it("exposes a flash freeze's characters to the cold", () => {
		expect(contagion(furyIntensity("rainSnow", "flashFreeze").contagion)?.key).toBe("cold");
	});

	it("pulls a tornado's failed save in for 2d6 rounds at 1d10 a round, then throws them from 2d20+20 ft.", () => {
		expect(furyIntensity("wind", "tornado").tornado).toBe(true);
		expect(TORNADO).toMatchObject({ reach: 100, rounds: "2d6", damage: "1d10", miles: "1d4", height: "2d20 + 20" });
		expect(furyOutcome(furyIntensity("wind", "tornado"), false)).toEqual({ damage: false, half: false, condition: false });
	});

	it("holds an earthquake's penalty on attacks and Dex-based checks as a status", () => {
		expect(quakeAdds(furyIntensity("earthquake", "moderate").penalty)).toEqual({ attack: -6, skillAttributes: { dex: -6 } });
		const mods = conditionModifiers(["quaking"], [quakeAdds(-4)]);
		expect(mods.attack).toBe(-4);
		expect(furyIntensity("earthquake", "tremor").each).toBeUndefined();
		expect(furyIntensity("earthquake", "minor").each).toBe(true);
	});
});

describe("a runaway vehicle (Table 7.2, p402; Q13; M144)", () => {
	it("hits as a ram: the d20 and the grade's bonus against Defense, a natural 1 missing", () => {
		expect(runawayHits({ natural: 10, total: 16, defense: 15 })).toBe(true);
		expect(runawayHits({ natural: 10, total: 14, defense: 15 })).toBe(false);
		expect(runawayHits({ natural: 1, total: 30, defense: 15 })).toBe(false);
	});

	it("deals the vehicle's collision damage (Table 5.6, p337)", () => {
		expect(collisionDamage({ size: "L", mph: 30 })).toEqual({ formula: "3d6", types: ["collision"], ap: 4, takedown: true });
	});
});

describe("a Responsibility's scenes (p402; M144)", () => {
	it("lingers a scene a die, counting the one it arrives in", () => {
		expect(responsibilityUntil(4, 1)).toBe(4);
		expect(responsibilityUntil(4, 3)).toBe(6);
		expect(responsibilityUntil(4, 0)).toBe(4);
		expect(responsibilityLeaves({ untilScene: 6 }, 5)).toBe(false);
		expect(responsibilityLeaves({ untilScene: 6 }, 6)).toBe(true);
	});
});

describe("joining a fight (p459; M144)", () => {
	it("offers the roll to NPCs out of it who can see or hear it, never to villains or the fallen", () => {
		expect(joinOffered({ fighting: false, immune: false, out: false })).toBe(true);
		expect(joinOffered({ fighting: true, immune: false, out: false })).toBe(false);
		expect(joinOffered({ fighting: false, immune: true, out: false })).toBe(false);
		expect(joinOffered({ fighting: false, immune: false, out: true })).toBe(false);
		expect(joinOffered({ fighting: false, immune: false, out: false, perceives: false })).toBe(false);
	});
});

describe("wire fu (p410; M144)", () => {
	it("lets player and special characters move freely, and asks about a fall from a move ending in the air", () => {
		expect(campaignEffects(["wireFu"]).freeMovement).toBe(true);
		expect(campaignEffects([]).freeMovement).toBe(false);
		expect(wireFuFalls({ freeMovement: true, eligible: true, elevation: 20 })).toBe(true);
		expect(wireFuFalls({ freeMovement: true, eligible: true, elevation: 0 })).toBe(false);
		expect(wireFuFalls({ freeMovement: true, eligible: false, elevation: 20 })).toBe(false);
		expect(wireFuFalls({ freeMovement: true, eligible: true, elevation: 20, flightSpeed: 40 })).toBe(false);
		expect(wireFuFalls({ freeMovement: false, eligible: true, elevation: 20 })).toBe(false);
		// Along a roof at the height the move started from: nothing new to ask.
		expect(wireFuFalls({ freeMovement: true, eligible: true, elevation: 20, from: 20 })).toBe(false);
		expect(wireFuFalls({ freeMovement: true, eligible: true, elevation: 20, from: 0 })).toBe(true);
		expect(wireFuFalls({ freeMovement: true, eligible: true, elevation: 10, from: 20 })).toBe(true);
	});
});

describe("mounts and trained animals (p448–452; M144)", () => {
	it("carries 2 riders a Size smaller, 4 two smaller, 8 three smaller", () => {
		expect(mountCapacity("L", "M")).toBe(2);
		expect(mountCapacity("H", "M")).toBe(4);
		expect(mountCapacity("G", "M")).toBe(8);
		expect(mountCapacity("M", "M")).toBe(0);
		expect(mountCapacity("M", "L")).toBe(0);
	});

	it("shares a mount's back among riders of mixed Sizes", () => {
		expect(mountHolds("L", ["M", "M"])).toBe(true);
		expect(mountHolds("L", ["M", "M", "M"])).toBe(false);
		expect(mountHolds("L", ["M", "S", "S"])).toBe(true);
		expect(mountHolds("L", ["M", "S", "S", "S"])).toBe(false);
		expect(mountHolds("M", ["M"])).toBe(false);
		expect(mountHolds("L", [])).toBe(true);
	});

	it("carries or fetches nothing bigger than its Size less 2", () => {
		expect(errandLimit("M")).toBe("T");
		expect(errandFits("M", "T")).toBe(true);
		expect(errandFits("M", "S")).toBe(false);
		expect(errandFits("L", "S")).toBe(true);
		expect(errandFits("M", "")).toBe(true);
		expect(errandLimit("F")).toBe(null);
		expect(errandFits("D", "N")).toBe(true);
		expect(errandFits("F", "N")).toBe(false);
	});
});

describe("extended training and fleet (p449, p455, p458; M144)", () => {
	it("counts a proficiency and a Drive focus together as one application", async () => {
		const { extendedTrainingRank } = await import("../../module/rules/npc-qualities.js");
		expect(extendedTrainingRank("Hurled, Rotor-Wing Air Vehicles")).toBe(1);
		expect(extendedTrainingRank("Explosives, Hurled, Motor-Powered Water Vehicles, Rotor-Wing Air Vehicles")).toBe(2);
		expect(extendedTrainingRank("Handgun, Rifle, Standard Ground Vehicles")).toBe(2);
		expect(extendedTrainingRank("")).toBe(1);
	});

	it("reads a sample's extended training at that rank", async () => {
		const { parseStatBlock } = await import("../../module/rules/stat-block.js");
		const npc = parseStatBlock("Smoke Commando (Standard NPC — 30 XP): Init III; Atk III; Def III; Resilience III; Damage Save: III; Competence III; Skills: Notice III; Qualities: extended training (Explosives, Hurled, Motor-Powered Water Vehicles, Rotor-Wing Air Vehicles).");
		expect(npc.qualities.find((entry) => entry.key === "extendedTraining")?.rank).toBe(2);
	});

	it("lets fleet add up to 60 ft., so the race horse's +50 ft. stands with no warning", async () => {
		const { NPC_QUALITIES, qualityEffects, qualityWarnings } = await import("../../module/rules/npc-qualities.js");
		expect(NPC_QUALITIES.fleet.max).toBe(6);
		expect(qualityEffects([{ key: "fleet", rank: 5, choice: "" }]).speed).toBe(80);
		const warnings = qualityWarnings([{ key: "fleet", rank: 5, choice: "" }], { category: "animal", keys: new Set(["fleet"]) });
		expect(warnings.some((warning) => warning.key === "overMax")).toBe(false);
	});
});
