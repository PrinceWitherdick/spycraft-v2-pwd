import { t, warn } from "../i18n.js";
import { SYSTEM_ID } from "../system-id.js";
import { rollAttack, weaponSlots } from "./attack.js";
import { combatantOf } from "./initiative.js";

/**
 * Your turn (M153): the turn panel opening itself as a combatant's turn starts, quick attacks from a hotbar macro or
 * a key, and the keys for the panel and ending the turn. The panel is the Fluid Initiative window
 * (module/apps/FluidInitiativeApp.js).
 */

/** Client setting: the turn panel opens itself as the user's combatant's turn starts. */
export const TURN_PANEL_OPENS = "turnPanelOpens";

/** Client setting: a sound with it. */
const TURN_PANEL_SOUND = "turnPanelSound";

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
 * The actor the user acts as now: a controlled token's, else their character.
 * @returns {Actor|null}
 */
export function actingActor() {
	return canvas?.ready ? canvas.tokens.controlled.find((token) => token.actor?.isOwner)?.actor ?? game.user.character ?? null : game.user.character ?? null;
}

/**
 * The weapon a character attacks with by default: the starred, primary one (the gear's primaryWeapon), else the first.
 * @param {Actor} actor
 * @returns {Item|null}
 */
export const starredWeapon = (actor) => weaponSlots(actor).primary ?? null;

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
	if (game.user.isGM) return !actor.hasPlayerOwner || !game.users.some((user) => user.active && !user.isGM && actor.testUserPermission(user, "OWNER"));
	return actor.isOwner;
}

/**
 * As a turn starts, its owner's panel opens with a notice and a sound; the GC's one window follows the NPCs' turns.
 * @param {Combat} combat
 */
async function onTurnChange(combat) {
	const combatant = combat?.combatant;
	if (!combat?.started || !combatant || !turnIsMine(combatant)) return;
	if (!safeClientSetting(TURN_PANEL_OPENS, true)) return;
	const App = await panel();
	if (game.user.isGM) App.follow(combatant);
	else {
		App.open(combatant);
		ui.notifications.info(t("spycraft.turnPanel.yourTurn", { name: combatant.name }));
	}
	if (safeClientSetting(TURN_PANEL_SOUND, true) && !game.user.isGM) {
		foundry.audio.AudioHelper.play({ src: CONFIG.sounds.notification, volume: 0.6, autoplay: true, loop: false }, false);
	}
}

/**
 * A client setting's value, or a default before it's registered.
 * @param {string} key
 * @param {*} fallback
 * @returns {*}
 */
function safeClientSetting(key, fallback) {
	try {
		return game.settings.get(SYSTEM_ID, key);
	} catch {
		return fallback;
	}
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
	const column = html?.querySelector?.(".col.right");
	if (!combatant?.combat?.started || !column || column.querySelector(".spycraft-turn-hud")) return;
	const button = document.createElement("button");
	button.type = "button";
	button.classList.add("control-icon", "spycraft-turn-hud");
	button.dataset.tooltip = t("spycraft.turnPanel.open");
	button.setAttribute("aria-label", t("spycraft.turnPanel.open"));
	button.innerHTML = "<i class=\"fa-solid fa-bolt\" inert></i>";
	button.addEventListener("click", (event) => {
		event.preventDefault();
		event.stopPropagation();
		openTurnPanel(actor).catch((error) => console.error(error));
	});
	column.append(button);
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
	Hooks.on("combatTurnChange", (combat) => onTurnChange(combat).catch((error) => console.error(error)));
	// A fight started opens the first turn's panel too.
	Hooks.on("combatStart", (combat) => setTimeout(() => onTurnChange(combat).catch((error) => console.error(error)), 0));
}

