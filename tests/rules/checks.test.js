import { describe, expect, it } from "vitest";
import {
	MIN_USABLE_CAP,
	assembleCheck,
	assembleKnowledgeCheck,
	automaticSynergy,
	benefitsFromDirected,
	bestSynergy,
	borrowedFocusRanks,
	canTake,
	capTooLow,
	checkMode,
	checkModeFor,
	checkRanges,
	cooperativeBonus,
	focusRanks,
	focusesThatCount,
	formatRange,
	formatRanges,
	helperDc,
	maxHelpers,
	multitaskingPenalty,
	rankOpposed,
	resolveCheck,
	takeTimeMultiplier,
	teamRollers
} from "../../module/rules/checks.js";
import { countedValue, stackModifiers, synergyBonus, synergyRanges, wholeNumber } from "../../module/rules/modifiers.js";
import { LANGUAGE_CAP } from "../../module/rules/check-tags.js";
import { resultCap } from "../../module/rules/core-tables.js";

describe("stackModifiers (p94, p98)", () => {
	it("keeps only the best bonus and worst penalty of a named type", () => {
		const { total, modifiers } = stackModifiers([
			{ type: "synergy", value: 1 },
			{ type: "synergy", value: 2 },
			{ type: "gear", value: -1 },
			{ type: "gear", value: -3 },
			{ type: "gear", value: 2 }
		]);
		expect(total).toBe(2 - 3 + 2);
		expect(modifiers.map((modifier) => modifier.applied)).toEqual([false, true, false, true, true]);
	});

	it("stacks every unnamed modifier", () => {
		expect(stackModifiers([{ value: 2 }, { value: 3 }, { value: -1 }]).total).toBe(4);
	});

	it("folds discretionary modifiers into one within ±4", () => {
		// Two −2 circumstances make one −4 (p94); they can't go past it.
		expect(stackModifiers([{ type: "discretionary", value: -2 }, { type: "discretionary", value: -2 }]).total).toBe(-4);
		expect(stackModifiers([{ type: "discretionary", value: -3 }, { type: "discretionary", value: -3 }]).total).toBe(-4);
		expect(stackModifiers([{ type: "discretionary", value: 3 }, { type: "discretionary", value: -1 }]).total).toBe(2);
	});

	it("says what each modifier counts for on the card: nothing when it's dropped, its range's most when it's over (F-123)", () => {
		const { modifiers } = stackModifiers([
			{ type: "gear", value: 1 },
			{ type: "gear", value: 2 },
			{ type: "synergy", value: 6 },
			{ value: 7 },
			{ type: "discretionary", value: 3 },
			{ type: "discretionary", value: 3 }
		]);
		expect(modifiers.map((modifier) => countedValue(modifier))).toEqual([0, 2, 5, 7, 3, 3]);
		// A feat that raises synergy's most (Brain Trust) lets it all count.
		expect(countedValue(modifiers[2], synergyRanges(6))).toBe(6);
	});

	it("holds named types to their ranges", () => {
		expect(stackModifiers([{ type: "insight", value: 8 }]).total).toBe(6);
		expect(stackModifiers([{ type: "gear", value: 6 }]).total).toBe(4);
		expect(stackModifiers([{ type: "synergy", value: -7 }]).total).toBe(-5);
		expect(stackModifiers([{ type: "size", value: 16 }]).total).toBe(16);
	});

	it("reports each type's net contribution and drops zeroes", () => {
		const { byType, modifiers } = stackModifiers([{ type: "morale", value: 2 }, { type: "morale", value: -1 }, { value: 0 }]);
		expect(byType).toEqual({ morale: 1 });
		expect(modifiers).toHaveLength(2);
	});
});

describe("wholeNumber", () => {
	it("cuts to a whole number within bounds, anything else counting as 0", () => {
		expect(wholeNumber(3.9)).toBe(3);
		expect(wholeNumber("4")).toBe(4);
		expect(wholeNumber(-2)).toBe(0);
		expect(wholeNumber("x")).toBe(0);
		expect(wholeNumber(undefined, { min: 1 })).toBe(1);
		expect(wholeNumber(9, { max: 4 })).toBe(4);
	});
});

describe("synergyBonus (p94)", () => {
	it.each([[0, 0], [4, 0], [5, 1], [7, 1], [14, 2], [25, 5], [40, 5]])("%i ranks give +%i", (ranks, bonus) => {
		expect(synergyBonus(ranks)).toBe(bonus);
	});

	it("picks the best of a check's synergy skills", () => {
		expect(bestSynergy({ athletics: 5, sneak: 10, survival: 3 }, ["athletics", "sneak", "survival"])).toEqual({ skill: "sneak", value: 2 });
		expect(bestSynergy({}, ["athletics"])).toEqual({ skill: null, value: 0 });
	});
});

describe("checkRanges (p94, p98, p100)", () => {
	it("starts at a threat of 20 and an error of 1", () => {
		expect(checkRanges()).toEqual({ threat: 20, error: 1 });
	});

	it("widens the error range by 2 untrained, unless a Hail Mary cancels it", () => {
		expect(checkRanges({ untrained: true }).error).toBe(3);
		expect(checkRanges({ untrained: true, hailMary: true }).error).toBe(1);
	});

	it("widens the error range by 3 when multi-tasking", () => {
		expect(checkRanges({ multitasking: true, baseError: 2 }).error).toBe(5);
	});

	it("widens the error range by its own increase, never below 0", () => {
		expect(checkRanges({ errorIncrease: 1 }).error).toBe(2);
		expect(checkRanges({ errorIncrease: -2 }).error).toBe(0);
	});

	it("stops a \"minimum 1\" cut at 1, and leaves a range already under 1 (p98, p202; F-184)", () => {
		// Mark of a Professional's −1 at 10 ranks: still 1, so a natural 1 is an error.
		expect(checkRanges({ errorToOne: 1 }).error).toBe(1);
		// A Skill Mastery's −2 untrained (1–3): 1.
		expect(checkRanges({ errorToOne: 2, untrained: true }).error).toBe(1);
		expect(checkRanges({ errorToOne: 2, errorIncrease: 3 }).error).toBe(2);
		// A cut that may reach 0 (No Worries, p44) still does.
		expect(checkRanges({ errorToOne: 2, errorIncrease: -2 }).error).toBe(0);
	});

	it("starts from a natural attack's own ranges in a grapple, with everything else still added (p451)", () => {
		expect(checkRanges({ baseError: 0, baseThreat: 18 })).toEqual({ threat: 18, error: 0 });
		expect(checkRanges({ baseError: 0, baseThreat: 18, threatIncrease: 1, errorIncrease: 1, untrained: true })).toEqual({ threat: 17, error: 3 });
		const roll = (choices) => assembleCheck({ skill: { ranks: 4, resultCap: 25, threatIncrease: 1 }, attributeMod: 0, choices });
		expect(roll({ baseRanges: { error: 0, threat: 18 }, errorIncrease: 2 })).toMatchObject({ threat: 17, error: 2 });
		expect(roll({ baseRanges: null })).toMatchObject({ threat: 19, error: 1 });
	});

	it("can push the threat range beyond 20", () => {
		expect(checkRanges({ threatIncrease: 1 }).threat).toBe(19);
		expect(checkRanges({ threatIncrease: -2 }).threat).toBe(22);
	});

	it("writes ranges the book's way", () => {
		expect(formatRange(19, 20)).toBe("19–20");
		expect(formatRange(20, 20)).toBe("20");
		expect(formatRange(22, 20)).toBe("—");
		expect(formatRange(1, 0)).toBe("—");
		expect(formatRanges(checkRanges({ threatIncrease: 2, untrained: true }))).toEqual({ threat: "18–20", error: "1–3" });
		expect(formatRanges(checkRanges())).toEqual({ threat: "20", error: "1" });
	});
});

describe("multitaskingPenalty (p100)", () => {
	it.each([[0, -5], [5, -4], [10, -3], [15, -2], [30, -2]])("%i Resolve ranks give %i", (ranks, penalty) => {
		expect(multitaskingPenalty(ranks)).toBe(penalty);
	});
});

describe("focusRanks (p100)", () => {
	it("uses full ranks with the focus", () => {
		expect(focusRanks(7, true)).toEqual({ ranks: 7, untrained: false });
	});

	it("halves ranks without it and counts as untrained", () => {
		expect(focusRanks(7, false)).toEqual({ ranks: 3, untrained: true });
	});
});

// F-046 (e): a personal vehicle is driven with Acrobatics, its focuses from Drive (Table 4.71's footnote, p291, p110).
// p100's half ranks are for focus skills, which Acrobatics isn't, but without the focus the check is untrained.
describe("borrowedFocusRanks (p110)", () => {
	it("keeps every rank, and is untrained without the focus", () => {
		expect(borrowedFocusRanks(7, true)).toEqual({ ranks: 7, untrained: false });
		expect(borrowedFocusRanks(7, false)).toEqual({ ranks: 7, untrained: true });
	});

	it("is untrained with no ranks, focus or not", () => {
		expect(borrowedFocusRanks(0, true)).toEqual({ ranks: 0, untrained: true });
		expect(borrowedFocusRanks(0, false)).toEqual({ ranks: 0, untrained: true });
	});

	it("is eased by It's All Relative (p83)", () => {
		expect(borrowedFocusRanks(7, false, { eased: true })).toEqual({ ranks: 7, untrained: true, eased: true });
		expect(borrowedFocusRanks(7, true, { eased: true })).toEqual({ ranks: 7, untrained: false });
	});
});

// F-046 (e), book check: the GC names the focus that fits, and only it counts (p100); a driver's is their vehicle's
// category (Table 4.71, p291).
describe("focusesThatCount (p100)", () => {
	it("keeps every focus held when the check names none", () => {
		expect(focusesThatCount(["Ships", "Submarines"])).toEqual(["Ships", "Submarines"]);
	});

	it("keeps only the focus the check names, as the character spells it", () => {
		expect(focusesThatCount(["Ships", "standard ground vehicles"], "Standard Ground Vehicles")).toEqual(["standard ground vehicles"]);
		expect(focusesThatCount(["Standard Watercraft"], "Standard Ground Vehicles")).toEqual([]);
	});
});

describe("canTake (p99–100)", () => {
	const base = { take: 10, allowed: true, error: 1 };

	it("allows an ordinary check", () => {
		expect(canTake(base)).toEqual({ allowed: true, reason: null, needsApproval: false });
	});

	it("flags checks that need the GC's approval", () => {
		expect(canTake({ ...base, allowed: "gc" }).needsApproval).toBe(true);
	});

	it.each([
		[{ allowed: false }, "check"],
		[{ error: 2 }, "error"],
		[{ tags: ["CNC"] }, "concentration"],
		[{ mode: "passive" }, "passive"],
		[{ opposed: true }, "opposed"],
		[{ cooperative: true }, "cooperative"]
	])("refuses %o (%s)", (change, reason) => {
		expect(canTake({ ...base, ...change })).toMatchObject({ allowed: false, reason });
	});

	it("says the narrowest error range it refuses: 1–2, or 1–3 where Attention to Detail allows 1–2 (p202; F-186)", () => {
		expect(canTake({ ...base, error: 2 }).errorLimit).toBe(2);
		expect(canTake({ ...base, take: 20, error: 3, take20Error: 2 })).toMatchObject({ allowed: false, reason: "error", errorLimit: 3 });
		expect(canTake({ ...base, take: 20, error: 2, take20Error: 2 }).allowed).toBe(true);
	});

	it("takes twice or twenty times as long; a forte spares taking 10 the doubling", () => {
		expect(takeTimeMultiplier(10)).toBe(2);
		expect(takeTimeMultiplier(10, true)).toBe(1);
		expect(takeTimeMultiplier(20, true)).toBe(20);
		expect(takeTimeMultiplier(0)).toBe(1);
	});
});

describe("resolveCheck (p91, p98–99)", () => {
	const roll = (input) => resolveCheck({ bonus: 0, cap: null, threat: 20, error: 1, ...input });

	it("succeeds on meeting the DC", () => {
		expect(roll({ natural: 12, bonus: 3, dc: 15 })).toMatchObject({ result: 15, success: true });
		expect(roll({ natural: 11, bonus: 3, dc: 15 }).success).toBe(false);
	});

	it("caps the result (the book's Analysis example, p91)", () => {
		// 8 ranks cap at 40; a 19 with 8 ranks and +14 more would be 41.
		expect(roll({ natural: 19, bonus: 22, cap: 40 })).toMatchObject({ raw: 41, result: 40, capped: true });
	});

	it("adds action dice on top of the cap", () => {
		expect(roll({ natural: 19, bonus: 22, cap: 40, boost: 6 }).result).toBe(46);
	});

	it("lifts the cap on a threat", () => {
		expect(roll({ natural: 20, bonus: 25, cap: 40, dc: 30 })).toMatchObject({ result: 45, capped: false, threat: true });
	});
	// F-050 (book check, p98): the threat needs a success under the cap first; then the cap is lifted.
	it("holds the cap when it is below the DC, threat or not", () => {
		expect(roll({ natural: 20, bonus: 10, cap: 15, dc: 16 })).toMatchObject({ result: 15, capped: true, success: false, threat: false });
		expect(roll({ natural: 19, bonus: 10, cap: 15, dc: 16, threat: 19 })).toMatchObject({ success: false, threat: false });
	});

	it("lifts the cap for a Hail Mary", () => {
		expect(roll({ natural: 15, bonus: 30, cap: 40, noCap: true }).result).toBe(45);
	});

	it("threatens only on a success; a natural 20 can still fail", () => {
		expect(roll({ natural: 20, bonus: 0, dc: 25 })).toMatchObject({ success: false, threat: false });
		expect(roll({ natural: 19, bonus: 10, threat: 19, dc: 25 }).threat).toBe(true);
	});

	it("treats a threat as possible while the DC is unknown", () => {
		expect(roll({ natural: 20 })).toMatchObject({ success: null, threat: true });
	});

	it("can't threaten when taking 10 or 20", () => {
		expect(roll({ natural: 20, take: 20, dc: 10 }).threat).toBe(false);
	});

	it("errs only on a failure; a natural 1 can still succeed", () => {
		expect(roll({ natural: 1, bonus: 20, dc: 15 })).toMatchObject({ success: true, error: false });
		expect(roll({ natural: 3, bonus: 2, error: 3, dc: 15 }).error).toBe(true);
		expect(roll({ natural: 4, bonus: 2, error: 3, dc: 15 }).error).toBe(false);
	});

	it("counts any negative result as an error", () => {
		expect(roll({ natural: 2, bonus: -5, dc: 5 }).error).toBe(true);
	});

	it("scores a Triumph at 75 unless it fails", () => {
		expect(roll({ natural: 20, bonus: 55, dc: 50 }).triumph).toBe(true);
		expect(roll({ natural: 20, bonus: 50, cap: 60, boost: 10, dc: 50 }).triumph).toBe(true);
		expect(roll({ natural: 19, bonus: 55, cap: 60, dc: 50 }).triumph).toBe(false);
	});

	it("judges a Triumph on the capped result plus the action dice (p90, Example 2: the dice go on 40, not 41)", () => {
		// 19 + 22 = 41 against a cap of 40: 35 in dice makes 75 and a Triumph, whatever the rank.
		expect(roll({ natural: 19, bonus: 22, cap: 40, boost: 35, dc: 30 })).toMatchObject({ result: 75, capped: true, triumph: true });
		// 34 makes 74: the point the roll stood over its cap doesn't count.
		expect(roll({ natural: 19, bonus: 22, cap: 40, boost: 34, dc: 30 })).toMatchObject({ result: 74, capped: true, triumph: false });
		// Modifiers alone over the cap are cut to it (Example 1), so they score no Triumph.
		expect(roll({ natural: 19, bonus: 56, cap: 40, dc: 30 })).toMatchObject({ result: 40, capped: true, triumph: false });
	});
});

describe("assembleCheck", () => {
	const skill = { ranks: 6, misc: 1, insight: 2, resultCap: 30, focusSkill: false };

	it("adds ranks, attribute, insight, misc and the best synergy", () => {
		const check = assembleCheck({ skill, attributeMod: 3, ranksBySkill: { sneak: 10 }, choices: { synergy: "sneak" } });
		expect(check.bonus).toBe(6 + 3 + 2 + 1 + 2);
		expect(check).toMatchObject({ cap: 30, threat: 20, error: 1, boostable: true, hailMaryCost: 0 });
	});

	it("raises the check's own synergy by Student's rise in a group check, never past +5 (p27, p98; F-332)", () => {
		// Sneak 10 gives +2; Student at Level 20 adds 4, held to +5.
		const check = assembleCheck({ skill, attributeMod: 3, ranksBySkill: { sneak: 10 }, choices: { synergy: "sneak", synergyBoost: 4 } });
		expect(check.bonus).toBe(6 + 3 + 2 + 1 + 5);
		const low = assembleCheck({ skill, attributeMod: 3, ranksBySkill: { sneak: 10 }, choices: { synergy: "sneak", synergyBoost: 1 } });
		expect(low.bonus).toBe(6 + 3 + 2 + 1 + 3);
		// No synergy, nothing to raise.
		expect(assembleCheck({ skill, attributeMod: 3, choices: { synergyBoost: 4 } }).bonus).toBe(6 + 3 + 2 + 1);
	});

	it("gives passive checks no synergy and no boosts (p91)", () => {
		const check = assembleCheck({ skill, attributeMod: 0, ranksBySkill: { sneak: 10 }, choices: { mode: "passive", synergy: "sneak", extraSynergy: 2 } });
		expect(check.bonus).toBe(9);
		expect(check.boostable).toBe(false);
	});

	it("gives a passive check no feat's synergy bonus either, but keeps its other bonuses (p94; F-100)", () => {
		const featModifiers = [{ name: "Swamp Training", type: "synergy", value: 3 }, { name: "Keen", type: "insight", value: 2 }];
		const passive = assembleCheck({ skill, attributeMod: 0, choices: { mode: "passive", featModifiers } });
		const active = assembleCheck({ skill, attributeMod: 0, choices: { mode: "active", featModifiers } });
		expect(active.bonus - passive.bonus).toBe(3);
		expect(passive.modifiers.some((modifier) => modifier.name === "Swamp Training")).toBe(false);
		expect(passive.modifiers.some((modifier) => modifier.name === "Keen")).toBe(true);
	});

	it("keeps a synergy granted to the passive check by name, as Mingling Basics' crowd is to Stealth (p197)", () => {
		const featModifiers = [{ label: "synergy", type: "synergy", value: 5, passive: true }];
		const passive = assembleCheck({ skill, attributeMod: 0, choices: { mode: "passive", featModifiers } });
		const none = assembleCheck({ skill, attributeMod: 0, choices: { mode: "passive" } });
		expect(passive.bonus - none.bonus).toBe(5);
	});

	it("makes a passive check active for 4 dice, and prices every Hail Mary (p65)", () => {
		const check = assembleCheck({ skill: { ...skill, ranks: 0 }, attributeMod: 0, choices: { mode: "passive", hailMary: { active: true, noCap: true, untrained: true } } });
		expect(check).toMatchObject({ mode: "active", cap: null, hailMaryCost: 8, boostable: true });
	});

	it("adds conditions' penalties and lowers the cap, never below 0 (p342)", () => {
		const check = assembleCheck({ skill, attributeMod: 3, choices: { conditions: -6, capPenalty: -20 } });
		expect(check.bonus).toBe(6 + 3 + 2 + 1 - 6);
		expect(check.cap).toBe(10);
		expect(assembleCheck({ skill, attributeMod: 0, choices: { capPenalty: -40 } }).cap).toBe(0);
	});

	it("drops the bonus to +0 when incompetent and halves it, rounding up, when baffled (p342, p344)", () => {
		const zero = assembleCheck({ skill, attributeMod: 3, choices: { skillRule: "zero" } });
		expect(zero.bonus).toBe(0);
		expect(zero.modifiers.at(-1)).toMatchObject({ label: "conditions", value: -12, applied: true });
		expect(assembleCheck({ skill, attributeMod: 2, choices: { skillRule: "half" } }).bonus).toBe(6);
	});

	it("doesn't charge for the untrained Hail Mary on a trained check", () => {
		const trained = assembleCheck({ skill, attributeMod: 0, choices: { hailMary: { untrained: true } } });
		expect(trained).toMatchObject({ hailMaryCost: 0, error: 1 });
		const focus = { ...skill, focusSkill: true };
		expect(assembleCheck({ skill: focus, attributeMod: 0, choices: { hasFocus: true, hailMary: { untrained: true } } }).hailMaryCost).toBe(0);
		expect(assembleCheck({ skill: focus, attributeMod: 0, choices: { hasFocus: false, hailMary: { untrained: true } } })).toMatchObject({ hailMaryCost: 1, error: 1 });
	});

	it("halves ranks without the focus and counts as untrained", () => {
		const check = assembleCheck({ skill: { ...skill, focusSkill: true, insight: 0, misc: 0 }, attributeMod: 0, choices: { hasFocus: false } });
		expect(check).toMatchObject({ bonus: 3, untrained: true, error: 3, cap: 30 });
	});

	it("keeps full ranks without a focus taken from Drive, but counts as untrained (p110; F-046)", () => {
		const plain = { ...skill, insight: 0, misc: 0 };
		expect(assembleCheck({ skill: plain, attributeMod: 0, choices: { borrowedFocus: true, hasFocus: false } }))
			.toMatchObject({ bonus: 6, untrained: true, error: 3, cap: 30 });
		expect(assembleCheck({ skill: plain, attributeMod: 0, choices: { borrowedFocus: true, hasFocus: true } }))
			.toMatchObject({ bonus: 6, untrained: false, error: 1 });
		// It's All Relative halves the error range it adds (p83).
		expect(assembleCheck({ skill: plain, attributeMod: 0, choices: { borrowedFocus: true, hasFocus: false, focusEase: true } }).error).toBe(2);
		// A skill with no focus named for the check is judged by its ranks alone.
		expect(assembleCheck({ skill: plain, attributeMod: 0, choices: { hasFocus: false } })).toMatchObject({ untrained: false, error: 1 });
	});

	it("applies multi-tasking as a synergy penalty that beats a synergy bonus, and costs a die more to activate", () => {
		const check = assembleCheck({ skill: { ...skill, insight: 0, misc: 0 }, attributeMod: 0, ranksBySkill: { sneak: 10 }, choices: { synergy: "sneak", multitasking: true, resolveRanks: 5 } });
		// Best synergy bonus +2 and worst synergy penalty −4 both count.
		expect(check.bonus).toBe(6 + 2 - 4);
		expect(check).toMatchObject({ error: 4, threatCost: 2 });
	});

	it("can't boost when taking 10", () => {
		expect(assembleCheck({ skill, attributeMod: 0, choices: { take: 10 } }).boostable).toBe(false);
	});

	it("uses the check's own base error range", () => {
		expect(assembleCheck({ skill, attributeMod: 0, check: { error: 3 } }).error).toBe(3);
	});

	it("stacks a kit with other gear modifiers and raises the cap (p103, p215)", () => {
		const plain = { ...skill, insight: 0, misc: 0 };
		// A Grade III kit's +1 and a +2 gear bonus are both gear: only the best counts.
		expect(assembleCheck({ skill: plain, attributeMod: 0, choices: { gear: 2, kit: 1, capBonus: 5 } })).toMatchObject({ bonus: 8, cap: 35 });
		// Without the kit, −4 counts alongside a gear bonus, as the worst penalty.
		expect(assembleCheck({ skill: plain, attributeMod: 0, choices: { gear: 2, kit: -4 } }).bonus).toBe(4);
	});

	it("adds the armor check penalty (p103)", () => {
		expect(assembleCheck({ skill: { ...skill, insight: 0, misc: 0 }, attributeMod: 0, choices: { armor: -3 } }).bonus).toBe(3);
	});
});

describe("assembleKnowledgeCheck (p101)", () => {
	it("is Career Level + Int, with one synergy, passive and uncapped", () => {
		const check = assembleKnowledgeCheck({ careerLevel: 5, intMod: 2, insight: 1, synergyRanks: 10 });
		expect(check).toMatchObject({ bonus: 10, mode: "passive", cap: null, threat: 20, error: 1, boostable: false });
	});

	it("may be negative", () => {
		expect(assembleKnowledgeCheck({ careerLevel: 0, intMod: -1 }).bonus).toBe(-1);
	});

	it("adds Brainy's untyped bonus to Photographic Memory's insight bonus (p20, p202; F-308)", () => {
		const memory = [{ label: "feat", name: "Photographic Memory", type: "insight", value: 2 }];
		// Level 20, Int 14 (+2), Brainy +6: 10 + 28 rolls, 30 with the feat.
		const check = assembleKnowledgeCheck({ careerLevel: 20, intMod: 2, bonus: 6, choices: { featModifiers: memory } });
		expect(check.bonus).toBe(30);
		// An origin's insight bonus doesn't stack with the feat's: the higher counts.
		expect(assembleKnowledgeCheck({ careerLevel: 1, intMod: 2, insight: 1, choices: { featModifiers: memory } }).bonus).toBe(5);
	});

	it("takes the threat and error increases the GC asks for", () => {
		const check = assembleKnowledgeCheck({ careerLevel: 5, intMod: 2, choices: { threatIncrease: 2, errorIncrease: 1 } });
		expect(check).toMatchObject({ threat: 18, error: 2 });
	});
});

describe("opposed, cooperative, team and directed checks (p93–94)", () => {
	it("ranks opposed results, breaking ties by bonus, then roll-off", () => {
		const places = rankOpposed([
			{ id: "a", result: 20, bonus: 5 },
			{ id: "b", result: 24, bonus: 3 },
			{ id: "c", result: 20, bonus: 7 },
			{ id: "d", result: 20, bonus: 7, rollOff: 12 }
		]);
		expect(places.map((place) => place.map((side) => side.id))).toEqual([["b"], ["d"], ["c"], ["a"]]);
	});

	it("lets equal results tie in a race", () => {
		const places = rankOpposed([{ id: "a", result: 20, bonus: 5 }, { id: "b", result: 20, bonus: 1 }], { breakTies: false });
		expect(places).toHaveLength(1);
	});

	it("sets helper DCs", () => {
		expect(helperDc({ dc: 30, leaderResult: 40 })).toBe(15);
		expect(helperDc({ dc: null, leaderResult: 32 })).toBe(22);
		expect(helperDc({ dc: null, leaderResult: 18 })).toBe(15);
	});

	it("sums helpers: synergy up to +5, +1 per critical, and ruin on a critical failure", () => {
		const success = { success: true };
		expect(cooperativeBonus([success, success, { success: true, critical: true }, { success: false }])).toEqual({ synergy: 3, unnamed: 1, ruined: false });
		expect(cooperativeBonus(Array(7).fill(success)).synergy).toBe(5);
		expect(cooperativeBonus([{ success: false, criticalFailure: true }]).ruined).toBe(true);
	});

	it("limits helpers by the check's entry", () => {
		expect(maxHelpers(false, 3)).toBe(0);
		expect(maxHelpers(true, 3)).toBe(Infinity);
		expect(maxHelpers(5, 3)).toBe(5);
		expect(maxHelpers("cha", 3)).toBe(3);
		expect(maxHelpers("cha", -1)).toBe(0);
		expect(maxHelpers("special", 3)).toBeNull();
	});

	it("picks the team's roller by highest or lowest bonus", () => {
		const team = [{ id: "a", bonus: 4 }, { id: "b", bonus: 9 }, { id: "c", bonus: 4 }];
		expect(teamRollers(team, "best").map((member) => member.id)).toEqual(["b"]);
		expect(teamRollers(team, "worst").map((member) => member.id)).toEqual(["a", "c"]);
		expect(teamRollers([], "best")).toEqual([]);
	});

	it("helps a directed check's watchers only with a 4-rank gap (the book's Analysis example)", () => {
		// A tutor with 8 ranks teaching watchers with 0, 3 and 7.
		expect([0, 3, 7].map((ranks) => benefitsFromDirected(8, ranks))).toEqual([true, true, false]);
	});
});

describe("automaticSynergy (p94)", () => {
	const row = {
		synergy: ["streetwise", "science", "computers"],
		synergyWhen: { streetwise: "in a city" },
		synergyFocus: { science: ["Chemistry"] }
	};
	const ranks = { streetwise: 15, science: 10, computers: 5 };

	it("leaves conditional synergy to the player", () => {
		expect(automaticSynergy(row, ranks)).toBe("computers");
	});

	it("applies focus-limited synergy only with the focus", () => {
		expect(automaticSynergy(row, ranks, { science: ["Genetics"] })).toBe("computers");
		expect(automaticSynergy(row, ranks, { science: ["Chemistry"] })).toBe("science");
	});

	it("gives none without a check", () => {
		expect(automaticSynergy(null, ranks)).toBeNull();
	});
});

describe("checkMode (Table 2.9)", () => {
	it("keeps a mode the check allows, else takes its first", () => {
		expect(checkMode({ modes: ["active", "secret"] }, "secret")).toBe("secret");
		expect(checkMode({ modes: ["passive"] }, "active")).toBe("passive");
	});

	it("lets an untyped check take any mode", () => {
		expect(checkMode(null, "secret")).toBe("secret");
		expect(checkMode(null)).toBe("active");
	});
});

describe("Hail Mary: active (p65)", () => {
	it("costs nothing on a check that's already active", () => {
		const skill = { ranks: 4, resultCap: 30 };
		expect(assembleCheck({ skill, attributeMod: 0, choices: { mode: "active", hailMary: { active: true } } }).hailMaryCost).toBe(0);
	});
});

describe("a result cap below 5 (p90)", () => {
	it("bars the check below 5, never at 5 or with no cap", () => {
		expect(MIN_USABLE_CAP).toBe(5);
		expect([4, 5, null, undefined, 0].map(capTooLow)).toEqual([true, false, false, false, true]);
	});

	it("bars a 2-rank Language check with no shared tongue", () => {
		expect(capTooLow(Math.max(0, resultCap(2) + LANGUAGE_CAP))).toBe(true);
		expect(capTooLow(Math.max(0, resultCap(7) + LANGUAGE_CAP))).toBe(false);
	});
});

describe("checkModeFor (p69, p72, p91, p103)", () => {
	const row = { modes: ["secret", "active"] };

	it("keeps the GC's or a group's forced mode, whatever the rules say", () => {
		expect(checkModeFor({ aimedPassive: true, activeMode: true }, { forced: "secret", crossCheck: true, row, chosen: "active" })).toBe("secret");
	});

	it("makes it passive by the target's rules before anything makes it active (100 Moves Ahead, p69)", () => {
		expect(checkModeFor({ aimedPassive: true, activeMode: true }, { crossCheck: true, row })).toBe("passive");
	});

	it("makes a Cross-Check made actively, or every check under Two-Faced or Keen, active (p69, p72, p103)", () => {
		expect(checkModeFor({}, { crossCheck: true, row })).toBe("active");
		expect(checkModeFor({ activeMode: true }, { row, chosen: "secret" })).toBe("active");
	});

	it("otherwise takes the mode chosen if the check allows it, as checkMode does", () => {
		expect(checkModeFor({}, { row, chosen: "active" })).toBe("active");
		expect(checkModeFor({}, { row, chosen: "passive" })).toBe("secret");
		expect(checkModeFor({}, { row: null, chosen: "passive" })).toBe("passive");
		expect(checkModeFor({})).toBe("active");
		expect(checkModeFor(undefined, { row })).toBe(checkMode(row));
	});
});
