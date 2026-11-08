import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { heldAbilities, ruleEffects, sourceRules } from "../../../module/rules/feat-rules.js";
import { matchWhen } from "../../../module/rules/feat-conditions.js";
import { TIME_ORDER, cheaper, timeOverrides } from "../../../module/rules/action-time.js";
import { inFight, mergeSide, sideBonuses, sideCoverSteps } from "../../../module/rules/team.js";
import { sideOdds } from "../../../module/rules/map-reading.js";
import { ambushExtended, ambushHolds } from "../../../module/rules/ambush.js";
import { disarmOutcome } from "../../../module/rules/disarm.js";
import { adjacencyStop } from "../../../module/rules/movement.js";
import { effectsOf, rulesOf, total } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** A character with levels in one class: their abilities' rules, as module/rules/agent.js works them out. */
function abilityRules(name, level, context = {}) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: {} }), context);
}

/** The time an action would cost with these rules, taking the cheapest whose circumstances hold. */
function timeWith(rules, action, time, context = {}) {
	const rule = timeOverrides(rules, action, time).find((entry) => matchWhen(entry.when, { ...context, action }) === true);
	return rule ? rule.value.time : time;
}

describe("cheaper actions (module/rules/action-time.js)", () => {
	it("orders action times", () => {
		expect(TIME_ORDER).toEqual(["free", "half", "full", "round"]);
		expect(cheaper("free", "half")).toBe(true);
		expect(cheaper("full", "half")).toBe(false);
		expect(cheaper("half", "half")).toBe(false);
	});

	it("offers only rules for the action that cost less, cheapest and diceless first", () => {
		const rules = [
			{ kind: "effect", key: "actionTime", ref: "a", value: { actions: ["jointAction"], time: "half" } },
			{ kind: "effect", key: "actionTime", ref: "b", value: { actions: ["jointAction", "regroup"], time: "free", dice: 1 } },
			{ kind: "effect", key: "actionTime", ref: "c", value: { actions: ["jointAction"], time: "free" } },
			{ kind: "effect", key: "actionTime", ref: "d", value: { actions: ["reload"], time: "free" } }
		];
		expect(timeOverrides(rules, "jointAction", "full").map((rule) => rule.ref)).toEqual(["c", "b", "a"]);
		expect(timeOverrides(rules, "jointAction", "half").map((rule) => rule.ref)).toEqual(["c", "b"]);
		expect(timeOverrides(rules, "aim", "half")).toEqual([]);
		expect(timeOverrides(rules, null, "half")).toEqual([]);
	});

	it("needs a 2-to-1 advantage for the Containment, Fire-Team and Tac-Squad actions (p174–177)", () => {
		const rules = rulesOf(["containment-mastery", "fire-team-basics", "tac-squad-basics", "tac-squad-mastery", "horde-mastery"]);
		expect(timeWith(rules, "diversion", "half", { odds: 2 })).toBe("free");
		expect(timeWith(rules, "taunt", "half", { odds: 1.5 })).toBe("half");
		expect(timeWith(rules, "coverFire", "full", { odds: 3 })).toBe("free");
		expect(timeWith(rules, "threaten", "half", { odds: 2 })).toBe("free");
		expect(timeWith(rules, "suppressiveFire", "full", { odds: 2 })).toBe("half");
		expect(timeWith(rules, "pummel", "full", { odds: 2 })).toBe("half");
		// Without the map's reading, the player is asked.
		expect(matchWhen(timeOverrides(rules, "coverFire", "full")[0].when, { action: "coverFire" })).toBeUndefined();
		expect(rules.filter((rule) => rule.key === "actionTime").every((rule) => rule.uses?.per === "round" && rule.uses.max === 1)).toBe(true);
	});

	it("makes Coup de Grace, draws and reloads cheaper (p177, p196–197)", () => {
		expect(timeWith(rulesOf(["executioner"]), "coupDeGrace", "full")).toBe("half");
		expect(timeWith(rulesOf(["executioner", "merciless"]), "coupDeGrace", "full")).toBe("free");
		const quick = rulesOf(["quick-draw"]);
		expect(timeWith(quick, "draw", "half")).toBe("free");
		expect(timeWith(quick, "reload", "full")).toBe("free");
		expect(quick.find((rule) => rule.key === "actionTime").uses).toEqual({ per: "round", max: 2 });
	});

	it("lets Tactical Advantage lead a Joint Action as a half action, 10 easier, counting double (p177)", () => {
		const rules = rulesOf(["tactical-advantage"]);
		expect(timeWith(rules, "jointAction", "full")).toBe("half");
		expect(effectsOf(rules, "actor", {})).toMatchObject({ sideCountsDouble: true, jointActionEase: 10 });
	});

	it("asks for Snake Strike's and Glint of Madness's free actions (p177, p205)", () => {
		const snake = rulesOf(["snake-strike"]);
		expect(timeOverrides(snake, "feint", "half")[0].when).toEqual({ ask: true });
		expect(ruleEffects(snake, "attack", {}).offered.map((entry) => entry.rule.key)).toEqual(["sneakDice"]);
		const glint = rulesOf(["glint-of-madness"], { context: { mod: { cha: 3 } } });
		expect(timeOverrides(glint, "threaten", "half")).toHaveLength(1);
		expect(effectsOf(glint, "actor", {}).threatenStress).toBe(3);
		expect(effectsOf(rulesOf(["glint-of-madness"], { context: { mod: { cha: -1 } } }), "actor", {}).threatenStress).toBe(0);
	});

	it("gives the class abilities their cheaper actions (p73, p79, p83)", () => {
		expect(timeWith(abilityRules("Grunt", 1), "autofire", "full")).toBe("half");
		expect(timeWith(abilityRules("Grunt", 1), "strafe", "full")).toBe("half");
		const nimble = timeOverrides(abilityRules("Raptor", 1), "feint", "half");
		expect(nimble[0].value).toEqual({ actions: ["feint"], time: "free", dice: 1 });
		const wily = timeOverrides(abilityRules("Tactician", 1), "regroup", "round");
		expect(wily[0].value.dice).toBe(1);
	});
});

describe("final attacks from actions", () => {
	it("gives Fire-Team Supremacy, Mobile Offense and Opportunist a free final attack once a round (p176–177)", () => {
		for (const file of ["fire-team-supremacy", "mobile-offense", "opportunist"]) {
			const action = rulesOf([file]).find((rule) => rule.kind === "action");
			expect(action).toMatchObject({ finalAttack: true, time: "free", uses: { per: "round", max: 1 } });
		}
		expect(rulesOf(["fire-team-supremacy"])[0].when).toEqual({ odds: 2 });
	});

	it("makes Trigger-Happy's cost a die and need a readied handgun (p85)", () => {
		const action = abilityRules("Triggerman", 1).find((rule) => rule.key === "triggerHappy");
		expect(action).toMatchObject({ dice: 1, finalAttack: true, when: { armed: "handgun" } });
		expect(matchWhen(action.when, { armed: [{ kind: "firearm", category: "servicePistol", proficiency: "handgun", ranged: true }] })).toBe(true);
		expect(matchWhen(action.when, { armed: [{ kind: "firearm", category: "assaultRifle", proficiency: "rifle", ranged: true }] })).toBe(false);
	});

	it("gives Tempo extra Surges equal to the class level (p83)", () => {
		const action = abilityRules("Tactician", 4).find((rule) => rule.key === "tempoSurge");
		expect(action).toMatchObject({ extraHalf: true, uses: { per: "session", max: 4 } });
	});
});

describe("numerical advantage and the side (module/rules/map-reading.js, module/rules/team.js)", () => {
	it("counts a Tactical Advantage side double, once (p177)", () => {
		expect(sideOdds({ own: 2, opposed: 2 })).toBe(1);
		expect(sideOdds({ own: 2, opposed: 2, ownDouble: true })).toBe(2);
		expect(sideOdds({ own: 2, opposed: 2, ownDouble: true, opposedDouble: true })).toBe(1);
	});

	it("never lets a side with Ten Against Ten Thousand be outnumbered (p84)", () => {
		expect(sideOdds({ own: 6, opposed: 2, opposedUnoutnumbered: true })).toBe(1);
		expect(sideOdds({ own: 1, opposed: 2, opposedUnoutnumbered: true })).toBe(0.5);
		const rules = abilityRules("Tactician", 8);
		expect(effectsOf(rules, "actor", {})).toMatchObject({ sideNeverFlanked: true, sideNeverOutnumbered: true });
		expect(effectsOf(abilityRules("Tactician", 7), "actor", {}).sideNeverFlanked).toBeUndefined();
	});

	it("counts the flat-footed but not the fallen as in the fight (p174)", () => {
		expect(inFight(["flatFooted", "stunned"])).toBe(true);
		expect(inFight(new Set(["unconscious"]))).toBe(false);
		expect(inFight(undefined)).toBe(true);
	});

	it("gives each side its best holder's bonus (Stratagem, p83)", () => {
		const bonuses = sideBonuses([
			{ id: "a", side: 1, value: 1, able: true },
			{ id: "b", side: 1, value: 2, able: true },
			{ id: "c", side: 1, value: 0, able: true },
			{ id: "d", side: -1, value: 3, able: false },
			{ id: "e", side: -1, value: 0, able: true }
		]);
		expect(bonuses.get("c")).toEqual({ value: 2, from: "b" });
		expect(bonuses.get("a").value).toBe(2);
		expect(bonuses.has("e")).toBe(false);
		expect(effectsOf(abilityRules("Tactician", 2), "actor", {}).roundInitiative).toBe(1);
		expect(effectsOf(abilityRules("Tactician", 7), "actor", {}).roundInitiative).toBe(2);
	});

	it("merges a side's holders of one effect (p43, p84, p174, p177)", () => {
		// Ten Against Ten Thousand: anyone holding it is enough.
		expect(mergeSide([undefined, true], "any")).toBe(true);
		expect(mergeSide([], "any")).toBe(false);
		// Tactical Advantage's easier Joint Action and Containment Basics' rounds don't stack: the best holder's.
		expect(mergeSide([10, 3], "max")).toBe(10);
		expect(mergeSide([], "max")).toBe(0);
		// Improved Fortune's dice add up (capped by teamStartingDice).
		expect(mergeSide([1, 2], "sum")).toBe(3);
		// Fire Team's feats: every holder's, once each.
		expect(mergeSide([["Autofire Basics"], ["Autofire Basics", "Autofire Mastery"]], "set")).toEqual(["Autofire Basics", "Autofire Mastery"]);
	});

	it("covers those a side's holders reach (Horde Basics, Portable Cover, p176, p51)", () => {
		expect(sideCoverSteps([])).toBe(0);
		expect(sideCoverSteps([{ steps: 1, feet: 50 }, { steps: 2, within: 15, feet: 20 }])).toBe(1);
		expect(sideCoverSteps([{ steps: 1, within: 10, feet: 10 }, { steps: 2, within: 15, feet: 15 }])).toBe(2);
		const horde = rulesOf(["horde-basics"]);
		// Horde Basics' is personal cover, which ignores the attacks hitting it (M80).
		expect(effectsOf(horde, "actor", { odds: 2 }).sideCover).toEqual([{ steps: 1, ignores: true }]);
		expect(effectsOf(horde, "actor", { odds: 3 }).sideCover).toEqual([{ steps: 1, ignores: true }, { steps: 2, ignores: true }]);
		expect(effectsOf(horde, "actor", { odds: 1 }).sideCover).toBeUndefined();
		const soldier = (level, statuses) => effectsOf(abilityRules("Soldier", level), "actor", { statuses }).sideCover;
		// Portable Cover's is scenery cover, which adds to personal cover (p347; M89).
		expect(soldier(10, [])).toEqual([{ steps: 1, within: 10, scenery: true }]);
		expect(soldier(20, [])).toHaveLength(2);
		expect(soldier(10, ["flatFooted"])).toBeUndefined();
	});

	it("flanks everyone in CQB Range with a 2-to-1 advantage (Tac-Squad Supremacy, p177)", () => {
		const rules = rulesOf(["tac-squad-supremacy"]);
		expect(effectsOf(rules, "actor", { odds: 2 }).flankInCqb).toBe(true);
		expect(effectsOf(rules, "actor", { odds: 1 }).flankInCqb).toBeUndefined();
	});

	it("gives Hot-Blooded's dice, two in a dramatic scene (p73)", () => {
		const rules = abilityRules("Grunt", 1);
		expect(ruleEffects(rules, "actor", { dramatic: false }).effects.combatStartDice).toBe(1);
		expect(ruleEffects(rules, "actor", { dramatic: true }).effects.combatStartDice).toBe(2);
	});
});

describe("ambushes, Disarms, maneuvers and movement", () => {
	it("stretches an ambush's edge 3 rounds past the surprise round (Containment Basics, p174)", () => {
		const edge = { scene: "1", combat: "c" };
		const now = { scene: "1", combat: "c", started: true, surprise: false };
		expect(ambushHolds(edge, { ...now, after: 2 })).toBe(false);
		expect(ambushHolds(edge, { ...now, after: 3, extra: 3 })).toBe(true);
		expect(ambushHolds(edge, { ...now, after: 4, extra: 3 })).toBe(false);
		expect(ambushExtended({ after: 0, extra: 0 })).toBe(false);
		expect(effectsOf(rulesOf(["containment-basics"]), "actor", { odds: 2 }).ambushRounds).toBe(3);
		expect(effectsOf(rulesOf(["containment-basics"]), "actor", { odds: 1 }).ambushRounds).toBeUndefined();
	});

	it("makes Expert Disarm's lost Disarm cost nothing, with +2 and a cheaper critical (p176)", () => {
		const lost = { actorWon: false, winner: { threat: true }, loser: {} };
		expect(disarmOutcome(lost)).toMatchObject({ flatFooted: true, counter: true });
		expect(disarmOutcome({ ...lost, safe: true })).toMatchObject({ flatFooted: false, counter: false });
		const rules = rulesOf(["expert-disarm"]);
		expect(total(rules, "attack", { action: "disarm" })).toBe(2);
		expect(total(rules, "attack", { action: "standardAttack" })).toBe(0);
		expect(effectsOf(rules, "attack", { action: "disarm" }).critCost).toBe(-1);
		expect(effectsOf(rules, "actor", {}).safeDisarm).toBe(true);
	});

	it("lets Fan Service Feint and Divert with Impress (p205)", () => {
		expect(effectsOf(rulesOf(["fan-service"]), "actor", {}).impressFor).toEqual(["diversion", "feint"]);
	});

	it("gives Horde Mastery +1 morale with Grapple checks at 2 to 1 (p176)", () => {
		const rules = rulesOf(["horde-mastery"]);
		expect(total(rules, "skill", { action: "grapple", odds: 2 })).toBe(1);
		expect(total(rules, "skill", { action: "grapple", odds: 1 })).toBe(0);
	});

	it("lets a Standard Move leave adjacent opponents (Combat Mobility, p174)", () => {
		const path = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }];
		const behind = [{ x: -1, y: 0 }];
		expect(adjacencyStop({ path, opponents: behind })).toEqual({ stop: null, pinned: true });
		expect(adjacencyStop({ path, opponents: behind, moveAway: true })).toEqual({ stop: null, pinned: false });
		// Another opponent along the way still stops the move.
		expect(adjacencyStop({ path, opponents: [...behind, { x: 3, y: 1 }], moveAway: true }).stop).toBe(2);
		expect(effectsOf(rulesOf(["combat-mobility"]), "actor", {}).moveAway).toBe(true);
	});
});
