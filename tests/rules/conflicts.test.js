import { describe, expect, it } from "vitest";
import { conflictBars } from "../../module/rules/intel.js";
import { SKILLS } from "../../module/config.js";
import { CHECKS } from "../../module/rules/checks-table.js";
import { REQUIREMENT_STATS, SOFTWARE, STRATEGIES, findStrategy, strategiesFor } from "../../module/rules/conflict-strategies.js";
import {
	ADVANTAGES,
	CHASE_CLASS_BY_VEHICLE,
	CHASE_DISTANCE,
	CHASE_MODES,
	CONFLICT_KEYS,
	CONFLICT_TYPES,
	advantageCount,
	advantageNumbers,
	applyAdvantages,
	beyondFirst,
	brainwashStartingLead,
	chaseDistance,
	chaseModeFor,
	chaseSpeed,
	chaseStartingLead,
	checkStrategy,
	conflictWinner,
	crisisPrompts,
	fadeCovers,
	footRatings,
	hackRound,
	hackStartingLead,
	hackWipes,
	holdLead,
	infiltrationStartingLead,
	interrogationStartingLead,
	leadWinner,
	offeredAdvantages,
	organizationSecurity,
	outsideContactBonus,
	profileLead,
	profilingDelay,
	publicityLimit,
	resolveCrisis,
	resolveRound,
	roundLength,
	seductionStartingLead,
	shredCovers,
	situationModifiers,
	smashAfter,
	softwareDc,
	durationMessage,
	splitDuration,
	strategyOptions,
	topSpeedBonus,
	promptModifiers
} from "../../module/rules/conflicts.js";
import { VEHICLE_TYPES } from "../../module/config.js";

/** A two-sided conflict for the tests, the Predator on side a. */
function conflict(type, extra = {}) {
	return {
		type,
		lead: 5,
		round: 1,
		predator: "a",
		paused: 0,
		haste: 0,
		sides: {
			a: { covers: [], software: {}, stats: {}, twist: 0, elude: 0 },
			b: { covers: [], software: {}, stats: {}, twist: 0, elude: 0 }
		},
		setup: {},
		...extra
	};
}

describe("the Strategy table (p478–493)", () => {
	it("holds every card", () => {
		const counts = Object.fromEntries(CONFLICT_KEYS.map((key) => [key, strategiesFor(key).length]));
		expect(counts).toEqual({ chase: 24, brainwashing: 18, hacking: 17, infiltration: 26, interrogation: 12, manhunt: 25, seduction: 15 });
		expect(STRATEGIES).toHaveLength(137);
	});

	it("has one row per conflict and key", () => {
		const keys = STRATEGIES.map((row) => `${row.conflict}.${row.key}`);
		expect(new Set(keys).size).toBe(keys.length);
	});

	it.each(STRATEGIES.map((row) => [`${row.conflict}.${row.key}`, row]))("%s is well formed", (_name, row) => {
		expect(["general", "predator", "prey"]).toContain(row.side);
		expect(Number.isInteger(row.modifier)).toBe(true);
		expect(row.page).toBeGreaterThanOrEqual(478);
		expect(row.page).toBeLessThanOrEqual(493);
		if (row.advantages !== "any") {
			expect(row.advantages.length).toBeGreaterThan(0);
			for (const key of row.advantages) expect(CONFLICT_TYPES[row.conflict].advantages).toContain(key);
		}
		if (row.skill) {
			expect(SKILLS[row.skill[0]]?.attributes).toContain(row.skill[1]);
		}
		const valid = (term) => {
			if (term.lead) return term.lead[0] >= 1 && term.lead[1] <= 9 && term.lead[0] <= term.lead[1];
			if (term.any) return term.any.every(valid);
			if (term.stat) return REQUIREMENT_STATS.includes(term.stat) && Number.isInteger(term.min);
			if (term.software) return SOFTWARE.includes(term.software);
			if (term.approach) return ["high", "low"].includes(term.approach);
			if (term.ability) return term.ability.length > 0;
			return typeof term.feat === "string";
		};
		for (const term of row.requires) expect(valid(term), JSON.stringify(term)).toBe(true);
	});

	it("gives every conflict's Advantage to some Strategy", () => {
		for (const [type, def] of Object.entries(CONFLICT_TYPES)) {
			const offered = new Set(strategiesFor(type).flatMap((row) => (Array.isArray(row.advantages) ? row.advantages : [])));
			for (const key of def.advantages) expect(offered.has(key), `${type}.${key}`).toBe(true);
		}
	});

	it("follows the chapter's tables where the cards differ", () => {
		expect(findStrategy("chase", "goGoGo").advantages).toEqual(["lead", "crisis"]);
		expect(findStrategy("chase", "partingShot").advantages).toEqual(["attack", "crisis"]);
		expect(findStrategy("chase", "attackRun").advantages).toEqual(["attack", "lead"]);
		expect(findStrategy("chase", "detour").requires).toHaveLength(2);
		expect(findStrategy("brainwashing", "fluster").advantages).toEqual(["lead", "shred"]);
		expect(findStrategy("infiltration", "showOfStrength").requires).toEqual([{ stat: "goals", min: 5 }]);
	});

	it("uses real skills for each conflict and chase mode", () => {
		for (const def of Object.values(CONFLICT_TYPES)) {
			for (const [skill] of [...Object.values(def.checks ?? {}), ...def.twist]) expect(SKILLS[skill], skill).toBeTruthy();
		}
		for (const [skill, check] of Object.values(CHASE_MODES)) {
			expect(CHECKS.some((row) => row.skill === skill && row.key === check)).toBe(true);
		}
	});

	it("maps every vehicle group to a Chase Lead row", () => {
		for (const type of VEHICLE_TYPES) expect(CHASE_DISTANCE[CHASE_CLASS_BY_VEHICLE[type]], type).toBeGreaterThan(0);
		expect(ADVANTAGES).toContain("backDoor");
	});
});

describe("the Lead", () => {
	it("ends at 0 and 10 (p365)", () => {
		expect(leadWinner(0)).toBe("predator");
		expect(leadWinner(-2)).toBe("predator");
		expect(leadWinner(10)).toBe("prey");
		expect(leadWinner(5)).toBeNull();
	});

	it("gives 1 Advantage plus 1 per 4 points of margin", () => {
		expect(advantageCount(0)).toBe(1);
		expect(advantageCount(3)).toBe(1);
		expect(advantageCount(4)).toBe(2);
		expect(advantageCount(11)).toBe(3);
	});

	it("counts picks beyond the first", () => {
		expect(beyondFirst(1, 2)).toBe(0);
		expect(beyondFirst(3, 2)).toBe(1);
		expect(beyondFirst(4, 3)).toBe(1);
		expect(beyondFirst(0)).toBe(0);
	});
});

describe("starting Leads", () => {
	it("compares Acceleration in open Room and Turning in tight Room (p366)", () => {
		const predator = { acceleration: 6, turning: 2 };
		const prey = { acceleration: 3, turning: 5 };
		expect(chaseStartingLead("open", predator, prey)).toBe(4);
		expect(chaseStartingLead("tight", predator, prey)).toBe(6);
		expect(chaseStartingLead("close", { acceleration: 3 }, { acceleration: 4 })).toBe(5);
	});

	it("rates characters on foot by Str and Dex (p366)", () => {
		expect(footRatings(2, -1)).toEqual({ acceleration: 2, turning: 0 });
	});

	it("halves the Prey's lower base save for brainwashing (p370)", () => {
		expect(brainwashStartingLead(6, 9)).toEqual({ lead: 3, impervious: false });
		expect(brainwashStartingLead(1, 2)).toEqual({ lead: 2, impervious: false });
		expect(brainwashStartingLead(20, 22)).toEqual({ lead: 10, impervious: true });
	});

	it("uses Security, or a back door, for a hack (p373)", () => {
		expect(hackStartingLead(6)).toBe(6);
		expect(hackStartingLead(12)).toBe(9);
		expect(hackStartingLead(6, 2)).toBe(3);
	});

	it("uses the organization's Image or History for an infiltration (p377)", () => {
		expect(infiltrationStartingLead("low", { image: 4, history: 7 })).toBe(4);
		expect(infiltrationStartingLead("high", { image: 4, history: 7 })).toBe(7);
		expect(infiltrationStartingLead("high", {})).toBeNull();
		expect(organizationSecurity({ sites: 3, tools: 5 })).toBe(10);
	});

	it("uses the risk of answering, 2 lower the second time (p382, p384)", () => {
		expect(interrogationStartingLead("none")).toBe(3);
		expect(interrogationStartingLead("deadly")).toBe(7);
		expect(interrogationStartingLead("slight", true)).toBe(2);
		expect(interrogationStartingLead("none", true)).toBe(1);
	});

	it("compares Career Levels for a seduction (p389)", () => {
		expect(seductionStartingLead(8, 5)).toBe(4);
		expect(seductionStartingLead(5, 6)).toBe(5);
		expect(seductionStartingLead(3, 9)).toBe(6);
	});
});

describe("chases", () => {
	it("reads how a vehicle travels (p366)", () => {
		expect(chaseModeFor("personalGround")).toBe("personal");
		expect(chaseModeFor("mount")).toBe("animal");
		expect(chaseModeFor("standardGround")).toBe("vehicle");
		expect(chaseModeFor("ship", true)).toBe("crewed");
	});

	it("measures Lead by the shortest distance and spots mismatches (p366)", () => {
		expect(chaseDistance(["standardGround", "rotorWing"])).toEqual({ feet: 50, mismatched: false });
		expect(chaseDistance(["foot", "standardGround"])).toEqual({ feet: 20, mismatched: true });
		expect(chaseDistance(["standardGround", "standardGround"])).toEqual({ feet: 50, mismatched: false });
	});

	it("gives the fastest vehicle the Room's bonus (Table 6.1)", () => {
		expect(topSpeedBonus("open", { a: 120, b: 90 })).toEqual({ side: "a", bonus: 6 });
		expect(topSpeedBonus("crowded", { a: 60, b: 90 })).toEqual({ side: "b", bonus: 2 });
		expect(topSpeedBonus("open", { a: 90, b: 90 })).toBeNull();
		expect(chaseSpeed("close", [120, 90])).toBe(67);
	});

	it("moves Smash with each opposed check (p367)", () => {
		expect(smashAfter({ side: "a", points: 2 }, "a")).toEqual({ side: "a", points: 3 });
		expect(smashAfter({ side: "a", points: 1 }, "b")).toEqual({ side: null, points: 0 });
		expect(smashAfter({ side: null, points: 0 }, "b")).toEqual({ side: null, points: 0 });
	});
});

describe("round lengths", () => {
	it("follows each conflict's timing", () => {
		expect(roundLength(conflict("chase", { setup: { room: "open" } }))).toBe(6);
		expect(roundLength(conflict("chase", { setup: { ships: true } }))).toBe(120);
		expect(roundLength(conflict("brainwashing", { setup: { approach: "physical" } }))).toBe(2 * 86400);
		expect(roundLength(conflict("infiltration", { setup: { approach: "high" } }))).toBe(4 * 3600);
		expect(roundLength(conflict("manhunt"))).toBe(86400);
		expect(roundLength(conflict("seduction"), { predatorStrategy: "wineAndDine" })).toBe(2 * 3600);
		expect(roundLength(conflict("seduction"))).toBeNull();
	});

	it("scales an interrogation by the situation (Table 6.11)", () => {
		const leave = conflict("interrogation", { setup: { situation: "leave" } });
		expect(roundLength(leave, { predatorStrategy: "goad" })).toBe(1800);
		expect(roundLength(conflict("interrogation", { setup: { situation: "counsel" } }), { predatorStrategy: "badCop" })).toBe(1350);
	});

	it("times a hack by Lead, access and Power Ratings (Table 6.6)", () => {
		expect(hackRound(5, "external", 0)).toBe(1800);
		expect(hackRound(9, "internal", 0)).toBe(3600);
		expect(hackRound(4, "external", 2)).toBe(240);
		expect(hackRound(1, "internal", 5)).toBe(3);
		expect(hackRound(3, "internal", -7)).toBe(150);
		const hack = conflict("hacking", { lead: 6, setup: { access: "external" } });
		hack.sides.a.stats.computer = 6;
		hack.sides.b.stats.computer = 4;
		expect(roundLength(hack)).toBe(3600);
	});

	it("halves for Haste, never below 5 minutes (p372)", () => {
		expect(roundLength(conflict("brainwashing", { haste: 3, setup: { approach: "physical" } }))).toBe(6 * 3600);
		expect(roundLength(conflict("brainwashing", { haste: 10, setup: { approach: "mental" } }))).toBe(300);
		expect(roundLength(conflict("chase", { haste: 2, setup: { room: "open" } }))).toBe(6);
	});

	it("names a length by its largest whole unit", () => {
		expect(splitDuration(2 * 86400)).toEqual({ count: 2, unit: "days" });
		expect(splitDuration(1800)).toEqual({ count: 30, unit: "minutes" });
		expect(splitDuration(12)).toEqual({ count: 2, unit: "rounds" });
		expect(splitDuration(1350)).toEqual({ count: 22.5, unit: "minutes" });
		expect(splitDuration(3)).toEqual({ count: 3, unit: "seconds" });
	});

	it("words a length as its unit's key", () => {
		expect(durationMessage(1800)).toEqual({ key: "spycraft.conflict.durations.minutes", data: { count: 30 } });
		// Never a fraction of a unit: whole units and the rest (F-046).
		const minutes = (count) => ({ key: "spycraft.conflict.durations.minutes", data: { count } });
		expect(durationMessage(2748)).toEqual({ key: "spycraft.conflict.durations.pair", data: { first: minutes(45), second: { key: "spycraft.conflict.durations.seconds", data: { count: 48 } } } });
		expect(durationMessage(125 * 60)).toEqual({ key: "spycraft.conflict.durations.pair", data: { first: { key: "spycraft.conflict.durations.hours", data: { count: 2 } }, second: minutes(5) } });
	});
});

describe("Strategy requirements", () => {
	it("checks Lead ranges and ratings", () => {
		const clip = findStrategy("chase", "clip");
		expect(checkStrategy(clip, { lead: 2 }).met).toBe(true);
		expect(checkStrategy(clip, { lead: 3 }).met).toBe(false);
		const eat = findStrategy("chase", "eatMyDust");
		expect(checkStrategy(eat, { lead: 5, stats: { acceleration: 2, turning: 5 } }).met).toBe(true);
		expect(checkStrategy(eat, { lead: 5, stats: { acceleration: 2, turning: 4 } }).met).toBe(false);
		expect(checkStrategy(eat, { lead: 5, stats: { acceleration: 2 } }).met).toBeNull();
	});

	it("counts the Predator's clues toward the † Will requirements only (Table 6.12, p383)", () => {
		const facts = { stats: { will: 4 }, clues: 1 };
		// Good Cop needs Base Will +5 with no †; Bad Cop needs +4†.
		expect(checkStrategy(findStrategy("interrogation", "goodCop"), facts).met).toBe(false);
		expect(checkStrategy(findStrategy("interrogation", "badCop"), facts).met).toBe(true);
		// Worse Cop's +8† is met with 4 clues on a Base Will of 4.
		expect(checkStrategy(findStrategy("interrogation", "worseCop"), { stats: { will: 4 }, clues: 4 }).met).toBe(true);
		expect(checkStrategy(findStrategy("interrogation", "worseCop"), { stats: { will: 4 } }).met).toBe(false);
	});

	it("needs both halves of an 'and'", () => {
		const run = findStrategy("chase", "attackRun");
		expect(checkStrategy(run, { lead: 5, stats: { acceleration: 5, turning: 4 } }).met).toBe(true);
		expect(checkStrategy(run, { lead: 5, stats: { acceleration: 9, turning: 3 } }).met).toBe(false);
	});

	it("checks feats, class abilities, software and approaches", () => {
		const stunt = findStrategy("chase", "stunt");
		expect(checkStrategy(stunt, { lead: 5, feats: ["daredevil"], stats: { acceleration: 6 } }).met).toBe(true);
		expect(checkStrategy(stunt, { lead: 5, feats: [], stats: { acceleration: 6 } }).met).toBe(false);
		const cracker = findStrategy("hacking", "masterCracker");
		expect(checkStrategy(cracker, { lead: 5, abilities: ["master cracker"] }).met).toBe(true);
		expect(checkStrategy(cracker, { lead: 5, abilities: null }).met).toBeNull();
		const phreak = findStrategy("hacking", "phonePhreak");
		expect(checkStrategy(phreak, { lead: 5, software: { trace: 3 } }).met).toBe(true);
		expect(checkStrategy(phreak, { lead: 5, software: { trace: 0 } }).met).toBe(false);
		const breakIn = findStrategy("infiltration", "breakIn");
		expect(checkStrategy(breakIn, { lead: 2, approach: "low" }).met).toBe(false);
		expect(checkStrategy(breakIn, { lead: 2, approach: "high" }).met).toBe(true);
	});

	it("offers each role the general Strategies and its own", () => {
		const options = strategyOptions("seduction", "prey", { lead: 5 });
		expect(options.map((option) => option.strategy.key)).toContain("callMe");
		expect(options.map((option) => option.strategy.key)).toContain("iJustCant");
		expect(options.map((option) => option.strategy.key)).not.toContain("wineAndDine");
	});

	it("reads 'any Advantage' as those the winner's role could win", () => {
		const takeHim = findStrategy("manhunt", "takeHim");
		const predator = offeredAdvantages("manhunt", takeHim, "predator");
		expect(predator).not.toContain("victory");
		expect(predator).toContain("profile");
		expect(predator).not.toContain("fakeOut");
		expect(offeredAdvantages("manhunt", takeHim, "prey")).toContain("fakeOut");
		expect(offeredAdvantages("chase", findStrategy("chase", "ram"), "prey")).toEqual(["attack", "impact"]);
	});
});

describe("situational modifiers", () => {
	it("applies the approaches (Tables 6.4, 6.8)", () => {
		const mental = conflict("brainwashing", { setup: { approach: "mental" } });
		expect(situationModifiers(mental, "predator")).toEqual([{ label: "approach", value: 0, error: 3 }]);
		const physical = conflict("brainwashing", { setup: { approach: "physical" } });
		expect(situationModifiers(physical, "prey")).toEqual([{ label: "approach", value: -2, error: 0 }]);
		const high = conflict("infiltration", { setup: { approach: "high", contactMinutes: 7 } });
		expect(situationModifiers(high, "predator")).toEqual([{ label: "approach", value: -2, error: 1 }]);
		expect(situationModifiers(high, "prey")).toEqual([{ label: "outsideContact", value: 8, error: 0 }]);
	});

	it("gives the fastest vehicle its bonus", () => {
		const chase = conflict("chase", { setup: { room: "close" } });
		chase.sides.a.stats.top = 100;
		chase.sides.b.stats.top = 140;
		expect(situationModifiers(chase, "prey")).toEqual([{ label: "topSpeed", value: 4, error: 0 }]);
		expect(situationModifiers(chase, "predator")).toEqual([]);
	});

	it("adds up the interrogation table (Table 6.11)", () => {
		const setup = { situation: "counsel", hope: "hopeless", duress: "actTorture", incentives: { money: true }, moneyDoublings: 2 };
		const interrogation = conflict("interrogation", { setup });
		expect(situationModifiers(interrogation, "predator")).toEqual([
			{ label: "situation", value: -6, error: 2 },
			{ label: "duress", value: 0, error: 3 },
			{ label: "incentive", value: 6, error: 0 }
		]);
		expect(situationModifiers(interrogation, "prey")).toEqual([
			{ label: "hope", value: -4, error: 1 },
			{ label: "duress", value: -10, error: 4 }
		]);
	});

	it("adds up the manhunt table and clues (Table 6.14, p387)", () => {
		const hunt = conflict("manhunt", { setup: { modifiers: { hated: 1, medical: 2, largePreyGroup: 1 }, clues: 2 } });
		expect(situationModifiers(hunt, "predator")).toEqual([{ label: "hated", value: -2, error: 0 }, { label: "clues", value: 4, error: 0 }]);
		expect(situationModifiers(hunt, "prey")).toEqual([{ label: "largePreyGroup", value: -1, error: 0 }, { label: "medical", value: -8, error: 2 }]);
	});

	it("carries the rows that cover every check onto a side's other checks (M137, p366, p381, p387)", () => {
		const chase = conflict("chase", { setup: { room: "close" } });
		chase.sides.a.stats.top = 100;
		chase.sides.b.stats.top = 140;
		expect(promptModifiers(chase, "prey")).toEqual({ value: 4, error: 0, labels: ["topSpeed"] });
		expect(promptModifiers(chase, "prey", { maneuver: false }).value).toBe(0);
		expect(promptModifiers(chase, "predator").value).toBe(0);
		chase.sides.a.stats.top = 140;
		expect(promptModifiers(chase, "prey").value, "a tie in top MPH gives neither").toBe(0);
		// A manhunt's clues, not its table's rows, which are the opposed check's.
		const hunt = conflict("manhunt", { setup: { modifiers: { hated: 1 }, clues: 2 } });
		expect(promptModifiers(hunt, "predator")).toEqual({ value: 4, error: 0, labels: ["clues"] });
		const strung = conflict("infiltration", { setup: { approach: "low" }, strungAlong: 2 });
		expect(promptModifiers(strung, "predator").error).toBe(situationModifiers(strung, "predator").find((row) => row.label === "strungAlong").error);
		expect(promptModifiers(strung, "predator").labels).toEqual(["strungAlong"]);
	});

	it("gives the Prey its silhouettes in a hack (p375)", () => {
		expect(situationModifiers(conflict("hacking", { setup: { silhouettes: 2 } }), "prey")).toEqual([{ label: "silhouettes", value: 2, error: 0 }]);
	});

	it("counts outside contact in 5-minute blocks (p377)", () => {
		expect(outsideContactBonus(0)).toBe(0);
		expect(outsideContactBonus(5)).toBe(4);
		expect(outsideContactBonus(6)).toBe(8);
	});
});

describe("resolving a round", () => {
	it("finds the winner, margin and Advantages (p365)", () => {
		const round = resolveRound({ predator: { result: 25, bonus: 8 }, prey: { result: 16, bonus: 10 } });
		expect(round).toEqual({ winner: "predator", margin: 9, advantages: 3, shift: 0, needsRollOff: false });
	});

	it("moves the Lead for the winner's critical and the loser's critical failure", () => {
		const round = resolveRound({ predator: { result: 12, bonus: 3, criticalFailure: true }, prey: { result: 20, bonus: 5, critical: true } });
		expect(round.winner).toBe("prey");
		expect(round.shift).toBe(2);
		const ignored = resolveRound({ predator: { result: 20, bonus: 3, criticalFailure: true }, prey: { result: 12, bonus: 5, critical: true } });
		expect(ignored.shift).toBe(0);
	});

	it("breaks ties on the bonus, then a roll-off (p93)", () => {
		expect(resolveRound({ predator: { result: 15, bonus: 6 }, prey: { result: 15, bonus: 4 } }).winner).toBe("predator");
		expect(resolveRound({ predator: { result: 15, bonus: 4 }, prey: { result: 15, bonus: 4 } }).needsRollOff).toBe(true);
		expect(resolveRound({ predator: { result: 15, bonus: 4, rollOff: 3 }, prey: { result: 15, bonus: 4, rollOff: 11 } }).winner).toBe("prey");
	});
});

describe("Advantages", () => {
	it("grow as the book says", () => {
		expect(advantageNumbers("chase", "lead", 3)).toEqual({ amount: 2 });
		expect(advantageNumbers("chase", "attack", 3)).toEqual({ bonus: 8, threat: 2 });
		expect(advantageNumbers("seduction", "charm", 4)).toEqual({ grades: 2 });
		expect(advantageNumbers("infiltration", "accessPoint", 9)).toEqual({ hours: 4 });
		expect(advantageNumbers("manhunt", "publicSupport", 3)).toEqual({ amount: 3 });
		expect(advantageNumbers("manhunt", "pause", 2)).toEqual({ rounds: 2, publicity: 2 });
	});

	it("move the Lead, pause and haste", () => {
		const result = applyAdvantages(conflict("brainwashing", { setup: { approach: "physical" } }), {
			winner: "predator", choices: { lead: 3, pause: 1, haste: 2 }
		});
		expect(result.lead).toEqual({ from: 5, to: 3 });
		expect(result.conflict.paused).toBe(1);
		expect(result.conflict.hasteNext).toBe(2);
		expect(result.conflict.haste).toBe(0);
	});

	it("swap the roles last and add 1 (p369)", () => {
		const result = applyAdvantages(conflict("seduction"), { winner: "prey", choices: { swap: 1, stress: 2 } });
		expect(result.conflict.predator).toBe("b");
		expect(result.conflict.lead).toBe(6);
		expect(result.stress).toBe(2);
	});

	it("end an infiltration with no winner on an Extraction (M137, p379)", () => {
		const infiltration = conflict("infiltration", { setup: { approach: "low" } });
		const result = applyAdvantages(infiltration, { winner: "predator", choices: { extraction: 1 } });
		expect(result).toMatchObject({ ended: "none", reason: "extraction" });
		expect(conflictBars("infiltration", null, { predator: ["a"], prey: ["b"], organization: "org" })).toEqual([]);
		// Victory still decides it, whatever else was chosen.
		expect(applyAdvantages(infiltration, { winner: "predator", choices: { extraction: 1, victory: 1 } })).toMatchObject({ ended: "a", reason: "" });
	});

	it("change the approach, covers, silhouettes and back doors", () => {
		const infiltration = conflict("infiltration", { setup: { approach: "low" } });
		infiltration.sides.a.covers = [3, 1];
		const shredded = applyAdvantages(infiltration, { winner: "prey", choices: { shred: 3, newApproach: 1 } });
		expect(shredded.conflict.sides.a.covers).toEqual([2]);
		expect(shredded.notes).toContain("coverBlown");
		expect(shredded.conflict.setup.approach).toBe("high");

		const hack = applyAdvantages(conflict("hacking"), { winner: "predator", choices: { lead: 1, backDoor: 1 } });
		expect(hack.conflict.setup.backDoor).toBe(4);
		const alert = applyAdvantages(conflict("hacking", { setup: { silhouettes: 1 } }), { winner: "prey", choices: { silhouette: 1 } });
		expect(alert.conflict.setup.silhouettes).toBe(2);
	});

	it("may wipe out the opponent's silhouettes or back doors instead (p375)", () => {
		expect(hackWipes({ silhouettes: 2 }, "backDoor")).toBe(2);
		expect(hackWipes({ backDoor: 3, priorBackDoor: 1 }, "silhouette")).toBe(2);
		expect(hackWipes({ backDoor: null, priorBackDoor: null }, "silhouette")).toBe(0);

		const wiped = applyAdvantages(conflict("hacking", { setup: { silhouettes: 2 } }), { winner: "predator", choices: { backDoor: 2 }, wipes: 1 });
		expect(wiped.conflict.setup.silhouettes).toBe(1);
		expect(wiped.conflict.setup.backDoor).toBe(5);
		const allWipes = applyAdvantages(conflict("hacking", { setup: { silhouettes: 1 } }), { winner: "predator", choices: { backDoor: 2 }, wipes: 2 });
		expect(allWipes.conflict.setup.silhouettes).toBe(0);
		expect(allWipes.conflict.setup.backDoor).toBe(5);
		const noInstall = applyAdvantages(conflict("hacking", { setup: { silhouettes: 1, backDoor: null } }), { winner: "predator", choices: { backDoor: 1 }, wipes: 1 });
		expect(noInstall.conflict.setup.backDoor).toBeNull();

		const shaken = applyAdvantages(conflict("hacking", { setup: { backDoor: 4, priorBackDoor: 2, silhouettes: 0 } }), { winner: "prey", choices: { silhouette: 3 }, wipes: 2 });
		expect(shaken.conflict.setup.backDoor).toBeNull();
		expect(shaken.conflict.setup.priorBackDoor).toBeNull();
		expect(shaken.conflict.setup.priorBackDoorWiped).toBe(true);
		expect(shaken.conflict.setup.silhouettes).toBe(1);
	});

	it("shred and fade cover identities (p372, p379)", () => {
		expect(shredCovers([4, 2], 1)).toEqual({ covers: [1, 4], blown: 0 });
		expect(shredCovers([4, 1], 3)).toEqual({ covers: [3], blown: 1 });
		expect(fadeCovers([], 1)).toEqual([2]);
		expect(fadeCovers([6, 2], 5)).toEqual([5, 6]);
		expect(fadeCovers([7], 3)).toEqual([7]);
	});

	it("keep a manhunt's publicity and Fake Outs", () => {
		const hunt = conflict("manhunt", { setup: { publicity: 3 } });
		expect(applyAdvantages(hunt, { winner: "prey", choices: { outcry: 3 } }).conflict.setup.publicity).toBe(5);
		expect(applyAdvantages(hunt, { winner: "predator", choices: { publicSupport: 1 } }).conflict.setup.publicity).toBe(1);
		expect(applyAdvantages(hunt, { winner: "prey", choices: { fakeOut: 1 } }).conflict.setup.fakeOuts).toBe(1);
	});

	it("end the conflict with Victory or Halt", () => {
		expect(applyAdvantages(conflict("chase"), { winner: "prey", choices: { victory: 1 } }).ended).toBe("b");
		expect(applyAdvantages(conflict("seduction"), { winner: "predator", choices: { halt: 1 } }).ended).toBe("none");
	});

	it("spend Smash to close in (p367)", () => {
		const chase = conflict("chase", { setup: { smash: { side: "a", points: 2 } } });
		const result = applyAdvantages(chase, { winner: "predator", choices: { lead: 1 }, spendSmash: true });
		expect(result.lead.to).toBe(3);
		expect(result.conflict.setup.smash).toEqual({ side: "a", points: 1 });
	});

	it("mark a Twist with the round it was won", () => {
		const result = applyAdvantages(conflict("chase", { round: 3 }), { winner: "predator", choices: { twist: 1 } });
		expect(result.conflict.sides.a.twist).toBe(3);
	});

	it("call for the checks a Trace, Probe, Conspiracy or Profile needs", () => {
		const hack = conflict("hacking");
		hack.sides.b.software = { trace: 3 };
		hack.sides.a.elude = 2;
		const traced = applyAdvantages(hack, { winner: "prey", choices: { trace: 2 } });
		expect(traced.prompts).toEqual([{ kind: "trace", side: "a", dc: 15, skip: 2, winner: "b" }]);

		const infiltration = conflict("infiltration");
		infiltration.sides.b.org = { history: 3 };
		expect(applyAdvantages(infiltration, { winner: "predator", choices: { conspiracy: 2 } }).prompts)
			.toEqual([{ kind: "conspiracy", side: "a", dc: 25, targets: 2 }]);

		const hunt = conflict("manhunt", { lead: 3, setup: { fakeOuts: 1 } });
		hunt.sides.b.covers = [2];
		const profiled = applyAdvantages(hunt, { winner: "predator", choices: { profile: 1 } });
		expect(profiled.notes).toContain("profileTooLate");
		expect(profiled.conflict.setup.fakeOuts).toBe(0);
		const close = applyAdvantages(conflict("manhunt", { lead: 2 }), { winner: "predator", choices: { profile: 1 } });
		expect(close.prompts).toEqual([{ kind: "profile", side: "a", dc: 25, arrival: "minutes", delay: { formula: "4d4", times: 1, unit: "minute", before: false } }]);
	});
});

describe("Crises", () => {
	it("sets each side's DC and lowers the winner's (p369, p372, p379, p384)", () => {
		const chase = conflict("chase", { setup: { room: "crowded" } });
		expect(crisisPrompts(chase, "predator", 3, {})).toEqual([{ role: "predator", dc: 20, skip: 3 }, { role: "prey", dc: 30, skip: 3 }]);
		const brainwash = conflict("brainwashing");
		expect(crisisPrompts(brainwash, "prey", 1, { predator: 7, prey: 4 })).toEqual([
			{ role: "predator", dc: 12, skip: 3 }, { role: "prey", dc: 14, skip: 3 }
		]);
		const infiltration = conflict("infiltration");
		infiltration.sides.b.org = { goals: 3, history: 6, image: 2, sites: 5, tools: 1 };
		expect(crisisPrompts(infiltration, "predator", 5, { predator: 6 })).toEqual([
			{ role: "predator", dc: 20, skip: 3 }, { role: "prey", dc: 31, skip: 3 }
		]);
		expect(crisisPrompts(conflict("seduction"), "prey", 2, { predator: 3, prey: 5 })).toEqual([
			{ role: "predator", dc: 30, skip: 2 }, { role: "prey", dc: 24, skip: 2 }
		]);
	});

	it("keeps a DC already under the floor", () => {
		const chase = conflict("chase", { setup: { room: "open" } });
		expect(crisisPrompts(chase, "prey", 4, {})[1].dc).toBe(10);
	});

	it("ends when exactly one fails, and moves the Lead for skips", () => {
		expect(resolveCrisis("interrogation", { predator: "pass", prey: "fail" })).toEqual({ shift: 0, winner: "predator", failed: ["prey"] });
		expect(resolveCrisis("brainwashing", { predator: "fail", prey: "fail" }).winner).toBeNull();
		expect(resolveCrisis("chase", { predator: "fail", prey: "fail" }).winner).toBe("none");
		expect(resolveCrisis("chase", { predator: "skip", prey: "pass" })).toEqual({ shift: 3, winner: null, failed: [] });
		expect(resolveCrisis("seduction", { predator: "pass", prey: "skip" }).shift).toBe(-2);
	});
});

describe("other numbers", () => {
	it("prices software checks (p375)", () => {
		expect(softwareDc(3, 1)).toBe(25);
		expect(softwareDc(3, 3)).toBe(35);
	});

	it("limits publicity (Table 6.13)", () => {
		expect(publicityLimit("littleKnown", "significant")).toBe(7);
		expect(publicityLimit("public", "significant")).toBeNull();
		expect(publicityLimit("feared", "vital")).toBeNull();
	});

	it("profiles from the adjusted Lead (Table 6.15)", () => {
		expect(profileLead({ lead: 4, count: 1, cover: true })).toBe(5);
		expect(profileLead({ lead: 4, count: 5, fakeOut: true })).toBe(4);
		expect(profilingDelay(5)).toEqual({ arrival: "manyHours", dc: 40, delay: { formula: "4d6", times: 1, unit: "hour", before: false } });
		expect(profilingDelay(-1)).toEqual({ arrival: "before", dc: 15, delay: { formula: "1d4", times: 1, unit: "hour", before: true } });
		// The rows Table 6.15 prints: 2d4 × 10 minutes at Lead 3, nothing to roll at the same time (p387; M123).
		expect(profilingDelay(3).delay).toEqual({ formula: "2d4", times: 10, unit: "minute", before: false });
		expect(profilingDelay(1).delay).toBeNull();
		expect(profilingDelay(6).dc).toBeNull();
	});

	it("ends a manhunt at its publicity limit (p384)", () => {
		const hunt = conflict("manhunt", { setup: { authority: "conspiracy", notoriety: "inconsequential", publicity: 3 } });
		expect(conflictWinner(hunt)).toBe("prey");
		expect(conflictWinner({ ...hunt, setup: { ...hunt.setup, publicity: 2 } })).toBeNull();
		expect(conflictWinner({ ...hunt, lead: 0 })).toBe("predator");
	});
});

describe("holdLead", () => {
	it("keeps a Lead where a conflict can still run, 1 to 9 (p365)", () => {
		expect(holdLead(0)).toBe(1);
		expect(holdLead(5)).toBe(5);
		expect(holdLead(12)).toBe(9);
	});
});
