/**
 * Explosives, Disarm and drawn weapons (milestone M29): drawing, holstering and dropping weapons and what they
 * cost; the Disarm action's opposed attack checks; setting, detonating and disarming a charge; building a bomb;
 * and a carried blasting cap going off.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { applyDamage } from "../../module/actions/damage.js";
import { buildBomb, chargeState, disarmCharge, makeBomb, setCharge } from "../../module/actions/explosives.js";
import { combatantOf } from "../../module/actions/initiative.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, messagesSince, renderSheet, stage, waitFor } from "./harness.js";
import {
	PISTOL, agentWithGear, attackFromSheet, click, clickCard, everyDie, fight, fillNext, loc, newMessage, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";
import { checkSheet } from "./sheet-checks.js";

/** An owned weapon by name. */
const weaponNamed = (actor, name) => actor.items.find((item) => item.name === name);

/** A charge card posted since `count`. */
const chargeCard = (count) => newMessage(count, (message) => chargeState(message), "the charge card");

describe("drawn weapons", () => {
	it("a weapon is drawn before its first attack, which costs a half action in a fight (p358)", async () => {
		const agent = await agentWithGear([PISTOL]);
		await viewScene([{ actor: agent }]);
		const combat = await fight([tokenOf(agent)]);
		await combat.startCombat();
		const pistol = weaponNamed(agent, PISTOL);
		expect(pistol.system.ready, "a new weapon starts stowed").toBe("stowed");
		await attackFromSheet(agent, pistol, { distance: 20 });
		await waitFor(() => agent.items.get(pistol.id).system.ready === "drawn", { message: "the pistol drawn" });
		await waitFor(() => combatantOf(agent)?.system.spent === 2, { message: `a half action to draw and one to attack (${combatantOf(agent)?.system.spent})` });
	});

	it("the sheet draws, holsters and drops a weapon", async () => {
		const agent = await agentWithGear([PISTOL]);
		const pistol = weaponNamed(agent, PISTOL);
		const sheet = await renderSheet(agent);
		sheet.changeTab("main", "primary", { force: true });
		await click(sheet.element, `[data-item-id="${pistol.id}"] [data-action="cycleReady"]`);
		await waitFor(() => agent.items.get(pistol.id).system.ready === "drawn", { message: "drawn" });
		await click(sheet.element, `[data-item-id="${pistol.id}"] [data-action="dropWeapon"]`);
		await waitFor(() => agent.items.get(pistol.id).system.ready === "dropped" && agent.items.get(pistol.id).system.carried === false, { message: "dropped" });
		await click(sheet.element, `[data-item-id="${pistol.id}"] [data-action="cycleReady"]`);
		await waitFor(() => agent.items.get(pistol.id).system.ready === "drawn" && agent.items.get(pistol.id).system.carried, { message: "picked up" });
		await checkSheet(agent);
	});

	it("the Classic sheet draws a weapon from its Mission Gear line, not its weapon box", async () => {
		const agent = await agentWithGear([PISTOL]);
		await agent.update({ "flags.core.sheetClass":`${SYSTEM_ID}.ClassicAgentSheet` });
		const pistol = weaponNamed(agent, PISTOL);
		const sheet = await renderSheet(agent);
		expect(sheet.element.querySelector(`.spycraft-slot [data-item-id="${pistol.id}"] [data-action="cycleReady"]`), "no draw button in the weapon box").toBe(null);
		sheet.changeTab("back", "primary", { force: true });
		await click(sheet.element, `.spycraft-mission-gear [data-item-id="${pistol.id}"] [data-action="cycleReady"]`);
		await waitFor(() => agent.items.get(pistol.id).system.ready === "drawn", { message: "drawn" });
		await click(sheet.element, `.spycraft-mission-gear [data-item-id="${pistol.id}"] [data-action="cycleReady"]`);
		await waitFor(() => agent.items.get(pistol.id).system.ready === "stowed", { message: "holstered" });

		// A weapon from Possessions isn't Mission Gear; its line under Wealth has the buttons instead.
		await pistol.update({ "system.pick.source": "possession" });
		await waitFor(() => !sheet.element.querySelector(`.spycraft-mission-gear [data-item-id="${pistol.id}"]`), { message: "off the Mission Gear" });
		await click(sheet.element, `.spycraft-wealth [data-item-id="${pistol.id}"] [data-action="cycleReady"]`);
		await waitFor(() => agent.items.get(pistol.id).system.ready === "drawn", { message: "drawn from Possessions" });
	});

	it("an improvised weapon found with a Gear check lies nearby, is used improvised, and breaks on an error (p349)", async () => {
		const agent = await agentWithGear([]);
		const { findImprovised } = await import("../../module/actions/readiness.js");
		answerDialog(() => "yes");
		fillNext({ choice: "Machete" });
		const found = await withDice(everyDie(18), () => findImprovised(agent));
		expect(found?.name, "the weapon found").toBe(loc("spycraft.improvised.named", { weapon: "Machete" }));
		expect(found.system.ready, "it lies where it was found").toBe("dropped");
		expect(agent.system.actionDice.value, "1 action die").toBe(5);
		const card = await withDice(everyDie(1), () => attackFromSheet(agent, found, { distance: 5 }));
		expect(cardState(card).modifiers.some((modifier) => modifier.label === "improvised"), "the improvised penalty").toBe(true);
		await waitFor(() => !agent.items.get(found.id), { message: "the error destroying it" });
	});

	it("hands hold two weapons at most", async () => {
		const agent = await agentWithGear(["Glock 17, 9mm P", "Knife, long", "Sword, broad"]);
		for (const name of ["Glock 17, 9mm P", "Knife, long"]) await weaponNamed(agent, name).update({ "system.ready": "drawn" });
		const { drawWeapon } = await import("../../module/actions/readiness.js");
		expect(await drawWeapon(agent, weaponNamed(agent, "Sword, broad")), "no third weapon").toBe(false);
	});
});

describe("Disarm", () => {
	it("an opposed attack contest; winning drops the opponent's weapon (p358)", async () => {
		const agent = await agentWithGear(["Sword, broad"]);
		const npc = await makeActor("npc", { name: "Thug", prototypeToken: { actorLink: true }, system: { category: "special" } });
		const [knife] = await giveItems(npc, "weapons", ["Knife, long"]);
		await knife.update({ "system.ready": "drawn" });
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: npc, x: 6, y: 5 }]);
		await tokensDrawn(agent, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		stage("the Disarm attack");
		await withDice(everyDie(15), () => attackFromSheet(agent, weaponNamed(agent, "Sword, broad"), { action: "disarm", distance: 5 }));
		const contest = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.contest?.kind === "disarm", "the Disarm contest");
		const sideCards = () => messagesSince(count).filter((message) => cardState(message)?.contest?.message === contest.id);
		await waitFor(() => sideCards().length === 1, { message: "the acting side's attack card" });
		expect(cardState(sideCards()[0]).dc, "an opposed check has no DC").toBe(null);
		stage("the opponent's check");
		await withDice(everyDie(5), async () => {
			await clickCard(contest, "[data-contest-action=roll][data-side=b]");
			await waitFor(() => sideCards().length === 2, { message: "the opponent's attack card" });
		});
		await clickCard(contest, "[data-contest-action=resolve]");
		const over = await waitFor(() => (game.messages.get(contest.id)?.flags?.[SYSTEM_ID]?.contest?.over ? game.messages.get(contest.id) : null), { message: "the contest over" });
		const lines = over.flags[SYSTEM_ID].contest.lines ?? [];
		await waitFor(() => npc.items.get(knife.id)?.system.ready === "dropped", { message: `the knife dropped: ${JSON.stringify(lines)}` });
	});
});

describe("explosives", () => {
	it("a charge is set with a check, its card gives the disarm DC, and detonating it fills its blast (p314)", async () => {
		const agent = await agentWithGear(["Charge, breaching"]);
		await viewScene([{ actor: agent, x: 2, y: 2 }]);
		await tokensDrawn(agent);
		const charge = weaponNamed(agent, "Charge, breaching");
		const point = { x: canvas.grid.size * 8.5, y: canvas.grid.size * 8.5 };
		const count = game.messages.size;
		const card = await withDice(everyDie(12), () => setCharge(agent, charge, rollAttack, { point }));
		const setting = messagesSince(count).find((message) => cardState(message)?.attack?.charge);
		expect(Boolean(setting), "the setting check").toBe(true);
		expect(cardState(setting).modifiers.some((modifier) => modifier.value === -4), "−4 without a demolitions kit").toBe(true);
		const state = chargeState(card);
		expect(state.trigger, "a breaching charge fires by remote").toBe("remote");
		await waitFor(() => fromUuidSync(chargeState(game.messages.get(card.id)).region ?? ""), { message: "its Region" });
		const result = cardState(setting).natural + cardState(setting).bonus;
		await waitFor(() => game.messages.get(card.id).content.includes(String(result + 4)), { message: `the disarm DC ${result + 4} on the card` });

		const areas = game.messages.size;
		await clickCard(card, "[data-charge-action=detonate]");
		await newMessage(areas, (message) => message.flags?.[SYSTEM_ID]?.area, "the blast's area card");
		await waitFor(() => chargeState(game.messages.get(card.id)).status === "detonated", { message: "detonated" });
		await waitFor(() => !fromUuidSync(state.region ?? ""), { message: "the Region gone" });
	});

	it("a Security/Disable check at the DC disarms someone else's charge; its setter needs none (p314–315)", async () => {
		const agent = await agentWithGear(["Charge, breaching"]);
		const other = await makeActor("agent", { name: "Sapper", system: { skills: { security: { bought: [6] } } } });
		const charge = weaponNamed(agent, "Charge, breaching");
		const count = game.messages.size;
		const card = await withDice(everyDie(3), () => setCharge(agent, charge, rollAttack, { point: null }));
		await chargeCard(count);
		fillNext({});
		await withDice(everyDie(20), () => disarmCharge(card, other));
		await waitFor(() => chargeState(game.messages.get(card.id)).status === "disarmed", { message: "disarmed by the check" });

		const again = game.messages.size;
		const own = await withDice(everyDie(10), () => setCharge(agent, charge, rollAttack, { point: null }));
		await chargeCard(again);
		await disarmCharge(own, agent);
		await waitFor(() => chargeState(game.messages.get(own.id)).status === "disarmed", { message: "the setter disarms their own" });
	});

	it("a raw explosive is built into a bomb, its damage and blast growing with its units (p315)", async () => {
		// Two picks of 2 buckets each: a bomb of 4 units draws on both (p314).
		const agent = await agentWithGear(["ANFO, 50 lbs. (×2)", "ANFO, 50 lbs. (×2)"]);
		const parts = await giveItems(agent, "upgrades", ["Detonator, radio (×3)", "Detonator, blasting cap (electric) (×3)"]);
		const anfo = weaponNamed(agent, "ANFO, 50 lbs. (×2)");
		expect(anfo.system.explosiveForm).toBe("raw");
		const count = game.messages.size;
		fillNext({ value: 4 });
		fillNext(Object.fromEntries(parts.map((part) => [part.id, true])));
		await buildBomb(agent, anfo);
		const task = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.complexTask?.bomb, "the bomb's task card");
		const state = task.flags[SYSTEM_ID].complexTask;
		// The radio detonator's 22, +1 for each of 2 parts and 4 units.
		expect(state.dc, "the build's Complexity DC").toBe(28);
		expect(state.need, "twice the Caliber in Challenges").toBe(4);
		const id = await makeBomb(agent, state.bomb);
		const bomb = agent.items.get(id);
		expect(bomb.system.damage).toBe("8d6");
		expect(bomb.system.qualities).toContain("BLS (20 ft.)");
		expect(bomb.system.explosiveForm).toBe("bomb");
		expect(parts.every((part) => agent.items.get(part.id).system.installedIn === id), "the parts installed in it").toBe(true);
		expect(agent.items.some((item) => item.system.explosiveForm === "raw"), "the ANFO used up").toBe(false);
	});

	it("a carried electric blasting cap that fails its save goes off on its carrier (p315)", async () => {
		const agent = await agentWithGear([]);
		await giveItems(agent, "upgrades", ["Detonator, blasting cap (electric) (×3)"]);
		const count = game.messages.size;
		await withDice(everyDie(1), () => applyDamage(agent, { amounts: [20], types: ["electric"], reason: "test" }));
		const card = await chargeCard(count);
		expect(chargeState(card).status).toBe("triggered");
		expect(chargeState(card).carrier).toBe(agent.uuid);
	});

	it("a hit that's its carrier's Mother Hen half for a blasting cap doesn't expose that cap again (p199)", async () => {
		const agent = await agentWithGear([]);
		const [cap] = await giveItems(agent, "upgrades", ["Detonator, blasting cap (electric) (×3)"]);
		const count = game.messages.size;
		// applyDamage waits on what a landed hit sets off, carried explosives included (module/actions/damage.js).
		await withDice(everyDie(1), () => applyDamage(agent, { amounts: [20], types: ["electric"], spare: cap.uuid, reason: "test" }));
		expect(messagesSince(count).filter((message) => chargeState(message)).length, "no charge card").toBe(0);
		expect(agent.items.has(cap.id), "the cap's still carried").toBe(true);
	});
});
