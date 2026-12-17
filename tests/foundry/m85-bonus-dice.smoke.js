/**
 * M85: action dice that come and go. A scene's dice are spent first and what's left goes as it ends (Adrenaline
 * Junkie, p83); Hot-Blooded's die passed to a teammate as a fight starts, gone at its end (p73); Bait and Switch's d4
 * from an opponent's successful Sense Motive, held apart and boosting from the card (p70); Fortune's Fool's trade
 * (p191); Fortune Favors the Bold's 2 d6 past a d12 (p191); Improved Fortune's die of the Pointman's size (p43).
 *
 * The abilities come from their compendium classes, the feats from the compendium's feats.
 */
import { awardDie, giveRollerDice, spendAgentDice, startSession } from "../../module/actions/action-dice.js";
import { rollQuickCheck } from "../../module/actions/check.js";
import { endScene } from "../../module/actions/scene.js";
import { cardState } from "../../module/chat/check-card.js";
import { describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import {
	PISTOL, SLOW, agentWithGear, attackFromSheet, clickCard, fight, fillNext, giveFeats, linked, newMessage, releaseTargets, rendered, setDc,
	setSetting, setting, sheetOn, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

/** An agent with levels in one compendium class. */
async function classAgent(name, levels, data = {}) {
	const agent = await makeActor("agent", { ...linked, ...data });
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

/** A check card's state as it is now. */
const current = (message) => cardState(game.messages.get(message.id));

/** The dice an agent holds apart from their pool. */
const held = (agent) => agent.system.actionDice.extra.filter((entry) => entry.count > 0);

describe("m85 action dice that come and go", () => {
	it("a scene's die is spent first, and one left over goes as the scene ends (Adrenaline Junkie, p83)", async () => {
		const agent = await makeActor("agent", linked);
		await agent.update({ "system.actionDice.value": 3 });
		await giveRollerDice(agent, 1, { lasts: "scene", source: "Smoke Rush" });
		expect(agent.system.actionDice.value).toBe(4);
		expect(agent.system.actionDice.fleeting).toEqual([{ count: 1, lasts: "scene", source: "Smoke Rush", vehicle: "" }]);
		// Spent first: the scene's end then takes nothing.
		expect(await spendAgentDice(agent, 1)).toBe(true);
		expect(agent.system.actionDice.fleeting).toEqual([]);
		await endScene();
		expect(agent.system.actionDice.value).toBe(3);
		// Kept: the scene's end takes it.
		await giveRollerDice(agent, 1, { lasts: "scene", source: "Smoke Rush" });
		const count = game.messages.size;
		await endScene();
		await waitFor(() => agent.system.actionDice.value === 3, { message: "the scene's die gone" });
		expect(agent.system.actionDice.fleeting).toEqual([]);
		await newMessage(count, (message) => message.content.includes(agent.name) && message.content.includes("(1)"), "the note");
	});

	it("Hot-Blooded passes a fight's die to a teammate as it starts, and the fight's end takes it (p73)", async () => {
		const grunt = await classAgent("Grunt", 1, { name: "Smoke Grunt" });
		await waitFor(() => grunt.system.featEffects?.passStartDie, { message: "Hot-Blooded's pass" });
		const mate = await makeActor("agent", { name: "Smoke Mate", ...linked });
		const npc = await makeActor("npc", { name: "Smoke Foe", ...linked });
		await viewScene([
			{ actor: grunt, x: 2, y: 2, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
			{ actor: mate, x: 3, y: 2, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
			{ actor: npc, x: 10, y: 10, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }
		]);
		await tokensDrawn(grunt, mate, npc);
		await grunt.update({ "system.actionDice.value": 2 });
		await mate.update({ "system.actionDice.value": 2 });
		const combat = await fight([tokenOf(grunt), tokenOf(mate), tokenOf(npc)], [20, 15, 10]);
		// The Grunt's player picks the teammate in the dialog.
		fillNext({}, mate.uuid);
		await combat.startCombat();
		await waitFor(() => mate.system.actionDice.value === 3, { message: "the passed die" });
		expect(mate.system.actionDice.fleeting).toEqual([{ count: 1, lasts: "combat", source: "Hot-Blooded", vehicle: "" }]);
		await waitFor(() => grunt.system.actionDice.value === 2, { message: "the Grunt's die passed" });
		expect(grunt.system.actionDice.fleeting, "the Grunt's fight die went").toEqual([]);
		await combat.delete();
		await waitFor(() => mate.system.actionDice.value === 2, { message: "the fight's die gone" });
		expect(mate.system.actionDice.fleeting).toEqual([]);
	}, SLOW);

	it("Bait and Switch: a successful Sense Motive aimed at the Con Artist gives a d4, which boosts from the card (p70)", async () => {
		const con = await classAgent("Con Artist", 6, { name: "Smoke Con" });
		await waitFor(() => con.system.featEffects?.baitAndSwitch, { message: "Bait and Switch" });
		expect(con.system.actionDice.die, "a d6 pool at career level 6").toBe(6);
		const npc = await makeActor("npc", { name: "Smoke Mark" });
		// An opposing Detect Lie names whom it's against, as the Bluff's card rolls it (module/actions/social.js).
		const card = await withDice([[15, 20]], () => rollQuickCheck(npc, {
			skill: "senseMotive", check: "detectLie", attribute: "wis", aimedAt: con, extra: { against: con.uuid }
		}));
		expect(current(card).against).toBe(con.uuid);
		// No DC yet: no die to claim.
		await rendered(card);
		expect(document.querySelector(`#chat [data-message-id="${card.id}"] [data-card-extra=baitAndSwitch]`)).toBe(null);
		await setDc(card, 5);
		await clickCard(card, "[data-card-extra=baitAndSwitch]");
		await waitFor(() => held(con).length === 1, { message: "the d4 held apart" });
		expect(held(con)[0].die).toBe(4);
		expect(held(con)[0].lasts).toBe("scene");
		await waitFor(() => !document.querySelector(`#chat [data-message-id="${card.id}"] [data-card-extra=baitAndSwitch]`), { message: "claimed once" });

		// The Con Artist's own check offers it as a boost of its own size.
		const own = await withDice([[10, 20]], () => rollQuickCheck(con, { skill: "bluff", attribute: "cha" }));
		const id = held(con)[0].id;
		const pool = con.system.actionDice.value;
		// The die is rolled once the d4 is paid, so the dice stay fixed until the boost is on the card.
		await withDice([[3, 4]], async () => {
			await clickCard(own, `[data-check-action="reserve.held.${id}"]`);
			await waitFor(() => current(own).boosts.length === 1, { message: "the boost" });
		});
		expect(current(own).boosts[0]).toBe(3);
		expect(held(con), "the d4 spent").toEqual([]);
		expect(con.system.actionDice.value, "the pool untouched").toBe(pool);

		// Another, unspent, goes as the scene ends.
		const again = await withDice([[15, 20]], () => rollQuickCheck(npc, { skill: "investigation", attribute: "int", aimedAt: con, extra: { against: con.uuid } }));
		await setDc(again, 5);
		await clickCard(again, "[data-card-extra=baitAndSwitch]");
		await waitFor(() => held(con).length === 1, { message: "a second d4" });
		await endScene();
		await waitFor(() => held(con).length === 0, { message: "the scene's d4 gone" });
	}, SLOW);

	it("Fortune's Fool trades a die for one the size of the henchman's die the GC spent on the error (p191)", async () => {
		const fool = await classAgent("Soldier", 6, { name: "Smoke Fool" });
		await giveFeats(fool, ["Fortune's Fool"]);
		await waitFor(() => fool.system.featEffects?.fortunesFool, { message: "Fortune's Fool" });
		await fool.update({ "system.actionDice.value": 3 });
		const henchman = await makeActor("npc", { name: "Smoke Henchman", system: { category: "special", qualities: [{ key: "henchman", rank: 1, choice: "" }] } });
		await waitFor(() => henchman.system.gcDie === 8, { message: "the henchman's d8" });
		// With no NPC named, the GC's die has no size (p399), so there's nothing to trade for.
		await setSetting("gcActionDice", 4);
		const plain = await withDice([[1, 20]], () => rollQuickCheck(fool, { skill: "bluff", attribute: "cha" }));
		fillNext({ value: 1 });
		await clickCard(plain, "[data-check-action=error]");
		await waitFor(() => current(plain)?.errorDice === 1, { message: "the first error activated" });
		await rendered(plain);
		expect(document.querySelector(`#chat [data-message-id="${plain.id}"] [data-card-extra=fortunesFool]`), "no trade with no NPC named").toBe(null);
		await setSetting("gcActionDice", 4);
		const card = await withDice([[1, 20]], () => rollQuickCheck(fool, {
			skill: "bluff", attribute: "cha", aimedAt: henchman, extra: { against: henchman.uuid }
		}));
		await rendered(card);
		expect(document.querySelector(`#chat [data-message-id="${card.id}"] [data-card-extra=fortunesFool]`), "no trade before the error's activated").toBe(null);
		fillNext({ value: 1 });
		await clickCard(card, "[data-check-action=error]");
		await waitFor(() => current(card)?.errorDice === 1, { message: "the error activated" });
		expect(setting("gcActionDice")).toBe(3);
		await clickCard(card, "[data-card-extra=fortunesFool]");
		// A d6 given up for the henchman's d8, which isn't the pool's size, so it's held apart for the session.
		await waitFor(() => held(fool).length === 1, { message: "the d8 taken" });
		expect(held(fool)[0].die).toBe(8);
		expect(held(fool)[0].lasts).toBe("session");
		expect(fool.system.actionDice.value).toBe(2);
		expect(setting("gcActionDice"), "the GC gets nothing back").toBe(3);
		await waitFor(() => !document.querySelector(`#chat [data-message-id="${card.id}"] [data-card-extra=fortunesFool]`), { message: "once a card" });
	}, SLOW);

	it("Fortune's Fool reads an attack's target for the size of the die it trades for (p191)", async () => {
		const fool = await agentWithGear([PISTOL]);
		await giveFeats(fool, ["Fortune's Fool"]);
		await waitFor(() => fool.system.featEffects?.fortunesFool, { message: "Fortune's Fool" });
		expect(fool.system.actionDice.die, "a d4 pool at career level 3").toBe(4);
		const henchman = await makeActor("npc", { name: "Smoke Gunman", ...linked, system: { category: "special", qualities: [{ key: "henchman", rank: 1, choice: "" }] } });
		await viewScene([
			{ actor: fool, x: 2, y: 2, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
			{ actor: henchman, x: 4, y: 2, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }
		]);
		await tokensDrawn(fool, henchman);
		tokenOf(henchman).setTarget(true, { releaseOthers: true });
		try {
			await setSetting("gcActionDice", 4);
			const pistol = fool.items.find((item) => item.type === "weapon");
			const card = await withDice([[1, 20]], () => attackFromSheet(fool, pistol));
			expect(current(card).attack?.target?.uuid, "the attack's own target").toBe(henchman.uuid);
			fillNext({ value: 1 });
			await clickCard(card, "[data-check-action=error]");
			await waitFor(() => current(card)?.errorDice === 1, { message: "the critical miss" });
			await clickCard(card, "[data-card-extra=fortunesFool]");
			await waitFor(() => held(fool).length === 1, { message: "the henchman's d8 taken" });
			expect(held(fool)[0].die).toBe(8);
		} finally {
			releaseTargets();
		}
	}, SLOW);

	it("Fortune Favors the Bold past a d12 gives 2 d6 for each die gained (p191)", async () => {
		const bold = await makeActor("agent", { name: "Smoke Bold", ...linked });
		await bold.createEmbeddedDocuments("Item", [{
			name: "Smoke Boldness", type: "feat", system: { rules: [{ id: "die", kind: "modifier", roll: "derived", target: "actionDieStep", value: 5 }] }
		}]);
		await waitFor(() => bold.system.actionDice.die === 6 && bold.system.actionDice.perGain === 2, { message: "2 d6 a die" });
		await startSession([bold]);
		expect(bold.system.actionDice.value, "the starting dice doubled").toBe(bold.system.actionDice.count * 2);
		const before = bold.system.actionDice.value;
		await awardDie(bold);
		expect(bold.system.actionDice.value).toBe(before + 2);
		expect(bold.system.actionDice.awarded, "one award's XP").toBe(1);
		await giveRollerDice(bold, 1);
		expect(bold.system.actionDice.value).toBe(before + 4);
	});

	it("Improved Fortune's die is the Pointman's size, held apart when the teammate's pool is another (p43)", async () => {
		const pointman = await classAgent("Pointman", 10, { name: "Smoke Pointman" });
		await waitFor(() => pointman.system.rules.some((rule) => rule.key === "teamStartingDice"), { message: "Improved Fortune" });
		const mate = await makeActor("agent", { name: "Smoke Rookie", ...linked });
		expect(mate.system.actionDice.die).toBe(4);
		await startSession([mate]);
		const without = mate.system.actionDice.value;
		await startSession([mate, pointman]);
		expect(mate.system.actionDice.value, "the pool unchanged").toBe(without);
		expect(held(mate).map((entry) => [entry.die, entry.count, entry.lasts])).toEqual([[6, 1, "session"]]);

		// The sheet lists it, and its owner may drop one spent elsewhere.
		// The Classic sheet, the default, lists it under the pool on its record panel.
		const sheet = await sheetOn(mate);
		const button = await waitFor(() => sheet.element.querySelector(".spycraft-bonus-dice [data-action=dropBonusDie]"), { message: "the drop button" });
		expect(sheet.element.querySelector(".spycraft-bonus-dice").textContent).toContain("Improved Fortune");
		button.click();
		await waitFor(() => held(mate).length === 0, { message: "the die dropped" });
		await sheet.close();
		// The next session starts afresh.
		await startSession([mate, pointman]);
		expect(held(mate)).toHaveLength(1);
		await startSession([mate]);
		expect(held(mate)).toHaveLength(0);
	}, SLOW);
});
