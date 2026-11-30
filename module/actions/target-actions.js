import { t } from "../i18n.js";
import { availableTricks } from "../rules/feat-rules.js";
import { canGrapple } from "../rules/grapple.js";
import { targetActions } from "../rules/target-actions.js";
import { tracksAmmo } from "./ammo.js";
import { isVehicleWeapon, weaponSlots } from "./attack.js";
import { coupDeGraceAllowed, coupOnSprawled } from "./attack/coup.js";
import { cqbRangeOf } from "./campaign.js";
import { actionName, actionRefusal, refusalFacts } from "./combat-actions.js";
import { hasCondition } from "./conditions.js";
import { isCharacter } from "./damage.js";
import { actorRules } from "./feat-rules.js";
import { actorSize } from "./grapple.js";
import { isCornered } from "./map-reading.js";
import { disarmable, readyToUse } from "./readiness.js";

/**
 * The special attacks at the foot of a targeting readout (M197; module/actions/targeting.js): what the actors and the
 * estimate say, read for the rules' choice of buttons (module/rules/target-actions.js), and the gate's and the rules'
 * reasons as words.
 */

/** Why a special attack that's shown can't be made, as localization keys written out, so the templates test finds them. */
const REASONS = Object.freeze({
	unarmed: "spycraft.disarm.unarmed",
	fitted: "spycraft.disarm.fitted",
	notHelpless: "spycraft.targeting.actions.notHelpless",
	stillGuarded: "spycraft.targeting.actions.stillGuarded"
});

/** Weapon categories whose attack has steps of its own before the dialog, and so no special attack here. */
const APART = new Set(["explosive", "gadget"]);

/**
 * What an attacker's buttons against every target share, read once; null for an attacker who gets none: one the user
 * doesn't own, or a vehicle. The maps hold what's worked out for one target and is the same for the rest: the attacker's
 * side of each weapon, and what each action would be refused for.
 * @param {Actor} actor
 * @returns {object|null}
 */
export function attackerFacts(actor) {
	if (!actor.isOwner || !isCharacter(actor)) return null;
	return {
		facts: refusalFacts(actor), cornered: isCornered(actor), rules: actorRules(actor), starred: weaponSlots(actor).primary,
		weapons: new Map(), refusals: new Map()
	};
}

/**
 * A value a map holds, made the first time it's asked for.
 * @template T
 * @param {Map<string, T>} map
 * @param {string} key
 * @param {() => T} make
 * @returns {T}
 */
function kept(map, key, make) {
	if (!map.has(key)) map.set(key, make());
	return map.get(key);
}

/**
 * A weapon's estimate as the rules choose from it.
 * @param {Actor} actor
 * @param {import("../rules/targeting.js").AttackEstimate} estimate
 * @param {{usable: boolean}} row Its readout row.
 * @param {object} shared attackerFacts(actor).
 * @returns {import("../rules/target-actions.js").ReadyWeapon}
 */
function readyWeapon(actor, estimate, row, shared) {
	const own = kept(shared.weapons, estimate.id, () => {
		const item = estimate.id ? actor.items.get(estimate.id) : null;
		return {
			ready: Boolean(item) && readyToUse(item),
			starred: Boolean(item) && item === shared.starred,
			plain: !item || !(APART.has(item.system.category) || isVehicleWeapon(item)),
			loaded: item && tracksAmmo(actor, item) ? item.system.ammoState.loaded : Infinity
		};
	});
	return { id: estimate.id, kind: estimate.kind, maxFeet: estimate.maxFeet, usable: row.usable, ...own };
}

/**
 * Whether a Coup de Grace may be made on a target (p86, p358), and the trick that alone allows it (Curb Stomp, p187).
 * @param {object[]} rules The attacker's.
 * @param {Actor} target
 * @returns {{coup: "open"|"sprawled"|"helpless"|"closed", coupTrick: string|null}}
 */
function coupOn(rules, target) {
	if (coupDeGraceAllowed(target)) return { coup: "open", coupTrick: null };
	const trick = availableTricks(rules, { kind: "unarmed", action: "coupDeGrace" }).find((rule) => rule.coupSprawled && coupOnSprawled(rule, target));
	if (trick) return { coup: "sprawled", coupTrick: trick.key };
	return { coup: hasCondition(target, "helpless") ? "helpless" : "closed", coupTrick: null };
}

/**
 * The special attacks a target's readout shows, each with its button's words.
 * @param {Actor} actor The attacker.
 * @param {object} entry estimateTargets' entry for the target.
 * @param {object[]} rows Its estimates' readout rows, in their order.
 * @param {object|null} shared attackerFacts(actor).
 * @returns {{action: string, label: string, weapon: string, trick: string|null, barred: boolean, reasons: string[], tip: string}[]}
 */
export function readoutActions(actor, entry, rows, shared) {
	const target = entry.token.actor;
	if (!shared || !isCharacter(target)) return [];
	const { situation } = entry;
	const name = entry.token.name;
	const shown = targetActions({
		feet: situation.distance, edge: situation.edge,
		weapons: entry.estimates.map((estimate, index) => readyWeapon(actor, estimate, rows[index], shared)),
		sizeOk: canGrapple(actorSize(actor), actorSize(target)),
		holds: disarmable(target).state,
		cqb: cqbRangeOf(actor),
		intoMelee: situation.intoMelee,
		...coupOn(shared.rules, target)
	});
	return shown.map(({ action, weapon, trick, reason }) => {
		// What the attack would be refused for whoever the target is, then for this one.
		const refusals = [kept(shared.refusals, action, () => actionRefusal(actor, action, { turn: false, cornered: shared.cornered, facts: shared.facts })), entry.block];
		const why = [...refusals.filter(Boolean).map(({ key, data }) => t(key, data)), ...(reason ? [t(REASONS[reason], { name })] : [])];
		const using = actor.items.get(weapon)?.name ?? t("spycraft.attack.unarmed");
		return {
			action, weapon, trick, label: actionName(action), barred: why.length > 0, reasons: why,
			tip: why.length ? why.join(" ") : t("spycraft.targeting.actions.hint", { weapon: using })
		};
	});
}
