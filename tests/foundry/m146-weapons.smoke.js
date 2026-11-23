/**
 * M146, group A: ammunition and weapon handling. Hot-loaded rounds' error range (p319), the tactical holster's −4
 * (p319), the twin-magazine shotgun (p312), the revolving grenade launchers' cylinder (p316), the boomerang's return
 * (p307) and the day/night sight's eyepieces (p318).
 *
 * The weapons, upgrades and ammunition come from the compendium.
 */
import { ammoProfile, reloadWeapon } from "../../module/actions/ammo.js";
import { rollAttack } from "../../module/actions/attack.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { againstRules } from "../../module/actions/feat-rules.js";
import { cardState } from "../../module/chat/check-card.js";
import { parseErrorThreat } from "../../module/rules/gear-codes.js";
import { WEAPON_CATEGORIES } from "../../module/rules/weapons.js";
import { gearPlayContext, runGearPlay } from "../../module/sheets/gear-play.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, stage, waitFor } from "./harness.js";
import {
	clickCard, everyDie, fight, fillNext, loc, newMessage, rendered, releaseTargets, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
const linked = { prototypeToken: { actorLink: true } };
const isAttack = (message) => cardState(message)?.attack;
const PISTOL = "FN Browning High-Power, 9mm P";
const NEOSTEAD = "Truvelo Neostead, 12 gauge (shot)";
const MILKOR = "Milkor MGL Mk. 1, 40mm";

/** An agent with weapons from the packs, drawn unless told otherwise, and trained in them unless told otherwise. */
async function armedAgent(weapons, { ready = "drawn", trained = true, data = {} } = {}) {
	const agent = await makeActor("agent", foundry.utils.mergeObject({ ...linked, system: { actionDice: { value: 0 } } }, data));
	const items = await giveItems(agent, "weapons", weapons);
	await agent.updateEmbeddedDocuments("Item", items.map((item) => ({ _id: item.id, "system.ready": ready })));
	if (trained) {
		const proficiencies = [...new Set(items.map((item) => WEAPON_CATEGORIES[item.system.category]?.proficiency).filter(Boolean))];
		await agent.update({ "system.proficiencies": [...new Set([...(agent.system.proficiencies ?? []), ...proficiencies])] });
	}
	return { agent, weapons: items.map((item) => agent.items.get(item.id)) };
}

/** Ammunition items from the pack, linked to a weapon. */
async function linkAmmo(agent, weapon, names) {
	const items = await giveItems(agent, "upgrades", names);
	await agent.updateEmbeddedDocuments("Item", items.map((item) => ({ _id: item.id, "system.weapon": weapon.id })));
	return items.map((item) => agent.items.get(item.id));
}

/** The agent at 5,5 and a standard NPC at 7,5, targeted; in a started fight on the agent's turn, if asked. */
async function face(agent, { combat = false } = {}) {
	releaseTargets();
	const foe = await makeActor("npc", { ...linked, system: { category: "standard" } });
	await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: foe, x: 7, y: 5, disposition: HOSTILE }]);
	await tokensDrawn(agent, foe);
	tokenOf(foe).setTarget(true, { releaseOthers: true });
	if (!combat) return { foe, combat: null, combatant: null };
	const fightOn = await fight([tokenOf(agent), tokenOf(foe)], [20, 10]);
	await fightOn.startCombat();
	await waitFor(() => fightOn.combatant?.actorId === agent.id, { message: "the agent's turn" });
	return { foe, combat: fightOn, combatant: fightOn.combatants.find((entry) => entry.actorId === agent.id) };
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
		await waitFor(() => shown.length, { message: "the warning" });
	} finally {
		ui.notifications.warn = original;
	}
	return shown;
}

describe("m146 weapons", () => {
	it("hot-loaded rounds widen the error range by 1, with a line in the dialog (p319)", async () => {
		const { agent, weapons: [pistol] } = await armedAgent([PISTOL]);
		await face(agent);
		const printed = parseErrorThreat(pistol.system.errorThreat).error;
		const plain = await attack(agent, pistol);
		expect(cardState(plain).error, "standard rounds").toBe(printed);
		stage("hot-loaded");
		const [hot] = await linkAmmo(agent, pistol, ["Full metal jacket, hot-loaded"]);
		await pistol.update({ "system.loadedAmmo": hot.id });
		expect(ammoProfile(agent, agent.items.get(pistol.id)).error).toBe(1);
		let line = "";
		answerDialog((_dialog, element) => {
			line = element.querySelector(".hint")?.textContent ?? "";
		});
		const count = game.messages.size;
		await withDice(everyDie(15), () => rollAttack(agent, { weapon: pistol.id }));
		const card = await newMessage(count, isAttack, "the hot-loaded attack card");
		expect(cardState(card).error, "1 more").toBe(printed + 1);
		expect(line).toContain(loc("spycraft.ammo.loadError", { error: 1 }));
	});

	it("a tactical holster's strap takes −4 off lifting the weapon from it, while it's holstered (p319)", async () => {
		const { agent: wearer, weapons: [pistol] } = await armedAgent([PISTOL], { ready: "stowed" });
		const [holster] = await giveItems(wearer, "upgrades", ["Holster, tactical"]);
		await holster.update({ "system.installedIn": pistol.id });
		const lift = { skill: "sleightOfHand", check: "concealAction" };
		const values = () => againstRules(wearer, lift).modifiers.map((modifier) => modifier.value);
		await waitFor(() => values().includes(-4), { message: "the strap's −4" });
		expect(againstRules(wearer, { skill: "sleightOfHand", check: "stashItemPerson" }).modifiers.some((modifier) => modifier.value === -4)).toBe(false);
		stage("a thief's Conceal Action at the wearer");
		const thief = await makeActor("agent", { ...linked, name: "Layout Thief" });
		releaseTargets();
		await viewScene([{ actor: thief, x: 5, y: 5, disposition: FRIENDLY }, { actor: wearer, x: 6, y: 5, disposition: HOSTILE }]);
		await tokensDrawn(thief, wearer);
		tokenOf(wearer).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		await withDice(everyDie(12), () => rollSkillCheck(thief, "sleightOfHand", { check: "concealAction" }));
		const card = await newMessage(count, (message) => cardState(message)?.check === "concealAction", "the Conceal Action card");
		expect((cardState(card).modifiers ?? []).map((modifier) => modifier.value)).toContain(-4);
		stage("drawn, it's out of the holster");
		await pistol.update({ "system.ready": "drawn" });
		await waitFor(() => !values().includes(-4), { message: "no −4 once drawn" });
	});

	it("a twin-magazine shotgun switches magazines, free with its proficiency and a half action without (p312)", async () => {
		const { agent, weapons: [shotgun] } = await armedAgent([NEOSTEAD], { trained: false });
		const { combatant } = await face(agent, { combat: true });
		const gun = () => agent.items.get(shotgun.id);
		expect(gun().system.quirks.twin).toBe(true);
		expect([gun().system.ammoState.capacity, gun().system.ammoState.loaded]).toEqual([6, 6]);
		expect(gun().system.otherMagazine).toEqual({ capacity: 6, loaded: 6, ammo: "" });
		stage("loading the second magazine with non-lethal shot");
		const [soft] = await linkAmmo(agent, gun(), ["Shot, non-lethal"]);
		await gun().update({ "system.shots": 4 });
		await combatant.update({ "system.spent": 0 });
		await runGearPlay(gun(), "switchMagazine");
		await waitFor(() => gun().system.otherMagazine?.loaded === 4, { message: "the first magazine set aside" });
		expect(combatant.system.spent, "a half action without the proficiency").toBe(1);
		expect(gun().system.ammoState.loaded).toBe(6);
		await combatant.update({ "system.spent": 0 });
		fillNext({ source: soft.id });
		await reloadWeapon(agent, gun());
		await waitFor(() => gun().system.loadedAmmo === soft.id, { message: "the second magazine loaded with non-lethal shot" });
		expect(gun().system.ammoState.loaded, "the standard shot back in its stockpile, 3 non-lethal in").toBe(3);
		expect(ammoProfile(agent, gun()).item?.id).toBe(soft.id);
		expect(gearPlayContext(gun()).lines).toContain(loc("spycraft.quirks.magazines.line", {
			ammo: soft.name, loaded: 3, other: loc("spycraft.ammo.included"), otherLoaded: 4, capacity: 6
		}));
		stage("switching back, trained");
		await agent.update({ "system.proficiencies": [...new Set([...(agent.system.proficiencies ?? []), WEAPON_CATEGORIES[gun().system.category].proficiency])] });
		await combatant.update({ "system.spent": 0 });
		await runGearPlay(gun(), "switchMagazine");
		await waitFor(() => gun().system.loadedAmmo === "", { message: "back to the standard magazine" });
		expect(gun().system.ammoState.loaded).toBe(4);
		expect(gun().system.otherMagazine).toEqual({ capacity: 6, loaded: 3, ammo: soft.id });
		expect(combatant.system.spent, "free with the proficiency").toBe(0);
		expect(ammoProfile(agent, gun()).item).toBeNull();
		const card = await attack(agent, gun());
		expect(cardState(card).attack.ammoName, "standard shot fired").toBe("");
		await waitFor(() => gun().system.ammoState.loaded === 3, { message: "a shot from the magazine in use" });
		expect(gun().system.otherMagazine.loaded, "the other magazine untouched").toBe(3);
	});

	it("a revolving launcher's cylinder takes mixed grenades in order, and turns out of order with a half action (p316)", async () => {
		const { agent, weapons: [launcher] } = await armedAgent([MILKOR]);
		const { combatant } = await face(agent, { combat: true });
		const gun = () => agent.items.get(launcher.id);
		const [he, smoke] = await linkAmmo(agent, gun(), ["40mm high explosive", "40mm smoke"]);
		await gun().update({ "system.stockpileAmmo": he.id, "system.shots": 4 });
		expect(gun().system.cylinder).toEqual(["", "", "", ""]);
		expect(gearPlayContext(gun()).buttons.some((entry) => entry.action === "turnCylinder"), "one kind: nothing to turn to").toBe(false);
		stage("loading smoke behind the high explosive");
		await combatant.update({ "system.spent": 0 });
		fillNext({ source: smoke.id });
		await reloadWeapon(agent, gun());
		await waitFor(() => gun().system.ammoState.loaded === 6, { message: "2 smoke rounds in" });
		expect(gun().system.cylinder, "not emptied to load another kind").toEqual(["", "", "", "", smoke.id, smoke.id]);
		expect(ammoProfile(agent, gun()).item?.id, "the high explosive first").toBe(he.id);
		expect(gearPlayContext(gun()).lines).toContain(loc("spycraft.quirks.cylinder.line", {
			rounds: [loc("spycraft.quirks.cylinder.run", { ammo: he.name, count: 4 }), loc("spycraft.quirks.cylinder.run", { ammo: smoke.name, count: 2 })].join(", ")
		}));
		stage("firing counts down the order");
		await gun().update({ "system.shots": 5 });
		expect(gun().system.cylinder).toEqual(["", "", "", smoke.id, smoke.id]);
		stage("turning the cylinder");
		await combatant.update({ "system.spent": 0 });
		await runGearPlay(gun(), "turnCylinder");
		await waitFor(() => gun().system.cylinder?.[0] === smoke.id, { message: "smoke next" });
		expect(gun().system.cylinder).toEqual([smoke.id, smoke.id, "", "", ""]);
		expect(combatant.system.spent, "a half action").toBe(1);
		expect(ammoProfile(agent, gun()).item?.id).toBe(smoke.id);
	});

	it("a boomerang that misses without an error comes back to be caught; a hit or an error leaves it lying (p307)", async () => {
		const { agent, weapons: [boomerang] } = await armedAgent(["Boomerang"]);
		await face(agent);
		const gun = () => agent.items.get(boomerang.id);
		expect(gun().system.quirks.returns).toBe(true);
		const miss = await attack(agent, gun(), { discretionary: -40 }, 10);
		expect(cardState(miss).attack.returns?.token, "the square it was thrown from").toBeTruthy();
		await waitFor(() => gun().system.ready === "dropped", { message: "out of the hand once thrown" });
		await rendered(miss, (element) => element.querySelector("[data-card-extra=catchBoomerang]"));
		await clickCard(miss, "[data-card-extra=catchBoomerang]");
		await waitFor(() => gun().system.ready === "drawn", { message: "caught" });
		await rendered(miss, (element) => !element.querySelector("[data-card-extra=catchBoomerang]"));
		stage("the thrower moved off the square");
		const moved = await attack(agent, gun(), { discretionary: -40 }, 10);
		await waitFor(() => gun().system.ready === "dropped", { message: "thrown again" });
		await tokenOf(agent).document.update({ x: tokenOf(agent).document.x + canvas.scene.grid.size }, { animate: false });
		const shown = await warningsDuring(() => clickCard(moved, "[data-card-extra=catchBoomerang]"));
		expect(shown).toContain(loc("spycraft.weaponHandling.boomerangMoved", { name: agent.name, weapon: gun().name }));
		expect(gun().system.ready).toBe("dropped");
		stage("an error");
		await gun().update({ "system.ready": "drawn" });
		const erred = await attack(agent, gun(), {}, 1);
		await waitFor(() => gun().system.ready === "dropped", { message: "thrown" });
		await rendered(erred);
		expect(erred && document.querySelector(`[data-message-id="${erred.id}"] [data-card-extra=catchBoomerang]`), "no catch on an error").toBeFalsy();
	});

	it("in a fight, a boomerang is back to be caught only once the round it was thrown in is over (p307)", async () => {
		const { agent, weapons: [boomerang] } = await armedAgent(["Boomerang"]);
		const { combat } = await face(agent, { combat: true });
		const gun = () => agent.items.get(boomerang.id);
		const miss = await attack(agent, gun(), { discretionary: -40 }, 10);
		const { combat: thrownIn, round } = cardState(miss).attack.returns;
		expect([thrownIn, round], "the fight and round it was thrown in").toEqual([combat.id, combat.round]);
		await waitFor(() => gun().system.ready === "dropped", { message: "out of the hand once thrown" });
		await rendered(miss, (element) => element.querySelector("[data-card-extra=catchBoomerang]"));
		const shown = await warningsDuring(() => clickCard(miss, "[data-card-extra=catchBoomerang]"));
		expect(shown).toContain(loc("spycraft.weaponHandling.boomerangInFlight", { weapon: gun().name }));
		expect(gun().system.ready, "still in the air this round").toBe("dropped");
		stage("the next round");
		await combat.nextRound();
		await waitFor(() => combat.round === 2, { message: "round 2" });
		await clickCard(miss, "[data-card-extra=catchBoomerang]");
		await waitFor(() => gun().system.ready === "drawn", { message: "caught at the round's end" });
	});

	it("a day/night sight sees in the dark only with its night eyepiece, swapped in 2 half actions (p318)", async () => {
		const { agent, weapons: [rifle] } = await armedAgent(["Colt M16A1, 5.56x45mm NATO"]);
		const [sight] = await giveItems(agent, "upgrades", ["Sight, day/night (4.1×–8×)"]);
		await sight.update({ "system.installedIn": rifle.id });
		const { combatant } = await face(agent, { combat: true });
		const gun = () => agent.items.get(rifle.id);
		await waitFor(() => gun().system.quirks.switchTo === "night", { message: "the eyepiece switch" });
		expect(gun().system.handling.sights, "the day eyepiece").toEqual([]);
		expect(gearPlayContext(gun()).lines).toContain(loc("spycraft.quirks.unswitchedLine.night"));
		await combatant.update({ "system.spent": 0 });
		await runGearPlay(gun(), "switchOperation");
		await waitFor(() => gun().system.switched === true, { message: "the night eyepiece" });
		expect(combatant.system.spent, "2 half actions").toBe(2);
		expect(gun().system.handling.sights).toEqual(["nightVision"]);
		await combatant.update({ "system.spent": 0 });
		await runGearPlay(gun(), "switchOperation");
		await waitFor(() => gun().system.switched === false, { message: "the day eyepiece again" });
		expect(gun().system.handling.sights).toEqual([]);
	});
});
