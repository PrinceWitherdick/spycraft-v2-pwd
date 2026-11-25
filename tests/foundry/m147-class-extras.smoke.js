/**
 * M147: the class abilities left as counters. The Switcheroo (Transporter, p85) and Crowd Control (Counter-Terrorist,
 * p71).
 *
 * The classes come from the compendium. Dice are set where an outcome is tested.
 */
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { cardState } from "../../module/chat/check-card.js";
import { CROWD_FLAG, SWITCHEROO_FLAG } from "../../module/rules/class-extras.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { SLOW, clickCard, fillNext, flagOf, linked, newMessage, pause, releaseTargets, tokenOf, tokensDrawn, viewScene, warnedBy, withDice } from "./helpers.js";

/**
 * An agent with levels in one compendium class.
 * @param {string} name
 * @param {number} levels
 * @param {object} [data]
 */
async function classAgent(name, levels, data = {}) {
	const agent = await makeActor("agent", foundry.utils.mergeObject({ ...linked, name: `Smoke ${name}` }, data));
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await cls.update({ "system.picks": [] });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })), "system.actionDice.value": 6 });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

/** The agent's rule with this key, once their rules hold it. */
const ruleOf = (actor, key) => waitFor(() => actor.system.rules?.find((rule) => rule.key === key), { timeout: 20_000, message: `the ${key} rule` });

/** Target these actors' tokens alone. */
async function targetOnly(...actors) {
	releaseTargets();
	await tokensDrawn();
	await pause(500);
	for (const actor of actors) tokenOf(actor).setTarget(true, { releaseOthers: false });
}

/** A standard NPC with the Non-Combatant quality, or without it. */
const civilian = (name, nonCombatant = true) => makeActor("npc", {
	name: `Smoke ${name}`, ...linked, system: { qualities: nonCombatant ? [{ key: "nonCombatant", rank: 1, choice: "" }] : [] }
});

describe("m147-class-extras", () => {
	it("The Switcheroo: the decoy is seen through only after a minute, and fetching the cargo takes an hour (p85)", async () => {
		const transporter = await classAgent("Transporter", 10);
		const thief = await makeActor("npc", { name: "Smoke Thief", ...linked });
		await viewScene([{ actor: transporter, x: 5, y: 5 }, { actor: thief, x: 7, y: 5 }]);
		const rule = await ruleOf(transporter, "switcheroo");
		let count = game.messages.size;
		fillNext({ text: "Smoke Briefcase" });
		expect(await useFeatAction(transporter, rule.ref)).toBe(true);
		const card = await newMessage(count, (message) => flagOf(message, "switcherooCard"), "the Switcheroo card");
		expect(flagOf(card, "switcherooCard").cargo).toBe("Smoke Briefcase");
		const kept = await waitFor(() => transporter.getFlag(SYSTEM_ID, SWITCHEROO_FLAG), { message: "the kept Switcheroo" });
		expect(kept.card).toBe(card.id);

		// Too soon: refused.
		tokenOf(thief).control({ releaseOthers: true });
		await warnedBy(() => clickCard(card, "[data-switcheroo=spot]"), "the too-soon warning");

		// A minute on, the GC's NPC rolls Analysis (Wis) at DC 15.
		await game.time.advance(61);
		count = game.messages.size;
		await withDice([[16, 20]], () => clickCard(card, "[data-switcheroo=spot]"));
		const check = await newMessage(count, (message) => cardState(message)?.skill === "analysis", "the decoy check");
		expect(cardState(check).dc).toBe(15);
		expect(cardState(check).attribute).toBe("wis");

		// The Transporter fetches the real cargo: an hour on the clock.
		const before = game.time.worldTime;
		await clickCard(card, "[data-switcheroo=fetch]");
		await waitFor(() => transporter.getFlag(SYSTEM_ID, SWITCHEROO_FLAG)?.fetched, { message: "the cargo fetched" });
		await waitFor(() => game.time.worldTime >= before + 3600, { message: "an hour on the clock" });
	}, SLOW);

	it("Crowd Control instructs up to 10 × Cha non-combatant standard NPCs, who follow it the next round (p71)", async () => {
		const officer = await classAgent("Counter-Terrorist", 1, { system: { attributes: { cha: { base: 10 } } } });
		const clerk = await civilian("Clerk");
		const guard = await civilian("Guard", false);
		await viewScene([{ actor: officer, x: 5, y: 5 }, { actor: clerk, x: 7, y: 5 }, { actor: guard, x: 8, y: 5 }]);
		const rule = await ruleOf(officer, "crowdControl");

		// A guard who fights isn't a non-combatant: refused, and nothing is spent.
		await targetOnly(clerk, guard);
		await warnedBy(() => useFeatAction(officer, rule.ref), "the non-combatant warning");

		// Instruct the clerk in a running fight.
		const combat = await CONFIG.Combat.documentClass.create({ scene: canvas.scene.id, active: true });
		await combat.createEmbeddedDocuments("Combatant", [officer, clerk].map((actor) => ({ tokenId: tokenOf(actor).id, sceneId: canvas.scene.id, actorId: actor.id, initiative: 10 })));
		await combat.startCombat();
		await targetOnly(clerk);
		let count = game.messages.size;
		fillNext({ text: "Get down behind the counter" });
		expect(await useFeatAction(officer, rule.ref)).toBe(true);
		await newMessage(count, (message) => flagOf(message, "crowdCard"), "the Crowd Control card");
		const held = await waitFor(() => clerk.getFlag(SYSTEM_ID, CROWD_FLAG)?.[0], { message: "the clerk's instructions" });
		expect(held.text).toBe("Get down behind the counter");
		expect(held.round).toBe(combat.round);

		// The next round, the GC is told who follows them.
		count = game.messages.size;
		await combat.nextRound();
		await newMessage(count, (message) => flagOf(message, "crowdRound"), "the GC's note for the round");
		await combat.delete();
		releaseTargets();
	}, SLOW);
});
