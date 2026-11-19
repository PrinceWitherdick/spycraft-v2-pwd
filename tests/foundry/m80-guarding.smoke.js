/**
 * M80: guarding others, Defense and cover. Weapon Specialist's proficiencies and Foibles (p51), Fleeting Shadow
 * (p80), the Transporter's cargo, Take the Hit and You Better Think Again (p85), Horde Basics' cover (p176), Armor
 * Mastery's Defense and Coup de Grace (p174) and "Not the Face!" (p206).
 *
 * The classes and feats come from the compendium.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { damageAttribute } from "../../module/actions/attribute-damage.js";
import { addStatus } from "../../module/actions/conditions.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { CARGO_FLAG } from "../../module/actions/guarding.js";
import { combatantOf } from "../../module/actions/initiative.js";
import { rollSave } from "../../module/actions/save.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { abilityKey } from "../../module/rules/classes.js";
import { OWN_PICKS, optionPickKey } from "../../module/rules/feat-rules.js";
import { drAgainstHit } from "../../module/rules/hits.js";
import { WEAPON_CATEGORIES } from "../../module/rules/weapons.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, renderSheet, stage, waitFor } from "./harness.js";
import {
	BUY, PISTOL, SLOW, boughtAttributes, cardElement, clickCard, everyDie, fight, fillNext, flagOf, giveFeats, loc, newMessage, pause, releaseTargets,
	setDc, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
const CLUB = "Club, light";
const linked = { prototypeToken: { actorLink: true } };
const isAttack = (message) => cardState(message)?.attack;

/** An agent with levels in one compendium class, options picked for its abilities. */
async function classAgent({ name, levels, picks = [], data = {} }) {
	const agent = await makeActor("agent", foundry.utils.mergeObject({ ...linked, system: { actionDice: { value: 0 } } }, data));
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability, option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `Career Level ${levels}` });
	return agent;
}

/** An agent with weapons from the packs, drawn, and no action dice to stand off with. */
async function armedAgent(weapons = [PISTOL], data = {}) {
	const agent = await makeActor("agent", foundry.utils.mergeObject({ ...linked, system: { actionDice: { value: 0 } } }, data));
	const items = await giveItems(agent, "weapons", weapons);
	await agent.updateEmbeddedDocuments("Item", items.map((item) => ({ _id: item.id, "system.ready": "drawn" })));
	return { agent, weapons: items.map((item) => agent.items.get(item.id)) };
}

/** A standard NPC, which never stands off (p361). */
const standardNpc = () => makeActor("npc", { system: { category: "standard" } });

/** Place the entries' tokens and wait for them to be drawn. */
async function place(entries) {
	releaseTargets();
	await viewScene(entries);
	await tokensDrawn(...entries.map((entry) => entry.actor));
}

/** Attack, answering the dialog, at a set natural roll; resolves with the attack card. */
async function attack(actor, natural, values = {}, weapon = null) {
	const count = game.messages.size;
	fillNext(values);
	await withDice(everyDie(natural), () => rollAttack(actor, { weapon }));
	return newMessage(count, isAttack, "the attack card");
}

/** The card's extra buttons' actions. */
const extras = (message) => [...(cardElement(message)?.querySelectorAll("[data-card-extra]") ?? [])].map((button) => button.dataset.cardExtra);

describe("m80 guarding others, Defense and cover", () => {
	it("Weapon Specialist's proficiency is picked on the class sheet; Foibles gives +1 Defense and DR 1/— against its weapons (p51)", async () => {
		const specialist = abilityKey("Weapon Specialist");
		const { agent: shooter, weapons: [pistol] } = await armedAgent();
		const handgun = WEAPON_CATEGORIES[pistol.system.category]?.proficiency;
		const soldier = await classAgent({ name: "Soldier", levels: 6, picks: [[specialist, "foibles"]], data: { system: { proficiencies: [handgun, "rifle"] } } });
		const cls = soldier.items.find((item) => item.type === "class");
		const sheet = await renderSheet(cls);
		const select = await waitFor(() => sheet.element.querySelector("select[name^=\"ownPicks.\"]"), { message: "the proficiency pick" });
		expect([...select.options].map((option) => option.value).filter(Boolean).sort()).toEqual([handgun, "rifle"].sort());
		await sheet.close();
		await cls.update({ "system.picks": [{ ability: specialist, option: "foibles" }, { ability: optionPickKey(specialist, OWN_PICKS), option: handgun }] });
		await waitFor(() => soldier.system.featEffects?.weaponDr?.length, { message: "Foibles' DR" });

		await place([{ actor: shooter, x: 5, y: 5, disposition: FRIENDLY }, { actor: soldier, x: 6, y: 5, disposition: HOSTILE }]);
		tokenOf(soldier).setTarget(true, { releaseOthers: true });
		const card = await attack(shooter, 15, { action: "standardAttack" }, pistol.id);
		expect(cardState(card).dc, "the soldier's Defense + 1").toBe(soldier.system.defense.total + 1);

		await setDc(card, 1);
		const count = game.messages.size;
		await withDice(everyDie(18), () => clickCard(card, "[data-check-action=damage]"));
		const damageCard = await newMessage(count, (message) => flagOf(message, "damage"), "the damage card");
		expect(flagOf(damageCard, "damage").proficiency).toBe(handgun);
		const total = flagOf(damageCard, "damage").hits.reduce((sum, hit) => sum + hit.total, 0);
		const before = soldier.system.vitality.value;
		// The soldier's own DR (Fortunes of War's 1/—, p51), and Foibles' 1 beside it.
		const own = drAgainstHit(soldier.system.combat, { against: flagOf(damageCard, "damage").against ?? "ranged" });
		await clickCard(damageCard, "[data-damage-action=apply]");
		// The card records the hit once the damage is dealt (module/chat/damage-card.js applyTo).
		await waitFor(() => flagOf(game.messages.get(damageCard.id), "damage").applied.length === 1, { message: "the damage applied" });
		expect(before - soldier.system.vitality.value, `${total} damage less DR ${own} and Foibles' 1`).toBe(Math.max(0, total - own - 1));
		releaseTargets();
	}, SLOW);

	it("Fleeting Shadow adds the base Reflex save against an attacker flat-footed earlier this round (p80)", async () => {
		const raptor = await classAgent({ name: "Raptor", levels: 10 });
		const { agent: shooter, weapons: [pistol] } = await armedAgent();
		await place([{ actor: shooter, x: 5, y: 5, disposition: FRIENDLY }, { actor: raptor, x: 6, y: 5, disposition: HOSTILE }]);
		const combat = await fight([tokenOf(shooter), tokenOf(raptor)], [20, 10]);
		await combat.startCombat();
		await waitFor(() => combat.combatant?.actorId === shooter.id, { message: "the shooter's turn" });
		// Everyone starts the fight flat-footed, and the shooter's turn ends it for them (module/documents/combat.js).
		await waitFor(() => !shooter.statuses.has("flatFooted") && combatantOf(shooter)?.getFlag(SYSTEM_ID, "flatFootedRound") === combat.round,
			{ message: "the round it ended in kept" });
		tokenOf(raptor).setTarget(true, { releaseOthers: true });
		// Misses, so the Raptor stays flat-footed and their Defense the same for both.
		const shadowed = await attack(shooter, 2, { action: "standardAttack" }, pistol.id);
		await combatantOf(shooter).setFlag(SYSTEM_ID, "flatFootedRound", combat.round - 1);
		const plain = await attack(shooter, 2, { action: "standardAttack" }, pistol.id);
		expect(cardState(shadowed).dc - cardState(plain).dc, "the base Reflex save").toBe(raptor.system.saves.reflex.base);
		expect(raptor.system.saves.reflex.base).toBeGreaterThan(0);
		await combat.delete();
		releaseTargets();
	}, SLOW);

	it("Protect the Package names the cargo, whose Reflex save, Defense and count rise to the Transporter's within 15 ft. (p85)", async () => {
		const transporter = await classAgent({
			name: "Transporter", levels: 9, data: { system: { actionDice: { value: 2 }, attributes: boughtAttributes({ ...BUY, dex: 18 }) } }
		});
		const cargo = await standardNpc();
		const { agent: shooter, weapons: [pistol] } = await armedAgent();
		await place([
			{ actor: transporter, x: 5, y: 5, disposition: FRIENDLY }, { actor: cargo, x: 6, y: 5, disposition: FRIENDLY },
			{ actor: shooter, x: 9, y: 5, disposition: HOSTILE }
		]);
		const carried = tokenOf(cargo).actor;
		const rule = await waitFor(() => transporter.system.rules?.find((entry) => entry.kind === "action" && entry.key === "protectThePackage"), { message: "the action" });
		fillNext({ choice: tokenOf(cargo).document.uuid });
		await useFeatAction(transporter, rule.ref);
		await waitFor(() => transporter.getFlag(SYSTEM_ID, CARGO_FLAG)?.uuid === carried.uuid, { message: "the cargo named" });

		const theirs = carried.system.saves.reflex.total;
		const guard = transporter.system.saves.reflex.total;
		expect(guard, "the Transporter's Reflex is the better").toBeGreaterThan(theirs);
		const save = await withDice(everyDie(10), () => rollSave(carried, "reflex", { dc: 10 }));
		expect(cardState(save).bonus, `the cargo's Reflex ${theirs} raised to ${guard}`).toBe(guard);

		expect(transporter.system.defense.total, "the Transporter's Defense is the better").toBeGreaterThan(carried.system.defense.total);
		tokenOf(cargo).setTarget(true, { releaseOthers: true });
		// You Better Think Again asks first, from Level 7; this time the Transporter lets the attack go on.
		const count = game.messages.size;
		fillNext({ action: "standardAttack" });
		answerDialog(() => "no");
		await withDice(everyDie(15), () => rollAttack(shooter, { weapon: pistol.id }));
		const card = await newMessage(count, isAttack, "the attack card");
		// Less the cover the attack meets: the Transporter stands beside the cargo.
		const cover = cardState(card).attack.target.cover ?? 0;
		expect(cardState(card).dc - cover, `the cargo's Defense ${carried.system.defense.total} raised to the Transporter's (cover ${cover})`)
			.toBe(transporter.system.defense.total);

		const combat = await fight([tokenOf(transporter), tokenOf(cargo), tokenOf(shooter)], [18, 6, 10]);
		const counted = () => combat.combatants.find((entry) => entry.tokenId === tokenOf(cargo).id);
		await waitFor(() => counted()?.initiative === 18, { message: "the cargo's count raised" });
		stage("the count rises again as the cargo comes back within 15 ft.");
		const home = tokenOf(cargo).document.x;
		await tokenOf(cargo).document.update({ x: 12 * canvas.grid.size });
		await waitFor(() => tokenOf(cargo)?.document.x === 12 * canvas.grid.size, { message: "the cargo moved off" });
		await counted().update({ initiative: 4 });
		await pause(300);
		expect(counted().initiative, "out of reach, the count stays").toBe(4);
		await tokenOf(cargo).document.update({ x: home });
		await waitFor(() => counted()?.initiative === 18, { message: "the count raised as the cargo comes back" });
		await combat.delete();

		stage("out of reach");
		await tokenOf(cargo).document.update({ x: 12 * canvas.grid.size });
		await waitFor(() => tokenOf(cargo)?.document.x === 12 * canvas.grid.size, { message: "the cargo moved off" });
		const far = await withDice(everyDie(10), () => rollSave(carried, "reflex", { dc: 10 }));
		expect(cardState(far).bonus < guard, `out of reach: ${cardState(far).bonus} stays the cargo's own`).toBe(true);
		releaseTargets();
	}, SLOW);

	it("Take the Hit swaps places with an adjacent character a melee hit lands on, and takes it (p85)", async () => {
		const transporter = await classAgent({ name: "Transporter", levels: 7 });
		const ally = await standardNpc();
		const { agent: shooter, weapons: [club, pistol] } = await armedAgent([CLUB, PISTOL]);
		await place([
			{ actor: transporter, x: 5, y: 5, disposition: FRIENDLY }, { actor: ally, x: 6, y: 5, disposition: FRIENDLY },
			{ actor: shooter, x: 7, y: 5, disposition: HOSTILE }
		]);
		const where = { transporter: { ...tokenOf(transporter).document.toObject() }, ally: { ...tokenOf(ally).document.toObject() } };
		tokenOf(ally).setTarget(true, { releaseOthers: true });
		const card = await attack(shooter, 15, { action: "standardAttack" }, club.id);
		await setDc(card, 1);
		await waitFor(() => extras(card).some((action) => action.startsWith("takeHit")), { message: "the Take the Hit button" });
		const result = cardOutcome(cardState(game.messages.get(card.id))).result;
		const count = game.messages.size;
		// The dice stay fixed until the save is rolled: the try is marked on the card first.
		const saveCard = await withDice(everyDie(20), async () => {
			await clickCard(card, "[data-card-extra^=takeHit]");
			return newMessage(count, (message) => cardState(message)?.save?.key === "reflex", "the Reflex save");
		});
		expect(cardState(saveCard).dc, "half the attack result, rounded up").toBe(Math.ceil(result / 2));
		await waitFor(() => cardState(game.messages.get(card.id)).attack.target.uuid === transporter.uuid, { message: "the hit moved to the Transporter" });
		expect(cardState(game.messages.get(card.id)).attack.tookHit.uuid).toBe(tokenOf(ally).actor.uuid);
		await waitFor(() => tokenOf(transporter).document.x === where.ally.x && tokenOf(ally).document.x === where.transporter.x, { message: "the two swapped" });
		expect(extras(card).some((action) => action.startsWith("takeHit")), "once a card").toBe(false);

		stage("a ranged hit at the second stage");
		const shot = await attack(shooter, 19, { action: "standardAttack" }, pistol.id);
		await setDc(shot, 1);
		await waitFor(() => extras(shot).some((action) => action.startsWith("takeHit")), { message: "Take the Hit II against a ranged hit" });

		stage("a failed save is the one try");
		// DC the whole result against a ranged hit: a natural 1 falls short, and with no action dice there's no boost.
		const saves = game.messages.size;
		const missed = await withDice(everyDie(1), async () => {
			await clickCard(shot, "[data-card-extra^=takeHit]");
			return newMessage(saves, (message) => cardState(message)?.save?.key === "reflex", "the second Reflex save");
		});
		expect(cardOutcome(cardState(missed)).success, "the save fails").toBe(false);
		await waitFor(() => !extras(game.messages.get(shot.id)).some((action) => action.startsWith("takeHit")), { message: "no second try" });
		expect(cardState(game.messages.get(shot.id)).attack.target.uuid, "the hit stays where it was").toBe(cardState(shot).attack.target.uuid);
		releaseTargets();
	}, SLOW);

	it("You Better Think Again cancels an attack on the cargo with a Stand Off and no action die (p85)", async () => {
		const transporter = await classAgent({ name: "Transporter", levels: 7, data: { system: { actionDice: { value: 2 } } } });
		const cargo = await standardNpc();
		const { agent: shooter, weapons: [pistol] } = await armedAgent();
		await place([
			{ actor: transporter, x: 5, y: 5, disposition: FRIENDLY }, { actor: cargo, x: 7, y: 5, disposition: FRIENDLY },
			{ actor: shooter, x: 9, y: 5, disposition: HOSTILE }
		]);
		await transporter.setFlag(SYSTEM_ID, CARGO_FLAG, { uuid: tokenOf(cargo).actor.uuid, name: tokenOf(cargo).name });
		const dice = transporter.system.actionDice.value;
		tokenOf(cargo).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		fillNext({ action: "standardAttack" });
		answerDialog(() => "yes");
		await withDice(everyDie(15), () => rollAttack(shooter, { weapon: pistol.id }));
		const line = loc("spycraft.guarding.thinkAgainStarted", { name: tokenOf(transporter).name, attacker: tokenOf(shooter).name, cargo: tokenOf(cargo).name });
		// The attack gives way to the Stand Off inside rollAttack, before any card or die (module/actions/attack/roll.js).
		await newMessage(count, (message) => message.content.includes(line), "the stand off");
		expect(game.messages.contents.slice(count).some(isAttack), "the attack is cancelled").toBe(false);
		expect(transporter.system.actionDice.value, "no action die spent").toBe(dice);
		releaseTargets();
	}, SLOW);

	it("Horde Basics' cover ignores an attack that hits it (p176)", async () => {
		const horde = await makeActor("agent", { ...linked, system: { actionDice: { value: 0 } } });
		await giveFeats(horde, ["Horde Basics"]);
		const friend = await makeActor("agent", linked);
		const { agent: shooter, weapons: [pistol] } = await armedAgent();
		await place([
			{ actor: shooter, x: 5, y: 5, disposition: HOSTILE }, { actor: horde, x: 8, y: 5, disposition: FRIENDLY },
			{ actor: friend, x: 8, y: 6, disposition: FRIENDLY }
		]);
		tokenOf(horde).setTarget(true, { releaseOthers: true });
		const card = await attack(shooter, 10, { action: "standardAttack" }, pistol.id);
		expect(cardState(card).attack.target.coverIgnored, "the side's 2-to-1 cover is Horde Basics'").toBe(true);
		const result = cardOutcome(cardState(card)).result;
		// Just short of Defense with the cover: the attack hits the cover.
		await setDc(card, result + 1);
		const text = loc("spycraft.guarding.coverIgnored", { name: tokenOf(horde).name });
		await waitFor(() => cardElement(card)?.textContent.includes(text), { message: "the ignored hit" });
		expect(cardElement(card).querySelector("[data-check-action=damage]"), "no damage to roll").toBe(null);
		releaseTargets();
	}, SLOW);

	it("Armor Mastery: +1 Defense and no Curb Stomp Coup de Grace only in the chosen armor types (p174, p187)", async () => {
		const wearer = await makeActor("agent", { ...linked, system: { actionDice: { value: 0 } } });
		const [basics, mastery] = await giveFeats(wearer, ["Armor Basics", "Armor Mastery"]);
		await basics.update({ "system.choice": "partial" });
		await mastery.update({ "system.choice": "moderate" });
		const [jacket] = await giveItems(wearer, "armor", "Flak jacket");
		await wearer.items.get(jacket.id).update({ "system.worn": true });
		await waitFor(() => wearer.system.featEffects?.coupNeedsHelpless, { message: "the moderate armor guarding" });
		const brute = await makeActor("agent", linked);
		await giveFeats(brute, ["Dirty Fighting Supremacy"]);
		await waitFor(() => brute.system.rules.some((rule) => rule.key === "curbStomp"), { message: "Curb Stomp" });
		await place([{ actor: brute, x: 5, y: 5, disposition: FRIENDLY }, { actor: wearer, x: 6, y: 5, disposition: HOSTILE }]);
		tokenOf(wearer).setTarget(true, { releaseOthers: true });
		await addStatus(wearer, "sprawled");
		await waitFor(() => wearer.statuses.has("sprawled"), { message: "sprawled" });
		const guarded = wearer.system.defense.total;
		const barred = await attack(brute, 15, { action: "coupDeGrace", trick: "curbStomp" });
		expect(cardState(barred).attack.action, "no Coup de Grace on a sprawled wearer").not.toBe("coupDeGrace");

		stage("a type not chosen");
		await mastery.update({ "system.choice": "full" });
		await waitFor(() => !wearer.system.featEffects?.coupNeedsHelpless, { message: "no guard in moderate armor" });
		expect(guarded - wearer.system.defense.total, "Armor Mastery's +1 Defense goes").toBe(1);
		const stomp = await attack(brute, 15, { action: "coupDeGrace", trick: "curbStomp" });
		expect(cardState(stomp).attack.action).toBe("coupDeGrace");
		releaseTargets();
	}, SLOW);

	it("\"Not the Face!\" resists Charisma damage by the Cha modifier under Total Defense (p206)", async () => {
		const face = await makeActor("agent", { ...linked, system: { attributes: boughtAttributes({ ...BUY, cha: 14 }) } });
		await giveFeats(face, ["Charmer", "Not the Face!"]);
		await addStatus(face, "totalDefense");
		await waitFor(() => face.system.featEffects?.chaDamageDr === 2, { message: "the DR" });
		await damageAttribute(face, { attribute: "cha", amount: 3 });
		expect(face.system.attributeDamage.cha.temporary, "3 less the +2").toBe(1);
		await face.toggleStatusEffect("totalDefense", { active: false });
		await waitFor(() => !face.system.featEffects?.chaDamageDr, { message: "the DR gone" });
		await damageAttribute(face, { attribute: "cha", amount: 3 });
		expect(face.system.attributeDamage.cha.temporary).toBe(4);
	});
});
