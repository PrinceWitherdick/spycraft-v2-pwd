/**
 * M104: class ability options that were notes. Bait and Switch's −2 on a baited opponent's checks and attacks against
 * the Con Artist (p70); Status Quo's Manipulate (Int) check against the witnesses' best Wisdom (p69); Friends on the
 * Force's officers leaving once one is wounded (p48); Nimble's free Acrobatics check sharing the Feint's round (p80);
 * and Orders' synergy until the order is carried out (p42–43).
 *
 * The abilities come from their compendium classes.
 */
import { assistRules, orderRules } from "../../module/actions/check-assist.js";
import { rollQuickCheck } from "../../module/actions/check.js";
import { defenseRulesFor } from "../../module/actions/attack/defense.js";
import { againstRules, useFeatAction } from "../../module/actions/feat-rules.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { abilityKey } from "../../module/rules/classes.js";
import { cardModifiers } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import {
	SLOW, clickCard, fillNext, linked, newMessage, releaseTargets, setDc, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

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
	// An expert class's entry requirements don't matter here.
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

/** The agent's action rule with this key, once their rules hold it. */
const actionOf = (actor, key) => waitFor(() => actor.system.rules?.find((rule) => rule.kind === "action" && rule.key === key),
	{ timeout: 20_000, message: `the ${key} action` });

/** Target these characters' tokens, and no one else. */
async function targetAll(...actors) {
	releaseTargets();
	for (const actor of actors) tokenOf(actor).setTarget(true, { releaseOthers: false });
	await waitFor(() => game.user.targets.size === actors.length, { message: "the targets" });
}

/** The sum of some modifiers. */
const sum = (modifiers) => modifiers.reduce((total, modifier) => total + (Number(modifier.value) || 0), 0);

/** A check card's state as it is now. */
const current = (message) => cardState(game.messages.get(message.id));

describe("m104 class options", () => {
	it("Bait and Switch from Level 9: a baited opponent takes −2 on checks and attacks against the Con Artist for the scene (p70)", async () => {
		const con = await classAgent("Con Artist", 9, [], { name: "Smoke Con" });
		await waitFor(() => con.system.featEffects?.baitPenalty, { message: "Bait and Switch's penalty" });
		const [mark, other] = await Promise.all([makeActor("npc", { name: "Smoke Mark" }), makeActor("npc", { name: "Smoke Other" })]);
		const bluffBonus = async () => {
			const card = await withDice([[10, 20]], () => rollQuickCheck(mark, { skill: "bluff", attribute: "cha", aimedAt: con }));
			return cardModifiers(current(card)).bonus;
		};
		const before = await bluffBonus();
		// An opposing Detect Lie aimed at the Con Artist, which succeeds once the DC is set.
		const card = await withDice([[15, 20]], () => rollQuickCheck(mark, {
			skill: "senseMotive", check: "detectLie", attribute: "wis", aimedAt: con, extra: { against: con.uuid }
		}));
		await setDc(card, 5);
		await waitFor(() => (con.getFlag(SYSTEM_ID, "baited") ?? []).length === 1, { message: "the mark baited" });
		expect(con.getFlag(SYSTEM_ID, "baited")[0].uuid).toBe(mark.uuid);
		expect(sum(againstRules(con, { skill: "bluff", roller: mark.uuid }).modifiers)).toBe(-2);
		expect(sum(againstRules(con, { skill: "bluff", roller: other.uuid }).modifiers)).toBe(0);
		expect(await bluffBonus(), "the mark's next check against the Con Artist").toBe(before - 2);
		const defense = (attacker) => sum(defenseRulesFor(con, { weapon: {}, band: null, action: "standardAttack", trick: "none", attacker }).modifiers);
		expect(defense(mark) - defense(other), "the mark's attacks").toBe(2);
		// Setting the DC again doesn't bait twice.
		await setDc(card, 6);
		expect(con.getFlag(SYSTEM_ID, "baited").length).toBe(1);
		await endScene();
		await waitFor(() => sum(againstRules(con, { skill: "bluff", roller: mark.uuid }).modifiers) === 0, { message: "the scene over" });
	}, SLOW);

	it("Status Quo rolls Manipulate (Int) against the witnesses' best Wisdom, and its card line (p69)", async () => {
		const cleaner = await classAgent("Cleaner", 3);
		const action = await actionOf(cleaner, "statusQuo");
		expect(action.statusQuo.standard).toBe(3);
		const [first, second, crowd, boss] = await Promise.all([
			makeActor("npc", { ...linked, name: "Witness One", system: { category: "standard", attributes: { wis: { base: 12 } } } }),
			makeActor("npc", { ...linked, name: "Witness Two", system: { category: "standard", attributes: { wis: { base: 15 } } } }),
			makeActor("npc", { ...linked, name: "Witness Crowd", system: { category: "standard", crowd: 3 } }),
			makeActor("npc", { ...linked, name: "Witness Boss", system: { category: "special" } })
		]);
		await viewScene([{ actor: cleaner, x: 2, y: 2 }, { actor: first, x: 4, y: 2 }, { actor: second, x: 5, y: 2 }, { actor: crowd, x: 6, y: 2 },
			{ actor: boss, x: 7, y: 2 }]);
		await tokensDrawn(cleaner, first, second, crowd, boss);
		// Too many standard NPCs (1 + 3 past career level 3), and a special one with others: refused, nothing spent.
		await targetAll(first, crowd);
		expect(await useFeatAction(cleaner, action.ref)).toBe(false);
		await targetAll(boss, first);
		expect(await useFeatAction(cleaner, action.ref)).toBe(false);
		await targetAll(first, second);
		const count = game.messages.size;
		const card = await withDice([[19, 20]], async () => {
			fillNext({});
			expect(await useFeatAction(cleaner, action.ref)).toBe(true);
			return newMessage(count, (message) => cardState(message)?.statusQuo, "the Status Quo check");
		});
		const state = current(card);
		expect(state.skill).toBe("manipulate");
		expect(state.attribute).toBe("int");
		expect(state.dc).toBe(15);
		await waitFor(() => game.messages.get(card.id).content.includes("Status Quo"), { message: "the card's line" });
		releaseTargets();
	}, SLOW);

	it("Friends on the Force's officers leave once one loses a wound point (p48)", async () => {
		const sleuth = await classAgent("Sleuth", 5, [["It's Elementary", "friendsOnTheForce"]]);
		await viewScene([sleuth]);
		const action = await actionOf(sleuth, "friendsOnTheForce");
		expect(action.callIn.leavesWounded).toBe(true);
		expect(await useFeatAction(sleuth, action.ref)).toBe(true);
		const officers = await waitFor(() => game.actors.find((actor) => actor.getFlag(SYSTEM_ID, "companion")?.owner === sleuth.uuid) ?? null,
			{ message: "the officers" });
		expect(officers.getFlag(SYSTEM_ID, "companion").leavesWounded).toBe(true);
		// The GC made them special, so they have wounds to lose.
		await officers.update({ "system.category": "special" });
		await waitFor(() => officers.system.wounds?.max > 0, { message: "special officers" });
		const id = officers.id;
		await officers.update({ "system.wounds.damage": 1 });
		await waitFor(() => !game.actors.get(id), { message: "the officers gone" });
	}, SLOW);

	it("Nimble's free Acrobatics check costs 1 action die and the round's use the Feint shares (p80)", async () => {
		const raptor = await classAgent("Raptor", 1);
		await raptor.update({ "system.actionDice.value": 3 });
		const action = await actionOf(raptor, "nimbleAcrobatics");
		const feint = await waitFor(() => raptor.system.rules.find((rule) => rule.key === "actionTime" && rule.value?.actions?.includes("feint")),
			{ message: "the free Feint" });
		expect(feint.uses.pool).toBe(action.uses.pool);
		expect(await useFeatAction(raptor, action.ref)).toBe(true);
		await waitFor(() => raptor.system.actionDice.value === 2, { message: "the die spent" });
		// The round's use is gone.
		expect(await useFeatAction(raptor, action.ref)).toBe(false);
		expect(raptor.system.actionDice.value).toBe(2);
	}, SLOW);

	it("Orders gives teammates who see or hear the Pointman a synergy box until it's carried out (p42–43)", async () => {
		const pointman = await classAgent("Pointman", 4, [], { name: "Smoke Pointman" });
		const [ally, extra] = await Promise.all([makeActor("agent", { ...linked, name: "Smoke Ally" }), makeActor("agent", { ...linked, name: "Smoke Extra" })]);
		const action = await actionOf(pointman, "orders");
		expect(action.orders.bonus).toBe(1);
		await viewScene([{ actor: pointman, x: 2, y: 2 }, { actor: ally, x: 3, y: 2 }, { actor: extra, x: 4, y: 2 }]);
		await tokensDrawn(pointman, ally, extra);
		// A Cha modifier of 0 reaches 1 ally.
		await targetAll(ally, extra);
		expect(await useFeatAction(pointman, action.ref)).toBe(false);
		await targetAll(ally);
		const count = game.messages.size;
		fillNext({ text: "Hold the stairwell" });
		expect(await useFeatAction(pointman, action.ref)).toBe(true);
		const card = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.orderCard, "the order's card");
		await waitFor(() => (pointman.getFlag(SYSTEM_ID, "orders") ?? []).length === 1, { message: "the order kept" });
		const boxes = orderRules(ally);
		expect(boxes.length).toBe(1);
		expect([boxes[0].type, boxes[0].value, boxes[0].roll]).toEqual(["synergy", 1, "skill"]);
		expect(assistRules(ally, {}).some((rule) => rule.source === "orders")).toBe(true);
		expect(orderRules(pointman).length, "the Pointman's own").toBe(1);
		releaseTargets();
		await clickCard(card, "[data-order-done=done]");
		await waitFor(() => !(pointman.getFlag(SYSTEM_ID, "orders") ?? []).length, { message: "the order carried out" });
		expect(orderRules(ally)).toEqual([]);
	}, SLOW);
});
