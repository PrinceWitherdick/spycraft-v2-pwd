/**
 * What social checks, morale and crowds do (M27): dispositions shifted for as long as the book says, the
 * opposing check rolled from the card, bribe minimums, Harassment's stress, Morale effects and Rally,
 * recruiting an NPC into a fight, and crowds (p102–171, p459–460).
 */
import { previewCheck, rollSkillCheck } from "../../module/actions/check.js";
import { moraleSelected, moraleSetup } from "../../module/actions/morale.js";
import { passTimeFor } from "../../module/actions/rest.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, sceneWithTokens, waitFor } from "./harness.js";
import {
	applyResult, cardWith, clickCard, fight, fillNext, linked, loc, newMessage, rollGcCheck, setDc, tokenOf, tokensDrawn,
	withDice
} from "./helpers.js";

/** An agent with $2,500 on hand for bribes (p219), and an NPC on a scene, the NPC targeted. */
async function agentAndMark(npcData = {}) {
	const agent = await makeActor("agent", { ...linked, system: { wealth: { spendingCash: 5 } } });
	const npc = await makeActor("npc", { name: "Smoke Mark", ...linked, ...npcData });
	await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: npc, x: 3, y: 2 }]);
	await tokensDrawn(agent, npc);
	tokenOf(npc).setTarget(true, { releaseOthers: true });
	return { agent, npc };
}

describe("social", () => {
	it("a quick Influence check wins a grade until the scene ends (p134)", async () => {
		const { agent, npc } = await agentAndMark();
		const card = await rollGcCheck(agent, "impress", "influence", { more: [{ choice: "quick" }] });
		const { kind, social, pace } = cardState(card).apply;
		expect(`${kind} ${social} ${pace}`).toBe("social influence quick");
		expect(cardState(card).oppose.check).toBe("resolve.resistImpress");
		await setDc(card, 1);
		await applyResult(card);
		await waitFor(() => npc.system.dispositionToward(agent.id) === "intrigued", { message: "Intrigued" });
		await endScene();
		await waitFor(() => npc.system.dispositionToward(agent.id) === "neutral", { message: "Neutral again" });
	});

	it("a quick Domination leaves the target a grade worse once the scene ends (p137)", async () => {
		const { agent, npc } = await agentAndMark();
		const card = await rollGcCheck(agent, "intimidate", "domination", { more: [{ choice: "quick" }] });
		await setDc(card, 1);
		await applyResult(card);
		await waitFor(() => npc.system.dispositionToward(agent.id) === "intrigued", { message: "Intrigued for the scene" });
		await endScene();
		await waitFor(() => npc.system.dispositionToward(agent.id) === "aloof", { message: "Aloof for good" });
	});

	it("Coercion worsens the target even when it fails, and each retry errs more (p134)", async () => {
		const { agent, npc } = await agentAndMark();
		const first = await rollGcCheck(agent, "intimidate", "coercion", { more: [{}] });
		await setDc(first, 99);
		// The once-a-mission lasting grade is offered: decline it.
		fillNext({ choice: "" });
		await applyResult(first);
		await waitFor(() => npc.system.dispositionToward(agent.id) === "aloof", { message: "Aloof for the scene" });
		await waitFor(() => agent.getFlag(SYSTEM_ID, "social")?.[npc.uuid.replaceAll(".", "_")]?.fails?.coercion === 1, { message: "the failure kept" });
		const second = await rollGcCheck(agent, "intimidate", "coercion", { more: [{}] });
		expect(cardState(second).error).toBe(cardState(first).error + 2);
	});

	it("the GC rolls a Deception's opposing check from the card, which sets the DC (p121)", async () => {
		const { agent } = await agentAndMark();
		const card = await rollGcCheck(agent, "bluff", "deception", { more: [{}] });
		expect(cardState(card).dc).toBe(null);
		const count = game.messages.size;
		await clickCard(card, "[data-card-extra=oppose]");
		const opposing = await newMessage(count, (message) => cardState(message)?.check === "detectLie", "the Detect Lie check");
		await waitFor(() => cardState(game.messages.get(card.id))?.dc != null, { message: "the DC set" });
		const theirs = cardOutcome(cardState(opposing));
		expect(cardState(game.messages.get(card.id)).dc - theirs.result).toBeLessThan(2);
	});

	it("a bribe needs its minimum, cuts the DC for more, and costs more after a failure (p123)", async () => {
		const { agent, npc } = await agentAndMark({ system: { threatLevel: 4 } });
		const minimum = 50 * npc.system.careerLevel;
		const card = await rollGcCheck(agent, "bureaucracy", "bribe", { more: [{ dc: 20, offer: minimum * 2 }] });
		expect(cardState(card).dc).toBe(25);
		await setDc(card, 99);
		await applyResult(card);
		await waitFor(() => agent.getFlag(SYSTEM_ID, "social")?.[npc.uuid.replaceAll(".", "_")]?.bribe === 5, { message: "the minimum ×5" });
		// The report posts after the flag is written, so wait for it before counting.
		await cardWith(loc("spycraft.social.bribe.multiplied", { name: npc.name, multiplier: 5 }));
		const count = game.messages.size;
		fillNext({});
		fillNext({ dc: 20, offer: minimum * 2 });
		expect(await rollSkillCheck(agent, "bureaucracy", { check: "bribe" }), "an offer under the new minimum").toBeFalsy();
		expect(game.messages.size).toBe(count);
	});

	it("a Streetwise bribe takes longer as its DC is bought down; a Bureaucracy bribe doesn't (p123, p165)", async () => {
		const { agent, npc } = await agentAndMark({ system: { threatLevel: 4 } });
		const minimum = 50 * npc.system.careerLevel;
		// Two further minimums: 10 off the DC either way.
		const office = await rollGcCheck(agent, "bureaucracy", "bribe", { more: [{ dc: 20, offer: minimum * 3 }] });
		expect(cardState(office).dc).toBe(20);
		// At the bare minimum, the check's own full action (times the target's disposition, as any such check's is).
		const plain = await rollGcCheck(agent, "streetwise", "bribe", { more: [{ dc: 20, offer: minimum }] });
		const base = cardState(plain).time;
		expect(base.unit).toBe("full");
		expect(cardState(office).time, "Bureaucracy: money alone").toMatchObject(base);
		const street = await rollGcCheck(agent, "streetwise", "bribe", { more: [{ dc: 20, offer: minimum * 3 }] });
		expect(cardState(street).dc).toBe(20);
		expect(cardState(street).time, "Streetwise: 1 full action more for each 5").toMatchObject({ count: base.count * 3, unit: "full" });
	});

	it("Harassment deals stress that rest won't heal for 3 days (p140)", async () => {
		const agent = await makeActor("agent", linked);
		const victim = await makeActor("agent", { name: "Smoke Harassed", ...linked });
		await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: victim, x: 3, y: 2 }]);
		await tokensDrawn(agent, victim);
		tokenOf(victim).setTarget(true, { releaseOthers: true });
		const card = await rollGcCheck(agent, "manipulate", "harassment");
		await setDc(card, 1);
		await withDice([[4, 6]], async () => {
			await applyResult(card);
			await waitFor(() => victim.system.stress > 0 && victim.getFlag(SYSTEM_ID, "socialTarget")?.harassment, { message: "the stress dealt and held" });
		});
		const stress = victim.system.stress;
		expect(stress).toBe(Math.max(1, 4 + agent.system.attributes.wis.mod));
		await passTimeFor(victim, { seconds: 8 * 3600, resting: true });
		expect(victim.system.stress).toBe(stress);
	});

	it("a failed Morale check brings its effect, and the next check is harder (p150, Table 2.38)", async () => {
		const npc = await makeActor("npc", { name: "Smoke Grunt", ...linked });
		await sceneWithTokens([{ actor: npc, x: 3, y: 2 }]);
		tokenOf(npc).control({ releaseOthers: true });
		const count = game.messages.size;
		fillNext({ trigger: "outnumbered2", leader: "neutral" });
		await withDice([[10, 20]], () => moraleSelected());
		const card = await newMessage(count, (message) => cardState(message)?.apply?.kind === "morale", "the Morale card");
		expect(cardState(card).dc).toBe(20);
		await setDc(card, cardOutcome(cardState(card)).result + 12);
		// Don't buy the retreat off.
		fillNext({}, "no");
		await applyResult(card);
		await waitFor(() => npc.statuses.has("retreat") && npc.getFlag(SYSTEM_ID, "morale")?.recent === "retreat", { message: "retreating" });
		expect(moraleSetup(npc, { trigger: "outnumbered2" }).dc).toBe(25);
	});

	it("a Rally gives those it reaches a bonus Morale check (p171, Table 2.49)", async () => {
		const agent = await makeActor("agent", linked);
		const npc = await makeActor("npc", { name: "Smoke Shaken", ...linked, system: { threatLevel: 1, grades: { competence: 1 } } });
		await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: npc, x: 3, y: 2 }]);
		await tokensDrawn(agent, npc);
		await npc.toggleStatusEffect("retreat", { active: true });
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const dc = 10 + previewCheck(npc, "resolve", "morale", "wis").bonus + 5;
		const natural = Math.min(19, Math.max(2, dc - previewCheck(agent, "tactics", "rally", "cha").bonus + 1));
		const card = await rollGcCheck(agent, "tactics", "rally", { natural });
		expect(cardState(card).dc).toBe(dc);
		const count = game.messages.size;
		await applyResult(card);
		const bonus = await newMessage(count, (message) => cardState(message)?.apply?.kind === "morale", "the bonus Morale check");
		expect(cardState(bonus).apply.cap).toBe("retreat");
	});

	it("Persuasion talks an NPC into the fight at its Combat DC, once a side (p460)", async () => {
		const agent = await makeActor("agent", linked);
		const npc = await makeActor("npc", { name: "Smoke Bystander", ...linked });
		await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: npc, x: 4, y: 2 }]);
		await tokensDrawn(agent, npc);
		const combat = await fight([tokenOf(agent)]);
		await combat.startCombat();
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const card = await rollGcCheck(agent, "impress", "persuasion", { more: [{ aim: "recruit" }] });
		// Neutral's Combat DC (Table 7.14).
		expect(cardState(card).dc).toBe(30);
		await setDc(card, 1);
		await applyResult(card);
		await waitFor(() => combat.combatants.some((combatant) => combatant.actorId === npc.id), { message: "in the fight" });
		expect(tokenOf(npc).document.disposition).toBe(tokenOf(agent).document.disposition);
		fillNext({});
		fillNext({ aim: "recruit" });
		expect(await rollSkillCheck(agent, "impress", { check: "persuasion" }), "already joined").toBeFalsy();
	});

	it("a crowd has one skill bonus, and Crowd checks aimed at it err more (Table 2.7)", async () => {
		const agent = await makeActor("agent", linked);
		const one = await makeActor("npc", { name: "Smoke One", ...linked });
		const crowd = await makeActor("npc", { name: "Smoke Crowd", ...linked, system: { crowd: 60 } });
		await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: one, x: 3, y: 2 }, { actor: crowd, x: 4, y: 2 }]);
		await tokensDrawn(agent, one, crowd);
		expect(crowd.system.skills.resolve.ranks).toBe(15);
		tokenOf(one).setTarget(true, { releaseOthers: true });
		const plain = await rollGcCheck(agent, "impress", "persuasion", { more: [{}] });
		tokenOf(crowd).setTarget(true, { releaseOthers: true });
		const crowded = await rollGcCheck(agent, "impress", "persuasion", { more: [{ count: 60 }] });
		// 60 people is past Charisma × 5 too: Table 2.31's last row adds 4 more.
		expect(cardState(crowded).error - cardState(plain).error).toBe(1 + 4);
	});
});
