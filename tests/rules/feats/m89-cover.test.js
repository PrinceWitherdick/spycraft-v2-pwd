/**
 * M89: cover that's better than it looks. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { COVER, coverDefense } from "../../../module/rules/combat.js";
import { HOME_TURF_MARK, HUNKER_MARK, hunkerHolds, raisedCover, sideCoverKinds, stackedCover } from "../../../module/rules/cover-feats.js";
import { likelyWhen, matchWhen } from "../../../module/rules/feat-conditions.js";
import { heldAbilities, ruleEffects, sourceRules, splitRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { effectsOf, rulesOf, total } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/", import.meta.url));
const read = (pack) => readdirSync(`${DIR}${pack}`).map((file) => JSON.parse(readFileSync(`${DIR}${pack}/${file}`, "utf8")));
const SOLDIER = read("classes").find((doc) => doc.name === "Soldier");

/** The Soldier's abilities as rule sources at a class level. */
function soldierRules(level) {
	const cls = { id: "c", name: "Soldier", level, table: SOLDIER.system.table, abilities: abilityLevels(SOLDIER.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: SOLDIER.system.abilities }, legacy: legacyAbilities([cls]), picks: {} }),
		{ startingDice: 3, classLevel: level, mod: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 } });
}

const notes = (rules) => rules.filter((rule) => rule.kind === "note").map((rule) => rule.text);
const problems = (rules) => rules.flatMap((rule) => ruleProblems(rule, { options: [rule.option].filter(Boolean) }));
const TURF_SKILLS = ["investigation", "notice", "search", "sneak", "streetwise", "survival"];

describe("M89 stacking cover: personal and scenery cover add up (p347)", () => {
	it("splits a side's cover into personal and scenery, within reach", () => {
		const entries = [
			{ steps: 1, feet: 0, ignores: true },
			{ steps: 1, within: 10, feet: 5, scenery: true },
			{ steps: 2, within: 15, feet: 20, scenery: true }
		];
		expect(sideCoverKinds(entries)).toEqual({ personal: 1, scenery: 1 });
		expect(sideCoverKinds([])).toEqual({ personal: 0, scenery: 0 });
		expect(sideCoverKinds([{ steps: 9, feet: 0, scenery: true }])).toEqual({ personal: 0, scenery: 4 });
	});

	it("adds the best personal cover to the best scenery cover, at most total", () => {
		// The book's example: a hostage (½) behind a short wall (¼) is ¾ cover.
		expect(stackedCover({ hostage: 2, walls: 1 }).steps).toBe(3);
		// Portable Cover's ¼ is scenery cover: it adds to a hostage, but not to a wall as good or better.
		expect(stackedCover({ hostage: 2, sideScenery: 1 }).steps).toBe(3);
		expect(stackedCover({ walls: 2, sideScenery: 1 }).steps).toBe(2);
		// Horde Basics' cover is personal: it doesn't add to a hostage.
		expect(stackedCover({ hostage: 2, sidePersonal: 1 }).steps).toBe(2);
		expect(stackedCover({ hostage: 2, walls: 3 }).steps).toBe(4);
		expect(stackedCover({ sidePersonal: 2, aboard: 2 })).toEqual({ personal: 2, scenery: 2, steps: 4 });
		expect(stackedCover().steps).toBe(0);
	});
});

describe("M89 Aquatic Training and Home Turf: cover of ¼ to ¾ is ¼ better (p208–209)", () => {
	it("raises ¼ to ¾ cover a quarter, never none or total", () => {
		expect([0, 1, 2, 3, 4].map((steps) => raisedCover(steps, 1))).toEqual([0, 2, 3, 4, 4]);
		expect([0, 1, 2, 3, 4].map((steps) => raisedCover(steps, 0))).toEqual([0, 1, 2, 3, 4]);
		// Both feats at once: each takes cover still at ¾ or less up a quarter.
		expect(raisedCover(2, 2)).toBe(4);
		expect(raisedCover(3, 2)).toBe(4);
		// ¾ made total gives total cover's +8 Defense.
		expect(coverDefense(raisedCover(3, 1))).toBe(COVER[4].defense);
	});

	/** How many rises a character's cover rules give, ticking the boxes named, and the boxes asked (likely or not). */
	const rises = (rules, context, ticked = []) => {
		const read = ruleEffects(rules, "cover", context, { ticked: new Set(ticked) });
		return { rises: read.effects.coverRise ?? 0, asked: read.offered.map((entry) => Boolean(entry.likely)), refs: read.offered.map((entry) => entry.ref) };
	};

	it("Aquatic Training's rise is likely in aquatic terrain, asked when the map can't tell, and never underwater", () => {
		const aquatic = rulesOf(["aquatic-training"]);
		// Likely, so its box starts ticked; the map can't tell the cover comes from the water, so it's still asked.
		expect(rises(aquatic, { terrain: "aquatic", statuses: [] })).toMatchObject({ rises: 0, asked: [true] });
		const { refs } = rises(aquatic, { terrain: "aquatic", statuses: [] });
		expect(rises(aquatic, { terrain: "aquatic", statuses: [] }, refs).rises).toBe(1);
		// Terrain the map doesn't read: asked, not likely.
		expect(rises(aquatic, { statuses: [] })).toMatchObject({ rises: 0, asked: [false] });
		// Underwater is wholly submerged, not partly; other terrain the map reads isn't water.
		expect(rises(aquatic, { terrain: "aquatic", statuses: ["underwater"] })).toMatchObject({ rises: 0, asked: [] });
		expect(rises(aquatic, { terrain: "urban", statuses: [] })).toMatchObject({ rises: 0, asked: [] });
	});

	it("Home Turf's rise is settled by its mark, and asked without it", () => {
		const turf = rulesOf(["home-turf"]);
		expect(rises(turf, { marks: [HOME_TURF_MARK] })).toMatchObject({ rises: 1, asked: [] });
		const without = rises(turf, { marks: [] });
		expect(without).toMatchObject({ rises: 0, asked: [false] });
		expect(rises(turf, { marks: [] }, without.refs).rises).toBe(1);
		// Both feats on one cover: two rises.
		const both = rulesOf(["aquatic-training", "home-turf"]);
		const wading = { terrain: "aquatic", statuses: [], marks: [HOME_TURF_MARK] };
		expect(rises(both, wading, rises(both, wading).refs).rises).toBe(2);
	});

	it("reads likely as asked, and likely while the rule's other circumstances hold", () => {
		expect(matchWhen({ terrain: "aquatic", likely: true }, { terrain: "aquatic" })).toBeUndefined();
		expect(likelyWhen({ terrain: "aquatic", likely: true }, { terrain: "aquatic" })).toBe(true);
		expect(likelyWhen({ terrain: "aquatic", likely: true }, {})).toBe(false);
		expect(likelyWhen({ terrain: "aquatic" }, { terrain: "aquatic" })).toBe(false);
		expect(ruleProblems({ kind: "effect", key: "coverRise", value: 1, when: { likely: true } }, { options: [] })).toContain("an asked rule needs text");
	});

	it("gives each feat its rise and no note", () => {
		const aquatic = rulesOf(["aquatic-training"]);
		const turf = rulesOf(["home-turf"]);
		expect(notes([...aquatic, ...turf])).toEqual([]);
		expect(problems([...aquatic, ...turf])).toEqual([]);
		// Read only where cover is: never an actor effect worked out with the character's other numbers.
		expect(effectsOf([...aquatic, ...turf], "actor", { terrain: "aquatic", statuses: [], marks: [HOME_TURF_MARK] }).coverRise).toBeUndefined();
	});

	it("lets Home Turf's player say they're on their home turf for the scene", () => {
		const action = rulesOf(["home-turf"]).find((rule) => rule.kind === "action");
		expect(action).toMatchObject({ mark: HOME_TURF_MARK, duration: "scene", time: "free" });
	});

	it("asks Home Turf's box until the mark settles it", () => {
		const turf = rulesOf(["home-turf"]);
		const fits = (rule) => rule.box === "turf";
		for (const skill of TURF_SKILLS) {
			const asked = splitRules(turf, fits, { skill, marks: [] });
			expect(asked.applied, skill).toEqual([]);
			expect(new Set(asked.offered.map((entry) => entry.ref)).size, skill).toBe(1);
			const settled = splitRules(turf, fits, { skill, marks: [HOME_TURF_MARK] });
			expect(settled.offered, skill).toEqual([]);
			expect(settled.applied, skill).toHaveLength(2);
		}
		expect(total(turf, "skill", { skill: "streetwise", marks: [HOME_TURF_MARK] }, "cap")).toBe(5);
		expect(effectsOf(turf, "check", { skill: "notice", marks: [HOME_TURF_MARK] }).threatCostCut).toBe(1);
		// Not its skills, marked or not.
		expect(splitRules(turf, fits, { skill: "bluff", marks: [HOME_TURF_MARK] }).applied).toEqual([]);
	});

	it("reads settledBy as true with the mark, and unknown (asked) without it", () => {
		expect(matchWhen({ settledBy: "homeTurf" }, { marks: ["homeTurf"] })).toBe(true);
		expect(matchWhen({ settledBy: "homeTurf" }, { marks: [] })).toBeUndefined();
		expect(matchWhen({ settledBy: "homeTurf" }, {})).toBeUndefined();
		expect(ruleProblems({ kind: "modifier", roll: "skill", value: 1, when: { settledBy: "x" } }, { options: [] })).toContain("an asked rule needs text");
	});
});

describe("M89 Superior Cover: DR for 1 full round, or until no cover is left (p177)", () => {
	const rules = rulesOf(["superior-cover"]);
	const action = rules.find((rule) => rule.kind === "action");

	it("lasts 1 full round, reads the cover, and needs some", () => {
		expect(notes(rules)).toEqual([]);
		expect(action).toMatchObject({ mark: HUNKER_MARK, duration: "fullRound", hunker: true, time: "free" });
		expect(action.input).toMatchObject({ min: 1, max: COVER[4].reflex });
		expect(problems(rules)).toEqual([]);
	});

	it("gives DR of the Reflex bonus chosen and −2 on attacks and checks while marked", () => {
		const marked = rulesOf(["superior-cover"], { context: { markValue: { [HUNKER_MARK]: 3 } } });
		expect(total(marked, "attack", { marks: [HUNKER_MARK] })).toBe(-2);
		expect(total(marked, "skill", { marks: [HUNKER_MARK] })).toBe(-2);
		expect(total(marked, "attack", { marks: [] })).toBe(0);
	});

	it("holds while any cover is read, and cover set by hand until the character moves", () => {
		expect(hunkerHolds({ read: 2, now: 1, moved: true })).toBe(true);
		expect(hunkerHolds({ read: 2, now: 0, moved: false })).toBe(false);
		expect(hunkerHolds({ read: 0, now: 0, moved: false })).toBe(true);
		expect(hunkerHolds({ read: 0, now: 0, moved: true })).toBe(false);
		expect(hunkerHolds({ read: 0, now: 1, moved: true })).toBe(true);
	});
});

describe("M89 Portable Cover: ¼, then ½, scenery cover for the Soldier's team (p51)", () => {
	it("marks its cover as scenery cover and keeps no note", () => {
		const at = (level, statuses = []) => effectsOf(soldierRules(level), "actor", { statuses }).sideCover;
		expect(at(10)).toEqual([{ steps: 1, within: 10, scenery: true }]);
		expect(at(20)).toEqual([{ steps: 1, within: 10, scenery: true }, { steps: 2, within: 15, scenery: true }]);
		expect(at(10, ["flatFooted"])).toBeUndefined();
		const portable = soldierRules(20).filter((rule) => rule.name === "Portable Cover");
		expect(notes(portable)).toEqual([]);
		expect(problems(portable)).toEqual([]);
	});

	it("is the same in the premade agents that hold it", () => {
		const agents = read("agents").filter((doc) => doc.items?.some((item) => item.name === "Soldier" && item.type === "class"));
		expect(agents.length).toBeGreaterThan(0);
		for (const agent of agents) {
			const soldier = agent.items.find((item) => item.name === "Soldier" && item.type === "class");
			const ability = soldier.system.abilities.find((entry) => entry.name === "Portable Cover");
			expect(ability.rules.filter((rule) => rule.kind === "note"), agent.name).toEqual([]);
			expect(ability.rules.filter((rule) => rule.key === "sideCover").every((rule) => rule.value.scenery === true), agent.name).toBe(true);
			expect(soldier.system.rulesVersion, agent.name).toBe(SOLDIER.system.rulesVersion);
		}
	});
});
