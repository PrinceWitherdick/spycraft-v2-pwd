import { describe, expect, it } from "vitest";
import { CATALOG_SOURCES } from "../../module/rules/catalog.js";
import { CATEGORY_LETTERS } from "../../module/config.js";
import { PICKED_TYPES } from "../../module/rules/gear.js";
import { GEAR_PICKER_TABS, anotherButton, pickButton, pickerRowShown, pickerTab } from "../../module/rules/gear-picker.js";

const tabKeys = GEAR_PICKER_TABS.map((tab) => tab.key);

describe("a picker row's button", () => {
	const tooltip = (pressed) => (pressed ? "put back" : "take");
	const item = { id: "held", system: { pick: { source: "team" } } };

	it("is pressed for the source the item is held under, and carries the item either way", () => {
		expect(pickButton("team", "Team", item, tooltip)).toEqual({ source: "team", label: "Team", pressed: true, tooltip: "put back", itemId: "held" });
		expect(pickButton("mission", "Mission", item, tooltip)).toEqual({ source: "mission", label: "Mission", pressed: false, tooltip: "take", itemId: "held" });
	});

	it("is up with no item id when nothing is held", () => {
		expect(pickButton("team", "Team", undefined, tooltip)).toEqual({ source: "team", label: "Team", pressed: false, tooltip: "take", itemId: "" });
	});

	it("for another copy is up and names no item, so a new one is made", () => {
		expect(anotherButton("mission", "Another", "one more")).toEqual({ source: "mission", label: "Another", pressed: false, tooltip: "one more", itemId: "" });
	});
});

describe("the gear picker's tabs", () => {
	it("each draw their filters from one of the catalog browser's lists", () => {
		const lists = new Set(CATALOG_SOURCES.map((source) => source.key));
		for (const tab of GEAR_PICKER_TABS) {
			expect(lists.has(tab.list), tab.key).toBe(true);
			expect(tab.groups, tab.key).toContain("caliber");
		}
		expect(new Set(tabKeys).size).toBe(tabKeys.length);
	});

	it("give every gear category letter (p213) and every picked type a tab", () => {
		for (const letter of CATEGORY_LETTERS) expect(tabKeys).toContain(pickerTab("gear", letter));
		for (const type of PICKED_TYPES) expect(tabKeys).toContain(pickerTab(type, ""));
	});

	it("file gear by its category, and kits, gadgets, weapons, armor and vehicles by type", () => {
		expect(pickerTab("gear", "E")).toBe("electronic");
		expect(pickerTab("gear", "S")).toBe("security");
		expect(pickerTab("gear", "T")).toBe("tradecraft");
		expect(pickerTab("gear", "R")).toBe("resource");
		expect(pickerTab("gear", "G")).toBe("gadgets");
		expect(pickerTab("mechanism", "G")).toBe("gadgets");
		expect(pickerTab("kit", "")).toBe("kits");
		expect(pickerTab("weapon", "handgun")).toBe("weapons");
		expect(pickerTab("armor", "")).toBe("armor");
		expect(pickerTab("vehicle", "")).toBe("vehicles");
	});

	it("file gear with no known category under Tradecraft", () => {
		expect(pickerTab("gear", "")).toBe("tradecraft");
		expect(pickerTab("gear", "Q")).toBe("tradecraft");
	});
});

describe("which rows the gear picker shows", () => {
	const row = { search: "glock 17 service pistol handgun", facets: { caliber: "1", proficiency: "handgun" } };
	const fits = { fits: true, held: false };
	const tooBig = { fits: false, held: false };

	it("shows everything with no filter", () => {
		expect(pickerRowShown(row, tooBig)).toBe(true);
	});

	it("matches every word of the search", () => {
		expect(pickerRowShown(row, fits, { query: "pistol glock" })).toBe(true);
		expect(pickerRowShown(row, fits, { query: "rifle" })).toBe(false);
	});

	it("applies the chosen chips", () => {
		expect(pickerRowShown(row, fits, { active: { caliber: "1" } })).toBe(true);
		expect(pickerRowShown(row, fits, { active: { caliber: "2" } })).toBe(false);
		expect(pickerRowShown(row, fits, { active: { caliber: "" } })).toBe(true);
	});

	it("hides what wouldn't fit only when asked, and never what's held", () => {
		expect(pickerRowShown(row, tooBig, { fitsOnly: true })).toBe(false);
		expect(pickerRowShown(row, fits, { fitsOnly: true })).toBe(true);
		expect(pickerRowShown(row, { fits: false, held: true }, { fitsOnly: true })).toBe(true);
	});

	it("lets the search hide even what's held", () => {
		expect(pickerRowShown(row, { fits: false, held: true }, { query: "rifle", fitsOnly: true })).toBe(false);
	});
});
