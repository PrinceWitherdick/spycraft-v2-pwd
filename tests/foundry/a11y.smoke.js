/**
 * The accessibility audit over the Classic sheets (C1 in docs/plans/ui-style-audit.md). It measures and
 * reports; it fails on a view it couldn't measure, and on a keyboard finding (below). Each sheet is opened with real content
 * (a premade agent, a sample NPC and organization, a vehicle with a crew and cargo) on every tab, locked and
 * in edit mode, in Foundry's light and dark schemes, and tests/foundry/a11y-audit.js records:
 *  - every piece of text: its size, and its contrast against what's under it, opacity resolved;
 *  - every control: its box and hit box, its name, whether Tab reaches it, whether it shows a ring, and
 *    whether Enter or Space would press it;
 *  - every field: whether its focused look differs from its hovered one;
 *  - the narrowest width at which nothing new clips or spills, in steps of STEP pixels.
 * It takes screenshots at the window's opening width, at its narrowest and with the browser at 1366×768.
 * It fails on what C3 put right (expectKeyboard): an action that takes no focus, and, pressed with a real
 * keyboard, a stop Tab can't leave, or one that shows no ring or has its ring cut off.
 *
 * Run it with npm run smoke -- --batch a11y, which gives the page a real keyboard and mouse (smokeKey,
 * smokeMouse) and writes the records and screenshots to .smoke/ui-audit/; npm run a11y:report counts them.
 * Without the runner's tools it focuses by script and skips hovers and screenshots, and leaves the records on
 * globalThis.spycraftA11y.
 */
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, importFromPack, it, makeActor, renderSheet, stage, waitFor } from "./harness.js";
import { click, editToggle, featTreeBuilder, frames, openTab, setEditMode } from "./helpers.js";
import { THRESHOLDS, auditText, changed, fieldLooks, overflows, stillness, walkFocus } from "./a11y-audit.js";

const LONG = { timeout: 900_000 };
const SCHEMES = ["light", "dark"];
/** How far each step narrows a window looking for its narrowest usable width, and how narrow it may go. */
const STEP = 40;
const NARROWEST = 360;
/** The runner's viewport (scripts/smoke.js), and the laptop screen the brief asks for. */
const VIEWPORT = { width: 1600, height: 1000 };
const LAPTOP = { width: 1366, height: 768 };

const tools = {
	key: globalThis.smokeKey,
	mouse: globalThis.smokeMouse,
	viewport: globalThis.smokeViewport,
	shot: globalThis.smokeShot,
	save: globalThis.smokeSave
};
globalThis.spycraftA11y = {};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Foundry's colour scheme for windows and interface, as wiki-shots.js sets it. Returns the setting as it was. */
async function scheme(name) {
	const before = game.settings.get("core", "uiConfig");
	const config = foundry.utils.deepClone(before);
	config.colorScheme = { ...config.colorScheme, applications: name, interface: name };
	await game.settings.set("core", "uiConfig", config);
	await waitFor(() => document.body.classList.contains(`theme-${name}`), { message: `the ${name} scheme`, timeout: 30_000 });
	await sleep(300);
	return before;
}

/** Scroll every scroller in a window back to its top, after Tab has scrolled them. */
function unscroll(root) {
	for (const el of [root, ...root.querySelectorAll("*")]) if (el.scrollTop || el.scrollLeft) el.scrollTo(0, 0);
}

/** A window's box on screen, for a screenshot's clip. */
function clipOf(app) {
	const box = app.element.getBoundingClientRect();
	const left = Math.max(0, box.left);
	const top = Math.max(0, box.top);
	return { x: left, y: top, width: Math.min(box.right, innerWidth) - left, height: Math.min(box.bottom, innerHeight) - top };
}

/**
 * Narrow a window step by step until its layout clips or spills something it didn't at its opening width, or its
 * minimum width (C5) holds it.
 */
async function narrowest(app, opening) {
	const base = overflows(app.element, { layout: true });
	let width = opening;
	let broke = [];
	for (let next = opening - STEP; next >= NARROWEST; next -= STEP) {
		app.setPosition({ width: next });
		await frames();
		const held = Math.round(app.position.width) > next;
		const now = [...overflows(app.element, { layout: true })].filter((entry) => !base.has(entry));
		if (held && !now.length) {
			width = Math.round(app.position.width);
			broke = [`held at its minimum width, ${width}px`];
			break;
		}
		if (now.length) {
			broke = now.slice(0, 8);
			break;
		}
		width = next;
	}
	app.setPosition({ width: opening });
	await frames();
	return { width, broke, atOpening: [...base].slice(0, 20) };
}

/** Records without the elements they point at, ready to write out. */
const plain = (records) => records.map(({ element: _element, focused: _focused, ...rest }) => rest);

/**
 * Measure one view of a window: its text, its controls by keyboard, its fields hovered, and (in the light
 * scheme) its narrowest width; then take its screenshots.
 */
async function measure(app, view, widths) {
	const still = stillness();
	try {
		// Core's welcome tour and its notices sit over the window in a screenshot.
		await foundry.nue?.Tour?.activeTour?.exit?.();
		ui.notifications?.clear?.();
		await tools.mouse?.(2, 2);
		await frames();
		const opening = { width: app.position.width, height: app.position.height };
		const file = (what) => `${view.window}-${view.tab}-${view.mode}-${view.scheme}-${what}.png`;
		const shots = [];
		const shoot = async (what, clip) => {
			if (!tools.shot) return;
			await tools.shot(file(what), clip);
			shots.push(file(what));
		};
		await shoot(`w${Math.round(opening.width)}`, clipOf(app));

		const text = auditText(app.element);
		const walk = await walkFocus(app.element, tools.key);
		unscroll(app.element);
		const fields = walk.controls.filter(({ element }) => element.matches("input:not([type=checkbox], [type=radio]), select, textarea") && !element.closest(".window-header"));
		const hovered = tools.mouse ? await fieldLooks(fields.map(({ element }) => element), tools.mouse) : new Map();
		const fieldRecords = fields.map(({ element, path, name }) => {
			const focused = walk.order.find((entry) => entry.element === element)?.focused ?? null;
			const hover = hovered.get(element) ?? null;
			return { path, name, reached: Boolean(focused), hoverChanges: hover ? changed(walk.rest.get(element), hover) : null, focusVsHover: focused && hover ? changed(hover, focused) : null };
		});
		unscroll(app.element);

		const key = `${view.tab}-${view.mode}`;
		if (view.scheme === SCHEMES[0]) widths.set(key, await narrowest(app, opening.width));
		const narrow = widths.get(key);
		if (narrow && narrow.width < opening.width) {
			app.setPosition({ width: narrow.width });
			await frames();
			await shoot(`w${narrow.width}`, clipOf(app));
			app.setPosition({ width: opening.width });
			await frames();
		}
		if (tools.viewport) {
			try {
				await tools.viewport(LAPTOP.width, LAPTOP.height);
				app.setPosition(opening);
				await frames();
				await shoot("1366x768", null);
			} finally {
				// Back to the full screen whatever happened, or the tests after this one run in the laptop's.
				await tools.viewport(VIEWPORT.width, VIEWPORT.height);
				app.setPosition(opening);
				await frames();
			}
		}
		return {
			...view,
			width: Math.round(opening.width),
			method: tools.key ? "keyboard" : "script",
			text,
			controls: plain(walk.controls),
			order: plain(walk.order),
			trap: walk.trap,
			left: walk.left,
			fields: fieldRecords,
			narrowest: narrow ?? null,
			shots
		};
	} finally {
		still();
	}
}

/**
 * Every view of a window: each scheme, each mode it has, each tab. `open()` draws it; a sheet with an
 * edit toggle is measured locked and in edit mode.
 */
async function auditWindow(name, open, { tabs = null } = {}) {
	const views = [];
	const widths = new Map();
	let before = null;
	try {
		for (const theme of SCHEMES) {
			const was = await scheme(theme);
			before ??= was;
			const app = await open();
			const modes = editToggle(app) ? [false, true] : [null];
			for (const mode of modes) {
				if (mode != null) await setEditMode(app, mode);
				const tabbed = Boolean(app.constructor.TABS?.primary);
				for (const tab of tabs ?? (tabbed ? app.constructor.TABS.primary.tabs.map(({ id }) => id) : ["main"])) {
					stage(`${name} ${theme} ${mode == null ? "" : mode ? "edit" : "locked"} ${tab}`);
					if (tabbed) await openTab(app, tab);
					await frames();
					views.push(await measure(app, { window: name, tab, mode: mode == null ? "only" : mode ? "edit" : "locked", scheme: theme }, widths));
				}
			}
			if (modes.length > 1) await setEditMode(app, false);
		}
	} finally {
		if (before) await game.settings.set("core", "uiConfig", before);
	}
	globalThis.spycraftA11y[name] = views;
	await tools.save?.(`${name}.json`, JSON.stringify({ window: name, measured: new Date().toISOString(), views }, null, "\t"));
	return views;
}

/** A pass means something: each view measured text and controls, and reached some by Tab. */
function expectMeasured(views, count) {
	expect(views.length, "views measured").toBe(count);
	for (const view of views) {
		const where = `${view.window} ${view.tab} ${view.mode} ${view.scheme}`;
		expect(view.text.length, `${where}: text measured`).toBeGreaterThan(0);
		expect(view.controls.length, `${where}: controls measured`).toBeGreaterThan(0);
		expect(view.order.length, `${where}: controls reached by Tab (focus left: ${JSON.stringify(view.left)})`).toBeGreaterThan(0);
	}
}

/**
 * C3's floor (docs/plans/ui-style-audit.md): every action on a Classic sheet takes focus, and with a real keyboard
 * every stop Tab reaches draws a ring that no box cuts off. Core's window header is core's, and a control switched
 * off is out of reach on purpose; both are left out. Focused by script, a control may not match :focus-visible, so
 * its ring is only judged when the runner pressed real keys.
 */
function expectKeyboard(views) {
	const misses = [];
	for (const view of views) {
		const where = `${view.window} ${view.tab} ${view.mode} ${view.scheme}`;
		for (const control of view.controls) {
			if (control.header || control.disabled || !control.action || control.focusable) continue;
			misses.push(`${where}: ${control.path} (${control.action}) takes no focus`);
		}
		if (view.method !== "keyboard") continue;
		if (view.trap) misses.push(`${where}: Tab is stuck on ${view.trap}`);
		for (const stop of view.order) {
			if (stop.header) continue;
			if (!stop.ring) misses.push(`${where}: ${stop.path} shows no focus ring`);
			else if (stop.clipped) misses.push(`${where}: ${stop.path}'s ring is cut off by ${stop.clipped}`);
		}
	}
	expect(misses, "keyboard findings").toEqual([]);
}

/**
 * Repeated furniture that may sit between the floor and the playable size (docs/plans/ui-style-audit.md, Decided):
 * a "/" between boxes, a unit after a number. Matched against a text record's path. None is drawn that small today.
 */
const FURNITURE = [];

/**
 * C4's floor (docs/plans/ui-style-audit.md): every word a player reads is 12px or more (11px for furniture), every
 * word holds its contrast ratio against what's under it (4.5:1, 3:1 when large), and every control takes a press over
 * a 24px square, measured by the hit test (a11y-audit.js, pressBox). Core's window header is core's, a control switched
 * off can't be pressed, and words on an image or a see-through ground can't be measured; all three are left out.
 */
function expectReadable(views) {
	const misses = [];
	for (const view of views) {
		const where = `${view.window} ${view.tab} ${view.mode} ${view.scheme}`;
		for (const text of view.text) {
			if (text.header) continue;
			const furniture = FURNITURE.some((pattern) => pattern.test(text.path));
			if (text.size < THRESHOLDS.floor || (text.size < THRESHOLDS.playable && !furniture)) misses.push(`${where}: ${text.path} "${text.text}" is ${text.size}px`);
			if (!text.uncertain && text.ratio < text.needs) misses.push(`${where}: ${text.path} "${text.text}" is ${text.ratio}:1 (${text.fg} on ${text.bg}), under ${text.needs}:1`);
		}
		for (const control of view.controls) {
			if (control.header || control.disabled) continue;
			if (Math.min(control.hitWidth, control.hitHeight) < THRESHOLDS.target) misses.push(`${where}: ${control.path} (${control.name}) takes a press over ${control.hitWidth}×${control.hitHeight}px`);
		}
	}
	expect(misses, "reading and pressing findings").toEqual([]);
}

const classic = (actor, sheet) => actor.update({ "flags.core.sheetClass": `${SYSTEM_ID}.${sheet}` });

/** A vehicle with a driver, a passenger and cargo, as layout.smoke.js's M121 test builds it. */
async function crewedVehicle() {
	const [driver, rider] = [await makeActor("agent", { name: "Audit skipper" }), await makeActor("agent", { name: "Audit mate" })];
	const boat = await makeActor("vehicle", {
		name: "Audit schooner",
		system: {
			vehicleType: "standardWater", size: "L (2×7, D 6 ft.)", occupancy: "2+6", accelerationTurning: "2/3", mph: "10/20", defenseSave: "8/+9", upgrades: 1,
			cargo: "1 ton", rangeFuel: "N/A", qualities: "HOT, SEN (radar 1), WND", complexity: "15/+0", driver: driver.uuid, occupants: [rider.uuid],
			wind: { speed: 20, heading: "across" }, criticalsTaken: 1, seatsRemoved: 1, cargoSeats: 1, cargoAboard: "Sacks of rice"
		}
	});
	await boat.createEmbeddedDocuments("Item", [
		{ name: "Audit crate", type: "gear", system: { category: "T", weight: 40, quantity: 3 } },
		{ name: "Audit winch", type: "upgrade", system: { target: "vehicle" } }
	]);
	return boat;
}

describe("a11y", () => {
	const sheets = [
		{ name: "agent", sheet: "ClassicAgentSheet", tabs: 4, make: () => importFromPack("agents") },
		{ name: "npc", sheet: "ClassicNpcSheet", tabs: 5, make: () => importFromPack("npcs", "Hitman") },
		{ name: "organization", sheet: "ClassicOrganizationSheet", tabs: 3, make: () => importFromPack("organizations", "Transnational Intelligence Service") },
		{ name: "vehicle", sheet: "ClassicVehicleSheet", tabs: 2, make: crewedVehicle }
	];
	for (const { name, sheet, tabs, make } of sheets) {
		it(`the Classic ${name} sheet`, async () => {
			const actor = await make();
			await classic(actor, sheet);
			const views = await auditWindow(name, () => renderSheet(actor));
			await actor.sheet.close({ animate: false });
			expectMeasured(views, SCHEMES.length * 2 * tabs);
			expectKeyboard(views);
			expectReadable(views);
		}, LONG);
	}

	// The agent file (the Modern sheet, M149–M151): its rail, file card, Field tab and Abilities tab, in each look, in each
	// of Foundry's schemes. Its other tabs are measured as M152 rewrites them.
	it("the agent file's rail, card, Field and Abilities tabs", async () => {
		const { setSetting } = await import("./helpers.js");
		const agent = await importFromPack("agents");
		await classic(agent, "ModernAgentSheet");
		const views = [];
		try {
			for (const look of ["paper", "terminal"]) {
				await setSetting("agentFileTheme", look);
				const open = async () => {
					const sheet = await renderSheet(agent);
					expect(sheet.element.classList.contains(look === "paper" ? "spycraft-ops--paper" : "theme-dark"), `the sheet in the ${look} look`).toBe(true);
					return sheet;
				};
				views.push(...await auditWindow(`agent-file-${look}`, open, { tabs: ["main", "abilities"] }));
				await agent.sheet.close({ animate: false });
			}
		} finally {
			await setSetting("agentFileTheme", "paper");
		}
		expectMeasured(views, 2 * SCHEMES.length * 2 * 2);
		expectKeyboard(views);
		expectReadable(views);
	}, LONG);

	// The NPC file (M203–M207): its rail, card, Field, Stat block and Disposition tabs, in each look, in each of Foundry's
	// schemes, on a special NPC.
	it("the NPC file's rail, card and tabs", async () => {
		const { setSetting } = await import("./helpers.js");
		const npc = await importFromPack("npcs", "Hitman");
		await classic(npc, "ModernNpcSheet");
		const views = [];
		try {
			for (const look of ["paper", "terminal"]) {
				await setSetting("agentFileTheme", look);
				const open = async () => {
					const sheet = await renderSheet(npc);
					expect(sheet.element.classList.contains(look === "paper" ? "spycraft-ops--paper" : "theme-dark"), `the sheet in the ${look} look`).toBe(true);
					return sheet;
				};
				views.push(...await auditWindow(`npc-file-${look}`, open, { tabs: ["combat", "build", "disposition"] }));
				await npc.sheet.close({ animate: false });
			}
		} finally {
			await setSetting("agentFileTheme", "paper");
		}
		expectMeasured(views, 2 * SCHEMES.length * 3 * 2);
		expectKeyboard(views);
		expectReadable(views);
	}, LONG);

	it("the rail's tabs and the portrait answer the keyboard", async () => {
		const agent = await importFromPack("agents");
		await classic(agent, "ClassicAgentSheet");
		const sheet = await renderSheet(agent);
		const press = async (target, key) => {
			target.focus();
			if (tools.key) await tools.key(key);
			else target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
			await frames();
		};
		const open = () => sheet.tabGroups.primary;
		const ids = sheet.constructor.TABS.primary.tabs.map(({ id }) => id);
		const railTab = () => sheet.element.querySelector("nav.spycraft-tab-rail [role=tab][aria-selected=true]");
		await openTab(sheet, ids[0]);
		await press(railTab(), "ArrowDown");
		expect(open(), "ArrowDown opens the next tab").toBe(ids[1]);
		expect(document.activeElement, "and focus follows it").toBe(railTab());
		await press(railTab(), "End");
		expect(open(), "End opens the last tab").toBe(ids.at(-1));
		await press(railTab(), "Home");
		expect(open(), "Home opens the first tab").toBe(ids[0]);
		await press(railTab(), "ArrowUp");
		expect(open(), "ArrowUp wraps to the last tab").toBe(ids.at(-1));
		await openTab(sheet, ids[0]);

		// Tab moves on from the rail and the portrait, whatever core's cycleView keybinding wants (claimKeyboard).
		if (tools.key) {
			for (const stop of [railTab(), sheet.element.querySelector("img.spycraft-header__img[role=button]")]) {
				stop.focus();
				await tools.key("Tab");
				expect(document.activeElement !== stop && sheet.element.contains(document.activeElement), `Tab leaves ${stop.className || stop.tagName}`).toBe(true);
			}
		}

		const pickers = () => [...foundry.applications.instances.values()].filter((app) => app instanceof foundry.applications.apps.FilePicker && app.rendered);
		const portrait = sheet.element.querySelector("img.spycraft-header__img[role=button]");
		expect(Boolean(portrait), "the portrait is a button").toBe(true);
		// Core's picker filters its list on a debounce after it draws; closed before that, it throws on its gone element.
		const shut = async (picker) => {
			await sleep(500);
			await picker.close({ animate: false });
		};
		await press(portrait, "Enter");
		await shut(await waitFor(() => pickers()[0], { message: "Enter on the portrait opens the file picker" }));
		await press(portrait, " ");
		await shut(await waitFor(() => pickers()[0], { message: "Space on the portrait opens the file picker" }));
		await sheet.close({ animate: false });
	}, LONG);

	// The builder's Feats step in the feat tree view (M164): every node named, reached by Tab in band order, ringed.
	it("the builder's feat tree view", async () => {
		let made = null;
		const open = async () => {
			if (made?.builder.rendered) return made.builder;
			made = await featTreeBuilder();
			return made.builder;
		};
		try {
			const views = await auditWindow("feat-tree", open, { tabs: ["feats"] });
			expectMeasured(views, SCHEMES.length);
			expectKeyboard(views);
			expectReadable(views);
			for (const view of views) {
				const nodes = view.order.filter((stop) => stop.path.includes("spycraft-feat-tree__node"));
				expect(nodes.length, `${view.scheme}: nodes reached by Tab`).toBeGreaterThan(10);
				expect(nodes.filter((stop) => !stop.name), `${view.scheme}: nodes with no name`).toEqual([]);
			}
		} finally {
			await made?.restore();
		}
	}, LONG);

	// The feat tree window (M165), on an agent with a feat selected: every node named, reached by Tab, ringed.
	it("the feat tree window", async () => {
		const { FeatTreeApp } = await import("../../module/apps/FeatTreeApp.js");
		const { giveItems } = await import("./harness.js");
		const actor = await makeActor("agent", { system: { attributes: { int: { base: 14 }, wis: { base: 14 }, cha: { base: 14 } } } });
		const [soldier] = await giveItems(actor, "classes", "Soldier");
		await actor.update({ "system.advancement": [{ class: soldier.id, vitality: 12, attribute: "" }] });
		const open = async () => {
			if (FeatTreeApp.instance?.rendered && FeatTreeApp.instance.selected) return FeatTreeApp.instance;
			const app = await FeatTreeApp.open({ actor, tree: "style" });
			const node = await waitFor(() => app.element.querySelector(".spycraft-feat-tree [data-feat-node][data-state=available]:not(.spycraft-feat-tree__node--stub)"), { message: "a Style feat" });
			node.click();
			await waitFor(() => app.element.querySelector("[data-action=addToAgent]"), { message: "the Add button" });
			// The selected node takes focus back, which traces its path and fades the rest; the audit reads the tree at rest.
			document.activeElement?.blur();
			await waitFor(() => !app.element.querySelector(".spycraft-feat-tree.is-tracing"), { message: "the trace cleared" });
			return app;
		};
		try {
			const views = await auditWindow("feat-tree-window", open);
			expectMeasured(views, SCHEMES.length);
			expectKeyboard(views);
			expectReadable(views);
			for (const view of views) {
				const nodes = view.order.filter((stop) => stop.path.includes("spycraft-feat-tree__node"));
				expect(nodes.length, `${view.scheme}: nodes reached by Tab`).toBeGreaterThan(10);
				expect(nodes.filter((stop) => !stop.name), `${view.scheme}: nodes with no name`).toEqual([]);
			}
		} finally {
			await FeatTreeApp.instance?.close({ animate: false });
		}
	}, LONG);

	it("the Gear Picks window", async () => {
		const agent = await importFromPack("agents");
		await classic(agent, "ClassicAgentSheet");
		const open = async () => {
			const existing = Object.values(agent.apps).find((app) => app.constructor.name === "GearPicksApp" && app.rendered);
			if (existing) return existing;
			const sheet = await renderSheet(agent);
			await openTab(sheet, "back");
			await click(sheet, "[data-action=openGearPicks]");
			return waitFor(() => Object.values(agent.apps).find((app) => app.constructor.name === "GearPicksApp" && app.rendered), { message: "the picks window" });
		};
		const views = await auditWindow("gear-picks", open, { tabs: ["picks"] });
		expectMeasured(views, SCHEMES.length);
		expectKeyboard(views);
		expectReadable(views);
	}, LONG);

	// The tutorial's coach (M213): every kind of card, in each scheme. It's a popover rather than a window, so it's measured
	// where it stands, with no narrower width to look for.
	it("the tutorial's coach", async () => {
		const { groupRows, practiceCoach } = await import("./practice-script.js");
		const views = [];
		let before = null;
		const press = async (coach, action, shows) => {
			coach.element.querySelector(`[data-action=${action}]`).click();
			await waitFor(() => coach.element.querySelector(shows), { message: `the coach's ${shows}` });
		};
		try {
			for (const theme of SCHEMES) {
				const was = await scheme(theme);
				before ??= was;
				let coach = practiceCoach({}, { openPage: () => {} });
				const look = async (tab) => {
					stage(`coach ${theme} ${tab}`);
					await frames();
					const still = stillness();
					try {
						const walk = await walkFocus(coach.element, tools.key);
						views.push({
							window: "coach", tab, mode: "only", scheme: theme, method: tools.key ? "keyboard" : "script", text: auditText(coach.element),
							controls: plain(walk.controls), order: plain(walk.order), trap: walk.trap, left: walk.left, fields: [], shots: []
						});
					} finally {
						still();
					}
				};
				try {
					await coach.open();
					await look("read");
					await press(coach, "next", "[data-action=skip]");
					await press(coach, "why", ".spycraft-coach__why");
					await press(coach, "showMe", ".spycraft-coach__missing");
					await look("step");
					await coach.signal({ signal: "check", threat: true });
					await look("moment");
					await press(coach, "dismiss", "[data-action=skip]");
					await look("gc");
				} finally {
					coach.close();
				}
				// A group's GC's, with the list of players (M215). `look` measures whichever is open.
				coach = practiceCoach({}, { table: groupRows() });
				try {
					await coach.open();
					await look("players");
				} finally {
					coach.close();
				}
			}
		} finally {
			if (before) await game.settings.set("core", "uiConfig", before);
		}
		globalThis.spycraftA11y.coach = views;
		await tools.save?.("coach.json", JSON.stringify({ window: "coach", measured: new Date().toISOString(), views }, null, "\t"));
		expectMeasured(views, SCHEMES.length * 5);
		expectKeyboard(views);
		expectReadable(views);
	}, LONG);
});
