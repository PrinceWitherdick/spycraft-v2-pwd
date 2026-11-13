/**
 * Marks that last the rest of a mission (module/rules/epochs.js).
 */
import { describe, expect, it } from "vitest";
import { markedIn } from "../../module/rules/epochs.js";

describe("markedIn", () => {
	it("holds a mark made in the mission given, whether its count is a number or text", () => {
		expect(markedIn({ mission: "3" }, "3")).toBe(true);
		expect(markedIn({ mission: 3 }, "3")).toBe(true);
		expect(markedIn({ mission: "3" }, 3)).toBe(true);
	});

	it("lets a mark from another mission go, and holds no mark without one", () => {
		expect(markedIn({ mission: "2" }, "3")).toBe(false);
		expect(markedIn(null, "3")).toBe(false);
		expect(markedIn({}, "3")).toBe(false);
		expect(markedIn({ mission: "" }, "")).toBe(false);
	});
});
