import { cardState, recordCheckChange, registerCardAction, registerCardControls, registerCardFields, registerCardNotes } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { actorRules, refundRuleUses, spendRuleUses, usesLeftFor } from "./feat-rules.js";
import { confirm } from "./check.js";
import { refundRollerDice, spendRollerDice } from "./action-dice.js";
import { cardOutcome } from "../rules/check-card.js";
import { convincingDue } from "../rules/sure-success.js";

/**
 * M79: sure successes and Complex Tasks, the Foundry side of module/rules/sure-success.js. A check card's lines for
 * what the abilities did to it:
 * - a failure that succeeds anyway, at the lowest grade, its result counted as the DC (All Over the World and its
 *   kin, p34, p38, p45–49, p74; module/rules/check-card.js cardOutcome);
 * - Long Con's set result, or in a conflict round's opposed check the other side's result + 1 to come (p70);
 * - Behind Closed Doors' 1 more Challenge, or 1 more Advantage in a Dramatic Conflict (p79);
 * - Cheat Death's button on a failed check or save, which sets its result to the DC + 1 (p83; M106).
 * Contests and conflict rounds settle the opposed cases themselves (module/actions/contest.js,
 * module/actions/conflict/actions-check.js), Persistent and Traceless live on the task card
 * (module/chat/task-card.js), and Behind the Scenes on the Request check (module/actions/gear.js).
 */

/**
 * The lines for a check card.
 * @param {object} state
 * @param {object} outcome
 * @returns {string[]}
 */
function sureNotes(state, outcome) {
	const lines = [];
	// A whack says so itself (module/actions/workshop.js; M84).
	if (outcome?.rescued && !outcome.whacked) lines.push(t("spycraft.sureSuccess.rescued", { dc: outcome.result, rolled: outcome.rolled }));
	// A check skipped outright, its result the DC (Master Cracker and its kin; M108).
	if (state?.skipped) lines.push(t("spycraft.sureSuccess.skip.done", { name: typeof state.skipped === "string" ? state.skipped : "", dc: outcome?.result ?? "" }));
	// Convincing's forced re-roll (p36; M108).
	if (state?.forcedReroll) lines.push(t("spycraft.sureSuccess.convincing.done", { name: state.forcedReroll.by, natural: state.forcedReroll.natural }));
	if (state?.cheatedDeath) lines.push(t("spycraft.sureSuccess.cheatDeath.done", { result: outcome?.result ?? "" }));
	else if (state?.declared) {
		lines.push(state.dc == null ? t("spycraft.sureSuccess.declaredLater") : t("spycraft.sureSuccess.declared", { result: outcome?.result ?? "" }));
	}
	// Shill's cheaper critical success (p70; M106).
	if (state?.threatCut) lines.push(t("spycraft.check.threatCutDone", { name: state.threatCut }));
	if (state?.challengeBonus && state.complexTask) lines.push(t("spycraft.sureSuccess.challengeBonus", { count: state.challengeBonus }));
	if (state?.moreAdvantages && state.conflict) lines.push(t("spycraft.sureSuccess.moreAdvantages", { count: state.moreAdvantages }));
	return lines;
}

/**
 * A roller's Cheat Death rule with a use left (p83): an effect rule `cheatDeath`.
 * @param {Actor} actor
 * @returns {object|null}
 */
function cheatDeathRule(actor) {
	if (!actor) return null;
	const left = usesLeftFor(actor);
	return actorRules(actor).find((rule) => rule.kind === "effect" && rule.key === "cheatDeath" && left(rule) > 0) ?? null;
}

/**
 * Cheat Death (p83): the player confirms the failure would mean their death or the mission's failure, which only they
 * and the GC can judge; the use is spent and the card's result becomes the DC + 1.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {Promise<boolean>}
 */
async function cheatDeath(message, state) {
	const actor = fromUuidSync(state.actor);
	if (!actor?.isOwner) return false;
	const rule = cheatDeathRule(actor);
	if (!rule) {
		warn("spycraft.featRules.noUses", { name: t("spycraft.sureSuccess.cheatDeath.name") });
		return false;
	}
	if (!(await confirm(rule.name, t("spycraft.sureSuccess.cheatDeath.ask", { name: rule.name, dc: state.dc })))) return false;
	const spent = await spendRuleUses(actor, [rule]);
	if (await recordCheckChange(message, { type: "cheatDeath" })) return true;
	await refundRuleUses(actor, spent);
	warn("spycraft.check.changeRefused");
	return false;
}

/**
 * The agent this user plays who may force a card's re-roll with Convincing (p36; M108): their own, not the roller,
 * holding a `convincing` rule with a use left. The GC, who owns every character, has none.
 * @param {object} state
 * @returns {{actor: Actor, rule: object}|null}
 */
function convincingHolder(state) {
	if (game.user.isGM) return null;
	const agents = game.actors.filter((actor) => actor.type === "agent" && actor.isOwner && actor.uuid !== state.actor);
	for (const actor of agents) {
		const left = usesLeftFor(actor);
		const rule = actorRules(actor).find((entry) => entry.kind === "effect" && entry.key === "convincing" && left(entry) > 0);
		if (rule) return { actor, rule };
	}
	return null;
}

/**
 * Convincing (p36): 1 action die and the use spent, the check is rolled again. Whether it would see through the
 * holder's disguise or cover is the player's to judge, so they confirm it.
 * @param {ChatMessage} message
 * @param {Actor} actor The holder.
 * @param {object} rule
 * @returns {Promise<boolean>}
 */
async function convince(message, actor, rule) {
	const state = cardState(message);
	if (!state || !convincingDue(state, cardOutcome(state))) return false;
	if (!(await confirm(rule.name, t("spycraft.sureSuccess.convincing.ask", { name: rule.name, roller: fromUuidSync(state.actor)?.name ?? "" })))) return false;
	const dice = await spendRollerDice(actor, 1);
	if (dice === false) return false;
	const spent = await spendRuleUses(actor, [rule]);
	const roll = await new Roll("1d20").evaluate();
	if (await recordCheckChange(message, { type: "forceReroll", natural: roll.total, by: rule.name })) return true;
	await refundRuleUses(actor, spent);
	await refundRollerDice(actor, dice);
	warn("spycraft.check.changeRefused");
	return false;
}

/** Hook up the card's lines and Cheat Death's button. Called during init. */
export function registerSureSuccess() {
	registerCardNotes(sureNotes);
	// The card remembers a use was left as it was rolled; the button checks again when pressed.
	registerCardFields((actor) => (cheatDeathRule(actor) ? { cheatDeath: true } : {}));
	registerCardAction("cheatDeath", {
		icon: "fa-solid fa-skull-crossbones",
		label: () => t("spycraft.sureSuccess.cheatDeath.button"),
		run: cheatDeath
	});
	// Convincing's button, for the holder alone (p36; M108).
	registerCardControls((message, state) => {
		if (!message.isContentVisible || !convincingDue(state, cardOutcome(state))) return [];
		const holder = convincingHolder(state);
		if (!holder) return [];
		return [{
			action: "convincing", icon: "fa-solid fa-masks-theater", label: t("spycraft.sureSuccess.convincing.button"),
			run: () => convince(message, holder.actor, holder.rule)
		}];
	});
}
