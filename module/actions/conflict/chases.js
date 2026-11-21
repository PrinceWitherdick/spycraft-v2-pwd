import { t, warn } from "../../i18n.js";
import { altitudeAfter, altitudeSmash, edgeBetween } from "../../rules/conflict-scenes.js";
import { SIDES, chaseDistance, chaseSpeed, closingIn, otherSide } from "../../rules/conflicts.js";
import { AIR_VEHICLES, chaseRangeFeet } from "../../rules/vehicles.js";
import { SETTINGS, getSetting } from "../../settings.js";
import { addStatuses } from "../conditions.js";
import { crashOnFoot, crashVehicle } from "../vehicles.js";
import { documentOf as actorOf } from "../vehicle-feats.js";
import { sideName } from "./run.js";

// ---------- Chases and vehicles ----------

/**
 * The vehicles a chase's sides ride in.
 * @param {object} conflict
 * @returns {Actor[]}
 */
export const chaseSideVehicles = (conflict) => SIDES.map((side) => actorOf(conflict.sides[side]?.vehicle)).filter((actor) => actor?.type === "vehicle");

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
	if (holder) await addStatuses(holder, ["smashDefense"], { flags: { round: combat?.round ?? 0 } });
}

/**
 * A side that failed a chase's Crisis check crashes (p367): its vehicle at the chase's speed (Table 6.1), or each
 * participant on foot for 1d4 lethal collision damage. Bail Out!'s Long Gone crashes a side the same way (p193).
 * @param {object} conflict
 * @param {string} sideKey
 * @param {object} [options]
 * @param {string} [options.reason] Why, for the crash card: a failed Crisis check by default.
 * @param {string} [options.only] The one runner on foot who failed their own Crisis check (p369; M123); "" for all.
 */
export async function crashSide(conflict, sideKey, { reason = t("spycraft.conflict.crisisFailed.chase", { name: sideName(conflict, sideKey) }), only = "" } = {}) {
	const side = conflict.sides[sideKey];
	const vehicle = actorOf(side.vehicle);
	if (vehicle) {
		const speed = chaseSpeed(conflict.setup.room, SIDES.map((key) => conflict.sides[key].stats?.top)) ?? vehicle.system.currentMph;
		await crashVehicle(vehicle, { mph: speed, reason });
		return;
	}
	const runners = side.actors.map(actorOf).filter((entry) => entry?.system.isCharacter);
	for (const actor of only ? runners.filter((entry) => entry.uuid === only) : runners) await crashOnFoot(actor, reason);
}

/**
 * Everyone a chase side stands for: its actors, its vehicle, and those aboard the vehicle.
 * @param {object} side
 * @returns {Set<string>} UUIDs.
 */
function sideMembers(side) {
	const vehicle = actorOf(side.vehicle);
	return new Set([...(side.actors ?? []), side.roller, side.vehicle, vehicle?.system.driver, ...(vehicle?.system.occupants ?? [])].filter(Boolean));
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
	return null;
}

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
			const vehicle = actorOf(side.vehicle);
			if (vehicle) {
				if (vehicle.system.driver) operators.add(vehicle.system.driver);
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
		const vehicle = actorOf(conflict.sides[side]?.vehicle);
		if (vehicle?.type === "vehicle" && vehicle.system.driver === actor.uuid) return vehicle;
	}
	return null;
}

/**
 * The round of the chase a character drives or pilots in, as "chase id:round", for marking what they did in it when no
 * combat counts the rounds. Null for anyone not piloting in a chase.
 * @param {Actor|null|undefined} actor
 * @returns {string|null}
 */
export function chasePilotRound(actor) {
	for (const { conflict, side } of chaseSidesOf(actor)) {
		const vehicle = actorOf(conflict.sides[side]?.vehicle);
		if (vehicle?.type === "vehicle" && vehicle.system.driver === actor.uuid) return `${conflict.id}:${conflict.round}`;
	}
	return null;
}

/**
 * Whether a chase side flies a powered air vehicle, the only kind to gain Smash (p367).
 * @param {object} side
 * @returns {boolean}
 */
export const flies = (side) => AIR_VEHICLES.includes(actorOf(side?.vehicle)?.system?.vehicleType);

/**
 * Table 6.2's feet a Lead point for a chase.
 * @param {object} conflict
 * @returns {number}
 */
const perLeadOf = (conflict) => chaseDistance(SIDES.map((side) => conflict.sides[side].stats?.chaseClass), closingIn(conflict)).feet;

/**
 * Smash from the sides' altitudes (p367), set on the chase, when the GC changes one.
 * @param {object} conflict
 */
function smashFromAltitude(conflict) {
	const altitude = conflict.setup.altitude ?? {};
	// Until both altitudes are known they say nothing, so Smash set by hand or earned in play stays.
	if (!SIDES.every((side) => Number.isFinite(altitude[side]))) return;
	conflict.setup.smash = altitudeSmash({
		altitude, powered: Object.fromEntries(SIDES.map((side) => [side, flies(conflict.sides[side])])), per: perLeadOf(conflict)
	});
}

/**
 * What a conflict type does after the GC changes a value in the tracker, by type.
 * @type {Record<string, (conflict: object, path: string, value: unknown) => void>}
 */
export const PATCH_RULES = {
	chase(conflict, path, value) {
		// Only a powered aircraft gains Smash (p367), and altitude decides who holds it, and how much.
		if (path === "setup.smash.side" && value && !flies(conflict.sides[value])) {
			conflict.setup.smash = { side: null, points: 0 };
			warn("spycraft.conflictScenes.smashNeedsAircraft");
		}
		if (/^setup\.altitude\.[ab]$/.test(path)) {
			foundry.utils.setProperty(conflict, path, value === "" || value == null || !Number.isFinite(Number(value)) ? null : Number(value));
			smashFromAltitude(conflict);
		}
	}
};

/**
 * Keep the altitudes in step with Smash changed in play (p367): the holder climbs or dives with each point.
 * @param {object} conflict
 * @param {{side: string|null, points: number}} before
 */
export function altitudeWithSmash(conflict, before) {
	if (conflict.type !== "chase" || !conflict.setup.altitude) return;
	conflict.setup.altitude = altitudeAfter(conflict.setup.altitude, before, conflict.setup.smash, perLeadOf(conflict));
}
