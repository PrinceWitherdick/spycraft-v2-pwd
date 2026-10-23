/**
 * M44's combat actions (combatA): a feat that makes an action cheaper once a round with a 2-to-1 advantage read from
 * the map, an action that opens a final attack and refuses without the advantage, a side's Initiative Counts and
 * bonus dice as a fight starts, and a side that can't be flanked and has cover wherever it stands.
 */
import { targetSituation } from "../../module/actions/attack.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { addStatus } from "../../module/actions/conditions.js";
import { startManeuver } from "../../module/actions/maneuvers.js";
import { cardState } from "../../module/chat/check-card.js";
import { describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
import { everyDie, fight, giveFeats, newMessage, releaseTargets, tokenOf, tokensDrawn, viewScene, withDice } from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/**
 * An agent, the friendly agents beside them and hostile NPCs on a scene, in a fight started on the agent's turn.
 * @param {object} [options]
 * @param {number} [options.allies=1]
 * @param {number} [options.foes=1]
 * @param {(agent: Actor) => Promise<void>} [options.before] Done to the agent before the fight starts.
 */
async function battle({ allies = 1, foes = 1, before = null } = {}) {
	releaseTargets();
	const agent = await makeActor("agent", { system: { skills: { manipulate: { bought: [4] } } } });
	if (before) await before(agent);
	const friends = await Promise.all(Array.from({ length: allies }, () => makeActor("agent")));
	const npcs = await Promise.all(Array.from({ length: foes }, () => makeActor("npc", { system: { category: "special" } })));
	await viewScene([
		{ actor: agent, x: 2, y: 2, disposition: FRIENDLY },
		...friends.map((actor, index) => ({ actor, x: 2, y: 4 + index * 2, disposition: FRIENDLY })),
		// The first opponent beside the agent, in reach of an unarmed attack.
		...npcs.map((actor, index) => ({ actor, x: 3 + index * 2, y: 2, disposition: HOSTILE }))
	]);
	await tokensDrawn(agent, ...friends, ...npcs);
	const tokens = [agent, ...friends, ...npcs].map(tokenOf);
	const combat = await fight(tokens, tokens.map((_token, index) => 20 - index * 5));
	await combat.startCombat();
	const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
	return { agent, friends, npcs, combat, combatant };
}

describe("m44 combat actions", () => {
	it("Containment Mastery makes a Taunt free once a round while the map shows 2 to 1 (p174)", async () => {
		const { agent, npcs, combatant } = await battle({ allies: 1, foes: 1, before: (actor) => giveFeats(actor, ["Containment Mastery"]) });
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "actionTime"), { message: "the feat's rule" });
		tokenOf(npcs[0]).setTarget(true, { releaseOthers: true });
		stage("the free Taunt");
		await startManeuver(agent, "taunt");
		await waitFor(() => agent.system.featUses.some((record) => record.used === 1), { message: "the use spent" });
		expect(combatant.system.spent, "no half action charged").toBe(0);
		stage("the second Taunt");
		await startManeuver(agent, "taunt");
		await waitFor(() => combatant.system.spent === 1, { message: `a half action charged (${combatant.system.spent})` });
	});

	it("Fire-Team Supremacy's action opens a free final attack with 2 to 1, and refuses without it (p176)", async () => {
		const alone = await battle({ allies: 0, foes: 2, before: (actor) => giveFeats(actor, ["Fire-Team Supremacy"]) });
		const rule = () => alone.agent.system.rules.find((entry) => entry.key === "fireTeamFinal");
		await waitFor(rule, { message: "the action" });
		expect(await useFeatAction(alone.agent, rule().ref), "refused at 1 to 2").toBe(false);
		expect(alone.agent.system.featUses).toHaveLength(0);

		const { agent, npcs } = await battle({ allies: 2, foes: 1, before: (actor) => giveFeats(actor, ["Fire-Team Supremacy"]) });
		const action = () => agent.system.rules.find((entry) => entry.key === "fireTeamFinal");
		await waitFor(action, { message: "the action" });
		tokenOf(npcs[0]).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		stage("the final attack");
		expect(await withDice(everyDie(15), () => useFeatAction(agent, action().ref))).toBe(true);
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(cardState(card).attack.finalFrom).toBe("feat");
		await waitFor(() => agent.system.featUses.some((record) => record.used === 1), { message: "the use spent" });
		expect(await useFeatAction(agent, action().ref), "once a round").toBe(false);
	});

	it("raises the side's Initiative Counts and gives bonus dice as the fight starts (Stratagem, Hot-Blooded, p83, p73)", async () => {
		const before = async (actor) => {
			await actor.createEmbeddedDocuments("Item", [{
				name: "Smoke Rally", type: "feat",
				system: { rules: [{ id: "count", kind: "effect", key: "roundInitiative", value: 2 }, { id: "dice", kind: "effect", key: "combatStartDice", value: 1 }] }
			}]);
			await waitFor(() => actor.system.featEffects?.roundInitiative === 2, { message: "the effect" });
		};
		let dice = null;
		const { agent, friends, npcs, combat } = await battle({
			allies: 1, foes: 1, before: async (actor) => {
				await before(actor);
				dice = actor.system.actionDice.value;
			}
		});
		const count = (actor) => combat.combatants.find((entry) => entry.actorId === actor.id).initiative;
		await waitFor(() => count(agent) === 22 && count(friends[0]) === 17, { message: `the counts (${count(agent)}, ${count(friends[0])})` });
		expect(count(npcs[0]), "the opponents' untouched").toBe(10);
		await waitFor(() => agent.system.actionDice.value === dice + 1, { message: "the bonus die" });
	});

	it("a side that can't be flanked, with cover wherever it stands (Ten Against Ten Thousand, Horde Basics, p84, p176)", async () => {
		const { agent, npcs } = await battle({ allies: 0, foes: 1 });
		const npc = npcs[0];
		const target = { token: tokenOf(npc), actor: npc };
		expect(targetSituation(agent, target, tokenOf(agent)).coverStep).toBe(0);
		await npc.createEmbeddedDocuments("Item", [{
			name: "Smoke Phalanx", type: "feat",
			system: { rules: [{ id: "flank", kind: "effect", key: "sideNeverFlanked", value: true }, { id: "cover", kind: "effect", key: "sideCover", value: { steps: 2 } }] }
		}]);
		await waitFor(() => npc.system.featEffects?.sideNeverFlanked, { message: "the NPC's effects" });
		await addStatus(npc, "flanked");
		const situation = targetSituation(agent, target, tokenOf(agent));
		expect(situation.coverStep, "½ cover").toBe(2);
		expect(situation.flankedStatus, "the flanked status ignored").toBe(false);
		expect(situation.flanksWith({ melee: true, reach: 5 })).toBe(false);
	});
});
