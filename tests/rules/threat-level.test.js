import { describe, expect, it } from "vitest";
import { adjustedThreatLevel, threatAdjustments } from "../../module/rules/action-dice.js";
import { standingReward, threatShiftReward, xpMultiplier } from "../../module/rules/mission.js";
import { threatChange } from "../../module/rules/threat-level.js";

// Table 7.5, Adjusted Threat Levels (PDF p425): the GC moves the team's default by up to 2 either way.
describe("Table 7.5's steps", () => {
	it("lists the five steps around the default", () => {
		expect(threatAdjustments(6)).toEqual([
			{ adjustment: -2, level: 4, allowed: true },
			{ adjustment: -1, level: 5, allowed: true },
			{ adjustment: 0, level: 6, allowed: true },
			{ adjustment: 1, level: 7, allowed: true },
			{ adjustment: 2, level: 8, allowed: true }
		]);
	});

	it("blocks a step below 1 or above 20", () => {
		expect(threatAdjustments(1).filter((step) => !step.allowed).map((step) => step.adjustment)).toEqual([-2, -1]);
		expect(threatAdjustments(19).filter((step) => !step.allowed).map((step) => step.adjustment)).toEqual([2]);
	});

	it("moves the default by the adjustment, within 1–20 and ±2", () => {
		expect(adjustedThreatLevel(6, 1)).toBe(7);
		expect(adjustedThreatLevel(6, -2)).toBe(4);
		expect(adjustedThreatLevel(6, 5)).toBe(8);
		expect(adjustedThreatLevel(1, -2)).toBe(1);
		expect(adjustedThreatLevel(20, 2)).toBe(20);
	});

	it("shifts Reputation by 1 and Net Worth by $50,000 a step", () => {
		expect([-2, -1, 1, 2].map((shift) => threatShiftReward("reputation", shift))).toEqual([-2, -1, 1, 2]);
		expect([-2, -1, 1, 2].map((shift) => threatShiftReward("netWorth", shift))).toEqual([-100000, -50000, 50000, 100000]);
		expect(threatShiftReward("reputation", 4)).toBe(2);
		expect(threatShiftReward("netWorth", 1, 0.5), "historical money scales Net Worth").toBe(25000);
		expect(threatShiftReward("reputation", 1, 0.5), "and not Reputation").toBe(1);
		expect(standingReward({ allegiance: "faction", caliber: 1, threatShift: 1 }).shift).toBe(1);
	});

	it("multiplies XP by the lower of Career Level and Threat Level", () => {
		expect(xpMultiplier(5, 7)).toBe(5);
		expect(xpMultiplier(9, 7)).toBe(7);
		expect(xpMultiplier(0, 7)).toBe(1);
	});
});

describe("what moving the Threat Level changes", () => {
	const agents = [
		{ id: "a", name: "Low", careerLevel: 4, allegiance: "faction" },
		{ id: "b", name: "High", careerLevel: 9, allegiance: "freelance" }
	];

	it("lines up each agent's XP multiplier, extra dice and reward, old beside new", () => {
		const change = threatChange({ defaultLevel: 6, from: 6, to: 8, agents, teamLevels: [4, 9] });
		expect(change.adjustment).toEqual({ from: 0, to: 2 });
		const [low, high] = change.agents;
		// Below the Threat Level either way, the low agent's XP doesn't move.
		expect(low.xp).toEqual({ from: 4, to: 4 });
		expect(high.xp).toEqual({ from: 6, to: 8 });
		// The team's average is 6.5: 1 die a session once the Threat Level is 2 points above it.
		expect(low.dice).toEqual({ from: 0, to: 0 });
		expect(change.difficulty.accomplishment).toEqual({ from: 27, to: 31 });
		expect(change.difficulty.quickHack).toEqual({ from: 21, to: 23 });
		expect(change.difficulty.deviceLimit).toEqual({ from: 3, to: 4 });
		expect(low.key).toBe("reputation");
		expect(low.reward).toEqual({ from: 0, to: 2 });
		expect(high.key).toBe("netWorth");
		expect(high.reward).toEqual({ from: 0, to: 100000 });
	});

	it("gives extra dice once the Threat Level is 2 above the team's average", () => {
		const change = threatChange({ defaultLevel: 4, from: 4, to: 6, agents: agents.slice(0, 1), teamLevels: [4] });
		expect(change.agents[0].dice).toEqual({ from: 0, to: 1 });
	});

	it("scales Net Worth by historical money, and Reputation not at all", () => {
		const change = threatChange({ defaultLevel: 6, from: 6, to: 5, agents, money: 0.5 });
		expect(change.rewards.reputation).toEqual({ from: 0, to: -1 });
		expect(change.rewards.netWorth).toEqual({ from: 0, to: -25000 });
	});
});
