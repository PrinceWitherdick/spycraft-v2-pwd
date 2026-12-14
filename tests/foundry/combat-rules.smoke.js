/**
 * Combat rules that don't read the map (M15): movement charged as actions and a Run that leaves the runner
 * flat-footed, Withdraw, standing up flat-footed, Coup de Grace, underwater penalties, suffocation and Terminal
 * Situations.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { estimateTargets } from "../../module/actions/attack-estimate.js";
import { weaponRange } from "../../module/actions/attack/weapons.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { terminalSituation, withdrawCombatant } from "../../module/actions/combat-actions.js";
import { startManeuver } from "../../module/actions/maneuvers.js";
import { addStatus, removeStatuses } from "../../module/actions/conditions.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, messagesSince, stage, waitFor } from "./harness.js";
import { RIFLE, agentWithGear, clickCard, everyDie, fight, fillNext, newMessage, tokenOf, tokensDrawn, viewScene, withDice } from "./helpers.js";

/** An agent and a Thug NPC on a scene, in a started fight with the agent acting first. */
async function battle() {
	const agent = await makeActor("agent", { system: { skills: { athletics: { bought: [2] } } } });
	const npc = await makeActor("npc", { system: { category: "special" } });
	await viewScene([{ actor: agent, x: 2, y: 2, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY }, { actor: npc, x: 10, y: 10, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
	const combat = await fight([tokenOf(agent), tokenOf(npc)], [20, 10]);
	await combat.startCombat();
	const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
	return { agent, npc, combat, combatant };
}

describe("combat rules", () => {
	it("charges a round's movement as actions, and a Run leaves the runner flat-footed (p327, p361)", async () => {
		const { agent, combatant } = await battle();
		const token = tokenOf(agent);
		const speed = agent.system.speed;
		stage("a standard move");
		await token.document.move([{ x: token.document.x + 4 * canvas.grid.size, y: token.document.y }]);
		await waitFor(() => combatant.system.movedHalves === 1, { message: "a half action charged" });
		stage("a run");
		const squares = Math.ceil((2 * speed) / canvas.grid.distance);
		await token.document.move([{ x: token.document.x, y: token.document.y + squares * canvas.grid.size }]);
		await waitFor(() => combatant.system.movedHalves === 2 && agent.statuses.has("flatFooted"), {
			message: `the Run (speed ${speed}, travelled ${combatant.system.travelled}, halves ${combatant.system.movedHalves}, statuses ${[...agent.statuses]})`
		});
	});

	it("Withdraw costs a full action and covers the move after it (p363)", async () => {
		const { combatant } = await battle();
		await withdrawCombatant(combatant);
		await waitFor(() => combatant.system.withdrawing && combatant.system.spent === 2 && combatant.system.movedHalves === 2, { message: "the Withdraw" });
	});

	it("standing up leaves a character flat-footed (p362)", async () => {
		const { agent } = await battle();
		await addStatus(agent, "prone");
		await removeStatuses(agent, ["prone"]);
		await waitFor(() => agent.statuses.has("flatFooted"), { message: "flat-footed" });
	});

	it("a Coup de Grace against a helpless target lands a free critical the target must survive (p358)", async () => {
		const agent = await makeActor("agent");
		const npc = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: npc, x: 6, y: 5 }]);
		await tokensDrawn(agent, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		await addStatus(npc, "helpless");
		const count = game.messages.size;
		fillNext({ action: "coupDeGrace", coupMode: "critical" });
		await withDice(everyDie(20), () => rollAttack(agent));
		const card = await newMessage(count, (message) => cardState(message)?.attack?.action === "coupDeGrace", "the Coup de Grace card");
		expect(cardState(card).attack.freeCritical).toBe(true);
		expect(cardState(card).attack.damage.onHit.some((entry) => entry.save?.consequence === "coupDeGrace")).toBe(true);
	});

	it("underwater, skill checks take the Athletics-based penalty but Swim doesn't (p351)", async () => {
		// A check without the Hearing tag: under the water a Hearing-tagged check's cap is 20 lower too (p353; M115).
		const agent = await makeActor("agent");
		await addStatus(agent, "underwater");
		fillNext({ dc: "10" });
		const message = await withDice(everyDie(10), () => rollSkillCheck(agent, "athletics", { check: "climb" }));
		expect(cardState(message).modifiers.find((modifier) => modifier.label === "conditions")?.value).toBe(-4);
	});

	it("underwater, a submersible rifle fires at half the penalty, to 5 increments, with no Autofire, Strafe or Burst (SUB; F-063)", async () => {
		const agent = await agentWithGear();
		const npc = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 2, y: 4 }, { actor: npc, x: 4, y: 4 }]);
		await tokensDrawn(agent, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const rifle = agent.items.find((item) => item.name === RIFLE);
		await rifle.update({ "system.qualities": "SUB (50 ft.)" });
		await addStatus(agent, "underwater");
		// The targeting readout reads it as the roll does: not barred, and its reach capped at 5 increments.
		const npcToken = tokenOf(npc);
		const [read] = estimateTargets(agent, tokenOf(agent), [{ token: npcToken, actor: npcToken.actor }]);
		const estimate = read.estimates.find((entry) => entry.id === rifle.id);
		expect(estimate.flags ?? [], "a submersible weapon isn't barred underwater").not.toContain("underwater");
		const dry = weaponRange(rifle.system, rifle.system.category, { thrown: 0, strMod: agent.system.attributes.str.mod, effects: {} });
		expect(dry.limit, "the rifle reaches past 5 increments dry").toBeGreaterThan(5);
		expect(estimate.maxFeet).toBe(dry.increment * 5);
		let actions = [];
		let tricks = [];
		answerDialog((_dialog, element) => {
			actions = [...element.querySelectorAll("[name=action] option")].map((option) => option.value);
			tricks = [...element.querySelectorAll("[name=trick] option")].map((option) => option.value);
		});
		const count = game.messages.size;
		await withDice(everyDie(10), () => rollAttack(agent, { weapon: rifle.id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(actions).not.toContain("autofire");
		expect(actions).not.toContain("strafe");
		expect(tricks).not.toContain("burst");
		// An agent with no Athletics ranks takes −4 underwater; the submersible rifle halves it.
		expect(cardState(card).modifiers.find((modifier) => modifier.label === "conditions")?.value).toBe(-2);
	});

	it("a carried camouflaged weapon offers +1 to hide it or ambush with it in its terrain (CMF; F-063)", async () => {
		const { actorRules } = await import("../../module/actions/feat-rules.js");
		const agent = await agentWithGear();
		const rifle = agent.items.find((item) => item.name === RIFLE);
		await rifle.update({ "system.qualities": "CMF (jungle)" });
		const rule = await waitFor(() => actorRules(agent).find((entry) => entry.ref?.startsWith("camouflaged/")), { message: "the camouflage rule" });
		expect(rule).toMatchObject({ kind: "modifier", value: 1, when: { check: ["sneak.stashItemScenery", "tactics.ambush"], ask: true } });
		await rifle.update({ "system.carried": false });
		expect(actorRules(agent).some((entry) => entry.ref?.startsWith("camouflaged/")), "only while carried").toBe(false);
	});

	it("a failed held breath knocks a standard character out (p351)", async () => {
		const npc = await makeActor("npc", { system: { category: "standard" } });
		await addStatus(npc, "holdingBreath");
		const { advanceHazards } = await import("../../module/actions/hazards.js");
		await viewScene([{ actor: npc, x: 4, y: 4 }]);
		// Past 2 × Con rounds, and every save failing.
		await npc.setFlag(SYSTEM_ID, "hazards", { acid: [], burning: null, contagions: [], breath: { rounds: 40, saves: 0 } });
		await withDice(everyDie(1), () => advanceHazards(canvas.scene));
		// An NPC's token is unlinked, so the status lands on the token's own actor.
		await waitFor(() => tokenOf(npc).actor.statuses.has("unconscious"), { message: "unconscious" });
	});

	it("a Terminal Situation costs the opponent a die and knocks the victim out (p352)", async () => {
		const agent = await makeActor("agent", { system: { actionDice: { value: 2 } } });
		const victim = await makeActor("npc", { system: { category: "special" } });
		await addStatus(victim, "helpless");
		const count = game.messages.size;
		expect(await terminalSituation(agent, victim, "unconscious")).toBe(true);
		await waitFor(() => victim.statuses.has("unconscious") && agent.system.actionDice.value === 1, { message: "the knockout" });
		expect(messagesSince(count).length).toBeGreaterThan(0);
	});
});

describe("combat maneuvers", () => {
	it("a Trip is an opposed Acrobatics check, and winning leaves the target sprawled (p363)", async () => {
		const agent = await makeActor("agent", { system: { skills: { acrobatics: { bought: [4] } } } });
		const npc = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: npc, x: 6, y: 5 }]);
		await tokensDrawn(agent, npc);
		const target = tokenOf(npc);
		target.setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		await startManeuver(agent, "trip");
		const contest = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.contest?.kind === "maneuver", "the Trip card");
		// Each side's card must post while its dice are fixed, so wait for it inside withDice.
		const sideCards = () => messagesSince(count).filter((message) => cardState(message)?.contest?.message === contest.id).length;
		await withDice(everyDie(20), async () => {
			await clickCard(contest, "[data-contest-action=roll][data-side=a]");
			await waitFor(() => sideCards() === 1, { message: "the actor's check" });
		});
		await withDice(everyDie(2), async () => {
			await clickCard(contest, "[data-contest-action=roll][data-side=b]");
			await waitFor(() => sideCards() === 2, { message: "the target's check" });
		});
		await waitFor(() => messagesSince(count).filter((message) => cardState(message)?.contest?.message === contest.id).length === 2, { message: "both checks" });
		const actorCard = messagesSince(count).find((message) => cardState(message)?.contest?.message === contest.id && cardState(message).skill === "acrobatics"
			&& cardState(message).actor === agent.uuid);
		expect(Boolean(actorCard), "the actor's Acrobatics check").toBe(true);
		await clickCard(contest, "[data-contest-action=resolve]");
		const over = await waitFor(() => game.messages.get(contest.id)?.flags?.[SYSTEM_ID]?.contest?.over ? game.messages.get(contest.id) : null, { message: "the contest over" });
		const lines = over.flags[SYSTEM_ID].contest.lines ?? [];
		await waitFor(() => target.actor.statuses.has("sprawled"), { message: `the target sprawled: ${JSON.stringify(lines)} ${[...target.actor.statuses]}` });
	});
});
