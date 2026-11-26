/**
 * M150: actions and conditions against the book. One gate for maneuvers, held characters, stance changes as half
 * actions, and late arrivals.
 *
 * The Thug comes from the compendium.
 */
import { aimCombatant } from "../../module/actions/combat-actions.js";
import { addStatus } from "../../module/actions/conditions.js";
import { startManeuver } from "../../module/actions/maneuvers.js";
import { answerDialog, describe, expect, importFromPack, it, makeActor, waitFor } from "./harness.js";
import { SLOW, fight, linked, pause, tokensDrawn, viewScene, warnedBy } from "./helpers.js";

/** An agent beside a hostile Thug, targeted, in a started fight on the agent's turn. */
async function besideThug() {
	const agent = await makeActor("agent", { name: "Smoke M150 Agent", ...linked });
	const npc = await importFromPack("npcs", "Thug");
	await viewScene([{ actor: agent, x: 5, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
	const [agentToken, npcToken] = await tokensDrawn(agent, npc);
	npcToken.setTarget(true, { releaseOthers: true });
	const combat = await fight([agentToken, npcToken], [20, 10]);
	await combat.startCombat();
	const combatant = combat.combatants.find((entry) => entry.tokenId === agentToken.id);
	return { agent, combat, combatant, npcToken };
}

describe("m150-actions", () => {
	it("a stunned character can't Trip (p325, p344)", async () => {
		const { agent } = await besideThug();
		await addStatus(agent, "stunned");
		let posted;
		await warnedBy(async () => {
			posted = await startManeuver(agent, "trip");
		}, "the can't-act warning");
		expect(posted ?? null, "no Trip card").toBe(null);
	}, SLOW);

	it("a held character can't Aim (p344)", async () => {
		const { agent, combatant } = await besideThug();
		await addStatus(agent, "held");
		await warnedBy(() => aimCombatant(combatant), "the barred-action warning");
		expect(combatant.system.spent, "nothing spent").toBe(0);
	}, SLOW);

	it("crouching on one's own turn is a half action (p355)", async () => {
		const { agent, combatant } = await besideThug();
		await addStatus(agent, "crouched");
		await waitFor(() => combatant.system.spent === 1, { message: "the Crouch's half action" });
	}, SLOW);

	it("someone caught out joining a fight under way is flat-footed and rolls Initiative (p325)", async () => {
		const { combat } = await besideThug();
		const late = await makeActor("agent", { name: "Smoke Late Arrival", ...linked });
		const token = (await canvas.scene.createEmbeddedDocuments("Token", [(await late.getTokenDocument({ x: 900, y: 500 })).toObject()]))[0];
		answerDialog(() => "no");
		const [added] = await combat.createEmbeddedDocuments("Combatant", [{ tokenId: token.id, sceneId: canvas.scene.id, actorId: late.id }]);
		await waitFor(() => late.statuses.has("flatFooted"), { message: "flat-footed" });
		await waitFor(() => Number.isFinite(combat.combatants.get(added.id)?.initiative), { message: "their Initiative rolled" });
		await pause(300);
	}, SLOW);
});
