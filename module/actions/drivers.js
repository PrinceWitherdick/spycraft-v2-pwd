import { postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { attackDefense } from "../rules/combat.js";
import {
	FAMILIAR_PICKS_FLAG, OPERATED_FLAG, addOperated, bailingOutSides, familiarHoursNeeded, operatorKey, droneBarsRegroup, familiarBonus, familiarLimit, familiarThisMission, isFamiliar,
	mountDefense, pickFamiliar, roughRidden
} from "../rules/drivers.js";
import { hasQuality } from "../rules/gear-codes.js";
import { TRADE_IN_FAMILIAR } from "../rules/wheels.js";
import { SYSTEM_ID } from "../system-id.js";
import { chooseOption, confirm } from "./check.js";
import { refuse } from "./check-results.js";
import { epochs, registerActionPart } from "./feat-rules.js";
import { favoredItems } from "./own-gear.js";
import { actorsInPlay, onClockTick } from "./scene.js";

/**
 * Drivers, mounts and familiar vehicles (M76, module/rules/drivers.js): the vehicles a Wheelman picks as familiar each
 * mission and the bonus they gain (Vehicle Familiarity, p53), Soup Her Up's familiar vehicles (p54), Rough Riding's
 * off-road reading (p46, p53), Mount Up's Defense (p194), Simulator Jockey's Regroup (p195) and Bail Out!'s Long Gone
 * crash (p193).
 */

// ---------- Vehicle Familiarity (p53) ----------

/**
 * The UUIDs a vehicle goes by: its own, and for an unlinked token's actor the world actor it was made from, so a pick
 * of the world vehicle covers its tokens.
 * @param {Actor} vehicle
 * @returns {string[]}
 */
const vehicleUuids = (vehicle) => [vehicle.uuid, vehicle.isToken ? vehicle.token?.baseActor?.uuid : null].filter(Boolean);

/**
 * The vehicles a character picked as familiar this mission, by UUID.
 * @param {Actor|null|undefined} actor
 * @returns {string[]}
 */
export const familiarPicksOf = (actor) => familiarThisMission(actor?.flags?.[SYSTEM_ID]?.[FAMILIAR_PICKS_FLAG], epochs().mission);

/**
 * Whether a character picked a vehicle or mount as familiar this mission.
 * @param {Actor|null|undefined} actor
 * @param {Actor|null|undefined} vehicle
 * @returns {boolean}
 */
export function familiarTo(actor, vehicle) {
	if (!actor || vehicle?.type !== "vehicle") return false;
	// The vehicle a Trade-In brought this mission, by name: it's an item until the GC puts it in play (p54; M126).
	const traded = actor.flags?.[SYSTEM_ID]?.[TRADE_IN_FAMILIAR];
	if (traded?.name && traded.mission === epochs().mission && (vehicle.isToken ? vehicle.token?.baseActor?.name ?? vehicle.name : vehicle.name) === traded.name) return true;
	return isFamiliar(actor.flags?.[SYSTEM_ID]?.[FAMILIAR_PICKS_FLAG], epochs().mission, vehicleUuids(vehicle));
}

/**
 * The bonus a vehicle or mount gains to Defense and Damage saves from those who picked it as familiar this mission
 * (p53): the best Vehicle Familiarity bonus among them, wherever they are.
 * @param {Actor|null|undefined} vehicle
 * @returns {number}
 */
export function familiarBonusOf(vehicle) {
	if (vehicle?.type !== "vehicle") return 0;
	let characters;
	try {
		characters = actorsInPlay().filter((actor) => actor.type !== "vehicle" && Number(actor.system?.featEffects?.familiarBonus) > 0);
	} catch {
		return 0;
	}
	return familiarBonus(characters.filter((actor) => familiarTo(actor, vehicle)).map((actor) => actor.system.featEffects.familiarBonus));
}

/**
 * The vehicles a character may pick as familiar: those in play they can see, the one they drive first.
 * @param {Actor} actor
 * @returns {Actor[]}
 */
function familiarCandidates(actor) {
	const vehicles = actorsInPlay({ type: "vehicle", allScenes: true }).filter((vehicle) => vehicle.testUserPermission(game.user, "LIMITED"));
	const driven = vehicles.find((vehicle) => vehicle.system.driver === actor.uuid);
	return driven ? [driven, ...vehicles.filter((vehicle) => vehicle !== driven)] : vehicles;
}

/**
 * Ask which vehicle or mount a character picks as familiar for this mission.
 * @param {Actor} actor
 * @param {object} rule Its `value` is Vehicle Familiarity's stage, which is also its bonus.
 * @returns {Promise<{vehicle: Actor, limit: number, bonus: number}|false>}
 */
async function preparePick(actor, rule) {
	const vehicles = familiarCandidates(actor);
	if (!vehicles.length) return refuse("spycraft.drivers.noVehicles");
	const stage = Math.max(1, Math.trunc(Number(rule.value)) || 1);
	const limit = familiarLimit(stage);
	const current = familiarPicksOf(actor);
	const choice = await chooseOption({
		title: rule.name || rule.label,
		label: t("spycraft.drivers.pickLabel"),
		hint: [rule.text, t("spycraft.drivers.pickHint", { limit })].filter(Boolean).join(" "),
		options: vehicles.map((vehicle) => ({
			value: vehicle.uuid, label: current.includes(vehicle.uuid) ? t("spycraft.drivers.alreadyFamiliar", { name: vehicle.name }) : vehicle.name
		}))
	});
	const vehicle = choice ? vehicles.find((entry) => entry.uuid === choice) : null;
	if (!vehicle) return false;
	if (current.includes(vehicle.uuid)) return refuse("spycraft.drivers.already", { name: vehicle.name });
	// A mission-gear vehicle needs hours at its controls first; a Lifestyle or Favored Gear one doesn't (p53; M126).
	const need = ownVehicle(actor, vehicle) ? 0 : familiarHoursNeeded({ caliber: highestCaliber(vehicle), stage });
	const have = operatedHours(vehicle, actor);
	if (have < need &&!(await confirm(rule.name || rule.label, t("spycraft.drivers.hoursShort", { name: vehicle.name, need, have: Math.floor(have * 10) / 10 })))) {
		return refuse("spycraft.drivers.notYet", { name: vehicle.name, need });
	}
	return { vehicle, limit, bonus: stage };
}

/**
 * Whether a vehicle is the character's own, from their Lifestyle or chosen with Favored Gear (p53), which needs no
 * hours before it's picked as familiar: a vehicle pick of theirs by its name (as Trade-In matches them, wheels.js)
 * whose source is Lifestyle, or which a Favored Gear names.
 * @param {Actor} actor
 * @param {Actor} vehicle
 * @returns {boolean}
 */
function ownVehicle(actor, vehicle) {
	const picks = actor.items.filter((item) => item.type === "vehicle" && item.name === vehicle.name);
	if (!picks.length) return false;
	const favored = new Set(favoredItems(actor));
	return picks.some((item) => item.system.pick?.source === "lifestyle" || favored.has(item));
}

/**
 * The highest Caliber of a vehicle or mount and the weapons and gadgets installed in it (p53).
 * @param {Actor} vehicle
 * @returns {number}
 */
const highestCaliber = (vehicle) => Math.max(Number(vehicle.system?.caliber) || 1,
	...vehicle.items.filter((item) => ["weapon", "mechanism", "gear"].includes(item.type)).map((item) => Number(item.system?.caliber) || 0));

/**
 * The hours a character has operated a vehicle, from its record (OPERATED_FLAG), the world actor's for a token's.
 * @param {Actor} vehicle
 * @param {Actor} actor
 * @returns {number}
 */
function operatedHours(vehicle, actor) {
	const stores = [vehicle, vehicle.isToken ? vehicle.token?.baseActor : null].filter(Boolean);
	const seconds = Math.max(0, ...stores.map((entry) => Number(entry.getFlag(SYSTEM_ID, OPERATED_FLAG)?.[operatorKey(actor.uuid)]) || 0));
	return seconds / 3600;
}

/**
 * Count the time each driver spends at the controls of the vehicles in play as the clock moves (p53; M126). The GC's
 * client, from the clock's shared tick (module/actions/scene.js onClockTick).
 * @param {{inPlay: (options?: {type?: string}) => Actor[], elapsed: number}} tick
 */
async function countOperated({ inPlay, elapsed }) {
	if (!(elapsed > 0)) return;
	// Unlinked tokens of one vehicle share their base actor's record, so add up each record's time before writing it.
	const records = new Map();
	for (const vehicle of inPlay({ type: "vehicle" }).filter((entry) => entry.system.driver)) {
		const record = vehicle.isToken ? vehicle.token?.baseActor ?? vehicle : vehicle;
		const kept = records.get(record) ?? record.getFlag(SYSTEM_ID, OPERATED_FLAG);
		records.set(record, addOperated(kept, vehicle.system.driver, elapsed));
	}
	await Promise.all([...records].map(([record, operated]) => record.setFlag(SYSTEM_ID, OPERATED_FLAG, operated)));
}

/**
 * Keep the pick, and say so: the vehicle it gave way to, if any.
 * @param {Actor} actor
 * @param {{vehicle: Actor, limit: number, bonus: number}} state
 */
async function pickVehicle(actor, { vehicle, limit, bonus }) {
	const { picks, dropped } = pickFamiliar(actor.getFlag(SYSTEM_ID, FAMILIAR_PICKS_FLAG), vehicle.uuid, epochs().mission, limit);
	await actor.setFlag(SYSTEM_ID, FAMILIAR_PICKS_FLAG, picks);
	const lines = [t("spycraft.drivers.picked", { name: actor.name, vehicle: vehicle.name, bonus })];
	for (const uuid of dropped) {
		let name = uuid;
		try {
			name = fromUuidSync(uuid)?.name ?? uuid;
		} catch {
			// A vehicle inside a compendium, or gone.
		}
		lines.push(t("spycraft.drivers.dropped", { vehicle: name }));
	}
	await postNote(actor, lines.join(" "));
}

/**
 * Whether a character may improve a vehicle (Soup Her Up, p54): only one they picked as familiar.
 * @param {Actor} actor
 * @param {Actor} vehicle
 * @returns {boolean}
 */
export const mayImprove = (actor, vehicle) => familiarTo(actor, vehicle);

// ---------- Rough Riding (p46, p53) ----------

/**
 * A vehicle's qualities as Table 4.76 reads them under its driver: off-road when the driver's Rough Riding covers it.
 * @param {Actor} vehicle
 * @param {Actor|null|undefined} driver
 * @returns {{code: string, param?: string}[]}
 */
export function hazardQualities(vehicle, driver) {
	const qualities = vehicle.system.qualityList ?? [];
	return roughRidden(qualities, vehicle.system.vehicleType, driver?.system?.featEffects?.roughRiding);
}

// ---------- Mount Up (p194) ----------

/**
 * A ridden mount's Defense under Mount Up (p194): its rider's own when higher. Any other vehicle's stands. The rider's
 * is read against the same attack, so one that ignores or halves dodge bonuses (a laser, flechette) does so to theirs.
 * @param {Actor} vehicle
 * @param {Actor|null|undefined} rider Its driver.
 * @param {number} defense Its Defense as it stands.
 * @param {object} [attack] attackDefense's options for this attack (ignoreDodge, halveDodgeSize and the like).
 * @returns {number}
 */
export function mountDefenseOf(vehicle, rider, defense, attack = {}) {
	if (vehicle.system.vehicleType !== "mount" || !rider?.system?.featEffects?.mountRiderDefense || !rider.system.defense) return defense;
	return mountDefense(defense, attackDefense(rider.system.defense, attack));
}

// ---------- Simulator Jockey (p195) ----------

/**
 * Whether a character operates a drone: they drive a vehicle with the drone quality, wherever they stand.
 * @param {Actor|null|undefined} actor
 * @param {Actor|null|undefined} vehicle The vehicle they drive.
 * @returns {boolean}
 */
export const operatesDrone = (actor, vehicle) => Boolean(actor && vehicle?.system?.driver === actor.uuid && hasQuality(vehicle.system.qualityList ?? [], "DRN"));

/**
 * Whether operating a drone keeps a character from Regrouping (p294), unless they hold Simulator Jockey (p195).
 * @param {Actor} actor
 * @param {Actor|null|undefined} vehicle The vehicle they drive.
 * @returns {boolean}
 */
export const regroupBarredByDrone = (actor, vehicle) => droneBarsRegroup({ drone: operatesDrone(actor, vehicle), droneControl: Boolean(actor?.system?.featEffects?.droneControl) });

// ---------- Bail Out! (p193) ----------

/**
 * Crash the chase sides that chose Long Gone through Bail Out! this round, as the round ends (p193): when the GC moves
 * on to the next round, or as the chase ends. Whoever crashes is out of the chase (p367): the caller takes them out.
 * @param {object} conflict
 * @returns {Promise<string[]>} The UUIDs the crashes take out of the chase.
 */
export async function crashBailedOut(conflict) {
	if (conflict?.type !== "chase") return [];
	const sides = bailingOutSides(conflict);
	if (!sides.length) return [];
	const { crashSide, crashTargets, crashedOut } = await import("./conflict/chases.js");
	const { sideName } = await import("./conflict/run.js");
	const out = [];
	for (const side of sides) {
		const targets = crashTargets(conflict, side);
		out.push(...crashedOut(targets));
		await crashSide(conflict, side, { targets, reason: t("spycraft.drivers.bailOutReason", { name: sideName(conflict, side) }) });
	}
	return out;
}

/** Called during init. */
export function registerDrivers() {
	registerActionPart({ field: "familiarPick", posts: true, prepare: preparePick, run: (actor, _rule, state) => pickVehicle(actor, state) });
	onClockTick(countOperated);
}
