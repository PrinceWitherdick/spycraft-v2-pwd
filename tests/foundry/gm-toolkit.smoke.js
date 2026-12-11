/**
 * The GM Toolkit (module/actions/gm-toolkit.js, module/sheets/GmToolkitSheet.js): one per world and
 * the GM's character, its banner and pages, its Settings page writing real settings, and the grey book
 * that opens the world's copy of the rulebook or, with none, the setup that points at one. Also its
 * macro in the GC's first hotbar slot (module/actions/toolkit-macro.js).
 */
import { activeAgents, missionThreatLevel } from "../../module/actions/action-dice.js";
import { conflictAction, getConflict } from "../../module/actions/conflict.js";
import { ASSIGNED_FLAG, GM_TOOLKIT_TYPE, assignGmToolkit, theGmToolkit } from "../../module/actions/gm-toolkit.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { TOOLKIT_MACRO_FLAG, TOOLKIT_SLOT } from "../../module/actions/toolkit-macro.js";
import { isOwnCopy, keepRulebook } from "../../module/rulebook/store.js";
import { EXPECTED_PAGES } from "../../module/rules/book-text.js";
import { CONFLICT_KEYS } from "../../module/rules/conflicts.js";
import { INDEX_PAGES } from "../../module/rules/rulebook.js";
import { offersSetting } from "../../module/rules/settings-tab.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
import { change, click, find, loc, named, openGameControl, openWindow, pause, releaseTargets, setSetting, setSides, setting } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";
import { deletionUpdate } from "../../module/foundry-compat.js";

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

/** The Dramatic Conflicts tracker, once it's drawn on a conflict. */
const trackerOn = (id) => waitFor(() => {
	const app = ConflictTracker.instance;
	return app?.rendered && app.element?.isConnected && app.selected === id ? app : null;
}, { message: "the tracker on the conflict" });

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
	// The book's diagrams (module/importer/book-art.js): none listed with no import and no rulebook; the imported ones
	// (stand-ins) in the book's order, each opening the viewer; and with a kept rulebook every one, at its page.
	it("lists the book's diagrams it can show, and no section when it can show none", async () => {
		const { setBookArtForTests } = await import("../../module/importer/book-art.js");
		const { forgetBookText } = await import("../../module/importer/book-text.js");
		const { DIAGRAM_KEYS } = await import("../../module/rules/book-art.js");
		const { SYSTEM_PATH } = await import("../../module/system-id.js");
		const art = `${SYSTEM_PATH}/assets/icons/macros/test-only.svg`;
		const before = setting("rulebookPdf");
		const listed = async (sheet) => {
			await sheet.render();
			await waitFor(() => sheet.rendered && sheet.element.querySelector(".spycraft-gm-toolkit__conflicts"), { message: "the toolkit drawn" });
			return [...sheet.element.querySelectorAll(".spycraft-gm-toolkit__diagrams [data-book-art]")].map((button) => button.dataset.bookArt);
		};
		const { ImagePopout } = foundry.applications.apps;
		const viewers = () => [...foundry.applications.instances.values()].filter((app) => app instanceof ImagePopout && app.rendered);
		try {
			await setSetting("rulebookPdf", "");
			forgetBookText();
			const sheet = await openGameControl("conflicts");
			expect(await listed(sheet), "nothing to show").toEqual([]);
			expect(sheet.element.querySelector(".spycraft-gm-toolkit__diagrams"), "no section").toBeNull();
			await setBookArtForTests({ "diagram.size": art, "diagram.blast": art });
			expect(await listed(sheet), "the imported diagrams, in the book's order").toEqual(["diagram.blast", "diagram.size"]);
			expect(sheet.element.querySelector("[data-book-art='diagram.blast']").textContent.trim()).toBe(loc("spycraft.bookArt.diagrams.blast"));
			await click(sheet, "[data-book-art='diagram.blast']");
			const viewer = await waitFor(() => viewers()[0], { message: "the diagram's viewer" });
			expect(viewer.options.src).toBe(art);
			await viewer.close({ animate: false });
			forgetBookText();
			await setSetting("rulebookPdf", "smoke-no-such-book.pdf");
			expect(await listed(sheet), "every diagram, at its page in the rulebook").toEqual([...DIAGRAM_KEYS]);
			await sheet.close();
		} finally {
			await setSetting("rulebookPdf", before ?? "");
			forgetBookText();
		}
	});

	it("is the macro in the GC's first hotbar slot, which opens it", async () => {
		const macro = game.macros.find((entry) => entry.getFlag(SYSTEM_ID, TOOLKIT_MACRO_FLAG));
		expect(Boolean(macro), "Game Control macro").toBe(true);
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
		const forget = { character: null, ...deletionUpdate(`flags.${SYSTEM_ID}.${ASSIGNED_FLAG}`) };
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
		// The system's own window: its rows, and no toolkit row while the world has one.
		let rows = null;
		let classes = null;
		answerDialog((dialog, element) => {
			rows = [...element.querySelectorAll("input[type=radio][name=option]")].map((input) => input.value);
			classes = [...element.classList];
			element.querySelector("input[name=option][value=npc]").checked = true;
			return "ok";
		});
		answerDialog((_dialog, element) => {
			element.querySelector("input[name=name]").value = "Smoke chooser NPC";
			return "ok";
		});
		const made = await Actor.implementation.createDialog({ folder: null });
		expect(rows, "the rows offered").toEqual(["agent", "agentBlank", "agentPremade", "npc", "vehicle", "organization"]);
		for (const name of ["dialog", "spycraft", "spycraft-dialog"]) expect(classes, "the window's classes").toContain(name);
		expect(made?.type, "an NPC made from its row").toBe("npc");
		expect(made?.name).toBe("Smoke chooser NPC");
		await made.sheet?.close({ animate: false });
		await made.delete();

		// A call naming its types keeps core's form, still without a second toolkit.
		let types = null;
		answerDialog((_dialog, element) => {
			types = [...element.querySelectorAll("select[name=type] option")].map((option) => option.value);
		});
		const core = await Actor.implementation.createDialog({}, {}, { types: ["agent", "npc", GM_TOOLKIT_TYPE] });
		await core?.sheet?.close({ animate: false });
		await core?.delete();
		expect(types, "the types offered").toContain("agent");
		expect(types, "the types offered").not.toContain(GM_TOOLKIT_TYPE);
	});

	it("its Agents page awards each agent's Crossroads Title", async () => {
		const agent = await makeActor("agent", { name: "Smoke crossroads agent" });
		const sheet = await openGameControl("agents");
		const page = find(sheet, ".tab[data-tab=agents]");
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
		const sheet = await openGameControl("agents");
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

	it("its Action dice page lists every place dice are kept, and keeps up", async () => {
		const gcBefore = setting("gcActionDice");
		await setSetting("gcActionDice", 7);
		const agent = await makeActor("agent", { name: "Smoke dice agent" });
		await agent.update({
			"system.actionDice.value": 4,
			"system.actionDice.awarded": 2,
			"system.actionDice.fleeting": [{ count: 1, lasts: "scene", source: "Adrenaline Junkie" }],
			"system.actionDice.extra": [{ id: "smokeBait", die: 4, count: 1, lasts: "scene", source: "Bait and Switch", item: "" }]
		});
		const organization = await makeActor("organization", { name: "Smoke dice organization" });
		const npc = await makeActor("npc", { name: "Smoke dice NPC" });
		await npc.update({ "system.organization": { id: organization.id, leader: false, goalDice: [{ goal: "greed", count: 2 }] } });
		const sheet = await openGameControl();
		sheet.changeTab("dice", "primary", { force: true });
		const page = await waitFor(() => sheet.element.querySelector(".tab[data-tab=dice].active"), { message: "the Action dice page" });
		expectClean(page, "the Action dice page");

		stage("the GC's dice, with the NPCs' goal dice");
		const gcRow = find(sheet, "[data-holder=gc]");
		expect(gcRow.textContent, "the GC's pool").toContain("7");
		expect(find(sheet, `[data-npc-id="${npc.id}"]`).textContent, "the NPC's goal dice").toContain("2 Greed");
		expect(find(sheet, "[data-total=gc]").textContent, "the GC's total, pool and NPCs' goal dice").toContain("9");

		stage("the agent's dice, store by store");
		const cell = (store) => find(sheet, `[data-holder="${agent.id}"] [data-store=${store}]`).textContent;
		expect(cell("pool"), "the pool").toContain(`4 d${agent.system.actionDice.die}`);
		expect(cell("pool"), "the fleeting dice").toContain("1 of them go at the end of this scene");
		expect(cell("held"), "the bonus dice").toContain("Bait and Switch");
		expect(cell("total"), "pool and bonus dice").toContain("5");
		expect(sheet.element.querySelector("[data-store-kind]"), "no list of where dice are kept").toBeNull();
		for (const key of ["heldHint", "goalHint"]) {
			const hint = game.i18n.localize(`spycraft.gmToolkit.dice.${key}`);
			expect([...page.querySelectorAll("thead [data-tooltip]")].some((el) => el.dataset.tooltip === hint), `the ${key} on its header`).toBe(true);
		}

		stage("it keeps up with the GC's dice and an agent's");
		await setSetting("gcActionDice", 3);
		await waitFor(() => sheet.element.querySelector("[data-holder=gc]")?.textContent.includes("3 dice"), { message: "the GC's new pool" });
		await agent.update({ "system.actionDice.value": 6 });
		await waitFor(() => sheet.element.querySelector(`[data-holder="${agent.id}"] [data-store=pool]`)?.textContent.includes("6 d"), { message: "the agent's new pool" });

		stage("the page's controls run the GC's pool and the agent's (once the Action Dice window's)");
		for (const selector of ["[data-action=adjustGcDice][data-change='1']", "[data-action=adjustGcDice][data-change='-1']", "[data-action=gcHint]",
			"[data-action=rollGcDie]", "[data-action=startSession]", "select[data-gc-die]"]) find(page, selector);
		await click(sheet, "[data-action=adjustGcDice][data-change='1']");
		await waitFor(() => setting("gcActionDice") === 4, { message: "the GC's +1" });
		await click(sheet, `[data-holder="${agent.id}"] [data-action=adjustAgentDice][data-change='1']`);
		await waitFor(() => agent.system.actionDice.value === 7, { message: "the agent's +1" });
		await click(sheet, `[data-holder="${agent.id}"] [data-action=adjustAgentDice][data-change='-1']`);
		await waitFor(() => agent.system.actionDice.value === 6, { message: "the agent's −1" });
		expect(sheet.element.querySelector(`[data-holder="${agent.id}"] [data-action=awardDie]`), "the agent's award button").toBeTruthy();
		// The die size picked stays through the page's redraws.
		const sizes = [...sheet.element.querySelectorAll("select[data-gc-die] option")].map((option) => option.value);
		change(find(sheet, "select[data-gc-die]"), sizes.at(-1));
		await setSetting("gcActionDice", 5);
		await waitFor(() => sheet.element.querySelector("[data-holder=gc]")?.textContent.includes("5 dice"), { message: "the page redrawn" });
		expect(find(sheet, "select[data-gc-die]").value, "the die size kept").toBe(sizes.at(-1));

		// The sheet is kept between tests, so it's left on its first page as it opens.
		sheet.changeTab("agents", "primary", { force: true });
		await sheet.close({ animate: false });
		await Promise.all([agent.delete(), npc.delete(), organization.delete()]);
		await setSetting("gcActionDice", gcBefore);
	});

	// Table 7.5 (p425): the GC moves the team's default by up to 2, seeing what each move changes before it applies.
	it("its Threat Level steps through Table 7.5, showing what a step changes first", async () => {
		const npc = await makeActor("npc", { name: "Smoke threat NPC" });
		const team = missionThreatLevel(activeAgents()).default;
		const sheet = await openGameControl();
		const panel = () => sheet.element.querySelector(".spycraft-gm-toolkit__threat");
		const step = (adjustment) => find(sheet, `[data-action=adjustThreat][data-adjustment="${adjustment}"]`);
		const button = () => find(sheet, ".spycraft-gm-toolkit__threat-button");
		const isOpen = () => panel().matches(":popover-open");
		const label = loc("spycraft.threat.toolkit.label", { level: team });

		stage("the banner's button drops the panel under it, from any page");
		sheet.changeTab("dice", "primary", { force: true });
		expect(button().textContent.trim(), "the button's words").toBe(label);
		expect(isOpen(), "shut to begin with").toBe(false);
		button().click();
		await waitFor(() => isOpen() && panel().getBoundingClientRect().top >= button().getBoundingClientRect().bottom, { message: "the panel under its button" });
		expect(Math.abs(panel().getBoundingClientRect().right - button().getBoundingClientRect().right), "their right edges in line").toBeLessThanOrEqual(1);
		expectClean(panel(), "the Threat Level panel");

		stage("Escape shuts the panel and leaves the toolkit open");
		button().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
		await waitFor(() => !isOpen(), { message: "the panel shut" });
		await pause(200);
		expect(sheet.rendered, "the toolkit still open").toBe(true);

		stage("a redraw of the banner leaves an open panel open");
		button().click();
		await waitFor(isOpen, { message: "the panel open" });
		const opened = panel();
		await sheet.render({ parts: ["header"] });
		expect(panel() !== opened && isOpen(), "the new banner's panel open").toBe(true);

		stage("the five steps, the default pressed");
		expect(step(0).getAttribute("aria-pressed"), "the default step").toBe("true");
		expect(panel().textContent, "the level").toContain(`TL ${team}`);
		// No step may take the level below 1.
		for (const adjustment of [-2, -1]) expect(step(adjustment).disabled, `step ${adjustment}`).toBe(team + adjustment < 1);

		stage("turned down, nothing changes");
		let shown = "";
		answerDialog((_dialog, element) => {
			shown = element.textContent;
			return "no";
		});
		await click(sheet, "[data-action=adjustThreat][data-adjustment=\"1\"]");
		await waitFor(() => shown, { message: "the confirm dialog" });
		expect(isOpen(), "the panel made way for the dialog").toBe(false);
		expect(shown, "the dialog's Table 7.5 rows").toContain("Mission Reputation reward (Table 7.5)");
		expect(shown, "the dialog's NPC line").toContain(`are built at ${team + 1}`);
		await pause(200);
		expect(setting("threatAdjustment"), "the adjustment after Cancel").toBe(0);

		stage("applied, it's stored as the step, posted, and the NPC is rebuilt");
		answerDialog(() => "yes");
		await click(sheet, "[data-action=adjustThreat][data-adjustment=\"1\"]");
		await waitFor(() => setting("threatAdjustment") === 1, { message: "the adjustment stored" });
		expect(missionThreatLevel(activeAgents()).value, "the Threat Level").toBe(team + 1);
		await waitFor(() => game.messages.contents.at(-1)?.content.includes("spycraft-threat-card"), { message: "the threat card" });
		await waitFor(() => npc.system.threatLevels.used === team + 1, { message: "the NPC rebuilt at the new level" });
		await waitFor(() => step(1).getAttribute("aria-pressed") === "true", { message: "the +1 step pressed" });
		expect(panel().textContent, "Table 7.5's reward").toContain("+1 Reputation");
		expect(button().textContent.trim(), "the button names the step").toBe(loc("spycraft.threat.toolkit.labelShifted", { level: team + 1, shift: "+1" }));

		stage("a level fixed by a macro is cleared by a step");
		await setSetting("threatLevel", 9);
		await waitFor(() => panel()?.querySelector(".spycraft-hint--bad"), { message: "the fixed-level hint" });
		expect(button().classList.contains("spycraft-tag--bad"), "the button warns of it").toBe(true);
		expect(button().textContent.trim(), "with no step").toBe(loc("spycraft.threat.toolkit.label", { level: 9 }));
		answerDialog(() => "yes");
		await click(sheet, "[data-action=adjustThreat][data-adjustment=\"1\"]");
		await waitFor(() => setting("threatLevel") === 0, { message: "the fixed level cleared" });
		expect(missionThreatLevel(activeAgents()).value, "the Threat Level after").toBe(team + 1);

		sheet.changeTab("agents", "primary", { force: true });
		await sheet.close({ animate: false });
		await npc.delete();
	});

	// M166: the Conflicts page's Dramatic Conflicts panel starts a conflict by its type and lists the running ones.
	it("its Dramatic Conflicts panel starts a chase and keeps up", async () => {
		releaseTargets();
		canvas.tokens?.releaseAll();
		const hunter = await makeActor("agent", { name: "Smoke toolkit hunter" });
		const quarry = await makeActor("agent", { name: "Smoke toolkit quarry" });
		const sheet = await openGameControl("conflicts");
		const panel = () => sheet.element.querySelector(".spycraft-gm-toolkit__conflicts");
		const row = () => panel()?.querySelector("[data-conflict-id]");
		const before = theGmToolkit().toObject();
		expectClean(panel(), "the Dramatic Conflicts panel");

		stage("Create Dramatic Conflict and no types of its own, and none running");
		expect(panel().querySelectorAll("[data-action=createConflict]").length, "one Create Dramatic Conflict").toBe(1);
		expect(panel().querySelector("[data-type], [data-conflict-type]"), "no type on the page").toBeNull();
		expect(panel().querySelector(".spycraft-placeholder")?.textContent, "the placeholder").toContain(loc("spycraft.conflict.none"));

		stage("closing the types' window starts nothing");
		let shut = false;
		answerDialog((dialog) => {
			dialog.close();
			shut = true;
			return new Promise(() => {});
		});
		const dialogs = () => [...foundry.applications.instances.values()].filter((app) => app.options.classes?.includes("spycraft-conflict-picker") || app.title === loc("spycraft.conflict.newTitle"));
		await click(sheet, "[data-action=createConflict]");
		await waitFor(() => shut && !dialogs().length, { message: "the window closed" });
		await pause(200);
		expect(dialogs().length, "no dialog left").toBe(0);

		stage("Create Dramatic Conflict asks the type, a card each, and Chase opens the dialog on a chase");
		let cards = [];
		let pickerTitle = "";
		answerDialog((dialog, element) => {
			pickerTitle = dialog.title;
			cards = [...element.querySelectorAll("[data-conflict-type]")].map((card) => [card.dataset.conflictType, card.textContent.trim()]);
			element.querySelector("[data-conflict-type=chase]").click();
			return new Promise(() => {});
		});
		let type = "";
		answerDialog((_dialog, element) => {
			type = element.querySelector("[name=type]").value;
			element.querySelector("[name=name]").value = "Smoke toolkit chase";
			setSides(element, { [hunter.name]: "predator", [quarry.name]: "prey" });
		});
		await click(sheet, "[data-action=createConflict]");
		const conflict = await named("Smoke toolkit chase");
		expect(pickerTitle, "the types' window").toBe(loc("spycraft.conflict.pickTitle"));
		expect(cards, "a card per type, in order, each named").toEqual(CONFLICT_KEYS.map((key) => [key, loc(`spycraft.conflict.types.${key}`)]));
		expect(type, "the type the dialog opened on").toBe("chase");
		expect(conflict.type).toBe("chase");
		expect(conflict.sides.a.roller, "the Predator").toBe(hunter.uuid);
		expect(conflict.sides.b.roller, "the Prey").toBe(quarry.uuid);
		const tracker = await trackerOn(conflict.id);

		stage("the panel lists it without being reopened");
		await waitFor(() => row()?.dataset.conflictId === conflict.id, { message: "the chase's row" });
		for (const words of ["Smoke toolkit chase", hunter.name, quarry.name, loc("spycraft.conflict.roundOf", { round: conflict.round })]) {
			expect(row().textContent, words).toContain(words);
		}
		expect(panel().querySelector(".spycraft-placeholder"), "the placeholder gone").toBeNull();
		expectClean(panel(), "the panel with a conflict");

		stage("the row opens the tracker on it");
		await tracker.close({ animate: false });
		await click(sheet, `[data-action=showConflict][data-conflict-id="${conflict.id}"]`);
		await trackerOn(conflict.id);

		stage("a pick, which the panel doesn't show, doesn't redraw it");
		const drawn = panel();
		await conflictAction("pick", { id: conflict.id, side: "a", strategy: "buyTime" });
		await pause(300);
		expect(panel(), "the same panel").toBe(drawn);

		stage("the knight opens the tracker");
		await ConflictTracker.instance.close({ animate: false });
		await click(sheet, "[data-action=openConflicts]");
		await waitFor(() => ConflictTracker.instance?.rendered, { message: "the tracker" });

		stage("ended, it leaves the panel");
		await conflictAction("end", { id: conflict.id, winner: "none" });
		await waitFor(() => !row() && panel()?.querySelector(".spycraft-placeholder"), { message: "the placeholder back" });
		expect(theGmToolkit().toObject().system, "nothing written to the toolkit").toEqual(before.system);

		await conflictAction("delete", { id: conflict.id });
		await waitFor(() => !getConflict(conflict.id), { message: "the chase deleted" });
		await ConflictTracker.instance?.close({ animate: false });
		await sheet.close({ animate: false });
		await Promise.all([hunter.delete(), quarry.delete()]);
	});

	it("its Campaign page shows the setup and the season's qualities, keeps up, and opens the qualities", async () => {
		const { CampaignQualitiesApp } = await import("../../module/apps/CampaignQualitiesApp.js");
		const before = { setup: setting("campaignSetup"), campaign: setting("campaign"), level: setting("startingLevel") };
		const sheet = await openGameControl("campaign");
		const panel = () => sheet.element.querySelector(".spycraft-gm-toolkit__campaign");
		try {
			await setSetting("campaignSetup", { done: true, organization: "", campaign: "" });
			await setSetting("campaign", { qualities: [], year: null });
			await waitFor(() => panel()?.querySelector(".spycraft-placeholder"), { message: "no qualities" });
			expectClean(panel(), "the Campaign panel");
			expect(panel().querySelector(".spycraft-placeholder").textContent, "the placeholder").toContain(loc("spycraft.gmToolkit.campaign.noQualities"));
			const field = (name) => panel().querySelector(`[data-campaign-name=${name}]`);
			expect([field("organization").value, field("campaign").value], "the blank names").toEqual(["", ""]);
			expect(field("organization").placeholder, "the Organization's prompt").toBe(loc("spycraft.campaignSetup.organizationPlaceholder"));

			stage("the setup and qualities changed elsewhere");
			await setSetting("campaignSetup", { done: true, organization: "The Bureau", campaign: "Operation Panel" });
			await setSetting("startingLevel", 3);
			await setSetting("campaign", { qualities: ["routine", "gritty"], year: null });
			await waitFor(() => panel()?.querySelector("[data-campaign-name=campaign]").value === "Operation Panel" && panel().querySelectorAll("[data-quality]").length === 2, { message: "the panel redrawn" });
			const values = ["[data-campaign-name=organization]", "[data-campaign-name=campaign]", "[data-setting=startingLevel]"].map((selector) => panel().querySelector(selector).value);
			expect(values, "the names and level").toEqual(["The Bureau", "Operation Panel", "3"]);
			const tags = [...panel().querySelectorAll("[data-quality]")];
			expect(tags.map((tag) => tag.dataset.quality).sort(), "the qualities").toEqual(["gritty", "routine"]);
			expect(tags.every((tag) => tag.dataset.tooltip.length > 10), "each with its rule").toBe(true);
			expectClean(panel(), "the Campaign panel, filled");

			stage("the button opens the qualities");
			await click(sheet, "[data-action=openQualities]");
			const app = await waitFor(() => CampaignQualitiesApp.instance?.rendered && CampaignQualitiesApp.instance, { message: "the qualities window" });
			await app.close({ animate: false });
		} finally {
			await setSetting("campaignSetup", before.setup);
			await setSetting("campaign", before.campaign);
			await setSetting("startingLevel", before.level);
			await CampaignQualitiesApp.instance?.close({ animate: false });
			sheet.changeTab("agents", "primary", { force: true });
			await sheet.close({ animate: false });
		}
	});

	it("a page out of sight catches up when the GC turns to it", async () => {
		const agent = await makeActor("agent", { name: "Smoke toolkit stale agent" });
		const sheet = await openGameControl("campaign");
		const name = () => sheet.element.querySelector(`[data-agent-id="${agent.id}"] .spycraft-gm-toolkit__agent-name`)?.textContent ?? "";
		expect(name(), "drawn as it opened").toContain("stale agent");
		const drawn = find(sheet, ".tab[data-tab=agents]");
		await agent.update({ name: "Smoke toolkit fresh agent" });
		await pause(250);
		expect(find(sheet, ".tab[data-tab=agents]"), "not drawn again out of sight").toBe(drawn);
		sheet.changeTab("agents", "primary");
		await waitFor(() => name().includes("fresh agent"), { message: "the page caught up" });
		await sheet.close({ animate: false });
		await agent.delete();
	});

	it("opens on the Agents page, with a clean banner and Settings page", async () => {
		const sheet = await openGameControl("agents");
		expect(sheet.element.classList.contains("spycraft-gm-toolkit"), "the toolkit's class").toBe(true);
		expect([...sheet.element.querySelectorAll("nav.spycraft-tab-rail [data-tab]")].map((tab) => tab.dataset.tab)).toEqual(["agents", "conflicts", "dice", "mission", "intel", "campaign", "settings"]);
		expect(sheet.constructor.TABS.primary.initial, "the page it opens on first").toBe("agents");
		expect(find(sheet, ".tab[data-tab=agents]").classList.contains("active"), "the Agents page shown").toBe(true);
		expectClean(find(sheet, ".spycraft-gm-toolkit__header"), "the toolkit's banner");

		stage("settings page");
		sheet.changeTab("settings", "primary", { force: true });
		const page = await waitFor(() => sheet.element.querySelector(".tab[data-tab=settings].active"), { message: "the Settings page" });
		expectClean(page, "the Settings page");
		for (const key of ["initiativeMode", "startingLevel", "agentSheet", "restoreOpenSheets"]) find(page, `[data-setting="${key}"]`);
		for (const menu of ["campaignMenu", "rulebookMenu", "importerMenu"]) find(page, `[data-menu="${menu}"]`);
	});

	it("the Settings page's search hides what doesn't match, in place", async () => {
		const sheet = await openGameControl();
		sheet.changeTab("settings", "primary", { force: true });
		const page = await waitFor(() => sheet.element.querySelector(".tab[data-tab=settings].active"), { message: "the Settings page" });
		const search = find(page, "input[data-settings-search]");
		const row = (key) => (key.endsWith("Menu") ? find(page, `[data-menu="${key}"]`) : find(page, `[data-setting="${key}"]`)).closest("[data-settings-row]");
		const before = theGmToolkit().toObject();
		const type = (text) => {
			search.focus();
			search.value = text;
			search.dispatchEvent(new Event("input", { bubbles: true }));
			search.dispatchEvent(new Event("change", { bubbles: true }));
		};

		type(game.i18n.localize("spycraft.settings.initiativeMode.name").toUpperCase());
		expect(row("initiativeMode").hidden, "the Initiative row").toBe(false);
		expect(row("npcAmmo").hidden, "the NPC ammo row").toBe(true);
		expect(find(page, "[data-settings-group=rulebook]").hidden, "the rulebook group, with nothing matching").toBe(true);
		expect(find(page, ".spycraft-settings__none").hidden, "the no-match line").toBe(true);
		expect(document.activeElement, "focus in the box").toBe(search);

		stage("a redraw keeps the search");
		await sheet.render();
		const again = find(sheet.element, "input[data-settings-search]");
		expect(again.value).toBe(search.value);
		expect(find(sheet.element, `[data-setting="npcAmmo"]`).closest("[data-settings-row]").hidden, "the NPC ammo row after a redraw").toBe(true);

		stage("nothing matches, then cleared");
		const now = sheet.element.querySelector(".tab[data-tab=settings]");
		const box = find(now, "input[data-settings-search]");
		box.value = "zzqx nothing";
		box.dispatchEvent(new Event("input", { bubbles: true }));
		expect(find(now, ".spycraft-settings__none").hidden, "the no-match line").toBe(false);
		box.value = "";
		box.dispatchEvent(new Event("input", { bubbles: true }));
		expect([...now.querySelectorAll("[data-settings-row]")].filter((entry) => entry.hidden), "rows hidden once cleared").toEqual([]);
		expect(theGmToolkit().toObject().system, "nothing written to the toolkit").toEqual(before.system);
		await sheet.close({ animate: false });
	});

	it("offers every setting Foundry's settings window shows", () => {
		const shown = [...game.settings.settings.values()].filter((config) => config.namespace === SYSTEM_ID && config.config);
		expect(shown.length > 30, "the system's shown settings").toBe(true);
		const missing = shown.map((config) => config.key).filter((key) => !offersSetting(key, true));
		expect(missing, "settings missing from the Settings page").toEqual([]);
	});

	it("the Settings page writes the setting and nothing on the actor", async () => {
		const sheet = await openGameControl();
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

	it("the Settings page's sections, and an entry under another dimmed while it's idle", async () => {
		const sheet = await openGameControl();
		sheet.changeTab("settings", "primary", { force: true });
		const page = () => sheet.element.querySelector(".tab[data-tab=settings]");
		await waitFor(() => page()?.classList.contains("active"), { message: "the Settings page" });
		const row = (key) => find(page(), `[data-setting="${key}"]`).closest("[data-settings-row]");
		const before = setting("movementDial");
		try {
			stage("sections under subheadings, the map's names without their prefix");
			expect(page().querySelectorAll("[data-settings-group=map] .spycraft-settings__subhead").length, "the map's sections").toBe(4);
			expect(page().querySelectorAll("[data-settings-group=rulebook] .spycraft-settings__subhead").length, "a one-section group's subheadings").toBe(0);
			expect(find(row("mapReadingSight"), "label").textContent.trim(), "the map's prefix gone").toBe("Who sees whom");
			expect(row("offTurnMovesFree").dataset.settingsUnder).toBe("movementDial");
			expect(find(page(), "[data-menu=animationResetMenu]").closest("[data-settings-row]").dataset.settingsUnder).toBe("animateOn");

			stage("the movement dial off leaves off-turn moves idle, and on again not");
			change(find(page(), '[data-setting="movementDial"]'), "off");
			await waitFor(() => row("offTurnMovesFree").classList.contains("is-idle"), { message: "off-turn moves dimmed" });
			await setSetting("movementDial", "warn");
			await waitFor(() => !row("offTurnMovesFree").classList.contains("is-idle"), { message: "off-turn moves back, from a change elsewhere" });

			stage("a search for the entry keeps the row it's under");
			const search = find(page(), "input[data-settings-search]");
			search.value = game.i18n.localize("spycraft.bookends.settings.offTurnMovesFree.name");
			search.dispatchEvent(new Event("input", { bubbles: true }));
			expect(row("offTurnMovesFree").hidden, "the entry").toBe(false);
			expect(row("movementDial").hidden, "the dial it's under").toBe(false);
			expect(row("budgetDial").hidden, "another dial").toBe(true);
			expect(find(page(), "[data-settings-section=turns]").hidden, "a section with nothing shown").toBe(true);
			search.value = "";
			search.dispatchEvent(new Event("input", { bubbles: true }));
		} finally {
			await setSetting("movementDial", before);
		}
	});

	it("with no copy of the book, the grey book opens the setup", async () => {
		await setSetting("rulebookPdf", "");
		const sheet = await openGameControl();
		const book = await waitFor(() => sheet.element.querySelector(".spycraft-gm-toolkit__book.is-unset"), { message: "the dimmed book" });
		book.click();
		const setup = await openWindow(`${SYSTEM_ID}-rulebook-setup`);
		expectClean(setup.element, "the rulebook setup");
	});

	it("a kept copy lights the book, which opens it in the reader", async () => {
		const sheet = await openGameControl();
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

	// The Campaign Qualities window's page numbers: plain words with no kept book, links that open the reader at the
	// description's page with one, and a press on one leaves its cell's tick alone.
	it("the campaign qualities' page numbers open the reader at the page", async () => {
		const page = (app) => app.element.querySelector("input[data-quality=bleak]").closest("label").querySelector(".spycraft-campaign__page-ref");
		await game.system.api.openCampaign();
		let app = await openWindow(`${SYSTEM_ID}-campaign-qualities`);
		expect(page(app).tagName, "the page with no kept book").toBe("SPAN");
		await app.close({ animate: false });

		await keepRulebook(blankPdf(Array.from({ length: 410 }, () => "")));
		await game.system.api.openCampaign();
		app = await openWindow(`${SYSTEM_ID}-campaign-qualities`);
		const link = page(app);
		expect(link.tagName, "the page with a kept book").toBe("BUTTON");
		const tick = app.element.querySelector("input[data-quality=bleak]");
		const before = tick.checked;
		link.click();
		const reader = await openWindow(`${SYSTEM_ID}-rulebook`);
		const viewer = await waitFor(() => {
			const viewerApp = find(reader, "iframe").contentWindow?.PDFViewerApplication;
			return Number(viewerApp?.pagesCount) === 410 && viewerApp.isInitialViewSet ? viewerApp : null;
		}, { message: "the PDF open in the viewer", timeout: 20_000 });
		await waitFor(() => viewer.page === Number(link.dataset.page), { message: `the reader on page ${link.dataset.page}` });
		expect(tick.checked, "the cell's tick, untouched").toBe(before);
		await app.close({ animate: false });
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
