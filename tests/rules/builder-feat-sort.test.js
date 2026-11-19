import { describe, expect, it } from "vitest";
import { featSortHeadings, sortFeats } from "../../module/apps/agent-builder/feat-sort.js";

const ROWS = [
	{ name: "Cleave Basics", treeLabel: "Melee Combat" },
	{ name: "Accurate", treeLabel: "Ranged Combat" },
	{ name: "Bullseye", treeLabel: "Ranged Combat" },
	{ name: "Ambush", treeLabel: "Melee Combat" }
];
const names = (rows) => rows.map((row) => row.name);

describe("the builder's feat list sorts by its Feat and Tree columns", () => {
	it("keeps the catalog's order until a column is sorted", () => {
		expect(names(sortFeats(ROWS, {}))).toEqual(names(ROWS));
		expect(names(sortFeats(ROWS, { sort: "" }))).toEqual(names(ROWS));
	});

	it("sorts by name, A to Z or Z to A", () => {
		expect(names(sortFeats(ROWS, { sort: "name" }))).toEqual(["Accurate", "Ambush", "Bullseye", "Cleave Basics"]);
		expect(names(sortFeats(ROWS, { sort: "name", descending: true }))).toEqual(["Cleave Basics", "Bullseye", "Ambush", "Accurate"]);
	});

	it("sorts by tree, each tree's feats by name", () => {
		expect(names(sortFeats(ROWS, { sort: "tree" }))).toEqual(["Ambush", "Cleave Basics", "Accurate", "Bullseye"]);
		expect(names(sortFeats(ROWS, { sort: "tree", descending: true }))).toEqual(["Bullseye", "Accurate", "Cleave Basics", "Ambush"]);
	});

	it("leaves the list it was given alone", () => {
		const rows = [...ROWS];
		sortFeats(rows, { sort: "name" });
		expect(rows).toEqual(ROWS);
	});

	it("marks the sorted heading for aria-sort and its arrow", () => {
		expect(featSortHeadings({})).toEqual({
			name: { state: "none", icon: "fa-sort" },
			tree: { state: "none", icon: "fa-sort" }
		});
		expect(featSortHeadings({ sort: "tree", descending: true })).toEqual({
			name: { state: "none", icon: "fa-sort" },
			tree: { state: "descending", icon: "fa-sort-down" }
		});
		expect(featSortHeadings({ sort: "name" }).name).toEqual({ state: "ascending", icon: "fa-sort-up" });
	});
});
