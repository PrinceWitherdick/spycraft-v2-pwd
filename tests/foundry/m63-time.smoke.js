/**
 * M63, quicker checks, in play. Simply Irresistible halves a Networking check's hour (p207); two cuts ticked together
 * leave only the deeper one and its error range (p31, p70); a Pointman's Assistance is offered on a teammate's check
 * and rounds up (p42); a cut time that varies names its minimum on the card (Friends in Low Places, p74).
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { cardState } from "../../module/chat/check-card.js";
import { answerDialog, describe, expect, it, makeActor, waitFor } from "./harness.js";
import { fill, giveFeats, loc, makePlayer, releaseTargets, rendered, withDice } from "./helpers.js";

/** An agent holding a homebrew feat with these rules, once they're worked out. */
async function agentWithRules(rules, data = {}) {
	const agent = await makeActor("agent", data);
	const [feat] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Hurry", type: "feat", system: { rules, waived: true } }]);
	await waitFor(() => rules.every((rule) => agent.system.rules.some((held) => held.ref === `feat:${feat.id}/${rule.id}`)), { message: "the feat's rules" });
	return agent;
}

/** Answer the next check dialog: tick the rule boxes whose labels hold these words, and set a DC. */
function tickNext(...words) {
	answerDialog((_dialog, element) => {
		const boxes = [...element.querySelectorAll("input[name^='featRules.']")];
		for (const text of words) {
			const box = boxes.find((input) => (input.closest("label, .form-group, li, div")?.textContent ?? "").includes(text));
			expect(box, `a box saying "${text}"`).toBeTruthy();
			box.checked = true;
		}
		fill(element, { dc: "10" });
	});
}

/** A card's time as "count unit". */
const timeOf = (state) => `${state.time?.count} ${state.time?.unit}`;

/**
 * An endorsement, which takes 1 hour (Networking, p147), aimed at no one: a target left from an earlier batch would make
 * it ask whom the target is turned toward, and refuse it with nobody to name (module/actions/social.js askSecond).
 */
const endorse = (agent) => {
	releaseTargets();
	return withDice([[12, 20]], () => rollSkillCheck(agent, "networking", { check: "endorsement" }));
};

/** Two Short Con-like stages of one source: +1 for 1/2 the time, +2 for 1/4. */
const STAGES = [
	{ id: "halfError", kind: "modifier", roll: "skill", field: "error", value: 1, box: "half", when: { skill: "networking", ask: true }, text: "Hurry half" },
	{ id: "halfTime", kind: "effect", key: "timeScale", value: 0.5, box: "half", when: { skill: "networking", ask: true }, text: "Hurry half" },
	{ id: "quarterError", kind: "modifier", roll: "skill", field: "error", value: 2, box: "quarter", when: { skill: "networking", ask: true }, text: "Hurry quarter" },
	{ id: "quarterTime", kind: "effect", key: "timeScale", value: 0.25, box: "quarter", when: { skill: "networking", ask: true }, text: "Hurry quarter" }
];

describe("M63 quicker checks", () => {
	it("Simply Irresistible halves a Networking check's time, to 30 minutes from an hour (p207)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Simply Irresistible"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "timeScale"), { message: "Simply Irresistible's rules" });
		tickNext();
		const state = cardState(await endorse(agent));
		expect(timeOf(state)).toBe("30 minute");
	});

	it("two cuts ticked together leave only the deeper one, and its error range alone (p31, p70)", async () => {
		const plain = await makeActor("agent");
		tickNext();
		const base = cardState(await endorse(plain)).error;
		const agent = await agentWithRules(STAGES);
		tickNext("Hurry half", "Hurry quarter");
		const state = cardState(await endorse(agent));
		expect(timeOf(state)).toBe("15 minute");
		expect(state.error).toBe(base + 2);
	});

	it("a Pointman's Assistance is offered on a teammate's check, cuts it and rounds up (p42)", async () => {
		const player = await makePlayer();
		const pointman = await agentWithRules([{ id: "assist", kind: "effect", key: "assistance", value: 2 }], {
			ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }
		});
		expect(pointman.hasPlayerOwner).toBe(true);
		// The baseline from another agent, so the check isn't a retry of a failed one (p104).
		const plain = await makeActor("agent");
		tickNext();
		const base = cardState(await endorse(plain)).error;
		const agent = await makeActor("agent");
		const words = loc("spycraft.check.assistance.box", { error: 2, fraction: "1/4" });
		tickNext(words);
		const state = cardState(await endorse(agent));
		expect(timeOf(state)).toBe("15 minute");
		expect(state.error).toBe(base + 2);
		// Nobody assists the Pointman's own check from their own Assistance.
		answerDialog((_dialog, element) => {
			expect(element.textContent).not.toContain(words);
			fill(element, { dc: "10" });
		});
		await endorse(pointman);
		await player.delete();
	});

	it("a cut time that varies names its minimum on the card (Friends in Low Places, p74)", async () => {
		const agent = await agentWithRules([
			{ id: "cut", kind: "effect", key: "timeScale", value: 0.25, when: { check: "investigation.canvassArea" } },
			{ id: "min", kind: "effect", key: "timeMin", value: 600, when: { check: "investigation.canvassArea" } }
		]);
		tickNext();
		const message = await withDice([[12, 20]], () => rollSkillCheck(agent, "investigation", { check: "canvassArea" }));
		const { count, multiplier, atLeast } = cardState(message).time;
		expect([count, multiplier, atLeast]).toEqual([null, 0.25, 600]);
		const element = await rendered(message);
		expect(element.textContent).toContain(loc("spycraft.check.timeVariesMin", {
			multiplier: 0.25, count: 10, unit: loc("spycraft.check.timeUnits.minute")
		}));
	});
});
