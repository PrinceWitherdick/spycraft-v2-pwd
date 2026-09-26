import { describe, expect, it } from "vitest";
import { CATEGORY_LETTERS, SKILLS } from "../../module/config.js";
import { findCheck } from "../../module/rules/checks-table.js";
import {
	GOALS,
	IMAGE_FACETS,
	IMAGE_LEVELS,
	RATINGS,
	SITES,
	TURNING_POINTS,
	agencyPool,
	deriveOrganization,
	economyOutcome,
	expansionCheck,
	goalDice,
	goalDiceGrant,
	goalServes,
	highestRatings,
	holdTools,
	imageCheck,
	imageSpent,
	marketValue,
	memberPicks,
	pickChanges,
	raiseRating,
	raiseRatings,
	requestSites,
	returnGoalDice,
	siteDeliveryTime,
	spinOff,
	takeGoalDice,
	toolLimit,
	toolsDistributed,
	toolsSpent,
	turningPointBonus
} from "../../module/rules/organizations.js";

/** The first sample Agency on p396, as the sheet stores it. */
const CELL = {
	ratings: { goals: 2, history: 4, image: 5, sites: 2, tools: 5 },
	goals: [{ key: "counter" }, { key: "reconstruction" }],
	turningPoints: [{ key: "betrayal" }, { key: "darkDays" }, { key: "enemies" }, { key: "greatLeader" }],
	image: { goals: "recorded", methods: "secretive", leaders: "secretive", members: "mysterious", sites: "secretive" },
	sites: [{ key: "classroom" }, { key: "hospital" }],
	tools: { E: 3, G: 3, R: 4, S: 4, T: 4, V: 2, W: 4 }
};

/** A check key as "skill.check" names a real Table 2.9 row. */
const realCheck = (key) => {
	const [skill, check] = key.split(".");
	return Boolean(SKILLS[skill]) && (!check || Boolean(findCheck(skill, check)));
};

describe("Tables 6.18 and 6.19 (p391–393)", () => {
	it("list 20 goals and 20 turning points", () => {
		expect(Object.keys(GOALS)).toHaveLength(20);
		expect(Object.keys(TURNING_POINTS)).toHaveLength(20);
	});

	it("name only real checks", () => {
		for (const [key, check] of Object.entries(TURNING_POINTS)) if (check) expect(realCheck(check), key).toBe(true);
		for (const [key, goal] of Object.entries(GOALS)) for (const check of goal.checks ?? []) expect(realCheck(check), key).toBe(true);
	});

	it("reads Enemies' Slander as the Manipulate check (p140)", () => {
		expect(TURNING_POINTS.enemies).toBe("manipulate.slander");
	});

	it("gives members +2 per die boosting a supported check", () => {
		expect(turningPointBonus(CELL.turningPoints, "senseMotive", "detectLie")).toBe(2);
		expect(turningPointBonus(CELL.turningPoints, "tactics", "rally")).toBe(2);
		expect(turningPointBonus(CELL.turningPoints, "tactics", "ambush")).toBe(0);
		expect(turningPointBonus(CELL.turningPoints, "senseMotive", null)).toBe(0);
	});

	it("reads a Triumphant turning point's chosen check, and doesn't stack two", () => {
		const points = [{ key: "triumphant", check: "notice.awareness" }, { key: "triumphant", check: "notice.awareness" }];
		expect(turningPointBonus(points, "notice", "awareness")).toBe(2);
		expect(turningPointBonus([{ key: "triumphant" }], "notice", "awareness")).toBe(0);
	});

	it("grants 2 dice per goal, up to the Goals Rating", () => {
		expect(goalDice(CELL.goals, 2)).toBe(4);
		expect(goalDice(CELL.goals, 1)).toBe(2);
		expect(goalDice([], 5)).toBe(0);
	});

	it("keeps granted dice by goal", () => {
		expect(goalDiceGrant(CELL.goals, 2)).toEqual([{ goal: "counter", count: 2 }, { goal: "reconstruction", count: 2 }]);
		expect(goalDiceGrant(CELL.goals, 1)).toEqual([{ goal: "counter", count: 2 }]);
		expect(goalDiceGrant([{ key: "greed" }, { key: "greed" }], 2)).toEqual([{ goal: "greed", count: 4 }]);
	});

	it("says what each goal's dice pay for", () => {
		for (const goal of Object.values(GOALS)) expect(["event", "check", "opposed", "critical", "defense"]).toContain(goal.use);
		for (const goal of Object.values(GOALS)) expect(Boolean(goal.checks), goal.activity).toBe(goal.use === "check");
		expect(goalServes("greed", { use: "boost", skill: "streetwise", check: "bribe" })).toBe(true);
		expect(goalServes("greed", { use: "boost", skill: "streetwise", check: "blackMarket" })).toBe(false);
		expect(goalServes("takeover", { use: "boost", skill: "intimidate", check: "domination" })).toBe(true);
		expect(goalServes("takeover", { use: "boost", skill: null })).toBe(false);
		expect(goalServes("megalomania", { use: "boost", skill: "bluff", check: "deception", opposed: true })).toBe(true);
		expect(goalServes("megalomania", { use: "boost", skill: "bluff", check: "deception" })).toBe(false);
		expect(goalServes("enlightenedEvolution", { use: "threat" })).toBe(true);
		expect(goalServes("enlightenedEvolution", { use: "boost", skill: "impress", check: "persuasion" })).toBe(false);
		expect(goalServes("stability", { use: "defense" })).toBe(true);
		expect(goalServes("anarchy", { use: "event" })).toBe(true);
		expect(goalServes("anarchy", { use: "boost", skill: "impress", check: "persuasion" })).toBe(false);
		expect(goalServes("nothing", { use: "event" })).toBe(false);
	});

	it("spends and returns goal dice from one goal's stack", () => {
		const held = [{ goal: "greed", count: 2 }, { goal: "secrecy", count: 2 }];
		expect(takeGoalDice(held, "greed", 1)).toEqual([{ goal: "greed", count: 1 }, { goal: "secrecy", count: 2 }]);
		expect(takeGoalDice(held, "greed", 2)).toEqual([{ goal: "secrecy", count: 2 }]);
		expect(takeGoalDice(held, "greed", 3)).toBeNull();
		expect(takeGoalDice(held, "takeover", 1)).toBeNull();
		expect(held).toEqual([{ goal: "greed", count: 2 }, { goal: "secrecy", count: 2 }]);
		expect(returnGoalDice([{ goal: "secrecy", count: 2 }], "greed", 2)).toEqual([{ goal: "secrecy", count: 2 }, { goal: "greed", count: 2 }]);
		expect(returnGoalDice(held, "greed", 1)[0]).toEqual({ goal: "greed", count: 3 });
	});
});

describe("Table 6.20 (p395)", () => {
	it("costs what the sample Agencies spend", () => {
		expect(imageSpent(CELL.image)).toBe(5);
		expect(imageSpent({ goals: "renowned", methods: "prominent", leaders: "mysterious", members: "secretive", sites: "secretive" })).toBe(7);
		expect(imageSpent({ goals: "mysterious", methods: "secretive", leaders: "mysterious", members: "mysterious", sites: "mysterious" })).toBe(9);
		expect(imageSpent({})).toBe(0);
	});

	it("is symmetrical about On Record", () => {
		const levels = Object.keys(IMAGE_LEVELS);
		expect(levels).toEqual(["renowned", "prominent", "recorded", "secretive", "mysterious"]);
		for (let index = 0; index < 2; index++) {
			const known = IMAGE_LEVELS[levels[index]];
			const hidden = IMAGE_LEVELS[levels[4 - index]];
			expect(known.cost).toBe(hidden.cost);
			expect(known.canvass).toEqual(hidden.research);
		}
	});

	it("changes Canvass Area and Research checks aimed at a facet", () => {
		expect(imageCheck(CELL.image, "members", "research")).toEqual({ dc: 25, error: 4 });
		expect(imageCheck(CELL.image, "members", "canvassArea")).toEqual({ dc: 0, error: 0 });
		expect(imageCheck(CELL.image, "goals", "canvassArea")).toEqual({ dc: 10, error: 0 });
		expect(imageCheck({ leaders: "renowned" }, "leaders", "canvassArea")).toEqual({ dc: 25, error: 4 });
		expect(imageCheck(CELL.image, "goals", "detectSearch")).toBeNull();
		expect(imageCheck(CELL.image, "nothing", "research")).toBeNull();
	});

	it("gives leaders and members their bonus picks", () => {
		expect(memberPicks(CELL.image, true)).toEqual({ coverIdentity: 3, legalImmunity: 0 });
		expect(memberPicks(CELL.image)).toEqual({ coverIdentity: 5, legalImmunity: 0 });
		expect(memberPicks({ leaders: "renowned", members: "prominent" }, true)).toEqual({ coverIdentity: 0, legalImmunity: 7 });
		expect(memberPicks({ leaders: "renowned", members: "prominent" })).toEqual({ coverIdentity: 0, legalImmunity: 2 });
	});

	it("covers every facet", () => {
		expect(IMAGE_FACETS).toEqual(["goals", "methods", "leaders", "members", "sites"]);
	});
});

describe("bonus pick items (p394)", () => {
	const cover = { id: "c1", organization: "org", pick: "coverIdentity", rating: 3 };

	it("makes the picks a new member is given", () => {
		expect(pickChanges([], "org", { coverIdentity: 5, legalImmunity: 0 })).toEqual({ create: [{ pick: "coverIdentity", rating: 5 }], update: [], remove: [] });
		expect(pickChanges([], "org", { coverIdentity: 0, legalImmunity: 0 })).toEqual({ create: [], update: [], remove: [] });
	});

	it("follows the table's Power Rating, and leaves one that's right alone", () => {
		expect(pickChanges([cover], "org", { coverIdentity: 3, legalImmunity: 0 })).toEqual({ create: [], update: [], remove: [] });
		expect(pickChanges([cover], "org", { coverIdentity: 7, legalImmunity: 0 })).toEqual({ create: [], update: [{ id: "c1", rating: 7 }], remove: [] });
		expect(pickChanges([cover], "org", { coverIdentity: 0, legalImmunity: 3 })).toEqual({
			create: [{ pick: "legalImmunity", rating: 3 }], update: [], remove: ["c1"]
		});
	});

	it("takes them away from a member who leaves or moves", () => {
		expect(pickChanges([cover], null, null)).toEqual({ create: [], update: [], remove: ["c1"] });
		expect(pickChanges([cover], "other", { coverIdentity: 3, legalImmunity: 0 })).toEqual({
			create: [{ pick: "coverIdentity", rating: 3 }], update: [], remove: ["c1"]
		});
	});

	it("drops a second copy", () => {
		expect(pickChanges([cover, { ...cover, id: "c2" }], "org", { coverIdentity: 3, legalImmunity: 0 }).remove).toEqual(["c2"]);
	});
});

describe("Table 6.21 (p395)", () => {
	it("lists 20 Sites, each in real gear categories", () => {
		expect(Object.keys(SITES)).toHaveLength(20);
		for (const categories of Object.values(SITES)) for (const letter of categories) expect(CATEGORY_LETTERS).toContain(letter);
		expect(SITES.militaryDepot).toEqual(["W", "V"]);
	});

	it("helps Requests in the Site's categories while it's operational", () => {
		expect(requestSites(CELL.sites, "R").map((site) => site.key)).toEqual(["classroom", "hospital"]);
		expect(requestSites(CELL.sites, "W")).toEqual([]);
		expect(requestSites([{ key: "hospital", operational: false }], "R")).toEqual([]);
	});

	it("halves the delivery time, rounding up", () => {
		expect(siteDeliveryTime(7)).toBe(4);
		expect(siteDeliveryTime(1)).toBe(1);
	});
});

describe("Tools (p396)", () => {
	it("raises 2 categories per point", () => {
		expect(toolsSpent(CELL.tools)).toBe(10);
		expect(toolsSpent({ E: 5, G: 5, R: 5, S: 4, T: 5, V: 5, W: 5 })).toBe(20);
	});

	it("limits a member's Caliber by category", () => {
		expect(toolLimit(CELL.tools, "V")).toBe(2);
		expect(toolLimit(CELL.tools, "R")).toBe(4);
		expect(toolLimit({}, "R")).toBe(2);
		expect(toolLimit(null, "R")).toBe(5);
	});

	it("are fixed once all distributed", () => {
		expect(toolsDistributed(CELL.tools, 5)).toBe(true);
		expect(toolsDistributed(CELL.tools, 6)).toBe(false);
		expect(toolsDistributed({ E: 2 }, 0)).toBe(false);
	});

	it("hold a distributed Caliber, though a new point can raise one", () => {
		expect(holdTools({ ...CELL.tools, R: 2, V: 3 }, CELL.tools)).toEqual({ ...CELL.tools, V: 3 });
		expect(holdTools({ ...CELL.tools, R: 2 }, null)).toEqual({ ...CELL.tools, R: 2 });
	});
});

describe("Table 6.22 (p396)", () => {
	it("describes the Agency by its total", () => {
		expect(agencyPool(10)).toBeNull();
		expect(agencyPool(18)).toBe("selfStarter");
		expect(agencyPool(25)).toBe("minorPower");
		expect(agencyPool(35)).toBe("majorPower");
		expect(agencyPool(43)).toBe("global");
	});
});

describe("the Economy check (p152)", () => {
	it("values an organization at $20,000 per Rating", () => {
		expect(marketValue({ goals: 1, history: 3, image: 2, sites: 2, tools: 1 })).toBe(180000);
	});

	it("reads Table 2.39", () => {
		expect(expansionCheck({ ratings: null })).toEqual({ dc: 15, modifier: 0, error: 0, cost: 100000 });
		expect(expansionCheck({ ratings: { goals: 1, history: 1, image: 1, sites: 1, tools: 1 } })).toMatchObject({ dc: 20, error: 1 });
		expect(expansionCheck({ ratings: CELL.ratings, investment: 50000 })).toEqual({ dc: 30, modifier: 6, error: 2, cost: 150000 });
		expect(expansionCheck({ ratings: { goals: 10, history: 10, image: 10, sites: 10, tools: 10 }, investment: 100000 }))
			.toEqual({ dc: 50, modifier: 10, error: 4, cost: 200000 });
	});

	it("puts the values the brackets skip in the next one up", () => {
		// 13 Ratings are worth $260,000, between the first two brackets.
		expect(expansionCheck({ ratings: { goals: 3, history: 3, image: 3, sites: 2, tools: 2 } }).dc).toBe(30);
		// 38 are worth $760,000.
		expect(expansionCheck({ ratings: { goals: 8, history: 8, image: 8, sites: 7, tools: 7 } }).dc).toBe(50);
	});

	it("ignores an investment the table doesn't list", () => {
		expect(expansionCheck({ ratings: null, investment: 30000 })).toMatchObject({ modifier: 0, cost: 100000 });
	});

	it("raises a Rating up to 10", () => {
		expect(raiseRating(CELL.ratings, "tools")).toEqual({ ...CELL.ratings, tools: 6 });
		expect(raiseRating({ ...CELL.ratings, tools: 10 }, "tools")).toBeNull();
		expect(raiseRating(CELL.ratings, "money")).toBeNull();
	});

	it("raises two different Ratings on a critical success", () => {
		expect(raiseRatings(CELL.ratings, ["goals", "sites"])).toEqual({ ...CELL.ratings, goals: 3, sites: 3 });
		expect(raiseRatings(CELL.ratings, ["goals", "goals"])).toBeNull();
		expect(raiseRatings({ ...CELL.ratings, goals: 10 }, ["goals"])).toBeNull();
	});

	it("finds the highest Ratings a critical failure may cost", () => {
		expect(highestRatings(CELL.ratings)).toEqual(["image", "tools"]);
		expect(highestRatings({ goals: 0, history: 0, image: 0, sites: 0, tools: 0 })).toEqual([]);
	});

	it("applies each result to the Ratings and the money", () => {
		const cost = 150000;
		expect(economyOutcome({ success: true, cost })).toEqual({ result: "success", found: false, raises: 1, lower: false, spent: 150000, recovered: 0 });
		expect(economyOutcome({ success: true, threat: true, cost })).toMatchObject({ result: "threat", raises: 1, spent: 75000, recovered: 75000 });
		expect(economyOutcome({ success: true, threat: true, critical: true, cost })).toMatchObject({ result: "critical", raises: 2, spent: 150000 });
		expect(economyOutcome({ success: false, cost })).toMatchObject({ result: "failure", raises: 0, spent: 75000, recovered: 75000 });
		expect(economyOutcome({ success: false, error: true, cost: 125000 })).toMatchObject({ result: "error", spent: 93750, recovered: 31250 });
		expect(economyOutcome({ success: false, criticalFailure: true, cost })).toMatchObject({ result: "criticalFailure", lower: true, spent: 150000, recovered: 0 });
	});

	it("founds an organization rather than raising a Rating", () => {
		expect(economyOutcome({ success: true, cost: 100000, founding: true })).toMatchObject({ found: true, raises: 0 });
		expect(economyOutcome({ success: true, critical: true, cost: 100000, founding: true })).toMatchObject({ found: true, raises: 2 });
		expect(economyOutcome({ success: false, criticalFailure: true, cost: 100000, founding: true })).toMatchObject({ found: false, lower: false });
	});

	it("spins off a subsidiary once every Rating is 5", () => {
		expect(spinOff(CELL.ratings)).toBeNull();
		expect(spinOff({ goals: 5, history: 7, image: 5, sites: 6, tools: 9 })).toEqual({
			parent: { goals: 3, history: 5, image: 3, sites: 4, tools: 7 },
			child: Object.fromEntries(RATINGS.map((key) => [key, 1]))
		});
	});
});

describe("deriveOrganization", () => {
	it("finds nothing wrong with a sample Agency", () => {
		const derived = deriveOrganization(CELL);
		expect(derived).toMatchObject({
			total: 18, marketValue: 360000, agencyPool: "selfStarter", imageSpent: 5, toolsSpent: 10, toolsAllowed: 10, goalDice: 4,
			canSpinOff: false
		});
		expect(derived.warnings).toEqual([]);
	});

	it("warns when the choices outrun the Ratings", () => {
		const derived = deriveOrganization({
			...CELL,
			ratings: { goals: 1, history: 3, image: 4, sites: 1, tools: 4 },
			goals: [{ key: "greed" }, { key: "greed" }],
			turningPoints: [...CELL.turningPoints, { key: "triumphant" }]
		});
		expect(derived.warnings.map((entry) => entry.key.split(".").at(-1))).toEqual([
			"goals", "goalTwice", "history", "triumphantCheck", "image", "sites", "tools"
		]);
	});
});
