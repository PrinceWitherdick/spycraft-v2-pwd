/**
 * Reading the map (M22): cover from walls, walls that stop a blast, terrain, light, numerical advantage and a
 * terrified character with nowhere to flee, each behind its world setting. Then an explosion's saves started from
 * the walls and each character's last move, and special surfaces that slow a move (Tables 5.2–5.3).
 */
import { addStatus } from "../../module/actions/conditions.js";
import { tokenCenter } from "../../module/actions/area.js";
import { blastCover, blastMoves, isCornered, lightAtPoint, mapContext, shieldedFrom, wallCover } from "../../module/actions/map-reading.js";
import { rollQuickCheck } from "../../module/actions/check.js";
import { outOfSight } from "../../module/actions/senses.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, sceneWithTokens, stage, waitFor } from "./harness.js";
import { everyDie, fight, loc, newMessage, refusedWith, setSetting, tokenOf, withDice } from "./helpers.js";

/** A wall that blocks movement, sight, light and sound, from one point to another (in pixels). */
const wall = (c) => ({
	c, move: CONST.WALL_MOVEMENT_TYPES.NORMAL, sight: CONST.WALL_SENSE_TYPES.NORMAL,
	light: CONST.WALL_SENSE_TYPES.NORMAL, sound: CONST.WALL_SENSE_TYPES.NORMAL
});

/** A linked agent, whose token the map readings find. */
const linkedAgent = () => makeActor("agent", { prototypeToken: { actorLink: true } });

/**
 * A linked agent on square 2,2 and a foe far off, in a started fight where the foe's count comes first.
 * @returns {Promise<{agent: Actor, combat: Combat, combatant: Combatant, token: TokenDocument}>}
 */
async function agentInFight() {
	const agent = await linkedAgent();
	const foe = await makeActor("npc", { system: { category: "special" } });
	await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: foe, x: 20, y: 15 }]);
	const combat = await fight([tokenOf(agent), tokenOf(foe)], [10, 20]);
	await combat.startCombat();
	const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
	return { agent, combat, combatant, token: tokenOf(agent).document };
}

describe("reading the map", () => {
	it("a wall between them gives the target total cover, and shields it from a blast (p345, p347)", async () => {
		const shooter = await linkedAgent();
		const target = await linkedAgent();
		await sceneWithTokens([{ actor: shooter, x: 2, y: 2 }, { actor: target, x: 6, y: 2 }]);
		expect(wallCover(tokenOf(shooter), tokenOf(target))).toBe(0);
		await canvas.scene.createEmbeddedDocuments("Wall", [wall([450, 0, 450, 1000])]);
		await waitFor(() => wallCover(tokenOf(shooter), tokenOf(target)) === 4, { message: "total cover" });
		expect(shieldedFrom({ x: 250, y: 250 }, tokenOf(target).document)).toBe(true);
		expect(shieldedFrom({ x: 550, y: 250 }, tokenOf(target).document)).toBe(false);
		await setSetting("mapReadingCover", false);
		try {
			expect(wallCover(tokenOf(shooter), tokenOf(target))).toBe(null);
		} finally {
			await setSetting("mapReadingCover", true);
		}
	});

	it("a Vision-tagged check aimed at someone behind a wall is made as if blinded, as Anticipate's is (p101, p356; F-035)", async () => {
		const agent = await linkedAgent();
		const foe = await makeActor("npc", { system: { category: "special" }, prototypeToken: { actorLink: true } });
		await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: foe, x: 6, y: 2 }]);
		const anticipate = () => withDice(everyDie(10), () => rollQuickCheck(agent, { skill: "senseMotive", attribute: "wis", tags: ["VIS"], dc: 10, aimedAt: foe }));
		expect(outOfSight(agent, foe), "in sight").toBe(false);
		const seen = cardState(await anticipate());
		await canvas.scene.createEmbeddedDocuments("Wall", [wall([450, 0, 450, 1000])]);
		await waitFor(() => outOfSight(agent, foe), { message: "out of sight behind the wall" });
		// Blinded's −20 leaves an untrained cap of 15 at 0, and a cap below 5 bars the check (p90).
		const behind = Math.max(0, seen.cap - 20);
		expect(behind, `cap ${seen.cap} in sight`).toBeLessThan(5);
		await refusedWith("spycraft.check.capTooLow", { cap: behind }, anticipate);
	});

	it("rolls read the scene's terrain, its light and the odds (p174, p208, p353)", async () => {
		const agent = await linkedAgent();
		const friend = await linkedAgent();
		const foe = await makeActor("npc", { system: { category: "special" } });
		const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;
		await sceneWithTokens([
			{ actor: agent, x: 2, y: 2, disposition: FRIENDLY }, { actor: friend, x: 4, y: 2, disposition: FRIENDLY },
			{ actor: foe, x: 8, y: 2, disposition: HOSTILE }
		]);
		await canvas.scene.setFlag(SYSTEM_ID, "terrain", "arctic");
		const read = mapContext(agent);
		expect(read.terrain).toBe("arctic");
		expect(read.odds).toBe(2);
		await canvas.scene.update({ "environment.darknessLevel": 1 });
		await waitFor(() => lightAtPoint(tokenCenter(tokenOf(agent))) === "none", { message: "pitch black" });
		expect(mapContext(agent).light).toBe("none");
	});

	it("a terrified character walled in on every side has nowhere to flee (p344)", async () => {
		const agent = await linkedAgent();
		await sceneWithTokens([{ actor: agent, x: 5, y: 5 }]);
		await addStatus(agent, "terrified");
		expect(isCornered(agent)).toBe(false);
		await canvas.scene.createEmbeddedDocuments("Wall", [
			wall([480, 480, 620, 480]), wall([620, 480, 620, 620]), wall([620, 620, 480, 620]), wall([480, 620, 480, 480])
		]);
		await waitFor(() => isCornered(agent), { message: "cornered" });
	});

	it("an explosion's saves start from the walls and the move in each one's last Initiative Count (p338)", async () => {
		const { combat, combatant, token } = await agentInFight();
		stage("a Standard Move");
		await token.move([{ x: token.x + 400, y: token.y }]);
		await waitFor(() => combatant.system.moveKind === "half" && combatant.system.moveFrom, { message: "the move kept" });
		const east = { x: 1250, y: 250 };
		expect(blastMoves(east, token), "moved toward a blast to the east").toEqual({ moved: "half", toward: true });
		expect(blastMoves({ x: 50, y: 250 }, token), "away from one to the west").toEqual({ moved: "half", toward: false });
		expect(blastCover(east, token)).toBe(0);
		await canvas.scene.createEmbeddedDocuments("Wall", [wall([1000, 0, 1000, 1000])]);
		await waitFor(() => blastCover(east, token) === 4, { message: "total cover from the blast" });
		stage("the next round, before the agent's count");
		await combat.nextRound();
		await waitFor(() => combatant.system.lastMove?.kind === "half" && combatant.system.moveKind === "none", { message: "last round's move kept" });
		expect(blastMoves({ x: 50, y: 250 }, token).moved, "last round's move still counts").toBe("half");
		expect(combatant.system.lastMove.to, "where last round's move ended").toEqual(tokenCenter(token));
		await setSetting("mapReadingBlastMoves", false);
		try {
			expect(blastMoves(east, token)).toBe(null);
		} finally {
			await setSetting("mapReadingBlastMoves", true);
		}
	});

	it("a special surface uses more Speed, costs −2 Initiative and names the check it calls for (p326–327)", async () => {
		const { combatant, token } = await agentInFight();
		await canvas.scene.createEmbeddedDocuments("Region", [
			{ name: "Mud", shapes: [{ type: "rectangle", x: 300, y: 200, width: 300, height: 100 }], flags: { [SYSTEM_ID]: { surface: "mudKnee" } } },
			{ name: "Ice", shapes: [{ type: "rectangle", x: 700, y: 200, width: 100, height: 100 }], flags: { [SYSTEM_ID]: { surface: "ice" } } }
		]);
		stage("through the mud");
		// Four squares east: three of knee-deep mud at 15 ft. each, then one plain.
		await token.move([{ x: 600, y: 200 }]);
		await waitFor(() => combatant.system.travelled === 50, { message: `50 ft. of Speed used (${combatant.system.travelled})` });
		expect(combatant.system.slowedMoves).toBe(1);
		const slowed = () => combatant.system.pendingEntries.filter((entry) => entry.event === "terrain");
		expect(slowed().map((entry) => entry.value)).toEqual([-2]);
		stage("onto the ice");
		const count = game.messages.size;
		await token.move([{ x: 700, y: 200 }]);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.mapReading.surfaces.ice")), "the ice's Balance check");
		expect(combatant.system.slowedMoves, "ice costs no more Speed").toBe(1);
		expect(slowed()).toHaveLength(1);
	});
});
