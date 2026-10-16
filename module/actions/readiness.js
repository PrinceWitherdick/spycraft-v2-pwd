import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { IMPROVISED_SEARCH, improvisedChoices } from "../rules/combat.js";
import { canDraw, handlingTime, heldInHand, readyWeapon } from "../rules/readiness.js";
import { SYSTEM_ID, packId } from "../system-id.js";
import { chooseOption } from "./check.js";
import { postResult } from "./check-results.js";
import { actorSize } from "./grapple.js";
import { combatantOf } from "./initiative.js";

/**
 * Weapons in hand (module/rules/readiness.js, p349, p358–359): drawing,
 * holstering and picking up a weapon cost the Draw/Holster/Pick Up action, a
 * half action that's free once a round beside a movement action; dropping one
 * is a free action. Outside a fight they cost nothing. A weapon on the ground
 * isn't carried, so it doesn't weigh on its owner.
 */

/**
 * Whether a weapon is held in the hands: not a vehicle's, an explosive (set, not
 * wielded), or a natural or unarmed attack.
 * @param {Item|null} item
 * @returns {boolean}
 */
export const handHeld = (item) => item?.type === "weapon" && heldInHand(item.system);

/**
 * The weapons an actor has drawn.
 * @param {Actor} actor
 * @returns {Item[]}
 */
export const drawnWeapons = (actor) => actor.items.filter((item) => handHeld(item) && item.system.ready === "drawn");

/**
 * Whether a character has the hands free to take up a weapon (p349): two weapons at most, a 2-handed one taking both
 * only below Medium Size.
 * @param {Actor} actor
 * @param {Item} weapon
 * @returns {boolean}
 */
export function handsFreeFor(actor, weapon) {
	const drawn = drawnWeapons(actor).map((item) => ({ id: item.id, hands: item.system.hands ?? 1 }));
	return canDraw({ hands: weapon.system.hands ?? 1 }, drawn, actorSize(actor));
}

/**
 * Whether a weapon is ready to attack with: drawn, or not held in the hands at all.
 * @param {Item|null} item
 * @returns {boolean}
 */
export const readyToUse = (item) => item?.type !== "weapon" || readyWeapon(item.system);

/**
 * Count a Draw/Holster/Pick Up action against the character's round: free once a round when the character has
 * moved this round (Incidental, p354), otherwise a half action. Nothing outside a fight.
 * @param {Actor} actor
 * @returns {Promise<"free"|"half"|null>}
 */
async function chargeHandling(actor) {
	const combatant = combatantOf(actor);
	if (!combatant?.combat?.started) return null;
	const system = combatant.system;
	const time = handlingTime({ moving: system.movedHalves > 0 || system.moved > 0, incidentalUsed: system.incidental });
	const { takeAction } = await import("./combat-actions.js");
	await takeAction(actor, time);
	if (time === "free" && combatant.isOwner) await combatant.update({ "system.incidental": true });
	return time;
}

/**
 * Say in chat what a character did with a weapon, during a fight.
 * @param {Actor} actor
 * @param {string} key Under spycraft.readiness.
 * @param {Item} weapon
 * @param {"free"|"half"|null} time
 */
async function announce(actor, key, weapon, time) {
	if (!time) return;
	await postNote(actor, t(`spycraft.readiness.${key}`, { name: actor.name, weapon: weapon.name, time: t(`spycraft.readiness.times.${time}`) }));
}

/**
 * Draw a stowed weapon, or pick up a dropped one, as the Draw/Holster/Pick Up action (p358). A character's hands
 * hold two weapons at most; a 2-handed weapon takes both only below Medium Size (p349).
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {object} [options]
 * @param {boolean} [options.quiet=false] Leave the chat note out (the attack that drew it says so).
 * @returns {Promise<boolean>} Whether it's in hand now.
 */
export async function drawWeapon(actor, weapon, { quiet = false } = {}) {
	if (!actor?.isOwner || !handHeld(weapon)) return false;
	if (weapon.system.ready === "drawn") return true;
	if (!handsFreeFor(actor, weapon)) {
		warn("spycraft.readiness.handsFull", { name: actor.name, weapon: weapon.name });
		return false;
	}
	const picking = weapon.system.ready === "dropped";
	// A weapon must be in the character's square to pick it up (p358); the map doesn't know where it fell.
	if (picking) ui.notifications.info(t("spycraft.readiness.pickUpHint", { weapon: weapon.name }));
	await weapon.update({ "system.ready": "drawn", "system.carried": true });
	const time = await chargeHandling(actor);
	if (!quiet) await announce(actor, picking ? "pickedUp" : "drew", weapon, time);
	return true;
}

/**
 * Holster or sling a drawn weapon, as the Draw/Holster/Pick Up action (p358).
 * @param {Actor} actor
 * @param {Item} weapon
 */
async function holsterWeapon(actor, weapon) {
	if (!actor?.isOwner || !handHeld(weapon) || weapon.system.ready !== "drawn") return;
	await weapon.update({ "system.ready": "stowed" });
	await announce(actor, "holstered", weapon, await chargeHandling(actor));
}

/**
 * Drop a ready weapon in the character's square, a free action (p358). It's no longer carried.
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {object} [options]
 * @param {string} [options.reason] What made them drop it, such as a Disarm; nothing is charged then.
 */
export async function dropWeapon(actor, weapon, { reason } = {}) {
	if (!handHeld(weapon) || weapon.system.ready === "dropped") return;
	if (weapon.isOwner) await weapon.update({ "system.ready": "dropped", "system.carried": false });
	if (reason) return;
	await announce(actor, "dropped", weapon, combatantOf(actor)?.combat?.started ? "free" : null);
}

/**
 * The sheet button's step for a weapon: draw a stowed one, holster a drawn one, pick up a dropped one.
 * @param {Actor} actor
 * @param {Item} weapon
 */
export async function cycleReady(actor, weapon) {
	if (weapon?.system.ready === "drawn") return holsterWeapon(actor, weapon);
	return drawWeapon(actor, weapon);
}

/**
 * Find an improvised weapon (Table 5.12, p349): anywhere not barren, 1 action die and a Gear check turn up
 * something within 4 squares, with the statistics of a weapon from the result's line or a lower one, the
 * player's choice. It lies where it was found until picked up, and an error with it destroys it.
 * @param {Actor} actor
 * @returns {Promise<Item|null>}
 */
export async function findImprovised(actor) {
	if (!actor?.isOwner) return null;
	const { spendRollerDice } = await import("./action-dice.js");
	const ok = await foundry.applications.api.DialogV2.confirm({
		window: { title: t("spycraft.improvised.title"), icon: "fa-solid fa-chair" },
		content: `<p>${t("spycraft.improvised.confirm", { dice: IMPROVISED_SEARCH.dice, squares: IMPROVISED_SEARCH.squares })}</p>`,
		rejectClose: false
	});
	if (!ok) return null;
	if ((await spendRollerDice(actor, IMPROVISED_SEARCH.dice)) === false) return null;
	const roll = await new Roll(`1d20 + ${actor.system.gearCheck ?? 0}`).evaluate();
	const choices = improvisedChoices(roll.total);
	await postResult(actor, t("spycraft.improvised.title"), [
		t("spycraft.improvised.result", { name: actor.name, total: roll.total }),
		choices.length ? t("spycraft.improvised.within", { squares: IMPROVISED_SEARCH.squares }) : t("spycraft.improvised.nothing")
	], [roll]);
	if (!choices.length) return null;
	const picked = await chooseOption({
		title: t("spycraft.improvised.choose"), options: choices.map((name) => ({ value: name, label: t("spycraft.improvised.as", { weapon: name }) }))
	});
	if (!picked) return null;
	const pack = game.packs.get(packId("weapons"));
	const entry = pack?.index.find((row) => row.name === picked);
	const source = entry ? (await pack.getDocument(entry._id))?.toObject() : null;
	if (!source) return null;
	const [found] = await actor.createEmbeddedDocuments("Item", [{
		...source, _id: undefined, name: t("spycraft.improvised.named", { weapon: picked }),
		system: { ...source.system, ready: "dropped", carried: false, pick: { source: "", category: "", mode: "" } },
		flags: { [SYSTEM_ID]: { improvised: true } }
	}]);
	return found ?? null;
}

/**
 * Whether a weapon is improvised (Table 5.12): one found with findImprovised.
 * @param {Item|null} weapon
 * @returns {boolean}
 */
export const isImprovised = (weapon) => Boolean(weapon?.flags?.[SYSTEM_ID]?.improvised);

/**
 * Get a weapon ready for an attack: one that isn't drawn is drawn first, which takes its own action (p358).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {Promise<boolean>} Whether the attack may go on.
 */
export async function readyForAttack(actor, weapon) {
	// A worthless weapon can't be used at all (p405).
	if (weapon?.system?.worthless) {
		ui.notifications.warn(t("spycraft.events.worthlessWeapon", { item: weapon.name }));
		return false;
	}
	if (readyToUse(weapon)) return true;
	return drawWeapon(actor, weapon);
}
