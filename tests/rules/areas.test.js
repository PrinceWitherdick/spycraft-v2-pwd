/**
 * Area effects (module/rules/areas.js): blast p345–347, deviation p348, gas
 * p348, smoke and breath p351, fire p339–340, acid p335–336, explosive saves
 * p338, special ammunition p322–323.
 */
import { describe, expect, it } from "vitest";
import {
	ABOVE_FIRE,
	ACID_ITEMS,
	aboveFire,
	acidItemCount,
	safeHazardArgs,
	safeRegionData,
	stepOutOfRing
} from "../../module/rules/areas.js";
import {
	CLUSTER,
	areaKind,
	blastArea,
	blastDamage,
	blastFeet,
	blastIncrement,
	blastMovement,
	blastRings,
	blastSquares,
	blastStunRounds,
	breathSaveDc,
	suffocation,
	burningDamage,
	circleRing,
	clusterLeap,
	coneReach,
	coneRing,
	coneSquares,
	containedDice,
	deviate,
	deviates,
	deviationDie,
	deviationStep,
	douse,
	explosiveSaves,
	fireGrows,
	fireIgnites,
	fireRoundEnd,
	gasState,
	groundZero,
	halve,
	moveKind,
	ricochetDistance,
	scars,
	smokeDc,
	smothered,
	splashDamage,
	spreadFire,
	squareDistance,
	squaresOutline
} from "../../module/rules/areas.js";

/** The damage in each square of a grid around a circular blast, as the book's diagrams print them. */
function circleGrid(amount, increment, point, size) {
	const zero = groundZero(point, increment);
	return Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => blastDamage(amount, circleRing({ x, y }, zero))));
}

describe("blast increments", () => {
	it("reads the quality's feet", () => {
		expect(blastFeet("10 ft.")).toBe(10);
		expect(blastFeet("2.5 ft.")).toBe(2.5);
		expect(blastFeet("1,000 ft., special")).toBe(1000);
		expect(blastFeet("25 ft. radius")).toBe(25);
		expect(blastFeet("")).toBeNull();
	});

	it("counts whole squares, at least 1", () => {
		expect(blastIncrement("10 ft.")).toBe(2);
		expect(blastIncrement("2.5 ft.")).toBe(1);
		expect(blastIncrement("5 ft.")).toBe(1);
		expect(blastIncrement(null)).toBe(1);
	});

	it("triples for blockbuster and doubles underwater", () => {
		expect(blastIncrement("10 ft.", { scale: 3 })).toBe(6);
		expect(blastIncrement("5 ft.", { underwater: true })).toBe(2);
	});
});

describe("blast damage", () => {
	it("halves, rounded down, each increment out until it drops below 1", () => {
		expect([0, 1, 2, 3, 4, 5].map((ring) => blastDamage(24, ring))).toEqual([24, 12, 6, 3, 1, 0]);
		expect(blastDamage(10, 3)).toBe(1);
		expect(blastDamage(1, 1)).toBe(0);
	});

	it("counts the rings a blast reaches", () => {
		expect(blastRings(24)).toBe(4);
		expect(blastRings(1)).toBe(0);
		expect(blastRings(0)).toBe(-1);
	});

	it("counts diagonals 5/10/5, as the diagrams do", () => {
		expect(squareDistance(1, 1)).toBe(1);
		expect(squareDistance(2, 2)).toBe(3);
		expect(squareDistance(-3, 1)).toBe(3);
		expect(squareDistance(4, 4)).toBe(6);
	});

	it("draws the 24-point, 1-square radius diagram", () => {
		const grid = circleGrid(24, 1, { x: 4.5, y: 4.5 }, 9);
		expect(grid[4]).toEqual([1, 3, 6, 12, 24, 12, 6, 3, 1]);
		expect(grid[2]).toEqual([0, 1, 3, 6, 6, 6, 3, 1, 0]);
		expect(grid[1]).toEqual([0, 1, 1, 3, 3, 3, 1, 1, 0]);
		expect(grid[0]).toEqual([0, 0, 0, 1, 1, 1, 0, 0, 0]);
	});

	it("draws the 10-point, 2-square radius diagram around a 2 × 2 Ground Zero", () => {
		const grid = circleGrid(10, 2, { x: 7, y: 7 }, 14);
		expect(groundZero({ x: 7, y: 7 }, 2)).toEqual({ x: 6, y: 6, size: 2 });
		expect(grid[6]).toEqual([1, 1, 2, 2, 5, 5, 10, 10, 5, 5, 2, 2, 1, 1]);
	});

	it("fills the radius diagrams' stepped squares, not a circle", () => {
		// 24 points over 1-square increments reaches 4 rings: rows of 3, 7, 7, 9, 9, 9, 7, 7 and 3 squares.
		const small = blastSquares(groundZero({ x: 4.5, y: 4.5 }, 1), blastRings(24));
		const rows = Array.from({ length: 9 }, (_, y) => small.filter((square) => square.y === y).length);
		expect(rows).toEqual([3, 7, 7, 9, 9, 9, 7, 7, 3]);
		expect(small.find((square) => square.x === 4 && square.y === 4).ring).toBe(0);
		expect(small.find((square) => square.x === 1 && square.y === 1).ring, "a diagonal corner counts 5/10/5").toBe(4);
		// 10 points over 2-square increments reaches 3 rings around a 2 × 2 Ground Zero: 14 squares across.
		const wide = blastSquares(groundZero({ x: 7, y: 7 }, 2), blastRings(10));
		expect(wide.filter((square) => square.ring === 0)).toHaveLength(4);
		expect(Math.min(...wide.map((square) => square.x))).toBe(0);
		expect(Math.max(...wide.map((square) => square.x))).toBe(13);
		expect(wide.filter((square) => square.y === 0), "its top row, as the diagram prints it").toHaveLength(4);
		expect(blastSquares(groundZero({ x: 3.2, y: 3.7 }, 1), 0)).toEqual([{ x: 3, y: 3, ring: 0 }]);
	});

	it("outlines squares along their edges, turning only at corners", () => {
		expect(squaresOutline([{ x: 2, y: 3 }])).toEqual([2, 3, 3, 3, 3, 4, 2, 4]);
		expect(squaresOutline([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }])).toEqual([0, 0, 2, 0, 2, 2, 0, 2]);
		// A plus sign: 12 corners.
		const plus = squaresOutline([{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 2 }]);
		expect(plus).toHaveLength(24);
		// The 24-point blast's stepped octagon: every corner on the grid, and it encloses every one of its squares.
		const blast = blastSquares(groundZero({ x: 4.5, y: 4.5 }, 1), 4);
		const outline = squaresOutline(blast);
		expect(outline.every(Number.isInteger)).toBe(true);
		let area = 0;
		for (let i = 0; i < outline.length; i += 2) {
			const j = (i + 2) % outline.length;
			area += outline[i] * outline[j + 1] - outline[j] * outline[i + 1];
		}
		expect(Math.abs(area) / 2).toBe(blast.length);
		expect(squaresOutline([])).toEqual([]);
	});

	it("draws the cone diagrams from a mine's own square", () => {
		const cone = { origin: { x: 0, y: 0 }, direction: -45, increment: 1 };
		const row = (y) => [0, 1, 2, 3, 4].map((x) => blastDamage(24, coneRing({ x, y }, cone) ?? -1));
		expect(row(0)).toEqual([24, 12, 6, 3, 1]);
		expect(row(-1)).toEqual([12, 12, 6, 3, 1]);
		expect(row(-2)).toEqual([6, 6, 3, 1, 0]);
		expect(coneRing({ x: -1, y: 0 }, cone)).toBeNull();
		const wide = { origin: { x: 0, y: 0 }, direction: -45, increment: 2 };
		expect([0, 1, 2, 3, 4, 5, 6, 7].map((x) => blastDamage(10, coneRing({ x, y: 0 }, wide) ?? -1))).toEqual([10, 10, 5, 5, 2, 2, 1, 1]);
	});

	it("reaches to the far edge of a cone's last ring (p345–346)", () => {
		// A weapon's cone: rings 0–2 of 2 squares each end 6 squares out, the farthest square any of them holds.
		const weapon = { origin: { x: 0, y: 0 }, direction: 0, increment: 2, rings: 2, fromEdge: true };
		expect(coneReach(weapon)).toBe(6);
		expect(Math.max(...coneSquares(weapon).map((square) => square.x))).toBe(6);
		// A mine's own square is Ground Zero, so the same rings end a square nearer.
		const mine = { ...weapon, fromEdge: false };
		expect(coneReach(mine)).toBe(5);
		expect(Math.max(...coneSquares(mine).map((square) => square.x))).toBe(5);
		expect(coneReach({ increment: 1, rings: 0 })).toBe(1);
	});

	it("lists a cone's squares as coneRing rings them, and outlines them whole (p345–347)", () => {
		const cone = { origin: { x: 0, y: 0 }, direction: -45, increment: 1, rings: 2 };
		const squares = coneSquares(cone);
		for (const square of squares) expect(square.ring).toBe(coneRing(square, cone));
		expect(squares.find((square) => square.x === 0 && square.y === 0)?.ring).toBe(0);
		expect(squares.some((square) => square.x === -1)).toBe(false);
		expect(Math.max(...squares.map((square) => square.ring))).toBe(2);
		// A weapon's cone starts in front of the weapon: its own square is in no ring.
		expect(coneSquares({ ...cone, fromEdge: true }).some((square) => square.x === 0 && square.y === 0)).toBe(false);
		// Whatever way it faces, one outline round the squares encloses exactly them (shoelace area = square count).
		const enclosed = (points) => {
			let area = 0;
			for (let i = 0; i < points.length; i += 2) {
				const j = (i + 2) % points.length;
				area += points[i] * points[j + 1] - points[j] * points[i + 1];
			}
			return Math.abs(area) / 2;
		};
		for (const fromEdge of [false, true]) {
			for (const increment of [1, 2, 3]) {
				for (let direction = -180; direction < 180; direction += 7.5) {
					const set = coneSquares({ origin: { x: 3, y: -2 }, direction, increment, rings: 3, fromEdge });
					expect(enclosed(squaresOutline(set)), `${direction}° ×${increment}${fromEdge ? " from the edge" : ""}`).toBe(set.length);
				}
			}
		}
	});

	it("draws the off-grid cone", () => {
		const cone = { origin: { x: 0, y: 0 }, direction: -90, increment: 1 };
		expect([-1, 0, 1].map((x) => blastDamage(80, coneRing({ x, y: -1 }, cone)))).toEqual([40, 40, 40]);
		expect([-2, -1, 0, 1, 2].map((x) => blastDamage(80, coneRing({ x, y: -2 }, cone)))).toEqual([10, 20, 20, 20, 10]);
	});

	it("starts a weapon's cone in front of it", () => {
		const cone = { origin: { x: 0, y: 0 }, direction: 0, increment: 1, fromEdge: true };
		expect(coneRing({ x: 0, y: 0 }, cone)).toBeNull();
		expect(coneRing({ x: 1, y: 0 }, cone)).toBe(0);
		expect(coneRing({ x: 2, y: 1 }, cone)).toBe(1);
	});

	it("adds 2d6 per interrupted increment", () => {
		expect(containedDice(0)).toBe("");
		expect(containedDice(2)).toBe("4d6");
	});

	it("smothers a blast under a body", () => {
		// The smotherer takes the dice's best; the blast spreads with the rolled damage less their Con.
		expect(smothered({ maximum: 40, rolled: 23, con: 14 })).toEqual({ smothering: 40, spreads: 9 });
		expect(smothered({ maximum: 40, rolled: 10, con: 14 })).toEqual({ smothering: 40, spreads: 0 });
	});
});

describe("explosive saves", () => {
	it("sets both DCs at the damage in the square", () => {
		expect(explosiveSaves({ damage: 12 })).toEqual({ reflex: { dc: 12, bonus: 0, autoFail: false }, fortitude: { dc: 12, bonus: 0 } });
	});

	it("adds cover to Reflex and movement to both, unless toward the blast", () => {
		const saves = explosiveSaves({ damage: 20, cover: 2, moved: "half" });
		expect(saves.reflex.bonus).toBe(6);
		expect(saves.fortitude.bonus).toBe(4);
		expect(explosiveSaves({ damage: 20, moved: "full", toward: true }).reflex.bonus).toBe(0);
	});

	it("fails the Reflex save of one who can't move away without ½ cover", () => {
		expect(explosiveSaves({ damage: 20, trapped: true, cover: 1 }).reflex.autoFail).toBe(true);
		expect(explosiveSaves({ damage: 20, trapped: true, cover: 2 }).reflex.autoFail).toBe(false);
	});

	it("raises the Reflex DC for an airburst", () => {
		expect(explosiveSaves({ damage: 20, dcBonus: 5 }).reflex.dc).toBe(25);
	});

	it("stuns for a quarter of the margin, rounded up", () => {
		expect(blastStunRounds(0)).toBe(0);
		expect(blastStunRounds(1)).toBe(1);
		expect(blastStunRounds(9)).toBe(3);
	});

	it("counts Standard Moves as half action moves and a Run or Withdraw as a full one", () => {
		expect(["none", "step", "standardMove", "twoMoves", "withdraw", "run"].map(moveKind)).toEqual(["none", "none", "half", "half", "full", "full"]);
	});

	it("reads the most recent Initiative Count's movement: this round's once it has come or moved, else last round's", () => {
		const round = { kind: "none", from: null };
		const last = { kind: "full", from: { x: 0, y: 0 } };
		expect(blastMovement({ round, last }).moved).toBe("full");
		expect(blastMovement({ round, last, counted: true }).moved).toBe("none");
		expect(blastMovement({ round: { kind: "half", from: { x: 0, y: 0 } }, last }).moved).toBe("half");
		expect(blastMovement({ round })).toEqual({ moved: "none", toward: false });
	});

	it("calls a move toward the blast when it ended nearer than it began", () => {
		const round = { kind: "half", from: { x: 0, y: 0 } };
		expect(blastMovement({ round, counted: true, origin: { x: 500, y: 0 }, at: { x: 300, y: 0 } }).toward).toBe(true);
		expect(blastMovement({ round, counted: true, origin: { x: 500, y: 0 }, at: { x: -200, y: 0 } }).toward).toBe(false);
		expect(blastMovement({ round, counted: true, origin: null, at: { x: 300, y: 0 } }).toward).toBe(false);
	});

	it("judges last round's move by where it ended, not by a step taken since", () => {
		const round = { kind: "none", from: null, to: null };
		const last = { kind: "full", from: { x: 0, y: 0 }, to: { x: -300, y: 0 } };
		const origin = { x: 500, y: 0 };
		expect(blastMovement({ round, last, origin, at: { x: 50, y: 0 } })).toEqual({ moved: "full", toward: false });
		expect(blastMovement({ round, last: { ...last, to: { x: 200, y: 0 } }, origin, at: { x: -500, y: 0 } }).toward).toBe(true);
	});
});

describe("deviation", () => {
	it("picks the die by range increments (Table 5.11)", () => {
		expect(deviationDie(1)).toBe("1d2");
		expect(deviationDie(4)).toBe("1d4");
		expect(deviationDie(9)).toBe("1d10");
		expect(deviationDie(14)).toBe("1d10");
		expect(deviationDie(3, "mortar")).toBe("(1d4) * 2");
	});

	it("knows which weapons deviate", () => {
		expect(deviates({ category: "grenadeLauncher" })).toBe(true);
		expect(deviates({ category: "vehicle", subCategory: "bomb" })).toBe(true);
		expect(deviates({ category: "vehicle", subCategory: "machineGun" })).toBe(false);
		expect(deviates({ category: "hurled", blast: true })).toBe(true);
		expect(deviates({ category: "hurled" })).toBe(false);
		expect(deviates({ category: "exoticHurled", blast: true }), "caltrops, which fill a square").toBe(true);
		expect(deviates({ category: "assaultRifle", blast: true })).toBe(false);
	});

	it("reads the diagram: 1 carries on, 5 falls back, clockwise between", () => {
		// An attack heading up the map (−90°).
		expect(deviationStep(1, -90)).toEqual({ dx: 0, dy: -1 });
		expect(deviationStep(2, -90)).toEqual({ dx: 1, dy: -1 });
		expect(deviationStep(3, -90)).toEqual({ dx: 1, dy: 0 });
		expect(deviationStep(5, -90)).toEqual({ dx: 0, dy: 1 });
		expect(deviationStep(7, -90)).toEqual({ dx: -1, dy: 0 });
		expect(deviate({ x: 10, y: 10 }, { attackAngle: 0, distance: 3, direction: 1 })).toEqual({ x: 13, y: 10 });
		expect(deviate({ x: 10, y: 10 }, { attackAngle: 0, distance: 2, direction: 4 })).toEqual({ x: 8, y: 12 });
	});

	it("halves the rest of a ricochet", () => {
		expect(ricochetDistance(5)).toBe(2);
	});
});

describe("gas", () => {
	it("spreads to each increment on schedule", () => {
		expect([0, 1, 2, 3, 5, 6, 9, 10].map((round) => gasState({ round, linger: 4 }).increments)).toEqual([1, 2, 2, 3, 3, 4, 4, 5]);
	});

	it("lingers its minutes, then loses an increment a minute", () => {
		expect(gasState({ round: 30, linger: 2 })).toEqual({ increments: 5, phase: "lingering" });
		expect(gasState({ round: 31, linger: 2 })).toEqual({ increments: 4, phase: "dissipating" });
		expect(gasState({ round: 41, linger: 2 }).increments).toBe(3);
		expect(gasState({ round: 80, linger: 2 })).toEqual({ increments: 0, phase: "gone" });
	});

	it("stops short and clears faster in wind", () => {
		expect(gasState({ round: 20, wind: "moderate", linger: 8 }).increments).toBe(3);
		expect(gasState({ round: 6, wind: "light", linger: 2 }).increments).toBe(4);
		expect(gasState({ round: 17, wind: "light", linger: 2 })).toEqual({ increments: 3, phase: "dissipating" });
		expect(gasState({ round: 0, wind: "strong", linger: 8 }).increments).toBe(1);
		expect(gasState({ round: 1, wind: "strong", linger: 8 }).phase).toBe("gone");
	});

	it("raises smoke and breath DCs with each save", () => {
		expect(smokeDc(0)).toBe(15);
		expect(smokeDc(3)).toBe(18);
		expect(breathSaveDc({ rounds: 20, con: 10, previous: 0 })).toBeNull();
		expect(breathSaveDc({ rounds: 21, con: 10, previous: 2 })).toBe(12);
		// A diver holds 15 × Con minutes, 10 rounds each (p449).
		expect(breathSaveDc({ rounds: 1500, con: 10, previous: 0, minutes: 150 })).toBeNull();
		expect(breathSaveDc({ rounds: 1501, con: 10, previous: 0, minutes: 150 })).toBe(10);
	});
});

describe("fire", () => {
	it("sets characters alight from 10 damage", () => {
		expect(fireIgnites(9)).toBe(false);
		expect(fireIgnites(10)).toBe(true);
	});

	it("burns down, holds or spreads at the end of a round", () => {
		// DC 10 + half of 10 = 15.
		expect(fireRoundEnd({ damage: 10, result: 22 })).toEqual({ dc: 15, damage: 5, spread: 0, grows: false, burnsDown: true });
		expect(fireRoundEnd({ damage: 10, result: 16 })).toEqual({ dc: 15, damage: 10, spread: 0, grows: false, burnsDown: false });
		expect(fireRoundEnd({ damage: 11, result: 7 })).toEqual({ dc: 15, damage: 11, spread: 2, grows: true, burnsDown: false });
		expect(fireGrows(98, 5)).toBe(100);
	});

	it("spreads from the edge in the direction rolled", () => {
		const burning = [{ x: 5, y: 5 }];
		expect(spreadFire(burning, [5])).toEqual([{ x: 5, y: 6 }]);
		expect(spreadFire(burning, [1, 1])).toEqual([{ x: 5, y: 4 }, { x: 5, y: 3 }]);
		expect(spreadFire([{ x: 5, y: 5 }, { x: 6, y: 5 }], [3])).toEqual([{ x: 7, y: 5 }]);
	});

	it("douses, halves and takes the higher fire", () => {
		expect(douse(5, 3)).toBe(2);
		expect(douse(2, 6)).toBe(0);
		expect(halve(5)).toBe(2);
		expect(burningDamage(5, 13)).toBe(13);
		expect(burningDamage(5, 0)).toBe(5);
	});

	it("scars once 25 is passed", () => {
		expect(scars(20, 24)).toBe(false);
		expect(scars(20, 25)).toBe(true);
		expect(scars(26, 30)).toBe(false);
	});
});

describe("special ammunition", () => {
	it("drops cluster bomblets that follow a saving character on 8 or less", () => {
		expect(CLUSTER.damage).toBe("4d10");
		expect(clusterLeap(8)).toBe(true);
		expect(clusterLeap(9)).toBe(false);
	});

	it("splashes half to the rest of the square", () => {
		expect(splashDamage(15)).toBe(7);
	});

	it("tells what kind of area an attack leaves", () => {
		expect(areaKind({ ammo: "beehive", blast: true }).kind).toBe("cone");
		expect(areaKind({ cone: true, blast: true }).kind, "a gadget's cone blast").toBe("cone");
		expect(areaKind({ ammo: "cluster" }).kind).toBe("cluster");
		expect(areaKind({ ammo: "illumination", blast: true }).kind).toBe("light");
		expect(areaKind({ ammo: "gas" })).toMatchObject({ kind: "gas", contagion: "blisterAgent", blinding: true });
		expect(areaKind({ ammo: "smoke" })).toMatchObject({ kind: "gas", smoke: true });
		expect(areaKind({ name: "Grenade, smoke (×5)", smokeQuality: true })).toMatchObject({ kind: "gas", smoke: true });
		expect(areaKind({ name: "Grenade, tear gas (×3)", blast: true })).toMatchObject({ kind: "gas", contagion: "blisterAgent" });
		expect(areaKind({ types: ["fire"], blast: true, name: "Grenade, white phosphorus" })).toMatchObject({ kind: "blast", smoke: true, fire: true });
		expect(areaKind({ types: ["explosive"], blast: true })).toMatchObject({ kind: "blast", fire: false });
		expect(areaKind({ types: ["lethal"] })).toBeNull();
	});
});

describe("blastArea", () => {
	it("is a fixed explosive blast, its feet the increment's unless given", () => {
		expect(blastArea(2)).toMatchObject({ kind: "blast", increment: 2, feet: 10, deviates: false, category: "explosive", fire: false });
		expect(blastArea(1, 5)).toMatchObject({ increment: 1, feet: 5 });
	});
});

describe("suffocation (p351)", () => {
	it("drops a special character's vitality, then wounds; knocks anyone else out, then they die", () => {
		expect(suffocation({ special: true, stage: "failed" })).toEqual({ vitality: 0, status: null });
		expect(suffocation({ special: false, stage: "failed" })).toEqual({ status: "unconscious" });
		expect(suffocation({ special: true, stage: "stillAirless" })).toEqual({ wounds: 0, status: "dying" });
		expect(suffocation({ special: false, stage: "stillAirless" })).toEqual({ status: "dying" });
	});
});

describe("height above a fire (p339; M142)", () => {
	it("leaves anyone 10 ft. or more above a fire immune to it", () => {
		expect(ABOVE_FIRE).toBe(10);
		expect(aboveFire(10, 0)).toBe(true);
		expect(aboveFire(9, 0)).toBe(false);
		expect(aboveFire(30, 25)).toBe(false);
		expect(aboveFire(35, 25)).toBe(true);
		// A fire with no elevation of its own burns at the ground.
		expect(aboveFire(10, null)).toBe(true);
		expect(aboveFire(undefined, null)).toBe(false);
	});
});

describe("acid on carried items (p335; M142)", () => {
	it("hits one item a die spent, at most 3", () => {
		expect(ACID_ITEMS.most).toBe(3);
		expect([0, 1, 2, 3, 4].map(acidItemCount)).toEqual([0, 1, 2, 3, 3]);
	});
});

describe("safeRegionData (M149)", () => {
	const options = { flagKey: "sys", visibilities: [0, 1, 2] };
	const circle = { type: "circle", x: 50, y: 60, radius: 25 };

	it("keeps what the system draws", () => {
		const data = { name: "Smoke", color: "#ff6a00", shapes: [circle], displayMeasurements: true, visibility: 2, flags: { sys: { hazard: "gas" } } };
		expect(safeRegionData(data, options)).toEqual(data);
	});

	it("drops behaviours, ownership and other modules' flags", () => {
		const data = {
			name: "x", shapes: [circle], flags: { sys: { a: 1 }, other: { b: 2 } },
			behaviors: [{ type: "executeScript", system: { source: "evil()" } }], ownership: { default: 3 }, visibility: 9
		};
		const clean = safeRegionData(data, options);
		expect(clean).not.toHaveProperty("behaviors");
		expect(clean).not.toHaveProperty("ownership");
		expect(clean).not.toHaveProperty("visibility");
		expect(clean.flags).toEqual({ sys: { a: 1 } });
	});

	it("refuses a Region without the system's flags or a usable shape", () => {
		expect(safeRegionData({ shapes: [circle], flags: {} }, options)).toBe(null);
		expect(safeRegionData({ shapes: [{ type: "token" }], flags: { sys: {} } }, options)).toBe(null);
		expect(safeRegionData({ shapes: [{ type: "circle", x: "1", y: 0, radius: 1 }], flags: { sys: {} } }, options)).toBe(null);
		expect(safeRegionData({ shapes: [{ type: "polygon", points: [0, 0, 1] }], flags: { sys: {} } }, options)).toBe(null);
	});

	it("keeps a blast's polygon and a cone's curvature", () => {
		const polygon = { type: "polygon", points: [0, 0, 10, 0, 10, 10], origin: { x: 5, y: 5 } };
		const cone = { type: "cone", x: 0, y: 0, radius: 50, angle: 90, rotation: 45, curvature: "round" };
		expect(safeRegionData({ shapes: [polygon, cone], flags: { sys: {} } }, options).shapes).toEqual([polygon, cone]);
	});
});

describe("safeHazardArgs (M149)", () => {
	it("keeps a gas cloud's fields and drops the rest", () => {
		const args = { scene: "s", name: "Tear gas", point: { x: 10, y: 20 }, increment: 2, smoke: 1, contagion: "anthrax", aimed: null, evil: true };
		expect(safeHazardArgs("gas", args)).toEqual({ name: "Tear gas", point: { x: 10, y: 20 }, increment: 2, smoke: true, contagion: "anthrax", aimed: null });
		expect(safeHazardArgs("gas", { ...args, increment: 0 })).toBe(null);
		expect(safeHazardArgs("gas", { ...args, increment: 1e9 }).increment).toBe(40);
	});

	it("holds a fire to its squares and a known lasting fire", () => {
		const fire = safeHazardArgs("fire", { name: "x", squares: [{ x: 0, y: 0 }], damage: 3.7, lasting: "napalm" });
		expect(fire).toEqual({ name: "x", squares: [{ x: 0, y: 0 }], damage: 3, lasting: "" });
		expect(safeHazardArgs("fire", { squares: [{ x: 0 }] })).toBe(null);
		expect(safeHazardArgs("fire", { squares: Array.from({ length: 500 }, () => ({ x: 0, y: 0 })) }).squares).toHaveLength(400);
	});

	it("takes only dice for a light's burn, and refuses an unknown kind", () => {
		expect(safeHazardArgs("light", { point: null, feet: 100, burn: "2d6", rounds: 3 }).burn).toBe("2d6");
		expect(safeHazardArgs("light", { burn: "1d6[fire]{x}" }).burn).toBe("");
		expect(safeHazardArgs("flood", {})).toBe(null);
	});
});

describe("stepOutOfRing (p338; M150)", () => {
	const zero = { x: 10, y: 10, size: 1 };
	const ringOf = (square) => circleRing(square, zero);

	it("moves a made save to the nearest square of the next increment out", () => {
		// Two squares east of Ground Zero is ring 2; the nearest ring-3 square is one further east.
		expect(stepOutOfRing({ from: { x: 12, y: 10 }, ring: 2, ringOf })).toEqual({ x: 13, y: 10 });
	});

	it("goes round a square someone stands in", () => {
		const blocked = (square) => square.x === 13 && square.y === 10;
		const step = stepOutOfRing({ from: { x: 12, y: 10 }, ring: 2, ringOf, blocked });
		expect(ringOf(step)).toBe(3);
		expect(step).not.toEqual({ x: 13, y: 10 });
	});

	it("moves a bigger token clear of the ring with all of it, and finds nothing when hemmed in", () => {
		const step = stepOutOfRing({ from: { x: 11, y: 10 }, size: 2, ring: 1, ringOf });
		for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) expect(ringOf({ x: step.x + i, y: step.y + j })).toBeGreaterThan(1);
		expect(stepOutOfRing({ from: { x: 12, y: 10 }, ring: 2, ringOf, blocked: () => true })).toBe(null);
	});
});
