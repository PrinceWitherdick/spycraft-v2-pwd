import { describe, expect, it } from "vitest";
import { FALLEN_STATUSES, isDown, newlyDown, ownRoundLine, roundHeadline, veiledOutcome, wrapUpSummary } from "../../module/rules/bookends.js";
import {
	DIAL_LEVELS,
	NOTE_LEVELS,
	budgetRefuses,
	budgetShown,
	cantActLevel,
	dialLevel,
	dialVerdict,
	flatFootedPlan,
	lateVerdict,
	noteMode,
	offTurnFree
} from "../../module/rules/dials.js";
import { actionBudget } from "../../module/rules/initiative.js";
import { SETTING_GROUPS, offersSetting } from "../../module/rules/settings-tab.js";

describe("players hear their own harm (M156 item 1)", () => {
	it("puts the harm first, the d% in its own words, then the count (p326, p342–343)", () => {
		const harm = ["Ana is still dying (d% 71, Con 12) and loses a wound.", "Ana bleeds for 1 subdual."];
		expect(ownRoundLine({ harm, count: "End of round 2: Ana's Initiative Count goes 14 → 12 (−2)." }))
			.toBe(`${harm.join(" ")} End of round 2: Ana's Initiative Count goes 14 → 12 (−2).`);
		expect(ownRoundLine({ harm })).toBe(harm.join(" "));
		expect(ownRoundLine({ count: " Count only. " })).toBe("Count only.");
		expect(ownRoundLine({})).toBe("");
	});

	it("knows who is down: dead, dying (p343) or unconscious", () => {
		expect(FALLEN_STATUSES).toEqual(["dead", "dying", "unconscious"]);
		expect(isDown(new Set(["dying", "bleeding"]))).toBe(true);
		expect(isDown(["prone"])).toBe(false);
		expect(isDown(undefined)).toBe(false);
	});

	it("names only those who fell since the last look", () => {
		expect(newlyDown(["a"], ["a", "b", "b"])).toEqual(["b"]);
		expect(newlyDown(undefined, ["c"])).toEqual(["c"]);
		expect(newlyDown(["a"], [])).toEqual([]);
	});

	it("builds the round's public line from who fell and who's reeling (p326)", () => {
		expect(roundHeadline({ reeling: ["Ana", "Ana"], fell: ["Thug"] })).toEqual([
			{ key: "fell", names: "Thug" },
			{ key: "reeling", names: "Ana" }
		]);
		expect(roundHeadline({})).toEqual([]);
		expect(roundHeadline({ reeling: [""] })).toEqual([]);
	});
});

describe("wrapping a fight up (M156 item 2)", () => {
	it("counts the rounds and names the fallen and the hazards still burning", () => {
		const summary = wrapUpSummary({
			round: 4,
			combatants: [
				{ name: "Ana", down: false },
				{ name: "Thug", down: true },
				{ name: "Guard", down: false, defeated: true },
				{ name: "Thug", down: true }
			],
			hazards: [{ name: "Burning car" }, { name: "" }, { name: "Smoke" }]
		});
		expect(summary).toEqual({ rounds: 4, fell: ["Thug", "Guard"], burning: ["Burning car", "Smoke"] });
	});

	it("reads a missing round as none", () => {
		expect(wrapUpSummary({ round: undefined }).rounds).toBe(0);
		expect(wrapUpSummary({ round: -2 }).rounds).toBe(0);
	});
});

describe("the dials (M156 item 3)", () => {
	it("has three levels, and falls back for a value it can't take", () => {
		expect(DIAL_LEVELS).toEqual(["enforce", "warn", "off"]);
		expect(dialLevel("warn")).toBe("warn");
		expect(dialLevel("sometimes")).toBe("enforce");
		expect(dialLevel(undefined, "warn")).toBe("warn");
	});

	it("refuses, warns or lets a problem pass", () => {
		expect(dialVerdict("enforce", true)).toBe("refuse");
		expect(dialVerdict("warn", true)).toBe("warn");
		expect(dialVerdict("off", true)).toBe("pass");
		expect(dialVerdict("enforce", false)).toBe("pass");
	});

	it("refuses an action past the round's budget only when it costs something (p325)", () => {
		const budget = actionBudget();
		expect(budgetRefuses({ spent: 1, time: "half", budget })).toBe(false);
		expect(budgetRefuses({ spent: 2, time: "half", budget })).toBe(true);
		expect(budgetRefuses({ spent: 1, time: "full", budget })).toBe(true);
		expect(budgetRefuses({ spent: 2, time: "free", budget })).toBe(false);
		expect(budgetRefuses({ spent: 0, time: undefined, budget })).toBe(false);
		// Reeling leaves no half actions (p326); a Press gives one more.
		expect(budgetRefuses({ spent: 0, time: "half", budget: actionBudget({ reeling: true }) })).toBe(true);
		expect(budgetRefuses({ spent: 2, time: "half", budget: actionBudget({ pressed: true }) })).toBe(false);
		// The surprise round's one action (p325).
		expect(budgetRefuses({ spent: 1, actions: 1, time: "half", budget: actionBudget({ surprise: true }) })).toBe(true);
	});

	it("shows the round's half actions only with the budget dial above off (M188)", () => {
		expect(budgetShown("enforce")).toBe(true);
		expect(budgetShown("warn")).toBe(true);
		expect(budgetShown("off")).toBe(false);
		expect(budgetShown(undefined)).toBe(false);
		expect(budgetShown("nonsense")).toBe(false);
	});

	it("refuses what comes too late only at enforce, and warns of it below (p359; M188)", () => {
		for (const level of [...DIAL_LEVELS, undefined]) expect(lateVerdict(level, false)).toBe("pass");
		expect(lateVerdict("enforce", true)).toBe("refuse");
		expect(lateVerdict("warn", true)).toBe("warn");
		expect(lateVerdict("off", true)).toBe("warn");
		expect(lateVerdict(undefined, true)).toBe("warn");
	});

	it("lets the GC turn down the can't-act refusal only for characters no player owns (p342–344)", () => {
		expect(cantActLevel({ gm: true, playerOwned: false, setting: "off" })).toBe("off");
		expect(cantActLevel({ gm: true, playerOwned: false, setting: "warn" })).toBe("warn");
		expect(cantActLevel({ gm: true, playerOwned: true, setting: "off" })).toBe("enforce");
		expect(cantActLevel({ gm: false, playerOwned: false, setting: "off" })).toBe("enforce");
		expect(cantActLevel({ gm: true, playerOwned: false, setting: "bogus" })).toBe("enforce");
	});

	it("sends an action's note to all, the GC or nobody", () => {
		expect(NOTE_LEVELS).toEqual(["all", "gm", "none"]);
		expect(noteMode("all")).toEqual({ post: true, mode: null });
		expect(noteMode("gm")).toEqual({ post: true, mode: "gm" });
		expect(noteMode("none")).toEqual({ post: false, mode: null });
		expect(noteMode(undefined)).toEqual({ post: true, mode: null });
	});

	it("frees a move off the character's own turn only with the tick on, in a started fight", () => {
		expect(offTurnFree({ free: true, started: true, ownTurn: false })).toBe(true);
		expect(offTurnFree({ free: true, started: true, ownTurn: true })).toBe(false);
		expect(offTurnFree({ free: false, started: true, ownTurn: false })).toBe(false);
		expect(offTurnFree({ free: true, started: false, ownTurn: false })).toBe(false);
	});

	it("applies flat-footed at the start, tells the GC, or neither (p325)", () => {
		expect(flatFootedPlan("enforce")).toEqual({ apply: true, tell: false });
		expect(flatFootedPlan("warn")).toEqual({ apply: false, tell: true });
		expect(flatFootedPlan("off")).toEqual({ apply: false, tell: false });
		expect(flatFootedPlan(undefined)).toEqual({ apply: true, tell: false });
	});

	it("offers the dials to the GC alone, on the Settings page", () => {
		const fight = SETTING_GROUPS.find((group) => group.id === "fight");
		expect(fight.gmOnly).toBe(true);
		for (const key of ["budgetDial", "movementDial", "offTurnMovesFree", "npcCantActDial", "flatFootedDial", "actionNotes", "roundHeadline"]) {
			expect(offersSetting(key, true), key).toBe(true);
			expect(offersSetting(key, false), key).toBe(false);
		}
	});
});

describe("the attack card's Defense (M156 item 4)", () => {
	it("says hit or miss and how the result stood against the Defense, with no number", () => {
		expect(veiledOutcome({ success: true, margin: 4 })).toBe("beat");
		expect(veiledOutcome({ success: true, margin: 0 })).toBe("met");
		expect(veiledOutcome({ success: false, margin: -3 })).toBe("short");
		expect(veiledOutcome({ success: null, margin: 2 })).toBeNull();
	});

	it("says why a miss that reached the Defense missed: a critical failure, or a feat that turned it (p98, p191; F-133)", () => {
		expect(veiledOutcome({ success: false, margin: 18, criticalFailure: true })).toBe("critical");
		expect(veiledOutcome({ success: false, margin: -2, criticalFailure: true })).toBe("critical");
		expect(veiledOutcome({ success: false, margin: 1 })).toBe("turned");
		expect(veiledOutcome({ success: false, margin: 0 })).toBe("turned");
		expect(veiledOutcome({ success: false, margin: -1 })).toBe("short");
	});
});
