import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { sourceRules } from "../rules/feat-rules.js";
import { hasQuality } from "../rules/gear-codes.js";
import {
	VEHICLE_CATEGORIES, aboardCoverStep, aboardRules, jammingGrowth, jammingPower, maneuverErrorCost, openCover, untrainedDriver, untrainedManeuver, visibilityRules
} from "../rules/vehicle-qualities.js";
import { BOOST_MANEUVER_ERROR, raceTireTurning } from "../rules/vehicle-upgrades.js";
import { camouflagedRules } from "../rules/weapons.js";
import { FAMILIAR_FLAG, familiarWith, halvedPenalty } from "../rules/vehicle-feats.js";
import { SYSTEM_ID } from "../system-id.js";
import {
	GUIDANCE_SIGNATURE, VEHICLE_MANEUVER_CHECKS, hazardSpeeds, maneuverCheck, maneuverRules, movementOf, signatureDefense, vehicleHazards
} from "../rules/vehicles.js";
import { tokenCenter } from "./area.js";
import { takeAction } from "./combat-actions.js";
import { hazardQualities } from "./drivers.js";
import { epochs } from "./feat-rules.js";
import { vehicleHazardsAt } from "./map-reading.js";
import { actorToken, actorsInPlay } from "./scene.js";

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
 * The driver of a vehicle, if anyone is driving.
 * @param {Actor} vehicle
 * @returns {Actor|null}
 */
export const driverOf = (vehicle) => (vehicle.system.driver ? fromUuidSync(vehicle.system.driver) : null);

/**
 * Something a vehicle's driver does with it: change the vehicle, charge the driver the action, and say so.
 * @param {Actor} vehicle
 * @param {object} changes
 * @param {"half"|"full"} action
 * @param {string} note
 */
export async function driverAction(vehicle, changes, action, note) {
	await vehicle.update(changes);
	const driver = driverOf(vehicle);
	if (driver) await takeAction(driver, action);
	await postNote(vehicle, note);
}

/**
 * Launch a vehicle's chaff and flares (p294): a half action of its driver's, and until the round ends, thermal-
 * and radar-guided missiles fired at it have 2 more error range (module/actions/attack.js).
 * @param {Actor} vehicle
 */
export async function launchCountermeasures(vehicle) {
	if (!vehicle?.isOwner) return;
	const now = roundKey();
	if (!now) return warn("spycraft.vehicle.countermeasuresNoCombat");
	await driverAction(vehicle, { "system.countermeasures": now }, "half", t("spycraft.vehicle.countermeasuresLaunched", { name: vehicle.name }));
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
 * Who is aboard which vehicle, by uuid. Built when first read and kept until a vehicle's crew, a vehicle token or
 * the scene on the canvas changes (forgetAboard): every agent's and NPC's preparation reads it (drivingOf), and
 * would otherwise scan every actor and token.
 * @type {Map<string, {vehicle: Actor, driver: boolean}>|null}
 */
let aboard = null;

/**
 * Let the aboard index go, to be built afresh when next read. It covers what actorsInPlay({type: "vehicle"}) does:
 * the world's vehicles, and those of the unlinked tokens on the scene being viewed.
 */
export function forgetAboard() {
	aboard = null;
}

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
	// Before the world is ready its actors are still arriving, so the index lasts only the task.
	if (!game.ready) queueMicrotask(forgetAboard);
	return aboard;
}

/**
 * Whether a change to a vehicle actor changes who is aboard it. A synthetic actor's restored delta reports its whole
 * data, which includes the crew.
 * @param {object} changed
 * @returns {boolean}
 */
const crewChanged = (changed) => ["driver", "occupants"].some((key) => key in (changed?.system ?? {}));

/** Called during init: forget the aboard index whenever what it was built from changes. */
export function registerAboardIndex() {
	Hooks.on("updateActor", (actor, changed) => {
		if (actor.type === "vehicle" && crewChanged(changed)) forgetAboard();
	});
	for (const hook of ["createActor", "deleteActor"]) {
		Hooks.on(hook, (actor) => {
			if (actor.type === "vehicle") forgetAboard();
		});
	}
	// An unlinked vehicle token's actor is one of its own; a token whose actor or link changes gets a new one.
	const vehicleToken = (token) => token.baseActor?.type === "vehicle" || token.actor?.type === "vehicle";
	for (const hook of ["createToken", "deleteToken"]) {
		Hooks.on(hook, (token) => {
			if (vehicleToken(token)) forgetAboard();
		});
	}
	Hooks.on("updateToken", (token, changed) => {
		if (vehicleToken(token) && ["actorId", "actorLink", "delta"].some((key) => key in changed)) forgetAboard();
	});
	// The unlinked tokens counted are the viewed scene's.
	for (const hook of ["canvasReady", "canvasTearDown", "ready"]) Hooks.on(hook, forgetAboard);
}

/**
 * Each vehicle's hazards, kept for the task: a driver's rules are read many times in one roll, and each reading
 * would otherwise scan every region on the scene.
 * @type {Map<Actor, import("../rules/vehicles.js").HazardReading>|null}
 */
let hazardReadings = null;

/**
 * What the terrain and weather where a vehicle stands do to it (Table 4.76, p294–295): the scene its token is on,
 * at the token, or the scene being viewed when it has no token. A driver's Rough Riding reads it as off-road (p46, p53).
 * @param {Actor} vehicle
 * @returns {import("../rules/vehicles.js").HazardReading}
 */
export function hazardsOf(vehicle) {
	if (!hazardReadings) {
		hazardReadings = new Map();
		queueMicrotask(() => hazardReadings = null);
	}
	let reading = hazardReadings.get(vehicle);
	if (!reading) hazardReadings.set(vehicle, reading = readHazards(vehicle));
	return reading;
}

/**
 * @param {Actor} vehicle
 * @returns {import("../rules/vehicles.js").HazardReading}
 */
function readHazards(vehicle) {
	const system = vehicle.system;
	const token = actorToken(vehicle);
	const scene = token?.parent ?? (globalThis.canvas?.ready ? canvas.scene : null);
	let point = null;
	try {
		point = token ? tokenCenter(token) : null;
	} catch {
		// A token with no scene grid to measure by counts as the whole scene.
	}
	return vehicleHazards({
		movement: movementOf(system.vehicleType), qualities: hazardQualities(vehicle, driverOf(vehicle)), size: system.sizeCategory || "M",
		// Snow tires read the off-road column in snow (p299; M146).
		snowTires: Boolean(system.snowTires),
		...vehicleHazardsAt(scene, point)
	});
}

/**
 * A vehicle's Turning Rating where it stands (M146): race tires' +1 on a paved road and −1 anywhere else (p298).
 * @param {Actor} vehicle
 * @param {import("../rules/vehicles.js").HazardReading} [hazards]
 * @returns {number|null}
 */
export function turningOf(vehicle, hazards) {
	const system = vehicle.system;
	if (!system.raceTires) return system.turning ?? null;
	return raceTireTurning(system.turning, { movement: movementOf(system.vehicleType), terrainPenalty: (hazards ?? hazardsOf(vehicle)).terrainPenalty });
}

/**
 * The grade of wind where a vehicle is (Table 4.76's wind rows, p295), as the scene's weather sets it: a wind-powered
 * vehicle's sheet names it beside the wind speed the GC gives (p297; M121). "" for none.
 * @param {Actor} vehicle
 * @returns {string} A HAZARD_WEATHER.wind level.
 */
export function sceneWindOf(vehicle) {
	const scene = actorToken(vehicle)?.parent ?? (globalThis.canvas?.ready ? canvas.scene : null);
	return vehicleHazardsAt(scene, null).weather?.wind ?? "";
}

/**
 * A vehicle's cruising and top MPH where it is now, after a hazard that slows it (Table 4.76 ∆, p295).
 * @param {Actor} vehicle
 * @param {import("../rules/vehicles.js").HazardReading} [hazards]
 * @returns {{cruise: number|null, top: number|null}}
 */
export const speedsOf = (vehicle, hazards = hazardsOf(vehicle)) => hazardSpeeds({ cruise: vehicle.system.cruise, top: vehicle.system.top }, hazards.slow);

/**
 * A vehicle's signature Defense and DC against a sensor (Table 4.75, p293–294), by its Size or listed signature Size,
 * its speed and, in a chase, the Maneuvering Room.
 * @param {Actor} vehicle
 * @param {string} kind radar, sonar or thermal; a self-guidance kind (infrared) is read as the signature it tracks.
 * @param {object} [options]
 * @param {string|null} [options.room] A Maneuvering Room grade.
 * @param {{cruise: number|null}} [options.speeds] Its speedsOf, when already worked out.
 * @returns {number|null} Null for a kind it hasn't.
 */
export function signatureOf(vehicle, kind, { room = null, speeds = speedsOf(vehicle) } = {}) {
	const system = vehicle.system;
	const { cruise } = speeds;
	return signatureDefense({
		kind: GUIDANCE_SIGNATURE[kind] ?? kind, size: system.sizeCategory || "M", movement: movementOf(system.vehicleType),
		qualities: system.qualityList ?? [], fast: Number.isFinite(cruise) && system.currentMph > cruise, room,
		// Active jamming gear gives its position away to radar (p296).
		jamming: system.jamming ? jammingGrowth(jammingPower(system.qualityList ?? [])) : 0
	});
}

/**
 * The cover a character has from where they ride (p295–296), in quarters: ½ while exposed firing a firmpoint's weapon
 * (the firmpointGunner status), else an open vehicle's cover for its occupants, or ¾ for a passenger who has shot out
 * through its firing ports (the portGunner status, p297; M146).
 * @param {Actor|null|undefined} actor
 * @returns {number}
 */
export function aboardCoverOf(actor) {
	if (!actor) return 0;
	const gunner = Boolean(actor.statuses?.has("firmpointGunner"));
	const vehicle = gunner ? null : vehicleAboard(actor)?.vehicle;
	const port = Boolean(vehicle?.system.firingPorts && actor.statuses?.has("portGunner"));
	return aboardCoverStep({ gunner, open: vehicle ? openCover(vehicle.system.qualityList ?? []) : null, port });
}

/**
 * Whether a character is untrained with a vehicle (Table 4.71, p291), as far as their skills can be read.
 * @param {Actor} actor
 * @param {Actor} vehicle
 * @returns {boolean}
 */
export function untrainedWith(actor, vehicle) {
	const system = vehicle.system;
	return untrainedDriver(maneuverCheck(system.vehicleType, system.qualityList ?? []), system.vehicleType, actor?.system?.skills, { focus: actor?.type === "agent" }) === true;
}

/**
 * The Drive focus a driver's Maneuver check is made with: their vehicle's category's (Table 4.71, p291; F-046), so the
 * check isn't headed with another focus they hold. Null when the actor drives nothing or the skill isn't the vehicle's
 * Maneuver skill.
 * @param {Actor} actor
 * @param {string} skill
 * @returns {string|null}
 */
export function drivenFocus(actor, skill) {
	const aboard = vehicleAboard(actor);
	if (!aboard?.driver) return null;
	const system = aboard.vehicle.system;
	if (maneuverCheck(system.vehicleType, system.qualityList ?? []).skill !== skill) return null;
	return VEHICLE_CATEGORIES[system.vehicleType]?.focus ?? null;
}

/**
 * Table 4.71's untrained penalty, halved for a character who got the feel of the vehicle this mission (It's All
 * Relative, p83; module/actions/vehicle-feats.js).
 * @param {Actor} actor
 * @param {Actor} vehicle
 * @param {{penalty: number, allowed: boolean}} untrained
 * @returns {{penalty: number, allowed: boolean}}
 */
function familiarUntrained(actor, vehicle, untrained) {
	return hasFeelOf(actor, vehicle) ? { ...untrained, penalty: halvedPenalty(untrained.penalty) } : untrained;
}

/**
 * Whether a character got the feel of a vehicle this mission (It's All Relative, p83; module/actions/vehicle-feats.js).
 * @param {Actor} actor
 * @param {Actor} vehicle
 * @returns {boolean}
 */
const hasFeelOf = (actor, vehicle) => familiarWith(actor.flags?.[SYSTEM_ID]?.[FAMILIAR_FLAG], vehicle.uuid, epochs().mission);

/**
 * It's All Relative's other costs of lacking the vehicle's focus, halved for its driver once they have the feel of it:
 * the ranks lost and the error range added (p83; M99, module/rules/checks.js focusRanks).
 * @param {Actor} actor
 * @param {Actor} vehicle
 * @returns {object[]}
 */
const focusEaseRules = (actor, vehicle) => (hasFeelOf(actor, vehicle)
	? [{ id: "vehicle-focusEase", kind: "effect", key: "focusEase", value: true, when: { check: [...VEHICLE_MANEUVER_CHECKS] } }] : []);

/**
 * The roll rules of the upgrades dropped on a vehicle (a custom appearance's Impress or Intimidate, p298), for those
 * aboard. Their "item" effects are already in the vehicle's numbers.
 * @param {Actor} vehicle
 * @returns {object[]}
 */
function upgradeRollRules(vehicle) {
	return (vehicle.items ?? []).filter((item) => item.type === "upgrade" && item.system.target === "vehicle" && (item.system.condition ?? "intact") === "intact")
		.flatMap((item) => (item.system.rules ?? []).filter((rule) => rule.kind === "modifier" || rule.kind === "note")
			.map((rule) => ({ ...rule, id: `upgrade-${item.id}-${rule.id}`, text: rule.text ?? item.name })));
}

/**
 * The rules a character takes from the vehicle they're aboard (p291–298), worked out as a rule source's:
 * camouflage for its driver, and on their Maneuver checks the terrain, weather, Lift damage, drone control, a running
 * acceleration boost, Table 4.71's untrained penalty and the action dice an error costs; ejection seats, hot, luxury,
 * poor visibility and a custom appearance for anyone inside. They join an actor's rules as the rules are read
 * (actorRules), not as the actor is prepared, so derivation never sees them: they must stay roll modifiers.
 * @param {Actor} actor
 * @returns {object[]}
 */
export function aboardVehicleRules(actor) {
	const aboard = vehicleAboard(actor);
	if (!aboard) return [];
	const { vehicle, driver } = aboard;
	const system = vehicle.system;
	const qualities = system.qualityList ?? [];
	const rules = [
		...aboardRules(qualities, { driver, name: vehicle.name }),
		...visibilityRules(qualities, vehicle.name),
		...upgradeRollRules(vehicle),
		...(driver ? maneuverRules({
			name: vehicle.name, hazards: hazardsOf(vehicle), liftError: system.liftError ?? 0,
			// Simulator Jockey takes no penalty through a drone (p195).
			drone: hasQuality(qualities, "DRN") && !actor.system?.featEffects?.droneControl,
			boostError: system.hasBoost && system.boost > 0 ? BOOST_MANEUVER_ERROR : 0,
			untrained: untrainedWith(actor, vehicle) ? familiarUntrained(actor, vehicle, untrainedManeuver(system.vehicleType, qualities)) : null,
			errorCost: maneuverErrorCost(qualities)
		}) : []),
		...(driver ? focusEaseRules(actor, vehicle) : [])
	];
	if (!rules.length) return [];
	return sourceRules([{ ref: `vehicle:${vehicle.id}`, name: vehicle.name, source: "gear", grants: [], rules, options: [], context: {} }]);
}

/**
 * The rules a character's carried camouflaged weapons give them (CMF; F-063), as a rule source's: a box for +1 to hide
 * the weapon or ambush with it in its terrain (module/rules/weapons.js camouflagedRules).
 * @param {Actor} actor
 * @returns {object[]}
 */
export function camouflagedWeaponRules(actor) {
	const weapons = (actor?.items ?? []).filter((item) => item.type === "weapon" && item.system.carried !== false && hasQuality(item.system.qualityList ?? [], "CMF"))
		.map((item) => ({ name: item.name, qualities: item.system.qualityList }));
	const rules = camouflagedRules(weapons);
	if (!rules.length) return [];
	return sourceRules([{ ref: "camouflaged", name: t("spycraft.weaponQualities.CMF.name"), source: "gear", grants: [], rules, options: [], context: {} }]);
}

