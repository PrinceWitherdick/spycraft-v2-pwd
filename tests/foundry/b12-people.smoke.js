/**
 * B12 of the live test's fixes: identities, disguise and dealing with people (docs/plans/live-test-findings.md). Each
 * test names the finding it would have caught.
 */
import { coverItemsOf } from "../../module/actions/conflict/changes.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { cardState } from "../../module/chat/check-card.js";
import { heldPowerOf } from "../../module/sheets/item-facts.js";
import { gearPlayContext, runGearPlay } from "../../module/sheets/gear-play.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, waitFor } from "./harness.js";
import { SLOW, clickCard, everyDie, fight, fillNext, linked, newMessage, releaseTargets, tokensDrawn, viewScene, withDice } from "./helpers.js";

/** An agent holding a homebrew feat with these rules, once they're worked out. */
async function agentWithRules(rules, data = {}) {
	const agent = await makeActor("agent", { ...linked, ...data });
	const [feat] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke People Habit", type: "feat", system: { rules } }]);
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

/** Perfect Cover's rule, as the Illuminatus's pack has it (p76). */
const PERFECT_COVER = { id: "cover", kind: "action", key: "perfectCover", text: "Perfect cover", time: "free", dice: 1, boostItem: { kind: "coverIdentity", per: "scene", die: true } };

describe("B12 identities, disguise and dealing with people", () => {
	it("F-227: a cover identity given its own name is still one, to the actions and a conflict (p288)", async () => {
		const agent = await agentWithRules([PERFECT_COVER]);
		await agent.update({ "system.actionDice.value": 3 });
		const cover = await own(agent, coverIdentity(4));
		await cover.update({ name: "Dr. Anna Weiss" });
		await waitFor(() => agent.items.get(cover.id).name === "Dr. Anna Weiss", { message: "the rename" });
		expect(cover.system.gearKind, "the kind its old name said, kept").toBe("coverIdentity");
		expect(cover.system.pickKind).toBe("coverIdentity");
		expect(await withDice([[2, agent.system.actionDice.die]], () => useFeatAction(agent, actionOf(agent, "perfectCover").ref)), "Perfect cover finds it").toBe(true);
		expect(coverItemsOf({ actors: [agent.uuid] }).map((entry) => entry.id), "the conflict finds it").toEqual([cover.uuid]);
	}, SLOW);

	it("F-228, F-229, F-231: a second Perfect Cover die adds to the first, and the conflict and sheet read the raised rating (p76)", async () => {
		const agent = await agentWithRules([PERFECT_COVER]);
		await agent.update({ "system.actionDice.value": 3 });
		const cover = await own(agent, coverIdentity(4));
		const sides = agent.system.actionDice.die;
		expect(await withDice([[3, sides]], () => useFeatAction(agent, actionOf(agent, "perfectCover").ref))).toBe(true);
		await waitFor(() => cover.system.powerValue === 7, { message: "4 + 3" });
		expect(await withDice([[2, sides]], () => useFeatAction(agent, actionOf(agent, "perfectCover").ref))).toBe(true);
		await waitFor(() => cover.system.powerValue === 9, { message: "the second die added, not in place of the first" });
		expect(coverItemsOf({ actors: [agent.uuid] })[0].rating, "the conflict reads the raised rating").toBe(9);
		expect(heldPowerOf(cover), "the sheet shows it").toBe(9);
		expect(await withDice([[6, sides]], () => useFeatAction(agent, actionOf(agent, "perfectCover").ref))).toBe(true);
		await waitFor(() => cover.system.powerValue === 10, { message: "10 at most" });
		// At 10 another die gains nothing, so none is spent.
		const dice = agent.system.actionDice.value;
		expect(await useFeatAction(agent, actionOf(agent, "perfectCover").ref), "refused at 10").toBe(false);
		expect(agent.system.actionDice.value).toBe(dice);
	}, SLOW);

	it("F-231: a dossier reads 1 higher for a holder with Permanent Record at Level 7 (p76)", async () => {
		const agent = await agentWithRules([{ id: "dossier", kind: "effect", key: "dossierPower", value: 1 }]);
		const dossier = await own(agent, { name: "Dossier", type: "gear", system: { category: "T", caliber: 1, powerRating: "3" } });
		expect(heldPowerOf(dossier)).toBe(4);
	}, SLOW);

	it("F-232: Usual Suspects' identities are 1 lower than his as Perfect Cover leaves it (p76)", async () => {
		const agent = await agentWithRules([PERFECT_COVER, { id: "share", kind: "action", key: "usualSuspects", text: "Usual suspects", time: "free", shareCover: true }]);
		await agent.update({ "system.actionDice.value": 3 });
		const cover = await own(agent, coverIdentity(4));
		expect(await withDice([[6, agent.system.actionDice.die]], () => useFeatAction(agent, actionOf(agent, "perfectCover").ref))).toBe(true);
		await waitFor(() => cover.system.powerValue === 10, { message: "the boost" });
		const ally = await makeActor("agent", { name: "Smoke Suspect", ...linked });
		expect(await useFeatAction(agent, actionOf(agent, "usualSuspects").ref)).toBe(true);
		const copy = await waitFor(() => ally.items.find((item) => item.getFlag(SYSTEM_ID, "linkedCover") === cover.uuid), { message: "the linked identity" });
		expect(copy.system.powerValue).toBe(9);
	}, SLOW);

	it("F-230: looking into an Illuminatus's identity aims each Challenge at him, so Plausible Deniability widens its error range (p76)", async () => {
		releaseTargets();
		const errorOf = async (owner) => {
			const cover = await own(owner, coverIdentity(1));
			const investigator = await makeActor("npc");
			const count = game.messages.size;
			fillNext({ investigator: investigator.uuid, dossier: 0 });
			await runGearPlay(cover, "lookInto");
			const task = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.complexTask?.kind === "unmask", "the task card");
			const rolled = game.messages.size;
			let card = null;
			await withDice(everyDie(2), async () => {
				await clickCard(task, "[data-task-action=roll]");
				card = await newMessage(rolled, (message) => cardState(message)?.complexTask?.message === task.id, "the Challenge card");
			});
			return cardState(card).error;
		};
		const plain = await errorOf(await makeActor("agent", linked));
		const deniable = await errorOf(await agentWithRules([
			{ id: "error", kind: "modifier", roll: "against", field: "error", value: 4, when: { skill: ["analysis", "investigation"] } }
		]));
		expect(deniable - plain, "4 wider, nothing targeted").toBe(4);
	}, SLOW);

	it("F-233: Circumstantial Evidence's immunity comes only with the identity in use, and never a blown one (p77, p288)", async () => {
		const agent = await agentWithRules([{ id: "immune", kind: "effect", key: "coverImmunity", value: true }]);
		const cover = await own(agent, coverIdentity(6));
		expect(playButtons(cover), "not in use").not.toContain("pardon");
		await runGearPlay(cover, "useCover");
		await waitFor(() => playButtons(agent.items.get(cover.id)).includes("pardon"), { message: "the immunity while in use" });
		await cover.setFlag(SYSTEM_ID, "blown", true);
		await waitFor(() => !playButtons(agent.items.get(cover.id)).includes("pardon"), { message: "no immunity once blown" });
		expect((gearPlayContext(cover)?.lines ?? []).join(" "), "no line says it's in use").not.toContain("is using this cover identity");
	}, SLOW);

	it("F-296: a cargo named in a fight, by a player's client, has its count raised on the GC's (p85)", async () => {
		const transporter = await agentWithRules([{ id: "guard", kind: "effect", key: "cargoGuard", value: true }]);
		const cargo = await makeActor("agent", { ...linked, name: "Smoke Cargo" });
		await viewScene([{ actor: transporter, x: 5, y: 5 }, { actor: cargo, x: 6, y: 5 }]);
		const tokens = await tokensDrawn(transporter, cargo);
		const combat = await fight(tokens, [30, 20]);
		try {
			// The flag as runCargo writes it, which a player's client does without raising the count itself.
			await transporter.setFlag(SYSTEM_ID, "cargo", { uuid: cargo.uuid, name: cargo.name, before: [] });
			await waitFor(() => combat.combatants.find((entry) => entry.actorId === cargo.id)?.initiative === 30, { message: "the cargo's count raised to 30" });
		} finally {
			await combat.delete();
		}
	}, SLOW);

	it("F-297: an item may be named as cargo, and from Level 5 it gets false shipping papers (p85)", async () => {
		const transporter = await agentWithRules([
			{ id: "cargo", kind: "action", key: "protectPackage", text: "Name your cargo", time: "free", cargo: true },
			{ id: "guard", kind: "effect", key: "cargoGuard", value: true },
			{ id: "cover", kind: "effect", key: "cargoCover", value: true }
		]);
		const briefcase = await own(transporter, { name: "Briefcase", type: "gear", system: { category: "G", caliber: 1, sizeHands: "S/1h" } });
		fillNext({ choice: briefcase.uuid });
		expect(await useFeatAction(transporter, actionOf(transporter, "protectPackage").ref)).toBe(true);
		await waitFor(() => transporter.getFlag(SYSTEM_ID, "cargo")?.uuid === briefcase.uuid, { message: "the briefcase named" });
		const cover = await own(transporter, coverIdentity(5));
		const papers = await waitFor(() => transporter.items.find((item) => item.getFlag(SYSTEM_ID, "cargoCover")?.from === cover.uuid), { message: "the papers" });
		expect(papers.system.powerValue, "the same game effect").toBe(5);
		expect(coverItemsOf({ actors: [transporter.uuid] }).map((entry) => entry.id), "the papers aren't the Transporter's own cover").toEqual([cover.uuid]);
		// One the table has no item for is named.
		fillNext({ choice: "named" });
		fillNext({ text: "A crate of bearer bonds" });
		expect(await useFeatAction(transporter, actionOf(transporter, "protectPackage").ref)).toBe(true);
		await waitFor(() => transporter.getFlag(SYSTEM_ID, "cargo")?.name === "A crate of bearer bonds", { message: "the named cargo" });
	}, SLOW);
});
