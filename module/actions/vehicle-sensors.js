import { t, warn } from "../i18n.js";
import { succeeded } from "../rules/check-card.js";
import { INTERFERENCE, MILE } from "../rules/electronics.js";
import { synergyBonus, wholeNumber } from "../rules/modifiers.js";
import { SENSOR_SWEEP_TAGS, sensorSweep, vehicleSensors } from "../rules/vehicle-qualities.js";
import { askFields, rollSkillCheck } from "./check.js";
import { actorRef, patientOf, postResult, registerResult } from "./check-results.js";
import { chaseRange } from "./conflict.js";
import { vehicleJammers } from "./drone-links.js";
import { jammersOnPath } from "./electronics.js";
import { actorToken, actorsInPlay, currentTargets, distanceBetween } from "./scene.js";
import { signatureOf } from "./vehicle-qualities.js";
import { aboardOf } from "./vehicles.js";

/**
 * A vehicle's sensors in play (p278, p293, p296; M121). The vehicle sheet's Sensor sweep asks which sensor looks for
 * which vehicle, and how far off it is. The sensor's signal has its Power Rating and a 10-mile range increment under the
 * signal rules (module/rules/electronics.js): within 5 increments it reaches the target, and whoever works it makes an
 * Electronics (Int) check against the target's signature DC for that kind of sensor (Table 4.75), with Search's
 * synergy and the Gear Only, Hearing and Vision tags. At 6 to 10 increments the signal is degraded: an Electronics (Int)
 * check against Table 4.64's DC picks it up first, and its card's Apply then rolls the search. Jamming along the way
 * cuts the sensor's Power Rating, and blinds it at 0.
 */

/** The tags of the check that picks up a degraded signal (p278): Hearing and Vision. */
const DEGRADED_TAGS = Object.freeze(["HER", "VIS"]);

/**
 * Those aboard a vehicle who can work its sensors for this user: its driver first, a drone's operator among them.
 * @param {Actor} vehicle
 * @returns {Actor[]}
 */
const operatorsOf = (vehicle) => aboardOf(vehicle).filter((actor) => actor.isOwner && actor.system.skills?.electronics);

/**
 * The vehicles a user may look for by name: for the GC every vehicle in play, and for a player those they may open the
 * sheet of and those with a token on the scene being viewed that isn't hidden from them. The list names its entries, so
 * a vehicle the GC keeps out of sight isn't on a player's; any other target is the signature DC the GC gives, typed in.
 * @param {Actor} vehicle The vehicle whose sensors are used.
 * @param {User} [user] Who asks.
 * @returns {Actor[]}
 */
export function sweepTargets(vehicle, user = game.user) {
	const others = actorsInPlay({ type: "vehicle" }).filter((other) => other !== vehicle);
	if (user.isGM) return others;
	const shown = new Set((canvas?.ready ? canvas.scene?.tokens.contents ?? [] : []).filter((token) => !token.hidden).map((token) => token.actor));
	return others.filter((other) => shown.has(other) || other.testUserPermission(user, "LIMITED"));
}

/**
 * The feet between two actors' tokens on the scene being viewed, or null when they can't be measured.
 * @param {Actor} from
 * @param {Actor|null} to
 * @returns {number|null}
 */
function feetBetween(from, to) {
	const [own, theirs] = [actorToken(from)?.object, to ? actorToken(to)?.object : null];
	return own && theirs ? distanceBetween(own, theirs) : null;
}

/**
 * The jamming between a sensor and its target (p278, p296): carried jammers switched on, and other vehicles' jamming
 * gear, along the line between the two tokens.
 * @param {Actor} vehicle The sensor's.
 * @param {Actor|null} target
 * @returns {{name: string, power: number, increment: number|null, feet: number}[]}
 */
function jammersBetween(vehicle, target) {
	const [own, theirs] = [actorToken(vehicle)?.object, target ? actorToken(target)?.object : null];
	if (!own || !theirs || !canvas.ready) return [];
	return [...jammersOnPath(own.center, theirs.center), ...vehicleJammers(canvas.scene, own.center, theirs.center, vehicle)];
}

/**
 * Roll the check that finds a vehicle with a sensor (p293): Electronics (Int) against its signature DC, with Search's
 * synergy bonus and the Gear Only, Hearing and Vision tags.
 * @param {Actor} operator
 * @param {{vehicle: string, target: string, kind: string, dc: number}} sweep
 * @returns {Promise<ChatMessage|null>}
 */
function rollSearch(operator, sweep) {
	return rollSkillCheck(operator, "electronics", {
		check: "", attribute: "int", dc: sweep.dc, tags: [...SENSOR_SWEEP_TAGS],
		parts: [{ synergy: synergyBonus(operator.system.skills?.search?.ranks ?? 0) }],
		cardExtra: { reason: t("spycraft.vehicle.sensors.reason", { ...sweep, kind: t(`spycraft.vehicle.signatureKinds.${sweep.kind}`) }) }
	});
}

/**
 * Sweep for a vehicle with one of a vehicle's sensors (p278, p293, p296).
 * @param {Actor} vehicle The vehicle whose sensors are used.
 * @returns {Promise<ChatMessage|null>} The check's card, when one is rolled.
 */
export async function sweepWithSensors(vehicle) {
	const system = vehicle?.system;
	const sensors = vehicleSensors(system?.qualityList ?? []);
	if (!sensors.length) return warn("spycraft.vehicle.sensors.none", { name: vehicle?.name ?? "" });
	const operators = operatorsOf(vehicle);
	if (!operators.length) return warn("spycraft.vehicle.sensors.noOperator", { name: vehicle.name });
	// The vehicles it might look for, the one the user targets first; one that isn't among them is looked for by the
	// signature DC typed in.
	const others = sweepTargets(vehicle);
	const aimed = currentTargets().map(({ actor }) => actor).find((actor) => others.includes(actor)) ?? null;
	const targets = aimed ? [aimed, ...others.filter((other) => other !== aimed)] : others;
	const kindName = (kind) => t(`spycraft.vehicle.signatureKinds.${kind}`);
	const none = { value: "", label: t("spycraft.electronics.noInterference") };
	const form = await askFields({
		title: t("spycraft.vehicle.sensors.title", { name: vehicle.name }),
		icon: "fa-solid fa-satellite-dish",
		hint: t("spycraft.vehicle.sensors.hint"),
		fields: [
			{
				name: "sensor", label: t("spycraft.vehicle.sensors.sensor"), value: sensors[0].kind,
				options: sensors.map((sensor) => ({
					value: sensor.kind,
					label: t(sensor.power === null ? "spycraft.vehicle.sensors.unrated" : "spycraft.vehicle.sensors.rated", { kind: kindName(sensor.kind), power: sensor.power })
				}))
			},
			...(operators.length > 1 ? [{
				name: "operator", label: t("spycraft.vehicle.sensors.operator"), value: operators[0].uuid,
				options: operators.map((actor) => ({ value: actor.uuid, label: actor.name }))
			}] : []),
			...(targets.length ? [{
				name: "target", label: t("spycraft.vehicle.sensors.target"), value: targets[0].uuid,
				options: [...targets.map((actor) => ({ value: actor.uuid, label: actor.name })), { value: "", label: t("spycraft.vehicle.sensors.other") }]
			}] : []),
			{ name: "signature", label: t("spycraft.vehicle.sensors.signature"), value: "", min: 0 },
			{ name: "miles", label: t("spycraft.vehicle.sensors.miles"), value: "", min: 0 },
			{ name: "power", label: t("spycraft.vehicle.sensors.power"), value: "", min: 0 },
			{ name: "interference", label: t("spycraft.electronics.interference"), value: "", options: [none, ...Object.keys(INTERFERENCE).map((key) => ({ value: key, label: t(`spycraft.electronics.interferences.${key}`) }))] },
			{ name: "interferenceFeet", label: t("spycraft.electronics.interferenceFeet"), value: 0, min: 0 }
		],
		ok: t("spycraft.vehicle.sensors.ok")
	});
	if (!form) return null;
	const sensor = sensors.find((entry) => entry.kind === form.sensor) ?? sensors[0];
	const operator = operators.find((actor) => actor.uuid === form.operator) ?? operators[0];
	const target = targets.find((actor) => actor.uuid === form.target) ?? null;
	const power = form.power === "" ? sensor.power : wholeNumber(form.power);
	if (power === null) return warn("spycraft.vehicle.sensors.noPower", { name: vehicle.name, kind: kindName(sensor.kind) });
	// Its signature as it stands: its Size or signature Size, its speed, its own jamming and a chase's Maneuvering Room.
	const signature = target ? signatureOf(target, sensor.kind, { room: chaseRange(operator, target)?.room ?? null })
		: form.signature === "" || form.signature === undefined ? null : wholeNumber(form.signature);
	if (!target && signature === null) return warn("spycraft.vehicle.sensors.noTarget", { name: vehicle.name });
	// The distance typed in miles, or else what the map shows between the two tokens. With neither there's no range to
	// sweep at, and guessing 0 would find any target whatever lies between.
	const feet = form.miles === "" || form.miles === undefined ? feetBetween(vehicle, target) : Math.max(0, Number(form.miles) || 0) * MILE;
	if (feet === null) return warn("spycraft.vehicle.sensors.noDistance", { name: vehicle.name, target: target?.name ?? t("spycraft.vehicle.sensors.something") });
	const environment = INTERFERENCE[form.interference];
	const jammers = [...jammersBetween(vehicle, target), ...(environment ? [{ ...environment, feet: Number(form.interferenceFeet) || 0 }] : [])];
	const sweep = sensorSweep({ power, feet, signature, jammers });
	const names = { name: vehicle.name, target: target?.name ?? t("spycraft.vehicle.sensors.something"), kind: kindName(sensor.kind) };
	const lines = [
		t("spycraft.vehicle.sensors.line", { ...names, power, miles: Math.round((feet / MILE) * 10) / 10, increments: sweep.increments }),
		...jammers.filter((jammer) => jammer.name).map((jammer) => t("spycraft.electronics.jammerFound", { name: jammer.name, power: jammer.power, feet: Math.round(jammer.feet) })),
		t(`spycraft.vehicle.sensors.status.${sweep.status}`, { ...names, power: sweep.power, dc: sweep.dc, signalDc: sweep.signalDc })
	];
	await postResult(operator, t("spycraft.vehicle.sensors.title", { name: vehicle.name }), lines);
	const found = { vehicle: vehicle.name, target: names.target, kind: sensor.kind, dc: sweep.dc };
	if (sweep.status === "clear") return rollSearch(operator, found);
	if (sweep.status !== "degraded") return null;
	// A degraded signal is picked up first (p278); that check's Apply then rolls the search.
	return rollSkillCheck(operator, "electronics", {
		check: "", attribute: "int", dc: sweep.signalDc, tags: [...DEGRADED_TAGS],
		cardExtra: {
			reason: t("spycraft.vehicle.sensors.degradedReason", { ...names, increments: sweep.increments }),
			apply: { kind: "sensorReturn", by: "owner", patient: actorRef(operator), sweep: found }
		}
	});
}

/**
 * A degraded signal's card's Apply: picked up, its operator rolls the search for the target; lost, there's nothing to
 * search with.
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {string} tier
 */
async function applyReturn(_message, state, tier) {
	const operator = patientOf(state);
	const sweep = state.apply?.sweep;
	if (!operator || !sweep) return;
	if (!succeeded(tier)) {
		await postResult(operator, t("spycraft.vehicle.sensors.title", { name: sweep.vehicle }), [t("spycraft.vehicle.sensors.returnLost", { target: sweep.target })]);
		return;
	}
	await rollSearch(operator, sweep);
}

/** Called during init. */
export function registerVehicleSensors() {
	registerResult("sensorReturn", { label: "spycraft.vehicle.sensors.applyReturn", run: applyReturn });
}
