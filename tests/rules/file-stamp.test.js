import { describe, expect, it } from "vitest";
import { fileStamp } from "../../module/rules/file-stamp.js";

describe("fileStamp", () => {
	it("says active for a faction agent in good standing", () => {
		expect(fileStamp({ wounds: 10, allegiance: "faction" })).toEqual({ key: "active", good: true });
	});

	it("says freelance for a freelancer (p49)", () => {
		expect(fileStamp({ wounds: 10, allegiance: "freelance" })).toEqual({ key: "freelance", good: true });
	});

	it("puts a pending build before allegiance", () => {
		expect(fileStamp({ wounds: 10, pending: true, allegiance: "freelance" })).toEqual({ key: "pending", good: false });
	});

	it("puts 0 wounds or fewer before a pending build (p333)", () => {
		expect(fileStamp({ wounds: 0, pending: true })).toEqual({ key: "critical", good: false });
		expect(fileStamp({ wounds: -3 }).key).toBe("critical");
	});

	it("puts dead before everything", () => {
		expect(fileStamp({ dead: true, wounds: 0, pending: true })).toEqual({ key: "deceased", good: false });
	});
});
