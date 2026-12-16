/**
 * M106: action rules that only counted uses, made to work. Bright Idea's check rolled twice (p44); Executive
 * Decision's sure Request above the mission's Caliber (p79) and Political Clout's pick at once (p206); Improvisation's
 * Common Item with no Gear check (p40); Quick Change's free-action disguise (p36); No Fear II's stress resistance (p83);
 * Fight Club's feat lent for the combat (p68); Tactical Commander's Joint Action with no Tactics check (p72); Know It
 * All's 2 temporary feats (p44); Serendipity's lucky break (p43); and Cheat Death's button on a failed card (p83).
 *
 * The abilities come from their compendium classes.
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { jointAction } from "../../module/actions/combat-actions.js";
import { gearCheck, requestCheck } from "../../module/actions/gear.js";
import { useFeatAction, usesLeftFor } from "../../module/actions/feat-rules.js";
import { cardState } from "../../module/chat/check-card.js";
import { abilityKey } from "../../module/rules/classes.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, stage, waitFor } from "./harness.js";
import {
	SLOW, change, clickCard, everyDie, fight, fill, giveFeats, linked, loc, newMessage, releaseTargets, setDc, setSetting, tokenOf, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY } = CONST.TOKEN_DISPOSITIONS;

/**
 * An agent with levels in one compendium class, and options picked for its abilities.
 * @param {string} name
 * @param {number} levels
 * @param {[string, string][]} [picks] Ability names and option keys.
 * @param {object} [data]
 * @returns {Promise<Actor>}
 */
async function classAgent(name, levels, picks = [], data = {}) {
	const agent = await makeActor("agent", { ...linked, ...data });
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

/** The agent's rule with this key, once their rules hold it. */
const ruleOf = (actor, key, kind = null) => waitFor(() => actor.system.rules?.find((rule) => rule.key === key && (!kind || rule.kind === kind)),
	{ timeout: 20_000, message: `the ${key} rule` });

/**
 * Answer the next dialog: fill its fields, and tick the feat boxes whose labels hold these words.
 * @param {object} values
 * @param {string[]} [boxes]
 */
function answerWith(values, boxes = []) {
	answerDialog((_dialog, element) => {
		fill(element, values);
		for (const words of boxes) {
			const box = [...element.querySelectorAll("input[name^='featRules']")].find((input) => input.closest("label, .form-group")?.textContent.includes(words));
			expect(box, `a box for ${words}`).toBeTruthy();
			change(box, true);
		}
		return undefined;
	});
}

/** A check card's state as it is now. */
const current = (message) => cardState(game.messages.get(message.id));

describe("m106 actions", () => {
	it("Bright Idea rolls an Int-based check twice and keeps the better, spending a use (p44)", async () => {
		const scientist = await classAgent("Scientist", 3);
		const rule = await ruleOf(scientist, "rollTwice");
		expect(usesLeftFor(scientist)(rule)).toBe(2);
		answerWith({ dc: "10" }, ["Bright Idea"]);
		const card = await withDice([[4, 20], [17, 20]], () => rollSkillCheck(scientist, "analysis", { attribute: "int" }));
		expect(cardState(card).natural).toBe(17);
		expect(cardState(card).rolledTwice).toEqual({ kept: 17, other: 4 });
		await waitFor(() => usesLeftFor(scientist)(rule) === 1, { message: "a use spent" });
	}, SLOW);

	it("Executive Decision's Request succeeds above the mission's Caliber; Political Clout's pick is there at once (p79, p206)", async () => {
		await setSetting("missionCaliber", 1);
		const politico = await classAgent("Politico", 10, [], { system: { gear: { reserve: { picks: { R: 2, S: 1 } } } } });
		const rule = await ruleOf(politico, "freeRequest");
		expect(rule.ignoreCaliber).toBe(true);
		// Without it, Caliber III is refused.
		answerWith({ category: "R", caliber: 3, free: "" });
		const before = game.messages.size;
		await withDice([[20, 20]], () => requestCheck(politico));
		expect(game.messages.size, "no card").toBe(before);
		expect(politico.system.gear.reserve.picks.R).toBe(2);
		let count = game.messages.size;
		answerWith({ category: "R", caliber: 3, free: rule.ref });
		await withDice([[1, 20], [1, 6], [1, 6]], () => requestCheck(politico));
		const card = await newMessage(count, (message) => message.content.includes(loc("spycraft.sureSuccess.freeRequestAlways", { name: rule.name })), "the sure Request");
		expect(card.content).not.toContain(loc("spycraft.request.denied"));
		await waitFor(() => usesLeftFor(politico)(rule) === 0, { message: "the use spent" });
		// Political Clout, for a Security pick at once.
		await giveFeats(politico, ["Political Clout"]);
		const clout = await waitFor(() => politico.system.rules.find((entry) => entry.key === "freeRequest" && entry.name === "Political Clout"), { message: "Political Clout" });
		count = game.messages.size;
		answerWith({ category: "S", caliber: 1, free: clout.ref });
		await withDice([[1, 20]], () => requestCheck(politico));
		const pick = await newMessage(count, (message) => message.getFlag(SYSTEM_ID, "pickItem")?.grant, "the invitation at once");
		expect(pick.rolls.length, "no Request check").toBe(0);
		expect(pick.content).not.toContain(loc("spycraft.request.denied"));
		expect(politico.system.gear.reserve.picks.S, "no Reserve pick spent").toBe(1);
	}, SLOW);

	it("The Political feats bring an invitation, an extradition and a legal immunity of Power Rating 6, never any pick of the category (F-183, p206, p290)", async () => {
		await setSetting("missionCaliber", 1);
		const agent = await classAgent("Politico", 1, [], { system: { gear: { reserve: { picks: { R: 0, S: 0, T: 0 } } } } });
		await giveFeats(agent, ["Political Clout", "Political Favors", "Political Immunity"]);
		const ruleNamed = (name) => waitFor(() => agent.system.rules.find((entry) => entry.key === "freeRequest" && entry.name === name), { message: name });
		const grantCard = async (name) => {
			const rule = await ruleNamed(name);
			const count = game.messages.size;
			answerWith({ category: "S", caliber: 1, free: rule.ref });
			await requestCheck(agent);
			return newMessage(count, (message) => message.getFlag(SYSTEM_ID, "pickItem")?.grant, `${name}'s card`);
		};
		const { addPickItem } = await import("../../module/actions/pick-items.js");

		stage("Political Clout: an invitation, offered at any Caliber, and only invitations");
		const clout = await grantCard("Political Clout");
		answerDialog((_dialog, element) => {
			const options = [...element.querySelectorAll("select option")].map((option) => option.textContent);
			expect(options.length > 0 && options.every((label) => /^Invitation/i.test(label)), `the invitations (${options.join(", ")})`).toBe(true);
			return undefined;
		});
		const invitation = await addPickItem(clout);
		expect(invitation?.name).toMatch(/^Invitation/);

		stage("Political Immunity: the legal immunity at Power Rating 6 (Caliber IV), at mission Caliber I");
		const immunity = await addPickItem(await grantCard("Political Immunity"));
		expect([immunity?.name, immunity?.system.powerRating, immunity?.system.caliber]).toEqual(["Legal help, immunity", "6", 4]);

		stage("Political Favors: an extradition, which no table lists, at Power Rating 6");
		const extradition = await addPickItem(await grantCard("Political Favors"));
		expect([extradition?.name, extradition?.system.powerRating]).toEqual([loc("spycraft.request.extradition.name"), "6"]);
		expect(extradition.system.pick.source).toBe("request");

		// Once a mission each.
		expect(usesLeftFor(agent)(await ruleNamed("Political Favors"))).toBe(0);
	}, SLOW);

	it("Procure's Caliber counts in a city as Where the agent is says, with no second box, and a refusal names it (F-211, p40)", async () => {
		await setSetting("missionCaliber", 3);
		const intruder = await classAgent("Intruder", 6, [["Criminal Mind", "procure"]], { system: { gear: { reserve: { picks: { W: 2 } } }, actionDice: { value: 10 } } });
		await ruleOf(intruder, "requestCaliberUp");
		answerDialog((_dialog, element) => {
			const boxes = [...element.querySelectorAll("input[name^='featRules']")].map((input) => input.closest("label, .form-group")?.textContent ?? "");
			expect(boxes.some((words) => words.includes("Procure")), "no Procure box").toBe(false);
			fill(element, { category: "W", caliber: 4, diceSpent: 4, location: "town" });
			return undefined;
		});
		const before = game.messages.size;
		await withDice([[20, 20]], () => requestCheck(intruder));
		expect(game.messages.size, "refused outside a city").toBe(before);
		expect(intruder.system.gear.reserve.picks.W, "no pick spent").toBe(2);

		answerWith({ category: "W", caliber: 4, diceSpent: 4, location: "city" });
		const count = game.messages.size;
		await withDice([[20, 20], [1, 20], [1, 20], [1, 20]], () => requestCheck(intruder));
		// The Request is made (granted or not, by the roll): Procure's Caliber counted in the city.
		await newMessage(count, (message) => message.content.includes("Caliber IV"), "the Caliber IV Request made");
		await waitFor(() => intruder.system.gear.reserve.picks.W === 1, { message: "the Reserve pick spent" });
	}, SLOW);

	it("Improvisation makes a Common Item with no Gear check and no Reserve item, even with none left (p40)", async () => {
		const intruder = await classAgent("Intruder", 6, [["Criminal Mind", "improvisation"]], { system: { gear: { reserve: { items: 0 } } } });
		const rule = await ruleOf(intruder, "gearCheckSure");
		const left = usesLeftFor(intruder)(rule);
		expect(left, "uses for the starting dice").toBeGreaterThan(0);
		const count = game.messages.size;
		answerWith({}, ["Improvisation"]);
		await withDice(everyDie(1), () => gearCheck(intruder));
		const card = await newMessage(count, (message) => message.content.includes(loc("spycraft.gearCheck.improvised", { names: rule.name })), "the improvised item");
		expect(card.rolls.length, "no roll").toBe(0);
		await waitFor(() => usesLeftFor(intruder)(rule) === left - 1, { message: "a use spent" });
		expect(intruder.system.gear.reserve.items).toBe(0);
	}, SLOW);

	it("Quick Change makes a disguise a free action with no kit (p36)", async () => {
		const faceman = await classAgent("Faceman", 3);
		const rule = await ruleOf(faceman, "checkTimeFree");
		answerWith({ dc: "10" }, ["Quick Change"]);
		const card = await withDice([[15, 20]], () => rollSkillCheck(faceman, "falsify", { check: "disguise" }));
		expect(cardState(card).time?.unit).toBe("free");
		expect(cardState(card).time?.free).toBe(true);
		await waitFor(() => game.messages.get(card.id).content.includes(loc("spycraft.check.timeFree")), { message: "the free action on the card" });
		await waitFor(() => usesLeftFor(faceman)(rule) === 1, { message: "one use spent for both rules" });
	}, SLOW);

	it("No Fear II resists stress by the class level for Wis modifier + 1 rounds (p83)", async () => {
		const stuntman = await classAgent("Stuntman", 7, [], { system: { attributes: { wis: { base: 14 } } } });
		const action = await ruleOf(stuntman, "noFear", "action");
		expect(action.rounds).toBe(3);
		const before = Number(stuntman.system.combat?.resistances?.stress) || 0;
		expect(await useFeatAction(stuntman, action.ref)).toBe(true);
		await waitFor(() => stuntman.statuses.has("noFear"), { message: "No Fear's status" });
		await waitFor(() => (Number(stuntman.system.combat?.resistances?.stress) || 0) === before + 7,
			{ message: "stress resistance + 7" });
	}, SLOW);

	it("Fight Club lends a Melee or Unarmed Combat feat to the Brawler's side for the combat (p68)", async () => {
		releaseTargets();
		const brawler = await classAgent("Brawler", 8);
		await giveFeats(brawler, ["Brawling Basics"]);
		const friend = await makeActor("agent", { ...linked, name: "Smoke Club Friend" });
		await viewScene([{ actor: brawler, x: 2, y: 2, disposition: FRIENDLY }, { actor: friend, x: 4, y: 2, disposition: FRIENDLY }]);
		const action = await waitFor(() => brawler.system.rules.find((rule) => rule.lend?.per === "combat"), { message: "Fight Club" });
		// Outside a fight it's refused.
		expect(await useFeatAction(brawler, action.ref)).toBe(false);
		const combat = await fight([tokenOf(brawler), tokenOf(friend)], [20, 10]);
		await combat.startCombat();
		answerDialog(() => undefined);
		expect(await useFeatAction(brawler, action.ref)).toBe(true);
		await waitFor(() => friend.items.some((item) => item.name === "Brawling Basics" && item.flags?.[SYSTEM_ID]?.lent?.per === "combat"), { message: "Brawling Basics lent" });
		await combat.delete();
		await waitFor(() => !friend.items.some((item) => item.name === "Brawling Basics"), { message: "the lent copy gone with the fight" });
	}, SLOW);

	it("Tactical Commander leads a Joint Action with more teammates than Cha allows and no Tactics check (p72)", async () => {
		const leader = await classAgent("Counter-Terrorist", 8, [], { system: { attributes: { cha: { base: 10 } } } });
		const rule = await ruleOf(leader, "jointCommand");
		const mates = await Promise.all([1, 2, 3].map((index) => makeActor("agent", { ...linked, name: `Smoke Mate ${index}` })));
		await viewScene([leader, ...mates].map((actor, index) => ({ actor, x: 2 + index, y: 2, disposition: FRIENDLY })));
		const combat = await fight([leader, ...mates].map((actor) => tokenOf(actor)), [20, 15, 10, 5]);
		await combat.startCombat();
		const leading = combat.combatants.find((entry) => entry.actorId === leader.id);
		const others = mates.map((mate) => combat.combatants.find((entry) => entry.actorId === mate.id));
		const count = game.messages.size;
		answerDialog(() => "yes");
		await jointAction(leading, others);
		await waitFor(() => others.every((member) => member.system.jointLeader === leading.id), { message: "the team led" });
		expect(game.messages.contents.slice(count).some((message) => cardState(message)?.jointAction), "no Tactics check").toBe(false);
		await waitFor(() => usesLeftFor(leader)(rule) === 0, { message: "the use spent" });
		await combat.delete();
	}, SLOW);

	it("Know It All takes 2 temporary Advanced Skill feats for the mission (p44)", async () => {
		const scientist = await classAgent("Scientist", 10);
		const action = await waitFor(() => scientist.system.rules.find((rule) => rule.temporaryFeat?.count === 2), { message: "Know It All" });
		// Every prerequisite counts as met here; the GC checks them in play.
		answerDialog(() => undefined);
		answerDialog(() => undefined);
		expect(await useFeatAction(scientist, action.ref)).toBe(true);
		await waitFor(() => scientist.items.filter((item) => item.type === "feat" && item.flags?.[SYSTEM_ID]?.lent?.per === "mission").length === 2,
			{ message: "the temporary feats" });
	}, SLOW);

	it("Serendipity asks the GC for a lucky break, refused for 4 action dice (p43)", async () => {
		const pointman = await classAgent("Pointman", 14);
		const action = await waitFor(() => pointman.system.rules.find((rule) => rule.hintAs === "luckyBreak"), { message: "Serendipity" });
		const count = game.messages.size;
		expect(await useFeatAction(pointman, action.ref)).toBe(true);
		const card = await newMessage(count, (message) => message.content.includes(pointman.name) && message.getFlag(SYSTEM_ID, "hint"), "the lucky break card");
		expect(card.getFlag(SYSTEM_ID, "hint").dice).toBe(4);
		expect(card.getFlag(SYSTEM_ID, "hint").kind).toBe("luckyBreak");
		const element = await waitFor(() => document.querySelector(`[data-message-id="${card.id}"] [data-hint-action=give]`), { message: "the GC's buttons" });
		expect(element.textContent).toContain(loc("spycraft.origins.hint.luckyBreak.give"));
	}, SLOW);

	it("Cheat Death turns a failed check into the DC + 1, once a session (p83)", async () => {
		const stuntman = await classAgent("Stuntman", 10);
		const rule = await ruleOf(stuntman, "cheatDeath");
		answerWith({ dc: "30" });
		const card = await withDice([[3, 20]], () => rollSkillCheck(stuntman, "athletics", { check: "climb" }));
		await setDc(card, 30);
		expect(cardOutcome(current(card)).success).toBe(false);
		answerDialog(() => "yes");
		await clickCard(card, "[data-check-action=cheatDeath]");
		await waitFor(() => current(card).cheatedDeath, { message: "the result set" });
		expect(cardOutcome(current(card)).success).toBe(true);
		expect(cardOutcome(current(card)).result).toBe(31);
		await waitFor(() => usesLeftFor(stuntman)(rule) === 0, { message: "the use spent" });
		// The next failure this session offers no button.
		answerWith({ dc: "30" });
		const next = await withDice([[3, 20]], () => rollSkillCheck(stuntman, "athletics", { check: "climb" }));
		await setDc(next, 30);
		expect(cardState(next).cheatDeath, "no use left as it was rolled").toBeFalsy();
	}, SLOW);
});
