/**
 * M96: partners. Animal Partner's animal, a special character at the holder's career level − 2 that spends their
 * action dice and costs Reputation when it dies (p203); Personal Lieutenant's agent, held to the feat's limits (p206).
 */
import { adjustAgentDice, diceHolder, rollerDice } from "../../module/actions/action-dice.js";
import { extraDice, gainDice, gainPoolDice } from "../../module/actions/bonus-dice.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { partnerLoss } from "../../module/rules/partners.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { SLOW, fillNext, giveFeats, linked } from "./helpers.js";

/** An agent of so many levels in a class, its prerequisites cleared. */
async function classAgent(name, levels) {
	const actor = await makeActor("agent", linked);
	const [cls] = await giveItems(actor, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await actor.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	return actor;
}

/** The action rule a feat brings for a partner of a kind. */
const partnerAction = (agent, kind) => waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule.partner === kind), { message: `the ${kind} action` });

/** The animal partners in the world for an agent. */
const animalsOf = (agent) => game.actors.filter((actor) => actor.type === "npc" && actor.system.partner === agent.id);

/** Take the work dog as an animal partner, trained to attack and guard on command. */
async function takeDog(agent, action) {
	const dog = (await game.packs.get(`${SYSTEM_ID}.npcs`).getIndex()).find((entry) => entry.name === "Dog, Work");
	fillNext({ npc: dog.uuid, trained1: "attackOnCommand", trained2: "guardOnCommand", name: "Smoke Rex" });
	return useFeatAction(agent, action.ref);
}

describe("M96 partners", () => {
	it("Animal Partner makes a special character at the holder's career level − 2, with its vitality a grade higher (p203)", async () => {
		const agent = await classAgent("Soldier", 8);
		await giveFeats(agent, ["Animal Partner"]);
		const action = await partnerAction(agent, "animal");
		expect(await takeDog(agent, action)).toBe(true);
		const rex = await waitFor(() => animalsOf(agent)[0], { message: "the animal partner" });
		expect(rex.name).toBe("Smoke Rex");
		expect(rex.system.special).toBe(true);
		expect(rex.system.group).toBe(false);
		expect(rex.system.threatLevels.used).toBe(6);
		expect(rex.system.trainer).toBe(agent.id);
		expect(rex.system.dispositionToward(agent.id)).toBe("helpful");
		const keys = rex.system.qualities.map((entry) => entry.key);
		expect(keys).toContain("attackOnCommand");
		expect(keys).toContain("guardOnCommand");
		// A Medium dog gains Wolf Pack Mastery.
		expect(rex.items.some((item) => item.name === "Wolf Pack Mastery")).toBe(true);
		expect(rex.system.vitality.max).toBeGreaterThan(0);
		expect(rex.system.wounds.max).toBeGreaterThan(0);
		// Its statistics follow the holder's level.
		await agent.update({ "system.advancement": [...agent.system.advancement, { class: agent.system.advancement[0].class, vitality: 6, attribute: "" }] });
		await waitFor(() => rex.system.threatLevels.used === 7, { message: "the partner's Threat Level following the holder" });
	}, SLOW);

	it("spends its holder's action dice, and one partner per copy of the feat (p203)", async () => {
		const agent = await classAgent("Soldier", 4);
		await giveFeats(agent, ["Animal Partner"]);
		await agent.update({ "system.actionDice.value": 3 });
		const action = await partnerAction(agent, "animal");
		expect(await takeDog(agent, action)).toBe(true);
		const rex = await waitFor(() => animalsOf(agent)[0], { message: "the animal partner" });
		expect(diceHolder(rex)).toBe(agent);
		const dice = rollerDice(rex);
		expect(dice.gc).toBe(false);
		expect(dice.value).toBe(3);
		expect(await useFeatAction(agent, action.ref), "a second partner").toBe(false);
	}, SLOW);

	it("costs Reputation when it dies, and waits for the next mission to be replaced (p203)", async () => {
		const agent = await classAgent("Soldier", 5);
		await giveFeats(agent, ["Animal Partner"]);
		const action = await partnerAction(agent, "animal");
		expect(await takeDog(agent, action)).toBe(true);
		const rex = await waitFor(() => animalsOf(agent)[0], { message: "the animal partner" });
		const before = agent.system.reputation;
		const { amount } = partnerLoss(5, "faction");
		await rex.toggleStatusEffect("dead", { active: true });
		await waitFor(() => agent.system.reputation === before - amount, { message: "the Reputation lost" });
		await waitFor(() => (agent.getFlag(SYSTEM_ID, "partnersLost") ?? []).length === 1, { message: "the loss noted" });
		expect(await useFeatAction(agent, action.ref), "no replacement this mission").toBe(false);
		// Dead twice is charged once.
		await rex.toggleStatusEffect("dead", { active: false });
		await rex.toggleStatusEffect("dead", { active: true });
		expect(agent.system.reputation).toBe(before - amount);
	}, SLOW);

	it("Personal Lieutenant makes an agent held to the feat: half the level, 1 action die, no Wealth (p206)", async () => {
		const agent = await classAgent("Soldier", 8);
		const [feat] = await giveFeats(agent, ["Personal Lieutenant"]);
		expect(feat.getFlag(SYSTEM_ID, "takenAt")).toBe(8);
		const action = await partnerAction(agent, "lieutenant");
		fillNext({ name: "Smoke Lieutenant" });
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		const lieutenant = await waitFor(() => game.actors.find((actor) => actor.type === "agent" && actor.system.lieutenant === agent.id), { message: "the lieutenant" });
		lieutenant.sheet?.close();
		expect(lieutenant.name).toBe("Smoke Lieutenant");
		expect(lieutenant.system.lieutenantAllowed()).toBe(4);
		expect(lieutenant.system.actionDice.count).toBe(1);
		expect(lieutenant.system.wealth.total).toBe(0);
		expect(lieutenant.system.pointBuy.budget).toBe(32);
		// Never more than its 1 die, whatever gives them: a GC's correction, a gain of the pool's size or another's.
		expect(lieutenant.system.actionDice.max).toBe(1);
		await adjustAgentDice(lieutenant, 3);
		expect(lieutenant.system.actionDice.value).toBe(1);
		await gainPoolDice(lieutenant, 2, { lasts: "scene", source: "Smoke" });
		await gainDice(lieutenant, { die: 4, count: 2 });
		expect(lieutenant.system.actionDice.value).toBe(1);
		expect(extraDice(lieutenant)).toEqual([]);
		// Five levels is one too many.
		const [cls] = await giveItems(lieutenant, "classes", "Soldier");
		await lieutenant.update({ "system.advancement": Array.from({ length: 5 }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
		await waitFor(() => lieutenant.system.warnings.some((entry) => entry.key === "spycraft.warnings.lieutenant.level"), { message: "the level warning" });
		// Two more levels for the holder, one more for the lieutenant.
		await agent.update({ "system.advancement": [...agent.system.advancement, ...Array.from({ length: 2 }, () => ({ class: agent.system.advancement[0].class, vitality: 6, attribute: "" }))] });
		await waitFor(() => lieutenant.system.lieutenantAllowed() === 5, { message: "the lieutenant's level following the holder" });
		await waitFor(() => !lieutenant.system.warnings.some((entry) => entry.key === "spycraft.warnings.lieutenant.level"), { message: "the level warning gone" });
		expect(await useFeatAction(agent, action.ref), "a second lieutenant").toBe(false);
	}, SLOW);
});
