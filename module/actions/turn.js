import { playNotice } from "../audio/notice.js";
import { t, warn } from "../i18n.js";
import { safeSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { turnPanelStep } from "../rules/turn-panel.js";
import { rollAttack, weaponSlots } from "./attack.js";
import { combatantOf } from "./initiative.js";
import { actingActor, addHudControl } from "./scene.js";
import { answererFor } from "../queries.js";
import { deepEquals } from "../foundry-compat.js";

/**
 * Your turn (M153): the turn panel opening itself as a combatant's turn starts, quick attacks from a hotbar macro or
 * a key, and the keys for the panel and ending the turn. The panel is the Fluid Initiative window
 * (module/apps/FluidInitiativeApp.js).
 */

/** Client setting: the turn panel opens itself as the user's combatant's turn starts. */
const TURN_PANEL_OPENS = "turnPanelOpens";

/** Client setting: a sound with it. */
const TURN_PANEL_SOUND = "turnPanelSound";

/** Client setting, not shown: the panel's record on this client, its folds left open and where it last stood (M186). */
const TURN_PANEL_RECORD = "turnPanelState";

/** The fights in which this client's panel has opened itself (turnPanelStep); a reload forgets it. */
let auto = { opened: [] };

/**
 * The turn panel's record on this client (M186).
 * @returns {{folds?: Record<string, boolean>, position?: {left: number, top: number}}}
 */
export function turnPanelRecord() {
	return safeSetting(TURN_PANEL_RECORD, {}) ?? {};
}

/**
 * Write changes to the turn panel's record, `folds` merged key by key; a write that changes nothing is skipped.
 * @param {{folds?: Record<string, boolean>, position?: {left: number, top: number}}} changes
 * @returns {Promise<void>}
 */
export async function saveTurnPanel(changes) {
	const before = turnPanelRecord();
	const after = { ...before, ...changes };
	if (changes.folds) after.folds = { ...before.folds, ...changes.folds };
	if (deepEquals(before, after)) return;
	await game.settings.set(SYSTEM_ID, TURN_PANEL_RECORD, after);
}

/** What a panel action dragged to the hotbar carries. */
export const ACTION_DRAG = `${SYSTEM_ID}.combatAction`;

/** The flag on a hotbar macro this system made from a weapon or an action. */
const MACRO_FLAG = "turnMacro";

/** The panel's module, loaded when first needed so this file doesn't import the windows. */
const panel = () => import("../apps/FluidInitiativeApp.js").then((module) => module.FluidInitiativeApp);

/**
 * An actor from a uuid, or the actor itself.
 * @param {Actor|string} actor
 * @returns {Actor|null}
 */
const actorFrom = (actor) => (typeof actor === "string" ? fromUuidSync(actor) : actor) ?? null;

/**
 * The weapon a character attacks with by default: the starred, primary one (the gear's primaryWeapon), else the first.
 * @param {Actor} actor
 * @returns {Item|null}
 */
const starredWeapon = (actor) => weaponSlots(actor).primary ?? null;

/**
 * Attack with a weapon on the dialog's defaults, with no dialog (M153).
 * @param {Actor|string} actor An actor or its uuid.
 * @param {string|null} [weaponId] An owned weapon's id; null for the starred weapon, "" for unarmed.
 * @returns {Promise<ChatMessage|null>}
 */
export async function quickAttack(actor, weaponId = null) {
	const attacker = actorFrom(actor);
	if (!attacker) return warn("spycraft.turnPanel.noActor");
	const weapon = weaponId === null ? starredWeapon(attacker)?.id ?? null : weaponId || null;
	return rollAttack(attacker, { weapon, quick: true });
}

/**
 * Open an actor's turn panel in its fight.
 * @param {Actor|string} [actor] An actor or its uuid; the acting actor by default.
 * @returns {Promise<void>}
 */
export async function openTurnPanel(actor = actingActor()) {
	const combatant = combatantOf(actorFrom(actor));
	if (!combatant) return warn("spycraft.turnPanel.notFighting", { name: actorFrom(actor)?.name ?? "" });
	(await panel()).open(combatant);
}

/**
 * One of the panel's actions, from a hotbar macro.
 * @param {Actor|string} actor
 * @param {string} action A panel action (FluidInitiativeApp.runAction).
 * @param {object} [data] Its data, as the button's dataset.
 */
export async function combatAction(actor, action, data = {}) {
	const combatant = combatantOf(actorFrom(actor));
	if (!combatant) return warn("spycraft.turnPanel.notFighting", { name: actorFrom(actor)?.name ?? "" });
	await (await panel()).runAction(combatant, action, data);
}

/**
 * End the turn of the combatant whose turn it is, when the user owns it.
 * @returns {Promise<void>}
 */
async function endTurn() {
	const combat = game.combat;
	if (!combat?.started || !combat.combatant?.isOwner) return warn("spycraft.turnPanel.notYourTurnToEnd");
	await combat.nextTurn();
}

/* -------------------------------------------- */
/*  Opening on the turn                          */
/* -------------------------------------------- */

/**
 * Whether a combatant's turn is this user's to take: a player's for their own characters, the GC's for the rest.
 * @param {Combatant} combatant
 * @returns {boolean}
 */
function turnIsMine(combatant) {
	const actor = combatant.actor;
	if (!actor) return false;
	// The GC takes it unless a player who owns the character is here to (answererFor).
	if (game.user.isGM) return answererFor(actor)?.isGM !== false;
	return actor.isOwner;
}

/**
 * As a turn starts (M186): the panel opens itself once in a fight, on the user's first turn, and after that only keeps
 * up while it's open, never coming forward; the GC's one window follows the NPCs' turns. A player's every turn brings
 * a notice and a sound, whether the panel opens or not.
 * @param {Combat} combat
 * @param {object} [options]
 * @param {boolean} [options.joined=false] The page has just loaded during the turn (a reload, a late login; F-030): the
 *   turn began before it, so it makes no sound.
 */
async function onTurnChange(combat, { joined = false } = {}) {
	const combatant = combat?.combatant;
	if (!combat?.started || !combatant) return;
	const mine = turnIsMine(combatant);
	// Another's turn leaves the panel alone, so it needs no window module.
	const App = mine ? await panel() : null;
	const step = turnPanelStep(auto, {
		combatId: combat.id, mine, enabled: Boolean(safeSetting(TURN_PANEL_OPENS, true)), panelOpen: Boolean(App?.isOpenFor(combatant))
	});
	auto = step.state;
	if (step.action === "open") {
		if (game.user.isGM) App.openFollow(combatant);
		else App.open(combatant, { behindDialogs: true });
	} else if (step.action === "follow" && game.user.isGM) App.follow(combatant);
	if (step.cue && !game.user.isGM) {
		ui.notifications.info(t("spycraft.turnPanel.yourTurn", { name: combatant.name }));
		// A page that joins mid-turn gets the notice, not a sound for a turn that began before it.
		if (!joined && safeSetting(TURN_PANEL_SOUND, true)) playNotice();
	}
}

/**
 * As the page loads: the turns under way, taken as if they had just started, so a page reloaded or logged into during
 * the user's own turn opens the panel as the turn's start would have (F-030). The page's record starts empty, as it
 * does on a load.
 * @returns {Promise<void>}
 */
export async function takeTurnsUnderway() {
	auto = { opened: [] };
	for (const combat of game.combats.filter((entry) => entry.started && entry.combatant)) await onTurnChange(combat, { joined: true });
}

/* -------------------------------------------- */
/*  The hotbar                                   */
/* -------------------------------------------- */

/**
 * A macro for a weapon or a panel action dropped on the hotbar, over game.system.api; false when this made one, so
 * core makes none.
 * @param {Hotbar} _hotbar
 * @param {object} data
 * @param {number} slot
 * @returns {boolean|void}
 */
function onHotbarDrop(_hotbar, data, slot) {
	const made = macroData(data);
	if (!made) return;
	placeMacro(made, slot).catch((error) => console.error(error));
	return false;
}

/**
 * The macro a drop makes, or null for one this system leaves to core.
 * @param {object} data
 * @returns {{name: string, img: string, command: string, key: string}|null}
 */
export function macroData(data) {
	if (data?.type === ACTION_DRAG && data.actor && data.action) {
		const actor = fromUuidSync(data.actor);
		if (!actor) return null;
		const extra = data.data && Object.keys(data.data).length ? `, ${JSON.stringify(data.data)}` : "";
		return {
			name: `${actor.name}: ${data.label ?? data.action}`, img: data.img || actor.img, key: `${data.actor}|${data.action}|${extra}`,
			command: `game.system.api.combatAction(${JSON.stringify(data.actor)}, ${JSON.stringify(data.action)}${extra});`
		};
	}
	if (data?.type !== "Item" || !data.uuid) return null;
	const item = fromUuidSync(data.uuid);
	const actor = item?.parent;
	if (item?.type !== "weapon" || !(actor instanceof Actor)) return null;
	return {
		name: `${actor.name}: ${item.name}`, img: item.img, key: item.uuid,
		command: `game.system.api.quickAttack(${JSON.stringify(actor.uuid)}, ${JSON.stringify(item.id)});`
	};
}

/**
 * Make, or find, a drop's macro and put it in the slot.
 * @param {{name: string, img: string, command: string, key: string}} made
 * @param {number} slot
 */
async function placeMacro(made, slot) {
	const existing = game.macros.find((macro) => macro.getFlag(SYSTEM_ID, MACRO_FLAG) === made.key && macro.isOwner);
	const macro = existing ?? await CONFIG.Macro.documentClass.create({
		name: made.name, type: "script", img: made.img, command: made.command, flags: { [SYSTEM_ID]: { [MACRO_FLAG]: made.key } }
	});
	if (macro) await game.user.assignHotbarMacro(macro, slot);
}

/**
 * The token HUD's button for the turn panel, on a token whose character is in a started fight and the user's.
 * @param {TokenHUD} hud
 * @param {HTMLElement} html
 */
function addHudButton(hud, html) {
	const actor = hud.document?.actor;
	const combatant = actor?.isOwner ? combatantOf(actor) : null;
	if (!combatant?.combat?.started) return;
	addHudControl(html, { cls: "spycraft-turn-hud", icon: "fa-solid fa-bolt", label: t("spycraft.turnPanel.open"), onClick: () => openTurnPanel(actor) });
}

/* -------------------------------------------- */
/*  Registration                                 */
/* -------------------------------------------- */

/** Called during init: the settings, the keys, the hotbar and the turn's opening. */
export function registerTurn() {
	game.settings.register(SYSTEM_ID, TURN_PANEL_OPENS, {
		name: "spycraft.settings.turnPanelOpens.name",
		hint: "spycraft.settings.turnPanelOpens.hint",
		scope: "client",
		config: true,
		type: Boolean,
		default: true
	});
	game.settings.register(SYSTEM_ID, TURN_PANEL_SOUND, {
		name: "spycraft.settings.turnPanelSound.name",
		hint: "spycraft.settings.turnPanelSound.hint",
		scope: "client",
		config: true,
		type: Boolean,
		default: true
	});
	game.settings.register(SYSTEM_ID, TURN_PANEL_RECORD, { scope: "client", config: false, type: Object, default: {} });
	// Keys: the panel, the starred weapon and ending the turn have keys; the rest are left for the user to bind.
	const keys = {
		turnPanel: { editable: [{ key: "KeyT", modifiers: ["Alt"] }], onDown: () => openTurnPanel() },
		attackStarred: { editable: [{ key: "KeyA", modifiers: ["Alt"] }], onDown: () => quickAttack(actingActor()) },
		endTurn: { editable: [{ key: "KeyE", modifiers: ["Alt"] }], onDown: () => endTurn() },
		attackUnarmed: { editable: [], onDown: () => quickAttack(actingActor(), "") },
		attackSecondary: { editable: [], onDown: () => {
			const actor = actingActor();
			const secondary = actor ? weaponSlots(actor).secondary : null;
			return secondary ? quickAttack(actor, secondary.id) : warn("spycraft.turnPanel.noSecondary");
		} },
		press: { editable: [], onDown: () => combatAction(actingActor(), "press") },
		reload: { editable: [], onDown: () => {
			const actor = actingActor();
			const weapon = actor ? starredWeapon(actor) : null;
			return weapon ? combatAction(actor, "reload", { weapon: weapon.id }) : warn("spycraft.turnPanel.noActor");
		} }
	};
	for (const [key, { editable, onDown }] of Object.entries(keys)) {
		game.keybindings.register(SYSTEM_ID, key, {
			name: `spycraft.keybindings.${key}.name`,
			hint: `spycraft.keybindings.${key}.hint`,
			editable,
			onDown: () => {
				onDown()?.catch?.((error) => console.error(error));
				return true;
			},
			precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
		});
	}
	Hooks.on("hotbarDrop", onHotbarDrop);
	Hooks.on("renderTokenHUD", addHudButton);
	// A fight's start is a turn change too: core's start update moves the round from 0 to 1, which fires
	// combatTurnChange on every client.
	Hooks.on("combatTurnChange", (combat) => onTurnChange(combat).catch((error) => console.error(error)));
	// A page loaded during the user's own turn (a reload, a late login) missed its start, so it takes it now (F-030).
	Hooks.once("ready", () => takeTurnsUnderway().catch((error) => console.error(error)));
	// A fight that's over leaves the record.
	Hooks.on("deleteCombat", (combat) => { auto = { opened: auto.opened.filter((id) => id !== combat.id) }; });
}

