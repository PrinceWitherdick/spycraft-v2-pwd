/**
 * M147: the class abilities M126 left as counters. Crowd Control's orders, kept on the crowd for the next round and
 * cancelled by another character's conflicting orders (Counter-Terrorist, p71); the Switcheroo's card, its decoy refused
 * for a minute and its cargo an hour away (Transporter, p85); and Doppelganger's copy of a persona's sheet, without its
 * implants, gone with "Stop playing" or End Mission (Faceman, p37).
 *
 * The abilities come from their compendium classes.
 */
import { playerAgents } from "../../module/actions/action-dice.js";
import { attackBarOn } from "../../module/actions/attack-bars.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { endMission } from "../../module/actions/gear.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import {
	BUY, SLOW, advanceClock, boughtAttributes, clickCard, fillNext, flagOf, linked, newMessage, releaseTargets, rendered, tokenOf, tokensDrawn,
	viewScene, warnedBy
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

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

/** The crowd orders an NPC holds. */
const ordersOn = (npc) => npc.getFlag(SYSTEM_ID, "crowdOrders") ?? [];

describe("m147 class abilities", () => {
	it("Crowd Control orders up to 10 × Charisma non-combatants for the next round; conflicting orders cancel (p71)", async () => {
		const [shouter, rival] = await Promise.all([
			classAgent("Counter-Terrorist", 1, { name: "Smoke Shouter", system: { attributes: boughtAttributes({ ...BUY, cha: 10 }) } }),
			classAgent("Counter-Terrorist", 1, { name: "Smoke Rival", system: { attributes: boughtAttributes({ ...BUY, cha: 10 }) } })
		]);
		const action = await actionOf(shouter, "crowdControl");
		expect(action.crowd.max).toBe(100);
		expect(action.time).toBe("full");
		const [mob, bystander, extra, boss] = await Promise.all([
			makeActor("npc", { ...linked, name: "Smoke Mob", system: { category: "standard", crowd: 60 } }),
			makeActor("npc", { ...linked, name: "Smoke Bystander", system: { category: "standard" } }),
			makeActor("npc", { ...linked, name: "Smoke Extra Mob", system: { category: "standard", crowd: 50 } }),
			makeActor("npc", { ...linked, name: "Smoke Boss", system: { category: "special" } })
		]);
		await viewScene([{ actor: shouter, x: 2, y: 2, disposition: FRIENDLY }, { actor: rival, x: 2, y: 4, disposition: FRIENDLY },
			{ actor: mob, x: 4, y: 2 }, { actor: bystander, x: 5, y: 2 }, { actor: extra, x: 6, y: 2 }, { actor: boss, x: 7, y: 2 }]);
		await tokensDrawn(shouter, rival, mob, bystander, extra, boss);
		// 110 people is past 100, and a special NPC isn't a crowd's: refused, nothing spent.
		await targetAll(mob, extra);
		expect(await useFeatAction(shouter, action.ref)).toBe(false);
		await targetAll(boss);
		expect(await useFeatAction(shouter, action.ref)).toBe(false);
		await targetAll(mob, bystander);
		const count = game.messages.size;
		fillNext({ text: "Get down!" });
		expect(await useFeatAction(shouter, action.ref)).toBe(true);
		const card = await newMessage(count, (message) => flagOf(message, "crowdCard"), "the orders' card");
		expect(flagOf(card, "crowdCard").targets).toEqual([mob.uuid, bystander.uuid]);
		await waitFor(() => ordersOn(mob).length === 1 && ordersOn(bystander).length === 1, { message: "the orders kept" });
		// Outside a fight they're followed at once, and hold no attacks.
		expect(attackBarOn(mob, shouter, "crowdOrders"), "the mob under orders").toBeTruthy();
		// The rival tells the bystander something else for the same round: neither order holds there.
		const rivalAction = await actionOf(rival, "crowdControl");
		await targetAll(bystander);
		const before = game.messages.size;
		fillNext({ text: "Run for the exit!" });
		expect(await useFeatAction(rival, rivalAction.ref)).toBe(true);
		// The note's apostrophes are escaped in the card, so it's found by its plain words.
		await newMessage(before, (message) => message.content.includes("Smoke Bystander follow neither"), "the cancelled note");
		await waitFor(() => ordersOn(bystander).length === 2 && ordersOn(bystander).every((order) => order.cancelled), { message: "both cancelled" });
		expect(attackBarOn(bystander, shouter, "crowdOrders"), "the bystander follows neither").toBeNull();
		expect(ordersOn(mob).some((order) => order.cancelled), "the mob still under orders").toBe(false);
		// Two rounds on, the orders are spent.
		await advanceClock(12);
		expect(attackBarOn(mob, shouter, "crowdOrders")).toBeNull();
		releaseTargets();
	}, SLOW);

	it("the Switcheroo's decoy can't be spotted for a minute; fetching the cargo takes an hour (p85)", async () => {
		const transporter = await classAgent("Transporter", 10, { name: "Smoke Transporter" });
		const action = await actionOf(transporter, "switcheroo");
		const examiner = await makeActor("npc", { ...linked, name: "Smoke Examiner", system: { category: "special" } });
		await viewScene([{ actor: transporter, x: 2, y: 2, disposition: FRIENDLY }, { actor: examiner, x: 4, y: 2, disposition: HOSTILE }]);
		await tokensDrawn(transporter, examiner);
		releaseTargets();
		const count = game.messages.size;
		fillNext({ text: "briefcase" });
		expect(await useFeatAction(transporter, action.ref)).toBe(true);
		const card = await newMessage(count, (message) => flagOf(message, "switcheroo"), "the Switcheroo's card");
		const state = flagOf(card, "switcheroo");
		expect([state.cargo, state.holder, state.fetched]).toEqual(["briefcase", transporter.uuid, false]);
		// Once a session.
		expect(await useFeatAction(transporter, action.ref)).toBe(false);
		tokenOf(examiner).control({ releaseOthers: true });
		const tooSoon = await warnedBy(() => clickCard(card, "[data-switcheroo=spot]"), "the decoy holds");
		expect(tooSoon.some((text) => text.includes("briefcase"))).toBe(true);
		await advanceClock(60);
		const spotAt = game.messages.size;
		fillNext({});
		await clickCard(card, "[data-switcheroo=spot]");
		const check = cardState(await newMessage(spotAt, (message) => cardState(message)?.skill === "analysis", "the Analysis check"));
		expect([check.attribute, check.dc]).toEqual(["wis", 15]);
		const clock = game.time.worldTime;
		await clickCard(card, "[data-switcheroo=fetch]");
		await waitFor(() => game.time.worldTime === clock + 3600, { message: "an hour on the clock" });
		await waitFor(() => flagOf(now(card), "switcheroo").fetched, { message: "the cargo fetched" });
		// Once: the button is gone, and the clock stays where the hour left it.
		await rendered(card, (element) => !element.querySelector("[data-switcheroo=fetch]"));
		expect(game.time.worldTime).toBe(clock + 3600);
		tokenOf(examiner)?.release();
	}, SLOW);

	it("Doppelganger plays a 1,000 Faces persona's own sheet, without implants, until stopped or the mission ends (p37)", async () => {
		const faceman = await classAgent("Faceman", 14, { name: "Smoke Faceman" });
		const boss = await makeActor("npc", {
			...linked, name: "Smoke Baron",
			system: { category: "special", threatLevel: 12, interests: ["Opera", "Chess"], skilled: [{ skill: "profession", grade: 2, focus: "Banker" }] }
		});
		const [pistol, implant] = await boss.createEmbeddedDocuments("Item", [
			{ name: "Smoke pistol", type: "weapon" },
			{ name: "Smoke implant", type: "weapon", flags: { [SYSTEM_ID]: { fitted: true } } }
		]);
		await viewScene([{ actor: faceman, x: 5, y: 5, disposition: FRIENDLY }, { actor: boss, x: 6, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(faceman, boss);
		const action = await actionOf(faceman, "doppelganger");
		// No persona yet: refused.
		expect(await useFeatAction(faceman, action.ref)).toBe(false);
		await targetAll(boss);
		const faces = await waitFor(() => faceman.system.rules?.find((rule) => rule.newPersona?.from === "target"), { message: "the 1,000 Faces rule" });
		expect(await useFeatAction(faceman, faces.ref)).toBe(true);
		await waitFor(() => faceman.items.find((item) => item.flags?.[SYSTEM_ID]?.persona?.from === boss.uuid), { message: "the persona" });
		releaseTargets();
		const copyOf = () => game.actors.find((actor) => actor.getFlag(SYSTEM_ID, "doppelganger")?.holder === faceman.uuid) ?? null;
		const play = async () => {
			const count = game.messages.size;
			expect(await useFeatAction(faceman, action.ref)).toBe(true);
			const card = await newMessage(count, (message) => flagOf(message, "doppelgangerCard"), "the Doppelganger card");
			const copy = await waitFor(copyOf, { message: "the copy" });
			await copy.sheet?.close({ animate: false });
			return { card, copy };
		};
		const { card, copy } = await play();
		expect(copy.type).toBe("npc");
		expect(copy.getFlag(SYSTEM_ID, "doppelganger").from).toBe(boss.uuid);
		expect(copy.items.has(pistol.id), "the pistol comes").toBe(true);
		expect(copy.items.has(implant.id), "the implant stays").toBe(false);
		expect(copy.ownership).toEqual(faceman.ownership);
		// It stands on the Faceman's side, whatever side the Baron is on, and isn't one of the team.
		expect(copy.prototypeToken.disposition).toBe(faceman.prototypeToken.disposition);
		expect(playerAgents()).not.toContain(copy);
		// A token placed for it goes with it.
		await canvas.scene.createEmbeddedDocuments("Token", [(await copy.getTokenDocument({ x: 700, y: 500 })).toObject()]);
		await waitFor(() => canvas.scene.tokens.some((token) => token.actorId === copy.id), { message: "the copy's token" });
		expect(copy.system.skilled.find((entry) => entry.skill === "profession")?.focus).toBe("Banker");
		// One copy at a time, and once a mission.
		expect(await useFeatAction(faceman, action.ref)).toBe(false);
		await clickCard(card, "[data-doppelganger=drop]");
		await waitFor(() => !copyOf(), { message: "the copy removed" });
		expect(canvas.scene.tokens.some((token) => token.actorId === copy.id), "the copy's token removed").toBe(false);
		// A fresh mission's use: End Mission removes the copy too.
		await faceman.update({ "system.featUses": [] });
		await play();
		answerDialog(() => "yes");
		await endMission();
		await waitFor(() => !copyOf(), { message: "the copy gone at the mission's end" });
	}, SLOW);
});
