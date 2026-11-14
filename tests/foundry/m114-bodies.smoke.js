/**
 * M114: bodies on the map. A Tumble's success carries a player past an enemy, and a failure costs the Dex bonus until
 * the next count (p111); Balance's failures cost the round and a critical one sprawls and rolls again (p108); the GC
 * freezes a climber up and an ally steadies them, or a Concentration check thaws them (p108, p116, p120); a Swim
 * critical failure drowns (p120); a Bull Rush pushes a character out of the way and goes on (p356); a square holds
 * 2 Small characters (p328); a Small agent can't draw a rifle (p351); a small window's Tumble gives back 5 ft. (p327);
 * the sheet shows the rubble cleared (p219); and a Tiny character's death names who takes the leftover (p351).
 */
import { drawWeapon } from "../../module/actions/readiness.js";
import { startManeuver } from "../../module/actions/maneuvers.js";
import { cardState, commitCheckChange } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, messagesSince, renderSheet, stage, waitFor } from "./harness.js";
import {
	RIFLE, SLOW, agentWithGear, applyResult, clickCard, everyDie, fight, fillNext, linked, loc, newMessage, releaseTargets, rollGcCheck,
	setSetting, setting, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";
import { asPlayer, givePlayer } from "./player.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
const contestOf = (message) => message?.flags?.[SYSTEM_ID]?.contest ?? null;

/** The square a token stands in. */
const squareOf = (actor) => {
	const token = tokenOf(actor).document;
	return { x: Math.round(token.x / canvas.scene.grid.size), y: Math.round(token.y / canvas.scene.grid.size) };
};

/**
 * Move a token from the player's page by whole squares, and say where it ended and what the player was warned of.
 * @param {TokenDocument} token
 * @param {number} dx
 * @param {number} dy
 */
const playerMove = (token, dx, dy) => asPlayer(async ({ sceneId, tokenId, dx, dy }) => {
	const doc = game.scenes.get(sceneId).tokens.get(tokenId);
	const size = game.scenes.get(sceneId).grid.size;
	const warned = [];
	const warn = ui.notifications.warn;
	ui.notifications.warn = (text, ...rest) => {
		warned.push(String(text));
		return warn.call(ui.notifications, text, ...rest);
	};
	try {
		await doc.move([{ x: doc.x + dx * size, y: doc.y + dy * size }]);
	} finally {
		ui.notifications.warn = warn;
	}
	return { x: Math.round(doc.x / size), y: Math.round(doc.y / size), warned };
}, { sceneId: token.parent.id, tokenId: token.id, dx, dy });

/** A critical failure: a natural 1, its error activated by the GC. */
async function criticalFailure(actor, skill, check, values = {}) {
	const card = await rollGcCheck(actor, skill, check, { values, natural: 1 });
	expect(await commitCheckChange(card, { type: "error", dice: 1 }), "the GC's critical failure").toBe(true);
	await waitFor(() => cardOutcome(cardState(game.messages.get(card.id))).criticalFailure, { message: "the critical failure" });
	return game.messages.get(card.id);
}

describe("m114 bodies on the map", () => {
	it("a Tumble carries a player past an enemy, and a failed one costs the Dex bonus until the next count (p111)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { attributes: { dex: { base: 16 } } } });
		const foe = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: foe, x: 4, y: 3, disposition: HOSTILE }]);
		await givePlayer(agent);
		const combat = await fight([tokenOf(agent), tokenOf(foe)], [20, 10]);
		await combat.startCombat();
		const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
		const token = tokenOf(agent).document;
		stage("a successful Tumble");
		const card = await rollGcCheck(agent, "acrobatics", "tumble", { values: { dc: 15 }, natural: 19 });
		await applyResult(card);
		const feet = agent.system.speed - 10;
		await waitFor(() => agent.getFlag(SYSTEM_ID, "tumbling")?.feet === feet, { message: "the tumble's feet" });
		// Without the Tumble the move would stop beside the foe at 3,2.
		expect(await playerMove(token, feet / 5, 0)).toEqual({ x: 2 + feet / 5, y: 2, warned: [] });
		await waitFor(() => !agent.getFlag(SYSTEM_ID, "tumbling"), { message: "the tumble used up" });
		expect(combatant.system.travelled, "the tumble's own feet").toBe(0);

		stage("a failed Tumble");
		const dexBefore = agent.system.defense?.total ?? agent.system.defense?.value;
		const failed = await rollGcCheck(agent, "acrobatics", "tumble", { values: { dc: 15 }, natural: 3 });
		await applyResult(failed);
		await waitFor(() => agent.statuses.has("tumbleFailed"), { message: "the Dex bonus lost" });
		const dexAfter = agent.system.defense?.total ?? agent.system.defense?.value;
		if (Number.isFinite(dexBefore)) expect(dexAfter, "Defense without the Dex bonus").toBeLessThan(dexBefore);
		await combat.nextRound();
		await waitFor(() => !agent.statuses.has("tumbleFailed"), { message: "the Dex bonus back at the next count" });
		await combat.delete();
	}, SLOW);

	it("a failed Balance costs the round, and a critical one sprawls and rolls a second check over a drop (p108)", async () => {
		const agent = await makeActor("agent", linked);
		const foe = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: foe, x: 20, y: 10 }]);
		const combat = await fight([tokenOf(agent), tokenOf(foe)], [20, 10]);
		await combat.startCombat();
		const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
		const failed = await rollGcCheck(agent, "acrobatics", "balance", { values: { dc: 25 }, natural: 3 });
		expect(cardState(failed).apply.kind).toBe("balance");
		await applyResult(failed);
		await waitFor(() => combatant.system.spent >= 2, { message: `the round spent (${combatant.system.spent})` });

		// Balance can't be retried after a failure (p108), so the critical failure is a fresh climber's.
		const other = await makeActor("agent", linked);
		const critical = await criticalFailure(other, "acrobatics", "balance", { dc: 25 });
		fillNext({ choice: "yes" });
		const count = game.messages.size;
		await applyResult(critical);
		await waitFor(() => other.statuses.has("sprawled"), { message: "sprawled" });
		const second = await newMessage(count, (message) => cardState(message)?.balanceFall, "the second Balance check");
		expect([cardState(second).dc, cardState(second).apply.kind]).toEqual([25, "balance"]);
		await combat.delete();
	}, SLOW);

	it("the GC freezes a climber up for 2 action dice, and an ally beside them steadies them (p116)", async () => {
		await setSetting("gcActionDice", 3);
		const climber = await makeActor("agent", linked);
		const ally = await makeActor("agent", linked);
		await viewScene([{ actor: climber, x: 2, y: 2, disposition: FRIENDLY }, { actor: ally, x: 3, y: 2, disposition: FRIENDLY }]);
		const combat = await fight([tokenOf(climber), tokenOf(ally)], [15, 8]);
		await combat.startCombat();
		const card = await criticalFailure(climber, "athletics", "climb", { dc: 20 });
		const count = game.messages.size;
		await clickCard(card, "[data-card-extra=freezeUp]");
		await waitFor(() => climber.statuses.has("frozen"), { message: "frozen up" });
		expect(setting("gcActionDice"), "the GC's 2 dice spent").toBe(1);
		const note = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.frozen, "the freeze card");
		await clickCard(note, "[data-freeze-action=steady]");
		await waitFor(() => !climber.statuses.has("frozen"), { message: "steadied" });
		await waitFor(() => combat.combatants.every((entry) => entry.initiative === 8), { message: "both counts at the lower" });
		await combat.delete();
	}, SLOW);

	it("a Swim critical failure drowns the swimmer, and a frozen swimmer's Concentration success thaws them (p120)", async () => {
		await setSetting("gcActionDice", 3);
		const swimmer = await makeActor("agent", linked);
		const drowning = await criticalFailure(swimmer, "athletics", "swim", { dc: 20 });
		await applyResult(drowning);
		await waitFor(() => swimmer.statuses.has("underwater") && swimmer.statuses.has("holdingBreath"), { message: "caught under the water" });
		await waitFor(() => swimmer.system.vitality.value === 0, { message: "out of breath at once" });

		const other = await makeActor("agent", linked);
		const card = await criticalFailure(other, "athletics", "swim", { dc: 20 });
		const count = game.messages.size;
		await clickCard(card, "[data-card-extra=freezeUp]");
		await waitFor(() => other.statuses.has("frozen"), { message: "frozen up" });
		// The freeze used up the card's Apply: no drowning.
		expect(cardState(game.messages.get(card.id)).apply.applied).toBe(true);
		expect(other.statuses.has("underwater")).toBe(false);
		const note = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.frozen, "the freeze card");
		fillNext({});
		await withDice(everyDie(19), async () => {
			await clickCard(note, "[data-freeze-action=concentrate]");
			await waitFor(() => !other.statuses.has("frozen"), { message: "thawed" });
		});
	}, SLOW);

	it("a Bull Rush knocks a character in the way aside and pushes on past them (p356)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", { ...linked, system: { skills: { athletics: { bought: [4] } } } });
		const target = await makeActor("npc", { ...linked, name: "Smoke Rushed", system: { category: "special" } });
		const blocker = await makeActor("npc", { ...linked, name: "Smoke Bystander", system: { category: "special" } });
		await viewScene([
			{ actor: agent, x: 3, y: 5, disposition: FRIENDLY }, { actor: target, x: 4, y: 5, disposition: HOSTILE },
			{ actor: blocker, x: 5, y: 5, disposition: HOSTILE }
		]);
		await tokensDrawn(agent, target);
		tokenOf(target).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		await startManeuver(agent, "bullRush");
		const contest = await newMessage(count, (message) => contestOf(message)?.kind === "maneuver", "the Bull Rush card");
		const sides = () => messagesSince(count).filter((message) => cardState(message)?.contest?.message === contest.id);
		await withDice(everyDie(19), async () => {
			await clickCard(contest, "[data-contest-action=roll][data-side=a]");
			await waitFor(() => sides().length === 1, { message: "the actor's check" });
		});
		await withDice(everyDie(2), async () => {
			await clickCard(contest, "[data-contest-action=roll][data-side=b]");
			await waitFor(() => sides().length === 2, { message: "the target's check" });
		});
		await clickCard(game.messages.get(contest.id), "[data-contest-action=resolve]");
		const block = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.bullRushBlock, "the obstruction card");
		expect(block.flags[SYSTEM_ID].bullRushBlock.blocker).toBe(blocker.uuid);
		expect(squareOf(target)).toEqual({ x: 4, y: 5 });
		// The bystander's Athletics fails (a natural 2), and the Deviation Diagram's 3 sprawls them south.
		await withDice([[2, 20], [3, 8]], async () => {
			await clickCard(block, "[data-bull-rush-action=stand]");
			await waitFor(() => blocker.statuses.has("sprawled"), { message: "the bystander knocked down" });
		});
		const notes = () => messagesSince(count).map((message) => message.content.replace(/<[^>]+>/g, " ").trim()).join(" | ");
		await waitFor(() => squareOf(target).x >= 5, { message: `the push on (${JSON.stringify([squareOf(target), squareOf(blocker)])}): ${notes()}` });
		expect(squareOf(blocker), "knocked aside").not.toEqual({ x: 5, y: 5 });
		await waitFor(() => squareOf(target).x - squareOf(agent).x === 1, { message: `the actor beside the target (${JSON.stringify([squareOf(agent), squareOf(target)])}): ${notes()}` });
	}, SLOW);

	it("a square holds 2 Small characters, not a Medium one with a Small (p328)", async () => {
		const small = await makeActor("agent", { ...linked, system: { size: "S" } });
		const smallFriend = await makeActor("agent", { ...linked, system: { size: "S" } });
		const big = await makeActor("agent", linked);
		await viewScene([
			{ actor: small, x: 2, y: 2, disposition: FRIENDLY }, { actor: smallFriend, x: 4, y: 2, disposition: FRIENDLY },
			{ actor: big, x: 4, y: 6, disposition: FRIENDLY }
		]);
		await givePlayer(small);
		const token = tokenOf(small).document;
		expect(await playerMove(token, 2, 0), "sharing with the Small friend").toEqual({ x: 4, y: 2, warned: [] });
		const crowded = await playerMove(token, 0, 4);
		// The player's page may not see the other token, so the warning may not name it.
		expect(crowded.warned).toHaveLength(1);
		expect([loc("spycraft.mapReading.occupied", { name: token.name, other: tokenOf(big).document.name }), loc("spycraft.mapReading.occupiedUnseen", { name: token.name })])
			.toContain(crowded.warned[0]);
		expect({ x: crowded.x, y: crowded.y }).toEqual({ x: 4, y: 2 });
	}, SLOW);

	it("a Small agent can't draw a rifle (p351)", async () => {
		const agent = await agentWithGear([RIFLE]);
		await agent.update({ "system.size": "S" });
		const rifle = agent.items.find((item) => item.name === RIFLE);
		await rifle.update({ "system.ready": "stowed" });
		expect(await drawWeapon(agent, rifle)).toBe(false);
		expect(rifle.system.ready).toBe("stowed");
	});

	it("a small window's free Tumble gives back 5 ft. of the move (p327)", async () => {
		const agent = await makeActor("agent", linked);
		const foe = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: foe, x: 28, y: 18 }]);
		await canvas.scene.createEmbeddedDocuments("Region", [
			{ name: "Window", shapes: [{ type: "rectangle", x: 300, y: 200, width: 100, height: 100 }], flags: { [SYSTEM_ID]: { surface: "windowSmall" } } }
		]);
		const combat = await fight([tokenOf(agent), tokenOf(foe)], [20, 10]);
		await combat.startCombat();
		const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
		const token = tokenOf(agent).document;
		const count = game.messages.size;
		// The free Tumble rolls a natural 19.
		const check = await withDice(everyDie(19), async () => {
			await token.move([{ x: token.x + 2 * canvas.grid.size, y: token.y }]);
			return waitFor(() => messagesSince(count).find((message) => cardState(message)?.apply?.kind === "window"), { message: "the window's Tumble" });
		});
		// 10 ft. walked, and the window's square costs 5 ft. more.
		await waitFor(() => combatant.system.travelled === 15, { message: `15 ft. (${combatant.system.travelled})` });
		expect(cardState(check).dc).toBe(15);
		expect(cardOutcome(cardState(check)).success, "the Tumble passed").toBe(true);
		await applyResult(check);
		await waitFor(() => combatant.system.travelled === 10, { message: `5 ft. given back (${combatant.system.travelled})` });
		await combat.delete();
	}, SLOW);

	it("the sheet shows the rubble cleared a minute (p219)", async () => {
		const agent = await makeActor("agent", { system: { attributes: { str: { base: 10 } } } });
		const sheet = await renderSheet(agent);
		const heavy = agent.system.loadout.carrying.capacity.heavy;
		const cells = [...sheet.element.querySelectorAll(".spycraft-capacity td")].map((cell) => cell.textContent.trim());
		expect(cells).toContain(String(heavy * 5));
		expect(sheet.element.querySelector(`[data-tooltip*="${heavy * 10}"]`), "the shovel's rate").toBeTruthy();
		await sheet.close();
	});

	it("a Tiny character's death names who in its square takes the leftover damage (p351)", async () => {
		const tiny = await makeActor("agent", { ...linked, system: { size: "T" } });
		const neighbour = await makeActor("agent", { ...linked, name: "Smoke Neighbour" });
		await viewScene([{ actor: tiny, x: 2, y: 2 }, { actor: neighbour, x: 2, y: 2 }]);
		const count = game.messages.size;
		const { addStatus } = await import("../../module/actions/conditions.js");
		await addStatus(tiny, "dead");
		const text = loc("spycraft.mapReading.leftoverAny", { name: tokenOf(tiny).document.name, other: tokenOf(neighbour).document.name });
		await newMessage(count, (message) => message.content.includes(text), "the leftover note");
	});
});
