/**
 * M103: what checks cost. A Remote-tagged check made without talking to its targets directly is −6, or −4 with Media
 * Personality (p33, p103); Friends in Low Places cuts a Canvass Area's money, $10 at least (p74–75).
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { cardState } from "../../module/chat/check-card.js";
import { money } from "../../module/i18n.js";
import { answerDialog, describe, expect, it, makeActor, waitFor } from "./harness.js";
import { FUNDED, fill, fillNext, freshAgent, loc, rendered, withDice } from "./helpers.js";

/** An agent holding a homebrew feat with these rules, once they're worked out. */
async function agentWithRules(rules) {
	const agent = await makeActor("agent");
	const [feat] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Broker", type: "feat", system: { rules, waived: true } }]);
	await waitFor(() => rules.every((rule) => agent.system.rules.some((held) => held.ref === `feat:${feat.id}/${rule.id}`)), { message: "the feat's rules" });
	return agent;
}

/** An endorsement (Networking, p146), which carries the Remote tag: from afar or not, with the box's state checked. */
function endorse(agent, { remote }) {
	answerDialog((_dialog, element) => {
		const box = element.querySelector("[data-check-tag=RMT]");
		expect(box, "the Remote box").toBeTruthy();
		expect(box.hidden, "the Remote box shown").toBe(false);
		fill(element, { dc: "10", remote });
		// Each is an endorsement of its own, not a retry of the last, which would wait out its hour (p104; M141).
		const retry = element.querySelector("[name=retry]");
		if (retry) retry.checked = false;
	});
	return withDice([[12, 20]], () => rollSkillCheck(agent, "networking", { check: "endorsement" }));
}

describe("m103 check costs", () => {
	it("a Remote check from afar is −6, and −4 with Media Personality (p33, p103)", async () => {
		const agent = await freshAgent();
		const near = cardState(await endorse(agent, { remote: false })).bonus;
		const far = await endorse(agent, { remote: true });
		expect(cardState(far).bonus - near).toBe(-6);
		const element = await rendered(far);
		expect(element.textContent).toContain(loc("spycraft.checkTimes.remoteLine", { penalty: "−6" }));
		const media = await agentWithRules([{ id: "media", kind: "effect", key: "remotePenalty", value: -4 }]);
		const mediaNear = cardState(await endorse(media, { remote: false })).bonus;
		const mediaFar = await endorse(media, { remote: true });
		expect(cardState(mediaFar).bonus - mediaNear).toBe(-4);
		expect((await rendered(mediaFar)).textContent).toContain(loc("spycraft.checkTimes.remoteLine", { penalty: "−4" }));
	});

	it("the Remote box stays hidden for a check without the tag", async () => {
		const agent = await freshAgent();
		let hidden = null;
		answerDialog((_dialog, element) => {
			hidden = element.querySelector("[data-check-tag=RMT]")?.hidden ?? true;
			fill(element, { dc: "5" });
		});
		await withDice([[12, 20]], () => rollSkillCheck(agent, "athletics", { check: "climb" }));
		expect(hidden).toBe(true);
	});

	it("Friends in Low Places cuts a Canvass Area's money, and the card tells it (p74–75)", async () => {
		const when = { check: "investigation.canvassArea" };
		const agent = await agentWithRules([
			{ id: "cost", kind: "effect", key: "costScale", value: 0.25, when },
			{ id: "costMin", kind: "effect", key: "costMin", value: 10, when }
		]);
		// An open area's rumors, at no risk: $500 × 1/4 = $125, which 1/4 makes $31.
		const picks = [{ group: "area", row: "open" }, { group: "information", row: "rumors" }, { group: "risk", row: "none" }];
		fillNext({ dcTable: JSON.stringify({ name: "canvassArea", picks }) });
		fillNext({ place: "Docks" });
		const card = await withDice([[12, 20]], () => rollSkillCheck(agent, "investigation", { check: "canvassArea" }));
		expect(cardState(card).dcTable.costCut).toEqual({ scale: 0.25, min: 10 });
		const line = loc("spycraft.checkTimes.costCut", { cost: money(31), full: money(125) });
		await rendered(card, (element) => element.textContent.includes(line));
		// Without the rules, the table's own cost, which must be on hand (p138; M140).
		const plain = await freshAgent(FUNDED);
		fillNext({ dcTable: JSON.stringify({ name: "canvassArea", picks }) });
		fillNext({ place: "Docks" });
		const own = await withDice([[12, 20]], () => rollSkillCheck(plain, "investigation", { check: "canvassArea" }));
		expect(cardState(own).dcTable.costCut).toBe(undefined);
		await rendered(own, (element) => element.textContent.includes(loc("spycraft.tables.cost", { cost: money(125) })));
	});
});
