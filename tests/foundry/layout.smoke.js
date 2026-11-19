/**
 * The layout audit (layout-audit.js) over the system's windows: words sit on the middle of their chips, ticks,
 * icons and rows. Each window is drawn with real content, and a finding names the piece and how far off it is.
 * CLAUDE.md asks for a window to be added here when its layout is added or restyled.
 */
import { describe, expect, importFromPack, it, makeActor, renderSheet, waitFor } from "./harness.js";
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

	// The Intel Phase window (M127), with a player's premade agent holding mission gear, a bundle offered with a pick,
	// a pick still to choose and a Common Item, and the agent's vote cast, so every row, chip and button is drawn. The
	// mission ledger's bundle section too.
	it("the Intel Phase window and the ledger's bundle", async () => {
		const { addBundleEntry, addBundleItem, castVote, offerBundle } = await import("../../module/actions/intel-phase.js");
		const { setIntelPhase } = await import("../../module/actions/mission.js");
		const { givePlayer } = await import("./player.js");
		await setIntelPhase(true);
		const agent = await premadeAgent();
		await givePlayer(agent);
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
		expect([...measured.values()].reduce((sum, count) => sum + count, 0), "pieces measured").toBeGreaterThan(20);
		expect(measured.get("tick") ?? 0, "the Ready tick").toBeGreaterThan(0);
		expect(ledgerMeasured, "the ledger's bundle rows").toBeGreaterThan(3);
	}, BUILDING);

	// The GC Toolkit's pages, with a premade agent holding dice in every place an agent keeps them, so the Agents
	// panel's cards and the Action dice page's totals, notes and lists are drawn.
	it("the GC Toolkit's pages", async () => {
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
		for (const { id } of sheet.constructor.TABS.primary.tabs) {
			await openTab(sheet, id);
			findings.push(...auditLayout(sheet.element).map((finding) => ({ ...finding, path: `${id}: ${finding.path}` })));
			measured += auditLayout(sheet.element, { all: true }).length;
		}
		await sheet.close({ animate: false });
		await agent.delete();
		expect(findings, listed(findings)).toEqual([]);
		expect(measured, "pieces measured").toBeGreaterThan(10);
	}, BUILDING);

	// A briefing (M128): its viewer in each of the four looks, played to the end, with stamps, memo lines, a heading,
	// a list and a redaction; and its page, in edit mode with its settings and in the Journal with its buttons.
	it("a briefing's viewer and page", async () => {
		const { previewBriefing } = await import("../../module/actions/briefing.js");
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
