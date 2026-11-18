/**
 * M63: quicker checks. Cutting a check's time to its minimum (module/rules/check-time.js), only one option cutting it
 * at a time, and the feats and class abilities that cut it, read from the packs and held to their pages.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ASSISTANCE_STAGES, assistanceRules, cutTime, oneTimeCut, ruleTimes, wholeTime } from "../../module/rules/check-time.js";
import { checkTime } from "../../module/rules/checks.js";
import { abilityKey, abilityLevels, legacyAbilities } from "../../module/rules/classes.js";
import { matchWhen } from "../../module/rules/feat-conditions.js";
import { boxRef, heldAbilities, rollModifiers, ruleEffects, sourceRules } from "../../module/rules/feat-rules.js";
import { ruleProblems } from "../../module/rules/rule-problems.js";
import { effectsOf, rulesOf } from "./feats/feat-data.js";

const DIR = fileURLToPath(new URL("../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** A character with levels in one class and the options picked, as module/rules/agent.js reads them. */
function abilityRules(name, level, { picks = [] } = {}) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: picks } }), {});
}

/** The check's time with its rules' effects, as module/actions/check.js passes them (ruleTimes). */
const timed = (time, effects) => checkTime(time, ruleTimes(effects, { take10Time: 2, factor: 1 }));

const minutes = (count) => ({ count, unit: "minute" });
const hours = (count) => ({ count, unit: "hour" });

describe("cutting a check's time (p31, p42, p70)", () => {
	it("works it out in rounds, rounded down, and tells it in the largest whole unit", () => {
		expect(cutTime(minutes(1), 0.5)).toEqual({ count: 5, unit: "full" });
		expect(cutTime(minutes(1), 0.25)).toEqual({ count: 2, unit: "full" });
		expect(cutTime(hours(1), 0.25)).toEqual({ count: 15, unit: "minute" });
		expect(cutTime(hours(1), 0.1)).toEqual({ count: 6, unit: "minute" });
		expect(cutTime({ count: 1, unit: "day" }, 0.5)).toEqual({ count: 12, unit: "hour" });
		expect(cutTime(minutes(10), 0.1)).toEqual({ count: 1, unit: "minute" });
	});

	it("never goes under its minimum, 1 round unless a rule says, nor past the time it was", () => {
		expect(cutTime({ count: 3, unit: "full" }, 0.1)).toEqual({ count: 1, unit: "full" });
		expect(cutTime(hours(1), 0.1, { min: 600 })).toEqual({ count: 10, unit: "minute" });
		// A minimum longer than the check never lengthens it.
		expect(cutTime(minutes(1), 0.5, { min: 300 })).toEqual({ count: 1, unit: "minute" });
		expect(cutTime(minutes(1), 0.25, { up: true })).toEqual({ count: 3, unit: "full" });
	});

	it("leaves a round or less alone, and a time that varies to its multiplier", () => {
		expect(cutTime({ count: 1, unit: "half" }, 0.5)).toEqual({ count: 1, unit: "half" });
		expect(cutTime({ count: 1, unit: "full" }, 0.1)).toEqual({ count: 1, unit: "full" });
		expect(cutTime({ count: null, unit: "varies" }, 0.5)).toBeNull();
	});

	it("takes a full action down to a half when the minimum is a half action (Booby Trap, p40)", () => {
		expect(cutTime({ count: 1, unit: "full" }, 0.5, { min: 3 })).toEqual({ count: 1, unit: "half" });
		expect(cutTime({ count: 1, unit: "half" }, 0.5, { min: 3 })).toEqual({ count: 1, unit: "half" });
		expect(cutTime({ count: 2, unit: "full" }, 0.5, { min: 3 })).toEqual({ count: 1, unit: "full" });
		expect(wholeTime(3)).toEqual({ count: 1, unit: "half" });
		expect(cutTime(minutes(1), 1)).toBeNull();
	});

	it("checkTime cuts with it, keeps lengthening as before, and notes a varying time's minimum", () => {
		expect(checkTime(minutes(1), { factor: 0.5 })).toEqual({ count: 5, unit: "full", multiplier: 0.5 });
		expect(checkTime(minutes(1), { take: 10 })).toEqual({ count: 2, unit: "minute", multiplier: 2 });
		expect(checkTime(minutes(3), { take: 10, factor: 0.25 })).toEqual({ count: 15, unit: "full", multiplier: 0.5 });
		expect(checkTime({ count: null, unit: "varies" }, { factor: 0.25, min: 600 })).toEqual({ count: null, unit: "varies", multiplier: 0.25, atLeast: 600 });
		expect(checkTime({ count: null, unit: "varies" }, { factor: 0.25 })).toEqual({ count: null, unit: "varies", multiplier: 0.25 });
	});

	it("wholeTime tells seconds in the largest unit that holds them", () => {
		expect(wholeTime(300)).toEqual({ count: 5, unit: "minute" });
		expect(wholeTime(3600)).toEqual({ count: 1, unit: "hour" });
		expect(wholeTime(18)).toEqual({ count: 3, unit: "full" });
	});
});

describe("only one option cuts the time (p31)", () => {
	const rules = [
		{ ref: "a/halfError", box: "half", kind: "modifier", value: 1 },
		{ ref: "a/halfTime", box: "half", kind: "effect", key: "timeScale", value: 0.5 },
		{ ref: "a/quarterTime", box: "quarter", kind: "effect", key: "timeScale", value: 0.25 },
		{ ref: "b/s1Time", box: "s1", kind: "effect", key: "timeScale", value: 0.5 },
		{ ref: "c/other", kind: "modifier", value: 2 }
	];
	it("keeps the ticked box that cuts it most, and any box that doesn't cut it", () => {
		const kept = oneTimeCut(new Set(["a/box:half", "a/box:quarter", "b/box:s1", "c/other"]), rules, boxRef);
		expect([...kept].sort()).toEqual(["a/box:quarter", "c/other"]);
		const one = new Set(["a/box:half", "c/other"]);
		expect(oneTimeCut(one, rules, boxRef)).toBe(one);
	});

	it("Short Con's stages, ticked together, leave only the deepest cut and its error range (p70)", () => {
		const shortCon = abilityRules("Con Artist", 20);
		// Outside a Complex Task and a conflict, as a check's dialog says, so Long Con isn't asked (M79).
		const context = { skill: "impress", complexTask: "", conflict: null };
		const offered = ruleEffects(shortCon, "check", context).offered.map((entry) => entry.ref);
		expect(offered).toHaveLength(3);
		const ticked = oneTimeCut(new Set(offered), shortCon, boxRef);
		expect(ticked.size).toBe(1);
		expect(ruleEffects(shortCon, "check", context, { ticked }).effects.timeScale).toBe(0.1);
		expect(rollModifiers(shortCon, "skill", context, { field: "error", ticked }).modifiers.map((entry) => entry.value)).toEqual([3]);
		expect(shortCon.some((rule) => rule.kind === "note" && /Short Con trade/.test(rule.text))).toBe(false);
	});
});

describe("feats that cut the time (M63)", () => {
	it("Simply Irresistible halves Impress and Networking checks (p207)", () => {
		const rules = rulesOf(["simply-irresistible"]);
		expect(effectsOf(rules, "check", { skill: "networking" }).timeScale).toBe(0.5);
		expect(effectsOf(rules, "check", { skill: "bluff" }).timeScale).toBeUndefined();
		expect(timed(hours(1), effectsOf(rules, "check", { skill: "impress" }))).toMatchObject({ count: 30, unit: "minute" });
	});

	it("Mark of a Professional halves the chosen feat's unopposed checks, asked when it can't tell (p202)", () => {
		const rules = rulesOf(["mark-of-a-professional"], { choices: { "mark-of-a-professional": "techie" } });
		expect(effectsOf(rules, "check", { skill: "computers", opposed: false }).timeScale).toBe(0.5);
		expect(effectsOf(rules, "check", { skill: "computers", opposed: true }).timeScale).toBeUndefined();
		expect(effectsOf(rules, "check", { skill: "notice", opposed: false }).timeScale).toBeUndefined();
		expect(ruleEffects(rules, "check", { skill: "electronics" }).offered.map((entry) => entry.text)).toEqual(["An unopposed check: half the time"]);
	});

	it("an `opposed` condition reads the context, undefined when it can't tell", () => {
		expect(matchWhen({ opposed: false }, { opposed: false })).toBe(true);
		expect(matchWhen({ opposed: false }, { opposed: true })).toBe(false);
		expect(matchWhen({ opposed: false }, {})).toBeUndefined();
	});
});

describe("class abilities that cut the time (M63)", () => {
	it("Bookworm's research takes at least 5 minutes (p35)", () => {
		const effects = effectsOf(abilityRules("Explorer", 20), "check", { skill: "investigation", check: "research" });
		expect(effects).toMatchObject({ timeScale: 0.1, timeMin: 300 });
		expect(timed(hours(1), effects)).toMatchObject({ count: 6, unit: "minute" });
		expect(timed(minutes(30), effects)).toMatchObject({ count: 5, unit: "minute" });
	});

	it("Friends in Low Places: a Canvass Area takes at least 10 minutes, a Black Market check 1 hour (p74–75)", () => {
		const rules = abilityRules("Guide", 20);
		expect(effectsOf(rules, "check", { skill: "investigation", check: "canvassArea" })).toMatchObject({ timeScale: 0.1, timeMin: 600 });
		const market = { skill: "streetwise", check: "blackMarket" };
		const [box] = ruleEffects(rules, "check", market).offered;
		expect(ruleEffects(rules, "check", market, { ticked: new Set([box.ref]) }).effects).toMatchObject({ timeScale: 0.1, timeMin: 3600 });
	});

	it("Booby Trap halves sabotage, and a Security check setting a trap when asked, to a half action at least (p40)", () => {
		const rules = abilityRules("Intruder", 20, { picks: [{ ability: abilityKey("Criminal Mind"), option: "boobyTrap" }] });
		expect(effectsOf(rules, "check", { skill: "mechanics", check: "sabotage" })).toMatchObject({ timeScale: 0.5, timeMin: 3 });
		const trap = { skill: "security", check: "installation" };
		expect(ruleEffects(rules, "check", trap).offered.map((entry) => entry.text)).toEqual(["Setting a trap: half the time"]);
		expect(effectsOf(abilityRules("Intruder", 20), "check", { skill: "mechanics", check: "sabotage" }).timeScale).toBeUndefined();
	});

	it("10-Second Solution's natural 20 also halves the time, from one use (p45)", () => {
		const rules = abilityRules("Scientist", 20);
		const context = { attribute: "int" };
		const offered = ruleEffects(rules, "check", context).offered.filter((entry) => /10-Second/.test(entry.text));
		expect(offered).toHaveLength(1);
		const effects = ruleEffects(rules, "check", context, { ticked: new Set([offered[0].ref]) }).effects;
		expect(effects).toMatchObject({ autoNatural20: true, timeScale: 0.5 });
		const pools = rules.filter((rule) => rule.uses?.pool === "tenSecondSolution");
		expect(pools.map((rule) => rule.id).sort()).toEqual(["time", "twenty"]);
	});

	it("By Any Means: taking 10 with a chosen skill doesn't double the time (p32)", () => {
		const rules = abilityRules("Advocate", 20, { picks: [{ ability: abilityKey("By Any Means"), option: "bluff" }] });
		expect(effectsOf(rules, "check", { skill: "bluff" }).take10NoDouble).toBe(true);
		expect(effectsOf(rules, "check", { skill: "notice" }).take10NoDouble).toBeUndefined();
	});

	it("Assistance's stage rises at Levels 11 and 19 (p42)", () => {
		const stage = (level) => effectsOf(abilityRules("Pointman", level), "actor", {}).assistance;
		expect([stage(1), stage(2), stage(11), stage(19)]).toEqual([undefined, 1, 2, 3]);
	});

	it("a teammate's Assistance offers a box a stage, rounding up to its minimum (p42)", () => {
		const rules = assistanceRules(2, { id: "pm", name: "Pat's Assistance", text: (entry) => `+${entry.error} for ${entry.scale}` });
		const offered = ruleEffects(rules, "check", {}).offered;
		expect(offered.map((entry) => entry.text)).toEqual(["+1 for 0.5", "+2 for 0.25"]);
		const ticked = new Set([offered[1].ref]);
		const effects = ruleEffects(rules, "check", {}, { ticked }).effects;
		expect(effects).toMatchObject({ timeScale: 0.25, timeRoundUp: true, timeMin: 300 });
		expect(rollModifiers(rules, "skill", {}, { field: "error", ticked }).modifiers.map((entry) => entry.value)).toEqual([2]);
		expect(timed(hours(1), effects)).toMatchObject({ count: 15, unit: "minute" });
		expect(timed(minutes(10), effects)).toMatchObject({ count: 5, unit: "minute" });
		expect(ASSISTANCE_STAGES.at(-1)).toMatchObject({ error: 3, scale: 0.1, min: 6 });
		for (const rule of rules) expect(ruleProblems(rule)).toEqual([]);
	});

	it("leaves no time notes these rules now cover", () => {
		const notes = CLASSES.flatMap((doc) => doc.system.abilities.flatMap((entry) => entry.rules ?? []))
			.filter((rule) => rule.kind === "note").map((rule) => rule.text);
		for (const gone of [/Pick one (Short Con )?trade/, /Research cut this way/, /Booby Trap: sabotage/, /^The check takes half the time/, /Raise a teammate's check's error range/, /Taking 10 with the chosen skills/]) {
			expect(notes.some((text) => gone.test(text))).toBe(false);
		}
	});
});

describe("ruleTimes (p35, p70, p197, p202, p209)", () => {
	it("leaves the time alone without the rules", () => {
		expect(ruleTimes({}, { take10Time: 2, factor: 1 })).toEqual({ take10Time: 2, take20Time: 20, factor: 1, up: false });
	});

	it("takes 10 undoubled and 20 in fewer times (Tracking Basics, False Start, p202, p209)", () => {
		expect(ruleTimes({ take10NoDouble: true, take20Time: 15 }, { take10Time: 4, factor: 1 })).toMatchObject({ take10Time: 1, take20Time: 15 });
	});

	it("multiplies the factor by the cut and the target's lengthening, with a minimum and rounding (p35, p70, p197)", () => {
		expect(ruleTimes({ timeScale: 0.5, aimedTime: 3, timeMin: 300, timeRoundUp: true }, { take10Time: 2, factor: 3 }))
			.toEqual({ take10Time: 2, take20Time: 20, factor: 4.5, min: 300, up: true });
	});
});
