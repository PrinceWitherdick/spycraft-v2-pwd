/**
 * The social checks social.smoke.js leaves (module/actions/social.js, p121–141, p459–460): a slow Influence lasting
 * the scene's end and the Supportive limit, an error's wider range against the target until a success, a player
 * character's personal shift, Slander turning the target against someone else and its critical failure barring
 * everyone, Deception's Table 2.26 rows and a critical success's hold that a failure ends, Persuasion's critical
 * failure barring the mission or only the scene, Coercion's lasting worsening once a mission and its critical failure
 * stonewalling, a failed recruit and an Adversarial one, and a bribe paid from cash on hand.
 */
import { cashOf } from "../../module/actions/cash.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { keyOf } from "../../module/actions/hazards.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { money } from "../../module/i18n.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, dialogLog, expect, it, makeActor, stage, waitFor } from "./harness.js";
import {
	agentWithGear, applyResult, clickCard, fight, fill, fillNext, linked, loc, withDice, makePlayer, newMessage, releaseTargets, rollGcCheck, setDc,
	setSetting, tokenOf, tokensDrawn, viewScene, SLOW
} from "./helpers.js";

/** A check card's state as it is now. */
const current = (message) => cardState(game.messages.get(message.id));

/** As the GC, spend an action die from the pool to turn a card's error into a critical failure. */
async function activateError(card) {
	stage("activating the error");
	await setSetting("gcActionDice", 6);
	fillNext({ value: 1 });
	await clickCard(card, "[data-check-action=error]");
	await waitFor(() => current(card)?.errorDice === 1, { message: "the error activated" });
}

/** As the roller, spend 1 action die to turn a card's threat into a critical success. */
async function activateThreat(card) {
	stage("activating the threat");
	fillNext({ value: 1 });
	await clickCard(card, "[data-check-action=threat]");
	await waitFor(() => current(card)?.threatDice === 1, { message: "the threat activated" });
}

/** A message's text as it reads, the HTML escapes undone. */
function textOf(message) {
	const holder = document.createElement("div");
	holder.innerHTML = message.content;
	return holder.textContent;
}

/** Apply a card, waiting for the report that holds the localized line. */
async function applyFor(card, key, data) {
	const count = game.messages.size;
	await applyResult(card);
	const text = loc(key, data);
	return newMessage(count, (message) => textOf(message).includes(text), `a card saying "${text}"`);
}

/**
 * An agent and some NPCs on a scene, their tokens drawn, the first NPC targeted.
 * @param {object[]} marks Each NPC's data.
 * @param {{dice?: boolean}} [options] An agent with action dice to spend.
 */
async function talkers(marks = [{}], { dice = false } = {}) {
	releaseTargets();
	const agent = dice ? await agentWithGear([]) : await makeActor("agent", linked);
	await agent.update({ "system.wealth.spendingCash": 5 });
	const npcs = [];
	for (const [index, data] of marks.entries()) npcs.push(await makeActor("npc", { name: `Smoke Mark ${index + 1}`, ...linked, ...data }));
	await viewScene([agent, ...npcs]);
	await tokensDrawn(agent, ...npcs);
	aimAt(npcs[0]);
	return { agent, npcs };
}

/** Aim at one character. */
const aimAt = (actor) => tokenOf(actor).setTarget(true, { releaseOthers: true });

/** An NPC's disposition toward someone, for an NPC made after them. */
const disposed = (toward, grade) => ({ system: { dispositions: [{ actor: toward.id, grade, start: "" }] } });

/** Roll a check as the GC that should be refused, failing if a card posts. */
async function refused(actor, skill, check, answers = [{}]) {
	const count = game.messages.size;
	for (const answer of answers) fillNext(answer);
	expect(await rollSkillCheck(actor, skill, { check }), `${skill}/${check} refused`).toBeFalsy();
	expect(game.messages.size, "no card").toBe(count);
}

/** How many times the options for a social result were offered. */
const optionsOffered = () => dialogLog.filter((entry) => entry.title === loc("spycraft.social.options.title")).length;

describe("social-checks", () => {
	it("a slow Influence outlasts the scene, and Influence lifts no one past Supportive (p134)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		const mark = await makeActor("npc", { name: "Smoke Mark", ...linked });
		const fan = await makeActor("npc", { name: "Smoke Fan", ...linked, ...disposed(agent, "supportive") });
		await viewScene([agent, mark, fan]);
		await tokensDrawn(agent, mark, fan);
		aimAt(mark);
		const slow = await rollGcCheck(agent, "impress", "influence", { more: [{ choice: "slow" }] });
		expect(current(slow).apply.pace).toBe("slow");
		await setDc(slow, 1);
		await applyResult(slow);
		await waitFor(() => mark.system.dispositionToward(agent.id) === "intrigued", { message: "Intrigued" });
		// endScene ends the scene's shifts before it resolves (module/actions/scene.js), so what's left is what lasts.
		await endScene();
		expect(mark.system.dispositionToward(agent.id), "for the mission").toBe("intrigued");
		stage("Supportive already");
		aimAt(fan);
		const card = await rollGcCheck(agent, "impress", "influence", { more: [{ choice: "quick" }] });
		await setDc(card, 1);
		await applyFor(card, "spycraft.social.unmoved", { name: fan.name, toward: agent.name });
		expect(fan.system.dispositionToward(agent.id)).toBe("supportive");
		releaseTargets();
	}, SLOW);

	it("an Influence error widens the range against the target by 2 this scene, until one succeeds (p134)", async () => {
		const { agent, npcs: [mark] } = await talkers();
		const first = await rollGcCheck(agent, "impress", "influence", { more: [{ choice: "quick" }], natural: 1 });
		await setDc(first, 99);
		await applyFor(first, "spycraft.social.rangeSet", { error: "+2" });
		const record = () => agent.getFlag(SYSTEM_ID, "social")?.[keyOf(mark.uuid)];
		expect(record().ranges.influence.value).toBe(2);
		stage("the retry");
		// A retry before the failed try's time has passed is the GC's to overrule (p104), which the GC does here; then the
		// Influence's pace.
		const retry = async () => {
			fillNext({});
			const pace = (_dialog, element) => fill(element, { choice: "quick" });
			answerDialog((dialog, element) => {
				if (dialog.title !== loc("spycraft.check.retry.tooSoonTitle")) return pace(dialog, element);
				answerDialog(pace);
				return "yes";
			});
			return withDice([[15, 20]], () => rollSkillCheck(agent, "impress", { check: "influence" }));
		};
		// The error's +2, and the retry's +2 for a failure this mission.
		const second = await retry();
		expect(current(second).error - current(first).error).toBe(4);
		await setDc(second, 1);
		await applyResult(second);
		await waitFor(() => record()?.ranges?.influence === null, { message: "the range ended by a success" });
		stage("after the success");
		const third = await retry();
		expect(current(third).error - current(first).error, "only the retry's").toBe(2);
		releaseTargets();
	}, SLOW);

	it("an Influence aimed at a player character takes a step of personal shift, which ends with the scene (p460)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		const player = await makePlayer();
		const friend = await makeActor("agent", { name: "Smoke Friend", ...linked, ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		await viewScene([agent, friend]);
		await tokensDrawn(agent, friend);
		aimAt(friend);
		const card = await rollGcCheck(agent, "impress", "influence", { more: [{ choice: "quick" }] });
		expect(current(card).apply.patient.uuid).toBe(friend.uuid);
		await setDc(card, 1);
		await applyFor(card, "spycraft.disposition.personalShifted", { name: friend.name, roller: agent.name, level: "+1" });
		expect(friend.system.personalShifts).toEqual([{ actor: agent.id, level: 1 }]);
		await endScene();
		await waitFor(() => !friend.system.personalShifts.length, { message: "the shift over with the scene" });
		releaseTargets();
	}, SLOW);

	it("Slander turns the target against someone else for the mission, and its critical failure bars anyone slandering them (p140–141)", async () => {
		const player = await makePlayer();
		const rival = await makeActor("agent", { name: "Smoke Rival", ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		const { agent, npcs: [mark, other] } = await talkers([{}, {}]);
		const card = await rollGcCheck(agent, "manipulate", "slander", { more: [{ choice: rival.uuid }] });
		expect(current(card).apply.second.id).toBe(rival.id);
		expect(current(card).oppose.check).toBe("senseMotive.resistManipulate");
		await setDc(card, 1);
		await applyResult(card);
		await waitFor(() => mark.system.dispositionToward(rival.id) === "aloof", { message: "Aloof toward the rival" });
		expect(mark.system.dispositionToward(agent.id), "the slanderer is no part of it").toBe("neutral");
		await endScene();
		expect(mark.system.dispositionToward(rival.id), "for the mission").toBe("aloof");
		stage("the critical failure");
		aimAt(other);
		const failed = await rollGcCheck(agent, "manipulate", "slander", { more: [{ choice: rival.uuid }], natural: 1 });
		await setDc(failed, 99);
		await activateError(failed);
		await applyFor(failed, "spycraft.social.bars.slander", { name: other.name });
		await waitFor(() => other.getFlag(SYSTEM_ID, "socialTarget")?.slander, { message: "the target barred" });
		// Anyone else may not slander them this mission either.
		const someone = await makeActor("agent", { name: "Smoke Gossip" });
		await refused(someone, "manipulate", "slander");
		releaseTargets();
	}, SLOW);

	it("Deception's Table 2.26 rows set both sides' modifiers; a critical success holds a grade until a deception fails (p121–123)", async () => {
		const { agent, npcs: [mark] } = await talkers([{}], { dice: true });
		stage("the critical success");
		const plain = await rollGcCheck(agent, "bluff", "deception", { more: [{}], natural: 20 });
		expect(current(plain).oppose).toEqual({ check: "senseMotive.detectLie", modifier: 0, error: 0 });
		await setDc(plain, 1);
		await activateThreat(plain);
		await applyResult(plain);
		await waitFor(() => mark.system.dispositionToward(agent.id) === "intrigued", { message: "Intrigued" });
		stage("the tables");
		// No benefit to them (−6, +2) and an unlikely tale (−6, +2); no risk to them makes their check worse (−6, +2).
		const tabled = await rollGcCheck(agent, "bluff", "deception", { more: [{ benefit: "none", risk: "none", nature: "suspect" }], natural: 10 });
		expect(current(tabled).oppose).toEqual({ check: "senseMotive.detectLie", modifier: -6, error: 2 });
		expect(current(tabled).error - current(plain).error, "the deceiver's error range").toBe(4);
		await setDc(tabled, 99);
		await applyResult(tabled);
		await waitFor(() => mark.system.dispositionToward(agent.id) === "neutral", { message: "the hold ended by the failure" });
		releaseTargets();
	}, SLOW);

	it("a Persuasion's critical failure bars it for the mission, or only the scene after a big request (p135–136)", async () => {
		const { agent, npcs: [plain, pressed] } = await talkers([{}, {}]);
		const first = await rollGcCheck(agent, "impress", "persuasion", { more: [{}], natural: 1 });
		await setDc(first, 99);
		await activateError(first);
		await applyFor(first, "spycraft.social.bars.mission", { name: plain.name });
		stage("a big request");
		aimAt(pressed);
		// A major action for a day: −6 and +2 each (Table 2.31).
		const big = await rollGcCheck(agent, "impress", "persuasion", { more: [{ action: "major", duration: "day" }], natural: 1 });
		expect(current(big).error - current(first).error, "the request's error range").toBe(4);
		await setDc(big, 99);
		await activateError(big);
		await applyFor(big, "spycraft.social.bars.scene", { name: pressed.name });
		await refused(agent, "impress", "persuasion");
		stage("the next scene");
		await endScene();
		fillNext({});
		fillNext({});
		expect(await rollSkillCheck(agent, "impress", { check: "persuasion" }), "the scene's bar lifted").toBeTruthy();
		aimAt(plain);
		await refused(agent, "impress", "persuasion");
		releaseTargets();
	}, SLOW);

	it("the GC's 2 dice make a Coercion's worsening last, once a mission (p134)", async () => {
		const { agent, npcs: [mark] } = await talkers();
		await setSetting("gcActionDice", 4);
		const first = await rollGcCheck(agent, "intimidate", "coercion", { more: [{}], natural: 5 });
		await setDc(first, 99);
		fillNext({ choice: "lasting" });
		await applyResult(first);
		await waitFor(() => mark.system.dispositionToward(agent.id) === "aloof", { message: "Aloof" });
		await waitFor(() => game.settings.get(SYSTEM_ID, "gcActionDice") === 2, { message: "the GC's 2 dice spent" });
		await endScene();
		expect(mark.system.dispositionToward(agent.id), "for good").toBe("aloof");
		stage("again");
		const offered = optionsOffered();
		const second = await rollGcCheck(agent, "intimidate", "coercion", { more: [{}], natural: 5 });
		await setDc(second, 99);
		await applyResult(second);
		await waitFor(() => mark.system.dispositionToward(agent.id) === "unfriendly", { message: "a grade worse for the scene" });
		expect(optionsOffered(), "no lasting worsening a second time this mission").toBe(offered);
		await endScene();
		await waitFor(() => mark.system.dispositionToward(agent.id) === "aloof", { message: "back to Aloof" });
		releaseTargets();
	}, SLOW);

	it("a Coercion's critical failure stonewalls every other social check, and the GC's 3 dice make the target Adversarial (p136)", async () => {
		const { agent, npcs: [mark] } = await talkers();
		const card = await rollGcCheck(agent, "intimidate", "coercion", { more: [{}], natural: 1 });
		await setDc(card, 99);
		await activateError(card);
		fillNext({ choice: "adversarial" });
		// The report posts last, once the bar is kept.
		await applyFor(card, "spycraft.social.bars.mission", { name: mark.name });
		expect(mark.system.dispositionToward(agent.id)).toBe("adversarial");
		expect(game.settings.get(SYSTEM_ID, "gcActionDice"), "1 + 3 of the GC's 6 spent").toBe(2);
		await refused(agent, "impress", "influence");
		await refused(agent, "intimidate", "coercion");
		releaseTargets();
	}, SLOW);

	it("a failed recruit can't be tried again by that side, and an Adversarial NPC takes a Triumph (p460)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		const bystander = await makeActor("npc", { name: "Smoke Bystander", ...linked });
		const enemy = await makeActor("npc", { name: "Smoke Enemy", ...linked, ...disposed(agent, "adversarial") });
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: bystander, x: 4, y: 2 }, { actor: enemy, x: 6, y: 2 }]);
		await tokensDrawn(agent, bystander, enemy);
		const combat = await fight([tokenOf(agent)]);
		await combat.startCombat();
		aimAt(bystander);
		const card = await rollGcCheck(agent, "impress", "persuasion", { more: [{ aim: "recruit" }] });
		await setDc(card, 99);
		await applyFor(card, "spycraft.social.recruit.refused", { name: bystander.name });
		await waitFor(() => combat.getFlag(SYSTEM_ID, "recruits")?.[keyOf(bystander.uuid)]?.tried?.length === 1, { message: "the side's try kept" });
		expect(combat.combatants.some((combatant) => combatant.actorId === bystander.id), "not in the fight").toBe(false);
		await refused(agent, "impress", "persuasion", [{}, { aim: "recruit" }]);
		stage("the enemy");
		aimAt(enemy);
		await refused(agent, "impress", "persuasion", [{}, { aim: "recruit" }]);
		releaseTargets();
	}, SLOW);

	it("an accepted bribe is paid from the agent's cash on hand (p123)", async () => {
		const { agent, npcs: [mark] } = await talkers([{ system: { threatLevel: 4 } }]);
		const offer = 50 * mark.system.careerLevel;
		const onHand = cashOf(agent).onHand;
		const card = await rollGcCheck(agent, "bureaucracy", "bribe", { more: [{ dc: 15, offer }] });
		expect(current(card).dc, "the original's 15 + 10").toBe(25);
		await setDc(card, 1);
		await applyFor(card, "spycraft.cash.bribePaid", { name: agent.name, amount: money(offer) });
		await waitFor(() => cashOf(agent).onHand === onHand - offer, { message: "the bribe paid" });
		releaseTargets();
	}, SLOW);
});
