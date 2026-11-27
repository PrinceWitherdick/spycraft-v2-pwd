import { t, warn } from "../i18n.js";
import { defenseSystemCatches, defenseSystemReach } from "../rules/conflict-endings.js";
import { ROOM, ROOM_GRADES, crisisDc, roleOf, sideOf } from "../rules/conflicts.js";
import { maneuverCheck } from "../rules/vehicles.js";
import { feetBetween, tokenCenter } from "./area.js";
import { useCharge } from "./battery.js";
import { postChaseChecks } from "./chase-checks.js";
import { chooseMany, chooseOption } from "./check.js";
import { maneuverTargets, speedOf } from "./conflict/actions-closing.js";
import { chaseSidesOf } from "./conflict/chases.js";
import { levelsOf } from "./conflict/reading.js";
import { actorToken } from "./scene.js";
import { driverOf, vehicleAboard } from "./vehicle-qualities.js";

/**
 * A vehicle defense system Mechanism's obstacle (p283): a spike dropper, oil slick or smokescreen.
 * - In a chase, a Prey whose Lead is no greater than the Mechanism's Power Rating catches each Predator, who makes a
 *   Maneuver check against the Crisis DC (Table 6.1) or crashes.
 * - Outside one, each moving vehicle behind within 25 ft. × the Power Rating makes the same check against the Crisis
 *   DC of a Maneuvering Room grade picked for the place.
 * Either way the checks go on a chase checks card (module/actions/chase-checks.js), which the GC settles.
 */

/**
 * The vehicle a gadget's obstacle drops from: the one holding it, or the one its carrier drives or rides in.
 * @param {Actor} carrier
 * @returns {Actor|null}
 */
function vehicleOf(carrier) {
	return carrier?.type === "vehicle" ? carrier : vehicleAboard(carrier)?.vehicle ?? null;
}

/**
 * Deploy the obstacle: spend a use and post the checks it calls for.
 * @param {Item} item The Mechanism.
 * @returns {Promise<unknown>}
 */
export async function deployObstacle(item) {
	const carrier = item.parent;
	const vehicle = vehicleOf(carrier);
	const rating = item.system.powerValue ?? 0;
	const chases = [...chaseSidesOf(vehicle), ...chaseSidesOf(carrier)]
		.filter((entry, index, all) => all.findIndex((other) => other.conflict.id === entry.conflict.id) === index);
	if (chases.length) return inChase(item, chases, rating);
	if (!vehicle) return warn("spycraft.defenseSystem.noVehicle", { item: item.name });
	return outsideChase(item, vehicle, rating);
}

/**
 * In a chase: each pair this vehicle is the Prey of, close enough (p283).
 * @param {Item} item
 * @param {{conflict: object, side: string}[]} chases
 * @param {number} rating
 */
async function inChase(item, chases, rating) {
	const caught = chases.filter(({ conflict, side }) => defenseSystemCatches({ role: roleOf(conflict, side), lead: conflict.lead, rating }));
	if (!caught.length) {
		const prey = chases.some(({ conflict, side }) => roleOf(conflict, side) === "prey");
		return warn(prey ? "spycraft.defenseSystem.tooFar" : "spycraft.defenseSystem.notPrey", { rating });
	}
	if (!(await useCharge(item))) return null;
	for (const { conflict } of caught) {
		await postChaseChecks({
			kind: "crash",
			title: t("spycraft.defenseSystem.title", { name: item.name }),
			reason: t("spycraft.defenseSystem.inChase", { name: conflict.name, rating }),
			dc: crisisDc(conflict, "predator", levelsOf(conflict)),
			mph: speedOf(conflict),
			// Each of the Predator's vehicles behind (M158).
			targets: maneuverTargets(conflict, sideOf(conflict, "predator"))
		});
	}
	return null;
}

/**
 * Outside a chase: the moving vehicles within reach, which the deployer picks as those behind, at a Crisis DC for
 * the place's Maneuvering Room (p283).
 * @param {Item} item
 * @param {Actor} vehicle
 * @param {number} rating
 */
async function outsideChase(item, vehicle, rating) {
	const token = actorToken(vehicle);
	if (!token?.parent) return warn("spycraft.gadgets.noToken", { name: vehicle.name });
	const feet = defenseSystemReach(rating);
	const scene = token.parent;
	const from = tokenCenter(token);
	const moving = scene.tokens.filter((other) => other.actor?.type === "vehicle" && other.actor !== vehicle && other.actor.system.moving
		&& feetBetween(scene, from, tokenCenter(other)) <= feet + 1e-6).map((other) => other.actor);
	if (!moving.length) return warn("spycraft.defenseSystem.noneBehind", { feet });
	const picked = await chooseMany({
		title: t("spycraft.defenseSystem.title", { name: item.name }), icon: "fa-solid fa-road-barrier",
		hint: t("spycraft.defenseSystem.behindHint", { feet }),
		entries: moving.map((other, index) => ({ id: `vehicle${index}`, label: other.name, checked: true })),
		ok: t("spycraft.defenseSystem.deploy")
	});
	if (!picked?.size) return null;
	const room = await chooseOption({
		title: t("spycraft.defenseSystem.title", { name: item.name }), label: t("spycraft.defenseSystem.room"),
		options: ROOM_GRADES.map((grade) => ({ value: grade, label: `${t(`spycraft.conflict.room.${grade}`)} (${t("spycraft.check.dc")} ${ROOM[grade].crisisDc})` }))
	});
	if (!room) return null;
	if (!(await useCharge(item))) return null;
	const targets = moving.filter((_other, index) => picked.has(`vehicle${index}`)).map((other) => {
		const driver = driverOf(other);
		const { skill, check } = maneuverCheck(other.system.vehicleType, other.system.qualityList ?? []);
		return { actor: driver?.uuid ?? "", name: driver?.name ?? other.name, vehicle: other.uuid, mph: other.system.currentMph ?? 0, skill, check };
	});
	await postChaseChecks({
		kind: "crash",
		title: t("spycraft.defenseSystem.title", { name: item.name }),
		reason: t("spycraft.defenseSystem.outside", { name: vehicle.name, feet }),
		dc: ROOM[room].crisisDc,
		mph: 0,
		targets
	});
	return null;
}
