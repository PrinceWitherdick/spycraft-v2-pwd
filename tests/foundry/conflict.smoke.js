/**
 * Dramatic Conflicts (M7): starting each kind, the tracker, secret Strategies and their
 * requirements, the opposed check, Advantages, each conflict's own state, prompts and endings.
 *
 * A side with no characters is a flat GC side rolling d20 + its bonus, so a bonus of ±100 decides
 * who wins a round without leaning on the dice.
 */
import { conflictAction, getConflict, helperRolls, readRoll, rollForSide, sideModifiers, sideStrategies } from "../../module/actions/conflict.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { cardState } from "../../module/chat/check-card.js";
import { CONFLICT_KEYS, publicityLimit } from "../../module/rules/conflicts.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, dialogLog, expect, it, makeActor, messagesSince, waitFor } from "./harness.js";
import { cardWith, change, click, everyDie, fill, loc, named, rendered, setSides, setting, SLOW, withDice } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

const TRACKER_ID = `${SYSTEM_ID}-conflicts`;

/** Start a conflict and return it, freshly read. */
async function start(type, a, b, extra = {}) {
	const answer = await game.system.api.startConflict({ type, name: `Smoke ${type}`, sides: { a, b }, ...extra });
	expect(answer?.id, `${type} started`).toBeTruthy();
	return getConflict(answer.id);
}

/**
 * For an answerDialog answer that only looks: close the dialog and never hand the harness a button to press (a button
 * pressed on a closed dialog throws).
 */
const dismissed = (dialog) => {
	dialog.close();
	return new Promise(() => {});
};

/** A side of characters, by actor. */
const side = (...actors) => ({ actors: actors.map((actor) => actor.uuid) });
/** A flat GC side. */
const flat = (bonus, label = "") => ({ actors: [], bonus, label });

/** The tracker, open on a conflict and rendered. */
async function tracker(id) {
	await ConflictTracker.show(id);
	return waitFor(() => {
		const app = foundry.applications.instances.get(TRACKER_ID);
		return app?.rendered && app.element?.isConnected && app.selected === id ? app : null;
	}, { message: "the Dramatic Conflicts window" });
}

/** Wait until the conflict matches. */
const until = (id, predicate, message) => waitFor(() => {
	const conflict = getConflict(id);
	return conflict && predicate(conflict) ? conflict : null;
}, { message });

/** Pick both sides' Strategies from the tracker and reveal them. */
async function pickAndReveal(app, id, strategies) {
	for (const [key, strategy] of Object.entries(strategies)) {
		await click(app, `[data-action=pick][data-side=${key}][data-strategy=${strategy}]`);
		await until(id, (conflict) => conflict.picked[key], `side ${key} to pick`);
	}
	await click(app, "[data-action=reveal]");
	return until(id, (conflict) => conflict.step === "roll" || conflict.status === "ended", "the reveal");
}

/** Roll both sides from the tracker; a character's check dialog is answered with its default. */
async function rollBoth(app, id) {
	for (const key of ["a", "b"]) {
		await click(app, `[data-action=roll][data-side=${key}]`);
		await waitFor(() => readRoll(getConflict(id), key), { message: `side ${key}'s roll` });
	}
}

/** Resolve the round from the tracker. */
async function resolve(app, id) {
	await click(app, "[data-action=resolve]");
	return until(id, (conflict) => conflict.step !== "roll", "the round to resolve");
}

/** Choose Advantages in the tracker's picker and apply them. */
async function chooseAdvantages(app, id, counts, extra = () => {}) {
	await waitFor(() => app.element.querySelector(".spycraft-conflict__picker [data-action=applyAdvantages]"), { message: "the Advantage picker" });
	// Fill the picker and press Apply in one go, so a re-render in between can't throw the choices away.
	const picker = app.element.querySelector(".spycraft-conflict__picker");
	expectClean(picker, "the Advantage picker");
	for (const [key, count] of Object.entries(counts)) {
		const input = picker.querySelector(`input[name=${key}]`);
		expect(input, `the ${key} Advantage`).toBeTruthy();
		input.value = String(count);
		input.dispatchEvent(new Event("input", { bubbles: true }));
	}
	extra(picker);
	// Fewer than earned asks once (M160).
	const taken = Object.values(counts).reduce((sum, count) => sum + count, 0);
	if (taken < (getConflict(id).outcome?.advantages ?? 0)) answerDialog(() => "yes");
	picker.querySelector("[data-action=applyAdvantages]").click();
	const applied = await until(id, (conflict) => conflict.step !== "advantages", "the Advantages to apply");
	expect(applied.applied?.choices, "the Advantages applied").toEqual(counts);
	return applied;
}

describe("conflict", () => {
	it("every conflict type starts with a card and renders clean in the tracker", async () => {
		const agent = await makeActor("agent");
		const npc = await makeActor("npc");
		for (const type of CONFLICT_KEYS) {
			const before = game.messages.size;
			const conflict = await start(type, side(agent), side(npc));
			expect(conflict.type).toBe(type);
			expect(conflict.status).toBe("active");
			expect(conflict.step).toBe("choose");
			expect(conflict.lead, `${type} lead`).toBeGreaterThan(0);
			expect(conflict.lead, `${type} lead`).toBeLessThan(10);
			expect(conflict.sides.a.roller).toBe(agent.uuid);
			expect(conflict.sides.b.roller).toBe(npc.uuid);
			const [card] = messagesSince(before);
			expect(card?.content, `${type} card`).toContain(loc("spycraft.conflict.begins"));
			const app = await tracker(conflict.id);
			expectClean(app.element, `the ${type} tracker`);
			// The GM sees every Strategy each side may pick, and both sides' setup.
			expect(app.element.querySelectorAll("[data-action=pick][data-side=a]").length, `${type} predator Strategies`).toBeGreaterThan(0);
			expect(app.element.querySelectorAll("[data-action=pick][data-side=b]").length, `${type} prey Strategies`).toBeGreaterThan(0);
			// They're drawn as cards, the round's first step is current, and the setup waits in the GC's drawer.
			expect(app.element.querySelectorAll(".spycraft-conflict__hand .spycraft-strategy-card").length, `${type} cards`).toBeGreaterThan(0);
			expect(app.element.querySelector("[aria-current=step]")?.dataset.stage, `${type} step`).toBe("choose");
			expect(app.element.querySelector(".spycraft-conflict__drawer [data-path]"), `${type} drawer`).toBeTruthy();
			expect(app.element.querySelectorAll(".spycraft-strategy-card--back").length, `${type} face-down cards`).toBe(2);
		}
		expect(Object.keys(setting("conflicts"))).toHaveLength(CONFLICT_KEYS.length);
	}, SLOW);

	it("a chase's Strategies follow the side's Acceleration and Turning", async () => {
		// Str and Dex 8 give −1 modifiers, so this agent runs at Acceleration and Turning 0 (p366).
		const agent = await makeActor("agent");
		const npc = await makeActor("npc");
		const conflict = await start("chase", side(agent), side(npc));
		expect(conflict.sides.a.stats.acceleration).toBe(0);
		expect(conflict.sides.a.stats.turning).toBe(0);
		const app = await tracker(conflict.id);
		const option = (strategy) => app.element.querySelector(`[data-action=pick][data-side=a][data-strategy=${strategy}]`);
		expect(option("buyTime")?.disabled, "Buy Time needs nothing").toBe(false);
		expect(option("eatMyDust")?.disabled, "Eat My Dust needs Acceleration or Turning 5").toBe(true);
		expect(option("redline")?.disabled, "Redline needs Acceleration 6").toBe(true);
		const reason = option("eatMyDust")?.closest(".spycraft-strategy-card")?.querySelector(".spycraft-strategy-card__reason");
		expect(reason?.textContent ?? "", "why Eat My Dust is ruled out").toContain(loc("spycraft.conflict.stats.acceleration"));
		// The GC gives the side a vehicle's numbers, and the Strategies open up.
		const input = app.element.querySelector("[data-path='sides.a.stats.acceleration']");
		expect(input, "the Acceleration field").toBeTruthy();
		change(input, "6");
		await until(conflict.id, (entry) => entry.sides.a.stats.acceleration === 6, "Acceleration to save");
		await waitFor(() => option("redline") && !option("redline").disabled, { message: "Redline to open up" });
		// Asking for a blocked Strategy anyway is refused.
		const answer = await conflictAction("pick", { id: conflict.id, side: "a", strategy: "cutOff" });
		expect(answer?.warning).toBe("spycraft.conflict.requirementsUnmet");
		expect(getConflict(conflict.id).picked.a).toBe(false);
	}, SLOW);

	it("a card the window can't check says why, over its words, and a press there picks it", async () => {
		const agent = await makeActor("agent");
		// A flat side has no Ratings, so Cut Off's Acceleration or Turning 7 can't be told.
		const conflict = await start("chase", flat(0, "Pursuers"), side(agent));
		const app = await tracker(conflict.id);
		const find = (selector) => app.element.querySelector(`.spycraft-conflict__hand[data-side=a]:not([hidden]) .spycraft-strategy-card[data-strategy=cutOff]${selector}`);
		await waitFor(() => find(" .spycraft-strategy-card__requires .spycraft-strategy-card__hinted"), { message: "Cut Off's requirement with its hint" });
		const style = getComputedStyle(find(""));
		expect(find("").classList.contains("spycraft-strategy-card--unknown"), "marked as unknown").toBe(true);
		expect(style.borderLeftStyle, "the side's band").toBe("solid");
		const texts = [...find("").querySelectorAll(".spycraft-strategy-card__advantages > li")].map((entry) => entry.textContent.trim());
		expect(texts.length, "its Advantages").toBe(2);
		for (const text of texts) expect(text, "an Advantage with its text").toMatch(/^[^:]+: \S.{10,}/);
		expect(style.borderTopStyle, "the rest of its edge").toBe("dashed");
		await foundry.nue?.Tour?.activeTour?.exit?.();
		ui.notifications?.clear?.();
		app.bringToFront();
		find("").scrollIntoView({ block: "center" });
		await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
		const words = find(" .spycraft-strategy-card__requires .spycraft-strategy-card__hinted");
		const [box] = words.getClientRects();
		const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
		expect(document.elementFromPoint(x, y) === words, "the words over the card's button").toBe(true);
		const missing = ["acceleration", "turning"].map((key) => loc(`spycraft.conflict.stats.${key}`)).join(", ");
		expect(words.dataset.tooltip).toBe(loc("spycraft.strategy.cantTellPlay", { missing }));
		await globalThis.smokeMouse(x, y);
		await waitFor(() => game.tooltip.element?.matches?.("[data-strategy=cutOff].spycraft-strategy-card__hinted"), { message: "the hint on hover" });
		const pill = find(" .spycraft-strategy-card__mod").getBoundingClientRect();
		await globalThis.smokeMouse((pill.left + pill.right) / 2, (pill.top + pill.bottom) / 2);
		await waitFor(() => game.tooltip.element?.matches?.(".spycraft-strategy-card__mod"), { message: "the modifier's parts on hover" });
		document.elementFromPoint(x, y).click();
		await until(conflict.id, (entry) => entry.picked.a, "the pick");
		expect(setting("conflictPicks")[conflict.id]?.a?.strategy).toBe("cutOff");
		await globalThis.smokeMouse(1, 1);
	}, SLOW);

	it("a Strategy card opens its compendium entry", async () => {
		const agent = await makeActor("agent");
		const conflict = await start("chase", side(agent), flat(0, "Pursuers"));
		const app = await tracker(conflict.id);
		const view = await waitFor(() => app.element.querySelector(".spycraft-strategy-card[data-strategy=buyTime] [data-action=viewStrategy]"),
			{ message: "the card's info button" });
		view.click();
		const sheet = await waitFor(() => [...foundry.applications.instances.values()]
			.find((entry) => entry.document?.type === "strategy" && entry.document.system.key === "buyTime" && entry.rendered), { message: "the Strategy sheet" });
		expect(sheet.document.pack).toBe(`${SYSTEM_ID}.strategies`);
		expect(sheet.element.querySelector(".spycraft-strategy-card")).toBeTruthy();
		expectClean(sheet.element, "the Strategy sheet");
		await sheet.close();
	}, SLOW);

	it("a card has the words of the GC's import, and ours without one", async () => {
		const { forgetBookText, setBookTextForTests } = await import("../../module/importer/book-text.js");
		const { strategyUuids } = await import("../../module/apps/strategy-card.js");
		const agent = await makeActor("agent");
		const conflict = await start("chase", side(agent), flat(0, "Pursuers"));
		const id = (await strategyUuids()).get("chase.buyTime").split(".").at(-1);
		const shown = async () => {
			const app = await tracker(conflict.id);
			await app.render({ parts: ["stage"] });
			return app.element.querySelector(".spycraft-conflict__hand[data-side=a] .spycraft-strategy-card[data-strategy=buyTime]");
		};
		try {
			setBookTextForTests({ [`strategies.${id}`]: { page: 1, text: "Special: A smoke special.\n\nA smoke flavor. Advantages\n\nPause: A smoke pause.\n\n• A smoke bullet." } });
			const card = await shown();
			expect(card.querySelector(".spycraft-strategy-card__flavor").textContent).toBe("A smoke flavor.");
			expect(getComputedStyle(card.querySelector(".spycraft-strategy-card__flavor")).fontStyle).toBe("italic");
			expect(card.textContent).toContain("A smoke special.");
			expect(card.querySelector(".spycraft-strategy-card__advantages").textContent).toContain("A smoke pause.");
			expect(card.querySelector(".spycraft-strategy-card__bullet").textContent).toBe("A smoke bullet.");
			const item = await fromUuid((await strategyUuids()).get("chase.buyTime"));
			await item.sheet.render({ force: true });
			await waitFor(() => item.sheet.element?.querySelector(".spycraft-strategy-card__flavor")?.textContent === "A smoke flavor.", { message: "the opened card's flavor" });
			expect(item.sheet.element.querySelector(".spycraft-book-text"), "not said twice").toBe(null);
			await item.sheet.close();
		} finally {
			forgetBookText();
		}
		const card = await shown();
		expect(card.querySelector(".spycraft-strategy-card__flavor"), "no flavor without an import").toBe(null);
		expect(card.querySelector(".spycraft-strategy-card__advantages").textContent).toContain(loc("spycraft.conflict.advantages.pause"));
	}, SLOW);

	it("Strategies stay secret until the GM reveals them", async () => {
		const agent = await makeActor("agent");
		const conflict = await start("chase", side(agent), flat(0, "Pursuers"));
		const app = await tracker(conflict.id);
		expect(app.element.querySelector("[data-action=reveal]")?.disabled, "reveal before picks").toBe(true);
		await click(app, "[data-action=pick][data-side=a][data-strategy=buyTime]");
		const picked = await until(conflict.id, (entry) => entry.picked.a, "the pick");
		await waitFor(() => app.element.querySelector(".spycraft-strategy-card--picked [data-strategy=buyTime], .spycraft-strategy-card--picked[data-strategy=buyTime]"),
			{ message: "the picked card marked" });
		// The world only knows a pick was made; the GM's client holds which.
		expect(picked.strategies.a).toBe("");
		expect(setting("conflictPicks")[conflict.id]?.a?.strategy).toBe("buyTime");
		await click(app, "[data-action=pick][data-side=b][data-strategy=setUp]");
		await until(conflict.id, (entry) => entry.picked.b, "the second pick");
		await waitFor(() => app.element.querySelector(".spycraft-conflict__cta")?.textContent.includes(loc("spycraft.conflict.cta.revealNow")),
			{ message: "the call to reveal" });
		expect(app.element.querySelector("[aria-current=step]")?.dataset.stage).toBe("reveal");
		const before = game.messages.size;
		await click(app, "[data-action=reveal]");
		const revealed = await until(conflict.id, (entry) => entry.step === "roll", "the reveal");
		// Both cards face up in the face-off.
		await waitFor(() => app.element.querySelectorAll(".spycraft-conflict__faceoff .spycraft-strategy-card").length === 2, { message: "the face-off" });
		expect(app.element.querySelector(".spycraft-conflict__faceoff [data-strategy=buyTime]")).toBeTruthy();
		expect(app.element.querySelector(".spycraft-conflict__faceoff [data-strategy=setUp]")).toBeTruthy();
		expect(app.element.querySelector("[aria-current=step]")?.dataset.stage).toBe("roll");
		expect(revealed.strategies).toEqual({ a: "buyTime", b: "setUp" });
		const card = await cardWith(loc("spycraft.conflict.roundTitle", { round: 1 }), before);
		expect(card.content).toContain(loc("spycraft.conflict.strategies.buyTime"));
		expect(card.content).toContain(loc("spycraft.conflict.strategies.setUp"));
		expect(setting("conflictPicks")[conflict.id], "picks cleared").not.toBeTruthy();
		const fresh = await tracker(conflict.id);
		expectClean(fresh.element, "the tracker after the reveal");
	}, SLOW);

	it("a round runs from the tracker: rolls, resolution, escalating Lead and the next round", async () => {
		const agent = await makeActor("agent");
		const conflict = await start("chase", side(agent), flat(-100, "Stragglers"));
		const app = await tracker(conflict.id);
		await pickAndReveal(app, conflict.id, { a: "goGoGo", b: "buyTime" });
		const before = game.messages.size;
		await rollBoth(app, conflict.id);
		// The agent's roll is a check card linked to the conflict and carries the Strategy's −4.
		const linked = messagesSince(before).map((message) => cardState(message)).find((state) => state?.conflict?.id === conflict.id);
		expect(linked, "the linked check card").toBeTruthy();
		expect(linked.conflict.side).toBe("a");
		expect(getConflict(conflict.id).flat.b?.bonus, "the flat side's bonus with Buy Time's −4").toBe(-104);
		expectClean(app.element, "the tracker with both rolls");
		const resolved = await resolve(app, conflict.id);
		expect(resolved.step).toBe("advantages");
		expect(resolved.outcome.winner).toBe("a");
		expect(resolved.outcome.advantages, "Advantages from the margin").toBeGreaterThan(3);
		const leadBefore = resolved.lead;
		// Lead chosen three times moves 2 (1, and 1 more for every 2 beyond the first, p369), counted up with its + button.
		await waitFor(() => app.element.querySelector(".spycraft-conflict__picker [data-action=applyAdvantages]"), { message: "the Advantage picker" });
		const picker = app.element.querySelector(".spycraft-conflict__picker");
		const plus = picker.querySelector("[data-action=stepAdvantage][data-key=lead][data-change='1']");
		expect(plus, "the Lead's + button").toBeTruthy();
		for (let index = 0; index < 3; index += 1) plus.click();
		expect(picker.querySelector("input[name=lead]")?.value).toBe("3");
		expect(picker.querySelector(".spycraft-conflict__advantage[data-key=lead]")?.classList.contains("spycraft-conflict__advantage--chosen")).toBe(true);
		expect(picker.querySelector(".spycraft-conflict__left")?.textContent).toBe(loc("spycraft.conflict.advantagesLeft", { count: resolved.outcome.advantages - 3 }));
		// The rest left untaken asks once (M160).
		answerDialog(() => "yes");
		picker.querySelector("[data-action=applyAdvantages]").click();
		const applied = await until(conflict.id, (entry) => entry.step !== "advantages", "the Advantages to apply");
		expect(applied.applied?.choices).toEqual({ lead: 3 });
		expect(applied.lead, "the Predator drives the Lead down").toBe(leadBefore - 2);
		expect(applied.applied.choices).toEqual({ lead: 3 });
		const card = await cardWith(loc("spycraft.conflict.wonRound", { name: loc("spycraft.conflict.sideName", {
			name: agent.name, role: loc("spycraft.conflict.roles.predator") }), margin: resolved.outcome.margin }));
		const shownCard = await rendered(card);
		expectClean(shownCard, "the resolution card");
		const shown = await tracker(conflict.id);
		expect(shown.element.querySelector(".spycraft-conflict__applied")?.textContent ?? "", "the applied list").toContain("×3");
		expectClean(shown.element, "the tracker after the Advantages");
		await click(shown, "[data-action=nextRound]");
		const next = await until(conflict.id, (entry) => entry.round === 2, "round 2");
		expect(next.step).toBe("choose");
		expect(next.picked).toEqual({ a: false, b: false });
		expect(next.elapsed, "time passes").toBeGreaterThan(0);
	}, SLOW);

	it("a Stress Advantage hurts every character on the losing side", async () => {
		const first = await makeActor("agent");
		const second = await makeActor("agent");
		const conflict = await start("chase", flat(100, "Hunters"), side(first, second));
		const app = await tracker(conflict.id);
		await pickAndReveal(app, conflict.id, { a: "setUp", b: "buyTime" });
		// The Prey's second agent helps its leader: resolving waits for the helper.
		await click(app, "[data-action=roll][data-side=a]");
		await click(app, "[data-action=roll][data-side=b]");
		await waitFor(() => readRoll(getConflict(conflict.id), "b"), { message: "the Prey leader's roll" });
		const answer = await conflictAction("resolve", { id: conflict.id });
		expect(answer?.warning).toBe("spycraft.conflict.waitingForHelpers");
		await click(app, `[data-action=helperRoll][data-side=b][data-helper="${second.uuid}"]`);
		await waitFor(() => [...helperRolls(getConflict(conflict.id), "b").values()].every(Boolean), { message: "the helper's roll" });
		const resolved = await resolve(app, conflict.id);
		expect(resolved.outcome.winner).toBe("a");
		// The helper's check reached the leader's card as cooperative help (p93).
		const leaderCard = game.messages.contents.find((message) => {
			const state = cardState(message);
			return state?.conflict?.id === conflict.id && state.conflict.side === "b" && !state.conflict.prompt;
		});
		expect(cardState(leaderCard)?.cooperative, "the help on the leader's card").toBeTruthy();
		await chooseAdvantages(app, conflict.id, { stress: 1 });
		await waitFor(() => first.system.stress > 0 && second.system.stress > 0, { message: "stress on both agents" });
		expect(first.system.stress).toBeLessThan(5);
	}, SLOW);

	it("a chase keeps its Smash and Maneuvering Room", async () => {
		const agent = await makeActor("agent");
		// Only a powered aircraft's pilot gains Smash (p367): the Interceptors fly a helicopter, rolling flat.
		const helicopter = await makeActor("vehicle", { name: "Smoke interceptor", system: { vehicleType: "rotaryWing" } });
		const conflict = await start("chase", { actors: [helicopter.uuid], bonus: 100, label: "Interceptors" }, side(agent));
		const app = await tracker(conflict.id);
		expectClean(app.element, "the chase tracker");
		// The GC gives the Predator Smash from the setup fields.
		const smashSide = app.element.querySelector("[data-path='setup.smash.side']");
		change(smashSide, "a");
		await until(conflict.id, (entry) => entry.setup.smash.side === "a", "Smash's side");
		const points = await waitFor(() => app.element.querySelector("[data-path='setup.smash.points']"), { message: "the Smash field" });
		change(points, "1");
		await until(conflict.id, (entry) => entry.setup.smash.points === 1, "Smash's points");
		await waitFor(() => app.element.textContent.includes(loc("spycraft.conflict.info.smash", { name: "Interceptors", points: 1 })), {
			message: "the Smash line"
		});
		await pickAndReveal(app, conflict.id, { a: "shortcut", b: "buyTime" });
		await rollBoth(app, conflict.id);
		const resolved = await resolve(app, conflict.id);
		// Winning the round adds 1 Smash (p367). Threats count first: the holder's (a flat natural 20) adds
		// 1, the agent's Maneuver threat takes 1 off, and Smash at 0 is gone.
		const own = readRoll(resolved, "a")?.threat ? 1 : 0;
		const theirs = readRoll(resolved, "b")?.threat && String(readRoll(resolved, "b").check ?? "").startsWith("maneuver") ? 1 : 0;
		const expected = 1 + own - theirs <= 0 ? 0 : 1 + own - theirs + 1;
		expect(resolved.setup.smash.points).toBe(expected);
		// Room chosen once moves the chase one grade from Open.
		const applied = await chooseAdvantages(app, conflict.id, { room: 1 }, (picker) => {
			const select = picker.querySelector("select[name=roomGrade]");
			expect(select, "the Room choice").toBeTruthy();
			// Every grade is offered; the picks are checked when applied (one pick moves it one grade).
			expect([...select.options].map((option) => option.value)).toContain("close");
			select.value = "close";
		});
		expect(applied.setup.room).toBe("close");
		await cardWith(loc("spycraft.conflict.roomNow", { room: loc("spycraft.conflict.room.close") }));
	}, SLOW);

	it("a hack's Trace can end it when the invader fails", async () => {
		const agent = await makeActor("agent");
		const conflict = await start("hacking", side(agent), flat(100, "Sysop"));
		const app = await tracker(conflict.id);
		// Phone Phreak needs Trace software; the GC gives the defender some.
		const option = () => app.element.querySelector("[data-action=pick][data-side=b][data-strategy=phonePhreak]");
		expect(option()?.disabled, "Phone Phreak without Trace software").toBe(true);
		const software = app.element.querySelector("[data-path='sides.b.software.trace']");
		change(software, "3");
		await until(conflict.id, (entry) => entry.sides.b.software.trace === 3, "the Trace software");
		await waitFor(() => option() && !option().disabled, { message: "Phone Phreak to open up" });
		await pickAndReveal(app, conflict.id, { a: "codeSlinging", b: "phonePhreak" });
		await rollBoth(app, conflict.id);
		const resolved = await resolve(app, conflict.id);
		expect(resolved.outcome.winner).toBe("b");
		const prompted = await chooseAdvantages(app, conflict.id, { trace: 1 });
		expect(prompted.step).toBe("prompts");
		expect(prompted.prompts).toHaveLength(1);
		const [prompt] = prompted.prompts;
		expect(prompt.kind).toBe("trace");
		expect(prompt.side).toBe("a");
		// Trace software at Power Rating 3: DC 10 + 5 × 3 (p375).
		expect(prompt.dc).toBe(25);
		const shown = await tracker(conflict.id);
		expectClean(shown.element, "the tracker with a Trace");
		await click(shown, `[data-action=promptSet][data-prompt="${prompt.id}"][data-status=fail]`);
		await until(conflict.id, (entry) => entry.prompts[0].status === "fail", "the GM's fail");
		const before = game.messages.size;
		await click(shown, "[data-action=resolvePrompts]");
		const ended = await until(conflict.id, (entry) => entry.status === "ended", "the hack to end");
		expect(ended.winner).toBe("b");
		const ending = await cardWith(loc("spycraft.conflict.ended"), before);
		expect(ending.content).toContain(loc("spycraft.conflict.checkDecides"));
		const final = await tracker(conflict.id);
		expect(final.element.querySelector(".spycraft-conflict__result")?.textContent ?? "").toContain(loc("spycraft.conflict.won", {
			name: loc("spycraft.conflict.sideName", { name: "Sysop", role: loc("spycraft.conflict.roles.prey") })
		}));
		expectClean(final.element, "the ended hack");
	}, SLOW);

	it("conceding hands the other side the win", async () => {
		const agent = await makeActor("agent");
		const npc = await makeActor("npc");
		const conflict = await start("interrogation", side(npc), side(agent));
		const app = await tracker(conflict.id);
		answerDialog(() => "yes");
		await click(app, "[data-action=concede][data-side=b]");
		const ended = await until(conflict.id, (entry) => entry.status === "ended", "the concession");
		expect(ended.winner).toBe("a");
		expect(dialogLog[0]?.answered, "the confirmation").toBe("yes");
		const card = await cardWith(loc("spycraft.conflict.conceded"));
		expect(card.content).toContain(loc("spycraft.conflict.endings.interrogation.predator"));
		const shownCard = await rendered(card);
		expectClean(shownCard, "the ending card");
	}, SLOW);

	it("the GC's Lead buttons at the goal end the conflict for that side (F-049)", async () => {
		const agent = await makeActor("agent");
		const npc = await makeActor("npc");
		const conflict = await start("interrogation", side(npc), side(agent));
		const app = await tracker(conflict.id);
		await pickAndReveal(app, conflict.id, { a: "waitingGame", b: "waitingGame" });
		await conflictAction("patch", { id: conflict.id, path: "lead", value: 1 });
		await until(conflict.id, (entry) => entry.lead === 1, "the Lead at 1");
		expect(getConflict(conflict.id).status, "1 is short of the goal").toBe("active");
		const shown = await tracker(conflict.id);
		await click(shown, "[data-action=lead][data-change='-1']");
		const ended = await until(conflict.id, (entry) => entry.status === "ended", "the nudge to end it");
		expect(ended.lead).toBe(0);
		expect(ended.winner, "the Predator wins at 0 (p365)").toBe(ended.predator);
		const card = await cardWith(loc("spycraft.conflict.leadDecides"));
		expect(card.content).toContain(loc("spycraft.conflict.endings.interrogation.predator"));
		const after = await tracker(conflict.id);
		expect(after.element.querySelector("[data-action=nextRound]"), "no Next round once it's over").toBeNull();
	}, SLOW);

	it("the GM ends a conflict for nobody and deletes it", async () => {
		const agent = await makeActor("agent");
		const conflict = await start("seduction", side(agent), flat(0));
		const app = await tracker(conflict.id);
		const winner = app.element.querySelector("select[name=endWinner]");
		// The select starts on Nobody, and End asks first.
		expect(winner.value, "no winner until the GC picks one").toBe("none");
		answerDialog(() => "yes");
		await click(app, "[data-action=end]");
		const ended = await until(conflict.id, (entry) => entry.status === "ended", "the GM's ending");
		expect(ended.winner).toBe("none");
		await cardWith(loc("spycraft.conflict.noWinner"));
		const shown = await tracker(conflict.id);
		answerDialog(() => "yes");
		await click(shown, "[data-action=delete]");
		await waitFor(() => !getConflict(conflict.id), { message: "the conflict to go" });
		await waitFor(() => shown.element.querySelector(".spycraft-placeholder"), { message: "the empty tracker" });
		expectClean(shown.element, "the empty tracker");
	}, SLOW);

	it("the new-conflict dialog starts a manhunt from the world's actors", async () => {
		const hunter = await makeActor("agent", { name: "Smoke Hunter" });
		const prey = await makeActor("agent", { name: "Smoke Quarry" });
		await game.system.api.openConflicts();
		const app = await waitFor(() => foundry.applications.instances.get(TRACKER_ID)?.rendered && foundry.applications.instances.get(TRACKER_ID), {
			message: "the tracker"
		});
		answerDialog((_dialog, element) => {
			expectClean(element, "the new-conflict dialog");
			fill(element, { type: "manhunt", name: "Smoke hunt" });
			setSides(element, { [hunter.name]: "predator", [prey.name]: "prey" });
		});
		await ConflictTracker.startNew();
		const conflict = await named("Smoke hunt");
		expect(conflict.type).toBe("manhunt");
		expect(conflict.sides.a.roller).toBe(hunter.uuid);
		expect(conflict.sides.b.roller).toBe(prey.uuid);
		// A city-wide hunt starts at Lead 5 (Table 6.13).
		expect(conflict.lead).toBe(5);
		const shown = await waitFor(() => app.selected === conflict.id && app.rendered && app, { message: "the tracker on the manhunt" });
		// A little-known group hunting an interesting Prey calls it off at its publicity limit (Table 6.15).
		const limit = publicityLimit("littleKnown", "interesting");
		expect(shown.element.textContent).toContain(loc("spycraft.conflict.info.publicity", { publicity: 0, limit }));
		expectClean(shown.element, "the manhunt tracker");
	}, SLOW);

	// The book's conflict pictures (module/importer/book-art.js), stood in for by a test image: the new-conflict
	// dialog's picture swapping with the type, and a conflict card's header. With no import, neither. The tracker never
	// shows one (M199).
	it("the book's conflict pictures in the dialog and the card, none without an import, and none in the tracker", async () => {
		const { setBookArtForTests } = await import("../../module/importer/book-art.js");
		const { forgetBookText } = await import("../../module/importer/book-text.js");
		const { postConflictCard } = await import("../../module/actions/conflict/run.js");
		const { SYSTEM_PATH } = await import("../../module/system-id.js");
		const art = `${SYSTEM_PATH}/assets/icons/macros/test-only.svg`;
		const [hunter, quarry] = await Promise.all([makeActor("agent", { name: "Smoke art hunter" }), makeActor("agent", { name: "Smoke art quarry" })]);
		const cardOf = async (conflict, title) => {
			await postConflictCard(conflict, { title, lines: [{ text: title }] });
			return waitFor(() => game.messages.contents.findLast((message) => message.flags?.[SYSTEM_ID]?.conflictCard?.id === conflict.id
				&& message.content.includes(title)), { message: `the card "${title}"` });
		};
		const cardArt = (message) => new DOMParser().parseFromString(message.content, "text/html").querySelector(".spycraft-conflict-card__art");
		forgetBookText();
		try {
			const bare = await start("chase", side(hunter), side(quarry));
			let app = await tracker(bare.id);
			expect(app.element.querySelector(".spycraft-conflict__art"), "no picture with no import").toBeNull();
			expect(cardArt(await cardOf(bare, "Smoke art bare")), "no picture on the card").toBeNull();
			let dialogArt = "unset";
			answerDialog((_dialog, element) => {
				dialogArt = element.querySelector(".spycraft-conflict__art--pick");
				return dismissed(_dialog);
			});
			await ConflictTracker.startNew();
			expect(dialogArt, "no picture in the dialog").toBeNull();

			await setBookArtForTests({ "conflict.chase": art, "conflict.manhunt": art });
			const shown = await start("chase", side(hunter), side(quarry));
			app = await tracker(shown.id);
			expect(app.element.querySelector(".spycraft-conflict__art"), "no picture in the tracker").toBeNull();
			expect(cardArt(await cardOf(shown, "Smoke art shown"))?.getAttribute("src"), "the card's picture").toBe(art);
			// The dialog: the chase's picture, hidden for a hack, back for a manhunt.
			const states = [];
			answerDialog((_dialog, element) => {
				const pick = element.querySelector(".spycraft-conflict__art--pick");
				const type = element.querySelector("[name=type]");
				const state = () => ({ hidden: pick?.hidden ?? null, src: pick?.getAttribute("src") ?? null });
				type.value = "chase";
				type.dispatchEvent(new Event("change", { bubbles: true }));
				states.push(state());
				type.value = "hacking";
				type.dispatchEvent(new Event("change", { bubbles: true }));
				states.push(state());
				type.value = "manhunt";
				type.dispatchEvent(new Event("change", { bubbles: true }));
				states.push(state());
				return dismissed(_dialog);
			});
			await ConflictTracker.startNew();
			expect(states).toEqual([{ hidden: false, src: art }, { hidden: true, src: art }, { hidden: false, src: art }]);
		} finally {
			forgetBookText();
		}
	}, SLOW);

	it("shows its tabs only with something to switch to, no New conflict, and Intel beside the guide (M199, F-048)", async () => {
		const [hunter, quarry] = await Promise.all([makeActor("agent"), makeActor("agent")]);
		for (const old of Object.keys(setting("conflicts") ?? {})) await conflictAction("delete", { id: old });
		const begin = (type) => game.system.api.startConflict({ type, sides: { a: { actors: [hunter.uuid] }, b: { actors: [quarry.uuid] } } });
		const { id } = await begin("chase");
		const app = await tracker(id);
		expect(app.element.querySelector(".spycraft-conflict__tabs").checkVisibility(), "one conflict, no tabs").toBe(false);
		expect(app.element.querySelector("[data-action=newConflict]")).toBeNull();
		// M199 took the Intel button away; F-048 put it back on the board, its window's only door from a conflict.
		expect(app.element.querySelector(".spycraft-conflict__board [data-action=openIntel]"), "the board's Intel").toBeTruthy();
		await begin("manhunt");
		const tabs = await waitFor(() => {
			const buttons = [...app.element.querySelectorAll(".spycraft-conflict__tabs > button")];
			return buttons.length === 2 && buttons;
		}, { message: "two tabs" });
		expect(app.element.querySelector(".spycraft-conflict__tabs").checkVisibility()).toBe(true);
		expect(tabs.map((button) => button.textContent.trim()).sort()).toEqual([loc("spycraft.conflict.types.chase"), loc("spycraft.conflict.types.manhunt")]);
	}, SLOW);

	it("a chase chain makes a pair per hunter that reveal together", async () => {
		const front = await makeActor("agent");
		const first = await makeActor("npc");
		const second = await makeActor("npc");
		const conflict = await start("chase", side(first), side(front), { pursuit: "chain", hunters: [side(second)] });
		expect(conflict.group, "the chain").toBeTruthy();
		const pairs = Object.values(setting("conflicts")).filter((entry) => entry.group?.id === conflict.group.id);
		expect(pairs).toHaveLength(2);
		// A pair's own reveal is refused: the group runs each step together.
		const app = await tracker(conflict.id);
		expectClean(app.element, "the chain tracker");
		expect(app.element.querySelector(".spycraft-conflict__group")).toBeTruthy();
		for (const pair of pairs) {
			await conflictAction("pick", { id: pair.id, side: "a", strategy: "buyTime" });
			await conflictAction("pick", { id: pair.id, side: "b", strategy: "buyTime" });
		}
		expect((await conflictAction("reveal", { id: conflict.id }))?.warning).toBe("spycraft.conflict.useGroup");
		await click(app, "[data-action=groupReveal]");
		for (const pair of pairs) await until(pair.id, (entry) => entry.step === "roll", `${pair.name} to reveal`);
	}, SLOW);

	it("the roll dialog's read-out counts the conflict's Strategy and situation, as the card does (F-045)", async () => {
		const agent = await makeActor("agent", { name: "F-045 runner" });
		const conflict = await start("chase", side(agent), flat(0, "F-045 pursuers"));
		// A Strategy with a modifier of its own that the side may take, and anything for the flat side.
		const pick = sideStrategies(conflict, "a").find((entry) => entry.met !== false && entry.strategy.modifier);
		expect(pick, "a Strategy with a modifier").toBeTruthy();
		const other = sideStrategies(conflict, "b").find((entry) => entry.met !== false);
		await conflictAction("pick", { id: conflict.id, side: "a", strategy: pick.strategy.key });
		await conflictAction("pick", { id: conflict.id, side: "b", strategy: other.strategy.key });
		await conflictAction("reveal", { id: conflict.id });
		await waitFor(() => getConflict(conflict.id)?.step === "roll", { message: "the reveal" });
		const { modifier } = sideModifiers(getConflict(conflict.id), "a");
		expect(modifier, "the side's modifier").not.toBe(0);
		let readout = null;
		answerDialog((_dialog, element) => {
			readout = {
				formula: element.querySelector(".spycraft-check-dialog__formula").textContent,
				breakdown: element.querySelector(".spycraft-check-dialog__breakdown").textContent
			};
		});
		const card = await withDice(everyDie(10), () => rollForSide(getConflict(conflict.id), "a"));
		const state = cardState(card);
		expect(state.modifiers.some((entry) => entry.label === "conflict" && entry.value === modifier), JSON.stringify(state.modifiers)).toBe(true);
		expect(readout.breakdown, readout.breakdown).toContain(loc("spycraft.check.modifiers.conflict"));
		const [, sign, size] = readout.formula.match(/([+−]) (\d+)$/) ?? ["", "+", "0"];
		expect((sign === "−" ? -1 : 1) * Number(size), `${readout.formula} against the card's ${state.bonus}`).toBe(state.bonus);
	}, SLOW);

	// Live test 2026-12-22: a target left from a fight aimed a chase's Drive check at the NPC shot last.
	it("a conflict's check is aimed at an opponent the user targets, and at no one else they do", async () => {
		const { tokensDrawn, viewScene } = await import("./helpers.js");
		const agent = await makeActor("agent", { name: "Aim suitor" });
		const rival = await makeActor("agent", { name: "Aim mark" });
		const bystander = await makeActor("agent", { name: "Aim bystander" });
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: rival, x: 7, y: 5 }, { actor: bystander, x: 9, y: 5 }]);
		const [agentToken, , bystanderToken] = await tokensDrawn(agent, rival, bystander);
		const conflict = await start("seduction", side(agent), side(rival));
		for (const key of ["a", "b"]) {
			const pick = sideStrategies(conflict, key).find((entry) => entry.met !== false);
			await conflictAction("pick", { id: conflict.id, side: key, strategy: pick.strategy.key });
		}
		await conflictAction("reveal", { id: conflict.id });
		await waitFor(() => getConflict(conflict.id)?.step === "roll", { message: "the reveal" });
		const target = (token) => (token.object ?? token).setTarget(true, { releaseOthers: true });
		// Someone outside the conflict targeted: the check is aimed at no one.
		target(bystanderToken);
		const first = cardState(await withDice(everyDie(10), () => rollForSide(getConflict(conflict.id), "a")));
		expect(first.target ?? null, "not aimed at the bystander").toBeNull();
		// The other side's character targeted: the check is aimed at them.
		target(agentToken);
		const second = cardState(await withDice(everyDie(10), () => rollForSide(getConflict(conflict.id), "b")));
		expect(second.target?.uuid, "aimed at the opponent").toBe(agent.uuid);
	}, SLOW);
});
