/**
 * M146's vehicles (p294–299): capital scale losing an opposed Maneuver check outright, ejection seats hurting whoever
 * uses them, the police package's seat shield, race and snow tires by where the vehicle stands, and firing ports.
 */
import { getConflict, readRoll } from "../../module/actions/conflict.js";
import { targetSituation } from "../../module/actions/attack.js";
import { hazardsOf, turningOf } from "../../module/actions/vehicle-qualities.js";
import { crashVehicle, expireSmashDefense, firesThroughPort } from "../../module/actions/vehicles.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { cardState } from "../../module/chat/check-card.js";
import { postDamageCard } from "../../module/chat/damage-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, renderSheet, stage, waitFor } from "./harness.js";
import {
	SLOW, agentWithGear, attackFromSheet, click, clickCard, fight, flagOf, linked, loc, newMessage, releaseTargets, rendered, tokensDrawn, viewScene, withDice
} from "./helpers.js";

/** A plain Medium car: Acceleration 3, Turning 3, 50/100 MPH, Defense 10, save +5, 5 hours of gas. */
const CAR = { vehicleType: "standardGround", size: "M", mph: "50/100", accelerationTurning: "3/3", defenseSave: "10/+5", rangeFuel: "5/G" };

const TRACKER_ID = `${SYSTEM_ID}-conflicts`;

/** Wait until the conflict matches. */
const until = (id, predicate, message) => waitFor(() => {
	const conflict = getConflict(id);
	return conflict && predicate(conflict) ? conflict : null;
}, { message });

/** A chase between two flat GC sides, each a vehicle, played to its first round's result from the tracker. */
async function chaseRound(predator, prey) {
	const answer = await game.system.api.startConflict({
		type: "chase", name: "Smoke capital chase",
		sides: { a: { actors: [predator.uuid], bonus: 100, label: predator.name }, b: { actors: [prey.uuid], bonus: 0, label: prey.name } }
	});
	expect(answer?.id, "the chase started").toBeTruthy();
	const id = answer.id;
	await ConflictTracker.show(id);
	const app = await waitFor(() => {
		const open = foundry.applications.instances.get(TRACKER_ID);
		return open?.rendered && open.element?.isConnected && open.selected === id ? open : null;
	}, { message: "the Dramatic Conflicts window" });
	for (const [key, strategy] of [["a", "buyTime"], ["b", "buyTime"]]) {
		await click(app, `[data-action=pick][data-side=${key}][data-strategy=${strategy}]`);
		await until(id, (conflict) => conflict.picked[key], `side ${key} to pick`);
	}
	await click(app, "[data-action=reveal]");
	await until(id, (conflict) => conflict.step === "roll", "the reveal");
	for (const key of ["a", "b"]) {
		await click(app, `[data-action=roll][data-side=${key}]`);
		await waitFor(() => readRoll(getConflict(id), key), { message: `side ${key}'s roll` });
	}
	const count = game.messages.size;
	await click(app, "[data-action=resolve]");
	const resolved = await until(id, (conflict) => conflict.step !== "roll", "the round to resolve");
	return { resolved, count };
}

describe("capital scale (p294)", () => {
	it("a capital-scale vehicle loses the opposed Maneuver check outright, unless the other is capital scale too", async () => {
		const carrier = await makeActor("vehicle", { name: "Smoke carrier", system: { vehicleType: "ship", size: "V", qualities: "CAP" } });
		const launch = await makeActor("vehicle", { name: "Smoke launch", system: { vehicleType: "standardWater", size: "M" } });
		const { resolved } = await chaseRound(carrier, launch);
		expect(resolved.outcome.winner, "the launch wins against a +100").toBe("b");
		expect(resolved.outcome.margin, "at the lowest grade").toBe(0);
		expect(resolved.outcome.advantages).toBe(1);
		// The side is named with its role, as the conflict's cards name it.
		const tail = loc("spycraft.conflict.capitalScaleLoses", { name: "@" }).split("@").pop();
		// The round's one card takes the line (M160), so any message since the test began.
		await newMessage(0, (message) => message.content.includes(tail) && message.content.includes(carrier.name), "the round's line");

		stage("two capital-scale vehicles");
		const other = await makeActor("vehicle", { name: "Smoke freighter", system: { vehicleType: "ship", size: "V", qualities: "CAP" } });
		const again = await chaseRound(carrier, other);
		expect(again.resolved.outcome.winner, "they roll as usual").toBe("a");
		expect(again.resolved.outcome.margin).toBeGreaterThan(50);
	}, SLOW);
});

describe("ejection seats (p294)", () => {
	it("an ejection seat's save takes its +6 and posts its damage: 2d6 subdual, 3d6 lethal above 750 MPH", async () => {
		const pilot = await makeActor("agent", { name: "Smoke pilot" });
		const jet = await makeActor("vehicle", { name: "Smoke jet", system: { vehicleType: "performanceAir", size: "M", mph: "600/1200", qualities: "EJS", driver: pilot.uuid } });
		let count = game.messages.size;
		await withDice(Array.from({ length: 12 }, () => [6, 6]), () => crashVehicle(jet, { mph: 900 }));
		const crash = await newMessage(count, (message) => flagOf(message, "crash"), "the crash card");
		expect(flagOf(crash, "crash").eject, "the card knows its seats").toBe(true);
		expect(crash.content).toContain(loc("spycraft.crash.ejectLine", { formula: "3d6", type: loc("spycraft.damageTypes.lethal") }));
		count = game.messages.size;
		await clickCard(crash, `[data-crash-action=eject][data-uuid="${pilot.uuid}"]`);
		const save = await newMessage(count, (message) => cardState(message)?.crash?.message === crash.id, "the ejecting save");
		expect(cardState(save).modifiers.some((entry) => entry.value === 6), "the seat's +6").toBe(true);
		const hurt = await newMessage(count, (message) => flagOf(message, "damage")?.target === pilot.uuid, "the ejection's damage card");
		expect(flagOf(hurt, "damage").formula).toBe("3d6");
		expect(flagOf(hurt, "damage").types).toEqual(["lethal"]);
		expect(flagOf(hurt, "damage").weapon).toBe(loc("spycraft.crash.ejected", { name: jet.name }));

		stage("slower, and the plain save");
		const flyer = await makeActor("agent", { name: "Smoke flyer" });
		const trainer = await makeActor("vehicle", { name: "Smoke trainer", system: { vehicleType: "performanceAir", size: "M", qualities: "EJS", driver: flyer.uuid } });
		count = game.messages.size;
		await withDice(Array.from({ length: 12 }, () => [6, 6]), () => crashVehicle(trainer, { mph: 300 }));
		const slow = await newMessage(count, (message) => flagOf(message, "crash"), "the second crash card");
		count = game.messages.size;
		await clickCard(slow, `[data-crash-action=save][data-uuid="${flyer.uuid}"]`);
		const plain = await newMessage(count, (message) => cardState(message)?.crash?.message === slow.id, "the plain save");
		expect(cardState(plain).modifiers.some((entry) => entry.value === 6), "no seat without ejecting").toBe(false);
		const ejected = await makeActor("agent", { name: "Smoke ejector" });
		await trainer.update({ "system.occupants": [ejected.uuid] });
		count = game.messages.size;
		await withDice(Array.from({ length: 12 }, () => [6, 6]), () => crashVehicle(trainer, { mph: 300 }));
		const third = await newMessage(count, (message) => flagOf(message, "crash"), "the third crash card");
		count = game.messages.size;
		await clickCard(third, `[data-crash-action=eject][data-uuid="${ejected.uuid}"]`);
		const soft = await newMessage(count, (message) => flagOf(message, "damage")?.target === ejected.uuid, "the slower ejection's damage card");
		expect(flagOf(soft, "damage").formula).toBe("2d6");
		expect(flagOf(soft, "damage").types).toEqual(["subdual"]);
	}, SLOW);
});

describe("the police package's seat shield (p298)", () => {
	it("a hit between the front and rear seats may come through the partition, at DR 9/—", async () => {
		const officer = await makeActor("agent", { name: "Smoke officer" });
		const prisoner = await makeActor("agent", { name: "Smoke prisoner" });
		const cruiser = await makeActor("vehicle", { name: "Smoke cruiser", system: { ...CAR, driver: officer.uuid, occupants: [prisoner.uuid] } });
		await giveItems(cruiser, "upgrades", ["Emergency service package (police), kit"]);
		await waitFor(() => cruiser.system.partitionDr === 9, { message: "the shield on the cruiser" });
		const health = () => (officer.system.vitality?.value ?? 0) + (officer.system.wounds?.value ?? 0);
		const before = health();
		const card = await postDamageCard(prisoner, {
			attacker: prisoner.uuid, attackerName: prisoner.name, target: officer.uuid, targetName: officer.name, weapon: "Smoke shiv",
			formula: "12", hits: [{ total: 12, boosted: true }], types: ["lethal"]
		});
		await clickCard(card, "[data-damage-extra=partition]");
		await waitFor(() => health() === before - 3, { message: "12 less the shield's 9" });

		stage("not between two vehicles");
		const outside = await makeActor("agent", { name: "Smoke bystander" });
		const other = await postDamageCard(outside, {
			attacker: outside.uuid, attackerName: outside.name, target: officer.uuid, targetName: officer.name, weapon: "Smoke shiv",
			formula: "4", hits: [{ total: 4, boosted: true }], types: ["lethal"]
		});
		const shown = await rendered(other, (element) => element.querySelector("[data-damage-action=apply]"));
		expect(shown.querySelector("[data-damage-extra=partition]"), "no partition from outside").toBeNull();
	}, SLOW);
});

describe("race tires and snow tires (p298–299)", () => {
	it("race tires give +1 Turning on a paved road and −1 off it; snow tires read off-road in snow", async () => {
		const racer = await makeActor("vehicle", { name: "Smoke racer", ...linked, system: { ...CAR } });
		const plow = await makeActor("vehicle", { name: "Smoke plow", ...linked, system: { ...CAR } });
		await giveItems(racer, "upgrades", ["Race tires"]);
		await giveItems(plow, "upgrades", ["Snow tires"]);
		await viewScene([{ actor: racer, x: 2, y: 2 }, { actor: plow, x: 6, y: 2 }]);
		await tokensDrawn(racer, plow);
		expect(turningOf(racer), "paved: 3 + 1").toBe(4);
		expect(turningOf(plow), "snow tires' −1").toBe(2);
		const sheet = await renderSheet(racer);
		expect(sheet.element.querySelector("[data-tires]")?.textContent).toBe(loc("spycraft.vehicleHazards.raceTires", { turning: 4 }));
		await sheet.close();

		stage("a chase reads it as it begins");
		const answer = await game.system.api.startConflict({
			type: "chase", name: "Smoke tire chase",
			sides: { a: { actors: [racer.uuid], bonus: 0, label: "Racer" }, b: { actors: [], bonus: 0, label: "Police" } }
		});
		expect(getConflict(answer.id).sides.a.stats.turning).toBe(4);

		stage("deep snow in the arctic");
		await canvas.scene.update({ [`flags.${SYSTEM_ID}.terrain`]: "arctic", [`flags.${SYSTEM_ID}.vehicleGround`]: "shifting" });
		await waitFor(() => turningOf(racer) === 2, { message: "race tires off the pavement: 3 − 1" });
		expect(hazardsOf(plow).impassable, "the off-road column in snow").toBe(false);
		expect(hazardsOf(plow).snowTires).toBe(true);
		expect(hazardsOf(racer).impassable, "no snow tires, no way through").toBe(true);
		const plowSheet = await renderSheet(plow);
		expect(plowSheet.element.querySelector("[data-tires]")?.textContent).toBe(loc("spycraft.vehicleHazards.snowTires"));
		await plowSheet.close();

		stage("sand isn't snow");
		await canvas.scene.update({ [`flags.${SYSTEM_ID}.terrain`]: "desert" });
		await waitFor(() => hazardsOf(plow).impassable, { message: "shifting sand stops the snow tires" });
	}, SLOW);
});

describe("firing ports (p297)", () => {
	it("a passenger shooting out through firing ports keeps ¾ cover until their next count; the driver doesn't", async () => {
		const passenger = await agentWithGear();
		const driver = await makeActor("agent", { name: "Smoke IFV driver", ...linked });
		const enemy = await makeActor("agent", { name: "Smoke infantry", ...linked });
		await makeActor("vehicle", {
			name: "Smoke IFV", system: { vehicleType: "heavyGround", size: "L", qualities: "TRK", firingPorts: true, driver: driver.uuid, occupants: [passenger.uuid] }
		});
		const pistol = passenger.items.find((item) => item.type === "weapon" && item.name.startsWith("Glock"));
		expect(firesThroughPort(passenger, pistol), "the passenger's own pistol").toBe(true);
		expect(firesThroughPort(driver, pistol), "not the driver").toBe(false);
		await viewScene([{ actor: passenger, x: 2, y: 2 }, { actor: enemy, x: 6, y: 2 }, { actor: driver, x: 2, y: 3 }]);
		const [passengerToken, enemyToken, driverToken] = await tokensDrawn(passenger, enemy, driver);
		const combat = await fight([passengerToken, enemyToken, driverToken], [20, 10, 5]);
		await combat.startCombat();
		const cover = () => targetSituation(enemy, { token: passengerToken, actor: passenger }, enemyToken).coverStep;
		expect(cover(), "inside, the GC rules it").toBe(0);
		enemyToken.setTarget(true, { releaseOthers: true });
		await attackFromSheet(passenger, pistol);
		releaseTargets();
		await waitFor(() => passenger.statuses.has("portGunner"), { message: "the passenger at the port" });
		expect(cover(), "¾ cover").toBe(3);
		await expireSmashDefense(passenger, combat.round + 1);
		await waitFor(() => !passenger.statuses.has("portGunner"), { message: "gone at their next count" });
		expect(cover()).toBe(0);
	}, SLOW);
});
