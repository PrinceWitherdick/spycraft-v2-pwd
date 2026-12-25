import { t } from "../i18n.js";
import { NIGHT_DESK, OK, card, nightDeskWords } from "./night-desk.js";

/**
 * *The Night Desk* for a GC and their players (M215, docs/plans/m213-m215-tutorial.md §6). It's the same mission, and most
 * of its cards are the solo script's own; what's here is the two tracks they're read in. Each reader has one seat, so in a
 * chapter the players' cards and the GC's come one after the other, and each reader passes over the others'.
 *
 * The back hall is two chapters here, so that everyone's figure moves on together. A card that waits for the reader's own
 * turn in the fight is followed by one to watch the others by. Words that differ from the solo script's are under
 * `spycraft.tutorial.nightDesk.group`, by the same ids.
 */

const SOLO = new Map(NIGHT_DESK.chapters.flatMap(({ steps }) => steps.map((step) => [step.id, step])));

/** One of the solo script's steps, without its place on the map: a group's is set as each chapter opens (scene.js groupPlaces). */
function solo(id, changes = {}) {
	const { stage: _stage, ...step } = SOLO.get(id);
	return { ...step, ...changes };
}

const TALKER = Object.freeze({ step: "who-talks", outcome: "offered" });
const NOTICED = Object.freeze({ signal: "settled", who: "agent", skill: "sneak", check: "hide" });
const nextTurn = { app: "tracker", at: "[data-action=nextTurn]" };

/** @type {import("../rules/tutorial.js").Script} */
export const NIGHT_DESK_GROUP = Object.freeze({
	id: "nightDeskGroup",
	chapters: [
		{ id: "briefing", steps: [
			{ id: "welcome-gc", seat: "gc" },
			{ id: "send-briefing", seat: "gc", point: [{ app: "briefingPage", at: "[data-briefing-button=transmit]" }, OK], open: "briefingPage", until: { signal: "sent" } },
			{ id: "welcome-player", seat: "agent" },
			{ id: "get-briefing", seat: "agent", point: { app: "briefing" }, open: "briefing", until: { signal: "open", app: "briefing" } },
			solo("read-briefing", { seat: "agent" }),
			solo("open-sheet"),
			solo("find-skill"),
			solo("the-roll"),
			solo("dice"),
			{ id: "gc-dice", seat: "gc", page: 399 }
		] },

		{ id: "wall", steps: [
			{ id: "gc-wall", seat: "gc", page: 115 },
			solo("ask"),
			{ id: "gc-climbed", seat: "gc", page: 115 },
			solo("ledge"),
			solo("climb"),
			solo("boost"),
			solo("made-it"),
			solo("over", { seat: "agent" }),
			solo("short", { seat: "agent" })
		] },

		{ id: "hall", steps: [
			{ id: "gc-hall", seat: "gc", page: 163 },
			{ id: "gc-notice", seat: "gc", page: 163, point: card("agentCard", "applyResult"), until: NOTICED },
			{ id: "gc-noticed", seat: "gc" },
			solo("target-guard"),
			solo("hide"),
			solo("hide-heard"),
			{ id: "hide-result", seat: "agent", page: 163, point: { app: "agentCard" }, until: NOTICED, next: { success: "unseen", failure: "seen", otherwise: "end" } },
			solo("unseen", { seat: "agent", next: "end" }),
			solo("seen", { seat: "agent" })
		] },

		{ id: "porter", steps: [
			{ id: "gc-porter", seat: "gc", page: 122 },
			{ id: "who-talks", seat: "agent", offer: "talk" },
			solo("target-porter", { when: TALKER }),
			solo("lie", { when: TALKER }),
			solo("secret", { when: TALKER }),
			{ id: "listen", seat: "agent", page: 91, when: { step: "who-talks", not: "offered" } },
			solo("porter-answer"),
			solo("believed"),
			solo("doubted")
		] },

		{
			id: "desk",
			jumps: [
				{ on: { signal: "down", who: "guard" }, to: "end-fight" },
				{ on: { signal: "fightEnd" }, to: "over-now" }
			],
			steps: [
				solo("guard-comes", { seat: "agent" }),
				solo("initiative"),
				{ id: "wait-turn", seat: "agent", page: 325, point: { app: "tracker" }, open: "tracker", until: { signal: "turn", who: "agent" } },
				solo("target-foe"),
				solo("attack"),
				solo("damage"),
				{ id: "gc-applies", seat: "agent", page: 333, next: "end-turn" },
				solo("missed"),
				solo("end-turn", { until: { signal: "turn", who: ["guard", "ally"] } }),
				{ id: "watch-fight", seat: "agent", page: 326, point: { app: "tracker" }, open: "tracker", until: { signal: "fightEnd" } },
				{ id: "gc-desk", seat: "gc", page: 325 },
				solo("guard-initiative"),
				solo("begin"),
				{ id: "players-turns", seat: "gc", page: 333, point: [nextTurn, { app: "guardDamage", at: "[data-damage-action=apply]" }], open: "tracker", until: { signal: "turn", who: "guard" } },
				solo("guard-target"),
				solo("guard-attack"),
				solo("guard-damage"),
				solo("fight-on", { seat: "gc" }),
				solo("end-fight"),
				solo("over-now")
			]
		},

		{ id: "out", steps: [
			solo("health"),
			solo("heal"),
			solo("experience"),
			solo("not-seen"),
			solo("onward", { seat: "gc" }),
			{ id: "onward-player", seat: "agent" }
		] }
	],
	moments: [
		...NIGHT_DESK.moments,
		// A player may drop at any point, and more than once, so it can't be a step on the way.
		{ id: "fallen", page: 333, on: { signal: "down", who: "agent" }, seat: "agent", offer: "getUp", again: true },
		// Their own dice go on an opponent's error (p98), which the solo reader never sees: it would be their own guard's.
		{ id: "foe-error", page: 98, on: { signal: "attack", who: "guard", error: true }, seat: "agent", point: card("guardCard", "error") }
	]
});

/** Where each kind of card's words are. */
const WORDS = Object.freeze({ chapter: "chapters", step: "steps", moment: "moments" });

/**
 * A card's words for a group: its own, or the solo script's where they do for both.
 * @param {"chapter"|"step"|"moment"} kind
 * @param {string} id
 * @returns {import("../apps/CoachPanel.js").CoachWords}
 */
export function nightDeskGroupWords(kind, id) {
	const at = `spycraft.tutorial.nightDesk.group.${WORDS[kind]}.${id}`;
	if (!game.i18n.has(`${at}.title`)) return nightDeskWords(kind, id);
	return Object.fromEntries(["title", "text", "why"].filter((part) => game.i18n.has(`${at}.${part}`)).map((part) => [part, t(`${at}.${part}`)]));
}
