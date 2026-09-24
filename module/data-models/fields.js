const fields = foundry.data.fields;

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

/**
 * A score with a current value and a maximum. Foundry treats `{value, max}`
 * pairs as token bar attributes. The value may drop below zero, as wounds do.
 * @param {number} [initial=0] Starting value for both halves.
 */
export function trackField(initial = 0) {
	return new fields.SchemaField({
		value: signedField(initial),
		max: countField({ initial })
	});
}

/** Free text that may be left blank. */
export function textField() {
	return new fields.StringField({ required: true, blank: true, initial: "" });
}

/** Rich text edited with ProseMirror. */
export function htmlField() {
	return new fields.HTMLField({ required: true, blank: true, initial: "" });
}
