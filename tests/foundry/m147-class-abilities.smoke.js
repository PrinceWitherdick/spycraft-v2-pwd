/**
 * M147: the class abilities M126 had left as counters. The Switcheroo's decoy, spotted no sooner than a minute on and
 * fetched in an hour (Transporter, p85); Crowd Control's orders kept on the NPCs for the next round, and cancelled when
 * two sets conflict (Counter-Terrorist, p71); and Doppelganger's copy of a 1,000 Faces persona's character, without
 * what's built in, gone at End Mission (Faceman, p37).
 *
 * The abilities come from their compendium classes.
 */
import { playerAgents } from "../../module/actions/action-dice.js";
import { attackBarOn } from "../../module/actions/attack-bars.js";
import { useFeatAction, usesLeftFor } from "../../module/actions/feat-rules.js";
import { endMission } from "../../module/actions/gear.js";
import { cardState } from "../../module/chat/check-card.js";
import { CROWD_FLAG, DOPPELGANGER_FLAG, SWITCHEROO_CARD } from "../../module/rules/class-extras.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import {
	SLOW, advanceClock, clickCard, fight, fillNext, linked, makePlayer, newMessage, releaseTargets, rendered, tokenOf, tokensDrawn, viewScene,
	warnedBy, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE, NEUTRAL } = CONST.TOKEN_DISPOSITIONS;

/**
 * An agent with levels in one compendium class.
 * @param {string} name
 * @param {number} levels
 * @param {object} [data]
 * @returns {Promise<Actor>}
 */
async function classAgent(name, levels, data = {}) {
	const agent = await makeActor("agent", { ...linked, ...data });
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

/** The actor's action rule with this key, once their rules hold it. */
const actionOf = (actor, key) => waitFor(() => actor.system.rules?.find((rule) => rule.kind === "action" && rule.key === key),
	{ timeout: 20_000, message: `the ${key} action` });

/** Target these characters' tokens, and no one else. */
async function targetAll(...actors) {
	releaseTargets();
	for (const actor of actors) tokenOf(actor).setTarget(true, { releaseOthers: false });
	await waitFor(() => game.user.targets.size === actors.length, { message: "the targets" });
}

/** A message as it is now. */
const now = (message) => game.messages.get(message.id);

/** A standard NPC, standing for `crowd` people. */
const bystanders = (name, crowd = 1, system = {}) => makeActor("npc", { ...linked, name, system: { category: "standard", crowd, ...system } });

describe("m147 class abilities", () => {
	it("the Switcheroo reveals a decoy: spotted no sooner than a minute on with Analysis (Wis) DC 15, fetched in an hour (p85)", async () => {
		const transporter = await classAgent("Transporter", 10, { name: "Smoke Transporter" });
		const action = await actionOf(transporter, "switcheroo");
		const examiner = await makeActor("npc", { ...linked, name: "Smoke Thief", system: { category: "special" } });
		await viewScene([{ actor: transporter, x: 2, y: 2, disposition: FRIENDLY }, { actor: examiner, x: 4, y: 2, disposition: HOSTILE }]);
		await tokensDrawn(transporter, examiner);
		releaseTargets();
		const count = game.messages.size;
		fillNext({ text: "briefcase" });
		expect(await useFeatAction(transporter, action.ref)).toBe(true);
		const card = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.[SWITCHEROO_CARD], "the reveal");
		const state = card.flags[SYSTEM_ID][SWITCHEROO_CARD];
		expect(state.cargo).toBe("briefcase");
		expect(state.holder).toBe(transporter.uuid);
		await rendered(card, (element) => element.querySelector("[data-switcheroo=spot]") && element.querySelector("[data-switcheroo=fetch]"));
		// Once a session.
		expect(usesLeftFor(transporter)(action)).toBe(0);
		expect(await useFeatAction(transporter, action.ref)).toBe(false);
		// Too soon: refused, and no check is rolled.
		const tooSoon = await warnedBy(() => clickCard(card, "[data-switcheroo=spot]"), "the wait");
		expect(tooSoon.join(" ")).toContain("seconds");
		await advanceClock(60);
		// The selected character examines it.
		tokenOf(examiner).control({ releaseOthers: true });
		const before = game.messages.size;
		const check = await withDice([[16, 20]], async () => {
			fillNext({});
			await clickCard(card, "[data-switcheroo=spot]");
			return newMessage(before, (message) => cardState(message)?.skill === "analysis", "the spotting check");
		});
		const rolled = cardState(check);
		expect(rolled.actor).toBe(examiner.uuid);
		expect([rolled.attribute, rolled.dc]).toEqual(["wis", 15]);
		// Fetching the real cargo moves the clock an hour, and the card loses its buttons.
		const clock = game.time.worldTime;
		await clickCard(card, "[data-switcheroo=fetch]");
		await waitFor(() => now(card).flags[SYSTEM_ID][SWITCHEROO_CARD].fetched, { message: "the cargo fetched" });
		await waitFor(() => game.time.worldTime >= clock + 3600, { message: "an hour on" });
		await rendered(card, (element) => !element.querySelector("[data-switcheroo=fetch]"));
		canvas.tokens.releaseAll();
	}, SLOW);

	it("Crowd Control commands up to 10 × Charisma of non-combatant standard NPCs, kept for the next round (p71)", async () => {
		const agent = await classAgent("Counter-Terrorist", 1, { name: "Smoke Counter-Terrorist", system: { attributes: { cha: { base: 10 } } } });
		await waitFor(() => agent.system.attributes.cha.value === 10, { message: "Charisma 10" });
		const action = await actionOf(agent, "crowdControl");
		expect(action.crowd).toBe(true);
		expect(usesLeftFor(agent)(action), "the starting dice's uses").toBeGreaterThan(0);
		const [crowd, more, boss, guard, other] = await Promise.all([
			bystanders("Smoke Crowd", 60), bystanders("Smoke Onlookers", 50),
			makeActor("npc", { ...linked, name: "Smoke Boss", system: { category: "special" } }), bystanders("Smoke Guard"),
			classAgent("Counter-Terrorist", 1, { name: "Smoke Rival" })
		]);
		await viewScene([
			{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: other, x: 2, y: 4, disposition: FRIENDLY },
			{ actor: crowd, x: 5, y: 2, disposition: NEUTRAL }, { actor: more, x: 6, y: 2, disposition: NEUTRAL },
			{ actor: boss, x: 7, y: 2, disposition: NEUTRAL }, { actor: guard, x: 8, y: 2, disposition: HOSTILE }
		]);
		await tokensDrawn(agent, other, crowd, more, boss, guard);
		const uses = usesLeftFor(agent)(action);
		// 110 people past 100, a special NPC, and a combatant: refused, nothing spent.
		await targetAll(crowd, more);
		expect(await useFeatAction(agent, action.ref)).toBe(false);
		await targetAll(crowd, boss);
		expect(await useFeatAction(agent, action.ref)).toBe(false);
		const combat = await fight([tokenOf(agent), tokenOf(guard)], [20, 10]);
		await combat.startCombat();
		await targetAll(crowd, guard);
		expect(await useFeatAction(agent, action.ref)).toBe(false);
		expect(usesLeftFor(agent)(action)).toBe(uses);
		// In the fight, a crowd that isn't fighting: followed next round.
		await targetAll(crowd);
		const count = game.messages.size;
		fillNext({ text: "Get down and stay down" });
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.crowd, "the orders' card");
		const kept = await waitFor(() => crowd.getFlag(SYSTEM_ID, CROWD_FLAG)?.[0], { message: "the orders kept" });
		expect([kept.order, kept.combat, kept.round, Boolean(kept.cancelled)]).toEqual(["Get down and stay down", combat.id, combat.round + 1, false]);
		expect(attackBarOn(crowd, agent, "crowd"), "not this round").toBe(null);
		await combat.nextRound();
		await waitFor(() => attackBarOn(crowd, agent, "crowd"), { message: "an attack warned of while the orders are followed" });
		// A rival's conflicting orders for the same round cancel both sets.
		await combat.previousRound();
		await waitFor(() => game.combat.round === kept.round - 1, { message: "the round back" });
		await targetAll(crowd);
		const before = game.messages.size;
		fillNext({ text: "Run for the exits" });
		answerDialog(() => "yes");
		expect(await useFeatAction(other, (await actionOf(other, "crowdControl")).ref)).toBe(true);
		const clash = await newMessage(before, (message) => message.flags?.[SYSTEM_ID]?.crowd, "the rival's card");
		expect(clash.flags[SYSTEM_ID].crowd.conflicts).toEqual([agent.uuid]);
		await waitFor(() => (crowd.getFlag(SYSTEM_ID, CROWD_FLAG) ?? []).length === 2 && crowd.getFlag(SYSTEM_ID, CROWD_FLAG).every((entry) => entry.cancelled),
			{ message: "both sets cancelled" });
		await combat.nextRound();
		expect(attackBarOn(crowd, agent, "crowd"), "cancelled orders hold nothing").toBe(null);
		await combat.delete();
		releaseTargets();
	}, SLOW);

	it("Doppelganger plays a 1,000 Faces persona with its character's sheet, without what's built in, until stepped out of (p37)", async () => {
		const faceman = await classAgent("Faceman", 14, { name: "Smoke Faceman" });
		const action = await actionOf(faceman, "doppelganger");
		// With no persona yet: refused.
		releaseTargets();
		expect(await useFeatAction(faceman, action.ref)).toBe(false);
		const boss = await makeActor("npc", {
			...linked, name: "Smoke Magnate",
			system: { category: "special", threatLevel: 15, interests: ["Opera", "Chess"], skilled: [{ skill: "profession", grade: 2, focus: "Banker" }] }
		});
		const [claws, cane] = await boss.createEmbeddedDocuments("Item", [
			{ name: "Smoke Claws", type: "weapon", flags: { [SYSTEM_ID]: { fitted: true } } },
			{ name: "Smoke Cane", type: "weapon" }
		]);
		await viewScene([{ actor: faceman, x: 5, y: 5, disposition: FRIENDLY }, { actor: boss, x: 6, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(faceman, boss);
		tokenOf(boss).setTarget(true, { releaseOthers: true });
		const faces = await waitFor(() => faceman.system.rules?.find((entry) => entry.newPersona?.from === "target"), { message: "the 1,000 Faces rule" });
		expect(await useFeatAction(faceman, faces.ref)).toBe(true);
		await waitFor(() => faceman.items.find((item) => item.flags?.[SYSTEM_ID]?.persona?.from === boss.uuid), { message: "the persona" });
		const count = game.messages.size;
		expect(await useFeatAction(faceman, action.ref)).toBe(true);
		const copy = await waitFor(() => game.actors.find((actor) => actor.getFlag(SYSTEM_ID, DOPPELGANGER_FLAG)?.faceman === faceman.uuid), { message: "the copy" });
		const flag = copy.getFlag(SYSTEM_ID, DOPPELGANGER_FLAG);
		expect(flag.source).toBe(boss.uuid);
		expect(copy.type).toBe("npc");
		expect(copy.system.threatLevel).toBe(15);
		expect(copy.items.some((item) => item.name === cane.name), "the cane").toBe(true);
		expect(copy.items.some((item) => item.name === claws.name), "the built-in claws").toBe(false);
		expect(copy.prototypeToken.name, "its tokens look like the character").toBe("Smoke Magnate");
		await waitFor(() => canvas.scene.tokens.some((token) => token.actorId === copy.id), { message: "the copy's token beside the Faceman" });
		const card = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.doppelgangerCard, "the card");
		expect(card.content, "the level cap").toContain(game.i18n.format("spycraft.classAbilities.doppelganger.capped", { persona: "Smoke Magnate", level: 15, classLevel: 14 }));
		await copy.sheet?.close?.();
		// Not again while the copy is in play, and once a mission.
		expect(await useFeatAction(faceman, action.ref)).toBe(false);
		await clickCard(card, "[data-doppelganger=end]");
		await waitFor(() => !game.actors.has(copy.id), { message: "the copy put away" });
		expect(canvas.scene.tokens.some((token) => token.actorId === copy.id)).toBe(false);
		await rendered(card, (element) => !element.querySelector("[data-doppelganger=end]"));
		releaseTargets();
	}, SLOW);

	it("a Doppelganger's copy of an agent isn't one of the team, and goes at End Mission (p37)", async () => {
		const player = await makePlayer();
		try {
			const faceman = await classAgent("Faceman", 14, { name: "Smoke Player Faceman", ownership: { default: 0, [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
			const action = await actionOf(faceman, "doppelganger");
			const target = await classAgent("Soldier", 5, { name: "Smoke Soldier" });
			await viewScene([{ actor: faceman, x: 5, y: 5, disposition: FRIENDLY }, { actor: target, x: 6, y: 5, disposition: NEUTRAL }]);
			await tokensDrawn(faceman, target);
			tokenOf(target).setTarget(true, { releaseOthers: true });
			const faces = await waitFor(() => faceman.system.rules?.find((entry) => entry.newPersona?.from === "target"), { message: "the 1,000 Faces rule" });
			// An agent with no Profession focus or Interests: the player gives them.
			fillNext({ focus: "Soldier", interest0: "Chess", interest1: "Boxing" });
			expect(await useFeatAction(faceman, faces.ref)).toBe(true);
			await waitFor(() => faceman.items.find((item) => item.flags?.[SYSTEM_ID]?.persona?.from === target.uuid), { message: "the persona" });
			expect(await useFeatAction(faceman, action.ref)).toBe(true);
			const copy = await waitFor(() => game.actors.find((actor) => actor.getFlag(SYSTEM_ID, DOPPELGANGER_FLAG)?.faceman === faceman.uuid), { message: "the copy" });
			await copy.sheet?.close?.();
			expect(copy.type).toBe("agent");
			expect(copy.system.careerLevel).toBe(5);
			expect(copy.testUserPermission(player, "OWNER"), "the Faceman's player plays it").toBe(true);
			expect(playerAgents().includes(faceman), "the Faceman").toBe(true);
			expect(playerAgents().includes(copy), "the copy").toBe(false);
			answerDialog(() => "yes");
			await endMission();
			await waitFor(() => !game.actors.has(copy.id), { message: "the copy gone at the mission's end" });
		} finally {
			releaseTargets();
			await player.delete();
		}
	}, SLOW);
});
