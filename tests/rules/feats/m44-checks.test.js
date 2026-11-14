import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { boxRef, heldAbilities, rollModifiers, ruleEffects, sourceRules, splitRules } from "../../../module/rules/feat-rules.js";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { canTake, checkTime, teamRollers } from "../../../module/rules/checks.js";
import { calculatedGain, keptNatural, taskChallengesWith } from "../../../module/rules/check-feats.js";
import { changeCard } from "../../../module/rules/check-card.js";
import { effectsOf, rulesOf, total } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** A character with levels in one class: their abilities' rules, as module/rules/agent.js works them out. */
function abilityRules(name, level, context = {}) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: {} }), context);
}

/** The check effects that apply with these boxes ticked (by their text). */
function tickedEffects(rules, context, texts) {
	const offered = ruleEffects(rules, "check", context).offered;
	const ticked = new Set(offered.filter((entry) => texts.includes(entry.text)).map((entry) => entry.ref));
	return ruleEffects(rules, "check", context, { ticked }).effects;
}

describe("checks rolled twice, Calculating and Complex Tasks (module/rules/check-feats.js)", () => {
	it("keeps the better of two rolls", () => {
		expect(keptNatural(7, 15)).toEqual({ natural: 15, other: 7, keptSecond: true });
		expect(keptNatural(12, 3)).toEqual({ natural: 12, other: 3, keptSecond: false });
		expect(keptNatural(9, 9).keptSecond).toBe(false);
	});

	it("counts the lowest boosting die as the value when that's more (p80)", () => {
		expect(calculatedGain([{ result: 2 }], 4)).toBe(2);
		expect(calculatedGain([{ result: 5 }], 4)).toBe(0);
		// Doubled dice: only the lower changes.
		expect(calculatedGain([{ result: 6 }, { result: 1 }], 3)).toBe(2);
		// An exploded die is one die with all its rolls.
		expect(calculatedGain([{ result: 6, exploded: true }, { result: 1 }, { result: 2 }], 4)).toBe(2);
		expect(calculatedGain([{ result: 1, active: false }, { result: 3 }], 3)).toBe(0);
		expect(calculatedGain([{ result: 1 }], undefined)).toBe(0);
		expect(calculatedGain([], 5)).toBe(0);
	});

	it("never cuts a Complex Task below 1 Challenge", () => {
		expect(taskChallengesWith(5, -2)).toBe(3);
		expect(taskChallengesWith(2, -3)).toBe(1);
		expect(taskChallengesWith(4, 0)).toBe(4);
	});
});

describe("taking 10 and 20, time and team checks (module/rules/checks.js)", () => {
	const base = { take: 20, allowed: true, error: 2 };

	it("lets taking 20 go with a wider error range only where a feat says (p202)", () => {
		expect(canTake(base).reason).toBe("error");
		expect(canTake({ ...base, take20Error: 2 }).allowed).toBe(true);
		expect(canTake({ ...base, error: 3, take20Error: 2 }).reason).toBe("error");
		// Taking 10 is never widened.
		expect(canTake({ ...base, take: 10, take20Error: 20 }).reason).toBe("error");
	});

	it("takes 20 in 15 times the time, and scales the time by a factor", () => {
		expect(checkTime({ count: 1, unit: "minute" }, { take: 20, take20Time: 15 })).toEqual({ count: 15, unit: "minute", multiplier: 15 });
		expect(checkTime({ count: 1, unit: "minute" }, { take: 20 }).count).toBe(20);
		expect(checkTime({ count: null, unit: "varies" }, { factor: 0.1 }).multiplier).toBeCloseTo(0.1);
		expect(checkTime({ count: 4, unit: "hour" }, { take: 10, take10Time: 1 }).count).toBe(4);
	});

	it("lets a stand-in's higher bonus roll for a team that needs everyone (p75, p83)", () => {
		const members = [{ id: "a", bonus: 3 }, { id: "b", bonus: 8 }, { id: "c", bonus: 6, standIn: true }];
		expect(teamRollers(members, "worst").map((m) => m.id)).toEqual(["c"]);
		expect(teamRollers(members, "best").map((m) => m.id)).toEqual(["b"]);
		expect(teamRollers([{ id: "a", bonus: 3, standIn: true }, { id: "b", bonus: 5 }], "worst").map((m) => m.id)).toEqual(["a"]);
	});
});

describe("asking several rules in one box (module/rules/feat-rules.js boxRef)", () => {
	const rules = [
		{ kind: "modifier", roll: "skill", field: "error", value: 1, box: "half", when: { ask: true }, text: "trade", ref: "ability:c:x/a", name: "X" },
		{ kind: "effect", key: "timeScale", value: 0.5, box: "half", when: { ask: true }, text: "trade", ref: "ability:c:x/b", name: "X" }
	];

	it("offers one box and applies every rule in it when ticked", () => {
		expect(boxRef(rules[0])).toBe("ability:c:x/box:half");
		expect(boxRef({ ref: "feat:f/a" })).toBe("feat:f/a");
		const offered = splitRules(rules, () => true, {}).offered;
		expect(offered.map((entry) => entry.ref)).toEqual(["ability:c:x/box:half"]);
		const ticked = new Set(["ability:c:x/box:half"]);
		expect(rollModifiers(rules, "skill", {}, { field: "error", ticked }).modifiers.map((m) => m.value)).toEqual([1]);
		expect(ruleEffects(rules, "check", {}, { ticked }).effects.timeScale).toBe(0.5);
	});
});

describe("only one option shortens an activity (p31, timeScale's bestSource merge)", () => {
	const cut = (ref, value) => ({ kind: "effect", key: "timeScale", value, ref, name: ref });

	it("multiplies an ability's own stages", () => {
		expect(ruleEffects([cut("ability:c:b/half", 0.5), cut("ability:c:b/quarter", 0.5)], "check", {}).effects.timeScale).toBe(0.25);
	});

	it("takes the best of two sources rather than their product", () => {
		const rules = [cut("ability:c:b/half", 0.5), cut("feat:charmer/time", 0.1)];
		expect(ruleEffects(rules, "check", {}).effects.timeScale).toBe(0.1);
		expect(ruleEffects([cut("ability:c:b/half", 0.5), cut("feat:x/time", 0.75)], "check", {}).effects.timeScale).toBe(0.5);
	});

	it("leaves the key out when nothing cuts the time", () => {
		expect(ruleEffects([], "check", {}).effects.timeScale).toBeUndefined();
	});
});

describe("the disposition condition (module/rules/feat-conditions.js)", () => {
	it("reads a targeted NPC's disposition, and asks with none", () => {
		expect(matchWhen({ disposition: ["neutral", "friendly"] }, { disposition: "friendly" })).toBe(true);
		expect(matchWhen({ disposition: ["neutral", "friendly"] }, { disposition: "hostile" })).toBe(false);
		expect(matchWhen({ disposition: ["neutral"] }, {})).toBeUndefined();
	});
});

describe("the checks feats (p191–211)", () => {
	it("Attention to Detail: take 20 at error 1–2 with no cap, and Cross-Check secret checks", () => {
		expect(effectsOf(rulesOf(["attention-to-detail"]), "check", { skill: "notice" }))
			.toEqual({ take20Error: 2, take20NoCap: true, secretCrossCheck: true });
	});

	it("Tracking Basics and Mastery: take 10 undoubled and 20 at any error with Tracking, synergy from Analysis", () => {
		const tracking = { skill: "survival", check: "tracking" };
		const rules = rulesOf(["tracking-basics", "tracking-mastery"], { context: { ranks: { analysis: 12 } } });
		const effects = effectsOf(rules, "check", tracking);
		expect(effects.mayTake).toEqual([10, 20]);
		expect(effects.take10NoDouble).toBe(true);
		expect(effects.take20Error).toBe(20);
		expect(effectsOf(rules, "check", { skill: "survival", check: "foraging" }).mayTake).toBeUndefined();
		expect(total(rules, "skill", tracking)).toBe(2);
		expect(effectsOf(rules, "check", { skill: "analysis", check: "forensics" }).taskChallenges).toBe(-1);
	});

	it("Forensic Genius: Complex Analysis Tasks need 2 fewer Challenges, Search gains Analysis synergy", () => {
		const rules = rulesOf(["forensic-genius"], { context: { ranks: { analysis: 10 } } });
		expect(effectsOf(rules, "check", { skill: "analysis", check: "decipher" }).taskChallenges).toBe(-2);
		expect(total(rules, "skill", { skill: "search", check: "perception" })).toBe(2);
	});

	it("Charmer and Hard Core: Influence in 1/10 the time with the right dispositions", () => {
		const influence = { skill: "impress", check: "influence" };
		expect(effectsOf(rulesOf(["charmer"]), "check", { ...influence, disposition: "intrigued" }).timeScale).toBe(0.1);
		expect(effectsOf(rulesOf(["charmer"]), "check", { ...influence, disposition: "hostile" }).timeScale).toBeUndefined();
		expect(effectsOf(rulesOf(["hard-core"]), "check", { ...influence, disposition: "hostile" }).timeScale).toBe(0.1);
	});

	it("False Start: taking 20 with the chosen feat's skills takes 15× the time", () => {
		const rules = rulesOf(["false-start"], { choices: { "false-start": "observer" } });
		expect(effectsOf(rules, "check", { skill: "search" }).take20Time).toBe(15);
		expect(effectsOf(rules, "check", { skill: "bluff" }).take20Time).toBeUndefined();
	});

	it("Clean and Polished: an error with a polished Possession the check is made with costs 1 more die", () => {
		// The item the check dialog's Made with picks, as the check's rule context carries it (module/actions/check-item.js).
		const item = { name: "Colt", possession: true, polished: true };
		expect(effectsOf(rulesOf(["clean-and-polished"]), "check", { skill: "mechanics", item }).errorCost).toBe(1);
		expect(effectsOf(rulesOf(["clean-and-polished"]), "check", { skill: "mechanics", item: { ...item, polished: false } }).errorCost).toBeUndefined();
	});
});

describe("the checks class abilities (p33–86)", () => {
	it("make Bluff or Notice checks active and roll Search, Cultures and Bureaucracy twice", () => {
		expect(effectsOf(abilityRules("Con Artist", 1), "check", { skill: "bluff" }).activeMode).toBe(true);
		expect(effectsOf(abilityRules("Field Analyst", 1), "check", { skill: "notice" }).activeMode).toBe(true);
		expect(effectsOf(abilityRules("Guide", 1), "check", { skill: "notice" }).activeMode).toBe(true);
		expect(effectsOf(abilityRules("Field Analyst", 8), "check", { skill: "search" }).rollTwice).toBe(true);
		expect(effectsOf(abilityRules("Field Analyst", 7), "check", { skill: "search" }).rollTwice).toBeUndefined();
		expect(effectsOf(abilityRules("Guide", 8), "check", { skill: "cultures" }).rollTwice).toBe(true);
		expect(effectsOf(abilityRules("Illuminatus", 8), "check", { skill: "bureaucracy" }).rollTwice).toBe(true);
	});

	it("Bookworm: Research in 1/2, 1/4 and 1/10 the time by stage", () => {
		const research = { skill: "investigation", check: "research" };
		expect(effectsOf(abilityRules("Explorer", 2), "check", research).timeScale).toBe(0.5);
		expect(effectsOf(abilityRules("Explorer", 11), "check", research).timeScale).toBe(0.25);
		expect(effectsOf(abilityRules("Explorer", 19), "check", research).timeScale).toBeCloseTo(0.1);
	});

	it("Short Con and All the Right Questions: error range for time, one box each stage", () => {
		// Outside a Complex Task and a conflict, as a check's dialog says, so Long Con isn't asked (M79).
		const impress = { skill: "impress", check: "influence", complexTask: "", conflict: null };
		const rules = abilityRules("Con Artist", 9);
		expect(ruleEffects(rules, "check", impress).offered.map((entry) => entry.text))
			.toEqual(["+1 error range for 1/2 the time", "+2 error range for 1/4 the time", "+3 error range for 1/10 the time"]);
		expect(tickedEffects(rules, impress, ["+2 error range for 1/4 the time"]).timeScale).toBe(0.25);
		expect(ruleEffects(abilityRules("Con Artist", 4), "check", impress).offered).toHaveLength(1);
		// Bright Idea is asked too, while the attribute isn't known (p73; M106). Plan of Action's pricier errors aren't,
		// with no plan's mark held (M107).
		expect(ruleEffects(abilityRules("Field Analyst", 7), "check", { skill: "search", marks: [] }).offered).toHaveLength(3);
		expect(ruleEffects(abilityRules("Field Analyst", 7), "check", { skill: "search", attribute: "str", marks: [] }).offered).toHaveLength(2);
	});

	it("All the Right Answers: Complex Tasks with its skills need Wis modifier fewer Challenges", () => {
		const rules = abilityRules("Field Analyst", 6, { mod: { wis: 3 } });
		expect(effectsOf(rules, "check", { skill: "investigation" }).taskChallenges).toBe(-3);
		expect(effectsOf(abilityRules("Field Analyst", 6, { mod: { wis: -1 } }), "check", { skill: "search" }).taskChallenges).toBe(0);
	});

	it("Friends in Low Places: Canvass Area in less time, and an asked Black Market", () => {
		expect(effectsOf(abilityRules("Guide", 9), "check", { skill: "investigation", check: "canvassArea" }).timeScale).toBeCloseTo(0.1);
		const market = abilityRules("Guide", 5);
		expect(ruleEffects(market, "check", { skill: "streetwise", check: "blackMarket" }).offered).toHaveLength(1);
		expect(tickedEffects(market, { skill: "streetwise", check: "blackMarket" }, ["Black Market where you've canvassed this mission: less time"]).timeScale).toBe(0.25);
	});

	it("Overland Shortcut, Interpreter and Trust Me…", () => {
		const guide = abilityRules("Guide", 6);
		expect(ruleEffects(guide, "knowledge", {}).offered.map((entry) => entry.text)).toEqual(["Navigating or finding your position: take 10"]);
		expect(effectsOf(abilityRules("Guide", 4), "actor", {}).teamStandIn).toEqual(["cultures", "streetwise", "survival"]);
		expect(effectsOf(abilityRules("Stuntman", 4), "actor", {}).teamStandIn).toEqual(["acrobatics", "athletics", "drive"]);
	});

	it("Behind Closed Doors: one box for +3 error and threat range on a Cha check", () => {
		const rules = abilityRules("Politico", 4);
		// Outside a conflict, which has a box of its own (M79).
		const context = { skill: "impress", attribute: "cha", conflict: null };
		const offered = [...rollModifiers(rules, "skill", context, { field: "threat" }).offered, ...rollModifiers(rules, "skill", context, { field: "error" }).offered];
		expect(new Set(offered.map((entry) => entry.ref)).size).toBe(1);
		const ticked = new Set([offered[0].ref]);
		expect(rollModifiers(rules, "skill", context, { field: "threat", ticked }).modifiers[0].value).toBe(3);
		expect(rollModifiers(rules, "skill", context, { field: "error", ticked }).modifiers[0].value).toBe(3);
		expect(rollModifiers(rules, "skill", { ...context, attribute: "wis" }, { field: "error" }).offered).toEqual([]);
	});

	it("Calculating, School of Hard Knocks and …I Know What I'm Doing", () => {
		expect(effectsOf(abilityRules("Schemer", 1, { mod: { int: 3 } }), "actor", {}).lowDieValue).toBe(3);
		expect(effectsOf(abilityRules("Stuntman", 8), "actor", {}).errorDie).toBe(1);
		const offered = ruleEffects(abilityRules("Stuntman", 8), "check", { skill: "athletics", attribute: "str" }).offered;
		expect(offered.map((entry) => entry.rule.key)).toContain("freeBoost");
		expect(ruleEffects(abilityRules("Stuntman", 8), "check", { skill: "athletics", attribute: "con" }).offered.map((entry) => entry.rule.key)).not.toContain("freeBoost");
	});

	it("Generous: a teammate's die boosts a roll once from each of them (p41)", () => {
		expect(effectsOf(abilityRules("Pointman", 1), "actor", {}).boostOthers).toBe(true);
		const state = { natural: 10, bonus: 5, dc: 20, threat: 20, error: 1, boostable: true, boosts: [], threatDice: 0, errorDice: 0 };
		const once = changeCard(state, { type: "boost", total: 4, helper: "Actor.p" });
		expect(once.boosts).toEqual([4]);
		expect(once.helpers).toEqual(["Actor.p"]);
		expect(changeCard(once, { type: "boost", total: 3, helper: "Actor.p" })).toBeNull();
		expect(changeCard(once, { type: "boost", total: 3 }).boosts).toEqual([4, 3]);
	});

	it("Meticulous asks for the key skill; Cleaning Crew gives Blend synergy", () => {
		expect(rollModifiers(abilityRules("Virtuoso", 1), "skill", { skill: "notice" }, { field: "error" }).offered[0].value).toBe(-2);
		expect(total(abilityRules("Cleaner", 7), "skill", { skill: "blend" })).toBe(3);
	});
});
