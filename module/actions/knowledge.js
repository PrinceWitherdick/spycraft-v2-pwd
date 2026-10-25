import { registerCardNotes } from "../chat/check-card.js";
import { t } from "../i18n.js";
import { resultTier, succeeded } from "../rules/check-card.js";
import { TASK_RETRY_MINUTES, knowledgeResult } from "../rules/knowledge.js";

/**
 * What a Knowledge check's card says its result brings (p101; module/rules/knowledge.js): the time to pass an
 * answer on, a critical success's extra questions, shortcut or increments, a critical failure's false information
 * or wrong turn, and whether it may be tried again. The check goes to the GC blind, so these lines are theirs.
 */

/**
 * The card's lines for a Knowledge check.
 * @param {object} state
 * @param {object} outcome cardOutcome(state).
 * @returns {string[]}
 */
function knowledgeNotes(state, outcome) {
	if (!state?.knowledge) return [];
	const kind = state.knowledgeKind ?? "question";
	const tier = resultTier(outcome);
	const result = knowledgeResult({ kind, tier, dice: tier === "criticalFailure" ? state.errorDice : outcome.criticalDice, dc: state.dc });
	const lines = [];
	if (result.relay === null) lines.push(t("spycraft.knowledge.relayFree"));
	else if (result.relay) lines.push(t("spycraft.knowledge.relay", { time: result.relay }));
	if (result.questions) lines.push(t("spycraft.knowledge.questions", { count: result.questions }));
	if (result.travel) lines.push(t("spycraft.knowledge.shortcut", { percent: result.travel }));
	if (result.increments) lines.push(t("spycraft.knowledge.increments", { count: result.increments }));
	if (result.falseInformation) lines.push(t("spycraft.knowledge.falseInformation", { penalty: result.falseInformation }));
	if (result.astray) lines.push(t(`spycraft.knowledge.astray.${kind}`));
	if (tier && !succeeded(tier)) {
		lines.push(result.retry === "never" ? t("spycraft.knowledge.noRetry") : t("spycraft.knowledge.retry", { minutes: TASK_RETRY_MINUTES }));
	}
	return lines;
}

/** Called during init. */
export function registerKnowledge() {
	registerCardNotes(knowledgeNotes);
}
