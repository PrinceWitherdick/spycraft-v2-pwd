/**
 * M53 (gear): Manipulate Opponent's Gear and unbuckled armor (p359), an encrypted radio's Decipher check (p279), and
 * moving a security device's area, the GC's from its card and an agent's own from the gear sheet (Table 7.9, p285).
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { pickUpSignal } from "../../module/actions/electronics.js";
import { CONE_FLAG } from "../../module/actions/area-rings.js";
import { startGrapple } from "../../module/actions/grapple.js";
import { manipulableGear, manipulateGear } from "../../module/actions/grapple-gear.js";
import { deviceState, moveDevice, placeDevice } from "../../module/actions/security.js";
import { cardState } from "../../module/chat/check-card.js";
import { gearPlayContext, runGearPlay } from "../../module/sheets/gear-play.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { regionShape } from "../../module/foundry-compat.js";
import { answerDialog, createInOrder, describe, expect, giveItems, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import {
	SLOW, agentWithGear, clickCard, everyDie, fillNext, flagOf, giveFeats, loc, newMessage, releaseTargets, setSetting, tokensDrawn, viewScene, withDice
} from "./helpers.js";

/** A device card's state now. */
const stateOf = (message) => deviceState(game.messages.get(message.id));

/** The dialog answers a device placed without asking takes. */
const VALUES = Object.freeze({ hidden: "", label: "", damage: "", increment: 1, contagion: "", rotation: 0, links: [] });

/** Have the next point picked on the map be this one, as if clicked; returns a function that undoes it. */
function pickNext(point) {
	const layer = canvas.regions;
	layer.placeRegion = async () => ({ shapes: [{ ...point }] });
	return () => delete layer.placeRegion;
}

/** Wear a piece of armor from the pack. */
async function wear(actor, name) {
	const [armor] = await giveItems(actor, "armor", name);
	await armor.update({ "system.worn": true });
	return armor;
}

/** Answer which of the loser's gear is picked, when there's more than one. */
function pickGear(loser, item) {
	if (manipulableGear(loser).length > 1) fillNext({ choice: item.id });
}

describe("m53-gear", () => {
	it("Manipulate Opponent's Gear unbuckles worn armor, halving its DR until a half action outside a grapple buckles it (p359)", async () => {
		const winner = await makeActor("agent");
		const loser = await makeActor("agent");
		const jacket = await wear(loser, "Flak jacket");
		const [pistol] = await giveItems(loser, "weapons", "Glock 17, 9mm P");
		const full = { ...loser.system.combat.dr };
		const half = { melee: Math.floor(full.melee / 2), ranged: Math.floor(full.ranged / 2) };
		expect(full.ranged > 1, "the jacket gives DR").toBe(true);
		const ids = () => manipulableGear(loser).map((entry) => entry.item.id);
		expect(ids()).toContain(jacket.id);
		expect(ids(), "a weapon is for Disarm").not.toContain(pistol.id);
		stage("covered by an overcoat");
		await jacket.update({ "system.under": "overcoat" });
		expect(ids(), "armor under an overcoat is covered").not.toContain(jacket.id);
		await jacket.update({ "system.under": "" });
		stage("unbuckled");
		pickGear(loser, jacket);
		fillNext({ choice: "unbuckle" });
		const lines = await manipulateGear({ winner, loser, winnerName: winner.name, loserName: loser.name });
		expect(lines).toEqual([loc("spycraft.grapple.gear.done.unbuckle", { name: winner.name, target: loser.name, item: jacket.name })]);
		await waitFor(() => loser.system.combat.dr.ranged === half.ranged && loser.system.combat.dr.melee === half.melee, { message: "half the DR" });
		expect(jacket.system.dr).toEqual(half);
		expect(gearPlayContext(jacket).lines).toContain(loc("spycraft.grapple.gear.unbuckledLine"));
		expect(manipulableGear(loser).find((entry) => entry.item.id === jacket.id).actions, "already unbuckled").toEqual(["other"]);
		stage("not while grappling");
		await loser.setFlag(SYSTEM_ID, "grapple", { holding: [], heldBy: [winner.uuid], muting: null });
		await runGearPlay(jacket, "buckle");
		expect(jacket.system.unbuckled, "still unbuckled in the grapple").toBe(true);
		await loser.unsetFlag(SYSTEM_ID, "grapple");
		stage("buckled");
		await runGearPlay(jacket, "buckle");
		await waitFor(() => !jacket.system.unbuckled, { message: "buckled" });
		expect(loser.system.combat.dr).toEqual(full);
	});

	it("Manipulate Opponent's Gear switches a timed item on for free, and leaves anything else to the GC (p359)", async () => {
		const winner = await makeActor("agent");
		const loser = await makeActor("agent");
		const [torch] = await loser.createEmbeddedDocuments("Item", [{ name: "Smoke torch", type: "gear", system: { battery: "4 hrs.", carried: true } }]);
		const [rope] = await loser.createEmbeddedDocuments("Item", [{ name: "Smoke rope", type: "gear", system: { carried: true } }]);
		expect(manipulableGear(loser).find((entry) => entry.item.id === torch.id).actions).toEqual(["switchOn", "other"]);
		pickGear(loser, torch);
		fillNext({ choice: "switchOn" });
		const lines = await manipulateGear({ winner, loser, winnerName: winner.name, loserName: loser.name });
		expect(lines).toEqual([loc("spycraft.grapple.gear.done.switchOn", { name: winner.name, target: loser.name, item: torch.name })]);
		expect(torch.system.power.on, "switched on").toBe(true);
		stage("something else");
		pickGear(loser, rope);
		fillNext({ choice: "other" });
		const other = await manipulateGear({ winner, loser, winnerName: winner.name, loserName: loser.name });
		expect(other).toEqual([loc("spycraft.grapple.gear.done.other", { name: winner.name, target: loser.name, item: rope.name })]);
	});

	it("a won grapple check's Manipulate Opponent's Gear acts on the loser's armor (p359)", async () => {
		const [grappler, target] = [await agentWithGear([]), await agentWithGear([])];
		const jacket = await wear(target, "Flak jacket");
		await viewScene([{ actor: grappler, x: 5, y: 5 }, { actor: target, x: 6, y: 5 }]);
		const [from, to] = await tokensDrawn(grappler, target);
		const grapple = async () => {
			const count = game.messages.size;
			await startGrapple(from.actor, { target: { token: to, actor: to.actor }, weapon: null, distance: 5 });
			return newMessage(count, (message) => flagOf(message, "contest")?.kind === "grapple", "the grapple card");
		};
		const roll = async (contest, side, face) => {
			const count = game.messages.size;
			await withDice(everyDie(face), async () => {
				await clickCard(contest, `[data-contest-action=roll][data-side=${side}]`);
				await newMessage(count, (message) => cardState(message)?.contest?.message === contest.id && cardState(message).contest.side === side, `side ${side}'s check`);
			});
		};
		const resolve = async (contest) => {
			await clickCard(contest, "[data-contest-action=resolve]");
			await waitFor(() => flagOf(game.messages.get(contest.id), "contest").over, { message: "the grapple to resolve" });
		};
		stage("the hold");
		const start = await grapple();
		await roll(start, "a", 15);
		await roll(start, "b", 5);
		await resolve(start);
		await waitFor(() => target.statuses.has("held"), { message: "the hold" });
		stage("the benefit");
		const check = await grapple();
		await roll(check, "a", 15);
		await roll(check, "b", 5);
		fillNext({ choice: "manipulateGear" });
		pickGear(target, jacket);
		fillNext({ choice: "unbuckle" });
		await resolve(check);
		await waitFor(() => jacket.system.unbuckled, { message: "the jacket unbuckled" });
	}, SLOW);

	it("picking up an encrypted radio's signal asks a Decipher check at 5 × its Power Rating (p279)", async () => {
		releaseTargets();
		const listener = await makeActor("agent");
		const sender = await makeActor("agent");
		const [radio] = await giveItems(listener, "gear", "Radio, tactical or headset");
		const [encrypted] = await giveItems(sender, "gear", "Radio, tactical or headset (encrypted)");
		await viewScene([listener, sender]);
		const [, target] = await tokensDrawn(listener, sender);
		target.setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		await pickUpSignal(radio);
		const card = await newMessage(count, (message) => cardState(message)?.skill === "analysis", "the Decipher check");
		expect(cardState(card).check).toBe("decipher");
		expect(cardState(card).dc, "5 × Power Rating 5").toBe(5 * encrypted.system.powerValue);
		expect(messagesSince(count).some((message) => message.content.includes(encrypted.name)), "the signal card names the radio").toBe(true);
		releaseTargets();
	}, SLOW);

	it("a Decipher check offers to translate the target's encrypted signal, which Cryptographer counts 2 lower (p210, p279)", async () => {
		releaseTargets();
		const decipherer = await makeActor("agent");
		const sender = await makeActor("agent");
		await giveFeats(decipherer, "Cryptographer");
		const [encrypted] = await giveItems(sender, "gear", "Radio, tactical or headset (encrypted)");
		await viewScene([decipherer, sender]);
		const [, target] = await tokensDrawn(decipherer, sender);
		target.setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		// The roll dialog, then the offer, then the radio.
		answerDialog(() => undefined);
		fillNext({ choice: "signal" });
		answerDialog(() => undefined);
		await rollSkillCheck(decipherer, "analysis", { check: "decipher" });
		const card = await newMessage(count, (message) => cardState(message)?.skill === "analysis", "the Decipher check");
		expect(cardState(card).dc, "5 × (Power Rating − 2)").toBe(5 * (encrypted.system.powerValue - 2));
		releaseTargets();
	}, SLOW);

	it("the GC moves a lock to another door, and a sensor's area with its card's Move button", async () => {
		const agent = await makeActor("agent");
		const scene = await viewScene([{ actor: agent, x: 25, y: 18 }]);
		const { DOOR } = CONST.WALL_DOOR_TYPES;
		const { CLOSED, LOCKED } = CONST.WALL_DOOR_STATES;
		const [first, second] = await createInOrder(scene, "Wall", [
			{ c: [500, 450, 500, 550], door: DOOR, ds: CLOSED },
			{ c: [1500, 450, 1500, 550], door: DOOR, ds: CLOSED }
		], (wall) => wall.c[0]);
		const lock = await placeDevice({ key: "deadBolt", pr: 2 }, { values: VALUES, point: { x: 520, y: 500 } });
		await waitFor(() => first.ds === LOCKED, { message: "the first door locked" });
		stage("moved to the second door");
		await moveDevice(lock, { point: { x: 1480, y: 500 } });
		expect(first.ds, "the first door unlocked").toBe(CLOSED);
		expect(second.ds, "the second door locked").toBe(LOCKED);
		expect(stateOf(lock).door).toBe(second.uuid);
		expect(stateOf(lock).point).toEqual({ x: 1480, y: 500 });
		stage("the sensor's Move button");
		const sensor = await placeDevice({ key: "motionSensor", pr: 2 }, { values: VALUES, point: { x: 1000, y: 1000 } });
		const undo = pickNext({ x: 2000, y: 1200 });
		try {
			fillNext({ value: 90 });
			await clickCard(sensor, "[data-security-action=move]");
			await waitFor(() => stateOf(sensor).point?.x === 2000, { message: "the sensor moved" });
		} finally {
			undo();
		}
		expect(stateOf(sensor).rotation, "turned south").toBe(90);
		const region = fromUuidSync(stateOf(sensor).region);
		// Since M211 a cone is drawn as the squares it reaches: a polygon with its origin, and the cone it was drawn from in
		// the Region's flags (F-002).
		expect(regionShape(region).origin, "the area moved").toEqual({ x: 2000, y: 1200 });
		expect(region.flags[SYSTEM_ID][CONE_FLAG].direction, "the area turned south").toBe(90);
	}, SLOW);

	it("an agent moves their own security device from the gear sheet (p285)", async () => {
		const agent = await makeActor("agent");
		await setSetting("threatLevel", 16);
		await viewScene([{ actor: agent, x: 5, y: 5 }]);
		const [device] = await agent.createEmbeddedDocuments("Item", [{ name: "Security device", type: "gear", system: { category: "S", caliber: 3, powerRating: "4" } }]);
		const count = game.messages.size;
		fillNext({ choice: "chemicalSniffer" });
		await runGearPlay(device, "setUpDevice");
		const card = await newMessage(count, (message) => deviceState(message)?.key === "chemicalSniffer", "the device card");
		await waitFor(() => device.getFlag(SYSTEM_ID, "placedDeviceKey") === "chemicalSniffer", { message: "the device remembered" });
		expect(gearPlayContext(device).buttons.map((button) => button.play)).toContain("moveDevice");
		const undo = pickNext({ x: 1700, y: 900 });
		try {
			await runGearPlay(device, "moveDevice");
		} finally {
			undo();
		}
		await waitFor(() => stateOf(card).point?.x === 1700, { message: "the device moved" });
		expect(fromUuidSync(stateOf(card).region).shapes[0].x).toBe(1700);
	}, SLOW);
});
