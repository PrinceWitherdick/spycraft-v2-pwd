import { describe, expect, it } from "vitest";
import { DISTURBING, fixationMissed, invisibleRevealed, rageMissed } from "../../module/rules/condition-play.js";
import {
	BURIED,
	CALMED_BY,
	CALMING_TAGS,
	OUT_OF_SIGHT,
	SCENE_ENDS,
	buriedAirMinutes,
	calmingCheck,
	convertsToSubdual,
	invisibleHides,
	rageAttackProblem,
	rageTargets,
	sightCount
} from "../../module/rules/condition-play.js";
import { actionBarred, checkConditions, conditionModifiers } from "../../module/rules/conditions.js";

describe("conditions that bar checks (p343–344)", () => {
	const blocked = (statuses, check) => checkConditions(conditionModifiers(statuses), check).blocked;

	it("bars Language checks while mute", () => {
		expect(blocked(["mute"], { attribute: "cha", tags: ["LNG"] })).toBe(true);
		expect(blocked(["mute"], { attribute: "cha", tags: ["DSP"] })).toBe(false);
	});

	it("bars Concentration checks while nauseated", () => {
		expect(blocked(["nauseated"], { attribute: "int", tags: ["CNC", "VIS"] })).toBe(true);
		expect(blocked(["nauseated"], { attribute: "int", tags: ["VIS"] })).toBe(false);
	});

	it("bars Tumble, Concentration and Language checks while enraged, and frenzied too", () => {
		for (const status of ["enraged", "frenzied"]) {
			expect(blocked([status], { attribute: "dex", check: "tumble" })).toBe(true);
			expect(blocked([status], { attribute: "int", tags: ["CNC"] })).toBe(true);
			expect(blocked([status], { attribute: "cha", tags: ["LNG"] })).toBe(true);
			expect(blocked([status], { attribute: "str", check: "jump" })).toBe(false);
		}
	});

	it("bars Jump and Tumble checks while entangled, and so while bound", () => {
		for (const status of ["entangled", "bound"]) {
			expect(blocked([status], { attribute: "str", check: "jump" })).toBe(true);
			expect(blocked([status], { attribute: "dex", check: "tumble" })).toBe(true);
		}
		expect(blocked(["sickened"], { attribute: "dex", check: "tumble" })).toBe(false);
	});
});

describe("conditions that bar actions (p343)", () => {
	const barred = (statuses, action) => actionBarred(conditionModifiers(statuses), action);

	it("keeps an enraged character from Regroup, Refresh and Withdraw (Fight Defensively is the attack's to refuse)", () => {
		for (const action of ["regroup", "refresh", "withdraw"]) expect(barred(["frenzied"], action)).toBe(true);
		expect(rageAttackProblem({ trick: "fightDefensively" })).toBe("rageDefensive");
		expect(barred(["enraged"], "totalDefense")).toBe(false);
	});

	it("keeps an entangled character from Refresh and Regroup but not Withdraw", () => {
		expect(barred(["entangled"], "refresh")).toBe(true);
		expect(barred(["entangled"], "regroup")).toBe(true);
		expect(barred(["entangled"], "withdraw")).toBe(false);
	});

	it("allows a nauseated character 1 final attack a round, and others any number", () => {
		expect(conditionModifiers(["nauseated"]).finalAttacks).toBe(1);
		expect(conditionModifiers(["sickened"]).finalAttacks).toBe(Infinity);
	});

	it("empties stunned and terrified characters' hands", () => {
		expect(conditionModifiers(["stunned"]).noHold).toBe(true);
		expect(conditionModifiers(["terrified"]).noHold).toBe(true);
		expect(conditionModifiers(["frightened"]).noHold).toBe(false);
	});

	it("names the rage, frenzied over enraged", () => {
		expect(conditionModifiers(["enraged"]).rage).toBe("opponent");
		expect(conditionModifiers(["frenzied"]).rage).toBe("character");
		expect(conditionModifiers(["sickened"]).rage).toBe(null);
	});
});

describe("calmingCheck (p343–344)", () => {
	it("calms an enraged character with Tactics (Cha) at DC 20, a frenzied one at 30", () => {
		expect(calmingCheck("enraged", ["enraged"])).toEqual({ kind: "enraged", skill: "tactics", attribute: "cha", time: "round", dc: 20, ends: ["enraged", "frenzied"] });
		expect(calmingCheck("enraged", ["enraged", "frenzied"]).dc).toBe(30);
		expect(calmingCheck("enraged", ["frenzied"]).dc).toBe(30);
	});

	it("distracts a fixated character at DC 30, and pacifies a frightened or terrified one with 1-minute Impress (Cha) at 20", () => {
		expect(calmingCheck("fixated", ["fixated"])).toMatchObject({ skill: "tactics", dc: 30 });
		expect(calmingCheck("frightened", ["terrified"])).toMatchObject({ skill: "impress", time: "minute", dc: 20, ends: ["frightened", "terrified"] });
	});

	it("gives nothing once the condition has gone", () => {
		expect(calmingCheck("enraged", ["frightened"])).toBe(null);
		expect(calmingCheck("nonsense", ["enraged"])).toBe(null);
	});

	it("carries the Disposition, Hearing and Language tags, and maps each status to its check", () => {
		expect(CALMING_TAGS).toEqual(["DSP", "HER", "LNG"]);
		expect(CALMED_BY).toEqual({ enraged: "enraged", frenzied: "enraged", fixated: "fixated", frightened: "frightened", terrified: "frightened" });
	});
});

describe("endings", () => {
	it("ends the rages, fixation and fear with the scene (p343–344)", () => {
		expect(SCENE_ENDS).toEqual(["enraged", "frenzied", "fixated", "frightened", "terrified"]);
	});

	it("knocks out an enraged character after 5 rounds with no opponent in sight, and ends fixation after 5 and fear after 10", () => {
		expect(OUT_OF_SIGHT.enraged).toMatchObject({ rounds: 5, of: "opponent", then: ["unconscious"] });
		expect(OUT_OF_SIGHT.fixated).toMatchObject({ rounds: 5, of: "source", then: [] });
		expect(OUT_OF_SIGHT.frightened).toMatchObject({ rounds: 10, of: "source", ends: ["frightened", "terrified"] });
	});

	it("counts rounds in a row, starting again on sight", () => {
		expect(sightCount(3, false, 5)).toEqual({ count: 4, over: false });
		expect(sightCount(4, false, 5)).toEqual({ count: 5, over: true });
		expect(sightCount(4, true, 5)).toEqual({ count: 0, over: false });
		expect(sightCount(undefined, false, 5)).toEqual({ count: 1, over: false });
	});
});

describe("rage targets and attacks (p343–344)", () => {
	const people = [
		{ id: "near-friend", distance: 5, opponent: false, ignored: false },
		{ id: "asleep", distance: 5, opponent: true, ignored: true },
		{ id: "a", distance: 10, opponent: true, ignored: false },
		{ id: "b", distance: 10, opponent: true, ignored: false },
		{ id: "far", distance: 30, opponent: true, ignored: false },
		{ id: "unmeasured", distance: null, opponent: true, ignored: false }
	];

	it("lets an enraged character attack only the nearest opponents it doesn't ignore", () => {
		expect(rageTargets(people, "opponent")).toEqual(new Set(["a", "b"]));
	});

	it("lets a frenzied one attack only the nearest character, friend or foe", () => {
		expect(rageTargets(people, "character")).toEqual(new Set(["near-friend"]));
	});

	it("says nothing when no one can be measured", () => {
		expect(rageTargets([{ id: "x", distance: null, opponent: true, ignored: false }], "opponent")).toBe(null);
		expect(rageTargets([], "opponent")).toBe(null);
	});

	it("refuses subdual damage, Fight Defensively and a tradeoff's penalty", () => {
		expect(rageAttackProblem({ subdual: true })).toBe("rageSubdual");
		expect(rageAttackProblem({ trick: "fightDefensively" })).toBe("rageDefensive");
		expect(rageAttackProblem({ penalty: true })).toBe("ragePenalty");
		expect(rageAttackProblem({ trick: "burst" })).toBe(null);
	});

	it("tells an attack that turns lethal damage to subdual", () => {
		expect(convertsToSubdual({ action: "pummel" })).toBe(true);
		expect(convertsToSubdual({ action: "standardAttack", command: "subdue" })).toBe(true);
		expect(convertsToSubdual({ action: "standardAttack", convert: true, types: ["lethal"] })).toBe(true);
		// Switching a subdual weapon makes it lethal, which the rage allows.
		expect(convertsToSubdual({ action: "standardAttack", convert: true, types: ["subdual"] })).toBe(false);
		expect(convertsToSubdual({ action: "standardAttack" })).toBe(false);
	});
});

describe("invisible and buried (p342, p344)", () => {
	it("hides an invisible character whose last action was a move of 5 ft. or more", () => {
		expect(invisibleHides({ movedLast: true, feet: 5 })).toBe(true);
		expect(invisibleHides({ movedLast: true, feet: 0 })).toBe(false);
		expect(invisibleHides({ movedLast: false, feet: 30 })).toBe(false);
		expect(invisibleHides({ movedLast: true, feet: null })).toBe(false);
		expect(invisibleHides({ movedLast: true, feet: 1.5, step: 1.5 })).toBe(true);
	});

	it("gives a buried character 2 × Con minutes of air, and −8 to free themselves", () => {
		expect(buriedAirMinutes(12)).toBe(24);
		expect(buriedAirMinutes(0)).toBe(0);
		expect(BURIED.freeSelf).toBe(-8);
	});
});

describe("enraged and fixated compulsions (p343–344; M142)", () => {
	it("asks an enraged character for an attack, or a Run toward the nearest opponent", () => {
		expect(rageMissed({ attacked: true, moveKind: "none" })).toBe(false);
		expect(rageMissed({ attacked: false, moveKind: "full" })).toBe(false);
		expect(rageMissed({ attacked: false, moveKind: "half" })).toBe(true);
		expect(rageMissed({ attacked: false, moveKind: "none" })).toBe(true);
	});

	it("asks a fixated character for a Standard Move toward the source", () => {
		expect(fixationMissed({ moveKind: "half", closer: true })).toBe(false);
		// A move the map can't judge counts.
		expect(fixationMissed({ moveKind: "half", closer: null })).toBe(false);
		expect(fixationMissed({ moveKind: "full", closer: false })).toBe(true);
		expect(fixationMissed({ moveKind: "none" })).toBe(true);
	});
});

describe("invisibility disturbed (p344; M142)", () => {
	it("is lost moving more than 5 ft. through moderate or heavier rain or snowfall", () => {
		expect(invisibleRevealed({ feet: 10, weather: { precipitation: "moderate" } })).toBe(true);
		expect(invisibleRevealed({ feet: 10, weather: { precipitation: "heavy" } })).toBe(true);
		expect(invisibleRevealed({ feet: 10, weather: { precipitation: "light" } })).toBe(false);
		expect(invisibleRevealed({ feet: 10, weather: { storm: "thunderstorm" } })).toBe(true);
		expect(invisibleRevealed({ feet: 10, weather: { storm: "dustStorm" } })).toBe(false);
		expect(invisibleRevealed({ feet: 5, weather: { precipitation: "heavy" } })).toBe(false);
	});

	it("is lost through more than 2 ft. of snow, not mud or water", () => {
		expect(DISTURBING.surfaces).toEqual(["snowDeep"]);
		expect(invisibleRevealed({ feet: 10, surfaces: ["snowDeep"] })).toBe(true);
		expect(invisibleRevealed({ feet: 10, surfaces: ["snowShallow", "mudKnee", "waterWaist"] })).toBe(false);
	});
});
