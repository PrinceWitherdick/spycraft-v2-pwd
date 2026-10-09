/**
 * Reading the map (M22): cover from walls, walls that stop a blast, terrain, light, numerical advantage and a
 * terrified character with nowhere to flee, each behind its world setting.
 */
import { addStatus } from "../../module/actions/conditions.js";
import { tokenCenter } from "../../module/actions/area.js";
import { isCornered, lightAtPoint, mapContext, shieldedFrom, wallCover } from "../../module/actions/map-reading.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, sceneWithTokens, waitFor } from "./harness.js";
import { setSetting, tokenOf } from "./helpers.js";

/** A wall that blocks movement, sight, light and sound, from one point to another (in pixels). */
const wall = (c) => ({
	c, move: CONST.WALL_MOVEMENT_TYPES.NORMAL, sight: CONST.WALL_SENSE_TYPES.NORMAL,
	light: CONST.WALL_SENSE_TYPES.NORMAL, sound: CONST.WALL_SENSE_TYPES.NORMAL
});

/** A linked agent, whose token the map readings find. */
const linkedAgent = () => makeActor("agent", { prototypeToken: { actorLink: true } });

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
});
