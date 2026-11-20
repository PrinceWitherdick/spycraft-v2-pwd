import { postCard, renderCard } from "../chat/cards.js";
import { t } from "../i18n.js";
import { MILE, distanceToPath } from "../rules/electronics.js";
import { hasQuality } from "../rules/gear-codes.js";
import { VEHICLE_JAMMING_INCREMENT, droneLink, droneLinkStatus, jammingPower } from "../rules/vehicle-qualities.js";
import { SYSTEM_ID } from "../system-id.js";
import { jammersOnPath } from "./electronics.js";
import { actorsInPlay } from "./scene.js";
import { driverOf, vehicleAboard } from "./vehicle-qualities.js";
import { stopVehicle } from "./vehicles.js";

/**
 * Drone control links (p294, p297, p278). A drone is controlled by cable or by radio with a Signal Rating, out to the
 * maximum range the drone table gives (module/rules/vehicle-qualities.js DRONE_LINKS). Its operator is its driver,
 * wherever their token stands. Out of range, or with jamming taking a radio link's Signal Rating to 0, the drone
 * loses its control signal and stops (hovering or circling if it flies). The link is checked from the vehicle sheet,
 * and again whenever the drone's or its operator's token moves or jamming gear is switched on or off; a lost link
 * isn't restored by itself until the next check finds it back.
 */

/** Flag on the drone: the link's status at its last check. */
const LINK_FLAG = "droneLink";

/** The statuses in which a drone has lost its control signal. */
const LOST = Object.freeze(["outOfRange", "jammed"]);

/**
 * A drone's control link, or null for a vehicle that isn't one.
 * @param {Actor} vehicle
 * @returns {import("../rules/vehicle-qualities.js").DroneLink|null}
 */
export const droneLinkOf = (vehicle) => (vehicle?.type === "vehicle" ? droneLink({ qualityList: vehicle.system.qualityList ?? [], name: vehicle.name }) : null);

/**
 * Where a token is headed: the center of its recorded position. While it moves, the document's own position follows
 * the animation, and an update hook still sees the old one.
 * @param {TokenDocument} token
 * @returns {{x: number, y: number}}
 */
const centerOf = (token) => token.getCenterPoint({ x: token._source.x, y: token._source.y });

/**
 * The jamming gear switched on aboard the vehicles on a scene, but the drone's own (or a sensor's own vehicle's), at the
 * nearest point of the path between two points (p296: a range increment of 5 miles).
 * @param {Scene} scene
 * @param {{x: number, y: number}} from
 * @param {{x: number, y: number}} to
 * @param {Actor} drone The vehicle whose own jamming gear doesn't count.
 * @returns {{name: string, power: number, increment: number, feet: number}[]}
 */
export function vehicleJammers(scene, from, to, drone) {
	const perPixel = scene.grid.distance / scene.grid.size;
	return scene.tokens.contents.flatMap((token) => {
		const vehicle = token.actor;
		if (vehicle?.type !== "vehicle" || vehicle === drone || !vehicle.system.jamming) return [];
		const power = jammingPower(vehicle.system.qualityList ?? []);
		return power > 0 ? [{ name: vehicle.name, power, increment: VEHICLE_JAMMING_INCREMENT, feet: distanceToPath(centerOf(token), from, to) * perPixel }] : [];
	});
}

/**
 * @typedef {object} DroneLinkNow  Where a drone's link stands.
 * @property {import("../rules/vehicle-qualities.js").DroneLink} link
 * @property {Actor|null} operator
 * @property {"linked"|"outOfRange"|"jammed"|"unknown"|"noOperator"} status
 * @property {number|null} feet   From the operator to the drone, when both are on one scene.
 * @property {number|null} signal What jamming leaves of a radio link's Signal Rating.
 * @property {{name: string, power: number}[]} jammers
 */

/**
 * An actor's tokens on every scene: an unlinked token's own, or each token linked to a world actor.
 * @param {Actor} actor
 * @returns {TokenDocument[]}
 */
function tokensOf(actor) {
	if (actor.isToken) return actor.token ? [actor.token] : [];
	return [...(game.scenes ?? [])].flatMap((scene) => scene.tokens.filter((token) => token.actorLink && token.actorId === actor.id));
}

/**
 * Where a drone's link stands now (p294, p278): its operator (driver) and it measured token to token, and the jamming
 * switched on around the path: vehicles' jamming gear on their scene, and jammers carried on the scene being viewed.
 * Null for a vehicle that isn't a drone.
 * @param {Actor} drone
 * @returns {DroneLinkNow|null}
 */
export function droneLinkNow(drone) {
	const link = droneLinkOf(drone);
	if (!link) return null;
	const operator = driverOf(drone);
	if (!operator) return { link, operator: null, status: "noOperator", feet: null, signal: link.signal, jammers: [] };
	// On whichever scene both stand, which needn't be the one the GC is viewing.
	const ours = tokensOf(drone);
	const theirsAll = tokensOf(operator);
	const own = ours.find((token) => theirsAll.some((other) => other.parent === token.parent)) ?? null;
	const theirs = own ? theirsAll.find((other) => other.parent === own.parent) : null;
	const scene = own?.parent ?? null;
	let feet = null;
	let jammers = [];
	if (scene) {
		const [from, to] = [centerOf(theirs), centerOf(own)];
		try {
			feet = Math.round(scene.grid.measurePath([from, to]).distance);
		} catch {
			feet = null;
		}
		if (link.kind === "radio") {
			jammers = [...(globalThis.canvas?.ready && canvas.scene === scene ? jammersOnPath(from, to) : []), ...vehicleJammers(scene, from, to, drone)];
		}
	}
	const { status, signal } = droneLinkStatus({ link, feet, jammers });
	return { link, operator, status, feet, signal, jammers };
}

/**
 * A distance in miles from a mile up, else in feet.
 * @param {number} feet
 * @returns {string}
 */
const distanceLabel = (feet) => (feet >= MILE ? t("spycraft.vehicle.droneLink.miles", { miles: Math.round((feet / MILE) * 10) / 10 }) : t("spycraft.vehicle.droneLink.feet", { feet }));

/**
 * What a drone's link is and how it stands, in words, for the sheet and the card.
 * @param {Actor} drone
 * @param {DroneLinkNow} now
 * @returns {string[]}
 */
export function droneLinkLines(drone, now) {
	const { link } = now;
	const range = Number.isFinite(link.feet) ? distanceLabel(link.feet) : t("spycraft.vehicle.droneLink.unknownRange");
	const lines = [link.kind === "cable"
		? t("spycraft.vehicle.droneLink.cable", { range })
		: t("spycraft.vehicle.droneLink.radio", { signal: link.signal ?? "—", range })];
	if (now.operator && Number.isFinite(now.feet)) lines.push(t("spycraft.vehicle.droneLink.distance", { operator: now.operator.name, distance: distanceLabel(now.feet) }));
	if (now.jammers.length && Number.isFinite(now.signal)) {
		lines.push(t("spycraft.vehicle.droneLink.jamming", { jammers: now.jammers.map((jammer) => jammer.name).join(", "), signal: now.signal }));
	}
	lines.push(t(`spycraft.vehicle.droneLink.status.${now.status}`, { name: drone.name, operator: now.operator?.name ?? "" }));
	return lines;
}

/**
 * Check a drone's control link (p294, p297). One that has lost it stops, hovering or circling if it flies, and a card
 * says why. By hand, a card comes either way; an automatic check posts only when the link is lost, or back after
 * being lost. The drone's owner (the GC) records the status.
 * @param {Actor} drone
 * @param {object} [options]
 * @param {boolean} [options.auto=false] A check a move or jamming set off.
 * @returns {Promise<DroneLinkNow|null>}
 */
export async function checkDroneLink(drone, { auto = false } = {}) {
	const now = droneLinkNow(drone);
	if (!now || !drone.isOwner) return now;
	if (auto && (now.status === "unknown" || now.status === "noOperator")) return now;
	const before = drone.getFlag(SYSTEM_ID, LINK_FLAG) ?? "linked";
	const lost = LOST.includes(now.status);
	const wasLost = LOST.includes(before);
	const moving = Boolean(drone.system.moving);
	if (auto && !(lost ? !wasLost || moving : wasLost)) return now;
	if (LOST.includes(now.status) || now.status === "linked") {
		if (before !== now.status) await drone.setFlag(SYSTEM_ID, LINK_FLAG, now.status);
	}
	if (lost && moving) await stopVehicle(drone);
	const lines = droneLinkLines(drone, now);
	if (lost && moving) lines.push(t("spycraft.vehicle.droneLink.stops", { name: drone.name }));
	if (!lost && wasLost && now.status === "linked") lines.push(t("spycraft.vehicle.droneLink.restored", { name: drone.name }));
	await postCard(drone, await renderCard("round-summary", { title: t("spycraft.vehicle.droneLink.title", { name: drone.name }), lines }));
	return now;
}

/**
 * Whether this client runs the automatic checks for a change one user made: the active GC's, or with no GC on, the
 * user who made it.
 * @param {string} userId
 * @returns {boolean}
 */
const runsChecks = (userId) => (game.users.activeGM ? game.users.activeGM.isSelf : userId === game.user.id);

/**
 * The drones a token stands for or controls: its own actor if that's a drone, or the drone its actor drives.
 * @param {TokenDocument} token
 * @returns {Actor[]}
 */
function dronesOfToken(token) {
	const actor = token.actor;
	if (!actor) return [];
	if (actor.type === "vehicle") return hasQuality(actor.system.qualityList ?? [], "DRN") ? [actor] : [];
	const aboard = vehicleAboard(actor);
	return aboard?.driver && hasQuality(aboard.vehicle.system.qualityList ?? [], "DRN") ? [aboard.vehicle] : [];
}

/**
 * Every drone in play that has an operator.
 * @returns {Actor[]}
 */
const operatedDrones = () => actorsInPlay({ type: "vehicle" }).filter((vehicle) => vehicle.system.driver && hasQuality(vehicle.system.qualityList ?? [], "DRN"));

/**
 * Check some drones' links one after another, logging rather than throwing.
 * @param {Actor[]} drones
 */
async function checkAll(drones) {
	for (const drone of drones) {
		try {
			await checkDroneLink(drone, { auto: true });
		} catch (error) {
			console.error(error);
		}
	}
}

/** Called during init. */
export function registerDroneLinks() {
	// A drone or its operator moved (p294).
	Hooks.on("updateToken", (token, changes, _options, userId) => {
		if (!("x" in changes || "y" in changes) || !runsChecks(userId)) return;
		const drones = dronesOfToken(token);
		if (drones.length) checkAll(drones);
	});
	// Jamming gear switched on or off: a vehicle's (p296), or a jammer someone carries (p278).
	Hooks.on("updateActor", (actor, changes, _options, userId) => {
		if (actor.type !== "vehicle" || !("jamming" in (changes.system ?? {})) || !runsChecks(userId)) return;
		checkAll(operatedDrones());
	});
	Hooks.on("updateItem", (item, changes, _options, userId) => {
		if (!item.system?.jammer || !("on" in (changes.system?.power ?? {})) || !runsChecks(userId)) return;
		checkAll(operatedDrones());
	});
}
