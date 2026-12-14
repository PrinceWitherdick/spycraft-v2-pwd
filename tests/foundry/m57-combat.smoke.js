/**
 * M57: combat follow-ups. Impale's damage for beating Defense (p182), resisted sneak attack damage (p190), Wolf Pack
 * Mastery's and Equilibrium Supremacy's flanking (p178, p196), an animal's limited actions (p447), and a diving
 * hardsuit's Strength and Dexterity, and its thrusters' underwater Speed and weight (p286).
 */
import { rollAttack, targetSituation } from "../../module/actions/attack.js";
import { startManeuver } from "../../module/actions/maneuvers.js";
import { addStatus } from "../../module/actions/conditions.js";
import { cardState } from "../../module/chat/check-card.js";
import { postDamageCard } from "../../module/chat/damage-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import {
	agentWithGear, attackFromSheet, PISTOL, cardElement, clickCard, everyDie, fillNext, loc, newMessage, pause, releaseTargets, rollGcCheck, tokenOf, tokensDrawn,
	viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/** A feat of the test's own, carrying these rules. */
const ownFeat = (actor, name, rules) => actor.createEmbeddedDocuments("Item", [{ name, type: "feat", system: { rules, waived: true } }]);

const damageFlag = (message) => message.flags?.[SYSTEM_ID]?.damage ?? null;

describe("M57 combat follow-ups", () => {
	it("a damagePerMargin rule adds 1 damage for every 2 points the attack beats Defense by (Impale, p182)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const npc = await makeActor("npc", { system: { category: "special" } });
		await ownFeat(agent, "Smoke Impale", [{ id: "impale", kind: "effect", key: "damagePerMargin", value: 2 }]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "damagePerMargin"), { message: "the rule" });
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: npc, x: 6, y: 5 }]);
		await tokensDrawn(agent, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		fillNext({});
		await withDice(everyDie(19), () => rollAttack(agent));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		const state = cardState(card);
		const margin = cardOutcome(state).result - state.dc;
		expect(margin >= 2, `margin ${margin}`).toBe(true);
		stage("the damage");
		const before = game.messages.size;
		await withDice(everyDie(1, 4), () => clickCard(card, "[data-check-action=damage]"));
		const damage = await newMessage(before, damageFlag, "the damage card");
		expect(damageFlag(damage).formula.endsWith(`+ ${Math.floor(margin / 2)}`), damageFlag(damage).formula).toBe(true);
	});

	it("a target's sneak attack resistance takes its share off each hit (Vital Points Basics, p190)", async () => {
		const agent = await makeActor("agent");
		const npc = await makeActor("npc", { system: { category: "special" } });
		await ownFeat(npc, "Smoke Vital Points", [{ id: "sneak", kind: "effect", key: "sneakResistance", value: 6 }]);
		await waitFor(() => npc.system.featEffects?.sneakResistance === 6, { message: "the resistance" });
		const vitality = npc.system.vitality.value;
		const count = game.messages.size;
		await postDamageCard(agent, {
			attacker: agent.uuid, attackerName: agent.name, target: npc.uuid, targetName: npc.name, formula: "1d6 + 2d6[sneak]",
			hits: [{ total: 10, boosted: false, sneak: 7 }], types: ["lethal"], against: "melee", sneak: true
		});
		const card = await newMessage(count, damageFlag, "the damage card");
		await clickCard(card, "[data-damage-action=apply]");
		// 10 less the 6 of its 7 sneak damage resisted: 4, on top of the sneak attack's 1 stress.
		await waitFor(() => npc.system.vitality.value === vitality - 4, { message: `vitality ${npc.system.vitality.value} of ${vitality}` });
	});

	it("sneak attack dice are kept apart on the damage card, for the target's resistance (p341)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const npc = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: npc, x: 6, y: 5 }]);
		await tokensDrawn(agent, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		fillNext({ sneak: "2" });
		await withDice(everyDie(19), () => rollAttack(agent));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		const before = game.messages.size;
		await withDice(everyDie(3, 6), () => clickCard(card, "[data-check-action=damage]"));
		const damage = await newMessage(before, damageFlag, "the damage card");
		expect(damageFlag(damage).formula.includes("2d6[sneak]"), damageFlag(damage).formula).toBe(true);
		const [hit] = damageFlag(damage).hits;
		expect(hit.sneak > 0 && hit.sneak <= hit.total, JSON.stringify(hit)).toBe(true);
	});

	it("a flamethrower's hit offers to burn the others in its target's square (p315)", async () => {
		releaseTargets();
		const agent = await agentWithGear(["U.S. Arsenal M2A1"]);
		const npc = await makeActor("npc", { system: { category: "special" } });
		const other = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 3, y: 5 }, { actor: npc, x: 5, y: 5, disposition: HOSTILE }, { actor: other, x: 5, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(agent, npc, other);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const weapon = agent.items.find((item) => item.name === "U.S. Arsenal M2A1");
		const card = await withDice(everyDie(19), () => attackFromSheet(agent, weapon, {}));
		const before = game.messages.size;
		await clickCard(card, "[data-check-action=damage]");
		const damage = await newMessage(before, damageFlag, "the damage card");
		expect(damageFlag(damage).square).toBe(true);
		await clickCard(damage, "[data-damage-action=apply]");
		await waitFor(() => damageFlag(game.messages.get(damage.id)).applied.length === 1, { message: "the target hit" });
		// The second NPC's token isn't linked, so the hit lands on the token's own actor.
		const burned = tokenOf(other).actor;
		const vitality = burned.system.vitality.value;
		await clickCard(game.messages.get(damage.id), "[data-damage-action=square]");
		await waitFor(() => damageFlag(game.messages.get(damage.id)).applied.some((entry) => entry.uuid === burned.uuid), {
			message: `the other in the square (${damageFlag(game.messages.get(damage.id)).applied.map((entry) => entry.name)})`
		});
		await waitFor(() => burned.system.vitality.value < vitality, { message: "the other burned" });
		// The card re-renders after the state lands.
		await waitFor(() => !cardElement(game.messages.get(damage.id))?.querySelector("[data-damage-action=square]"), { message: "the square button gone" });
	});

	it("a splash weapon's hit catches the characters next to its target: Reflex DC 15 or half (SPL; F-063)", async () => {
		releaseTargets();
		const agent = await agentWithGear();
		const target = await makeActor("npc", { system: { category: "special" } });
		const beside = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 2, y: 5 }, { actor: target, x: 5, y: 5, disposition: HOSTILE }, { actor: beside, x: 6, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(agent, target, beside);
		tokenOf(target).setTarget(true, { releaseOthers: true });
		const weapon = agent.items.find((item) => item.name === PISTOL);
		await weapon.update({ "system.qualities": "SPL" });
		const card = await withDice(everyDie(19), () => attackFromSheet(agent, weapon, {}));
		const before = game.messages.size;
		await withDice(everyDie(6, 6), () => clickCard(card, "[data-check-action=damage]"));
		const damage = await newMessage(before, damageFlag, "the damage card");
		expect(damageFlag(damage).splash).toBe(true);
		await clickCard(damage, "[data-damage-action=apply]");
		await waitFor(() => damageFlag(game.messages.get(damage.id)).applied.length === 1, { message: "the target hit" });
		const caught = tokenOf(beside).actor;
		const vitality = caught.system.vitality.value;
		// The one beside fails the save on a natural 1.
		await withDice(everyDie(1), () => clickCard(game.messages.get(damage.id), "[data-damage-action=splash]"));
		await waitFor(() => caught.system.vitality.value < vitality, { message: "the one beside splashed" });
		const total = damageFlag(game.messages.get(damage.id)).hits.reduce((sum, hit) => sum + hit.total, 0);
		expect(vitality - caught.system.vitality.value, "half, rounded down").toBeLessThanOrEqual(Math.floor(total / 2));
		await waitFor(() => !cardElement(game.messages.get(damage.id))?.querySelector("[data-damage-action=splash]"), { message: "the splash button gone" });
	});

	it("Wolf Pack Mastery flanks an adjacent opponent a teammate is adjacent to; Equilibrium Supremacy one alone in its square (p178, p196)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const ally = await makeActor("agent");
		const npc = await makeActor("npc", { system: { category: "special" } });
		// Equilibrium Supremacy's pair shares a square well away from the others, on the same map.
		const lone = await makeActor("agent");
		const far = await makeActor("npc", { system: { category: "special" } });
		await viewScene([
			{ actor: agent, x: 4, y: 4, disposition: FRIENDLY },
			// Beside the NPC, but not opposite the agent.
			{ actor: ally, x: 5, y: 5, disposition: FRIENDLY },
			{ actor: npc, x: 5, y: 4, disposition: HOSTILE },
			{ actor: lone, x: 15, y: 15, disposition: FRIENDLY },
			{ actor: far, x: 15, y: 15, disposition: HOSTILE }
		]);
		await tokensDrawn(agent, ally, npc, lone, far);
		const target = { token: tokenOf(npc), actor: npc };
		const flanks = () => targetSituation(agent, target, tokenOf(agent)).flanksWith({ melee: true, reach: 5 });
		expect(flanks(), "no feat").toBe(false);
		await ownFeat(agent, "Smoke Wolf Pack", [{ id: "flank", kind: "effect", key: "flankAdjacent", value: true }]);
		await waitFor(() => agent.system.featEffects?.flankAdjacent, { message: "the feat's effect" });
		expect(flanks(), "Wolf Pack Mastery").toBe(true);

		stage("sharing the NPC's square");
		await ownFeat(lone, "Smoke Equilibrium", [{ id: "flank", kind: "effect", key: "flankSharedSquare", value: true }]);
		await waitFor(() => lone.system.featEffects?.flankSharedSquare, { message: "the feat's effect" });
		expect(targetSituation(lone, { token: tokenOf(far), actor: far }, tokenOf(lone)).flanksWith({ melee: true, reach: 5 })).toBe(true);
	});

	it("an animal can't Feint (p447)", async () => {
		releaseTargets();
		const dog = await makeActor("npc", { name: "Smoke Dog", system: { category: "animal" } });
		const agent = await makeActor("agent");
		await viewScene([{ actor: dog, x: 4, y: 4 }, { actor: agent, x: 5, y: 4 }]);
		await tokensDrawn(dog, agent);
		tokenOf(agent).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		await startManeuver(dog, "feint");
		await pause(300);
		expect(messagesSince(count).some((message) => message.flags?.[SYSTEM_ID]?.contest)).toBe(false);
	});

	it("a worn diving hardsuit puts Strength 16 and Dexterity 8 in place of the wearer's (p286)", async () => {
		const agent = await makeActor("agent");
		const [suit] = await giveItems(agent, "armor", ["Diving hardsuit (sealed)"]);
		await agent.items.get(suit.id).update({ "system.worn": true });
		await waitFor(() => agent.system.attributes.str.value === 16 && agent.system.attributes.dex.value === 8, {
			message: `Str ${agent.system.attributes.str.value}, Dex ${agent.system.attributes.dex.value}`
		});
	});

	it("underwater, a worn diving hardsuit's thrusters give 15 ft. of Speed with no Swim check, and it counts 8 lbs. (p286)", async () => {
		const agent = await makeActor("agent");
		const [suit] = await giveItems(agent, "armor", ["Diving hardsuit (sealed)"]);
		await agent.items.get(suit.id).update({ "system.worn": true });
		await waitFor(() => agent.system.attributes.str.value === 16, { message: "the suit worn" });
		// On land its 1,140 lbs. overload the wearer (Table 4.4, p220).
		expect(agent.system.loadout.carrying.load).toBe("overloaded");
		expect(agent.system.speed).toBe(0);
		expect(agent.system.thrusterSpeed).toBe(null);
		await addStatus(agent, "underwater");
		await waitFor(() => agent.system.speed === 15, { message: `Speed ${agent.system.speed}` });
		expect(agent.system.loadout.carrying.weight).toBe(8);
		expect(agent.system.loadout.carrying.load).toBe("light");
		expect(agent.system.thrusterSpeed).toBe(15);
		// A Swim check's card says the thrusters move the wearer with no check needed.
		const card = await rollGcCheck(agent, "athletics", "swim", { values: { dc: 10 } });
		expect(cardState(card)?.reason ?? "").toContain(loc("spycraft.swim.thrusters", { name: agent.name, feet: 15 }));
		await agent.toggleStatusEffect("underwater", { active: false });
		await waitFor(() => agent.system.speed === 0, { message: `Speed ${agent.system.speed} out of the water` });
		expect(agent.system.loadout.carrying.weight).toBe(1140);
	});
});
