/**
 * M105: fixes against the book. An NPC's rules count its starting action dice (p454), the Tactician's Orders give
 * their synergy (p84), a critical Bull Rush pushes further with the actor following (p357), and Finesse Basics'
 * finesse reaches the attack dialog (p180).
 */
import { fireBasics } from "../../module/actions/attack/weapons.js";
import { actorRules } from "../../module/actions/feat-rules.js";
import { startManeuver } from "../../module/actions/maneuvers.js";
import { lentQualities, weaponDescriptor } from "../../module/rules/feat-rules.js";
import { cardState } from "../../module/chat/check-card.js";
import { actionDice } from "../../module/rules/core-tables.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, importFromPack, it, makeActor, messagesSince, renderSheet, waitFor } from "./harness.js";
import {
	agentWithGear, attackFromSheet, click, clickCard, everyDie, fillNext, giveFeats, linked, newMessage, releaseTargets, tokenOf,
	tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
const contestOf = (message) => message?.flags?.[SYSTEM_ID]?.contest ?? null;

/** The square a token stands in. */
const squareOf = (actor) => {
	const token = tokenOf(actor).document;
	return { x: Math.round(token.x / canvas.scene.grid.size), y: Math.round(token.y / canvas.scene.grid.size) };
};

/** An agent with levels in one compendium class. */
async function classAgent(name, levels, data = {}) {
	const agent = await makeActor("agent", { ...linked, ...data });
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

describe("M105 fixes", () => {
	it("a Giant Brute's rages count its starting action dice, Table 1.3's at its Threat Level (p454)", async () => {
		const brute = await importFromPack("npcs", "Giant Brute");
		const rage = await waitFor(() => brute.system.rules?.find((rule) => rule.kind === "action" && rule.key === "rage"), { message: "the rage action" });
		const dice = actionDice(brute.system.careerLevel).count;
		expect(dice).toBeGreaterThan(0);
		expect(Number(rage.uses?.max), JSON.stringify(rage.uses)).toBe(dice);
	});

	it("the Tactician's Orders at Level 8 reach Cha mod + 1 allies with a +2 synergy (p84)", async () => {
		const tactician = await classAgent("Tactician", 8, { system: { attributes: { cha: { base: 14 } } } });
		const orders = await waitFor(() => tactician.system.rules?.find((rule) => rule.kind === "action" && rule.key === "orders"), { message: "the orders action" });
		expect(orders.orders?.bonus, JSON.stringify(orders)).toBe(2);
		expect(orders.max).toBe(Math.max(1, tactician.system.attributes.cha.mod + 1));
	});

	it("a critical Bull Rush pushes 2 squares and 1 more per 2 points, and the actor ends beside the target (p357)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", { ...linked, system: { skills: { athletics: { bought: [4] } } } });
		await agent.update({ "system.actionDice.value": 6 });
		const npc = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 3, y: 5, disposition: FRIENDLY }, { actor: npc, x: 4, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(agent, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		await startManeuver(agent, "bullRush");
		const contest = await newMessage(count, (message) => contestOf(message)?.kind === "maneuver", "the Bull Rush card");
		const sides = () => messagesSince(count).filter((message) => cardState(message)?.contest?.message === contest.id);
		await withDice(everyDie(20), async () => {
			await clickCard(contest, "[data-contest-action=roll][data-side=a]");
			await waitFor(() => sides().length === 1, { message: "the actor's check" });
		});
		// The actor's threat, activated with action dice, makes the win a critical one.
		const own = sides()[0];
		const state = cardState(own);
		fillNext({ value: Math.max(1, state.threatCost ?? 1) });
		await clickCard(own, "[data-check-action=threat]");
		await waitFor(() => cardOutcome(cardState(game.messages.get(own.id))).critical, { message: "the threat activated" });
		await withDice(everyDie(2), async () => {
			await clickCard(contest, "[data-contest-action=roll][data-side=b]");
			await waitFor(() => sides().length === 2, { message: "the target's check" });
		});
		await clickCard(game.messages.get(contest.id), "[data-contest-action=resolve]");
		const over = await waitFor(() => (contestOf(game.messages.get(contest.id))?.over ? game.messages.get(contest.id) : null), { message: "the contest over" });
		const lines = contestOf(over).lines.join(" | ");
		await waitFor(() => squareOf(npc).x >= 6, { message: `pushed 2 or more squares (at ${JSON.stringify(squareOf(npc))}): ${lines}` });
		await waitFor(() => squareOf(npc).x - squareOf(agent).x === 1, { message: `the actor beside the target (${JSON.stringify([squareOf(agent), squareOf(npc)])}): ${lines}` });
		expect(squareOf(agent).y).toBe(5);
	});

	// F-064: Finesse is the attacker's choice (p303), so its box starts ticked only when Dexterity gives more damage.
	it("the finesse box starts ticked only when Dexterity beats Strength for damage (F-064)", async () => {
		releaseTargets();
		const agent = await agentWithGear(["Sword, broad"]);
		await agent.update({ "system.proficiencies": [...new Set([...(agent.system.proficiencies ?? []), "edged"])] });
		await giveFeats(agent, ["Finesse Basics"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "addQualities"), { message: "Finesse Basics' rules" });
		const sword = agent.items.find((item) => item.name === "Sword, broad");
		const ticked = async () => {
			let seen = null;
			answerDialog((_dialog, element) => {
				seen = element.querySelector("[name=finesse]")?.checked ?? null;
			});
			const sheet = await renderSheet(agent);
			sheet.changeTab("main", "primary", { force: true });
			const count = game.messages.size;
			await withDice(everyDie(15), async () => {
				await click(sheet.element, `[data-item-id="${sword.id}"] [data-action="rollAttack"]`);
				await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
			});
			return seen;
		};
		// Strength 16 (+3) against Dexterity 14 (+2): Strength's the better.
		await agent.update({ "system.attributes.str.base": 16, "system.attributes.dex.base": 14 });
		expect(await ticked(), "unticked when it lowers the damage").toBe(false);
		// Strength 10 (+0) against Dexterity 16 (+3): Dexterity's the better.
		await agent.update({ "system.attributes.str.base": 10, "system.attributes.dex.base": 16 });
		expect(await ticked(), "ticked when it raises it").toBe(true);
	});

	it("Finesse Basics gives a 1-handed sword the finesse box in the attack dialog (p180)", async () => {
		releaseTargets();
		const agent = await agentWithGear(["Sword, broad"]);
		await agent.update({ "system.proficiencies": [...new Set([...(agent.system.proficiencies ?? []), "edged"])] });
		await giveFeats(agent, ["Finesse Basics"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "addQualities"), { message: "Finesse Basics' rules" });
		const sword = agent.items.find((item) => item.name === "Sword, broad");
		const descriptor = weaponDescriptor(sword.system, { name: sword.name, id: sword.id, category: sword.system.category });
		expect(lentQualities(actorRules(agent), descriptor), JSON.stringify(descriptor)).toEqual(["FIN"]);
		expect(fireBasics(agent, sword, sword.system.qualityList ?? []).sighted.trained, "trained with the sword").toBe(true);
		// The dialog's fill fails unless the finesse box is there.
		const card = await withDice(everyDie(15), () => attackFromSheet(agent, sword, { finesse: true }));
		expect(cardState(card)?.attack).toBeTruthy();
	});
});
