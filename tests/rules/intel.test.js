import { describe, expect, it } from "vitest";
import {
	INFILTRATION_WIN,
	accessPointFor,
	accessPointLeft,
	barredBy,
	conflictBars,
	controlSettled,
	controlsOf,
	hackControl,
	purgedEffects,
	turnedBy,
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

/** An Image that hides every facet, so nothing is public record (p394; M143). */
const SECRET = { goals: "secretive", methods: "secretive", leaders: "secretive", members: "secretive", sites: "secretive" };

/**
 * A small organization, as its sheet stores it: two goals, a turning point, two Sites and a spare Site past its Rating.
 * Its Image keeps every facet secret, so only what's found out is known.
 */
const org = () => ({
	ratings: { goals: 2, history: 1, image: 2, sites: 2, tools: 3 },
	goals: [{ key: "anarchy", means: "" }, { key: "conquest", means: "" }, { key: "counter", means: "" }],
	turningPoints: [{ key: "allies", check: "", details: "" }],
	sites: [{ key: "armory", name: "" }, { key: "harbor", name: "" }, { key: "prison", name: "" }],
	image: { ...SECRET },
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
			{ kind: "silhouette", by: ["Actor.sysop"], against: ["Actor.hacker"], count: 2 }
		]);
		expect(hackCarryOvers({ backDoor: null, silhouettes: 0 }, sides)).toEqual([]);
	});

	it("drops what a hack replaced or wiped out (p375)", () => {
		const effects = [
			{ id: "door", kind: "backDoor", by: ["Actor.hacker"], system: "Actor.corp", lead: 2 },
			{ id: "elsewhere", kind: "backDoor", by: ["Actor.hacker"], system: "Actor.bank", lead: 2 },
			{ id: "profile", kind: "silhouette", by: ["Actor.sysop"], against: ["Actor.hacker"], count: 2 },
			{ id: "other", kind: "silhouette", by: ["Actor.sysop"], against: ["Actor.rival"], count: 1 }
		];
		expect(hackSettled(effects, { silhouettes: 0 }, sides).map((effect) => effect.id)).toEqual(["door", "elsewhere", "other"]);
		expect(hackSettled(effects, { priorBackDoorWiped: true }, sides).map((effect) => effect.id)).toEqual(["elsewhere", "other"]);
	});

	it("wipes out a back door left under the computer's older key when the hack started from it", () => {
		// Left when the computer went by its organization; the defender's roller is its key now (F-052).
		const effects = [
			{ id: "old", kind: "backDoor", by: ["Actor.hacker"], system: "Actor.corp", lead: 2 },
			{ id: "elsewhere", kind: "backDoor", by: ["Actor.hacker"], system: "Actor.bank", lead: 2 }
		];
		const renamed = { ...sides, system: "Actor.sysop", legacy: "Actor.corp" };
		expect(hackSettled(effects, { priorBackDoorWiped: true }, renamed).map((effect) => effect.id)).toEqual(["elsewhere"]);
		// One under the key it goes by now is the one the hack started from, and the older one stays.
		const both = [...effects, { id: "new", kind: "backDoor", by: ["Actor.hacker"], system: "Actor.sysop", lead: 1 }];
		expect(hackSettled(both, { priorBackDoorWiped: true }, renamed).map((effect) => effect.id)).toEqual(["old", "elsewhere"]);
		expect(hackSettled(effects, {}, renamed).map((effect) => effect.id)).toEqual(["old", "elsewhere"]);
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
		let effects = addEffect([], { id: "1", kind: "silhouette", by: ["Actor.sysop"], against: ["Actor.hacker"], count: 1 });
		effects = addEffect(effects, { id: "2", kind: "silhouette", by: ["Actor.sysop"], against: ["Actor.hacker"], count: 3 });
		expect(carriedSilhouettes(effects, ["Actor.sysop"], ["Actor.hacker"])).toBe(3);
		expect(carriedSilhouettes(effects, ["Actor.sysop"], ["Actor.other"])).toBe(0);
	});

	it("clears what lasts a mission when the next one starts, but not back doors", () => {
		const effects = [
			{ kind: "backDoor", by: [], system: "x", lead: 2 },
			{ kind: "silhouette", by: [], against: [], count: 1 },
			{ kind: "conspiracy", targets: 1 },
			{ kind: "freeTime", hours: 2 },
			{ kind: "barred", conflict: "hacking", against: [], system: "x" },
			{ kind: "control", by: [], system: "x" }
		];
		expect(missionOver(effects).map((effect) => effect.kind)).toEqual(["backDoor", "control"]);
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

describe("a Prey's win bars trying again this mission", () => {
	const parties = { predator: ["Actor.hacker", "Actor.partner"], prey: ["Actor.sysop"], system: "Item.server", organization: "Actor.org" };

	it("sets the bar a brainwashing, hack or infiltration sets, and none for a Predator's win (p372, p376, p381)", () => {
		expect(conflictBars("brainwashing", "prey", parties)[0]).toEqual({ kind: "barred", conflict: "brainwashing", by: ["Actor.sysop"], against: parties.predator });
		expect(conflictBars("hacking", "prey", parties)[0]).toMatchObject({ conflict: "hacking", system: "Item.server", against: parties.predator });
		expect(conflictBars("infiltration", "prey", parties)[0]).toMatchObject({ conflict: "infiltration", organization: "Actor.org" });
		expect(conflictBars("hacking", "predator", parties)).toEqual([]);
		expect(conflictBars("manhunt", "prey", parties)).toEqual([]);
		expect(conflictBars("chase", "prey", parties)).toEqual([]);
		expect(conflictBars("infiltration", "prey", { ...parties, organization: "" })).toEqual([]);
	});

	it("bars the same Predator, or anyone of their group, from the same target", () => {
		const effects = ["brainwashing", "hacking", "infiltration"].map((type) => conflictBars(type, "prey", parties)[0]);
		// A brainwasher's partner can't try the Prey either (p372).
		expect(barredBy(effects, "brainwashing", { predator: ["Actor.partner"], prey: ["Actor.sysop"] })).toBe(effects[0]);
		expect(barredBy(effects, "brainwashing", { predator: ["Actor.partner"], prey: ["Actor.other"] })).toBeNull();
		expect(barredBy(effects, "hacking", { predator: ["Actor.hacker"], prey: [], system: "Item.server" })).toBe(effects[1]);
		expect(barredBy(effects, "hacking", { predator: ["Actor.hacker"], prey: [], system: "Item.laptop" })).toBeNull();
		expect(barredBy(effects, "infiltration", { predator: ["Actor.hacker"], prey: [], organization: "Actor.org" })).toBe(effects[2]);
		expect(barredBy(effects, "infiltration", { predator: ["Actor.stranger"], prey: [], organization: "Actor.org" })).toBeNull();
	});
});

describe("control of a hacked system (p376)", () => {
	const parties = { predator: ["Actor.hacker"], prey: ["Actor.sysop"], system: "Item.server", computer: "Item.server" };

	it("goes to a Predator who wins", () => {
		expect(hackControl("predator", parties)).toEqual({ kind: "control", by: ["Actor.hacker"], system: "Item.server", computer: "Item.server" });
		expect(hackControl("prey", parties)).toBeNull();
		expect(hackControl("predator", { ...parties, system: "" })).toBeNull();
	});

	it("passes from whoever held it to a new Predator, and back to an owner who hacks it back", () => {
		const held = [{ kind: "control", by: ["Actor.rival"], system: "Item.server" }, { kind: "control", by: ["Actor.rival"], system: "Item.laptop" }];
		expect(controlSettled(held, "predator", parties).map((entry) => entry.system)).toEqual(["Item.laptop"]);
		// The owner hacks back the system the hacker holds, as the Predator now, and wins.
		const mine = [{ kind: "control", by: ["Actor.hacker"], system: "Item.server" }];
		expect(controlSettled(mine, "predator", { predator: ["Actor.sysop"], prey: ["Actor.hacker"], system: "Item.server" })).toEqual([]);
		// A defender who holds off an invader with control from before takes it from them.
		expect(controlSettled(mine, "prey", parties)).toEqual([]);
		expect(controlSettled(mine, null, parties)).toEqual(mine);
	});

	it("lists the systems a user's characters hold", () => {
		const effects = [{ kind: "control", by: ["Actor.hacker"], system: "a" }, { kind: "control", by: ["Actor.rival"], system: "b" }, { kind: "backDoor", by: ["Actor.hacker"] }];
		expect(controlsOf(effects, ["Actor.hacker"]).map((entry) => entry.system)).toEqual(["a"]);
		expect(controlsOf(effects, null)).toHaveLength(2);
	});

	it("loses its back doors to a purge (p376)", () => {
		const effects = [{ kind: "backDoor", system: "Item.server" }, { kind: "backDoor", system: "Item.other" }, { kind: "control", system: "Item.server" }];
		expect(purgedEffects(effects, ["Item.server"]).map((entry) => entry.system)).toEqual(["Item.other", "Item.server"]);
	});
});

describe("an Access Point (p379)", () => {
	const effects = [
		{ kind: "accessPoint", by: ["Actor.mole"], organization: "Actor.org", hours: 2 },
		{ kind: "accessPoint", by: ["Actor.mole"], organization: "Actor.spent", hours: 0 }
	];

	it("lets its holder hack that organization's system from inside while hours are left", () => {
		expect(accessPointFor(effects, ["Actor.mole"], "Actor.org")).toBe(effects[0]);
		expect(accessPointFor(effects, ["Actor.mole"], "Actor.spent")).toBeNull();
		expect(accessPointFor(effects, ["Actor.other"], "Actor.org")).toBeNull();
		expect(accessPointFor(effects, ["Actor.mole"], "")).toBeNull();
	});

	it("keeps the hours a hack didn't use", () => {
		expect(accessPointLeft(2, 30 * 60)).toBe(1.5);
		expect(accessPointLeft(1, 2 * 3600)).toBe(0);
		expect(accessPointLeft(4, 0)).toBe(4);
	});
});

describe("a Conspiracy (p379)", () => {
	it("names the characters it turned for the mission", () => {
		const effects = [{ kind: "conspiracy", turned: ["Actor.goon"] }, { kind: "conspiracy", targets: 1 }];
		expect(turnedBy(effects, "Actor.goon")).toBe(effects[0]);
		expect(turnedBy(effects, "Actor.boss")).toBeNull();
	});
});
