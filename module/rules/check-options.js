/**
 * Which of the skill check dialog's Advanced controls the chosen check takes (M187; templates/dialogs/check.hbs). A
 * control a check doesn't take does nothing on it, so the dialog hides it and puts it back to its standard value. Each
 * rule here is the test rollSkillCheck (module/actions/check.js) makes of the control's value, so the dialog and the roll
 * agree. The player picks no mode: the check's row sets it, an untyped check's is active, and a GC's request or a group
 * may force one (p91). Pure functions with no Foundry dependency. Page numbers are PDF pages (printed page + 2).
 */
import { PRICED_LEVELS } from "./check-fields.js";
import { takesGear } from "./gear.js";

/**
 * Whether a check may be asked for as a Cross-Check made actively (p103): only one not already active, whose mode nothing
 * else sets.
 * @param {object|null} row The Table 2.9 row, or null for an untyped check.
 * @param {object} context
 * @param {string|null} [context.forced] A mode the GC's request or a group role sets.
 * @param {boolean} [context.crossCheck] crossCheckFor(row, effects, group).
 * @returns {boolean}
 */
export const crossCheckOffered = (row, { forced = null, crossCheck = false }) => !forced && Boolean(crossCheck) && !(row?.modes ?? []).includes("active");

/**
 * Which of the roll dialog's controls the chosen check takes. A control not listed is always shown.
 * @param {object|null} row The Table 2.9 row, or null for an untyped check.
 * @param {object} [context]
 * @param {string|null} [context.forced] A mode the GC's request or a group role sets.
 * @param {string} [context.mode] The mode the roll would be made in (checkModeFor's answer).
 * @param {boolean} [context.crossCheck] crossCheckFor(row, effects, group).
 * @param {string[]} [context.tags] The tags the check carries as made: the row's, plus those it gains.
 * @param {boolean} [context.bribeable] The roll may be swapped for a Bribe at all (rollSkillCheck's `bribeable`, less its
 *   tag test).
 * @param {boolean} [context.building] The roll sizes its own investment (not a Complex Task's).
 * @returns {{crossCheck: boolean, useDisposition: boolean, gearGrade: boolean, bribeInstead: boolean, buildSize: boolean,
 *   hailMaryActive: boolean}}
 */
export function checkOptionsShown(row, { forced = null, mode = "active", crossCheck = false, tags = row?.tags ?? [], bribeable = false, building = false } = {}) {
	return {
		crossCheck: crossCheckOffered(row, { forced, crossCheck }),
		// Only a Disposition-tagged check reads the target's disposition (p459).
		useDisposition: tags.includes("DSP"),
		// A kit's grade counts only on a check made with gear (p103, p215).
		gearGrade: takesGear(row, tags),
		// A Bribe in place of a Bribe-tagged check (p103).
		bribeInstead: Boolean(bribeable) && tags.includes("BRB"),
		// The levels whose item's Size the roll asks for (p103); "special" sizes its own.
		buildSize: Boolean(building) && PRICED_LEVELS.includes(row?.pji),
		// Four dice make a passive or secret check active, even one the GC made so; an active check has nothing to buy (p65).
		hailMaryActive: mode !== "active"
	};
}
