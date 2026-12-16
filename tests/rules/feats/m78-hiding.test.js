/**
 * M78: hiding things and finding them. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilityKey, abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { stashFinds } from "../../../module/rules/detection.js";
import { heldAbilities, rollModifiers, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import {
	ARMOR_BASICS_SPOT, EXPLOSIVE_BASICS_SAVE, SMALL_STASH_WEIGHT, TRACELESS_DC, ZEROED_CHECKS, armorSpotDc, bugArea, codeDcPower, feedBonus,
	fitsSmallStash, smallStashable, stashFound, trailReading, tracelessBars, zeroedProof
} from "../../../module/rules/hiding.js";
import { codePowerFor } from "../../../module/rules/gear-feats.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** One class's abilities as rule sources at a class level, with options picked as {ability, option}. */
function abilityRules(name, level, picks = [], context = {}) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: picks } }),
		{ startingDice: 3, classLevel: level, mod: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 }, ...context });
}

const notes = (rules) => rules.filter((entry) => entry.kind === "note").map((entry) => entry.text);
const named = (rules, name) => rules.filter((rule) => rule.name === name);
/** What is wrong with any of the rules (the pack tests check each feat and ability whole). */
const problems = (rules) => rules.flatMap((rule) => ruleProblems(rule, { options: [rule.option].filter(Boolean) }));
const offeredKeys = (rules, context) => ruleEffects(rules, "check", context).offered.map((entry) => entry.rule.key);
const STASH = { skill: "sleightOfHand", check: "stashItemPerson" };

describe("M78 Stash It and Wired for Sound: an object of 1 lb. or less that only a threat finds (p41, p50)", () => {
	it("asks on the Stash Item (Person) check, with no note left", () => {
		const intruder = named(abilityRules("Intruder", 6, [{ ability: abilityKey("Criminal Mind"), option: "stashIt" }]), "Criminal Mind");
		expect(notes(intruder)).toEqual([]);
		expect(offeredKeys(intruder, STASH)).toEqual(["stashUnfound"]);
		expect(offeredKeys(intruder, { skill: "sneak", check: "stashItemScenery" })).toEqual([]);
		const snoop = named(abilityRules("Snoop", 5, [{ ability: abilityKey("Spookshow"), option: "wiredForSound" }]), "Spookshow");
		expect(notes(snoop)).toEqual([]);
		expect(offeredKeys(snoop, STASH)).toEqual(["stashOnOther"]);
		for (const rules of [intruder, snoop]) expect(problems(rules)).toEqual([]);
	});

	it("takes only an object of 1 lb. or less; one listing no weight counts as light", () => {
		expect(SMALL_STASH_WEIGHT).toBe(1);
		expect(fitsSmallStash(1)).toBe(true);
		expect(fitsSmallStash(0.5)).toBe(true);
		expect(fitsSmallStash(1.5)).toBe(false);
		expect(fitsSmallStash(null)).toBe(true);
		expect(fitsSmallStash("")).toBe(true);
	});

	it("weighs an item as it's carried, and never offers a vehicle", () => {
		expect(smallStashable({ type: "gear", weight: 2, carriedWeight: 1 }), "a miniature at half weight").toBe(true);
		expect(smallStashable({ type: "gear", weight: 1, carriedWeight: 2 })).toBe(false);
		expect(smallStashable({ type: "weapon", weight: 0.5 })).toBe(true);
		expect(smallStashable({ type: "vehicle", weight: 0, carriedWeight: 0 }), "a vehicle lists no weight").toBe(false);
	});

	it("is missed by a successful search that doesn't threaten, and found by one that does", () => {
		const hidden = { name: "Lockpick", result: 18, threatOnly: true };
		expect(stashFound(hidden, 25)).toBe(false);
		expect(stashFound(hidden, 25, true)).toBe(true);
		expect(stashFound(hidden, 17, true), "a threat that doesn't reach it").toBe(false);
		expect(stashFound({ name: "Knife", result: 18 }, 18)).toBe(true);
		const items = [hidden, { name: "Knife", result: 15 }, { name: "Gun", result: 30 }];
		expect(stashFinds(items, 25).found.map((item) => item.name)).toEqual(["Knife"]);
		expect(stashFinds(items, 25).missed.map((item) => item.name)).toEqual(["Lockpick", "Gun"]);
		expect(stashFinds(items, 25, { threat: true }).found.map((item) => item.name)).toEqual(["Knife", "Lockpick"]);
	});
});

describe("M78 Big Brother: the bugged area's size and DC, and the feed's gear bonus (p50)", () => {
	it("gives the area 4,000 cubic ft. a class level, and the bugs a DC of the class level + 30", () => {
		expect(bugArea(10)).toEqual({ volume: 40000, dc: 40 });
		expect(bugArea(20)).toEqual({ volume: 80000, dc: 50 });
		const [action] = named(abilityRules("Snoop", 10), "Big Brother").filter((rule) => rule.kind === "action");
		expect(action.bugArea).toBe(true);
		expect(action.value).toBe(10);
	});

	it("asks for the feed's +2 gear bonus on Investigation, Search, Security and Sense Motive, +4 at Level 20", () => {
		const at = (level) => named(abilityRules("Snoop", level), "Big Brother");
		expect(notes(at(10))).toEqual([]);
		for (const skill of ["investigation", "search", "security", "senseMotive"]) {
			const offered = rollModifiers(at(10), "skill", { skill }).offered;
			expect(offered.map((entry) => entry.rule.value), skill).toEqual([feedBonus(10)]);
			expect(offered[0].rule.type).toBe("gear");
		}
		expect(rollModifiers(at(10), "skill", { skill: "notice" }).offered).toEqual([]);
		expect(rollModifiers(at(19), "skill", { skill: "search" }).offered[0].rule.value).toBe(2);
		expect(rollModifiers(at(20), "skill", { skill: "search" }).offered[0].rule.value).toBe(4);
		expect(feedBonus(19)).toBe(2);
		expect(feedBonus(20)).toBe(4);
		expect(problems(at(20))).toEqual([]);
	});
});

describe("M78 Nest: Tactics in place of Sneak to stay unseen, with 1/2 cover (p82)", () => {
	it("asks on a Hide check, with no note left", () => {
		const rules = named(abilityRules("Sniper", 4, [{ ability: abilityKey("Perfect Killer"), option: "nest" }]), "Perfect Killer");
		expect(notes(rules)).toEqual([]);
		expect(offeredKeys(rules, { skill: "sneak", check: "hide" })).toEqual(["skillBonusFrom"]);
		expect(ruleEffects(rules, "check", { skill: "sneak", check: "hide" }, { ticked: new Set(ruleEffects(rules, "check", { skill: "sneak", check: "hide" }).offered.map((entry) => entry.ref)) }).effects.skillBonusFrom).toEqual(["tactics"]);
		expect(offeredKeys(rules, { skill: "blend", check: "stealth" })).toEqual([]);
	});
});

describe("M78 Master Key: an encrypted signal's Power Rating counts lower for the Decipher DC (p38)", () => {
	it("cuts it by the stage, 1, 2 and 3, with no note left", () => {
		for (const [level, cut] of [[2, 1], [11, 2], [19, 3]]) {
			const rules = named(abilityRules("Hacker", level), "Master Key");
			expect(notes(rules), String(level)).toEqual([]);
			expect(effectsOf(rules, "actor", {}).codeDcCut, String(level)).toBe(cut);
		}
	});

	it("adds to Cryptographer's 2, for the DC alone, never below 0", () => {
		expect(codeDcPower(6, { codeDcCut: 1 })).toBe(5);
		expect(codeDcPower(6, { codeDcCut: 1, codePowerCut: 2 })).toBe(3);
		expect(codeDcPower(2, { codeDcCut: 3 })).toBe(0);
		expect(codeDcPower(6, {})).toBe(6);
		// A code's time reads codePowerFor, which Master Key leaves alone.
		expect(codePowerFor(6, { codeDcCut: 3 })).toBe(6);
	});
});

describe("M78 Armor Basics: partial armor is 4 harder to spot (p174)", () => {
	it("names partial armor, as Armor Supremacy does, with no note left", () => {
		const basics = rulesOf(["armor-basics"], { choices: { "armor-basics": "partial" } });
		expect(notes(basics)).toEqual([]);
		expect(effectsOf(basics, "actor", {}).armorSpotDc).toEqual(["P"]);
		expect(effectsOf(rulesOf(["armor-basics"], { choices: { "armor-basics": "moderate" } }), "actor", {}).armorSpotDc).toBeUndefined();
		const supreme = rulesOf(["armor-basics", "armor-mastery", "armor-supremacy"], { choices: { "armor-basics": "moderate" } });
		expect(effectsOf(supreme, "actor", {}).armorSpotDc).toEqual(["P"]);
		const both = rulesOf(["armor-basics", "armor-supremacy"], { choices: { "armor-basics": "partial" } });
		expect(effectsOf(both, "actor", {}).armorSpotDc, "counted once").toEqual(["P"]);
	});

	it("comes with partial armor picked as Armor Mastery's added type too (p174)", () => {
		const mastery = rulesOf(["armor-basics", "armor-mastery"], { choices: { "armor-basics": "moderate", "armor-mastery": "partial" } });
		expect(effectsOf(mastery, "actor", {}).armorSpotDc).toEqual(["P"]);
		const moderate = rulesOf(["armor-basics", "armor-mastery"], { choices: { "armor-basics": "moderate", "armor-mastery": "full" } });
		expect(effectsOf(moderate, "actor", {}).armorSpotDc).toBeUndefined();
	});

	it("raises only those types' DC", () => {
		expect(ARMOR_BASICS_SPOT).toBe(4);
		expect(armorSpotDc(15, "P", ["P"])).toBe(19);
		expect(armorSpotDc(15, "M", ["P"])).toBe(15);
		expect(armorSpotDc(15, "P", undefined)).toBe(15);
	});
});

describe("M78 Explosive Basics: Reflex saves against the explosives placed are 2 harder (p176)", () => {
	it("adds 2, and makes them 4 harder to locate (M126)", () => {
		const rules = rulesOf(["explosive-basics"]);
		expect(EXPLOSIVE_BASICS_SAVE).toBe(2);
		expect(effectsOf(rules, "actor", {}).placedSaveDc).toBe(EXPLOSIVE_BASICS_SAVE);
		expect(effectsOf(rules, "actor", {}).placedLocateDc).toBe(4);
		expect(notes(rules)).toEqual([]);
	});
});

describe("M78 trails: Traceless, Tracking Basics and Zeroed (p198, p209)", () => {
	it("gives each feat its effect", () => {
		expect(notes(rulesOf(["tracking-basics"]))).toEqual([]);
		expect(effectsOf(rulesOf(["tracking-basics"]), "actor", {}).readsTrail).toBe(true);
		expect(effectsOf(rulesOf(["traceless"]), "actor", {}).tracelessTrail).toBe(true);
		// Its 2 more Challenges for an Analysis Complex Task became a rule in M79.
		expect(notes(rulesOf(["traceless"]))).toEqual([]);
		expect(notes(rulesOf(["zeroed"]))).toEqual([]);
		expect(effectsOf(rulesOf(["zeroed"]), "actor", {}).zeroed).toBe(true);
	});

	it("Traceless: only a Tracking Basics holder follows once the Covert feats take the DC to 20 (p198)", () => {
		expect(TRACELESS_DC).toBe(20);
		expect(tracelessBars({ dc: 15, covert: 4, follower: false })).toBe(false);
		expect(tracelessBars({ dc: 15, covert: 5, follower: false })).toBe(true);
		expect(tracelessBars({ dc: 20, covert: 0, follower: false }), "20 or more").toBe(true);
		expect(tracelessBars({ dc: 30, covert: 3, follower: true })).toBe(false);
		expect(tracelessBars({ dc: null, covert: 9, follower: false }), "no DC yet").toBe(false);
		// Only once the quarry is no longer present (p198; F-270).
		expect(tracelessBars({ dc: 15, covert: 5, follower: false, present: true }), "still there").toBe(false);
	});

	it("Tracking Basics: whether the quarry was hurt, and its conditions (p209)", () => {
		expect(trailReading({ kind: "special", vitality: { value: 20, max: 20 }, wounds: { value: 12, max: 12 }, conditions: [] }))
			.toEqual({ hurt: false, conditions: [] });
		expect(trailReading({ kind: "special", vitality: { value: 14, max: 20 }, wounds: { value: 12, max: 12 }, conditions: ["Bleeding"] }))
			.toEqual({ hurt: true, conditions: ["Bleeding"] });
		expect(trailReading({ kind: "special", vitality: { value: 0, max: 0 }, wounds: { value: 9, max: 12 } }).hurt).toBe(true);
		expect(trailReading({ kind: "standard", damage: 3 }).hurt).toBe(true);
		expect(trailReading({ kind: "standard", damage: 0 }).hurt).toBe(false);
	});

	it("Zeroed: proof turns up only on a threat or critical success, with the 4 checks the book names (p198)", () => {
		expect(ZEROED_CHECKS).toEqual(["analysis.examineMedia", "analysis.forensics", "investigation.canvassArea", "investigation.research"]);
		expect(zeroedProof({ success: true, threat: false, critical: false })).toBe(false);
		expect(zeroedProof({ success: true, threat: true })).toBe(true);
		expect(zeroedProof({ success: null, threat: true })).toBe(true);
		expect(zeroedProof({ success: true, critical: true })).toBe(true);
		expect(zeroedProof({ success: false, threat: false })).toBe(false);
	});
});
