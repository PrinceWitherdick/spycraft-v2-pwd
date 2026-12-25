/**
 * The tutorial mission's map and cast as data (M214, docs/plans/m213-m215-tutorial.md §3 and §5): the floor plan's walls,
 * where everyone stands as each part begins, and who they're made from. module/actions/tutorial.js makes it all in the
 * world and takes it away. No Foundry globals here, so the distances the fight depends on can be tested.
 *
 * The picture is ours (assets/tutorial/night-desk.svg), drawn to these walls: change one with the other. The yard is on the
 * left, then the back hall, then the front office with the night desk, with the street door on the right.
 */

/** Canvas pixels to a square, which is 5 ft. */
export const SQUARE = 100;

/** The floor plan: 20 squares by 12. */
export const PLAN = Object.freeze({ width: 20 * SQUARE, height: 12 * SQUARE, picture: "assets/tutorial/night-desk.svg" });

/** The walls, each [x1, y1, x2, y2] in squares, with a gap for each doorway. */
const WALLS = Object.freeze([
	// The outside: the back wall the agent climbs, with the yard door at its foot, and the street door across from it.
	[5, 1, 5, 9], [5, 10, 5, 11],
	[5, 1, 19, 1], [5, 11, 19, 11],
	[19, 1, 19, 5], [19, 6, 19, 11],
	// Between the back hall and the office.
	[12, 1, 12, 5], [12, 6, 12, 11]
]);

/** @returns {number[][]} The walls in canvas pixels. */
export const planWalls = () => WALLS.map((wall) => wall.map((at) => at * SQUARE));

/** Who plays each part: the sample each is copied from, by its pack and name. The map shows the last two by what they are. */
export const CAST = Object.freeze({
	agent: Object.freeze({ pack: "agents", id: "923ca6a844098070" }),
	guard: Object.freeze({ pack: "npcs", id: "2efe81ae985ea950" }),
	porter: Object.freeze({ pack: "npcs", id: "64148598fe6496e1" })
});

/** The guard's sidearm: 1d6+1, the lightest in the book's service pistols (p255), so one guard is a fair first fight. */
export const GUARD_WEAPON = Object.freeze({ pack: "weapons", name: "SiG-Sauer P220, .32 ACP" });

/**
 * Where everyone stands as each part begins, in squares from the top left. Anyone not named stays put; `hidden` takes a
 * token out of sight, and false brings it back.
 * @type {Readonly<Record<string, Readonly<Record<string, {x: number, y: number, hidden?: boolean}>>>>}
 */
export const STAGES = Object.freeze({
	yard: Object.freeze({ agent: { x: 2, y: 5 }, guard: { x: 15, y: 9, hidden: true }, porter: { x: 17, y: 3, hidden: true } }),
	// Down inside the wall, or in by the yard door.
	over: Object.freeze({ agent: { x: 6, y: 2 } }),
	round: Object.freeze({ agent: { x: 6, y: 9 } }),
	hall: Object.freeze({ guard: { x: 10, y: 5, hidden: false } }),
	porter: Object.freeze({ agent: { x: 13, y: 5 }, guard: { x: 7, y: 9, hidden: true }, porter: { x: 15, y: 5, hidden: false } }),
	// The fight: across the room when nobody suspects a thing, or half as far.
	deskFar: Object.freeze({ agent: { x: 18, y: 4 }, guard: { x: 12, y: 4, hidden: false }, porter: { x: 13, y: 10, hidden: true } }),
	deskNear: Object.freeze({ agent: { x: 18, y: 4 }, guard: { x: 15, y: 4, hidden: false }, porter: { x: 13, y: 10, hidden: true } })
});

/**
 * How a stage the script names is set, which for the fight depends on how the back hall went: the guard starts across the
 * room only if he neither saw the agent nor had the porter's word that something was wrong.
 * @param {string} stage The step's `stage`.
 * @param {Record<string, string>} [results] How the run's steps ended (module/rules/tutorial.js Progress).
 * @returns {string} A key of STAGES.
 */
export function stageFor(stage, results = {}) {
	if (stage !== "desk") return stage;
	return results["guard-notice"] === "success" && results["porter-answer"] === "success" ? "deskFar" : "deskNear";
}

/**
 * Where a stage puts its tokens, in canvas pixels.
 * @param {string} key A key of STAGES.
 * @returns {{part: string, x: number, y: number, hidden?: boolean}[]}
 */
export const stagePlaces = (key) => Object.entries(STAGES[key] ?? {}).map(([part, { x, y, ...rest }]) => ({ part, x: x * SQUARE, y: y * SQUARE, ...rest }));
