import { postNote } from "../../chat/cards.js";
import { cardState } from "../../chat/check-card.js";
import { t, warn } from "../../i18n.js";
import { cardOutcome } from "../../rules/check-card.js";
import {
	// Self-guided weapons and adjusted fire (p302).
	ADJUST_FIRE_DC,
	SELF_GUIDANCE,
	SELF_GUIDED_MIN_SIZE
} from "../../rules/combat.js";
import { sizeSteps } from "../../rules/grapple.js";
import { SYSTEM_ID } from "../../system-id.js";
import { rollQuickCheck } from "../check.js";
import { actorSize } from "../grapple.js";
import { signatureOf } from "../vehicle-qualities.js";
import { guidanceFinds, movementOf } from "../../rules/vehicles.js";

/** Self-guided weapons and adjusted indirect fire (p293, p302). */

/**
 * Whether a self-guided weapon can't find a vehicle by the signature it tracks (p293).
 * @param {string|null} guidance selfGuidance's.
 * @param {Actor|null|undefined} target
 * @returns {boolean}
 */
export const guidedBlind = (guidance, target) => Boolean(guidance) && target?.type === "vehicle" && !guidanceFinds(guidance, movementOf(target.system.vehicleType));

/**
 * The signature Defense a self-guided weapon meets on a vehicle (Table 4.75, Table 4.78, p293–302), or null when
 * the weapon or the target doesn't use one.
 * @param {string|null} guidance selfGuidance's.
 * @param {Actor|null|undefined} target
 * @param {string|null} [room] The Maneuvering Room, in a chase.
 * @returns {number|null}
 */
export function guidedSignature(guidance, target, room = null) {
	const kind = SELF_GUIDANCE[guidance]?.signature;
	return kind && target?.type === "vehicle" ? signatureOf(target, kind, { room }) : null;
}

/**
 * The lock-on check a self-guided shot may use (p302): the latest successful one by this attacker, with this weapon,
 * on this target, that no shot has used yet.
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {Actor} target
 * @returns {string|null} The lock-on card's id.
 */
export function findLock(actor, weapon, target) {
	const recent = game.messages.contents.slice(-100).reverse();
	// Shots come after the lock they use, so walking back from the newest meets them first.
	const used = new Set();
	for (const message of recent) {
		const state = cardState(message);
		if (state?.actor !== actor.uuid || !state.attack) continue;
		if (state.attack.lockFrom) used.add(state.attack.lockFrom);
		const lock = state.attack.lockOn;
		if (lock?.weapon === weapon.id && lock.target === target.uuid && !used.has(message.id) && cardOutcome(state).success === true) {
			return message.id;
		}
	}
	return null;
}

/**
 * The adjustments a forward observer has made to this attacker's indirect fire on a target (p302).
 * @param {Actor} actor
 * @param {Actor|null|undefined} target
 * @returns {number}
 */
export function adjustmentsOn(actor, target) {
	const adjusted = actor.getFlag(SYSTEM_ID, "adjustFire");
	return target && adjusted?.target === target.uuid ? adjusted.count ?? 0 : 0;
}

/**
 * A forward observer adjusts the fire an indirect attack card shows (p302): the selected character's Tactics (Int)
 * check against DC 15, and on a success the attacker's next indirect attack on the same target gains another +1
 * morale (up to their Wis modifier).
 * @param {ChatMessage} message
 */
export async function adjustFire(message) {
	const state = cardState(message);
	const attacker = fromUuidSync(state?.actor ?? "");
	const target = state?.attack?.target?.uuid ?? "";
	const observer = canvas.tokens?.controlled.find((token) => token.actor && token.actor !== attacker)?.actor ?? null;
	if (!attacker || !target) return warn("spycraft.damage.noTargets");
	if (!observer) return warn("spycraft.attack.adjustNoObserver");
	const card = await rollQuickCheck(observer, { skill: "tactics", attribute: "int", dc: ADJUST_FIRE_DC, reason: t("spycraft.attack.adjustFire") });
	if (!card || cardOutcome(cardState(card)).success !== true) return;
	const adjusted = attacker.getFlag(SYSTEM_ID, "adjustFire");
	const next = adjusted?.target === target ? (adjusted.count ?? 0) + 1 : 1;
	if (attacker.isOwner) await attacker.setFlag(SYSTEM_ID, "adjustFire", { target, count: next });
	await postNote(attacker, t("spycraft.attack.adjusted", { name: observer.name, count: next }));
}

/**
 * Whether a self-guided weapon can't take on a target: anything smaller than Large (p302).
 * @param {string|null} guidance selfGuidance().
 * @param {Actor|null|undefined} target
 * @returns {boolean}
 */
export const tooSmallToGuide = (guidance, target) => Boolean(guidance && target) && sizeSteps(SELF_GUIDED_MIN_SIZE, actorSize(target)) < 0;
