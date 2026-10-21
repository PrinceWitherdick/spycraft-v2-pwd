import { describe, expect, it } from "vitest";
import { AMBUSH_SPEEDS, ambushEdge, ambushHolds } from "../../module/rules/ambush.js";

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
