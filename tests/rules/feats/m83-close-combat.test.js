/**
 * M83: sneak attacks, stances and close-quarters reactions. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { timeOverrides } from "../../../module/rules/action-time.js";
import { combatProfile } from "../../../module/rules/character.js";
import { abilityKey, abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import {
	CAMOUFLAGE_OFF_SECONDS, LIFELINE_ANSWER_TIME, LIFELINE_STATUS, LIFELINE_TIMEOUT, bonusStepFeet, camouflageMoveBreaks, camouflageOff,
	closeCombatProblems, contestAttacker, lifelineInTime, lifelineNeeds, lifelineResult, opponentOnceKey, sharesSquare, snakeDrawable, sneakCounts, standUpMoves, withinReach
} from "../../../module/rules/close-combat.js";
import { heldAbilities, reactionTriggered, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { ruleProblems } from "../../../module/rules/rule-problems.js";
import { planSpecialHit } from "../../../module/rules/hits.js";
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
const rule = (rules, id) => rules.find((entry) => entry.id === id);
/** What is wrong with any of the rules (the pack tests check each feat and ability whole). */
const problems = (rules) => rules.flatMap((entry) => ruleProblems(entry, { options: [entry.option].filter(Boolean) }));

describe("sneak attack dice (p82, p195, p341)", () => {
	it("join only a Standard Attack, never one converted between lethal and subdual, and a ranged one only within CQB Range (p341)", () => {
		expect(sneakCounts({ action: "standardAttack" })).toBe(true);
		expect(sneakCounts({ action: "autofire" })).toBe(false);
		expect(sneakCounts({ action: "standardAttack", convert: true, toSubdual: true })).toBe(false);
		expect(sneakCounts({ action: "standardAttack", far: true, increments: 2 })).toBe(false);
	});

	it("Bludgeon keeps them on lethal damage converted to subdual, never on subdual made lethal (p195)", () => {
		const rules = rulesOf(["bludgeon"]);
		const effects = effectsOf(rules, "attack", {});
		expect(effects).toMatchObject({ freeConvert: true, convertSneak: true });
		expect(notes(rules)).toEqual([]);
		expect(sneakCounts({ action: "standardAttack", convert: true, toSubdual: true, convertSneak: effects.convertSneak })).toBe(true);
		expect(sneakCounts({ action: "standardAttack", convert: true, toSubdual: false, convertSneak: true })).toBe(false);
	});

	it("Ranged Sneak Attack reaches as many range increments as the class level with a 2-handed firearm or a hurled weapon (p82)", () => {
		const sniper = named(abilityRules("Sniper", 6), "Ranged Sneak Attack");
		expect(notes(sniper)).toEqual([]);
		expect(problems(sniper)).toEqual([]);
		const reach = (weapon) => ruleEffects(sniper, "attack", { weapon }).effects.sneakIncrements;
		expect(reach({ kind: "firearm", hands: 2 })).toBe(6);
		expect(reach({ kind: "hurled", hands: 1 })).toBe(6);
		expect(reach({ kind: "firearm", hands: 1 })).toBeUndefined();
		expect(sneakCounts({ action: "standardAttack", far: true, increments: 6, reach: 6 })).toBe(true);
		expect(sneakCounts({ action: "standardAttack", far: true, increments: 7, reach: 6 })).toBe(false);
		// Before Level 4, the Sniper has no Ranged Sneak Attack.
		expect(named(abilityRules("Sniper", 3), "Ranged Sneak Attack")).toEqual([]);
	});
});

describe("Snake Strike, once per opponent a combat (p177)", () => {
	it("keeps its free Feint, which draws its weapon, marked once per opponent, with no note left", () => {
		const snake = rulesOf(["snake-strike"]);
		const [free] = timeOverrides(snake, "feint", "half");
		// The draw is part of the Feint (module/actions/maneuvers.js snakeDraw), so a plain draw never asks it (F-143).
		expect(free).toMatchObject({ oncePerOpponent: "combat", keepsDraw: true, value: { actions: ["feint"], time: "free" } });
		expect(timeOverrides(snake, "draw", "half")).toEqual([]);
		expect(notes(snake)).toEqual([]);
		expect(problems(snake)).toEqual([]);
	});

	it("files its use under a key that stays one key in an update", () => {
		expect(opponentOnceKey("Item.abc/draw", "actor1")).toBe("once-Item-abc-draw-actor1");
		expect(opponentOnceKey("a.b.c", "x")).not.toContain(".");
	});

	it("draws a stowed weapon not used this combat; one drawn before but never attacked with still counts (p177; F-143)", () => {
		const weapons = [
			{ id: "club", stowed: true, carried: true }, { id: "pistol", stowed: true, carried: true },
			{ id: "knife", stowed: false, carried: true }, { id: "rifle", stowed: true, carried: false }
		];
		expect(snakeDrawable(weapons, new Set(["pistol"]))).toEqual(["club"]);
		expect(snakeDrawable(weapons)).toEqual(["club", "pistol"]);
	});
});

describe("reactions up close (p41, p186, p189, p191)", () => {
	it("Tricky answers an adjacent attacker's miss by 5 or more with a free Tire, made with Acrobatics (Dex), once a round (p41)", () => {
		const intruder = named(abilityRules("Intruder", 6, [{ ability: abilityKey("Criminal Mind"), option: "tricky" }]), "Criminal Mind");
		const tricky = rule(intruder, "tricky");
		expect(tricky).toMatchObject({
			kind: "reaction", side: "target", trigger: "missBy", by: 5, attack: false, maneuver: "tire",
			swap: { skill: "acrobatics", attribute: "dex", tags: ["ACP"] }, when: { adjacent: true }, uses: { per: "round", max: 1 }
		});
		expect(notes(intruder)).toEqual([]);
		expect(problems(intruder)).toEqual([]);
		expect(reactionTriggered(tricky, { success: false, result: 15 }, 20)).toBe(true);
		expect(reactionTriggered(tricky, { success: false, result: 16 }, 20)).toBe(false);
	});

	it("Open Stance reaches only an attacker within the holder's Reach, drawn into their square (p191)", () => {
		const open = rulesOf(["wrestling-basics"]);
		for (const id of ["openGrapple", "openTrip"]) expect(rule(open, id)).toMatchObject({ kind: "reaction", trigger: "miss", pull: true });
		expect(notes(open)).toEqual([]);
		expect(problems(open)).toEqual([]);
		expect(withinReach(5, 5)).toBe(true);
		expect(withinReach(10, 5)).toBe(false);
		// Off the map, the GC's say.
		expect(withinReach(null, 5)).toBe(true);
	});

	it("Closed Stance bars an opponent in the boxer's square from a bonus 5-ft. step (p186)", () => {
		const closed = rulesOf(["boxing-basics"]);
		expect(effectsOf(closed, "actor", { stance: "closedStance" }).pinStep).toBe(true);
		expect(effectsOf(closed, "actor", { stance: "" }).pinStep).toBeUndefined();
		expect(notes(closed)).toEqual([]);
		expect(bonusStepFeet({ grid: 5, steps: 1 })).toBe(5);
		expect(bonusStepFeet({ grid: 5, steps: 2 })).toBe(10);
		expect(bonusStepFeet({ grid: 5, steps: 2, pinned: true })).toBe(0);
	});

	it("holds the opponent to a Withdraw only while the boxer can stop them (p186, p328)", () => {
		expect(sharesSquare({ own: ["5,5"], boxer: ["5,5"] })).toBe(true);
		expect(sharesSquare({ own: ["5,5"], boxer: ["6,5"] })).toBe(false);
		// A boxer able to act is among the squares that stop the mover; a flat-footed or stunned one isn't, and bars only
		// the bonus step.
		expect(sharesSquare({ own: ["5,5"], boxer: ["5,5"], stops: ["5,5", "7,7"] })).toBe(true);
		expect(sharesSquare({ own: ["5,5"], boxer: ["5,5"], stops: ["7,7"] })).toBe(false);
		expect(sharesSquare({ own: ["5,5"], boxer: ["5,5"], stops: [] })).toBe(false);
	});

	it("Rolling Basics' Stand Up is a free action, not a move (p189)", () => {
		const rolling = rulesOf(["rolling-basics"]);
		expect(effectsOf(rolling, "actor", {})).toMatchObject({ standUpFree: true, standUpFooting: true });
		// Forward Stance's move is still the GC's.
		expect(notes(rolling)).toHaveLength(1);
		expect(standUpMoves(["prone"], false)).toBe(true);
		expect(standUpMoves(new Set(["sprawled"]), true)).toBe(false);
		expect(standUpMoves(["crouched"], true)).toBe(false);
		// Crouching or dropping prone is still a move.
		expect(standUpMoves(["hidden"], true)).toBe(true);
	});
});

describe("Lifeline (p35)", () => {
	const SCORES = { str: 10, dex: 10, con: 12, int: 10, wis: 12, cha: 10 };
	const special = (overrides = {}) => ({
		statuses: [], combat: combatProfile(), scores: SCORES, saves: { fortitude: 2, reflex: 2, will: 2 },
		vitality: 30, wounds: 12, woundsMax: 12, size: "M", stress: 0, subdual: 0, injuries: [], ...overrides
	});
	const dice = () => ({ random: () => 0, roll: () => 1 });

	it("is a use a session for each class level from Level 14, with no note left", () => {
		const explorer = named(abilityRules("Explorer", 14), "Lifeline");
		expect(rule(explorer, "lifeline")).toMatchObject({ kind: "effect", key: "lifeline", uses: { per: "session", max: 14 } });
		expect(notes(explorer)).toEqual([]);
		expect(named(abilityRules("Explorer", 13), "Lifeline")).toEqual([]);
	});

	it("is called for only from 1 vitality or wound, by a hit that would go below 0", () => {
		expect(lifelineNeeds({ vitality: 5, wounds: 12, amount: 8 })).toEqual(["vitality"]);
		expect(lifelineNeeds({ vitality: 5, wounds: 2, amount: 8 })).toEqual(["vitality", "wounds"]);
		expect(lifelineNeeds({ vitality: 5, wounds: 12, amount: 5 })).toEqual([]);
		expect(lifelineNeeds({ vitality: 0, wounds: 3, amount: 4 })).toEqual(["wounds"]);
		expect(lifelineNeeds({ vitality: 0, wounds: 0, amount: 4 })).toEqual([]);
		// A hit that goes straight to wounds doesn't lower vitality.
		expect(lifelineNeeds({ vitality: 20, wounds: 3, amount: 4, toWounds: true })).toEqual(["wounds"]);
	});

	it("leaves the character at exactly 0, and the rest of the hit is lost", () => {
		expect(lifelineResult("vitality", { vitality: 5, wounds: 12, amount: 8 })).toEqual({ vitality: 0, wounds: 12, lostVitality: 5, lostWounds: 0 });
		expect(lifelineResult("wounds", { vitality: 5, wounds: 2, amount: 20 })).toEqual({ vitality: 0, wounds: 0, lostVitality: 5, lostWounds: 2 });
		expect(LIFELINE_STATUS).toEqual({ vitality: "flatFooted", wounds: "sprawled" });
	});

	it("spends a use only for a yes given while the hit still waits for it", () => {
		expect(LIFELINE_ANSWER_TIME).toBeLessThan(LIFELINE_TIMEOUT);
		expect(lifelineInTime(1000)).toBe(true);
		expect(lifelineInTime(LIFELINE_ANSWER_TIME)).toBe(true);
		expect(lifelineInTime(LIFELINE_ANSWER_TIME + 1)).toBe(false);
		expect(lifelineInTime(LIFELINE_TIMEOUT + 2000)).toBe(false);
		expect(lifelineInTime(Number.NaN)).toBe(false);
	});

	it("stops a planned hit at 0 vitality and flat-footed when the Explorer says yes", async () => {
		const asked = [];
		const lifeline = async (need) => (asked.push(need), { by: "Ana" });
		const plan = await planSpecialHit(special({ vitality: 5, lifeline }), { amounts: [9] }, dice());
		expect(asked).toEqual(["vitality"]);
		expect(plan.update).toMatchObject({ vitality: 0 });
		expect(plan.update.wounds).toBeUndefined();
		expect(plan.add.map((entry) => entry.id)).toContain("flatFooted");
		expect(plan.lines.map((line) => line.key)).toContain("spycraft.closeCombat.lifelineHeld.vitality");
	});

	it("offers the wounds' Lifeline when the vitality one is turned down, and leaves the hit alone when both are", async () => {
		const answers = { vitality: null, wounds: { by: "Ana" } };
		const plan = await planSpecialHit(special({ vitality: 5, wounds: 3, lifeline: async (need) => answers[need] }), { amounts: [20] }, dice());
		expect(plan.update).toMatchObject({ vitality: 0, wounds: 0 });
		expect(plan.add.map((entry) => entry.id)).toContain("sprawled");
		const none = await planSpecialHit(special({ vitality: 5, wounds: 3, lifeline: async () => null }), { amounts: [20] }, dice());
		expect(none.update).toMatchObject({ vitality: 0, wounds: -12 });
	});

	it("counts only what the character suffered for the massive damage save", async () => {
		const plan = await planSpecialHit(special({ vitality: 5, lifeline: async () => ({ by: "Ana" }) }), { amounts: [30] }, dice());
		expect(plan.saves.find((save) => save.consequence?.type === "ouch")).toBeUndefined();
	});
});

describe("Master of Camouflage (p75)", () => {
	it("makes the hidden invisible on the asked checks, with no note left", () => {
		const guide = named(abilityRules("Guide", 10), "Master of Camouflage");
		expect(rule(guide, "invisible")).toMatchObject({ key: "camouflageInvisible", when: { check: ["blend.stealth", "sneak.hide"], ask: true } });
		expect(notes(guide)).toEqual([]);
	});

	it("breaks on a move faster than half the Speed, rounded up, for a minute", () => {
		expect(camouflageMoveBreaks(15, 30)).toBe(false);
		expect(camouflageMoveBreaks(16, 30)).toBe(true);
		expect(camouflageMoveBreaks(13, 25)).toBe(false);
		expect(camouflageMoveBreaks(14, 25)).toBe(true);
		expect(CAMOUFLAGE_OFF_SECONDS).toBe(60);
		expect(camouflageOff(160, 100)).toBe(true);
		expect(camouflageOff(160, 160)).toBe(false);
		expect(camouflageOff(null, 100)).toBe(false);
		expect(camouflageOff(undefined, 100)).toBe(false);
	});

	it("breaks on an attack action made as a contest, but not on a movement action's (p75, p358–359, p363)", () => {
		const contest = (kind, maneuver) => ({ kind, ...(maneuver ? { maneuver } : {}), sides: [{ key: "a", members: [{ uuid: "Actor.guide" }] }, { key: "b", members: [{ uuid: "Actor.foe" }] }] });
		for (const maneuver of ["taunt", "threaten", "trip"]) expect(contestAttacker(contest("maneuver", maneuver))).toBe("Actor.guide");
		expect(contestAttacker(contest("grapple"))).toBe("Actor.guide");
		expect(contestAttacker(contest("disarm"))).toBe("Actor.guide");
		// A Feint and a Tire are movement actions; a Diversion or a Stand Off isn't an attack.
		for (const maneuver of ["feint", "tire"]) expect(contestAttacker(contest("maneuver", maneuver))).toBeNull();
		expect(contestAttacker(contest("diversion"))).toBeNull();
		expect(contestAttacker(contest("standOff"))).toBeNull();
		expect(contestAttacker(null)).toBeNull();
	});
});

describe("checking the data", () => {
	it("refuses the M83 fields where they don't belong", () => {
		expect(closeCombatProblems({ kind: "effect", key: "sneakDice", swap: { skill: "acrobatics", attribute: "dex" } })).toHaveLength(1);
		expect(closeCombatProblems({ kind: "reaction", maneuver: "tire", swap: { skill: "acrobatics" } })).toHaveLength(1);
		expect(closeCombatProblems({ kind: "reaction", maneuver: "tire", pull: true })).toHaveLength(1);
		expect(closeCombatProblems({ kind: "effect", key: "sneakDice", oncePerOpponent: "combat" })).toHaveLength(1);
		expect(closeCombatProblems({ kind: "reaction", maneuver: "trip", pull: true })).toEqual([]);
	});
});
