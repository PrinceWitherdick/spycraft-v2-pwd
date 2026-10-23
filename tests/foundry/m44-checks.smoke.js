/**
 * M44, checks: how feats and class abilities change the way a check rolls. A check rolled twice keeps the better and
 * names both (Eye for Detail, p73); Tracking Mastery takes 20 on Tracking at any error range (p209); Notice made
 * active (Keen, p72); Forensic Genius cuts a Complex Task's Challenges (p211); …I Know What I'm Doing's bonus d10 boosts
 * the card (p83); School of Hard Knocks' die when the GC activates an error (p83); Calculating's lowest die (p80).
 */
import { rollQuickCheck, rollSkillCheck } from "../../module/actions/check.js";
import { boost, cardState, commitCheckChange } from "../../module/chat/check-card.js";
import { postTaskCard } from "../../module/chat/task-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it, makeActor, waitFor } from "./harness.js";
import { fillNext, giveFeats, rendered, withDice } from "./helpers.js";

/** An agent holding a homebrew feat with these rules, once they're worked out. */
async function agentWithRules(rules, data = {}) {
	const agent = await makeActor("agent", data);
	const [feat] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Habit", type: "feat", system: { rules } }]);
	await waitFor(() => rules.every((rule) => agent.system.rules.some((held) => held.ref === `feat:${feat.id}/${rule.id}`)), { message: "the feat's rules" });
	return agent;
}

/** Run a roll, failing with the warnings it gave if it posts no card. */
async function warnings(body) {
	const given = [];
	const original = ui.notifications.warn;
	ui.notifications.warn = (text, ...rest) => {
		given.push(text);
		return original.call(ui.notifications, text, ...rest);
	};
	try {
		const message = await body();
		expect(message, `a card (warned: ${given.join(" | ")})`).toBeTruthy();
		return message;
	} finally {
		ui.notifications.warn = original;
	}
}

describe("m44-checks", () => {
	it("rolls a check twice, keeps the better and names both on the card (Eye for Detail)", async () => {
		const agent = await agentWithRules([{ id: "twice", kind: "effect", key: "rollTwice", value: true, when: { skill: "search" } }]);
		fillNext({ dc: "10" });
		const message = await withDice([[7, 20], [15, 20]], () => rollSkillCheck(agent, "search"));
		const state = cardState(message);
		expect(state.natural).toBe(15);
		expect(state.rolledTwice).toEqual({ kept: 15, other: 7 });
		const element = await rendered(message);
		expect(element.textContent).toContain("kept 15 over 7");
		// Another skill rolls once.
		fillNext({ dc: "10" });
		const once = await withDice([[7, 20], [15, 20]], () => rollSkillCheck(agent, "notice"));
		expect(cardState(once).natural).toBe(7);
		expect(cardState(once).rolledTwice).toBeFalsy();
	});

	it("takes 20 on Tracking at any error range, and makes Notice active (Tracking Mastery, Keen)", async () => {
		// Untrained, so the error range is 1–3: taking 10 stays barred, taking 20 doesn't.
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Tracking Basics", "Tracking Mastery"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "take20Error"), { message: "Tracking Mastery's rules" });
		// Table 2.48's surface is required (p169).
		const table = JSON.stringify({ name: "tracking", picks: [{ group: "surface", row: "verySoft" }] });
		fillNext({ take: "10", dcTable: table });
		expect(await rollSkillCheck(agent, "survival", { check: "tracking" })).toBeFalsy();
		fillNext({ take: "20", dcTable: table });
		const state = cardState(await warnings(() => rollSkillCheck(agent, "survival", { check: "tracking" })));
		expect(state.take).toBe(20);
		expect(state.error > 1).toBe(true);
		expect(state.time.multiplier).toBe(20);

		const keen = await agentWithRules([{ id: "active", kind: "effect", key: "activeMode", value: true, when: { skill: "notice" } }]);
		const quick = await withDice([[10, 20]], () => rollQuickCheck(keen, { skill: "notice", check: "awareness", attribute: "wis" }));
		expect(cardState(quick).mode).toBe("active");
	});

	it("cuts a Complex Analysis Task's Challenges (Forensic Genius)", async () => {
		const agent = await makeActor("agent");
		await giveFeats(agent, ["Forensic Genius"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "taskChallenges"), { message: "Forensic Genius' rules" });
		const task = await postTaskCard({ actor: agent.uuid, skill: "analysis", check: "forensics", attribute: "wis", dc: 15, challenges: 5 });
		expect(task.flags[SYSTEM_ID].complexTask.need).toBe(3);
		const other = await postTaskCard({ actor: agent.uuid, skill: "security", attribute: "int", dc: 15, challenges: 5 });
		expect(other.flags[SYSTEM_ID].complexTask.need).toBe(5);
	});

	it("rolls a bonus d10 into the card (…I Know What I'm Doing)", async () => {
		const agent = await agentWithRules([{ id: "bonus", kind: "effect", key: "freeBoost", value: 10, when: { attribute: "str" } }]);
		fillNext({ dc: "40", check: "|str" });
		const message = await withDice([[10, 20], [6, 10]], () => rollSkillCheck(agent, "athletics"));
		await waitFor(() => cardState(message).boosts.length === 1, { message: "the bonus die" });
		expect(cardState(message).boosts[0] >= 6).toBe(true);
	});

	it("gives a die when the GC activates the error, and counts the lowest boosting die higher (School of Hard Knocks, Calculating)", async () => {
		const agent = await agentWithRules([
			{ id: "knocks", kind: "effect", key: "errorDie", value: 1 },
			{ id: "calculating", kind: "effect", key: "lowDieValue", value: 5 }
		]);
		await agent.update({ "system.actionDice.value": 2 });
		const failed = await withDice([[1, 20]], () => rollQuickCheck(agent, { skill: "search", check: "perception", attribute: "int", dc: 30 }));
		expect(await commitCheckChange(failed, { type: "error", dice: 1 })).toBe(true);
		await waitFor(() => agent.system.actionDice.value === 3, { message: "School of Hard Knocks' die" });
		await waitFor(() => cardState(failed).errorRewarded, { message: "the reward marked" });

		// An untyped check: a Retry: No check rolled twice in a scene isn't made.
		const rolled = await warnings(() => withDice([[10, 20]], () => rollQuickCheck(agent, { skill: "athletics", attribute: "str", dc: 30 })));
		const bonus = agent.system.actionDice.insight ?? 0;
		await withDice([[1, agent.system.actionDice.die]], () => boost(rolled, agent));
		await waitFor(() => cardState(rolled).boosts.length === 1, { message: "the boost" });
		expect(cardState(rolled).boosts[0]).toBe(5 + bonus);
	});
});
