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
	SLOW, change, everyDie, giveFeats, linked, loc, newMessage, releaseTargets, tokenOf, tokensDrawn, viewScene, withDice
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
