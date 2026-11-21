/**
 * M122: the gadget Mechanisms nothing read before (p280–283). Flight flies on its own terms, a Hologram tells the GC
 * its DC, X-ray vision sees through walls, Weather control makes free weather, a Chemical transfer carries a sample,
 * Upgraded gives a miniature gear pick upgrades, a Proteus modification's second Housing shares the gadget, and Voice
 * control works a Housing that isn't carried.
 */
import { aimCombatant } from "../../module/actions/combat-actions.js";
import { gadgetOf, housingReach } from "../../module/actions/gadgets.js";
import { hazardsOf } from "../../module/actions/hazards.js";
import { WALL_SAVE_FLAG } from "../../module/actions/map-reading.js";
import { perceivesToken } from "../../module/actions/senses.js";
import { cardState } from "../../module/chat/check-card.js";
import { gearPlayContext, runGearPlay } from "../../module/sheets/gear-play.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, fromPack, it, makeActor, stage, waitFor } from "./harness.js";
import { SLOW, fight, fillNext, flagOf, loc, newMessage, releaseTargets, setSetting, setting, tokenOf, tokensDrawn, viewScene, warnedBy } from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
const linked = { prototypeToken: { actorLink: true } };

/** Give an actor an item made from data. */
async function own(actor, data) {
	const [item] = await actor.createEmbeddedDocuments("Item", [data]);
	return item;
}

/** A Mechanism from the gadgets pack, with owned changes. */
async function mechanism(actor, name, system = {}) {
	const data = (await fromPack("gadgets", name)).toObject();
	return own(actor, { ...data, system: { ...data.system, ...system } });
}

/** A gear item of some Size. */
const thing = (actor, name, system = {}) => own(actor, { name, type: "gear", system: { category: "T", caliber: 1, sizeHands: "T/1h", ...system } });

/** The sheet's "In play" lines and button keys. */
function play(item) {
	const context = gearPlayContext(item) ?? { lines: [], buttons: [] };
	return { lines: context.lines, buttons: context.buttons.map((entry) => entry.play) };
}

/** Whether a card's text says something, as the reader sees it. */
function says(message, text) {
	const div = document.createElement("div");
	div.innerHTML = message.content;
	return div.textContent.includes(text);
}

/** A wall from one point to another (in pixels) that blocks sight and sound. */
const wall = (c) => ({
	c, move: CONST.WALL_MOVEMENT_TYPES.NORMAL, sight: CONST.WALL_SENSE_TYPES.NORMAL, light: CONST.WALL_SENSE_TYPES.NORMAL, sound: CONST.WALL_SENSE_TYPES.NORMAL
});

describe("m122-mechanisms", () => {
	it("Flight gives a 60-ft. flying Speed, refuses Aim, and Turn sharply asks for Tumble at DC 25 (p281)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		const foe = await makeActor("npc", { ...linked, system: { category: "special" } });
		const pack = await thing(agent, "Backpack", { sizeHands: "S/—" });
		const flight = await mechanism(agent, "Flight", { housing: pack.id });
		expect(agent.system.flightSpeed, "off").toBe(0);
		await runGearPlay(flight, "switchGadget");
		await waitFor(() => agent.system.featEffects?.gadgetFlight && agent.system.flightSpeed === 60, { message: "flying at 60 ft." });
		expect(play(flight).buttons).toContain("turnSharply");
		expect(play(flight).lines.some((line) => line.includes("60"))).toBe(true);
		stage("Turn sharply");
		const count = game.messages.size;
		fillNext({});
		await runGearPlay(flight, "turnSharply");
		const card = await newMessage(count, (message) => cardState(message)?.check === "tumble", "the Tumble check");
		expect(cardState(card).dc).toBe(25);
		stage("Aim refused in flight");
		await viewScene([{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: foe, x: 5, y: 2, disposition: HOSTILE }]);
		await tokensDrawn(agent, foe);
		tokenOf(foe).setTarget(true, { releaseOthers: true });
		const combat = await fight([tokenOf(agent), tokenOf(foe)], [20, 10]);
		await combat.startCombat();
		const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
		const warned = await warnedBy(() => aimCombatant(combatant), "the Aim refused");
		expect(warned).toContain(loc("spycraft.gadgets.flight.barred", { name: combatant.name, action: loc("spycraft.combat.aim") }));
		expect(combatant.system.aimTarget || "", "no aim taken").toBe("");
		releaseTargets();
	}, SLOW);

	it("a Hologram tells the GC its DC, 5 × the Power Rating less 1 an extra image (p281)", async () => {
		const agent = await makeActor("agent");
		const lamp = await thing(agent, "Desk lamp", { sizeHands: "S/1h" });
		const hologram = await mechanism(agent, "Hologram, static", { housing: lamp.id });
		await runGearPlay(hologram, "switchGadget");
		await waitFor(() => !hologram.system.idle, { message: "switched on" });
		expect(play(hologram).buttons).toContain("projectHologram");
		const power = hologram.system.powerValue;
		const count = game.messages.size;
		fillNext({ value: 3 });
		await runGearPlay(hologram, "projectHologram");
		const line = loc("spycraft.gadgets.hologram.dc", { name: agent.name, dc: 5 * (power - 2), images: 3 });
		const report = await newMessage(count, (message) => says(message, line), "the GC's DC");
		expect(report.whisper.length, "for the GC").toBeGreaterThan(0);
	}, SLOW);

	it("X-ray vision sees through a wall whose Damage save is within its limit, and not one past it (p283)", async () => {
		releaseTargets();
		const [one, two] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked)]);
		await viewScene([{ actor: one, x: 2, y: 2, disposition: FRIENDLY }, { actor: two, x: 6, y: 2, disposition: FRIENDLY }]);
		await tokensDrawn(one, two);
		const [made] = await canvas.scene.createEmbeddedDocuments("Wall", [wall([450, 0, 450, 2000])]);
		await waitFor(() => !perceivesToken(tokenOf(one), tokenOf(two)), { message: "the wall cuts them off" });
		const goggles = await thing(one, "Goggles", { sizeHands: "D/—" });
		const xRay = await mechanism(one, "X-ray vision", { housing: goggles.id });
		await runGearPlay(xRay, "switchGadget");
		await waitFor(() => one.system.featEffects?.xRaySees === 16, { message: "the +16 limit" });
		expect(perceivesToken(tokenOf(one), tokenOf(two)), "sees through drywall (+10)").toBe(true);
		expect(perceivesToken(tokenOf(two), tokenOf(one)), "not the other way").toBe(false);
		expect(play(xRay).lines).toContain(loc("spycraft.gadgets.xRay.line", { limit: 16 }));
		await made.setFlag(SYSTEM_ID, WALL_SAVE_FLAG, 20);
		expect(perceivesToken(tokenOf(one), tokenOf(two)), "steel-thick is past +16").toBe(false);
	}, SLOW);

	it("Weather control makes a Nature's Fury effect its Power Rating pays for, spending none of the GC's dice (p283)", async () => {
		await setSetting("gcActionDice", 2);
		const agent = await makeActor("agent");
		const box = await thing(agent, "Weather station", { sizeHands: "M/—" });
		const weather = await mechanism(agent, "Weather control, constrained", { housing: box.id });
		await runGearPlay(weather, "switchGadget");
		await waitFor(() => !weather.system.idle, { message: "switched on" });
		const count = game.messages.size;
		fillNext({ choice: "rainSnow.blizzard" });
		await runGearPlay(weather, "controlWeather");
		const card = await newMessage(count, (message) => flagOf(message, "gcEvent")?.fury?.key === "blizzard", "the blizzard's card");
		expect(flagOf(card, "gcEvent").cost).toBe(0);
		expect(setting("gcActionDice"), "no dice spent").toBe(2);
	}, SLOW);

	it("a Chemical transfer loads a dose from a poison pick and puts it on the target (p280)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		const npc = await makeActor("npc", linked);
		await viewScene([agent, npc]);
		const [, target] = await tokensDrawn(agent, npc);
		const ring = await thing(agent, "Signet ring", { sizeHands: "F/—" });
		const transfer = await mechanism(agent, "Chemical transfer", { housing: ring.id });
		expect(play(transfer).buttons).not.toContain("transferSample");
		const poison = await own(agent, { name: "Basic poison, knockout", type: "gear", system: { category: "T", caliber: 2 } });
		await runGearPlay(transfer, "loadSample");
		await waitFor(() => transfer.getFlag(SYSTEM_ID, "chemicalSample")?.contagion === "basic.knockoutPoison", { message: "the sample loaded" });
		await waitFor(() => poison.getFlag(SYSTEM_ID, "poisonStock")?.doses === 2, { message: "a dose taken" });
		expect(play(transfer).buttons).toContain("transferSample");
		target.setTarget(true, { releaseOthers: true });
		await runGearPlay(transfer, "transferSample");
		await waitFor(() => hazardsOf(npc).contagions.some((entry) => entry.contagion === "basic.knockoutPoison"), { message: "the poison on the target" });
		await waitFor(() => !transfer.getFlag(SYSTEM_ID, "chemicalSample"), { message: "the sample used" });
		releaseTargets();
	}, SLOW);

	it("Upgraded gives the miniature gear pick in its Housing 3 upgrades, and no other item (p281)", async () => {
		const agent = await makeActor("agent");
		const [pistol] = await agent.createEmbeddedDocuments("Item", [(await fromPack("weapons", "Glock 17, 9mm P")).toObject()]);
		const other = await thing(agent, "Spare kit");
		const case_ = await thing(agent, "Attaché case", { sizeHands: "S/1h" });
		await mechanism(agent, "Gear pick, miniature", { housing: case_.id, choice: pistol.id });
		const base = pistol.system.upgrades ?? 0;
		await mechanism(agent, "Upgraded", { housing: case_.id });
		await waitFor(() => agent.system.loadout.itemUpgrades[pistol.id]?.allowed === base + 3, { message: "3 more upgrades for the pistol" });
		expect(agent.system.loadout.itemUpgrades[other.id], "the other item").toBe(undefined);
	}, SLOW);

	it("a Proteus modification's second Housing gains 15/+2 Complexity, transforms, and shares the gadget's damage (p282)", async () => {
		const agent = await makeActor("agent");
		const pen = await thing(agent, "Fountain pen");
		const lighter = await thing(agent, "Lighter", { complexity: "20/+1" });
		const proteus = await mechanism(agent, "Proteus modification", { housing: pen.id, choice: lighter.id });
		await waitFor(() => lighter.system.complexityParts?.dc === 35 && lighter.system.complexityParts.error === 3, { message: "15/+2 on the lighter" });
		expect(gadgetOf(lighter)?.key, "the lighter is the pen's gadget").toBe(pen.id);
		expect(play(proteus).buttons).toContain("transformHousing");
		await runGearPlay(proteus, "transformHousing");
		await waitFor(() => proteus.getFlag(SYSTEM_ID, "proteusForm") === true, { message: "in the lighter's form" });
		expect(play(proteus).lines).toContain(loc("spycraft.gadgets.proteus.asSecond", { first: pen.name, second: lighter.name }));
		stage("a failed save on the lighter is the gadget's");
		await lighter.update({ "system.failedSaves": 1 });
		await waitFor(() => proteus.system.lost, { message: "the Mechanism lost" });
		expect(lighter.system.failedSaves, "not the lighter's own").toBe(0);
	}, SLOW);

	it("Voice control works a Housing that isn't carried (p283)", async () => {
		const agent = await makeActor("agent");
		const radio = await thing(agent, "Radio", { sizeHands: "S/1h" });
		const silence = await mechanism(agent, "Silence", { housing: radio.id });
		await radio.update({ "system.carried": false });
		expect(housingReach(silence), "out of reach").toBe("away");
		await mechanism(agent, "Voice control", { housing: radio.id });
		expect(housingReach(silence)).toBe("voice");
		expect(play(silence).lines).toContain(loc("spycraft.gadgets.byVoice"));
	}, SLOW);
});
