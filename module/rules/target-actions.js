/**
 * The special attacks a targeting readout offers against its target (M197; module/actions/target-actions.js): which of
 * Grapple, Disarm, Cover Fire and Coup de Grace (p358–359), each with the weapon its dialog opens on, and why one that's
 * shown can't be made. Pure functions; page numbers are PDF pages (printed page + 2).
 */

import { SQUARE_FEET } from "./areas.js";
import { coverFireInRange, shotsUsed } from "./combat.js";
import { disarmInRange } from "./disarm.js";

/** The special attacks, in the order the readout draws them. */
export const TARGET_ACTIONS = Object.freeze(["grapple", "disarm", "coverFire", "coupDeGrace"]);

/**
 * @typedef {object} ReadyWeapon
 * @property {string} id           "" unarmed.
 * @property {string} kind         attackKindOf: "unarmed", "melee", "hurled", "firearm" or "explosive".
 * @property {boolean} usable      No blocking flag on its readout row: in reach, in range, loaded, allowed.
 * @property {boolean} ready       In hand, or needing no hand.
 * @property {boolean} starred     The primary weapon.
 * @property {boolean} plain       Not a gadget, an explosive or a vehicle weapon, nor one installed in a vehicle.
 * @property {number} loaded       Shots; Infinity when they aren't counted.
 * @property {number|null} maxFeet Its maximum range; null when it has none.
 */

/**
 * Weapons in the order a special attack would pick them: ready, then unarmed, then those still to be drawn, the starred
 * one first among equals and otherwise as listed.
 * @param {ReadyWeapon[]} weapons
 * @returns {ReadyWeapon[]}
 */
export function byReadiness(weapons) {
	const rank = (weapon) => (weapon.ready ? 0 : weapon.id ? 4 : 2) + (weapon.starred ? 0 : 1);
	return [...weapons].sort((a, b) => rank(a) - rank(b));
}

/**
 * The special attacks to show against a target, in TARGET_ACTIONS' order. One out of its reach or range isn't shown;
 * one the target's state rules out is, with the reason.
 * @param {object} facts
 * @param {number|null} facts.feet  How far the target is, as the attack measures it; null unknown.
 * @param {number|null} facts.edge  Edge to edge; null on a gridless scene or in a chase.
 * @param {ReadyWeapon[]} facts.weapons
 * @param {boolean} facts.sizeOk    The target is at most 1 Size bigger (p359).
 * @param {"held"|"unarmed"|"fitted"} facts.holds The target holds a weapon that can be disarmed; has none drawn (p358);
 *   or only what they're fitted with (p448).
 * @param {number} facts.cqb        CQB Range's far edge in feet.
 * @param {boolean} facts.intoMelee The target is engaged in melee, which bars Cover Fire (p358).
 * @param {"open"|"sprawled"|"helpless"|"closed"} facts.coup A Coup de Grace may be made on the target; only by Curb Stomp
 *   on a sprawled one (p187); not yet, though they're helpless (p86); or they aren't helpless (p358).
 * @param {string|null} [facts.coupTrick] The trick that allows it, when it's "sprawled".
 * @returns {{action: string, weapon: string, trick: string|null, reason: "unarmed"|"fitted"|"notHelpless"|"stillGuarded"|null}[]}
 */
export function targetActions({ feet, edge, weapons, sizeOk, holds, cqb, intoMelee, coup, coupTrick = null }) {
	const usable = byReadiness(weapons).filter((weapon) => weapon.plain && weapon.usable);
	// In the next square, edge to edge (p329).
	const near = (edge ?? feet ?? Infinity) <= SQUARE_FEET;
	const shown = [];
	const show = (action, weapon, { trick = null, reason = null } = {}) => shown.push({ action, weapon, trick, reason });

	if (sizeOk && usable.some((weapon) => weapon.kind === "unarmed")) show("grapple", "");

	// In Reach unarmed or with a melee weapon, which its row says, or in CQB Range with a firearm (p358).
	const disarming = usable.find((weapon) => weapon.kind === "unarmed" || weapon.kind === "melee"
		|| (weapon.kind === "firearm" && disarmInRange({ feet, ranged: true, reach: 0, cqb })));
	if (disarming) show("disarm", disarming.id, { reason: holds === "held" ? null : holds });

	// A firearm, at up to half its maximum range (p358).
	const covering = intoMelee ? null : usable.find((weapon) => weapon.kind === "firearm" && weapon.loaded >= shotsUsed({ action: "coverFire" })
		&& coverFireInRange(feet, weapon.maxFeet));
	if (covering) show("coverFire", covering.id);

	if (near) {
		const reason = { closed: "notHelpless", helpless: "stillGuarded" }[coup] ?? null;
		const weapon = coup === "sprawled" ? "" : usable.find(({ kind }) => ["unarmed", "melee", "firearm"].includes(kind))?.id ?? "";
		show("coupDeGrace", weapon, { trick: coup === "sprawled" ? coupTrick : null, reason });
	}
	return shown;
}
