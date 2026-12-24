import { describe, expect, it } from "vitest";
import { combatProfile } from "../../module/rules/character.js";
import { planDazzle, planInjury, planStandardHit } from "../../module/rules/hits.js";
import { FULL_SPECIAL_XP, deriveNpc, npcXp, reputationXp } from "../../module/rules/npc.js";
import {
	activeQualities,
	animalStress,
	npcCheckEffects,
	presenceDue,
	presenceScope,
	qualityEffects,
	squadSize,
	swarmMultiplier,
	visionRangePenalty
} from "../../module/rules/npc-qualities.js";

const START = { weapon: [1, 0, 0, 0, 0], gear: [1, 0, 0, 0, 0], vehicle: [0, 0, 0, 0, 0], ammo: 0 };

// A hand-made watchman, not one of the book's samples.
const WATCHMAN = {
	category: "standard",
	threatLevel: 5,
	grades: { initiative: 4, attack: 4, defense: 6, resilience: 5, damageSave: 5, vitality: 1, competence: 6, wealth: 2 },
	qualities: [],
	skilled: [],
	equipment: START
};

const SCORES = { str: 10, dex: 10, con: 10, int: 2, wis: 12, cha: 10 };

/** A standard NPC with no damage this scene. */
const standard = (overrides = {}) => ({
	statuses: [], combat: combatProfile(), scores: SCORES, saves: { fortitude: 3, reflex: 3, will: 3 },
	sceneDamage: 0, toughUsed: 0, tough: 0, damageSave: 4, ...overrides
});

/** Dice that come up as given, in order; 1 once they run out. */
function dice(...results) {
	const queue = [...results];
	const formulas = [];
	return { formulas, random: () => 0, roll: (formula) => (formulas.push(formula), queue.length ? queue.shift() : 1) };
}

const added = (plan) => plan.add.map((entry) => entry.id);

describe("presence: captivating, fearsome and horrific (p448–450)", () => {
	it("asks for fearsome's save once a scene", () => {
		expect(presenceDue("fearsome", [], "a")).toBe(true);
		expect(presenceDue("fearsome", [{ actor: "a", quality: "fearsome", scope: "scene" }], "a")).toBe(false);
		expect(presenceDue("fearsome", [{ actor: "b", quality: "fearsome", scope: "scene" }], "a")).toBe(true);
	});

	it("asks for horrific's every time", () => {
		expect(presenceDue("horrific", [{ actor: "a", quality: "horrific", scope: "scene" }], "a")).toBe(true);
	});

	it("asks for captivating's once a mission, and its full action once a scene, until a save is made", () => {
		const met = [{ actor: "a", quality: "captivating", scope: "mission" }];
		expect(presenceDue("captivating", met, "a")).toBe(false);
		expect(presenceDue("captivating", met, "a", { action: true })).toBe(true);
		expect(presenceDue("captivating", [...met, { actor: "a", quality: "captivating", scope: "scene" }], "a", { action: true })).toBe(false);
		expect(presenceDue("captivating", [{ ...met[0], resisted: true }], "a", { action: true })).toBe(false);
		expect(presenceScope("captivating")).toBe("mission");
		expect(presenceScope("captivating", true)).toBe("scene");
		expect(presenceScope("fearsome")).toBe("scene");
	});
});

describe("swarm (p453)", () => {
	it("multiplies by the squares filled", () => {
		expect([1, 2, 3, 4, 5, 6, 7, 8, 12].map(swarmMultiplier)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
	});
});

describe("npcCheckEffects (p447–452)", () => {
	const effects = (traits, input = {}) => npcCheckEffects({ traits, ...input });

	it("widens a clumsy NPC's error range by 2 in a round it moves", () => {
		expect(effects(["clumsy"], { attack: true, situation: { moved: true } }).errorIncrease).toBe(2);
		expect(effects(["clumsy"], { check: "hide", situation: { moved: false } }).errorIncrease).toBe(0);
	});

	it("costs diurnal 4 in the dark and nocturnal 4 in the light", () => {
		expect(effects(["diurnal"], { attack: true, situation: { dark: true } }).bonus).toBe(-4);
		expect(effects(["diurnal"], { attack: true, situation: { dark: false } }).bonus).toBe(0);
		expect(effects(["nocturnal"], { check: "hide", situation: { dark: false } }).bonus).toBe(-4);
	});

	it("gives camouflage, keen senses and seduction their bonuses on the right checks", () => {
		expect(effects(["camouflaged"], { check: "stealth", situation: { inTerrain: true } }).bonus).toBe(4);
		expect(effects(["camouflaged"], { check: "stealth", situation: { inTerrain: false } }).bonus).toBe(0);
		expect(effects(["improvedHearing"], { check: "awareness", situation: { surprise: true } }).bonus).toBe(6);
		expect(effects(["improvedHearing"], { check: "awareness", situation: { surprise: true, deafened: true } }).bonus).toBe(0);
		expect(effects(["improvedScent"], { check: "tracking" }).bonus).toBe(6);
		// Only a check made to shift disposition (p452; F-329), not every check with the Disposition tag. The checks p459
		// lists and those whose own text shifts one (p134–147) all count: Persuasion by the first, Performance by the second.
		for (const check of ["influence", "performance", "persuasion", "domination", "slander", "endorsement"]) {
			expect(effects(["seductive"], { check }).bonus, check).toBe(4);
		}
		for (const check of ["coercion", "deception", "haggle", "bribe"]) expect(effects(["seductive"], { check, tags: ["DSP"] }).bonus, check).toBe(0);
		expect(effects(["seductive"], { check: null, situation: { conflict: "seduction" } }).bonus).toBe(4);
	});

	it("narrows a well-trained animal's Morale error range and raises its cap by its rider's Cha", () => {
		const morale = effects([], { check: "morale", situation: { trained: 2, riderChaMod: 3 } });
		expect(morale.errorIncrease).toBe(-1);
		expect(morale.capBonus).toBe(6);
		expect(effects([], { check: "morale", situation: { trained: 1, riderChaMod: 3 } })).toEqual({ bonus: 0, errorIncrease: 0, capBonus: 0 });
	});

	it("takes 2 off improved vision's range penalties unless blinded", () => {
		expect(visionRangePenalty(-6, { improvedVision: true })).toBe(-4);
		expect(visionRangePenalty(-2, { improvedVision: true })).toBe(0);
		expect(visionRangePenalty(-6, { improvedVision: true, blinded: true })).toBe(-6);
		expect(visionRangePenalty(-6)).toBe(-6);
	});
});

describe("other qualities in play", () => {
	it("doubles a horde's squad (p450)", () => {
		expect(squadSize(["minion"], 4)).toBe(4);
		expect(squadSize(["minion", "horde"], 4)).toBe(8);
		expect(squadSize([], 4)).toBeNull();
	});

	it("doubles an animal's stress from bang, fire and flash (p447)", () => {
		expect(animalStress(true, "flash", 3)).toBe(6);
		expect(animalStress(true, "lethal", 3)).toBe(3);
		expect(animalStress(false, "fire", 3)).toBe(3);
	});

	it("drops the quality a lost removable item carried (p450)", () => {
		const entries = [{ key: "flight", rank: 2 }, { key: "removableQuality", choice: "flight", lost: true }];
		expect(activeQualities(entries).map((entry) => entry.key)).toEqual(["removableQuality"]);
		expect(activeQualities([{ key: "damageReduction", rank: 2 }, { key: "removableQuality", choice: "damage reduction", lost: false }])).toHaveLength(2);
	});

	it("reads a foil's modifier and a camouflaged NPC's terrains (p448–449)", () => {
		const effects = qualityEffects([{ key: "foil", rank: -3 }, { key: "camouflaged", choice: "forest" }]);
		expect(effects.foil).toBe(-3);
		expect(effects.terrains).toEqual(["forest"]);
		expect(effects.traits).toEqual(["camouflaged", "foil"]);
	});
});

describe("promotion, 'full' special NPCs and Reputation (p400, p454)", () => {
	it("promotes a standard NPC to special, its v/wp read at its Damage save grade", () => {
		const npc = deriveNpc({ ...WATCHMAN, promoted: true });
		expect(npc.special).toBe(true);
		// Grade V at TL 5 (Table 7.11): 25 vitality, 18 wounds.
		expect(npc.vitality.max).toBe(25);
		expect(npc.wounds.max).toBe(18);
		expect(npc.xp.perScene).toBe(true);
		expect(npc.xp.mission).toBe(FULL_SPECIAL_XP);
	});

	it("adds a quarter of the Reputation spent, rounded up, to the reward", () => {
		expect(reputationXp(5)).toBe(2);
		const base = npcXp({ category: "standard", grades: WATCHMAN.grades, equipment: START }).total;
		const spent = npcXp({ category: "standard", grades: WATCHMAN.grades, equipment: START, reputationCosts: [{ cost: 5 }, { cost: 1 }] });
		expect(spent.reputation).toBe(3);
		expect(spent.total).toBe(base + 3);
	});
});

describe("alternate identity and constructs (p448–449)", () => {
	it("gives the alternate form grade I everywhere and no other qualities, but keeps the reward", () => {
		const qualities = [{ key: "alternateIdentity" }, { key: "damageReduction", rank: 3 }];
		const real = deriveNpc({ ...WATCHMAN, qualities });
		const hidden = deriveNpc({ ...WATCHMAN, qualities, alternateForm: true });
		expect(real.dr).toBe(3);
		expect(hidden.dr).toBe(0);
		expect(hidden.disguised).toBe(true);
		expect(hidden.stats.defense).toBeLessThan(real.stats.defense);
		expect(hidden.xp.total).toBe(real.xp.total);
	});

	it("marks a construct as never making Morale checks, and breaks it as an item", () => {
		const npc = deriveNpc({ ...WATCHMAN, qualities: [{ key: "construct" }], failedSaves: 1 });
		expect(npc.noMorale).toBe(true);
		expect(npc.constructCondition).toBe("broken");
		expect(deriveNpc({ ...WATCHMAN, qualities: [{ key: "construct" }] }).constructCondition).toBe("intact");
	});

	it("counts an animal's trained qualities for Morale", () => {
		const animal = deriveNpc({ ...WATCHMAN, category: "animal", qualities: [{ key: "attackOnCommand" }, { key: "mount" }] });
		expect(animal.trained).toBe(2);
	});
});

describe("a construct's Damage save as an item (p449, p226)", () => {
	const construct = (overrides = {}) => standard({ construct: true, failedSaves: 0, size: "M", ...overrides });

	it("doesn't let damage linger", async () => {
		const plan = await planStandardHit(construct({ sceneDamage: 20 }), { amounts: [10] }, dice(20));
		expect(plan.update.sceneDamage).toBe(20);
		expect(plan.update.failedSaves).toBe(0);
		expect(plan.add).toEqual([]);
	});

	it("breaks, then destroys", async () => {
		const broken = await planStandardHit(construct(), { amounts: [10] }, dice(5));
		expect(broken.update.failedSaves).toBe(1);
		expect(added(broken)).toEqual(["broken"]);
		const destroyed = await planStandardHit(construct({ failedSaves: 1 }), { amounts: [10] }, dice(5));
		expect(added(destroyed)).toEqual(["destroyed"]);
	});

	it("takes a Large construct 3 failures to break, doubles them on a critical, and lets tough absorb some", async () => {
		const large = await planStandardHit(construct({ size: "L" }), { amounts: [10] }, dice(5));
		expect(added(large)).toEqual([]);
		const critical = await planStandardHit(construct({ size: "L", failedSaves: 1 }), { amounts: [10], criticalDice: 1 }, dice(5));
		expect(critical.update.failedSaves).toBe(3);
		expect(added(critical)).toEqual(["broken"]);
		const tough = await planStandardHit(construct({ tough: 1 }), { amounts: [10] }, dice(5));
		expect(tough.update.failedSaves).toBe(0);
		expect(tough.update.toughUsed).toBe(1);
	});

	it("lowers its save bonus by AP and doubles it against weak muscle", async () => {
		const pierced = dice(15);
		await planStandardHit(construct({ damageSave: 6 }), { amounts: [10], ap: 4 }, pierced);
		expect(pierced.formulas[0]).toBe("1d20 + 2");
		const punched = dice(15);
		await planStandardHit(construct({ damageSave: 12 }), { amounts: [10], muscle: true, strength: 10 }, punched);
		expect(punched.formulas[0]).toBe("1d20 + 24");
	});

	it("suffers severe internal damage from a critical injury of 51 or more", async () => {
		const target = {
			statuses: [], combat: combatProfile(), scores: SCORES, vitality: 30, wounds: 12, woundsMax: 12, injuries: [], construct: true
		};
		const plan = await planInjury(target, { injury: 40 }, dice(52, 2));
		expect(plan.update.internalDamage).toEqual(["str"]);
		const mild = await planInjury(target, { injury: 20 }, dice(30));
		expect(mild.update.internalDamage).toBeUndefined();
	});
});

describe("an animal's stress from bang and flash (p447)", () => {
	it("doubles the 1d4 a special animal takes", async () => {
		const target = { statuses: [], combat: combatProfile(), scores: SCORES, vitality: 30, wounds: 12, woundsMax: 12, stress: 0, injuries: [], animal: true };
		const plan = await planDazzle(target, "blind", 4, dice(3));
		expect(plan.update.stress).toBe(6);
	});

	it("doubles it for a standard animal's Damage save", async () => {
		const plan = await planStandardHit(standard({ animal: true }), { amounts: [12], types: ["flash"] }, dice(5, 3, 20));
		expect(plan.update.sceneDamage).toBe(6);
	});
});
