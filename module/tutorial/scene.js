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

/** The most who can play as a group: with a guard for each, as many as the rooms hold. */
export const MAX_PLAYERS = 6;

/**
 * The premade agents a player may be given (M215), those with a gun, as the mission ends in a gunfight. The ones who climb
 * well come first, and each player is offered a different one to begin with.
 */
export const TEAM = Object.freeze([
	"923ca6a844098070", "955a0fc72f61e9ae", "1a73ea429acdf51b", "934fb25f8d4ee95a", "c24e603346c61a1a", "90b4abddee2d15c9",
	"62634f6fc7745d8a", "ce61bc5fc02c5895", "cf080be7ec2fece9", "ffc85eadee060758", "39ae751ae70d2afa"
]);

/** Where a group's agents stand as each chapter opens, in squares, in the order they joined. */
const TEAM_PLACES = Object.freeze({
	yard: [[2, 5], [2, 3], [2, 7], [3, 4], [3, 6], [1, 5]],
	over: [[6, 2], [7, 2], [8, 2], [6, 3], [7, 3], [8, 3]],
	round: [[6, 9], [7, 9], [8, 9], [6, 8], [7, 8], [8, 8]],
	office: [[13, 5], [13, 4], [13, 6], [13, 3], [13, 7], [14, 3]],
	desk: [[18, 4], [18, 2], [18, 7], [18, 3], [18, 6], [18, 8]]
});

/** How far left of its agent each guard starts the fight, in squares: 30 ft., or 15. */
const FAR = 6;
const NEAR = 3;

/**
 * Where everyone in a group stands as a chapter opens, in canvas pixels (M215). Alone, a step sets the map as it comes up
 * (STAGES); a group's readers are on different steps, so it's set for all of them at once, between chapters.
 * @param {string} chapter A chapter's id in the group's script.
 * @param {object} options
 * @param {{round: boolean}[]} options.agents The agents, in the order they joined; `round` for one who couldn't climb the wall.
 * @param {boolean} [options.alarmed=false] Whether the guards have reason to come in ready.
 * @returns {{part: string, index: number, x: number, y: number, hidden: boolean}[]} Empty for a chapter that moves nobody.
 */
export function groupPlaces(chapter, { agents, alarmed = false }) {
	const put = (part, index, [x, y], hidden = false) => ({ part, index, x: x * SQUARE, y: y * SQUARE, hidden });
	const each = (place) => agents.map((agent, index) => put("agent", index, place(agent, index)));
	const out = (x, y) => agents.map((_agent, index) => put("guard", index, [x, y + index], true));
	switch (chapter) {
		case "briefing": return [...each((_agent, index) => TEAM_PLACES.yard[index]), ...out(15, 4), put("porter", 0, [17, 3], true)];
		case "hall": return [
			...each(({ round }, index) => TEAM_PLACES[round ? "round" : "over"][index]),
			// One guard walks the hall. The rest are elsewhere until the fight.
			...out(15, 4).map((place) => (place.index ? place : put("guard", 0, [10, 5]))), put("porter", 0, [17, 3], true)
		];
		case "porter": return [...each((_agent, index) => TEAM_PLACES.office[index]), ...out(7, 4), put("porter", 0, [15, 5])];
		case "desk": return [
			...each((_agent, index) => TEAM_PLACES.desk[index]),
			...agents.map((_agent, index) => put("guard", index, [TEAM_PLACES.desk[index][0] - (alarmed ? NEAR : FAR), TEAM_PLACES.desk[index][1]])),
			put("porter", 0, [13, 10], true)
		];
		default: return [];
	}
}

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
 * Whether an agent went round by the yard door: the climb failed, and no boost turned it.
 * @param {Record<string, string>} [results] How the player's steps went.
 * @returns {boolean}
 */
export const wentRound = (results = {}) => "short" in results || (results.climb === "failure" && results.boost !== "success");

/**
 * Whether the guards have reason to come in ready, as when anyone was seen in the hall or the porter wasn't fooled. A
 * step skipped or never come to counts against them, as it does for one person (stageFor).
 * @param {import("../rules/tutorial-group.js").GroupRecord} group
 * @param {(Record<string, string>|undefined)[]} results Each player's.
 * @returns {boolean}
 */
export const isAlarmed = (group, results) => group.known["porter-answer"] !== "success" || results.some((theirs) => theirs?.["hide-result"] !== "success");

/**
 * Where a stage puts its tokens, in canvas pixels.
 * @param {string} key A key of STAGES.
 * @returns {{part: string, x: number, y: number, hidden?: boolean}[]}
 */
export const stagePlaces = (key) => Object.entries(STAGES[key] ?? {}).map(([part, { x, y, ...rest }]) => ({ part, x: x * SQUARE, y: y * SQUARE, ...rest }));
