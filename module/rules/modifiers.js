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
 * Combine modifiers the book's way.
 * @param {Modifier[]} modifiers Zeroes are dropped.
 * @returns {{total: number, modifiers: StackedModifier[], byType: Record<string, number>}}
 *   `modifiers` keeps the input order and marks which ones count; `byType`
 *   gives each named type's net contribution.
 */
export function stackModifiers(modifiers) {
	const list = modifiers.filter((modifier) => modifier && Number.isFinite(modifier.value) && modifier.value !== 0)
		.map((modifier) => ({ ...modifier, applied: false }));
	const byType = {};
	let total = 0;

	for (const [type, range] of Object.entries(MODIFIER_TYPES)) {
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
 * A synergy bonus from ranks in another skill: +1 per 5 ranks, at most +5 (p94).
 * @param {number} ranks
 * @returns {number}
 */
export function synergyBonus(ranks) {
	return Math.min(5, Math.floor(Math.max(0, ranks) / 5));
}
