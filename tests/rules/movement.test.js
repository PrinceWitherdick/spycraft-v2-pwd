import { describe, expect, it } from "vitest";
import { RUN_SPEEDS, adjacencyStop, harmless, movementAction, touching, walkedSquares } from "../../module/rules/movement.js";

describe("movement actions (p327–328, p361–363)", () => {
	it.each([
		[0, "none", 0],
		[5, "step", 0],
		[30, "standardMove", 1],
		[45, "twoMoves", 2],
		[60, "twoMoves", 2],
		[90, "run", 2],
		[120, "run", 2],
		[125, "over", 2]
	])("%i ft. at Speed 30 is %s (%i half actions)", (feet, action, halves) => {
		expect(movementAction({ feet, speed: 30 })).toMatchObject({ action, halves });
	});

	it("runs 3 × Speed in full armor and 4 × otherwise", () => {
		expect(RUN_SPEEDS).toEqual({ full: 3, other: 4 });
		expect(movementAction({ feet: 100, speed: 30, fullArmor: true })).toMatchObject({ action: "over", max: 90 });
		expect(movementAction({ feet: 100, speed: 30 })).toMatchObject({ action: "run", max: 120 });
	});

	it("counts a Withdraw as a full action for up to 2 × Speed", () => {
		expect(movementAction({ feet: 50, speed: 30, withdrawing: true })).toMatchObject({ action: "withdraw", halves: 2 });
	});
});

describe("adjacency (p328)", () => {
	const opponent = { x: 5, y: 5 };

	it("touches edges and corners", () => {
		expect(touching({ x: 4, y: 4 }, opponent)).toBe(true);
		expect(touching({ x: 3, y: 5 }, opponent)).toBe(false);
	});

	it("stops a move in the first square beside an opponent", () => {
		const path = [{ x: 1, y: 5 }, { x: 2, y: 5 }, { x: 3, y: 5 }, { x: 4, y: 5 }, { x: 4, y: 6 }, { x: 4, y: 7 }];
		expect(adjacencyStop({ path, opponents: [opponent] })).toEqual({ stop: 3, pinned: false });
		expect(adjacencyStop({ path: path.slice(0, 4), opponents: [opponent] })).toEqual({ stop: null, pinned: false });
	});

	it("lets a character beside an opponent take only a step, or Withdraw", () => {
		expect(adjacencyStop({ path: [{ x: 4, y: 5 }, { x: 3, y: 5 }], opponents: [opponent] }).pinned).toBe(false);
		expect(adjacencyStop({ path: [{ x: 4, y: 5 }, { x: 3, y: 5 }, { x: 2, y: 5 }], opponents: [opponent] }).pinned).toBe(true);
		expect(adjacencyStop({ path: [{ x: 4, y: 5 }, { x: 3, y: 5 }, { x: 2, y: 5 }], opponents: [opponent], withdrawing: true }).pinned).toBe(false);
	});

	it("walks every square between a move's waypoints", () => {
		expect(walkedSquares([{ x: 0, y: 0 }, { x: 3, y: 0 }])).toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }]);
		expect(walkedSquares([{ x: 0, y: 0 }, { x: 2, y: 2 }, { x: 2, y: 2 }])).toEqual([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }]);
		expect(walkedSquares([])).toEqual([]);
	});

	it("stops a single long drag past an opponent, and pins one who starts beside them", () => {
		expect(adjacencyStop({ path: walkedSquares([{ x: 0, y: 5 }, { x: 9, y: 5 }]), opponents: [{ x: 5, y: 6 }] }).stop).toBe(4);
		expect(adjacencyStop({ path: walkedSquares([{ x: 4, y: 5 }, { x: 0, y: 5 }]), opponents: [opponent] }).pinned).toBe(true);
	});
});

describe("harmless (p328)", () => {
	it("is true for a character who can't stop anyone beside them", () => {
		expect(harmless({ statuses: new Set(["flatFooted"]) })).toBe(true);
		expect(harmless({ statuses: new Set(["prone"]) })).toBe(false);
		expect(harmless({})).toBe(false);
	});
});
