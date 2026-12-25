/**
 * Electronic gear (p278–279): computers' Power Ratings and the software they
 * run, networking computers (Table 4.63), and signals with their degradation
 * (Table 4.64) and interference (Table 4.65). Pure functions with no Foundry
 * dependency. Page numbers are PDF page indexes (printed page + 2).
 */

/** The four kinds of signal (p278). */
export const SIGNAL_TYPES = Object.freeze(["radar", "radio", "sonar", "thermal"]);

/** Feet in a mile, for ranges printed in miles. */
export const MILE = 5280;

/*
 * The pick kinds by name below are the fallback for items whose kind isn't
 * entered (module/rules/gear-kinds.js); everything else reads the item's kind.
 */

/**
 * A computer pick by its name: "Computer, laptop" or "Computer, desktop" (Table 4.9).
 * @param {string} name
 * @returns {boolean}
 */
export const isComputer = (name) => /^computer\s*,/i.test(String(name ?? "").trim());

/**
 * A software pick by its name: "Computer software" or "Software, Virus" (Table 4.9, p279).
 * @param {string} name
 * @returns {boolean}
 */
export const isSoftware = (name) => /^(?:computer\s+)?software\b/i.test(String(name ?? "").trim());

/**
 * A jammer pick by its name (Table 4.9).
 * @param {string} name
 * @returns {boolean}
 */
export const isJammer = (name) => /^jammer\b/i.test(String(name ?? "").trim());

/**
 * A Power Rating column as a number: the first number printed, so a range
 * such as "3–4" reads as its lower end until the owner types the one picked.
 * @param {string|number|null|undefined} text
 * @returns {number|null}
 */
export function powerNumber(text) {
	if (typeof text === "number") return Number.isFinite(text) ? text : null;
	const match = String(text ?? "").match(/-?\d+/);
	return match ? Number(match[0]) : null;
}

/**
 * A computer's Power Rating after a virus's damage (p279): at 0 or below it's
 * broken until repaired (p278).
 * @param {number|null} rating
 * @param {number} [lost=0]
 * @returns {{power: number|null, broken: boolean}}
 */
export function computerPower(rating, lost = 0) {
	if (rating == null) return { power: null, broken: false };
	const power = rating - Math.max(0, lost);
	return { power, broken: power <= 0 };
}

/**
 * Software a computer runs (p278): together its programs' Power Ratings may be
 * at most twice the computer's.
 * @param {number} computer The computer's Power Rating.
 * @param {number[]} running The Power Ratings of the programs running on it.
 * @returns {{total: number, limit: number, over: boolean}}
 */
export function softwareLoad(computer, running) {
	const total = running.reduce((sum, power) => sum + Math.max(0, power ?? 0), 0);
	const limit = 2 * Math.max(0, computer ?? 0);
	return { total, limit, over: total > limit };
}

/**
 * Whether one more program fits on a computer (p278).
 * @param {number} computer
 * @param {number[]} running
 * @param {number} program
 * @returns {boolean}
 */
export const softwareFits = (computer, running, program) => !softwareLoad(computer, [...running, program]).over;

/** Table 4.63 (p278): Challenges and DC by the number of machines networked. */
export const NETWORK_MACHINES = Object.freeze([
	{ most: 2, challenges: 1, dc: 15 },
	{ most: 10, challenges: 2, dc: 20 },
	{ most: 50, challenges: 4, dc: 30 },
	{ most: Infinity, challenges: 6, dc: 40 }
]);

/** Table 4.63 (p278): what the highest Power Rating of any machine in the network adds. */
export const NETWORK_POWER = Object.freeze([
	{ most: 2, challenges: 0, dc: 0 },
	{ most: 4, challenges: 1, dc: 5 },
	{ most: 7, challenges: 2, dc: 10 },
	{ most: Infinity, challenges: 4, dc: 20 }
]);

/**
 * Networking computers (Table 4.63, p278): a Complex Computers (Int) Task. A
 * network needs at least 2 machines.
 * @param {object} network
 * @param {number} network.machines
 * @param {number} network.highestPower The highest Power Rating of any machine in it.
 * @returns {{challenges: number, dc: number}|null}
 */
export function networkTask({ machines, highestPower }) {
	if (!(machines >= 2)) return null;
	const count = NETWORK_MACHINES.find((row) => machines <= row.most);
	const power = NETWORK_POWER.find((row) => Math.max(0, highestPower ?? 0) <= row.most);
	return { challenges: count.challenges + power.challenges, dc: count.dc + power.dc };
}

/**
 * A range printed in feet or miles, in feet: "500 ft.", "1,000 ft.", "5 miles",
 * "1/4 mile". Anything else (a person, "per vision", "global") is null.
 * @param {string|null|undefined} text
 * @returns {number|null}
 */
export function rangeFeet(text) {
	const value = String(text ?? "").replace(/,/g, "").trim().toLowerCase();
	const match = value.match(/^(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?\s*(ft|feet|foot|mi|miles?)\b/);
	if (!match) return null;
	const amount = Number(match[1]) / (match[2] ? Number(match[2]) : 1);
	return Math.round(match[3].startsWith("f") ? amount : amount * MILE);
}

/**
 * The signal range increments between two points (p278): partial increments
 * count as whole ones.
 * @param {number} feet
 * @param {number} increment
 * @returns {number}
 */
export const signalIncrements = (feet, increment) => (increment > 0 ? Math.ceil(Math.max(0, feet) / increment) : Infinity);

/**
 * How far a jamming signal reaches into a signal (p278): its Power Rating, less
 * the jamming range increments from its point of origin to where the two
 * overlap. Whole increments are counted, so a jammer is at full strength
 * within its first increment, as a city's interference is inside its limits.
 * @param {{power: number, increment: number|null, feet: number}} jammer `increment` null for a jammer whose reach
 *   isn't measured in increments (a mountain in the way).
 * @returns {number}
 */
export function jammingCut({ power, increment, feet }) {
	const increments = increment > 0 ? Math.floor(Math.max(0, feet) / increment) : 0;
	return Math.max(0, (power ?? 0) - increments);
}

/** Table 4.64 (p278): the Electronics DC to pick up a degraded signal, by range increments: base − 2 × its Power Rating. */
export const SIGNAL_DEGRADATION = Object.freeze({ 6: 30, 7: 35, 8: 40, 9: 50, 10: 60 });

/** Signals reach 5 range increments clearly, and up to 10 degraded (p278). */
export const SIGNAL_REACH = Object.freeze({ clear: 5, most: 10 });

/**
 * Whether a receiver picks up a signal (p278), and how:
 * - `clear` within 5 increments: a radio tuned to it, or a sensor of its type, picks it up;
 * - `degraded` at 6–10: an Electronics (Int) check against Table 4.64's DC;
 * - `lost` beyond 10;
 * - `jammed` when interference brings its Power Rating to 0 or below.
 * Each jamming signal that overlaps it lowers its Power Rating (jammingCut).
 * @param {object} signal
 * @param {number} signal.power The signal's Power Rating.
 * @param {number} signal.increment Its range increment, in feet.
 * @param {number} signal.feet The distance from its point of origin to the receiver.
 * @param {{power: number, increment: number|null, feet: number}[]} [signal.jammers]
 * @returns {{status: "clear"|"degraded"|"lost"|"jammed", increments: number, power: number, dc: number|null}}
 */
export function signalReception({ power, increment, feet, jammers = [] }) {
	const increments = signalIncrements(feet, increment);
	const left = (power ?? 0) - jammers.reduce((sum, jammer) => sum + jammingCut(jammer), 0);
	if (left <= 0) return { status: "jammed", increments, power: left, dc: null };
	if (increments > SIGNAL_REACH.most) return { status: "lost", increments, power: left, dc: null };
	if (increments <= SIGNAL_REACH.clear) return { status: "clear", increments, power: left, dc: null };
	return { status: "degraded", increments, power: left, dc: SIGNAL_DEGRADATION[increments] - 2 * left };
}

/**
 * Table 4.65 (p279): circumstances that interfere with a signal as a jamming
 * signal does. `increment` is in feet; null for a mountain, which jams only a
 * signal it stands directly between. `area` marks a city's interference, at full
 * strength anywhere within its limits; `weather` one measured horizontally, at
 * full strength anywhere beneath it.
 */
export const INTERFERENCE = Object.freeze({
	highTension: { power: 1, increment: 10 },
	urban: { power: 2, increment: MILE / 4, area: true },
	factory: { power: 3, increment: 100 },
	thunderstorm: { power: 4, increment: MILE / 4, weather: true },
	aurora: { power: 4, increment: MILE, weather: true },
	mountain: { power: 5, increment: null },
	meltdown: { power: 8, increment: 10 * MILE },
	detonation: { power: 10, increment: 10 * MILE }
});

/**
 * An encrypted radio's signal, translated with Analysis/Decipher (p279): DC 5 × its Power Rating.
 * @param {number} power
 * @returns {number}
 */
export const decipherDc = (power) => 5 * Math.max(0, power ?? 0);

/**
 * Whether an item sends encrypted signals (p279): the encrypted tactical radio and the SATCOM terminal, marked so in
 * their names.
 * @param {{name?: string}|string|null|undefined} item
 * @returns {boolean}
 */
export const isEncrypted = (item) => /\bencrypted\b/i.test(typeof item === "string" ? item : item?.name ?? "");

/**
 * The shortest distance from a point to the straight line between two others,
 * as a jamming signal overlapping a signal's path anywhere between its point of
 * origin and the receiver (p278). Any units, as long as they agree.
 * @param {{x: number, y: number}} point
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @returns {number}
 */
export function distanceToPath(point, from, to) {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const length = dx * dx + dy * dy;
	const along = length ? Math.min(1, Math.max(0, ((point.x - from.x) * dx + (point.y - from.y) * dy) / length)) : 0;
	return Math.hypot(point.x - (from.x + along * dx), point.y - (from.y + along * dy));
}

/** The two programs that fight over a computer (p279). */
export const PROGRAM_KINDS = Object.freeze(["virus", "antiVirus"]);

/**
 * A pick by its name as one of the two programs that fight over a computer:
 * "Software, Virus" and "Software, Anti-Virus" (p279). The items read it from
 * module/rules/gear-kinds.js, which falls back to the name.
 * @param {string} name
 * @returns {"virus"|"antiVirus"|null}
 */
export function programKind(name) {
	const value = String(name ?? "").trim().toLowerCase();
	if (/\banti-?virus\b/.test(value)) return "antiVirus";
	if (/\bvirus\b/.test(value)) return "virus";
	return null;
}

/** The software a hack reads (p279, p374–376): Trace and Probe open Strategies and set their checks' DCs, Security the system's rating. */
export const HACKING_SOFTWARE = Object.freeze(["trace", "probe", "security"]);

/** Each kind's word in a program's name. */
const HACKING_SOFTWARE_WORDS = Object.freeze(Object.fromEntries(HACKING_SOFTWARE.map((kind) => [kind, new RegExp(`\\b${kind}\\b`)])));

/**
 * A program by its name as one of the kinds a hack reads: "Software, Trace", "Software, Probe" and "Software, Security"
 * (p279).
 * @param {string} name
 * @returns {"trace"|"probe"|"security"|null}
 */
export function hackingSoftwareKind(name) {
	const value = String(name ?? "").trim().toLowerCase();
	return HACKING_SOFTWARE.find((kind) => HACKING_SOFTWARE_WORDS[kind].test(value)) ?? null;
}

/**
 * The Power Rating of each kind of software a hack reads, the best running of each, 0 for none (p279, p374–376).
 * @param {{name: string, power: number}[]} programs The programs running on the side's computer.
 * @returns {{trace: number, probe: number, security: number}}
 */
export function hackingSoftware(programs = []) {
	const ratings = Object.fromEntries(HACKING_SOFTWARE.map((kind) => [kind, 0]));
	for (const { name, power } of programs) {
		const kind = hackingSoftwareKind(name);
		if (kind) ratings[kind] = Math.max(ratings[kind], Math.trunc(Number(power) || 0));
	}
	return ratings;
}

/**
 * What a Virus takes from a computer's Power Rating (p279): its own Power
 * Rating, less that of the Anti-Virus running on the computer.
 * @param {number} virus
 * @param {number} [antiVirus=0]
 * @returns {number}
 */
export const virusDamage = (virus, antiVirus = 0) => Math.max(0, (virus ?? 0) - Math.max(0, antiVirus ?? 0));

/**
 * Removing a Virus (p279): hours equal to its Power Rating and a Computers (Int)
 * check, DC 5 × its Power Rating, with the Hands-On tag.
 * @param {number} power
 * @returns {{hours: number, dc: number}}
 */
export const virusRemoval = (power) => ({ hours: Math.max(0, power ?? 0), dc: 5 * Math.max(0, power ?? 0) });
