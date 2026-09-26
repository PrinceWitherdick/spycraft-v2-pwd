import { ATTRIBUTES } from "../config.js";
import { EXPOSURE_TYPES } from "../rules/attribute-damage.js";

const fields = foundry.data.fields;

/** The health tracks stored as damage taken. */
export const HEALTH_TRACKS = Object.freeze(["vitality", "wounds"]);

/**
 * The update that sets a health track's current value, as damage taken.
 * Neither goes above its maximum; wounds may drop below 0.
 * @param {{vitality: {max: number}, wounds: {max: number}}} system An agent's or NPC's data, maximums derived.
 * @param {"vitality"|"wounds"} track
 * @param {number} value
 * @returns {object}
 */
export function healthUpdate(system, track, value) {
	return { [`system.${track}.damage`]: Math.max(0, system[track].max - Math.trunc(value)) };
}

/**
 * A whole number that never drops below zero.
 * @param {object} [options]
 * @param {number} [options.initial=0]
 * @param {number} [options.max]
 */
export function countField({ initial = 0, max } = {}) {
	return new fields.NumberField({ required: true, nullable: false, integer: true, min: 0, max, initial });
}

/**
 * A whole number that may go negative, such as a modifier or wound points
 * below zero.
 * @param {number} [initial=0]
 */
export function signedField(initial = 0) {
	return new fields.NumberField({ required: true, nullable: false, integer: true, initial });
}

/** Free text that may be left blank. */
export function textField() {
	return new fields.StringField({ required: true, blank: true, initial: "" });
}

/** Rich text edited with ProseMirror. */
export function htmlField() {
	return new fields.HTMLField({ required: true, blank: true, initial: "" });
}

/**
 * Critical injuries still healing (Table 5.5, p334): the row's key, missions
 * left (0 heals at the end of the scene), and the attribute an internal
 * rupture or brain damage lowered.
 */
export function injuriesField() {
	return new fields.ArrayField(new fields.SchemaField({
		key: new fields.StringField({ required: true, blank: false, initial: "bleeding" }),
		missions: countField(),
		attribute: textField()
	}));
}

/**
 * Attribute damage (p19): temporary points, which heal at the end of the
 * mission, and permanent ones, which only surgery heals, by attribute.
 */
export function attributeDamageField() {
	return new fields.SchemaField(Object.fromEntries(ATTRIBUTES.map((key) => [
		key,
		new fields.SchemaField({ temporary: countField(), permanent: countField() })
	])));
}

/**
 * Uninterrupted cold and heat damage from the source the character is in
 * now (p336, p339). It ends when they escape it.
 */
export function exposureField() {
	return new fields.SchemaField(Object.fromEntries(EXPOSURE_TYPES.map((type) => [type, countField()])));
}
