import { coupAllowed } from "../../rules/guarding.js";
import { hasCondition } from "../conditions.js";
import { actorRules } from "../feat-rules.js";
import { pinning } from "../grapple.js";

/** Who a Coup de Grace may be made on (p358), shared by the attack and the targeting readout's button (M197). */

/**
 * Whether a Coup de Grace may be made on a target: only a helpless one (p358), and with Uncanny Dodge V only one also
 * held, paralyzed or unconscious (p86).
 * @param {Actor} target
 * @returns {boolean}
 */
export function coupDeGraceAllowed(target) {
	if (!hasCondition(target, "helpless")) return false;
	return !target.system.featEffects?.neverFlatFooted || ["held", "paralyzed", "unconscious"].some((id) => hasCondition(target, id));
}

/**
 * Whether a trick lets a Coup de Grace be made on a target who's only sprawled (Curb Stomp, p187), unless the target's
 * Armor Mastery bars any Coup de Grace short of helpless (p174; module/rules/guarding.js coupAllowed, M80).
 * @param {object|null} trick A feat's trick rule.
 * @param {Actor} target
 * @returns {boolean}
 */
export const coupOnSprawled = (trick, target) => coupAllowed({
	helpless: false, trick: Boolean(trick?.coupSprawled) && hasCondition(target, "sprawled"), guarded: Boolean(target?.system?.featEffects?.coupNeedsHelpless)
});

/**
 * Whether a grapple trick opened this Coup de Grace on an opponent the attacker pins (Death Grip, Back Breaker,
 * p190–191; M110; module/actions/grapple.js), unless the target's Armor Mastery bars any Coup de Grace short of helpless
 * (p174). Only the trick's own dialog allows it.
 * @param {Actor} actor
 * @param {object|null} preset The dialog's preset, whose `coupPinned` names the trick rule's ref.
 * @param {Actor|null} target
 * @returns {boolean}
 */
export const coupOnPinned = (actor, preset, target) => coupAllowed({
	helpless: false,
	trick: Boolean(preset?.coupPinned) && actorRules(actor).some((rule) => rule.ref === preset.coupPinned && rule.coupPinned) && pinning(actor, target),
	guarded: Boolean(target?.system?.featEffects?.coupNeedsHelpless)
});
