import { SYSTEM_ID } from "../system-id.js";
import { appliedNames } from "../rules/feat-rules.js";
import { sufferedDamage } from "../rules/known-boxes.js";
import { bonusWith } from "../rules/skills.js";
import { bonusInPlace, hurtByIn, hurtEnoughToThreaten, threatenBar, withHurtBy } from "../rules/standing.js";
import { cqbRangeOf } from "./campaign.js";
import { ANY_CHECK, registerCheckSituation } from "./check.js";
import { combatantOf } from "./initiative.js";
import { actorToken, distanceBetween } from "./scene.js";

/**
 * M77: dispositions, threats and favors, the Foundry side (module/rules/standing.js). Who a character's attacks have
 * hurt enough to threaten, kept on the target (p363); the Threaten's bar; and another skill's bonus standing in for a
 * check's own (Hostile Negotiator, p72), a situation on every check. The Marks' starting dispositions are read by module/data-models/npc.js, Favor
 * for a Favor by module/actions/check.js, Silver Tongue's toll by module/actions/conflict/changes.js, Security Detail's
 * dispositions by module/actions/companions.js, and teammates' bonuses by module/actions/check-assist.js.
 */

/** Flag on a character: who has hurt them enough to threaten, and in which combat (module/rules/standing.js HurtBy). */
export const HURT_FLAG = "hurtBy";

/**
 * The combat a character is fighting in, "" outside one.
 * @param {Actor} actor
 * @returns {string}
 */
const combatOf = (actor) => combatantOf(actor)?.combat?.id ?? "";

/**
 * What a character has to lose before a hit lands, for noteHurt.
 * @param {Actor} actor
 * @returns {{vitality: number, wounds: number, damage: number}}
 */
export const hurtPrior = (actor) => ({
	vitality: actor?.system?.vitality?.value ?? 0,
	wounds: actor?.system?.wounds?.value ?? 0,
	damage: actor?.system?.sceneDamage ?? 0
});

/**
 * After an attack's hit lands, note the attacker on the target if it cost them 5 or more vitality or 1 or more wound,
 * or a standard character 5 or more damage: they may be threatened by that attacker for the rest of the combat (p363).
 * @param {Actor} target
 * @param {string} attacker The attacker's actor UUID.
 * @param {{vitality: number, wounds: number, damage: number}} prior hurtPrior before the hit.
 */
export async function noteHurt(target, attacker, prior) {
	if (!attacker || !target?.isOwner || target.uuid === attacker) return;
	const now = hurtPrior(target);
	const lost = {
		kind: target.system?.damageKind ?? null,
		vitality: prior.vitality - now.vitality,
		wounds: prior.wounds - now.wounds,
		damage: now.damage - prior.damage
	};
	if (!hurtEnoughToThreaten(lost)) return;
	const record = target.getFlag(SYSTEM_ID, HURT_FLAG);
	const combat = combatOf(target);
	if (hurtByIn(record, attacker, combat)) return;
	await target.setFlag(SYSTEM_ID, HURT_FLAG, withHurtBy(record, attacker, combat));
}

/** Flag on a character: who has damaged them with a melee weapon, and in which combat (Unbeatable Stance, p182; M151). */
export const MELEE_HURT_FLAG = "meleeHurtBy";

/**
 * After a melee weapon's hit lands, note the attacker on the target if it cost them anything, in the fight going on:
 * the attacker's Unbeatable Stance counts it for the rest of the combat (p182; M151). Outside a fight nothing is noted,
 * and the stance's box is asked.
 * @param {Actor} target
 * @param {string} attacker The attacker's actor UUID.
 * @param {{vitality: number, wounds: number, damage: number}} prior hurtPrior before the hit.
 */
export async function noteMeleeHurt(target, attacker, prior) {
	const combat = combatOf(target);
	if (!attacker || !combat || !target?.isOwner || target.uuid === attacker) return;
	if (!sufferedDamage(prior, hurtPrior(target))) return;
	const record = target.getFlag(SYSTEM_ID, MELEE_HURT_FLAG);
	if (hurtByIn(record, attacker, combat)) return;
	await target.setFlag(SYSTEM_ID, MELEE_HURT_FLAG, withHurtBy(record, attacker, combat));
}

/**
 * Whether an attacker's melee weapons have damaged a character in the fight going on (Unbeatable Stance, p182; M151):
 * unknown, so asked, outside a started fight.
 * @param {Actor} actor The attacker.
 * @param {Actor} target
 * @returns {boolean|undefined}
 */
export function meleeHurtBy(actor, target) {
	const combat = combatantOf(target)?.combat;
	if (!combat?.started) return undefined;
	return hurtByIn(target?.getFlag?.(SYSTEM_ID, MELEE_HURT_FLAG), actor.uuid, combat.id);
}

/**
 * Whether an attacker's attacks have hurt a character enough to threaten them, in the fight going on.
 * @param {Actor} actor The would-be threatener.
 * @param {Actor} target
 * @returns {boolean}
 */
export function hurtBy(actor, target) {
	return hurtByIn(target?.getFlag?.(SYSTEM_ID, HURT_FLAG), actor.uuid, combatOf(target));
}

/**
 * threatenRefusal's key for a target the character's attacks haven't hurt, which a trick or a free Threaten chosen
 * later may still reach (One Warning, Stare Down; module/actions/maneuvers.js).
 */
export const THREATEN_UNHURT = "spycraft.dealings.threaten.unhurt";

/**
 * Why a character can't Threaten a target, as a localization key, or null (p363): out of CQB Range, or not yet hurt
 * by the character's attacks, unless Glint of Madness or CQB Mastery lets them threaten anyone (p182, p205).
 * @param {Actor} actor
 * @param {{actor: Actor, token: Token}} target
 * @returns {string|null}
 */
export function threatenRefusal(actor, target) {
	const own = actorToken(actor);
	const feet = distanceBetween(own?.object ?? own, target.token?.object ?? target.token);
	const bar = threatenBar({
		hurt: hurtBy(actor, target.actor),
		unhurtAllowed: Boolean(actor.system?.featEffects?.threatenUnhurt),
		feet,
		cqb: cqbRangeOf(actor)
	});
	return bar ? `spycraft.dealings.threaten.${bar}` : null;
}

/**
 * The modifiers that put another skill's bonus in place of a check's own, for the `skillBonusFrom` effects ticked
 * (Hostile Negotiator's Intimidate, p72): the best bonus of the other skill against the check's own with its
 * attribute.
 * @param {Actor} actor
 * @param {string} skill
 * @param {string} attribute
 * @param {string[]|string|undefined} from The skills that stand in.
 * @param {string} [name] The rule's name, for the card.
 * @returns {{label: string, name: string, value: number}[]}
 */
export function bonusFromModifiers(actor, skill, attribute, from, name = "") {
	const others = [from ?? []].flat().filter((key) => key && key !== skill && actor.system.skills?.[key]);
	if (!others.length) return [];
	const own = bonusWith(actor.system.skills[skill]?.bonuses, attribute);
	const other = Math.max(...others.map((key) => bonusWith(actor.system.skills[key].bonuses) ?? -Infinity));
	if (own === null || !Number.isFinite(other)) return [];
	const value = bonusInPlace(own, other);
	return value ? [{ label: "feat", name, value }] : [];
}

/** Called during init. */
export function registerStanding() {
	// Another skill's bonus in place of any check's own, typed or not, when its rule is ticked (Hostile Negotiator, p72).
	registerCheckSituation(ANY_CHECK, (actor, { skill, attribute, featRules }) => {
		const modifiers = featRules ? bonusFromModifiers(actor, skill, attribute, featRules.effects.skillBonusFrom, appliedNames(featRules.applied, "skillBonusFrom")) : [];
		return modifiers.length ? { modifiers } : null;
	}, { everyRoll: true, quick: true, untyped: true, preview: true });
}
