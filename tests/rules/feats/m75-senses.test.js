/**
 * M75: sight, hearing and the senses. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { combatProfile } from "../../../module/rules/character.js";
import { abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { sightDefense } from "../../../module/rules/combat.js";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { heldAbilities, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { planSpecialHit } from "../../../module/rules/hits.js";
import { halvedPenalty, senseCheck, senseConditions } from "../../../module/rules/map-reading.js";
import {
	HALVED_SENSES, closeSight, halvedRise, nightVisual, perceives, senseReaches, slowedSpeed, typeStress
} from "../../../module/rules/senses.js";
import { sideBonuses } from "../../../module/rules/team.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** One class's abilities as rule sources at a class level. */
function abilityRules(name, level) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: [] } }),
		{ startingDice: 3, classLevel: level });
}

const notes = (rules) => rules.filter((entry) => entry.kind === "note").map((entry) => entry.text);
const abilityNotes = (cls, name, level) => notes(abilityRules(cls, level).filter((rule) => rule.name === name));

describe("M75 who can see or hear whom (p352)", () => {
	it("a sense reaches 10 of its range increments, and one shrunk to nothing only someone right there", () => {
		// Wis 12: 120 ft. visual increments, out to 1,200 ft.
		expect(senseReaches(1200, 120)).toBe(true);
		expect(senseReaches(1205, 120)).toBe(false);
		expect(senseReaches(5, 0)).toBe(false);
		expect(senseReaches(0, 0)).toBe(true);
		// Not measured: nothing stops it.
		expect(senseReaches(null, 60)).toBe(true);
		expect(senseReaches(500, null)).toBe(true);
	});

	it("seeing needs eyes, no wall that blocks sight and the range; hearing ears, no wall that blocks sound and its range", () => {
		expect(perceives({})).toBe(true);
		// Behind a wall that blocks sight but not sound, the teammate still hears.
		expect(perceives({ sightWalled: true })).toBe(true);
		expect(perceives({ sightWalled: true, soundWalled: true })).toBe(false);
		expect(perceives({ sightWalled: true, deaf: true })).toBe(false);
		expect(perceives({ blind: true, soundWalled: true })).toBe(false);
		// Someone invisible, or hidden from the viewer, can still be heard.
		expect(perceives({ unseen: true })).toBe(true);
		expect(perceives({ unseen: true, deaf: true })).toBe(false);
		// 400 ft. off: in sight at 60 ft. increments, out of hearing at 30 ft. ones.
		expect(perceives({ feet: 400, visual: 60, hearing: 30 })).toBe(true);
		expect(perceives({ feet: 400, visual: 60, hearing: 30, sightWalled: true })).toBe(false);
		// Pitch black leaves no visual increment.
		expect(perceives({ feet: 30, visual: 0, hearing: 30, deaf: true })).toBe(false);
	});

	it("Stratagem's count reaches only the teammates who can see or hear the Tactician (p83)", () => {
		const members = [
			{ id: "tac", side: 1, value: 2, able: true },
			{ id: "near", side: 1, value: 0, able: true },
			{ id: "far", side: 1, value: 0, able: true },
			{ id: "foe", side: -1, value: 0, able: true }
		];
		const bonuses = sideBonuses(members, (holder, member) => member !== "far");
		expect(bonuses.get("tac")).toEqual({ value: 2, from: "tac" });
		expect(bonuses.get("near")).toEqual({ value: 2, from: "tac" });
		expect(bonuses.has("far")).toBe(false);
		expect(bonuses.has("foe")).toBe(false);
		// The holder always gains their own, even with nobody in touch.
		expect(sideBonuses(members, () => false).get("tac")).toEqual({ value: 2, from: "tac" });
		// A second holder the far teammate can reach gives them theirs.
		const two = sideBonuses([...members, { id: "tac2", side: 1, value: 1, able: true }], (holder, member) => member !== "far" || holder === "tac2");
		expect(two.get("far")).toEqual({ value: 1, from: "tac2" });
		expect(two.get("near")).toEqual({ value: 2, from: "tac" });
		expect(abilityNotes("Tactician", "Stratagem", 7)).toEqual([]);
	});

	it("Ten Against Ten Thousand and Generous keep only the GC's part as notes (p41, p84)", () => {
		expect(abilityNotes("Tactician", "Ten Against Ten Thousand", 8)).toEqual([
			"The system keeps your whole side from being outnumbered, not only the teammates who can see or hear you."
		]);
		expect(abilityNotes("Pointman", "Generous", 1)).toEqual([]);
		expect(effectsOf(abilityRules("Pointman", 1), "actor", {}).boostOthers).toBe(true);
	});
});

describe("M75 opponents in a holder's line of sight (p176–177)", () => {
	it("Containment Supremacy halves their Speed, rounded up to the nearest 5 ft., with a 2-to-1 advantage", () => {
		expect([30, 25, 35, 20, 5, 0].map(slowedSpeed)).toEqual([15, 15, 20, 10, 5, 0]);
		const rules = rulesOf(["containment-supremacy"]);
		expect(notes(rules)).toEqual([]);
		const rule = rules.find((entry) => entry.key === "slowInSight");
		expect(rule.value).toBe(true);
		expect(matchWhen(rule.when, { odds: 2 })).toBe(true);
		expect(matchWhen(rule.when, { odds: 1.5 })).toBe(false);
	});

	it("Horde Supremacy halves each rise of their Initiative Count, rounded down; a fall stays whole", () => {
		expect([10, 7, 1, 0, -4].map(halvedRise)).toEqual([5, 3, 0, 0, -4]);
		const rules = rulesOf(["horde-supremacy"]);
		const rule = rules.find((entry) => entry.key === "halfRiseInSight");
		expect(matchWhen(rule.when, { odds: 3 })).toBe(true);
		expect(matchWhen(rule.when, { odds: 1 })).toBe(false);
		// M94: the +2 morale damage reaches the teammates as a team rule.
		expect(notes(rules)).toEqual([]);
	});

	it("Tac-Squad Supremacy leaves no note: the line of sight is read from the map", () => {
		const rules = rulesOf(["tac-squad-supremacy"]);
		expect(notes(rules)).toEqual([]);
		expect(effectsOf(rules, "actor", { odds: 2 }).flankInCqb).toBe(true);
	});
});

describe("M75 senses the feats sharpen (p195, p208–209, p353)", () => {
	it("halves a penalty towards nothing and leaves a bonus alone", () => {
		expect([-30, -15, -60, -1, 0, 30].map(halvedPenalty)).toEqual([-15, -7, -30, 0, 0, 30]);
	});

	it("Night Training halves the light's visual range penalty at dawn, dusk and night only (p209)", () => {
		// Table 5.14: dim (dawn, dusk) −30 ft., faint (a moonlit night) −60 ft.
		expect(nightVisual(-30, "dim", true)).toBe(-15);
		expect(nightVisual(-60, "faint", true)).toBe(-30);
		expect(nightVisual(-60, "faint", false)).toBe(-60);
		// Pitch black leaves nothing to halve; daylight and floodlights have no penalty.
		expect(nightVisual(null, "none", true)).toBe(null);
		expect(nightVisual(30, "bright", true)).toBe(30);
		const rules = rulesOf(["night-training"]);
		const effects = effectsOf(rules, "actor", {});
		expect(effects.senseHalved).toEqual(["nightLight"]);
		expect(effects.closeSight).toBe(10);
		expect(notes(rules)).toEqual([]);
	});

	it("Night Training is never blinded against a target within 10 ft. unless deafened (p209)", () => {
		expect(closeSight({ within: 10, feet: 10 })).toBe(true);
		expect(closeSight({ within: 10, feet: 15 })).toBe(false);
		expect(closeSight({ within: 10, feet: 5, deafened: true })).toBe(false);
		expect(closeSight({ within: 0, feet: 5 })).toBe(false);
		expect(closeSight({ within: 10, feet: null })).toBe(false);
		const mods = (active, extra = {}) => ({ active, ...extra });
		// Blinded's +8, and an invisible target's, fall away; the smoke between them still counts.
		expect(sightDefense(mods(["blinded"], { targetDefense: 8 }), mods([]), { closeSight: true })).toBe(0);
		expect(sightDefense(mods([]), mods(["invisible"]), { closeSight: true })).toBe(0);
		expect(sightDefense(mods(["blinded"], { targetDefense: 8, smoke: 2 }), mods([]), { closeSight: true })).toBe(2);
		expect(sightDefense(mods(["blinded"], { targetDefense: 8 }), mods([]))).toBe(8);
	});

	it("smoke shrinks the visual range increment as its fog row does, by half with Firefighter Training (p208, p353)", () => {
		// Light, moderate and dense smoke: −10, −20 and −40 ft.
		expect([1, 2, 4].map((smoke) => senseConditions({ smoke }).visual)).toEqual([-10, -20, -40]);
		expect([1, 2, 4].map((smoke) => senseConditions({ smoke, halveSmoke: true }).visual)).toEqual([-5, -10, -20]);
		// The thicker of fog and smoke counts once; the scene's fog isn't smoke, so it isn't halved.
		expect(senseConditions({ weather: { fog: "dense" }, smoke: 1, halveSmoke: true }).visual).toBe(-40);
		expect(senseConditions({ weather: { fog: "light" }, smoke: 4, halveSmoke: true }).visual).toBe(-20);
		// The smoke's Vision penalty and Defense stay as they were.
		expect(senseConditions({ smoke: 2 })).toMatchObject({ vision: 0, defense: 0 });
		const rules = rulesOf(["firefighter-training"]);
		const effects = effectsOf(rules, "actor", {});
		expect(effects.senseHalved).toEqual(["smoke"]);
		expect(effects.halfStressFrom).toEqual(["fire"]);
		// Extreme heat's saves half as often, which the exposure clock times (M115).
		expect(effects.exposureHalfOften).toEqual(["heat"]);
		expect(notes(rules)).toEqual([]);
	});

	it("Firefighter Training halves fire's stress, rounded down (p208, p339)", async () => {
		expect(typeStress(7, "fire", ["fire"])).toBe(3);
		expect(typeStress(7, "acid", ["fire"])).toBe(7);
		expect(typeStress(7, "fire")).toBe(7);
		const target = (halfStressFrom) => ({
			statuses: [], combat: combatProfile(), scores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
			saves: { fortitude: 2, reflex: 2, will: 2 }, vitality: 30, wounds: 12, woundsMax: 12, size: "M", stress: 0, subdual: 0,
			injuries: [], halfStressFrom
		});
		const dice = { roll: () => 1, random: () => 0 };
		// 9 fire damage off vitality brings 9 stress, or 4 at half.
		expect((await planSpecialHit(target([]), { amounts: [9], types: ["fire"] }, dice)).update.stress).toBe(9);
		expect((await planSpecialHit(target(["fire"]), { amounts: [9], types: ["fire"] }, dice)).update.stress).toBe(4);
	});

	it("Wind Rider halves a Notice check's visual range penalty, rounded down (p195)", () => {
		const conditions = senseConditions();
		// 4 increments off: −6, or −3 at half. Hearing's penalty isn't the visual range's.
		const at = (halveVisualRange, tags = ["VIS"]) => senseCheck({ tags, conditions, increments: { visual: 50, hearing: 25 }, feet: 200, halveVisualRange }).modifier;
		expect(at(false)).toBe(-6);
		expect(at(true)).toBe(-3);
		expect(at(true, ["HER"])).toBe(-14);
		const rules = rulesOf(["wind-rider"]);
		expect(effectsOf(rules, "actor", {}).senseHalved).toEqual(["noticeRange"]);
		// The gliding multiplier is played since M145 (module/rules/vehicle-qualities.js glideMultiplier).
		expect(notes(rules)).toEqual([]);
		expect(effectsOf(rules, "actor", {}).glideMultiplier).toBe(2);
	});

	it("raises the rulesVersion of every entry whose rules changed, so owned copies take them (syncRules)", () => {
		// The versions before M75: each changed entry must be above its own.
		const before = {
			"feats/containment-supremacy": 3, "feats/firefighter-training": 2, "feats/horde-supremacy": 2, "feats/night-training": 3,
			"feats/tac-squad-supremacy": 3, "feats/wind-rider": 3, "classes/pointman": 7, "classes/tactician": 5
		};
		const packs = fileURLToPath(new URL("../../../packs/src/", import.meta.url));
		for (const [file, version] of Object.entries(before)) {
			const doc = JSON.parse(readFileSync(`${packs}${file}.json`, "utf8"));
			expect(doc.system.rulesVersion, file).toBeGreaterThan(version);
		}
	});

	it("checks what a senseHalved effect names", () => {
		const base = { id: "x", kind: "effect", key: "senseHalved", name: "X" };
		expect(ruleProblems({ ...base, value: [...HALVED_SENSES] })).toEqual([]);
		expect(ruleProblems({ ...base, value: ["scent"] })).not.toEqual([]);
		expect(ruleProblems({ ...base, value: "smoke" })).not.toEqual([]);
		for (const file of ["night-training", "wind-rider", "firefighter-training", "containment-supremacy", "horde-supremacy", "tac-squad-supremacy"]) {
			expect(rulesOf([file]).flatMap((rule) => ruleProblems(rule))).toEqual([]);
		}
	});
});
