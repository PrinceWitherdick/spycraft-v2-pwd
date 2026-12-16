/**
 * M110: grapple tricks and chance feats. Death Grip's and Back Breaker's Coup de Grace on the opponent pinned (p190–191),
 * Breathtaking Hold's suffocation until the pin ends (p190), Sleeper Hold's save (p187), Bone Grind and Joint Lock
 * (p190), Head Butt while pinned (p187), and Lucky Break, Peculiar Dodge and Misfortune on attack cards (p192).
 *
 * The feats come from the compendium.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { startGrapple } from "../../module/actions/grapple.js";
import { ruleButtons, useFeatAction } from "../../module/actions/feat-rules.js";
import { gcDice } from "../../module/actions/action-dice.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SETTINGS } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, importFromPack, it, makeActor, sceneWithTokens, stage, waitFor } from "./harness.js";
import {
	SLOW, agentWithGear, clickCard, cardElement, everyDie, fill, fillNext, flagOf, giveFeats, linked, newMessage, releaseTargets, setDc,
	setSetting, tokenOf, tokensDrawn, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

// ---- Helpers ----

/** An agent with these feats at 5,5, and a Thug at 6,5, their tokens drawn. */
async function agentAndThug(feats) {
	stage("making the agent");
	const agent = await agentWithGear([]);
	await giveFeats(agent, feats);
	const thug = await importFromPack("npcs", "Thug");
	releaseTargets();
	await sceneWithTokens([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: thug, x: 6, y: 5, disposition: HOSTILE }], { timeout: 40_000 });
	await tokensDrawn(agent);
	const agentToken = canvas.tokens.placeables.find((token) => token.document.actorId === agent.id);
	const thugToken = canvas.tokens.placeables.find((token) => token.document.actorId === thug.id);
	await waitFor(() => thugToken.targetArrows, { message: "the Thug's token drawn" });
	return { agent, thugToken, thug: thugToken.actor, target: { token: thugToken, actor: thugToken.actor }, self: { token: agentToken, actor: agent } };
}

/** Whether a message is a check card rolled for a contest's side. */
const linkedTo = (message, contest, side) => cardState(message)?.contest?.message === contest.id && cardState(message).contest.side === side;

/** Roll a side's check from the contest card with every die on one face. */
async function roll(contest, side, face) {
	const count = game.messages.size;
	await withDice(everyDie(face), async () => {
		await clickCard(contest, `[data-contest-action=roll][data-side=${side}]`);
		await newMessage(count, (message) => linkedTo(message, contest, side), `side ${side}'s check`);
	});
}

/** Resolve a contest card and wait for it to close. */
async function resolve(contest) {
	await clickCard(contest, "[data-contest-action=resolve]");
	await waitFor(() => flagOf(game.messages.get(contest.id), "contest").over, { message: "the grapple to resolve" });
}

/** The grapple card posted since `count`. */
const grappleCard = (count) => newMessage(count, (message) => flagOf(message, "contest")?.kind === "grapple", "the grapple card");

/** Answer the next choice by the option whose label is or starts with the text. */
function chooseLabelled(text) {
	answerDialog((_dialog, element) => {
		const option = [...element.querySelectorAll("[name=choice] option")].find((entry) => entry.textContent.trim() === text || entry.textContent.startsWith(`${text} (`));
		expect(option, `an option "${text}"`).toBeTruthy();
		fill(element, { choice: option.value });
	});
}

/** A grapple check the agent wins against the Thug, taking the benefit or trick named. */
async function winHold(agent, target, choice) {
	const count = game.messages.size;
	await startGrapple(agent, { target, weapon: null, distance: 5 });
	const hold = await grappleCard(count);
	await roll(hold, "a", 15);
	await roll(hold, "b", 2);
	if (choice) chooseLabelled(choice);
	await resolve(hold);
	return hold;
}

/** Start a grapple the agent wins, and pin the Thug if asked. */
async function holdThug({ agent, target, thug }, { pin = false } = {}) {
	await winHold(agent, target, null);
	await waitFor(() => thug.statuses.has("held"), { message: "the Thug held" });
	if (!pin) return;
	await winHold(agent, target, "Pin");
	await waitFor(() => thug.statuses.has("pinned"), { message: "the Thug pinned" });
}

/**
 * Use a free-action grapple trick from its button (Sleeper Hold, Breathtaking Hold, Back Breaker; F-175): no grapple
 * check, and no benefit spent.
 * @param {Actor} agent
 * @param {string} key The trick's key.
 */
async function useFreeTrick(agent, key) {
	const rule = await waitFor(() => agent.system.rules?.find((entry) => entry.kind === "action" && entry.grappleTrick === key), { message: `the ${key} action` });
	expect(ruleButtons(agent, agent.system.rules).some((button) => button.ref === rule.ref), "its button while holding").toBe(true);
	expect(await useFeatAction(agent, rule.ref)).toBe(true);
}

const grappleOf = (actor) => actor.getFlag(SYSTEM_ID, "grapple") ?? {};
const hazardsOf = (actor) => actor.getFlag(SYSTEM_ID, "hazards") ?? {};
const isAttack = (message) => cardState(message)?.attack;

/** Click the reaction button whose label holds the text. */
async function clickReaction(card, text) {
	const button = await waitFor(() => [...(cardElement(game.messages.get(card.id))?.querySelectorAll("[data-card-extra^=reaction]") ?? [])]
		.find((entry) => entry.textContent.includes(text) && !entry.disabled), { message: `the ${text} reaction` });
	button.click();
}

/** An attack by the attacker on the user's target at a natural roll, its Defense set so the result beats it by `by`. */
async function attackBy(attacker, natural, by) {
	const count = game.messages.size;
	fillNext({ action: "standardAttack" });
	await withDice(everyDie(natural), () => rollAttack(attacker, { weapon: null }));
	const card = await newMessage(count, isAttack, "the attack card");
	const result = cardOutcome(cardState(card)).result;
	await setDc(card, result - by);
	return game.messages.get(card.id);
}

// ---- Tests ----

describe("M110 grapple tricks and chance feats", () => {
	it("Death Grip opens a Coup de Grace on the opponent pinned, which the dialog offers only then (p190)", async () => {
		const sides = await agentAndThug(["Submission Basics", "Submission Moves", "Submission Supremacy"]);
		await holdThug(sides, { pin: true });
		const seen = {};
		const count = game.messages.size;
		chooseLabelled("Death Grip");
		answerDialog((_dialog, element) => {
			seen.actions = [...element.querySelectorAll("[name=action] option")].map((option) => option.value);
			seen.action = element.querySelector("[name=action]")?.value;
			return undefined;
		});
		await winHold(sides.agent, sides.target, null);
		const coup = await newMessage(count, (message) => cardState(message)?.attack?.action === "coupDeGrace", "the Coup de Grace card");
		expect(seen.actions, "the Coup de Grace offered").toContain("coupDeGrace");
		expect(seen.action, "and picked").toBe("coupDeGrace");
		expect(cardState(coup).attack.target.uuid).toBe(sides.thug.uuid);
		// Without the trick's dialog, a pinned opponent who isn't helpless takes none.
		let offered = null;
		answerDialog((_dialog, element) => {
			offered = [...element.querySelectorAll("[name=action] option")].map((option) => option.value);
			return null;
		});
		tokenOf(sides.thug).setTarget(true, { releaseOthers: true });
		await rollAttack(sides.agent, { weapon: null });
		expect(offered?.includes("coupDeGrace") ?? false, "no Coup de Grace from the plain dialog").toBe(false);
	}, SLOW);

	it("Breathtaking Hold suffocates the opponent pinned until the pin ends, though still held, as a free action (p190; F-175)", async () => {
		const sides = await agentAndThug(["Submission Basics", "Submission Moves", "Submission Supremacy"]);
		await holdThug(sides, { pin: true });
		await useFreeTrick(sides.agent, "breathtakingHold");
		const { thug, agent } = sides;
		await waitFor(() => thug.statuses.has("holdingBreath") && hazardsOf(thug).breath?.noose === agent.uuid && hazardsOf(thug).breath?.pin, {
			message: `the suffocation (${JSON.stringify(hazardsOf(thug).breath)})`
		});
		await thug.toggleStatusEffect("pinned", { active: false });
		await waitFor(() => !hazardsOf(thug).breath?.noose && !thug.statuses.has("holdingBreath"), { message: `the suffocation over (${JSON.stringify(hazardsOf(thug).breath)})` });
		expect(thug.statuses.has("held"), "still held").toBe(true);
		expect(hazardsOf(thug).breath?.pin ?? null).toBe(null);
	}, SLOW);

	it("Back Breaker opens the Coup de Grace too, as a free action with no grapple check (p191; F-175)", async () => {
		const sides = await agentAndThug(["Wrestling Basics", "Wrestling Moves", "Wrestling Supremacy"]);
		const rule = await waitFor(() => sides.agent.system.rules?.find((entry) => entry.kind === "action" && entry.grappleTrick === "backBreaker"), { message: "the action" });
		expect(ruleButtons(sides.agent, sides.agent.system.rules).some((button) => button.ref === rule.ref), "no button while holding no one").toBe(false);
		await holdThug(sides, { pin: true });
		const count = game.messages.size;
		answerDialog(() => undefined);
		await useFreeTrick(sides.agent, "backBreaker");
		await newMessage(count, (message) => cardState(message)?.attack?.action === "coupDeGrace", "the Coup de Grace card");
	}, SLOW);

	it("Sleeper Hold forces a Fortitude save at DC 15 and keeps the run in the holder's record, as a free action (p187; F-175)", async () => {
		const sides = await agentAndThug(["Brawling Basics", "Brawling Moves", "Brawling Supremacy"]);
		await holdThug(sides);
		// Not a benefit to spend: the next won check doesn't offer it.
		let offered = null;
		answerDialog((_dialog, element) => {
			offered = [...element.querySelectorAll("[name=choice] option")].map((option) => option.textContent.trim());
			return null;
		});
		await winHold(sides.agent, sides.target, null);
		expect(offered?.some((label) => label.startsWith("Sleeper Hold")) ?? false, "not among the benefits").toBe(false);
		const count = game.messages.size;
		await useFreeTrick(sides.agent, "sleeperHold");
		const save = await newMessage(count, (message) => cardState(message)?.save, "the Fortitude save");
		expect(cardState(save).dc).toBe(15);
		expect(cardState(save).save.key ?? cardState(save).save.save ?? "fortitude").toBe("fortitude");
		expect(grappleOf(sides.agent).sleeper).toEqual({ target: sides.thug.uuid, round: null, streak: 0 });
	}, SLOW);

	it("Bone Grind takes a temporary Str point, and Joint Lock costs the opponent −4 to escape (p190)", async () => {
		const sides = await agentAndThug(["Submission Basics", "Submission Moves"]);
		const { agent, thug, target } = sides;
		await holdThug(sides);
		chooseLabelled("Bone Grind");
		fillNext({ choice: "str" });
		await winHold(agent, target, null);
		await waitFor(() => thug.system.attributeDamage?.str?.temporary === 1, { message: "the Str point" });
		await winHold(agent, target, "Joint Lock");
		await waitFor(() => grappleOf(thug).jointLockedBy?.includes(agent.uuid), { message: "the Joint Lock" });
		const count = game.messages.size;
		await startGrapple(agent, { target, weapon: null, distance: 5 });
		const next = await grappleCard(count);
		expect(flagOf(next, "contest").sides[1].modifiers.find((entry) => entry.label === "jointLock")?.value).toBe(-4);
		// The hold ends, and the lock with it.
		await thug.toggleStatusEffect("held", { active: false });
		await waitFor(() => !(grappleOf(thug).jointLockedBy ?? []).length, { message: "the lock gone" });
	}, SLOW);

	it("Head Butt while pinned deals twice the unarmed damage as flash to the grappler (p187)", async () => {
		const sides = await agentAndThug(["Brawling Basics"]);
		const { agent, thug, self } = sides;
		let count = game.messages.size;
		await startGrapple(thug, { target: self, weapon: null, distance: 5 });
		const start = await grappleCard(count);
		await roll(start, "a", 15);
		await roll(start, "b", 2);
		await resolve(start);
		await waitFor(() => agent.statuses.has("held"), { message: "the agent held" });
		await agent.toggleStatusEffect("pinned", { active: true });
		count = game.messages.size;
		await winHold(agent, sides.target, "Head Butt (pinned)");
		const damage = await newMessage(count, (message) => flagOf(message, "damage"), "the damage card");
		expect(flagOf(damage, "damage").types).toEqual(["flash"]);
		expect(flagOf(damage, "damage").target).toBe(thug.uuid);
		expect(flagOf(damage, "damage").formula).toContain("* 2");
	}, SLOW);

	it("Lucky Break turns a hit by 1 into a miss, once a scene (p192)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { actionDice: { value: 3 } } });
		await giveFeats(agent, ["Lucky Break"]);
		const npc = await makeActor("npc", { system: { category: "special" } });
		releaseTargets();
		await sceneWithTokens([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }], { timeout: 40_000 });
		await tokensDrawn(agent, npc);
		tokenOf(agent).setTarget(true, { releaseOthers: true });
		const card = await attackBy(tokenOf(npc).actor, 15, 1);
		expect(cardOutcome(cardState(card)).success).toBe(true);
		await clickReaction(card, "Lucky Break");
		await waitFor(() => cardState(game.messages.get(card.id)).attack.forcedMiss, { message: "the miss" });
		expect(cardOutcome(cardState(game.messages.get(card.id))).success).toBe(false);
		const again = await attackBy(tokenOf(npc).actor, 15, 1);
		await new Promise((done) => setTimeout(done, 400));
		const buttons = [...(cardElement(again)?.querySelectorAll("[data-card-extra^=reaction]") ?? [])].map((button) => button.textContent);
		expect(buttons.some((text) => text.includes("Lucky Break")), "once a scene").toBe(false);
	}, SLOW);

	it("Peculiar Dodge spends a die and misses on an odd roll (p192)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { actionDice: { value: 3 } } });
		await giveFeats(agent, ["Peculiar Dodge"]);
		const npc = await makeActor("npc", { system: { category: "special" } });
		releaseTargets();
		await sceneWithTokens([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }], { timeout: 40_000 });
		await tokensDrawn(agent, npc);
		tokenOf(agent).setTarget(true, { releaseOthers: true });
		const card = await attackBy(tokenOf(npc).actor, 15, 4);
		const dice = agent.system.actionDice.value;
		// The button's handler runs after the click returns, so the wait goes inside the fixed dice.
		await withDice(everyDie(3), async () => {
			await clickReaction(card, "Peculiar Dodge");
			await waitFor(() => cardState(game.messages.get(card.id)).attack.forcedMiss, { message: "the miss" });
		});
		await waitFor(() => agent.system.actionDice.value === dice - 1, { message: "the die spent" });
	}, SLOW);

	it("Misfortune gives up a threat for 1 die, and the GC discards 1 for a special NPC (p192)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { actionDice: { value: 3 } } });
		await giveFeats(agent, ["Misfortune"]);
		const npc = await makeActor("npc", { system: { category: "special" } });
		await setSetting(SETTINGS.gcActionDice, 5);
		releaseTargets();
		await sceneWithTokens([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }], { timeout: 40_000 });
		await tokensDrawn(agent, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		fillNext({ action: "standardAttack" });
		await withDice(everyDie(20), () => rollAttack(agent, { weapon: null }));
		const card = await newMessage(count, isAttack, "the attack card");
		expect(cardOutcome(cardState(card)).threat).toBe(true);
		const dice = agent.system.actionDice.value;
		await clickReaction(card, "Misfortune");
		await waitFor(() => cardState(game.messages.get(card.id)).attack.criticalForgone, { message: "the threat given up" });
		await waitFor(() => agent.system.actionDice.value === dice - 1 && gcDice() === 4, { message: `the dice (${agent.system.actionDice.value}, GC ${gcDice()})` });
		expect(cardOutcome(cardState(game.messages.get(card.id))).canActivateThreat).toBe(false);
		await newMessage(count, (message) => message.content.includes("gives up the threat"), "the Misfortune note");
	}, SLOW);
});
