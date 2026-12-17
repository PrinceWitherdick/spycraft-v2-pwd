/**
 * M109: combat and social class abilities. Dead to Rights and Battle Cry (Grunt p74), First Strike (Counter-Terrorist
 * p72), Diplomatic Solution (Politico p79), Cool Customer (Con Artist p70), Bald-Faced Lie's save and 1,000 Faces
 * (Faceman p36–37), Final Deduction and Global Search (Sleuth p48), "Abort!" (Snoop p50), Spirit Basics' absorb (p189)
 * and Venomous Dialogue (p207). Each rule is read from the packs and held to its page.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { campaignStress } from "../../../module/rules/campaign-qualities.js";
import { allowedActions, cardOutcome, changeCard } from "../../../module/rules/check-card.js";
import {
	abortDue, absorbAmount, absorbedHits, battleCryDc, crushedNow, dauntedTypes, firstStrikeRefusal, firstStrikeRise, lieNoteKey, lieSaveDc, lieSaveDue,
	maximumDamage, stressScale
} from "../../../module/rules/class-abilities.js";
import {
	diplomacyDc, diplomacyTargets, everyonePlacated, placatedCount, placatedNow, placatedTargets
} from "../../../module/rules/class-options.js";
import { EFFECTS, abilitySource, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { deductionThisSession, deductionTier, globalSearchHours } from "../../../module/rules/sizing-up.js";
import { rulesOf } from "./feat-data.js";

const PACKS = fileURLToPath(new URL("../../../packs/src/", import.meta.url));
const doc = (path) => JSON.parse(readFileSync(`${PACKS}${path}.json`, "utf8"));

/** A class ability's rules, as a character holding it at a class level would have them. */
function abilityRules(file, name, { classLevel = 10, gained = 1, context = {}, cell = {} } = {}) {
	const definition = doc(`classes/${file}`).system.abilities.find((ability) => ability.name === name);
	return sourceRules([abilitySource(`ability:${file}:${name}`, definition, { options: [], numeral: 1, classLevel, gained, cell, optionCount: {} })], context);
}

/** Every rule of an ability, unresolved. */
const writtenRules = (file, name) => doc(`classes/${file}`).system.abilities.find((ability) => ability.name === name).rules ?? [];

/** A card for an active check. */
const card = (state = {}) => ({
	natural: 12, bonus: 5, cap: 30, threat: 20, error: 1, dc: 15, take: 0, mode: "active",
	boostable: true, threatCost: 1, boosts: [], threatDice: 0, errorDice: 0, ...state
});

const OWNER = { isGM: false, ownsRoller: true, hasOpponent: false, seesCard: true };
const TEAMMATE = { isGM: false, ownsRoller: false, hasOpponent: true, seesCard: true };

describe("M109 the packs: these abilities and feats are rules, not counters", () => {
	const ABILITIES = [
		["grunt", "Dead to Rights"], ["grunt", "Battle Cry"], ["counter-terrorist", "First Strike"], ["politico", "Diplomatic Solution"],
		["con-artist", "Cool Customer"], ["faceman", "1,000 Faces"], ["faceman", "Bald-Faced Lie"], ["sleuth", "Global Search"],
		["sleuth", "Final Deduction"], ["snoop", "\"Abort!\""]
	];

	it("passes ruleProblems for every rule changed, with its effects declared", () => {
		for (const [file, name] of ABILITIES) {
			const rules = writtenRules(file, name);
			expect(rules.length, name).toBeGreaterThan(0);
			for (const rule of rules) expect(ruleProblems(rule, {}), `${file} ${rule.id}`).toEqual([]);
		}
		for (const file of ["spirit-basics", "venomous-dialogue"]) {
			for (const rule of doc(`feats/${file}`).system.rules) expect(ruleProblems(rule, {}), `${file} ${rule.id}`).toEqual([]);
		}
		for (const key of ["deadToRights", "flatFootedKept", "coolStandard", "abortError", "absorbLethal", "tauntCrush"]) expect(EFFECTS[key], key).toBeTruthy();
	});

	it("keeps the rules' ids and the uses they spend", () => {
		const ids = [["grunt", "Dead to Rights", "deadToRights"], ["grunt", "Battle Cry", "battleCry"], ["counter-terrorist", "First Strike", "firstStrike"],
			["politico", "Diplomatic Solution", "diplomaticSolution"], ["con-artist", "Cool Customer", "coolCustomer"], ["faceman", "1,000 Faces", "persona"],
			["faceman", "Bald-Faced Lie", "baldFacedLie"], ["sleuth", "Global Search", "globalSearch"], ["sleuth", "Final Deduction", "finalDeduction"],
			["snoop", "\"Abort!\"", "abort"]];
		for (const [file, name, id] of ids) expect(writtenRules(file, name).find((rule) => rule.id === id)?.uses, `${name} ${id}`).toBeTruthy();
		expect(doc("feats/spirit-basics").system.rules.find((rule) => rule.id === "absorb").uses).toEqual({ per: "combat", max: 1 });
		expect(doc("feats/venomous-dialogue").system.rules.find((rule) => rule.id === "taunt").uses).toEqual({ per: "scene", max: 1 });
	});

	it("gives each action a field the system acts on, and the cross-class copies match", () => {
		const action = (file, name, id) => writtenRules(file, name).find((rule) => rule.id === id);
		expect(action("grunt", "Battle Cry", "battleCry")).toMatchObject({ kind: "action", mark: "battleCry", duration: "combat", battleCry: true });
		expect(action("counter-terrorist", "First Strike", "firstStrike")).toMatchObject({ kind: "action", mark: "firstStrike", firstStrike: true });
		expect(action("politico", "Diplomatic Solution", "diplomaticSolution")).toMatchObject({ diplomacy: true, value: "@classLevel", time: "full" });
		expect(action("con-artist", "Cool Customer", "coolCustomer")).toMatchObject({ mark: "coolCustomer", duration: "scene" });
		expect(action("faceman", "1,000 Faces", "persona").newPersona).toEqual({ from: "target", until: "mission" });
		expect(action("faceman", "Bald-Faced Lie", "baldFacedLie")).toMatchObject({ lie: true, value: "@classLevel" });
		expect(action("sleuth", "Global Search", "globalSearch")).toMatchObject({ sizeUp: "search", value: "@classLevel" });
		expect(action("sleuth", "Final Deduction", "finalDeduction").sizeUp).toBe("deduction");
		for (const holder of ["pointman", "schemer"]) {
			const copy = JSON.stringify(doc(`classes/${holder}`)).includes("\"newPersona\":{\"from\":\"target\",\"until\":\"mission\"}");
			expect(copy, holder).toBe(true);
		}
	});
});

describe("Dead to Rights and Battle Cry (Grunt p74)", () => {
	it("adds 1d4 to wounds from Level 2 and 2d4 from Level 7, as many times a combat as the starting dice", () => {
		const at2 = abilityRules("grunt", "Dead to Rights", { classLevel: 2, gained: 1, context: { startingDice: 3 } });
		const rule = at2.find((entry) => entry.key === "deadToRights");
		expect(rule).toMatchObject({ kind: "effect", value: "1d4", uses: { per: "combat", max: 3 } });
		const at7 = abilityRules("grunt", "Dead to Rights", { classLevel: 7, gained: 2, context: { startingDice: 4 } });
		expect(at7.find((entry) => entry.key === "deadToRights").value).toBe("2d4");
	});

	it("sets the Will save's DC at the readied weapon's maximum damage, its own dice and numbers only", () => {
		expect(maximumDamage("1d10")).toBe(10);
		expect(maximumDamage("2d6+1")).toBe(13);
		expect(maximumDamage("3d6 - 2")).toBe(16);
		expect(maximumDamage("d8")).toBe(8);
		expect(maximumDamage("")).toBe(0);
		// The best of the readied weapons; the fist's 1d4 with none.
		expect(battleCryDc(["2d6", "1d10"])).toBe(12);
		expect(battleCryDc(["1d4"])).toBe(4);
	});

	it("turns a daunted attack's lethal damage to subdual, and leaves its other types", () => {
		expect(dauntedTypes(["lethal"])).toEqual(["subdual"]);
		expect(dauntedTypes(["lethal", "fire"])).toEqual(["subdual", "fire"]);
		expect(dauntedTypes(["stress"])).toEqual(["stress"]);
	});
});

describe("First Strike (Counter-Terrorist p72)", () => {
	const open = { started: true, counted: true, able: true, acted: false };

	it("is taken only at the start of a round in a fight, before anyone acts, once a round", () => {
		expect(firstStrikeRefusal(open)).toBe("");
		expect(firstStrikeRefusal({ ...open, started: false })).toBe("noCombat");
		expect(firstStrikeRefusal({ ...open, counted: false })).toBe("noCount");
		expect(firstStrikeRefusal({ ...open, able: false })).toBe("cantAct");
		expect(firstStrikeRefusal({ ...open, acted: true })).toBe("acted");
		expect(firstStrikeRefusal({ ...open, struck: true })).toBe("already");
	});

	it("raises the count to 1 above everyone else's for the round", () => {
		expect(firstStrikeRise(12, [18, 15, 9])).toBe(7);
		expect(firstStrikeRise(18, [18])).toBe(1);
		expect(firstStrikeRise(20, [18, 15])).toBe(0);
		expect(firstStrikeRise(12, [])).toBe(0);
	});

	it("rolls attacks and checks twice and keeps hits from ending flat-footed while its round mark holds", () => {
		const rules = abilityRules("counter-terrorist", "First Strike");
		expect(ruleEffects(rules, "check", { marks: ["firstStrike"] }).effects.rollTwice).toBe(true);
		expect(ruleEffects(rules, "attack", { marks: ["firstStrike"] }).effects).toMatchObject({ attackTwice: true, flatFootedKept: true });
		expect(ruleEffects(rules, "attack", { marks: [] }).effects.attackTwice).toBeFalsy();
		expect(ruleEffects(rules, "check", { marks: [] }).effects.rollTwice).toBeFalsy();
	});
});

describe("Diplomatic Solution (Politico p79)", () => {
	it("targets standard NPCs up to career level × the Charisma modifier, a crowd counting its people", () => {
		const holder = { careerLevel: 8, chaMod: 2 };
		expect(diplomacyTargets([{ special: false }, { special: false, crowd: 10 }], holder)).toEqual({ count: 11, limit: 16, problem: "" });
		expect(diplomacyTargets([{ special: false, crowd: 17 }], holder).problem).toBe("many");
		expect(diplomacyTargets([{ special: true }], holder).problem).toBe("special");
		expect(diplomacyTargets([], holder).problem).toBe("none");
		// No Charisma bonus, no one to talk down.
		expect(diplomacyTargets([{ special: false }], { careerLevel: 8, chaMod: 0 }).problem).toBe("many");
	});

	it("rolls Impress against 10 + the best Will save, and talks down twice the margin", () => {
		expect(diplomacyDc([2, 5, 3])).toBe(15);
		expect(diplomacyDc([])).toBe(10);
		expect(placatedCount({ success: true, result: 19 }, 15)).toBe(8);
		expect(placatedCount({ success: true, result: 15 }, 15)).toBe(0);
		expect(placatedCount({ success: false, result: 12 }, 15)).toBe(0);
		expect(placatedCount({ success: true, result: 20 }, null)).toBe(0);
	});

	it("talks them down in the order targeted, whole crowds only, for the class level's minutes until attacked", () => {
		const targets = [{ uuid: "a" }, { uuid: "b", crowd: 5 }, { uuid: "c" }];
		expect(placatedTargets(targets, 3)).toEqual(["a", "c"]);
		expect(placatedTargets(targets, 7)).toEqual(["a", "b", "c"]);
		expect(placatedTargets(targets, 0)).toEqual([]);
		expect(placatedNow({ until: 600 }, 599)).toBe(true);
		expect(placatedNow({ until: 600 }, 600)).toBe(false);
		expect(placatedNow({ until: 600, broken: true }, 0)).toBe(false);
		expect(placatedNow(null, 0)).toBe(false);
	});

	it("ends the combat once every opponent is talked down", () => {
		expect(everyonePlacated([true, true])).toBe(true);
		expect(everyonePlacated([true, false])).toBe(false);
		expect(everyonePlacated([])).toBe(false);
	});
});

describe("Cool Customer (Con Artist p70)", () => {
	it("halves the scene's stress, or quarters it when the campaign is mellow already, at least 1", () => {
		expect(stressScale(1, true)).toBe(0.5);
		expect(stressScale(0.5, true)).toBe(0.25);
		expect(stressScale(2, true)).toBe(1);
		expect(stressScale(0.5, false)).toBe(0.5);
		expect(campaignStress(9, { stress: stressScale(0.5, true) })).toBe(2);
		expect(campaignStress(3, { stress: stressScale(0.5, true) })).toBe(1);
		expect(campaignStress(9, { stress: stressScale(1, true) })).toBe(4);
	});

	it("makes the scene standard too from Level 8", () => {
		const effects = (classLevel) => ruleEffects(abilityRules("con-artist", "Cool Customer", { classLevel }), "actor", {}).effects;
		expect(effects(4).coolStandard).toBeFalsy();
		expect(effects(8).coolStandard).toBe(true);
	});
});

describe("Bald-Faced Lie and 1,000 Faces (Faceman p36–37)", () => {
	it("lets a special character of equal or higher career level make a Will save at DC 10 + class level", () => {
		expect(lieSaveDue({ special: true, targetLevel: 12, level: 12 })).toBe(true);
		expect(lieSaveDue({ special: true, targetLevel: 11, level: 12 })).toBe(false);
		expect(lieSaveDue({ special: false, targetLevel: 20, level: 12 })).toBe(false);
		expect(lieSaveDc(12)).toBe(22);
	});

	it("says the lie is seen through once the save is made, and believed once it's failed (p37; F-266)", () => {
		expect(lieNoteKey({ clock: true })).toBe("told");
		expect(lieNoteKey({ saving: true })).toBe("toldUnlessSavedNoClock");
		expect(lieNoteKey({ saving: true, saved: true, clock: true })).toBe("toldSaved");
		expect(lieNoteKey({ saving: true, saved: false, clock: true })).toBe("toldFailed");
		expect(lieNoteKey({ saving: true, saved: false })).toBe("toldFailedNoClock");
	});

	it("believes the lie for minutes equal to the class level, once a session or twice at Level 20", () => {
		const rule = abilityRules("faceman", "Bald-Faced Lie", { classLevel: 14, cell: { uses: 1 } }).find((entry) => entry.id === "baldFacedLie");
		expect(rule.value).toBe(14);
		expect(rule.uses).toEqual({ per: "session", max: 1 });
		const at20 = abilityRules("faceman", "Bald-Faced Lie", { classLevel: 20, cell: { uses: 2 } }).find((entry) => entry.id === "baldFacedLie");
		expect(at20.uses.max).toBe(2);
	});
});

describe("Final Deduction and Global Search (Sleuth p48)", () => {
	it("reveals attributes, Specialty, Talent, then classes, skills by ranks and the rest, round by round", () => {
		const known = { classes: 2, skills: 3 };
		expect(deductionTier(1, known)).toEqual({ kind: "attributes" });
		expect(deductionTier(2, known)).toEqual({ kind: "specialty" });
		expect(deductionTier(3, known)).toEqual({ kind: "talent" });
		expect(deductionTier(4, known)).toEqual({ kind: "class", index: 0 });
		expect(deductionTier(5, known)).toEqual({ kind: "class", index: 1 });
		expect(deductionTier(6, known)).toEqual({ kind: "skill", index: 0 });
		expect(deductionTier(8, known)).toEqual({ kind: "skill", index: 2 });
		expect(deductionTier(9, known)).toEqual({ kind: "rest" });
		// An NPC has no classes: round 4 says so, and the skills follow.
		expect(deductionTier(4, { classes: 0, skills: 1 })).toEqual({ kind: "class", index: 0 });
		expect(deductionTier(5, { classes: 0, skills: 1 })).toEqual({ kind: "skill", index: 0 });
	});

	it("keeps a study within its session, which starts over in the next", () => {
		const kept = { session: "3", target: "Actor.x", round: 2 };
		expect(deductionThisSession(kept, "3")).toBe(kept);
		expect(deductionThisSession(kept, "4")).toBe(null);
		expect(deductionThisSession(null, "3")).toBe(null);
	});

	it("takes the target's level × 8 hours, or × 4 from Level 20", () => {
		expect(globalSearchHours(6, 10)).toBe(48);
		expect(globalSearchHours(6, 20)).toBe(24);
		expect(globalSearchHours(0, 10)).toBe(8);
	});
});

describe("\"Abort!\" (Snoop p50)", () => {
	const erring = card({ natural: 1 });

	it("takes back an error before anyone activates it, never a save's or one activated", () => {
		const outcome = cardOutcome(erring);
		expect(outcome.error).toBe(true);
		expect(abortDue(erring, outcome)).toBe(true);
		expect(abortDue(card({ natural: 12 }), cardOutcome(card({ natural: 12 })))).toBe(false);
		const activated = { ...erring, errorDice: 1 };
		expect(abortDue(activated, cardOutcome(activated))).toBe(false);
		expect(abortDue({ ...erring, save: { key: "will" } }, outcome)).toBe(false);
	});

	it("is offered to the roller and a teammate, and leaves nothing to activate once taken", () => {
		const outcome = cardOutcome(erring);
		expect(allowedActions(outcome, OWNER, erring)).toContain("abort");
		expect(allowedActions(outcome, TEAMMATE, erring)).toContain("abort");
		const aborted = changeCard(erring, { type: "abort", by: "Snoop" });
		expect(aborted.aborted).toEqual({ by: "Snoop" });
		const after = cardOutcome(aborted);
		expect(after).toMatchObject({ canActivateError: false, canBoost: false, canActivateThreat: false });
		expect(changeCard(aborted, { type: "abort" })).toBe(null);
		expect(allowedActions(after, TEAMMATE, aborted)).not.toContain("error");
	});
});

describe("Spirit Basics (p189) and Venomous Dialogue (p207)", () => {
	it("takes the base attack bonus, at least 1, off one source's lethal damage, once a combat", () => {
		const rule = rulesOf(["spirit-basics"], { context: { bab: 7 } }).find((entry) => entry.id === "absorb");
		expect(rule).toMatchObject({ kind: "effect", key: "absorbLethal", value: 7, uses: { per: "combat", max: 1 } });
		expect(absorbAmount(0)).toBe(1);
		expect(absorbAmount(7)).toBe(7);
		expect(absorbedHits([{ total: 4 }, { total: 6 }], 7)).toEqual({ hits: [{ total: 0 }, { total: 3 }], taken: 7 });
		expect(absorbedHits([{ total: 3 }], 7)).toEqual({ hits: [{ total: 0 }], taken: 3 });
	});

	it("crushes a won Taunt's target until they're attacked or the scene ends, once a scene", () => {
		const rule = rulesOf(["venomous-dialogue"]).find((entry) => entry.id === "taunt");
		expect(rule).toMatchObject({ kind: "effect", key: "tauntCrush", uses: { per: "scene", max: 1 } });
		expect(crushedNow({ scene: "4", by: "x" }, "4")).toBe(true);
		expect(crushedNow({ scene: "4" }, "5")).toBe(false);
		expect(crushedNow(null, "4")).toBe(false);
	});
});
