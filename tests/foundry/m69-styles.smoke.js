/**
 * M69: style moves, third pass. Tricks that move before their attack (p187, p189), Turning Punch's doubled dodge
 * (p187), One Finger and Curb Stomp's targets (p187, p190), DR against an opponent close by (p186, p189), Whirling
 * Stance's flanks (p181), Guard Stance's Tumble (p190), Open Stance's free Trip (p191) and Striking Stance's attack as
 * an opponent comes near (p181).
 */
import { rollAttack, targetSituation } from "../../module/actions/attack.js";
import { rollSkillCheck } from "../../module/actions/check.js";
import { addStatus, removeStatuses } from "../../module/actions/conditions.js";
import { enterStance, leaveStance } from "../../module/actions/feat-rules.js";
import { roundDodge, setRoundDodge } from "../../module/actions/stance-moves.js";
import { closeDrAgainst, moveThenAttack } from "../../module/actions/style-moves.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, messagesSince, waitFor } from "./harness.js";
import { giveItems } from "./harness.js";
import {
	agentWithGear, cardElement, clickCard, everyDie, fight, fillNext, giveFeats, linked, loc, newMessage, releaseTargets, tokenOf, tokensDrawn, viewScene,
	withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

const isAttack = (message) => cardState(message)?.attack;
const damageFlag = (message) => message.flags?.[SYSTEM_ID]?.damage ?? null;

/** The square a token stands in. */
const squareOf = (actor) => {
	const token = tokenOf(actor).document;
	return { x: Math.round(token.x / canvas.scene.grid.size), y: Math.round(token.y / canvas.scene.grid.size) };
};

/** Click a square on the canvas, once the prompt for it shows. */
async function clickSquare(prompt, square) {
	await waitFor(() => document.querySelector("#notifications")?.textContent.includes(prompt), { message: "the square prompt" });
	const client = canvas.clientCoordinatesFromCanvas(canvas.grid.getCenterPoint({ i: square.y, j: square.x }));
	canvas.app.view.dispatchEvent(new PointerEvent("pointerdown", { clientX: client.x, clientY: client.y, button: 0, bubbles: true }));
}

/** Click the enabled button on a message's card whose words include `text`. */
async function clickCardText(message, text) {
	const button = await waitFor(() => [...(cardElement(message)?.querySelectorAll("button") ?? [])]
		.find((entry) => !entry.disabled && entry.textContent.includes(text)), { message: `"${text}" on the card` });
	button.click();
}

/** An agent holding the feats, waiting for a rule they give; with three Soldier levels when `levels`. */
async function agentWith(feats, ready = (rule) => Boolean(rule), { levels = false } = {}) {
	const agent = levels ? await agentWithGear([]) : await makeActor("agent", linked);
	await giveFeats(agent, feats);
	await waitFor(() => agent.system.rules.some(ready), { message: `the rules of ${feats.join(", ")}` });
	return agent;
}

/**
 * The agent and special NPCs on a scene, the first NPC targeted; in a started combat if asked. The NPCs' tokens aren't
 * linked, so what they do is their token actor's.
 */
async function face(agent, { at = { x: 5, y: 5 }, npcs = [{ x: 6, y: 5 }], combat = false } = {}) {
	releaseTargets();
	const others = await Promise.all(npcs.map(() => makeActor("npc", { system: { category: "special" } })));
	await viewScene([{ actor: agent, ...at, disposition: FRIENDLY }, ...others.map((actor, index) => ({ actor, ...npcs[index], disposition: HOSTILE }))]);
	await tokensDrawn(agent, ...others);
	tokenOf(others[0]).setTarget(true, { releaseOthers: true });
	let fightOn = null;
	if (combat) {
		fightOn = await fight([tokenOf(agent), ...others.map(tokenOf)], [20, ...others.map(() => 10)]);
		await fightOn.startCombat();
	}
	return { npcs: others, foes: others.map((actor) => tokenOf(actor).actor), combat: fightOn };
}

/** An attack by an actor at a set natural roll, and its card. */
async function attack(actor, natural, values = {}, options = {}) {
	const count = game.messages.size;
	fillNext(values);
	await withDice(everyDie(natural), () => rollAttack(actor, options));
	return newMessage(count, isAttack, "the attack card");
}

describe("M69 style moves", () => {
	it("Leap moves first, passing by an opponent, then attacks with the trick chosen; the move isn't charged (p189)", async () => {
		const agent = await agentWith(["Rolling Moves"], (rule) => rule.key === "leap");
		const { combat } = await face(agent, { at: { x: 2, y: 5 }, npcs: [{ x: 7, y: 5 }, { x: 4, y: 4 }], combat: true });
		const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
		const leap = agent.system.rules.find((rule) => rule.key === "leap");
		const count = game.messages.size;
		fillNext({});
		const made = withDice(everyDie(15), () => moveThenAttack(agent, leap.ref));
		await clickSquare(loc("spycraft.styleMoves.pickSquare", { name: tokenOf(agent).name, rule: leap.text, feet: agent.system.speed }), { x: 6, y: 5 });
		await made;
		const card = await newMessage(count, isAttack, "the Leap's attack card");
		expect(squareOf(agent)).toEqual({ x: 6, y: 5 });
		expect(cardState(card).attack.trick).toBe("leap");
		expect(combatant.system.travelled, "the trick's move").toBe(0);
	});

	it("Driving Punch's move must come 10 ft. nearer the target, or nothing happens (p187)", async () => {
		const agent = await agentWith(["Boxing Supremacy"], (rule) => rule.key === "drivingPunch");
		await face(agent, { at: { x: 2, y: 5 }, npcs: [{ x: 8, y: 5 }] });
		const punch = agent.system.rules.find((rule) => rule.key === "drivingPunch");
		const count = game.messages.size;
		const made = moveThenAttack(agent, punch.ref);
		await clickSquare(loc("spycraft.styleMoves.pickSquare", { name: tokenOf(agent).name, rule: punch.text, feet: agent.system.speed }), { x: 2, y: 3 });
		expect(await made).toBeFalsy();
		expect(squareOf(agent)).toEqual({ x: 2, y: 5 });
		expect(messagesSince(count).some(isAttack)).toBe(false);
	});

	it("Turning Punch counts the target's dodge twice (p187)", async () => {
		const agent = await agentWith(["Boxing Supremacy"], (rule) => rule.key === "turningPunch");
		const { foes } = await face(agent, { combat: true });
		await setRoundDodge(foes[0], "smoke-dodge", { opponent: "", dodge: 2 });
		// Not yet having acted, the NPC is flat-footed, which loses dodge bonuses (p344).
		await removeStatuses(foes[0], ["flatFooted"]);
		await waitFor(() => !foes[0].statuses.has("flatFooted") && roundDodge(foes[0], agent) === 2, { message: "the round's dodge, not flat-footed" });
		const plain = await attack(agent, 15, { action: "standardAttack" });
		const turned = await attack(agent, 15, { action: "standardAttack", trick: "turningPunch" });
		expect(cardState(turned).attack.trick).toBe("turningPunch");
		// The NPC's own dodge bonus and the round's 2, counted again.
		expect(cardState(turned).dc - cardState(plain).dc).toBe(Math.max(0, foes[0].system.defense.dodge ?? 0) + 2);
	});

	it("One Finger is offered only against a flat-footed target (p190)", async () => {
		const agent = await agentWith(["Vital Points Moves"], (rule) => rule.key === "oneFinger");
		const { foes } = await face(agent);
		const standing = await attack(agent, 15, { action: "standardAttack", trick: "oneFinger" });
		expect(cardState(standing).attack.trick).not.toBe("oneFinger");
		await addStatus(foes[0], "flatFooted");
		const caught = await attack(agent, 15, { action: "standardAttack", trick: "oneFinger" });
		expect(cardState(caught).attack.trick).toBe("oneFinger");
	});

	it("Curb Stomp makes a Coup de Grace on a target who's only sprawled (p187)", async () => {
		const agent = await agentWith(["Dirty Fighting Supremacy"], (rule) => rule.key === "curbStomp");
		const { foes } = await face(agent);
		await addStatus(foes[0], "sprawled");
		const card = await attack(agent, 15, { action: "coupDeGrace", trick: "curbStomp" });
		expect(cardState(card).attack.action).toBe("coupDeGrace");
		expect(cardState(card).attack.trick).toBe("curbStomp");
	});

	it("Closed Stance's DR 2 counts against an opponent in the agent's square, and Sticky Fingers' 5 beside them (p186, p189)", async () => {
		const agent = await agentWith(["Boxing Basics", "Rolling Supremacy"], (rule) => rule.key === "closedStance");
		const { npcs, foes } = await face(agent);
		const foe = foes[0];
		expect(closeDrAgainst(agent, foe), "no stance yet").toBe(0);
		await enterStance(agent, agent.system.rules.find((rule) => rule.key === "closedStance").ref);
		await waitFor(() => agent.system.featEffects?.sharedSquareDr === 2, { message: "the stance's DR" });
		expect(closeDrAgainst(agent, foe), "beside, not sharing").toBe(0);
		await tokenOf(npcs[0]).document.update({ x: 5 * canvas.scene.grid.size, y: 5 * canvas.scene.grid.size });
		await waitFor(() => closeDrAgainst(agent, foe) === 2, { message: "the DR in a shared square" });
		await leaveStance(agent, { quiet: true });
		await addStatus(agent, "totalDefense");
		await waitFor(() => agent.system.featEffects?.adjacentDr === 5, { message: "Sticky Fingers' DR" });
		expect(closeDrAgainst(agent, foe)).toBe(5);
		// The damage card applies it: the hit loses 5.
		tokenOf(agent).setTarget(true, { releaseOthers: true });
		const card = await attack(foe, 19, { action: "standardAttack" });
		expect(cardOutcome(cardState(card)).success).toBe(true);
		const before = game.messages.size;
		await withDice(everyDie(6, 6), () => clickCard(card, "[data-check-action=damage]"));
		const damage = await newMessage(before, damageFlag, "the damage card");
		const total = damageFlag(damage).hits.reduce((sum, hit) => sum + hit.total, 0);
		const health = () => agent.system.vitality.value + agent.system.wounds.value;
		const start = health();
		await clickCard(damage, "[data-damage-action=apply]");
		await waitFor(() => damageFlag(game.messages.get(damage.id)).applied.length === 1, { message: "the hit applied" });
		expect(start - health()).toBe(Math.max(0, total - 5));
	});

	it("Whirling Stance keeps an attacker of a lower career level from flanking (p181)", async () => {
		const agent = await agentWith(["Staff Basics"], (rule) => rule.key === "whirlingStance", { levels: true });
		const { npcs, foes } = await face(agent);
		await npcs[0].update({ "system.threatLevel": 1 });
		const foe = tokenOf(npcs[0]).actor;
		await waitFor(() => foe.system.careerLevel === 1 && agent.system.careerLevel === 3, { message: "career levels 1 and 3" });
		expect(foes[0]).toBe(foe);
		const situation = () => targetSituation(foe, { token: tokenOf(agent), actor: agent }, tokenOf(foe));
		expect(situation().unflankable).toBe(false);
		await enterStance(agent, agent.system.rules.find((rule) => rule.key === "whirlingStance").ref);
		await waitFor(() => agent.system.featEffects?.levelFlankGuard, { message: "the stance's guard" });
		expect(situation().unflankable).toBe(true);
	});

	it("Guard Stance rules out Acrobatics/Tumble checks (p190)", async () => {
		const agent = await agentWith(["Vital Points Basics"], (rule) => rule.key === "guardStance");
		await enterStance(agent, agent.system.rules.find((rule) => rule.key === "guardStance").ref);
		const count = game.messages.size;
		fillNext({});
		await rollSkillCheck(agent, "acrobatics", { check: "tumble" });
		expect(messagesSince(count).some((message) => cardState(message))).toBe(false);
		// Another Acrobatics check is made as usual.
		fillNext({});
		await rollSkillCheck(agent, "acrobatics", { check: "jump" });
		await newMessage(count, (message) => cardState(message), "the Jump check's card");
	});

	it("Open Stance answers a miss with a free Trip (p191)", async () => {
		const agent = await agentWith(["Wrestling Basics"], (rule) => rule.key === "openStance");
		const { foes } = await face(agent);
		await enterStance(agent, agent.system.rules.find((rule) => rule.key === "openStance").ref);
		tokenOf(agent).setTarget(true, { releaseOthers: true });
		const card = await attack(foes[0], 2, { action: "standardAttack" });
		expect(cardOutcome(cardState(card)).success).toBe(false);
		const before = game.messages.size;
		await clickCardText(card, "Trip the attacker");
		// Open Stance draws the attacker in first (M83), and the free Trip takes some seconds on a busy page.
		await waitFor(() => messagesSince(before).some((message) => message.flags?.[SYSTEM_ID]?.contest?.maneuver === "trip"), { timeout: 30_000, message: "the Trip contest" });
	});

	it("Striking Stance offers a final attack on an opponent who comes near, once (p181)", async () => {
		const agent = await agentWith(["Polearm Basics"], (rule) => rule.key === "strikingStance");
		const [club] = await giveItems(agent, "weapons", ["Club, light"]);
		await club.update({ "system.ready": "drawn" });
		const { npcs } = await face(agent, { npcs: [{ x: 9, y: 5 }], combat: true });
		await enterStance(agent, agent.system.rules.find((rule) => rule.key === "strikingStance").ref);
		const count = game.messages.size;
		await tokenOf(npcs[0]).document.update({ x: 6 * canvas.scene.grid.size, y: 5 * canvas.scene.grid.size });
		const note = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.approach, "the approach note");
		releaseTargets();
		const before = game.messages.size;
		fillNext({});
		await withDice(everyDie(15), () => clickCard(note, "[data-note-action=approach]"));
		const card = await newMessage(before, isAttack, "the final attack");
		expect(cardState(card).attack.action).toBe("finalAttack");
		expect(cardState(card).attack.weapon.id).toBe(club.id);
		await waitFor(() => game.messages.get(note.id).flags[SYSTEM_ID].approach.used, { message: "the note used" });
	});
});
