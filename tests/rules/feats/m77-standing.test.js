/**
 * M77: dispositions, threats and favors. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { HONORABLE, typedDc } from "../../../module/rules/check-card.js";
import { abilityKey, abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { startingDisposition } from "../../../module/rules/disposition.js";
import { heldAbilities, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { stackModifiers } from "../../../module/rules/modifiers.js";
import {
	NEUTRAL_OR_WORSE, SILVER_TONGUE, THREATEN_HURT, bonusInPlace, calledInDispositions, favorWaives, flooredLoss, honorablePenalized,
	hostileStartSteps, hurtByIn, hurtEnoughToThreaten, reachesUnhurt, teamCheckModifiers, threatenBar, withHurtBy
} from "../../../module/rules/standing.js";
import { timeOverrides } from "../../../module/rules/action-time.js";
import { maneuverTricks } from "../../../module/rules/maneuvers.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** One class's abilities as rule sources at a class level, with options picked as {ability, option}. */
function abilityRules(name, level, picks = [], context = {}) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: picks } }),
		{ startingDice: 3, classLevel: level, mod: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 2 }, ...context });
}

const notes = (rules) => rules.filter((entry) => entry.kind === "note").map((entry) => entry.text);
const named = (rules, name) => rules.filter((rule) => rule.name === name);
const offered = (rules, context) => ruleEffects(rules, "check", context).offered.map((entry) => entry.rule.key);

describe("M77 the Marks: characters with 2 or more feats of the tree start 2 grades worse (p192)", () => {
	it("names each Mark's tree, with no note left", () => {
		for (const [file, tree] of [["mark-of-conflict", "rangedCombat"], ["mark-of-strife", "unarmedCombat"], ["mark-of-turmoil", "meleeCombat"]]) {
			const rules = rulesOf([file]);
			expect(notes(rules), file).toEqual([]);
			expect(effectsOf(rules, "actor", {}).hostileStart, file).toEqual([{ tree, feats: 2, steps: 2 }]);
		}
	});

	it("counts only a character holding 2 or more feats of the tree, each Mark on its own", () => {
		const marks = [{ tree: "rangedCombat", feats: 2, steps: 2 }, { tree: "meleeCombat", feats: 2, steps: 2 }];
		expect(hostileStartSteps(marks, { rangedCombat: 1, meleeCombat: 1 })).toBe(0);
		expect(hostileStartSteps(marks, { rangedCombat: 2 })).toBe(2);
		expect(hostileStartSteps(marks, { rangedCombat: 3, meleeCombat: 2 })).toBe(4);
		expect(hostileStartSteps([], { rangedCombat: 5 })).toBe(0);
		expect(hostileStartSteps(undefined, {})).toBe(0);
	});

	it("starts the disposition 2 grades below Neutral, or nets out with a friendlier start (p459)", () => {
		expect(startingDisposition(0, 2)).toBe("unfriendly");
		expect(startingDisposition(1, 2)).toBe("aloof");
		expect(startingDisposition(2, 2)).toBe("neutral");
		expect(startingDisposition(0, 20)).toBe("adversarial");
		// As before M77: no worse start, and a negative count of better grades does nothing.
		expect(startingDisposition(2)).toBe("friendly");
		expect(startingDisposition(-3)).toBe("neutral");
	});
});

describe("M77 Threaten needs a hurt opponent within CQB Range (p363), unless Glint of Madness (p205)", () => {
	it("counts 5 vitality or 1 wound from one attack, or 5 damage on a standard character", () => {
		expect(THREATEN_HURT).toEqual({ vitality: 5, wounds: 1, damage: 5 });
		expect(hurtEnoughToThreaten({ kind: "special", vitality: 4 })).toBe(false);
		expect(hurtEnoughToThreaten({ kind: "special", vitality: 5 })).toBe(true);
		expect(hurtEnoughToThreaten({ kind: "special", vitality: 0, wounds: 1 })).toBe(true);
		expect(hurtEnoughToThreaten({ kind: "standard", damage: 4 })).toBe(false);
		expect(hurtEnoughToThreaten({ kind: "standard", damage: 5 })).toBe(true);
	});

	it("keeps who hurt the character for the combat it happened in", () => {
		const first = withHurtBy(null, "Actor.a", "c1");
		expect(first).toEqual({ combat: "c1", by: ["Actor.a"] });
		const both = withHurtBy(first, "Actor.b", "c1");
		expect(both.by).toEqual(["Actor.a", "Actor.b"]);
		expect(withHurtBy(both, "Actor.a", "c1").by).toEqual(["Actor.a", "Actor.b"]);
		expect(hurtByIn(both, "Actor.b", "c1")).toBe(true);
		expect(hurtByIn(both, "Actor.b", "c2"), "another fight").toBe(false);
		expect(withHurtBy(both, "Actor.c", "c2")).toEqual({ combat: "c2", by: ["Actor.c"] });
		expect(hurtByIn(undefined, "Actor.a", "")).toBe(false);
	});

	it("bars an unhurt target, and one past CQB Range even with Glint of Madness", () => {
		expect(threatenBar({ hurt: false, feet: 10, cqb: 30 })).toBe("unhurt");
		expect(threatenBar({ hurt: true, feet: 10, cqb: 30 })).toBe(null);
		expect(threatenBar({ hurt: false, unhurtAllowed: true, feet: 30, cqb: 30 })).toBe(null);
		expect(threatenBar({ hurt: true, unhurtAllowed: true, feet: 35, cqb: 30 })).toBe("range");
		expect(threatenBar({ hurt: true, feet: null, cqb: 30 }), "no map distance").toBe(null);
		const glint = rulesOf(["glint-of-madness"]);
		expect(notes(glint)).toEqual([]);
		expect(effectsOf(glint, "actor", {}).threatenUnhurt).toBe(true);
	});

	// Review: the book's other ways to threaten an uninjured opponent, which the hurt bar mustn't stop.
	it("lets CQB Mastery with a readied ranged weapon, One Warning and Stare Down threaten an unhurt opponent (p182, p189, p68)", () => {
		const cqb = rulesOf(["cqb-mastery"]);
		expect(effectsOf(cqb, "actor", { armed: [{ kind: "pistol", ranged: true }] }).threatenUnhurt).toBe(true);
		expect(effectsOf(cqb, "actor", { armed: [{ kind: "knife", ranged: false }] }).threatenUnhurt, "no ranged weapon readied").toBeUndefined();
		const [warning] = maneuverTricks(rulesOf(["spirit-moves"]), "threaten");
		expect(warning.key).toBe("oneWarning");
		expect(reachesUnhurt(warning)).toBe(true);
		const ploy = abilityKey("Ploy");
		const stareDown = timeOverrides(abilityRules("Brawler", 3, [{ ability: ploy, option: "stareDown" }]), "threaten", "half");
		expect(stareDown.map((rule) => [rule.value.time, reachesUnhurt(rule)])).toEqual([["free", true]]);
		// Nothing else reaches the unhurt, and only a Threaten's trick may say so.
		expect(reachesUnhurt({ kind: "trick", key: "fakeOut", actions: ["feint"] })).toBe(false);
		expect(reachesUnhurt(null)).toBe(false);
		expect(ruleProblems({ kind: "trick", key: "x", text: "X", actions: ["feint"], unhurt: true })).toContain("only a Threaten's trick reaches the unhurt");
		expect(ruleProblems({ kind: "trick", key: "x", text: "X", actions: ["threaten"], unhurt: true })).toEqual([]);
	});
});

describe("M77 Hostile Negotiator (p72)", () => {
	it("offers Intimidate's bonus on Manipulate and Networking against a Neutral or worse target, from Level 6", () => {
		expect(NEUTRAL_OR_WORSE).toEqual(["neutral", "aloof", "unfriendly", "hostile", "adversarial"]);
		const rules = named(abilityRules("Counter-Terrorist", 6), "Hostile Negotiator");
		expect(notes(rules)).toEqual([]);
		expect(offered(rules, { skill: "manipulate", disposition: "hostile" })).toEqual(["skillBonusFrom"]);
		expect(offered(rules, { skill: "networking", disposition: undefined }), "no target: asked").toEqual(["skillBonusFrom"]);
		expect(offered(rules, { skill: "networking", disposition: "friendly" })).toEqual([]);
		expect(offered(rules, { skill: "impress", disposition: "hostile" })).toEqual([]);
		expect(named(abilityRules("Counter-Terrorist", 5), "Hostile Negotiator")).toEqual([]);
		const ticked = ruleEffects(rules, "check", { skill: "manipulate", disposition: "neutral" }, { ticked: new Set(rules.map((rule) => rule.ref)) });
		expect(ticked.effects.skillBonusFrom).toEqual(["intimidate"]);
	});

	it("puts the other bonus in place of the check's own, a penalty when it's worse", () => {
		expect(bonusInPlace(4, 9)).toBe(5);
		expect(bonusInPlace(6, 3)).toBe(-3);
	});
});

describe("M77 Favor for a Favor (p33, p36)", () => {
	it("is a box on Bribe checks, as many times a mission as the starting dice, for the Advocate and the Faceman", () => {
		for (const [cls, ability, level] of [["Advocate", "Small Steps", 6], ["Faceman", "Masks", 4]]) {
			const rules = named(abilityRules(cls, level, [{ ability: abilityKey(ability), option: "favorForAFavor" }]), ability);
			const favor = rules.find((rule) => rule.key === "favorBribe");
			expect(favor.uses, cls).toEqual({ per: "mission", max: 3 });
			expect(notes(rules).some((text) => /Favor for a Favor/.test(text)), cls).toBe(false);
			expect(offered(rules, { skill: "streetwise", check: "bribe" }), cls).toEqual(["favorBribe"]);
			expect(offered(rules, { skill: "bureaucracy", check: "bribe" }), cls).toEqual(["favorBribe"]);
			expect(offered(rules, { skill: "impress", check: "influence" }), cls).toEqual([]);
		}
	});

	it("waives an honorable target's penalty only when the target is honorable", () => {
		expect(favorWaives(null, true)).toBe(null);
		expect(favorWaives({ dice: 2 }, true)).toEqual({ dice: 2 });
		expect(favorWaives({ dice: 0, applied: true }, false)).toEqual({ dice: 0, applied: true });
		const waived = favorWaives({ dice: 0, applied: true }, true);
		expect(waived).toEqual({ dice: 0, applied: true, waived: true });
		expect(honorablePenalized({ applied: true })).toBe(true);
		expect(honorablePenalized(waived)).toBe(false);
		expect(honorablePenalized(null)).toBe(false);
		// A card's typed DC takes back only a penalty that counted (p165: DC +15).
		expect(HONORABLE.dc).toBe(15);
		expect(typedDc({ dc: 35, honorable: { applied: true } })).toBe(20);
		expect(typedDc({ dc: 20, honorable: waived })).toBe(20);
	});
});

describe("M77 Silver Tongue (p207)", () => {
	it("costs the loser of a seduction 1 temporary Wisdom, never below 6", () => {
		const rules = rulesOf(["silver-tongue"]);
		expect(notes(rules)).toEqual([]);
		expect(effectsOf(rules, "actor", {}).seductionToll).toBe(1);
		expect(SILVER_TONGUE).toEqual({ attribute: "wis", amount: 1, floor: 6 });
		expect(flooredLoss(12, 1, 6)).toBe(1);
		expect(flooredLoss(7, 1, 6)).toBe(1);
		expect(flooredLoss(6, 1, 6)).toBe(0);
		expect(flooredLoss(4, 1, 6)).toBe(0);
	});
});

describe("M77 Security Detail (p79)", () => {
	it("calls in bodyguards Supportive toward the Politico and Friendly toward each teammate", () => {
		const rules = named(abilityRules("Politico", 6), "Security Detail");
		const action = rules.find((rule) => rule.kind === "action");
		expect(action.callIn).toEqual({ npc: "Bodyguard", tier: 2, lasts: "mission", dispositions: { owner: "supportive", team: "friendly" } });
		expect(notes(rules).join(" ")).not.toMatch(/Supportive|Friendly/);
		expect(calledInDispositions("p", ["p", "a", "b", "a"], action.callIn.dispositions)).toEqual([
			{ actor: "p", grade: "supportive", start: "" }, { actor: "a", grade: "friendly", start: "" }, { actor: "b", grade: "friendly", start: "" }
		]);
		expect(calledInDispositions("p", ["a"], {})).toEqual([]);
	});
});

describe("M77 teammates' checks: Follow My Lead (p36) and Cleaning Crew (p69)", () => {
	it("gives a disguised teammate the Faceman's Cha modifier as insight with Falsify/Disguise, at least +1", () => {
		const pick = [{ ability: abilityKey("Masks"), option: "followMyLead" }];
		const [lead] = named(abilityRules("Faceman", 4, pick), "Masks").filter((rule) => rule.key === "teamCheck");
		expect(lead.value).toBe(2);
		expect(lead.team).toEqual({ check: "falsify.disguise", type: "insight", senses: true });
		const [low] = named(abilityRules("Faceman", 4, pick, { mod: { cha: -1 } }), "Masks").filter((rule) => rule.key === "teamCheck");
		expect(low.value).toBe(1);
		const offer = { name: "Masks", value: lead.value, team: lead.team, feet: null, perceives: true };
		expect(teamCheckModifiers([offer], { skill: "falsify", check: "falsify.disguise" })).toEqual([{ label: "feat", name: "Masks", type: "insight", value: 2 }]);
		expect(teamCheckModifiers([offer], { skill: "falsify", check: "falsify.forgery" })).toEqual([]);
		expect(teamCheckModifiers([{ ...offer, perceives: false }], { skill: "falsify", check: "falsify.disguise" }), "not present").toEqual([]);
	});

	it("gives teammates within 30 ft. of the Cleaner ½ the class level as synergy with Blend", () => {
		const rules = named(abilityRules("Cleaner", 9), "Cleaning Crew");
		expect(notes(rules)).toEqual([]);
		const team = rules.find((rule) => rule.key === "teamCheck");
		expect(team.value).toBe(4);
		const offer = (feet) => ({ name: "Cleaning Crew", value: team.value, team: team.team, feet, perceives: true });
		expect(teamCheckModifiers([offer(30)], { skill: "blend", check: "blend.stealth" })).toEqual([{ label: "feat", name: "Cleaning Crew", type: "synergy", value: 4 }]);
		expect(teamCheckModifiers([offer(35)], { skill: "blend", check: "blend.stealth" })).toEqual([]);
		expect(teamCheckModifiers([offer(null)], { skill: "blend", check: "blend.stealth" }), "no distance to read").toEqual([]);
		// Two Cleaners' synergy doesn't add up: the best counts.
		const two = teamCheckModifiers([offer(10), { ...offer(10), value: 3 }], { skill: "blend", check: null });
		expect(stackModifiers(two).total).toBe(4);
	});

	it("is copied into the Pointman's and Schemer's cross-class lists", () => {
		for (const name of ["Pointman", "Schemer"]) {
			const text = JSON.stringify(CLASSES.find((entry) => entry.name === name));
			expect(text, name).toContain("\"key\":\"favorBribe\"");
			expect(text, name).not.toContain("Follow My Lead: a disguised teammate");
		}
	});
});
