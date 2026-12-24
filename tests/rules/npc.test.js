import { describe, expect, it } from "vitest";
import { animalAllows, checkNoCritical, deriveNpc, equipmentToPick, equipmentXp, npcXp, squadEquipment, startingEquipment, xpAsPrinted } from "../../module/rules/npc.js";

// p454's worked example: Init IV, Atk III, Def IV, Resilience VIII, Damage save VI, Competence IX, Wealth III.
const EXAMPLE = { initiative: 4, attack: 3, defense: 4, resilience: 8, damageSave: 6, vitality: 1, competence: 9, wealth: 3 };
const START = { weapon: [1, 0, 0, 0, 0], gear: [1, 0, 0, 0, 0], vehicle: [0, 0, 0, 0, 0], ammo: 0 };

// A hand-made guard, not one of the book's samples.
const GUARD = {
	category: "standard",
	threatLevel: 5,
	grades: { initiative: 4, attack: 4, defense: 6, resilience: 5, damageSave: 5, vitality: 1, competence: 6, wealth: 2 },
	qualities: [],
	skilled: [{ skill: "notice", grade: 7, focus: "" }],
	equipment: START
};

describe("npcXp (p454)", () => {
	it("adds up the grades, Wealth included", () => {
		expect(npcXp({ category: "standard", grades: EXAMPLE, equipment: START }).total).toBe(37);
	});

	it("adds gear and qualities: p454's second example", () => {
		const xp = npcXp({
			category: "standard",
			grades: EXAMPLE,
			equipment: { ...START, weapon: [1, 1, 0, 0, 0] },
			qualities: [{ key: "minion", rank: 1, choice: "" }]
		});
		expect(xp.gear.total).toBe(2);
		expect(xp.total).toBe(41);
	});

	it("counts vitality instead of the Damage save for a special NPC, ×4 for the mission", () => {
		const xp = npcXp({ category: "special", grades: { ...EXAMPLE, damageSave: 1, vitality: 6 }, equipment: { ...START, vehicle: [1, 0, 0, 0, 0] } });
		expect(xp.total).toBe(37);
		expect(xp.mission).toBe(148);
	});

	it("gives an animal no Competence", () => {
		expect(npcXp({ category: "animal", grades: EXAMPLE, attributes: { int: 2 } }).base).toBe(28);
	});

	it("counts skilled grades, attributes and owned origins and feats", () => {
		const xp = npcXp({
			category: "standard",
			grades: EXAMPLE,
			equipment: START,
			skilled: [{ skill: "notice", grade: 7 }, { skill: "search", grade: 6 }],
			attributes: { str: 14, dex: 8, con: 10, int: 10, wis: 10, cha: 10 },
			feats: 2,
			specialty: true,
			talent: true
		});
		expect(xp.parts).toMatchObject({ skilled: 13, attributes: 2, feats: 4, specialty: 5, talent: 5 });
		expect(xp.total).toBe(37 + 13 + 2 + 4 + 5 + 5);
	});

	it("stops qualities taking the reward below half the grades (p448)", () => {
		const xp = npcXp({
			category: "standard",
			grades: { initiative: 2, attack: 1, defense: 1, resilience: 2, damageSave: 1, vitality: 1, competence: 7, wealth: 2 },
			equipment: START,
			qualities: [{ key: "meek", rank: 5 }, { key: "nonCombatant" }, { key: "allThumbs" }]
		});
		expect(xp.base).toBe(16);
		expect(xp.floored).toBe(true);
		expect(xp.total).toBe(8);
	});

	it("never goes negative, and takes the GC's nudge of up to 10 (p454, p457)", () => {
		const grades = { initiative: 1, attack: 1, defense: 1, resilience: 1, damageSave: 1, vitality: 1, competence: 1, wealth: 0 };
		expect(npcXp({ category: "standard", grades, equipment: { weapon: [], gear: [], vehicle: [] } }).total).toBe(2);
		expect(npcXp({ category: "standard", grades, equipment: START, adjustment: -25 }).total).toBe(0);
		expect(npcXp({ category: "standard", grades, equipment: START, adjustment: 25 }).adjustment).toBe(10);
	});

	it("shows a sample's reward as printed, past the nudge's reach (p455–458)", () => {
		// Within ±10 it's all the GC's adjustment.
		expect(xpAsPrinted(38, 46)).toEqual({ adjustment: -8, printGap: 0 });
		expect(xpAsPrinted(70, 60)).toEqual({ adjustment: 10, printGap: 0 });
		// The black bear prints 36 XP where its block's formula gives 61 (p458): the adjustment's 10, and 15 more.
		expect(xpAsPrinted(36, 61)).toEqual({ adjustment: -10, printGap: -15 });
		expect(xpAsPrinted(40, 25)).toEqual({ adjustment: 10, printGap: 5 });
		// A block with no reward printed (the security drone's, p285) changes nothing.
		expect(xpAsPrinted(null, 30)).toEqual({ adjustment: 0, printGap: 0 });
		// The bear's block, as the pack holds it.
		const bear = {
			category: "animal", group: true,
			grades: { initiative: 2, attack: 4, defense: 1, resilience: 5, damageSave: 2, vitality: 1, competence: 1, wealth: 0 },
			attributes: { str: 10, dex: 10, con: 10, int: 2, wis: 10, cha: 10 },
			qualities: [
				{ key: "damageReduction", rank: 1 }, { key: "fleet", rank: 1 }, { key: "improvedScent", rank: 1 },
				{ key: "naturalAttack", rank: 3, choice: "bite" }, { key: "naturalAttack", rank: 3, choice: "claw" }, { key: "tough", rank: 3 }
			],
			skilled: [{ skill: "athletics", grade: 4 }, { skill: "notice", grade: 3 }, { skill: "survival", grade: 4 }]
		};
		expect(npcXp(bear).total).toBe(61);
		const printed = npcXp({ ...bear, ...xpAsPrinted(36, 61) });
		expect(printed.total).toBe(36);
		expect(printed.adjustment).toBe(-10);
		expect(printed.printGap).toBe(-15);
		// Still never negative.
		expect(npcXp({ ...bear, printGap: -200 }).total).toBe(0);
	});
});

describe("equipment (p445–447)", () => {
	it("starts with a weapon and a gear pick, and a vehicle for special NPCs and groups", () => {
		expect(startingEquipment("standard")).toEqual({ weapon: 1, gear: 1, vehicle: 0 });
		expect(startingEquipment("standard", true)).toEqual({ weapon: 1, gear: 1, vehicle: 1 });
		expect(startingEquipment("special")).toEqual({ weapon: 1, gear: 1, vehicle: 1 });
		expect(startingEquipment("animal")).toEqual({ weapon: 0, gear: 0, vehicle: 0 });
	});

	it("charges per extra item and Caliber raise, and refunds 2 per item given up", () => {
		const xp = equipmentXp({ weapon: [0, 0, 1, 0, 0], gear: [0, 3, 0, 0, 0], vehicle: [0, 0, 0, 0, 0], ammo: 3 }, "standard");
		expect(xp.kinds.weapon.xp).toBe(2);
		expect(xp.kinds.gear.xp).toBe(2 + 3);
		expect(xp.kinds.vehicle.xp).toBe(0);
		expect(xp.ammo).toBe(2);
		expect(equipmentXp({ weapon: [0], gear: [1], vehicle: [] }, "special").total).toBe(-4);
	});
});

describe("deriveNpc", () => {
	it("reads each statistic off Table 7.11 at the Threat Level", () => {
		const npc = deriveNpc(GUARD);
		expect(npc.stats).toEqual({ initiative: 3, attack: 3, defense: 4, resilience: 3, damageSave: 8, competence: 3 });
		expect(npc.defense.total).toBe(14);
		expect(npc.initiative.total).toBe(3);
		expect(npc.attackBonus).toEqual({ melee: 3, ranged: 3 });
		expect(npc.saves.will.total).toBe(3);
		expect(npc.damageSaveTotal).toBe(8);
		expect(npc.careerLevel).toBe(5);
		expect(npc.speed).toBe(30);
		expect(npc.size).toBe("M");
	});

	it("shifts the Threat Level by Tier, and by 2 for a squad's commander", () => {
		expect(deriveNpc({ ...GUARD, tier: 5 }).threatLevels).toEqual({ met: 5, used: 9 });
		const minions = [{ key: "minion" }, { key: "commander" }];
		expect(deriveNpc({ ...GUARD, qualities: minions, commander: true }).threatLevels.used).toBe(7);
		expect(deriveNpc({ ...GUARD, commander: true }).threatLevels.used).toBe(5);
	});

	it("uses the better of Competence and skilled as ranks (p452, p454)", () => {
		const npc = deriveNpc(GUARD);
		expect(npc.skills.notice).toMatchObject({ ranks: 8, skilled: 8, classSkill: true, resultCap: 40 });
		expect(npc.skills.bluff).toMatchObject({ ranks: 3, classSkill: false, resultCap: 20 });
		expect(npc.skills.notice.bonuses[0].total).toBe(8);
	});

	it("halves a focus skill's ranks without a focus, as for agents", () => {
		const npc = deriveNpc({ ...GUARD, skilled: [{ skill: "science", grade: 7, focus: "Chemistry" }] });
		expect([...npc.skills.science.focuses]).toEqual(["Chemistry"]);
		expect(npc.skills.drive.bonuses[0].total).toBe(1);
	});

	it("adds superior attributes during play (p453)", () => {
		const npc = deriveNpc({ ...GUARD, attributes: { str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10 } });
		expect(npc.defense.total).toBe(16);
		expect(npc.initiative.total).toBe(5);
		expect(npc.attackBonus.ranged).toBe(5);
		expect(npc.saves.reflex.total).toBe(5);
		expect(npc.xp.parts.attributes).toBe(4);
	});

	it("gives a special NPC vitality and wounds from its grade, and Con's wounds", () => {
		const npc = deriveNpc({
			...GUARD, category: "special", grades: { ...GUARD.grades, vitality: 4 },
			attributes: { str: 10, dex: 10, con: 12, int: 10, wis: 10, cha: 10 },
			vitality: { damage: 5 }, wounds: { damage: 1 }
		});
		expect(npc.vitality).toEqual({ max: 23, value: 18 });
		expect(npc.wounds).toMatchObject({ max: 19, value: 18 });
		expect(npc.tough).toBe(0);
	});

	it("turns wound and vitality changes into a standard NPC's Damage save (p454)", () => {
		const npc = deriveNpc({
			...GUARD, attributes: { str: 10, dex: 10, con: 12, int: 10, wis: 10, cha: 10 },
			grants: [{ type: "vitality", value: 5 }]
		});
		expect(npc.damageSaveTotal).toBe(8 + 2 + 2);
		expect(npc.vitality.max).toBe(0);
	});

	it("applies a Talent's attributes and a Specialty's insight (p452–453)", () => {
		const npc = deriveNpc({
			...GUARD,
			grants: [{ type: "attribute", key: "dex", value: 2 }, { type: "insight", key: "reflex", value: 1, levels: "4/8" }]
		});
		expect(npc.attributes.dex).toMatchObject({ value: 12, talent: 2 });
		expect(npc.saves.reflex.total).toBe(3 + 1 + 2);
		expect(npc.xp.parts.attributes).toBe(0);
	});

	it("applies qualities: Size, Speed, DR, resistance, tough, villain die", () => {
		const npc = deriveNpc({
			...GUARD,
			qualities: [
				{ key: "hulking", rank: 1 }, { key: "fleet", rank: 1, choice: "" }, { key: "damageReduction", rank: 3 },
				{ key: "damageResistance", rank: 2, choice: "fire" }, { key: "tough", rank: 2 }, { key: "minion" },
				{ key: "storyCritical", rank: 1 }, { key: "fearless", rank: 2 }, { key: "strongMinded", rank: 1 }
			]
		});
		expect(npc.size).toBe("L");
		expect(npc.defense.total).toBe(13);
		expect(npc.wounds.dead).toBe(-10);
		expect(npc.speed).toBe(40);
		expect(npc.dr).toBe(3);
		expect(npc.resistanceMap).toEqual({ fire: 2 });
		expect(npc.tough).toBe(2);
		expect(npc.gcDie).toBe(8);
		expect(npc.checkBonuses).toEqual({ morale: 8, resistImpress: 4, resistIntimidate: 4, resistManipulate: 4 });
	});

	it("scales a special NPC's wounds by its Size, and leaves a standard NPC's Damage save alone (Table 5.13, p349, p351)", () => {
		const special = { ...GUARD, category: "special" };
		const medium = deriveNpc(special).wounds.max;
		expect(deriveNpc({ ...special, qualities: [{ key: "hulking", rank: 1 }] }).wounds.max).toBe(Math.floor(medium * 1.5));
		expect(deriveNpc({ ...special, qualities: [{ key: "hulking", rank: 2 }] }).wounds.max).toBe(medium * 2);
		const small = deriveNpc({ ...special, qualities: [{ key: "undersized", rank: 1 }] });
		expect(small.wounds).toMatchObject({ max: Math.ceil((medium * 2) / 3), dead: -7 });
		expect(deriveNpc({ ...GUARD, qualities: [{ key: "hulking", rank: 2 }] }).damageSaveTotal).toBe(deriveNpc(GUARD).damageSaveTotal);
	});

	it("narrows threats against henchmen and masterminds (p449–450)", () => {
		const npc = deriveNpc({ ...GUARD, category: "special", qualities: [{ key: "mastermind" }] });
		expect(npc.criticalDefense).toEqual({ threat: 2, criticalCost: 2 });
		expect(npc.gcDie).toBe(10);
	});

	it("keeps its damage reduction quality as its own DR, which a Called Shot doesn't bypass (p357, p449)", () => {
		const npc = deriveNpc({ ...GUARD, qualities: [{ key: "damageReduction", rank: 3 }, { key: "hulking", rank: 1 }] });
		expect(npc.combat).toMatchObject({ baseAttack: npc.stats.attack, sizeModifier: -1, dr: { melee: 0, ranged: 0 }, naturalDr: 3 });
		expect(npc.combat).toMatchObject({ armorType: "", helmet: false });
	});

	it("lowers an attribute for a critical injury, as an agent's is (Table 5.5)", () => {
		const npc = deriveNpc({ ...GUARD, category: "special", injuries: [{ key: "brainDamage", attribute: "int" }, { key: "brokenLimb" }] });
		expect(npc.attributes.int).toMatchObject({ value: 8, mod: -1, conditions: -2 });
		expect(npc.knowledge).toBe(deriveNpc({ ...GUARD, category: "special" }).knowledge - 1);
	});

	it("keeps a construct free of the conditions it never gains (p449)", () => {
		const npc = deriveNpc({ ...GUARD, qualities: [{ key: "construct" }], conditions: ["shaken", "flatFooted"] });
		expect(npc.conditionEffects.skill).toBe(0);
		expect(npc.construct).toBe(true);
	});

	it("builds animals with Int 2, no Competence and their own skill list (p447)", () => {
		const npc = deriveNpc({
			...GUARD, category: "animal",
			attributes: { str: 10, dex: 10, con: 10, int: 2, wis: 12, cha: 10 },
			skilled: [{ skill: "notice", grade: 5 }], qualities: [{ key: "attackOnCommand" }, { key: "guardOnCommand" }],
			equipment: { weapon: [], gear: [], vehicle: [] }
		});
		expect(npc.stats.competence).toBe(0);
		expect(npc.skills.bluff).toMatchObject({ available: false, ranks: 0 });
		expect(npc.skills.notice.ranks).toBe(7);
		expect(npc.checkBonuses.morale).toBe(2);
		expect(npc.trainingDc).toBe(18);
		expect(npc.warnings).toEqual([]);
		expect(deriveNpc({ ...GUARD, category: "animal", equipment: { weapon: [], gear: [], vehicle: [] } }).trainingDc).toBe(30);
	});

	it("warns about broken restrictions and limits", () => {
		const npc = deriveNpc({
			...GUARD,
			qualities: [{ key: "henchman" }, { key: "minion" }, { key: "tough", rank: 6 }, { key: "burrow" }, { key: "aquatic" }, { key: "aquatic" }],
			skilled: [{ skill: "notice", grade: 1 }, { skill: "search", grade: 1 }, { skill: "bluff", grade: 1 }, { skill: "tactics", grade: 1 }],
			feats: 11
		});
		const keys = npc.warnings.map((warning) => warning.key);
		expect(keys).toEqual(expect.arrayContaining([
			"restriction.special", "restriction.animal", "overMax", "tooManyEntries", "villainRanks", "tooManySkills", "tooManyFeats"
		]));
	});

	it("takes its feats' derived thresholds and resistances as an agent does (Iron Will, p176)", () => {
		const ironWill = {
			id: "f-iw", name: "Iron Will", grants: [],
			rules: [
				{ id: "stress", kind: "modifier", roll: "derived", target: "stressThreshold", value: 3 },
				{ id: "cold", kind: "modifier", roll: "derived", target: "coldResistance", value: 2 }
			]
		};
		const plain = deriveNpc(GUARD);
		const npc = deriveNpc({ ...GUARD, featItems: [ironWill] });
		expect(npc.stressThreshold).toBe(plain.stressThreshold + 3);
		expect(npc.resistanceMap.cold).toBe((plain.resistanceMap.cold ?? 0) + 2);
	});

	it("reads starting action dice and ranks in its rules' formulas (p454, Table 1.3)", () => {
		const counted = {
			id: "f-count", name: "Counted", grants: [],
			rules: [
				{ id: "dice", kind: "modifier", roll: "derived", target: "stressThreshold", value: "@startingDice" },
				{ id: "ranks", kind: "modifier", roll: "derived", target: "coldResistance", value: "@ranks.notice" }
			]
		};
		const at = (threatLevel) => {
			const plain = deriveNpc({ ...GUARD, threatLevel });
			return deriveNpc({ ...GUARD, threatLevel, featItems: [counted] }).stressThreshold - plain.stressThreshold;
		};
		expect([at(1), at(6), at(12)]).toEqual([3, 4, 5]);
		const plain = deriveNpc(GUARD);
		// The better of Competence (3) and the skilled bonus (8).
		expect(deriveNpc({ ...GUARD, featItems: [counted] }).resistanceMap.cold).toBe((plain.resistanceMap.cold ?? 0) + 8);
	});

	it("counts a weapon its rules always ready as armed, as rolls do (Knife Basics, p181)", () => {
		const knifeHand = {
			id: "f-kh", name: "Knife hand", grants: [],
			rules: [
				{ id: "ready", kind: "effect", key: "alwaysReady", value: true, when: { weapon: { sub: "KN" } } },
				{ id: "stress", kind: "modifier", roll: "derived", target: "stressThreshold", value: 3, when: { armed: "edged" } }
			]
		};
		const knife = { id: "w1", name: "Knife", system: { category: "edged", subCategory: "KN", hands: 1, ready: "stowed", carried: true }, improvised: false };
		const plain = deriveNpc({ ...GUARD, weapons: [knife] });
		expect(deriveNpc({ ...GUARD, weapons: [knife], featItems: [knifeHand] }).stressThreshold).toBe(plain.stressThreshold + 3);
		expect(deriveNpc({ ...GUARD, weapons: [{ ...knife, system: { ...knife.system, carried: false } }], featItems: [knifeHand] }).stressThreshold)
			.toBe(plain.stressThreshold);
	});

	it("never shadows a stored field", () => {
		const npc = deriveNpc(GUARD);
		const stored = [
			"category", "group", "threatLevel", "tier", "commander", "grades", "qualities", "skilled", "equipment",
			"xpAdjustment", "xpPrintGap", "sceneDamage", "toughUsed", "stress", "subdual", "injuries", "notes"
		];
		for (const key of stored) expect(Object.keys(npc), key).not.toContain(key);
		for (const attribute of Object.values(npc.attributes)) expect(Object.keys(attribute)).not.toContain("base");
		expect(Object.keys(npc.vitality)).not.toContain("damage");
	});
});

describe("squad weapons and items (p452–453)", () => {
	it("are Caliber V pieces the quality already paid for", () => {
		expect(squadEquipment([{ key: "squadWeapon", rank: 2 }, { key: "squadItem" }, { key: "tough" }])).toEqual({ weapon: 2, gear: 1 });
		const equipment = { weapon: [1, 0, 0, 0, 2], gear: [1, 0, 0, 0, 1], vehicle: [1], ammo: 0 };
		expect(equipmentXp(equipment, "standard", true, { weapon: 2, gear: 1 }).total).toBe(0);
		expect(equipmentXp(equipment, "standard", true, { weapon: 1 }).total).toBe(1 + 4 + 1 + 4);
	});

	it("only count for an NPC group's reward", () => {
		const input = { ...GUARD, group: true, qualities: [{ key: "squadWeapon" }], equipment: { weapon: [1, 0, 0, 0, 1], gear: [1], vehicle: [1] } };
		const withSquad = npcXp(input);
		const without = npcXp({ ...input, qualities: [] });
		expect(withSquad.gear.total).toBe(without.gear.total - 5);
	});
});

describe("a crowd (Table 2.7, p103–104)", () => {
	it("has one skill bonus for every check", () => {
		const crowd = deriveNpc({ ...GUARD, crowd: 60 });
		expect(crowd.crowdRow).toMatchObject({ bonus: 15, error: 1 });
		expect(crowd.skills.notice.ranks).toBe(15);
		expect(crowd.skills.resolve.ranks).toBe(15);
		expect(crowd.skills.drive.untrained).toBe(false);
	});

	it("isn't a crowd below 10, or as a special NPC", () => {
		expect(deriveNpc({ ...GUARD, crowd: 9 }).crowdRow).toBeNull();
		expect(deriveNpc({ ...GUARD, category: "special", crowd: 60 }).crowdRow).toBeNull();
	});
});

describe("an animal's combat actions (p447)", () => {
	it("allows the usual ones, a firearm's with one attached, and the cleverer ones at Int 5", () => {
		expect(animalAllows("standardAttack")).toBe(true);
		expect(animalAllows("grapple")).toBe(true);
		expect(animalAllows("totalDefense")).toBe(false);
		expect(animalAllows("feint")).toBe(false);
		expect(animalAllows("autofire")).toBe(false);
		expect(animalAllows("autofire", { firearm: true })).toBe(true);
		expect(animalAllows("tire", { int: 4 })).toBe(false);
		expect(animalAllows("tire", { int: 5 })).toBe(true);
		expect(animalAllows("draw", { int: 6 })).toBe(true);
	});
});

describe("checkNoCritical (p450, p454)", () => {
	it("keeps a standard NPC's check threats threats, unless it's a prodigy", () => {
		expect(checkNoCritical({ type: "npc", system: {} })).toBe(true);
		expect(checkNoCritical({ type: "npc", system: { prodigy: true } })).toBe(false);
	});

	it("lets a special NPC or an agent activate them", () => {
		expect(checkNoCritical({ type: "npc", system: { special: true } })).toBe(false);
		expect(checkNoCritical({ type: "agent", system: {} })).toBe(false);
		expect(checkNoCritical(null)).toBe(false);
	});
});

describe("deriveNpc: Appearance from the Wealth grade (M137, p445, p218)", () => {
	const at = (wealth, extra = {}) => deriveNpc({ ...GUARD, grades: { ...GUARD.grades, wealth }, ...extra }).skills;

	it("takes the Lifestyle row's modifier for its grade on the skills Appearance touches", () => {
		expect(at(10).impress.appearance).toBe(4);
		expect(at(10).impress.bonuses[0].total - at(3).impress.bonuses[0].total).toBe(4);
		expect(at(1).networking.appearance).toBe(-2);
		expect(at(10).notice.appearance).toBe(0);
	});

	it("gives none for Wealth None, and grade I's in an alternate form", () => {
		expect(at(0).impress.appearance).toBe(0);
		const disguised = at(10, { alternateForm: true, qualities: [{ key: "alternateIdentity", name: "Alternate identity" }] });
		expect(disguised.impress.appearance).toBe(-2);
	});
});
describe("equipmentToPick (p445–447)", () => {
	const none = [0, 0, 0, 0, 0];

	it("takes each owned item off its kind's pick at its Caliber", () => {
		const left = equipmentToPick({ weapon: [1, 1, 0, 0, 0], gear: [2, 0, 0, 0, 0], vehicle: none },
			[{ type: "weapon", caliber: 1 }, { type: "armor", caliber: 1 }, { type: "feat" }]);
		expect(left).toEqual({ weapon: [0, 1, 0, 0, 0], gear: [1, 0, 0, 0, 0], vehicle: none });
	});

	it("counts an item with no Caliber as Caliber I, and never goes below 0", () => {
		const left = equipmentToPick({ weapon: [1, 0, 0, 0, 0], gear: none, vehicle: none },
			[{ type: "weapon" }, { type: "weapon", caliber: 1 }, { type: "weapon", caliber: 3 }]);
		expect(left.weapon).toEqual(none);
	});

	it("leaves a pick no item fills", () => {
		expect(equipmentToPick({ weapon: none, gear: none, vehicle: [0, 1, 0, 0, 0] }, [{ type: "vehicle", caliber: 1 }]).vehicle).toEqual([0, 1, 0, 0, 0]);
	});
});
