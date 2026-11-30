import { safeSetting } from "../settings.js";
import { DIAL_LEVELS, NOTE_LEVELS, budgetShown, cantActLevel, dialLevel, lateVerdict, noteMode } from "../rules/dials.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * The fight's dials (M156): world settings that turn the system's automation down, on the GC Toolkit's Settings page
 * (module/rules/settings-tab.js). The rules are in module/rules/dials.js; the defaults are what the system did before,
 * except the budget dial's, which is off since M188.
 */

/**
 * The dials, by what they read: each one's world setting, kind and default (what the system did before they existed,
 * but for the budget dial's, M188), and what a change redraws. In the order they're registered.
 */
const DIALS = Object.freeze({
	/**
	 * The round's budget of actions (p325): refuse past it, warn, or (the default since M188) show and say nothing, the
	 * GC keeping count. A change redraws the tracker's dots and the open turn panels' pips.
	 */
	budget: { key: "budgetDial", choices: "levels", default: "off", onChange: redrawBudget },
	/** A player's movement limits (p327–328, p342–344): stop the move (as before), warn, or let it go. */
	movement: { key: "movementDial", choices: "levels", default: "enforce" },
	/** The can't-act refusal for the GC's own characters (p342–344): refuse (as before), warn, or let them act. */
	npcCantAct: { key: "npcCantActDial", choices: "levels", default: "enforce" },
	/** Flat-footed as a fight starts (p325): apply it (as before), tell the GC, or leave it. */
	flatFooted: { key: "flatFootedDial", choices: "levels", default: "enforce" },
	/** A note in chat for each Aim, Brace, Press and the like: all (as before), the GC only, none. */
	actionNotes: { key: "actionNotes", choices: "noteLevels", default: "all" },
	/** A tick: moves off the character's own turn aren't limited or counted. */
	offTurnFree: { key: "offTurnMovesFree", default: false },
	/** A tick: a short public line as each round ends, of who's reeling and who fell. */
	roundHeadline: { key: "roundHeadline", default: false }
});

/** Called as the budget dial changes, so what shows the round's half actions is redrawn. */
export const BUDGET_HOOK = `${SYSTEM_ID}.budgetDial`;

/** Redraws the combat tracker, and has the open turn panels redraw themselves (registerFluidInitiativeApp). */
function redrawBudget() {
	ui.combat?.render();
	Hooks.callAll(BUDGET_HOOK);
}

/**
 * A dial's setting now, or its default.
 * @param {keyof DIALS} which
 */
const read = (which) => safeSetting(DIALS[which].key, DIALS[which].default);

/**
 * A dial's level now.
 * @param {"budget"|"movement"|"npcCantAct"|"flatFooted"} which
 * @returns {"enforce"|"warn"|"off"}
 */
export const dial = (which) => dialLevel(read(which), DIALS[which].default);

/** Whether the round's half actions are shown now (the budget dial above off, M188). */
export const showsBudget = () => budgetShown(dial("budget"));

/**
 * What the budget dial does now with something done after the character has acted (lateVerdict, M188).
 * @param {boolean} late
 * @returns {"refuse"|"warn"|"pass"}
 */
export const lateAction = (late) => lateVerdict(dial("budget"), late);

/**
 * A tick dial now.
 * @param {"offTurnFree"|"roundHeadline"} which
 * @returns {boolean}
 */
export const tick = (which) => Boolean(read(which));

/**
 * How an action's note goes out now (the actionNotes dial).
 * @returns {{post: boolean, mode: "gm"|null}}
 */
export const actionNoteMode = () => noteMode(read("actionNotes"));

/**
 * The can't-act refusal's level for this actor, for the user here.
 * @param {Actor} actor
 * @returns {"enforce"|"warn"|"off"}
 */
export const cantActDial = (actor) => cantActLevel({
	gm: Boolean(game.user?.isGM), playerOwned: Boolean(actor?.hasPlayerOwner), setting: read("npcCantAct")
});

/** Called during init. */
export function registerDials() {
	const choices = {
		levels: Object.fromEntries(DIAL_LEVELS.map((level) => [level, `spycraft.bookends.levels.${level}`])),
		noteLevels: Object.fromEntries(NOTE_LEVELS.map((level) => [level, `spycraft.bookends.noteLevels.${level}`]))
	};
	for (const { key, choices: list, default: initial, onChange } of Object.values(DIALS)) {
		game.settings.register(SYSTEM_ID, key, {
			name: `spycraft.bookends.settings.${key}.name`,
			hint: `spycraft.bookends.settings.${key}.hint`,
			scope: "world",
			config: true,
			type: list ? String : Boolean,
			...(list ? { choices: choices[list] } : {}),
			default: initial,
			...(onChange ? { onChange } : {})
		});
	}
}
