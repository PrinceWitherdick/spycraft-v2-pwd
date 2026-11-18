/**
 * M34: Chapter 2's DC tables picked in the roll dialog, hiding against observers (Tables 2.25 and 2.43),
 * inventions (Tables 2.40–2.41), cash on hand with Haggle, Gambling, Black Market and Bribe checks, and the GC's
 * encounter distance and odds (Tables 5.1 and 7.1).
 */
import { cashOf, openLedger } from "../../module/actions/cash.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { statusFocus } from "../../module/actions/conditions.js";
import { rollEncounterDistance, showOdds } from "../../module/actions/encounters.js";
import { rollSelectedPossessions } from "../../module/actions/possessions.js";
import { endScene } from "../../module/actions/scene.js";
import { exposeTo, hazardsOf } from "../../module/actions/hazards.js";
import { cardState } from "../../module/chat/check-card.js";
import { postTaskCard } from "../../module/chat/task-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { contagion, contagionIds } from "../../module/rules/contagions.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, sceneWithTokens, waitFor } from "./harness.js";
import {
	applyResult, cardWith, clickCard, everyDie, fillNext, linked, loc, newMessage, rendered, rollGcCheck, setDc, tokenOf,
	tokensDrawn, withDice
} from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

/** An agent with cash to spend, and an NPC beside them, targeted. */
async function agentAndNpc(spendingCash = 4) {
	const agent = await makeActor("agent", { ...linked, system: { wealth: { spendingCash } } });
	const npc = await makeActor("npc", { name: "Smoke Dealer", ...linked });
	await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: npc, x: 4, y: 2 }]);
	await tokensDrawn(agent, npc);
	tokenOf(npc).setTarget(true, { releaseOthers: true });
	return { agent, npc };
}

/** A task card's state. */
const taskOf = (message) => game.messages.get(message.id)?.flags?.[SYSTEM_ID]?.complexTask ?? null;

describe("tables", () => {
	it("the roll dialog's table button sets a Swim check's DC and error range (Table 2.24)", async () => {
		const agent = await makeActor("agent");
		const base = await rollGcCheck(agent, "athletics", "swim", { values: { dc: 10 } });
		answerDialog(async (_dialog, element) => {
			fillNext({ g__water: "rough", g__encumbrance: "heavy" });
			element.querySelector("[data-dc-table]").click();
			await waitFor(() => element.querySelector("[name=dcTable]")?.value, { message: "the picks kept" });
			expect(element.querySelector("[name=dc]").value).toBe("30");
			expect(element.querySelector(".spycraft-check-dialog__odds").textContent).toContain("%");
		});
		const card = await withDice([[15, 20]], () => rollSkillCheck(agent, "athletics", { check: "swim" }));
		expect(cardState(card).dc).toBe(30);
		expect(cardState(card).error).toBe(cardState(base).error + 2);
		const element = await rendered(card);
		expect(element.textContent).toContain(loc("spycraft.dcTables.swim.title"));
		expectClean(element, "the Swim card");
	});

	it("refuses a check its table calls impossible", async () => {
		const agent = await makeActor("agent");
		const count = game.messages.size;
		const picks = [{ group: "water", row: "calm" }, { group: "encumbrance", row: "overloaded" }];
		fillNext({ dcTable: JSON.stringify({ name: "swim", picks }) });
		expect(await rollSkillCheck(agent, "athletics", { check: "swim" })).toBeFalsy();
		expect(game.messages.size).toBe(count);
	});

	it("a Hide check that beats an observer hides the character from them (Table 2.25)", async () => {
		const { agent, npc } = await agentAndNpc();
		const card = await rollGcCheck(agent, "sneak", "hide", { more: [{ g__terrain: "obscuring" }] });
		const apply = cardState(card).apply;
		expect(apply.kind).toBe("detection");
		expect(apply.observers.map((observer) => observer.uuid)).toEqual([npc.uuid]);
		// Obscuring terrain is the observer's -6, and Hide against a watcher who isn't looking another -4.
		expect(apply.observers[0].modifier).toBe(-10);
		const count = game.messages.size;
		await withDice([[2, 20]], () => clickCard(card, "[data-card-extra=rollObservers]"));
		const theirs = await newMessage(count, (message) => cardState(message)?.detection?.message === card.id, "the observer's check");
		expect(cardState(theirs).check).toBe("awareness");
		expect(cardOutcome(cardState(theirs)).result).toBeLessThan(cardOutcome(cardState(card)).result);
		await applyResult(card);
		await waitFor(() => agent.statuses.has("hidden"), { message: "hidden" });
		expect(statusFocus(agent, "hidden", "from")).toEqual([npc.uuid]);
		await cardWith(loc("spycraft.detection.hiddenFrom", { name: agent.name, observers: npc.name }), count);
	});

	it("an observer who beats the Stealth result notices, and the hidden status comes off", async () => {
		const { agent, npc } = await agentAndNpc();
		const card = await rollGcCheck(agent, "blend", "stealth", { natural: 2, more: [{}] });
		await withDice([[19, 20]], () => clickCard(card, "[data-card-extra=rollObservers]"));
		await waitFor(() => game.messages.contents.some((message) => cardState(message)?.detection?.message === card.id), { message: "the observer's check" });
		await applyResult(card);
		await cardWith(loc("spycraft.detection.spottedBy", { name: agent.name, observers: npc.name }));
		expect(agent.statuses.has("hidden")).toBe(false);
	});

	it("a Haggle settles the price by Table 2.46 and pays it from cash on hand", async () => {
		const { agent, npc } = await agentAndNpc(4);
		expect(cashOf(agent).onHand).toBe(1600);
		const card = await rollGcCheck(agent, "streetwise", "haggle", { more: [{ side: "buyer", value: 1000, items: 1 }] });
		expect(cardState(card).apply.patient.uuid).toBe(npc.uuid);
		// A tie: full street value.
		await setDc(card, cardOutcome(cardState(card)).result);
		answerDialog(() => "yes");
		await applyResult(card);
		await waitFor(() => cashOf(agent).onHand === 600, { message: "the price paid" });
		expect(agent.system.cashLedger.at(-1).amount).toBe(-1000);
	});

	it("rolls the House for a house game, and pays a win into cash on hand (Table 2.45)", async () => {
		const { agent } = await agentAndNpc(4);
		const card = await rollGcCheck(agent, "streetwise", "gambling", { values: { check: "gambling|wis" }, more: [{ game: "roulette", bet: 100 }] });
		expect(cardState(card).apply.game).toBe("roulette");
		await withDice([[10, 20]], () => clickCard(card, "[data-card-extra=rollHouse]"));
		await waitFor(() => cardState(game.messages.get(card.id))?.dc != null, { message: "the House's result as the DC" });
		await setDc(card, 1);
		await applyResult(card);
		await waitFor(() => cashOf(agent).onHand === 1700, { message: "the winnings" });
	});

	it("an accepted bribe is paid from cash on hand, and one the agent can't cover isn't offered (p123)", async () => {
		const { agent, npc } = await agentAndNpc(4);
		const offer = 50 * npc.system.careerLevel;
		const card = await rollGcCheck(agent, "bureaucracy", "bribe", { more: [{ dc: 20, offer }] });
		await setDc(card, 1);
		await applyResult(card);
		await waitFor(() => cashOf(agent).onHand === 1600 - offer, { message: "the bribe paid" });
		// The report posts after the payment, so wait for it before counting.
		await cardWith(loc("spycraft.cash.bribePaid", { name: agent.name, amount: `$${offer.toLocaleString(game.i18n.lang)}` }));
		const count = game.messages.size;
		fillNext({});
		fillNext({ dc: 20, offer: 99999 });
		expect(await rollSkillCheck(agent, "bureaucracy", { check: "bribe" }), "an offer over the cash on hand").toBeFalsy();
		expect(game.messages.size).toBe(count);
	});

	it("a Black Market search from Table 2.44 pays its cost and names the dealer's Caliber", async () => {
		// One Black Market check a scene for the agents (p165).
		await endScene();
		const { agent } = await agentAndNpc(7);
		const picks = [{ group: "area", row: "wide" }, { group: "risk", row: "none" }];
		const card = await rollGcCheck(agent, "streetwise", "blackMarket", {
			values: { dcTable: JSON.stringify({ name: "blackMarket", picks }) }, more: [{ place: "Smoke City" }]
		});
		expect(cardState(card).dc).toBe(5);
		const element = await rendered(card);
		expect(element.textContent).toContain(loc("spycraft.tables.cost", { cost: "$3,750" }));
		await applyResult(card);
		await waitFor(() => cashOf(agent).onHand === 4900 - 3750, { message: "the search paid" });
		await cardWith(loc("spycraft.blackMarket.dealerCaliber", { caliber: "III" }));
	});

	it("the Wealth panel's ledger writes money in and out", async () => {
		const agent = await makeActor("agent", { system: { wealth: { spendingCash: 2 } } });
		fillNext({ direction: "out", amount: 50, reason: "Taxi" });
		await openLedger(agent);
		await waitFor(() => cashOf(agent).onHand === 350, { message: "the taxi paid" });
		fillNext({ direction: "out", amount: 5000, reason: "Yacht" });
		expect(await openLedger(agent)).toBe(false);
		expect(cashOf(agent).onHand).toBe(350);
	});

	it("an Engineering check starts a structure's Complex Task (Table 2.40)", async () => {
		const agent = await makeActor("agent");
		const count = game.messages.size;
		fillNext({});
		fillNext({ choice: "structure" });
		fillNext({ name: "Smoke Hut", squares: 4, material: "wood", pace: "quick" });
		expect(await rollSkillCheck(agent, "science", { check: "engineering" })).toBeFalsy();
		const task = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.complexTask, "the task card");
		const { dc, need, kind, invention } = taskOf(task);
		expect(`DC ${dc}, ${need}, ${kind}`).toBe("DC 22, 1, invention");
		expect(`${invention.type} ${invention.permanent} ${invention.minutes}`).toBe("structure false 4");
	});

	it("designing a poison posts its task, and finishing it makes a contagion and its gear (Table 2.41)", async () => {
		const agent = await makeActor("agent");
		const count = game.messages.size;
		fillNext({});
		fillNext({ choice: "new" });
		fillNext({
			name: "Smoke Sleep", onset: "1", save: "1",
			primary0__type: "lethal", primary0__grade: "1",
			secondary0__type: "condition", secondary0__condition: "bleeding"
		});
		await rollSkillCheck(agent, "science", { check: "pharmacology" });
		const task = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.complexTask, "the task card");
		expect(`DC ${taskOf(task).dc}, ${taskOf(task).need}`).toBe("DC 20, 2");
		const design = taskOf(task).invention.design;
		// A task with an easy DC, to see it through.
		const easy = await postTaskCard({
			actor: agent.uuid, skill: "science", check: "pharmacology", attribute: "int", dc: 1, challenges: 2, kind: "invention",
			name: "Smoke Sleep", data: { type: "contagion", kind: "poison", design, name: "Smoke Sleep", extraError: 0, done: false, caliber: 1, timeFactor: 1 }
		});
		for (let index = 0; index < 2; index++) {
			const before = game.messages.size;
			await withDice(everyDie(15), async () => {
				await clickCard(easy, "[data-task-action=roll]");
				await newMessage(before, (message) => cardState(message)?.complexTask?.message === easy.id, "the Challenge");
			});
			await waitFor(() => taskOf(easy).progress?.done === index + 1, { message: `Challenge ${index + 1}` });
		}
		await waitFor(() => taskOf(easy).invention?.done, { message: "the contagion made" });
		const id = taskOf(easy).invention.contagion;
		await waitFor(() => contagionIds().includes(id), { message: "the contagion registered" });
		expect(contagion(id).name).toBe("Smoke Sleep");
		expect(agent.items.find((item) => item.name === "Smoke Sleep")?.system.caliber).toBe(1);
		const victim = await makeActor("npc", { name: "Smoke Victim" });
		await exposeTo(victim, id, "smoke");
		expect(hazardsOf(victim).contagions.map((entry) => entry.contagion)).toEqual([id]);
	});

	it("rolls a selected henchman's pockets on Table 7.16, with the dice the result calls for", async () => {
		const npc = await makeActor("npc", {
			name: "Smoke Henchman", ...linked, system: { category: "special", qualities: [{ key: "henchman", rank: 1, choice: "" }] }
		});
		expect(npc.system.villain).toBe("henchman");
		await sceneWithTokens([{ actor: npc, x: 3, y: 3 }]);
		tokenOf(npc).control({ releaseOthers: true });
		// A 7 on the henchman's list rolls 2d10 acid.
		await withDice([[7, 20], [4, 10], [5, 10]], () => rollSelectedPossessions());
		await cardWith(loc("spycraft.possessions.rolls.acid", { value: 9 }));
		// No book is imported in the sandbox, so the card names the result to look up.
		await cardWith(loc("spycraft.possessions.unread", { result: 7, kind: loc("spycraft.possessions.kinds.henchman") }));
	});

	it("rolls Table 5.1's encounter distance, and works out Table 7.1's odds, for the GC", async () => {
		fillNext({ location: "open" });
		await withDice(everyDie(3, 6), () => rollEncounterDistance());
		await cardWith(loc("spycraft.encounter.distance", { feet: 360, formula: "6d6 × 20" }));
		fillNext({ dc: 21, bonus: 10 });
		await showOdds();
		await cardWith(loc("spycraft.odds.line", { dc: 21, bonus: 10, chance: 50 }));
	});
});
