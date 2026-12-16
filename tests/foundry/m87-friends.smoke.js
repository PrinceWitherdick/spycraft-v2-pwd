/**
 * M87: friends on call. Backup's friend arriving hours later (p37), Old Debts (p36), a city's helpers (p44) and
 * Security Detail's new detail by Request check (p79).
 */
import { comingTo } from "../../module/actions/companions.js";
import { rollerContext, useFeatAction } from "../../module/actions/feat-rules.js";
import { abilityKey } from "../../module/rules/classes.js";
import { SYSTEM_ID, packId } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { SLOW, advanceClock, cardElement, clickCard, fillNext, flagOf, linked, loc, newMessage, setSetting, setting, viewScene, withDice } from "./helpers.js";

/**
 * An agent with levels in one compendium class, and options picked for its abilities.
 * @param {string} name
 * @param {number} levels
 * @param {[string, string][]} [picks] Ability names and option keys.
 * @returns {Promise<Actor>}
 */
async function classAgent(name, levels, picks = []) {
	const agent = await makeActor("agent", linked);
	const [cls] = await giveItems(agent, "classes", name);
	// An expert class's entry requirements (the Politico's) don't matter here.
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	return agent;
}

/** The agent's action rule with this field, once their rules hold it; a timeout names the actions they do hold. */
async function actionWith(agent, field) {
	try {
		return await waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule[field]), { timeout: 20_000, message: `the ${field} action` });
	} catch (error) {
		const held = (agent.system.rules ?? []).filter((rule) => rule.kind === "action").map((rule) => rule.key).join(", ");
		throw new Error(`${error.message}; actions held: ${held || "none"} (levels ${agent.system.advancement?.length})`, { cause: error });
	}
}

/** Some of an object's fields, in order (the harness has no toMatchObject). */
const fields = (object, keys) => keys.map((key) => object?.[key]);

/** Move a period counter on, as a new scene or mission does. */
const nextCount = (key) => setSetting(key, (Number(setting(key)) || 1) + 1);

/** The companions an actor called in. */
const calledBy = (agent) => game.actors.filter((actor) => actor.getFlag(SYSTEM_ID, "companion")?.owner === agent.uuid);

/** Wait for an agent's first companion. */
const firstCalled = (agent, what) => waitFor(() => calledBy(agent)[0] ?? null, { message: what });

/** A standard NPC sample from the npcs compendium. */
async function sample(name) {
	const pack = game.packs.get(packId("npcs"));
	const entry = (await pack.getIndex()).find((row) => row.name === name);
	return pack.getDocument(entry._id);
}

/** The card announcing someone on their way to an agent, posted since `count`. */
const dueCard = (agent, count) => newMessage(count, (message) => flagOf(message, "companionDue")?.owner === agent.uuid, "the card announcing them");

describe("m87-friends", () => {
	it("Backup calls a friend of the stage's Tier with a Grade VIII skill, who arrives hours later and leaves as that scene ends (p37)", async () => {
		const agent = await classAgent("Faceman", 5);
		const action = await actionWith(agent, "backup");
		expect(action.backup).toEqual({ stage: 1 });
		const bodyguard = await sample("Bodyguard");
		const before = game.time.worldTime;
		const count = game.messages.size;
		fillNext({ npc: bodyguard.uuid, skill: "science", gear: "a camera", name: "Smoke Friend" });
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		const card = await dueCard(agent, count);
		expect(card.content).toContain("a camera");
		const [due] = await waitFor(() => (comingTo(agent).length ? comingTo(agent) : null), { message: "the friend on their way" });
		expect(due.at - before >= 3600 && due.at - before <= 6 * 3600, `1d6 hours (${(due.at - before) / 3600})`).toBe(true);
		expect(calledBy(agent), "not here yet").toEqual([]);

		await advanceClock(6 * 3600);
		const friend = await firstCalled(agent, "the friend, once the hours pass");
		expect(friend.name).toBe("Smoke Friend");
		expect(friend.system.tier).toBe(1);
		expect(friend.system.skilled.find((entry) => entry.skill === "science")?.grade).toBe(8);
		expect(friend.system.equipment.gear.c1, "their gear pick").toBe(bodyguard.system.equipment.gear.c1 + 1);
		expect(friend.system.dispositionToward(agent.id)).toBe("supportive");
		expect(fields(friend.getFlag(SYSTEM_ID, "companion"), ["kind", "lasts", "key"])).toEqual(["ability", "scene", "backup"]);
		expect(comingTo(agent)).toEqual([]);
		expect(await useFeatAction(agent, action.ref), "once a session at Backup I").toBe(false);

		await nextCount("sceneCount");
		await waitFor(() => !game.actors.has(friend.id), { message: "gone as the scene ends" });
	}, SLOW);

	it("with Old Debts the friend is Helpful and comes within 1d4 hours, or as the GC brings them in from the card (p36)", async () => {
		const agent = await classAgent("Faceman", 5, [["Masks", "oldDebts"]]);
		await waitFor(() => agent.system.featEffects?.oldDebts, { message: "Old Debts" });
		const action = await actionWith(agent, "backup");
		const bodyguard = await sample("Bodyguard");
		const before = game.time.worldTime;
		const count = game.messages.size;
		fillNext({ npc: bodyguard.uuid, skill: "notice" });
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		const card = await dueCard(agent, count);
		const [due] = await waitFor(() => (comingTo(agent).length ? comingTo(agent) : null), { message: "the friend on their way" });
		expect(due.at - before <= 4 * 3600, `1d4 hours (${(due.at - before) / 3600})`).toBe(true);

		await clickCard(card, "[data-companion-arrive=arrive]");
		const friend = await firstCalled(agent, "the friend, brought in by the GC");
		expect(friend.name).toBe("Bodyguard");
		expect(friend.system.dispositionToward(agent.id)).toBe("helpful");
		expect(comingTo(agent)).toEqual([]);
		await waitFor(() => !cardElement(card)?.querySelector("[data-companion-arrive]"), { message: "the card's button gone" });
		await nextCount("sceneCount");
		await waitFor(() => !game.actors.has(friend.id), { message: "gone as the scene ends" });
	}, SLOW);

	it("Faculty works only in a city: refused in a forest scene, called in an urban one (p44)", async () => {
		const agent = await classAgent("Scientist", 5, [["Research Project", "faculty"]]);
		await viewScene([agent]);
		await canvas.scene.setFlag(SYSTEM_ID, "terrain", "forest");
		const action = await actionWith(agent, "callIn");
		expect(action.when).toEqual({ terrain: "urban" });
		const was = setting("mapReadingTerrain");
		await setSetting("mapReadingTerrain", true);
		try {
			expect(await useFeatAction(agent, action.ref), "not in a forest").toBe(false);
			expect(calledBy(agent)).toEqual([]);
			// With the GC's terrain reading off, the map isn't read and the player judges it.
			await setSetting("mapReadingTerrain", false);
			expect(rollerContext(agent).terrain, "no terrain read").toBe(undefined);
		} finally {
			await setSetting("mapReadingTerrain", was);
		}
		await canvas.scene.setFlag(SYSTEM_ID, "terrain", "urban");
		expect(await useFeatAction(agent, action.ref), "in a city").toBe(true);
		const academics = await firstCalled(agent, "the academics");
		expect(academics.system.tier).toBe(2);
		// On the team's side (F-208).
		expect(academics.prototypeToken.disposition, "Friendly").toBe(CONST.TOKEN_DISPOSITIONS.FRIENDLY);
		await waitFor(() => canvas.scene.tokens.some((token) => token.actorId === academics.id), { message: "the academics' token" });
		expect(canvas.scene.tokens.find((token) => token.actorId === academics.id).disposition).toBe(CONST.TOKEN_DISPOSITIONS.FRIENDLY);
	}, SLOW);

	it("Security Detail's new detail: a Request check at DC 15, +10 for each new one, dismissing the old and arriving 2d6 hours later (p79)", async () => {
		const agent = await classAgent("Politico", 6);
		const first = await actionWith(agent, "callIn");
		const replace = await actionWith(agent, "replaceDetail");
		expect(await useFeatAction(agent, replace.ref), "the first detail comes first").toBe(false);
		expect(await useFeatAction(agent, first.ref)).toBe(true);
		const guards = await firstCalled(agent, "the first detail");

		// The player says yes to dismissing them; a natural 20, and 12 hours.
		answerDialog(() => "yes");
		let count = game.messages.size;
		expect(await withDice([[20, 20], [6, 6], [6, 6]], () => useFeatAction(agent, replace.ref))).toBe(true);
		await waitFor(() => !game.actors.has(guards.id), { message: "the old detail dismissed" });
		const card = await dueCard(agent, count);
		expect(card.content).toContain(loc("spycraft.request.result", { total: card.rolls[0].total, dc: 15 }));
		expect(agent.getFlag(SYSTEM_ID, "detailsSummoned")?.count).toBe(1);
		const [due] = comingTo(agent);
		expect(fields(due.request, ["key", "crowd", "lasts"])).toEqual(["securityDetail", guards.system.crowd, "mission"]);
		expect(await useFeatAction(agent, replace.ref), "one already on its way").toBe(false);

		await clickCard(card, "[data-companion-arrive=arrive]");
		const fresh = await firstCalled(agent, "the new detail");
		expect(fresh.system.tier).toBe(2);
		expect(fresh.system.crowd).toBe(guards.system.crowd);
		expect(fields(fresh.getFlag(SYSTEM_ID, "companion"), ["key", "lasts"])).toEqual(["securityDetail", "mission"]);

		// The next costs 10 more. A natural 1 fails, and the detail dismissed for it is gone all the same.
		answerDialog(() => "yes");
		count = game.messages.size;
		expect(await withDice([[1, 20]], () => useFeatAction(agent, replace.ref)), "the action is taken").toBe(true);
		const denied = await newMessage(count, (message) => message.content.includes(loc("spycraft.friends.replaceDenied")), "the denied card");
		expect(denied.content).toContain(loc("spycraft.request.result", { total: denied.rolls[0].total, dc: 25 }));
		await waitFor(() => !game.actors.has(fresh.id), { message: "the second detail dismissed" });
		expect(comingTo(agent)).toEqual([]);
	}, SLOW);
});
