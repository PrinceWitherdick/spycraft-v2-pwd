/**
 * Grapples on the map (M24, p359–360): grapplers stepping into the target's square, joining and
 * helping, Throw and Escape Hold moving tokens, and holders kept in place.
 */
import { startGrapple } from "../../module/actions/grapple.js";
import { cheatFate } from "../../module/actions/npc-play.js";
import { rollAttack } from "../../module/actions/attack.js";
import { reloadWeapon } from "../../module/actions/ammo.js";
import { cycleReady } from "../../module/actions/readiness.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, importFromPack, it, messagesSince, sceneWithTokens, stage, waitFor } from "./harness.js";
import { agentWithGear, clickCard, everyDie, fight, fillNext, flagOf, giveFeats, loc, newMessage, setSetting, warnedBy, withDice } from "./helpers.js";
import { asPlayer, givePlayer } from "./player.js";

// ---- Helpers ----

/** Agents and NPCs on squares of a new scene, each entry `{who: "agent"|"thug"|"hitman", x, y}`; agents friendly, NPCs hostile. */
async function onSquares(entries) {
	const actors = [];
	for (const entry of entries) {
		stage(`placing a ${entry.who}`);
		actors.push(entry.who === "agent" ? await agentWithGear([]) : await importFromPack("npcs", entry.who === "hitman" ? "Hitman" : "Thug"));
	}
	const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
	const scene = await sceneWithTokens(entries.map((entry, index) => ({
		actor: actors[index], x: entry.x, y: entry.y, disposition: entry.who === "agent" ? FRIENDLY : HOSTILE
	})), { timeout: 40_000 });
	// Each token in the order given: a world actor's by its id, a Thug's (unlinked) by its own.
	const tokens = [];
	for (const actor of actors) tokens.push(canvas.tokens.placeables.find((token) => token.document.actorId === actor.id && !tokens.includes(token)));
	return { scene, tokens };
}

/** A token's square on the viewed scene, read fresh. */
const squareOf = (token) => {
	const doc = canvas.scene.tokens.get(token.id);
	return { x: Math.round(doc.x / canvas.grid.size), y: Math.round(doc.y / canvas.grid.size) };
};

/** Post a grapple from one token at another, as the attack dialog's Grapple action does. */
async function grapple(from, to) {
	const count = game.messages.size;
	await startGrapple(from.actor, { target: { token: to, actor: to.actor }, weapon: null, distance: 5 });
	return newMessage(count, (message) => flagOf(message, "contest")?.kind === "grapple", "the grapple card");
}

/** Whether a message is a check card rolled for a contest's side, or for one of its helpers. */
const linkedTo = (message, contest, side, helper) => {
	const link = cardState(message)?.contest;
	return link?.message === contest.id && link.side === side && (link.helper ?? null) === (helper ?? null);
};

/** Roll a side's check from the card, or a helper's, with every die on one face. */
async function roll(contest, side, face, helper = null) {
	const count = game.messages.size;
	const selector = helper ? `[data-contest-action=help][data-uuid="${helper}"]` : `[data-contest-action=roll][data-side=${side}]`;
	await withDice(everyDie(face), async () => {
		await clickCard(contest, selector);
		await newMessage(count, (message) => linkedTo(message, contest, side, helper), `side ${side}'s check`);
	});
}

/** Resolve the card and wait for it to close. */
async function resolve(contest) {
	await clickCard(contest, "[data-contest-action=resolve]");
	await waitFor(() => flagOf(game.messages.get(contest.id), "contest").over, { message: "the grapple to resolve" });
}

/** A won grapple start: the first token holds the second. */
async function hold(from, to) {
	const contest = await grapple(from, to);
	await roll(contest, "a", 20);
	await roll(contest, "b", 1);
	await resolve(contest);
	await waitFor(() => to.actor.statuses.has("held"), { message: "the hold" });
}

/** Click a square on the canvas, once the prompt for it shows. */
async function clickSquare(prompt, square) {
	await waitFor(() => document.querySelector("#notifications")?.textContent.includes(prompt), { message: "the square prompt" });
	const client = canvas.clientCoordinatesFromCanvas(canvas.grid.getCenterPoint({ i: square.y, j: square.x }));
	canvas.app.view.dispatchEvent(new PointerEvent("pointerdown", { clientX: client.x, clientY: client.y, button: 0, bubbles: true }));
}

// ---- Tests ----

describe("grapples on the map", () => {
	it("a grapple's winner steps into the target's square, uncharged, and a loser stays put (p359)", async () => {
		const { tokens: [agent, thug] } = await onSquares([{ who: "agent", x: 5, y: 5 }, { who: "thug", x: 6, y: 5 }]);
		const combat = await fight([agent, thug], [15, 10]);
		await combat.startCombat();
		await hold(agent, thug);
		await waitFor(() => squareOf(agent).x === 6, { message: "the agent to step in" });
		expect(squareOf(agent)).toEqual({ x: 6, y: 5 });
		expect(agent.actor.statuses.has("vulnerable"), "the holder vulnerable").toBe(true);
		const combatant = combat.combatants.find((entry) => entry.tokenId === agent.id);
		expect(combatant.system.travelled, "the step isn't the agent's movement").toBe(0);

		const { tokens: [loser, other] } = await onSquares([{ who: "agent", x: 5, y: 5 }, { who: "thug", x: 6, y: 5 }]);
		const contest = await grapple(loser, other);
		await roll(contest, "a", 1);
		await roll(contest, "b", 20);
		await resolve(contest);
		expect(squareOf(loser), "pushed back into their own square").toEqual({ x: 5, y: 5 });
		expect(loser.actor.statuses.has("flatFooted") || loser.actor.statuses.has("sprawled"), "pushed back").toBe(true);
	});

	it("the holder can't draw, reload or fire a gun: a grapple check is their only action (p359; F-031)", async () => {
		const { tokens: [agent, thug, other] } = await onSquares([{ who: "agent", x: 5, y: 5 }, { who: "thug", x: 6, y: 5 }, { who: "thug", x: 9, y: 5 }]);
		const [pistol] = await giveItems(agent.actor, "weapons", "Beretta 92, 9mm P");
		await pistol.update({ "system.ready": "stowed" });
		await hold(agent, thug);
		const onlyCheck = loc("spycraft.grapple.onlyChecks", { name: agent.actor.name });
		other.setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		const attack = await warnedBy(() => rollAttack(agent.actor, { weapon: pistol.id }), "the attack refused");
		expect(attack, "the attack refused").toContain(onlyCheck);
		expect(game.messages.size, "no attack card").toBe(count);
		expect(pistol.system.ready, "the pistol not drawn for it").toBe("stowed");
		expect(await warnedBy(() => cycleReady(agent.actor, pistol), "the draw refused"), "the draw refused").toContain(onlyCheck);
		expect(pistol.system.ready).toBe("stowed");
		expect(await warnedBy(() => reloadWeapon(agent.actor, pistol), "the reload refused"), "the reload refused").toContain(onlyCheck);
		other.setTarget(false);
	});

	it("a second grappler joins from the card and helps, and both hold the target (p93, p359)", async () => {
		const { tokens: [first, second, thug] } = await onSquares([{ who: "agent", x: 5, y: 5 }, { who: "agent", x: 6, y: 4 }, { who: "thug", x: 6, y: 5 }]);
		second.control({ releaseOthers: true });
		const contest = await grapple(first, thug);
		await clickCard(contest, "[data-contest-action=\"kind:join\"]");
		await waitFor(() => flagOf(game.messages.get(contest.id), "contest").sides[0].members.length === 2, { message: "the join" });
		await roll(contest, "a", 20);
		await roll(contest, "a", 20, second.actor.uuid);
		const leader = messagesSince(0).findLast((message) => linkedTo(message, contest, "a"));
		await waitFor(() => game.messages.get(leader.id) && cardState(game.messages.get(leader.id)).cooperative?.synergy === 1, { message: "the help on the leader's card" });
		await roll(contest, "b", 1);
		await resolve(contest);
		await waitFor(() => squareOf(second).x === 6 && squareOf(second).y === 5, { message: "the helper to step in" });
		expect(squareOf(first), "the leader steps in too").toEqual({ x: 6, y: 5 });
		expect(thug.actor.getFlag(SYSTEM_ID, "grapple").heldBy.length, "held by both").toBe(2);
	});

	it("Throw lands the held opponent in the square the GC clicks, sprawled (p360)", async () => {
		const { tokens: [agent, thug] } = await onSquares([{ who: "agent", x: 5, y: 5 }, { who: "thug", x: 6, y: 5 }]);
		await hold(agent, thug);
		const contest = await grapple(agent, thug);
		expect(flagOf(contest, "contest").phase).toBe("hold");
		await roll(contest, "a", 20);
		await roll(contest, "b", 1);
		fillNext({ choice: "throw" });
		const resolving = resolve(contest);
		await clickSquare(loc("spycraft.grapple.pickThrow", { name: thug.name }), { x: 6, y: 6 });
		await resolving;
		await waitFor(() => squareOf(thug).y === 6, { message: "the Thug to land" });
		expect(squareOf(thug)).toEqual({ x: 6, y: 6 });
		expect(thug.actor.statuses.has("sprawled"), "sprawled").toBe(true);
		expect(thug.actor.statuses.has("held"), "no longer held").toBe(false);
	});

	it("Fling lands the held opponent in the square the GC clicks up to 15 ft. away (p191; F-164)", async () => {
		const { tokens: [agent, thug] } = await onSquares([{ who: "agent", x: 5, y: 5 }, { who: "thug", x: 6, y: 5 }]);
		await giveFeats(agent.actor, ["Wrestling Basics", "Wrestling Moves"]);
		const fling = await waitFor(() => agent.actor.system.rules?.find((rule) => rule.kind === "trick" && rule.key === "fling"), { message: "Fling" });
		await hold(agent, thug);
		const contest = await grapple(agent, thug);
		await roll(contest, "a", 20);
		await roll(contest, "b", 1);
		fillNext({ choice: `trick:${fling.ref}` });
		const resolving = resolve(contest);
		await clickSquare(loc("spycraft.grapple.pickFling", { name: thug.name, feet: 15 }), { x: 9, y: 5 });
		await resolving;
		await waitFor(() => squareOf(thug).x === 9, { message: "the Thug flung 15 ft." });
		expect(squareOf(thug)).toEqual({ x: 9, y: 5 });
		expect(thug.actor.statuses.has("sprawled"), "sprawled").toBe(true);
		expect(thug.actor.statuses.has("held"), "let go").toBe(false);
	});

	it("Escape Hold moves the escaper off, and the others leave the square in Initiative order (p359)", async () => {
		const { tokens: [first, second, thug] } = await onSquares([{ who: "agent", x: 5, y: 5 }, { who: "agent", x: 6, y: 4 }, { who: "thug", x: 6, y: 5 }]);
		await hold(first, thug);
		// The second agent joins the hold already going.
		fillNext({ choice: "join" });
		await startGrapple(second.actor, { target: { token: thug, actor: thug.actor }, weapon: null, distance: 5 });
		await waitFor(() => squareOf(second).x === 6 && squareOf(second).y === 5, { message: "the joiner to step in" });
		// The Thug breaks free from the first agent's hold, and the GC leaves the square to the system.
		const contest = await grapple(thug, first);
		expect(flagOf(contest, "contest").sides[1].members.length, "both holders on the other side").toBe(2);
		await roll(contest, "a", 20);
		await roll(contest, "b", 1);
		fillNext({ choice: "escapeHold" });
		const resolving = resolve(contest);
		await waitFor(() => document.querySelector("#notifications")?.textContent.includes(loc("spycraft.grapple.pickEscape", { name: thug.name })),
			{ message: "the escape prompt" });
		document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
		await resolving;
		await waitFor(() => !thug.actor.statuses.has("held"), { message: "the escape" });
		const square = (token) => JSON.stringify(squareOf(token));
		await waitFor(() => square(second) !== square(first), { message: "the second agent to leave" });
		expect(squareOf(first), "the leader of the hold stays").toEqual({ x: 6, y: 5 });
		expect(square(thug) !== square(first), "the Thug moved off").toBe(true);
	});

	it("an NPC that cheats fate leaves every hold it was in (p359, p400; F-036)", async () => {
		const { tokens: [agent, hitman] } = await onSquares([{ who: "agent", x: 5, y: 5 }, { who: "hitman", x: 6, y: 5 }]);
		await hold(agent, hitman);
		expect(agent.actor.statuses.has("vulnerable"), "the holder is vulnerable").toBe(true);
		await setSetting("gcActionDice", 10);
		answerDialog(() => "yes");
		expect(await cheatFate(hitman.actor), "cheated fate").toBe(true);
		await waitFor(() => !hitman.actor.statuses.has("held"), { message: "the Hitman no longer held" });
		await waitFor(() => !agent.actor.statuses.has("vulnerable"), { message: "the agent no longer vulnerable" });
		expect(agent.actor.getFlag(SYSTEM_ID, "grapple")?.holding ?? [], "holding no one").toEqual([]);
	});

	it("a grappling player's token can't be moved", async () => {
		const { tokens: [agent, thug] } = await onSquares([{ who: "agent", x: 5, y: 5 }, { who: "thug", x: 6, y: 5 }]);
		await givePlayer(agent.actor);
		const combat = await fight([agent, thug], [15, 10]);
		await combat.startCombat();
		await hold(agent, thug);
		await waitFor(() => squareOf(agent).x === 6, { message: "the agent to step in" });
		const moved = await asPlayer(async ({ sceneId, tokenId }) => {
			const doc = game.scenes.get(sceneId).tokens.get(tokenId);
			await doc.move([{ x: doc.x, y: doc.y + 100 }]);
			return doc.y;
		}, { sceneId: canvas.scene.id, tokenId: agent.id });
		expect(moved, "the token stays").toBe(500);
		expect(squareOf(agent)).toEqual({ x: 6, y: 5 });
	});

	it("a new square pick cancels one still waiting, which would otherwise swallow its click", async () => {
		await onSquares([{ who: "agent", x: 5, y: 5 }]);
		const { pickSquare } = await import("../../module/actions/suppression.js");
		const stale = pickSquare("Smoke stale pick");
		const fresh = pickSquare("Smoke fresh pick");
		expect(await stale, "the first pick ends, cancelled").toBe(null);
		await clickSquare("Smoke fresh pick", { x: 7, y: 4 });
		expect(await fresh, "the second takes the click").toEqual({ i: 4, j: 7 });
	});
});
