import { describe, expect, it } from "vitest";
import { COVER_STRUCK, canSplit, coverStruck, holdsPersonalCover, unawareChoice } from "../../module/rules/combat.js";
import {
	ACTIONS,
	ATTACK_ACTIONS,
	ATTACK_TRICKS,
	COVER,
	FINAL_ATTACK,
	FORWARD_OBSERVER_DC,
	GUIDANCE_PENALTY,
	SQUARE_DEFENSE,
	assembleAttack,
	canFireIndirect,
	firesOnlyIndirect,
	forwardObserver,
	guidanceModifier,
	isTerminalGuided,
	hangTime,
	hasHangTime,
	attackKind,
	attributeDamage,
	coverFireDc,
	coverFireInRange,
	coverTakesHit,
	criticalEffect,
	criticalEffectDice,
	criticalMissOptions,
	drAgainst,
	injuryPrice,
	laserDamage,
	marginDamage,
	combineMultipliers,
	squaresApart,
	standsOpposite,
	footprintAdjacent,
	hitsFor,
	insideMinimumRange,
	maxIncrements,
	maxSquares,
	maxVolleys,
	parseRange,
	punishingSubdual,
	submersiblePenalty,
	rangePenalty,
	recoilPenalty,
	resolveAttack,
	shotsUsed,
	sizeModifier,
	stackCover,
	strafeHits,
	strengthToDamage,
	threatCost,
	unarmedDamage,
	vehicleDefense,
	attackDefense,
	dispositionSide,
	opposedSides,
	sameSide,
	exposedDex,
	sightDefense,
	SELF_GUIDANCE,
	adjustFireBonus,
	selfGuidance,
	attackConditionPenalty,
	coverDefense,
	outOfRange,
	targetAttackBonus
} from "../../module/rules/combat.js";
import { conditionModifiers } from "../../module/rules/conditions.js";

const trained = { trained: true, penalty: 0 };

describe("cover (Table 5.10)", () => {
	it("gives Defense and Reflex bonuses by quarter", () => {
		expect(COVER[1]).toEqual({ defense: 2, reflex: 1 });
		expect(COVER[4]).toEqual({ defense: 8, reflex: 4 });
	});

	it("adds personal and scenery cover up to total (p347's hostage behind a wall)", () => {
		expect(stackCover(2, 1)).toBe(3);
		expect(stackCover(3, 3)).toBe(4);
	});
});

describe("Size (Table 5.13)", () => {
	it("reads the combat modifier", () => {
		expect(sizeModifier("M")).toBe(0);
		expect(sizeModifier("S")).toBe(1);
		expect(sizeModifier("L")).toBe(-1);
		expect(sizeModifier("V")).toBe(-32);
	});
});

describe("Table 5.15", () => {
	it("has every action the dialog offers", () => {
		for (const key of ATTACK_ACTIONS) expect(ACTIONS, key).toHaveProperty(key);
		for (const key of ATTACK_TRICKS.filter((trick) => trick !== "none")) expect(ACTIONS[key].group, key).toBe("trick");
	});

	it("counts shots (p354–357)", () => {
		expect(shotsUsed({})).toBe(1);
		expect(shotsUsed({ trick: "burst" })).toBe(3);
		expect(shotsUsed({ action: "autofire", volleys: 4 })).toBe(12);
		expect(shotsUsed({ action: "autofire", volleys: 2, gatling: true })).toBe(50);
		expect(shotsUsed({ action: "kick" })).toBe(0);
		expect(maxVolleys(5)).toBe(0);
		expect(maxVolleys(20)).toBe(6);
		expect(maxVolleys(100)).toBe(10);
		expect(maxVolleys(50, true)).toBe(2);
		expect(maxVolleys(24, true)).toBe(0);
		expect(maxVolleys(1000, true)).toBe(10);
	});

	it("holds Autofire to 6 shots at least and a third of the shots left (p356)", () => {
		expect(maxVolleys(6)).toBe(2);
		expect(maxVolleys(8)).toBe(2);
		expect(maxVolleys(9)).toBe(3);
		expect(maxVolleys(Number.NaN)).toBe(0);
		// A gatling's 25 shots a volley are the tightest limit, but the others still apply.
		expect(maxVolleys(5, true)).toBe(0);
		expect(maxVolleys(75, true)).toBe(3);
		expect(maxVolleys(299, true)).toBe(10);
	});

	it("counts Strafe, Cover Fire, Suppressive Fire and final attack shots (p358, p362–363)", () => {
		expect(shotsUsed({ action: "strafe", volleys: 4 })).toBe(12);
		expect(shotsUsed({ action: "coverFire" })).toBe(5);
		expect(shotsUsed({ action: "suppressiveFire" })).toBe(5);
		expect(shotsUsed({ action: "finalAttack" })).toBe(1);
		expect(maxSquares(8)).toBe(0);
		expect(maxSquares(9)).toBe(3);
		expect(maxSquares(100)).toBe(10);
	});
});

describe("Strafe (p362–363)", () => {
	it("checks one result against each target, 2 more Defense per square", () => {
		const targets = [{ square: 1, defense: 14 }, { square: 2, defense: 12 }, { square: 4, defense: 13, cover: 2 }];
		expect(strafeHits(19, targets)).toEqual([
			{ square: 1, dc: 16, hit: true, hits: 1 },
			{ square: 2, dc: 16, hit: true, hits: 1 },
			{ square: 4, dc: 23, hit: false, hits: 0 }
		]);
	});

	it("gives each target its own cover and range penalty (p347, p349)", () => {
		const targets = [{ square: 1, defense: 14, cover: 4, range: 0 }, { square: 2, defense: 12, range: -2 }];
		expect(strafeHits(20, targets).map((entry) => entry.dc)).toEqual([20, 18]);
	});

	it("lands a gatling's extra hits per 5 over each target's Defense (p303)", () => {
		const targets = [{ square: 1, defense: 10 }, { square: 3, defense: 10 }];
		expect(strafeHits(24, targets, { gatling: true }).map((entry) => entry.hits)).toEqual([3, 2]);
		expect(hitsFor({ margin: 11, action: "finalAttack", finalFrom: "suppressiveFire", gatling: true })).toBe(3);
		expect(hitsFor({ margin: 11, action: "finalAttack", finalFrom: "coverFire", gatling: true })).toBe(1);
	});

	it("doubles the recoil penalty", () => {
		expect(recoilPenalty({ recoil: 14, strength: 10, mode: "F", strafe: true })).toBe(-8);
	});
});

describe("Cover Fire and final attacks (p358, p363)", () => {
	it("sets the Will DC at 10 + the ranged attack bonus", () => {
		expect(coverFireDc(7)).toBe(17);
	});

	it("reaches half the weapon's maximum range, if it has one and the distance is known", () => {
		expect([250, 255, null].map((feet) => coverFireInRange(feet, 500))).toEqual([true, false, null]);
		expect([null, 0].map((maxFeet) => coverFireInRange(9999, maxFeet))).toEqual([true, true]);
		expect(coverFireInRange(null, null)).toBe(true);
	});

	it("gives Suppressive Fire's final attack −4 and no Aim", () => {
		const base = { base: 5, attributeMod: 2, basics: trained, kind: "firearm", action: "finalAttack" };
		const attack = assembleAttack({ ...base, options: { aim: true, finalPenalty: FINAL_ATTACK.suppressiveFire.penalty } });
		expect(attack.bonus).toBe(3);
		expect(attack.shots).toBe(1);
	});

	it("gives Suppressive Fire's final attack the action's +1 error range, and Cover Fire's none (p358, p363)", () => {
		const base = { base: 5, attributeMod: 2, basics: trained, kind: "firearm", action: "finalAttack" };
		const plain = assembleAttack(base).error;
		expect(FINAL_ATTACK.suppressiveFire.error).toBe(ACTIONS.suppressiveFire.error);
		expect(assembleAttack({ ...base, options: { finalFrom: "suppressiveFire" } }).error).toBe(plain + 1);
		expect(assembleAttack({ ...base, options: { finalFrom: "coverFire" } }).error).toBe(plain);
		expect(assembleAttack({ ...base, options: { finalFrom: "feat" } }).error).toBe(plain);
		// Only a final attack takes it.
		expect(assembleAttack({ ...base, action: "standardAttack", options: { finalFrom: "suppressiveFire" } }).error).toBe(plain);
	});

	it("adds special ammunition's bonuses", () => {
		const attack = assembleAttack({ base: 5, attributeMod: 2, basics: trained, kind: "firearm", options: { ammo: [{ value: 1 }] } });
		expect(attack.bonus).toBe(8);
	});
});

describe("weapon kinds", () => {
	it("sorts categories into the critical miss table's kinds", () => {
		expect(attackKind("unarmed")).toBe("unarmed");
		expect(attackKind("exoticEdged")).toBe("melee");
		expect(attackKind("hurled")).toBe("hurled");
		expect(attackKind("servicePistol")).toBe("firearm");
		expect(attackKind("rocketLauncher")).toBe("firearm");
		expect(attackKind("explosive")).toBe("explosive");
	});

	it("uses the melee DR against muscle and the other against grenades and guns", () => {
		expect(drAgainst("melee")).toBe("melee");
		expect(drAgainst("hurled", ["lethal"])).toBe("melee");
		expect(drAgainst("hurled", ["explosive"])).toBe("ranged");
		expect(drAgainst("firearm")).toBe("ranged");
	});

	it("adds Strength to muscle-powered damage only (p331, p349)", () => {
		expect(strengthToDamage("melee", ["lethal"])).toBe(true);
		expect(strengthToDamage("hurled", ["explosive"])).toBe(false);
		expect(strengthToDamage("firearm", ["lethal"])).toBe(false);
		expect(strengthToDamage("melee", ["lethal"], true)).toBe(false);
	});
});

describe("damage from attributes", () => {
	it("deals 1d4 lethal with the Unarmed proficiency and 1d3 subdual without (p331)", () => {
		expect(unarmedDamage(true)).toEqual({ formula: "1d4", type: "lethal" });
		expect(unarmedDamage(false)).toEqual({ formula: "1d3", type: "subdual" });
	});

	it("doubles a positive Str modifier on a Kick (p360's example)", () => {
		expect(attributeDamage({ strength: 15, kick: true })).toBe(4);
		expect(attributeDamage({ strength: 8, kick: true })).toBe(-1);
	});

	it("counts Str 4 higher for a 1-handed weapon in both hands, and lets finesse use Dex", () => {
		expect(attributeDamage({ strength: 12 })).toBe(1);
		expect(attributeDamage({ strength: 12, twoHands: true })).toBe(3);
		expect(attributeDamage({ strength: 12, dexMod: 3, finesse: true, twoHands: true })).toBe(3);
	});
});

describe("range", () => {
	it("reads firearm and hurled increments", () => {
		expect(parseRange("25 ft.")).toEqual({ increment: 25, thrown: null, perMph: false });
		expect(parseRange("10 ft. × 4")).toEqual({ increment: 10, thrown: 4, perMph: false });
		expect(parseRange("1,200 ft.")).toEqual({ increment: 1200, thrown: null, perMph: false });
		expect(parseRange("")).toEqual({ increment: null, thrown: null, perMph: false });
		// A vehicle bomb has no increment of its own: the aircraft's current MPH gives it (p299; M119).
		expect(parseRange("per MPH")).toEqual({ increment: null, thrown: null, perMph: true });
	});

	it("penalizes −2 per increment past the first (p349's Colt M1911)", () => {
		expect(rangePenalty(20, 25).penalty).toBe(0);
		expect(rangePenalty(80, 25)).toEqual({ penalty: -6, increments: 4 });
	});

	it("reaches 5 or 10 increments, or a hurled weapon's own plus Str (p227)", () => {
		expect(maxIncrements("servicePistol", null)).toBe(10);
		expect(maxIncrements("pumpActionShotgun", null)).toBe(5);
		expect(maxIncrements("hurled", 4, 2)).toBe(6);
		expect(maxIncrements("hurled", 4, 9)).toBe(10);
	});

	it("is out of range past the increments a weapon reaches (p227, p349)", () => {
		expect(outOfRange(10, 25, 10)).toBe(false);
		expect(outOfRange(11, 25, 10)).toBe(true);
		expect(outOfRange(11, null, 10)).toBe(false);
	});
});

describe("cover against an attack (Table 5.10, p347)", () => {
	it("adds the cover's Defense, a feat's step less for partial cover", () => {
		expect(coverDefense(2)).toBe(4);
		expect(coverDefense(3, { coverStep: 1 })).toBe(4);
		expect(coverDefense(1, { coverStep: 2 })).toBe(0);
		// Total cover isn't softened by a feat.
		expect(coverDefense(4, { coverStep: 1 })).toBe(8);
	});

	it("is ignored by indirect fire (p302)", () => {
		expect(coverDefense(3, { indirect: true })).toBe(0);
	});
});

describe("a target's conditions (p342–344)", () => {
	const attackers = (statuses) => conditionModifiers(statuses).attackers;

	it("gives +4 to a helpless target's attackers within Melee Range only", () => {
		expect(targetAttackBonus(attackers(["helpless"]), { adjacent: true, ranged: true })).toBe(4);
		expect(targetAttackBonus(attackers(["helpless"]), { adjacent: false, ranged: true })).toBe(0);
		// A reach weapon two squares off is within Melee Range but not adjacent (p329, p344).
		expect(targetAttackBonus(attackers(["helpless"]), { adjacent: false, inMelee: true, ranged: false })).toBe(4);
	});

	it("costs a ranged attack on a prone target 2 from beyond Melee Range", () => {
		expect(targetAttackBonus(attackers(["prone"]), { adjacent: false, ranged: true })).toBe(-2);
		expect(targetAttackBonus(attackers(["prone"]), { adjacent: true, ranged: true })).toBe(0);
		expect(targetAttackBonus(attackers(["prone"]), { adjacent: false, ranged: false })).toBe(0);
	});

	it("gives +4 to an adjacent melee attack on a pinned target", () => {
		const pinned = attackers(["pinned"]);
		expect(targetAttackBonus(pinned, { adjacent: true, ranged: false }) - targetAttackBonus(pinned, { adjacent: true, ranged: true })).toBe(4);
		// Pinned's +4 needs the attacker adjacent, not just within Reach.
		expect(targetAttackBonus(pinned, { adjacent: false, inMelee: true, ranged: false })).toBe(0);
	});

	it("is nothing without conditions", () => {
		expect(targetAttackBonus(null, { adjacent: true, ranged: false })).toBe(0);
		expect(targetAttackBonus(attackers([]), { adjacent: false, ranged: true })).toBe(0);
	});
});

describe("the attacker's conditions (p342–344, p351)", () => {
	it("costs melee attacks a prone attacker's 2, not ranged ones", () => {
		const prone = conditionModifiers(["prone"]);
		expect(attackConditionPenalty(prone, { ranged: false, attribute: "str", kind: "melee" })).toBe(-2);
		expect(attackConditionPenalty(prone, { ranged: true, attribute: "dex", kind: "firearm" })).toBe(0);
	});

	it("costs a drunk attacker 2 with Dex-keyed attacks", () => {
		const drunk = conditionModifiers(["drunk"]);
		expect(attackConditionPenalty(drunk, { ranged: true, attribute: "dex", kind: "firearm" })).toBe(-2);
		expect(attackConditionPenalty(drunk, { ranged: false, attribute: "str", kind: "melee" })).toBe(0);
	});

	it("adds the underwater penalty to all but unarmed attacks", () => {
		expect(attackConditionPenalty(null, { ranged: false, attribute: "str", kind: "melee", underwater: -4 })).toBe(-4);
		expect(attackConditionPenalty(null, { ranged: false, attribute: "str", kind: "unarmed", underwater: -4 })).toBe(0);
	});
});

describe("recoil (p227)", () => {
	it("costs −1 in Single-Shot and the difference otherwise", () => {
		expect(recoilPenalty({ recoil: 12, strength: 10, mode: "S" })).toBe(-1);
		expect(recoilPenalty({ recoil: 12, strength: 10, mode: "F" })).toBe(-2);
		expect(recoilPenalty({ recoil: 12, strength: 12, mode: "F" })).toBe(0);
	});

	it("counts Brace and both hands toward Strength, and doubles for Strafe", () => {
		expect(recoilPenalty({ recoil: 16, strength: 10, mode: "B", braced: true })).toBe(-4);
		expect(recoilPenalty({ recoil: 16, strength: 10, mode: "B", twoHands: true })).toBe(-2);
		expect(recoilPenalty({ recoil: 16, strength: 10, mode: "F", strafe: true })).toBe(-12);
	});
});

describe("assembleAttack", () => {
	it("adds BAB, the attribute and the options", () => {
		const attack = assembleAttack({
			base: 5, attributeMod: 2, basics: trained, kind: "firearm", errorRange: 1, threatRange: 20,
			options: { range: -2, aim: true, brace: true, discretionary: 2, gear: 1 }
		});
		expect(attack.bonus).toBe(5 + 2 - 2 + 1 + 1 + 2 + 1);
		expect(attack.threat).toBe(20);
		expect(attack.error).toBe(1);
		expect(attack.errorCost).toBe(1);
	});

	it("stops a \"minimum 1\" cut at 1 (Grenade Basics, p183; F-184)", () => {
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "hurled", errorRange: 2, options: { errorToOne: 2 } }).error).toBe(1);
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "hurled", errorRange: 4, options: { errorToOne: 2 } }).error).toBe(2);
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "hurled", errorRange: 1, options: { errorIncrease: -2, errorToOne: 2 } }).error).toBe(0);
	});

	it("widens the error range and adds the penalty when untrained (p330)", () => {
		const attack = assembleAttack({ base: 3, attributeMod: 0, basics: { trained: false, penalty: -4 }, kind: "firearm", errorRange: 2 });
		expect(attack.bonus).toBe(-1);
		expect(attack.error).toBe(4);
	});

	it("costs −4 and +2 error range each for firing into and out of melee (p330)", () => {
		const attack = assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "firearm", options: { intoMelee: true, outOfMelee: true } });
		expect(attack.bonus).toBe(-8);
		expect(attack.error).toBe(5);
		const melee = assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "melee", options: { intoMelee: true } });
		expect(melee.bonus).toBe(0);
	});

	it("prices Autofire volleys and its error range (p356)", () => {
		const attack = assembleAttack({ base: 4, attributeMod: 0, basics: trained, kind: "firearm", action: "autofire", mode: "F", volleys: 3 });
		expect(attack.bonus).toBe(1);
		expect(attack.error).toBe(3);
		expect(attack.shots).toBe(9);
	});

	it("prices a Called Shot by the target's armor (p357)", () => {
		const attack = assembleAttack({
			base: 0, attributeMod: 0, basics: trained, kind: "firearm", trick: "calledShot",
			options: { calledShot: { armor: "M", helmet: true } }
		});
		expect(attack.bonus).toBe(-7);
	});

	it("widens the threat range for accurized weapons when trained and aimed (p303)", () => {
		const qualities = [{ code: "ACC", param: "" }, { code: "SPA", param: "" }];
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "firearm", qualities, threatRange: 20, options: { aim: true } }).threat).toBe(19);
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "firearm", qualities, threatRange: 20, options: { aim: true, brace: true } }).threat).toBe(18);
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: { trained: false, penalty: -4 }, kind: "firearm", qualities, threatRange: 20, options: { aim: true } }).threat).toBe(20);
	});

	it("reads inaccurate, massive, dependable and unreliable (p303–304)", () => {
		const inaccurate = assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "firearm", qualities: [{ code: "INA", param: "–2" }] });
		expect(inaccurate.bonus).toBe(-2);
		const massive = assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "melee", qualities: [{ code: "MAS", param: "" }], options: { strength: 14 } });
		expect(massive.bonus).toBe(-4);
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "firearm", qualities: [{ code: "DEP", param: "" }] }).errorCost).toBe(2);
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "firearm", qualities: [{ code: "UNR", param: "" }] }).errorCost).toBe(0);
	});

	it("gives flanking +2 in melee and +1 at range (p343)", () => {
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "melee", options: { flanking: true } }).bonus).toBe(2);
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "firearm", options: { flanking: true } }).bonus).toBe(1);
	});

	it("treats a thrown melee weapon as a ranged attack (p303, p330, p343)", () => {
		const thrown = assembleAttack({
			base: 0, attributeMod: 0, basics: trained, kind: "melee", errorRange: 1,
			options: { thrown: 1, range: -2, intoMelee: true, flanking: true }
		});
		// −2 to throw it, −2 for range, −4 into melee, +1 for flanking at range.
		expect(thrown.bonus).toBe(-2 - 2 - 4 + 1);
		expect(thrown.error).toBe(3);
	});

	it("keeps only one discretionary modifier within ±4 (p348)", () => {
		expect(assembleAttack({ base: 0, attributeMod: 0, basics: trained, kind: "melee", options: { discretionary: 7 } }).bonus).toBe(4);
	});
});

describe("resolveAttack", () => {
	it("hits on the Defense or more, with no automatic hits or misses (p330–332)", () => {
		expect(resolveAttack({ natural: 20, bonus: 0, threat: 20, error: 1, defense: 21 })).toMatchObject({ hit: false, threat: false });
		expect(resolveAttack({ natural: 1, bonus: 20, threat: 20, error: 1, defense: 15 })).toMatchObject({ hit: true, error: false });
		expect(resolveAttack({ natural: 20, bonus: 5, threat: 20, error: 1, defense: 15 })).toMatchObject({ hit: true, threat: true, margin: 10 });
	});

	it("counts a negative result as an error (p332)", () => {
		expect(resolveAttack({ natural: 3, bonus: -5, threat: 20, error: 1, defense: 10 }).error).toBe(true);
	});

	it("sends a miss that only cover caused into the cover (p347's hostage)", () => {
		expect(resolveAttack({ natural: 10, bonus: 5, threat: 20, error: 1, defense: 14, cover: 4 })).toMatchObject({ hit: false, coverHit: true });
		expect(resolveAttack({ natural: 10, bonus: 2, threat: 20, error: 1, defense: 14, cover: 4 }).coverHit).toBe(false);
		// A hit through ½ cover lands on the target.
		expect(resolveAttack({ natural: 15, bonus: 5, threat: 20, error: 1, defense: 14, cover: 4 })).toMatchObject({ hit: true, coverHit: false });
	});

	it("makes even a hit get through total cover first (Table 5.10's note, p347)", () => {
		expect(resolveAttack({ natural: 18, bonus: 10, threat: 20, error: 1, defense: 14, cover: 8 })).toMatchObject({ hit: true, coverHit: true });
		expect(coverTakesHit({ result: 13, defense: 14, cover: 8, hit: false })).toBe(false);
	});

	it("scores a Triumph at 75 (p332)", () => {
		expect(resolveAttack({ natural: 15, bonus: 60, threat: 20, error: 1, defense: 30 }).triumph).toBe(true);
	});
});

describe("hits", () => {
	it("lands a burst's shots by margin (p357)", () => {
		expect(hitsFor({ margin: 0, trick: "burst" })).toBe(1);
		expect(hitsFor({ margin: 5, trick: "burst" })).toBe(2);
		expect(hitsFor({ margin: 12, trick: "burst" })).toBe(3);
		expect(hitsFor({ margin: -1, trick: "burst" })).toBe(0);
	});

	it("lands Autofire hits per 4 over, at most one per volley (p356)", () => {
		expect(hitsFor({ margin: 9, action: "autofire", volleys: 5 })).toBe(3);
		expect(hitsFor({ margin: 30, action: "autofire", volleys: 3 })).toBe(3);
		expect(hitsFor({ margin: 9, action: "autofire", volleys: 10, gatling: true })).toBe(5);
	});
});

describe("criticals", () => {
	it("costs 1 die, one fewer for lasers, and more for big items (p331, p340, p226)", () => {
		expect(threatCost({})).toBe(1);
		expect(threatCost({ types: ["laser"] })).toBe(0);
		expect(threatCost({ itemSize: "C" })).toBe(3);
	});

	it("sends a critical to wounds, or offers a critical injury (p331)", () => {
		expect(criticalEffect({ dice: 1, target: "special", damage: 20, con: 12, vitality: 10 })).toMatchObject({ toWounds: true, injury: null });
		expect(criticalEffect({ dice: 2, target: "special", damage: 20, con: 12, vitality: 10 }).injury).toBe("choice");
		expect(criticalEffect({ dice: 2, target: "special", damage: 10, con: 12, vitality: 10 }).injury).toBeNull();
		expect(criticalEffect({ dice: 1, target: "special", damage: 5, vitality: 0 }).injury).toBe("extra");
	});

	it("fails a standard character's Damage saves and doubles an item's (p331, p226)", () => {
		expect(criticalEffect({ dice: 6, target: "standard" }).failures).toBe(4);
		expect(criticalEffect({ dice: 1, target: "item" }).doubled).toBe(true);
		expect(criticalEffect({ dice: 0, target: "standard" }).failures).toBe(0);
	});

	it("moves a critical injury's price with bulletproof and gritty, not the critical's (p408–409)", () => {
		expect(injuryPrice(10)).toBe(2);
		expect(injuryPrice(0)).toBe(1);
		expect(injuryPrice(10, 1)).toBe(3);
		expect(injuryPrice(10, -1)).toBe(1);
		// A critical always takes a die.
		expect(injuryPrice(0, -1)).toBe(1);
		const special = { target: "special", damage: 20, con: 12, vitality: 10 };
		expect(criticalEffect({ ...special, dice: 2, injuryCost: 1 }).injury).toBeNull();
		expect(criticalEffect({ ...special, dice: 3, injuryCost: 1 }).injury).toBe("choice");
		expect(criticalEffect({ ...special, dice: 1, injuryCost: -1 }).injury).toBe("choice");
		expect(criticalEffect({ ...special, dice: 1, vitality: 0, injuryCost: 1 })).toMatchObject({ toWounds: true, injury: null });
	});

	it("counts a critical's dice past its price, not a henchman's surcharge (p331, p333, p340, p449–450)", () => {
		expect(criticalEffectDice({ threatDice: 1, threatCost: 1 })).toBe(1);
		expect(criticalEffectDice({ threatDice: 2, threatCost: 1 })).toBe(2);
		// A henchman's +1 and a mastermind's +2 buy no more effect.
		expect(criticalEffectDice({ threatDice: 2, threatCost: 2 })).toBe(1);
		expect(criticalEffectDice({ threatDice: 4, threatCost: 3 })).toBe(2);
		// A laser's free activation counts as a die, and dice spent on it count on top.
		expect(criticalEffectDice({ threatDice: 0, threatCost: 0 })).toBe(1);
		expect(criticalEffectDice({ threatDice: 1, threatCost: 0 })).toBe(2);
		// A Triumph's free critical, and dice added to it.
		expect(criticalEffectDice({ threatDice: 0, threatCost: 2, free: 1 })).toBe(1);
		expect(criticalEffectDice({ threatDice: 1, threatCost: 1, free: 1 })).toBe(2);
	});

	it("reads Table 5.4 by dice and error range (p332)", () => {
		expect(criticalMissOptions("firearm", 1, 1).map((row) => row.key)).toEqual(["dud"]);
		expect(criticalMissOptions("firearm", 2, 1).map((row) => row.key)).toEqual(["jam"]);
		expect(criticalMissOptions("firearm", 2, 2).map((row) => row.key)).toEqual(["jam", "hitsAdjacent"]);
		expect(criticalMissOptions("firearm", 4, 2).map((row) => row.key)).toEqual(["broken"]);
		expect(criticalMissOptions("melee", 6, 3).map((row) => row.key)).toEqual(["destroyedSelf"]);
		expect(criticalMissOptions("unarmed", 2, 1, 2).map((row) => row.key)).toEqual(["trip"]);
	});

	it("shifts Table 5.4 a row up for an unreliable weapon's free activation (p304)", () => {
		expect(criticalMissOptions("firearm", 0, 1, 0).map((row) => row.key)).toEqual(["dud"]);
		expect(criticalMissOptions("firearm", 1, 1, 0).map((row) => row.key)).toEqual(["jam"]);
		expect(criticalMissOptions("firearm", 0, 1, 1)).toEqual([]);
	});
});

describe("laser damage over range (p340)", () => {
	it("loses a die per increment past the first, never the last", () => {
		expect(laserDamage("3d6", 1)).toBe("3d6");
		expect(laserDamage("3d6", 3)).toBe("1d6");
		expect(laserDamage("3d6 + 2", 5)).toBe("1d6 + 2");
	});
});

describe("where tokens stand", () => {
	it("measures squares between footprints, edge to edge", () => {
		const one = (x, y) => ({ x, y, w: 1, h: 1 });
		expect(squaresApart(one(0, 0), one(1, 1))).toBe(0);
		expect(squaresApart(one(0, 0), one(3, 0))).toBe(2);
		expect(squaresApart({ x: 0, y: 0, w: 2, h: 2 }, one(2, 1))).toBe(0);
	});

	it("finds a teammate directly opposite across the target (p343)", () => {
		const target = { x: 0, y: 0 };
		const width = 100;
		expect(standsOpposite({ attacker: { x: -100, y: 0 }, target, ally: { x: 100, y: 0 }, width })).toBe(true);
		expect(standsOpposite({ attacker: { x: -100, y: -100 }, target, ally: { x: 100, y: 100 }, width })).toBe(true);
		expect(standsOpposite({ attacker: { x: -100, y: 0 }, target, ally: { x: 0, y: 100 }, width })).toBe(false);
		expect(standsOpposite({ attacker: { x: -100, y: 0 }, target, ally: { x: -200, y: 0 }, width })).toBe(false);
	});
});

describe("attackDefense (p303, p322, p340)", () => {
	const defense = { total: 20, dodge: 5, size: 3 };
	it("keeps Defense whole against an ordinary attack", () => {
		expect(attackDefense(defense)).toBe(20);
	});
	it("drops the dodge bonus for lasers and gatling Autofire", () => {
		expect(attackDefense(defense, { ignoreDodge: true })).toBe(15);
	});
	it("halves the dodge and Size bonuses for flechette, rounding down", () => {
		expect(attackDefense(defense, { halveDodgeSize: true })).toBe(15);
		expect(attackDefense(defense, { ignoreDodge: true, halveDodgeSize: true })).toBe(13);
	});
	it("leaves penalties alone", () => {
		expect(attackDefense({ total: 8, dodge: 0, size: -2 }, { halveDodgeSize: true })).toBe(8);
	});
	it("treats an Anticipate's dodge as any other dodge bonus (p356)", () => {
		expect(attackDefense(defense, { extraDodge: 2 })).toBe(22);
		expect(attackDefense(defense, { extraDodge: 2, ignoreDodge: true })).toBe(15);
		// (5 + 2) halved to 3, and Size 3 to 1.
		expect(attackDefense(defense, { extraDodge: 2, halveDodgeSize: true })).toBe(16);
	});
});

describe("sightDefense (p342–344, p353)", () => {
	const mods = (active, extra = {}) => ({ active, targetDefense: 0, smoke: 0, ...extra });
	it("adds blinded's +8, and the same against a target the attacker can't see", () => {
		expect(sightDefense(mods(["blinded"], { targetDefense: 8 }), mods([]))).toBe(8);
		expect(sightDefense(mods([]), mods(["invisible"]))).toBe(8);
		expect(sightDefense(mods(["fixated"]), mods([]))).toBe(8);
		// Blind already, an invisible target adds nothing more.
		expect(sightDefense(mods(["blinded"], { targetDefense: 8 }), mods(["invisible"]))).toBe(8);
	});
	it("counts smoke once, at its thickest on either side", () => {
		expect(sightDefense(mods([], { smoke: 2 }), mods([], { smoke: 4 }))).toBe(4);
		expect(sightDefense(null, null)).toBe(0);
	});
});

describe("vehicleDefense (p289)", () => {
	it("adds the driver's Dex while moving and any lead in Acceleration and Turning", () => {
		expect(vehicleDefense({ base: 10 })).toBe(10);
		expect(vehicleDefense({ base: 10, moving: true, driverDex: 3 })).toBe(13);
		expect(vehicleDefense({ base: 10, vehicle: { acceleration: 4, turning: 2 }, attacker: { acceleration: 1, turning: 3 } })).toBe(13);
	});
});

describe("hang time (Table 4.79, p302)", () => {
	it("delays the attack by range increments", () => {
		expect(hangTime(1)).toBe(0);
		expect(hangTime(2)).toBe(1);
		expect(hangTime(3)).toBe(1);
		expect(hangTime(4)).toBe(2);
		expect(hangTime(6)).toBe(2);
		expect(hangTime(7)).toBe(3);
		expect(hangTime(10)).toBe(3);
	});

	it("applies to launchers, mortars, bombs, torpedoes and indirect artillery (p299–302, p314–315)", () => {
		expect(hasHangTime({ category: "grenadeLauncher" })).toBe(true);
		expect(hasHangTime({ category: "mortar" })).toBe(true);
		expect(hasHangTime({ category: "assaultRifle" })).toBe(false);
		expect(hasHangTime({ category: "vehicle", subCategory: "torpedo" })).toBe(true);
		expect(hasHangTime({ category: "vehicle", subCategory: "artillery" })).toBe(false);
		expect(hasHangTime({ category: "vehicle", subCategory: "artillery", indirect: true })).toBe(true);
		expect(hasHangTime({ category: "vehicle", subCategory: "missileLauncher", name: "Cruise missile" })).toBe(false);
	});

	it("targets a square, whose Defense is 15 (p331)", () => {
		expect(SQUARE_DEFENSE).toBe(15);
	});
});

describe("indirect fire and terminal guidance (p302, p316)", () => {
	it("lets weapons with the indirect fire quality, and grenade launchers, fire out of sight", () => {
		expect(canFireIndirect("grenadeLauncher")).toBe(true);
		expect(canFireIndirect("vehicle", [{ code: "IND", param: "" }])).toBe(true);
		expect(canFireIndirect("vehicle", [{ code: "IMP", param: "" }])).toBe(false);
		// Mortars always fire indirectly, so there's nothing to choose.
		expect(canFireIndirect("mortar")).toBe(true);
		expect(firesOnlyIndirect("mortar")).toBe(true);
		expect(firesOnlyIndirect("grenadeLauncher")).toBe(false);
	});

	it("caps a relayed attack at the forward observer's result, and stops it when their check fails", () => {
		expect(FORWARD_OBSERVER_DC).toBe(15);
		expect(forwardObserver(0)).toEqual({ allowed: true, cap: null });
		expect(forwardObserver(18)).toEqual({ allowed: true, cap: 18 });
		expect(forwardObserver(14)).toEqual({ allowed: false, cap: null });
	});

	it("reads laser, television and wire guidance as terminal", () => {
		expect(isTerminalGuided([{ code: "GUI", param: "laser" }])).toBe(true);
		expect(isTerminalGuided([{ code: "GUI", param: "Television" }])).toBe(true);
		expect(isTerminalGuided([{ code: "GUI", param: "wire" }])).toBe(true);
		expect(isTerminalGuided([{ code: "GUI", param: "IR" }])).toBe(false);
		expect(isTerminalGuided([{ code: "IMP", param: "" }])).toBe(false);
	});

	it("takes −20 unless aimed and aimed again each round of hang time", () => {
		expect(guidanceModifier({ aimed: false })).toBe(GUIDANCE_PENALTY);
		expect(guidanceModifier({ aimed: true })).toBe(0);
		expect(guidanceModifier({ aimed: true, aims: 1, rounds: 2, range: -6 })).toBe(-20 + 2);
		expect(guidanceModifier({ aimed: true, aims: 2, rounds: 2, range: -6 })).toBe(4);
	});

	it("takes away 1 increment's range penalty per Aim, no more than the penalty", () => {
		expect(guidanceModifier({ aimed: true, aims: 3, rounds: 3, range: -4 })).toBe(4);
		expect(guidanceModifier({ aimed: true, aims: 3, rounds: 3, range: 0 })).toBe(0);
	});
});

describe("sides by disposition", () => {
	it("puts secret tokens with the hostile ones, and neutral ones on no one's side", () => {
		expect([1, 0, -1, -2].map(dispositionSide)).toEqual([1, 0, -1, -1]);
		expect(opposedSides(1, -2)).toBe(true);
		expect(opposedSides(-1, -2)).toBe(false);
		expect(opposedSides(0, -1)).toBe(false);
		expect(opposedSides(undefined, 1)).toBe(false);
		expect(sameSide(-1, -2)).toBe(true);
		expect(sameSide(1, 1)).toBe(true);
		expect(sameSide(0, 0)).toBe(false);
		expect(sameSide(1, -1)).toBe(false);
		expect(sameSide(undefined, undefined)).toBe(false);
	});
});

describe("fixated on its source (p343)", () => {
	it("blinds a fixated attacker to all but its focus", () => {
		const fixated = { active: ["fixated"], targetDefense: 0, smoke: 0 };
		expect(sightDefense(fixated, { active: [] })).toBe(8);
		expect(sightDefense(fixated, { active: [] }, { onFocus: true })).toBe(0);
	});

	it("takes a positive Dex bonus from a fixated target's Defense against others", () => {
		expect(exposedDex({ mod: 3 })).toBe(-3);
		expect(exposedDex({ mod: -1 })).toBe(-0);
		expect(exposedDex(null)).toBe(-0);
	});
});

describe("feats' Burst and Autofire variants (p182)", () => {
	it("Two-Shot Burst uses 1 extra shot and lands at most 2 hits", () => {
		expect(shotsUsed({ trick: "twoShotBurst" })).toBe(2);
		expect(hitsFor({ margin: 12, trick: "twoShotBurst" })).toBe(2);
		expect(hitsFor({ margin: 3, trick: "twoShotBurst" })).toBe(1);
	});

	it("Autofire Supremacy lands a hit per 3 points, and its Strafe steps +1", () => {
		expect(hitsFor({ margin: 9, action: "autofire", volleys: 5 })).toBe(3);
		expect(hitsFor({ margin: 9, action: "autofire", volleys: 5, autofireStep: 3 })).toBe(4);
		expect(strafeHits(20, [{ square: 3, defense: 10 }], { step: 1 })[0].dc).toBe(13);
	});
});

describe("self-guided weapons and adjusted fire (p302)", () => {
	it("reads a weapon's guidance from its guided quality", () => {
		expect(selfGuidance([{ code: "GUI", param: "GPS" }])).toBe("gps");
		expect(selfGuidance([{ code: "GUI", param: "infrared" }])).toBe("infrared");
		expect(selfGuidance([{ code: "GUI", param: "IR" }])).toBe("infrared");
		expect(selfGuidance([{ code: "GUI", param: "wire" }])).toBeNull();
		expect(selfGuidance([{ code: "GUI", param: "laser" }])).toBeNull();
		expect(SELF_GUIDANCE.gps).toMatchObject({ defense: 15, noRange: true, deviation: 100 });
	});

	it("adds +1 morale an adjustment, up to the attacker's Wis modifier", () => {
		expect(adjustFireBonus(3, 2)).toBe(2);
		expect(adjustFireBonus(1, 2)).toBe(1);
		expect(adjustFireBonus(2, -1)).toBe(0);
	});
});

describe("damage for beating Defense (marginDamage, p182, p187)", () => {
	it("adds Impale's +1 for every 2 points over", () => {
		expect(marginDamage("1d8", 5, { perMargin: 2 })).toBe("1d8 + 2");
		expect(marginDamage("1d8", 1, { perMargin: 2 })).toBe("1d8");
	});

	it("doubles One-Two's damage at 4 or more over", () => {
		expect(marginDamage("1d4 + 1", 4, { doubleAt: 4 })).toBe("(1d4 + 1) * 2");
		expect(marginDamage("1d4 + 1", 3, { doubleAt: 4 })).toBe("1d4 + 1");
	});

	it("leaves a hit alone when the margin isn't known", () => {
		expect(marginDamage("1d8", null, { perMargin: 2, doubleAt: 4 })).toBe("1d8");
		expect(marginDamage("1d8", 9, {})).toBe("1d8");
	});
});

describe("combining multipliers (M137, p331)", () => {
	it("adds multipliers above 1, less 1 for each past the first", () => {
		expect(combineMultipliers([2, 5])).toBe(6);
		expect(combineMultipliers([2, 2])).toBe(3);
		expect(combineMultipliers([2])).toBe(2);
		expect(combineMultipliers([])).toBe(1);
	});

	it("leaves 1s out and keeps a fraction as a scale", () => {
		expect(combineMultipliers([1, 2, 1])).toBe(2);
		expect(combineMultipliers([0.5])).toBe(0.5);
		expect(combineMultipliers([2, 2, 0.5])).toBe(1.5);
	});

	it("gives One-Two's ×2 to the base and flat damage only, leaving sneak dice single", () => {
		const parts = { core: "1d6 + 2", scale: 1, after: " + 1d6[sneak]" };
		expect(marginDamage("1d6 + 2 + 1d6[sneak]", 4, { doubleAt: 4, ...parts })).toBe("(1d6 + 2) * 2 + 1d6[sneak]");
		expect(marginDamage("1d6 + 2 + 1d6[sneak]", 3, { doubleAt: 4, ...parts })).toBe("1d6 + 2 + 1d6[sneak]");
	});

	it("joins One-Two's ×2 to a Pummel's, for ×3", () => {
		const parts = { core: "1d4 + 1", scale: 2, after: "" };
		expect(marginDamage("(1d4 + 1) * 2", 5, { doubleAt: 4, ...parts })).toBe("(1d4 + 1) * 3");
	});

	it("puts Impale's bonus before the multiplier", () => {
		const parts = { core: "1d8", scale: 2, after: " + 1d6" };
		expect(marginDamage("(1d8) * 2 + 1d6", 4, { perMargin: 2, ...parts })).toBe("(1d8 + 2) * 2 + 1d6");
	});
});

describe("a full-action check split over two rounds (p325–326; M142)", () => {
	const FULL = { count: 1, unit: "full" };

	it("splits a full-action skill check with one half action left", () => {
		expect(canSplit({ time: FULL, left: 1 })).toBe(true);
		expect(canSplit({ time: "full", left: 1 })).toBe(true);
	});

	it("needs a full action and exactly one half left", () => {
		expect(canSplit({ time: FULL, left: 2 })).toBe(false);
		expect(canSplit({ time: FULL, left: 0 })).toBe(false);
		expect(canSplit({ time: { count: 1, unit: "half" }, left: 1 })).toBe(false);
		expect(canSplit({ time: { count: 2, unit: "full" }, left: 1 })).toBe(false);
		expect(canSplit({ time: null, left: 1 })).toBe(false);
	});

	it("never splits an attack, a surprise round's full action, or a check taken 10 or 20", () => {
		expect(canSplit({ time: FULL, left: 1, action: "autofire" })).toBe(false);
		expect(canSplit({ time: FULL, left: 1, action: "coupDeGrace" })).toBe(false);
		expect(canSplit({ time: FULL, left: 1, surprise: true })).toBe(false);
		expect(canSplit({ time: FULL, left: 1, take: 10 })).toBe(false);
	});
});

describe("which of stacked cover a hit strikes (p347; M142)", () => {
	it("rolls the page's 1d6: 1–2 personal, 3–4 scenery, 5–6 both, scenery first", () => {
		expect(COVER_STRUCK.die).toBe("1d6");
		expect([1, 2, 3, 4, 5, 6].map(coverStruck)).toEqual([
			["personal"], ["personal"], ["scenery"], ["scenery"], ["scenery", "personal"], ["scenery", "personal"]
		]);
	});
});

describe("an attack from hiding on an unaware target (p344; M142)", () => {
	it("offers the choice when hidden from a target within Reach, ticked outside a fight", () => {
		expect(unawareChoice({ hidden: true, withinReach: true })).toEqual({ shown: true, ticked: true });
		expect(unawareChoice({ hidden: true, withinReach: true, fighting: true })).toEqual({ shown: true, ticked: false });
		expect(unawareChoice({ hidden: false, withinReach: true })).toEqual({ shown: false, ticked: false });
		expect(unawareChoice({ hidden: true, withinReach: false })).toEqual({ shown: false, ticked: false });
	});
});

describe("holdsPersonalCover (p347; F-028)", () => {
	it("a wall alone has no one in it to take the hit", () => {
		expect(holdsPersonalCover({ personal: 0, scenery: 4 })).toBe(false);
	});
	it("a hostage, alone or with scenery, can", () => {
		expect(holdsPersonalCover({ personal: 2, scenery: 0 })).toBe(true);
		expect(holdsPersonalCover({ personal: 2, scenery: 2 })).toBe(true);
	});
	it("an older card with no parts leaves it open", () => {
		expect(holdsPersonalCover(undefined)).toBe(true);
		expect(holdsPersonalCover(null)).toBe(true);
	});
});

describe("Bag Full of Guns qualities (This Is My Gun p3, Dragon's Fury p3; F-063)", () => {
	it("a two-round burst spends 1 extra round and lands 2 hits at most (2RB)", () => {
		expect(shotsUsed({ trick: "burst", twoRound: true })).toBe(2);
		expect(hitsFor({ margin: 12, trick: "burst", twoRound: true })).toBe(2);
		expect(hitsFor({ margin: 5, trick: "burst", twoRound: true })).toBe(2);
		expect(hitsFor({ margin: 4, trick: "burst", twoRound: true })).toBe(1);
		expect(hitsFor({ margin: 12, trick: "burst" })).toBe(3);
	});
	it("a punishing weapon deals 4 less the Strength modifier in subdual a shot, never below 0 (PUN)", () => {
		expect(punishingSubdual(3, 1)).toBe(1);
		expect(punishingSubdual(0, 3)).toBe(12);
		expect(punishingSubdual(5, 2)).toBe(0);
		expect(punishingSubdual(-1, 1)).toBe(5);
	});
	it("a minimum range weapon's target inside the brackets takes half damage; an unknown distance doesn't count (MIN)", () => {
		expect(insideMinimumRange(5, "10 ft.")).toBe(true);
		expect(insideMinimumRange(10, "10 ft.")).toBe(false);
		expect(insideMinimumRange(0, "10 ft.")).toBe(false);
		expect(insideMinimumRange(null, "10 ft.")).toBe(false);
		expect(insideMinimumRange(5, "")).toBe(false);
	});
	it("a splash catches the characters next to the target: half the damage, rounded down, unless they save (SPL)", () => {
		const target = { x: 5, y: 5, w: 1, h: 1 };
		expect(footprintAdjacent(target, { x: 6, y: 6, w: 1, h: 1 }), "diagonal").toBe(true);
		expect(footprintAdjacent(target, { x: 4, y: 5, w: 1, h: 1 })).toBe(true);
		expect(footprintAdjacent(target, { x: 7, y: 5, w: 1, h: 1 }), "two squares off").toBe(false);
		expect(footprintAdjacent(target, target), "the target's own square").toBe(false);
		expect(footprintAdjacent({ x: 5, y: 5, w: 2, h: 2 }, { x: 7, y: 6, w: 1, h: 1 }), "beside a Large target").toBe(true);
	});
	it("a submersible weapon halves the underwater penalty, rounded down (SUB)", () => {
		expect(submersiblePenalty(-4)).toBe(-2);
		expect(submersiblePenalty(-2)).toBe(-1);
		expect(submersiblePenalty(0)).toBe(-0);
	});
});
