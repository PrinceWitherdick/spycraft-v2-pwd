/**
 * M38: Falsify's standing DCs and the last of the checks whose results the GC applied by hand: a Disguise or Forgery
 * result that observers, Authenticate and Examine Media roll against; Cover Up on a Forensics mystery; Endorsement's
 * NPC-to-NPC shift; Foraging's party; and Accomplishment's Pushing Your Luck (p131–132, p146–148, p168).
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { forageRateOf } from "../../module/actions/foraging.js";
import { keyOf } from "../../module/actions/hazards.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { postTaskCard } from "../../module/chat/task-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { facadeObserver } from "../../module/rules/falsify.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, sceneWithTokens, waitFor } from "./harness.js";
import { applyResult, fillNext, linked, pause, releaseTargets, rollGcCheck, setDc, tokenOf, tokensDrawn, withDice } from "./helpers.js";

/** The parts of an object the expected one names, for comparing with it. */
const like = (actual, expected) => Object.fromEntries(Object.keys(expected).map((key) => [key, expected[key] && typeof expected[key] === "object" ? like(actual?.[key], expected[key]) : actual?.[key]]));
const expectLike = (actual, expected) => expect(like(actual, expected)).toEqual(expected);

/** Roll an observer's check as the GC against a façade, answering the observer's rows. */
async function observe(observer, skill, check, { facade = null, rows = {}, more = [], natural = 15 } = {}) {
	fillNext({});
	for (const answer of more) fillNext(answer);
	fillNext(rows);
	return withDice([[natural, 20]], () => rollSkillCheck(observer, skill, { check, ...(facade ? { cardExtra: { facade } } : {}) }));
}

describe("falsify", () => {
	it("a Disguise's result is the DC to see through it, and an observer who does is done (p131–132)", async () => {
		releaseTargets();
		await endScene();
		const agent = await makeActor("agent");
		const guard = await makeActor("npc", { name: "Smoke Guard" });
		const disguise = await rollGcCheck(agent, "falsify", "disguise", { natural: 3 });
		expectLike(cardState(disguise).apply, { kind: "facade", facade: "disguise", noDc: true });
		await applyResult(disguise);
		const facade = await waitFor(() => agent.getFlag(SYSTEM_ID, "disguise"), { message: "the disguise kept" });
		expect(facade.result).toBe(cardOutcome(cardState(disguise)).result);
		const ref = { kind: "disguise", holder: agent.uuid, id: disguise.id };
		// A stranger to the face being worn errs on 3 more (Table 2.29).
		const look = await observe(guard, "notice", "awareness", { facade: ref, rows: { familiarity: "stranger", attitude: "" }, natural: 19 });
		const state = cardState(look);
		expect(state.dc).toBe(facade.result);
		expectLike(state.apply, { kind: "seeThrough", facade: ref });
		await applyResult(look);
		await waitFor(() => agent.getFlag(SYSTEM_ID, "disguise")?.watches?.[keyOf(guard.uuid)]?.seen, { message: "the guard saw through it" });
		// Seen through already: no second check.
		fillNext({});
		expect(await rollSkillCheck(guard, "notice", { check: "awareness", cardExtra: { facade: ref } })).toBeFalsy();
	});

	it("a forged item's result is Authenticate's DC, with the forger's knowledge against the examiner (p112, p132–133)", async () => {
		const forger = await makeActor("agent");
		const clerk = await makeActor("npc", { name: "Smoke Clerk" });
		const picks = [{ group: "forgery", row: "item20" }, { group: "knowledge", row: "intimate" }];
		const card = await rollGcCheck(forger, "falsify", "forgery", {
			values: { dcTable: JSON.stringify({ name: "forgery", picks }) }, more: [{ label: "Smoke passport stamp" }], natural: 12
		});
		expectLike(cardState(card).apply, { facade: "forgery", form: "item", label: "Smoke passport stamp" });
		await applyResult(card);
		const kept = await waitFor(() => forger.getFlag(SYSTEM_ID, "forgeries")?.[card.id], { message: "the forgery kept" });
		expect(facadeObserver("forgery", kept.picks)).toEqual({ modifier: -10, error: 4 });
		// The GC picks the forgery when Authenticate is rolled.
		const check = await observe(clerk, "analysis", "authenticate", { more: [{ choice: card.id }], rows: { familiarity: "bySight", attitude: "suspicious" } });
		expect(cardState(check).dc).toBe(kept.result);
		expect(cardState(check).apply.facade).toEqual({ kind: "forgery", holder: forger.uuid, id: card.id });
	});

	it("a Cover Up's margin buys a Forensics mystery more Challenges and a higher DC (p131)", async () => {
		const agent = await makeActor("agent");
		const task = await postTaskCard({ actor: agent.uuid, skill: "analysis", check: "forensics", attribute: "wis", dc: 5, challenges: 4, name: "Smoke crime scene" });
		const card = await rollGcCheck(agent, "falsify", "coverUp", { natural: 15 });
		expect(cardState(card).dc).toBe(5);
		expectLike(cardState(card).apply, { kind: "coverUp", task: task.id });
		// 15 and the bonus beat DC 5 by at least 5: one step, on the DC.
		fillNext({ challenges: 0, dc: 1, error: 0 });
		await applyResult(card);
		await waitFor(() => {
			const state = game.messages.get(task.id)?.flags?.[SYSTEM_ID]?.complexTask;
			return state?.need === 4 && state?.dc === 10 && state?.coverUp?.dc === 5;
		}, { message: "the mystery covered up" });
	});

	it("an Endorsement moves the first NPC's disposition toward the second for the mission (p146)", async () => {
		const agent = await makeActor("agent", linked);
		const mark = await makeActor("npc", { name: "Smoke Mark", ...linked });
		const friend = await makeActor("npc", { name: "Smoke Friend", ...linked });
		await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: mark, x: 3, y: 2 }, { actor: friend, x: 4, y: 2 }]);
		await tokensDrawn(agent, mark, friend);
		await pause(500);
		tokenOf(mark).setTarget(true, { releaseOthers: true });
		const card = await rollGcCheck(agent, "networking", "endorsement", { more: [{ choice: friend.uuid }] });
		expectLike(cardState(card).apply, { social: "endorsement", second: { id: friend.id } });
		expect(cardState(card).oppose.check).toBe("senseMotive.resistManipulate");
		await setDc(card, 1);
		await applyResult(card);
		await waitFor(() => mark.system.dispositionToward(friend.id) === "intrigued", { message: "Intrigued by the friend" });
		expect(mark.system.dispositionToward(agent.id)).toBe("neutral");
		releaseTargets();
	});

	it("Foraging feeds the party it names, and a failure halves their healing today (p168)", async () => {
		releaseTargets();
		const forager = await makeActor("agent", linked);
		const buddy = await makeActor("agent", { name: "Smoke Buddy", ...linked });
		await sceneWithTokens([{ actor: forager, x: 2, y: 2 }, { actor: buddy, x: 3, y: 2 }]);
		// Alone, and hungry: half the healing today.
		const hungry = await rollGcCheck(forager, "survival", "foraging", { values: { dc: 60 }, natural: 2 });
		fillNext({ [tokenOf(buddy).document.id]: false });
		await applyResult(hungry);
		await waitFor(() => forager.getFlag(SYSTEM_ID, "foraging")?.streak > 0, { message: "the forager hungry" });
		expect(forageRateOf(forager)).toBe(0.5);
		expect(buddy.getFlag(SYSTEM_ID, "foraging"), "the buddy wasn't in that party").toBeFalsy();
		// Then a meal for both, which feeds the forager after all: the next day's check, as Foraging has no retry.
		await endScene();
		const fed = await rollGcCheck(forager, "survival", "foraging", { values: { dc: 1 }, natural: 15 });
		fillNext({ [tokenOf(buddy).document.id]: true });
		await applyResult(fed);
		await waitFor(() => buddy.getFlag(SYSTEM_ID, "foraging")?.fedThrough != null, { message: "the buddy fed" });
		expect(forageRateOf(forager)).toBe(1);
	});

	it("Pushing Your Luck widens an Accomplishment's threat and error ranges alike (p148)", async () => {
		const agent = await makeActor("agent");
		const plain = await rollGcCheck(agent, "profession", "accomplishment", { more: [{ value: 0 }] });
		// Accomplishment has no retry, so the second check is in a new scene.
		await endScene();
		const pushed = await rollGcCheck(agent, "profession", "accomplishment", { more: [{ value: 1 }] });
		expect(cardState(pushed).threat).toBe(cardState(plain).threat - 1);
		expect(cardState(pushed).error).toBe(cardState(plain).error + 1);
	});
});
