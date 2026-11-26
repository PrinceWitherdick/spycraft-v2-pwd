/**
 * M151: boxes the system can tick. Safe action's critical misses (p304, p332), Still Standing and Stare Down (Brawler,
 * p68), Uncanny Dodge III (p35, p41), Rough Living (p45), Firefighter Training (p208), Berserker Supremacy (p186), Sword
 * and Knife Basics' stances (p182, p181), Opportunist and Snake Strike (p177), darts' and shuriken's attacks (p306–307),
 * stray hits (p332), and the attack card's notes that repeat what's applied (p318–323). Page numbers are PDF pages
 * (printed page + 2). Each rule is read from the packs.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { criticalMissOptions } from "../../module/rules/combat.js";
import { matchWhen } from "../../module/rules/feat-conditions.js";
import { ruleNotes } from "../../module/rules/feat-rules.js";
import { qualityRules } from "../../module/rules/gear-rules.js";
import { parseQualities } from "../../module/rules/gear-codes.js";
import { failedSaveFluid } from "../../module/rules/initiative.js";
import {
	DEVICE_AGAINST, HAZARD_AGAINST, againstContext, droppedThisRound, emptyBeside, finalRuleOf, hitHazards, joinAgainst, needHazards,
	shownReminders, snakeDie, strayCandidates, sufferedDamage
} from "../../module/rules/known-boxes.js";
import { snakeFeintOf, withFeint, withSnakeSpent } from "../../module/rules/opponent-facts.js";
import { asked, effectsOf, rulesOf, total } from "./feats/feat-data.js";

const PACKS = fileURLToPath(new URL("../../packs/src/", import.meta.url));
const doc = (path) => JSON.parse(readFileSync(`${PACKS}${path}.json`, "utf8"));
/** A class ability's rule, by the ability's name and the rule's id. */
const abilityRule = (file, name, id) => doc(`classes/${file}`).system.abilities.find((entry) => entry.name === name).rules.find((rule) => rule.id === id);

describe("safe action (p304, p332)", () => {
	it("has no chamber explosion row", () => {
		const keys = (safe) => criticalMissOptions("firearm", 4, 3, 1, 0, { safe }).map((row) => row.key);
		expect(keys(false)).toEqual(["hitsNearby", "chamberExplosion"]);
		expect(keys(true)).toEqual(["hitsNearby"]);
		// Rows below the top are as they were.
		expect(criticalMissOptions("firearm", 3, 3, 1, 0, { safe: true }).map((row) => row.key)).toEqual(["broken"]);
	});

	it("leaves no note on the attack card", () => {
		const rules = qualityRules({ id: "w", name: "Pistol", qualityList: parseQualities("SAF") });
		expect(rules.filter((rule) => rule.kind === "note")).toEqual([]);
	});
});

describe("Still Standing knows the takedown save (p68)", () => {
	const rule = abilityRule("brawler", "Ploy", "stillStanding");

	it("adds +8 to the takedown save and no other", () => {
		expect(rule.when.ask).toBeUndefined();
		expect(matchWhen(rule.when, { save: "fortitude", against: ["takedown"] })).toBe(true);
		expect(matchWhen(rule.when, { save: "fortitude", against: ["knockout"] })).toBe(false);
		expect(matchWhen(rule.when, { save: "reflex", against: ["takedown"] })).toBe(false);
	});

	it("is still asked on a save that names nothing it's against, as the sheet's", () => {
		expect(againstContext([])).toBeUndefined();
		expect(againstContext(["takedown"])).toEqual(["takedown"]);
		expect(matchWhen(rule.when, { save: "fortitude", against: againstContext([]) })).toBeUndefined();
	});
});

describe("Stare Down reads the round's drop (p68)", () => {
	const rule = abilityRule("brawler", "Ploy", "stareDown");

	it("holds in the round of a drop not yet spent, and is asked outside a fight", () => {
		expect(droppedThisRound({ dropRound: 3 }, 3)).toBe(true);
		expect(droppedThisRound({ dropRound: 2 }, 3)).toBe(false);
		expect(droppedThisRound({ dropRound: null }, 3)).toBe(false);
		expect(droppedThisRound({ dropRound: 3 }, null)).toBeUndefined();
		expect(droppedThisRound(null, 3)).toBeUndefined();
		expect(matchWhen(rule.when, { dropped: true })).toBe(true);
		expect(matchWhen(rule.when, { dropped: false })).toBe(false);
		expect(matchWhen(rule.when, {})).toBeUndefined();
	});
});

describe("Uncanny Dodge III's Reflex save against security devices (p35, p41)", () => {
	it("reads what a device's save is against, in every class that has it", () => {
		for (const file of ["explorer", "intruder"]) {
			const rule = abilityRule(file, "Uncanny Dodge", "devicesSave");
			expect(matchWhen(rule.when, { save: "reflex", against: [DEVICE_AGAINST] })).toBe(true);
			expect(matchWhen(rule.when, { save: "reflex", against: ["ignite"] })).toBe(false);
			expect(matchWhen(rule.when, { save: "reflex" })).toBeUndefined();
		}
	});
});

describe("Rough Living's hazards (p45)", () => {
	const rule = abilityRule("scout", "Rough Living", "saves");

	it("holds against each hazard the saves name", () => {
		for (const word of Object.values(HAZARD_AGAINST)) expect(matchWhen(rule.when, { save: "fortitude", against: [word] }), word).toBe(true);
		expect(matchWhen(rule.when, { save: "fortitude", against: ["takedown"] })).toBe(false);
		expect(matchWhen(rule.when, { save: "fortitude" })).toBeUndefined();
	});

	it("names cold, fire and heat damage, starvation and thirst", () => {
		expect(hitHazards(["lethal", "fire"])).toEqual(["fire"]);
		expect(hitHazards(["cold", "subdual"])).toEqual(["cold"]);
		expect(hitHazards(undefined)).toEqual([]);
		expect(needHazards("food")).toEqual(["starvation"]);
		expect(needHazards("water")).toEqual(["thirst"]);
		expect(needHazards("sleep")).toEqual([]);
	});

	it("joins a hit's hazards to what its save is against", () => {
		expect(joinAgainst("stress", ["fire"])).toEqual(["stress", "fire"]);
		expect(joinAgainst(undefined, ["heat"])).toBe("heat");
		expect(joinAgainst(["heat"], ["heat"])).toEqual(["heat"]);
		expect(joinAgainst("stress", [])).toBe("stress");
	});

	it("keeps a failed stress save's cost with a hazard joined (Table 5.2, p326)", () => {
		expect(failedSaveFluid(["stress", "fire"]).event).toBe("failedStressSave");
		expect(failedSaveFluid(["fire"]).event).toBe("failedSave");
	});
});

describe("Firefighter Training (p208)", () => {
	const rules = rulesOf(["firefighter-training"]);

	it("adds +4 insight to Reflex saves to avoid catching fire and Fortitude saves against smoke", () => {
		expect(total(rules, "save", { save: "reflex", against: ["ignite", "fire"] })).toBe(4);
		expect(total(rules, "save", { save: "fortitude", against: ["smoke"] })).toBe(4);
		expect(total(rules, "save", { save: "fortitude", against: ["ignite"] })).toBe(0);
		expect(total(rules, "save", { save: "reflex", against: ["smoke"] })).toBe(0);
	});

	it("asks both on a save that names nothing", () => {
		expect(asked(rules, "save", { save: "reflex" })).toEqual(["Avoiding catching fire"]);
		expect(asked(rules, "save", { save: "fortitude" })).toEqual(["Against smoke inhalation"]);
	});
});

describe("Berserker Supremacy (p186)", () => {
	const rules = rulesOf(["berserker-supremacy"]);

	it("adds +4 while raging to saves against becoming frenzied", () => {
		expect(total(rules, "save", { save: "will", marks: ["berserk"], against: ["condition", "enraged"] })).toBe(4);
		expect(total(rules, "save", { save: "will", marks: ["berserk"], against: ["frenzied"] })).toBe(4);
		expect(total(rules, "save", { save: "will", marks: [], against: ["enraged"] })).toBe(0);
		expect(total(rules, "save", { save: "will", marks: ["berserk"], against: ["stress"] })).toBe(0);
	});
});

describe("Unbeatable Stance (p182)", () => {
	const rules = rulesOf(["sword-basics"]);
	const context = (meleeHurt) => ({ stance: "unbeatableStance", target: { meleeHurt } });

	it("adds +1 morale against an opponent the character's melee weapons have damaged this combat", () => {
		expect(total(rules, "attack", context(true))).toBe(1);
		expect(total(rules, "attack", context(false))).toBe(0);
		expect(asked(rules, "attack", context(undefined))).toContain("Unbeatable Stance: your melee weapons have damaged this opponent this combat");
	});

	it("counts only a hit that cost something", () => {
		const prior = { vitality: 10, wounds: 12, damage: 0 };
		expect(sufferedDamage(prior, { vitality: 7, wounds: 12, damage: 0 })).toBe(true);
		expect(sufferedDamage(prior, { vitality: 10, wounds: 11, damage: 0 })).toBe(true);
		expect(sufferedDamage(prior, { vitality: 10, wounds: 12, damage: 4 })).toBe(true);
		expect(sufferedDamage(prior, { ...prior })).toBe(false);
	});
});

describe("Circling Stance (p181)", () => {
	const rules = rulesOf(["knife-basics"]);
	const context = (beside) => ({ stance: "circlingStance", weapon: { kind: "melee", melee: true }, emptyBeside: beside });

	it("halves the dodge bonus with a square beside the character empty", () => {
		expect(effectsOf(rules, "attack", context(true)).halveDodge).toBe(true);
		expect(effectsOf(rules, "attack", context(false)).halveDodge).toBeUndefined();
		expect(asked(rules, "attack", context(undefined), "attack")).toContain("Circling Stance: a square next to you is empty");
	});

	it("reads the squares around the character", () => {
		const around = (blocked) => emptyBeside({ x: 5, y: 5 }, new Set(blocked));
		expect(around([])).toBe(true);
		const ring = [];
		for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) if (dx || dy) ring.push(`${5 + dx},${5 + dy}`);
		expect(around(ring)).toBe(false);
		expect(around(ring.slice(1))).toBe(true);
		expect(emptyBeside(null, new Set())).toBeUndefined();
	});
});

describe("Opportunist's half damage goes with its own final attack (p177)", () => {
	const rules = rulesOf(["opportunist"]);

	it("binds to the attack its button opens", () => {
		expect(effectsOf(rules, "attack", { action: "finalAttack", finalRule: "opportunist" }).damageScale).toBe(0.5);
		expect(effectsOf(rules, "attack", { action: "finalAttack", finalRule: "" }).damageScale).toBeUndefined();
		expect(effectsOf(rules, "attack", { action: "standardAttack", finalRule: "opportunist" }).damageScale).toBeUndefined();
		expect(asked(rules, "attack", { action: "finalAttack" }, "attack")).toContain("Opportunist's final attack: half damage");
	});

	it("knows where a final attack came from unless it was picked by hand", () => {
		expect(finalRuleOf({ preset: "opportunist", action: "finalAttack", finalFrom: "feat" })).toBe("opportunist");
		expect(finalRuleOf({ preset: "", action: "finalAttack", finalFrom: "feat" })).toBe("");
		expect(finalRuleOf({ preset: undefined, action: "finalAttack", finalFrom: "feat" })).toBeUndefined();
		expect(finalRuleOf({ preset: undefined, action: "finalAttack", finalFrom: "coverFire" })).toBe("");
		expect(finalRuleOf({ preset: undefined, action: "standardAttack", finalFrom: null })).toBe("");
	});
});

describe("Snake Strike's die (p177)", () => {
	it("keeps the drawn weapon on the Feint, and its die for that weapon's first hit this round", () => {
		const kept = withFeint([], { uuid: "t", combat: "c", round: 2, snake: true, weapon: "knife" });
		expect(kept).toEqual([{ uuid: "t", combat: "c", round: 2, snake: true, weapon: "knife" }]);
		const now = { uuid: "t", combat: "c", round: 2 };
		expect(snakeFeintOf(kept, now)).toEqual({ snake: true, weapon: "knife", spent: false });
		expect(snakeFeintOf(kept, { ...now, round: 3 })).toEqual({ snake: false, weapon: null, spent: false });
		expect(snakeDie(snakeFeintOf(kept, now), "knife")).toBe(true);
		expect(snakeDie(snakeFeintOf(kept, now), "pistol")).toBe(false);
		expect(snakeDie(snakeFeintOf(kept, now), "")).toBe(false);
		const spent = withSnakeSpent(kept, "t", true);
		expect(snakeDie(snakeFeintOf(spent, now), "knife")).toBe(false);
		expect(snakeDie(snakeFeintOf(withSnakeSpent(spent, "t", false), now), "knife")).toBe(true);
	});

	it("is asked when the Feint kept no weapon", () => {
		const kept = withFeint([], { uuid: "t", combat: "c", round: 2, snake: true });
		expect(snakeDie(snakeFeintOf(kept, { uuid: "t", combat: "c", round: 2 }), "knife")).toBeUndefined();
		// A plain Feint keeps no weapon.
		expect(withFeint([], { uuid: "t", combat: "c", round: 2, weapon: "knife" })).toEqual([{ uuid: "t", combat: "c", round: 2 }]);
	});

	it("keeps its free draw asked, and remembers the weapon", () => {
		const draw = doc("feats/snake-strike").system.rules.find((rule) => rule.id === "draw");
		expect(draw.when.ask).toBe(true);
		expect(draw.keepsDraw).toBe(true);
		expect(doc("feats/snake-strike").system.rules.find((rule) => rule.id === "sneak").when).toEqual({ targetFeinted: "snake" });
	});
});

describe("darts and shuriken (p306–307)", () => {
	it("make 2 and 3 attacks a half action, which may go at other targets", () => {
		const flurry = (file) => doc(`weapons/${file}`).system.rules.find((rule) => rule.key === "flurry").value;
		expect(flurry("dart-cal1")).toBe(2);
		expect(flurry("shuriken-cal1")).toBe(3);
	});
});

describe("stray hits (Table 5.4, p332)", () => {
	const tokens = [
		{ id: "target", distance: 0 }, { id: "beside", distance: 5 }, { id: "near", distance: 25 }, { id: "far", distance: 40 },
		{ id: "attacker", distance: 60 }, { id: "unmeasured", distance: null }
	];

	it("offers those within the row's reach of the target, nearest first, and the attacker last", () => {
		expect(strayCandidates(tokens, { target: "target", attacker: "attacker", feet: 5 })).toEqual(["beside", "attacker"]);
		expect(strayCandidates(tokens, { target: "target", attacker: "attacker", feet: 30 })).toEqual(["beside", "near", "attacker"]);
		expect(strayCandidates(tokens, { target: "target", attacker: "", feet: 30 })).toEqual(["beside", "near"]);
		expect(strayCandidates([], { target: "target", attacker: "attacker", feet: 30 })).toEqual([]);
	});
});

describe("the attack card's notes that repeat what's applied (p318–323)", () => {
	const notesOf = (file, context = {}) => ruleNotes(
		doc(`upgrades/${file}`).system.rules.filter((rule) => rule.scope === "attack").map((rule) => ({ ...rule, when: { ...rule.when, item: "w" } })),
		"attack", { weapon: { id: "w" }, ...context }
	);

	it("drops the holsters', sheaths', slings', grips', bipod's and tripod's notes from the card", () => {
		for (const file of ["bipod", "tripod", "holster-concealed", "holster-holdout", "holster-shoulder", "holster-tactical", "sheath-concealed",
			"sheath-holdout", "sling-patrol", "sling-tactical", "custom-grip", "custom-grip-firearm-upgrades"]) {
			expect(notesOf(file), file).toEqual([]);
			// The item sheet still lists the note (scope null).
			expect(ruleNotes(doc(`upgrades/${file}`).system.rules, null).length, file).toBeGreaterThan(0);
		}
	});

	it("keeps a sight's note only while the map's light isn't read", () => {
		expect(notesOf("sight-thermal-no-magnification", { mapLight: true })).toEqual([]);
		expect(notesOf("sight-thermal-no-magnification", { mapLight: false }).length).toBe(1);
		expect(notesOf("sight-night-vision-1-5x-4x", { mapLight: false }).length).toBe(1);
	});

	it("drops the tracer's line in a fight, where it's applied", () => {
		expect(shownReminders(["tracer"], { inCombat: true })).toEqual([]);
		expect(shownReminders(["tracer"], { inCombat: false })).toEqual(["tracer"]);
		expect(shownReminders(["whitePhosphorus"], { inCombat: true })).toEqual(["whitePhosphorus"]);
	});
});
