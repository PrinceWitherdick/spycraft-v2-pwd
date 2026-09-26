/**
 * Collision damage (p336–337): Table 5.6, by the Size and speed of whatever
 * does the hitting. Pure functions with no Foundry dependency. Page numbers
 * are PDF page indexes (printed page + 2).
 */

/**
 * Table 5.6: Collision Damage (p337), by the Size letter of the object or
 * character doing the hitting: the damage per 10 MPH an object deals and a
 * character deals, as `[dice, type]` (null for none), and the change to the
 * collision's armor-piercing. Larger things add the takedown quality (**).
 * Vast things are read as Enormous, the table's last row.
 */
export const COLLISION = Object.freeze({
	N: { object: null, character: null, ap: 0, takedown: false },
	F: { object: null, character: null, ap: 0, takedown: false },
	D: { object: ["1", "subdual"], character: null, ap: -4, takedown: false },
	T: { object: ["1d2", "subdual"], character: ["1", "subdual"], ap: -2, takedown: false },
	S: { object: ["1d4", "subdual"], character: ["1d2", "subdual"], ap: -1, takedown: false },
	M: { object: ["1d4", "lethal"], character: ["1", "lethal"], ap: 0, takedown: false },
	L: { object: ["1d6", "lethal"], character: ["1d3", "lethal"], ap: 1, takedown: true },
	H: { object: ["1d8", "lethal"], character: ["1d4", "lethal"], ap: 2, takedown: true },
	G: { object: ["1d12", "lethal"], character: ["1d6", "lethal"], ap: 4, takedown: true },
	C: { object: ["2d10", "lethal"], character: ["1d10", "lethal"], ap: 6, takedown: true },
	E: { object: ["2d12", "lethal"], character: ["1d12", "lethal"], ap: 8, takedown: true }
});

/** Collision damage per this many MPH (Table 5.6). */
export const COLLISION_STEP = 10;

/**
 * A Size letter Table 5.6 has a row for: Vast is read as Enormous, and
 * anything unknown as Medium.
 * @param {string} size
 * @returns {string}
 */
export const collisionSize = (size) => (size === "V" ? "E" : Object.hasOwn(COLLISION, size) ? size : "M");

/**
 * The collision damage something of a Size deals at a speed (p336–337): the
 * table's dice once per full 10 MPH, as lethal collision damage or subdual;
 * armor-piercing of 1 per 10 MPH, changed by the Size but never below 0; and
 * takedown for Large and bigger.
 * @param {object} input
 * @param {string} input.size    The Size letter of whatever hits.
 * @param {number} input.mph     The relative speed.
 * @param {boolean} [input.character=false] A character does the hitting, not an object or vehicle.
 * @returns {{formula: string, types: string[], ap: number, takedown: boolean}|null} Null for no damage.
 */
export function collisionDamage({ size, mph, character = false }) {
	const row = COLLISION[collisionSize(size)];
	const steps = Math.floor(Math.max(0, Number(mph) || 0) / COLLISION_STEP);
	const entry = character ? row.character : row.object;
	if (!entry || steps <= 0) return null;
	const [dice, type] = entry;
	const formula = dice.includes("d") ? `${steps * Number(dice.split("d")[0])}d${dice.split("d")[1]}` : String(steps * Number(dice));
	return {
		formula,
		// Lethal collision damage keeps its own type, which brings stress (p336); subdual stays subdual.
		types: [type === "lethal" ? "collision" : "subdual"],
		ap: Math.max(0, steps + row.ap),
		takedown: row.takedown
	};
}
