/**
 * Wealth and standing (milestone M41): picks bought with Reputation or Net Worth and the GC's denial, cashing in
 * Reputation, Net Worth and Reserve Common Items (a Financier's 20% more), moving Wealth 2 for 1, selling Possessions
 * and mission gear with a Haggle check, the Caliber falling and rising with the gear swap at the scene's end, and
 * teammates paying a Request's dice.
 */
import { cashOf } from "../../module/actions/cash.js";
import { buyPickWithStanding, lowerCaliber, raiseCaliber } from "../../module/actions/field-picks.js";
import { endMission, requestCheck } from "../../module/actions/gear.js";
import { endScene } from "../../module/actions/scene.js";
import { liquidateAgentWealth, moveWealth, sellAsset } from "../../module/actions/wealth.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { answerDialog, createInOrder, describe, expect, giveItems, it, makeActor, stage, waitFor } from "./harness.js";
import {
	SLOW, applyResult, boughtAttributes, clickCard, fillNext, flagOf, loc, makePlayer, newMessage, rendered, setDc, setSetting, setting, warningKeys, withDice
} from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

/**
 * An agent with Wisdom 14 (+2) and some action dice, owned by a player when one is given, as the team's agents are.
 * @param {object} [options]
 * @param {object} [options.system] More of the agent's data.
 * @param {User} [options.player]
 */
async function agent({ system = {}, player = null } = {}) {
	return makeActor("agent", {
		...(player ? { ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } } : {}),
		system: foundry.utils.mergeObject({
			attributes: boughtAttributes({ str: 10, dex: 10, con: 10, int: 10, wis: 14, cha: 10 }),
			actionDice: { value: 3 }
		}, system)
	});
}

/** A piece of gear the agent picked from a source, at a street value. */
const gearItem = (name, source, streetValue, caliber = 1) => ({ name, type: "gear", system: { category: "E", caliber, streetValue, pick: { source } } });

/**
 * Sell something from the Sell dialog, roll the Haggle check, make it a tie (full price) and close the deal.
 * @param {Actor} actor
 * @param {object} values The Sell dialog's fields.
 */
async function sell(actor, values) {
	stage(`selling ${values.what}`);
	fillNext({ haste: "standard", ...values });
	fillNext({});
	const card = await withDice([[15, 20]], () => sellAsset(actor));
	expect(cardState(card).apply?.sale?.name, "the sale on the card").toBeTruthy();
	await setDc(card, cardOutcome(cardState(card)).result);
	answerDialog(() => "yes");
	await applyResult(card);
	// Handing the item over is the sale's last step (module/actions/wealth.js completeSale).
	const id = String(values.what).split(":")[1];
	await waitFor(() => !actor.items.get(id), { message: "the item handed over" });
	return card;
}

describe("wealth", () => {
	it("spends Reputation on a pick, and the GC's denial refunds it (Table 4.6, p223)", async () => {
		await setSetting("missionCaliber", 2);
		const actor = await agent({ system: { allegiance: "faction", reputation: 5 } });
		// Caliber II costs 4 Reputation, paid in full; no dice, no check.
		fillNext({ category: "W", caliber: 2, location: "city" });
		const message = await buyPickWithStanding(actor);
		expect(actor.system.reputation).toBe(1);
		expect(actor.system.actionDice.value, "no dice spent").toBe(3);
		expect(flagOf(message, "standingPick").cost).toBe(4);
		const element = await rendered(message, (html) => html.querySelector("[data-standing-action=deny]"));
		expectClean(element, "the Reputation pick card");
		// 1 Reputation buys nothing.
		expect(await buyPickWithStanding(actor), "can't afford Caliber I").toBe(null);
		await clickCard(message, "[data-standing-action=deny]");
		await waitFor(() => actor.system.reputation === 5, { message: "the refund" });
		expect(flagOf(game.messages.get(message.id), "standingPick").refunded).toBe(true);
	});

	it("cashes in Reputation with a Financier's 20%, Net Worth and Reserve Common Items (p222, p25)", async () => {
		const faction = await agent({ system: { allegiance: "faction", reputation: 3, gear: { reserve: { items: 2 } } } });
		await giveItems(faction, "specialties", "Financier");
		await waitFor(() => faction.system.featEffects?.cashInBonus === 20, { message: "Financier's rule" });
		const start = cashOf(faction).onHand;
		fillNext({ stat: "reputation", points: 2 });
		await liquidateAgentWealth(faction);
		expect(faction.system.reputation).toBe(1);
		// 2 × $5,000, and 20% more.
		expect(cashOf(faction).onHand - start).toBe(12000);
		// Each Reserve Common Item: (1d20 + Wis +2) × $25: (10 + 2 + 5 + 2) × 25 = $475, and 20% more.
		fillNext({ stat: "reserveItems", points: 2 });
		await withDice([[10, 20], [5, 20]], () => liquidateAgentWealth(faction));
		expect(faction.system.gear.reserve.items).toBe(0);
		expect(cashOf(faction).onHand - start).toBe(12000 + 570);

		const freelance = await agent({ system: { allegiance: "freelance", netWorth: 100000 } });
		const before = cashOf(freelance).onHand;
		fillNext({ stat: "netWorth", points: 50000 });
		await liquidateAgentWealth(freelance);
		expect(freelance.system.netWorth).toBe(50000);
		expect(cashOf(freelance).onHand - before, "a tenth").toBe(5000);
	});

	it("moves Wealth between statistics, 2 points for 1 (p217)", async () => {
		const actor = await agent({ system: { wealth: { lifestyle: 4, possessions: 4, spendingCash: 4 } } });
		fillNext({ from: "possessions", to: "spendingCash", gain: 1 });
		await moveWealth(actor);
		expect(actor.system._source.wealth.possessions).toBe(2);
		expect(actor.system._source.wealth.spendingCash).toBe(5);
		expect(actor.system.wealth.liquidated, "the point lost").toBe(1);
		// The card gives the numbers before and after (F-058).
		const card = game.messages.contents.at(-1);
		expect(card.content).toContain(loc("spycraft.moveWealth.card", {
			name: actor.name, from: loc("spycraft.wealth.possessions"), fromBefore: 4, fromAfter: 2,
			to: loc("spycraft.wealth.spendingCash"), toBefore: 4, toAfter: 5
		}));
	});

	// F-059: a point cashed in pays at the statistic's current score, its granted points included (p222).
	it("cashes in a Wealth point at its current score, a feat's points included (p222)", async () => {
		const actor = await agent({ system: { wealth: { lifestyle: 4, possessions: 4, spendingCash: 4 } } });
		// Silver Spoon: Spending Cash +2, so 6 in all.
		await giveItems(actor, "feats", "Silver Spoon");
		await waitFor(() => actor.system.wealth.statTotals?.spendingCash === 6, { message: "Silver Spoon's points" });
		const start = cashOf(actor).onHand;
		let offered = "";
		answerDialog((_dialog, element) => {
			offered = element.querySelector("[name=stat] option[value=spendingCash]")?.textContent ?? "";
			element.querySelector("[name=stat]").value = "spendingCash";
			element.querySelector("[name=points]").value = "1";
		});
		await liquidateAgentWealth(actor);
		expect(offered).toBe(loc("spycraft.liquidate.statOption", { stat: loc("spycraft.wealth.spendingCash"), score: 6, cash: (60000).toLocaleString(game.i18n.lang) }));
		expect(cashOf(actor).onHand - start, "$10,000 × 6").toBe(60000);
		expect(actor.system._source.wealth.spendingCash, "a bought point goes").toBe(3);
		expect(actor.system.wealth.statTotals.spendingCash).toBe(5);
		expect(game.messages.contents.at(-1).content).toContain(`${loc("spycraft.wealth.spendingCash")}: 6 → 5`);

		// F-059 (book check): the book sells points from the statistic, a feat's included, down to 1. Bought points go
		// first (3 → 1), then Silver Spoon's two.
		const before = cashOf(actor).onHand;
		answerDialog((_dialog, element) => {
			element.querySelector("[name=stat]").value = "spendingCash";
			element.querySelector("[name=points]").value = "9";
		});
		await liquidateAgentWealth(actor);
		expect(cashOf(actor).onHand - before, "5, 4, 3 and 2 × $10,000").toBe(140000);
		expect(actor.system._source.wealth.spendingCash, "bought down to 1").toBe(1);
		expect(actor.system._source.wealth.grantedSold.spendingCash, "Silver Spoon's points sold").toBe(2);
		expect(actor.system.wealth.liquidated, "the bought points given up").toBe(3);
		expect(actor.system.wealth.statTotals.spendingCash).toBe(1);
		expect(actor.items.some((item) => item.name === "Silver Spoon"), "the feat stays").toBe(true);
		expect(game.messages.contents.at(-1).content).toContain(`${loc("spycraft.wealth.spendingCash")}: 5 → 1`);
		// Nothing left to sell in it.
		const left = actor.system._source.wealth.lifestyle;
		let options = [];
		answerDialog((_dialog, element) => {
			options = [...element.querySelectorAll("[name=stat] option")].map((option) => option.value);
			// Nothing given up: a 0 takes nothing.
			element.querySelector("[name=points]").value = "0";
		});
		await liquidateAgentWealth(actor);
		expect(options).not.toContain("spendingCash");
		expect(actor.system._source.wealth.lifestyle, "nothing taken").toBe(left);
	});

	// F-059 (book check, p222, p199): at the cap of 10, a point sold still lowers the score by 1.
	it("cashes in a Wealth point at 10 with a feat's points past the cap (p222)", async () => {
		const actor = await agent({ system: { wealth: { lifestyle: 1, possessions: 1, spendingCash: 10 } } });
		await giveItems(actor, "feats", "Silver Spoon");
		await waitFor(() => actor.system.wealth.statGrants?.spendingCash === 2, { message: "Silver Spoon's points" });
		expect(actor.system.wealth.statTotals.spendingCash).toBe(10);
		const start = cashOf(actor).onHand;
		answerDialog((_dialog, element) => {
			element.querySelector("[name=stat]").value = "spendingCash";
			element.querySelector("[name=points]").value = "1";
		});
		await liquidateAgentWealth(actor);
		expect(cashOf(actor).onHand - start).toBe(100000);
		expect(actor.system.wealth.statTotals.spendingCash, "10 → 9").toBe(9);
		expect(actor.system._source.wealth.spendingCash, "the two bought points past the cap go too").toBe(7);
	});

	it("sells Possessions and mission gear with a Haggle check (p222–224)", async () => {
		const actor = await agent({ system: { allegiance: "faction", reputation: 4, wealth: { possessions: 3 } } });
		const items = await createInOrder(actor, "Item", [
			gearItem("Smoke camera", "possession", "$1,000"),
			gearItem("Smoke radio", "possession", "$1,000"),
			gearItem("Smoke scanner", "possession", "$1,000"),
			gearItem("Smoke drone", "mission", "$30,000")
		]);
		const start = cashOf(actor).onHand;
		await sell(actor, { what: `item:${items[0].id}` });
		await sell(actor, { what: `item:${items[1].id}` });
		expect(actor.system._source.wealth.sales.possessions, "sales counted").toBe(2);
		expect(actor.system._source.wealth.possessions, "two sold free").toBe(3);
		// The third this mission costs a point of Possessions.
		await sell(actor, { what: `item:${items[2].id}`, haste: "rushed" });
		expect(actor.system._source.wealth.possessions).toBe(2);
		expect(actor.system.wealth.liquidated).toBe(1);
		// Rushed: a quarter of street value.
		expect(cashOf(actor).onHand - start).toBe(1000 + 1000 + 250);
		expect(actor.items.filter((item) => items.slice(0, 3).some((sold) => sold.id === item.id))).toHaveLength(0);

		// Mission gear costs Reputation, at the end of the mission.
		await sell(actor, { what: `item:${items[3].id}` });
		expect(actor.system.gear.sold).toHaveLength(1);
		expect(actor.system.reputation, "not yet").toBe(4);
		answerDialog(() => "yes");
		await endMission();
		await waitFor(() => actor.system.reputation === 3, { message: "the Reputation lost" });
		expect(actor.system.gear.sold).toHaveLength(0);
	}, SLOW);

	it("keeps gear picked when the Caliber falls, and ends a scene it rose in with a gear swap (p223–224)", async () => {
		await setSetting("missionCaliber", 3);
		const player = await makePlayer();
		const actor = await agent({ player });
		const [radio] = await actor.createEmbeddedDocuments("Item", [gearItem("Smoke radio", "mission", "$500", 3)]);
		expect(warningKeys(actor)).not.toContain("spycraft.warnings.caliberOver");
		await lowerCaliber();
		expect(setting("missionCaliber")).toBe(2);
		// Picked at Caliber III, it stays within limits.
		await waitFor(() => setting("caliberChanges")?.peak === 3, { message: "the peak kept" });
		expect(warningKeys(actor)).not.toContain("spycraft.warnings.caliberOver");
		// Picked after the fall, a Caliber III item reaches only Caliber II.
		const [late] = await actor.createEmbeddedDocuments("Item", [gearItem("Smoke scanner", "mission", "$500", 3)]);
		expect(warningKeys(actor), "picked after the fall").toContain("spycraft.warnings.caliberOver");
		await late.delete();
		expect(warningKeys(actor)).not.toContain("spycraft.warnings.caliberOver");

		const dice = setting("gcActionDice");
		await raiseCaliber();
		expect(setting("missionCaliber")).toBe(3);
		expect(setting("gcActionDice") - dice, "the GC's 2 dice").toBe(2);
		await waitFor(() => actor.system.gear.reserve.bonusPicks === 1, { message: "the Reserve pick" });

		const count = game.messages.size;
		await endScene();
		const offer = await newMessage(count, (message) => flagOf(message, "gearSwap"), "the swap offer");
		const element = await rendered(offer, (html) => html.querySelector("[data-swap-action=swap]"));
		expectClean(element, "the swap offer");
		fillNext({ item: radio.id, caliber: 3, location: "city" });
		const before = game.messages.size;
		await clickCard(offer, "[data-swap-action=swap]");
		await newMessage(before, (message) => message.content.includes("Smoke radio"), "the swap card");
		expect(actor.items.get(radio.id), "turned in").toBe(undefined);
	});

	it("lets teammates pay part of a Request's dice, each asked first (p221)", async () => {
		await setSetting("missionCaliber", 2);
		const player = await makePlayer();
		const requester = await agent({ player, system: { gear: { reserve: { picks: { W: 3 } } } } });
		const teammate = await agent({ player, system: { actionDice: { value: 2 } } });
		const team = `team-${teammate.id}`;

		// The dice must come to the Caliber.
		fillNext({ category: "W", caliber: 2, diceSpent: 1, [team]: 0 });
		expect(await requestCheck(requester), "1 die short").toBe(null);
		expect(requester.system.gear.reserve.picks.W).toBe(3);

		// The teammate's player (here the GC, with no player on) says no: called off, nothing spent.
		fillNext({ category: "W", caliber: 2, diceSpent: 1, [team]: 1 });
		answerDialog(() => "no");
		expect(await requestCheck(requester), "declined").toBe(null);
		expect(requester.system.actionDice.value).toBe(3);
		expect(teammate.system.actionDice.value).toBe(2);
		expect(requester.system.gear.reserve.picks.W).toBe(3);

		fillNext({ category: "W", caliber: 2, diceSpent: 1, [team]: 1 });
		answerDialog(() => "yes");
		const card = await withDice([[15, 20]], () => requestCheck(requester));
		expect(requester.system.actionDice.value).toBe(2);
		expect(teammate.system.actionDice.value).toBe(1);
		expect(requester.system.gear.reserve.picks.W).toBe(2);
		const element = await rendered(card);
		expect(element.innerText).toContain(teammate.name);
		expectClean(element, "the Request card");
	});
});
