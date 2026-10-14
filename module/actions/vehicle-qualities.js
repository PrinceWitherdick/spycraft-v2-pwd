import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { sourceRules } from "../rules/feat-rules.js";
import { aboardRules } from "../rules/vehicle-qualities.js";
import { takeAction } from "./combat-actions.js";
import { epochs } from "./feat-rules.js";
import { actorsInPlay } from "./scene.js";

/**
 * Vehicle qualities in play (module/rules/vehicle-qualities.js): chaff and
 * flares launched for the round, and the rules a vehicle's qualities give the
 * people aboard.
 */

/**
 * The combat round now, as "<combat>:<round>", or "" outside a combat.
 * @returns {string}
 */
export const roundKey = () => epochs().round;

/**
 * Whether a vehicle launched chaff and flares this round.
 * @param {Actor|null|undefined} vehicle
 * @returns {boolean}
 */
export const launchedThisRound = (vehicle) => Boolean(vehicle?.system.countermeasures) && vehicle.system.countermeasures === roundKey();

/**
 * Launch a vehicle's chaff and flares (p294): a half action of its driver's, and until the round ends, thermal-
 * and radar-guided missiles fired at it have 2 more error range (module/actions/attack.js).
 * @param {Actor} vehicle
 */
export async function launchCountermeasures(vehicle) {
	if (!vehicle?.isOwner) return;
	const now = roundKey();
	if (!now) return warn("spycraft.vehicle.countermeasuresNoCombat");
	await vehicle.update({ "system.countermeasures": now });
	const driver = vehicle.system.driver ? fromUuidSync(vehicle.system.driver) : null;
	if (driver) await takeAction(driver, "half");
	await postNote(vehicle, t("spycraft.vehicle.countermeasuresLaunched", { name: vehicle.name }));
}

/**
 * The vehicle a character is aboard, as its driver or an occupant, among the actors in the world and on the map.
 * @param {Actor} actor
 * @returns {{vehicle: Actor, driver: boolean}|null}
 */
export function vehicleAboard(actor) {
	const uuid = actor?.uuid;
	if (!uuid || actor.type === "vehicle") return null;
	return aboardIndex()?.get(uuid) ?? null;
}

/**
 * Who is aboard which vehicle, by uuid. Built once per task: rules are read many times in one roll or one
 * targeting readout, and each would otherwise scan every actor and token.
 * @type {Map<string, {vehicle: Actor, driver: boolean}>|null}
 */
let aboard = null;

/** @returns {Map<string, {vehicle: Actor, driver: boolean}>|null} Null before the world is ready. */
function aboardIndex() {
	if (aboard) return aboard;
	let vehicles;
	try {
		vehicles = actorsInPlay({ type: "vehicle" });
	} catch {
		// Actors are prepared before the world is ready.
		return null;
	}
	aboard = new Map();
	for (const vehicle of vehicles) {
		const { driver } = vehicle.system;
		const occupants = vehicle.system.occupants ?? [];
		// The first vehicle to name someone is theirs, as its driver before as an occupant.
		for (const [uuid, isDriver] of [[driver, true], ...occupants.map((occupant) => [occupant, false])]) {
			if (uuid && !aboard.has(uuid)) aboard.set(uuid, { vehicle, driver: isDriver });
		}
	}
	queueMicrotask(() => aboard = null);
	return aboard;
}

/**
 * The rules a character takes from the vehicle they're aboard (p294–297), worked out as a rule source's:
 * camouflage for its driver; ejection seats, hot and luxury for anyone inside. They join an actor's rules as the rules
 * are read (actorRules), not as the actor is prepared, so derivation never sees them: they must stay roll modifiers.
 * @param {Actor} actor
 * @returns {object[]}
 */
export function aboardVehicleRules(actor) {
	const aboard = vehicleAboard(actor);
	if (!aboard) return [];
	const { vehicle, driver } = aboard;
	const rules = aboardRules(vehicle.system.qualityList ?? [], { driver, name: vehicle.name });
	if (!rules.length) return [];
	return sourceRules([{ ref: `vehicle:${vehicle.id}`, name: vehicle.name, source: "gear", grants: [], rules, options: [], context: {} }]);
}
