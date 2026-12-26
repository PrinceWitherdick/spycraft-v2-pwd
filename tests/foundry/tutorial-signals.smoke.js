/**
 * The tutorial's signals (M213, module/tutorial/watch.js): each one the coach waits for comes from the real card, fight,
 * sheet or window that should say it, and from nobody outside the run (docs/plans/m213-m215-tutorial.md §4.3).
 */
import { currentIntelFiles, transmitBriefing } from "../../module/actions/briefing.js";
import { addStatus } from "../../module/actions/conditions.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { matchesSignal } from "../../module/rules/tutorial.js";
import { watchTutorial } from "../../module/tutorial/watch.js";
import { describe, expect, it, makeActor, renderSheet, waitFor } from "./harness.js";
import {
	PISTOL, SLOW, agentWithGear, applyResult, attackFromSheet, clickCard, fight, fill, fillNext, flagOf, linked, newMessage, openWindow, releaseTargets,
	rollGcCheck, setDc, tokenOf, tokensDrawn, viewScene
} from "./helpers.js";

/** Whether something a step may wait for already stands. */
const stands = (watch, pattern) => watch.standing().some((signal) => matchesSignal(pattern, signal));

/**
 * Listen for a run of an agent and a guard on a scene, with a third character who isn't in it.
 * @param {(run: {agent: Actor, guard: Actor, other: Actor, heard: object[], watch: object, hear: (pattern: object) => Promise<object>}) => Promise<void>} body
 * @param {{windows?: object, briefed?: () => boolean}} [options]
 */
async function withRun(body, { windows = {}, briefed } = {}) {
	releaseTargets();
	const agent = await agentWithGear([PISTOL]);
	const guard = await makeActor("npc", { name: "Smoke Guard", ...linked, system: { category: "standard", threatLevel: 1 } });
	const other = await makeActor("npc", { name: "Smoke Bystander", ...linked });
	await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: guard, x: 6, y: 2, disposition: -1 }, { actor: other, x: 6, y: 6 }]);
	await tokensDrawn(agent, guard, other);
	const parts = new Map([[agent.uuid, "agent"], [guard.uuid, "guard"]]);
	const heard = [];
	const watch = watchTutorial({
		partOf: (actor) => parts.get(actor?.uuid) ?? null, actors: () => [agent, guard], windows, briefed,
		onSignal: (signal) => heard.push(signal)
	});
	const hear = (pattern) => waitFor(() => heard.find((signal) => matchesSignal(pattern, signal)), { message: `the signal ${JSON.stringify(pattern)}` });
	try {
		await body({ agent, guard, other, heard, watch, hear });
	} finally {
		watch.stop();
		releaseTargets();
	}
}

describe("tutorial-signals", () => {
	it("a check, its boost, and nobody else's roll", async () => {
		await withRun(async ({ agent, other, heard, hear }) => {
			await rollGcCheck(other, "notice", "awareness", { natural: 10 });
			expect(heard.length, "nothing from outside the run").toBe(0);
			const card = await rollGcCheck(agent, "athletics", "climb", { values: { dc: 40 }, natural: 10 });
			expect(await hear({ signal: "check", who: "agent", check: "climb" })).toMatchObject({ skill: "athletics", outcome: "failure", natural: 10, threat: false });
			await clickCard(card, "[data-check-action=boost]");
			await hear({ signal: "boost", who: "agent", outcome: "failure" });
		});
	}, SLOW);

	it("an activated threat and an activated error", async () => {
		await withRun(async ({ agent, hear }) => {
			const good = await rollGcCheck(agent, "athletics", "climb", { values: { dc: 5 }, natural: 20 });
			await hear({ signal: "check", threat: true });
			fillNext({ value: 1 });
			await clickCard(good, "[data-check-action=threat]");
			await hear({ signal: "threatSpent", critical: true });
			await game.settings.set(SYSTEM_ID, "gcActionDice", 3);
			const bad = await rollGcCheck(agent, "athletics", "climb", { values: { dc: 40 }, natural: 1 });
			await hear({ signal: "check", error: true });
			fillNext({ value: 1 });
			await clickCard(bad, "[data-check-action=error]");
			await hear({ signal: "errorSpent", who: "agent" });
		});
	}, SLOW);

	it("a DC set after the roll, and a hidden character once the observer has rolled", async () => {
		await withRun(async ({ agent, guard, heard, hear }) => {
			const open = await rollGcCheck(agent, "athletics", "climb", { values: { dc: "" }, natural: 15 });
			await hear({ signal: "check", check: "climb" });
			await setDc(open, 5);
			await hear({ signal: "settled", check: "climb", outcome: "success" });
			tokenOf(guard).setTarget(true, { releaseOthers: true });
			await hear({ signal: "target", who: "guard" });
			const hide = await rollGcCheck(agent, "sneak", "hide", { natural: 19, more: [{}] });
			await hear({ signal: "check", check: "hide" });
			expect(heard.some((signal) => signal.signal === "settled" && signal.check === "hide"), "not settled by the roll").toBe(false);
			await applyResult(hide);
			const settled = await hear({ signal: "settled", check: "hide" });
			await waitFor(() => (settled.outcome === "success") === agent.statuses.has("hidden"), { message: "hidden just when the signal says so" });
		});
	}, SLOW);

	it("a roll the GC asked for", async () => {
		await withRun(async ({ agent, hear }) => {
			await game.system.api.openRollRequest({ agents: [agent] });
			const app = await openWindow(`${SYSTEM_ID}-roll-request`);
			fill(app.element, { roll: "athletics|climb|con", dc: "20", popup: false });
			app.element.querySelector("button[type=submit]").click();
			await hear({ signal: "request", target: "agent", check: "climb", dc: 20 });
			await waitFor(() => !app.rendered, { message: "the window to close" });
		});
	});

	it("a fight: Initiative, turns, an attack, its damage, a wound healed and the end", async () => {
		await withRun(async ({ agent, guard, watch, hear }) => {
			const combat = await fight([tokenOf(agent), tokenOf(guard)]);
			await combat.rollAll();
			await hear({ signal: "initiative", who: "agent" });
			await combat.updateEmbeddedDocuments("Combatant", combat.combatants.map((entry) => ({ _id: entry.id, initiative: entry.actorId === agent.id ? 20 : 10 })));
			await combat.startCombat();
			await hear({ signal: "fightStart", round: 1 });
			await hear({ signal: "round", round: 1 });
			await hear({ signal: "turn", who: "agent" });
			tokenOf(guard).setTarget(true, { releaseOthers: true });
			expect(stands(watch, { signal: "target", who: "guard" }), "the target stands").toBe(true);
			const card = await attackFromSheet(agent, agent.items.find((item) => item.name === PISTOL));
			await hear({ signal: "attack", who: "agent", target: "guard" });
			await setDc(card, 1);
			const count = game.messages.size;
			await clickCard(card, "[data-check-action=damage]");
			const damage = await newMessage(count, (message) => flagOf(message, "damage"), "the damage card");
			await hear({ signal: "damage", who: "agent", target: "guard" });
			await clickCard(damage, "[data-damage-action=apply]");
			await hear({ signal: "damageApplied", target: "guard" });
			await addStatus(guard, "reeling");
			await hear({ signal: "condition", who: "guard", condition: "reeling" });
			await addStatus(guard, "unconscious");
			await hear({ signal: "down", who: "guard" });
			await combat.nextTurn();
			await combat.delete();
			await hear({ signal: "fightEnd" });
			await agent.update(agent.system.healthUpdate("vitality", 1));
			const sheet = await renderSheet(agent);
			fillNext({ value: 1 });
			sheet.element.querySelector("[data-action=healVitality]").click();
			await hear({ signal: "healed", who: "agent", track: "vitality" });
			await sheet.close({ animate: false });
		});
	}, SLOW);

	it("the run's briefing, once it's sent", async () => {
		const entry = await CONFIG.JournalEntry.documentClass.create({
			name: "Smoke briefing", pages: [{ name: "Smoke briefing", type: "briefing", text: { content: "<p>Go in quietly.</p>" } }]
		});
		const page = entry.pages.contents[0];
		await withRun(async ({ watch, hear }) => {
			expect(stands(watch, { signal: "sent" }), "nothing sent yet").toBe(false);
			await transmitBriefing(page, { quiet: true });
			await hear({ signal: "sent" });
			expect(stands(watch, { signal: "sent" }), "sent, it stands").toBe(true);
		}, { briefed: () => Boolean(currentIntelFiles().files[page.uuid]?.sent.length) });
	}, SLOW);

	it("a save, and a window opening and shutting", async () => {
		let sheet = null;
		await withRun(async ({ agent, watch, hear }) => {
			sheet = await renderSheet(agent);
			await hear({ signal: "open", app: "sheet" });
			expect(stands(watch, { signal: "open", app: "sheet" }), "the open sheet stands").toBe(true);
			fillNext({ dc: 10 });
			sheet.element.querySelector("[data-action=rollSave]").click();
			await hear({ signal: "save", who: "agent" });
			await sheet.close({ animate: false });
			await hear({ signal: "close", app: "sheet" });
		}, { windows: { sheet: { element: () => sheet?.element } } });
	});
});
