/**
 * B6 of the live test's fixes: when in a fight something may be done, and how often (docs/plans/live-test-findings.md,
 * module/rules/fight-timing.js). Each test names the finding it would have caught.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { actionRefusal, mayTakeAction } from "../../module/actions/combat-actions.js";
import { removeStatuses } from "../../module/actions/conditions.js";
import { firstRound, useFeatAction, usesLeftFor } from "../../module/actions/feat-rules.js";
import { CARGO_FLAG } from "../../module/actions/guarding.js";
import { startManeuver } from "../../module/actions/maneuvers.js";
import { cardState } from "../../module/chat/check-card.js";
import { abilityKey } from "../../module/rules/classes.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, importFromPack, it, makeActor, waitFor } from "./harness.js";
import {
	PISTOL, SLOW, cardElement, everyDie, fight, fillNext, giveFeats, newMessage, pause, refusedWith, releaseTargets, rendered, tokenOf,
	tokensDrawn, viewScene, withDice, withSetting
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
const linked = { prototypeToken: { actorLink: true } };
const CLUB = "Club, light";
const isAttack = (message) => cardState(message)?.attack;
const REACTION = "[data-card-extra^=reaction-]";

/** An agent of a class at a level, the picks made, with linked tokens. */
async function classAgent(name, levels, picks = []) {
	const agent = await makeActor("agent", { ...linked, system: { actionDice: { value: 6 } } });
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

/** Weapons from the pack in the agent's hands. */
async function arm(agent, names) {
	const items = await giveItems(agent, "weapons", names);
	await agent.updateEmbeddedDocuments("Item", items.map((item) => ({ _id: item.id, "system.ready": "drawn" })));
	return items.map((item) => agent.items.get(item.id));
}

/** The actor's action rule with this key, once their rules hold it. */
const actionKeyed = (actor, key) => waitFor(() => actor.system.rules?.find((rule) => rule.kind === "action" && rule.key === key), { message: `the ${key} action` });

/**
 * The agent at 5,5 and the others beside it, the first targeted, in a started fight at the counts given (the agent's
 * first).
 */
async function inFight(agent, others, counts) {
	releaseTargets();
	await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY },
		...others.map((entry, index) => ({ disposition: HOSTILE, x: 6, y: 5 + index, ...entry }))]);
	await tokensDrawn(agent, ...others.map((entry) => entry.actor));
	tokenOf(others[0].actor).setTarget(true, { releaseOthers: true });
	const tokens = [agent, ...others.map((entry) => entry.actor)].map(tokenOf);
	const combat = await fight(tokens, counts);
	await combat.startCombat();
	const of = (actor) => combat.combatants.find((entry) => entry.actorId === actor.id);
	return { combat, of };
}

/** Step the tracker on until the actor's count in a round comes round. */
async function untilCount(combat, actor, round) {
	for (let step = 0; step < 8 && !(combat.round === round && combat.combatant?.actorId === actor.id); step++) {
		const at = `${combat.round}:${combat.turn}`;
		await combat.nextTurn();
		await waitFor(() => `${combat.round}:${combat.turn}` !== at, { message: "the next turn" });
	}
	expect(combat.round === round && combat.combatant?.actorId === actor.id, `${actor.name}'s count in round ${round}`).toBe(true);
}

/** Attack at a set natural roll, answering the dialog; resolves with the card. */
async function attack(actor, natural, values = {}, weapon = null) {
	const count = game.messages.size;
	fillNext(values);
	await withDice(everyDie(natural), () => rollAttack(actor, { weapon }));
	return newMessage(count, isAttack, "the attack card");
}

/** A feat's or ability's final attack, the dialog answered with its defaults. */
async function finalFrom(actor, ref) {
	fillNext({});
	return withDice(everyDie(15), () => useFeatAction(actor, ref));
}

describe("B6 the start of the Initiative Count", () => {
	it("F-111: Follow-Up Shot comes once, at the count's start; Hail of Fire's second shot follows it, then neither (p183–184)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { actionDice: { value: 4 } } });
		await giveFeats(agent, ["Follow-Up Shot", "Hail of Fire"]);
		const [pistol] = await arm(agent, [PISTOL]);
		const follow = await actionKeyed(agent, "followUpShot");
		const hail = await actionKeyed(agent, "hailOfFire");
		expect(follow).toMatchObject({ ownCount: true, countStart: true });
		const npc = await makeActor("npc", { system: { category: "special" } });
		const { combat, of } = await inFight(agent, [{ actor: npc }], [20, 10]);
		await waitFor(() => of(agent).system.turnStarted === combat.round, { message: "the count's start recorded" });
		const count = game.messages.size;
		expect(await finalFrom(agent, follow.ref), "the first shot").toBe(true);
		await newMessage(count, isAttack, "the follow-up shot");
		expect(await finalFrom(agent, hail.ref), "Hail of Fire's second").toBe(true);
		await refusedWith("spycraft.featRules.countAlready", { name: follow.text }, () => useFeatAction(agent, follow.ref));
		expect(of(agent).system.finalAttacks, "two final attacks, not more").toBe(2);
		// The next round, an attack first closes the count's start.
		await untilCount(combat, agent, 2);
		await waitFor(() => of(agent).system.turnStarted === 2, { message: "round 2's count recorded" });
		await attack(agent, 15, { action: "standardAttack" }, pistol.id);
		await waitFor(() => of(agent).system.actions > of(agent).system.countActions, { message: "the attack counted" });
		await refusedWith("spycraft.featRules.countLate", { name: follow.text }, () => useFeatAction(agent, follow.ref));
		await combat.delete();
	}, SLOW);
});

describe("B6 on your own Initiative Count", () => {
	it("F-221, F-140: Trigger-Happy and Combat Expertise wait for the holder's count; Combat Expertise trades up to +6 (p85, p174)", async () => {
		const agent = await classAgent("Triggerman", 1);
		await giveFeats(agent, ["Combat Expertise"]);
		await arm(agent, [PISTOL]);
		const trigger = await actionKeyed(agent, "triggerHappy");
		const expertise = await actionKeyed(agent, "expertise");
		expect(expertise.input.max, "the trade stops where the dodge bonus does").toBeLessThanOrEqual(6);
		const npc = await makeActor("npc", { system: { category: "special" } });
		const { combat, of } = await inFight(agent, [{ actor: npc }], [10, 20]);
		await waitFor(() => combat.combatant?.actorId === npc.id, { message: "the NPC's turn" });
		const dice = agent.system.actionDice.value;
		await refusedWith("spycraft.combat.notYourTurn", { name: of(agent).name }, () => useFeatAction(agent, trigger.ref));
		expect(agent.system.actionDice.value, "no die spent").toBe(dice);
		await refusedWith("spycraft.combat.notYourTurn", { name: of(agent).name }, () => useFeatAction(agent, expertise.ref));
		expect(agent.system.marks.some((mark) => mark.key === "expertise"), "no trade made").toBe(false);
		await combat.delete();
	}, SLOW);
});

describe("B6 the start of a round", () => {
	it("F-281: Synchronized is refused once anyone has acted this round (p39)", async () => {
		const hacker = await classAgent("Hacker", 10);
		const action = await waitFor(() => hacker.system.rules?.find((rule) => rule.kind === "action" && rule.synchronized), { message: "Synchronized" });
		const ally = await makeActor("agent", linked);
		const foe = await makeActor("npc", { system: { category: "special" } });
		const { combat, of } = await inFight(hacker, [{ actor: foe }, { actor: ally, disposition: FRIENDLY, x: 5, y: 6 }], [5, 20, 15]);
		await of(foe).update({ "system.spent": 1, "system.actions": 1 });
		await refusedWith("spycraft.teamwork.syncLate", {}, () => useFeatAction(hacker, action.ref));
		expect(combat.getFlag(SYSTEM_ID, "synchronized")?.round === combat.round, "nobody backed").toBe(false);
		await combat.delete();
	}, SLOW);

	it("F-282: Overrun comes only as the fight's first round starts, and on a Terrain feat's ground (p46)", async () => {
		const scout = await classAgent("Scout", 14);
		await giveFeats(scout, ["Forest Training"]);
		const overrun = await actionKeyed(scout, "overrun");
		expect(overrun).toMatchObject({ opening: true, coveredTerrain: true });
		const foe = await makeActor("npc", { system: { category: "special" } });
		const { combat, of } = await inFight(scout, [{ actor: foe }], [20, 10]);
		await withSetting("mapReadingTerrain", true, async () => {
			await canvas.scene.setFlag(SYSTEM_ID, "terrain", "desert");
			await refusedWith("spycraft.featRules.notNow", { name: overrun.name, text: overrun.text }, () => useFeatAction(scout, overrun.ref));
			await canvas.scene.setFlag(SYSTEM_ID, "terrain", "forest");
			// Round 1, once someone has acted.
			await of(foe).update({ "system.actions": 1 });
			await refusedWith("spycraft.featRules.openingOnly", { name: overrun.text }, () => useFeatAction(scout, overrun.ref));
			await of(foe).update({ "system.actions": 0 });
			expect(await useFeatAction(scout, overrun.ref), "at the first round's start, in the forest").toBe(true);
		});
		await combat.nextRound();
		await waitFor(() => combat.round === 2, { message: "round 2" });
		// The session's use given back, so the round is all that bars it: the uses are counted first.
		await scout.update({ "system.featUses": [] });
		await withSetting("mapReadingTerrain", true, async () => {
			await refusedWith("spycraft.featRules.openingOnly", { name: overrun.text }, () => useFeatAction(scout, overrun.ref));
		});
		await combat.delete();
	}, SLOW);

	it("F-282 (rules as written): after a surprise round, the first standard round is too late for Overrun (p46)", async () => {
		const scout = await classAgent("Scout", 14);
		await giveFeats(scout, ["Forest Training"]);
		const overrun = await actionKeyed(scout, "overrun");
		const foe = await makeActor("npc", { system: { category: "special" } });
		releaseTargets();
		await viewScene([{ actor: scout, x: 5, y: 5, disposition: FRIENDLY }, { actor: foe, x: 7, y: 5, disposition: HOSTILE }]);
		const combat = await fight(await tokensDrawn(scout, foe), [20, 10]);
		await combat.setSurpriseList([combat.combatants.find((entry) => entry.actorId === scout.id).id]);
		await combat.startCombat();
		await waitFor(() => combat.isSurpriseRound, { message: "the surprise round" });
		await combat.nextRound();
		await waitFor(() => combat.round === 2, { message: "the first standard round" });
		await withSetting("mapReadingTerrain", true, async () => {
			await canvas.scene.setFlag(SYSTEM_ID, "terrain", "forest");
			await refusedWith("spycraft.featRules.openingOnly", { name: overrun.text }, () => useFeatAction(scout, overrun.ref));
		});
		await combat.delete();
	}, SLOW);

	it("F-315: the round after First Strike refuses every action, with the budget dial off (p72)", async () => {
		const ct = await classAgent("Counter-Terrorist", 10);
		const rule = await waitFor(() => ct.system.rules?.find((entry) => entry.kind === "action" && entry.firstStrike), { message: "First Strike" });
		const npc = await makeActor("npc", { system: { category: "special" } });
		const { combat, of } = await inFight(ct, [{ actor: npc }], [8, 20]);
		expect(await useFeatAction(ct, rule.ref)).toBe(true);
		await waitFor(() => of(ct).system.idleRound === combat.round + 1, { message: "next round marked idle" });
		await combat.nextRound();
		await waitFor(() => combat.round === 2, { message: "round 2" });
		await withSetting("budgetDial", "off", async () => {
			expect(actionRefusal(ct, "standardAttack", { turn: false })?.key).toBe("spycraft.classAbilities.firstStrike.idle");
			await refusedWith("spycraft.classAbilities.firstStrike.idle", { name: ct.name }, () => mayTakeAction(ct, "aim", { turn: false }));
		});
		await combat.delete();
	}, SLOW);
});

describe("B6 the opening rounds", () => {
	it("F-311: Shoot First's doubled dice last into the first standard round after a surprise round (p71)", async () => {
		const agent = await makeActor("agent", linked);
		const npc = await makeActor("npc", { system: { category: "special" } });
		releaseTargets();
		await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 7, y: 5, disposition: HOSTILE }]);
		const tokens = await tokensDrawn(agent, npc);
		const combat = await fight(tokens, [20, 10]);
		await combat.setSurpriseList([combat.combatants.find((entry) => entry.actorId === agent.id).id]);
		await combat.startCombat();
		await waitFor(() => combat.isSurpriseRound, { message: "the surprise round" });
		expect(combat.firstStandardRound).toBe(2);
		expect(firstRound(), "the surprise round").toBe(true);
		await combat.nextRound();
		await waitFor(() => combat.round === 2, { message: "round 2" });
		expect(firstRound(), "the first standard round").toBe(true);
		await combat.nextRound();
		await waitFor(() => combat.round === 3, { message: "round 3" });
		expect(firstRound(), "the second standard round").toBe(false);
		await combat.delete();
	}, SLOW);
});

describe("B6 what answers an attack card", () => {
	it("F-114: a card's reactions go with its round (p174, p184)", async () => {
		const agent = await makeActor("agent", linked);
		await giveFeats(agent, ["Combat Instincts"]);
		const npc = await importFromPack("npcs", "Thug");
		releaseTargets();
		await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }]);
		const tokens = await tokensDrawn(agent, npc);
		const combat = await fight(tokens, [10, 20]);
		await combat.startCombat();
		// Not flat-footed, as the fight's start leaves everyone, since Combat Instincts needs that (p174).
		await removeStatuses(agent, ["flatFooted"]);
		await waitFor(() => !agent.statuses.has("flatFooted"), { message: "the agent not flat-footed" });
		tokenOf(agent).setTarget(true, { releaseOthers: true });
		const missed = await attack(npc, 2);
		await rendered(missed, (element) => element.querySelector(REACTION));
		await combat.nextRound();
		await waitFor(() => combat.round === 2, { message: "round 2" });
		ui.chat?.updateMessage?.(game.messages.get(missed.id));
		await pause(500);
		expect(cardElement(missed)?.querySelector(REACTION), "no strike back a round later").toBeFalsy();
		await combat.delete();
	}, SLOW);

	it("F-114: a card's reactions go with the turn it was made in: the book's answer at once (p174)", async () => {
		const agent = await makeActor("agent", linked);
		await giveFeats(agent, ["Combat Instincts"]);
		const npc = await importFromPack("npcs", "Thug");
		releaseTargets();
		await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }]);
		const tokens = await tokensDrawn(agent, npc);
		const combat = await fight(tokens, [10, 20]);
		await combat.startCombat();
		// Not flat-footed, as the fight's start leaves everyone, since Combat Instincts needs that (p174).
		await removeStatuses(agent, ["flatFooted"]);
		await waitFor(() => !agent.statuses.has("flatFooted"), { message: "the agent not flat-footed" });
		tokenOf(agent).setTarget(true, { releaseOthers: true });
		const missed = await attack(npc, 2);
		await rendered(missed, (element) => element.querySelector(REACTION));
		await combat.nextTurn();
		await waitFor(() => combat.combatant?.actor?.id === agent.id, { message: "the agent's turn" });
		ui.chat?.updateMessage?.(game.messages.get(missed.id));
		await pause(500);
		expect(cardElement(missed)?.querySelector(REACTION), "no strike back once the turn has passed").toBeFalsy();
		await combat.delete();
	}, SLOW);

	it("F-252: Strut is the half action right after the threat, not after another attack (p68)", async () => {
		const brawler = await classAgent("Brawler", 3, [["Ploy", "strut"]]);
		const [club] = await arm(brawler, [CLUB]);
		await waitFor(() => brawler.system.rules?.some((rule) => rule.kind === "reaction" && rule.next), { message: "Strut" });
		const npc = await makeActor("npc", { system: { category: "special" } });
		const { combat } = await inFight(brawler, [{ actor: npc }], [20, 10]);
		const threat = await attack(brawler, 20, { action: "standardAttack" }, club.id);
		await rendered(threat, (element) => element.querySelector(REACTION));
		await attack(brawler, 2, { action: "standardAttack" }, club.id);
		ui.chat?.updateMessage?.(game.messages.get(threat.id));
		await pause(500);
		expect(cardElement(threat)?.querySelector(REACTION), "no Strut after another attack").toBeFalsy();
		await combat.delete();
	}, SLOW);
});

describe("B6 half actions and the budget", () => {
	it("F-241: Surge of Speed's half action counts when nothing was spent yet; Tempo's gift is taken on the Tactician's count (p83, p177)", async () => {
		const tactician = await classAgent("Tactician", 5);
		await giveFeats(tactician, ["Surge of Speed"]);
		const surge = await actionKeyed(tactician, "surge");
		const teammate = await makeActor("agent", linked);
		const npc = await makeActor("npc", { system: { category: "special" } });
		const { combat, of } = await inFight(tactician, [{ actor: npc, x: 9 }, { actor: teammate, disposition: FRIENDLY, x: 5, y: 6 }], [20, 5, 10]);
		await withSetting("budgetDial", "enforce", async () => {
			fillNext({ choice: of(teammate).id });
			expect(await useFeatAction(tactician, surge.ref)).toBe(true);
			await waitFor(() => of(tactician).system.extraHalves === 1 && of(teammate).system.extraHalves === 1, { message: "a half action more each" });
			await of(tactician).update({ "system.spent": 2, "system.actions": 2 });
			expect(actionRefusal(tactician, "aim"), "a third half action").toBeNull();
			// The teammate, still to act, takes theirs now, on the Tactician's count, but not as an attack.
			expect(actionRefusal(teammate, "aim"), "the gift on the Tactician's count").toBeNull();
			expect(actionRefusal(teammate, "standardAttack")?.key).toBe("spycraft.strikes.surgeNoAttack");
			expect(mayTakeAction(teammate, "aim")).toBe(true);
		});
		await combat.delete();
	}, SLOW);

	it("F-241 (rules as written): Surge of Speed, a free action, waits for the Tactician's own count (p325, p177)", async () => {
		const tactician = await classAgent("Tactician", 5);
		await giveFeats(tactician, ["Surge of Speed"]);
		const surge = await actionKeyed(tactician, "surge");
		const npc = await makeActor("npc", { system: { category: "special" } });
		const { combat, of } = await inFight(tactician, [{ actor: npc, x: 9 }], [10, 20]);
		await waitFor(() => combat.combatant?.actorId === npc.id, { message: "the NPC's turn" });
		expect(await useFeatAction(tactician, surge.ref), "refused on another's count").toBe(false);
		expect(of(tactician).system.extraHalves).toBe(0);
		expect(usesLeftFor(tactician)(surge), "nothing spent").toBeGreaterThan(0);
		await combat.delete();
	}, SLOW);

	it("F-242: Wily's free Regroup isn't refused for want of room at enforce (p83)", async () => {
		const tactician = await classAgent("Tactician", 1);
		const npc = await makeActor("npc", { system: { category: "special" } });
		const { combat, of } = await inFight(tactician, [{ actor: npc }], [20, 10]);
		await withSetting("budgetDial", "enforce", async () => {
			await of(tactician).update({ "system.spent": 2, "system.actions": 2 });
			expect(actionRefusal(tactician, "regroup"), "Wily may make it free").toBeNull();
			expect(actionRefusal(tactician, "refresh")?.key, "nothing makes a Refresh free").toBe("spycraft.bookends.noRoom");
			// With no die to pay for Wily, nothing makes the Regroup free, and the round has no room for it.
			await tactician.update({ "system.actionDice.value": 0 });
			expect(actionRefusal(tactician, "regroup")?.key, "Wily can't be paid").toBe("spycraft.bookends.noRoom");
		});
		await combat.delete();
	}, SLOW);
});

describe("B6 Snake Strike, Horde Supremacy, Dueling Basics and You Better Think Again", () => {
	it("F-143: Snake Strike's free Feint draws the weapon its die goes with (p177)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { actionDice: { value: 4 } } });
		await giveFeats(agent, ["Quick Draw", "Snake Strike"]);
		const [club] = await giveItems(agent, "weapons", [CLUB]);
		await agent.items.get(club.id).update({ "system.ready": "stowed", "system.carried": true });
		const npc = await makeActor("npc", { system: { category: "special" } });
		const { combat } = await inFight(agent, [{ actor: npc }], [20, 10]);
		// Snake Strike's question, yes; one weapon to draw, so nothing more is asked.
		answerDialog(() => "yes");
		await startManeuver(agent, "feint");
		await waitFor(() => agent.items.get(club.id).system.ready === "drawn", { message: "the weapon drawn with the Feint" });
		await waitFor(() => agent.getFlag(SYSTEM_ID, "snakeDraw")?.weapon === club.id, { message: "kept for the die" });
		await combat.delete();
	}, SLOW);

	it("F-143 (rules as written): Snake Strike draws a weapon not used this combat, whether or not it was drawn before (p177)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { actionDice: { value: 4 } } });
		await giveFeats(agent, ["Quick Draw", "Snake Strike"]);
		const [club, pistol] = await giveItems(agent, "weapons", [CLUB, PISTOL]);
		await agent.updateEmbeddedDocuments("Item", [club, pistol].map((item) => ({ _id: item.id, "system.ready": "stowed", "system.carried": true })));
		const npc = await makeActor("npc", { system: { category: "special" } });
		const { combat, of } = await inFight(agent, [{ actor: npc }], [20, 10]);
		// The pistol was attacked with this combat; the club was drawn and put away, never used.
		await of(agent).update({ "system.usedWeapons": [pistol.id], "system.readied": [club.id] });
		// Snake Strike's question, yes; only the club may be drawn, so nothing more is asked.
		answerDialog(() => "yes");
		await startManeuver(agent, "feint");
		await waitFor(() => agent.items.get(club.id).system.ready === "drawn", { message: "the unused club drawn" });
		expect(agent.items.get(pistol.id).system.ready, "the pistol, used this combat, stays stowed").toBe("stowed");
		await combat.delete();
	}, SLOW);

	it("F-143: Snake Strike's free draw from a concealed holster still takes 2 off the count, and charges nothing (p177, p318)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { actionDice: { value: 4 } } });
		await giveFeats(agent, ["Quick Draw", "Snake Strike"]);
		const [pistol] = await giveItems(agent, "weapons", [PISTOL]);
		const [holster] = await giveItems(agent, "upgrades", ["Holster, concealed"]);
		await holster.update({ "system.installedIn": pistol.id });
		await waitFor(() => agent.items.get(pistol.id).system.handling.readyCount === -2, { message: "the holster's −2" });
		await agent.items.get(pistol.id).update({ "system.ready": "stowed", "system.carried": true });
		const npc = await makeActor("npc", { system: { category: "special" } });
		const { combat, of } = await inFight(agent, [{ actor: npc }], [20, 10]);
		const spent = of(agent).system.spent;
		// The changes readying weapons has given the agent's count this round.
		const readyFluid = () => Object.values(of(agent).system.pending ?? {}).flat().filter((entry) => entry.event === "ready").map((entry) => entry.value);
		// Snake Strike's question, yes; one weapon to draw, so nothing more is asked.
		answerDialog(() => "yes");
		await startManeuver(agent, "feint");
		await waitFor(() => agent.items.get(pistol.id).system.ready === "drawn", { message: "the pistol drawn with the Feint" });
		await waitFor(() => readyFluid().includes(-2), { message: "the holster's −2 to the count" });
		expect(of(agent).system.spent, "the Feint and its draw are free").toBe(spent);
		await combat.delete();
	}, SLOW);

	it("F-298: You Better Think Again's Stand Off takes 5 off the Transporter's count (p85, p361)", async () => {
		const transporter = await classAgent("Transporter", 7);
		const cargo = await makeActor("npc", { system: { category: "standard" } });
		const shooter = await makeActor("agent", { ...linked, system: { actionDice: { value: 0 } } });
		const [pistol] = await arm(shooter, [PISTOL]);
		releaseTargets();
		await viewScene([{ actor: transporter, x: 5, y: 5, disposition: FRIENDLY }, { actor: cargo, x: 7, y: 5, disposition: FRIENDLY },
			{ actor: shooter, x: 9, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(transporter, cargo, shooter);
		await transporter.setFlag(SYSTEM_ID, CARGO_FLAG, { uuid: tokenOf(cargo).actor.uuid, name: tokenOf(cargo).name });
		const combat = await fight([tokenOf(transporter), tokenOf(cargo), tokenOf(shooter)], [10, 6, 20]);
		await combat.startCombat();
		await waitFor(() => combat.combatant?.actorId === shooter.id, { message: "the shooter's turn" });
		tokenOf(cargo).setTarget(true, { releaseOthers: true });
		fillNext({ action: "standardAttack" });
		answerDialog(() => "yes");
		await withDice(everyDie(15), () => rollAttack(shooter, { weapon: pistol.id }));
		const mine = combat.combatants.find((entry) => entry.actorId === transporter.id);
		await waitFor(() => mine.system.pendingEntries.some((entry) => entry.event === "standOff" && entry.value === -5), {
			message: "the Stand Off's −5 on the Transporter's count"
		});
		await combat.delete();
		releaseTargets();
	}, SLOW);

	it("F-122: Dueling Basics' reach box starts ticked where the target stands 5 ft. past Reach (p180)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { actionDice: { value: 4 } } });
		await giveFeats(agent, ["Dueling Basics"]);
		const [club] = await arm(agent, [CLUB]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "reachStretch"), { message: "the reach" });
		const npc = await makeActor("npc", { system: { category: "special" } });
		const { combat } = await inFight(agent, [{ actor: npc, x: 7 }], [20, 10]);
		// No box ticked by hand.
		const card = await attack(agent, 2, { action: "standardAttack" }, club.id);
		expect(cardState(card).missFlatFooted, "the stretch taken, so a miss leaves the attacker flat-footed").toBe(true);
		await waitFor(() => agent.statuses.has("flatFooted"), { message: "flat-footed after the miss" });
		await combat.delete();
	}, SLOW);
});
