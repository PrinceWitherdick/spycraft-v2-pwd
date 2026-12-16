/**
 * M64: maneuvers, second pass. Next-attack bonuses from a beaten Taunt (p363), Bull Rush's push (p356), the tricks
 * made with a maneuver (Hip Toss, Sweep, Torpedo, Fake Out, One Warning; p187–191), and CQB Supremacy's final attack
 * after a failed Threaten (p184), taken from the resolved contest card.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { startManeuver } from "../../module/actions/maneuvers.js";
import { roundDefense } from "../../module/actions/stance-moves.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, messagesSince, waitFor } from "./harness.js";
import {
	agentWithGear, clickCard, everyDie, fight, fillNext, giveFeats, newMessage, PISTOL, releaseTargets, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

const contestOf = (message) => message?.flags?.[SYSTEM_ID]?.contest ?? null;
const damageFlag = (message) => message.flags?.[SYSTEM_ID]?.damage ?? null;
const isAttack = (message) => cardState(message)?.attack;

/** A feat of the test's own, carrying these rules. */
const ownFeat = (actor, name, rules) => actor.createEmbeddedDocuments("Item", [{ name, type: "feat", system: { rules, waived: true } }]);

/** The square a token stands in. */
const squareOf = (actor) => {
	const token = tokenOf(actor).document;
	return { x: Math.round(token.x / canvas.scene.grid.size), y: Math.round(token.y / canvas.scene.grid.size) };
};

/**
 * An agent beside a special NPC (the agent at 5,5, the NPC at 6,5), the NPC targeted, in a started combat if asked.
 * `others` stand on the NPC's far side (7,5, then 6,6), so a test can try one move with and without a feat.
 */
async function face({ combat = false, agent = null, others = [] } = {}) {
	releaseTargets();
	const self = agent ?? await makeActor("agent");
	const npc = await makeActor("npc", { system: { category: "special" } });
	const beside = [{ x: 7, y: 5 }, { x: 6, y: 6 }];
	await viewScene([
		{ actor: self, x: 5, y: 5, disposition: FRIENDLY }, { actor: npc, x: 6, y: 5, disposition: HOSTILE },
		...others.map((actor, index) => ({ actor, ...beside[index], disposition: FRIENDLY }))
	]);
	await tokensDrawn(self, npc, ...others);
	tokenOf(npc).setTarget(true, { releaseOthers: true });
	let fightOn = null;
	if (combat) {
		fightOn = await fight([tokenOf(self), tokenOf(npc)], [20, 10]);
		await fightOn.startCombat();
	}
	const combatantFor = (actor) => fightOn?.combatants.find((entry) => entry.actorId === actor.id) ?? null;
	// The NPC's token isn't linked: what the maneuvers do lands on its token's actor.
	return { agent: self, npc, foe: tokenOf(npc).actor, combat: fightOn, combatantFor };
}

/** Mark the agent's attacks as having hurt the foe this fight, as a Threaten needs (p363, M77). */
const hurtByAgent = (foe, agent, combat) => foe.setFlag(SYSTEM_ID, "hurtBy", { combat: combat?.id ?? "", by: [agent.uuid] });

/**
 * Start a maneuver (picking a trick, if given), roll both sides at set naturals and resolve it.
 * @returns {Promise<ChatMessage>} The contest card, resolved.
 */
async function maneuver(actor, key, { trick = null, actorRoll = 20, targetRoll = 2 } = {}) {
	const count = game.messages.size;
	if (trick !== null) fillNext({ choice: trick });
	await startManeuver(actor, key);
	const contest = await newMessage(count, (message) => contestOf(message)?.kind === "maneuver", `the ${key} card`);
	const sideCards = () => messagesSince(count).filter((message) => cardState(message)?.contest?.message === contest.id).length;
	await withDice(everyDie(actorRoll), async () => {
		await clickCard(contest, "[data-contest-action=roll][data-side=a]");
		await waitFor(() => sideCards() === 1, { message: "the actor's check" });
	});
	await withDice(everyDie(targetRoll), async () => {
		await clickCard(contest, "[data-contest-action=roll][data-side=b]");
		await waitFor(() => sideCards() === 2, { message: "the target's check" });
	});
	await clickCard(game.messages.get(contest.id), "[data-contest-action=resolve]");
	return waitFor(() => (contestOf(game.messages.get(contest.id))?.over ? game.messages.get(contest.id) : null), { message: "the contest over" });
}

describe("M64 maneuvers", () => {
	it("an opponent who beats a Taunt gains +1 with their next attack on the taunter, used by that attack (p363)", async () => {
		const { agent, npc, combatantFor } = await face({ combat: true });
		const over = await maneuver(agent, "taunt", { actorRoll: 2, targetRoll: 20 });
		expect(contestOf(over).lines.join(" ")).toContain("+1");
		const theirs = combatantFor(npc);
		await waitFor(() => theirs.system.nextAttacks.length === 1, { message: "the bonus held" });
		const [held] = theirs.system.nextAttacks;
		expect([held.opponent, held.value, held.until]).toEqual([agent.uuid, 1, null]);
		// The NPC's attack on the agent takes it, and uses it up.
		releaseTargets();
		tokenOf(agent).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		fillNext({ action: "standardAttack" });
		await withDice(everyDie(10), () => rollAttack(tokenOf(npc).actor));
		const card = await newMessage(count, isAttack, "the NPC's attack");
		expect(cardState(card).modifiers.some((modifier) => String(modifier.name ?? "").includes("Taunt") && modifier.value === 1), JSON.stringify(cardState(card).modifiers)).toBe(true);
		await waitFor(() => theirs.system.nextAttacks.length === 0, { message: "the bonus used" });
	});

	it("a won Bull Rush pushes the target back a square and more for the margin, then sprawls them (p356)", async () => {
		const agent = await makeActor("agent", { system: { skills: { athletics: { bought: [4] } } } });
		const { npc, foe } = await face({ agent });
		const over = await maneuver(agent, "bullRush", { actorRoll: 20, targetRoll: 2 });
		await waitFor(() => foe.statuses.has("sprawled"), { message: `sprawled: ${contestOf(over).lines.join(" | ")}` });
		await waitFor(() => squareOf(npc).x >= 8, { message: `pushed 2 or more squares (at ${JSON.stringify(squareOf(npc))}): ${contestOf(over).lines.join(" | ")}` });
		expect(squareOf(npc).y).toBe(5);
	});

	it("Hip Toss: a won Trip also deals unarmed damage and asks for a Fortitude save (p191)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Wrestling Moves"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "hipToss" && rule.win), { message: "the trick" });
		const { foe } = await face({ agent });
		const count = game.messages.size;
		const over = await maneuver(agent, "trip", { trick: "hipToss" });
		expect(contestOf(over).trick?.key).toBe("hipToss");
		await waitFor(() => foe.statuses.has("sprawled"), { message: "sprawled" });
		const damage = await waitFor(() => messagesSince(count).find((message) => damageFlag(message)?.target === foe.uuid), { message: "the unarmed damage card" });
		expect(damageFlag(damage).weapon).toContain("Hip Toss");
		const save = await waitFor(() => messagesSince(count).find((message) => cardState(message)?.save?.key === "fortitude"), { message: "the Fortitude save" });
		expect(cardState(save).save.consequence?.condition).toBe("fatigued");
	});

	it("A won Trip on someone who'd be prone in place of sprawled says prone (p190; F-176)", async () => {
		const agent = await makeActor("agent");
		const { foe } = await face({ agent });
		await ownFeat(foe, "Smoke Prone Stance", [{ id: "prone", kind: "effect", key: "sprawlProne", value: true }]);
		await waitFor(() => foe.system.featEffects?.sprawlProne, { message: "the stance's effect" });
		const over = await maneuver(agent, "trip");
		await waitFor(() => foe.statuses.has("prone"), { message: "prone" });
		const said = contestOf(over).lines.join(" ");
		expect(said).toContain(game.i18n.localize("spycraft.conditions.prone"));
		expect(said).not.toContain(game.i18n.localize("spycraft.conditions.sprawled"));
	});

	it("Sweep: a lost Trip leaves the tripper standing (p187)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Kicking Basics"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "sweep" && rule.spare), { message: "the trick" });
		const plain = await makeActor("agent");
		await face({ agent, others: [plain] });
		const over = await maneuver(agent, "trip", { trick: "sweep", actorRoll: 5, targetRoll: 15 });
		expect(contestOf(over).lines[0]).not.toContain(agent.name);
		expect(agent.statuses.has("flatFooted"), "not flat-footed").toBe(false);
		// Without the trick, the same loss leaves them flat-footed.
		await maneuver(plain, "trip", { actorRoll: 5, targetRoll: 15 });
		await waitFor(() => plain.statuses.has("flatFooted"), { message: "flat-footed without Sweep" });
	});

	it("Torpedo's Bull Rush is made at +2 and deals twice the unarmed damage (p189)", async () => {
		const agent = await makeActor("agent");
		await ownFeat(agent, "Smoke Torpedo", [{
			id: "torpedo", kind: "trick", key: "torpedo", text: "Torpedo", group: "unarmed", actions: ["bullRush"], modifier: 2,
			win: { damage: { from: "unarmed", times: 2 } }
		}]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "torpedo"), { message: "the trick" });
		const { foe } = await face({ agent });
		const count = game.messages.size;
		const over = await maneuver(agent, "bullRush", { trick: "torpedo" });
		expect(contestOf(over).sides[0].modifiers.some((modifier) => modifier.name === "Torpedo" && modifier.value === 2)).toBe(true);
		const damage = await waitFor(() => messagesSince(count).find((message) => damageFlag(message)?.target === foe.uuid && String(damageFlag(message).weapon).includes("Torpedo")), { message: "Torpedo's damage" });
		expect(damageFlag(damage).formula).toContain("* 2");
	});

	it("Fake Out: a won Feint gives +2 Defense against that target for 1 full round (p187)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Brawling Moves"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "fakeOut"), { message: "the trick" });
		const { foe } = await face({ agent, combat: true });
		await maneuver(agent, "feint", { trick: "fakeOut" });
		await waitFor(() => roundDefense(agent, foe) === 2, { message: "the Defense bonus" });
		expect(roundDefense(agent, agent)).toBe(0);
	});

	it("One Warning threatens an opponent the agent hasn't hurt, once per opponent a combat (p189)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Spirit Moves"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "oneWarning" && rule.oncePerOpponent), { message: "the trick" });
		// The NPC hasn't been hurt: the trick still reaches it (M77 review).
		const { npc, combatantFor } = await face({ agent, combat: true });
		await maneuver(agent, "threaten", { trick: "oneWarning" });
		await waitFor(() => Object.keys(combatantFor(npc).system.maneuvered ?? {}).some((key) => key.startsWith("trick-oneWarning")), { message: "the use marked" });
		const count = game.messages.size;
		fillNext({ choice: "oneWarning" });
		expect(await startManeuver(agent, "threaten") instanceof ChatMessage, "refused").toBe(false);
		expect(messagesSince(count).some((message) => contestOf(message)), "no second contest").toBe(false);
	});

	it("CQB Supremacy: a failed Threaten with a readied pistol offers 1 final attack on the target (p184)", async () => {
		const agent = await agentWithGear([PISTOL]);
		await agent.items.find((item) => item.name === PISTOL).update({ "system.ready": "drawn" });
		await giveFeats(agent, ["CQB Supremacy"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "threatenLostAttack"), { message: "the rider" });
		const { foe, combat } = await face({ agent, combat: true });
		await hurtByAgent(foe, agent, combat);
		const over = await maneuver(agent, "threaten", { actorRoll: 2, targetRoll: 20 });
		const followUp = contestOf(over).followUps?.find((entry) => entry.kind === "finalAttack");
		expect(followUp, JSON.stringify(contestOf(over))).toBeTruthy();
		const count = game.messages.size;
		fillNext({});
		await clickCard(game.messages.get(over.id), "[data-contest-action=finalAttack]");
		const card = await newMessage(count, isAttack, "the final attack");
		expect(cardState(card).attack.finalFrom).toBe("feat");
		expect(cardState(card).attack.target?.uuid).toBe(foe.uuid);
		await waitFor(() => contestOf(game.messages.get(over.id)).followUps.every((entry) => entry.used), { message: "the follow-up used" });
	});
});
