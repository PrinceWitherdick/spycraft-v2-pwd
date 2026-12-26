import {
	cardAllows, cardState, recordCheckChange, registerCardAction, registerCardControls, registerCardFields, registerCardNotes, rolledFromDialog
} from "../chat/check-card.js";
import { postNote, showDice } from "../chat/cards.js";
import { registerTaskAmendment, registerTaskControls, registerTaskPart, requestTaskAmendment, taskProgressOf, taskState } from "../chat/task-card.js";
import { t, warn } from "../i18n.js";
import { actorRules, ruleWithUse, spendFor, usesLeftFor } from "./feat-rules.js";
import { confirm } from "./check.js";
import { refundRollerDice, rollRollerDice, spendRollerDice } from "./action-dice.js";
import { cutChallenges, notebookOpen } from "../rules/complex-tasks.js";
import { appliedNames, boxRef, ruleEffects, threatCutOffers } from "../rules/feat-rules.js";
import { wholeNumber } from "../rules/modifiers.js";
import { cardOutcome } from "../rules/check-card.js";
import { convincingDue, persistentLeft, persistentOpen } from "../rules/sure-success.js";
import { sameGame } from "../rules/tutorial-run.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * M79: sure successes and Complex Tasks, the Foundry side of module/rules/sure-success.js. A check card's lines for
 * what the abilities did to it:
 * - a failure that succeeds anyway, at the lowest grade, its result counted as the DC (All Over the World and its
 *   kin, p34, p38, p45–49, p74; module/rules/check-card.js cardOutcome);
 * - Long Con's set result, or in a conflict round's opposed check the other side's result + 1 to come (p70);
 * - Behind Closed Doors' 1 more Challenge, or 1 more Advantage in a Dramatic Conflict (p79);
 * - Cheat Death's button on a failed check or save, which sets its result to the DC + 1 (p83; M106).
 * And on the task card (module/chat/task-card.js registerTaskControls), Persistent's die (p32) and The Notebook's cut
 * (p35; M107), which the GC records on the task (registerTaskAmendment).
 * Contests and conflict rounds settle the opposed cases themselves (module/actions/contest.js,
 * module/actions/conflict/actions-check.js), Traceless lives on the task card, and Behind the Scenes on the Request
 * check (module/actions/gear.js).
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
 * What a check's rules put on its new card for this module's lines and buttons, on a check rolled from its dialog
 * (registerCardFields): a check skipped outright (Master Cracker and its kin; M108), Long Con's set result (p70), and
 * Shill's cheaper critical successes, taken from the card as its threat is activated (p70; M106), whose Complex Task's
 * uses count as the re-rolls' do.
 * @param {Actor} _actor
 * @param {object} _state
 * @param {import("../chat/check-card.js").CardFieldContext} context
 * @returns {{skipped?: string|true, declared?: true, threatCuts?: {ref: string, name: string, value: number}[]}}
 */
function sureFields(_actor, _state, context) {
	if (!rolledFromDialog(context)) return {};
	const { effects, applied } = context.featRules;
	const cuts = threatCutOffers(context.rules ?? [], { ...context.ruleContext, roll: "skill" }, { usesLeft: context.usesLeft });
	return {
		...(Number(effects.skipCheck) > 0 ? { skipped: appliedNames(applied, "skipCheck") || true } : {}),
		...(effects.declareResult ? { declared: true } : {}),
		...(cuts.length ? { threatCuts: cuts } : {})
	};
}

/**
 * A roller's Cheat Death rule with a use left (p83): an effect rule `cheatDeath`.
 * @param {Actor} actor
 * @returns {object|null}
 */
const cheatDeathRule = (actor) => ruleWithUse(actor, "cheatDeath");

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
	return spendFor(actor, rule, () => recordCheckChange(message, { type: "cheatDeath" }));
}

/**
 * The agents who might hold Convincing against a card: any but its roller, in the roller's own game, so the tutorial's
 * agents never spend theirs on a campaign's check, nor the campaign's on the tutorial's.
 * @param {object} state
 * @returns {Actor[]}
 */
function convincingAgents(state) {
	const roller = fromUuidSync(state.actor ?? "");
	return game.actors.filter((actor) => actor.type === "agent" && actor.uuid !== state.actor
		&& sameGame(actor.flags?.[SYSTEM_ID], roller?.flags?.[SYSTEM_ID]));
}

/**
 * The agent this user plays who may force a card's re-roll with Convincing (p36; M108): their own, not the roller,
 * holding a `convincing` rule with a use left. The GC, who owns every character, has none.
 * @param {object} state
 * @returns {{actor: Actor, rule: object}|null}
 */
function convincingHolder(state) {
	if (game.user.isGM) return null;
	for (const actor of convincingAgents(state).filter((agent) => agent.isOwner)) {
		const rule = ruleWithUse(actor, "convincing");
		if (rule) return { actor, rule };
	}
	return null;
}

/**
 * The agents a GC may force a hidden card's re-roll for with Convincing (p36; F-263): a passive or secret check, such as
 * a Notice check that might see through a disguise, goes to the GC alone, so its holder never sees a button. On such a
 * successful card the GC has one for each agent other than the roller holding a `convincing` rule with a use left, to
 * press when that agent's player says so.
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {{actor: Actor, rule: object}[]}
 */
function hiddenConvincingHolders(message, state) {
	if (!game.user.isGM || !(message.blind || message.whisper?.length)) return [];
	if (!convincingDue(state, cardOutcome(state))) return [];
	return convincingAgents(state).filter((actor) => actor.hasPlayerOwner)
		.flatMap((actor) => {
			const rule = ruleWithUse(actor, "convincing");
			return rule ? [{ actor, rule }] : [];
		});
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
	// The GC presses it on a card only they see, for the holder (hiddenConvincingHolders).
	const hidden = hiddenConvincingHolders(message, state).some((entry) => entry.actor === actor);
	if (!hidden && !cardAllows(message, state, "forceReroll")) return false;
	// Asked by the option's own name, not the ability it's picked under ("Use Masks?", F-263).
	const name = t("spycraft.sureSuccess.convincing.button");
	const roller = fromUuidSync(state.actor)?.name ?? "";
	if (!(await confirm(name, hidden ? t("spycraft.sureSuccess.convincing.askFor", { holder: actor.name, roller })
		: t("spycraft.sureSuccess.convincing.ask", { name, roller })))) return false;
	const dice = await spendRollerDice(actor, 1);
	if (dice === false) return false;
	const roll = await new Roll("1d20").evaluate();
	if (await spendFor(actor, rule, async () => {
		await showDice(roll, message);
		return recordCheckChange(message, { type: "forceReroll", natural: roll.total, by: rule.name });
	})) return true;
	await refundRollerDice(actor, dice);
	return false;
}

/* -------------------------------------------- */
/*  Persistent (p32)                             */
/* -------------------------------------------- */

/**
 * The holder of a Persistent change: the task's own character, holding Persistent, owned by the asking user.
 * @param {object} state The task's.
 * @param {{actor: string}} change
 * @param {User} user
 * @returns {Actor|null}
 */
function persistentHolder(state, change, user) {
	const holder = fromUuidSync(change?.actor ?? "");
	if (!holder || state.actor !== holder.uuid || !holder.system?.featEffects?.persistentTask) return null;
	return holder.testUserPermission(user, "OWNER") ? holder : null;
}

/**
 * Persistent (p32): before a Complex Task's first Challenge, its holder spends and rolls 1 action die, and may take 10
 * on that many of its Challenges without the time doubling. Once a task. The GC records the die on the task's card.
 * @param {ChatMessage} message The task card.
 * @returns {Promise<boolean>}
 */
async function usePersistent(message) {
	const state = taskState(message);
	const actor = fromUuidSync(state?.actor ?? "");
	if (!state || !actor?.isOwner || !actor.system?.featEffects?.persistentTask) return false;
	if (!persistentOpen(state, taskProgressOf(message).challenges)) {
		warn("spycraft.sureSuccess.persistentClosed");
		return false;
	}
	const spent = await spendRollerDice(actor, 1);
	if (spent === false) return false;
	const roll = await rollRollerDice(actor, 1);
	if (!(await requestTaskAmendment(message, { type: "persistent", actor: actor.uuid, count: roll.total }))) {
		await refundRollerDice(actor, spent);
		warn("spycraft.sureSuccess.persistentClosed");
		return false;
	}
	await postNote(actor, t("spycraft.sureSuccess.persistentRolled", { name: actor.name, count: roll.total, task: state.name || t("spycraft.complex.title") }), { rolls: [roll] });
	return true;
}

/** The GC records Persistent's die on the task while it's still before the first Challenge. */
const PERSISTENT_AMENDMENT = {
	allowed: (state, change, { progress, user }) => Boolean(persistentHolder(state, change, user)) && persistentOpen(state, progress.challenges),
	changes: (state, change) => {
		const holder = fromUuidSync(change.actor);
		return { persistent: { by: holder.uuid, name: holder.name, count: wholeNumber(change.count) } };
	}
};

/**
 * The task card's part for Persistent's die once it's rolled: its line, and the holder's Challenges taken as 10 while
 * the die lasts.
 * @type {import("../chat/task-card.js").TaskPart}
 */
const PERSISTENT_PART = {
	lines: (state, progress) => [{
		text: t("spycraft.sureSuccess.persistentLeft", {
			name: state.persistent.name ?? "", left: persistentLeft(state.persistent, progress?.persistentUsed), count: state.persistent.count
		})
	}],
	challenge: (state, progress, actor) => (state.persistent.by === actor?.uuid && persistentLeft(state.persistent, progress.persistentUsed) > 0
		? { persistent: true } : null)
};

/**
 * Persistent's button, for the task's own character holding it, before the first Challenge.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {Actor|null} roller
 * @returns {object[]}
 */
function persistentControls(message, state, roller) {
	if (state.team || !roller?.system?.featEffects?.persistentTask || !persistentOpen(state, state.progress?.challenges ?? 0)) return [];
	return [{ action: "persistent", icon: "fa-solid fa-hourglass-half", label: t("spycraft.sureSuccess.persistentButton"), run: () => usePersistent(message) }];
}

/* -------------------------------------------- */
/*  The Notebook (p35; M107)                     */
/* -------------------------------------------- */

/**
 * The Notebook a character may consult now (p35; M107): its cut, the starting action dice, while a use is left. With
 * several, the rule spent is the one whose cut the effect's merge keeps.
 * @param {Actor} actor
 * @returns {{count: number, rules: object[]}|null}
 */
function notebookOf(actor) {
	if (actor?.type !== "agent" || !actor.isOwner) return null;
	const rules = actorRules(actor).filter((rule) => rule.kind === "effect" && rule.key === "notebookCut");
	if (!rules.length) return null;
	// A rule with uses is always asked (module/rules/feat-rules.js splitRules), so every one with a use left is ticked.
	const { effects, applied } = ruleEffects(rules, "complexTask", {}, { usesLeft: usesLeftFor(actor), ticked: new Set(rules.map(boxRef)) });
	const count = wholeNumber(effects.notebookCut);
	const rule = applied.find((entry) => wholeNumber(entry.value) === count);
	return count && rule ? { count, rules: [rule] } : null;
}

/**
 * The holder of a Notebook change, owned by the asking user.
 * @param {{actor: string}} change
 * @param {User} user
 * @returns {Actor|null}
 */
function notebookHolder(change, user) {
	const holder = fromUuidSync(change?.actor ?? "");
	return holder?.testUserPermission(user, "OWNER") ? holder : null;
}

/**
 * The Notebook (p35; M107): as a full action, the holder cuts the task's remaining Challenges by their starting action
 * dice, and at 0 or fewer it's complete. Once a task; the GC records the cut on the card.
 * @param {ChatMessage} message The task card.
 * @param {Actor|null} actor
 * @returns {Promise<boolean>}
 */
async function useNotebook(message, actor) {
	const state = taskState(message);
	const notebook = actor ? notebookOf(actor) : null;
	if (!state || !notebook) return false;
	const progress = taskProgressOf(message);
	if (!notebookOpen(state, progress, actor.uuid)) {
		warn("spycraft.complex.notebookClosed");
		return false;
	}
	const done = await spendFor(actor, notebook.rules, () => requestTaskAmendment(message, { type: "notebook", actor: actor.uuid, count: notebook.count }),
		{ refused: "spycraft.complex.notebookClosed" });
	if (!done) return false;
	const { takeAction } = await import("./combat-actions.js");
	await takeAction(actor, "full");
	const after = cutChallenges(progress.remaining, notebook.count);
	await postNote(actor, t(after.complete ? "spycraft.complex.notebookDone" : "spycraft.complex.notebookUsed", {
		name: actor.name, count: notebook.count, left: after.remaining, task: state.name || t("spycraft.complex.title")
	}));
	return true;
}

/** The GC records The Notebook's cut while the task's still going, once for each holder. */
const NOTEBOOK_AMENDMENT = {
	allowed: (state, change, { progress, user }) => {
		const holder = notebookHolder(change, user);
		return Boolean(holder) && notebookOpen(state, progress, holder.uuid) && wholeNumber(change.count) > 0;
	},
	changes: (state, change) => {
		const holder = fromUuidSync(change.actor);
		return { cuts: [...(state.cuts ?? []), { by: holder.uuid, name: holder.name, count: wholeNumber(change.count) }] };
	}
};

/** The task card's part for The Notebook's cuts: a line for each. @type {import("../chat/task-card.js").TaskPart} */
const NOTEBOOK_PART = {
	lines: (state) => state.cuts.map((entry) => ({ text: t("spycraft.complex.notebookCut", { name: entry.name ?? "", count: entry.count }), tone: "good" }))
};

/**
 * The Notebook's button, for whoever rolls the task with a use left, once each a task.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {Actor|null} roller
 * @returns {object[]}
 */
function notebookControls(message, state, roller) {
	const notebook = roller && notebookOpen(state, state.progress, roller.uuid) ? notebookOf(roller) : null;
	if (!notebook) return [];
	return [{
		action: "notebook", icon: "fa-solid fa-book-open", label: t("spycraft.complex.notebookButton", { count: notebook.count }),
		run: () => useNotebook(message, roller)
	}];
}

/** Hook up the check card's lines and buttons, and the task card's. Called during init. */
export function registerSureSuccess() {
	registerCardNotes(sureNotes);
	// The card remembers a use was left as it was rolled; the button checks again when pressed.
	registerCardFields((actor) => (cheatDeathRule(actor) ? { cheatDeath: true } : {}));
	registerCardFields(sureFields);
	registerCardAction("cheatDeath", {
		icon: "fa-solid fa-skull-crossbones",
		label: () => t("spycraft.sureSuccess.cheatDeath.button"),
		run: cheatDeath
	});
	// Convincing's button, for the holder alone (p36; M108): where the card allows this user its forced re-roll, as the GC
	// checks when recording it (the change's `allowed`, module/rules/sure-success.js), and they play an agent holding it.
	// A control provider rather than a card action, since the button needs the holder, who isn't the roller.
	registerCardControls((message, state) => {
		// A card only the GC sees: a button for each holder, the GC's to press when the player asks (F-263).
		const hidden = hiddenConvincingHolders(message, state);
		if (hidden.length) {
			return hidden.map((holder, index) => ({
				action: `convincing-${index}`, icon: "fa-solid fa-masks-theater",
				label: t("spycraft.sureSuccess.convincing.buttonFor", { name: holder.actor.name }),
				run: () => convince(message, holder.actor, holder.rule)
			}));
		}
		if (!cardAllows(message, state, "forceReroll")) return [];
		const holder = convincingHolder(state);
		if (!holder) return [];
		return [{
			action: "convincing", icon: "fa-solid fa-masks-theater", label: t("spycraft.sureSuccess.convincing.button"),
			run: () => convince(message, holder.actor, holder.rule)
		}];
	});
	registerTaskControls(persistentControls);
	registerTaskControls(notebookControls);
	registerTaskAmendment("persistent", PERSISTENT_AMENDMENT);
	registerTaskAmendment("notebook", NOTEBOOK_AMENDMENT);
	registerTaskPart("persistent", PERSISTENT_PART);
	registerTaskPart("cuts", NOTEBOOK_PART);
}
