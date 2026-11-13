/**
 * M102: running straight. Once a round's movement comes to a Run, the whole of it keeps one straight line (p361), across
 * however many drags it took; Combat Mobility's holder may turn up to their Dex modifier times, at least once, none of
 * the turns sharper than 90° (p174). A precarious surface crossed faster than half the Speed takes two Balance checks,
 * or one with Equilibrium Basics (p108, p196). The player's moves go through their own page, since the GC is never
 * stopped.
 */
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import { SLOW, fight, giveFeats, linked, loc, pause, tokenOf, viewScene } from "./helpers.js";
import { asPlayer, givePlayer } from "./player.js";

/** A player's agent on square 2,2 and a foe far off, in a started fight where the agent acts first. */
async function runner(data = {}) {
	const agent = await makeActor("agent", foundry.utils.mergeObject(foundry.utils.deepClone(linked), data));
	const foe = await makeActor("npc", { system: { category: "special" } });
	const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
	await viewScene([{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: foe, x: 28, y: 18, disposition: HOSTILE }]);
	await givePlayer(agent);
	const combat = await fight([tokenOf(agent), tokenOf(foe)], [20, 10]);
	await combat.startCombat();
	const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
	return { agent, combat, combatant, token: tokenOf(agent).document };
}

/**
 * Move the token from the player's page by whole squares, and say where it ended and what the player was warned of.
 * @param {TokenDocument} token
 * @param {number} dx
 * @param {number} dy
 * @returns {Promise<{x: number, y: number, warned: string[]}>} The square it stands in.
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

describe("m102 running straight", () => {
	it("a Run keeps one straight line across the round's moves (p361)", async () => {
		const { agent, combat, combatant, token } = await runner();
		const name = token.name;
		const speed = agent.system.speed;
		const squares = speed / canvas.grid.distance;
		stage("a Standard Move east");
		expect(await playerMove(token, 4, 0)).toEqual({ x: 6, y: 2, warned: [] });
		await waitFor(() => combatant.system.travelled === 20 && combatant.system.runHeading?.x === 1, { message: `the move recorded (${combatant.system.travelled})` });
		stage("a Run that turns south");
		const turned = await playerMove(token, 0, 2 * squares);
		expect(turned.warned).toEqual([loc("spycraft.combat.cantMove.runStraight", { name })]);
		expect({ x: turned.x, y: turned.y }, "the token stays").toEqual({ x: 6, y: 2 });
		stage("a Run on east");
		expect(await playerMove(token, 2 * squares, 0)).toEqual({ x: 6 + 2 * squares, y: 2, warned: [] });
		await waitFor(() => combatant.system.movedHalves === 2 && agent.statuses.has("flatFooted"), { message: `the Run (${combatant.system.travelled} ft.)` });
		expect(combatant.system.runTurns).toBe(0);
		await combat.delete();
	}, SLOW);

	it("a move that turns but isn't a Run goes, and the next round's line starts afresh (p361)", async () => {
		const { combat, combatant, token } = await runner();
		expect(await playerMove(token, 3, 0)).toEqual({ x: 5, y: 2, warned: [] });
		await waitFor(() => combatant.system.travelled === 15, { message: "the first move" });
		expect(await playerMove(token, 0, 3)).toEqual({ x: 5, y: 5, warned: [] });
		await waitFor(() => combatant.system.runTurns === 1 && combatant.system.runHeading?.y === 1, { message: `the turn counted (${combatant.system.runTurns})` });
		await combat.nextRound();
		await waitFor(() => combatant.system.runTurns === 0 && combatant.system.runHeading === null && combatant.system.travelled === 0, {
			message: "the round's line cleared"
		});
		// The new round's own updates finish before the fight is ended.
		await pause(1500);
		await combat.delete();
	}, SLOW);

	it("Combat Mobility's Run turns its holder's Dex modifier times, none sharper than 90° (p174)", async () => {
		const { agent, combat, combatant, token } = await runner({ system: { attributes: { dex: { base: 14 } } } });
		await giveFeats(agent, ["Combat Mobility"]);
		await waitFor(() => agent.system.featEffects?.runTurns === 2, { message: `2 turns (${agent.system.featEffects?.runTurns})` });
		const name = token.name;
		expect(agent.system.speed, "the moves below assume Speed 30").toBe(30);
		// East 15 ft., south 15 ft. (one turn), east 15 ft. (two).
		let at = null;
		for (const [dx, dy, feet] of [[3, 0, 15], [0, 3, 30], [3, 0, 45]]) {
			at = await playerMove(token, dx, dy);
			await waitFor(() => combatant.system.travelled === feet, { message: `${feet} ft. moved (${combatant.system.travelled})` });
		}
		expect(at).toEqual({ x: 8, y: 5, warned: [] });
		expect(combatant.system.runTurns, "two turns so far").toBe(2);
		stage("a third turn makes it a Run");
		const third = await playerMove(token, 3, 3);
		expect(third.warned).toEqual([loc("spycraft.combat.cantMove.runTurns", { name })]);
		stage("a Run on east, with two turns");
		expect(await playerMove(token, 4, 0)).toEqual({ x: 12, y: 5, warned: [] });
		await waitFor(() => combatant.system.travelled === 65 && agent.statuses.has("flatFooted"), { message: `the Run (${combatant.system.travelled} ft.)` });
		stage("turning back");
		const back = await playerMove(token, -1, 0);
		expect(back.warned).toEqual([loc("spycraft.combat.cantMove.runSharp", { name })]);
		expect({ x: back.x, y: back.y }).toEqual({ x: 12, y: 5 });
		await combat.delete();
	}, SLOW);
});

describe("m102 a precarious surface at pace", () => {
	/** A linked agent on 2,2 beside a strip of ice, from square 3 to 8, in a started fight the GC runs. */
	async function onIce(feats = []) {
		const agent = await makeActor("agent", linked);
		if (feats.length) await giveFeats(agent, feats);
		const foe = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: foe, x: 28, y: 18 }]);
		await canvas.scene.createEmbeddedDocuments("Region", [
			{ name: "Ice", shapes: [{ type: "rectangle", x: 300, y: 200, width: 600, height: 100 }], flags: { [SYSTEM_ID]: { surface: "ice" } } }
		]);
		const combat = await fight([tokenOf(agent), tokenOf(foe)], [20, 10]);
		await combat.startCombat();
		const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
		return { agent, combat, combatant, token: tokenOf(agent).document };
	}

	const surface = () => loc("spycraft.mapReading.surfaces.ice");

	/** Move the token east by whole squares, and the ice note its move posts. */
	async function cross(combatant, token, squares) {
		const count = game.messages.size;
		await token.move([{ x: token.x + squares * canvas.grid.size, y: token.y }]);
		await waitFor(() => combatant.system.travelled === squares * 5, { message: `${squares * 5} ft. (${combatant.system.travelled})` });
		return waitFor(() => messagesSince(count).find((message) => message.content.includes(surface())), { message: "the ice note" });
	}

	it("one Balance check up to half the Speed (p108)", async () => {
		const { agent, combat, combatant, token } = await onIce();
		expect(agent.system.speed, "the moves assume Speed 30").toBe(30);
		const note = await cross(combatant, token, 3);
		expect(note.content).toContain(loc("spycraft.mapReading.surfaceEffects.balance", { name: token.name, surface: surface() }));
		await combat.delete();
	}, SLOW);

	it("two Balance checks faster than half the Speed (p108)", async () => {
		const { combat, combatant, token } = await onIce();
		const note = await cross(combatant, token, 5);
		expect(note.content).toContain(loc("spycraft.running.balanceTwice", { name: token.name, surface: surface() }));
		await combat.delete();
	}, SLOW);

	it("Equilibrium Basics takes one at any pace (p196)", async () => {
		const { agent, combat, combatant, token } = await onIce(["Equilibrium Basics"]);
		await waitFor(() => agent.system.featEffects?.balanceOnce, { message: "Equilibrium Basics' rule" });
		const note = await cross(combatant, token, 5);
		expect(note.content).toContain(loc("spycraft.running.balanceOnce", { name: token.name, surface: surface() }));
		await combat.delete();
	}, SLOW);
});
