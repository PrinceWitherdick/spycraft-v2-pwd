/**
 * M44's attacks, Defense and damage (combatB): an attack rolled twice whose hit raises the attacker's count, an
 * unactivated threat's maximum damage and the flat-footed it leaves, damage turned to subdual and collision damage cut
 * a die as it's applied, and a Dex bonus to Defense kept while flat-footed.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { addStatus } from "../../module/actions/conditions.js";
import { applyDamage } from "../../module/actions/damage.js";
import { cardState } from "../../module/chat/check-card.js";
import { describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
import {
	PISTOL, agentWithGear, clickCard, everyDie, fight, fillNext, flagOf, newMessage, pause, releaseTargets, setDc, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/**
 * Give an actor a homemade feat carrying some rules, and wait for them to reach it.
 * @param {Actor} actor
 * @param {object[]} rules
 * @param {(actor: Actor) => unknown} ready
 */
async function ruleFeat(actor, rules, ready) {
	await actor.createEmbeddedDocuments("Item", [{ name: "Smoke Knack", type: "feat", system: { rules } }]);
	await waitFor(() => ready(actor), { message: "the feat's rules" });
}

/**
 * An agent beside a special NPC on a scene, the NPC targeted, in a started fight on the agent's turn.
 * @param {Actor} agent
 */
async function faceOff(agent) {
	releaseTargets();
	const npc = await makeActor("npc", { system: { category: "special" } });
	await viewScene([{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: npc, x: 3, y: 2, disposition: HOSTILE }]);
	await tokensDrawn(agent, npc);
	await pause(250);
	const combat = await fight([tokenOf(agent), tokenOf(npc)], [20, 10]);
	await combat.startCombat();
	tokenOf(npc).setTarget(true, { releaseOthers: true });
	return { npc, combat, combatant: combat.combatants.find((entry) => entry.actorId === agent.id) };
}

describe("m44 attacks, Defense and damage", () => {
	it("rolls twice against a vulnerable target, and a handgun hit raises the count (Million Dollar Skill, Gunplay, p82, p85)", async () => {
		const agent = await agentWithGear([PISTOL]);
		await ruleFeat(agent, [
			{ id: "twice", kind: "effect", key: "attackTwice", value: true, when: { targetVulnerable: true } },
			{ id: "count", kind: "effect", key: "hitInitiative", value: 2, when: { weapon: { proficiency: "handgun" } } }
		], (actor) => actor.system.rules.some((rule) => rule.key === "hitInitiative"));
		const { npc, combatant } = await faceOff(agent);
		await addStatus(npc, "flatFooted");
		await waitFor(() => npc.system.conditionEffects?.vulnerable, { message: "the NPC vulnerable" });
		const pistol = agent.items.getName(PISTOL);
		const count = game.messages.size;
		stage("the attack");
		fillNext({});
		await withDice(everyDie(15), () => rollAttack(agent, { weapon: pistol.id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		// Two d20s, the better kept, and the card names both (rolledTwice, as a check's).
		expect(cardState(card).rolledTwice, "both rolls recorded").toBeTruthy();
		expect(cardState(card).rolledTwice.kept).toBe(15);
		expect(cardState(card).natural).toBe(15);
		await setDc(card, 1);
		stage("the count");
		const gain = () => Object.values(combatant.system.pending ?? {}).flat().find((entry) => entry.event === "other" && entry.value === 2);
		await waitFor(gain, { message: "Gunplay's +2 pending" });
	});

	it("an unactivated threat deals the fist's die at its highest and leaves the target flat-footed (Cheap Shot, p68)", async () => {
		const agent = await agentWithGear([]);
		await ruleFeat(agent, [
			{ id: "max", kind: "effect", key: "threatMaxDamage", value: true, when: { weapon: { kind: "unarmed" } } },
			{ id: "flat", kind: "onHit", on: "unactivated", status: "flatFooted", text: "Flat-footed", when: { weapon: { kind: "unarmed" } } }
		], (actor) => actor.system.rules.some((rule) => rule.key === "threatMaxDamage"));
		const { npc } = await faceOff(agent);
		let count = game.messages.size;
		stage("the attack");
		fillNext({});
		await withDice(everyDie(20), () => rollAttack(agent));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(cardState(card).attack.damage.maxFormula, "a maximized formula").toBeTruthy();
		await setDc(card, 1);
		count = game.messages.size;
		await clickCard(card, "[data-check-action=damage]");
		const damageCard = await newMessage(count, (message) => flagOf(message, "damage"), "the damage card");
		const damage = flagOf(damageCard, "damage");
		expect(damage.formula, "the die maximized").toBe(cardState(card).attack.damage.maxFormula);
		expect(damage.onHit.map((rule) => rule.status)).toEqual(["flatFooted"]);
		stage("applying it");
		await clickCard(damageCard, "[data-damage-action=apply]");
		// The card hits the token's actor, which an unlinked token keeps apart from the world's.
		await waitFor(() => tokenOf(npc).actor.statuses.has("flatFooted"), { message: "the target flat-footed" });
	});

	it("turns half the damage to subdual, and cuts collision damage a die (Juggernaut, Fall Guy, p68, p83)", async () => {
		const agent = await agentWithGear([]);
		await ruleFeat(agent, [
			{ id: "jugg", kind: "effect", key: "lethalToSubdual", value: true },
			{ id: "fall", kind: "effect", key: "collisionCut", value: 2 }
		], (actor) => actor.system.featEffects?.lethalToSubdual && actor.system.featEffects?.collisionCut === 2);
		// Whatever gets past the agent's DR splits, half (rounded down) to subdual.
		const split = (vitality, subdual) => ({ lost: vitality - agent.system.vitality.value, subdual: agent.system.subdual - subdual });
		let before = { vitality: agent.system.vitality.value, subdual: agent.system.subdual };
		await applyDamage(agent, { amounts: [10], types: ["lethal"], reason: "smoke" });
		await waitFor(() => agent.system.subdual > before.subdual, { message: "subdual taken" });
		let taken = split(before.vitality, before.subdual);
		expect(taken.subdual, `half of ${taken.lost + taken.subdual}`).toBe(Math.floor((taken.lost + taken.subdual) / 2));
		expect(taken.lost + taken.subdual).toBeGreaterThan(4);
		// 3 dice for 12 lose 2 each: 6 at most get through.
		before = { vitality: agent.system.vitality.value, subdual: agent.system.subdual };
		await applyDamage(agent, { amounts: [12], types: ["collision"], dice: 3, reason: "smoke" });
		await waitFor(() => agent.system.subdual > before.subdual, { message: "subdual taken" });
		taken = split(before.vitality, before.subdual);
		expect(taken.lost + taken.subdual, "the dice cut").toBeLessThan(7);
	});

	it("keeps the Dex bonus to Defense while flat-footed, not while held (Uncanny Dodge, p86)", async () => {
		const agent = await agentWithGear([]);
		await ruleFeat(agent, [{ id: "keep", kind: "effect", key: "keepDex", value: true }], (actor) => actor.system.featEffects?.keepDex);
		const defense = agent.system.defense.total;
		const dex = agent.system.defense.mod;
		expect(dex, "a Dex bonus to keep").toBeGreaterThan(0);
		await addStatus(agent, "flatFooted");
		await waitFor(() => agent.system.conditionEffects?.vulnerable, { message: "flat-footed" });
		expect(agent.system.defense.total, "the Dex bonus kept").toBe(defense);
		await addStatus(agent, "held");
		await waitFor(() => agent.system.defense.total === defense - dex, { message: `held loses it (${agent.system.defense.total})` });
	});
});
