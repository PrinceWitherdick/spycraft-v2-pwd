import { cardState, commitCheckChange, registerCardAction, registerCardControls } from "../chat/check-card.js";
import { damageCardState, damageCardsOf } from "../chat/damage-card.js";
import { t } from "../i18n.js";
import { cardOutcome, forgoesCritical } from "../rules/check-card.js";
import { COUP_DE_GRACE } from "../rules/combat.js";
import { rollerDice } from "./action-dice.js";
import { addStatus } from "./conditions.js";
import { registerSaveConsequence } from "./damage.js";
import { registerGrapples } from "./grapple.js";
import { registerHangTime } from "./hang-time.js";
import { registerContests } from "./contest.js";
import { registerStandOffs } from "./stand-off.js";
import { registerSuppression } from "./suppression.js";
import { registerWeaponHandling } from "./weapon-handling.js";
import { registerCriticalMisses } from "./critical-miss.js";
import { registerDisarm } from "./disarm.js";
import { registerExplosives } from "./explosives.js";
import { adjustFire } from "./attack/guidance.js";
import { rollAttack } from "./attack/roll.js";
import { SUPPRESS_QUERY, onSuppressQuery } from "./attack/lay-down-fire.js";
import { rollDamage } from "./attack/damage-roll.js";
import { triumphWitnesses } from "./attack/triumph.js";
import { SYSTEM_ID } from "../system-id.js";
export { edgeDistance, inReach, targetSituation, weaponSituation } from "./attack/situation.js";
export { defenseAgainst, defenseFor, defenseRulesFor } from "./attack/defense.js";
export { findLock, guidedBlind, guidedSignature, tooSmallToGuide } from "./attack/guidance.js";
export { attackLabel, fireBasics, installedModifiers, isVehicleWeapon, weaponRange, weaponSlots, weaponsOf } from "./attack/weapons.js";
export { attackOptions, attackerStanding, barredUnderwater, pilotMultitask, sightedRange, sureAttackTime, targetAttackModifiers, withMultitask } from "./attack/options.js";
export { rollAttack } from "./attack/roll.js";
export { standardDamage } from "./attack/damage.js";

/** @typedef {import("./attack/situation.js").TargetSituation} TargetSituation */
/** @typedef {import("./attack/options.js").AttackerStanding} AttackerStanding */

/**
 * Attacks (p329–363): a dialog for the target and the options Table 5.15
 * gives, the attack check as a check card with the target's Defense for its
 * DC, and damage rolled from the card once it hits.
 */

/**
 * Whether rolling a card's damage now gives up a critical its roller has the dice to pay for (M217).
 * @param {object} state
 * @param {Actor} actor
 * @returns {boolean}
 */
const givesUpCritical = (state, actor) => forgoesCritical(state, cardOutcome(state)) && rollerDice(actor).value >= (state.threatCost ?? 1);

/** The attacks with a deleted damage card that was used, on this client, by message id; their cards keep it too. */
const USED = new Set();

/**
 * The GC deleted the last damage card of an attack before any of it was applied: its attack card may roll the damage
 * again (M217). A player's own deletion doesn't, or they could roll until they liked it.
 * @param {ChatMessage} message
 * @param {object} options
 * @param {string} userId
 */
async function onDamageDeleted(message, options, userId) {
	if (options?.deleteAll) return;
	const hit = damageCardState(message);
	if (!hit?.source) return;
	// A hit that landed, a blast placed or a hold taken instead was the roll's use: the card can go, but the roll stands,
	// even if another of its cards goes unapplied later.
	if (hit.applied.length || hit.heldInstead || message.getFlag(SYSTEM_ID, "areaPlaced") || message.getFlag(SYSTEM_ID, "splashed")) {
		USED.add(hit.source);
		const used = game.messages.get(hit.source);
		if (game.user.isActiveGM && cardState(used)?.attack) await commitCheckChange(used, { type: "damageUsed" });
		return;
	}
	if (userId !== game.user.id || !game.user.isGM || USED.has(hit.source)) return;
	// Cards deleted together go one after another: wait for the rest before looking for the attack's.
	await Promise.resolve();
	const attack = game.messages.get(hit.source);
	const rolled = cardState(attack)?.attack?.damageMessage;
	if (rolled && !damageCardsOf(attack.id).length) await commitCheckChange(attack, { type: "damageGone", message: rolled });
}

/** Called during init. */
export function registerAttacks() {
	Hooks.on("deleteChatMessage", (message, options, userId) => onDamageDeleted(message, options, userId).catch((error) => console.error(error)));
	CONFIG.queries[SUPPRESS_QUERY] = onSuppressQuery;
	registerCardAction("damage", {
		icon: "fa-solid fa-burst",
		// Rolled before a threat's activated, it settles the hit without a critical, so the button says so (M217).
		label: (state, actor) => t(givesUpCritical(state, actor) ? "spycraft.attack.rollDamagePlain" : "spycraft.attack.rollDamage"),
		data: (state, actor) => (givesUpCritical(state, actor) ? { tooltip: t("spycraft.attack.rollDamagePlainHint") } : {}),
		run: rollDamage
	});
	// A forward observer adjusts an indirect attack's fire (p302).
	registerCardControls((message, state) => (state?.attack?.indirect && message.isContentVisible
		? [{ action: "adjustFire", icon: "fa-solid fa-crosshairs", label: t("spycraft.attack.adjustFire"), run: () => adjustFire(message) }] : []));
	registerCardAction("triumphWitnesses", {
		icon: "fa-solid fa-trophy",
		label: () => t("spycraft.attack.triumphWitnesses"),
		run: triumphWitnesses
	});
	// A failed save after a Coup de Grace's critical: the target drops to −10 wounds, dead (p358).
	registerSaveConsequence("coupDeGrace", async (actor, _consequence, { lines }) => {
		if (actor.system.wounds) await actor.update(actor.system.healthUpdate("wounds", COUP_DE_GRACE.wounds));
		await addStatus(actor, "dead");
		lines.push(t("spycraft.damage.nowCondition", { condition: t("spycraft.conditions.dead") }));
	});
	// Grapples, stand offs, suppressed squares and hang time (p302, p359–363).
	registerContests();
	registerGrapples();
	registerStandOffs();
	registerSuppression({ finalAttack: rollAttack });
	registerHangTime();
	// Disarms, and charges set, detonated and disarmed (p314, p358).
	registerDisarm(rollAttack);
	registerExplosives();
	// Nets, bolas, non-lethal rounds, thrown grenades and caltrops (p306–307, p323).
	registerWeaponHandling();
	// Table 5.4's critical misses applied, and jammed weapons cleared (p332).
	registerCriticalMisses();
}
