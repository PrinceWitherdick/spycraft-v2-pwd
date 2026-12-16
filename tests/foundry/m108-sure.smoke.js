/**
 * M108: sure successes and class-ability Strategies. Master Tracker's Hide with no roll, and its refusal past class
 * level + 20 (p46); Crusade's set result (p33); Convincing's forced re-roll (p36); That's Impossible! spending its use as
 * it wins, and The Getaway's 2 more Advantages (p54, p85, p481); Defensive Driving's Crisis and Offensive Driving's way
 * through it (p194); and Baby It holding a critical hit off a car until the next scene (p193).
 *
 * The abilities and feats come from the compendium.
 */
import { conflictAction, getConflict, readRoll, rollForSide, sideName, sideStrategies } from "../../module/actions/conflict.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { postContest, registerContestKind } from "../../module/actions/contest.js";
import { useFeatAction, usesLeftFor } from "../../module/actions/feat-rules.js";
import { vehicleCritical } from "../../module/actions/vehicle-damage.js";
import { cardState, recordCheckChange } from "../../module/chat/check-card.js";
import { abilityKey } from "../../module/rules/classes.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { advantageCount } from "../../module/rules/conflicts.js";
import { getSetting } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { SLOW, cardWith, change, clickCard, everyDie, fill, giveFeats, linked, loc, rendered, setSetting, withDice } from "./helpers.js";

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

/** The agent's rule with this id or key, once their rules hold it. */
const ruleOf = (actor, id) => waitFor(() => actor.system.rules?.find((rule) => rule.id === id || rule.key === id), { timeout: 20_000, message: `the ${id} rule` });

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

/** Start a conflict and return it, freshly read. */
async function start(type, a, b) {
	const answer = await game.system.api.startConflict({ type, name: `Smoke ${type}`, sides: { a, b } });
	expect(answer?.id, `${type} started`).toBeTruthy();
	return getConflict(answer.id);
}

const side = (...actors) => ({ actors: actors.map((actor) => actor.uuid) });
const flat = (bonus, label) => ({ actors: [], bonus, label });

/** Wait until the conflict matches. */
const until = (id, predicate, message) => waitFor(() => {
	const conflict = getConflict(id);
	return conflict && predicate(conflict) ? conflict : null;
}, { message });

/** Both sides pick, and the GC reveals. */
async function pickAndReveal(id, strategies) {
	for (const [key, strategy] of Object.entries(strategies)) {
		expect((await conflictAction("pick", { id, side: key, strategy }))?.warning, `side ${key} picks ${strategy}`).toBeFalsy();
	}
	await conflictAction("reveal", { id });
	return until(id, (conflict) => conflict.step === "roll" || conflict.status === "ended", "the reveal");
}

/** A character's side rolls this natural, from the default dialog. */
async function rollSide(id, key, natural) {
	await withDice([[natural, 20]], () => rollForSide(getConflict(id), key));
	await waitFor(() => readRoll(getConflict(id), key), { message: `side ${key}'s roll` });
}

/** The flat side rolls, the character's side rolls a 15, and the GC resolves. */
async function rollAndResolve(id, flatSide, characterSide) {
	await conflictAction("flatRoll", { id, side: flatSide });
	await rollSide(id, characterSide, 15);
	await conflictAction("resolve", { id });
	return until(id, (conflict) => conflict.step !== "roll", "the round to resolve");
}

/** A mid-size car, with a driver. */
const CAR = { vehicleType: "standardGround", size: "M", mph: "50/100", accelerationTurning: "3/3", defenseSave: "10/+5", rangeFuel: "5/G" };

describe("m108 sure successes", () => {
	it("Master Tracker succeeds at a Hide check with no roll up to class level + 20, and refuses past it (p46)", async () => {
		const scout = await classAgent("Scout", 10);
		const rule = await ruleOf(scout, "masterTracker");
		expect(rule.key).toBe("skipCheck");
		expect(usesLeftFor(scout)(rule)).toBe(1);
		answerWith({ dc: "31" }, ["Master Tracker"]);
		const refused = await rollSkillCheck(scout, "sneak", { check: "hide" });
		expect(refused, "no card past DC 30").toBe(null);
		expect(usesLeftFor(scout)(rule), "nothing spent").toBe(1);
		answerWith({ dc: "25" }, ["Master Tracker"]);
		const card = await rollSkillCheck(scout, "sneak", { check: "hide" });
		expect(cardState(card).skipped).toBeTruthy();
		expect(card.rolls.length, "no die").toBe(0);
		const outcome = cardOutcome(cardState(card));
		expect([outcome.success, outcome.result, outcome.canBoost]).toEqual([true, 25, false]);
		expect(card.content).toContain(loc("spycraft.sureSuccess.skip.done", { name: rule.name, dc: 25 }));
		await waitFor(() => usesLeftFor(scout)(rule) === 0, { message: "the use spent" });
	}, SLOW);

	it("Crusade sets an opposed result to 1 more than the other's, with no error (p33)", async () => {
		const advocate = await classAgent("Advocate", 10);
		const rule = await ruleOf(advocate, "crusade");
		answerWith({ dc: "22" }, ["Crusade"]);
		const card = await withDice([[1, 20]], () => rollSkillCheck(advocate, "bluff", {}));
		const outcome = cardOutcome(cardState(card));
		expect([outcome.success, outcome.result, outcome.error]).toEqual([true, 23, false]);
		await waitFor(() => usesLeftFor(advocate)(rule) === 0, { message: "the use spent" });
	}, SLOW);

	it("Crusade, asked as a contest card's check is rolled, wins it by 1 (p33)", async () => {
		let summary = null;
		registerContestKind("smokeCrusade", {
			title: () => "Smoke crusade contest",
			check: () => ({ skill: "intimidate", attribute: "cha" }),
			roller: (_state, entry) => entry.members[0].uuid,
			resolve: async (_message, _state, result) => {
				summary = result;
				return { over: true };
			}
		});
		const advocate = await classAgent("Advocate", 10);
		const rule = await ruleOf(advocate, "crusade");
		const other = await makeActor("agent", { name: "Smoke heckler" });
		const contest = await postContest({
			kind: "smokeCrusade",
			sides: [
				{ key: "a", name: advocate.name, members: [{ uuid: advocate.uuid, name: advocate.name }] },
				{ key: "b", name: other.name, members: [{ uuid: other.uuid, name: other.name }] }
			]
		});
		for (const [key, face] of [["a", 2], ["b", 14]]) {
			if (key === "a") answerDialog(() => "yes");
			await withDice(everyDie(face), async () => {
				await clickCard(contest, `[data-contest-action=roll][data-side=${key}]`);
				await rendered(contest, (html) => !html.querySelector(`[data-contest-action=roll][data-side=${key}]`));
			});
		}
		await clickCard(contest, "[data-contest-action=resolve]");
		await waitFor(() => summary, { message: "the contest resolved" });
		expect(summary.winner).toBe("a");
		expect(summary.margin).toBe(1);
		expect(summary.sides.find((entry) => entry.key === "a").outcome.result).toBe(summary.sides.find((entry) => entry.key === "b").outcome.result + 1);
		await waitFor(() => usesLeftFor(advocate)(rule) === 0, { message: "the use spent" });
	}, SLOW);

	it("Convincing re-rolls an opponent's success once, and the card says so (p36)", async () => {
		const guard = await makeActor("agent", { ...linked, name: "Smoke doorman" });
		answerWith({ dc: "10" });
		const card = await withDice([[18, 20]], () => rollSkillCheck(guard, "notice", {}));
		expect(cardOutcome(current(card)).success).toBe(true);
		expect(await recordCheckChange(card, { type: "forceReroll", natural: 1, by: "Convincing" })).toBe(true);
		await waitFor(() => current(card).forcedReroll, { message: "the re-roll" });
		expect(current(card).natural).toBe(1);
		await waitFor(() => game.messages.get(card.id).content.includes(loc("spycraft.sureSuccess.convincing.done", { name: "Convincing", natural: 18 })),
			{ message: "the card's line" });
		expect(await recordCheckChange(card, { type: "forceReroll", natural: 20, by: "Convincing" }), "once a card").toBe(false);
	}, SLOW);
});

describe("m108 class-ability Strategies", () => {
	it("That's Impossible! spends its use as it wins, and closes once none is left (p54, p481)", async () => {
		const wheelman = await classAgent("Wheelman", 10);
		const rule = await ruleOf(wheelman, "thatsImpossible");
		const conflict = await start("chase", flat(-100, "Smoke tail"), side(wheelman));
		// The round's one card is posted at the reveal, and the resolve is written into it (M160).
		const count = game.messages.size;
		await pickAndReveal(conflict.id, { a: "buyTime", b: "thatsImpossible" });
		const resolved = await rollAndResolve(conflict.id, "a", "b");
		expect(resolved.outcome?.winner).toBe("b");
		await cardWith(`${rule.name}:`, count);
		await waitFor(() => usesLeftFor(wheelman)(rule) === 0, { message: "the use spent" });
		const option = sideStrategies(getConflict(conflict.id), "b").find((entry) => entry.strategy.key === "thatsImpossible");
		expect(option.met).toBe(false);
		expect(option.terms.some((entry) => entry.term.usesLeft && entry.met === false)).toBe(true);
	}, SLOW);

	it("The Getaway opens That's Impossible! to a chase's Prey, its win gaining 2 more Advantages (p85)", async () => {
		const transporter = await classAgent("Transporter", 4);
		const rule = await ruleOf(transporter, "getaway");
		expect(rule.value).toBe(2);
		// Not as the Predator.
		const chasing = await start("chase", side(transporter), flat(0, "Smoke quarry"));
		expect(sideStrategies(chasing, "a").find((entry) => entry.strategy.key === "thatsImpossible").met).toBe(false);
		const conflict = await start("chase", flat(-100, "Smoke hunters"), side(transporter));
		// The round's one card is posted at the reveal, and the resolve is written into it (M160).
		const count = game.messages.size;
		await pickAndReveal(conflict.id, { a: "buyTime", b: "thatsImpossible" });
		const resolved = await rollAndResolve(conflict.id, "a", "b");
		expect(resolved.outcome?.winner).toBe("b");
		expect(resolved.outcome.advantages, "2 more than the margin gives").toBe(advantageCount(resolved.outcome.margin) + 2);
		await cardWith(`${rule.name}:`, count);
		await waitFor(() => usesLeftFor(transporter)(rule) === 0, { message: "the use spent" });
	}, SLOW);

	it("F-300: The Getaway's use is choosing That's Impossible!, so a lost round spends it too (p85)", async () => {
		const transporter = await classAgent("Transporter", 4);
		const rule = await ruleOf(transporter, "getaway");
		const conflict = await start("chase", flat(100, "Smoke hunters"), side(transporter));
		const count = game.messages.size;
		await pickAndReveal(conflict.id, { a: "buyTime", b: "thatsImpossible" });
		await waitFor(() => usesLeftFor(transporter)(rule) === 0, { message: "the use spent at the reveal" });
		expect(getConflict(conflict.id).strategyChosen?.b?.round).toBe(1);
		// The reveal's card says so (its Strategy's name holds an apostrophe, which the card may write as an entity).
		await cardWith(loc("spycraft.conflict.strategyChosenUse", { name: sideName(getConflict(conflict.id), "b"), ability: rule.name, strategy: "" }).trim().replace(/\.$/, ""), count);
		const resolved = await rollAndResolve(conflict.id, "a", "b");
		expect(resolved.outcome?.winner, "the hunters win the round").toBe("a");
		expect(usesLeftFor(transporter)(rule), "one use, spent once").toBe(0);
		const option = sideStrategies(getConflict(conflict.id), "b").find((entry) => entry.strategy.key === "thatsImpossible");
		expect(option.met, "closed for the session's next round").toBe(false);
	}, SLOW);

	it("F-238: Insane Stunt opens That's Impossible! on foot or driving a personal vehicle, not in a sedan (p83)", async () => {
		const stuntman = await classAgent("Stuntman", 5);
		await ruleOf(stuntman, "insaneStunt");
		const open = (conflict) => sideStrategies(conflict, "b").find((entry) => entry.strategy.key === "thatsImpossible").met;
		const onFoot = await start("chase", flat(0, "Smoke hunters"), side(stuntman));
		expect(open(onFoot), "on foot").toBe(true);
		const car = (vehicleType, name) => makeActor("vehicle", {
			name, system: { vehicleType, size: "M", mph: "50/100", accelerationTurning: "3/3", defenseSave: "10/+5", rangeFuel: "5/G", driver: stuntman.uuid }
		});
		const sedan = await start("chase", flat(0, "Smoke hunters"), side(await car("standardGround", "Smoke sedan")));
		expect(sedan.sides.b.stats.mode).toBe("vehicle");
		expect(open(sedan), "in a sedan").toBe(false);
		const bike = await start("chase", flat(0, "Smoke hunters"), side(await car("personalGround", "Smoke bike")));
		expect(bike.sides.b.stats.mode).toBe("personal");
		expect(open(bike), "on a motorcycle").toBe(true);
	}, SLOW);

	it("Defensive Driving puts a Crisis on an opponent between rounds; Offensive Driving gets through it (p194)", async () => {
		const chaser = await makeActor("agent", { ...linked, name: "Smoke chaser" });
		const runner = await makeActor("agent", { ...linked, name: "Smoke runner" });
		await giveFeats(chaser, ["Offensive Driving"]);
		await giveFeats(runner, ["Defensive Driving"]);
		const give = await ruleOf(runner, "defensiveDriving");
		const skip = await ruleOf(chaser, "offensiveDriving");
		const conflict = await start("chase", side(chaser), side(runner));
		// Before the round's checks are settled, it's refused and spends nothing.
		expect(await useFeatAction(runner, give.ref)).toBe(false);
		await pickAndReveal(conflict.id, { a: "goGoGo", b: "buyTime" });
		await rollSide(conflict.id, "a", 18);
		await rollSide(conflict.id, "b", 3);
		await conflictAction("resolve", { id: conflict.id });
		await until(conflict.id, (entry) => entry.step === "advantages", "the round resolved");
		await conflictAction("advantages", { id: conflict.id, choices: { lead: 1 } });
		await until(conflict.id, (entry) => entry.step === "outside", "the Advantages taken");
		expect(await useFeatAction(runner, give.ref)).toBe(true);
		const given = await until(conflict.id, (entry) => entry.step === "prompts", "the Crisis");
		expect(given.prompts).toHaveLength(1);
		expect([given.prompts[0].kind, given.prompts[0].side, given.prompts[0].status]).toEqual(["crisis", "a", ""]);
		expect(await useFeatAction(chaser, skip.ref)).toBe(true);
		await until(conflict.id, (entry) => entry.prompts[0]?.status === "pass", "the Crisis ignored");
		await conflictAction("resolvePrompts", { id: conflict.id });
		const after = await until(conflict.id, (entry) => entry.step === "outside", "the Crisis settled");
		expect(after.status).toBe("active");
		expect(usesLeftFor(runner)(give)).toBe(0);
		expect(usesLeftFor(chaser)(skip)).toBe(0);
	}, SLOW);
});

describe("m108 Baby It", () => {
	it("holds a critical hit off the car until the next scene, when it lands (p193)", async () => {
		const driver = await makeActor("agent", { ...linked, name: "Smoke careful driver" });
		await giveFeats(driver, ["Baby It"]);
		const rule = await ruleOf(driver, "babyIt");
		const car = await makeActor("vehicle", { name: "Smoke babied car", system: { ...CAR, driver: driver.uuid } });
		const card = await vehicleCritical(car, { failures: 1, result: "engine", damage: 10, saveBonus: 5, hit: { types: ["lethal"] } });
		expect(car.system.harm.engine).toBe(1);
		answerDialog(() => "yes");
		await clickCard(card, "[data-vehicle-action=babyIt]");
		await waitFor(() => car.system.harm.engine === 0 && car.getFlag(SYSTEM_ID, "babied")?.length === 1, { message: "the harm held off" });
		await waitFor(() => usesLeftFor(driver)(rule) === 0, { message: "the use spent" });
		await waitFor(() => game.messages.get(card.id).content.includes(loc("spycraft.vehicleDamage.babyIt.held", { name: car.name, by: rule.name })),
			{ message: "the card's line" });
		const count = game.messages.size;
		await setSetting("sceneCount", (getSetting("sceneCount") ?? 1) + 1);
		await waitFor(() => car.system.harm.engine === 1 && !car.getFlag(SYSTEM_ID, "babied")?.length, { message: "the hit lands next scene" });
		await cardWith(car.name, count);
	}, SLOW);
});
