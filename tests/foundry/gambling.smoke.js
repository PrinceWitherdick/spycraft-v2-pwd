/**
 * M36: bluffing and cheating at a gambling table (p166), and what Gambling's and the Black Market's threats and
 * errors leave behind: a hot or cold streak at the table this scene, an area's dealers this mission (p165).
 */
import { cashOf } from "../../module/actions/cash.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { describe, expect, it, makeActor, waitFor } from "./harness.js";
import { applyResult, cardWith, fillNext, loc, rendered, rollGcCheck, setDc } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

/** An agent with $1,600 on hand and a Wisdom of 10, so one error cheating uses up their room to widen. */
const gambler = () => makeActor("agent", { system: { attributes: { wis: { base: 10 } }, wealth: { spendingCash: 4 } } });

describe("gambling", () => {
	it("a bluff at poker is a Bluff/Deception check with a wider threat range, and there's no bluffing the House", async () => {
		await endScene();
		const agent = await gambler();
		const card = await rollGcCheck(agent, "streetwise", "gambling", {
			values: { check: "gambling|cha" }, more: [{ game: "poker", bet: 100, play: "bluff" }, { value: 1 }, {}]
		});
		const state = cardState(card);
		expect([state.skill, state.check]).toEqual(["bluff", "deception"]);
		expect([state.apply.kind, state.apply.game, state.apply.play, state.apply.widen]).toEqual(["gambling", "poker", "bluff", 1]);
		expect(state.threat).toBe(19);
		const element = await rendered(card);
		expect(element.textContent).toContain(loc("spycraft.gambling.reason.bluff", { game: loc("spycraft.gambling.games.poker"), bet: "$100", time: `5 ${loc("spycraft.time.minute")}` }));
		expectClean(element, "the bluff's card");
		const count = game.messages.size;
		fillNext({});
		fillNext({ game: "roulette", play: "bluff" });
		expect(await rollSkillCheck(agent, "streetwise", { check: "gambling" }), "no bluffing at roulette").toBeFalsy();
		expect(game.messages.size).toBe(count);
	});

	it("a cheat's error is found out, costs the bet, and leaves the table cold for the scene", async () => {
		await endScene();
		const agent = await gambler();
		// Another gambler's straight round, to compare the cold one with.
		const baseline = await rollGcCheck(await gambler(), "streetwise", "gambling", { values: { check: "gambling|wis" }, more: [{ game: "roulette", bet: 100 }] });
		const card = await rollGcCheck(agent, "streetwise", "gambling", { more: [{ game: "roulette", bet: 100, play: "cheat" }, { value: 1 }, {}], natural: 1 });
		expect([cardState(card).skill, cardState(card).check]).toEqual(["sleightOfHand", "concealAction"]);
		expect(cardState(card).threat).toBe(19);
		await setDc(card, 40);
		await applyResult(card);
		await waitFor(() => cashOf(agent).onHand === 1500, { message: "the bet lost" });
		const roulette = loc("spycraft.gambling.games.roulette");
		await cardWith(loc("spycraft.gambling.spent.cheat", { name: agent.name, game: roulette }));
		const count = game.messages.size;
		fillNext({});
		fillNext({ game: "roulette", play: "cheat" });
		expect(await rollSkillCheck(agent, "streetwise", { check: "gambling" }), "no more cheating once found out").toBeFalsy();
		expect(game.messages.size).toBe(count);
		const cold = await rollGcCheck(agent, "streetwise", "gambling", { values: { check: "gambling|wis" }, more: [{ game: "roulette", bet: 100 }] });
		expect(cardState(cold).error).toBe(cardState(baseline).error + 2);
		expect((await rendered(cold)).textContent).toContain(loc("spycraft.gambling.streak.error"));
	});

	it("a Black Market error leaves the area's dealers wary this mission, and the team searches once a scene", async () => {
		await endScene();
		const agent = await gambler();
		const first = await rollGcCheck(agent, "streetwise", "blackMarket", { values: { dc: 40 }, more: [{ place: "Smoke Harbor" }], natural: 1 });
		expect(cardState(first).lingering.place).toBe("Smoke Harbor");
		fillNext({ value: 0 });
		await applyResult(first);
		await cardWith(loc("spycraft.blackMarket.tiers.error"));
		const count = game.messages.size;
		fillNext({});
		expect(await rollSkillCheck(await gambler(), "streetwise", { check: "blackMarket" }), "a teammate's second search this scene").toBeFalsy();
		expect(game.messages.size).toBe(count);
		await endScene();
		const second = await rollGcCheck(agent, "streetwise", "blackMarket", { values: { dc: 10 }, more: [{ place: "smoke harbor" }] });
		expect(cardState(second).error).toBe(cardState(first).error + 2);
		expect((await rendered(second)).textContent).toContain(loc("spycraft.lingering.changes.error", { value: "+2" }));
		// Elsewhere, the dealers don't know them.
		await endScene();
		const elsewhere = await rollGcCheck(agent, "streetwise", "blackMarket", { values: { dc: 10 }, more: [{ place: "Smoke Valley" }] });
		expect(cardState(elsewhere).error).toBe(cardState(first).error);
	});
});
