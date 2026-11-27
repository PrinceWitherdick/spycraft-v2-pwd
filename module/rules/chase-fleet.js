/**
 * A chase side's vehicles (p365–369; M158): several to a side, each with its own driver, fuel and Crisis check; who
 * is out of the chase; and the stored conflict's shape, with a version to read older ones by. Pure functions with no
 * Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 *
 * A side keeps `vehicles` (UUIDs, its leader first) and `drivers` (by the same index, "" for none). `vehicle` stays
 * the leader's, which the Strategies' requirements and Smash read (p367). `stats` are the leader's Ratings, with
 * `tops` and `classes` for every vehicle, which the chase's speed and its distance a Lead point read (Table 6.1,
 * Table 6.2).
 */

/** The sides of a conflict, as conflicts.js keys them. */
const SIDE_KEYS = Object.freeze(["a", "b"]);

/**
 * The stored conflict's shape (M158). 0, or no version, is the shape before it: one vehicle a side, in `vehicle`.
 * 1 adds `vehicles`, `drivers`, `typed`, `shift` and `stats.tops` and `stats.classes` to each side.
 */
export const CONFLICT_VERSION = 1;

/**
 * A side's vehicles, its leader first (p366).
 * @param {object|null|undefined} side
 * @returns {string[]} UUIDs.
 */
export const sideVehicles = (side) => (Array.isArray(side?.vehicles) ? side.vehicles.filter(Boolean) : side?.vehicle ? [side.vehicle] : []);

/**
 * Who drives each of a side's vehicles, by the same index as sideVehicles. An older side's one vehicle is driven by
 * its roller, as it was set up (p366).
 * @param {object|null|undefined} side
 * @returns {string[]} UUIDs, "" for a vehicle no one drives.
 */
export function sideDrivers(side) {
	const vehicles = sideVehicles(side);
	const drivers = Array.isArray(side?.drivers) ? side.drivers : vehicles.length ? [side?.roller ?? ""] : [];
	return vehicles.map((_vehicle, index) => drivers[index] ?? "");
}

/**
 * The top MPH of each of a side's vehicles, its leader's first, or its one entry on foot (null). The leader's is
 * `stats.top`, which the GC may have typed.
 * @param {object|null|undefined} side
 * @returns {(number|null)[]}
 */
export const sideTops = (side) => [side?.stats?.top ?? null, ...(Array.isArray(side?.stats?.tops) ? side.stats.tops.slice(1) : [])];

/**
 * Table 6.2's row for each of a side's vehicles, or its one row on foot. The leader's is `stats.chaseClass`, which the
 * GC may have picked.
 * @param {object|null|undefined} side
 * @returns {string[]}
 */
export const sideClasses = (side) => [side?.stats?.chaseClass ?? "foot", ...(Array.isArray(side?.stats?.classes) ? side.stats.classes.slice(1) : [])];

/**
 * Every vehicle's top MPH in a chase, both sides', for the speed everyone goes at (Table 6.1 *: the slowest vehicle's).
 * @param {object} conflict
 * @returns {(number|null)[]}
 */
export const chaseTops = (conflict) => SIDE_KEYS.flatMap((key) => sideTops(conflict.sides?.[key]));

/**
 * Every vehicle's Table 6.2 row in a chase, with whether its side closes in (Table 6.2 *), for the distance a Lead
 * point (the shortest of any involved vehicle, p366).
 * @param {object} conflict
 * @returns {{classes: string[], closing: boolean[]}}
 */
export function chaseClasses(conflict) {
	const classes = [];
	const closing = [];
	for (const key of SIDE_KEYS) {
		for (const entry of sideClasses(conflict.sides?.[key])) {
			classes.push(entry);
			closing.push(Boolean(conflict.setup?.closeIn?.[key]));
		}
	}
	return { classes, closing };
}

/**
 * Whether a chase is Ship against Ship (Table 6.2 **, p367): every participant a ship, on both sides. Its rounds take
 * 2 minutes.
 * @param {object} conflict
 * @returns {boolean}
 */
export function shipsOnly(conflict) {
	const sides = SIDE_KEYS.map((key) => sideClasses(conflict.sides?.[key]));
	return sides.every((classes) => classes.length > 0 && classes.every((entry) => entry === "ship"));
}

/**
 * The vehicle with the fastest top MPH in a chase (Table 6.1 **): whoever pilots it gains the Room's bonus with every
 * Maneuver check of the chase. None on a tie for the fastest, and none for a side on foot.
 * @param {object} conflict
 * @returns {{side: string, index: number, top: number}|null} Its side and its index among that side's vehicles.
 */
export function fastestVehicle(conflict) {
	const entries = SIDE_KEYS.flatMap((side) => sideTops(conflict.sides?.[side]).map((top, index) => ({ side, index, top })))
		.filter((entry) => Number.isFinite(entry.top) && entry.top > 0);
	if (!entries.length) return null;
	const top = Math.max(...entries.map((entry) => entry.top));
	const fastest = entries.filter((entry) => entry.top === top);
	return fastest.length === 1 ? fastest[0] : null;
}

/**
 * Which of a side's vehicles a pilot drives, for their own Maneuver checks (Table 6.1 **): its index, the leader's (0)
 * for the side's roller or anyone not driving one, and null for a side on foot.
 * @param {object} side
 * @param {string} [pilot] The roller's UUID.
 * @returns {number|null}
 */
export function pilotIndex(side, pilot = "") {
	const drivers = sideDrivers(side);
	if (!drivers.length) return null;
	const index = pilot ? drivers.indexOf(pilot) : -1;
	return index >= 0 ? index : 0;
}

/**
 * A stored conflict brought up to this version's shape (CONFLICT_VERSION), in place: an older chase side's one vehicle
 * becomes its `vehicles`, driven by its roller.
 * @param {object} conflict
 * @returns {object} The conflict.
 */
export function upgradeConflict(conflict) {
	if (!conflict || (conflict.version ?? 0) >= CONFLICT_VERSION) return conflict;
	for (const key of SIDE_KEYS) {
		const side = conflict.sides?.[key];
		if (!side) continue;
		side.vehicles = sideVehicles(side);
		side.drivers = sideDrivers(side);
		side.typed ??= {};
		side.shift ??= {};
	}
	conflict.version = CONFLICT_VERSION;
	return conflict;
}

/**
 * The statuses that keep a runner from going on with a chase (p367, p369): dead, out cold, or held where they are.
 */
export const RUNNER_STOPPED = Object.freeze(["dead", "dying", "unconscious", "held", "pinned", "paralyzed"]);

/**
 * Why a chase participant can't go on, or null when they can (p367, p292–293): a vehicle destroyed or immobilized,
 * or a runner on foot dead, unconscious or held.
 * @param {object} participant
 * @param {boolean} participant.vehicle
 * @param {string} [participant.state] A vehicle's itemCondition state.
 * @param {boolean} [participant.immobilized]
 * @param {Iterable<string>} [participant.statuses] A runner's.
 * @returns {"destroyed"|"immobilized"|"runner"|null}
 */
export function cantGoOn({ vehicle, state = "", immobilized = false, statuses = [] }) {
	if (vehicle) return state === "destroyed" ? "destroyed" : immobilized ? "immobilized" : null;
	const held = new Set(statuses);
	return RUNNER_STOPPED.some((status) => held.has(status)) ? "runner" : null;
}

/**
 * A chase side with some of its participants taken out of the chase (p367, p369): a vehicle goes with its driver, and
 * whoever else the caller names (those aboard). The leader goes on in the next vehicle, or the next runner rolls.
 * The side is empty, and so out of the chase, once it has no vehicles left (if it had any) or no runners.
 * @param {object} side
 * @param {Iterable<string>} uuids Who's out: vehicles, drivers, passengers, runners.
 * @returns {{side: object, empty: boolean, removed: string[]}} A new side; `removed`, those it held who are now out.
 */
export function dropFromSide(side, uuids) {
	const gone = new Set([...uuids].filter(Boolean));
	const vehicles = sideVehicles(side);
	const drivers = sideDrivers(side);
	for (const [index, vehicle] of vehicles.entries()) if (gone.has(vehicle) && drivers[index]) gone.add(drivers[index]);
	const kept = vehicles.map((_vehicle, index) => index).filter((index) => !gone.has(vehicles[index]));
	const pick = (list) => (Array.isArray(list) && list.length === vehicles.length ? kept.map((index) => list[index]) : list);
	const nextVehicles = kept.map((index) => vehicles[index]);
	const nextDrivers = kept.map((index) => drivers[index]);
	let helpers = (side.helpers ?? []).filter((uuid) => !gone.has(uuid));
	let roller = gone.has(side.roller) ? "" : side.roller ?? "";
	if (!roller) {
		roller = nextDrivers.find(Boolean) ?? helpers[0] ?? "";
		helpers = helpers.filter((uuid) => uuid !== roller);
	}
	const removed = [...new Set([...(side.actors ?? []), side.roller, ...vehicles, ...drivers, ...(side.helpers ?? [])])].filter((uuid) => uuid && gone.has(uuid));
	let stats = side.stats;
	if (stats) {
		const tops = pick(stats.tops);
		const classes = pick(stats.classes);
		stats = { ...stats, tops, classes };
		// A new leader's top MPH and row stand for the side until its Ratings are read afresh (refreshSide).
		if (kept[0] !== 0 && kept.length) {
			if (Array.isArray(tops) && tops.length) stats.top = tops[0];
			if (Array.isArray(classes) && classes.length) stats.chaseClass = classes[0];
		}
	}
	const next = {
		...side,
		actors: (side.actors ?? []).filter((uuid) => !gone.has(uuid)),
		helpers,
		roller,
		vehicles: nextVehicles,
		drivers: nextDrivers,
		vehicle: nextVehicles[0] ?? "",
		stats
	};
	const empty = vehicles.length ? nextVehicles.length === 0 : !roller && helpers.length === 0;
	return { side: next, empty, removed };
}

/**
 * How far apart two participants of a pursuit's group are when they aren't one pair (p366; M158): each pair's Lead is
 * its own, so the groups stand on one line. In a chain each hunter is its pair's distance behind the group it chases;
 * with several hunters each is its pair's distance behind the Prey.
 * @param {"chain"|"hunters"} kind
 * @param {number[]} feet Each pair's distance, by its order in the group.
 * @param {{order: number, role: "predator"|"prey"}} from Where one participant stands: a pair and their role in it.
 * @param {{order: number, role: "predator"|"prey"}} to
 * @returns {number} Feet.
 */
export function groupGap(kind, feet, from, to) {
	const behind = (order) => Math.max(0, Number(feet[order]) || 0);
	const position = ({ order, role }) => {
		// The Prey of a chain's pair is the hunter ahead of it, standing behind every pair in front.
		const prey = kind === "chain" ? -feet.slice(0, order).reduce((sum, _entry, index) => sum + behind(index), 0) : 0;
		return role === "prey" ? prey : prey - behind(order);
	};
	return Math.abs(position(from) - position(to));
}
