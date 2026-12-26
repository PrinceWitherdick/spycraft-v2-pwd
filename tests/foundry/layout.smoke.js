/**
 * The layout audit (layout-audit.js) over the system's windows: words sit on the middle of their chips, ticks,
 * icons and rows. Each window is drawn with real content, and a finding names the piece and how far off it is.
 * CLAUDE.md asks for a window to be added here when its layout is added or restyled.
 */
import { answerDialog, describe, expect, giveItems, importFromPack, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { itemForm, BUILDING, builderWindow, change, click, featTreeBuilder, frames, makePlayer, openTab, openWindow, redraw, redrawStep, setEditMode, setSides } from "./helpers.js";
import { auditLayout, drawsRule } from "./layout-audit.js";
import { AgentBuilder, windowId } from "../../module/apps/AgentBuilder.js";
import { CatalogBrowser } from "../../module/apps/CatalogBrowser.js";
import { CREATION_STEPS } from "../../module/rules/creation.js";
import { anotherButton } from "../../module/rules/gear-picker.js";
import { forgetBookText, setBookTextForTests } from "../../module/importer/book-text.js";
import { SYSTEM_ID, SYSTEM_PATH, packId } from "../../module/system-id.js";

/** A new agent's builder, with an origin and a class taken, so every step has its rows. */
async function filledBuilder() {
	const actor = await makeActor("agent");
	const sheet = await renderSheet(actor);
	await click(sheet, "[data-action=openBuilder]");
	const builder = await builderWindow(windowId(actor));
	const goTo = (step) => redraw(builder, () => click(builder, `[data-action=goStep][data-step="${step}"]`));
	await goTo("origin");
	for (const [type, name] of [["talent", "Brainy"], ["specialty", "Soldier of Fortune"]]) {
		await redraw(builder, () => builder.element.querySelector(`[data-name="${name}"] [data-action=chooseOrigin][data-type=${type}]`).click());
	}
	for (;;) {
		const select = [...builder.element.querySelectorAll("select[name$='.choice']")].find((entry) => !entry.value);
		if (!select) break;
		await redraw(builder, () => change(select, [...select.options].find((entry) => entry.value).value));
	}
	await goTo("class");
	const card = [...builder.element.querySelectorAll(".spycraft-builder__card")].find((entry) => entry.querySelector("a")?.textContent.trim() === "Soldier");
	await redraw(builder, () => card.querySelector("[data-action=chooseClass]").click());
	return { builder, goTo };
}

/** A premade agent from the compendium, imported into the world. */
const premadeAgent = () => importFromPack("agents");

/**
 * A table as the importer saves it after the text that names it (module/rules/book-tables.js): invented words in a
 * class table's shape, ten columns and a last one long enough to wrap, and a note.
 */
const STAND_IN_TABLE = [
	"Table 9.1: stand-in widgets",
	["Level", "BAB", "Fort", "Ref", "Will", "Def", "Init", "Wealth", "Gear", "Abilities"].join("\t"),
	["1", "+0", "+1", "+2", "+0", "+1", "+1", "1", "1G", "A stand-in ability with words enough to wrap in its cell"].join("\t"),
	["2", "+1", "+2", "+3", "+0", "+2", "+1", "2", "1G, 1S", "Another stand-in"].join("\t"),
	"* A stand-in note under the table, long enough to run on past one line in a narrow fold."
].join("\n");

/**
 * Audit an agent file (M148–M153) in both looks, at the default width and at 720 (where the rail is a strip over the
 * card), in play and in edit mode, the look put back after.
 * @param {Actor} actor An agent on the agent file (onModern).
 * @param {{tabs?: (string|null)[], prepare?: (tab: HTMLElement) => void, parts?: (sheet: object, tab: HTMLElement) => HTMLElement[]}} [options]
 *   The tabs to open (null: as the sheet opens), what to do to each once open, and what to measure in it (the tab).
 * @returns {Promise<{findings: object[], measured: Map<string|null, number>, kinds: Map<string, number>}>} Each tab's
 *   count of pieces measured, and each kind's.
 */
async function sweepAgentFile(actor, { tabs = [null], prepare, parts = (_sheet, tab) => [tab] } = {}) {
	const { setEditMode, setSetting } = await import("./helpers.js");
	const findings = [];
	const measured = new Map();
	const kinds = new Map();
	try {
		for (const theme of ["paper", "terminal"]) {
			await setSetting("agentFileTheme", theme);
			const sheet = await renderSheet(actor);
			expect(sheet.element.classList.contains(theme === "paper" ? "spycraft-ops--paper" : "theme-dark"), `the sheet in the ${theme} look`).toBe(true);
			// The panels power up as the sheet opens; the audit reads them once they're all lit.
			await waitFor(() => !sheet.element.classList.contains("spycraft-ops--boot"), { message: "the sheet powered up" });
			for (const id of tabs) {
				const tab = id ? await openTab(sheet, id) : sheet.element;
				prepare?.(tab);
				for (const width of [920, 720]) {
					sheet.setPosition({ width });
					for (const editing of [false, true]) {
						await setEditMode(sheet, editing);
						await frames();
						const where = [theme, id, width, editing ? "edit" : "play"].filter(Boolean).join(" ");
						for (const part of parts(sheet, tab)) {
							const all = measure(findings, where, part);
							measured.set(id, (measured.get(id) ?? 0) + all.length);
							for (const { kind } of all) kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
						}
					}
				}
			}
			await sheet.close({ animate: false });
		}
	} finally {
		await setSetting("agentFileTheme", "paper");
	}
	return { findings, measured, kinds };
}

/**
 * For an answerDialog answer that only looks: close the dialog and never hand the harness a button to press (a button
 * pressed on a closed dialog throws).
 */
const dismissed = (dialog) => {
	dialog.close();
	return new Promise(() => {});
};

/**
 * Audit a piece once, for both what's off and how much was measured.
 * @param {object[]} findings What's off is added here, each saying where it is.
 * @param {string} where
 * @param {Element} element
 * @returns {object[]} Every piece measured.
 */
function measure(findings, where, element) {
	const all = auditLayout(element, { all: true });
	findings.push(...all.filter(({ over }) => over).map((finding) => ({ ...finding, path: `${where}: ${finding.path}` })));
	return all;
}

/** A readable list of findings, for the failure message. */
const listed = (findings) => findings.map(({ kind, path, text, off }) => `${kind} ${off > 0 ? "+" : ""}${off}px "${text}" (${path})`).join("\n");

describe("layout", () => {
	it("the agent builder's steps", async () => {
		const { builder, goTo } = await filledBuilder();
		const findings = [];
		const measured = new Map();
		for (const step of CREATION_STEPS) {
			await goTo(step);
			for (const { kind } of measure(findings, step, builder.element)) measured.set(kind, (measured.get(kind) ?? 0) + 1);
		}
		expect(findings, listed(findings)).toEqual([]);
		// A pass means something: the proficiency grid's ticks and their rows were measured, not skipped.
		expect(measured.get("tick") ?? 0, "ticks measured").toBeGreaterThan(30);
		expect(measured.get("line") ?? 0, "rows measured").toBeGreaterThan(10);
	}, BUILDING);

	// The GC's campaign setup, on Game Control's Campaign page: its fields, the ready-made names' chips, the season's
	// qualities and their button, and the historical quality's year with its money note, at the toolkit's opening width
	// and its narrowest.
	it("Game Control's Campaign page, its Organization's list open", async () => {
		const before = game.settings.get(SYSTEM_ID, "campaign");
		await game.settings.set(SYSTEM_ID, "campaign", { qualities: ["gritty", "eliteOps", "historical"], year: 1940 });
		const sheet = await game.system.api.openGmToolkit("campaign");
		const findings = [];
		const kinds = [];
		try {
			const page = await waitFor(() => sheet?.rendered && sheet.element.querySelector(".tab[data-tab=campaign].active [data-quality]")?.closest(".tab"), { message: "the Campaign page" });
			for (const width of [820, 480]) {
				sheet.setPosition({ width });
				await frames();
				findings.push(...auditLayout(page).map((finding) => ({ ...finding, path: `campaign page ${width}: ${finding.path}` })));
				kinds.push(...auditLayout(page, { all: true }).map(({ kind }) => kind));
				// The list opens under its field, wholly on the screen, and scrolls only up and down.
				page.querySelector(".spycraft-combo__toggle").click();
				const list = await waitFor(() => page.querySelector(".spycraft-combo__list:popover-open"), { message: "the list open" });
				const field = page.querySelector("[data-campaign-name=organization]").getBoundingClientRect();
				const box = list.getBoundingClientRect();
				expect(box.top >= field.bottom && box.bottom <= window.innerHeight, `the list under its field at ${width}`).toBe(true);
				expect(list.scrollWidth <= list.clientWidth, `the list doesn't scroll sideways at ${width}`).toBe(true);
				page.querySelector(".spycraft-combo__toggle").click();
				await waitFor(() => !list.matches(":popover-open"), { message: "the list shut" });
			}
		} finally {
			sheet.setPosition({ width: 820 });
			sheet.changeTab("agents", "primary", { force: true });
			await sheet.close({ animate: false });
			await game.settings.set(SYSTEM_ID, "campaign", before);
		}
		expect(findings, listed(findings)).toEqual([]);
		// The two quality tags and the button, at both widths, and the Organization's arrow beside its field.
		expect(kinds.filter((kind) => kind === "chip").length, "the chips measured").toBeGreaterThanOrEqual(4);
	});

	// The season's campaign qualities: the genre bank's select and buttons, a chip for each quality ticked, every
	// quality a cell in a grid of several columns (its tick, icon, name and XP pill on a line, its tags, and its
	// description), a conflict's warning, and the foot's XP beside Save. Two qualities that contradict each other, so the
	// warning is drawn too. Bleak's description stands in for an import (invented words, never the book's), with its
	// paragraphs kept.
	it("the campaign qualities window", async () => {
		const { setSetting } = await import("./helpers.js");
		await setSetting("campaign", { qualities: ["historical", "bleak", "spirited"], year: 1940 });
		setBookTextForTests({}, {
			qualities: { bleak: "Stand-in words for a test.\n\nA second paragraph of them.", historical: `Stand-in words naming Table 9.1.\n\n${STAND_IN_TABLE}` },
			// A genre's whole opening, its paragraphs kept (module/rules/genre-text.js).
			genres: { horror: "Stand-in words for a genre's opening, in place of an import.\n\nA second paragraph of them, as the book's run on." }
		});
		try {
			await game.system.api.openCampaign();
			const app = await openWindow(`${SYSTEM_ID}-campaign-qualities`);
			expect(app.element.querySelector(".spycraft-hint--bad"), "the conflict's warning").toBeTruthy();
			const findings = auditLayout(app.element).map((finding) => ({ ...finding, path: `campaign qualities: ${finding.path}` }));
			const kinds = auditLayout(app.element, { all: true }).map(({ kind }) => kind);
			// The audit holds each cell's tick, title and XP pill to one middle (a grid that centres its rows), and the name
			// and its notes beside it (the title's row). Here: the icon is drawn beside them, and the description stands
			// under them all.
			const rows = [...app.element.querySelectorAll(".spycraft-campaign__quality")];
			const cell = (row, kind, off) => findings.push({ kind, path: `campaign qualities: a quality's ${kind}`, text: row.textContent.trim().slice(0, 30), off: Math.round(off * 10) / 10 });
			const middle = (rect) => (rect.top + rect.bottom) / 2;
			let beside = 0;
			for (const row of rows) {
				const name = row.querySelector(".spycraft-campaign__title").getBoundingClientRect();
				const tags = row.querySelector(".spycraft-campaign__tags")?.getBoundingClientRect();
				const nameOnly = row.querySelector(".spycraft-campaign__name").getBoundingClientRect();
				if (tags && Math.abs(middle(tags) - middle(nameOnly)) < 2) beside++;
				const xp = row.querySelector(".spycraft-campaign__xp").getBoundingClientRect();
				const icon = row.querySelector(".spycraft-campaign__icon");
				const iconBox = icon.getBoundingClientRect();
				if (!/qualities\/\w+\.svg/.test(getComputedStyle(icon).maskImage) || iconBox.height < 24) cell(row, "icon", 0);
				const text = row.querySelector(".spycraft-campaign__text").getBoundingClientRect();
				const above = Math.max(iconBox.bottom, xp.bottom, name.bottom);
				if (text.top < above + 2 || text.height < 10) cell(row, "description under its line", text.top - above);
			}
			const columns = new Set(rows.map((row) => Math.round(row.getBoundingClientRect().left))).size;
			const bleak = app.element.querySelector("input[data-quality=bleak]").closest("label");
			expect(bleak.querySelector(".spycraft-campaign__text").textContent, "the imported description").toContain("A second paragraph");
			expect(bleak.querySelector(".spycraft-campaign__text").getClientRects().length > 0 && bleak.querySelector(".spycraft-campaign__text").offsetHeight, "its paragraphs kept").toBeGreaterThan(30);
			// A table the description names, drawn after it as rows in its cell (Table 7.4 under Historical).
			const historical = app.element.querySelector("input[data-quality=historical]").closest("label");
			expect(historical.querySelectorAll(".spycraft-campaign__text .spycraft-book-table tbody tr").length, "the table's rows").toBe(2);
			// A chip for each tick, in the cells' order; pressing one unticks its cell and drops it.
			const chips = () => [...app.element.querySelectorAll("[data-campaign-chosen] .spycraft-campaign__chip")].map((chip) => chip.dataset.quality);
			expect(chips().sort(), "the chips").toEqual(["bleak", "historical", "spirited"]);
			app.element.querySelector("[data-campaign-chosen] [data-quality=spirited]").click();
			await waitFor(() => chips().length === 2, { message: "the chip to go" });
			expect(app.element.querySelector("input[data-quality=spirited]").checked, "spirited unticked").toBe(false);
			app.element.querySelector("input[data-quality=gritty]").click();
			await waitFor(() => chips().includes("gritty"), { message: "a chip for a new tick" });

			// The By genre tab: a card per genre, a chip per quality it suggests, pressed while it's ticked, each with its
			// description as its hint. Pressing one ticks its cell; Add all ticks the rest, and a conflict it makes shows at once.
			app.element.querySelector("[data-action=tab][data-tab=genres]").click();
			const genres = app.element.querySelector("[data-panel=genres]");
			await waitFor(() => genres.classList.contains("active") && !app.element.querySelector("[data-panel=qualities]").classList.contains("active"), { message: "the genres tab shown" });
			findings.push(...auditLayout(app.element).map((finding) => ({ ...finding, path: `campaign qualities, by genre: ${finding.path}` })));
			kinds.push(...auditLayout(genres, { all: true }).map(({ kind }) => kind));
			const genreChips = [...genres.querySelectorAll(".spycraft-campaign__genre-chip")];
			expect(genres.querySelectorAll(".spycraft-campaign__genre").length, "a card per genre").toBe(11);
			expect(genreChips.length, "a chip per suggestion").toBe(50);
			expect(genreChips.every((chip) => chip.dataset.tooltip?.length > 10), "every chip's description").toBe(true);
			const horror = genres.querySelector("[data-genre=horror]");
			// Each card's first paragraph, the import's (horror's stand-in) or ours, between the head and chips, and its page
			// under the chips, the card's last line.
			expect(horror.querySelector(".spycraft-campaign__genre-text").textContent, "the imported paragraph").toContain("Stand-in words for a genre");
			expect(horror.querySelector(":scope > .spycraft-campaign__page-ref").textContent, "its page").toContain("p416");
			for (const card of genres.querySelectorAll(".spycraft-campaign__genre")) {
				const text = card.querySelector(".spycraft-campaign__genre-text");
				const head = card.querySelector(".spycraft-campaign__genre-head").getBoundingClientRect();
				const chipsBox = card.querySelector(".spycraft-campaign__genre-chips").getBoundingClientRect();
				const page = card.lastElementChild;
				const box = text?.getBoundingClientRect();
				if (!box || box.height < 10 || !page.matches(".spycraft-campaign__page-ref") || page.getBoundingClientRect().top < chipsBox.bottom || box.top < head.bottom || box.bottom > chipsBox.top) {
					findings.push({ kind: "genre paragraph", path: `campaign qualities, by genre: ${card.dataset.genre}`, text: text?.textContent.slice(0, 30) ?? "", off: 0 });
				}
			}
			expect(horror.querySelector("[data-quality=bleak]").getAttribute("aria-pressed"), "a ticked quality pressed").toBe("true");
			horror.querySelector("[data-quality=fragile]").click();
			await waitFor(() => app.element.querySelector("input[data-quality=fragile]").checked, { message: "a chip ticking its cell" });
			expect(chips(), "its Selected chip").toContain("fragile");
			expect(app.element.querySelector(".spycraft-hint--bad"), "no conflict yet").toBe(null);
			horror.querySelector("[data-action=applyGenre]").click();
			await waitFor(() => app.element.querySelector("input[data-quality=tense]").checked, { message: "Add all ticking the rest" });
			expect(app.element.querySelector("input[data-quality=fastGrowth]").checked, "every one ticked").toBe(true);
			app.element.querySelector("[data-panel=genres] [data-genre=lightHearted] [data-quality=bulletproof]").click();
			await waitFor(() => app.element.querySelector("[data-campaign-conflicts] .spycraft-hint--bad"), { message: "the conflict a chip makes, at once" });
			await app.close({ animate: false });
			expect(findings, listed(findings)).toEqual([]);
			// Every quality's XP pill and tick were measured, not skipped, in more than one column, with the Selected chips
			// and every genre's chips (60 + 3 + 50).
			expect(rows.length, "the qualities listed").toBe(60);
			expect(columns, "the grid's columns").toBeGreaterThanOrEqual(3);
			expect(beside, "the notes beside their names, where they fit").toBeGreaterThan(20);
			expect(kinds.filter((kind) => kind === "chip").length, "the pills measured").toBeGreaterThan(112);
			expect(kinds.filter((kind) => kind === "line").length, "the chips' rows and the cells' lines measured").toBeGreaterThan(60);
			expect(kinds.filter((kind) => kind === "tick").length, "every cell's tick measured").toBeGreaterThanOrEqual(60);
		} finally {
			forgetBookText();
			await setSetting("campaign", { qualities: [], year: null });
		}
	});

	// The settings menu's Rulebook Importer with text read in, and its twin the Rulebook Setup: short paragraphs with no
	// stacked margins, the importer's status box, and the buttons side by side in one row.
	it("the Rulebook Importer and Rulebook Setup windows", async () => {
		const { BookImportApp } = await import("../../module/importer/BookImportApp.js");
		const { RulebookSetup } = await import("../../module/rulebook/RulebookSetup.js");
		const before = game.settings.get(SYSTEM_ID, "bookText");
		await game.settings.set(SYSTEM_ID, "bookText", "spycraft-v2-pwd-book/book-text.json?1");
		setBookTextForTests({ "feats.layoutA": { page: 1, text: "" }, "feats.layoutB": { page: 2, text: "" } });
		const findings = [];
		try {
			await BookImportApp.open();
			const importer = await waitFor(() => BookImportApp.instance?.rendered && BookImportApp.instance.element.querySelector(".spycraft-book-import__status--have") && BookImportApp.instance, { message: "the importer with text" });
			findings.push(...auditLayout(importer.element).map((finding) => ({ ...finding, path: `importer: ${finding.path}` })));
			// Text with none of the book's named pictures: the count says so, with the hint to read the book again.
			const { BOOK_ART } = await import("../../module/rules/book-art.js");
			expect(importer.element.querySelector(".spycraft-book-import__pictures")?.textContent.trim(), "the pictures' count")
				.toBe(game.i18n.format("spycraft.importer.picturesHave", { count: 0, total: BOOK_ART.length }));
			expect(importer.element.querySelector(".spycraft-book-import__pictures-hint"), "the hint to read the book again").toBeTruthy();
			const buttons = [...importer.element.querySelectorAll(".spycraft-book-import__book--rulebook .form-footer button")];
			expect(buttons.length, "the importer's buttons").toBe(2);
			// A section for each supplement (module/rules/books.js), with no text yet and its own import button.
			const { EXPANSIONS } = await import("../../module/rules/books.js");
			const sections = [...importer.element.querySelectorAll(".spycraft-book-import__book[data-book]")];
			expect(sections.map((section) => section.dataset.book), "the supplements' sections").toEqual(EXPANSIONS.map((book) => book.key));
			for (const section of sections) expect(section.querySelectorAll(".form-footer button").length, `${section.dataset.book}'s buttons`).toBe(1);
			const tops = buttons.map((button) => Math.round(button.getBoundingClientRect().top));
			expect(tops[0], "the importer's buttons on one row").toBe(tops[1]);
			const paragraphs = [...importer.element.querySelectorAll(".spycraft-page p")];
			expect(paragraphs.filter((p) => parseFloat(getComputedStyle(p).marginTop) || parseFloat(getComputedStyle(p).marginBottom)).length, "paragraphs with margins").toBe(0);
			await importer.close({ animate: false });
			await RulebookSetup.open();
			const setup = await waitFor(() => RulebookSetup.instance?.rendered && RulebookSetup.instance, { message: "the rulebook setup" });
			findings.push(...auditLayout(setup.element).map((finding) => ({ ...finding, path: `rulebook setup: ${finding.path}` })));
			await setup.close({ animate: false });
		} finally {
			await game.settings.set(SYSTEM_ID, "bookText", before);
			forgetBookText();
		}
		expect(findings, listed(findings)).toEqual([]);
	});

	// The Create Actor window's rows: radio, icon, name and hint in one label each.
	it("the Create Actor window", async () => {
		let findings = null;
		let measured = 0;
		answerDialog((_dialog, element) => {
			const list = element.querySelector(".spycraft-option-list");
			findings = auditLayout(list).map((finding) => ({ ...finding, path: `create actor: ${finding.path}` }));
			measured = auditLayout(list, { all: true }).length;
			element.querySelector("input[name=option][value=agentBlank]").checked = true;
			return "ok";
		});
		const made = await Actor.implementation.createDialog({ name: "Smoke layout blank agent" });
		await made?.sheet?.close({ animate: false });
		await made?.delete();
		expect(findings, listed(findings ?? [])).toEqual([]);
		expect(measured, "the rows measured").toBeGreaterThan(0);
	});

	// The GC's notice of an agent a player built (M208): its line and its Open the agent button.
	it("the notice of a player's new agent", async () => {
		const { BUILD_NOTICE_FLAG } = await import("../../module/actions/build-notice.js");
		const { postCard, renderCard } = await import("../../module/chat/cards.js");
		const { rendered } = await import("./helpers.js");
		const actor = await makeActor("agent", { name: "Layout Recruit" });
		const text = game.i18n.format("spycraft.builder.notice.card", { user: "Player", name: actor.name });
		const card = await postCard(null, await renderCard("build-notice", { text }), { flags: { [BUILD_NOTICE_FLAG]: { actor: actor.uuid } } });
		const element = await rendered(card, (drawn) => drawn.querySelector("[data-build-notice=sheet]"));
		const findings = [];
		const measured = measure(findings, "build notice", element).length;
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the pieces measured").toBeGreaterThan(0);
	});

	// The class step with the book's pictures, as an import saves them: every class but one has one (a stand-in image
	// here), so the cards with and without line up; the chosen class's header shows its own.
	it("the builder's class step with the book's class pictures", async () => {
		const art = `${SYSTEM_PATH}/assets/icons/macros/test-only.svg`;
		const index = await game.packs.get(packId("classes")).getIndex();
		// One base class other than the Soldier keeps its icon, so the step shows both.
		const bare = [...index.values()].find((entry) => entry.name === "Faceman")._id;
		const pictured = [...index.values()].filter((entry) => entry._id !== bare);
		setBookTextForTests(Object.fromEntries(pictured.map((entry) => [`classes.${entry._id}`, { page: 30, text: "", art }])));
		try {
			const { builder } = await filledBuilder();
			const soldier = [...builder.element.querySelectorAll(".spycraft-builder__card")]
				.find((entry) => entry.querySelector("a")?.textContent.trim() === "Soldier");
			expect(soldier.querySelector("img").getAttribute("src"), "the Soldier card's picture").toBe(art);
			expect(builder.element.querySelector(".spycraft-builder__cards--art"), "the list sized for pictures").toBeTruthy();
			expect(builder.element.querySelectorAll(".spycraft-builder__card img.spycraft-builder__art").length, "cards with pictures").toBeGreaterThan(0);
			expect([...builder.element.querySelectorAll(".spycraft-builder__card img:not(.spycraft-builder__art)")].length, "a card keeping its icon").toBeGreaterThan(0);
			expect(builder.element.querySelector(".spycraft-builder__chosen .spycraft-header__img").getAttribute("src"), "the chosen class's picture").toBe(art);
			const findings = auditLayout(builder.element).map((finding) => ({ ...finding, path: `class art: ${finding.path}` }));
			expect(findings, listed(findings)).toEqual([]);
			// The description step's tick to take the picture as the portrait: a tick and its words in one label.
			await redraw(builder, () => click(builder, "[data-action=goStep][data-step=description]"));
			const portrait = await waitFor(() => builder.element.querySelector(".spycraft-builder__portrait"), { message: "the portrait tick" });
			const tickFindings = auditLayout(portrait).map((finding) => ({ ...finding, path: `portrait tick: ${finding.path}` }));
			expect(tickFindings, listed(tickFindings)).toEqual([]);
			expect(auditLayout(portrait, { all: true }).filter(({ kind }) => kind === "tick").length, "the tick measured").toBeGreaterThan(0);
			await builder.close();
		} finally {
			forgetBookText();
		}
	}, BUILDING);

	// The Class step's ability choices (M209): Fight On's select at creation, and at Soldier 6 in level mode Fight On's
	// three, Weapon Specialist's option and its own proficiency.
	it("the builder's class ability choices", async () => {
		const { builder, goTo } = await filledBuilder();
		await goTo("class");
		const block = await waitFor(() => builder.element.querySelector("[data-ability-picks]"), { message: "the Soldier's choices" });
		const findings = [];
		// Fight On's one select beside its name holds nothing the audit measures (a select's words can't be read), so only
		// its findings count here; the level's five selects below are measured.
		measure(findings, "class picks", block);
		await builder.close();

		const actor = await makeActor("agent", { name: "Layout Veteran", system: { proficiencies: ["rifle", "handgun"] } });
		const [soldier] = await giveItems(actor, "classes", "Soldier");
		await actor.update({ "system.advancement": Array.from({ length: 5 }, () => ({ class: soldier.id, vitality: 6, attribute: "" })), "system.xp": 35000 });
		AgentBuilder.open(actor, { mode: "level" });
		const level = await builderWindow(windowId(actor, "level"));
		await redraw(level, () => click(level, "[data-action=goStep][data-step=class]"));
		const picks = await waitFor(() => level.element.querySelector("[data-ability-picks]"), { message: "Soldier 6's choices" });
		expect(picks.querySelectorAll("select[data-ability-pick]").length, "Fight On's 3, Weapon Specialist's and its proficiency").toBe(5);
		expect(measure(findings, "level class picks", picks).length, "the level's choices measured").toBeGreaterThan(0);
		// The level gone to the Scout instead: the Soldier's open choices in their own panel.
		await redraw(level, () => level.element.querySelector(".spycraft-builder__card[data-name=\"Scout\"] [data-action=chooseLevelClass]").click());
		const other = await waitFor(() => level.element.querySelector(`[data-ability-picks][data-item-id="${soldier.id}"]`)?.closest(".spycraft-panel"),
			{ message: "the Soldier's open choices beside the Scout" });
		expect(measure(findings, "other class picks", other).length, "the other class's choices measured").toBeGreaterThan(0);
		expect(findings, listed(findings)).toEqual([]);
		await level.close();
	}, BUILDING);

	// The Origin step's typed answer (Clergyman's religion, F-333) and a tie's select (Reliable, F-301), and the
	// Specialty's own sheet on an agent with the answer's field.
	it("the builder's origin answers and ties", async () => {
		const actor = await makeActor("agent", { system: { attributes: { str: { base: 13 }, dex: { base: 14 }, con: { base: 12 }, int: { base: 12 }, wis: { base: 12 }, cha: { base: 12 } } } });
		const sheet = await renderSheet(actor);
		await click(sheet, "[data-action=openBuilder]");
		const builder = await builderWindow(windowId(actor));
		await redraw(builder, () => click(builder, "[data-action=goStep][data-step=origin]"));
		for (const [type, name] of [["talent", "Reliable"], ["specialty", "Clergyman"]]) {
			await redraw(builder, () => builder.element.querySelector(`[data-name="${name}"] [data-action=chooseOrigin][data-type=${type}]`).click());
		}
		const findings = [];
		for (const name of ["Reliable", "Clergyman"]) {
			const list = await waitFor(() => builder.element.querySelector(`[data-name="${name}"] .spycraft-builder__grants`), { message: `${name}'s benefits` });
			// A row of a benefit and its select holds nothing the audit measures (a select's words can't be read), as Fight
			// On's above: the whole card is audited, its rows among it, and its header counted.
			expect(measure(findings, `origin ${name}`, list.closest("[data-origin-card]")).length, `${name}'s card measured`).toBeGreaterThan(0);
		}
		await builder.close();
		const [clergyman] = await giveItems(actor, "specialties", "Clergyman");
		const form = await renderSheet(actor.items.get(clergyman.id));
		const read = await waitFor(() => form.element.querySelector(".spycraft-item-read__lines"), { message: "the Specialty's benefits" });
		expect(read.querySelector("input[type=text]"), "the answer's field").toBeTruthy();
		// The answer's row holds words and a field, which no check measures: the whole sheet is audited, its rows among it.
		expect(measure(findings, "Clergyman sheet", form.element).length, "the sheet measured").toBeGreaterThan(0);
		await form.close();
		expect(findings, listed(findings)).toEqual([]);
	}, BUILDING);

	// The focuses panel's heading with Depth of Study's free fortes beside the free focuses (F-189), on the agent file's
	// Career tab and the Classic record's Skills tab.
	it("the focuses panel's free fortes", async () => {
		const { onModern, giveFeats, linked } = await import("./helpers.js");
		const actor = await makeActor("agent", { ...linked, name: "Layout fortes" });
		const [cls] = await giveItems(actor, "classes", "Soldier");
		await actor.update({ "system.advancement": [{ class: cls.id, vitality: 0, attribute: "" }] });
		const [depth] = await giveFeats(actor, ["Depth of Study"]);
		await depth.update({ "system.choice": "fortes" });
		await waitFor(() => actor.system.fortePool?.total === 2, { message: "the free fortes" });
		await onModern(actor);
		const sheet = await renderSheet(actor);
		const tab = await openTab(sheet, "career");
		const findings = [];
		const heading = await waitFor(() => [...tab.querySelectorAll(".spycraft-heading")].find((entry) => entry.textContent.includes(game.i18n.format("spycraft.agent.fortePool", { remaining: 2, total: 2 }))),
			{ message: "the fortes line" });
		// The panel is drawn in edit mode alone (focuses are chosen at level-up), once the file has powered up.
		await setEditMode(sheet, true);
		await waitFor(() => !sheet.element.classList.contains("spycraft-ops--boot"), { message: "the sheet powered up" });
		expect(measure(findings, "focuses heading", heading.parentElement).length, "the heading measured").toBeGreaterThan(0);
		await sheet.close();
		expect(findings, listed(findings)).toEqual([]);
	}, BUILDING);

	// The feats step with a repeatable feat taken, whose row offers Take again beside its pressed button (M138).
	it("the builder's feat rows with a repeatable feat taken", async () => {
		const { builder, goTo } = await filledBuilder();
		await goTo("feats");
		const row = () => builder.element.querySelector("[data-feat-row][data-name='Toughness']");
		await redraw(builder, () => row().querySelector("[data-action=addFeat]").click());
		const again = await waitFor(() => row()?.querySelector("[data-action=addFeat]"), { message: "Take again on the Toughness row" });
		expect(again.textContent.trim()).toBe(game.i18n.localize("spycraft.builder.takeAgain"));
		const findings = auditLayout(row()).map((finding) => ({ ...finding, path: `feats: ${finding.path}` }));
		expect(findings, listed(findings)).toEqual([]);
		expect(auditLayout(row(), { all: true }).length, "the row measured").toBeGreaterThan(0);
		// Two more copies reach Toughness's 3, and Take again goes.
		await redraw(builder, () => row().querySelector("[data-action=addFeat]").click());
		await redraw(builder, () => row().querySelector("[data-action=addFeat]").click());
		await waitFor(() => !row()?.querySelector("[data-action=addFeat]"), { message: "no Take again at 3 copies" });
		// Weapon Focus owned, with its proficiency's select in the owned list (M209).
		await redraw(builder, () => builder.element.querySelector("[data-feat-row][data-name='Weapon Focus'] [data-action=addFeat]").click());
		// The list, not the row: the audit measures the rows inside what it's given, never that element's own.
		const owned = await waitFor(() => builder.element.querySelector(".spycraft-builder__owned [data-feat-pick]")?.closest("ul"), { message: "Weapon Focus's pick" });
		const ownedFindings = auditLayout(owned).map((finding) => ({ ...finding, path: `feats owned: ${finding.path}` }));
		expect(ownedFindings, listed(ownedFindings)).toEqual([]);
		expect(auditLayout(owned, { all: true }).length, "the owned row measured").toBeGreaterThan(0);
	}, BUILDING);

	// The feat tree view (M164): the Style tree's bands with their stubs, its loose feats, a taken feat selected and the
	// panel's buttons, the tabs, and the List/Tree switch.
	it("the builder's feat tree view", async () => {
		const { builder, restore } = await featTreeBuilder();
		try {
			const findings = auditLayout(builder.element).map((finding) => ({ ...finding, path: `feat tree: ${finding.path}` }));
			expect(findings, listed(findings)).toEqual([]);
			const tree = builder.element.querySelector(".spycraft-feat-tree");
			expect(tree.querySelector(".spycraft-feat-tree__node--stub"), "a stub drawn").toBeTruthy();
			expect(tree.querySelector(".spycraft-feat-tree__detail [data-action=removeItem]"), "the panel's Selected button").toBeTruthy();
			// A pass means something: the nodes, the tabs and the panel's rows were measured, not skipped.
			const measured = auditLayout(tree, { all: true });
			const inside = (selector) => measured.filter(({ path }) => path.includes(selector)).length;
			expect(measured.length, "the tree measured").toBeGreaterThan(tree.querySelectorAll("[data-feat-node]").length);
			expect(inside("spycraft-feat-tree__node"), "nodes measured").toBeGreaterThan(10);
			expect(inside("spycraft-catalog__source"), "tabs measured").toBeGreaterThanOrEqual(13);
			expect(auditLayout(builder.element.querySelector(".spycraft-builder__views"), { all: true }).length, "the view switch measured").toBeGreaterThan(0);
			// A martial arts style marked (p189): the filter bar's select beside its search box, the steps' tags on the
			// Unarmed Combat nodes, and the panel's list of the four with the progress under it.
			await redrawStep(builder, () => click(builder, "[data-action=pickFeatTree][data-tree=unarmedCombat]"));
			await redrawStep(builder, () => {
				const style = builder.element.querySelector(".spycraft-builder__filters select[data-feat-filter=style]");
				style.value = "karate";
				style.dispatchEvent(new Event("input", { bubbles: true }));
			});
			await frames();
			const styled = auditLayout(builder.element).map((finding) => ({ ...finding, path: `feat tree with a style: ${finding.path}` }));
			expect(styled, listed(styled)).toEqual([]);
			expect(builder.element.querySelectorAll(".spycraft-feat-tree [data-style-step]").length, "the style's nodes marked").toBeGreaterThanOrEqual(4);
			expect(builder.element.querySelectorAll("[data-style=karate] .spycraft-feat-tree__jumps > li").length, "the steps listed").toBe(4);
			const styleMeasured = auditLayout(builder.element, { all: true });
			const styleInside = (selector) => styleMeasured.filter(({ path }) => path.includes(selector)).length;
			expect(styleInside("spycraft-builder__filters"), "the filter bar measured").toBeGreaterThan(0);
			expect(styleInside("spycraft-feat-tree__jumps"), "the steps' rows measured").toBeGreaterThan(0);
		} finally {
			await restore();
		}
	}, BUILDING);

	// The feat tree window (M165): on an agent, the Style tree's bands, stubs and loose feats with a feat selected and its
	// "Add to" button; plain, with no agent; and its ways in: the Catalog Browser's Tree button beside the search box, and
	// a feat sheet's "Show in the feat tree".
	it("the feat tree window and its ways in (M165)", async () => {
		const { FeatTreeApp } = await import("../../module/apps/FeatTreeApp.js");
		const { fromPack, giveItems } = await import("./harness.js");
		const findings = [];
		const audit = (where, element) => findings.push(...auditLayout(element).map((finding) => ({ ...finding, path: `${where}: ${finding.path}` })));
		const actor = await makeActor("agent", { system: { attributes: { int: { base: 14 }, wis: { base: 14 }, cha: { base: 14 } } } });
		const [soldier] = await giveItems(actor, "classes", "Soldier");
		await actor.update({ "system.advancement": [{ class: soldier.id, vitality: 12, attribute: "" }] });
		const app = await FeatTreeApp.open({ actor, tree: "style" });
		const node = await waitFor(() => app.element.querySelector(".spycraft-feat-tree [data-feat-node][data-state=available]:not(.spycraft-feat-tree__node--stub)"), { message: "a Style feat to take" });
		await redraw(app, () => node.click());
		await waitFor(() => app.element.querySelector("[data-action=addToAgent]"), { message: "the Add button" });
		await frames();
		audit("feat tree window", app.element);
		const tree = app.element.querySelector(".spycraft-feat-tree");
		expect(tree.querySelector(".spycraft-feat-tree__node--stub"), "a stub drawn").toBeTruthy();
		expect(tree.querySelector(".spycraft-feat-tree__loose [data-feat-node]"), "loose feats drawn").toBeTruthy();
		const measured = auditLayout(app.element, { all: true });
		const inside = (selector) => measured.filter(({ path }) => path.includes(selector)).length;
		expect(inside("spycraft-feat-tree__node"), "nodes measured").toBeGreaterThan(10);
		expect(inside("spycraft-catalog__source"), "tabs measured").toBeGreaterThanOrEqual(13);
		expect(inside("spycraft-feat-tree__actions"), "the Add button measured").toBeGreaterThan(0);
		expect(inside("spycraft-feat-tree-app__intro"), "the agent's line measured").toBeGreaterThan(0);

		// A martial arts style marked (p189): the select on the agent's line, the steps' tags on the Unarmed Combat nodes,
		// and the panel's list of the four with the progress under it, over a feat selected.
		await redraw(app, () => app.element.querySelector("[data-action=pickFeatTree][data-tree=unarmedCombat]").click());
		await redraw(app, () => app.markStyle("karate"));
		await redraw(app, () => app.element.querySelector("[data-style=karate] .spycraft-feat-tree__jumps [data-action=pickFeatNode]").click());
		await frames();
		audit("feat tree window with a style", app.element);
		expect(app.element.querySelector("select[data-feat-style]").value, "the style chosen").toBe("karate");
		expect(app.element.querySelectorAll(".spycraft-feat-tree [data-style-step]").length, "the style's nodes marked").toBeGreaterThanOrEqual(4);
		expect(app.element.querySelectorAll("[data-style=karate] .spycraft-feat-tree__jumps > li").length, "the steps listed").toBe(4);
		const styleMeasured = auditLayout(app.element, { all: true });
		expect(styleMeasured.filter(({ path }) => path.includes("spycraft-feat-tree__jumps")).length, "the steps' rows measured").toBeGreaterThan(0);
		await redraw(app, () => app.markStyle(""));

		await FeatTreeApp.open({ actor: null, tree: "style" });
		await redraw(app, () => app.element.querySelector(".spycraft-feat-tree [data-feat-node]:not(.spycraft-feat-tree__node--stub)").click());
		await frames();
		audit("plain feat tree window", app.element);
		expect(app.element.querySelector(".spycraft-feat-tree--plain"), "the plain tree").toBeTruthy();
		await app.close({ animate: false });

		await game.system.api.openCatalog("feats");
		const catalog = await openWindow(CatalogBrowser.DEFAULT_OPTIONS.id);
		const line = await waitFor(() => catalog.source === "feats" && catalog.element.querySelector("[data-action=openFeatTree]")?.closest(".spycraft-catalog__search-line"), { message: "the Tree button" });
		audit("catalog's search line", line);
		// The audit's field check leaves out a control with no box of its own, as the Clear and Tree buttons draw in some
		// themes, so their height is held to the search box's here.
		const searchHeight = line.querySelector("input[type=search]").getBoundingClientRect().height;
		for (const button of line.querySelectorAll("button")) {
			expect(Math.abs(button.getBoundingClientRect().height - searchHeight) <= 1, `${button.textContent.trim()} is the search box's height`).toBe(true);
		}
		await catalog.close({ animate: false });

		const feat = await fromPack("feats", node.dataset.name);
		await feat.sheet.render({ force: true });
		const link = await waitFor(() => feat.sheet.rendered && feat.sheet.element.querySelector(".spycraft-feat__tree-link"), { message: "Show in the feat tree" });
		audit("feat sheet", feat.sheet.element);
		expect(auditLayout(link, { all: true }).length, "the link measured").toBeGreaterThan(0);
		await feat.sheet.close({ animate: false });
		expect(findings, listed(findings)).toEqual([]);
	}, BUILDING);

	// The Back's Interests given up with its button, the GC's Hidden tags on the Dossier, and the builder's Discredited
	// fall (M139).
	it("the Interests given up, a hidden Subplot's tags and the builder's Discredited row (M139)", async () => {
		const actor = await premadeAgent();
		await actor.update({ "system.interestsGivenUp": 1 });
		const { createInOrder } = await import("./harness.js");
		// In order: the server makes a multi-create's documents in any order.
		const [amnesia, hidden, kept] = await createInOrder(actor, "Item", [
			{ type: "subplot", name: "Lost Week", system: { kind: "amnesia" } },
			{ type: "subplot", name: "Old Enemy", system: { kind: "nemesis" } },
			{ type: "subplot", name: "Later", system: { kind: "wanted", hidden: true } }
		]);
		await amnesia.update({ "system.hides": hidden.id });
		await waitFor(() => hidden.system.hidden, { message: "the Subplot hidden" });
		await actor.update({ "flags.core.sheetClass": Object.keys(CONFIG.Actor.sheetClasses.agent).find((key) => key.endsWith("ClassicAgentSheet")) });
		const sheet = await renderSheet(actor);
		await openTab(sheet, "back");
		const line = sheet.element.querySelector("[data-action=giveUpInterest]")?.closest(".spycraft-line");
		expect(line, "the Interests given up line").toBeTruthy();
		const tags = [...sheet.element.querySelectorAll(".spycraft-tag")].filter((tag) => tag.textContent.trim() === game.i18n.localize("spycraft.subplot.amnesia.hiddenTag"));
		expect(tags.length, "a Hidden tag for each").toBe(2);
		expect(tags.some((tag) => tag.dataset.action === "revealSubplot"), "the one kept for later reveals").toBe(true);
		const findings = auditLayout(sheet.element).map((finding) => ({ ...finding, path: `back: ${finding.path}` }));
		const measured = [line, ...tags.map((tag) => tag.parentElement)].reduce((sum, element) => sum + auditLayout(element, { all: true }).length, 0);
		await sheet.close({ animate: false });
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the new pieces measured").toBeGreaterThan(1);
		expect(kept.system.hidden).toBe(true);

		const { builder, goTo } = await filledBuilder();
		await goTo("subplots");
		await redraw(builder, () => click(builder, "[data-action=addSubplot]"));
		await redraw(builder, () => change(builder.element.querySelector("select[name$='.system.kind']"), "discredited"));
		const row = builder.element.querySelector("input[name$='.system.drop']")?.closest("fieldset");
		expect(row, "the Discredited row").toBeTruthy();
		const rowFindings = auditLayout(row).map((finding) => ({ ...finding, path: `subplots: ${finding.path}` }));
		expect(rowFindings, listed(rowFindings)).toEqual([]);
	}, BUILDING);

	// The gear step's picker, with every entry showing, a held weapon's pressed button and a row's details, on each tab.
	it("the gear picker's tabs", async () => {
		const { builder, goTo } = await filledBuilder();
		await goTo("gear");
		await click(builder, "[data-action=openGearPicker]");
		const picker = await waitFor(() => [...foundry.applications.instances.values()]
			.find((app) => app.id.includes("gear-picker") && app.rendered && app.host?.id === builder.id), { message: "the gear picker" });
		await redraw(picker, () => {
			const fits = picker.element.querySelector(".spycraft-gear-picker__fits");
			fits.checked = false;
			fits.dispatchEvent(new Event("change", { bubbles: true }));
			picker.render();
		});
		const first = () => picker.element.querySelector(".spycraft-gear-picker__row:not([hidden])");
		await redraw(picker, () => first().querySelector("[data-action=choose][data-source=possession]").click());
		// Every row offers Another, which a filled build may have no room left to show.
		const state = picker.host.state.bind(picker.host);
		picker.host.state = () => {
			const pick = state();
			return {
				...pick,
				stateOf: (entry) => {
					const row = pick.stateOf(entry);
					return { ...row, buttons: [...row.buttons, anotherButton("possession", game.i18n.localize("spycraft.gearPicker.another"), "")] };
				}
			};
		};
		await redraw(picker, () => picker.render());
		const findings = [];
		const measured = new Map();
		for (const tab of ["weapons", "armor", "electronic", "kits", "vehicles"]) {
			if (picker.tab !== tab) await redraw(picker, () => click(picker, `[data-action=pickTab][data-tab=${tab}]`));
			first().querySelector(".spycraft-catalog__title").click();
			await waitFor(() => picker.element.querySelector(".spycraft-gear-picker__detail-title"), { message: `a ${tab} row's details` });
			for (const { kind } of measure(findings, tab, picker.element)) measured.set(kind, (measured.get(kind) ?? 0) + 1);
		}
		// A service pistol's details with the book's picture of its kind (a stand-in), under its own icon; with no import,
		// none. The rows never show it.
		const { setBookArtForTests } = await import("../../module/importer/book-art.js");
		const art = `${SYSTEM_PATH}/assets/icons/macros/test-only.svg`;
		const showPistol = async () => {
			if (picker.tab !== "weapons") await redraw(picker, () => click(picker, "[data-action=pickTab][data-tab=weapons]"));
			const search = picker.element.querySelector(".spycraft-gear-picker__search");
			search.value = "Beretta 92";
			search.dispatchEvent(new Event("input", { bubbles: true }));
			picker.element.querySelector(".spycraft-gear-picker__row[data-name='Beretta 92, 9mm P'] .spycraft-catalog__title").click();
			await waitFor(() => picker.element.querySelector(".spycraft-gear-picker__detail-title")?.textContent === "Beretta 92, 9mm P", { message: "the pistol's details" });
		};
		forgetBookText();
		try {
			await showPistol();
			expect(picker.element.querySelector(".spycraft-gear-picker__kind"), "no kind picture with no import").toBeNull();
			await setBookArtForTests({ "weapon.pistol": art });
			await redraw(picker, () => picker.render());
			await showPistol();
			const kind = await waitFor(() => picker.element.querySelector(".spycraft-gear-picker__kind img"), { message: "the pistol's kind picture" });
			expect(kind.getAttribute("src")).toBe(art);
			expect(picker.element.querySelector(".spycraft-gear-picker__detail-img"), "the pistol's own icon stays").toBeTruthy();
			expect(picker.element.querySelector(".spycraft-gear-picker__row .spycraft-gear-picker__kind"), "not in the rows").toBeNull();
			findings.push(...auditLayout(picker.element.querySelector(".spycraft-gear-picker__detail")).map((finding) => ({ ...finding, path: `kind picture: ${finding.path}` })));
		} finally {
			forgetBookText();
		}
		await builder.close({ animate: false });
		expect(findings, listed(findings)).toEqual([]);
		// The tabs, chips, row buttons and the "fits" tick were measured, not skipped.
		expect([...measured.values()].reduce((sum, count) => sum + count, 0), "pieces measured").toBeGreaterThan(40);
		expect(measured.get("tick") ?? 0, "the fits tick").toBeGreaterThan(0);
	}, BUILDING);

	// The catalog browser, on a list with chips, one of them chosen so the pressed pill is measured too.
	it("the catalog browser", async () => {
		await game.system.api.openCatalog("weapons");
		const app = await openWindow(CatalogBrowser.DEFAULT_OPTIONS.id);
		await waitFor(() => app.source === "weapons" && app.element.querySelector(".spycraft-catalog__row"), { message: "the weapon rows" });
		const chip = app.element.querySelector(".spycraft-catalog__chip");
		chip.click();
		await waitFor(() => chip.getAttribute("aria-pressed") === "true", { message: "the chip chosen" });
		const findings = auditLayout(app.element).map((finding) => ({ ...finding, path: `catalog: ${finding.path}` }));
		const chips = auditLayout(app.element, { all: true }).filter(({ kind, path }) => kind === "chip" && path.includes("spycraft-catalog__chip"));
		await app.close({ animate: false });
		expect(findings, listed(findings)).toEqual([]);
		expect(chips.length, "the chips measured").toBeGreaterThan(1);
	}, BUILDING);

	// Every sheet, on both layouts, on every tab. The agent is a premade, so its tabs hold real gear, foci and levels.
	for (const type of ["agent", "npc", "organization", "vehicle"]) {
		it(`the ${type} sheets' tabs`, async () => {
			const actor = type === "agent" ? await premadeAgent() : await makeActor(type);
			const findings = [];
			let measured = 0;
			for (const sheetClass of Object.keys(CONFIG.Actor.sheetClasses[type])) {
				await actor.update({ "flags.core.sheetClass": sheetClass });
				const sheet = await renderSheet(actor);
				const name = sheetClass.split(".").pop();
				for (const { id } of sheet.constructor.TABS?.primary?.tabs ?? [{}]) {
					if (id) await openTab(sheet, id);
					measured += measure(findings, `${name} ${id ?? ""}`, sheet.element).length;
				}
				await sheet.close({ animate: false });
			}
			expect(findings, listed(findings)).toEqual([]);
			expect(measured, "pieces measured").toBeGreaterThan(20);
		}, BUILDING);
	}

	// The Stat block tab's Qualities rows that other entries stand for, on both layouts: each names its feats, scores or
	// skills, gives the limit (the skills over it, in the warning colour), and holds a button to the panel that edits them.
	it("the NPC's Qualities rows from its feats, attributes and skilled skills", async () => {
		const npc = await makeActor("npc", {
			system: { skilled: ["athletics", "notice", "sneak", "bluff"].map((skill, i) => ({ skill, grade: 5 - i, focus: "" })) }
		});
		await npc.update({ "system.attributes.str.base": 14 });
		await giveItems(npc, "feats", ["Iron Will", "Charmer"]);
		const findings = [];
		const problems = [];
		for (const sheetClass of Object.keys(CONFIG.Actor.sheetClasses.npc)) {
			await npc.update({ "flags.core.sheetClass": sheetClass });
			const sheet = await renderSheet(npc);
			const name = sheetClass.split(".").pop();
			await openTab(sheet, "build");
			const table = sheet.element.querySelector(".spycraft-tab.active .spycraft-npc-qualities");
			const rows = table.querySelectorAll(".spycraft-npc-qualities__derived");
			if (rows.length !== 3) problems.push(`${name}: ${rows.length} of 3 derived rows drawn`);
			if (!table.querySelector(".spycraft-npc-qualities__derived .spycraft-warning-text")) problems.push(`${name}: the skills over the limit aren't flagged`);
			findings.push(...auditLayout(table).map((finding) => ({ ...finding, path: `${name}: ${finding.path}` })));
			await sheet.close({ animate: false });
		}
		expect(problems, problems.join("\n")).toEqual([]);
		expect(findings, listed(findings)).toEqual([]);
	}, BUILDING);

	// The agent sheets' tools, once the title bar's menu (M190): the Classic record's row under its Action Dice, and the
	// agent file's row atop its Field tab. An agent has no drained-level buttons (M191).
	it("the agent sheets' tool rows (M190)", async () => {
		const agent = await makeActor("agent", { name: "Layout Tools" });
		await agent.update({ "system.drained": 1 });
		const findings = [];
		const problems = [];
		for (const sheetClass of Object.keys(CONFIG.Actor.sheetClasses.agent)) {
			await agent.update({ "flags.core.sheetClass": sheetClass });
			const sheet = await renderSheet(agent);
			const name = sheetClass.split(".").pop();
			const classic = /classic/i.test(sheetClass);
			await openTab(sheet, classic ? "front" : "main");
			const row = sheet.element.querySelector(`.spycraft-tab.active ${classic ? ".spycraft-record__tools" : ".spycraft-file-tools"}`);
			const count = row?.querySelectorAll("button").length ?? 0;
			if (count !== (classic ? 6 : 3)) problems.push(`${name}: ${count} tool buttons drawn`);
			if (row && !auditLayout(row.parentElement, { all: true }).length) problems.push(`${name}: nothing measured`);
			if (row) findings.push(...auditLayout(row.parentElement).map((finding) => ({ ...finding, path: `${name} tools: ${finding.path}` })));
			await sheet.close({ animate: false });
		}
		expect(problems, problems.join("\n")).toEqual([]);
		expect(findings, listed(findings)).toEqual([]);
	}, BUILDING);

	// The NPC sheets' dice row over the In play buttons, and the Stat block tab's Copy and Import row, on both layouts:
	// once entries in the title bar's menu (M189).
	it("the NPC sheets' dice row and stat block row (M189)", async () => {
		const npc = await makeActor("npc", { name: "Layout Dice", system: { category: "special" } });
		await npc.update({ "system.drained": 1 });
		const findings = [];
		const problems = [];
		for (const sheetClass of Object.keys(CONFIG.Actor.sheetClasses.npc)) {
			await npc.update({ "flags.core.sheetClass": sheetClass });
			const sheet = await renderSheet(npc);
			const name = sheetClass.split(".").pop();
			await setEditMode(sheet, true);
			await openTab(sheet, "combat");
			// The Classic sheet's Combat tab draws the dice over the In play buttons; the NPC file (M204) its dice on the rail and
			// the GC's other buttons atop its Field tab.
			const file = !/classic/i.test(sheetClass);
			// The file's panels power up as it opens; the audit reads them once they're lit.
			if (file) await waitFor(() => !sheet.element.classList.contains("spycraft-ops--boot"), { message: "the file powered up" });
			const panel = sheet.element.querySelector(file ? ".spycraft-file-rail .spycraft-dice-tray" : ".spycraft-tab.active .spycraft-npc-play");
			const dice = panel?.querySelectorAll(file ? ".spycraft-dice-tray__spend button" : ".spycraft-npc-play__dice button").length ?? 0;
			if (dice !== 6) problems.push(`${name}: ${dice} of 6 dice buttons drawn`);
			const others = file ? ".spycraft-tab.active .spycraft-file-tools button" : ".spycraft-tab.active .spycraft-npc-play__buttons:not(.spycraft-npc-play__dice) button";
			if (!sheet.element.querySelector(others)) problems.push(`${name}: no In play buttons beside the dice`);
			if (file) findings.push(...auditLayout(sheet.element.querySelector(".spycraft-file-tools")).map((finding) => ({ ...finding, path: `${name} tools: ${finding.path}` })));
			const measured = (root) => auditLayout(root, { all: true }).length;
			if (panel && !measured(panel)) problems.push(`${name}: nothing measured in the dice row`);
			if (panel) findings.push(...auditLayout(panel).map((finding) => ({ ...finding, path: `${name} dice row: ${finding.path}` })));
			await openTab(sheet, "build");
			const tools = sheet.element.querySelector(".spycraft-tab.active .spycraft-npc__statblock-tools");
			if (tools?.querySelectorAll("button").length !== 2) problems.push(`${name}: ${tools?.querySelectorAll("button").length ?? 0} of 2 stat block buttons drawn`);
			if (tools && !measured(tools.parentElement)) problems.push(`${name}: nothing measured on the Stat block tab`);
			if (tools) findings.push(...auditLayout(tools.parentElement).map((finding) => ({ ...finding, path: `${name} stat block row: ${finding.path}` })));
			await sheet.close({ animate: false });
		}
		expect(problems, problems.join("\n")).toEqual([]);
		expect(findings, listed(findings)).toEqual([]);
	}, BUILDING);

	// The NPC's Disposition tab with characters to feel about, on both layouts: each portrait on its row's middle beside
	// its name, the GC's three buttons in one row, and the Notes tab's edit button clear of any scrollbar however long
	// the notes run.
	it("the NPC's Disposition rows and buttons, and its Notes' edit button", async () => {
		const { addDispositionToward } = await import("../../module/actions/disposition.js");
		const npc = await makeActor("npc", {
			system: { notes: Array.from({ length: 60 }, (_, i) => `<p>Layout note ${i}, long enough to run well across the tab.</p>`).join("") }
		});
		await addDispositionToward(npc, await makeActor("agent", { name: "Layout Ally" }));
		await addDispositionToward(npc, await makeActor("npc", { name: "Layout Rival" }));
		const findings = [];
		const problems = [];
		for (const sheetClass of Object.keys(CONFIG.Actor.sheetClasses.npc)) {
			await npc.update({ "flags.core.sheetClass": sheetClass });
			const sheet = await renderSheet(npc);
			const name = sheetClass.split(".").pop();
			await openTab(sheet, "disposition");
			const tab = sheet.element.querySelector(".spycraft-tab.active[data-tab=disposition]");
			findings.push(...auditLayout(tab).map((finding) => ({ ...finding, path: `${name} disposition: ${finding.path}` })));
			const rows = [...tab.querySelectorAll(".spycraft-disposition tbody tr")];
			if (rows.length < 2) problems.push(`${name}: ${rows.length} disposition rows drawn`);
			for (const row of rows) {
				const img = row.querySelector(".spycraft-disposition__who > img").getBoundingClientRect();
				const words = row.querySelector(".spycraft-disposition__name").getBoundingClientRect();
				const box = row.getBoundingClientRect();
				const off = (img.top + img.bottom) / 2 - (box.top + box.bottom) / 2;
				if (Math.abs(off) > 1) problems.push(`${name}: a portrait sits ${off}px off its row's middle`);
				if (img.height < 32) problems.push(`${name}: a portrait is ${img.height}px tall`);
				if (words.left < img.right) problems.push(`${name}: a name sits under its portrait`);
			}
			const buttons = [...tab.querySelectorAll(".spycraft-disposition__actions > button")];
			if (buttons.length !== 3) problems.push(`${name}: ${buttons.length} of the GC's buttons drawn`);
			if (new Set(buttons.map((button) => Math.round(button.getBoundingClientRect().top))).size > 1) problems.push(`${name}: the GC's buttons are on more than one line`);
			await openTab(sheet, "notes");
			const notes = sheet.element.querySelector(".spycraft-tab.active[data-tab=notes]");
			const toggle = notes.querySelector("prose-mirror > button.toggle");
			const content = notes.querySelector("prose-mirror .editor-content");
			const right = notes.getBoundingClientRect().left + notes.clientLeft + notes.clientWidth;
			if (!toggle?.getBoundingClientRect().width) problems.push(`${name}: the notes' edit button isn't laid out`);
			else if (toggle.getBoundingClientRect().right > right) problems.push(`${name}: the notes' edit button runs ${toggle.getBoundingClientRect().right - right}px under the tab's scrollbar`);
			if (content.scrollHeight > content.clientHeight + 1) problems.push(`${name}: the notes scroll inside the editor, under its edit button`);
			if (notes.scrollHeight <= notes.clientHeight) problems.push(`${name}: the long notes don't scroll the tab`);
			await sheet.close({ animate: false });
		}
		expect(findings, listed(findings)).toEqual([]);
		expect(problems).toEqual([]);
	}, BUILDING);

	// The agent file's rail, card and Field tab (M149, M150), with three conditions and an injury, a firearm, armor worn
	// and a stance feat so every row is drawn: both looks, at the default width and at 720 (where the rail is a strip over
	// the card), in play and in edit mode. The skills list shows All, so every row is measured.
	it("the agent file's rail, card and Field tab, in both looks", async () => {
		const { giveFeats, onModern } = await import("./helpers.js");
		const { giveItems } = await import("./harness.js");
		const { addStatus } = await import("../../module/actions/conditions.js");
		const actor = await onModern(await premadeAgent());
		await actor.update({
			"system.details.codeName": "Kestrel", "system.stress": 3, "system.injuries": [{ key: "brokenLimb", limb: "arm", missions: 2 }],
			// Attribute damage held, so its fields under the strip (edit mode) are drawn with held cells.
			"system.attributeDamage.str.temporary": 2, "system.attributeDamage.dex.permanent": 1
		});
		for (const id of ["fatigued", "flanked", "shaken1"]) await addStatus(actor, id, { swap: false });
		const [pistol] = await giveItems(actor, "weapons", "Beretta 92, 9mm P");
		const [vest] = await giveItems(actor, "armor", "Tactical vest");
		await vest.update({ "system.worn": true });
		await giveFeats(actor, ["Vital Points Basics"]);
		await waitFor(() => actor.system.rules.some((rule) => rule.kind === "stance"), { message: "the feat's stance" });
		// A Talent and a Specialty that share an action, so the Actions' groups hold a merged button under two names.
		await giveItems(actor, "talents", "Witty");
		await giveItems(actor, "specialties", "Playboy");
		await waitFor(() => actor.system.rules.filter((rule) => rule.key === "charm").length === 2, { message: "both charms" });
		// The rail's pins (M153): a skill, the weapon and the stance, so each kind of pin is drawn and measured.
		const stance = actor.system.rules.find((rule) => rule.kind === "stance");
		await actor.update({ "system.pins": [{ kind: "skill", ref: "athletics" }, { kind: "item", ref: pistol.id }, { kind: "action", ref: stance.ref }] });
		// The book imported for the feats, Talent and Specialty, so their actions have folds to open: an action opens only
		// on the book's words. A flavor sentence and two paragraphs each.
		const { bookKey } = await import("../../module/importer/book-text.js");
		setBookTextForTests(Object.fromEntries(actor.items.filter((item) => ["feat", "talent", "specialty"].includes(item.type)).map((item) => [
			bookKey(item),
			// A feat's with a table after its text, as the importer adds one it names.
			{ page: 1, text: `Smoke flavor for ${item.name}.\n\nSmoke: a paraphrase of what it gives, long enough to wrap onto a second line in the fold.\n\nSmoke: a second paragraph.${item.type === "feat" ? `\n\n${STAND_IN_TABLE}` : ""}` }
		])));
		let swept;
		try {
			swept = await sweepAgentFile(actor, {
				// Every action opened on its source's text, the charm's under both names.
				prepare: (root) => {
					root.querySelector("[data-skill-filter=all]").click();
					for (const fold of root.querySelectorAll(".spycraft-file-actions__fold")) fold.open = true;
				},
				parts: (sheet) => [".spycraft-file-rail", ".spycraft-file-top", ".tab[data-tab=main]"].map((selector) => sheet.element.querySelector(selector))
			});
		} finally {
			forgetBookText();
		}
		const { findings, measured, kinds } = swept;
		expect(findings, listed(findings)).toEqual([]);
		// The Field tab's filter bar, skill rows, weapon card, actions and armor line added well over a hundred (M150).
		expect(measured.get(null), "pieces measured").toBeGreaterThan(200);
		// The open tab's foot at both widths, and the rail's at 920 (a strip at 720 doesn't scroll): 2 looks × 2 modes.
		expect(kinds.get("foot") ?? 0, "scrollers' feet measured").toBe(12);
	}, BUILDING);

	// A Level 20 agent's vitality, three figures, reads whole in the rail's field in both looks (F-105).
	it("the agent file rail's vitality field holds three figures", async () => {
		const { onModern, setSetting } = await import("./helpers.js");
		const actor = await onModern(await premadeAgent());
		const clipped = [];
		for (const theme of ["paper", "terminal"]) {
			await setSetting("agentFileTheme", theme);
			const sheet = await renderSheet(actor);
			await waitFor(() => !sheet.element.classList.contains("spycraft-ops--boot"), { message: "the sheet powered up" });
			const fields = [...sheet.element.querySelectorAll(".spycraft-file-rail .spycraft-ops__meter:not(.spycraft-ops__meter--thin) .spycraft-ops__meter-value > input")];
			expect(fields.length, "the rail's meters").toBeGreaterThan(0);
			for (const field of fields) {
				field.value = "226";
				await frames();
				if (field.scrollWidth > field.clientWidth) clipped.push(`${theme} ${field.name}: ${field.scrollWidth} > ${field.clientWidth}`);
			}
			await sheet.close({ animate: false });
		}
		expect(clipped).toEqual([]);
	});

	// The Field tab's Attacks at the default width and at 720: the captions apart, and names wrapped at their spaces (F-116).
	it("the agent file's Attacks captions stand apart and names break between words", async () => {
		const { giveItems } = await import("./harness.js");
		const { onModern, setSetting } = await import("./helpers.js");
		const actor = await onModern(await premadeAgent());
		await giveItems(actor, "weapons", ["Knife, switchblade", "SiG-Sauer P220, .38 Super"]);
		await setSetting("agentFileTheme", "paper");
		const sheet = await renderSheet(actor);
		await waitFor(() => !sheet.element.classList.contains("spycraft-ops--boot"), { message: "the sheet powered up" });
		const tab = await openTab(sheet, "main");
		const problems = [];
		for (const width of [920, 720]) {
			sheet.setPosition({ width });
			await frames();
			const [first, second] = tab.querySelectorAll(".spycraft-weapons__head > span");
			if (first && second && first.getBoundingClientRect().right > second.getBoundingClientRect().left - 4) problems.push(`${width}: the captions touch`);
			for (const name of tab.querySelectorAll(".spycraft-weapon-card__name")) {
				const text = name.firstChild?.nodeType === Node.TEXT_NODE ? name.firstChild : null;
				if (!text) continue;
				for (const match of text.textContent.matchAll(/\S+/g)) {
					const range = document.createRange();
					range.setStart(text, match.index);
					range.setEnd(text, match.index + match[0].length);
					if (new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size > 1) problems.push(`${width}: "${match[0]}" broken in ${text.textContent}`);
				}
			}
		}
		await sheet.close({ animate: false });
		expect(problems).toEqual([]);
	});

	// The NPC file (M203–M206): a special NPC with a drawn pistol, a stance feat, three conditions, an injury and the GC's
	// dice; a standard NPC with its damage this scene and Tough; and an animal with commands, a trainer and riders. The
	// rail, card and Field tab, then the Stat block and Disposition tabs: both looks, at the default width and at 720 (the
	// rail a strip over the card), locked and unlocked. The skills list shows All, so every row is measured.
	it("the NPC file's rail, card and tabs, in both looks", async () => {
		const { PISTOL, giveFeats, onModern, setSetting } = await import("./helpers.js");
		const { giveItems } = await import("./harness.js");
		const { addStatus } = await import("../../module/actions/conditions.js");
		const { addDispositionToward } = await import("../../module/actions/disposition.js");
		const ally = await makeActor("agent", { name: "Layout Ally" });
		await setSetting("npcAmmo", true);
		const hitman = await onModern(await importFromPack("npcs", "Hitman"));
		await hitman.update({
			"system.motivation": "Layout motive: money and a quiet retirement", "system.appearance": "Layout look: grey suit, scar over one eye",
			"system.stress": 3, "system.injuries": [{ key: "brokenLimb", limb: "arm", missions: 2 }], "system.drained": 1
		});
		for (const id of ["fatigued", "flanked", "shaken1"]) await addStatus(hitman, id, { swap: false });
		const [pistol] = await giveItems(hitman, "weapons", PISTOL);
		await pistol.update({ "system.ready": "drawn" });
		await giveFeats(hitman, ["Vital Points Basics"]);
		await waitFor(() => hitman.system.rules.some((rule) => rule.kind === "stance"), { message: "the feat's stance" });
		await addDispositionToward(hitman, ally);
		const thug = await onModern(await importFromPack("npcs", "Thug"));
		await thug.update({ "system.sceneDamage": 4, "system.qualities": [...thug.system._source.qualities, { key: "tough", rank: 2, choice: "" }] });
		const wolf = await onModern(await importFromPack("npcs", "Wolf"));
		await wolf.update({
			"system.qualities": [...wolf.system._source.qualities, ...["attackOnCommand", "guardOnCommand", "mount"].map((key) => ({ key, rank: 1, choice: "" }))],
			"system.trainer": ally.id
		});
		const counts = [];
		const findings = [];
		// Tough's description stands in for an import, with a table it names after it in its fold.
		setBookTextForTests({}, { npcQualities: { tough: `Stand-in words naming Table 9.1.\n\n${STAND_IN_TABLE}` } });
		let toughTable = false;
		try {
			for (const [actor, tabs] of [[hitman, [null, "build", "disposition"]], [thug, [null, "build"]], [wolf, [null]]]) {
				// Edit mode redraws the NPC file, so each part is found again in what's drawn now.
				const parts = (sheet, tab) => (tab === sheet.element
					? [".spycraft-file-rail", ".spycraft-file-top", ".tab[data-tab=combat]"]
					: [`.tab[data-tab="${tab.dataset.tab}"]`]).map((selector) => sheet.element.querySelector(selector));
				const swept = await sweepAgentFile(actor, {
					tabs,
					prepare: (root) => {
						root.querySelector("[data-skill-filter=all]")?.click();
						for (const fold of root.querySelectorAll(".spycraft-file-more, .spycraft-file-warnings")) fold.open = true;
						if (root.querySelector(".spycraft-file-more .spycraft-book-table tbody tr")) toughTable = true;
					},
					parts
				});
				findings.push(...swept.findings.map((finding) => ({ ...finding, path: `${actor.name}: ${finding.path}` })));
				counts.push([actor.name, swept.measured]);
			}
		} finally {
			forgetBookText();
			await setSetting("npcAmmo", false);
		}
		expect(toughTable, "Tough's table drawn in its fold").toBe(true);
		expect(findings, listed(findings)).toEqual([]);
		for (const [name, measured] of counts) {
			expect(measured.get(null) ?? 0, `${name}: the rail, card and Field tab measured`).toBeGreaterThan(80);
			for (const [tab, count] of measured) if (tab) expect(count, `${name}: the ${tab} tab measured`).toBeGreaterThan(5);
		}
	}, BUILDING);
	// The agent file's Abilities tab (M151): a premade's class abilities, feats, Talent and Specialty, with a stance feat
	// and proficiencies held, and an ability and a feat opened, so every row, fold and pill is drawn: both looks, at the
	// default width and at 720, in play and in edit mode (where the proficiencies' ticks show).
	it("the agent file's Abilities tab, in both looks", async () => {
		const { giveFeats, onModern } = await import("./helpers.js");
		const actor = await onModern(await premadeAgent());
		await actor.update({ "system.proficiencies": ["handgun", "rifle", "blunt"], "system.proficiencyFortes": ["handgun"] });
		await giveFeats(actor, ["Vital Points Basics", "Iron Will", "Favored Gear"]);
		await waitFor(() => actor.system.rules.some((rule) => rule.kind === "stance"), { message: "the feat's stance" });
		// A feat's pick named on its row, and a Talent's rule with uses on its row (F-155, F-307).
		const favored = actor.items.find((item) => item.name === "Favored Gear");
		await favored.update({ "system.pick": "Layout pistol with a long enough name to be cut" });
		const { giveItems } = await import("./harness.js");
		for (const talent of actor.items.filter((item) => item.type === "talent")) await talent.delete();
		await giveItems(actor, "talents", "Persistent");
		const { findings, measured } = await sweepAgentFile(actor, {
			tabs: ["abilities"],
			prepare: (tab) => {
				for (const fold of [tab.querySelector("details.spycraft-ability"), tab.querySelector(".spycraft-feat details")]) if (fold) fold.open = true;
			}
		});
		expect(findings, listed(findings)).toEqual([]);
		// The rows, their stances, the pills and edit mode's ticks.
		expect(measured.get("abilities"), "pieces measured").toBeGreaterThan(100);
		const sheet = await renderSheet(actor);
		try {
			const tab = await openTab(sheet, "abilities");
			expect(tab.querySelector(".spycraft-file-row__chosen"), "a feat's pick on its row (F-155)").toBeTruthy();
			expect(tab.querySelector(".spycraft-file-origins .spycraft-feat-rules"), "the Talent's free retries on its row (F-307)").toBeTruthy();
		} finally {
			await sheet.close({ animate: false });
		}
	}, BUILDING);

	// The agent file's Gear, Dossier, Wealth, Career and Notes tabs (M152): a premade with mission gear, armor worn, a car
	// with a gun on it, a Subplot and a contact who knows someone, every fold open, so each row, table, tile and button is
	// drawn: both looks, at the default width and at 720, in play and in edit mode.
	it("the agent file's Gear, Dossier, Wealth, Career and Notes tabs, in both looks", async () => {
		const { onModern } = await import("./helpers.js");
		const { giveItems } = await import("./harness.js");
		const actor = await onModern(await premadeAgent());
		const [pistol] = await giveItems(actor, "weapons", "Beretta 92, 9mm P");
		await pistol.update({ "system.pick.source": "mission" });
		const [vest] = await giveItems(actor, "armor", "Tactical vest");
		await vest.update({ "system.worn": true });
		const [car] = await giveItems(actor, "vehicles", "Car, compact");
		const [gun] = await giveItems(actor, "upgrades", "Machine gun, general purpose");
		await gun.update({ "system.installedIn": car.id });
		// A leader of an organization, so the Profile draws the Leader box and what it gives under the Organization field.
		const { importFromPack } = await import("./harness.js");
		const outfit = await importFromPack("organizations", "Global Protectorate");
		await actor.update({ "system.organization": { id: outfit.id, leader: true } });
		await actor.createEmbeddedDocuments("Item", [
			{ name: "Layout double", type: "subplot", system: { kind: "amnesia" } },
			{ name: "Layout fixer", type: "contact", system: { people: [{ kind: "consultant", grade: "acquaintance", name: "Doc", skill: "analysis" }] } }
		]);
		const { findings, measured } = await sweepAgentFile(actor, {
			tabs: ["gear", "dossier", "wealth", "career", "notes"],
			prepare: (tab) => {
				for (const fold of tab.querySelectorAll("details.spycraft-file-fold")) fold.open = true;
			}
		});
		expect(findings, listed(findings)).toEqual([]);
		// Each tab's rows, chips, tiles and buttons were measured, not skipped.
		const counts = JSON.stringify(Object.fromEntries(measured));
		for (const [id, least] of [["gear", 100], ["dossier", 40], ["wealth", 20], ["career", 20]]) expect(measured.get(id) ?? 0, `${id} pieces measured (${counts})`).toBeGreaterThan(least);
	}, BUILDING);

	// At Caliber V, a pick a feat raises says what it gives instead under the picks (F-225): upgrades, or nothing for gear
	// that takes none, as Executive Decision's Resources.
	it("the agent file's picks fold at Caliber V, with what the raised picks give", async () => {
		const { onModern, setSetting, setting } = await import("./helpers.js");
		const was = setting("missionCaliber");
		await setSetting("missionCaliber", 5);
		try {
			const actor = await onModern(await makeActor("agent"));
			await actor.createEmbeddedDocuments("Item", [{
				name: "Layout raised picks", type: "feat",
				system: { rules: [{ id: "up", kind: "effect", key: "caliberUpPicks", value: [{ category: "R", picks: 1 }, { category: "W", picks: 1 }] }] }
			}]);
			await waitFor(() => actor.system.loadout?.raisedAtV?.length === 2, { message: "the raised picks at Caliber V" });
			const { findings, measured } = await sweepAgentFile(actor, {
				tabs: ["gear"],
				prepare: (tab) => {
					for (const fold of tab.querySelectorAll("details.spycraft-file-fold")) fold.open = true;
					// Executive Decision's Resource gives nothing, the Weapon pick its upgrades.
					expect(tab.querySelector(".spycraft-raised-at-v")?.textContent ?? "", "the raised picks' line").toMatch(/nothing.*upgrades instead|upgrades instead.*nothing/s);
				}
			});
			expect(findings, listed(findings)).toEqual([]);
			expect(measured.get("gear") ?? 0, "gear pieces measured").toBeGreaterThan(20);
		} finally {
			await setSetting("missionCaliber", was);
		}
	}, BUILDING);

	// A favored pistol set aside for the mission (F-154): its Field row and Gear row say "Set aside", with no In hand,
	// draw, drop or carried button.
	it("the agent file's Field and Gear rows for a weapon set aside for the mission", async () => {
		const { onModern, PISTOL, agentWithGear, setting } = await import("./helpers.js");
		const actor = await onModern(await agentWithGear([PISTOL]));
		const pistol = actor.items.find((item) => item.type === "weapon");
		await pistol.update({ "system.pick.source": "possession", "system.ready": "drawn" });
		await pistol.setFlag(SYSTEM_ID, "favoredAside", { mission: String(setting("missionCount")) });
		await waitFor(() => pistol.system.setAside, { message: "set aside" });
		const { findings, measured } = await sweepAgentFile(actor, {
			tabs: ["main", "gear"],
			prepare: (tab) => {
				for (const fold of tab.querySelectorAll("details.spycraft-file-fold")) fold.open = true;
				const row = tab.querySelector(`[data-item-id="${pistol.id}"]`);
				if (row) expect(row.textContent, "the row says so").toContain(game.i18n.localize("spycraft.agent.file.setAside"));
			}
		});
		expect(findings, listed(findings)).toEqual([]);
		expect((measured.get("main") ?? 0) + (measured.get("gear") ?? 0), "pieces measured").toBeGreaterThan(20);
	}, BUILDING);

	// Safe House's safe houses held this mission (F-169): a note before the action's dots on the Field tab's row and the
	// Abilities tab's feat row, and words after the uses in the Classic record's Feat Abilities button.
	it("Safe House's safe houses held, on the agent file's rows and the Classic record's button", async () => {
		const { onModern, giveFeats } = await import("./helpers.js");
		const { epochs } = await import("../../module/actions/feat-rules.js");
		const actor = await onModern(await makeActor("agent", { system: { wealth: { lifestyle: 5 } } }));
		await giveFeats(actor, ["Safe House"]);
		const rule = await waitFor(() => actor.system.rules?.find((entry) => entry.kind === "action" && entry.safeHouse), { message: "Safe House" });
		const { mission, scene } = epochs();
		await actor.setFlag(SYSTEM_ID, "safeHouses", [{ mission, scene, lifestyle: 3, city: true }]);
		const held = game.i18n.format("spycraft.safeHouse.held", { count: 1 });
		const { findings, measured } = await sweepAgentFile(actor, {
			tabs: ["main", "abilities"],
			prepare: (tab) => {
				const row = tab.querySelector(`[data-action=featAction][data-ref="${rule.ref}"]`)?.closest(".spycraft-list__row, .spycraft-file-row");
				expect(row?.querySelector(".spycraft-file-held")?.textContent.trim(), "the row says the safe houses held").toBe(held);
			}
		});
		expect(findings, listed(findings)).toEqual([]);
		expect((measured.get("main") ?? 0) + (measured.get("abilities") ?? 0), "pieces measured").toBeGreaterThan(20);

		await actor.update({ "flags.core.sheetClass": `${SYSTEM_ID}.ClassicAgentSheet` });
		const sheet = await renderSheet(actor);
		await openTab(sheet, "back");
		const button = sheet.element.querySelector(`[data-action=featAction][data-ref="${rule.ref}"]`);
		expect(button?.textContent, "the Classic button says them").toContain(held);
		// The feat's buttons are in its fold, under its description.
		const fold = button.closest("details");
		if (fold) fold.open = true;
		await frames();
		const classic = auditLayout(button.parentElement).map((finding) => ({ ...finding, path: `back: ${finding.path}` }));
		const counted = auditLayout(button.parentElement, { all: true }).length;
		await sheet.close({ animate: false });
		expect(classic, listed(classic)).toEqual([]);
		expect(counted, "the Classic button measured").toBeGreaterThan(0);
	}, BUILDING);

	// An overloaded agent's note: not a thing to fix, so an amber line of its own, not a fold, with its link to the Gear
	// tab in reach, and the link turns to that tab.
	it("the agent file's overloaded note and its Gear tab link", async () => {
		const { onModern } = await import("./helpers.js");
		const { giveItems } = await import("./harness.js");
		const actor = await onModern(await makeActor("agent"));
		await giveItems(actor, "armor", "Diving hardsuit (sealed)");
		await waitFor(() => actor.system.loadout.carrying.load === "overloaded", { message: `overloaded (${actor.system.loadout.carrying.load})` });
		let drawn = 0;
		const { findings, measured } = await sweepAgentFile(actor, {
			parts: (sheet) => {
				const note = sheet.element.querySelector(".spycraft-file-warnings--notes");
				expect(note, "the note's amber block, not a fold").toBeTruthy();
				expect(note.querySelector(".spycraft-file-warnings__link"), "the note's Gear tab link").toBeTruthy();
				drawn += 1;
				return [note];
			}
		});
		expect(findings, listed(findings)).toEqual([]);
		expect(drawn, "the note in both looks, both widths, play and edit").toBe(8);
		expect(measured.get(null) ?? 0, "the note's pieces measured").toBeGreaterThan(0);
		// The link turns to the Gear tab.
		const sheet = await renderSheet(actor);
		sheet.element.querySelector(".spycraft-file-warnings__link").click();
		await waitFor(() => sheet.tabGroups.primary === "gear", { message: `on the Gear tab (${sheet.tabGroups.primary})` });
		// There, "See below." stands in for the link.
		const shown = (selector) => sheet.element.querySelector(`.spycraft-file-warnings--notes ${selector}`)?.getClientRects().length > 0;
		await waitFor(() => shown(".spycraft-file-warnings__here") && !shown(".spycraft-file-warnings__see"), { message: "\"See below.\" in place of the link on the Gear tab" });
		await sheet.close({ animate: false });
	}, BUILDING);

	// A Celebrity's +1 Lifestyle beside the rank bought, and the Lifestyle 5 it makes: the choice of lower Lifestyles'
	// options folded in the Lifestyle row, opened, its home selects in edit mode (Table 4.1 *, p218).
	it("the agent file's Wealth rank bonus and Lifestyle choice", async () => {
		const { onModern } = await import("./helpers.js");
		const { giveItems } = await import("./harness.js");
		const actor = await onModern(await makeActor("agent", { system: { wealth: { lifestyle: 4 } } }));
		await giveItems(actor, "specialties", "Celebrity");
		await waitFor(() => actor.system.wealth.statTotals?.lifestyle === 5, { message: `Lifestyle 5 with the Celebrity's bonus (${actor.system.wealth.statTotals?.lifestyle})` });
		let drawn = 0;
		const { findings, measured } = await sweepAgentFile(actor, {
			tabs: ["wealth"],
			prepare: (tab) => {
				const fold = tab.querySelector("details.spycraft-file-wealth__choice");
				const bonus = tab.querySelector(".spycraft-file-wealth__bonus");
				expect(fold, "the Lifestyle choice's fold").toBeTruthy();
				expect(bonus?.textContent, "the Lifestyle's bonus").toBe("+1");
				fold.open = true;
				drawn += 1;
			}
		});
		expect(findings, listed(findings)).toEqual([]);
		expect(drawn, "the Wealth tab in both looks").toBe(2);
		expect(measured.get("wealth") ?? 0, "Wealth pieces measured").toBeGreaterThan(20);
	}, BUILDING);

	// The agent file's Career Levels: each level's values (its number, the class's dropdown, the roll, Vitality, skill
	// points, the attribute raised) sit in the middle of their column, across and down. The audit reads words in flex
	// rows, not a table's cells or a field's chosen words, so this measures them: a cell's words against its middle, a
	// dropdown's or number's against its field's box, and the field against the cell. A rolled number takes the middle on
	// its own, with its die beside it.
	it("the agent file's Career Levels values sit in their columns' middles", async () => {
		const { onModern, setEditMode, linked } = await import("./helpers.js");
		const { giveItems } = await import("./harness.js");
		const actor = await makeActor("agent", { ...linked, name: "Layout levels" });
		const [cls] = await giveItems(actor, "classes", "Faceman");
		await actor.update({ "system.advancement": Array.from({ length: 4 }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: index === 3 ? "str" : "" })) });
		await waitFor(() => actor.system.careerLevel === 4, { message: "a 4th-level Faceman" });
		await onModern(actor);
		const sheet = await renderSheet(actor);
		const tab = await openTab(sheet, "career");
		const canvas = document.createElement("canvas").getContext("2d");
		const off = [];
		let measured = 0;
		for (const width of [920, 720]) {
			sheet.setPosition({ width });
			for (const editing of [false, true]) {
				await setEditMode(sheet, editing);
				await frames();
				for (const row of tab.querySelectorAll(".spycraft-levels > tbody > tr")) {
					const r = row.getBoundingClientRect();
					const rowMiddle = (r.top + r.bottom) / 2;
					for (const cell of row.children) {
						const c = cell.getBoundingClientRect();
						const style = getComputedStyle(cell);
						const middle = (c.left + parseFloat(style.paddingLeft) + c.right - parseFloat(style.paddingRight)) / 2;
						const where = `${width} ${editing ? "edit" : "play"} level ${row.firstElementChild.textContent.trim()} column ${cell.cellIndex + 1}`;
						const check = (what, across, down) => {
							measured++;
							if (Math.abs(across) > 1 || Math.abs(down) > 1) off.push(`${where} ${what}: ${across.toFixed(1)}px across, ${down.toFixed(1)}px down`);
						};
						const field = cell.querySelector("select, input:not([type=hidden])");
						if (field) {
							// A field's words: centred on its box across, by its padding, and on its line, its own height.
							const f = field.getBoundingClientRect();
							const s = getComputedStyle(field);
							canvas.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
							const words = field.tagName === "SELECT" ? field.selectedOptions[0]?.textContent ?? "" : field.value;
							const left = f.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft);
							const right = f.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight);
							const centred = s.textAlign === "center" || s.textAlignLast === "center";
							const wordsMiddle = centred ? (left + right) / 2 : left + canvas.measureText(words).width / 2;
							check(`"${words}"`, wordsMiddle - middle, (f.top + f.bottom) / 2 - rowMiddle);
							// 0.01px for sub-pixel rounding: a 24px field can draw 23.99997px tall, by where its row falls.
							expect(parseFloat(s.lineHeight), `${where}: the field's line is its own height`).toBeLessThanOrEqual(f.height + 0.01);
							continue;
						}
						const text = [...cell.querySelectorAll("*"), cell].flatMap((el) => [...el.childNodes]).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
						if (!text) continue;
						const range = document.createRange();
						range.selectNodeContents(text);
						const b = range.getBoundingClientRect();
						const s = getComputedStyle(text.parentElement);
						canvas.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
						const m = canvas.measureText("H");
						check(`"${text.textContent.trim()}"`, (b.left + b.right) / 2 - middle, b.top + m.fontBoundingBoxAscent - m.actualBoundingBoxAscent / 2 - rowMiddle);
					}
				}
			}
		}
		await sheet.close({ animate: false });
		expect(off, off.join("\n")).toEqual([]);
		// Four levels of number, class, roll, Vitality and skill points, and the 4th level's attribute, in each of 4 passes.
		expect(measured, "values measured").toBeGreaterThanOrEqual(4 * 21);
	}, BUILDING);

	// The Career band's XP figures and Level up stand apart at any width, and a disabled Level up's words can be read:
	// not its fill's colour, nor faded (F-020).
	it("the Career band's Level up keeps clear of the XP figures, and reads when disabled", async () => {
		const { onModern, setSetting, linked } = await import("./helpers.js");
		const { giveItems } = await import("./harness.js");
		const actor = await makeActor("agent", { ...linked, name: "Layout band" });
		const [cls] = await giveItems(actor, "classes", "Faceman");
		await actor.update({ "system.advancement": Array.from({ length: 5 }, () => ({ class: cls.id, vitality: 6, attribute: "" })), "system.xp": 20000 });
		await waitFor(() => actor.system.careerLevel === 5, { message: "a 5th-level Faceman" });
		await onModern(actor);
		const off = [];
		let measured = 0;
		try {
			for (const look of ["paper", "terminal"]) {
				await setSetting("agentFileTheme", look);
				const sheet = await renderSheet(actor);
				const tab = await openTab(sheet, "career");
				for (const width of [920, 720, 640]) {
					sheet.setPosition({ width });
					await frames();
					const figures = tab.querySelector(".spycraft-file-career__xp > .spycraft-file-fact__value");
					const button = tab.querySelector("[data-action=levelUp]");
					if (!figures || !button) continue;
					measured++;
					const f = figures.getBoundingClientRect();
					const b = button.getBoundingClientRect();
					const overlap = f.right > b.left && b.right > f.left && f.bottom > b.top && b.bottom > f.top;
					if (overlap) off.push(`${look} ${width}px: Level up over the XP figures`);
					if (button.disabled) {
						const style = getComputedStyle(button);
						if (Number(style.opacity) < 1) off.push(`${look} ${width}px: the disabled Level up is faded (${style.opacity})`);
						if (style.color === style.backgroundColor) off.push(`${look} ${width}px: the disabled Level up's words are its fill's colour`);
					}
				}
				await sheet.close({ animate: false });
			}
		} finally {
			await setSetting("agentFileTheme", "paper");
		}
		expect(off, off.join("\n")).toEqual([]);
		expect(measured, "widths measured").toBe(6);
	}, BUILDING);

	// The respec window: its level strip, header and skills, with the level shown in ink and its number in paper, not a
	// blank box (F-078).
	it("the respec window, its level shown with its number", async () => {
		const { RespecApp } = await import("../../module/apps/RespecApp.js");
		const { linked } = await import("./helpers.js");
		const actor = await makeActor("agent", { ...linked, name: "Layout respec" });
		const [cls] = await giveItems(actor, "classes", "Soldier");
		await actor.update({ "system.advancement": Array.from({ length: 6 }, () => ({ class: cls.id, vitality: 6, attribute: "" })) });
		await waitFor(() => actor.system.careerLevel === 6, { message: "a 6th-level Soldier" });
		const app = RespecApp.openFor(actor, { level: 5 });
		await waitFor(() => app.rendered && app.element.querySelector(".spycraft-respec__level.is-current"), { message: "the respec window" });
		const findings = [];
		const all = measure(findings, "respec", app.element);
		const current = app.element.querySelector(".spycraft-respec__level.is-current");
		const style = getComputedStyle(current);
		expect(current.textContent.trim(), "the level shown has its number").toBe("6");
		expect(style.color, "its number stands out from its fill").not.toBe(style.backgroundColor);
		await app.close({ animate: false });
		expect(findings, listed(findings)).toEqual([]);
		expect(all.length, "pieces measured").toBeGreaterThan(5);
	}, BUILDING);

	// No table's row on the agent file is set bigger than the Career Levels' rows: every word in a table's body, a field's
	// too, on every tab, in both looks, against a level's cell.
	it("the agent file's table rows are no bigger than the Career Levels'", async () => {
		const { onModern, setSetting } = await import("./helpers.js");
		const { giveItems } = await import("./harness.js");
		const actor = await onModern(await premadeAgent());
		const [vest] = await giveItems(actor, "armor", "Tactical vest");
		await vest.update({ "system.worn": true });
		const [car] = await giveItems(actor, "vehicles", "Car, sports (luxury)");
		const [gun] = await giveItems(actor, "upgrades", "Machine gun, general purpose");
		await gun.update({ "system.installedIn": car.id });
		const over = [];
		const tables = new Set();
		try {
			for (const theme of ["paper", "terminal"]) {
				await setSetting("agentFileTheme", theme);
				const sheet = await renderSheet(actor);
				const career = await openTab(sheet, "career");
				const level = career.querySelector(".spycraft-levels > tbody > tr > td");
				expect(level, `${theme}: a Career Levels row`).toBeTruthy();
				const most = parseFloat(getComputedStyle(level).fontSize);
				for (const id of ["main", "abilities", "gear", "dossier", "wealth", "career", "notes"]) {
					const tab = await openTab(sheet, id);
					for (const fold of tab.querySelectorAll("details")) fold.open = true;
					for (const table of tab.querySelectorAll(".spycraft-table")) {
						const cells = table.querySelectorAll(":scope > tbody :is(th, td)");
						if (cells.length) tables.add(table.className);
						for (const el of [...cells].flatMap((cell) => [cell, ...cell.querySelectorAll("*")])) {
							const words = el.matches("input, select") || [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
							if (!words || !el.getClientRects().length) continue;
							const size = parseFloat(getComputedStyle(el).fontSize);
							if (size > most + 0.01) over.push(`${theme} ${id} ${table.className}: ${size}px > ${most}px "${(el.value ?? el.textContent).trim().slice(0, 30)}" (${el.tagName.toLowerCase()}.${[...el.classList].join(".")})`);
						}
					}
				}
				await sheet.close({ animate: false });
			}
		} finally {
			await setSetting("agentFileTheme", "paper");
		}
		expect(over, over.join("\n")).toEqual([]);
		// The picks by category and carrying capacity tables, and the levels, were read. The armor and vehicles are gear
		// rows now (design A), their facts on the line under each.
		const names = [...tables].join(" | ");
		for (const kind of ["spycraft-picks", "spycraft-capacity", "spycraft-levels"]) expect(names.includes(kind), `${kind} read (${names})`).toBe(true);
	}, BUILDING);

	// The Gear tab's rows set their details on the name's line when it has room for all of them, between the name and the
	// controls, and under the name when it doesn't: wide, some rows take one line; narrow, some go back to two; and a row
	// on one line never cuts its details short or runs them under its controls.
	it("the agent file's gear rows take one line when there's room", async () => {
		const { onModern, setEditMode } = await import("./helpers.js");
		const { giveItems } = await import("./harness.js");
		const actor = await onModern(await premadeAgent());
		// A mounted machine gun's details run long: they can't share a narrow line.
		const [car] = await giveItems(actor, "vehicles", "Car, compact");
		const [gun] = await giveItems(actor, "upgrades", "Machine gun, general purpose");
		await gun.update({ "system.installedIn": car.id });
		// More rows of words, a kit's long enough to need a wide line.
		await giveItems(actor, "gear", ["Disguise Kit I", "Grapple gun, standard", "Appraisal Kit II"]);
		const sheet = await renderSheet(actor);
		const tab = await openTab(sheet, "gear");
		// Every row shown, so each is laid out (the list starts on the mission's gear when there's any).
		tab.querySelector("[data-gear-filter=all]").click();
		const rows = () => [...tab.querySelectorAll(".spycraft-inventory > .spycraft-file-gear-row")].filter((row) => row.querySelector(".spycraft-file-gear-row__info"));
		const oneLine = () => rows().filter((row) => row.classList.contains("spycraft-file-gear-row--one-line"));
		const problems = [];
		const check = (where) => {
			for (const row of oneLine()) {
				// On its line, the details end the name's cell, before the Caliber column (design A's Gear list).
				const info = row.querySelector(":scope > .spycraft-file-gear-row__main > .spycraft-file-gear-row__info");
				const controls = row.querySelector(":scope > .spycraft-inventory__caliber");
				const name = row.querySelector(".spycraft-file-row-name").textContent.trim();
				if (!info) problems.push(`${where}: ${name}'s details aren't on its line`);
				else if (info.scrollWidth > info.clientWidth + 1) problems.push(`${where}: ${name}'s details are cut short`);
				else if (info.getBoundingClientRect().right > controls.getBoundingClientRect().left) problems.push(`${where}: ${name}'s details run under its controls`);
			}
			for (const row of rows().filter((row) => !oneLine().includes(row))) {
				const info = row.querySelector(":scope > .spycraft-file-gear-row__info");
				const name = row.querySelector(".spycraft-file-row-name").textContent.trim();
				if (!info) problems.push(`${where}: a two-line row's details aren't under it`);
				// Under the row, the words wrap onto more lines rather than run off in an ellipsis.
				else if (info.scrollWidth > info.clientWidth + 1) problems.push(`${where}: ${name}'s details are cut short under it`);
			}
			// A vehicle's spec line, as the Possessions draw it: inside its row, and a line breaking between its pairs, never
			// inside one.
			for (const notes of tab.querySelectorAll(".spycraft-file-gear-row > .spycraft-file-gear-row__notes")) {
				if (!notes.checkVisibility()) continue;
				const row = notes.closest(".spycraft-file-gear-row");
				const name = row.querySelector(".spycraft-file-row-name").textContent.trim();
				if (notes.getBoundingClientRect().right > row.getBoundingClientRect().right + 1) problems.push(`${where}: ${name}'s spec line runs past its row`);
				for (const pair of notes.querySelectorAll(".spycraft-file-possession__fact--pair")) {
					if (new Set([...pair.getClientRects()].map((rect) => Math.round(rect.top))).size > 1) problems.push(`${where}: ${name}'s "${pair.textContent.trim()}" breaks across lines`);
				}
			}
			// Each kind under its own head, and a head over rows of its kind only.
			for (const head of tab.querySelectorAll(".spycraft-file-gear__list > [data-gear-group]")) {
				if (!head.checkVisibility()) continue;
				const next = head.nextElementSibling;
				if (!next?.matches(".spycraft-file-gear-row")) problems.push(`${where}: the ${head.dataset.gearGroup} head has no rows under it`);
			}
			problems.push(...auditLayout(tab).map((finding) => `${where}: ${finding.kind} ${finding.off}px "${finding.text}" (${finding.path})`));
		};
		expect(rows().length, "inventory rows with details").toBeGreaterThan(3);
		// Wide: the Gear list's Caliber, From and Lb columns (design A) leave a 1100px window no room, so 1400.
		sheet.setPosition({ width: 1400 });
		await frames();
		const wide = oneLine().length;
		check("1400 play");
		await setEditMode(sheet, true);
		await frames();
		check("1400 edit");
		await setEditMode(sheet, false);
		sheet.setPosition({ width: 560 });
		await frames();
		const narrow = oneLine().length;
		check("560 play");
		await sheet.close({ animate: false });
		expect(problems, problems.join("\n")).toEqual([]);
		expect(wide, "rows on one line at 1400").toBeGreaterThan(0);
		expect(narrow, "rows on one line at 560").toBeLessThan(wide);
	}, BUILDING);

	// The agent file's Notes well runs down to the window's foot, the tab's bottom padding under it, however few the notes.
	it("the agent file's Notes well reaches the window's foot", async () => {
		const { onModern } = await import("./helpers.js");
		const actor = await onModern(await premadeAgent());
		await actor.update({ "system.notes": "<p>A line.</p>" });
		const sheet = await renderSheet(actor);
		await openTab(sheet, "notes");
		const tab = sheet.element.querySelector(".spycraft-tab.active[data-tab=notes]");
		const well = tab.querySelector(".spycraft-notes > :is(prose-mirror, .editor-content)");
		const pad = parseFloat(getComputedStyle(tab).paddingBottom);
		const gap = tab.getBoundingClientRect().bottom - pad - well.getBoundingClientRect().bottom;
		// The edit button (laid out unseen until hovered) stands in from the well's corner, its icon in its middle.
		const button = well.querySelector(":scope > button.toggle");
		const icon = button?.querySelector("i");
		const box = button?.getBoundingClientRect();
		const inner = well.getBoundingClientRect();
		const wellStyle = getComputedStyle(well);
		const buttonStyle = button && getComputedStyle(button);
		const glyph = icon?.getBoundingClientRect();
		const inset = box && {
			top: box.top - inner.top - parseFloat(wellStyle.borderTopWidth),
			right: inner.right - parseFloat(wellStyle.borderRightWidth) - box.right
		};
		const off = box && glyph && {
			x: (glyph.left + glyph.right) / 2 - (box.left + parseFloat(buttonStyle.borderLeftWidth) + box.right - parseFloat(buttonStyle.borderRightWidth)) / 2,
			y: (glyph.top + glyph.bottom) / 2 - (box.top + parseFloat(buttonStyle.borderTopWidth) + box.bottom - parseFloat(buttonStyle.borderBottomWidth)) / 2
		};
		await sheet.close({ animate: false });
		expect(Math.abs(gap), `the well stops ${gap}px above the tab's padding`).toBeLessThan(1.5);
		expect(box?.width, "the notes' edit button is laid out").toBeGreaterThan(0);
		expect(inset.top, `the edit button stands ${inset.top}px under the well's top`).toBeGreaterThan(5);
		expect(inset.right, `the edit button stands ${inset.right}px in from the well's right`).toBeGreaterThan(5);
		expect(Math.abs(off.x), `the edit icon sits ${off.x}px off the button's middle across`).toBeLessThan(1);
		expect(Math.abs(off.y), `the edit icon sits ${off.y}px off the button's middle down`).toBeLessThan(1);
	}, BUILDING);

	// The Settings page runs each group's sections down two columns where it's 46rem wide or more: on the agent sheet, and
	// in Game Control's window at its first 820px too. The every-tab sweeps above measure its rows.
	it("the Settings page's columns on the agent sheet and Game Control", async () => {
		const columns = (sheet) => {
			const group = sheet.element.querySelector(".spycraft-settings__group[data-settings-group=table]");
			return new Set([...group.querySelectorAll(".spycraft-settings__row")].map((row) => Math.round(row.getBoundingClientRect().left))).size;
		};
		// The row lowest in each column of each section closes on no rule, so none hangs over the next heading.
		const trailingRules = async (sheet) => {
			await frames();
			const found = [];
			for (const section of sheet.element.querySelectorAll(".tab.active .spycraft-settings__section")) {
				const parts = [...section.children].filter((part) => !part.hidden && part.getClientRects().length).map((part) => ({ part, box: part.getBoundingClientRect() }));
				// A foot: nothing of the section under it across its width (an indented row under another is in its column).
				const feet = parts.filter(({ box }) => !parts.some((other) => other.box.top >= box.bottom - 1 && other.box.left < box.right - 1 && other.box.right > box.left + 1));
				for (const { part } of feet) {
					if (part.matches(".spycraft-settings__row") && drawsRule(getComputedStyle(part), "Bottom")) {
						found.push(part.querySelector("[data-setting]")?.dataset.setting ?? part.textContent.trim().slice(0, 30));
					}
				}
			}
			return found;
		};
		const agent = await premadeAgent();
		const classic = Object.keys(CONFIG.Actor.sheetClasses.agent).find((key) => key.endsWith(".ClassicAgentSheet"));
		await agent.update({ "flags.core.sheetClass": classic });
		const sheet = await renderSheet(agent);
		await openTab(sheet, "settings");
		expect(columns(sheet), "the agent sheet's columns").toBe(2);
		expect(await trailingRules(sheet), "the agent sheet's rules at a column's foot").toEqual([]);
		const findings = auditLayout(sheet.element.querySelector(".spycraft-settings")).map((finding) => ({ ...finding, path: `agent settings: ${finding.path}` }));
		await sheet.close({ animate: false });
		const toolkit = await game.system.api.openGmToolkit();
		await waitFor(() => toolkit?.rendered, { message: "the toolkit" });
		await openTab(toolkit, "settings");
		expect(columns(toolkit), "the toolkit's columns").toBe(2);
		expect(await trailingRules(toolkit), "the toolkit's rules at a column's foot").toEqual([]);
		await openTab(toolkit, "campaign");
		expect(await trailingRules(toolkit), "the Campaign page's rules at a column's foot").toEqual([]);
		await toolkit.close({ animate: false });
		expect(findings, listed(findings)).toEqual([]);
	}, BUILDING);

	// The tutorial's coach (M213): each kind of card, with its tag, page, Why? and note open.
	it("the tutorial's coach", async () => {
		const { practiceCoach, pressCoach } = await import("./practice-script.js");
		const coach = practiceCoach({}, { openPage: () => {} });
		const findings = [];
		const measured = {};
		const audit = async (where) => {
			await frames();
			measured[where] = measure(findings, `coach, ${where}`, coach.element).length;
		};
		try {
			await coach.open();
			await audit("a card to read");
			await pressCoach(coach, "next", "[data-action=skip]");
			await pressCoach(coach, "why", ".spycraft-coach__why");
			await pressCoach(coach, "showMe", ".spycraft-coach__missing");
			await audit("a step");
			await coach.signal({ signal: "check", threat: true });
			await audit("a moment");
			await pressCoach(coach, "dismiss", "[data-action=skip]");
			await audit("the GC's step");
		} finally {
			coach.close();
		}
		expect(findings, listed(findings)).toEqual([]);
		for (const [where, count] of Object.entries(measured)) expect(count, `${where}: pieces measured`).toBeGreaterThan(2);
	});

	// The mission's own cards that the practice script has none of (M214): one that lists the moments missed, with one open,
	// and those with something the coach can do beside Next.
	it("the tutorial's last cards", async () => {
		const { CoachPanel } = await import("../../module/apps/CoachPanel.js");
		const { NIGHT_DESK, nightDeskWords } = await import("../../module/tutorial/night-desk.js");
		const { startProgress } = await import("../../module/rules/tutorial.js");
		const findings = [];
		for (const [chapter, step, shows] of [["out", "not-seen", ".spycraft-coach__missed"], ["out", "onward", "[data-action=offer]"], ["desk", "dropped", "[data-action=offer]"]]) {
			const progress = { ...startProgress(NIGHT_DESK), chapter, step };
			const coach = new CoachPanel({ script: NIGHT_DESK, words: nightDeskWords, progress, openPage: () => {}, offers: { getUp: () => false, clearUp: () => false } });
			try {
				await coach.open();
				const piece = await waitFor(() => coach.element.querySelector(shows), { message: `${step}'s ${shows}` });
				if (piece.localName === "details") piece.open = true;
				await frames();
				expect(measure(findings, `coach, ${step}`, coach.element).length, `${step}: pieces measured`).toBeGreaterThan(2);
			} finally {
				coach.close();
			}
		}
		expect(findings, listed(findings)).toEqual([]);
	});

	// A group's GC has a list of the players under each card (M215), and a player's last card in a chapter says who it waits for.
	it("the tutorial's list of players", async () => {
		const { CoachPanel } = await import("../../module/apps/CoachPanel.js");
		const { NIGHT_DESK_GROUP, nightDeskGroupWords } = await import("../../module/tutorial/night-desk-group.js");
		const { startProgress } = await import("../../module/rules/tutorial.js");
		const { groupRows } = await import("./practice-script.js");
		const findings = [];
		const fresh = startProgress(NIGHT_DESK_GROUP, { seats: ["gc"], gated: true });
		for (const [where, progress] of [["a card", fresh], ["the chapter's end", { ...fresh, step: null }]]) {
			const coach = new CoachPanel({ script: NIGHT_DESK_GROUP, words: nightDeskGroupWords, progress, table: groupRows(), waitingFor: () => ["Layout Player", "Layout Friend"] });
			try {
				await coach.open();
				await waitFor(() => coach.element.querySelectorAll("[data-part=table] li").length === 6, { message: "the players' rows" });
				await frames();
				expect(measure(findings, `coach with players, ${where}`, coach.element).length, `${where}: pieces measured`).toBeGreaterThan(8);
				const body = coach.element.querySelector("[data-part=body]");
				expect(body.clientHeight, `${where}: room for the words`).toBeGreaterThan(60);
			} finally {
				coach.close();
			}
		}
		expect(findings, listed(findings)).toEqual([]);
	});

	// What M120 adds to the gear sheet and the Wealth panel: a tractor-trailer's sleeper cab tick and trailer selects, an
	// armor's trauma plates tick, a Reputation-only vehicle's tick, the play buttons of a Detention pick holding someone,
	// a lodging and the security drone; and a Lifestyle 10 agent's three homes to pick, in edit mode on both layouts.
	it("the gear sheets' options and the Wealth panel's homes (M120)", async () => {
		const { setEditMode } = await import("./helpers.js");
		const { detain } = await import("../../module/actions/resource-picks.js");
		const actor = await makeActor("agent", { system: { wealth: { lifestyle: 10, homes: { first: 9, second: 8, third: 0 } } } });
		const fromPack = async (pack, name, caliber = null) => {
			const compendium = game.packs.find((entry) => entry.metadata.name === pack);
			const index = await compendium.getIndex({ fields: ["system.caliber"] });
			const row = index.find((entry) => entry.name === name && (caliber === null || entry.system.caliber === caliber));
			return (await compendium.getDocument(row._id)).toObject();
		};
		// The documents created needn't come back in the order asked for, so each is found by its name.
		const created = await actor.createEmbeddedDocuments("Item", [
			await fromPack("vehicles", "Tractor-trailer", 2), await fromPack("armor", "Corrections vest"), await fromPack("vehicles", "Battleship"),
			await fromPack("gear", "Lodging, 3-star hotel/loft"), await fromPack("gear", "Drone, security"),
			{ name: "Detention", type: "gear", system: { category: "T", caliber: 2, powerRating: "4" } },
			// An ornamented weapon shows its critical hits (M121).
			{ name: "Layout heirloom", type: "weapon", system: { category: "edged", qualities: "FIN, ORN", criticalsTaken: 1 } }
		]);
		const [rig, vest, ship, lodging, drone, detention, heirloom] = [
			"Tractor-trailer", "Corrections vest", "Battleship", "Lodging, 3-star hotel/loft", "Drone, security", "Detention", "Layout heirloom"
		].map((name) => created.find((item) => item.name === name));
		await rig.update({ "system.sleeperCab": true, "system.trailers.first": "tanker" });
		await detain(detention, { name: "Layout Fence", lifestyle: 2 });
		const findings = [];
		const measured = new Map();
		const ticked = new Set();
		const audit = (where, element) => {
			for (const { kind, text } of measure(findings, where, element)) {
				measured.set(kind, (measured.get(kind) ?? 0) + 1);
				if (kind === "tick") ticked.add(text);
			}
		};
		for (const [item, selector] of [
			[rig, "input[name='system.sleeperCab']"], [vest, "input[name='system.traumaPlates']"], [ship, "input[name='system.reputationOnly']"],
			[lodging, "[data-play=putUpCover]"], [drone, "[data-play=power]"], [detention, "[data-play=endDetention]"],
			[heirloom, "input[name='system.criticalsTaken']"]
		]) {
			const sheet = await itemForm(item);
			await waitFor(() => sheet.element?.querySelector(selector), { message: `${item.name}'s ${selector}` });
			audit(item.name, sheet.element);
			await sheet.close({ animate: false });
		}
		const sheetTicks = measured.get("tick") ?? 0;
		const sheetRows = measured.get("row") ?? 0;
		let homes = 0;
		for (const sheetClass of Object.keys(CONFIG.Actor.sheetClasses.agent)) {
			await actor.update({ "flags.core.sheetClass": sheetClass });
			const sheet = await renderSheet(actor);
			await setEditMode(sheet, true);
			const name = sheetClass.split(".").pop();
			for (const { id } of sheet.constructor.TABS?.primary?.tabs ?? [{}]) {
				if (id) await openTab(sheet, id);
				// The agent file folds the homes into its Lifestyle row.
				for (const fold of sheet.element.querySelectorAll("details[data-keep-open='wealth:lifestyle']")) fold.open = true;
				const selects = [...sheet.element.querySelectorAll("select[name^='system.wealth.homes.']")].filter((select) => select.offsetParent);
				if (!selects.length) continue;
				homes += selects.length;
				audit(`${name} ${id ?? ""}`, sheet.element);
				// A grid's columns aren't the audit's to measure, so each home's term is held to its select's middle here.
				for (const select of selects) {
					const term = select.closest("dd").previousElementSibling.getBoundingClientRect();
					const box = select.getBoundingClientRect();
					const off = Math.round(((term.top + term.bottom) / 2 - (box.top + box.bottom) / 2) * 10) / 10;
					if (Math.abs(off) > 1) findings.push({ kind: "line", path: `${name} ${id ?? ""}: ${select.name}`, text: "a home's term against its select", off });
				}
			}
			await sheet.close({ animate: false });
		}
		expect(findings, listed(findings)).toEqual([]);
		// The ticks beside their words and the play buttons' icons were measured, and the homes were drawn on both layouts.
		expect(sheetTicks, "the gear sheets' ticks").toBeGreaterThan(5);
		// Each new tick's words fit one line, so none was passed over as a two-line label.
		for (const key of ["sleeperCab", "traumaPlates", "reputationOnly"]) expect([...ticked], `the ${key} tick`).toContain(game.i18n.localize(`spycraft.gear.${key}`));
		expect(sheetRows, "the play buttons' icon rows").toBeGreaterThan(3);
		expect(homes, "the homes' selects, three a layout").toBe(3 * Object.keys(CONFIG.Actor.sheetClasses.agent).length);
	}, BUILDING);

	// Bloodstain Resistant asks whether the agent is dressed according to their Lifestyle (p203; F-091): a tick beside the
	// appearance modifier on the Classic Wealth panel and in the agent file's Lifestyle row.
	it("the Wealth panel's and tab's dressed tick (F-091)", async () => {
		const { giveFeats } = await import("./helpers.js");
		const actor = await makeActor("agent");
		// Granted, so its Impress 3 doesn't make it lapse on an agent with no ranks.
		await giveFeats(actor, ["Bloodstain Resistant"]);
		await waitFor(() => actor.system.rules?.some((rule) => rule.when?.dressed !== undefined), { message: "Bloodstain Resistant's rule" });
		const findings = [];
		const ticked = [];
		let drawn = 0;
		for (const sheetClass of Object.keys(CONFIG.Actor.sheetClasses.agent)) {
			await actor.update({ "flags.core.sheetClass": sheetClass });
			const sheet = await renderSheet(actor);
			const name = sheetClass.split(".").pop();
			for (const { id } of sheet.constructor.TABS?.primary?.tabs ?? [{}]) {
				if (id) await openTab(sheet, id);
				const tick = [...sheet.element.querySelectorAll("input[name='system.wealth.dressed']")].find((input) => input.offsetParent);
				if (!tick) continue;
				drawn += 1;
				for (const { kind, text } of measure(findings, `${name} ${id ?? ""}`, sheet.element)) if (kind === "tick") ticked.push(text);
			}
			await sheet.close({ animate: false });
		}
		expect(findings, listed(findings)).toEqual([]);
		expect(drawn, "the tick on each layout").toBe(Object.keys(CONFIG.Actor.sheetClasses.agent).length);
		expect(ticked, "the tick beside its words").toContain(game.i18n.localize("spycraft.agent.dressed"));
	}, BUILDING);

	// What M122 adds: the play buttons of Flight, a Hologram, Weather control, a loaded Chemical transfer and a Proteus
	// modification, each switched on, and the Damage save a wall's sheet now holds.
	it("the gadget Mechanisms' buttons and a wall's Damage save (M122)", async () => {
		const { runGearPlay } = await import("../../module/sheets/gear-play.js");
		const { viewScene } = await import("./helpers.js");
		const actor = await makeActor("agent");
		const fromPack = async (name) => (await game.packs.find((entry) => entry.metadata.name === "gadgets").getDocuments({ name }))[0].toObject();
		const [housing, second] = await actor.createEmbeddedDocuments("Item", [
			{ name: "Layout case", type: "gear", system: { category: "T", caliber: 1, sizeHands: "M/1h" } },
			{ name: "Layout lamp", type: "gear", system: { category: "T", caliber: 1, sizeHands: "M/1h" } }
		]);
		const named = ["Flight", "Hologram, static", "Weather control, constrained", "Chemical transfer", "Proteus modification"];
		const made = await actor.createEmbeddedDocuments("Item", await Promise.all(named.map(async (name) => {
			const data = await fromPack(name);
			return { ...data, system: { ...data.system, housing: housing.id, ...(name.startsWith("Proteus") ? { choice: second.id } : {}) } };
		})));
		const byName = (name) => made.find((item) => item.name === name);
		for (const name of named.slice(0, 3)) await runGearPlay(byName(name), "switchGadget");
		await byName("Chemical transfer").setFlag(SYSTEM_ID, "chemicalSample", { contagion: "basic.knockoutPoison", name: "Layout sample" });
		const findings = [];
		let rows = 0;
		for (const [name, selector] of [
			["Flight", "[data-play=turnSharply]"], ["Hologram, static", "[data-play=projectHologram]"], ["Weather control, constrained", "[data-play=controlWeather]"],
			["Chemical transfer", "[data-play=transferSample]"], ["Proteus modification", "[data-play=transformHousing]"]
		]) {
			const sheet = await renderSheet(byName(name));
			await waitFor(() => sheet.element?.querySelector(selector), { message: `${name}'s ${selector}` });
			rows += measure(findings, name, sheet.element).filter((entry) => entry.kind === "row").length;
			await sheet.close({ animate: false });
		}
		await viewScene([]);
		const [wall] = await canvas.scene.createEmbeddedDocuments("Wall", [{ c: [100, 100, 100, 600] }]);
		const config = wall.sheet;
		await config.render({ force: true });
		await waitFor(() => config.element?.querySelector(".spycraft-wall-save-field"), { message: "the wall's Damage save" });
		findings.push(...auditLayout(config.element).map((finding) => ({ ...finding, path: `wall: ${finding.path}` })));
		await config.close({ animate: false });
		expect(findings, listed(findings)).toEqual([]);
		expect(rows, "the play buttons' icon rows").toBeGreaterThan(4);
	}, BUILDING);

	// What M123 adds to the Dramatic Conflicts window: an ended infiltration's ending buttons, an infiltrator inside
	// waiting on Seek a benefit, and the drawer's posting select and a performance aircraft's close-in tick.
	it("the conflict tracker's endings, its held stage and its drawer (M123)", async () => {
		const { conflictAction, getConflict } = await import("../../module/actions/conflict.js");
		const { ConflictTracker } = await import("../../module/apps/ConflictTracker.js");
		const start = async (type, a, b) => getConflict((await game.system.api.startConflict({ type, name: `Layout ${type}`, sides: { a: { actors: [a.uuid] }, b: { actors: [b.uuid] } } })).id);
		const [agent, organization, flier, other] = await Promise.all([
			makeActor("agent"), makeActor("organization", { name: "Layout Outfit" }), makeActor("agent"), makeActor("agent")
		]);
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			measured += measure(findings, where, element).length;
		};
		const shown = async (id, selector) => {
			await ConflictTracker.show(id);
			return waitFor(() => {
				const app = foundry.applications.instances.get(`${SYSTEM_ID}-conflicts`);
				return app?.rendered && app.selected === id && app.element?.querySelector(selector) ? app : null;
			}, { message: selector });
		};
		const infiltration = await start("infiltration", agent, organization);
		await conflictAction("end", { id: infiltration.id, winner: "a" });
		let app = await shown(infiltration.id, "[data-action=endStayInside]");
		// The parts M123 adds: the stage's buttons, the tabs, and the drawer's fields. The strategy cards and the board's
		// facts are older, measured there apart (see M123's ROADMAP entry).
		const added = (where) => { for (const part of app.element.querySelectorAll(".spycraft-conflict__rail, .spycraft-conflict__tabs, [data-path]")) audit(where, part.closest(".form-group") ?? part); };
		added("ended infiltration");
		await conflictAction("endStayInside", { id: infiltration.id });
		app = await shown(infiltration.id, "[data-action=seekBenefit]");
		app.showControls();
		await waitFor(() => app.element.querySelector("[data-path='setup.posting']"), { message: "the posting select" });
		added("infiltrator inside");
		const { setSetting, setting } = await import("./helpers.js");
		const chase = await start("chase", flier, other);
		await waitFor(() => setting("conflicts")?.[chase.id], { message: "the chase saved" });
		const all = foundry.utils.deepClone(setting("conflicts"));
		all[chase.id].sides.a.stats.chaseClass = "performanceAircraft";
		all[chase.id].sides.b.stats.chaseClass = "lightAircraft";
		await setSetting("conflicts", all);
		app = await shown(chase.id, "[data-path='setup.closeIn.a']");
		added("an aircraft chase's drawer");
		// M124: a hack's Start a file transfer and combat select, and an interrogation's Inflict and incentive ticks.
		const [hacker, sysop, cop, suspect] = await Promise.all([makeActor("agent"), makeActor("agent"), makeActor("agent"), makeActor("agent")]);
		const hack = await start("hacking", hacker, sysop);
		app = await shown(hack.id, "[data-action=startTransfer]");
		app.showControls();
		await waitFor(() => app.element.querySelector("[data-path='combat']"), { message: "the hack's combat select" });
		added("a hack");
		const interrogation = await start("interrogation", cop, suspect);
		app = await shown(interrogation.id, "[data-action=inflict]");
		app.showControls();
		await waitFor(() => app.element.querySelector("[data-path='setup.incentives.money']"), { message: "the incentive ticks" });
		added("an interrogation");
		await app.close({ animate: false });
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the tracker's pieces").toBeGreaterThan(5);
	}, BUILDING);

	// What M160 adds to the Dramatic Conflicts window: a hand's filters and the GC's NPC picks, the count before a round
	// reveals by itself with its Stop, a helper's Sit out, the changes waiting at the round's end with Apply all, an
	// unsettled ending's Pass and tab mark, and a conflict card's "Open the conflict".
	it("the conflict tracker's round at the table (M160)", async () => {
		const { conflictAction, getConflict } = await import("../../module/actions/conflict.js");
		const { ConflictTracker } = await import("../../module/apps/ConflictTracker.js");
		const { setSetting, setting } = await import("./helpers.js");
		const [leader, helper, rival, organization] = await Promise.all([
			makeActor("agent", { name: "Layout leader" }), makeActor("agent", { name: "Layout helper" }), makeActor("agent", { name: "Layout rival" }),
			makeActor("organization", { name: "Layout Bureau" })
		]);
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			if (!element) return;
			measured += measure(findings, where, element).length;
		};
		const shown = async (id, selector) => {
			await ConflictTracker.show(id);
			return waitFor(() => {
				const app = foundry.applications.instances.get(`${SYSTEM_ID}-conflicts`);
				return app?.rendered && app.selected === id && app.element?.querySelector(selector) ? app : null;
			}, { message: selector });
		};
		const answer = await game.system.api.startConflict({ type: "chase", name: "Layout table", sides: { a: { actors: [leader.uuid, helper.uuid] }, b: { actors: [rival.uuid] } } });
		const id = answer.id;
		let app = await shown(id, ".spycraft-conflict__hand-tools [data-action=npcBest]");
		for (const tools of app.element.querySelectorAll(".spycraft-conflict__hand-tools")) audit("a hand's tools", tools);
		audit("a card with its round's total", app.element.querySelector(".spycraft-conflict__hand:not([hidden]) .spycraft-strategy-card"));
		await setSetting("conflictAutoAdvance", true);
		await click(app, "[data-action=npcBest][data-side=a]");
		await waitFor(() => getConflict(id)?.picked.a, { message: "side a's pick" });
		app = await shown(id, "[data-action=npcRandom][data-side=b]");
		await click(app, "[data-action=npcRandom][data-side=b]");
		app = await shown(id, ".spycraft-conflict__auto [data-action=stopAuto]");
		audit("the count and its Stop", app.element.querySelector(".spycraft-conflict__auto"));
		await click(app, "[data-action=stopAuto]");
		await setSetting("conflictAutoAdvance", false);
		const stored = foundry.utils.deepClone(setting("conflicts"));
		stored[id].sides.a.helpers = [helper.uuid];
		stored[id].sides.a.roller = leader.uuid;
		stored[id].step = "roll";
		await setSetting("conflicts", stored);
		app = await shown(id, "[data-action=sitOut]");
		audit("a helper's Sit out", app.element.querySelector(".spycraft-conflict__helpers"));
		const waiting = foundry.utils.deepClone(setting("conflicts"));
		waiting[id].step = "outside";
		waiting[id].changes = [{ id: "layoutChange", text: "Layout: a change still waiting", status: "" }];
		await setSetting("conflicts", waiting);
		app = await shown(id, ".spycraft-conflict__pending [data-action=applyAll]");
		audit("the changes waiting", app.element.querySelector(".spycraft-conflict__pending"));
		const infiltration = await game.system.api.startConflict({ type: "infiltration", name: "Layout ending", sides: { a: { actors: [leader.uuid] }, b: { actors: [organization.uuid] } } });
		await conflictAction("end", { id: infiltration.id, winner: "a" });
		app = await shown(infiltration.id, "[data-action=passEnding]");
		audit("an unsettled ending's buttons", app.element.querySelector(".spycraft-conflict__rail"));
		audit("the tabs' marks", app.element.querySelector(".spycraft-conflict__tabs"));
		await app.close({ animate: false });
		const card = await waitFor(() => ui.chat?.element?.querySelector(".spycraft-conflict-card__foot"), { message: "a conflict card's Open the conflict" });
		audit("a conflict card's foot", card);
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the M160 pieces").toBeGreaterThan(5);
	}, BUILDING);

	// The book's conflict pictures (a stand-in image): the new-conflict dialog's type and name beside the type's picture,
	// and a conflict card's header. The tracker has none (M199).
	it("the book's conflict pictures in the dialog and the card", async () => {
		const { ConflictTracker } = await import("../../module/apps/ConflictTracker.js");
		const { setBookArtForTests } = await import("../../module/importer/book-art.js");
		const { postConflictCard } = await import("../../module/actions/conflict/run.js");
		const { getConflict } = await import("../../module/actions/conflict.js");
		const art = `${SYSTEM_PATH}/assets/icons/macros/test-only.svg`;
		const [hunter, quarry] = await Promise.all([makeActor("agent", { name: "Layout art hunter" }), makeActor("agent", { name: "Layout art quarry" })]);
		const findings = [];
		const kinds = new Map();
		const audit = (where, element) => {
			for (const { kind } of measure(findings, where, element)) kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
		};
		forgetBookText();
		try {
			await setBookArtForTests({ "conflict.chase": art, "conflict.manhunt": art });
			const pictured = getConflict((await game.system.api.startConflict({ type: "chase", name: "Layout art pictured", sides: { a: { actors: [hunter.uuid] }, b: { actors: [quarry.uuid] } } })).id);
			await postConflictCard(pictured, { title: "Layout art card", lines: [{ text: "Layout art card" }] });
			const card = await waitFor(() => [...(ui.chat?.element?.querySelectorAll(".spycraft-conflict-card__header--art") ?? [])].at(-1), { message: "a conflict card with its picture" });
			audit("a conflict card's header with its picture", card);
			answerDialog(async (dialog, element) => {
				const head = element.querySelector(".spycraft-new-conflict__head--art");
				const type = element.querySelector("[name=type]");
				type.value = "manhunt";
				type.dispatchEvent(new Event("change", { bubbles: true }));
				audit("the dialog's type and name beside the picture", head);
				return dismissed(dialog);
			});
			await ConflictTracker.startNew();
		} finally {
			forgetBookText();
		}
		expect(findings, listed(findings)).toEqual([]);
		expect([...kinds.values()].reduce((sum, count) => sum + count, 0), "the pieces measured").toBeGreaterThan(1);
	}, BUILDING);

	// Every kind of item's sheet, to read and to edit (M194), on an agent and from the compendium, so a class's table and
	// picks, a feat's prerequisites, a benefit's choice, a Subplot's ticks and a weapon's facts and fields are all drawn.
	it("every kind of item's sheet, to read and in its form (M194)", async () => {
		const actor = await makeActor("agent", { name: "Layout items" });
		const items = [];
		for (const [pack, name] of [
			["weapons", "Colt M16, 5.56x45mm NATO"], ["weapons", "Beretta 92, 9mm P"], ["armor", "Tactical vest"], ["upgrades", "Laser sight, standard"],
			["vehicles", "Tractor-trailer"], ["gear", "Disguise Kit I"], ["gadgets", "Skill boost"], ["talents", "Brainy"], ["specialties", "Test Subject"],
			["feats", "Armor Basics"], ["classes", "Soldier"]
		]) items.push(...await giveItems(actor, pack, name));
		const [rifle] = items;
		await items.find((item) => item.type === "upgrade").update({ "system.installedIn": rifle.id });
		await rifle.update({ "system.pick.source": "mission", "system.failedSaves": 1 });
		// A Possession under Mother Hen's +4, so its read sheet says what it saves at as the agent's (F-146).
		await items.find((item) => item.name === "Beretta 92, 9mm P").update({ "system.pick.source": "possession" });
		await actor.createEmbeddedDocuments("Item", [{ name: "Layout hen", type: "feat", system: { rules: [{ id: "hen", kind: "effect", key: "possessionSave", value: 4 }] } }]);
		items.push(...await actor.createEmbeddedDocuments("Item", [
			{ name: "Layout rounds", type: "ammunition", system: { weapon: rifle.id, stockpiles: 2 } },
			{ name: "Layout binoculars", type: "gear", system: { category: "T", caliber: 1, quantity: 3 } },
			{ name: "Layout debt", type: "subplot", system: { kind: "mistakenIdentity", details: "A long story", progress: 1, challenges: 4 } },
			{ name: "Layout friend", type: "contact", system: { people: [{ kind: "consultant", grade: "acquaintance", name: "Layout helper", skill: "science" }] } }
		]));
		items.push(await (await import("./harness.js")).fromPack("strategies"));
		const findings = [];
		const measured = { read: 0, form: 0 };
		const look = (item, mode, element) => {
			measured[mode] += measure(findings, `${item.name} (${mode})`, element).length;
		};
		for (const item of items) {
			const sheet = await renderSheet(item);
			expect(sheet.element.querySelector(".spycraft-item-read"), `${item.name} to read`).toBeTruthy();
			for (const fold of sheet.element.querySelectorAll("details")) fold.open = true;
			await frames();
			look(item, "read", sheet.element);
			if (sheet.element.querySelector(".spycraft-edit-toggle")) {
				await setEditMode(sheet, true);
				await frames();
				look(item, "form", sheet.element);
			}
			await sheet.close({ animate: false });
		}
		expect(findings, listed(findings)).toEqual([]);
		expect(measured.read, "pieces measured to read").toBeGreaterThan(20);
		expect(measured.form, "pieces measured in the forms").toBeGreaterThan(20);
	}, BUILDING);

	// A class's "From the book" fold with its text and its level table after it, as the importer saves them (a stand-in,
	// invented words): the table's cells wrap in the sheet's width, at its own width and narrowed, rather than scrolling
	// sideways.
	it("a class sheet's fold with a table from the book", async () => {
		const { bookKey } = await import("../../module/importer/book-text.js");
		// The compendium's own, which bookKey finds by its pack.
		const soldier = await (await import("./harness.js")).fromPack("classes", "Soldier");
		setBookTextForTests({ [bookKey(soldier)]: { page: 30, text: `Stand-in words for a class, in place of an import.\n\n${STAND_IN_TABLE}` } });
		const findings = [];
		try {
			const sheet = await renderSheet(soldier);
			for (const width of [null, 480]) {
				if (width) sheet.setPosition({ width });
				await sheet.render();
				const fold = await waitFor(() => sheet.element.querySelector(".spycraft-book-text"), { message: "the fold" });
				fold.open = true;
				await frames();
				const table = fold.querySelector(".spycraft-book-table table");
				expect(table?.querySelectorAll("tbody tr").length, "the table's rows").toBe(2);
				expect(table.querySelectorAll("thead th").length, "its columns").toBe(10);
				expect(fold.querySelector(".spycraft-book-table__note")?.textContent, "its note").toContain("stand-in note");
				const body = fold.querySelector(".spycraft-book-text__body").getBoundingClientRect();
				expect(table.getBoundingClientRect().right, `${width ?? "its width"}: the table inside the fold`).toBeLessThanOrEqual(body.right + 1);
				findings.push(...auditLayout(sheet.element).map((finding) => ({ ...finding, path: `class fold at ${width ?? "its width"}: ${finding.path}` })));
			}
			await sheet.close({ animate: false });
		} finally {
			forgetBookText();
		}
		expect(findings, listed(findings)).toEqual([]);
	});

	// A weapon sheet's "From the book" fold with the book's picture of its kind (a stand-in) and its caption.
	it("a weapon sheet's fold with the book's picture of its kind", async () => {
		const { setBookArtForTests } = await import("../../module/importer/book-art.js");
		const art = `${SYSTEM_PATH}/assets/icons/macros/test-only.svg`;
		const weapon = await Item.create({ name: "Layout kind pistol", type: "weapon", system: { category: "servicePistol" } });
		forgetBookText();
		try {
			await setBookArtForTests({ "weapon.pistol": art });
			const sheet = await renderSheet(weapon);
			await sheet.render();
			const fold = await waitFor(() => sheet.element.querySelector(".spycraft-book-text"), { message: "the fold" });
			fold.open = true;
			const picture = fold.querySelector(".spycraft-book-text__kind img");
			await waitFor(() => picture.complete && picture.naturalWidth, { message: "the stand-in loaded" });
			const findings = auditLayout(fold).map((finding) => ({ ...finding, path: `weapon fold: ${finding.path}` }));
			// The caption sits under the picture, inside the figure's width.
			const [img, caption] = [picture, fold.querySelector("figcaption")].map((element) => element.getBoundingClientRect());
			expect(caption.top, "the caption under the picture").toBeGreaterThanOrEqual(img.bottom - 1);
			await sheet.close();
			expect(findings, listed(findings)).toEqual([]);
		} finally {
			forgetBookText();
			await weapon.delete();
		}
	});

	// The book's diagrams (stand-in pictures): an area card's two buttons under its deviation, the blast dialog's button,
	// and Game Control's cells of diagrams, some with a picture and some with the icon in its place; and its Create
	// Dramatic Conflict window's cards: one picture of its crop's size, so it's cropped, one of another size, filling its
	// frame, and the rest icons.
	it("the book's diagram buttons on an area card, the blast dialog and Game Control", async () => {
		const { setBookArtForTests, bookArtButton, diagramLink } = await import("../../module/importer/book-art.js");
		const { formDialog } = await import("../../module/actions/check.js");
		const { templatePath } = await import("../../module/system-id.js");
		const { CONFLICT_CROPS } = await import("../../module/rules/book-art.js");
		const art = `${SYSTEM_PATH}/assets/icons/macros/test-only.svg`;
		// A stand-in of the chase picture's size, so its crop fits it.
		const sized = document.createElement("canvas");
		[sized.width, sized.height] = CONFLICT_CROPS.chase.size;
		sized.getContext("2d").fillRect(0, 0, sized.width, sized.height);
		const chaseArt = sized.toDataURL("image/png");
		const findings = [];
		const kinds = new Map();
		const audit = (where, element) => {
			expect(element, where).toBeTruthy();
			for (const { kind } of measure(findings, where, element)) kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
		};
		forgetBookText();
		try {
			await setBookArtForTests({ "diagram.blast": art, "diagram.deviation": art, "diagram.range": art, "diagram.size": art, "conflict.chase": chaseArt, "conflict.hacking": art });
			// An area card as the system draws one, with a deviation and both buttons.
			const content = await foundry.applications.handlebars.renderTemplate(templatePath("chat/area-card.hbs"), {
				title: "Layout blast", kind: "Blast", types: "Explosive", increment: "10 ft.", amount: 20,
				deviation: game.i18n.format("spycraft.area.deviated", { distance: 2, direction: 1 }),
				diagrams: ["diagram.blast", "diagram.deviation"].map(bookArtButton), targets: [], empty: true
			});
			const message = await ChatMessage.create({ content });
			const card = await waitFor(() => ui.chat?.element?.querySelector(`[data-message-id="${message.id}"] .spycraft-book-art-buttons`), { message: "the area card's buttons" });
			audit("an area card's diagram buttons", card);
			await message.delete();
			// The blast dialog's button.
			const diagram = await diagramLink("diagram.blast");
			answerDialog((dialog, element) => {
				audit("the blast dialog's diagram button", element.querySelector(".spycraft-book-art-buttons"));
				return dismissed(dialog);
			});
			formDialog("area", { smotherer: "", underwater: false, diagram }, "Layout blast", { label: "Place", width: 420 });
			await waitFor(() => kinds.size && findings, { message: "the blast dialog audited" });
			// The Toolkit's Diagrams row.
			const sheet = await game.system.api.openGmToolkit();
			await sheet.render();
			// An earlier test may have left the toolkit on another page.
			sheet.changeTab("conflicts", "primary");
			const row = await waitFor(() => sheet.rendered && sheet.element.querySelector(".spycraft-gm-toolkit__diagram-list")?.checkVisibility()
				&& sheet.element.querySelector(".spycraft-gm-toolkit__diagram-list"), { message: "the toolkit's diagrams in sight" });
			audit("the toolkit's diagrams", row.closest("section"));
			audit("the toolkit's Dramatic Conflicts", sheet.element.querySelector(".spycraft-gm-toolkit__conflicts"));
			// Every diagram a cell: its picture or icon over its name, whole at its own shape (the stand-in is square; an
			// icon's frame is 3:4), and the pictures in a row one height.
			const cells = [...sheet.element.querySelectorAll(".spycraft-gm-toolkit__cell")];
			expect(cells.length, "a cell per diagram").toBeGreaterThanOrEqual(4);
			expect(sheet.element.querySelectorAll("img.spycraft-gm-toolkit__cell-art").length, "the pictures given").toBe(4);
			for (const cell of cells) {
				const [frame, name] = [".spycraft-gm-toolkit__cell-art", ".spycraft-gm-toolkit__cell-name"].map((part) => cell.querySelector(part).getBoundingClientRect());
				const ratio = cell.querySelector("img") ? 1 : 3 / 4;
				expect(Math.abs(frame.width / frame.height - ratio), `${cell.textContent.trim()}'s frame`).toBeLessThan(0.05);
				const row = cells.filter((other) => Math.abs(other.getBoundingClientRect().top - cell.getBoundingClientRect().top) < 1);
				for (const other of row) {
					const height = other.querySelector(".spycraft-gm-toolkit__cell-art").getBoundingClientRect().height;
					expect(Math.abs(height - frame.height), `${cell.textContent.trim()} as tall as ${other.textContent.trim()}`).toBeLessThan(1);
				}
				expect(name.top, `${cell.textContent.trim()}'s name under its picture`).toBeGreaterThanOrEqual(frame.bottom);
			}
			// Create Dramatic Conflict's window: a bordered card per type, its frame 3:4, the chase picture cropped (its crop
			// starts 11.91% in and is 48.13% of it wide), the hacking stand-in filling its frame, an icon in the rest, and
			// each name midway between its frame and the card's foot.
			let checked = false;
			let failure = null;
			answerDialog(async (dialog, element) => {
				try {
					await checkPicker(element);
				} catch (error) {
					failure = error;
				}
				checked = true;
				return dismissed(dialog);
			});
			const checkPicker = async (element) => {
				const picker = element.querySelector(".spycraft-conflict-picker__cards");
				await waitFor(() => [...picker.querySelectorAll("img")].every((img) => img.complete), { message: "the pictures loaded" });
				audit("the Create Dramatic Conflict window", element);
				const cards = [...picker.querySelectorAll("[data-conflict-type]")];
				expect(cards.length, "a card per type").toBe(7);
				expect(element.querySelector(".form-footer")?.checkVisibility() ?? false, "no Cancel at the foot").toBe(false);
				for (const card of cards) {
					const type = card.dataset.conflictType;
					expect(parseFloat(getComputedStyle(card).borderTopWidth), `${type}'s border`).toBeGreaterThan(0);
					const frame = card.querySelector(".spycraft-conflict-picker__art").getBoundingClientRect();
					const name = card.querySelector(".spycraft-conflict-picker__name").getBoundingClientRect();
					expect(Math.abs(frame.width / frame.height - 3 / 4), `${type}'s frame`).toBeLessThan(0.02);
					const foot = card.getBoundingClientRect().bottom - parseFloat(getComputedStyle(card).borderBottomWidth);
					expect(Math.abs((name.top - frame.top - frame.height) - (foot - name.bottom)), `${type}'s name in the middle of its strip`).toBeLessThanOrEqual(1);
					const img = card.querySelector("img")?.getBoundingClientRect();
					if (type === "chase") {
						expect(Math.abs(img.width / frame.width - 1 / 0.4813), "the chase picture as wide as its crop needs").toBeLessThan(0.02);
						expect(Math.abs((frame.left - img.left) / img.width - 0.1191), "the chase picture cropped from 11.91% in").toBeLessThan(0.005);
					} else if (type === "hacking") {
						expect(Math.abs(img.width - frame.width) + Math.abs(img.height - frame.height), "the hacking stand-in filling its frame").toBeLessThan(1);
					} else {
						expect(card.querySelector(".spycraft-conflict-picker__art > i"), `${type}'s icon`).toBeTruthy();
					}
				}
			};
			await click(sheet, "[data-action=createConflict]");
			await waitFor(() => checked, { message: "the Create Dramatic Conflict window checked" });
			if (failure) throw failure;
			await sheet.close();
		} finally {
			forgetBookText();
		}
		expect(findings, listed(findings)).toEqual([]);
		// The card's two buttons and the dialog's one as icon-and-words rows.
		expect(kinds.get("row") ?? 0, "the diagram buttons' icon rows measured").toBeGreaterThanOrEqual(3);
	}, BUILDING);

	// What M161 adds: the new-conflict dialog's setup, quick and quiet ticks, search and candidate rows; the ended
	// conflicts' list with Clear all; a quiet start's Tell the Prey and the GC's note in the drawer; and the strip of
	// conflicts alongside a fight in the combat tracker.
	it("the conflict tracker's start and ended list (M161)", async () => {
		const { conflictAction } = await import("../../module/actions/conflict.js");
		const { ConflictTracker } = await import("../../module/apps/ConflictTracker.js");
		const [hunter, quarry] = await Promise.all([makeActor("agent", { name: "Layout start hunter" }), makeActor("agent", { name: "Layout start quarry" })]);
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			if (!element) return;
			measured += measure(findings, where, element).length;
		};
		answerDialog((_dialog, element) => {
			const type = element.querySelector("[name=type]");
			type.value = "manhunt";
			type.dispatchEvent(new Event("change", { bubbles: true }));
			audit("the dialog's setup and ticks", element.querySelector(".spycraft-new-conflict__setup"));
			audit("the dialog's candidates", element.querySelector(".spycraft-new-conflict__candidates"));
			element.querySelector("[name=quiet]").checked = true;
			element.querySelector("[name=name]").value = "Layout quiet";
			setSides(element, { [hunter.name]: "predator", [quarry.name]: "prey" });
		});
		const id = await ConflictTracker.startNew();
		await conflictAction("patch", { id, path: "note", value: "Layout: the GC's note" });
		const ended = await game.system.api.startConflict({ type: "chase", name: "Layout ended", sides: { a: { actors: [hunter.uuid] }, b: { actors: [quarry.uuid] } } });
		await conflictAction("end", { id: ended.id, winner: "none" });
		await ConflictTracker.show(id);
		const app = await waitFor(() => {
			const shown = foundry.applications.instances.get(`${SYSTEM_ID}-conflicts`);
			return shown?.rendered && shown.element?.querySelector("[data-action=tellPrey]") && shown.element.querySelector(".spycraft-conflict__ended") ? shown : null;
		}, { message: "Tell the Prey and the ended list" });
		app.element.querySelector(".spycraft-conflict__ended").open = true;
		app.showControls();
		audit("the tabs and the ended list", app.element.querySelector(".spycraft-conflict__tabs"));
		audit("the board's facts", app.element.querySelector(".spycraft-conflict__facts"));
		audit("the drawer's controls", app.element.querySelector(".spycraft-conflict__controls"));
		await app.close({ animate: false });
		const combat = await CONFIG.Combat.documentClass.create({ scene: canvas.scene?.id ?? null, active: true });
		await combat.createEmbeddedDocuments("Combatant", [{ actorId: hunter.id }, { actorId: quarry.id }]);
		await combat.startCombat();
		await game.system.api.startConflict({ type: "chase", name: "Layout alongside", sides: { a: { actors: [hunter.uuid] }, b: { actors: [quarry.uuid] } } });
		await ui.combat.render({ force: true });
		const strip = await waitFor(() => ui.combat.element?.querySelector(".spycraft-combat-conflicts"), { message: "the combat tracker's strip" });
		audit("the combat tracker's strip", strip);
		await combat.delete();
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the M161 pieces").toBeGreaterThan(5);
	}, BUILDING);

	// What M200 adds: the dialog asking what each side uses, every row of it shown.
	it("what a conflict's sides are using (M200)", async () => {
		const { askUsing } = await import("../../module/apps/conflict-using.js");
		const [hunter, quarry] = await Promise.all([makeActor("agent", { name: "Layout using hunter" }), makeActor("agent", { name: "Layout using quarry" })]);
		const car = await makeActor("vehicle", { name: "Layout using car", system: { vehicleType: "standardGround", mph: "50/100" } });
		const findings = [];
		let measured = 0;
		for (const [type, pick] of [["chase", { "a.vehicle": car.uuid, "b.vehicle": "unlisted" }], ["hacking", { "a.computer": "other", "b.computer": "" }]]) {
			answerDialog(async (dialog, element) => {
				for (const [name, value] of Object.entries(pick)) {
					const select = element.querySelector(`[name="${name}"]`);
					select.value = value;
					select.dispatchEvent(new Event("change", { bubbles: true }));
				}
				await frames();
				measured += measure(findings, type, element).length;
				// Only looked at: closed, with nothing left for the harness to press.
				await dialog.close({ animate: false });
				element.replaceChildren();
			});
			expect(await askUsing(type, { sides: { a: { actors: [hunter.uuid] }, b: { actors: [quarry.uuid] } } }), type).toBe(null);
		}
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the M200 pieces").toBeGreaterThan(5);
	}, BUILDING);

	// What M162 adds: the board's title row with Undo last step and the guide's "?", the Lead bar's arrow for its
	// last move, the strip of rounds with one opened, the face-off stacked in a narrow window, and an agent's Strategies.
	it("the conflict tracker's record, undo and teaching (M162)", async () => {
		const { conflictAction, getConflict, sideAdvantages, sideStrategies } = await import("../../module/actions/conflict.js");
		const { ConflictTracker } = await import("../../module/apps/ConflictTracker.js");
		const { StrategyHand } = await import("../../module/apps/StrategyHand.js");
		const { setSetting } = await import("./helpers.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			if (!element) return;
			measured += measure(findings, where, element).length;
		};
		const shown = async (id, selector) => {
			await ConflictTracker.show(id);
			return waitFor(() => {
				const app = foundry.applications.instances.get(`${SYSTEM_ID}-conflicts`);
				return app?.rendered && app.selected === id && app.element?.querySelector(selector) ? app : null;
			}, { message: selector });
		};
		const stored = (id, predicate, message) => waitFor(() => (predicate(getConflict(id)) ? getConflict(id) : null), { message });
		await setSetting("conflictAutoAdvance", false);
		const { id } = await game.system.api.startConflict({ type: "seduction", name: "Layout record", sides: { a: { actors: [], label: "Layout a" }, b: { actors: [], label: "Layout b" } } });
		const pickBoth = async () => {
			for (const side of ["a", "b"]) {
				const option = sideStrategies(getConflict(id), side).find((entry) => entry.met !== false);
				await conflictAction("pick", { id, side, strategy: option.strategy.key });
			}
			await stored(id, (conflict) => conflict.picked.a && conflict.picked.b, "both picks");
		};
		await pickBoth();
		await conflictAction("reveal", { id });
		await stored(id, (conflict) => conflict.step === "roll", "the reveal");
		for (const side of ["a", "b"]) await conflictAction("flatRoll", { id, side });
		const rolled = await stored(id, (conflict) => conflict.flat.a && conflict.flat.b, "the rolls");
		let app = await shown(id, ".spycraft-conflict__faceoff");
		app.setPosition({ width: 420 });
		await app.render({ parts: ["stage"] });
		audit("the face-off, stacked", app.element.querySelector(".spycraft-conflict__faceoff"));
		app.setPosition({ width: 780 });
		if (rolled.flat.a.result === rolled.flat.b.result) await conflictAction("rollOff", { id });
		await conflictAction("resolve", { id });
		const resolved = await stored(id, (conflict) => conflict.step !== "roll", "the resolve");
		if (resolved.step === "advantages") {
			const [key] = sideAdvantages(resolved, resolved.outcome.winner);
			await conflictAction("advantages", { id, choices: { [key]: 1 } });
			await stored(id, (conflict) => conflict.step !== "advantages", "the Advantages");
		}
		await conflictAction("patch", { id, path: "lead", value: Math.max(1, getConflict(id).lead - 1) });
		app = await shown(id, ".spycraft-conflict__record [data-action=showRecord]");
		app.element.querySelector(".spycraft-conflict__record [data-action=showRecord]").click();
		app = await shown(id, ".spycraft-conflict__record-shown");
		audit("the title row with Undo and ?", app.element.querySelector(".spycraft-conflict__title-row"));
		audit("the Lead bar with its arrow", app.element.querySelector(".spycraft-conflict__leadbar"));
		for (const motion of app.element.querySelector(".spycraft-conflict__leadbar").getAnimations({ subtree: true })) motion.finish();
		// Each number in the middle of its cell, measured by the audit as a bar of cells.
		const track = app.element.querySelector(".spycraft-conflict__track");
		const bar = track.getBoundingClientRect();
		expect(auditLayout(track.parentElement, { all: true }).filter(({ kind }) => kind === "cell").length, "the Lead bar's cells measured").toBe(11);
		// The arrow over the bar ends in the middle of the Lead's cell, and stands clear of the bar and the line above it.
		const arrow = app.element.querySelector(".spycraft-conflict__arrow");
		expect(arrow, "the Lead's arrow").toBeTruthy();
		const shaft = arrow.getBoundingClientRect();
		const here = track.querySelector(".spycraft-conflict__cell--here").getBoundingClientRect();
		const tip = arrow.classList.contains("spycraft-conflict__arrow--back") ? shaft.left : shaft.right;
		expect(Math.abs(tip - (here.left + here.right) / 2) <= 2, "the arrow's tip over the Lead").toBe(true);
		expect(shaft.bottom + 5 <= bar.top, "the arrow's head over the bar").toBe(true);
		const ends = app.element.querySelector(".spycraft-conflict__ends").getBoundingClientRect();
		expect(shaft.top - 5 >= ends.bottom, "the arrow's head under the names").toBe(true);
		audit("the strip of rounds", app.element.querySelector(".spycraft-conflict__record"));
		await app.close({ animate: false });
		const agent = await makeActor("agent", { name: "Layout practice" });
		await StrategyHand.show(agent);
		const hand = await waitFor(() => {
			const window = foundry.applications.instances.get(`${SYSTEM_ID}-strategies-${agent.id}`);
			return window?.rendered && window.element.querySelector(".spycraft-strategy-card") ? window : null;
		}, { message: "an agent's Strategies" });
		audit("the Strategies' choices", hand.element.querySelector(".spycraft-strategy-hand__choices"));
		audit("a card in the Strategies", hand.element.querySelector(".spycraft-strategy-card"));
		await hand.close({ animate: false });
		await conflictAction("delete", { id });
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the M162 pieces").toBeGreaterThan(5);
	}, BUILDING);

	// What M199 makes of the Dramatic Conflicts window: the workspace and the rail under the board, and the GC's controls
	// in the workspace's place.
	it("the conflict window's workspace and rail (M199)", async () => {
		const { conflictAction, getConflict, sideStrategies } = await import("../../module/actions/conflict.js");
		const { ConflictTracker } = await import("../../module/apps/ConflictTracker.js");
		const { setSetting, setting } = await import("./helpers.js");
		const [hunter, quarry] = await Promise.all([makeActor("agent", { name: "Layout rail hunter" }), makeActor("agent", { name: "Layout rail quarry" })]);
		const findings = [];
		const counts = {};
		const audit = (where, element) => {
			expect(element, where).toBeTruthy();
			counts[where] = measure(findings, where, element).length;
			expect(counts[where], `${where}: pieces measured`).toBeGreaterThan(0);
		};
		const shown = async (id, selector) => {
			await ConflictTracker.show(id);
			return waitFor(() => {
				const found = foundry.applications.instances.get(`${SYSTEM_ID}-conflicts`);
				return found?.rendered && found.selected === id && found.element?.querySelector(selector) ? found : null;
			}, { message: selector });
		};
		// Wholly inside the window's body, with nothing scrolled.
		const inView = (app, selector) => {
			const element = app.element.querySelector(selector);
			expect(element?.checkVisibility(), `${selector} shown`).toBe(true);
			const box = element.getBoundingClientRect();
			const body = app.element.querySelector(".window-content").getBoundingClientRect();
			expect(box.top >= body.top && box.bottom <= body.bottom && box.right <= body.right, `${selector} in view: ${box.top}–${box.bottom} in ${body.top}–${body.bottom}`).toBe(true);
		};
		const sized = async (app, width, height) => {
			app.setPosition({ width, height });
			await frames();
		};
		const store = async (id, change) => {
			const all = foundry.utils.deepClone(setting("conflicts"));
			change(all[id]);
			await setSetting("conflicts", all);
		};
		for (const old of Object.keys(setting("conflicts") ?? {})) await conflictAction("delete", { id: old });
		await setSetting("conflictAutoAdvance", false);
		const { id } = await game.system.api.startConflict({ type: "chase", sides: { a: { actors: [hunter.uuid] }, b: { actors: [quarry.uuid] } } });
		let app = await shown(id, ".spycraft-conflict__rail [data-action=reveal]");
		expect(app.element.querySelector(".spycraft-conflict__tabs").checkVisibility(), "one conflict has no tabs").toBe(false);
		for (const side of ["a", "b"]) {
			const option = sideStrategies(getConflict(id), side).find((entry) => entry.met !== false);
			await conflictAction("pick", { id, side, strategy: option.strategy.key });
		}
		app = await shown(id, ".spycraft-conflict__rail [data-action=reveal][data-main]");
		await frames();
		audit("choosing, the whole window", app.element);
		audit("the rail while choosing", app.element.querySelector(".spycraft-conflict__rail"));
		// The name and the round stand on one baseline.
		const foot = (selector) => {
			const element = app.element.querySelector(`.spycraft-conflict__title-words ${selector}`);
			const mark = document.createElement("span");
			mark.style.cssText = "display: inline-block; width: 1px; height: 0";
			element.append(mark);
			const { bottom } = mark.getBoundingClientRect();
			mark.remove();
			return bottom;
		};
		expect(Math.abs(foot("h2") - foot("p > span")), "the name and the round on one line").toBeLessThanOrEqual(1);
		// A side's card shows its hand, the GC's controls out of the way and the focus kept.
		const back = (side) => `.spycraft-strategy-card--back[data-side=${side}] [data-action=showHand]`;
		for (const side of ["b", "a"]) {
			app.showControls(true);
			app.element.querySelector(back(side)).click();
			await waitFor(() => app.element.querySelector(`.spycraft-conflict__hand[data-side=${side}]`)?.checkVisibility()
				&& document.activeElement === app.element.querySelector(back(side)), { message: `side ${side}'s hand` });
			expect(app.element.querySelectorAll(".spycraft-strategy-card--shown").length, "one side marked").toBe(1);
			expect(app.element.querySelector(back(side)).getAttribute("aria-pressed")).toBe("true");
			audit(`side ${side} on show`, app.element);
		}
		audit("a hand's head", app.element.querySelector(".spycraft-conflict__hand:not([hidden]) .spycraft-conflict__hand-head"));
		audit("a card in the hand", app.element.querySelector(".spycraft-conflict__hand:not([hidden]) .spycraft-strategy-card"));
		for (const [width, height] of [[1040, 720], [780, 600]]) {
			await sized(app, width, height);
			const cards = app.element.querySelector(".spycraft-conflict__hand:not([hidden]) > .spycraft-conflict__work-body");
			expect(cards.clientHeight, `room for the cards at ${width}×${height}`).toBeGreaterThan(80);
			expect(cards.scrollHeight, `the cards scroll at ${width}×${height}`).toBeGreaterThan(cards.clientHeight);
			inView(app, ".spycraft-conflict__cta");
			inView(app, "[data-action=reveal]");
		}
		// A card Bail Out! opens says so and what it costs (F-088); one a lock closes says why (F-209).
		await quarry.createEmbeddedDocuments("Item", [{ name: "Layout Bail Out", type: "feat", system: { rules: [{ id: "bail", kind: "effect", key: "bailOut" }] } }]);
		await waitFor(() => quarry.system.featEffects?.bailOut, { message: "the quarry's Bail Out!" });
		const lastRound = sideStrategies(getConflict(id), "a").find((entry) => entry.met !== false).strategy.key;
		await store(id, (conflict) => {
			Object.assign(conflict.sides.b.stats, { acceleration: 3, turning: 3 });
			conflict.previous = { ...(conflict.previous ?? {}), a: lastRound };
			conflict.locks = { a: "different" };
		});
		for (const [side, selector] of [["b", ".spycraft-strategy-card__opened"], ["a", ".spycraft-strategy-card__reason"]]) {
			app = await shown(id, back(side));
			app.element.querySelector(back(side)).click();
			const card = await waitFor(() => app.element.querySelector(`.spycraft-conflict__hand[data-side=${side}]:not([hidden]) ${selector}`)?.closest(".spycraft-strategy-card"), { message: `side ${side}'s ${selector}` });
			audit(side === "b" ? "a card Bail Out! opens" : "a card a lock closes", card);
		}
		await store(id, (conflict) => {
			conflict.locks = {};
		});
		// A card whose requirement can't be told: its dashed edge, its band and its words with a hint.
		await store(id, (conflict) => {
			Object.assign(conflict.sides.a.stats, { acceleration: null, turning: null });
			Object.assign(conflict.sides.b.stats, { acceleration: null, turning: null });
		});
		app = await shown(id, ".spycraft-conflict__hand:not([hidden]) .spycraft-strategy-card--unknown .spycraft-strategy-card__requires .spycraft-strategy-card__hinted");
		audit("a card the GC judges", app.element.querySelector(".spycraft-conflict__hand:not([hidden]) .spycraft-strategy-card--unknown"));
		// A narrow window: the rail over the workspace, and nothing sideways.
		await sized(app, 420, 720);
		const rail = app.element.querySelector(".spycraft-conflict__rail").getBoundingClientRect();
		expect(rail.bottom, "the rail above the workspace").toBeLessThanOrEqual(app.element.querySelector(".spycraft-conflict__stage").getBoundingClientRect().top + 1);
		const body = app.element.querySelector(".window-content");
		expect(body.scrollWidth, "nothing sideways").toBeLessThanOrEqual(body.clientWidth);
		audit("the narrow window", app.element);
		await sized(app, 1040, 720);

		await store(id, (conflict) => {
			conflict.strategies = { a: "goGoGo", b: "goGoGo" };
			conflict.step = "roll";
		});
		app = await shown(id, ".spycraft-conflict__faceoff");
		audit("rolling, the whole window", app.element);
		audit("the rail with the sides' Strategies", app.element.querySelector(".spycraft-conflict__rail"));
		expect(app.element.querySelectorAll(".spycraft-conflict__side-lines li").length, "both sides").toBe(2);

		await store(id, (conflict) => {
			conflict.step = "advantages";
			conflict.outcome = { winner: "a", margin: 6, advantages: 2 };
		});
		app = await shown(id, "[data-action=applyAdvantages]");
		audit("the Advantages, the whole window", app.element);
		audit("the picker's head", app.element.querySelector(".spycraft-conflict__picker > .spycraft-conflict__work-head"));
		inView(app, "[data-action=applyAdvantages]");

		// The GC's controls, with changes waiting.
		await store(id, (conflict) => {
			conflict.step = "outside";
			conflict.changes = [{ id: "layoutRail", text: "Layout: a change still waiting", status: "" }];
		});
		app = await shown(id, ".spycraft-conflict__rail .spycraft-conflict__badge");
		app.showControls();
		await frames();
		audit("the toggle and its badge", app.element.querySelector(".spycraft-conflict__rail-foot"));
		audit("the controls, the whole window", app.element);
		audit("the controls' head", app.element.querySelector(".spycraft-conflict__drawer-head"));
		const sections = [...app.element.querySelectorAll(".spycraft-conflict__drawer-section")];
		expect(sections.length, "Setup, the Predator and the Prey").toBe(3);
		sections.forEach((section, index) => audit(`the controls' section ${index + 1}`, section));
		expect(new Set(sections.map((section) => Math.round(section.getBoundingClientRect().top))).size, "one top edge").toBe(1);
		audit("the controls' foot", app.element.querySelector(".spycraft-conflict__controls"));
		expect(app.element.querySelector(".spycraft-conflict__stage").checkVisibility(), "the workspace gives its place").toBe(false);
		await sized(app, 1040, 480);
		const fields = app.element.querySelector(".spycraft-conflict__drawer-body");
		expect(fields.scrollHeight, "the controls scroll").toBeGreaterThan(fields.clientHeight);
		fields.scrollTop = 40;
		expect(fields.scrollTop, "the controls scrolled").toBeGreaterThan(0);
		inView(app, "[data-action=end]");
		inView(app, "[data-action=delete]");
		// A render keeps them open.
		await app.render();
		expect(app.element.querySelector(".spycraft-conflict__drawer").checkVisibility(), "open across a render").toBe(true);
		app.element.querySelector(".spycraft-conflict__drawer-head [data-action=gcControls]").click();
		await waitFor(() => !app.element.querySelector(".spycraft-conflict__drawer").checkVisibility(), { message: "the controls closed" });
		expect(app.element.querySelector(".spycraft-conflict__stage").checkVisibility(), "the workspace back").toBe(true);

		await conflictAction("delete", { id });
		const empty = await waitFor(() => app.element.querySelector("[data-action=openToolkit]"), { message: "the way to the Toolkit" });
		expect(empty.checkVisibility(), "the Toolkit's button shown").toBe(true);
		await sized(app, 1040, 720);
		audit("no conflict", app.element);
		await app.close({ animate: false });
		expect(findings, listed(findings)).toEqual([]);
		expect(Object.keys(counts).length, "the pieces measured").toBeGreaterThan(15);
	}, BUILDING);

	// What M159 adds: a hack's setup with the terminal tick under Internal Access, the stage's seized devices, and an
	// interrogation's money offer with its hint.
	it("the conflict tracker's terminal tick, seized devices and money offer (M159)", async () => {
		const { conflictAction } = await import("../../module/actions/conflict.js");
		const { ConflictTracker } = await import("../../module/apps/ConflictTracker.js");
		const [hacker, owner, cop] = await Promise.all([
			makeActor("agent", { name: "Layout hacker" }), makeActor("agent", { name: "Layout sysop" }), makeActor("agent", { name: "Layout cop" })
		]);
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			expect(element, where).toBeTruthy();
			measured += measure(findings, where, element).length;
		};
		const shown = async (id, selector) => {
			await ConflictTracker.show(id);
			return waitFor(() => {
				const app = foundry.applications.instances.get(`${SYSTEM_ID}-conflicts`);
				return app?.rendered && app.selected === id && app.element?.querySelector(selector) ? app : null;
			}, { message: selector });
		};
		const hack = await game.system.api.startConflict({ type: "hacking", name: "Layout hack", sides: { a: { actors: [hacker.uuid] }, b: { actors: [owner.uuid] } } });
		await conflictAction("patch", { id: hack.id, path: "setup.access", value: "internal" });
		await conflictAction("seizeDevice", { id: hack.id, side: "a", device: "Layout lobby camera" });
		const opened = (app) => {
			app.showControls();
			return app;
		};
		// Each field with the setup around it: a number field and its hint have no words beside them to hold to.
		let app = opened(await shown(hack.id, "[data-path='setup.terminal']"));
		audit("the terminal tick", app.element.querySelector("[data-path='setup.terminal']").closest(".spycraft-conflict__drawer-section"));
		app = await shown(hack.id, ".spycraft-conflict__applied-box");
		app.showControls(false);
		audit("the seized devices", app.element.querySelector(".spycraft-conflict__applied-box"));
		const interrogation = await game.system.api.startConflict({ type: "interrogation", name: "Layout offer", sides: { a: { actors: [cop.uuid] }, b: { actors: [owner.uuid] } } });
		await conflictAction("patch", { id: interrogation.id, path: "setup.incentives.money", value: true });
		await conflictAction("patch", { id: interrogation.id, path: "setup.moneyOffer", value: 5000 });
		app = opened(await shown(interrogation.id, "[data-path='setup.moneyOffer']"));
		audit("the money offer", app.element.querySelector("[data-path='setup.moneyOffer']").closest(".spycraft-conflict__drawer-section"));
		await conflictAction("end", { id: hack.id, winner: "none" });
		await conflictAction("end", { id: interrogation.id, winner: "none" });
		await app.close({ animate: false });
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the M159 pieces").toBeGreaterThan(2);
	}, BUILDING);

	// What M125 adds: the ledger's Mission Design section (plot, a scene list with a dramatic tick, a reserve event and
	// its Bring now) and a crucial check objective's Post task; a special NPC's shots and Reload under big budget, with
	// its carried line; a Rival Approach card's Team accepts and Someone refuses; and the award card's withheld line.
	it("the ledger's worksheet, an NPC's shots and the event and award cards (M125)", async () => {
		const { changeMission } = await import("../../module/actions/mission.js");
		const { bringEvent } = await import("../../module/actions/events.js");
		const { postCard, renderCard } = await import("../../module/chat/cards.js");
		const { PISTOL, cardElement, rendered, setSetting } = await import("./helpers.js");
		const { giveItems } = await import("./harness.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			expect(element, where).toBeTruthy();
			measured += measure(findings, where, element).length;
		};
		await changeMission((ledger) => {
			ledger.plot = "A courier carries the codes across the border.";
			ledger.motivation = "The team owes the courier a favor.";
			ledger.sceneList = [{ id: "s1", name: "The station", dramatic: false, notes: "Meet the courier" }, { id: "s2", name: "The bridge", dramatic: true, notes: "" }];
			ledger.reserveEvents = [{ id: "r1", event: "surpriseChase", when: "trigger", note: "If the courier runs" }];
			ledger.objectives = [{ id: "c1", type: "crucialSkillCheck", grade: 3, scene: 1, label: "Crack the case" }];
		});
		await game.system.api.openLedger();
		const ledger = await waitFor(() => {
			const open = foundry.applications.instances.get(`${game.system.id}-mission-ledger`);
			return open?.rendered && open.element.querySelector("[data-action=bringReserve]") && open;
		}, { message: "the ledger's worksheet" });
		audit("ledger worksheet", ledger.element.querySelector(".spycraft-ledger__design"));
		audit("ledger objective", ledger.element.querySelector("[data-action=postCrucial]")?.closest("tr"));
		await ledger.close({ animate: false });
		await changeMission((ledger) => { Object.assign(ledger, { plot: "", motivation: "", sceneList: [], reserveEvents: [], objectives: [] }); });

		await setSetting("npcAmmo", true);
		await setSetting("campaign", { qualities: ["bigBudget"], year: null });
		const npc = await makeActor("npc", { system: { category: "special" } });
		await giveItems(npc, "weapons", PISTOL);
		// Drawn, the pistol still has only its roll button before its name: an NPC's attack draws its weapon itself.
		await npc.items.find((item) => item.type === "weapon").update({ "system.ready": "drawn" });
		// The modern NPC sheet draws the shared combat section on its Combat tab; the Classic one its Record's Gear box.
		for (const sheetClass of Object.keys(CONFIG.Actor.sheetClasses.npc)) {
			const classic = /classic/i.test(sheetClass);
			await npc.update({ "flags.core.sheetClass": sheetClass });
			const sheet = await renderSheet(npc);
			if (!classic) await openTab(sheet, "combat");
			// The NPC file draws its shots on the weapon row's dim line (M205).
			const shots = await waitFor(() => sheet.element.querySelector(classic ? ".spycraft-attacks__ammo" : ".spycraft-weapon-card__shots"), { message: `the NPC's shots (${sheetClass})` });
			const row = shots.closest(classic ? "tr" : ".spycraft-weapon-card");
			audit(`npc shots (${classic ? "classic" : "modern"})`, row);
			expect(row.querySelector("[data-action=cycleReady], [data-action=dropWeapon]"), `no draw or drop button (${sheetClass})`).toBe(null);
			if (classic) {
				// The Record's roll column is fixed: its roll button stays in it, clear of the name.
				const roll = row.querySelector("[data-action=rollAttack]").getBoundingClientRect();
				const name = row.querySelector("[data-action=viewItem]").getBoundingClientRect();
				const cell = row.querySelector("td").getBoundingClientRect();
				expect(roll.right <= cell.right && cell.right <= name.left, "the Record's roll button stays in its column, clear of the name").toBe(true);
			}
			await sheet.close({ animate: false });
		}
		await setSetting("campaign", { qualities: [], year: null });

		await setSetting("gcActionDice", 6);
		const count = game.messages.size;
		await bringEvent("rivalApproach", { dice: 1, offer: "join" });
		const card = await waitFor(() => game.messages.contents.slice(count).find((message) => message.content.includes("Rival")), { message: "the rival's card" });
		await rendered(card, (element) => element.querySelector("[data-event-action=rivalAccept]"));
		audit("rival card", cardElement(card));
		const award = await postCard(null, await renderCard("mission-card", {
			title: "Operation Layout", base: 300, caliber: "II", threatLevel: 3, withheld: game.i18n.localize("spycraft.mission.withheld"),
			rows: [{ name: "Layout agent", xp: "300", reward: "+0 Reputation" }]
		}));
		await rendered(award);
		audit("award card", cardElement(award));
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the pieces measured").toBeGreaterThan(10);
	}, BUILDING);

	// What M126 adds: Cold Read's and Intercept Communication's cards with their buttons, a Stash Item (Scenery) card's
	// Hide an item here, and the roll dialog with a spoiled square's box (Red Herrings) and a covered-up event's select.
	it("the asked abilities' cards, a scenery stash's button and the roll dialog's new boxes (M126)", async () => {
		const { useFeatAction } = await import("../../module/actions/feat-rules.js");
		const { rollSkillCheck } = await import("../../module/actions/check.js");
		const { cardElement, fillNext, linked, newMessage, rendered, tokensDrawn, viewScene, pause, releaseTargets, tokenOf } = await import("./helpers.js");
		const { cardState } = await import("../../module/chat/check-card.js");
		const { giveItems } = await import("./harness.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			expect(element, where).toBeTruthy();
			measured += measure(findings, where, element).length;
		};
		const classAgent = async (name, levels) => {
			const agent = await makeActor("agent", { ...linked, name: `Layout ${name}` });
			const [cls] = await giveItems(agent, "classes", name);
			await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
			await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
			return agent;
		};
		const face = await classAgent("Faceman", 2);
		const snoop = await classAgent("Snoop", 3);
		const mark = await makeActor("npc", { ...linked, name: "Layout Mark" });
		await viewScene([{ actor: face, x: 5, y: 5 }, { actor: mark, x: 7, y: 5 }, { actor: snoop, x: 9, y: 5 }]);
		releaseTargets();
		await tokensDrawn();
		await pause(500);
		tokenOf(mark).setTarget(true, { releaseOthers: true });
		const ruleOf = (actor, id) => waitFor(() => actor.system.rules?.find((rule) => rule.id === id), { timeout: 20_000, message: id });
		let count = game.messages.size;
		await useFeatAction(face, (await ruleOf(face, "coldRead")).ref);
		const cold = await newMessage(count, (message) => message.getFlag(SYSTEM_ID, "askedAbility")?.kind === "coldRead", "the Cold Read card");
		await rendered(cold, (element) => element.querySelector("[data-asked-action=refuse]"));
		audit("cold read card", cardElement(cold));
		releaseTargets();
		count = game.messages.size;
		fillNext({ place: "The embassy" });
		await useFeatAction(snoop, (await ruleOf(snoop, "interceptCommunication")).ref);
		const intercept = await newMessage(count, (message) => message.getFlag(SYSTEM_ID, "askedAbility")?.kind === "intercept", "the intercept card");
		await rendered(intercept, (element) => element.querySelector("[data-asked-action=deliver]"));
		audit("intercept card", cardElement(intercept));
		await snoop.createEmbeddedDocuments("Item", [{ name: "Layout Microfilm", type: "gear", system: { category: "T", caliber: 1 } }]);
		count = game.messages.size;
		fillNext({});
		await rollSkillCheck(snoop, "sneak", { check: "stashItemScenery" });
		const stash = await newMessage(count, (message) => cardState(message)?.check === "stashItemScenery", "the Stash Item card");
		await rendered(stash, (element) => element.querySelector("[data-card-extra=sceneryStash]"));
		audit("stash card", cardElement(stash));
		// A spoiled square beside the searcher and a cover-up this session, so the roll dialog draws both.
		await canvas.scene.createEmbeddedDocuments("Region", [{
			name: "Layout spoil", shapes: [{ type: "rectangle", x: 900, y: 600, width: 100, height: 100 }],
			flags: { [SYSTEM_ID]: { redHerring: { by: face.uuid } } }
		}]);
		const { epochs } = await import("../../module/actions/feat-rules.js");
		await face.setFlag(SYSTEM_ID, "coverUps", [{ event: "The break-in", dc: 4, session: epochs().session }]);
		let dialogAudited = false;
		answerDialog((_dialog, element) => {
			if (element.querySelector("[name=redHerring]")) {
				audit("roll dialog's spoiled square", element.querySelector("[name=redHerring]").closest(".form-group"));
				dialogAudited = true;
			}
			return undefined;
		});
		await rollSkillCheck(snoop, "investigation", { check: "detectSearch" });
		expect(dialogAudited, "the spoiled-square box drawn").toBe(true);
		answerDialog((_dialog, element) => {
			audit("roll dialog's cover-up", element.querySelector("[name=coverUp]")?.closest(".form-group"));
			return undefined;
		});
		await rollSkillCheck(snoop, "investigation", { check: "research" });
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the pieces measured").toBeGreaterThan(6);
	}, BUILDING);

	// M184: the skill check dialog as a quick roll, closed and with Advanced open. Every row is drawn: a feat's box, a
	// failed try this scene (the retry row), a targeted NPC (the disposition row), a Hands-On check's tag box, a check
	// with a Chapter 2 table (the DC's button), and a focus skill's Focus.
	it("the roll dialog, quick and with Advanced open (M184)", async () => {
		const { rollSkillCheck } = await import("../../module/actions/check.js");
		const { linked, pause, releaseTargets, rollGcCheck, setSetting, tokenOf, tokensDrawn, viewScene } = await import("./helpers.js");
		const findings = [];
		const measured = { closed: 0, open: 0 };
		const audit = (where, element, kind) => {
			expect(element, where).toBeTruthy();
			measured[kind] += measure(findings, where, element).length;
		};
		const agent = await makeActor("agent", {
			...linked, name: "Layout Roller",
			system: { skills: { athletics: { bought: [4] }, drive: { bought: [4], focuses: ["Standard Ground Vehicles"] } } }
		});
		const [feat] = await agent.createEmbeddedDocuments("Item", [{
			name: "Layout Nerve", type: "feat", system: { rules: [{ id: "nerve", kind: "modifier", roll: "skill", value: 2, text: "Steady yourself", uses: { per: "session", max: 1 } }] }
		}]);
		await waitFor(() => agent.system.rules?.some((rule) => rule.ref === `feat:${feat.id}/nerve`), { message: "the feat's rule" });
		const mark = await makeActor("npc", { ...linked, name: "Layout Mark" });
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: mark, x: 7, y: 5 }]);
		releaseTargets();
		await tokensDrawn();
		await pause(500);
		await setSetting("checkAdvancedOpen", false);
		// A Swim failed this scene, then the NPC targeted.
		await rollGcCheck(agent, "athletics", "swim", { values: { dc: 60 }, natural: 2 });
		tokenOf(mark).setTarget(true, { releaseOthers: true });
		let drawn = null;
		answerDialog(async (_dialog, element) => {
			const root = element.querySelector(".spycraft-check-dialog--quick");
			const fold = root.querySelector(".spycraft-check-dialog__advanced");
			drawn = {
				retry: Boolean(root.querySelector(".spycraft-check-dialog__live [name=retry]")),
				// Bind reads no disposition, so its row is hidden (M187); Coercion draws it below.
				disposition: Boolean(root.querySelector("[data-option=useDisposition]")?.hidden),
				// Bind is a secret check, so the dialog says so.
				modeNote: !root.querySelector(".spycraft-check-dialog__mode-note").hidden,
				closed: !fold.open
			};
			audit("quick roll, closed", element, "closed");
			fold.open = true;
			await pause(150);
			drawn.tag = !root.querySelector("[data-check-tag=HDO]").closest("[hidden]");
			drawn.feat = Boolean(root.querySelector("[name='featRules.0']"));
			audit("quick roll, Advanced open", element, "open");
			// Swim, which has a Chapter 2 table, draws the DC's button.
			const check = root.querySelector("[name=check]");
			change(check, [...check.options].find((option) => option.value.startsWith("swim|")).value);
			await pause(150);
			drawn.table = !root.querySelector("[data-dc-table]").hidden;
			audit("quick roll, Swim", element, "open");
			// The modifier guide open (M187), audited with the rest. Its summary and its table's cells are no chip, tick or
			// flex row of entries, so the audit doesn't measure them; the text-centring skill's run checks them instead.
			const guide = root.querySelector(".spycraft-check-dialog__guide");
			guide.open = true;
			await pause(150);
			audit("quick roll, the guide open", element, "open");
			drawn.guide = [...guide.querySelectorAll("tbody tr")].filter((row) => row.getClientRects().length).length > 5;
		});
		await rollSkillCheck(agent, "athletics", { check: "bind" });
		expect(drawn, "the dialog answered").toBeTruthy();
		expect(drawn).toEqual({ retry: true, disposition: true, modeNote: true, closed: true, tag: true, feat: true, table: true, guide: true });
		// A Disposition-tagged Gear check draws the disposition row and the Gear select (M187).
		let coercion = null;
		answerDialog(async (_dialog, element) => {
			const root = element.querySelector(".spycraft-check-dialog--quick");
			const shown = (name) => !root.querySelector(`[data-option=${name}]`).hidden;
			coercion = { disposition: shown("useDisposition"), gear: shown("gearGrade") };
			root.querySelector(".spycraft-check-dialog__advanced").open = true;
			await pause(150);
			audit("quick roll, a Disposition check", element, "open");
		});
		await rollSkillCheck(agent, "intimidate", { check: "coercion" });
		expect(coercion).toEqual({ disposition: true, gear: true });
		releaseTargets();
		answerDialog((_dialog, element) => {
			expect(element.querySelector("[name=focus]"), "the Focus row").toBeTruthy();
			audit("quick roll, a focus skill", element, "closed");
		});
		await rollSkillCheck(agent, "drive");
		expect(findings, listed(findings)).toEqual([]);
		expect(measured.closed, "the pieces measured, closed").toBeGreaterThan(8);
		expect(measured.open, "the pieces measured, open").toBeGreaterThan(measured.closed + 8);
	}, BUILDING);

	// M185: the Knowledge, save and attack dialogs on M184's pattern, each closed and with Advanced open. The attack is
	// made with a two-handed rifle beside a pistol, so its fold opens on its own (One hand ticked), and with a feat's box.
	it("the Knowledge, save and attack dialogs, quick and with Advanced open (M185)", async () => {
		const { rollKnowledgeCheck } = await import("../../module/actions/check.js");
		const { promptSave } = await import("../../module/actions/save.js");
		const { rollAttack } = await import("../../module/actions/attack.js");
		const { PISTOL, RIFLE, agentWithGear, pause, releaseTargets, setSetting, tokensDrawn, viewScene } = await import("./helpers.js");
		const findings = [];
		const measured = { closed: 0, open: 0, guide: 0, note: 0 };
		let guideTitles = 0;
		const seen = [];
		const audit = (where, element, kind) => {
			measured[kind] += measure(findings, where, element).length;
		};
		const both = (name) => answerDialog(async (_dialog, element) => {
			const fold = element.querySelector(".spycraft-check-dialog--quick .spycraft-check-dialog__advanced");
			expect(fold, `${name}'s fold`).toBeTruthy();
			seen.push({ name, open: fold.open });
			fold.open = false;
			await pause(150);
			audit(`${name}, closed`, element, "closed");
			fold.open = true;
			await pause(150);
			audit(`${name}, Advanced open`, element, "open");
			// The modifier guide open as well (M187), its rows measured.
			const guide = element.querySelector(".spycraft-check-dialog__guide");
			expect(guide, `${name}'s modifier guide`).toBeTruthy();
			guide.open = true;
			await pause(150);
			audit(`${name}, the guide open`, element, "guide");
			guideTitles += [...guide.querySelectorAll("tbody tr")].some((row) => row.getClientRects().length) ? 1 : 0;
			guide.open = false;
			// The attack's read-out with another action chosen, its note in place of the odds (M209).
			const action = element.querySelector("[name=action]");
			if (name === "attack" && action) {
				change(action, "disarm");
				await pause(150);
				const odds = element.querySelector(".spycraft-check-dialog__odds");
				// Never cut at the read-out's edge: the words wrap (F-181).
				seen.push({ name: "attack note", note: odds?.textContent ?? "", cut: odds ? odds.scrollWidth > odds.clientWidth + 1 || odds.getBoundingClientRect().right > odds.closest(".spycraft-check-dialog__readout").getBoundingClientRect().right + 1 : true });
				// Its own count: the guide's is held to at least the open dialogs', which this would lift.
				audit(`${name}, another action's note`, element, "note");
				change(action, "standardAttack");
			}
			return undefined;
		});
		const agent = await agentWithGear([RIFLE, PISTOL]);
		const [feat] = await agent.createEmbeddedDocuments("Item", [{
			name: "Layout Steady", type: "feat",
			system: { rules: [
				{ id: "steady", kind: "modifier", roll: "attack", value: 1, text: "Steady aim", uses: { per: "session", max: 1 } },
				// A trade-off whose words start with its name, drawn as one run of words beside its number (F-108).
				{ id: "trade", kind: "tradeoff", text: "Layout Steady: penalty for damage", max: 2, damage: 1 }
			] }
		}]);
		await waitFor(() => agent.system.rules?.some((rule) => rule.ref === `feat:${feat.id}/steady`), { message: "the feat's rule" });
		const npc = await importFromPack("npcs", "Thug");
		releaseTargets();
		await viewScene([{ actor: agent, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY }, { actor: npc, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
		const [agentToken, npcToken] = await tokensDrawn(agent, npc);
		const actor = agentToken.actor;
		for (const name of [RIFLE, PISTOL]) await actor.items.find((item) => item.name === name).update({ "system.ready": "drawn" });
		await setSetting("checkAdvancedOpen", false);
		await setSetting("attackAdvancedOpen", false);
		try {
			both("knowledge");
			await rollKnowledgeCheck(actor);
			both("reflex save");
			await promptSave(actor, "reflex");
			npcToken.setTarget(true, { releaseOthers: true });
			both("attack");
			await rollAttack(actor, { weapon: actor.items.find((item) => item.name === RIFLE).id });
		} finally {
			releaseTargets();
		}
		expect(seen.map(({ name }) => name)).toEqual(["knowledge", "reflex save", "attack", "attack note"]);
		expect(seen.at(-1).note, "the note drawn").toBe(game.i18n.localize("spycraft.attack.readoutAction"));
		expect(seen.at(-1).cut, "the note whole, wrapped rather than cut (F-181)").toBe(false);
		expect(seen.find(({ name }) => name === "attack").open, "the attack's fold opens with One hand ticked").toBe(true);
		expect(findings, listed(findings)).toEqual([]);
		expect(measured.closed, "the pieces measured, closed").toBeGreaterThan(8);
		expect(measured.open, "the pieces measured, open").toBeGreaterThan(measured.closed + 8);
		expect(measured.guide, "the pieces measured, the guide open too").toBeGreaterThanOrEqual(measured.open);
		expect(measured.note, "the pieces measured, another action's note").toBeGreaterThan(0);
		expect(guideTitles, "each dialog's guide drew its rows").toBe(3);
	}, BUILDING);

	// The wide windows (M196): a roll dialog's open folds stand beside its fields, their titles where they were clicked; the
	// GC's windows and dialogs stand in columns, none of them near a screen tall, and stack them when narrow.
	it("the roll dialogs' folds beside the fields, and the GC's windows in columns (M196)", async () => {
		const { rollSkillCheck } = await import("../../module/actions/check.js");
		const { GroupCheckApp } = await import("../../module/apps/GroupCheckApp.js");
		const { RollRequestApp } = await import("../../module/apps/RollRequestApp.js");
		const { askNewConflict } = await import("../../module/apps/conflict-start.js");
		const { startComplexTask } = await import("../../module/chat/task-card.js");
		const { pause, setSetting, viewScene } = await import("./helpers.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			measured += measure(findings, where, element).length;
		};
		const agents = [];
		for (let index = 0; index < 4; index++) agents.push(await premadeAgent());
		const thug = await importFromPack("npcs", "Thug");
		await viewScene([{ actor: agents[0], x: 5, y: 5 }, { actor: thug, x: 8, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
		await setSetting("checkAdvancedOpen", false);
		await setSetting("modifierGuideOpen", false);
		let seen = null;
		answerDialog(async (dialog, element) => {
			const root = element.querySelector(".spycraft-check-dialog--quick");
			const main = root.querySelector(".spycraft-check-dialog__main");
			const part = (key) => root.querySelector(`.spycraft-check-dialog__${key}`);
			seen = { base: element.offsetWidth, steps: [] };
			for (const key of ["advanced", "guide"]) {
				const summary = part(key).querySelector("summary");
				const offset = () => Math.round(summary.getBoundingClientRect().top - element.getBoundingClientRect().top);
				const width = main.offsetWidth;
				const before = offset();
				summary.click();
				await pause(300);
				const body = part(key).querySelector(key === "guide" ? "table" : ".spycraft-check-dialog__advanced-body").getBoundingClientRect();
				seen.steps.push({
					beside: root.dataset.beside, moved: Math.abs(offset() - before) > 2, width: Math.abs(main.offsetWidth - width) <= 12,
					right: body.left >= main.getBoundingClientRect().right, inside: body.right <= element.getBoundingClientRect().right
				});
				audit(`the skill check, ${key} open`, element);
			}
			const box = element.getBoundingClientRect();
			seen.wide = box.width > box.height;
			// A control in the column beside still submits, and the folds closed give the width back.
			for (const key of ["guide", "advanced"]) part(key).querySelector("summary").click();
			await pause(300);
			seen.closed = { beside: root.dataset.beside ?? "", width: element.offsetWidth };
		});
		await rollSkillCheck(agents[0], "athletics", { check: "bind" });
		const step = { moved: false, width: true, right: true, inside: true };
		expect(seen.steps).toEqual([{ beside: "advanced", ...step }, { beside: "advanced guide", ...step }]);
		expect(seen.wide, "wider than tall with both open").toBe(true);
		expect(seen.closed, "as it was").toEqual({ beside: "", width: seen.base });

		// Game Control's Mission page, once the Action Dice window's, is measured with Game Control's pages.
		for (const App of [GroupCheckApp, RollRequestApp]) {
			const app = await App.open();
			await waitFor(() => app.rendered && app.element.querySelector(".spycraft-form-columns"), { message: App.name });
			await frames();
			const columns = () => [...app.element.querySelectorAll(".spycraft-form-columns__column")].map((column) => Math.round(column.getBoundingClientRect().left));
			expect(new Set(columns()).size, `${App.name}: side by side`).toBe(2);
			const box = app.element.getBoundingClientRect();
			expect(box.height < box.width, `${App.name}: ${Math.round(box.width)} by ${Math.round(box.height)}, wider than tall`).toBe(true);
			audit(App.name, app.element);
			app.setPosition({ width: 420, height: "auto" });
			await frames();
			expect(new Set(columns()).size, `${App.name}: stacked when narrow`).toBe(1);
			audit(`${App.name}, narrow`, app.element);
			await app.close({ animate: false });
		}
		// A Group Check's other kinds draw other rows.
		const group = await GroupCheckApp.open();
		for (const mode of ["opposed", "cooperative", "innuendo"]) {
			change(group.element.querySelector("[name=mode]"), mode);
			await pause(150);
			audit(`GroupCheckApp, ${mode}`, group.element);
		}
		await group.close({ animate: false });

		for (const [name, ask] of [["Start a Dramatic Conflict", askNewConflict], ["Complex Task", startComplexTask]]) {
			let shape = null;
			answerDialog(async (dialog, element) => {
				await pause(150);
				const box = element.getBoundingClientRect();
				shape = { wide: box.width > box.height };
				audit(name, element);
				// Closed with nothing left for the harness to press, so nothing is started.
				await dialog.close({ animate: false });
				element.replaceChildren();
			});
			ask();
			await waitFor(() => shape, { message: name });
			expect(shape, name).toEqual({ wide: true });
			await waitFor(() => ![...foundry.applications.instances.values()].some((app) => app instanceof foundry.applications.api.DialogV2 && app.rendered), { message: `${name} closed` });
		}
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the pieces measured").toBeGreaterThan(60);
	}, BUILDING);

	// The Intel Phase window (M127, M131–M132), with a player's premade agent holding mission gear, a bundle offered
	// with a pick, a pick still to choose and a Common Item, and one of two agents' votes cast, so every row, chip and
	// button is drawn; the mission's facts with objectives briefed, met and kept back; the planning countdown running;
	// and the agent's steps, with their Reserve and Common Items open on the card. The mission ledger's bundle section too.
	it("the Intel Phase window and the ledger's bundle", async () => {
		const { addBundleEntry, addBundleItem, castVote, offerBundle, startPlanningTimer } = await import("../../module/actions/intel-phase.js");
		const { changeMission, setIntelPhase } = await import("../../module/actions/mission.js");
		const { PLAYER_ID, givePlayer } = await import("./player.js");
		await setIntelPhase(true);
		await changeMission((ledger) => {
			ledger.name = "Operation Layout";
			ledger.timeLimit = { scene: 2, ignored: false };
			ledger.gearRestrictions = [{ id: "g1", key: "weapons", ignored: false, options: [] }];
			ledger.objectives = [
				{ id: "o1", type: "infiltrate", grade: 2, scene: 1, label: "The customs house", briefed: true },
				{ id: "o2", type: "acquire", grade: 2, scene: 2, label: "", briefed: true, done: true },
				{ id: "o3", type: "neutralize", grade: 3, scene: 2, label: "The harbor master" }
			];
		});
		await startPlanningTimer(10);
		const agent = await premadeAgent();
		await givePlayer(agent);
		await agent.update({ "system.gear.missionItems": ["Rope", "Chalk"], "system.gear.reserve.items": 1 });
		// A second agent on the team, who hasn't voted, so the bundle stays offered with its votes showing.
		const second = await makeActor("agent");
		await second.update({ [`ownership.${PLAYER_ID}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
		// A third, whose player isn't logged in: their card and their vote row carry the Away pill.
		const { makePlayer } = await import("./helpers.js");
		const absent = await makeActor("agent");
		await absent.update({ [`ownership.${(await makePlayer()).id}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
		const { fromPack } = await import("./harness.js");
		const { PISTOL } = await import("./helpers.js");
		await addBundleItem(await fromPack("weapons", PISTOL));
		await addBundleEntry("pick", { caliber: 2 });
		await addBundleEntry("common", { name: "Rope" });
		await offerBundle();
		await castVote(agent, "accept");
		await game.system.api.openIntelPhase();
		const app = await waitFor(() => {
			const open = foundry.applications.instances.get(`${game.system.id}-intel-phase`);
			return open?.rendered && open.element.querySelector(`[data-actor-id="${agent.id}"] .spycraft-intel-card__items`) && open;
		}, { message: "the Intel Phase window with the agent's gear" });
		await redraw(app, () => app.render());
		// The agent's Reserve and Common Items, open on their card.
		const editor = app.element.querySelector(`[data-actor-id="${agent.id}"] [data-gear-editor]`);
		editor.open = true;
		expect(app.element.querySelector("[data-countdown]"), "the countdown").toBeTruthy();
		expect(app.element.querySelectorAll("[data-objective]").length, "the objectives").toBe(3);
		expect(app.element.querySelectorAll(`[data-actor-id="${agent.id}"] [data-step]`).length, "the steps").toBe(6);
		expect(app.element.querySelector(".spycraft-intel-phase__votes"), "the votes").toBeTruthy();
		expect(app.element.querySelector(`[data-actor-id="${absent.id}"] .spycraft-intel-card__head .spycraft-tag--muted`), "the absent agent's Away pill").toBeTruthy();
		const findings = auditLayout(app.element).map((finding) => ({ ...finding, path: `intel phase: ${finding.path}` }));
		const measured = new Map();
		for (const { kind } of auditLayout(app.element, { all: true })) measured.set(kind, (measured.get(kind) ?? 0) + 1);
		await game.system.api.openLedger();
		const ledger = await waitFor(() => foundry.applications.instances.get(`${game.system.id}-mission-ledger`)?.rendered
			&& foundry.applications.instances.get(`${game.system.id}-mission-ledger`), { message: "the mission ledger" });
		const section = ledger.element.querySelector("[data-bundle-drop]");
		const ledgerMeasured = measure(findings, `ledger bundle`, section).length;
		await app.close({ animate: false });
		await ledger.close({ animate: false });
		expect(findings, listed(findings)).toEqual([]);
		// The chips, the agent's card rows, the votes and the bundle's lines were measured, not skipped.
		expect([...measured.values()].reduce((sum, count) => sum + count, 0), "pieces measured").toBeGreaterThan(40);
		// The Ready ticks and the objectives' Briefed ticks; the steps, the countdown and the readout chips.
		expect(measured.get("tick") ?? 0, "the Ready and Briefed ticks").toBeGreaterThan(3);
		expect(measured.get("chip") ?? 0, "the chips").toBeGreaterThan(20);
		expect(ledgerMeasured, "the ledger's bundle rows").toBeGreaterThan(3);
	}, BUILDING);

	// The mission globe (M136): the Intel Phase window's location line, with its chip and buttons; the globe found,
	// with its readout, the place's names, the stamp, a picture's caption and its bar; a picture put up large; and the
	// GC's form, with a picture's row, a search's results and a found picture's tick.
	it("the mission globe, its form and the Intel Phase window's location line", async () => {
		const { hideLocation, openLocationEditor, openLocator, setMissionLocation } = await import("../../module/actions/locator.js");
		const { setIntelPhase } = await import("../../module/actions/mission.js");
		const { SETTINGS } = await import("../../module/settings.js");
		const { setSetting } = await import("./helpers.js");
		await setIntelPhase(true);
		await setSetting(SETTINGS.briefingMotion, "off");
		await setMissionLocation({
			name: "Dubai", region: "United Arab Emirates", country: "United Arab Emirates", lat: 25.2048, lon: 55.2708,
			images: [
				{ id: "one", src: "icons/svg/castle.svg", caption: "The tower", credit: "A. Someone · CC BY-SA 4.0", link: "https://commons.wikimedia.org/wiki/File:Tower.jpg" },
				{ id: "two", src: "icons/svg/bridge.svg", caption: "The creek" }
			]
		});
		const findings = [];
		const measured = new Map();
		const audit = (element, where) => {
			for (const { kind } of measure(findings, where, element)) measured.set(kind, (measured.get(kind) ?? 0) + 1);
		};
		const opened = (id, selector, what) => waitFor(() => {
			const app = foundry.applications.instances.get(`${game.system.id}-${id}`);
			return app?.rendered && app.element.querySelector(selector) && app;
		}, { message: what });
		await game.system.api.openIntelPhase();
		const phase = await opened("intel-phase", "[data-location-name]", "the Intel Phase window's location line");
		audit(phase.element.querySelector(".spycraft-intel-phase__location"), "location line");
		await openLocator({ animate: false });
		const globe = await opened("locator", ".spycraft-locator__lock--on", "the globe, found");
		expect(globe.element.querySelectorAll(".spycraft-locator__shot--on").length, "the pictures").toBe(2);
		audit(globe.element, "globe");
		await click(globe, "[data-action=enlarge][data-id=one]");
		audit(globe.element.querySelector(".spycraft-locator__large"), "large picture");
		await openLocationEditor();
		const form = await opened("location-editor", ".spycraft-location-editor__image", "the location form");
		const search = form.element.querySelector("[data-search]");
		await waitFor(async () => {
			search.value = "san";
			search.dispatchEvent(new Event("input", { bubbles: true }));
			return form.element.querySelector(".spycraft-location-editor__result");
		}, { message: "the cities found" });
		// Found pictures, as a lookup would list them, so their ticks are drawn.
		const list = document.createElement("ul");
		list.className = "spycraft-list spycraft-ops__rows spycraft-location-editor__found";
		list.innerHTML = "<li class=\"spycraft-ops__row\"><label><input type=\"checkbox\"><img src=\"icons/svg/castle.svg\" alt=\"\"><span class=\"spycraft-ops__grow\">The tower</span></label></li>".repeat(2);
		form.element.querySelector(".spycraft-location-editor__form > section:last-of-type").append(list);
		audit(form.element, "location form");
		await form.close({ animate: false });
		await globe.close({ animate: false });
		await phase.close({ animate: false });
		await hideLocation();
		await setMissionLocation(null);
		await setSetting(SETTINGS.briefingMotion, "auto");
		expect(findings, listed(findings)).toEqual([]);
		// The Shown chip and the buttons; the readout's and the fields' rows; the found pictures' ticks.
		expect(measured.get("chip") ?? 0, "the chips and buttons").toBeGreaterThan(10);
		expect(measured.get("row") ?? 0, "the icon rows").toBeGreaterThan(8);
		expect(measured.get("tick") ?? 0, "the found pictures' ticks").toBe(2);
	}, BUILDING);

	// Game Control's pages, with a premade agent holding dice in every place an agent keeps them, so the Agents
	// panel's cards and the Action dice page's totals, notes and lists are drawn. The Intel files page has a drawer of
	// three briefings: one not sent, one sent and read by the player, and one marked shown by hand, with a folder open.
	it("Game Control's pages", async () => {
		const { setBriefingShown, transmitBriefing } = await import("../../module/actions/briefing.js");
		const { asPlayer } = await import("./player.js");
		const { conflictAction } = await import("../../module/actions/conflict.js");
		const folder = await CONFIG.Folder.documentClass.create({ name: "Layout drawer", type: "JournalEntry" });
		const briefing = async (name, system = {}) => (await CONFIG.JournalEntry.documentClass.create({
			name,
			folder: folder.id,
			pages: [{ name, type: "briefing", text: { content: "<p>Meet the contact at the pier.</p>" }, system: { from: "Control", to: "The team", ...system } }]
		})).pages.contents[0];
		await briefing("Operation Unsent", { subject: "The pier", classification: "topSecret" });
		const sent = await briefing("Operation Sent", { subject: "The ledger" });
		await setBriefingShown(await briefing("Operation Aloud"), true);
		const record = await transmitBriefing(sent);
		// The player's browser plays it to the end, so the folder has a receipt to show.
		await asPlayer(async ({ id, record }) => {
			const open = () => foundry.applications.instances.get(id);
			for (let tries = 0; tries < 80 && !(open()?.rendered && open().record?.id === record); tries++) await new Promise((resolve) => setTimeout(resolve, 100));
			open().skip();
			await open().finished;
			await open().close({ animate: false });
			return true;
		}, { id: `${game.system.id}-briefing`, record: record.id });
		const { BriefingViewer } = await import("../../module/apps/BriefingViewer.js");
		await (await waitFor(() => BriefingViewer.instance?.rendered && BriefingViewer.instance, { message: "the GC's copy of the briefing" })).close({ animate: false });
		const agent = await premadeAgent();
		await agent.update({
			"system.drained": 1,
			"system.actionDice.value": 3,
			"system.actionDice.fleeting": [{ count: 1, lasts: "combat", source: "Hot-Blooded" }],
			"system.actionDice.extra": [{ id: "layoutBait", die: 4, count: 1, lasts: "scene", source: "Bait and Switch", item: "" }]
		});
		// The GC holds a Fortunate d4 apart, so the GC's row draws its Bonus dice list too (F-131).
		const gcHeldBefore = game.settings.get(SYSTEM_ID, "gcHeldDice");
		await game.settings.set(SYSTEM_ID, "gcHeldDice", { entries: [{ id: "layoutFortunate", die: 4, count: 1, lasts: "scene", source: "Fortunate" }] });
		// A chase running, so the Dramatic Conflicts panel draws a row beside its chips (M166).
		const chase = await game.system.api.startConflict({
			type: "chase", name: "Layout chase", sides: { a: { actors: [agent.uuid] }, b: { actors: [], bonus: 0, label: "Layout pursuers" } }
		});
		// The Campaign panel with a setup and two qualities, so its lines and tags are drawn.
		const campaignBefore = { setup: game.settings.get(SYSTEM_ID, "campaignSetup"), campaign: game.settings.get(SYSTEM_ID, "campaign") };
		await game.settings.set(SYSTEM_ID, "campaignSetup", { done: true, organization: "Office of Strategic Affairs", campaign: "Operation Layout" });
		await game.settings.set(SYSTEM_ID, "campaign", { qualities: ["gritty", "eliteOps"], year: null });
		// What the campaign leaves out, some of each ticked and a feat named, so its runs of ticks and its field are drawn.
		const bansBefore = game.settings.get(SYSTEM_ID, "campaignBans");
		await game.settings.set(SYSTEM_ID, "campaignBans", { classes: ["Hacker", "Illuminatus"], trees: ["tradecraft"], feats: ["Personal Lieutenant"] });
		const sheet = await game.system.api.openGmToolkit();
		await waitFor(() => sheet?.rendered && sheet.element?.querySelector(`[data-agent-id="${agent.id}"]`), { message: "the toolkit with the agent" });
		const findings = [];
		let measured = 0;
		const intel = new Map();
		const chips = new Map();
		let cells = 0;
		const tally = (id, element) => chips.set(id, auditLayout(element, { all: true }).filter(({ kind }) => kind === "chip").length);
		// The banner's Threat Level chip, and the panel it drops with a step taken, so its reward line is drawn (M201).
		const adjustmentBefore = game.settings.get(SYSTEM_ID, "threatAdjustment");
		await game.settings.set(SYSTEM_ID, "threatAdjustment", 1);
		const threat = await waitFor(() => sheet.element.querySelector(".spycraft-gm-toolkit__threat:has(.spycraft-gm-toolkit__threat-reward)"), { message: "the step's reward" });
		tally("banner", sheet.element.querySelector(".spycraft-gm-toolkit__header"));
		for (const width of [820, 480]) {
			sheet.setPosition({ width });
			await frames();
			const panel = sheet.element.querySelector(".spycraft-gm-toolkit__threat");
			panel.showPopover();
			await frames();
			tally("threat", panel);
			measured += measure(findings, `the banner and its Threat Level at ${width}`, sheet.element.querySelector(".spycraft-gm-toolkit__header")).length;
			const box = panel.getBoundingClientRect();
			expect(box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight, `the panel on the screen at ${width}`).toBe(true);
			const header = sheet.element.querySelector(".spycraft-gm-toolkit__header").getBoundingClientRect();
			const last = sheet.element.querySelector(".spycraft-gm-toolkit__header > .spycraft-gm-toolkit__glyph:last-of-type").getBoundingClientRect();
			expect(last.right, `the banner's glyphs inside it at ${width}`).toBeLessThanOrEqual(header.right);
			panel.hidePopover();
		}
		sheet.setPosition({ width: 820 });
		expect(threat.isConnected, "the panel measured is the one drawn").toBe(true);
		await game.settings.set(SYSTEM_ID, "threatAdjustment", adjustmentBefore);
		for (const { id } of sheet.constructor.TABS.primary.tabs) {
			await openTab(sheet, id);
			if (id === "conflicts") await waitFor(() => sheet.element.querySelector(`[data-conflict-id="${chase.id}"]`), { message: "the chase's row" });
			if (["conflicts", "dice", "mission", "campaign"].includes(id)) tally(id, sheet.element.querySelector(`.tab[data-tab="${id}"]`));
			if (id === "dice") expect(sheet.element.querySelector("[data-holder=gc] [data-store=held] li"), "the GC's held d4 listed").toBeTruthy();
			if (id === "campaign") {
				expect(sheet.element.querySelectorAll("[data-campaign-bans] [data-campaign-ban]").length, "a tick for each class and feat tree").toBeGreaterThanOrEqual(43);
				expect(sheet.element.querySelectorAll("[data-campaign-bans] [data-campaign-ban]:checked").length, "those left out ticked").toBe(3);
				expect(sheet.element.querySelector("[data-campaign-banned-feats]").value, "the feat named").toBe("Personal Lieutenant");
			}
			// Create Dramatic Conflict, in sight (its window's cards are measured with the diagrams' test).
			if (id === "conflicts") cells = sheet.element.querySelectorAll("[data-action=createConflict]").length;
			if (id === "intel") {
				// The sent briefing's folder laid open, once its read count has come in, so its facts, receipts and buttons are drawn.
				const file = await waitFor(() => {
					const found = [...sheet.element.querySelectorAll("[data-file]")].find((entry) => entry.dataset.file === sent.uuid);
					return found?.querySelector("[data-receipt=finished]") && found;
				}, { message: "the sent briefing's folder, with its receipt" });
				file.querySelector("[data-action=openFile]").click();
				// The folder slides open: measured once it has.
				await waitFor(() => file.querySelector(".spycraft-file__inside").getBoundingClientRect().height > 100, { message: "the folder open" });
				await new Promise((resolve) => setTimeout(resolve, 400));
				for (const { kind } of auditLayout(sheet.element, { all: true })) intel.set(kind, (intel.get(kind) ?? 0) + 1);
			}
			measured += measure(findings, id, sheet.element).length;
		}
		await sheet.close({ animate: false });
		await game.settings.set(SYSTEM_ID, "campaignSetup", campaignBefore.setup);
		await game.settings.set(SYSTEM_ID, "campaign", campaignBefore.campaign);
		await game.settings.set(SYSTEM_ID, "campaignBans", bansBefore);
		await game.settings.set(SYSTEM_ID, "gcHeldDice", gcHeldBefore);
		await conflictAction("delete", { id: chase.id });
		await agent.delete();
		await folder.delete({ deleteSubfolders: true, deleteContents: true });
		expect(findings, listed(findings)).toEqual([]);
		// The Threat Level's chip and its five steps, the Dramatic Conflicts panel's Create button, the Campaign page's two
		// quality tags and its button, and the Action dice and Mission pages' buttons.
		expect(chips.get("banner"), "the banner's chip").toBeGreaterThanOrEqual(1);
		expect(chips.get("threat"), "the Threat Level's steps").toBeGreaterThanOrEqual(5);
		expect(cells, "the Conflicts page's Create Dramatic Conflict").toBe(1);
		expect(chips.get("conflicts"), "the Conflicts page's button measured").toBeGreaterThanOrEqual(1);
		expect(chips.get("campaign"), "the Campaign page's chips").toBeGreaterThanOrEqual(3);
		// The Action dice page's three labelled buttons and the Mission page's eighteen (M202).
		expect(chips.get("dice"), "the Action dice page's buttons").toBeGreaterThanOrEqual(3);
		expect(chips.get("mission"), "the Mission page's buttons").toBeGreaterThanOrEqual(18);
		expect(measured, "pieces measured").toBeGreaterThan(10);
		// The cabinet's chips (filters, the drawer's label and count, the folders' tabs, the receipts), its Shown ticks
		// and its rows of an icon or a light beside words were measured, not skipped.
		expect(intel.get("chip") ?? 0, "the cabinet's chips").toBeGreaterThan(8);
		expect(intel.get("tick") ?? 0, "the Shown ticks").toBeGreaterThan(2);
		expect(intel.get("row") ?? 0, "the cabinet's icon rows").toBeGreaterThan(3);
	}, BUILDING);

	// Game Control's Action dice and Mission pages (M202; once the Action Dice window): the pool and its roll, the
	// mission's and the scene's buttons in two columns, a logged-in player's agent and an absent player's, marked away, in
	// a dramatic scene with campaign qualities in play.
	it("Game Control's Action dice and Mission pages", async () => {
		const { givePlayer } = await import("./player.js");
		const { closeGameControl, openGameControl } = await import("./helpers.js");
		const agent = await premadeAgent();
		await givePlayer(agent);
		const absent = await makePlayer();
		const away = await premadeAgent();
		await away.update({ [`ownership.${absent.id}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
		const before = { dramatic: game.settings.get(SYSTEM_ID, "dramaticScene"), campaign: game.settings.get(SYSTEM_ID, "campaign") };
		await game.settings.set(SYSTEM_ID, "dramaticScene", true);
		await game.settings.set(SYSTEM_ID, "campaign", { qualities: ["gritty", "eliteOps"], year: null });
		const sheet = await openGameControl("dice");
		await waitFor(() => sheet.element.querySelector(`tr[data-agent-id="${agent.id}"]`)
			&& sheet.element.querySelector(`tr[data-agent-id="${away.id}"] .spycraft-gc-dice__offline`), { message: "the page with both agents' rows" });
		const findings = [];
		const kinds = new Map();
		for (const { kind } of measure(findings, "the Action dice page", sheet.element)) kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
		await openTab(sheet, "mission");
		await waitFor(() => sheet.element.querySelector(".tab[data-tab=mission] .spycraft-gc-dice__campaign"), { message: "the qualities in play" });
		await frames();
		const columns = [...sheet.element.querySelectorAll(".tab[data-tab=mission] .spycraft-form-columns__column")].map((column) => Math.round(column.getBoundingClientRect().left));
		expect(new Set(columns).size, "the mission and the scene side by side").toBe(2);
		for (const { kind } of measure(findings, "the Mission page", sheet.element)) kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
		await closeGameControl(sheet);
		await game.settings.set(SYSTEM_ID, "dramaticScene", before.dramatic);
		await game.settings.set(SYSTEM_ID, "campaign", before.campaign);
		await Actor.implementation.deleteDocuments([agent.id, away.id]);
		expect(findings, listed(findings)).toEqual([]);
		// The 21 labelled buttons (the roll, the hint and Start session on the Action dice page; two for the Caliber, four
		// for the mission and twelve tools on the Mission page) were measured as chips and as icon rows, the Dramatic tick
		// (the Intel Phase is started and ended in its own window), and the roll beside its die.
		expect(kinds.get("chip") ?? 0, "the buttons as chips").toBeGreaterThanOrEqual(21);
		expect(kinds.get("row") ?? 0, "the buttons' icons").toBeGreaterThanOrEqual(21);
		expect(kinds.get("tick") ?? 0, "the Dramatic tick").toBeGreaterThanOrEqual(1);
		expect(kinds.get("field") ?? 0, "the roll beside its die").toBeGreaterThanOrEqual(1);
	}, BUILDING);

	// The Agents cards set their attributes all beside their names or all under them, never some of each: a name too long
	// to share its line puts every card's attributes under its name, at the left; shortened, every card's go beside.
	it("Game Control's agent cards agree on where the attributes go", async () => {
		const short = await makeActor("agent", { name: "Lark" });
		const long = await makeActor("agent", { name: "An agent whose code name runs on and on, far past the room the attributes leave" });
		const sheet = await game.system.api.openGmToolkit();
		await openTab(sheet, "agents");
		const list = await waitFor(() => sheet.rendered && sheet.element.querySelector(`[data-agent-id="${long.id}"]`)?.closest(".spycraft-gm-toolkit__agent-list"), { message: "the cards" });
		/** Where each card's attributes sit: beside the name (one line) or under it, and whether at the card's left. */
		const places = () => [short, long].map(({ id }) => {
			const row = list.querySelector(`[data-agent-id="${id}"]`);
			const name = row.querySelector(".spycraft-gm-toolkit__agent").getBoundingClientRect();
			const stats = row.querySelector(".spycraft-gm-toolkit__stats").getBoundingClientRect();
			const info = row.querySelector(".spycraft-gm-toolkit__agent-info").getBoundingClientRect();
			return { beside: stats.top < name.bottom - 1, left: Math.abs(stats.left - info.left) <= 1 };
		});
		const under = await waitFor(() => !list.classList.contains("is-inline") && places(), { message: "the attributes under the names" });
		expect(under, "every card's attributes under its name, at the left").toEqual([{ beside: false, left: true }, { beside: false, left: true }]);
		await long.update({ name: "Wren" });
		const listNow = () => sheet.element.querySelector(".spycraft-gm-toolkit__agent-list");
		await waitFor(() => listNow()?.querySelector(`[data-agent-id="${long.id}"]`)?.textContent.includes("Wren") && listNow().classList.contains("is-inline"), { message: "the attributes beside the names" });
		const rows = [short, long].map(({ id }) => {
			const row = listNow().querySelector(`[data-agent-id="${id}"]`);
			const name = row.querySelector(".spycraft-gm-toolkit__agent").getBoundingClientRect();
			return row.querySelector(".spycraft-gm-toolkit__stats").getBoundingClientRect().top < name.bottom - 1;
		});
		expect(rows, "every card's attributes beside its name").toEqual([true, true]);
		await sheet.close({ animate: false });
		await short.delete();
		await long.delete();
	}, BUILDING);

	// A briefing (M128): its viewer in each of the four looks, played to the end, with stamps, memo lines, a heading,
	// a list and a redaction; and its page, in edit mode with its settings and in the Journal with its buttons.
	it("a briefing's viewer and page", async () => {
		const { openTransmitDialog, previewBriefing } = await import("../../module/actions/briefing.js");
		const entry = await CONFIG.JournalEntry.documentClass.create({
			name: "Layout briefing",
			pages: [{
				name: "Operation Layout",
				type: "briefing",
				text: { content: "<h2>Objectives</h2><p>Meet @Redact[Agent Lark] at the pier.</p><ul><li>Recover the ledger.</li><li>Leave no trace.</li></ul>" },
				system: { stamps: ["topSecret", "eyesOnly"], from: "Control", to: "The team", subject: "The pier", classification: "topSecret" }
			}]
		});
		const page = entry.pages.contents[0];
		const findings = [];
		const measured = new Map();
		const audit = (root, where) => {
			for (const { kind } of measure(findings, where, root)) measured.set(kind, (measured.get(kind) ?? 0) + 1);
		};
		for (const style of ["terminal", "typewriter", "dossier", "cipher"]) {
			await page.update({ "system.style": style });
			const viewer = await previewBriefing(page);
			viewer.skip();
			await viewer.finished;
			audit(viewer.element, style);
			await viewer.close({ animate: false });
		}
		const sheet = await renderSheet(page);
		// Closing before the editor has drawn its menu throws in core, so wait for it.
		await waitFor(() => sheet.element.querySelector("prose-mirror .menu-container menu, prose-mirror .editor-menu"), { message: "the editor's menu" });
		audit(sheet.element, "page edit");
		await sheet.close({ animate: false });
		await entry.sheet.render({ force: true, pageId: page.id });
		await waitFor(() => entry.sheet.rendered && entry.sheet.element.querySelector("[data-briefing-button]"), { message: "the page in the Journal" });
		audit(entry.sheet.element, "page view");
		await entry.sheet.close({ animate: false });
		// The Transmit dialog, in the ops look: its audience ticks, its fields and its foot's buttons.
		let transmit = null;
		answerDialog((_dialog, element) => {
			transmit = auditLayout(element, { all: true }).length;
			audit(element, "transmit dialog");
			// Sent to the GC alone, so the player's page is left as it was.
			element.querySelector("input[name=audience][value=gc]").checked = true;
			return "ok";
		});
		await openTransmitDialog(page);
		const { BriefingViewer } = await import("../../module/apps/BriefingViewer.js");
		const playing = await waitFor(() => BriefingViewer.instance?.rendered && BriefingViewer.instance, { message: "the briefing sent to the GC" });
		await playing.close({ animate: false });
		expect(transmit ?? 0, "the Transmit dialog's pieces").toBeGreaterThan(3);
		expect(findings, listed(findings)).toEqual([]);
		// The viewer's controls, the stamps, the settings' stamp ticks and the page's buttons were measured, not skipped.
		expect(measured.get("tick") ?? 0, "the stamp ticks").toBeGreaterThan(3);
		expect([...measured.values()].reduce((sum, count) => sum + count, 0), "pieces measured").toBeGreaterThan(20);
	}, BUILDING);

	// What M139 and M140 add to item sheets and dialogs: an Impending Doom's form, contagion, time limit with its buttons,
	// and a contact at stake on the subplot sheet; the Debt collectors' dialog; and an upgrade's lost materials with their
	// Pay and Waive buttons.
	it("an Impending Doom's sheet, the Debt collectors' dialog and an upgrade's lost materials (M139, M140)", async () => {
		const { formDialog } = await import("../../module/actions/check.js");
		const actor = await makeActor("agent", { name: "Layout doom" });
		const [contact] = await actor.createEmbeddedDocuments("Item", [{ name: "Layout informant", type: "contact" }]);
		const created = await actor.createEmbeddedDocuments("Item", [
			{
				name: "Layout doom", type: "subplot", system: {
					kind: "impendingDoom",
					doom: { form: "contagion", contagion: "disease.cold", deadline: game.time.worldTime + 86400, stake: "contact", contact: contact.id }
				}
			},
			{ name: "Layout upgrade", type: "upgrade", system: { materialsLost: 1500 } }
		]);
		const [doom, upgrade] = ["Layout doom", "Layout upgrade"].map((name) => created.find((item) => item.name === name));
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			measured += measure(findings, where, element).length;
		};
		for (const [item, selector] of [
			[doom, "[data-play=clearDeadline]"],
			[upgrade, "[data-play=waiveMaterials]"]
		]) {
			const sheet = await renderSheet(item);
			await waitFor(() => sheet.element?.querySelector(selector), { message: `${item.name}'s ${selector}` });
			audit(item.name, sheet.element);
			await sheet.close({ animate: false });
		}
		const sheets = measured;
		answerDialog((_dialog, element) => audit("debt collectors", element));
		await formDialog("debt-collectors", {
			hint: "Layout owes $10,000.",
			moreMax: 2,
			tierMax: 2,
			weaponOptions: [{ value: "", label: game.i18n.localize("spycraft.subplot.collectorsUnarmed") }]
		}, game.i18n.localize("spycraft.subplot.collectors"), {
			label: game.i18n.localize("spycraft.subplot.collectors"), icon: "fa-solid fa-hand-fist", okIcon: "fa-solid fa-hand-fist", width: 420
		});
		expect(findings, listed(findings)).toEqual([]);
		// The doom's and the upgrade's rows and buttons, and the dialog's, were measured, not skipped.
		expect(sheets, "the sheets' pieces measured").toBeGreaterThan(3);
		expect(measured - sheets, "the dialog's pieces measured").toBeGreaterThan(0);
	}, BUILDING);

	// What M142 adds: the attack dialog's "Unaware of any enemy" tick, a split check's and a surface's buttons, and a
	// damage card's Acid on items beside its cover button.
	it("the attack dialog's unaware tick, the split and surface notes' buttons and the acid card (M142)", async () => {
		const { postNote } = await import("../../module/chat/cards.js");
		const { postDamageCard } = await import("../../module/chat/damage-card.js");
		const { hideFrom } = await import("../../module/actions/conditions.js");
		const { rollAttack } = await import("../../module/actions/attack.js");
		const { cardElement, linked, rendered, tokenOf, tokensDrawn, viewScene } = await import("./helpers.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			expect(element, where).toBeTruthy();
			measured += measure(findings, where, element).length;
		};
		const agent = await makeActor("agent", { ...linked, name: "Layout sneak" });
		const target = await makeActor("agent", { ...linked, name: "Layout mark" });
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: target, x: 6, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
		await tokensDrawn(agent, target);
		tokenOf(target).setTarget(true, { releaseOthers: true });
		await hideFrom(agent, []);
		let tick = 0;
		answerDialog(async (_dialog, element) => {
			const box = element.querySelector("input[name=unaware]");
			tick = box ? 1 : 0;
			// The options sit under the attack dialog's Advanced fold (M185), which the ticked box opens; opened here anyway.
			const fold = element.querySelector(".spycraft-check-dialog__advanced");
			if (fold) fold.open = true;
			await new Promise((resolve) => { setTimeout(resolve, 150); });
			audit("attack options", box?.closest(".spycraft-attack-dialog__options"));
		});
		await rollAttack(agent);
		expect(tick, "the unaware tick drawn").toBe(1);
		const flagged = (flags, text) => postNote(agent, text, { flags });
		const split = await flagged({ splitCheck: { actor: agent.uuid, skill: "search", check: "perception", attribute: "int", combat: "", round: 1 } }, "Layout splits a check.");
		const surface = await flagged({ surfaceChecks: { actor: agent.uuid, checks: [{ surface: "ice", skill: "acrobatics", check: "balance" }] } }, "Layout crossed ice.");
		const acid = await postDamageCard(agent, {
			attacker: agent.uuid, target: target.uuid, targetName: target.name, formula: "12", hits: [{ total: 12, boosted: false }], types: ["acid"],
			acidThreat: true, cover: { total: false, parts: { personal: 2, scenery: 1 } }
		});
		for (const [where, message, selector] of [["split note", split, "[data-note-action=finish]"], ["surface note", surface, "[data-surface-check]"], ["acid card", acid, "[data-damage-action=acidItems]"]]) {
			await rendered(message, (element) => element.querySelector(selector));
			audit(where, cardElement(message));
		}
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the pieces measured").toBeGreaterThan(5);
	}, BUILDING);

	// What M143 adds: a Raid's Escaped and Caught, a Profile's two check buttons, the board's involvement facts, the
	// Intel window's Public record tags and the Agency's growth card.
	it("the Raid's buttons, a Profile's checks, the involvement facts, the public record and the growth card (M143)", async () => {
		const { conflictAction, getConflict } = await import("../../module/actions/conflict.js");
		const { ConflictTracker } = await import("../../module/apps/ConflictTracker.js");
		const { IntelApp } = await import("../../module/apps/IntelApp.js");
		const { offerGrowth } = await import("../../module/actions/organization.js");
		const { cardElement, makePlayer, newMessage, rendered, setSetting, setting } = await import("./helpers.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			measured += measure(findings, where, element).length;
		};
		const start = async (type, a, b) => getConflict((await game.system.api.startConflict({ type, name: `Layout ${type}`, sides: { a: { actors: [a.uuid] }, b: { actors: [b.uuid] } } })).id);
		const force = async (id, changes) => {
			const all = foundry.utils.deepClone(setting("conflicts"));
			all[id] = foundry.utils.mergeObject(all[id], changes, { inplace: false });
			await setSetting("conflicts", all);
		};
		const shown = async (id, selector) => {
			await ConflictTracker.show(id);
			return waitFor(() => {
				const app = foundry.applications.instances.get(`${SYSTEM_ID}-conflicts`);
				return app?.rendered && app.selected === id && app.element?.querySelector(selector) ? app : null;
			}, { message: selector });
		};
		const player = await makePlayer();
		const organization = await makeActor("organization", {
			name: "Layout Agency",
			system: { ratings: { goals: 1, history: 1, image: 1, sites: 1, tools: 1 }, goals: [{ key: "anarchy", means: "" }], sites: [{ key: "armory", name: "Layout depot" }] }
		});
		const [mole, hunter, quarry] = await Promise.all([
			makeActor("agent", { ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }, system: { organization: { id: organization.id, leader: false } } }),
			makeActor("agent"), makeActor("agent")
		]);
		const infiltration = await start("infiltration", mole, organization);
		await force(infiltration.id, { step: "outside", setup: { approach: "high" }, duration: 4 * 3600, raid: { status: "pending", round: 1 } });
		let app = await shown(infiltration.id, "[data-action=raidCaught]");
		audit("the Raid's buttons", app.element.querySelector(".spycraft-conflict__rail"));
		audit("the involvement facts", app.element.querySelector(".spycraft-conflict__facts"));
		const manhunt = await start("manhunt", hunter, quarry);
		await force(manhunt.id, { step: "prompts", prompts: [{ id: "layoutProfile", kind: "profile", side: "a", dc: 15, status: "", flat: null }] });
		app = await shown(manhunt.id, "[data-action=promptRoll][data-check='1']");
		audit("a Profile's checks", app.element.querySelector(".spycraft-conflict__prompts"));
		await conflictAction("end", { id: infiltration.id, winner: "none" });
		await app.close({ animate: false });
		await IntelApp.open();
		const intel = await waitFor(() => {
			const found = foundry.applications.instances.get(`${SYSTEM_ID}-intel`);
			return found?.rendered && found.element.querySelector(`[data-uuid="${organization.uuid}"] .spycraft-tag`) ? found : null;
		}, { message: "the public record" });
		audit("the public record", intel.element.querySelector(`[data-uuid="${organization.uuid}"]`));
		await intel.close({ animate: false });
		const count = game.messages.size;
		await offerGrowth();
		await organization.update({ "system.grownAt": game.time.worldTime - 91 * 86400 });
		await offerGrowth();
		const card = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.organizationGrowth, "the growth card");
		await rendered(card, (element) => element.querySelector("[data-note-action=raise]"));
		audit("the growth card", cardElement(card));
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "M143's pieces measured").toBeGreaterThan(6);
	}, BUILDING);

	// What M141 adds to cards: the Skydiving card's spotting button, the Concentration prompt's Situations button and the
	// GC's note that an observer is due to look at a façade again.
	it("the Skydiving card, the Concentration prompt and the façade recheck note (M141)", async () => {
		const { addStatus } = await import("../../module/actions/conditions.js");
		const { postNote } = await import("../../module/chat/cards.js");
		const { cardElement, linked, newMessage, rendered, rollGcCheck, viewScene } = await import("./helpers.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			measured += measure(findings, where, element).length;
		};
		const note = async (actor, flags, selector) => {
			const count = game.messages.size;
			await postNote(actor, "Layout note", { mode: "gm", flags });
			const message = await newMessage(count, (entry) => Object.keys(flags).every((key) => entry.flags?.[SYSTEM_ID]?.[key]), "the note");
			await rendered(message, (element) => element.querySelector(selector));
			return cardElement(message);
		};
		const diver = await makeActor("agent", { name: "Layout Diver", ...linked });
		const watcher = await makeActor("npc", { name: "Layout Watcher", ...linked });
		await viewScene([{ actor: diver, x: 2, y: 2 }, { actor: watcher, x: 8, y: 2 }]);
		const picks = [{ group: "dive", row: "tier1" }];
		const dive = await rollGcCheck(diver, "acrobatics", "skydiving", { values: { dc: 20, dcTable: JSON.stringify({ name: "skydiving", picks }) }, natural: 15 });
		await rendered(dive, (element) => element.querySelector("[data-card-extra=spotSkydiver]"));
		audit("the Skydiving card", cardElement(dive));
		await addStatus(diver, "concentrating");
		await waitFor(() => diver.statuses.has("concentrating"), { message: "concentrating" });
		audit("the Concentration prompt", await note(diver, { concentrationPrompt: { actor: diver.uuid } }, "[data-concentration-action=situations]"));
		// Work measured on the clock: the card that tells of it, and the one that asks the GC a varying check's time.
		audit("the Concentration notice", await note(diver, { concentrationNotice: { actor: diver.uuid } }, "[data-concentration-notice=end]"));
		audit("the Concentration time card", await note(diver, { concentrationTime: { message: dive.id } }, "[data-concentration-time=time]"));
		const ref = { kind: "disguise", holder: diver.uuid, id: "layoutDisguise" };
		audit("the façade recheck note", await note(diver, { facadeRecheck: { ref, observer: watcher.uuid, used: false } }, "[data-note-action=seeThrough]"));
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "M141's pieces measured").toBeGreaterThan(2);
	}, BUILDING);

	// What M144 adds: Nature's Fury's Set the weather, Lightning strike and Volcanic bomb buttons, a runaway vehicle's Ram
	// and the event dialog's vehicle fields, the join card's rolls, the weather's halfway note, wire fu's fall note and a
	// mount's riders on the NPC sheet.
	it("the wind's arrow, the fury card's weather buttons, the runaway vehicle, the join card, the halfway and wire fu notes, and a mount's riders (M144)", async () => {
		const { bringEvent, bringWeather, eventState } = await import("../../module/actions/events.js");
		const { offerJoinRolls } = await import("../../module/actions/disposition.js");
		const { postNote } = await import("../../module/chat/cards.js");
		const { cardElement, fight, makePlayer, newMessage, onModern, rendered, setSetting, tokenOf, viewScene } = await import("./helpers.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			measured += measure(findings, where, element).length;
		};
		const card = async (act, flag, selector) => {
			const count = game.messages.size;
			await act();
			const message = await newMessage(count, (entry) => entry.flags?.[SYSTEM_ID]?.[flag], flag);
			await rendered(message, (element) => element.querySelector(selector));
			return cardElement(message);
		};
		const player = await makePlayer();
		const agent = await makeActor("agent", { name: "Layout Rider", ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }, prototypeToken: { actorLink: true } });
		const horse = await makeActor("npc", {
			name: "Layout Horse", system: { category: "animal", qualities: [{ key: "mount", rank: 1, choice: "" }, { key: "hulking", rank: 1, choice: "" }], rider: [agent.id] }
		});
		const windy = await viewScene([{ actor: agent }, { actor: horse }]);
		await setSetting("gcActionDice", 6);
		// The wind's arrow over the map (M144): an icon and its words in one row.
		await windy.update({ [`flags.${SYSTEM_ID}.weather.wind`]: "strong", [`flags.${SYSTEM_ID}.weather.windTo`]: "ne" });
		audit("the wind's arrow", await waitFor(() => document.getElementById(`${SYSTEM_ID}-wind-arrow`), { message: "the wind's arrow" }));
		await windy.update({ [`flags.${SYSTEM_ID}.weather.wind`]: "", [`flags.${SYSTEM_ID}.weather.windTo`]: "" });
		audit("the wind's card", await card(() => bringWeather("wind", "severe", { source: "Layout" }), "gcEvent", "[data-event-action=setWeather]"));
		audit("the lightning card", await card(() => bringWeather("lightning", "direct", { source: "Layout" }), "gcEvent", "[data-event-action=strike]"));
		audit("the volcano's card", await card(() => bringWeather("volcano", "gentle", { source: "Layout" }), "gcEvent", "[data-event-action=bomb]"));
		const runaway = await card(() => bringEvent("hazard", { hazard: "runawayVehicle", dice: 1, agent: agent.id, vehicleSize: "L", mph: 30 }), "gcEvent", "[data-event-action=runaway]");
		audit("the runaway card", runaway);
		expect(eventState(game.messages.get(runaway.dataset.messageId))?.runaway?.size).toBe("L");
		audit("the halfway note", await card(() => postNote(null, "Layout halfway", { mode: "gm", flags: { furyHalfway: { kind: "wind", key: "severe", done: false } } }), "furyHalfway", "[data-fury-halfway]"));
		audit("the wire fu note", await card(() => postNote(agent, "Layout wire fu", { mode: "gm", flags: { wireFuFall: { actor: agent.uuid, feet: 20 } } }), "wireFuFall", "[data-note-action=fall]"));
		const combat = await fight([tokenOf(agent)]);
		audit("the join card", await card(() => offerJoinRolls(combat), "joinCombat", "[data-join-combat]"));
		// The event dialog's hazard fields, with the runaway vehicle's Size and speed.
		const { promptEvent } = await import("../../module/actions/events.js");
		const opened = promptEvent("hazard");
		const dialog = await waitFor(() => [...foundry.applications.instances.values()].find((app) => app.element?.querySelector?.("[name=vehicleSize]")), { message: "the event dialog" });
		audit("the event dialog", dialog.element);
		await dialog.close();
		await opened;
		// A mount's riders, on the NPC's sheet.
		await onModern(horse);
		const sheet = await renderSheet(horse);
		await openTab(sheet, "combat");
		const riders = await waitFor(() => sheet.element.querySelector("select[name='system.rider']"), { message: "the riders field" });
		expect(riders.multiple, "a list of riders").toBe(true);
		audit("the mount's riders", riders.closest(".spycraft-npc-file__toggles") ?? sheet.element);
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "M144's pieces measured").toBeGreaterThan(6);
	}, BUILDING);

	// What M145 adds: a dart gun's poison note and its Choose button, and the gear sheets' new In play buttons (the
	// flashlight's Shine, field glasses' Use, the TEMPEST interceptor's Tune in, the laser microphone's Aim and the cellular
	// interceptor's Set up).
	it("the dart gun's poison note and the gear sheets' new In play buttons (M145)", async () => {
		const { giveItems } = await import("./harness.js");
		const { cardElement, newMessage, rendered } = await import("./helpers.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			measured += measure(findings, where, element).length;
		};
		const agent = await makeActor("agent", { name: "Layout Listener" });
		const count = game.messages.size;
		const [gun] = await giveItems(agent, "weapons", ["Distinject Model 35, 13mm dart"]);
		const note = await newMessage(count, (entry) => entry.flags?.[SYSTEM_ID]?.dartPoisonNote?.weapon === gun.id, "the dart gun's note");
		await rendered(note, (element) => element.querySelector("[data-dart-poison=choose]"));
		audit("the dart note", cardElement(note));
		const plays = { Flashlight: "shineFlashlight", "Field glasses": "useGear", "TEMPEST interceptor": "tuneTempest", "Microphone, laser": "aimLaser", "Cellular interceptor": "setUpTap" };
		const items = await giveItems(agent, "gear", Object.keys(plays));
		for (const item of items) {
			const sheet = await renderSheet(item);
			const section = await waitFor(() => sheet.element.querySelector(`[data-play=${plays[item.name]}]`)?.closest(".spycraft-gear-play"), { message: `${item.name}'s In play` });
			audit(`${item.name}'s In play`, section);
			await sheet.close();
		}
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "M145's pieces measured").toBeGreaterThan(5);
	}, BUILDING);

	// What M146's areas and hang time add: a held laser-guided cruise note's Aim or paint, Roll and Shoot it down buttons,
	// a damage card's Douse the square, Ignite the fuel and Damage the missile, a hot casing's note, and the attack
	// dialog's Rounds in flight for a cruise missile.
	it("the held attack's paint and Shoot it down, the unlit spray's Douse and Ignite, a hot casing and Rounds in flight (M146)", async () => {
		const { giveItems } = await import("./harness.js");
		const { postNote } = await import("../../module/chat/cards.js");
		const { postDamageCard } = await import("../../module/chat/damage-card.js");
		const { rollAttack } = await import("../../module/actions/attack.js");
		const { cardElement, newMessage, rendered } = await import("./helpers.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			measured += measure(findings, where, element).length;
		};
		const card = async (act, flag, selector) => {
			const count = game.messages.size;
			await act();
			const message = await newMessage(count, (entry) => entry.flags?.[SYSTEM_ID]?.[flag], flag);
			await rendered(message, (element) => element.querySelector(selector));
			return message;
		};
		const agent = await makeActor("agent", { name: "Layout Painter", prototypeToken: { actorLink: true }, system: { proficiencies: ["guided"] } });
		const state = { actor: agent.uuid, bonus: 0, modifiers: [], attack: { weapon: { name: "Layout missile" }, target: null } };
		const note = await card(() => postNote(agent, "Layout held missile", {
			flags: {
				hangTime: {
					state, combat: null, combatant: null, round: null, rolled: false,
					guided: { aimed: false, range: 0, rounds: 1, aims: [], laser: true, painter: null },
					missile: { weapon: "Layout missile", defense: 20, save: 7 }
				}
			}
		}), "hangTime", "[data-hang-time=shoot]");
		expect(cardElement(note).querySelector("[data-hang-time=aim]"), "the paint button").toBeTruthy();
		audit("the held attack's note", cardElement(note));
		const hit = { weapon: "Layout flamethrower", formula: "2d6", hits: [{ total: 5, boosted: false }], types: ["stress"], unlit: true, fireFormula: "2d6" };
		const douse = await card(() => postDamageCard(agent, { ...hit, missile: { note: note.id, weapon: "Layout missile" } }), "damage", "[data-area-action=douse]");
		expect(cardElement(douse).querySelector("[data-damage-extra=hitMissile]"), "Damage the missile").toBeTruthy();
		audit("the unlit spray's damage card", cardElement(douse));
		const lit = await card(async () => {
			const message = await postDamageCard(agent, hit);
			await message.setFlag(SYSTEM_ID, "doused", { region: "Region.layout", lit: false });
		}, "damage", "[data-area-action=ignite]");
		audit("the doused square's damage card", cardElement(lit));
		const casing = await card(() => postNote(agent, "Layout casing", {
			flags: { casing: { weapon: "Layout grenade", dice: "1d6", rounds: 1, combat: null, round: null, time: game.time.worldTime } }
		}), "casing", "[data-area-action=casing]");
		audit("the hot casing's note", cardElement(casing));
		// The attack dialog's Rounds in flight, fired at a targeted vehicle (with no one targeted it's aimed on the map first).
		const { tokenOf, tokensDrawn, viewScene } = await import("./helpers.js");
		const [launcher] = await giveItems(agent, "upgrades", "Missile launcher, high explosive cruise missile");
		const vehicle = await makeActor("vehicle", { system: { sizeCategory: "H" } });
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: vehicle, x: 12, y: 2 }]);
		await tokensDrawn(agent, vehicle);
		tokenOf(vehicle).setTarget(true, { releaseOthers: true });
		let rounds = null;
		answerDialog((_dialog, element) => {
			rounds = element.querySelector("[name=cruiseRounds]");
			if (rounds) audit("Rounds in flight", rounds.closest(".form-group"));
		});
		await rollAttack(agent, { weapon: launcher.id });
		expect(rounds, "the Rounds in flight field").toBeTruthy();
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "M146's areas pieces measured").toBeGreaterThan(5);
	}, BUILDING);

	// What M147 adds: the Switcheroo card's Spot the decoy and Fetch the cargo buttons, and the GC's note offering to
	// cancel contradictory Crowd Control instructions.
	it("the Switcheroo's Spot and Fetch buttons and Crowd Control's cancel (M147)", async () => {
		const { postNote } = await import("../../module/chat/cards.js");
		const { SWITCHEROO_FLAG } = await import("../../module/rules/class-extras.js");
		const { cardElement, newMessage, rendered } = await import("./helpers.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			measured += measure(findings, where, element).length;
		};
		const agent = await makeActor("agent", { name: "Layout Transporter", prototypeToken: { actorLink: true } });
		let count = game.messages.size;
		const at = game.time.worldTime;
		await postNote(agent, "Layout decoy", { flags: { switcherooCard: { holder: agent.uuid, at, cargo: "Layout case" } } });
		const decoy = await newMessage(count, (entry) => entry.flags?.[SYSTEM_ID]?.switcherooCard, "the Switcheroo card");
		await agent.setFlag(SYSTEM_ID, SWITCHEROO_FLAG, { card: decoy.id, at, cargo: "Layout case", fetched: false });
		ui.chat?.updateMessage?.(decoy);
		await rendered(decoy, (element) => element.querySelector("[data-switcheroo=fetch]"));
		expect(cardElement(decoy).querySelector("[data-switcheroo=spot]"), "Spot the decoy").toBeTruthy();
		audit("the Switcheroo card", cardElement(decoy));
		count = game.messages.size;
		await postNote(null, "Layout clash", { mode: "gm", flags: { crowdClash: { cards: [], targets: [] } } });
		const clash = await newMessage(count, (entry) => entry.flags?.[SYSTEM_ID]?.crowdClash, "the clash note");
		await rendered(clash, (element) => element.querySelector("[data-crowd-clash=cancel]"));
		audit("the Crowd Control clash note", cardElement(clash));
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "M147's pieces measured").toBeGreaterThan(1);
	}, BUILDING);

	// What M146's armor items add: a worn shield's In play part with its Strike with it button, personal tailoring's
	// Fitted to select, and the Wanted event dialog's weapon select.
	it("the shield's Strike button, tailoring's Fitted to and the Wanted event's weapon (M146)", async () => {
		const { answerDialog, giveItems } = await import("./harness.js");
		const { makePlayer } = await import("./helpers.js");
		const { promptEvent } = await import("../../module/actions/events.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			measured += measure(findings, where, element).length;
		};
		const player = await makePlayer();
		const agent = await makeActor("agent", { name: "Layout Wearer", ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		const [shield, suit] = [...await giveItems(agent, "armor", ["Shield, tactical"]), ...await giveItems(agent, "armor", ["Military flight suit"])];
		await shield.update({ "system.worn": true });
		const shieldSheet = await renderSheet(shield);
		audit("the shield's In play", await waitFor(() => shieldSheet.element.querySelector("[data-play=shieldBash]")?.closest(".spycraft-gear-play"), { message: "the Strike button" }));
		await shieldSheet.close();
		const [tailoring] = await giveItems(agent, "upgrades", ["Personal tailoring"]);
		await tailoring.update({ "system.installedIn": suit.id });
		const tailoringSheet = await itemForm(tailoring);
		const fitted = await waitFor(() => tailoringSheet.element.querySelector("select[name='system.fittedTo']"), { message: "the Fitted to select" });
		audit("tailoring's Fitted to", fitted.closest("label") ?? fitted.parentElement);
		await tailoringSheet.close();
		const [glock] = await giveItems(agent, "weapons", ["Glock 17, 9mm P"]);
		const [adjustment] = await giveItems(agent, "upgrades", ["Full auto, adjustment"]);
		await adjustment.update({ "system.installedIn": glock.id });
		answerDialog((_dialog, element) => {
			audit("the Wanted event's weapon", element);
			expect(element.querySelector("select[name=weapon]"), "the weapon select").toBeTruthy();
			element.querySelector("input[name=prompted]").checked = true;
		});
		await promptEvent("wanted");
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "M146's armor pieces measured").toBeGreaterThan(2);
	}, BUILDING);

	// What M146's weapons add: the twin-magazine shotgun's Switch magazine, a mixed cylinder's Turn button, the day/night
	// sight's eyepiece button on its rifle, and a boomerang's Catch button on its attack card.
	it("the Switch magazine, Turn the cylinder and eyepiece buttons, and a boomerang's Catch (M146)", async () => {
		const { giveItems } = await import("./harness.js");
		const { cardElement, rendered } = await import("./helpers.js");
		const { postCheckCard } = await import("../../module/chat/check-card.js");
		const { PLAIN_CHECK } = await import("../../module/rules/check-card.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			measured += measure(findings, where, element).length;
		};
		const agent = await makeActor("agent", { name: "Layout Grenadier" });
		const [shotgun, launcher, rifle, boomerang] = await giveItems(agent, "weapons", [
			"Truvelo Neostead, 12 gauge (shot)", "Milkor MGL Mk. 1, 40mm", "Colt M16A1, 5.56x45mm NATO", "Boomerang"
		]);
		const [smoke] = await giveItems(agent, "upgrades", ["40mm smoke"]);
		const [sight] = await giveItems(agent, "upgrades", ["Sight, day/night (4.1×–8×)"]);
		await agent.updateEmbeddedDocuments("Item", [
			{ _id: smoke.id, "system.weapon": launcher.id }, { _id: sight.id, "system.installedIn": rifle.id },
			{ _id: launcher.id, "system.shots": 6, "system.chambers": ["", "", "", "", smoke.id, smoke.id] }
		]);
		const plays = [[shotgun, "switchMagazine"], [launcher, "turnCylinder"], [rifle, "switchOperation"]];
		for (const [item, play] of plays) {
			const sheet = await renderSheet(agent.items.get(item.id));
			const section = await waitFor(() => sheet.element.querySelector(`[data-play=${play}]`)?.closest(".spycraft-gear-play"), { message: `${item.name}'s In play` });
			audit(`${item.name}'s In play`, section);
			await sheet.close();
		}
		const card = await postCheckCard(agent, {
			...PLAIN_CHECK, actor: agent.uuid, attribute: "dex", natural: 10, bonus: 0, modifiers: [], dc: 30, boosts: [], threatDice: 0, errorDice: 0,
			attack: { purpose: "attack", weapon: { id: boomerang.id, name: boomerang.name }, returns: {}, damage: { types: [] } }
		});
		await rendered(card, (element) => element.querySelector("[data-card-extra=catchBoomerang]"));
		audit("the boomerang's card", cardElement(card));
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "M146's weapon pieces measured").toBeGreaterThan(3);
	}, BUILDING);

	// What M146's vehicles add: the vehicle sheets' Firing ports tick, a crash card's Eject buttons and a damage card's
	// Through the partition button.
	it("the Firing ports tick, the crash card's Eject buttons and the partition button (M146)", async () => {
		const { giveItems } = await import("./harness.js");
		const { cardElement, newMessage, onModern, rendered } = await import("./helpers.js");
		const { crashVehicle } = await import("../../module/actions/vehicles.js");
		const { postDamageCard } = await import("../../module/chat/damage-card.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			measured += measure(findings, where, element).length;
		};
		const pilot = await makeActor("agent", { name: "Layout Pilot" });
		const rider = await makeActor("agent", { name: "Layout Rider" });
		const ifv = await makeActor("vehicle", {
			name: "Layout IFV", system: { vehicleType: "heavyGround", size: "L", accelerationTurning: "2/1", mph: "30/45", defenseSave: "9/+25", qualities: "TRK", firingPorts: true }
		});
		const classic = await renderSheet(ifv);
		audit("the Classic sheet's ticks", await waitFor(() => classic.element.querySelector("input[name='system.firingPorts']")?.closest("p"), { message: "the Firing ports tick" }));
		await classic.close();
		await onModern(ifv);
		const modern = await renderSheet(ifv);
		audit("the Modern sheet's ticks", await waitFor(() => modern.element.querySelector("input[name='system.firingPorts']")?.closest("section"), { message: "the Modern tick" }));
		await modern.close();
		const jet = await makeActor("vehicle", { name: "Layout jet", system: { vehicleType: "performanceAir", size: "M", qualities: "EJS", driver: pilot.uuid, occupants: [rider.uuid] } });
		const count = game.messages.size;
		await crashVehicle(jet, { mph: 400 });
		const crash = await newMessage(count, (entry) => entry.flags?.[SYSTEM_ID]?.crash, "the crash card");
		await rendered(crash, (element) => element.querySelector("[data-crash-action=eject]"));
		audit("the crash card", cardElement(crash));
		const officer = await makeActor("agent", { name: "Layout Officer" });
		const prisoner = await makeActor("agent", { name: "Layout Prisoner" });
		const cruiser = await makeActor("vehicle", { name: "Layout cruiser", system: { vehicleType: "standardGround", size: "L", driver: officer.uuid, occupants: [prisoner.uuid] } });
		await giveItems(cruiser, "upgrades", ["Emergency service package (police), kit"]);
		await waitFor(() => cruiser.system.partitionDr === 9, { message: "the seat shield" });
		const card = await postDamageCard(prisoner, {
			attacker: prisoner.uuid, attackerName: prisoner.name, target: officer.uuid, targetName: officer.name, weapon: "Layout shiv",
			formula: "4", hits: [{ total: 4, boosted: true }], types: ["lethal"]
		});
		await rendered(card, (element) => element.querySelector("[data-damage-extra=partition]"));
		audit("the partition card", cardElement(card));
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "M146's vehicle pieces measured").toBeGreaterThan(3);
	}, BUILDING);

	// The dialogs the Intel Phase and a briefing raise: who a briefing is sent to, with a player's tick drawn, and which
	// category pays for a kit.
	it("the Transmit and kit category dialogs", async () => {
		const { answerDialog } = await import("./harness.js");
		const { openTransmitDialog } = await import("../../module/actions/briefing.js");
		const { formDialog } = await import("../../module/actions/check.js");
		const entry = await CONFIG.JournalEntry.documentClass.create({
			name: "Layout transmit",
			pages: [{ name: "Operation Layout", type: "briefing", text: { content: "<p>Meet at the pier.</p>" } }]
		});
		const findings = [];
		const measured = new Map();
		const audit = (where, press) => answerDialog((_dialog, element) => {
			for (const { kind } of measure(findings, where, element)) measured.set(kind, (measured.get(kind) ?? 0) + 1);
			return press?.(element);
		});
		// Sent to the GC alone, so no player's viewer opens.
		audit("transmit", (element) => {
			element.querySelector("input[name=audience][value=gc]").checked = true;
		});
		await openTransmitDialog(entry.pages.contents[0]);
		const viewer = await waitFor(() => foundry.applications.instances.get(`${game.system.id}-briefing`)?.rendered
			&& foundry.applications.instances.get(`${game.system.id}-briefing`), { message: "the GC's viewer" });
		await viewer.close({ animate: false });
		audit("kit category");
		await formDialog("kit-category", {
			name: "Layout kit",
			options: [{ value: "gadget", label: "Gadgets (2 left)" }, { value: "gear", label: "Gear (1 left)" }]
		}, game.i18n.localize("spycraft.intelPhase.kitCategory"), {
			label: game.i18n.localize("spycraft.intelPhase.take.mission"), icon: "fa-solid fa-toolbox", okIcon: "fa-solid fa-check"
		});
		expect(findings, listed(findings)).toEqual([]);
		// The players' ticks and both dialogs' buttons were measured, not skipped.
		expect(measured.get("tick") ?? 0, "the players' ticks").toBeGreaterThan(0);
		expect([...measured.values()].reduce((sum, count) => sum + count, 0), "pieces measured").toBeGreaterThan(4);
	}, BUILDING);

	// The fields of every dialog's form stand apart (the `stack` check), drawn first with real content in Spend
	// Reputation, then every template in templates/dialogs with stand-in lists, so each form's rows are drawn.
	it("every dialog's fields stand apart", async () => {
		const { formDialog } = await import("../../module/actions/check.js");
		const { deliveryLocationOptions } = await import("../../module/actions/gear.js");
		const findings = [];
		let measured = 0;
		let seen = 0;
		const audit = (where) => answerDialog((dialog, element) => {
			seen += 1;
			findings.push(...auditLayout(element).filter(({ kind }) => kind === "stack").map((finding) => ({ ...finding, path: `${where}: ${finding.path}` })));
			measured += auditLayout(element, { all: true }).filter(({ kind }) => kind === "stack").length;
			return dismissed(dialog);
		});
		const pick = (choice) => ({
			intro: "Layout intro, long enough to run onto a second line of the dialog's width.",
			choice,
			caliberLabel: "Caliber",
			caliberHint: "Up to the mission's Caliber.",
			caliberOptions: [{ value: 1, label: "I (2 Reputation)" }, { value: 2, label: "II (4 Reputation)" }],
			caliber: 1,
			locationOptions: deliveryLocationOptions()
		});
		audit("spend reputation");
		formDialog("field-pick", pick({ name: "category", label: "Category", options: [{ value: "E", label: "Electronic" }] }), "Layout spend");
		await waitFor(() => seen === 1, { message: "Spend Reputation drawn" });
		expect(measured, "Spend Reputation's fields measured").toBeGreaterThan(1);
		const { files } = await foundry.applications.apps.FilePicker.implementation.browse("data", `${SYSTEM_PATH}/templates/dialogs`);
		// Stand-in lists for whatever a template lays out: a select's options, a list's entries.
		// An entry's own `options` serve a select drawn per entry, and any key of the list a chosen thing's (field-pick's
		// `choice.options`, a charge's `charge.directions`). The location's list is the stub's own, as a partial given a
		// hash copies only a context's own keys, and words a template localizes (the feat toggles' legend, a check's hint)
		// are left out.
		const options = [{ value: "a", label: "Layout one" }, { value: "b", label: "Layout two" }];
		const entries = options.map((entry) => ({ ...entry, name: entry.label, options }));
		// Handlebars asks a value for toHTML (a SafeString's) before it writes it.
		const list = new Proxy(entries, { get: (target, key) => (key in target || typeof key === "symbol" || key === "toHTML" ? target[key] : options) });
		const stub = new Proxy({ locationOptions: options, toggleLegend: "", hint: "", label: "", knowledgeHint: "spycraft.check.knowledgeHint" }, {
			get: (target, key) => (typeof key === "symbol" ? undefined : key in target ? target[key] : key === "length" ? 2 : list),
			has: () => true
		});
		const skipped = [];
		for (const file of files.filter((path) => path.endsWith(".hbs"))) {
			const name = file.split("/").pop().replace(/\.hbs$/, "");
			let content;
			try {
				content = await foundry.applications.handlebars.renderTemplate(file, stub);
			} catch (err) {
				skipped.push(`${name}: ${err.message.slice(0, 200)}`);
				continue;
			}
			if (!/<(select|input|textarea|button)\b/.test(content)) continue;
			const before = seen;
			audit(name);
			formDialog(name, stub, `Layout ${name}`).catch(() => skipped.push(name));
			await waitFor(() => seen > before || skipped.includes(name), { message: `${name} drawn`, timeout: 3000 }).catch(() => skipped.push(name));
		}
		expect(skipped, "every dialog template drawn").toEqual([]);
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "stacked fields measured").toBeGreaterThan(20);
	}, BUILDING);

	// A confirmation in the system's look (module/dialogs.js), such as the builder's "replace the choices made?", and
	// core's delete dialog, which the system's documents give the same look: their Yes and No buttons.
	it("a confirmation and the delete dialog", async () => {
		const { spycraftDialog } = await import("../../module/dialogs.js");
		const findings = [];
		const measured = new Map();
		const audit = (where) => answerDialog((dialog, element) => {
			expect([...dialog.element.classList], `${where} in the system's look`).toContain("spycraft-dialog");
			for (const { kind } of measure(findings, where, element)) measured.set(kind, (measured.get(kind) ?? 0) + 1);
			return "no";
		});
		audit("confirmation");
		await spycraftDialog.confirm({
			window: { title: game.i18n.localize("spycraft.archetypes.heading") },
			content: `<p>${game.i18n.format("spycraft.archetypes.replaceConfirm", { name: "Layout" })}</p>`
		});
		const actor = await makeActor("agent", { name: "Layout delete" });
		const [item] = await actor.createEmbeddedDocuments("Item", [{ name: "Layout contact", type: "contact" }]);
		audit("delete dialog");
		await item.deleteDialog();
		expect(actor.items.has(item.id), "No keeps the item").toBe(true);
		expect(findings, listed(findings)).toEqual([]);
		expect([...measured.values()].reduce((sum, count) => sum + count, 0), "pieces measured").toBeGreaterThan(1);
	}, BUILDING);

	// What M121 adds to the vehicle sheets, on a sailing boat with sensors, two aboard, cargo stowed (one piece too big)
	// and a critical hit taken: the seats line, the wind's field and select, the Sensor sweep button, the Cargo box's
	// rows, total and Unload buttons, the Critical hits box and the lost quality; locked and in edit mode, where the
	// seats taken out and fitted are fields, on both layouts.
	it("the vehicle sheets' seats, cargo, wind and sensors (M121)", async () => {
		const { setEditMode } = await import("./helpers.js");
		const [driver, rider] = [await makeActor("agent", { name: "Layout skipper" }), await makeActor("agent", { name: "Layout mate" })];
		const boat = await makeActor("vehicle", {
			name: "Layout schooner",
			system: {
				vehicleType: "standardWater", size: "L (2×7, D 6 ft.)", occupancy: "2+6", accelerationTurning: "2/3", mph: "10/20", defenseSave: "8/+9", upgrades: 1,
				cargo: "1 ton", rangeFuel: "N/A", qualities: "HOT, SEN (radar 1), WND", complexity: "15/+0", driver: driver.uuid, occupants: [rider.uuid],
				wind: { speed: 20, heading: "across" }, criticalsTaken: 1, seatsRemoved: 1, cargoSeats: 1, cargoAboard: "Sacks of rice"
			}
		});
		await boat.createEmbeddedDocuments("Item", [
			{ name: "Layout crate", type: "gear", system: { category: "T", weight: 40, quantity: 3 } },
			{ name: "Layout mast", type: "weapon", system: { category: "blunt", sizeHands: "L/2h", weight: 60 } },
			{ name: "Layout winch", type: "upgrade", system: { target: "vehicle" } }
		]);
		const findings = [];
		const seen = new Map();
		const sweep = game.i18n.localize("spycraft.vehicle.sensors.button");
		for (const sheetClass of Object.keys(CONFIG.Actor.sheetClasses.vehicle)) {
			await boat.update({ "flags.core.sheetClass": sheetClass });
			const sheet = await renderSheet(boat);
			const name = sheetClass.split(".").pop();
			for (const edit of [false, true]) {
				await setEditMode(sheet, edit);
				const where = `${name} ${edit ? "edit" : "play"}`;
				for (const selector of ["[data-seats]", "[data-wind]", "[data-action=sensorSweep]", "[data-action=startChase]", "[data-cargo] [data-item-id]", "[data-cargo-total]", "[data-lost-qualities]",
					"select[name='system.wind.heading']", "input[name='system.criticalsTaken']", ...(edit ? ["input[name='system.seatsRemoved']", "input[name='system.cargoSeats']"] : [])]) {
					expect(sheet.element.querySelector(selector), `${where}: ${selector}`).toBeTruthy();
				}
				seen.set(where, measure(findings, where, sheet.element));
			}
			await sheet.close({ animate: false });
		}
		expect(findings, listed(findings)).toEqual([]);
		// The new pieces were measured, not skipped: the Sensor sweep button's icon beside its words on every sheet, and
		// each sheet's cargo rows and Critical hits box as the layout draws them.
		for (const [where, all] of seen) {
			expect(all.some(({ kind, text }) => kind === "row" && text === sweep), `${where}: the Sensor sweep button`).toBe(true);
			expect(all.some(({ kind, text }) => kind === "row" && text === game.i18n.localize("spycraft.conflict.starting.chaseFromVehicle")), `${where}: the Start a chase button (M192)`).toBe(true);
			expect(all.length, `${where}: pieces measured`).toBeGreaterThan(15);
		}
		const classic = [...seen].filter(([where]) => where.startsWith("ClassicVehicleSheet")).flatMap(([, all]) => all);
		const modern = [...seen].filter(([where]) => where.startsWith("VehicleSheet")).flatMap(([, all]) => all);
		expect(classic.some(({ kind, text }) => kind === "chip" && text === game.i18n.localize("spycraft.vehicle.criticalsTaken")), "Classic: the Critical hits chip").toBe(true);
		expect(modern.some(({ kind, text }) => kind === "line" && /Layout (crate|mast)/.test(text)), "Modern: a cargo row's entries").toBe(true);
	}, BUILDING);

	// Each Classic window at its minimum width (C5 of docs/plans/ui-style-audit.md), on every tab, locked and in edit
	// mode: dragged narrower, the window holds at its CSS min-width, its words still sit on their middles, and its layout
	// clips or spills nothing it didn't at its opening width (a11y-audit.js, overflows with layout).
	// The Classic record's Feat abilities banner: the feat tree's icon at the banner's end, clear of the count (F-309).
	it("the Classic record's feat tree icon stands clear of the Feat abilities count", async () => {
		const { setEditMode } = await import("./helpers.js");
		const agent = await premadeAgent();
		await agent.update({ "flags.core.sheetClass": `${SYSTEM_ID}.ClassicAgentSheet` });
		const sheet = await renderSheet(agent);
		await openTab(sheet, "back");
		const touching = [];
		for (const editing of [false, true]) {
			await setEditMode(sheet, editing);
			await frames();
			const tree = sheet.element.querySelector(".spycraft-heading > [data-action=openFeatTree]");
			const count = tree?.parentElement.querySelector(":scope > .spycraft-muted");
			expect(tree && count, "the banner's icon and count").toBeTruthy();
			const [a, b] = [tree.getBoundingClientRect(), count.getBoundingClientRect()];
			if (a.left < b.right && b.left < a.right) touching.push(`${editing ? "edit" : "play"}: icon ${Math.round(a.left)}–${Math.round(a.right)}, count ${Math.round(b.left)}–${Math.round(b.right)}`);
			const findings = auditLayout(tree.parentElement);
			expect(findings, listed(findings)).toEqual([]);
		}
		await sheet.close({ animate: false });
		expect(touching).toEqual([]);
	});

	it("the Classic windows at their minimum widths", async () => {
		const { setEditMode, editToggle } = await import("./helpers.js");
		const { overflows } = await import("./a11y-audit.js");
		const classic = async (actor, sheet) => {
			await actor.update({ "flags.core.sheetClass": `${SYSTEM_ID}.${sheet}` });
			return actor;
		};
		const crewed = async () => {
			const [driver, rider] = [await makeActor("agent", { name: "Narrow skipper" }), await makeActor("agent", { name: "Narrow mate" })];
			const boat = await makeActor("vehicle", {
				name: "Narrow schooner",
				system: {
					vehicleType: "standardWater", size: "L (2×7, D 6 ft.)", occupancy: "2+6", accelerationTurning: "2/3", mph: "10/20", defenseSave: "8/+9",
					cargo: "1 ton", rangeFuel: "N/A", qualities: "HOT, SEN (radar 1), WND", complexity: "15/+0", driver: driver.uuid, occupants: [rider.uuid],
					wind: { speed: 20, heading: "across" }, cargoSeats: 1, cargoAboard: "Sacks of rice"
				}
			});
			await boat.createEmbeddedDocuments("Item", [{ name: "Narrow crate", type: "gear", system: { category: "T", weight: 40, quantity: 3 } }]);
			return boat;
		};
		const agent = await classic(await premadeAgent(), "ClassicAgentSheet");
		const windows = [
			{ name: "agent", open: () => renderSheet(agent) },
			{ name: "npc", open: async () => renderSheet(await classic(await importFromPack("npcs", "Hitman"), "ClassicNpcSheet")) },
			{ name: "organization", open: async () => renderSheet(await classic(await importFromPack("organizations", "Transnational Intelligence Service"), "ClassicOrganizationSheet")) },
			{ name: "vehicle", open: async () => renderSheet(await classic(await crewed(), "ClassicVehicleSheet")) },
			{
				name: "gear picks",
				open: async () => {
					const sheet = await renderSheet(agent);
					await openTab(sheet, "back");
					await click(sheet, "[data-action=openGearPicks]");
					return waitFor(() => Object.values(agent.apps).find((app) => app.constructor.name === "GearPicksApp" && app.rendered), { message: "the Gear Picks window" });
				}
			}
		];
		const findings = [];
		const breaks = [];
		let views = 0;
		let measured = 0;
		for (const { name, open } of windows) {
			const app = await open();
			const opening = app.position.width;
			const smallest = parseFloat(getComputedStyle(app.element).minWidth);
			expect(smallest, `${name}: a minimum width`).toBeGreaterThan(0);
			expect(smallest <= opening, `${name}: no wider than it opens (${smallest}px, opens at ${opening}px)`).toBe(true);
			for (const edit of editToggle(app) ? [false, true] : [null]) {
				if (edit != null) await setEditMode(app, edit);
				for (const id of app.constructor.TABS?.primary?.tabs?.map((tab) => tab.id) ?? [null]) {
					if (id) await openTab(app, id);
					const where = `${name} ${id ?? ""} ${edit == null ? "" : edit ? "edit" : "locked"}`;
					app.setPosition({ width: opening });
					await frames();
					const base = overflows(app.element, { layout: true });
					app.setPosition({ width: 200 });
					await frames();
					expect(Math.round(app.position.width), `${where}: held at its minimum`).toBe(Math.round(smallest));
					breaks.push(...[...overflows(app.element, { layout: true })].filter((entry) => !base.has(entry)).map((entry) => `${where}: ${entry}`));
					measured += measure(findings, where, app.element).length;
					views++;
				}
			}
			if (editToggle(app)) await setEditMode(app, false);
			app.setPosition({ width: opening });
			await app.close({ animate: false });
		}
		for (const app of Object.values(agent.apps)) await app.close({ animate: false });
		expect(breaks, "clipped or spilled at the minimum width").toEqual([]);
		expect(findings, listed(findings)).toEqual([]);
		// A pass means something: every tab of every window, in both modes, was drawn at its minimum and measured.
		expect(views, "views at the minimum width").toBe(4 * 2 + 5 * 2 + 3 * 2 + 2 * 2 + 1);
		expect(measured, "pieces measured").toBeGreaterThan(200);
	}, BUILDING);

	// The Fluid window in an Ambush critical success's surprise round, whose tag counts the ambusher's 2 actions (M141).
	it("the Fluid window's surprise round actions tag", async () => {
		const { FluidInitiativeApp } = await import("../../module/apps/FluidInitiativeApp.js");
		const { sceneEpoch } = await import("../../module/actions/check-results.js");
		const { fight, tokensDrawn, viewScene } = await import("./helpers.js");
		const agent = await makeActor("agent", { prototypeToken: { actorLink: true } });
		const mark = await makeActor("npc", { name: "Smoke Mark", prototypeToken: { actorLink: true } });
		await agent.setFlag(SYSTEM_ID, "ambush", { scene: sceneEpoch(), combat: null, side: "ambushers", initiative: 0, sneak: 0, actions: 2 });
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: mark, x: 6, y: 2 }]);
		const combat = await fight(await tokensDrawn(agent, mark), [20, 10]);
		await combat.startCombat();
		await waitFor(() => combat.isSurpriseRound, { message: "the surprise round" });
		const app = await FluidInitiativeApp.open(combat.combatants.find((combatant) => combatant.actor === agent));
		const tag = await waitFor(() => [...app.element.querySelectorAll(".spycraft-tag")].find((entry) => entry.textContent.includes("2")), { message: "the 2 actions tag" });
		expect(tag).toBeTruthy();
		const findings = auditLayout(app.element);
		expect(findings, listed(findings)).toEqual([]);
		expect(auditLayout(app.element, { all: true }).some((entry) => entry.kind === "chip" && entry.text?.includes("2")), "the tag measured").toBe(true);
		await app.close({ animate: false });
	});
	// What M150 adds: a Strafe target's squares in the chain, and the blast saves' move-out tick.
	it("the Strafe chain's squares and the blast saves' move-out tick (M150)", async () => {
		const { rollAttack } = await import("../../module/actions/attack.js");
		const { formDialog } = await import("../../module/actions/check.js");
		const { RIFLE, agentWithGear, change, giveFeats, linked, tokenOf, tokensDrawn, viewScene } = await import("./helpers.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			expect(element, where).toBeTruthy();
			measured += measure(findings, where, element).length;
		};
		const agent = await agentWithGear([RIFLE]);
		const one = await makeActor("agent", { ...linked, name: "Layout strafed 1" });
		const two = await makeActor("agent", { ...linked, name: "Layout strafed 2" });
		// Each one's cover box, asked under its name.
		for (const target of [one, two]) await giveFeats(target, ["Home Turf"]);
		const hostile = CONST.TOKEN_DISPOSITIONS.HOSTILE;
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: one, x: 8, y: 5, disposition: hostile }, { actor: two, x: 9, y: 5, disposition: hostile }]);
		await tokensDrawn(agent, one, two);
		tokenOf(one).setTarget(true, { releaseOthers: true });
		tokenOf(two).setTarget(true, { releaseOthers: false });
		let spans = 0;
		answerDialog((_dialog, element) => {
			const action = element.querySelector("select[name=action]");
			if (action && [...action.options].some((option) => option.value === "strafe")) change(action, "strafe");
			const field = element.querySelector("input[name^=spans-]");
			spans = field ? 1 : 0;
			// The whole dialog: a label's words before its number field have nothing beside them to hold to, so the
			// chain's rows alone measure nothing; the dialog's ticks, selects and buttons around them do.
			expect(field?.closest("fieldset"), "strafe chain").toBeTruthy();
			const boxes = element.querySelectorAll("input[name^=coverRules]");
			expect([...boxes].filter((box) => !box.closest("[hidden]")).length, "each target's cover box").toBe(2);
			element.querySelector(".spycraft-check-dialog__advanced").open = true;
			audit("strafe chain", element);
		});
		const rifle = agent.items.find((item) => item.name === RIFLE);
		await rollAttack(agent, { weapon: rifle.id });
		expect(spans, "the squares field drawn").toBe(1);
		let ticked = 0;
		answerDialog((_dialog, element) => {
			const box = element.querySelector("input[name=out-0]");
			ticked = box ? 1 : 0;
			expect(box?.closest("fieldset"), "blast saves").toBeTruthy();
			audit("blast saves", element);
		});
		await formDialog("area-saves", {
			targets: [{ index: 0, name: "Layout target", cover: 0, moved: "none", toward: false, moveOut: true }],
			coverOptions: [{ value: 0, label: "None" }],
			moveOptions: ["none", "half", "full"].map((value) => ({ value, label: game.i18n.localize(`spycraft.area.moved.${value}`) }))
		}, game.i18n.localize("spycraft.area.savesTitle"));
		expect(ticked, "the move-out tick drawn").toBe(1);
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the pieces measured").toBeGreaterThan(5);
	}, BUILDING);

	// What M152 adds: the combat window's waiting list with three entries, a damage card's Change target, and a damage
	// report's Undo.
	it("the waiting list, Change target and a report's Undo (M152)", async () => {
		const { postDamageCard } = await import("../../module/chat/damage-card.js");
		const { postNote } = await import("../../module/chat/cards.js");
		const { cardElement, fight, flagOf, linked, rendered, tokenOf, tokensDrawn, viewScene, newMessage } = await import("./helpers.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			expect(element, where).toBeTruthy();
			measured += measure(findings, where, element).length;
		};
		const agent = await makeActor("agent", { ...linked, name: "Layout shooter" });
		const one = await makeActor("agent", { ...linked, name: "Layout hit one" });
		const two = await makeActor("agent", { ...linked, name: "Layout hit two" });
		const hostile = CONST.TOKEN_DISPOSITIONS.HOSTILE;
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: one, x: 7, y: 5, disposition: hostile }, { actor: two, x: 8, y: 5, disposition: hostile }]);
		await tokensDrawn(agent, one, two);
		const combat = await fight([tokenOf(agent), tokenOf(one), tokenOf(two)], [20, 15, 10]);
		await combat.startCombat();
		const hit = { attacker: agent.uuid, formula: "6", hits: [{ total: 6, boosted: false }], types: ["lethal"] };
		const first = await postDamageCard(agent, { ...hit, target: one.uuid, targetName: one.name });
		await postDamageCard(agent, { ...hit, target: two.uuid, targetName: two.name });
		await postNote(two, "Layout Refresh.", { flags: { refresh: { actor: two.uuid, kind: "special", used: false } } });
		await ui.combat.renderPopout();
		const list = await waitFor(() => {
			const box = ui.combat.popout?.element?.querySelector(".spycraft-waiting");
			return box?.querySelectorAll(".spycraft-waiting__entry").length >= 3 && box;
		}, { message: "three entries waiting" });
		audit("waiting list", list);
		await rendered(first, (element) => element.querySelector("[data-damage-extra=retarget]"));
		audit("damage card", cardElement(first));
		const count = game.messages.size;
		await cardElement(first).querySelector("[data-damage-action=apply]").click();
		const report = await newMessage(count, (message) => flagOf(message, "hitUndo"), "the damage report");
		await rendered(report, (element) => element.querySelector("[data-hit-undo=undo]"));
		audit("damage report", cardElement(report));
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the pieces measured").toBeGreaterThan(5);
		await ui.combat.popout?.close();
	}, BUILDING);
	// What M153 adds: the turn panel with a full budget, three conditions, two weapons and every reminder, and a
	// targeting readout's rows as buttons.
	it("the turn panel and the readout's buttons (M153)", async () => {
		const { FluidInitiativeApp } = await import("../../module/apps/FluidInitiativeApp.js");
		const { addStatus } = await import("../../module/actions/conditions.js");
		const { refreshTargeting } = await import("../../module/actions/targeting.js");
		const { postNote } = await import("../../module/chat/cards.js");
		const { agentWithGear, fight, tokensDrawn, viewScene } = await import("./helpers.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			expect(element, where).toBeTruthy();
			measured += measure(findings, where, element).length;
		};
		// The pips are measured with the budget dial above off (M188), and the strip without them at off below.
		await game.settings.set(SYSTEM_ID, "budgetDial", "warn");
		const agent = await agentWithGear();
		// A feat's stance, so the Feats and abilities fold is drawn with a source and its button (F-104).
		const { giveFeats } = await import("./helpers.js");
		await giveFeats(agent, ["Vital Points Basics"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.kind === "stance"), { message: "the feat's stance" });
		const thug = await importFromPack("npcs", "Thug");
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: thug, x: 7, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
		const [agentToken, thugToken] = await tokensDrawn(agent, thug);
		const combat = await fight([agentToken, thugToken], [55, 10]);
		await combat.startCombat();
		const combatant = combat.combatants.find((entry) => entry.actor === agentToken.actor);
		const actor = agentToken.actor;
		// Three conditions, one of them for some rounds, and every reminder: Press first, a Ready, an Aim lost, a Refresh,
		// bleeding, on fire, a held breath, taunted and a split check.
		await addStatus(actor, "bleeding");
		await addStatus(actor, "fatigued", { rounds: 3 });
		await addStatus(actor, "enraged");
		for (const id of ["burning", "holdingBreath"]) await addStatus(actor, id);
		await addStatus(actor, "taunted", { flags: { source: thug.uuid } });
		await combatant.update({
			"system.mustPress": true, "system.readyRound": combat.round, "system.aimTarget": thugToken.actor.uuid, "system.aimMoved": 10,
			"system.refreshRound": combat.round
		});
		await postNote(actor, "Layout split check.", { flags: { splitCheck: { actor: actor.uuid, skill: "athletics", check: "climb", attribute: "str", combat: combat.id, round: 0 } } });
		const { frames, pause } = await import("./helpers.js");
		await game.settings.set(SYSTEM_ID, "turnPanelState", {});
		const app = await FluidInitiativeApp.open(combatant);
		const panel = await waitFor(() => app.element?.querySelectorAll(".spycraft-turn__reminder").length >= 9 && app.element.querySelector(".spycraft-turn"), { message: "every reminder" });
		expect(app.element.querySelectorAll(".spycraft-turn__condition").length, "the conditions").toBeGreaterThan(2);
		expect(panel.querySelectorAll(".spycraft-turn__weapon").length, "two weapons and unarmed").toBe(3);
		// A modifier pending, so the Initiative fold's state and the strip's next count are drawn too (M186).
		app.element.querySelector("[name=otherLabel]").value = "Layout";
		app.element.querySelector("[name=otherValue]").value = "-2";
		app.element.querySelector("[data-action=other]").click();
		await waitFor(() => app.element.querySelector(".spycraft-turn-strip__next"), { message: "the next count" });
		// Past the debounced redraws the modifier sets off, which would draw the held folds open again.
		await pause(200);
		// The folds closed (the Ready and the Press owed hold two open; shut them for this), then all three open (M186).
		const folds = () => [...app.element.querySelectorAll("details.spycraft-turn-fold")];
		expect(folds().length, "four folds, Feats and abilities among them (F-104)").toBe(4);
		expect(app.element.querySelector("details[data-fold=abilities] [data-action=featStance]"), "the feat's stance").toBeTruthy();
		expect(app.element.querySelector("details[data-fold=prepare] [data-action=standOffAsk]"), "the stand-off tick").toBeTruthy();
		// The agent acts first, so the strip carries End turn beside "Acting now".
		expect(app.element.querySelector(".spycraft-turn-strip [data-action=endTurn]"), "End turn on the strip").toBeTruthy();
		for (const fold of folds()) fold.open = false;
		await frames();
		const closed = auditLayout(app.element, { all: true }).length;
		audit("turn panel, folds closed", app.element);
		for (const fold of folds()) fold.open = true;
		await frames();
		const open = auditLayout(app.element, { all: true }).length;
		audit("turn panel, folds open", app.element);
		// Narrowed, the three columns go to two and then one (M193).
		const { width } = app.position;
		for (const narrow of [620, 360]) {
			app.setPosition({ width: narrow, height: "auto" });
			await frames();
			audit(`turn panel, ${narrow}px`, app.element);
		}
		app.setPosition({ width, height: "auto" });
		await frames();
		expect(closed, "measured with the folds closed").toBeGreaterThan(10);
		expect(open, "more measured with them open").toBeGreaterThan(closed);
		// With the budget dial off (the default, M188) the strip has no half actions: measured without them too.
		await game.settings.set(SYSTEM_ID, "budgetDial", "off");
		await waitFor(() => app.element?.querySelector(".spycraft-turn-strip__state") && !app.element.querySelector(".spycraft-turn-strip__budget"), { message: "the strip without its budget" });
		for (const fold of folds()) fold.open = false;
		await frames();
		const off = auditLayout(app.element, { all: true }).length;
		audit("turn panel, budget off", app.element);
		expect(off, "measured with the budget off").toBeGreaterThan(10);
		await game.settings.set(SYSTEM_ID, "turnPanelState", {});
		thugToken.setTarget(true, { releaseOthers: true });
		agentToken.control({ releaseOthers: true });
		await refreshTargeting();
		const readout = await waitFor(() => document.querySelector("#hud .spycraft-target-readout__row[role=button]")?.closest(".spycraft-target-readout"), { message: "the readout" });
		audit("readout", readout);
		// Its special attacks (M197): Cover Fire and a greyed Disarm at 10 ft., then beside the agent Grapple, Disarm and a
		// greyed Coup de Grace; not Cover Fire, since the agent stands Friendly (F-027), so the Hostile Thug is engaged in
		// melee with them, which bars it (p358).
		const shown = () => [...document.querySelectorAll("#hud .spycraft-target-readout__action")].map((button) => button.dataset.targetAction);
		expect(shown(), "the special attacks at 10 ft.").toEqual(["disarm", "coverFire"]);
		await thugToken.document.update({ x: 600, y: 500 }, { animate: false });
		await refreshTargeting();
		await waitFor(() => shown().join() === "grapple,disarm,coupDeGrace", { message: "the special attacks beside the agent" });
		expect(document.querySelector("#hud [data-target-action=coupDeGrace].spycraft-barred"), "Coup de Grace greyed").toBeTruthy();
		audit("readout, beside the agent", document.querySelector("#hud .spycraft-target-readout"));
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the pieces measured").toBeGreaterThan(10);
		canvas.tokens.setTargets([]);
		await app.close({ animate: false });
	}, BUILDING);

	// What M154 adds: a group attack card with a row per attacker, its marks and eyes and the damage button, and the
	// tracker's rows with the health word, tough's pips, the shots and a passed-over mark.
	it("the group attack card and the tracker's crowd rows (M154)", async () => {
		const { attackWithGroup } = await import("../../module/actions/crowd.js");
		const { addStatus } = await import("../../module/actions/conditions.js");
		const { agentWithGear, everyDie, fight, viewScene, withDice } = await import("./helpers.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			expect(element, where).toBeTruthy();
			measured += measure(findings, where, element).length;
		};
		// The rows' half-action dots are measured with the budget dial above off (M188).
		await game.settings.set(SYSTEM_ID, "budgetDial", "warn");
		const agent = await agentWithGear();
		const thug = await importFromPack("npcs", "Thug");
		await viewScene([
			{ actor: agent, x: 5, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
			...[3, 5, 7].map((y) => ({ actor: thug, x: 7, y, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }))
		]);
		const tokens = await waitFor(() => {
			const drawn = canvas.tokens.placeables.filter((token) => token.targetArrows);
			return drawn.length === 4 && drawn;
		}, { message: "the tokens drawn" });
		const agentToken = tokens.find((token) => token.document.actorId === agent.id);
		const thugs = tokens.filter((token) => token !== agentToken);
		const combat = await fight(tokens, [5, 20, 19, 18]);
		await combat.startCombat();
		agentToken.setTarget(true, { releaseOthers: true });
		answerDialog(() => "ok");
		const group = await withDice(everyDie(12), () => attackWithGroup(thugs));
		const card = await waitFor(() => document.querySelector(`#chat [data-message-id="${group.id}"]`)?.querySelectorAll(".spycraft-group-attack__row").length === 3
			&& document.querySelector(`#chat [data-message-id="${group.id}"]`), { message: "the group card's rows" });
		audit("group attack card", card);
		// A Thug hurt and one stunned, for the word, the pips and the passed-over mark.
		await thugs[0].actor.update({ "system.sceneDamage": 6 });
		await addStatus(thugs[1].actor, "stunned");
		// The tracker popped out: the sidebar shows the chat, so its own tracker isn't drawn.
		await ui.combat.render({ force: true });
		await ui.combat.renderPopout();
		const tracker = await waitFor(() => {
			const popout = ui.combat.popout?.element;
			return popout?.querySelectorAll(".spycraft-crowd-row").length >= 3 && popout;
		}, { message: "the crowd rows" });
		audit("tracker rows", tracker);
		// At off (the default, M188) the rows have no half-action dots: measured that way too.
		await game.settings.set(SYSTEM_ID, "budgetDial", "off");
		const plain = await waitFor(() => {
			const popout = ui.combat.popout?.element;
			return popout?.querySelectorAll(".spycraft-crowd-row").length >= 3 && !popout.querySelector(".spycraft-fluid-actions") && popout;
		}, { message: "the rows without dots" });
		audit("tracker rows, budget off", plain);
		await ui.combat.popout?.close();
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the pieces measured").toBeGreaterThan(10);
		canvas.tokens.setTargets([]);
	}, BUILDING);

	// What M155 adds: the conditions list's "for … rounds" box beside its search in a fight, chips with the rounds left,
	// the line saying what conditions do to the numbers, the picker with its rounds box, and the token HUD's rounds box.
	it("the conditions' rounds boxes, chips and numbers line, and the HUD's rounds box (M155)", async () => {
		const { addStatus } = await import("../../module/actions/conditions.js");
		const { agentWithGear, fight, tokensDrawn, viewScene } = await import("./helpers.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			expect(element, where).toBeTruthy();
			measured += measure(findings, where, element).length;
		};
		const agent = await agentWithGear();
		// A feat's stance, so the Feats and abilities fold is drawn with a source and its button (F-104).
		const { giveFeats } = await import("./helpers.js");
		await giveFeats(agent, ["Vital Points Basics"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.kind === "stance"), { message: "the feat's stance" });
		const thug = await importFromPack("npcs", "Thug");
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: thug, x: 7, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
		const [agentToken, thugToken] = await tokensDrawn(agent, thug);
		const combat = await fight([agentToken, thugToken], [20, 10]);
		await combat.startCombat();
		// Two timed conditions and one with no end, on the Thug (whose sheet has the search list) and the agent.
		for (const actor of [thugToken.actor, agentToken.actor]) {
			await addStatus(actor, "sickened", { rounds: 3 });
			await addStatus(actor, "fatigued", { rounds: 12 });
			await addStatus(actor, "flatFooted");
		}
		const npcSheet = await renderSheet(thugToken.actor);
		await waitFor(() => npcSheet.element.querySelector("input[data-condition-rounds]") && npcSheet.element.querySelector(".spycraft-condition__rounds"), { message: "the NPC sheet's rounds box and chips" });
		audit("NPC sheet conditions", npcSheet.element.querySelector(".spycraft-conditions")?.parentElement);
		audit("NPC sheet tools row", npcSheet.element.querySelector(".spycraft-conditions__tools"));
		const agentSheet = await renderSheet(agentToken.actor);
		await waitFor(() => agentSheet.element.querySelector(".spycraft-condition__rounds"), { message: "the agent sheet's chips" });
		audit("agent sheet conditions", agentSheet.element.querySelector(".spycraft-conditions")?.parentElement);
		const add = agentSheet.element.querySelector("[data-action=addCondition]");
		if (add) {
			answerDialog(async (_dialog, element) => {
				audit("condition picker", element);
				return "cancel";
			});
			add.click();
			await waitFor(() => measured > 0 && !document.querySelector(".spycraft-condition-picker"), { message: "the picker measured and closed" });
		}
		agentToken.control({ releaseOthers: true });
		canvas.hud.token.bind(agentToken);
		await waitFor(() => canvas.hud.token.element?.querySelector(".spycraft-hud-rounds"), { message: "the HUD's rounds box" });
		canvas.hud.token.togglePalette("effects", true);
		// Its search and rounds boxes, over the statuses.
		audit("token HUD tools", canvas.hud.token.element.querySelector(".spycraft-hud-tools"));
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the pieces measured").toBeGreaterThan(10);
		await canvas.hud.token.close();
		await npcSheet.close();
		await agentSheet.close();
	}, BUILDING);

	// What M156 adds: the wrap-up card's lines and its three buttons, and the dials' rows on Game Control's Settings
	// page (choices and ticks).
	it("the wrap-up card and the fight's dials on the Settings page (M156)", async () => {
		const { postWrapUp } = await import("../../module/actions/wrap-up.js");
		const { addStatus } = await import("../../module/actions/conditions.js");
		const { agentWithGear, fight, viewScene } = await import("./helpers.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			expect(element, where).toBeTruthy();
			measured += measure(findings, where, element).length;
		};
		const agent = await agentWithGear();
		const thug = await importFromPack("npcs", "Thug");
		await viewScene([
			{ actor: agent, x: 5, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
			{ actor: thug, x: 7, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }
		]);
		const tokens = await waitFor(() => {
			const drawn = canvas.tokens.placeables.filter((token) => token.targetArrows);
			return drawn.length === 2 && drawn;
		}, { message: "the tokens drawn" });
		const combat = await fight(tokens, [20, 10]);
		await combat.startCombat();
		await addStatus(tokens.find((token) => token.document.actorId === thug.id).actor, "unconscious");
		// The card a deleted fight would post, drawn while the fight is still there so it can be measured on its own.
		const message = await postWrapUp(combat);
		const card = await waitFor(() => document.querySelector(`#chat [data-message-id="${message.id}"]`)?.querySelectorAll("[data-wrap-up-action]").length === 3
			&& document.querySelector(`#chat [data-message-id="${message.id}"]`), { message: "the wrap-up card's buttons" });
		audit("wrap-up card", card);
		await combat.delete();
		const toolkit = await game.system.api.openGmToolkit();
		await waitFor(() => toolkit?.rendered, { message: "the toolkit" });
		await openTab(toolkit, "settings");
		const group = await waitFor(() => toolkit.element.querySelector(".spycraft-settings__group[data-settings-group=fight]"), { message: "the dials' group" });
		expect(group.querySelectorAll(".spycraft-settings__row").length, "a row per dial").toBeGreaterThan(6);
		audit("the dials", group);
		await toolkit.close({ animate: false });
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the pieces measured").toBeGreaterThan(10);
	}, BUILDING);

	// What M151 adds: the GC's pick of where a stray hit lands, with the attacker and two Thugs in reach, and a
	// shuriken's split of its 3 attacks between two targets.
	it("the stray hit's pick and a shuriken's split (M151)", async () => {
		const { strayPick } = await import("../../module/actions/critical-miss.js");
		const { splitKicks } = await import("../../module/actions/strikes.js");
		const { agentWithGear, viewScene } = await import("./helpers.js");
		const findings = [];
		let measured = 0;
		const audit = (where, element) => {
			expect(element, where).toBeTruthy();
			measured += measure(findings, where, element).length;
		};
		const agent = await agentWithGear([]);
		const thug = await importFromPack("npcs", "Thug");
		await viewScene([
			{ actor: agent, x: 5, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY },
			...[[9, 5], [10, 5], [9, 7]].map(([x, y]) => ({ actor: thug, x, y, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }))
		]);
		const tokens = await waitFor(() => {
			const drawn = canvas.tokens.placeables.filter((token) => token.targetArrows);
			return drawn.length === 4 && drawn;
		}, { message: "the tokens drawn" });
		const thugs = tokens.filter((token) => token.document.actorId !== agent.id);
		canvas.tokens.setTargets([]);
		let options = 0;
		answerDialog((_dialog, element) => {
			options = element.querySelectorAll("option").length;
			audit("stray pick", element);
		});
		await strayPick(agent, { attack: { target: { uuid: thugs[0].actor.uuid } } }, { feet: 30 });
		expect(options, "two Thugs and the attacker").toBe(3);
		answerDialog((_dialog, element) => audit("shuriken split", element));
		await splitKicks({ attacks: 3, text: "Shuriken" }, { token: thugs[0], actor: thugs[0].actor }, thugs.slice(1).map((token) => ({ token, actor: token.actor })),
			{ hint: "spycraft.knownBoxes.flurrySplitHint", tooMany: "spycraft.knownBoxes.flurryTooMany" });
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "the pieces measured").toBeGreaterThan(2);
	}, BUILDING);

	// The session card the GC finds as the world opens: its words and its Start session button.
	// What B14 adds (F-123): a check card's modifiers with one that doesn't count, marked so in words, and one held to its
	// type's range, showing what counts.
	// What moved its ranges is named under them (F-135).
	it("a check card's modifiers, one not counted and one held to its range, and its range notes (F-123, F-135)", async () => {
		const { rollQuickCheck } = await import("../../module/actions/check.js");
		const agent = await makeActor("agent");
		await agent.createEmbeddedDocuments("Item", [{ name: "Layout Knack", type: "feat", system: { rules: [
			{ id: "small", kind: "modifier", roll: "skill", type: "gear", value: 1 },
			{ id: "large", kind: "modifier", roll: "skill", type: "gear", value: 2 },
			{ id: "over", kind: "modifier", roll: "skill", type: "insight", value: 8 },
			{ id: "wide", kind: "modifier", roll: "skill", field: "error", value: 2 }
		] } }]);
		await waitFor(() => (agent.system.rules ?? []).filter((rule) => rule.kind === "modifier").length >= 4, { message: "the feat's rules" });
		const message = await rollQuickCheck(agent, { skill: "notice", check: "awareness", attribute: "wis" });
		const card = await waitFor(() => document.querySelector(`#chat [data-message-id="${message.id}"] .spycraft-card__modifiers`)?.closest(".message-content"), { message: "the card" });
		card.querySelector(".spycraft-card__details").open = true;
		expect(card.querySelector(".spycraft-card__modifier--ignored")?.textContent).toContain(game.i18n.localize("spycraft.check.notCounted"));
		expect(card.querySelectorAll(".spycraft-card__ranges").length, "the ranges and their notes").toBeGreaterThan(1);
		const findings = auditLayout(card);
		expect(findings, listed(findings)).toEqual([]);
		expect(auditLayout(card, { all: true }).length, "the card's pieces measured").toBeGreaterThan(0);
		await message.delete();
	});

	it("the session card's Start session button", async () => {
		const { postSessionCard } = await import("../../module/chat/session-card.js");
		const message = await postSessionCard();
		const content = await waitFor(() => ui.chat?.element?.querySelector(`[data-message-id="${message.id}"] .message-content:has(.spycraft-card-controls)`), { message: "the session card's button" });
		const findings = auditLayout(content);
		expect(findings, listed(findings)).toEqual([]);
		expect(auditLayout(content, { all: true }).length, "the card's pieces measured").toBeGreaterThan(0);
		await message.delete();
	});

	// What a player with Limited ownership sees of an agent and of an NPC (F-023, F-024): drawn on the player's page,
	// where it's shown, and audited there.
	it("the Limited view of an agent and an NPC, on a player's page", async () => {
		const { PLAYER_ID, asPlayer } = await import("./player.js");
		const { LIMITED } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
		const agent = await makeActor("agent", { name: "Layout Limited Agent", system: { details: { hair: "Auburn", eyes: "Green" } } });
		const npc = await makeActor("npc", { name: "Layout Limited NPC", system: { appearance: "Grey suit, mirrored glasses" } });
		for (const actor of [agent, npc]) await actor.update({ [`ownership.${PLAYER_ID}`]: LIMITED });
		for (const actor of [agent, npc]) {
			await waitFor(() => asPlayer((id) => game.actors.get(id)?.testUserPermission(game.user, "LIMITED") ?? false, actor.id), { message: "the player to see it" });
			const findings = await asPlayer(async (id) => {
				const { renderSheet: render } = await import(`/systems/${game.system.id}/tests/foundry/dom.js`);
				const { auditLayout: audit } = await import(`/systems/${game.system.id}/tests/foundry/layout-audit.js`);
				const sheet = await render(game.actors.get(id));
				const view = sheet.element.querySelector(".spycraft-limited-view");
				const found = view ? audit(sheet.element).map(({ kind, path, text, off }) => `${kind} ${off}px "${text}" (${path})`) : ["no Limited view drawn"];
				await sheet.close({ animate: false });
				return found;
			}, actor.id);
			expect(findings, `${actor.type}: ${findings.join("\n")}`).toEqual([]);
		}
	});
});
