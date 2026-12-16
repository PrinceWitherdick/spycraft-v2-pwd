import { describe, expect, it } from "vitest";
import {
	DAY, HOUR, MINUTE, REQUIREMENT_STATS, SOFTWARE, STRATEGIES, findStrategy, strategiesFor
} from "../../module/rules/conflict-strategies.js";

/** Every term in a row's requirements, with `any` groups opened up. */
const terms = (row) => row.requires.flatMap((term) => (term.any ? term.any : [term]));
const named = (rows) => rows.map((row) => row.key).sort();

describe("conflict-strategies constants", () => {
	it("counts seconds for round lengths", () => {
		expect(MINUTE).toBe(60);
		expect(HOUR).toBe(3600);
		expect(DAY).toBe(86400);
	});

	it("lists the software and stats a requirement may name, frozen", () => {
		expect(SOFTWARE).toEqual(["trace", "probe"]);
		expect(REQUIREMENT_STATS).toContain("approachSave");
		expect(new Set(REQUIREMENT_STATS).size).toBe(REQUIREMENT_STATS.length);
		expect(Object.isFrozen(SOFTWARE)).toBe(true);
		expect(Object.isFrozen(REQUIREMENT_STATS)).toBe(true);
	});

	it("names every stat and software some row uses, and no unused ones", () => {
		const stats = new Set(STRATEGIES.flatMap(terms).filter((term) => term.stat).map((term) => term.stat));
		expect([...stats].sort()).toEqual([...REQUIREMENT_STATS].sort());
		const software = new Set(STRATEGIES.flatMap(terms).filter((term) => term.software).map((term) => term.software));
		expect([...software].sort()).toEqual([...SOFTWARE].sort());
	});
});

describe("STRATEGIES rows", () => {
	it("freezes the table and every row, and defaults requires to none", () => {
		expect(Object.isFrozen(STRATEGIES)).toBe(true);
		for (const row of STRATEGIES) expect(Object.isFrozen(row)).toBe(true);
		expect(findStrategy("chase", "buyTime").requires).toEqual([]);
		expect(findStrategy("chase", "buyTime")).toEqual({
			key: "buyTime", conflict: "chase", side: "general", modifier: -4, advantages: ["pause"], requires: [], page: 480
		});
	});

	it("keeps modifiers between -12 and +2", () => {
		for (const row of STRATEGIES) {
			expect(row.modifier).toBeGreaterThanOrEqual(-12);
			expect(row.modifier).toBeLessThanOrEqual(2);
		}
	});

	it("costs -12 for every Strategy that can win the conflict outright", () => {
		const victory = STRATEGIES.filter((row) => Array.isArray(row.advantages) && row.advantages.includes("victory"));
		expect(victory.length).toBe(11);
		for (const row of victory) expect(row.modifier, `${row.conflict}.${row.key}`).toBe(-12);
		// Only "We're Done Here" offers Victory to either side of an interrogation.
		expect(victory.filter((row) => row.side === "general").map((row) => row.key)).toEqual(["wereDoneHere"]);
	});

	it("gives a class ability's Strategy any Advantage at no penalty, needing that ability", () => {
		const open = STRATEGIES.filter((row) => row.advantages === "any");
		expect(named(open)).toEqual(["baldFacedLie", "beforeIKillYou", "masterCracker", "takeHim", "thatsImpossible"]);
		for (const row of open) {
			expect(row.modifier).toBe(0);
			expect(row.requires.some((term) => Array.isArray(term.ability) && term.ability.length > 0)).toBe(true);
		}
		expect(findStrategy("infiltration", "beforeIKillYou").requires).toEqual([
			{ ability: ["big brother", "global search"], uses: { "big brother": "bigBrother", "global search": "globalSearch" } }
		]);
		// Each spends a use of its ability's rule (p481–489; M108), and Insane Stunt and The Getaway open That's
		// Impossible! too, the Getaway as Prey alone (p83, p85).
		for (const row of open) expect(row.requires.every((term) => !term.ability || term.ability.every((key) => term.uses[key]))).toBe(true);
		expect(findStrategy("chase", "thatsImpossible").requires).toEqual([{
			ability: ["that's impossible", "insane stunt", "the getaway"],
			uses: { "that's impossible": "thatsImpossible", "insane stunt": "insaneStunt", "the getaway": "getaway" },
			onlyAs: { "the getaway": "prey" },
			onlyIn: { "insane stunt": ["foot", "personal"] },
			spendOn: { "insane stunt": "choice", "the getaway": "choice" }
		}]);
		// Only ability Strategies need an ability.
		for (const row of STRATEGIES.filter((entry) => entry.advantages !== "any")) {
			expect(terms(row).some((term) => term.ability)).toBe(false);
		}
	});

	it("never changes a chase's own Maneuver check", () => {
		for (const row of strategiesFor("chase")) expect(row.skill).toBeUndefined();
	});

	it("gives chase Strategies a lead window inside 1-9 and vehicle stat minimums", () => {
		expect(findStrategy("chase", "clip").requires).toEqual([{ lead: [1, 2] }]);
		expect(findStrategy("chase", "partingShot").requires).toEqual([{ lead: [8, 9] }]);
		expect(findStrategy("chase", "stunt").requires).toEqual([
			{ feat: "Daredevil" }, { any: [{ stat: "acceleration", min: 6 }, { stat: "turning", min: 6 }] }
		]);
		expect(findStrategy("chase", "redline")).toMatchObject({ side: "predator", modifier: 2, advantages: ["lead"] });
		expect(findStrategy("chase", "outfox")).toMatchObject({ side: "prey", modifier: 2, requires: [{ stat: "turning", min: 6 }] });
	});

	it("requires high approach for the forceful infiltration Strategies", () => {
		const high = strategiesFor("infiltration").filter((row) => row.requires.some((term) => term.approach === "high"));
		expect(named(high)).toEqual(["breakIn", "riskyDeclaration", "runOfTheHouse"]);
		expect(findStrategy("infiltration", "breakIn").requires).toEqual([{ approach: "high" }, { lead: [1, 3] }]);
	});

	it("needs the right software for the hacking Strategies that use it", () => {
		expect(findStrategy("hacking", "phonePhreak").requires).toEqual([{ software: "trace" }]);
		expect(findStrategy("hacking", "shallWePlayAGame").requires).toEqual([{ stat: "computer", min: 3 }, { software: "probe" }]);
		expect(findStrategy("hacking", "socialEngineering")).toMatchObject({ skill: ["bureaucracy", "cha"], requires: [{ software: "probe" }] });
	});
});

describe("round lengths (Tables 6.12 and 6.17)", () => {
	it("times interrogation Strategies the Predator may pick, and not the Prey's", () => {
		const times = Object.fromEntries(strategiesFor("interrogation").map((row) => [row.key, row.time]));
		expect(times).toEqual({
			headFake: 30 * MINUTE, momentOfCrisis: 5 * MINUTE, waitingGame: HOUR, wereDoneHere: 15 * MINUTE,
			badCop: 15 * MINUTE, goad: HOUR, goodCop: 30 * MINUTE, worseCop: 5 * MINUTE,
			theFifth: undefined, imNoRat: undefined, nothingToSay: undefined, storyTime: undefined
		});
	});

	it("times seduction Strategies the Predator may pick, and not the Prey's", () => {
		const times = Object.fromEntries(strategiesFor("seduction").filter((row) => row.side !== "prey").map((row) => [row.key, row.time]));
		expect(times).toEqual({
			callMe: DAY, loveIsBlind: HOUR, showOfGoodFaith: 10 * MINUTE, compromisingPosition: DAY, extraIncentive: 10 * MINUTE,
			hardSell: MINUTE, sealTheDeal: HOUR, weHadSomeGoodTimes: 4 * HOUR, wineAndDine: 2 * HOUR
		});
		for (const row of strategiesFor("seduction").filter((entry) => entry.side === "prey")) expect(row.time).toBeUndefined();
	});

	it("sets a round's length only in interrogations and seductions", () => {
		for (const row of STRATEGIES.filter((entry) => !["interrogation", "seduction"].includes(entry.conflict))) {
			expect(row.time).toBeUndefined();
		}
	});

	it("adds a favor's own time exactly for the seduction Strategies that offer a favor", () => {
		const favor = STRATEGIES.filter((row) => Array.isArray(row.advantages) && row.advantages.includes("favor"));
		const timed = STRATEGIES.filter((row) => row.favorTime);
		expect(named(timed)).toEqual(named(favor));
		expect(named(timed)).toEqual(["hardSell", "itsNotYouItsMe", "showOfGoodFaith", "tellMeMore", "weHadSomeGoodTimes"]);
		for (const row of timed) expect(row.conflict).toBe("seduction");
	});
});

describe("manhunt publicity (Table 6.16)", () => {
	it("raises publicity by 1 for the loud Strategies and lowers it by 1 for Random Acts", () => {
		const loud = STRATEGIES.filter((row) => row.publicity === 1);
		expect(named(loud)).toEqual([
			"allPointsBulletin", "checkpoints", "disgrace", "intenseScrutiny", "legwork", "mediaBlitz", "theUsualSuspects"
		]);
		const quiet = STRATEGIES.filter((row) => row.publicity === -1);
		expect(named(quiet)).toEqual(["randomActs"]);
		for (const row of STRATEGIES.filter((entry) => entry.publicity !== undefined)) expect(row.conflict).toBe("manhunt");
	});

	it("measures manhunt resources by Spending Cash or Tools, whichever is better", () => {
		const resourced = strategiesFor("manhunt").filter((row) => terms(row).some((term) => term.stat));
		for (const row of resourced) {
			const group = row.requires.find((term) => term.any);
			expect(group.any.map((term) => term.stat)).toEqual(["spendingCash", "tools"]);
			expect(group.any[0].min).toBe(group.any[1].min);
		}
	});
});

describe("strategiesFor", () => {
	it("returns a conflict's rows in table order", () => {
		const chase = strategiesFor("chase");
		expect(chase[0].key).toBe("buyTime");
		expect(chase.at(-1).key).toBe("outfox");
		expect(chase.every((row) => row.conflict === "chase")).toBe(true);
	});

	it("lists general, then Predator, then Prey Strategies", () => {
		const rank = { general: 0, predator: 1, prey: 2 };
		for (const conflict of new Set(STRATEGIES.map((row) => row.conflict))) {
			const order = strategiesFor(conflict).map((row) => rank[row.side]);
			expect(order).toEqual([...order].sort((a, b) => a - b));
		}
	});

	it("returns nothing for an unknown or missing conflict", () => {
		expect(strategiesFor("duel")).toEqual([]);
		expect(strategiesFor(undefined)).toEqual([]);
	});
});

describe("findStrategy", () => {
	it("tells apart a key two conflicts share (Set Up)", () => {
		const chase = findStrategy("chase", "setUp");
		const manhunt = findStrategy("manhunt", "setUp");
		expect(chase).toMatchObject({ conflict: "chase", advantages: ["stress", "twist"], requires: [], page: 480 });
		expect(manhunt).toMatchObject({ conflict: "manhunt", advantages: ["twist"], requires: [{ lead: [5, 9] }], page: 488 });
	});

	it("returns null for an unknown key, an unknown conflict or a key from another conflict", () => {
		expect(findStrategy("chase", "nope")).toBeNull();
		expect(findStrategy("duel", "buyTime")).toBeNull();
		expect(findStrategy("hacking", "buyTime")).toBeNull();
		expect(findStrategy()).toBeNull();
	});
});
