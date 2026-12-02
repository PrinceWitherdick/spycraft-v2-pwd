import { cardState, registerCardControls, rewriteCheckCard } from "../chat/check-card.js";
import { damageCardState, registerDamageControls, reviseDamageCard } from "../chat/damage-card.js";
import { t, warn } from "../i18n.js";
import { retargetRefusal, retargetedState } from "../rules/apply-hits.js";
import { SQUARE_FEET } from "../rules/areas.js";
import { RANGE_STEP, coverDefense, rangePenalty } from "../rules/combat.js";
import { defenseFor, defenseRulesFor } from "./attack/defense.js";
import { sightedRange } from "./attack/options.js";
import { targetSituation } from "./attack/situation.js";
import { raisedCover } from "../rules/cover-feats.js";
import { targetKind } from "./damage.js";
import { actorToken, currentTargets } from "./scene.js";

/**
 * The wrong target (M152): the GC turns an attack card, or a damage card, on the token they target now. On an attack
 * card the target's Defense, cover and range are read again from the map and the DC rewritten; on a damage card the hit
 * is only bound to the new target. Refused once anything has been applied, or the damage rolled.
 *
 * What the attack read of its first target and doesn't read again: feats' and abilities' modifiers asked in the attack
 * dialog (a cover rise asked there counts if it's likely), flanking, an Aim, an Anticipate's threat cut and the
 * critical's price. The GC adjusts the DC by hand for those.
 */

/**
 * The GC's current target, as a token on the canvas.
 * @returns {Token|null}
 */
const gcTarget = () => currentTargets()[0]?.token ?? null;

/**
 * Turn an attack card on the GC's current target.
 * @param {ChatMessage} message
 */
async function retargetAttack(message) {
	const state = cardState(message);
	const token = gcTarget();
	const refusal = retargetRefusal(state, { hasTarget: Boolean(token), sameTarget: token?.actor?.uuid === state?.attack?.target?.uuid });
	if (refusal) return warn(`spycraft.retarget.refused.${refusal}`);
	const attacker = fromUuidSync(state.actor);
	if (!attacker) return warn("spycraft.check.gone");
	const attack = state.attack;
	const weapon = attack.weapon?.id ? attacker.items.get(attack.weapon.id) ?? null : null;
	const reading = attack.retarget ?? {};
	const ranged = reading.ranged ?? !["melee", "unarmed"].includes(attack.kind);
	const rules = defenseRulesFor(token.actor, { weapon: attack.featWeapon, band: attack.band, action: attack.action, trick: attack.trick, attacker });
	const defense = defenseFor(token.actor, attacker, { ignoreDodge: Boolean(reading.ignoreDodge), effects: {}, ranged, rules, weapon });
	const from = actorToken(attacker)?.object ?? null;
	const situation = from ? targetSituation(attacker, { token, actor: token.actor }, from) : null;
	// As the attack read its first target (module/actions/attack/roll.js): the new target's cover with its own feats'
	// rises (p208–209), less the steps the attacker's feats take off (p182, p184).
	const cover = situation
		? coverDefense(raisedCover(situation.coverStep ?? 0, situation.coverRules.rises), { coverStep: reading.coverStep ?? 0 }) : 0;
	const feet = situation?.distance ?? null;
	const range = ranged && Number.isFinite(feet) && attack.rangeIncrement
		? sightedRange(attacker, rangePenalty(feet, attack.rangeIncrement, reading.step ?? RANGE_STEP).penalty) : null;
	const adjacent = Number.isFinite(situation?.edge) ? situation.edge <= SQUARE_FEET : Number.isFinite(feet) && feet <= SQUARE_FEET;
	const next = retargetedState(state, { uuid: token.actor.uuid, name: token.name, defense, cover, range, adjacent });
	if (await rewriteCheckCard(message, next)) {
		ui.notifications.info(t("spycraft.retarget.done", { name: token.name, dc: next.dc }));
	}
}

/**
 * Bind a damage card's hit to the GC's current target. The old target's cover and aimed item go with them.
 * @param {ChatMessage} message
 */
async function retargetDamage(message) {
	const state = damageCardState(message);
	const token = gcTarget();
	if (!token) return warn("spycraft.retarget.refused.noTarget");
	if (state.applied.length) return warn("spycraft.retarget.refused.applied");
	if (token.actor.uuid === state.target) return warn("spycraft.retarget.refused.sameTarget");
	if (!targetKind(token.actor)) return warn("spycraft.damage.cantBeHurt", { name: token.name });
	await reviseDamageCard(message, { target: token.actor.uuid, targetName: token.name, cover: null, aimItem: null });
}

/**
 * The attack card's button: the GC's, while the card could still be turned (retargetRefusal, but for the target).
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function attackControls(message, state) {
	if (!game.user.isGM || !state?.attack) return [];
	if (retargetRefusal(state, { hasTarget: true, sameTarget: false })) return [];
	return [{ action: "retarget", icon: "fa-solid fa-crosshairs", label: t("spycraft.retarget.button"), run: () => retargetAttack(message) }];
}

/**
 * The damage card's button: the GC's, before anything on it is applied. An area card's hit isn't bound to one target.
 * @param {object} state
 * @param {ChatMessage} message
 * @returns {object[]}
 */
function damageControls(state, message) {
	if (!game.user.isGM || state.applied.length || state.heldInstead || state.area?.kind) return [];
	return [{ action: "retarget", icon: "fa-solid fa-crosshairs", label: t("spycraft.retarget.button"), run: () => retargetDamage(message) }];
}

/** Called during init. */
export function registerRetarget() {
	registerCardControls(attackControls);
	registerDamageControls(damageControls);
}
