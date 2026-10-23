/**
 * M44, gear: what feats and class abilities do to the character's own gear. Perfect Cover's rolled boost to a cover
 * identity for the scene and Usual Suspects' linked identities (p76); Custom 'Ware's computer for the mission (p37–38);
 * Trap Master's stronger devices (p200); Electronic Warrior's signals (p199); Living Cipher and Cryptographer cracking a
 * code (p210–211); Mother Hen's Possession saves and Micro-Miniaturized's Housings (p199).
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { pickUpSignal } from "../../module/actions/electronics.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { gadgetOf, saveUnits } from "../../module/actions/gadgets.js";
import { deviceState } from "../../module/actions/security.js";
import { runGearPlay } from "../../module/sheets/gear-play.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, waitFor } from "./harness.js";
import { SLOW, fillNext, giveFeats, makePlayer, newMessage, releaseTargets, setSetting, setting, viewScene, withDice } from "./helpers.js";

/** An agent holding a homebrew feat with these rules, once they're worked out. */
async function agentWithRules(rules, data = {}) {
	const agent = await makeActor("agent", data);
	const [feat] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Gear Habit", type: "feat", system: { rules } }]);
	await waitFor(() => rules.every((rule) => agent.system.rules.some((held) => held.ref === `feat:${feat.id}/${rule.id}`)), { message: "the feat's rules" });
	return agent;
}

/** Give an actor an item made from data. */
async function own(actor, data) {
	const [item] = await actor.createEmbeddedDocuments("Item", [data]);
	return item;
}

/** A gear pick of a category. */
const pick = (name, category, system = {}) => ({ name, type: "gear", system: { category, caliber: 1, ...system } });

/** The action rule of an agent's with this key. */
const actionOf = (agent, key) => agent.system.rules.find((rule) => rule.kind === "action" && rule.key === key);

describe("m44-gear", () => {
	it("Perfect Cover rolls an action die into a cover identity for the scene; Usual Suspects links the team's (p76)", async () => {
		const agent = await agentWithRules([
			{ id: "cover", kind: "action", key: "perfectCover", text: "Perfect cover", time: "free", dice: 1, boostItem: { kind: "coverIdentity", per: "scene", die: true } },
			{ id: "share", kind: "action", key: "usualSuspects", text: "Usual suspects", time: "free", shareCover: true }
		]);
		await agent.update({ "system.actionDice.value": 3 });
		const cover = await own(agent, pick("Cover identity", "T", { caliber: 3, powerRating: "3" }));
		expect(cover.system.powerValue).toBe(3);
		const sides = agent.system.actionDice.die;
		expect(await withDice([[2, sides]], () => useFeatAction(agent, actionOf(agent, "perfectCover").ref))).toBe(true);
		await waitFor(() => cover.system.powerValue === 5, { message: "the identity's Power Rating to rise by the die" });
		expect(agent.system.actionDice.value, "the die spent").toBe(2);
		expect(cover.getFlag(SYSTEM_ID, "powerBoosts").perfectCover.per).toBe("scene");
		// A new scene ends it.
		await setSetting("sceneCount", (setting("sceneCount") ?? 1) + 1);
		await waitFor(() => agent.items.get(cover.id).system.powerValue === 3, { message: "the boost to end with the scene" });

		const player = await makePlayer();
		const ally = await makeActor("agent", { name: "Smoke Suspect", ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		expect(await useFeatAction(agent, actionOf(agent, "usualSuspects").ref)).toBe(true);
		const linked = await waitFor(() => ally.items.find((item) => item.getFlag(SYSTEM_ID, "linkedCover") === cover.uuid), { message: "the ally's linked identity" });
		expect(linked.system.powerValue, "1 Power Rating lower").toBe(2);
		// Sharing again replaces it rather than adding another.
		expect(await useFeatAction(agent, actionOf(agent, "usualSuspects").ref)).toBe(true);
		await waitFor(() => ally.items.filter((item) => item.getFlag(SYSTEM_ID, "linkedCover") === cover.uuid).length === 1, { message: "one linked identity" });
	}, SLOW);

	it("Custom 'Ware loads a computer for the mission, to 10 at most, once a mission (p37–38)", async () => {
		const agent = await agentWithRules([{
			id: "load", kind: "action", key: "customWare", text: "Custom 'ware", time: "free", value: 4, uses: { per: "mission", max: 1 },
			boostItem: { kind: "computer", per: "mission" }
		}]);
		const computer = await own(agent, pick("Computer, desktop", "E", { powerRating: "8", complexity: "20/+1" }));
		expect(computer.system.computer).toBe(true);
		expect(await useFeatAction(agent, actionOf(agent, "customWare").ref)).toBe(true);
		await waitFor(() => computer.system.powerValue === 10, { message: "the computer's Power Rating to reach 10" });
		expect(await useFeatAction(agent, actionOf(agent, "customWare").ref), "once a mission").toBe(false);
	}, SLOW);

	it("Trap Master sets an agent's own trap up 2 Power Ratings higher, dealing 1 more a die (p200)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Trap Master"]);
		await waitFor(() => agent.system.featEffects?.devicePower === 2, { message: "Trap Master's effects" });
		await setSetting("threatLevel", 16);
		await viewScene([{ actor: agent, x: 5, y: 5 }]);
		const device = await own(agent, pick("Security device", "S", { caliber: 3, powerRating: "4", pick: { source: "mission", category: "" } }));
		const count = game.messages.size;
		fillNext({ choice: "springBlade" });
		await runGearPlay(device, "setUpDevice");
		const card = await newMessage(count, (message) => deviceState(message)?.key === "springBlade", "the device card");
		expect(deviceState(card).pr).toBe(6);
		expect(deviceState(card).perDie).toBe(1);
		expect(card.content).toContain("6d8 + 6");
	}, SLOW);

	it("Electronic Warrior sends a mission item's signal 2 higher and an Electronic one 25% farther (p199)", async () => {
		const agent = await agentWithRules([
			{ id: "signal", kind: "effect", key: "signalBoost", value: 2 },
			{ id: "range", kind: "effect", key: "electronicRange", value: 25 }
		]);
		const bug = await own(agent, pick("Bug, audio", "E", { powerRating: "5", range: "100 ft.", pick: { source: "mission", category: "" } }));
		const seen = {};
		answerDialog((_dialog, element) => {
			seen.power = element.querySelector("[name=power]").value;
			seen.increment = element.querySelector("[name=increment]").value;
		});
		await pickUpSignal(bug);
		await waitFor(() => seen.power !== undefined, { message: "the signal dialog" });
		expect(`${seen.power} ${seen.increment}`).toBe("7 125");
	}, SLOW);

	it("Living Cipher and Cryptographer crack a code faster (p210–211)", async () => {
		const agent = await agentWithRules([
			{ id: "cipher", kind: "effect", key: "cipherPower", value: 3 },
			{ id: "crack", kind: "effect", key: "codePowerCut", value: 2 }
		]);
		const codes = setting("codes") ?? {};
		await setSetting("codes", { ...codes, smokeGearCode: { name: "Smoke Gear Code", challenges: 4, power: 4, dc: 25, error: 2, caliber: 2, maker: "", card: "" } });
		try {
			const count = game.messages.size;
			fillNext({});
			fillNext({ choice: "crack" });
			fillNext({ code: "smokeGearCode", computer: "" });
			expect(await rollSkillCheck(agent, "analysis", { check: "decipher" })).toBeFalsy();
			const task = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.complexTask, "the Decipher task");
			const time = task.flags[SYSTEM_ID].complexTask.decipher.time;
			// Power Rating 3 in the head against the code's 4 − 2: 4 hours a Challenge (Table 2.16).
			expect(`${time.count} ${time.unit}`).toBe("4 hour");
		} finally {
			await setSetting("codes", codes);
		}
	}, SLOW);

	it("Mother Hen raises a Possession's save; Micro-Miniaturized fits 1 more Mechanism (p199)", async () => {
		const agent = await agentWithRules([
			{ id: "save", kind: "effect", key: "possessionSave", value: 4 },
			{ id: "mechanisms", kind: "effect", key: "extraMechanisms", value: 1 }
		]);
		const kept = await own(agent, pick("Smoke keepsake", "E", { damageSave: "+2", pick: { source: "possession", category: "" } }));
		const issued = await own(agent, pick("Smoke issue", "E", { damageSave: "+2", pick: { source: "mission", category: "" } }));
		const units = saveUnits(agent);
		expect(units.find((unit) => unit.item.id === kept.id)?.save).toBe(6);
		expect(units.find((unit) => unit.item.id === issued.id)?.save).toBe(2);
		const housing = await own(agent, pick("Smoke briefcase", "S", { sizeHands: "M/1h" }));
		const mechanism = await own(agent, { name: "Defense boost", type: "mechanism", system: { housing: housing.id, housingSize: "M" } });
		expect(gadgetOf(mechanism)?.max, "Table 4.66's 3 for Medium, and 1 more").toBe(4);
	}, SLOW);
});
