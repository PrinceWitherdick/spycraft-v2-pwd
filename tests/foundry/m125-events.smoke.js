/**
 * M125: GC events and the mission. An event's NPCs, Wanted followed through, the triggers the system spots, Rival
 * Approach's offer, the Mission Design worksheet's fields, Table 7.6's crucial check, the Net Worth scale, NPC
 * ammunition and a withheld reward (p401–447).
 *
 * Answers go through stored state and the dialogs' own fields, so dice never decide what's tested.
 */
import { playerAgents } from "../../module/actions/action-dice.js";
import { reloadWeapon, tracksAmmo } from "../../module/actions/ammo.js";
import { activeCampaign, currentMission } from "../../module/actions/campaign.js";
import { callContact } from "../../module/actions/contacts.js";
import { bringEvent, detectTrigger, eventState, logEvent, wantedState } from "../../module/actions/events.js";
import { changeMission, missionTotals, postCrucialTask } from "../../module/actions/mission.js";
import { endScene } from "../../module/actions/scene.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { PISTOL, clickCard, fillNext, flagOf, makePlayer, newMessage, setSetting, setting, SLOW } from "./helpers.js";

/** An agent a player owns, so it's one of the team. */
async function ownedAgent(data = {}) {
	const user = await makePlayer();
	return makeActor("agent", foundry.utils.mergeObject({ ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } }, data));
}

/** An event card posted since `count`. */
const eventCard = (count) => newMessage(count, (message) => eventState(message), "the event card");

/** Answer every team agent's question about the rival's offer. */
function answerRival(answer) {
	for (let index = 0; index < playerAgents().length; index++) answerDialog(() => answer);
}

describe("m125-events", () => {
	it("a Surprise Combat's card brings its leaders and their hired guns into an Events folder (p405)", async () => {
		await ownedAgent();
		await setSetting("gcActionDice", 6);
		const count = game.messages.size;
		await bringEvent("surpriseCombat", { dice: 1, raise: 0 });
		const card = await eventCard(count);
		expect(eventState(card).controls).toContain("bringCast");
		expect(eventState(card).cast.map((group) => group.role)).toEqual(["leader", "squad"]);
		fillNext({ foes: "armed" });
		answerDialog(() => undefined);
		const before = game.actors.filter((actor) => actor.getFlag(SYSTEM_ID, "eventCast")).length;
		await clickCard(card, "[data-event-action=bringCast]");
		await waitFor(() => game.actors.filter((actor) => actor.getFlag(SYSTEM_ID, "eventCast")).length >= before + 2, { message: "the leader and the squad made" });
		const made = game.actors.filter((actor) => actor.getFlag(SYSTEM_ID, "eventCast")?.event === "surpriseCombat");
		expect(made.every((actor) => actor.folder?.name === "Events"), "in the Events folder").toBe(true);
		for (const actor of made) await actor.delete();
	}, SLOW);

	it("a Wanted event keeps the hunt going, and an escape brings the next wave a Tier higher (p406)", async () => {
		await ownedAgent();
		await setSetting("gcActionDice", 6);
		const count = game.messages.size;
		await bringEvent("wanted", { dice: 1, escapes: 0 });
		const card = await eventCard(count);
		expect(wantedState().active, "the hunt is on").toBe(true);
		expect(eventState(card).controls).toContain("wantedEscaped");
		answerDialog(() => "no");
		await clickCard(card, "[data-event-action=wantedEscaped]");
		await waitFor(() => wantedState().escapes === 1, { message: "one escape counted" });
		await setSetting("wanted", {});
	}, SLOW);

	it("spots an escape, a big blast and the last mission's ignored objectives as triggers (p405–406)", async () => {
		await ownedAgent();
		await setSetting("eventLog", {});
		expect(detectTrigger("surpriseChase")).toBe("");
		await logEvent("escapes", { name: "Smoke runner" });
		expect(detectTrigger("surpriseChase")).toBeTruthy();
		await logEvent("blasts", { damage: 24 });
		expect(detectTrigger("undesiredAttention")).toBeTruthy();
		const log = setting("missionLog") ?? [];
		await setSetting("missionLog", [...log, { name: "Smoke", agents: [], ignored: 2 }]);
		expect(detectTrigger("underReview")).toContain("2");
		await setSetting("missionLog", log);
		await setSetting("eventLog", {});
	}, SLOW);

	it("Rival Approach's join offer pays every agent who accepts, and one refusal withdraws a bribe (p404–405)", async () => {
		const agent = await ownedAgent({ system: { allegiance: "faction" } });
		await setSetting("gcActionDice", 8);
		let count = game.messages.size;
		await bringEvent("rivalApproach", { dice: 2, offer: "join" });
		const join = await eventCard(count);
		const before = agent.system.reputation;
		answerRival("yes");
		await clickCard(join, "[data-event-action=rivalAccept]");
		await waitFor(() => agent.system.reputation === before + 2, { message: "2 Reputation, 1 a die" });
		await waitFor(() => !eventState(game.messages.get(join.id)).controls.includes("rivalAccept"), { message: "the offer closed" });
		count = game.messages.size;
		await bringEvent("rivalApproach", { dice: 2, offer: "fail" });
		const bribe = await eventCard(count);
		count = game.messages.size;
		answerRival("no");
		await clickCard(bribe, "[data-event-action=rivalAccept]");
		await newMessage(count, (message) => message.content.includes(agent.name) && /refuses/.test(message.content), "the refusal");
		expect(agent.items.some((item) => item.getFlag(SYSTEM_ID, "rivalBribe")), "no contact").toBe(false);
	}, SLOW);

	it("a rival's bribed contact answers once without a check, then declines (p404)", async () => {
		const agent = await ownedAgent();
		await setSetting("gcActionDice", 8);
		const count = game.messages.size;
		await bringEvent("rivalApproach", { dice: 3, offer: "fail" });
		const bribe = await eventCard(count);
		answerRival("yes");
		await clickCard(bribe, "[data-event-action=rivalAccept]");
		const contact = await waitFor(() => agent.items.find((item) => item.getFlag(SYSTEM_ID, "rivalBribe")), { message: "the bribed contact" });
		expect(contact.system.grade, "the dice's grade").toBe("confederate");
		await contact.update({ "system.people": [{ kind: "consultant", grade: "confederate", skill: "analysis" }] });
		const calls = game.messages.size;
		await callContact(agent, contact, 0);
		await newMessage(calls, (message) => flagOf(message, "contactCall"), "the person's card, with no check");
		expect(contact.getFlag(SYSTEM_ID, "bribeSpent")).toBe(true);
		// Next mission the person could come again, but the bribe answers only once.
		await contact.update({ "system.people": [{ kind: "consultant", grade: "confederate", skill: "analysis", summoned: false }] });
		const later = game.messages.size;
		const again = await callContact(agent, contact, 0);
		expect(again?.message ?? "", "the bribe declines").toContain(contact.name);
		expect(game.messages.size, "no second card").toBe(later);
	}, SLOW);

	it("a scene scripted dramatic starts dramatic, free, when End Scene reaches it (p426, p432)", async () => {
		await setSetting("dramaticScene", false);
		await setSetting("gcActionDice", 5);
		const now = setting("sceneCount") ?? 1;
		await changeMission((ledger) => {
			ledger.intelPhase = false;
			ledger.fieldSince = now;
			ledger.sceneList = [{ id: "a", name: "Docks", dramatic: false, notes: "" }, { id: "b", name: "Rooftop", dramatic: true, notes: "" }];
		});
		await endScene();
		await waitFor(() => setting("dramaticScene") === true, { message: "the second scene dramatic" });
		expect(setting("gcActionDice"), "no dice spent").toBe(5);
		await setSetting("dramaticScene", false);
		await changeMission((ledger) => { ledger.sceneList = []; });
	}, SLOW);

	it("posts a crucial skill check objective's Complex Task at its grade's DC (Table 7.6, p433)", async () => {
		await ownedAgent();
		await changeMission((ledger) => {
			ledger.objectives = [{ id: "c", type: "crucialSkillCheck", grade: 3, scene: 1, critical: false, secondary: false, label: "Crack the vault" }];
		});
		const count = game.messages.size;
		fillNext({ form: "task", challenges: 3 });
		await postCrucialTask(0);
		const card = await newMessage(count, (message) => flagOf(message, "complexTask"), "the task card");
		const task = flagOf(card, "complexTask");
		expect(task.need).toBe(3);
		expect(task.dc).toBeGreaterThan(9);
		expect(task.name).toBe("Crack the vault");
		await changeMission((ledger) => { ledger.objectives = []; });
	}, SLOW);

	it("the Net Worth scale shrinks every Net Worth amount and a new agent's start (p442)", async () => {
		await setSetting("netWorthScale", 100);
		try {
			await waitFor(() => activeCampaign().money === 0.01, { message: "the campaign's multiplier at 1/100" });
			const agent = await makeActor("agent", { system: { allegiance: "freelance" } });
			expect(agent.system.netWorth, "1/100 of $100,000").toBe(1000);
		} finally {
			await setSetting("netWorthScale", 1);
		}
	}, SLOW);

	it("an NPC counts its shots: 3 stockpiles for a special NPC, and Reload draws on them (p447)", async () => {
		await setSetting("npcAmmo", true);
		const npc = await makeActor("npc", { system: { category: "special" } });
		const [pistol] = await giveItems(npc, "weapons", PISTOL);
		const option = pistol.system.ammoState;
		expect(tracksAmmo(npc, pistol), "tracked").toBe(true);
		const perStockpile = pistol.system.ammoOptions[0].reloads;
		expect(option.reloads, "three stockpiles").toBe(perStockpile * 3);
		await pistol.update({ "system.shots": 0 });
		await reloadWeapon(npc, pistol);
		await waitFor(() => pistol.system.ammoState.loaded > 0, { message: "reloaded" });
		expect(pistol.system.ammoState.reloads).toBe(perStockpile * 3 - 1);
		await setSetting("npcAmmo", false);
		expect(tracksAmmo(npc, pistol), "off by the setting").toBe(false);
		await setSetting("npcAmmo", true);
	}, SLOW);

	it("a failed critical objective withholds every agent's Caliber reward (p441)", async () => {
		await ownedAgent();
		await changeMission((ledger) => {
			ledger.objectives = [{ id: "k", type: "infiltrate", grade: 2, scene: 1, critical: true, secondary: false, label: "", failed: true }];
		});
		const totals = missionTotals(currentMission());
		expect(totals.agents.length).toBeGreaterThan(0);
		expect(totals.agents.every(({ reward }) => reward.base === 0 && reward.withheld), "withheld").toBe(true);
		await changeMission((ledger) => { ledger.objectives = []; });
	}, SLOW);
});
