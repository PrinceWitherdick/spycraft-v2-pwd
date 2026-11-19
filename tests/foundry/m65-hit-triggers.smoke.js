/**
 * M65: hits, threats and drops. A drop settled from the damage card (Stone Cold's Intimidate bonus, Overrun's final
 * attack; p46, p207), Gun-Fu's vengeance (p86), Autofire Mastery's mark for teammates (p182), Brawling Supremacy's
 * second hit (p187), Strut's die (p68), Cheap Shot's add-ons (p190, p196), Undermine (p207) and Atemi (p190).
 */
import { spendRollerDice } from "../../module/actions/action-dice.js";
import { rollAttack } from "../../module/actions/attack.js";
import { landCheapShot } from "../../module/actions/cheap-shot.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { armedForIntimidate, attributeHit, intimidateModifiers, teamMarkModifiers } from "../../module/actions/hit-triggers.js";
import { startManeuver } from "../../module/actions/maneuvers.js";
import { cardState } from "../../module/chat/check-card.js";
import { postDamageCard } from "../../module/chat/damage-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, messagesSince, waitFor } from "./harness.js";
import {
	BUY, PISTOL, agentWithGear, boughtAttributes, cardElement, clickCard, everyDie, fight, fillNext, flagOf, newMessage, releaseTargets,
	tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

const damageFlag = (message) => message?.flags?.[SYSTEM_ID]?.damage ?? null;
const contestOf = (message) => message?.flags?.[SYSTEM_ID]?.contest ?? null;
const isAttack = (message) => cardState(message)?.attack;

/** A feat of the test's own, carrying these rules. */
const ownFeat = (actor, name, rules, tree = "basicCombat") => actor.createEmbeddedDocuments("Item", [{ name, type: "feat", system: { rules, waived: true, tree } }]);

/**
 * Agents and NPCs on a scene, the first NPC targeted, in a started combat if asked. NPCs are standard unless `special`.
 * @returns {Promise<{agents: Actor[], foes: Actor[], combat: Combat|null, combatantFor: (actor: Actor) => Combatant|null}>}
 */
async function scene({ agents, npcs = 1, special = false, combat = false }) {
	releaseTargets();
	const made = [];
	for (let index = 0; index < npcs; index++) made.push(await makeActor("npc", special ? { system: { category: "special" } } : {}));
	await viewScene([
		...agents.map((actor, index) => ({ actor, x: 5, y: 5 + index, disposition: FRIENDLY })),
		...made.map((actor, index) => ({ actor, x: 6, y: 5 + index, disposition: HOSTILE }))
	]);
	await tokensDrawn(...agents, ...made);
	tokenOf(made[0]).setTarget(true, { releaseOthers: true });
	let fightOn = null;
	if (combat) {
		const tokens = [...agents, ...made].map(tokenOf);
		fightOn = await fight(tokens, tokens.map((_, index) => 30 - index));
		await fightOn.startCombat();
	}
	const combatantFor = (actor) => fightOn?.combatants.find((entry) => entry.actorId === actor.id) ?? null;
	// NPC tokens aren't linked: what lands on them lands on the token's actor.
	return { agents, foes: made.map((actor) => tokenOf(actor).actor), npcs: made, combat: fightOn, combatantFor };
}

/** Post a damage card from an attacker to a target, as an attack's would be. */
async function hitCard(attacker, target, amount) {
	const count = game.messages.size;
	await postDamageCard(attacker, {
		attacker: attacker.uuid, attackerName: attacker.name, target: target.uuid, targetName: target.name, weapon: "Smoke blow",
		formula: String(amount), hits: [{ total: amount, boosted: false }], types: ["lethal"], against: "melee"
	});
	return newMessage(count, (message) => damageFlag(message)?.target === target.uuid, "the damage card");
}

/** Apply a damage card to its standard NPC target, its Damage saves failing, and wait for it to go down. */
const applyFailing = (card, target) => withDice(everyDie(1), async () => {
	await clickCard(card, "[data-damage-action=apply]");
	await waitFor(() => ["unconscious", "dead"].some((id) => target.statuses.has(id)), { message: `${target.name} down` });
});

/** An unarmed Standard Attack on the user's target, at a set natural. */
async function punch(actor, natural) {
	const count = game.messages.size;
	fillNext({ action: "standardAttack" });
	await withDice(everyDie(natural), () => rollAttack(actor, { weapon: null }));
	return newMessage(count, isAttack, "the attack card");
}

describe("M65 hits, threats and drops", () => {
	it("a hit that drops a standard NPC gives Stone Cold +1 Intimidate for the combat, and a note (p207)", async () => {
		const agent = await makeActor("agent");
		await ownFeat(agent, "Smoke Stone Cold", [
			{ id: "armed", kind: "effect", key: "armedIntimidate", value: true },
			{ id: "drops", kind: "effect", key: "dropIntimidate", value: 4 }
		]);
		await waitFor(() => agent.system.featEffects?.dropIntimidate === 4, { message: "the feat's effects" });
		expect(armedForIntimidate(agent)).toBe(true);
		const { foes: [foe], combatantFor } = await scene({ agents: [agent], combat: true });
		expect(intimidateModifiers(agent, foe)).toEqual([]);
		const count = game.messages.size;
		await applyFailing(await hitCard(agent, foe, 100), foe);
		await waitFor(() => combatantFor(agent).system.drops === 1, { message: "the drop counted" });
		const note = await newMessage(count, (message) => flagOf(message, "drop"), "the drop note");
		expect(note.content).toContain("Stone Cold");
		const [bonus] = intimidateModifiers(agent, foe);
		expect(bonus?.value).toBe(1);
		// Applying the card again (to selected tokens) doesn't count the same drop twice.
		expect(flagOf(game.messages.get(note.id), "drop").target).toBe(foe.uuid);
	});

	it("a plain agent unarmed isn't armed for Intimidate; one with a pistol drawn is (Table 2.31)", async () => {
		const plain = await makeActor("agent");
		expect(armedForIntimidate(plain)).toBe(false);
		const gunman = await agentWithGear([PISTOL]);
		await gunman.items.find((item) => item.name === PISTOL).update({ "system.ready": "drawn" });
		expect(armedForIntimidate(gunman)).toBe(true);
	});

	it("Overrun: a teammate's drop offers a final attack on another opponent, counted against the Scout's total (p46)", async () => {
		const scout = await makeActor("agent");
		await ownFeat(scout, "Smoke Overrun", [
			{ id: "overrun", kind: "action", key: "overrun", text: "Overrun", label: "Overrun", time: "free", mark: "overrun", duration: "combat" },
			{ id: "attacks", kind: "effect", key: "overrunAttacks", value: 2 }
		]);
		const ally = await makeActor("agent");
		await waitFor(() => scout.system.featEffects?.overrunAttacks === 2, { message: "the Scout's effects" });
		const { foes: [first], npcs, combatantFor } = await scene({ agents: [scout, ally], npcs: 2, combat: true });
		const ref = scout.system.rules.find((rule) => rule.key === "overrun").ref;
		expect(await useFeatAction(scout, ref)).toBe(true);
		await waitFor(() => scout.system.marks.some((mark) => mark.key === "overrun"), { message: "the overrun mark" });
		const count = game.messages.size;
		await applyFailing(await hitCard(ally, first, 100), first);
		const note = await newMessage(count, (message) => flagOf(message, "drop")?.overrun, "the drop note with Overrun");
		expect(flagOf(note, "drop").attacker).toBe(ally.uuid);
		// Target the other opponent, and take the final attack from the note.
		tokenOf(npcs[1]).setTarget(true, { releaseOthers: true });
		const before = game.messages.size;
		fillNext({});
		await clickCard(note, "[data-note-action=overrun]");
		const attack = await newMessage(before, isAttack, "the Overrun final attack");
		expect(cardState(attack).attack.action).toBe("finalAttack");
		await waitFor(() => combatantFor(scout).system.overrunUsed === 1, { message: "the Scout's total counted" });
		await waitFor(() => flagOf(game.messages.get(note.id), "drop").used === true, { message: "the note's button spent" });
	});

	it("Gun-Fu: an opponent's hit may be dealt back by the next unarmed hit on them (p86)", async () => {
		const agent = await makeActor("agent");
		await ownFeat(agent, "Smoke Gun-Fu", [{ id: "vengeance", kind: "effect", key: "vengeance", value: true }]);
		await waitFor(() => agent.system.featEffects?.vengeance, { message: "the effect" });
		const { foes: [foe] } = await scene({ agents: [agent], special: true });
		await clickCard(await hitCard(foe, agent, 3), "[data-damage-action=apply]");
		await waitFor(() => agent.getFlag(SYSTEM_ID, "vengeance")?.[0]?.amount === 3, { message: "the hit recorded" });
		const card = await punch(agent, 19);
		expect(cardState(card).attack.vengeance).toBe(3);
		expect(agent.getFlag(SYSTEM_ID, "vengeance") ?? []).toEqual([]);
		const count = game.messages.size;
		await clickCard(card, "[data-check-action=damage]");
		const damage = await newMessage(count, (message) => damageFlag(message)?.target === foe.uuid, "the damage card");
		expect(damageFlag(damage).vengeance).toBe(3);
		await clickCard(damage, "[data-damage-action=vengeance]");
		await waitFor(() => damageFlag(game.messages.get(damage.id)).hits.map((hit) => hit.total).join() === "3", { message: "the vengeance dealt" });
	});

	it("Autofire Mastery: a ranged hit gives teammates +2 with ranged attacks on the target (p182)", async () => {
		const shooter = await agentWithGear([PISTOL]);
		const pistol = shooter.items.find((item) => item.name === PISTOL);
		await pistol.update({ "system.ready": "drawn" });
		await ownFeat(shooter, "Smoke Autofire Mastery", [{ id: "teammates", kind: "effect", key: "teamMark", value: 2, when: { weapon: { ranged: true } } }]);
		const ally = await makeActor("agent");
		const { foes: [foe], combatantFor } = await scene({ agents: [shooter, ally], combat: true });
		const count = game.messages.size;
		fillNext({ action: "standardAttack" });
		await withDice(everyDie(19), () => rollAttack(shooter, { weapon: pistol.id }));
		const card = await newMessage(count, isAttack, "the shot");
		expect(cardState(card).attack.teamMark).toBe(2);
		await waitFor(() => combatantFor(shooter).system.teamMarks.length === 1, { message: "the mark" });
		expect(teamMarkModifiers(ally, foe).map((modifier) => modifier.value)).toEqual([2]);
		expect(teamMarkModifiers(shooter, foe)).toEqual([]);
	});

	it("Brawling Supremacy: the second unarmed hit on one opponent in a round offers a final attack (p187)", async () => {
		const agent = await makeActor("agent");
		await ownFeat(agent, "Smoke Brawling Supremacy", [{ id: "extra", kind: "reaction", trigger: "secondHit", when: { weapon: { kind: "unarmed" } }, text: "Final attack" }]);
		const { combatantFor } = await scene({ agents: [agent], special: true, combat: true });
		const first = await punch(agent, 19);
		await waitFor(() => combatantFor(agent).system.unarmedHits.length === 1, { message: "the first hit" });
		const second = await punch(agent, 19);
		await waitFor(() => combatantFor(agent).system.unarmedHits.length === 2, { message: "the second hit" });
		await waitFor(() => cardElement(second)?.querySelector("[data-card-extra^=reaction]"), { message: "the reaction on the second card" });
		expect(cardElement(first)?.querySelector("[data-card-extra^=reaction]") ?? null).toBe(null);
	});

	it("Strut: a threat with an unarmed attack earns a bonus action die for a half action (p68)", async () => {
		const agent = await makeActor("agent");
		await ownFeat(agent, "Smoke Strut", [{
			id: "strut", kind: "reaction", trigger: "threat", when: { weapon: { melee: true } }, attack: false, time: "half", gainDice: 1, text: "Strut"
		}]);
		await scene({ agents: [agent], special: true });
		const dice = agent.system.actionDice.value;
		const card = await punch(agent, 20);
		await waitFor(() => cardElement(card)?.querySelector("[data-card-extra^=reaction]"), { message: "the Strut button" });
		await clickCard(card, "[data-card-extra^=reaction]");
		await waitFor(() => agent.system.actionDice.value === dice + 1, { message: "the bonus die" });
	});

	it("Cheap Shot: doubled and crippling penalties add to the status, and Submission Supremacy lands another (p190, p196)", async () => {
		// Cheap Shots count scenes by End Scene, not the map, so the NPC needs no token.
		const foe = await makeActor("npc", { system: { category: "special" } });
		await landCheapShot(foe, "dex", "Smoke", { doubled: true, crippling: true });
		await waitFor(() => foe.system.conditionEffects.skillAttributes?.dex === -5, { message: `−5 Dex (${JSON.stringify(foe.system.conditionEffects.skillAttributes)})` });
		// Without Submission Supremacy, a second one this scene is refused.
		await landCheapShot(foe, "str", "Smoke");
		expect(foe.statuses.has("cheapShotStr")).toBe(false);
		await landCheapShot(foe, "str", "Smoke", { repeat: true });
		await waitFor(() => foe.statuses.has("cheapShotStr"), { message: "the second Cheap Shot" });
		const count = game.messages.size;
		await landCheapShot(foe, "dex", "Smoke", { repeat: true });
		await newMessage(count, (message) => message.content.includes(game.i18n.format("spycraft.cheapShot.sameWeakness", { name: tokenOf(foe)?.name ?? foe.name }).slice(0, 20)), "the same-weakness refusal");
	});

	it("Undermine: a won Taunt bars the target's dice and costs them the Cha modifier (p207)", async () => {
		const agent = await makeActor("agent", { system: { attributes: boughtAttributes({ ...BUY, cha: 16 }) } });
		await ownFeat(agent, "Smoke Undermine", [{ id: "taunt", kind: "effect", key: "tauntUndermine", value: true }], "style");
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "tauntUndermine"), { message: "the feat" });
		const { foes: [foe] } = await scene({ agents: [agent], special: true });
		const count = game.messages.size;
		await startManeuver(agent, "taunt");
		const contest = await newMessage(count, (message) => contestOf(message)?.kind === "maneuver", "the Taunt");
		const sideCards = () => messagesSince(count).filter((message) => cardState(message)?.contest?.message === contest.id).length;
		await withDice(everyDie(20), async () => {
			await clickCard(contest, "[data-contest-action=roll][data-side=a]");
			await waitFor(() => sideCards() === 1, { message: "the taunter's check" });
		});
		await withDice(everyDie(2), async () => {
			await clickCard(contest, "[data-contest-action=roll][data-side=b]");
			await waitFor(() => sideCards() === 2, { message: "the target's check" });
		});
		await clickCard(game.messages.get(contest.id), "[data-contest-action=resolve]");
		await waitFor(() => foe.statuses.has("undermined"), { message: "undermined" });
		await waitFor(() => foe.system.conditionEffects.skill === -3, { message: "−3 with skills" });
		expect(await spendRollerDice(foe, 1)).toBe(false);
	});

	it("Atemi: a point off the attribute picked until the scene ends, not below half (p190)", async () => {
		const foe = await makeActor("npc", { system: { category: "special" } });
		const str = foe.system.attributes.str.value;
		fillNext({ choice: "str" });
		await attributeHit(foe, { name: "Atemi", attacker: "Smoke", attributeHit: { choose: ["str", "dex", "wis"], amount: 1 } });
		await waitFor(() => foe.statuses.has("atemi") && foe.system.attributes.str.value === str - 1, { message: "Str down 1" });
		fillNext({ choice: "str" });
		await attributeHit(foe, { name: "Atemi", attacker: "Smoke", attributeHit: { choose: ["str", "dex", "wis"], amount: 1 } });
		await waitFor(() => foe.system.attributes.str.value === str - 2, { message: "Str down 2" });
	});
});
