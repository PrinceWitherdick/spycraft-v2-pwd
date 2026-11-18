/**
 * M83: sneak attacks, stances and close-quarters reactions. Bludgeon's converted sneak attack (p195), Ranged Sneak
 * Attack's reach (p82), Snake Strike once per opponent (p177), Tricky's Tire (p41), Open Stance's draw (p191), Closed
 * Stance's barred step (p186), Rolling Basics' free Stand Up (p189), Lifeline (p35) and Master of Camouflage (p75).
 *
 * The classes and feats come from the compendium.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { CAMOUFLAGE_FLAG, camouflageReady, noteCamouflaged } from "../../module/actions/close-combat.js";
import { addStatus, removeStatuses } from "../../module/actions/conditions.js";
import { applyDamage } from "../../module/actions/damage.js";
import { enterStance, leaveStance } from "../../module/actions/feat-rules.js";
import { startManeuver } from "../../module/actions/maneuvers.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { abilityKey } from "../../module/rules/classes.js";
import { opponentOnceKey } from "../../module/rules/close-combat.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import {
	RIFLE, SLOW, advanceClock, cardElement, clickCard, everyDie, fight, fillNext, flagOf, giveFeats, linked, newMessage, pause, releaseTargets,
	setDc, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
const CLUB = "Club, light";
/** A melee weapon that deals lethal damage, which may be converted to subdual. */
const HATCHET = "Hatchet";
const isAttack = (message) => cardState(message)?.attack;
const contestOf = (message) => message?.flags?.[SYSTEM_ID]?.contest ?? null;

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

/** An agent holding the feats, waiting for a rule they give. */
async function agentWith(feats, ready = (rule) => Boolean(rule)) {
	const agent = await makeActor("agent", linked);
	await giveFeats(agent, feats);
	await waitFor(() => agent.system.rules.some(ready), { message: `the rules of ${feats.join(", ")}` });
	return agent;
}

/** Weapons from the packs, drawn. */
async function drawn(actor, names) {
	const items = await giveItems(actor, "weapons", names);
	await actor.updateEmbeddedDocuments("Item", items.map((item) => ({ _id: item.id, "system.ready": "drawn" })));
	return items.map((item) => actor.items.get(item.id));
}

/** Place the entries' tokens and wait for them to be drawn. */
async function place(entries) {
	releaseTargets();
	await viewScene(entries);
	await tokensDrawn(...entries.map((entry) => entry.actor));
}

/** A special NPC, its token unlinked: what it does is its token actor's. */
const specialNpc = () => makeActor("npc", { system: { category: "special" } });

/** Attack, answering the dialog, at a set natural roll; resolves with the attack card. */
async function attack(actor, natural, values = {}, weapon = null) {
	const count = game.messages.size;
	fillNext(values);
	await withDice(everyDie(natural), () => rollAttack(actor, weapon ? { weapon } : {}));
	return newMessage(count, isAttack, "the attack card");
}

/** Roll a hit's damage card from its attack card, at fixed dice. */
async function damageOf(card) {
	const count = game.messages.size;
	await withDice(everyDie(3, 6), () => clickCard(card, "[data-check-action=damage]"));
	return newMessage(count, (message) => flagOf(message, "damage"), "the damage card");
}

/** Click the enabled button on a message's card whose words include `text`. */
async function clickCardText(message, text) {
	const button = await waitFor(() => [...(cardElement(message)?.querySelectorAll("button") ?? [])]
		.find((entry) => !entry.disabled && entry.textContent.includes(text)), { message: `"${text}" on the card` });
	button.click();
}

/** Whether a notification on screen holds the text. */
const notified = (text) => document.querySelector("#notifications")?.textContent.includes(text);

/** The square a token stands in. */
const squareOf = (actor) => {
	const token = tokenOf(actor).document;
	return { x: Math.round(token.x / canvas.scene.grid.size), y: Math.round(token.y / canvas.scene.grid.size) };
};

describe("m83 sneak attacks, stances and close-quarters reactions", () => {
	it("Bludgeon keeps sneak attack dice on lethal damage converted to subdual; without it they're lost (p195, p341)", async () => {
		const bruiser = await agentWith(["Bludgeon"], (rule) => rule.key === "convertSneak");
		const plain = await makeActor("agent", linked);
		const [club] = await drawn(bruiser, [HATCHET]);
		const [other] = await drawn(plain, [HATCHET]);
		const npc = await specialNpc();
		await place([{ actor: bruiser, x: 5, y: 5, disposition: FRIENDLY }, { actor: plain, x: 7, y: 6, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }]);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const card = await attack(bruiser, 19, { action: "standardAttack", convert: true, sneak: "1" }, club.id);
		await setDc(card, 1);
		const damage = flagOf(await damageOf(card), "damage");
		expect(damage.types, "converted to subdual").toEqual(["subdual"]);
		expect(damage.formula.includes("1d6[sneak]"), damage.formula).toBe(true);

		const without = await attack(plain, 19, { action: "standardAttack", convert: true, sneak: "1" }, other.id);
		await setDc(without, 1);
		const lost = flagOf(await damageOf(without), "damage");
		expect(lost.types).toEqual(["subdual"]);
		expect(lost.formula.includes("[sneak]"), lost.formula).toBe(false);
		releaseTargets();
	}, SLOW);

	it("Ranged Sneak Attack reaches past CQB Range with a 2-handed firearm, as many increments as the class level (p82)", async () => {
		const sniper = await classAgent({ name: "Sniper", levels: 4 });
		const plain = await makeActor("agent", linked);
		const [rifle] = await drawn(sniper, [RIFLE]);
		const [theirs] = await drawn(plain, [RIFLE]);
		expect(rifle.system.hands, "the rifle is 2-handed").toBe(2);
		const npc = await specialNpc();
		// 60 ft. off: past CQB Range, within the rifle's first increments.
		await place([{ actor: sniper, x: 2, y: 5, disposition: FRIENDLY }, { actor: plain, x: 2, y: 6, disposition: FRIENDLY }, { actor: npc, x: 14, y: 5, disposition: HOSTILE }]);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const card = await attack(sniper, 19, { action: "standardAttack", sneak: "1" }, rifle.id);
		await setDc(card, 1);
		const reached = flagOf(await damageOf(card), "damage");
		expect(reached.formula.includes("1d6[sneak]"), reached.formula).toBe(true);

		const far = await attack(plain, 19, { action: "standardAttack", sneak: "1" }, theirs.id);
		await setDc(far, 1);
		const missed = flagOf(await damageOf(far), "damage");
		expect(missed.formula.includes("[sneak]"), `past CQB Range without it: ${missed.formula}`).toBe(false);
		releaseTargets();
	}, SLOW);

	it("Snake Strike's free Feint is once per opponent a combat (p177)", async () => {
		const agent = await agentWith(["Snake Strike"], (rule) => rule.key === "actionTime" && rule.oncePerOpponent);
		const npc = await specialNpc();
		await place([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }]);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const combat = await fight([tokenOf(agent), tokenOf(npc)], [20, 10]);
		await combat.startCombat();
		const mine = combat.combatants.find((entry) => entry.actorId === agent.id);
		const theirs = combat.combatants.find((entry) => entry.tokenId === tokenOf(npc).id);
		const rule = agent.system.rules.find((entry) => entry.key === "actionTime" && entry.oncePerOpponent);
		const key = opponentOnceKey(rule.ref, agent.id);

		const resolveFeint = async ({ ours = 2, theirs: them = 20 } = {}) => {
			const count = game.messages.size;
			await startManeuver(agent, "feint");
			const contest = await newMessage(count, (message) => contestOf(message)?.kind === "maneuver", "the Feint card");
			const sides = () => messagesSince(count).filter((message) => cardState(message)?.contest?.message === contest.id).length;
			await withDice(everyDie(ours), async () => {
				await clickCard(contest, "[data-contest-action=roll][data-side=a]");
				await waitFor(() => sides() === 1, { message: "the agent's check" });
			});
			await withDice(everyDie(them), async () => {
				await clickCard(contest, "[data-contest-action=roll][data-side=b]");
				await waitFor(() => sides() === 2, { message: "the NPC's check" });
			});
			await clickCard(game.messages.get(contest.id), "[data-contest-action=resolve]");
			await waitFor(() => contestOf(game.messages.get(contest.id))?.over, { message: "the contest over" });
			return game.messages.get(contest.id);
		};

		const spent = mine.system.spent;
		answerDialog(() => "yes");
		const first = await resolveFeint();
		expect(contestOf(first).once).toBe(key);
		await waitFor(() => theirs.system.maneuvered?.[key] === true, { message: "the opponent marked" });
		expect(mine.system.spent, "the Feint is free").toBe(spent);

		// Lost, so Feint's once a round doesn't bar a second; this one costs its half action, and isn't asked about.
		await resolveFeint();
		await waitFor(() => mine.system.spent === spent + 1, { message: `a half action charged (${mine.system.spent})` });
		await combat.delete();
		releaseTargets();
	}, SLOW);

	it("Tricky answers an adjacent attacker's miss by 5 or more with a free Tire, made with Acrobatics (Dex) (p41)", async () => {
		const intruder = await classAgent({ name: "Intruder", levels: 6, picks: [[abilityKey("Criminal Mind"), "tricky"]] });
		await waitFor(() => intruder.system.rules.some((rule) => rule.kind === "reaction" && rule.maneuver === "tire"), { message: "Tricky's reaction" });
		const npc = await specialNpc();
		await place([{ actor: intruder, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }]);
		tokenOf(intruder).setTarget(true, { releaseOthers: true });
		const card = await attack(tokenOf(npc).actor, 2, { action: "standardAttack" });
		await setDc(card, 30);
		expect(cardOutcome(cardState(game.messages.get(card.id))).success).toBe(false);
		const count = game.messages.size;
		await clickCardText(game.messages.get(card.id), "Tricky");
		const contest = await newMessage(count, (message) => contestOf(message)?.maneuver === "tire", "the Tire contest");
		const [ours] = contestOf(contest).sides;
		expect(ours.members[0].uuid).toBe(intruder.uuid);
		expect([ours.swap?.skill, ours.swap?.attribute]).toEqual(["acrobatics", "dex"]);
		releaseTargets();
	}, SLOW);

	it("Open Stance draws in an attacker within Reach, and refuses one beyond it (p191)", async () => {
		const agent = await agentWith(["Wrestling Basics"], (rule) => rule.key === "openStance");
		const npc = await specialNpc();
		await place([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }]);
		await enterStance(agent, agent.system.rules.find((rule) => rule.key === "openStance").ref);
		tokenOf(agent).setTarget(true, { releaseOthers: true });
		const card = await attack(tokenOf(npc).actor, 2, { action: "standardAttack" });
		await setDc(card, 30);
		const size = canvas.scene.grid.size;
		// Beyond Reach once it has stepped back: refused, and the reaction stays.
		await tokenOf(npc).document.update({ x: 8 * size });
		await waitFor(() => squareOf(npc).x === 8, { message: "the NPC stepped back" });
		const count = game.messages.size;
		await clickCardText(game.messages.get(card.id), "Trip the attacker");
		// The warning is the refusal: Open Stance's draw (module/actions/close-combat.js pullInto) returns as it shows it.
		await waitFor(() => notified(tokenOf(npc).name) && notified("Reach"), { message: "the Reach warning" });
		expect(messagesSince(count).some((message) => contestOf(message)?.maneuver === "trip"), "no Trip").toBe(false);

		await tokenOf(npc).document.update({ x: 6 * size });
		// All the way there, the slide done: the document reads part-way while the token moves.
		await waitFor(() => tokenOf(npc).document.x === 6 * size, { message: "the NPC back beside the agent" });
		await tokenOf(npc).movementAnimationPromise;
		// A fresh miss from beside the agent: drawn in, and tripped.
		const close = await attack(tokenOf(npc).actor, 2, { action: "standardAttack" });
		await setDc(close, 30);
		const again = game.messages.size;
		await clickCardText(game.messages.get(close.id), "Trip the attacker");
		// The draw and the free Trip after it take some seconds on a busy page, as m69-styles' free Trip does.
		await waitFor(() => messagesSince(again).some((message) => contestOf(message)?.maneuver === "trip"), {
			timeout: 30_000,
			message: `the Trip contest (notices: ${document.querySelector("#notifications")?.textContent ?? ""}; chat: ${messagesSince(again).map((message) => message.content.slice(0, 80)).join(" | ")})`
		});
		await waitFor(() => squareOf(npc).x === 5 && squareOf(npc).y === 5, { message: "the NPC drawn into the agent's square" });
		await leaveStance(agent);
		releaseTargets();
	}, SLOW);

	it("Closed Stance makes an opponent's 5-ft. step out of the boxer's square a move action (p186)", async () => {
		const boxer = await agentWith(["Boxing Basics"], (rule) => rule.key === "closedStance");
		const mover = await makeActor("agent", linked);
		await place([{ actor: mover, x: 5, y: 5, disposition: FRIENDLY }, { actor: boxer, x: 5, y: 5, disposition: HOSTILE }]);
		const size = canvas.scene.grid.size;
		const step = async (expected) => {
			const combat = await fight([tokenOf(mover), tokenOf(boxer)], [20, 10]);
			await combat.startCombat();
			const combatant = combat.combatants.find((entry) => entry.actorId === mover.id);
			await waitFor(() => combat.combatant?.id === combatant.id, { message: "the mover's turn" });
			const token = tokenOf(mover);
			await token.document.move([{ x: token.document.x + size, y: token.document.y }]);
			// The move's half actions are counted in the same update as its feet (module/actions/exertion.js onMoveToken).
			await waitFor(() => combatant.system.travelled === 5, { message: "the step counted" });
			expect(combatant.system.movedHalves, expected ? "a move action" : "the bonus step").toBe(expected);
			await combat.delete();
			await tokenOf(mover).document.update({ x: 5 * size, y: 5 * size });
			await waitFor(() => squareOf(mover).x === 5, { message: "the mover back" });
		};
		// Out of the stance, the step is the bonus 5-ft. step.
		await step(0);
		await enterStance(boxer, boxer.system.rules.find((rule) => rule.key === "closedStance").ref);
		await waitFor(() => boxer.system.featEffects?.pinStep, { message: "the boxer's Closed Stance" });
		await step(1);
		await leaveStance(boxer);
	}, SLOW);

	it("Rolling Basics' Stand Up isn't a move, nor leaves the character flat-footed (p189)", async () => {
		const roller = await agentWith(["Rolling Basics"], (rule) => rule.key === "standUpFree");
		const plain = await makeActor("agent", linked);
		const npc = await specialNpc();
		await place([{ actor: roller, x: 3, y: 3, disposition: FRIENDLY }, { actor: plain, x: 3, y: 5, disposition: FRIENDLY }, { actor: npc, x: 10, y: 10, disposition: HOSTILE }]);
		for (const [who, moves] of [[roller, false], [plain, true]]) {
			await addStatus(who, "prone");
			const combat = await fight([tokenOf(who), tokenOf(npc)], [20, 10]);
			await combat.startCombat();
			const combatant = combat.combatants.find((entry) => entry.actorId === who.id);
			await waitFor(() => combat.combatant?.id === combatant.id, { message: "their turn" });
			// Everyone starts the fight flat-footed, and the character's turn ends it (module/documents/combat.js).
			await waitFor(() => !who.statuses.has("flatFooted"), { message: "the turn's start" });
			await pause(500);
			await removeStatuses(who, ["prone"]);
			if (moves) {
				await waitFor(() => combatant.system.moved > 0 && who.statuses.has("flatFooted"), {
					message: `standing up is a move (${combatant.system.moved}), flat-footed (${who.statuses.has("flatFooted")})`
				});
			} else {
				await pause(1000);
				expect(combatant.system.moved, "Rolling Basics' Stand Up isn't a move").toBe(0);
				expect(who.statuses.has("flatFooted"), "nor flat-footed").toBe(false);
			}
			await combat.delete();
		}
	}, SLOW);

	it("Lifeline stops an adjacent teammate's hit at 0 vitality, flat-footed, and the Explorer's own at 0 wounds, sprawled (p35)", async () => {
		const explorer = await classAgent({ name: "Explorer", levels: 14 });
		await waitFor(() => explorer.system.rules.some((rule) => rule.key === "lifeline"), { message: "Lifeline" });
		// With levels, so they have vitality to lose.
		const teammate = await classAgent({ name: "Soldier", levels: 3 });
		await place([{ actor: explorer, x: 5, y: 5, disposition: FRIENDLY }, { actor: teammate, x: 6, y: 5, disposition: FRIENDLY }]);
		await teammate.update(teammate.system.healthUpdate("vitality", 5));
		await waitFor(() => teammate.system.vitality.value === 5, { message: "the teammate's vitality" });
		const wounds = teammate.system.wounds.value;
		answerDialog(() => "yes");
		await applyDamage(teammate, { amounts: [12], types: ["lethal"], ignoreDr: true, reason: "smoke" });
		await waitFor(() => teammate.system.vitality.value === 0 && teammate.statuses.has("flatFooted"), { message: "held at 0 vitality" });
		expect(teammate.system.wounds.value, "the rest is lost").toBe(wounds);
		await waitFor(() => explorer.system.featUses.some((record) => record.used === 1), { message: "a use spent" });

		stage("the Explorer's own wounds");
		await explorer.update({ ...explorer.system.healthUpdate("vitality", 0), ...explorer.system.healthUpdate("wounds", 3) });
		await waitFor(() => explorer.system.wounds.value === 3, { message: "the Explorer's wounds" });
		answerDialog(() => "yes");
		await applyDamage(explorer, { amounts: [10], types: ["lethal"], ignoreDr: true, reason: "smoke" });
		await waitFor(() => explorer.system.wounds.value === 0 && explorer.statuses.has("sprawled"), { message: "held at 0 wounds" });
		await waitFor(() => explorer.system.featUses.some((record) => record.used === 2), { message: "a second use spent" });

		// Turned down, the hit goes on as it is.
		await teammate.update(teammate.system.healthUpdate("vitality", 4));
		await waitFor(() => teammate.system.vitality.value === 4, { message: "the teammate's vitality again" });
		answerDialog(() => "no");
		await applyDamage(teammate, { amounts: [6], types: ["lethal"], ignoreDr: true, reason: "smoke" });
		await waitFor(() => teammate.system.wounds.value === wounds - 2, { message: `the rest goes to wounds (${teammate.system.wounds.value})` });
	}, SLOW);

	it("Master of Camouflage goes for a minute after an attack, a drawn weapon or a fast move (p75)", async () => {
		const guide = await classAgent({ name: "Guide", levels: 10 });
		await waitFor(() => guide.system.rules.some((rule) => rule.key === "camouflageInvisible"), { message: "Master of Camouflage" });
		const [club] = await giveItems(guide, "weapons", [CLUB]);
		const npc = await specialNpc();
		await place([{ actor: guide, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE }]);
		// The invisible status itself isn't given here: on a token just drawn, core's filter effect throws (smoke memory),
		// so the flag Master of Camouflage keeps stands in for it.
		const hide = async () => {
			await noteCamouflaged(guide);
			await waitFor(() => guide.getFlag(SYSTEM_ID, CAMOUFLAGE_FLAG)?.on, { message: "invisible by camouflage" });
			expect(camouflageReady(guide)).toBe(true);
		};
		const broken = async (what) => {
			await waitFor(() => guide.getFlag(SYSTEM_ID, CAMOUFLAGE_FLAG)?.on === false, { message: `broken by ${what}` });
			expect(camouflageReady(guide), "off for a minute").toBe(false);
			await advanceClock(61);
			expect(camouflageReady(guide), "back after a minute").toBe(true);
		};

		await hide();
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		await attack(guide, 10, { action: "standardAttack" });
		await broken("an attack");

		await hide();
		await club.update({ "system.ready": "drawn" });
		await broken("a drawn weapon");

		// A Taunt is an attack action, though its card is a contest (p363).
		await hide();
		await startManeuver(guide, "taunt", { free: true, against: { actor: tokenOf(npc).actor, token: tokenOf(npc).document } });
		await broken("a Taunt");

		await hide();
		releaseTargets();
		const combat = await fight([tokenOf(guide), tokenOf(npc)], [20, 10]);
		await combat.startCombat();
		const combatant = combat.combatants.find((entry) => entry.actorId === guide.id);
		await waitFor(() => combat.combatant?.id === combatant.id, { message: "the Guide's turn" });
		const token = tokenOf(guide);
		// Speed 30: 15 ft. is half and keeps it; 20 ft. is faster.
		await token.document.move([{ x: token.document.x, y: token.document.y + 3 * canvas.scene.grid.size }]);
		await waitFor(() => combatant.system.travelled === 15, { message: "15 ft. moved" });
		await pause(500);
		expect(guide.getFlag(SYSTEM_ID, CAMOUFLAGE_FLAG)?.on, "half the Speed keeps it").toBe(true);
		await token.document.move([{ x: token.document.x, y: token.document.y + canvas.scene.grid.size }]);
		await broken("a fast move");
		await combat.delete();
	}, SLOW);
});
