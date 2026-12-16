/**
 * B10 of the live test's fixes: attributes, skills and picks on an agent (docs/plans/live-test-findings.md). Each test
 * names the finding it would have caught.
 */
import { rollKnowledgeCheck } from "../../module/actions/check.js";
import { abilityKey } from "../../module/rules/classes.js";
import { describe, expect, flagOf, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { boughtAttributes, fillNext, giveFeats, SLOW, warningKeys, withDice } from "./helpers.js";

/**
 * An agent with bought scores, levels in one compendium class, and options picked for its abilities.
 * @param {object} [input]
 * @param {Record<string, number>} [input.attributes] Bought scores.
 * @param {string} [input.name="Soldier"]
 * @param {number} [input.levels=1]
 * @param {[string, string][]} [input.picks] Ability names and option keys.
 * @returns {Promise<Actor>}
 */
async function agentWith({ attributes = {}, name = "Soldier", levels = 1, picks = [] } = {}) {
	const agent = await makeActor("agent", { system: { attributes: boughtAttributes({ str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10, ...attributes }) } });
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `Career Level ${levels}` });
	return agent;
}

/** The agent's six scores, in sheet order. */
const scoresOf = (agent) => ["str", "dex", "con", "int", "wis", "cha"].map((key) => agent.system.attributes[key].value);

describe("B10 attributes, skills and picks", () => {
	it("F-166: Candidate raises the two lowest after the Talent has applied (p210)", async () => {
		const agent = await agentWith({ attributes: { str: 14, dex: 12, con: 12, int: 12, wis: 13, cha: 9 } });
		await giveItems(agent, "talents", "Fit");
		await waitFor(() => agent.system.attributes.str.value === 16, { message: "Fit applied" });
		await giveFeats(agent, ["Candidate"]);
		// Fit leaves Int 10 and Cha 9 the two lowest.
		await waitFor(() => agent.system.attributes.cha.value === 10, { message: "Cha raised" });
		expect(scoresOf(agent)).toEqual([16, 12, 12, 11, 13, 10]);
		expect(agent.system.tieScores.feat.int, "the feat reads Int after Fit").toBe(10);
		expect(warningKeys(agent), "no tie to settle").not.toContain("spycraft.warnings.featChoice");
	}, SLOW);

	it("F-166: Test Subject's highest and lowest read the scores after Agile (p27)", async () => {
		const agent = await agentWith({ attributes: { str: 15, dex: 14, con: 12, int: 12, wis: 11, cha: 10 } });
		await giveItems(agent, "talents", "Agile");
		await giveItems(agent, "specialties", "Test Subject");
		// Agile: Dex 16, Str 13. Test Subject then raises Dex, the highest, and lowers Cha, the lowest.
		await waitFor(() => agent.system.attributes.dex.value === 18, { message: "Dex raised" });
		expect(scoresOf(agent)).toEqual([13, 18, 12, 12, 11, 8]);
	}, SLOW);

	it("F-170, F-301: a tie for the lowest or highest is flagged until the player settles it (p19, p210)", async () => {
		const agent = await agentWith();
		await giveFeats(agent, ["Candidate"]);
		await waitFor(() => warningKeys(agent).includes("spycraft.warnings.featChoice"), { message: "the feat's tie flagged" });
		const feat = agent.items.find((item) => item.name === "Candidate");
		await feat.update({ "system.grants": feat.system.toObject().grants.map((grant, index) => ({ ...grant, choice: ["int", "wis"][index] })) });
		await waitFor(() => !warningKeys(agent).includes("spycraft.warnings.featChoice"), { message: "the tie settled" });
		expect(scoresOf(agent)).toEqual([10, 10, 10, 11, 11, 10]);

		// Reliable on an agent with four tied for the lowest: flagged until chosen, and its sheet offers only those tied.
		const second = await agentWith({ attributes: { str: 13, dex: 14, con: 12, int: 12, wis: 12, cha: 12 } });
		const [talent] = await giveItems(second, "talents", "Reliable");
		// Its first class skill chosen, the tie is the one choice left.
		await talent.update({ "system.grants": talent.system.toObject().grants.map((grant) => (grant.type === "classSkill" && !grant.levels ? { ...grant, choice: "bluff" } : grant)) });
		await waitFor(() => warningKeys(second).includes("spycraft.warnings.grantsUnchosen"), { message: "the Talent's tie flagged" });
		const sheet = await renderSheet(second.items.get(talent.id));
		try {
			const lowest = talent.system.grants.findIndex((grant) => grant.key === "lowest");
			const select = await waitFor(() => sheet.element.querySelector(`select[name='system.grants.${lowest}.choice']`), { message: "the tie's select" });
			expect([...select.options].map((option) => option.value).filter(Boolean)).toEqual(["con", "int", "wis", "cha"]);
		} finally {
			await sheet.close();
		}
	}, SLOW);

	it("F-301: a lowest or highest names the attribute it lands on, not a pick outside the tie (p22)", async () => {
		const agent = await agentWith({ attributes: { str: 13, dex: 14, con: 12, int: 12, wis: 12, cha: 11 } });
		const [talent] = await giveItems(agent, "talents", "Reliable");
		const grants = talent.system.toObject().grants.map((grant) => ({ ...grant, choice: grant.key === "lowest" ? "con" : grant.key === "highest" ? "str" : grant.choice }));
		await talent.update({ "system.grants": grants });
		// Cha alone is lowest and Dex alone highest: the stored picks don't count, and aren't named.
		await waitFor(() => agent.system.attributes.cha.value === 13 && agent.system.attributes.dex.value === 12, { message: "Cha up, Dex down" });
		const sheet = await renderSheet(agent.items.get(talent.id));
		try {
			const text = sheet.element.textContent;
			expect(text).toContain(`+2 ${game.i18n.localize("spycraft.attributes.cha")}`);
			expect(text).not.toContain(`+2 ${game.i18n.localize("spycraft.attributes.con")}`);
			const lowest = talent.system.grants.findIndex((grant) => grant.key === "lowest");
			expect(sheet.element.querySelector(`select[name='system.grants.${lowest}.choice']`), "nothing to choose with no tie").toBe(null);
		} finally {
			await sheet.close();
		}
	}, SLOW);

	it("F-308: Brainy's untyped Knowledge bonus stacks with Photographic Memory's insight bonus (p20, p202)", async () => {
		const agent = await agentWith({ attributes: { int: 14 } });
		await giveItems(agent, "talents", "Brainy");
		await giveFeats(agent, ["Photographic Memory"]);
		await waitFor(() => agent.system.knowledgeBonus === 1, { message: "Brainy's bonus apart from insight" });
		fillNext({ dc: "10" });
		const message = await withDice([[10, 20]], () => rollKnowledgeCheck(agent));
		const state = flagOf(game.messages.get(message.id), "check");
		// Level 1 + Int 3 (14, Brainy's +2) + Brainy's bonus 1 + the feat's insight 2.
		expect(state.bonus).toBe(7);
	}, SLOW);
});
