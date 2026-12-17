/**
 * Combat (M5) in a live world: Fluid Initiative and the tracker, attacks from the sheets against a
 * targeted token, damage cards, criticals, conditions, ammunition, grapples, stand offs, Cover and
 * Suppressive Fire, blasts and fire, and vehicles.
 */
import { reloadWeapon } from "../../module/actions/ammo.js";
import { rollAttack } from "../../module/actions/attack.js";
import { addStatus, hasCondition } from "../../module/actions/conditions.js";
import { applyDamage } from "../../module/actions/damage.js";
import { advanceHazards, startFire } from "../../module/actions/hazards.js";
import { initiativeGroups } from "../../module/actions/combat-actions.js";
import { addFluid } from "../../module/actions/initiative.js";
import { SpycraftCombatTracker } from "../../module/apps/CombatTracker.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { AIM_BONUS } from "../../module/rules/combat.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { signed } from "../../module/i18n.js";
import {
	answerDialog, describe, dialogLog, expect, fromPack, giveItems, importFromPack, it, makeActor, messagesSince, renderSheet, stage, waitFor
} from "./harness.js";
import {
	agentWithGear, attackFromSheet, cardElement, change, click, clickCard, everyDie, fight, fillNext, flagOf, loc, newMessage, openWindow, PISTOL, rendered, RIFLE,
	setDc, setEditMode, setSetting, setting, tokenOf, tokensDrawn, viewScene, withDice, withSetting
} from "./helpers.js";
import { checkSheet, expectClean } from "./sheet-checks.js";
import { effectDuration } from "../../module/foundry-compat.js";
import { resetAgent } from "../../module/actions/agent-reset.js";
import { postCard } from "../../module/chat/cards.js";

// ---- Helpers ----

/**
 * The agent and a sample NPC on a scene, 10 ft. apart, the agent friendly and the NPC hostile and
 * targeted. The NPC's token is unlinked, as a pack NPC's is.
 */
async function battlefield(npcName = "Thug") {
	stage("battlefield: the agent");
	const agent = await agentWithGear();
	stage("battlefield: the NPC");
	const npc = await importFromPack("npcs", npcName);
	stage("battlefield: the scene");
	await viewScene([{ actor: agent, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY }, { actor: npc, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
	const [agentToken, npcToken] = await tokensDrawn(agent, npc);
	npcToken.setTarget(true, { releaseOthers: true });
	return {
		agent: agentToken.actor, npc: npcToken.actor, agentToken, npcToken,
		rifle: agentToken.actor.items.find((item) => item.name === RIFLE),
		pistol: agentToken.actor.items.find((item) => item.name === PISTOL)
	};
}

const combatantFor = (combat, token) => combat.combatants.find((combatant) => combatant.tokenId === token.id);

/** Open a combatant's Fluid Initiative window from the tracker's bolt. */
async function openFluid(combat, combatant) {
	stage("rendering the tracker");
	await ui.combat.render({ force: true });
	stage("opening the Fluid Initiative window");
	const bolt = await waitFor(() => ui.combat.element?.querySelector(`li.combatant[data-combatant-id="${combatant.id}"] [data-action="spycraftFluid"]`),
		{ message: "the tracker's bolt" });
	bolt.click();
	const app = await openWindow(`${SYSTEM_ID}-fluid-${combatant.id}`);
	expectClean(app.element, "the Fluid Initiative window");
	return app;
}

// ---- Tests ----

describe("combat", () => {
	it("rolls Initiative as check cards and orders the tracker", async () => {
		const { agentToken, npcToken } = await battlefield();
		const combat = await fight([agentToken, npcToken]);
		const count = game.messages.size;
		await combat.rollAll();
		await waitFor(() => messagesSince(count).filter((message) => cardState(message)?.initiative).length === 2, { message: "two Initiative cards" });
		for (const combatant of combat.combatants) {
			expect(combatant.initiative, `${combatant.name}'s count`).toBeFinite();
			const card = messagesSince(count).find((message) => cardState(message)?.initiative?.combatant === combatant.id);
			expect(cardOutcome(cardState(card)).result, `${combatant.name}'s card`).toBe(combatant.initiative);
		}
		const [first, second] = combat.turns;
		expect(first.initiative >= second.initiative, "the higher count first").toBeTruthy();
		expect(ui.combat instanceof SpycraftCombatTracker, "the system's tracker").toBeTruthy();
	});

	it("boosting an Initiative card moves the count", async () => {
		const { agentToken, npcToken, agent } = await battlefield();
		const combat = await fight([agentToken, npcToken]);
		const count = game.messages.size;
		await combat.rollInitiative([combatantFor(combat, agentToken).id]);
		const card = await newMessage(count, (message) => cardState(message)?.initiative, "the Initiative card");
		const before = combatantFor(combat, agentToken).initiative;
		const dice = agent.system.actionDice.value;
		await clickCard(card, "[data-check-action=boost]");
		await waitFor(() => combatantFor(combat, agentToken).initiative > before, { message: "the count to rise" });
		expect(agent.system.actionDice.value, "a die spent").toBe(dice - 1);
		expect(combatantFor(combat, agentToken).initiative).toBe(cardOutcome(cardState(game.messages.get(card.id))).result);
	});

	it("starting a fight leaves everyone flat-footed until their turn", async () => {
		const { agentToken, npcToken, agent, npc } = await battlefield();
		const combat = await fight([agentToken, npcToken], [20, 10]);
		await combat.startCombat();
		await waitFor(() => npc.statuses.has("flatFooted"), { message: "the NPC to be flat-footed" });
		await waitFor(() => !agent.statuses.has("flatFooted"), { message: "the agent's turn to end flat-footed" });
		expect(combat.combatant.tokenId).toBe(agentToken.id);
		await combat.nextTurn();
		await waitFor(() => !npc.statuses.has("flatFooted"), { message: "the NPC's turn to end flat-footed" });
		expect(combat.combatant.tokenId).toBe(npcToken.id);
	});

	it("starting a fight pops the tracker out, and ending it closes the window", async () => {
		await game.settings.set(SYSTEM_ID, "combatWindow", {});
		const { agentToken, npcToken } = await battlefield();
		const combat = await fight([agentToken, npcToken], [20, 10]);
		await waitFor(() => !ui.combat.popout?.rendered, { message: "no window before the fight starts" });
		await combat.startCombat();
		const popout = await waitFor(() => ui.combat.popout?.rendered && ui.combat.popout, { message: "the combat window" });
		expect(popout.viewed, "the window shows the fight").toBe(combat);
		await waitFor(() => popout.element.querySelectorAll("li.combatant[data-combatant-id]").length === 2, { message: "both fighters in the window" });
		await combat.delete();
		await waitFor(() => !popout.rendered, { message: "the window to close with the fight" });
		expect(game.settings.get(SYSTEM_ID, "combatWindow").closed, "the fight ending isn't the reader closing it").toBeFalsy();
	});

	it("the tracker's bolt opens Fluid Initiative, and Aim carries into the next round", async () => {
		const { agentToken, npcToken } = await battlefield();
		const combat = await fight([agentToken, npcToken], [20, 10]);
		await combat.startCombat();
		const combatant = combatantFor(combat, agentToken);
		const app = await openFluid(combat, combatant);
		// Aim is a half action at the target (the NPC, targeted by battlefield()): +1 to the count (p356).
		await click(app.element, "[data-action=aim]");
		await waitFor(() => combatant.system.pendingEntries.some((entry) => entry.event === "aim"), { message: "Aim to be pending" });
		await waitFor(() => combatant.system.aimTarget === npcToken.actor.uuid, { message: "aimed at the NPC" });
		expect(combatant.system.spent, "a half action spent").toBe(1);
		// The tracker shows the pending change on the combatant's row.
		await waitFor(() => ui.combat.element?.querySelector(`li.combatant[data-combatant-id="${combatant.id}"] .spycraft-fluid-badge`)?.textContent.includes("+1"),
			{ message: "the tracker's +1 badge" });
		await waitFor(() => app.element.textContent.includes(game.i18n.localize("spycraft.combat.events.aim")), { message: "the window to list Aim" });
		await combat.nextRound();
		await waitFor(() => combatant.initiative === 21, { message: "the count to take the +1" });
		expect(combatant.system.pendingEntries).toHaveLength(0);
		expect(combatant.system.spent, "the round's actions start afresh").toBe(0);
		expect(combat.round).toBe(2);
	});

	it("Aim ends once its target has moved more than 5 ft., however many steps that takes (p356)", async () => {
		const { agentToken, npcToken } = await battlefield();
		const combat = await fight([agentToken, npcToken], [20, 10]);
		await combat.startCombat();
		const combatant = combatantFor(combat, agentToken);
		const app = await openFluid(combat, combatant);
		await click(app.element, "[data-action=aim]");
		await waitFor(() => combatant.system.aimTarget === npcToken.actor.uuid, { message: "aimed at the NPC" });
		const start = canvas.grid.getOffset(npcToken.center);
		const step = (columns) => {
			const point = canvas.grid.getTopLeftPoint({ i: start.i, j: start.j + columns });
			return npcToken.document.move([{ x: point.x, y: point.y }]);
		};
		await step(1);
		await waitFor(() => combatant.system.aimMoved === canvas.grid.distance, { message: "the first step to count" });
		expect(combatant.system.aimTarget, "a 5-ft. step keeps the Aim").toBe(npcToken.actor.uuid);
		await step(2);
		await waitFor(() => combatant.system.aimTarget === "", { message: "a second step to end the Aim" });
	});

	it("Press and Delay from the window", async () => {
		// The pips show with the budget dial above off (M188).
		await withSetting("budgetDial", "warn", async () => {
			const { agentToken, npcToken } = await battlefield();
			const combat = await fight([agentToken, npcToken], [40, 10]);
			await combat.startCombat();
			const combatant = combatantFor(combat, agentToken);
			const app = await openFluid(combat, combatant);
			// Press: 20 off a count of 25 or more, once a round, for a half action more.
			await click(app.element, "[data-action=press]:not([disabled])");
			await waitFor(() => combatant.initiative === 20 && combatant.system.pressed, { message: "Press to take 20" });
			await waitFor(() => app.element.querySelector("[data-action=press]")?.disabled, { message: "Press to grey out" });
			await waitFor(() => app.element.querySelectorAll(".spycraft-fluid__pip").length === 3, { message: "a third half action" });
			// Delay to a lower count; it's still this combatant's turn.
			const delayTo = 18;
			await waitFor(() => app.element.querySelector("[name=delayTo]"), { message: "the Delay field" });
			app.element.querySelector("[name=delayTo]").value = String(delayTo);
			await click(app.element, "[data-action=delay]");
			await waitFor(() => combatant.initiative === delayTo, { message: "Delay to move the count" });
			expect(combatant.system.delayed).toBe(2);
			expect(combat.combatant.id, "still this combatant's turn").toBe(combatant.id);
			await combat.nextRound();
			await waitFor(() => combat.round === 2 && combatant.system.pressed === false, { message: "the round to end" });
		});
	});

	it("a Ready action waits for its trigger and drops the count to it", async () => {
		const { agentToken, npcToken } = await battlefield();
		const combat = await fight([agentToken, npcToken], [20, 10]);
		await combat.startCombat();
		const combatant = combatantFor(combat, agentToken);
		const app = await openFluid(combat, combatant);
		await click(app.element, "[data-action=ready]");
		await waitFor(() => combatant.system.readyRound === 1, { message: "the Ready action" });
		expect(combatant.system.spent, "a full action").toBe(2);
		// The trigger comes on the NPC's count, 10 (p361).
		await combat.nextTurn();
		await waitFor(() => combat.combatant?.tokenId === npcToken.id, { message: "the NPC's turn" });
		await click(app.element, "[data-action=trigger]");
		await waitFor(() => combatant.system.readyAt === 10, { message: "the trigger's count" });
		await combat.nextRound();
		await waitFor(() => combatant.initiative === 10, { message: "the new round to start from the trigger's count" });
		expect(combatant.system.readyAt).toBe(null);
		expect(combatant.system.readyRound).toBe(null);
	});

	it("Regroup takes the round, and only with no conditions", async () => {
		const { agentToken, npcToken, agent } = await battlefield();
		const combat = await fight([agentToken, npcToken], [20, 10]);
		await combat.startCombat();
		const combatant = combatantFor(combat, agentToken);
		await waitFor(() => !agent.statuses.has("flatFooted"), { message: "the agent's turn to start" });
		const app = await openFluid(combat, combatant);
		await addStatus(agent, "sickened");
		await click(app.element, "[data-action=regroup]");
		expect(combatant.system.pendingEntries.some((entry) => entry.event === "regroup"), "refused while sickened").toBe(false);
		await agent.toggleStatusEffect("sickened", { active: false });
		await click(app.element, "[data-action=regroup]");
		const gain = 5 + Math.max(0, agent.system.attributes.int.mod);
		await waitFor(() => combatant.system.pendingEntries.some((entry) => entry.event === "regroup" && entry.value === gain), { message: "Regroup to be pending" });
		expect(combatant.system.spent, "the whole round").toBe(2);
		await combat.nextRound();
		await waitFor(() => combatant.initiative === 20 + gain, { message: "the count to rise" });
	});

	it("the round's end takes reeling off whoever went last, though the order changes", async () => {
		const { agentToken, npcToken, agent } = await battlefield();
		const combat = await fight([agentToken, npcToken], [5, 20]);
		await combat.startCombat();
		await combat.nextTurn();
		await waitFor(() => combat.combatant?.tokenId === agentToken.id, { message: "the agent's turn, last" });
		await addStatus(agent, "reeling");
		// The new counts put the agent first: its turn must still be the one that ends.
		await addFluid(agent, "other", 10, "smoke test", { combatant: combatantFor(combat, agentToken) });
		await addFluid(npcToken.actor, "other", -10, "smoke test", { combatant: combatantFor(combat, npcToken) });
		await combat.nextRound();
		await waitFor(() => combat.round === 2, { message: "the next round" });
		await waitFor(() => !agent.statuses.has("reeling"), { message: "the agent's reeling to end with its turn" });
		expect(combat.turns[0].tokenId, "the agent first now").toBe(agentToken.id);
	});

	it("a surprise round lets only those who won it act", async () => {
		const { agentToken, npcToken, npc } = await battlefield();
		const combat = await fight([agentToken, npcToken], [10, 20]);
		await combat.setFlag(SYSTEM_ID, "surprise", [combatantFor(combat, agentToken).id]);
		await combat.startCombat();
		await waitFor(() => combat.combatant?.tokenId === agentToken.id, { message: "the agent, who won it, to act first" });
		expect(combat.isSurpriseRound).toBe(true);
		// The NPC, first in the order but surprised, never had a turn start, so it's still flat-footed.
		expect(npc.statuses.has("flatFooted"), "the surprised NPC flat-footed").toBe(true);
		await ui.combat.render({ force: true });
		await waitFor(() => ui.combat.element?.querySelector(".encounter-title")?.textContent.includes(game.i18n.localize("spycraft.combat.surpriseRound")),
			{ message: "the tracker to say so" });
		await combat.nextTurn();
		await waitFor(() => combat.round === 2, { message: "the NPC to be passed over into round 2" });
		expect(combat.isSurpriseRound).toBe(false);
	});

	it("a hit ends the target's flat-footedness, and an attack spends a half action", async () => {
		// A standard NPC, which can't answer with a stand off.
		const { agentToken, npcToken, agent, npc, rifle } = await battlefield();
		// In hand already, so drawing it costs nothing here (p358).
		await rifle.update({ "system.ready": "drawn" });
		const combat = await fight([agentToken, npcToken], [20, 10]);
		await combat.startCombat();
		await waitFor(() => npc.statuses.has("flatFooted"), { message: "the NPC flat-footed" });
		const card = await withDice(everyDie(19), () => attackFromSheet(agent, rifle));
		expect(cardOutcome(cardState(card)).success, "a hit").toBe(true);
		await waitFor(() => !npc.statuses.has("flatFooted"), { message: "the hit to end it (p344)" });
		await waitFor(() => combatantFor(combat, agentToken).system.spent === 1, { message: "a Standard Attack's half action" });
	});

	it("a count of 50 or more makes Press come first", async () => {
		const { agentToken, npcToken, agent, rifle } = await battlefield();
		const combat = await fight([agentToken, npcToken], [55, 10]);
		await combat.startCombat();
		const combatant = combatantFor(combat, agentToken);
		await combatant.update({ "system.mustPress": true });
		const count = game.messages.size;
		await rollAttack(agent, { weapon: rifle.id });
		expect(messagesSince(count).some((message) => cardState(message)?.attack), "no attack before the Press").toBe(false);
		const app = await openFluid(combat, combatant);
		await click(app.element, "[data-action=press]:not([disabled])");
		await waitFor(() => !combatant.system.mustPress, { message: "the Press" });
	});

	it("starting a fight with no counts asks to roll them first", async () => {
		const { agentToken, npcToken } = await battlefield();
		const combat = await fight([agentToken, npcToken]);
		const count = game.messages.size;
		// The dialog's default is to roll for them and start.
		await combat.startCombat();
		await waitFor(() => combat.started, { message: "the fight to start" });
		expect(combat.combatants.every((combatant) => Number.isFinite(combatant.initiative)), "everyone with a count").toBe(true);
		expect(messagesSince(count).filter((message) => cardState(message)?.initiative)).toHaveLength(2);
		expect(combat.combatant.id, "the highest count first").toBe(combat.turns[0].id);
	});

	it("one Initiative check for a group of opponents", async () => {
		stage("the agent and two NPCs");
		const agent = await agentWithGear();
		const thugs = [await importFromPack("npcs", "Thug"), await importFromPack("npcs", "Thug")];
		await viewScene([
			{ actor: agent, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
			...thugs.map((actor) => ({ actor, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }))
		]);
		const tokens = canvas.tokens.placeables;
		const combat = await fight(tokens);
		const count = game.messages.size;
		const groups = initiativeGroups(combat, "all");
		expect(groups, "one group of the two NPCs").toHaveLength(1);
		expect(groups[0]).toHaveLength(2);
		await combat.rollGroupInitiative(groups);
		const [a, b] = groups[0];
		await waitFor(() => Number.isFinite(a.initiative) && a.initiative === b.initiative, { message: "one count for both" });
		const cards = messagesSince(count).filter((message) => cardState(message)?.initiative);
		expect(cards, "one card").toHaveLength(1);
		expect(cardState(cards[0]).initiative.group).toHaveLength(2);
	});

	it("a Diversion is a contest that drops the loser's count, once a round", async () => {
		const { agentToken, npcToken } = await battlefield();
		const combat = await fight([agentToken, npcToken], [20, 10]);
		await combat.startCombat();
		const agentCombatant = combatantFor(combat, agentToken);
		const npcCombatant = combatantFor(combat, npcToken);
		const app = await openFluid(combat, agentCombatant);
		const count = game.messages.size;
		await click(app.element, "[data-action=diversion]");
		const contest = await newMessage(count, (message) => flagOf(message, "contest")?.kind === "diversion", "the Diversion card");
		expect(agentCombatant.system.spent, "a half action").toBe(1);
		// The dice stay fixed until each side's check has posted.
		const linked = () => messagesSince(count).filter((message) => cardState(message)?.contest?.message === contest.id).length;
		await withDice(everyDie(19), async () => {
			await clickCard(contest, "[data-contest-action=roll][data-side=a]");
			await waitFor(() => linked() === 1, { message: "the Bluff check" });
		});
		await withDice(everyDie(2), async () => {
			await clickCard(contest, "[data-contest-action=roll][data-side=b]");
			await waitFor(() => linked() === 2, { message: "the Sense Motive check" });
		});
		await clickCard(contest, "[data-contest-action=resolve]");
		await waitFor(() => flagOf(game.messages.get(contest.id), "contest").over, { message: "the Diversion to resolve" });
		await waitFor(() => npcCombatant.system.pendingEntries.some((entry) => entry.event === "diversion" && entry.value <= -2), { message: "the NPC's count to drop" });
		expect(npcCombatant.system.divertedRound).toBe(1);
		// A second Diversion against the same target this round is refused.
		const before = game.messages.size;
		await click(app.element, "[data-action=diversion]");
		expect(messagesSince(before).some((message) => flagOf(message, "contest")), "no second Diversion").toBe(false);
	});

	it("a Joint Action puts its teammates on the leader's count next round", async () => {
		stage("the agent, a friendly NPC and a hostile one");
		const agent = await agentWithGear();
		const friend = await importFromPack("npcs", "Thug");
		const foe = await importFromPack("npcs", "Thug");
		await viewScene([
			{ actor: agent, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
			{ actor: friend, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
			{ actor: foe, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }
		]);
		const [agentToken, friendToken, foeToken] = [agent, friend, foe].map((actor) => tokenOf(actor));
		const combat = await fight([agentToken, friendToken, foeToken], [25, 5, 15]);
		await combat.startCombat();
		const leader = combatantFor(combat, agentToken);
		const member = combatantFor(combat, friendToken);
		const app = await openFluid(combat, leader);
		await click(app.element, "summary");
		app.element.querySelector(`[name=jointMember][value="${member.id}"]`).checked = true;
		const count = game.messages.size;
		// A natural 19 makes DC 10; the dice stay fixed until the check posts.
		await withDice(everyDie(19), async () => {
			await click(app.element, "[data-action=joint]");
			await newMessage(count, (message) => cardState(message)?.jointAction, "the Tactics check");
		});
		await waitFor(() => member.system.jointLeader === leader.id && member.system.jointRound === 2, { message: "the teammate to join" });
		await combat.nextRound();
		await waitFor(() => combat.round === 2, { message: "round 2" });
		const order = combat.turns.map((entry) => entry.id);
		expect(order.indexOf(member.id), "right after the leader").toBe(order.indexOf(leader.id) + 1);
		await combat.nextRound();
		await waitFor(() => combat.round === 3 && !member.system.jointLeader, { message: "the Joint Action to end with its round" });
	});

	it("Refresh heals at the next count unless an attack comes first", async () => {
		const { agentToken, npcToken, agent } = await battlefield();
		await applyDamage(agent, { amounts: [6], types: ["lethal"], ignoreDr: true, silent: true });
		const combat = await fight([agentToken, npcToken], [20, 10]);
		await combat.startCombat();
		const combatant = combatantFor(combat, agentToken);
		await waitFor(() => !agent.statuses.has("flatFooted"), { message: "the agent's turn" });
		const app = await openFluid(combat, combatant);
		await click(app.element, "[data-action=refresh]");
		await waitFor(() => combatant.system.refreshRound === 1, { message: "the Refresh" });
		const count = game.messages.size;
		await combat.nextRound();
		const card = await newMessage(count, (message) => flagOf(message, "refresh"), "the Refresh card");
		const vitality = agent.system.vitality.value;
		await clickCard(card, "[data-refresh-action=vitality]");
		await waitFor(() => agent.system.vitality.value > vitality, { message: "vitality to rise" });
	});

	it("a hit on cover rolls damage the cover saves against (p347)", async () => {
		await setSetting("threatLevel", 10);
		const { agent, npc, rifle } = await battlefield();
		// Trained with the rifle and Dex 16, +6, so a 19 makes 25, the Thug's Defense with total cover's +8 on it.
		await agent.update({ "system.proficiencies": ["rifle"], "system.attributes.dex.base": 16 });
		// Total cover: even a hit has to get through it first.
		const card = await withDice(everyDie(19), () => attackFromSheet(agent, rifle, { cover: 4 }));
		const state = cardState(card);
		expect(state.attack.target.cover).toBe(8);
		// F-029: a hit through total cover says total cover's rule, not that it missed only because of cover.
		const words = (await rendered(card)).innerText;
		expect(words).toContain(loc("spycraft.attack.coverTotalHit"));
		expect(words).not.toContain(loc("spycraft.attack.coverHit"));
		const count = game.messages.size;
		await clickCard(card, "[data-check-action=damage]");
		const damage = await newMessage(count, (message) => flagOf(message, "damage"), "the damage card");
		expect(flagOf(damage, "damage").cover).toEqual({ total: true });
		fillNext({ bonus: -50 });
		await clickCard(damage, "[data-damage-action=cover]");
		await newMessage(count + 1, (message) => message.content.includes(game.i18n.localize("spycraft.damage.coverTitle")), "the cover's report");
		// With a save bonus that low, every shot gets through.
		await waitFor(() => flagOf(game.messages.get(damage.id), "damage").applied.length === 1, { message: "the damage to reach the NPC" });
		expect(npc).toBeTruthy();
	});

	it("a standard NPC saves against a fire hit's stress on its own, after the fire's save (p334–336; F-033)", async () => {
		const thug = await importFromPack("npcs", "Thug");
		// 10 fire and its 10 stress: two saves, the fire's against DC 15, then the stress's against the scene's 20.
		await withDice(everyDie(20), () => applyDamage(thug, { amounts: [10], types: ["fire"], ignoreDr: true, silent: true }));
		await waitFor(() => thug.system.sceneDamage === 20, { message: `the scene's damage at 20: ${thug.system.sceneDamage}` });
		expect(thug.statuses.has("dead"), "alive").toBe(false);
		// The stress's save failed knocks out, not kills.
		const other = await importFromPack("npcs", "Thug");
		await withDice([[20, 20], [1, 20]], () => applyDamage(other, { amounts: [10], types: ["fire"], ignoreDr: true, silent: true }));
		await waitFor(() => other.statuses.has("unconscious") || other.statuses.has("dead"), { message: "the stress's save to fail" });
		expect(other.statuses.has("dead"), "knocked out, not killed").toBe(false);
	});

	it("a standard NPC's Damage save line says the critical failed it, whatever the roll (p334; F-042)", async () => {
		const thug = await importFromPack("npcs", "Thug");
		const before = game.messages.size;
		// A natural 20 makes 10 damage's DC 15 easily, yet the critical's 1 die fails it.
		await withDice(everyDie(20), () => applyDamage(thug, { amounts: [10], types: ["lethal"], ignoreDr: true, criticalDice: 1 }));
		await waitFor(() => thug.statuses.has("dead"), { message: "the critical's failed save" });
		const words = game.i18n.localize("spycraft.damage.damageSaveCriticalLine").split("{critical}")[1].split(")")[0];
		expect(messagesSince(before).some((message) => message.content.includes(words)), words).toBe(true);
	});

	it("a condition gained again lasts the longer of the two times (p342)", async () => {
		const { agentToken, npcToken, agent } = await battlefield();
		const combat = await fight([agentToken, npcToken], [20, 10]);
		await combat.startCombat();
		const stunned = () => agent.effects.filter((effect) => effect.statuses.has("stunned"));
		await addStatus(agent, "stunned", { rounds: 1 });
		const first = stunned()[0].id;
		await addStatus(agent, "stunned", { rounds: 4 });
		expect(stunned(), "one stunned effect").toHaveLength(1);
		expect(stunned()[0].id, "lengthened in place, not taken off and put back").toBe(first);
		expect(effectDuration(stunned()[0]).value, "the longer one").toBe(4);
		await addStatus(agent, "stunned", { rounds: 2 });
		expect(effectDuration(stunned()[0]).value, "a shorter one changes nothing").toBe(4);
	});

	it("dying outside a fight still rolls each round", async () => {
		const agent = await agentWithGear();
		const count = game.messages.size;
		await applyDamage(agent, { amounts: [agent.system.vitality.value + agent.system.wounds.value + 2], types: ["lethal"], ignoreDr: true, silent: true });
		await waitFor(() => agent.statuses.has("dying"), { message: "the agent dying" });
		const card = await newMessage(count, (message) => flagOf(message, "dying"), "the dying card");
		const wounds = agent.system.wounds.value;
		await clickCard(card, "[data-dying-action=roll]");
		await waitFor(() => agent.system.wounds.value !== wounds, { message: "a wound lost, or stabilized at 0" });
	});

	it("a count at 0 or less reels at the end of the round", async () => {
		const { agentToken, npcToken, agent } = await battlefield();
		const combat = await fight([agentToken, npcToken], [5, 3]);
		await combat.startCombat();
		const combatant = combatantFor(combat, agentToken);
		await addFluid(agent, "other", -10, "smoke test", { combatant });
		await combat.nextRound();
		await waitFor(() => agent.statuses.has("reeling"), { message: "the agent to reel" });
		expect(combatant.initiative).toBe(15);
		// The GM gets the round's summary.
		expect(game.messages.contents.some((message) => message.content.includes(game.i18n.format("spycraft.combat.roundEnds", { round: 1 })))).toBeTruthy();
		// Its line gives the round's −10 and reeling's +20, not a net "+10" that reads as a bonus (p326; F-042).
		const said = game.i18n.format("spycraft.combat.roundReelingChange", { change: signed(-10), low: -5, rise: signed(20) });
		expect(game.messages.contents.some((message) => message.content.includes(said)), said).toBe(true);
	});

	it("the static variant ignores fluid modifiers and holds counts to 20 + the bonus", async () => {
		await setSetting("initiativeMode", "static");
		const { agentToken, npcToken, agent } = await battlefield();
		const combat = await fight([agentToken, npcToken], [40, 10]);
		stage("starting the combat");
		await combat.startCombat();
		const combatant = combatantFor(combat, agentToken);
		const app = await openFluid(combat, combatant);
		stage("checking the window");
		expect(app.element.querySelector("[data-action=press]"), "no Press button").toBe(null);
		expect(app.element.querySelector("[data-action=delay]"), "no Delay").toBe(null);
		stage("adding Aim");
		await addFluid(agent, "aim", 1, "", { combatant });
		expect(combatant.system.pendingEntries).toHaveLength(0);
		stage("the next round");
		await combat.nextRound();
		stage("waiting for the count");
		const ceiling = 20 + agent.system.initiative.total;
		await waitFor(() => combatant.initiative === ceiling, { message: `the count to drop to ${ceiling}` });
	});

	it("a Standard Attack from the sheet hits, rolls damage and applies it", async () => {
		// A Threat Level high enough that the hit leaves the Hitman some vitality.
		await setSetting("threatLevel", 10);
		const { agent, npc, rifle } = await battlefield("Hitman");
		const loaded = rifle.system.ammoState.loaded;
		const card = await withDice(everyDie(10), () => attackFromSheet(agent, rifle));
		const state = cardState(card);
		expect(state.attack.action).toBe("standardAttack");
		expect(state.attack.target.uuid).toBe(npc.uuid);
		expect(state.natural).toBe(10);
		expect(state.dc, "the target's Defense").toBe(npc.system.defense.total);
		expect(rifle.system.ammoState.loaded, "one shot fired").toBe(loaded - 1);
		expectClean(await rendered(card), "the attack card");
		await setDc(card, 1);
		const count = game.messages.size;
		await clickCard(card, "[data-check-action=damage]");
		const damageCard = await newMessage(count, (message) => flagOf(message, "damage"), "the damage card");
		const damage = flagOf(damageCard, "damage");
		expect(damage.target).toBe(npc.uuid);
		expect(damage.types).toEqual(["lethal"]);
		const total = damage.hits.reduce((sum, hit) => sum + hit.total, 0);
		expect(total).toBeGreaterThan(0);
		expectClean(await rendered(damageCard), "the damage card");
		const before = npc.system.vitality.value;
		await clickCard(damageCard, "[data-damage-action=apply]");
		await waitFor(() => npc.system.vitality.value === Math.max(before - total, npc.system.vitality.value) && npc.system.vitality.value < before,
			{ message: "the Hitman to lose vitality" });
		expect(before - npc.system.vitality.value, `vitality lost from ${before}`).toBe(total);
		await waitFor(() => flagOf(game.messages.get(damageCard.id), "damage").applied.length === 1, { message: "the card to note who was hit" });
		// The attack card no longer offers damage.
		await waitFor(() => !cardElement(card)?.querySelector("[data-check-action=damage]"), { message: "Roll damage to go" });
	});

	it("damage to a standard NPC makes its Damage save and reports it", async () => {
		const { agent, npc, pistol } = await battlefield("Thug");
		const card = await attackFromSheet(agent, pistol);
		await setDc(card, 1);
		let count = game.messages.size;
		await clickCard(card, "[data-check-action=damage]");
		const damageCard = await newMessage(count, (message) => flagOf(message, "damage"), "the damage card");
		count = game.messages.size;
		await clickCard(damageCard, "[data-damage-action=apply]");
		const report = await newMessage(count, (message) => message.content.includes(game.i18n.format("spycraft.damage.reportTitle", { name: npc.name })), "the damage report");
		expectClean(await rendered(report), "the damage report");
		expect(npc.system.damageKind).toBe("standard");
	});

	it("a threat activated with action dice becomes a critical that costs wounds", async () => {
		const { agent, npc, pistol } = await battlefield("Hitman");
		const card = await withDice(everyDie(20), () => attackFromSheet(agent, pistol));
		await setDc(card, 1);
		const state = cardState(game.messages.get(card.id));
		expect(cardOutcome(state).threat, "a natural 20 threatens").toBeTruthy();
		const dice = agent.system.actionDice.value;
		fillNext({ value: Math.max(1, state.threatCost) });
		await clickCard(card, "[data-check-action=threat]");
		await waitFor(() => cardOutcome(cardState(game.messages.get(card.id))).critical, { message: "the critical" });
		expect(agent.system.actionDice.value).toBe(dice - Math.max(1, state.threatCost));
		const count = game.messages.size;
		await clickCard(card, "[data-check-action=damage]");
		const damageCard = await newMessage(count, (message) => flagOf(message, "damage"), "the damage card");
		expect(flagOf(damageCard, "damage").criticalDice).toBeGreaterThan(0);
		const vitality = npc.system.vitality.value;
		const wounds = npc.system.wounds.value;
		await clickCard(damageCard, "[data-damage-action=apply]");
		await waitFor(() => npc.system.wounds.value < wounds, { message: "the critical to cost wounds" });
		expect(npc.system.vitality.value, "vitality untouched").toBe(vitality);
		// The card records the hit last; the test ends only once it has, or the card is gone before it saves.
		await waitFor(() => flagOf(game.messages.get(damageCard.id), "damage")?.applied?.some((entry) => entry.uuid === npc.uuid), { message: "the card to record the hit" });
	});

	it("Autofire and Burst use the shots they say", async () => {
		const { agent, rifle } = await battlefield();
		expect(rifle.system.fireModes).toEqual(["S", "B", "F"]);
		let loaded = rifle.system.ammoState.loaded;
		const autofire = await attackFromSheet(agent, rifle, { action: "autofire", volleys: 2 });
		const auto = cardState(autofire).attack;
		expect(auto.action).toBe("autofire");
		expect(auto.volleys).toBe(2);
		expect(auto.shots).toBeGreaterThan(2);
		expect(rifle.system.ammoState.loaded).toBe(loaded - auto.shots);
		expect(auto.ammo.left).toBe(rifle.system.ammoState.loaded);
		loaded = rifle.system.ammoState.loaded;
		const burst = await attackFromSheet(agent, rifle, { trick: "burst" });
		const trick = cardState(burst).attack;
		expect(trick.mode).toBe("B");
		expect(trick.shots).toBeGreaterThan(1);
		expect(rifle.system.ammoState.loaded).toBe(loaded - trick.shots);
		expectClean(await rendered(burst), "the burst card");
	});

	it("a two-round burst spends 1 extra shot; a punishing weapon's recoil deals its shooter subdual (F-063)", async () => {
		const { agent } = await battlefield();
		await agent.update({ "system.attributes.str.base": 16 });
		const [kriss, m99] = await giveItems(agent, "weapons", ["TDI KRISS XSMG, .45 ACP", "NORINCO M99, 12.7×107mm Russian"]);
		const loaded = kriss.system.ammoState.loaded;
		const burst = cardState(await attackFromSheet(agent, kriss, { trick: "burst" })).attack;
		expect(burst.trick).toBe("burst");
		expect(burst.twoRound, "the card knows it's a two-round burst").toBe(true);
		expect(burst.shots, "1 shot and 1 more for the burst").toBe(2);
		expect(kriss.system.ammoState.loaded).toBe(loaded - 2);

		const before = agent.system.subdual ?? 0;
		const shot = cardState(await attackFromSheet(agent, m99, {})).attack;
		// Strength 16 (+3): 4 − 3 = 1 subdual a shot.
		await waitFor(() => (agent.system.subdual ?? 0) === before + shot.shots, { message: "the recoil's subdual" });
	});

	it("a minimum range round inside its range deals half damage, at least 1 (MIN; F-063)", async () => {
		const { agent } = await battlefield();
		const [shotgun] = await giveItems(agent, "weapons", ["Benelli M1 Practical, 12 gauge (shot)"]);
		const [frag] = await giveItems(agent, "upgrades", ["Frag-12 High Explosive (HE)"]);
		await frag.update({ "system.weapon": shotgun.id });
		await shotgun.update({ "system.loadedAmmo": frag.id });
		const near = cardState(await attackFromSheet(agent, shotgun, { distance: 5 })).attack;
		expect(near.damage.formula, "halved at 5 ft.").toContain("max(1, floor(");
		const far = cardState(await attackFromSheet(agent, shotgun, { distance: 15 })).attack;
		expect(far.damage.formula, "whole at 15 ft.").not.toContain("max(1, floor(");
	});

	it("the attack dialog shows only the fields its action and trick use", async () => {
		const { agent, rifle } = await battlefield();
		const seen = {};
		const note = (element, key) => {
			// Visible, and enabled so it's submitted, for each field.
			seen[key] = Object.fromEntries(["trick", "volleys", "squares", "armor", "helmet", "finalFrom"].map((name) => {
				const field = element.querySelector(`[name="${name}"]`);
				return [name, Boolean(field && !field.closest("[hidden]") && !field.disabled)];
			}));
		};
		answerDialog((_dialog, element) => {
			seen.surfaces = Boolean(element.querySelector("[name=surfaces]"));
			note(element, "standard");
			change(element.querySelector("[name=trick]"), "calledShot");
			note(element, "calledShot");
			change(element.querySelector("[name=action]"), "autofire");
			note(element, "autofire");
			change(element.querySelector("[name=action]"), "strafe");
			note(element, "strafe");
			change(element.querySelector("[name=action]"), "finalAttack");
			note(element, "finalAttack");
			change(element.querySelector("[name=action]"), "standardAttack");
			change(element.querySelector("[name=trick]"), "none");
		});
		const message = await rollAttack(agent, { weapon: rifle.id });
		const none = { trick: false, volleys: false, squares: false, armor: false, helmet: false, finalFrom: false };
		expect(seen.surfaces, "Bounce's surfaces, for a rifle").toBe(false);
		expect(seen.standard).toEqual({ ...none, trick: true });
		expect(seen.calledShot).toEqual({ ...none, trick: true, armor: true, helmet: true });
		// A trick goes only with a Standard Attack, so its fields go when the action changes.
		expect(seen.autofire).toEqual({ ...none, volleys: true });
		expect(seen.strafe).toEqual({ ...none, squares: true });
		expect(seen.finalAttack).toEqual({ ...none, finalFrom: true });
		const state = cardState(message).attack;
		expect(state.action).toBe("standardAttack");
		expect(state.trick).toBe("none");
	});

	it("a Kick in combat costs 2 from the count, and the dialog and card say so", async () => {
		const { agent, agentToken, npcToken } = await battlefield();
		const combat = await fight([agentToken, npcToken], [20, 10]);
		await combat.startCombat();
		// The dialog shows the cost as the action changes, and the card shows what it came to (Table 5.2).
		const kick = `${loc("spycraft.combat.events.kick")} −2`;
		const shown = {};
		answerDialog((_dialog, element) => {
			const hint = element.querySelector("[data-initiative-cost]");
			shown.before = hint.hidden ? "" : hint.textContent;
			change(element.querySelector("[name=action]"), "kick");
			shown.after = hint.hidden ? "" : hint.textContent;
		});
		const sheet = await renderSheet(agent);
		sheet.changeTab("main", "primary", { force: true });
		const count = game.messages.size;
		await click(sheet.element, "[data-action=\"rollAttack\"]:not([data-item-id] *)");
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(shown.before.includes(kick), "no Kick cost for a Standard Attack").toBe(false);
		expect(shown.after, "the Kick's cost in the dialog").toContain(kick);
		expect(shown.after.startsWith(loc("spycraft.combat.cardLine", { list: "" }).replace(/\.$/, "")), "the dialog's line").toBe(true);
		expect(card.content, "the card's Initiative line").toContain(shown.after);
		const state = cardState(card);
		expect(state.attack.action).toBe("kick");
		expect(state.attack.weapon.id).toBe(null);
		expect(state.attack.fluid.some((entry) => entry.event === "kick")).toBeTruthy();
		const combatant = combatantFor(combat, agentToken);
		await waitFor(() => combatant.system.pendingEntries.some((entry) => entry.event === "kick" && entry.value === -2), { message: "the Kick's −2 to be pending" });
		await waitFor(() => combatant.system.attacked, { message: "the combatant marked as having attacked" });
	});

	it("reloading refills the rifle, and a deleted card gives its shots back", async () => {
		const { agent, rifle } = await battlefield();
		expect(rifle.system.ammoState.tracked, "the rifle counts shots").toBe(true);
		const capacity = rifle.system.ammoState.capacity;
		const card = await attackFromSheet(agent, rifle);
		expect(rifle.system.ammoState.loaded).toBe(capacity - 1);
		await card.delete();
		await waitFor(() => rifle.system.ammoState.loaded === capacity, { message: "the shot to come back" });
		await attackFromSheet(agent, rifle, { action: "autofire", volleys: 1 });
		const left = rifle.system.ammoState.loaded;
		expect(left).toBeLessThan(capacity);
		const reloads = rifle.system.ammoState.reloads;
		const sheet = await renderSheet(agent);
		sheet.changeTab("main", "primary", { force: true });
		const count = game.messages.size;
		await click(sheet.element, `[data-item-id="${rifle.id}"] [data-action=reloadWeapon]`);
		await waitFor(() => rifle.system.ammoState.loaded === capacity, { message: "the rifle to reload" });
		await newMessage(count, (message) => message.content.includes(rifle.name), "the reload note");
		expect(rifle.system.ammoState.reloads, "a magazine taken from the stockpile").toBe(reloads - 1);
		// Reloading a full weapon says so and changes nothing.
		await reloadWeapon(agent, rifle);
		expect(rifle.system.ammoState.reloads).toBe(reloads - 1);
	});

	it("Reload offers ammunition tied to no weapon that fits, and loading it ties it (F-065)", async () => {
		const agent = await makeActor("agent");
		const [pistol, shotgun] = await giveItems(agent, "weapons", ["FN Browning High-Power, 9mm P", "Benelli M1 Practical, 12 gauge (shot)"]);
		const [jhp] = await giveItems(agent, "upgrades", ["Jacketed hollow point (JHP)"]);
		expect(jhp.system.weapon, "tied to no weapon").toBe("");
		// The JHP's form offers the pistol, which it fits, and not the shotgun; untied, it reads as fitting any.
		const sheet = await renderSheet(jhp);
		await setEditMode(sheet, true);
		const choices = [...sheet.element.querySelectorAll("select[name='system.weapon'] option")];
		expect(choices.map((option) => option.value)).toContain(pistol.id);
		expect(choices.map((option) => option.value)).not.toContain(shotgun.id);
		expect(choices[0].textContent.trim()).toBe(loc("spycraft.gear.noWeapon"));
		await sheet.close();

		// The pistol is full, yet Reload asks, offering the JHP; the shotgun's Reload doesn't offer it.
		let offered = [];
		answerDialog((_dialog, element) => {
			const select = element.querySelector("select[name=source]");
			offered = [...select.options].map((option) => option.value);
			change(select, jhp.id);
		});
		await reloadWeapon(agent, pistol);
		expect(offered).toEqual(["", jhp.id]);
		await waitFor(() => pistol.system.loadedAmmo === jhp.id, { message: "the JHP loaded" });
		expect(jhp.system.weapon, "and tied to the pistol").toBe(pistol.id);
		const before = dialogLog.length;
		await shotgun.update({ "system.shots": 0 });
		await reloadWeapon(agent, shotgun);
		expect(dialogLog.length, "the shotgun reloads from its own stockpile without asking").toBe(before);
	});

	it("an attack needing more shots than are loaded is refused", async () => {
		const { agent, rifle } = await battlefield();
		await rifle.update({ "system.shots": 0 });
		const count = game.messages.size;
		fillNext({});
		await rollAttack(agent, { weapon: rifle.id });
		expect(messagesSince(count).some((message) => cardState(message)?.attack)).toBe(false);
	});

	it("conditions toggle on the sheet and change the numbers", async () => {
		const agent = await agentWithGear();
		const sheet = await renderSheet(agent);
		sheet.changeTab("main", "primary", { force: true });
		const str = agent.system.attributes.str.value;
		const defense = agent.system.defense.total;
		await click(sheet.element, "[data-action=toggleCondition][data-condition=fatigued]");
		await waitFor(() => agent.statuses.has("fatigued"), { message: "fatigued to go on" });
		expect(agent.system.attributes.str.value).toBe(str - 2);
		await waitFor(() => sheet.element.querySelector("[data-condition=fatigued]")?.getAttribute("aria-pressed") === "true", { message: "the button to show it" });
		await click(sheet.element, "[data-action=toggleCondition][data-condition=fatigued]");
		await waitFor(() => !agent.statuses.has("fatigued"), { message: "fatigued to come off" });
		expect(agent.system.attributes.str.value).toBe(str);
		// Flat-footed implies vulnerable, which loses the Dex bonus to Defense.
		await click(sheet.element, "[data-action=toggleCondition][data-condition=flatFooted]");
		await waitFor(() => agent.statuses.has("flatFooted"), { message: "flat-footed to go on" });
		expect(agent.system.defense.total, "vulnerable loses the Dex bonus").toBeLessThan(defense);
		await waitFor(() => sheet.element.querySelector("[data-condition=vulnerable]")?.classList.contains("spycraft-condition--implied"), { message: "vulnerable shown as implied" });
		expectClean(sheet.element, "the agent sheet with conditions");
	});

	// The Classic NPC sheet's Combat tab draws the conditions with their search box; the agent and NPC files list only those
	// held, with a window to pick another (templates/actor/agent/modern/rail.hbs, npc/modern/rail.hbs).
	it("the conditions list shows only held ones until searched, and the search survives a toggle", async () => {
		const npc = await makeActor("npc");
		const sheet = await renderSheet(npc);
		sheet.changeTab("combat", "primary", { force: true });
		const shown = () => [...sheet.element.querySelectorAll("li[data-condition-label]:not([hidden]) [data-condition]")].map((button) => button.dataset.condition);
		const search = () => sheet.element.querySelector("input[data-condition-filter]");
		expect(shown(), "no conditions held, so none listed").toEqual([]);
		expect(sheet.element.querySelector(".spycraft-conditions__empty").hidden).toBe(false);
		search().value = "fatig";
		search().dispatchEvent(new Event("input", { bubbles: true }));
		expect(shown()).toEqual(["fatigued"]);
		await click(sheet.element, "[data-action=toggleCondition][data-condition=fatigued]");
		await waitFor(() => sheet.element.querySelector("[data-condition=fatigued]")?.getAttribute("aria-pressed") === "true", { message: "the button to show it" });
		expect(search().value, "the search kept across the re-render").toBe("fatig");
		expect(shown()).toEqual(["fatigued"]);
		const icon = sheet.element.querySelector("[data-condition=fatigued] .spycraft-condition__icon");
		const idle = sheet.element.querySelector("[data-condition=vulnerable] .spycraft-condition__icon");
		expect(getComputedStyle(icon).backgroundColor, "a selected condition's icon changes colour").not.toBe(getComputedStyle(idle).backgroundColor);
		search().value = "zzz";
		search().dispatchEvent(new Event("input", { bubbles: true }));
		expect(shown()).toEqual([]);
		expect(sheet.element.querySelector(".spycraft-conditions__none").hidden).toBe(false);
		search().value = "";
		search().dispatchEvent(new Event("input", { bubbles: true }));
		expect(shown(), "with the search cleared, only the held condition").toEqual(["fatigued"]);
		expect(sheet.element.querySelector(".spycraft-conditions__none").hidden).toBe(true);
		expect(sheet.element.querySelector(".spycraft-conditions__empty").hidden).toBe(true);
	});

	it("conditions implied by another count where the rules check them", async () => {
		const agent = await makeActor("agent");
		const npc = await importFromPack("npcs", "Thug");
		await addStatus(agent, "sleeping");
		expect(agent.statuses.has("blinded"), "sleeping adds no blinded effect of its own").toBe(false);
		expect(hasCondition(agent, "blinded"), "sleeping is blinded").toBe(true);
		expect(hasCondition(agent, "vulnerable"), "sleeping is helpless, so vulnerable").toBe(true);
		await addStatus(npc, "pinned");
		expect(hasCondition(npc, "held"), "pinned is held").toBe(true);
		expect(hasCondition(npc, "blinded")).toBe(false);
		await addStatus(npc, "dying");
		expect(hasCondition(npc, "unconscious"), "dying is unconscious").toBe(true);
	});

	it("a timed condition runs out as the rounds pass", async () => {
		const { agentToken, npcToken, npc } = await battlefield();
		const combat = await fight([agentToken, npcToken], [20, 10]);
		await combat.startCombat();
		await addStatus(npc, "stunned", { rounds: 1 });
		expect(npc.statuses.has("stunned")).toBe(true);
		await combat.nextTurn();
		await combat.nextRound();
		await combat.nextTurn();
		await waitFor(() => !npc.statuses.has("stunned"), { message: "stunned to run out" });
	});

	it("damage reduction, armor-piercing, stress and subdual", async () => {
		await setSetting("threatLevel", 10);
		const brute = await importFromPack("npcs", "Giant Brute");
		expect(brute.system.special).toBe(true);
		expect(brute.system.vitality.value, "enough vitality for the test").toBeGreaterThan(30);
		expect(brute.system.dr).toBe(5);
		let vitality = brute.system.vitality.value;
		await applyDamage(brute, { amounts: [8], types: ["lethal"], reason: "smoke" });
		expect(vitality - brute.system.vitality.value, "DR 5 stops 5 of 8").toBe(3);
		vitality = brute.system.vitality.value;
		await applyDamage(brute, { amounts: [8], types: ["lethal"], ap: 5, reason: "smoke" });
		expect(vitality - brute.system.vitality.value, "AP 5 gets it all through").toBe(8);
		vitality = brute.system.vitality.value;
		await applyDamage(brute, { amounts: [12], types: ["subdual"], reason: "smoke" });
		expect(brute.system.subdual, "DR counts double against subdual").toBe(2);
		expect(brute.system.vitality.value).toBe(vitality);
		await applyDamage(brute, { amounts: [3], types: ["lethal"], reason: "smoke" });
		expect(brute.system.vitality.value, "all stopped").toBe(vitality);
		expect(brute.system.subdual, "bruised for 1 subdual").toBe(3);
	});

	it("a grapple posts a contest both sides roll and the GM resolves", async () => {
		const { agent, npc } = await battlefield("Thug");
		const count = game.messages.size;
		fillNext({ action: "grapple", distance: 5 });
		const sheet = await renderSheet(agent);
		sheet.changeTab("main", "primary", { force: true });
		await click(sheet.element, "[data-action=\"rollAttack\"]:not([data-item-id] *)");
		const contest = await newMessage(count, (message) => flagOf(message, "contest")?.kind === "grapple", "the grapple card");
		await clickCard(contest, "[data-contest-action=roll][data-side=a]");
		await clickCard(contest, "[data-contest-action=roll][data-side=b]");
		await waitFor(() => messagesSince(count).filter((message) => cardState(message)?.contest?.message === contest.id).length === 2, { message: "both grapple checks" });
		await clickCard(contest, "[data-contest-action=resolve]");
		await waitFor(() => flagOf(game.messages.get(contest.id), "contest").over, { message: "the grapple to resolve" });
		const held = npc.statuses.has("held");
		const pushed = agent.statuses.has("flatFooted") || agent.statuses.has("sprawled");
		expect(held || pushed, "the target held, or the grappler pushed back").toBeTruthy();
		if (held) expect(agent.statuses.has("vulnerable"), "the grappler vulnerable").toBe(true);
		expectClean(await rendered(contest), "the grapple card");
	});

	it("a throw's range penalty under a heavy load names the load that shortened it (Table 4.4, p220; F-042)", async () => {
		const { agent, agentToken, npcToken } = await battlefield("Thug");
		const knife = (await agent.createEmbeddedDocuments("Item", [(await fromPack("weapons", "Knife, throwing")).toObject()]))[0];
		// A crate that brings the load to heavy: 15 ft. increments become 5 ft.
		const { capacity, weight } = agent.system.loadout.carrying;
		await agent.createEmbeddedDocuments("Item", [{ name: "Smoke crate", type: "gear", system: { category: "T", weight: Math.ceil((capacity.medium + capacity.heavy) / 2 - weight) } }]);
		await waitFor(() => agent.system.loadout.carrying.load === "heavy", { message: `a heavy load (${agent.system.loadout.carrying.load})` });
		// 10 ft. off: the first increment unloaded, the second under the load.
		await npcToken.document.update({ x: agentToken.document.x + 2 * canvas.grid.size, y: agentToken.document.y });
		await waitFor(() => npcToken.document.x === agentToken.document.x + 2 * canvas.grid.size, { message: "the Thug moved" });
		fillNext({});
		const message = await withDice(everyDie(10), () => rollAttack(agent, { weapon: knife.id }));
		const named = loc("spycraft.attack.rangeLoad", { load: loc("spycraft.loads.heavy"), increment: 5 });
		expect(cardState(message)?.attack, "the attack card").toBeTruthy();
		expect(message.content, named).toContain(named);
	});

	it("a special NPC answers an attack from CQB Range with a stand off", async () => {
		await setSetting("gcActionDice", 3);
		const { agent, npc, pistol } = await battlefield("Hitman");
		const count = game.messages.size;
		fillNext({});
		answerDialog(() => "yes");
		const result = await withDice(everyDie(20), () => rollAttack(agent, { weapon: pistol.id }));
		expect(result ?? null, "the attack is cancelled").toBe(null);
		expect(dialogLog.some((entry) => entry.answered === "yes"), "the offer was accepted").toBe(true);
		const contest = await newMessage(count, (message) => flagOf(message, "contest")?.kind === "standOff", "the stand off card");
		await rendered(contest);
		expect(messagesSince(count).some((message) => cardState(message)?.attack)).toBe(false);
		expect(setting("gcActionDice"), "the GC's die spent").toBe(2);
		expect(flagOf(contest, "contest").sides[1].members[0].uuid).toBe(npc.uuid);
		expectClean(await rendered(contest), "the stand off card");
	});

	it("Cover Fire posts the target's Will save, and the GM applies suppressed", async () => {
		const { agent, npc, rifle } = await battlefield("Thug");
		const loaded = rifle.system.ammoState.loaded;
		const count = game.messages.size;
		fillNext({ action: "coverFire" });
		await withDice(everyDie(1), () => rollAttack(agent, { weapon: rifle.id }));
		expect(rifle.system.ammoState.loaded, "5 shots").toBe(loaded - 5);
		const save = await newMessage(count, (message) => cardState(message)?.save?.consequence?.type === "coverFire", "the Will save");
		expect(cardOutcome(cardState(save)).success).toBe(false);
		await clickCard(save, "[data-check-action=resolve]");
		await waitFor(() => npc.statuses.has("suppressed"), { message: "the Thug to be suppressed" });
		expect(npc.system.conditionEffects.attack, "−4 with attacks").toBe(-4);
	});

	it("Suppressive Fire covers a square, and moving through it suppresses", async () => {
		const { agent, rifle, npcToken } = await battlefield("Thug");
		const count = game.messages.size;
		fillNext({ action: "suppressiveFire" });
		answerDialog(() => "no");
		const attack = rollAttack(agent, { weapon: rifle.id });
		// An empty square two to the right of the Thug.
		const square = { i: canvas.grid.getOffset(npcToken.center).i, j: canvas.grid.getOffset(npcToken.center).j + 2 };
		const prompt = game.i18n.localize("spycraft.attack.pickSquare");
		await waitFor(() => document.querySelector("#notifications")?.textContent.includes(prompt), { message: "the square prompt" });
		const client = canvas.clientCoordinatesFromCanvas(canvas.grid.getCenterPoint(square));
		canvas.app.view.dispatchEvent(new PointerEvent("pointerdown", { clientX: client.x, clientY: client.y, button: 0, bubbles: true }));
		await attack;
		const note = await newMessage(count, (message) => flagOf(message, "suppression"), "the Suppressive Fire note");
		expect(flagOf(note, "suppression").square).toEqual(square);
		// The Thug walks through the square.
		const through = canvas.grid.getTopLeftPoint(square);
		const beyond = canvas.grid.getTopLeftPoint({ i: square.i, j: square.j + 2 });
		await npcToken.document.move([{ x: through.x, y: through.y }, { x: beyond.x, y: beyond.y }]);
		await waitFor(() => canvas.scene.tokens.get(npcToken.id).actor.statuses.has("suppressed"), { message: "the Thug to be suppressed", timeout: 10_000 });
		expect(flagOf(game.messages.get(note.id), "suppression").triggered).toContain(npcToken.id);
	});

	it("a fire burns whoever stands in it as the round moves on", async () => {
		await setSetting("threatLevel", 10);
		const { npc, npcToken } = await battlefield("Hitman");
		const size = canvas.scene.grid.size;
		const square = { x: Math.round(npcToken.document.x / size), y: Math.round(npcToken.document.y / size) };
		let count = game.messages.size;
		answerDialog(() => undefined);
		stage("starting the fire");
		await startFire({ scene: canvas.scene, name: "Smoke fire", squares: [square], damage: 10 });
		await waitFor(() => canvas.scene.regions.some((region) => region.name === "Smoke fire"), { message: "the fire's Region" });
		await newMessage(count, (message) => message.content.includes("Smoke fire"), "the fire's card");
		const vitality = npc.system.vitality.value;
		count = game.messages.size;
		stage("advancing the hazards");
		await advanceHazards(canvas.scene);
		const card = await newMessage(count, (message) => message.content.includes(game.i18n.localize("spycraft.area.roundTitle")), "the round's hazard card");
		expectClean(await rendered(card), "the hazard card");
		expect(npc.system.vitality.value, "the fire burns the Hitman").toBeLessThan(vitality);
	});

	it("the agent sheet's Rest heals vitality, and stress wears off", async () => {
		const agent = await agentWithGear();
		await agent.update({ ...agent.system.healthUpdate("vitality", 1), "system.stress": 3 });
		const sheet = await renderSheet(agent);
		const count = game.messages.size;
		answerDialog((_dialog, element) => {
			element.querySelector("[name=amount]").value = "2";
			element.querySelector("[name=unit]").value = "hour";
		});
		await click(sheet, "[data-action=rest]");
		await newMessage(count, (message) => message.content.includes(game.i18n.format("spycraft.rest.cardTitle", { name: agent.name })), "the rest card");
		// 1 vitality per Career Level each hour of rest (p335); stress below Wisdom goes a point a minute (p341).
		expect(agent.system.vitality.value).toBe(Math.min(agent.system.vitality.max, 1 + 2 * agent.system.careerLevel));
		expect(agent.system.stress).toBe(0);
		expectClean(sheet.element, "the agent sheet after resting");
	});

	it("a burning combatant burns as the round starts and saves to act on their own count", async () => {
		await setSetting("threatLevel", 10);
		const { agentToken, npcToken, agent } = await battlefield("Hitman");
		const combat = await fight([agentToken, npcToken], [10, 20]);
		stage("starting the combat");
		await combat.startCombat();
		await agent.update({ [`flags.${SYSTEM_ID}.hazards`]: { burning: { damage: 2, total: 0, reason: "smoke test" } } });
		await addStatus(agent, "burning");
		const panicSave = (message) => cardState(message)?.save?.reason === game.i18n.localize("spycraft.area.panicReason");
		const vitality = agent.system.vitality.value;
		let count = game.messages.size;
		stage("the next round");
		await combat.nextRound();
		await newMessage(count, (message) => message.content.includes(game.i18n.localize("spycraft.area.roundTitle")), "the round's hazard card");
		expect(agent.system.vitality.value, "the fire burns the agent").toBeLessThan(vitality);
		// The Hitman's count comes first; the agent's Will save waits for theirs.
		expect(combat.combatant.tokenId).toBe(npcToken.id);
		expect(messagesSince(count).some(panicSave), "no save before the agent's count").toBe(false);
		expect(agent.getFlag(SYSTEM_ID, "hazards").burning.panic).toBe(2);
		count = game.messages.size;
		stage("the agent's turn");
		await combat.nextTurn();
		await newMessage(count, panicSave, "the agent's Will save to act");
		expect(agent.getFlag(SYSTEM_ID, "hazards").burning.panic).toBe(0);
	});

	it("the vehicle sheet shows its driver, and vehicle damage breaks it", async () => {
		const agent = await agentWithGear();
		const pick = await fromPack("vehicles", "Car, compact");
		const columns = ["vehicleType", "size", "occupancy", "accelerationTurning", "mph", "defenseSave", "upgrades", "cargo", "rangeFuel", "qualities"];
		const vehicle = await makeActor("vehicle", { name: "Smoke car", system: Object.fromEntries(columns.map((key) => [key, pick.system._source[key]])) });
		expect(vehicle.system.defense).toBeFinite();
		const sheet = await checkSheet(vehicle);
		await sheet._onDropActor(new DragEvent("drop"), agent);
		await waitFor(() => vehicle.system.driver === agent.uuid, { message: "the driver to be set" });
		await waitFor(() => sheet.element.textContent.includes(agent.name), { message: "the sheet to name the driver" });
		expectClean(sheet.element, "the vehicle sheet with a driver");
		// While it moves, the driver's Dex adds to its Defense.
		const { defenseAgainst } = await import("../../module/actions/attack.js");
		const parked = defenseAgainst(vehicle, { attacker: agent });
		await vehicle.update({ "system.moving": true });
		expect(defenseAgainst(vehicle, { attacker: agent })).toBeGreaterThan(parked - 1);
		// A critical hit it fails its saves against rolls on Table 4.72.
		const count = game.messages.size;
		await withDice(everyDie(1), () => applyDamage(vehicle, { amounts: [60], types: ["lethal"], criticalDice: 1, reason: "smoke" }));
		expect(vehicle.system.failedSaves).toBeGreaterThan(0);
		await newMessage(count, (message) => message.content.includes(game.i18n.format("spycraft.damage.reportTitle", { name: vehicle.name })), "the damage report");
		await waitFor(() => Object.values(vehicle.system.harm).some(Boolean) || messagesSince(count).length > 1, { message: "the vehicle damage result" });
		await sheet.render();
		await waitFor(() => sheet.element.querySelector("[data-action=repair]"), { message: "the repair button" });
		expectClean(sheet.element, "the damaged vehicle sheet");
		if (Object.values(vehicle.system.harm).some(Boolean)) {
			await click(sheet.element, "[data-action=repair]:not([disabled])");
			await waitFor(() => !Object.values(vehicle.system.harm).some(Boolean), { message: "the repair" });
		}
		await click(sheet.element, "[data-action=clearDriver]");
		await waitFor(() => vehicle.system.driver === "", { message: "the driver to be cleared" });
	});

	// M185: the attack dialog on M184's pattern. Its read-out reads the targeting readout's estimate, with the Modifier and
	// cover chosen, against the target's Defense; its fold remembers its own state, apart from the skill check's.
	it("the attack dialog's read-out and Advanced fold (M185)", async () => {
		const { agent, rifle } = await battlefield();
		await rifle.update({ "system.ready": "drawn" });
		await setSetting("checkAdvancedOpen", false);
		await setSetting("attackAdvancedOpen", false);
		const formula = (element) => element.querySelector(".spycraft-check-dialog__formula").textContent;
		const bonusOf = (element) => {
			const [, sign, size] = formula(element).match(/([+−]) (\d+)$/) ?? [];
			return sign ? (sign === "−" ? -1 : 1) * Number(size) : null;
		};
		let seen = {};
		answerDialog(async (_dialog, element) => {
			const fold = element.querySelector(".spycraft-check-dialog__advanced");
			seen.closed = !fold.open;
			seen.cost = Boolean(element.querySelector("[data-initiative-cost]"));
			seen.plain = { bonus: bonusOf(element), odds: element.querySelector(".spycraft-check-dialog__odds").textContent };
			change(element.querySelector("[name=unnamed]"), "2");
			seen.unnamed = bonusOf(element);
			change(element.querySelector("[name=cover]"), "2");
			seen.covered = element.querySelector(".spycraft-check-dialog__odds").textContent;
			change(element.querySelector("[name=cover]"), "0");
			fold.open = true;
			await waitFor(() => setting("attackAdvancedOpen") === true, { message: "the attack fold's state saved" });
			seen.check = setting("checkAdvancedOpen");
			seen.final = bonusOf(element);
		});
		const card = await withDice(everyDie(11), () => rollAttack(agent, { weapon: rifle.id }));
		expect(seen.closed, "the fold starts closed").toBe(true);
		expect(seen.cost, "the count's cost line stays above the fold").toBe(true);
		expect(seen.plain.odds).toContain("%");
		expect(seen.unnamed).toBe(seen.plain.bonus + 2);
		expect(seen.covered === seen.plain.odds, "cover moves the odds").toBe(false);
		expect(seen.check, "the skill check's fold state is apart").toBe(false);
		expect(seen.final, "the read-out's bonus is the card's").toBe(cardState(card).bonus);
		seen = null;
		answerDialog((_dialog, element) => {
			seen = element.querySelector(".spycraft-check-dialog__advanced").open;
		});
		await withDice(everyDie(11), () => rollAttack(agent, { weapon: rifle.id }));
		expect(seen, "the next attack opens open").toBe(true);
	});

	// M209: the read-out follows the dialog's Aim, Brace, distance and the rest, as the roll counts them; an action it
	// doesn't add up says it's counted at the roll.
	it("the attack dialog's read-out counts Aim and the distance typed, and says another action counts at the roll (M209)", async () => {
		const { agent, rifle } = await battlefield();
		await rifle.update({ "system.ready": "drawn" });
		const formula = (element) => element.querySelector(".spycraft-check-dialog__formula").textContent;
		const odds = (element) => element.querySelector(".spycraft-check-dialog__odds").textContent;
		const bonusOf = (element) => {
			const [, sign, size] = formula(element).match(/([+−]) (\d+)$/) ?? [];
			return sign ? (sign === "−" ? -1 : 1) * Number(size) : null;
		};
		const seen = {};
		answerDialog((_dialog, element) => {
			const aim = element.querySelector("[name=aim]");
			change(aim, false);
			seen.plain = bonusOf(element);
			change(aim, true);
			seen.aimed = bonusOf(element);
			// Far off: the range penalty comes in (p329).
			change(element.querySelector("[name=distance]"), String(rifle.system.rangeIncrement * 3 || 300));
			seen.far = bonusOf(element);
			// Disarm isn't rolled against Defense as a Standard Attack is (p359).
			change(element.querySelector("[name=action]"), "disarm");
			seen.note = odds(element);
			change(element.querySelector("[name=action]"), "standardAttack");
			seen.back = odds(element);
		});
		const card = await withDice(everyDie(11), () => rollAttack(agent, { weapon: rifle.id }));
		expect(seen.aimed, "Aim's +1").toBe(seen.plain + AIM_BONUS);
		expect(seen.far, "the range penalty").toBeLessThan(seen.aimed);
		expect(seen.far, "the read-out's bonus is the card's").toBe(cardState(card).bonus);
		expect(seen.note).toBe(game.i18n.localize("spycraft.attack.readoutAction"));
		expect(seen.back).toContain("%");
	});

	// ---- Foundry 13 as well as 14 (M211): run this batch on both cores ----

	it("the tracker's row menu, opened with a right click, runs its entry on this core", async () => {
		const { npcToken, agentToken } = await battlefield();
		const combat = await fight([agentToken, npcToken], [20, 10]);
		await ui.combat.render({ force: true });
		const npc = combatantFor(combat, npcToken);
		const row = await waitFor(() => ui.combat.element?.querySelector(`li.combatant[data-combatant-id="${npc.id}"]`), { message: "the Thug's row" });
		const count = game.messages.size;
		row.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: 10, clientY: 10 }));
		const label = loc("spycraft.squad.rollAgain");
		const item = await waitFor(() => [...document.querySelectorAll("#context-menu .context-item")].find((entry) => entry.textContent.trim() === label), { message: "Roll again in the row's menu" });
		item.click();
		await newMessage(count, (message) => cardState(message)?.initiative?.combatant === npc.id, "the Thug's Initiative card from the menu");
	});

	it("a check posted blind is whispered to the GC and hidden from its roller", async () => {
		const { agent } = await battlefield();
		const message = await postCard(agent, "<p>Smoke blind card</p>", { mode: "blind" });
		expect(message.blind, "blind").toBe(true);
		const gms = game.users.filter((user) => user.isGM).map((user) => user.id);
		expect(gms.every((id) => message.whisper.includes(id)), "whispered to every GC").toBe(true);
		const open = await postCard(agent, "<p>Smoke public card</p>", { mode: "public" });
		expect([open.blind, open.whisper.length], "public").toEqual([false, 0]);
	});

	it("an agent reset empties the system's data and its flags", async () => {
		const agent = await agentWithGear();
		await agent.setFlag(SYSTEM_ID, "smokeReset", { kept: true });
		await agent.update({ "system.size": "L" });
		await resetAgent(agent);
		const fresh = agent.system.constructor.cleanData();
		expect(agent.flags[SYSTEM_ID] ?? {}, "the system's flags gone").toEqual({});
		expect(agent.items.size, "no items").toBe(0);
		// The data replaced whole, not merged: what was set by hand is a new agent's again.
		expect(agent._source.system.size, "the size a new agent's").toBe(fresh.size);
	});
});
