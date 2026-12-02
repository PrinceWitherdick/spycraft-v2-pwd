import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	CAMPAIGN_QUALITIES,
	EXCLUSIVE_QUALITIES,
	GENRES,
	NO_CAMPAIGN,
	campaignDc,
	campaignDcShift,
	campaignEffects,
	campaignPenalty,
	campaignStress,
	genreSuggestions,
	historicalMultiplier,
	progressionLevels,
	qualitiesXp,
	qualityConflicts,
	stepDie
} from "../../module/rules/campaign-qualities.js";
import {
	ATTRIBUTE_INCREASE_LEVELS,
	BONUS_FEAT_LEVELS,
	BONUS_INTEREST_LEVELS,
	BONUS_PROFICIENCY_LEVELS
} from "../../module/rules/core-tables.js";
import { FEAT_TREES as TREES } from "../../module/config.js";

describe("the campaign quality catalog (p408–410)", () => {
	it("has the book's 60 qualities, each on its page", () => {
		expect(Object.keys(CAMPAIGN_QUALITIES)).toHaveLength(60);
		for (const [key, quality] of Object.entries(CAMPAIGN_QUALITIES)) {
			expect(quality.page, key).toBeGreaterThanOrEqual(408);
			expect(quality.page, key).toBeLessThanOrEqual(410);
			expect(Number.isInteger(quality.xp), key).toBe(true);
			// Only qualities with a price may be added during a mission, and never a seasons-only one.
			if (quality.seasons) expect(quality.gcDice, key).toBeNull();
			if (quality.feats) expect(TREES, key).toContain(quality.feats);
		}
	});

	it("prices qualities as printed", () => {
		expect(CAMPAIGN_QUALITIES.gritty).toMatchObject({ xp: 100, gcDice: 4 });
		expect(CAMPAIGN_QUALITIES.omniCompetent).toMatchObject({ xp: -100, gcDice: 1 });
		expect(CAMPAIGN_QUALITIES.slowAttributes).toMatchObject({ xp: 75, seasons: true });
		expect(qualitiesXp(["bleak", "tense", "bleak"])).toBe(150);
	});

	it("names only real qualities in its groups and genres", () => {
		for (const group of EXCLUSIVE_QUALITIES) for (const key of group) expect(CAMPAIGN_QUALITIES, key).toHaveProperty(key);
		for (const [genre, keys] of Object.entries(GENRES)) for (const key of keys) expect(CAMPAIGN_QUALITIES, genre).toHaveProperty(key);
	});

	it("finds qualities that can't be in play together", () => {
		expect(qualityConflicts(["faction", "freelance", "gritty"])).toEqual([["faction", "freelance"]]);
		expect(qualityConflicts(["bleak", "gritty"])).toEqual([]);
	});

	// A genre's list is a menu: light-hearted suggests cakewalk and comedy of errors both (p418).
	it("adds a genre's suggestions, leaving the ones that clash for the GC to choose", () => {
		expect(genreSuggestions(GENRES.lightHearted, [])).toEqual({
			add: ["bottomlessClip", "bulletproof", "revolvingDoor", "soap"],
			left: ["cakewalk", "comedyOfErrors"]
		});
		// One already in play: what clashes with it is left, and what's in play isn't added again.
		expect(genreSuggestions(GENRES.lightHearted, ["gritty", "cakewalk"])).toEqual({
			add: ["bottomlessClip", "revolvingDoor", "soap"],
			left: ["bulletproof", "comedyOfErrors"]
		});
		expect(genreSuggestions(GENRES.horror, ["bleak"])).toEqual({ add: ["fastGrowth", "fragile", "tense"], left: [] });
		// Every genre but light-hearted adds its whole list to nothing.
		for (const [genre, keys] of Object.entries(GENRES)) {
			if (genre !== "lightHearted") expect(genreSuggestions(keys, []).left, genre).toEqual([]);
		}
	});

	// The Campaign Qualities window draws each quality's icon as a mask (scripts/icons.js draws them).
	it("has an icon for every quality, credited, white marks on nothing", () => {
		const dir = new URL("../../assets/icons/qualities/", import.meta.url);
		const credits = readFileSync(new URL("CREDITS.md", dir), "utf8");
		for (const key of Object.keys(CAMPAIGN_QUALITIES)) {
			const svg = readFileSync(new URL(`${key}.svg`, dir), "utf8");
			expect(svg, key).toContain("CC BY 3.0");
			expect(svg.replace(/<!--[\s\S]*?-->/, ""), key).not.toMatch(/fill="#(?!fff"|000")/);
			expect(credits, key).toContain(`\`${key}.svg\``);
		}
	});
});

describe("campaignEffects", () => {
	it("changes nothing with no qualities", () => {
		expect(NO_CAMPAIGN.levels).toEqual({
			attributes: [...ATTRIBUTE_INCREASE_LEVELS],
			feats: [...BONUS_FEAT_LEVELS],
			interests: [...BONUS_INTEREST_LEVELS],
			proficiencies: [...BONUS_PROFICIENCY_LEVELS]
		});
		expect(NO_CAMPAIGN).toMatchObject({ xpScale: 1, pointBuy: 36, triumph: 75, explode: "max", stress: 1, cqb: null });
	});

	it("speeds up and slows down Table 1.3", () => {
		const fast = campaignEffects(["fastAttributes", "fastFeats", "fastInterests", "fastProficiencies", "fastGrowth"]);
		expect(fast.levels.attributes).toEqual([3, 6, 9, 12, 15, 18]);
		expect(fast.levels.feats).toEqual([1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20]);
		expect(fast.levels.interests).toEqual([2, 5, 8, 11, 14, 17, 20]);
		expect(fast.levels.proficiencies[0]).toBe(3);
		expect(fast.levels.proficiencies).toHaveLength(18);
		expect(fast.xpScale).toBe(0.5);
		expect(fast.levelsBetweenMissions).toBe(2);
		const slow = campaignEffects(["slowAttributes", "slowFeats", "slowGrowth"]);
		expect(slow.levels.attributes).toEqual([5, 10, 15, 20]);
		expect(slow.levels.feats).toEqual([1, 4, 8, 12, 16, 20]);
		expect(slow.xpScale).toBe(2);
		expect(progressionLevels(19, 4)).toEqual([19]);
	});

	it("reads the luck, spectacle and injury qualities", () => {
		expect(campaignEffects(["bleak"])).toMatchObject({ sessionDice: -2, explode: "none" });
		expect(campaignEffects(["spirited"])).toMatchObject({ sessionDice: 2, explode: "both", dieSteps: 1 });
		expect(campaignEffects(["commonSpectacle"])).toMatchObject({ triumph: 60, triumphXp: 0.05 });
		expect(campaignEffects(["rareSpectacle"]).triumph).toBe(90);
		expect(campaignEffects(["bulletproof"])).toMatchObject({ massiveDamage: { injury: 36, severe: 61 }, criticalInjuryCost: 1 });
		expect(campaignEffects(["gritty"])).toMatchObject({ massiveDamage: { injury: 16, severe: 26 }, criticalInjuryCost: -1, medicine: { dc: 5, error: 2 } });
		expect(campaignEffects(["violent", "subtle"])).toMatchObject({ attackThreat: 2, attack: -1 });
		expect(campaignEffects(["gunmen"])).toMatchObject({ cqb: 60, rangeIncrements: 2 });
		expect(campaignEffects(["freelance"]).allegiance).toBe("freelance");
		expect(campaignEffects(["theCircuit", "mercenary"]).featTrees).toEqual(["chase", "basicCombat"]);
		expect(campaignEffects(["historical"], { year: 1935 }).money).toBe(0.06);
	});

	it("ignores unknown keys", () => {
		expect(campaignEffects(["nonsense"]).keys).toEqual([]);
	});
});

describe("the helpers", () => {
	it("moves DCs, never below 10 by cakewalk's cut", () => {
		const cakewalk = campaignEffects(["cakewalk"]);
		expect(campaignDc(20, cakewalk)).toBe(15);
		expect(campaignDc(13, cakewalk)).toBe(10);
		expect(campaignDc(8, cakewalk)).toBe(8);
		expect(campaignDc(null, cakewalk)).toBeNull();
		expect(campaignDc(20, campaignEffects(["comedyOfErrors", "gritty"]), { medicine: true })).toBe(30);
	});

	it("says how far it moves DCs, and the floor on a cut", () => {
		expect(campaignDcShift(campaignEffects(["cakewalk"]))).toEqual({ change: -5, minimum: 10 });
		expect(campaignDcShift(campaignEffects(["cakewalk", "bulletproof"]), { medicine: true })).toEqual({ change: -10, minimum: 10 });
		expect(campaignDcShift(campaignEffects(["comedyOfErrors"]))).toEqual({ change: 5, minimum: null });
		expect(campaignDcShift(campaignEffects([]))).toEqual({ change: 0, minimum: null });
	});

	it("halves and doubles stress", () => {
		expect(campaignStress(5, campaignEffects(["mellow"]))).toBe(2);
		expect(campaignStress(1, campaignEffects(["mellow"]))).toBe(1);
		expect(campaignStress(5, campaignEffects(["tense"]))).toBe(10);
		expect(campaignStress(0, campaignEffects(["tense"]))).toBe(0);
	});

	it("halves penalties under omni-competent", () => {
		const omni = campaignEffects(["omniCompetent"]);
		expect(campaignPenalty(-5, omni)).toBe(-2);
		expect(campaignPenalty(-1, omni)).toBe(-1);
		expect(campaignPenalty(3, omni)).toBe(3);
		expect(campaignPenalty(-5, NO_CAMPAIGN)).toBe(-5);
	});

	it("steps dice up to d12", () => {
		expect(stepDie(4, 1)).toBe(6);
		expect(stepDie(12, 1)).toBe(12);
		expect(stepDie(8, 0)).toBe(8);
	});

	it("converts money by year (Table 7.4)", () => {
		expect(historicalMultiplier(1880)).toBe(0.01);
		expect(historicalMultiplier(1969)).toBe(0.2);
		expect(historicalMultiplier(2005)).toBe(1);
		expect(historicalMultiplier(null)).toBe(1);
	});
});
