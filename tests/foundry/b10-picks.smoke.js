/**
 * B10 of the live test's fixes: attributes, skills and picks on an agent (docs/plans/live-test-findings.md). Each test
 * names the finding it would have caught.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { rollKnowledgeCheck, rollSkillCheck } from "../../module/actions/check.js";
import { cardState } from "../../module/chat/check-card.js";
import { windowId } from "../../module/apps/AgentBuilder.js";
import { FeatTreeApp } from "../../module/apps/FeatTreeApp.js";
import { TAKEN_AT_FLAG } from "../../module/rules/partners.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { abilityKey } from "../../module/rules/classes.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import {
	BUILDING, boughtAttributes, builderWindow, change, click, everyDie, fill, fillNext, flagOf, giveFeats, newMessage, redraw, SLOW, tokenOf, tokensDrawn,
	viewScene, warningKeys, withDice
} from "./helpers.js";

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

/** The feat tree window's node for a feat, by name, in the tree shown. */
const treeNode = (app, name) => app.element.querySelector(`.spycraft-feat-tree [data-feat-node][data-name="${CSS.escape(name)}"]:not(.spycraft-feat-tree__node--stub)`);

/** The feat tree window on an agent, at a tree. */
async function treeOn(actor, tree) {
	const app = await FeatTreeApp.open({ actor, tree });
	await waitFor(() => app.rendered && app.element.querySelector(".spycraft-feat-tree"), { message: "the feat tree window" });
	return app;
}

/** A new agent's builder, opened from its sheet and shown at the Origin step. */
async function originStep(actor) {
	const sheet = await renderSheet(actor);
	await click(sheet, "[data-action=openBuilder]");
	const builder = await builderWindow(windowId(actor));
	await redraw(builder, () => click(builder, "[data-action=goStep][data-step=origin]"));
	return builder;
}

/** Take a Talent or Specialty from the Origin step's rows. */
async function chooseOrigin(builder, type, name) {
	const button = builder.element.querySelector(`[data-name="${name}"] [data-action=chooseOrigin][data-type=${type}]`);
	expect(button, `the ${name} row`).toBeTruthy();
	await redraw(builder, () => button.click());
}

/** The chosen origin card's grant rows. */
const grantRows = (builder, name) => [...builder.element.querySelectorAll(`[data-name="${name}"] .spycraft-builder__grants > li`)];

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

	it("F-128: a feat needing sneak attack dice is unmet for an agent with none, met with a Scout's (p195–198)", async () => {
		const soldier = await agentWith();
		const [bludgeon] = await giveItems(soldier, "feats", "Bludgeon");
		await waitFor(() => soldier.system.featChecks?.[bludgeon.id], { message: "the feat checked" });
		expect(soldier.system.featChecks[bludgeon.id].unmet).toContain("Sneak Attack 1");
		const app = await treeOn(soldier, "covert");
		try {
			expect(treeNode(app, "Crippling Strike")?.dataset.state).toBe("locked");
		} finally {
			await app.close({ animate: false });
		}
		const scout = await agentWith({ name: "Scout", levels: 5 });
		const [own] = await giveItems(scout, "feats", "Bludgeon");
		await waitFor(() => scout.system.featChecks?.[own.id], { message: "the Scout's feat checked" });
		expect(scout.system.featChecks[own.id].met, "the Scout's own dice meet it").toBe(true);
	}, SLOW);

	it("F-134: Career Level 1 only is unmet for a feat added above Level 1, and the tree locks it (p192, p210)", async () => {
		const agent = await agentWith({ levels: 3 });
		const app = await treeOn(agent, "tradecraft");
		try {
			expect(treeNode(app, "Candidate")?.dataset.state).toBe("locked");
		} finally {
			await app.close({ animate: false });
		}
		const [candidate] = await giveItems(agent, "feats", "Candidate");
		expect(agent.items.get(candidate.id).getFlag(SYSTEM_ID, TAKEN_AT_FLAG), "stamped with the level it came at").toBe(3);
		await waitFor(() => agent.system.featChecks?.[candidate.id]?.unmet?.length, { message: "the feat unmet" });
		expect(agent.system.featChecks[candidate.id].unmet).toContain("Career Level 1 only");
		// One kept from before the level was recorded may have been taken at Level 1.
		await agent.items.get(candidate.id).unsetFlag(SYSTEM_ID, TAKEN_AT_FLAG);
		await waitFor(() => !agent.system.featChecks[candidate.id].unmet.length, { message: "unknown, not unmet" });
	}, SLOW);

	it("F-204: the Feat Tree reads an open Intense Study pick's trees 2 career levels higher (p44)", async () => {
		const agent = await agentWith({ name: "Scientist", levels: 4, attributes: { int: 14 } });
		// The Basic Skill feat Advanced Skill Mastery builds on, which fills one of the two picks.
		await giveFeats(agent, ["Scholar"]);
		await waitFor(() => agent.system.allowances.feats.bonus?.some((slot) => slot.careerLevel === 2 && slot.taken < slot.count), { message: "an open pick" });
		const app = await treeOn(agent, "advancedSkill");
		try {
			// Advanced Skill Mastery asks for Career Level 6.
			const node = treeNode(app, "Advanced Skill Mastery");
			expect(node?.dataset.state, "not locked for its career level").not.toBe("locked");
		} finally {
			await app.close({ animate: false });
		}
	}, SLOW);

	it("F-171: a tree's tab counts the feats taken of the tree's feats", async () => {
		const agent = await agentWith();
		const app = await treeOn(agent, "basicSkill");
		try {
			const count = () => app.element.querySelector("[data-action=pickFeatTree][data-tree=basicSkill] .spycraft-catalog__source-count")?.textContent.trim();
			const [, total] = count().split("/");
			expect(count()).toBe(`0/${total}`);
			await redraw(app, () => giveItems(agent, "feats", "Actor"));
			expect(count(), "the total stays as feats are taken").toBe(`1/${total}`);
		} finally {
			await app.close({ animate: false });
		}
	}, SLOW);

	it("F-196: Talented taken at Level 3 pairs only the ranks bought from then (p203)", async () => {
		const agent = await agentWith({ levels: 3, attributes: { int: 14 } });
		await agent.update({ "system.skills.computers.bought": [2, 2, 0] });
		const [talented] = await giveItems(agent, "feats", "Talented");
		await agent.items.get(talented.id).update({ "system.choice": "techie", "system.waived": true });
		await waitFor(() => agent.items.get(talented.id).getFlag(SYSTEM_ID, TAKEN_AT_FLAG) === 3, { message: "taken at Level 3" });
		expect(agent.system.skills.electronics.ranks, "no ranks for those bought before").toBe(0);
		await agent.update({ "system.skills.computers.bought": [2, 2, 1] });
		await waitFor(() => agent.system.skills.electronics.ranks === 1, { message: "a rank for the one bought now" });
	}, SLOW);

	it("F-301: the Origin step offers only the attributes tied for Reliable's lowest and highest (p22)", async () => {
		const actor = await makeActor("agent", { system: { attributes: boughtAttributes({ str: 13, dex: 14, con: 12, int: 12, wis: 12, cha: 12 }) } });
		const builder = await originStep(actor);
		try {
			await chooseOrigin(builder, "talent", "Reliable");
			const grants = builder.draft.items.find((item) => item.type === "talent").system.grants;
			const lowest = grants.findIndex((grant) => grant.key === "lowest");
			const highest = grants.findIndex((grant) => grant.key === "highest");
			const select = builder.element.querySelector(`select[name$='.grants.${lowest}.choice']`);
			expect([...select.options].map((option) => option.value).filter(Boolean)).toEqual(["con", "int", "wis", "cha"]);
			expect(builder.element.querySelector(`select[name$='.grants.${highest}.choice']`), "Dex alone is highest").toBe(null);
			expect(warningKeys(builder.preview), "the tie is the player's to settle").toContain("spycraft.warnings.grantsUnchosen");
		} finally {
			await builder.close();
		}
	}, BUILDING);

	it("F-302, F-303: Gifted asks its one skill once; Disciplined's focus asks nothing (p21, p22)", async () => {
		const actor = await makeActor("agent");
		const builder = await originStep(actor);
		try {
			await chooseOrigin(builder, "talent", "Gifted");
			const grants = builder.draft.items.find((item) => item.type === "talent").system.grants;
			const classSkill = grants.findIndex((grant) => grant.type === "classSkill");
			const cap = grants.findIndex((grant) => grant.type === "resultCap");
			expect(builder.element.querySelector(`select[name$='.grants.${cap}.choice']`), "the cap asks nothing of its own").toBe(null);
			await redraw(builder, () => change(builder.element.querySelector(`select[name$='.grants.${classSkill}.choice']`), "computers"));
			const talent = builder.preview.items.find((item) => item.type === "talent");
			expect(talent.system.grants[cap].choice, "the cap takes the class skill's choice").toBe("computers");

			await chooseOrigin(builder, "talent", "Disciplined");
			const focus = builder.draft.items.find((item) => item.type === "talent").system.grants.findIndex((grant) => grant.type === "focus");
			expect(builder.element.querySelector(`select[name$='.grants.${focus}.choice']`), "a pool asks nothing").toBe(null);
		} finally {
			await builder.close();
		}
	}, BUILDING);

	it("F-328: a Specialty's named focus goes when another Specialty is chosen, or none (p25)", async () => {
		const actor = await makeActor("agent");
		const builder = await originStep(actor);
		try {
			await chooseOrigin(builder, "specialty", "Financier");
			expect(builder.draft.system.skills.science.focuses).toContain("Economy");
			await chooseOrigin(builder, "specialty", "Tradesman");
			expect(builder.draft.system.skills.science.focuses).toEqual(["Fabrication"]);
			// Pressed again, the chosen Specialty goes, its focus with it.
			await chooseOrigin(builder, "specialty", "Tradesman");
			expect(builder.draft.system.skills.science.focuses).toEqual([]);
		} finally {
			await builder.close();
		}
	}, BUILDING);

	it("F-333: Clergyman asks for the religion, flagged until it's named (p23)", async () => {
		const actor = await makeActor("agent");
		const builder = await originStep(actor);
		try {
			await chooseOrigin(builder, "specialty", "Clergyman");
			const input = builder.element.querySelector("[data-name=Clergyman] .spycraft-builder__grants input[type=text]");
			expect(input, "a field for the religion").toBeTruthy();
			expect(warningKeys(builder.preview)).toContain("spycraft.warnings.grantsUnchosen");
			await redraw(builder, () => change(input, "Jainism"));
			expect(warningKeys(builder.preview)).not.toContain("spycraft.warnings.grantsUnchosen");
			expect(grantRows(builder, "Clergyman")[0].textContent).toContain("Jainism");
		} finally {
			await builder.close();
		}
	}, BUILDING);

	it("F-331: the Specialty's forte goes in the focus it gives (p26)", async () => {
		const agent = await agentWith();
		await giveItems(agent, "specialties", "Pilot");
		await agent.update({ "system.skills.drive": { focuses: ["Personal Aircraft", "Standard Ground Vehicles"], fortes: [{ focus: "Standard Ground Vehicles", detail: "" }] } });
		await waitFor(() => warningKeys(agent).includes("spycraft.warnings.originForteLimit"), { message: "the forte misplaced" });
		await agent.update({ "system.skills.drive.fortes": [{ focus: "Personal Aircraft", detail: "" }] });
		await waitFor(() => !warningKeys(agent).includes("spycraft.warnings.originForteLimit"), { message: "the forte in place" });
	}, SLOW);

	it("F-330: Contract Professional's later skill can't be the first again (p24)", async () => {
		const agent = await agentWith({ levels: 4 });
		const [specialty] = await giveItems(agent, "specialties", "Contract Professional");
		const grants = specialty.system.toObject().grants;
		const ranks = grants.flatMap((grant, index) => (grant.type === "maxRank" ? [index] : []));
		await specialty.update({ "system.grants": grants.map((grant, index) => (ranks.slice(0, 2).includes(index) ? { ...grant, choice: "notice" } : grant)) });
		await waitFor(() => warningKeys(agent).includes("spycraft.warnings.grantsUnchosen"), { message: "the repeat flagged" });
		const sheet = await renderSheet(agent.items.get(specialty.id));
		try {
			const select = sheet.element.querySelector(`select[name='system.grants.${ranks[1]}.choice']`);
			expect([...select.options].map((option) => option.value), "the first skill not offered again").not.toContain("notice");
		} finally {
			await sheet.close();
		}
	}, SLOW);

	it("F-195: the level window shows Training's points left, and asks about them (p203)", async () => {
		const { AgentBuilder } = await import("../../module/apps/AgentBuilder.js");
		const agent = await agentWith();
		await giveFeats(agent, ["Training"]);
		await agent.update({ "system.xp": 5000 });
		AgentBuilder.open(agent, { mode: "level" });
		const level = await builderWindow(windowId(agent, "level"));
		try {
			await redraw(level, () => click(level, "[data-action=goStep][data-step=skills]"));
			const line = game.i18n.format("spycraft.builder.bonusPointsLine", { left: 5, total: 5 });
			expect(level.element.textContent).toContain(line);
			const issues = Object.values(level.levelStatus().steps).flatMap((step) => step.issues).map((issue) => issue.key);
			expect(issues).toContain("spycraft.builder.issues.bonusSkillPointsUnspent");
		} finally {
			await level.close();
		}
	}, BUILDING);

	it("F-188: the ranks warning names the skill and its own maximum (p203)", async () => {
		const agent = await agentWith();
		await agent.update({ "system.skills.computers.bought": [8] });
		const found = await waitFor(() => agent.system.warnings.find((entry) => entry.key === "spycraft.warnings.ranksOverMax"), { message: "the warning" });
		expect(found.data.skills).toBe("Computers (4)");
	}, SLOW);

	it("F-189: Depth of Study's free fortes are shown, and cover a skill's extra fortes (p202)", async () => {
		const agent = await agentWith({ attributes: { int: 14 } });
		const [depth] = await giveFeats(agent, ["Depth of Study"]);
		await depth.update({ "system.choice": "fortes" });
		await waitFor(() => agent.system.fortePool?.total === 2, { message: "the free fortes" });
		await agent.update({ "system.skills.cultures": { bought: [4], focuses: ["Western Europe", "Eastern Asia"], fortes: [{ focus: "Western Europe", detail: "France" }, { focus: "Eastern Asia", detail: "Japan" }] } });
		await waitFor(() => agent.system.fortePool.remaining === 0, { message: "the fortes taken" });
		expect(agent.system.skills.cultures.focusesUsed, "the count leaves out the free fortes").toBe(2);
		expect(warningKeys(agent)).not.toContain("spycraft.warnings.focusesOver");
	}, SLOW);

	it("F-192: Talented raises a result cap past 60 (p203)", async () => {
		const agent = await agentWith({ levels: 20 });
		await agent.update({ "system.skills.bluff.bought": [4, ...Array(19).fill(1)] });
		await waitFor(() => agent.system.skills.bluff.resultCap === 60, { message: "the cap at 60" });
		await giveFeats(agent, ["Talented"]);
		const talented = agent.items.find((item) => item.name === "Talented");
		await talented.update({ "system.choice": "actor" });
		await waitFor(() => agent.system.skills.bluff.resultCap === 65, { message: "the cap at 65" });
	}, SLOW);

	it("F-205, F-249: Ph.D. offers only the class's skills, Versatility only cross-class ones (p44, p87)", async () => {
		const agent = await agentWith({ name: "Virtuoso", levels: 6 });
		const cls = agent.items.find((item) => item.type === "class");
		const sheet = await renderSheet(cls);
		try {
			const offered = (name) => {
				const index = cls.system.abilities.findIndex((ability) => ability.name === name);
				const select = sheet.element.querySelector(`select[name^='abilityPicks.${index}.']`);
				expect(select, `${name}'s choice`).toBeTruthy();
				return [...select.options].map((option) => option.value).filter(Boolean);
			};
			const own = new Set(cls.system.classSkills);
			expect(offered("Ph.D.").every((key) => own.has(key)), "Ph.D.: class skills only").toBe(true);
			expect(offered("Versatility").some((key) => own.has(key)), "Versatility: no class skill").toBe(false);
		} finally {
			await sheet.close();
		}
	}, SLOW);

	it("F-249: Versatility leaves out a skill the origin made a class skill, which isn't cross-class (p21, p30, p87)", async () => {
		const agent = await agentWith({ name: "Virtuoso", levels: 6 });
		await giveItems(agent, "talents", "Fit");
		await waitFor(() => agent.system.skills.athletics.classSkill, { message: "Fit's Athletics a class skill" });
		const cls = agent.items.find((item) => item.type === "class");
		const sheet = await renderSheet(cls);
		try {
			const index = cls.system.abilities.findIndex((ability) => ability.name === "Versatility");
			const select = sheet.element.querySelector(`select[name^='abilityPicks.${index}.']`);
			expect(select, "Versatility's choice").toBeTruthy();
			const offered = [...select.options].map((option) => option.value).filter(Boolean);
			expect(offered, "no Athletics").not.toContain("athletics");
			expect(offered, "Acrobatics still").toContain("acrobatics");
		} finally {
			await sheet.close();
		}
	}, SLOW);

	it("F-290: a drain takes the drained levels' class ability choices (p342)", async () => {
		const agent = await agentWith({ levels: 6, picks: [["Fight On", "feat"], ["Fight On", "feat"], ["Fight On", "feat"]] });
		await waitFor(() => agent.system.allowances.feats.classes === 3, { message: "Fight On's 3 feats" });
		await agent.update({ "system.drained": 2 });
		await waitFor(() => agent.system.careerLevel === 4, { message: "drained to Level 4" });
		expect(agent.system.allowances.feats.classes, "Level 4's 2 Fight On choices").toBe(2);
		// The record keeps the third for the recovery.
		expect(agent.items.find((item) => item.type === "class").system.picks.length).toBe(3);
	}, SLOW);

	it("F-180: Master's Art takes the attribute chosen for Martial Arts (p189)", async () => {
		const agent = await agentWith({ levels: 15, attributes: { dex: 16 } });
		const [martial] = await giveFeats(agent, ["Martial Arts"]);
		await martial.update({ "system.choice": "dex" });
		const [masters] = await giveFeats(agent, ["Master's Art"]);
		expect(agent.items.get(masters.id).system.choice, "the option taken on adding it").toBe("dex");
		await agent.items.get(masters.id).update({ "system.choice": "" });
		await waitFor(() => !agent.system.warnings.some((entry) => entry.key === "spycraft.warnings.featChoice"), { message: "no choice asked" });
		// Its other prerequisite, 2 Unarmed Combat feats, isn't held: the (same) term is the one read here.
		const same = agent.system.featChecks[masters.id].terms.find((term) => term.text === "Martial Arts (same)");
		expect(same?.status, "Martial Arts (same) met").toBe("met");
	}, SLOW);

	it("F-304: a Notice, Search or Tactics check may be made to decide surprise, and takes the surprise bonus (p20, p170)", async () => {
		const agent = await agentWith();
		await giveItems(agent, "talents", ["Vigilant"]);
		await waitFor(() => agent.system.surprise > 0, { message: "the surprise bonus" });
		for (const [skill, check] of [["notice", "awareness"], ["search", "perception"], ["tactics", "ambush"]]) {
			fillNext({ surprise: true });
			const card = await withDice(everyDie(10), () => rollSkillCheck(agent, skill, { check }));
			expect(cardState(card).modifiers.find((entry) => entry.label === "surprise")?.value, `${skill}: the surprise bonus`).toBe(agent.system.surprise);
		}
	}, SLOW);

	it("F-329: Seductive's +4 is for checks made to shift disposition, Slander's too, not Persuasion (p452)", async () => {
		const agent = await agentWith({ attributes: { cha: 14 } });
		const [specialty] = await giveItems(agent, "specialties", "Test Subject");
		await specialty.update({ "system.picks": [{ option: "seductive", pick: "" }, { option: "fleet", pick: "" }] });
		const bonus = async (skill, check) => {
			fillNext({});
			return cardState(await withDice(everyDie(10), () => rollSkillCheck(agent, skill, { check }))).bonus;
		};
		const influence = await bonus("impress", "influence");
		const persuasion = await bonus("impress", "persuasion");
		expect(influence - persuasion, "+4 on Influence alone").toBe(4);
		const slander = await bonus("manipulate", "slander");
		const harassment = await bonus("manipulate", "harassment");
		expect(slander - harassment, "+4 on Slander").toBe(4);
	}, SLOW);

	it("F-305: Caustic frees only a Cheap Shot at Charisma (p20)", async () => {
		const agent = await agentWith();
		await giveItems(agent, "talents", "Caustic");
		const npc = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: npc, x: 6, y: 5 }]);
		await tokensDrawn(agent, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const cheapShot = async (weakness) => {
			const count = game.messages.size;
			answerDialog((_dialog, element) => {
				fill(element, { trick: "cheapShot", weakness });
				const box = [...element.querySelectorAll("input[type=checkbox][name^='featRules']")].find((input) => input.closest("label")?.textContent.includes("Caustic"));
				if (box) box.checked = true;
			});
			await withDice(everyDie(20), () => rollAttack(agent));
			return cardState(await newMessage(count, (message) => cardState(message)?.attack?.trick === "cheapShot", "the Cheap Shot card"));
		};
		const strength = await cheapShot("str");
		const charisma = await cheapShot("cha");
		expect(strength.error - charisma.error, "the wider error range at Strength alone").toBe(1);
		expect(charisma.bonus - strength.bonus, "the −4 at Strength alone").toBe(4);
	}, SLOW);

	it("F-332: Student raises his own synergy in a cooperative check, within +5 (p27, p98)", async () => {
		const agent = await agentWith({ levels: 20 });
		await giveItems(agent, "specialties", "Student");
		await agent.update({ "system.skills.falsify.bought": [4, 1, ...Array(18).fill(0)], "system.skills.analysis.bought": [4] });
		await waitFor(() => agent.system.featEffects?.synergyBoost === 4, { message: "Student's +4" });
		const synergy = async (group) => {
			fillNext({ synergy: "falsify" });
			const card = await withDice(everyDie(10), () => rollSkillCheck(agent, "analysis", { check: "authenticate", ...(group ? { group } : {}) }));
			return cardState(card).modifiers.find((entry) => entry.label === "synergy")?.value ?? 0;
		};
		expect(await synergy(null), "alone, Falsify's own +1").toBe(1);
		expect(await synergy({ message: "", role: "helper" }), "helping, 4 more").toBe(5);
	}, SLOW);

	it("F-126: Polearm Basics' +1 Defense is a gear bonus (p181)", async () => {
		const agent = await agentWith();
		await giveFeats(agent, ["Polearm Basics"]);
		const rule = agent.system.rules.find((entry) => entry.ref.endsWith("/defense") && entry.name === "Polearm Basics");
		expect(rule?.type).toBe("gear");
	}, SLOW);
});

