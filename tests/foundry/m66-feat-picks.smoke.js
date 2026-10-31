/**
 * M66, feat picks and choices: class bonus feats from named trees (the Hacker's, p38), Glib Explanation's Skill
 * Mastery feats for Hustler and its Intimidate (p68), and the Skill Mastery feats that build on the same choice
 * (p201–202).
 */
import { describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import { SLOW } from "./helpers.js";

/**
 * An agent with levels in one compendium class. An expert class's requirements are cleared on the agent's copy, so
 * its abilities work from Level 1.
 * @param {string} name
 * @param {number} levels
 * @returns {Promise<Actor>}
 */
async function classAgent(name, levels) {
	const agent = await makeActor("agent");
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	return agent;
}

const warned = (agent, key) => agent.system.warnings.some((warning) => warning.key === `spycraft.warnings.${key}`);

describe("m66-feat-picks", () => {
	it("a Hacker's bonus feat must be a Gear or Advanced Skill feat (p38)", async () => {
		const agent = await classAgent("Hacker", 4);
		const feats = await waitFor(() => (agent.system.allowances?.feats?.bonus?.length ? agent.system.allowances.feats : null), { message: "the bonus feat" });
		const [slot] = feats.bonus;
		expect([slot.className, slot.trees, slot.count, slot.taken]).toEqual(["Hacker", ["gear", "advancedSkill"], 1, 0]);
		// Basic Combat feats in every choice, the bonus feat's too.
		const names = ["Bandage", "Battle Hardened", "Combat Instincts", "Combat Mobility"].slice(0, feats.allowed);
		const taken = await giveItems(agent, "feats", names);
		await waitFor(() => warned(agent, "bonusFeatTrees"), { message: "the warning" });
		// A Gear feat in place of one of them fills it.
		await agent.deleteEmbeddedDocuments("Item", [taken.at(-1).id]);
		const [gear] = await giveItems(agent, "feats", "Pack Rat");
		await waitFor(() => !warned(agent, "bonusFeatTrees"), { message: "the warning gone" });
		expect(agent.system.featChecks[gear.id].bonus).toBe("Hacker");
	}, SLOW);

	it("Glib Explanation's Advanced Skill Mastery is for Hustler, which covers Intimidate (p68)", async () => {
		const agent = await classAgent("Cleaner", 1);
		await waitFor(() => agent.system.allowances?.feats?.options?.length, { message: "the named option" });
		const [hustler, mastery] = await giveItems(agent, "feats", ["Hustler", "Advanced Skill Mastery"]);
		expect(mastery.system.choice).toBe("hustler");
		expect(mastery.system.waived).toBe(true);
		const topic = (ref) => agent.system.rules.find((rule) => rule.ref === ref)?.when?.topic ?? [];
		await waitFor(() => topic(`feat:${mastery.id}/hustlerKnowledge`).includes("intimidate"), { message: "the mastery's Intimidate" });
		expect(topic(`feat:${hustler.id}/knowledge`)).toContain("intimidate");
		expect(agent.system.featChecks[mastery.id].lapsed).toBe(false);
	}, SLOW);

	it("Grand Skill Mastery needs Advanced Skill Mastery chosen for the same feat (p202)", async () => {
		const agent = await classAgent("Hacker", 1);
		const [, , grand] = await giveItems(agent, "feats", ["Hustler", "Advanced Skill Mastery", "Grand Skill Mastery"]);
		const [advanced] = agent.items.filter((item) => item.name === "Advanced Skill Mastery");
		await advanced.update({ "system.choice": "hustler" });
		await grand.update({ "system.choice": "hustler" });
		const status = () => agent.system.featChecks[grand.id]?.terms.find((term) => term.text === "Advanced Skill Mastery (same)")?.status;
		await waitFor(() => status() === "met", { message: "met for Hustler" });
		await grand.update({ "system.choice": "diplomat" });
		await waitFor(() => status() === "unmet", { message: "unmet for Diplomat" });
		// Advanced Skill Mastery itself asks for the Basic Skill feat it chose.
		const own = () => agent.system.featChecks[advanced.id]?.terms.find((term) => term.text === "the chosen Basic Skill feat")?.status;
		expect(own()).toBe("met");
		await advanced.update({ "system.choice": "techie" });
		await waitFor(() => own() === "unmet", { message: "unmet for Techie" });
	}, SLOW);
});
