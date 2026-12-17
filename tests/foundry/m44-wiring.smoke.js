/**
 * M44, wiring: the feats' and class abilities' effects M41's code reads. A Request check's asked bonus and its spent
 * dice rolled in (Local Hero p209, Halls of Power p78); Technophile's bought success, Total Control's Caliber V and a
 * code's lower DC (p77, p211, p38); raised and extra picks, Utility Belt's Reserve (p39–80, p199); War Chest's cash for
 * the team (p79); Improved Fortune's session dice (p43); Career Agent's reward and Shadow Cabinet's halved exposure
 * (p210, p77); Circumstantial Evidence's cover identity used as legal immunity (p77).
 */
import { startSession } from "../../module/actions/action-dice.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { requestCheck } from "../../module/actions/gear.js";
import { awardMission, changeMission, chargeExposure, missionTotals } from "../../module/actions/mission.js";
import { gearPlayContext, runGearPlay } from "../../module/sheets/gear-play.js";
import { answerDialog, describe, expect, it, makeActor, waitFor } from "./harness.js";
import { SLOW, fillNext, makePlayer, newMessage, setSetting, warningKeys, withDice } from "./helpers.js";

/** An agent holding a homebrew feat with these rules, once they're worked out. */
async function agentWithRules(rules, data = {}) {
	const agent = await makeActor("agent", data);
	const [feat] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Wiring Habit", type: "feat", system: { rules } }]);
	await waitFor(() => rules.every((rule) => agent.system.rules.some((held) => held.ref === `feat:${feat.id}/${rule.id}`)), { message: "the feat's rules" });
	return agent;
}

/** A player's ownership of an actor, so it counts among the team. */
const ownedBy = (player) => ({ ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });

describe("m44-wiring", () => {
	it("a Request check adds an asked bonus and rolls the dice spent into it (Local Hero, Halls of Power)", async () => {
		await setSetting("missionCaliber", 2);
		const agent = await agentWithRules([
			{ id: "turf", kind: "effect", key: "categoryRequestBonus", value: 2, when: { ask: true }, text: "On home turf" },
			{ id: "roll", kind: "effect", key: "requestDiceRolled", value: true }
		], { system: { gear: { reserve: { picks: { W: 1 } } } } });
		await agent.update({ "system.actionDice.value": 5 });
		const sides = agent.system.actionDice.die;
		const total = 5 + agent.system.request + 2 + 1 + 2;
		const count = game.messages.size;
		fillNext({ category: "W", caliber: 2, diceSpent: 2, "featRules.0": true });
		await withDice([[5, 20], [1, sides], [2, sides]], () => requestCheck(agent));
		const card = await newMessage(count, (message) => message.content.includes(agent.name), "the Request card");
		expect(card.content).toContain(`${total} against DC 20`);
		expect(card.content).toContain("Smoke Wiring Habit");
		expect(agent.system.actionDice.value, "the 2 dice spent").toBe(3);
	}, SLOW);

	it("Technophile buys a success, Total Control opens Caliber V, and a code's DC is a lower Caliber's (p77, p211, p38)", async () => {
		await setSetting("missionCaliber", 5);
		const agent = await agentWithRules([
			{ id: "buy", kind: "effect", key: "gearAutoSuccess", value: 1, when: { ask: true, gearCategory: ["E", "G"] }, text: "Smoke buy" },
			{ id: "code", kind: "effect", key: "codeRequestCut", value: 2 },
			{ id: "five", kind: "effect", key: "caliberVRequests", value: true }
		], { system: { gear: { reserve: { picks: { E: 1, T: 1 } } } } });
		await agent.update({ "system.actionDice.value": 12 });
		let count = game.messages.size;
		fillNext({ category: "E", caliber: 5, diceSpent: 5, "featRules.0": true });
		await withDice([[1, 20]], () => requestCheck(agent));
		const bought = await newMessage(count, (message) => message.content.includes(agent.name), "the bought Request");
		expect(bought.content).toContain("Caliber V");
		expect(bought.content).toContain("bought the success");
		expect(agent.system.actionDice.value, "5 dice and Technophile's").toBe(6);

		// A Caliber IV code with its Power Rating counted 2 lower is requested at Caliber III's DC.
		count = game.messages.size;
		fillNext({ category: "T", caliber: 4, diceSpent: 4, codeKind: "code" });
		await withDice([[1, 20]], () => requestCheck(agent));
		const code = await newMessage(count, (message) => message.content.includes(agent.name), "the code Request");
		expect(code.content).toContain("against DC 30");
	}, SLOW);

	it("allows raised and extra picks and Utility Belt's Common Items on the agent (p39, p77, p199)", async () => {
		await setSetting("missionCaliber", 2);
		const agent = await agentWithRules([
			{ id: "up", kind: "effect", key: "caliberUpPicks", value: [{ category: "W", picks: 1 }] },
			{ id: "items", kind: "effect", key: "extraReserveItems", value: 2 }
		], { system: { gear: { reserve: { items: 2 } } } });
		const [rifle] = await agent.createEmbeddedDocuments("Item", [{
			name: "Smoke Rifle", type: "weapon", system: { caliber: 3, pick: { source: "mission", mode: "" } }
		}]);
		await waitFor(() => warningKeys(agent).includes("spycraft.warnings.caliberOver"), { message: "the rifle above the Caliber" });
		expect(warningKeys(agent)).not.toContain("spycraft.warnings.reserveOver");
		expect(agent.system.loadout.reserve.extraItems).toBe(2);
		await rifle.update({ "system.pick.mode": "up" });
		await waitFor(() => !warningKeys(agent).includes("spycraft.warnings.caliberOver"), { message: "the raised pick allowed" });
		expect(warningKeys(agent)).not.toContain("spycraft.warnings.raisedPicksOver");
	}, SLOW);

	it("Bug Basics' Possession is 1 bug, not the table's pack of 4 (F-276, p210)", async () => {
		const { giveItems } = await import("./harness.js");
		const agent = await agentWithRules([{ id: "bug", kind: "effect", key: "kindPossession", value: { kind: "bug" } }]);
		const [pack] = await giveItems(agent, "gear", "Bug, audio (×4)");
		await pack.update({ "system.pick.source": "possession", "system.caliber": 1 });
		const bugSlot = () => agent.system.loadout?.possessions?.slots?.find((slot) => slot.kind === "bug");
		await waitFor(() => bugSlot() && bugSlot().used === 0, { message: "the pack of 4 isn't Bug Basics' bug" });
		await pack.update({ "system.quantity": 1 });
		await waitFor(() => bugSlot()?.used === 1, { message: "1 bug fills the slot" });
	}, SLOW);

	it("holds Big Stick's raised pick to the chosen proficiencies (F-288, p51)", async () => {
		await setSetting("missionCaliber", 3);
		const agent = await agentWithRules([{ id: "stick", kind: "effect", key: "caliberUpPicks", value: [{ category: "W", picks: 1, proficiencies: ["rifle"] }] }]);
		const [launcher] = await agent.createEmbeddedDocuments("Item", [{
			name: "Smoke Launcher", type: "weapon", system: { category: "grenadeLauncher", caliber: 4, pick: { source: "mission", mode: "up" } }
		}]);
		await waitFor(() => warningKeys(agent).includes("spycraft.warnings.raisedPicksOver"), { message: "the launcher isn't a rifle" });
		await launcher.update({ "system.category": "assaultRifle" });
		await waitFor(() => !warningKeys(agent).includes("spycraft.warnings.raisedPicksOver"), { message: "a rifle may be raised" });
	}, SLOW);

	it("counts Weapon Specialist only with a proficiency the Soldier holds, and says so (F-289, p51)", async () => {
		const { giveItems } = await import("./harness.js");
		const agent = await makeActor("agent");
		const [soldier] = await giveItems(agent, "classes", "Soldier");
		await soldier.update({
			"system.prerequisites": "",
			"system.picks": [{ ability: "weapon specialist", option: "noWorries" }, { ability: "weapon specialist.own", option: "rifle" }]
		});
		await agent.update({ "system.advancement": Array.from({ length: 6 }, (_, index) => ({ class: soldier.id, vitality: index ? 6 : 0, attribute: "" })) });
		await waitFor(() => agent.system.careerLevel === 6, { message: "Soldier 6" });
		if (agent.system.proficiencies?.has("rifle")) await agent.update({ "system.proficiencies": [...agent.system.proficiencies].filter((key) => key !== "rifle") });
		await waitFor(() => warningKeys(agent).includes("spycraft.warnings.abilityProficiencyUnheld"), { message: "the unheld rifle warned" });
		const noWorries = agent.system.rules.find((rule) => rule.ref?.includes("noWorries") || rule.id === "noWorries");
		expect(noWorries?.when?.weapon?.proficiency ?? [], "No Worries covers no rifle").not.toContain("rifle");
	}, SLOW);

	it("holds Procure's 2 more Reserve picks, not only Common Items, past the Wisdom modifier (F-201, p40)", async () => {
		const agent = await agentWithRules([{ id: "held", kind: "effect", key: "extraReserveHeld", value: 2 }], {
			system: { attributes: { wis: { value: 10 } }, gear: { reserve: { picks: { W: 1, E: 1 }, items: 0 } } }
		});
		await waitFor(() => agent.system.loadout?.reserve?.extraHeld === 2, { message: "Procure's 2" });
		expect(agent.system.loadout.reserve.limit, "Wisdom +0 and Procure's 2").toBe(2);
		expect(warningKeys(agent), "2 Reserve picks held").not.toContain("spycraft.warnings.reserveOver");
	}, SLOW);

	it("War Chest rolls the dice spent into cash for the agent and each teammate, once a mission (p79)", async () => {
		const player = await makePlayer();
		const agent = await agentWithRules([
			{ id: "use", kind: "action", key: "warChest", label: "War Chest", text: "Smoke war chest", uses: { max: 1, per: "mission" }, warChest: true },
			{ id: "dice", kind: "effect", key: "warChest", value: 2 },
			{ id: "team", kind: "effect", key: "warChestTeam", value: true }
		], ownedBy(player));
		const ally = await makeActor("agent", { name: "Smoke Ally", ...ownedBy(player) });
		await agent.update({ "system.actionDice.value": 3 });
		const start = agent.system.cashOnHand;
		const allyStart = ally.system.cashOnHand;
		const sides = agent.system.actionDice.die;
		const ref = agent.system.rules.find((rule) => rule.kind === "action" && rule.key === "warChest").ref;
		fillNext({ value: 2 });
		expect(await withDice([[3, sides], [2, sides]], () => useFeatAction(agent, ref))).toBe(true);
		await waitFor(() => agent.system.cashOnHand === start + 2500, { message: "$2,500 for the agent" });
		await waitFor(() => ally.system.cashOnHand === allyStart + 2500, { message: "$2,500 for the teammate" });
		expect(agent.system.actionDice.value, "2 dice spent").toBe(1);
		expect(await useFeatAction(agent, ref), "once a mission").toBe(false);
	}, SLOW);

	it("Improved Fortune adds a die to each teammate's session (p43)", async () => {
		const pointman = await agentWithRules([{ id: "team", kind: "effect", key: "teamStartingDice", value: 1 }]);
		const mate = await makeActor("agent", { name: "Smoke Mate" });
		const plain = await makeActor("agent", { name: "Smoke Plain" });
		await startSession([mate, plain]);
		const without = mate.system.actionDice.value;
		await startSession([mate, pointman]);
		expect(mate.system.actionDice.value).toBe(without + 1);
	});

	it("Career Agent adds to the mission's reward, and Shadow Cabinet halves exposure (p210, p77)", async () => {
		const player = await makePlayer();
		const agent = await agentWithRules([
			{ id: "reward", kind: "effect", key: "missionReward", value: 1 },
			{ id: "half", kind: "effect", key: "exposureHalf", value: true }
		], ownedBy(player));
		await agent.update({ "system.reputation": 10 });
		await changeMission((ledger) => { ledger.exposure = [...ledger.exposure, "noise"]; });
		// 2 Reputation, halved.
		await chargeExposure(agent, "noise", "noticed100");
		expect(agent.system.reputation).toBe(9);
		const reward = missionTotals().agents.find((entry) => entry.actor === agent).reward;
		expect(reward.career).toBe(1);
		const expected = agent.system.reputation + reward.total;
		answerDialog(() => "yes");
		expect(await awardMission()).toBe(true);
		await waitFor(() => agent.system.reputation === expected, { message: "the reward paid" });
	}, SLOW);

	it("Circumstantial Evidence uses a cover identity as legal immunity of its Power Rating (p77)", async () => {
		const plain = await makeActor("agent");
		const cover = { name: "Cover identity", type: "gear", system: { category: "T", caliber: 3, powerRating: "3" } };
		const [own] = await plain.createEmbeddedDocuments("Item", [cover]);
		expect((gearPlayContext(own)?.buttons ?? []).some((button) => button.play === "pardon")).toBe(false);

		const agent = await agentWithRules([{ id: "immunity", kind: "effect", key: "coverImmunity", value: true }]);
		const [identity] = await agent.createEmbeddedDocuments("Item", [cover]);
		// The immunity comes only with the identity in use (p77, p288; F-233).
		await runGearPlay(identity, "useCover");
		await waitFor(() => (gearPlayContext(agent.items.get(identity.id))?.buttons ?? []).some((button) => button.play === "pardon"), { message: "the immunity while in use" });
		const count = game.messages.size;
		fillNext({ choice: "misdemeanor" });
		await runGearPlay(identity, "pardon");
		await newMessage(count, (message) => message.content.includes("Cover identity"), "the immunity card");
	});
});
