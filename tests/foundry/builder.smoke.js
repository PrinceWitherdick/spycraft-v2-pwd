/**
 * The character builder (milestone M10, phases 2–4): Chapter 1's steps for a new agent at Level 0 or 1,
 * driven through the window's own controls, and Finish writing the build to the agent; then level mode,
 * gaining one Career Level at a time from the Career tab.
 */
import { answerDialog, describe, dialogLog, expect, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { BUILDING, builderWindow, change, click, fillNext, find, frames, loc, redraw, setEditMode, setSetting, setting, sheetOn, warnedBy } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";
import { AgentBuilder, BY_HAND_FLAG, DRAFT_FLAG, LEVEL_DRAFT_FLAG, windowId } from "../../module/apps/AgentBuilder.js";
import { CREATION_STEPS } from "../../module/rules/creation.js";
import { SETTINGS } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/**
 * The steps run in a strip across the top, the summary sits left of the step under it, and the rail holds only the
 * steps. A narrow window wraps the strip, which still stands over both columns.
 * @param {AgentBuilder} builder
 * @param {string} where
 */
async function expectSummaryLeft(builder, where) {
	const part = (name) => builder.element.querySelector(`[data-application-part=${name}]`);
	expect(part("rail").querySelector(".spycraft-builder__summary-section"), `${where}: no summary in the rail`).toBe(null);
	expect(part("summary").querySelector(".spycraft-builder__summary-section[data-section]"), `${where}: the summary drawn`).toBeTruthy();
	const box = (name) => part(name).getBoundingClientRect();
	const layout = (when) => {
		expect(box("summary").right <= box("step").left + 1, `${where}${when}: the summary left of the step`).toBe(true);
		expect(box("rail").bottom <= Math.min(box("summary").top, box("step").top) + 1, `${where}${when}: the steps over both columns`).toBe(true);
		// As wide as the footer: the step reaches into the window's right padding, so it's no measure.
		expect(Math.abs(box("rail").left - box("footer").left) <= 1 && Math.abs(box("rail").right - box("footer").right) <= 1, `${where}${when}: the steps across the window`).toBe(true);
	};
	layout("");
	const width = builder.position.width;
	builder.setPosition({ width: 720 });
	await frames();
	layout(" when narrow");
	const buttons = [...part("rail").querySelectorAll("[data-action=goStep]")].map((button) => button.getBoundingClientRect());
	expect(buttons.every((button) => button.right <= box("rail").right + 1), `${where}: every step in sight when narrow`).toBe(true);
	// Too narrow for every name, the strip drops the numbers, then every name but the open step's, which stay the
	// buttons' names to a screen reader, and keeps to one row (agent-builder/step-strip.js). Chapter 1's ten steps need
	// both at this width; a level's seven may not.
	const strip = part("rail").matches(".spycraft-builder__rail") ? part("rail") : part("rail").querySelector(".spycraft-builder__rail");
	const steps = [...strip.querySelectorAll(".spycraft-builder__steps > li")];
	const compact = strip.classList.contains("spycraft-builder__rail--compact");
	const hidden = strip.querySelectorAll(".spycraft-builder__step-label.sr-only").length;
	expect(steps.at(-1).offsetTop, `${where}: the steps on one row when narrow`).toBe(steps[0].offsetTop);
	expect(strip.querySelector(".spycraft-builder__step-button--current .spycraft-builder__step-label").classList.contains("sr-only"), `${where}: the open step's name shown`).toBe(false);
	if (hidden) expect(compact, `${where}: the numbers go before the names`).toBe(true);
	if (where === "creation") expect(compact && hidden === steps.length - 1, `${where}: only the open step's name shown when narrow`).toBe(true);
	builder.setPosition({ width });
	await frames();
	expect(steps.at(-1).offsetTop, `${where}: the steps on one row again`).toBe(steps[0].offsetTop);
}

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

	it("opens a new agent's sheet on a choice of the builder or the sheet, on both layouts", async () => {
		for (const layout of ["ModernAgentSheet", "ClassicAgentSheet"]) {
			const actor = await makeActor("agent", { flags: { core: { sheetClass: `${SYSTEM_ID}.${layout}` }, [SYSTEM_ID]: { [BY_HAND_FLAG]: false } } });
			expect(AgentBuilder.offersStart(actor), `${layout}: offered`).toBe(true);
			const sheet = await renderSheet(actor);
			expect(sheet.constructor.name).toBe(layout);
			const start = find(sheet, ".spycraft-agent-start");
			const otherParts = () => sheet.element.querySelectorAll(".window-content > [data-application-part]:not([data-application-part=start])");
			expect(start.checkVisibility(), `${layout}: the first page shows`).toBe(true);
			// It stands alone: the sheet's parts aren't drawn.
			expect(otherParts().length, `${layout}: the first page alone`).toBe(0);
			expectClean(start, `${layout}'s first page`);
			expect(find(start, "[data-action=openBuilder]").textContent.trim()).toBe(loc("spycraft.agent.start.build"));

			// The builder: its window opens, and the page stays until the agent is built.
			await click(start, "[data-action=openBuilder]");
			const builder = await builderOf(actor);
			expect(builder.step).toBe("concept");
			await builder.close();
			expect(sheet.element.querySelector(".spycraft-agent-start"), `${layout}: still offered`).not.toBe(null);

			// The sheet: the page goes for good, its parts are drawn, and the header's Build button is still there.
			await redraw(sheet, () => click(sheet.element, "[data-action=fillByHand]"));
			expect(actor.getFlag(SYSTEM_ID, BY_HAND_FLAG)).toBe(true);
			expect(sheet.element.querySelector(".spycraft-agent-start"), `${layout}: the page gone`).toBe(null);
			expect(otherParts().length > 0, `${layout}: the sheet drawn`).toBe(true);
			const build = sheet.element.querySelector(".spycraft-build-offer [data-action=openBuilder]");
			expect(build?.checkVisibility(), `${layout}: the Build button`).toBe(true);
			await sheet.close();
		}
	}, BUILDING);

	it("resets an agent from the title bar in edit mode, back to the first page on the same actor", async () => {
		const actor = await makeActor("agent", { name: "Smoke Reset", system: { notes: "<p>Gone after the reset.</p>", xp: 40 } });
		await giveItems(actor, "classes", "Soldier");
		await actor.update({ "system.advancement": [{ class: actor.items.find((item) => item.type === "class").id, vitality: 0, attribute: "" }] });
		await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Smoke effect" }]);
		await actor.setFlag(SYSTEM_ID, "smokeLeftover", true);
		const { id, img } = actor;
		const sheet = await renderSheet(actor);
		const button = () => sheet.element.querySelector(".window-header [data-action=resetAgent]");
		expect(button(), "the reset button in the title bar").toBeTruthy();
		await setEditMode(sheet, false);
		expect(button().checkVisibility(), "hidden in play").toBe(false);
		await setEditMode(sheet, true);
		expect(button().checkVisibility(), "shown in edit mode").toBe(true);

		// Refused, nothing changes.
		answerDialog(() => "no");
		button().click();
		await waitFor(() => dialogLog.at(-1)?.answered === "no", { message: "the reset refused" });
		expect(actor.items.size, "the items kept on a refusal").toBe(1);

		answerDialog(() => "yes");
		await redraw(sheet, () => button().click());
		await waitFor(() => AgentBuilder.offersStart(actor), { message: "the agent blank again" });
		expect(game.actors.get(id), "the same actor").toBe(actor);
		expect(actor.name).toBe("Smoke Reset");
		expect(actor.img).toBe(img);
		expect(actor.items.size, "no items").toBe(0);
		expect(actor.effects.size, "no effects").toBe(0);
		expect(actor.system._source.advancement).toEqual([]);
		expect(actor.system.xp, "XP back to 0").toBe(0);
		expect(actor.system.notes, "notes cleared").toBe("");
		expect(actor.getFlag(SYSTEM_ID, "smokeLeftover"), "the system's flags cleared").toBe(undefined);
		await waitFor(() => sheet.element.querySelector(".spycraft-agent-start"), { message: "the sheet's first page" });
		await sheet.close();
	});

	it("shows every step without broken text", async () => {
		const actor = await makeActor("agent");
		const { builder } = await openBuilder(actor);
		for (const step of CREATION_STEPS) {
			await goTo(builder, step);
			expectClean(builder.element, `the ${step} step`);
		}
		await expectSummaryLeft(builder, "creation");
	}, BUILDING);

	it("shows the classes on wide cards, and a class's picture larger while it's hovered", async () => {
		const actor = await makeActor("agent");
		const { builder } = await openBuilder(actor);
		await goTo(builder, "class");
		const list = builder.element.querySelector(".spycraft-builder__cards--classes");
		const cards = [...list.querySelectorAll(":scope > .spycraft-builder__card")];
		const columns = new Set(cards.map((card) => Math.round(card.getBoundingClientRect().left))).size;
		expect(columns <= 2, `the class cards in ${columns} columns`).toBe(true);

		const card = cards.find((entry) => entry.querySelector("a")?.textContent.trim() === "Soldier");
		const img = card.querySelector(":scope > img");
		await waitFor(() => img.complete && img.naturalWidth > 0, { message: "the Soldier's picture loaded" });
		img.dispatchEvent(new MouseEvent("mouseenter"));
		const preview = await waitFor(() => document.querySelector(".spycraft-image-preview"), { message: "the hover preview" });
		const big = preview.querySelector("img").getBoundingClientRect();
		const small = img.getBoundingClientRect();
		expect(big.width >= small.width * 1.4, `the preview ${big.width}px wide over ${small.width}px`).toBe(true);
		expect(preview.querySelector(".spycraft-image-preview__caption")?.textContent).toBe("Soldier");
		expect(Number(preview.style.zIndex) > (Number.parseInt(builder.element.style.zIndex, 10) || 0), "the preview over the builder").toBe(true);
		img.dispatchEvent(new MouseEvent("mouseleave"));
		expect(document.querySelector(".spycraft-image-preview"), "the preview gone with the pointer").toBe(null);

		// And taken down when a redraw replaces its picture under a still pointer.
		img.dispatchEvent(new MouseEvent("mouseenter"));
		await waitFor(() => document.querySelector(".spycraft-image-preview"), { message: "the hover preview again" });
		await redraw(builder, () => builder.render());
		await waitFor(() => !document.querySelector(".spycraft-image-preview"), { message: "the preview gone with its picture" });
		await builder.close();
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
		// A chosen half has no trash icon; its button, clicked again, puts it back.
		expect(builder.element.querySelector("[data-origin-card] [data-action=removeItem]")).toBe(null);
		expect(find(builder, "[data-name='Soldier of Fortune'] [data-action=chooseOrigin]").getAttribute("aria-pressed")).toBe("true");
		await chooseOrigin(builder, "specialty", "Soldier of Fortune");
		expect(builder.draft.items.some((item) => item.type === "specialty")).toBe(false);
		expect(find(builder, "[data-name='Soldier of Fortune'] [data-action=chooseOrigin]").getAttribute("aria-pressed")).toBe("false");
		await chooseOrigin(builder, "specialty", "Soldier of Fortune");
		expect(find(builder, "[data-action=chooseOrigin][data-type=talent][aria-pressed=true]").closest("[data-name]").dataset.name).toBe("Brainy");
		await chooseGrants(builder);
		expect(builder.draft.items.filter((item) => ["talent", "specialty"].includes(item.type)).length).toBe(2);
		// Brainy raises Int (p20).
		expect(builder.preview.system.attributes.int.talent).toBeGreaterThan(0);
		expect(blockingKeys(builder)).not.toContain("spycraft.warnings.grantsUnchosen");
		// Each half's type chips filter it in place, one chip on at a time and a second click off; the one chosen
		// always shows, and the filter lasts across a redraw.
		const chip = (type, key) => find(builder, `[data-action=filterOrigins][data-origin-filter=${type}][data-key=${key}]`);
		const shown = (name) => !find(builder, `[data-origin-card][data-name="${name}"]`).hidden;
		expect(chip("talent", "physical").textContent).toContain("9");
		chip("talent", "mental").click();
		chip("talent", "physical").click();
		expect(chip("talent", "physical").getAttribute("aria-pressed")).toBe("true");
		expect(chip("talent", "mental").getAttribute("aria-pressed")).toBe("false");
		expect(shown("Agile")).toBe(true);
		expect(shown("Clever")).toBe(false);
		expect(shown("Brainy")).toBe(true);
		expect(shown("Hunter")).toBe(true);
		chip("specialty", "expertise").click();
		expect(shown("Doctor")).toBe(true);
		expect(shown("Hunter")).toBe(false);
		expect(shown("Soldier of Fortune")).toBe(true);
		await redraw(builder, () => builder.render());
		expect(chip("talent", "physical").classList.contains("active")).toBe(true);
		expect(shown("Clever")).toBe(false);
		chip("talent", "physical").click();
		chip("specialty", "expertise").click();
		expect(chip("talent", "physical").getAttribute("aria-pressed")).toBe("false");
		expect(shown("Clever")).toBe(true);
		expect(shown("Hunter")).toBe(true);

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
		// The chosen card's button, clicked again, puts the class back; there's no trash can.
		expect(builder.element.querySelector(".spycraft-builder__chosen [data-action=removeItem]")).toBe(null);
		await chooseClass(builder, "Soldier");
		expect(builder.draft.items.some((item) => item.type === "class")).toBe(false);
		expect(builder.draft.system.advancement).toEqual([]);
		await chooseClass(builder, "Soldier");
		const classes = builder.draft.items.filter((item) => item.type === "class");
		expect(classes.length).toBe(1);
		expect(builder.draft.system.advancement).toEqual([{ class: classes[0]._id, vitality: 0, attribute: "" }]);
		expect(builder.preview.system.careerLevel).toBe(1);
		// Career Level 1 takes the vitality die's maximum: d12 + Con (p61).
		expect(builder.preview.system.vitality.max).toBe(12 + builder.preview.system.attributes.con.mod);
		// Fight On asks for its choice at Level 1 and blocks until it's made; each choice changes its allowance at once
		// (p51; M209).
		expect(blockingKeys(builder)).toContain("spycraft.warnings.abilityPicksOpen");
		const fightOn = () => find(builder, "[data-ability-picks] select[data-ability-pick]");
		const { feats: featsBefore, proficiencies: proficienciesBefore } = builder.preview.system.allowances;
		await redraw(builder, () => change(fightOn(), "proficiencies"));
		expect(blockingKeys(builder)).not.toContain("spycraft.warnings.abilityPicksOpen");
		expect(builder.preview.system.allowances.proficiencies.allowed).toBe(proficienciesBefore.allowed + 2);
		await redraw(builder, () => change(fightOn(), "feat"));
		expect(builder.preview.system.allowances.feats.allowed).toBe(featsBefore.allowed + 1);
		expect(builder.preview.system.allowances.proficiencies.allowed).toBe(proficienciesBefore.allowed);
		expect(builder.draft.items.find((item) => item.type === "class").system.picks).toEqual([{ ability: "fight on", option: "feat" }]);
		// The choice's names never reach the draft as paths.
		expect(builder.draft.abilityPicks).toBeUndefined();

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
		// Drive's twelve focuses under Ground, Air and Water, each kind's four indented (p126).
		const drive = find(builder, "input[data-toggle-set='system.skills.drive.focuses']").closest(".spycraft-focus-list");
		expect([...drive.querySelectorAll(".spycraft-focus-kind")].map((caption) => caption.textContent.trim()), "Drive's kinds")
			.toEqual(["Ground", "Air", "Water"]);
		expect(drive.querySelectorAll(".spycraft-focus-row--indented"), "Drive's indented rows").toHaveLength(12);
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
		let feat = builder.draft.items.find((item) => item.type === "feat");
		expect(feat.system.choiceTree).toBe("rangedCombat");
		// The feat's row button is pressed, and there's no trash can: a second click puts it back.
		const featButton = () => find(builder, `[data-feat-row][data-name="${feat.name}"] button`);
		expect(featButton().getAttribute("aria-pressed")).toBe("true");
		const featTrash = () => builder.element.querySelector(".spycraft-builder__owned [data-action=removeItem]:not([hidden])");
		expect(featTrash()).toBe(null);
		// A filter that hides its row gives the trash can back, since the row was the way to put it back.
		const onlyAvailable = find(builder, "[data-feat-filter=available]");
		const filterAvailable = (on) => {
			onlyAvailable.checked = on;
			onlyAvailable.dispatchEvent(new Event("input", { bubbles: true }));
		};
		filterAvailable(true);
		expect(find(builder, `[data-feat-row][data-name="${feat.name}"]`).hidden).toBe(true);
		expect(featTrash(), "the trash can while the row is hidden").toBeTruthy();
		filterAvailable(false);
		expect(featTrash()).toBe(null);
		await redraw(builder, () => featButton().click());
		expect(builder.draft.items.some((item) => item.type === "feat")).toBe(false);
		await redraw(builder, () => featButton().click());
		feat = builder.draft.items.find((item) => item.type === "feat");
		expect(feat.system.choiceTree).toBe("rangedCombat");
		// The feat list sorts by its Feat heading, A to Z and then Z to A, and by its Tree heading.
		const featNames = () => [...builder.element.querySelectorAll("[data-feat-row]")].map((entry) => entry.dataset.name);
		await redraw(builder, () => click(builder, "[data-action=sortFeats][data-sort=name]"));
		const aToZ = featNames();
		expect(aToZ).toEqual([...aToZ].sort((a, b) => a.localeCompare(b)));
		expect(find(builder, "th[aria-sort=ascending] [data-sort=name]")).toBeTruthy();
		await redraw(builder, () => click(builder, "[data-action=sortFeats][data-sort=name]"));
		expect(featNames()).toEqual([...aToZ].reverse());
		expect(find(builder, "th[aria-sort=descending] [data-sort=name]")).toBeTruthy();
		await redraw(builder, () => click(builder, "[data-action=sortFeats][data-sort=tree]"));
		const trees = [...builder.element.querySelectorAll("[data-feat-row] > td:first-of-type")].map((cell) => cell.textContent.trim());
		expect(trees).toEqual([...trees].sort((a, b) => a.localeCompare(b)));
		expect(find(builder, "th[aria-sort=none] [data-sort=name]")).toBeTruthy();
		// The Specialty's open feat must be a Ranged Combat feat (p26; M209): the allowance filled with others blocks,
		// and putting a Ranged Combat feat back in one's place clears it.
		const pressFeat = (name) => redraw(builder, () => find(builder, `[data-feat-row][data-name="${name}"] button`).click());
		await pressFeat(feat.name);
		const allowed = builder.preview.system.allowances.feats.allowed;
		const others = [...builder.element.querySelectorAll("[data-feat-row][data-met=true]")]
			.filter((entry) => entry.dataset.tree !== "rangedCombat").slice(0, allowed).map((entry) => entry.dataset.name);
		for (const name of others) await pressFeat(name);
		expect(builder.preview.system.allowances.feats.taken).toBe(allowed);
		expect(blockingKeys(builder)).toContain("spycraft.warnings.originFeatTree");
		await pressFeat(others[0]);
		await pressFeat(feat.name);
		expect(blockingKeys(builder)).not.toContain("spycraft.warnings.originFeatTree");
		for (const name of others.slice(1)) await pressFeat(name);
		expect(builder.draft.items.filter((item) => item.type === "feat").map((item) => item.name)).toEqual([feat.name]);
		// Weapon Focus's proficiency is chosen on the Feats step, from the agent's own, never Unarmed, and blocks until it
		// is (p178; M209).
		await redraw(builder, () => find(builder, "[data-feat-row][data-name='Weapon Focus'] [data-action=addFeat]").click());
		expect(blockingKeys(builder)).toContain("spycraft.warnings.featChoice");
		const focusId = builder.draft.items.find((item) => item.name === "Weapon Focus")._id;
		const focusPick = () => find(builder, `.spycraft-builder__owned [data-item-id="${focusId}"] select[data-feat-pick]`);
		const offered = [...focusPick().options].map((option) => option.value).filter(Boolean);
		expect(offered).toContain("rifle");
		expect(offered).not.toContain("unarmed");
		expect(offered.every((key) => builder.preview.system.proficiencies.has(key)), "only proficiencies held").toBe(true);
		expectClean(builder.element, "the Feats step with Weapon Focus's pick");
		await redraw(builder, () => change(focusPick(), "rifle"));
		expect(blockingKeys(builder)).not.toContain("spycraft.warnings.featChoice");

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
		expect(actor.items.find((item) => item.name === "Weapon Focus")?.system.pick, "Weapon Focus's pick").toBe("rifle");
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

		// The gear picker, opened from the step, shows only what still fits until told otherwise, and filters in place.
		await click(builder, "[data-action=openGearPicker]");
		const picker = await waitFor(() => {
			const app = foundry.applications.instances.get(`${SYSTEM_ID}-gear-picker-${builder.id}`);
			return app?.rendered ? app : null;
		}, { message: "the gear picker" });
		await redraw(picker, () => click(picker, "[data-action=pickTab][data-tab=vehicles]"));
		const shownRows = () => [...picker.element.querySelectorAll(".spycraft-gear-picker__row:not([hidden])")];
		const tabCount = (tab) => Number(find(picker, `.spycraft-gear-picker__tab-count[data-tab=${tab}]`).textContent);
		expect(shownRows().length, "vehicles that fit").toBeGreaterThan(1);
		expect(tabCount("vehicles"), "the tab counts its rows").toBe(shownRows().length);
		const search = find(picker, ".spycraft-gear-picker__search");
		search.value = "Airboat";
		search.dispatchEvent(new Event("input", { bubbles: true }));
		expect(find(picker, ".spycraft-gear-picker__row[data-name='Airboat']").hidden).toBe(false);
		expect(shownRows().every((entry) => entry.dataset.name.includes("Airboat"))).toBe(true);
		expect(picker.element.querySelectorAll(".spycraft-gear-picker__row[data-fits=false]:not([hidden])").length).toBe(0);
		expect(tabCount("vehicles"), "the count follows the search").toBe(shownRows().length);

		// Clicking a row shows its details, without taking it.
		find(picker, ".spycraft-gear-picker__row[data-name='Airboat'] .spycraft-catalog__title").click();
		await waitFor(() => picker.element.querySelector(".spycraft-gear-picker__detail-title")?.textContent === "Airboat", { message: "the Airboat's details" });
		expect(picker.element.querySelectorAll(".spycraft-gear-picker__stats dt").length).toBeGreaterThan(0);
		expect(builder.draft.items.some((item) => item.type === "vehicle")).toBe(false);

		// Lifestyle 2 gives one Caliber I vehicle (Table 4.1); a second one blocks until it's a Possession.
		const gearButton = (name, source) => find(picker, `.spycraft-gear-picker__row[data-name="${name}"] [data-action=choose][data-source=${source}]`);
		await redraw(picker, () => gearButton("Airboat", "lifestyle").click());
		// The held item's button is pressed, and there's no trash can: a second click puts it back, the other moves it.
		expect(gearButton("Airboat", "lifestyle").getAttribute("aria-pressed")).toBe("true");
		expect(find(picker, ".spycraft-gear-picker__detail [data-action=choose][data-source=lifestyle]").getAttribute("aria-pressed")).toBe("true");
		expect(builder.element.querySelector(".spycraft-builder__owned [data-action=removeItem]:not([hidden])")).toBe(null);
		expect([...picker.element.querySelectorAll(".spycraft-gear-picker__status li")].at(-1).textContent).toContain("1 of 1");
		await redraw(picker, () => gearButton("Airboat", "possession").click());
		expect(builder.draft.items.filter((item) => item.type === "vehicle").map((item) => item.system.pick.source)).toEqual(["possession"]);
		await redraw(picker, () => gearButton("Airboat", "possession").click());
		expect(builder.draft.items.some((item) => item.type === "vehicle")).toBe(false);
		await redraw(picker, () => gearButton("Airboat", "lifestyle").click());
		// A second vehicle, which fits as a Possession.
		const searchAll = find(picker, ".spycraft-gear-picker__search");
		searchAll.value = "";
		searchAll.dispatchEvent(new Event("input", { bubbles: true }));
		const other = shownRows().find((entry) => entry.dataset.name !== "Airboat" && entry.querySelector("[data-source=lifestyle]"));
		expect(other, "a second vehicle").toBeTruthy();
		await redraw(picker, () => other.querySelector("[data-source=lifestyle]").click());
		const boats = builder.draft.items.filter((item) => item.type === "vehicle");
		expect(boats.map((item) => item.system.pick.source)).toEqual(["lifestyle", "lifestyle"]);
		expect(blockingKeys(builder)).toContain("spycraft.warnings.lifestyleVehicleOver");
		await redraw(builder, () => change(find(builder, `[name='items.${boats[1]._id}.system.pick.source']`), "possession"));
		expect(blockingKeys(builder)).not.toContain("spycraft.warnings.lifestyleVehicleOver");

		// A held item's name on the step shows it in the picker, on its tab with its details.
		await redraw(picker, () => click(picker, "[data-action=pickTab][data-tab=weapons]"));
		expect(picker.element.querySelector(".spycraft-catalog__select[data-group=proficiency]"), "the weapons' proficiency filter").toBeTruthy();
		await redraw(picker, () => click(builder, ".spycraft-builder__owned [data-action=openGearPicker][data-name='Airboat']"));
		expect(picker.tab).toBe("vehicles");
		expect(find(picker, ".spycraft-gear-picker__detail-title").textContent).toBe("Airboat");
		expect(find(picker, ".spycraft-gear-picker__row[data-name='Airboat']").classList.contains("active")).toBe(true);
		// Possessions 2 gives 1/II and 3/I (Table 4.2): the boat takes one.
		expect(builder.preview.system.loadout.possessions.slots.reduce((sum, slot) => sum + slot.used, 0)).toBe(1);
		const open = builder.creationStatus().steps.gear.issues.find((issue) => issue.key === "spycraft.builder.issues.possessionsOpen");
		expect(open.data.count).toBe(3);
		// A Caliber III item is past every pick, so taking it as a Possession is refused where it's chosen (F-007).
		const tooHigh = (await picker.host.catalog()).find((entry) => entry.caliber === 3 && !entry.vehicle && !entry.nameKind && !entry.qualities?.includes("INJ"));
		expect(tooHigh, "a Caliber III item").toBeTruthy();
		const before = builder.draft.items.length;
		const shown = await warnedBy(() => picker.host.choose(tooHigh, { source: "possession", itemId: "", pressed: false }), "the too-high warning");
		expect(shown.join(" "), "says why").toContain(loc("spycraft.gearPicker.noFitPossession", { name: tooHigh.name, caliber: "III" }));
		expect(builder.draft.items.length, "nothing taken").toBe(before);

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
		await waitFor(() => !picker.rendered, { message: "the picker to close with the builder" });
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

	// The book's class picture as the agent's portrait (module/apps/agent-builder/finish.js): with no import the
	// description step has no tick; with one (a stand-in) the tick, off by default, gives the agent the picture and its
	// token the same, without the cache-busting query; left off, both stay as they were.
	it("takes the book's class picture as the portrait when ticked, and leaves it when not", async () => {
		const { forgetBookText, setBookTextForTests } = await import("../../module/importer/book-text.js");
		const { SYSTEM_PATH, packId } = await import("../../module/system-id.js");
		const art = `${SYSTEM_PATH}/assets/icons/macros/test-only.svg`;
		const soldier = [...(await game.packs.get(packId("classes")).getIndex()).values()].find((entry) => entry.name === "Soldier");
		const build = async (tick) => {
			const actor = await makeActor("agent");
			const before = { img: actor.img, token: actor.prototypeToken.texture.src };
			const { builder } = await openBuilder(actor);
			await goTo(builder, "class");
			await chooseClass(builder, "Soldier");
			await goTo(builder, "description");
			const box = builder.element.querySelector(".spycraft-builder__portrait input[name=portrait]");
			if (tick !== null) {
				expect(box, "the portrait tick").toBeTruthy();
				expect(box.checked, "off by default").toBe(false);
				expect(builder.element.querySelector(".spycraft-builder__portrait-img").getAttribute("src")).toBe(`${art}?v=1`);
				if (tick) await redraw(builder, () => change(box, true));
				expect(builder.draft.portrait).toBe(tick);
			} else expect(box, "no tick with no import").toBeNull();
			answerDialog(() => "yes");
			answerDialog(() => "yes");
			await click(builder, "[data-action=finish]");
			await waitFor(() => !builder.rendered && actor.system.careerLevel === 1, { message: "the build to be written", timeout: 45_000 });
			return { actor, before };
		};
		try {
			forgetBookText();
			await build(null);
			setBookTextForTests({ [`classes.${soldier._id}`]: { page: 34, text: "", art: `${art}?v=1` } });
			const ticked = await build(true);
			expect(ticked.actor.img, "the portrait").toBe(art);
			expect(ticked.actor.prototypeToken.texture.src, "the token").toBe(art);
			const unticked = await build(false);
			expect(unticked.actor.img, "the portrait as it was").toBe(unticked.before.img);
			expect(unticked.actor.prototypeToken.texture.src, "the token as it was").toBe(unticked.before.token);
		} finally {
			forgetBookText();
		}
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
	it("takes a Level 0 agent to Career Level 1 in the level window, with Level 1's choices to make (p29, p100; F-011)", async () => {
		const { actor, soldier } = await soldierAt(0);
		expect(actor.system.careerLevel).toBe(0);
		const sheet = await sheetOn(actor, "career");
		expect(sheet.element.querySelectorAll("[data-action=gainLevel]"), "no bare Gain a level beside Level up").toHaveLength(0);
		const button = find(sheet, "[data-action=levelUp]");
		expect(button.disabled).toBe(false);
		button.click();
		const builder = await levelWindowOf(actor);
		expect(builder.preview.system.careerLevel).toBe(1);
		expect(builder.draft.system.advancement.map((entry) => entry.class), "the held class taken").toEqual([soldier.id]);
		// Level 1's vitality is the die's top face, so nothing is rolled (p30), but its skill points (×4), focuses and
		// feat are the player's to choose before the level is taken.
		expect(levelBlocking(builder)).not.toContain("spycraft.builder.issues.vitalityMissing");
		expect(builder.steps).toContain("skills");
		expect(builder.steps).toContain("feats");
		const skillsStep = builder.levelStatus().steps.skills;
		expect(skillsStep.issues.length, "unspent points or focuses named").toBeGreaterThan(0);
		await builder.close();
		expect(actor.system.careerLevel, "nothing written until the window finishes").toBe(0);
	});

	it("keeps the agent's conditions in the level window's After, as in its Before (F-070)", async () => {
		const { addStatus } = await import("../../module/actions/conditions.js");
		const { actor } = await soldierAt(1);
		await addStatus(actor, "sickened");
		const before = actor.system.saves.fortitude.total;
		AgentBuilder.open(actor, { mode: "level" });
		const builder = await levelWindowOf(actor);
		expect(builder.preview.statuses.has("sickened"), "the draft holds the condition").toBe(true);
		// A Soldier's second level raises Fortitude by 1 at most: the condition's −2 isn't lost.
		const gain = builder.preview.system.saves.fortitude.total - before;
		expect(gain >= 0 && gain <= 1, `Fortitude ${before} → ${builder.preview.system.saves.fortitude.total}`).toBe(true);
		await builder.close();
	}, BUILDING);

	it("says at Career Level 20 that it's the highest, not what the next level needs (Table 1.3, p29; F-013)", async () => {
		const actor = await makeActor("agent", { name: "Smoke Veteran" });
		const [soldier] = await giveItems(actor, "classes", "Soldier");
		await actor.update({ "system.advancement": Array.from({ length: 19 }, () => ({ class: soldier.id, vitality: 6, attribute: "" })), "system.xp": 1_000_000 });
		AgentBuilder.open(actor, { mode: "level" });
		const builder = await levelWindowOf(actor);
		expect(builder.preview.system.careerLevel).toBe(20);
		await goTo(builder, "review");
		const hint = [...builder.element.querySelectorAll(".spycraft-hint")].map((entry) => entry.textContent).join(" ");
		expect(hint).toContain(loc("spycraft.builder.levelRefusals.maxLevel"));
		await builder.close();
	}, BUILDING);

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
		await expectSummaryLeft(builder, "level mode");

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
		// One lowest and one highest score, so Reliable's attribute grants wait on no tie before the level (F-170, F-301)
		// and its Level 4 pick is the one choice the level opens.
		await actor.update({ "system.attributes": { str: { base: 12 }, con: { base: 11 }, int: { base: 13 }, wis: { base: 15 }, cha: { base: 9 } } });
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

	it("asks for Fight On's second choice at Soldier 3, keeping the first (p51; M209)", async () => {
		const { actor, soldier } = await soldierAt(2);
		await soldier.update({ "system.picks": [{ ability: "fight on", option: "feat" }] });
		AgentBuilder.open(actor, { mode: "level" });
		const builder = await levelWindowOf(actor);
		await goTo(builder, "class");
		const selects = () => [...builder.element.querySelectorAll("[data-ability-picks] select[data-ability-pick]")];
		expect(selects().map((select) => select.value)).toEqual(["feat", ""]);
		expect(levelBlocking(builder)).toContain("spycraft.warnings.abilityPicksOpen");
		expectClean(builder.element, "level mode's class step with Fight On's choices");
		await redraw(builder, () => change(selects()[1], "proficiencies"));
		expect(levelBlocking(builder)).not.toContain("spycraft.warnings.abilityPicksOpen");
		expect(builder.draft.items.find((item) => item._id === soldier.id).system.picks)
			.toEqual([{ ability: "fight on", option: "feat" }, { ability: "fight on", option: "proficiencies" }]);
		await builder.close();
	}, BUILDING);

	it("asks on the Class step for choices open in another class, when the level goes to a new one (M209)", async () => {
		const { actor, soldier } = await soldierAt(2);
		AgentBuilder.open(actor, { mode: "level" });
		const builder = await levelWindowOf(actor);
		await goTo(builder, "class");
		await redraw(builder, () => find(builder, ".spycraft-builder__card[data-name=\"Scout\"] [data-action=chooseLevelClass]").click());
		// Fight On's Level 1 choice is still open in the Soldier, which this level doesn't go to (p51). It was open before the
		// level, so the Class step asks for it without holding the level (levelSteps: only a warning the level brings blocks).
		const classIssue = () => builder.levelStatus().steps.class.issues.find((issue) => issue.key === "spycraft.warnings.abilityPicksOpen");
		expect(classIssue(), "the open choice on the Class step").toBeTruthy();
		expect(classIssue().blocking).toBe(false);
		const block = () => builder.element.querySelector(`[data-ability-picks][data-item-id="${soldier.id}"]`);
		expect(block(), "the Soldier's choices").toBeTruthy();
		expectClean(builder.element, "level mode's class step with another class's choices");
		await redraw(builder, () => change(block().querySelector("select[data-ability-pick]"), "feat"));
		expect(builder.draft.items.find((item) => item._id === soldier.id).system.picks).toEqual([{ ability: "fight on", option: "feat" }]);
		expect(block(), "gone once made").toBeNull();
		expect(classIssue(), "the warning gone once made").toBeFalsy();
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
		// A second base class gives no core ability (p30; M209): Scout 1's line has Stalker but not Trailblazer.
		const line = await waitFor(() => [...builder.element.querySelectorAll("p")].find((entry) => entry.textContent.includes("Stalker")), { message: "the Scout's abilities line" });
		expect(line.textContent).not.toContain("Trailblazer");
		// The chosen class's panel, not the cards: each card's About fold describes its core ability.
		expect(builder.element.querySelector(".spycraft-builder__chosen .spycraft-builder__core"), "no Core block").toBeNull();
		await redraw(builder, () => card("Soldier").querySelector("[data-action=chooseLevelClass]").click());
		expect(builder.draft.system.advancement.at(-1).class).toBe(soldier.id);
		expect(builder.draft.items.some((item) => item.name === "Scout")).toBe(false);
		// The chosen card's button, clicked again, leaves the level without a class.
		await redraw(builder, () => card("Soldier").querySelector("[data-action=chooseLevelClass]").click());
		expect(builder.draft.system.advancement.at(-1).class).toBe("");
		expect(card("Soldier").querySelector("[data-action=chooseLevelClass]").getAttribute("aria-pressed")).toBe("false");
		await builder.close();
	}, BUILDING);
});
