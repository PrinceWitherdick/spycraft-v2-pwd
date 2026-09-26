import { PERSONAL_SHIFT_LIMIT } from "../rules/disposition.js";

const fields = foundry.data.fields;

/** The natures black and white gives every character (p408). */
export const NATURES = Object.freeze(["good", "evil"]);

/** Black and white's nature (p408): "good", "evil" or "" when the quality isn't in play. */
export function natureField() {
	return new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...NATURES] });
}

/**
 * How others fare against a player character or villain, who have no
 * disposition of their own (p460): per character, the steps shifted, −2 to 2.
 * They last until the scene ends.
 */
export function personalShiftsField() {
	return new fields.ArrayField(new fields.SchemaField({
		actor: new fields.StringField({ required: true, blank: false }),
		level: new fields.NumberField({ required: true, nullable: false, integer: true, min: -PERSONAL_SHIFT_LIMIT, max: PERSONAL_SHIFT_LIMIT, initial: 0 })
	}));
}

/**
 * @param {{personalShifts?: {actor: string, level: number}[]}} system
 * @param {string} actorId
 * @returns {number} How the character stands with this one (p460), 0 if nothing has shifted.
 */
export const personalShiftToward = (system, actorId) => system.personalShifts?.find((entry) => entry.actor === actorId)?.level ?? 0;
