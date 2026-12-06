/**
 * M68, luck, die costs and taking 10: Grand Skill Mastery's and Practice Makes Perfect's prices (p202), Black Cat's
 * curse and Tough Luck (p191, p193), All or Nothing (p191), Well-Rounded's boosted cap (p203), Photographic Memory's
 * Knowledge checks (p202), Evasion's and One in a Million's saves (p39, p52), Perfect Skill Mastery's and Meticulous'
 * re-rolls (p87, p202), and Safe Attack's and Clean and Polished's attack errors (p71, p199).
 */
import { rollAttack } from "../../module/actions/attack.js";
import { rollKnowledgeCheck, rollQuickCheck, rollSkillCheck } from "../../module/actions/check.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { promptSave } from "../../module/actions/save.js";
import { cardState, commitCheckChange } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import {
	SLOW, RIFLE, agentWithGear, clickCard, everyDie, fill, fillNext, giveFeats, loc, newMessage, releaseTargets, rollGcCheck, tokenOf,
	tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/** A message's state as it is now. */
const stateOf = (message) => cardState(game.messages.get(message.id));

/**
 * An agent with levels in one compendium class, its prerequisites waived.
 * @param {string} name
 * @param {number} levels
 * @param {Actor} [agent]
 */
async function classAgent(name, levels, agent = null) {
	const actor = agent ?? await makeActor("agent");
	const [cls] = await giveItems(actor, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await actor.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	return actor;
}

/** Give feats, each with its option picked, and wait for a rule of theirs. */
async function featsWith(agent, names, choice = "", key = null) {
	const feats = await giveFeats(agent, names);
	if (choice) await agent.updateEmbeddedDocuments("Item", feats.map((feat) => ({ _id: feat.id, "system.choice": choice })));
	if (key) await waitFor(() => agent.system.rules.some((rule) => rule.key === key), { message: `the ${key} rule` });
	return feats;
}

/** Answer the next dialog: tick the rule boxes whose labels hold these words, then fill the rest. */
function tickNext(words, values = {}) {
	answerDialog((_dialog, element) => {
		const boxes = [...element.querySelectorAll("input[name^='featRules.']")];
		for (const text of words) {
			const box = boxes.find((input) => (input.closest("label")?.textContent ?? "").includes(text));
			expect(box, `a box saying "${text}"`).toBeTruthy();
			box.checked = true;
		}
		fill(element, values);
	});
}

/** A Search/Perception check at a set natural, its dialog answered with these values. */
const search = (agent, natural, values = { dc: 20 }) => rollGcCheck(agent, "search", "perception", { values, natural });

/** The same, ticking the rule boxes whose labels hold these words. */
function searchTicking(agent, natural, words, values = { dc: 20 }) {
	tickNext(words, values);
	return withDice([[natural, 20]], () => rollSkillCheck(agent, "search", { check: "perception" }));
}

/** NPCs on a scene with the agent, the first `targeted` of them targeted. */
async function npcsFacing(agents, count = 1, targeted = count) {
	releaseTargets();
	const npcs = [];
	for (let index = 0; index < count; index++) npcs.push(await makeActor("npc"));
	await viewScene([
		...agents.map((actor, index) => ({ actor, x: 5, y: 5 + index, disposition: FRIENDLY })),
		...npcs.map((actor, index) => ({ actor, x: 7 + index, y: 5, disposition: HOSTILE }))
	]);
	await tokensDrawn(...agents, ...npcs);
	npcs.slice(0, targeted).forEach((actor, index) => tokenOf(actor).setTarget(true, { releaseOthers: index === 0 }));
	return npcs.map((actor) => tokenOf(actor).actor);
}

describe("m68-luck", () => {
	it("Grand Skill Mastery and Practice Makes Perfect price a Search check's threat and error (p202)", async () => {
		const agent = await makeActor("agent");
		await featsWith(agent, ["Grand Skill Mastery", "Practice Makes Perfect"], "observer", "threatCostCut");
		const threat = await search(agent, 20, { dc: 10 });
		expect(stateOf(threat).threatCost, "1 die less").toBe(0);
		const error = await search(agent, 1);
		expect(stateOf(error).errorCost, "1 die more").toBe(2);
	}, SLOW);

	it("Black Cat curses the opponents targeted, up to its Chance feats, once each (p191, p193)", async () => {
		const agent = await makeActor("agent");
		const rival = await makeActor("agent");
		await featsWith(agent, "Black Cat", "", "blackCat");
		await featsWith(rival, "Black Cat", "", "blackCat");
		const [first, second] = await npcsFacing([agent, rival], 2);
		const curse = (actor) => useFeatAction(actor, actor.system.rules.find((rule) => rule.key === "blackCat").ref);
		expect(await curse(agent), "1 Chance feat curses 1 target").toBe(false);
		await giveFeats(agent, "Tough Luck");
		await waitFor(() => agent.system.featEffects?.curseThreatCost === 1, { message: "Tough Luck's rule" });
		const count = game.messages.size;
		expect(await curse(agent)).toBe(true);
		await newMessage(count, (message) => message.content.includes(second.name) && message.content.includes("Tough Luck"), "the curse's note");
		await waitFor(() => first.statuses.has("blackCat") && second.statuses.has("blackCat"), { message: "both cursed" });
		await waitFor(() => first.system.conditionEffects.error === 2 && first.system.conditionEffects.threatCost === 1, { message: "the curse's numbers" });
		// Their checks err on 1–3, and their threats cost a die more.
		const card = await withDice(everyDie(20), () => rollQuickCheck(first, { skill: "notice", check: "awareness", attribute: "wis" }));
		expect([stateOf(card).error, stateOf(card).threatCost]).toEqual([3, 2]);
		// The rival's curse misses a character who bears one already.
		releaseTargets();
		tokenOf(first).setTarget(true, { releaseOthers: true });
		const before = game.messages.size;
		expect(await curse(rival)).toBe(true);
		await newMessage(before, (message) => message.content.includes(loc("spycraft.blackCat.spared", { name: rival.name, targets: first.name })), "the spared note");
		const by = first.effects.find((effect) => effect.statuses.has("blackCat"))?.flags?.[SYSTEM_ID]?.by;
		expect(by, "still the first curser's").toBe(agent.uuid);
		releaseTargets();
	}, SLOW);

	it("All or Nothing: an error on a success fails the check once it's activated (p191)", async () => {
		const agent = await makeActor("agent");
		await featsWith(agent, "All or Nothing");
		const card = await searchTicking(agent, 4, ["All or Nothing"], { dc: 1 });
		const state = stateOf(card);
		// 1 + All or Nothing's 5 + untrained's 2.
		expect([state.anyError, state.error]).toEqual([true, 8]);
		const before = cardOutcome(state);
		expect([before.success, before.canActivateError]).toEqual([true, true]);
		expect(await commitCheckChange(game.messages.get(card.id), { type: "error", dice: 1 })).toBe(true);
		const after = cardOutcome(stateOf(card));
		expect([after.success, after.criticalFailure]).toEqual([false, true]);
	}, SLOW);

	it("Well-Rounded: each boost lifts the cap by 10 (p203)", async () => {
		const agent = await makeActor("agent");
		await featsWith(agent, "Well-Rounded", "", "boostCap");
		const card = await search(agent, 15, { dc: 60 });
		const before = stateOf(card);
		expect(before.boostCap).toBe(10);
		expect(await commitCheckChange(game.messages.get(card.id), { type: "boost", total: 1 })).toBe(true);
		const raw = before.natural + before.bonus;
		expect(cardOutcome(stateOf(card)).result).toBe(Math.min(raw, before.cap + 10) + 1);
	}, SLOW);

	it("Photographic Memory: an active Knowledge check taken as 20 in 1 minute (p202)", async () => {
		const agent = await makeActor("agent");
		await featsWith(agent, "Photographic Memory", "", "knowledgeTake");
		fillNext({ take: "20" });
		const count = game.messages.size;
		await rollKnowledgeCheck(agent);
		const card = await newMessage(count, (message) => cardState(message)?.knowledge, "the Knowledge card");
		const state = cardState(card);
		// Active, but a check taken as 10 or 20 is never boosted (p91), as a skill check taken so isn't.
		expect([state.take, state.natural, state.mode, state.boostable]).toEqual([20, 20, "active", false]);
		expect(state.reason).toBe(loc("spycraft.knowledge.takeTime.20"));
		// Rolled, the active check may be boosted (p202).
		fillNext({ take: "0" });
		const rolledAt = game.messages.size;
		await rollKnowledgeCheck(agent);
		const rolled = cardState(await newMessage(rolledAt, (message) => cardState(message)?.knowledge, "the rolled Knowledge card"));
		expect([rolled.take, rolled.mode, rolled.boostable]).toEqual([0, "active", true]);
	}, SLOW);

	it("Evasion takes 10 on a Reflex save at Level 19; One in a Million makes a Fortitude save a natural 20 (p39, p52)", async () => {
		const intruder = await classAgent("Intruder", 19);
		await waitFor(() => intruder.system.rules.some((rule) => rule.key === "saveTake10"), { message: "Evasion's take 10" });
		fillNext({ take10: true });
		const count = game.messages.size;
		await promptSave(intruder, "reflex");
		const reflex = await newMessage(count, (message) => cardState(message)?.save?.key === "reflex", "the Reflex save");
		expect([cardState(reflex).take, cardState(reflex).natural]).toEqual([10, 10]);
		const soldier = await classAgent("Soldier", 14);
		await waitFor(() => soldier.system.rules.some((rule) => rule.key === "saveNatural20"), { message: "One in a Million's save" });
		tickNext(["One in a Million"]);
		const before = game.messages.size;
		await withDice(everyDie(2), () => promptSave(soldier, "fortitude"));
		const fortitude = await newMessage(before, (message) => cardState(message)?.save?.key === "fortitude", "the Fortitude save");
		expect(cardState(fortitude).natural).toBe(20);
	}, SLOW);

	it("Perfect Skill Mastery re-rolls a failed Search check from its card, once (p202)", async () => {
		const agent = await makeActor("agent");
		await featsWith(agent, "Perfect Skill Mastery", "observer", "reroll");
		const card = await search(agent, 5);
		expect(stateOf(card).rerolls?.length).toBe(1);
		// The dice stay fixed until the card has the new roll: the button's handler rolls after the click returns.
		await withDice(everyDie(19), async () => {
			await clickCard(card, "[data-check-action=reroll]");
			await waitFor(() => stateOf(card).rerolled, { message: "the re-roll" });
		});
		const state = stateOf(card);
		expect([state.natural, state.rerolled.natural]).toEqual([19, 5]);
		await waitFor(() => (agent.system.featUses ?? []).some((record) => record.used === 1), { message: "a use spent" });
		await waitFor(() => !document.querySelector(`#chat [data-message-id="${card.id}"] [data-check-action=reroll]`), { message: "no second re-roll" });
	}, SLOW);

	it("Meticulous re-rolls a key skill check for 1 action die, once a scene (p87)", async () => {
		const agent = await classAgent("Virtuoso", 1);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "reroll"), { message: "Meticulous' re-roll" });
		// Search as the key skill: Meticulous counts with it unasked (M98).
		await agent.items.find((item) => item.type === "class").update({ "system.picks": [{ ability: "field of expertise", option: "search" }] });
		await waitFor(() => agent.system.featEffects?.expertField?.[0]?.skill === "search", { message: "the key skill" });
		await agent.update({ "system.actionDice.value": 3 });
		const card = await searchTicking(agent, 1, [], { dc: 30 });
		const offer = stateOf(card).rerolls?.[0];
		expect([offer?.dice, offer?.failedOnly]).toEqual([1, false]);
		await withDice(everyDie(12), async () => {
			await clickCard(card, "[data-check-action=reroll]");
			await waitFor(() => stateOf(card).rerolled, { message: "the re-roll" });
		});
		expect(stateOf(card).natural).toBe(12);
		await waitFor(() => agent.system.actionDice.value === 2, { message: "the die spent" });
	}, SLOW);

	it("Safe Attack and Clean and Polished make an attack's errors dearer (p71, p199)", async () => {
		const agent = await classAgent("Counter-Terrorist", 4, await agentWithGear([RIFLE]));
		await featsWith(agent, "Clean and Polished", "", "missCost");
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "strayCost"), { message: "Safe Attack" });
		await npcsFacing([agent], 1);
		const rifle = agent.items.find((item) => item.name === RIFLE);
		// Clean and Polished counts for a Possession without asking, and not for mission gear (M92).
		const attack = async () => {
			const count = game.messages.size;
			fillNext({ action: "standardAttack" });
			await withDice(everyDie(1), () => rollAttack(agent, { weapon: rifle.id }));
			const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
			return [cardState(card).errorCost, cardState(card).strayCost];
		};
		await rifle.update({ "system.pick.source": "mission" });
		expect(await attack(), "mission gear").toEqual([1, 2]);
		await rifle.update({ "system.pick.source": "possession" });
		expect(await attack(), "a Possession").toEqual([2, 2]);
		releaseTargets();
	}, SLOW);
});
