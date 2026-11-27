/**
 * M140: what things cost, played through the system's own documents. A single check's Project Investment paid as it's
 * made (p103–104, p124, p129, p142–143), Modify's lost materials (p129, p142), a Canvass Area's money (p138), the buyer's
 * trust before Restricted items are sold (p167), recharging and plugging in (p226, p229), refuelling and the fuel
 * upgrade's loads, and a vehicle upgrade's price and time worked out for its vehicle (Table 4.28, p247).
 *
 * The upgrades and gear named come from the compendiums. Dice are set where an outcome is tested.
 */
import { powerStatus } from "../../module/actions/battery.js";
import { cashOf } from "../../module/actions/cash.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { refuelVehicle } from "../../module/actions/vehicles.js";
import { cardState } from "../../module/chat/check-card.js";
import { money } from "../../module/i18n.js";
import { FRESH_POWER } from "../../module/rules/battery.js";
import { gearPlayContext, runGearPlay } from "../../module/sheets/gear-play.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, sceneWithTokens, stage, waitFor } from "./harness.js";
import {
	FUNDED, SLOW, advanceClock, applyResult, clickCard, fillNext, linked, loc, newMessage, releaseTargets, rendered, rollGcCheck, setDc, setSetting,
	tokenOf, tokensDrawn, warnedBy, warningKeys, withDice
} from "./helpers.js";
import { endScene } from "../../module/actions/scene.js";

/** Give an actor an item made from data. */
async function own(actor, data) {
	const [item] = await actor.createEmbeddedDocuments("Item", [data]);
	return item;
}

/** An Electronic gear pick. */
const electronic = (name, system = {}) => ({ name, type: "gear", system: { category: "E", caliber: 1, ...system } });

/** The roll dialog's answer for an item check: the kit is to hand. */
const KIT = { values: { gearGrade: "1" } };

/** An agent's cash on hand now. */
const onHand = (actor) => cashOf(game.actors.get(actor.id) ?? actor).onHand;

/** A card's text as it renders. */
const cardText = async (message) => (await rendered(message)).textContent;

/** A message's text as it reads, the HTML escapes undone. */
function textOf(message) {
	const holder = document.createElement("div");
	holder.innerHTML = message.content;
	return holder.textContent;
}

/** Apply a card, waiting for the report that holds the localized line. */
async function applyFor(card, key, data) {
	const count = game.messages.size;
	await applyResult(card);
	const text = loc(key, data);
	return newMessage(count, (message) => textOf(message).includes(text), `a card saying "${text}"`);
}

/** As the GC, spend action dice from the pool to turn a card's error into a critical failure. */
async function activateError(card, dice = 1) {
	stage(`activating the error with ${dice}`);
	await setSetting("gcActionDice", 6);
	fillNext({ value: dice });
	await clickCard(card, "[data-check-action=error]");
	await waitFor(() => cardState(game.messages.get(card.id))?.errorDice === dice, { message: `${dice} error dice on the card` });
}

/** An agent and an NPC buyer on a scene, the buyer targeted. */
async function sellerAndBuyer(name = "Smoke Fence") {
	releaseTargets();
	const agent = await makeActor("agent", { ...linked, ...FUNDED });
	const buyer = await makeActor("npc", { name, ...linked });
	await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: buyer, x: 4, y: 2 }]);
	await tokensDrawn(agent, buyer);
	tokenOf(buyer).setTarget(true, { releaseOthers: true });
	return { agent, buyer };
}

/** Try to haggle as the seller of Restricted items up to a Caliber, answering the trust prompt. */
function sellRestricted(agent, caliber, { trust = "yes" } = {}) {
	fillNext({});
	fillNext({ side: "seller", value: 1000, items: 1, restricted: String(caliber) });
	if (trust) answerDialog(() => trust);
	return withDice([[15, 20]], () => rollSkillCheck(agent, "streetwise", { check: "haggle" }));
}

describe("m140-costs", () => {
	it("a Repair pays Table 2.8's Medium money at the item's Complexity, and is refused without it (p103–104, p129)", async () => {
		const agent = await makeActor("agent");
		const radio = await own(agent, electronic("Smoke radio", { caliber: 1, complexity: "20/+1", failedSaves: 1 }));
		expect(radio.system.condition).toBe("broken");
		expect(onHand(agent), "Spending Cash 1").toBe(100);
		const count = game.messages.size;
		const warnings = await warnedBy(() => rollGcCheck(agent, "electronics", "repair", KIT));
		expect(warnings.join(" ")).toContain(money(250));
		expect(game.messages.size, "no card").toBe(count);
		expect(onHand(agent)).toBe(100);
		await agent.update({ "system.wealth.spendingCash": 10 });
		await waitFor(() => onHand(agent) === 10000, { message: "$10,000 on hand" });
		const card = await rollGcCheck(agent, "electronics", "repair", { ...KIT, natural: 2 });
		expect(cardState(card).investment.paid, "DC 20's Medium column").toBe(250);
		await waitFor(() => onHand(agent) === 9750, { message: `$250 paid (${onHand(agent)})` });
		expect(agent.system.cashLedger.at(-1).amount).toBe(-250);
		expect(await cardText(card)).toContain(loc("spycraft.investment.paid", { cost: money(250) }));
	}, SLOW);

	it("an Optimize pays the Low column at the item's Complexity, not its own DC (p129, p142)", async () => {
		const agent = await makeActor("agent", FUNDED);
		await own(agent, electronic("Smoke scanner", { powerRating: "3", complexity: "25/+1" }));
		const card = await rollGcCheck(agent, "electronics", "optimize", KIT);
		expect(cardState(card).dc, "15 + 3 × 5").toBe(30);
		expect(cardState(card).investment.paid, "Complexity 25's Low column, not DC 30's $50").toBe(25);
		await waitFor(() => onHand(agent) === 9975, { message: "$25 paid" });
	}, SLOW);

	it("a Modify error pays half the upgrade's cost; a critical failure's lost materials bar it until paid (p129, p142)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const pistol = await own(agent, { name: "Smoke pistol", type: "weapon", system: { category: "servicePistol", complexity: "15/+0" } });
		const sight = await own(agent, { name: "Smoke laser sight", type: "upgrade", system: { target: "weapon", complexity: "25/+1", streetValue: "$1,505" } });
		stage("the error");
		const error = await rollGcCheck(agent, "mechanics", "modify", { ...KIT, natural: 1 });
		await setDc(error, 99);
		await applyFor(error, "spycraft.repair.modifyPaid", { cost: money(753) });
		expect(onHand(agent), "half of $1,505, rounded up").toBe(10000 - 753);
		await endScene();
		stage("the critical failure");
		const critical = await rollGcCheck(agent, "mechanics", "modify", { ...KIT, natural: 1 });
		await setDc(critical, 99);
		await activateError(critical, 1);
		fillNext({ choice: "lost" });
		await applyFor(critical, "spycraft.repair.materialsOwed", { cost: money(1505), upgrade: sight.name });
		await waitFor(() => sight.system.materialsLost === 1505, { message: "the materials owed" });
		expect(pistol.system.fault, "not faulty").toBeFalsy();
		const warnings = await warnedBy(() => rollGcCheck(agent, "mechanics", "modify", KIT));
		expect(warnings.join(" ")).toContain(loc("spycraft.repair.materialsBarred", { upgrade: sight.name }));
		expect(gearPlayContext(sight).lines).toContain(loc("spycraft.repair.materialsLostLine", { cost: money(1505) }));
		await runGearPlay(sight, "payMaterials");
		await waitFor(() => sight.system.materialsLost === null, { message: "the materials paid for" });
		expect(onHand(agent)).toBe(10000 - 753 - 1505);
	}, SLOW);

	it("a Modify error on an upgrade that came as a gear pick pays half its street value too (p129, p142; Q5)", async () => {
		const agent = await makeActor("agent", FUNDED);
		await own(agent, { name: "Smoke pistol", type: "weapon", system: { category: "servicePistol", complexity: "15/+0" } });
		await own(agent, {
			name: "Smoke issued sight", type: "upgrade", system: { target: "weapon", complexity: "25/+1", streetValue: "$1,500", pick: { source: "mission", category: "W" } }
		});
		const error = await rollGcCheck(agent, "mechanics", "modify", { ...KIT, natural: 1 });
		await setDc(error, 99);
		await applyFor(error, "spycraft.repair.modifyPaid", { cost: money(750) });
		expect(onHand(agent), "half of $1,500").toBe(10000 - 750);
	}, SLOW);

	it("a Canvass Area must have its money on hand, and the GC's Apply pays it: narrow, extreme risk, 1 extra spend is $400 at DC 35 (p138)", async () => {
		const picks = [
			{ group: "area", row: "narrow" }, { group: "information", row: "rumors" }, { group: "risk", row: "extreme" },
			{ group: "spending", row: "extraMoney", count: 1 }
		];
		const poor = await makeActor("agent");
		fillNext({ dcTable: JSON.stringify({ name: "canvassArea", picks }) });
		const warnings = await warnedBy(() => withDice([[12, 20]], () => rollSkillCheck(poor, "investigation", { check: "canvassArea" })));
		expect(warnings.join(" ")).toContain(money(400));
		const agent = await makeActor("agent", FUNDED);
		fillNext({ dcTable: JSON.stringify({ name: "canvassArea", picks }) });
		fillNext({ place: "Smoke Docks" });
		const card = await withDice([[12, 20]], () => rollSkillCheck(agent, "investigation", { check: "canvassArea" }));
		expect(cardState(card).dc).toBe(35);
		await applyFor(card, "spycraft.findings.paid", { name: agent.name, cost: money(400) });
		expect(onHand(agent)).toBe(9600);
		expect(agent.system.cashLedger.at(-1).amount).toBe(-400);
	}, SLOW);

	it("selling Restricted items waits on the buyer's trust: a team Impress check at −5 a Caliber, whose failure bars the Haggle (p167)", async () => {
		const { agent, buyer } = await sellerAndBuyer();
		stage("no trust yet: the check is made instead");
		const count = game.messages.size;
		expect(await sellRestricted(agent, 3), "no Haggle yet").toBeFalsy();
		const trust = await newMessage(count, (message) => cardState(message)?.apply?.kind === "restrictedTrust", "the trust check");
		const state = cardState(trust);
		expect(state.skill).toBe("impress");
		expect(state.oppose.check).toBe("resolve.resistImpress");
		expect(state.apply.patient.uuid).toBe(buyer.uuid);
		expect(state.modifiers.some((entry) => entry.value === -15), "−5 × Caliber III").toBe(true);
		stage("the buyer wins");
		await setDc(trust, 99);
		await applyFor(trust, "spycraft.haggle.restricted.lost", { name: agent.name, buyer: buyer.name });
		const warnings = await warnedBy(() => sellRestricted(agent, 3, { trust: null }));
		expect(warnings.join(" ")).toContain(loc("spycraft.haggle.restricted.barred", { name: buyer.name }));
		stage("another buyer, won over");
		const other = await sellerAndBuyer("Smoke Collector");
		const before = game.messages.size;
		await sellRestricted(other.agent, 1);
		const won = await newMessage(before, (message) => cardState(message)?.apply?.kind === "restrictedTrust", "the second trust check");
		expect(cardState(won).modifiers.some((entry) => entry.value === -5), "−5 at Caliber I").toBe(true);
		await setDc(won, 1);
		await applyFor(won, "spycraft.haggle.restricted.won", { name: other.agent.name, buyer: other.buyer.name });
		const haggle = await sellRestricted(other.agent, 1, { trust: null });
		expect(cardState(haggle).apply.kind, "the Haggle goes ahead").toBe("haggle");
	}, SLOW);

	it("a recharge costs 1/100 of the street value from cash on hand: $15 for a $1,500 laptop (p226)", async () => {
		const agent = await makeActor("agent");
		const laptop = await own(agent, electronic("Smoke laptop", { battery: "2 hrs.", streetValue: "$1,500" }));
		await laptop.update({ "system.power": { ...FRESH_POWER, used: 7200, depleted: true, dry: true } });
		fillNext({ choice: "cash" });
		await runGearPlay(laptop, "recharge");
		await waitFor(() => !laptop.system.power.dry, { message: "recharged" });
		expect(onHand(agent)).toBe(85);
		expect(agent.system.cashLedger.at(-1).amount).toBe(-15);
	}, SLOW);

	it("a plugged-in tactical radio recharges free, full after 2 of its 8 hours (Table 4.9 †, p229)", async () => {
		const agent = await makeActor("agent");
		const [radio] = await giveItems(agent, "gear", ["Radio, tactical or headset"]);
		expect(radio.system.batteryLife.rechargePlug).toBe(2 * 3600);
		await radio.update({ "system.power": { ...FRESH_POWER, used: 8 * 3600, depleted: true, rolls: 2 } });
		await runGearPlay(radio, "plug");
		await waitFor(() => radio.system.power.plugged, { message: "plugged in" });
		await advanceClock(2 * 3600 - 60);
		expect(powerStatus(radio).depleted, "not yet").toBe(true);
		await advanceClock(60);
		expect(powerStatus(radio).depleted, "full").toBe(false);
		await runGearPlay(radio, "plug");
		await waitFor(() => !radio.system.power.plugged && !radio.system.power.depleted, { message: "unplugged, full" });
		expect(onHand(agent), "nothing paid").toBe(100);
	}, SLOW);

	it("Refuel spends the fuel upgrade's 2 loads first, then $10 an hour of range from the driver's cash (Table 4.28, p247)", async () => {
		const driver = await makeActor("agent");
		const car = await makeActor("vehicle", {
			name: "Smoke Hatchback", system: { vehicleType: "standardGround", size: "M (1×2)", rangeFuel: "7/G", driver: driver.uuid, fuelUsed: 120 }
		});
		const [fuel] = await giveItems(car, "upgrades", ["Fuel, 2 full loads"]);
		for (const left of [1, 0]) {
			expect(await refuelVehicle(car)).toBe(true);
			await waitFor(() => fuel.system.loadsUsed === 2 - left && car.system.fuelUsed === 0, { message: `${left} loads left` });
			await car.update({ "system.fuelUsed": 60 });
		}
		fillNext({ choice: "cash" });
		expect(await refuelVehicle(car)).toBe(true);
		await waitFor(() => onHand(driver) === 30, { message: `$70 paid (${onHand(driver)})` });
		expect(car.system.fuelUsed).toBe(0);
	}, SLOW);

	it("a vehicle upgrade's price and time are worked out for its vehicle's Size, and a factory upgrade wants a requested vehicle (Table 4.28, p247)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const truck = await own(agent, {
			name: "Smoke box truck", type: "vehicle",
			system: { vehicleType: "heavyGround", size: "H (2×4)", streetValue: "$40,000", rangeFuel: "8/D", pick: { source: "possession", category: "V" } }
		});
		const [paint] = await giveItems(agent, "upgrades", ["Custom appearance, kit"]);
		const card = await rollGcCheck(agent, "mechanics", "modify", KIT);
		const text = await cardText(card);
		expect(text, "$5,000/×2 once over Large").toContain(loc("spycraft.repair.modifyPrice", { value: money(10000) }));
		expect(text, "48 hrs/×2").toContain("96 hrs");
		await setDc(card, 1);
		await applyResult(card);
		await waitFor(() => paint.system.installedIn === truck.id, { message: "the paint installed" });
		expect(gearPlayContext(paint).lines).toContain(loc("spycraft.vehicleUpgrades.terms", { vehicle: truck.name, value: money(10000), time: "96 hrs" }));
		await endScene();
		const [factory] = await giveItems(agent, "upgrades", ["Acceleration increase (stage I), factory"]);
		const factoryCard = await rollGcCheck(agent, "mechanics", "modify", KIT);
		const factoryText = await cardText(factoryCard);
		expect(factoryText, "10% of $40,000").toContain(loc("spycraft.repair.modifyPrice", { value: money(4000) }));
		expect(factoryText).toContain(loc("spycraft.vehicleUpgrades.misfit.factory"));
		await factory.update({ "system.installedIn": truck.id });
		await waitFor(() => warningKeys(agent).includes("spycraft.warnings.vehicleUpgrade.factory"), { message: "the factory warning on the possession" });
	}, SLOW);
});
