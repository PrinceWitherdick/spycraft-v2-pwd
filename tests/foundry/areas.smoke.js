/**
 * Area attacks and lasting hazards in a live world: Strafe down a chain of targets, hang time, gas
 * and smoke clouds, a damage card's blast placed with the mouse, the Hazards tool's light, and
 * fires that spread and burn out.
 */
import { AMMO_FLAG } from "../../module/actions/ammo.js";
import { areaShape, blastOrigin, placeArea, snapToZero, tokenCenter } from "../../module/actions/area.js";
import { ringShade, ringsOf, shapeCenter } from "../../module/actions/area-rings.js";
import { trailOf } from "../../module/actions/area-trail.js";
import { addStatus } from "../../module/actions/conditions.js";
import { advanceHazards, hazardsOf, startFire, startGas } from "../../module/actions/hazards.js";
import { cardState } from "../../module/chat/check-card.js";
import { dealDamage } from "../../module/chat/damage-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { strafeHits } from "../../module/rules/combat.js";
import { coneSquares } from "../../module/rules/areas.js";
import { regionShape } from "../../module/foundry-compat.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, dialogLog, expect, importFromPack, it, messagesSince, stage, waitFor } from "./harness.js";
import {
	advanceClock, agentWithGear, attackFromSheet, cardElement, clickCard, everyDie, fight, fillNext, flagOf, loc, newMessage, pause, PISTOL, rendered, RIFLE, setDc,
	setSetting, viewScene, withDice
} from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

// The M203PI with its detachable stock fitted, since an underbarrel launcher fires only mounted or so (p272; M119).
const LAUNCHER = "Colt M203PI, 40mm";
const FRAG = "Grenade, fragmentation (×3)";
const SMOKE = "Grenade, smoke (×5)";

// ---- Helpers ----

/**
 * A scene with a token for each actor at the square given, friendly or hostile, viewed. Returns the
 * canvas tokens in the same order; a pack NPC's token is unlinked, so its actor is the token's.
 * @param {{actor: Actor, x: number, y: number, hostile?: boolean}[]} placements
 */
async function battle(placements) {
	stage("battle: the scene");
	await viewScene(placements.map(({ actor, x, y, hostile }) => ({
		actor, x, y, disposition: hostile ? CONST.TOKEN_DISPOSITIONS.HOSTILE : CONST.TOKEN_DISPOSITIONS.FRIENDLY
	})));
	stage("battle: the tokens");
	// Find each token by its actor and square: the created documents came back out of order in one run.
	const tokenFor = ({ actor, x, y }) => canvas.tokens.placeables.find((token) => token.document.actorId === actor.id
		&& token.document.x === x * 100 && token.document.y === y * 100);
	// Wait for their target arrows too: targeting a token any sooner trips core's arrow animation (helpers.js tokensDrawn).
	return waitFor(() => placements.every((placement) => tokenFor(placement)?.targetArrows) && placements.map(tokenFor),
		{ message: "each token on its square" });
}

/**
 * Move the mouse to a point on the canvas and left-click it, as a user placing a Region would.
 * The Region layer follows pointermove on the stage and confirms on pointerdown.
 * @param {{x: number, y: number}} point In canvas pixels.
 */
async function clickCanvas(point) {
	const view = canvas.app.view;
	const pointer = (type, client, extra = {}) => view.dispatchEvent(new PointerEvent(type, {
		clientX: client.x, clientY: client.y, pointerId: 1, pointerType: "mouse", isPrimary: true, bubbles: true, cancelable: true, button: -1, buttons: 0, ...extra
	}));
	// The mouse starts in the window's corner, where the canvas pans under a placement; bring it to the middle first.
	const rect = view.getBoundingClientRect();
	pointer("pointermove", { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
	await pause(50);
	await canvas.animatePan({ x: point.x, y: point.y, duration: 0 });
	await pause(100);
	let client;
	// A blast's squares are a polygon, kept where they went off as its origin.
	const preview = () => shapeCenter(canvas.regions._placementContext?.shape);
	const near = () => preview() && Math.abs(preview().x - point.x) <= 100 && Math.abs(preview().y - point.y) <= 100;
	// The canvas may still be settling from the pan; move again until the preview is under the pointer.
	for (let attempt = 0; attempt < 10 && (!attempt || !near()); attempt++) {
		client = canvas.clientCoordinatesFromCanvas(point);
		pointer("pointermove", client);
		await pause(100);
	}
	expect(near(), `the preview under the mouse at ${point.x},${point.y} (it's at ${preview()?.x},${preview()?.y}, client ${client?.x},${client?.y})`).toBe(true);
	pointer("pointerdown", client, { button: 0, buttons: 1 });
	await pause(50);
	pointer("pointerup", client, { button: 0 });
}

/** Wait for a Region placement to start, then place it at the point with the mouse. */
async function placeWithMouse(point) {
	stage("placing: waiting for the preview");
	await waitFor(() => canvas.regions._placementContext, { message: "the Region to follow the mouse" });
	stage("placing: clicking the canvas");
	await clickCanvas(point);
	await waitFor(() => !canvas.regions._placementContext, { message: "the placement to finish" });
}

/** The system's hazard state on a Region or light. */
const hazardOf = (document) => document?.getFlag(SYSTEM_ID, "hazards") ?? null;

/** The scene's gas clouds. */
const clouds = () => canvas.scene.regions.filter((region) => hazardOf(region)?.kind === "gas");

/** The newest hazard card for a round passing, posted since `count`. */
const roundCard = (count) => newMessage(count, (message) => message.content.includes(loc("spycraft.area.roundTitle")), "the round's hazard card");

/** Release a cloud on a token's square, answering the dialog with the values. */
async function releaseGas(token, { name = "Smoke cloud", smoke = true, contagion = null, values = {} } = {}) {
	stage(`releasing ${name}`);
	const count = game.messages.size;
	fillNext(values);
	await startGas({ scene: canvas.scene, name, point: snapToZero(canvas.scene, tokenCenter(token.document), 1), increment: 1, smoke, contagion });
	await waitFor(() => clouds().some((region) => region.name === name), { message: `${name}'s Region` });
	await newMessage(count, (message) => message.content.includes(name), `${name}'s card`);
	return clouds().find((region) => region.name === name);
}

// ---- Tests ----

describe("areas", () => {
	it("Strafe checks once against each target down its chain, and damage goes only to those hit", async () => {
		const agent = await agentWithGear([RIFLE]);
		const near = await importFromPack("npcs", "Thug");
		const far = await importFromPack("npcs", "Thug");
		const [, nearToken, farToken] = await battle([
			{ actor: agent, x: 5, y: 5 }, { actor: near, x: 7, y: 5, hostile: true }, { actor: far, x: 9, y: 5, hostile: true }
		]);
		nearToken.setTarget(true, { releaseOthers: true });
		farToken.setTarget(true, { releaseOthers: false });
		expect(game.user.targets.size, "both Thugs targeted").toBe(2);
		const rifle = agent.items.find((item) => item.name === RIFLE);
		const loaded = rifle.system.ammoState.loaded;
		// The far Thug six squares down the chain, which takes 12 more Defense.
		const card = await withDice(everyDie(17), () => attackFromSheet(agent, rifle, {
			action: "strafe", squares: 6, [`square-${nearToken.id}`]: 1, [`square-${farToken.id}`]: 6
		}));
		const state = cardState(card);
		expect(state.attack.action).toBe("strafe");
		expect(state.attack.volleys, "six squares").toBe(6);
		expect(state.attack.shots, "3 shots a square").toBe(18);
		expect(rifle.system.ammoState.loaded).toBe(loaded - 18);
		expect(state.attack.target, "no single target").toBe(null);
		expect(state.attack.targets.map((entry) => entry.uuid)).toEqual([nearToken.actor.uuid, farToken.actor.uuid]);
		expect(state.attack.targets.map((entry) => entry.square)).toEqual([1, 6]);
		const outcome = cardOutcome(state);
		const lines = strafeHits(outcome.result, state.attack.targets);
		expect(lines[1].dc - lines[0].dc, "2 Defense a square along the chain").toBe(10);
		expect(lines.map((entry) => entry.hit), `result ${outcome.result} against DCs ${lines.map((entry) => entry.dc)}`).toEqual([true, false]);
		expect(state.dc, "the card's DC is the easiest target's").toBe(lines[0].dc);
		const element = await rendered(card);
		expectClean(element, "the Strafe card");
		const line = (key, token, index) => loc(key, { name: token.name, square: lines[index].square, dc: lines[index].dc });
		const good = [...element.querySelectorAll("li.spycraft-outcome--good")].map((item) => item.textContent.trim());
		const bad = [...element.querySelectorAll("li.spycraft-outcome--bad")].map((item) => item.textContent.trim());
		expect(good, "the near Thug hit").toContain(line("spycraft.attack.strafeHit", nearToken, 0));
		expect(bad, "the far Thug missed").toContain(line("spycraft.attack.strafeMiss", farToken, 1));
		expect(good, "one hit in all").toContain(loc("spycraft.attack.hits", { count: 1 }));

		stage("rolling damage");
		const count = game.messages.size;
		await clickCard(card, "[data-check-action=damage]");
		const damageCard = await newMessage(count, (message) => flagOf(message, "damage"), "the damage card");
		// The attack card is marked rolled once every damage card it posts is out (module/actions/attack/damage-roll.js).
		await waitFor(() => cardState(game.messages.get(card.id))?.attack?.damageMessage, { message: "the attack card marked rolled" });
		const damageCards = messagesSince(count).filter((message) => flagOf(message, "damage"));
		expect(damageCards, "one damage card, for the one hit").toHaveLength(1);
		expect(flagOf(damageCard, "damage").target).toBe(nearToken.actor.uuid);
		expect(flagOf(damageCard, "damage").hits).toHaveLength(1);
		const reportCount = game.messages.size;
		await clickCard(damageCard, "[data-damage-action=apply]");
		await waitFor(() => flagOf(game.messages.get(damageCard.id), "damage").applied.length === 1, { message: "the damage to apply" });
		await newMessage(reportCount, (message) => message.content.includes(loc("spycraft.damage.reportTitle", { name: nearToken.actor.name })), "the damage report");
	});

	it("an attack with hang time waits on a note and lands on the attacker's turn when its rounds are up", async () => {
		const agent = await agentWithGear([LAUNCHER]);
		const npc = await importFromPack("npcs", "Thug");
		const [agentToken, npcToken] = await battle([{ actor: agent, x: 5, y: 5 }, { actor: npc, x: 7, y: 5, hostile: true }]);
		npcToken.setTarget(true, { releaseOthers: true });
		const launcher = agent.items.find((item) => item.name === LAUNCHER);
		await launcher.update({ "system.standalone": true });
		const combat = await fight([agentToken, npcToken], [20, 10]);
		await combat.startCombat();
		expect(combat.combatant.tokenId).toBe(agentToken.id);
		const loaded = launcher.system.ammoState.loaded;
		const count = game.messages.size;
		// 100 ft. is the launcher's second 60-ft. increment: 1 round of hang time (Table 4.79).
		const note = await attackFromSheet(agent, launcher, { distance: 100 }, (message) => flagOf(message, "hangTime"));
		const held = flagOf(note, "hangTime");
		expect(held.round, "due next round").toBe(2);
		expect(held.combat).toBe(combat.id);
		expect(held.state.dc, "a square's Defense").toBe(15);
		expect(launcher.system.ammoState.loaded, "the shot goes when fired").toBe(loaded - 1);
		expect(flagOf(note, AMMO_FLAG), "the note keeps the shot").toBeTruthy();
		expect(messagesSince(count).some((message) => cardState(message)?.attack), "no attack card yet").toBe(false);
		expectClean(await rendered(note), "the hang time note");

		stage("the Thug's turn");
		await combat.nextTurn();
		await pause(500);
		expect(messagesSince(count).some((message) => cardState(message)?.attack), "still held on another's turn").toBe(false);
		stage("the next round");
		await combat.nextRound();
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the held attack's card");
		expect(combat.round).toBe(2);
		expect(cardState(card).dc).toBe(15);
		expect(cardState(card).attack.fired, "the card owns the shot now").toBeTruthy();
		await waitFor(() => flagOf(game.messages.get(note.id), "hangTime").rolled, { message: "the note marked rolled" });
		expect(flagOf(game.messages.get(note.id), AMMO_FLAG), "the note gives no shot back").toBe(null);
		expectClean(await rendered(card), "the held attack's card");
		// Another turn doesn't roll it again.
		await combat.nextTurn();
		await pause(500);
		expect(messagesSince(count).filter((message) => cardState(message)?.attack)).toHaveLength(1);
	});

	it("a held attack's note rolls it by hand outside a combat", async () => {
		const agent = await agentWithGear([LAUNCHER]);
		const npc = await importFromPack("npcs", "Thug");
		const [, npcToken] = await battle([{ actor: agent, x: 5, y: 5 }, { actor: npc, x: 7, y: 5, hostile: true }]);
		npcToken.setTarget(true, { releaseOthers: true });
		const launcher = agent.items.find((item) => item.name === LAUNCHER);
		await launcher.update({ "system.standalone": true });
		const count = game.messages.size;
		const note = await attackFromSheet(agent, launcher, { distance: 100 }, (message) => flagOf(message, "hangTime"));
		expect(flagOf(note, "hangTime").round, "no round outside a combat").toBe(null);
		await clickCard(note, "[data-hang-time=roll]");
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(cardState(card).dc).toBe(15);
		await waitFor(() => !cardElement(note)?.querySelector("[data-hang-time=roll]"), { message: "the button to go" });
	});

	it("a grenade launcher fired out of sight uses Int, the square's Defense and a forward observer's cap", async () => {
		const agent = await agentWithGear([LAUNCHER]);
		const npc = await importFromPack("npcs", "Thug");
		const [, npcToken] = await battle([{ actor: agent, x: 5, y: 5 }, { actor: npc, x: 7, y: 5, hostile: true }]);
		npcToken.setTarget(true, { releaseOthers: true });
		const launcher = agent.items.find((item) => item.name === LAUNCHER);
		await launcher.update({ "system.standalone": true });
		// Within the first increment, so no hang time: the card posts at once.
		const card = await attackFromSheet(agent, launcher, { distance: 10, indirect: true, observer: 16 });
		const state = cardState(card);
		expect(state.attribute, "Indirect's key attribute").toBe("int");
		expect(state.cap, "the observer's result caps it").toBe(16);
		expect(state.dc, "the square's Defense").toBe(15);
		expectClean(await rendered(card), "the indirect attack card");
	});

	it("a smoke grenade's cloud covers its target, whose smoke makes them harder to hit", async () => {
		const agent = await agentWithGear([SMOKE, PISTOL]);
		const npc = await importFromPack("npcs", "Thug");
		const [agentToken, npcToken] = await battle([{ actor: agent, x: 5, y: 5 }, { actor: npc, x: 7, y: 5, hostile: true }]);
		npcToken.setTarget(true, { releaseOthers: true });
		const grenade = agent.items.find((item) => item.name === SMOKE);
		const pistol = agent.items.find((item) => item.name === PISTOL);
		const before = cardState(await attackFromSheet(agent, pistol));

		stage("throwing the smoke");
		const card = await attackFromSheet(agent, grenade);
		expect(cardState(card).attack.damage.area.kind).toBe("gas");
		expect(cardState(card).attack.damage.area.smoke).toBe(true);
		await setDc(card, 1);
		fillNext({ density: "dense" });
		const count = game.messages.size;
		await clickCard(card, "[data-area-action=deviate]");
		const cloud = await waitFor(() => clouds()[0], { message: "the cloud's Region" });
		await newMessage(count, (message) => flagOf(message, "hazardCard"), "the cloud's card");
		const gas = hazardOf(cloud);
		expect(gas.smoke).toBe("dense");
		expect(gas.round).toBe(0);
		expect(gas.linger, "2d4 minutes").toBeGreaterThan(1);
		await waitFor(() => npcToken.actor.statuses.has("smokeDense"), { message: "the Thug to be in dense smoke" });
		expect(agentToken.actor.statuses.has("smokeDense"), "the thrower, a square off, is clear of it").toBe(false);
		// Dense smoke between attacker and target adds +4 to Defense, counted once (Table 5.14).
		expect(npcToken.actor.system.conditionEffects.smoke, "+4 Defense through it").toBe(4);
		await waitFor(() => game.messages.get(card.id)?.getFlag(SYSTEM_ID, "deviated"), { message: "the card to note it's placed" });
		await waitFor(() => !cardElement(card)?.querySelector("[data-area-action=deviate]"), { message: "the place button to go" });

		stage("attacking into the smoke");
		const after = cardState(await attackFromSheet(agent, pistol));
		expect(after.dc - before.dc, "the target is 4 harder to hit in dense smoke").toBe(4);
		expect(after.bonus, "and the attack itself is no worse").toBe(before.bonus);
	});

	it("a cloud spreads each round, and breathing its smoke calls for saves unless holding breath or on air", async () => {
		await setSetting("threatLevel", 10);
		const agent = await agentWithGear([]);
		const thug = await importFromPack("npcs", "Thug");
		const masked = await importFromPack("npcs", "Thug");
		const hitman = await importFromPack("npcs", "Hitman");
		const [agentToken, thugToken, maskedToken, hitmanToken] = await battle([
			{ actor: agent, x: 9, y: 5 }, { actor: thug, x: 10, y: 5, hostile: true },
			{ actor: masked, x: 11, y: 5, hostile: true }, { actor: hitman, x: 10, y: 6, hostile: true }
		]);
		await addStatus(agentToken.actor, "holdingBreath");
		await addStatus(maskedToken.actor, "airSupply");
		const cloud = await releaseGas(thugToken, { values: { density: "light", wind: "none" } });
		const size = canvas.scene.grid.size;
		expect(cloud.shapes[0].radius, "half a square at first").toBe(size / 2);
		expect(thugToken.actor.statuses.has("smokeLight"), "Ground Zero is in the smoke").toBe(true);
		for (const token of [agentToken, maskedToken, hitmanToken]) expect(token.actor.statuses.has("smokeLight"), `${token.name} not yet`).toBe(false);
		expect(thugToken.actor.statuses.has("dazed"), "no inhalation on the round it's released").toBe(false);

		stage("round 1");
		let count = game.messages.size;
		await withDice(everyDie(1), () => advanceHazards(canvas.scene));
		const card = await roundCard(count);
		expectClean(await rendered(card), "the round's hazard card");
		expect(hazardOf(clouds()[0]).round).toBe(1);
		expect(clouds()[0].shapes[0].radius, "out to its second increment").toBe(1.5 * size);
		for (const token of [agentToken, thugToken, maskedToken, hitmanToken]) {
			expect(token.actor.statuses.has("smokeLight"), `${token.name} in the smoke (at ${token.document.x},${token.document.y}, ${[...token.actor.statuses]}, cloud ${JSON.stringify(clouds()[0].shapes[0])})`).toBe(true);
		}
		// The Thug breathes it and fails; the Hitman's save is a card; the held breath and the mask need none.
		await waitFor(() => thugToken.actor.statuses.has("dazed"), { message: "the Thug to choke" });
		expect(card.content).toContain(loc("spycraft.area.chokes", { name: thugToken.actor.name }));
		const saves = messagesSince(count).filter((message) => cardState(message)?.save?.consequence?.type === "smoke");
		expect(saves.map((message) => cardState(message).actor), "one save card, the Hitman's").toEqual([hitmanToken.actor.uuid]);
		expect(cardState(saves[0]).dc, "DC 15 at first").toBe(15);
		expect(maskedToken.actor.statuses.has("dazed"), "on air").toBe(false);
		expect(agentToken.actor.statuses.has("dazed"), "holding breath").toBe(false);
		expect(hazardsOf(agentToken.actor).breath.rounds, "a round of breath held").toBe(1);

		stage("resolving the Hitman's save");
		const vitality = hitmanToken.actor.system.vitality.value;
		await clickCard(saves[0], "[data-check-action=resolve]");
		await waitFor(() => hitmanToken.actor.statuses.has("dazed"), { message: "the Hitman to choke" });
		expect(hitmanToken.actor.system.vitality.value, "1d4 lethal").toBeLessThan(vitality);

		stage("rounds 2 and 3");
		count = game.messages.size;
		await withDice(everyDie(1), () => advanceHazards(canvas.scene));
		await roundCard(count);
		const second = messagesSince(count).find((message) => cardState(message)?.save?.consequence?.type === "smoke");
		expect(cardState(second).dc, "1 harder for each earlier save").toBe(16);
		// A quiet round may post no card; the cloud grows all the same.
		await advanceHazards(canvas.scene);
		expect(hazardOf(clouds()[0]).round).toBe(3);
		expect(clouds()[0].shapes[0].radius, "its third increment at round 3").toBe(2.5 * size);
	});

	it("a tear gas cloud exposes each one breathing it once", async () => {
		const agent = await agentWithGear([]);
		const thug = await importFromPack("npcs", "Thug");
		const [agentToken, thugToken] = await battle([{ actor: agent, x: 10, y: 5 }, { actor: thug, x: 10, y: 5, hostile: true }]);
		await addStatus(agentToken.actor, "holdingBreath");
		const cloud = await releaseGas(thugToken, { name: "Tear gas", smoke: false, contagion: "basic.blisterAgent", values: { wind: "none" } });
		expect(hazardOf(cloud).contagion).toBe("basic.blisterAgent");
		expect(hazardOf(cloud).smoke, "no smoke").toBe("");
		const exposed = () => hazardsOf(thugToken.actor).contagions;
		await waitFor(() => exposed().length === 1, { message: "the Thug to be exposed" });
		expect(exposed()[0].contagion).toBe("basic.blisterAgent");
		expect(hazardsOf(agentToken.actor).contagions, "holding breath").toHaveLength(0);
		expect(thugToken.actor.statuses.has("smokeLight") || thugToken.actor.statuses.has("smokeModerate"), "tear gas gives no smoke").toBe(false);

		stage("the next round");
		await advanceHazards(canvas.scene);
		expect(exposed(), "still one exposure").toHaveLength(1);
		expect(exposed()[0].doses, "no second dose from the same cloud").toBe(1);
		await agentToken.actor.toggleStatusEffect("holdingBreath", { active: false });
		await advanceHazards(canvas.scene);
		await waitFor(() => hazardsOf(agentToken.actor).contagions.length === 1, { message: "the agent to breathe it in" });
		expect(hazardOf(clouds()[0]).exposed).toHaveLength(2);
	});

	it("a strong wind blows a cloud away at the next combat round", async () => {
		const agent = await agentWithGear([]);
		const thug = await importFromPack("npcs", "Thug");
		const [agentToken, thugToken] = await battle([{ actor: agent, x: 5, y: 5 }, { actor: thug, x: 7, y: 5, hostile: true }]);
		await releaseGas(thugToken, { values: { density: "moderate", wind: "strong" } });
		expect(thugToken.actor.statuses.has("smokeModerate")).toBe(true);
		const combat = await fight([agentToken, thugToken], [20, 10]);
		await combat.startCombat();
		const count = game.messages.size;
		await combat.nextRound();
		await waitFor(() => !clouds().length, { message: "the cloud to blow away" });
		const card = await roundCard(count);
		expect(card.content).toContain(loc("spycraft.area.gasGone", { name: "Smoke cloud" }));
		await waitFor(() => !thugToken.actor.statuses.has("smokeModerate"), { message: "the smoke to leave the Thug" });
	});

	it("the damage card's Place the blast follows the mouse, lists who it catches, rolls saves and applies", async () => {
		await setSetting("threatLevel", 10);
		const agent = await agentWithGear([FRAG]);
		const hitman = await importFromPack("npcs", "Hitman");
		const bystander = await importFromPack("npcs", "Thug");
		const [agentToken, hitmanToken, bystanderToken] = await battle([
			{ actor: agent, x: 5, y: 5 }, { actor: hitman, x: 7, y: 5, hostile: true }, { actor: bystander, x: 25, y: 5, hostile: true }
		]);
		hitmanToken.setTarget(true, { releaseOthers: true });
		const grenade = agent.items.find((item) => item.name === FRAG);
		const card = await attackFromSheet(agent, grenade);
		expect(cardState(card).attack.damage.area.kind).toBe("blast");
		expect(cardState(card).attack.damage.area.increment, "10 ft.: 2 squares").toBe(2);
		await setDc(card, 1);

		stage("rolling damage");
		let count = game.messages.size;
		// 4d10 all on 5: 20 explosive.
		const damageCard = await withDice(everyDie(5, 10), async () => {
			await clickCard(card, "[data-check-action=damage]");
			return newMessage(count, (message) => flagOf(message, "damage"), "the damage card");
		});
		expect(flagOf(damageCard, "damage").hits[0].total).toBe(20);
		const element = await rendered(damageCard, (found) => found.querySelector("[data-area-action=place]"));
		expect(element.querySelector("[data-damage-action=apply]"), "no applying to the target alone").toBe(null);

		stage("placing the blast");
		count = game.messages.size;
		answerDialog(() => undefined);
		await clickCard(damageCard, "[data-area-action=place]");
		await placeWithMouse(hitmanToken.center);
		const area = await newMessage(count, (message) => flagOf(message, "area"), "the area card");
		expect(dialogLog.some((entry) => entry.title === loc("spycraft.area.placeTitle", { name: flagOf(damageCard, "damage").weapon })), "the blast's options were asked").toBe(true);
		const state = flagOf(area, "area");
		const region = fromUuidSync(state.region);
		expect(region?.parent, "the blast's Region on the scene").toBe(canvas.scene);
		const zero = blastOrigin(region);
		// Ground Zero is the 2 × 2 block nearest the click, so its middle is on a grid corner.
		expect(zero.x % 100, "Ground Zero snapped to the grid").toBe(0);
		// 20 halves to 1 four increments out: a stepped polygon along the grid lines, not a circle, its rings shaded.
		const outline = region.shapes[0];
		expect(outline.type, "the blast follows the squares").toBe("polygon");
		expect(outline.points.every((value) => value % 100 === 0), "every corner on the grid").toBe(true);
		expect(Math.max(...outline.points.filter((_, index) => index % 2 === 0)) - zero.x, "4 increments of 2 squares past Ground Zero").toBe(900);
		expect(region.getFlag(SYSTEM_ID, "rings")).toEqual({ increment: 2, rings: 4, amount: 20 });
		const rings = await waitFor(() => ringsOf(region.object), { message: "the rings drawn" });
		expect(rings.parent, "drawn with the Regions' highlights").toBe(canvas.regions._highlights);
		expect({ x: rings.x, y: rings.y }, "around Ground Zero's middle").toEqual({ x: zero.x, y: zero.y });
		const [shades, ...numbers] = rings.children;
		// Ground Zero's 2 × 2 and 4 rings of 2-square increments: the damage printed in every square, as on the diagrams.
		const squares = shades.geometry.graphicsData.filter((data) => data.fillStyle.visible).length;
		expect(numbers.length, "a number in every square").toBe(squares);
		const middle = numbers.filter((sprite) => Math.abs(sprite.x) < 100 && Math.abs(sprite.y) < 100);
		expect(middle, "Ground Zero's four squares").toHaveLength(4);
		expect(new Set(middle.map((sprite) => sprite.texture)).size, "all printed alike").toBe(1);
		expect(new Set(numbers.map((sprite) => sprite.texture)).size, "20, 10, 5, 2 and 1").toBe(5);
		expect(shades.geometry.graphicsData.some((data) => data.fillStyle.color === ringShade(0, 4)), "Ground Zero's pale shade").toBe(true);
		expect(shades.geometry.graphicsData.some((data) => data.fillStyle.color === ringShade(4, 4)), "the last ring's deep one").toBe(true);
		expect(ringShade(0, 4)).not.toBe(ringShade(4, 4));
		expect(Math.abs(zero.x - hitmanToken.center.x) <= 50 && Math.abs(zero.y - hitmanToken.center.y) <= 50, `where the mouse clicked (${zero.x},${zero.y} for ${hitmanToken.center.x},${hitmanToken.center.y})`).toBe(true);
		const caught = (token) => state.targets.find((entry) => entry.actor === token.actor.uuid);
		expect(caught(hitmanToken)?.ring, "the Hitman at Ground Zero").toBe(0);
		expect(caught(hitmanToken).amount).toBe(20);
		expect(caught(agentToken)?.ring, "the thrower a ring out").toBe(1);
		expect(caught(agentToken).amount, "half a ring out").toBe(10);
		expect(caught(bystanderToken), "the far Thug is out of reach").toBeFalsy();
		const areaElement = await rendered(area);
		expectClean(areaElement, "the area card");
		expect(areaElement.textContent).toContain(hitmanToken.name);
		await waitFor(() => game.messages.get(damageCard.id)?.getFlag(SYSTEM_ID, "areaPlaced"), { message: "the damage card to note the blast is placed" });
		await waitFor(() => !cardElement(damageCard)?.querySelector("[data-area-action=place]"), { message: "Place the blast to go" });

		stage("rolling the saves");
		count = game.messages.size;
		answerDialog(() => undefined);
		await clickCard(area, "[data-area-action=saves]");
		await waitFor(() => flagOf(game.messages.get(area.id), "area").targets.every((entry) => entry.reflex && entry.fortitude), { message: "every save rolled" });
		const saved = flagOf(game.messages.get(area.id), "area");
		// A special character's save that passes with nothing left to do folds into a line on the area card (M152); the
		// rest post a card of their own.
		const reflexCards = messagesSince(count).filter((message) => cardState(message)?.save?.key === "reflex");
		expect(reflexCards.length + saved.targets.filter((entry) => entry.reflex.folded).length, "a Reflex save each").toBe(2);
		for (const entry of saved.targets) {
			const reflexDc = entry.reflex.folded ? entry.reflex.dc : cardState(game.messages.get(entry.reflex.message)).dc;
			expect(reflexDc, `${entry.name}'s Reflex DC is the damage in their ring`).toBe(entry.amount);
			if (!entry.fortitude.folded) expect(cardState(game.messages.get(entry.fortitude.message)).save.consequence.type).toBe("blastStun");
		}
		await waitFor(() => !cardElement(area)?.querySelector("[data-area-action=saves]"), { message: "Roll saves to go" });

		stage("applying");
		const vitality = hitmanToken.actor.system.vitality.value;
		const hitmanReflex = saved.targets.find((entry) => entry.actor === hitmanToken.actor.uuid).reflex;
		const halved = hitmanReflex.folded || cardOutcome(cardState(game.messages.get(hitmanReflex.message))).success === true;
		await clickCard(area, "[data-area-action=apply]");
		await waitFor(() => flagOf(game.messages.get(area.id), "area").applied, { message: "the blast to apply" });
		expect(flagOf(game.messages.get(area.id), "area").targets.every((entry) => entry.applied), "everyone caught took it").toBe(true);
		await waitFor(() => hitmanToken.actor.system.vitality.value < vitality, { message: "the Hitman to lose vitality" });
		expect(vitality - hitmanToken.actor.system.vitality.value, halved ? "half for a Reflex save made" : "the full 20").toBeLessThan(halved ? 11 : 21);
		await waitFor(() => !canvas.scene.regions.has(region.id), { message: "the blast's Region to clear" });
	});

	it("a missed grenade deviates by the dice, and its blast goes off where it lands", async () => {
		await setSetting("threatLevel", 10);
		const agent = await agentWithGear([FRAG]);
		const hitman = await importFromPack("npcs", "Hitman");
		const [agentToken, hitmanToken] = await battle([{ actor: agent, x: 5, y: 5 }, { actor: hitman, x: 7, y: 5, hostile: true }]);
		hitmanToken.setTarget(true, { releaseOthers: true });
		const grenade = agent.items.find((item) => item.name === FRAG);
		const card = await attackFromSheet(agent, grenade);
		await setDc(card, 99);
		expect(cardOutcome(cardState(game.messages.get(card.id))).success).toBe(false);
		const count = game.messages.size;
		answerDialog(() => undefined);
		// 2 squares on the d2, carrying on past the target (1 on the d8), and 4d10 on 5s where it lands.
		const area = await withDice([[2, 2], [1, 8], [5, 10], [5, 10], [5, 10], [5, 10]], async () => {
			await clickCard(card, "[data-area-action=deviate]");
			return newMessage(count, (message) => flagOf(message, "area"), "the area card");
		});
		const state = flagOf(area, "area");
		expect(state.deviation).toEqual({ distance: 2, direction: 1 });
		expect(state.amount).toBe(20);
		expect(state.source).toBe(card.id);
		const zero = blastOrigin(fromUuidSync(state.region));
		// Two squares on from the Hitman's, in the 2 × 2 block nearest there.
		expect({ x: zero.x, y: zero.y }).toEqual({ x: 1000, y: 600 });
		const ringOf = (token) => state.targets.find((entry) => entry.actor === token.actor.uuid);
		expect(ringOf(hitmanToken)?.amount, "the Hitman a ring out").toBe(10);
		expect(ringOf(agentToken)?.amount, "the thrower two rings out").toBe(5);
		const element = await rendered(area);
		expectClean(element, "the deviated area card");
		expect(element.textContent).toContain(loc("spycraft.area.deviated", state.deviation));
		await waitFor(() => game.messages.get(card.id).getFlag(SYSTEM_ID, "deviated"), { message: "the attack card marked deviated" });
		await waitFor(() => !cardElement(card)?.querySelector("[data-area-action=deviate]"), { message: "the Deviate button to go" });

		// The book's diagrams: a blast with a deviation offers both. With no import and no rulebook a click only says so;
		// with a picture (a stand-in) it opens the viewer.
		const { setBookArtForTests } = await import("../../module/importer/book-art.js");
		const { forgetBookText } = await import("../../module/importer/book-text.js");
		const { SYSTEM_PATH } = await import("../../module/system-id.js");
		const buttons = [...(await rendered(area)).querySelectorAll("button[data-book-art]")];
		expect(buttons.map((button) => button.dataset.bookArt), "the diagram buttons").toEqual(["diagram.blast", "diagram.deviation"]);
		const { ImagePopout } = foundry.applications.apps;
		const viewers = () => [...foundry.applications.instances.values()].filter((app) => app instanceof ImagePopout && app.rendered);
		const notices = [];
		const info = ui.notifications.info;
		ui.notifications.info = (message, options) => {
			notices.push(message);
			return info.call(ui.notifications, message, options);
		};
		const rulebook = game.settings.get(SYSTEM_ID, "rulebookPdf");
		try {
			await game.settings.set(SYSTEM_ID, "rulebookPdf", "");
			forgetBookText();
			(await rendered(area)).querySelector("button[data-book-art='diagram.deviation']").click();
			await waitFor(() => notices.includes(loc("spycraft.bookArt.notImported")), { message: "the notice that there's no picture" });
			expect(viewers().length, "no viewer opened").toBe(0);
			const art = `${SYSTEM_PATH}/assets/icons/macros/test-only.svg`;
			await setBookArtForTests({ "diagram.deviation": art });
			(await rendered(area)).querySelector("button[data-book-art='diagram.deviation']").click();
			const viewer = await waitFor(() => viewers()[0], { message: "the diagram's viewer" });
			expect(viewer.options.src).toBe(art);
			expect(viewer.title).toBe(loc("spycraft.bookArt.diagrams.deviation"));
			await viewer.close({ animate: false });
		} finally {
			ui.notifications.info = info;
			await game.settings.set(SYSTEM_ID, "rulebookPdf", rulebook);
			forgetBookText();
		}
	});

	it("a grenade thrown at a square is aimed on the map first; a miss deviates from there and leaves a trail", async () => {
		await setSetting("threatLevel", 10);
		const agent = await agentWithGear([FRAG]);
		const hitman = await importFromPack("npcs", "Hitman");
		const [agentToken, hitmanToken] = await battle([{ actor: agent, x: 5, y: 5 }, { actor: hitman, x: 9, y: 5, hostile: true }]);
		for (const token of [...game.user.targets]) token.setTarget(false, { releaseOthers: false });
		const grenade = agent.items.find((item) => item.name === FRAG);

		stage("aiming");
		let shown = null;
		Hooks.once("renderDialogV2", (dialog) => {
			const element = dialog.element;
			shown = { distance: element.querySelector("[name=distance]")?.value, hint: element.querySelector(".hint")?.textContent ?? "" };
		});
		const pending = attackFromSheet(agent, grenade);
		// The rings that follow the mouse are the blast's farthest reach: 4d10 at most is 40, which halves to 1 five
		// increments out.
		const placing = await waitFor(() => canvas.regions._placementContext, { message: "the aim to follow the mouse" });
		expect(placing.preview.document.getFlag(SYSTEM_ID, "rings"), "the farthest reach").toEqual({ increment: 2, rings: 5, amount: null });
		expect(ringsOf(placing.preview)?.children.length, "no numbers before the damage is rolled").toBe(1);
		expect(placing.shape.type, "squares, not a circle").toBe("polygon");
		await placeWithMouse(hitmanToken.center);
		const card = await pending;
		const state = cardState(card);
		const aim = state.attack.aim;
		expect(aim?.scene).toBe(canvas.scene.id);
		expect(Math.hypot(aim.x - hitmanToken.center.x, aim.y - hitmanToken.center.y) <= 100, "aimed where the mouse clicked").toBe(true);
		expect(state.attack.target, "no one targeted").toBe(null);
		expect(state.dc, "a square's Defense").toBe(15);
		const feet = Math.round(canvas.grid.measurePath([agentToken.center, aim]).distance);
		expect(Number(shown?.distance), "the dialog's distance is to the spot aimed at").toBe(feet);
		expect(shown.hint).toContain(loc("spycraft.attack.aimedAt", { feet }));

		stage("missing");
		await setDc(card, 99);
		const count = game.messages.size;
		answerDialog(() => undefined);
		// 2 squares on the d2, carrying on past the spot (1 on the d8), and 4d10 on 5s where it lands; no square to pick.
		const area = await withDice([[2, 2], [1, 8], [5, 10], [5, 10], [5, 10], [5, 10]], async () => {
			await clickCard(card, "[data-area-action=deviate]");
			return newMessage(count, (message) => flagOf(message, "area"), "the area card");
		});
		expect(canvas.regions._placementContext, "nothing asked of the mouse").toBeFalsy();
		const region = fromUuidSync(flagOf(area, "area").region);
		const zero = blastOrigin(region);
		expect(zero.x - aim.x, `two squares east of the spot (${zero.x} from ${aim.x})`).toBeGreaterThan(100);
		expect(Math.abs(zero.y - aim.y)).toBeLessThan(100);
		expect(region.getFlag(SYSTEM_ID, "aimed"), "the Region keeps where it was aimed").toEqual({ x: aim.x, y: aim.y });
		await waitFor(() => trailOf(region.id), { message: "the trail drawn" });
		await region.delete();
		await waitFor(() => !trailOf(region.id), { message: "the trail to go with its Region" });
	});

	it("a hit thrown at a square goes off where it was aimed, with no square to pick", async () => {
		await setSetting("threatLevel", 10);
		const agent = await agentWithGear([FRAG]);
		const hitman = await importFromPack("npcs", "Hitman");
		const [, hitmanToken] = await battle([{ actor: agent, x: 5, y: 5 }, { actor: hitman, x: 9, y: 5, hostile: true }]);
		for (const token of [...game.user.targets]) token.setTarget(false, { releaseOthers: false });
		const grenade = agent.items.find((item) => item.name === FRAG);
		const pending = attackFromSheet(agent, grenade);
		await placeWithMouse(hitmanToken.center);
		const card = await pending;
		const aim = cardState(card).attack.aim;
		await setDc(card, 1);
		let count = game.messages.size;
		const damageCard = await withDice(everyDie(5, 10), async () => {
			await clickCard(card, "[data-check-action=damage]");
			return newMessage(count, (message) => flagOf(message, "damage"), "the damage card");
		});
		expect(flagOf(damageCard, "damage").aim).toEqual(aim);
		await rendered(damageCard, (found) => found.querySelector("[data-area-action=place]"));
		count = game.messages.size;
		answerDialog(() => undefined);
		await clickCard(damageCard, "[data-area-action=place]");
		const area = await newMessage(count, (message) => flagOf(message, "area"), "the area card");
		expect(canvas.regions._placementContext, "nothing asked of the mouse").toBeFalsy();
		const region = fromUuidSync(flagOf(area, "area").region);
		const zero = blastOrigin(region);
		expect({ x: zero.x, y: zero.y }, "Ground Zero on the spot aimed at").toEqual(snapToZero(canvas.scene, aim, 2));
		expect(region.getFlag(SYSTEM_ID, "aimed"), "no trail for a hit").toBeFalsy();
		expect(flagOf(area, "area").targets.find((entry) => entry.actor === hitmanToken.actor.uuid)?.ring, "the Hitman at Ground Zero").toBe(0);
	});

	it("a contagion from a damage card's Expose waits out its onset on the game clock, then calls for saves", async () => {
		await setSetting("threatLevel", 10);
		const thug = await importFromPack("npcs", "Thug");
		const hitman = await importFromPack("npcs", "Hitman");
		const [thugToken, hitmanToken] = await battle([{ actor: thug, x: 6, y: 6, hostile: true }, { actor: hitman, x: 8, y: 6, hostile: true }]);
		thugToken.control({ releaseOthers: true });
		hitmanToken.control({ releaseOthers: false });
		const damageCard = await dealDamage({ formula: "1", type: "contagion", hits: 1 });
		let count = game.messages.size;
		fillNext({ contagion: "basic.blisterAgent" });
		// The onset's 3d4 rounds all on 1s: 3 rounds, 18 seconds.
		await withDice(everyDie(1), async () => {
			await clickCard(damageCard, "[data-area-action=expose]");
			await newMessage(count, (message) => message.content.includes(loc("spycraft.area.exposedTo", {
				name: hitmanToken.actor.name, contagion: loc("spycraft.area.contagionGrade", { name: loc("spycraft.area.contagions.blisterAgent"), grade: loc("spycraft.area.contagionGroups.basic") })
			})), "the exposure card");
		});
		const running = (token) => hazardsOf(token.actor).contagions[0];
		for (const token of [thugToken, hitmanToken]) {
			expect(running(token)?.contagion, `${token.name} exposed`).toBe("basic.blisterAgent");
			expect(running(token).due - game.time.worldTime, "due in 3 rounds").toBe(18);
		}

		stage("before the onset");
		count = game.messages.size;
		await advanceClock(12);
		await pause(500);
		expect(running(thugToken).stage, "nothing yet").toBe("primary");
		expect(messagesSince(count).some((message) => cardState(message)?.save), "no save yet").toBe(false);

		stage("the onset passes");
		await withDice(everyDie(1), async () => {
			await advanceClock(12);
			await waitFor(() => running(thugToken).stage === "secondary" && running(hitmanToken).pending, { message: "the saves to be rolled" });
		});
		expect(running(thugToken).saves).toBe(1);
		await waitFor(() => thugToken.actor.statuses.has("deafened"), { message: "the Thug deafened by the primary phase" });
		const save = game.messages.get(running(hitmanToken).pending);
		expect(cardState(save).save.key).toBe("fortitude");
		expect(cardState(save).dc, "the primary phase's DC").toBe(12);
		expect(cardOutcome(cardState(save)).success).toBe(false);
		await clickCard(save, "[data-check-action=resolve]");
		await waitFor(() => running(hitmanToken)?.stage === "secondary", { message: "the Hitman's contagion to move on" });
		await waitFor(() => hitmanToken.actor.statuses.has("deafened"), { message: "the Hitman deafened" });
	});

	it("where clouds overlap, only the densest smoke counts", async () => {
		const agent = await agentWithGear([]);
		const thug = await importFromPack("npcs", "Thug");
		const [, thugToken] = await battle([{ actor: agent, x: 3, y: 3 }, { actor: thug, x: 10, y: 5, hostile: true }]);
		await releaseGas(thugToken, { name: "Thin smoke", values: { density: "light", wind: "none" } });
		expect(thugToken.actor.statuses.has("smokeLight")).toBe(true);
		await releaseGas(thugToken, { name: "Thick smoke", values: { density: "dense", wind: "none" } });
		const statuses = () => ["smokeLight", "smokeModerate", "smokeDense"].filter((id) => thugToken.actor.statuses.has(id));
		expect(statuses(), "dense smoke over light").toEqual(["smokeDense"]);
		expect(thugToken.actor.system.conditionEffects.smoke, "+4, not +5").toBe(4);
		await advanceHazards(canvas.scene);
		expect(statuses(), "still only the dense after a round").toEqual(["smokeDense"]);
		expect(thugToken.actor.system.conditionEffects.smoke).toBe(4);
	});

	it("the Hazards tool lights an area where the mouse clicks, and it burns out", async () => {
		const agent = await agentWithGear([]);
		await battle([{ actor: agent, x: 5, y: 5 }]);
		await ui.controls.render({ control: "tokens", force: true });
		const button = await waitFor(() => document.querySelector("#scene-controls [data-tool=spycraftHazards]"), { message: "the Hazards tool" });
		fillNext({ kind: "light", name: "Smoke flare", feet: 30, rounds: 2 });
		const count = game.messages.size;
		button.click();
		const point = { x: 1250, y: 850 };
		await placeWithMouse(point);
		const light = await waitFor(() => canvas.scene.lights.find((document) => hazardOf(document)?.kind === "light"), { message: "the light" });
		expect(Math.abs(light.x - point.x) <= 50 && Math.abs(light.y - point.y) <= 50, `the light at ${light.x},${light.y}, where clicked`).toBe(true);
		expect(light.config.bright).toBe(30);
		expect(hazardOf(light).rounds).toBe(2);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.area.lit", { name: "Smoke flare", feet: 30, rounds: 2 })), "the light's card");
		await advanceHazards(canvas.scene);
		expect(hazardOf(canvas.scene.lights.get(light.id)).rounds).toBe(1);
		const before = game.messages.size;
		await advanceHazards(canvas.scene);
		await waitFor(() => !canvas.scene.lights.has(light.id), { message: "the light to burn out" });
		const card = await roundCard(before);
		expect(card.content).toContain(loc("spycraft.area.lightOut", { name: "Smoke flare" }));
	});

	it("a fire that fails its save spreads, grows and sets alight whoever it reaches", async () => {
		const agent = await agentWithGear([]);
		const thug = await importFromPack("npcs", "Thug");
		const [, thugToken] = await battle([{ actor: agent, x: 5, y: 5 }, { actor: thug, x: 10, y: 4, hostile: true }]);
		// Tinder all round: its Damage save can't succeed.
		fillNext({ saveBonus: -30 });
		await startFire({ scene: canvas.scene, name: "Smoke blaze", squares: [{ x: 10, y: 5 }], damage: 10 });
		const fire = await waitFor(() => canvas.scene.regions.find((region) => region.name === "Smoke blaze"), { message: "the fire's Region" });
		expect(hazardOf(fire).saveBonus).toBe(-30);
		expect(thugToken.actor.statuses.has("burning"), "not in the fire yet").toBe(false);
		const count = game.messages.size;
		// Every die a 1: the save fails badly, it spreads up (1 on the d8) and grows by 1.
		await withDice(everyDie(1), () => advanceHazards(canvas.scene));
		const card = await roundCard(count);
		const state = hazardOf(canvas.scene.regions.get(fire.id));
		expect(state.squares.length, "spread to more squares").toBeGreaterThan(1);
		expect(state.squares.some((square) => square.x === 10 && square.y === 4), "up into the Thug's square").toBe(true);
		expect(canvas.scene.regions.get(fire.id).shapes, "a shape a square").toHaveLength(state.squares.length);
		expect(state.damage, "grown by the d6").toBe(11);
		expect(card.content).toContain(loc("spycraft.area.fireSpreads", { name: "Smoke blaze", squares: state.squares.length - 1, damage: 11 }));
		expect(card.content).toContain(loc("spycraft.area.burns", { name: thugToken.actor.name, damage: 11 }));
		await waitFor(() => thugToken.actor.statuses.has("burning"), { message: "the Thug to catch fire" });
		expect(hazardsOf(thugToken.actor).burning.damage).toBe(11);
		expectClean(await rendered(card), "the fire's round card");
		// The GM tends the fire and the burning Thug from the card.
		const element = await rendered(card);
		expect(element.querySelectorAll("[data-hazard-action=tend]").length, "a Tend button for the fire and for the Thug").toBe(2);
		stage("tending the fire");
		fillNext({ method: "extinguisher", times: 1 });
		// 2d6 on 3s: 6 off.
		await withDice(everyDie(3, 6), async () => {
			await clickCard(card, `[data-hazard-action=tend][data-uuid="${fire.uuid}"]`);
			await waitFor(() => hazardOf(canvas.scene.regions.get(fire.id))?.damage === 5, { message: "the extinguisher to take 6 off" });
		});
		stage("tending the Thug");
		fillNext({ method: "roll", times: 1 });
		await clickCard(card, `[data-hazard-action=tend][data-uuid="${thugToken.actor.uuid}"]`);
		await waitFor(() => hazardsOf(thugToken.actor).burning?.damage === 5, { message: "rolling to halve the Thug's fire" });
		expect(thugToken.actor.statuses.has("burning"), "still alight at 5").toBe(true);
		fillNext({ method: "roll", times: 3 });
		await clickCard(card, `[data-hazard-action=tend][data-uuid="${thugToken.actor.uuid}"]`);
		await waitFor(() => !thugToken.actor.statuses.has("burning"), { message: "the Thug put out" });
		expect(hazardsOf(thugToken.actor).burning).toBe(null);
	});

	it("a fire that saves well burns down and goes out, from a hazard card's Next round", async () => {
		const agent = await agentWithGear([]);
		await battle([{ actor: agent, x: 5, y: 5 }]);
		fillNext({ saveBonus: 50 });
		let count = game.messages.size;
		await startFire({ scene: canvas.scene, name: "Smoke embers", squares: [{ x: 12, y: 8 }], damage: 1 });
		const fire = await waitFor(() => canvas.scene.regions.find((region) => region.name === "Smoke embers"), { message: "the fire's Region" });
		const started = await newMessage(count, (message) => flagOf(message, "hazardCard"), "the fire's card");
		count = game.messages.size;
		await clickCard(started, "[data-hazard-action=round]");
		await waitFor(() => !canvas.scene.regions.has(fire.id), { message: "the fire to go out" });
		const card = await roundCard(count);
		expect(card.content).toContain(loc("spycraft.area.fireOut", { name: "Smoke embers" }));
	});

	it("Count again rereads who a blast catches after the GM moves it", async () => {
		const agent = await agentWithGear([]);
		const first = await importFromPack("npcs", "Thug");
		const second = await importFromPack("npcs", "Thug");
		const [, firstToken, secondToken] = await battle([
			{ actor: agent, x: 2, y: 2 }, { actor: first, x: 8, y: 5, hostile: true }, { actor: second, x: 18, y: 5, hostile: true }
		]);
		const count = game.messages.size;
		answerDialog(() => undefined);
		// 1 damage reaches only Ground Zero, the 2 × 2 block nearest the point.
		await placeArea({
			actor: agent, area: { kind: "blast", increment: 2, feet: 10 }, damage: { types: ["explosive"], ap: null, qualities: [] },
			amount: 1, name: "Smoke charge", point: firstToken.center, fixed: true
		});
		const area = await newMessage(count, (message) => flagOf(message, "area"), "the area card");
		expect(flagOf(area, "area").targets.map((entry) => entry.actor)).toEqual([firstToken.actor.uuid]);
		const region = fromUuidSync(flagOf(area, "area").region);
		// Drag the blast's squares over to the second Thug, as the GM would.
		const shape = region.toObject().shapes[0];
		const dx = secondToken.center.x + 50 - shape.origin.x;
		const dy = secondToken.center.y + 50 - shape.origin.y;
		await region.update({ shapes: [{
			...shape, points: shape.points.map((value, index) => value + (index % 2 ? dy : dx)), origin: { x: shape.origin.x + dx, y: shape.origin.y + dy }
		}] });
		await clickCard(area, "[data-area-action=recount]");
		await waitFor(() => flagOf(game.messages.get(area.id), "area").targets.map((entry) => entry.actor).join() === secondToken.actor.uuid,
			{ message: "the card to catch the second Thug only" });
		await waitFor(() => cardElement(area)?.textContent.includes(secondToken.name), { message: "the card to redraw" });
	});

	it("a blast leaves out the dead: no line, no saves, no damage (F-043)", async () => {
		const agent = await agentWithGear([]);
		const [alive, dead, late] = [await importFromPack("npcs", "Thug"), await importFromPack("npcs", "Thug"), await importFromPack("npcs", "Thug")];
		const [, aliveToken, deadToken, lateToken] = await battle([
			{ actor: agent, x: 2, y: 2 }, { actor: alive, x: 8, y: 5, hostile: true }, { actor: dead, x: 8, y: 5, hostile: true }, { actor: late, x: 8, y: 5, hostile: true }
		]);
		await addStatus(deadToken.actor, "dead");
		const count = game.messages.size;
		answerDialog(() => undefined);
		await placeArea({
			actor: agent, area: { kind: "blast", increment: 2, feet: 10 }, damage: { types: ["explosive"], ap: null, qualities: [] },
			amount: 1, name: "Smoke charge", point: aliveToken.center, fixed: true
		});
		const area = await newMessage(count, (message) => flagOf(message, "area"), "the area card");
		const caught = () => flagOf(game.messages.get(area.id), "area").targets.map((entry) => entry.actor).sort();
		expect(caught(), "the dead Thug left out").toEqual([aliveToken.actor.uuid, lateToken.actor.uuid].sort());
		// One killed after the card went up rolls no saves and takes nothing more.
		await addStatus(lateToken.actor, "dead");
		answerDialog(() => undefined);
		await clickCard(area, "[data-area-action=saves]");
		const entryOf = (token) => flagOf(game.messages.get(area.id), "area").targets.find((entry) => entry.actor === token.actor.uuid);
		await waitFor(() => entryOf(aliveToken).reflex, { message: "the living Thug's saves" });
		expect(entryOf(lateToken).reflex, "no saves for the dead").toBeFalsy();
		await clickCard(area, "[data-area-action=apply]");
		await waitFor(() => flagOf(game.messages.get(area.id), "area").applied, { message: "the blast to apply" });
		expect(entryOf(aliveToken).applied, "the living took it").toBe(true);
		expect(lateToken.actor.system.sceneDamage, "the dead took nothing").toBe(0);
		expect(entryOf(lateToken).applied, "not marked as hurt").toBeFalsy();
	});

	it("acid's Reflex saves halve it, and what's left eats again each round until washed off", async () => {
		await setSetting("threatLevel", 10);
		const hitman = await importFromPack("npcs", "Hitman");
		const [hitmanToken] = await battle([{ actor: hitman, x: 6, y: 6, hostile: true }]);
		hitmanToken.control({ releaseOthers: true });
		let count = game.messages.size;
		const damageCard = await dealDamage({ formula: "12", type: "acid", hits: 1 });
		expect(flagOf(damageCard, "damage").types).toEqual(["acid"]);
		stage("the Reflex saves");
		await withDice(everyDie(1), async () => {
			await clickCard(damageCard, "[data-area-action=acid]");
			await waitFor(() => game.messages.get(damageCard.id).getFlag(SYSTEM_ID, "halfSaves"), { message: "the saves noted on the card" });
		});
		const save = await newMessage(count, (message) => cardState(message)?.save?.key === "reflex", "the Hitman's Reflex card");
		expect(cardState(save).dc, "against the damage").toBe(12);
		expect(cardOutcome(cardState(save)).success, "a natural 1 fails").toBe(false);
		stage("applying");
		const vitality = hitmanToken.actor.system.vitality.value;
		await clickCard(damageCard, "[data-damage-action=selected]");
		await waitFor(() => hazardsOf(hitmanToken.actor).acid.length === 1, { message: "the acid to stay on the Hitman" });
		expect(hazardsOf(hitmanToken.actor).acid[0].damage, "the full 12 after a failed save").toBe(12);
		const afterHit = hitmanToken.actor.system.vitality.value;
		expect(afterHit).toBeLessThan(vitality);
		stage("the next round");
		count = game.messages.size;
		await advanceHazards(canvas.scene);
		const card = await roundCard(count);
		expect(hazardsOf(hitmanToken.actor).acid[0].damage, "halved at the round's end").toBe(6);
		expect(card.content).toContain(loc("spycraft.area.acidEats", { name: hitmanToken.actor.name, damage: 6 }));
		expect(hitmanToken.actor.system.vitality.value, "and eats again").toBeLessThan(afterHit);
		stage("washing it off");
		fillNext({ method: "wash", times: 3 });
		await clickCard(card, `[data-hazard-action=tend][data-uuid="${hitmanToken.actor.uuid}"]`);
		await waitFor(() => !hazardsOf(hitmanToken.actor).acid.length, { message: "the acid washed off" });
	});

	// ---- Foundry 13 as well as 14 (M211): run this batch on both cores ----

	it("a cone's Region covers exactly the squares its damage reads, and catches only who's in them (p345–347)", async () => {
		const agent = await agentWithGear();
		const inFront = await importFromPack("npcs", "Thug");
		const below = await importFromPack("npcs", "Thug");
		const [, frontToken, belowToken] = await battle([
			{ actor: agent, x: 5, y: 5 }, { actor: inFront, x: 7, y: 5, hostile: true }, { actor: below, x: 5, y: 9, hostile: true }
		]);
		const count = game.messages.size;
		answerDialog(() => undefined);
		await placeArea({
			actor: agent, area: { kind: "cone", increment: 1, feet: 5 }, damage: { types: ["lethal"], ap: null, qualities: [] },
			amount: 10, name: "Smoke cone", point: frontToken.center, fixed: true
		});
		const area = await newMessage(count, (message) => flagOf(message, "area"), "the cone's area card");
		const region = fromUuidSync(flagOf(area, "area").region);
		const cone = region.flags[SYSTEM_ID]?.cone;
		expect(cone?.origin, "the cone's numbers kept on its Region").toBeTruthy();
		expect(regionShape(region)?.type, "drawn as squares, not core's round cone").toBe("polygon");
		const inside = new Set(coneSquares(cone).map(({ x, y }) => `${x},${y}`));
		const size = canvas.scene.grid.size;
		const reach = (cone.rings + 3) * cone.increment;
		const wrong = [];
		for (let y = cone.origin.y - reach; y <= cone.origin.y + reach; y++) {
			for (let x = cone.origin.x - reach; x <= cone.origin.x + reach; x++) {
				const covered = region.testPoint({ x: (x + 0.5) * size, y: (y + 0.5) * size, elevation: 0 });
				if (covered !== inside.has(`${x},${y}`)) wrong.push(`${x},${y}`);
			}
		}
		expect(wrong, "squares the Region and coneSquares disagree on").toEqual([]);
		const caught = flagOf(area, "area").targets.map((entry) => entry.token);
		expect(caught, "the Thug in front").toContain(frontToken.document.uuid);
		expect(caught, "not the Thug below").not.toContain(belowToken.document.uuid);
		// A cone placed as core's round cone before M211 still reads (v14 only: v13 has no cone shape).
		if (game.release.generation >= 14) {
			const [old] = await canvas.scene.createEmbeddedDocuments("Region", [{
				name: "Smoke old cone", shapes: [{ type: "cone", x: frontToken.center.x, y: frontToken.center.y, radius: 3 * size, angle: 90, rotation: 0 }]
			}]);
			const read = areaShape(old, 1, true);
			expect(read?.type, "the old cone read as a cone").toBe("cone");
			expect(read.cone.direction).toBe(0);
		}
	});

	it("a blast's Region keeps Ground Zero, which its rings and saves are read from", async () => {
		const agent = await agentWithGear();
		const thug = await importFromPack("npcs", "Thug");
		const [, thugToken] = await battle([{ actor: agent, x: 5, y: 5 }, { actor: thug, x: 10, y: 5, hostile: true }]);
		const count = game.messages.size;
		answerDialog(() => undefined);
		await placeArea({
			actor: agent, area: { kind: "blast", increment: 2, feet: 10 }, damage: { types: ["explosive"], ap: null, qualities: [] },
			amount: 12, name: "Smoke blast", point: thugToken.center, fixed: true, ask: false
		});
		const area = await newMessage(count, (message) => flagOf(message, "area"), "the blast's area card");
		const region = fromUuidSync(flagOf(area, "area").region);
		expect(blastOrigin(region), "Ground Zero read back from the Region").toEqual(snapToZero(canvas.scene, thugToken.center, 2));
		expect(flagOf(area, "area").targets.find((entry) => entry.token === thugToken.document.uuid)?.ring, "the Thug at Ground Zero").toBe(0);
		await waitFor(() => ringsOf(region.object), { message: "the blast's rings drawn" });
	});
});
