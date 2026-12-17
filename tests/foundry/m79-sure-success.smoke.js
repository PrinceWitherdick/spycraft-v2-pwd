/**
 * M79: sure successes and Complex Tasks. A failure that succeeds anyway counts as the DC (p34), and wins a contest or a
 * Dramatic Conflict round at the lowest grade; "Put Your Backs Into It!" only on Power Lifting and Forced March (p74);
 * Long Con's set result in a Complex Task and in a conflict (p70); Behind Closed Doors' extra Challenge and Advantage
 * (p79); Persistent's die on the task card (p32); Traceless' longer Analysis task (p198); and Behind the Scenes' sure
 * Request (p32).
 *
 * The abilities come from their compendium classes, Traceless from the compendium's feats.
 */
import { conflictAction, getConflict, readRoll, rollForSide } from "../../module/actions/conflict.js";
import { postContest, registerContestKind } from "../../module/actions/contest.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { requestCheck } from "../../module/actions/gear.js";
import { cardState } from "../../module/chat/check-card.js";
import { postTaskCard } from "../../module/chat/task-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { advantageCount } from "../../module/rules/conflicts.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import {
	BUY, SLOW, boughtAttributes, change, clickCard, everyDie, fill, fillNext, giveFeats, newMessage, pause, rendered, setSetting, withDice
} from "./helpers.js";

/** An agent with levels in one compendium class. */
async function classAgent(name, levels, data = {}) {
	const agent = await makeActor("agent", data);
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	return agent;
}

/**
 * Warnings shown while the body runs: once one has been, or, told none is expected, after a moment for any that come
 * late.
 */
async function warningsDuring(body, { expected = true } = {}) {
	const shown = [];
	const original = ui.notifications.warn;
	ui.notifications.warn = (message, options) => {
		shown.push(String(message));
		return original.call(ui.notifications, message, options);
	};
	try {
		await body();
		if (expected) await waitFor(() => shown.length, { message: "the refusal's warning" });
		else await pause(300);
	} finally {
		ui.notifications.warn = original;
	}
	return shown;
}

/**
 * Answer the next dialog: fill its fields and tick the rule boxes whose labels hold any of `tick`. `seen` collects
 * every box's label.
 */
function answerTicking(values, tick = [], seen = []) {
	answerDialog((_dialog, element) => {
		fill(element, values);
		for (const entry of element.querySelectorAll(".spycraft-feat-toggles__entry")) {
			const label = entry.textContent.replace(/\s+/g, " ").trim();
			seen.push(label);
			if (tick.some((text) => label.includes(text))) change(entry.querySelector("input"), true);
		}
	});
	return seen;
}

/** A task card's state. */
const taskOf = (message) => game.messages.get(message.id)?.flags?.[SYSTEM_ID]?.complexTask ?? null;

/** Roll the task's next check from its card with every die on `face`, after `answer` fills its dialog; the check card. */
async function rollFromCard(task, face, answer = () => fillNext({})) {
	const count = game.messages.size;
	answer();
	return withDice(everyDie(face), async () => {
		await clickCard(task, "[data-task-action=roll]");
		return newMessage(count, (message) => cardState(message)?.complexTask?.message === task.id, "the Challenge card");
	});
}

/** A side of characters, and a side the GC rolls for. */
const side = (...actors) => ({ actors: actors.map((actor) => actor.uuid) });
const flat = (bonus, label) => ({ actors: [], bonus, label });

/** Start a manhunt, pick, reveal, and return it. */
async function manhunt(a, b) {
	const answer = await game.system.api.startConflict({ type: "manhunt", name: "Smoke M79 manhunt", sides: { a, b } });
	expect(answer?.id, "started").toBeTruthy();
	for (const [key, strategy] of Object.entries({ a: "dialItBack", b: "actCasual" })) {
		expect((await conflictAction("pick", { id: answer.id, side: key, strategy }))?.warning, `side ${key} picks`).toBeFalsy();
	}
	await conflictAction("reveal", { id: answer.id });
	return waitFor(() => (getConflict(answer.id)?.step === "roll" ? getConflict(answer.id) : null), { message: "the reveal" });
}

/** A character side's roll for the round with every die on `face`, ticking the boxes named. */
async function rollSide(id, key, face, tick = []) {
	const seen = answerTicking({}, tick);
	await withDice(everyDie(face), () => rollForSide(getConflict(id), key));
	await waitFor(() => readRoll(getConflict(id), key), { message: `side ${key}'s roll` });
	return seen;
}

/** The GC's flat roll for a side, a natural `face`. */
async function flatSide(id, key, face) {
	await withDice([[face, 20]], () => conflictAction("flatRoll", { id, side: key }));
	await waitFor(() => getConflict(id)?.flat?.[key], { message: `side ${key}'s flat roll` });
}

/** Resolve the round and return the conflict. */
async function resolveRound(id) {
	expect((await conflictAction("resolve", { id }))?.warning ?? null, "resolved").toBe(null);
	return waitFor(() => (getConflict(id)?.outcome ? getConflict(id) : null), { message: "the round's outcome" });
}

describe("m79 sure successes and Complex Tasks", () => {
	it("a failure that succeeds anyway counts as the DC, the lowest success, and says so (All Over the World, p34)", async () => {
		const agent = await classAgent("Explorer", 1);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "autoSucceed"), { message: "the rule" });
		const count = game.messages.size;
		fillNext({});
		// An untrained check errs on 1–3 (p94), so the roll is a 6.
		await withDice(everyDie(6), () => rollSkillCheck(agent, "athletics", { check: "", dc: 15 }));
		const card = await newMessage(count, (message) => cardState(message)?.actor === agent.uuid, "the check card");
		const outcome = cardOutcome(cardState(card));
		expect(outcome.success).toBe(true);
		expect(outcome.result, "counted as the DC").toBe(15);
		expect(outcome.rolled).toBeLessThan(15);
		const element = await rendered(card);
		expect(element.textContent).toContain("Succeeds anyway");
	}, SLOW);

	it("rules fix: \"Put Your Backs Into It!\" rescues only Power Lifting and Forced March checks (p74)", async () => {
		const agent = await classAgent("Grunt", 6);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "autoSucceedDc"), { message: "the rule" });
		const outcomes = {};
		for (const check of ["powerLifting", "climb"]) {
			const count = game.messages.size;
			fillNext({});
			await withDice(everyDie(6), () => rollSkillCheck(agent, "athletics", { check, dc: 20 }));
			const card = await newMessage(count, (message) => cardState(message)?.actor === agent.uuid, `the ${check} card`);
			outcomes[check] = cardOutcome(cardState(card));
		}
		expect(outcomes.powerLifting.success).toBe(true);
		expect(outcomes.powerLifting.rescued).toBe(true);
		expect(outcomes.climb.success, "a Climb check isn't covered").toBe(false);
	}, SLOW);

	it("a contest's loser wins anyway when the winner's result is low enough, with no margin (p34)", async () => {
		let summary = null;
		registerContestKind("smokeSure", {
			title: () => "Smoke sure contest",
			check: () => ({ skill: "athletics", attribute: "str" }),
			roller: (_state, entry) => entry.members[0].uuid,
			resolve: async (_message, _state, result) => {
				summary = result;
				return { over: true };
			}
		});
		const explorer = await classAgent("Explorer", 1);
		await waitFor(() => explorer.system.rules.some((rule) => rule.key === "autoSucceed"), { message: "the rule" });
		const other = await makeActor("agent");
		const contest = await postContest({
			kind: "smokeSure",
			sides: [
				{ key: "a", name: explorer.name, members: [{ uuid: explorer.uuid, name: explorer.name }] },
				{ key: "b", name: other.name, members: [{ uuid: other.uuid, name: other.name }] }
			]
		});
		// The roll comes after the click, so the dice stay fixed until the side's card is in.
		for (const [key, face] of [["a", 6], ["b", 14]]) {
			await withDice(everyDie(face), async () => {
				await clickCard(contest, `[data-contest-action=roll][data-side=${key}]`);
				await rendered(contest, (html) => !html.querySelector(`[data-contest-action=roll][data-side=${key}]`));
			});
		}
		const element = await rendered(contest, (html) => html.querySelector("[data-contest-action=resolve]"));
		expect(element.textContent).toContain("wins anyway");
		await clickCard(contest, "[data-contest-action=resolve]");
		await waitFor(() => summary, { message: "the contest resolved" });
		expect(summary.winner).toBe("a");
		expect(summary.rescued).toBe(true);
		expect(summary.margin).toBe(0);
		expect(summary.critical).toBe(false);
	}, SLOW);

	it("a conflict round's loser wins anyway at the lowest grade: 1 Advantage, no shift (Human Nature, p47, p365)", async () => {
		const sleuth = await classAgent("Sleuth", 1);
		await waitFor(() => sleuth.system.rules.some((rule) => rule.key === "autoSucceed"), { message: "the rule" });
		const hunt = await manhunt(side(sleuth), flat(0, "Smoke quarry"));
		const lead = hunt.lead;
		await rollSide(hunt.id, "a", 6);
		await flatSide(hunt.id, "b", 17);
		expect(readRoll(getConflict(hunt.id), "a").result).toBeLessThan(getConflict(hunt.id).flat.b.result);
		const settled = await resolveRound(hunt.id);
		expect(settled.outcome.winner).toBe("a");
		expect(settled.outcome.margin).toBe(0);
		expect(settled.outcome.advantages).toBe(1);
		expect(settled.lead).toBe(lead);
		// The round's one card may take the line (M160).
		await newMessage(0, (message) => message.content.includes("wins the round anyway"), "the rescue's note");
	}, SLOW);

	it("Behind Closed Doors' box in a conflict adds 3 error range and wins 1 more Advantage (p79)", async () => {
		const politico = await classAgent("Politico", 4);
		const hunt = await manhunt(flat(0, "Smoke hunters"), side(politico));
		const plain = await rollSide(hunt.id, "b", 18, ["Dramatic Conflict"]);
		expect(plain.some((label) => label.includes("Dramatic Conflict")), "the conflict's box").toBe(true);
		expect(plain.some((label) => label.includes("Opposed check")), "not the box for outside a conflict").toBe(false);
		await flatSide(hunt.id, "a", 2);
		const settled = await resolveRound(hunt.id);
		expect(settled.outcome.winner).toBe("b");
		expect(settled.outcome.advantages).toBe(advantageCount(settled.outcome.margin) + 1);
	}, SLOW);

	it("Long Con in a conflict round sets the result to the other side's + 1 (p70)", async () => {
		const con = await classAgent("Con Artist", 8, { system: { attributes: boughtAttributes({ ...BUY, cha: 14 }) } });
		const hunt = await manhunt(flat(0, "Smoke hunters"), side(con));
		const seen = await rollSide(hunt.id, "b", 2, ["Long Con"]);
		expect(seen.some((label) => label.includes("Long Con")), "the Long Con box").toBe(true);
		await flatSide(hunt.id, "a", 15);
		const predator = getConflict(hunt.id).flat.a.result;
		const settled = await resolveRound(hunt.id);
		expect(settled.outcome.winner).toBe("b");
		expect(settled.outcome.margin).toBe(1);
		expect(settled.results.b.result).toBe(predator + 1);
	}, SLOW);

	it("Long Con sets a Charisma-based Challenge to the DC + 1, as often a task as the Cha modifier (p70)", async () => {
		const con = await classAgent("Con Artist", 8, { system: { attributes: boughtAttributes({ ...BUY, cha: 14 }) } });
		expect(con.system.attributes.cha.mod).toBe(2);
		const task = await postTaskCard({ actor: con.uuid, skill: "impress", attribute: "cha", dc: 30, challenges: 5, name: "Smoke long con" });
		await rendered(task);
		for (let use = 0; use < 2; use++) {
			const card = await rollFromCard(task, 2, () => answerTicking({}, ["Long Con"]));
			const state = cardState(card);
			expect(state.declared, `use ${use + 1}`).toBe(true);
			expect(cardOutcome(state).result).toBe(31);
			expect(cardOutcome(state).success).toBe(true);
		}
		await waitFor(() => taskOf(task).progress?.done === 2, { message: "2 Challenges done" });
		const seen = [];
		const third = await rollFromCard(task, 2, () => answerTicking({}, ["Long Con"], seen));
		expect(seen.some((label) => label.includes("Long Con")), "no uses left this task").toBe(false);
		expect(cardState(third).declared ?? null).toBe(null);
	}, SLOW);

	it("Behind Closed Doors' box on a Challenge completes 2 Challenges on a success (p79)", async () => {
		const politico = await classAgent("Politico", 4, { system: { skills: { impress: { bought: [4] } } } });
		const task = await postTaskCard({ actor: politico.uuid, skill: "impress", attribute: "cha", dc: 10, challenges: 4, name: "Smoke back room" });
		await rendered(task);
		const card = await rollFromCard(task, 12, () => answerTicking({}, ["Opposed check"]));
		expect(cardState(card).challengeBonus).toBe(1);
		const outcome = cardOutcome(cardState(card));
		expect(outcome.success, `the Challenge succeeds (${outcome.result} against ${cardState(card).dc})`).toBe(true);
		await waitFor(() => taskOf(task).progress?.done === 2, { message: "2 Challenges from one success" });
	}, SLOW);

	it("Persistent's die, before the first Challenge, lets so many be taken as 10 without the time doubling (p32)", async () => {
		// Trained, so its error range lets it take 10 (p97). A Forced March takes 1 hour and allows no take 10 (p116).
		const advocate = await classAgent("Advocate", 1, { system: { skills: { athletics: { bought: [4] } } } });
		await waitFor(() => advocate.system.featEffects?.persistentTask, { message: "Persistent" });
		await advocate.update({ "system.actionDice.value": 3 });
		const sides = advocate.system.actionDice.die;
		const task = await postTaskCard({ actor: advocate.uuid, skill: "athletics", check: "forcedMarch", attribute: "con", dc: 10, challenges: 4, name: "Smoke dig" });
		await rendered(task, (html) => html.querySelector("[data-task-action=persistent]"));
		await withDice([[2, sides]], async () => {
			await clickCard(task, "[data-task-action=persistent]");
			await waitFor(() => taskOf(task).persistent, { message: "the die on the task" });
		});
		expect(taskOf(task).persistent.count, "the die's 2, with any bonus").toBeGreaterThan(1);
		expect(advocate.system.actionDice.value, "1 die spent").toBe(2);
		await rendered(task, (html) => !html.querySelector("[data-task-action=persistent]"));
		let card = null;
		let failed = "";
		const shown = await warningsDuring(async () => {
			try {
				card = await rollFromCard(task, 15, () => fillNext({ take: "10" }));
			} catch (error) {
				failed = error.message;
			}
		}, { expected: false });
		expect(failed, `the Challenge card (warnings: ${shown.join(" | ")})`).toBe("");
		const state = cardState(card);
		expect(state.take).toBe(10);
		expect(state.complexTask.persistent).toBe(true);
		expect(`${state.time?.count} ${state.time?.unit}`, "1 hour, not doubled").toBe("1 hour");
		await waitFor(() => taskOf(task).progress?.persistentUsed === 1, { message: "one taken as 10" });
		const element = await rendered(task, (html) => html.textContent.includes("more of its Challenges"));
		expect(element.textContent).toContain(`take 10 on ${taskOf(task).persistent.count - 1} more`);

		// Once a Challenge is rolled, it's too late.
		const late = await postTaskCard({ actor: advocate.uuid, skill: "athletics", check: "forcedMarch", attribute: "con", dc: 10, challenges: 4, name: "Smoke late" });
		await rollFromCard(late, 15);
		await waitFor(() => taskOf(late).progress?.challenges === 1, { message: "the first Challenge" });
		await rendered(late, (html) => html.querySelector("[data-task-action=roll]") && !html.querySelector("[data-task-action=persistent]"));
	}, SLOW);

	it("Traceless makes an Analysis task examining its holder 2 Challenges longer, 10 at most (p198)", async () => {
		const ghost = await makeActor("agent");
		await giveFeats(ghost, ["Traceless"]);
		await waitFor(() => ghost.system.rules.some((rule) => rule.key === "aimedChallenges"), { message: "Traceless' rule" });
		const analyst = await makeActor("agent");
		const post = (challenges, skill = "analysis", check = "forensics") => postTaskCard({
			actor: analyst.uuid, skill, check, attribute: skill === "analysis" ? "wis" : "int", dc: 15, challenges, subject: ghost.uuid
		});
		expect(taskOf(await post(5)).need).toBe(7);
		const capped = taskOf(await post(9));
		expect(capped.need).toBe(10);
		expect(capped.subject.more, "the card counts only the 1 Challenge the cap leaves").toBe(1);
		expect(taskOf(await post(5, "security", "")).need, "not an Analysis task").toBe(5);
		const element = await rendered(await post(4));
		expect(element.textContent).toContain("Traceless");
		expect(element.textContent).toContain("2 more Challenges");
		const security = await rendered(await post(5, "security", ""));
		expect(security.textContent.includes("Traceless"), "no line on a task Traceless doesn't lengthen").toBe(false);
	}, SLOW);

	it("Behind the Scenes' free Request succeeds by itself up to DC 20, and refuses one higher (p32)", async () => {
		await setSetting("missionCaliber", 3);
		const advocate = await classAgent("Advocate", 2, { system: { gear: { reserve: { picks: { W: 2 } } } } });
		const rule = await waitFor(() => advocate.system.rules.find((entry) => entry.key === "freeRequest"), { message: "Behind the Scenes" });
		expect(rule.max).toBe(20);
		expect(rule.hours, "an hour with the supporters").toBe(1);
		const count = game.messages.size;
		const clock = game.time.worldTime;
		fillNext({ category: "W", caliber: 2, free: rule.ref });
		await withDice([[1, 20]], () => requestCheck(advocate));
		const card = await newMessage(count, (message) => message.content.includes(advocate.name) && message.content.includes("succeeds by itself"), "the sure Request");
		expect(card.content).not.toContain("Denied");
		// The hour passes on the game clock (F-156, p32).
		await waitFor(() => game.time.worldTime === clock + 3600, { message: "the clock an hour on" });
		expect(advocate.system.gear.reserve.picks.W, "the pick spent").toBe(1);
		fillNext({ category: "W", caliber: 3, free: rule.ref });
		const shown = await warningsDuring(() => withDice([[1, 20]], () => requestCheck(advocate)));
		expect(shown.some((text) => text.includes("DC 20 at most")), "refused past DC 20").toBe(true);
		expect(advocate.system.gear.reserve.picks.W, "no pick spent").toBe(1);
		expect(game.time.worldTime, "a refused Request takes no time").toBe(clock + 3600);
	}, SLOW);
});
