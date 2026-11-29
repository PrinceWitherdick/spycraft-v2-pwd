/**
 * The skill check dialog's read-out and Advanced fold (M184): the roll as it stands, as words, and how many of the
 * fold's controls stand off their standard values. Taking 10 or 20 puts that number in place of the die (p99–100).
 */

/** The minus sign the system's `signed` helper writes (module/i18n.js). */
const MINUS = "−";

/**
 * @param {object} input
 * @param {0|10|20|number} [input.take=0] 10 or 20 to take that, else the die is rolled.
 * @param {number|null} [input.bonus=null] The check's bonus, or null when there's none yet (no attribute chosen).
 * @returns {string} "1d20 + 10", "10 + 10", "1d20 − 2", or "1d20" with a null bonus.
 */
export function readoutFormula({ take = 0, bonus = null } = {}) {
	const base = take === 10 || take === 20 ? String(take) : "1d20";
	if (bonus === null || !Number.isFinite(bonus)) return base;
	return `${base} ${bonus < 0 ? MINUS : "+"} ${Math.abs(bonus)}`;
}

/**
 * How many of a form's controls stand off their standard values: a ticked box, a number that isn't 0 or empty, a select
 * not on its first option. A control may name its own standard instead (`standard`: a box's "on" when it starts
 * ticked as standard, such as an attack's Finesse; a field's value otherwise). Hidden controls, and those under a hidden
 * ancestor, don't count.
 * @param {{type: string, value: string, checked: boolean, first: string|null, hidden: boolean, standard?: string|null}[]} fields
 * @returns {number}
 */
export function offStandard(fields) {
	return fields.filter((field) => {
		if (field.hidden || field.type === "hidden") return false;
		const boxed = field.type === "checkbox" || field.type === "radio";
		if (field.standard != null) return boxed ? Boolean(field.checked) !== (field.standard === "on") : String(field.value ?? "") !== field.standard;
		if (boxed) return Boolean(field.checked);
		if (field.type === "number") return field.value !== "" && field.value != null && Number(field.value) !== 0;
		if (field.type?.startsWith("select")) return field.first !== null && field.value !== field.first;
		return false;
	}).length;
}

/**
 * Whether a check taken as 10 or 20 meets its DC: no die, so the result is known (p99–100).
 * @param {object} input
 * @param {number} [input.take=0]
 * @param {number|null} input.bonus
 * @param {number|null} input.dc
 * @returns {"meets"|"short"|null} Null when the die is rolled or there's no DC or bonus.
 */
export function takeOutcome({ take = 0, bonus, dc }) {
	if (take !== 10 && take !== 20) return null;
	if (bonus === null || bonus === undefined || !Number.isFinite(bonus) || dc === null || dc === undefined || !Number.isFinite(dc)) return null;
	return take + bonus >= dc ? "meets" : "short";
}
