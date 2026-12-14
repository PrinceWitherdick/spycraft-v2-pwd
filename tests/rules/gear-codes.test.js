/**
 * The gear table cell readers the gear parse stage relies on
 * (module/rules/gear-codes.js, column key p225–227).
 */
import { describe, expect, it } from "vitest";
import { hasQuality, parseAmmo, parseNumber, parseQualities, parseSizeName, parseWeight, qualityParam, qualityParts, unknownQualities } from "../../module/rules/gear-codes.js";

describe("qualityParam", () => {
	it("reads a quality's brackets trimmed, and \"\" when it's missing or has none", () => {
		expect(qualityParam([{ code: "MIN", param: " 10 ft. " }], "MIN")).toBe("10 ft.");
		expect(qualityParam([{ code: "IMP" }], "IMP")).toBe("");
		expect(qualityParam([{ code: "IMP" }], "MIN")).toBe("");
		expect(qualityParam(null, "MIN")).toBe("");
	});
});

describe("hasQuality", () => {
	it("finds a quality by code, and none in no list", () => {
		expect(hasQuality([{ code: "AP", param: "3" }, { code: "IMP" }], "IMP")).toBe(true);
		expect(hasQuality([{ code: "AP", param: "3" }], "IMP")).toBe(false);
		expect(hasQuality(null, "IMP")).toBe(false);
	});
});

describe("parseAmmo", () => {
	it("reads each code a weapon lists", () => {
		expect(parseAmmo("20M8 or 30M5")).toEqual([
			{ code: "20M8", shots: 20, type: "magazine", reloads: 8 },
			{ code: "30M5", shots: 30, type: "magazine", reloads: 5 }
		]);
		expect(parseAmmo("6S36")).toEqual([{ code: "6S36", shots: 6, type: "supply", reloads: 36 }]);
	});

	it("reads a thousands comma and adds up two tubes", () => {
		expect(parseAmmo("1,000B1")).toEqual([{ code: "1000B1", shots: 1000, type: "belt", reloads: 1 }]);
		expect(parseAmmo("6+6S40")).toEqual([{ code: "6+6S40", shots: 12, type: "supply", reloads: 40 }]);
	});

	it("finds nothing in a cell with no code", () => {
		expect(parseAmmo("")).toEqual([]);
		expect(parseAmmo("special")).toEqual([]);
		expect(parseAmmo("12")).toEqual([]);
	});
});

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

describe("qualityParts", () => {
	it("keeps each part as written, with its code and parameter", () => {
		expect(qualityParts("AP (3),  INA (–2), SEN (radar 1, thermal 7)")).toEqual([
			{ text: "AP (3)", code: "AP", param: "3" },
			{ text: "INA (–2)", code: "INA", param: "-2" },
			{ text: "SEN (radar 1, thermal 7)", code: "SEN", param: "radar 1, thermal 7" }
		]);
	});

	it("keeps a part that isn't a code, with no code", () => {
		expect(qualityParts("BLD, (KEN +3)")).toEqual([{ text: "BLD", code: "BLD", param: "" }, { text: "(KEN +3)", code: "", param: "" }]);
		expect(qualityParts("—")).toEqual([]);
		expect(qualityParts("")).toEqual([]);
	});
});
