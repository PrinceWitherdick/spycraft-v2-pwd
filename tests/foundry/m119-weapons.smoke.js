/**
 * M119: weapons in the packs. Factory upgrades and the G36's choice of sight (p304, p310), vehicle weapons' fire modes
 * (p299–300), underbarrel launchers (p272, p316), a launcher's rounds' weight (p273), how loud a shot is (p121, p303),
 * tracers (p323), Clockwork Action and the duckbill (p318), retractable weapons (p320), flamethrower fuel and a threat
 * on a flamethrower (p315–316), and gathering caltrops (p307).
 *
 * The weapons and upgrades come from the compendium.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { againstRules } from "../../module/actions/feat-rules.js";
import { dropCaltrops } from "../../module/actions/weapon-handling.js";
import { cardState, postCheckCard } from "../../module/chat/check-card.js";
import { PLAIN_CHECK, cardOutcome } from "../../module/rules/check-card.js";
import { LAST_FIRED_FLAG } from "../../module/rules/weapon-quirks.js";
import { WEAPON_CATEGORIES } from "../../module/rules/weapons.js";
import { gearPlayContext, runGearPlay } from "../../module/sheets/gear-play.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, renderSheet, stage, waitFor } from "./harness.js";
import {
	clickCard, everyDie, fight, fillNext, loc, makePlayer, newMessage, releaseTargets, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
const linked = { prototypeToken: { actorLink: true } };
const isAttack = (message) => cardState(message)?.attack;

/** An agent with weapons from the packs, drawn and trained in them. */
async function armedAgent(weapons, { ready = "drawn", data = {} } = {}) {
	const agent = await makeActor("agent", foundry.utils.mergeObject({ ...linked, system: { actionDice: { value: 8 } } }, data));
	const items = await giveItems(agent, "weapons", weapons);
	await agent.updateEmbeddedDocuments("Item", items.map((item) => ({ _id: item.id, "system.ready": ready })));
	const proficiencies = [...new Set(items.map((item) => WEAPON_CATEGORIES[item.system.category]?.proficiency).filter(Boolean))];
	await agent.update({ "system.proficiencies": [...new Set([...(agent.system.proficiencies ?? []), ...proficiencies])] });
	return { agent, weapons: items.map((item) => agent.items.get(item.id)) };
}

/** Upgrades from the pack installed in a weapon. */
async function install(agent, weapon, names) {
	const items = await giveItems(agent, "upgrades", names);
	await agent.updateEmbeddedDocuments("Item", items.map((item) => ({ _id: item.id, "system.installedIn": weapon.id })));
	return items.map((item) => agent.items.get(item.id));
}

/** The agent at 5,5 and an NPC at 7,5, targeted; in a started fight on the agent's turn, if asked. */
async function face(agent, { combat = false, foe = null } = {}) {
	releaseTargets();
	const target = foe ?? await makeActor("npc", { ...linked, system: { category: "standard" } });
	await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: target, x: 7, y: 5, disposition: HOSTILE }]);
	await tokensDrawn(agent, target);
	tokenOf(target).setTarget(true, { releaseOthers: true });
	if (!combat) return { foe: target, combat: null };
	const fightOn = await fight([tokenOf(agent), tokenOf(target)], [20, 10]);
	await fightOn.startCombat();
	await waitFor(() => fightOn.combatant?.actorId === agent.id, { message: "the agent's turn" });
	return { foe: target, combat: fightOn };
}

/** Attack, answering the dialog, at a set natural roll; resolves with the attack card. */
async function attack(actor, weapon, values = {}, natural = 15) {
	const count = game.messages.size;
	fillNext(values);
	await withDice(everyDie(natural), () => rollAttack(actor, { weapon: weapon?.id ?? null }));
	return newMessage(count, isAttack, "the attack card");
}

/** Warnings shown while the body runs, once one has been. */
async function warningsDuring(body) {
	const shown = [];
	const original = ui.notifications.warn;
	ui.notifications.warn = (message, options) => {
		shown.push(String(message));
		return original.call(ui.notifications, message, options);
	};
	try {
		await body();
		// The warning that marks the refusal, which a card button's handler shows after the click returns.
		await waitFor(() => shown.length, { message: "the refusal's warning" });
	} finally {
		ui.notifications.warn = original;
	}
	return shown;
}

describe("m119 weapons in the packs", () => {
	it("factory upgrades work: the L85A1's scope, the HK33SG1's bipod; the G36 picks its sight outside a fight (p304, p310)", async () => {
		const { agent, weapons: [l85, hk, g36] } = await armedAgent(["Enfield L85A1, 5.56x45mm NATO", "H&K HK33SG1, 5.56x45mm NATO", "H&K G36, 5.56x45mm NATO"]);
		expect(l85.system.rules.some((rule) => rule.id.startsWith("upg-sightTelescopic") && rule.key === "ignoredIncrements"), "the 4× scope").toBe(true);
		expect(hk.system.rules.some((rule) => rule.id.startsWith("upg-bipod") && rule.key === "bipodBrace"), "the bipod").toBe(true);
		expect(g36.system.quirks.switchTo).toBe("telescopic");
		expect(g36.system.quirks.switchChoice).toBe(true);
		expect(gearPlayContext(g36).lines).toContain(loc("spycraft.quirks.unswitchedLine.telescopic"));
		stage("switched outside a fight, for no action");
		await runGearPlay(g36, "switchOperation");
		await waitFor(() => agent.items.get(g36.id).system.switched, { message: "the 6× sight" });
		stage("refused in a fight");
		await face(agent, { combat: true });
		const shown = await warningsDuring(() => runGearPlay(agent.items.get(g36.id), "switchOperation"));
		expect(shown).toContain(loc("spycraft.quirks.choiceInFight", { weapon: g36.name }));
		expect(agent.items.get(g36.id).system.switched, "still the 6× sight").toBe(true);
	});

	it("vehicle weapons fire their type's modes: a machine gun Burst and Full Auto, a cannon Single-Shot (p299–300)", async () => {
		const agent = await makeActor("agent", linked);
		const [gun, cannon, gatling] = await giveItems(agent, "upgrades", ["Machine gun, heavy", "Cannon, 75mm", "Gatling gun, 25mm"]);
		expect(agent.items.get(gun.id).system.fireModes).toEqual(["B", "F"]);
		expect(agent.items.get(cannon.id).system.fireModes).toEqual(["S"]);
		expect(agent.items.get(gatling.id).system.fireModes, "a Gatling, its GAT read").toEqual(["F"]);
	});

	it("an underbarrel launcher fires only mounted, and lowers the rifle's Recoil by its weight (p272)", async () => {
		const { agent, weapons: [rifle, launcher] } = await armedAgent(["Colt M16A3, 5.56x45mm NATO", "Colt M203, 40mm"]);
		const recoil = rifle.system.recoilValue;
		await face(agent);
		const shown = await warningsDuring(() => rollAttack(agent, { weapon: launcher.id }));
		expect(shown).toContain(loc("spycraft.attack.underbarrelOnly", { weapon: launcher.name }));
		stage("the sheet's Mount on");
		const sheet = await renderSheet(launcher);
		const select = sheet.element.querySelector("select[name='system.mountedOn']");
		expect(select, "a Mount on select").toBeTruthy();
		expect([...select.options].map((option) => option.value)).toContain(rifle.id);
		await sheet.close();
		await launcher.update({ "system.mountedOn": rifle.id });
		await waitFor(() => agent.items.get(rifle.id).system.recoilValue === recoil - 3, { message: "Recoil −3" });
		expect(agent.items.get(launcher.id).system.mayFire).toBe(true);
	});

	it("a launcher's missiles weigh apart from it: the Javelin's 3 carried add 75.3 lbs. (p273)", async () => {
		const { weapons: [javelin] } = await armedAgent(["Raytheon Javelin"]);
		expect(javelin.system.roundWeight).toBe(25.1);
		expect(Math.abs(javelin.system.carriedWeight - (14 + 3 * 25.1)) < 0.01, `${javelin.system.carriedWeight} lbs.`).toBe(true);
	});

	it("an integral suppressor muffles the shot this round for those listening (p303)", async () => {
		const { agent, weapons: [covert] } = await armedAgent(["AI AW Covert, 7.62×51mm NATO"]);
		await face(agent);
		await attack(agent, covert);
		await waitFor(() => agent.items.get(covert.id).getFlag(SYSTEM_ID, LAST_FIRED_FLAG), { message: "the shot recorded" });
		const muffled = againstRules(agent, { skill: "notice", check: "awareness" }).modifiers.map((modifier) => modifier.value);
		expect(muffled, "−10 to hear it").toContain(-10);
		stage("a round later, it's not this round's shot");
		await game.time.advance(12);
		expect(againstRules(agent, { skill: "notice", check: "awareness" }).modifiers.some((modifier) => modifier.value === -10)).toBe(false);
	});

	it("Clockwork Action: an error rolls 1d6, and an even result can't be activated (p318)", async () => {
		const { agent, weapons: [rifle] } = await armedAgent(["H&K G36, 5.56x45mm NATO"]);
		await install(agent, rifle, ["Clockwork action"]);
		expect(agent.items.get(rifle.id).system.quirks.errorGuard).toBe(true);
		await face(agent);
		const card = await attack(agent, agent.items.get(rifle.id), {}, 1);
		const state = cardState(card);
		expect(state.errorGuard, "the d6 kept").toBeTruthy();
		expect(cardOutcome(state).canActivateError).toBe(!state.errorGuard.held);
	});

	it("a duckbill fed a slug: no attack, the duckbill destroyed, the shotgun saves (p318)", async () => {
		const { agent, weapons: [shotgun] } = await armedAgent(["Benelli M1 Tactical, 12 gauge (slug)"]);
		const [bill] = await install(agent, shotgun, ["Duckbill"]);
		await face(agent);
		const count = game.messages.size;
		await rollAttack(agent, { weapon: shotgun.id });
		expect(game.messages.contents.slice(count).some(isAttack), "no attack card").toBe(false);
		await waitFor(() => agent.items.get(bill.id)?.system.condition === "destroyed", { message: "the duckbill destroyed" });
		expect(game.messages.contents.slice(count).some((message) => message.content.includes(loc("spycraft.quirks.duckbill.misfire", {
			name: agent.name, weapon: shotgun.name, ammo: loc("spycraft.ammo.kinds.standard")
		})))).toBe(true);
	});

	it("a switchblade folds a Size smaller; field fuel costs a flamethrower error range and range (p306, p315)", async () => {
		const { agent, weapons: [knife, flamer] } = await armedAgent(["Knife, switchblade", "U.S. Arsenal M2A1"]);
		expect(knife.system.sizeCategory).toBe("D");
		await runGearPlay(knife, "switchOperation");
		await waitFor(() => agent.items.get(knife.id).system.sizeCategory === "F", { message: "folded, Fine" });
		const { errorRange, rangeIncrement } = flamer.system;
		await flamer.update({ "system.fuel": "field" });
		await waitFor(() => agent.items.get(flamer.id).system.errorRange === errorRange + 1, { message: "error range +1" });
		expect(agent.items.get(flamer.id).system.rangeIncrement).toBe(Math.floor(rangeIncrement / 2 / 5) * 5);
	});

	it("a threat on someone wearing a flamethrower may strike it instead, for 4 dice (p316)", async () => {
		// A player's agent pays with their own dice (the GC's pay for anyone else).
		const user = await makePlayer();
		const { agent, weapons: [rifle] } = await armedAgent(["Colt M4A1, 5.56x45mm NATO"], { data: { ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } } });
		const foe = await makeActor("npc", { ...linked, system: { category: "standard" } });
		const [flamer] = await giveItems(foe, "weapons", ["U.S. Arsenal M2A1"]);
		await face(agent, { foe });
		const card = await attack(agent, rifle, {}, 20);
		await clickCard(card, "[data-card-extra=strikeFlamethrower]");
		await waitFor(() => cardState(game.messages.get(card.id)).attack.aimItem?.uuid === foe.items.get(flamer.id).uuid, { message: "aimed at the flamethrower" });
		expect(agent.system.actionDice.value, "4 dice spent").toBe(4);
		expect(cardOutcome(cardState(game.messages.get(card.id))).critical).toBe(true);
	});

	it("gathering caltrops clears their square and gives a set back (p307)", async () => {
		const { agent, weapons: [caltrops] } = await armedAgent(["Caltrops, 1 set (×3)"]);
		await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }]);
		const card = await postCheckCard(agent, {
			...PLAIN_CHECK, actor: agent.uuid, attribute: "dex", natural: 10, bonus: 0, modifiers: [], dc: null, boosts: [], threatDice: 0, errorDice: 0,
			attack: { purpose: "attack", weapon: { id: caltrops.id, name: caltrops.name }, damage: { types: [] } }
		});
		const size = canvas.scene.grid.size;
		const region = await dropCaltrops({ actor: agent, point: { x: 7.5 * size, y: 5.5 * size }, name: caltrops.name, message: card.id });
		expect(region, "the square strewn").toBeTruthy();
		const before = agent.items.get(caltrops.id).system.quantity;
		await clickCard(card, "[data-card-extra=gatherCaltrops]");
		await waitFor(() => !canvas.scene.regions.get(region.id), { message: "the square cleared" });
		await waitFor(() => agent.items.get(caltrops.id).system.quantity === before + 1, { message: "a set back" });
	});

	it("gathering caltrops in a fight takes one full round a round (p307)", async () => {
		const { agent, weapons: [caltrops] } = await armedAgent(["Caltrops, 1 set (×3)"]);
		await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }]);
		const combat = await fight([tokenOf(agent)]);
		await combat.startCombat();
		const card = await postCheckCard(agent, {
			...PLAIN_CHECK, actor: agent.uuid, attribute: "dex", natural: 10, bonus: 0, modifiers: [], dc: null, boosts: [], threatDice: 0, errorDice: 0,
			attack: { purpose: "attack", weapon: { id: caltrops.id, name: caltrops.name }, damage: { types: [] } }
		});
		const size = canvas.scene.grid.size;
		const region = await dropCaltrops({ actor: agent, point: { x: 7.5 * size, y: 5.5 * size }, name: caltrops.name, message: card.id });
		const gathered = () => canvas.scene.regions.get(region.id)?.getFlag(SYSTEM_ID, "caltrops")?.gathered ?? 0;
		await clickCard(card, "[data-card-extra=gatherCaltrops]");
		await waitFor(() => gathered() === 1, { message: "a round's gathering" });
		// Refused with a warning before anything is spent (module/actions/weapon-handling.js gatherCaltrops).
		await warningsDuring(() => clickCard(card, "[data-card-extra=gatherCaltrops]"));
		expect(gathered(), "no second round's worth in the same round").toBe(1);
		await combat.nextRound();
		await clickCard(card, "[data-card-extra=gatherCaltrops]");
		await waitFor(() => gathered() === 2, { message: "the next round's gathering" });
	});
});
