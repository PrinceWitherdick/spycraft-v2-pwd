import { describe, expect, it } from "vitest";
import { CATEGORY_LETTERS } from "../../module/config.js";
import {
	LATE_JOIN_WINDOW,
	MAX_TRANSMISSIONS,
	addTransmission,
	isWallStamp,
	bundleCost,
	bundleEntryProblems,
	bundleXpInput,
	defaultHolders,
	intelSteps,
	missedTransmission,
	pruneTransmissions,
	missionPickFit,
	missionPicksHeld,
	normalizeBoard,
	normalizeBundle,
	normalizeEntry,
	normalizeTimer,
	PLANNING_MINUTES,
	pickRoom,
	startTimer,
	sumUpRoom,
	teamPickPool,
	timerLeft,
	transmissionsFor,
	unanimousAnswer,
	voteTally
} from "../../module/rules/intel-phase.js";
import { emptyMission, ledgerInput, missionXp, normalizeMission } from "../../module/rules/mission.js";

const pick = (caliber, extra = {}) => ({ kind: "pick", caliber, uuid: "Compendium.x.Item.a", name: "Thing", holder: "a1", ...extra });
const common = (name = "rope") => ({ kind: "common", name, holder: "a1" });

describe("the mission bundle (p219, p431)", () => {
	it("costs 10 × Caliber a pick and 1 a Common Item: the p220 example costs 70", () => {
		const bundle = normalizeBundle({ items: [pick(1), pick(2), pick(2), pick(2)], status: "accepted" });
		expect(bundleCost(bundle)).toEqual({ calibers: [1, 2, 2, 2], commonItems: 0, xp: 70 });
		const withItems = normalizeBundle({ items: [pick(4), common(), common(), common()] });
		expect(bundleCost(withItems).xp).toBe(43);
	});

	it("costs XP only once accepted (p219), and shows what a draft or an offer would cost", () => {
		const items = [pick(3), common()];
		const none = { calibers: [], commonItems: 0 };
		const cost = { calibers: [3], commonItems: 1 };
		const input = (status, options) => bundleXpInput(normalizeBundle({ items, status }), options);
		expect(input("accepted")).toEqual(cost);
		for (const status of ["draft", "offered", "refused"]) expect(input(status), status).toEqual(none);
		for (const status of ["draft", "offered", "accepted"]) expect(input(status, { projected: true }), status).toEqual(cost);
		expect(input("refused", { projected: true })).toEqual(none);
	});

	it("reads a bundle with no items as an empty draft", () => {
		expect(normalizeBundle({})).toEqual({ items: [], status: "draft", votes: {} });
		expect(normalizeBundle(null)).toEqual({ items: [], status: "draft", votes: {} });
	});

	it("keeps the ledger's XP reading the bundle as before", () => {
		const ledger = normalizeMission({ ...emptyMission(), bundle: { items: [pick(3), pick(2), ...Array.from({ length: 4 }, () => ({ kind: "common" }))], status: "accepted" } });
		expect(missionXp(ledgerInput(ledger)).bundle).toBe(-54);
		const refused = normalizeMission({ ...emptyMission(), bundle: { items: [pick(3)], status: "refused" } });
		expect(missionXp(ledgerInput(refused)).bundle).toBe(-0);
		const offered = normalizeMission({ ...emptyMission(), bundle: { items: [pick(3)], status: "offered" } });
		expect(missionXp(ledgerInput(offered)).bundle).toBe(-0);
		expect(missionXp(ledgerInput(offered, { projected: true })).bundle).toBe(-30);
	});

	it("starts a new mission with an empty draft", () => {
		expect(normalizeMission(emptyMission()).bundle).toEqual({ items: [], status: "draft", votes: {} });
	});

	it("drops votes that aren't Accept or Refuse, and caps a pick's Caliber at V", () => {
		const bundle = normalizeBundle({ items: [{ kind: "pick", caliber: 9 }], votes: { a: "accept", b: "maybe" } });
		expect(bundle.votes).toEqual({ a: "accept" });
		expect(bundle.items[0].caliber).toBe(5);
	});

	it("notes a pick with no item chosen, one above the mission's Caliber, and an entry with no one to carry it", () => {
		const [entry] = normalizeBundle({ items: [{ kind: "pick", caliber: 3 }] }).items;
		expect(bundleEntryProblems(entry, 2)).toEqual(["unchosen", "aboveCaliber", "noHolder"]);
		const [ready] = normalizeBundle({ items: [pick(2)] }).items;
		expect(bundleEntryProblems(ready, 2)).toEqual([]);
	});

	it("tallies the team's votes", () => {
		expect(voteTally({ a: "accept", b: "accept" }, ["a", "b", "c"])).toEqual({ accept: ["a", "b"], refuse: [], waiting: ["c"] });
		// A vote for an agent no longer on the team doesn't count.
		expect(voteTally({ gone: "refuse" }, ["a"]).refuse).toEqual([]);
	});
});

describe("the team's answer to the bundle (p219)", () => {
	const team = ["a1", "a2", "a3"];

	it("is given once every agent has voted the same way", () => {
		expect(unanimousAnswer({ a1: "accept", a2: "accept", a3: "accept" }, team)).toBe("accepted");
		expect(unanimousAnswer({ a1: "refuse", a2: "refuse", a3: "refuse" }, team)).toBe("refused");
	});

	it("waits while anyone has yet to vote, or the team is split", () => {
		expect(unanimousAnswer({ a1: "accept", a2: "accept" }, team), "one still to vote").toBe(null);
		expect(unanimousAnswer({ a1: "accept", a2: "accept", a3: "refuse" }, team), "split").toBe(null);
		expect(unanimousAnswer({}, team)).toBe(null);
	});

	it("isn't given by no team at all, or by the votes of agents who aren't on it", () => {
		expect(unanimousAnswer({ a1: "accept" }, [])).toBe(null);
		expect(unanimousAnswer({ a1: "accept", gone: "refuse" }, ["a1"])).toBe("accepted");
	});
});

describe("who carries the bundle's gear (p431)", () => {
	const agents = [{ id: "soldier", picks: { W: 2 } }, { id: "hacker", picks: { E: 2, G: 1 } }, { id: "faceman", picks: {} }];
	const entry = (id, extra = {}) => normalizeEntry({ kind: "pick", caliber: 1, uuid: "x", ...extra }, id);

	it("gives a pick to an agent whose classes use its category", () => {
		const holders = defaultHolders([entry("gun", { category: "W" }), entry("laptop", { category: "E" })], agents);
		expect(holders).toEqual({ gun: "soldier", laptop: "hacker" });
	});

	it("spreads what anyone could carry to whoever carries least", () => {
		const items = [entry("gun", { category: "W" }), normalizeEntry({ kind: "common", name: "rope" }, "rope"), normalizeEntry({ kind: "common", name: "tape" }, "tape"),
			entry("car", { category: "V" })];
		// The soldier has the gun, so the Common Items go to the other two, and the car (no one's category) back to the soldier.
		expect(defaultHolders(items, agents)).toEqual({ gun: "soldier", rope: "hacker", tape: "faceman", car: "soldier" });
	});

	it("leaves alone what someone carries or already holds, and counts it against them", () => {
		const items = [entry("held", { category: "E", holder: "hacker" }), entry("out", { category: "E", issued: { actor: "hacker", item: "i1" } }),
			entry("second", { category: "E" }), entry("gone", { category: "W", holder: "deleted" })];
		// The second Electronics pick still goes to the hacker, the only one who uses it; the entry whose holder is gone is given anew.
		expect(defaultHolders(items, agents)).toEqual({ second: "hacker", gone: "soldier" });
	});

	it("gives nothing with no team", () => {
		expect(defaultHolders([entry("gun", { category: "W" })], [])).toEqual({});
	});
});

describe("Sum Up's extra Intel Phase (p73)", () => {
	it("counts the gear an agent chose with their own mission picks", () => {
		expect(missionPicksHeld(["mission", "possession", "mission", "team", "bundle", ""])).toBe(2);
		expect(missionPicksHeld([])).toBe(0);
	});

	it("gives the analyst room only for what they've put back, and no one else any", () => {
		const sumUp = { by: "analyst", held: 3 };
		// Nothing put back yet: nothing new may be taken, whatever picks the count shows.
		expect(sumUpRoom({ sumUp, actorId: "analyst", heldNow: 3, room: 2 })).toBe(0);
		// One put back: one may replace it.
		expect(sumUpRoom({ sumUp, actorId: "analyst", heldNow: 2, room: 2 })).toBe(1);
		// Never more than the category's own picks leave.
		expect(sumUpRoom({ sumUp, actorId: "analyst", heldNow: 0, room: 1 })).toBe(1);
		expect(sumUpRoom({ sumUp, actorId: "other", heldNow: 0, room: 4 })).toBe(0);
	});

	it("leaves the usual room when no Sum Up is under way", () => {
		expect(sumUpRoom({ sumUp: null, actorId: "anyone", heldNow: 1, room: 4 })).toBe(4);
	});
});

describe("the planning countdown (p425)", () => {
	it("runs 10 minutes unless the GC says otherwise", () => {
		expect(PLANNING_MINUTES).toBe(10);
		expect(startTimer(0, 1000)).toEqual({ endsAt: 1000 + 10 * 60_000, minutes: 10 });
		expect(startTimer(3, 0)).toEqual({ endsAt: 180_000, minutes: 3 });
		expect(startTimer(9999, 0).minutes).toBe(120);
	});

	it("shows the time left, turns urgent in its last minute, and is over at nothing", () => {
		const timer = startTimer(10, 0);
		expect(timerLeft(timer, 0)).toEqual({ ms: 600_000, text: "10:00", over: false, urgent: false });
		expect(timerLeft(timer, 600_000 - 59_500)).toMatchObject({ text: "01:00", urgent: true, over: false });
		expect(timerLeft(timer, 600_000 - 500)).toMatchObject({ text: "00:01", urgent: true });
		expect(timerLeft(timer, 600_000)).toEqual({ ms: 0, text: "00:00", over: true, urgent: false });
		expect(timerLeft(timer, 900_000).over).toBe(true);
		expect(timerLeft(null, 0)).toBe(null);
	});

	it("stays on the board for its mission, and goes with it", () => {
		const timer = startTimer(5, 100);
		expect(normalizeBoard({ mission: 4, timer }, 4).timer).toEqual(timer);
		expect(normalizeBoard({ mission: 4, timer }, 5).timer).toBe(null);
		expect(normalizeBoard({ mission: 4 }, 4).timer).toBe(null);
		for (const broken of [{ endsAt: "soon" }, { endsAt: 0 }, 7, null]) expect(normalizeTimer(broken)).toBe(null);
	});
});

describe("an agent's steps through the Intel Phase (p219–221)", () => {
	const base = { bundle: "draft", bundleEmpty: true, picks: { allowed: 4, spent: 0 }, commons: { allowed: 5, taken: 0 }, load: "light", reserve: { limit: 2, held: 0, items: 0 }, ready: false };
	const states = (input) => Object.fromEntries(intelSteps({ ...base, ...input }).map((step) => [step.key, step.state]));
	const stepOf = (input, key) => intelSteps({ ...base, ...input }).find((step) => step.key === key);

	it("come in the book's order", () => {
		expect(intelSteps(base).map((step) => step.key)).toEqual(["bundle", "picks", "commons", "load", "reserve", "ready"]);
	});

	it("skip the bundle until one is offered, wait on this agent's vote, and put it behind them once answered", () => {
		expect(states({}).bundle).toBe("skip");
		expect(states({ bundle: "draft", bundleEmpty: false }).bundle, "the GC is still building it").toBe("skip");
		expect(states({ bundle: "offered", bundleEmpty: false }).bundle).toBe("todo");
		expect(states({ bundle: "offered", bundleEmpty: false, voted: true }).bundle).toBe("done");
		for (const bundle of ["accepted", "refused"]) expect(states({ bundle, bundleEmpty: false }).bundle, bundle).toBe("done");
	});

	it("count the picks still to spend, and flag more spent than there are", () => {
		expect(stepOf({ picks: { allowed: 4, spent: 1 } }, "picks")).toEqual({ key: "picks", state: "todo", left: 3 });
		expect(stepOf({ picks: { allowed: 4, spent: 4 } }, "picks")).toEqual({ key: "picks", state: "done", left: 0 });
		expect(stepOf({ picks: { allowed: 4, spent: 6 }, picksOver: true }, "picks")).toEqual({ key: "picks", state: "warn", over: 2 });
		// Over in one category while under in all still needs a look.
		expect(stepOf({ picks: { allowed: 4, spent: 3 }, picksOver: true }, "picks").state).toBe("warn");
		// A burned agent has no picks (p442).
		expect(states({ picks: { allowed: 0, spent: 0 } }).picks).toBe("skip");
	});

	it("count Reserve Common Items toward this mission's Common Items", () => {
		expect(stepOf({ commons: { allowed: 5, taken: 2 } }, "commons")).toEqual({ key: "commons", state: "todo", left: 3 });
		expect(stepOf({ commons: { allowed: 5, taken: 3 }, reserve: { limit: 2, held: 2, items: 2 } }, "commons").state).toBe("done");
		expect(stepOf({ commons: { allowed: 5, taken: 7 } }, "commons")).toEqual({ key: "commons", state: "warn", over: 2 });
	});

	it("pass a light load and flag any heavier", () => {
		expect(states({}).load).toBe("done");
		for (const load of ["medium", "heavy", "extreme", "overloaded"]) expect(states({ load }).load, load).toBe("warn");
	});

	it("offer the Reserve what's unchosen while it has room, and none with no Wisdom bonus (p221)", () => {
		// Four picks and five Common Items unchosen, room for two.
		expect(stepOf({}, "reserve")).toEqual({ key: "reserve", state: "todo", left: 2 });
		expect(stepOf({ reserve: { limit: 2, held: 2, items: 0 } }, "reserve").state, "full").toBe("done");
		expect(stepOf({ reserve: { limit: 2, held: 3, items: 0 } }, "reserve")).toEqual({ key: "reserve", state: "warn", over: 1 });
		expect(states({ reserve: { limit: 0, held: 0, items: 0 } }).reserve).toBe("skip");
		expect(states({ picks: { allowed: 4, spent: 4 }, commons: { allowed: 5, taken: 5 } }).reserve, "nothing left to hold").toBe("done");
	});

	it("count, at Ready, what's neither chosen nor held and so lost", () => {
		expect(stepOf({ picks: { allowed: 4, spent: 3 }, commons: { allowed: 5, taken: 3 } }, "ready")).toEqual({ key: "ready", state: "todo", lost: 3 });
		expect(stepOf({ picks: { allowed: 4, spent: 4 }, commons: { allowed: 5, taken: 5 } }, "ready")).toEqual({ key: "ready", state: "todo", lost: 0 });
		expect(stepOf({ ready: true }, "ready")).toEqual({ key: "ready", state: "done" });
	});
});

describe("the Intel Phase board", () => {
	const record = (id, extra = {}) => ({ id, page: `JournalEntry.j.JournalEntryPage.${id}`, title: id, style: "terminal", to: [], reader: "", at: 1000, by: "gm", ...extra });

	it("reads a board from an earlier mission as empty", () => {
		const stored = { mission: 2, transmissions: [record("t1")], ready: { a: true } };
		expect(normalizeBoard(stored, 2).transmissions).toHaveLength(1);
		expect(normalizeBoard(stored, 3)).toEqual({ mission: 3, transmissions: [], ready: {}, timer: null, located: null });
		expect(normalizeBoard(undefined, 1)).toEqual({ mission: 1, transmissions: [], ready: {}, timer: null, located: null });
	});

	it("keeps a briefing sent quietly as quiet, and any other as not", () => {
		const board = normalizeBoard({ mission: 1, transmissions: [record("quiet", { quiet: true }), record("loud"), record("odd", { quiet: "yes" })] }, 1);
		expect(board.transmissions.map((entry) => entry.quiet)).toEqual([true, false, false]);
	});

	it("forgets briefings whose pages are gone, however often they were sent", () => {
		const board = normalizeBoard({ mission: 1, transmissions: [record("a"), record("b"), record("a2", { page: record("a").page })] }, 1);
		expect(pruneTransmissions(board, [record("b").page]).transmissions.map(({ id }) => id)).toEqual(["b"]);
		expect(pruneTransmissions(board, [record("a").page, record("b").page])).toBe(board);
	});

	it("keeps only the newest briefings", () => {
		let board = normalizeBoard({}, 1);
		for (let index = 0; index < MAX_TRANSMISSIONS + 3; index++) board = addTransmission(board, record(`t${index}`));
		expect(board.transmissions).toHaveLength(MAX_TRANSMISSIONS);
		expect(board.transmissions.at(-1).id).toBe(`t${MAX_TRANSMISSIONS + 2}`);
	});

	it("gives each user the briefings sent to everyone or to them, newest first; the GC sees all", () => {
		const board = normalizeBoard({ mission: 1, transmissions: [record("all"), record("mine", { to: ["u1"] }), record("theirs", { to: ["u2"] })] }, 1);
		expect(transmissionsFor(board, "u1", false).map((entry) => entry.id)).toEqual(["mine", "all"]);
		expect(transmissionsFor(board, "u2", false).map((entry) => entry.id)).toEqual(["theirs", "all"]);
		expect(transmissionsFor(board, "gm", true)).toHaveLength(3);
	});

	it("shows a late joiner the newest briefing they missed, if it's recent", () => {
		const board = normalizeBoard({ mission: 1, transmissions: [record("old", { at: 0 }), record("new", { at: 5000 })] }, 1);
		expect(missedTransmission(board, "u1", false, [], 6000)?.id).toBe("new");
		expect(missedTransmission(board, "u1", false, ["new"], 6000)).toBeNull();
		expect(missedTransmission(board, "u1", false, [], 5000 + LATE_JOIN_WINDOW + 1)).toBeNull();
	});
});

describe("what fits an agent's mission picks (p220–221)", () => {
	const picks = {
		categories: [{ key: "T", class: 2, spent: 1 }, { key: "W", class: 1, spent: 1 }, { key: "R", class: 0, spent: 0 }],
		charisma: { bonus: 2, used: 1, categories: ["G", "T", "V", "R"] }
	};

	it("counts the class picks left, plus Charisma's where it may draw", () => {
		expect(pickRoom(picks, "T")).toEqual({ class: 1, charisma: 1, total: 2 });
		expect(pickRoom(picks, "W")).toEqual({ class: 0, charisma: 0, total: 0 });
		expect(pickRoom(picks, "R")).toEqual({ class: 0, charisma: 1, total: 1 });
		const penalty = { ...picks, charisma: { bonus: 0, used: 0, categories: ["G", "T", "V", "R"] } };
		expect(pickRoom(penalty, "R").total).toBe(0);
	});

	// F-056: a gear restriction's pick comes off the total, which no category's room may pass (p439, Table 7.8).
	it("holds each category's room to the picks left in all", () => {
		const restricted = { ...picks, total: { allowed: 3, spent: 3 } };
		expect(pickRoom(restricted, "T")).toEqual({ class: 1, charisma: 1, total: 0 });
		expect(pickRoom({ ...picks, total: { allowed: 4, spent: 3 } }, "T").total).toBe(1);
		expect(pickRoom({ ...picks, total: { allowed: 9, spent: 3 } }, "T").total).toBe(2);
	});

	it("needs the Intel Phase, a pick left, and a Caliber within the mission's and the Tools'", () => {
		expect(missionPickFit({ caliber: 2, room: 1, caliberLimit: 2 })).toEqual({ fits: true, reason: "" });
		expect(missionPickFit({ caliber: 2, room: 1, caliberLimit: 2, inPhase: false }).reason).toBe("phaseOver");
		expect(missionPickFit({ caliber: 2, room: 0, caliberLimit: 2 }).reason).toBe("noRoom");
		expect(missionPickFit({ caliber: 3, room: 1, caliberLimit: 2 }).reason).toBe("aboveCaliber");
		expect(missionPickFit({ caliber: 2, room: 1, caliberLimit: 3, toolLimit: 1 }).reason).toBe("aboveTools");
	});

	it("pools the team pick: three agents giving a pick from any category, for an item of one they gave (p221)", () => {
		const pool = teamPickPool([
			{ id: "a", teamPick: "E", teamItems: [] },
			{ id: "b", teamPick: "G", teamItems: [] },
			{ id: "c", teamPick: "W", teamItems: [] }
		]);
		expect(pool.map((row) => row.category)).toEqual(CATEGORY_LETTERS.filter((key) => ["E", "G", "W"].includes(key)));
		expect(pool.every((row) => row.complete && row.open)).toBe(true);
	});

	it("needs three agents for the team pick", () => {
		const pool = teamPickPool([{ id: "a", teamPick: "W", teamItems: [] }, { id: "b", teamPick: "T", teamItems: [] }, { id: "c", teamPick: "", teamItems: [] }]);
		expect(pool.some((row) => row.complete || row.open)).toBe(false);
	});

	it("allows the team pick once a mission, however many agents gave", () => {
		const pool = teamPickPool([
			...["a", "b", "c"].map((id) => ({ id, teamPick: "W", teamItems: id === "b" ? [{ category: "W" }] : [] })),
			...["d", "e", "f"].map((id) => ({ id, teamPick: "T", teamItems: [] }))
		]);
		expect(pool.find((row) => row.category === "W")).toMatchObject({ complete: true, holders: ["b"], open: false });
		expect(pool.find((row) => row.category === "T")).toMatchObject({ complete: true, holders: [], open: false });
	});
});

describe("a bundle entry's holder", () => {
	const entry = normalizeEntry({ kind: "common", name: "Rope", holder: "gone" }, "one");

	it("counts as missing once the agent is gone", () => {
		expect(bundleEntryProblems(entry, 1)).toEqual([]);
		expect(bundleEntryProblems(entry, 1, () => true)).toEqual([]);
		expect(bundleEntryProblems(entry, 1, () => false)).toEqual(["noHolder"]);
	});
});

describe("stamps on the browser's clock (F-068)", () => {
	it("tells a time of day from a stamp made on core's session clock", () => {
		expect(isWallStamp(Date.UTC(2026, 11, 12, 16, 10))).toBe(true);
		// 661,654 ms into a session: drawn as a date, it's Jan 1, 1970.
		expect(isWallStamp(661_654)).toBe(false);
		expect(isWallStamp(null)).toBe(false);
		expect(isWallStamp(undefined)).toBe(false);
	});
	it("misses no transmission sent in an earlier session's count", () => {
		const board = addTransmission({ transmissions: [] }, { id: "a", at: 661_654, to: [] });
		expect(missedTransmission(board, "u1", false, [], Date.UTC(2026, 11, 12))).toBeNull();
	});
});
