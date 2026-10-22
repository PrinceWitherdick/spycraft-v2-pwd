import { postNote } from "../chat/cards.js";
import { signed, t, warn } from "../i18n.js";
import { hasQuality } from "../rules/gear-codes.js";
import { VTL_SHIFT, jammingPower } from "../rules/vehicle-qualities.js";
import { boostRolled, mountWeapons } from "../rules/vehicle-upgrades.js";
import { chooseOption } from "./check.js";
import { takeAction } from "./combat-actions.js";
import { driverAction, driverOf, untrainedWith } from "./vehicle-qualities.js";

/**
 * Vehicle upgrades and qualities in play (module/rules/vehicle-upgrades.js, module/rules/vehicle-qualities.js,
 * p283, p295–299): triggering and refilling an acceleration boost, switching jamming gear on and off, a VTOL
 * aircraft's trade between its Ratings, and keeping an agent's vehicle weapons within its mounts.
 */

/** Update option: the weapon went onto a firmpoint, which takes a full action in a fight (p295). */
const FIRMPOINT = "spycraftFirmpoint";

/**
 * Trigger a vehicle's acceleration boost (p298): a free action that raises its Acceleration Rating by 1d4. The
 * Rating falls by 1 as each later round starts (module/actions/vehicles.js vehicleRound). A natural 1 empties the
 * system. Only one boost works at a time.
 * @param {Actor} vehicle
 * @returns {Promise<ChatMessage|null>}
 */
export async function triggerBoost(vehicle) {
	const system = vehicle?.system;
	if (!vehicle?.isOwner || !system.hasBoost) return null;
	if (system.boostEmpty) {
		warn("spycraft.vehicleUpgrades.boostEmpty", { name: vehicle.name });
		return null;
	}
	if (system.boost > 0) {
		warn("spycraft.vehicleUpgrades.boostRunning", { name: vehicle.name });
		return null;
	}
	const roll = await new Roll("1d4").evaluate();
	const { boost, empty } = boostRolled(roll.total);
	await vehicle.update({ "system.boost": boost, "system.boostEmpty": empty });
	const lines = [t("spycraft.vehicleUpgrades.boosted", { name: vehicle.name, amount: boost })];
	if (empty) lines.push(t("spycraft.vehicleUpgrades.boostEmptied", { name: vehicle.name }));
	return postNote(vehicle, lines.join(" "), { rolls: [roll] });
}

/**
 * Refill an emptied acceleration boost (p298): 1 Vehicle gear pick or 5% of what the upgrade cost to install, which
 * the GC settles.
 * @param {Actor} vehicle
 */
export async function refillBoost(vehicle) {
	if (!vehicle?.isOwner || !vehicle.system.boostEmpty) return;
	await vehicle.update({ "system.boostEmpty": false });
	await postNote(vehicle, t("spycraft.vehicleUpgrades.boostRefilled", { name: vehicle.name }));
}

/**
 * Switch a vehicle's jamming gear on or off (p296): a half action of the driver's a point of its Power Rating, at
 * most a full action charged this round. While it's on, its radar signature grows by half its Power Rating in Size
 * categories (module/actions/vehicle-qualities.js signatureOf).
 * @param {Actor} vehicle
 */
export async function toggleJamming(vehicle) {
	const power = jammingPower(vehicle?.system.qualityList ?? []);
	if (!vehicle?.isOwner || !power) return;
	const on = !vehicle.system.jamming;
	await driverAction(vehicle, { "system.jamming": on }, power >= 2 ? "full" : "half",
		t(on ? "spycraft.vehicleUpgrades.jammingOn" : "spycraft.vehicleUpgrades.jammingOff", { name: vehicle.name, actions: power }));
}

/**
 * Trade a VTOL aircraft's Acceleration for Turning, or back, by up to 2 (p297): a half action of its pilot's, who
 * mustn't be untrained with it.
 * @param {Actor} vehicle
 * @returns {Promise<boolean>} Whether the trade was made.
 */
export async function trimVtl(vehicle) {
	if (!vehicle?.isOwner || !hasQuality(vehicle.system.qualityList ?? [], "VTL")) return false;
	const driver = driverOf(vehicle);
	if (driver && untrainedWith(driver, vehicle)) {
		warn("spycraft.vehicleUpgrades.vtlUntrained", { name: driver.name, vehicle: vehicle.name });
		return false;
	}
	const options = [];
	for (let shift = VTL_SHIFT; shift >= -VTL_SHIFT; shift--) {
		options.push({ value: String(shift), label: shift ? t("spycraft.vehicleUpgrades.vtlOption", { acceleration: signed(shift), turning: signed(-shift) }) : t("spycraft.vehicleUpgrades.vtlNone") });
	}
	const chosen = await chooseOption({ title: t("spycraft.vehicleUpgrades.vtlTitle", { name: vehicle.name }), options });
	if (chosen === null || chosen === undefined) return false;
	await vehicle.update({ "system.vtlShift": Number(chosen) || 0 });
	if (driver) await takeAction(driver, "half");
	return true;
}

/**
 * Where a weapon would go if it were installed in an agent's vehicle item, with the weapons already there
 * (module/rules/vehicle-upgrades.js mountWeapons).
 * @param {Item} weapon
 * @param {Item} vehicle An owned vehicle item.
 * @returns {{mount: string|null, reason: string|null}}
 */
function mountFor(weapon, vehicle) {
	const entry = (item) => ({
		id: item.id, name: item.name, vehicleWeapon: item.system.category === "vehicle", category: item.system.category,
		qualities: item.system.qualityList ?? [], hardpoints: item.system.hardpoints ?? 1
	});
	const aboard = (vehicle.parent?.items ?? []).filter((item) => item.type === "weapon" && item.id !== weapon.id && item.system.installedIn === vehicle.id);
	const result = mountWeapons(vehicle.system.mounts ?? { spots: 0, hardpoints: 0, hidden: 0, firmpoints: 0 }, [...aboard.map(entry), entry(weapon)]);
	const placed = result.placed.find((place) => place.id === weapon.id);
	return placed ? { mount: placed.mount, reason: null } : { mount: null, reason: result.over.find((over) => over.id === weapon.id)?.reason ?? "full" };
}

/**
 * Refuse to install a weapon in a vehicle whose mounts can't take it (p295–296, p299), and mark one going onto a
 * firmpoint so the fight charges its full action.
 * @param {Item} item
 * @param {object} changes
 * @param {object} options
 * @returns {boolean|void}
 */
function guardMounts(item, changes, options) {
	const host = changes.system?.installedIn;
	if (item.type !== "weapon" || !host || host === item.system.installedIn) return;
	const vehicle = item.parent?.items?.get(host);
	// A vehicle with no Size on record can't be judged.
	if (vehicle?.type !== "vehicle" || !vehicle.system.sizeCategory) return;
	const { mount, reason } = mountFor(item, vehicle);
	if (!mount) {
		warn(`spycraft.vehicleUpgrades.mountRefused.${reason}`, { weapon: item.name, vehicle: vehicle.name });
		return false;
	}
	if (mount === "firmpoint") options[FIRMPOINT] = true;
}

/**
 * Installing a weapon on a firmpoint is a full action in a fight, beside readying it (p295); it's used from there at
 * 1/2 cover.
 * @param {Item} item
 * @param {object} _changes
 * @param {object} options
 * @param {string} userId
 */
async function chargeFirmpoint(item, _changes, options, userId) {
	if (!options[FIRMPOINT] || userId !== game.user.id || !item.parent) return;
	await takeAction(item.parent, "full");
	await postNote(item.parent, t("spycraft.vehicleUpgrades.firmpointMounted", { name: item.parent.name, weapon: item.name }));
}

/** Called during init. */
export function registerVehicleUpgrades() {
	Hooks.on("preUpdateItem", guardMounts);
	Hooks.on("updateItem", chargeFirmpoint);
}
