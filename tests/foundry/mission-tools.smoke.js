/**
 * Mission tools for the GC (milestone M32): GC events (a shoddy item, a review, a mistaken identity,
 * Nature's Fury), Table 7.8's gear restrictions and burned agents, exposure flagged as it happens,
 * security devices on the map, and dispositions between NPCs with an ability's once-a-mission shift.
 *
 * The ledger and events count agents a player owns, and the sandbox has only the Gamemaster, so the
 * tests make a player of their own (deleted afterwards).
 */
import { changeMission, chargeExposure } from "../../module/actions/mission.js";
import { currentMission, currentReview } from "../../module/actions/campaign.js";
import { automaticShift, addDispositionToward, rollLoyalty } from "../../module/actions/disposition.js";
import { bringEvent, eventState } from "../../module/actions/events.js";
import { requestCheck } from "../../module/actions/gear.js";
import { readyForAttack, drawWeapon } from "../../module/actions/readiness.js";
import { deviceState, placeDevice } from "../../module/actions/security.js";
import { cardState } from "../../module/chat/check-card.js";
import { describe, expect, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import {
	PISTOL, attackFromSheet, clickCard, everyDie, flagOf, loc, makePlayer, newMessage, rollGcCheck, setSetting, setting, tokenOf, viewScene,
	warningKeys, withDice, SLOW
} from "./helpers.js";

/** An agent a player owns, at Career Level 1 as a Soldier, with a linked token and the weapons named. */
async function ownedAgent(weapons = [], data = {}) {
	const user = await makePlayer();
	const agent = await makeActor("agent", foundry.utils.mergeObject({
		ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
		prototypeToken: { actorLink: true },
		system: { attributes: { dex: { base: 14 }, cha: { base: 12 } } }
	}, data));
	const [soldier] = await giveItems(agent, "classes", "Soldier");
	await agent.update({ "system.advancement": [{ class: soldier.id, vitality: 6, attribute: "" }], "system.actionDice.value": 6 });
	if (weapons.length) await giveItems(agent, "weapons", weapons);
	return agent;
}

/** An event card posted since `count`. */
const eventCard = (count) => newMessage(count, (message) => eventState(message), "the event card");

describe("mission tools", () => {
	it("a Shoddy Item event widens a weapon's error range, and 4 dice make it worthless (p405)", async () => {
		const agent = await ownedAgent([PISTOL]);
		await viewScene([{ actor: agent }]);
		const pistol = agent.items.find((item) => item.name === PISTOL);
		const before = cardState(await attackFromSheet(agent, pistol, { distance: 20 })).error;
		await setSetting("gcActionDice", 6);
		const count = game.messages.size;
		await bringEvent("shoddyItem", { item: `${agent.id}.${pistol.id}`, dice: 2 });
		await eventCard(count);
		expect(pistol.system.shoddy, "2 dice on the pistol").toBe(2);
		expect(setting("gcActionDice"), "2 dice spent").toBe(4);
		const after = cardState(await attackFromSheet(agent, pistol, { distance: 20 })).error;
		expect(after, "2 error range a die").toBe(before + 4);
		// A trigger takes a die off: there's been an error with the pistol this mission? Not yet, so it costs all 4.
		await bringEvent("shoddyItem", { item: `${agent.id}.${pistol.id}`, dice: 4 });
		expect(pistol.system.worthless, "worthless").toBe(true);
		expect(pistol.system.condition).toBe("destroyed");
		expect(await readyForAttack(agent, pistol), "a worthless weapon can't be used").toBe(false);
		expect(setting("gcActionDice")).toBe(0);
	}, SLOW);

	it("Under Review lowers the picks' Caliber and hampers Accomplishment until objectives are met in a row (p406)", async () => {
		const agent = await ownedAgent();
		await setSetting("missionCaliber", 4);
		await setSetting("gcActionDice", 4);
		// Only in the Intel Phase (p406, M47). A fresh ledger reads as in the phase, so it's ended first.
		await changeMission((ledger) => { ledger.intelPhase = false; });
		await bringEvent("underReview", { dice: 2 });
		expect(currentReview().dice, "a review outside the Intel Phase").toBeFalsy();
		await changeMission((ledger) => { ledger.intelPhase = true; });
		await bringEvent("underReview", { dice: 2 });
		expect(currentReview().dice).toBe(2);
		await waitFor(() => agent.system.loadout.missionCaliber === 2, { message: `picks at Caliber II (${agent.system.loadout.missionCaliber})` });
		const card = await rollGcCheck(agent, "profession", "accomplishment");
		// The card also notes that an agency agent's check comes as the mission ends, since the phase is still on.
		expect(cardState(card).reason, "the review on the card").toContain(loc("spycraft.events.reviewCheck", { dice: 2 }));
		expect(cardState(card).dc, "DC 15 + twice the Threat Level").toBeGreaterThan(15);
		// A second review isn't allowed while one runs.
		await bringEvent("underReview", { dice: 1 });
		expect(currentReview().dice).toBe(2);
		await changeMission((ledger) => {
			ledger.objectives.push({ id: "a1", type: "infiltrate", grade: 2, scene: 1 }, { id: "a2", type: "acquire", grade: 2, scene: 1 }, { id: "a3", type: "rescue", grade: 1, scene: 1 });
		});
		await changeMission((ledger) => { ledger.objectives[0].done = true; });
		await waitFor(() => currentReview().streak === 1, { message: "one objective met" });
		await changeMission((ledger) => { ledger.objectives[1].failed = true; });
		await waitFor(() => currentReview().streak === 0, { message: "a failure starts the count again" });
		await changeMission((ledger) => { ledger.objectives[1].done = true; ledger.objectives[2].done = true; });
		await waitFor(() => currentReview().dice === 0, { message: "the review ends" });
		await waitFor(() => agent.system.loadout.missionCaliber === 4, { message: "picks back at Caliber IV" });
	}, SLOW);

	it("Table 7.8's restrictions take picks, and a burned agent has no mission gear (p439, p442)", async () => {
		const agent = await ownedAgent([PISTOL]);
		const allowed = agent.system.loadout.picks.total.allowed;
		await changeMission((ledger) => {
			ledger.gearRestrictions.push({ id: "r1", key: "onePickPlayer", ignored: false });
		});
		await waitFor(() => agent.system.loadout.picks.total.allowed === allowed - 1, { message: "a pick taken" });
		expect(warningKeys(agent)).toContain("spycraft.warnings.picksRestricted");
		await changeMission((ledger) => {
			ledger.gearRestrictions.push({ id: "r2", key: "weapons", ignored: false, options: ["Knife"] });
		});
		const pistol = agent.items.find((item) => item.name === PISTOL);
		await pistol.update({ "system.pick.source": "mission" });
		await waitFor(() => agent.system.loadout.restricted.includes(pistol.id), { message: "the pistol isn't on the list" });

		// Exposure that takes the agent below 0 burns them; the GC may take their mission gear back.
		await agent.update({ "system.reputation": 1 });
		await changeMission((ledger) => { ledger.exposure = [...ledger.exposure, "noise"]; });
		const count = game.messages.size;
		await chargeExposure(agent, "noise", "drawMedium");
		expect(agent.system.standing).toBe("burned");
		expect(agent.system.loadout.picks.total.allowed, "no mission picks").toBe(0);
		expect(warningKeys(agent)).toContain("spycraft.warnings.burned");
		expect(await requestCheck(agent), "no Request check").toBeFalsy();
		const note = await newMessage(count, (message) => flagOf(message, "burned"), "the burned note");
		await clickCard(note, "[data-burned-action=return]");
		await waitFor(() => !agent.items.get(pistol.id), { message: "the mission pistol taken back" });
	}, SLOW);

	it("drawing a weapon with the noise objective in play is flagged for the GC to charge (Table 7.7)", async () => {
		const agent = await ownedAgent([PISTOL]);
		await agent.update({ "system.reputation": 10 });
		await changeMission((ledger) => { ledger.exposure = [...ledger.exposure, "noise"]; });
		const pistol = agent.items.find((item) => item.name === PISTOL);
		const count = game.messages.size;
		await drawWeapon(agent, pistol);
		const flag = await newMessage(count, (message) => flagOf(message, "exposureFlag"), "the exposure flag");
		const state = flagOf(flag, "exposureFlag");
		expect(state.group).toBe("noise");
		expect(state.key.startsWith("draw"), `a drawing infraction (${state.key})`).toBe(true);
		await clickCard(flag, "[data-flag-action=charge]");
		await waitFor(() => agent.system.reputation < 10, { message: "Reputation charged" });
		await waitFor(() => flagOf(game.messages.get(flag.id), "exposureFlag").status === "charged", { message: "the card marked charged" });
		expect(currentMission().agents[agent.id].exposure).toHaveLength(1);
	}, SLOW);

	it("a pressure plate springs the pit connected to it when an agent walks on it (Table 7.9, p439)", async () => {
		const agent = await ownedAgent();
		await viewScene([{ actor: agent, x: 5, y: 5 }]);
		const plate = await placeDevice({ key: "pressurePlate", pr: 1 }, { values: { label: "Plate" }, point: { x: 850, y: 550 } });
		expect(deviceState(plate).region, "the plate's Region").toBeTruthy();
		const pit = await placeDevice({ key: "pit", pr: 2 }, { values: { links: [plate.id] }, point: { x: 850, y: 550 } });
		const count = game.messages.size;
		await withDice(everyDie(2), () => tokenOf(agent).document.move([{ x: 800, y: 500 }]));
		await waitFor(() => deviceState(game.messages.get(plate.id)).status === "triggered", { message: "the plate tripped" });
		const damage = await newMessage(count, (message) => flagOf(message, "damage"), "the pit's damage card");
		expect(flagOf(damage, "damage").types).toEqual(["falling"]);
		expect(deviceState(game.messages.get(pit.id)).status).toBe("triggered");
	}, SLOW);

	it("a lock seals its door until its check opens it, and a search finds a hidden device (p439)", async () => {
		const agent = await ownedAgent([], { system: { attributes: { int: { base: 14 } } } });
		const scene = await viewScene([{ actor: agent, x: 5, y: 5 }]);
		const [door] = await scene.createEmbeddedDocuments("Wall", [{ c: [700, 500, 700, 600], door: CONST.WALL_DOOR_TYPES.DOOR }]);
		const lock = await placeDevice({ key: "padlock", pr: 1 }, { values: {}, point: { x: 700, y: 550 } });
		await waitFor(() => scene.walls.get(door.id).ds === CONST.WALL_DOOR_STATES.LOCKED, { message: "the door locked" });
		const camera = await placeDevice({ key: "videoCamera", pr: 1 }, { values: { hidden: 12 }, point: { x: 600, y: 600 } });
		await rollGcCheck(agent, "search", "perception", { natural: 20 });
		await waitFor(() => deviceState(game.messages.get(camera.id)).found.includes(agent.uuid), { message: "the camera found" });
		await rollGcCheck(agent, "security", "disable", { natural: 20 });
		await waitFor(() => scene.walls.get(door.id).ds === CONST.WALL_DOOR_STATES.CLOSED, { message: "the door unlocked" });
		await waitFor(() => deviceState(game.messages.get(lock.id)).status === "open", { message: "the lock open" });
	}, SLOW);

	it("an NPC feels something toward another NPC, picks a side, and takes one automatic shift a mission (p459)", async () => {
		const agent = await ownedAgent();
		const npc = await makeActor("npc");
		const other = await makeActor("npc");
		await addDispositionToward(npc, other);
		const sheet = await renderSheet(npc);
		sheet.changeTab("disposition", "primary", { force: true });
		await waitFor(() => sheet.element.querySelector(`[data-agent-id="${other.id}"]`), { message: "the other NPC on the tab" });
		const count = game.messages.size;
		await rollLoyalty(npc, [agent.id, other.id]);
		await newMessage(count, (message) => message.content.includes(npc.name), "the loyalty note");
		expect(await automaticShift(npc, agent, 1), "the first shift").toBe(true);
		expect(npc.system.dispositionToward(agent.id)).toBe("intrigued");
		// automaticShift resolves once it has shifted, or refused (module/actions/disposition.js).
		await automaticShift(npc, agent, 1);
		expect(npc.system.dispositionToward(agent.id), "no second shift this mission").toBe("intrigued");
	}, SLOW);

	it("Mistaken Identity posts its Complex Task with a rising DC, and Nature's Fury hits the selected (p401–404)", async () => {
		const agent = await ownedAgent();
		await viewScene([{ actor: agent }]);
		const count = game.messages.size;
		await bringEvent("mistakenIdentity", { agent: agent.id, dice: 2, prompted: true });
		const task = await newMessage(count, (message) => flagOf(message, "complexTask")?.event, "the task card");
		const state = flagOf(task, "complexTask");
		expect(state.dcStep).toBe(2);
		expect(state.need).toBe(3);
		tokenOf(agent).control({ releaseOthers: true });
		const fury = await bringEvent("naturesFury", { fury: "earthquake.tremor", prompted: true });
		// The dice stay low until the save and the damage have rolled.
		await withDice(everyDie(1), async () => {
			await clickCard(fury, "[data-event-action=applyFury]");
			await waitFor(() => agent.statuses.has("sprawled"), { message: "knocked sprawled" });
		});
	}, SLOW);
});
