/**
 * M74: final attacks and special strikes. The count-start final attacks and their −2 for 1 full round (p178–190),
 * Contempt's once a round (p176), Surge of Speed with Tempo (p83, p177), Hurricane Kick's split (p188), Vitalize, Black
 * Palm and Shatter Weapon (p189–190), and Dueling Basics' reach (p180).
 */
import { rollAttack } from "../../module/actions/attack.js";
import { addStatus } from "../../module/actions/conditions.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { contagionName, hazardsOf } from "../../module/actions/hazards.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { dialogLog, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import {
	PISTOL, SLOW, clickCard, everyDie, fight, fillNext, giveFeats, loc, newMessage, releaseTargets, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
const CLUB = "Club, light";

const isAttack = (message) => cardState(message)?.attack;
const linked = { prototypeToken: { actorLink: true } };

/** The agent's action rule with this key, once their rules hold it. */
const actionKeyed = (agent, key) => waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule.key === key), { message: `the ${key} action` });

/** An agent with feats and weapons from the packs, the weapons drawn. */
async function armedAgent({ feats = [], weapons = [], data = {} } = {}) {
	const agent = await makeActor("agent", foundry.utils.mergeObject({ ...linked, system: { actionDice: { value: 4 } } }, data));
	if (feats.length) await giveFeats(agent, feats);
	const items = weapons.length ? await giveItems(agent, "weapons", weapons) : [];
	if (items.length) await agent.updateEmbeddedDocuments("Item", items.map((item) => ({ _id: item.id, "system.ready": "drawn" })));
	return { agent, weapons: items.map((item) => agent.items.get(item.id)) };
}

/**
 * The agent at 5,5 and the others where asked (hostile unless told), the first other targeted; in a started combat at
 * descending counts, the agent first, if asked.
 */
async function face(agent, others, { combat = false } = {}) {
	releaseTargets();
	await viewScene([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, ...others.map((entry) => ({ disposition: HOSTILE, ...entry }))]);
	await tokensDrawn(agent, ...others.map((entry) => entry.actor));
	if (others.length) tokenOf(others[0].actor).setTarget(true, { releaseOthers: true });
	if (!combat) return null;
	const tokens = [agent, ...others.map((entry) => entry.actor)].map(tokenOf);
	const fightOn = await fight(tokens, tokens.map((_token, index) => 20 - index * 5));
	await fightOn.startCombat();
	await waitFor(() => fightOn.combatant?.actorId === agent.id, { message: "the agent's turn" });
	return fightOn;
}

/** An NPC of a category. */
const npcOf = (category = "special") => makeActor("npc", { system: { category } });

/** Attack, answering the dialog, at a set natural roll; resolves with the attack card. */
async function attack(actor, natural, values = {}, weapon = null) {
	const count = game.messages.size;
	fillNext(values);
	await withDice(everyDie(natural), () => rollAttack(actor, { weapon }));
	return newMessage(count, isAttack, "the attack card");
}

/** Take an action that opens a final attack, answering the dialog at a set natural roll; resolves with the action's result. */
async function finalFrom(agent, ref, natural = 15, answers = []) {
	for (const answer of answers) fillNext(answer);
	fillNext({});
	return withDice(everyDie(natural), () => useFeatAction(agent, ref));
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

describe("M74 final attacks and special strikes", () => {
	it("Darting Weapon's button makes its final attack on the agent's count, its −2 lasting until the count comes round (p180)", async () => {
		const { agent, weapons: [club] } = await armedAgent({ feats: ["Darting Weapon"], weapons: [CLUB] });
		const darting = await actionKeyed(agent, "dartingWeapon");
		const combat = await face(agent, [{ actor: await npcOf(), x: 6, y: 5 }], { combat: true });
		const count = game.messages.size;
		expect(await finalFrom(agent, darting.ref)).toBe(true);
		const card = await newMessage(count, isAttack, "the final attack");
		const made = cardState(card).attack;
		expect([made.action, made.finalFrom, made.weapon.id]).toEqual(["finalAttack", "feat", club.id]);
		expect(JSON.stringify(cardState(card).modifiers).includes("Darting Weapon"), "the −2 on the attack itself").toBe(true);
		const mark = agent.system.marks.find((entry) => entry.key === "dartingWeapon");
		expect([mark?.per, mark?.round]).toEqual(["combat", 1]);
		// Not on the NPC's count.
		await combat.nextTurn();
		await waitFor(() => combat.combatant?.actorId !== agent.id, { message: "the NPC's turn" });
		expect(await useFeatAction(agent, darting.ref)).toBe(false);
		expect(agent.system.marks.some((mark) => mark.key === "dartingWeapon"), "still marked into the NPC's count").toBe(true);
		// The counts may change order in round 2, so step on until the agent's comes round.
		for (let step = 0; step < 4 && !(combat.round === 2 && combat.combatant?.actorId === agent.id); step++) {
			const turn = `${combat.round}:${combat.turn}`;
			await combat.nextTurn();
			await waitFor(() => `${combat.round}:${combat.turn}` !== turn, { message: "the next turn" });
		}
		expect(combat.round === 2 && combat.combatant?.actorId === agent.id, "the agent's count in round 2").toBe(true);
		await waitFor(() => !agent.system.marks.some((mark) => mark.key === "dartingWeapon"), { message: "the mark's end" });
	}, SLOW);

	it("Two-Weapon Basics attacks with the weapon used less this round, and needs two 1-handed weapons (p178)", async () => {
		const { agent, weapons: [club, pistol] } = await armedAgent({ feats: ["Two-Weapon Basics"], weapons: [CLUB, PISTOL] });
		const offHand = await actionKeyed(agent, "twoWeapon");
		expect(agent.system.featEffects.handsOnPenalty).toBe(-2);
		const combat = await face(agent, [{ actor: await npcOf(), x: 6, y: 5 }], { combat: true });
		const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
		// It's taken at the start of the count (F-111), so the club's attack this round came before it, on another count
		// (a reaction's, say): written into the round's record once the count has started.
		await waitFor(() => combatant.system.turnStarted === combat.round, { message: "the agent's count started" });
		await combatant.update({ "system.weaponAttacks": [club.id] });
		const count = game.messages.size;
		expect(await finalFrom(agent, offHand.ref)).toBe(true);
		const card = await newMessage(count, isAttack, "the off-hand attack");
		expect(cardState(card).attack.weapon.id).toBe(pistol.id);
		// With one weapon stowed there's no pair, at the start of the next count.
		await pistol.update({ "system.ready": "stowed" });
		await combat.nextRound();
		// The round's modifiers may have put the agent's count below the NPC's: on to it.
		await waitFor(() => combat.round === 2 && combat.combatant, { message: "the next round" });
		if (combat.combatant.id !== combatant.id) await combat.nextTurn();
		await waitFor(() => combat.combatant?.id === combatant.id && combatant.system.turnStarted === combat.round, { message: "the agent's next count" });
		let refused = null;
		const shown = await warningsDuring(async () => {
			refused = await useFeatAction(agent, offHand.ref);
		});
		expect(refused, "refused").toBe(false);
		expect(shown, "for want of a pair").toContain(game.i18n.format("spycraft.strikes.twoWeapons", { name: agent.name }));
	}, SLOW);

	it("Contempt's free final attack is only at a standard character, once a round (p176)", async () => {
		const { agent } = await armedAgent({ feats: ["Contempt"] });
		const contempt = await actionKeyed(agent, "contempt");
		const special = await npcOf("special");
		const standard = await npcOf("standard");
		await face(agent, [{ actor: special, x: 6, y: 5 }, { actor: standard, x: 5, y: 6 }], { combat: true });
		expect(await useFeatAction(agent, contempt.ref)).toBe(false);
		tokenOf(standard).setTarget(true, { releaseOthers: true });
		expect(await finalFrom(agent, contempt.ref)).toBe(true);
		expect(await useFeatAction(agent, contempt.ref)).toBe(false);
	}, SLOW);

	it("Surge of Speed is once a round with Tempo's uses; Tempo gives a teammate a half action and may make it a final attack (p83, p177)", async () => {
		const agent = await makeActor("agent", linked);
		const [tactician] = await giveItems(agent, "classes", "Tactician");
		await tactician.update({ "system.prerequisites": "" });
		await agent.update({ "system.advancement": Array.from({ length: 9 }, (_, index) => ({ class: tactician.id, vitality: index ? 6 : 0, attribute: "" })) });
		await giveFeats(agent, ["Surge of Speed"]);
		await waitFor(() => agent.system.careerLevel === 9 && agent.system.featEffects?.surgeFinal, { message: "Tactician 9" });
		const surge = await actionKeyed(agent, "surge");
		const tempo = await actionKeyed(agent, "tempoSurge");
		const teammate = await makeActor("agent", linked);
		const combat = await face(agent, [{ actor: teammate, x: 6, y: 5, disposition: FRIENDLY }, { actor: await npcOf(), x: 8, y: 5 }], { combat: true });
		const mine = combat.combatants.find((entry) => entry.actorId === agent.id);
		const theirs = combat.combatants.find((entry) => entry.actorId === teammate.id);
		await mine.update({ "system.spent": 1 });
		await theirs.update({ "system.spent": 1 });
		fillNext({ choice: "half" });
		fillNext({ choice: theirs.id });
		expect(await useFeatAction(agent, surge.ref)).toBe(true);
		// Each gains a half action beyond the round's budget, the teammate's taken on the Tactician's count (F-241).
		await waitFor(() => mine.system.extraHalves === 1 && theirs.system.extraHalves === 1, { message: "a half action more each" });
		expect([mine.system.spent, theirs.system.spent, theirs.system.surgeFrom]).toEqual([1, 1, mine.id]);
		// Tempo's extra uses share the round's one.
		expect(await useFeatAction(agent, tempo.ref)).toBe(false);
		await combat.nextRound();
		await waitFor(() => combat.round === 2 && combat.combatant?.actorId === agent.id, { message: "round 2" });
		await mine.update({ "system.spent": 1 });
		const count = game.messages.size;
		fillNext({ choice: "final" });
		fillNext({});
		fillNext({ choice: "" });
		expect(await withDice(everyDie(15), () => useFeatAction(agent, tempo.ref))).toBe(true);
		const card = await newMessage(count, isAttack, "the surge's final attack");
		expect(cardState(card).attack.finalFrom).toBe("feat");
		expect([mine.system.spent, mine.system.extraHalves], "no extra half action for a final attack").toEqual([1, 0]);
	}, SLOW);

	it("Hurricane Kick splits its kicks among the targeted adjacent opponents (p188)", async () => {
		const { agent } = await armedAgent({ feats: ["Kicking Supremacy"] });
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "hurricaneKick"), { message: "the trick" });
		const first = await npcOf();
		const second = await npcOf();
		await face(agent, [{ actor: first, x: 6, y: 5 }, { actor: second, x: 5, y: 6 }]);
		tokenOf(second).setTarget(true, { releaseOthers: false });
		const count = game.messages.size;
		fillNext({ action: "kick", trick: "hurricaneKick" });
		fillNext({ "kicks-0": 2 });
		await withDice(everyDie(15), () => rollAttack(agent));
		const cards = await waitFor(() => {
			const posted = game.messages.contents.slice(count).filter(isAttack);
			return posted.length === 5 && posted;
		}, { message: "the 5 kicks" });
		const at = (actor) => cards.filter((message) => cardState(message).attack.target.uuid === tokenOf(actor).actor.uuid).length;
		expect(at(first)).toBe(3);
		expect(at(second)).toBe(2);
	}, SLOW);

	it("Vitalize heals the teammate it hits in place of hurting, once a scene each (p189)", async () => {
		const { agent } = await armedAgent({ feats: ["Spirit Moves"] });
		const teammate = await makeActor("agent", linked);
		await teammate.update({ ...teammate.system.healthUpdate("vitality", 1), ...teammate.system.healthUpdate("wounds", teammate.system.wounds.max - 3) });
		await face(agent, [{ actor: teammate, x: 6, y: 5, disposition: FRIENDLY }]);
		const wounds = teammate.system.wounds.value;
		const card = await attack(agent, 19, { action: "standardAttack", trick: "vitalize" });
		expect(cardOutcome(cardState(card)).success).toBe(true);
		expect(cardState(card).attack.noDamage).toBe(true);
		await clickCard(card, "[data-card-extra^=reaction]");
		await waitFor(() => teammate.system.wounds.value === wounds + 1 && teammate.system.vitality.value > 1, { message: "the healing" });
		const healed = teammate.system.vitality.value;
		const again = await attack(agent, 19, { action: "standardAttack", trick: "vitalize" });
		const shown = await warningsDuring(() => clickCard(again, "[data-card-extra^=reaction]"));
		expect(shown.some((text) => text.includes(teammate.name)), "the once-a-scene warning").toBe(true);
		expect(teammate.system.wounds.value).toBe(wounds + 1);
		expect(teammate.system.vitality.value).toBe(healed);
	}, SLOW);

	it("Black Palm's hit spends an action die to poison the target, who is immune while it runs (p190)", async () => {
		const { agent } = await armedAgent({ feats: ["Vital Points Supremacy"] });
		const npc = await npcOf();
		await face(agent, [{ actor: npc, x: 6, y: 5 }]);
		const dice = agent.system.actionDice.value;
		const card = await attack(agent, 19, { action: "standardAttack", trick: "blackPalm" });
		expect(cardOutcome(cardState(card)).success).toBe(true);
		const count = game.messages.size;
		await clickCard(card, "[data-card-extra^=reaction]");
		const target = tokenOf(npc).actor;
		await waitFor(() => hazardsOf(target).contagions.some((entry) => entry.contagion === "exotic.blackPalm"), { message: "the poison" });
		await waitFor(() => agent.system.actionDice.value === dice - 1, { message: "the action die spent" });
		// A special character's primary save comes at once.
		const save = await newMessage(count, (message) => cardState(message)?.save, "the Fortitude save");
		// The note says the target is exposed, before the save, not that it's poisoned whatever the save does (F-182).
		const verb = game.i18n.localize("spycraft.strikes.poisoned").split("{trick}")[1].split("{target}")[0].trim();
		const exposed = game.messages.contents.slice(count).find((message) => message.content.includes(verb) && message.content.includes(tokenOf(npc).name));
		expect(exposed, "the exposure note").toBeTruthy();
		expect(game.messages.contents.indexOf(exposed), "said before the save").toBeLessThan(game.messages.contents.indexOf(save));
		const again = await attack(agent, 19, { action: "standardAttack", trick: "blackPalm" });
		await warningsDuring(() => clickCard(again, "[data-card-extra^=reaction]"));
		expect(agent.system.actionDice.value, "no die for an immune target").toBe(dice - 1);
		expect(hazardsOf(target).contagions.filter((entry) => entry.contagion === "exotic.blackPalm").length).toBe(1);
	}, SLOW);

	it("F-182: Black Palm shrugged off by its save says the save's total against its DC", async () => {
		const { agent } = await armedAgent({ feats: ["Vital Points Supremacy"] });
		const npc = await npcOf();
		await face(agent, [{ actor: npc, x: 6, y: 5 }]);
		const card = await attack(agent, 19, { action: "standardAttack", trick: "blackPalm" });
		const count = game.messages.size;
		// Every d20 a 20 until the save's card is posted, so the Fortitude save is made.
		const save = await withDice(everyDie(20), async () => {
			await clickCard(card, "[data-card-extra^=reaction]");
			return newMessage(count, (message) => cardState(message)?.save, "the Fortitude save");
		});
		expect(cardOutcome(cardState(save)).success).toBe(true);
		const target = tokenOf(npc).actor;
		const after = game.messages.size;
		await clickCard(save, "[data-check-action=resolve]");
		await waitFor(() => !hazardsOf(target).contagions.some((entry) => entry.contagion === "exotic.blackPalm"), { message: "the poison shrugged off" });
		const line = loc("spycraft.area.curedSaved", {
			name: target.name, contagion: contagionName("exotic.blackPalm"), result: cardOutcome(cardState(save)).result, dc: cardState(save).dc
		});
		await newMessage(after, (message) => message.content.includes(line), "the shrug-off line with the save and its DC");
	}, SLOW);

	it("Shatter Weapon answers an adjacent attacker under Total Defense with a Smash at their weapon (p189)", async () => {
		// Strong enough to Smash a pistol, whose Damage save is +10 (p118).
		const { agent } = await armedAgent({ feats: ["Spirit Moves"], data: { system: { attributes: { str: { base: 16 } } } } });
		await addStatus(agent, "totalDefense");
		const { agent: attacker, weapons: [pistol] } = await armedAgent({ weapons: [PISTOL] });
		await face(agent, [{ actor: attacker, x: 6, y: 5 }]);
		tokenOf(agent).setTarget(true, { releaseOthers: true });
		const card = await attack(attacker, 15, { action: "standardAttack" }, pistol.id);
		const count = game.messages.size;
		fillNext({});
		// The weapon is named for the Smash: no list to choose from (F-163).
		const logged = dialogLog.length;
		const buttons = () => [...(document.querySelector(`#chat [data-message-id="${card.id}"]`)?.querySelectorAll("[data-card-extra]") ?? [])].map((button) => button.textContent.trim());
		// The click only starts the check, so the dice stay fixed until its card is posted.
		const smash = await withDice(everyDie(15), async () => {
			await clickCard(card, "[data-card-extra^=reaction]");
			return newMessage(count, (message) => cardState(message)?.apply?.kind === "smash", "the Smash check").catch((error) => {
				throw new Error(`${error.message}; dialogs ${JSON.stringify(dialogLog)}; buttons ${JSON.stringify(buttons())}; since ${JSON.stringify(game.messages.contents.slice(count).map((message) => message.content.slice(0, 120)))}`);
			});
		});
		expect(cardState(smash).apply.item).toBe(pistol.uuid);
		expect(dialogLog.slice(logged).map((entry) => entry.title), "no Smash list asked").not.toContain(game.i18n.localize("spycraft.smash.title"));
	}, SLOW);

	it("Dueling Basics reaches 5 ft. past Reach, a miss leaving the attacker flat-footed; further is out of reach (p180, p329)", async () => {
		const { agent, weapons: [club] } = await armedAgent({ feats: ["Dueling Basics"], weapons: [CLUB] });
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "reachStretch"), { message: "the reach" });
		const near = await npcOf();
		const far = await npcOf();
		await face(agent, [{ actor: near, x: 7, y: 5 }, { actor: far, x: 9, y: 5 }]);
		const card = await attack(agent, 2, { action: "standardAttack", "featRules.0": true }, club.id);
		expect(cardOutcome(cardState(card)).success).toBe(false);
		expect(cardState(card).missFlatFooted).toBe(true);
		await waitFor(() => agent.statuses.has("flatFooted"), { message: "flat-footed after the miss" });
		tokenOf(far).setTarget(true, { releaseOthers: true });
		const shown = await warningsDuring(() => attack(agent, 15, { action: "standardAttack" }, club.id));
		expect(shown.some((text) => text.includes("Reach")), `the out-of-reach warning (${shown.join(" | ")})`).toBe(true);
	}, SLOW);
});
