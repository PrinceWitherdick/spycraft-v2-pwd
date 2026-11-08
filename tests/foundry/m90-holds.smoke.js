/**
 * M90: holds, chokes and clubbing. A garrote grapples and Garrote Basics mutes and chokes (p180–181, p305), Clobber
 * clubs and lets go (p178), Trick Shot holds in place of damage (p185), and a Boom Stick shotgun clubs as a heavy club
 * (p185).
 */
import { rollAttack } from "../../module/actions/attack.js";
import { startClobber, startGrapple } from "../../module/actions/grapple.js";
import { clobberBarred } from "../../module/actions/holds.js";
import { cardState } from "../../module/chat/check-card.js";
import { nooseRounds } from "../../module/rules/holds.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, importFromPack, it, messagesSince, sceneWithTokens, stage, waitFor } from "./harness.js";
import {
	agentWithGear, applyResult, attackFromSheet, cardElement, clickCard, everyDie, fight, fill, fillNext, flagOf, giveFeats, loc, newMessage,
	releaseTargets, setDc, tokensDrawn, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

// ---- Helpers ----

/** An agent with these weapons and feats at 5,5, and a Thug at (x, 5), their tokens drawn. */
async function agentAndThug({ weapons, feats, thugX = 6 }) {
	stage("making the agent");
	const agent = await agentWithGear(weapons);
	await giveFeats(agent, feats);
	const thug = await importFromPack("npcs", "Thug");
	releaseTargets();
	await sceneWithTokens([{ actor: agent, x: 5, y: 5, disposition: FRIENDLY }, { actor: thug, x: thugX, y: 5, disposition: HOSTILE }], { timeout: 40_000 });
	await tokensDrawn(agent);
	const agentToken = canvas.tokens.placeables.find((token) => token.document.actorId === agent.id);
	const thugToken = canvas.tokens.placeables.find((token) => token.document.actorId === thug.id);
	await waitFor(() => thugToken.targetArrows, { message: "the Thug's token drawn" });
	return { agent, agentToken, thugToken, target: { token: thugToken, actor: thugToken.actor } };
}

/** The agent's weapon of this name, readied. */
async function drawn(agent, name) {
	const weapon = agent.items.find((item) => item.type === "weapon" && item.name === name);
	await weapon.update({ "system.ready": "drawn" });
	return agent.items.get(weapon.id);
}

/** Target this token alone. */
function aimAt(token) {
	releaseTargets();
	token.setTarget(true, { releaseOthers: true });
}

/** Whether a message is a check card rolled for a contest's side. */
const linkedTo = (message, contest, side) => cardState(message)?.contest?.message === contest.id && cardState(message).contest.side === side;

/** Roll a side's check from the contest card with every die on one face. */
async function roll(contest, side, face) {
	const count = game.messages.size;
	await withDice(everyDie(face), async () => {
		await clickCard(contest, `[data-contest-action=roll][data-side=${side}]`);
		await newMessage(count, (message) => linkedTo(message, contest, side), `side ${side}'s check`);
	});
}

/** Resolve a contest card and wait for it to close. */
async function resolve(contest) {
	await clickCard(contest, "[data-contest-action=resolve]");
	await waitFor(() => flagOf(game.messages.get(contest.id), "contest").over, { message: "the grapple to resolve" });
}

/** The grapple card posted since `count`, or the Clobber card. */
const grappleCard = (count, kind = "grapple") => newMessage(count, (message) => flagOf(message, "contest")?.kind === kind, `the ${kind} card`);

/** Answer the next choice by the first option whose label holds the text. */
function chooseLabelled(text) {
	answerDialog((_dialog, element) => {
		const option = [...element.querySelectorAll("[name=choice] option")].find((entry) => entry.textContent.includes(text));
		expect(option, `an option "${text}"`).toBeTruthy();
		fill(element, { choice: option.value });
	});
}

/** Click a square on the canvas, once the prompt for it shows. */
async function clickSquare(prompt, square) {
	await waitFor(() => document.querySelector("#notifications")?.textContent.includes(prompt), { message: "the square prompt" });
	const client = canvas.clientCoordinatesFromCanvas(canvas.grid.getCenterPoint({ i: square.y, j: square.x }));
	canvas.app.view.dispatchEvent(new PointerEvent("pointerdown", { clientX: client.x, clientY: client.y, button: 0, bubbles: true }));
}

/** A token's square on the viewed scene, read fresh. */
const squareOf = (token) => {
	const doc = canvas.scene.tokens.get(token.id);
	return { x: Math.round(doc.x / canvas.grid.size), y: Math.round(doc.y / canvas.grid.size) };
};

const grappleOf = (actor) => actor.getFlag(SYSTEM_ID, "grapple") ?? {};
const hazardsOf = (actor) => actor.getFlag(SYSTEM_ID, "hazards") ?? {};

// ---- Tests ----

describe("M90 holds, chokes and clubbing", () => {
	it("a garrote grapples, mutes the one it holds, and Tighten the Noose chokes them until the hold ends (p180–181, p305)", async () => {
		const { agent, thugToken, target } = await agentAndThug({ weapons: ["Garrote"], feats: ["Garrote Basics"] });
		const thug = thugToken.actor;
		const garrote = await drawn(agent, "Garrote");
		await waitFor(() => agent.system.featEffects?.garroteMutes, { message: "the garrote ready for Garrote Basics" });
		aimAt(thugToken);
		// The 2-handed garrote's dialog offers the Grapple action.
		let actions = [];
		answerDialog((_dialog, element) => {
			actions = [...element.querySelectorAll("[name=action] option")].map((option) => option.value);
			fill(element, { action: "grapple" });
		});
		let count = game.messages.size;
		await rollAttack(agent, { weapon: garrote.id });
		expect(actions, "Grapple with a garrote").toContain("grapple");
		const start = await grappleCard(count);
		await roll(start, "a", 15);
		await roll(start, "b", 1);
		await resolve(start);
		await waitFor(() => thug.statuses.has("held") && thug.statuses.has("mute"), { message: "the Thug held and mute" });
		expect(grappleOf(agent).garroting, "kept in the holder's record").toEqual([thug.uuid]);
		expect(grappleOf(agent).muting ?? null, "not the hand over the mouth").toBe(null);

		// A threat on the next check offers Tighten the Noose in place of a benefit.
		count = game.messages.size;
		await startGrapple(agent, { target, weapon: garrote, anyHands: true });
		const hold = await grappleCard(count);
		await roll(hold, "a", 20);
		await roll(hold, "b", 1);
		chooseLabelled("Tighten the Noose");
		await resolve(hold);
		await waitFor(() => thug.statuses.has("holdingBreath") && hazardsOf(thug).breath?.noose === agent.uuid, { message: "the noose tight" });
		expect(hazardsOf(thug).breath.rounds, "as if held 2 × Con rounds").toBe(nooseRounds(thug.system.attributes.con.value));

		// The hold ends: the mute and the noose go with it.
		await thug.toggleStatusEffect("held", { active: false });
		await waitFor(() => !thug.statuses.has("mute") && !thug.statuses.has("holdingBreath"), {
			message: `mute and noose gone (${JSON.stringify({ statuses: [...thug.statuses], breath: hazardsOf(thug).breath, thug: grappleOf(thug), agent: grappleOf(agent) })})`
		});
		expect(hazardsOf(thug).breath?.noose ?? null).toBe(null);
		expect(grappleOf(agent).garroting ?? []).toEqual([]);
	});

	it("Clobber deals unarmed then weapon damage with takedown, lands the opponent beside, and bars more attacks this round (p178)", async () => {
		const { agent, agentToken, thugToken } = await agentAndThug({ weapons: ["Club, heavy"], feats: ["Battering Blows", "Darting Weapon"] });
		const thug = thugToken.actor;
		const combat = await fight([agentToken, thugToken], [15, 10]);
		await combat.startCombat();
		const club = await drawn(agent, "Club, heavy");
		await waitFor(() => agent.system.featEffects?.clobberHits === 1, { message: "Darting Weapon's extra Clobber hit" });
		aimAt(thugToken);
		const seen = {};
		answerDialog((_dialog, element) => {
			seen.actions = [...element.querySelectorAll("[name=action] option")].map((option) => option.value);
			seen.before = element.querySelector("[name=trick]")?.value ?? null;
			fill(element, { action: "grapple" });
			seen.trick = element.querySelector("[name=trick]")?.value ?? null;
		});
		let count = game.messages.size;
		await rollAttack(agent, { weapon: club.id });
		expect(seen.actions, "a 2-handed weapon may grapple to Clobber").toContain("grapple");
		expect(seen.before, "no trick picked for a Standard Attack").toBe("none");
		expect(seen.trick, "Clobber picked with the Grapple action for a 2-handed weapon").toBe("clobber");
		const contest = await grappleCard(count, "clobber");
		const state = flagOf(contest, "contest");
		expect(state.penalty, "−4 with a 2-handed weapon").toBe(-4);
		expect(state.sides[0].modifiers.find((modifier) => modifier.label === "clobber")?.value).toBe(-4);		await roll(contest, "a", 20);
		await roll(contest, "b", 1);
		count = game.messages.size;
		const resolving = resolve(contest);
		await clickSquare(loc("spycraft.holds.pickClobber", { name: thugToken.name }), { x: 7, y: 5 });
		await resolving;
		const cards = await waitFor(() => {
			const found = messagesSince(count).filter((message) => flagOf(message, "damage"));
			return found.length === 3 ? found : null;
		}, { message: "the unarmed and two weapon damage cards" });
		const qualities = cards.map((card) => flagOf(card, "damage").qualities ?? []);
		expect(qualities[0].includes("TKD"), "unarmed damage has no takedown").toBe(false);
		expect(qualities.slice(1).every((entry) => entry.includes("TKD")), "each weapon hit has takedown").toBe(true);
		await waitFor(() => squareOf(thugToken).x === 7, { message: "the Thug to land beside" });
		expect(thug.statuses.has("held"), "no hold taken").toBe(false);
		expect(grappleOf(agent).holding ?? []).toEqual([]);
		await waitFor(() => clobberBarred(agent, thug), { message: "the bar on attacking them again" });
	});

	it("a lost Clobber still ends the grapple (p178)", async () => {
		const { agent, thugToken, target } = await agentAndThug({ weapons: ["Club, heavy"], feats: ["Battering Blows"] });
		const thug = thugToken.actor;
		const club = await drawn(agent, "Club, heavy");
		let count = game.messages.size;
		await startGrapple(agent, { target, weapon: null, distance: 5 });
		const start = await grappleCard(count);
		await roll(start, "a", 15);
		await roll(start, "b", 1);
		await resolve(start);
		await waitFor(() => thug.statuses.has("held"), { message: "the hold" });
		count = game.messages.size;
		await startClobber(agent, { target, weapon: club });
		const clobber = await grappleCard(count, "clobber");
		await roll(clobber, "a", 1);
		await roll(clobber, "b", 20);
		await resolve(clobber);
		await waitFor(() => !thug.statuses.has("held"), { message: "the grapple to end" });
		expect(grappleOf(agent).holding ?? []).toEqual([]);
		expect(messagesSince(count).some((message) => flagOf(message, "damage")?.weapon?.startsWith(loc("spycraft.holds.clobber"))), "no Clobber damage").toBe(false);
	});

	it("a Trick Shot holds in place of the damage, the round's holds add up, and a half-action Athletics check breaks them (p185)", async () => {
		const { agent, agentToken, thugToken } = await agentAndThug({ weapons: ["Axe, throwing"], feats: ["Trick Shot"], thugX: 7 });
		const thug = thugToken.actor;
		const combat = await fight([agentToken, thugToken], [15, 10]);
		await combat.startCombat();
		const axe = await drawn(agent, "Axe, throwing");
		aimAt(thugToken);
		const hit = async () => {
			const card = await withDice(everyDie(19), () => attackFromSheet(agent, agent.items.get(axe.id), {}));
			await setDc(card, 1);
			const count = game.messages.size;
			await clickCard(card, "[data-card-extra=shotHold]");
			const damage = await newMessage(count, (message) => flagOf(message, "damage"), "the damage rolled anyway");
			await waitFor(() => flagOf(game.messages.get(damage.id), "damage").heldInstead, { message: "the damage held instead" });
			return { card, damage: game.messages.get(damage.id) };
		};
		const first = await hit();
		const dealt = (message) => flagOf(message, "damage").hits.reduce((sum, entry) => sum + entry.total, 0);
		await waitFor(() => thug.statuses.has("held") && thug.getFlag(SYSTEM_ID, "shotHold")?.dc === dealt(first.damage), { message: "held, with the damage as its DC" });
		expect(cardElement(first.damage)?.querySelector("button"), "nothing left to apply").toBe(null);
		const second = await hit();
		await waitFor(() => thug.getFlag(SYSTEM_ID, "shotHold")?.dc === dealt(first.damage) + dealt(second.damage), { message: "one DC for the round's holds" });

		const count = game.messages.size;
		fillNext({});
		const check = await withDice([[20, 20]], async () => {
			await clickCard(second.card, "[data-card-extra=shotBreak]");
			return newMessage(count, (message) => cardState(message)?.apply?.kind === "shotHold", "the break-free check");
		});
		expect(cardState(check).dc).toBe(dealt(first.damage) + dealt(second.damage));
		await applyResult(check);
		await waitFor(() => !thug.statuses.has("held") && !thug.getFlag(SYSTEM_ID, "shotHold"), { message: "broken free" });
	});

	it("a Boom Stick shotgun clubs an opponent in reach as a heavy club, and fires at one out of reach (p185)", async () => {
		const shotgun = "Winchester Model 1897, 12 gauge (shot)";
		const { agent, thugToken } = await agentAndThug({ weapons: [shotgun], feats: ["This… is my Boom Stick!"] });
		const gun = await drawn(agent, shotgun);
		await waitFor(() => agent.system.featEffects?.shotgunClub, { message: "Boom Stick's club" });
		const loaded = gun.system.ammoState?.loaded;
		aimAt(thugToken);
		let count = game.messages.size;
		fillNext({ choice: "club" });
		fillNext({});
		await withDice(everyDie(12), () => rollAttack(agent, { weapon: gun.id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the club attack");
		const attack = cardState(card).attack;
		expect(attack.weapon.name).toBe(loc("spycraft.holds.clubName", { weapon: gun.name }));
		expect(attack.weapon.category, "a Blunt melee attack").toBe("blunt");
		expect(attack.damage.formula, "the heavy club's damage").toContain("1d8");
		expect(agent.items.get(gun.id).system.ammoState?.loaded, "no shell fired").toBe(loaded);

		// Out of reach, it fires: the first dialog is the attack's own.
		await thugToken.document.update({ x: 9 * canvas.grid.size });
		await waitFor(() => squareOf(thugToken).x === 9, { message: "the Thug out of reach" });
		let firstTitle = null;
		answerDialog((dialog) => {
			firstTitle = dialog.title;
		});
		count = game.messages.size;
		await withDice(everyDie(12), () => rollAttack(agent, { weapon: gun.id }));
		await newMessage(count, (message) => cardState(message)?.attack, "the shot");
		expect(firstTitle, "no fire-or-club question").not.toBe(loc("spycraft.holds.fireOrClub", { weapon: gun.name }));
	});
});
