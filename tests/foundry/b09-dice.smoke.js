/**
 * B9 of the live test's fixes: error ranges, retries and dice (docs/plans/live-test-findings.md). Where the book stops
 * an error range at 1 and where it lets it reach 0, and what a die or a retry costs. Each test names the finding it
 * would have caught.
 */
import { callContact } from "../../module/actions/contacts.js";
import { rollKnowledgeCheck, rollQuickCheck, rollSkillCheck } from "../../module/actions/check.js";
import { teachWatchers } from "../../module/actions/directed.js";
import { startManeuver } from "../../module/actions/maneuvers.js";
import { useFeatAction, usesLeftFor } from "../../module/actions/feat-rules.js";
import { endScene } from "../../module/actions/scene.js";
import { currentThreatLevel } from "../../module/actions/threat-level.js";
import { boost, cardState } from "../../module/chat/check-card.js";
import { postGroupCard } from "../../module/chat/group-card.js";
import { abilityKey } from "../../module/rules/classes.js";
import { contactCheck } from "../../module/rules/contacts.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, messagesSince, waitFor } from "./harness.js";
import {
	SLOW, change, clickCard, everyDie, fillNext, freshAgent, giveFeats, linked, loc, newMessage, refusedWith, releaseTargets, setSetting, setting,
	tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

/** A card's state as it stands now. */
const current = (message) => cardState(game.messages.get(message.id));

/**
 * An agent with levels in one compendium class, options picked for its abilities, and feats.
 * @param {string} name
 * @param {number} levels
 * @param {object} [options]
 * @returns {Promise<Actor>}
 */
async function classAgent(name, levels, { picks = [], feats = [], data = {} } = {}) {
	const agent = await makeActor("agent", { ...linked, ...data });
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	if (feats.length) await giveFeats(agent, feats);
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

/**
 * Give an agent a feat of the smoke test's own with these rules, and wait for its rules to hold them.
 * @param {Actor} agent
 * @param {object[]} rules
 */
async function smokeFeat(agent, rules) {
	const [feat] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Habit", type: "feat", system: { rules } }]);
	await waitFor(() => rules.every((rule) => agent.system.rules?.some((held) => held.ref === `feat:${feat.id}/${rule.id}`)), { message: "the feat's rules" });
	return feat;
}

/** The agent's rule with this key, once their rules hold it. */
const ruleOf = (actor, key, kind = null) => waitFor(() => actor.system.rules?.find((rule) => rule.key === key && (!kind || rule.kind === kind)),
	{ timeout: 20_000, message: `the ${key} rule` });

describe("B9 error ranges, retries and dice", () => {
	it("F-184: Mark of a Professional takes a trained Bluff's error range to 1, not 0, so a natural 1 is still an error (p202)", async () => {
		// Ranks count from Career Level 1: a Level 0 agent's wait for it, so their Bluff is untrained.
		await freshAgent();
		const agent = await classAgent("Soldier", 1, { data: { system: { skills: { bluff: { bought: [4] } } } } });
		const [mark] = await giveFeats(agent, ["Mark of a Professional"]);
		await mark.update({ "system.choice": "actor" });
		await waitFor(() => agent.system.rules?.some((rule) => rule.id === "actorError" && rule.min === 1), { message: "the Actor cut, min 1" });
		fillNext({ dc: "70" });
		const card = await withDice([[1, 20]], () => rollSkillCheck(agent, "bluff", { check: "deception" }));
		expect(cardState(card).error, "1, the book's minimum").toBe(1);
		// Untrained, 1–3 comes to 1–2.
		fillNext({ dc: "70" });
		const impress = await withDice([[1, 20]], () => rollSkillCheck(agent, "impress", {}));
		expect(cardState(impress).error).toBe(2);
	}, SLOW);

	it("F-092: a Contacts feat's favored contact takes 2 off the error range, to 0 (p203)", async () => {
		// Trained, so the card's range is Table 2.35's alone (an untrained check's is 2 wider, p94).
		await freshAgent();
		const agent = await classAgent("Soldier", 1, { data: { system: { skills: { networking: { bought: [4] } } } } });
		// A contact's grade is derived from the one it entered play at (`base`).
		const [contact] = await agent.createEmbeddedDocuments("Item", [{
			name: "Smoke favorite", type: "contact",
			system: { base: "partner", favored: true, people: [{ kind: "consultant", grade: "partner", name: "Doc", skill: "analysis" }] }
		}]);
		expect(contact.system.grade).toBe("partner");
		const expected = contactCheck({ grade: "partner", threatLevel: currentThreatLevel(), careerLevel: agent.system.careerLevel, favored: true });
		fillNext({});
		const card = await withDice([[1, 20]], () => callContact(agent, contact, 0));
		expect(cardState(card).error, "Table 2.35's range with the favored cut").toBe(expected.error);
		expect(cardState(card).error).toBe(0);
	}, SLOW);

	it("F-093: Silver Tongue widens the error range of the Sense Motive that resists its holder's Taunt (p207)", async () => {
		releaseTargets();
		const taunter = await makeActor("agent", { ...linked, system: { attributes: { cha: { base: 18 } } } });
		await giveFeats(taunter, ["Silver Tongue"]);
		const guard = await makeActor("npc", { ...linked, system: { category: "special" } });
		await viewScene([{ actor: taunter, x: 5, y: 5 }, { actor: guard, x: 6, y: 5 }]);
		await tokensDrawn(taunter, guard);
		tokenOf(guard).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		await startManeuver(taunter, "taunt");
		const contest = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.contest?.kind === "maneuver", "the Taunt card");
		await withDice(everyDie(10), () => clickCard(contest, "[data-contest-action=roll][data-side=b]"));
		const resist = await waitFor(() => messagesSince(count).find((message) => cardState(message)?.contest?.message === contest.id
			&& cardState(message).actor === guard.uuid), { message: "the guard's Sense Motive" });
		// Cha 18: +4 on the error range's 1.
		expect(cardState(resist).skill).toBe("senseMotive");
		expect(cardState(resist).error).toBeGreaterThanOrEqual(5);
		releaseTargets();
	}, SLOW);

	it("F-131: Fortunate's GC die is a d4 held apart, lost at the scene's end (p191)", async () => {
		const agent = await freshAgent(linked);
		await giveFeats(agent, ["Fortunate"]);
		await setSetting("gcActionDice", 5);
		const rule = await ruleOf(agent, "fortunate", "action");
		expect(await useFeatAction(agent, rule.ref)).toBe(true);
		await waitFor(() => setting("gcHeldDice")?.entries?.some((entry) => entry.die === 4 && entry.count === 1), { message: "the GC's d4" });
		expect(setting("gcActionDice"), "not a pool die").toBe(5);
		await endScene();
		await waitFor(() => !(setting("gcHeldDice")?.entries ?? []).some((entry) => entry.count > 0), { message: "the d4 gone with the scene" });
		expect(setting("gcActionDice")).toBe(5);
	}, SLOW);

	it("F-131: the GC's d4 is a GC action die, so it may activate an agent's error (p191, p400; rules as written)", async () => {
		const agent = await freshAgent(linked);
		await giveFeats(agent, ["Fortunate"]);
		await setSetting("gcActionDice", 5);
		const rule = await ruleOf(agent, "fortunate", "action");
		expect(await useFeatAction(agent, rule.ref)).toBe(true);
		const held = await waitFor(() => setting("gcHeldDice")?.entries?.find((entry) => entry.die === 4 && entry.count === 1), { message: "the GC's d4" });
		const card = await withDice([[1, 20]], () => rollQuickCheck(agent, { skill: "electronics", attribute: "int", dc: 15 }));
		let offered = [];
		// How many dice first (1, the price), then what pays for them.
		answerDialog((_dialog, element) => change(element.querySelector("[name=value]"), "1"));
		answerDialog((_dialog, element) => {
			offered = [...element.querySelectorAll("[data-action]")].map((button) => button.dataset.action);
			return `reserve.gcHeld.${held.id}`;
		});
		await clickCard(card, "[data-check-action=error]");
		await waitFor(() => cardState(game.messages.get(card.id))?.errorDice === 1, { message: "the error activated" });
		expect(offered, "the d4 offered beside the pool").toContain(`reserve.gcHeld.${held.id}`);
		expect(setting("gcActionDice"), "the pool kept").toBe(5);
		expect((setting("gcHeldDice")?.entries ?? []).some((entry) => entry.count > 0), "the d4 spent").toBe(false);
	}, SLOW);

	it("F-137: The Dice are Hot counts the dice held apart as well as the pool (p191)", async () => {
		const agent = await freshAgent();
		await giveFeats(agent, ["The Dice are Hot"]);
		await agent.update({
			"system.actionDice.value": 2,
			"system.actionDice.extra": [{ id: "smokeFool", die: 6, count: 1, lasts: "session", source: "Fortune's Fool" }]
		});
		await waitFor(() => agent.system.rules?.some((rule) => rule.name === "The Dice are Hot" && rule.value === 3), { message: "a synergy of 3" });
		// Goal dice an organization granted are action dice the agent possesses too (p391; rules as written, 2026-12-16).
		await agent.update({ "system.organization": { id: "smokeOrganization", leader: false, goalDice: [{ goal: "credibility", count: 2 }] } });
		await waitFor(() => agent.system.rules?.some((rule) => rule.name === "The Dice are Hot" && rule.value === 5), { message: "a synergy of 5" });
	}, SLOW);

	it("F-237: …I Know What I'm Doing's d10 is refused below a DC of career level + 21, before its use is spent (p83)", async () => {
		const stuntman = await classAgent("Stuntman", 10);
		const rule = await ruleOf(stuntman, "freeBoost");
		answerDialog((_dialog, element) => {
			change(element.querySelector("[name=dc]"), "15");
			const box = [...element.querySelectorAll("[name^='featRules.']")].find((input) => input.closest("label")?.textContent.includes("career level"));
			if (box) change(box, true);
		});
		await refusedWith("spycraft.sureSuccess.freeBoost.tooEasy", { dc: 15, over: 30 }, () => rollSkillCheck(stuntman, "acrobatics", { check: "balance" }));
		expect(usesLeftFor(stuntman)(rule), "the scene's use kept").toBe(1);
	}, SLOW);

	it("F-247: a directed Other use teaches its watcher, and names the check (p94)", async () => {
		const watcher = await freshAgent();
		const count = game.messages.size;
		await teachWatchers({ skill: "computers", check: null, ranks: 8, critical: false, watchers: [{ id: watcher.uuid, bonus: 2 }] });
		const note = await newMessage(count, (message) => message.content.includes(watcher.name), "the taught note");
		expect(note.content).not.toContain("spycraft.checks");
		fillNext({ check: "|int", dc: "15" });
		const card = await withDice(everyDie(10), () => rollSkillCheck(watcher, "computers", {}));
		const modifiers = cardState(card).modifiers;
		expect(modifiers.some((entry) => entry.type === "synergy" && entry.value === 2), JSON.stringify(modifiers)).toBe(true);
	}, SLOW);

	it("F-248: the GC may rule a team check in a Brain Trust Virtuoso's focus key skill (p87)", async () => {
		const vir = await classAgent("Virtuoso", 4, { picks: [["Field of Expertise", "science"]] });
		const bra = await makeActor("agent", linked);
		const message = await postGroupCard({
			mode: "team", need: "worst", skill: "science", check: null, dc: 15,
			participants: [vir, bra].map((actor) => ({ actor: actor.uuid, name: actor.name, skill: "science", check: null, attribute: "int" }))
		});
		await clickCard(message, `[data-group-action=inField][data-actor="${vir.uuid}"]`);
		await waitFor(() => game.messages.get(message.id).getFlag(SYSTEM_ID, "group")?.inField?.includes(vir.uuid), { message: "the GC's ruling" });
		await waitFor(() => game.messages.get(message.id).content.includes(loc("spycraft.group.inFieldRuled", { names: vir.name })), { message: "the card's line" });
	}, SLOW);

	it("F-145: too few dice for an error's price is said, and the dialog names the price and the rule that raised it (p199)", async () => {
		const agent = await freshAgent();
		await smokeFeat(agent, [{ id: "pricier", kind: "effect", key: "errorCost", value: 1 }]);
		await setSetting("gcActionDice", 5);
		const card = await withDice([[1, 20]], () => rollQuickCheck(agent, { skill: "electronics", attribute: "int", dc: 15 }));
		expect(cardState(card).errorCost).toBe(2);
		expect(cardState(card).errorCostBy).toEqual(["Smoke Habit"]);
		let hint = "";
		answerDialog((_dialog, element) => {
			hint = element.textContent;
			change(element.querySelector("[name=value]"), "1");
		});
		await refusedWith("spycraft.check.diceTooFew", { min: 2 }, () => clickCard(card, "[data-check-action=error]"));
		expect(hint).toContain(loc("spycraft.check.errorCostHintBy", { cost: 2, names: "Smoke Habit" }));
		expect(setting("gcActionDice"), "nothing spent").toBe(5);
	}, SLOW);

	it("F-316: Plan of Action makes a Knowledge check's error cost 1 more die (p72, p101)", async () => {
		const analyst = await classAgent("Field Analyst", 4);
		const plan = await ruleOf(analyst, "planOfAction", "action");
		expect(await useFeatAction(analyst, plan.ref)).toBe(true);
		fillNext({ dc: "15" });
		const card = await withDice([[1, 20]], () => rollKnowledgeCheck(analyst));
		expect(cardState(card).errorCost).toBe(2);
	}, SLOW);

	it("F-291: Calculating counts only the single lowest of all the dice boosting one check (p80)", async () => {
		const agent = await freshAgent();
		await smokeFeat(agent, [{ id: "calculating", kind: "effect", key: "lowDieValue", value: 4 }]);
		await agent.update({ "system.actionDice.value": 3 });
		const card = await withDice(everyDie(10), () => rollQuickCheck(agent, { skill: "science", attribute: "int", dc: 40 }));
		const die = agent.system.actionDice.die;
		const bonus = agent.system.actionDice.insight ?? 0;
		for (const [index, face] of [2, 1, Math.min(die - 1, 5)].entries()) {
			await withDice([[face, die]], () => boost(card, agent));
			await waitFor(() => current(card).boosts.length === index + 1, { message: `boost ${index + 1}` });
		}
		const total = current(card).boosts.reduce((sum, value) => sum + value, 0);
		expect(total, "2 + 4 + the third, not 4 + 4 + the third").toBe(2 + 4 + Math.min(die - 1, 5) + 3 * bonus);
	}, SLOW);

	it("F-283: a refused lucky break offers its dice, and turning them down keeps the use (p43)", async () => {
		const pointman = await classAgent("Pointman", 14);
		const action = await waitFor(() => pointman.system.rules.find((rule) => rule.hintAs === "luckyBreak"), { message: "Serendipity" });
		const count = game.messages.size;
		expect(await useFeatAction(pointman, action.ref)).toBe(true);
		const card = await newMessage(count, (message) => message.getFlag(SYSTEM_ID, "hint")?.kind === "luckyBreak", "the lucky break card");
		expect(usesLeftFor(pointman)(action), "nothing spent yet").toBe(1);
		const pool = pointman.system.actionDice.value;
		await clickCard(card, "[data-hint-action=refuse]");
		await waitFor(() => game.messages.get(card.id).getFlag(SYSTEM_ID, "hint")?.answer === "offered", { message: "the dice offered" });
		expect(pointman.system.actionDice.value, "no dice until taken").toBe(pool);
		await clickCard(card, "[data-offer-action=decline]");
		await waitFor(() => game.messages.get(card.id).getFlag(SYSTEM_ID, "hint")?.answer === "declined", { message: "turned down" });
		expect(usesLeftFor(pointman)(action), "the use kept").toBe(1);
		expect(pointman.system.actionDice.value).toBe(pool);
		// It may be asked for once a session, whatever the answer (p43; rules as written, 2026-12-16).
		await refusedWith("spycraft.origins.hint.luckyBreak.askedAlready", { name: action.name }, () => useFeatAction(pointman, action.ref));
		expect(usesLeftFor(pointman)(action), "still kept for the GC").toBe(1);
	}, SLOW);

	it("F-185, F-245: Re-roll offers only what has a use left, each mastery by its own name (p87, p201–202)", async () => {
		const vir = await classAgent("Virtuoso", 9, { picks: [["Field of Expertise", "computers"]] });
		await vir.update({ "system.skills.computers.bought": [6] });
		const fail = async () => {
			// An Other use: a typed Computers check needs a kit (p124).
			fillNext({ check: "|int", dc: "60" });
			return withDice([[5, 20]], () => rollSkillCheck(vir, "computers", {}));
		};
		const first = await fail();
		const second = await fail();
		const offers = cardState(second).rerolls.map((offer) => offer.name);
		expect(offers).toContain("Advanced Skill Mastery (Field of Expertise)");
		expect(offers).toContain("Perfect Skill Mastery (Field of Expertise)");
		// Spend Advanced's one use on the first card.
		const advanced = cardState(first).rerolls.find((offer) => offer.name.startsWith("Advanced"));
		fillNext({ choice: advanced.ref });
		await withDice(everyDie(10), () => clickCard(first, "[data-check-action=reroll]"));
		await waitFor(() => current(first).rerolled, { message: "the first re-rolled" });
		// The second card's choice no longer lists it.
		let listed = [];
		answerDialog((_dialog, element) => {
			listed = [...element.querySelectorAll("option")].map((option) => option.textContent);
			return null;
		});
		await clickCard(second, "[data-check-action=reroll]");
		await waitFor(() => listed.length > 0, { message: "the second card's choice" });
		expect(listed.some((label) => label.startsWith("Advanced")), JSON.stringify(listed)).toBe(false);
	}, SLOW);

	it("F-306: a Coercion retried before the GC applies the failure is 2 wider, and Persistent takes that away (p22, p136)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		await giveItems(agent, "talents", "Persistent");
		const guard = await makeActor("npc", { ...linked, name: "Smoke Guard" });
		await viewScene([agent, guard]);
		await tokensDrawn(agent, guard);
		tokenOf(guard).setTarget(true, { releaseOthers: true });
		const roll = (values) => {
			fillNext({ dc: "40", ...values });
			fillNext({});
			return withDice([[5, 20]], () => rollSkillCheck(agent, "intimidate", { check: "coercion" }));
		};
		const first = await roll({});
		const base = cardState(first).error;
		const retried = await roll({ retry: true });
		expect(cardState(retried).error, "the retry's +2, with the first not applied").toBe(base + 2);
		const rule = await ruleOf(agent, "freeRetry");
		const before = usesLeftFor(agent)(rule);
		const free = await roll({ retry: true, "featRules.0": true });
		expect(cardState(free).error, "Persistent takes it away").toBe(base);
		expect(usesLeftFor(agent)(rule), "a use spent, as there was a penalty").toBe(before - 1);
		releaseTargets();
	}, SLOW);
});
