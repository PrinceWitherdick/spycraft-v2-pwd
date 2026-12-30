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
 * The entry some typed words name: the one with just that label, or else the first whose group and label hold every
 * word, which is the one the open list marks. Null when none does.
 * @template {{group: string, label: string}} T
 * @param {T[]} entries
 * @param {string} typed
 * @returns {T|null}
 */
export function firstMatch(entries, typed) {
	const text = String(typed ?? "").trim();
	if (!text) return entries.find(({ label }) => !label) ?? null;
	const exact = entries.find(({ label }) => label.toLocaleLowerCase() === text.toLocaleLowerCase());
	if (exact) return exact;
	return entries.find(({ group, label }) => label && matchesSearch(searchIndex(group, label), text)) ?? null;
}
