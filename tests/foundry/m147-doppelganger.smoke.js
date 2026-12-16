/**
 * M147: Doppelganger (Faceman, Level 14, p37). A Faceman in a 1,000 Faces persona made from a higher-level Faceman plays
 * a copy of that character's sheet at the Faceman's class level, without the built-in item the Faceman lacks or the
 * Doppelganger ability; the copy shares the Faceman's action dice, is no member of the team, and is gone at End Mission.
 * A persona made with no actor, or from an animal, is refused.
 *
 * The classes come from the compendium.
 */
import { diceHolder, gcRuns, playerAgents } from "../../module/actions/action-dice.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { endMission } from "../../module/actions/gear.js";
import { DOPPELGANGER_FLAG } from "../../module/rules/doppelganger.js";
import { IN_CHARACTER_FLAG, PERSONA_FLAG } from "../../module/rules/identities.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, createInOrder, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { fillNext, linked, makePlayer, newMessage, releaseTargets, tokenOf, tokensDrawn, viewScene } from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/**
 * An agent with levels in one compendium class.
 * @param {string} name
 * @param {number} levels
 * @param {object} [data]
 * @returns {Promise<Actor>}
 */
async function classAgent(name, levels, data = {}) {
	const agent = await makeActor("agent", foundry.utils.mergeObject({ ...linked }, data));
	const [cls] = await giveItems(agent, "classes", name);
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

/** The actor's rule with this key, once their rules hold it. */
const ruleOf = (actor, key) => waitFor(() => actor.system.rules?.find((rule) => rule.key === key), { timeout: 20_000, message: `the ${key} rule` });

/** The copies made for a Faceman. */
const copiesOf = (actor) => game.actors.filter((other) => other.getFlag(SYSTEM_ID, DOPPELGANGER_FLAG)?.of === actor.uuid);

/** A 1,000 Faces persona held by hand, as the ability makes one (module/actions/identities.js), and the Faceman in it. */
async function wearPersona(faceman, name, from) {
	const [item] = await createInOrder(faceman, "Item", [{
		name, type: "gear",
		system: { category: "T", powerRating: "6", pick: { source: "", category: "" }, carried: true },
		flags: { [SYSTEM_ID]: { [PERSONA_FLAG]: { flawless: true, focus: "Banker", interests: ["Opera", "Chess"], untilMission: "1", from } } }
	}]);
	await faceman.setFlag(SYSTEM_ID, IN_CHARACTER_FLAG, item.id);
	return item;
}

describe("m147-doppelganger", () => {
	it("plays a higher-level persona on a copy of its sheet at the class level, and takes it away at End Mission (p36–37)", async () => {
		const user = await makePlayer();
		const faceman = await classAgent("Faceman", 14, { ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		const doppel = await ruleOf(faceman, "doppelganger");
		expect(doppel.value).toBe(14);
		const target = await classAgent("Faceman", 18, { system: { attributes: { cha: { base: 16 } } } });
		const [implant] = await createInOrder(target, "Item", [{ name: "Smoke arm blade", type: "weapon", flags: { [SYSTEM_ID]: { fitted: true } } }]);
		expect(Boolean(implant)).toBe(true);

		// Not in a persona yet: refused, the use kept.
		expect(await useFeatAction(faceman, doppel.ref)).toBe(false);
		expect(copiesOf(faceman).length).toBe(0);

		// 1,000 Faces makes the targeted character a persona, which the Faceman then gets into.
		releaseTargets();
		await viewScene([{ actor: faceman, x: 5, y: 5, disposition: FRIENDLY }, { actor: target, x: 6, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(faceman, target);
		tokenOf(target).setTarget(true, { releaseOthers: true });
		const faces = await waitFor(() => faceman.system.rules?.find((entry) => entry.newPersona?.from === "target"), { message: "the 1,000 Faces rule" });
		// A disguise mimicking them, which 1,000 Faces takes the persona from (F-265).
		await faceman.setFlag(SYSTEM_ID, "disguise", { id: "smokeDisguise", kind: "disguise", as: { uuid: target.uuid, name: target.name }, result: 25, bonus: 10, picks: [], tier: "success", watches: {} });
		fillNext({ focus: "Banker", interest0: "Opera", interest1: "Chess" });
		expect(await useFeatAction(faceman, faces.ref)).toBe(true);
		const persona = await waitFor(() => faceman.items.find((item) => item.flags?.[SYSTEM_ID]?.persona?.from === target.uuid), { message: "the persona" });
		await faceman.setFlag(SYSTEM_ID, IN_CHARACTER_FLAG, persona.id);
		releaseTargets();

		const count = game.messages.size;
		expect(await useFeatAction(faceman, doppel.ref)).toBe(true);
		const copy = await waitFor(() => copiesOf(faceman)[0], { message: "the copy" });
		await newMessage(count, (message) => message.content.includes(copy.name), "the card naming the copy");
		// The target's sheet at the Faceman's class level (p37); the target keeps their own.
		await waitFor(() => copy.system.careerLevel === 14, { message: "the copy at level 14" });
		expect(copy.system.advancement.length).toBe(14);
		expect(copy.system.attributes.cha.value).toBe(target.system.attributes.cha.value);
		expect(target.system.careerLevel).toBe(18);
		// No implant the Faceman lacks, and no Doppelganger of its own.
		expect(copy.items.some((item) => item.name === "Smoke arm blade")).toBe(false);
		expect(target.items.some((item) => item.name === "Smoke arm blade")).toBe(true);
		expect(copy.system.rules?.some((rule) => rule.key === "doppelganger")).toBe(false);
		// The Faceman's players play it, and it's not one of the team.
		expect(copy.testUserPermission(user, "OWNER")).toBe(true);
		expect(playerAgents().includes(copy)).toBe(false);
		expect(playerAgents().includes(faceman)).toBe(true);
		// One pool of action dice for both.
		await faceman.update({ "system.actionDice.value": 3 });
		await waitFor(() => copy.system.actionDice.value === 3, { message: "the dice shared with the copy" });
		await copy.update({ "system.actionDice.value": 1 });
		await waitFor(() => faceman.system.actionDice.value === 1, { message: "the dice shared with the Faceman" });

		answerDialog(() => "yes");
		await endMission();
		await waitFor(() => !game.actors.has(copy.id), { message: "the copy gone at the mission's end" });
	});

	it("refuses a persona made with no actor, and one of another species (p37)", async () => {
		// A player's Faceman: one no player owns is the GC's, and so is its copy (gcRuns).
		const user = await makePlayer();
		const faceman = await classAgent("Faceman", 14, { ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		const doppel = await ruleOf(faceman, "doppelganger");
		await wearPersona(faceman, "Smoke stranger", null);
		expect(await useFeatAction(faceman, doppel.ref), "no actor").toBe(false);
		const dog = await makeActor("npc", { system: { category: "animal" } });
		await wearPersona(faceman, "Smoke dog", dog.uuid);
		expect(await useFeatAction(faceman, doppel.ref), `an animal, category ${dog.system.category}`).toBe(false);
		expect(copiesOf(faceman).length).toBe(0);
		// A special NPC is copied, its Threat Level lowered to the class level.
		const boss = await makeActor("npc", { system: { category: "special", threatLevel: 18 } });
		await wearPersona(faceman, "Smoke boss", boss.uuid);
		expect(await useFeatAction(faceman, doppel.ref)).toBe(true);
		const copy = await waitFor(() => copiesOf(faceman)[0], { message: "the NPC's copy" });
		await waitFor(() => copy.system.careerLevel === 14, { message: "the NPC's copy at level 14" });
		expect(boss.system.careerLevel).toBe(18);
		// The Faceman plays it, so its action dice are the Faceman's, never the GC's (p37).
		expect(diceHolder(copy)).toBe(faceman);
		expect(gcRuns(copy), "the GC runs the copy").toBe(false);
		answerDialog(() => "yes");
		await endMission();
		await waitFor(() => !game.actors.has(copy.id), { message: "the NPC's copy gone" });
	});
});
