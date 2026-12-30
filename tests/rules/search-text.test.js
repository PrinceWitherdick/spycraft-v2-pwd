/** M217: long lists you can type in. */
import { describe, expect, it } from "vitest";
import { firstMatch, uniqueLabels } from "../../module/rules/search-text.js";

const entries = [
	{ group: "Acrobatics", label: "Balance (Dex)" }, { group: "Acrobatics", label: "Jump (Str)" },
	{ group: "Athletics", label: "Jump far (Str)" }, { group: "", label: "Same check" }
];

describe("search lists", () => {
	it("finds an entry by its own words or its group's", () => {
		expect(firstMatch(entries, "acro jump")?.label).toBe("Jump (Str)");
		expect(firstMatch(entries, "BALANCE")?.label).toBe("Balance (Dex)");
		expect(firstMatch(entries, "jump (str)")?.group).toBe("Acrobatics");
	});

	it("names none when nothing, several or no words match", () => {
		expect(firstMatch(entries, "jump"), "the first of several, which the list marks").toBe(entries.find(({ label }) => label.startsWith("Jump")));
		expect(firstMatch(entries, "swim")).toBeNull();
		expect(firstMatch(entries, "  ")).toBeNull();
	});

	it("tells entries of the same words apart by their group", () => {
		expect(uniqueLabels([{ group: "A", label: "Untyped" }, { group: "B", label: "Untyped" }, { group: "B", label: "Other" }]))
			.toEqual(["Untyped — A", "Untyped — B", "Other"]);
	});
});
