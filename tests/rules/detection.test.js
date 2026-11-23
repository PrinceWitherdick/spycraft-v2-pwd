import { describe, expect, it } from "vitest";
import {
	BARRABLE_CHECKS,
	CHARACTER_DETECTION,
	COVERT_CHECKS,
	detectionAuto,
	detectionGroups,
	detectionTable,
	escapesNotice,
	ITEM_DETECTION,
	modeRow,
	readDetection,
	sizeHideModifier,
	STASH_STEPS,
	stashFinds,
	stashFits,
	stashSizes,
	stationaryMinutes,
	successStreak
} from "../../module/rules/detection.js";
import { LINGERING_BARS, LINGERING_GROUPS, lingeringEffects } from "../../module/rules/check-tags.js";
import { findCheck } from "../../module/rules/checks-table.js";

const rowOf = (table, group, key) => table.groups.find((entry) => entry.key === group).rows.find((entry) => entry.key === key);
const pick = (group, row, count) => ({ group, row, ...(count === undefined ? {} : { count }) });

describe("Table 2.25: Character Detection (p121)", () => {
	it("prints the covert character's and the observer's modifiers", () => {
		expect(rowOf(CHARACTER_DETECTION, "actions", "voice")).toMatchObject({ modifier: -4, error: 1 });
		expect(rowOf(CHARACTER_DETECTION, "actions", "gunNear")).toMatchObject({ modifier: -10, error: 4 });
		expect(rowOf(CHARACTER_DETECTION, "actions", "gunClose")).toMatchObject({ auto: "failure" });
		expect(rowOf(CHARACTER_DETECTION, "movement", "water")).toMatchObject({ modifier: -6, error: 2 });
		expect(rowOf(CHARACTER_DETECTION, "terrain", "obscuring")).toMatchObject({ observerModifier: -6, observerError: 2 });
		expect(rowOf(CHARACTER_DETECTION, "terrain", "barren")).toMatchObject({ modifier: -8, error: 3 });
		expect(rowOf(CHARACTER_DETECTION, "sightline", "wall24")).toMatchObject({ observerModifier: -10, observerError: 4 });
		expect(rowOf(CHARACTER_DETECTION, "sightline", "wallThick")).toMatchObject({ auto: "success" });
		expect(rowOf(CHARACTER_DETECTION, "covertSenses", "blindAndDeaf")).toMatchObject({
			modifier: -6, error: 2, instead: { moving: { modifier: -12, error: 4 } }
		});
		expect(rowOf(CHARACTER_DETECTION, "team", "group")).toMatchObject({ modifier: -4, error: 1 });
	});

	it("works out which checks each side makes", () => {
		expect(modeRow("blend.stealth", "search")).toEqual({ covert: [-4, 1], observer: [0, 0] });
		expect(modeRow("sneak.hide", "notice")).toEqual({ covert: [0, 0], observer: [-4, 1] });
		expect(modeRow("blend.stealth", "notice")).toBeNull();
		expect(modeRow("sneak.hide", "search")).toBeNull();
	});
});

describe("Table 2.43: Action/Item Detection (p162)", () => {
	it("prints its rows", () => {
		expect(rowOf(ITEM_DETECTION, "action", "free")).toMatchObject({ observerModifier: -4, observerError: 1 });
		expect(rowOf(ITEM_DETECTION, "action", "longer")).toMatchObject({ modifier: -10, error: 4 });
		expect(rowOf(ITEM_DETECTION, "sightline", "noSight")).toMatchObject({ observerModifier: -10, observerError: 2 });
		expect(rowOf(ITEM_DETECTION, "distance", "per30")).toMatchObject({ observerModifier: -2, observerError: 0, per: true });
		expect(rowOf(ITEM_DETECTION, "observerSenses", "blind")).toMatchObject({ observerModifier: -6, observerError: 2 });
	});

	it("asks for the action's time only when concealing an action", () => {
		expect(detectionGroups("sleightOfHand.concealAction").map((group) => group.key)).toContain("action");
		expect(detectionGroups("sleightOfHand.stashItemPerson").map((group) => group.key)).not.toContain("action");
		expect(detectionTable("sneak.stashItemScenery")).toBe(ITEM_DETECTION);
		expect(detectionTable("sneak.hide")).toBe(CHARACTER_DETECTION);
		expect(detectionTable("notice.awareness")).toBeNull();
	});

	it("lists the checks each table serves", () => {
		expect(CHARACTER_DETECTION.checks).toEqual(["blend.stealth", "sneak.hide"]);
		expect(ITEM_DETECTION.checks).toEqual(["sleightOfHand.concealAction", "sleightOfHand.stashItemPerson", "sneak.stashItemScenery"]);
	});
});

describe("readDetection", () => {
	it("adds up each side's modifiers", () => {
		const reading = readDetection("blend.stealth", [
			pick("actions", "voice"), pick("actions", "hurled"), pick("terrain", "obscuring"), pick("team", "pair")
		]);
		expect({ modifier: reading.modifier, error: reading.error }).toEqual({ modifier: -10, error: 2 });
		expect(reading.observer).toEqual({ modifier: -6, error: 2 });
		expect(detectionAuto(reading)).toBeNull();
	});

	it("counts a per-unit row as often as asked", () => {
		expect(readDetection("sneak.stashItemScenery", [pick("distance", "per30", 3)]).observer).toEqual({ modifier: -6, error: 0 });
	});

	it("settles some sightings without a check, a gunshot nearby over anything", () => {
		expect(detectionAuto(readDetection("sneak.hide", [pick("sightline", "wallThick")]))).toBe("escape");
		expect(detectionAuto(readDetection("sneak.hide", [pick("sightline", "wallThick"), pick("actions", "gunClose")]))).toBe("detect");
	});

	it("takes the moving row for a blind and deaf character who leaves their square", () => {
		const reading = readDetection("sneak.hide", [pick("covertSenses", "blindAndDeaf")], { moving: true });
		expect({ modifier: reading.modifier, error: reading.error }).toEqual({ modifier: -12, error: 4 });
		expect(readDetection("sneak.hide", [pick("covertSenses", "blindAndDeaf")])).toMatchObject({ modifier: -6, error: 2 });
	});

	it("skips a concealed action's time for a stashed item, and reads nothing for a check that isn't covert", () => {
		expect(readDetection("sneak.stashItemScenery", [pick("action", "longer")]).modifier).toBe(0);
		expect(readDetection("sleightOfHand.concealAction", [pick("action", "longer")]).modifier).toBe(-10);
		expect(readDetection("notice.awareness", [])).toBeNull();
	});
});

describe("hiding (p120–122, p161–163)", () => {
	it("escapes only with a higher result than the observer's", () => {
		expect(escapesNotice(21, 20)).toBe(true);
		expect(escapesNotice(20, 20)).toBe(false);
		expect(escapesNotice(5, 30, "escape")).toBe(true);
		expect(escapesNotice(40, 3, "detect")).toBe(false);
	});

	it("doubles a stationary character's time hidden with each success", () => {
		expect([1, 2, 3, 4].map(stationaryMinutes)).toEqual([1, 2, 4, 8]);
		expect(stationaryMinutes(0)).toBe(0);
	});

	it("counts only the successes in a row at the end of the scene's checks", () => {
		expect(successStreak([])).toBe(0);
		expect(successStreak(["failure", "failure", "failure"])).toBe(0);
		expect(successStreak(["failure", "error", "criticalFailure", "success"])).toBe(1);
		expect(successStreak(["success", "failure", "threat", "success"])).toBe(2);
		expect(successStreak(["success", "criticalSuccess", "success"])).toBe(3);
	});

	it("applies Table 5.13's hiding modifiers", () => {
		expect(sizeHideModifier("S")).toBe(4);
		expect(sizeHideModifier("L")).toBe(-4);
		expect(sizeHideModifier()).toBe(0);
	});

	it("keeps a threat or an error on the next checks until it's undone, and bars them after a critical failure", () => {
		const stealth = LINGERING_GROUPS.stealth;
		expect(stealth.checks).toEqual(BARRABLE_CHECKS);
		expect(lingeringEffects(stealth, ["threat"])).toMatchObject({ cap: 5, error: -1, from: ["threat"] });
		expect(lingeringEffects(stealth, ["threat", "success"]).from).toEqual(["threat"]);
		expect(lingeringEffects(stealth, ["threat", "failure"]).from).toEqual([]);
		expect(lingeringEffects(stealth, ["error"])).toMatchObject({ modifier: -4, error: 1 });
		expect(lingeringEffects(stealth, ["error", "success"]).from).toEqual([]);
		// Until the character is out of everyone's sight and hearing, which the player says.
		expect(LINGERING_BARS.stealth).toMatchObject({ scope: "all", period: "scene", confirm: "outOfSight" });
	});

	it("names real Table 2.9 checks", () => {
		for (const key of Object.keys(COVERT_CHECKS)) {
			const [skill, check] = key.split(".");
			expect(findCheck(skill, check), key).toBeTruthy();
		}
	});
});

describe("checks whose slips follow the character (p122, p163)", () => {
	it("are Stealth and Hide", () => {
		expect(BARRABLE_CHECKS).toEqual(["blend.stealth", "sneak.hide"]);
	});
});

describe("finding stashed items (stashFinds, p162)", () => {
	it("compares one result with each item, lowest first; an item escapes only by beating it", () => {
		const items = [{ name: "gun", result: 18 }, { name: "pick", result: 9 }, { name: "card", result: 14 }];
		const { found, missed } = stashFinds(items, 14);
		expect(found.map((item) => item.name)).toEqual(["pick", "card"]);
		expect(missed.map((item) => item.name)).toEqual(["gun"]);
	});
});

describe("what Size of item a stash or Conceal Action takes (p161–162; M141)", () => {
	it("stashes on a person only what's at least 1 Size smaller than them", () => {
		expect(STASH_STEPS["sleightOfHand.stashItemPerson"]).toBe(1);
		expect(stashFits("S", "M", 1)).toBe(true);
		expect(stashFits("M", "M", 1)).toBe(false);
		expect(stashFits("M", "L", 1)).toBe(true);
	});

	it("conceals an action with an item only 2 Sizes smaller than the one acting", () => {
		expect(STASH_STEPS["sleightOfHand.concealAction"]).toBe(2);
		expect(stashFits("T", "M", 2)).toBe(true);
		expect(stashFits("S", "M", 2)).toBe(false);
		expect(stashSizes("M", 2)).toEqual(["N", "F", "D", "T"]);
		expect(stashFits("X", "M", 1)).toBe(false);
	});
});
