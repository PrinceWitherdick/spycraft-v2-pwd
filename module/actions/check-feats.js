import { t, warn } from "../i18n.js";
import { showDice } from "../chat/cards.js";
import {
	CHECK_FLAG, cardState, commitCheckChange, recordCheckChange, registerCardControls, registerCardFields, registerCardNotes, rolledFromDialog
} from "../chat/check-card.js";
import { cardOutcome } from "../rules/check-card.js";
import { SYSTEM_ID } from "../system-id.js";
import { giveRollerDice, refundRollerDice, rollActionDice, rollRollerDice, rollerDice, spendRollerDice } from "./action-dice.js";
import { rollRules, rollerContext, targetContext } from "./feat-rules.js";
import { perceivesActor } from "./senses.js";

/**
 * What feats and class abilities do to a check card once it's posted (M44; the pure part is
 * module/rules/check-feats.js): the line naming both rolls of a check rolled twice, …I Know What I'm Doing's bonus die
 * rolled into the result, School of Hard Knocks' action die when an opponent activates the roller's error, and
 * Generous' boost with a teammate's own die.
 */

/**
 * The card lines: both rolls of a check rolled twice (Eye for Detail, p73).
 * @param {object} state
 * @returns {string[]}
 */
function checkFeatNotes(state) {
	const twice = state.rolledTwice;
	if (!twice) return [];
	return [twice.by ? t("spycraft.check.rolledTwiceBy", { kept: twice.kept, other: twice.other, name: twice.by }) : t("spycraft.check.rolledTwice", { kept: twice.kept, other: twice.other })];
}

/**
 * Roll a card's bonus action die into its result (…I Know What I'm Doing's d10, which must boost the check, p83), on
 * the client of whoever posted it. It counts as a boost, with the roller's action die bonus and doubling.
 * @param {ChatMessage} message
 * @param {object} _options
 * @param {string} userId
 */
async function rollFreeBoost(message, _options, userId) {
	if (userId !== game.user.id) return;
	const state = cardState(message);
	if (!state?.freeBoost || state.attack) return;
	const actor = fromUuidSync(state.actor ?? "");
	if (!actor) return;
	const { bonus, explode } = rollerDice(actor);
	const roll = await rollActionDice({ count: 1, die: state.freeBoost, bonus, explode, perDie: state.perDie ?? 1 });
	await showDice(roll, message);
	await commitCheckChange(message, { type: "boost", total: roll.total });
}

/**
 * Give the roller their action dice when an opponent first activates their error (School of Hard Knocks, p83), on
 * the active GC's client, once a card.
 * @param {ChatMessage} message
 * @param {object} changed
 */
async function rewardError(message, changed) {
	if (game.user !== game.users.activeGM) return;
	if (!foundry.utils.hasProperty(changed, `flags.${SYSTEM_ID}.${CHECK_FLAG}.errorDice`)) return;
	const state = cardState(message);
	if (!(state?.errorDice > 0) || state.errorRewarded) return;
	const actor = fromUuidSync(state.actor ?? "");
	const dice = Number(actor?.system?.featEffects?.errorDie) || 0;
	if (!dice || actor.type !== "agent") return;
	await message.update({ [`flags.${SYSTEM_ID}.${CHECK_FLAG}.errorRewarded`]: true });
	await giveRollerDice(actor, dice);
	ui.notifications.info(t("spycraft.featRules.errorDie", { name: actor.name, count: dice }));
}

/**
 * The teammate whose Generous may boost a roller's roll with one of their own action dice (p41; M148): the user's agent,
 * holding it, on another agent's roll, while the roller can see or hear them (module/actions/senses.js; M75). Asked by
 * the buttons on check and damage cards, and again on the client that saves the boost. Null when there's none.
 * @param {Actor|null|undefined} roller Whose roll it is.
 * @param {User} [user] The user who would boost it.
 * @returns {Actor|null}
 */
export function generousHelper(roller, user = game.user) {
	const helper = user?.character;
	if (!helper || helper.type !== "agent" || !helper.testUserPermission(user, "OWNER")) return null;
	if (!roller || roller === helper || roller.type !== "agent") return null;
	return helper.system?.featEffects?.boostOthers && perceivesActor(roller, helper) ? helper : null;
}

/**
 * Spend and roll one of a teammate's dice (Generous, p41), with their own action die bonus, never the roller's, and
 * save it to a card; the die is handed back if the card refuses it (someone else got there first, say).
 * @param {Actor} helper
 * @param {ChatMessage} message The card, which shows the die.
 * @param {(total: number) => Promise<unknown>} save Saves the die's total to the card; truthy when saved.
 * @returns {Promise<boolean>} Whether it was saved.
 */
export async function spendHelperDie(helper, message, save) {
	const spent = await spendRollerDice(helper, 1);
	if (spent === false) return false;
	const roll = await rollRollerDice(helper, 1);
	await showDice(roll, message);
	if (await save(roll.total)) return true;
	warn("spycraft.check.changeRefused");
	await refundRollerDice(helper, spent);
	return false;
}

/**
 * The button that lets a teammate boost a roll with one of their own action dice (Generous, p41; generousHelper): on a
 * card the user can see that may still be boosted and that no Pointman has boosted yet (once a roll, however many there
 * are; M148).
 * @param {ChatMessage} message
 * @param {object} state
 * @returns {object[]}
 */
function generousControls(message, state) {
	const helper = generousHelper(fromUuidSync(state?.actor ?? ""));
	if (!helper || !message.isContentVisible) return [];
	if ((state.helpers ?? []).length || !cardOutcome(state).canBoost) return [];
	return [{
		action: "generous",
		icon: "fa-solid fa-hand-holding-heart",
		label: t("spycraft.featRules.generous", { name: helper.name, die: rollerDice(helper).die }),
		run: () => spendHelperDie(helper, message, (total) => recordCheckChange(message, { type: "boost", total, helper: helper.uuid }))
	}];
}

/**
 * What a character's rules add to the Challenges a Complex Task with a check needs (Forensic Genius' −2, All the Right
 * Answers, Tracking Mastery, p73, p209, p211): only rules that certainly apply, since the GC posts the task.
 * @param {Actor|null} actor
 * @param {{skill: string, check?: string|null, attribute?: string, subject?: Actor|null}} task `subject`: whose actions it examines.
 * @returns {number}
 */
export function taskChallengeShift(actor, { skill, check = null, attribute, subject = null }) {
	if (!actor?.system?.skills) return 0;
	// The character whose actions it examines is the check's target: Long Con cuts the Challenges against someone the Con
	// Artist has seduced (p70; M111). Its `complexTask` is "start", which no check made for a task is.
	const target = subject && subject !== actor ? { target: targetContext(subject, actor) } : {};
	const rules = rollRules(actor, "skill", { ...rollerContext(actor), skill, check: check ?? "", attribute, tags: [], complexTask: "start", ...target },
		{ scope: "check" });
	return Number(rules.effects.taskChallenges) || 0;
}

/** Called during init. */
export function registerCheckFeats() {
	// …I Know What I'm Doing's bonus d10 on a check rolled from its dialog, rolled into the result as the card posts (p83).
	registerCardFields((_actor, _state, context) => (rolledFromDialog(context) && context.featRules.effects.freeBoost
		? { freeBoost: context.featRules.effects.freeBoost } : {}));
	registerCardNotes(checkFeatNotes);
	registerCardControls(generousControls);
	Hooks.on("createChatMessage", rollFreeBoost);
	Hooks.on("updateChatMessage", rewardError);
}
