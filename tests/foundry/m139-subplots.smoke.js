/**
 * M139, Subplots and Interests (p55–58): Impending Doom's contagion, time limit and stake; a Debt's collectors armed
 * and withdrawing; Amnesia's hidden second Subplot; giving up an Interest; and Discredited charged at the builder's
 * Finish.
 *
 * The Award counts agents a player owns, and the sandbox has only the Gamemaster, so the tests make a player of their
 * own, as m47-subplots does.
 */
import { AgentBuilder, windowId } from "../../module/apps/AgentBuilder.js";
import { rollSubplot, toggleSubplot } from "../../module/actions/dossier.js";
import { endMission } from "../../module/actions/gear.js";
import { doomRecord, runningContagions } from "../../module/actions/hazards.js";
import { setIntelPhase } from "../../module/actions/mission.js";
import { revealSubplot } from "../../module/actions/subplot-play.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { packId, SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, renderSheet, sceneWithTokens, waitFor } from "./harness.js";
import {
	BUILDING, advanceClock, builderWindow, change, click, clickCard, fill, fillNext, find, flagOf, makePlayer, newMessage, pause, redraw, setSetting,
	withDice, SLOW
} from "./helpers.js";

/** An agent a player owns, at Career Level 1 in the Soldier class. */
async function ownedAgent(data = {}) {
	const user = await makePlayer();
	const agent = await makeActor("agent", foundry.utils.mergeObject({ ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } }, data));
	const [soldier] = await giveItems(agent, "classes", "Soldier");
	await agent.update({ "system.advancement": [{ class: soldier.id, vitality: 6, attribute: "" }] });
	return agent;
}

/** A Subplot of a kind on an agent. */
async function subplotOf(agent, kind, data = {}) {
	const [item] = await agent.createEmbeddedDocuments("Item", [foundry.utils.mergeObject({ name: `Smoke ${kind}`, type: "subplot", system: { kind } }, data)]);
	return item;
}

describe("m139-subplots", () => {
	it("an Impending Doom's contagion saves at each active mission's end, and nothing recovers or treats it until it ends (p57)", async () => {
		const agent = await ownedAgent();
		// E. coli: Complexity DC 30, within 50 + 3 × any Threat Level; its secondary phase is DC 14, 1d2 Con.
		const doom = await subplotOf(agent, "impendingDoom", { system: { doom: { form: "contagion", contagion: "disease.eColi" } } });
		const record = await waitFor(() => doomRecord(agent, doom.uuid), { message: "the doom's contagion" });
		expect(record.stage).toBe("secondary");
		expect(record.due, "never due on the clock").toBe(null);
		expect(runningContagions(agent).length, "nothing treats it").toBe(0);
		// Activating it gives no surprise dice: those are an enemy force's.
		await setIntelPhase(true);
		let count = game.messages.size;
		expect(await toggleSubplot(doom)).toBe(true);
		await pause();
		expect(game.messages.contents.slice(count).some((message) => flagOf(message, "eventBudget")), "no surprise dice").toBe(false);
		// The mission's end calls for its save; a failure brings 1d2 Con, which the end's healing leaves.
		count = game.messages.size;
		answerDialog(() => "yes");
		await withDice([[2, 20]], () => endMission());
		const save = await newMessage(count, (message) => cardState(message)?.save?.consequence?.type === "contagion", "the doom's save");
		expect(cardOutcome(cardState(save)).success).toBe(false);
		await clickCard(save, "[data-check-action=resolve]");
		// The damage lands before the record that holds it is written.
		await waitFor(() => agent.system.attributeDamage.con.temporary >= 1 && doomRecord(agent, doom.uuid)?.held?.con, { message: "the Con damage, held" });
		const lost = agent.system.attributeDamage.con.temporary;
		expect(doomRecord(agent, doom.uuid).held.con.temporary).toBe(lost);
		// A second End Mission in the same mission rolls no second save, and heals none of it.
		count = game.messages.size;
		answerDialog(() => "yes");
		await endMission();
		await pause(600);
		expect(game.messages.contents.slice(count).some((message) => cardState(message)?.save?.consequence?.type === "contagion"), "one save a mission").toBe(false);
		expect(agent.system.attributeDamage.con.temporary, "held against recovery").toBe(lost);
		// Completed, the threat ends: its contagion goes, and the next mission's end heals it.
		await doom.update({ "system.completed": true });
		await waitFor(() => !doomRecord(agent, doom.uuid), { message: "the contagion released" });
		answerDialog(() => "yes");
		await endMission();
		await waitFor(() => agent.system.attributeDamage.con.temporary === 0, { message: "healed at last" });
	}, SLOW);

	it("an Impending Doom's time limit runs out on the clock, and its card takes the contact at stake (p57)", async () => {
		const agent = await ownedAgent();
		const [contact] = await agent.createEmbeddedDocuments("Item", [{ type: "contact", name: "Smoke Hostage" }]);
		const doom = await subplotOf(agent, "impendingDoom", { system: { doom: { form: "deadline", stake: "contact", contact: contact.id } } });
		await waitFor(() => contact.system.unavailable === "subplot", { message: "the contact out of play" });
		await doom.update({ "system.doom.deadline": game.time.worldTime + 3600 });
		const count = game.messages.size;
		await advanceClock(3601);
		const card = await newMessage(count, (message) => flagOf(message, "doomStake")?.subplot === doom.uuid, "the stake card");
		expect(doom.system.doom.timeUp).toBe(true);
		await clickCard(card, "[data-doom-stake=take]");
		await waitFor(() => !agent.items.has(contact.id) && doom.system.doom.stakePaid, { message: "the contact lost" });
	}, SLOW);

	it("a failed Impending Doom finale still completes for its XP, and its card takes a Wealth point (p58)", async () => {
		const agent = await ownedAgent();
		await agent.update({ "system.wealth.lifestyle": 3 });
		const doom = await subplotOf(agent, "impendingDoom", { system: { doom: { form: "force", stake: "wealth" } } });
		const count = game.messages.size;
		await doom.update({ "system.failed": true });
		expect([doom.system.completed, doom.system.failed, doom.system.doom.lost], "completed, as lost").toEqual([true, false, true]);
		expect([doom.system.ledger.completed, doom.system.ledger.failed], "its XP paid").toEqual([true, false]);
		const card = await newMessage(count, (message) => flagOf(message, "doomStake")?.subplot === doom.uuid, "the stake card");
		fillNext({ choice: "lifestyle" });
		await clickCard(card, "[data-doom-stake=take]");
		await waitFor(() => agent.system._source.wealth.lifestyle === 2 && doom.system.doom.stakePaid, { message: "the Wealth point lost" });
	}, SLOW);

	it("a Debt's collectors carry a weapon up to the mission's Caliber and withdraw once the agent is wounded (p57)", async () => {
		const agent = await ownedAgent({ prototypeToken: { actorLink: true } });
		const debt = await subplotOf(agent, "debt");
		await setIntelPhase(true);
		await toggleSubplot(debt);
		await sceneWithTokens([agent], { timeout: 40_000 });
		await setSetting("missionCaliber", 1);
		const index = await game.packs.get(packId("weapons")).getIndex({ fields: ["system.caliber", "system.reputationOnly"] });
		const weapon = index.find((entry) => entry.system?.caliber === 1 && !entry.system?.reputationOnly);
		const heavy = index.find((entry) => entry.system?.caliber > 1);
		let offered = true;
		answerDialog((_dialog, element) => {
			// Weapons over the mission's Caliber aren't offered.
			offered = Boolean(element.querySelector(`[name=weapon] option[value="${heavy.uuid}"]`));
			fill(element, { moreThugs: 0, higherTier: 0, weapon: weapon.uuid });
		});
		await rollSubplot(debt);
		const thugs = await waitFor(() => game.actors.find((actor) => actor.flags?.[SYSTEM_ID]?.subplot?.subplot === debt.uuid), { message: "the collectors" });
		expect(offered, "no heavier weapon offered").toBe(false);
		expect(thugs.items.some((item) => item.name === weapon.name), "the weapon carried").toBe(true);
		await waitFor(() => canvas.scene.tokens.filter((token) => token.actorId === thugs.id).length === 2, { message: "the collectors' tokens" });
		// A wound sends them off.
		const count = game.messages.size;
		await agent.update(agent.system.healthUpdate("wounds", agent.system.wounds.value - 1));
		const card = await newMessage(count, (message) => flagOf(message, "collectorsWithdraw")?.subplot === debt.uuid, "the withdrawal card");
		await clickCard(card, "[data-collectors-withdraw=remove]");
		await waitFor(() => !canvas.scene.tokens.some((token) => token.actorId === thugs.id), { message: "the collectors gone" });
	}, SLOW);

	it("an Amnesia hides its second Subplot until its memory comes back, and the GC drops or keeps it when it's lost (p56)", async () => {
		const agent = await ownedAgent();
		const amnesia = await subplotOf(agent, "amnesia");
		const second = await subplotOf(agent, "nemesis");
		await amnesia.update({ "system.hides": second.id });
		await waitFor(() => second.system.hidden, { message: "the second Subplot hidden" });
		expect(agent.system.subplotsOpen, "no slot until it's revealed").toBe(1);
		await second.update({ "system.completed": true });
		expect(second.system.completed, "can't complete while hidden").toBe(false);
		await setIntelPhase(true);
		expect(await toggleSubplot(second), "can't be activated while hidden").toBe(false);
		expect(await revealSubplot(second), "the GC can't reveal it past the Amnesia").toBe(false);
		// Shown to the GC on the Dossier, tagged.
		const sheet = await renderSheet(agent);
		await waitFor(() => [...sheet.element.querySelectorAll(".spycraft-tag")].some((tag) => tag.textContent.trim() === game.i18n.localize("spycraft.subplot.amnesia.hiddenTag")), { message: "the Hidden tag" });
		await sheet.close();
		// Won, the memory reveals it.
		await amnesia.update({ "system.completed": true });
		await waitFor(() => !second.system.hidden, { message: "revealed" });
		expect(agent.system.subplotsOpen).toBe(1);

		// Lost: kept for later, it stays hidden until the GC reveals it.
		const lost = await subplotOf(agent, "amnesia");
		const third = await subplotOf(agent, "wanted");
		await lost.update({ "system.hides": third.id });
		await waitFor(() => third.system.hidden, { message: "the third hidden" });
		let count = game.messages.size;
		await lost.update({ "system.failed": true });
		let card = await newMessage(count, (message) => flagOf(message, "amnesiaLost")?.hidden === third.uuid, "the GC's choice");
		await clickCard(card, "[data-amnesia-lost=keep]");
		await waitFor(() => lost.system.hides === "", { message: "kept for later" });
		expect(third.system.hidden).toBe(true);
		expect(await revealSubplot(third)).toBe(true);
		expect(third.system.hidden).toBe(false);

		// Lost and dropped, it's gone.
		const dropped = await subplotOf(agent, "amnesia");
		const fourth = await subplotOf(agent, "fear");
		await dropped.update({ "system.hides": fourth.id });
		await waitFor(() => fourth.system.hidden, { message: "the fourth hidden" });
		count = game.messages.size;
		await dropped.update({ "system.failed": true });
		card = await newMessage(count, (message) => flagOf(message, "amnesiaLost")?.hidden === fourth.uuid, "the GC's choice");
		await clickCard(card, "[data-amnesia-lost=drop]");
		await waitFor(() => !agent.items.has(fourth.id), { message: "dropped" });
	}, SLOW);

	it("giving up an Interest on the sheet loses its slot for good (p55)", async () => {
		const agent = await ownedAgent({ system: { interests: ["Chess", "Opera"] } });
		const allowed = agent.system.allowances.interests.allowed;
		const sheet = await renderSheet(agent);
		fillNext({ choice: "Chess" });
		answerDialog(() => "yes");
		await click(sheet, "[data-action=giveUpInterest]");
		await waitFor(() => agent.system.interestsGivenUp === 1, { message: "the Interest given up" });
		expect([...agent.system.interests]).toEqual(["Opera"]);
		expect(agent.system.allowances.interests.allowed).toBe(allowed - 1);
		await sheet.close();
	}, SLOW);

	it("a Discredited Subplot taken in the builder costs its fall at Finish (p57)", async () => {
		const actor = await makeActor("agent");
		expect(actor.system.reputation).toBe(2);
		AgentBuilder.open(actor);
		const builder = await builderWindow(windowId(actor));
		await redraw(builder, () => change(find(builder, "[name=name]"), "Smoke Discredited"));
		await redraw(builder, () => click(builder, "[data-action=goStep][data-step=subplots]"));
		await redraw(builder, () => click(builder, "[data-action=addSubplot]"));
		const kind = find(builder, "select[name$='.system.kind']");
		await redraw(builder, () => change(kind, "discredited"));
		const drop = find(builder, "input[name$='.system.drop']");
		expect(Number(drop.value), "the least shown").toBe(10);
		// Less than the least is taken as the least.
		await redraw(builder, () => change(drop, "9"));
		const subplotDraft = () => builder.draft.items.find((item) => item.type === "subplot");
		expect(subplotDraft().system.drop).toBe(10);
		const blocking = () => Object.values(builder.creationStatus().steps).flatMap((step) => step.issues).filter((issue) => issue.blocking).map((issue) => issue.key);
		expect(blocking()).not.toContain("spycraft.builder.issues.discreditedDrop");
		await redraw(builder, () => change(find(builder, "input[name$='.system.drop']"), "12"));
		expect(subplotDraft().system.drop).toBe(12);
		// The GM finishes past what's still unmet, and confirms what's left unspent.
		answerDialog(() => "yes");
		answerDialog(() => "yes");
		await click(builder, "[data-action=finish]");
		const subplot = await waitFor(() => actor.items.find((item) => item.type === "subplot" && item.system.target), { message: "the fall charged", timeout: 45_000 });
		expect([subplot.system.drop, subplot.system.target, actor.system.reputation]).toEqual([12, 2, -10]);
		await actor.sheet.close();
	}, BUILDING);
});
