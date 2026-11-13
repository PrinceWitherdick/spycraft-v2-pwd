/**
 * M88: one action against everyone around you. Quake Strike's Trip of every adjacent opponent on one roll (p68), Fan
 * Service's Feint against all in range (p205), the Raptor's cyclone attack sparing its side (p80) and the Virtuoso's
 * lecture fixating its listeners (p87).
 */
import { startManeuver } from "../../module/actions/maneuvers.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { cardState } from "../../module/chat/check-card.js";
import { blastDamage } from "../../module/rules/areas.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { abilityKey } from "../../module/rules/classes.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, messagesSince, waitFor } from "./harness.js";
import {
	SLOW, cardElement, clickCard, everyDie, flagOf, giveFeats, linked, releaseTargets, rendered, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
// A lethal melee weapon, so the hurt shows on vitality.
const BLADE = "Machete";

const contestOf = (message) => message?.flags?.[SYSTEM_ID]?.contest ?? null;

/**
 * An agent with levels in one compendium class, and options picked for its abilities.
 * @param {string} name
 * @param {number} levels
 * @param {[string, string][]} [picks] Ability names and option keys.
 * @param {object} [data] More for the agent.
 * @returns {Promise<Actor>}
 */
async function classAgent(name, levels, picks = [], data = {}) {
	const agent = await makeActor("agent", foundry.utils.mergeObject({ ...linked }, data));
	const [cls] = await giveItems(agent, "classes", name);
	// An expert class's entry requirements don't matter here.
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	return agent;
}

/** The agent's action rule with this key, once their rules hold it. */
const actionKeyed = (agent, key) => waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule.key === key), { timeout: 20_000, message: `the ${key} action` });

/** The agent at 5,5 with the others where given (hostile unless told), their tokens drawn. */
async function around(agent, others) {
	releaseTargets();
	await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, ...others.map((other) => ({ disposition: HOSTILE, ...other }))]);
	await tokensDrawn(agent, ...others.map((other) => other.actor));
}

/** The open contest cards of one sweep posted since `count`, once there are `size` of them. */
async function sweepCards(count, size) {
	return waitFor(() => {
		const cards = messagesSince(count).filter((message) => contestOf(message)?.sweep);
		return cards.length === size ? cards : null;
	}, { message: `${size} sweep cards` });
}

/** Roll a sweep's single acting check from its first card, then each opponent's on theirs, then resolve each. */
async function playSweep(cards, { actorRoll, targetRoll }) {
	const count = game.messages.size;
	const linkedTo = (sweep) => messagesSince(count).filter((message) => cardState(message)?.contest?.sweep === sweep);
	const sweep = contestOf(cards[0]).sweep.id;
	await withDice(everyDie(actorRoll), async () => {
		await clickCard(cards[0], "[data-contest-action=roll][data-side=a]");
		await waitFor(() => linkedTo(sweep).length === 1, { message: "the one acting check" });
	});
	// Every card of the sweep reads that roll: none offers it again.
	for (const card of cards) {
		await waitFor(() => !cardElement(card)?.querySelector("[data-contest-action=roll][data-side=a]"), { message: "the acting roll on every card" });
	}
	expect(linkedTo(sweep), "rolled once").toHaveLength(1);
	for (const card of cards) {
		const before = game.messages.size;
		await withDice(everyDie(targetRoll), async () => {
			await clickCard(game.messages.get(card.id), "[data-contest-action=roll][data-side=b]");
			await waitFor(() => messagesSince(before).some((message) => cardState(message)?.contest?.message === card.id), { message: "the opponent's check" });
		});
	}
	for (const card of cards) {
		await rendered(game.messages.get(card.id), (element) => element.querySelector("[data-contest-action=resolve]"));
		await clickCard(game.messages.get(card.id), "[data-contest-action=resolve]");
		await waitFor(() => contestOf(game.messages.get(card.id))?.over, { message: "the contest over" });
	}
	return cards.map((card) => game.messages.get(card.id));
}

describe("m88-sweeps", () => {
	it("Quake Strike Trips every adjacent opponent on one roll, each resisting on their own card (p68)", async () => {
		const agent = await classAgent("Brawler", 3, [["Ploy", "quakeStrike"]]);
		const near = await makeActor("npc", { system: { category: "special" } });
		const other = await makeActor("npc", { system: { category: "special" } });
		const far = await makeActor("npc", { system: { category: "special" } });
		await around(agent, [{ actor: near, x: 6, y: 5 }, { actor: other, x: 4, y: 5 }, { actor: far, x: 9, y: 5 }]);
		const quake = await actionKeyed(agent, "quakeStrike");
		expect(quake.sweep).toEqual({ maneuver: "trip", sprawlOnCrit: true });

		const count = game.messages.size;
		expect(await useFeatAction(agent, quake.ref)).toBe(true);
		const cards = await sweepCards(count, 2);
		const opponents = cards.map((card) => contestOf(card).sides[1].members[0].uuid);
		expect(opponents.includes(tokenOf(far).actor.uuid), "the far opponent isn't adjacent").toBe(false);
		expect(new Set(cards.map((card) => contestOf(card).sweep.id)).size, "one sweep").toBe(1);
		expect((await rendered(cards[0])).textContent).toContain("Quake Strike");

		const over = await playSweep(cards, { actorRoll: 19, targetRoll: 2 });
		for (const card of over) expect(contestOf(card).lines.join(" ")).toContain(agent.name);
		await waitFor(() => tokenOf(near).actor.statuses.has("sprawled") && tokenOf(other).actor.statuses.has("sprawled"), { message: "both sprawled" });
		expect(tokenOf(far).actor.statuses.has("sprawled"), "the far one stands").toBe(false);
		expect(agent.statuses.has("sprawled"), "no critical, so the Brawler stands").toBe(false);
	}, SLOW);

	it("Fan Service offers a Feint against every adjacent opponent as a full action, or only the target (p205)", async () => {
		const agent = await makeActor("agent", linked);
		await giveFeats(agent, ["Fan Service"]);
		await waitFor(() => agent.system.featEffects?.sweepFor?.includes("feint"), { message: "Fan Service's sweep" });
		const left = await makeActor("npc", { system: { category: "special" } });
		const right = await makeActor("npc", { system: { category: "special" } });
		await around(agent, [{ actor: left, x: 4, y: 5 }, { actor: right, x: 6, y: 5 }]);

		// No to the sweep: an ordinary Feint against the target.
		tokenOf(right).setTarget(true, { releaseOthers: true });
		let count = game.messages.size;
		answerDialog(() => "no");
		answerDialog(() => "no");
		await startManeuver(agent, "feint");
		await waitFor(() => messagesSince(count).some((message) => contestOf(message)?.maneuver === "feint"), { message: "the one Feint" });
		expect(messagesSince(count).filter((message) => contestOf(message)?.kind === "maneuver")).toHaveLength(1);
		expect(messagesSince(count).some((message) => contestOf(message)?.sweep), "no sweep").toBe(false);

		// Yes: one card each, with the Impress swap asked once for them all.
		count = game.messages.size;
		answerDialog(() => "yes");
		answerDialog(() => "yes");
		await startManeuver(agent, "feint");
		const cards = await sweepCards(count, 2);
		for (const card of cards) {
			expect(contestOf(card).maneuver).toBe("feint");
			expect(contestOf(card).sides[0].swap?.skill, "Impress in place of Sleight of Hand").toBe("impress");
		}
		const over = await playSweep(cards, { actorRoll: 19, targetRoll: 2 });
		expect(over.every((card) => contestOf(card).over)).toBe(true);
		await waitFor(() => tokenOf(left).actor.statuses.has("flatFooted") && tokenOf(right).actor.statuses.has("flatFooted"), { message: "both flat-footed" });
	}, SLOW);

	it("Cyclone deals the secret weapon's damage around the Raptor, sparing their side, then leaves them flat-footed (p80)", async () => {
		const agent = await classAgent("Raptor", 4);
		const [blade] = await giveItems(agent, "weapons", BLADE);
		await blade.update({ "system.ready": "drawn" });
		const friend = await makeActor("agent", linked);
		const foe = await makeActor("npc", { system: { category: "special" } });
		const distant = await makeActor("npc", { system: { category: "special" } });
		await around(agent, [{ actor: foe, x: 6, y: 5 }, { actor: friend, x: 4, y: 5, disposition: FRIENDLY }, { actor: distant, x: 8, y: 5 }]);
		const cyclone = await actionKeyed(agent, "cyclone");
		expect(cyclone.cyclone).toEqual({ stage: 1 });

		const count = game.messages.size;
		// High dice: a low roll halves to nothing a ring out, and the area leaves the foe out.
		expect(await withDice(everyDie(6, 6), () => useFeatAction(agent, cyclone.ref))).toBe(true);
		const card = await waitFor(() => messagesSince(count).find((message) => flagOf(message, "area")), { message: "the area card" });
		const state = flagOf(card, "area");
		const caught = (actor) => state.targets.find((entry) => entry.actor === tokenOf(actor).actor.uuid);
		expect(caught(agent), "the Raptor is spared").toBeFalsy();
		expect(caught(friend), "a teammate is spared").toBeFalsy();
		expect(caught(foe)?.ring, "the adjacent foe a ring out").toBe(1);
		expect(caught(foe).amount, "half the damage a ring out").toBe(blastDamage(state.amount, 1));
		// Three squares off: caught only while the halving leaves something there.
		if (blastDamage(state.amount, 3)) expect(caught(distant)?.ring).toBe(3);
		else expect(caught(distant)).toBeFalsy();
		expect(state.types).not.toContain("explosive");
		await waitFor(() => agent.statuses.has("flatFooted"), { message: "the Raptor flat-footed" });

		const vitality = tokenOf(foe).actor.system.vitality.value;
		await clickCard(card, "[data-area-action=apply]");
		await waitFor(() => flagOf(game.messages.get(card.id), "area").applied, { message: "the cyclone applied" });
		if (caught(foe).amount) await waitFor(() => tokenOf(foe).actor.system.vitality.value < vitality, { message: "the foe hurt" });
	}, SLOW);

	it("Cyclone II takes the adjacent ring at its maximum damage, with takedown (p80)", async () => {
		const agent = await classAgent("Raptor", 8);
		const [blade] = await giveItems(agent, "weapons", BLADE);
		await blade.update({ "system.ready": "drawn" });
		const foe = await makeActor("npc", { system: { category: "special" } });
		await around(agent, [{ actor: foe, x: 6, y: 5 }]);
		const cyclone = await actionKeyed(agent, "cyclone");
		expect(cyclone.cyclone).toEqual({ stage: 2 });
		const count = game.messages.size;
		expect(await withDice(everyDie(1, 6), () => useFeatAction(agent, cyclone.ref))).toBe(true);
		const card = await waitFor(() => messagesSince(count).find((message) => flagOf(message, "area")), { message: "the area card" });
		const state = flagOf(card, "area");
		expect(state.fullRings).toBe(2);
		expect(state.qualities).toContain("TKD");
		const foeEntry = state.targets.find((entry) => entry.actor === tokenOf(foe).actor.uuid);
		expect(foeEntry?.amount, "all of it a ring out").toBe(state.amount);
		const [roll] = card.rolls;
		expect(roll.total, "the maximum, whatever the dice").toBe(new Roll(roll.formula).evaluateSync({ maximize: true }).total);
	}, SLOW);

	it("Bamboozle's lecture rolls each targeted listener's Will save; a failed one's Apply fixates them (p87)", async () => {
		const agent = await classAgent("Virtuoso", 8, [["Field of Expertise", "science"]], {
			system: { attributes: { int: { base: 16 } }, skills: { profession: { bought: [4, 1, 1, 1, 1, 1, 1, 1], focuses: ["Academic"] } } }
		});
		const listener = await makeActor("npc", { system: { category: "special" } });
		await around(agent, [{ actor: listener, x: 8, y: 5 }]);
		const lecture = await actionKeyed(agent, "lecture");
		expect(await useFeatAction(agent, lecture.ref), "no listener targeted").toBe(false);

		tokenOf(listener).setTarget(true, { releaseOthers: true });
		let count = game.messages.size;
		expect(await useFeatAction(agent, lecture.ref)).toBe(true);
		const card = await waitFor(() => messagesSince(count).find((message) => flagOf(message, "lecture")), { message: "the lecture card" });
		const state = flagOf(card, "lecture");
		expect(state.rounds, "the Int modifier").toBe(agent.system.attributes.int.mod);
		expect(state.listeners.map((entry) => entry.uuid)).toEqual([tokenOf(listener).actor.uuid]);

		count = game.messages.size;
		const save = await withDice(everyDie(1), async () => {
			await clickCard(card, "[data-lecture-action=saves]");
			return waitFor(() => messagesSince(count).find((message) => cardState(message)?.save?.consequence?.type === "lecture"), { message: "the Will save" });
		});
		expect(cardState(save).save.key).toBe("will");
		expect(cardState(save).dc).toBe(state.dc);
		await waitFor(() => !cardElement(card)?.querySelector("[data-lecture-action=saves]"), { message: "the button gone" });
		expect(state.dc > 5, `the Profession bonus (${state.dc})`).toBe(true);
		expect(cardOutcome(cardState(save)).success, "a natural 1 against it").toBe(false);
		await rendered(game.messages.get(save.id), (element) => element.querySelector("[data-check-action=resolve]"));
		await clickCard(game.messages.get(save.id), "[data-check-action=resolve]");
		await waitFor(() => tokenOf(listener).actor.statuses.has("fixated"), { message: "the listener fixated" });
		const effect = tokenOf(listener).actor.effects.find((entry) => entry.statuses.has("fixated"));
		expect(effect.flags[SYSTEM_ID]?.source, "on the Virtuoso").toBe(agent.uuid);
	}, SLOW);

	it("Bamboozle offers Bluff synergy of half the key skill's ranks from Level 8 (p87)", async () => {
		const agent = await classAgent("Virtuoso", 8, [["Field of Expertise", "science"]], {
			system: { skills: { science: { bought: [4, 1, 1, 1, 1, 1, 1, 1] } } }
		});
		const rule = await waitFor(() => agent.system.rules?.find((entry) => entry.kind === "modifier" && entry.text?.startsWith("Bamboozle")), { message: "the Bluff synergy" });
		await waitFor(() => (agent.system.skills.science?.ranks ?? 0) > 1, { message: "the science ranks" });
		expect([rule.roll, rule.type, rule.when?.skill]).toEqual(["skill", "synergy", "bluff"]);
		expect(rule.value).toBe(Math.floor((agent.system.skills.science?.ranks ?? 0) / 2));
	}, SLOW);
});
