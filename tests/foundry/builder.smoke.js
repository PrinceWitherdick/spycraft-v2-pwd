/**
 * The character builder (milestone M10, phase 2): Chapter 1's steps for a new agent at Level 0 or 1,
 * driven through the window's own controls, and Finish writing the build to the agent.
 */
import { answerDialog, describe, dialogLog, expect, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { change, click, find, openWindow, redraw } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";
import { AgentBuilder, DRAFT_FLAG, windowId } from "../../module/apps/AgentBuilder.js";
import { CREATION_STEPS } from "../../module/rules/creation.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/** Options for each test: the builder re-renders on every change, which is slow while other smoke runs share the machine. */
const BUILDING = { timeout: 240_000 };

/** Bought scores that cost 34 of the 36 points (Table 1.1). */
const BUY = { str: 14, dex: 14, con: 14, int: 12, wis: 12, cha: 10 };

/** Open a new agent's builder from its sheet's Build button. */
async function openBuilder(actor) {
	const sheet = await renderSheet(actor);
	await click(sheet, "[data-action=openBuilder]");
	return { sheet, builder: await builderOf(actor) };
}

/** An agent's open builder, once drawn. The first one reads the compendiums, which is slow on a busy machine. */
const builderOf = (actor) => openWindow(windowId(actor), { timeout: 60_000 });

/** Show one of the builder's steps. */
async function goTo(builder, step) {
	await redraw(builder, () => click(builder, `[data-action=goStep][data-step="${step}"]`));
	expect(builder.step).toBe(step);
}

/** Pick an option by its label in one of the builder's selects. */
async function pick(builder, selector, label) {
	const select = find(builder, selector);
	const option = [...select.options].find((entry) => entry.textContent.trim() === label);
	expect(option, `${label} in ${selector}`).toBeTruthy();
	await redraw(builder, () => change(select, option.value));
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
		await pick(builder, "select[data-origin=talent]", "Brainy");
		await pick(builder, "select[data-origin=specialty]", "Soldier of Fortune");
		await chooseGrants(builder);
		expect(builder.draft.items.filter((item) => ["talent", "specialty"].includes(item.type)).length).toBe(2);
		// Brainy raises Int (p20).
		expect(builder.preview.system.attributes.int.talent).toBeGreaterThan(0);
		expect(blockingKeys(builder)).not.toContain("spycraft.warnings.grantsUnchosen");

		// Step 3: the class. A second choice replaces the first.
		await goTo(builder, "class");
		await chooseClass(builder, "Scout");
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
});
