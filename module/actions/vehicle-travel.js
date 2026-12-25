import { postCard, renderCard } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { askOrRun } from "../queries.js";
import { hasQuality } from "../rules/gear-codes.js";
import { DOUBLED, restHealing } from "../rules/healing.js";
import { fuelShown } from "../rules/vehicle-damage.js";
import { travelComfort, travelHours } from "../rules/vehicle-qualities.js";
import { fuelBurnRate, fuelledSeconds, travelFuelMinutes } from "../rules/vehicles.js";
import { SYSTEM_ID } from "../system-id.js";
import { askFields } from "./check.js";
import { chasingVehicles } from "./conflict.js";
import { applyDamage, targetKind } from "./damage.js";
import { forageRateOf } from "./foraging.js";
import { treatmentRate } from "./medicine.js";
import { clockSettled, onClockTick } from "./scene.js";
import { speedsOf } from "./vehicle-qualities.js";
import { burnFuel, isTrapped, ridersOf } from "./vehicles.js";

/**
 * Fuel on the game clock (p227): as the clock moves, each moving vehicle burns fuel for the time at its speed, a
 * minute a minute at or under its cruising MPH and 2 above it. A vehicle on a scene with a combat under way, or in a
 * chase, burns a minute a round instead (module/actions/vehicles.js vehicleRound), so the clock leaves it alone. The
 * vehicle sheet's Travel sets a speed and moves the clock on for a journey, and a card says what it cost.
 */

/** The active GC's side of a player's journey. */
const TRAVEL_QUERY = `${SYSTEM_ID}.vehicleTravel`;

/** Seconds in an hour and a minute. */
const HOUR = 3600;
const MINUTE = 60;

/**
 * The scenes a vehicle has a token on: an unlinked token's own, or every scene with a linked token of it.
 * @param {Actor} vehicle
 * @returns {Scene[]}
 */
function scenesOf(vehicle) {
	if (vehicle.isToken) return [vehicle.token?.parent].filter(Boolean);
	return game.scenes.filter((scene) => scene.tokens.some((token) => token.actorLink && token.actorId === vehicle.id));
}

/**
 * Which vehicles burn fuel by the round now rather than by the clock: those in an active chase, and those on a scene
 * with a started combat.
 * @returns {(vehicle: Actor) => boolean}
 */
function roundBurners() {
	const fighting = new Set(game.combats.filter((combat) => combat.started).map((combat) => (combat.scene ?? canvas?.scene)?.id).filter(Boolean));
	const chasing = new Set(chasingVehicles().map((vehicle) => vehicle.uuid));
	return (vehicle) => chasing.has(vehicle.uuid) || scenesOf(vehicle).some((scene) => fighting.has(scene.id));
}

/**
 * The clock moved: each moving vehicle not counting rounds burns the fuel its travel took (p227). Active GC only.
 * @param {{inPlay: (options?: {type?: string|null}) => Actor[], elapsed: number}} tick
 */
async function burnTravelFuel({ inPlay, elapsed }) {
	if (!(elapsed > 0)) return;
	const byRound = roundBurners();
	const moving = inPlay({ type: "vehicle" }).filter((vehicle) => vehicle.system.moving && vehicle.system.currentMph > 0 && vehicle.system.fuelHours > 0 && !byRound(vehicle));
	if (!moving.length) return;
	await burnFuel(moving, (vehicle) => travelFuelMinutes({ seconds: elapsed, speed: vehicle.system.currentMph, cruise: speedsOf(vehicle).cruise }));
}

/**
 * Travel in a vehicle for a while (p227): the user gives the time and the speed (its speed now, else its cruising
 * MPH, never past its top), and the active GC moves the clock on by it, which burns the fuel (burnTravelFuel). A card
 * gives the miles and the fuel. Not in a fight or a chase, whose rounds count the fuel.
 * @param {Actor} vehicle
 * @returns {Promise<ChatMessage|null>}
 */
export async function travelVehicle(vehicle) {
	if (!vehicle?.isOwner) return null;
	const system = vehicle.system;
	if (system.immobilized) return warn("spycraft.vehicle.cantMove", { name: vehicle.name });
	if (isTrapped(vehicle)) return warn("spycraft.vehicle.trapped", { name: vehicle.name });
	if (roundBurners()(vehicle)) return warn("spycraft.vehicle.travel.inRounds", { name: vehicle.name });
	if (system.fuelHours !== null && system.fuelHours <= 0) return warn("spycraft.vehicle.outOfFuel", { name: vehicle.name });
	const { cruise, top } = speedsOf(vehicle);
	// Under sail it goes as the wind takes it, and nowhere without one (p297; M121).
	const sail = system.windPower;
	if (sail && !(sail.mph > 0)) return warn(sail.possible ? "spycraft.vehicle.wind.becalmed" : "spycraft.vehicle.wind.impossible", { name: vehicle.name });
	if (!sail && !(top > 0) && !(cruise > 0)) return warn("spycraft.vehicle.noTopSpeed", { name: vehicle.name });
	const form = await askFields({
		title: t("spycraft.vehicle.travel.title", { name: vehicle.name }),
		icon: "fa-solid fa-road",
		hint: t("spycraft.vehicle.travel.hint", { cruise: cruise ?? "—", top: top ?? "—" }),
		fields: [
			{ name: "hours", label: t("spycraft.vehicle.travel.hours"), value: 1, min: 0 },
			{ name: "minutes", label: t("spycraft.vehicle.travel.minutes"), value: 0, min: 0 },
			{ name: "mph", label: t("spycraft.vehicle.travel.mph"), value: sail ? sail.mph : system.moving && system.currentMph > 0 ? system.currentMph : cruise ?? top, min: 1 }
		],
		ok: t("spycraft.vehicle.travel.ok")
	});
	if (!form) return null;
	const seconds = Math.max(0, Math.trunc(Number(form.hours) || 0)) * HOUR + Math.max(0, Math.trunc(Number(form.minutes) || 0)) * MINUTE;
	const mph = Math.max(0, Math.trunc(Number(form.mph) || 0));
	if (!seconds || !mph) return null;
	const id = await askOrRun(TRAVEL_QUERY, runTravel, { vehicle: vehicle.uuid, seconds, mph });
	return id ? game.messages.get(id) ?? null : null;
}

/**
 * The journey itself, on a GC's client: the vehicle gets moving at the speed (no faster than its top), the clock moves
 * on, and the card follows the fuel it burned. Only for a vehicle the asking user owns.
 * @param {{vehicle: string, seconds: number, mph: number}} data
 * @param {{user: User}} context
 * @returns {Promise<string|null>} The card's id.
 */
async function runTravel({ vehicle: uuid, seconds, mph }, { user }) {
	const vehicle = uuid ? await fromUuid(uuid) : null;
	if (vehicle?.type !== "vehicle" || !vehicle.testUserPermission(user, "OWNER") || !(seconds > 0) || !(mph > 0)) return null;
	if (roundBurners()(vehicle)) return null;
	const { cruise, top } = speedsOf(vehicle);
	// No faster than its top MPH, or under sail than the wind takes it (p297; M121).
	const limit = vehicle.system.windPower ? vehicle.system.windPower.mph : top;
	if (vehicle.system.windPower && !(limit > 0)) return null;
	const speed = limit > 0 ? Math.min(Math.trunc(mph), limit) : Math.trunc(mph);
	const fuelBefore = vehicle.system.fuelHours;
	await vehicle.update({ "system.moving": true, "system.speed": speed });
	await game.time.advance(seconds);
	await clockSettled();
	const message = await postCard(vehicle, await renderCard("round-summary", {
		title: t("spycraft.vehicle.travel.cardTitle", { name: vehicle.name }),
		lines: travelLines({ name: vehicle.name, seconds, speed, cruise, fuelBefore })
	}));
	return message?.id ?? null;
}

/**
 * What a journey's card says: the time, speed and miles; that fuel burns double above cruising MPH; and the fuel
 * burned and left, or how far it got before it ran dry.
 * @param {{name: string, seconds: number, speed: number, cruise: number|null, fuelBefore: number|null}} journey
 * @returns {string[]}
 */
function travelLines({ name, seconds, speed, cruise, fuelBefore }) {
	const hours = seconds / HOUR;
	const rate = fuelBurnRate(speed, cruise);
	const lines = [t("spycraft.vehicle.travel.line", { name, hours: fuelShown(hours), mph: speed, miles: fuelShown(hours * speed) })];
	if (rate > 1) lines.push(t("spycraft.vehicle.travel.fast", { cruise }));
	if (fuelBefore === null || fuelBefore === undefined) {
		lines.push(t("spycraft.vehicle.travel.noFuel", { name }));
		return lines;
	}
	const burned = Math.min(fuelBefore, travelFuelMinutes({ seconds, speed, cruise }) / 60);
	const left = Math.max(0, fuelBefore - burned);
	lines.push(t("spycraft.vehicle.travel.fuel", { burned: fuelShown(burned), left: fuelShown(left) }));
	if (left <= 0) lines.push(t("spycraft.vehicle.travel.dry", { name, miles: fuelShown((fuelBefore / rate) * speed) }));
	return lines;
}

// ---------- Comfort on a long trip (p294, p296; M121) ----------

/**
 * The vitality a character aboard a comfortable vehicle recovers over some whole hours of overland travel, as if
 * resting (p294, p335): a point a Career Level an hour, at the rate their day's Treatment check, their fast healing
 * and their own feats give a rest. A standard character has no vitality, and a construct heals by repair alone (p449).
 * @param {Actor} rider
 * @param {number} hours
 * @returns {Promise<number>} The vitality regained.
 */
async function restAboard(rider, hours) {
	const system = rider.system;
	if (!rider.isOwner || targetKind(rider) !== "special" || system.construct || !system.vitality) return 0;
	const rate = (system.traits?.includes("fastHealing") ? DOUBLED : 1) * Math.max(1, system.featEffects?.healingRate ?? 1);
	const { vitality } = restHealing({ seconds: hours * HOUR, careerLevel: system.careerLevel ?? 1, treatment: (treatmentRate(rider) ?? 1) * forageRateOf(rider), rate });
	const value = Math.min(system.vitality.max, system.vitality.value + vitality);
	const gained = value - system.vitality.value;
	if (gained > 0) await rider.update(system.healthUpdate("vitality", value));
	return Math.max(0, gained);
}

/**
 * The clock moved: an uncomfortable or comfortable vehicle travelling overland counts the time since it last stopped,
 * and what its hours do to those inside (p294, p296). Uncomfortable, each of them takes 1 subdual damage for every
 * hour after the first; comfortable, each recovers vitality for the hours as if resting, crew included, but for one
 * whose own Rest moved the clock, who was healed for the time already. One counting rounds in a fight or a chase isn't
 * travelling overland. Active GC only.
 * @param {{inPlay: (options?: {type?: string|null}) => Actor[], elapsed: number, rested?: Set<string>}} tick
 */
async function travelInComfort({ inPlay, elapsed, rested = new Set() }) {
	if (!(elapsed > 0)) return;
	const byRound = roundBurners();
	const felt = (vehicle) => ["COM", "UNC"].some((code) => hasQuality(vehicle.system.qualityList ?? [], code));
	const travelling = inPlay({ type: "vehicle" }).filter((vehicle) => vehicle.isOwner && vehicle.system.moving && vehicle.system.currentMph > 0 && felt(vehicle) && !byRound(vehicle));
	for (const vehicle of travelling) {
		// It travels only as long as its fuel lasts (p227): a tank that ran dry part way ends the trip there, and a dry one
		// goes nowhere. The fuel's own listener burns it after this one, so the hours left are still those it set out with.
		const went = fuelledSeconds({ seconds: elapsed, fuelHours: vehicle.system.fuelHours, speed: vehicle.system.currentMph, cruise: speedsOf(vehicle).cruise });
		if (!(went > 0)) continue;
		const before = vehicle.system.travelSeconds ?? 0;
		const after = before + went;
		await vehicle.update({ "system.travelSeconds": after });
		const toll = travelComfort(vehicle.system.qualityList ?? [], before, after);
		const riders = ridersOf(vehicle);
		if (!riders.length || (!toll.subdual && !toll.restHours)) continue;
		const lines = [];
		if (toll.subdual) {
			lines.push(t("spycraft.vehicle.comfort.uncomfortable", { name: vehicle.name, hours: travelHours(after), amount: toll.subdual }));
			const reason = t("spycraft.vehicle.comfort.title", { name: vehicle.name });
			for (const rider of riders) await applyDamage(rider, { amounts: [toll.subdual], types: ["subdual"], ignoreDr: true, reason });
		}
		if (toll.restHours) {
			lines.push(t("spycraft.vehicle.comfort.comfortable", { name: vehicle.name, hours: toll.restHours }));
			for (const rider of riders.filter((entry) => !rested.has(entry.uuid))) {
				const gained = await restAboard(rider, toll.restHours);
				if (gained) lines.push(t("spycraft.vehicle.comfort.rested", { name: rider.name, amount: gained }));
			}
		}
		await postCard(vehicle, await renderCard("round-summary", { title: t("spycraft.vehicle.comfort.title", { name: vehicle.name }), lines }));
	}
}

/** Called during init. */
export function registerVehicleTravel() {
	CONFIG.queries[TRAVEL_QUERY] = runTravel;
	// Comfort first: it reads the fuel each vehicle had as the clock moved, which the fuel's listener then burns.
	onClockTick(travelInComfort);
	onClockTick(burnTravelFuel);
}
