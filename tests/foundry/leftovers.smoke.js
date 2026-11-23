/**
 * The leftovers pass (M11): black and white's exemplary die, gladiators' closed stand offs, an
 * NPC questioned for intel (and a steadfast one who won't talk), a known stat block opening an
 * NPC's sheet to the players who know it, Interests an agent shares with a targeted NPC, and an
 * uncoordinated group refused a Joint Action.
 */
import { grantExemplaryDie } from "../../module/actions/action-dice.js";
import { activeCampaign, saveSeason } from "../../module/actions/campaign.js";
import { jointAction } from "../../module/actions/combat-actions.js";
import { questionNpc } from "../../module/actions/disposition.js";
import { interestDialog } from "../../module/actions/interests.js";
import { forgetIntel, revealIntel } from "../../module/actions/intel.js";
import { interruptsStandOff } from "../../module/actions/stand-off.js";
import { GcDicePanel } from "../../module/apps/GcDicePanel.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, waitFor } from "./harness.js";
import { cardWith, fight, fill, loc, openWindow, tokenOf, viewScene } from "./helpers.js";
import { PLAYER_ID, givePlayer } from "./player.js";

/** Turn on the season's qualities and wait for them to apply. */
async function season(...qualities) {
	await saveSeason({ qualities, year: null });
	await waitFor(() => qualities.every((key) => activeCampaign() && (key !== "blackAndWhite" || activeCampaign().natureBonus > 0)
		&& (key !== "gladiators" || activeCampaign().noStandOffJoin)), { message: "the season's qualities" });
}

describe("leftovers", () => {
	it("black and white gives a die for an exemplary act, which isn't an award", async () => {
		await season("blackAndWhite");
		const agent = await makeActor("agent");
		await givePlayer(agent);
		const { value, awarded } = agent.system.actionDice;
		await grantExemplaryDie(agent);
		await waitFor(() => agent.system.actionDice.value === value + 1, { message: "the die" });
		expect(agent.system.actionDice.awarded, "not counted as awarded").toBe(awarded);
		await cardWith(loc("spycraft.dice.exemplaryGranted", { name: agent.name }));
		await GcDicePanel.open();
		const panel = await openWindow(`${SYSTEM_ID}-gc-dice`);
		expect(panel.element.querySelector(`[data-actor-id="${agent.id}"] [data-action=exemplary]`), "the panel's button").toBeTruthy();
		await saveSeason({ qualities: [], year: null });
	});

	it("gladiators: no one outside a stand off may attack someone in it", async () => {
		const agent = await makeActor("agent");
		const target = await makeActor("npc", { system: { category: "special" } });
		const outsider = await makeActor("agent");
		await ChatMessage.implementation.create({
			content: "<p>Smoke stand off</p>",
			flags: {
				[SYSTEM_ID]: {
					contest: {
						kind: "standOff", over: false, waiting: true, round: 1, lines: [],
						sides: [
							{ key: "a", name: agent.name, members: [{ uuid: agent.uuid, name: agent.name, hurt: 0 }] },
							{ key: "b", name: target.name, members: [{ uuid: target.uuid, name: target.name, hurt: 0 }] }
						]
					}
				}
			}
		});
		expect(interruptsStandOff(outsider, target), "allowed without gladiators").toBe(false);
		await season("gladiators");
		expect(interruptsStandOff(outsider, target), "an outsider interrupts").toBe(true);
		expect(interruptsStandOff(agent, target), "a participant doesn't").toBe(false);
		await saveSeason({ qualities: [], year: null });
	});

	it("a questioned NPC gives up Table 7.15's knowledge, and a steadfast one nothing", async () => {
		const npc = await makeActor("npc", { system: { category: "standard", grades: { competence: 3 } } });
		answerDialog((_dialog, element) => {
			fill(element, { result: 40, against: "competence" });
		});
		await questionNpc(npc);
		await cardWith(loc("spycraft.snitch.knowledge.1"));

		const loyal = await makeActor("npc", { system: { category: "standard", qualities: [{ key: "steadfast" }] } });
		await questionNpc(loyal);
		await cardWith(loc("spycraft.snitch.steadfast", { name: loyal.name }));
	});

	it("a known stat block opens the NPC's sheet to the players who know it, until it's forgotten", async () => {
		const agent = await makeActor("agent");
		await givePlayer(agent);
		// Its members are secret, so the guard's stat block is something to learn, not public record (p394–395; M143).
		const secret = "secretive";
		const organization = await makeActor("organization", {
			system: { ratings: { goals: 1, history: 1, image: 1, sites: 1, tools: 1 }, image: { goals: secret, methods: secret, leaders: secret, members: secret, sites: secret } }
		});
		const guard = await makeActor("npc", { system: { category: "standard", organization: { id: organization.id, leader: false } } });
		expect(guard.testUserPermission(game.users.get(PLAYER_ID), "LIMITED"), "hidden at first").toBe(false);
		await revealIntel(organization, [agent.uuid], { kinds: ["stats"], all: true, title: "Smoke reveal" });
		await waitFor(() => guard.ownership[PLAYER_ID] === CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED, { message: "the sheet opened to the player" });
		expect(guard.getFlag(SYSTEM_ID, "intelReaders")).toEqual([{ user: PLAYER_ID, prior: null }]);
		await forgetIntel(organization, `stats-${guard.id}`);
		await waitFor(() => !(PLAYER_ID in guard.ownership), { message: "the sheet closed again" });
		expect(guard.getFlag(SYSTEM_ID, "intelReaders")).toEqual([]);
	});

	it("an agent may claim Interests it shares with a targeted NPC for the check", async () => {
		const agent = await makeActor("agent", { system: { interests: ["Jazz", "Chess"] } });
		const npc = await makeActor("npc", { system: { interests: ["jazz"] } });
		expect(npc.system.interests.has("jazz"), "the NPC keeps its Interests").toBe(true);
		const plain = interestDialog(agent);
		expect(plain.useOptions.map((option) => option.value)).toEqual(["boost"]);
		const shared = interestDialog(agent, { shared: ["Jazz"] });
		expect(shared.useOptions.map((option) => option.value)).toEqual(["boost", "shared"]);
		expect(shared.hint).toContain("Jazz");
	});

	it("an uncoordinated NPC group can't attempt a Joint Action", async () => {
		const leader = await makeActor("npc", { system: { category: "standard", group: true, qualities: [{ key: "uncoordinated" }] } });
		const mate = await makeActor("npc", { system: { category: "standard" } });
		await viewScene([{ actor: leader }, { actor: mate }]);
		const combat = await fight([tokenOf(leader), tokenOf(mate)], [20, 10]);
		await combat.startCombat();
		const leaderCombatant = combat.combatants.find((entry) => entry.actorId === leader.id);
		const mateCombatant = combat.combatants.find((entry) => entry.actorId === mate.id);
		const count = game.messages.size;
		await jointAction(leaderCombatant, [mateCombatant]);
		expect(game.messages.size, "no Tactics check").toBe(count);
		expect(leaderCombatant.system.spent ?? 0, "no action spent").toBe(0);
	});
});
