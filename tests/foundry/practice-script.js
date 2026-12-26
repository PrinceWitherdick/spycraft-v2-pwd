/**
 * A practice script for the tutorial's coach (M213), used only by its tests: three steps and a moment in two windows it
 * makes for itself, so the panel and ring can be tried without a mission, an actor or a roll. coach.smoke.js runs it in
 * Foundry. Nothing in the system loads it. Its page numbers are only there to be drawn; it teaches nothing.
 */
import { CoachPanel } from "../../module/apps/CoachPanel.js";
import { waitFor } from "./dom.js";

/** @type {import("../../module/rules/tutorial.js").Script} */
export const PRACTICE_SCRIPT = Object.freeze({
	id: "practice",
	chapters: [
		{ id: "look", steps: [
			{ id: "hello", seat: "both" },
			{ id: "press", seat: "agent", page: 63, point: { app: "sheet", at: "[data-practice=roll]" }, until: { signal: "check" } }
		] },
		{ id: "ask", steps: [
			{ id: "find", seat: "gc", page: 98, point: { app: "list", at: "[data-practice=last]" }, open: "list", until: { signal: "open", app: "list" } }
		] }
	],
	moments: [{ id: "threat", page: 64, on: { signal: "check", threat: true }, point: { app: "sheet", at: "[data-practice=roll]" } }]
});

const WORDS = {
	chapter: { look: { title: "Look around" }, ask: { title: "The GC's list" } },
	step: {
		hello: { title: "This is the coach", text: "It tells you what to do next, and why. Press Next when you've read a card. When there's something to do instead, do it and the card moves on by itself." },
		press: {
			title: "Make a check", text: "Press the ringed button to roll a d20. The number you add comes from your training and your attribute. You need to match or beat the DC.",
			why: "A check is how you find out whether something hard works. The higher the DC, the harder it is, and the GC sets it from what you're trying to do."
		},
		find: { title: "Open the list", text: "The entry you want is the last one. Press Show me if you can't see it." }
	},
	moment: { threat: { title: "That's a threat", text: "The die landed high enough to threaten. Spend an action die to turn it into a critical success." } }
};

/** @type {(kind: string, id: string) => import("../../module/apps/CoachPanel.js").CoachWords} */
export const practiceWords = (kind, id) => WORDS[kind][id];

/**
 * A coach on the practice script, not yet open.
 * @param {Record<string, import("../../module/apps/CoachPanel.js").CoachWindow>} windows `sheet` and `list`.
 * @param {object} [options] More of CoachPanel's options.
 * @returns {CoachPanel}
 */
export const practiceCoach = (windows, options = {}) => new CoachPanel({ script: PRACTICE_SCRIPT, words: practiceWords, windows, ...options });

/** Press one of a coach's buttons, and wait for a piece of the card it leads to. */
export async function pressCoach(coach, action, shows) {
	coach.element.querySelector(`[data-action=${action}]`).click();
	await waitFor(() => coach.element.querySelector(shows), { message: `the coach's ${shows}` });
}

/** A group's GC's list with one of each kind of row (M215), a long name among them. @returns {import("../../module/apps/CoachPanel.js").CoachTable} */
export const groupRows = () => ({
	read: () => ({
		moveOn: true,
		rows: [
			{ id: "p1", name: "Ann", where: "Climb the wall", help: true, add: false },
			{ id: "p2", name: "A Player With Rather a Long Name", where: "Wait for the guard to notice you", help: true, add: false },
			{ id: "p3", name: "Bob", where: "Ready", help: true, add: false },
			{ id: "p4", name: "Cat", where: "Not started", help: true, add: false },
			{ id: "p5", name: "Dee", where: "Away", help: false, add: false },
			{ id: "p6", name: "Eve", where: "Not playing", help: false, add: true }
		]
	}),
	moveOn: () => {}, help: () => {}, add: () => {}
});
