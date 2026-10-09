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

/**
 * Uses of feats and class abilities that come so many to a period, each
 * stamped with the period it was used in (module/rules/feat-uses.js).
 * @returns {foundry.data.fields.ArrayField}
 */
export function featUsesField() {
	return new fields.ArrayField(new fields.SchemaField({
		ref: new fields.StringField({ required: true, blank: false }),
		per: new fields.StringField({ required: true, blank: false }),
		epoch: new fields.StringField({ required: true, blank: true, initial: "" }),
		used: new fields.NumberField({ required: true, nullable: false, integer: true, min: 0, initial: 0 })
	}));
}

/**
 * A feat's stance the character is in (its rule's ref, "" for none) and the
 * marks feats' actions have set, each with the period it lasts and the
 * epoch it started in (module/actions/feat-rules.js).
 * @returns {object} Fields to spread into a schema.
 */
export function featStateFields() {
	return {
		stance: new fields.StringField({ required: true, blank: true, initial: "" }),
		marks: new fields.ArrayField(new fields.SchemaField({
			key: new fields.StringField({ required: true, blank: false }),
			ref: new fields.StringField({ required: true, blank: true, initial: "" }),
			per: new fields.StringField({ required: true, blank: false, initial: "round" }),
			until: new fields.StringField({ required: true, blank: true, initial: "" }),
			// An amount the player chose, such as Combat Expertise's trade (@markValue.<key> in formulas).
			value: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0 })
		}))
	};
}

/**
 * The marks in force: those set in the period that's still current (module/actions/feat-rules.js).
 * @param {{key: string, per: string, until: string}[]} marks
 * @param {Record<string, string>} now The current epoch of each period.
 * @returns {string[]}
 */
export function marksInForce(marks, now) {
	return (marks ?? []).filter((mark) => mark.until !== "" && now[mark.per] === mark.until).map((mark) => mark.key);
}

/**
 * The values of the marks in force, by key, for formulas (@markValue.<key>).
 * @param {{key: string, per: string, until: string, value: number}[]} marks
 * @param {Record<string, string>} now
 * @returns {Record<string, number>}
 */
export function markValues(marks, now) {
	return Object.fromEntries((marks ?? []).filter((mark) => mark.until !== "" && now[mark.per] === mark.until).map((mark) => [mark.key, mark.value ?? 0]));
}
