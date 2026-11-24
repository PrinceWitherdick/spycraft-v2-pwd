import { compareText } from "../../i18n.js";

/**
 * The builder's feat list sorted by its Feat and Tree column headings (templates/apps/builder/feats.hbs). It needs no
 * running game, so it's tested on its own (tests/rules/builder-feat-sort.test.js).
 */

/** The columns that sort, and what each sorts by: a tree's feats by name within it. */
export const FEAT_SORTS = Object.freeze({
	name: (a, b) => compareText(a.name, b.name),
	tree: (a, b) => compareText(a.treeLabel, b.treeLabel) || compareText(a.name, b.name)
});

const SORT_ICONS = Object.freeze({ none: "fa-sort", ascending: "fa-sort-up", descending: "fa-sort-down" });

/**
 * The feat list in the order its sorted column asks, or as the catalog has it when none is.
 * @param {{name: string, treeLabel: string}[]} rows
 * @param {{sort?: string, descending?: boolean}} filter
 * @returns {object[]} A new array.
 */
export function sortFeats(rows, { sort, descending } = {}) {
	const compare = FEAT_SORTS[sort];
	if (!compare) return [...rows];
	return [...rows].sort((a, b) => (descending ? compare(b, a) : compare(a, b)));
}

/**
 * The column headings: each sorting one's state, for aria-sort and its arrow.
 * @param {{sort?: string, descending?: boolean}} filter
 * @returns {Record<string, {state: "ascending"|"descending"|"none", icon: string}>}
 */
export function featSortHeadings({ sort, descending } = {}) {
	return Object.fromEntries(Object.keys(FEAT_SORTS).map((key) => {
		const state = key !== sort ? "none" : descending ? "descending" : "ascending";
		return [key, { state, icon: SORT_ICONS[state] }];
	}));
}

/**
 * Whether the feat list shows a feat under its filter.
 * @param {{name: string, tree: string, met: boolean, taken: boolean}} feat
 * @param {{search: string, tree: string, available: boolean}} filter
 * @returns {boolean}
 */
export function featShown(feat, filter) {
	if (filter.tree && feat.tree !== filter.tree) return false;
	if (filter.available && (!feat.met || feat.taken)) return false;
	return !filter.search || feat.name.toLowerCase().includes(filter.search.toLowerCase());
}
