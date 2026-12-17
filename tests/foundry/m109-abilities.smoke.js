/**
 * M109: combat and social class abilities. Dead to Rights' wound damage and Spirit Basics' absorb from the damage card
 * (p74, p189); Battle Cry's Will save turning an attack to subdual (p74); First Strike's raised count and lost next
 * round (p72); Diplomatic Solution talking a fight down (p79); Cool Customer's mellow, standard scene (p70); Bald-Faced
 * Lie's save request and 1,000 Faces' persona until the mission ends (p36–37); Final Deduction's rounds and Global
 * Search's hours (p48); "Abort!" taking an error back (p50); and Venomous Dialogue after a won Taunt (p207).
 *
 * The abilities and feats come from the compendium.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { coolCustomerScene } from "../../module/actions/cool-customer.js";
import { applyDamage } from "../../module/actions/damage.js";
import { dramaticScene } from "../../module/actions/dramatic.js";
import { useFeatAction, usesLeftFor } from "../../module/actions/feat-rules.js";
import { endMission } from "../../module/actions/gear.js";
import { startManeuver } from "../../module/actions/maneuvers.js";
import { attackBarOn } from "../../module/actions/attack-bars.js";
import { cardState } from "../../module/chat/check-card.js";
import { postDamageCard } from "../../module/chat/damage-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SETTINGS } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, messagesSince, waitFor } from "./harness.js";
import {
	clickCard, everyDie, fight, fillNext, giveFeats, linked, newMessage, releaseTargets, setSetting, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/**
 * An agent with levels in one compendium class.
 * @param {string} name
 * @param {number} levels
 * @param {object} [data]
 * @returns {Promise<Actor>}
 */
async function classAgent(name, levels, data = {}) {
	const agent = await makeActor("agent", { ...linked, ...data });
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

/** The actor's rule with this id or key, once their rules hold it. */
const ruleOf = (actor, id) => waitFor(() => actor.system.rules?.find((rule) => rule.id === id || rule.key === id), { timeout: 20_000, message: `the ${id} rule` });

/** A message as it is now. */
const now = (message) => game.messages.get(message.id);
const damageOf = (message) => now(message)?.flags?.[SYSTEM_ID]?.damage ?? null;
const contestOf = (message) => message?.flags?.[SYSTEM_ID]?.contest ?? null;

/** The actor and another, side by side on a fresh scene, the other targeted. */
async function face(actor, other, { otherDisposition = HOSTILE } = {}) {
	releaseTargets();
	await viewScene([{ actor, x: 5, y: 5, disposition: FRIENDLY }, { actor: other, x: 6, y: 5, disposition: otherDisposition }]);
	await tokensDrawn(actor, other);
	tokenOf(other).setTarget(true, { releaseOthers: true });
}

describe("m109 class abilities", () => {
	it("Dead to Rights deals the stage in d4 straight to a target's wounds from a tactical weapon's card (p74)", async () => {
		const grunt = await classAgent("Grunt", 2);
		const rule = await ruleOf(grunt, "deadToRights");
		expect(rule.value).toBe("1d4");
		const left = usesLeftFor(grunt)(rule);
		expect(left).toBeGreaterThan(0);
		const target = await makeActor("agent", linked);
		await target.update({ "system.wounds.value": target.system.wounds.max });
		const before = target.system.wounds.value;
		const card = await postDamageCard(grunt, {
			attacker: grunt.uuid, attackerName: grunt.name, target: target.uuid, targetName: target.name, weapon: "Smoke machine gun",
			category: "gpmg", formula: "2d8", hits: [{ total: 1, boosted: false }], types: ["lethal"]
		});
		await withDice([[3, 4]], async () => {
			await clickCard(card, "[data-damage-extra=deadToRights]");
			await waitFor(() => damageOf(card)?.deadToRights, { message: "the card records it" });
		});
		expect(damageOf(card).deadToRights.amount).toBe(3);
		await waitFor(() => target.system.wounds.value === before - 3, { message: "3 off the wounds" });
		expect(usesLeftFor(grunt)(rule)).toBe(left - 1);
		// Not a tactical weapon: no button.
		const rifle = await postDamageCard(grunt, {
			attacker: grunt.uuid, target: target.uuid, targetName: target.name, category: "rifle", formula: "2d8", hits: [{ total: 1, boosted: false }], types: ["lethal"]
		});
		await waitFor(() => document.querySelector(`#chat [data-message-id="${rifle.id}"]`), { message: "the rifle card" });
		expect(document.querySelector(`#chat [data-message-id="${rifle.id}"] [data-damage-extra=deadToRights]`)).toBe(null);
	});

	it("Spirit Basics takes the base attack bonus off a lethal hit from its card, once a combat (p189)", async () => {
		const brawler = await classAgent("Soldier", 3);
		await giveFeats(brawler, ["Spirit Basics"]);
		const rule = await ruleOf(brawler, "absorbLethal");
		const bab = brawler.system.combat?.baseAttack ?? 0;
		expect(rule.value).toBe(bab);
		const card = await postDamageCard(null, { target: brawler.uuid, targetName: brawler.name, formula: "10", hits: [{ total: 10, boosted: true }], types: ["lethal"] });
		await clickCard(card, "[data-damage-extra=absorbLethal]");
		await waitFor(() => damageOf(card)?.absorbed, { message: "the damage shrugged off" });
		expect(damageOf(card).hits[0].total).toBe(10 - Math.max(1, bab));
		expect(usesLeftFor(brawler)(rule)).toBe(0);
		const again = await postDamageCard(null, { target: brawler.uuid, targetName: brawler.name, formula: "10", hits: [{ total: 10, boosted: true }], types: ["lethal"] });
		await waitFor(() => document.querySelector(`#chat [data-message-id="${again.id}"]`), { message: "the second card" });
		expect(document.querySelector(`#chat [data-message-id="${again.id}"] [data-damage-extra=absorbLethal]`)).toBe(null);
	});

	it("Battle Cry makes an attacker save against the weapon's maximum, or deal subdual (p74)", async () => {
		const grunt = await classAgent("Grunt", 10);
		const cry = await ruleOf(grunt, "battleCry");
		const npc = await makeActor("npc", { system: { category: "special" } });
		await face(npc, grunt);
		expect(await useFeatAction(grunt, cry.ref)).toBe(true);
		const mark = await waitFor(() => grunt.system.marks.find((entry) => entry.key === "battleCry" && entry.value > 0), { message: "the cry's DC" });
		// Unarmed: the fist's 1d4, or 1d3 untrained.
		expect([3, 4]).toContain(mark.value);
		const count = game.messages.size;
		await withDice(everyDie(1), () => rollAttack(tokenOf(npc).actor, { weapon: null }));
		const attack = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(messagesSince(count).some((message) => cardState(message)?.save), "the Will save").toBe(true);
		expect(cardState(attack).attack.damage.types).toContain("subdual");
		expect(cardState(attack).attack.damage.types).not.toContain("lethal");
	});

	it("First Strike puts the Counter-Terrorist first, rolling twice, and spends their next round (p72)", async () => {
		const ct = await classAgent("Counter-Terrorist", 10);
		const rule = await ruleOf(ct, "firstStrike");
		const npc = await makeActor("npc", { system: { category: "special" } });
		await face(ct, npc);
		const combat = await fight([tokenOf(ct), tokenOf(npc)], [8, 20]);
		await combat.startCombat();
		const mine = combat.combatants.find((entry) => entry.actorId === ct.id);
		expect(await useFeatAction(ct, rule.ref)).toBe(true);
		await waitFor(() => combat.combatant?.id === mine.id, { message: "the Counter-Terrorist's turn" });
		expect(mine.initiative).toBe(21);
		await waitFor(() => ct.system.featEffects !== undefined && ct.system.marks.some((entry) => entry.key === "firstStrike"), { message: "the mark" });
		expect(await useFeatAction(ct, rule.ref), "once a round").toBe(false);
		await combat.nextRound();
		await waitFor(() => combat.round === 2 && mine.system.spent > 0, { message: "next round spent" });
		expect(mine.system.roundRise).toBe(0);
		await combat.delete();
	});

	it("Diplomatic Solution talks down standard NPCs and offers to end the fight (p79)", async () => {
		const politico = await classAgent("Politico", 8, { system: { attributes: { cha: { base: 14 } } } });
		const rule = await ruleOf(politico, "diplomaticSolution");
		expect(rule.value).toBe(8);
		const thug = await makeActor("npc", { ...linked, system: { category: "standard" } });
		await face(politico, thug);
		const combat = await fight([tokenOf(politico), tokenOf(thug)], [10, 12]);
		await combat.startCombat();
		const count = game.messages.size;
		await withDice(everyDie(20), () => useFeatAction(politico, rule.ref));
		const check = await newMessage(count, (message) => cardState(message)?.diplomacy, "the Impress check");
		expect(cardOutcome(cardState(check)).success).toBe(true);
		await waitFor(() => thug.getFlag(SYSTEM_ID, "placated")?.until > game.time.worldTime, { message: "the thug talked down" });
		expect(attackBarOn(thug, politico)?.warning).toBe("spycraft.classOptions.diplomacy.barred");
		const end = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.diplomacyEnd, "the end-the-fight note");
		await clickCard(end, "[data-diplomacy-end=end]");
		await waitFor(() => !game.combats.has(combat.id), { message: "the combat ended" });
		expect(await useFeatAction(politico, rule.ref), "once a scene").toBe(false);
	});

	it("Cool Customer halves the scene's stress, and from Level 8 keeps it standard (p70)", async () => {
		const conArtist = await classAgent("Con Artist", 8);
		const rule = await ruleOf(conArtist, "coolCustomer");
		// Taken as the scene begins, which it asks (F-295).
		answerDialog(() => "yes");
		expect(await useFeatAction(conArtist, rule.ref)).toBe(true);
		await waitFor(() => coolCustomerScene().mellow && coolCustomerScene().standard, { message: "a mellow, standard scene" });
		await setSetting(SETTINGS.dramaticScene, true);
		expect(dramaticScene()).toBe(false);
		await setSetting(SETTINGS.dramaticScene, false);
		const victim = await makeActor("agent", linked);
		await applyDamage(victim, { amounts: [8], types: ["stress"], reason: "smoke" });
		await waitFor(() => victim.system.stress === 4, { message: "half the stress" });
	});

	it("Bald-Faced Lie asks a special NPC of equal level for a Will save; 1,000 Faces adds a persona to the mission's end (p36–37)", async () => {
		const faceman = await classAgent("Faceman", 10);
		const lie = await ruleOf(faceman, "baldFacedLie");
		const boss = await makeActor("npc", {
			...linked,
			system: { category: "special", threatLevel: 12, interests: ["Opera", "Chess"], skilled: [{ skill: "profession", grade: 2, focus: "Banker" }] }
		});
		await face(faceman, boss);
		const count = game.messages.size;
		expect(await useFeatAction(faceman, lie.ref)).toBe(true);
		const request = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.rollRequest, "the save request");
		const asked = request.flags[SYSTEM_ID].rollRequest;
		expect([asked.kind, asked.save, asked.dc]).toEqual(["save", "will", 20]);
		const faces = await waitFor(() => faceman.system.rules?.find((entry) => entry.newPersona?.from === "target"), { message: "the 1,000 Faces rule" });
		// Only from a special character he's disguised himself as (F-265): none yet, then one mimicking the boss.
		expect(await useFeatAction(faceman, faces.ref), "no disguise").toBe(false);
		await faceman.setFlag(SYSTEM_ID, "disguise", { id: "smokeDisguise", kind: "disguise", as: { uuid: boss.uuid, name: boss.name }, result: 25, bonus: 10, picks: [], tier: "success", watches: {} });
		expect(await useFeatAction(faceman, faces.ref)).toBe(true);
		const persona = await waitFor(() => faceman.items.find((item) => item.flags?.[SYSTEM_ID]?.persona?.from === boss.uuid), { message: "the persona" });
		expect(persona.flags[SYSTEM_ID].persona.focus).toBe("Banker");
		expect(persona.flags[SYSTEM_ID].persona.interests).toEqual(["Opera", "Chess"]);
		expect(persona.flags[SYSTEM_ID].persona.untilMission).toBeTruthy();
		answerDialog(() => "yes");
		await endMission();
		await waitFor(() => !faceman.items.has(persona.id), { message: "the persona gone at the mission's end" });
	});

	it("F-266: Bald-Faced Lie's note says the lie is seen through once the Will save is made (p37)", async () => {
		const faceman = await classAgent("Faceman", 10);
		const lie = await ruleOf(faceman, "baldFacedLie");
		const boss = await makeActor("npc", { ...linked, name: "Smoke Spy", system: { category: "special", threatLevel: 12 } });
		await face(faceman, boss);
		const count = game.messages.size;
		expect(await useFeatAction(faceman, lie.ref)).toBe(true);
		const request = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.rollRequest, "the save request");
		const noteId = request.flags[SYSTEM_ID].rollRequest.outcomeNote?.message;
		expect(noteId, "the lie's note to rewrite").toBeTruthy();
		const { rollRequested } = await import("../../module/chat/request-card.js");
		fillNext({});
		const save = await withDice([[20, 20]], () => rollRequested(request, boss.uuid));
		expect(cardOutcome(cardState(save)).success).toBe(true);
		const said = game.i18n.format("spycraft.classAbilities.lie.toldSaved", {
			name: faceman.name, target: tokenOf(boss).name, result: cardOutcome(cardState(save)).result, dc: 20
		});
		await waitFor(() => game.messages.get(noteId)?.content.includes(said), { message: "the note rewritten as seen through" });
	});

	it("with nothing targeted, Bald-Faced Lie and 1,000 Faces name the character and leave the GC the checks (p36–37)", async () => {
		const faceman = await classAgent("Faceman", 10);
		const lie = await ruleOf(faceman, "baldFacedLie");
		releaseTargets();
		const count = game.messages.size;
		fillNext({ whom: "the bartender" });
		expect(await useFeatAction(faceman, lie.ref)).toBe(true);
		const told = await newMessage(count, (message) => message.content.includes("the bartender"), "the lie's note");
		expect(told.content).toContain(game.i18n.format("spycraft.classAbilities.lie.untargetedSave", { level: 10, dc: 20 }));
		expect(messagesSince(count).some((message) => message.flags?.[SYSTEM_ID]?.rollRequest)).toBe(false);
		const faces = await waitFor(() => faceman.system.rules?.find((entry) => entry.newPersona?.from === "target"), { message: "the 1,000 Faces rule" });
		const before = game.messages.size;
		await faceman.setFlag(SYSTEM_ID, "disguise", { id: "smokeDisguise", kind: "disguise", result: 25, bonus: 10, picks: [], tier: "success", watches: {} });
		fillNext({ name: "Count Smoke", focus: "Banker", interest0: "Opera", interest1: "Chess" });
		expect(await useFeatAction(faceman, faces.ref)).toBe(true);
		const persona = await waitFor(() => faceman.items.find((item) => item.flags?.[SYSTEM_ID]?.persona?.untilMission && item.name.includes("Count Smoke")),
			{ message: "the persona" });
		expect(persona.flags[SYSTEM_ID].persona.from).toBe(null);
		expect(persona.flags[SYSTEM_ID].persona.interests).toEqual(["Opera", "Chess"]);
		await newMessage(before, (message) => message.content.includes(game.i18n.format("spycraft.classAbilities.thousandFaces.untargetedGc", { name: "Count Smoke" })),
			"the GC's line");
	});

	it("Final Deduction tells a round at a time, and Global Search gives the hours (p48)", async () => {
		const sleuth = await classAgent("Sleuth", 14);
		const subject = await classAgent("Soldier", 5);
		await face(sleuth, subject, { otherDisposition: FRIENDLY });
		const deduction = await ruleOf(sleuth, "finalDeduction");
		const count = game.messages.size;
		expect(await useFeatAction(sleuth, deduction.ref)).toBe(true);
		const first = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.deductionCard, "the first round");
		expect(first.content).toContain(game.i18n.localize("spycraft.attributesAbbr.str"));
		await clickCard(first, "[data-deduction=next]");
		await waitFor(() => sleuth.getFlag(SYSTEM_ID, "deduction")?.round === 2, { message: "the second round" });
		const search = await ruleOf(sleuth, "globalSearch");
		const before = game.messages.size;
		const clock = game.time.worldTime;
		expect(await useFeatAction(sleuth, search.ref)).toBe(true);
		await newMessage(before, (message) => message.content.includes("40"), "5 × 8 hours");
		// The hours pass on the game clock (F-156).
		await waitFor(() => game.time.worldTime === clock + 40 * 3600, { message: "the clock 40 hours on" });
	});

	it("\"Abort!\" takes back an error before it's activated (p50)", async () => {
		const snoop = await classAgent("Snoop", 9);
		const rule = await ruleOf(snoop, "abortError");
		const card = await withDice([[1, 20]], () => rollSkillCheck(snoop, "notice", { check: "", dc: 15 }));
		expect(cardOutcome(cardState(card)).error).toBe(true);
		answerDialog(() => "yes");
		await clickCard(card, "[data-card-extra=abort]");
		await waitFor(() => cardState(now(card))?.aborted, { message: "the card taken back" });
		expect(cardOutcome(cardState(now(card))).canActivateError).toBe(false);
		expect(usesLeftFor(snoop)(rule)).toBe(0);
	});

	it("Venomous Dialogue crushes a won Taunt's target until someone attacks them (p207)", async () => {
		const agent = await makeActor("agent", linked);
		await giveFeats(agent, ["Venomous Dialogue"]);
		await ruleOf(agent, "tauntCrush");
		const npc = await makeActor("npc", { ...linked, system: { category: "special" } });
		await face(agent, npc);
		const combat = await fight([tokenOf(agent), tokenOf(npc)], [20, 10]);
		await combat.startCombat();
		const count = game.messages.size;
		await startManeuver(agent, "taunt");
		const contest = await newMessage(count, (message) => contestOf(message)?.kind === "maneuver", "the Taunt card");
		const sideCards = () => messagesSince(count).filter((message) => cardState(message)?.contest?.message === contest.id).length;
		await withDice(everyDie(18), async () => {
			await clickCard(contest, "[data-contest-action=roll][data-side=a]");
			await waitFor(() => sideCards() === 1, { message: "the taunter's check" });
		});
		await withDice(everyDie(2), async () => {
			await clickCard(contest, "[data-contest-action=roll][data-side=b]");
			await waitFor(() => sideCards() === 2, { message: "the target's check" });
		});
		await clickCard(now(contest), "[data-contest-action=resolve]");
		await waitFor(() => contestOf(now(contest))?.over, { message: "the Taunt over" });
		expect(npc.statuses.has("taunted"), "taunted by the won Taunt").toBe(true);
		await clickCard(now(contest), "[data-contest-action=venomous]");
		await waitFor(() => npc.getFlag(SYSTEM_ID, "crushed"), { message: "the target crushed" });
		// In place of the Taunt's result: the taunted status goes, and the card no longer says they must attack (F-094).
		await waitFor(() => !npc.statuses.has("taunted"), { message: "the Taunt's status gone" });
		await waitFor(() => (contestOf(now(contest))?.lines ?? []).some((line) => line.includes("Venomous Dialogue")), { message: "the card's line replaced" });
		expect(contestOf(now(contest)).lines.some((line) => line.includes("must attack")), "no must-attack line").toBe(false);
		expect(attackBarOn(npc, agent)?.warning).toBe("spycraft.classAbilities.venomous.barred");
		const before = game.messages.size;
		await withDice(everyDie(10), () => rollAttack(agent, { weapon: null }));
		await newMessage(before, (message) => cardState(message)?.attack, "the attack on them");
		await waitFor(() => !npc.getFlag(SYSTEM_ID, "crushed"), { message: "attacked, they may attack again" });
		await combat.delete();
	});
});

