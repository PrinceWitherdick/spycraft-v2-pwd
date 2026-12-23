/**
 * M44, against: rules of the character a check is aimed at (Silver Tongue, Traceless, p198, p207), the Mingling
 * feats' changes to Table 2.25 with a crowd's synergy and invisibility (p197), and Doublespeak's scene-long shift
 * toward the team for an action die (p35).
 */
import { rollQuickCheck } from "../../module/actions/check.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { cardState } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, sceneWithTokens, waitFor } from "./harness.js";
import {
	applyResult, cardWith, clickCard, giveFeats, linked, loc, makePlayer, newMessage, releaseTargets, rollGcCheck, tokenOf, withDice
} from "./helpers.js";

/** An agent holding written feats, once their rules are worked out. */
async function agentWithFeats(names, data = {}) {
	const agent = await makeActor("agent", { ...linked, ...data });
	const feats = await giveFeats(agent, names);
	await waitFor(() => feats.every((feat) => agent.system.rules.some((rule) => rule.ref.startsWith(`feat:${feat.id}/`))), { message: "the feats' rules" });
	return agent;
}

describe("m44-against", () => {
	it("an opposing Sense Motive and an observer's Notice read the target's rules (Silver Tongue, Traceless)", async () => {
		const agent = await agentWithFeats(["Silver Tongue", "Traceless"], { system: { attributes: { cha: { base: 16 } } } });
		const npc = await makeActor("npc", { name: "Smoke Watcher" });
		const quick = (skill, check, aimedAt) => withDice([[10, 20]], () => rollQuickCheck(npc, { skill, check, attribute: "wis", aimedAt }));
		const plain = await quick("senseMotive", "detectLie", null);
		const aimed = await quick("senseMotive", "detectLie", agent);
		// Silver Tongue adds the target's Cha modifier (+3) to the error range.
		expect(cardState(aimed).error - cardState(plain).error).toBe(3);
		// F-135: and the card names it as what widened the range.
		const notes = cardState(aimed).rangeNotes ?? [];
		expect(notes.some((note) => note.name === "Silver Tongue" && note.part === "error" && note.value === 3), `Silver Tongue's note in ${JSON.stringify(notes)}`).toBe(true);
		const looking = await quick("notice", "awareness", null);
		const atAgent = await quick("notice", "awareness", agent);
		// Traceless: harder by the target's Covert feats (Traceless itself).
		expect(cardState(atAgent).bonus - cardState(looking).bonus).toBe(-1);
		expect(cardState(atAgent).modifiers.some((modifier) => modifier.name === "Traceless")).toBe(true);
	});

	it("Mingling feats halve a run's penalty, add the crowd's synergy and leave the escaped invisible (p197)", async () => {
		const agent = await agentWithFeats(["Mingling Basics", "Mingling Mastery"]);
		const npc = await makeActor("npc", { name: "Smoke Lookout", ...linked });
		await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: npc, x: 4, y: 2 }]);
		await waitFor(() => tokenOf(agent)?.targetArrows && tokenOf(npc)?.targetArrows, { message: "the tokens drawn" });
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const card = await rollGcCheck(agent, "blend", "stealth", { natural: 18, more: [{ g__movement: "running", crowdPeople: 600 }] });
		const state = cardState(card);
		// 600 people is Size Rating 5; running's −8/+3 is halved to −4/+1.
		expect(state.modifiers.find((modifier) => modifier.label === "synergy" && modifier.applied)?.value).toBe(5);
		expect(state.reason).toContain("−4");
		expect(state.apply.invisible).toBe(true);
		const count = game.messages.size;
		// The dice stay fixed until the observer's check is posted, however many steps its roll takes after the click.
		const theirs = await withDice([[2, 20]], async () => {
			await clickCard(card, "[data-card-extra=rollObservers]");
			return newMessage(count, (message) => cardState(message)?.detection?.message === card.id, "the observer's check");
		});
		expect(cardOutcome(cardState(theirs)).result).toBeLessThan(cardOutcome(cardState(card)).result);
		await applyResult(card);
		await cardWith(loc("spycraft.detection.hiddenFrom", { name: agent.name, observers: npc.name }), count);
		await waitFor(() => agent.statuses.has("invisible"), { message: "invisible" });
		await cardWith(loc("spycraft.detection.invisible", { name: agent.name }), count);
	});

	it("Doublespeak worsens a targeted NPC toward the whole team for the scene, for 1 action die (p35)", async () => {
		const agent = await makeActor("agent", linked);
		const [faceman] = await giveItems(agent, "classes", "Faceman");
		await agent.update({ "system.advancement": [{ class: faceman.id, vitality: 0, attribute: "" }], "system.actionDice.value": 3 });
		const rule = await waitFor(() => agent.system.rules.find((entry) => entry.key === "doublespeak"), { message: "Doublespeak's rule" });
		const player = await makePlayer();
		const ally = await makeActor("agent", { name: "Smoke Ally", ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		const npc = await makeActor("npc", { name: "Smoke Mark", ...linked });
		await sceneWithTokens([{ actor: agent, x: 2, y: 2 }, { actor: npc, x: 4, y: 2 }]);
		await waitFor(() => tokenOf(agent)?.targetArrows && tokenOf(npc)?.targetArrows, { message: "the tokens drawn" });
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const before = npc.system.dispositionToward(agent.id);
		answerDialog((_dialog, element) => {
			element.querySelector("[name=choice]").value = "worse";
		});
		expect(await useFeatAction(agent, rule.ref)).toBe(true);
		await waitFor(() => npc.system.dispositionToward(agent.id) !== before, { message: "the disposition to worsen" });
		expect(npc.system.dispositionToward(agent.id)).toBe("aloof");
		const toward = (actor) => npc.system._source.dispositions.find((entry) => entry.actor === actor.id);
		expect(toward(agent).scene).toBe(-1);
		// Toward the team: the players' other agents too.
		expect(toward(ally)?.grade).toBe("aloof");
		expect(agent.system.actionDice.value).toBe(2);
		// An NPC takes one automatic shift a mission (p459).
		expect(await useFeatAction(agent, rule.ref)).toBe(false);
	});

	it("Doublespeak with nothing targeted names the character and tells the GC the shift to apply (p35, p459)", async () => {
		const agent = await makeActor("agent", { ...linked, name: "Smoke Talker" });
		const [faceman] = await giveItems(agent, "classes", "Faceman");
		await agent.update({ "system.advancement": [{ class: faceman.id, vitality: 0, attribute: "" }], "system.actionDice.value": 3 });
		const rule = await waitFor(() => agent.system.rules.find((entry) => entry.key === "doublespeak"), { message: "Doublespeak's rule" });
		await releaseTargets();
		const count = game.messages.size;
		answerDialog((_dialog, element) => {
			element.querySelector("[name=whom]").value = "the bartender";
			element.querySelector("[name=choice]").value = "worse";
		});
		expect(await useFeatAction(agent, rule.ref)).toBe(true);
		const card = await cardWith(loc("spycraft.disposition.untargetedUsed", { name: agent.name, action: "Doublespeak", npc: "the bartender" }), count);
		const text = card.content;
		expect(text).toContain(loc("spycraft.disposition.towardTeam", { name: agent.name }));
		expect(text).toContain(loc("spycraft.disposition.worsensOne"));
		expect(text).toContain(loc("spycraft.disposition.untilScene"));
		// Worse has no best grade to stop at.
		expect(text).not.toContain(loc("spycraft.disposition.noBetter", { grade: loc("spycraft.disposition.grades.supportive") }));
		expect(agent.system.actionDice.value).toBe(2);
		// Closing the prompt spends nothing.
		answerDialog(async (dialog, element) => {
			for (const button of element.querySelectorAll("footer button")) button.remove();
			await dialog.close();
		});
		expect(await useFeatAction(agent, rule.ref)).toBe(false);
		expect(agent.system.actionDice.value).toBe(2);
	});
});
