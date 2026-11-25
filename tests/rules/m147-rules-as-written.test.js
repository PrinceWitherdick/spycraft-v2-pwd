import { describe, expect, it } from "vitest";
import { featRefusal } from "../../module/rules/agent.js";

const feat = (id, extra = {}) => ({ id, name: "Smoke Feat", held: "permanent", repeatable: false, maxTimes: null, repeatsDiffer: false, choice: "", pick: "", created: 1, ...extra });

describe("a feat may not be gained twice unless it repeats (p173; Q2)", () => {
	it("refuses a second copy of a feat that doesn't repeat", () => {
		expect(featRefusal([feat("a")], feat("b"))).toBe("repeated");
		expect(featRefusal([], feat("b"))).toBeNull();
	});

	it("refuses a copy past the feat's most, and takes one below it", () => {
		const repeats = { repeatable: true, maxTimes: 2 };
		expect(featRefusal([feat("a", repeats)], feat("b", repeats))).toBeNull();
		expect(featRefusal([feat("a", repeats), feat("b", repeats)], feat("c", repeats))).toBe("tooMany");
	});

	it("takes a copy that may only repeat another's option, to be chosen later, and any temporary feat", () => {
		const differ = { repeatable: true, repeatsDiffer: true, choice: "x" };
		expect(featRefusal([feat("a", differ)], feat("b", differ))).toBeNull();
		expect(featRefusal([feat("a")], feat("b", { held: "temporary" }))).toBeNull();
	});
});

describe("a jump is limited by the height on the sheet (Table 2.11, p109; Q7)", async () => {
	const { heightFeet } = await import("../../module/rules/creation.js");
	const { jumpDistance } = await import("../../module/rules/athletics.js");

	it("reads the heights the sheet holds", () => {
		expect(heightFeet("5 ft. 11 in.")).toBeCloseTo(71 / 12);
		expect(heightFeet("6'2\"")).toBeCloseTo(74 / 12);
		expect(heightFeet("6 ft")).toBe(6);
		expect(heightFeet("70 in.")).toBeCloseTo(70 / 12);
		expect(heightFeet("1.83 m")).toBeCloseTo(6.004, 2);
		expect(heightFeet("180 cm")).toBeCloseTo(5.906, 2);
		expect(heightFeet("tall")).toBeNull();
		expect(heightFeet("")).toBeNull();
	});

	it("passes the height to the distance, which caps it", () => {
		const free = jumpDistance("standing", { result: 60 });
		const capped = jumpDistance("standing", { result: 60, height: heightFeet("6 ft") });
		expect(capped.max).not.toBeNull();
		expect(capped.max, "2 × 6 ft.").toBe(12);
		expect(capped.feet).toBe(12);
		expect(free.feet).toBeGreaterThan(12);
		expect(free.max).toBeNull();
	});
});

describe("a permanent −2 outlasts its critical injury (Table 5.5, p334; p19; Q9)", async () => {
	const { lastingInjuryDamage } = await import("../../module/rules/damage.js");

	it("leaves 2 points of permanent damage for each internal rupture or brain damage healed", () => {
		expect(lastingInjuryDamage([{ key: "internalRupture", attribute: "con" }, { key: "brainDamage", attribute: "wis" }])).toEqual({ con: 2, wis: 2 });
		expect(lastingInjuryDamage([{ key: "internalRupture", attribute: "str" }, { key: "internalRupture", attribute: "str" }])).toEqual({ str: 4 });
	});

	it("leaves nothing for other injuries, or an attribute the injury can't take", () => {
		expect(lastingInjuryDamage([{ key: "brokenLimb" }, { key: "nerveDamage" }])).toEqual({});
		expect(lastingInjuryDamage([{ key: "brainDamage", attribute: "str" }])).toEqual({});
	});
});
