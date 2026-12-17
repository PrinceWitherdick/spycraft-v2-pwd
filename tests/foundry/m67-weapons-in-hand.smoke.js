/**
 * M67, weapons in hand: Knife Basics' and Steel Rain's always-readied weapons (p181, p184), Steel Rain's Cover Fire with
 * a hurled weapon, Trick Shot's Strafe (p185), Autofire Basics' half-action Cover Fire (p182), Battle Hardened (p174),
 * Marksmanship Basics' Aim and Brace (p184), Gun-Fu's free pick-up (p85), Gunnery (p53), Whatever's Handy (p67), and the
 * Contacts feats' later contacts (p203–207).
 */
import { rollAttack } from "../../module/actions/attack.js";
import { actionTimeFor, aimCombatant } from "../../module/actions/combat-actions.js";
import { addStatus } from "../../module/actions/conditions.js";
import { armedOf, rollerContext, rollRules } from "../../module/actions/feat-rules.js";
import { drawWeapon } from "../../module/actions/readiness.js";
import { cardState } from "../../module/chat/check-card.js";
import { weaponDescriptor } from "../../module/rules/feat-rules.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, fromPack, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import {
	SLOW, PISTOL, RIFLE, agentWithGear, find, loc, redraw, everyDie, fight, fillNext, giveFeats, itemForm, newMessage, releaseTargets, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
const isAttack = (message) => cardState(message)?.attack;

/**
 * An agent and NPCs on a scene, the NPCs in a row to the agent's right from `gap` squares on, the first targeted (all
 * of them with `all`), in a started combat on the agent's turn if asked.
 * @returns {Promise<{agent: Actor, foes: Actor[], combatant: Combatant|null}>}
 */
async function scene(agent, { npcs = 1, gap = 1, all = false, combat = false } = {}) {
	releaseTargets();
	const made = [];
	for (let index = 0; index < npcs; index++) made.push(await makeActor("npc"));
	await viewScene([
		{ actor: agent, x: 5, y: 5, disposition: FRIENDLY },
		...made.map((actor, index) => ({ actor, x: 5 + gap + index, y: 5, disposition: HOSTILE }))
	]);
	await tokensDrawn(agent, ...made);
	made.forEach((actor, index) => tokenOf(actor).setTarget(true, { releaseOthers: index === 0 }));
	if (!all) tokenOf(made[0]).setTarget(true, { releaseOthers: true });
	let combatant = null;
	if (combat) {
		const tokens = [agent, ...made].map(tokenOf);
		const fightOn = await fight(tokens, tokens.map((_, index) => 30 - index));
		await fightOn.startCombat();
		combatant = fightOn.combatants.find((entry) => entry.actorId === agent.id);
	}
	return { agent, foes: made.map((actor) => tokenOf(actor).actor), combatant };
}

/** Attack the target with a weapon, answering the dialog with these values, at a set natural. */
async function attack(agent, weapon, values, natural = 15) {
	const count = game.messages.size;
	fillNext(values);
	await withDice(everyDie(natural), () => rollAttack(agent, { weapon: weapon.id }));
	return newMessage(count, isAttack, "the attack card");
}

/** A feat of the test's own, carrying these rules. */
const ownFeat = (actor, name, rules) => actor.createEmbeddedDocuments("Item", [{ name, type: "feat", system: { rules, waived: true, tree: "basicCombat" } }]);

describe("m67-weapons-in-hand", () => {
	it("Knife Basics: a stowed knife attacks without being drawn, and counts as armed (p181)", async () => {
		const agent = await agentWithGear(["Knife, survival (dagger)"]);
		const knife = agent.items.find((item) => item.name === "Knife, survival (dagger)");
		await knife.update({ "system.ready": "stowed" });
		expect(armedOf(agent).some((entry) => entry.id === knife.id), "not ready without the feat").toBe(false);
		await giveFeats(agent, "Knife Basics");
		await waitFor(() => armedOf(agent).some((entry) => entry.id === knife.id), { message: "the knife counted as readied" });
		await scene(agent);
		await attack(agent, knife, { action: "standardAttack" });
		expect(knife.system.ready, "still where it's carried").toBe("stowed");
	}, SLOW);

	it("Steel Rain: Cover Fire with shuriken, which stay where they're carried (p184)", async () => {
		const agent = await agentWithGear(["Shuriken"]);
		const shuriken = agent.items.find((item) => item.name === "Shuriken");
		await shuriken.update({ "system.ready": "stowed" });
		await giveFeats(agent, "Steel Rain");
		await scene(agent, { gap: 2 });
		const count = game.messages.size;
		fillNext({ action: "coverFire" });
		await withDice(everyDie(1), () => rollAttack(agent, { weapon: shuriken.id }));
		await newMessage(count, (message) => cardState(message)?.save?.consequence?.type === "coverFire", "the Will save");
		expect(shuriken.system.ready).toBe("stowed");
	}, SLOW);

	it("Trick Shot: a Strafe with shuriken uses 1 shot and halves each hit's damage (p185)", async () => {
		const agent = await agentWithGear(["Shuriken"]);
		const shuriken = agent.items.find((item) => item.name === "Shuriken");
		await giveFeats(agent, "Trick Shot");
		await scene(agent, { npcs: 2, all: true });
		const card = await attack(agent, shuriken, { action: "strafe" });
		const state = cardState(card).attack;
		expect([state.action, state.shots, state.targets.length]).toEqual(["strafe", 1, 2]);
		expect(state.damage.formula).toContain("* 0.5");
	}, SLOW);

	it("Autofire Basics: Cover Fire takes a half action once a round (p182)", async () => {
		const agent = await agentWithGear();
		await giveFeats(agent, "Autofire Basics");
		const rifle = agent.items.find((item) => item.name === RIFLE);
		// In hand before the fight, so drawing it costs nothing.
		await rifle.update({ "system.ready": "drawn" });
		const { combatant } = await scene(agent, { gap: 2, combat: true });
		const coverFire = async () => {
			const count = game.messages.size;
			fillNext({ action: "coverFire" });
			await withDice(everyDie(20), () => rollAttack(agent, { weapon: rifle.id }));
			await newMessage(count, (message) => cardState(message)?.save?.consequence?.type === "coverFire", "the Will save");
		};
		await coverFire();
		await waitFor(() => combatant.system.spent === 1, { message: "a half action spent" });
		await coverFire();
		await waitFor(() => combatant.system.spent === 3, { message: "a full action the second time" });
	}, SLOW);

	it("Battle Hardened: a suppressed character takes only −1 (p174)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, "Battle Hardened");
		await addStatus(agent, "suppressed", { rounds: 1 });
		await waitFor(() => agent.statuses.has("suppressed"), { message: "suppressed" });
		for (const roll of ["attack", "skill"]) {
			const { modifiers } = rollRules(agent, roll, rollerContext(agent));
			expect(modifiers.filter((modifier) => modifier.name === "Battle Hardened").map((modifier) => modifier.value), roll).toEqual([3]);
		}
	});

	it("Marksmanship Basics: an Aim braces too, as a free action (p184)", async () => {
		const agent = await agentWithGear();
		await giveFeats(agent, "Marksmanship Basics");
		await waitFor(() => agent.system.featEffects?.aimBraces, { message: "the feat's effect" });
		const { combatant } = await scene(agent, { gap: 3, combat: true });
		answerDialog(() => "yes");
		await aimCombatant(combatant);
		await waitFor(() => agent.statuses.has("braced"), { message: "braced" });
		expect(combatant.system.spent, "the Aim's half action alone").toBe(1);
	}, SLOW);

	it("Gun-Fu: picking up a firearm is free, a knife still a half action (p85)", async () => {
		const agent = await agentWithGear(["Glock 17, 9mm P", "Knife, survival (dagger)"]);
		const [cls] = await giveItems(agent, "classes", "Triggerman");
		if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
		await agent.update({ "system.advancement": [0, 1, 2].map((index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
		const pistol = agent.items.find((item) => item.name === "Glock 17, 9mm P");
		const knife = agent.items.find((item) => item.name === "Knife, survival (dagger)");
		await waitFor(() => agent.system.rules.some((rule) => rule.name === "Gun-Fu" && rule.key === "actionTime"), { message: "Gun-Fu's rule" });
		const dropped = { "system.ready": "dropped", "system.carried": false };
		await agent.updateEmbeddedDocuments("Item", [{ _id: pistol.id, ...dropped }, { _id: knife.id, ...dropped }]);
		const { combatant } = await scene(agent, { combat: true });
		expect(await drawWeapon(agent, pistol)).toBe(true);
		await waitFor(() => pistol.system.ready === "drawn", { message: "the pistol in hand" });
		expect(combatant.system.spent, "free").toBe(0);
		expect(await drawWeapon(agent, knife)).toBe(true);
		await waitFor(() => combatant.system.spent === 1, { message: "a half action for the knife" });
	}, SLOW);

	it("Gun-Fu picks up a firearm someone else dropped within 5 ft., free, and it leaves them (F-224, p85)", async () => {
		const agent = await makeActor("agent", { prototypeToken: { actorLink: true } });
		const [cls] = await giveItems(agent, "classes", "Triggerman");
		if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
		await agent.update({ "system.advancement": [0, 1, 2].map((index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
		const action = await waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule.pickUpNear), { message: "Gun-Fu's pick-up" });
		const { foes, combatant } = await scene(agent, { combat: true });
		const [guard] = foes;
		const [beretta] = await giveItems(guard, "weapons", "Beretta 92, 9mm P");
		await beretta.update({ "system.ready": "dropped", "system.carried": false });
		const { useFeatAction } = await import("../../module/actions/feat-rules.js");
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		const taken = await waitFor(() => agent.items.find((item) => item.name === beretta.name), { message: "the Beretta taken up" });
		expect(taken.system.ready, "readied").toBe("drawn");
		await waitFor(() => !guard.items.get(beretta.id), { message: "gone from the guard" });
		expect(combatant.system.spent, "a free action").toBe(0);
		// Nothing left on the ground: refused.
		expect(await useFeatAction(agent, action.ref)).toBe(false);
	}, SLOW);

	it("Gunnery: a vehicle weapon's full-action attack takes a half action (p53)", async () => {
		const agent = await makeActor("agent", { prototypeToken: { actorLink: true } });
		const wheelman = await fromPackRule("Wheelman", "Drivers Only", "gunnery");
		await ownFeat(agent, "Smoke Gunnery", [wheelman]);
		await scene(agent, { combat: true });
		// As the attack describes its weapon: a vehicle weapon is vehicle-mounted, which Gunnery reads (F-217).
		const cannon = weaponDescriptor({ category: "vehicle", subCategory: "cannon" });
		expect(await actionTimeFor(agent, "standardAttack", "full", { weapon: cannon })).toBe("half");
		expect(await actionTimeFor(agent, "standardAttack", "full", { weapon: weaponDescriptor({ category: "rocketLauncher" }) })).toBe("full");
	});

	it("Whatever's Handy: +1 Defense holding an improvised weapon ready (p67)", async () => {
		const agent = await makeActor("agent");
		const [cls] = await giveItems(agent, "classes", "Brawler");
		// An expert class: its requirements are cleared on the agent's copy, so Level 1's ability works.
		await cls.update({ "system.prerequisites": "" });
		await agent.update({ "system.advancement": [{ class: cls.id, vitality: 0, attribute: "" }] });
		await waitFor(() => agent.system.rules.some((rule) => rule.name === "Whatever's Handy"), { message: "Whatever's Handy" });
		const [club] = await agent.createEmbeddedDocuments("Item", [{
			name: "Improvised: Club, heavy", type: "weapon", system: { category: "blunt", ready: "stowed" }, flags: { [SYSTEM_ID]: { improvised: true } }
		}]);
		const defense = agent.system.defense.total;
		await club.update({ "system.ready": "drawn" });
		await waitFor(() => agent.system.defense.total === defense + 1, { message: "+1 Defense" });
		await club.update({ "system.ready": "stowed" });
		await waitFor(() => agent.system.defense.total === defense, { message: "back without it" });
	});

	it("Academic Contacts: a Networking contact with its theme starts as an associate (p203)", async () => {
		const agent = await makeActor("agent");
		const [feat] = await giveFeats(agent, "Academic Contacts");
		const [contact] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke professor", type: "contact", system: { gainedFrom: "networking" } }]);
		expect(contact.system.grade).toBe("acquaintance");
		const sheet = await itemForm(contact);
		const select = await waitFor(() => sheet.element.querySelector("select[name='system.themeFeat']"), { message: "the theme field" });
		expect([...select.options].map((option) => option.value)).toEqual(["", "Academic Contacts"]);
		await contact.update({ "system.themeFeat": "Academic Contacts" });
		await waitFor(() => contact.system.grade === "associate", { message: "an associate" });
		await sheet.close();
		await feat.delete();
		await waitFor(() => agent.items.get(contact.id).system.grade === "acquaintance", { message: "back to acquaintance without the feat" });
	});

	it("off the map a dropped weapon is picked up from the sheet, with no square to stand in, its shots still shown (F-022)", async () => {
		const agent = await agentWithGear([PISTOL]);
		const pistol = agent.items.find((item) => item.name === PISTOL);
		await pistol.update({ "system.ready": "dropped", "system.carried": false });
		expect(agent.getActiveTokens().length, "no token anywhere").toBe(0);
		const sheet = await renderSheet(agent);
		const card = `[data-item-id="${pistol.id}"]`;
		const shots = find(sheet, `${card} [data-item-field="system.shots"]`);
		expect(shots.value, "the shots field holds the count while it's on the ground").toBe(String(pistol.system.ammoState.loaded));
		const notes = [];
		const original = ui.notifications.info;
		ui.notifications.info = (text, ...rest) => {
			notes.push(String(text));
			return original.call(ui.notifications, text, ...rest);
		};
		try {
			await redraw(sheet, () => find(sheet, `${card} .spycraft-ready--dropped`).click());
			await waitFor(() => pistol.system.ready === "drawn", { message: "picked up from the sheet" });
		} finally {
			ui.notifications.info = original;
		}
		expect(pistol.system.carried, "carried again").toBe(true);
		expect(notes, "no square to check off the map").not.toContain(loc("spycraft.readiness.pickUpHint", { weapon: pistol.name }));
		await sheet.close();
	}, SLOW);
});

/**
 * A class ability's rule from the compendium, its option's tag dropped, to carry on a feat of the test's own.
 * @param {string} className
 * @param {string} ability
 * @param {string} id
 * @returns {Promise<object>}
 */
async function fromPackRule(className, ability, id) {
	const cls = await fromPack("classes", className);
	const rule = { ...cls.system.abilities.find((entry) => entry.name === ability).rules.find((entry) => entry.id === id) };
	delete rule.option;
	return rule;
}
