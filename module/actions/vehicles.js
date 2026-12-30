import { appendControls, flagState, postCard, postNote, renderCard } from "../chat/cards.js";
import { cardState, linkedCheckCards } from "../chat/check-card.js";
import { applyThroughBarrier, postDamageCard, registerDamageControls } from "../chat/damage-card.js";
import { money, t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { MANEUVER_CHECKS } from "../rules/athletics.js";
import { hasQuality, qualityValue } from "../rules/gear-codes.js";
import { FIRE_SUPPRESSION, OPEN_CRASH_DAMAGE, crashDcFor, ejectionDamage, openCover } from "../rules/vehicle-qualities.js";
import { boxRef } from "../rules/feat-rules.js";
import { harmOf } from "../rules/vehicle-damage.js";
import { cutHit, ownDamageCuts } from "../rules/hits.js";
import {
	BAIL_OUT_DC,
	FOOT_CRASH,
	FUEL_PER_ROUND,
	accelerate,
	cargoCapacity,
	cargoFits,
	cargoLoad,
	collision,
	crashDamage,
	crashOccupantDamage,
	crashSaveDc,
	diceIn,
	entryFeet,
	fittedToVehicle,
	hazardDamages,
	headCount,
	lossOfControl,
	lossOfControlDc,
	maneuverCheck,
	movementOf,
	trappedIn
} from "../rules/vehicles.js";
import { GEAR_TYPES } from "../config.js";
import { SYSTEM_ID } from "../system-id.js";
import { onceAtATime } from "../queries.js";
import { PILOT_MULTITASK_FLAG } from "../rules/weapon-handling.js";
import { askNumber, chooseOption, confirm, registerCheckFocus, registerCheckSituation, rollSkillCheck } from "./check.js";
import { sceneEpoch } from "./check-results.js";
import { cashOf, recordCash } from "./cash.js";
import { fuelLoadsIn, partitionDrBetween, refuelCost } from "../rules/vehicle-upgrades.js";
import { registerAttackStep } from "./attack-steps.js";
import { actionUpdate } from "./combat-actions.js";
import { addStatuses } from "./conditions.js";
import { applyDamage, registerSaveConsequence } from "./damage.js";
import { chaseMotion, chasePilotRound, chaseVehicles, leaveChases } from "./conflict.js";
import { registerDroneLinks } from "./drone-links.js";
import { combatantOf, onRoundStart } from "./initiative.js";
import { rollSave } from "./save.js";
import { actorsInPlay } from "./scene.js";
import { aboardVehicleRules, drivenFocus, driverOf, hazardsOf, speedsOf, vehicleAboard } from "./vehicle-qualities.js";
import { vehicleCritical } from "./vehicle-damage.js";
import { registerVehicleSensors } from "./vehicle-sensors.js";
import { registerVehicleTravel } from "./vehicle-travel.js";
import { wholeNumber } from "../rules/modifiers.js";
import { watchUpdate } from "./update-before.js";

/**
 * Vehicles outside chases (module/rules/vehicles.js): getting in and out and
 * bailing out, speeding up and stopping, fuel burned each round, collisions,
 * and losing control. When a moving vehicle breaks, or an air vehicle is
 * immobilized or runs dry, a card asks its driver for the Maneuver check that
 * stops it safely, and the GC settles it; destroyed, or its rotors gone, it
 * crashes at once. A crash card rolls the vehicle's collision damage and asks
 * each of those aboard for the Reflex save that spares them half of it, and a
 * collision asks the same of those aboard each vehicle in it. Whoever fires a
 * firmpoint's weapon is exposed at ½ cover until their next count (p291–
 * 295, p336–337, p367). Fuel on the clock is module/actions/vehicle-travel.js,
 * drones' control links module/actions/drone-links.js.
 */

/** Chat flag on a spin-out or forced landing card. */
const CONTROL_FLAG = "lossOfControl";

/** Chat flag on a crash card. */
const CRASH_FLAG = "crash";

/**
 * The actors aboard a vehicle, its driver first, those that still exist.
 * @param {Actor} vehicle
 * @returns {Actor[]}
 */
export function aboardOf(vehicle) {
	const system = vehicle.system;
	const uuids = [...new Set([system.driver, ...(system.occupants ?? [])].filter(Boolean))];
	return uuids.map((uuid) => fromUuidSync(uuid)).filter(Boolean);
}

/**
 * Those physically inside a vehicle, whom a crash or collision throws about: everyone aboard, but a drone's driver
 * is its operator, working it from afar (p294).
 * @param {Actor} vehicle
 * @returns {Actor[]}
 */
export function ridersOf(vehicle) {
	const aboard = aboardOf(vehicle);
	if (!hasQuality(vehicle.system.qualityList ?? [], "DRN")) return aboard;
	return aboard.filter((actor) => actor.uuid !== vehicle.system.driver);
}

/**
 * How many people are inside a vehicle: a crowd, or a skeleton crew sent as one, counts each of its heads (p104, p291).
 * @param {Actor} vehicle
 * @returns {number}
 */
export const headsAboard = (vehicle) => ridersOf(vehicle).reduce((sum, rider) => sum + headCount(rider.system?.crowd), 0);

// ---------- Seats and cargo (p226–227; M121) ----------

/**
 * Something past a vehicle's limits (its seats, its cargo's weight or Size): a player is refused, and the GC is asked
 * whether to allow it anyway.
 * @param {Actor} vehicle
 * @param {string} key  A key under spycraft.vehicle whose `refused` and `ask` texts say what's over.
 * @param {object} data
 * @returns {Promise<boolean>} Whether it goes ahead.
 */
async function gcAllows(vehicle, key, data) {
	if (!game.user.isGM) {
		warn(`spycraft.vehicle.${key}.refused`, data);
		return false;
	}
	return confirm(t("spycraft.vehicle.overTitle", { vehicle: vehicle.name }), t(`spycraft.vehicle.${key}.ask`, data));
}

/**
 * Whether there's a seat for someone getting in (p227): a vehicle seats its crew and passengers, and no more. A drone's
 * operator takes none (p294), and one whose Occupancy isn't on record has no limit.
 * @param {Actor} vehicle
 * @param {Actor} actor
 * @returns {Promise<boolean>}
 */
async function seatFor(vehicle, actor) {
	const system = vehicle.system;
	const seats = system.seats;
	if (!seats || (!system.driver && hasQuality(system.qualityList ?? [], "DRN"))) return true;
	const taken = headsAboard(vehicle);
	const needed = headCount(actor.system?.crowd);
	if (taken + needed <= seats.total) return true;
	return gcAllows(vehicle, "seats", { name: actor.name, vehicle: vehicle.name, seats: seats.total, taken, needed });
}

/**
 * The vehicle upgrades and Mechanisms fitted to a vehicle: the gear a weapon/secondary gear result hits (p293).
 * @param {Actor} vehicle
 * @returns {Item[]}
 */
export const fittingsOf = (vehicle) => vehicle.items.filter(fittedToVehicle);

/**
 * The items a vehicle carries as cargo: every piece of gear on it that isn't fitted to it.
 * @param {Actor} vehicle
 * @returns {Item[]}
 */
export const cargoItemsOf = (vehicle) => vehicle.items.filter((item) => GEAR_TYPES.includes(item.type) && !fittedToVehicle(item));

/**
 * An item's weight as cargo, with how many of it there are.
 * @param {Item} item
 * @returns {{weight: number, quantity: number}}
 */
const cargoWeight = (item) => ({ weight: item.system.carriedWeight ?? item.system.weight ?? 0, quantity: item.system.quantity ?? 1 });

/**
 * What a vehicle carries and may carry (p226–227): its cargo items, their weight, the weight its Cargo column, empty
 * passenger seats and removed seats hold between them, and the items too big for it.
 * @param {Actor} vehicle
 * @returns {{items: Item[], load: number, capacity: ReturnType<typeof cargoCapacity>, over: boolean, misfits: Item[]}}
 */
export function cargoOf(vehicle) {
	const system = vehicle.system;
	const items = cargoItemsOf(vehicle);
	const load = cargoLoad(items.map(cargoWeight));
	const capacity = cargoCapacity({ cargo: system.cargoListed, seats: system.seats, aboard: headsAboard(vehicle) });
	return {
		items, load, capacity, over: Boolean(capacity) && load > capacity.total,
		misfits: items.filter((item) => !cargoFits(item.system.sizeCategory ?? "", system.sizeCategory ?? ""))
	};
}

/** The fields that tie an owned item to others its owner holds, which a copy stowed elsewhere leaves behind. */
const OWNER_LINKS = Object.freeze(["installedIn", "housing", "includedWith", "mountedOn", "runsOn", "stockpileAmmo", "loadedAmmo"]);

/**
 * Stow an item in a vehicle as cargo (p226–227): nothing the vehicle's own Size or bigger, and no more weight than it
 * holds, unless the GC allows it. The item is copied onto the vehicle, and its owner's own entry stops counting as
 * carried.
 * @param {Actor} vehicle
 * @param {Item} item
 * @returns {Promise<Item|null>} The cargo item.
 */
export async function stowCargo(vehicle, item) {
	if (!vehicle?.isOwner || !item || !GEAR_TYPES.includes(item.type) || fittedToVehicle(item)) return null;
	const system = vehicle.system;
	const names = { name: item.name, vehicle: vehicle.name };
	if (!cargoFits(item.system.sizeCategory ?? "", system.sizeCategory ?? "")) {
		const sizes = { size: t(`spycraft.sizes.${item.system.sizeCategory}`), vehicleSize: t(`spycraft.sizes.${system.sizeCategory}`) };
		if (!(await gcAllows(vehicle, "cargo.tooBig", { ...names, ...sizes }))) return null;
	}
	const held = cargoOf(vehicle);
	const weight = cargoLoad([cargoWeight(item)]);
	if (held.capacity && held.load + weight > held.capacity.total
		&& !(await gcAllows(vehicle, "cargo.tooHeavy", { ...names, weight, load: held.load, limit: held.capacity.total }))) return null;
	const data = item.toObject();
	delete data._id;
	for (const key of OWNER_LINKS) if (typeof data.system?.[key] === "string") data.system[key] = "";
	const [stowed] = await vehicle.createEmbeddedDocuments("Item", [data]);
	// Whoever carried it no longer does.
	const owner = item.parent;
	if (stowed && owner?.documentName === "Actor" && owner !== vehicle && item.isOwner && item.system.carried === true) await item.update({ "system.carried": false });
	return stowed ?? null;
}

/**
 * Repaired, as a broken vehicle is (p292–293): its vehicle damage is gone, its redundant systems are whole again
 * (p296), and it has back the qualities critical hits cost it (p296; M121).
 * @param {Actor} vehicle
 */
export async function repairVehicle(vehicle) {
	if (vehicle?.isOwner) await vehicle.update({ "system.harm": harmOf(), "system.redundantSpent": [], "system.criticalsTaken": 0 });
}

/**
 * What decides whether a vehicle loses control, with the speed it was going, and its failed saves (the table's hit
 * effect, module/actions/table-effects.js).
 * @param {Actor} vehicle
 * @returns {import("../rules/vehicles.js").VehicleSnapshot & {mph: number, failedSaves: number}}
 */
function snapshotOf(vehicle) {
	const system = vehicle.system;
	// A vehicle in a chase is moving at the chase's speed (Table 6.1; M158), but not while its own crash plays out.
	const chase = CRASHING.busy(vehicle.uuid) ? null : chaseMotion(vehicle);
	return {
		moving: Boolean(system.moving) || Boolean(chase), state: system.state, immobilized: Boolean(system.immobilized),
		fuel: system.fuelHours ?? null, rotors: Boolean(system.rotorsShattered), mph: chase?.mph ?? system.currentMph ?? 0,
		failedSaves: system.failedSaves ?? 0
	};
}

/**
 * The vehicles crashing on this client, by UUID, one crash each at a time (M158). A chase keeps a vehicle moving until
 * it's out of the chase, so its crash's own damage would otherwise start another crash.
 */
const CRASHING = onceAtATime();

// ---------- Getting in and out ----------

/**
 * Charge getting in or out of a vehicle in a fight (p291): a move action that uses 5, 10 or 60 ft. of its movement.
 * @param {Actor} actor
 * @param {Actor} vehicle
 * @param {"board"|"leave"} kind
 */
async function chargeEntry(actor, vehicle, kind) {
	const feet = entryFeet(vehicle.system.vehicleType, vehicle.system.qualityList ?? []);
	const combatant = combatantOf(actor);
	if (combatant?.combat?.started && combatant.isOwner) {
		await combatant.update({ ...actionUpdate(combatant, "half"), "system.travelled": (combatant.system.travelled ?? 0) + feet });
	}
	await postNote(actor, t(`spycraft.vehicle.${kind}Note`, { name: actor.name, vehicle: vehicle.name, feet }));
}

/**
 * Put a character into a vehicle (p291): its driver if it has none, otherwise aboard. They leave any other vehicle
 * they were in. Past its seats they're refused, unless the GC allows it (p227).
 * @param {Actor} vehicle
 * @param {Actor} actor
 * @returns {Promise<boolean>} Whether they got in.
 */
export async function boardVehicle(vehicle, actor) {
	const system = vehicle.system;
	if (!vehicle.isOwner || actor.type === "vehicle" || system.driver === actor.uuid || system.occupants.includes(actor.uuid)) return false;
	// It seats its crew and passengers and no more, unless the GC lets another in (p227; M121).
	if (!(await seatFor(vehicle, actor))) return false;
	const other = vehicleAboard(actor)?.vehicle;
	if (other && other !== vehicle && other.isOwner) await removeFromVehicle(other, actor.uuid);
	if (!system.driver) await vehicle.update({ "system.driver": actor.uuid });
	else await vehicle.update({ "system.occupants": [...system.occupants, actor.uuid] });
	await chargeEntry(actor, vehicle, "board");
	return true;
}

/**
 * Put someone at a vehicle's wheel as a chase begins (p366, M200), at no cost: they leave any other vehicle they were
 * in, and whoever drove it rides along. A drone's operator is in neither (p294).
 * @param {Actor} vehicle
 * @param {Actor} actor
 */
export async function seatDriver(vehicle, actor) {
	const system = vehicle.system;
	if (!vehicle.isOwner || actor.type === "vehicle" || system.driver === actor.uuid) return;
	const drone = hasQuality(system.qualityList ?? [], "DRN");
	const other = drone ? null : vehicleAboard(actor)?.vehicle;
	if (other && other !== vehicle && other.isOwner) await removeFromVehicle(other, actor.uuid);
	const occupants = system.occupants.filter((uuid) => uuid !== actor.uuid);
	if (system.driver && !drone) occupants.push(system.driver);
	await vehicle.update({ "system.driver": actor.uuid, "system.occupants": occupants });
}

/**
 * Take someone off a vehicle's driver or occupants, at no cost.
 * @param {Actor} vehicle
 * @param {string} uuid
 */
async function removeFromVehicle(vehicle, uuid) {
	const system = vehicle.system;
	const update = {};
	if (system.driver === uuid) update["system.driver"] = "";
	if (system.occupants.includes(uuid)) update["system.occupants"] = system.occupants.filter((entry) => entry !== uuid);
	if (!foundry.utils.isEmpty(update)) await vehicle.update(update);
}

/**
 * A character gets out of a vehicle (p291): a move action and 5, 10 or 60 ft. of movement in a fight.
 * @param {Actor} vehicle
 * @param {Actor} actor
 */
export async function leaveVehicle(vehicle, actor) {
	if (!vehicle.isOwner) return;
	await removeFromVehicle(vehicle, actor.uuid);
	await chargeEntry(actor, vehicle, "leave");
}

/**
 * Bail out of a vehicle (p291): a Reflex save at DC 15, which takes the bailer's bonus 5-ft. step next count either
 * way. The save card's Apply takes them off the vehicle when it succeeds.
 * @param {Actor} vehicle
 * @param {Actor} actor
 * @returns {Promise<ChatMessage|null>}
 */
export function bailOut(vehicle, actor) {
	return rollSave(actor, "reflex", {
		dc: BAIL_OUT_DC,
		reason: t("spycraft.vehicle.bailOutReason", { name: vehicle.name }),
		consequence: { type: "bailOut", onSuccess: true, vehicle: vehicle.uuid, name: vehicle.name }
	});
}

/**
 * What a bail-out's save does: out of the vehicle on a success, still aboard otherwise.
 * @param {Actor} actor
 * @param {{vehicle: string, name: string}} consequence
 * @param {{message: ChatMessage, lines: string[]}} context
 */
async function resolveBailOut(actor, consequence, { message, lines }) {
	if (cardOutcome(cardState(message)).success !== true) {
		lines.push(t("spycraft.vehicle.bailOutFailed", { name: actor.name, vehicle: consequence.name }));
		return;
	}
	const vehicle = fromUuidSync(consequence.vehicle);
	if (vehicle) await removeFromVehicle(vehicle, actor.uuid);
	lines.push(t("spycraft.vehicle.bailedOut", { name: actor.name, vehicle: consequence.name }));
}

// ---------- Speed and fuel ----------

/**
 * Speed a vehicle up for a round (Table 4.74, p293), to no more than its top MPH where it is now.
 * @param {Actor} vehicle
 */
export async function accelerateVehicle(vehicle) {
	const system = vehicle.system;
	if (!vehicle.isOwner) return;
	const stuck = moveRefusal(vehicle);
	if (stuck) return warn(stuck, { name: vehicle.name });
	const hazards = hazardsOf(vehicle);
	if (hazards.impassable) warn("spycraft.vehicleHazards.impassable", { name: vehicle.name });
	// Under sail, the wind's speed is as fast as it goes (p297; M121).
	const sail = system.windPower;
	if (sail && !sail.possible) return warn("spycraft.vehicle.wind.impossible", { name: vehicle.name });
	if (sail && !(sail.mph > 0)) return warn("spycraft.vehicle.wind.becalmed", { name: vehicle.name });
	const top = sail ? sail.mph : speedsOf(vehicle, hazards).top;
	if (!(top > 0)) return warn("spycraft.vehicle.noTopSpeed", { name: vehicle.name });
	// Only its driver's actions change a vehicle's speed (p289–293): none, or one who can take no actions, and it can't
	// speed up (F-037).
	const driver = driverOf(vehicle);
	if (!driver) return warn("spycraft.vehicle.speedNoDriver", { name: vehicle.name });
	if (driver.system?.conditionEffects?.noActions) return warn("spycraft.vehicle.driverCantAct", { name: vehicle.name, driver: driver.name });
	const result = accelerate({ speed: system.moving ? system.currentMph : 0, top, rating: system.acceleration ?? 0, drawn: (system.draftAnimals ?? 0) > 0 });
	await vehicle.update({ "system.moving": true, "system.speed": result.speed });
	await postNote(vehicle, t("spycraft.vehicle.accelerated", { name: vehicle.name, gain: result.gain, speed: result.speed, top }));
}

/** The scene a chase the Predator won trapped the Prey's vehicle in (p369). */
const TRAPPED_FLAG = "chaseTrapped";

/**
 * Whether a vehicle is trapped where a lost chase left it, this scene (p369).
 * @param {Actor} vehicle
 * @returns {boolean}
 */
const isTrapped = (vehicle) => trappedIn(vehicle?.getFlag?.(SYSTEM_ID, TRAPPED_FLAG), sceneEpoch());

/**
 * Why a vehicle can't move off now, as a localization key, or "": immobilized until it's repaired, or trapped where a
 * lost chase left it this scene (p369).
 * @param {Actor} vehicle
 * @returns {string}
 */
export function moveRefusal(vehicle) {
	if (vehicle.system.immobilized) return "spycraft.vehicle.cantMove";
	return isTrapped(vehicle) ? "spycraft.vehicle.trapped" : "";
}

/**
 * The Prey's vehicle when the Predator wins a chase (p369): it stops and can't move again this scene. The GC's client.
 * @param {Actor} vehicle
 */
export async function trapVehicle(vehicle) {
	if (vehicle?.type !== "vehicle" || !vehicle.isOwner) return;
	// Stopped and flagged in one write, as stopVehicle stops it.
	await vehicle.update({ "system.moving": false, "system.speed": null, [`flags.${SYSTEM_ID}.${TRAPPED_FLAG}`]: { scene: sceneEpoch() } });
}

/**
 * Bring a vehicle to a stop.
 * @param {Actor} vehicle
 */
export async function stopVehicle(vehicle) {
	if (vehicle.isOwner) await vehicle.update({ "system.moving": false, "system.speed": null });
}

/**
 * A vehicle's fuel upgrades with a full load left (Table 4.28, p247; M140), aboard and fitted.
 * @param {Actor} vehicle
 * @returns {Item[]}
 */
export const fuelLoadsOf = (vehicle) => fittingsOf(vehicle)
	.filter((item) => item.type === "upgrade" && (item.system.loadsUsed ?? 0) < fuelLoadsIn(item.system));

/**
 * Who pays to refuel a vehicle (p247; M140): its driver, or the user's own character, when that's an agent, whose cash
 * is tracked.
 * @param {Actor} vehicle
 * @returns {Actor|null}
 */
function refuelPayer(vehicle) {
	const driver = driverOf(vehicle);
	if (driver?.type === "agent" && driver.isOwner) return driver;
	const own = game.user.character;
	return own?.type === "agent" && own.isOwner ? own : null;
}

/**
 * Fill a vehicle's tank: what rounds burned and what fuel hits spilled (p227, p292). A full load comes first from a fuel
 * upgrade aboard, each good for 2; otherwise it costs Table 4.28's street value, $10, $250 or $25 an hour of range for a
 * ground, air or water vehicle (p247; M140), paid from the driver's or the user's agent's cash on hand, or waived by the
 * GC. With no agent to pay, the GC's refuel is the GC's waiver. A full tank with no fuel hit isn't refuelled.
 * @param {Actor} vehicle
 * @returns {Promise<boolean>} Whether it was refuelled.
 */
export async function refuelVehicle(vehicle) {
	if (!vehicle.isOwner) return false;
	const system = vehicle.system;
	// A full tank, with no fuel hit to mend, takes no load and costs nothing.
	if (!(Number(system._source?.fuelUsed ?? system.fuelUsed) > 0) && !(Number(system._source?.harm?.fuel ?? system.harm?.fuel) > 0)) {
		ui.notifications.info(t("spycraft.vehicle.refuelFull", { name: vehicle.name }));
		return false;
	}
	const [load] = fuelLoadsOf(vehicle);
	let line;
	if (load) {
		const used = (load.system.loadsUsed ?? 0) + 1;
		await load.update({ "system.loadsUsed": used });
		const loads = fuelLoadsIn(load.system);
		line = t("spycraft.vehicle.refuelLoad", { upgrade: load.name, left: loads - used, of: loads });
	} else {
		const cost = refuelCost(system.range ?? "", movementOf(system.vehicleType));
		const payer = cost ? refuelPayer(vehicle) : null;
		if (!cost) line = "";
		else if (!payer && game.user.isGM) line = t("spycraft.vehicle.refuelWaived", { cost: money(cost) });
		else {
			const options = [
				...(payer ? [{ value: "cash", label: t("spycraft.vehicle.refuelCash", { name: payer.name, cost: money(cost), onHand: money(cashOf(payer).onHand) }) }] : []),
				...(game.user.isGM ? [{ value: "waive", label: t("spycraft.vehicle.refuelWaive") }] : [])
			];
			if (!options.length) {
				warn("spycraft.vehicle.refuelNoPayer", { name: vehicle.name, cost: money(cost) });
				return false;
			}
			const choice = await chooseOption({
				title: t("spycraft.vehicle.refuelTitle", { name: vehicle.name }), label: t("spycraft.battery.pay.label"),
				hint: t("spycraft.vehicle.refuelCost", { cost: money(cost) }), options
			});
			if (!choice) return false;
			if (choice === "cash") {
				if (!(await recordCash(payer, -cost, t("spycraft.vehicle.refuelLedger", { name: vehicle.name })))) return false;
				line = t("spycraft.vehicle.refuelPaid", { name: payer.name, cost: money(cost) });
			} else line = t("spycraft.vehicle.refuelWaived", { cost: money(cost) });
		}
	}
	await vehicle.update({ "system.fuelUsed": 0, "system.harm.fuel": 0 });
	if (line) await postNote(vehicle, t("spycraft.vehicle.refuelled", { name: vehicle.name, line }));
	return true;
}

/**
 * Burn fuel in some vehicles: a minute each combat or chase round, or what their travel on the clock burns (p227,
 * p367). One that runs dry says so; an air vehicle running dry while moving makes a forced landing (the update hook
 * below).
 * @param {Iterable<Actor>} vehicles
 * @param {number|((vehicle: Actor) => number)} [minutes=FUEL_PER_ROUND] The minutes each burns, the same for all or
 *   each its own.
 */
export async function burnFuel(vehicles, minutes = FUEL_PER_ROUND) {
	const minutesOf = (vehicle) => Math.max(0, (typeof minutes === "function" ? minutes(vehicle) : minutes) || 0);
	const burning = [...new Set(vehicles)].filter((vehicle) => vehicle?.isOwner && vehicle.type === "vehicle" && vehicle.system.fuelHours > 0 && minutesOf(vehicle) > 0);
	const amounts = new Map(burning.map((vehicle) => [vehicle, minutesOf(vehicle)]));
	const burn = (vehicle) => ({ "system.fuelUsed": vehicle.system.fuelUsed + amounts.get(vehicle) });
	// World actors in one update; an unlinked token's actor (or a compendium's) updates on its own.
	const inWorld = (vehicle) => !vehicle.isToken && !vehicle.inCompendium;
	const world = burning.filter(inWorld);
	if (world.length) await Actor.implementation.updateDocuments(world.map((vehicle) => ({ _id: vehicle.id, ...burn(vehicle) })));
	for (const vehicle of burning.filter((vehicle) => !inWorld(vehicle))) await vehicle.update(burn(vehicle));
	for (const vehicle of burning) {
		if (vehicle.system.fuelHours <= 0) await postNote(vehicle, t("spycraft.vehicle.outOfFuel", { name: vehicle.name }));
	}
}

/**
 * Whether an actor has a token on a scene.
 * @param {Actor} actor
 * @param {Scene} scene
 * @param {Set<string>} linked The ids of the actors linked to a token on the scene.
 * @returns {boolean}
 */
const onScene = (actor, scene, linked) => actor.token?.parent === scene || linked.has(actor.id);

/**
 * A new combat round for the vehicles in it (p227, p295): each moving vehicle on the combat's scene, and each
 * vehicle in a chase run alongside it, burns a minute of fuel; one travelling over †† terrain faster than half its
 * cruising MPH takes a Vehicle Damage result. Runs on the active GM's client.
 * @param {Combat} combat
 * @param {Actor[]} [chasing] Vehicles in chases run alongside this combat.
 */
export async function vehicleRound(combat, chasing = []) {
	const scene = combat.scene ?? canvas.scene;
	const linked = new Set(scene?.tokens.filter((token) => token.actorLink).map((token) => token.actorId));
	const moving = scene ? actorsInPlay({ type: "vehicle" }).filter((vehicle) => vehicle.system.moving && onScene(vehicle, scene, linked)) : [];
	await burnFuel([...moving, ...chasing]);
	for (const vehicle of moving) {
		const hazards = hazardsOf(vehicle);
		if (!hazards.damage || !hazardDamages(vehicle.system.currentMph, speedsOf(vehicle, hazards).cruise)) continue;
		await postNote(vehicle, t("spycraft.vehicleHazards.damaged", { name: vehicle.name }));
		await vehicleCritical(vehicle, { failures: 1, damage: 0, saveBonus: vehicle.system.save ?? 0, hit: { types: ["collision"] } });
	}
	// Race tires take a traction result for each round spent in terrain that costs Maneuver checks (p298).
	for (const vehicle of moving.filter((entry) => entry.system.raceTires)) {
		if (!hazardsOf(vehicle).terrainPenalty) continue;
		await postNote(vehicle, t("spycraft.vehicleUpgrades.raceTiresWorn", { name: vehicle.name }));
		await vehicleCritical(vehicle, { failures: 1, result: "traction", damage: 0, saveBonus: vehicle.system.save ?? 0, hit: { types: ["collision"] } });
	}
	const present = scene ? actorsInPlay({ type: "vehicle" }).filter((vehicle) => onScene(vehicle, scene, linked) && vehicle.isOwner) : [];
	// A boost falls by 1 as each round after it starts (p298).
	await Promise.all(present.filter((entry) => entry.system.boost > 0).map((vehicle) => vehicle.update({ "system.boost": vehicle.system.boost - 1 })));
	// Fire suppression beats down a burning vehicle's fire (p294).
	for (const vehicle of present.filter((entry) => entry.system.onFire && hasQuality(entry.system.qualityList ?? [], "FSS"))) {
		const roll = await new Roll(FIRE_SUPPRESSION).evaluate();
		await postNote(vehicle, t("spycraft.vehicleUpgrades.fireSuppressed", { name: vehicle.name, amount: roll.total }), { rolls: [roll] });
	}
}

// ---------- Losing control ----------

/**
 * Post a spin-out or forced landing card (p293): the driver's Maneuver check at DC 20, or 35 faster than cruising.
 * @param {Actor} vehicle
 * @param {string} cause lossOfControl's.
 * @param {number} [mph] The speed it was going.
 * @returns {Promise<ChatMessage>}
 */
async function postLossOfControl(vehicle, cause, mph = vehicle.system.currentMph) {
	const system = vehicle.system;
	const driver = driverOf(vehicle);
	const state = {
		vehicle: vehicle.uuid, name: vehicle.name, cause, mph, dc: lossOfControlDc(mph, speedsOf(vehicle).cruise),
		air: movementOf(system.vehicleType) === "air", driver: driver?.uuid ?? "", driverName: driver?.name ?? "",
		...maneuverCheck(system.vehicleType, system.qualityList ?? []), settled: ""
	};
	return postCard(vehicle, await renderControlCard(state), { flags: { [CONTROL_FLAG]: state } });
}

/**
 * @param {object} state
 * @returns {Promise<string>}
 */
function renderControlCard(state) {
	const lines = [
		t(`spycraft.lossOfControl.cause.${state.cause}`, { name: state.name }),
		state.driver
			? t("spycraft.lossOfControl.check", { name: state.driverName, dc: state.dc, mph: state.mph })
			: t("spycraft.lossOfControl.noDriver", { name: state.name }),
		...(state.settled ? [t(`spycraft.lossOfControl.${state.settled}`, { name: state.name })] : [])
	];
	return renderCard("round-summary", { title: t(`spycraft.lossOfControl.${state.air ? "forcedLanding" : "spinOut"}`, { name: state.name }), lines });
}

/**
 * Settle a spin-out or forced landing (GM only): the driver's successful Maneuver check stops the vehicle safely;
 * anything else crashes it (p293).
 * @param {ChatMessage} message
 */
async function settleControl(message) {
	const state = foundry.utils.deepClone(flagState(message, CONTROL_FLAG));
	const vehicle = state ? fromUuidSync(state.vehicle) : null;
	if (!vehicle || state.settled || !game.user.isGM) return;
	let stopped = false;
	if (state.driver) {
		const card = linkedCheckCards(message.id, CONTROL_FLAG).get(state.driver);
		if (!card) return warn("spycraft.lossOfControl.waiting", { name: state.driverName });
		stopped = cardOutcome(cardState(card)).success === true;
	}
	state.settled = stopped ? "stopped" : "crashed";
	await message.update({ content: await renderControlCard(state), [`flags.${SYSTEM_ID}.${CONTROL_FLAG}`]: state });
	if (stopped) await stopVehicle(vehicle);
	else await crashVehicle(vehicle, { mph: state.mph });
}

/**
 * The spin-out card's buttons: the driver's player rolls the Maneuver check, and the GC settles it.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateControlCard(message, html) {
	const state = flagState(message, CONTROL_FLAG);
	if (!state || state.settled) return;
	const driver = state.driver ? fromUuidSync(state.driver) : null;
	const controls = [];
	if (driver?.isOwner && !linkedCheckCards(message.id, CONTROL_FLAG).has(state.driver)) {
		controls.push({ action: "check", icon: "fa-solid fa-car-burst", label: t("spycraft.lossOfControl.roll", { name: state.driverName, dc: state.dc }) });
	}
	if (game.user.isGM) {
		controls.push({ action: "settle", icon: "fa-solid fa-gavel", label: t(driver ? "spycraft.lossOfControl.settle" : "spycraft.lossOfControl.crash") });
	}
	if (!controls.length) return;
	appendControls(html, controls, "controlAction", async (button) => {
		if (button.dataset.controlAction === "settle") return settleControl(message);
		if (driver) await rollSkillCheck(driver, state.skill, { check: state.check, dc: state.dc, cardExtra: { [CONTROL_FLAG]: { message: message.id } } });
	});
}

// ---------- Crashes ----------

/**
 * A vehicle crashes (p367, p293): it stops and takes collision damage for its Size at its speed, and a card asks
 * each of those aboard for a Reflex save against half that. Advanced passenger protection's DR/— and Bail Out! cut
 * what a failed save costs; ejection seats help with the save (module/rules/vehicle-qualities.js).
 * @param {Actor} vehicle
 * @param {object} [options]
 * @param {number} [options.mph] Its speed; a chase's speed in a chase (Table 6.1), by default too (M158).
 * @param {string} [options.reason] What the card says caused it.
 * @param {boolean} [options.leave=true] It leaves any chase it's in, with those aboard (p367; M158). A caller in the
 *   conflict queue takes it out itself.
 * @returns {Promise<ChatMessage|null>} Null when the vehicle is crashing already.
 */
export function crashVehicle(vehicle, { mph = chaseMotion(vehicle)?.mph ?? vehicle.system.currentMph, reason = "", leave = true } = {}) {
	return CRASHING(vehicle.uuid, () => crashing(vehicle, { mph, reason, leave }), null);
}

/**
 * crashVehicle's work, while the vehicle is marked as crashing.
 * @param {Actor} vehicle
 * @param {{mph: number, reason: string, leave: boolean}} options
 * @returns {Promise<ChatMessage>}
 */
async function crashing(vehicle, { mph, reason, leave }) {
	const system = vehicle.system;
	const speed = wholeNumber(mph);
	const hit = crashDamage(system.sizeCategory || "M", speed);
	// It stops first, so the damage it takes can't start another crash.
	if (system.moving || system.speed) await vehicle.update({ "system.moving": false, "system.speed": null });
	// Out of the chase before the damage, which would otherwise find it still in the chase, and moving (p367; M158).
	if (leave) await leaveChases(vehicle, reason);
	const rolls = [];
	let damage = 0;
	if (hit) {
		const roll = await new Roll(hit.formula).evaluate();
		rolls.push(roll);
		damage = roll.total;
	}
	const qualities = system.qualityList ?? [];
	const occupants = ridersOf(vehicle);
	const { message, state } = await postAboardSaves(vehicle, { kind: "crash", reason, mph: speed, damage, formula: hit?.formula ?? "", ap: hit?.ap ?? 0, rolls });
	if (damage > 0) {
		// Its dice, for collision damage cut a die (Demolition Derby, p194).
		await applyDamage(vehicle, { amounts: [damage], types: ["collision"], ap: hit.ap || null, dice: state.dice, reason: t("spycraft.crash.title", { name: vehicle.name }) });
	}
	// An open vehicle throws its occupants about: more lethal damage by the cover it gives (p296).
	const cover = openCover(qualities);
	if (hit && cover) {
		await Promise.all(occupants.map(async (actor) => {
			const roll = await new Roll(OPEN_CRASH_DAMAGE[cover]).evaluate();
			await postDamageCard(null, {
				target: actor.uuid, targetName: actor.name, weapon: t("spycraft.vehicleUpgrades.openCrash", { name: vehicle.name }),
				formula: OPEN_CRASH_DAMAGE[cover], hits: [{ total: roll.total, boosted: true }], types: ["lethal"]
			}, [roll]);
		}));
	}
	return message;
}

/**
 * Post the card that asks each of those aboard a vehicle for a Reflex save against half the damage it took (p367,
 * p294–296): DC half that damage, 5 more in an uncomfortable vehicle that isn't open; a passenger trap adds 1 a die
 * to a failure, advanced passenger protection's DR/— comes off it. A crash's, or a collision's: the book doesn't say
 * what a collision does to those inside, and it's read as a crash for them (docs/rules/gear.md). It changes nothing
 * itself; the vehicle's own damage is the caller's.
 * @param {Actor} vehicle
 * @param {object} input
 * @param {"crash"|"collision"} input.kind
 * @param {string} [input.reason] What the card says caused it.
 * @param {number} input.mph
 * @param {number} input.damage The vehicle's.
 * @param {string} input.formula
 * @param {number} [input.ap=0]
 * @param {Roll[]} [input.rolls] Shown on the card.
 * @returns {Promise<{message: ChatMessage, state: object}>}
 */
async function postAboardSaves(vehicle, { kind, reason = "", mph, damage, formula, ap = 0, rolls = [] }) {
	const qualities = vehicle.system.qualityList ?? [];
	const state = {
		kind, vehicle: vehicle.uuid, name: vehicle.name, reason, mph, damage, formula, dice: diceIn(formula),
		// Uncomfortable makes the save harder unless it's open; a passenger trap adds 1 a die (p296).
		ap, dc: crashDcFor(crashSaveDc(damage), qualities), protection: qualityValue(qualities, "APP") ?? 0,
		trap: hasQuality(qualities, "PTP"),
		// Ejection seats help escape a crashing vehicle, and hurt whoever uses one (p294; M146).
		eject: kind === "crash" && hasQuality(qualities, "EJS"),
		occupants: ridersOf(vehicle).map((actor) => ({ uuid: actor.uuid, name: actor.name }))
	};
	const message = await postCard(vehicle, await renderCrashCard(state), { rolls, flags: { [CRASH_FLAG]: state } });
	return { message, state };
}

/**
 * A crash card's title: a crash, or those aboard thrown about by a collision.
 * @param {{kind?: string, name: string}} state
 * @returns {string}
 */
const crashTitle = (state) => t(state.kind === "collision" ? "spycraft.collision.aboardTitle" : "spycraft.crash.title", { name: state.name });

/**
 * @param {object} state
 * @returns {Promise<string>}
 */
function renderCrashCard(state) {
	const collided = state.kind === "collision";
	const lines = [
		...(state.reason ? [state.reason] : []),
		collided
			? t("spycraft.collision.aboardDamage", { name: state.name, damage: state.damage })
			: state.damage > 0
				? t("spycraft.crash.damage", { name: state.name, mph: state.mph, formula: state.formula, damage: state.damage, ap: state.ap })
				: t("spycraft.crash.noDamage", { name: state.name, mph: state.mph }),
		...(state.damage > 0 && state.occupants.length ? [t("spycraft.crash.save", { dc: state.dc, half: Math.floor(state.damage / 2) })] : []),
		...(state.damage > 0 && state.protection ? [t("spycraft.crash.protection", { dr: state.protection })] : []),
		...(state.damage > 0 && state.trap ? [t("spycraft.vehicleUpgrades.passengerTrap", { dice: state.dice })] : []),
		...(state.damage > 0 && state.eject && state.occupants.length ? [t("spycraft.crash.ejectLine", { formula: ejectionDamage(state.mph).formula, type: t(`spycraft.damageTypes.${ejectionDamage(state.mph).type}`) })] : [])
	];
	return renderCard("round-summary", { title: crashTitle(state), lines });
}

/**
 * The crash card's buttons: each occupant's player rolls their Reflex save. A failed save's Apply deals the damage.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCrashCard(message, html) {
	const state = flagState(message, CRASH_FLAG);
	if (!state || !(state.damage > 0)) return;
	let saves;
	const rolled = (uuid) => (saves ??= linkedCheckCards(message.id, CRASH_FLAG)).has(uuid);
	const controls = state.occupants.flatMap((entry) => {
		const actor = fromUuidSync(entry.uuid);
		if (!actor?.isOwner || rolled(entry.uuid)) return [];
		return [
			{ action: "save", icon: "fa-solid fa-person-falling-burst", label: t("spycraft.crash.roll", { name: entry.name, dc: state.dc }), data: { uuid: entry.uuid } },
			// An ejection seat's +6 is ticked for this save, and its damage follows (p294; M146).
			...(state.eject ? [{ action: "eject", icon: "fa-solid fa-parachute-box", label: t("spycraft.crash.eject", { name: entry.name, dc: state.dc }), data: { uuid: entry.uuid } }] : [])
		];
	});
	if (!controls.length) return;
	appendControls(html, controls, "crashAction", async (button) => {
		const actor = fromUuidSync(button.dataset.uuid);
		if (!actor) return;
		const ejecting = button.dataset.crashAction === "eject";
		const seat = ejecting ? aboardVehicleRules(actor).find((rule) => rule.ref?.endsWith("/vehicle-EJS")) : null;
		const card = await rollSave(actor, "reflex", {
			dc: state.dc,
			reason: crashTitle(state),
			consequence: {
				type: "crash", kind: state.kind ?? "crash", damage: state.damage, dice: state.dice, ap: state.ap, protection: state.protection, trap: Boolean(state.trap),
				name: state.name
			},
			ticked: new Set(seat ? [boxRef(seat)] : []),
			cardExtra: { [CRASH_FLAG]: { message: message.id } }
		});
		// Only once the save is rolled: a dialog closed without rolling ejects nobody.
		if (ejecting && card) await postEjection(actor, state);
	});
}

/**
 * Riding an ejection seat out (p294; M146): a damage card for the GC or the character's owner to apply, 2d6 subdual,
 * or 3d6 lethal from a vehicle travelling faster than 750 MPH.
 * @param {Actor} actor
 * @param {{name: string, mph: number}} state The crash card's.
 * @returns {Promise<ChatMessage>}
 */
export async function postEjection(actor, state) {
	const { formula, type } = ejectionDamage(state.mph);
	const roll = await new Roll(formula).evaluate();
	return postDamageCard(null, {
		target: actor.uuid, targetName: actor.name, weapon: t("spycraft.crash.ejected", { name: state.name }),
		formula, hits: [{ total: roll.total, boosted: true }], types: [type]
	}, [roll]);
}

/**
 * What a failed save against a crash, or a collision, costs (p367): half the vehicle's damage, cut by Bail Out! and
 * advanced passenger protection, as collision damage with the crash's armor-piercing.
 * @param {Actor} actor
 * @param {{kind?: string, damage: number, dice: number, ap: number, protection: number, trap?: boolean, name: string}} consequence
 * @param {{lines: string[]}} context
 */
async function resolveCrash(actor, consequence, { lines }) {
	const amount = crashOccupantDamage({
		damage: consequence.damage, saved: false, dice: consequence.dice, bailOut: Boolean(actor.system.featEffects?.bailOut),
		protection: consequence.protection, trap: Boolean(consequence.trap)
	});
	const hit = { amounts: [amount], types: ["collision"], ap: consequence.ap || null, dice: consequence.dice ?? 0, reason: crashTitle(consequence) };
	// The line names what's left after the character's own cuts (Fall Guy, p83), as the damage report does (F-240).
	const taken = cutHit(hit, ownDamageCuts(actor.system.featEffects)).amounts[0];
	lines.push(t(consequence.kind === "collision" ? "spycraft.collision.hurt" : "spycraft.crash.hurt", { name: actor.name, amount: taken }));
	if (amount > 0) await applyDamage(actor, hit);
}

/**
 * Someone on foot crashes (p367): 1d4 lethal collision damage, on a card for the GM to apply, and they're out of any
 * chase they run in (M158).
 * @param {Actor} actor
 * @param {string} reason
 * @param {{leave?: boolean}} [options] A caller in the conflict queue takes them out itself.
 * @returns {Promise<ChatMessage>}
 */
export async function crashOnFoot(actor, reason, { leave = true } = {}) {
	if (leave) await leaveChases(actor, reason);
	const roll = await new Roll(FOOT_CRASH).evaluate();
	return postDamageCard(null, {
		target: actor.uuid, targetName: actor.name, weapon: reason, formula: FOOT_CRASH, hits: [{ total: roll.total, boosted: true }], types: ["collision"]
	}, [roll]);
}

// ---------- Collisions ----------

/**
 * A vehicle runs into the characters or vehicles the user targets (p336–337): each takes Table 5.6's damage for the
 * vehicle's Size at the speed between them, and the vehicle takes it for theirs. Damage cards come for the GC or
 * owners to apply. Those aboard each vehicle in it are thrown about as in a crash: a Reflex save against half the
 * damage their vehicle took (postAboardSaves; our reading, p367). An open vehicle's extra crash dice stay a crash's.
 * Hitting something immovable is a crash instead.
 * @param {Actor} vehicle
 * @returns {Promise<void>}
 */
export async function collideVehicle(vehicle) {
	const struck = [...game.user.targets].map((token) => token.actor).filter((actor) => actor && actor.uuid !== vehicle.uuid);
	if (!struck.length) return warn("spycraft.collision.noTargets");
	const typed = await askNumber({
		title: t("spycraft.collision.title", { name: vehicle.name }), label: t("spycraft.collision.mph"),
		hint: `${t("spycraft.collision.who", { name: vehicle.name, targets: struck.map((actor) => actor.name).join(", ") })} ${t("spycraft.collision.mphHint")}`,
		value: vehicle.system.currentMph || "", min: 0, icon: "fa-solid fa-car-burst", ok: { label: t("spycraft.collision.ok"), icon: "fa-solid fa-car-burst" }
	});
	if (typed === null) return;
	const mph = Math.max(0, Math.trunc(typed));
	const mover = { size: vehicle.system.sizeCategory || "M" };
	for (const actor of struck) {
		const other = actor.type === "vehicle" ? { size: actor.system.sizeCategory || "M" } : { size: actor.system.sizeCategory || actor.system.size || "M", character: true };
		const hits = collision(mover, other, mph);
		const label = t("spycraft.collision.label", { a: vehicle.name, b: actor.name, mph });
		const struckDamage = await postCollisionDamage(actor, hits.struck, label);
		const moverDamage = await postCollisionDamage(vehicle, hits.mover, label);
		if (actor.type === "vehicle") await postCollisionSaves(actor, { damage: struckDamage, hit: hits.struck, label, mph });
		await postCollisionSaves(vehicle, { damage: moverDamage, hit: hits.mover, label, mph });
	}
}

/**
 * Post a collision's damage to one side as a damage card (module/chat/damage-card.js).
 * @param {Actor} target
 * @param {ReturnType<typeof collision>["mover"]} hit
 * @param {string} label
 * @returns {Promise<number>} The damage rolled, 0 for none.
 */
async function postCollisionDamage(target, hit, label) {
	if (!hit) return 0;
	const roll = await new Roll(hit.formula).evaluate();
	await postDamageCard(null, {
		target: target.uuid, targetName: target.name, weapon: label, formula: hit.formula, hits: [{ total: roll.total, boosted: true }],
		types: hit.types, ap: hit.ap || null, qualities: hit.takedown ? ["TKD"] : []
	}, [roll]);
	return roll.total;
}

/**
 * Those aboard a vehicle in a collision save as in a crash, against the damage the vehicle took (our reading, p367).
 * Nothing when nobody's aboard or it took none.
 * @param {Actor} vehicle
 * @param {object} input
 * @param {number} input.damage
 * @param {ReturnType<typeof collision>["mover"]} input.hit
 * @param {string} input.label
 * @param {number} input.mph
 */
async function postCollisionSaves(vehicle, { damage, hit, label, mph }) {
	if (!(damage > 0) || !hit || !ridersOf(vehicle).length) return;
	await postAboardSaves(vehicle, { kind: "collision", reason: label, mph, damage, formula: hit.formula, ap: hit.ap ?? 0 });
}

// ---------- Smash Defense ----------

/**
 * A spent Smash point's +4 Defense ends as its holder's next Initiative Count starts (p367): a character's own, or
 * that of the vehicle they drive. So does a firmpoint gunner's exposure (p295), which is only ever the character's.
 * One given this round stays.
 * @param {Actor} actor Whose count it is.
 * @param {number} round
 */
export async function expireSmashDefense(actor, round) {
	const aboard = vehicleAboard(actor);
	const stale = (holder, status) => holder.effects.filter((effect) => effect.statuses.has(status) && (effect.getFlag(SYSTEM_ID, "round") ?? 0) < round);
	for (const holder of [actor, aboard?.driver ? aboard.vehicle : null].filter(Boolean)) {
		const ended = [...stale(holder, "smashDefense"), ...(holder === actor ? [...stale(holder, "firmpointGunner"), ...stale(holder, "portGunner")] : [])];
		if (ended.length && holder.isOwner) await holder.deleteEmbeddedDocuments("ActiveEffect", ended.map((effect) => effect.id));
	}
}

// ---------- Firmpoints ----------

/**
 * Whether an agent's weapon sits on a firmpoint of their vehicle (p295): installed in their vehicle item and placed on
 * a firmpoint as their loadout fits its mounts (module/rules/vehicle-upgrades.js mountWeapons).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {boolean}
 */
export function onFirmpoint(actor, weapon) {
	const host = weapon?.type === "weapon" ? weapon.system.installedIn : "";
	if (!host) return false;
	return (actor?.system?.loadout?.vehicleMounts?.[host]?.placed ?? []).some((entry) => entry.id === weapon.id && entry.mount === "firmpoint");
}

/**
 * Whoever fires a firmpoint's weapon is exposed at ½ cover (p295) until their next Initiative Count starts
 * (expireSmashDefense): the firmpointGunner status, in a started combat, marked with the round.
 * @param {Actor} actor
 * @param {Item|null} weapon
 */
export async function markFirmpointGunner(actor, weapon) {
	if (!actor?.isOwner || !onFirmpoint(actor, weapon)) return;
	const combat = combatantOf(actor)?.combat;
	if (!combat?.started) return;
	await markExposure(actor, "firmpointGunner", combat.round);
}

/**
 * Hold a gunner's exposure status for the round, or mark it with the round again.
 * @param {Actor} actor
 * @param {"firmpointGunner"|"portGunner"} status
 * @param {number} round
 */
async function markExposure(actor, status, round) {
	const held = actor.effects.find((effect) => effect.statuses.has(status));
	if (held) await held.setFlag(SYSTEM_ID, "round", round);
	else await addStatuses(actor, [status], { flags: { round } });
}

/**
 * Whether an attack is a passenger's shot out through their vehicle's firing ports (p297; M146): someone aboard but not
 * driving a vehicle that has them, with a weapon of their own, not one installed in a vehicle.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {boolean}
 */
export function firesThroughPort(actor, weapon) {
	if (weapon?.type !== "weapon" || weapon.system.installedIn) return false;
	const aboard = vehicleAboard(actor);
	return Boolean(aboard && !aboard.driver && aboard.vehicle.system.firingPorts);
}

/**
 * A passenger shooting out through firing ports keeps near-total cover, ¾ (p297; M146, Q20), until their next Initiative
 * Count starts (expireSmashDefense): the portGunner status, in a started combat, marked with the round.
 * @param {Actor} actor
 * @param {Item|null} weapon
 */
export async function markPortGunner(actor, weapon) {
	if (!actor?.isOwner || !firesThroughPort(actor, weapon)) return;
	const combat = combatantOf(actor)?.combat;
	if (!combat?.started) return;
	await markExposure(actor, "portGunner", combat.round);
}

// ---------- A seat shield (p298; M146) ----------

/**
 * The DR a seat shield puts between a damage card's attacker and target, both aboard the same vehicle (p298; M146).
 * @param {object} state The damage card's.
 * @returns {{dr: number, vehicle: Actor}|null}
 */
export function partitionFor(state) {
	const attacker = state?.attacker ? fromUuidSync(state.attacker) : null;
	const target = state?.target ? fromUuidSync(state.target) : null;
	const theirs = target ? vehicleAboard(target)?.vehicle : null;
	const mine = attacker ? vehicleAboard(attacker)?.vehicle : null;
	const dr = partitionDrBetween({ attacker: mine?.uuid, target: theirs?.uuid, dr: theirs?.system.partitionDr ?? 0 });
	return dr > 0 ? { dr, vehicle: theirs } : null;
}

/**
 * The damage card's "Through the partition" button, for the GC (p298; M146): a hit between two characters aboard a
 * vehicle with a seat shield may have come through it, whose DR/— then adds to the target's. Which seats they're in
 * isn't on record, so the GC presses it or applies the hit as usual.
 * @param {object} state
 * @param {ChatMessage} message
 * @returns {object[]}
 */
function partitionControls(state, message) {
	if (!game.user.isGM || state.aimItem || state.cover || state.area || state.applied?.some((entry) => entry.uuid === state.target)) return [];
	const partition = partitionFor(state);
	if (!partition) return [];
	return [{
		action: "partition", icon: "fa-solid fa-car-side",
		label: t("spycraft.damage.throughPartition", { name: state.targetName || "", dr: partition.dr }),
		run: () => applyThroughBarrier(message, partition.dr)
	}];
}

// ---------- Watching for trouble ----------

/** What else follows a vehicle's updates with its snapshot from before (watchVehicleUpdate). */
const vehicleWatchers = [];

/**
 * Follow every vehicle's updates with its snapshotOf from before, on every client: one snapshot, taken once, for loss of
 * control here and the table's effects (module/actions/table-effects.js).
 * @param {(actor: Actor, before: ReturnType<typeof snapshotOf>, userId: string) => void} after
 */
export function watchVehicleUpdate(after) {
	vehicleWatchers.push(after);
}

/**
 * After an update on the client that made it: a moving vehicle that broke, or an air vehicle immobilized or out of
 * fuel, loses control; one destroyed, or whose rotors shattered, crashes (p292–293).
 * @param {Actor} actor
 * @param {ReturnType<typeof snapshotOf>} before
 * @param {string} userId
 */
async function afterUpdate(actor, before, userId) {
	if (userId !== game.user.id) return;
	const lost = lossOfControl(before, snapshotOf(actor), movementOf(actor.system.vehicleType) === "air");
	if (!lost) return;
	try {
		if (lost.crash) await crashVehicle(actor, { mph: before.mph, reason: t(`spycraft.lossOfControl.cause.${lost.cause}`, { name: actor.name }) });
		else await postLossOfControl(actor, lost.cause, before.mph);
	} catch (error) {
		console.error(error);
	}
}

// ---------- A pilot's multi-tasking (p100, p299, p367; M121) ----------

/** The Maneuver checks a vehicle's driver makes, by skill (Table 4.71): all but the one on foot. */
const PILOT_CHECKS = Object.freeze(Object.keys(MANEUVER_CHECKS).filter((key) => MANEUVER_CHECKS[key] !== "foot"));

/**
 * Where a pilot's multi-tasked shot this round is marked (p100, p299): on their combatant, with the combat's round, when
 * a combat counts the rounds; otherwise on the pilot, with the chase's own round ("chase id:round").
 * @param {Actor} actor
 * @returns {{holder: Combatant|Actor, round: number|string}|null} Null for anyone neither in a combat nor piloting in a chase.
 */
function pilotRound(actor) {
	const combatant = combatantOf(actor);
	if (combatant?.combat?.started) return { holder: combatant, round: combatant.combat.round };
	const round = chasePilotRound(actor);
	return round ? { holder: actor, round } : null;
}

/**
 * Whether a pilot fired a vehicle weapon by multi-tasking this round.
 * @param {Actor} actor
 * @returns {boolean}
 */
function multitaskedThisRound(actor) {
	const at = pilotRound(actor);
	return Boolean(at) && at.holder.getFlag(SYSTEM_ID, PILOT_MULTITASK_FLAG) === at.round;
}

/**
 * Mark a pilot's multi-tasked shot this round. In a combat, recordAttack (module/actions/combat-actions.js) marks the
 * combatant in the attack's own update, so this marks only a chase run without a combat.
 * @param {Actor} actor
 */
export async function markPilotMultitask(actor) {
	const at = pilotRound(actor);
	if (at?.holder === actor && actor.isOwner) await actor.setFlag(SYSTEM_ID, PILOT_MULTITASK_FLAG, at.round);
}

/**
 * A pilot who fired a vehicle weapon by multi-tasking this round (module/actions/attack/roll.js) makes the round's
 * Maneuver checks multi-tasking too (p100: every check made while multi-tasking takes its penalties): the check counts
 * as multi-tasking whatever the dialog says, and the card says why.
 * @param {Actor} actor
 * @param {{form?: object}} context
 * @returns {{multitasking: true, reason: string}|null}
 */
function pilotMultitasks(actor, { form } = {}) {
	if (!form || !multitaskedThisRound(actor)) return null;
	return { multitasking: true, reason: t("spycraft.attack.chaseMultitaskManeuver") };
}

/** Called during init. */
export function registerVehicles() {
	for (const key of PILOT_CHECKS) registerCheckSituation(key, pilotMultitasks, { everyRoll: true });
	// A driver's Maneuver check counts only their vehicle's focus (Table 4.71, p291; F-046).
	registerCheckFocus(drivenFocus);
	// Moving vehicles, and those in chases run alongside, burn a minute of fuel each round (p227, p367).
	onRoundStart((combat) => vehicleRound(combat, chaseVehicles(combat)));
	watchVehicleUpdate(afterUpdate);
	watchUpdate("Actor", "vehicle", (actor) => (actor.type === "vehicle" ? snapshotOf(actor) : undefined), (actor, before, userId) => {
		for (const after of vehicleWatchers) {
			try {
				after(actor, before, userId);
			} catch (error) {
				console.error(error);
			}
		}
	});
	Hooks.on("renderChatMessageHTML", activateControlCard);
	Hooks.on("renderChatMessageHTML", activateCrashCard);
	registerSaveConsequence("crash", resolveCrash);
	// A police package's seat shield between those aboard (p298; M146).
	registerDamageControls(partitionControls, { beforeApply: true });
	registerSaveConsequence("bailOut", resolveBailOut);
	// Fuel burned as the clock moves, and journeys (p227); drones' control links (p294, p297).
	registerVehicleTravel();
	registerDroneLinks();
	// A sensor sweep's degraded signal, whose card rolls the search once it's picked up (p278, p293; M121).
	registerVehicleSensors();
	// The attack's step (module/actions/attack-steps.js): firing a firmpoint's weapon exposes the gunner at ½ cover until
	// their next count (p295). Last once the attack is made.
	registerAttackStep("firmpointGunner", {
		order: 60,
		after: async ({ actor, weapon, purpose }) => {
			if (purpose === "attack") await markFirmpointGunner(actor, weapon);
		}
	});
	// A passenger's shot out through firing ports keeps them at ¾ cover until their next count (p297; M146).
	registerAttackStep("portGunner", {
		order: 61,
		after: async ({ actor, weapon, purpose }) => {
			if (purpose === "attack") await markPortGunner(actor, weapon);
		}
	});
}
