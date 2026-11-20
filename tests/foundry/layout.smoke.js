/**
 * The layout audit (layout-audit.js) over the system's windows: words sit on the middle of their chips, ticks,
 * icons and rows. Each window is drawn with real content, and a finding names the piece and how far off it is.
 * CLAUDE.md asks for a window to be added here when its layout is added or restyled.
 */
import { answerDialog, describe, expect, importFromPack, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { BUILDING, builderWindow, change, click, openTab, openWindow, redraw } from "./helpers.js";
import { auditLayout } from "./layout-audit.js";
import { windowId } from "../../module/apps/AgentBuilder.js";
import { CatalogBrowser } from "../../module/apps/CatalogBrowser.js";
import { CREATION_STEPS } from "../../module/rules/creation.js";
import { anotherButton } from "../../module/rules/gear-picker.js";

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


/** A readable list of findings, for the failure message. */
const listed = (findings) => findings.map(({ kind, path, text, off }) => `${kind} ${off > 0 ? "+" : ""}${off}px "${text}" (${path})`).join("\n");

describe("layout", () => {
	it("the agent builder's steps", async () => {
		const { builder, goTo } = await filledBuilder();
		const findings = [];
		const measured = new Map();
		for (const step of CREATION_STEPS) {
			await goTo(step);
			findings.push(...auditLayout(builder.element).map((finding) => ({ ...finding, path: `${step}: ${finding.path}` })));
			for (const { kind } of auditLayout(builder.element, { all: true })) measured.set(kind, (measured.get(kind) ?? 0) + 1);
		}
		expect(findings, listed(findings)).toEqual([]);
		// A pass means something: the proficiency grid's ticks and their rows were measured, not skipped.
		expect(measured.get("tick") ?? 0, "ticks measured").toBeGreaterThan(30);
		expect(measured.get("line") ?? 0, "rows measured").toBeGreaterThan(10);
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
			findings.push(...auditLayout(picker.element).map((finding) => ({ ...finding, path: `${tab}: ${finding.path}` })));
			for (const { kind } of auditLayout(picker.element, { all: true })) measured.set(kind, (measured.get(kind) ?? 0) + 1);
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
					findings.push(...auditLayout(sheet.element).map((finding) => ({ ...finding, path: `${name} ${id ?? ""}: ${finding.path}` })));
					measured += auditLayout(sheet.element, { all: true }).length;
				}
				await sheet.close({ animate: false });
			}
			expect(findings, listed(findings)).toEqual([]);
			expect(measured, "pieces measured").toBeGreaterThan(20);
		}, BUILDING);
	}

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
		const findings = auditLayout(app.element).map((finding) => ({ ...finding, path: `intel phase: ${finding.path}` }));
		const measured = new Map();
		for (const { kind } of auditLayout(app.element, { all: true })) measured.set(kind, (measured.get(kind) ?? 0) + 1);
		await game.system.api.openLedger();
		const ledger = await waitFor(() => foundry.applications.instances.get(`${game.system.id}-mission-ledger`)?.rendered
			&& foundry.applications.instances.get(`${game.system.id}-mission-ledger`), { message: "the mission ledger" });
		const section = ledger.element.querySelector("[data-bundle-drop]");
		findings.push(...auditLayout(section).map((finding) => ({ ...finding, path: `ledger bundle: ${finding.path}` })));
		const ledgerMeasured = auditLayout(section, { all: true }).length;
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
			findings.push(...auditLayout(element).map((finding) => ({ ...finding, path: `${where}: ${finding.path}` })));
			for (const { kind } of auditLayout(element, { all: true })) measured.set(kind, (measured.get(kind) ?? 0) + 1);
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

	// The GC Toolkit's pages, with a premade agent holding dice in every place an agent keeps them, so the Agents
	// panel's cards and the Action dice page's totals, notes and lists are drawn. The Intel files page has a drawer of
	// three briefings: one not sent, one sent and read by the player, and one marked shown by hand, with a folder open.
	it("the GC Toolkit's pages", async () => {
		const { setBriefingShown, transmitBriefing } = await import("../../module/actions/briefing.js");
		const { asPlayer } = await import("./player.js");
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
			"system.actionDice.value": 3,
			"system.actionDice.fleeting": [{ count: 1, lasts: "combat", source: "Hot-Blooded" }],
			"system.actionDice.extra": [{ id: "layoutBait", die: 4, count: 1, lasts: "scene", source: "Bait and Switch", item: "" }]
		});
		const sheet = await game.system.api.openGmToolkit();
		await waitFor(() => sheet?.rendered && sheet.element?.querySelector(`[data-agent-id="${agent.id}"]`), { message: "the toolkit with the agent" });
		const findings = [];
		let measured = 0;
		const intel = new Map();
		for (const { id } of sheet.constructor.TABS.primary.tabs) {
			await openTab(sheet, id);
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
			findings.push(...auditLayout(sheet.element).map((finding) => ({ ...finding, path: `${id}: ${finding.path}` })));
			measured += auditLayout(sheet.element, { all: true }).length;
		}
		await sheet.close({ animate: false });
		await agent.delete();
		await folder.delete({ deleteSubfolders: true, deleteContents: true });
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "pieces measured").toBeGreaterThan(10);
		// The cabinet's chips (filters, the drawer's label and count, the folders' tabs, the receipts), its Shown ticks
		// and its rows of an icon or a light beside words were measured, not skipped.
		expect(intel.get("chip") ?? 0, "the cabinet's chips").toBeGreaterThan(8);
		expect(intel.get("tick") ?? 0, "the Shown ticks").toBeGreaterThan(2);
		expect(intel.get("row") ?? 0, "the cabinet's icon rows").toBeGreaterThan(3);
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
			findings.push(...auditLayout(root).map((finding) => ({ ...finding, path: `${where}: ${finding.path}` })));
			for (const { kind } of auditLayout(root, { all: true })) measured.set(kind, (measured.get(kind) ?? 0) + 1);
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
			findings.push(...auditLayout(element).map((finding) => ({ ...finding, path: `${where}: ${finding.path}` })));
			for (const { kind } of auditLayout(element, { all: true })) measured.set(kind, (measured.get(kind) ?? 0) + 1);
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
});
