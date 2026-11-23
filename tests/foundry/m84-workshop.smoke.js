/**
 * M84: fixing, building and taking things apart. Manual Adjustment's whack reverses a failed Mechanics check up to DC
 * class level + 20, even an error, spending a use (p52–53); Weapon Focus makes a weapon's Repair 10 easier (p178);
 * Breakdown reads a Disable check's time at the Complexity 10 lower (p78), and every Disable card shows its time from
 * the item's Complexity (p141); False Start's card line on a failed check longer than 1 round (p202).
 *
 * The abilities come from their compendium classes, the feats from the compendium's feats.
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { investmentTimeText } from "../../module/actions/check-fields.js";
import { actorRules, usesLeftFor } from "../../module/actions/feat-rules.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { FUNDED, SLOW, advanceClock, clickCard, everyDie, fillNext, giveFeats, loc, newMessage, rendered, rollGcCheck, withDice } from "./helpers.js";

/** An agent with levels in one compendium class. */
async function classAgent(name, levels, data = {}) {
	const agent = await makeActor("agent", { ...FUNDED, ...data });
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	return agent;
}

/** A broken weapon of a category, at a Complexity. */
async function brokenWeapon(actor, name, category, complexity) {
	const [item] = await actor.createEmbeddedDocuments("Item", [{ name, type: "weapon", system: { category, complexity, failedSaves: 1 } }]);
	await waitFor(() => actor.items.get(item.id)?.system.condition === "broken", { message: `${name} broken` });
	return actor.items.get(item.id);
}

/** The check dialog's answer for an item check: the kit is to hand. */
const KIT = { values: { gearGrade: "1" } };

/** A check card's state as it is now. */
const current = (message) => cardState(game.messages.get(message.id));

/** A message's text as it reads, the HTML escapes undone. */
function textOf(message) {
	const holder = document.createElement("div");
	holder.innerHTML = game.messages.get(message.id).content;
	return holder.textContent;
}

describe("m84 fixing, building and taking things apart", () => {
	it("Manual Adjustment: a whack reverses a failed Mechanics check, even an error, for a use (p52–53)", async () => {
		const wheelman = await classAgent("Wheelman", 2);
		await waitFor(() => actorRules(wheelman).some((rule) => rule.key === "manualAdjustment"), { message: "the rule" });
		const rule = actorRules(wheelman).find((entry) => entry.key === "manualAdjustment");
		const before = usesLeftFor(wheelman)(rule);
		expect(before).toBeGreaterThan(0);
		const pistol = await brokenWeapon(wheelman, "Smoke whacked pistol", "servicePistol", "20/+1");
		// A natural 2 errs untrained (p94) and fails DC 20, at most class level 2 + 20.
		const card = await rollGcCheck(wheelman, "mechanics", "repair", { ...KIT, natural: 2 });
		expect(current(card).dc).toBe(20);
		expect(current(card).manualAdjustment, "class level + 20").toBe(22);
		expect(cardOutcome(current(card)).success).toBe(false);
		expect(cardOutcome(current(card)).error, "an error, not yet activated").toBe(true);
		await rendered(card, (html) => html.querySelector("[data-check-action=whack]"));
		await clickCard(card, "[data-check-action=whack]");
		await waitFor(() => current(card)?.whacked, { message: "the whack recorded" });
		const outcome = cardOutcome(current(card));
		expect(outcome.success).toBe(true);
		expect(outcome.whacked).toBe(true);
		expect(outcome.result, "counted as the DC").toBe(20);
		expect(outcome.error).toBe(false);
		expect(outcome.canActivateError, "no error left to activate").toBe(false);
		await waitFor(() => usesLeftFor(wheelman)(rule) === before - 1, { message: "a use spent" });
		const element = await rendered(card, (html) => !html.querySelector("[data-check-action=whack]"));
		expect(element.textContent).toContain(loc("spycraft.workshop.whacked", { dc: 20, rolled: outcome.rolled }));
		expect(pistol.system.condition).toBe("broken");
	}, SLOW);

	it("Manual Adjustment offers no whack past the class level + 20, nor on Electronics before Level 11 (p53)", async () => {
		const wheelman = await classAgent("Wheelman", 2);
		await waitFor(() => actorRules(wheelman).some((rule) => rule.key === "manualAdjustment"), { message: "the rule" });
		await brokenWeapon(wheelman, "Smoke stubborn rifle", "assaultRifle", "25/+1");
		const card = await rollGcCheck(wheelman, "mechanics", "repair", { ...KIT, natural: 5 });
		expect(current(card).dc).toBe(25);
		expect(cardOutcome(current(card)).success).toBe(false);
		const element = await rendered(card);
		expect(element.querySelector("[data-check-action=whack]"), "DC 25 is past 22").toBe(null);
		await wheelman.createEmbeddedDocuments("Item", [{ name: "Smoke dead radio", type: "gear", system: { category: "E", caliber: 1, complexity: "15/+0", failedSaves: 1 } }]);
		const radio = await rollGcCheck(wheelman, "electronics", "repair", { ...KIT, natural: 5 });
		expect(current(radio).manualAdjustment ?? null, "Electronics only from Level 11").toBe(null);
	}, SLOW);

	it("Weapon Focus makes a weapon's Repair 10 easier, only for its proficiency (p178)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const [feat] = await giveFeats(agent, ["Weapon Focus"]);
		await feat.update({ "system.pick": "handgun" });
		await waitFor(() => (agent.system.featEffects?.weaponWorkFocus ?? []).includes("handgun"), { message: "the focus" });
		await brokenWeapon(agent, "Smoke focused pistol", "servicePistol", "25/+1");
		const pistol = await rollGcCheck(agent, "mechanics", "repair", { ...KIT, natural: 15 });
		expect(current(pistol).dc, "25 − 10").toBe(15);
		expect(textOf(pistol)).toContain(loc("spycraft.workshop.weaponFocus", { dc: 15 }));
		// Table 2.8's time and money still go by the Complexity, 25, not the lower DC (p103–104).
		expect(current(pistol).investment?.base, "priced at the Complexity").toBe(25);
		expect(textOf(pistol), "Table 2.8 Medium at DC 25").toContain(investmentTimeText({ formula: "2d4", unit: "hour" }));
		const plain = await makeActor("agent", FUNDED);
		await brokenWeapon(plain, "Smoke plain pistol", "servicePistol", "25/+1");
		const unfocused = await rollGcCheck(plain, "mechanics", "repair", { ...KIT, natural: 15 });
		expect(current(unfocused).dc, "no Weapon Focus").toBe(25);
	}, SLOW);

	it("a Disable card shows its time from the Complexity, and Breakdown reads it 10 lower (p78, p141)", async () => {
		const timeLine = (formula) => loc("spycraft.investment.free", { time: investmentTimeText({ formula, unit: "round" }) });
		const plain = await makeActor("agent", FUNDED);
		await brokenWeapon(plain, "Smoke plain target", "servicePistol", "30/+1");
		const card = await rollGcCheck(plain, "mechanics", "disable", { ...KIT, natural: 15 });
		expect(textOf(card), "Table 2.8 Low at DC 30").toContain(timeLine("3d4"));
		const inventor = await classAgent("Inventor", 4);
		await waitFor(() => actorRules(inventor).some((rule) => rule.key === "timeComplexity"), { message: "Breakdown" });
		await brokenWeapon(inventor, "Smoke inventor target", "servicePistol", "30/+1");
		const quick = await rollGcCheck(inventor, "mechanics", "disable", { ...KIT, natural: 15 });
		expect(textOf(quick), "read at DC 20").toContain(timeLine("1d4"));
	}, SLOW);

	it("False Start: a failed check longer than 1 round says where it may begin again (p202)", async () => {
		const agent = await makeActor("agent", FUNDED);
		const [feat] = await giveFeats(agent, ["False Start"]);
		await feat.update({ "system.choice": "survivalist" });
		await waitFor(() => actorRules(agent).some((rule) => rule.key === "falseStart"), { message: "the rule" });
		const line = loc("spycraft.workshop.falseStart", { point: loc("spycraft.workshop.restart.tenMinutes") });
		const roll = async (face, dc) => {
			const count = game.messages.size;
			fillNext({});
			await withDice(everyDie(face), () => rollSkillCheck(agent, "athletics", { check: "forcedMarch", dc }));
			return newMessage(count, (message) => cardState(message)?.actor === agent.uuid, "the Forced March card");
		};
		const failed = await roll(5, 30);
		expect(cardOutcome(current(failed)).success).toBe(false);
		expect(textOf(failed), "1 hour restarts at the next 10 minutes").toContain(line);
		// Begun again at the restart point: the retry waits 10 minutes, not the hour (p104, p202; M141).
		await advanceClock(600);
		const passed = await roll(19, 5);
		expect(textOf(passed)).not.toContain(line);
	}, SLOW);
});
