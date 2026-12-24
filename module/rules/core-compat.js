/**
 * Core-version glue, no book page: the pure half of module/foundry-compat.js (M211). Foundry 13 and 14 spell some
 * things differently (an update's deletions, an Active Effect's duration, a Region's shapes, the chat modes); these
 * translate between the spellings without touching Foundry, so they can be tested here. The rules they serve cite
 * their own pages where they are used (p348 for round durations, p345–347 for cones).
 */

/** Seconds in each unit an effect's duration may be given in. */
export const DURATION_UNIT_SECONDS = Object.freeze({ seconds: 1, minutes: 60, hours: 3600, days: 86400 });

/**
 * v13's spelling of an update key that deletes `path`: the leaf prefixed `-=`, given the value null.
 * @param {string} path A dotted path.
 * @returns {string}
 */
export function deletionKey(path) {
	const i = path.lastIndexOf(".");
	return `${path.slice(0, i + 1)}-=${path.slice(i + 1)}`;
}

/**
 * v13's spelling of an update key that replaces `path` whole: the leaf prefixed `==`.
 * @param {string} path A dotted path.
 * @returns {string}
 */
export function replacementKey(path) {
	const i = path.lastIndexOf(".");
	return `${path.slice(0, i + 1)}==${path.slice(i + 1)}`;
}

/**
 * An effect's duration in rounds (or minutes), or none, in v14's shape. A rounds expiry event has to be named:
 * Foundry only fills it in for a duration given at construction.
 * @param {number} [value]
 * @param {"rounds"|"minutes"|"seconds"|"hours"|"days"} [units="rounds"]
 * @returns {{value: number|null, units: string, expiry: string|null, expired: boolean}}
 */
export const durationOf = (value, units = "rounds") => (value > 0
	? { value, units, expiry: units === "rounds" ? "turnStart" : null, expired: false }
	: { value: null, units: "seconds", expiry: null, expired: false });

/**
 * An effect's start with its fight and combatant as ids, as the rest of the system compares them. Foundry 14's start
 * fields hold the Combat and Combatant documents once read, not their ids (F-172): a document gives its id, a fight or
 * combatant that's gone gives null, and an id stays as it is.
 * @param {{time?: number|null, combat?: object|string|null, combatant?: object|string|null, initiative?: number|null,
 *   round?: number|null, turn?: number|null}|null} start
 * @returns {{time: number|null, combat: string|null, combatant: string|null, initiative: number|null, round: number|null,
 *   turn: number|null}|null}
 */
export function startWithIds(start) {
	if (!start) return null;
	const idOf = (value) => (value && typeof value === "object" ? value.id ?? value._id ?? null : value || null);
	return {
		time: start.time ?? null, combat: idOf(start.combat), combatant: idOf(start.combatant), initiative: start.initiative ?? null,
		round: start.round ?? null, turn: start.turn ?? null
	};
}

/**
 * A v14-shaped duration and start as v13 stores them: `rounds` or `turns` as they are, any length of time in
 * `seconds`, and the start in `startTime`, `combat`, `startRound` and `startTurn`. A duration with no value has no end.
 * @param {{value: number|null, units: string}} duration
 * @param {{time?: number|null, combat?: string|null, round?: number|null, turn?: number|null}|null} [start]
 * @returns {object}
 */
export function toV13Duration(duration, start = null) {
	const value = Number(duration?.value);
	const units = duration?.units ?? "rounds";
	const length = !(value > 0) ? {}
		: units === "rounds" ? { rounds: value }
			: units === "turns" ? { turns: value }
				: DURATION_UNIT_SECONDS[units] ? { seconds: value * DURATION_UNIT_SECONDS[units] } : {};
	return {
		seconds: null, rounds: null, turns: null, ...length,
		startTime: start?.time ?? null,
		combat: start?.combat ?? null,
		startRound: start?.round ?? null,
		startTurn: start?.turn ?? null
	};
}

/**
 * The rounds that have gone by since an effect began, counted at the start of each Initiative Count (p348): the
 * rounds between its start and now, never fewer than none.
 * @param {{round?: number|null}|null} start
 * @param {number} round The fight's round now.
 * @returns {number}
 */
export const roundsElapsed = (start, round) => Math.max(0, (Number(round) || 0) - (Number(start?.round) || 0));

/**
 * The seconds an effect lasts, or null for one with no end in time (rounds with no round length).
 * @param {{value: number|null, units: string}} duration
 * @param {number} roundTime Seconds in a round.
 * @returns {number|null}
 */
export function durationSeconds(duration, roundTime) {
	const value = Number(duration?.value);
	if (!(value > 0)) return null;
	const units = duration.units ?? "rounds";
	if (units === "rounds" || units === "turns") return roundTime > 0 ? value * roundTime : null;
	return DURATION_UNIT_SECONDS[units] ? value * DURATION_UNIT_SECONDS[units] : null;
}

/**
 * A v13 duration read back in v14's shape, with what's left of it: the largest unit that measures a length of time
 * exactly, rounds as rounds. What's left is counted in rounds from the start's round in the fight it began in (p348),
 * and by the clock outside it, as v14 counts it.
 * @param {object} source The effect's stored v13 duration.
 * @param {object} [now]
 * @param {object|null} [now.start] When it began, as effectStart reads it.
 * @param {number} [now.worldTime=0]
 * @param {number} [now.roundTime=0] Seconds in a round.
 * @param {{id: string, round: number}|null} [now.combat] The fight it began in, while that fight goes on.
 * @returns {{value: number|null, units: string, expiry: string|null, remaining: number|null, secondsRemaining: number|null}}
 */
export function fromV13Duration(source, { start = null, worldTime = 0, roundTime = 0, combat = null } = {}) {
	const rounds = Number(source?.rounds) || Number(source?.turns) || 0;
	const seconds = Number(source?.seconds) || 0;
	const begin = start ?? { time: source?.startTime ?? null, combat: source?.combat ?? null, round: source?.startRound ?? null };
	if (rounds > 0) {
		const units = Number(source?.rounds) > 0 ? "rounds" : "turns";
		const inFight = combat && begin.combat && combat.id === begin.combat;
		let remaining;
		if (inFight) remaining = Math.max(0, rounds - roundsElapsed(begin, combat.round));
		else if (roundTime > 0 && Number.isFinite(begin.time)) remaining = Math.max(0, rounds - (worldTime - begin.time) / roundTime);
		else remaining = rounds;
		return { value: rounds, units, expiry: "turnStart", remaining, secondsRemaining: roundTime > 0 ? remaining * roundTime : null };
	}
	if (seconds > 0) {
		const units = ["days", "hours", "minutes", "seconds"].find((unit) => seconds % DURATION_UNIT_SECONDS[unit] === 0);
		const each = DURATION_UNIT_SECONDS[units];
		const secondsRemaining = Math.max(0, seconds - (Number.isFinite(begin.time) ? worldTime - begin.time : 0));
		return { value: seconds / each, units, expiry: null, remaining: secondsRemaining / each, secondsRemaining };
	}
	return { value: null, units: "seconds", expiry: null, remaining: null, secondsRemaining: null };
}

/**
 * A duration made some rounds longer, in v14's shape: an interrupted Concentration check's round that doesn't count
 * (p103). One in rounds or turns gains them as they are; one in a length of time gains their seconds and is told in
 * seconds from then on; one with no end stays as it is.
 * @param {{value: number|null, units: string}} duration The length it was given (effectLength).
 * @param {number} rounds
 * @param {number} roundTime Seconds in a round.
 * @returns {{value: number, units: string}|null} Null when there's nothing to lengthen.
 */
export function lengthenedDuration(duration, rounds, roundTime) {
	const value = Number(duration?.value);
	const more = Number(rounds);
	if (!(value > 0) || !(more > 0)) return null;
	const units = duration.units ?? "rounds";
	if (units === "rounds" || units === "turns") return { value: value + more, units };
	if (!DURATION_UNIT_SECONDS[units] || !(roundTime > 0)) return null;
	return { value: value * DURATION_UNIT_SECONDS[units] + more * roundTime, units: "seconds" };
}

/**
 * Whether a rounds effect runs out as a combatant starts its turn (p348, "Full-Round Effects"): it runs from the start
 * of the prompting character's Initiative Count to the start of that character's count the given number of rounds
 * later, so it is due when the combatant starting its turn is the one it began with and that many rounds have gone by.
 * Initiative Counts move every round, so this follows the combatant, never a turn index. Mirrors v14's `turnStart`
 * expiry.
 * @param {{value: number|null, start: object|null}} effect Its length in rounds and its start (effectStart).
 * @param {{round: number, combatantId: string}} turn The turn starting.
 * @returns {boolean}
 */
export function dueAtTurnStart({ value, start }, { round, combatantId }) {
	if (!(Number(value) > 0) || !start?.combatant || start.combatant !== combatantId) return false;
	return roundsElapsed(start, round) >= Number(value);
}

/**
 * Whether an effect has run out by the clock: one begun outside a fight, or one measured in minutes or longer, ends
 * once the world's time passes its start and its length, rounds counting `roundTime` seconds each, as v14 ends them.
 * @param {{value: number|null, units: string, start: object|null}} effect
 * @param {number} worldTime
 * @param {number} roundTime
 * @returns {boolean}
 */
export function dueByTime({ value, units, start }, worldTime, roundTime) {
	const seconds = durationSeconds({ value, units }, roundTime);
	if (seconds === null || !Number.isFinite(start?.time)) return false;
	return worldTime >= start.time + seconds;
}

/** v14's chat modes by v13's names, and v13's by v14's. */
const V13_CHAT_MODES = Object.freeze({ public: "publicroll", gm: "gmroll", blind: "blindroll", self: "selfroll" });
const V14_CHAT_MODES = Object.freeze(Object.fromEntries(Object.entries(V13_CHAT_MODES).map(([v14, v13]) => [v13, v14])));

/**
 * A chat mode named either way, in the spelling one core reads: v14's `public`, `gm`, `blind`, `self` (and `ic`), or
 * v13's `publicroll`, `gmroll`, `blindroll`, `selfroll`. A name neither knows is passed through.
 * @param {string|null|undefined} mode
 * @param {number} generation
 * @returns {string|null|undefined}
 */
export function chatModeFor(mode, generation) {
	if (mode == null) return mode;
	return generation >= 14 ? V14_CHAT_MODES[mode] ?? mode : V13_CHAT_MODES[mode] ?? mode;
}

/**
 * Region data in v13's shape: v13 knows no polygon `origin` and no `displayMeasurements`, so each origin is kept in the
 * system's flags (`shapes[i].origin`) and the measurements dropped. Data already without them is unchanged.
 * @param {object} data v14-shaped Region data or a partial update holding `shapes`.
 * @param {string} flagKey The system's flag scope.
 * @returns {object}
 */
export function toV13RegionData(data, flagKey) {
	if (!data || typeof data !== "object") return data;
	const { displayMeasurements: _measure, ...rest } = data;
	if (!Array.isArray(rest.shapes)) return rest;
	const origins = rest.shapes.map((shape) => (shape?.type === "polygon" && shape.origin ? { origin: { x: shape.origin.x, y: shape.origin.y } } : {}));
	const shapes = rest.shapes.map((shape) => {
		if (shape?.type !== "polygon" || !("origin" in shape)) return shape;
		const { origin: _origin, ...plain } = shape;
		return plain;
	});
	// With no origin to keep, the flags are left as given: an update may set them by dotted keys beside its shapes,
	// which a `flags` object added after them would overwrite.
	if (!origins.some((entry) => entry.origin)) return { ...rest, shapes };
	const flags = { ...rest.flags, [flagKey]: { ...rest.flags?.[flagKey], shapes: origins } };
	return { ...rest, shapes, flags };
}

/**
 * A Region's shape as v14 holds it: on v13, a polygon's origin merged back from the system's flags.
 * @param {object|undefined} shape The stored shape.
 * @param {object|undefined} systemFlags The Region's flags in the system's scope.
 * @param {number} index Which shape it is.
 * @returns {object|undefined}
 */
export function fromV13Shape(shape, systemFlags, index) {
	if (shape?.type !== "polygon" || shape.origin) return shape;
	const origin = systemFlags?.shapes?.[index]?.origin;
	return origin ? { ...shape, origin: { x: origin.x, y: origin.y } } : shape;
}
