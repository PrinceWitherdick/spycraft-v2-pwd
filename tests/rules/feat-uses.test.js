import { describe, expect, it } from "vitest";
import { freshIntelPhaseUses, markInForce, markValues, marksInForce, spendUses, useKey, usesLeft } from "../../module/rules/feat-uses.js";

const perSession = { ref: "feat:a:0", uses: { per: "session", max: 2 } };
const perCombat = { ref: "feat:a:1", uses: { per: "combat", max: 1 } };

describe("useKey (module/rules/feat-uses.js)", () => {
	it("counts a rule under its own ref, or its pool's", () => {
		expect(useKey({ ref: "feat:a:0" })).toBe("feat:a:0");
		expect(useKey({ ref: "feat:a:0", uses: { per: "session", max: 1 } })).toBe("feat:a:0");
		expect(useKey({ ref: "feat:a:0", uses: { pool: "berserkerRage" } })).toBe("pool:berserkerRage");
		expect(useKey({ ref: "feat:a:0", uses: { pool: "" } })).toBe("feat:a:0");
	});
});

describe("usesLeft", () => {
	it("is unlimited for a rule with no uses, or no rule", () => {
		expect(usesLeft({ ref: "x" }, [], {})).toBe(Infinity);
		expect(usesLeft(null, [], {})).toBe(Infinity);
		expect(usesLeft(undefined, [], {})).toBe(Infinity);
	});

	it("is the max with nothing recorded", () => {
		expect(usesLeft(perSession, [], { session: "1" })).toBe(2);
		expect(usesLeft(perSession, undefined, { session: "1" })).toBe(2);
		expect(usesLeft(perSession, null, undefined)).toBe(2);
	});

	it("takes off what this epoch has used", () => {
		const records = [{ ref: "feat:a:0", per: "session", epoch: "1", used: 1 }];
		expect(usesLeft(perSession, records, { session: "1" })).toBe(1);
	});

	it("ignores records from another epoch, period or rule", () => {
		const records = [
			{ ref: "feat:a:0", per: "session", epoch: "0", used: 2 },
			{ ref: "feat:a:0", per: "combat", epoch: "1", used: 2 },
			{ ref: "feat:b:0", per: "session", epoch: "1", used: 2 }
		];
		expect(usesLeft(perSession, records, { session: "1" })).toBe(2);
	});

	it("matches epochs as strings", () => {
		const records = [{ ref: "feat:a:0", per: "session", epoch: "3", used: 1 }];
		expect(usesLeft(perSession, records, { session: 3 })).toBe(1);
	});

	it("never goes below zero", () => {
		const records = [{ ref: "feat:a:0", per: "session", epoch: "1", used: 5 }];
		expect(usesLeft(perSession, records, { session: "1" })).toBe(0);
	});

	it("reads no max as none", () => {
		expect(usesLeft({ ref: "x", uses: { per: "session" } }, [], { session: "1" })).toBe(0);
	});

	it("shares a pool's count between rules", () => {
		const a = { ref: "feat:a:0", uses: { per: "combat", max: 3, pool: "rage" } };
		const b = { ref: "feat:b:0", uses: { per: "combat", max: 3, pool: "rage" } };
		const records = spendUses([], a, { combat: "c1" }, 2);
		expect(usesLeft(b, records, { combat: "c1" })).toBe(1);
	});

	it("counts an epoch-less period under the empty epoch", () => {
		const records = spendUses([], perCombat, {});
		expect(records).toEqual([{ ref: "feat:a:1", per: "combat", epoch: "", used: 1 }]);
		expect(usesLeft(perCombat, records, {})).toBe(0);
		expect(usesLeft(perCombat, records, { combat: "c1" })).toBe(1);
	});
});

describe("spendUses", () => {
	it("records one use by default", () => {
		expect(spendUses([], perSession, { session: "1" })).toEqual([{ ref: "feat:a:0", per: "session", epoch: "1", used: 1 }]);
		expect(spendUses(undefined, perSession, { session: "1" })).toEqual([{ ref: "feat:a:0", per: "session", epoch: "1", used: 1 }]);
	});

	it("adds to this epoch's record", () => {
		const records = spendUses(spendUses([], perSession, { session: "1" }), perSession, { session: "1" }, 2);
		expect(records).toEqual([{ ref: "feat:a:0", per: "session", epoch: "1", used: 3 }]);
	});

	it("replaces a past epoch's record rather than adding to it", () => {
		const records = [{ ref: "feat:a:0", per: "session", epoch: "1", used: 2 }];
		expect(spendUses(records, perSession, { session: "2" })).toEqual([{ ref: "feat:a:0", per: "session", epoch: "2", used: 1 }]);
	});

	it("keeps other rules' and periods' records", () => {
		const other = { ref: "feat:b:0", per: "session", epoch: "1", used: 1 };
		const combat = { ref: "feat:a:0", per: "combat", epoch: "c1", used: 1 };
		const records = spendUses([other, combat], perSession, { session: "1" });
		expect(records).toContainEqual(other);
		expect(records).toContainEqual(combat);
		expect(records).toHaveLength(3);
	});

	it("gives uses back with a negative count, dropping the record at zero", () => {
		const records = [{ ref: "feat:a:0", per: "session", epoch: "1", used: 2 }];
		expect(spendUses(records, perSession, { session: "1" }, -1)).toEqual([{ ref: "feat:a:0", per: "session", epoch: "1", used: 1 }]);
		expect(spendUses(records, perSession, { session: "1" }, -2)).toEqual([]);
		expect(spendUses(records, perSession, { session: "1" }, -5)).toEqual([]);
		expect(spendUses([], perSession, { session: "1" }, -1)).toEqual([]);
	});

	it("records a pooled rule under the pool", () => {
		const rule = { ref: "feat:a:0", uses: { per: "combat", max: 2, pool: "rage" } };
		expect(spendUses([], rule, { combat: "c1" })).toEqual([{ ref: "pool:rage", per: "combat", epoch: "c1", used: 1 }]);
	});

	it("doesn't change the records it's given", () => {
		const records = [{ ref: "feat:a:0", per: "session", epoch: "1", used: 1 }];
		spendUses(records, perSession, { session: "1" });
		expect(records).toEqual([{ ref: "feat:a:0", per: "session", epoch: "1", used: 1 }]);
	});
});

describe("marks", () => {
	const now = { combat: "c1", scene: "s2" };

	it("markInForce holds only in the period it was set for", () => {
		expect(markInForce({ per: "combat", until: "c1" }, now)).toBe(true);
		expect(markInForce({ per: "combat", until: "c0" }, now)).toBe(false);
		expect(markInForce({ per: "session", until: "4" }, now)).toBe(false);
	});

	it("markInForce never holds for a cleared mark, even when the period's epoch is empty", () => {
		expect(markInForce({ per: "combat", until: "" }, { combat: "" })).toBe(false);
		expect(markInForce({ per: "combat", until: "" }, now)).toBe(false);
	});

	it("marksInForce lists the keys in force", () => {
		const marks = [
			{ key: "rage", per: "combat", until: "c1" },
			{ key: "trade", per: "scene", until: "s1" },
			{ key: "focus", per: "scene", until: "s2" }
		];
		expect(marksInForce(marks, now)).toEqual(["rage", "focus"]);
		expect(marksInForce([], now)).toEqual([]);
		expect(marksInForce(undefined, now)).toEqual([]);
	});

	it("markValues gives the values in force by key, 0 when unset", () => {
		const marks = [
			{ key: "rage", per: "combat", until: "c1", value: 3 },
			{ key: "trade", per: "scene", until: "s1", value: 5 },
			{ key: "focus", per: "scene", until: "s2" }
		];
		expect(markValues(marks, now)).toEqual({ rage: 3, focus: 0 });
		expect(markValues(null, now)).toEqual({});
	});
});

describe("Sum Up's extra Intel Phase (p73; F-317)", () => {
	it("gives back the uses of the Intel Phase's abilities counted by the mission, and nothing else", () => {
		const swat = { ref: "ability:ct:swat/pick", intelPhase: true, uses: { per: "mission", max: 2 } };
		const fieldTest = { ref: "ability:in:field test/test", intelPhase: true, uses: { per: "mission", max: 1 } };
		const other = { ref: "ability:in:assembly/build", uses: { per: "mission", max: 1 } };
		const records = [
			{ ref: swat.ref, per: "mission", epoch: "3", used: 2 },
			{ ref: fieldTest.ref, per: "mission", epoch: "3", used: 1 },
			{ ref: other.ref, per: "mission", epoch: "3", used: 1 },
			{ ref: swat.ref, per: "round", epoch: "c1:2", used: 1 }
		];
		const fresh = freshIntelPhaseUses(records, [swat, fieldTest, other]);
		expect(fresh.map((record) => `${record.ref}/${record.per}`)).toEqual([`${other.ref}/mission`, `${swat.ref}/round`]);
		expect(usesLeft(swat, fresh, { mission: "3" })).toBe(2);
		expect(freshIntelPhaseUses(undefined, [swat])).toEqual([]);
	});
});
