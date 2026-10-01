/**
 * The agent sheet (milestones M1 and M3): classes and Career Levels from the compendiums, derived
 * statistics, origin grants, feats and expert classes with their prerequisites, skills, point buy,
 * Wealth, Faction or Freelance, and Initiative from the sheet. Most changes go through the sheet's
 * own controls, as a player would make them.
 */
import { weaponsOf } from "../../module/actions/attack.js";
import { IMPORT_MACRO_IMG } from "../../module/importer/macro.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, lastCard, makeActor, renderSheet, sceneWithTokens, stage, waitFor } from "./harness.js";
import { change, click, fillNext, find, flagOf, newMessage, openTab, openWindow, redraw, setSetting, warningKeys } from "./helpers.js";
import { checkSheet, expectClean } from "./sheet-checks.js";

/** Bought scores that cost 34 of the 36 points (Table 1.1). */
const BUY = { str: 14, dex: 14, con: 14, int: 12, wis: 12, cha: 10 };

/** @param {Record<string, number>} scores @returns {object} The attributes' source data. */
const attributes = (scores) => Object.fromEntries(Object.entries(scores).map(([key, base]) => [key, { base, bonus: 0 }]));

/** A new agent with bought scores. */
function agent(scores = BUY, system = {}) {
	return makeActor("agent", { system: { attributes: attributes(scores), ...system } });
}

/** The agent's owned item of a type and name. */
const owned = (actor, type, name) => actor.items.find((item) => item.type === type && (!name || item.name === name));

/**
 * Record Career Levels directly: `plan` is [className, count] pairs, in order. Levels after the
 * first get a vitality roll of 6.
 */
async function setLevels(actor, plan, increases = {}) {
	const advancement = [];
	for (const [name, count] of plan) {
		const cls = owned(actor, "class", name);
		expect(cls, `${name} on the agent`).toBeTruthy();
		for (let index = 0; index < count; index++) {
			advancement.push({ class: cls.id, vitality: advancement.length ? 6 : 0, attribute: increases[advancement.length + 1] ?? "" });
		}
	}
	await actor.update({ "system.advancement": advancement });
}

/** An agent with classes from the pack and levels in them. */
async function leveledAgent(plan, scores = BUY) {
	const actor = await agent(scores);
	await giveItems(actor, "classes", [...new Set(plan.map(([name]) => name))]);
	await setLevels(actor, plan);
	return actor;
}

/** The header's warning lines. */
const warnings = (sheet) => [...sheet.element.querySelectorAll(".spycraft-warnings li")].map((li) => li.innerText.trim());

describe("agent", () => {
	it("derives finite statistics at Career Level 0", async () => {
		const actor = await agent();
		const system = actor.system;
		expect(system.careerLevel).toBe(0);
		expect(system.vitality.max, "level 0 vitality").toBe(6);
		expect(system.wounds.max, "wounds = Con").toBe(14);
		for (const [label, value] of Object.entries({
			bab: system.bab, defense: system.defense.total, initiative: system.initiative.total, fortitude: system.saves.fortitude.total,
			reflex: system.saves.reflex.total, will: system.saves.will.total, wealth: system.wealth.total, knowledge: system.knowledge,
			request: system.request, gearCheck: system.gearCheck, actionDice: system.actionDice.count, speed: system.speed
		})) expect(value, label).toBeFinite();
		expect(system.defense.total, "Defense 10 + Dex").toBe(12);
		expect(system.speed).toBe(30);
		const sheet = await checkSheet(actor);
		expect(find(sheet, ".spycraft-header").innerText).toContain("0");
	});

	it("takes a first Career Level from the Career tab", async () => {
		const actor = await agent();
		const [soldier] = await giveItems(actor, "classes", "Soldier");
		const sheet = await renderSheet(actor);
		await openTab(sheet, "career");
		await redraw(sheet, () => find(sheet, `[data-item-id="${soldier.id}"] [data-action=gainLevel]`).click());
		const system = actor.system;
		expect(system.careerLevel).toBe(1);
		// Soldier 1 (p51): BAB +1, Fort +1, Ref +0, Will +2, Init +2; maximum vitality d12 + Con.
		expect(system.bab).toBe(1);
		expect(system.saves.fortitude.base).toBe(1);
		expect(system.saves.reflex.base).toBe(0);
		expect(system.saves.will.base).toBe(2);
		expect(system.saves.will.total, "Will = 2 + Wis +1").toBe(3);
		expect(system.initiative.total, "Init = 2 + Dex +2").toBe(4);
		expect(system.vitality.max, "12 + Con +2").toBe(14);
		expect(system.vitality.value).toBe(14);
		expect(system.knowledge, "Knowledge = level + Int").toBe(2);
		expect(system.actionDice.count).toBe(3);
		expect(system.maxRanks).toBe(4);
		expect(find(sheet, ".spycraft-agent-top").innerText).toContain("Soldier 1");
		expect(sheet.element.querySelectorAll(".spycraft-levels tbody tr")).toHaveLength(1);
		await checkSheet(actor);
	});

	it("gains, rolls and loses levels, and the numbers follow", async () => {
		const actor = await agent();
		const [soldier] = await giveItems(actor, "classes", "Soldier");
		const sheet = await renderSheet(actor);
		await openTab(sheet, "career");
		const seen = [];
		for (let level = 1; level <= 4; level++) {
			await redraw(sheet, () => find(sheet, `[data-item-id="${soldier.id}"] [data-action=gainLevel]`).click());
			const system = actor.system;
			expect(system.careerLevel).toBe(level);
			seen.push({ bab: system.bab, vitality: system.vitality.max, fort: system.saves.fortitude.total, wealth: system.wealth.total, init: system.initiative.total });
		}
		expect(seen.map((row) => row.bab)).toEqual([1, 2, 3, 4]);
		for (let index = 1; index < seen.length; index++) {
			expect(seen[index].vitality, `vitality at level ${index + 1}`).toBeGreaterThan(seen[index - 1].vitality);
			expect(seen[index].init, `Initiative at level ${index + 1}`).toBeGreaterThan(seen[index - 1].init);
			expect(seen[index].wealth, `Wealth at level ${index + 1}`).not.toBeLessThan(seen[index - 1].wealth);
		}
		// Each level after the first rolled its vitality die into the chat log.
		for (const entry of actor.system._source.advancement.slice(1)) {
			expect(entry.vitality, "rolled vitality").toBeGreaterThan(0);
			expect(entry.vitality, "rolled vitality").toBeLessThan(13);
		}

		// Level 4 raises an attribute (Table 1.3); until one is chosen the header says so.
		expect(warnings(sheet).length, "an increase to choose").toBeGreaterThan(0);
		const dex = actor.system.attributes.dex.value;
		await redraw(sheet, () => change(find(sheet, "select[name='system.advancement.3.attribute']"), "dex"));
		expect(actor.system._source.advancement).toHaveLength(4);
		expect(actor.system._source.advancement[3].attribute).toBe("dex");
		expect(actor.system.attributes.dex.value).toBe(dex + 1);

		// Re-roll level 2's die.
		const messages = game.messages.size;
		await redraw(sheet, () => find(sheet, "[data-action=rollVitality][data-index='1']").click());
		expect(game.messages.size).toBe(messages + 1);

		// Ranks bought at level 4 go with it.
		await actor.update({ "system.skills.athletics.bought": [4, 1, 0, 1] });
		await redraw(sheet, () => find(sheet, "[data-action=loseLevel]").click());
		expect(actor.system.careerLevel).toBe(3);
		expect(actor.system._source.skills.athletics.bought).toEqual([4, 1, 0]);
		expect(actor.system.bab).toBe(3);
	});

	it("takes a class's Career Levels away with it", async () => {
		const actor = await leveledAgent([["Soldier", 2]]);
		const sheet = await renderSheet(actor);
		await openTab(sheet, "career");
		const soldier = owned(actor, "class", "Soldier");
		// Foundry's delete dialog defaults to No.
		answerDialog(() => "yes");
		find(sheet, `[data-item-id="${soldier.id}"] [data-action=deleteItem]`).click();
		await waitFor(() => !actor.items.has(soldier.id) && actor.system.careerLevel === 0, { message: "the class and its levels to go" });
		expect(actor.system._source.advancement).toHaveLength(0);
	});

	it("applies a Talent's grants, and a new Talent replaces the old", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const before = { dex: actor.system.attributes.dex.value, str: actor.system.attributes.str.value };
		await giveItems(actor, "talents", "Agile");
		// Agile (p22): Dex +2, Str âˆ’2, +5 ft. Speed, Acrobatics a class skill with a higher result cap.
		let system = actor.system;
		expect(system.attributes.dex.talent).toBe(2);
		expect(system.attributes.dex.value).toBe(before.dex + 2);
		expect(system.attributes.str.value).toBe(before.str - 2);
		expect(system.speed).toBe(35);
		expect(system.skills.acrobatics.classSkill).toBe(true);
		expect(system.skills.acrobatics.resultCap, "untrained cap 15 + 5").toBe(20);
		const sheet = await checkSheet(actor);
		await openTab(sheet, "career");
		const grants = [...sheet.element.querySelectorAll(".spycraft-origin__half")][0];
		expect(grants.innerText).toContain("Agile");
		expect(grants.querySelectorAll(".spycraft-grants li").length, "Agile's grants listed").toBeGreaterThan(3);
		expect(find(sheet, ".spycraft-agent-top").innerText).toContain("Agile");

		await giveItems(actor, "talents", "Brainy");
		await waitFor(() => actor.items.filter((item) => item.type === "talent").length === 1, { message: "the old Talent to go" });
		system = actor.system;
		expect(owned(actor, "talent").name).toBe("Brainy");
		expect(system.attributes.dex.talent).toBe(0);
		expect(system.attributes.int.talent).toBe(2);
		expect(system.speed).toBe(30);
		// Brainy's 4 extra skill points at each level (p22).
		expect(system.levels[0].skillPoints, "(4 + Int +2) Ã— 4 + 4").toBe(28);
		await checkSheet(actor);
	});

	it("applies a Specialty's feat and focus grants", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const earned = actor.system.skills.profession.focusesEarned;
		await giveItems(actor, "specialties", "Authority");
		const system = actor.system;
		expect(system.origin.feats).toContain("Advisor");
		expect(system.skills.profession.focusesEarned, "a Profession focus").toBe(earned + 1);
		expect(system.allowances.feats.allowed, "the origin's feat counts").toBeGreaterThan(1);
		const sheet = await checkSheet(actor);
		await openTab(sheet, "career");
		expect(find(sheet, ".tab[data-tab=career]").innerText).toContain("Advisor");
		expect(find(sheet, ".spycraft-agent-top").innerText).toContain("Authority");

		await giveItems(actor, "specialties", "Celebrity");
		await waitFor(() => actor.items.filter((item) => item.type === "specialty").length === 1, { message: "the old Specialty to go" });
		expect(actor.system.origin.feats).toContain("Actor");
		expect(actor.system.origin.feats).not.toContain("Advisor");
	});

	it("reports a feat's unmet prerequisites on the Career tab", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const [mastery] = await giveItems(actor, "feats", "Marksmanship Mastery");
		const [ironWill] = await giveItems(actor, "feats", "Iron Will");
		let check = actor.system.featChecks[mastery.id];
		expect(check.met).toBe(false);
		expect(check.unmet).toContain("BAB +3");
		expect(check.unmet).toContain("Marksmanship Basics");
		expect(actor.system.featChecks[ironWill.id].met).toBe(true);
		const sheet = await checkSheet(actor);
		await openTab(sheet, "career");
		expect(find(sheet, `li[data-item-id="${mastery.id}"]`).classList.contains("spycraft-item--unmet")).toBe(true);
		expect(find(sheet, `li[data-item-id="${ironWill.id}"]`).classList.contains("spycraft-item--unmet")).toBe(false);
		expect(warnings(sheet).length, "a prerequisite warning").toBeGreaterThan(0);

		// A feat's row folds open onto its description, and stays open through a redraw. Its name shows the feat in
		// chat, or in edit mode opens it, without folding it either way.
		const ironWillRow = () => find(sheet, `li[data-item-id="${ironWill.id}"]`);
		const ironWillFold = () => find(ironWillRow(), "details");
		const ironWillName = () => find(ironWillRow(), ".spycraft-feat__row [data-action=openFeat]");
		expect(ironWillFold().open, "folded at first").toBe(false);
		expect(find(ironWillRow(), ".spycraft-ability__text").textContent.trim(), "Iron Will's description").not.toBe("");
		const count = game.messages.size;
		ironWillName().click();
		const card = await newMessage(count, (message) => message.content.includes("spycraft-item-card"), "Iron Will's card");
		expect(card.content, "the card names the feat").toContain(ironWill.name);
		expect(ironWill.sheet.rendered, "no sheet outside edit mode").toBe(false);
		change(find(sheet, ".window-header .spycraft-edit-toggle input"), true);
		ironWillName().click();
		await waitFor(() => ironWill.sheet.rendered, { message: "Iron Will's sheet" });
		await ironWill.sheet.close();
		change(find(sheet, ".window-header .spycraft-edit-toggle input"), false);
		expect(ironWillFold().open, "the name leaves the fold shut").toBe(false);
		find(ironWillFold(), "summary").click();
		await waitFor(() => ironWillFold().open, { message: "Iron Will unfolded" });

		// Meet them: the feat before it in the chain, and BAB +3 from three Soldier levels.
		await giveItems(actor, "feats", "Marksmanship Basics");
		await redraw(sheet, () => setLevels(actor, [["Soldier", 3]]));
		check = actor.system.featChecks[mastery.id];
		expect(check.met).toBe(true);
		expect(find(sheet, `li[data-item-id="${mastery.id}"]`).classList.contains("spycraft-item--unmet")).toBe(false);
		expect(ironWillFold().open, "still unfolded after a redraw").toBe(true);
		expect(actor.system.allowances.feats.taken).toBe(3);
	});

	it("checks an expert class's requirements before and after entering it", async () => {
		const actor = await leveledAgent([["Soldier", 4]], { ...BUY, str: 12, dex: 13 });
		const [sniper] = await giveItems(actor, "classes", "Sniper");
		const sheet = await renderSheet(actor);
		await openTab(sheet, "career");
		// Sniper (p84): Dex 15, BAB +3, Marksmanship Basics. Soldier 4 gives the BAB.
		let row = find(sheet, `li[data-item-id="${sniper.id}"]`);
		const unmet = row.querySelector(".spycraft-warning-text")?.innerText ?? "";
		expect(unmet).toContain("Dex 15");
		expect(unmet).toContain("Marksmanship Basics");
		expect(unmet).not.toContain("BAB");

		await actor.update({ "system.attributes.dex.base": 15 });
		await redraw(sheet, () => giveItems(actor, "feats", "Marksmanship Basics"));
		row = find(sheet, `li[data-item-id="${sniper.id}"]`);
		expect(row.querySelector(".spycraft-warning-text"), "no unmet requirements").toBe(null);

		await redraw(sheet, () => find(sheet, `[data-item-id="${sniper.id}"] [data-action=gainLevel]`).click());
		const system = actor.system;
		expect(system.careerLevel).toBe(5);
		expect(find(sheet, ".spycraft-agent-top").innerText).toContain("Sniper 1");
		expect(system.classes.find((cls) => cls.id === sniper.id).requirements.met).toBe(true);
		const sniperBab = sniper.system.rows[0].bab;
		expect(system.bab).toBe(4 + sniperBab);
		// Entered at Career Level 5, with its requirements met: nothing to warn about.
		for (const line of warnings(sheet)) expect(line).not.toContain("Sniper");
		await checkSheet(actor);
	});

	it("warns about an expert class taken too early or without its requirements", async () => {
		const actor = await leveledAgent([["Soldier", 1], ["Sniper", 1]]);
		const keys = warningKeys(actor);
		expect(keys).toContain("spycraft.warnings.classTooEarly");
		expect(keys).toContain("spycraft.warnings.classPrerequisites");
		const sheet = await checkSheet(actor);
		expect(warnings(sheet).length).toBeGreaterThan(1);
	});

	it("shows ranks bought at class and cross-class prices on the Agent tab", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const sheet = await renderSheet(actor);
		await openTab(sheet, "main");
		// The sheet shows ranks; the builder buys them, so the table has no column for a level's purchases.
		expect(sheet.element.querySelector("[data-skill-bought]")).toBe(null);
		const row = (key) => find(sheet, `[data-action=rollSkill][data-skill=${key}]`).closest("tr");
		const buy = (key, bought) => redraw(sheet, () => actor.update({ [`system.skills.${key}.bought`]: bought }));
		// Soldier: (4 + Int +1) × 4 = 20 points at Career Level 1 (p30).
		expect(actor.system.levels[0].skillPoints).toBe(20);
		await buy("athletics", [4]);
		expect(actor.system.skills.athletics.ranks).toBe(4);
		expect(actor.system.skills.athletics.classSkill).toBe(true);
		expect(actor.system.skills.athletics.resultCap, "4 ranks cap 30").toBe(30);
		await buy("computers", [2]);
		expect(actor.system.skills.computers.classSkill).toBe(false);
		expect(actor.system.skills.computers.cost).toBe(2);
		expect(actor.system.skillPoints.spent, "4 × 1 + 2 × 2").toBe(8);
		expect(actor.system.levels[0].skillRemaining).toBe(12);
		// The skill points spent, in the Skills banner.
		const summary = find(sheet, ".spycraft-record__skills .spycraft-heading .spycraft-muted").innerText;
		expect(summary).toContain("8");
		expect(summary).toContain("20");
		expect(row("athletics").querySelector(".spycraft-tick--on"), "Athletics ticked as a class skill").toBeTruthy();
		expect(row("computers").querySelector(".spycraft-tick--on")).toBe(null);

		// Past Career Level + 3 ranks (p89).
		await buy("athletics", [5]);
		expect(actor.system.skills.athletics.overMax).toBe(true);
		expect(row("athletics").querySelector(".spycraft-hint--bad"), "the Ranks cell marked").toBeTruthy();
		expect(warningKeys(actor)).toContain("spycraft.warnings.ranksOverMax");
		expect(find(sheet, "[data-action=respreadRanks]")).toBeTruthy();

		// Overspending the level's points.
		await buy("science", [6]);
		expect(actor.system.levels[0].skillRemaining).toBeLessThan(0);
		expect(warningKeys(actor)).toContain("spycraft.warnings.skillPointsOver");
		expectClean(find(sheet, ".spycraft-record__skills"), "the skills");
	});

	it("prices each level's ranks at that level's class, and ticks the chosen level's class skills", async () => {
		const actor = await leveledAgent([["Soldier", 1], ["Hacker", 1]]);
		const sheet = await renderSheet(actor);
		await openTab(sheet, "main");
		const computersTick = () => find(sheet, "[data-action=rollSkill][data-skill=computers]").closest("tr").querySelector(".spycraft-tick--on");
		// Computers is cross-class for the Soldier level and a class skill for the Hacker one.
		await redraw(sheet, () => actor.update({ "system.skills.computers.bought": [1, 2] }));
		expect(actor.system.levels[0].skillSpent, "cross-class price").toBe(2);
		expect(actor.system.levels[1].skillSpent, "class-skill price").toBe(2);
		expect(actor.system.skills.computers.ranks).toBe(3);
		// The latest level is chosen: Hacker's.
		expect(find(sheet, "select[data-skill-level]").value).toBe("1");
		expect(computersTick(), "a Hacker class skill").toBeTruthy();
		await redraw(sheet, () => change(find(sheet, "select[data-skill-level]"), "0"));
		expect(find(sheet, "select[data-skill-level]").value).toBe("0");
		expect(computersTick(), "cross-class for the Soldier").toBe(null);
	});

	it("respecs each level's ranks in a walk through the levels, saving only at the end", async () => {
		const actor = await leveledAgent([["Soldier", 1], ["Hacker", 1]]);
		await actor.update({ "system.skills.computers.bought": [1, 2] });
		const sheet = await renderSheet(actor);
		await openTab(sheet, "main");
		find(sheet, "[data-action=respecRanks]").click();
		const respec = await openWindow(`${SYSTEM_ID}-respec-${actor.uuid.replaceAll(".", "-")}`);
		expectClean(respec.element, "the respec window");
		// It opens at the level the skills are spending: the latest, Hacker's.
		expect(find(respec, ".spycraft-respec__level.is-current").textContent.trim(), "the level shown").toBe("2");
		const ranks = (key) => find(respec, `input[data-ranks="${key}"]`);
		expect(ranks("computers").value, "Computers bought at Level 2").toBe("2");

		stage("change Level 1, then Level 2");
		await click(respec, "[data-action=previousLevel]");
		await waitFor(() => find(respec, ".spycraft-respec__level.is-current").textContent.trim() === "1", { message: "Level 1" });
		change(ranks("computers"), 0);
		await waitFor(() => find(respec, `input[data-ranks="computers"]`).value === "0", { message: "Level 1 redrawn" });
		await click(respec, "[data-action=nextLevel]");
		await waitFor(() => find(respec, ".spycraft-respec__level.is-current").textContent.trim() === "2", { message: "Level 2" });
		change(ranks("computers"), 3);
		await waitFor(() => find(respec, `input[data-ranks="computers"]`).value === "3", { message: "Level 2 redrawn" });
		expect(actor.system._source.skills.computers.bought, "nothing saved yet").toEqual([1, 2]);

		stage("save");
		await click(respec, "[data-action=save]");
		await waitFor(() => !respec.rendered, { message: "the window closed" });
		expect(actor.system._source.skills.computers.bought, "the new ranks").toEqual([0, 3]);
		expect(actor.system.skills.computers.ranks).toBe(3);
	});

	it("liquidates Wealth points for money in the field (p222)", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		await actor.update({ "system.wealth.possessions": 3 });
		const sheet = await renderSheet(actor);
		await openTab(sheet, "wealth");
		const unspent = actor.system.wealth.unspent;
		fillNext({ stat: "possessions", points: 2 });
		await redraw(sheet, async () => {
			find(sheet, ".tab[data-tab=wealth] [data-action=liquidateWealth]").click();
			await waitFor(() => actor.system.wealth.liquidated === 2, { message: "the points liquidated" });
		});
		expect(actor.system.wealth.possessions, "Possessions 3 → 1").toBe(1);
		// The points are gone, not waiting to be spent again.
		expect(actor.system.wealth.unspent, "unspent Wealth").toBe(unspent);
		// $30,000 for the point at 3, then $20,000 at 2.
		const card = await waitFor(() => game.messages.contents.at(-1)?.content.includes((50000).toLocaleString(game.i18n.lang)) && game.messages.contents.at(-1),
			{ message: "the card with the money raised" });
		expect(card.speaker.actor, "said as the agent").toBe(actor.id);
		expect(find(sheet, ".tab[data-tab=wealth] .spycraft-heading").textContent, "the banner").toContain("2");
		expectClean(find(sheet, ".tab[data-tab=wealth]"), "the Wealth tab");
	});

	it("shows the point buy and skill spending only in edit mode", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const sheet = await renderSheet(actor);
		const shown = (selector) => find(sheet, selector).checkVisibility();
		const toggle = find(sheet, ".window-header .spycraft-edit-toggle input");
		// The switch sits left of the title, and the sheet opens with it off.
		expect(toggle.closest("label").nextElementSibling.classList.contains("window-title"), "left of the title").toBe(true);
		expect(toggle.checked, "opens off").toBe(false);
		expect(shown(".spycraft-point-buy"), "point buy hidden").toBe(false);
		change(toggle, true);
		expect(shown(".spycraft-point-buy"), "point buy shown").toBe(true);
		await openTab(sheet, "main");
		expect(shown(".spycraft-skill-spending"), "spending shown").toBe(true);
		// A redraw keeps the mode, and turning it off hides both again.
		await redraw(sheet, () => actor.update({ "system.xp": 1 }));
		expect(find(sheet, ".window-header .spycraft-edit-toggle input").checked, "kept through a redraw").toBe(true);
		change(find(sheet, ".window-header .spycraft-edit-toggle input"), false);
		expect(shown(".spycraft-skill-spending"), "spending hidden").toBe(false);
	});

	it("keeps the point buy on the Agent tab", async () => {
		const actor = await agent();
		const sheet = await renderSheet(actor);
		expect(actor.system.pointBuy.spent).toBe(34);
		expect(actor.system.pointBuy.valid).toBe(true);
		await redraw(sheet, () => change(find(sheet, "input[name='system.attributes.cha.base']"), 12));
		expect(actor.system.pointBuy.spent).toBe(36);
		expect(actor.system.pointBuy.remaining).toBe(0);
		expect(actor.system.warnings).toHaveLength(0);
		await redraw(sheet, () => change(find(sheet, "input[name='system.attributes.str.base']"), 18));
		expect(actor.system.pointBuy.remaining).toBeLessThan(0);
		expect(find(sheet, ".tab[data-tab=main] .spycraft-point-buy summary").classList.contains("spycraft-hint--bad")).toBe(true);
		expect(warningKeys(actor)).toContain("spycraft.warnings.pointBuyOver");
		await redraw(sheet, () => change(find(sheet, "input[name='system.attributes.str.base']"), 20));
		expect(actor.system.pointBuy.invalid).toContain("str");
		expect(warningKeys(actor)).toContain("spycraft.warnings.pointBuyRange");
		// The "other" column changes the score without costing points.
		await redraw(sheet, () => change(find(sheet, "input[name='system.attributes.str.base']"), 14));
		await redraw(sheet, () => change(find(sheet, "input[name='system.attributes.con.bonus']"), 2));
		expect(actor.system.attributes.con.value).toBe(16);
		expect(actor.system.wounds.max).toBe(16);
		expect(actor.system.pointBuy.spent).toBe(36);
		expectClean(find(sheet, ".tab[data-tab=main]"), "the Agent tab");
	});

	it("lays out the statistics as the record sheet does, each row level across its columns", async () => {
		const actor = await agent();
		const sheet = await renderSheet(actor);
		const tab = find(sheet, ".tab[data-tab=main]");
		const area = (name) => find(sheet, `.tab[data-tab=main] .spycraft-record__${name}`);
		const rect = (element) => element.getBoundingClientRect();
		const total = (name) => rect(area(name).querySelector(".spycraft-box"));
		const round = ({ left, right, top, bottom }) => [left, right, top, bottom].map(Math.round);
		const layout = JSON.stringify(Object.fromEntries(["attributes", "health", "defense", "knowledge", "dice"]
			.map((name) => [name, round(rect(area(name)))]).concat([["tab", round(rect(tab))]])));
		expect(area("dice").querySelector("input[name='system.actionDice.value']")).toBeTruthy();
		// The attributes, then health, Defense and Initiative, then the checks and action dice at the right.
		expect(rect(area("health")).left, `beside the attributes ${layout}`).toBeGreaterThan(rect(area("attributes")).right);
		expect(rect(area("knowledge")).left, `beside the middle column ${layout}`).toBeGreaterThan(rect(area("defense")).right);
		expect(rect(area("knowledge")).right, `at the right ${layout}`).toBeGreaterThan(rect(tab).right - 40);
		// Vitality over Wounds and Subdual over Stress, close together, their columns captioned once (p501).
		const current = (track) => rect(area("health").querySelector(`input[name^='system.${track}']`));
		expect(area("health").querySelectorAll(".spycraft-cell__caption").length, "Total, Current, Threshold, Current").toBe(4);
		expect(current("wounds").top - current("vitality").bottom, `Wounds close under Vitality ${layout}`).toBeLessThan(8);
		expect(Math.round(current("stress").top), "Stress level with Wounds").toBe(Math.round(current("wounds").top));
		expect(Math.round(current("subdual").top), "Subdual level with Vitality").toBe(Math.round(current("vitality").top));
		// Vitality level with STR and Initiative with the action dice (p501).
		const str = rect(area("attributes").querySelector("tbody .spycraft-chip"));
		expect(Math.abs(rect(area("health").querySelector(".spycraft-chip")).top - str.top), `Vitality level with STR ${layout}`).toBeLessThan(1);
		expect(Math.abs(total("initiative").bottom - total("dice").bottom), `initiative level with the dice ${layout}`).toBeLessThan(2);
		// Defense and the Gear check level with INT, Initiative and the action dice with CHA.
		const attribute = (index) => rect(area("attributes").querySelectorAll("tbody .spycraft-chip")[index]);
		const [int, cha] = [attribute(3), attribute(5)];
		for (const [name, row, label] of [["defense", int, "INT"], ["gear", int, "INT"], ["initiative", cha, "CHA"], ["dice", cha, "CHA"]]) {
			for (const [part, box] of [["chip", rect(area(name).querySelector(".spycraft-chip"))], ["total", total(name)]]) {
				expect(Math.abs(box.top - row.top), `${name}'s ${part} level with ${label} ${layout}`).toBeLessThan(1);
				expect(Math.abs(box.bottom - row.bottom), `${name}'s ${part} as tall as ${label}'s ${layout}`).toBeLessThan(1);
			}
		}
		// The Knowledge and Request checks clear of each other and of the Gear check's captions.
		expect(rect(area("request")).top, `Request under Knowledge ${layout}`).toBeGreaterThan(rect(area("knowledge")).bottom);
		expect(rect(area("gear")).top, `Gear under Request ${layout}`).toBeGreaterThan(rect(area("request")).bottom);
		// Defense's boxes clear of Initiative's captions, and Wounds of Defense's.
		expect(total("defense").bottom, "Defense clear of Initiative").toBeLessThan(rect(area("initiative").querySelector(".spycraft-cell__caption")).top);
		expect(rect(area("health")).bottom, "Wounds clear of Defense").toBeLessThan(rect(area("defense").querySelector(".spycraft-cell__caption")).top);
		const last = [...tab.querySelectorAll(".spycraft-record__top :is(button, .spycraft-box)")].map((element) => rect(element).right);
		expect(Math.max(...last), `inside the tab ${layout}`).toBeLessThan(rect(tab).right + 1);
		// The three columns stay side by side for as long as they fit.
		const rightmost = () => Math.max(...[...tab.querySelectorAll(".spycraft-record__top :is(button, .spycraft-box)")].map((element) => rect(element).right));
		await sheet.setPosition({ width: 1065 });
		await waitFor(() => rect(area("knowledge")).left > rect(area("defense")).right, { message: "the checks still beside the rest at 1065px" });
		expect(rightmost(), "still inside the tab at 1065px").toBeLessThan(rect(tab).right + 1);
		// And the weapons beside the saves.
		const weaponsBox = () => rect(find(sheet, ".tab[data-tab=main] .spycraft-weapons"));
		expect(area("narrowSide").checkVisibility(), "the copy under the attributes hidden at 1065px").toBe(false);
		expect(weaponsBox().left, "weapons beside the saves at 1065px").toBeGreaterThan(rect(area("side")).right);
		expect(weaponsBox().right, "weapons inside the tab at 1065px").toBeLessThan(rect(tab).right + 1);
		// Too narrow for three columns, the checks go under the rest.
		await sheet.setPosition({ width: 1000 });
		await waitFor(() => rect(area("knowledge")).top > rect(area("initiative")).bottom, { message: "the checks under the rest" });
		expect(Math.max(...[...tab.querySelectorAll(".spycraft-record__top :is(button, .spycraft-box)")].map((element) => rect(element).right)), "still inside the tab")
			.toBeLessThan(rect(tab).right + 1);
		// And the saves over the base attacks go up under the attributes, beside the checks, and the weapons and
		// armor take the whole width under them.
		expect(area("side").checkVisibility(), "the saves and attacks shown once").toBe(false);
		const [saves, attacks] = [...area("narrowSide").querySelectorAll(".spycraft-sums--table")].map(rect);
		expect(Math.round(saves.left), "saves under the attributes").toBe(Math.round(rect(area("attributes")).left));
		expect(saves.top - rect(area("attributes")).bottom, "directly under them").toBeLessThan(20);
		expect(saves.top, "beside the checks").toBeLessThan(rect(area("knowledge")).bottom);
		// The two columns spread across the tab, Defense's row out to its right edge.
		const defenseEnd = rect([...area("defense").querySelectorAll(".spycraft-box")].at(-1)).right;
		expect(defenseEnd, "the right column at the tab's right").toBeGreaterThan(rect(tab).right - 40);
		expect(Math.round(attacks.left), "attacks under the saves").toBe(Math.round(saves.left));
		expect(attacks.top - saves.bottom, "directly under them").toBeLessThan(20);
		expect(attacks.top, "beside the checks").toBeLessThan(rect(area("dice")).bottom);
		expect(rect(find(sheet, ".tab[data-tab=main] .spycraft-weapons")).top, "weapons under them").toBeGreaterThan(attacks.bottom);
		expect(rect(find(sheet, ".tab[data-tab=main] .spycraft-weapons")).left - rect(tab).left, "weapons the whole width").toBeLessThan(20);
		expect(rect(find(sheet, ".tab[data-tab=main] .spycraft-weapons")).right, "weapons inside the tab").toBeLessThan(rect(tab).right + 1);
		expectClean(tab, "the Agent tab");
	});

	it("draws every statistic's box square but the attribute scores, as the record sheet does", async () => {
		const actor = await agent();
		const sheet = await renderSheet(actor);
		const tab = find(sheet, ".tab[data-tab=main]");
		const scores = [...tab.querySelectorAll(".spycraft-box--score")];
		expect(scores.length, "six attribute scores").toBe(6);
		for (const box of scores) expect(box.offsetWidth, "a score wider than tall").toBeGreaterThan(box.offsetHeight + 4);
		// The point buy's inputs aren't on the record sheet, and keep their own size.
		const squares = [...tab.querySelectorAll(".spycraft-record__top .spycraft-box:not(.spycraft-box--score), .spycraft-record__body .spycraft-sums--table .spycraft-box")]
			.filter((box) => !box.closest(".spycraft-point-buy") && box.checkVisibility());
		expect(squares.length, "the modifiers, health, Defense, Initiative, checks, action dice, saves and attacks").toBe(75);
		for (const box of squares) {
			const label = `${box.closest("[class*=spycraft-record__], .spycraft-sums--table")?.className} ${box.outerHTML.slice(0, 60)}`;
			expect(Math.abs(box.offsetWidth - box.offsetHeight), `square: ${label}`).toBeLessThan(1);
		}
		// The widest values an agent reaches still fit.
		for (const box of squares.filter((element) => element.matches("span"))) {
			const before = box.textContent;
			for (const value of ["+23", "−10", "188", "d12"]) {
				box.textContent = value;
				expect(box.scrollWidth, `${value} fits`).toBeLessThan(box.clientWidth + 1);
			}
			box.textContent = before;
		}
		for (const input of squares.filter((element) => element.matches("input"))) {
			input.value = "188";
			expect(input.scrollWidth, `188 fits ${input.name}`).toBeLessThan(input.clientWidth + 1);
		}
		await sheet.render();
		expectClean(find(sheet, ".tab[data-tab=main]"), "the Agent tab");
	});

	it("captions the saves and attacks once, over their columns", async () => {
		const actor = await agent();
		const sheet = await renderSheet(actor);
		// The saves' copy under the attributes is hidden at this width.
		const tables = [...sheet.element.querySelectorAll(".tab[data-tab=main] .spycraft-sums--table")].filter((table) => table.checkVisibility());
		expect(tables.length, "saves and attacks").toBe(2);
		// Saves over base attacks, as narrow as they go, the weapons over the armor beside them (p501).
		const [saves, attacks] = [...tables].map((table) => table.getBoundingClientRect());
		const [weapons, armor] = [".spycraft-weapons", ".spycraft-armor"].map((selector) => find(sheet, `.tab[data-tab=main] ${selector}`).closest(".spycraft-record__box").getBoundingClientRect());
		expect(attacks.top, "attacks under saves").toBeGreaterThan(saves.bottom - 1);
		expect(Math.round(attacks.left)).toBe(Math.round(saves.left));
		expect(weapons.left, "weapons beside the saves").toBeGreaterThan(saves.right);
		expect(Math.round(weapons.top), "level with the saves").toBe(Math.round(saves.top));
		expect(armor.top, "armor under the weapons").toBeGreaterThan(weapons.bottom - 1);
		expect(weapons.width / saves.width, "two thirds beside one").toBeGreaterThan(1.8);
		for (const table of tables) {
			const last = [...table.querySelectorAll(".spycraft-box")].at(-1).getBoundingClientRect();
			expect(last.right, "the rows fit their third of the tab").toBeLessThan(table.getBoundingClientRect().right + 1);
			const rows = table.querySelectorAll(".spycraft-sum:not(.spycraft-sum--head)");
			expect(rows.length, "three saves or attacks").toBe(3);
			expect(table.querySelectorAll(".spycraft-sum:not(.spycraft-sum--head) .spycraft-cell__caption").length, "no captions in the rows").toBe(0);
			// Each caption sits over its column's boxes.
			const captions = [...table.querySelectorAll(".spycraft-sum--head .spycraft-cell__caption")];
			expect(captions.length).toBe(4);
			const centre = (element) => { const box = element.getBoundingClientRect(); return box.left + box.width / 2; };
			for (const row of rows) {
				const boxes = [...row.querySelectorAll(".spycraft-box")];
				boxes.forEach((box, index) => expect(Math.abs(centre(box) - centre(captions[index])), `column ${index}`).toBeLessThan(2));
				// The captions wrap rather than spread the boxes apart.
				boxes.forEach((box, index) => expect(captions[index].getBoundingClientRect().width, `caption ${index} about as wide as its box`).toBeLessThan(box.getBoundingClientRect().width + 6));
			}
		}
		expectClean(find(sheet, ".tab[data-tab=main]"), "the Agent tab");
	});

	it("counts proficiencies, focuses and fortes ticked on the sheet", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const sheet = await renderSheet(actor);
		await openTab(sheet, "career");
		// Soldier's 6 proficiencies as a first class (p51).
		expect(actor.system.allowances.proficiencies.allowed).toBe(6);
		const boxes = [...sheet.element.querySelectorAll("input[data-toggle-set='system.proficiencies']")];
		expect(boxes.length).toBeGreaterThan(6);
		for (let index = 0; index < 7; index++) {
			const value = boxes[index].value;
			await redraw(sheet, () => change(find(sheet, `input[data-toggle-set='system.proficiencies'][value='${value}']`), true));
		}
		expect(actor.system.proficiencies.size).toBe(7);
		expect(warningKeys(actor)).toContain("spycraft.warnings.proficienciesOver");
		const unticked = boxes[0].value;
		await redraw(sheet, () => change(find(sheet, `input[data-toggle-set='system.proficiencies'][value='${unticked}']`), false));
		expect(actor.system.proficiencies.has(unticked)).toBe(false);

		await openTab(sheet, "main");
		const focus = find(sheet, "input[data-toggle-set='system.skills.cultures.focuses']");
		const name = focus.value;
		await redraw(sheet, () => change(focus, true));
		expect(actor.system.skills.cultures.focuses.has(name)).toBe(true);
		const forte = find(sheet, `input[data-forte-toggle=cultures][value="${name}"]`);
		expect(forte.disabled).toBe(false);
		await redraw(sheet, () => change(forte, true));
		expect(actor.system.skills.cultures.fortes).toHaveLength(1);
		expect(actor.system.skills.cultures.focusesUsed).toBe(2);
		await redraw(sheet, () => change(find(sheet, "input[data-forte-detail=cultures]"), "Somewhere"));
		expect(actor.system.skills.cultures.fortes[0]).toEqual({ focus: name, detail: "Somewhere" });
		expectClean(find(sheet, ".spycraft-record__skills"), "the skills");
	}, { timeout: 120_000 });

	it("works out Wealth from the classes and Charisma, and the Wealth tab spends it", async () => {
		const actor = await leveledAgent([["Soldier", 3]], { ...BUY, cha: 14, str: 12, int: 10 });
		const system = actor.system;
		expect(system.wealth.total).toBeFinite();
		expect(system.wealth.total).toBeGreaterThan(0);
		const sheet = await renderSheet(actor);
		const panel = await openTab(sheet, "wealth");
		expect(panel.innerText).toContain(String(system.wealth.total));
		const unspent = system.wealth.unspent;
		await redraw(sheet, () => change(find(sheet, "input[name='system.wealth.lifestyle']"), actor.system.wealth.lifestyle + 1));
		expect(actor.system.wealth.unspent).toBe(unspent - 1);
		await redraw(sheet, () => change(find(sheet, "input[name='system.wealth.possessions']"), 10));
		await redraw(sheet, () => change(find(sheet, "input[name='system.wealth.spendingCash']"), 10));
		expect(actor.system.wealth.unspent).toBeLessThan(0);
		expect(warningKeys(actor)).toContain("spycraft.warnings.wealthOver");
		expect(actor.system.wealth.cash).toBeFinite();
		expectClean(find(sheet, ".tab[data-tab=wealth]"), "the Wealth tab");
	});

	it("switches between Faction and Freelance", async () => {
		const actor = await leveledAgent([["Soldier", 1]], { ...BUY, cha: 14, int: 10, wis: 10 });
		const sheet = await renderSheet(actor);
		await openTab(sheet, "dossier");
		expect(actor.system.allegiance).toBe("faction");
		expect(sheet.element.querySelector("input[name='system.reputation']"), "Reputation for a Faction agent").toBeTruthy();
		expect(sheet.element.querySelector("input[name='system.netWorth']")).toBe(null);
		// Charisma picks come from Gadgets, Tradecraft, Vehicles and Resources for a Faction agent (p221).
		expect(actor.system.loadout.picks.charisma.categories).toEqual(["G", "T", "V", "R"]);
		expect(actor.system.loadout.picks.charisma.bonus).toBe(2);

		await redraw(sheet, () => change(find(sheet, "select[name='system.allegiance']"), "freelance"));
		expect(actor.system.allegiance).toBe("freelance");
		expect(sheet.element.querySelector("input[name='system.netWorth']"), "Net Worth for a Freelancer").toBeTruthy();
		expect(sheet.element.querySelector("input[name='system.reputation']")).toBe(null);
		expect(actor.system.loadout.picks.charisma.categories).toEqual(["E", "S", "V", "W"]);
		await redraw(sheet, () => change(find(sheet, "input[name='system.netWorth']"), 50000));
		expect(actor.system.netWorth).toBe(50000);
		expect(actor.system.standing).toBe("good");
		await redraw(sheet, () => change(find(sheet, "input[name='system.netWorth']"), -5000));
		expect(actor.system.standing).not.toBe("good");
		await checkSheet(actor);
	});

	it("shows the record sheet's logo in the header once the importer has drawn it", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const sheet = await renderSheet(actor);
		expect(sheet.element.querySelector(".spycraft-header__logo"), "no logo before an import").toBeFalsy();
		expect(find(sheet, ".spycraft-lines--record").classList.contains("spycraft-lines--logo")).toBe(false);
		// Any picture stands in for the drawn logo; the open sheet redraws when the setting changes.
		await redraw(sheet, () => setSetting("recordLogo", IMPORT_MACRO_IMG));
		expect(find(sheet, ".spycraft-header__logo").getAttribute("src")).toBe(IMPORT_MACRO_IMG);
		expect(find(sheet, ".spycraft-lines--record").classList.contains("spycraft-lines--logo")).toBe(true);
	});

	it("saves XP and current vitality and wounds typed on the sheet, and applies Size", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const sheet = await renderSheet(actor);
		// The header keeps to the record sheet's name, class and origin lines.
		for (const name of ["system.xp", "system.size"]) expect(sheet.element.querySelector(`.spycraft-header [name='${name}']`), name).toBeFalsy();
		// 3,000 XP, typed on the profile, earns Career Level 2 (Table 1.3), which the profile marks.
		await redraw(sheet, () => change(find(sheet, ".spycraft-lines--profile input[name='system.xp']"), 3000));
		expect(actor.system.xp).toBe(3000);
		expect(actor.system.nextLevel.earned).toBe(true);
		expect(find(sheet, ".spycraft-lines--profile .spycraft-badge")).toBeTruthy();

		// Small: +1 Defense and attacks (Table 5.13), and less to carry. Size is set in the builder.
		const defense = actor.system.defense.total;
		const melee = actor.system.attack.melee;
		await redraw(sheet, () => actor.update({ "system.size": "S" }));
		expect(actor.system.size).toBe("S");
		expect(actor.system.defense.size).toBe(1);
		expect(actor.system.defense.total).toBe(defense + 1);
		expect(actor.system.attack.melee).toBe(melee + 1);

		// The current values are stored as damage, so they follow the maximum (module/data-models/fields.js).
		const max = actor.system.vitality.max;
		await redraw(sheet, () => change(find(sheet, "input[name='system.vitality.value']"), max - 5));
		expect(actor.system._source.vitality.damage).toBe(5);
		expect(actor.system.vitality.value).toBe(max - 5);
		await redraw(sheet, () => change(find(sheet, "input[name='system.wounds.value']"), actor.system.wounds.max - 2));
		expect(actor.system._source.wounds.damage).toBe(2);
		await setLevels(actor, [["Soldier", 2]]);
		expect(actor.system.vitality.value, "a new level's vitality adds to the current value").toBe(actor.system.vitality.max - 5);
		expectClean(sheet.element, "the agent sheet");
	});

	it("rolls Initiative from the sheet into the combat", async () => {
		const actor = await leveledAgent([["Soldier", 2]]);
		const scene = await sceneWithTokens([actor]);
		const combat = await CONFIG.Combat.documentClass.create({ scene: scene.id, active: true });
		const sheet = await renderSheet(actor);
		const count = game.messages.size;
		find(sheet, ".tab[data-tab=main] [data-action=rollInitiative]").click();
		const combatant = await waitFor(() => combat.combatants.find((entry) => entry.actorId === actor.id && Number.isFinite(entry.initiative)),
			{ message: "the agent's Initiative in the combat" });
		await waitFor(() => game.messages.size > count, { message: "the Initiative card" });
		const { message, element } = await lastCard();
		const state = flagOf(message, "check");
		expect(state?.initiative?.combat).toBe(combat.id);
		expect(combatant.initiative).toBe(state.natural + state.bonus);
		expect(state.bonus).toBe(actor.system.initiative.total);
		expect(element, "the card in the chat log").toBeTruthy();
		expectClean(element, "the Initiative card");
		// The roller may boost it (p325).
		expect(element.querySelector("[data-check-action=boost]"), "a Boost button").toBeTruthy();
	});

	it("renders every tab of a fully built agent cleanly", async () => {
		const actor = await leveledAgent([["Soldier", 4]], { str: 12, dex: 15, con: 14, int: 12, wis: 12, cha: 10 });
		await giveItems(actor, "classes", "Sniper");
		await giveItems(actor, "talents", "Agile");
		await giveItems(actor, "specialties", "Authority");
		await giveItems(actor, "feats", ["Marksmanship Basics", "Marksmanship Mastery", "Iron Will", "Advisor"]);
		await setLevels(actor, [["Soldier", 4], ["Sniper", 1]], { 4: "dex" });
		await actor.update({
			"system.skills.athletics.bought": [4],
			"system.skills.notice.bought": [3, 1],
			"system.skills.cultures.bought": [2],
			"system.skills.cultures.focuses": ["Western Europe"],
			"system.skills.profession.focuses": ["Soldier"],
			"system.proficiencies": ["handgun", "rifle"],
			"system.interests": ["Chess", "Opera"],
			"system.xp": 12000,
			"system.wealth.lifestyle": 2,
			"system.details.codeName": "Smoke"
		});
		const [pistol] = await giveItems(actor, "weapons", "Beretta 92, 9mm P");
		const [vest] = await giveItems(actor, "armor", "Tactical vest");
		await giveItems(actor, "gear", ["Appraisal Kit II", "Bomb sniffer, commercial"]);
		await vest.update({ "system.worn": true, "system.pick.source": "mission" });
		await pistol.update({ "system.pick.source": "mission" });
		expect(actor.system.careerLevel).toBe(5);
		expect(actor.system.loadout.protection.dr.ranged).toBe(4);
		const sheet = await checkSheet(actor);
		// The worn vest shows in the Agent tab's armor box and the pistol in the weapons box.
		await openTab(sheet, "main");
		expect(find(sheet, `.spycraft-armor tr[data-item-id="${vest.id}"]`)).toBeTruthy();
		expect(find(sheet, `.spycraft-weapons [data-item-id="${pistol.id}"]`)).toBeTruthy();
		for (const item of actor.items) {
			const itemSheet = await checkSheet(item);
			await itemSheet.close({ animate: false });
		}
	});

	it("fills the Primary and Secondary Weapon boxes, with the rest after the armor", async () => {
		const actor = await makeActor("agent");
		await giveItems(actor, "weapons", ["Beretta 92, 9mm P", "Glock 17, 9mm P", "FN Browning High-Power, 9mm P"]);
		const sheet = await renderSheet(actor);
		await openTab(sheet, "main");
		const slot = (key) => find(sheet, `.spycraft-weapons--${key} tbody.spycraft-weapon`).dataset.itemId;
		// Nothing chosen: the first two weapons in sheet order, and the third under Other Weapons.
		const [first, second, third] = weaponsOf(actor);
		expect(slot("primary"), "first weapon is primary").toBe(first.id);
		expect(slot("secondary"), "second weapon is secondary").toBe(second.id);
		expect(find(sheet, `.spycraft-weapons--others [data-item-id="${third.id}"]`)).toBeTruthy();
		// Each box has the book's two ammo slots: Ammo Type, Ammo Special and Shots twice.
		expect(find(sheet, ".spycraft-weapons--primary").querySelectorAll(".spycraft-ammo-band__head").length).toBe(6);
		expect(find(sheet, ".spycraft-weapons--primary .spycraft-ammo__shots input[data-item-field='system.shots']")).toBeTruthy();
		// The armor box sits under both weapon boxes.
		const armor = find(sheet, ".spycraft-armor").getBoundingClientRect();
		expect(armor.top, "armor under the secondary weapon").toBeGreaterThan(find(sheet, ".spycraft-weapons--secondary").getBoundingClientRect().bottom - 1);

		// Choosing the third weapon as primary moves the first down to secondary's place in the others.
		await redraw(sheet, () => change(find(sheet, "select[name='system.gear.primaryWeapon']"), third.id));
		expect(actor.system.gear.primaryWeapon).toBe(third.id);
		expect(slot("primary"), "chosen primary").toBe(third.id);
		expect(slot("secondary"), "secondary kept").toBe(second.id);
		expect(find(sheet, `.spycraft-weapons--others [data-item-id="${first.id}"]`)).toBeTruthy();

		// A chosen weapon that's gone gives its box back to the next in order.
		await third.delete();
		await waitFor(() => sheet.element.querySelector(`.spycraft-weapons--primary tbody[data-item-id="${first.id}"]`), { message: "the first weapon back in the primary box" });
		expect(sheet.element.querySelector(".spycraft-weapons--others"), "no others left").toBeFalsy();
	});

	it("lays out the Vehicle and Vehicle Weapon boxes like the weapon boxes", async () => {
		const actor = await makeActor("agent");
		const [car] = await giveItems(actor, "vehicles", "Car, compact");
		const [pistol] = await giveItems(actor, "weapons", "Beretta 92, 9mm P");
		await pistol.update({ "system.installedIn": car.id });
		const [mount] = await actor.createEmbeddedDocuments("Item", [{ name: "Smoke mount", type: "weapon", system: { category: "vehicle" } }]);
		const sheet = await renderSheet(actor);
		await openTab(sheet, "main");
		// The vehicle's row runs to MPH, with Def/Save, Cargo, Rng/Fuel and Qualities in the band under it.
		const vehicle = find(sheet, `.spycraft-vehicle-slot tbody[data-item-id="${car.id}"]`);
		expect(vehicle.querySelectorAll("tr:first-child > td").length).toBe(4);
		expect(vehicle.querySelectorAll(".spycraft-ammo-band__head").length).toBe(4);
		expect(vehicle.closest(".spycraft-record__box").querySelector("th.spycraft-grid-table__title")).toBeTruthy();
		// Each weapon's row runs to Blast, with its two ammo slots under it; the installed one follows its vehicle.
		const installed = find(sheet, `.spycraft-vehicles__group .spycraft-weapons--vehicle tbody[data-item-id="${pistol.id}"]`);
		expect(installed.querySelectorAll("tr:first-child > td").length).toBe(6);
		expect(installed.querySelectorAll(".spycraft-ammo-band__head").length).toBe(6);
		expect(installed.querySelector(".spycraft-ammo__shots input[data-item-field='system.shots']")).toBeTruthy();
		const loose = find(sheet, `.spycraft-vehicles > .spycraft-record__box tbody[data-item-id="${mount.id}"]`);
		expect(loose.closest("table").querySelector(".spycraft-grid-table__total")).toBeTruthy();
	});
});
