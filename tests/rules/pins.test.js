import { describe, expect, it } from "vitest";
import { PIN_CAP, isPinned, prunePins, togglePin } from "../../module/rules/pins.js";

const skill = (ref) => ({ kind: "skill", ref });

describe("togglePin", () => {
	it("pins what isn't pinned, at the end", () => {
		expect(togglePin([skill("notice")], { kind: "item", ref: "abc" }).pins).toEqual([skill("notice"), { kind: "item", ref: "abc" }]);
	});

	it("unpins what is", () => {
		expect(togglePin([skill("notice"), skill("search")], skill("notice"))).toEqual({ pins: [skill("search")], full: false });
	});

	it("won't pass the cap, but still unpins when full", () => {
		const full = Array.from({ length: PIN_CAP }, (_, index) => skill(`s${index}`));
		expect(togglePin(full, skill("extra"))).toEqual({ pins: full, full: true });
		expect(togglePin(full, skill("s3")).pins).toHaveLength(PIN_CAP - 1);
	});

	it("ignores a pin of no known kind or with no ref", () => {
		expect(togglePin([], { kind: "spell", ref: "x" }).pins).toEqual([]);
		expect(togglePin([], { kind: "skill", ref: "" }).pins).toEqual([]);
	});

	it("doesn't change the list it was given", () => {
		const pins = [skill("notice")];
		togglePin(pins, skill("search"));
		expect(pins).toEqual([skill("notice")]);
	});
});

describe("prunePins", () => {
	it("drops a pin whose target is gone", () => {
		const pins = [skill("notice"), { kind: "item", ref: "gone" }, { kind: "item", ref: "kept" }, { kind: "action", ref: "feat:x/0" }];
		expect(prunePins(pins, { skills: ["notice"], itemIds: ["kept"], refs: [] }))
			.toEqual([skill("notice"), { kind: "item", ref: "kept" }]);
	});

	it("keeps each pin once and at most the cap", () => {
		const skills = Array.from({ length: PIN_CAP + 3 }, (_, index) => `s${index}`);
		const pins = [skill("s0"), skill("s0"), ...skills.map(skill)];
		const kept = prunePins(pins, { skills });
		expect(kept).toHaveLength(PIN_CAP);
		expect(kept.filter((pin) => pin.ref === "s0")).toHaveLength(1);
	});

	it("takes nothing for no pins", () => {
		expect(prunePins(undefined, {})).toEqual([]);
		expect(isPinned(undefined, skill("x"))).toBe(false);
	});
});
