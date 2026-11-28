import { describe, expect, it } from "vitest";
import { canonical } from "../../module/rules/canonical.js";

describe("canonical", () => {
	it("writes two key orders alike", () => {
		expect(canonical({ b: 1, a: { d: [1, 2], c: "x" } })).toBe(canonical({ a: { c: "x", d: [1, 2] }, b: 1 }));
		expect(canonical({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
	});

	it("leaves undefined values out of objects, and writes them as null in arrays", () => {
		expect(canonical({ a: 1, uses: undefined })).toBe(canonical({ a: 1 }));
		expect(canonical([undefined, 1])).toBe("[null,1]");
		expect(canonical(undefined)).toBe("null");
	});
});
