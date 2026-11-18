/**
 * M107: bonus dice, free gear and team marks. Master Plan (Schemer p81), Fortunate (p191), Crew Dog (p193–194), Seize the
 * Moment (Tactician p84), Plan of Action (Field Analyst p73), Eagle Eye (Sniper p82), All According to Plan (Schemer
 * p81), Little Details (Sleuth p47), The Notebook (Explorer p35), the Guide's Forage (p75), Tool Shed (p199), Well-Funded
 * (p200), Special Ops (p27), Wildcard Gear (Intruder p41), Wildcard Gadget (Inventor p78), Bag Full of Guns (Triggerman
 * p86), Trap Door (Hacker p38) and Lead (Pointman p42). Each rule is read from the packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { EFFECTS, abilitySource, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { useKey, usesLeft } from "../../../module/rules/feat-uses.js";
import { cutChallenges, notebookOpen, taskProgress } from "../../../module/rules/complex-tasks.js";
import { freePickFits, freePickSize } from "../../../module/rules/requested-gear.js";
import { itemSize } from "../../../module/rules/gear-codes.js";
import {
	EAGLE_EYE_FEET, SPECIAL_OPS_TRIP, WELL_FUNDED_PER_WEALTH, attributeChoices, bonusDiceGains, bonusDiceRefusal, eagleEyeFeet, homeCash,
	lentTrainingInForce, sceneKindThisRound, shorterTrip, withLentTraining
} from "../../../module/rules/team-marks.js";

const PACKS = fileURLToPath(new URL("../../../packs/src/", import.meta.url));
const doc = (path) => JSON.parse(readFileSync(`${PACKS}${path}.json`, "utf8"));

/** A class ability's rules, as a character holding it at a class level would have them. */
function abilityRules(file, name, { classLevel = 10, gained = 1, cell = {}, context = {} } = {}) {
	const definition = doc(`classes/${file}`).system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${file}:${name}`, definition, { options: [], numeral: 0, classLevel, gained, cell, optionCount: {} })], context);
}

/** Every rule of an ability, unresolved, with its ability's option keys. */
function writtenRules(file, name) {
	const definition = doc(`classes/${file}`).system.abilities.find((ability) => ability.name === name);
	return { rules: definition.rules ?? [], options: (definition.options ?? []).map((option) => option.key) };
}

/** A feat's or specialty's rules, worked out. */
function sourceOf(path, context = {}) {
	const item = doc(path);
	return sourceRules([abilitySource(`feat:${path}`, { name: item.name, rules: item.system.rules ?? [] }, {})], context);
}

/** A pack entry as freePickFits reads it. */
const entry = (name, type, system) => ({ name, type, system });

describe("M107 the packs: these abilities and feats are rules, not counters", () => {
	it("passes ruleProblems for every rule changed, and bumps their rules versions", () => {
		const abilities = [["schemer", "Master Plan"], ["schemer", "All According to Plan"], ["tactician", "Seize the Moment"], ["field-analyst", "Plan of Action"],
			["sniper", "Eagle Eye"], ["sleuth", "Little Details"], ["explorer", "The Notebook"], ["guide", "Forage"], ["intruder", "Wildcard Gear"],
			["inventor", "Wildcard Gadget"], ["triggerman", "Bag Full of Guns"], ["hacker", "Trap Door"], ["pointman", "Lead"]];
		for (const [file, name] of abilities) {
			const { rules, options } = writtenRules(file, name);
			expect(rules.length, name).toBeGreaterThan(0);
			for (const rule of rules) expect(ruleProblems(rule, { options }), `${name} ${rule.id}`).toEqual([]);
		}
		for (const path of ["feats/fortunate", "feats/crew-dog", "feats/tool-shed", "feats/well-funded", "specialties/special-ops"]) {
			for (const rule of doc(path).system.rules) expect(ruleProblems(rule), `${path} ${rule.id}`).toEqual([]);
		}
		expect(doc("classes/schemer").system.rulesVersion).toBeGreaterThanOrEqual(20);
		expect(doc("specialties/special-ops").system.rulesVersion).toBeGreaterThanOrEqual(2);
	});

	it("knows the new effect keys", () => {
		expect(EFFECTS.keyAttribute.scope).toBe("keyAttribute");
		expect(EFFECTS.notebookCut.scope).toBe("complexTask");
	});
});

describe("bonus dice (p81, p84, p191, p193–194)", () => {
	it("gives Master Plan the Int modifier's d4s for the scene, once a mission (p81)", () => {
		const [rule] = abilityRules("schemer", "Master Plan", { context: { mod: { int: 3 } } });
		expect(rule.bonusDice).toMatchObject({ die: 4, count: 3, lasts: "scene" });
		expect(rule.uses).toMatchObject({ per: "mission", max: 1 });
		expect(bonusDiceGains(rule.bonusDice, { holder: "a" })).toEqual([{ id: "a", die: 4, count: 3, lasts: "scene" }]);
		const [none] = abilityRules("schemer", "Master Plan", { context: { mod: { int: 0 } } });
		expect(bonusDiceRefusal(none.bonusDice)).toBe("noDice");
	});

	it("gives Fortunate a d4 and the GC one, a use for each Chance feat (p191)", () => {
		const [rule] = sourceOf("feats/fortunate", { featCount: { chance: 2 } });
		expect(rule.bonusDice).toMatchObject({ die: 4, count: 1, lasts: "scene", gc: 1 });
		expect(rule.uses).toMatchObject({ per: "session", max: 2 });
	});

	it("gives Crew Dog a d6 only aboard a vehicle with a crew of 3 or more (p193)", () => {
		const [rule] = sourceOf("feats/crew-dog");
		expect(rule.bonusDice).toMatchObject({ die: 6, count: 1, crew: 3 });
		expect(bonusDiceRefusal(rule.bonusDice, { crew: null })).toBe("notAboard");
		expect(bonusDiceRefusal(rule.bonusDice, { crew: 2 })).toBe("smallCrew");
		expect(bonusDiceRefusal(rule.bonusDice, { crew: 3 })).toBe("");
	});

	it("gives Seize the Moment 2 d6 to the Tactician and each teammate, in a fight, and flips the round (p84)", () => {
		const [rule] = abilityRules("tactician", "Seize the Moment");
		expect(rule.bonusDice).toMatchObject({ die: 6, count: 2, team: true, flip: true });
		expect(bonusDiceRefusal(rule.bonusDice, { combat: false })).toBe("noCombat");
		expect(bonusDiceRefusal(rule.bonusDice, { combat: true })).toBe("");
		expect(bonusDiceGains(rule.bonusDice, { holder: "t", teammates: ["a", "b", "t"] }).map((gain) => [gain.id, gain.count])).toEqual([["t", 2], ["a", 2], ["b", 2]]);
		expect(rule.uses).toMatchObject({ per: "combat", max: 1 });
	});

	it("flips the scene's kind only in the round declared (p84)", () => {
		expect(sceneKindThisRound({ dramatic: false, flipped: 3, round: 3 })).toBe(true);
		expect(sceneKindThisRound({ dramatic: true, flipped: 3, round: 3 })).toBe(false);
		expect(sceneKindThisRound({ dramatic: true, flipped: 3, round: 4 })).toBe(true);
		expect(sceneKindThisRound({ dramatic: false, flipped: null, round: null })).toBe(false);
	});
});

describe("Plan of Action (p73) and Eagle Eye (p82)", () => {
	it("marks the scene and prices the team's errors 1 die higher while the mark holds", () => {
		const rules = abilityRules("field-analyst", "Plan of Action");
		const action = rules.find((rule) => rule.kind === "action");
		expect(action).toMatchObject({ mark: "planOfAction", duration: "scene", uses: { per: "session", max: 1 } });
		const effects = rules.filter((rule) => rule.kind === "effect");
		expect(effects.map((rule) => [rule.key, rule.value, rule.teamScene])).toEqual([["errorCost", 1, true], ["missCost", 1, true]]);
		expect(ruleEffects(effects, "check", { marks: ["planOfAction"] }).effects.errorCost).toBe(1);
		expect(ruleEffects(effects, "check", { marks: [] }).effects.errorCost).toBeUndefined();
		expect(ruleEffects(effects, "attack", { marks: ["planOfAction"] }).effects.missCost).toBe(1);
	});

	it("spends and rolls an action die, adding 10 ft. a point to 2-handed firearms and hurled weapons for the scene", () => {
		const rules = abilityRules("sniper", "Eagle Eye", { context: { markValue: { eagleEye: 40 } } });
		expect(rules[0]).toMatchObject({ dice: 1, mark: "eagleEye", duration: "scene", markRoll: { scale: EAGLE_EYE_FEET }, uses: { per: "scene", max: 1 } });
		expect(eagleEyeFeet(4)).toBe(40);
		const range = rules.find((rule) => rule.key === "rangeAdd");
		expect(range.value).toBe(40);
		const rifle = { kind: "firearm", hands: 2 };
		expect(matchWhen(range.when, { marks: ["eagleEye"], weapon: rifle })).toBe(true);
		expect(matchWhen(range.when, { marks: ["eagleEye"], weapon: { kind: "firearm", hands: 1 } })).toBe(false);
		expect(matchWhen(range.when, { marks: ["eagleEye"], weapon: { kind: "hurled", hands: 1 } })).toBe(true);
		expect(matchWhen(range.when, { marks: [], weapon: rifle })).toBe(false);
	});
});

describe("All According to Plan (p81) and Little Details (p47)", () => {
	it("lets Int stand in for a check's key attribute, starting action dice times a session", () => {
		const [rule] = abilityRules("schemer", "All According to Plan", { context: { startingDice: 3 } });
		expect(rule).toMatchObject({ kind: "effect", key: "keyAttribute", value: ["int"], uses: { per: "session", max: 3 } });
		// A rule with uses is asked, so the check dialog offers it (module/actions/check.js keyAttributeSubstitutes).
		expect(ruleEffects([rule], "keyAttribute", {}).offered.map((entry) => entry.rule.value)).toEqual([["int"]]);
		expect(attributeChoices(["str"], ["int"])).toEqual([{ attribute: "str", substitute: false }, { attribute: "int", substitute: true }]);
		expect(attributeChoices(["int", "wis"], ["int"])).toEqual([{ attribute: "int", substitute: false }, { attribute: "wis", substitute: false }]);
		expect(attributeChoices(["dex"], ["luck"])).toHaveLength(1);
	});

	it("shares one pool between the free Smash and the free Disarm, Feint or Tire, once a round", () => {
		const rules = abilityRules("sleuth", "Little Details", { cell: { uses: 2 } });
		const smash = rules.find((rule) => rule.kind === "action");
		const moves = rules.find((rule) => rule.key === "actionTime");
		expect(smash.freeCheck).toEqual({ skill: "athletics", check: "smash" });
		expect(moves.value).toEqual({ actions: ["disarm", "feint", "tire"], time: "free" });
		expect(useKey(smash)).toBe(useKey(moves));
		const now = { session: "1", round: "c:1" };
		const records = [{ ref: useKey(smash), per: "round", epoch: "c:1", used: 1 }, { ref: useKey(smash), per: "session", epoch: "1", used: 1 }];
		expect(usesLeft(moves, records, now)).toBe(0);
		expect(usesLeft(moves, records, { ...now, round: "c:2" })).toBe(1);
	});
});

describe("The Notebook (p35)", () => {
	it("cuts a task's remaining Challenges by the starting action dice, completing it at 0", () => {
		const [rule] = abilityRules("explorer", "The Notebook", { context: { startingDice: 4 }, cell: { uses: 1 } });
		expect(rule).toMatchObject({ kind: "effect", key: "notebookCut", value: 4 });
		expect(cutChallenges(6, 4)).toEqual({ remaining: 2, cut: 4, complete: false });
		expect(cutChallenges(3, 4)).toEqual({ remaining: 0, cut: 4, complete: true });
		const success = { kind: "challenge", success: true };
		expect(taskProgress({ need: 6, cuts: [{ count: 4 }] }, [success]).complete).toBe(false);
		expect(taskProgress({ need: 6, cuts: [{ count: 4 }] }, [success, success]).complete).toBe(true);
		expect(taskProgress({ need: 3, cuts: [{ count: 4 }] }, []).complete).toBe(true);
		expect(taskProgress({ need: 3, cuts: [{ count: 4 }] }, []).cut).toBe(4);
	});

	it("is once a task, and only while it's going", () => {
		expect(notebookOpen({}, { complete: false }, "a")).toBe(true);
		expect(notebookOpen({ cuts: [{ by: "a" }] }, {}, "a")).toBe(false);
		expect(notebookOpen({ cuts: [{ by: "b" }] }, {}, "a")).toBe(true);
		expect(notebookOpen({}, { complete: true }, "a")).toBe(false);
	});
});

describe("free gear (p38, p41, p75, p78, p86, p199–200)", () => {
	it("finds Forage's stage, 2 items or a Caliber I pick from Level 7 (p75)", () => {
		expect(abilityRules("guide", "Forage", { gained: 1 })[0].forage).toEqual({ stage: 1 });
		expect(abilityRules("guide", "Forage", { gained: 2 })[0].forage).toEqual({ stage: 2 });
	});

	it("reads an entry's Size from its column", () => {
		expect(itemSize({ type: "weapon", system: { sizeHands: "T/1h" } })).toBe("T");
		expect(itemSize({ type: "kit", system: { size: "Small" } })).toBe("S");
		expect(itemSize({ type: "gear", system: { sizeHands: "—/—" } })).toBe("");
		expect(freePickSize(["T", "S"], 1)).toBe("T");
		expect(freePickSize(["T", "S"], 2)).toBe("S");
		expect(freePickSize(undefined, 2)).toBe("");
	});

	it("lets Wildcard Gear produce Tiny weapons, Electronic and Tradecraft gear or a gadget at the mission's Caliber (p41)", () => {
		const [rule] = abilityRules("intruder", "Wildcard Gear", { gained: 1 });
		const pick = rule.freePick;
		expect(pick.stage).toBe(1);
		const now = { missionCaliber: 2 };
		expect(freePickFits(entry("Holdout pistol", "weapon", { caliber: 2, category: "holdoutPistol", sizeHands: "F/1h" }), pick, now)).toBe(true);
		expect(freePickFits(entry("Assault rifle", "weapon", { caliber: 2, category: "assaultRifle", sizeHands: "S/2h" }), pick, now)).toBe(false);
		expect(freePickFits(entry("Bug", "gear", { caliber: 1, category: "E", sizeHands: "D/—" }), pick, now)).toBe(true);
		expect(freePickFits(entry("Bug", "gear", { caliber: 3, category: "E", sizeHands: "D/—" }), pick, now)).toBe(false);
		expect(freePickFits(entry("Lockpicks", "gear", { caliber: 1, category: "S", sizeHands: "D/—" }), pick, now), "not Security").toBe(false);
		expect(freePickFits(entry("Laser", "mechanism", { caliber: 2, sizeHands: "" }), pick, now)).toBe(true);
		const [late] = abilityRules("intruder", "Wildcard Gear", { gained: 2, classLevel: 20 });
		expect(freePickFits(entry("Assault rifle", "weapon", { caliber: 2, category: "assaultRifle", sizeHands: "S/2h" }), late.freePick, now)).toBe(true);
	});

	it("lets Wildcard Gadget produce one Mechanism at the mission's Caliber, in a Tiny Housing, Small from Level 10 (p78)", () => {
		const [rule] = abilityRules("inventor", "Wildcard Gadget", { gained: 1 });
		expect(freePickSize(rule.freePick.maxSize, rule.freePick.stage)).toBe("T");
		expect(freePickFits(entry("Laser", "mechanism", { caliber: 3 }), rule.freePick, { missionCaliber: 3 })).toBe(true);
		expect(freePickFits(entry("Laser", "mechanism", { caliber: 4 }), rule.freePick, { missionCaliber: 3 })).toBe(false);
		expect(freePickFits(entry("Bug", "gear", { caliber: 1, category: "E" }), rule.freePick, { missionCaliber: 3 })).toBe(false);
		expect(freePickSize(abilityRules("inventor", "Wildcard Gadget", { gained: 2 })[0].freePick.maxSize, 2)).toBe("S");
	});

	it("hands the Triggerman a bag full of guns at the mission's Caliber (p86)", () => {
		const [rule] = abilityRules("triggerman", "Bag Full of Guns");
		expect(freePickFits(entry("Bag full of guns", "gear", { caliber: 3, category: "R" }), rule.freePick, { missionCaliber: 3 })).toBe(true);
		expect(freePickFits(entry("Bag full of guns", "gear", { caliber: 2, category: "R" }), rule.freePick, { missionCaliber: 3 })).toBe(false);
		expect(rule.uses).toMatchObject({ per: "mission", max: 1 });
	});

	it("gives Trap Door a dossier or cover identity of Power Rating up to half the class level, rounded up (p38)", () => {
		const cover = (power) => entry("Cover identity", "gear", { caliber: 3, category: "T", powerRating: String(power) });
		const [three] = abilityRules("hacker", "Trap Door", { classLevel: 3 });
		expect(three.freePick.maxPower).toBe(2);
		expect(freePickFits(cover(2), three.freePick)).toBe(true);
		expect(freePickFits(cover(4), three.freePick)).toBe(false);
		expect(freePickFits(entry("Dossier", "gear", { caliber: 1, category: "T", powerRating: "1" }), three.freePick)).toBe(true);
		expect(freePickFits(entry("Bug", "gear", { caliber: 1, category: "E", powerRating: "1" }), three.freePick)).toBe(false);
		expect(abilityRules("hacker", "Trap Door", { classLevel: 7 })[0].freePick.maxPower).toBe(4);
		expect(abilityRules("hacker", "Trap Door", { classLevel: 19 })[0].freePick.maxPower).toBe(10);
	});

	it("finds Tool Shed a Grade III kit, and Well-Funded $200 × Wealth (p199–200)", () => {
		const [kit] = sourceOf("feats/tool-shed");
		expect(freePickFits(entry("Appraisal kit III", "kit", { caliber: 3, grade: 3 }), kit.freePick)).toBe(true);
		expect(freePickFits(entry("Appraisal kit II", "kit", { caliber: 2, grade: 2 }), kit.freePick)).toBe(false);
		expect(kit.uses).toMatchObject({ per: "mission", max: 1 });
		const [cash] = sourceOf("feats/well-funded");
		expect(cash.homeCash.per).toBe(WELL_FUNDED_PER_WEALTH);
		expect(homeCash(7)).toBe(1400);
		expect(homeCash(-2)).toBe(0);
	});

	it("cuts Special Ops' trip to ¾ of its time, rounded down (p27)", () => {
		const [rule] = sourceOf("specialties/special-ops");
		expect(rule.tripCut.scale).toBe(SPECIAL_OPS_TRIP);
		expect(shorterTrip(8 * 3600)).toBe(6 * 3600);
		expect(shorterTrip(3600 + 60 * 7)).toBe(50 * 60);
	});
});

describe("Lead (p42)", () => {
	it("shares a focus or proficiency for the session", () => {
		const [rule] = abilityRules("pointman", "Lead", { cell: { uses: 2 } });
		expect(rule.lendTraining).toBe(true);
		const flag = withLentTraining([], { kind: "proficiency", key: "rifle", from: "Pat", until: "3" });
		const both = withLentTraining(flag, { kind: "focus", key: "profession", focus: "Pilot", from: "Pat", until: "3" });
		expect(lentTrainingInForce(both, "3")).toEqual({ proficiencies: ["rifle"], focuses: { profession: ["Pilot"] } });
		expect(lentTrainingInForce(both, "4")).toEqual({ proficiencies: [], focuses: {} });
		expect(withLentTraining(both, { kind: "proficiency", key: "rifle", from: "Pat", until: "3" })).toHaveLength(2);
		expect(withLentTraining(both, { kind: "proficiency", key: "rifle", from: "Pat", until: "4" })).toHaveLength(1);
	});
});
