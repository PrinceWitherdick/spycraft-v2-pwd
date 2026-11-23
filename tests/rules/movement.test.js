import { describe, expect, it } from "vitest";
import {
	RUN_SPEEDS,
	SURFACES,
	adjacencyStop,
	flightManeuver,
	flightTurns,
	harmless,
	movementAction,
	movementActions,
	nearSquare,
	stopsAdjacent,
	surfaceCost,
	surfaceRoll,
	terrainPenalties,
	touching,
	walkedSquares
} from "../../module/rules/movement.js";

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
		expect(touching(opponent, opponent)).toBe(false);
	});

	it("is near beside a square or in it", () => {
		expect(nearSquare({ x: 4, y: 6 }, opponent)).toBe(true);
		expect(nearSquare(opponent, { ...opponent })).toBe(true);
		expect(nearSquare({ x: 3, y: 5 }, opponent)).toBe(false);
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

	it("lets anyone move on past those in a grapple (p359)", () => {
		expect(stopsAdjacent({ statuses: new Set() })).toBe(true);
		expect(stopsAdjacent({ statuses: new Set() }, { grappling: true })).toBe(false);
		expect(stopsAdjacent({ statuses: new Set(["stunned"]) })).toBe(false);
	});

	it("is hidden only from those it's hidden from (p344)", () => {
		const hidden = { statuses: new Set(["hidden"]) };
		expect(harmless(hidden)).toBe(true);
		expect(harmless(hidden, { hidden: false })).toBe(false);
		expect(stopsAdjacent(hidden, { hidden: false })).toBe(true);
		expect(stopsAdjacent(hidden, { hidden: true })).toBe(false);
		expect(stopsAdjacent(hidden)).toBe(false);
	});
});

describe("special surfaces (Tables 5.2–5.3, p326–327)", () => {
	it("prints Table 5.3's Speed per 5 ft.", () => {
		expect(Object.fromEntries(Object.entries(SURFACES).map(([key, { cost }]) => [key, cost]))).toEqual({
			wire: 15, cluttered: 10, ice: 5, ladder: 5, mudKnee: 15, mudWaist: 30, snowShallow: 5, snowDeep: 10,
			stairs: 5, stepLow: 5, stepMid: 10, stepHigh: null, waterKnee: 5, waterWaist: 10, windowSmall: 10, windowLarge: 5,
			windowSmallClosed: 10, windowLargeClosed: 5
		});
	});

	it("charges each square entered its surface's Speed past the 5 ft. walked", () => {
		expect(surfaceCost([null, "cluttered", "cluttered"])).toEqual({ extra: 10, slowed: true, effects: [], surfaces: ["cluttered"] });
		expect(surfaceCost(["mudWaist"]).extra).toBe(25);
		expect(surfaceCost(["mudKnee"], { step: 10 }).extra).toBe(20);
		expect(surfaceCost([null, null])).toEqual({ extra: 0, slowed: false, effects: [], surfaces: [] });
	});

	it("doesn't slow on 5-ft. surfaces, but names what they call for once each", () => {
		expect(surfaceCost(["ice", "ice", "waterKnee", "snowShallow"])).toEqual({ extra: 0, slowed: false, effects: ["ice", "waterKnee"], surfaces: ["ice", "waterKnee", "snowShallow"] });
		expect(surfaceCost(["wire", "stepHigh"])).toEqual({ extra: 10, slowed: true, effects: ["wire", "stepHigh"], surfaces: ["wire", "stepHigh"] });
	});

	it("names what a surface calls for only as the move steps onto it", () => {
		expect(surfaceCost(["stairs", "stairs"], { from: "stairs" }).effects).toEqual([]);
		expect(surfaceCost(["stairs"], { from: null }).effects).toEqual(["stairs"]);
		expect(surfaceCost([null, "wire"], { from: "wire" }).effects).toEqual(["wire"]);
		expect(surfaceCost(["wire"], { from: "wire" })).toEqual({ extra: 10, slowed: true, effects: [], surfaces: ["wire"] });
	});

	it("charges a diagonal step its 5/10 rule share of the surface (p327)", () => {
		// Two diagonal squares of knee-deep mud: the first counts 5 ft., the second 10, so 15 + 30 in all.
		expect(surfaceCost(["mudKnee", "mudKnee"], { diagonal: [true, true] }).extra).toBe(30);
		// A straight step between diagonals doesn't reset the count.
		expect(surfaceCost([null, null, "cluttered"], { diagonal: [true, false, true] }).extra).toBe(10);
		expect(surfaceCost(["cluttered", null, "cluttered"], { diagonal: [true, true, true] }).extra).toBe(10);
	});

	it("counts a ladder or stairs as diagonal movement (Table 5.3, p327; M142)", () => {
		// Up four squares of stairs: the 5/10 rule makes the second and fourth cost 10 ft., so 10 ft. more than walked.
		expect(surfaceCost(["stairs", "stairs", "stairs", "stairs"])).toEqual({ extra: 10, slowed: false, effects: ["stairs"], surfaces: ["stairs"] });
		// A ladder rung after a diagonal step is the second diagonal, so it costs a square more.
		expect(surfaceCost([null, "ladder"], { diagonal: [true, false] }).extra).toBe(5);
		// A diagonal step onto the stairs already counts as one; the map measured it.
		expect(surfaceCost(["stairs", "stairs"], { diagonal: [true, true] }).extra).toBe(0);
	});

	it("names the check ice, knee-deep water and a high step call for (Table 5.3, p327; M142)", () => {
		expect(surfaceRoll("ice")).toEqual({ kind: "check", skill: "acrobatics", check: "balance" });
		expect(surfaceRoll("waterKnee")).toEqual({ kind: "check", skill: "acrobatics", check: "balance" });
		expect(surfaceRoll("stepHigh")).toEqual({ kind: "check", skill: "athletics", check: "climb" });
		expect(surfaceRoll("ladder")).toBeNull();
		expect(surfaceRoll("mudKnee")).toBeNull();
		expect(surfaceRoll("wire").kind).toBe("save");
	});

	it("turns a 5-ft. step into mud into a Standard Move", () => {
		const { extra } = surfaceCost(["mudKnee"]);
		expect(movementAction({ feet: 5 + extra, speed: 30 }).action).toBe("standardMove");
	});

	it("counts the movement actions a round takes", () => {
		expect(["none", "step", "standardMove", "twoMoves", "run", "withdraw"].map(movementActions)).toEqual([0, 0, 1, 2, 1, 1]);
	});

	it("takes −2 for each slowed move, up to the movement actions taken", () => {
		expect(terrainPenalties(1, "standardMove")).toBe(1);
		expect(terrainPenalties(3, "standardMove")).toBe(1);
		expect(terrainPenalties(2, "twoMoves")).toBe(2);
		expect(terrainPenalties(2, "run")).toBe(1);
		expect(terrainPenalties(0, "run")).toBe(0);
	});
});

describe("flight (p449)", () => {
	it("knows straight, level flight from a climb, a dive or a turn", () => {
		expect(flightManeuver([{ x: 0, y: 0, elevation: 10 }, { x: 30, y: 0, elevation: 10 }, { x: 60, y: 0, elevation: 10 }]))
			.toEqual({ level: true, straight: true });
		expect(flightManeuver([{ x: 0, y: 0, elevation: 0 }, { x: 30, y: 0, elevation: 10 }]).level).toBe(false);
		expect(flightManeuver([{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 30 }]).straight).toBe(false);
	});

	it("turns at most 45° per 15 ft. flown straight", () => {
		expect(flightTurns([{ x: 0, y: 0 }, { x: 15, y: 0 }, { x: 30, y: 15 }]).ok, "15 ft. then 45°").toBe(true);
		expect(flightTurns([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 10 }])).toEqual({ ok: false, at: 1 });
		expect(flightTurns([{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 30 }]).ok, "30 ft. then 90°").toBe(true);
		expect(flightTurns([{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }]).ok, "20 ft. then 90°").toBe(false);
		expect(flightTurns([{ x: 0, y: 0 }, { x: 15, y: 0 }]).ok, "no turn at all").toBe(true);
	});
});
