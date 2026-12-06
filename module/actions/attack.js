import { registerCardAction, registerCardControls } from "../chat/check-card.js";
import { t } from "../i18n.js";
import { COUP_DE_GRACE } from "../rules/combat.js";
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
export { edgeDistance, engagedInMelee, flanking, inReach, neverFlanked, targetSituation, weaponSituation } from "./attack/situation.js";
export { defenseAgainst, defenseFor, defenseRulesFor } from "./attack/defense.js";
export { findLock, guidedBlind, guidedSignature, tooSmallToGuide } from "./attack/guidance.js";
export { attackBonus, attackLabel, standingAttack, combatOf, fireBasics, installedModifiers, isVehicleWeapon, weaponRange, weaponSlots, weaponsOf } from "./attack/weapons.js";
export { attackOptions, attackerStanding, barredUnderwater, pilotMultitask, sightedRange, sureAttackTime, withMultitask } from "./attack/options.js";
export { rollAttack } from "./attack/roll.js";
export { standardDamage } from "./attack/damage.js";

/** @typedef {import("./attack/situation.js").TargetSituation} TargetSituation */
/** @typedef {import("./attack/options.js").AttackerStanding} AttackerStanding */

/**
 * Attacks (p329–363): a dialog for the target and the options Table 5.15
 * gives, the attack check as a check card with the target's Defense for its
 * DC, and damage rolled from the card once it hits.
 */

/** Called during init. */
export function registerAttacks() {
	CONFIG.queries[SUPPRESS_QUERY] = onSuppressQuery;
	registerCardAction("damage", {
		icon: "fa-solid fa-burst",
		label: () => t("spycraft.attack.rollDamage"),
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
