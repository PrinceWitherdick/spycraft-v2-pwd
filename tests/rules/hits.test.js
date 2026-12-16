import { describe, expect, it } from "vitest";
import { combatProfile } from "../../module/rules/character.js";
import {
	BLAST_TAKEDOWN,
	cutHit,
	dazzleEffect,
	drAgainstHit,
	ownDamageCuts,
	planDazzle,
	planInjury,
	planNamedInjury,
	planSpecialHit,
	planStandardHit,
	resistanceTo,
	shotAmount
} from "../../module/rules/hits.js";
import { hitSaves } from "../../module/rules/feat-rules.js";
import { ruleProblems } from "../../module/rules/rule-problems.js";
import { rulesOf } from "./feats/feat-data.js";

const SCORES = { str: 10, dex: 10, con: 12, int: 10, wis: 12, cha: 10 };

/** An agent or special NPC, unhurt. */
const special = (overrides = {}) => ({
	statuses: [], combat: combatProfile(), scores: SCORES, saves: { fortitude: 2, reflex: 2, will: 2 },
	vitality: 30, wounds: 12, woundsMax: 12, size: "M", stress: 0, subdual: 0, injuries: [], ...overrides
});

/** A standard NPC with no damage this scene. */
const standard = (overrides = {}) => ({
	statuses: [], combat: combatProfile(), scores: SCORES, saves: { fortitude: 3, reflex: 3, will: 3 },
	sceneDamage: 0, toughUsed: 0, tough: 0, damageSave: 4, ...overrides
});

/**
 * Dice that come up as given, in order, and note each formula rolled.
 * @param {...number} results Each roll's total; 1 once they run out.
 */
function dice(...results) {
	const queue = [...results];
	const formulas = [];
	return { formulas, random: () => 0, roll: (formula) => (formulas.push(formula), queue.length ? queue.shift() : 1) };
}

const keys = (plan) => plan.lines.map((line) => line.key);
const added = (plan) => plan.add.map((entry) => entry.id);

describe("shot amounts, resistance and DR", () => {
	it("halves for a successful Reflex save, never below 1", () => {
		expect(shotAmount(9, true)).toBe(4);
		expect(shotAmount(1, true)).toBe(1);
		expect(shotAmount(7.6)).toBe(7);
		// Half of nothing is still nothing (M149).
		expect(shotAmount(0, true)).toBe(0);
	});

	it("reads resistance by code or by damage type, and immunity as all", () => {
		expect(resistanceTo({ FR: 3, fire: 5 }, "fire")).toBe(5);
		expect(resistanceTo({ fire: "all" }, "fire")).toBe("all");
		expect(resistanceTo({}, "fire")).toBe(0);
	});

	it("lets a Called Shot past armor and gear DR but not a character's own (p357, p449)", () => {
		const combat = combatProfile({ dr: { melee: 4, ranged: 2 }, naturalDr: 3 });
		expect(drAgainstHit(combat, { against: "melee" })).toBe(7);
		expect(drAgainstHit(combat, { against: "ranged" })).toBe(5);
		expect(drAgainstHit(combat, { calledShot: true })).toBe(3);
		expect(drAgainstHit(combat, { ignoreDr: true })).toBe(0);
	});

	it("meets only gear made for the eyes or head on a Called Shot (M137, p235)", () => {
		const combat = combatProfile({ dr: { melee: 4, ranged: 2 }, naturalDr: 1, calledShotDr: { melee: 2, ranged: 2 } });
		expect(drAgainstHit(combat, { calledShot: true, against: "ranged" })).toBe(3);
		expect(drAgainstHit(combat, { against: "ranged" })).toBe(3);
	});

	it("doubles the DR against hollow-point and frangible rounds (p322–323)", () => {
		const combat = combatProfile({ dr: { melee: 4, ranged: 2 }, naturalDr: 3 });
		expect(drAgainstHit(combat, { against: "ranged", drMultiplier: 2 })).toBe(10);
	});
});

describe("damage cuts by type", () => {
	it("reads a character's own points off each die of collision and falling damage (Fall Guy, Spider Mastery, p83, p198)", () => {
		expect(ownDamageCuts({ collisionCut: 2, fallingCut: 3 })).toEqual({ collision: { perDie: 2 }, falling: { perDie: 3 } });
		expect(ownDamageCuts(null)).toEqual({ collision: { perDie: 0 }, falling: { perDie: 0 } });
	});

	it("cuts each die of a matching type where the hit knows its dice, never below 1 a die, then halves", () => {
		const cuts = { collision: { perDie: 2 }, falling: { half: true } };
		expect(cutHit({ amounts: [12, 4], types: ["collision"], dice: 3 }, cuts).amounts).toEqual([6, 3]);
		expect(cutHit({ amounts: [9], types: ["falling"], dice: 3 }, cuts).amounts).toEqual([4]);
		const unknown = { amounts: [12], types: ["collision"] };
		expect(cutHit(unknown, cuts)).toBe(unknown);
		const other = { amounts: [12], types: ["lethal"], dice: 3 };
		expect(cutHit(other, cuts)).toBe(other);
	});
});

describe("dazzleEffect", () => {
	it("stuns for half the margin and deafens for twice that; blinds for a quarter (p336, p340)", () => {
		expect(dazzleEffect("stun", 5).add).toEqual([{ id: "stunned", rounds: 3 }, { id: "deafened", rounds: 6 }]);
		expect(dazzleEffect("blind", 5).add).toEqual([{ id: "blinded", rounds: 2 }]);
		expect(dazzleEffect("stun", 1).stress).toBe("1d4");
	});
});

describe("planSpecialHit", () => {
	it("takes a hit from vitality and reports it", async () => {
		const plan = await planSpecialHit(special(), { amounts: [10] }, dice());
		expect(plan.update).toEqual({ vitality: 20 });
		expect(keys(plan)).toEqual(["spycraft.damage.healthLine"]);
		expect(plan.saves).toEqual([]);
	});

	it("lets a Called Shot ignore worn armor but not an NPC's damage reduction quality", async () => {
		const target = special({ combat: combatProfile({ dr: { melee: 0, ranged: 4 }, naturalDr: 3 }) });
		expect((await planSpecialHit(target, { amounts: [10] }, dice())).update.vitality).toBe(27);
		expect((await planSpecialHit(target, { amounts: [10], calledShot: true }, dice())).update.vitality).toBe(23);
	});

	it("asks for the massive damage save on 25 or more (p333)", async () => {
		const plan = await planSpecialHit(special({ vitality: 60 }), { amounts: [55] }, dice());
		expect(plan.saves[0]).toMatchObject({ key: "fortitude", dc: 27, consequence: { type: "ouch", injury: 55, severe: true } });
	});

	it("folds a chosen critical injury into the hit's plan (p331, p334)", async () => {
		// 2 dice on 20 damage against Con 12: the attacker may take an injury instead of wounds. 38 on the Table of Ouch is a broken limb.
		const plan = await planSpecialHit(special(), { amounts: [20], criticalDice: 2, critical: "injury" }, dice(38, 3));
		expect(plan.update.vitality).toBe(10);
		expect(plan.update.injuries).toEqual([{ key: "brokenLimb", missions: 3, attribute: "", limb: "" }]);
		expect(plan.fluid).toContainEqual({ event: "criticalInjury", value: -10 });
		expect(keys(plan)).toContain("spycraft.damage.injuryLine");
	});

	it("counts an injury's stress with the hit's for one Will save", async () => {
		// Out of vitality, a critical brings an injury on top; 31 is bleeding, whose 1d8 stress tops Wis 12.
		const target = special({ vitality: 0, stress: 10 });
		const plan = await planSpecialHit(target, { amounts: [21], criticalDice: 1 }, dice(31, 8));
		expect(plan.gain).toContain("bleeding");
		expect(plan.update.stress).toBe(18);
		expect(plan.saves.filter((save) => save.key === "will")).toHaveLength(1);
	});

	it("skips bang against the deafened, and knocks down on more than 20 (p336)", async () => {
		expect((await planSpecialHit(special({ statuses: ["deafened"] }), { amounts: [30], types: ["bang"] }, dice())).saves).toEqual([]);
		const plan = await planSpecialHit(special(), { amounts: [BLAST_TAKEDOWN + 1], types: ["bang"] }, dice());
		expect(plan.saves.map((save) => save.consequence.type)).toEqual(["stun", "takedown"]);
	});

	it("raises only the takedown save's DC for Clothesline (p191)", async () => {
		const plain = await planSpecialHit(special(), { amounts: [8], qualities: ["TKD"] }, dice());
		const clothesline = await planSpecialHit(special(), { amounts: [8], qualities: ["TKD"], takedownDcBonus: 4 }, dice());
		const takedown = (plan) => plan.saves.find((save) => save.consequence.type === "takedown").dc;
		expect(takedown(clothesline)).toBe(takedown(plain) + 4);
	});

	it("breaks a limb with no Table of Ouch roll on Snap!'s failed save (p190, p334; F-174)", async () => {
		const snap = { kind: "trick", key: "snap", text: "Snap!", group: "grapple", needs: "opponentPinned", name: "Submission Basics", save: { key: "fortitude", dc: "10 + @damage/2", consequence: "injury", injury: "brokenLimb" } };
		expect(ruleProblems(snap)).toEqual([]);
		expect(ruleProblems({ ...snap, save: { key: "fortitude", consequence: "featCondition" } })).toContain("a save's condition consequence names a condition");
		const [save] = hitSaves([snap], 8);
		expect(save).toMatchObject({ save: "fortitude", dc: 14, consequence: { type: "injury", key: "brokenLimb" } });
		const chooseLimb = async () => "arm";
		const plan = await planNamedInjury({ ...special(), chooseLimb }, "brokenLimb", dice(3));
		expect(plan.update.injuries).toEqual([{ key: "brokenLimb", missions: 3, attribute: "", limb: "arm" }]);
		expect(keys(plan)).toContain("spycraft.damage.injuryNamed");
		const npc = await planNamedInjury({ ...standard(), injuries: [] }, "brokenLimb", dice(2), { standard: true });
		expect(npc.update.injuries).toEqual([{ key: "brokenLimb", missions: 2, attribute: "", limb: "" }]);
		expect((await planNamedInjury(special(), "nothing", dice())).update).toEqual({});
	});

	it("leaves Snap!'s limb to the attacker, \"a limb of your choice\" (p190; F-174)", () => {
		const snap = rulesOf(["submission-basics"]).find((rule) => rule.key === "snap");
		expect(snap.save).toMatchObject({ consequence: "injury", injury: "brokenLimb", limbBy: "attacker" });
		expect(ruleProblems(snap)).toEqual([]);
		const [save] = hitSaves([snap], 8);
		expect(save.consequence).toMatchObject({ type: "injury", key: "brokenLimb", limbBy: "attacker" });
		expect(ruleProblems({ ...snap, save: { ...snap.save, limbBy: "target" } })).toContain("limbBy is \"attacker\", on an injury save");
	});

	it("asks for the takedown save after subdual damage too (p304; F-251)", async () => {
		const plan = await planSpecialHit(special(), { amounts: [12], types: ["subdual"], qualities: ["TKD"] }, dice());
		const takedown = plan.saves.find((save) => save.consequence.type === "takedown");
		expect(takedown?.dc, "DC the damage before DR").toBe(12);
		// None when nothing got through.
		const stopped = await planSpecialHit(special({ combat: combatProfile({ resistances: { subdual: 20 } }) }), { amounts: [12], types: ["subdual"], qualities: ["TKD"] }, dice());
		expect(stopped.saves.some((save) => save.consequence.type === "takedown")).toBe(false);
	});

	it("saves against stress and subdual at the thresholds an ability raises (p341, p83; F-236)", async () => {
		const willAt = async (stress, thresholds) => (await planSpecialHit(special({ stress, thresholds, scores: { ...SCORES, wis: 14 } }), { amounts: [4], types: ["stress"] }, dice()))
			.saves.filter((save) => save.key === "will");
		// Wisdom 14: 18 stress is past the first threshold.
		expect(await willAt(14, undefined)).toHaveLength(1);
		// No Fear's 24: none at 18 or 24, the first at 25.
		expect(await willAt(14, { stress: 24 })).toHaveLength(0);
		expect(await willAt(20, { stress: 24 })).toHaveLength(0);
		expect((await willAt(21, { stress: 24 }))[0]?.dc).toBe(12);
		const fortitude = async (thresholds) => (await planSpecialHit(special({ thresholds, scores: { ...SCORES, con: 10 } }), { amounts: [12], types: ["subdual"] }, dice()))
			.saves.filter((save) => save.consequence.type === "knockout");
		expect(await fortitude(undefined)).toHaveLength(1);
		expect(await fortitude({ subdual: 13 })).toHaveLength(0);
	});

	it("marks a character dying once wounds drop below 0, and drops dying at death", async () => {
		const dying = await planSpecialHit(special({ vitality: 0, wounds: 2 }), { amounts: [5] }, dice());
		expect(dying.update.wounds).toBe(-3);
		expect(added(dying)).toEqual(["fatigued", "dying"]);
		const dead = await planSpecialHit(special({ vitality: 0, wounds: 2, statuses: ["fatigued", "dying"] }), { amounts: [14] }, dice());
		expect(added(dead)).toEqual(["dead"]);
		expect(dead.remove).toEqual(["dying"]);
	});

	it("carries a hit past the last of vitality into wounds, at the injury's Initiative cost (p333, Table 5.2)", async () => {
		const plan = await planSpecialHit(special({ vitality: 4 }), { amounts: [10] }, dice());
		expect(plan.update).toMatchObject({ vitality: 0, wounds: 6 });
		expect(plan.fluid).toContainEqual({ event: "loseWounds", value: -2 });
	});

	it("prices a critical injury by bulletproof and gritty (p408–409)", async () => {
		// Bulletproof: 2 dice only send the damage to wounds; gritty: 1 die may buy the injury.
		const bulletproof = await planSpecialHit(special(), { amounts: [20], criticalDice: 2, critical: "injury", injuryCost: 1 }, dice(38, 3));
		expect(bulletproof.update.injuries).toBeUndefined();
		expect(bulletproof.update.wounds).toBe(-8);
		const gritty = await planSpecialHit(special(), { amounts: [20], criticalDice: 1, critical: "injury", injuryCost: -1 }, dice(38, 3));
		expect(gritty.update.injuries).toHaveLength(1);
	});

	it("asks for the massive damage save on 50 or more of any type (p333)", async () => {
		const subdual = await planSpecialHit(special(), { amounts: [55], types: ["subdual"] }, dice());
		expect(subdual.saves).toContainEqual(expect.objectContaining({ dc: 27, consequence: { type: "ouch", injury: 55, severe: true } }));
		const small = await planSpecialHit(special(), { amounts: [30], types: ["subdual"] }, dice());
		expect(small.saves.some((save) => save.consequence.type === "ouch")).toBe(false);
	});

	it("rolls explosive stress and asks for the subdual save once for the hit", async () => {
		const explosive = await planSpecialHit(special(), { amounts: [8], types: ["explosive"] }, dice(3));
		expect(explosive.update.stress).toBe(5);
		const subdual = await planSpecialHit(special(), { amounts: [8, 8], types: ["subdual"] }, dice());
		expect(subdual.update.subdual).toBe(16);
		expect(subdual.saves.filter((save) => save.consequence.type === "knockout")).toHaveLength(1);
	});

	it("marks cold's subdual save to cost fatigue and Con, and builds exposure (p336)", async () => {
		const plan = await planSpecialHit(special({ exposure: { cold: 40 } }), { amounts: [14], types: ["cold"] }, dice());
		const knockout = plan.saves.find((save) => save.consequence.type === "knockout");
		expect(knockout.consequence).toMatchObject({ fatigue: true, exposure: "cold" });
		expect(knockout.modifiers).toBeUndefined();
		expect(plan.update.exposure).toEqual({ cold: 54, heat: 0 });
		expect(plan.saves.find((save) => save.consequence.type === "attribute")).toMatchObject({
			key: "fortitude", dc: 15, consequence: { attribute: "con", permanent: true }
		});
	});

	it("gives worn armor its penalty against heat's subdual save (p339)", async () => {
		const plan = await planSpecialHit(special({ combat: combatProfile({ armorType: "M" }) }), { amounts: [14], types: ["heat"] }, dice());
		const knockout = plan.saves.find((save) => save.consequence.type === "knockout");
		expect(knockout.consequence.exposure).toBe("heat");
		expect(knockout.modifiers).toEqual({ unnamed: -4 });
		expect(plan.update.exposure).toEqual({ cold: 0, heat: 14 });
	});
});

describe("planInjury", () => {
	it("drops wounds to −9 for a severe injury, and the character is then dying (p333)", async () => {
		const plan = await planInjury(special({ vitality: 0, wounds: 5, statuses: ["fatigued"] }), { injury: 55, severe: true }, dice(1, 2));
		expect(plan.update.wounds).toBe(-9);
		expect(plan.update.injuries).toHaveLength(1);
		expect(added(plan)).toEqual(["dying"]);
	});

	it("lowers the highest of an injury's attributes", async () => {
		// 55 on the Table of Ouch is brain damage, which heals in 1d4 missions.
		const plan = await planInjury(special({ scores: { ...SCORES, int: 16 } }), { injury: 40 }, dice(55, 2));
		expect(plan.update.injuries).toEqual([{ key: "brainDamage", missions: 2, attribute: "int" }]);
	});
});

describe("planDazzle", () => {
	it("stuns, deafens and costs 1d4 stress", async () => {
		const plan = await planDazzle(special(), "stun", 4, dice(3));
		expect(plan.add).toEqual([{ id: "stunned", rounds: 2 }, { id: "deafened", rounds: 4 }]);
		expect(plan.update).toEqual({ stress: 3 });
	});

	it("costs a construct no stress", async () => {
		expect((await planDazzle(special({ construct: true }), "blind", 4, dice(3))).update).toEqual({});
	});
});

describe("planStandardHit", () => {
	it("makes a Damage save against the scene's damage and clears it on a failure (p334)", async () => {
		const saved = await planStandardHit(standard(), { amounts: [10] }, dice(15));
		expect(saved.update).toEqual({ sceneDamage: 10, toughUsed: 0 });
		const failed = await planStandardHit(standard({ sceneDamage: 20 }), { amounts: [10] }, dice(5));
		expect(failed.update.sceneDamage).toBe(0);
		expect(added(failed)).toEqual(["dead"]);
	});

	it("is stunned and deafened by bang, and takes the 1d4 stress as a Damage save (p336)", async () => {
		// Fortitude 5 against DC 12 fails by 7: stunned 4 rounds, deafened 8; then 1d4 = 2 stress, saved on 14.
		const plan = await planStandardHit(standard(), { amounts: [12], types: ["bang"] }, dice(5, 2, 14));
		expect(plan.add).toEqual([{ id: "stunned", rounds: 4 }, { id: "deafened", rounds: 8 }]);
		expect(plan.update.sceneDamage).toBe(2);
		expect(keys(plan)).toEqual(["spycraft.damage.saveFailed", "spycraft.damage.stunned", "spycraft.damage.damageSaveLine"]);
	});

	it("says a critical's dice failed the Damage save, whatever the roll (p334; F-042)", async () => {
		// 10 damage is DC 15; a roll of 28 makes it, yet the critical's 1 die fails it.
		const plan = await planStandardHit(standard(), { amounts: [10], criticalDice: 1 }, dice(28));
		const line = plan.lines.find((entry) => entry.key === "spycraft.damage.damageSaveCriticalLine");
		expect(line?.data).toMatchObject({ result: 28, dc: 15, failures: 1, critical: 1 });
		const plain = await planStandardHit(standard(), { amounts: [10] }, dice(28));
		expect(keys(plain)).toContain("spycraft.damage.damageSaveLine");
	});

	it("ignores bang while deafened, even from earlier in the same hit", async () => {
		const deafened = await planStandardHit(standard({ statuses: ["deafened"] }), { amounts: [12], types: ["bang"] }, dice());
		expect(deafened.lines).toEqual([]);
		const twice = await planStandardHit(standard(), { amounts: [12, 12], types: ["bang"] }, dice(5, 2, 14));
		expect(twice.add.filter((entry) => entry.id === "stunned")).toHaveLength(1);
	});

	it("is knocked down by more than 20 bang damage (p336)", async () => {
		const plan = await planStandardHit(standard(), { amounts: [BLAST_TAKEDOWN + 1], types: ["bang"] }, dice(30, 1));
		expect(added(plan)).toEqual(["sprawled"]);
	});

	it("saves against a hit's stress on its own, after the hit's save (p334–336, p339; F-033)", async () => {
		// 10 fire brings 10 stress: the fire's save is against DC 15, the stress's then against the scene's 20.
		const plan = await planStandardHit(standard(), { amounts: [10], types: ["fire"] }, dice(20, 20));
		expect(plan.lines.map((line) => [line.data.amount, line.data.dc])).toEqual([[10, 15], [10, 20]]);
		expect(plan.update.sceneDamage).toBe(20);
		// Failing the stress's save knocks out; it doesn't kill.
		const out = await planStandardHit(standard(), { amounts: [10], types: ["fire"] }, dice(20, 1));
		expect(added(out)).toEqual(["unconscious"]);
		// Failing the fire's own save kills, and there's no stress save after.
		const dead = await planStandardHit(standard(), { amounts: [10], types: ["fire"] }, dice(1, 20));
		expect(added(dead)).toEqual(["dead"]);
		expect(dead.lines).toHaveLength(1);
	});

	it("knocks out rather than kills with stress or subdual (p334)", async () => {
		const plan = await planStandardHit(standard({ sceneDamage: 20 }), { amounts: [10], types: ["subdual"] }, dice(1));
		expect(added(plan)).toEqual(["unconscious"]);
	});

	it("knocks out rather than kills when only bruising's subdual got through (p332, p334)", async () => {
		const armored = standard({ sceneDamage: 30, combat: combatProfile({ dr: { melee: 6, ranged: 6 } }) });
		const plan = await planStandardHit(armored, { amounts: [4] }, dice(1));
		expect(added(plan)).toEqual(["unconscious"]);
	});

	it("costs the count for a failed save rolled on the spot (Table 5.2, p326; M150)", async () => {
		const failed = await planStandardHit(standard(), { amounts: [12], types: ["bang"] }, dice(1, 2, 14));
		expect(failed.fluid).toContainEqual({ event: "failedSave", value: -2 });
		const made = await planStandardHit(standard(), { amounts: [12], types: ["bang"] }, dice(30));
		expect(made.fluid).toEqual([]);
	});

	it("makes no Damage save, critical or not, against damage resisted to nothing (p333, p335; M149)", async () => {
		const fireproof = standard({ combat: combatProfile({ resistances: { fire: "all" } }) });
		const plan = await planStandardHit(fireproof, { amounts: [8], types: ["fire"], criticalDice: 1 }, dice(1));
		expect(plan.add).toEqual([]);
		expect(plan.saves ?? []).toEqual([]);
		expect(keys(plan)).toEqual(["spycraft.damage.noEffect"]);
	});

	it("stops at death", async () => {
		const plan = await planStandardHit(standard({ sceneDamage: 30 }), { amounts: [10, 10, 10] }, dice(1));
		expect(plan.lines).toHaveLength(1);
	});
});

describe("acid past the armor (p335)", () => {
	it("takes the worn armor's DR off, keeping the rest", () => {
		const combat = { ...combatProfile({ dr: { melee: 5, ranged: 4 } }), armorDr: { melee: 3, ranged: 3 } };
		expect(drAgainstHit(combat, { against: "ranged" })).toBe(4);
		expect(drAgainstHit(combat, { against: "ranged", ignoreArmorDr: true })).toBe(1);
	});
});
