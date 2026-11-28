import { safeSetting } from "../settings.js";
import { DIAL_LEVELS, NOTE_LEVELS, cantActLevel, dialLevel, noteMode } from "../rules/dials.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * The fight's dials (M156): world settings that turn the system's automation down, on the GC Toolkit's Settings page
 * (module/rules/settings-tab.js). The rules are in module/rules/dials.js; the defaults are what the system did before.
 */

/**
 * The dials, by what they read: each one's world setting, kind and default (what the system did before they existed).
 * In the order they're registered.
 */
const DIALS = Object.freeze({
	/** The round's budget of actions (p325): refuse past it, warn (as before) or say nothing. */
	budget: { key: "budgetDial", choices: "levels", default: "warn" },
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
	for (const { key, choices: list, default: initial } of Object.values(DIALS)) {
		game.settings.register(SYSTEM_ID, key, {
			name: `spycraft.bookends.settings.${key}.name`,
			hint: `spycraft.bookends.settings.${key}.hint`,
			scope: "world",
			config: true,
			type: list ? String : Boolean,
			...(list ? { choices: choices[list] } : {}),
			default: initial
		});
	}
}
