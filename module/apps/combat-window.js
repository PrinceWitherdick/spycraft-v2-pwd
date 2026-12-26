import { combatOnScene, combatWindowPlacement, combatWindowStep } from "../rules/combat-window.js";
import { safeSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";

// The combat tracker popped out into a window of its own when a combat starts
// on the scene a reader is looking at, and closed again when it ends. The rules
// for when are in module/rules/combat-window.js. Ported from ../stonetop-pwd.
//
// It's core's pop-out, not a window of our own: `renderPopout` makes a second
// SpycraftCombatTracker in a frame, and core hands it every redraw of the tab,
// so the fluid badges, the bolt and the encounter menu all work in the window.
// SpycraftCombatTracker gives the pop-out its place and hears it close.

/** Client setting: whether the window opens by itself. */
const COMBAT_WINDOW_AUTO = "combatWindowAuto";

/**
 * Client setting: where this reader left the window, and the combat they closed
 * it on. One record across worlds: where a reader likes a window is theirs in
 * every world, and a combat id from another world matches nothing here.
 */
const RECORD = "combatWindow";

/** Passed to `close` when the combat is over, so the pop-out doesn't take it for the reader closing it. */
const COMBAT_OVER = "spycraftCombatOver";

/** The combat this client last decided about: the window was opened for it, or left shut. */
let decided = null;

/** Set while a sync waits for the next frame, so a burst of updates syncs once. */
let queued = false;

const readRecord = () => safeSetting(RECORD, {});

/** Merge `changes` into the record, skipping a write that changes nothing. */
function writeRecord(changes) {
	const current = readRecord();
	const next = { ...current, ...changes };
	if (JSON.stringify(next) === JSON.stringify(current)) return;
	setSetting(RECORD, next).catch((error) => console.error("Spycraft | Combat window: could not remember", error));
}

const isAuto = () => safeSetting(COMBAT_WINDOW_AUTO, true) !== false;

/**
 * Whether this reader can see anyone in a combat: a GC sees everyone, a player
 * only the rows core shows them whose token isn't hidden.
 * @param {Combat} combat
 */
const canSeeSomeoneIn = (combat) =>
	game.user.isGM || combat.combatants.some((combatant) => combatant.visible && !combatant.token?.hidden);

/** Open or close this reader's window to match the scene they're looking at. */
function syncCombatWindow() {
	if (!game.ready || !ui.combat) return;
	const sceneId = canvas?.scene?.id ?? game.scenes?.viewed?.id ?? null;
	const combats = game.combats.map((combat) => ({ id: combat.id, sceneId: combat.scene?.id ?? null, started: combat.started }));
	const combatId = combatOnScene(combats, sceneId, ui.combat.viewed?.id ?? null);
	// Most calls are a combatant changing in a combat already decided about.
	if (combatId === decided) return;
	const combat = combatId ? game.combats.get(combatId) : null;
	const step = combatWindowStep(decided, {
		combatId,
		canSeeSomeone: Boolean(combat) && canSeeSomeoneIn(combat),
		auto: isAuto(),
		closedId: readRecord().closed ?? null
	});
	decided = step.decided;
	const work = step.action === "open" ? openCombatWindow(combat) : step.action === "close" ? closeCombatWindow() : null;
	Promise.resolve(work).catch((error) => console.error("Spycraft | Combat window:", error));
}

/** Sync on the next frame, once however many changes land in this one. */
function queueSync() {
	if (queued) return;
	queued = true;
	requestAnimationFrame(() => {
		queued = false;
		syncCombatWindow();
	});
}

/**
 * Pop the tracker out on a combat, or bring the window forward when it's out already.
 * @param {Combat|null} [combat]  The combat to show, when the tab shows another.
 */
export function openCombatWindow(combat = null) {
	const tab = ui.combat;
	// A module that swaps in its own tracker may have no pop-out.
	if (typeof tab?.renderPopout !== "function") return null;
	// The window shows whatever the tab views, so a new combat has to be the tab's first.
	if (combat && tab.viewed !== combat) {
		tab.viewed = combat;
		tab.render();
	}
	return tab.renderPopout();
}

/** Close the window because this scene has no combat under way any more. */
function closeCombatWindow() {
	const popout = ui.combat?.popout;
	if (!popout?.rendered) return null;
	return popout.close({ [COMBAT_OVER]: true });
}

/**
 * Where the pop-out opens, from where the reader last left it and where the
 * sidebar is now. Read by SpycraftCombatTracker when core builds the pop-out.
 * @returns {{left: number, top: number, width: number}}
 */
export function combatWindowPosition() {
	const sidebar = document.getElementById("sidebar")?.getBoundingClientRect();
	return combatWindowPlacement({
		saved: readRecord().position,
		viewport: { width: window.innerWidth, height: window.innerHeight },
		sidebarLeft: sidebar?.width ? sidebar.left : null
	});
}

/**
 * The pop-out closed: remember where it was, and, when the reader closed it
 * rather than the combat ending, keep it shut for this combat.
 * Called by SpycraftCombatTracker#_onClose.
 * @param {{left?: number, top?: number, width?: number}} position
 * @param {object} [options]  What `close` was given.
 */
export function noteCombatWindowClosed(position, options = {}) {
	const { left, top, width } = position ?? {};
	const place = Object.fromEntries(Object.entries({ left, top, width }).filter(([, value]) => Number.isFinite(value)));
	const changes = "left" in place && "top" in place ? { position: place } : {};
	if (!options[COMBAT_OVER] && decided) changes.closed = decided;
	writeRecord(changes);
}

/** Called during init. */
export function registerCombatWindow() {
	game.settings.register(SYSTEM_ID, COMBAT_WINDOW_AUTO, {
		name: "spycraft.settings.combatWindowAuto.name",
		hint: "spycraft.settings.combatWindowAuto.hint",
		scope: "client",
		config: true,
		type: Boolean,
		default: true
	});
	game.settings.register(SYSTEM_ID, RECORD, { scope: "client", config: false, type: Object, default: {} });

	for (const name of ["createCombat", "updateCombat", "deleteCombat", "createCombatant", "updateCombatant", "deleteCombatant", "canvasReady"]) {
		Hooks.on(name, queueSync);
	}
	// A hidden token is nobody to a player, so revealing one can be what opens their window.
	Hooks.on("updateToken", (_token, changes) => {
		if ("hidden" in (changes ?? {})) queueSync();
	});
	// A reload in the middle of a combat opens it again, unless the reader had closed it.
	Hooks.once("ready", syncCombatWindow);
}
