/**
 * How modifiers combine (Stacking Modifiers, p94; the types, p98). Pure functions with no
 * Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 *
 * Every modifier is either named or unnamed. Of the named ones, only the best
 * bonus and the worst penalty of each type apply; unnamed modifiers all stack.
 */

/**
 * The named modifier types and the range each is defined over (p98).
 * Discretionary modifiers are special: only one applies to a check, so the GC
 * folds every circumstance into a single value within the range (p94).
 * Size has no one range (±16 for Defense and attacks, ±20 for hiding), so it
 * isn't clamped.
 */
export const MODIFIER_TYPES = Object.freeze({
	discretionary: { min: -4, max: 4 },
	insight: { min: 0, max: 6 },
	gear: { min: -4, max: 4 },
	morale: { min: -4, max: 4 },
	size: { min: -Infinity, max: Infinity },
	synergy: { min: -5, max: 5 }
});

/**
 * @typedef {object} Modifier
 * @property {number} value
 * @property {string} [type]   A key of MODIFIER_TYPES; anything else is unnamed.
 * @property {string} [label]  What it's for, for the chat card.
 */

/**
 * @typedef {Modifier & {applied: boolean}} StackedModifier
 */

/**
 * @param {number} value
 * @param {{min: number, max: number}} range
 * @returns {number} The value, kept within the range.
 */
export const clamp = (value, { min, max }) => Math.min(max, Math.max(min, value));

/**
 * A count from what was typed or stored: cut to a whole number, anything that
 * isn't a number counted as 0, and kept within bounds.
 * @param {unknown} value
 * @param {{min?: number, max?: number}} [range]
 * @returns {number}
 */
export const wholeNumber = (value, { min = 0, max = Infinity } = {}) => clamp(Math.trunc(Number(value)) || 0, { min, max });

/**
 * A DC or other whole number typed into a form, or null when it's blank or not a number.
 * @param {unknown} value
 * @returns {number|null}
 */
export function parseDc(value) {
	if (value === null || value === undefined || String(value).trim() === "") return null;
	const dc = Math.trunc(Number(value));
	return Number.isFinite(dc) ? dc : null;
}

/**
 * A count typed into a form (a rating, a Power Rating, money): parseDc's whole number, at least 0, or null when it's
 * blank or not a number.
 * @param {unknown} value
 * @returns {number|null}
 */
export const parseCount = (value) => {
	const count = parseDc(value);
	return count === null ? null : Math.max(0, count);
};

/**
 * The synergy range with a check whose maximum a feat raises (Always Get Your Man, Escape and Evasion Training, p208),
 * or nothing to change when it isn't raised.
 * @param {number|null|undefined} max
 * @returns {{ranges?: Record<string, {min: number, max: number}>}}
 */
export const synergyRanges = (max) => (Number(max) > MODIFIER_TYPES.synergy.max
	? { ranges: { synergy: { ...MODIFIER_TYPES.synergy, max: Math.trunc(Number(max)) } } } : {});

/**
 * Combine modifiers the book's way.
 * @param {Modifier[]} modifiers Zeroes are dropped.
 * @param {{ranges?: Record<string, {min: number, max: number}>}} [options] Types whose range a feat changes (synergyRanges).
 * @returns {{total: number, modifiers: StackedModifier[], byType: Record<string, number>}}
 *   `modifiers` keeps the input order and marks which ones count; `byType`
 *   gives each named type's net contribution.
 */
export function stackModifiers(modifiers, { ranges = {} } = {}) {
	const list = modifiers.filter((modifier) => modifier && Number.isFinite(modifier.value) && modifier.value !== 0)
		.map((modifier) => ({ ...modifier, applied: false }));
	const byType = {};
	let total = 0;

	for (const [type, standard] of Object.entries(MODIFIER_TYPES)) {
		const range = ranges[type] ?? standard;
		const ofType = list.filter((modifier) => modifier.type === type);
		if (!ofType.length) continue;
		let net;
		if (type === "discretionary") {
			// One discretionary modifier per check: the GC's circumstances add up, then stay within ±4.
			for (const modifier of ofType) modifier.applied = true;
			net = clamp(ofType.reduce((sum, modifier) => sum + modifier.value, 0), range);
		} else {
			// The best bonus and the worst penalty of the type.
			const best = ofType.filter((modifier) => modifier.value > 0).reduce((a, b) => (b.value > (a?.value ?? 0) ? b : a), null);
			const worst = ofType.filter((modifier) => modifier.value < 0).reduce((a, b) => (b.value < (a?.value ?? 0) ? b : a), null);
			if (best) best.applied = true;
			if (worst) worst.applied = true;
			net = clamp(best?.value ?? 0, range) + clamp(worst?.value ?? 0, range);
		}
		byType[type] = net;
		total += net;
	}

	for (const modifier of list) {
		if (modifier.type in MODIFIER_TYPES) continue;
		modifier.applied = true;
		total += modifier.value;
	}
	return { total, modifiers: list, byType };
}

/**
 * What one of stackModifiers' modifiers adds to the total, for the card's breakdown (p94, p98; F-123): nothing when it
 * doesn't count, and a named type's best bonus or worst penalty only up to its range. A discretionary one is shown as
 * it is, since the GC's circumstances are folded together.
 * @param {StackedModifier} modifier
 * @param {{ranges?: Record<string, {min: number, max: number}>}} [options] As for stackModifiers.
 * @returns {number}
 */
export function countedValue(modifier, { ranges = {} } = {}) {
	if (!modifier?.applied) return 0;
	const standard = MODIFIER_TYPES[modifier.type];
	if (!standard || modifier.type === "discretionary") return modifier.value;
	return clamp(modifier.value, ranges[modifier.type] ?? standard);
}

/**
 * A synergy bonus from ranks in another skill: +1 per 5 ranks, at most +5 (p94).
 * @param {number} ranks
 * @returns {number}
 */
export function synergyBonus(ranks) {
	return Math.min(5, Math.floor(Math.max(0, ranks) / 5));
}

/**
 * A target's Defense modifiers from rules, split into their dodge bonuses and the rest (F-220): a dodge bonus is lost
 * by a vulnerable character (p344), ignored by laser damage (p340) and halved by flechette rounds (p322), so it joins
 * the character's dodge bonus; the others stack as stackModifiers does. Dodge bonuses from rules add up, as Eye of the
 * Storm's +3 and +3 make +6 (p86).
 * @param {Modifier[]} modifiers
 * @returns {{dodge: number, plain: number}}
 */
export function dodgeApart(modifiers) {
	const values = (modifiers ?? []).map((modifier) => ({ ...modifier, value: Number(modifier.value) || 0 }));
	const dodge = values.filter((modifier) => modifier.type === "dodge" && modifier.value > 0).reduce((sum, modifier) => sum + modifier.value, 0);
	return { dodge, plain: stackModifiers(values.filter((modifier) => !(modifier.type === "dodge" && modifier.value > 0))).total };
}
