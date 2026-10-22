/**
 * The character builder (milestone M10, phases 2–4): Chapter 1's steps for a new agent at Level 0 or 1,
 * driven through the window's own controls, and Finish writing the build to the agent; then level mode,
 * gaining one Career Level at a time from the Career tab.
 */
import { answerDialog, describe, dialogLog, expect, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { BUILDING, builderWindow, change, click, fillNext, find, redraw, setSetting, setting, sheetOn } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";
import { AgentBuilder, DRAFT_FLAG, LEVEL_DRAFT_FLAG, windowId } from "../../module/apps/AgentBuilder.js";
import { CREATION_STEPS } from "../../module/rules/creation.js";
import { SETTINGS } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/** Bought scores that cost 34 of the 36 points (Table 1.1). */
const BUY = { str: 14, dex: 14, con: 14, int: 12, wis: 12, cha: 10 };

/** Open a new agent's builder from its sheet's Build button. */
async function openBuilder(actor) {
	const sheet = await renderSheet(actor);
	await click(sheet, "[data-action=openBuilder]");
	return { sheet, builder: await builderOf(actor) };
}

/** An agent's open builder, once drawn. The first one reads the compendiums, which is slow on a busy machine. */
const builderOf = (actor) => builderWindow(windowId(actor));

/** Show one of the builder's steps. */
async function goTo(builder, step) {
	await redraw(builder, () => click(builder, `[data-action=goStep][data-step="${step}"]`));
	expect(builder.step).toBe(step);
}

/** Make an open choice on each origin grant that has one. */
async function chooseGrants(builder) {
	for (;;) {
		const select = [...builder.element.querySelectorAll("select[name$='.choice']")].find((entry) => !entry.value);
		if (!select) return;
		const option = [...select.options].find((entry) => entry.value);
		await redraw(builder, () => change(select, option.value));
	}
}

/** Take a Talent or Specialty from the Origin step's rows. */
async function chooseOrigin(builder, type, name) {
	const button = builder.element.querySelector(`[data-name="${name}"] [data-action=chooseOrigin][data-type=${type}]`);
	expect(button, `the ${name} row`).toBeTruthy();
	await redraw(builder, () => button.click());
}

/** Take a base class from the Class step's cards. */
async function chooseClass(builder, name) {
	const card = [...builder.element.querySelectorAll(".spycraft-builder__card")].find((entry) => entry.querySelector("a")?.textContent.trim() === name);
	expect(card, `the ${name} card`).toBeTruthy();
	await redraw(builder, () => card.querySelector("[data-action=chooseClass]").click());
}

/** The build's blocking issue keys, from creationSteps. */
const blockingKeys = (builder) => Object.values(builder.creationStatus().steps).flatMap((step) => step.issues)
	.filter((issue) => issue.blocking).map((issue) => issue.key);

describe("builder", () => {
	it("is offered on a new agent's sheet, and not once it has a class", async () => {
		const actor = await makeActor("agent");
		expect(AgentBuilder.isBlank(actor)).toBe(true);
		const { sheet, builder } = await openBuilder(actor);
		expect(builder.step).toBe("concept");
		await builder.close();
		await redraw(sheet, () => giveItems(actor, "classes", "Soldier"));
		expect(AgentBuilder.isBlank(actor)).toBe(false);
		expect(sheet.element.querySelector("[data-action=openBuilder]")).toBe(null);
	}, BUILDING);

	it("shows every step without broken text", async () => {
		const actor = await makeActor("agent");
		const { builder } = await openBuilder(actor);
		for (const step of CREATION_STEPS) {
			await goTo(builder, step);
			expectClean(builder.element, `the ${step} step`);
		}
	}, BUILDING);

	it("builds a Level 1 agent and finishes it", async () => {
		const actor = await makeActor("agent");
		const { sheet, builder } = await openBuilder(actor);

		// Step 0: the name.
		await redraw(builder, () => change(find(builder, "[name=name]"), "Smoke Recruit"));
		expect(blockingKeys(builder)).not.toContain("spycraft.builder.issues.nameMissing");

		// Step 1: the point buy.
		await goTo(builder, "attributes");
		for (const [key, score] of Object.entries(BUY)) {
			await redraw(builder, () => change(find(builder, `[name="system.attributes.${key}.base"]`), score));
		}
		expect(builder.preview.system.pointBuy.spent).toBe(34);
		// A score past 18 can't be typed.
		await redraw(builder, () => change(find(builder, "[name='system.attributes.cha.base']"), 25));
		expect(builder.draft.system.attributes.cha.base).toBe(18);
		await redraw(builder, () => change(find(builder, "[name='system.attributes.cha.base']"), 10));

		// Step 2: the origin.
		await goTo(builder, "origin");
		await chooseOrigin(builder, "talent", "Brainy");
		await chooseOrigin(builder, "specialty", "Soldier of Fortune");
		// A chosen half can be put back.
		await redraw(builder, () => find(builder, "[data-name='Soldier of Fortune'] [data-action=removeItem]").click());
		expect(builder.draft.items.some((item) => item.type === "specialty")).toBe(false);
		expect(find(builder, "[data-name='Soldier of Fortune'] [data-action=chooseOrigin]").disabled).toBe(false);
		await chooseOrigin(builder, "specialty", "Soldier of Fortune");
		expect(find(builder, "[data-action=chooseOrigin][data-type=talent]:disabled").closest("[data-name]").dataset.name).toBe("Brainy");
		await chooseGrants(builder);
		expect(builder.draft.items.filter((item) => ["talent", "specialty"].includes(item.type)).length).toBe(2);
		// Brainy raises Int (p20).
		expect(builder.preview.system.attributes.int.talent).toBeGreaterThan(0);
		expect(blockingKeys(builder)).not.toContain("spycraft.warnings.grantsUnchosen");

		// Step 3: the class. A second choice replaces the first.
		await goTo(builder, "class");
		// Each card folds out what the class is about, and one left open stays open across a redraw.
		const about = () => find(builder, ".spycraft-builder__card[data-name='Soldier'] .spycraft-builder__about");
		expect(about().open).toBe(false);
		expect(about().textContent).toContain("Core: Accurate");
		expect(about().textContent).toContain("Tactics");
		about().open = true;
		await new Promise((resolve) => setTimeout(resolve, 50));
		await chooseClass(builder, "Scout");
		expect(about().open).toBe(true);
		await chooseClass(builder, "Soldier");
		const classes = builder.draft.items.filter((item) => item.type === "class");
		expect(classes.length).toBe(1);
		expect(builder.draft.system.advancement).toEqual([{ class: classes[0]._id, vitality: 0, attribute: "" }]);
		expect(builder.preview.system.careerLevel).toBe(1);
		// Career Level 1 takes the vitality die's maximum: d12 + Con (p61).
		expect(builder.preview.system.vitality.max).toBe(12 + builder.preview.system.attributes.con.mod);

		// Step 4: ranks, a focus, a proficiency and the Level 1 contact.
		await goTo(builder, "skills");
		await redraw(builder, () => change(find(builder, "[name='system.skills.athletics.bought.0']"), 4));
		expect(builder.preview.system.skills.athletics.ranks).toBe(4);
		// The −/+ buttons move one rank, and + stops at the skill's maximum.
		await redraw(builder, () => click(builder, "[data-action=adjustSkill][data-key=athletics][data-change='-1']"));
		expect(builder.draft.system.skills.athletics.bought).toEqual([3]);
		await redraw(builder, () => click(builder, "[data-action=adjustSkill][data-key=athletics][data-change='1']"));
		expect(builder.draft.system.skills.athletics.bought).toEqual([4]);
		const raise = find(builder, "[data-action=adjustSkill][data-key=athletics][data-change='1']");
		expect(raise.disabled).toBe(builder.preview.system.skills.athletics.maxRanks <= 4);
		await redraw(builder, () => change(find(builder, "input[data-toggle-set='system.skills.cultures.focuses']"), true));
		expect(builder.draft.system.skills.cultures.focuses.length).toBe(1);
		await redraw(builder, () => change(find(builder, "input[data-toggle-set='system.proficiencies'][value=rifle]"), true));
		expect(builder.draft.system.proficiencies).toContain("rifle");
		// Soldier of Fortune's contact is made first, then Networking's (p20, p26).
		expect(blockingKeys(builder)).toContain("spycraft.builder.issues.originContactsUnchosen");
		expect(blockingKeys(builder)).toContain("spycraft.builder.issues.contactsUnchosen");
		await redraw(builder, () => click(builder, "[data-action=addContact]"));
		expect(blockingKeys(builder)).not.toContain("spycraft.builder.issues.originContactsUnchosen");
		await redraw(builder, () => click(builder, "[data-action=addContact]"));
		expect(blockingKeys(builder)).not.toContain("spycraft.builder.issues.contactsUnchosen");
		// Merging Networking's contact into the origin's makes one associate (p20).
		const second = builder.draft.items.filter((item) => item.type === "contact")[1]._id;
		const first = builder.draft.items.find((item) => item.type === "contact")._id;
		await redraw(builder, () => click(builder, `[data-item-id="${second}"] [data-action=removeItem]`));
		await redraw(builder, () => change(find(builder, `[data-item-id="${first}"] [data-contact-merge=networking]`), 1));
		expect(builder.preview.items.get(first).system.grade).toBe("associate");
		expect(blockingKeys(builder)).not.toContain("spycraft.builder.issues.contactsUnchosen");

		// Step 5: a Ranged Combat feat fills the Specialty's open choice (p26).
		await goTo(builder, "feats");
		const row = await waitFor(() => builder.element.querySelector("[data-feat-row][data-tree=rangedCombat][data-met=true]"), { message: "a Ranged Combat feat to take" });
		await redraw(builder, () => row.querySelector("[data-action=addFeat]").click());
		const feat = builder.draft.items.find((item) => item.type === "feat");
		expect(feat.system.choiceTree).toBe("rangedCombat");

		// Step 9: an age in the Old category changes the attributes (Table 1.17).
		await goTo(builder, "description");
		await redraw(builder, () => change(find(builder, "[name='system.details.age']"), "62"));
		expect(builder.preview.system.attributes.str.aging).toBe(-2);
		await redraw(builder, () => change(find(builder, "[name='system.details.age']"), "30"));

		// The draft is kept on the agent until Finish.
		await waitFor(() => AgentBuilder.savedDraft(actor)?.name === "Smoke Recruit", { message: "the draft to be saved" });

		// Finish: the GM may finish with requirements unmet, and confirms what's left unspent.
		const draftIds = builder.draft.items.map((item) => item._id).sort();
		answerDialog(() => "yes");
		answerDialog(() => "yes");
		await click(builder, "[data-action=finish]");
		await waitFor(() => !builder.rendered && actor.items.size === draftIds.length, { message: "the build to be written", timeout: 45_000 }).catch((error) => {
			throw new Error(`${error.message}: ${JSON.stringify({ rendered: builder.rendered, items: actor.items.map((item) => `${item.type}:${item.name}:${item.id}`), draftIds, dialogs: dialogLog.slice(-3) })}`);
		});
		expect(actor.name).toBe("Smoke Recruit");
		expect([...actor.items.map((item) => item.id)].sort()).toEqual(draftIds);
		const soldier = actor.items.find((item) => item.type === "class");
		expect(soldier.name).toBe("Soldier");
		expect(actor.system.advancement.map((entry) => entry.class)).toEqual([soldier.id]);
		expect(actor.system.careerLevel).toBe(1);
		expect(actor.system.attributes.int.permanent).toBe(builder.preview.system.attributes.int.permanent);
		expect(actor.system.skills.athletics.ranks).toBe(4);
		// A Level 1 game starts with 1,000 XP (p29).
		expect(actor.system.xp).toBe(1000);
		expect(actor.getFlag(SYSTEM_ID, DRAFT_FLAG)).toBeFalsy();
		await waitFor(() => !sheet.element.querySelector("[data-action=openBuilder]"), { message: "the Build button to go" });
	}, BUILDING);

	it("keeps an unfinished build and offers to continue it", async () => {
		const actor = await makeActor("agent");
		const { sheet, builder } = await openBuilder(actor);
		await redraw(builder, () => change(find(builder, "[name=name]"), "Half Built"));
		await builder.close();
		await waitFor(() => AgentBuilder.savedDraft(actor)?.name === "Half Built", { message: "the draft to be saved" });
		// The agent itself is untouched until Finish.
		expect(actor.name).not.toBe("Half Built");
		const button = await waitFor(() => sheet.element.querySelector("[data-action=openBuilder]"), { message: "the Continue button" });
		expect(button.textContent.trim()).toBe(game.i18n.localize("spycraft.builder.continueBuild"));
		button.click();
		const reopened = await builderOf(actor);
		expect(find(reopened, "[name=name]").value).toBe("Half Built");
	}, BUILDING);

	it("keeps what's changed on the sheet while a build is kept or open", async () => {
		const actor = await makeActor("agent");
		const { builder } = await openBuilder(actor);
		await redraw(builder, () => change(find(builder, "[name=name]"), "Kept Build"));
		await goTo(builder, "description");
		await redraw(builder, () => change(find(builder, "[name='system.details.age']"), "30"));
		await builder.close();
		await waitFor(() => AgentBuilder.savedDraft(actor)?.name === "Kept Build", { message: "the draft to be saved" });

		// Changed on the sheet while the build is kept: the draft takes it in.
		const [contact] = await actor.createEmbeddedDocuments("Item", [{ type: "contact", name: "Sheet Contact" }]);
		await actor.update({ "system.details.eyes": "Grey" });
		AgentBuilder.open(actor);
		const reopened = await builderOf(actor);
		expect(reopened.draft.items.some((item) => item._id === contact.id)).toBe(true);
		expect(reopened.draft.system.details.age).toBe("30");
		expect(reopened.draft.system.details.eyes).toBe("Grey");

		// Changed while the builder is open: Finish writes only what the build changed.
		await actor.update({ "system.details.hair": "Red" });
		const [late] = await actor.createEmbeddedDocuments("Item", [{ type: "contact", name: "Late Contact" }]);
		answerDialog(() => "yes");
		answerDialog(() => "yes");
		await click(reopened, "[data-action=finish]");
		await waitFor(() => !reopened.rendered && !AgentBuilder.hasDraft(actor), { message: "the build to be written", timeout: 45_000 });
		expect(actor.name).toBe("Kept Build");
		expect([actor.system.details.age, actor.system.details.eyes, actor.system.details.hair]).toEqual(["30", "Grey", "Red"]);
		expect(actor.items.has(contact.id)).toBe(true);
		expect(actor.items.has(late.id)).toBe(true);
	}, BUILDING);

	it("takes a proficiency's forte away with the proficiency", async () => {
		const actor = await makeActor("agent");
		const { builder } = await openBuilder(actor);
		await goTo(builder, "skills");
		const box = (set) => find(builder, `input[data-toggle-set='system.${set}'][value=handgun]`);
		await redraw(builder, () => change(box("proficiencies"), true));
		await redraw(builder, () => change(box("proficiencyFortes"), true));
		expect(builder.draft.system.proficiencyFortes).toEqual(["handgun"]);
		await redraw(builder, () => change(box("proficiencies"), false));
		expect(builder.draft.system.proficiencyFortes).toEqual([]);
		expect(builder.preview.system.allowances.proficiencies.taken).toBe(0);
	}, BUILDING);

	it("chooses gear at creation: Wealth, Possessions, the personal vehicle and Common Items (p217–219)", async () => {
		const actor = await makeActor("agent");
		const { builder } = await openBuilder(actor);
		// Cha 14 gives Wealth 2 with no class (p217).
		await goTo(builder, "attributes");
		await redraw(builder, () => change(find(builder, "[name='system.attributes.cha.base']"), 14));
		await goTo(builder, "gear");
		expect(builder.preview.system.wealth.total).toBe(2);
		await redraw(builder, () => change(find(builder, "[name='system.wealth.lifestyle']"), 2));
		await redraw(builder, () => change(find(builder, "[name='system.wealth.possessions']"), 2));
		expect(builder.preview.system.wealth.unspent).toBe(0);
		// Past 10 can't be typed.
		await redraw(builder, () => change(find(builder, "[name='system.wealth.possessions']"), 12));
		expect(builder.draft.system.wealth.possessions).toBe(10);
		await redraw(builder, () => change(find(builder, "[name='system.wealth.possessions']"), 2));

		// The list shows only what still fits until told otherwise, and filters in place.
		const search = find(builder, "[data-gear-filter=search]");
		search.value = "Airboat";
		search.dispatchEvent(new Event("input", { bubbles: true }));
		const row = find(builder, "[data-gear-row][data-name='Airboat']");
		expect(row.hidden).toBe(false);
		expect([...builder.element.querySelectorAll("[data-gear-row]:not([hidden])")].every((entry) => entry.dataset.name.includes("Airboat"))).toBe(true);
		expect(builder.element.querySelectorAll("[data-gear-row][data-fits=false]:not([hidden])").length).toBe(0);

		// Lifestyle 2 gives one Caliber I vehicle (Table 4.1); a second one blocks until it's a Possession.
		await redraw(builder, () => row.querySelector("[data-action=addGear][data-source=lifestyle]").click());
		await redraw(builder, () => click(builder, "[data-gear-row][data-name='Airboat'] [data-action=addGear][data-source=lifestyle]"));
		const boats = builder.draft.items.filter((item) => item.type === "vehicle");
		expect(boats.map((item) => item.system.pick.source)).toEqual(["lifestyle", "lifestyle"]);
		expect(blockingKeys(builder)).toContain("spycraft.warnings.lifestyleVehicleOver");
		await redraw(builder, () => change(find(builder, `[name='items.${boats[1]._id}.system.pick.source']`), "possession"));
		expect(blockingKeys(builder)).not.toContain("spycraft.warnings.lifestyleVehicleOver");
		// Possessions 2 gives 1/II and 3/I (Table 4.2): the boat takes one.
		expect(builder.preview.system.loadout.possessions.slots.reduce((sum, slot) => sum + slot.used, 0)).toBe(1);
		const open = builder.creationStatus().steps.gear.issues.find((issue) => issue.key === "spycraft.builder.issues.possessionsOpen");
		expect(open.data.count).toBe(3);

		// Personal Common Items, up to the Wisdom score (p219): named with the dashed button under the list, as on the sheet.
		const addItem = "[data-action=addEntry][data-path='system.gear.commonItems']";
		for (const text of ["Rope", "Flashlight", "Duct tape"]) {
			fillNext({ text });
			await redraw(builder, () => click(builder, addItem));
		}
		expect(builder.draft.system.gear.commonItems).toEqual(["Rope", "Flashlight", "Duct tape"]);
		await redraw(builder, () => click(builder, "[data-action=removeEntry][data-path='system.gear.commonItems'][data-entry='Duct tape']"));
		expect(builder.draft.system.gear.commonItems).toEqual(["Rope", "Flashlight"]);
		expect(find(builder, addItem).classList.contains("spycraft-add-row"), "the dashed button").toBe(true);
		expectClean(builder.element, "the gear step");

		// Finish writes the gear with its sources.
		answerDialog(() => "yes");
		answerDialog(() => "yes");
		await click(builder, "[data-action=finish]");
		await waitFor(() => !builder.rendered && !AgentBuilder.hasDraft(actor), { message: "the build to be written", timeout: 45_000 });
		expect(actor.items.filter((item) => item.type === "vehicle").map((item) => item.system.pick.source).sort()).toEqual(["lifestyle", "possession"]);
		expect([...actor.system.gear.commonItems]).toEqual(["Rope", "Flashlight"]);
		expect(actor.system.wealth.possessions).toBe(2);
	}, BUILDING);

	it("drops the class for a Level 0 start (p29)", async () => {
		const actor = await makeActor("agent");
		const { builder } = await openBuilder(actor);
		await goTo(builder, "class");
		await chooseClass(builder, "Soldier");
		await goTo(builder, "skills");
		await redraw(builder, () => change(find(builder, "[name='system.skills.athletics.bought.0']"), 4));
		await goTo(builder, "concept");
		await redraw(builder, () => change(find(builder, "[name=startingLevel]"), "0"));
		expect(builder.draft.startingLevel).toBe(0);
		// The ranks bought with the class's skill points go with it.
		expect(builder.draft.system.skills.athletics.bought).toEqual([]);
		expect(blockingKeys(builder)).not.toContain("spycraft.warnings.ranksWaiting");
		expect(builder.draft.items.some((item) => item.type === "class")).toBe(false);
		expect(builder.draft.system.advancement.length).toBe(0);
		// Level 0 has only the origin and 6 vitality, and no class to choose.
		expect(builder.preview.system.vitality.max).toBe(6);
		expect(blockingKeys(builder)).not.toContain("spycraft.builder.issues.classMissing");
	}, BUILDING);

	it("goes on to level mode in a game the GC starts above Level 1 (p29)", async () => {
		const before = setting(SETTINGS.startingLevel);
		await setSetting(SETTINGS.startingLevel, 2);
		try {
			const actor = await makeActor("agent");
			const { builder } = await openBuilder(actor);
			// The builder still makes Level 1.
			expect(builder.draft.startingLevel).toBe(1);
			await goTo(builder, "class");
			await chooseClass(builder, "Soldier");
			// The GM finishes past what's unmet, and confirms what's left unspent.
			answerDialog(() => "yes");
			answerDialog(() => "yes");
			await click(builder, "[data-action=finish]");
			// The level's XP comes with the build, and Level 2 follows at once.
			await waitFor(() => !builder.rendered && actor.system.careerLevel === 1, { message: "the build to be written", timeout: 45_000 });
			const next = await levelWindowOf(actor).catch((error) => {
				throw new Error(`${error.message}: ${JSON.stringify({ xp: actor.system.xp, missionLevel: actor.system.missionLevel, refusal: AgentBuilder.levelRefusal(actor), dialogs: dialogLog.slice(-3) })}`);
			});
			expect(actor.system.xp).toBe(3000);
			expect(next.draft.level).toBe(2);
			await next.close();
		} finally {
			await setSetting(SETTINGS.startingLevel, before);
		}
	}, BUILDING);
});

/** An agent's open level window, once drawn. */
const levelWindowOf = (actor) => builderWindow(windowId(actor, "level"));

/** The level's blocking issue keys, from levelSteps. */
const levelBlocking = (builder) => Object.values(builder.levelStatus().steps).flatMap((step) => step.issues)
	.filter((issue) => issue.blocking).map((issue) => issue.key);

/**
 * An agent with Career Levels in the Soldier, and the XP for the next.
 * @param {number} levels
 */
async function soldierAt(levels) {
	const actor = await makeActor("agent", { name: "Smoke Veteran", system: { attributes: { dex: { base: 14 } } } });
	const [soldier] = await giveItems(actor, "classes", "Soldier");
	const xp = [0, 1000, 3000, 6000, 12000, 20000][levels + 1] ?? 20000;
	await actor.update({
		"system.advancement": Array.from({ length: levels }, () => ({ class: soldier.id, vitality: 6, attribute: "" })),
		"system.xp": xp
	});
	return { actor, soldier };
}

describe("level mode", () => {
	it("levels an agent up from the Career tab, one choice at a time (p15, p29)", async () => {
		const { actor, soldier } = await soldierAt(1);
		expect(AgentBuilder.levelRefusal(actor)).toBe(null);
		const sheet = await sheetOn(actor, "career");
		const button = find(sheet, "[data-action=levelUp]");
		expect(button.disabled).toBe(false);
		button.click();
		const builder = await levelWindowOf(actor);

		// The new level goes to the last level's class, and its vitality die still needs rolling (p61).
		expect(builder.draft.system.advancement.map((entry) => entry.class)).toEqual([soldier.id, soldier.id]);
		expect(builder.preview.system.careerLevel).toBe(2);
		expect(levelBlocking(builder)).toContain("spycraft.builder.issues.vitalityMissing");
		// Level 2 brings an Interest (Table 1.3), but no feat or attribute point.
		expect(builder.steps).toContain("interests");
		expect(builder.steps).not.toContain("attributes");
		for (const step of builder.steps) {
			await goTo(builder, step);
			expectClean(builder.element, `level mode's ${step} step`);
		}

		await goTo(builder, "class");
		await redraw(builder, () => click(builder, "[data-action=rollLevelVitality]"));
		const roll = builder.draft.system.advancement[1].vitality;
		expect(roll >= 1 && roll <= 12).toBe(true);
		expect(levelBlocking(builder)).not.toContain("spycraft.builder.issues.vitalityMissing");

		// Ranks go to Level 2's own slot, at the Soldier's prices.
		await goTo(builder, "skills");
		await redraw(builder, () => change(find(builder, "[name='system.skills.athletics.bought.1']"), 2));
		expect(builder.draft.system.skills.athletics.bought).toEqual([0, 2]);
		expect(builder.preview.system.skills.athletics.ranks).toBe(2);

		// Level 1's own choices were never made, so the GM overrides them, then confirms what's left unspent.
		answerDialog(() => "yes");
		answerDialog(() => "yes");
		await click(builder, "[data-action=finish]");
		await waitFor(() => !builder.rendered && actor.system.careerLevel === 2, { message: "the level to be taken", timeout: 45_000 });
		expect(actor.system.advancement.map((entry) => entry.vitality)).toEqual([6, roll]);
		expect(actor.system.skills.athletics.ranks).toBe(2);
		expect(actor.getFlag(SYSTEM_ID, LEVEL_DRAFT_FLAG)).toBeFalsy();
		expect(actor.system.xp).toBe(3000);
	}, BUILDING);

	it("asks in the skills step for the class skill Reliable picks at Career Level 4, which prices the level (p22)", async () => {
		const { actor } = await soldierAt(3);
		const [reliable] = await giveItems(actor, "talents", "Reliable");
		// Level 1's pick is made already; Level 4's comes with the level.
		const grants = reliable.system.toObject().grants;
		const first = grants.findIndex((grant) => grant.type === "classSkill" && !grant.levels);
		grants[first].choice = "notice";
		await reliable.update({ "system.grants": grants });
		AgentBuilder.open(actor, { mode: "level" });
		const builder = await levelWindowOf(actor);
		expect(levelBlocking(builder)).toContain("spycraft.warnings.grantsUnchosen");
		await goTo(builder, "skills");
		const later = reliable.system.grants.findIndex((grant) => grant.type === "classSkill" && grant.levels === "4");
		const select = find(builder, `[name='items.${reliable.id}.system.grants.${later}.choice']`);
		expect(builder.element.querySelectorAll(`select[name^='items.${reliable.id}.system.grants.']`).length).toBe(1);
		expectClean(builder.element, "level mode's skills step with an origin pick");
		await redraw(builder, () => change(select, "bluff"));
		expect(levelBlocking(builder)).not.toContain("spycraft.warnings.grantsUnchosen");
		expect(builder.preview.system.levels[3].classSkills).toContain("bluff");
		expect(builder.preview.system.levels[2].classSkills).not.toContain("bluff");
		await builder.close();
	}, BUILDING);

	it("keeps a level begun, and starts again once the agent's levels change", async () => {
		const { actor } = await soldierAt(1);
		AgentBuilder.open(actor, { mode: "level" });
		const builder = await levelWindowOf(actor);
		await redraw(builder, () => click(builder, "[data-action=rollLevelVitality]"));
		await builder.close();
		await waitFor(() => AgentBuilder.savedDraft(actor, "level")?.level === 2, { message: "the level to be kept" });
		const sheet = await sheetOn(actor, "career");
		expect(find(sheet, "[data-action=levelUp]").textContent.trim()).toBe(game.i18n.format("spycraft.builder.continueLevelUp", { level: 2 }));
		// A level taken on the sheet meanwhile leaves the kept one behind.
		await actor.update({ "system.advancement": [...actor.system._source.advancement, { class: actor.system.advancement[0].class, vitality: 3, attribute: "" }], "system.xp": 6000 });
		AgentBuilder.open(actor, { mode: "level" });
		const reopened = await levelWindowOf(actor);
		expect(reopened.draft.level).toBe(3);
		expect(reopened.draft.system.advancement[2].vitality).toBe(0);
		await reopened.close();
	}, BUILDING);

	it("refuses a level without the XP, and enters an expert class only from Level 5 with its prerequisites (p29, p67)", async () => {
		const { actor: early } = await soldierAt(1);
		await early.update({ "system.xp": 2000 });
		expect(AgentBuilder.levelRefusal(early)).toBe("xp");

		const { actor, soldier } = await soldierAt(4);
		AgentBuilder.open(actor, { mode: "level" });
		const builder = await levelWindowOf(actor);
		await goTo(builder, "class");
		const card = (name) => find(builder, `.spycraft-builder__card[data-name="${name}"]`);
		// The Sniper wants Dex 15 and Marksmanship Basics this agent doesn't have.
		expect(card("Sniper").querySelector("[data-action=chooseLevelClass]").disabled).toBe(true);
		expect(card("Sniper").querySelector(".spycraft-warning-text")).toBeTruthy();
		// A base class may be entered at any level; choosing the Soldier again gives it back up.
		await redraw(builder, () => card("Scout").querySelector("[data-action=chooseLevelClass]").click());
		const scout = builder.draft.items.find((item) => item.type === "class" && item.name === "Scout");
		expect(builder.draft.system.advancement.at(-1).class).toBe(scout._id);
		await redraw(builder, () => card("Soldier").querySelector("[data-action=chooseLevelClass]").click());
		expect(builder.draft.system.advancement.at(-1).class).toBe(soldier.id);
		expect(builder.draft.items.some((item) => item.name === "Scout")).toBe(false);
		await builder.close();
	}, BUILDING);
});
