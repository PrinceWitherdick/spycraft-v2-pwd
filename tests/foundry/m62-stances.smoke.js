/**
 * M62: stances and tricks, second pass. Pushes (p180, p190), shifts after an attack (p181), a hit's dodge for 1 full
 * round (p189), an adjacent miss's cost to the count (p180), what ends a stance (p178, p185), Power Stance's count
 * (p180), Mobile Defense (p177), Ready Stance's −2 to the round's end (p187), and the reactions that make a free Bull
 * Rush or turn a missed attack's damage back (p187, p190).
 */
import { rollAttack } from "../../module/actions/attack.js";
import { addStatus } from "../../module/actions/conditions.js";
import { enterStance, forceHitSaves, useFeatAction } from "../../module/actions/feat-rules.js";
import { roundDodge } from "../../module/actions/stance-moves.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import {
	agentWithGear, attackFromSheet, clickCard, everyDie, fight, fillNext, giveFeats, newMessage, PISTOL, releaseTargets, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/** A feat of the test's own, carrying these rules. */
const ownFeat = (actor, name, rules) => actor.createEmbeddedDocuments("Item", [{ name, type: "feat", system: { rules, waived: true } }]);

const damageFlag = (message) => message.flags?.[SYSTEM_ID]?.damage ?? null;
const isAttack = (message) => cardState(message)?.attack;

/** The square a token stands in. */
const squareOf = (actor) => {
	const token = tokenOf(actor).document;
	return { x: Math.round(token.x / canvas.scene.grid.size), y: Math.round(token.y / canvas.scene.grid.size) };
};

/** An agent beside a special NPC (the agent at 5,5, the NPC at 6,5), the NPC targeted, in a started combat if asked. */
async function face({ combat = false, more = [], agent = null } = {}) {
	releaseTargets();
	const self = agent ?? await makeActor("agent");
	const npc = await makeActor("npc", { system: { category: "special" } });
	const others = await Promise.all(more.map(() => makeActor("npc", { system: { category: "special" } })));
	await viewScene([
		{ actor: self, x: 5, y: 5, disposition: FRIENDLY },
		{ actor: npc, x: 6, y: 5, disposition: HOSTILE },
		...others.map((actor, index) => ({ actor, ...more[index], disposition: HOSTILE }))
	]);
	await tokensDrawn(self, npc, ...others);
	tokenOf(npc).setTarget(true, { releaseOthers: true });
	let fightOn = null;
	if (combat) {
		fightOn = await fight([tokenOf(self), tokenOf(npc), ...others.map(tokenOf)], [20, 10, ...others.map(() => 5)]);
		await fightOn.startCombat();
	}
	return { agent: self, npc, others, combat: fightOn, combatant: fightOn?.combatants.find((entry) => entry.actorId === self.id) ?? null };
}

/** An unarmed attack by the agent at a set natural roll, and its card. */
async function attack(agent, natural, values = {}) {
	const count = game.messages.size;
	fillNext(values);
	await withDice(everyDie(natural), () => rollAttack(agent));
	return newMessage(count, isAttack, "the attack card");
}

describe("M62 stances and tricks", () => {
	it("Palm Strike's hit pushes the target 5 ft. once the damage is applied (p190)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Spirit Basics"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "palmStrike"), { message: "the trick" });
		const { npc } = await face({ agent });
		const card = await attack(agent, 19, { action: "standardAttack", trick: "palmStrike" });
		expect(cardOutcome(cardState(card)).success).toBe(true);
		expect(cardState(card).attack.damage.onHit.some((entry) => entry.push === 5), "the push carried").toBe(true);
		const before = game.messages.size;
		await clickCard(card, "[data-check-action=damage]");
		const damage = await newMessage(before, damageFlag, "the damage card");
		await clickCard(damage, "[data-damage-action=apply]");
		await waitFor(() => squareOf(npc).x === 7, { message: `the push (at ${JSON.stringify(squareOf(npc))})` });
		expect(squareOf(npc).y).toBe(5);
		// The card records the hit once everything it set off is done.
		await waitFor(() => damageFlag(game.messages.get(damage.id)).applied.length === 1, { message: "the hit recorded" });
	});

	it("a push into a taken square deals 1d4 subdual instead (p180)", async () => {
		const { agent, npc } = await face({ more: [{ x: 7, y: 5 }] });
		const count = game.messages.size;
		await forceHitSaves(npc, [{ name: "Smoke Push", text: "push", push: 5 }], 3, agent.uuid);
		await newMessage(count, (message) => message.content.includes("can't be pushed back"), "the blocked push's note");
		expect(squareOf(npc).x).toBe(6);
	});

	it("a far-side shift moves the attacker across the target, as a move the system makes (Sword Basics, p181)", async () => {
		const agent = await makeActor("agent");
		await ownFeat(agent, "Smoke Sweep", [{ id: "sweep", kind: "reaction", trigger: "hit", attack: false, shift: "farSide", text: "Sweep across" }]);
		await waitFor(() => agent.system.rules.some((rule) => rule.shift === "farSide"), { message: "the reaction" });
		await face({ agent });
		const card = await attack(agent, 19, { action: "standardAttack" });
		await clickCard(card, "[data-card-extra^=reaction]");
		await waitFor(() => squareOf(agent).x === 7, { message: `the shift (at ${JSON.stringify(squareOf(agent))})` });
	});

	it("a hit's dodge counts against the target for 1 full round (Sway, p189)", async () => {
		const agent = await makeActor("agent");
		await ownFeat(agent, "Smoke Sway", [{ id: "sway", kind: "effect", key: "hitDodge", value: { value: 1, against: "target" } }]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "hitDodge"), { message: "the effect" });
		const { npc, combatant } = await face({ combat: true, agent });
		const card = await attack(agent, 19, { action: "standardAttack" });
		expect(cardState(card).attack.hitDodge).toEqual({ value: 1, against: "target" });
		await waitFor(() => combatant.system.dodges.length === 1, { message: "the dodge entry" });
		// The NPC's token isn't linked: the attack, and the NPC's own attacks, are its token's actor's.
		expect(roundDodge(agent, tokenOf(npc).actor)).toBe(1);
		expect(roundDodge(agent, agent)).toBe(0);
	});

	it("an adjacent opponent's miss costs them 2 on the count against Dueling Mastery (p180)", async () => {
		const { agent, npc, combatant } = await face({ combat: true });
		await ownFeat(npc, "Smoke Dueling Mastery", [{ id: "missed", kind: "effect", key: "missedInitiative", value: -2 }]);
		await waitFor(() => npc.system.featEffects?.missedInitiative === -2, { message: "the effect" });
		const card = await attack(agent, 2, { action: "standardAttack" });
		expect(cardOutcome(cardState(card)).success).toBe(false);
		expect(cardState(card).attack.target.adjacent).toBe(true);
		await waitFor(() => combatant.system.pendingEntries.some((entry) => entry.value === -2 && entry.label === "Smoke Dueling Mastery"), {
			message: `the count's −2 (${JSON.stringify(combatant.system.pending)})`
		});
	});

	it("a firearm attack ends an unarmed stance; flat-footed doesn't, prone does (p178, p185)", async () => {
		const agent = await agentWithGear([PISTOL]);
		await giveFeats(agent, ["Boxing Basics"]);
		const stance = await waitFor(() => agent.system.rules.find((rule) => rule.kind === "stance"), { message: "the stance" });
		await face({ agent });
		await enterStance(agent, stance.ref);
		await waitFor(() => agent.system.stance === stance.ref, { message: "the stance taken" });
		await addStatus(agent, "flatFooted");
		expect(agent.system.stance, "flat-footed keeps it").toBe(stance.ref);
		stage("the pistol");
		const pistol = agent.items.find((item) => item.name === PISTOL);
		await withDice(everyDie(10), () => attackFromSheet(agent, pistol, {}));
		await waitFor(() => agent.system.stance === "", { message: "the stance ended by the firearm" });
		stage("prone");
		await enterStance(agent, stance.ref);
		await waitFor(() => agent.system.stance === stance.ref, { message: "the stance taken again" });
		await addStatus(agent, "prone");
		await waitFor(() => agent.system.stance === "", { message: "the stance ended by prone" });
	});

	it("Power Stance puts the Strength score on the count as it's entered (p180)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Great Sword Basics"]);
		const stance = await waitFor(() => agent.system.rules.find((rule) => rule.kind === "stance"), { message: "the stance" });
		const { combatant } = await face({ combat: true, agent });
		await enterStance(agent, stance.ref);
		const str = agent.system.attributes.str.value;
		await waitFor(() => combatant.system.pendingEntries.some((entry) => entry.value === str && entry.label === "Power Stance"), {
			message: `the count's +${str} (${JSON.stringify(combatant.system.pending)})`
		});
	});

	it("Closed Stance shares an opponent's square, and Prone Stance turns sprawled into prone, only while held (p186, p190)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Boxing Basics", "Submission Basics"]);
		const stances = await waitFor(() => {
			const found = agent.system.rules.filter((rule) => rule.kind === "stance");
			return found.length >= 2 ? found : null;
		}, { message: "the stances" });
		const stanceOf = (key) => stances.find((rule) => rule.key === key);
		expect(agent.system.featEffects.shareOpponentSquare).toBeFalsy();
		await enterStance(agent, stanceOf("closedStance").ref);
		await waitFor(() => agent.system.featEffects?.shareOpponentSquare, { message: "Closed Stance's square" });
		stage("Prone Stance");
		await enterStance(agent, stanceOf("proneStance").ref);
		await waitFor(() => agent.system.featEffects?.sprawlProne, { message: "Prone Stance's swap" });
		expect(agent.system.featEffects.shareOpponentSquare).toBeFalsy();
		await addStatus(agent, "sprawled");
		await waitFor(() => agent.statuses.has("prone"), { message: "prone in place of sprawled" });
		expect(agent.statuses.has("sprawled")).toBe(false);
	});

	it("Mobile Defense takes 2 off the count for +2 dodge for 1 full round (p177)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Mobile Defense"]);
		const action = await waitFor(() => agent.system.rules.find((rule) => rule.key === "mobileDefense"), { message: "the action" });
		const { npc, combatant } = await face({ combat: true, agent });
		// It goes with a Standard Move or Run (F-141): a 10-ft. step back first.
		await tokenOf(agent).document.update({ x: 300 });
		await waitFor(() => combatant.system.moveKind === "half", { message: "the Standard Move" });
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		await waitFor(() => roundDodge(agent, npc) === 2, { message: "the dodge" });
		await waitFor(() => combatant.system.pendingEntries.some((entry) => entry.value === -2), { message: "the count's −2" });
	});

	it("Ready Stance's −2 with attacks ends with the round (p187)", async () => {
		const { npc, combat } = await face({ combat: true });
		// The combatant is the NPC's token, whose actor isn't linked.
		const fighter = tokenOf(npc).actor;
		await addStatus(fighter, "readyStanceHit");
		await waitFor(() => fighter.statuses.has("readyStanceHit"), { message: "the status" });
		await combat.nextRound();
		await waitFor(() => !fighter.statuses.has("readyStanceHit"), { message: "the status gone at the round's end" });
	});

	it("Hand of God turns a missed attack's damage on the attacker (p190)", async () => {
		const { agent, npc } = await face();
		await ownFeat(agent, "Smoke Hand of God", [{
			id: "turn", kind: "reaction", side: "target", trigger: "miss", attack: false, turnDamage: true, when: { status: "totalDefense" }, text: "Turn it back"
		}]);
		await addStatus(agent, "totalDefense");
		tokenOf(agent).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		fillNext({ action: "standardAttack" });
		await withDice(everyDie(2), () => rollAttack(npc));
		const card = await newMessage(count, isAttack, "the NPC's attack card");
		expect(cardOutcome(cardState(card)).success).toBe(false);
		const before = game.messages.size;
		await clickCard(card, "[data-card-extra^=reaction]");
		const damage = await newMessage(before, damageFlag, "the turned damage card");
		expect(damageFlag(damage).target).toBe(npc.uuid);
		expect(damageFlag(damage).attacker).toBe(agent.uuid);
	});

	it("Thrust Kick's Bull Rush takes no action (p187)", async () => {
		const agent = await makeActor("agent");
		await ownFeat(agent, "Smoke Thrust Kick", [{ id: "rush", kind: "reaction", trigger: "hit", attack: false, maneuver: "bullRush", text: "Bull Rush them" }]);
		await waitFor(() => agent.system.rules.some((rule) => rule.maneuver === "bullRush"), { message: "the reaction" });
		const { combatant } = await face({ combat: true, agent });
		const card = await attack(agent, 19, { action: "standardAttack" });
		await waitFor(() => combatant.system.spent === 1, { message: `the attack's half action (${combatant.system.spent})` });
		const before = game.messages.size;
		await clickCard(card, "[data-card-extra^=reaction]");
		await waitFor(() => messagesSince(before).some((message) => message.flags?.[SYSTEM_ID]?.contest?.maneuver === "bullRush"), { message: "the Bull Rush contest" });
		expect(combatant.system.spent, "no more time spent").toBe(1);
	});
});
