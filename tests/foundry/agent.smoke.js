/**
 * The agent sheet (milestones M1 and M3): classes and Career Levels from the compendiums, derived
 * statistics, origin grants, feats and expert classes with their prerequisites, skills, point buy,
 * Wealth, Faction or Freelance, and Initiative from the sheet. Most changes go through the sheet's
 * own controls, as a player would make them.
 */
import { answerDialog, describe, expect, giveItems, it as test, lastCard, makeActor, renderSheet, sceneWithTokens, waitFor } from "./harness.js";
import { checkSheet, expectClean } from "./sheet-checks.js";

/** Most tests here redraw the sheet many times, which is slow while other smoke runs share the machine. */
const it = (name, body, options) => test(name, body, { timeout: 45_000, ...options });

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

/** Show a tab and return its panel. */
async function tab(sheet, id) {
	sheet.changeTab(id, "primary", { force: true });
	return waitFor(() => sheet.element.querySelector(`.tab[data-tab="${id}"].active`), { message: `the ${id} tab` });
}

/** One element in the sheet, failing the test if it isn't there. */
function find(sheet, selector) {
	const element = sheet.element.querySelector(selector);
	expect(element, `the sheet's ${selector}`).toBeTruthy();
	return element;
}

/** Type a value into a field and let it submit, as a player tabbing out of it would. */
function type(element, value) {
	if (element.type === "checkbox") element.checked = Boolean(value);
	else element.value = String(value);
	element.dispatchEvent(new Event("change", { bubbles: true }));
}

const parts = (sheet) => [...sheet.element.querySelectorAll("[data-application-part]")];

/**
 * Wait for the sheet to draw again after something that updates the actor, and for any render
 * still queued from before to finish too, so the sheet shows the latest data.
 */
async function redraw(sheet, act) {
	for (const part of parts(sheet)) part.dataset.smokeStale = "1";
	await act();
	await waitFor(() => sheet.rendered && !sheet.element.querySelector("[data-application-part][data-smoke-stale]"), { message: "the sheet to redraw", timeout: 15_000 });
	let drawn = parts(sheet);
	for (;;) {
		await new Promise((resolve) => setTimeout(resolve, 150));
		const now = parts(sheet);
		if (now.length === drawn.length && now.every((part, index) => part === drawn[index])) return;
		drawn = now;
	}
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
		await tab(sheet, "career");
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
		await tab(sheet, "career");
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
		await redraw(sheet, () => type(find(sheet, "select[name='system.advancement.3.attribute']"), "dex"));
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
		await tab(sheet, "career");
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
		await tab(sheet, "career");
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
		await tab(sheet, "career");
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
		await tab(sheet, "career");
		expect(find(sheet, `li[data-item-id="${mastery.id}"]`).classList.contains("spycraft-item--unmet")).toBe(true);
		expect(find(sheet, `li[data-item-id="${ironWill.id}"]`).classList.contains("spycraft-item--unmet")).toBe(false);
		expect(warnings(sheet).length, "a prerequisite warning").toBeGreaterThan(0);

		// Meet them: the feat before it in the chain, and BAB +3 from three Soldier levels.
		await giveItems(actor, "feats", "Marksmanship Basics");
		await redraw(sheet, () => setLevels(actor, [["Soldier", 3]]));
		check = actor.system.featChecks[mastery.id];
		expect(check.met).toBe(true);
		expect(find(sheet, `li[data-item-id="${mastery.id}"]`).classList.contains("spycraft-item--unmet")).toBe(false);
		expect(actor.system.allowances.feats.taken).toBe(3);
	});

	it("checks an expert class's requirements before and after entering it", async () => {
		const actor = await leveledAgent([["Soldier", 4]], { ...BUY, str: 12, dex: 13 });
		const [sniper] = await giveItems(actor, "classes", "Sniper");
		const sheet = await renderSheet(actor);
		await tab(sheet, "career");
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
		const keys = actor.system.warnings.map((warning) => warning.key);
		expect(keys).toContain("spycraft.warnings.classTooEarly");
		expect(keys).toContain("spycraft.warnings.classPrerequisites");
		const sheet = await checkSheet(actor);
		expect(warnings(sheet).length).toBeGreaterThan(1);
	});

	it("buys ranks on the Skills tab at class and cross-class prices", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const sheet = await renderSheet(actor);
		await tab(sheet, "skills");
		// Soldier: (4 + Int +1) Ã— 4 = 20 points at Career Level 1 (p30).
		expect(actor.system.levels[0].skillPoints).toBe(20);
		await redraw(sheet, () => type(find(sheet, "[data-skill-bought=athletics]"), 4));
		expect(actor.system.skills.athletics.ranks).toBe(4);
		expect(actor.system.skills.athletics.classSkill).toBe(true);
		expect(actor.system.skills.athletics.resultCap, "4 ranks cap 30").toBe(30);
		await redraw(sheet, () => type(find(sheet, "[data-skill-bought=computers]"), 2));
		expect(actor.system.skills.computers.classSkill).toBe(false);
		expect(actor.system.skills.computers.cost).toBe(2);
		expect(actor.system.skillPoints.spent, "4 Ã— 1 + 2 Ã— 2").toBe(8);
		expect(actor.system.levels[0].skillRemaining).toBe(12);
		const summary = find(sheet, ".tab[data-tab=skills] .spycraft-summary").innerText;
		expect(summary).toContain("8");
		expect(summary).toContain("20");
		const athleticsRow = find(sheet, "[data-skill-bought=athletics]").closest("tr");
		expect(athleticsRow.querySelector(".spycraft-tick--on"), "Athletics ticked as a class skill").toBeTruthy();
		expect(find(sheet, "[data-skill-bought=computers]").closest("tr").querySelector(".spycraft-tick--on")).toBe(null);

		// Past Career Level + 3 ranks (p89).
		await redraw(sheet, () => type(find(sheet, "[data-skill-bought=athletics]"), 5));
		expect(actor.system.skills.athletics.overMax).toBe(true);
		expect(find(sheet, "[data-skill-bought=athletics]").classList.contains("spycraft-input--bad")).toBe(true);
		expect(actor.system.warnings.map((warning) => warning.key)).toContain("spycraft.warnings.ranksOverMax");
		expect(find(sheet, "[data-action=respreadRanks]")).toBeTruthy();

		// Overspending the level's points.
		await redraw(sheet, () => type(find(sheet, "[data-skill-bought=science]"), 6));
		expect(actor.system.levels[0].skillRemaining).toBeLessThan(0);
		expect(actor.system.warnings.map((warning) => warning.key)).toContain("spycraft.warnings.skillPointsOver");
		expectClean(find(sheet, ".tab[data-tab=skills]"), "the Skills tab");
	});

	it("spends a later level's points at that level's class prices", async () => {
		const actor = await leveledAgent([["Soldier", 1], ["Hacker", 1]]);
		const sheet = await renderSheet(actor);
		await tab(sheet, "skills");
		// The latest level is chosen: Hacker's, where Computers is a class skill.
		const select = find(sheet, "select[data-skill-level]");
		expect(select.value).toBe("1");
		await redraw(sheet, () => type(find(sheet, "[data-skill-bought=computers]"), 2));
		expect(actor.system._source.skills.computers.bought).toEqual([0, 2]);
		expect(actor.system.levels[1].skillSpent, "class-skill price").toBe(2);
		// Level 1's Soldier points buy Computers cross-class.
		await redraw(sheet, () => type(find(sheet, "select[data-skill-level]"), "0"));
		expect(find(sheet, "select[data-skill-level]").value).toBe("0");
		await redraw(sheet, () => type(find(sheet, "[data-skill-bought=computers]"), 1));
		expect(actor.system._source.skills.computers.bought).toEqual([1, 2]);
		expect(actor.system.levels[0].skillSpent, "cross-class price").toBe(2);
		expect(actor.system.skills.computers.ranks).toBe(3);
	});

	it("keeps the point buy on the Agent tab", async () => {
		const actor = await agent();
		const sheet = await renderSheet(actor);
		expect(actor.system.pointBuy.spent).toBe(34);
		expect(actor.system.pointBuy.valid).toBe(true);
		await redraw(sheet, () => type(find(sheet, "input[name='system.attributes.cha.base']"), 12));
		expect(actor.system.pointBuy.spent).toBe(36);
		expect(actor.system.pointBuy.remaining).toBe(0);
		expect(actor.system.warnings).toHaveLength(0);
		await redraw(sheet, () => type(find(sheet, "input[name='system.attributes.str.base']"), 18));
		expect(actor.system.pointBuy.remaining).toBeLessThan(0);
		expect(find(sheet, ".tab[data-tab=main] .spycraft-attributes-block .spycraft-hint").classList.contains("spycraft-hint--bad")).toBe(true);
		expect(actor.system.warnings.map((warning) => warning.key)).toContain("spycraft.warnings.pointBuyOver");
		await redraw(sheet, () => type(find(sheet, "input[name='system.attributes.str.base']"), 20));
		expect(actor.system.pointBuy.invalid).toContain("str");
		expect(actor.system.warnings.map((warning) => warning.key)).toContain("spycraft.warnings.pointBuyRange");
		// The "other" column changes the score without costing points.
		await redraw(sheet, () => type(find(sheet, "input[name='system.attributes.str.base']"), 14));
		await redraw(sheet, () => type(find(sheet, "input[name='system.attributes.con.bonus']"), 2));
		expect(actor.system.attributes.con.value).toBe(16);
		expect(actor.system.wounds.max).toBe(16);
		expect(actor.system.pointBuy.spent).toBe(36);
		expectClean(find(sheet, ".tab[data-tab=main]"), "the Agent tab");
	});

	it("counts proficiencies, focuses and fortes ticked on the sheet", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const sheet = await renderSheet(actor);
		await tab(sheet, "career");
		// Soldier's 6 proficiencies as a first class (p51).
		expect(actor.system.allowances.proficiencies.allowed).toBe(6);
		const boxes = [...sheet.element.querySelectorAll("input[data-toggle-set='system.proficiencies']")];
		expect(boxes.length).toBeGreaterThan(6);
		for (let index = 0; index < 7; index++) {
			const value = boxes[index].value;
			await redraw(sheet, () => type(find(sheet, `input[data-toggle-set='system.proficiencies'][value='${value}']`), true));
		}
		expect(actor.system.proficiencies.size).toBe(7);
		expect(actor.system.warnings.map((warning) => warning.key)).toContain("spycraft.warnings.proficienciesOver");
		const unticked = boxes[0].value;
		await redraw(sheet, () => type(find(sheet, `input[data-toggle-set='system.proficiencies'][value='${unticked}']`), false));
		expect(actor.system.proficiencies.has(unticked)).toBe(false);

		await tab(sheet, "skills");
		const focus = find(sheet, "input[data-toggle-set='system.skills.cultures.focuses']");
		const name = focus.value;
		await redraw(sheet, () => type(focus, true));
		expect(actor.system.skills.cultures.focuses.has(name)).toBe(true);
		const forte = find(sheet, `input[data-forte-toggle=cultures][value="${name}"]`);
		expect(forte.disabled).toBe(false);
		await redraw(sheet, () => type(forte, true));
		expect(actor.system.skills.cultures.fortes).toHaveLength(1);
		expect(actor.system.skills.cultures.focusesUsed).toBe(2);
		await redraw(sheet, () => type(find(sheet, "input[data-forte-detail=cultures]"), "Somewhere"));
		expect(actor.system.skills.cultures.fortes[0]).toEqual({ focus: name, detail: "Somewhere" });
		expectClean(find(sheet, ".tab[data-tab=skills]"), "the Skills tab");
	});

	it("works out Wealth from the classes and Charisma, and the Wealth tab spends it", async () => {
		const actor = await leveledAgent([["Soldier", 3]], { ...BUY, cha: 14, str: 12, int: 10 });
		const system = actor.system;
		expect(system.wealth.total).toBeFinite();
		expect(system.wealth.total).toBeGreaterThan(0);
		const sheet = await renderSheet(actor);
		const panel = await tab(sheet, "wealth");
		expect(panel.innerText).toContain(String(system.wealth.total));
		const unspent = system.wealth.unspent;
		await redraw(sheet, () => type(find(sheet, "input[name='system.wealth.lifestyle']"), actor.system.wealth.lifestyle + 1));
		expect(actor.system.wealth.unspent).toBe(unspent - 1);
		await redraw(sheet, () => type(find(sheet, "input[name='system.wealth.possessions']"), 10));
		await redraw(sheet, () => type(find(sheet, "input[name='system.wealth.spendingCash']"), 10));
		expect(actor.system.wealth.unspent).toBeLessThan(0);
		expect(actor.system.warnings.map((warning) => warning.key)).toContain("spycraft.warnings.wealthOver");
		expect(actor.system.wealth.cash).toBeFinite();
		expectClean(find(sheet, ".tab[data-tab=wealth]"), "the Wealth tab");
	});

	it("switches between Faction and Freelance", async () => {
		const actor = await leveledAgent([["Soldier", 1]], { ...BUY, cha: 14, int: 10, wis: 10 });
		const sheet = await renderSheet(actor);
		await tab(sheet, "dossier");
		expect(actor.system.allegiance).toBe("faction");
		expect(sheet.element.querySelector("input[name='system.reputation']"), "Reputation for a Faction agent").toBeTruthy();
		expect(sheet.element.querySelector("input[name='system.netWorth']")).toBe(null);
		// Charisma picks come from Gadgets, Tradecraft, Vehicles and Resources for a Faction agent (p221).
		expect(actor.system.loadout.picks.charisma.categories).toEqual(["G", "T", "V", "R"]);
		expect(actor.system.loadout.picks.charisma.bonus).toBe(2);

		await redraw(sheet, () => type(find(sheet, "select[name='system.allegiance']"), "freelance"));
		expect(actor.system.allegiance).toBe("freelance");
		expect(sheet.element.querySelector("input[name='system.netWorth']"), "Net Worth for a Freelancer").toBeTruthy();
		expect(sheet.element.querySelector("input[name='system.reputation']")).toBe(null);
		expect(actor.system.loadout.picks.charisma.categories).toEqual(["E", "S", "V", "W"]);
		await redraw(sheet, () => type(find(sheet, "input[name='system.netWorth']"), 50000));
		expect(actor.system.netWorth).toBe(50000);
		expect(actor.system.standing).toBe("good");
		await redraw(sheet, () => type(find(sheet, "input[name='system.netWorth']"), -5000));
		expect(actor.system.standing).not.toBe("good");
		await checkSheet(actor);
	});

	it("saves XP, Size and current vitality and wounds typed on the sheet", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const sheet = await renderSheet(actor);
		// 3,000 XP earns Career Level 2 (Table 1.3), which the header marks.
		await redraw(sheet, () => type(find(sheet, "input[name='system.xp']"), 3000));
		expect(actor.system.xp).toBe(3000);
		expect(actor.system.nextLevel.earned).toBe(true);
		expect(find(sheet, ".spycraft-header .spycraft-badge")).toBeTruthy();

		// Small: +1 Defense and attacks (Table 5.13), and less to carry.
		const defense = actor.system.defense.total;
		const melee = actor.system.attack.melee;
		await redraw(sheet, () => type(find(sheet, "select[name='system.size']"), "S"));
		expect(actor.system.size).toBe("S");
		expect(actor.system.defense.size).toBe(1);
		expect(actor.system.defense.total).toBe(defense + 1);
		expect(actor.system.attack.melee).toBe(melee + 1);

		// The current values are stored as damage, so they follow the maximum (module/data-models/fields.js).
		const max = actor.system.vitality.max;
		await redraw(sheet, () => type(find(sheet, "input[name='system.vitality.value']"), max - 5));
		expect(actor.system._source.vitality.damage).toBe(5);
		expect(actor.system.vitality.value).toBe(max - 5);
		await redraw(sheet, () => type(find(sheet, "input[name='system.wounds.value']"), actor.system.wounds.max - 2));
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
		const state = message.flags[game.system.id]?.check;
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
		await tab(sheet, "main");
		expect(find(sheet, `.spycraft-armor tr[data-item-id="${vest.id}"]`)).toBeTruthy();
		expect(find(sheet, `.spycraft-weapons tr[data-item-id="${pistol.id}"]`)).toBeTruthy();
		for (const item of actor.items) {
			const itemSheet = await checkSheet(item);
			await itemSheet.close({ animate: false });
		}
	}, { timeout: 60_000 });
});
