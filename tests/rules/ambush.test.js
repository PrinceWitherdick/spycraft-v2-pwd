import { describe, expect, it } from "vitest";
import { AMBUSH_SPEEDS, TERRAIN_AMBUSH_PENALTY, ambushEdge, ambushHolds, ambushSpeedOptions, ambushTerms } from "../../module/rules/ambush.js";
import { ruleEffects } from "../../module/rules/feat-rules.js";

describe("Ambush (p170)", () => {
	it("is quick for 1 minute and +2 error range, or slow for 10", () => {
		expect(AMBUSH_SPEEDS.quick).toEqual({ minutes: 1, error: 2, initiative: 2, sneak: 1 });
		expect(AMBUSH_SPEEDS.slow).toEqual({ minutes: 10, error: 0, initiative: 5, sneak: 2 });
	});

	it("gives the ambushers the edge, doubled Initiative on a threat, two actions on a critical success", () => {
		expect(ambushEdge("success", "quick")).toEqual({ side: "ambushers", initiative: 2, sneak: 1, actions: 1 });
		expect(ambushEdge("threat", "slow")).toEqual({ side: "ambushers", initiative: 10, sneak: 2, actions: 1 });
		expect(ambushEdge("criticalSuccess", "slow").actions).toBe(2);
		expect(ambushEdge("failure", "slow")).toBe(null);
	});

	it("hands the targets a surprise round on an error, and +5 Initiative on a critical failure", () => {
		expect(ambushEdge("error", "slow")).toEqual({ side: "targets", initiative: 0, sneak: 0, actions: 1 });
		expect(ambushEdge("criticalFailure", "quick")).toEqual({ side: "targets", initiative: 5, sneak: 0, actions: 1 });
	});

	it("holds this scene, until the fight it opens has had its surprise round", () => {
		const edge = { scene: "3", combat: null };
		expect(ambushHolds(edge, { scene: "3", combat: null, started: false, surprise: false })).toBe(true);
		expect(ambushHolds(edge, { scene: "4", combat: null, started: false, surprise: false })).toBe(false);
		expect(ambushHolds(edge, { scene: "3", combat: "a", started: false, surprise: false })).toBe(true);
		expect(ambushHolds(edge, { scene: "3", combat: "a", started: true, surprise: true })).toBe(false);
		const claimed = { scene: "3", combat: "a" };
		expect(ambushHolds(claimed, { scene: "3", combat: "a", started: true, surprise: true })).toBe(true);
		expect(ambushHolds(claimed, { scene: "3", combat: "a", started: true, surprise: false })).toBe(false);
		expect(ambushHolds(claimed, { scene: "3", combat: "b", started: false, surprise: false })).toBe(false);
		expect(ambushHolds(null, { scene: "3", combat: null, started: false, surprise: false })).toBe(false);
	});
});

describe("Ambush feats (p195) and Terrain Training (p208–209)", () => {
	it("offers the rushed speeds only to those whose rules allow them", () => {
		expect(ambushSpeedOptions()).toEqual(["quick", "slow"]);
		expect(ambushSpeedOptions(["quick"])).toEqual(["quick", "slow", "quickRushed"]);
		expect(ambushSpeedOptions(["quick", "slow"])).toEqual(["quick", "slow", "quickRushed", "slowRushed"]);
	});

	it("rushes a quick ambush into a round and a slow one into a minute, each for 2 more error range", () => {
		expect(ambushTerms("quick")).toEqual({ speed: "quick", error: 2 });
		expect(ambushTerms("slow")).toEqual({ speed: "slow", error: 0 });
		expect(ambushTerms("quickRushed")).toEqual({ speed: "quick", error: 4 });
		expect(ambushTerms("slowRushed")).toEqual({ speed: "slow", error: 2 });
		// A rushed ambush keeps its speed's benefits.
		expect(ambushEdge("success", ambushTerms("slowRushed").speed).initiative).toBe(5);
	});

	it("gives opponents −2 to determine surprise against an ambush in the trained terrain", () => {
		expect(TERRAIN_AMBUSH_PENALTY).toBe(2);
		const rules = [{ id: "ambush", kind: "effect", key: "terrainAmbush", when: { check: "tactics.ambush", terrain: "forest" }, text: "x" }];
		expect(ruleEffects(rules, "check", { skill: "tactics", check: "ambush", terrain: "forest" }).effects.terrainAmbush).toBe(true);
		expect(ruleEffects(rules, "check", { skill: "tactics", check: "ambush", terrain: "urban" }).effects.terrainAmbush).toBeUndefined();
		// With the map unread, the dialog asks.
		expect(ruleEffects(rules, "check", { skill: "tactics", check: "ambush" }).offered).toHaveLength(1);
	});

	it("merges the rushes and the threat cost cut", () => {
		const rules = [
			{ id: "a", kind: "effect", key: "ambushRush", value: ["quick"] },
			{ id: "b", kind: "effect", key: "ambushRush", value: ["slow"] },
			{ id: "c", kind: "effect", key: "threatCostCut", value: 1, when: { check: "tactics.ambush" } },
			{ id: "d", kind: "effect", key: "crossCheckTag", value: ["tactics.ambush"] }
		];
		const { effects } = ruleEffects(rules, "check", { skill: "tactics", check: "ambush" });
		expect(effects).toMatchObject({ ambushRush: ["quick", "slow"], threatCostCut: 1, crossCheckTag: ["tactics.ambush"] });
		expect(ruleEffects(rules, "check", { skill: "tactics", check: "rally" }).effects.threatCostCut).toBeUndefined();
	});
});