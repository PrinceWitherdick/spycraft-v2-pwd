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
 * keyboard, a stop that shows no ring or has its ring cut off.
 *
 * Run it with npm run smoke -- --batch a11y, which gives the page a real keyboard and mouse (smokeKey,
 * smokeMouse) and writes the records and screenshots to .smoke/ui-audit/; npm run a11y:report counts them.
 * Without the runner's tools it focuses by script and skips hovers and screenshots, and leaves the records on
 * globalThis.spycraftA11y.
 */
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, importFromPack, it, makeActor, renderSheet, stage, waitFor } from "./harness.js";
import { click, editToggle, openTab, setEditMode } from "./helpers.js";
import { auditText, changed, fieldLooks, overflows, stillness, walkFocus } from "./a11y-audit.js";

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

const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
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

/** Narrow a window step by step until something clips or spills that didn't at its opening width. */
async function narrowest(app, opening) {
	const base = overflows(app.element);
	let width = opening;
	let broke = [];
	for (let next = opening - STEP; next >= NARROWEST; next -= STEP) {
		app.setPosition({ width: next });
		await frames();
		const now = [...overflows(app.element)].filter((entry) => !base.has(entry));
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
			await tools.viewport(LAPTOP.width, LAPTOP.height);
			app.setPosition(opening);
			await frames();
			await shoot("1366x768", null);
			await tools.viewport(VIEWPORT.width, VIEWPORT.height);
			app.setPosition(opening);
			await frames();
		}
		return {
			...view,
			width: Math.round(opening.width),
			method: tools.key ? "keyboard" : "script",
			text,
			controls: plain(walk.controls),
			order: plain(walk.order),
			trap: walk.trap,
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
		expect(view.text.length, `${where}: text measured`).toBeGreaterThan(5);
		expect(view.controls.length, `${where}: controls measured`).toBeGreaterThan(0);
		expect(view.order.length, `${where}: controls reached by Tab`).toBeGreaterThan(0);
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
		for (const stop of view.order) {
			if (stop.header) continue;
			if (!stop.ring) misses.push(`${where}: ${stop.path} shows no focus ring`);
			else if (stop.clipped) misses.push(`${where}: ${stop.path}'s ring is cut off by ${stop.clipped}`);
		}
	}
	expect(misses, "keyboard findings").toEqual([]);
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
		}, LONG);
	}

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
	}, LONG);
});
