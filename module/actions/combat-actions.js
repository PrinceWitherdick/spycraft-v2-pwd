import { registerNoteAction } from "../chat/note-actions.js";
import { appendControls, flagState, flaggedMessages, ofCombat, outcomeTracker, postCard, postNote, renderCard } from "../chat/cards.js";
import { cardState, commitCheckChange, registerCardAction } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { askActiveGm, askOrRun } from "../queries.js";
import { deviationStep, inCone } from "../rules/areas.js";
import { COMPASS } from "../rules/explosives.js";
import { cardOutcome } from "../rules/check-card.js";
import { afterMovementAction, ranThisMove } from "../rules/bleeding.js";
import { ACTIONS, TERMINAL, canSplit, dispositionSide, strafeHits } from "../rules/combat.js";
import { findCheck } from "../rules/checks-table.js";
import { actionBarred, attackBlock, freeOfConditions } from "../rules/conditions.js";
import {
	DIVERSION,
	FLUID_EVENTS,
	actionBudget,
	anticipate,
	anticipateStands,
	groupInitiativeBonus,
	jointActionDc,
	jointActionPlan,
	readyCount,
	refreshHealing,
	refundCharge,
	regroupGain,
	spendAction
} from "../rules/initiative.js";
import { stackModifiers } from "../rules/modifiers.js";
import { SWEEP_TIME } from "../rules/sweeps.js";
import { braceCost, needsMount } from "../rules/field-gear.js";
import { affordable, doubledTime, timeOverrides } from "../rules/action-time.js";
import { PILOT_MULTITASK_FLAG } from "../rules/weapon-handling.js";
import { animalAllows } from "../rules/npc.js";
import { matchWhen } from "../rules/feat-conditions.js";
import { FIRST_STRIKE_MARK } from "../rules/class-abilities.js";
import { SYSTEM_ID } from "../system-id.js";
import { diceSurcharge, rollRollerDice, rollerDice, spendRollerDice } from "./action-dice.js";
import { activeCampaign } from "./campaign.js";
import { ambushOf } from "./ambush.js";
import { actionNoteMode, cantActDial, dial, lateAction, showsBudget } from "./dials.js";
import { budgetRefuses } from "../rules/dials.js";
import { ANY_CHECK, chooseMany, confirm, registerCheckSituation, rollQuickCheck, rollSkillCheck } from "./check.js";
import { addStatus, hasCondition, heldConditions, removeStatuses, stabilize } from "./conditions.js";
import { tauntBlock } from "./condition-play.js";
import { contestsOf, postContest, postSweep, registerContestKind, sweepTitle } from "./contest.js";
import { chaseOperators } from "./conflict.js";
import { applyDamage } from "./damage.js";
import { initiativeCount, isOpponent } from "./dramatic.js";
import { surprisePick } from "../rules/crowd.js";
import { characterMoved, combatantExerted } from "./exertion.js";
import { offCanvas } from "./map-reading.js";
import { QUIET_OPTION, combatantOf, fluidCostLine, fluidUpdate, initiativeBonus, initiativeMode, onRoundStart } from "./initiative.js";
import { rollSave } from "./save.js";
import { actorToken, currentTargets } from "./scene.js";
import { squareOccupied } from "./suppression.js";
import { sideEffect } from "./team-rules.js";
import { FORCED_MOVE } from "./token-moves.js";
import { deletionUpdate } from "../foundry-compat.js";
import { actorRules, rollerContext, usesLeftFor } from "./feat-rules.js";

/**
 * The combat round's actions in play (p325, p354–363): what a character may
 * still do this round and what stops them acting at all, and the Initiative
 * actions that need more than a change to the count: Aim and Brace, Ready,
 * Regroup and Refresh, Joint Action, Anticipate and Diversion. Changes that
 * reach other people's combatants (a Joint Action's teammates, an
 * Anticipate's or attack's target) are made on the active GM's client as the
 * cards that cause them change.
 */

/** Flag on the Refresh card: the combatant it heals and whether it's been used. */
const REFRESH_FLAG = "refresh";

/** Query: the active GM marks a Refresh card used for the player spending it. */
const REFRESH_QUERY = `${SYSTEM_ID}.refresh`;

/** The query a player's client sends the GC to settle a Joint Action Tactical Commander leads (p72; M106). */
const JOINT_COMMAND_QUERY = `${SYSTEM_ID}.jointCommand`;

/** The query that records half actions a player's character gives up from their next count (p335). */
const FORFEIT_QUERY = `${SYSTEM_ID}.forfeitHalves`;

/** A Ready action's cancellation: a Reflex save against this (p361). */
const READY_CANCEL_DC = 15;

/* -------------------------------------------- */
/*  What a character may do                      */
/* -------------------------------------------- */

/**
 * A combatant's budget for the round (p325): its Press, reeling, nausea,
 * whether it's the surprise round, and whether it drives, pilots or runs in a
 * chase run alongside the fight (p367).
 * @param {Combatant} combatant
 * @param {Set<string>} [operators] chaseOperators() for its combat, when read once for many combatants.
 * @returns {{halves: number, oneAction: boolean}}
 */
export function combatantBudget(combatant, operators = chaseOperators(combatant.combat)) {
	const statuses = heldConditions(combatant.actor);
	return actionBudget({
		pressed: combatant.system.pressed,
		reeling: statuses.has("reeling"),
		nauseated: statuses.has("nauseated"),
		surprise: Boolean(combatant.combat?.isSurpriseRound),
		chasing: Boolean(combatant.actor) && operators.has(combatant.actor.uuid),
		// An Ambush critical success's 2 free or half actions in the surprise round (p170; M141).
		surpriseActions: ambushOf(combatant.actor)?.actions ?? 1,
		// Surge of Speed's extra half action, and a Tactician's Tempo given to a teammate (p83, p177; F-241).
		extra: combatant.system.extraHalves ?? 0
	});
}

/**
 * What stops a character acting now, if anything: a condition that allows no
 * actions (p342–344), the surprise round they didn't win (p325), or on their
 * own turn the Press a count of 50 or more forces first (p326).
 * @param {Actor} actor
 * @param {object} [options]
 * @param {boolean} [options.press=false] The action is the Press itself.
 * @param {Combatant|null} [options.combatant] combatantOf(actor), when the caller already has it.
 * @returns {{key: string, data?: object}|null}
 */
export function actionBlock(actor, { press = false, combatant: known } = {}) {
	if (!actor) return null;
	// The GC may let their own characters act through it, warned or not (M156's npcCantActDial).
	if (actor.system.conditionEffects?.noActions && cantActDial(actor) === "enforce") return { key: "spycraft.combat.cantAct", data: { name: actor.name } };
	const combatant = known === undefined ? combatantOf(actor) : known;
	const combat = combatant?.combat;
	if (!combat?.started) return null;
	if (combat.isSurpriseRound && !combat.surpriseList.includes(combatant.id)) return { key: "spycraft.combat.notInSurprise", data: { name: actor.name } };
	// The round after a First Strike, no action at all (p72; F-315), whatever the budget dial says.
	if (combatant.system.idleRound === combat.round) return { key: "spycraft.classAbilities.firstStrike.idle", data: { name: actor.name } };
	const ownTurn = combat.combatant?.id === combatant.id;
	if (!press && ownTurn && initiativeMode() === "fluid" && combatant.system.mustPress) return { key: "spycraft.combat.mustPressFirst", data: { name: actor.name } };
	return null;
}

/**
 * Whether a character may act now, warning if not.
 * @param {Actor} actor
 * @param {object} [options] As for actionBlock.
 * @returns {boolean}
 */
export function canAct(actor, options) {
	return passes(actor, actionBlock(actor, options));
}

/**
 * Warn of a refusal, or else note a character acting though it can't (noteCantAct).
 * @param {Actor} actor
 * @param {{key: string, data?: object}|null} refusal
 * @returns {boolean} Whether there was none.
 */
function passes(actor, refusal) {
	if (refusal) warn(refusal.key, refusal.data);
	else noteCantAct(actor);
	return !refusal;
}

/**
 * Warn the GC that one of their characters acts though it can't (p342–344), when the npcCantActDial is at warn (M156).
 * @param {Actor} actor
 */
function noteCantAct(actor) {
	if (actor?.system.conditionEffects?.noActions && cantActDial(actor) === "warn") warn("spycraft.bookends.cantActAnyway", { name: actor.name });
}

/**
 * The update that counts an action against the character's round (p325,
 * Table 5.15); null outside a started fight. Going past what the round allows
 * warns rather than refusing, since final attacks, readied actions and
 * character options can grant more than the budget shows.
 * @param {Combatant|null} combatant
 * @param {"free"|"half"|"full"|"round"} time
 * @returns {object|null}
 */
export function actionUpdate(combatant, time) {
	if (!combatant?.combat?.started || !time) return null;
	const result = spendAction({ spent: combatant.system.spent, actions: combatant.system.actions, time, budget: combatantBudget(combatant) });
	// The budget dial at off says nothing (M156) and shows nothing (M188); the count is still kept for the rules that
	// read it. At enforce the gate refused what it could see coming (actionRefusal).
	if (result.over && showsBudget()) warn("spycraft.combat.overBudget", { name: combatant.name });
	// An action taken on a Tactician's count uses the half action Tempo gave (p83; F-241).
	const gift = time !== "free" && combatant.combat.combatant?.id !== combatant.id && surgeTurn(combatant) ? { "system.surgeFrom": "", "system.surgeRound": null } : {};
	// Any action taken means the round's last action is no longer a move, which hides an invisible character (p344).
	return { "system.spent": result.spent, "system.actions": result.actions, ...gift, ...(combatant.system.movedLast ? { "system.movedLast": false } : {}) };
}

/**
 * What an action costs the character, once their feats and abilities have their say (module/rules/action-time.js):
 * the cheapest `actionTime` rule with a use left whose circumstances don't fail. One that certainly applies and costs
 * nothing more is taken without asking; one that can't be told, or costs action dice, is asked. Its use (and dice) are
 * spent, and a note says so. Only in a started fight.
 * @param {Actor} actor
 * @param {string|null|undefined} action A key of ACTIONS, or "pickUp" (the Pick Up Weapon action, p358).
 * @param {"free"|"half"|"full"|"round"} time What it costs otherwise.
 * @param {object} [options]
 * @param {object|null} [options.weapon] The weapon it's taken with, as feats read it (weaponDescriptor), for a rule's
 *   `weapon` condition (Knife Basics' knives, Gunnery's vehicle weapons, p53, p181).
 * @param {(rule: object) => boolean} [options.only] Only the rules this keeps (Stare Down's free Threaten on an opponent
 *   the character hasn't hurt, p68; module/actions/maneuvers.js).
 * @returns {Promise<string>}
 */
export async function actionTimeFor(actor, action, time, { weapon = null, only = null, used = null } = {}) {
	if (!action || !actor?.isOwner || !combatantOf(actor)?.combat?.started) return time;
	const { spendRuleUses, withoutName } = await import("./feat-rules.js");
	const candidates = timeOverrides(actorRules(actor), action, time).filter((rule) => !only || only(rule));
	if (!candidates.length) return time;
	const left = usesLeftFor(actor);
	const context = { ...rollerContext(actor), action, ...(weapon ? { weapon } : {}) };
	for (const rule of candidates) {
		if (rule.uses && left(rule) <= 0) continue;
		const match = matchWhen(rule.when, context);
		if (match === false) continue;
		const dice = Math.max(0, Number(rule.value.dice) || 0);
		if (match !== true || dice) {
			const cost = dice ? ` ${t("spycraft.featRules.cheaperDice", { count: dice })}` : "";
			const yes = await confirm(t("spycraft.featRules.cheaperTitle", { name: rule.name }),
				`${t("spycraft.featRules.cheaperAsk", { text: rule.text || rule.name })}${cost}`);
			if (!yes) continue;
		}
		if (dice && (await spendRollerDice(actor, dice)) === false) continue;
		await spendRuleUses(actor, [rule]);
		// What the rule spends besides, such as Snake Strike's once on this opponent (module/actions/maneuvers.js, p177).
		await used?.(rule);
		await postNote(actor, t("spycraft.featRules.cheaperAction", { name: actor.name, text: `${rule.name}: ${withoutName(rule.text, rule.name) || rule.value.time}` }));
		return rule.value.time;
	}
	return time;
}

/**
 * Count an action against the character's round (p325, Table 5.15).
 * @param {Actor} actor
 * @param {"free"|"half"|"full"|"round"} time
 * @param {object} [options]
 * @param {Combatant} [options.combatant]
 * @param {string} [options.action] Which action it is (a key of ACTIONS), for the feats that make it cheaper.
 * @param {object|null} [options.weapon] The weapon it's taken with (actionTimeFor).
 * @param {(rule: object) => boolean} [options.only] Only the cheaper rules this allows (actionTimeFor).
 * @param {(rule: object) => void} [options.used] Told of the cheaper rule taken (actionTimeFor).
 * @param {boolean} [options.untrained=false] A Proficiency action taken without the proficiency: its time doubles, and
 *   no feat makes it cheaper (Table 5.15, p354).
 * @param {boolean} [options.attack=false] It's an attack, whatever `action` says (a grapple's), which a Taunt allows.
 * @param {boolean} [options.tauntHeld=false] The action was held to a Taunt as it began (tauntAllows), so it isn't
 *   warned of again.
 * @returns {Promise<string>} The time charged.
 */
export async function takeAction(actor, time, { combatant = combatantOf(actor), action = null, weapon = null, only = null, used = null, untrained = false, attack = false, tauntHeld = false } = {}) {
	// A taunted character's next action must be an attack on the taunter (p363; M142): any other kind is warned of. Whom
	// an attack is aimed at was settled as it began.
	if (time !== "free" && !tauntHeld && combatant?.combat?.started) {
		const taunted = tauntBlock(actor, { attack: attack || ACTIONS[action]?.group === "attack" });
		if (taunted?.problem === "tauntedAction") warn(taunted.key, taunted.data);
	}
	const charged = untrained ? doubledTime(time) : await actionTimeFor(actor, action, time, { weapon, only, used });
	const update = { ...actionUpdate(combatant, charged), ...exertionUpdate(combatant, attack ? "attack" : ACTIONS[action]?.group) };
	if (!foundry.utils.isEmpty(update) && combatant?.isOwner) await combatant.update(update);
	return charged;
}

/**
 * What an action does to bleeding (p342; M150): one in Table 5.15's attack group (a Taunt, Threaten or Trip) marks the
 * round as one with an attack, and one in its movement group (a Feint, Tire, Reload or Draw) as one with a movement
 * action, either making it bleed 1d4 lethal.
 * @param {Combatant|null} combatant
 * @param {string|undefined} group
 * @returns {object}
 */
function exertionUpdate(combatant, group) {
	const system = combatant?.combat?.started ? combatant.system : null;
	if (!system) return {};
	if (group === "attack" && !system.attacked) return { "system.attacked": true };
	if (group === "movement" && !combatantExerted(combatant)) return { "system.moved": afterMovementAction(system.moved) };
	return {};
}

/**
 * Record an attack on the attacker's combatant in one update: its time
 * against the round (Table 5.15), that they attacked, which makes bleeding
 * worse (p342), and a weapon used untrained, which costs −4 once a round
 * (Table 5.2 *).
 * @param {Actor} actor
 * @param {"free"|"half"|"full"|"round"|null} time Null when the action taken has already charged it (a cyclone attack's,
 *   module/actions/sweeps.js).
 * @param {object} [options]
 * @param {string|null} [options.untrained] The weapon's id, or "unarmed", when it was used untrained.
 * @param {string|null} [options.action] The attack's action, for the feats that make it cheaper (actionTimeFor).
 * @param {object|null} [options.weapon] The weapon it's made with (actionTimeFor).
 * @param {object|null} [options.also] More for the same update, such as the next-attack bonuses it used (nextAttacksSpent).
 * @param {boolean} [options.doubled=false] A Proficiency action made without the proficiency (a Disarm): its time
 *   doubles, and no feat makes it cheaper (Table 5.15, p354).
 * @param {boolean} [options.multitasked=false] A pilot's vehicle weapon fired by multi-tasking in a chase (p299; M121):
 *   the round is marked, since the Maneuver checks they make in it are multi-tasked too (p100).
 * @returns {Promise<import("../rules/initiative.js").AttackCharge|null>} What it charged, for its card to keep
 *   (ATTACK_CHARGE_FLAG); null outside a fight or for a combatant this user doesn't own.
 */
export async function recordAttack(actor, time, { untrained = null, action = null, weapon = null, also = null, doubled = false, multitasked = false } = {}) {
	const combatant = combatantOf(actor);
	if (!combatant?.combat?.started) return null;
	const system = combatant.system;
	const charged = doubled ? doubledTime(time) : await actionTimeFor(actor, action, time, { weapon });
	const spent = actionUpdate(combatant, charged);
	const update = {
		...spent, ...exertionUpdate(combatant, "attack"), ...also,
		...(multitasked ? { [`flags.${SYSTEM_ID}.${PILOT_MULTITASK_FLAG}`]: combatant.combat.round } : {})
	};
	if (untrained && !system.untrained.has(untrained)) update["system.untrained"] = [...system.untrained, untrained];
	// Final attacks are counted, since a nauseated character makes only 1 a round (p344).
	if (action === "finalAttack") update["system.finalAttacks"] = (system.finalAttacks ?? 0) + 1;
	// Which weapon it was, for Two-Weapon Basics' weapon attacked with less this round (p178; M74).
	if (weapon?.id) update["system.weaponAttacks"] = [...(system.weaponAttacks ?? []), weapon.id];
	// And that it's been used this combat, which Snake Strike's draw reads (p177; F-143).
	if (weapon?.id && !system.usedWeapons?.has(weapon.id)) update["system.usedWeapons"] = [...(system.usedWeapons ?? []), weapon.id];
	if (!combatant.isOwner) return null;
	if (!foundry.utils.isEmpty(update)) await combatant.update(update);
	return {
		combat: combatant.combat.id,
		round: combatant.combat.round,
		combatant: combatant.id,
		// Whose turn it was, since what answers the attack does so at once, in this turn (staleCard; F-114).
		turnOf: combatant.combat.combatant?.id ?? "",
		spent: spent ? spent["system.spent"] - system.spent : 0,
		actions: spent ? spent["system.actions"] - system.actions : 0,
		attacked: !system.attacked,
		// The actions taken this round once it was counted, for a reaction that must be the next action (Strut, p68; F-252).
		after: spent ? spent["system.actions"] : system.actions,
		weapon: weapon?.id ?? "",
		finalAttack: action === "finalAttack",
		untrained: update["system.untrained"] ? untrained : ""
	};
}

/** A message flag: what an attack card charged its attacker's round (recordAttack), given back if it's deleted (M149). */
export const ATTACK_CHARGE_FLAG = "attackCharge";

/**
 * A deleted attack or check card gives back what it cost the round (M149): the Table 5.2 modifiers it filed, and an
 * attack's half actions and the rest recordAttack charged, while the fight and round it was made in are still under
 * way. Ammunition and feat uses come back by their own hooks (module/actions/ammo.js, feat-rules.js); the target's side
 * is left alone. Runs on the deleting client, which needs to own the combatant.
 * @param {ChatMessage} message
 * @param {object} options
 * @param {string} userId
 */
async function onCardDeleted(message, options, userId) {
	if (userId !== game.user.id || options?.deleteAll) return;
	const actor = fromUuidSync(cardState(message)?.actor ?? "");
	const combatant = actor ? combatantOf(actor) : null;
	if (!combatant?.combat?.started || !combatant.isOwner) return;
	const update = { ...fluidUpdate(combatant, message.id, []) };
	const charge = message.getFlag(SYSTEM_ID, ATTACK_CHARGE_FLAG);
	if (charge && charge.combatant === combatant.id && charge.combat === combatant.combat.id && charge.round === combatant.combat.round) {
		for (const [key, value] of Object.entries(refundCharge(combatant.system, charge))) update[`system.${key}`] = value;
	}
	if (!foundry.utils.isEmpty(update)) await combatant.update(update, { turnEvents: false, [QUIET_OPTION]: true });
}

/**
 * The one gate for a combat action, an attack or a maneuver (M150), warning if it's refused: the character can act
 * (actionBlock), it's their turn when that's asked, no condition bars the action, an animal may take it, an attack's
 * limits allow it, and a stand off they're in leaves them only free actions (p361–362).
 * @param {Actor} actor
 * @param {string|null} action A key of ACTIONS, or null for an attack whose action isn't chosen yet.
 * @param {object} [options]
 * @param {boolean} [options.turn=true] Only on the character's own turn; a free maneuver set off by another's isn't.
 * @param {boolean} [options.attack] Whether attack limits apply: by default, for actions in the attack group.
 * @param {boolean} [options.cornered=false] A terrified character with nowhere to run (isCornered).
 * @returns {boolean}
 */
export function mayTakeAction(actor, action, options = {}) {
	if (!actor) return false;
	return passes(actor, actionRefusal(actor, action, options));
}

/** Where an action's name may be found, in order: the Initiative actions', the attack dialog's, the maneuvers', the rest. */
const ACTION_NAMES = ["combat", "attack.actions", "maneuvers.names", "turnPanel.actions"];

/**
 * An action's name, by ACTIONS key.
 * @param {string} action
 * @returns {string}
 */
export function actionName(action) {
	const key = ACTION_NAMES.map((group) => `spycraft.${group}.${action}`).find((name) => game.i18n.has(name));
	return key ? t(key) : action;
}

/**
 * What actionRefusal asks of a character whatever the action, worked out once for a window that asks of many actions.
 * @param {Actor} actor
 * @returns {{block: object|null, combatant?: Combatant|null, name?: string, ownTurn?: boolean, surge?: boolean, standOff?: boolean, budget?: object|null}}
 */
export function refusalFacts(actor) {
	const combatant = combatantOf(actor);
	const block = actionBlock(actor, { combatant });
	if (block) return { block };
	return {
		block: null,
		combatant,
		name: combatant?.name ?? actor.name,
		ownTurn: !combatant || isOwnTurn(combatant) || surgeTurn(combatant),
		// Acting on a Tactician's count with the half action Tempo gave them, which isn't an attack (p83; F-241).
		surge: Boolean(combatant) && !isOwnTurn(combatant) && surgeTurn(combatant),
		standOff: contestsOf(actor.uuid, "standOff").length > 0,
		// The budget dial at enforce refuses what the round has no room for (p325; M156).
		budget: combatant?.combat?.started && dial("budget") === "enforce" ? combatantBudget(combatant) : null
	};
}

/**
 * Why the shared gate (mayTakeAction) would refuse an action, without saying so: the turn panel greys the button and
 * shows the reason on hover (M153).
 * @param {Actor} actor
 * @param {string|null} action As for mayTakeAction.
 * @param {object} [options] As for mayTakeAction.
 * @param {object} [options.facts] refusalFacts(actor), when the caller asks of many actions at once.
 * @returns {{key: string, data?: object}|null}
 */
export function actionRefusal(actor, action, { turn = true, attack = action ? ACTIONS[action]?.group === "attack" : true, cornered = false, facts = null } = {}) {
	if (!actor) return { key: "spycraft.turnPanel.noActor" };
	const { block, combatant, name, ownTurn, surge, standOff, budget } = facts ?? refusalFacts(actor);
	if (block) return block;
	if (turn && !ownTurn) return { key: "spycraft.combat.notYourTurn", data: { name } };
	if (turn && surge && attack) return { key: "spycraft.strikes.surgeNoAttack", data: { name } };
	const label = action ? actionName(action) : "";
	// Enraged characters may not Regroup, Refresh or Withdraw, nor entangled ones Regroup or Refresh (p343), nor anyone
	// flying on a Flight Mechanism Aim or Brace (p281), nor held, paralyzed or sleeping ones most actions (p344). A source
	// may name its own warning.
	const mods = actor.system.conditionEffects;
	if (action && actionBarred(mods, action)) return { key: mods.barredWhy?.[action] ?? "spycraft.conditions.play.actionBarred", data: { name, action: label } };
	// An animal takes only some actions (p447).
	if (action && !animalMay(actor, action)) return { key: "spycraft.npc.animalCantAct", data: { name, action: label } };
	// A paralyzed character makes no attack at all, a held one only a grapple check, and so on (p344).
	const ruledOut = attack ? attackBlock(mods, action, { cornered }) : null;
	if (ruledOut) return { key: `spycraft.combat.${ruledOut}`, data: { name: actor.name } };
	// In a stand off, only free actions (p361).
	if ((!action || ACTIONS[action]?.time !== "free") && standOff) {
		return { key: "spycraft.standOff.onlyFree", data: { name: actor.name } };
	}
	// The budget, when the dial enforces it. An attack not yet chosen needs a half action at least. A feat or ability
	// that makes the action cheaper is counted, as takeAction will charge it (Wily's free Regroup, p83; F-242).
	if (budget) {
		const time = action ? ACTIONS[action]?.time : "half";
		const refuses = (cost) => budgetRefuses({ spent: combatant.system.spent, actions: combatant.system.actions, time: cost, budget });
		if (refuses(time) && !(action && cheaperTimes(actor, action, time).some((cost) => !refuses(cost)))) return { key: "spycraft.bookends.noRoom", data: { name } };
	}
	return null;
}

/**
 * The times an action may cost the character instead of its own, by the feats and abilities that make it cheaper and
 * may apply now (actionTimeFor's candidates, without asking or spending): one with a use left whose circumstances
 * don't fail, and whose action dice the roller can pay (Wily's, p83). For the budget's gate, which mustn't refuse what
 * one of them would let through, nor let through what none can (F-242).
 * @param {Actor} actor
 * @param {string} action A key of ACTIONS.
 * @param {"free"|"half"|"full"|"round"} time
 * @returns {string[]}
 */
function cheaperTimes(actor, action, time) {
	const rules = actorRules(actor);
	const candidates = timeOverrides(rules, action, time);
	if (!candidates.length) return [];
	const left = usesLeftFor(actor);
	const context = { ...rollerContext(actor, { rules }), action };
	const purse = { have: rollerDice(actor).value, surcharge: diceSurcharge(actor), noDice: Boolean(actor.system.conditionEffects?.noDice) };
	return candidates.filter((rule) => !(rule.uses && left(rule) <= 0) && matchWhen(rule.when, context) !== false && affordable(rule, purse))
		.map((rule) => rule.value.time);
}

/**
 * Post an action's note (Aim, Brace, Total Defense, Refresh and the like) as the actionNotes dial says (M156): to all,
 * to the GC only, or not at all.
 * @param {Actor|null} actor
 * @param {string} text
 * @param {object} [options] As for postNote.
 * @returns {Promise<ChatMessage|null>}
 */
export async function actionNote(actor, text, options = {}) {
	const { post, mode } = actionNoteMode();
	if (!post) return null;
	return postNote(actor, text, mode ? { ...options, mode } : options);
}

/**
 * Whether a character may take a combat action as an animal (p447): anyone not an animal may.
 * @param {Actor|null|undefined} actor
 * @param {string} action A key of ACTIONS.
 * @param {object} [options]
 * @param {boolean} [options.firearm=false] The attack is made with a firearm (an augmented animal's).
 * @returns {boolean}
 */
export function animalMay(actor, action, { firearm = false } = {}) {
	if (!actor?.system?.animal) return true;
	return animalAllows(action, { int: actor.system.attributes?.int?.value ?? 2, firearm });
}

/**
 * Begin an Initiative action on the character's own turn (p354–363): check
 * they may act, then count its time against the round, with the modifier to
 * the count it earns (Table 5.2) and whatever else it changes, in one update.
 * @param {Combatant} combatant
 * @param {string} action A key of ACTIONS, for its time.
 * @param {object} [changes]
 * @param {object} [changes.update] More changes to the combatant.
 * @param {{event: string, value: number, source?: string}} [changes.fluid] Filed under a source of its own unless one is given.
 * @param {boolean} [changes.quiet=false] The action's note gives the cost, so the owners get no notice of it.
 * @param {boolean} [changes.untrained=false] A Proficiency action without the proficiency: double the time, which
 *   nothing shortens (Table 5.15, p354).
 * @returns {Promise<boolean>} Whether the character could act.
 */
async function beginAction(combatant, action, { update = {}, fluid = null, time = ACTIONS[action].time, quiet = false, untrained = false } = {}) {
	if (!mayTakeAction(combatant.actor, action)) return false;
	const earned = fluid && combatant.combat?.started
		? fluidUpdate(combatant, fluid.source ?? `${fluid.event}-${foundry.utils.randomID()}`, [fluid])
		: null;
	const charged = untrained ? doubledTime(time) : await actionTimeFor(combatant.actor, action, time);
	const changes = { ...actionUpdate(combatant, charged), ...earned, ...update };
	if (combatant.isOwner && !foundry.utils.isEmpty(changes)) await combatant.update(changes, quiet ? { [QUIET_OPTION]: true } : {});
	return true;
}

/**
 * Correct a combatant's half actions by hand from the tracker.
 * @param {Combatant} combatant
 * @param {number} spent
 */
export async function setSpent(combatant, spent) {
	if (!combatant?.isOwner) return;
	await combatant.update({ "system.spent": Math.max(0, Math.trunc(spent)) });
}

/**
 * Whether it's a combatant's turn, for actions taken in place of acting.
 * Before the fight starts anyone may.
 * @param {Combatant} combatant
 * @returns {boolean}
 */
export function ownTurn(combatant) {
	if (isOwnTurn(combatant)) return true;
	warn("spycraft.combat.notYourTurn", { name: combatant.name });
	return false;
}

/**
 * Whether it's a combatant's turn, or the fight hasn't started, without a warning.
 * @param {Combatant} combatant
 * @returns {boolean}
 */
function isOwnTurn(combatant) {
	const combat = combatant.combat;
	return !combat?.started || combat.combatant?.id === combatant.id;
}

/**
 * Whether a teammate may act now on a Tactician's count, with the half action Tempo gave them that's still unused
 * (p83; F-241). It's no turn of their own: what waits for their own count (Trigger-Happy, p85) still waits.
 * @param {Combatant|null|undefined} combatant
 * @returns {boolean}
 */
export function surgeTurn(combatant) {
	const combat = combatant?.combat;
	const system = combatant?.system;
	return Boolean(combat?.started && system?.surgeFrom && system.surgeRound === combat.round && combat.combatant?.id === system.surgeFrom);
}

/* -------------------------------------------- */
/*  Aim and Brace                                */
/* -------------------------------------------- */

/**
 * A note followed by what the action earns the count at the round's end (Table 5.2), while that counts.
 * @param {Actor} actor
 * @param {string} text
 * @param {{event: string, value: number}} fluid The same entry the action gave beginAction.
 * @returns {string}
 */
const withCost = (actor, text, fluid) => [text, fluidCostLine(actor, [fluid])].filter(Boolean).join(" ");

/**
 * Whether a character aims without the proficiency (Aim's Proficiency tag, Table 5.15, p354): none of the weapons they
 * hold drawn is one they're proficient with. With nothing drawn there's no weapon to judge by (a weapon not held in
 * the hands, or one drawn for the attack later), so it isn't doubled.
 * @param {Actor} actor
 * @returns {Promise<boolean>}
 */
async function aimsUntrained(actor) {
	const { drawnWeapons } = await import("./readiness.js");
	const { basicsFor } = await import("./attack/weapons.js");
	const drawn = drawnWeapons(actor);
	return drawn.length > 0 && drawn.every((weapon) => !basicsFor(actor, weapon).trained);
}

/**
 * Aim (p356): a half action at the user's target, +1 to the count, and +1
 * with Standard Attacks against that target while it stays within 5 ft. of
 * where it was (module/actions/attack.js reads `aimTarget`).
 * @param {Combatant} combatant
 */
export async function aimCombatant(combatant) {
	const [target] = currentTargets();
	if (!target) return warn("spycraft.combat.aimNoTarget");
	const update = { "system.aimTarget": target.actor.uuid, "system.aimMoved": 0 };
	const fluid = { event: "aim", value: FLUID_EVENTS.aim.value };
	// Aim has the Proficiency tag: without the proficiency of the weapon aimed, it takes twice as long (Table 5.15, p354).
	const untrained = await aimsUntrained(combatant.actor);
	if (!(await beginAction(combatant, "aim", { update, fluid, quiet: true, untrained }))) return;
	if (untrained) await actionNote(combatant.actor, t("spycraft.combat.untrainedDoubled", { name: combatant.name, action: t("spycraft.combat.aim") }));
	await actionNote(combatant.actor, withCost(combatant.actor, t("spycraft.combat.aimed", { name: combatant.name, target: target.token.name }), fluid));
	// Marksmanship Basics: each Aim may Brace too, as a free action, with nothing to brace against (p184).
	const actor = combatant.actor;
	if (!actor.system.featEffects?.aimBraces || actor.statuses.has("braced")) return;
	if (!(await confirm(t("spycraft.combat.brace"), t("spycraft.combat.aimBraceAsk", { name: combatant.name })))) return;
	const brace = { event: "brace", value: FLUID_EVENTS.brace.value };
	if (!(await beginAction(combatant, "brace", { fluid: brace, time: "free", quiet: true }))) return;
	// The brace's cone faces the target aimed at (p356).
	await addStatus(actor, "braced", { flags: braceFlags(await braceFacingFor(actor, target.token)) });
	await actionNote(actor, withCost(actor, t("spycraft.combat.aimBraced", { name: combatant.name }), brace));
}

/**
 * The centre of a token, a placeable or its document, in pixels.
 * @param {Token|TokenDocument|null|undefined} token
 * @returns {{x: number, y: number}|null}
 */
const centreOf = (token) => token?.center ?? token?.object?.center ?? null;

/**
 * Which way a Brace's 90° cone faces (p356), in degrees (0 to the right, 90 down): toward the token given, or the
 * user's target, or else the compass point the player picks. Null off the map, or when the choice is closed, which
 * leaves the cone unknown and the bonus against any target.
 * @param {Actor} actor
 * @param {Token|TokenDocument|null} [toward]
 * @returns {Promise<number|null>}
 */
export async function braceFacingFor(actor, toward = null) {
	const from = centreOf(actorToken(actor));
	if (!from) return null;
	const target = centreOf(toward ?? currentTargets()[0]?.token ?? null);
	if (target && (target.x !== from.x || target.y !== from.y)) return (Math.atan2(target.y - from.y, target.x - from.x) * 180) / Math.PI;
	const { chooseOption } = await import("./check.js");
	const picked = await chooseOption({
		title: t("spycraft.combat.braceFacing"),
		options: COMPASS.map((angle, index) => ({ value: String(angle), label: t(`spycraft.explosives.directions.${index}`) }))
	});
	return picked === null || picked === undefined || picked === "" ? null : Number(picked);
}

/**
 * The braced status's flags for a facing (p356).
 * @param {number|null} facing
 * @returns {object|null}
 */
const braceFlags = (facing) => (Number.isFinite(facing) ? { braceFacing: facing } : null);

/**
 * Whether a Brace's bonus counts against a target (p356): the target stands in the 90° cone the brace faces, from the
 * character's square. True when it can't be told: no facing kept (a brace set by hand), or a token off the map.
 * @param {Actor} actor
 * @param {Token|TokenDocument|null|undefined} targetToken
 * @returns {boolean}
 */
export function braceCovers(actor, targetToken) {
	const effect = actor?.effects ? actor.effects.find((each) => each.statuses?.has("braced")) : null;
	const facing = effect?.flags?.[SYSTEM_ID]?.braceFacing;
	const from = centreOf(actorToken(actor));
	const to = centreOf(targetToken);
	if (!Number.isFinite(facing) || !from || !to) return true;
	return inCone(from, facing, to);
}

/**
 * Brace (p356): a half action, +1 to the count, and while the character
 * doesn't move, +2 Str against recoil and +1 with Standard Attacks and
 * Autofire, but −4 with Reflex saves (the braced status, which moving ends).
 * @param {Combatant} combatant
 */
export async function braceCombatant(combatant) {
	// Before asking about a bipod's surface, as beginAction would refuse it anyway.
	if (!mayTakeAction(combatant.actor, "brace")) return;
	// With a bipod, Brace is a free action while prone or with a flat surface to rest it on (p318).
	const actor = combatant.actor;
	const { drawnWeapons } = await import("./readiness.js");
	const drawn = drawnWeapons(actor);
	const bipod = drawn.find((weapon) => weapon.system.handling?.bipod) ?? null;
	// A prone character braces as a free action (p344), with or without a bipod.
	const prone = actor.statuses.has("prone");
	const rested = Boolean(bipod) && (prone
		|| await confirm(t("spycraft.combat.brace"), t("spycraft.fieldGear.bipodSurface", { weapon: bipod.name })));
	const time = braceCost({ bipod: Boolean(bipod), rested, prone });
	// A tripod, or a heavy machine gun's own, sets the weapon up anywhere: braced until it or the character moves (p321, p313).
	const tripod = drawn.find((weapon) => weapon.system.handling?.tripod || needsMount(weapon.system));
	const fluid = { event: "brace", value: FLUID_EVENTS.brace.value };
	// Only a bipod's or tripod's note gives the cost; a plain Brace has the notice instead.
	const noted = time === "free" || Boolean(tripod);
	// Its 90° cone, which the +1 counts in (p356), is asked before anything is spent.
	const facing = await braceFacingFor(actor);
	if (!(await beginAction(combatant, "brace", { fluid, time, quiet: noted }))) return;
	// Bracing again turns the cone: a brace held already keeps its effect, so its facing is written in place (p356).
	const held = actor.effects.find((each) => each.statuses?.has("braced"));
	if (held) {
		if (Number.isFinite(facing)) await held.setFlag(SYSTEM_ID, "braceFacing", facing);
		else if (held.flags?.[SYSTEM_ID]?.braceFacing !== undefined) await held.unsetFlag(SYSTEM_ID, "braceFacing");
	} else await addStatus(actor, "braced", { flags: braceFlags(facing) });
	if (time === "free" && bipod && !prone) await actionNote(actor, withCost(actor, t("spycraft.fieldGear.bipodBraced", { name: combatant.name, weapon: bipod.name }), fluid));
	else if (time === "free") await actionNote(actor, withCost(actor, t("spycraft.combat.proneBraced", { name: combatant.name }), fluid));
	else if (tripod) await actionNote(actor, withCost(actor, t("spycraft.fieldGear.tripodSet", { name: combatant.name, weapon: tripod.name }), fluid));
}

/* -------------------------------------------- */
/*  Withdraw                                      */
/* -------------------------------------------- */

/**
 * Withdraw (p363): a full action to break away from adjacent opponents and move up to twice Speed, so long as
 * the first 5 ft. leaves the character beside none of them, or the first 10 ft. when they start between two (on a
 * square grid the move is refused otherwise, module/actions/exertion.js). The move that follows costs nothing more,
 * and opponents don't stop it.
 * @param {Combatant} combatant
 */
export async function withdrawCombatant(combatant) {
	if (!(await beginAction(combatant, "withdraw", { update: { "system.withdrawing": true, "system.movedHalves": 2 } }))) return;
	await actionNote(combatant.actor, t("spycraft.combat.withdrew", { name: combatant.name }));
}

/* -------------------------------------------- */
/*  Half actions given up ahead                  */
/* -------------------------------------------- */

/** Combatant flag: half actions the character has given up from their next count (shedding gear against acid, p335). */
const FORFEIT_FLAG = "forfeitHalves";

/**
 * Give up half actions from a character's next Initiative Count (p335), on the active GM's client when the user
 * doesn't own the combatant. Nothing outside a started fight.
 * @param {Actor} actor
 * @param {number} halves
 */
export async function forfeitNextHalves(actor, halves) {
	const combatant = combatantOf(actor);
	if (!combatant?.combat?.started || !(halves > 0)) return;
	await askOrRun(FORFEIT_QUERY, answerForfeit, { combatant: combatant.uuid, halves }, { local: combatant.isOwner });
}

/**
 * Record half actions given up ahead on a combatant: the forfeit query's answer, run directly for an owner.
 * @param {{combatant: string, halves: number}} data
 * @returns {Promise<boolean>}
 */
async function answerForfeit({ combatant: uuid, halves }) {
	const combatant = fromUuidSync(uuid);
	if (!combatant?.isOwner) return false;
	const held = Math.max(0, Number(combatant.getFlag(SYSTEM_ID, FORFEIT_FLAG)) || 0);
	await combatant.setFlag(SYSTEM_ID, FORFEIT_FLAG, held + Math.max(0, Math.trunc(halves)));
	return true;
}

/**
 * As a character's count comes round (module/documents/combat.js): the half actions they gave up ahead are spent, and
 * the record cleared.
 * @param {Combatant} combatant
 * @returns {Promise<number>} The half actions spent.
 */
export async function spendForfeitedHalves(combatant) {
	const halves = Math.max(0, Number(combatant.getFlag(SYSTEM_ID, FORFEIT_FLAG)) || 0);
	if (!halves || !combatant.isOwner) return 0;
	await combatant.update({ "system.spent": combatant.system.spent + halves, ...deletionUpdate(`flags.${SYSTEM_ID}.${FORFEIT_FLAG}`) });
	await actionNote(combatant.actor, t("spycraft.combat.forfeitedHalves", { name: combatant.name, count: halves }));
	return halves;
}

/* -------------------------------------------- */
/*  Total Defense and Fight Defensively          */
/* -------------------------------------------- */

/**
 * Total Defense (p363): a full action, which takes in 1 Standard Move and gives +4 dodge for 1 full round (the
 * totalDefense status, which goes as the character's next count comes round). The move costs nothing more, and is held
 * to the one Standard Move (module/actions/exertion.js).
 * @param {Combatant} combatant
 */
export async function totalDefenseCombatant(combatant) {
	const update = { "system.movedHalves": Math.max(2, combatant.system.movedHalves ?? 0) };
	if (!(await beginAction(combatant, "totalDefense", { update }))) return;
	await addStatus(combatant.actor, "totalDefense");
	await actionNote(combatant.actor, t("spycraft.combat.totalDefenseTaken", { name: combatant.name }));
}

/**
 * Fight Defensively (p359): declared at the start of the character's count, a free action giving −4 with attack and
 * skill checks and +2 dodge for 1 full round (the fightDefensively status). Once the character has spent an action,
 * moved or attacked this turn it's too late: refused with the budget dial at enforce, else warned of and allowed, the
 * GC's call (M188).
 * @param {Combatant} combatant
 */
export async function fightDefensivelyCombatant(combatant) {
	const system = combatant.system;
	const late = Boolean(combatant.combat?.started && (system.spent > 0 || system.travelled > 0 || system.attacked));
	const verdict = lateAction(late);
	if (verdict === "refuse") return warn("spycraft.combat.fightDefensivelyLate", { name: combatant.name });
	if (verdict === "warn") warn("spycraft.combat.fightDefensivelyAnyway", { name: combatant.name });
	if (!(await beginAction(combatant, "fightDefensively"))) return;
	await addStatus(combatant.actor, "fightDefensively");
	await actionNote(combatant.actor, t("spycraft.combat.fightDefensivelyTaken", { name: combatant.name }));
}

/* -------------------------------------------- */
/*  Ready                                         */
/* -------------------------------------------- */

/**
 * Ready (p361): a full action naming a half action and its trigger. The
 * trigger is pressed later from the tracker.
 * @param {Combatant} combatant
 */
export async function readyCombatant(combatant) {
	await beginAction(combatant, "ready", { update: { "system.readyRound": combatant.combat?.round ?? 0 } });
}

/**
 * A Ready action's trigger comes (p361): the readied half action happens now,
 * and if the trigger came at a lower count than the character's, the count
 * drops to it as the round ends. Cancelling calls for a Reflex save (DC 15)
 * to hold back; either way the Ready action ends.
 * @param {Combatant} combatant
 * @param {object} [options]
 * @param {boolean} [options.cancel=false]
 */
export async function triggerReady(combatant, { cancel = false } = {}) {
	if (combatant.system.readyRound === null) return warn("spycraft.combat.notReady", { name: combatant.name });
	// A character who can't act now can't take the readied action either (p342–344).
	if (!canAct(combatant.actor)) return;
	const combat = combatant.combat;
	// A Counter-Terrorist's First Strike round triggers no Ready action (p72; M109).
	const striking = combat?.started ? combat.combatant?.actor : null;
	const { activeMarks } = await import("./feat-rules.js");
	if (striking && striking !== combatant.actor && activeMarks(striking).includes(FIRST_STRIKE_MARK)) {
		return warn("spycraft.classAbilities.firstStrike.noReady", { name: striking.name });
	}
	// The count the trigger came at: whoever's turn it is, or the character's own before the fight starts.
	const at = combat?.started ? combat.combatant?.initiative ?? combatant.initiative : combatant.initiative;
	const own = combatant.system.readyAt ?? combatant.initiative ?? 0;
	await combatant.update({ "system.readyRound": null, "system.readyAt": Number.isFinite(at) ? readyCount(own, at) : null });
	if (cancel && combatant.actor) {
		await rollSave(combatant.actor, "reflex", { dc: READY_CANCEL_DC, reason: t("spycraft.combat.readyCancelReason") });
	}
}

/* -------------------------------------------- */
/*  Regroup and Refresh                           */
/* -------------------------------------------- */

/**
 * Whether a character is free of conditions, as Regroup and Refresh need (p361), warning if not.
 * @param {Combatant} combatant
 * @returns {boolean}
 */
function unhindered(combatant) {
	if (freeOfConditions(combatant.actor?.statuses ?? [])) return true;
	warn("spycraft.combat.hasConditions", { name: combatant.name });
	return false;
}

/**
 * Regroup (p361): the whole round, free of conditions, for 5 + the Int
 * bonus to the count within the round's +10. Not while operating a drone (p294), without Simulator Jockey (p195).
 * @param {Combatant} combatant
 */
export async function regroupCombatant(combatant) {
	if (!unhindered(combatant)) return;
	// Operating a drone leaves no time to Regroup (p294), without Simulator Jockey (p195).
	const { regroupBarredByDrone } = await import("./drivers.js");
	const { vehicleAboard } = await import("./vehicle-qualities.js");
	const aboard = vehicleAboard(combatant.actor);
	if (aboard?.driver && regroupBarredByDrone(combatant.actor, aboard.vehicle)) {
		return warn("spycraft.drivers.droneRegroup", { name: combatant.name, vehicle: aboard.vehicle.name });
	}
	const intMod = combatant.actor?.system.attributes?.int?.mod ?? 0;
	await beginAction(combatant, "regroup", { fluid: { event: "regroup", value: regroupGain(intMod), source: `regroup-${combatant.combat?.round ?? 0}` } });
}

/**
 * Refresh (p361): the whole round, free of conditions. Unless the character
 * is attacked before their count next round, they may then spend 1 action
 * die to heal (offerRefresh).
 * @param {Combatant} combatant
 */
export async function refreshCombatant(combatant) {
	if (!unhindered(combatant)) return;
	const update = { "system.refreshRound": combatant.combat?.round ?? 0, "system.refreshSpoiled": false };
	if (!(await beginAction(combatant, "refresh", { update }))) return;
	await actionNote(combatant.actor, t("spycraft.combat.refreshing", { name: combatant.name }));
}

/**
 * At the count after a Refresh, post its card: spoiled by an attack, or a
 * button for the character to spend their die (p361). GM's client.
 * @param {Combatant} combatant
 * @param {{spoiled: boolean}} refresh
 */
export async function offerRefresh(combatant, { spoiled }) {
	const actor = combatant.actor;
	if (!actor) return;
	if (spoiled) return postNote(actor, t("spycraft.combat.refreshSpoiled", { name: combatant.name }));
	await postCard(actor, await renderCard("dice-note", { text: t("spycraft.combat.refreshReady", { name: combatant.name }) }), {
		flags: { [REFRESH_FLAG]: { actor: actor.uuid, kind: actor.system.damageKind ?? "special", used: false } }
	});
}

/** Refresh cards being marked used on this client, so two claims arriving together can't both win. */
const claiming = new Set();

/**
 * Mark a Refresh card used, by a user who may update it.
 * @param {ChatMessage} message
 * @returns {Promise<boolean>} False if it was used already.
 */
async function markRefreshUsed(message) {
	if (!message || flagState(message, REFRESH_FLAG)?.used || claiming.has(message.id)) return false;
	claiming.add(message.id);
	try {
		await message.update({ [`flags.${SYSTEM_ID}.${REFRESH_FLAG}.used`]: true });
	} finally {
		claiming.delete(message.id);
	}
	return true;
}

/**
 * Claim a Refresh card for its one roll, asking the active GM when this user
 * doesn't own the message: the GM's client posts it, so a player can't mark it.
 * @param {ChatMessage} message
 * @returns {Promise<boolean>}
 */
async function claimRefresh(message) {
	if (message.isOwner) return markRefreshUsed(message);
	return Boolean(await askActiveGm(REFRESH_QUERY, { messageId: message.id }));
}

/**
 * Hand a claimed Refresh card back, when its die couldn't be paid after all (M149).
 * @param {ChatMessage} message
 */
async function releaseRefresh(message) {
	if (message.isOwner) await message.update({ [`flags.${SYSTEM_ID}.${REFRESH_FLAG}.used`]: false });
	else await askActiveGm(REFRESH_QUERY, { messageId: message.id, release: true });
}

/**
 * The GM's side of claimRefresh: the asking user must own the character the card heals.
 * @param {{messageId: string}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function onRefreshQuery({ messageId, release = false }, { user }) {
	const message = game.messages.get(messageId);
	const state = flagState(message, REFRESH_FLAG);
	const actor = state && fromUuidSync(state.actor);
	if (!actor?.testUserPermission(user, "OWNER")) return false;
	if (release) {
		await message.update({ [`flags.${SYSTEM_ID}.${REFRESH_FLAG}.used`]: false });
		return true;
	}
	return markRefreshUsed(message);
}

/**
 * Spend the Refresh's die (p361): a standard character's damage this scene
 * drops by its roll; a special one gains it as vitality or recovers 2 wounds.
 * @param {ChatMessage} message
 * @param {"vitality"|"wounds"} choice
 */
async function spendRefresh(message, choice) {
	const state = flagState(message, REFRESH_FLAG);
	const actor = state && fromUuidSync(state.actor);
	if (!actor?.isOwner || state.used) return;
	// A Refresh gives one roll (p361): the card is claimed first, so a claim that fails or goes unanswered costs no die
	// (M149), and handed back if the die can't be paid.
	if (!(await claimRefresh(message))) return;
	const spent = await spendRollerDice(actor, 1);
	if (spent === false) return releaseRefresh(message);
	// An NPC's die is the GC's, which explodes on its lowest face too in a dramatic scene (p426).
	const roll = await rollRollerDice(actor, 1);
	const healing = refreshHealing({ kind: state.kind, die: roll.total, choice });
	const system = actor.system;
	if ("sceneDamage" in healing) await actor.update({ "system.sceneDamage": Math.max(0, (system.sceneDamage ?? 0) + healing.sceneDamage) });
	else if ("wounds" in healing) await actor.update(system.healthUpdate("wounds", Math.min(system.wounds.max, system.wounds.value + healing.wounds)));
	else await actor.update(system.healthUpdate("vitality", system.vitality.value + healing.vitality));
	await postNote(actor, t(`spycraft.combat.refreshed.${Object.keys(healing)[0]}`, { name: actor.name, amount: Math.abs(Object.values(healing)[0]) }), { rolls: [roll] });
}

/**
 * The Refresh card's buttons for the character's owner.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateRefresh(message, html) {
	const state = flagState(message, REFRESH_FLAG);
	const actor = state && !state.used ? fromUuidSync(state.actor) : null;
	if (!actor?.isOwner) return;
	const controls = state.kind === "standard"
		? [{ action: "vitality", icon: "fa-solid fa-heart", label: t("spycraft.combat.refreshDamage") }]
		: [
			{ action: "vitality", icon: "fa-solid fa-heart", label: t("spycraft.combat.refreshVitality") },
			{ action: "wounds", icon: "fa-solid fa-kit-medical", label: t("spycraft.combat.refreshWounds") }
		];
	appendControls(html, controls, "refreshAction", (button) => spendRefresh(game.messages.get(message.id) ?? message, button.dataset.refreshAction));
}

/* -------------------------------------------- */
/*  Joint Action                                 */
/* -------------------------------------------- */

/**
 * The combatants a character could bring into a Joint Action: others in the
 * fight on the same side, by their tokens' disposition.
 * @param {Combatant} combatant
 * @returns {Combatant[]}
 */
export function jointCandidates(combatant) {
	const side = dispositionSide(combatant.token?.disposition);
	return combatant.combat.combatants.filter((other) => other.id !== combatant.id && other.actor
		&& dispositionSide(other.token?.disposition) === side && !other.isDefeated);
}

/**
 * Joint Action (p360): a full action and a Tactics (Int) check, DC 10 per
 * teammate, with up to the Cha modifier + 1 of them. With success, next
 * round they all act on the character's count, in any order.
 * @param {Combatant} combatant
 * @param {Combatant[]} members
 */
export async function jointAction(combatant, members) {
	const actor = combatant.actor;
	const cha = actor?.system.attributes?.cha?.mod ?? 0;
	if (!members.length) return warn("spycraft.combat.jointNone");
	// An uncoordinated NPC group can't attempt one; a synchronized one has an easier DC (p453).
	const traits = new Set(actor?.system.traits ?? []);
	if (traits.has("uncoordinated")) return warn("spycraft.combat.jointUncoordinated", { name: actor.name });
	// Tactical Commander: once a combat, any number of teammates and no Tactics check (p72; M106), the player's choice.
	const command = await commandRule(actor);
	const useCommand = Boolean(command) && await confirm(command.name, t("spycraft.combat.jointCommandAsk", { name: command.name, count: members.length }));
	const plan = jointActionPlan({ members: members.length, cha, command: useCommand });
	if (!plan.allowed) return warn("spycraft.combat.jointTooMany", { count: plan.limit });
	if (!(await beginAction(combatant, "jointAction"))) return;
	if (!plan.check) {
		const { spendRuleUses, refundRuleUses } = await import("./feat-rules.js");
		const spent = await spendRuleUses(actor, [command]);
		const joint = { combat: combatant.combat.id, leader: combatant.id, members: members.map((member) => member.id), round: combatant.combat.round + 1 };
		// The use comes back when the GC couldn't record the Joint Action.
		if (!(await askOrRun(JOINT_COMMAND_QUERY, onJointCommandQuery, joint))) {
			await refundRuleUses(actor, spent);
			return;
		}
		await postNote(actor, t("spycraft.combat.jointCommanded", { name: actor.name, names: members.map((member) => member.name).join(", "), source: command.name }));
		return;
	}
	// A participant's feat may make it easier, to no less than 0 (Tactical Advantage, p177): the participants count,
	// not the whole side.
	const ease = Number(sideEffect(combatant, "jointActionEase", { merge: "max", members: [combatant, ...members] })) || 0;
	await rollQuickCheck(actor, {
		skill: "tactics", attribute: "int", tags: ["DSP", "HER", "LNG"], dc: Math.max(0, jointActionDc(members.length, { synchronized: traits.has("synchronized") }) - ease),
		// A Joint Action's error range is 1 wider, which comes with the action (Table 5.15, p354; M150; rollQuickCheck).
		action: "jointAction",
		reason: t("spycraft.combat.jointReason", { names: members.map((member) => member.name).join(", ") }),
		extra: {
			jointAction: {
				combat: combatant.combat.id, leader: combatant.id, members: members.map((member) => member.id), round: combatant.combat.round + 1
			}
		}
	});
}

/**
 * The leader's Tactical Commander use left this combat, if any (p72; M106): an effect rule `jointCommand` with uses.
 * @param {Actor} actor
 * @returns {Promise<object|null>}
 */
export async function commandRule(actor) {
	if (!actor) return null;
	const left = usesLeftFor(actor);
	return actorRules(actor).find((rule) => rule.kind === "effect" && rule.key === "jointCommand" && left(rule) > 0) ?? null;
}

/**
 * The GC's side of a Joint Action Tactical Commander leads (p72): it succeeds with no check, as a won card would, for
 * a leader the asking user owns.
 * @param {{combat: string, leader: string, members: string[], round: number}} jointAction
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function onJointCommandQuery(jointAction, { user } = {}) {
	if (!game.user.isGM) return false;
	const leader = game.combats.get(jointAction?.combat)?.combatants.get(jointAction?.leader)?.actor;
	if (!user || !leader?.testUserPermission(user, "OWNER")) return false;
	await syncJointAction({ jointAction }, true);
	return true;
}

/**
 * Keep a Joint Action's combatants in step with its card (GM's client).
 * @param {object} state
 * @param {boolean} [sure=false] It succeeds with no card (Tactical Commander, p72).
 */
async function syncJointAction(state, sure = false) {
	const { combat: combatId, leader, members, round } = state.jointAction;
	const combat = game.combats.get(combatId);
	if (!combat) return;
	const success = sure || cardOutcome(state).success === true;
	const updates = [leader, ...members].map((id) => combat.combatants.get(id)).filter(Boolean)
		.filter((member) => success ? member.system.jointLeader !== leader || member.system.jointRound !== round : member.system.jointLeader === leader)
		.map((member) => ({ _id: member.id, "system.jointLeader": success ? leader : "", "system.jointRound": success ? round : null }));
	if (updates.length) await combat.keepTurn(() => combat.updateEmbeddedDocuments("Combatant", updates, { turnEvents: false }));
}

/* -------------------------------------------- */
/*  Anticipate                                   */
/* -------------------------------------------- */

/**
 * Anticipate (p356): a half action and a Sense Motive (Wis) check against 10
 * + the user's target's base attack bonus. Success gives a dodge bonus
 * against that opponent's attacks for a round; a critical success also
 * shrinks their threat range; a critical failure leaves the character
 * flat-footed.
 * @param {Combatant} combatant
 */
export async function anticipateCombatant(combatant) {
	const [target] = currentTargets();
	if (!target) return warn("spycraft.combat.anticipateNoTarget");
	const actor = combatant.actor;
	if (!(await beginAction(combatant, "anticipate"))) return;
	const numbers = anticipate(actor.system.attributes?.wis?.mod ?? 0, target.actor.system.combat?.baseAttack ?? 0);
	await rollQuickCheck(actor, {
		// Aimed at the opponent, so its Vision tag counts the blinded penalties when they're out of sight (p103, p356; F-035).
		skill: "senseMotive", attribute: "wis", tags: ["VIS"], dc: numbers.dc, aimedAt: target.actor,
		reason: t("spycraft.combat.anticipateReason", { name: target.token.name }),
		extra: {
			anticipate: {
				combat: combatant.combat?.id ?? null, round: combatant.combat?.round ?? 0, combatant: combatant.id,
				opponent: target.actor.uuid, dodge: numbers.dodge, threatCut: numbers.threatCut
			}
		}
	});
}

/**
 * Keep an Anticipate's standing bonus in step with its card (GM's client).
 * A later Anticipate against the same opponent replaces the earlier one,
 * even if it's worse (p356). Once it has run out, changes to the card
 * don't bring it back.
 * @param {object} state
 */
async function syncAnticipate(state) {
	const link = state.anticipate;
	const combat = game.combats.get(link.combat);
	const combatant = combat?.combatants.get(link.combatant);
	if (!combatant) return;
	if (!anticipateStands({ taken: link.round ?? combat.round, round: combat.round, counted: combatant.system.counted })) return;
	const outcome = cardOutcome(state);
	const others = combatant.system.anticipated.filter((entry) => entry.opponent !== link.opponent);
	const entry = outcome.success === true ? { opponent: link.opponent, dodge: link.dodge, threatCut: outcome.critical ? link.threatCut : 0 } : null;
	const next = entry ? [...others, entry] : others;
	if (JSON.stringify(next) !== JSON.stringify(combatant.system.anticipated)) await combatant.update({ "system.anticipated": next });
	if (outcome.criticalFailure && combatant.actor) await addStatus(combatant.actor, "flatFooted");
}

/**
 * What a target's Anticipate does to an attacker's attack on them (p356).
 * @param {Actor} target
 * @param {Actor} attacker
 * @returns {{dodge: number, threatCut: number}}
 */
export function anticipatedBy(target, attacker) {
	const entry = combatantOf(target)?.system.anticipated.find((item) => item.opponent === attacker?.uuid);
	return { dodge: entry?.dodge ?? 0, threatCut: entry?.threatCut ?? 0 };
}

/* -------------------------------------------- */
/*  Diversion                                    */
/* -------------------------------------------- */

/**
 * Diversion (p358): a half action and an opposed check, the character's
 * Bluff (Dex) against the user's target's Sense Motive (Wis), both with the
 * Vision tag. A target already diverted this round can't be again.
 * @param {Combatant} combatant
 */
export async function divert(combatant) {
	// Fan Service: a Diversion against every opponent in mutual line of sight at once, as a full action (p205; M88).
	const { offerSweep } = await import("./sweeps.js");
	const swept = await offerSweep(combatant.actor, "diversion");
	if (swept) return divertAll(combatant, swept);
	const [target] = currentTargets();
	if (!target) return warn("spycraft.combat.divertNoTarget");
	const theirs = combatantOf(target.actor);
	const round = combatant.combat?.round ?? 0;
	if (theirs && theirs.system.divertedRound === round) return warn("spycraft.combat.divertedAlready", { name: target.token.name });
	// Each must see the other (p358): a player is refused, the GC warned (M150).
	const { outOfReach } = await import("./sweeps.js");
	if (outOfReach(combatant.actor, "diversion", target)) return;
	if (!(await beginAction(combatant, "diversion"))) return;
	const self = { uuid: combatant.actor.uuid, name: actorToken(combatant.actor)?.name ?? combatant.name };
	const { impressSwap } = await import("./maneuvers.js");
	const swap = await impressSwap(combatant.actor, "diversion");
	await postContest({
		kind: "diversion",
		round: 1,
		combatRound: round,
		sides: [
			{ key: "a", name: self.name, members: [self], ...(swap ? { swap } : {}) },
			{ key: "b", name: target.token.name, members: [{ uuid: target.actor.uuid, name: target.token.name }] }
		]
	});
}

/**
 * A Fan Service sweep of Diversions (p205; M88): a full action, one Bluff check against each opponent's own Sense
 * Motive, each on its own contest card (module/actions/contest.js postSweep).
 * @param {Combatant} combatant
 * @param {{opponents: {actor: Actor, token: TokenDocument}[], name: string}} swept From offerSweep.
 */
async function divertAll(combatant, { opponents, name }) {
	if (!(await beginAction(combatant, "diversion", { time: SWEEP_TIME }))) return;
	const self = { uuid: combatant.actor.uuid, name: actorToken(combatant.actor)?.name ?? combatant.name };
	const { impressSwap } = await import("./maneuvers.js");
	const swap = await impressSwap(combatant.actor, "diversion");
	await postSweep(self, opponents, { state: { kind: "diversion" }, name, combatRound: combatant.combat?.round ?? 0, swap });
}

/**
 * Resolve a Diversion (GM's client): the winner's critical, or the loser's
 * critical failure, makes it worse. A backfire gives the opponent +2 with their next attack on the diverter, until the
 * following round ends (p358), as a critical Feint's does (module/actions/maneuvers.js).
 * @param {ChatMessage} message
 * @param {object} state
 * @param {{winner: string, critical: boolean}} summary
 * @returns {Promise<object>}
 */
async function resolveDiversion(message, state, summary) {
	const [first, second] = state.sides;
	const diverter = fromUuidSync(first.members[0].uuid);
	const target = fromUuidSync(second.members[0].uuid);
	const lines = [t("spycraft.contest.won", { name: (summary.winner === first.key ? first : second).name })];
	if (summary.winner === first.key) {
		const roll = await new Roll(summary.critical ? DIVERSION.critical : DIVERSION.standard).evaluate();
		const combatant = combatantOf(target);
		if (combatant) {
			const fluid = combatant.combat?.started ? fluidUpdate(combatant, `diversion-${foundry.utils.randomID()}`, [{ event: "diversion", value: -roll.total }]) : null;
			await combatant.update({ "system.divertedRound": state.combatRound ?? combatant.combat?.round ?? 0, ...fluid });
		}
		lines.push(t("spycraft.combat.diverted", { name: second.name, amount: roll.total }));
	} else {
		if (diverter) await addStatus(diverter, "flatFooted");
		lines.push(t("spycraft.combat.divertFailed", { name: first.name }));
		if (summary.critical) {
			const { giveNextAttack } = await import("./maneuvers.js");
			await giveNextAttack(target, diverter, {
				source: `${message.id}-backfire`, ...DIVERSION.backfire, label: t("spycraft.combat.divertBackfireLabel")
			});
			lines.push(t("spycraft.combat.divertBackfired", { name: second.name, target: first.name, value: DIVERSION.backfire.value }));
		}
	}
	return { over: true, lines };
}

/* -------------------------------------------- */
/*  Group Initiative                             */
/* -------------------------------------------- */

/**
 * The GC's one Initiative check for a group of opponents (p325): one d20 and
 * the group's best bonus for them all, and each its own roll-off for ties.
 * @param {Combatant[]} group
 * @returns {Promise<{combatant: Combatant, roll: Roll, stacked: object, updates: object[], group: string[]}>}
 */
export async function rollGroupInitiativeCheck(group) {
	const bonus = groupInitiativeBonus(group.map((combatant) => initiativeBonus(combatant.actor).total));
	const roll = await new Roll("1d20").evaluate();
	const rollOffs = await Promise.all(group.map(() => new Roll("1d20").evaluate()));
	const stacked = stackModifiers([{ label: "initiative", value: bonus }]);
	return {
		combatant: group[0],
		roll,
		stacked,
		group: group.map((combatant) => combatant.id),
		// Opponents' counts are doubled in a dramatic scene (p426).
		updates: group.map((combatant, index) => ({ _id: combatant.id, initiative: initiativeCount(combatant, roll.total + bonus), "system.rollOff": rollOffs[index].total }))
	};
}

/**
 * The opponents a GC rolls group Initiative for: the fight's hostile
 * combatants, by their tokens, that no player owns and that haven't rolled,
 * as one group or by actor.
 * @param {Combat} combat
 * @param {"all"|"actor"} by
 * @returns {Combatant[][]}
 */
export function initiativeGroups(combat, by) {
	const opponents = combat.combatants.filter((combatant) => isOpponent(combatant) && !Number.isFinite(combatant.initiative));
	if (by === "all") return opponents.length ? [opponents] : [];
	return [...Map.groupBy(opponents, (combatant) => combatant.actorId ?? combatant.id).values()];
}

/* -------------------------------------------- */
/*  The GM's watch on cards                       */
/* -------------------------------------------- */

/**
 * The actors an attack card is aimed at, with whether each was hit.
 * @param {object} state
 * @returns {{uuid: string, hit: boolean}[]}
 */
function attackTargets(state) {
	const attack = state.attack;
	const outcome = cardOutcome(state);
	if (attack.targets?.length) {
		const hits = strafeHits(outcome.result, attack.targets, { gatling: attack.gatling });
		return attack.targets.map((entry, index) => ({ uuid: entry.uuid, hit: outcome.success === true && hits[index].hit }));
	}
	return attack.target ? [{ uuid: attack.target.uuid, hit: outcome.success === true }] : [];
}

/**
 * Whether an actor was flat-footed before a card was posted. A later change
 * to an old card, such as rolling its damage, mustn't end a flat-footed
 * status the target only gained since.
 * @param {Actor} actor
 * @param {ChatMessage} message
 * @returns {boolean}
 */
function flatFootedBefore(actor, message) {
	const posted = message._stats?.createdTime ?? Infinity;
	return actor.appliedEffects.some((effect) => effect.statuses.has("flatFooted") && (effect._stats?.createdTime ?? 0) <= posted);
}

/**
 * What an attack does to its targets beyond damage: a flat-footed target that's
 * hit stops being flat-footed (p344), and a new attack spoils a Refresh (p361).
 * Only a card just posted counts as an attack, so changes to one made before
 * the Refresh leave it be.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {boolean} created
 */
async function syncAttack(message, state, created) {
	for (const { uuid, hit } of attackTargets(state)) {
		const target = fromUuidSync(uuid);
		if (!target) continue;
		// Whack's subdual hit leaves the target flat-footed (p198).
		if (hit && !state.attack.keepFlatFooted && flatFootedBefore(target, message)) await removeStatuses(target, ["flatFooted"]);
		const combatant = created ? combatantOf(target) : null;
		if (combatant && combatant.system.refreshRound !== null && !combatant.system.refreshSpoiled) {
			await combatant.update({ "system.refreshSpoiled": true });
		}
	}
}

/**
 * A Joint Action falls apart when any attack or skill check made in it fails (p360): every involved character
 * loses the rest of their actions this round, and acts on their own count again after it. Active GM.
 * @param {object} state A check card's.
 */
async function failJointAction(state) {
	if (cardOutcome(state).success !== false) return;
	const combatant = combatantOf(fromUuidSync(state.actor ?? ""));
	const combat = combatant?.combat;
	const leader = combatant?.system.jointLeader;
	if (!combat?.started || !leader || combatant.system.jointRound !== combat.round) return;
	const involved = combat.combatants.filter((member) => member.system.jointLeader === leader && member.system.jointRound === combat.round);
	if (!involved.length) return;
	await combat.keepTurn(() => combat.updateEmbeddedDocuments("Combatant", involved.map((member) => ({
		_id: member.id, "system.jointLeader": "", "system.jointRound": null, "system.spent": Math.max(member.system.spent, combatantBudget(member).halves)
	})), { turnEvents: false }));
	await postNote(null, t("spycraft.combat.jointFailed", { names: involved.map((member) => member.name).join(", ") }), { flags: ofCombat(combat) });
}

/**
 * A feat's attack that leaves its maker flat-footed on a miss (All-Out Attack, Bullseye, p178, p182). Active GM.
 * @param {object} state
 */
async function missFlatFooted(state) {
	if (cardOutcome(state).success !== false) return;
	const actor = fromUuidSync(state.actor ?? "");
	if (actor && !actor.statuses.has("flatFooted")) await addStatus(actor, "flatFooted");
}

/** Whether an attack card's outcome changed since watchCards last kept its stance and hit passes in step. */
const attackOutcomeChanged = outcomeTracker();

/**
 * Keep what check cards set up in step with them, on the active GM's
 * client, which may change anyone's combatant.
 * @param {ChatMessage} message
 * @param {boolean} created The card was just posted.
 */
async function watchCards(message, created) {
	if (!game.user.isActiveGM) return;
	const state = cardState(message);
	if (!state) return;
	try {
		if (state.attack) await syncAttack(message, state, created);
		// A hit's dodge for 1 full round and an adjacent miss's cost to the count (p180, p187, p189). Each pass files what it
		// gives under the card, so they run again only when a boost turns the card's outcome around.
		// One that fails doesn't stop the other, and the card's next update runs both again.
		if (state.attack && attackOutcomeChanged(message, cardOutcome(state).success)) {
			const { syncStanceCard } = await import("./stance-moves.js");
			// Autofire Mastery's mark, Brawling Supremacy's unarmed hits and Backhand's bonus (p68, p182, p187).
			const { syncHitCard } = await import("./hit-triggers.js");
			let failed = false;
			for (const pass of [syncStanceCard, syncHitCard]) {
				try {
					await pass(message, state);
				} catch (error) {
					failed = true;
					console.error(error);
				}
			}
			if (failed) attackOutcomeChanged.forget(message);
		}
		if (state.missFlatFooted && created !== undefined) await missFlatFooted(state);
		if (state.jointAction) await syncJointAction(state);
		if (state.anticipate?.combat) await syncAnticipate(state);
		if (!state.save && !state.initiative && !state.knowledge) await failJointAction(state);
	} catch (error) {
		console.error(error);
	}
}

/**
 * Moving ends Brace (p356), and a target that moves more than 5 ft. in all
 * since it was aimed at loses the Aim trained on it, however many steps it
 * takes. Under gunmen both last through any move short of a Run, by the
 * character or by the target (p409); the target leaving line of sight is the
 * GC's call. GM's client, which may change anyone's combatant.
 * @param {TokenDocument} token
 * @param {object} movement
 * @param {object} operation
 */
async function onMoveToken(token, movement, operation) {
	if (!game.user.isActiveGM || !characterMoved(movement, operation)) return;
	const actor = token.actor;
	if (!actor) return;
	const feet = Math.max(0, Math.round(movement.passed?.distance ?? 0));
	const gunmen = activeCampaign().aimWhileMoving;
	// The mover's own combatant hasn't counted this move yet: its owner adds it after this hook.
	const own = combatantOf(actor);
	const ran = ranThisMove({ travelled: own?.combat?.started ? own.system.travelled : 0, feet, speed: actor.system.speed ?? 0 });
	if (actor.statuses.has("braced") && (!gunmen || ran)) await removeStatuses(actor, ["braced"]);
	if (!feet) return;
	if (gunmen && ran && own?.system.aimTarget) await own.update({ "system.aimTarget": "", "system.aimMoved": 0 }, { turnEvents: false });
	const allowed = token.parent?.grid?.distance ?? 5;
	for (const combat of game.combats) {
		const updates = combat.combatants.filter((combatant) => combatant.system.aimTarget === actor.uuid)
			.map((combatant) => {
				const moved = combatant.system.aimMoved + feet;
				const lost = gunmen ? ran : moved > allowed;
				return lost
					? { _id: combatant.id, "system.aimTarget": "", "system.aimMoved": 0 }
					: { _id: combatant.id, "system.aimMoved": moved };
			});
		if (updates.length) await combat.updateEmbeddedDocuments("Combatant", updates, { turnEvents: false });
	}
}

/* -------------------------------------------- */
/*  Dying, drink, fear and first aid             */
/* -------------------------------------------- */

/** Flag on the card that rolls a dying character's rounds outside combat. */
const DYING_FLAG = "dying";

/**
 * A dying special character's roll at the end of a round (p343): d% at or
 * under Con stabilizes them at 0 wounds, still unconscious; otherwise they
 * lose a wound. GM's client.
 * @param {Actor} actor
 * @returns {Promise<string|null>} A line for the round's summary, or null if they aren't dying.
 */
export async function rollDying(actor) {
	const system = actor.system;
	if (!actor.statuses.has("dying") || !system.wounds || !("damage" in system.wounds)) return null;
	const roll = await new Roll("1d100").evaluate();
	const con = system.attributes?.con?.value ?? 10;
	const name = actor.name;
	if (roll.total <= con) {
		await stabilize(actor, 0);
		return t("spycraft.combat.stabilized", { name, roll: roll.total, con });
	}
	await applyDamage(actor, { amounts: [1], types: ["lethal"], toWounds: true, ignoreDr: true, silent: true, reason: t("spycraft.conditions.dying") });
	return t("spycraft.combat.stillDying", { name, roll: roll.total, con });
}

/**
 * A character who starts dying outside a fight still rolls at the end of
 * each round (p343): the GM gets a card to roll each one with.
 * @param {ActiveEffect} effect
 */
async function onDying(effect) {
	const actor = effect.parent;
	if (!game.user.isActiveGM || !(actor instanceof Actor) || !effect.statuses.has("dying")) return;
	if (combatantOf(actor)?.combat?.started) return;
	await postCard(actor, await renderCard("dice-note", { text: t("spycraft.combat.dyingOutside", { name: actor.name }) }), {
		mode: "gm", flags: { [DYING_FLAG]: { actor: actor.uuid } }
	});
}

/**
 * An aim at someone who dies is over (F-040): every combatant aiming at them stops, as one whose target moves away
 * does (onMoveToken). Active GM only.
 * @param {ActiveEffect} effect
 */
async function onAimTargetDead(effect) {
	const actor = effect.parent;
	if (!game.user.isActiveGM || !(actor instanceof Actor) || !effect.statuses.has("dead")) return;
	for (const combat of game.combats) {
		const updates = combat.combatants.filter((combatant) => combatant.system.aimTarget === actor.uuid)
			.map((combatant) => ({ _id: combatant.id, "system.aimTarget": "", "system.aimMoved": 0 }));
		if (updates.length) await combat.updateEmbeddedDocuments("Combatant", updates, { turnEvents: false });
	}
}

/**
 * The dying card's button: roll the round, while the character is still dying and out of a fight.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateDying(message, html) {
	const state = flagState(message, DYING_FLAG);
	const actor = state && game.user.isGM ? fromUuidSync(state.actor) : null;
	if (!actor?.statuses.has("dying") || combatantOf(actor)?.combat?.started) return;
	appendControls(html, [{ action: "roll", icon: "fa-solid fa-heart-pulse", label: t("spycraft.combat.dyingRoll") }], "dyingAction", async () => {
		const line = await rollDying(actor);
		if (line) await postNote(actor, line, { mode: "gm" });
	});
}

/**
 * Drunk characters on their feet stagger 5 ft. in a random direction as each
 * round starts, by the Deviation Diagram; it doesn't count as their movement
 * (p343). A square someone stands in is skipped. GM's client.
 * @param {Combat} combat
 */
export async function driftDrunks(combat) {
	if (!game.user.isActiveGM || !canvas.ready || canvas.grid.isGridless) return;
	const size = canvas.grid.size;
	for (const combatant of combat.combatants) {
		const token = combatant.token;
		const actor = combatant.actor;
		if (!token || !actor?.statuses.has("drunk")) continue;
		// Only the viewed scene's squares can be read; the GC is told once (M149).
		if (offCanvas(token.parent)) continue;
		// Not when lying down, or held where they are (sprawled counts as that).
		if (actor.system.conditionEffects?.immobile || hasCondition(actor, "prone")) continue;
		const step = deviationStep((await new Roll("1d8").evaluate()).total, token.rotation ?? 0);
		const x = token.x + step.dx * size;
		const y = token.y + step.dy * size;
		// Every square the token would cover, so a bigger token doesn't stagger into anyone either.
		if (token.getOccupiedGridSpaceOffsets({ x, y }).some((space) => squareOccupied(space, { except: token }))) continue;
		await token.update({ x, y }, { [FORCED_MOVE]: "drift" });
	}
}

/**
 * A frightened character who can't flee becomes sickened (p343). Checked as
 * either condition comes. GM's client.
 * @param {ActiveEffect} effect
 */
async function onFear(effect) {
	const actor = effect.parent;
	if (!game.user.isActiveGM || !(actor instanceof Actor)) return;
	if (!hasCondition(actor, "frightened") || !actor.system.conditionEffects?.immobile) return;
	if (!actor.statuses.has("sickened")) await addStatus(actor, "sickened");
}

/**
 * A First Aid check of 20 or more stops the bleeding (p342): the character
 * it was aimed at, or the roller treating themselves. GM only.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function stopBleeding(message, state) {
	const patient = fromUuidSync(state.target?.uuid ?? state.actor);
	if (!patient) return warn("spycraft.check.gone");
	await removeStatuses(patient, ["bleeding"]);
	await commitCheckChange(message, { type: "stopBleeding" });
	await postNote(patient, t("spycraft.combat.bleedingStopped", { name: patient.name }));
}

/* -------------------------------------------- */
/*  The surprise round                            */
/* -------------------------------------------- */

/**
 * Set who acts in a fight's surprise round, before it starts (p325): the
 * members of the group that won the opposed team Blend/Stealth or Sneak/Hide
 * check, less any who couldn't take part in it. GM only.
 * @param {Combat} combat
 */
export async function setUpSurprise(combat) {
	if (!game.user.isGM || combat.started) return;
	const chosen = new Set(combat.surpriseList);
	const picked = await chooseMany({
		title: t("spycraft.combat.surpriseTitle"),
		icon: "fa-solid fa-user-ninja",
		hint: t("spycraft.combat.surpriseHint"),
		entries: combat.combatants.map((combatant) => ({ id: combatant.id, label: combatant.name, checked: chosen.has(combatant.id) })),
		ok: t("spycraft.combat.surpriseSave"),
		// One click for a side (M154).
		picks: ["opponents", "agents"].map((pick) => ({
			label: t(`spycraft.squad.surprisePicks.${pick}`),
			ids: surprisePick(combat.combatants.map((combatant) => ({
				id: combatant.id, side: isOpponent(combatant) ? -1 : 1, agent: combatant.actor?.type === "agent"
			})), pick)
		}))
	});
	if (picked) await combat.setSurpriseList([...picked]);
}

/* -------------------------------------------- */
/*  A full-action check split over two rounds    */
/* -------------------------------------------- */

/** Note flag: a full-action skill check started with the round's last half action (p326; M142). */
const SPLIT_FLAG = "splitCheck";

/** The query that marks a split check's note used, on the active GM's client. */
const SPLIT_QUERY = `${SYSTEM_ID}.splitCheckUsed`;

/**
 * A full-action skill check made with only a half action left (p326): the character may start it now and finish it
 * with the first half action of their next count, where it's rolled. Asked as the check is rolled; a yes spends the
 * half now and the next count's first half ahead (forfeitNextHalves), and posts a note whose button rolls the check
 * then. Attacks never come here, as checks; the surprise round's full action can't be split (p325).
 * @param {Actor} actor
 * @param {object} context The check's situation context.
 * @returns {Promise<{rolledInstead: ChatMessage}|null>}
 */
async function splitSituation(actor, context) {
	if (context.quick || context.preview || context.cardExtra?.[SPLIT_FLAG] || context.complexTask) return null;
	// With the budget dial off nobody sees the count this would ask from, so the GC rules on it (M188).
	if (!showsBudget()) return null;
	const combatant = combatantOf(actor);
	const combat = combatant?.combat;
	if (!combat?.started || combat.combatant?.id !== combatant.id || !combatant.isOwner) return null;
	// A feat that makes the check a half or free action leaves nothing to split (p36, p177).
	if (context.ruleEffects?.checkTimeHalf || context.ruleEffects?.checkTimeFree) return null;
	const row = findCheck(context.skill, context.check);
	const left = combatantBudget(combatant).halves - (combatant.system.spent ?? 0);
	if (!canSplit({ time: row?.time, left, surprise: Boolean(combat.isSurpriseRound), take: Number(context.form?.take) || 0 })) return null;
	const check = t(`spycraft.checks.${context.check}`);
	if (!(await confirm(t("spycraft.combat.split.title", { check }), t("spycraft.combat.split.ask", { name: actor.name, check })))) return null;
	await takeAction(actor, "half", { combatant });
	await forfeitNextHalves(actor, 1);
	const card = await postNote(actor, t("spycraft.combat.split.started", { name: actor.name, check }), {
		flags: { [SPLIT_FLAG]: { actor: actor.uuid, skill: context.skill, check: context.check, attribute: context.attribute, combat: combat.id, round: combat.round } }
	});
	return { rolledInstead: card };
}

/**
 * A split check waiting to be finished on this turn (p326): its note, unused, from an earlier round of this fight, for
 * the turn panel's reminder (M153).
 * @param {Combatant} combatant
 * @returns {ChatMessage|null}
 */
export function splitWaiting(combatant) {
	const combat = combatant?.combat;
	const uuid = combatant?.actor?.uuid;
	if (!combat?.started || !uuid) return null;
	return flaggedMessages(SPLIT_FLAG).findLast((message) => {
		const state = flagState(message, SPLIT_FLAG);
		return state && !state.used && state.actor === uuid && state.combat === combat.id && state.round < combat.round;
	}) ?? null;
}

/**
 * Finish a split check (p326): on the character's next count, its first half action (given up ahead), and roll it.
 * @param {ChatMessage} message
 */
async function finishSplitCheck(message) {
	const state = flagState(message, SPLIT_FLAG);
	const actor = state ? fromUuidSync(state.actor) : null;
	// A warning returns its notification, which is truthy: false, so the note isn't spent.
	if (!actor) {
		warn("spycraft.check.gone");
		return false;
	}
	const combatant = combatantOf(actor);
	const combat = combatant?.combat;
	// Its second half is the first of the character's next count: in the same fight, a later round, on their turn.
	const due = combat?.started && combat.id === state.combat && combat.round > state.round && combat.combatant?.id === combatant.id;
	if (combat?.id === state.combat && !due) {
		warn("spycraft.combat.split.notYet", { name: actor.name });
		return false;
	}
	// Spent only once it's rolled: a closed dialog leaves the button to try again (the button is disabled while it runs).
	return rollSkillCheck(actor, state.skill, { check: state.check, attribute: state.attribute, cardExtra: { [SPLIT_FLAG]: true } });
}

/** Called during init. */
export function registerCombatActions() {
	registerCheckSituation(ANY_CHECK, splitSituation);
	// A split check's note: its button, for the character's owners, until it's rolled.
	registerNoteAction({
		flag: SPLIT_FLAG, query: SPLIT_QUERY, owner: (state) => state.actor,
		button: { action: "finish", icon: "fa-solid fa-dice-d20", label: (state) => t("spycraft.combat.split.finish", { check: t(`spycraft.checks.${state.check}`) }) },
		run: finishSplitCheck
	});
	// A drunk character on their feet staggers 5 ft. somewhere as each round starts (p343).
	onRoundStart(driftDrunks);
	registerContestKind("diversion", {
		// A Fan Service sweep's cards name it, and its single roll is against them all (p205; M88).
		title: (state) => sweepTitle(state, t("spycraft.combat.diversionTitle")) ?? t("spycraft.combat.diversionTitle"),
		roller: (_state, side) => side.members[0]?.uuid ?? null,
		check: (state, side) => (side.key === "a"
			? {
				// A Diversion's error range is 1 wider, which comes with the action (Table 5.15, p354; M150; rollQuickCheck).
				skill: "bluff", attribute: "dex", tags: ["VIS"], action: "diversion", ...side.swap,
				reason: t("spycraft.combat.diversionReason", { name: state.sweepNames?.length ? state.sweepNames.join(", ") : state.sides[1].name })
			}
			: { skill: "senseMotive", attribute: "wis", tags: ["VIS"], reason: t("spycraft.combat.diversionResist", { name: state.sides[0].name }) }),
		resolve: resolveDiversion
	});
	registerCardAction("stopBleeding", {
		icon: "fa-solid fa-kit-medical",
		label: () => t("spycraft.combat.stopBleeding"),
		run: stopBleeding
	});
	CONFIG.queries[REFRESH_QUERY] = onRefreshQuery;
	CONFIG.queries[JOINT_COMMAND_QUERY] = onJointCommandQuery;
	CONFIG.queries[FORFEIT_QUERY] = answerForfeit;
	Hooks.on("createChatMessage", (message) => watchCards(message, true));
	Hooks.on("updateChatMessage", (message) => watchCards(message, false));
	Hooks.on("deleteChatMessage", (message, options, userId) => onCardDeleted(message, options, userId).catch((error) => console.error(error)));
	Hooks.on("renderChatMessageHTML", activateRefresh);
	Hooks.on("renderChatMessageHTML", activateDying);
	Hooks.on("moveToken", onMoveToken);
	Hooks.on("createActiveEffect", (effect) => {
		onDying(effect).catch((error) => console.error(error));
		onFear(effect).catch((error) => console.error(error));
		onAimTargetDead(effect).catch((error) => console.error(error));
	});
}

/* -------------------------------------------- */
/*  Terminal Situations (p352)                    */
/* -------------------------------------------- */

/**
 * A Terminal Situation (p352): outside combat, an opponent spends 1 action die and the helpless or vulnerable
 * victim falls unconscious, or drops to −9 wounds and is dying. The GC declares it, so may override the checks.
 * GM only.
 * @param {Actor} opponent
 * @param {Actor} victim
 * @param {"unconscious"|"dying"} outcome
 * @returns {Promise<boolean>}
 */
export async function terminalSituation(opponent, victim, outcome) {
	if (!game.user.isGM || !opponent || !victim || !TERMINAL.outcomes.includes(outcome)) return false;
	if (game.combat?.started) warn("spycraft.combat.terminalInCombat");
	if (!TERMINAL.victims.some((status) => hasCondition(victim, status))) warn("spycraft.combat.terminalNotHelpless", { name: victim.name });
	if ((await spendRollerDice(opponent, TERMINAL.dice)) === false) return false;
	if (outcome === "dying" && victim.system.wounds) await victim.update(victim.system.healthUpdate("wounds", TERMINAL.wounds));
	await addStatus(victim, outcome);
	await postNote(victim, t(`spycraft.combat.terminal.${outcome}`, { name: victim.name, by: opponent.name }));
	return true;
}
