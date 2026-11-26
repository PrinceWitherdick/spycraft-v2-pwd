/**
 * M151: boxes the system can tick. A safe-action rifle's card, a save that names what it's against and the sheet's
 * that doesn't, Stare Down's drop, Unbeatable Stance's melee damage, Circling Stance's empty square, Opportunist's half
 * damage bound to its button, a dart's second attack at a second target, and the bipod's note off the card.
 *
 * The Thugs come from the compendium; the weapons and feats from theirs.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { featFinalAttack, rollerContext } from "../../module/actions/feat-rules.js";
import { combatantOf } from "../../module/actions/initiative.js";
import { promptSave, rollSave } from "../../module/actions/save.js";
import { emptyBesideOf } from "../../module/actions/stance-moves.js";
import { hurtPrior, meleeHurtBy, noteMeleeHurt } from "../../module/actions/standing.js";
import { cardState } from "../../module/chat/check-card.js";
import { answerDialog, describe, expect, importFromPack, it, waitFor } from "./harness.js";
import { SLOW, agentWithGear, everyDie, fight, giveFeats, newMessage, releaseTargets, viewScene, withDice } from "./helpers.js";

const HECATE = "FN Hecate II, .50 BMG";
const MAG = "FN MAG, 7.62×51mm NATO";
const DART = "Dart";

/** An agent with the weapons beside hostile Thugs (one unless told), targeting the first, in a started fight. */
async function beside(weapons, { thugs = 1, at = [[6, 5]] } = {}) {
	const agent = await agentWithGear(weapons);
	const thug = await importFromPack("npcs", "Thug");
	const spots = at.length >= thugs ? at : Array.from({ length: thugs }, (_, index) => [6 + index, 5]);
	await viewScene([
		{ actor: agent, x: 5, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
		...spots.slice(0, thugs).map(([x, y]) => ({ actor: thug, x, y, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }))
	]);
	const tokens = await waitFor(() => {
		const drawn = canvas.tokens.placeables.filter((token) => token.targetArrows);
		return drawn.length === thugs + 1 && drawn;
	}, { message: "the tokens drawn" });
	const agentToken = tokens.find((token) => token.document.actorId === agent.id);
	const thugTokens = tokens.filter((token) => token !== agentToken);
	thugTokens[0].setTarget(true, { releaseOthers: true });
	const combat = await fight(tokens, tokens.map((token) => (token === agentToken ? 20 : 10)));
	await combat.startCombat();
	return { agent, agentToken, thugTokens, combat };
}

describe("m151-boxes", () => {
	it("a safe-action rifle's card offers no chamber explosion (p304)", async () => {
		const { agent } = await beside([HECATE]);
		const rifle = agent.items.find((item) => item.name === HECATE);
		const count = game.messages.size;
		await withDice(everyDie(1), () => rollAttack(agent, { weapon: rifle.id, quick: true }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(cardState(card).attack.safeAction, "safe action on the card").toBe(true);
		expect((cardState(card).attack.notes ?? []).some((note) => /explode/i.test(note)), "no note").toBe(false);
		releaseTargets();
	}, SLOW);

	it("a save that names what it's against takes the bonus unasked; the sheet's asks (p208)", async () => {
		const agent = await agentWithGear([]);
		await giveFeats(agent, ["Firefighter Training"]);
		const count = game.messages.size;
		await rollSave(agent, "reflex", { dc: 15, reason: "Catching fire", consequence: { type: "ignite", formula: "1d6" } });
		const card = await newMessage(count, (message) => cardState(message)?.save, "the save card");
		expect(cardState(card).modifiers.some((entry) => Number(entry.value) === 4), "+4 insight").toBe(true);
		let boxes = [];
		answerDialog((_dialog, element) => {
			boxes = [...element.querySelectorAll("label")].map((label) => label.textContent.trim());
		});
		await promptSave(agent, "reflex");
		expect(boxes.some((text) => text.includes("Avoiding catching fire")), "asked on the sheet's save").toBe(true);
	}, SLOW);

	it("a drop this round settles Stare Down's box, and spending it clears it (p68)", async () => {
		const { agent, combat } = await beside([]);
		const combatant = combatantOf(agent);
		expect(rollerContext(agent).dropped, "no drop yet").toBe(false);
		await combatant.update({ "system.dropRound": combat.round });
		expect(rollerContext(agent).dropped, "dropped this round").toBe(true);
		await combat.nextRound();
		expect(rollerContext(agent).dropped, "a round later").toBe(false);
		releaseTargets();
	}, SLOW);

	it("melee damage in the fight settles Unbeatable Stance's box (p182)", async () => {
		const { agent, thugTokens } = await beside([]);
		const thug = thugTokens[0].actor;
		expect(meleeHurtBy(agent, thug), "not yet").toBe(false);
		const prior = hurtPrior(thug);
		await thug.update({ "system.sceneDamage": (thug.system.sceneDamage ?? 0) + 6 });
		await noteMeleeHurt(thug, agent.uuid, prior);
		expect(meleeHurtBy(agent, thug), "damaged").toBe(true);
		releaseTargets();
	}, SLOW);

	it("Circling Stance reads the squares around the attacker (p181)", async () => {
		const ring = [[4, 4], [5, 4], [6, 4], [4, 5], [6, 5], [4, 6], [5, 6], [6, 6]];
		const { agent, agentToken } = await beside([], { thugs: 7, at: ring });
		expect(emptyBesideOf(agent, agentToken), "one square left").toBe(true);
		const { agent: boxed, agentToken: boxedToken } = await beside([], { thugs: 8, at: ring });
		expect(emptyBesideOf(boxed, boxedToken), "boxed in").toBe(false);
		releaseTargets();
	}, SLOW);

	it("Opportunist's half damage goes with the attack its button opens (p177)", async () => {
		const { agent } = await beside([]);
		await giveFeats(agent, ["Opportunist"]);
		const count = game.messages.size;
		answerDialog(() => "ok");
		await withDice(everyDie(19), () => featFinalAttack(agent, { finalRule: "opportunist" }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the final attack's card");
		expect(String(cardState(card).attack.damage.formula), "halved, rounded up").toContain("ceil");
		releaseTargets();
	}, SLOW);

	it("a dart's second attack may go at a second target (p306)", async () => {
		const { agent, thugTokens } = await beside([DART], { thugs: 2, at: [[7, 5], [7, 7]] });
		thugTokens[1].setTarget(true, { releaseOthers: false });
		const dart = agent.items.find((item) => item.name === DART);
		const count = game.messages.size;
		answerDialog((_dialog, element) => {
			const field = element.querySelector("[name='kicks-0']");
			field.value = "1";
			field.dispatchEvent(new Event("change", { bubbles: true }));
		});
		await withDice(everyDie(10), () => rollAttack(agent, { weapon: dart.id, quick: true }));
		const cards = await waitFor(() => {
			const posted = game.messages.contents.slice(count).filter((message) => cardState(message)?.attack);
			return posted.length >= 2 && posted;
		}, { message: "both attack cards" });
		expect(cardState(cards[1]).attack.target?.uuid, "the second Thug").toBe(thugTokens[1].actor.uuid);
		releaseTargets();
	}, SLOW);

	it("the bipod's note is off the attack card (p318)", async () => {
		const { agent } = await beside([MAG]);
		const gun = agent.items.find((item) => item.name === MAG);
		const count = game.messages.size;
		await withDice(everyDie(10), () => rollAttack(agent, { weapon: gun.id, quick: true }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect((cardState(card).attack.notes ?? []).some((note) => note.startsWith("Bipod:")), "no bipod note").toBe(false);
		releaseTargets();
	}, SLOW);
});
