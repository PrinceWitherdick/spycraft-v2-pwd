/**
 * The agent sheet (milestones M1 and M3): classes and Career Levels from the compendiums, derived
 * statistics, origin grants, feats and expert classes with their prerequisites, skills, point buy,
 * Wealth, Faction or Freelance, and Initiative from the sheet. Most changes go through the sheet's
 * own controls, as a player would make them. Agents open on the Modern sheet; the Classic sheet's
 * record-sheet layout is tested in classic-sheet.smoke.js.
 */
import { weaponsOf } from "../../module/actions/attack.js";
import { IMPORT_MACRO_IMG } from "../../module/importer/macro.js";
import { bookKey, forgetBookText, setBookTextForTests } from "../../module/importer/book-text.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { cardState } from "../../module/chat/check-card.js";
import { SKILLS } from "../../module/config.js";
import { abilityKey } from "../../module/rules/classes.js";
import { signed } from "../../module/i18n.js";
import {
	answerDialog, createInOrder, describe, dialogLog, expect, fromPack, giveItems, importFromPack, it, lastCard, makeActor, renderSheet, sceneWithTokens, stage, waitFor
} from "./harness.js";
import {
	BUY, boughtAttributes, change, click, everyDie, fillNext, find, flagOf, giveFeats, loc, newMessage, openTab, openWindow, pause, redraw, setEditMode, setSetting,
	warningKeys, withDice
} from "./helpers.js";
import { checkSheet, expectClean } from "./sheet-checks.js";

/** A new agent with bought scores. */
function agent(scores = BUY, system = {}) {
	return makeActor("agent", { system: { attributes: boughtAttributes(scores), ...system } });
}

/**
 * Give an agent pack entries linked to them, as the builder and a drop do, so the book's text (keyed by the entry,
 * bookKey) reaches them; giveItems' copies aren't linked. A feat's prerequisites are waived, as giveFeats does.
 * @returns {Promise<Item[]>}
 */
async function giveLinked(actor, pack, names) {
	const data = await Promise.all([].concat(names).map(async (name) => {
		const entry = await fromPack(pack, name);
		return foundry.utils.mergeObject(entry.toObject(), { _stats: { compendiumSource: entry.uuid }, ...(entry.type === "feat" ? { "system.waived": true } : {}) });
	}));
	return createInOrder(actor, "Item", data);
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
// textContent, since the agent file folds its warnings away (a closed fold's words have no innerText).
/** Drag a row (a skill, weapon card or action) onto the agent file's rail, as a player pins it. */
function dragOntoRail(sheet, row) {
	const transfer = new DataTransfer();
	row.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: transfer }));
	sheet.element.querySelector(".spycraft-file-rail").dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }));
}

const warnings = (sheet) => [...sheet.element.querySelectorAll(".spycraft-warnings li")].map((li) => li.textContent.trim());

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
		expect(find(sheet, ".spycraft-header__type").innerText).toContain(`${loc("spycraft.agent.careerLevel")} 0`);
	});

	it("a Level 0 agent with a home region owes no homeland Cultures focus yet (p29, p100; F-010)", async () => {
		const actor = await agent();
		await actor.update({ "system.homeRegion": "oceania" });
		expect(actor.system.careerLevel).toBe(0);
		const keys = actor.system.warnings.map((warning) => warning.key);
		expect(keys, "no homeland warning at Level 0").not.toContain("spycraft.warnings.homeland");
	});

	it("takes a first Career Level from the Career tab", async () => {
		const actor = await agent();
		const [soldier] = await giveItems(actor, "classes", "Soldier");
		const sheet = await renderSheet(actor);
		await openTab(sheet, "career");
		// As the level window commits it (F-011: Level 0's Level up opens the window; builder.smoke.js covers it).
		await redraw(sheet, () => actor.update({ "system.advancement": [{ class: soldier.id, vitality: 0, attribute: "" }] }));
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

	it("offers one way to gain a level: Level up in the Career band, from Level 0 too (F-011)", async () => {
		const actor = await agent();
		const [soldier] = await giveItems(actor, "classes", "Soldier");
		const sheet = await renderSheet(actor);
		await openTab(sheet, "career");
		expect(sheet.element.querySelectorAll("[data-action=levelUp]"), "Level up before the first Career Level").toHaveLength(1);
		expect(sheet.element.querySelectorAll("[data-action=gainLevel]"), "and no bare Gain a level").toHaveLength(0);
		await redraw(sheet, () => actor.update({ "system.advancement": [{ class: soldier.id, vitality: 0, attribute: "" }] }));
		expect(actor.system.careerLevel).toBe(1);
		expect(sheet.element.querySelectorAll("[data-action=gainLevel]"), "Gain a level gone while Level up stands").toHaveLength(0);
		expect(sheet.element.querySelectorAll("[data-action=levelUp]")).toHaveLength(1);
		const levelUp = find(sheet, ".tab[data-tab=career] [data-action=levelUp]");
		expect(levelUp.closest(".spycraft-file-career__band"), "Level up in the Career band").toBeTruthy();
		expect(levelUp.classList.contains("spycraft-file-button--primary"), "the tab's one filled button").toBe(true);
		expect(find(sheet, ".tab[data-tab=career] .spycraft-file-career__xp").getAttribute("aria-valuemax"), "the XP bar to the next level").toBe(String(actor.system.nextLevel.xp));
	});

	it("gains, rolls and loses levels, and the numbers follow", async () => {
		const actor = await agent();
		const [soldier] = await giveItems(actor, "classes", "Soldier");
		const sheet = await renderSheet(actor);
		await openTab(sheet, "career");
		const seen = [];
		for (let level = 1; level <= 4; level++) {
			// Each straight onto the record, as the builder's Level up commits them.
			if (level === 1) await redraw(sheet, () => actor.update({ "system.advancement": [{ class: soldier.id, vitality: 0, attribute: "" }] }));
			else await redraw(sheet, () => actor.update({ "system.advancement": [...actor.system._source.advancement, { class: soldier.id, vitality: 6, attribute: "" }] }));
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

		// Level 4 raises an attribute (Table 1.3); until one is chosen the header says so.
		expect(warnings(sheet).length, "an increase to choose").toBeGreaterThan(0);
		const dex = actor.system.attributes.dex.value;
		await redraw(sheet, () => change(find(sheet, "select[name='system.advancement.3.attribute']"), "dex"));
		expect(actor.system._source.advancement).toHaveLength(4);
		expect(actor.system._source.advancement[3].attribute).toBe("dex");
		expect(actor.system.attributes.dex.value).toBe(dex + 1);

		// Re-roll level 2's die, to a 1: a roll of the 6 it holds would change nothing, and nothing would redraw.
		const messages = game.messages.size;
		await withDice(everyDie(1), () => redraw(sheet, () => find(sheet, "[data-action=rollVitality][data-index='1']").click()));
		expect(game.messages.size).toBe(messages + 1);
		expect(actor.system._source.advancement[1].vitality, "the die's 1").toBe(1);

		// Ranks bought at level 4 go with it, once the player says yes; no leaves the level alone (M209).
		await actor.update({ "system.skills.athletics.bought": [4, 1, 0, 1] });
		const asked = dialogLog.length;
		answerDialog(() => "no");
		find(sheet, "[data-action=loseLevel]").click();
		await waitFor(() => dialogLog.length > asked && dialogLog.at(-1).answered, { message: "the Undo's question, answered no" });
		await pause();
		expect(actor.system._source.advancement).toHaveLength(4);
		answerDialog(() => "yes");
		await redraw(sheet, () => find(sheet, "[data-action=loseLevel]").click());
		expect(actor.system.careerLevel).toBe(3);
		expect(actor.system._source.skills.athletics.bought).toEqual([4, 1, 0]);
		expect(actor.system.bab).toBe(3);
	});

	it("undoing a level drops the choice its class ability made (Crash Course, p53; F-017)", async () => {
		const actor = await leveledAgent([["Wheelman", 5]]);
		const wheelman = actor.items.find((item) => item.type === "class");
		const crash = abilityKey("Crash Course");
		await wheelman.update({ "system.picks": [{ ability: crash, option: "feat" }, { ability: crash, option: "feat" }] });
		const sheet = await renderSheet(actor);
		await openTab(sheet, "career");
		answerDialog(() => "yes");
		await redraw(sheet, () => find(sheet, "[data-action=loseLevel]").click());
		await waitFor(() => actor.system.careerLevel === 4, { message: "Wheelman 4" });
		await waitFor(() => wheelman.system.picks.length === 1, { message: "Wheelman 5's Crash Course pick gone" });
		expect(wheelman.system.picks[0]).toEqual({ ability: crash, option: "feat" });
	});

	it("takes a class's Career Levels away with it", async () => {
		const actor = await leveledAgent([["Soldier", 2]]);
		const sheet = await renderSheet(actor);
		await openTab(sheet, "career");
		const soldier = owned(actor, "class", "Soldier");
		// Foundry's delete dialog defaults to No.
		let classes = [];
		answerDialog((dialog) => {
			classes = [...dialog.element.classList];
			return "yes";
		});
		find(sheet, `[data-item-id="${soldier.id}"] [data-action=deleteItem]`).click();
		await waitFor(() => !actor.items.has(soldier.id) && actor.system.careerLevel === 0, { message: "the class and its levels to go" });
		expect(classes, "the delete dialog in the system's look").toContain("spycraft-dialog");
		expect(actor.system._source.advancement).toHaveLength(0);
	});

	it("applies a Talent's grants, and a new Talent replaces the old", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const before = { dex: actor.system.attributes.dex.value, str: actor.system.attributes.str.value };
		await giveItems(actor, "talents", "Agile");
		// Agile (p22): Dex +2, Str −2, +5 ft. Speed, Acrobatics a class skill with a higher result cap.
		let system = actor.system;
		expect(system.attributes.dex.talent).toBe(2);
		expect(system.attributes.dex.value).toBe(before.dex + 2);
		expect(system.attributes.str.value).toBe(before.str - 2);
		expect(system.speed).toBe(35);
		expect(system.skills.acrobatics.classSkill).toBe(true);
		expect(system.skills.acrobatics.resultCap, "untrained cap 15 + 5").toBe(20);
		const sheet = await checkSheet(actor);
		await openTab(sheet, "abilities");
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
		await openTab(sheet, "abilities");
		expect(find(sheet, ".tab[data-tab=abilities]").innerText).toContain("Advisor");
		expect(find(sheet, ".spycraft-agent-top").innerText).toContain("Authority");

		await giveItems(actor, "specialties", "Celebrity");
		await waitFor(() => actor.items.filter((item) => item.type === "specialty").length === 1, { message: "the old Specialty to go" });
		expect(actor.system.origin.feats).toContain("Actor");
		expect(actor.system.origin.feats).not.toContain("Advisor");
	});

	it("reports a feat's unmet prerequisites on the Abilities tab", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const [mastery] = await giveItems(actor, "feats", "Marksmanship Mastery");
		const [ironWill] = await giveItems(actor, "feats", "Iron Will");
		let check = actor.system.featChecks[mastery.id];
		expect(check.met).toBe(false);
		expect(check.unmet).toContain("BAB +3");
		expect(check.unmet).toContain("Marksmanship Basics");
		expect(actor.system.featChecks[ironWill.id].met).toBe(true);
		const sheet = await checkSheet(actor);
		await openTab(sheet, "abilities");
		expect(find(sheet, `li[data-item-id="${mastery.id}"]`).classList.contains("spycraft-item--unmet")).toBe(true);
		expect(find(sheet, `li[data-item-id="${ironWill.id}"]`).classList.contains("spycraft-item--unmet")).toBe(false);
		expect(warnings(sheet).length, "a prerequisite warning").toBeGreaterThan(0);

		// A feat's row folds open onto its description, and stays open through a redraw. Its name opens
		// the feat to read, in edit mode too, without folding it (M194).
		const ironWillRow = () => find(sheet, `li[data-item-id="${ironWill.id}"]`);
		const ironWillFold = () => find(ironWillRow(), "details");
		const ironWillName = () => find(ironWillRow(), ".spycraft-feat__row [data-action=viewItem]");
		expect(ironWillFold().open, "folded at first").toBe(false);
		expect(find(ironWillRow(), ".spycraft-ability__text").textContent.trim(), "Iron Will's description").not.toBe("");
		for (const on of [false, true]) {
			await setEditMode(sheet, on);
			ironWillName().click();
			await waitFor(() => ironWill.sheet.rendered && ironWill.sheet.element.querySelector(".spycraft-item-read"), { message: "Iron Will to read" });
			await ironWill.sheet.close();
		}
		// The pencil beside it opens the feat's fields.
		find(ironWillRow(), ".spycraft-feat__row [data-action=editItem]").click();
		await waitFor(() => ironWill.sheet.rendered && ironWill.sheet.element.querySelector("input[name=name]"), { message: "Iron Will's fields" });
		await ironWill.sheet.close();
		await setEditMode(sheet, false);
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

		// Career Level 5 in the Sniper, as the builder's Level up commits it.
		await redraw(sheet, () => actor.update({ "system.advancement": [...actor.system._source.advancement, { class: sniper.id, vitality: 6, attribute: "" }] }));
		const system = actor.system;
		expect(system.careerLevel).toBe(5);
		expect(find(sheet, ".spycraft-agent-top").innerText).toContain("Sniper 1");
		expect(system.classes.find((cls) => cls.id === sniper.id).requirements.met).toBe(true);
		const sniperBab = sniper.system.rows[0].bab;
		expect(system.bab).toBe(4 + sniperBab);
		// Entered at Career Level 5, with its requirements met: nothing to warn about.
		for (const line of warnings(sheet)) expect(line).not.toContain("Sniper");
		await checkSheet(actor);

		// Losing a requirement keeps the class's numbers but takes away its abilities, Eagle Eye's action among them (p67).
		const sniperRules = () => actor.system.rules.filter((rule) => rule.ref.startsWith(`ability:${sniper.id}:`));
		expect(sniperRules().length, "Eagle Eye's rule").toBeGreaterThan(0);
		await redraw(sheet, () => actor.update({ "system.attributes.dex.base": 14 }));
		expect(actor.system.classes.find((cls) => cls.id === sniper.id).lapsed).toBe(true);
		expect(actor.system.lapsed.classes).toEqual([sniper.id]);
		expect(sniperRules(), "no Sniper abilities while lapsed").toEqual([]);
		expect(actor.system.bab, "the class's BAB stays").toBe(4 + sniperBab);
		row = find(sheet, `li[data-item-id="${sniper.id}"]`);
		expect(row.querySelector(".spycraft-warning-text")?.innerText ?? "").toContain("Dex 15");
		await actor.update({ "system.attributes.dex.base": 15 });
		expect(sniperRules().length, "the abilities back").toBeGreaterThan(0);
	});

	it("drops a lapsed feat's rules until its prerequisites are met again, and marks temporary feats (p173)", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const [charmer] = await giveItems(actor, "feats", "Charmer");
		const charmerRules = () => actor.system.rules.filter((rule) => rule.ref.startsWith(`feat:${charmer.id}/`));
		// Charmer needs Cha 13; the agent has 10.
		expect(actor.system.featChecks[charmer.id].met).toBe(false);
		expect(actor.system.featChecks[charmer.id].lapsed).toBe(true);
		expect(actor.system.lapsed.feats).toEqual([charmer.id]);
		expect(charmerRules(), "no note while lapsed").toEqual([]);
		const sheet = await renderSheet(actor);
		await openTab(sheet, "abilities");
		const row = () => find(sheet, `li[data-item-id="${charmer.id}"]`);
		expect(row().classList.contains("spycraft-item--unmet")).toBe(true);
		expect(find(row(), ".spycraft-warning-text").dataset.tooltip).toBe(loc("spycraft.feat.lapsed", { list: "Cha 13" }));

		await redraw(sheet, () => actor.update({ "system.attributes.cha.base": 13 }));
		expect(actor.system.featChecks[charmer.id].lapsed).toBe(false);
		// Each of its rules: its time and its priority (F-222).
		expect(charmerRules().length, "Charmer's rules back").toBe(actor.items.get(charmer.id).system.rules.length);
		expect(charmerRules().length).toBeGreaterThan(0);
		expect(row().classList.contains("spycraft-item--unmet")).toBe(false);

		// Held as a temporary feat, it takes none of the agent's feat choices.
		expect(actor.system.allowances.feats.taken).toBe(1);
		await redraw(sheet, () => charmer.update({ "system.held": "temporary" }));
		expect(actor.system.allowances.feats.taken).toBe(0);
		expect(row().innerText).toContain(loc("spycraft.feat.holds.temporary"));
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
		const row = (key) => find(sheet, `[data-action=rollSkill][data-skill=${key}]`).closest(".spycraft-list__row");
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
		// The skill points spent, in the Skills head (edit mode's).
		const summary = find(sheet, ".spycraft-agent-skills .spycraft-file-head__end").textContent;
		expect(summary).toContain("8");
		expect(summary).toContain("20");
		expect(row("athletics").querySelector(".spycraft-list__mark--on"), "Athletics marked as a class skill").toBeTruthy();
		expect(row("computers").querySelector(".spycraft-list__mark--on")).toBe(null);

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
		expectClean(find(sheet, ".spycraft-agent-skills"), "the skills");
	});

	it("prices each level's ranks at that level's class, and ticks the chosen level's class skills", async () => {
		const actor = await leveledAgent([["Soldier", 1], ["Hacker", 1]]);
		const sheet = await renderSheet(actor);
		await openTab(sheet, "main");
		const computersTick = () => find(sheet, "[data-action=rollSkill][data-skill=computers]").closest(".spycraft-list__row").querySelector(".spycraft-list__mark--on");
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
		expect(find(sheet, ".tab[data-tab=wealth] .spycraft-file-head").textContent, "the head's summary").toContain("2");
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

	it("counts proficiencies, focuses and fortes ticked on the sheet", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const sheet = await renderSheet(actor);
		// The proficiencies are ticked on the Abilities tab in edit mode (M151); the focuses on the Career tab, below.
		await openTab(sheet, "abilities");
		// Soldier's 6 proficiencies as a first class (p51).
		expect(actor.system.allowances.proficiencies.allowed).toBe(6);
		const boxes = [...sheet.element.querySelectorAll("input[data-toggle-set='system.proficiencies']")];
		expect(boxes.length).toBeGreaterThan(6);
		// Six at once, then the seventh ticked on the sheet goes over.
		const values = boxes.slice(0, 7).map((box) => box.value);
		await redraw(sheet, () => actor.update({ "system.proficiencies": values.slice(0, 6) }));
		expect(boxes.length && sheet.element.querySelectorAll("input[data-toggle-set='system.proficiencies']:checked").length, "the six shown ticked").toBe(6);
		await redraw(sheet, () => change(find(sheet, `input[data-toggle-set='system.proficiencies'][value='${values[6]}']`), true));
		expect(actor.system.proficiencies.size).toBe(7);
		expect(warningKeys(actor)).toContain("spycraft.warnings.proficienciesOver");
		const unticked = boxes[0].value;
		await redraw(sheet, () => change(find(sheet, `input[data-toggle-set='system.proficiencies'][value='${unticked}']`), false));
		expect(actor.system.proficiencies.has(unticked)).toBe(false);

		// The focuses are ticked on the Career tab (M150), and listed under their skill's row on the Field tab.
		await openTab(sheet, "career");
		const focus = find(sheet, ".tab[data-tab=career] input[data-toggle-set='system.skills.cultures.focuses']");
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
		const known = find(sheet, ".tab[data-tab=main] details[data-keep-open='focuses:cultures']");
		expect(known.textContent, "the focus under Cultures' row").toContain(name);
		expect(known.textContent, "marked a forte").toContain(loc("spycraft.agent.forte"));
		const count = find(sheet, "[data-skill-row=cultures] .spycraft-list__count");
		expect(count.textContent, "the count chip").toContain(String(actor.system.skills.cultures.focuses.size));
		// The count opens the focuses: the fold has no line of its own (the mockup's row has only the note).
		const wasOpen = known.open;
		count.click();
		expect(find(sheet, ".tab[data-tab=main] details[data-keep-open='focuses:cultures']").open, "the count opens the focuses").toBe(!wasOpen);
		expectClean(find(sheet, ".spycraft-agent-skills"), "the skills");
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

	it("saves XP and current vitality and wounds typed on the sheet, and applies Size", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const sheet = await renderSheet(actor);
		// XP is typed on the profile and Size set in the builder, not in the header.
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
		find(sheet, ".spycraft-file-rail [data-action=rollInitiative]").click();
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

	it("rolls Initiative from the sheet once, with no second combatant, while the client views another scene (F-026)", async () => {
		const actor = await leveledAgent([["Soldier", 2]]);
		await actor.update({ "prototypeToken.actorLink": true });
		const scene = await sceneWithTokens([actor]);
		const token = scene.tokens.find((entry) => entry.actorId === actor.id);
		// A combat on no scene, so it's the one this client sees wherever it looks.
		const combat = await CONFIG.Combat.documentClass.create({ scene: null, active: true });
		await combat.createEmbeddedDocuments("Combatant", [{ tokenId: token.id, sceneId: scene.id, actorId: actor.id }]);
		await sceneWithTokens([]);
		expect(actor.getActiveTokens().length, "none of the agent's tokens on the viewed scene").toBe(0);
		const sheet = await renderSheet(actor);
		const count = game.messages.size;
		find(sheet, ".spycraft-file-rail [data-action=rollInitiative]").click();
		await waitFor(() => Number.isFinite(combat.combatants.find((entry) => entry.actorId === actor.id)?.initiative), { message: "the agent's Initiative" });
		await waitFor(() => game.messages.size > count, { message: "the Initiative card" });
		await new Promise((done) => setTimeout(done, 500));
		expect(combat.combatants.filter((entry) => entry.actorId === actor.id).length, "the agent stays in the fight once").toBe(1);
		expect(game.messages.size - count, "one Initiative card").toBe(1);
		await sheet.close();
		await combat.delete();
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
		// The worn vest shows on the Field tab's armor line and the Gear tab's table, and the pistol among the weapons.
		const field = await openTab(sheet, "main");
		find(field, `.spycraft-armor-line[data-item-id="${vest.id}"]`);
		// The Gear tab's row for worn armor carries its facts.
		expect(find(sheet, `.tab[data-tab=gear] .spycraft-file-gear-row[data-item-id="${vest.id}"] .spycraft-file-gear-row__info`).textContent).toContain(loc("spycraft.agent.file.armorFacts.dr"));
		find(field, `.spycraft-weapons .spycraft-weapon-card[data-item-id="${pistol.id}"]`);
		// The build's own items; gear.smoke.js's full loadout checks the gear items' sheets.
		for (const item of actor.items.filter((entry) => ["class", "talent", "specialty", "feat"].includes(entry.type))) {
			const itemSheet = await checkSheet(item);
			await itemSheet.close({ animate: false });
		}
	});

	it("lays the Field tab and the rail out plainly, each total's sum in its tooltip", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		// The record sheet's logo, once imported, stays on the Classic sheet (classic-sheet.smoke.js).
		await setSetting("recordLogo", IMPORT_MACRO_IMG);
		const sheet = await renderSheet(actor);
		const tab = find(sheet, ".tab[data-tab=main]");
		for (const selector of [".spycraft-chip", ".spycraft-box", ".spycraft-sum", ".spycraft-record", ".spycraft-ammo-band", ".spycraft-lines--record",
			".spycraft-header__logo"]) {
			expect(sheet.element.querySelector(selector), `no ${selector}`).toBe(null);
		}
		const heading = find(tab, ".spycraft-file-head");
		expect(getComputedStyle(heading).backgroundColor, "no ink banner").toBe("rgba(0, 0, 0, 0)");
		expect(tab.querySelector("table:not(.spycraft-point-buy *)"), "no table on the Field tab but the point buy").toBe(null);

		stage("the attributes: the modifier big, the score small");
		expect(tab.querySelectorAll(".spycraft-file-attrs .spycraft-ops__tile")).toHaveLength(6);
		const strength = find(tab, ".spycraft-file-attrs [data-attribute=str]");
		const str = actor.system.attributes.str;
		expect(strength.querySelector(".spycraft-ops__tile-value").textContent.trim()).toBe(signed(str.mod));
		expect(strength.querySelector(".spycraft-ops__tile-sub").textContent.trim()).toBe(String(str.value));

		stage("the rail's meters and tiles");
		const rail = find(sheet, ".spycraft-file-rail");
		for (const name of ["system.vitality.value", "system.wounds.value", "system.subdual", "system.stress", "system.actionDice.value"]) find(rail, `[name='${name}']`);
		const defense = [...rail.querySelectorAll(".spycraft-ops__tile")].find((tile) => tile.textContent.includes(loc("spycraft.agent.defense")));
		expect(defense?.textContent, "Defense on the rail").toContain(String(actor.system.defense.total));
		expect(defense.dataset.tooltip, "Defense's sum").toContain("Dex");

		stage("the rolls");
		const fortitude = find(rail, "[data-action=rollSave][data-save=fortitude]");
		expect(fortitude.textContent).toContain(`+${actor.system.saves.fortitude.total}`);
		expect(fortitude.dataset.tooltip, "the save's sum").toContain(loc("spycraft.agent.record.baseSave"));
		find(rail, "[data-action=rollInitiative]");
		expect(tab.querySelector("[data-action=rollSave], [data-action=rollInitiative]"), "the saves and Initiative only on the rail").toBe(null);
		// Knowledge is a row of the skills list; the Request and Gear checks are on the Gear tab (M150).
		find(tab, ".spycraft-skills .spycraft-list__row [data-action=rollKnowledge]");
		for (const action of ["requestCheck", "gearCheck"]) find(sheet, `.tab[data-tab=gear] [data-action=${action}]`);
		expect(tab.querySelector("[data-action=rollAttack]:not([data-item-id] *)"), "the unarmed attack").toBeTruthy();
		// The base attacks are in the pills' tooltips (the mockup has no fold for them).
		expect(tab.querySelector("details[data-keep-open=baseAttacks]"), "no Base Attacks fold").toBe(null);
		expect(find(tab, ".spycraft-weapon-card--unarmed [data-tooltip]").dataset.tooltip, "Unarmed's sum").toContain(loc("spycraft.agent.bab"));
		expectClean(tab, "the Field tab");
		expectClean(rail, "the rail");
	});

	it("lists the skills in one list, Trained or All, with a search that outlasts a redraw", async () => {
		const actor = await importFromPack("agents");
		const sheet = await renderSheet(actor);
		const tab = await openTab(sheet, "main");
		const shownIn = (list) => [...list.querySelectorAll(".spycraft-list__row[data-skill-row]")].filter((row) => !row.hidden).map((row) => row.dataset.skillRow);
		const list = find(tab, ".spycraft-skills");
		const ranked = Object.entries(actor.system.skills).filter(([, skill]) => skill.ranks > 0).map(([key]) => key);
		expect(ranked.length, "the premade has ranks").toBeGreaterThan(0);
		expect(find(tab, "[data-skill-filter=all]").getAttribute("aria-pressed"), "All by default").toBe("true");
		expect(shownIn(list), "every skill").toHaveLength(Object.keys(SKILLS).length);

		stage("Trained, then All and a search");
		find(tab, "[data-skill-filter=trained]").click();
		expect(shownIn(list).sort(), "only the ranked skills").toEqual([...ranked].sort());
		find(tab, "[data-skill-filter=all]").click();
		expect(shownIn(list), "every skill again").toHaveLength(Object.keys(SKILLS).length);
		const search = find(tab, "input[data-skill-search]");
		expect(search.name, "the search never submits").toBe("");
		const typed = loc("spycraft.skills.athletics").slice(0, 4);
		search.value = typed;
		search.dispatchEvent(new Event("input", { bubbles: true }));
		expect(shownIn(list), "the search narrows it").toContain("athletics");
		expect(shownIn(list).length, "to a few").toBeLessThan(5);

		stage("a redraw keeps both");
		// Vitality is stored as damage taken: `vitality.value` alone isn't a field, and would change nothing.
		await redraw(sheet, () => actor.update(actor.system.healthUpdate("vitality", actor.system.vitality.value - 1)));
		const after = find(sheet, ".tab[data-tab=main] .spycraft-skills");
		expect(find(sheet, "[data-skill-filter=all]").getAttribute("aria-pressed"), "All kept").toBe("true");
		expect(find(sheet, "input[data-skill-search]").value, "the search kept").toBe(typed);
		expect(shownIn(after), "and applied").toContain("athletics");
		expect(shownIn(after).length).toBeLessThan(5);

		stage("the row rolls; edit mode adds its cells");
		const name = find(after, "[data-skill-row=athletics] button.spycraft-list__name");
		expect(name.dataset.action).toBe("rollSkill");
		expect(name.getBoundingClientRect().width, "the name fills the row").toBeGreaterThan(after.getBoundingClientRect().width / 3);
		// The hint shows over the words alone, not the row's width: it's on an inline span no wider than its text.
		const words = name.querySelector(".spycraft-list__name-text[data-tooltip]");
		expect(name.hasAttribute("data-tooltip"), "the button carries no hint").toBe(false);
		expect(words?.dataset.tooltip, "the words carry the skill's hint").toBeTruthy();
		expect(words.getBoundingClientRect().width, "the hint's area is the words'").toBeLessThan(name.getBoundingClientRect().width / 2);
		expect(getComputedStyle(words).display, "inline, so no wider than its text").toBe("inline");

		stage("a pill per key attribute, each rolling with its own (PLAN.md Q2)");
		const pills = [...after.querySelectorAll("[data-skill-row=athletics] .spycraft-skills__pills > button.spycraft-file-roll")];
		expect(pills.map((pill) => pill.dataset.attribute), "Strength and Constitution").toEqual(["str", "con"]);
		expect(pills.every((pill) => pill.dataset.action === "rollSkill" && pill.tabIndex === 0), "each a button of its own").toBe(true);
		const totals = actor.system.skills.athletics.bonuses.map(({ total }) => signed(total));
		expect(pills.map((pill) => pill.lastChild.textContent.trim()), "each its own total").toEqual(totals);
		const lone = find(after.closest(".tab"), ".spycraft-list__row:has(> [data-action=rollKnowledge]) .spycraft-file-roll");
		expect(lone.tabIndex, "a lone pill is the name's twin, out of the Tab order").toBe(-1);
		let chosen = "";
		answerDialog((_dialog, element) => {
			chosen = element.querySelector("select[name=check]").value;
		});
		const before = game.messages.size;
		pills[1].click();
		await newMessage(before, (message) => cardState(message)?.skill === "athletics", "the Constitution check's card");
		expect(chosen, "the dialog starts on a Constitution check").toBe("climb|con");
		const misc = find(after, "[data-skill-row=athletics] input[name='system.skills.athletics.misc']");
		expect(misc.checkVisibility(), "Misc hidden in play").toBe(false);
		await setEditMode(sheet, true);
		expect(misc.checkVisibility(), "Misc shown in edit mode").toBe(true);
		await redraw(sheet, () => change(misc, 2));
		expect(actor.system.skills.athletics.misc).toBe(2);
		await redraw(sheet, () => change(find(sheet, "input[name='system.skills.athletics.misc']"), "−1"));
		expect(actor.system.skills.athletics.misc, "the sheet's own minus, as a value").toBe(-1);
		const box = find(sheet, "input[name='system.skills.athletics.misc']");
		change(box, "two");
		await pause(300);
		expect(actor.system.skills.athletics.misc, "words keep what's there").toBe(-1);
		expect(box.value, "and the box says so").toBe("-1");
		await setEditMode(sheet, false);
		expectClean(find(sheet, ".tab[data-tab=main]"), "the Field tab");
	});

	it("starts a new agent's skills on All", async () => {
		const actor = await makeActor("agent");
		const sheet = await renderSheet(actor);
		const tab = await openTab(sheet, "main");
		expect(find(tab, "[data-skill-filter=all]").getAttribute("aria-pressed")).toBe("true");
		expect([...tab.querySelectorAll(".spycraft-list__row[data-skill-row]")].filter((row) => !row.hidden)).toHaveLength(Object.keys(SKILLS).length);
	});

	it("lists every weapon as a card, its ammunition under it, and attacks from one", async () => {
		const actor = await makeActor("agent");
		await giveItems(actor, "weapons", ["Beretta 92, 9mm P", "Glock 17, 9mm P", "FN Browning High-Power, 9mm P"]);
		const [club] = await actor.createEmbeddedDocuments("Item", [{ name: "Smoke club", type: "weapon" }]);
		const sheet = await renderSheet(actor);
		const tab = await openTab(sheet, "main");
		const cards = [...tab.querySelectorAll(".spycraft-weapons .spycraft-weapon-card[data-item-id]")];
		expect(cards.map((card) => card.dataset.itemId), "every weapon, in sheet order").toEqual(weaponsOf(actor).map((item) => item.id));
		expect(sheet.element.querySelector("select[name='system.gear.primaryWeapon']"), "no Primary Weapon to choose").toBe(null);
		const pistol = actor.items.getName("Beretta 92, 9mm P");
		const card = () => find(sheet, `.tab[data-tab=main] .spycraft-weapon-card[data-item-id="${pistol.id}"]`);
		find(card(), "[data-action=reloadWeapon]");
		// The attack is a roll pill holding the bonus (the shared attack button's rollable decides whether it's pressed).
		for (const weapon of weaponsOf(actor)) {
			const pill = find(tab, `.spycraft-weapon-card[data-item-id="${weapon.id}"] button.spycraft-file-roll[data-action=rollAttack]`);
			expect(pill.textContent.trim(), `${weapon.name}'s pill holds its bonus`).toMatch(/\d/);
		}
		expect(find(card(), "button.spycraft-file-roll").disabled, "a loaded pistol rolls").toBe(false);
		await redraw(sheet, () => change(find(card(), "input[data-item-field='system.shots']"), 3));
		expect(pistol.system.shots, "the shots typed").toBe(3);
		// The ammunition line reads as the mockup's: "15M4 · 3/15 shots · 4 mags".
		const { capacity } = pistol.system.ammoState;
		expect(find(card(), ".spycraft-weapon-card__ammo-text").textContent.replace(/\s+/g, " ").trim(), "code, shots and reloads on one line").toMatch(new RegExp(`· /${capacity} shots ·`));
		expect(find(sheet, `.spycraft-weapon-card[data-item-id="${club.id}"]`).querySelector("input[data-item-field]"), "no ammunition without an ammo code").toBe(null);
		// Each line starts with what kind of weapon it is: the pistol's category, the club's (a blunt weapon with no
		// sub-category) on a line of its own.
		expect(find(card(), ".spycraft-weapon-card__ammo-text").textContent.trim(), "the pistol's type first").toMatch(new RegExp(`^${game.i18n.localize("spycraft.weaponCategories.servicePistol")} · `));
		expect(find(sheet, `.spycraft-weapon-card[data-item-id="${club.id}"] .spycraft-weapon-card__type`).textContent, "the club's type").toBe(game.i18n.localize("spycraft.weaponCategories.blunt"));
		// The last card is the unarmed attack; the base attacks are closed under the list.
		expect(tab.querySelector(".spycraft-weapons > :last-child").classList.contains("spycraft-weapon-card--unarmed")).toBe(true);

		stage("attack from a card");
		const count = game.messages.size;
		answerDialog(() => undefined);
		await click(card(), "[data-action=rollAttack]");
		const attack = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(cardState(attack).attack.weapon.id).toBe(pistol.id);
		expectClean(find(sheet, ".tab[data-tab=main]"), "the Field tab");
	});

	it("gathers every stance and action into the Field tab's Actions", async () => {
		const actor = await makeActor("agent");
		await giveLinked(actor, "feats", "Vital Points Basics");
		await waitFor(() => actor.system.rules.some((rule) => rule.kind === "stance"), { message: "the feat's stance" });
		forgetBookText();
		const sheet = await renderSheet(actor);
		await openTab(sheet, "main");
		const fieldStance = () => find(sheet, ".tab[data-tab=main] .spycraft-file-actions [data-action=featStance]");
		expect(fieldStance().dataset.tooltip, "where it's from").toContain("Vital Points Basics");
		expect(fieldStance().getAttribute("aria-pressed")).toBe("false");
		// With no import its row has nothing to open, not even the feat's own description; once the book is imported it
		// opens on the book's words, the opening sentence as flavor.
		const fold = () => fieldStance().closest(".spycraft-file-actions__item").querySelector(".spycraft-file-actions__fold");
		expect(fold(), "no fold with no import").toBeNull();
		const feat = actor.items.find((item) => item.name === "Vital Points Basics");
		try {
			setBookTextForTests({ [bookKey(feat)]: { page: 1, text: "Smoke flavor sentence.\n\nSmoke: a paraphrase of the feat's benefit." } });
			await redraw(sheet, () => sheet.render());
			expect(fold().open, "closed at first").toBe(false);
			expect(fold().querySelector(".spycraft-ability__flavor")?.textContent.trim(), "the book's flavor").toBe("Smoke flavor sentence.");
			expect(fold().querySelector(".spycraft-ability__text").textContent, "the book's text").toContain("a paraphrase of the feat's benefit");
		} finally {
			forgetBookText();
		}
		await redraw(sheet, () => sheet.render());
		const ref = fieldStance().dataset.ref;
		await redraw(sheet, () => fieldStance().click());
		await waitFor(() => actor.system.stance === ref, { message: "the stance taken" });
		const copies = () => [...sheet.element.querySelectorAll(`[data-action=featStance][data-ref="${ref}"]`)];
		await waitFor(() => copies().length > 1 && copies().every((button) => button.classList.contains("spycraft-active")), { message: "both copies on" });
		expect(fieldStance().getAttribute("aria-pressed")).toBe("true");
		await redraw(sheet, () => fieldStance().click());
		await waitFor(() => !actor.system.stance, { message: "the stance left" });
	});

	it("shows the charm Witty and Playboy both give once, with both uses, under both names (p23, p26, p31)", async () => {
		const { spendRuleUses } = await import("../../module/actions/feat-rules.js");
		const actor = await makeActor("agent");
		await giveLinked(actor, "talents", "Witty");
		await giveLinked(actor, "specialties", "Playboy");
		const charms = () => actor.system.rules.filter((rule) => rule.kind === "action" && rule.key === "charm");
		await waitFor(() => charms().length === 2, { message: "both charms" });
		const [wittys, playboys] = ["Witty", "Playboy"].map((name) => charms().find((rule) => rule.name === name));
		// The book imported for both while the sheet is drawn, so the merged row opens on each one's words (checked before
		// any redraw).
		let sheet;
		try {
			setBookTextForTests(Object.fromEntries(actor.items.filter((item) => ["talent", "specialty"].includes(item.type))
				.map((item) => [bookKey(item), { page: 1, text: `Smoke: ${item.name}'s paraphrase.` }])));
			sheet = await renderSheet(actor);
			await openTab(sheet, "main");
		} finally {
			forgetBookText();
		}
		const tab = () => find(sheet, ".tab[data-tab=main]");
		const charmButtons = () => [...tab().querySelectorAll(".spycraft-file-actions [data-action=featAction]")]
			.filter((button) => [wittys.ref, playboys.ref].includes(button.dataset.ref));
		const charm = () => {
			expect(charmButtons(), "one button for both").toHaveLength(1);
			return charmButtons()[0];
		};
		// The uses left as dots, lit for each left.
		const uses = () => {
			const dots = charm().closest(".spycraft-file-actions__item").querySelectorAll(".spycraft-file-uses > i");
			return `${[...dots].filter((dot) => dot.classList.contains("spycraft-file-uses__on")).length}/${dots.length}`;
		};
		const source = (row) => row.querySelector(".spycraft-file-actions__source").textContent.trim();
		expect(uses(), "both uses").toBe("2/2");
		const shared = charm().closest(".spycraft-file-actions__item");
		expect(source(shared), "from both names").toContain("Witty");
		expect(source(shared)).toContain("Playboy");
		expect(charm().dataset.tooltip, "from both").toContain("Playboy");
		// It opens on both sources' text, each under its name.
		const heads = [...shared.querySelectorAll(".spycraft-file-actions__fold > .spycraft-file-subhead")].map((head) => head.textContent.trim());
		expect(heads, "each source's text under its name").toEqual(["Witty", "Playboy"]);
		const rows = [...tab().querySelectorAll(".spycraft-file-actions__item")];
		expect(rows.filter((row) => row.querySelector(`[data-ref="${wittys.ref}"], [data-ref="${playboys.ref}"]`)), "the charm once").toHaveLength(1);
		const own = rows.find((row) => source(row) === "Playboy");
		expect(own?.querySelector("[data-action=featAction]"), "Playboy's free pick from Playboy alone").toBeTruthy();
		expect(rows.filter((row) => source(row) === "Witty"), "Witty has nothing of its own").toHaveLength(0);
		// The Abilities tab keeps each source's own copy under its row.
		const abilities = await openTab(sheet, "abilities");
		expect(abilities.querySelectorAll(`[data-action=featAction][data-ref="${wittys.ref}"], [data-action=featAction][data-ref="${playboys.ref}"]`)).toHaveLength(2);
		await openTab(sheet, "main");

		stage("pinned, then one copy spent: the other is pressed, from the row and the rail");
		const charmRow = () => charm().closest(".spycraft-file-actions__item");
		expect(charmRow().querySelector("[data-action=togglePin]"), "no pin toggle on an action").toBe(null);
		expect(charmRow().dataset.pinRef, "pinned by the first copy").toBe(wittys.ref);
		await redraw(sheet, () => dragOntoRail(sheet, charmRow()));
		expect(actor.system.pins).toEqual([{ kind: "action", ref: wittys.ref }]);
		await redraw(sheet, () => spendRuleUses(actor, [wittys]));
		expect(uses()).toBe("1/2");
		expect(charm().dataset.ref, "Playboy's copy pressed").toBe(playboys.ref);
		expect(charm().disabled).toBe(false);
		const railButton = find(sheet, `.spycraft-file-rail .spycraft-file-pin[data-pin="action:${wittys.ref}"] [data-action=featAction]`);
		expect(railButton.dataset.ref, "the rail presses it too").toBe(playboys.ref);
		expect(find(sheet, `.spycraft-file-pin[data-pin="action:${wittys.ref}"] .spycraft-file-pin__value`).textContent.trim()).toBe("1/2");

		stage("both spent");
		await redraw(sheet, () => spendRuleUses(actor, [playboys]));
		expect(uses()).toBe("0/2");
		expect(charm().disabled, "spent").toBe(true);
		expect(charm().getAttribute("aria-label"), "says so").toContain(loc("spycraft.agent.file.spent"));
		expect(charmRow().querySelector(".spycraft-file-use"), "the name is the button: no Use button on the row").toBe(null);
		expect(actor.system.pins, "the pin stays put").toEqual([{ kind: "action", ref: wittys.ref }]);
	});

	it("pins a skill, a weapon and a stance to the rail, each doing its thing from there (M153)", async () => {
		const actor = await makeActor("agent");
		await giveItems(actor, "weapons", ["Beretta 92, 9mm P", "Glock 17, 9mm P"]);
		await giveFeats(actor, ["Vital Points Basics"]);
		await waitFor(() => actor.system.rules.some((rule) => rule.kind === "stance"), { message: "the feat's stance" });
		const sheet = await renderSheet(actor);
		await openTab(sheet, "main");
		const tab = () => find(sheet, ".tab[data-tab=main]");
		const rail = () => find(sheet, ".spycraft-file-rail");
		const railPin = (key) => rail().querySelector(`.spycraft-file-pin[data-pin="${key}"]`);
		find(rail(), ".spycraft-file-pins__empty");

		stage("a skill: dragged onto the rail, its pin there to take it off, and Trained keeps it without ranks");
		const skillRow = (key) => find(tab(), `[data-skill-row=${key}]`);
		expect(tab().querySelector(".spycraft-file-actions [data-action=togglePin], .spycraft-skills [data-action=togglePin], .spycraft-weapon-card [data-action=togglePin]"), "no pin toggle on the Field tab's rows").toBe(null);
		expect(skillRow("athletics").draggable, "a skill row can be dragged").toBe(true);
		await redraw(sheet, () => dragOntoRail(sheet, skillRow("athletics")));
		expect(actor.system.pins).toEqual([{ kind: "skill", ref: "athletics" }]);
		const railToggle = () => find(railPin("skill:athletics"), "[data-action=togglePin]");
		expect(railToggle().getAttribute("aria-pressed"), "on").toBe("true");
		expect(railToggle().getAttribute("aria-label"), "named").toContain(loc("spycraft.skills.athletics"));
		expect(getComputedStyle(railToggle()).opacity, "always shown on the rail").toBe("1");
		dragOntoRail(sheet, skillRow("athletics"));
		await pause(300);
		expect(actor.system.pins, "dropped again, it stays pinned").toEqual([{ kind: "skill", ref: "athletics" }]);
		const pills = [...tab().querySelectorAll("[data-skill-row=athletics] .spycraft-skills__pills > .spycraft-file-roll")];
		const bonus = pills.map((pill) => pill.lastChild.textContent.trim()).join("/");
		expect(find(railPin("skill:athletics"), ".spycraft-file-pin__value").textContent.trim(), "its bonus on the rail").toBe(bonus);
		find(tab(), "[data-skill-filter=trained]").click();
		const shown = [...tab().querySelectorAll(".spycraft-list__row[data-skill-row]")].filter((row) => !row.hidden).map((row) => row.dataset.skillRow);
		expect(shown, "Trained shows the pinned skill though it has no ranks").toEqual(["athletics"]);

		stage("rolled from the rail");
		let count = game.messages.size;
		fillNext({ dc: 15 });
		find(railPin("skill:athletics"), "[data-action=rollSkill]").click();
		const check = await newMessage(count, (message) => cardState(message)?.skill === "athletics", "the skill check card");
		expect(cardState(check).skill).toBe("athletics");

		stage("a weapon, dragged onto the rail, attacks from it");
		const pistol = actor.items.getName("Beretta 92, 9mm P");
		const card = find(tab(), `.spycraft-weapon-card[data-item-id="${pistol.id}"]`);
		expect(card.draggable, "a card can be dragged").toBe(true);
		await redraw(sheet, () => dragOntoRail(sheet, card));
		expect(actor.system.pins.at(-1), "pinned by the drop").toEqual({ kind: "item", ref: pistol.id });
		expect(railPin(`item:${pistol.id}`).dataset.itemId).toBe(pistol.id);
		count = game.messages.size;
		answerDialog(() => undefined);
		await click(railPin(`item:${pistol.id}`), "[data-action=rollAttack]");
		const attack = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
		expect(cardState(attack).attack.weapon.id).toBe(pistol.id);

		stage("a stance, its Actions row dragged onto the rail, taken from the rail");
		const stanceRow = () => find(tab(), ".spycraft-file-actions__item:has([data-action=featStance])");
		expect(stanceRow().draggable, "an action's row can be dragged").toBe(true);
		const ref = stanceRow().dataset.pinRef;
		await redraw(sheet, () => dragOntoRail(sheet, stanceRow()));
		const stance = () => find(railPin(`action:${ref}`), "[data-action=featStance]");
		expect(stance().dataset.ref).toBe(ref);
		await redraw(sheet, () => stance().click());
		await waitFor(() => actor.system.stance === ref, { message: "the stance taken" });
		await waitFor(() => stance().getAttribute("aria-pressed") === "true", { message: "the rail's copy on" });
		await redraw(sheet, () => stance().click());
		await waitFor(() => !actor.system.stance, { message: "the stance left" });

		stage("a deleted weapon's pin goes");
		await redraw(sheet, () => pistol.delete());
		expect(railPin(`item:${pistol.id}`), "not drawn").toBe(null);
		expect(rail().querySelectorAll(".spycraft-file-pin"), "the skill and the stance stay").toHaveLength(2);
		const glock = actor.items.getName("Glock 17, 9mm P");
		await redraw(sheet, () => dragOntoRail(sheet, find(tab(), `.spycraft-weapon-card[data-item-id="${glock.id}"]`)));
		expect(actor.system.pins.map((pin) => pin.ref), "and the next pin drops it from the agent").toEqual(["athletics", ref, glock.id]);

		stage("taken off from the rail; the rail holds 12 at most");
		await redraw(sheet, () => find(railPin("skill:athletics"), "[data-action=togglePin]").click());
		expect(actor.system.pins.some((pin) => pin.ref === "athletics"), "unpinned").toBe(false);
		const twelve = Object.keys(SKILLS).slice(0, 12).map((key) => ({ kind: "skill", ref: key }));
		await redraw(sheet, () => actor.update({ "system.pins": twelve }));
		expect(rail().querySelectorAll(".spycraft-file-pin")).toHaveLength(12);
		const thirteenth = Object.keys(SKILLS)[12];
		dragOntoRail(sheet, skillRow(thirteenth));
		await pause(300);
		expect(actor.system.pins, "no thirteenth").toHaveLength(12);

		stage("a pin not drawn now (an action shown only while a status is held) stays, until room is needed");
		const hidden = { kind: "action", ref: "feat:notHeldNow/0" };
		await redraw(sheet, () => actor.update({ "system.pins": [twelve[0], hidden] }));
		await redraw(sheet, () => dragOntoRail(sheet, skillRow(twelve[1].ref)));
		expect(actor.system.pins, "kept through a pin").toEqual([twelve[0], hidden, twelve[1]]);
		await redraw(sheet, () => actor.update({ "system.pins": [...twelve.slice(0, 11), hidden] }));
		await redraw(sheet, () => dragOntoRail(sheet, skillRow(thirteenth)));
		expect(actor.system.pins, "given up for the thirteenth").toEqual([...twelve.slice(0, 11), { kind: "skill", ref: thirteenth }]);

		stage("another agent's weapon dropped on the rail is copied here, not pinned");
		const other = await makeActor("agent");
		const [theirs] = await giveItems(other, "weapons", "Beretta 92, 9mm P");
		const pinsBefore = actor.system.pins;
		const foreign = new DataTransfer();
		foreign.setData("text/plain", JSON.stringify({ type: "Item", uuid: theirs.uuid, spycraftPin: { kind: "item", ref: theirs.id } }));
		rail().dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: foreign }));
		await waitFor(() => actor.items.getName("Beretta 92, 9mm P"), { message: "the weapon copied" });
		expect(actor.system.pins, "no pin to their item").toEqual(pinsBefore);
		expectClean(rail(), "the rail");
	});

	it("lists the class abilities, feats, origin and proficiencies on the Abilities tab, each once", async () => {
		const actor = await leveledAgent([["Soldier", 10]]);
		await giveItems(actor, "talents", "Agile");
		const [stanceFeat, ironWill] = await giveFeats(actor, ["Vital Points Basics", "Iron Will"]);
		await actor.update({ "system.proficiencies": ["handgun", "rifle"] });
		await waitFor(() => actor.system.rules.some((rule) => rule.kind === "stance"), { message: "the feat's stance" });
		const sheet = await renderSheet(actor);
		const tab = await openTab(sheet, "abilities");

		stage("every class ability once, and nothing of it left on the Career tab");
		const abilities = actor.system.classes.flatMap((cls) => cls.abilities);
		expect(abilities.length, "Soldier 10's abilities").toBeGreaterThan(5);
		const names = [...tab.querySelectorAll(".spycraft-abilities .spycraft-ability__name")].map((name) => name.textContent.trim());
		expect(names).toHaveLength(abilities.length);
		expect(new Set(names).size, "none twice").toBe(names.length);
		for (const feat of [stanceFeat, ironWill]) expect(sheet.element.querySelectorAll(`li[data-item-id="${feat.id}"]`), `${feat.name} once`).toHaveLength(1);
		const career = find(sheet, ".tab[data-tab=career]");
		expect(career.querySelector(".spycraft-feat, .spycraft-origin, [data-toggle-set='system.proficiencies'], .spycraft-ability"), "the Career tab keeps none of them").toBe(null);
		expect(tab.querySelectorAll(".spycraft-file-pills .spycraft-ops__chip"), "the two proficiencies as pills").toHaveLength(2);
		expect(find(tab, "input[data-toggle-set='system.proficiencies'][value=rifle]").checkVisibility(), "the ticks only in edit mode").toBe(false);

		stage("an ability opened stays open through a redraw");
		const fold = find(tab, "details.spycraft-ability[data-keep-open]");
		const key = fold.dataset.keepOpen;
		find(fold, "summary").click();
		await waitFor(() => fold.open, { message: "the ability opened" });
		await redraw(sheet, () => actor.update({ "system.xp": actor.system.xp + 1 }));
		expect(find(sheet, `.tab[data-tab=abilities] details[data-keep-open="${key}"]`).open, "still open").toBe(true);

		stage("a feat's stance from its own row");
		const stance = () => find(sheet, `.tab[data-tab=abilities] li[data-item-id="${stanceFeat.id}"] [data-action=featStance]`);
		const ref = stance().dataset.ref;
		await redraw(sheet, () => stance().click());
		await waitFor(() => actor.system.stance === ref, { message: "the stance taken" });
		await waitFor(() => stance().getAttribute("aria-pressed") === "true", { message: "the row's stance on" });
		await redraw(sheet, () => stance().click());
		await waitFor(() => !actor.system.stance, { message: "the stance left" });

		stage("the search hides rows and the heads it leaves empty, and outlasts a redraw");
		const search = find(sheet, ".tab[data-tab=abilities] input[data-ability-search]");
		expect(search.name, "the search never submits").toBe("");
		search.value = ironWill.name;
		search.dispatchEvent(new Event("input", { bubbles: true }));
		const shown = () => [...sheet.element.querySelectorAll(".tab[data-tab=abilities] [data-search]")].filter((row) => row.checkVisibility());
		expect(shown().map((row) => row.dataset.itemId), "only Iron Will").toEqual([ironWill.id]);
		const section = (selector) => find(sheet, `.tab[data-tab=abilities] ${selector}`).closest("section[data-search-group]");
		expect(section(".spycraft-abilities").hidden, "the class abilities' section gone").toBe(true);
		expect(section(".spycraft-file-pills").hidden, "the proficiencies' section gone").toBe(true);
		// The feats are one list, each with its tree as its note.
		expect(find(sheet, `li[data-item-id="${stanceFeat.id}"]`).hidden, "Vital Points hidden").toBe(true);
		expect(find(sheet, `li[data-item-id="${ironWill.id}"] .spycraft-file-row__tree`).textContent.trim(), "Iron Will's tree on its line").not.toBe("");
		await redraw(sheet, () => actor.update({ "system.xp": actor.system.xp + 1 }));
		expect(find(sheet, "input[data-ability-search]").value, "the search kept").toBe(ironWill.name);
		expect(shown().map((row) => row.dataset.itemId), "and applied").toEqual([ironWill.id]);
		const field = find(sheet, "input[data-ability-search]");
		field.value = "zzzz";
		field.dispatchEvent(new Event("input", { bubbles: true }));
		expect(find(sheet, ".tab[data-tab=abilities] [data-search-none]").hidden, "says nothing matches").toBe(false);

		stage("in edit mode the search finds a proficiency not held yet by its tick, and play's pills don't count");
		const proficiencies = () => find(sheet, ".tab[data-tab=abilities] .spycraft-file-ticks").closest("section[data-search-group]");
		field.value = loc("spycraft.proficiencies.shotgun");
		field.dispatchEvent(new Event("input", { bubbles: true }));
		expect(proficiencies().hidden, "nothing held matches in play").toBe(true);
		await setEditMode(sheet, true);
		expect(proficiencies().hidden, "its tick shows in edit mode").toBe(false);
		expect(shown().map((row) => row.dataset.search), "the Shotgun tick").toContain(loc("spycraft.proficiencies.shotgun").toLowerCase());
		field.value = loc("spycraft.proficiencies.handgun");
		field.dispatchEvent(new Event("input", { bubbles: true }));
		await setEditMode(sheet, false);
		expect(find(sheet, ".tab[data-tab=abilities] [data-search-none]").hidden, "the held pill matches in play").toBe(true);
		field.value = "zzzz";
		field.dispatchEvent(new Event("input", { bubbles: true }));
		await setEditMode(sheet, true);
		expect(find(sheet, ".tab[data-tab=abilities] [data-search-none]").hidden, "nothing matches in edit mode either").toBe(false);
		await setEditMode(sheet, false);
		field.value = "";
		field.dispatchEvent(new Event("input", { bubbles: true }));
		expect(shown().length, "everything back").toBeGreaterThan(abilities.length + 2);

		stage("With an action shows only the rows with a stance or action, without a redraw, and outlasts one");
		const filter = (key) => find(sheet, `.tab[data-tab=abilities] [data-ability-filter=${key}]`);
		const marker = find(sheet, ".tab[data-tab=abilities] .spycraft-file-cols");
		filter("actions").click();
		expect(filter("actions").getAttribute("aria-pressed")).toBe("true");
		expect(find(sheet, ".tab[data-tab=abilities] .spycraft-file-cols"), "no redraw").toBe(marker);
		const acting = () => shown().filter((row) => row.matches("li"));
		expect(acting().length, "some rows act").toBeGreaterThan(0);
		expect(acting().every((row) => row.dataset.hasAction === "true"), "only those that act").toBe(true);
		expect(acting().map((row) => row.dataset.itemId), "the stance feat").toContain(stanceFeat.id);
		expect(find(sheet, `li[data-item-id="${ironWill.id}"]`).hidden, "Iron Will gives none").toBe(true);
		expect(proficiencies().hidden, "the proficiencies go").toBe(true);
		await redraw(sheet, () => actor.update({ "system.xp": actor.system.xp + 1 }));
		expect(filter("actions").getAttribute("aria-pressed"), "kept").toBe("true");
		expect(find(sheet, `li[data-item-id="${ironWill.id}"]`).hidden, "and applied").toBe(true);
		filter("all").click();
		expect(find(sheet, `li[data-item-id="${ironWill.id}"]`).hidden, "All shows it again").toBe(false);
		expectClean(find(sheet, ".tab[data-tab=abilities]"), "the Abilities tab");
	});

	it("starts a new agent's Abilities tab empty, with edit mode's drop hints", async () => {
		const actor = await makeActor("agent");
		const sheet = await renderSheet(actor);
		const tab = await openTab(sheet, "abilities");
		expect(find(tab, ".spycraft-file-abilities__empty").checkVisibility(), "the empty line").toBe(true);
		expect([...tab.querySelectorAll(".spycraft-file-section")].filter((section) => section.checkVisibility()), "no empty sections in play").toHaveLength(0);
		await setEditMode(sheet, true);
		expect(find(tab, ".spycraft-file-origins .spycraft-hint").checkVisibility(), "where to drop a Talent").toBe(true);
		expect(find(tab, "input[data-toggle-set='system.proficiencies']").checkVisibility(), "the ticks").toBe(true);
		await setEditMode(sheet, false);
	});

	it("lists the vehicles and their weapons apart from the agent's own, on the Gear tab", async () => {
		const actor = await makeActor("agent");
		const [car] = await giveItems(actor, "vehicles", "Car, compact");
		// A vehicle weapon on one of the car's spots: a pistol has no firmpoint to go on (p295–296).
		const [gun] = await giveItems(actor, "upgrades", "Machine gun, general purpose");
		await gun.update({ "system.installedIn": car.id });
		const [mount] = await actor.createEmbeddedDocuments("Item", [{ name: "Smoke mount", type: "weapon", system: { category: "vehicle" } }]);
		const sheet = await renderSheet(actor);
		const tab = await openTab(sheet, "gear");
		// The car is a gear row, its numbers from Size to Range/Fuel on the line under it (p502).
		const carRow = find(tab, `.spycraft-file-gear-row[data-item-id="${car.id}"]`);
		const facts = find(carRow, ".spycraft-file-gear-row__notes").textContent;
		for (const head of ["spycraft.gearColumns.size", "spycraft.agent.file.vehicleSpec.speed", "spycraft.gearColumns.rangeFuel"]) expect(facts, head).toContain(loc(head));
		expect(tab.querySelector(".spycraft-vehicle-list"), "no vehicle table").toBe(null);
		const weapons = find(tab, ".spycraft-weapons--vehicle");
		find(weapons, `.spycraft-weapon-card[data-item-id="${gun.id}"] [data-action=rollAttack]`);
		find(weapons, `.spycraft-weapon-card[data-item-id="${gun.id}"] input[data-item-field='system.shots']`);
		expect(gun.system.installedIn, "the gun on one of the car's spots").toBe(car.id);
		expect(find(weapons, `.spycraft-weapon-card[data-item-id="${mount.id}"]`).textContent, "the loose weapon marked").toContain(loc("spycraft.agent.notInstalled"));
		const field = find(sheet, ".tab[data-tab=main]");
		expect(field.querySelector(`[data-item-id="${gun.id}"], [data-item-id="${mount.id}"], .spycraft-vehicle-list`), "no vehicle or its weapons on the Field tab").toBe(null);
		expectClean(tab, "the Gear tab with vehicles");
	});

	it("shows each Possession's numbers and what bought it on the Wealth tab", async () => {
		const actor = await makeActor("agent");
		const [pistol] = await giveItems(actor, "weapons", "Beretta 92, 9mm P");
		const [car] = await giveItems(actor, "vehicles", "Car, compact");
		await pistol.update({ "system.pick.source": "possession" });
		await car.update({ "system.pick.source": "lifestyle" });
		const sheet = await renderSheet(actor);
		const tab = await openTab(sheet, "wealth");
		const row = (item) => find(tab, `.spycraft-file-possession[data-item-id="${item.id}"]`);
		// Under each name, its details as the Gear list has them: a weapon's line, a vehicle's spec, label before value (p218).
		const gearLine = find(sheet, `.tab[data-tab=gear] .spycraft-file-gear-row[data-item-id="${pistol.id}"]`).textContent;
		const pistolLine = find(row(pistol), ".spycraft-file-possession__facts").textContent;
		expect(pistolLine, "the pistol's damage").toContain(String(pistol.system.damageText ?? pistol.system.damage));
		expect(gearLine, "as on the Gear list").toContain(pistolLine.split(" · ")[0]);
		const spec = [...row(car).querySelectorAll(".spycraft-file-possession__fact--pair")].map((fact) => fact.textContent.trim());
		expect(spec.some((fact) => fact.startsWith(loc("spycraft.gearColumns.size"))), `the car's Size (${spec})`).toBe(true);
		// Which of Possessions or Lifestyle bought each, to read against the picks in the head.
		expect(find(row(pistol), ".spycraft-ops__chip").textContent.trim()).toBe(loc("spycraft.pickSources.possession"));
		expect(find(row(car), ".spycraft-ops__chip").textContent.trim()).toBe(loc("spycraft.pickSources.lifestyle"));
		expectClean(tab, "the Wealth tab's Possessions");
	});

	it("lays out the Gear tab: the checks and the load first, the rest closed until opened, a row's carried button", async () => {
		const actor = await makeActor("agent");
		const [pistol] = await giveItems(actor, "weapons", "Beretta 92, 9mm P");
		const [vest] = await giveItems(actor, "armor", "Tactical vest");
		const [kit] = await giveItems(actor, "gear", "Appraisal Kit II");
		await pistol.update({ "system.pick.source": "mission" });
		await kit.update({ "system.pick.source": "possession" });
		const sheet = await renderSheet(actor);
		const tab = await openTab(sheet, "gear");
		const toggle = () => find(sheet, ".window-header .spycraft-edit-toggle input");
		// The Request and Gear checks over the tab are the first on it, and the load carried is a meter to a Light load's top.
		const top = find(tab, ".spycraft-file-gear__top");
		for (const action of ["requestCheck", "gearCheck"]) {
			expect(find(sheet, `.tab[data-tab=gear] [data-action=${action}]`).closest(".spycraft-file-gear__top"), `${action} over the tab`).toBe(top);
		}
		// The load: a bar to the heavy limit, its three zones, and a marker at the weight (Table 4.3, p220).
		const load = find(top, ".spycraft-file-gear__load");
		const { carrying } = actor.system.loadout;
		expect(load.getAttribute("role")).toBe("meter");
		expect(Number(load.getAttribute("aria-valuenow")), "the weight carried").toBe(carrying.weight);
		expect(Number(load.getAttribute("aria-valuemax")), "the heavy limit").toBe(carrying.capacity.heavy);
		expect(load.querySelectorAll(".spycraft-file-gear__load-zone"), "light, medium and heavy").toHaveLength(3);
		expect(find(load, ".spycraft-file-gear__load-ticks").textContent, "the limits").toContain(String(carrying.capacity.medium));

		stage("one list, filtered to the mission's gear without a redraw, and the filter outlasts one");
		const gearRow = (item) => find(sheet, `.tab[data-tab=gear] .spycraft-file-gear-row[data-item-id="${item.id}"]`);
		// Gear with no source yet sits with the mission's, as on the record sheet's Mission Gear lines (p502).
		expect(gearRow(pistol).dataset.scope, "the mission's gear").toBe("mission");
		expect(gearRow(vest).dataset.scope, "no source yet: with the mission's").toBe("mission");
		expect(gearRow(kit).dataset.scope, "a Possession: owned").toBe("owned");
		const filter = (key) => find(sheet, `.tab[data-tab=gear] [data-gear-filter=${key}]`);
		expect(filter("mission").getAttribute("aria-pressed"), "on this mission, while there's mission gear").toBe("true");
		expect(gearRow(kit).hidden, "the kit hidden").toBe(true);
		const list = find(tab, ".spycraft-file-gear__list");
		filter("owned").click();
		expect(find(tab, ".spycraft-file-gear__list"), "no redraw").toBe(list);
		expect([gearRow(pistol).hidden, gearRow(kit).hidden], "the kit alone").toEqual([true, false]);
		// Each kind under its own head, a head the filter leaves empty hidden with its rows.
		const kinds = () => [...find(sheet, ".tab[data-tab=gear]").querySelectorAll(".spycraft-file-gear__list > [data-gear-group]")].filter((head) => !head.hidden).map((head) => head.dataset.gearGroup);
		expect(kinds(), "the kit's kind alone").toEqual([kit.type]);
		await redraw(sheet, () => actor.update({ "system.xp": actor.system.xp + 1 }));
		expect(filter("owned").getAttribute("aria-pressed"), "kept").toBe("true");
		expect([gearRow(pistol).hidden, gearRow(kit).hidden], "and applied").toEqual([true, false]);
		filter("all").click();
		expect([gearRow(pistol).hidden, gearRow(kit).hidden], "both").toEqual([false, false]);
		expect(kinds(), "the kinds in order").toEqual(["weapon", "armor", kit.type]);
		// A weapon and armor keep their line of words; only a vehicle has a spec line under it.
		expect(find(gearRow(pistol), ".spycraft-file-gear-row__info").textContent, "the weapon's damage on its line").toContain(String(pistol.system.damageText ?? pistol.system.damage));
		expect(find(sheet, ".tab[data-tab=gear]").querySelector(".spycraft-file-gear-row__notes"), "no spec line without a vehicle").toBe(null);

		stage("closed until opened, and kept open through a redraw");
		const folds = [...tab.querySelectorAll("details.spycraft-file-fold")];
		expect(folds.map((fold) => fold.dataset.keepOpen)).toEqual(["gear:common", "gear:reserve", "gear:picks", "gear:possessions", "gear:capacity"]);
		expect(folds.filter((fold) => fold.open), "every one closed").toHaveLength(0);
		const reserve = () => find(sheet, "details[data-keep-open='gear:reserve']");
		find(reserve(), "summary").click();
		await waitFor(() => reserve().open, { message: "the Reserve opened" });
		await redraw(sheet, () => actor.update({ "system.xp": actor.system.xp + 1 }));
		expect(reserve().open, "still open").toBe(true);

		stage("every category's Reserve field is in the form, in play and in edit mode; play draws only those with a pick");
		const categories = actor.system.loadout.picks.categories.map((category) => category.key);
		const reserveFields = () => categories.map((key) => sheet.element.querySelector(`.tab[data-tab=gear] input[name='system.gear.reserve.picks.${key}']`));
		expect(reserveFields().every(Boolean), "every field in play").toBe(true);
		expect(reserveFields().some((field) => !field.checkVisibility()), "the empty ones not drawn in play").toBe(true);

		stage("a row's carried button in play; no menu, and the source dropdown and Delete only in edit mode");
		const row = () => find(sheet, `.spycraft-inventory [data-item-id="${vest.id}"]`);
		const carry = (item) => find(gearRow(item), "[data-action=cycleCarry]");
		expect(find(row(), "select[data-item-field='system.pick.source']").checkVisibility(), "no source dropdown in play").toBe(false);
		expect(row().querySelector("[data-gear-menu]"), "no menu").toBe(null);
		// Armor added to an agent starts worn; anything else starts carried.
		expect(actor.items.get(vest.id).system.worn, "the vest worn as it came").toBe(true);
		expect([carry(vest).dataset.carry, carry(pistol).dataset.carry], "worn and carried").toEqual(["worn", "carried"]);
		expect(carry(vest).checkVisibility(), "the carried button in play").toBe(true);
		change(toggle(), true);
		await waitFor(() => sheet.element.classList.contains("spycraft-editing"), { message: "edit mode" });
		expect(reserveFields().every(Boolean) && reserveFields().every((field) => field.checkVisibility()), "every field drawn in edit mode").toBe(true);
		expect(find(sheet, ".tab[data-tab=gear] [data-action=createItem][data-type=armor]"), "Add gear's kinds").toBeTruthy();
		expect(find(row(), "select[data-item-field='system.pick.source']").checkVisibility(), "the source dropdown").toBe(true);
		expect(find(row(), "[data-action=deleteItem]").checkVisibility(), "Delete").toBe(true);
		expect(carry(vest).checkVisibility(), "the carried button in edit mode").toBe(true);

		stage("edit mode's dropdown says where it came from");
		await redraw(sheet, () => change(find(row(), "select[data-item-field='system.pick.source']"), "possession"));
		await waitFor(() => actor.items.get(vest.id).system.pick.source === "possession", { message: "a Possession now" });
		expect(row().dataset.source).toBe("possession");
		change(toggle(), false);
		await waitFor(() => !sheet.element.classList.contains("spycraft-editing"), { message: "play" });

		stage("a tap steps the armor worn, left behind, carried, worn; the pistol carried, left behind, carried");
		const vestAt = () => ({ carried: actor.items.get(vest.id).system.carried, worn: actor.items.get(vest.id).system.worn });
		await redraw(sheet, () => carry(vest).click());
		expect(vestAt(), "left behind").toEqual({ carried: false, worn: false });
		expect(carry(vest).dataset.carry).toBe("leftBehind");
		await redraw(sheet, () => carry(vest).click());
		expect(vestAt(), "carried").toEqual({ carried: true, worn: false });
		await redraw(sheet, () => carry(vest).click());
		expect(vestAt(), "worn again").toEqual({ carried: true, worn: true });
		await redraw(sheet, () => carry(pistol).click());
		expect(actor.items.get(pistol.id).system.carried, "the pistol left behind").toBe(false);
		await redraw(sheet, () => carry(pistol).click());
		expect(actor.items.get(pistol.id).system.carried, "and carried").toBe(true);

		stage("a second suit of armor starts carried, not worn, while one is worn");
		const [spare] = await giveItems(actor, "armor", "Tactical vest");
		expect(actor.items.get(spare.id).system.worn, "the spare not worn").toBe(false);
		expect(actor.items.get(spare.id).system.carried, "but carried").toBe(true);
		await spare.delete();

		stage("the Career tab's focuses, in edit mode only");
		const career = await openTab(sheet, "career");
		const focuses = find(career, ".spycraft-file-career__focuses");
		expect(focuses.checkVisibility(), "not in play").toBe(false);
		change(toggle(), true);
		expect(focuses.checkVisibility(), "in edit mode").toBe(true);
		change(toggle(), false);
		expectClean(tab, "the Gear tab");
	});

	it("leaves out the record sheet's blank slots", async () => {
		const actor = await makeActor("agent");
		const sheet = await renderSheet(actor);
		const main = await openTab(sheet, "main");
		// The Field tab draws no placeholders: the unarmed attack alone, no armor line, no Actions.
		expect(main.querySelectorAll(".spycraft-weapon-card"), "the unarmed attack alone").toHaveLength(1);
		expect(main.querySelector(".spycraft-armor-line, .spycraft-file-actions, .spycraft-placeholder"), "nothing drawn empty").toBe(null);
		const dossier = await openTab(sheet, "dossier");
		expect(dossier.textContent).toContain(loc("spycraft.agent.noSubplots"));
		expect(dossier.textContent).toContain(loc("spycraft.agent.noContacts"));

		stage("a Subplot and a contact");
		await redraw(sheet, () => actor.createEmbeddedDocuments("Item", [
			{ name: "Smoke double", type: "subplot", system: { kind: "amnesia" } },
			{ name: "Smoke fixer", type: "contact", system: { people: [{ kind: "consultant", grade: "acquaintance", name: "Doc", skill: "analysis" }] } }
		]));
		const tab = find(sheet, ".tab[data-tab=dossier]");
		expect(tab.querySelectorAll(".spycraft-subplots [data-item-id]"), "the one Subplot").toHaveLength(1);
		expect(tab.querySelectorAll(".spycraft-contact-entry"), "the one contact").toHaveLength(1);
		// Only the people the contact has introduced, not a row for every grade.
		expect(tab.querySelectorAll(".spycraft-contact__person")).toHaveLength(1);
		expect(tab.querySelector(".spycraft-subplots__item--blank, .spycraft-contact--blank, .spycraft-contact__unreached"), "nothing drawn blank").toBe(null);
		expectClean(tab, "the Dossier");
	});


	// The agent file (docs/plans/m148-m154-agent-file.md, M149): its window, file card, meters and dice tray.
	it("opens as the agent file in this browser's look, and turns when the look changes", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const sheet = await renderSheet(actor);
		const classes = () => sheet.element.classList;
		try {
			for (const name of ["spycraft-agent-modern", "spycraft-ops", "themed", "theme-light", "spycraft-ops--paper"]) expect(classes().contains(name), name).toBe(true);
			expect(classes().contains("theme-dark"), "not the terminal").toBe(false);
			expect(sheet.element.dataset.opsMotion, "its motion marked").toMatch(/^(full|reduced|off)$/);
			expect(sheet.element.querySelector(":scope > .window-content > .spycraft-file-rail"), "the rail").toBeTruthy();
			expect(classes().contains("spycraft-file--field"), "the Field tab open").toBe(true);
			expectClean(sheet.element, "the paper file");

			stage("the terminal");
			await setSetting("agentFileTheme", "terminal");
			await waitFor(() => classes().contains("theme-dark") && !classes().contains("spycraft-ops--paper") && !classes().contains("theme-light"),
				{ message: "the open sheet turned to the terminal" });
			expectClean(sheet.element, "the terminal");
			await sheet.close({ animate: false });
			const reopened = await renderSheet(actor);
			expect(reopened.element.classList.contains("theme-dark") && !reopened.element.classList.contains("spycraft-ops--paper"), "opened again in the terminal").toBe(true);

			stage("another tab shrinks the card");
			const railTop = () => Math.round(reopened.element.querySelector("nav.spycraft-tab-rail").getBoundingClientRect().top);
			const onField = railTop();
			await openTab(reopened, "gear");
			expect(reopened.element.classList.contains("spycraft-file--field"), "off the Field tab").toBe(false);

			stage("the tab rail stays put, at the one-line card's foot");
			const cardFoot = reopened.element.querySelector(".spycraft-file-card").getBoundingClientRect().bottom;
			expect(Math.abs(railTop() - cardFoot) <= 1, `the rail (${railTop()}) at the card's foot (${cardFoot})`).toBe(true);
			for (const tab of ["abilities", "dossier", "main"]) {
				await openTab(reopened, tab);
				expect(railTop(), `the rail on the ${tab} tab where it stood on the Field tab`).toBe(onField);
			}
			await setEditMode(reopened, true);
			await openTab(reopened, "career");
			expect(railTop(), "the rail in edit mode where it stood in play").toBe(onField);
			await setEditMode(reopened, false);
		} finally {
			await setSetting("agentFileTheme", "paper");
		}
	});

	it("names the agent on the file card by code name, and stamps their state", async () => {
		const actor = await leveledAgent([["Soldier", 1]]);
		const sheet = await renderSheet(actor);
		const code = () => find(sheet, ".spycraft-file-card__code").textContent.trim();
		const stamp = () => find(sheet, ".spycraft-file-card__stamp").textContent.trim();
		expect(code(), "no code name: the name").toBe(actor.name);
		expect(sheet.element.querySelector(".spycraft-file-card__stamp"), "no stamp for an agent in good standing").toBe(null);
		await redraw(sheet, () => actor.update({ "system.details.codeName": "Kestrel" }));
		await waitFor(() => code() === "Kestrel", { message: "the code name on the card" });
		expect(find(sheet, ".spycraft-file-card__name").textContent.trim(), "the name under it").toBe(actor.name);
		find(sheet, ".spycraft-file-card input[name='system.details.codeName']");
		find(sheet, ".spycraft-file-card input[name=name]");
		await redraw(sheet, () => actor.update(actor.system.healthUpdate("wounds", 0)));
		expect(stamp(), "at 0 wounds").toBe(loc("spycraft.agent.file.stamp.critical"));
	});

	it("stops the rail's vitality at 0, takes the rest off wounds, and fatigues the agent (p333; F-021)", async () => {
		const actor = await leveledAgent([["Soldier", 2]]);
		const sheet = await renderSheet(actor);
		const max = actor.system.vitality.max;
		const wounds = actor.system.wounds.max;
		await redraw(sheet, () => change(find(sheet, ".spycraft-file-rail [name='system.vitality.value']"), `-${max + 4}`));
		expect(actor.system.vitality.value, "vitality at 0").toBe(0);
		expect(actor.system.wounds.value, "the 4 past it off wounds").toBe(wounds - 4);
		await waitFor(() => actor.statuses.has("fatigued"), { message: "fatigued with no vitality left" });
		await redraw(sheet, () => change(find(sheet, ".spycraft-file-rail [name='system.vitality.value']"), "=-3"));
		expect(actor.system.vitality.value, "still 0").toBe(0);
		expect(actor.system.wounds.value, "3 more off wounds").toBe(wounds - 7);
	});

	it("takes +5 and -7 in the rail's meters, and spends action dice from the tray", async () => {
		const actor = await leveledAgent([["Soldier", 2]]);
		const sheet = await renderSheet(actor);
		const max = actor.system.vitality.max;
		const meter = (name) => find(sheet, `.spycraft-file-rail [name='${name}']`).closest("[role=meter]");
		await redraw(sheet, () => change(find(sheet, ".spycraft-file-rail [name='system.vitality.value']"), "-7"));
		expect(actor.system.vitality.value, "7 off").toBe(max - 7);
		expect(meter("system.vitality.value").getAttribute("aria-valuenow"), "the meter follows").toBe(String(max - 7));
		await redraw(sheet, () => change(find(sheet, ".spycraft-file-rail [name='system.vitality.value']"), "+5"));
		expect(actor.system.vitality.value, "5 back").toBe(max - 2);
		await redraw(sheet, () => change(find(sheet, ".spycraft-file-rail [name='system.stress']"), "+3"));
		expect(actor.system.stress, "stress up 3").toBe(3);
		await redraw(sheet, () => change(find(sheet, ".spycraft-file-rail [name='system.stress']"), "-9"));
		expect(actor.system.stress, "never under 0").toBe(0);
		// At 0 already, "-3" saves nothing and so redraws nothing: the field says 0 at once.
		const subdual = find(sheet, ".spycraft-file-rail [name='system.subdual']");
		change(subdual, "-3");
		await pause(300);
		expect(actor.system.subdual, "subdual still 0").toBe(0);
		expect(subdual.value, "the field shows it").toBe("0");
		await redraw(sheet, () => change(find(sheet, ".spycraft-file-rail [name='system.wounds.value']"), "=-3"));
		expect(actor.system.wounds.value, "wounds set below 0").toBe(-3);

		stage("the dice tray");
		await redraw(sheet, () => actor.update({ "system.actionDice.value": 2 }));
		const dice = [...sheet.element.querySelectorAll(".spycraft-dice-tray__die")];
		expect(dice.length, "a die for each, starting or held").toBe(Math.max(2, actor.system.actionDice.count));
		expect(sheet.element.querySelectorAll(".spycraft-dice-tray__die--lit").length, "2 lit").toBe(2);
		// Each die drawn in its own shape: a d4's three corners, a d6's rounded square.
		const outline = dice[0].querySelector("path")?.getAttribute("d") ?? "";
		const corners = { 4: 3, 8: 4, 10: 4, 12: 5 }[actor.system.actionDice.die];
		if (corners) expect(outline.match(/\d+(?:\.\d+)? \d+(?:\.\d+)?|[HV][\d.]+/g)?.length, `a d${actor.system.actionDice.die}'s corners`).toBe(corners);
		else expect(outline.includes("a3 3"), "a d6's rounded square").toBe(true);
		let title = "";
		answerDialog((dialog) => {
			title = dialog.title;
		});
		await click(sheet, ".spycraft-dice-tray [data-action=healVitality]");
		await waitFor(() => title, { message: "the healing dialog" });
		expect(title, "the menu's old dialog").toBe(loc("spycraft.dice.heal"));
	});

	it("the agent sheets' title-bar menu holds only core's entries, and the sheet holds ours (M190)", async () => {
		const ours = ["turnPanel", "healVitality", "healWounds", "boostDefense", "findImprovised", "drainLevel", "recoverLevel", "rest", "strategies"];
		const actor = await agent();
		await actor.update({ "system.drained": 1 });
		expect(actor.system.drained, "a level drained").toBe(1);
		const actions = (sheet, selector) => [...sheet.element.querySelectorAll(`${selector} [data-action]`)].map((button) => button.dataset.action);
		for (const sheetClass of Object.keys(CONFIG.Actor.sheetClasses.agent)) {
			const name = sheetClass.split(".").pop();
			await actor.update({ "flags.core.sheetClass": sheetClass });
			const sheet = await renderSheet(actor);
			const menu = [...sheet._headerControlButtons()].map((control) => control.action);
			expect(ours.filter((action) => menu.includes(action)), `${name}: none of ours in the menu`).toEqual([]);
			if (/classic/i.test(sheetClass)) {
				expect(actions(sheet, ".spycraft-record__tools"), `${name}: the record's tools`)
					.toEqual(["healVitality", "healWounds", "boostDefense", "findImprovised", "rest", "strategies"]);
			} else {
				expect(actions(sheet, ".spycraft-file-tools"), `${name}: the Field tab's tools`).toEqual(["findImprovised", "rest", "strategies"]);
				expect(actions(sheet, ".spycraft-dice-tray__spend"), `${name}: the rail's dice spends`).toEqual(["healVitality", "healWounds", "boostDefense"]);
			}
			await sheet.close({ animate: false });
		}
		await actor.unsetFlag("core", "sheetClass");
	});

	it("a player sees no GC tools on an agent sheet, and an observer only Strategies (M190)", async () => {
		if (typeof window.smokePlayer !== "function") return;
		const { PLAYER_ID, asPlayer } = await import("./player.js");
		const actor = await agent();
		await actor.update({ "system.drained": 1 });
		await giveItems(actor, "weapons", "Beretta 92, 9mm P");
		const look = (id) => asPlayer(async (actorId) => {
			const { renderSheet: render, waitFor: wait } = await import(`/systems/${game.system.id}/tests/foundry/dom.js`);
			const sheet = await render(game.actors.get(actorId));
			const buttons = [...sheet.element.querySelectorAll(":is(.spycraft-record__tools, .spycraft-file-tools, .spycraft-dice-tray__spend) [data-action]")];
			const seen = { actions: buttons.map((button) => button.dataset.action), enabled: buttons.filter((button) => !button.disabled).map((button) => button.dataset.action) };
			// An item's name opens it to read, whoever sees the sheet.
			const item = game.actors.get(actorId).items.find((entry) => entry.type === "weapon");
			sheet.element.querySelector(`[data-item-id="${item.id}"] [data-action=viewItem]`).click();
			seen.read = Boolean(await wait(() => item.sheet.rendered && item.sheet.element.querySelector(".spycraft-item-read"), { message: "the weapon to read" }));
			await item.sheet.close({ animate: false });
			await sheet.close({ animate: false });
			return seen;
		}, id);
		const { OWNER, OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
		for (const [level, expected] of [[OWNER, ["healVitality", "healWounds", "boostDefense", "findImprovised", "rest", "strategies"]], [OBSERVER, ["strategies"]]]) {
			await actor.update({ [`ownership.${PLAYER_ID}`]: level });
			await waitFor(() => asPlayer((id) => game.actors.get(id)?.testUserPermission(game.user, "OBSERVER") ?? false, actor.id), { message: "the player to see the agent" });
			const seen = await look(actor.id);
			expect([...seen.actions].sort(), `level ${level}: the tools`).toEqual([...expected].sort());
			expect([...seen.enabled].sort(), `level ${level}: all enabled`).toEqual([...expected].sort());
			expect(seen.read, `level ${level}: an item's name opens it`).toBe(true);
		}
	});

	it("a player rolls a level's vitality once; rolling again or typing it is the GC's (p61; F-019)", async () => {
		const { asPlayer, givePlayer } = await import("./player.js");
		const actor = await agent();
		const [soldier] = await giveItems(actor, "classes", "Soldier");
		await actor.update({ "system.advancement": [{ class: soldier.id, vitality: 0, attribute: "" }, { class: soldier.id, vitality: 0, attribute: "" }] });
		await givePlayer(actor);
		const press = (id) => asPlayer(async (actorId) => {
			const { renderSheet: render, waitFor: wait } = await import(`/systems/${game.system.id}/tests/foundry/dom.js`);
			const sheet = await render(game.actors.get(actorId));
			sheet.changeTab("career", "primary");
			await wait(() => sheet.element.querySelector(".tab[data-tab=career].active"), { message: "the Career tab" });
			const seen = {
				button: Boolean(sheet.element.querySelector("[data-action=rollVitality][data-index='1']")),
				field: Boolean(sheet.element.querySelector("input[type=number][name='system.advancement.1.vitality']"))
			};
			sheet.element.querySelector("[data-action=rollVitality][data-index='1']")?.click();
			await sheet.close({ animate: false });
			return seen;
		}, id);
		const first = await press(actor.id);
		expect(first.button, "a roll not made yet is offered").toBe(true);
		expect(first.field, "no number field for a player").toBe(false);
		await waitFor(() => actor.system._source.advancement[1].vitality > 0, { message: "Level 2 rolled" });
		const rolled = actor.system._source.advancement[1].vitality;
		const again = await press(actor.id);
		expect(again.button, "no second roll for the player").toBe(false);
		expect(actor.system._source.advancement[1].vitality, "the roll stands").toBe(rolled);
		// The GC still may.
		const sheet = await renderSheet(actor);
		await openTab(sheet, "career");
		expect(sheet.element.querySelector("[data-action=rollVitality][data-index='1']"), "the GC's re-roll").toBeTruthy();
		expect(sheet.element.querySelector("input[type=number][name='system.advancement.1.vitality']"), "the GC's field").toBeTruthy();
	});

	it("at Limited ownership another player sees the agent's name, picture and looks, not the file (F-023)", async () => {
		const { PLAYER_ID, asPlayer } = await import("./player.js");
		const actor = await agent();
		await actor.update({ "system.details.hair": "Auburn" });
		const { LIMITED, OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
		const look = (id) => asPlayer(async (actorId) => {
			const { renderSheet: render } = await import(`/systems/${game.system.id}/tests/foundry/dom.js`);
			const sheet = await render(game.actors.get(actorId));
			const seen = {
				limited: Boolean(sheet.element.querySelector(".spycraft-limited-view")),
				text: sheet.element.querySelector(".window-content")?.innerText ?? "",
				tabs: sheet.element.querySelectorAll(".tab[data-tab]").length,
				warnings: sheet.element.querySelectorAll(".spycraft-warnings li").length
			};
			await sheet.close({ animate: false });
			return seen;
		}, id);
		await actor.update({ [`ownership.${PLAYER_ID}`]: LIMITED });
		await waitFor(() => asPlayer((id) => game.actors.get(id)?.testUserPermission(game.user, "LIMITED") ?? false, actor.id), { message: "the player to see the agent" });
		const limited = await look(actor.id);
		expect(limited.limited, "the Limited view").toBe(true);
		expect(limited.tabs, "no tabs").toBe(0);
		expect(limited.warnings, "no warnings banner").toBe(0);
		expect(limited.text).toContain(actor.name);
		expect(limited.text).toContain("Auburn");
		await actor.update({ [`ownership.${PLAYER_ID}`]: OBSERVER });
		await waitFor(() => asPlayer((id) => game.actors.get(id)?.testUserPermission(game.user, "OBSERVER") ?? false, actor.id), { message: "the player to observe the agent" });
		const observed = await look(actor.id);
		expect(observed.limited, "Observer sees the file").toBe(false);
		expect(observed.tabs).toBeGreaterThan(0);
	});
});
