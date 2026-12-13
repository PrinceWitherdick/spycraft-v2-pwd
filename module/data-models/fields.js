import { ATTRIBUTES } from "../config.js";
import { EXPOSURE_TYPES } from "../rules/attribute-damage.js";
import { LIMBS, typedHealth } from "../rules/damage.js";

const fields = foundry.data.fields;

/** The health tracks stored as damage taken. */
export const HEALTH_TRACKS = Object.freeze(["vitality", "wounds"]);

/**
 * The update that sets a health track's current value, as damage taken.
 * Neither goes above its maximum; wounds may drop below 0, and vitality typed below 0 goes on into wounds.
 * @param {{vitality: {max: number}, wounds: {max: number}}} system An agent's or NPC's data, maximums derived.
 * @param {"vitality"|"wounds"} track
 * @param {number} value
 * @returns {object}
 */
export function healthUpdate(system, track, value) {
	// Vitality typed below 0 is damage past it, which goes to wounds (p333; F-021).
	const woundsDamage = Number.isFinite(system.wounds?.damage) ? system.wounds.damage : null;
	const damage = typedHealth(track, value, { max: system[track].max, woundsDamage });
	return Object.fromEntries(Object.entries(damage).map(([key, amount]) => [`system.${key}.damage`, amount]));
}

/**
 * An update that sets some of a document's system fields.
 * @param {Record<string, unknown>} fields By the field's key under system.
 * @returns {Record<string, unknown>} By `system.<key>`.
 */
export const systemFields = (fields) => Object.fromEntries(Object.entries(fields).map(([key, value]) => [`system.${key}`, value]));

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
 * left (0 heals at the end of the scene), the attribute an internal
 * rupture or brain damage lowered, and the limb a broken or maimed limb is,
 * which the GC picks: an arm, or a leg ("" while unknown).
 */
export function injuriesField() {
	return new fields.ArrayField(new fields.SchemaField({
		key: new fields.StringField({ required: true, blank: false, initial: "bleeding" }),
		missions: countField(),
		attribute: textField(),
		limb: new fields.StringField({ required: true, blank: true, initial: "", choices: ["", ...LIMBS] })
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
			value: new fields.NumberField({ required: true, nullable: false, integer: true, initial: 0 }),
			// The round a mark for 1 full round was set in: it ends as the character's count comes round in a later one
			// (Darting Weapon's −2, p180; M74, module/rules/strikes.js fullRoundMarksKept).
			round: new fields.NumberField({ required: true, nullable: true, integer: true, initial: null })
		}))
	};
}

/**
 * A feat's, class ability's or gear item's rules (module/rules/feat-rules.js, module/rules/gear-rules.js):
 * modifiers, effects and notes, each a plain object the pack tests check (ruleProblems).
 */
export function rulesField() {
	return new fields.ArrayField(new fields.ObjectField());
}
