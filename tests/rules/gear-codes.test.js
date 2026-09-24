/**
 * The gear table cell readers the gear parse stage relies on
 * (module/rules/gear-codes.js, column key p225–227).
 */
import { describe, expect, it } from "vitest";
import { parseNumber, parseQualities, parseSizeName, parseWeight, unknownQualities } from "../../module/rules/gear-codes.js";

describe("parseSizeName", () => {
	it("reads a Size written out, as the kits print it", () => {
		expect(parseSizeName("Small")).toBe("S");
		expect(parseSizeName("Large")).toBe("L");
		expect(parseSizeName("—")).toBe("");
	});
});

describe("parseNumber", () => {
	it("reads signed and comma-grouped numbers, and the first number of a count cell", () => {
		expect(parseNumber("+6")).toBe(6);
		expect(parseNumber("–2")).toBe(-2);
		expect(parseNumber("1,500")).toBe(1500);
		expect(parseNumber("3")).toBe(3);
		expect(parseNumber("—")).toBeNull();
		expect(parseNumber("")).toBeNull();
	});
});

describe("parseWeight", () => {
	it("reads pounds and tons, including weights per unit", () => {
		expect(parseWeight("0.1 lbs.")).toBe(0.1);
		expect(parseWeight("1,140 lbs.")).toBe(1140);
		expect(parseWeight("2.5 tons")).toBe(5000);
		expect(parseWeight("0.5 lb./ft.")).toBe(0.5);
		expect(parseWeight("36.2 lbs./14.8 lbs.")).toBe(36.2);
		expect(parseWeight("")).toBe(0);
	});
});

describe("parseQualities", () => {
	it("reads codes with and without parameters", () => {
		expect(parseQualities("AP (2), TRP (+2), NUL (2R/1U)")).toEqual([
			{ code: "AP", param: "2" }, { code: "TRP", param: "+2" }, { code: "NUL", param: "2R/1U" }
		]);
		expect(parseQualities("SEN (radar 1, thermal 7), UNF")).toEqual([{ code: "SEN", param: "radar 1, thermal 7" }, { code: "UNF", param: "" }]);
	});

	it("skips a part that isn't a code", () => {
		expect(parseQualities("—")).toEqual([]);
		expect(parseQualities("BLD, (KEN +3)")).toEqual([{ code: "BLD", param: "" }]);
	});
});

describe("unknownQualities", () => {
	const catalog = { AP: {}, BLD: {}, SEN: {} };

	it("lists the parts that aren't a code in the catalog, splitting only outside parentheses", () => {
		expect(unknownQualities("AP (2), SEN (radar 1, thermal 7)", catalog)).toEqual([]);
		expect(unknownQualities("BLD, (KEN +3), XYZ", catalog)).toEqual(["(KEN +3)", "XYZ"]);
		expect(unknownQualities("—", catalog)).toEqual([]);
	});
});
