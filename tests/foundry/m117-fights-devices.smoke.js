/**
 * M117: fights and devices that read themselves. The map picks a Morale check's trigger, a round's start lists who's
 * due, and a Rally reaches everyone in hearing (p149–150, p171); an Ambush made hidden during a fight adds a surprise
 * round (p170); a placed device's Disable check reads its error, critical failure and Power Rating (p158–159); a
 * saboteur's and a code maker's dice activate errors (p130, p156); a code's critical success boosts its lowest result
 * (p156); an attack aims at a carried item and Grasp touches one first (p103, p331); and a contaminated weapon's hit
 * exposes its target (p303, p337).
 */
import { rollAttack } from "../../module/actions/attack.js";
import { addStatus, removeStatuses } from "../../module/actions/conditions.js";
import { rallyHearers, suggestedTrigger } from "../../module/actions/morale.js";
import { saboteursOf } from "../../module/actions/repair.js";
import { deviceState, placeDevice } from "../../module/actions/security.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { hazardsOf } from "../../module/actions/hazards.js";
import { loadWeapon } from "../../module/actions/weapon-contagions.js";
import { cardState, commitCheckChange } from "../../module/chat/check-card.js";
import { postTaskCard, taskState } from "../../module/chat/task-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { LOADED_CONTAGION_FLAG } from "../../module/rules/contagions.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, stage, waitFor } from "./harness.js";
import {
	RIFLE, SLOW, agentWithGear, applyResult, clickCard, everyDie, fight, fillNext, flagOf, linked, loc, makePlayer, newMessage, pause, rollGcCheck, setDc,
	tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/** The latest state of a card. */
const now = (message) => cardState(game.messages.get(message.id));

/** An agent a player owns, so the GC's devices catch them (p285). */
async function ownedAgent(data = {}) {
	const user = await makePlayer();
	return makeActor("agent", foundry.utils.mergeObject({
		ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }, ...linked,
		system: { attributes: { int: { base: 14 } }, actionDice: { value: 6 } }
	}, data));
}

describe("m117 fights and devices", () => {
	it("the map picks the Morale trigger: outnumbered, the group down, the superior down (Table 2.38, p150)", async () => {
		const agent = await makeActor("agent", linked);
		const boss = await makeActor("npc", { name: "Smoke Boss", ...linked });
		const goon = await makeActor("npc", { name: "Smoke Goon", ...linked });
		const other = await makeActor("npc", { name: "Smoke Other", ...linked });
		await viewScene([
			{ actor: agent, x: 2, y: 2, disposition: FRIENDLY },
			{ actor: boss, x: 6, y: 2, disposition: HOSTILE }, { actor: goon, x: 6, y: 3, disposition: HOSTILE }, { actor: other, x: 6, y: 4, disposition: HOSTILE }
		]);
		await tokensDrawn(agent, boss, goon, other);
		expect(suggestedTrigger(tokenOf(agent)), "3 to 1").toBe("outnumbered3");
		expect(suggestedTrigger(tokenOf(goon)), "they outnumber the agent").toBe(null);
		stage("the superior down");
		await goon.update({ "system.leader": boss.id });
		await addStatus(boss, "unconscious");
		await waitFor(() => suggestedTrigger(tokenOf(goon)) === "superiorDown", { message: "the superior down" });
		expect(suggestedTrigger(tokenOf(other)), "1 of 3 down rounds ½ down to 1, no superior").toBe("halfDown");
	});

	it("a round's start lists who's due a Morale check, and its button rolls them (p149)", async () => {
		const agent = await makeActor("agent", linked);
		const one = await makeActor("npc", { name: "Smoke One", ...linked });
		const two = await makeActor("npc", { name: "Smoke Two", ...linked });
		await viewScene([
			{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: one, x: 6, y: 2, disposition: HOSTILE }, { actor: two, x: 6, y: 3, disposition: HOSTILE }
		]);
		const tokens = await tokensDrawn(agent, one, two);
		const combat = await fight(tokens, [20, 10, 5]);
		const count = game.messages.size;
		await combat.startCombat();
		const card = await newMessage(count, (message) => flagOf(message, "moraleDue"), "the round's Morale card");
		const due = flagOf(card, "moraleDue");
		expect(due.rows.map((row) => `${row.uuid} ${row.trigger}`)).toEqual([`${tokenOf(agent).actor.uuid} outnumbered2`]);
		const before = game.messages.size;
		await clickCard(card, "[data-morale-due=roll]");
		const check = await newMessage(before, (message) => cardState(message)?.check === "morale", "the Morale check");
		expect(cardState(check).dc, "2 to 1's DC").toBe(20);
		await waitFor(() => flagOf(game.messages.get(card.id), "moraleDue")?.rolled, { message: "the card spent" });
		// Stepping back a round and on again doesn't ask for the round's Morale checks twice.
		const roundCards = (round) => game.messages.filter((message) => flagOf(message, "moraleDue")?.combat === combat.id && flagOf(message, "moraleDue")?.round === round).length;
		await combat.nextRound();
		await pause(500);
		const first = roundCards(2);
		await combat.previousRound();
		await combat.nextRound();
		await pause(500);
		expect(roundCards(2), "round 2's card, if any, posted once").toBe(first);
		expect(first, "never two").toBeLessThan(2);
	});

	it("a Rally reaches everyone in hearing but opponents, all or none (p171)", async () => {
		const agent = await makeActor("agent", linked);
		const ally = await makeActor("npc", { name: "Smoke Ally", ...linked });
		const foe = await makeActor("npc", { name: "Smoke Foe", ...linked });
		await viewScene([
			{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: ally, x: 3, y: 2, disposition: FRIENDLY }, { actor: foe, x: 4, y: 2, disposition: HOSTILE }
		]);
		await tokensDrawn(agent, ally, foe);
		const heard = rallyHearers(tokenOf(agent).actor).map((actor) => actor.name);
		expect(heard, "the ally").toContain("Smoke Ally");
		expect(heard, "not the opponent").not.toContain("Smoke Foe");
	});

	it("an Ambush during a fight needs its maker hidden, and a success adds a surprise round next round (p170)", async () => {
		const agent = await makeActor("agent", linked);
		const thug = await makeActor("npc", { name: "Smoke Mark", ...linked });
		await viewScene([{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: thug, x: 6, y: 2, disposition: HOSTILE }]);
		const tokens = await tokensDrawn(agent, thug);
		const combat = await fight(tokens, [20, 10]);
		await combat.startCombat();
		const count = game.messages.size;
		fillNext({});
		await withDice([[15, 20]], () => rollSkillCheck(agent, "tactics", { check: "ambush" }));
		expect(game.messages.contents.slice(count).some((message) => cardState(message)?.check === "ambush"), "refused unhidden").toBe(false);
		stage("hidden");
		await addStatus(agent, "hidden");
		const card = await rollGcCheck(agent, "tactics", "ambush", { values: { dc: 5 }, more: [{ choice: "quick" }], natural: 15 });
		expect(cardState(card).apply.combat).toBe(combat.id);
		await applyResult(card);
		await waitFor(() => combat.getFlag(SYSTEM_ID, "extraSurprise"), { message: "the surprise round set" });
		const ours = combat.combatants.find((combatant) => combatant.actor === agent);
		expect(combat.getFlag(SYSTEM_ID, "extraSurprise").ids).toEqual([ours.id]);
		stage("the next round");
		await combat.nextRound();
		await waitFor(() => combat.isSurpriseRound, { message: "the surprise round" });
		expect(combat.surpriseList).toEqual([ours.id]);
		expect(combat.combatant?.id, "it opens on the ambusher").toBe(ours.id);
	}, SLOW);

	it("a Disable error sets off a linked device, a critical failure bars and fools, and PR 2 is a Complex Task (p158–159)", async () => {
		const agent = await ownedAgent();
		await viewScene([{ actor: agent, x: 5, y: 5 }]);
		const camera = await placeDevice({ key: "videoCamera", pr: 1 }, { values: { label: "Smoke Camera" }, point: { x: 560, y: 560 } });
		await placeDevice({ key: "pit", pr: 1 }, { values: { links: [camera.id] }, point: { x: 900, y: 900 } });
		// Found already, so the agent may work on it (p439).
		const found = async (card) => card.update({ [`flags.${SYSTEM_ID}.securityDevice.found`]: [agent.uuid] });
		const done = async (card) => card.update({ [`flags.${SYSTEM_ID}.securityDevice.status`]: "disabled" });
		// Disable has the Concentration tag: each check here is a fresh one, not one made over another (p100).
		const disable = async (natural) => {
			await removeStatuses(agent, ["concentrating"]);
			return rollGcCheck(agent, "security", "disable", { natural });
		};
		await found(camera);
		stage("the error");
		await disable(1);
		await waitFor(() => deviceState(game.messages.get(camera.id)).status === "triggered", { message: "the camera set off" });
		stage("Power Rating 2");
		await done(camera);
		const strong = await placeDevice({ key: "videoCamera", pr: 3 }, { values: { label: "Smoke Strong" }, point: { x: 550, y: 550 } });
		await found(strong);
		const before = game.messages.size;
		await disable(20);
		const task = await newMessage(before, (message) => taskState(message)?.deviceDisable?.device === strong.id, "the Complex Task");
		expect(taskState(task).need, "a Challenge a point").toBe(3);
		expect(deviceState(game.messages.get(strong.id)).status).toBe("armed");
		stage("a critical failure on another");
		await done(strong);
		const sensor = await placeDevice({ key: "videoCamera", pr: 1 }, { values: { label: "Smoke Lone" }, point: { x: 540, y: 540 } });
		await found(sensor);
		const erred = await disable(1);
		await waitFor(() => deviceState(game.messages.get(sensor.id)).erred?.includes(erred.id), { message: "the error noted" });
		const count = game.messages.size;
		expect(await commitCheckChange(erred, { type: "error", dice: 1 })).toBe(true);
		await waitFor(() => deviceState(game.messages.get(sensor.id)).disableBarred?.includes(agent.uuid), { message: "barred" });
		// The character's own tests say it worked (p159); the check table refuses them a retry after it.
		await newMessage(count, (message) => message.content.includes(loc("spycraft.security.looksDisabled", { name: agent.name, device: "Smoke Lone" })), "the false line");
		expect(deviceState(game.messages.get(sensor.id)).status, "still working").toBe("armed");
	}, SLOW);

	it("a saboteur's own dice make the sabotaged weapon's error a critical failure (p130, p143)", async () => {
		const agent = await agentWithGear();
		const saboteur = await agentWithGear([]);
		const npc = await makeActor("npc", { name: "Smoke Target", ...linked });
		await viewScene([{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: npc, x: 4, y: 2, disposition: HOSTILE }]);
		const [own, target] = await tokensDrawn(agent, npc);
		target.setTarget(true, { releaseOthers: true });
		const rifle = own.actor.items.find((item) => item.name === RIFLE);
		await rifle.update({ "system.sabotage": { by: saboteur.uuid, name: saboteur.name, result: 20, error: 2, spotted: false } });
		expect(saboteursOf({ attack: { weapon: { id: rifle.id } } }, own.actor).map((entry) => entry.actor)).toEqual([saboteur]);
		const count = game.messages.size;
		fillNext({});
		await withDice([[1, 20]], () => rollAttack(own.actor, { weapon: rifle.id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack");
		expect(cardOutcome(cardState(card)).canActivateError, "an error").toBe(true);
		const dice = saboteur.system.actionDice.value;
		await clickCard(card, `[data-check-action="errorBy.${saboteur.uuid}"]`);
		await waitFor(() => now(card).errorDice === 1, { message: "the critical failure" });
		expect(now(card).errorBy).toBe(saboteur.name);
		expect(saboteur.system.actionDice.value, "the saboteur's die").toBe(dice - 1);
	}, SLOW);

	it("a code's maker makes a Decipher error critical for 1 die, and a critical success boosts the lowest result (p156)", async () => {
		const cracker = await makeActor("agent", { system: { actionDice: { value: 6 } } });
		const maker = await makeActor("agent", { name: "Smoke Maker", system: { actionDice: { value: 6 } } });
		const task = await postTaskCard({
			actor: cracker.uuid, skill: "analysis", check: "decipher", attribute: "int", dc: 25, challenges: 2, name: "Crack: smoke", kind: "decipher",
			data: { code: "smoke", name: "Smoke Code", error: 1, time: { count: 1, unit: "day" }, maker: maker.uuid, done: false }
		});
		let before = game.messages.size;
		const erred = await withDice([[1, 20]], async () => {
			await clickCard(task, "[data-task-action=roll]");
			return newMessage(before, (message) => cardState(message)?.complexTask?.message === task.id, "the Decipher check");
		});
		await newMessage(before, (message) => message.content.includes(maker.name) && message.content.includes("Smoke Code"), "the maker told");
		const dice = maker.system.actionDice.value;
		await clickCard(erred, `[data-check-action="errorBy.${maker.uuid}"]`);
		await waitFor(() => now(erred).errorDice === 1, { message: "the maker's critical failure" });
		expect(maker.system.actionDice.value).toBe(dice - 1);
		stage("the boost");
		const coder = await makeActor("agent", { system: { actionDice: { value: 6 } } });
		before = game.messages.size;
		fillNext({});
		fillNext({ choice: "code" });
		fillNext({ name: "Smoke Boost", computer: "" });
		await rollSkillCheck(coder, "science", { check: "mathematics" });
		const code = await newMessage(before, (message) => message.flags?.[SYSTEM_ID]?.mathCode, "the code card");
		before = game.messages.size;
		const first = await withDice(everyDie(20), async () => {
			await clickCard(code, "[data-code-action=new]");
			return newMessage(before, (message) => cardState(message)?.mathCode?.message === code.id, "the first Challenge");
		});
		expect(await commitCheckChange(first, { type: "threat", dice: 1 }), "the critical success").toBe(true);
		const codeOf = () => game.messages.get(code.id).flags[SYSTEM_ID].mathCode;
		// A critical success sets the next Challenge up too, with the same result.
		await waitFor(() => codeOf().progress?.results?.length === 2, { message: "the critical's two Challenges" });
		const lowest = Math.min(...codeOf().progress.results);
		expect(lowest).toBe(cardOutcome(now(first)).result);
		const left = coder.system.actionDice.value;
		await withDice([[4, 4]], () => clickCard(code, "[data-code-action=boost]"));
		await waitFor(() => Object.keys(codeOf().boosts ?? {}).length === 1, { message: "the boost" });
		const boost = Object.values(codeOf().boosts)[0];
		await waitFor(() => codeOf().progress.results.includes(lowest + boost), { message: "the lowest result raised" });
		expect(coder.system.actionDice.value, "2 more dice").toBe(left - 2);
	}, SLOW);

	it("an attack aims at a carried item, which saves in its holder's place (p331)", async () => {
		const agent = await agentWithGear();
		const npc = await makeActor("npc", { name: "Smoke Holder", ...linked });
		await viewScene([{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: npc, x: 4, y: 2, disposition: HOSTILE }]);
		const [own, target] = await tokensDrawn(agent, npc);
		target.setTarget(true, { releaseOthers: true });
		const [pistol] = await giveItems(target.actor, "weapons", ["Glock 17, 9mm P"]);
		const rifle = own.actor.items.find((item) => item.name === RIFLE);
		const count = game.messages.size;
		fillNext({ aimItem: pistol.id });
		await withDice([[10, 20]], () => rollAttack(own.actor, { weapon: rifle.id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack");
		expect(cardState(card).attack.aimItem?.uuid).toBe(pistol.uuid);
		await setDc(card, 1);
		const health = target.actor.system.vitality?.value;
		const damage = await withDice(everyDie(6), async () => {
			const at = game.messages.size;
			await clickCard(card, "[data-check-action=damage]");
			return newMessage(at, (message) => flagOf(message, "damage"), "the damage card");
		});
		expect(flagOf(damage, "damage").aimItem?.uuid).toBe(pistol.uuid);
		const at = game.messages.size;
		await clickCard(damage, "[data-damage-action=aimItem]");
		await newMessage(at, (message) => message.content.includes(loc("spycraft.itemDefense.hitItem", { item: pistol.name, holder: target.actor.name })), "the item's saves");
		expect(target.actor.system.vitality?.value, "the holder untouched").toBe(health);
	}, SLOW);

	it("a weapon loaded with poison exposes a special target it costs wounds (p337)", async () => {
		const agent = await agentWithGear();
		const victim = await makeActor("agent", { name: "Smoke Victim", ...linked });
		await viewScene([{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: victim, x: 4, y: 2, disposition: HOSTILE }]);
		const [own, target] = await tokensDrawn(agent, victim);
		target.setTarget(true, { releaseOthers: true });
		const rifle = own.actor.items.find((item) => item.name === RIFLE);
		await loadWeapon(rifle, { contagion: "basic.knockoutPoison", name: "Smoke poison" });
		const vitality = target.actor.system.vitality;
		await target.actor.update({ "system.vitality.damage": (vitality.value ?? 0) + (vitality.damage ?? 0) });
		const count = game.messages.size;
		fillNext({});
		await withDice([[10, 20]], () => rollAttack(own.actor, { weapon: rifle.id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack");
		await setDc(card, 1);
		const damage = await withDice(everyDie(6), async () => {
			const at = game.messages.size;
			await clickCard(card, "[data-check-action=damage]");
			return newMessage(at, (message) => flagOf(message, "damage"), "the damage card");
		});
		expect(flagOf(damage, "damage").contagion?.contagion).toBe("basic.knockoutPoison");
		await clickCard(damage, "[data-damage-action=apply]");
		await waitFor(() => hazardsOf(target.actor).contagions.some((entry) => entry.contagion === "basic.knockoutPoison"), { message: "exposed" });
		await waitFor(() => !rifle.getFlag(SYSTEM_ID, LOADED_CONTAGION_FLAG), { message: "the dose used" });
	}, SLOW);
});
