import { describe, expect, it } from "vitest";
import { emptyMission, normalizeMission, subplotCounts } from "../../module/rules/mission.js";
import {
	SAVE_RANGES,
	SUBPLOT_KINDS,
	activationCheck,
	activationDice,
	climaxReached,
	crossroadsAllowed,
	crossroadsStanding,
	completesAtAward,
	debtCollectors,
	debtOwed,
	discreditedDrop,
	amnesiaOutcome,
	bringsSurprise,
	collectorsWithdraw,
	complexityDc,
	completionRefusal,
	doomComplexityMax,
	doomContagionFits,
	doomContagionHolds,
	doomTimeLeft,
	doomTimeUp,
	draftDiscredited,
	failurePays,
	ledgerEntry,
	legacySubplot,
	nemesisTier,
	subplotDc,
	subplotProgress,
	subplotSaveCount,
	subplotSaveFailure,
	subplotThreatLevel,
	surpriseDice
} from "../../module/rules/subplots.js";

describe("Subplot kinds (p56–61)", () => {
	it("lists the 15 sample Subplots and a custom one", () => {
		expect(Object.keys(SUBPLOT_KINDS)).toHaveLength(16);
	});

	it("sets Challenge and save DCs from the Subplot's Threat Level", () => {
		expect(subplotDc("amnesia", 6)).toBe(21);
		expect(subplotDc("mistakenIdentity", 6)).toBe(21);
		expect(subplotDc("fear", 6)).toBe(16);
		expect(subplotDc("compulsion", 3)).toBe(13);
		expect(subplotDc("liaison", 6)).toBeNull();
		expect(subplotDc("wanted", 6)).toBeNull();
	});

	it("tracks progress by kind", () => {
		expect(subplotProgress({ kind: "fear", progress: 10 })).toEqual({ done: 10, need: 10, met: true });
		expect(subplotProgress({ kind: "liaison", progress: 2, challenges: 5 })).toEqual({ done: 2, need: 5, met: false });
		// An unset Complex Task counts as the shortest, 3 Challenges.
		expect(subplotProgress({ kind: "amnesia", progress: 3 }).met).toBe(true);
		expect(subplotProgress({ kind: "debt" }, { careerLevel: 4 }).need).toBe(200000);
		expect(subplotProgress({ kind: "discredited", target: 2 }, { standing: -3 })).toEqual({ done: -3, need: 2, met: false });
	});
});

describe("activation and Threat Level (p55–58)", () => {
	it("raises the Threat Level by the GC's raise (up to 2), a Crossroads Title and a finale", () => {
		expect(subplotThreatLevel({ threatLevel: 5 })).toBe(5);
		expect(subplotThreatLevel({ threatLevel: 5, raise: 3 })).toBe(7);
		expect(subplotThreatLevel({ threatLevel: 5, crossroads: "hardened" })).toBe(9);
		expect(subplotThreatLevel({ threatLevel: 5, finale: true })).toBe(6);
	});

	it("gives the GC 1 die, and 1 per level raised", () => {
		expect(activationDice()).toBe(1);
		expect(activationDice(2)).toBe(3);
	});

	it("holds the GC to 1 Subplot a character and 3 a mission", () => {
		expect(activationCheck({ a: 1, b: 1, c: 1 })).toEqual({ characters: [], mission: false, total: 3 });
		expect(activationCheck({ a: 2, b: 1, c: 1 })).toEqual({ characters: ["a"], mission: true, total: 4 });
	});

	it("rolls the climax on twice the missions active or less, as the book's example", () => {
		expect(climaxReached(4, 2)).toBe(true);
		expect(climaxReached(5, 2)).toBe(false);
	});

	it("works out surprise dice, a nemesis' Tier and a debt", () => {
		expect(surpriseDice(1)).toBe(1);
		expect(surpriseDice(3)).toBe(3);
		expect(nemesisTier(2)).toBe(3);
		expect(nemesisTier(3)).toBe(4);
		expect(nemesisTier(12)).toBe(5);
		expect(debtOwed(7)).toBe(350000);
	});
});

describe("Crossroads Subplots (Table 1.16, p55–56)", () => {
	it("needs the level, the completed Subplots and the lower Titles", () => {
		expect(crossroadsAllowed("seasoned", { careerLevel: 2, completed: 2 }).allowed).toBe(true);
		expect(crossroadsAllowed("seasoned", { careerLevel: 1, completed: 2 }).level).toBe(false);
		expect(crossroadsAllowed("weathered", { careerLevel: 9, completed: 5 }).order).toBe(false);
		expect(crossroadsAllowed("weathered", { careerLevel: 9, completed: 5, held: "seasoned" }).allowed).toBe(true);
	});

	it("marks each Title earned, held, unearned, ready or locked", () => {
		const statuses = (input) => crossroadsStanding(input).map((row) => row.status);
		expect(statuses({ careerLevel: 1, completed: 0 })).toEqual(["locked", "locked", "locked", "locked"]);
		expect(statuses({ careerLevel: 2, completed: 2 })).toEqual(["ready", "locked", "locked", "locked"]);
		expect(statuses({ careerLevel: 9, completed: 5, held: "seasoned" })).toEqual(["held", "ready", "locked", "locked"]);
		// A Title set by hand without its level, below one taken in order.
		expect(statuses({ careerLevel: 9, completed: 5, held: "hardened" })).toEqual(["earned", "earned", "unearned", "locked"]);
	});
});

describe("what the ledger reads (p55)", () => {
	it("counts a Subplot at its own Threat Level", () => {
		const entries = [
			ledgerEntry({ name: "Crossroads", active: true, crossroads: "seasoned", raise: 1 }),
			ledgerEntry({ name: "Idle", active: false }),
			ledgerEntry({ name: "Done", active: true, completed: true })
		];
		expect(subplotCounts(entries)).toEqual({ active: 1, completed: 1, raised: { active: 3, completed: 0 } });
	});

	it("keeps a moved Dossier row counting as it did", () => {
		expect(legacySubplot({ name: "Old", completed: false })).toEqual({
			name: "Old", system: { kind: "custom", active: true, completed: false, awarded: false }
		});
		expect(ledgerEntry({ name: "Row" }).active).toBe(true);
	});
});

describe("Subplots in play (M47, p55–61)", () => {
	it("counts a Compulsion's or Fear's saves, a critical success making the character immune (p56–57)", () => {
		expect(subplotSaveCount({ success: true })).toEqual({ counts: 1, immune: false });
		expect(subplotSaveCount({ success: true, critical: true })).toEqual({ counts: 1, immune: true });
		expect(subplotSaveCount({ success: false, critical: false })).toEqual({ counts: 0, immune: false });
		expect(subplotSaveCount({ success: null })).toEqual({ counts: 0, immune: false });
		// The Subplot names criticals for its saves, which saves otherwise can't have (p349).
		expect(SAVE_RANGES).toEqual({ threat: 20, error: 1 });
	});

	it("frightens or terrifies with Fear, and compels for the margin in rounds or minutes (p57)", () => {
		expect(subplotSaveFailure("fear", { margin: 3 })).toEqual({ condition: "frightened" });
		expect(subplotSaveFailure("fear", { margin: 3, criticalFailure: true })).toEqual({ condition: "terrified" });
		expect(subplotSaveFailure("compulsion", { margin: 4 })).toEqual({ compelled: { count: 4, unit: "round" } });
		expect(subplotSaveFailure("compulsion", { margin: 6, criticalFailure: true })).toEqual({ compelled: { count: 6, unit: "minute" } });
		expect(subplotSaveFailure("compulsion", { margin: 0 }).compelled.count).toBe(1);
		expect(subplotSaveFailure("amnesia", { margin: 2 })).toEqual({});
	});

	it("sends 2 Tier II collectors, more or higher for at most 4 dice (p57)", () => {
		expect(debtCollectors()).toEqual({ count: 2, tier: 2, dice: 0, allowed: true });
		expect(debtCollectors({ moreThugs: 3, higherTier: 1 })).toEqual({ count: 5, tier: 3, dice: 4, allowed: true });
		expect(debtCollectors({ moreThugs: 3, higherTier: 2 })).toMatchObject({ count: 5, tier: 4, dice: 5, allowed: false });
		// No more than 5 thugs or Tier IV, whatever is asked.
		expect(debtCollectors({ moreThugs: 9, higherTier: 9 })).toMatchObject({ count: 5, tier: 4 });
	});

	it("owes career level × $50,000, scaled by historical money, and is paid off by the cash on hand (p57)", () => {
		expect(debtOwed(4, 0.5)).toBe(100000);
		expect(subplotProgress({ kind: "debt" }, { careerLevel: 2, cash: 99999 })).toEqual({ done: 99999, need: 100000, met: false });
		expect(subplotProgress({ kind: "debt" }, { careerLevel: 2, cash: 100000 }).met).toBe(true);
		expect(subplotProgress({ kind: "debt" }, { careerLevel: 2 }).met).toBe(false);
	});

	it("drops a Discredited agent at least 10 Reputation or $500,000 in $50,000 steps (p57)", () => {
		expect(discreditedDrop("reputation", 10).valid).toBe(true);
		expect(discreditedDrop("reputation", 9).valid).toBe(false);
		expect(discreditedDrop("netWorth", 550000)).toEqual({ amount: 550000, min: 500000, step: 50000, valid: true });
		expect(discreditedDrop("netWorth", 525000).valid).toBe(false);
		expect(discreditedDrop("netWorth", 450000).valid).toBe(false);
		expect(discreditedDrop("netWorth", 50000, 0.1)).toMatchObject({ min: 50000, step: 5000, valid: true });
		// The book's example: 10 Reputation lost at 2 lingers until it's 2 again.
		expect(subplotProgress({ kind: "discredited", target: 2 }, { standing: -8 }).met).toBe(false);
		expect(subplotProgress({ kind: "discredited", target: 2 }, { standing: 2 }).met).toBe(true);
		// Uncharged, there's nothing to win back yet.
		expect(subplotProgress({ kind: "discredited" }, { standing: 5 })).toEqual({ done: 5, need: null, met: false });
		expect(subplotProgress({ kind: "discredited", drop: 10, target: 0 }, { standing: 0 }).met).toBe(true);
	});

	it("leaves only a Debt and Discredited for the mission's end to complete", () => {
		expect(completesAtAward("debt")).toBe(true);
		expect(completesAtAward("discredited")).toBe(true);
		expect(Object.keys(SUBPLOT_KINDS).filter(completesAtAward)).toEqual(["debt", "discredited"]);
	});

	it("keeps the mission's Intel Phase flag, and treats a ledger without one as in it", () => {
		expect(emptyMission().intelPhase).toBe(false);
		expect(normalizeMission({ intelPhase: true }).intelPhase).toBe(true);
		expect(normalizeMission({ intelPhase: false }).intelPhase).toBe(false);
		expect(normalizeMission({ intelPhase: "yes" }).intelPhase).toBe(false);
		expect(normalizeMission({}).intelPhase).toBe(true);
		expect(normalizeMission(null).intelPhase).toBe(true);
	});
});

describe("Impending Doom's forms (p57–58; M139)", () => {
	it("allows a contagion of Complexity DC 50 + 3 × the Threat Level at most (p57)", () => {
		expect(doomComplexityMax(3)).toBe(59);
		expect(complexityDc({ complexity: "50/+3" })).toBe(50);
		expect(complexityDc({ complexity: "" })).toBeNull();
		expect(doomContagionFits({ complexity: "59/+4" }, 3)).toBe(true);
		expect(doomContagionFits({ complexity: "60/+7" }, 3)).toBe(false);
		// A feat's poison prints no complexity, so it isn't offered.
		expect(doomContagionFits({ complexity: "" }, 10)).toBe(false);
	});

	it("gives surprise dice only as an enemy force; a nemesis always (p57, p60)", () => {
		expect(bringsSurprise({ kind: "impendingDoom", doom: { form: "force" } })).toBe(true);
		expect(bringsSurprise({ kind: "impendingDoom" })).toBe(true);
		expect(bringsSurprise({ kind: "impendingDoom", doom: { form: "contagion" } })).toBe(false);
		expect(bringsSurprise({ kind: "impendingDoom", doom: { form: "deadline" } })).toBe(false);
		expect(bringsSurprise({ kind: "nemesis", doom: { form: "deadline" } })).toBe(true);
		expect(bringsSurprise({ kind: "debt" })).toBe(false);
	});

	it("holds its contagion while open, with one chosen (p57)", () => {
		const doom = { kind: "impendingDoom", doom: { form: "contagion", contagion: "disease.malaria" } };
		expect(doomContagionHolds(doom)).toBe(true);
		expect(doomContagionHolds({ ...doom, completed: true })).toBe(false);
		expect(doomContagionHolds({ ...doom, doom: { form: "contagion", contagion: "" } })).toBe(false);
		expect(doomContagionHolds({ ...doom, doom: { form: "force", contagion: "disease.malaria" } })).toBe(false);
	});

	it("runs its time limit out on the clock, and says what's left (p57)", () => {
		const doom = { kind: "impendingDoom", doom: { deadline: 1000 } };
		expect(doomTimeUp(doom, 999)).toBe(false);
		expect(doomTimeUp(doom, 1000)).toBe(true);
		expect(doomTimeUp({ kind: "impendingDoom", doom: { deadline: null } }, 1e9)).toBe(false);
		expect(doomTimeUp({ kind: "debt", doom: { deadline: 1 } }, 5)).toBe(false);
		expect(doomTimeLeft(3 * 86400 + 5, 0)).toEqual({ count: 3, unit: "day" });
		expect(doomTimeLeft(7200, 0)).toEqual({ count: 2, unit: "hour" });
		expect(doomTimeLeft(30, 0)).toEqual({ count: 1, unit: "minute" });
		expect(doomTimeLeft(10, 10)).toBeNull();
		expect(doomTimeLeft(null, 0)).toBeNull();
	});

	it("pays its completion XP even when the finale fails (p58)", () => {
		expect(failurePays("impendingDoom")).toBe(true);
		expect(failurePays("amnesia")).toBe(false);
	});
});

describe("Amnesia's hidden Subplot (p56; M139)", () => {
	it("keeps a hidden Subplot from completing", () => {
		expect(completionRefusal({ hidden: true })).toBe("hidden");
		expect(completionRefusal({ hidden: false })).toBeNull();
	});

	it("reveals it when the memory comes back, and asks the GC when it never does", () => {
		expect(amnesiaOutcome({ completed: true })).toBe("reveal");
		expect(amnesiaOutcome({ failed: true })).toBe("ask");
		expect(amnesiaOutcome({})).toBeNull();
	});
});

describe("Debt's collectors (p57; M139)", () => {
	it("withdraw once the agent takes a wound or a critical injury, or falls unconscious", () => {
		const before = { wounds: 12, unconscious: false, injuries: 0 };
		expect(collectorsWithdraw(before, { ...before })).toBe(false);
		expect(collectorsWithdraw(before, { ...before, wounds: 11 })).toBe(true);
		expect(collectorsWithdraw(before, { ...before, injuries: 1 })).toBe(true);
		expect(collectorsWithdraw(before, { ...before, unconscious: true })).toBe(true);
		// Healing is no harm.
		expect(collectorsWithdraw({ ...before, wounds: 10 }, before)).toBe(false);
	});
});

describe("Discredited in the builder (p57; M139)", () => {
	const draft = [
		{ _id: "a", name: "Burned", type: "subplot", system: { kind: "discredited", drop: 12 } },
		{ _id: "b", name: "Shamed", type: "subplot", system: { kind: "discredited" } },
		{ _id: "c", name: "Short", type: "subplot", system: { kind: "discredited", drop: 4 } },
		{ _id: "d", name: "Charged", type: "subplot", system: { kind: "discredited", drop: 10, target: 2 } },
		{ _id: "e", name: "Owed", type: "subplot", system: { kind: "debt" } }
	];

	it("costs what was entered, or the least the book allows, and not again once charged", () => {
		expect(draftDiscredited(draft, "reputation")).toEqual([
			{ id: "a", name: "Burned", amount: 12, min: 10, valid: true },
			{ id: "b", name: "Shamed", amount: 10, min: 10, valid: true },
			{ id: "c", name: "Short", amount: 4, min: 10, valid: false }
		]);
		const broke = [{ _id: "f", name: "Broke", type: "subplot", system: { kind: "discredited", drop: 525000 } }];
		expect(draftDiscredited(broke, "netWorth")[0].valid).toBe(false);
	});
});
