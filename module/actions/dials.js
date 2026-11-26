import { safeSetting } from "../settings.js";
import { DIAL_LEVELS, NOTE_LEVELS, cantActLevel, dialLevel, noteMode } from "../rules/dials.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * The fight's dials (M156): world settings that turn the system's automation down, on the GC Toolkit's Settings page
 * (module/rules/settings-tab.js). The rules are in module/rules/dials.js; the defaults are what the system did before.
 */

/** World settings, by what they read. */
export const DIALS = Object.freeze({
	/** The round's budget of actions (p325): refuse past it, warn (as before) or say nothing. */
	budget: "budgetDial",
	/** A player's movement limits (p327–328, p342–344): stop the move (as before), warn, or let it go. */
	movement: "movementDial",
	/** A tick: moves off the character's own turn aren't limited or counted. */
	offTurnFree: "offTurnMovesFree",
	/** The can't-act refusal for the GC's own characters (p342–344): refuse (as before), warn, or let them act. */
	npcCantAct: "npcCantActDial",
	/** Flat-footed as a fight starts (p325): apply it (as before), tell the GC, or leave it. */
	flatFooted: "flatFootedDial",
	/** A note in chat for each Aim, Brace, Press and the like: all (as before), the GC only, none. */
	actionNotes: "actionNotes",
	/** A tick: a short public line as each round ends, of who's reeling and who fell. */
	roundHeadline: "roundHeadline"
});

/** The dials' defaults: what the system did before they existed. */
const DEFAULTS = Object.freeze({
	budgetDial: "warn", movementDial: "enforce", npcCantActDial: "enforce", flatFootedDial: "enforce", actionNotes: "all"
});

/**
 * A dial's level now.
 * @param {"budget"|"movement"|"npcCantAct"|"flatFooted"} which
 * @returns {"enforce"|"warn"|"off"}
 */
export function dial(which) {
	const key = DIALS[which];
	return dialLevel(safeSetting(key, DEFAULTS[key]), DEFAULTS[key]);
}

/**
 * A tick dial now.
 * @param {"offTurnFree"|"roundHeadline"} which
 * @returns {boolean}
 */
export const tick = (which) => Boolean(safeSetting(DIALS[which], false));

/**
 * How an action's note goes out now (the actionNotes dial).
 * @returns {{post: boolean, mode: "gm"|null}}
 */
export const actionNoteMode = () => noteMode(safeSetting(DIALS.actionNotes, DEFAULTS.actionNotes));

/**
 * The can't-act refusal's level for this actor, for the user here.
 * @param {Actor} actor
 * @returns {"enforce"|"warn"|"off"}
 */
export const cantActDial = (actor) => cantActLevel({
	gm: Boolean(game.user?.isGM), playerOwned: Boolean(actor?.hasPlayerOwner), setting: safeSetting(DIALS.npcCantAct, DEFAULTS.npcCantActDial)
});

/** Called during init. */
export function registerDials() {
	const levels = Object.fromEntries(DIAL_LEVELS.map((level) => [level, `spycraft.bookends.levels.${level}`]));
	for (const key of [DIALS.budget, DIALS.movement, DIALS.npcCantAct, DIALS.flatFooted]) {
		game.settings.register(SYSTEM_ID, key, {
			name: `spycraft.bookends.settings.${key}.name`,
			hint: `spycraft.bookends.settings.${key}.hint`,
			scope: "world",
			config: true,
			type: String,
			choices: levels,
			default: DEFAULTS[key]
		});
	}
	game.settings.register(SYSTEM_ID, DIALS.actionNotes, {
		name: "spycraft.bookends.settings.actionNotes.name",
		hint: "spycraft.bookends.settings.actionNotes.hint",
		scope: "world",
		config: true,
		type: String,
		choices: Object.fromEntries(NOTE_LEVELS.map((level) => [level, `spycraft.bookends.noteLevels.${level}`])),
		default: DEFAULTS.actionNotes
	});
	for (const key of [DIALS.offTurnFree, DIALS.roundHeadline]) {
		game.settings.register(SYSTEM_ID, key, {
			name: `spycraft.bookends.settings.${key}.name`,
			hint: `spycraft.bookends.settings.${key}.hint`,
			scope: "world",
			config: true,
			type: Boolean,
			default: false
		});
	}
}
