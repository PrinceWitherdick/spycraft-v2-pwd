/**
 * M149: a fight's state. Stepping the tracker back doesn't settle a round twice, an old card doesn't charge its
 * Initiative again, a deleted attack card gives the round back, a fight that ends takes flat-footed with it, a deleted
 * token lets go of its grapple, and two hits at once both land.
 *
 * The Thug and the agents' pistols come from the compendium.
 */
import { addStatus } from "../../module/actions/conditions.js";
import { applyDamage } from "../../module/actions/damage.js";
import { rollSave } from "../../module/actions/save.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, importFromPack, it, makeActor, stage, waitFor } from "./harness.js";
import { PISTOL, SLOW, agentWithGear, attackFromSheet, everyDie, fight, linked, pause, tokensDrawn, viewScene, withDice } from "./helpers.js";

/** The agent and a Thug on a scene, the Thug hostile and targeted, in a started fight at counts 20 and 10. */
async function startedFight() {
	stage("the agent and the Thug");
	const agent = await agentWithGear([PISTOL]);
	const npc = await importFromPack("npcs", "Thug");
	await viewScene([{ actor: agent, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY }, { actor: npc, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
	const [agentToken, npcToken] = await tokensDrawn(agent, npc);
	npcToken.setTarget(true, { releaseOthers: true });
	const combat = await fight([agentToken, npcToken], [20, 10]);
	await combat.startCombat();
	const combatant = combat.combatants.find((entry) => entry.tokenId === agentToken.id);
	return { combat, combatant, agent: agentToken.actor, npcToken, pistol: agentToken.actor.items.find((item) => item.name === PISTOL) };
}

describe("m149-fight-state", () => {
	it("a round stepped back to and on again bleeds and counts once", async () => {
		const { combat, combatant, agent } = await startedFight();
		await addStatus(agent, "bleeding");
		await combat.nextRound();
		await waitFor(() => combat.round === 2 && combat.getFlag(SYSTEM_ID, "settledRound") === 1, { message: "round 1 settled" });
		const subdual = agent.system.subdual;
		const count = combatant.initiative;
		expect(subdual, "one bleed").toBeGreaterThan(0);
		await combat.previousRound();
		await waitFor(() => combat.round === 1, { message: "back in round 1" });
		await combat.nextRound();
		await waitFor(() => combat.round === 2, { message: "round 2 again" });
		await pause(800);
		expect(agent.system.subdual, "no second bleed").toBe(subdual);
		expect(combatant.initiative, "the count moved once").toBe(count);
	}, SLOW);

	it("a failed save changed a round later files no Initiative again", async () => {
		const { combat, combatant, agent } = await startedFight();
		const card = await withDice(everyDie(1), () => rollSave(agent, "fortitude", { dc: 40, reason: "Smoke save" }));
		await waitFor(() => combatant.system.pendingEntries.length > 0, { message: "the failed save's −2" });
		await combat.nextRound();
		await waitFor(() => combat.round === 2 && !combatant.system.pendingEntries.length, { message: "round 1's costs counted" });
		await card.update({ [`flags.${SYSTEM_ID}.check.reason`]: "Smoke save, changed" });
		await pause(800);
		expect(combatant.system.pendingEntries, "nothing filed anew").toHaveLength(0);
	}, SLOW);

	it("deleting an attack card gives back its half action", async () => {
		const { combatant, agent, pistol } = await startedFight();
		// In hand already, so the attack is the round's only half action: drawing it would take its own (p358).
		await pistol.update({ "system.ready": "drawn" });
		const card = await attackFromSheet(agent, pistol);
		await waitFor(() => combatant.system.spent === 1 && combatant.system.attacked, { message: "the attack charged" });
		expect(card.getFlag(SYSTEM_ID, "attackCharge")?.spent).toBe(1);
		await card.delete();
		await waitFor(() => combatant.system.spent === 0 && !combatant.system.attacked, { message: "the round given back" });
		expect(combatant.system.weaponAttacks).toHaveLength(0);
	}, SLOW);

	it("a fight deleted before anyone's turn leaves no one flat-footed", async () => {
		const agent = await makeActor("agent", { name: "Smoke Flat-footed", ...linked });
		const other = await makeActor("agent", { name: "Smoke Flat-footed 2", ...linked });
		await viewScene([agent, other]);
		const tokens = await tokensDrawn(agent, other);
		const combat = await fight(tokens, [20, 10]);
		await combat.startCombat();
		await waitFor(() => other.statuses.has("flatFooted"), { message: "flat-footed at the start" });
		await combat.delete();
		await waitFor(() => !agent.statuses.has("flatFooted") && !other.statuses.has("flatFooted"), { message: "flat-footed gone" });
	}, SLOW);

	it("a deleted token lets go of the character it held", async () => {
		const held = await makeActor("agent", { name: "Smoke Held", ...linked });
		const npc = await importFromPack("npcs", "Thug");
		await viewScene([held, npc]);
		const [heldToken, npcToken] = await tokensDrawn(held, npc);
		const holder = npcToken.actor;
		await holder.update({ [`flags.${SYSTEM_ID}.grapple`]: { holding: [held.uuid] } });
		await held.update({ [`flags.${SYSTEM_ID}.grapple`]: { heldBy: [holder.uuid] } });
		await addStatus(held, "held");
		await npcToken.document.delete();
		await waitFor(() => !held.statuses.has("held") && !held.getFlag(SYSTEM_ID, "grapple")?.heldBy?.length, { message: "the hold let go" });
		expect(heldToken.document.actor.statuses.has("held")).toBe(false);
	}, SLOW);

	it("two hits on one character at once both land", async () => {
		const agent = await makeActor("agent", { name: "Smoke Two Hits", ...linked });
		// A Career Level 0 agent has 6 vitality (p29), so the two hits fit in it with none left over for the wounds.
		const before = agent.system.vitality.value;
		const wounds = agent.system.wounds.value;
		expect(before, "room for both hits").toBeGreaterThanOrEqual(5);
		await Promise.all([
			applyDamage(agent, { amounts: [2], types: ["lethal"], ignoreDr: true, silent: true }),
			applyDamage(agent, { amounts: [3], types: ["lethal"], ignoreDr: true, silent: true })
		]);
		await waitFor(() => agent.system.vitality.value === before - 5, { message: "both hits on the vitality" });
		expect(agent.system.wounds.value, "no wounds").toBe(wounds);
	}, SLOW);
});
