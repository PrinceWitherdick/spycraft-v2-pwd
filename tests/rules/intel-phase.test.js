import { describe, expect, it } from "vitest";
import { CATEGORY_LETTERS } from "../../module/config.js";
import {
	LATE_JOIN_WINDOW,
	MAX_TRANSMISSIONS,
	addTransmission,
	bundleCost,
	bundleEntryProblems,
	bundleXpInput,
	missedTransmission,
	missionPickFit,
	normalizeBoard,
	normalizeBundle,
	normalizeEntry,
	pickRoom,
	teamPickPool,
	transmissionsFor,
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

	it("turns an old ledger's counts into entries with fixed ids, accepted, at the same cost", () => {
		const old = { calibers: [1, 2, 2], commonItems: 3 };
		const bundle = normalizeBundle(old);
		expect(bundle.status).toBe("accepted");
		expect(bundle.items.map((entry) => entry.id)).toEqual(["legacy-pick-0", "legacy-pick-1", "legacy-pick-2", "legacy-common-0", "legacy-common-1", "legacy-common-2"]);
		expect(bundleCost(bundle).xp).toBe(53);
		expect(normalizeBundle(old)).toEqual(bundle);
		expect(normalizeBundle({ calibers: [], commonItems: 0 }).status).toBe("draft");
	});

	it("keeps the ledger's XP reading the bundle as before", () => {
		const ledger = normalizeMission({ ...emptyMission(), bundle: { calibers: [3, 2], commonItems: 4 } });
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

describe("the Intel Phase board", () => {
	const record = (id, extra = {}) => ({ id, page: `JournalEntry.j.JournalEntryPage.${id}`, title: id, style: "terminal", to: [], reader: "", at: 1000, by: "gm", ...extra });

	it("reads a board from an earlier mission as empty", () => {
		const stored = { mission: 2, transmissions: [record("t1")], ready: { a: true } };
		expect(normalizeBoard(stored, 2).transmissions).toHaveLength(1);
		expect(normalizeBoard(stored, 3)).toEqual({ mission: 3, transmissions: [], ready: {} });
		expect(normalizeBoard(undefined, 1)).toEqual({ mission: 1, transmissions: [], ready: {} });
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
