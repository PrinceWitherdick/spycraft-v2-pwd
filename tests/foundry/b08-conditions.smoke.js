/**
 * B8 of the live test's fixes: conditions, saves and rage, how long they last and when the save is due
 * (docs/plans/live-test-findings.md). Each test names the finding it would have caught.
 */
import { rollQuickCheck } from "../../module/actions/check.js";
import { applyDamage } from "../../module/actions/damage.js";
import { rollHitSaves, rollSave } from "../../module/actions/save.js";
import { deviceState, placeDevice } from "../../module/actions/security.js";
import { cardState } from "../../module/chat/check-card.js";
import { statusEffectsOf } from "../../module/actions/conditions.js";
import { activeMarks, ruleButtons, useFeatAction } from "../../module/actions/feat-rules.js";
import { effectDuration, effectStart } from "../../module/foundry-compat.js";
import { answerDialog, describe, expect, giveItems, importFromPack, it, makeActor, waitFor } from "./harness.js";
import { SLOW, agentWithGear, clickCard, everyDie, fight, fill, fillNext, flagOf, giveFeats, loc, makePlayer, newMessage, tokenOf, tokensDrawn, viewScene, withDice } from "./helpers.js";

/** The agent's action rule with this key, once their rules hold it. */
const actionKeyed = (agent, key) => waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule.key === key), { message: `the ${key} action` });

/** The rounds an actor's status lasts, as its effect holds them. */
const roundsOf = (actor, id) => effectDuration(statusEffectsOf(actor, id)[0])?.value ?? null;

/**
 * An agent with feats and a Thug on the map, in a fight under way at the counts given.
 * @param {string[]} feats
 * @param {[number, number]} [counts]
 */
async function fightWith(feats, counts = [20, 10]) {
	const agent = await agentWithGear([]);
	if (feats.length) await giveFeats(agent, feats);
	const thug = await importFromPack("npcs", "Thug");
	await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: thug, x: 6, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
	const [agentToken, thugToken] = await tokensDrawn(agent, thug);
	const combat = await fight([agentToken, thugToken], counts);
	await combat.startCombat();
	return { agent, thug: thugToken.actor, agentToken, thugToken, combat };
}

/**
 * An Intruder of a level, owned by a player and linked, for a token that walks.
 * @param {number} levels
 */
async function intruder(levels) {
	const user = await makePlayer();
	const agent = await makeActor("agent", {
		ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }, prototypeToken: { actorLink: true },
		system: { attributes: { dex: { base: 14 } } }
	});
	const [cls] = await giveItems(agent, "classes", "Intruder");
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels && agent.system.featEffects?.evasion, { message: "Evasion" });
	return agent;
}

/** Rage with the dice fixed: 2d4+2 on 3 and 3 is 8 rounds. */
async function rage(agent) {
	const rule = await actionKeyed(agent, "rage");
	expect(await withDice([[3, 4], [3, 4]], () => useFeatAction(agent, rule.ref))).toBe(true);
	await waitFor(() => agent.statuses.has("enraged"), { message: "the rage" });
	return rule;
}

describe("B8 conditions, saves and rage", () => {
	it("F-172: a rage in a fight counts the fight's rounds for its exhaustion, its start's fight read as an id (p185)", async () => {
		const { agent, combat } = await fightWith(["Berserker Basics"]);
		await rage(agent);
		expect(typeof effectStart(statusEffectsOf(agent, "enraged")[0])?.combat, "the start's fight as an id").toBe("string");
		await combat.nextRound();
		await combat.nextRound();
		await waitFor(() => combat.round === 3, { message: "round 3" });
		const calm = await actionKeyed(agent, "calm");
		const count = game.messages.size;
		expect(await useFeatAction(agent, calm.ref)).toBe(true);
		await waitFor(() => agent.statuses.has("exhausted"), { message: "the exhaustion" });
		// Two rounds enraged: two minutes, 20 rounds.
		expect(roundsOf(agent, "exhausted")).toBe(20);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.endurance.aftermath", {
			name: agent.name, ended: loc("spycraft.conditions.enraged"), held: 2, status: loc("spycraft.conditions.exhausted"), rounds: 20
		})), "the aftermath note, after 2 rounds");
		await combat.delete();
	}, SLOW);

	it("F-173: a rage outlasts the fight, with its bonus, and can still be ended (p185, p343)", async () => {
		const { agent, combat } = await fightWith(["Berserker Basics"]);
		const str = agent.system.attributes.str.value;
		await rage(agent);
		await waitFor(() => agent.system.attributes.str.value === str + 3, { message: "Str +3" });
		await combat.nextRound();
		await combat.delete();
		await waitFor(() => !game.combats.has(combat.id), { message: "the fight ended" });
		expect(agent.statuses.has("enraged"), "still enraged").toBe(true);
		expect(agent.system.attributes.str.value, "the rage's Str still counts").toBe(str + 3);
		const calm = await actionKeyed(agent, "calm");
		expect(ruleButtons(agent, agent.system.rules).some((button) => button.ref === calm.ref), "End the rage offered").toBe(true);
		expect(await useFeatAction(agent, calm.ref)).toBe(true);
		await waitFor(() => !agent.statuses.has("enraged") && agent.statuses.has("exhausted"), { message: "the rage's end and exhaustion" });
		// The rage's +3 gone, and exhaustion's −6 Str in its place (p343).
		expect(agent.system.attributes.str.value).toBe(str - 6);
	}, SLOW);

	it("F-272: raging again while enraged makes the agent frenzied (p343)", async () => {
		const { agent, combat } = await fightWith(["Berserker Basics"]);
		const rule = await rage(agent);
		const count = game.messages.size;
		expect(await withDice([[3, 4], [3, 4]], () => useFeatAction(agent, rule.ref))).toBe(true);
		await waitFor(() => agent.statuses.has("frenzied"), { message: "frenzied" });
		expect(agent.statuses.has("enraged")).toBe(true);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.conditions.frenzied")), "the note");
		await combat.delete();
	}, SLOW);

	it("F-271: a Berserker Mastery rage leaves Intimidate checks open (p186)", async () => {
		const agent = await agentWithGear([]);
		await giveFeats(agent, ["Berserker Basics", "Berserker Mastery"]);
		await rage(agent);
		await waitFor(() => agent.system.featEffects?.rageIntimidate, { message: "the rage's Intimidate" });
		const card = await withDice([[10, 20]], () => rollQuickCheck(agent, { skill: "intimidate", check: "coercion", attribute: "str" }));
		expect(card, "Coercion rolled while raging").toBeTruthy();
		// Other Language checks stay barred (p343).
		expect(await rollQuickCheck(agent, { skill: "bluff", check: "deception", attribute: "cha" }), "Bluff barred").toBeFalsy();
	}, SLOW);

	it("F-286, F-179: Fortunes of War's doubled DR lasts to the Soldier's next count, past the round's end (p51, p348)", async () => {
		// The Soldier acts last in the round: the Thug's count in round 2 still falls within the full round.
		const { agent, combat } = await fightWith([], [10, 20]);
		const rule = await actionKeyed(agent, "fortunesOfWar");
		expect(rule.duration).toBe("fullRound");
		await combat.nextTurn();
		await waitFor(() => combat.combatant?.actor === agent, { message: "the Soldier's count" });
		expect(await useFeatAction(agent, rule.ref)).toBe(true);
		await waitFor(() => activeMarks(agent).includes("fortunesOfWar"), { message: "the doubled DR" });
		await combat.nextTurn();
		await waitFor(() => combat.round === 2, { message: "round 2" });
		expect(activeMarks(agent), "still doubled on the Thug's count in round 2").toContain("fortunesOfWar");
		await combat.nextTurn();
		await waitFor(() => !activeMarks(agent).includes("fortunesOfWar"), { message: "the doubling ends at the Soldier's count" });
		await combat.delete();
	}, SLOW);

	it("F-179: Warrior's Grace's −2 and its fellow masteries' last 1 full round, as Two-Hit Combo's does (p178–190)", async () => {
		const agent = await agentWithGear([]);
		await giveFeats(agent, ["Two-Hit Combo", "Warrior's Grace", "Combat Expertise"]);
		for (const key of ["twoHitCombo", "warriorsGrace", "expertise"]) expect((await actionKeyed(agent, key)).duration, key).toBe("fullRound");
	}, SLOW);

	it("F-236: a raised stress or subdual threshold decides when the save is due (Iron Will, p341)", async () => {
		/** The save cards a hit of so much stress or subdual asks of a fresh agent, by consequence. */
		const savesAfter = async (feats, amount, type) => {
			const agent = await agentWithGear([]);
			if (feats.length) await giveFeats(agent, feats);
			if (feats.length) await waitFor(() => agent.system.stressThreshold === agent.system.attributes.wis.value + 3, { message: "the raised threshold" });
			const count = game.messages.size;
			await applyDamage(agent, { amounts: [amount], types: [type], ignoreDr: true, reason: "smoke" });
			return game.messages.contents.slice(count).map((message) => cardState(message)?.save?.consequence?.type).filter(Boolean);
		};
		// Wis and Con 12: 13 is past the threshold; Iron Will's 15 isn't.
		expect(await savesAfter([], 13, "stress")).toContain("shaken");
		expect(await savesAfter(["Iron Will"], 13, "stress")).not.toContain("shaken");
		expect(await savesAfter([], 13, "subdual")).toContain("knockout");
		expect(await savesAfter(["Iron Will"], 13, "subdual")).not.toContain("knockout");
	}, SLOW);

	it("F-251: a subdual hit from a takedown weapon asks an agent for the takedown save (p304)", async () => {
		const agent = await agentWithGear([]);
		const count = game.messages.size;
		await applyDamage(agent, { amounts: [12], types: ["subdual"], qualities: ["TKD"], ignoreDr: true, reason: "smoke" });
		const card = await newMessage(count, (message) => cardState(message)?.save?.consequence?.type === "takedown", "the takedown save");
		expect(cardState(card).dc).toBe(12);
	}, SLOW);

	it("F-198: Evasion leaves nothing of a trap's damage on a made Reflex save (p39)", async () => {
		const agent = await intruder(2);
		await viewScene([{ actor: agent, x: 5, y: 5 }]);
		const plate = await placeDevice({ key: "pressurePlate", pr: 1 }, { values: { label: "Plate" }, point: { x: 850, y: 550 } });
		await placeDevice({ key: "springBlade", pr: 1 }, { values: { links: [plate.id] }, point: { x: 850, y: 550 } });
		const count = game.messages.size;
		// Every die high: the save is made, and the blade's damage would be its most.
		await withDice(everyDie(20), () => tokenOf(agent).document.move([{ x: 800, y: 500 }]));
		await waitFor(() => deviceState(game.messages.get(plate.id)).status === "triggered", { message: "the plate tripped" });
		await newMessage(count, (message) => message.content.includes(loc("spycraft.damage.evaded", { name: agent.name, source: "§" }).split("§")[0]), "the evaded note");
		expect(game.messages.contents.slice(count).some((message) => flagOf(message, "damage")), "no damage card").toBe(false);
	}, SLOW);

	it("F-200: Evasion III takes 10 with a Reflex save rolled with no dialog, when 10 makes it (p39)", async () => {
		const agent = await intruder(19);
		const bonus = agent.system.saves.reflex.total;
		const taken = await withDice(everyDie(1), () => rollSave(agent, "reflex", { dc: 10 + bonus, reason: "smoke", take10: "whenMade" }));
		expect(cardState(taken).take, "taken as 10").toBe(10);
		const rolled = await withDice(everyDie(1), () => rollSave(agent, "reflex", { dc: 11 + bonus, reason: "smoke", take10: "whenMade" }));
		expect(cardState(rolled).take ?? 0, "rolled when 10 can't make it").toBe(0);
	}, SLOW);

	it("F-174: Snap!'s failed save breaks the limb picked (p190, p334)", async () => {
		const agent = await agentWithGear([]);
		await giveFeats(agent, ["Submission Basics"]);
		const snap = await waitFor(() => agent.system.rules?.find((rule) => rule.kind === "trick" && rule.key === "snap"), { message: "Snap!" });
		const thug = await importFromPack("npcs", "Thug");
		const count = game.messages.size;
		await withDice(everyDie(1), () => rollHitSaves(thug, [snap], 8, agent.uuid));
		const card = await newMessage(count, (message) => cardState(message)?.save?.consequence?.type === "injury", "the Fortitude save");
		expect(cardState(card).dc).toBe(14);
		fillNext({ choice: "arm" });
		await withDice(everyDie(2, 4), () => clickCard(card, "[data-check-action=resolve]"));
		await waitFor(() => (thug.system.injuries ?? []).some((injury) => injury.key === "brokenLimb"), { message: "the broken limb" });
		expect(thug.system.injuries.find((injury) => injury.key === "brokenLimb").limb).toBe("arm");
	}, SLOW);

	it("F-174 (rules as written): Snap!'s limb is the attacker's choice, asked as theirs (p190)", async () => {
		const agent = await agentWithGear([]);
		await giveFeats(agent, ["Submission Basics"]);
		const snap = await waitFor(() => agent.system.rules?.find((rule) => rule.kind === "trick" && rule.key === "snap"), { message: "Snap!" });
		expect(snap.save.limbBy).toBe("attacker");
		const thug = await importFromPack("npcs", "Thug");
		const count = game.messages.size;
		await withDice(everyDie(1), () => rollHitSaves(thug, [snap], 8, agent.uuid));
		const card = await newMessage(count, (message) => cardState(message)?.save?.consequence?.type === "injury", "the Fortitude save");
		expect(cardState(card).save.consequence.limbBy).toBe("attacker");
		let title = null;
		answerDialog((dialog, element) => {
			title = dialog.title;
			fill(element, { choice: "leg" });
		});
		await withDice(everyDie(2, 4), () => clickCard(card, "[data-check-action=resolve]"));
		await waitFor(() => (thug.system.injuries ?? []).some((injury) => injury.key === "brokenLimb"), { message: "the broken limb" });
		expect(title, "asked as the attacker's own pick").toBe(loc("spycraft.damage.limbTitleYours", { injury: loc("spycraft.injuries.brokenLimb") }));
		expect(thug.system.injuries.find((injury) => injury.key === "brokenLimb").limb).toBe("leg");
	}, SLOW);
});
