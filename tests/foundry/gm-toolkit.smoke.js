/**
 * The GM Toolkit (module/actions/gm-toolkit.js, module/sheets/GmToolkitSheet.js): one per world and
 * the GM's character, its two pages, its Settings page writing real settings, and the grey book
 * that opens the world's copy of the rulebook or, with none, the setup that points at one. Also its
 * macro in the GC's first hotbar slot (module/actions/toolkit-macro.js).
 */
import { ASSIGNED_FLAG, GM_TOOLKIT_TYPE, assignGmToolkit, theGmToolkit } from "../../module/actions/gm-toolkit.js";
import { TOOLKIT_MACRO_FLAG, TOOLKIT_SLOT } from "../../module/actions/toolkit-macro.js";
import { isOwnCopy, keepRulebook } from "../../module/rulebook/store.js";
import { EXPECTED_PAGES } from "../../module/rules/book-text.js";
import { INDEX_PAGES } from "../../module/rules/rulebook.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
import { change, click, find, openWindow, pause, setSetting, setting } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

/**
 * A PDF written out here so the test needs no file. It's about the smallest a PDF
 * can be and still open: a catalog, a page tree, a font and the pages, each with a
 * line of text or none, and the byte offsets its cross-reference table needs
 * worked out as it's built.
 * @param {string[]} [pages] Each page's line, ASCII without parentheses.
 * @returns {File}
 */
function blankPdf(pages = [""]) {
	const objects = [
		"<< /Type /Catalog /Pages 2 0 R >>",
		`<< /Type /Pages /Kids [${pages.map((_, index) => `${4 + index * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`,
		"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
	];
	for (const [index, line] of pages.entries()) {
		const content = line ? `BT /F1 12 Tf 20 100 Td (${line}) Tj ET` : "";
		objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + index * 2} 0 R >>`);
		objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
	}
	let body = "%PDF-1.4\n";
	const offsets = objects.map((object, index) => {
		const at = body.length;
		body += `${index + 1} 0 obj\n${object}\nendobj\n`;
		return at;
	});
	const xref = body.length;
	body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
	body += offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("");
	body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	return new File([body], "blank.pdf", { type: "application/pdf" });
}

/** Open the world's toolkit and wait for its sheet. */
async function openToolkit() {
	const sheet = await game.system.api.openGmToolkit();
	await waitFor(() => sheet?.rendered && sheet.element?.isConnected, { message: "the toolkit's sheet" });
	return sheet;
}

/**
 * Keep a PDF as the world's book and open it in the reader.
 * @param {string[]} pages Each page's line, as `blankPdf` takes them.
 */
async function readBook(pages) {
	await keepRulebook(blankPdf(pages));
	const reader = game.system.api.openRulebook();
	await openWindow(`${SYSTEM_ID}-rulebook`);
	const frame = find(reader, "iframe");
	const viewer = await waitFor(() => {
		const app = frame.contentWindow?.PDFViewerApplication;
		// Until its first view is set, the viewer may yet put itself back on page 1.
		return Number(app?.pagesCount) === pages.length && app.isInitialViewSet ? app : null;
	}, { message: "the PDF open in the viewer", timeout: 20_000 });
	return { reader, frame, viewer };
}

/** Forget the world's book, which closes the reader. */
async function forgetBook(reader) {
	await setSetting("rulebookPdf", "");
	await waitFor(() => !reader.rendered, { message: "the reader closed" });
}

describe("gm-toolkit", () => {
	it("is the macro in the GC's first hotbar slot, which opens it", async () => {
		const macro = game.macros.find((entry) => entry.getFlag(SYSTEM_ID, TOOLKIT_MACRO_FLAG));
		expect(Boolean(macro), "the GC Toolkit macro").toBe(true);
		expect(game.user.hotbar[TOOLKIT_SLOT], "slot 1").toBe(macro.id);
		await waitFor(() => ui.hotbar.element?.querySelector(`[data-slot="${TOOLKIT_SLOT}"] img`)?.getAttribute("src") === macro.img,
			{ message: "the toolkit's picture in slot 1 on the bar" });
		await macro.execute();
		await waitFor(() => theGmToolkit()?.sheet.rendered, { message: "the toolkit's sheet" });
		await theGmToolkit().sheet.close();
	});

	it("the world has one toolkit, hidden from players", async () => {
		const toolkits = game.actors.filter((actor) => actor.type === GM_TOOLKIT_TYPE);
		expect(toolkits, "toolkits").toHaveLength(1);
		expect(toolkits[0].ownership.default, "default ownership").toBe(CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE);
	});

	it("becomes a GM's character once, unless they have their own", async () => {
		const toolkit = theGmToolkit();
		const forget = { character: null, [`flags.${SYSTEM_ID}.-=${ASSIGNED_FLAG}`]: null };
		await game.user.update(forget);
		expect((await assignGmToolkit())?.id, "the toolkit given").toBe(toolkit.id);
		expect(game.user.character?.id, "the GM's character").toBe(toolkit.id);

		// Taken off by hand, it isn't given again.
		await game.user.update({ character: null });
		expect(await assignGmToolkit(), "a second assignment").toBeFalsy();
		expect(game.user.character, "the GM's character after taking it off").toBeFalsy();

		// A GM who plays an agent keeps it.
		const agent = await makeActor("agent");
		await game.user.update({ ...forget, character: agent.id });
		expect(await assignGmToolkit(), "an assignment over an agent").toBeFalsy();
		expect(game.user.character?.id, "the GM's own character").toBe(agent.id);

		// Put back as the world leaves it, for the batches after.
		await game.user.update({ ...forget, character: toolkit.id });
	});

	it("a second toolkit is refused and the last isn't deleted", async () => {
		const toolkit = theGmToolkit();
		const second = await Actor.implementation.create({ name: "Second toolkit", type: GM_TOOLKIT_TYPE });
		expect(second, "second toolkit").toBeFalsy();
		await toolkit.delete();
		expect(game.actors.get(toolkit.id), "the toolkit after a delete").toBeTruthy();
	});

	it("Create Actor doesn't offer a second toolkit", async () => {
		let types = null;
		let classes = null;
		answerDialog((_dialog, element) => {
			types = [...element.querySelectorAll("select[name=type] option")].map((option) => option.value);
			classes = [...element.classList];
		});
		await Actor.implementation.createDialog();
		expect(types, "the types offered").toContain("agent");
		expect(types, "the types offered").not.toContain(GM_TOOLKIT_TYPE);
		for (const name of ["dialog", "spycraft", "spycraft-dialog"]) expect(classes, "the window's classes").toContain(name);
	});

	it("its main page awards each agent's Crossroads Title", async () => {
		const agent = await makeActor("agent", { name: "Smoke crossroads agent" });
		const sheet = await openToolkit();
		const page = find(sheet, ".tab[data-tab=main]");
		await waitFor(() => page.querySelector(`[data-agent-id="${agent.id}"] [data-action=crossroads]`), { message: "the agent's Title button" });
		expectClean(find(sheet, ".spycraft-gm-toolkit__agents"), "the Agents panel");
		const before = theGmToolkit().toObject();
		/** Open the agent's Title window from their card, choose a Title and award it. */
		const award = async (title) => {
			await click(sheet, `[data-agent-id="${agent.id}"] [data-action=crossroads]`);
			const app = await openWindow(`${SYSTEM_ID}-crossroads-${agent.id}`);
			find(app, `input[name=title][value="${title}"]`).checked = true;
			find(app, "button[type=submit]").click();
			await waitFor(() => !app.rendered, { message: "the Title window closed" });
			return app;
		};

		stage("the window explains each Title's needs");
		await click(sheet, `[data-agent-id="${agent.id}"] [data-action=crossroads]`);
		const app = await openWindow(`${SYSTEM_ID}-crossroads-${agent.id}`);
		expectClean(app.element, "the Title window");
		expect(app.element.querySelectorAll("tr[data-title]").length, "a row per Title (Table 1.16)").toBe(4);
		// Seasoned needs Career Level 2 and 2 completed Subplots, which a new agent hasn't reached.
		expect(find(app, "tr[data-title=seasoned]").classList.contains("is-locked"), "Seasoned locked").toBe(true);
		expect(find(app, "tr[data-title=seasoned] .is-unmet").textContent, "the unmet level").toContain("2");

		stage("the window keeps up with the agent");
		find(app, "input[name=title][value=seasoned]").checked = true;
		const subplotsMet = () => find(app, "tr[data-title=seasoned] .spycraft-crossroads__needs li:nth-child(2)").classList.contains("is-met");
		expect(subplotsMet(), "no Subplots yet").toBe(false);
		await agent.update({ "system.subplots": [{ name: "One", completed: true }, { name: "Two", completed: true }] });
		await waitFor(subplotsMet, { message: "the Subplots met" });
		expect(find(app, "input[name=title][value=seasoned]").checked, "the unsaved pick kept").toBe(true);
		await agent.update({ "system.subplots": [] });
		await app.close({ animate: false });

		stage("award a Title");
		await award("seasoned");
		await waitFor(() => agent.system.crossroads === "seasoned", { message: "the agent's Title" });
		// Seasoned gives a die each session (Table 1.16), and needs Career Level 2 the agent hasn't reached.
		const button = await waitFor(() => sheet.element.querySelector(`[data-agent-id="${agent.id}"] [data-action=crossroads]:has(.spycraft-gm-toolkit__badge--bad)`), { message: "the not-earned badge" });
		expect(button.dataset.tooltip, "the note").toContain("2");
		expect(theGmToolkit().toObject().system, "nothing written to the toolkit").toEqual(before.system);

		stage("take it back");
		await award("");
		await waitFor(() => agent.system.crossroads === "", { message: "the Title taken back" });

		stage("the name opens the agent");
		sheet.element.querySelector(`[data-agent-id="${agent.id}"] [data-action="openAgent"]`).click();
		await waitFor(() => agent.sheet?.rendered, { message: "the agent's sheet" });
		await agent.sheet.close();

		stage("the window closes with its agent");
		await click(sheet, `[data-agent-id="${agent.id}"] [data-action=crossroads]`);
		const last = await openWindow(`${SYSTEM_ID}-crossroads-${agent.id}`);
		await agent.delete();
		await waitFor(() => !last.rendered, { message: "the Title window closed" });
	});

	it("redraws the Agents panel only for a change an agent's row shows", async () => {
		const agent = await makeActor("agent", { name: "Smoke toolkit redraw agent" });
		const sheet = await openToolkit();
		const row = () => sheet.element.querySelector(`[data-agent-id="${agent.id}"]`);
		await waitFor(row, { message: "the agent's row" });
		const drawn = row();
		await agent.update({ "system.xp": 7 });
		await pause(200);
		expect(row(), "XP isn't on the row").toBe(drawn);
		await agent.update({ name: "Smoke toolkit renamed agent" });
		await waitFor(() => row() !== drawn && row().textContent.includes("renamed"), { message: "the renamed row" });
		await agent.delete();
	});

	it("opens on the main page, with a clean banner and Settings page", async () => {
		const sheet = await openToolkit();
		expect(sheet.element.classList.contains("spycraft-gm-toolkit"), "the toolkit's class").toBe(true);
		expect([...sheet.element.querySelectorAll("nav.spycraft-tab-rail [data-tab]")].map((tab) => tab.dataset.tab)).toEqual(["main", "settings"]);
		expect(find(sheet, ".tab[data-tab=main]").classList.contains("active"), "main page shown first").toBe(true);
		expectClean(find(sheet, ".spycraft-gm-toolkit__header"), "the toolkit's banner");

		stage("settings page");
		sheet.changeTab("settings", "primary", { force: true });
		const page = await waitFor(() => sheet.element.querySelector(".tab[data-tab=settings].active"), { message: "the Settings page" });
		expectClean(page, "the Settings page");
		for (const key of ["initiativeMode", "startingLevel", "restoreOpenSheets", "testMacros"]) find(page, `[data-setting="${key}"]`);
		expect(page.querySelector('[data-setting="agentSheet"]'), "no sheet pick while Modern is on hold").toBe(null);
		for (const menu of ["campaignMenu", "rulebookMenu", "importerMenu"]) find(page, `[data-menu="${menu}"]`);
	});

	it("the Settings page writes the setting and nothing on the actor", async () => {
		const sheet = await openToolkit();
		sheet.changeTab("settings", "primary", { force: true });
		const before = theGmToolkit().toObject();
		const mode = find(sheet, '[data-setting="initiativeMode"]');
		const other = [...mode.options].map((option) => option.value).find((value) => value !== setting("initiativeMode"));
		change(mode, other);
		await waitFor(() => setting("initiativeMode") === other, { message: "the Initiative setting" });

		// A number past its bound is held to it, and the box shows what was stored.
		const level = find(sheet, '[data-setting="startingLevel"]');
		change(level, "999");
		await waitFor(() => setting("startingLevel") === Number(level.max), { message: "the Starting Career Level at its maximum" });
		await waitFor(() => level.value === level.max, { message: "the box showing the stored level" });

		expect(theGmToolkit().toObject().system, "the toolkit's data").toEqual(before.system);
	});

	it("with no copy of the book, the grey book opens the setup", async () => {
		await setSetting("rulebookPdf", "");
		const sheet = await openToolkit();
		const book = await waitFor(() => sheet.element.querySelector(".spycraft-gm-toolkit__book.is-unset"), { message: "the dimmed book" });
		book.click();
		const setup = await openWindow(`${SYSTEM_ID}-rulebook-setup`);
		expectClean(setup.element, "the rulebook setup");
	});

	it("a kept copy lights the book, which opens it in the reader", async () => {
		const sheet = await openToolkit();
		stage("keep a copy");
		const path = await keepRulebook(blankPdf());
		expect(path, "the kept copy's path, with its version").toMatch(/\.pdf\?v=\d+$/);
		expect(setting("rulebookPdf"), "the world's rulebook").toBe(path);
		expect(isOwnCopy(), "the importer may replace its own copy").toBe(true);

		stage("the book lights");
		const book = await waitFor(() => sheet.element.querySelector(".spycraft-gm-toolkit__book:not(.is-unset)"), { message: "the lit book" });
		book.click();
		const reader = await openWindow(`${SYSTEM_ID}-rulebook`);
		const frame = find(reader, "iframe");
		expect(frame.getAttribute("src"), "the reader's frame").toContain("scripts/pdfjs/web/viewer.html?file=");
		expect(decodeURIComponent(frame.getAttribute("src")), "the reader's file").toContain(path);
		await waitFor(() => Number(frame.contentWindow?.PDFViewerApplication?.pagesCount) === 1, { message: "the PDF open in the viewer", timeout: 20_000 });

		stage("a new copy under the same name reloads the open reader");
		await new Promise((resolve) => { setTimeout(resolve, 5); });
		const again = await keepRulebook(blankPdf());
		expect(again, "a new version").not.toBe(path);
		await waitFor(() => decodeURIComponent(frame.getAttribute("src")).includes(again), { message: "the reader on the new copy" });

		stage("a file picked on the server isn't the importer's to replace");
		await setSetting("rulebookPdf", "books/mine.pdf");
		expect(isOwnCopy(), "the GC's own pick").toBe(false);
		await waitFor(() => decodeURIComponent(frame.getAttribute("src")).includes("books/mine.pdf"), { message: "the reader following the pick" });

		stage("forgetting the book closes the reader");
		await setSetting("rulebookPdf", "");
		await waitFor(() => !reader.rendered, { message: "the reader closed" });
	});

	it("the book's page references turn the reader to the page, two on", async () => {
		// Printed page 1 is the PDF's third.
		const { reader, frame, viewer } = await readBook(["Cover rules: see page 1.", "", ""]);
		const link = await waitFor(() => frame.contentDocument.querySelector(".textLayer .spycraft-page-link"), { message: "the page reference as a link" });
		expect(link.textContent, "the words linked").toBe("1");
		expect(link.dataset.page, "the PDF page it turns to").toBe("3");

		stage("a search highlighting its words keeps the link");
		viewer.eventBus.dispatch("find", { source: null, type: "", query: "see page", caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: false, matchDiacritics: false });
		const layer = frame.contentDocument.querySelector(".textLayer");
		await waitFor(() => layer.querySelector(".highlight"), { message: "the search's highlight" });
		const again = await waitFor(() => layer.querySelector(".spycraft-page-link"), { message: "the link after the search" });

		stage("follow it");
		again.click();
		await waitFor(() => viewer.page === 3, { message: "the reader on page 3" });
		await forgetBook(reader);
	});

	it("the index's page numbers turn the reader to the page, two on", async () => {
		// The index is read only in a PDF as long as the second printing.
		const pages = Array.from({ length: EXPECTED_PAGES }, () => "");
		pages[INDEX_PAGES.first - 1] = "Cover rules . . . . . . 1, 2";
		const { reader, frame, viewer } = await readBook(pages);
		viewer.page = INDEX_PAGES.first;
		const layer = `.page[data-page-number="${INDEX_PAGES.first}"] .textLayer`;
		const links = await waitFor(() => {
			const found = [...frame.contentDocument.querySelectorAll(`${layer} .spycraft-page-link`)];
			return found.length === 2 ? found : null;
		}, { message: "the index entry's page numbers as links", timeout: 20_000 });
		expect(links.map((link) => link.textContent), "the words linked").toEqual(["1", "2"]);

		stage("follow one");
		links[1].click();
		await waitFor(() => viewer.page === 4, { message: "the reader on page 4" });
		await forgetBook(reader);
	});
});
