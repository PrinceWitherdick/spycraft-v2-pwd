/**
 * Areas, items and vehicles (M21): contagions passing between characters, items that fail Damage saves, acid on
 * armor, who's aboard a vehicle, and self-guided weapons' lock-on.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { advanceHazards, exposeTo, hazardsOf, spreadByTouch } from "../../module/actions/hazards.js";
import { cardState } from "../../module/chat/check-card.js";
import { postDamageCard } from "../../module/chat/damage-card.js";
import { canApplyVehicleDamage } from "../../module/rules/vehicle-damage.js";
import { describe, expect, giveItems, it, makeActor, messagesSince, renderSheet, waitFor } from "./harness.js";
import { clickCard, everyDie, fillNext, newMessage, pause, setDc, tokenOf, viewScene, withDice } from "./helpers.js";

const has = (actor, id) => hazardsOf(actor).contagions.some((entry) => entry.contagion === id);

describe("contagions passing between characters (p337)", () => {
	it("a contagious disease caught by contact passes by touch, each way", async () => {
		const carrier = await makeActor("agent");
		const other = await makeActor("agent");
		await exposeTo(carrier, "disease.cold", "test", "contact");
		await spreadByTouch(carrier, other);
		await waitFor(() => has(other, "disease.cold"), { message: "the cold passed on" });
		expect(hazardsOf(other).contagions[0].delivery).toBe("contact");
	});

	it("an airborne one reaches whoever stays within 100 ft. for 10 rounds", async () => {
		const carrier = await makeActor("agent");
		const other = await makeActor("agent");
		await viewScene([{ actor: carrier, x: 2, y: 2 }, { actor: other, x: 4, y: 2 }]);
		await exposeTo(carrier, "disease.influenza", "test", "inhalation");
		for (let round = 1; round < 10; round++) await advanceHazards(canvas.scene);
		expect(has(other, "disease.influenza"), "not yet, after 9 rounds").toBe(false);
		await advanceHazards(canvas.scene);
		await waitFor(() => has(other, "disease.influenza"), { message: "the flu caught" });
	});
});

describe("items that fail Damage saves (p226, p335)", () => {
	it("an item's failed saves break it and then destroy it", async () => {
		const agent = await makeActor("agent");
		const [pistol] = await giveItems(agent, "weapons", "Beretta 92, 9mm P");
		expect(pistol.system.condition).toBe("intact");
		await pistol.update({ "system.failedSaves": 1 });
		expect(pistol.system.condition).toBe("broken");
		await pistol.update({ "system.failedSaves": 2 });
		expect(pistol.system.condition).toBe("destroyed");
	});

	it("acid on an armored agent hits the armor or the clothes", async () => {
		const agent = await makeActor("agent");
		const [vest] = await giveItems(agent, "armor", "Tactical vest");
		await vest.update({ "system.worn": true });
		const count = game.messages.size;
		const card = await postDamageCard(null, {
			target: agent.uuid, targetName: agent.name, weapon: "Acid", formula: "10", hits: [{ total: 10, boosted: true }], types: ["acid"], ap: 1
		});
		await clickCard(card, "[data-damage-action=apply]");
		const note = await newMessage(count, (message) => /acid hits/i.test(message.content), "the acid's note");
		expect(note.content).toMatch(/clothes|vest/i);
	});
});

describe("who's aboard a vehicle (p291)", () => {
	it("the sheet lists those aboard, and an occupant result needs someone", async () => {
		const driver = await makeActor("agent");
		const rider = await makeActor("agent");
		const vehicle = await makeActor("vehicle", { system: { driver: driver.uuid, occupants: [rider.uuid], cargoAboard: "" } });
		const sheet = await renderSheet(vehicle);
		expect(sheet.element.textContent).toContain(rider.name);
		await sheet.close({ animate: false });
		expect(canApplyVehicleDamage("occupant", { occupants: 2 })).toBe(true);
		expect(canApplyVehicleDamage("cargo", { cargo: "200 lb.", cargoAboard: vehicle.system.cargoAboard })).toBe(false);
	});
});

describe("self-guided weapons (p302)", () => {
	it("a lock-on check fires nothing and rolls no damage; the shot after it takes no −20", async () => {
		const agent = await makeActor("agent", { prototypeToken: { actorLink: true }, system: { proficiencies: ["guided"] } });
		const [launcher] = await giveItems(agent, "weapons", "Raytheon Javelin");
		const vehicle = await makeActor("vehicle", { system: { sizeCategory: "H" } });
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: vehicle, x: 12, y: 2 }]);
		await waitFor(() => tokenOf(agent)?.targetArrows && tokenOf(vehicle)?.targetArrows, { message: "the tokens drawn" });
		await pause(250);
		tokenOf(vehicle).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		fillNext({ action: "standardAttack", lockOn: true });
		await withDice(everyDie(20), () => rollAttack(agent, { weapon: launcher.id }));
		const lock = await newMessage(count, (message) => cardState(message)?.attack?.lockOn, "the lock-on card");
		expect(cardState(lock).attack.shots).toBe(0);
		// The launcher's inaccuracy aside, the lock holds: the GC sets an easy signature Defense.
		await setDc(lock, 1);
		const later = game.messages.size;
		fillNext({ action: "standardAttack", lockOn: false });
		await withDice(everyDie(10), () => rollAttack(agent, { weapon: launcher.id }));
		const shot = await newMessage(later, (message) => cardState(message)?.attack && !cardState(message).attack.lockOn, "the shot");
		expect(cardState(shot).attack.lockFrom).toBe(lock.id);
		expect(cardState(shot).modifiers.some((modifier) => modifier.value === -20)).toBe(false);
		expect(messagesSince(count).length).toBeGreaterThan(1);
	});
});
