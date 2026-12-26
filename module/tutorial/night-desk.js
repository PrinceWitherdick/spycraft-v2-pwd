import { t } from "../i18n.js";

/**
 * *The Night Desk*, the tutorial's mission (M214, docs/plans/m213-m215-tutorial.md §3), as the coach's script: chapters
 * and steps, what each waits for and what it points at. Its words are in languages/en.json under
 * `spycraft.tutorial.nightDesk`, and the format is module/rules/tutorial.js's. Page numbers are PDF pages (printed + 2).
 *
 * `point.at` goes by what a button does (its data attributes), not by how it looks, so restyling a window leaves the
 * ring where it was. Where one press opens a dialog, the dialog's own button comes after it in the list.
 */

/** The OK button of whichever roll dialog is open. */
export const OK = Object.freeze({ app: "dialog", at: "[data-action=ok]" });

export const sheet = (at) => ({ app: "sheet", at });
export const skill = (key) => sheet(`[data-action=rollSkill][data-skill=${key}]`);
export const card = (app, action) => ({ app, at: `[data-check-action=${action}]` });
const apply = (app) => ({ app, at: "[data-damage-action=apply]" });

const climb = { skill: "athletics", check: "climb" };
const hide = { skill: "sneak", check: "hide" };
const lie = { skill: "bluff", check: "deception" };

/** @type {import("../rules/tutorial.js").Script} */
export const NIGHT_DESK = Object.freeze({
	id: "nightDesk",
	chapters: [
		{ id: "briefing", steps: [
			{ id: "welcome", seat: "both" },
			{ id: "open-briefing", seat: "both", point: { app: "briefing" }, open: "briefing", until: { signal: "open", app: "briefing" } },
			{ id: "read-briefing", seat: "both", point: { app: "briefing" }, until: { signal: "close", app: "briefing" } },
			{ id: "open-sheet", seat: "agent", point: { app: "agentToken" }, open: "sheet", until: { signal: "open", app: "sheet" } },
			{ id: "find-skill", seat: "agent", page: 89, point: skill("athletics"), open: "sheet" },
			{ id: "the-roll", seat: "both", page: 90 },
			{ id: "dice", seat: "agent", page: 63, point: sheet('[name="system.actionDice.value"]'), open: "sheet" }
		] },

		{ id: "wall", steps: [
			{ id: "ledge", seat: "agent", page: 115, point: { app: "agentToken" } },
			{ id: "ask", seat: "gc", page: 90, point: { app: "rollRequest", at: "button[type=submit]" }, open: "rollRequest", until: { signal: "request", target: "agent", ...climb, dc: 20 } },
			{
				id: "climb", seat: "agent", page: 115, point: [{ app: "request", at: "[data-request-action=roll]" }, OK],
				// Without a DC a roll neither makes it nor falls short, so it isn't the one waited for.
				until: { signal: "check", who: "agent", ...climb, outcome: ["success", "failure"] },
				next: { success: "made-it", failure: "boost", otherwise: "over" }
			},
			{
				// A boost that still falls short leaves the card up, to boost again. Skip is the way out.
				id: "boost", seat: "agent", page: 63, point: [card("agentCard", "boost"), OK],
				until: { signal: "boost", who: "agent", ...climb, outcome: "success" }, next: { success: "over", otherwise: "short" }
			},
			{ id: "made-it", seat: "agent", page: 63, point: card("agentCard", "boost"), next: "over" },
			{ id: "over", seat: "both", stage: "over", next: "end" },
			{ id: "short", seat: "both", page: 115, stage: "round", next: "end" }
		] },

		{ id: "hall", steps: [
			{ id: "target-guard", seat: "agent", stage: "hall", point: { app: "guardToken" }, until: { signal: "target", who: "guard" } },
			{ id: "hide", seat: "agent", page: 163, when: { step: "short", not: "done" }, point: [skill("sneak"), OK], open: "sheet", until: { signal: "check", who: "agent", ...hide } },
			{ id: "hide-heard", seat: "agent", page: 163, when: { step: "short", outcome: "done" }, point: [skill("sneak"), OK], open: "sheet", until: { signal: "check", who: "agent", ...hide } },
			{
				id: "guard-notice", seat: "gc", page: 163, point: card("agentCard", "applyResult"), until: { signal: "settled", who: "agent", ...hide },
				next: { success: "unseen", failure: "seen", otherwise: "unseen" }
			},
			{ id: "unseen", seat: "both", next: "target-porter" },
			{ id: "seen", seat: "both" },
			{ id: "target-porter", seat: "agent", stage: "porter", point: { app: "porterToken" }, until: { signal: "target", who: "porter" } },
			{ id: "lie", seat: "agent", page: 122, point: [skill("bluff"), OK], open: "sheet", until: { signal: "check", who: "agent", ...lie } },
			{ id: "secret", seat: "agent", page: 91, point: { app: "agentCard" } },
			{
				id: "porter-answer", seat: "gc", page: 122, point: { app: "agentCard", at: "[data-card-extra=oppose]" }, until: { signal: "settled", who: "agent", ...lie },
				next: { success: "believed", failure: "doubted", otherwise: "believed" }
			},
			{ id: "believed", seat: "both", next: "end" },
			{ id: "doubted", seat: "both" }
		] },

		{
			id: "desk",
			jumps: [
				{ on: { signal: "down", who: "guard" }, to: "end-fight" },
				{ on: { signal: "down", who: "agent" }, to: "dropped" },
				{ on: { signal: "fightEnd" }, to: "over-now" }
			],
			steps: [
				{ id: "guard-comes", seat: "both", page: 325, stage: "desk", fight: true, point: { app: "guardToken" } },
				{ id: "initiative", seat: "agent", page: 325, point: [sheet("[data-action=rollInitiative]"), OK], open: "sheet", until: { signal: "initiative", who: "agent" } },
				{ id: "guard-initiative", seat: "gc", page: 325, point: { app: "tracker", at: "[data-action=rollNPC]" }, open: "tracker", until: { signal: "initiative", who: "guard" } },
				{ id: "begin", seat: "gc", page: 325, point: { app: "tracker", at: "[data-action=startCombat]" }, open: "tracker", until: { signal: "fightStart" } },
				{ id: "your-turn", seat: "both", page: 325, point: { app: "tracker", at: "[data-action=nextTurn]" }, open: "tracker", until: { signal: "turn", who: "agent" } },
				{ id: "target-foe", seat: "agent", page: 329, point: { app: "guardToken" }, until: { signal: "target", who: "guard" } },
				{
					id: "attack", seat: "agent", page: 330, point: [sheet("[data-action=rollAttack]"), { app: "readout", at: "[data-weapon-id]" }, OK], open: "sheet",
					until: { signal: "attack", who: "agent" }, next: { success: "damage", failure: "missed", otherwise: "missed" }
				},
				{ id: "damage", seat: "agent", page: 331, point: [card("agentCard", "damage"), OK], until: { signal: "damage", who: "agent" } },
				{ id: "apply", seat: "gc", page: 333, point: apply("guardDamage"), until: { signal: "damageApplied", target: "guard" }, next: "end-turn" },
				{ id: "missed", seat: "agent", page: 330, point: card("agentCard", "boost") },
				{ id: "end-turn", seat: "agent", page: 325, point: { app: "tracker", at: "[data-action=nextTurn]" }, open: "tracker", until: { signal: "turn", who: "guard" } },
				{ id: "guard-target", seat: "gc", point: { app: "agentToken" }, until: { signal: "target", who: "agent" } },
				{
					id: "guard-attack", seat: "gc", page: 330, point: [{ app: "guardSheet", at: "[data-action=rollAttack]" }, OK], open: "guardSheet",
					until: { signal: "attack", who: "guard" }, next: { success: "guard-damage", failure: "fight-on", otherwise: "fight-on" }
				},
				{ id: "guard-damage", seat: "gc", page: 333, point: [card("guardCard", "damage"), OK, apply("agentDamage")], until: { signal: "damageApplied", target: "agent" } },
				{ id: "fight-on", seat: "both", page: 326, point: { app: "tracker", at: "[data-action=nextTurn]" }, open: "tracker", until: { signal: "fightEnd" }, next: "over-now" },
				{ id: "dropped", seat: "both", page: 333, offer: "getUp" },
				{ id: "end-fight", seat: "gc", page: 333, point: { app: "tracker", at: "[data-action=endCombat]" }, open: "tracker", until: { signal: "fightEnd" } },
				{ id: "over-now", seat: "both" }
			]
		},

		{ id: "out", steps: [
			{ id: "health", seat: "agent", page: 333, point: sheet('[name="system.vitality.value"]'), open: "sheet" },
			{ id: "heal", seat: "agent", page: 64, point: [sheet("[data-action=healVitality]"), OK], open: "sheet", until: { signal: "healed", who: "agent" } },
			{ id: "experience", seat: "both", page: 442 },
			{ id: "not-seen", seat: "both", lists: "missed" },
			{ id: "onward", seat: "both", offer: "clearUp" }
		] }
	],
	moments: [
		{ id: "threat", page: 98, on: { signal: ["check", "attack"], who: "agent", threat: true }, seat: "agent", point: card("agentCard", "threat") },
		{ id: "error", page: 98, on: { signal: ["check", "attack"], who: "agent", error: true }, seat: "gc", point: card("agentCard", "error") },
		{ id: "critical", page: 331, on: { signal: "threatSpent" } },
		{ id: "mishap", page: 332, on: { signal: "errorSpent" } },
		{ id: "capped", page: 90, on: { signal: ["check", "boost"], who: "agent", kind: "check", capped: true }, seat: "agent" },
		{ id: "reeling", page: 326, on: { signal: "condition", condition: "reeling" } }
	]
});

/** Where each kind of card's words are, under `spycraft.tutorial.nightDesk`, and under `group` there for a group's own. */
const WORDS = Object.freeze({ chapter: "chapters", step: "steps", moment: "moments" });

/**
 * A card's words from one set of them. Only some have more to say behind Why?.
 * @param {""|"group."} set The solo script's, or a group's own.
 * @param {"chapter"|"step"|"moment"} kind
 * @param {string} id
 * @returns {Partial<import("../apps/CoachPanel.js").CoachWords>} Empty for a card the set hasn't got.
 */
export function cardWords(set, kind, id) {
	const at = `spycraft.tutorial.nightDesk.${set}${WORDS[kind]}.${id}`;
	return Object.fromEntries(["title", "text", "why"].filter((part) => game.i18n.has(`${at}.${part}`)).map((part) => [part, t(`${at}.${part}`)]));
}

/** A card's words. @type {(kind: "chapter"|"step"|"moment", id: string) => import("../apps/CoachPanel.js").CoachWords} */
export const nightDeskWords = (kind, id) => cardWords("", kind, id);
