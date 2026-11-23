import { describe, expect, it } from "vitest";
import {
	CRACKED_LEAD,
	EARMARKED_EVENTS,
	FIGHTS,
	SHOWDOWN_LEAD,
	SMASH_ALTITUDE,
	SNAP_DAMAGE,
	altitudeAfter,
	altitudeSmash,
	chaseEdge,
	convertBonus,
	crackedLead,
	earmarkedDice,
	edgeBetween,
	edgeLapsed,
	fightOutcome,
	grantLasting,
	nextLasting,
	outOfFight,
	romanceDue,
	romanceEnding,
	startLasting
} from "../../module/rules/conflict-scenes.js";
import { actionBudget } from "../../module/rules/initiative.js";
import { callToAction, stageActions, stageOf, stepStrip } from "../../module/rules/conflict-view.js";
import { BARRING_CONFLICTS, MISSION_EFFECTS, barredBy, conflictBar, crackedBefore, crackedEffect } from "../../module/rules/intel.js";

describe("chase Attack and Defense in combat (p369)", () => {
	it("gives +4, and +2 and 1 more threat or error range for each time beyond the first", () => {
		expect(chaseEdge({ attack: 1 }, 3)).toEqual({ attack: 4, threat: 0, defense: 0, error: 0, round: 3 });
		expect(chaseEdge({ attack: 3, defense: 2 }, 1)).toEqual({ attack: 8, threat: 2, defense: 6, error: 1, round: 1 });
		expect(chaseEdge({ lead: 2 }, 1)).toBeNull();
		expect(chaseEdge({}, 1)).toBeNull();
	});

	it("lasts its full round: through the next opposed check, or past a paused round", () => {
		const edge = { round: 2 };
		expect(edgeLapsed(edge, 2, true)).toBe(false);
		expect(edgeLapsed(edge, 3)).toBe(false);
		expect(edgeLapsed(edge, 3, true)).toBe(true);
		expect(edgeLapsed(edge, 4)).toBe(true);
		expect(edgeLapsed(null, 9, true)).toBe(false);
	});

	it("counts the attacker's Attack and the target's Defense", () => {
		expect(edgeBetween({ attack: 6, threat: 1, defense: 4, error: 0 }, { attack: 4, defense: 8, error: 2 }))
			.toEqual({ attack: 6, threat: 1, defense: 8, error: 2 });
		expect(edgeBetween(null, undefined)).toEqual({ attack: 0, threat: 0, defense: 0, error: 0 });
	});
});

describe("a brainwashing's snap (p372)", () => {
	it("costs 1d3 temporary Wis and 1d3 temporary Cha", () => {
		expect(SNAP_DAMAGE).toEqual({ wis: "1d3", cha: "1d3" });
	});
});

describe("lasting seductions: Convert and Romance (p60, p379)", () => {
	it("gives a Convert's organization 2 × its higher Image or Tools Rating for every check", () => {
		expect(convertBonus({ image: 3, tools: 5 })).toBe(10);
		expect(convertBonus({ image: 4, tools: null })).toBe(8);
		expect(convertBonus({})).toBe(0);
	});

	it("starts with its first round and holds once the rounds given run out", () => {
		const lasting = startLasting("convert", 2, { parent: "x" });
		expect(lasting).toEqual({ parent: "x", kind: "convert", left: 1 });
		const second = nextLasting(lasting);
		expect(second).toEqual({ lasting: { parent: "x", kind: "convert", left: 0 }, held: false });
		expect(nextLasting(second.lasting).held).toBe(true);
	});

	it("starts a held seduction at once when given more rounds", () => {
		expect(grantLasting({ left: 0 }, 2, true)).toEqual({ lasting: { left: 1 }, start: true });
		expect(grantLasting({ left: 1 }, 1, false)).toEqual({ lasting: { left: 2 }, start: false });
		expect(grantLasting({ left: 0 }, 0, true)).toEqual({ lasting: { left: 0 }, start: false });
	});

	it("owes a Romance a round each mission it's active, and its end completes or fails the Subplot", () => {
		expect(romanceDue({ granted: 1 }, 2)).toBe(true);
		expect(romanceDue({ granted: 2 }, 2)).toBe(false);
		expect(romanceDue(null, 1)).toBe(true);
		expect(romanceEnding("predator")).toBe("completed");
		expect(romanceEnding("prey")).toBe("failed");
		expect(romanceEnding(null)).toBeNull();
	});
});

describe("fights that decide a conflict (p380, p387)", () => {
	it("belongs to an infiltration's Showdown and a manhunt's Confront, the Prey ambushing in a Confront", () => {
		expect(FIGHTS.showdown.conflict).toBe("infiltration");
		expect(FIGHTS.confront).toMatchObject({ conflict: "manhunt", ambush: "prey" });
	});

	it("counts a fighter defeated, dead, dying, helpless or bound as out", () => {
		expect(outOfFight({ statuses: ["unconscious"] })).toBe(true);
		expect(outOfFight({ statuses: ["helpless"] })).toBe(true);
		expect(outOfFight({ statuses: ["surrender"] })).toBe(true);
		expect(outOfFight({ statuses: ["prone"], defeated: true })).toBe(true);
		expect(outOfFight({ statuses: ["prone", "bleeding"] })).toBe(false);
	});

	it("goes on with the Lead 2 higher if the Showdown's foes are out, else the Prey wins with dice", () => {
		expect(fightOutcome("showdown", { predatorOut: false, preyOut: true })).toEqual({ winner: null, lead: SHOWDOWN_LEAD, dice: false });
		expect(fightOutcome("showdown", { predatorOut: true, preyOut: false })).toEqual({ winner: "prey", lead: 0, dice: true });
		expect(fightOutcome("showdown", { predatorOut: false, preyOut: false })).toMatchObject({ winner: "prey", dice: true });
	});

	it("gives the manhunt to whoever puts the other down in a Confront", () => {
		expect(fightOutcome("confront", { predatorOut: false, preyOut: true }).winner).toBe("predator");
		expect(fightOutcome("confront", { predatorOut: true, preyOut: false }).winner).toBe("prey");
		expect(fightOutcome("confront", { predatorOut: true, preyOut: true }).winner).toBeNull();
		expect(fightOutcome("confront", { predatorOut: false, preyOut: false })).toEqual({ winner: null, lead: 0, dice: false });
	});
});

describe("dice for the Predator alone (p379–380)", () => {
	it("number the Lead, for a Surprise Chase, Surprise Combat or Wanted event", () => {
		expect(earmarkedDice(6)).toBe(6);
		expect(earmarkedDice(-1)).toBe(0);
		expect(EARMARKED_EVENTS).toEqual(["surpriseChase", "surpriseCombat", "wanted"]);
	});
});

describe("Smash from altitude (p367)", () => {
	const powered = { a: true, b: true };

	it("goes to a powered aircraft 200 ft. or more above, a point a Lead point's distance, at least 1", () => {
		expect(altitudeSmash({ altitude: { a: 1000, b: 500 }, powered, per: 100 })).toEqual({ side: "a", points: 5 });
		expect(altitudeSmash({ altitude: { a: 500, b: 700 }, powered, per: 1000 })).toEqual({ side: "b", points: 1 });
		expect(altitudeSmash({ altitude: { a: 300, b: 300 - SMASH_ALTITUDE + 1 }, powered, per: 100 })).toEqual({ side: null, points: 0 });
	});

	it("never goes to a side on the ground, on foot or unpowered, or with an altitude unknown", () => {
		expect(altitudeSmash({ altitude: { a: 1000, b: 0 }, powered: { a: false, b: true }, per: 100 })).toEqual({ side: null, points: 0 });
		expect(altitudeSmash({ altitude: { a: 1000, b: null }, powered, per: 100 })).toEqual({ side: null, points: 0 });
	});

	it("moves the holder's altitude with the Smash gained, spent or lost", () => {
		const altitude = { a: 900, b: 400 };
		expect(altitudeAfter(altitude, { side: "a", points: 5 }, { side: "a", points: 6 }, 100)).toEqual({ a: 1000, b: 400 });
		expect(altitudeAfter(altitude, { side: "a", points: 5 }, { side: null, points: 0 }, 100)).toEqual({ a: 400, b: 400 });
		expect(altitudeAfter(altitude, { side: "a", points: 5 }, { side: "a", points: 5 }, 100)).toBe(altitude);
		expect(altitudeAfter({ a: null, b: 400 }, { side: "a", points: 2 }, { side: "a", points: 1 }, 100)).toEqual({ a: null, b: 400 });
		expect(altitudeAfter(altitude, { side: null, points: 0 }, { side: null, points: 0 }, 100)).toBe(altitude);
	});
});

describe("a chase's Step 4 alongside combat (p367)", () => {
	it("leaves drivers, pilots and runners 1 half action", () => {
		expect(actionBudget({ chasing: true })).toEqual({ halves: 1, oneAction: false, surpriseActions: 0 });
		expect(actionBudget({ chasing: true, pressed: true }).halves).toBe(1);
		expect(actionBudget({ chasing: true, reeling: true }).halves).toBe(0);
	});
});

describe("interrogation and seduction endings (p384, p390)", () => {
	const parties = { predator: ["Actor.cop"], prey: ["Actor.suspect"] };

	it("bars the Predator from the same Prey once the Prey holds out", () => {
		expect(BARRING_CONFLICTS).toEqual(expect.arrayContaining(["interrogation", "seduction"]));
		for (const type of ["interrogation", "seduction"]) {
			const bar = conflictBar(type, "prey", parties);
			expect(bar).toEqual({ kind: "barred", conflict: type, by: ["Actor.suspect"], against: ["Actor.cop"] });
			expect(barredBy([bar], type, parties)).toBe(bar);
			expect(barredBy([bar], type, { predator: ["Actor.cop"], prey: ["Actor.other"] })).toBeNull();
			expect(conflictBar(type, "predator", parties)).toBeNull();
		}
	});

	it("starts a later interrogation between the pair 2 lower once the Predator wins, at least 1", () => {
		const effect = crackedEffect("interrogation", "predator", parties);
		expect(effect).toEqual({ kind: "cracked", by: ["Actor.cop"], against: ["Actor.suspect"] });
		expect(crackedEffect("interrogation", "prey", parties)).toBeNull();
		expect(crackedEffect("seduction", "predator", parties)).toBeNull();
		expect(crackedBefore([effect], parties)).toBe(true);
		expect(crackedBefore([effect], { predator: ["Actor.other"], prey: ["Actor.suspect"] })).toBe(false);
		expect(crackedLead(6)).toBe(6 - CRACKED_LEAD);
		expect(crackedLead(2)).toBe(1);
		expect(MISSION_EFFECTS).toEqual(expect.arrayContaining(["cracked", "converted"]));
	});
});

describe("the tracker's view of M50's steps", () => {
	const base = { status: "active", picked: {}, step: "held" };

	it("shows a held seduction as waiting, at the strip's last step", () => {
		expect(stageOf(base)).toBe("held");
		expect(stepStrip("held").at(-1).state).toBe("current");
		expect(callToAction({ stage: "held", isGM: true, lasting: "romance", sides: {} }).key).toBe("spycraft.conflict.cta.heldRomance");
		expect(callToAction({ stage: "held", isGM: false, lasting: "convert", sides: {} }).key).toBe("spycraft.conflict.cta.heldConvert");
		expect(stageActions({ stage: "held", isGM: true })).toEqual([]);
	});

	it("puts a fight to settle before the next round", () => {
		const facts = { stage: "next", isGM: true, sides: {}, fight: { kind: "confront", status: "pending" } };
		expect(callToAction(facts).key).toBe("spycraft.conflict.cta.startFight");
		expect(callToAction({ ...facts, isGM: false }).key).toBe("spycraft.conflict.cta.waitingFight");
		const actions = stageActions(facts).map((button) => button.action);
		expect(actions).toEqual(["startFight", "fightRead", "fightPredator", "fightPrey", "fightNone"]);
		expect(actions).not.toContain("nextRound");
		const running = stageActions({ ...facts, fight: { kind: "showdown", status: "running" } }).map((button) => button.action);
		expect(running).toEqual(["fightRead", "fightPredator", "fightPrey"]);
		expect(callToAction({ ...facts, fight: { kind: "showdown", status: "running" } }).key).toBe("spycraft.conflict.cta.settleFight");
	});
});
