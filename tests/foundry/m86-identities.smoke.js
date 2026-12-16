/**
 * M86: covers, identities and looking harmless. Flawless Identity's alternate identities (p211), Usual Suspects'
 * linked ones held the same way from Level 7 (p76), the Transporter's cargo cover (p85), Shadow Cabinet's cut to a
 * teammate's exposure (p77) and Terminally Harmless at a fight's start (p76).
 */
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { harmlessFooled } from "../../module/actions/identities.js";
import { interestDialog } from "../../module/actions/interests.js";
import { changeMission, chargeExposure } from "../../module/actions/mission.js";
import { rollQuickCheck } from "../../module/actions/check.js";
import { cardState } from "../../module/chat/check-card.js";
import { gearPlayContext, runGearPlay } from "../../module/sheets/gear-play.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, waitFor } from "./harness.js";
import {
	SLOW, applyResult, clickCard, fight, fillNext, giveFeats, linked, makePlayer, newMessage, releaseTargets, tokenOf, tokensDrawn, viewScene,
	withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/** An agent holding a homebrew feat with these rules, once they're worked out. */
async function agentWithRules(rules, data = {}) {
	const agent = await makeActor("agent", { ...linked, ...data });
	const [feat] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Identity Habit", type: "feat", system: { rules } }]);
	await waitFor(() => rules.every((rule) => agent.system.rules.some((held) => held.ref === `feat:${feat.id}/${rule.id}`)), { message: "the feat's rules" });
	return agent;
}

/** Give an actor an item made from data. */
async function own(actor, data) {
	const [item] = await actor.createEmbeddedDocuments("Item", [data]);
	return item;
}

/** A cover identity pick at a Power Rating. */
const coverIdentity = (power, name = "Cover identity") => ({ name, type: "gear", system: { category: "T", caliber: 2, powerRating: String(power) } });

/** The action rule of an agent's with this key. */
const actionOf = (agent, key) => agent.system.rules.find((rule) => rule.kind === "action" && rule.key === key);

/** The play buttons of an item's sheet, by key. */
const playButtons = (item) => (gearPlayContext(item)?.buttons ?? []).map((button) => button.play);

/** An item's persona flag. */
const personaOf = (item) => item?.getFlag(SYSTEM_ID, "persona") ?? null;

describe("m86-identities", () => {
	it("Flawless Identity makes alternate identities, gets into one for an action die, and its focus and Interests count only then (p211)", async () => {
		await changeMission((ledger) => { ledger.intelPhase = false; });
		const agent = await makeActor("agent", { ...linked, system: { interests: ["Opera"] } });
		await giveFeats(agent, ["Flawless Identity"]);
		await waitFor(() => actionOf(agent, "flawlessDefine") && actionOf(agent, "flawlessIdentity"), { message: "the feat's actions" });
		await agent.update({ "system.actionDice.value": 3 });
		const limit = agent.system.featEffects.personaLimit;
		expect(limit, "as many identities as the starting action dice").toBe(agent.system.actionDice.count);
		expect(limit >= 1, `at least 1 identity (${limit})`).toBe(true);

		fillNext({ name: "Marco Bellini", focus: "Courier", interest0: "Jazz", interest1: "Sailing" });
		expect(await useFeatAction(agent, actionOf(agent, "flawlessDefine").ref)).toBe(true);
		const persona = await waitFor(() => agent.items.find((item) => personaOf(item)?.flawless), { message: "the alternate identity" });
		expect(persona.system.pickKind).toBe("coverIdentity");
		expect(persona.system.powerValue, "documented at Power Rating 6").toBe(6);
		expect(personaOf(persona)).toEqual({ flawless: true, focus: "Courier", interests: ["Jazz", "Sailing"] });
		expect(agent.system.interestsInPlay, "out of character, only the agent's own").toEqual(["Opera"]);
		expect(agent.system.skills.profession.focusesInPlay.includes("Courier"), "no identity focus out of character").toBe(false);
		// Defined, it's replaced only in the Intel Phase.
		expect(playButtons(persona).includes("definePersona"), `no Define outside the Intel Phase (${playButtons(persona).join(", ")})`).toBe(false);
		expect(playButtons(persona).includes("assumePersona"), "a Get into character button").toBe(true);

		// The only identity is picked without asking; the die is spent.
		expect(await useFeatAction(agent, actionOf(agent, "flawlessIdentity").ref)).toBe(true);
		await waitFor(() => agent.system.persona?.id === persona.id, { message: "the agent in character" });
		expect(agent.system.actionDice.value, "1 action die").toBe(2);
		expect(agent.system.interestsInPlay).toEqual(["Opera", "Jazz", "Sailing"]);
		expect(agent.system.skills.profession.focusesInPlay.includes("Courier")).toBe(true);
		expect([...agent.system.interests], "the sheet still edits only the agent's own").toEqual(["Opera"]);
		expect(interestDialog(agent).hint.includes("Jazz"), "the roll dialog offers the identity's Interests").toBe(true);
		expect(playButtons(persona).includes("dropPersona")).toBe(true);

		// While the agent is in it, the GC's Look into is refused: only brainwashing uncovers them.
		const before = game.messages.size;
		expect(await runGearPlay(persona, "lookInto")).toBe(null);
		expect(game.messages.size, "no unmasking task").toBe(before);

		// Up to the limit, more may be made; past it, only in the Intel Phase.
		for (let index = 1; index < limit; index++) {
			fillNext({ name: `Smoke Persona ${index}`, focus: "Clerk", interest0: `Golf ${index}`, interest1: `Chess ${index}` });
			expect(await useFeatAction(agent, actionOf(agent, "flawlessDefine").ref)).toBe(true);
		}
		await waitFor(() => agent.items.filter((item) => personaOf(item)?.flawless).length === limit, { message: "every identity made" });
		expect(await useFeatAction(agent, actionOf(agent, "flawlessDefine").ref), "no room outside the Intel Phase").toBe(false);

		expect(await useFeatAction(agent, actionOf(agent, "flawlessDrop").ref)).toBe(true);
		await waitFor(() => agent.system.persona === null, { message: "the agent out of character" });
		expect(agent.system.interestsInPlay).toEqual(["Opera"]);
	}, SLOW);

	it("Usual Suspects' linked identities are held as with Flawless Identity from Level 7, defined and worn by the teammate (p76)", async () => {
		const illuminatus = await agentWithRules([
			{ id: "share", kind: "action", key: "usualSuspects", text: "Usual suspects", time: "free", shareCover: true },
			{ id: "flawless", kind: "effect", key: "sharedFlawless", value: true }
		]);
		const cover = await own(illuminatus, coverIdentity(4));
		const player = await makePlayer();
		const ally = await makeActor("agent", { ...linked, name: "Smoke Suspect", ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		await ally.update({ "system.actionDice.value": 2 });
		expect(await useFeatAction(illuminatus, actionOf(illuminatus, "usualSuspects").ref)).toBe(true);
		const copy = await waitFor(() => ally.items.find((item) => item.getFlag(SYSTEM_ID, "linkedCover") === cover.uuid), { message: "the linked identity" });
		expect(personaOf(copy)).toEqual({ flawless: true, linked: true, focus: "", interests: [] });
		expect(copy.system.powerValue, "still 1 Power Rating lower").toBe(3);
		// Not yet defined: the teammate defines it, at any time, before getting into it.
		expect(playButtons(copy).includes("definePersona")).toBe(true);
		expect(playButtons(copy).includes("assumePersona")).toBe(false);
		fillNext({ focus: "Accountant", interest0: "Golf", interest1: "Bridge" });
		await runGearPlay(copy, "definePersona");
		await waitFor(() => personaOf(ally.items.get(copy.id))?.focus === "Accountant", { message: "the linked identity defined" });
		await runGearPlay(ally.items.get(copy.id), "assumePersona");
		await waitFor(() => ally.system.persona?.id === copy.id, { message: "the teammate in character" });
		expect(ally.system.actionDice.value, "1 action die").toBe(1);
		expect(ally.system.interestsInPlay).toEqual(["Golf", "Bridge"]);
	}, SLOW);

	it("The Transporter's cargo gets cover identities matching theirs, lost when one is blown or a new cargo is named (p85)", async () => {
		const transporter = await agentWithRules([
			{ id: "guard", kind: "effect", key: "cargoGuard", value: true },
			{ id: "cover", kind: "effect", key: "cargoCover", value: true }
		]);
		const cargo = await makeActor("agent", { ...linked, name: "Smoke Package" });
		const other = await makeActor("agent", { ...linked, name: "Smoke Second Package" });
		const first = await own(transporter, coverIdentity(2));
		const copiesOn = (actor) => actor.items.filter((item) => item.getFlag(SYSTEM_ID, "cargoCover"));
		await transporter.setFlag(SYSTEM_ID, "cargo", { uuid: cargo.uuid, name: cargo.name });
		const copy = await waitFor(() => copiesOn(cargo).find((item) => item.getFlag(SYSTEM_ID, "cargoCover").from === first.uuid), { message: "the cargo's match" });
		expect(copy.system.powerValue, "the same game effect").toBe(2);
		expect(copy.system.pickKind).toBe("coverIdentity");

		// One received later comes with a match too.
		const second = await own(transporter, coverIdentity(3));
		await waitFor(() => copiesOn(cargo).length === 2, { message: "a match for the second identity" });
		// Blown, the Transporter's takes the cargo's with it.
		await first.setFlag(SYSTEM_ID, "blown", true);
		await waitFor(() => copiesOn(cargo).length === 1 && copiesOn(cargo)[0].getFlag(SYSTEM_ID, "cargoCover").from === second.uuid, { message: "the blown one's match gone" });
		// A new cargo, named as the action names one (with the identities held then): the old one loses theirs, and the new
		// one gets a match only of the next identity received (F-299).
		const held = transporter.items.filter((item) => item.system.pickKind === "coverIdentity").map((item) => item.uuid);
		await transporter.setFlag(SYSTEM_ID, "cargo", { uuid: other.uuid, name: other.name, before: held });
		await waitFor(() => !copiesOn(cargo).length, { message: "the old cargo's matches gone" });
		expect(copiesOn(other).length, "no match of an identity held before").toBe(0);
		const third = await own(transporter, coverIdentity(4));
		await waitFor(() => copiesOn(other).length === 1 && copiesOn(other)[0].getFlag(SYSTEM_ID, "cargoCover").from === third.uuid, { message: "the new cargo's match" });
	}, SLOW);

	it("Shadow Cabinet lowers a teammate's exposure penalty once a session, never below 1 Reputation (p77)", async () => {
		// Teammates are the players' agents: one the GC alone owns isn't asked.
		const outsider = await agentWithRules([{
			id: "outsider", kind: "effect", key: "exposureShield", value: true, uses: { per: "session", max: 1 }, text: "Shadow Cabinet: outsider"
		}]);
		const player = await makePlayer();
		const cabinet = await agentWithRules([{
			id: "teammate", kind: "effect", key: "exposureShield", value: true, uses: { per: "session", max: 1 }, text: "Shadow Cabinet: smoke"
		}], { ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		const charged = await makeActor("agent", { name: "Smoke Exposed" });
		await charged.update({ "system.reputation": 10 });
		await changeMission((ledger) => { ledger.exposure = [...new Set([...ledger.exposure, "incidents"])]; });
		// A citywide incident costs 4 Reputation; the cut leaves 3.
		answerDialog(() => "yes");
		await chargeExposure(charged, "incidents", "citywide");
		await waitFor(() => charged.system.reputation === 7, { message: `the penalty cut by 1 (Reputation ${charged.system.reputation})` });
		expect(cabinet.system.featUses.length > 0, "the session's use spent").toBe(true);
		expect(outsider.system.featUses.length, "the GC's own agent never asked").toBe(0);
		// The use is spent: the next charge is in full, with nothing asked.
		await chargeExposure(charged, "incidents", "citywide");
		await waitFor(() => charged.system.reputation === 3, { message: `the second penalty in full (Reputation ${charged.system.reputation})` });
	}, SLOW);

	it("Terminally Harmless keeps fooled opponents from attacking until the Illuminatus makes an Intimidate check (p76)", async () => {
		releaseTargets();
		const illuminatus = await agentWithRules([{ id: "harmless", kind: "effect", key: "harmlessStart", value: 3 }]);
		const thug = await makeActor("npc", { system: { category: "standard" } });
		await viewScene([{ actor: illuminatus, x: 5, y: 5, disposition: FRIENDLY }, { actor: thug, x: 8, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(illuminatus, thug);
		const opponent = tokenOf(thug).actor;
		const combat = await fight([tokenOf(illuminatus), tokenOf(thug)], [15, 10]);
		const count = game.messages.size;
		answerDialog(() => "yes");
		const card = await withDice([[19, 20]], async () => {
			await combat.startCombat();
			return newMessage(count, (message) => cardState(message)?.apply?.kind === "harmless", "the Terminally Harmless card");
		});
		expect(cardState(card).apply.opponents.map((entry) => entry.uuid)).toEqual([opponent.uuid]);
		expect(cardState(card).skill).toBe("blend");
		await withDice([[1, 20]], async () => {
			await clickCard(card, "[data-card-extra=rollHarmless]");
			await newMessage(count, (message) => cardState(message)?.harmless?.message === card.id, "the opponent's Sense Motive");
		});
		await applyResult(game.messages.get(card.id));
		await waitFor(() => harmlessFooled(opponent, illuminatus), { message: "the opponent fooled" });
		expect(combat.getFlag(SYSTEM_ID, "harmless")[0].until, "3 rounds from round 1").toBe(3);
		expect(harmlessFooled(illuminatus, opponent), "only the Illuminatus is spared").toBe(false);
		// An Intimidate check ends it.
		await rollQuickCheck(illuminatus, { skill: "intimidate", check: null, attribute: "cha" });
		await waitFor(() => !harmlessFooled(opponent, illuminatus), { message: "Terminally Harmless ended" });
		await combat.delete();
	}, SLOW);
});
