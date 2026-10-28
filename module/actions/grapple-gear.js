import { GEAR_TYPES } from "../config.js";
import { t, warn } from "../i18n.js";
import { gearManipulations } from "../rules/grapple.js";
import { registerGearPlay } from "../sheets/gear-play.js";
import { SYSTEM_ID } from "../system-id.js";
import { batteryOf, togglePower, useCharge } from "./battery.js";
import { chooseOption } from "./check.js";
import { postResult } from "./check-results.js";
import { takeAction } from "./combat-actions.js";
import { programsOn } from "./electronics.js";
import { isGrappling } from "./grapple.js";

/**
 * Manipulate Opponent's Gear (p359), a grapple benefit: the winner readies, activates, deactivates or otherwise
 * uses 1 piece of the loser's non-weapon gear that isn't concealed, covered or stashed, with no check and no action.
 * The GC picks the piece and what's done with it (module/rules/grapple.js gearManipulations): a timed item switched
 * on or off, a computer powered up or down, an item with uses used, worn armor unbuckled, or any other use as a line
 * for the GC. Unbuckled armor protects with ½ its DR until its wearer spends a half action outside a grapple
 * adjusting it, from the armor's "In play" section.
 */

/** The flag a miniature's Mechanism carries while it's out (module/actions/gadgets.js). */
const MINIATURE_OUT = "miniatureOut";

/**
 * A piece of gear as gearManipulations reads it.
 * @param {Item} item
 * @returns {import("../rules/grapple.js").ManipulatedGear}
 */
function manipulatedEntry(item) {
	const system = item.system;
	const battery = batteryOf(item)?.kind ?? null;
	// A miniature that isn't out is concealed in its Housing (p281); armor under clothing or an overcoat is covered (p227).
	const miniature = system.miniature ? item.parent?.miniatures?.get(item.id) ?? null : null;
	const concealed = Boolean(system.installedIn) || system.concealment?.state === "hidden"
		|| Boolean(system.miniature && !miniature?.getFlag(SYSTEM_ID, MINIATURE_OUT));
	return {
		type: item.type,
		carried: system.carried !== false,
		concealed,
		battery: battery === "time" ? "time" : battery ? "uses" : null,
		on: Boolean(system.power?.on),
		computer: Boolean(system.computer),
		poweredDown: Boolean(system.poweredDown),
		worn: Boolean(system.worn),
		unbuckled: Boolean(system.unbuckled)
	};
}

/**
 * The loser's gear the winner may take hold of, each with what may be done with it.
 * @param {Actor} actor
 * @returns {{item: Item, actions: string[]}[]}
 */
export function manipulableGear(actor) {
	return (actor?.items ?? []).filter((item) => GEAR_TYPES.includes(item.type) && item.system.condition !== "destroyed")
		.map((item) => ({ item, actions: gearManipulations(manipulatedEntry(item)) }))
		.filter((entry) => entry.actions.length);
}

/**
 * Take hold of a piece of the loser's gear (p359), on the GC's client: the GC picks it and what's done with it, and
 * the system does it. It costs no one an action.
 * @param {{winner: Actor, loser: Actor, winnerName: string, loserName: string}} input
 * @returns {Promise<string[]>} Lines for the grapple card.
 */
export async function manipulateGear({ loser, winnerName, loserName }) {
	const data = { name: winnerName, target: loserName };
	const gear = manipulableGear(loser);
	if (!gear.length) return [t("spycraft.grapple.gear.none", data)];
	const id = gear.length === 1 ? gear[0].item.id : await chooseOption({
		title: t("spycraft.grapple.gear.which", data), hint: t("spycraft.grapple.gear.whichHint"),
		options: gear.map((entry) => ({ value: entry.item.id, label: entry.item.name }))
	});
	const picked = gear.find((entry) => entry.item.id === id);
	if (!picked) return [];
	const { item } = picked;
	const action = await chooseOption({
		title: t("spycraft.grapple.gear.how", { ...data, item: item.name }),
		options: picked.actions.map((value) => ({ value, label: t(`spycraft.grapple.gear.actions.${value}`) }))
	});
	if (!action) return [];
	const done = await applyManipulation(item, action);
	return [t(done ? `spycraft.grapple.gear.done.${action}` : "spycraft.grapple.gear.failed", { ...data, item: item.name })];
}

/**
 * Do what the winner does with a piece of gear.
 * @param {Item} item
 * @param {string} action One of gearManipulations'.
 * @returns {Promise<boolean>} Whether it was done.
 */
async function applyManipulation(item, action) {
	switch (action) {
		case "switchOn":
		case "switchOff": {
			const on = await togglePower(item, { free: true });
			return on === (action === "switchOn");
		}
		case "powerDown": {
			// The computer goes off, and what ran on it stops (p376), as the Power Down core command does.
			const foreign = (item.system.foreign ?? []).map((entry) => ({ ...entry, running: false }));
			const programs = programsOn(item).map((program) => ({ _id: program.id, "system.runsOn": "" }));
			await item.parent.updateEmbeddedDocuments("Item", [...programs, { _id: item.id, "system.poweredDown": true, "system.foreign": foreign }]);
			return true;
		}
		case "powerUp":
			await item.update({ "system.poweredDown": false });
			return true;
		case "use":
			return useCharge(item);
		case "unbuckle":
			await item.update({ "system.unbuckled": true });
			return true;
		default:
			return true;
	}
}

/**
 * Buckle unbuckled armor back up (p359): a half action, outside a grapple.
 * @param {Item} item
 * @returns {Promise<ChatMessage|null>}
 */
export async function buckleArmor(item) {
	const actor = item?.parent;
	if (!actor?.isOwner || !item.system.unbuckled) return null;
	if (isGrappling(actor)) return warn("spycraft.grapple.gear.buckleInGrapple", { name: actor.name });
	await takeAction(actor, "half");
	await item.update({ "system.unbuckled": false });
	return postResult(actor, item.name, [t("spycraft.grapple.gear.buckled", { name: actor.name, item: item.name })]);
}

/**
 * The armor's "In play" line while it's unbuckled, with a Buckle button.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function unbuckledPlay(item, { editable, button }) {
	if (item.type !== "armor" || !item.system.unbuckled) return null;
	return {
		lines: [t("spycraft.grapple.gear.unbuckledLine")],
		buttons: editable ? [button("buckle", "spycraft.grapple.gear.buckle", "fa-solid fa-shirt")] : []
	};
}

/** Called during init, from registerGrapples. */
export function registerGrappleGear() {
	registerGearPlay("unbuckled", { order: 31, context: unbuckledPlay, actions: { buckle: buckleArmor } });
}
