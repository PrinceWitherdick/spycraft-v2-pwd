import { describe, expect, it } from "vitest";
import {
	EXPOSURE,
	OBJECTIVE_TYPES,
	accomplishmentDc,
	pushLimit,
	attackInfraction,
	briefedObjectives,
	characterXp,
	complicationXp,
	crossroadsBenefits,
	drawInfraction,
	emptyMission,
	exposureInPlay,
	exposurePenalty,
	failedObjectiveInfraction,
	gearRestrictionEffects,
	inLastScene,
	liquidationTarget,
	missionScene,
	missionXp,
	normalizeMission,
	scriptedXp,
	standing,
	standingReward,
	standingWorsened,
	subplotCounts
} from "../../module/rules/mission.js";

describe("subplotCounts (p55)", () => {
	const subplots = [
		{ name: "Find my brother", completed: false },
		{ name: "", completed: false },
		{ name: "Clear my name", completed: true, awarded: false },
		{ name: "Old debt", completed: true, awarded: true }
	];

	it("counts open Subplots as active and unpaid completed ones as completed this mission", () => {
		expect(subplotCounts(subplots)).toMatchObject({ active: 1, completed: 1 });
		expect(subplotCounts(undefined)).toEqual({ active: 0, completed: 0, raised: { active: 0, completed: 0 } });
	});

	it("takes a number the GC typed instead", () => {
		expect(subplotCounts(subplots, { active: 0, completed: null })).toMatchObject({ active: 0, completed: 1 });
		expect(subplotCounts(subplots, { completed: 2 })).toMatchObject({ active: 1, completed: 2 });
	});

	it("leaves out Subplots the GC didn't activate, and failed ones (p55–61)", () => {
		const list = [...subplots, { name: "Stalker", active: false }, { name: "Truce", completed: true, failed: true }];
		expect(subplotCounts(list)).toMatchObject({ active: 1, completed: 1 });
	});

	it("adds up how far each Subplot's own Threat Level stands above the mission's", () => {
		const list = [{ name: "Nemesis", raise: 2 }, { name: "Crossroads", raise: 3 }, { name: "Won", completed: true, raise: 1 }];
		expect(subplotCounts(list).raised).toEqual({ active: 5, completed: 1 });
		expect(subplotCounts(list, { active: 1 }).raised).toEqual({ active: 0, completed: 1 });
	});

	it("pays a raised Subplot at its own Threat Level", () => {
		const subplotsXp = characterXp({ base: 0, careerLevel: 4, threatLevel: 4, subplots: { active: 1, completed: 1, raised: { active: 2, completed: 0 } } }).subplots;
		expect(subplotsXp).toBe(25 * 6 + 100 * 4);
	});
});

describe("objectives and complications (p433–441)", () => {
	it("lists Table 7.6's twenty objective types", () => {
		expect(OBJECTIVE_TYPES).toHaveLength(20);
	});

	it("prices scripted critical objectives and dramatic scenes", () => {
		expect(scriptedXp("criticalObjectives", 0)).toBe(-50);
		expect(scriptedXp("criticalObjectives", 1)).toBe(0);
		expect(scriptedXp("criticalObjectives", 3)).toBe(50);
		expect(scriptedXp("dramaticScenes", 0)).toBe(-50);
		expect(scriptedXp("dramaticScenes", 1)).toBe(0);
		expect(scriptedXp("dramaticScenes", 2)).toBe(100);
	});

	it("halves ignored complications, rounding up", () => {
		expect(complicationXp(75, true)).toBe(38);
		expect(complicationXp(75, false)).toBe(75);
		expect(complicationXp(-50, true)).toBe(-50);
	});
});

describe("missionXp", () => {
	const mission = {
		scenes: 3,
		npcs: [{ xp: 132, scene: 1 }, { xp: 60, scene: 3 }],
		objectives: [
			{ type: "infiltrate", grade: 3, scene: 1, critical: true },
			{ type: "investigate", grade: 2, scene: 2 },
			{ type: "neutralize", grade: 5, scene: 3, critical: true }
		],
		dramaticScenes: 2,
		exposure: ["honorCode", "noise", "anonymity"],
		gearRestrictions: [{ key: "onePickGc" }],
		security: [{ key: "maglock", pr: 3, scene: 1 }, { key: "videoCamera", pr: 2, scene: 1, ignored: true }],
		timeLimit: { scene: 2 },
		qualitiesXp: 75,
		bundle: { calibers: [3, 2], commonItems: 4 }
	};

	it("adds up NPCs, objectives, complications and the bundle", () => {
		const xp = missionXp(mission);
		expect(xp.npcs).toBe(192);
		expect(xp.objectives).toBe(250);
		expect(xp.complications).toEqual({
			criticalObjectives: 25,
			dramaticScenes: 100,
			exposure: 75,
			gear: 50,
			security: 21 + 6,
			timeLimit: 50,
			qualities: 75
		});
		expect(xp.bundle).toBe(-54);
		expect(xp.complicationTotal).toBe(402);
		expect(xp.total).toBe(192 + 250 + 402 - 54);
		expect(xp.scenes).toEqual({ 1: 132 + 75 + 27, 2: 50 + 50, 3: 60 + 125 });
		expect(xp.warnings.overScenes).toEqual([]);
	});

	it("flags a scene over 750", () => {
		const xp = missionXp({ npcs: [{ xp: 700, scene: 2 }], objectives: [{ grade: 3, scene: 2 }] });
		expect(xp.warnings.overScenes).toEqual([{ scene: 2, xp: 775 }]);
		// No critical objective takes 50 off; the free dramatic scene doesn't.
		expect(xp.total).toBe(725);
	});

	it("never goes below 0", () => {
		expect(missionXp({ bundle: { calibers: [5, 5], commonItems: 0 } }).total).toBe(0);
	});
});

describe("characterXp (p55, p99, p442)", () => {
	it("multiplies by the lower of Career Level and Threat Level", () => {
		expect(characterXp({ base: 500, careerLevel: 5, threatLevel: 8 }).total).toBe(2500);
		expect(characterXp({ base: 500, careerLevel: 13, threatLevel: 11 }).total).toBe(5500);
	});

	it("adds awarded dice before multiplying, up to 25 × Career Level", () => {
		const xp = characterXp({ base: 400, careerLevel: 2, threatLevel: 3, awardedDice: 5 });
		expect(xp.dice).toBe(50);
		expect(xp.total).toBe(900);
	});

	it("adds a Triumph's and a Title's share after, rounding up", () => {
		const xp = characterXp({ base: 333, careerLevel: 3, threatLevel: 3, triumph: true, crossroads: 0.05 });
		expect(xp.multiplied).toBe(999);
		expect(xp.bonus).toBe(150);
		expect(xp.total).toBe(1149);
	});

	it("adds Subplot XP at the Threat Level", () => {
		expect(characterXp({ base: 0, careerLevel: 4, threatLevel: 4, subplots: { active: 1, completed: 1 } }).subplots).toBe(500);
	});

	it("treats Level 0 as a multiplier of 1", () => {
		expect(characterXp({ base: 300, careerLevel: 0, threatLevel: 1 }).total).toBe(300);
	});
});

describe("Crossroads Titles (Table 1.16, p56)", () => {
	it("keeps the best of each column", () => {
		expect(crossroadsBenefits("")).toEqual({ xp: 0, dice: 0 });
		expect(crossroadsBenefits("seasoned")).toEqual({ xp: 0, dice: 1 });
		expect(crossroadsBenefits("weathered")).toEqual({ xp: 0.05, dice: 1 });
		expect(crossroadsBenefits("hardened")).toEqual({ xp: 0.05, dice: 2 });
		expect(crossroadsBenefits("crafty")).toEqual({ xp: 0.1, dice: 2 });
	});
});

describe("Reputation and Net Worth", () => {
	it("pays by Caliber, Threat Level shift and Accomplishment (Tables 7.5, 7.10, p148)", () => {
		expect(standingReward({ allegiance: "faction", caliber: 3 })).toMatchObject({ key: "reputation", total: 10 });
		expect(standingReward({ allegiance: "faction", caliber: 4, threatShift: -2, accomplishment: "threat" }).total).toBe(15);
		expect(standingReward({ allegiance: "freelance", caliber: 2, threatShift: 1, accomplishment: "error" })).toMatchObject({
			key: "netWorth", base: 250000, shift: 50000, accomplishment: -100000, total: 200000
		});
		expect(accomplishmentDc(6)).toBe(27);
	});

	it("scales Net Worth, not Reputation, by historical money (Table 7.4, p409)", () => {
		expect(standingReward({ allegiance: "freelance", caliber: 2, money: 0.25 })).toMatchObject({ base: 62500, total: 62500 });
		expect(standingReward({ allegiance: "faction", caliber: 2, money: 0.25 }).total).toBe(5);
		expect(exposurePenalty("noise", "recordedLocalNews", { money: 0.1 })).toEqual({ reputation: 4, netWorth: 20000 });
	});

	it("burns and targets characters (p442)", () => {
		expect(standing(0, "reputation")).toBe("good");
		expect(standing(-1, "reputation")).toBe("burned");
		expect(standing(-21, "reputation")).toBe("targeted");
		expect(standing(-1000001, "netWorth")).toBe("targeted");
		expect(liquidationTarget(1)).toBe(5);
		expect(liquidationTarget(3)).toBe(7);
	});

	it("tells when a standing falls (p442)", () => {
		expect(standingWorsened("good", "burned")).toBe(true);
		expect(standingWorsened("good", "targeted")).toBe(true);
		expect(standingWorsened("burned", "targeted")).toBe(true);
		expect(standingWorsened("burned", "burned")).toBe(false);
		expect(standingWorsened("targeted", "burned")).toBe(false);
		expect(standingWorsened("burned", "good")).toBe(false);
		expect(standingWorsened(undefined, "burned")).toBe(false);
	});

	it("prices exposure (Table 7.7)", () => {
		expect(exposurePenalty("noise", "recordedLocalNews")).toEqual({ reputation: 4, netWorth: 200000 });
		expect(exposurePenalty("honorCode", "harm", { honorExposure: 0.5 })).toEqual({ reputation: 3, netWorth: 150000 });
		expect(exposurePenalty("honorCode", "theft", { honorExposure: 2 })).toEqual({ reputation: 4, netWorth: 200000 });
		expect(exposurePenalty("anonymity", "identified10", { preventing: true })).toEqual({ reputation: 1, netWorth: 50000 });
		expect(exposurePenalty("noise", "nothing")).toBeNull();
		for (const [group, { infractions }] of Object.entries(EXPOSURE)) {
			for (const [key, [reputation, netWorth]] of Object.entries(infractions)) {
				// $50,000 a point, but for the Grade III row the book misprints (read as $150,000).
				expect(netWorth, `${group}.${key}`).toBe(reputation * 50000);
			}
		}
	});
});

describe("gear restrictions (Table 7.8, p439)", () => {
	it("adds up the picks taken, the GC's by category, and the weapons allowed", () => {
		expect(gearRestrictionEffects([
			{ key: "twoPicksPlayer" }, { key: "twoPicksGc", categories: ["W"] }, { key: "weapons", options: ["Service Pistol ", "knife", "Knife"] }
		])).toEqual({ picks: 3, categories: { W: 1 }, weapons: ["service pistol", "knife"], gadgets: null });
		expect(gearRestrictionEffects([])).toEqual({ picks: 0, categories: {}, weapons: null, gadgets: null });
		expect(gearRestrictionEffects([{ key: "gadgets", options: Array.from({ length: 14 }, (_, index) => `m${index}`) }]).gadgets).toHaveLength(12);
	});
});

describe("exposure as it happens (Table 7.7)", () => {
	const order = ["F", "D", "T", "S", "M", "L", "H", "G", "C"];

	it("knows drawing and attacking infractions", () => {
		expect(drawInfraction("T", order)).toBe("drawSmall");
		expect(drawInfraction("M", order)).toBe("drawMedium");
		expect(drawInfraction("L", order)).toBe("drawLarge");
		expect(drawInfraction("", order)).toBe("drawMedium");
		expect(attackInfraction({ category: "edged", hands: 1 })).toBe("attackOneHanded");
		expect(attackInfraction({ category: "blunt", hands: 2 })).toBe("attackTwoHandedOrRanged");
		expect(attackInfraction({ category: "servicePistol", proficiency: "handgun" })).toBe("attackTwoHandedOrRanged");
		expect(attackInfraction({ category: "rocketLauncher", proficiency: "tactical" })).toBe("attackExplosive");
		expect(attackInfraction({ category: "explosive", proficiency: "explosives" })).toBe("attackExplosive");
		expect(attackInfraction(null)).toBe("attackOneHanded");
	});

	it("flags only the objectives the mission has", () => {
		const ledger = { exposure: ["noise"], objectives: [{ critical: false }] };
		expect(exposureInPlay(ledger, "noise")).toBe(true);
		expect(exposureInPlay(ledger, "honorCode")).toBe(false);
		expect(exposureInPlay(ledger, "critical")).toBe(false);
		expect(exposureInPlay({ ...ledger, objectives: [{ critical: true }] }, "critical")).toBe(true);
		expect(failedObjectiveInfraction(3)).toBe("failedGrade3");
	});
});

describe("Pushing Your Luck (p148)", () => {
	it("widens the threat and error ranges alike, up to the Charisma bonus and at least 1", () => {
		expect(pushLimit(3)).toBe(3);
		expect(pushLimit(-1)).toBe(1);
		expect(pushLimit(2.7)).toBe(2);
	});
});

describe("what the team is told, and the mission's scenes", () => {
	it("counts an objective as briefed only once the GC marks it (p425)", () => {
		const ledger = normalizeMission({ objectives: [{ id: "a", briefed: true }, { id: "b" }, { id: "c", briefed: false }, { id: "d", briefed: "yes" }] });
		expect(briefedObjectives(ledger).map((objective) => objective.id)).toEqual(["a"]);
		expect(briefedObjectives(emptyMission())).toEqual([]);
		expect(briefedObjectives(undefined)).toEqual([]);
	});

	it("counts the mission's scenes from when its Intel Phase first ended", () => {
		expect(emptyMission().fieldSince).toBe(null);
		// Still in the Intel Phase: no scene yet.
		expect(missionScene({ fieldSince: null, sceneNow: 7 })).toBe(null);
		expect(missionScene({ fieldSince: 7, sceneNow: 7 })).toBe(1);
		expect(missionScene({ fieldSince: 7, sceneNow: 9 })).toBe(3);
	});

	it("takes the last of the ledger's planned scenes for the one the Caliber may not rise in (p400)", () => {
		const at = (sceneNow, scenes = 3) => inLastScene({ scenes, fieldSince: 7, sceneNow });
		expect(at(7)).toBe(false);
		expect(at(8)).toBe(false);
		expect(at(9)).toBe(true);
		// A mission that runs past its plan is still in its last scene.
		expect(at(12)).toBe(true);
		// One planned as a single scene is in its last from the start.
		expect(at(7, 1)).toBe(true);
		// In the Intel Phase there's no scene to be the last.
		expect(inLastScene({ scenes: 1, fieldSince: null, sceneNow: 7 })).toBe(false);
	});
});
