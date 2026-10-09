import { describe, expect, it } from "vitest";
import {
	INFILTRATION_WIN,
	addEffect,
	carriedSilhouettes,
	emptyKnown,
	forgetFact,
	freeTimeDc,
	hackCarryOvers,
	hackSettled,
	statBlockAccess,
	statBlockReaders,
	hiddenFacts,
	intelKinds,
	intelPieces,
	knowledgeOf,
	missionOver,
	parseFact,
	priorBackDoor,
	relocateChoices,
	relocateSites,
	revealFacts
} from "../../module/rules/intel.js";

/** A small organization, as its sheet stores it: two goals, a turning point, two Sites and a spare Site past its Rating. */
const org = () => ({
	ratings: { goals: 2, history: 1, image: 2, sites: 2, tools: 3 },
	goals: [{ key: "anarchy", means: "" }, { key: "conquest", means: "" }, { key: "counter", means: "" }],
	turningPoints: [{ key: "allies", check: "", details: "" }],
	sites: [{ key: "armory", name: "" }, { key: "harbor", name: "" }, { key: "prison", name: "" }],
	known: emptyKnown()
});

const MEMBERS = [
	{ id: "boss", kind: "special" },
	{ id: "goon", kind: "standard" },
	{ id: "rival", kind: "agent" },
	{ id: "dog", kind: "animal" }
];

const ME = ["Actor.me"];
const ids = (facts) => facts.map((fact) => fact.id);

describe("information Advantages", () => {
	it("reveal what their conflict allows (p372, p379–381)", () => {
		expect(intelKinds("infiltration", "intelligence")).toEqual(["goal", "history", "profile"]);
		expect(intelKinds("infiltration", "reconnaissance")).toEqual(["site", "rating", "stats"]);
		expect(intelKinds("infiltration", "transfer")).toEqual(["location"]);
		expect(intelKinds("brainwashing", "revelation")).not.toContain("profile");
		expect(intelKinds("infiltration", "revelation")).toContain("stats");
		expect(intelKinds("chase", "intelligence")).toEqual([]);
	});

	it("count their pieces as the Advantage escalates", () => {
		// 1, and 1 more for every 2 beyond the first (p379–380).
		expect([1, 2, 3, 5].map((count) => intelPieces("infiltration", "intelligence", count))).toEqual([1, 1, 2, 3]);
		expect(intelPieces("infiltration", "reconnaissance", 3)).toBe(2);
		// Transfer: 1 more for every 3 beyond the first (p381).
		expect([1, 4].map((count) => intelPieces("infiltration", "transfer", count))).toEqual([1, 2]);
		// Revelation: one secret a pick (p372).
		expect(intelPieces("brainwashing", "revelation", 3)).toBe(3);
		expect(intelPieces("interrogation", "slip", 3)).toBe(2);
		expect(intelPieces("hacking", "extractFile", 1)).toBe(1);
	});
});

describe("hidden facts", () => {
	it("are the active goals, history, Ratings, Sites and characters the knowers haven't learned", () => {
		const facts = hiddenFacts(org(), MEMBERS, ME, ["goal", "history", "rating", "site", "profile", "stats", "codeName"]);
		expect(ids(facts)).toEqual([
			"goal-0", "goal-1", "history",
			"rating-goals", "rating-history", "rating-image", "rating-sites", "rating-tools",
			"site-0", "site-1",
			"profile-boss", "profile-rival", "stats-goon", "stats-dog", "codeName-boss"
		]);
	});

	it("leave out what any of the knowers already knows", () => {
		const known = revealFacts(org(), ["Actor.partner"], ["goal-0", "rating-tools", "stats-goon"]);
		const facts = hiddenFacts({ ...org(), ...known }, MEMBERS, ["Actor.me", "Actor.partner"], ["goal", "rating", "stats"]);
		expect(ids(facts)).not.toContain("goal-0");
		expect(ids(facts)).not.toContain("rating-tools");
		expect(ids(facts)).not.toContain("stats-goon");
		expect(ids(facts)).toContain("goal-1");
	});

	it("find a known Site's location, then the HQ once every Site is found (p381)", () => {
		let data = org();
		// Nothing to find while no Site is known and some aren't found.
		expect(hiddenFacts(data, [], ME, ["location"])).toEqual([]);
		data.sites[0].known = [...ME];
		expect(ids(hiddenFacts(data, [], ME, ["location"]))).toEqual(["location-0"]);
		data = { ...data, ...revealFacts(data, ME, ["location-0", "site-1"]) };
		expect(ids(hiddenFacts(data, [], ME, ["location"]))).toEqual(["hq"]);
		data = { ...data, ...revealFacts(data, ME, ["hq"]) };
		expect(hiddenFacts(data, [], ME, ["location"])).toEqual([]);
	});

	it("give an organization without Sites its HQ", () => {
		const data = { ...org(), ratings: { ...org().ratings, sites: 0 } };
		expect(ids(hiddenFacts(data, [], ME, ["location"]))).toEqual(["hq"]);
	});

	it("include every Rating, goal and member an infiltrator learns by winning (p381)", () => {
		const facts = ids(hiddenFacts(org(), MEMBERS, ME, INFILTRATION_WIN));
		expect(facts).toEqual(expect.arrayContaining(["rating-goals", "goal-0", "goal-1", "stats-goon", "codeName-boss"]));
		expect(facts).not.toContain("history");
		expect(facts).not.toContain("profile-boss");
	});
});

describe("revealing and forgetting", () => {
	it("parses fact ids", () => {
		expect(parseFact("goal-2")).toEqual({ kind: "goal", index: 2 });
		expect(parseFact("rating-image")).toEqual({ kind: "rating", rating: "image" });
		expect(parseFact("stats-abc-123")).toEqual({ kind: "stats", actor: "abc-123" });
		expect(parseFact("hq")).toEqual({ kind: "hq" });
		expect(parseFact("rating-luck")).toBeNull();
		expect(parseFact("gossip-1")).toBeNull();
	});

	it("records a Site's nature and location together, once per knower", () => {
		const first = revealFacts(org(), ME, ["site-1"]);
		const again = revealFacts({ ...org(), ...first }, ME, ["site-1"]);
		expect(again.sites[1]).toMatchObject({ known: ME, located: ME });
		expect(again.sites[0].known).toBeUndefined();
	});

	it("keeps each knower's facts apart", () => {
		const data = { ...org(), ...revealFacts(org(), ME, ["history", "profile-boss"]) };
		expect(knowledgeOf(data, MEMBERS, ME).history).toEqual(ME);
		expect(knowledgeOf(data, MEMBERS, ["Actor.other"]).empty).toBe(true);
		const everyone = knowledgeOf(data, MEMBERS);
		expect(everyone.characters).toEqual([{ actor: "boss", profile: ME, stats: null, codeName: null }]);
	});

	it("forgets a fact for everyone", () => {
		const data = { ...org(), ...revealFacts(org(), ME, ["site-0", "rating-image", "stats-goon"]) };
		const forgotten = { ...data, ...forgetFact(data, "site-0") };
		expect(forgotten.sites[0]).toMatchObject({ known: [], located: [] });
		const rest = { ...forgotten, ...forgetFact(forgotten, "rating-image") };
		expect(knowledgeOf(rest, MEMBERS).ratings).toEqual([]);
		expect(knowledgeOf({ ...rest, ...forgetFact(rest, "stats-goon") }, MEMBERS).empty).toBe(true);
	});

	it("drops members who have left the organization from what's known", () => {
		const data = { ...org(), ...revealFacts(org(), ME, ["stats-goon"]) };
		expect(knowledgeOf(data, [], ME).empty).toBe(true);
	});
});

describe("Relocate (p380)", () => {
	it("offers the Sites the knowers have found first", () => {
		const data = { ...org(), ...revealFacts(org(), ME, ["site-1"]) };
		expect(relocateChoices(data, ME)).toEqual([1, 0]);
	});

	it("loses the knowers the moved Sites' locations, but not that they exist", () => {
		const data = { ...org(), ...revealFacts(org(), [...ME, "Actor.other"], ["site-0"]) };
		const sites = relocateSites(data.sites, ME, [0]);
		expect(sites[0]).toMatchObject({ known: [...ME, "Actor.other"], located: ["Actor.other"] });
		expect(hiddenFacts({ ...data, sites }, [], ME, ["location"]).map((fact) => fact.id)).toEqual(["location-0"]);
	});
});

describe("effects that outlast a conflict", () => {
	const sides = { predator: ["Actor.hacker"], prey: ["Actor.sysop"], system: "Actor.corp" };

	it("a finished hack leaves its back door and silhouettes (p375)", () => {
		expect(hackCarryOvers({ backDoor: 3, silhouettes: 2 }, sides)).toEqual([
			{ kind: "backDoor", by: ["Actor.hacker"], system: "Actor.corp", lead: 3 },
			{ kind: "silhouette", by: ["Actor.sysop"], against: ["Actor.hacker"], count: 2, lasts: "mission" }
		]);
		expect(hackCarryOvers({ backDoor: null, silhouettes: 0 }, sides)).toEqual([]);
	});

	it("drops what a hack replaced or wiped out (p375)", () => {
		const effects = [
			{ id: "door", kind: "backDoor", by: ["Actor.hacker"], system: "Actor.corp", lead: 2 },
			{ id: "elsewhere", kind: "backDoor", by: ["Actor.hacker"], system: "Actor.bank", lead: 2 },
			{ id: "profile", kind: "silhouette", by: ["Actor.sysop"], against: ["Actor.hacker"], count: 2, lasts: "mission" },
			{ id: "other", kind: "silhouette", by: ["Actor.sysop"], against: ["Actor.rival"], count: 1, lasts: "mission" }
		];
		expect(hackSettled(effects, { silhouettes: 0 }, sides).map((effect) => effect.id)).toEqual(["door", "elsewhere", "other"]);
		expect(hackSettled(effects, { priorBackDoorWiped: true }, sides).map((effect) => effect.id)).toEqual(["elsewhere", "other"]);
	});

	it("keeps an invader's lowest back door in a computer", () => {
		let effects = addEffect([], { id: "1", kind: "backDoor", by: ["Actor.hacker"], system: "Actor.corp", lead: 3 });
		effects = addEffect(effects, { id: "2", kind: "backDoor", by: ["Actor.hacker"], system: "Actor.corp", lead: 5 });
		expect(effects.map((effect) => effect.id)).toEqual(["1"]);
		effects = addEffect(effects, { id: "3", kind: "backDoor", by: ["Actor.hacker"], system: "Actor.corp", lead: 1 });
		expect(effects.map((effect) => effect.id)).toEqual(["3"]);
		effects = addEffect(effects, { id: "4", kind: "backDoor", by: ["Actor.hacker"], system: "Actor.bank", lead: 6 });
		expect(priorBackDoor(effects, ["Actor.hacker", "Actor.friend"], "Actor.corp")).toBe(1);
		expect(priorBackDoor(effects, ["Actor.friend"], "Actor.corp")).toBeNull();
	});

	it("replaces a defender's silhouettes of the same invader", () => {
		let effects = addEffect([], { id: "1", kind: "silhouette", by: ["Actor.sysop"], against: ["Actor.hacker"], count: 1, lasts: "mission" });
		effects = addEffect(effects, { id: "2", kind: "silhouette", by: ["Actor.sysop"], against: ["Actor.hacker"], count: 3, lasts: "mission" });
		expect(carriedSilhouettes(effects, ["Actor.sysop"], ["Actor.hacker"])).toBe(3);
		expect(carriedSilhouettes(effects, ["Actor.sysop"], ["Actor.other"])).toBe(0);
	});

	it("clears what lasts a mission when the next one starts, but not back doors", () => {
		const effects = [
			{ kind: "backDoor", by: [], system: "x", lead: 2 },
			{ kind: "silhouette", by: [], against: [], count: 1, lasts: "mission" },
			{ kind: "conspiracy", targets: 1 },
			{ kind: "freeTime", hours: 2 }
		];
		expect(missionOver(effects).map((effect) => effect.kind)).toEqual(["backDoor"]);
	});

	it("Free Time's late excuse is a Bluff against 20 + 4 × Goals (p379)", () => {
		expect(freeTimeDc(3)).toBe(32);
		expect(freeTimeDc(null)).toBe(20);
	});
});

describe("known stat blocks open the NPC's sheet (p379–381)", () => {
	it("to every player one of whose knowers learned it", () => {
		const characters = [{ actor: "guard", stats: ["Actor.ace"] }, { actor: "boss", stats: [] }];
		const knowers = { u1: ["Actor.ace", "Actor.agency"], u2: ["Actor.rookie"] };
		expect(statBlockReaders(characters, knowers)).toEqual({ guard: ["u1"], boss: [] });
	});

	it("opens it to new readers and closes it to those who forgot", () => {
		const opened = statBlockAccess({ default: 0 }, [], ["u1"], 1);
		expect(opened).toEqual({ ownership: { u1: 1 }, shared: [{ user: "u1", prior: null }] });
		const closed = statBlockAccess({ default: 0, u1: 1 }, opened.shared, [], 1);
		expect(closed).toEqual({ ownership: { u1: null }, shared: [] });
		const restored = statBlockAccess({ default: 0, u2: 1 }, [{ user: "u2", prior: 0 }], [], 1);
		expect(restored.ownership).toEqual({ u2: 0 });
	});

	it("leaves alone players who could already see it, and changes nothing twice", () => {
		expect(statBlockAccess({ default: 0, u1: 3 }, [], ["u1"], 1)).toBeNull();
		expect(statBlockAccess({ default: 2 }, [], ["u1"], 1)).toBeNull();
		expect(statBlockAccess({ default: 0, u1: 1 }, [{ user: "u1", prior: null }], ["u1"], 1)).toBeNull();
	});
});
