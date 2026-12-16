import { describe, expect, it } from "vitest";
import {
	AWARD_XP,
	actionDiceHeld,
	DC_BOOSTS,
	DEFENSE_BOOST,
	DIE_STEPS,
	DRAMATIC_EXPLODE,
	DRAMATIC_INITIATIVE_MAX,
	GC_COSTS,
	cheatFateCost,
	GC_DICE,
	GC_GAINS,
	MAX_DICE_PER_SPEND,
	MAX_THREAT_LEVEL,
	MIN_THREAT_LEVEL,
	MULTITASKING_THREAT_COST,
	THREAT_COST,
	THREAT_LEVEL_ADJUSTMENT,
	actionDiceFormula,
	awardedDiceXp,
	dcBoostLimit,
	defaultThreatLevel,
	dramaticInitiative,
	explodesDramatic,
	gcDie,
	gcSessionDice,
	sessionDice,
	tallySpentDice,
	threatLevelDice,
	threatLevelRange
} from "../../module/rules/action-dice.js";

describe("action dice constants (p63-65, p399-400, p425-426)", () => {
	it("holds the agents' numbers", () => {
		expect(MAX_DICE_PER_SPEND).toBe(2);
		expect(THREAT_COST).toBe(1);
		expect(MULTITASKING_THREAT_COST).toBe(1);
		expect(AWARD_XP).toBe(25);
		expect(DEFENSE_BOOST).toBe(2);
	});

	it("holds the Threat Level bounds", () => {
		expect(MIN_THREAT_LEVEL).toBe(1);
		expect(MAX_THREAT_LEVEL).toBe(20);
		expect(THREAT_LEVEL_ADJUSTMENT).toBe(2);
	});

	it("holds the GC's gains, costs and dice, frozen", () => {
		expect(GC_GAINS).toEqual({ hint: 1, caliberStep: 2, award: 1 });
		expect(GC_COSTS).toEqual({ promote: 2, cheatFate: 4, dramaticScene: 4 });
		// Cheating fate costs a henchman 1 die less and a mastermind 2 less (p449–450).
		expect(["standard", "minion", "henchman", "mastermind", undefined].map(cheatFateCost)).toEqual([4, 4, 3, 2, 4]);
		expect(GC_DICE).toEqual({ standard: 4, minion: 6, henchman: 8, mastermind: 10, dc: 12 });
		expect(DIE_STEPS).toEqual([4, 6, 8, 10, 12]);
		expect(DC_BOOSTS).toEqual({ standard: 1, dramatic: 3 });
		expect(DRAMATIC_INITIATIVE_MAX).toBe(50);
		for (const table of [GC_GAINS, GC_COSTS, GC_DICE, DIE_STEPS, DC_BOOSTS]) expect(Object.isFrozen(table)).toBe(true);
	});
});

describe("actionDiceFormula", () => {
	it("explodes on the maximum by default", () => {
		expect(actionDiceFormula({ count: 2, die: 6 })).toBe("2d6x");
		expect(actionDiceFormula({ count: 1, die: 4 })).toBe("1d4x");
	});

	it("adds a bonus to every die rolled, either sign", () => {
		expect(actionDiceFormula({ count: 2, die: 6, bonus: 1 })).toBe("2d6x + 2");
		expect(actionDiceFormula({ count: 3, die: 8, bonus: -1 })).toBe("3d8x - 3");
		expect(actionDiceFormula({ count: 2, die: 6, bonus: 0 })).toBe("2d6x");
	});

	it("rolls 2 dice a die for a doubled ability, never more and never fewer than 1", () => {
		expect(actionDiceFormula({ count: 2, die: 6, perDie: 2 })).toBe("4d6x");
		expect(actionDiceFormula({ count: 2, die: 6, perDie: 5 })).toBe("4d6x");
		expect(actionDiceFormula({ count: 2, die: 6, perDie: 0 })).toBe("2d6x");
		expect(actionDiceFormula({ count: 2, die: 6, perDie: 2, bonus: 1 })).toBe("4d6x + 4");
	});

	it("explodes GC dice on both ends in a dramatic scene, whatever else is asked", () => {
		expect(actionDiceFormula({ count: 2, die: 8, dramatic: true })).toBe(`2d8${DRAMATIC_EXPLODE}`);
		expect(actionDiceFormula({ count: 2, die: 8, dramatic: true, explode: "none" })).toBe("2d8xe");
	});

	it("follows the campaign's explode mode", () => {
		expect(actionDiceFormula({ count: 2, die: 6, explode: "none" })).toBe("2d6");
		expect(actionDiceFormula({ count: 2, die: 6, explode: "both" })).toBe("2d6xe");
		expect(actionDiceFormula({ count: 2, die: 6, explode: "wide" })).toBe("2d6x>=5");
		expect(actionDiceFormula({ count: 1, die: 10, explode: "wide" })).toBe("1d10x>=9");
	});
});

describe("explodesDramatic (p426)", () => {
	it("explodes on a 1 or the top face only", () => {
		expect(explodesDramatic(1, 8)).toBe(true);
		expect(explodesDramatic(8, 8)).toBe(true);
		expect(explodesDramatic(2, 8)).toBe(false);
		expect(explodesDramatic(7, 8)).toBe(false);
	});
});

describe("defaultThreatLevel (p425)", () => {
	it("adds the Career Levels, divides by 5 and rounds up", () => {
		expect(defaultThreatLevel([5, 5, 5, 6])).toBe(5);
		expect(defaultThreatLevel([5, 5])).toBe(2);
		expect(defaultThreatLevel([4, 4, 3])).toBe(3);
	});

	it("is at least 1, even for an empty team", () => {
		expect(defaultThreatLevel([])).toBe(1);
		expect(defaultThreatLevel([0, 0])).toBe(1);
		expect(defaultThreatLevel([1])).toBe(1);
	});

	it("is at most 20", () => {
		expect(defaultThreatLevel([20, 20, 20, 20, 20])).toBe(20);
		expect(defaultThreatLevel([20, 20, 20, 20, 20, 20])).toBe(20);
	});
});

describe("threatLevelRange (p425)", () => {
	it("spans 2 either side of the default", () => {
		expect(threatLevelRange(10)).toEqual({ min: 8, max: 12 });
	});

	it("stays within 1-20", () => {
		expect(threatLevelRange(1)).toEqual({ min: 1, max: 3 });
		expect(threatLevelRange(2)).toEqual({ min: 1, max: 4 });
		expect(threatLevelRange(19)).toEqual({ min: 17, max: 20 });
		expect(threatLevelRange(20)).toEqual({ min: 18, max: 20 });
	});
});

describe("threatLevelDice and sessionDice (p63)", () => {
	it("gives 1 die per full 2 points the Threat Level is above the average", () => {
		expect(threatLevelDice(6, 4)).toBe(1);
		expect(threatLevelDice(7, 4)).toBe(1);
		expect(threatLevelDice(8, 4)).toBe(2);
		expect(threatLevelDice(5, 4)).toBe(0);
		expect(threatLevelDice(4, 4)).toBe(0);
	});

	it("never takes dice away for a lower Threat Level", () => {
		expect(threatLevelDice(1, 10)).toBe(0);
	});

	it("works from the team's average Career Level", () => {
		expect(sessionDice({ count: 3, threatLevel: 7, teamLevels: [3, 3] })).toBe(5);
		expect(sessionDice({ count: 3, threatLevel: 7, teamLevels: [2, 4, 3] })).toBe(5);
		expect(sessionDice({ count: 3, threatLevel: 4, teamLevels: [3, 3] })).toBe(3);
		expect(sessionDice({ count: 4, threatLevel: 2, teamLevels: [8] })).toBe(4);
	});

	it("gives the agent's own count when there's no team", () => {
		expect(sessionDice({ count: 3, threatLevel: 20, teamLevels: [] })).toBe(3);
	});
});

describe("actionDiceHeld (p191, p391; F-137, rules as written)", () => {
	it("counts the pool, the dice held apart and the goal dice an organization granted", () => {
		expect(actionDiceHeld({ pool: 2, apart: 1 })).toBe(3);
		// Goal dice are action dice the member possesses, only spent on their goal (p391).
		expect(actionDiceHeld({ pool: 2, apart: 1, goalDice: [{ goal: "greed", count: 2 }, { goal: "power", count: 1 }] })).toBe(6);
		expect(actionDiceHeld({ goalDice: [{ count: 0 }] })).toBe(0);
		expect(actionDiceHeld()).toBe(0);
	});
});

describe("tallySpentDice (p501)", () => {
	it("takes a raised tally from the pool", () => {
		expect(tallySpentDice({ value: 4, spent: 1 }, 3)).toEqual({ value: 2, spent: 3 });
	});

	it("gives dice back when the tally is lowered", () => {
		expect(tallySpentDice({ value: 2, spent: 3 }, 1)).toEqual({ value: 4, spent: 1 });
	});

	it("never spends more than the pool holds", () => {
		expect(tallySpentDice({ value: 2, spent: 0 }, 5)).toEqual({ value: 0, spent: 2 });
		expect(tallySpentDice({ value: 0, spent: 4 }, 6)).toEqual({ value: 0, spent: 4 });
	});

	it("changes nothing when the tally is unchanged", () => {
		expect(tallySpentDice({ value: 3, spent: 2 }, 2)).toEqual({ value: 3, spent: 2 });
	});
});

describe("awardedDiceXp (p65)", () => {
	it("pays 25 XP a die", () => {
		expect(awardedDiceXp(3, 5)).toBe(75);
		expect(awardedDiceXp(5, 5)).toBe(125);
	});

	it("caps at 25 x Career Level", () => {
		expect(awardedDiceXp(10, 2)).toBe(50);
		expect(awardedDiceXp(3, 0)).toBe(0);
	});

	it("never goes negative", () => {
		expect(awardedDiceXp(-1, 5)).toBe(0);
		expect(awardedDiceXp(0, 5)).toBe(0);
		expect(awardedDiceXp(3, -2)).toBe(0);
	});
});

describe("gcSessionDice (p399)", () => {
	it("gives 1 a character plus 2 a point of Caliber", () => {
		expect(gcSessionDice({ characters: 4, caliber: 3 })).toBe(10);
		expect(gcSessionDice({ characters: 1, caliber: 1 })).toBe(3);
	});

	it("counts negative inputs as 0", () => {
		expect(gcSessionDice({ characters: -2, caliber: 2 })).toBe(4);
		expect(gcSessionDice({ characters: 3, caliber: -1 })).toBe(3);
		expect(gcSessionDice({ characters: 0, caliber: 0 })).toBe(0);
	});
});

describe("gcDie (p453-454)", () => {
	it("sizes the die by NPC type", () => {
		expect(gcDie("standard")).toBe(4);
		expect(gcDie("minion")).toBe(6);
		expect(gcDie("henchman")).toBe(8);
		expect(gcDie("mastermind")).toBe(10);
	});

	it("steps up once for each story-critical, at most d12", () => {
		expect(gcDie("standard", 1)).toBe(6);
		expect(gcDie("standard", 2)).toBe(8);
		expect(gcDie("henchman", 1)).toBe(10);
		expect(gcDie("mastermind", 1)).toBe(12);
		expect(gcDie("mastermind", 3)).toBe(12);
		expect(gcDie("standard", 9)).toBe(12);
	});

	it("treats an unknown type as standard and a negative count as 0", () => {
		expect(gcDie("boss")).toBe(4);
		expect(gcDie(undefined, 1)).toBe(6);
		expect(gcDie("minion", -2)).toBe(6);
	});
});

describe("dcBoostLimit (p399, p426)", () => {
	it("allows 1 d12, or 3 in a dramatic scene", () => {
		expect(dcBoostLimit(false)).toBe(1);
		expect(dcBoostLimit(true)).toBe(3);
	});
});

describe("dramaticInitiative (p426)", () => {
	it("doubles an opponent's Initiative", () => {
		expect(dramaticInitiative(10)).toBe(20);
		expect(dramaticInitiative(1)).toBe(2);
	});

	it("caps the doubling at 50", () => {
		expect(dramaticInitiative(25)).toBe(50);
		expect(dramaticInitiative(30)).toBe(50);
		expect(dramaticInitiative(49)).toBe(50);
	});

	it("never lowers a count already above the cap", () => {
		expect(dramaticInitiative(50)).toBe(50);
		expect(dramaticInitiative(60)).toBe(60);
	});

	it("leaves 0, negatives and non-numbers alone", () => {
		expect(dramaticInitiative(0)).toBe(0);
		expect(dramaticInitiative(-3)).toBe(-3);
		expect(dramaticInitiative(Number.NaN)).toBeNaN();
		expect(dramaticInitiative(Infinity)).toBe(Infinity);
	});
});
