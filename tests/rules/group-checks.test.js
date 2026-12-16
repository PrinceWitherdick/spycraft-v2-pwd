import { describe, expect, it } from "vitest";
import {
	actionDiceFormula,
	defaultThreatLevel,
	explodesDramatic,
	sessionDice
} from "../../module/rules/action-dice.js";
import { cardModifiers, cardOutcome, changeCard } from "../../module/rules/check-card.js";
import {
	assignRoles,
	directedHolds,
	directedLasts,
	mayRoll,
	npcGroupBarred,
	npcTeamNeed,
	participantDc,
	summarizeCooperative,
	summarizeDirected,
	summarizeOpposed,
	withCommanders
} from "../../module/rules/group-checks.js";
import { stackModifiers } from "../../module/rules/modifiers.js";

/** A participant who has rolled. */
const rolled = (id, role, outcome, extra = {}) => ({ id, name: id, role, bonus: outcome.bonus ?? 0, outcome, ...extra });
const waiting = (id, role, bonus = 0, extra = {}) => ({ id, name: id, role, bonus, outcome: null, ...extra });

describe("assignRoles", () => {
	it("makes the lead a leader or tutor and everyone else helpers or watchers", () => {
		expect(assignRoles("cooperative", ["a", "b"], "a")).toEqual({ a: "leader", b: "helper" });
		expect(assignRoles("directed", ["a", "b"], "b")).toEqual({ a: "watcher", b: "tutor" });
		expect(assignRoles("opposed", ["a", "b"], null)).toEqual({ a: "side", b: "side" });
		expect(assignRoles("team", ["a"], null)).toEqual({ a: "member" });
	});
});

describe("mayRoll (p93–94)", () => {
	it("lets only the best (or worst) member roll a team check, and only once", () => {
		const team = [waiting("a", "member", 4), waiting("b", "member", 9), waiting("c", "member", 9)];
		expect([...mayRoll({ mode: "team", need: "best", participants: team })]).toEqual(["b", "c"]);
		expect([...mayRoll({ mode: "team", need: "worst", participants: team })]).toEqual(["a"]);
		const done = [team[0], rolled("b", "member", { result: 20 }), team[2]];
		expect(mayRoll({ mode: "team", participants: done }).size).toBe(0);
	});

	it("lets helpers roll only after the leader", () => {
		const coop = [waiting("a", "leader"), waiting("b", "helper")];
		expect([...mayRoll({ mode: "cooperative", participants: coop })]).toEqual(["a"]);
		coop[0] = rolled("a", "leader", { result: 25 });
		expect([...mayRoll({ mode: "cooperative", participants: coop })]).toEqual(["b"]);
	});

	it("lets every side of an opposed check roll, and only the tutor of a directed one", () => {
		expect(mayRoll({ mode: "opposed", participants: [waiting("a", "side"), waiting("b", "side")] }).size).toBe(2);
		expect([...mayRoll({ mode: "directed", participants: [waiting("t", "tutor"), waiting("w", "watcher")] })]).toEqual(["t"]);
	});
});

describe("summarizeCooperative (p93)", () => {
	it("sets the helper DC from the leader's result before helpers", () => {
		const leader = rolled("a", "leader", { result: 34, baseResult: 32 });
		expect(summarizeCooperative({ participants: [leader], dc: null }).helperDc).toBe(22);
		expect(summarizeCooperative({ participants: [leader], dc: 30 }).helperDc).toBe(15);
		expect(summarizeCooperative({ participants: [waiting("a", "leader")], dc: 30 }).helperDc).toBeNull();
	});

	it("totals the helpers and spots a ruined task", () => {
		const summary = summarizeCooperative({
			participants: [
				rolled("a", "leader", { result: 30 }),
				rolled("b", "helper", { success: true, critical: true }),
				rolled("c", "helper", { success: true }),
				rolled("d", "helper", { success: false, criticalFailure: true }),
				waiting("e", "helper")
			],
			dc: 25
		});
		expect(summary).toMatchObject({ synergy: 2, unnamed: 1, ruined: true });
	});

	it("knows when there are more helpers than the check allows", () => {
		const participants = [waiting("a", "leader"), waiting("b", "helper"), waiting("c", "helper")];
		expect(summarizeCooperative({ participants, dc: null, cooperative: "cha", leaderChaMod: 1 })).toMatchObject({ maxHelpers: 1, tooMany: true });
		expect(summarizeCooperative({ participants, dc: null, cooperative: 5 }).tooMany).toBe(false);
	});
});

describe("summarizeOpposed (p93, p99)", () => {
	it("ranks the sides once all have rolled and names the winner", () => {
		const summary = summarizeOpposed([
			rolled("a", "side", { result: 18, bonus: 4 }),
			rolled("b", "side", { result: 22, bonus: 2 })
		]);
		expect(summary).toMatchObject({ complete: true, winner: "b", needsRollOff: false });
	});

	it("waits for everyone", () => {
		expect(summarizeOpposed([rolled("a", "side", { result: 18 }), waiting("b", "side")])).toMatchObject({ complete: false, winner: null });
	});

	it("calls for a roll-off when result and bonus both tie, and uses it", () => {
		const tied = [rolled("a", "side", { result: 20, bonus: 5 }), rolled("b", "side", { result: 20, bonus: 5 })];
		expect(summarizeOpposed(tied).needsRollOff).toBe(true);
		const rolledOff = [{ ...tied[0], rollOff: 3 }, { ...tied[1], rollOff: 15 }];
		expect(summarizeOpposed(rolledOff).winner).toBe("b");
	});

	it("lets a race end in a tie", () => {
		const tied = [rolled("a", "side", { result: 20, bonus: 5 }), rolled("b", "side", { result: 20, bonus: 1 })];
		expect(summarizeOpposed(tied, { breakTies: false })).toMatchObject({ needsRollOff: false, winner: null });
		expect(summarizeOpposed(tied, { breakTies: false }).places[0]).toHaveLength(2);
	});
});

describe("summarizeDirected (p94)", () => {
	it("helps watchers 4 or more ranks behind the tutor", () => {
		const summary = summarizeDirected([
			rolled("t", "tutor", { success: true }, { ranks: 8 }),
			waiting("w1", "watcher", 0, { ranks: 3 }),
			waiting("w2", "watcher", 0, { ranks: 7 })
		]);
		expect(summary).toMatchObject({ succeeded: true, benefit: 2 });
		expect(summary.watchers.map((w) => w.benefits)).toEqual([true, false]);
	});

	it("gives a Student watcher +2 and his rise, never past +5 (p27, p98; F-332)", () => {
		const summary = summarizeDirected([
			rolled("t", "tutor", { success: true }, { ranks: 8 }),
			waiting("w1", "watcher", 0, { ranks: 3, synergyBoost: 4 }),
			waiting("w2", "watcher", 0, { ranks: 3, synergyBoost: 1 })
		]);
		expect(summary.watchers.map((w) => w.bonus)).toEqual([5, 3]);
	});
});

describe("cooperative help on the leader's card (p93)", () => {
	const modifiers = stackModifiers([{ label: "ranks", value: 5 }, { label: "synergy", type: "synergy", value: 1 }]).modifiers;
	const leader = {
		natural: 10, bonus: 6, modifiers, cap: 30, threat: 20, error: 1, dc: 20, take: 0, mode: "active",
		boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0
	};

	it("adds helper synergy only where it beats the leader's own, and every helper critical", () => {
		const helped = changeCard(leader, { type: "cooperative", cooperative: { synergy: 3, unnamed: 1, ruined: false } });
		// Synergy +3 replaces +1; the critical adds 1: 5 + 3 + 1.
		expect(cardModifiers(helped).bonus).toBe(9);
		expect(cardOutcome(helped)).toMatchObject({ result: 19, baseResult: 16, ruined: false });
	});

	it("marks a ruined task", () => {
		const ruined = changeCard(leader, { type: "cooperative", cooperative: { synergy: 0, unnamed: 0, ruined: true } });
		expect(cardOutcome(ruined).ruined).toBe(true);
	});
});

describe("Threat Level and session dice (p63, p425)", () => {
	it("follows the book's Threat Level examples", () => {
		expect(defaultThreatLevel([5, 5, 5, 5, 5])).toBe(5);
		expect(defaultThreatLevel([5, 5, 5, 5, 5, 5])).toBe(6);
		expect(defaultThreatLevel([10, 11, 13, 19])).toBe(11);
		expect(defaultThreatLevel([])).toBe(1);
		expect(defaultThreatLevel(Array(10).fill(20))).toBe(20);
	});

	it("adds a die per 2 points the Threat Level is above the team's average", () => {
		expect(sessionDice({ count: 3, threatLevel: 8, teamLevels: [3, 4, 5] })).toBe(5);
		expect(sessionDice({ count: 3, threatLevel: 4, teamLevels: [3, 4, 5] })).toBe(3);
		expect(sessionDice({ count: 3, threatLevel: 8, teamLevels: [] })).toBe(3);
	});
});

describe("dramatic GC dice (p426)", () => {
	it("explode on the lowest and highest faces", () => {
		expect([1, 2, 9, 10].map((result) => explodesDramatic(result, 10))).toEqual([true, false, false, true]);
		expect(actionDiceFormula({ count: 1, die: 8, dramatic: true })).toBe("1d8xe");
	});
});

describe("participantDc (p93)", () => {
	const group = { dc: 20 };

	it("gives helpers their own DC once the leader has rolled", () => {
		const participants = [rolled("lead", "leader", { result: 32 }), waiting("help", "helper")];
		expect(participantDc(group, participants[1], participants)).toBe(15);
		expect(participantDc(group, participants[0], participants)).toBe(20);
	});

	it("gives an opposed side no DC", () => {
		expect(participantDc(group, waiting("a", "side"), [])).toBeNull();
	});
});

describe("NPC group team checks (p93, p453)", () => {
	it("leaves an ordinary group to what the team needs", () => {
		expect(npcTeamNeed("worst", [])).toEqual({ need: "worst", rule: null });
		expect(npcTeamNeed("best", ["commander"])).toEqual({ need: "best", rule: null });
	});

	it("takes the higher bonus for a synchronized group and the lower for an uncoordinated one", () => {
		expect(npcTeamNeed("worst", ["synchronized"])).toEqual({ need: "best", rule: "synchronized" });
		expect(npcTeamNeed("best", new Set(["uncoordinated"]))).toEqual({ need: "worst", rule: "uncoordinated" });
	});

	it("rolls the group's or its commander's bonus as the quality says", () => {
		const members = [waiting("group", "member", 4), waiting("commander", "member", 7)];
		const roller = (traits) => [...mayRoll({ mode: "team", need: npcTeamNeed("worst", traits).need, participants: members })];
		expect(roller(["synchronized"])).toEqual(["commander"]);
		expect(roller(["uncoordinated"])).toEqual(["group"]);
	});

	it("keeps an uncoordinated group from cooperative and directed checks", () => {
		expect(npcGroupBarred("cooperative", ["uncoordinated"])).toBe(true);
		expect(npcGroupBarred("directed", ["uncoordinated"])).toBe(true);
		expect(npcGroupBarred("team", ["uncoordinated"])).toBe(false);
		expect(npcGroupBarred("cooperative", ["synchronized"])).toBe(false);
	});
});

describe("a squad's commander (p449)", () => {
	it("joins the squad's check and takes the lead the squad was given", () => {
		const result = withCommanders({ chosen: ["squad", "boss"], commanders: { squad: "sergeant" }, lead: "squad" });
		expect(result).toEqual({ chosen: ["squad", "boss", "sergeant"], lead: "sergeant", added: ["sergeant"] });
	});

	it("adds no one twice, and leaves other leads alone", () => {
		expect(withCommanders({ chosen: ["squad", "sergeant"], commanders: { squad: "sergeant" }, lead: "boss" }))
			.toEqual({ chosen: ["squad", "sergeant"], lead: "boss", added: [] });
		expect(withCommanders({ chosen: ["boss"], commanders: { squad: "sergeant" } })).toEqual({ chosen: ["boss"], lead: null, added: [] });
	});
});

describe("a directed check's lasting synergy (p94)", () => {
	it("lasts the scene or the tutor's ranks in minutes; a critical, the next scene or twice that", () => {
		expect(directedLasts({ ranks: 8, critical: false, scene: 3, now: 1000 })).toEqual({ scene: 3, until: 1480 });
		expect(directedLasts({ ranks: 8, critical: true, scene: 3, now: 1000 })).toEqual({ scene: 4, until: 1960 });
	});

	it("holds until either runs out", () => {
		const kept = { scene: 3, until: 1480 };
		expect(directedHolds(kept, { scene: 3, now: 1480 })).toBe(true);
		expect(directedHolds(kept, { scene: 3, now: 1481 })).toBe(false);
		expect(directedHolds(kept, { scene: 4, now: 1100 })).toBe(false);
		expect(directedHolds(null, { scene: 3, now: 1000 })).toBe(false);
	});
});
