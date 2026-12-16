import { describe, expect, it } from "vitest";
import { endsWithMission, lendPlan, lendableFeats, lentInForce } from "../../module/rules/lent-feats.js";

const now = { session: "4", combat: "c1" };
const lent = (per, until) => ({ per, until, from: "Lender", source: "Professor" });

describe("lentInForce (module/rules/lent-feats.js, p173)", () => {
	it("always counts a feat that wasn't lent", () => {
		expect(lentInForce(null, now)).toBe(true);
		expect(lentInForce(undefined, now)).toBe(true);
		expect(lentInForce(null, now, [])).toBe(true);
	});

	it("counts a session loan only in that session (Professor, Trailblazer, p43, p45)", () => {
		expect(lentInForce(lent("session", "4"), now)).toBe(true);
		expect(lentInForce(lent("session", "3"), now)).toBe(false);
		expect(lentInForce(lent("session", "5"), now)).toBe(false);
		// Running combats don't bear on a session loan.
		expect(lentInForce(lent("session", "4"), now, ["c9"])).toBe(true);
	});

	it("counts a combat loan in the viewed combat without a running list (Fire Team, p73)", () => {
		expect(lentInForce(lent("combat", "c1"), now)).toBe(true);
		expect(lentInForce(lent("combat", "c2"), now)).toBe(false);
		expect(lentInForce(lent("combat", "c1"), { session: "4" })).toBe(false);
	});

	it("counts a combat loan while its combat runs, whichever is viewed", () => {
		expect(lentInForce(lent("combat", "c2"), now, ["c1", "c2"])).toBe(true);
		expect(lentInForce(lent("combat", "c1"), now, ["c2"])).toBe(false);
		expect(lentInForce(lent("combat", "c1"), now, [])).toBe(false);
	});

	it("never counts a loan with no epoch", () => {
		expect(lentInForce(lent("combat", ""), { combat: "" })).toBe(false);
		expect(lentInForce(lent("combat", ""), now, [""])).toBe(false);
		expect(lentInForce(lent("session", ""), { session: "" })).toBe(false);
	});
});

describe("lendableFeats", () => {
	const feats = [
		{ id: "a", name: "Bluff Basics", tree: "basicSkill" },
		{ id: "b", name: "Notice Basics", tree: "basicSkill", held: "temporary" },
		{ id: "c", name: "Search Basics", tree: "basicSkill", held: "permanent", lent: lent("session", "4") },
		{ id: "d", name: "bluff basics", tree: "basicSkill", held: "permanent" },
		{ id: "e", name: "Urban Basics", tree: "terrain", held: "permanent" },
		{ id: "f", name: "Drive Basics", tree: "basicSkill", held: "virtual" }
	];

	it("offers the tree's feats held for good, not lent, one of each name", () => {
		expect(lendableFeats(feats, "basicSkill").map((feat) => feat.id)).toEqual(["a"]);
		expect(lendableFeats(feats, "terrain").map((feat) => feat.id)).toEqual(["e"]);
	});

	it("treats a feat without a held value as permanent", () => {
		expect(lendableFeats([{ id: "x", name: "X", tree: "t" }], "t")).toHaveLength(1);
	});

	it("offers nothing from an empty list, a missing list or another tree", () => {
		expect(lendableFeats([], "basicSkill")).toEqual([]);
		expect(lendableFeats(undefined, "basicSkill")).toEqual([]);
		expect(lendableFeats(feats, "autofire")).toEqual([]);
	});

	it("keeps the first of two copies even when the first was lent away", () => {
		const list = [
			{ id: "lent", name: "Bluff Basics", tree: "basicSkill", lent: lent("session", "4") },
			{ id: "own", name: "Bluff Basics", tree: "basicSkill" }
		];
		expect(lendableFeats(list, "basicSkill").map((feat) => feat.id)).toEqual(["own"]);
	});
});

describe("lendPlan", () => {
	it("gives every feat to a borrower who holds none", () => {
		expect(lendPlan([], ["Autofire Basics", "Autofire Mastery"], now)).toEqual({ give: ["Autofire Basics", "Autofire Mastery"], kept: [], stale: [] });
		expect(lendPlan(undefined, ["Autofire Basics"], now)).toEqual({ give: ["Autofire Basics"], kept: [], stale: [] });
	});

	it("gives nothing when nothing is lent", () => {
		expect(lendPlan([], [], now)).toEqual({ give: [], kept: [], stale: [] });
		expect(lendPlan([], undefined, now)).toEqual({ give: [], kept: [], stale: [] });
	});

	it("keeps rather than gives a feat the borrower holds in force, by name in any case (p173)", () => {
		const held = [{ id: "p", name: "autofire basics" }, { id: "q", name: "Autofire Mastery", lent: lent("combat", "c1") }];
		expect(lendPlan(held, ["Autofire Basics", "Autofire Mastery", "Autofire Supremacy"], now)).toEqual({
			give: ["Autofire Supremacy"], kept: ["Autofire Basics", "Autofire Mastery"], stale: []
		});
	});

	it("gives again a feat whose earlier loan is over, and lists that copy as stale", () => {
		const held = [{ id: "old", name: "Urban Basics", lent: lent("session", "3") }];
		expect(lendPlan(held, ["Urban Basics"], now)).toEqual({ give: ["Urban Basics"], kept: [], stale: ["old"] });
	});

	it("lists stale copies even of feats not lent this time", () => {
		const held = [{ id: "old", name: "Jungle Basics", lent: lent("combat", "c0") }, { id: "own", name: "Desert Basics" }];
		expect(lendPlan(held, ["Urban Basics"], now).stale).toEqual(["old"]);
	});

	it("reads combat loans against the running combats when given", () => {
		const held = [{ id: "q", name: "Autofire Basics", lent: lent("combat", "c0") }];
		expect(lendPlan(held, ["Autofire Basics"], now, ["c0", "c1"])).toEqual({ give: [], kept: ["Autofire Basics"], stale: [] });
		expect(lendPlan(held, ["Autofire Basics"], now, ["c1"])).toEqual({ give: ["Autofire Basics"], kept: [], stale: ["q"] });
	});

	it("lends each name once", () => {
		expect(lendPlan([], ["Urban Basics", "Urban Basics"], now).give).toEqual(["Urban Basics"]);
	});
});

describe("endsWithMission (p31, p37; F-267)", () => {
	it("takes a mission's temporary feat at End Mission, and leaves a session's or a combat's", () => {
		expect(endsWithMission({ per: "mission", until: "3" })).toBe(true);
		expect(endsWithMission({ per: "session", until: "3" })).toBe(false);
		expect(endsWithMission({ per: "combat", until: "abc" })).toBe(false);
		expect(endsWithMission(null)).toBe(false);
	});
});
