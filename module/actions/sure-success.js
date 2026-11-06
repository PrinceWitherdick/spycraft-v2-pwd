import { registerCardNotes } from "../chat/check-card.js";
import { t } from "../i18n.js";

/**
 * M79: sure successes and Complex Tasks, the Foundry side of module/rules/sure-success.js. A check card's lines for
 * what the abilities did to it:
 * - a failure that succeeds anyway, at the lowest grade, its result counted as the DC (All Over the World and its
 *   kin, p34, p38, p45–49, p74; module/rules/check-card.js cardOutcome);
 * - Long Con's set result, or in a conflict round's opposed check the other side's result + 1 to come (p70);
 * - Behind Closed Doors' 1 more Challenge, or 1 more Advantage in a Dramatic Conflict (p79).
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
	if (state?.declared) {
		lines.push(state.dc == null ? t("spycraft.sureSuccess.declaredLater") : t("spycraft.sureSuccess.declared", { result: outcome?.result ?? "" }));
	}
	if (state?.challengeBonus && state.complexTask) lines.push(t("spycraft.sureSuccess.challengeBonus", { count: state.challengeBonus }));
	if (state?.moreAdvantages && state.conflict) lines.push(t("spycraft.sureSuccess.moreAdvantages", { count: state.moreAdvantages }));
	return lines;
}

/** Hook up the card's lines. Called during init. */
export function registerSureSuccess() {
	registerCardNotes(sureNotes);
}
