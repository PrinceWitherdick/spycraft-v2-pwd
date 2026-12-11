import { postNote } from "../../chat/cards.js";
import { cardState } from "../../chat/check-card.js";
import { t, warn } from "../../i18n.js";
import { askActiveGm } from "../../queries.js";
import { fireShots } from "../../rules/ammo.js";
import { ACTIONS, coverFireDc, coverFireInRange, shotsUsed } from "../../rules/combat.js";
import { SYSTEM_ID } from "../../system-id.js";
import { animateAttack, animateZone } from "../animations.js";
import { AMMO_FLAG, firedRecord } from "../ammo.js";
import { addStatus } from "../conditions.js";
import { ZONE_FLAG, feetTo, newZone, pickSquare, squareOccupied } from "../suppression.js";
import { recordAttack } from "../combat-actions.js";
import { rollSave } from "../save.js";
import { attackBonus, weaponRange } from "./weapons.js";
import { afterQuirkAttack, suppressorFitted } from "../weapon-quirks.js";

/** Cover Fire and Suppressive Fire (p358, p363), and suppressing a final attack's target. */

/** GM query that suppresses a final attack's target the attacker doesn't own. */
export const SUPPRESS_QUERY = `${SYSTEM_ID}.suppress`;

/** Message flag marking a final attack's card whose target has been suppressed. */
const SUPPRESSED_FLAG = "suppressed";

/**
 * Give a target the suppressed status for a round, asking the GM when this
 * user doesn't own it.
 * @param {Actor} target
 * @param {ChatMessage} message The final attack's card.
 */
export async function suppress(target, message) {
	if (target.isOwner) {
		// Until the attacker's count comes round again (p348, p363).
		await addStatus(target, "suppressed", { rounds: 1, prompter: cardState(message)?.actor ?? null });
		await message.setFlag(SYSTEM_ID, SUPPRESSED_FLAG, true);
		return;
	}
	await askActiveGm(SUPPRESS_QUERY, { messageId: message.id });
}

/**
 * The GM's side of `suppress`: the card must be a final attack from
 * suppressive fire by one of the asking user's characters, and each card
 * suppresses once.
 * @param {{messageId: string}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
export async function onSuppressQuery({ messageId }, { user }) {
	const message = game.messages.get(messageId);
	const state = cardState(message);
	const attack = state?.attack;
	const attacker = state && fromUuidSync(state.actor);
	if (attack?.finalFrom !== "suppressiveFire" || !attack.target || !attacker?.testUserPermission(user, "OWNER")) return false;
	if (message.getFlag(SYSTEM_ID, SUPPRESSED_FLAG)) return false;
	const target = fromUuidSync(attack.target.uuid);
	if (!target) return false;
	// Marked first, so a second query arriving meanwhile finds it done.
	await message.setFlag(SYSTEM_ID, SUPPRESSED_FLAG, true);
	await addStatus(target, "suppressed", { rounds: 1, prompter: attacker });
	return true;
}

/**
 * Cover Fire or Suppressive Fire (p358, p363): 5 shots with no attack check.
 * Cover Fire makes its target save against Will or be suppressed, and a
 * failure by 5 or more opens a final attack; Suppressive Fire lets the
 * shooter make a final attack at −4 on anyone moving through the square,
 * which the shooter picks on the canvas (module/actions/suppression.js).
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {"coverFire"|"suppressiveFire"} action
 * @param {object} input
 * @param {string} [input.load] The loaded round's load ("", "hot" or "subsonic"), for a Hecate II's suppressor (M81).
 * @param {string} [input.ammoKind] The loaded round's kind (AMMO_KINDS), which may change the rounds' look (M159).
 * @returns {Promise<ChatMessage|null>}
 */
export async function layDownFire(actor, weapon, action, { target, feet, category, strMod, effects, ammo, from, load = "", ammoKind = "standard" }) {
	const shots = shotsUsed({ action });
	const fired = ammo ? fireShots(ammo.loaded, shots) : null;
	if (fired && !fired.enough) return warn("spycraft.ammo.notEnough", { weapon: weapon.name, loaded: ammo.loaded, needed: shots });
	let zone = null;
	if (action === "suppressiveFire" && from) {
		// An empty square within the weapon's maximum range (p363).
		const square = await pickSquare(t("spycraft.attack.pickSquare"));
		if (!square) return null;
		if (squareOccupied(square)) return warn("spycraft.attack.squareOccupied");
		const { increment, limit } = weaponRange(weapon.system, category, { thrown: 0, strMod, effects });
		if (increment && feetTo(from, square) > increment * limit) return warn("spycraft.attack.outOfRange");
		zone = newZone({ actor, weapon, token: from, square });
	}
	if (action === "coverFire") {
		if (!target) return warn("spycraft.attack.coverFireNoTarget");
		// Only within half the weapon's maximum range (p358), as the round and the campaign stretch or shorten it.
		const { increment, limit } = weaponRange(weapon.system, category, { thrown: 0, strMod, effects });
		const reach = increment ? increment * limit : null;
		if (coverFireInRange(feet, reach) === false) return warn("spycraft.attack.coverFireRange", { feet: Math.floor(reach / 2) });
	}
	if (fired) await weapon.update({ "system.shots": fired.loaded });
	const note = await postNote(actor, t(`spycraft.attack.${action}Note`, { name: actor.name, weapon: weapon.name, target: target?.token.name ?? "" }), {
		flags: ammo || zone ? {
			...(ammo ? { [AMMO_FLAG]: firedRecord(actor, weapon, shots) } : {}),
			...(zone ? { [ZONE_FLAG]: zone } : {})
		} : undefined
	});
	// There's no damage roll to wait for either way. Suppressive fire goes into a square, which A-A can't aim at, so the
	// system draws its rounds itself (module/actions/effects.js, M157).
	if (action === "coverFire") animateAttack(actor, weapon, [target.token], {
		damage: false, rounds: shots, ammo: ammoKind, suppressed: suppressorFitted(actor, weapon)
	});
	else if (zone) animateZone(actor, weapon, zone.square, shots);
	await recordAttack(actor, ACTIONS[action].time, { action });
	// Its shots count for manual action and a Hecate II's suppressor, as any attack's do; never as Single-Shot (p304, p311; M81).
	await afterQuirkAttack(actor, weapon, { mode: "", action, load });
	if (action !== "coverFire") return note;
	return rollSave(target.actor, "will", {
		dc: coverFireDc(attackBonus(actor, weapon)),
		reason: t("spycraft.attack.coverFireReason", { name: actor.name, weapon: weapon.name }),
		consequence: { type: "coverFire", attacker: actor.uuid, name: actor.name }
	});
}
