/**
 * M111: ask boxes the system can now answer. Absolute Certainty's +2 after a contest won on Resolve (p32); Mark keeping
 * its target for A Sucker Born Every Minute (p70, p205); a won Feint for Side Stance's next attack, used up by it (p180);
 * Intense Stance's idle round (p182); Game Hunter, Coiled Stance and Old School read from the target (p45, p187, p211);
 * a cover identity marked in use for Superior Documentation (p211); Unfair Advantage's insight (p203); Local Hero's
 * Networking in a contest (p209); and a temporary feat held to the Intel Phase (p37).
 *
 * The classes and feats come from the compendium.
 */
import { postContest, registerContestKind } from "../../module/actions/contest.js";
import { previewCheck } from "../../module/actions/check.js";
import { activeMarks, rollRules, rollerContext, targetContext, useFeatAction } from "../../module/actions/feat-rules.js";
import { startManeuver } from "../../module/actions/maneuvers.js";
import { setIntelPhase } from "../../module/actions/mission.js";
import { rollAttack } from "../../module/actions/attack.js";
import { cardState } from "../../module/chat/check-card.js";
import { abilityKey } from "../../module/rules/classes.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import {
	SLOW, clickCard, everyDie, fight, fillNext, giveFeats, linked, loc, newMessage, releaseTargets, rendered, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/**
 * An agent with levels in one compendium class, and options picked for its abilities.
 * @param {string} name
 * @param {number} levels
 * @param {[string, string][]} [picks] Ability names and option keys.
 * @returns {Promise<Actor>}
 */
async function classAgent(name, levels, picks = []) {
	const agent = await makeActor("agent", { ...linked, name: `Smoke ${name}` });
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

/** The agent's rule with this id or key, once their rules hold it. */
const ruleOf = (actor, id) => waitFor(() => actor.system.rules?.find((rule) => rule.id === id || rule.key === id), { timeout: 20_000, message: `the ${id} rule` });

const contestOf = (message) => message?.flags?.[SYSTEM_ID]?.contest ?? null;

/** Register a test contest kind whose sides roll these skills, and whose resolve ends it. */
function contestKind(key, skills) {
	registerContestKind(key, {
		title: () => `Smoke ${key}`,
		check: (_state, side) => ({ skill: skills[side.key], attribute: skills[`${side.key}Attribute`] ?? "wis" }),
		roller: (_state, side) => side.members[0].uuid,
		resolve: async () => ({ over: true })
	});
}

/** Post a test contest between two characters. */
const contestBetween = (kind, a, b) => postContest({
	kind,
	sides: [
		{ key: "a", name: a.name, members: [{ uuid: a.uuid, name: a.name }] },
		{ key: "b", name: b.name, members: [{ uuid: b.uuid, name: b.name }] }
	]
});

/** The check card a contest's side rolled. */
const sideCard = (contest, side) => game.messages.contents.findLast((message) => cardState(message)?.contest?.message === contest.id && cardState(message).contest.side === side);

/** Roll a contest's side at a set natural, answering any question first. */
async function rollSide(contest, side, face, { answer = null } = {}) {
	if (answer) answerDialog(() => answer);
	await withDice(everyDie(face), async () => {
		await clickCard(contest, `[data-contest-action=roll][data-side=${side}]`);
		await waitFor(() => sideCard(contest, side), { message: `side ${side}'s check` });
	});
	return sideCard(contest, side);
}

/** Resolve a contest and wait for it to end. */
async function resolve(contest) {
	await rendered(contest, (html) => html.querySelector("[data-contest-action=resolve]"));
	await clickCard(game.messages.get(contest.id), "[data-contest-action=resolve]");
	await waitFor(() => contestOf(game.messages.get(contest.id))?.over, { message: "the contest over" });
}

/** An agent beside a special NPC (the agent at 5,5, the NPC at 6,5), the NPC targeted, in a started combat if asked. */
async function face({ combat = false, agent }) {
	releaseTargets();
	const npc = await makeActor("npc", { system: { category: "special" } });
	await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }]);
	await tokensDrawn(agent, npc);
	tokenOf(npc).setTarget(true, { releaseOthers: true });
	let fightOn = null;
	if (combat) {
		fightOn = await fight([tokenOf(agent), tokenOf(npc)], [20, 10]);
		await fightOn.startCombat();
	}
	return { npc, foe: tokenOf(npc).actor, combat: fightOn };
}

/** Record the warnings shown while the body runs. */
async function warnings(body) {
	const seen = [];
	const original = ui.notifications.warn;
	ui.notifications.warn = (message, ...rest) => {
		seen.push(String(message));
		return original.call(ui.notifications, message, ...rest);
	};
	try {
		await body();
	} finally {
		ui.notifications.warn = original;
	}
	return seen;
}

describe("M111 ask boxes the system can answer", () => {
	it("Absolute Certainty: a contest won on Resolve gives +2 morale in the next opposed check against that opponent, this scene (p32)", async () => {
		contestKind("smokeStare", { a: "resolve", b: "resolve" });
		contestKind("smokeHaggle", { a: "bluff", b: "senseMotive", aAttribute: "cha" });
		const advocate = await classAgent("Advocate", 1);
		await ruleOf(advocate, "certainty");
		const [rival, stranger] = await Promise.all([makeActor("agent", { name: "Smoke rival" }), makeActor("agent", { name: "Smoke stranger" })]);
		const stare = await contestBetween("smokeStare", advocate, rival);
		await rollSide(stare, "a", 18);
		await rollSide(stare, "b", 2);
		await resolve(stare);
		await waitFor(() => (advocate.getFlag(SYSTEM_ID, "resolveWins") ?? []).some((entry) => entry.uuid === rival.uuid), { message: "the rival kept" });
		const morale = (card) => cardState(card).modifiers.filter((modifier) => modifier.type === "morale" && modifier.value === 2).length;
		const against = await rollSide(await contestBetween("smokeHaggle", advocate, rival), "a", 10);
		expect(morale(against), JSON.stringify(cardState(against).modifiers)).toBe(1);
		const otherwise = await rollSide(await contestBetween("smokeHaggle", advocate, stranger), "a", 10);
		expect(morale(otherwise), "not against a stranger").toBe(0);
		expect(cardState(against).bonus).toBe(cardState(otherwise).bonus + 2);
	}, SLOW);

	it("A Sucker Born Every Minute: Mark keeps its target, whose Bluff error range drops by 1 for the mission (p70, p205)", async () => {
		const con = await classAgent("Con Artist", 2);
		await giveFeats(con, ["Mark"]);
		const mark = await ruleOf(con, "markRead");
		const target = await makeActor("agent", { ...linked, name: "Smoke rube" });
		releaseTargets();
		await viewScene([{ actor: con, x: 2, y: 2 }, { actor: target, x: 4, y: 2 }]);
		await tokensDrawn(con, target);
		tokenOf(target).setTarget(true, { releaseOthers: true });
		await waitFor(() => game.user.targets.first()?.actor === target, { message: "the target" });
		const errorOf = (who) => rollRules(con, "skill", { ...rollerContext(con), skill: "bluff", target: targetContext(who, con) }).error;
		expect(errorOf(target), "before Mark").toBe(0);
		fillNext({ skill0: "bluff", skill1: "notice", skill2: "computers" });
		expect(await useFeatAction(con, mark.ref)).toBe(true);
		await waitFor(() => (con.getFlag(SYSTEM_ID, "conMarked") ?? []).some((entry) => entry.uuid === target.uuid), { message: "the target kept" });
		expect(errorOf(target)).toBe(-1);
		const stranger = await makeActor("agent", { name: "Smoke stranger" });
		expect(targetContext(stranger, con).conMarked).toBe(false);
	}, SLOW);

	it("Side Stance: a won Feint gives the next attack on that opponent its sneak attack die, and the attack uses it up (p180)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { skills: { sleightOfHand: { bought: [4] } } } });
		await giveFeats(agent, ["Fencing Basics"]);
		const stance = await ruleOf(agent, "sideStance");
		await agent.update({ "system.stance": stance.ref });
		const { foe } = await face({ combat: true, agent });
		const count = game.messages.size;
		await startManeuver(agent, "feint");
		const contest = await newMessage(count, (message) => contestOf(message)?.kind === "maneuver", "the Feint card");
		await rollSide(contest, "a", 20);
		await rollSide(contest, "b", 2);
		await resolve(contest);
		await waitFor(() => targetContext(foe, agent).feinted, { message: "the Feint kept" });
		const sneak = () => rollRules(agent, "attack", { ...rollerContext(agent), target: targetContext(foe, agent) }, { scope: "attack" }).effects.sneakDice ?? 0;
		expect(sneak()).toBe(1);
		const before = game.messages.size;
		fillNext({ action: "standardAttack" });
		await withDice(everyDie(10), () => rollAttack(agent));
		await newMessage(before, (message) => cardState(message)?.attack, "the attack");
		await waitFor(() => !targetContext(foe, agent).feinted, { message: "the Feint used up" });
		expect(sneak()).toBe(0);
	}, SLOW);

	it("Intense Stance: a round in the stance without an attack check readies +2 melee attack and damage for the next (p182)", async () => {
		const agent = await makeActor("agent", linked);
		await giveFeats(agent, ["Whip Basics"]);
		const stance = await ruleOf(agent, "intenseStance");
		await agent.update({ "system.stance": stance.ref });
		const { combat } = await face({ combat: true, agent });
		const melee = () => rollRules(agent, "attack", { ...rollerContext(agent), weapon: { kind: "melee", melee: true, ranged: false } }).modifiers
			.filter((modifier) => modifier.value === 2).length;
		expect(melee(), "not before the idle round").toBe(0);
		const round = combat.round;
		await combat.nextRound();
		await waitFor(() => combat.round === round + 1 && activeMarks(agent).includes("intenseReady"), { message: "the mark for the next round" });
		expect(melee()).toBe(1);
	}, SLOW);

	it("Game Hunter, Coiled Stance and Old School read the character they're against (p45, p187, p211)", async () => {
		const scout = await classAgent("Scout", 6, [["Huntsman", "gameHunter"]]);
		await ruleOf(scout, "gameHunter");
		const animal = await makeActor("npc", { name: "Smoke hound", system: { category: "animal" } });
		const person = await makeActor("npc", { name: "Smoke poacher" });
		const threat = (who) => rollRules(scout, "attack", { ...rollerContext(scout), target: targetContext(who, scout) }).threat;
		expect(threat(animal)).toBe(3);
		expect(threat(person)).toBe(0);
		// Coiled Stance: the agent's Reflex bonus against a lower one.
		const brawler = await makeActor("agent", { ...linked, system: { attributes: { dex: { base: 18 } } } });
		await giveFeats(brawler, ["Brawling Basics"]);
		const coiled = await ruleOf(brawler, "coiledStance");
		await brawler.update({ "system.stance": coiled.ref });
		const slow = await makeActor("agent", { name: "Smoke slowcoach", system: { attributes: { dex: { base: 6 } } } });
		const unarmed = (who) => rollRules(brawler, "attack", { ...rollerContext(brawler), weapon: { kind: "unarmed", melee: true }, target: targetContext(who, brawler) })
			.modifiers.filter((modifier) => modifier.value === 2).length;
		expect(targetContext(slow, brawler).reflexBelow).toBe(true);
		expect(unarmed(slow)).toBe(1);
		const quick = await makeActor("agent", { name: "Smoke quickstep", system: { attributes: { dex: { base: 20 } } } });
		expect(targetContext(quick, brawler).reflexBelow).toBe(false);
		expect(unarmed(quick)).toBe(0);
		// Old School: a character sharing 3 feats at the mission's Threat Level or below.
		const veteran = await makeActor("agent", linked);
		await giveFeats(veteran, ["Old School", "Mark", "Fencing Basics", "Whip Basics"]);
		const peer = await makeActor("agent", { name: "Smoke peer" });
		await giveFeats(peer, ["Mark", "Fencing Basics", "Whip Basics"]);
		const facts = targetContext(peer, veteran);
		expect(facts.sharesTraining).toBe(true);
		expect(facts.withinThreat).toBe(true);
		const cha = rollRules(veteran, "skill", { ...rollerContext(veteran), skill: "impress", attribute: "cha", target: facts }).modifiers;
		expect(cha.some((modifier) => modifier.value === 4), JSON.stringify(cha)).toBe(true);
	}, SLOW);

	it("Superior Documentation: a cover identity marked in use from its sheet gives Bluff +1 (p211)", async () => {
		const agent = await makeActor("agent", linked);
		await giveFeats(agent, ["Superior Documentation"]);
		await ruleOf(agent, "bluff");
		const [cover] = await agent.createEmbeddedDocuments("Item", [{ name: "Cover identity", type: "gear", system: { category: "T", caliber: 2, powerRating: "2" } }]);
		await waitFor(() => cover.system.pickKind === "coverIdentity", { message: "a cover identity" });
		const bluff = () => previewCheck(agent, "bluff", null, "cha").bonus;
		const plain = bluff();
		expect(rollerContext(agent).coverIdentity).toBe(false);
		const press = async (play) => {
			await cover.sheet.render({ force: true });
			await waitFor(() => cover.sheet.element?.querySelector(`[data-play="${play}"]`), { message: `the ${play} button` });
			cover.sheet.element.querySelector(`[data-play="${play}"]`).click();
		};
		await press("useCover");
		await waitFor(() => rollerContext(agent).coverIdentity, { message: "the cover in use" });
		expect(bluff()).toBe(plain + 1);
		await press("stopCover");
		await waitFor(() => !rollerContext(agent).coverIdentity, { message: "the cover put away" });
		expect(bluff()).toBe(plain);
		await cover.sheet.close();
	}, SLOW);

	it("Unfair Advantage: an insight bonus with a skill check is 1 higher (p203)", async () => {
		const agent = await makeActor("agent", linked);
		await agent.createEmbeddedDocuments("Item", [{
			name: "Smoke insight", type: "feat",
			system: { waived: true, rules: [{ id: "insight", kind: "modifier", roll: "skill", type: "insight", value: 2, when: { skill: "notice" } }] }
		}]);
		await ruleOf(agent, "insight");
		const plain = previewCheck(agent, "notice", null, "wis").bonus;
		await giveFeats(agent, ["Unfair Advantage"]);
		await waitFor(() => agent.system.featEffects?.insightUp === 1, { message: "the effect" });
		expect(previewCheck(agent, "notice", null, "wis").bonus).toBe(plain + 1);
	}, SLOW);

	it("Local Hero: on home turf, a contest's Notice check aimed at the character may be opposed with Networking (p209)", async () => {
		contestKind("smokeSpot", { a: "notice", b: "sneak", bAttribute: "dex" });
		const hero = await makeActor("agent", { ...linked, name: "Smoke local" });
		await giveFeats(hero, ["Local Hero"]);
		const turf = await ruleOf(hero, "turf");
		const watcher = await makeActor("agent", { name: "Smoke watcher" });
		// Off home turf, nothing is asked: the side rolls its own skill.
		const away = await rollSide(await contestBetween("smokeSpot", watcher, hero), "b", 10);
		expect(cardState(away).skill).toBe("sneak");
		expect(await useFeatAction(hero, turf.ref)).toBe(true);
		await waitFor(() => activeMarks(hero).includes("homeTurf"), { message: "the home turf mark" });
		const home = await rollSide(await contestBetween("smokeSpot", watcher, hero), "b", 10, { answer: "yes" });
		expect(cardState(home).skill).toBe("networking");
	}, SLOW);

	it("A temporary feat's pick is refused outside the Intel Phase, and offered in it (p37)", async () => {
		const faceman = await classAgent("Faceman", 6);
		const pick = await waitFor(() => faceman.system.rules.find((rule) => rule.kind === "action" && rule.key === "temporaryFeat"), { message: "the pick" });
		expect(pick.intelPhase).toBe(true);
		await setIntelPhase(false);
		const intelOnly = loc("spycraft.featRules.intelOnly", { name: pick.name, text: pick.text });
		const outside = await warnings(async () => expect(await useFeatAction(faceman, pick.ref)).toBe(false));
		expect(outside).toContain(intelOnly);
		await setIntelPhase(true);
		try {
			// The picker opens; closing it spends nothing.
			answerDialog(() => "cancel");
			const inside = await warnings(() => useFeatAction(faceman, pick.ref));
			expect(inside.includes(intelOnly), inside.join(" | ")).toBe(false);
		} finally {
			await setIntelPhase(false);
		}
	}, SLOW);
});
