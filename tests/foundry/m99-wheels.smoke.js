/**
 * M99: spare keys and long jumps. A vehicle's jump off Table 2.28's jump rows, and Get Radical!'s longer one (p127,
 * p194); It's All Relative halving a missing focus's ranks and error range (p83); Spare Keys' identical replacement,
 * fetched hours later and familiar in the lost one's place (p54).
 */
import { comingTo } from "../../module/actions/companions.js";
import { familiarTo } from "../../module/actions/drivers.js";
import { actorRules, epochs, useFeatAction } from "../../module/actions/feat-rules.js";
import { cardState } from "../../module/chat/check-card.js";
import { abilityKey } from "../../module/rules/classes.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { vehicleJumpFeet } from "../../module/rules/wheels.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, stage, waitFor } from "./harness.js";
import { SLOW, advanceClock, fillNext, giveFeats, linked, loc, rollGcCheck, withDice } from "./helpers.js";

/** A mid-size car with a driver, at 60 MPH unless told otherwise. */
const sedan = (driver, extra = {}) => makeActor("vehicle", {
	name: "Smoke sedan",
	system: {
		vehicleType: "standardGround", size: "M", mph: "50/100", accelerationTurning: "3/3", defenseSave: "10/+5", rangeFuel: "5/G",
		driver: driver?.uuid ?? "", moving: true, speed: 60, ...extra
	}
});

/** An agent with levels in one compendium class, and options picked for its abilities. */
async function classAgent(name, levels, picks = [], update = {}) {
	const agent = await makeActor("agent", linked);
	const [cls] = await giveItems(agent, "classes", name);
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })), ...update });
	return agent;
}

/** A Maneuver check's table picks: open room and a jump after a straight round. */
const JUMP = JSON.stringify({ name: "maneuver", picks: [{ group: "room", row: "open" }, { group: "stunt", row: "jumpStraight" }] });

/** The line a jump's card shows, from the card's own result and DC. */
function jumpLine(card, { bonus = 0 } = {}) {
	const state = cardState(card);
	const outcome = cardOutcome(state);
	expect(outcome.success, `a success: ${outcome.result} against ${state.dc}`).toBe(true);
	const feet = vehicleJumpFeet({ speed: 60, straight: true, margin: outcome.result - state.dc, bonus });
	return loc(bonus ? "spycraft.wheels.jump.clearsFarther" : "spycraft.wheels.jump.clears", { vehicle: "Smoke sedan", feet, mph: 60, bonus });
}

describe("m99-wheels", () => {
	it("a jump's card says how far the vehicle clears, and Get Radical! eases the stunt and clears half again (p127, p194)", async () => {
		// 4 ranks lift the result cap to 30, past the DC (Table 2.4).
		const agent = await classAgent("Wheelman", 1, [], { "system.skills.drive.bought": [4] });
		await waitFor(() => agent.system.skills.drive.ranks === 4, { message: `Drive ranks ${agent.system.skills.drive.ranks}` });
		await sedan(agent);
		const plain = await rollGcCheck(agent, "drive", "maneuverVehicle", { values: { dcTable: JUMP, unnamed: 20 }, natural: 18 });
		expect(cardState(plain).dc, "open 15 + a moderate stunt's 10").toBe(25);
		expect(plain.content).toContain(jumpLine(plain));
		stage("Get Radical!");
		await giveFeats(agent, ["Get Radical!"]);
		await waitFor(() => agent.system.featEffects?.vehicleJumpBonus === 50, { message: "Get Radical!'s 50%" });
		const radical = await rollGcCheck(agent, "drive", "maneuverVehicle", { values: { dcTable: JUMP, unnamed: 20 }, natural: 18 });
		expect(cardState(radical).dc, "a stunt 5 easier").toBe(20);
		expect(radical.content).toContain(jumpLine(radical, { bonus: 50 }));
		stage("no jump row");
		const stunt = JSON.stringify({ name: "maneuver", picks: [{ group: "room", row: "open" }, { group: "stunt", row: "moderate" }] });
		const other = await rollGcCheck(agent, "drive", "maneuverVehicle", { values: { dcTable: stunt, unnamed: 20 }, natural: 18 });
		expect(other.content.includes("clears"), "a wheelie clears nothing").toBe(false);
	}, SLOW);

	it("It's All Relative halves the ranks and error range a missing Drive focus costs, once the driver has the feel (p83)", async () => {
		const agent = await classAgent("Wheelman", 1, [], { "system.skills.drive.bought": [4] });
		await waitFor(() => agent.system.skills.drive.ranks === 4, { message: `Drive ranks ${agent.system.skills.drive.ranks}` });
		await agent.createEmbeddedDocuments("Item", [{
			name: "Smoke Feel Knack", type: "feat",
			system: { tree: "chase", rules: [{ id: "feel", kind: "action", key: "smokeFeel", text: "Learn the controls", time: "full", familiarize: true }] }
		}]);
		const feel = await waitFor(() => actorRules(agent).find((rule) => rule.key === "smokeFeel"), { message: "the action" });
		const car = await sedan(agent);
		const roll = async () => cardState(await rollGcCheck(agent, "drive", "maneuverVehicle", { values: { focus: "" }, natural: 10 }));
		const before = await roll();
		expect(before.untrained, "no focus for cars").toBe(true);
		for (let index = 0; index < 3; index++) expect(await useFeatAction(agent, feel.ref)).toBe(true);
		await waitFor(() => actorRules(agent).some((rule) => rule.ref === `vehicle:${car.id}/vehicle-focusEase`), { message: "the eased focus" });
		const after = await roll();
		expect(before.error - after.error, "the untrained error range halved").toBe(1);
		// 4 ranks lose 1 rather than 2, and Table 4.71's −4 is −2 (M44).
		expect(after.bonus - before.bonus, JSON.stringify(after.modifiers)).toBe(3);
	}, SLOW);

	it("Spare Keys sends for an identical replacement of a destroyed familiar vehicle, there in 1d4 hours and familiar (p54)", async () => {
		const agent = await classAgent("Wheelman", 6, [["Drivers Only", "spareKeys"]]);
		const action = await waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule.spareKeys), { timeout: 20_000, message: "Spare Keys" });
		const car = await sedan(null, { moving: false, speed: null, failedSaves: 4, harm: { engine: 2 } });
		await waitFor(() => car.system.state === "destroyed", { message: `destroyed (${car.system.state})` });
		await agent.setFlag(SYSTEM_ID, "familiarVehicles", { mission: epochs().mission, vehicles: [car.uuid] });
		const before = game.time.worldTime;
		fillNext({ choice: car.uuid });
		expect(await withDice([[3, 4]], () => useFeatAction(agent, action.ref))).toBe(true);
		const [due] = await waitFor(() => (comingTo(agent).length ? comingTo(agent) : null), { message: "the replacement on its way" });
		expect((due.at - before) / 3600).toBe(3);
		expect(await useFeatAction(agent, action.ref), "once a mission").toBe(false);
		await advanceClock(3 * 3600);
		const made = await waitFor(() => game.actors.find((actor) => actor.type === "vehicle" && actor !== car
			&& actor.getFlag(SYSTEM_ID, "companion")?.owner === agent.uuid), { message: "the replacement" });
		expect([made.name, made.system.failedSaves, made.system.harm.engine, made.system.state]).toEqual(["Smoke sedan", 0, 0, "intact"]);
		expect(made.getFlag(SYSTEM_ID, "companion").lasts).toBe("kept");
		await waitFor(() => familiarTo(agent, made), { message: "familiar with the replacement" });
		expect(familiarTo(agent, car), "not the lost one").toBe(false);
	}, SLOW);
});
