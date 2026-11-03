/**
 * M72: skill points and picks. I Can Swim's banked points spent from the check dialog (p202), Talented's paired ranks and
 * Well-Rounded's cheap first ranks (p203), Candidate's tie broken on the feat's sheet (p210), Everyday Genius's Basic
 * Skill feat for the session (p202), Field of Expertise's points for the key skill (p86), and the Pointman's
 * cross-class picks (p42).
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { abilityKey } from "../../module/rules/classes.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { giveFeats, pause, setSetting, setting, SLOW } from "./helpers.js";

/**
 * An agent with levels in one compendium class, options picked for its abilities, and feats.
 * @param {object} [input]
 * @param {string} [input.name="Soldier"]
 * @param {number} [input.levels=1]
 * @param {[string, string][]} [input.picks] Ability names (or cross-class keys) and option keys.
 * @param {string[]} [input.feats]
 * @param {object} [input.attributes] Bought scores.
 * @returns {Promise<Actor>}
 */
async function classAgent({ name = "Soldier", levels = 1, picks = [], feats = [], attributes = {} } = {}) {
	const agent = await makeActor("agent", { system: { attributes: Object.fromEntries(Object.entries(attributes).map(([key, base]) => [key, { base }])) } });
	const [cls] = await giveItems(agent, "classes", name);
	// An expert class's entry requirements are waived, so its abilities count.
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: ability.includes(":") ? ability : abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	if (feats.length) await giveFeats(agent, feats);
	await waitFor(() => agent.system.careerLevel === levels, { message: `Career Level ${levels}` });
	return agent;
}

/** The agent's action rule with this field, once their rules hold it. */
const actionWith = (agent, field) => waitFor(() => agent.system.rules?.find((rule) => rule.kind === "action" && rule[field]), { message: `the ${field} action` });

describe("M72 skill points and picks", () => {
	it("I Can Swim: the check dialog buys a rank with banked points before the roll (p202)", async () => {
		const agent = await classAgent({ feats: ["I Can Swim"] });
		await waitFor(() => agent.system.skillPoints.banked > 0, { message: "banked points" });
		const banked = agent.system.skillPoints.banked;
		const before = agent.system.skills.notice.ranks;
		let shown = null;
		answerDialog(async (_dialog, element) => {
			const button = await waitFor(() => element.querySelector("[data-skill-bank]:not([hidden])"), { message: "the bank button" });
			shown = button.textContent.trim();
			button.click();
			await waitFor(() => agent.system.skills.notice.ranks === before + 1, { message: "a rank bought" });
			return undefined;
		});
		const count = game.messages.size;
		await rollSkillCheck(agent, "notice");
		expect(shown, "the button names the price").toContain("pt");
		expect(agent.system._source.skills.notice.bought[0], "bought at Level 1").toBe(before + 1);
		expect(agent.system.skillPoints.banked).toBe(banked - agent.system.skills.notice.cost);
		await waitFor(() => game.messages.size > count, { message: "the check's card" });
		// No button without the feat.
		const plain = await classAgent();
		let found = true;
		answerDialog(async (_dialog, element) => {
			found = Boolean(element.querySelector("[data-skill-bank]"));
			return undefined;
		});
		await rollSkillCheck(plain, "notice");
		expect(found, "no bank button without I Can Swim").toBe(false);
	}, SLOW);

	it("Talented pairs a Basic Skill feat's skills, and Well-Rounded's first ranks cost 1 (p203)", async () => {
		const agent = await classAgent({ feats: ["Talented", "Well-Rounded"] });
		const talented = agent.items.find((item) => item.name === "Talented");
		await talented.update({ "system.choice": "observer" });
		await agent.update({ "system.skills.notice.bought": [2] });
		await waitFor(() => agent.system.skills.search.ranks === 2, { message: "Search's paired ranks" });
		expect(agent.system.skills.search.paired).toBe(2);
		const cross = Object.entries(agent.system.skills).find(([, skill]) => !skill.classSkill && skill.ranks === 0)?.[0];
		expect(Boolean(cross), "a cross-class skill").toBe(true);
		expect(agent.system.skills[cross].cost, "a cheap first rank").toBe(1);
		await agent.update({ [`system.skills.${cross}.bought`]: [3] });
		await waitFor(() => agent.system.skills[cross].cost === 2, { message: "the 4th rank at 2" });
	}, SLOW);

	it("Candidate's tie is broken on the feat's sheet (p210)", async () => {
		const agent = await classAgent({ feats: ["Candidate"], attributes: { str: 8, dex: 8, con: 8, int: 12, wis: 12, cha: 12 } });
		await waitFor(() => agent.system.attributes.str.value === 9 && agent.system.attributes.dex.value === 9, { message: "the first two raised" });
		const feat = agent.items.find((item) => item.name === "Candidate");
		const sheet = await renderSheet(feat);
		try {
			const select = await waitFor(() => sheet.element.querySelector("select[name='tiePicks.0']"), { message: "the tie pick" });
			expect([...select.options].map((option) => option.value)).toEqual(["str", "dex", "con"]);
			select.value = "con";
			select.dispatchEvent(new Event("change", { bubbles: true }));
			await waitFor(() => agent.system.attributes.con.value === 9, { message: "Con raised" });
			// The second grant's select showed Dex (Str went to the first), and the form saves both.
			expect([agent.system.attributes.str.value, agent.system.attributes.dex.value]).toEqual([8, 9]);
			expect(feat.system.grants.map((grant) => grant.key)).toEqual(["lowest", "lowest"]);
		} finally {
			await sheet.close();
		}
	}, SLOW);

	it("Everyday Genius takes a Basic Skill feat until the session ends (p202)", async () => {
		const agent = await classAgent({ feats: ["Everyday Genius"] });
		const action = await actionWith(agent, "temporaryFeat");
		expect(action.temporaryFeat).toEqual({ tree: "basicSkill", per: "session" });
		expect(await useFeatAction(agent, action.ref)).toBe(true);
		const feat = await waitFor(() => agent.items.find((item) => item.type === "feat" && item.flags?.[SYSTEM_ID]?.lent), { message: "the feat" });
		expect(feat.system.tree).toBe("basicSkill");
		expect(feat.flags[SYSTEM_ID].lent.per).toBe("session");
		await setSetting("session", (Number(setting("session")) || 1) + 1);
		await waitFor(() => !agent.items.has(feat.id), { message: "the feat cleared as the session ends" });
	}, SLOW);

	it("Field of Expertise's points buy only the key skill's ranks (p86)", async () => {
		const agent = await classAgent({ name: "Virtuoso", levels: 2, picks: [["Field of Expertise", "science"]] });
		await waitFor(() => agent.system.skillPoints.earmarked?.length, { message: "the key skill's points" });
		expect(agent.system.skillPoints.earmarked).toEqual([{ skill: "science", total: 2, used: 0 }]);
		await agent.update({ "system.skills.science.bought": [1, 1] });
		await waitFor(() => agent.system.skillPoints.earmarked[0].used === 2, { message: "the points spent" });
	}, SLOW);

	it("a Pointman's cross-class pick brings the other class's ability, and its own options on the class sheet (p42)", async () => {
		const agent = await classAgent({ name: "Pointman", levels: 9, picks: [["Cross-Class Ability", "scout: sneak attack"], ["Cross-Class Ability", "advocate: by any means"]] });
		const sneak = await waitFor(() => agent.system.rules.find((rule) => rule.ref?.includes(":scout: sneak attack/")), { message: "Sneak Attack's rule" });
		expect(sneak.name).toBe("Sneak Attack");
		const cls = agent.items.find((item) => item.type === "class");
		const sheet = await renderSheet(cls);
		try {
			const select = await waitFor(() => sheet.element.querySelector("select[name^='crossPicks.']"), { message: "By Any Means' own pick" });
			select.value = select.options[1].value;
			select.dispatchEvent(new Event("change", { bubbles: true }));
			await waitFor(() => cls.system.picks.some((entry) => entry.ability === "advocate: by any means"), { message: "the pick saved" });
			expect(cls.system.picks.filter((entry) => entry.ability === "cross-class ability")).toHaveLength(2);
		} finally {
			await sheet.close();
		}
		await pause(100);
	}, SLOW);
});
