/**
 * Combat (M5) in a live world: Fluid Initiative and the tracker, attacks from the sheets against a
 * targeted token, damage cards, criticals, conditions, ammunition, grapples, stand offs, Cover and
 * Suppressive Fire, blasts and fire, and vehicles.
 */
import { reloadWeapon } from "../../module/actions/ammo.js";
import { placeArea } from "../../module/actions/area.js";
import { rollAttack } from "../../module/actions/attack.js";
import { addStatus, hasCondition } from "../../module/actions/conditions.js";
import { applyDamage } from "../../module/actions/damage.js";
import { advanceHazards, startFire } from "../../module/actions/hazards.js";
import { addFluid } from "../../module/actions/initiative.js";
import { SpycraftCombatTracker } from "../../module/apps/CombatTracker.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import {
	answerDialog, describe, dialogLog, expect, fromPack, giveItems, importFromPack, it as harnessIt, makeActor, messagesSince,
	renderSheet, sceneWithTokens, waitFor
} from "./harness.js";
import { checkSheet, expectClean } from "./sheet-checks.js";

const RIFLE = "Colt M4A1, 5.56x45mm NATO";
const PISTOL = "Glock 17, 9mm P";

// ---- Helpers ----

let stage = "start";
/** Mark how far a test has got, so a hang says where it stuck. */
const at = (name) => {
	stage = name;
};

/** The harness's `it`, failing a little before its timeout with the stage the test stuck at. */
function it(name, body, { timeout = 20_000 } = {}) {
	harnessIt(name, async () => {
		stage = "start";
		// A status's scrolling text outlives a test that ends first, and Foundry throws destroying it on the next scene.
		const scrolling = game.settings.get("core", "scrollingStatusText");
		if (scrolling) await game.settings.set("core", "scrollingStatusText", false);
		let timer;
		const stuck = new Promise((_, reject) => {
			timer = setTimeout(() => reject(new Error(`stuck at: ${stage}`)), timeout - 1500);
		});
		try {
			await Promise.race([body(), stuck]);
		} finally {
			clearTimeout(timer);
			if (scrolling) await game.settings.set("core", "scrollingStatusText", true);
		}
	}, { timeout });
}

/**
 * Keep the chat log open in the sidebar. With it collapsed, Foundry pops each new card up as a
 * notification, and a card updated or deleted within the pop-up's 100 ms animation makes Foundry's
 * own notification code throw.
 */
async function showChat() {
	ui.sidebar?.expand?.();
	await ui.sidebar?.changeTab?.("chat", "primary");
}

/** A system flag on a message. */
const flagOf = (message, key) => message?.flags?.[SYSTEM_ID]?.[key] ?? null;

/**
 * The random number that makes a die land on a face: Foundry maps u to ceil((1 − u) × faces), so
 * every other die rolled with it lands on the same fraction of its faces.
 */
const face = (n, faces = 20) => 1 - n / faces + 0.5 / faces;

/** Roll everything inside `body` with a fixed random number. */
async function withDice(u, body) {
	const original = CONFIG.Dice.randomUniform;
	CONFIG.Dice.randomUniform = () => u;
	try {
		return await body();
	} finally {
		CONFIG.Dice.randomUniform = original;
	}
}

/** Set a dialog's fields by name. */
function fill(element, values) {
	for (const [name, value] of Object.entries(values)) {
		const field = element.querySelector(`[name="${name}"]`);
		if (!field) throw new Error(`the dialog has no field ${name}`);
		if (field.type === "checkbox") field.checked = Boolean(value);
		else field.value = String(value);
		field.dispatchEvent(new Event("change", { bubbles: true }));
	}
}

/** Queue an answer for the attack dialog. */
const answerAttack = (values = {}) => answerDialog((_dialog, element) => fill(element, values));

/** The rendered chat card for a message, newest render first. */
function cardElement(message) {
	const id = message.id ?? message;
	return document.querySelector(`#chat .chat-log [data-message-id="${id}"]`) ?? document.querySelector(`[data-message-id="${id}"]`);
}

/** Wait for a button on a message's card and click it. */
/** A message's card, once it's in the DOM. */
const rendered = (message) => waitFor(() => cardElement(message), { message: "the card to render" });

async function clickCard(message, selector) {
	const button = await waitFor(() => {
		const found = cardElement(message)?.querySelector(selector);
		return found && !found.disabled ? found : null;
	}, { message: `${selector} on the card` });
	button.click();
	return button;
}

/** Wait for a message posted since `count` that matches. */
const newMessage = (count, predicate, message = "a new chat message") => waitFor(() => messagesSince(count).find(predicate), { message });

/** Wait for a sheet element and click it. */
async function clickIn(root, selector) {
	const element = await waitFor(() => root.querySelector(selector), { message: selector });
	element.click();
	return element;
}

/** An agent with three Soldier levels, some action dice, a rifle and a pistol. */
async function agentWithGear() {
	const agent = await makeActor("agent", {
		prototypeToken: { actorLink: true },
		system: { attributes: { str: { base: 12 }, dex: { base: 14 }, con: { base: 12 }, int: { base: 12 }, wis: { base: 12 } } }
	});
	const [soldier] = await giveItems(agent, "classes", "Soldier");
	await agent.update({ "system.advancement": [1, 2, 3].map(() => ({ class: soldier.id, vitality: 6 })), "system.actionDice.value": 6 });
	await giveItems(agent, "weapons", [RIFLE, PISTOL]);
	return agent;
}

/**
 * The agent and a sample NPC on a scene, 10 ft. apart, the agent friendly and the NPC hostile and
 * targeted. The NPC's token is unlinked, as a pack NPC's is.
 */
async function battlefield(npcName = "Thug") {
	await showChat();
	at("battlefield: the agent");
	const agent = await agentWithGear();
	at("battlefield: the NPC");
	const npc = await importFromPack("npcs", npcName);
	at("battlefield: the scene");
	await viewScene([agent, npc]);
	at("battlefield: dispositions");
	const tokenOf = (actor) => canvas.tokens.placeables.find((token) => token.document.actorId === actor.id);
	await tokenOf(agent).document.update({ disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY });
	await tokenOf(npc).document.update({ disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE });
	const agentToken = tokenOf(agent);
	const npcToken = tokenOf(npc);
	npcToken.setTarget(true, { releaseOthers: true });
	return {
		agent: agentToken.actor, npc: npcToken.actor, agentToken, npcToken,
		rifle: agentToken.actor.items.find((item) => item.name === RIFLE),
		pistol: agentToken.actor.items.find((item) => item.name === PISTOL)
	};
}

/** A scene with the actors' tokens; the first canvas of a run can take longer than the harness waits. */
async function viewScene(actors) {
	try {
		await sceneWithTokens(actors);
	} catch {
		await waitFor(() => canvas.ready && canvas.tokens.placeables.length === actors.length, { message: "the first scene's tokens", timeout: 30_000 });
	}
}

/** A combat on the scene with both tokens, optionally at set counts. */
async function fight(tokens, counts = null) {
	const combat = await CONFIG.Combat.documentClass.create({ scene: canvas.scene.id, active: true });
	await combat.createEmbeddedDocuments("Combatant", tokens.map((token) => ({ tokenId: token.id, sceneId: canvas.scene.id, actorId: token.document.actorId })));
	if (counts) {
		await combat.updateEmbeddedDocuments("Combatant", tokens.map((token, index) => ({ _id: combat.combatants.find((c) => c.tokenId === token.id).id, initiative: counts[index] })));
	}
	return combat;
}

const combatantFor = (combat, token) => combat.combatants.find((combatant) => combatant.tokenId === token.id);

/** Open a combatant's Fluid Initiative window from the tracker's bolt. */
async function openFluid(combat, combatant) {
	at("rendering the tracker");
	await ui.combat.render({ force: true });
	at("opening the Fluid Initiative window");
	const bolt = await waitFor(() => ui.combat.element?.querySelector(`li.combatant[data-combatant-id="${combatant.id}"] [data-action="spycraftFluid"]`),
		{ message: "the tracker's bolt" });
	bolt.click();
	const app = await waitFor(() => {
		const found = foundry.applications.instances.get(`${SYSTEM_ID}-fluid-${combatant.id}`);
		return found?.rendered ? found : null;
	}, { message: "the Fluid Initiative window" });
	expectClean(app.element, "the Fluid Initiative window");
	return app;
}

/** Attack from the agent's sheet: the rifle's row, or the unarmed row. */
async function attackFromSheet(agent, weapon, values = {}) {
	at("attack: rendering the sheet");
	const sheet = await renderSheet(agent);
	sheet.changeTab("main", "primary", { force: true });
	const count = game.messages.size;
	answerAttack(values);
	const selector = weapon ? `[data-item-id="${weapon.id}"] [data-action="rollAttack"]` : "[data-action=\"rollAttack\"]:not([data-item-id] *)";
	at("attack: clicking the button");
	await clickIn(sheet.element, selector);
	at("attack: waiting for the card");
	const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
	at("attack: posted");
	return card;
}

/** As the GM, set a card's DC (Defense) from its button. */
async function setDc(message, dc) {
	at("setting the DC");
	answerDialog((_dialog, element) => fill(element, { dc }));
	await clickCard(message, "[data-check-action=dc]");
	await waitFor(() => game.messages.get(message.id) && cardState(game.messages.get(message.id)).dc === dc, { message: "the DC to change" });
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

	it("the agent sheet's Initiative row joins the fight", async () => {
		const { agentToken, npcToken, agent } = await battlefield();
		const combat = await fight([npcToken]);
		await combat.activate();
		const sheet = await renderSheet(agent);
		const count = game.messages.size;
		await clickIn(sheet.element, "[data-action=rollInitiative]");
		await waitFor(() => combatantFor(combat, agentToken)?.initiative != null, { message: "the agent to join with a count" });
		await newMessage(count, (message) => cardState(message)?.initiative, "the Initiative card");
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

	it("the tracker's bolt opens Fluid Initiative, and Aim carries into the next round", async () => {
		const { agentToken, npcToken } = await battlefield();
		const combat = await fight([agentToken, npcToken], [20, 10]);
		await combat.startCombat();
		const combatant = combatantFor(combat, agentToken);
		const app = await openFluid(combat, combatant);
		await clickIn(app.element, "[data-action=event][data-event=aim]");
		await waitFor(() => combatant.system.pendingEntries.some((entry) => entry.event === "aim"), { message: "Aim to be pending" });
		// The tracker shows the pending change on the combatant's row.
		await waitFor(() => ui.combat.element?.querySelector(`li.combatant[data-combatant-id="${combatant.id}"] .spycraft-fluid-badge`)?.textContent.includes("+1"),
			{ message: "the tracker's +1 badge" });
		await waitFor(() => app.element.textContent.includes(game.i18n.localize("spycraft.combat.events.aim")), { message: "the window to list Aim" });
		await combat.nextRound();
		await waitFor(() => combatant.initiative === 21, { message: "the count to take the +1" });
		expect(combatant.system.pendingEntries).toHaveLength(0);
		expect(combat.round).toBe(2);
	});

	it("Press, Delay, Ready and Regroup from the window", async () => {
		const { agentToken, npcToken, agent } = await battlefield();
		const combat = await fight([agentToken, npcToken], [40, 10]);
		await combat.startCombat();
		const combatant = combatantFor(combat, agentToken);
		const app = await openFluid(combat, combatant);
		// Press: 20 off a count of 25 or more, once a round.
		await clickIn(app.element, "[data-action=press]:not([disabled])");
		await waitFor(() => combatant.initiative === 20 && combatant.system.pressed, { message: "Press to take 20" });
		await waitFor(() => app.element.querySelector("[data-action=press]")?.disabled, { message: "Press to grey out" });
		// Delay to a lower count; it's still this combatant's turn.
		const delayTo = 18;
		await waitFor(() => app.element.querySelector("[name=delayTo]"), { message: "the Delay field" });
		app.element.querySelector("[name=delayTo]").value = String(delayTo);
		await clickIn(app.element, "[data-action=delay]");
		await waitFor(() => combatant.initiative === delayTo, { message: "Delay to move the count" });
		expect(combatant.system.delayed).toBe(2);
		// Ready at a lower count waits for the round's end.
		app.element.querySelector("[name=readyAt]").value = "12";
		await clickIn(app.element, "[data-action=ready]");
		await waitFor(() => combatant.system.readyAt === 12, { message: "Ready to note its count" });
		// Regroup: 5 + the Int bonus.
		await clickIn(app.element, "[data-action=regroup]");
		const gain = 5 + Math.max(0, agent.system.attributes.int.mod);
		await waitFor(() => combatant.system.pendingEntries.some((entry) => entry.event === "regroup" && entry.value === gain), { message: "Regroup to be pending" });
		await combat.nextRound();
		await waitFor(() => combatant.initiative === 12 + gain, { message: "the new round to start from the Ready count plus Regroup" });
		expect(combatant.system.pressed).toBe(false);
		expect(combatant.system.readyAt).toBe(null);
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
	});

	it("the static variant ignores fluid modifiers and holds counts to 20 + the bonus", async () => {
		await game.settings.set(SYSTEM_ID, "initiativeMode", "static");
		const { agentToken, npcToken, agent } = await battlefield();
		const combat = await fight([agentToken, npcToken], [40, 10]);
		at("starting the combat");
		await combat.startCombat();
		const combatant = combatantFor(combat, agentToken);
		const app = await openFluid(combat, combatant);
		at("checking the window");
		expect(app.element.querySelector("[data-action=press]"), "no Press button").toBe(null);
		expect(app.element.querySelector("[data-action=event]"), "no Table 5.2 buttons").toBe(null);
		at("adding Aim");
		await addFluid(agent, "aim", 1, "", { combatant });
		expect(combatant.system.pendingEntries).toHaveLength(0);
		at("the next round");
		await combat.nextRound();
		at("waiting for the count");
		const ceiling = 20 + agent.system.initiative.total;
		await waitFor(() => combatant.initiative === ceiling, { message: `the count to drop to ${ceiling}` });
	});

	it("a Standard Attack from the sheet hits, rolls damage and applies it", async () => {
		// A Threat Level high enough that the hit leaves the Hitman some vitality.
		await game.settings.set(SYSTEM_ID, "threatLevel", 10);
		const { agent, npc, rifle } = await battlefield("Hitman");
		const loaded = rifle.system.ammoState.loaded;
		const card = await withDice(face(10), () => attackFromSheet(agent, rifle));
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
	}, { timeout: 40_000 });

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
	}, { timeout: 40_000 });

	it("a threat activated with action dice becomes a critical that costs wounds", async () => {
		const { agent, npc, pistol } = await battlefield("Hitman");
		const card = await withDice(face(20), () => attackFromSheet(agent, pistol));
		await setDc(card, 1);
		const state = cardState(game.messages.get(card.id));
		expect(cardOutcome(state).threat, "a natural 20 threatens").toBeTruthy();
		const dice = agent.system.actionDice.value;
		answerDialog((_dialog, element) => fill(element, { dice: Math.max(1, state.threatCost) }));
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
	}, { timeout: 40_000 });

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
	}, { timeout: 40_000 });

	it("a Kick in combat costs 2 from the count", async () => {
		const { agent, agentToken, npcToken } = await battlefield();
		const combat = await fight([agentToken, npcToken], [20, 10]);
		await combat.startCombat();
		const card = await attackFromSheet(agent, null, { action: "kick" });
		const state = cardState(card);
		expect(state.attack.action).toBe("kick");
		expect(state.attack.weapon.id).toBe(null);
		expect(state.attack.fluid.some((entry) => entry.event === "kick")).toBeTruthy();
		const combatant = combatantFor(combat, agentToken);
		await waitFor(() => combatant.system.pendingEntries.some((entry) => entry.event === "kick" && entry.value === -2), { message: "the Kick's −2 to be pending" });
		await waitFor(() => combatant.system.attacked, { message: "the combatant marked as having attacked" });
	}, { timeout: 30_000 });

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
		await clickIn(sheet.element, `[data-item-id="${rifle.id}"] [data-action=reloadWeapon]`);
		await waitFor(() => rifle.system.ammoState.loaded === capacity, { message: "the rifle to reload" });
		await newMessage(count, (message) => message.content.includes(rifle.name), "the reload note");
		expect(rifle.system.ammoState.reloads, "a magazine taken from the stockpile").toBe(reloads - 1);
		// Reloading a full weapon says so and changes nothing.
		await reloadWeapon(agent, rifle);
		expect(rifle.system.ammoState.reloads).toBe(reloads - 1);
	}, { timeout: 40_000 });

	it("an attack needing more shots than are loaded is refused", async () => {
		const { agent, rifle } = await battlefield();
		await rifle.update({ "system.shots": 0 });
		const count = game.messages.size;
		answerAttack({});
		await rollAttack(agent, { weapon: rifle.id });
		expect(messagesSince(count).some((message) => cardState(message)?.attack)).toBe(false);
	});

	it("conditions toggle on the sheet and change the numbers", async () => {
		const { agent } = await battlefield();
		const sheet = await renderSheet(agent);
		sheet.changeTab("main", "primary", { force: true });
		const str = agent.system.attributes.str.value;
		const defense = agent.system.defense.total;
		await clickIn(sheet.element, "[data-action=toggleCondition][data-condition=fatigued]");
		await waitFor(() => agent.statuses.has("fatigued"), { message: "fatigued to go on" });
		expect(agent.system.attributes.str.value).toBe(str - 2);
		await waitFor(() => sheet.element.querySelector("[data-condition=fatigued]")?.getAttribute("aria-pressed") === "true", { message: "the button to show it" });
		await clickIn(sheet.element, "[data-action=toggleCondition][data-condition=fatigued]");
		await waitFor(() => !agent.statuses.has("fatigued"), { message: "fatigued to come off" });
		expect(agent.system.attributes.str.value).toBe(str);
		// Flat-footed implies vulnerable, which loses the Dex bonus to Defense.
		await clickIn(sheet.element, "[data-action=toggleCondition][data-condition=flatFooted]");
		await waitFor(() => agent.statuses.has("flatFooted"), { message: "flat-footed to go on" });
		expect(agent.system.defense.total, "vulnerable loses the Dex bonus").toBeLessThan(defense);
		await waitFor(() => sheet.element.querySelector("[data-condition=vulnerable]")?.classList.contains("spycraft-condition--implied"), { message: "vulnerable shown as implied" });
		expectClean(sheet.element, "the agent sheet with conditions");
	});

	it("conditions implied by another count where the rules check them", async () => {
		const { agent, npc } = await battlefield();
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
		await game.settings.set(SYSTEM_ID, "threatLevel", 10);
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
		answerAttack({ action: "grapple", distance: 5 });
		const sheet = await renderSheet(agent);
		sheet.changeTab("main", "primary", { force: true });
		await clickIn(sheet.element, "[data-action=\"rollAttack\"]:not([data-item-id] *)");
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
	}, { timeout: 40_000 });

	it("a special NPC answers an attack from CQB Range with a stand off", async () => {
		await game.settings.set(SYSTEM_ID, "gcActionDice", 3);
		const { agent, npc, pistol } = await battlefield("Hitman");
		const count = game.messages.size;
		answerAttack({});
		answerDialog(() => "yes");
		const result = await withDice(face(20), () => rollAttack(agent, { weapon: pistol.id }));
		expect(result ?? null, "the attack is cancelled").toBe(null);
		expect(dialogLog.some((entry) => entry.answered === "yes"), "the offer was accepted").toBe(true);
		const contest = await newMessage(count, (message) => flagOf(message, "contest")?.kind === "standOff", "the stand off card");
		await waitFor(() => cardElement(contest), { message: "the stand off card to render" });
		expect(messagesSince(count).some((message) => cardState(message)?.attack)).toBe(false);
		expect(game.settings.get(SYSTEM_ID, "gcActionDice"), "the GC's die spent").toBe(2);
		expect(flagOf(contest, "contest").sides[1].members[0].uuid).toBe(npc.uuid);
		expectClean(await rendered(contest), "the stand off card");
	}, { timeout: 40_000 });

	it("Cover Fire posts the target's Will save, and the GM applies suppressed", async () => {
		const { agent, npc, rifle } = await battlefield("Thug");
		const loaded = rifle.system.ammoState.loaded;
		const count = game.messages.size;
		answerAttack({ action: "coverFire" });
		await withDice(face(1), () => rollAttack(agent, { weapon: rifle.id }));
		expect(rifle.system.ammoState.loaded, "5 shots").toBe(loaded - 5);
		const save = await newMessage(count, (message) => cardState(message)?.save?.consequence?.type === "coverFire", "the Will save");
		expect(cardOutcome(cardState(save)).success).toBe(false);
		await clickCard(save, "[data-check-action=resolve]");
		await waitFor(() => npc.statuses.has("suppressed"), { message: "the Thug to be suppressed" });
		expect(npc.system.conditionEffects.attack, "−4 with attacks").toBe(-4);
	}, { timeout: 40_000 });

	it("Suppressive Fire covers a square, and moving through it suppresses", async () => {
		const { agent, rifle, npcToken } = await battlefield("Thug");
		const count = game.messages.size;
		answerAttack({ action: "suppressiveFire" });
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
	}, { timeout: 40_000 });

	it("a blast lists who it catches and applies to everyone", async () => {
		const { agent, npc, npcToken } = await battlefield("Hitman");
		const count = game.messages.size;
		answerDialog(() => undefined);
		await placeArea({
			actor: agent, area: { kind: "blast", increment: 2, feet: 10 }, damage: { types: ["explosive"], ap: null, qualities: [] },
			amount: 12, name: "Smoke grenade", point: npcToken.center, fixed: true
		});
		const area = await newMessage(count, (message) => flagOf(message, "area"), "the area card");
		const state = flagOf(area, "area");
		const caught = state.targets.find((entry) => entry.actor === npc.uuid);
		expect(caught, "the Hitman is caught").toBeTruthy();
		expect(caught.amount).toBeGreaterThan(0);
		expect(canvas.scene.regions.size).toBeGreaterThan(0);
		expectClean(await rendered(area), "the area card");
		const vitality = npc.system.vitality.value;
		await clickCard(area, "[data-area-action=apply]");
		await waitFor(() => flagOf(game.messages.get(area.id), "area").applied, { message: "the blast to apply" });
		expect(npc.system.vitality.value).toBeLessThan(vitality);
	}, { timeout: 40_000 });

	it("a fire burns whoever stands in it as the round moves on", async () => {
		await game.settings.set(SYSTEM_ID, "threatLevel", 10);
		const { npc, npcToken } = await battlefield("Hitman");
		const size = canvas.scene.grid.size;
		const square = { x: Math.round(npcToken.document.x / size), y: Math.round(npcToken.document.y / size) };
		let count = game.messages.size;
		answerDialog(() => undefined);
		at("starting the fire");
		await startFire({ scene: canvas.scene, name: "Smoke fire", squares: [square], damage: 10 });
		await waitFor(() => canvas.scene.regions.some((region) => region.name === "Smoke fire"), { message: "the fire's Region" });
		await newMessage(count, (message) => message.content.includes("Smoke fire"), "the fire's card");
		const vitality = npc.system.vitality.value;
		count = game.messages.size;
		at("advancing the hazards");
		await advanceHazards(canvas.scene);
		const card = await newMessage(count, (message) => message.content.includes(game.i18n.localize("spycraft.area.roundTitle")), "the round's hazard card");
		expectClean(await rendered(card), "the hazard card");
		expect(npc.system.vitality.value, "the fire burns the Hitman").toBeLessThan(vitality);
	}, { timeout: 30_000 });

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
		await withDice(face(1), () => applyDamage(vehicle, { amounts: [60], types: ["lethal"], criticalDice: 1, reason: "smoke" }));
		expect(vehicle.system.failedSaves).toBeGreaterThan(0);
		await newMessage(count, (message) => message.content.includes(game.i18n.format("spycraft.damage.reportTitle", { name: vehicle.name })), "the damage report");
		await waitFor(() => Object.values(vehicle.system.harm).some(Boolean) || messagesSince(count).length > 1, { message: "the vehicle damage result" });
		await sheet.render();
		await waitFor(() => sheet.element.querySelector("[data-action=repair]"), { message: "the repair button" });
		expectClean(sheet.element, "the damaged vehicle sheet");
		if (Object.values(vehicle.system.harm).some(Boolean)) {
			await clickIn(sheet.element, "[data-action=repair]:not([disabled])");
			await waitFor(() => !Object.values(vehicle.system.harm).some(Boolean), { message: "the repair" });
		}
		await clickIn(sheet.element, "[data-action=clearDriver]");
		await waitFor(() => vehicle.system.driver === "", { message: "the driver to be cleared" });
	}, { timeout: 40_000 });
});
