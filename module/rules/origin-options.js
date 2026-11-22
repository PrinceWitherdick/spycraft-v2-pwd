/**
 * An origin's options (M112): Test Subject's 2 NPC qualities (p27), each picked from a list with rules of its own, and
 * some asking a pick of their own, such as camouflaged's terrain (p448). module/rules/feat-rules.js heldOrigins makes
 * each option picked a rule source. Pure functions with no Foundry dependency. Page numbers are PDF page indexes
 * (printed page + 2).
 */

import { RESISTANCE_TARGETS } from "./feat-rules.js";
import { NATURAL_ATTACKS, TERRAINS } from "./npc-qualities.js";

/**
 * What an option's own pick may be, by its `picks.kind`, each with where its label is:
 * - `terrain`: camouflaged's terrain type (p448);
 * - `resistance`: damage resistance's damage type, as the derived resistance it raises ("fireResistance"; p449);
 * - `naturalAttack`: natural attack's row of Table 7.12 (p451; M138).
 */
export const ORIGIN_PICK_KINDS = Object.freeze({
	terrain: { values: TERRAINS, label: (value) => `spycraft.npc.terrains.${value}` },
	naturalAttack: { values: Object.freeze(Object.keys(NATURAL_ATTACKS)), label: (value) => `spycraft.npc.naturalAttacks.${value}` },
	resistance: { values: Object.freeze(Object.keys(RESISTANCE_TARGETS)), label: (value) => `spycraft.damageTypes.${RESISTANCE_TARGETS[value]}` }
});

/**
 * The values an option's own pick may take.
 * @param {string} kind
 * @returns {string[]}
 */
export const originPickValues = (kind) => [...(ORIGIN_PICK_KINDS[kind]?.values ?? [])];

/**
 * The player's picks, one a slot, as many slots as the origin offers: each slot's option and own pick, blank where
 * nothing is picked yet.
 * @param {{optionCount?: number, picks?: {option?: string, pick?: string}[]}} origin
 * @returns {{option: string, pick: string}[]}
 */
export function originPickSlots(origin) {
	const count = Math.max(0, Number(origin?.optionCount) || 0);
	return Array.from({ length: count }, (_, index) => ({ option: origin.picks?.[index]?.option ?? "", pick: origin.picks?.[index]?.pick ?? "" }));
}

/**
 * What's wrong with an origin's picks (p27): slots still open, an option picked twice or not offered, an option's own
 * pick missing or not one it may take, and picks beyond the count.
 * @param {{name: string, options?: object[], optionCount?: number, picks?: {option: string, pick?: string}[]}} origin
 * @returns {{open: number, problems: number}}
 */
export function originPickProblems(origin) {
	const count = Math.max(0, Number(origin?.optionCount) || 0);
	if (!count) return { open: 0, problems: 0 };
	const offered = new Map((origin.options ?? []).map((option) => [option.key, option]));
	const picks = (origin.picks ?? []).filter((entry) => entry?.option);
	const seen = new Set();
	let problems = Math.max(0, picks.length - count);
	for (const { option, pick = "" } of picks.slice(0, count)) {
		const entry = offered.get(option);
		if (!entry || seen.has(option)) problems++;
		else if (entry.picks?.count > 0 && !originPickValues(entry.picks.kind).includes(pick)) problems++;
		seen.add(option);
	}
	return { open: Math.max(0, count - picks.length), problems };
}

/**
 * An origin's picks with one slot changed: its option (which clears that slot's own pick) or its own pick. The list
 * runs to the origin's count, blank slots kept so the others stay where they are.
 * @param {{optionCount?: number, picks?: object[]}} origin
 * @param {number} slot
 * @param {"option"|"pick"} part
 * @param {string} value
 * @returns {{option: string, pick: string}[]}
 */
export function withOriginPick(origin, slot, part, value) {
	const slots = originPickSlots(origin);
	if (!slots[slot]) return slots;
	slots[slot] = part === "pick" ? { ...slots[slot], pick: value ?? "" } : { option: value ?? "", pick: "" };
	return slots;
}
