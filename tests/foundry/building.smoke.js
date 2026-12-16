/**
 * M39: building items as Complex Tasks with Electronics and Mechanics Build, and Science (Fabrication),
 * (Programming) and (Super-Science) checks, each Challenge paying its Project Investment; and making codes with
 * Science (Mathematics) checks that Analysis (Decipher) checks crack.
 */
import { packEntries } from "../../module/apps/pack-entries.js";
import { cashOf } from "../../module/actions/cash.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { cardState } from "../../module/chat/check-card.js";
import { postTaskCard } from "../../module/chat/task-card.js";
import { buildChecksFor, buildTask, gadgetBuild } from "../../module/rules/building.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { applyResult, clickCard, everyDie, fillNext, loc, newMessage, rendered, setting, withDice } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

const FIELDS = ["system.caliber", "system.category", "system.complexity", "system.target", "system.gearKind", "system.size", "system.sizeHands", "system.powerRating"];

/** The first compendium item the check builds with a printed Complexity. */
async function buildableFrom(pack, types, key, extra = () => true) {
	const entries = await packEntries(pack, FIELDS, types);
	const entry = entries.find((item) => buildChecksFor(item).includes(key) && /^\d+\/\+\d+$/.test(item.system.complexity ?? "") && extra(item));
	expect(entry, `something ${key} builds in ${pack}`).toBeTruthy();
	return entry;
}

/** A task card's state, and a code card's. */
const taskOf = (message) => game.messages.get(message.id)?.flags?.[SYSTEM_ID]?.complexTask ?? null;
const codeOf = (message) => game.messages.get(message.id)?.flags?.[SYSTEM_ID]?.mathCode ?? null;

/** Roll the start of a build: the check, "build", then the build dialog's fields. */
async function startBuild(actor, skill, check, values) {
	const count = game.messages.size;
	fillNext({});
	fillNext({ choice: "build" });
	fillNext(values);
	expect(await rollSkillCheck(actor, skill, { check })).toBeFalsy();
	return newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.complexTask, "the task card");
}

describe("building", () => {
	it("an Electronics Build check starts an item's build at its Complexity (p128)", async () => {
		const radio = await buildableFrom("gear", ["gear"], "electronics.build", (item) => item.system.category === "E" && item.system.caliber >= 1);
		const agent = await makeActor("agent");
		const task = await startBuild(agent, "electronics", "build", { item: radio.uuid });
		const expected = buildTask({ check: "electronics.build", complexity: radio.system.complexity, caliber: radio.system.caliber });
		const state = taskOf(task);
		expect(`DC ${state.dc}, ${state.need}, ${state.kind}, ${state.build.cost}`).toBe(`DC ${expected.dc}, ${expected.challenges}, build, ${expected.cost}`);
		const element = await rendered(task);
		expect(element.innerText).toContain(loc("spycraft.building.challengeLine", {
			time: `${expected.time.formula} ${loc(`spycraft.investment.units.${expected.time.unit}`)}`, cost: `$${expected.cost.toLocaleString(game.i18n.lang)}`
		}));
		expectClean(element, "the build card");
	});

	it("a build's Challenges pay from cash on hand, a threat gives some back, and the finished item joins the builder's gear", async () => {
		const radio = await buildableFrom("gear", ["gear"], "electronics.build", (item) => item.system.category === "E");
		const agent = await makeActor("agent", { system: { wealth: { spendingCash: 4 } } });
		const start = cashOf(agent).onHand;
		const task = await postTaskCard({
			actor: agent.uuid, skill: "electronics", check: "build", attribute: "int", dc: 1, challenges: 2, kind: "build", name: "Build: smoke",
			data: {
				check: "electronics.build", name: radio.name, items: [radio.uuid], types: ["gear"], size: "M", error: 0, cost: 100,
				time: { formula: "1", unit: "hour" }, level: "medium", tableDc: 15, housing: "", done: false, made: []
			}
		});
		let before = game.messages.size;
		const first = await withDice(everyDie(20), async () => {
			await clickCard(task, "[data-task-action=roll]");
			return newMessage(before, (message) => cardState(message)?.complexTask?.message === task.id, "the first Challenge");
		});
		await waitFor(() => cashOf(agent).onHand === start - 100, { message: "the first Challenge paid" });
		expect(cardState(first).investment.cost).toBe(100);
		await applyResult(first);
		await waitFor(() => cashOf(agent).onHand === start - 50, { message: "the threat's $50 back" });
		before = game.messages.size;
		await withDice(everyDie(15), async () => {
			await clickCard(task, "[data-task-action=roll]");
			return newMessage(before, (message) => cardState(message)?.complexTask?.message === task.id, "the second Challenge");
		});
		await waitFor(() => taskOf(task).build?.done, { message: "the item built" });
		expect(cashOf(agent).onHand).toBe(start - 150);
		const made = agent.items.get(taskOf(task).build.made[0]);
		expect(made?.name).toBe(radio.name);
	});

	it("a Challenge called off before its roll costs nothing", async () => {
		const radio = await buildableFrom("gear", ["gear"], "electronics.build");
		// A Hail Mary with no action dice to pay for it calls the roll off after the dialog.
		const agent = await makeActor("agent", { system: { wealth: { spendingCash: 4 }, actionDice: { value: 0 } } });
		const start = cashOf(agent).onHand;
		const task = await postTaskCard({
			actor: agent.uuid, skill: "electronics", check: "build", attribute: "int", dc: 1, challenges: 2, kind: "build", name: "Build: smoke",
			data: {
				check: "electronics.build", name: radio.name, items: [radio.uuid], types: ["gear"], size: "M", error: 0, cost: 100,
				time: { formula: "1", unit: "hour" }, level: "medium", tableDc: 15, housing: "", done: false, made: []
			}
		});
		// As the task card rolls its next Challenge (module/chat/task-card.js).
		fillNext({ hailMaryNoCap: true });
		const complexTask = { message: task.id, kind: "challenge", error: 0 };
		expect(await rollSkillCheck(agent, "electronics", { check: "build", attribute: "int", dc: 1, complexTask })).toBe(null);
		expect(cashOf(agent).onHand).toBe(start);
	});

	it("an error costs half the Challenge's money again", async () => {
		const radio = await buildableFrom("gear", ["gear"], "electronics.build");
		const agent = await makeActor("agent", { system: { wealth: { spendingCash: 4 } } });
		const start = cashOf(agent).onHand;
		const task = await postTaskCard({
			actor: agent.uuid, skill: "mechanics", check: "build", attribute: "int", dc: 40, challenges: 2, kind: "build", name: "Build: smoke",
			data: {
				check: "mechanics.build", name: radio.name, items: [radio.uuid], types: ["gear"], size: "M", error: 0, cost: 100,
				time: { formula: "1", unit: "hour" }, level: "medium", tableDc: 15, housing: "", done: false, made: []
			}
		});
		const before = game.messages.size;
		const card = await withDice(everyDie(1), async () => {
			await clickCard(task, "[data-task-action=roll]");
			return newMessage(before, (message) => cardState(message)?.complexTask?.message === task.id, "the Challenge");
		});
		await waitFor(() => cashOf(agent).onHand === start - 100, { message: "the Challenge paid" });
		await applyResult(card);
		await waitFor(() => cashOf(agent).onHand === start - 150, { message: "the lost materials paid" });
	});

	it("Programming writes software for time alone (p157)", async () => {
		const software = await buildableFrom("gear", ["gear"], "science.programming");
		const agent = await makeActor("agent");
		const task = await startBuild(agent, "science", "programming", { item: software.uuid });
		expect(taskOf(task).build.cost).toBe(0);
		const element = await rendered(task);
		expect(element.innerText).toContain(loc("spycraft.building.challengeLineFree", {
			time: `${taskOf(task).build.time.formula} ${loc(`spycraft.investment.units.${taskOf(task).build.time.unit}`)}`
		}));
	});

	it("Master Key counts the Power Rating of software the Hacker writes lower for its DC, not its time (F-278, p38, p157)", async () => {
		const software = await buildableFrom("gear", ["gear"], "science.programming", (item) => String(item.system.powerRating) === "7");
		const agent = await makeActor("agent");
		const [hacker] = await giveItems(agent, "classes", "Hacker");
		if (hacker.system.prerequisites) await hacker.update({ "system.prerequisites": "" });
		await agent.update({ "system.advancement": [0, 1].map((index) => ({ class: hacker.id, vitality: index ? 6 : 0, attribute: "" })) });
		await waitFor(() => agent.system.rules?.some((rule) => rule.key === "softwareRequestCut"), { message: "Master Key I" });
		const task = await startBuild(agent, "science", "programming", { item: software.uuid });
		// Power Rating 7 counted as 6: DC 35, not 40. Table 2.8 still reads the printed DC.
		expect(taskOf(task).dc).toBe(35);
		expect(taskOf(task).build.tableDc).toBe(40);
	});

	it("a gadget's Mechanisms make one Super-Science task, and its Mechanisms join the builder in its Housing (p157, p280)", async () => {
		const entries = await packEntries("gadgets", FIELDS, ["mechanism"]);
		const [first, second] = entries.filter((entry) => entry.system.caliber === 1 && /^\d+\//.test(entry.system.complexity ?? ""));
		const agent = await makeActor("agent");
		const task = await startBuild(agent, "science", "superScience", { mechanism0: first.uuid, mechanism1: second.uuid, housing: "Smoke pen" });
		const gadget = gadgetBuild([first, second].map((entry) => ({ complexity: entry.system.complexity, caliber: 1 })));
		const expected = buildTask({ check: "science.superScience", ...gadget });
		expect(`DC ${taskOf(task).dc}, ${taskOf(task).need}`).toBe(`DC ${expected.dc}, 4`);
		// Seen through at an easy DC.
		const easy = await postTaskCard({
			actor: agent.uuid, skill: "science", check: "superScience", attribute: "int", dc: 1, challenges: 1, kind: "build", name: "Build: smoke gadget",
			data: { ...taskOf(task).build, cost: 0 }
		});
		const before = game.messages.size;
		await withDice(everyDie(15), async () => {
			await clickCard(easy, "[data-task-action=roll]");
			return newMessage(before, (message) => cardState(message)?.complexTask?.message === easy.id, "the Challenge");
		});
		await waitFor(() => taskOf(easy).build?.done, { message: "the gadget built" });
		const made = taskOf(easy).build.made.map((id) => agent.items.get(id));
		expect(made.map((item) => `${item?.type} ${item?.system.housing}`).join(", ")).toBe("mechanism Smoke pen, mechanism Smoke pen");
	});
});

/** A Hacker of Career Level 1 with 4 ranks of Science and the Mathematics focus, so a result may pass 20 (Table 2.4). */
async function trainedCoder() {
	const agent = await makeActor("agent", { system: { attributes: { int: { base: 18 } } } });
	const entry = (await packEntries("classes", [], ["class"])).find((item) => item.name === "Hacker");
	const [made] = await agent.createEmbeddedDocuments("Item", [(await fromUuid(entry.uuid)).toObject()]);
	await agent.update({
		"system.advancement": [{ class: made.id, vitality: 0, attribute: "" }],
		"system.skills.science.bought": [4], "system.skills.science.focuses": ["Mathematics"]
	});
	expect(agent.system.skills.science.ranks).toBe(4);
	return agent;
}

describe("codes", () => {
	it("Mathematics checks set a code's Challenges up, a low result ends it, and its maker gains it as gear (p155–156)", async () => {
		const agent = await trainedCoder();
		const count = game.messages.size;
		fillNext({});
		fillNext({ choice: "code" });
		fillNext({ name: "Smoke Code", computer: "" });
		expect(await rollSkillCheck(agent, "science", { check: "mathematics" })).toBeFalsy();
		const card = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.mathCode, "the code card");
		let before = game.messages.size;
		const first = await withDice(everyDie(17), async () => {
			await clickCard(card, "[data-code-action=new]");
			return newMessage(before, (message) => cardState(message)?.mathCode?.message === card.id, "the first Challenge");
		});
		const high = cardOutcome(cardState(first)).result;
		expect(high).toBeGreaterThan(20);
		await waitFor(() => codeOf(card).progress?.results?.length === 1, { message: "the first Challenge set up" });
		before = game.messages.size;
		const second = await withDice(everyDie(18), async () => {
			await clickCard(card, "[data-code-action=new]");
			return newMessage(before, (message) => cardState(message)?.mathCode?.message === card.id, "the second Challenge");
		});
		// Each check after the first widens the error range by 1 (p155).
		expect(cardState(second).error).toBe(cardState(first).error + 1);
		await waitFor(() => codeOf(card).progress?.results?.length === 2, { message: "the second Challenge set up" });
		before = game.messages.size;
		const low = await withDice(everyDie(3), async () => {
			await clickCard(card, "[data-code-action=retry]");
			return newMessage(before, (message) => cardState(message)?.mathCode?.message === card.id, "the retry");
		});
		const lowResult = cardOutcome(cardState(low)).result;
		await waitFor(() => codeOf(card).code, { message: "the code kept" });
		const id = codeOf(card).code;
		const code = setting("codes")[id];
		expect(`${code.challenges} ${code.dc} ${code.error} ${code.caliber}`).toBe(`2 ${Math.min(high, lowResult)} 1 1`);
		expect(agent.items.find((item) => item.flags?.[SYSTEM_ID]?.code === id)?.system.category).toBe("T");
		expectClean(await rendered(card), "the code card");

		// An Analysis (Decipher) check cracks it as a Complex Task (p113).
		const cracking = game.messages.size;
		fillNext({});
		fillNext({ choice: "crack" });
		fillNext({ code: id, computer: "" });
		expect(await rollSkillCheck(agent, "analysis", { check: "decipher" })).toBeFalsy();
		const task = await newMessage(cracking, (message) => message.flags?.[SYSTEM_ID]?.complexTask, "the Decipher task");
		expect(`DC ${taskOf(task).dc}, ${taskOf(task).need}, ${taskOf(task).kind}`).toBe(`DC ${code.dc}, 2, decipher`);
		// Power Rating 0 against 2: 10 days a Challenge (Table 2.16).
		expect(`${taskOf(task).decipher.time.count} ${taskOf(task).decipher.time.unit}`).toBe("10 day");
	});

	it("its maker may stop a code early", async () => {
		const agent = await trainedCoder();
		const count = game.messages.size;
		fillNext({});
		fillNext({ choice: "code" });
		fillNext({ name: "Smoke Short Code", computer: "" });
		await rollSkillCheck(agent, "science", { check: "mathematics" });
		const card = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.mathCode, "the code card");
		const before = game.messages.size;
		await withDice(everyDie(17), async () => {
			await clickCard(card, "[data-code-action=new]");
			return newMessage(before, (message) => cardState(message)?.mathCode?.message === card.id, "the Challenge");
		});
		await waitFor(() => codeOf(card).progress?.results?.length === 1, { message: "the Challenge set up" });
		await clickCard(card, "[data-code-action=close]");
		await waitFor(() => codeOf(card).progress?.ended === "closed" && codeOf(card).code, { message: "the code finished" });
		expect(setting("codes")[codeOf(card).code].challenges).toBe(1);
	});
});
