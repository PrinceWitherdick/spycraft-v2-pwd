import { t } from "../../i18n.js";
import { MULTITASKING_THREAT_COST } from "../../rules/action-dice.js";
import { certainTime } from "../../rules/action-time.js";
import { matchGradeBonus } from "../../rules/ammo.js";
import { MULTITASKING_ERROR, multitaskingPenalty } from "../../rules/checks.js";
import { matchWhen } from "../../rules/feat-conditions.js";
import { chaseMultitask, weaponAttackTime } from "../../rules/weapon-handling.js";
import {
	ACTIONS,
	guidanceModifier,
	recoilPenalty,
	// Self-guided weapons and adjusted fire (p302).
	LOCK_ON_PENALTY,
	// Shared with the targeting readout's estimate (module/actions/attack-estimate.js).
	attackConditionPenalty,
	submersiblePenalty,
	targetAttackBonus
} from "../../rules/combat.js";
import { hasQuality } from "../../rules/gear-codes.js";
import { visionRangePenalty } from "../../rules/npc-qualities.js";
import { activeCampaign } from "../campaign.js";
import { natureModifier } from "../campaign-play.js";
import { underwaterOf } from "../check.js";
import { UNDERWATER, steadyModifiers } from "../../rules/conditions.js";
import { effectsToward, hasCondition } from "../conditions.js";
import { chasePilotOf } from "../conflict.js";
import { usesLeftFor } from "../feat-rules.js";
import { teamMarkModifiers } from "../hit-triggers.js";
import { nextAttackModifiers } from "../maneuvers.js";
import { attackQualityEffects } from "../npc-situation.js";
import { combatOf, forteFor } from "./weapons.js";
import { windAttack } from "../../rules/events.js";
import { actorWind } from "../weather.js";

/** What an attack adds up from the weapon, the map and the attacker's choices, shared with the targeting readout. */

/**
 * A range penalty as the attacker's eyes leave it: improved vision takes 2
 * off unless blinded (p450).
 * @param {Actor} actor
 * @param {number} penalty
 * @returns {number}
 */
export const sightedRange = (actor, penalty) => visionRangePenalty(penalty, {
	improvedVision: Boolean(actor.system.traits?.includes("improvedVision")), blinded: hasCondition(actor, "blinded")
});

/**
 * Whether an attack of this kind can't be made underwater without special gear: only unarmed, melee and explosive
 * attacks can (p351). A submersible weapon is that gear (SUB; F-063).
 * @param {boolean|number} underwater
 * @param {string} kind attackKind().
 * @param {{code: string}[]} [qualities=[]] The weapon's qualities as loaded (loadedQualities), where SUB is read.
 * @returns {boolean}
 */
export const barredUnderwater = (underwater, kind, qualities = []) => Boolean(underwater) && !hasQuality(qualities, "SUB") && !UNDERWATER.kinds.includes(kind);

/**
 * @typedef {object} AttackerStanding
 * @property {object} combat         combatOf(actor): Base Attack and Size.
 * @property {boolean} underwater
 * @property {number} campaignAttack The campaign's attack modifier (p410).
 * @property {{bonus: number, errorIncrease: number}} npc The NPC qualities' effects on an attack (attackQualityEffects).
 */

/**
 * What the attacker brings to every attack, whatever the weapon or target.
 * @param {Actor} actor
 * @returns {AttackerStanding}
 */
export const attackerStanding = (actor) => ({
	combat: combatOf(actor),
	underwater: underwaterOf(actor),
	campaignAttack: activeCampaign().attack,
	npc: attackQualityEffects(actor)
});

/**
 * The assembleAttack options (module/rules/combat.js) that come from the weapon, the map and the attacker's
 * choices. rollAttack adds those only its dialog asks for; the targeting readout (module/actions/attack-estimate.js)
 * takes these alone, so the two add up an attack the same way.
 * @param {Actor} actor
 * @param {object} attack
 * @param {object|undefined} attack.system   The weapon's system data; undefined unarmed.
 * @param {string} attack.category
 * @param {string} attack.kind               attackKind().
 * @param {string} attack.attribute          The attribute the attack uses.
 * @param {boolean} attack.ranged            Ranged, a thrown melee weapon included.
 * @param {boolean} attack.adjacent          Within Melee Range (inReach).
 * @param {Actor|null|undefined} attack.target
 * @param {number} attack.distancePenalty    rangePenalty()'s, before the attacker's eyes take it in.
 * @param {object|null} attack.guide         SELF_GUIDANCE's entry, for a self-guided weapon.
 * @param {boolean} attack.unlocked          A self-guided shot with no lock, which takes −20 (p302).
 * @param {object|null} attack.guided        A terminal-guided attack's Aims (guidanceModifier), or null.
 * @param {number} attack.delay              Rounds of hang time.
 * @param {object} attack.choices
 * @param {string} [attack.choices.action="standardAttack"]
 * @param {boolean} attack.choices.aim
 * @param {boolean} attack.choices.brace
 * @param {boolean} [attack.choices.braceArc=true] The target stands in the braced cone (p356; braceCovers), so the brace's +1
 *   counts; its help with recoil counts whatever the target.
 * @param {boolean} attack.choices.intoMelee
 * @param {boolean} attack.choices.outOfMelee
 * @param {boolean} attack.choices.flanking
 * @param {string} [attack.choices.mode="S"]  The fire mode, for recoil.
 * @param {boolean} [attack.choices.twoHands=false]
 * @param {boolean} [attack.choices.calculated=false] A calculated shot, for match grade rounds (p323).
 * @param {{modifiers: object[], effects: object}} attack.rules The attacker's attack rollRules().
 * @param {object|null} [attack.chaseEdge] The target situation's chase.edge.
 * @param {{code: string}[]} [attack.qualities] The weapon's qualities as loaded (loadedQualities); its own by default.
 * @param {AttackerStanding} [standing]
 * @returns {object}
 */
export function attackOptions(actor, {
	system, category, kind, attribute, ranged, adjacent, nextTo = adjacent, target, distancePenalty, guide, unlocked, guided, delay, choices, rules, chaseEdge = null,
	qualities = system?.qualityList ?? []
}, standing = attackerStanding(actor)) {
	const { action = "standardAttack", aim, brace, braceArc = true, intoMelee, outOfMelee, flanking: flanks, mode = "S", twoHands = false, calculated = false } = choices;
	const effects = rules.effects;
	// Tunnel Vision's attacks ignore fatigue's and attribute damage's toll on Strength too, for recoil (p82).
	const strength = (effects.steadyAttack ? actor.system.attributes.str.steady : null) ?? actor.system.attributes.str.value;
	const strafe = action === "strafe";
	return {
		npc: actor.type !== "agent",
		// Improved vision takes 2 off the range penalty unless blinded (p450). A Strafe's targets each carry their own.
		range: strafe || guide?.noRange ? 0 : sightedRange(actor, distancePenalty),
		// An extended collapsible stock takes some off (p303).
		recoil: kind === "firearm" ? recoilPenalty({ recoil: Math.max(0, (system?.owned?.recoil ?? system?.recoilValue ?? 0) - (effects.recoilCut ?? 0)), strength, mode, braced: brace, twoHands, strafe }) : 0,
		intoMelee,
		outOfMelee,
		// Next to the attacker, not merely within the weapon's Reach (p304; F-062).
		reachAdjacent: nextTo,
		strength,
		aim,
		// A Brace's +1 counts only against a target in its 90° cone (p356).
		brace: brace && braceArc,
		flanking: flanks,
		// What the target's conditions give attackers (p342–344): helpless gives any attack from Melee Range +4; pinned,
		// prone and crouched count only adjacent attackers.
		// A fixated target is blinded and deafened to all but their focus, so other attackers gain +2 (p343).
		target: targetAttackBonus(target ? effectsToward(target, actor)?.attackers : null, { adjacent: nextTo, inMelee: adjacent, ranged }),
		// Drunk costs 2 with every Dex- and Wis-based check, attacks keyed to them included (p343).
		// Underwater, unarmed attacks take no penalty; melee ones take 2 more error range, explosives 2 to set (p351).
		// Tunnel Vision leaves stress's shaken numerals out (p82).
		conditions: attackConditionPenalty((effects.steadyAttack ? steadyModifiers(actor.system.conditionEffects) : actor.system.conditionEffects) ?? {},
			// A submersible weapon halves the underwater penalty (SUB; F-063).
			{ ranged, attribute, kind, underwater: hasQuality(qualities, "SUB") ? submersiblePenalty(standing.underwater) : standing.underwater }),
		size: standing.combat.sizeModifier,
		// Subtle costs every attack 1 (p410). Black and white adds 2 against the other nature (p408).
		campaign: standing.campaignAttack + (strafe ? 0 : natureModifier(actor, target)),
		quality: standing.npc.bonus,
		// Special ammunition's own bonuses (p323).
		ammo: [
			{ value: effects.attack ?? 0 },
			{ type: "gear", value: action === "autofire" ? effects.autofireGear ?? 0 : 0 },
			{ value: matchGradeBonus({ calculated, aim, brace, action, wisMod: actor.system.attributes.wis.mod }) }
		].filter((modifier) => modifier.value),
		guidance: (guided && !delay ? guidanceModifier(guided) : 0) + (unlocked ? LOCK_ON_PENALTY : 0),
		forte: forteFor(actor, category),
		feats: [
			...rules.modifiers,
			// A chase round's Attack Advantage, against the other chase participants for 1 full round (p369).
			...(chaseEdge?.attack ? [{ label: "feat", name: t("spycraft.conflictScenes.chaseAttack"), value: chaseEdge.attack }] : []),
			// The wind where the attacker stands (Table 7.3, p404; M144).
			...windModifiers(actor, { ranged, kind, category })
		],
		effects
	};
}

/**
 * How much of a trade-off the attacker takes (All-Out Attack, Bullseye; p170–197): what they typed, a whole number
 * from 0 to the trade-off's most.
 * @param {{max: number}} tradeoff
 * @param {unknown} typed
 * @returns {number}
 */
export const tradeoffAmount = (tradeoff, typed) => Math.max(0, Math.min(tradeoff.max, Math.trunc(Number(typed) || 0)));

/**
 * A trade-off's penalty on the attack, for so much of it taken.
 * @param {{name: string, ref: string}} tradeoff
 * @param {number} amount
 * @returns {object} For the attack's rule modifiers.
 */
export const tradeoffPenalty = ({ name, ref }, amount) => ({ label: "feat", name, value: -amount, ref });

/**
 * The most surfaces a Bounce may ricochet off: the attacker's Dex bonus, at least 0 (p356; M150).
 * @param {Actor} actor
 * @returns {number}
 */
export const bounceLimit = (actor) => Math.max(0, actor.system.attributes?.dex?.mod ?? 0);

/**
 * The surfaces a Bounce ricochets off, as typed: a whole number, from none to the attacker's limit (p356).
 * @param {Actor} actor
 * @param {*} typed
 * @returns {number}
 */
export const bounceSurfaces = (actor, typed) => Math.max(0, Math.min(Math.trunc(Number(typed)) || 0, bounceLimit(actor)));

/**
 * The fire mode an attack uses, for recoil (p303): full auto for Autofire and Strafe, burst for a burst, else single.
 * @param {string} action
 * @param {string} trick
 * @returns {"F"|"B"|"S"}
 */
export const fireMode = (action, trick) => (action === "autofire" || action === "strafe" ? "F" : trick === "burst" ? "B" : "S");

/**
 * Whether a ranged attack is a hurled one, for the wind (Table 7.3, p404; M144): a hurled weapon's, or a melee or
 * unarmed weapon thrown.
 * @param {{kind: string, category: string}} attack
 * @returns {boolean}
 */
const hurledAttack = ({ kind, category }) => ["hurled", "exoticHurled"].includes(category) || kind === "hurled" || kind === "melee" || kind === "unarmed";

/**
 * The wind's penalty with a ranged attack where the attacker stands (Table 7.3, p404; M144), as a modifier for the
 * attack's feats list.
 * @param {Actor} actor
 * @param {{ranged: boolean, kind: string, category: string}} attack
 * @returns {object[]}
 */
function windModifiers(actor, { ranged, kind, category }) {
	const level = actorWind(actor);
	const { modifier } = windAttack(level, { ranged, hurled: hurledAttack({ kind, category }) });
	return modifier ? [{ label: "feat", name: t("spycraft.events.weather.windAttack", { wind: t(`spycraft.vehicleHazards.weather.wind.${level}`) }), value: modifier }] : [];
}

/**
 * Whether the wind rules a ranged attack out (a tornado's hurled ones, Table 7.3, p404; M144).
 * @param {Actor} actor
 * @param {{ranged: boolean, kind: string, category: string}} attack
 * @returns {boolean}
 */
export const windBars = (actor, { ranged, kind, category }) => windAttack(actorWind(actor), { ranged, hurled: hurledAttack({ kind, category }) }).barred;

/**
 * What an attack is sure to cost before it's made (M121): the weapon's own time for it (a full action for a launcher's
 * or heavy vehicle weapon's Standard Attack, p299–300) or the action's, as the attacker's abilities that certainly
 * apply leave it (Gunnery's half action with a vehicle weapon, p53). Those that ask, or cost dice, are settled as the
 * action is charged (module/actions/combat-actions.js actionTimeFor), and aren't counted here.
 * @param {Actor} actor
 * @param {object} attack
 * @param {string} attack.category
 * @param {string} [attack.subCategory]
 * @param {string} attack.action  A key of ACTIONS.
 * @param {object[]} attack.rules The attacker's rules (actorRules).
 * @param {object} attack.context What their conditions read: the roller, the weapon and the action.
 * @returns {string} free, half, full or round.
 */
export function sureAttackTime(actor, { category, subCategory = "", action, rules, context }) {
	return certainTime(rules, action, attackTime({ category, subCategory, action }), {
		matches: (rule) => matchWhen(rule.when, { ...context, action }), left: usesLeftFor(actor)
	});
}

/**
 * What an attack's action costs before the attacker's rules (Table 5.15): a launcher's or heavy vehicle weapon's
 * Standard Attack takes a full action (p299–300, p316–317), and any other the action's own time.
 * @param {{category: string, subCategory?: string, action: string}} attack
 * @returns {string} free, half, full or round.
 */
export const attackTime = ({ category, subCategory = "", action }) => weaponAttackTime({ category, subCategory, action }) ?? ACTIONS[action]?.time ?? "half";

/**
 * What multi-tasking costs an attack (p299, p367, p100; M121). In a chase, whoever drives or pilots a vehicle has 1
 * half action a round, and fires a vehicle weapon whose attack takes a full action by multi-tasking: a synergy penalty
 * of −5, 1 less for every 5 ranks of Resolve (never better than −2), 3 more error range, and 1 more action die to
 * activate a threat. Null for any other attack.
 * @param {Actor} actor
 * @param {{category: string, time: string}} attack The weapon's category, and what the attack costs (sureAttackTime).
 * @returns {{penalty: number, error: number, threatCost: number}|null}
 */
export function pilotMultitask(actor, { category, time }) {
	if (category !== "vehicle" || !chaseMultitask({ piloting: Boolean(chasePilotOf(actor)), category, time })) return null;
	return { penalty: multitaskingPenalty(actor.system.skills?.resolve?.ranks ?? 0), error: MULTITASKING_ERROR, threatCost: MULTITASKING_THREAT_COST };
}

/**
 * Fold a pilot's multi-tasking (pilotMultitask) into the attack's rollRules(), as a feat's rules are: its synergy
 * penalty among the feats' modifiers, its error range with theirs, and its threat cost as a critCost (p299, p100; M121).
 * @param {{modifiers: object[], error: number, effects: object}} rules The attack's rollRules(), changed in place.
 * @param {{penalty: number, error: number, threatCost: number}|null} multitask
 * @returns {typeof rules}
 */
export function withMultitask(rules, multitask) {
	if (!multitask) return rules;
	if (multitask.penalty) rules.modifiers.push({ label: "feat", name: t("spycraft.attack.chaseMultitask"), type: "synergy", value: multitask.penalty });
	rules.error = (rules.error ?? 0) + multitask.error;
	rules.effects.critCost = (rules.effects.critCost ?? 0) + multitask.threatCost;
	return rules;
}

/**
 * What an attack on this opponent gains from earlier in the fight: the next attack's bonus a critical Feint, or a beaten
 * Taunt or Threaten, gives (p359, p363), and with a ranged attack a teammate's Autofire Mastery hit on them this round
 * (p182). The attack's roll and its estimate (the dialog's read-out, the targeting readout) both read it (F-106).
 * @param {Actor} actor
 * @param {Actor} opponent
 * @param {object} options
 * @param {boolean} options.ranged
 * @returns {object[]} Modifiers.
 */
export function targetAttackModifiers(actor, opponent, { ranged }) {
	return [...nextAttackModifiers(actor, opponent), ...(ranged ? teamMarkModifiers(actor, opponent) : [])];
}
