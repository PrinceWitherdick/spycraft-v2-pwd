import { t, warn } from "../../i18n.js";
import { altitudeAfter, altitudeSmash, edgeBetween } from "../../rules/conflict-scenes.js";
import { quickOpen } from "../../rules/conflict-endings.js";
import { SIDES, chaseDistance, chaseSpeed, otherSide, roleOf, sideOf } from "../../rules/conflicts.js";
import { chaseClasses, chaseTops, groupGap, sideDrivers, sideVehicles } from "../../rules/chase-fleet.js";
import { enginePowered } from "../../rules/vehicle-qualities.js";
import { AIR_VEHICLES, chaseRangeFeet } from "../../rules/vehicles.js";
import { SETTINGS, getSetting } from "../../settings.js";
import { addStatuses } from "../conditions.js";
import { aboardOf, crashOnFoot, crashVehicle, trapVehicle } from "../vehicles.js";
import { documentOf as actorOf } from "../vehicle-feats.js";
import { sideName } from "./run.js";
import { noteLeftover } from "./undo-notes.js";

// ---------- Chases and vehicles ----------

/**
 * The vehicles a side rides in, as actors (p367; M158).
 * @param {object} side
 * @returns {Actor[]}
 */
export const sideVehicleActors = (side) => sideVehicles(side).map(actorOf).filter((actor) => actor?.type === "vehicle");

/**
 * Stop the Prey's vehicles in a chase the Predator won, unable to move this scene (p369).
 * @param {object} conflict
 */
export const trapPreyVehicles = (conflict) => Promise.all(sideVehicleActors(conflict.sides[sideOf(conflict, "prey")]).map(trapVehicle));

/**
 * The vehicles a chase's sides ride in, every one of each side's (p367; M158).
 * @param {object} conflict
 * @returns {Actor[]}
 */
export const chaseSideVehicles = (conflict) => SIDES.flatMap((side) => sideVehicleActors(conflict.sides[side]));

/**
 * The speed everyone in a chase goes (Table 6.1 *): the Room's share of the slowest top MPH of every vehicle in it.
 * @param {object} conflict
 * @returns {number|null}
 */
export const chaseSpeedOf = (conflict) => chaseSpeed(conflict.setup?.room, chaseTops(conflict));

/**
 * How a vehicle on a side of an active chase moves (p367, Table 6.1; M158): everyone in a chase is traveling, at the
 * chase's speed, whether or not the vehicle was set moving. Null for a vehicle in no chase, or out of it.
 * @param {Actor|null|undefined} vehicle
 * @returns {{mph: number}|null}
 */
export function chaseMotion(vehicle) {
	if (vehicle?.type !== "vehicle") return null;
	for (const conflict of Object.values(getSetting(SETTINGS.conflicts) ?? {})) {
		if (conflict.type !== "chase" || conflict.status !== "active") continue;
		if (!SIDES.some((side) => sideVehicles(conflict.sides[side]).includes(vehicle.uuid))) continue;
		return { mph: chaseSpeedOf(conflict) ?? vehicle.system.currentMph ?? 0 };
	}
	return null;
}

/**
 * The vehicles in the chases run alongside a combat, which burn fuel with its rounds (p367).
 * @param {Combat} combat
 * @returns {Actor[]}
 */
export function chaseVehicles(combat) {
	return chasesIn(combat).flatMap(chaseSideVehicles);
}

/**
 * The vehicles in every active chase, with a combat or without: their rounds burn their fuel (p367).
 * @returns {Actor[]}
 */
export const chasingVehicles = () => Object.values(getSetting(SETTINGS.conflicts) ?? {})
	.filter((conflict) => conflict.type === "chase" && conflict.status === "active").flatMap(chaseSideVehicles);

/**
 * The active chases run alongside a combat.
 * @param {Combat} combat
 * @returns {object[]}
 */
const chasesIn = (combat) => Object.values(getSetting(SETTINGS.conflicts) ?? {})
	.filter((conflict) => conflict.type === "chase" && conflict.status === "active" && conflict.combat === combat.id);

/**
 * Who holds a side's Smash Defense: its vehicle, or its roller on foot (p367).
 * @param {object} side
 * @returns {Actor|null}
 */
export const smashHolder = (side) => actorOf(side?.vehicle) ?? actorOf(side?.roller);

/**
 * A Prey who spends a Smash point gains +4 Defense until the start of their next Initiative Count (p367): on their
 * vehicle, or themselves on foot. The combat ends it as that count comes round (module/documents/combat.js); a chase
 * on its own, as its next round begins.
 * @param {object} conflict
 * @param {string} sideKey
 */
export async function grantSmashDefense(conflict, sideKey) {
	const holder = smashHolder(conflict.sides[sideKey]);
	const combat = conflict.combat ? game.combats.get(conflict.combat) : null;
	if (holder) noteLeftover("status");
	if (holder) await addStatuses(holder, ["smashDefense"], { flags: { round: combat?.round ?? 0 } });
}

/**
 * What crashes when a chase side, or one of its participants, fails a Crisis (p367, p369): the vehicle they drive, or
 * the side's leader for its roller (M158); on foot the runner, or every runner for "".
 * @param {object} conflict
 * @param {string} sideKey
 * @param {string} [only] Who failed; "" for the whole side.
 * @returns {{vehicles: Actor[], runners: Actor[]}}
 */
export function crashTargets(conflict, sideKey, only = "") {
	const side = conflict.sides[sideKey];
	const vehicles = sideVehicles(side);
	if (vehicles.length) {
		const drivers = sideDrivers(side);
		const index = only ? drivers.indexOf(only) : -1;
		const picked = !only ? vehicles : [vehicles[index >= 0 ? index : 0]];
		return { vehicles: picked.map(actorOf).filter((actor) => actor?.type === "vehicle"), runners: [] };
	}
	const runners = side.actors.map(actorOf).filter((entry) => entry?.system.isCharacter);
	return { vehicles: [], runners: only ? runners.filter((entry) => entry.uuid === only) : runners };
}

/**
 * Everyone a crash takes out of a chase with it (p367): a vehicle, its driver and those aboard; or the runner.
 * @param {{vehicles: Actor[], runners: Actor[]}} targets crashTargets'.
 * @returns {string[]} UUIDs.
 */
export const crashedOut = ({ vehicles, runners }) => [...vehicles.flatMap((vehicle) => [vehicle.uuid, ...aboardOf(vehicle).map((actor) => actor.uuid)]), ...runners.map((actor) => actor.uuid)];

/**
 * A side that failed a chase's Crisis check crashes (p367): its vehicle at the chase's speed (Table 6.1), or each
 * participant on foot for 1d4 lethal collision damage. Bail Out!'s Long Gone crashes a side the same way (p193).
 * Those it crashes stay on the side: the caller, in the conflict queue, takes them out (dropFromSide).
 * @param {object} conflict
 * @param {string} sideKey
 * @param {object} [options]
 * @param {string} [options.reason] Why, for the crash card: a failed Crisis check by default.
 * @param {string} [options.only] The one who failed their own Crisis check (p369; M123, M158); "" for all.
 * @param {{vehicles: Actor[], runners: Actor[]}} [options.targets] crashTargets', read before the side changed.
 * @param {number|null} [options.mph] The chase's speed before they left it.
 */
export async function crashSide(conflict, sideKey, {
	reason = t("spycraft.conflict.crisisFailed.chase", { name: sideName(conflict, sideKey) }), only = "", targets = null, mph = null
} = {}) {
	const { vehicles, runners } = targets ?? crashTargets(conflict, sideKey, only);
	const speed = mph ?? chaseSpeedOf(conflict);
	for (const vehicle of vehicles) await crashVehicle(vehicle, { mph: speed ?? vehicle.system.currentMph, reason, leave: false });
	for (const actor of runners) await crashOnFoot(actor, reason, { leave: false });
}

/**
 * Everyone a chase side stands for: its actors, its vehicles, and those aboard them.
 * @param {object} side
 * @returns {Set<string>} UUIDs.
 */
function sideMembers(side) {
	const vehicles = sideVehicles(side);
	const aboard = vehicles.map(actorOf).flatMap((vehicle) => [vehicle?.system?.driver, ...(vehicle?.system?.occupants ?? [])]);
	return new Set([...(side.actors ?? []), side.roller, ...vehicles, ...sideDrivers(side), ...aboard].filter(Boolean));
}

/**
 * The active chases an actor or vehicle takes part in, with its side in each.
 * @param {Actor} actor
 * @returns {{conflict: object, side: string}[]}
 */
export function chaseSidesOf(actor) {
	if (!actor) return [];
	return Object.values(getSetting(SETTINGS.conflicts) ?? {})
		.filter((conflict) => conflict.type === "chase" && conflict.status === "active")
		.flatMap((conflict) => SIDES.filter((side) => sideMembers(conflict.sides[side]).has(actor.uuid)).map((side) => ({ conflict, side })));
}

/**
 * How far an attack between two sides of an active chase reaches (p367): the Lead in feet, by Table 6.2's shortest
 * distance a point, with the target pilot's Smash points added to the Lead. With them, what each side's Attack and
 * Defense Advantages give the attack (p369).
 * @param {Actor} attacker
 * @param {Actor} target
 * @returns {{feet: number, lead: number, smash: number, per: number, room: string, edge: object}|null} Null when they
 *   aren't on opposite sides.
 */
export function chaseRange(attacker, target) {
	if (!attacker || !target) return null;
	for (const conflict of Object.values(getSetting(SETTINGS.conflicts) ?? {})) {
		if (conflict.type !== "chase" || conflict.status !== "active") continue;
		const [a, b] = SIDES.map((side) => sideMembers(conflict.sides[side]));
		const targetSide = a.has(attacker.uuid) && b.has(target.uuid) ? SIDES[1] : b.has(attacker.uuid) && a.has(target.uuid) ? SIDES[0] : null;
		if (!targetSide) continue;
		const per = perLeadOf(conflict);
		const smash = conflict.setup?.smash?.side === targetSide ? conflict.setup.smash.points : 0;
		const edge = edgeBetween(conflict.sides[otherSide(targetSide)].edge, conflict.sides[targetSide].edge);
		return { feet: chaseRangeFeet({ lead: conflict.lead, perLead: per, smash }), lead: Math.max(0, conflict.lead), smash, per, room: conflict.setup?.room ?? "open", edge };
	}
	return groupRange(attacker, target);
}

/**
 * How far an attack reaches between two groups of a chain, or two hunters, that aren't one pair (p366; M158): the
 * groups stand on one line by each pair's Lead (groupGap). Smash isn't counted, being a pair's own, and each side's
 * Attack and Defense Advantage counts from its own pair (p369).
 * @param {Actor} attacker
 * @param {Actor} target
 * @returns {{feet: number, lead: number, smash: number, per: number, room: string, edge: object}|null}
 */
function groupRange(attacker, target) {
	const pairs = Object.values(getSetting(SETTINGS.conflicts) ?? {})
		.filter((conflict) => conflict.type === "chase" && conflict.status === "active" && ["chain", "hunters"].includes(conflict.group?.kind));
	const spot = (uuid, group) => {
		for (const pair of group) {
			for (const key of SIDES) if (sideMembers(pair.sides[key]).has(uuid)) return { pair, key, order: pair.group.order ?? 0, role: roleOf(pair, key) };
		}
		return null;
	};
	for (const id of new Set(pairs.map((conflict) => conflict.group.id))) {
		const group = pairs.filter((conflict) => conflict.group.id === id);
		const from = spot(attacker.uuid, group);
		const to = spot(target.uuid, group);
		const kind = group[0].group.kind;
		// Two of one group are no chase's distance apart: the map says how far.
		if (!from || !to || groupOf(kind, from) === groupOf(kind, to)) continue;
		const feet = [];
		for (const pair of group) feet[pair.group.order ?? 0] = chaseRangeFeet({ lead: pair.lead, perLead: perLeadOf(pair) });
		const per = perLeadOf(to.pair);
		const gap = groupGap(kind, feet, from, to);
		const edge = edgeBetween(from.pair.sides[from.key].edge, to.pair.sides[to.key].edge);
		return { feet: gap, lead: Math.round(gap / Math.max(1, per)), smash: 0, per, room: to.pair.setup?.room ?? "open", edge };
	}
	return null;
}

/**
 * Which group of a pursuit a pair's side is (p366): a chain's hunter is the Predator of its pair and the Prey of the
 * next; every pair of several hunters shares one Prey.
 * @param {"chain"|"hunters"} kind
 * @param {{order: number, role: string}} spot
 * @returns {string}
 */
const groupOf = (kind, { order, role }) => (kind === "chain" ? String(role === "predator" ? order + 1 : order) : role === "predator" ? `hunter${order}` : "prey");

/**
 * Those in a chase run alongside a combat who drive, pilot or run, and so have 1 half action in its Step 4 (p367): each
 * side's driver, or on foot its characters. Passengers act as standard.
 * @param {Combat|null} combat
 * @returns {Set<string>} UUIDs.
 */
export function chaseOperators(combat) {
	const operators = new Set();
	if (!combat) return operators;
	for (const conflict of chasesIn(combat)) {
		for (const key of SIDES) {
			const side = conflict.sides[key];
			// Each vehicle's driver (M158).
			const vehicles = sideVehicleActors(side);
			if (vehicles.length) {
				for (const vehicle of vehicles) if (vehicle.system.driver) operators.add(vehicle.system.driver);
			} else for (const uuid of side.actors ?? []) if (actorOf(uuid)?.system?.isCharacter) operators.add(uuid);
		}
	}
	return operators;
}

/**
 * The vehicle a character drives or pilots in an active chase, with a combat or without (p367): whoever does has 1 half
 * action a round, and fires its full-action weapons by multi-tasking (p299; M121). Null for anyone else.
 * @param {Actor|null|undefined} actor
 * @returns {Actor|null}
 */
export function chasePilotOf(actor) {
	for (const { conflict, side } of chaseSidesOf(actor)) {
		const vehicle = drivenOnSide(conflict.sides[side], actor);
		if (vehicle) return vehicle;
	}
	return null;
}

/**
 * The vehicle on a chase side a character drives (M158).
 * @param {object} side
 * @param {Actor} actor
 * @returns {Actor|null}
 */
function drivenOnSide(side, actor) {
	return sideVehicleActors(side).find((vehicle) => vehicle.system.driver === actor.uuid) ?? null;
}

/**
 * The round of the chase a character drives or pilots in, as "chase id:round", for marking what they did in it when no
 * combat counts the rounds. Null for anyone not piloting in a chase.
 * @param {Actor|null|undefined} actor
 * @returns {string|null}
 */
export function chasePilotRound(actor) {
	for (const { conflict, side } of chaseSidesOf(actor)) {
		if (drivenOnSide(conflict.sides[side], actor)) return `${conflict.id}:${conflict.round}`;
	}
	return null;
}

/**
 * Whether a chase side flies an air vehicle.
 * @param {object} side
 * @returns {boolean}
 */
export const flies = (side) => AIR_VEHICLES.includes(actorOf(side?.vehicle)?.system?.vehicleType);

/**
 * Whether a chase side flies a powered air vehicle, the only kind to gain Smash (p367): not a glider, parachute or
 * balloon.
 * @param {object} side
 * @returns {boolean}
 */
const holdsSmash = (side) => flies(side) && enginePowered(actorOf(side?.vehicle)?.system?.qualityList ?? []);

/**
 * Table 6.2's feet a Lead point for a chase.
 * @param {object} conflict
 * @returns {number}
 */
const perLeadOf = (conflict) => chaseFeet(conflict).feet;

/**
 * Table 6.2's distance a Lead point for a chase, the shortest of every vehicle in it, and whether they're mismatched
 * (p366; M158).
 * @param {object} conflict
 * @returns {{feet: number, mismatched: boolean}}
 */
export function chaseFeet(conflict) {
	const { classes, closing } = chaseClasses(conflict);
	return chaseDistance(classes, closing);
}

/**
 * Whether a chase not yet under way is between vehicles too mismatched for rounds, so one opposed check settles it
 * (p366).
 * @param {object} conflict
 * @returns {boolean}
 */
export const mismatchedChase = (conflict) => conflict.type === "chase" && quickOpen(conflict) && chaseFeet(conflict).mismatched;

/**
 * Smash from the sides' altitudes (p367), set on the chase, when the GC changes one.
 * @param {object} conflict
 */
function smashFromAltitude(conflict) {
	const altitude = conflict.setup.altitude ?? {};
	// Until both altitudes are known they say nothing, so Smash set by hand or earned in play stays.
	if (!SIDES.every((side) => Number.isFinite(altitude[side]))) return;
	conflict.setup.smash = altitudeSmash({
		altitude, powered: Object.fromEntries(SIDES.map((side) => [side, holdsSmash(conflict.sides[side])])), per: perLeadOf(conflict)
	});
}

/**
 * A chase after the GC changes a value in the tracker (module/actions/conflict/kinds.js patch).
 * @param {object} conflict
 * @param {string} path
 * @param {unknown} value
 */
export function chasePatch(conflict, path, value) {
	// Only a powered aircraft gains Smash (p367), and altitude decides who holds it, and how much.
	if (path === "setup.smash.side" && value && !holdsSmash(conflict.sides[value])) {
		conflict.setup.smash = { side: null, points: 0 };
		warn("spycraft.conflictScenes.smashNeedsAircraft");
	}
	if (/^setup\.altitude\.[ab]$/.test(path)) {
		foundry.utils.setProperty(conflict, path, value === "" || value == null || !Number.isFinite(Number(value)) ? null : Number(value));
		smashFromAltitude(conflict);
	}
}

/**
 * Keep the altitudes in step with Smash changed in play (p367): the holder climbs or dives with each point.
 * @param {object} conflict
 * @param {{side: string|null, points: number}} before
 */
export function altitudeWithSmash(conflict, before) {
	if (conflict.type !== "chase" || !conflict.setup.altitude) return;
	conflict.setup.altitude = altitudeAfter(conflict.setup.altitude, before, conflict.setup.smash, perLeadOf(conflict));
}
