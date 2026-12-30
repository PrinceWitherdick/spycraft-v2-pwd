/**
 * Finding an entry of a long list by what's typed (module/apps/search-select.js; M217).
 */

import { matchesSearch, searchIndex } from "./catalog.js";

/**
 * Each entry's label, told from any other of the same words by its group: "Untyped (Dex) — Acrobatics".
 * @param {{group: string, label: string}[]} entries
 * @returns {string[]}
 */
export function uniqueLabels(entries) {
	const counts = new Map();
	for (const { label } of entries) counts.set(label, (counts.get(label) ?? 0) + 1);
	return entries.map(({ group, label }) => (group && counts.get(label) > 1 ? `${label} — ${group}` : label));
}

/**
 * The entry some typed words name: the one with just that label, or else the only one whose group and label hold every
 * word. Null when none does, or several do.
 * @template {{group: string, label: string}} T
 * @param {T[]} entries
 * @param {string} typed
 * @returns {T|null}
 */
export function onlyMatch(entries, typed) {
	const text = String(typed ?? "").trim();
	if (!text) return null;
	const exact = entries.find(({ label }) => label.toLocaleLowerCase() === text.toLocaleLowerCase());
	if (exact) return exact;
	const found = entries.filter(({ group, label }) => matchesSearch(searchIndex(group, label), text));
	return found.length === 1 ? found[0] : null;
}
