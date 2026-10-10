/**
 * The last map readings (M24): the 5/10 rule for diagonals, a scene's own special surface, and naming whom a hidden or
 * fixated status is about as the token HUD switches it on (p327, p343–344).
 */
import { effectsToward, hiddenFrom, statusFocus } from "../../module/actions/conditions.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, sceneWithTokens, waitFor } from "./harness.js";
import { change, fight, fillNext, tokenOf } from "./helpers.js";

/** A linked agent, whose token the map readings find. */
const linkedAgent = () => makeActor("agent", { prototypeToken: { actorLink: true } });

/** A linked agent on square 2,2 and a foe far off, in a started fight where the foe's count comes first. */
async function agentInFight() {
	const agent = await linkedAgent();
	const foe = await makeActor("npc", { system: { category: "special" } });
	await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: foe, x: 20, y: 15 }]);
	const combat = await fight([tokenOf(agent), tokenOf(foe)], [10, 20]);
	await combat.startCombat();
	const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
	return { combatant, token: tokenOf(agent).document };
}

describe("the last map readings", () => {
	it("the grid counts diagonals 5/10 (p327)", async () => {
		await sceneWithTokens([await linkedAgent()]);
		expect(game.settings.get("core", "gridDiagonals"), "the system's diagonal rule").toBe(CONST.GRID_DIAGONALS.ALTERNATING_1);
		expect(canvas.grid.measurePath([{ x: 250, y: 250 }, { x: 450, y: 450 }]).distance, "two diagonal squares").toBe(15);
	});

	it("two diagonal squares of knee-deep mud use 45 ft. of Speed (p327)", async () => {
		const { combatant, token } = await agentInFight();
		await canvas.scene.createEmbeddedDocuments("Region", [
			{ name: "Mud", shapes: [{ type: "rectangle", x: 300, y: 300, width: 200, height: 200 }], flags: { [SYSTEM_ID]: { surface: "mudKnee" } } }
		]);
		await token.move([{ x: 400, y: 400 }]);
		await waitFor(() => combatant.system.travelled === 45, { message: `45 ft. of Speed used (${combatant.system.travelled})` });
		expect(combatant.system.slowedMoves).toBe(1);
	});

	it("a scene's surface slows a move with no Region, and a Region of plain ground lifts it (p327)", async () => {
		const { combatant, token } = await agentInFight();
		await canvas.scene.setFlag(SYSTEM_ID, "surface", "cluttered");
		await canvas.scene.createEmbeddedDocuments("Region", [
			{ name: "Path", shapes: [{ type: "rectangle", x: 500, y: 200, width: 300, height: 100 }], flags: { [SYSTEM_ID]: { surface: "plain" } } }
		]);
		// Two cluttered squares at 10 ft. each.
		await token.move([{ x: 400, y: 200 }]);
		await waitFor(() => combatant.system.travelled === 20, { message: `20 ft. through the clutter (${combatant.system.travelled})` });
		// Three squares of the plain path at 5 ft.
		await token.move([{ x: 700, y: 200 }]);
		await waitFor(() => combatant.system.travelled === 35, { message: `15 ft. more along the path (${combatant.system.travelled})` });
	});

	it("fixated switched on from the token HUD names its source, and is blinded and deafened to all else (p343)", async () => {
		const [agent, other, source] = [await linkedAgent(), await linkedAgent(), await linkedAgent()];
		await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: other, x: 4, y: 2 }, { actor: source, x: 6, y: 2 }]);
		fillNext({ choice: tokenOf(source).id });
		await agent.toggleStatusEffect("fixated", { active: true });
		await waitFor(() => agent.statuses.has("fixated"), { message: "fixated" });
		expect(statusFocus(agent, "fixated", "source")).toBe(source.uuid);
		expect(effectsToward(agent, source).attackers.all, "no edge for the source").toBe(0);
		const others = effectsToward(agent, other);
		expect(others.attackers.all, "+2 for anyone else").toBe(2);
		expect(others.tags.VIS).toBe(-8);
		expect(others.vulnerable, "vulnerable to anyone else").toBe(true);
	});

	it("hidden switched on from the token HUD hides only from those ticked (p344)", async () => {
		const [agent, seeker, bystander] = [await linkedAgent(), await linkedAgent(), await linkedAgent()];
		await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: seeker, x: 4, y: 2 }, { actor: bystander, x: 6, y: 2 }]);
		answerDialog((_dialog, element) => {
			change(element.querySelector(`[name="${tokenOf(seeker).id}"]`), true);
		});
		await agent.toggleStatusEffect("hidden", { active: true });
		await waitFor(() => agent.statuses.has("hidden"), { message: "hidden" });
		expect(hiddenFrom(agent, seeker)).toBe(true);
		expect(hiddenFrom(agent, bystander)).toBe(false);
	});
});
