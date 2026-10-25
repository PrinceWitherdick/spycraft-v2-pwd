/**
 * Knowledge checks (p101): what a result brings. Table 2.6 sets the DC by how
 * obscure the question or how involved the task, and how long relaying the
 * answer to someone else takes. A critical success answers 1 more question a
 * die, or on a navigation takes 10% off the travel time a die (to 60% at
 * least, rounded up); other tasks gain 1 increment a die. A critical failure
 * gives false information, and each check that relies on it takes −2 a die,
 * or sends a task astray. A question is never retried; a task only with the
 * GC's leave, once every 5 minutes. Pure functions with no Foundry globals.
 */

import { succeeded } from "./check-card.js";

/** What a Knowledge check is for: a question answered, a route navigated, or another simple task. */
export const KNOWLEDGE_KINDS = Object.freeze(["question", "navigate", "task"]);

/**
 * Table 2.6: Knowledge Checks (p101), by DC: the time to relay the answer,
 * in full actions (a formula), or a free action.
 */
export const KNOWLEDGE_TABLE = Object.freeze([
	{ key: "common", dc: 10, relay: null },
	{ key: "uncommon", dc: 20, relay: "1" },
	{ key: "rare", dc: 30, relay: "1d4+1" },
	{ key: "obscure", dc: 40, relay: "2d4+2" },
	{ key: "lost", dc: 50, relay: "3d4+3" }
]);

/** A critical success's shortcut takes 10% off a die, to 60% at least (p101). */
export const SHORTCUT = Object.freeze({ step: 10, floor: 60 });

/** Each check relying on false information takes −2 a die (p101). */
export const FALSE_INFORMATION = -2;

/** A task-based check may be retried, with the GC's leave, once every 5 minutes (p101). */
export const TASK_RETRY_MINUTES = 5;

/**
 * Table 2.6's row for a DC: the highest whose DC it reaches, so a DC the GC set between rows reads the row below.
 * @param {number|null|undefined} dc
 * @returns {{key: string, dc: number, relay: string|null}|null} Null with no DC, or one under 10.
 */
export function knowledgeRow(dc) {
	if (!Number.isFinite(dc)) return null;
	return KNOWLEDGE_TABLE.findLast((row) => dc >= row.dc) ?? null;
}

/**
 * What a settled Knowledge check brings (p101).
 * @param {object} input
 * @param {string} [input.kind="question"] A KNOWLEDGE_KINDS key.
 * @param {"criticalSuccess"|"threat"|"success"|"failure"|"error"|"criticalFailure"|null} input.tier
 * @param {number} [input.dice=0] Dice spent activating the critical success or failure.
 * @param {number|null} [input.dc] For the relay time.
 * @returns {{relay: string|null|undefined, questions: number, travel: number|null, increments: number,
 *   falseInformation: number, astray: boolean, retry: "never"|"permission"}} `relay` is the formula in full actions,
 *   null for a free action, undefined when there's nothing to relay; `travel` the share of the usual time, in percent;
 *   `falseInformation` the modifier on checks that rely on it.
 */
export function knowledgeResult({ kind = "question", tier, dice = 0, dc = null }) {
	const type = KNOWLEDGE_KINDS.includes(kind) ? kind : "question";
	const spent = Math.max(0, Math.trunc(dice) || 0);
	const passed = succeeded(tier);
	const critical = tier === "criticalSuccess" ? Math.max(1, spent) : 0;
	const botched = tier === "criticalFailure" ? Math.max(1, spent) : 0;
	const row = knowledgeRow(dc);
	return {
		relay: type === "question" && passed && row ? row.relay : undefined,
		questions: type === "question" ? critical : 0,
		travel: type === "navigate" && critical ? Math.max(SHORTCUT.floor, 100 - SHORTCUT.step * critical) : null,
		increments: type === "task" ? critical : 0,
		falseInformation: type === "question" ? FALSE_INFORMATION * botched : 0,
		astray: type !== "question" && botched > 0,
		retry: type === "question" ? "never" : "permission"
	};
}
