import { describe, expect, it } from "vitest";
import { checkOptionsShown, crossCheckOffered } from "../../module/rules/check-options.js";
import { CHECKS } from "../../module/rules/checks-table.js";
import { checkMode } from "../../module/rules/checks.js";

const activeOnly = { modes: ["active"], tags: [] };
const secretOnly = { modes: ["secret"], tags: [] };
const either = { modes: ["active", "secret"], tags: [] };

describe("the mode with no choice made (M187)", () => {
	it("gives every row the mode the old dialog's standard \"active\" gave it, so dropping the choice changes no roll", () => {
		// No row lists active after another mode, so its first mode is what "active" chosen gave it.
		for (const entry of CHECKS) {
			expect(entry.modes.indexOf("active"), entry.key).toBeLessThanOrEqual(0);
			expect(checkMode(entry, undefined)).toBe(checkMode(entry, "active"));
		}
		expect(checkMode(null, undefined), "an untyped check").toBe("active");
	});
});

describe("crossCheckOffered (p103)", () => {
	it("offers a Cross-Check made actively only of a check not already active, with no mode forced", () => {
		expect(crossCheckOffered(secretOnly, { crossCheck: true })).toBe(true);
		expect(crossCheckOffered(secretOnly, { crossCheck: false }), "not a Cross-Check").toBe(false);
		expect(crossCheckOffered(secretOnly, {}), "crossCheck left out").toBe(false);
		expect(crossCheckOffered(activeOnly, { crossCheck: true }), "already active").toBe(false);
		expect(crossCheckOffered(either, { crossCheck: true }), "may be made active").toBe(false);
		expect(crossCheckOffered(secretOnly, { crossCheck: true, forced: "secret" }), "a forced mode").toBe(false);
		expect(crossCheckOffered(null, { crossCheck: true }), "an untyped check").toBe(true);
	});
});

describe("checkOptionsShown", () => {
	it("asks for a Cross-Check made actively only of a Cross-Check not already active, and not when the mode is forced", () => {
		expect(checkOptionsShown(secretOnly, { crossCheck: true }).crossCheck).toBe(true);
		expect(checkOptionsShown(secretOnly, { crossCheck: false }).crossCheck).toBe(false);
		expect(checkOptionsShown(either, { crossCheck: true }).crossCheck).toBe(false);
		expect(checkOptionsShown(secretOnly, { crossCheck: true, forced: "secret" }).crossCheck).toBe(false);
	});
	it("shows the disposition box only on a Disposition-tagged check", () => {
		expect(checkOptionsShown({ ...activeOnly, tags: ["DSP"] }).useDisposition).toBe(true);
		expect(checkOptionsShown(activeOnly).useDisposition).toBe(false);
		expect(checkOptionsShown(null, { tags: ["DSP"] }).useDisposition).toBe(true);
	});
	it("reads the tags as made, so a tag the check gains or loses counts", () => {
		expect(checkOptionsShown({ ...activeOnly, tags: ["DSP"] }, { tags: [] }).useDisposition).toBe(false);
		expect(checkOptionsShown(activeOnly, { tags: ["GER"] }).gearGrade).toBe(true);
	});
	it("shows the gear grade only on a check made with gear", () => {
		expect(checkOptionsShown({ ...activeOnly, tags: ["GER"] }).gearGrade).toBe(true);
		expect(checkOptionsShown({ ...activeOnly, tags: ["GRO"] }).gearGrade).toBe(true);
		expect(checkOptionsShown({ ...activeOnly, tags: [], gearBonus: "Climbing Kit" }).gearGrade).toBe(true);
		expect(checkOptionsShown(activeOnly).gearGrade).toBe(false);
		expect(checkOptionsShown(null).gearGrade).toBe(false);
	});
	it("offers a Bribe instead only on a Bribe-tagged check the roll may swap", () => {
		const bribe = { ...activeOnly, tags: ["BRB"] };
		expect(checkOptionsShown(bribe, { bribeable: true }).bribeInstead).toBe(true);
		expect(checkOptionsShown(bribe, { bribeable: false }).bribeInstead).toBe(false);
		expect(checkOptionsShown(activeOnly, { bribeable: true }).bribeInstead).toBe(false);
	});
	it("asks the Size only of a sized Project Investment the roll sizes itself", () => {
		for (const pji of ["low", "medium", "high"]) expect(checkOptionsShown({ ...activeOnly, pji }, { building: true }).buildSize).toBe(true);
		expect(checkOptionsShown({ ...activeOnly, pji: "special" }, { building: true }).buildSize).toBe(false);
		expect(checkOptionsShown({ ...activeOnly, pji: null }, { building: true }).buildSize).toBe(false);
		expect(checkOptionsShown({ ...activeOnly, pji: "low" }, { building: false }).buildSize).toBe(false);
	});
	it("offers buying an active check only when the roll isn't active, forced or not (p65)", () => {
		expect(checkOptionsShown(activeOnly, { mode: "active" }).hailMaryActive).toBe(false);
		expect(checkOptionsShown(secretOnly, { mode: "secret" }).hailMaryActive).toBe(true);
		expect(checkOptionsShown(null, { mode: "passive", forced: "passive" }).hailMaryActive).toBe(true);
	});
});
