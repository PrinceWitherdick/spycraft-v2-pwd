/**
 * M89: cover that's better than it looks. Personal and scenery cover adding up (p347), Aquatic Training's and Home
 * Turf's better cover, asked in the attack and Reflex save dialogs or settled by the map and the mark (p208–209), and
 * Superior Cover's DR that ends with the cover (p177).
 */
import { rollAttack } from "../../module/actions/attack.js";
import { targetSituation } from "../../module/actions/attack/situation.js";
import { addStatus, removeStatuses } from "../../module/actions/conditions.js";
import { coverRulesOf } from "../../module/actions/cover-feats.js";
import { activeMarks, useFeatAction } from "../../module/actions/feat-rules.js";
import { promptSave } from "../../module/actions/save.js";
import { cardState } from "../../module/chat/check-card.js";
import { COVER } from "../../module/rules/combat.js";
import { HOME_TURF_MARK, HUNKER_MARK } from "../../module/rules/cover-feats.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, waitFor } from "./harness.js";
import {
	RIFLE, SLOW, agentWithGear, change, everyDie, fillNext, giveFeats, linked, loc, newMessage, releaseTargets, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/** A made-up feat giving its holder's side cover, as Horde Basics (personal) and Portable Cover (scenery) do. */
const coverFeat = (name, entries, when = undefined) => ({
	name, type: "feat",
	system: { waived: true, rules: entries.map((value, index) => ({ id: `cover${index}`, kind: "effect", key: "sideCover", value, ...(when ? { when } : {}) })) }
});

/** An attacker at 5,5 and a target at x,5 (three squares off unless told), nothing between them, their tokens drawn. */
async function facing(target, x = 8) {
	releaseTargets();
	const attacker = await makeActor("agent", { ...linked });
	await viewScene([{ actor: attacker, x: 5, y: 5, disposition: FRIENDLY }, { actor: target, x, y: 5, disposition: HOSTILE }]);
	await tokensDrawn(attacker, target);
	return attacker;
}

/** The action rule with this key, once the actor's rules hold it. */
const actionKeyed = (actor, key) => waitFor(() => actor.system.rules?.find((rule) => rule.kind === "action" && rule.key === key), { message: `the ${key} action` });

/** Two NPCs in ½ cover, the second with Home Turf and on it unless told, both targeted by an attacker at 5,5. */
async function twoInCover(attacker, places, { marked = true, both = false } = {}) {
	releaseTargets();
	const targets = [await makeActor("npc"), await makeActor("npc")];
	for (const target of targets) await target.createEmbeddedDocuments("Item", [coverFeat("Low Wall", [{ steps: 2, scenery: true }])]);
	for (const target of both ? targets : targets.slice(1)) await giveFeats(target, ["Home Turf"]);
	const turf = await actionKeyed(targets[1], "homeTurf");
	await viewScene([
		{ actor: attacker, x: 5, y: 5, disposition: FRIENDLY },
		...targets.map((actor, index) => ({ actor, ...places[index], disposition: HOSTILE }))
	]);
	const tokens = targets.map(tokenOf);
	await tokensDrawn(attacker, ...targets);
	if (marked) {
		expect(await useFeatAction(tokens[1].actor, turf.ref)).toBe(true);
		await waitFor(() => coverRulesOf(tokens[1].actor).rises === 1, { message: "the home turf mark" });
	}
	await waitFor(() => tokens.every((token) => token.actor.system.featEffects?.sideCover?.length === 1), { message: "the cover" });
	for (const [index, token] of tokens.entries()) token.setTarget(true, { releaseOthers: !index });
	return tokens;
}

/** The covers on the attack cards posted since a count, by whom they're aimed at. */
const coversSince = (count, token) => game.messages.contents.slice(count).map((message) => cardState(message)?.attack?.target)
	.filter((target) => target?.uuid === token.actor.uuid).map((target) => target.cover);

/** The quarters of cover a situation reads for the target. */
const coverOf = (attacker, target) => targetSituation(attacker, { token: tokenOf(target), actor: target }, tokenOf(attacker));

describe("m89-cover", () => {
	it("adds personal and scenery cover together, at most total (p347)", async () => {
		const target = await makeActor("agent", { ...linked });
		const attacker = await facing(target);
		await target.createEmbeddedDocuments("Item", [coverFeat("Shield Wall", [{ steps: 2 }, { steps: 1 }])]);
		await waitFor(() => target.system.featEffects?.sideCover?.length === 2, { message: "the personal cover" });
		// Two personal covers: only the best counts.
		expect(coverOf(attacker, target).coverStep, "the best personal cover").toBe(2);
		await target.createEmbeddedDocuments("Item", [coverFeat("Kicked Table", [{ steps: 1, scenery: true }])]);
		await waitFor(() => target.system.featEffects?.sideCover?.length === 3, { message: "the scenery cover" });
		expect(coverOf(attacker, target).coverStep, "½ personal + ¼ scenery").toBe(3);
	}, SLOW);

	it("the attack dialog asks the target's Home Turf box, ¾ cover counts as total, and the mark settles it (p209)", async () => {
		const target = await makeActor("agent", { ...linked });
		await giveFeats(target, ["Home Turf"]);
		const turf = await actionKeyed(target, "homeTurf");
		// Adjacent, so an unarmed attack reaches.
		const attacker = await facing(target, 6);
		await waitFor(() => coverRulesOf(target).offered.length === 1, { message: "Home Turf's rise" });
		expect(coverRulesOf(target).rises, "not on home turf yet").toBe(0);
		tokenOf(target).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		let ticked = null;
		answerDialog((_dialog, element) => {
			const box = element.querySelector("[name='coverRules.0']");
			ticked = box?.checked ?? null;
			if (box) change(box, true);
			change(element.querySelector("[name=cover]"), 3);
		});
		await withDice(everyDie(2), () => rollAttack(attacker));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(ticked, "the target's box, unticked to start with").toBe(false);
		expect(cardState(card).attack.target.cover, "¾ made total").toBe(COVER[4].defense);
		releaseTargets();
		// On home turf for the scene, the rise applies without a box.
		expect(await useFeatAction(target, turf.ref)).toBe(true);
		await waitFor(() => activeMarks(target).includes(HOME_TURF_MARK), { message: "the home turf mark" });
		expect(coverOf(attacker, target).coverRules, "on home turf").toEqual({ rises: 1, offered: [] });
	}, SLOW);

	it("a shuriken's other target has its own cover and its feats' rise (p209, p307)", async () => {
		const thrower = await agentWithGear(["Shuriken"]);
		const [first, second] = await twoInCover(thrower, [{ x: 7, y: 5 }, { x: 5, y: 7 }]);
		const count = game.messages.size;
		fillNext({ action: "standardAttack" });
		fillNext({ "kicks-0": 2 });
		await withDice(everyDie(2), () => rollAttack(thrower, { weapon: thrower.items.find((item) => item.name === "Shuriken").id }));
		await waitFor(() => coversSince(count, first).length + coversSince(count, second).length === 3, { message: "the 3 attacks" });
		expect(new Set(coversSince(count, first)), "½ cover").toEqual(new Set([COVER[2].defense]));
		expect(new Set(coversSince(count, second)), "½ cover made ¾").toEqual(new Set([COVER[3].defense]));
		releaseTargets();
	}, SLOW);

	it("Hurricane Kick's other opponent has cover too (p188, p347)", async () => {
		const kicker = await makeActor("agent", { ...linked, system: { actionDice: { value: 4 } } });
		await giveFeats(kicker, ["Kicking Supremacy"]);
		await waitFor(() => kicker.system.rules.some((rule) => rule.key === "hurricaneKick"), { message: "the trick" });
		const [first, second] = await twoInCover(kicker, [{ x: 6, y: 5 }, { x: 5, y: 6 }]);
		const count = game.messages.size;
		fillNext({ action: "kick", trick: "hurricaneKick" });
		fillNext({ "kicks-0": 2 });
		await withDice(everyDie(2), () => rollAttack(kicker));
		await waitFor(() => coversSince(count, first).length + coversSince(count, second).length === 5, { message: "the 5 kicks" });
		expect(new Set(coversSince(count, first)), "½ cover").toEqual(new Set([COVER[2].defense]));
		expect(new Set(coversSince(count, second)), "½ cover made ¾").toEqual(new Set([COVER[3].defense]));
		releaseTargets();
	}, SLOW);

	it("a Strafe counts each target's rise and the attacker's step off its cover (p184, p209)", async () => {
		const shooter = await agentWithGear([RIFLE]);
		const [first, second] = await twoInCover(shooter, [{ x: 8, y: 5 }, { x: 9, y: 5 }]);
		const strafe = async () => {
			const count = game.messages.size;
			fillNext({ action: "strafe", squares: 2, [`cover-${first.id}`]: 2, [`cover-${second.id}`]: 2 });
			await withDice(everyDie(2), () => rollAttack(shooter, { weapon: shooter.items.find((item) => item.name === RIFLE).id }));
			const card = await newMessage(count, (message) => cardState(message)?.attack?.targets, "the Strafe");
			return [first, second].map((token) => cardState(card).attack.targets.find((entry) => entry.uuid === token.actor.uuid).cover);
		};
		expect(await strafe(), "the second's a quarter better").toEqual([COVER[2].defense, COVER[3].defense]);
		await giveFeats(shooter, ["Sharpshooter Basics"]);
		await waitFor(() => shooter.system.rules.some((rule) => rule.key === "coverStep"), { message: "Sharpshooter Basics" });
		expect(await strafe(), "each a quarter less").toEqual([COVER[1].defense, COVER[2].defense]);
		releaseTargets();
	}, SLOW);

	it("a Strafe's dialog asks each target's Home Turf box, shown only while it attacks them all (p209)", async () => {
		const shooter = await agentWithGear([RIFLE]);
		const tokens = await twoInCover(shooter, [{ x: 8, y: 5 }, { x: 9, y: 5 }], { marked: false, both: true });
		const strafe = async (ticks) => {
			const count = game.messages.size;
			const seen = {};
			answerDialog((_dialog, element) => {
				const boxes = [element.querySelector("[name='coverRules.0']"), element.querySelector(`[name='coverRules-${tokens[1].id}.0']`)];
				const shown = () => boxes.map((box) => Boolean(box && !box.closest("[hidden]") && !box.disabled));
				seen.legends = boxes.map((box) => box?.closest("fieldset")?.querySelector("legend")?.textContent);
				seen.standard = shown();
				change(element.querySelector("[name=action]"), "strafe");
				seen.strafe = shown();
				change(element.querySelector("[name=squares]"), 2);
				for (const [index, token] of tokens.entries()) {
					change(element.querySelector(`[name='cover-${token.id}']`), 2);
					change(boxes[index], ticks[index]);
				}
			});
			await withDice(everyDie(2), () => rollAttack(shooter, { weapon: shooter.items.find((item) => item.name === RIFLE).id }));
			const card = await newMessage(count, (message) => cardState(message)?.attack?.targets, "the Strafe");
			return { seen, covers: tokens.map((token) => cardState(card).attack.targets.find((entry) => entry.uuid === token.actor.uuid).cover) };
		};
		const second = await strafe([false, true]);
		expect(second.seen.legends).toEqual(tokens.map((token) => loc("spycraft.coverFeats.targetToggles", { name: token.name })));
		expect(second.seen.standard, "the second isn't attacked by a Standard Attack").toEqual([true, false]);
		expect(second.seen.strafe).toEqual([true, true]);
		expect(second.covers, "the second's box").toEqual([COVER[2].defense, COVER[3].defense]);
		expect((await strafe([true, false])).covers, "the first's box").toEqual([COVER[3].defense, COVER[2].defense]);
		releaseTargets();
	}, SLOW);

	it("a shuriken's and Hurricane Kick's dialogs ask their other target's box (p209)", async () => {
		const name = (token) => `coverRules-${token.id}.0`;
		const thrower = await agentWithGear(["Shuriken"]);
		const thrown = await twoInCover(thrower, [{ x: 7, y: 5 }, { x: 5, y: 7 }], { marked: false });
		let count = game.messages.size;
		fillNext({ action: "standardAttack", [name(thrown[1])]: true });
		fillNext({ "kicks-0": 2 });
		await withDice(everyDie(2), () => rollAttack(thrower, { weapon: thrower.items.find((item) => item.name === "Shuriken").id }));
		await waitFor(() => coversSince(count, thrown[1]).length === 2, { message: "the shuriken at the second" });
		expect(new Set(coversSince(count, thrown[1])), "the shuriken's box").toEqual(new Set([COVER[3].defense]));

		const kicker = await makeActor("agent", { ...linked, system: { actionDice: { value: 4 } } });
		await giveFeats(kicker, ["Kicking Supremacy"]);
		await waitFor(() => kicker.system.rules.some((rule) => rule.key === "hurricaneKick"), { message: "the trick" });
		const kicked = await twoInCover(kicker, [{ x: 6, y: 5 }, { x: 5, y: 6 }], { marked: false });
		count = game.messages.size;
		let shown = null;
		answerDialog((_dialog, element) => {
			const box = element.querySelector(`[name='${name(kicked[1])}']`);
			const now = () => Boolean(box && !box.closest("[hidden]"));
			change(element.querySelector("[name=action]"), "kick");
			shown = [now()];
			change(element.querySelector("[name=trick]"), "hurricaneKick");
			shown.push(now());
			change(box, true);
		});
		fillNext({ "kicks-0": 2 });
		await withDice(everyDie(2), () => rollAttack(kicker));
		await waitFor(() => coversSince(count, kicked[1]).length === 2, { message: "the kicks at the second" });
		expect(shown, "a plain Kick, then Hurricane Kick").toEqual([false, true]);
		expect(new Set(coversSince(count, kicked[1])), "the kicks' box").toEqual(new Set([COVER[3].defense]));
		releaseTargets();
	}, SLOW);

	it("Aquatic Training's cover is ¼ better in aquatic terrain, not underwater, and so is its Reflex save (p208)", async () => {
		const swimmer = await makeActor("agent", { ...linked });
		await giveFeats(swimmer, ["Aquatic Training"]);
		await facing(swimmer);
		await waitFor(() => coverRulesOf(swimmer).offered.length === 1, { message: "Aquatic Training's rise" });
		expect(coverRulesOf(swimmer).rises, "no terrain read").toBe(0);
		await canvas.scene.setFlag(SYSTEM_ID, "terrain", "aquatic");
		expect(coverRulesOf(swimmer).rises, "in the water").toBe(1);
		const count = game.messages.size;
		// The save dialog asks it with the save's other rules, ticked to start with.
		let ticked = null;
		answerDialog((_dialog, element) => {
			ticked = [...element.querySelectorAll("[name^='featRules.']")].map((input) => input.checked);
			change(element.querySelector("[name=cover]"), 2);
		});
		await withDice(everyDie(10), () => promptSave(swimmer, "reflex"));
		const save = await newMessage(count, (message) => cardState(message)?.save?.key === "reflex", "the Reflex save");
		const coverLine = cardState(save).modifiers.find((modifier) => modifier.label === "cover");
		expect(ticked, "the rise's box, ticked").toEqual([true]);
		expect(coverLine?.value, "½ cover made ¾").toBe(COVER[3].reflex);
		await addStatus(swimmer, "underwater");
		expect(coverRulesOf(swimmer), "underwater").toEqual({ rises: 0, offered: [] });
	}, SLOW);

	it("Superior Cover reads the cover, lasts 1 full round, and ends once no cover is left (p177)", async () => {
		const soldier = await makeActor("agent", { ...linked });
		await giveFeats(soldier, ["Superior Cover"]);
		const hunker = await actionKeyed(soldier, "superiorCover");
		await facing(soldier);
		// No cover at all: the prompt starts at 0, and 0 is refused.
		let start = null;
		answerDialog((_dialog, element) => {
			start = element.querySelector("[name=value]")?.value ?? null;
		});
		expect(await useFeatAction(soldier, hunker.ref), "refused without cover").toBe(false);
		expect(start).toBe("0");
		expect(activeMarks(soldier).includes(HUNKER_MARK)).toBe(false);
		// ½ cover for as long as they aren't flat-footed.
		await soldier.createEmbeddedDocuments("Item", [coverFeat("Sandbags", [{ steps: 2, scenery: true }], { notStatus: "flatFooted" })]);
		await waitFor(() => soldier.system.featEffects?.sideCover?.length === 1, { message: "the cover" });
		answerDialog((_dialog, element) => {
			start = element.querySelector("[name=value]")?.value ?? null;
		});
		expect(await useFeatAction(soldier, hunker.ref), "hunkered down").toBe(true);
		expect(start, "the cover's Reflex bonus").toBe(String(COVER[2].reflex));
		const mark = soldier.system.marks.find((entry) => entry.key === HUNKER_MARK);
		expect(mark?.per, "1 full round lasts the fight, or the scene outside one").toBe("scene");
		await waitFor(() => soldier.system.combat.dr.melee === COVER[2].reflex && soldier.system.combat.dr.ranged === COVER[2].reflex, { message: "the DR" });
		const count = game.messages.size;
		await addStatus(soldier, "flatFooted");
		await newMessage(count, (message) => message.content.includes(loc("spycraft.coverFeats.hunkerEnds", { name: soldier.name })), "the end note");
		await waitFor(() => !activeMarks(soldier).includes(HUNKER_MARK), { message: "the mark gone" });
		await removeStatuses(soldier, ["flatFooted"]);
	}, SLOW);
});
