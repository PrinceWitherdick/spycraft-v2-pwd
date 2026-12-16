/**
 * B7 of the live test's fixes: attack, defense and damage bonuses on the wrong weapon, at the wrong amount, or never
 * arriving (docs/plans/live-test-findings.md). Each test names the finding it would have caught. Page numbers are PDF
 * pages.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, importFromPack, it, makeActor, waitFor } from "./harness.js";
import {
	PISTOL, agentWithGear, everyDie, fillNext, giveFeats, linked, loc, newMessage, rendered, tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

/** An agent and a Thug on a viewed scene, the Thug targeted. */
async function besideThug(agent, { gap = 1 } = {}) {
	const npc = await importFromPack("npcs", "Thug");
	await viewScene([{ actor: agent, x: 5, disposition: FRIENDLY }, { actor: npc, x: 5 + gap, disposition: HOSTILE }]);
	await tokensDrawn(agent, npc);
	tokenOf(npc).setTarget(true, { releaseOthers: true });
	return tokenOf(npc).actor;
}

describe("B7 final attacks with the right weapon", () => {
	it("F-112: Snap Shot's final attack opens with the weapon that dropped the opponent, not unarmed (p184)", async () => {
		const agent = await agentWithGear([PISTOL]);
		await giveFeats(agent, ["Snap Shot"]);
		await besideThug(agent, { gap: 2 });
		const pistol = agent.items.find((item) => item.name === PISTOL);
		const count = game.messages.size;
		fillNext({});
		await withDice(everyDie(19), () => rollAttack(agent, { weapon: pistol.id }));
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		// The damage dropped the Thug (hit-triggers.js marks the card so as it's settled).
		await card.setFlag(SYSTEM_ID, "dropped", true);
		const element = await rendered(card, (html) => [...html.querySelectorAll("[data-card-extra^=reaction-]")].some((button) => button.textContent.includes("Snap")));
		let title = null;
		answerDialog((dialog) => {
			title = dialog.title;
			return "cancel";
		});
		[...element.querySelectorAll("[data-card-extra^=reaction-]")].find((button) => button.textContent.includes("Snap")).click();
		await waitFor(() => title, { message: "the final attack's dialog" });
		expect(title).toBe(loc("spycraft.attack.title", { weapon: PISTOL }));
	});
});

describe("B7 Defense", () => {
	it("F-091: Bloodstain Resistant adds the appearance modifier to Defense, but not in obvious armor (p203)", async () => {
		const agent = await makeActor("agent", linked);
		await agent.update({ "system.wealth.lifestyle": 10 });
		const appearance = agent.system.wealth.appearance;
		expect(appearance, "Lifestyle 10 looks good").toBeGreaterThan(0);
		const before = agent.system.defense.total;
		const [feat] = await giveFeats(agent, ["Bloodstain Resistant"]);
		await waitFor(() => agent.system.defense.total === before + appearance, { message: `Defense ${before} + ${appearance}` });
		const [suit] = await giveItems(agent, "armor", "Biohazard suit (sealed)");
		await suit.update({ "system.worn": true });
		const suited = agent.system.defense.total;
		await feat.delete();
		await waitFor(() => !agent.items.get(feat.id), { message: "the feat gone" });
		expect(agent.system.defense.total, "the feat gave nothing in obvious armor").toBe(suited);
	});
});
