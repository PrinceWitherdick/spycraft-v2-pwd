import { describe, expect, it } from "vitest";
import { fileStamp } from "../../module/rules/file-stamp.js";

describe("fileStamp", () => {
	it("stamps nothing for an agent in good standing", () => {
		expect(fileStamp({ wounds: 10 })).toBeNull();
	});

	it("stamps a pending build", () => {
		expect(fileStamp({ wounds: 10, pending: true })).toBe("pending");
	});

	it("puts 0 wounds or fewer before a pending build (p333)", () => {
		expect(fileStamp({ wounds: 0, pending: true })).toBe("critical");
		expect(fileStamp({ wounds: -3 })).toBe("critical");
	});

	it("puts dead before everything", () => {
		expect(fileStamp({ dead: true, wounds: 0, pending: true })).toBe("deceased");
	});
});
