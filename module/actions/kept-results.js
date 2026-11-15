import { registerCardFields, registerCardNotes } from "../chat/check-card.js";
import { checkName, t } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { KEPT_RESULTS, KEPT_SOURCES, keptResult } from "../rules/kept-results.js";
import { confirm, registerCheckSituation } from "./check.js";
import { missionCards, sceneCards } from "./check-fields.js";
import { tierOf } from "./check-results.js";

/**
 * Kept results in play (M116; module/rules/kept-results.js): a critical success with Awareness, Perception, Detect Lie,
 * a Resist check, Conceal Action, Hide or Tracking keeps its result, and the next checks of the kind while it lasts
 * post a card with that result and no die, from the dialog (rollSkillCheck) or without one (rollQuickCheck, as an
 * observer's Awareness or a target's Resist is made). Each of those checks' cards notes the world time it was rolled
 * at (`rolledAt`), which the minutes and hours are counted from. A Tracking result kept for 10 miles is confirmed.
 */

/**
 * An earlier card as keptResult reads it.
 * @param {object} state
 * @returns {import("../rules/kept-results.js").KeptCard}
 */
function keptCard(state) {
	const outcome = cardOutcome(state);
	return {
		// An opposed check has no DC of its own, so an activated critical success counts as one without it.
		key: `${state.skill}.${state.check}`, tier: tierOf(state) ?? (outcome.critical && !outcome.criticalFailure ? "criticalSuccess" : null),
		result: outcome.result, bonus: outcome.bonus,
		at: Number.isFinite(state.rolledAt) ? state.rolledAt : null,
		// A check rolled against someone without targeting them, such as an opposing Resist, names them `against`.
		target: state.target?.uuid ?? state.against ?? "",
		dice: state.threatDice ?? 0, moving: Boolean(state.apply?.moving), kept: Boolean(state.kept)
	};
}

/**
 * The situation of a check that may take a kept result (registerCheckSituation): the result, when one holds.
 * @param {string} name A KEPT_RESULTS key.
 */
function keptSituation(name) {
	const rule = KEPT_RESULTS[name];
	return async (actor, { aimedAt = null } = {}, key) => {
		const read = rule.period === "mission" ? missionCards : sceneCards;
		const cards = read(actor, (state) => rule.from.includes(`${state.skill}.${state.check}`)).map(keptCard);
		const target = aimedAt && aimedAt !== actor ? aimedAt.uuid : "";
		const kept = keptResult(name, cards, { at: game.time.worldTime, target });
		if (!kept) return null;
		const data = { name: actor.name, check: checkName(key), result: kept.result, miles: kept.miles ?? 0 };
		// A Tracking result lasts the next 10 miles of the trail, which only the player can tell (p170).
		if (kept.miles && !(await confirm(t("spycraft.kept.title", data), t("spycraft.kept.miles", data)))) return null;
		return {
			kept: { result: kept.result, at: kept.at, ...(Number.isFinite(kept.until) ? { until: kept.until } : {}) },
			reason: t("spycraft.kept.line", data)
		};
	};
}

/**
 * The kept card's line.
 * @param {object} state
 * @returns {string[]}
 */
function keptNotes(state) {
	return state?.kept ? [t("spycraft.kept.note", { result: state.kept.result })] : [];
}

/** Called during init. */
export function registerKeptResults() {
	// Before the lingering bars (order -2): a kept result is made without a roll, so nothing lingering reaches it.
	for (const [name, rule] of Object.entries(KEPT_RESULTS)) {
		for (const key of rule.checks) registerCheckSituation(key, keptSituation(name), { quick: true, order: -3 });
	}
	registerCardFields((actor, state) => (KEPT_SOURCES.includes(`${state.skill}.${state.check}`) ? { rolledAt: game.time.worldTime } : {}));
	registerCardNotes(keptNotes);
}
