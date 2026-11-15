/**
 * M118: inventions and building leftovers. Invented poisons as team gear (p156), vaccines (p156–157), Chemistry's
 * builds (p151–152), a structure's repair (p153), Science retries that linger per Challenge (p154, p157), growing food
 * (p154), Table 4.8's scenery saves (p226) and R&R's Interest (p151).
 */
import { describe, expect, it } from "vitest";
import { BUILD_CHECKS, buildChecksFor, buildOutcome, buildTask, chemistryMishap } from "../../module/rules/building.js";
import { taskProgress } from "../../module/rules/complex-tasks.js";
import { contagion, setInventedContagions } from "../../module/rules/contagions.js";
import { pickPoison, poisonOf, poisonStock } from "../../module/rules/covert-gear.js";
import { SCENERY_MATERIALS, SCENERY_SIZE, SCENERY_THICKNESS, scenerySaveBonus } from "../../module/rules/damage.js";
import {
	FOOD_TIME, SCIENCE_RETRY_RISE, STRUCTURE_REPAIR, TEAM_POISON_USES, contagionTask, foodGrown, inventedContagion, knownContagionTask, retryRiseFor,
	structureRepair, vaccineTask
} from "../../module/rules/inventions.js";
import { R_AND_R_INTEREST } from "../../module/rules/medicine.js";
import { chemistryItem, itemSkills } from "../../module/rules/repair.js";
import { makerExposure } from "../../module/rules/sick-bay.js";

/** A disease of 1d4 days onset, DC 12, 1d2 Con then 1d4 Con. */
const DISEASE = {
	kind: "disease", onset: 9, save: 1,
	primary: [{ type: "attribute", grade: 2, attribute: "con" }],
	secondary: [{ type: "attribute", grade: 4, attribute: "con" }]
};

/** A Challenge's result. */
const roll = (success, extra = {}) => ({ kind: "challenge", success, ...extra });

describe("Science retries linger per Challenge (p154, p157)", () => {
	it("are Genetics', Pharmacology's and Super-Science's 2", () => {
		expect(SCIENCE_RETRY_RISE).toEqual({ genetics: 2, pharmacology: 2, superScience: 2 });
		expect(retryRiseFor("engineering"), "Engineering's retry is plain").toBe(0);
		expect(retryRiseFor("chemistry")).toBe(0);
	});

	it("add 2 a failed try until the Challenge is done, then clear", () => {
		const task = { need: 3, retryRise: 2 };
		expect(taskProgress(task, [roll(false)]).errorIncrease).toBe(2);
		expect(taskProgress(task, [roll(false), roll(false)]), "two tries").toMatchObject({ errorIncrease: 4, retries: 2 });
		expect(taskProgress(task, [roll(false), roll(false), roll(true)]).errorIncrease, "the Challenge done").toBe(0);
		expect(taskProgress(task, [roll(false), roll(true), roll(false)]).errorIncrease, "the next Challenge's first miss").toBe(2);
		expect(taskProgress(task, [roll(true), roll(false, { criticalFailure: true, errorDice: 1 })]).errorIncrease, "a critical failure is a failed try").toBe(2);
	});

	it("leave a task without one, and the GC's error rise, as they were", () => {
		expect(taskProgress({ need: 3 }, [roll(false), roll(false)]).errorIncrease).toBe(0);
		expect(taskProgress({ need: 3, errorRise: 1 }, [roll(false), roll(true)]).errorIncrease, "the GC's rise doesn't clear").toBe(1);
		expect(taskProgress({ need: 3, errorRise: 1, retryRise: 2 }, [roll(false), roll(false)]).errorIncrease).toBe(2 + 4);
	});
});

describe("invented poisons as team gear (p154, p156)", () => {
	it("keep the Challenges they took, for a vaccine", () => {
		const record = inventedContagion(DISEASE);
		expect(record.challenges).toBe(contagionTask(DISEASE).challenges);
		expect(record.caliber).toBe(Math.ceil(record.challenges / 2));
	});

	it("come with 3 uses from a teammate's pick, and play by the contagion their item names", () => {
		expect(TEAM_POISON_USES).toBe(3);
		expect(poisonStock({ doses: TEAM_POISON_USES, antidotes: 0 })).toEqual({ doses: 3, antidotes: 0 });
		const record = inventedContagion({ ...DISEASE, kind: "poison", onset: 1 });
		setInventedContagions({ venom: { ...record, name: "Smoke Venom" } });
		expect(pickPoison("Smoke Venom", "invented.venom")).toBe("invented.venom");
		expect(poisonOf("Smoke Venom"), "the name alone finds nothing").toBe(null);
		expect(pickPoison("Basic poison, knockout", null), "a pick's name, without a flag").toBe(poisonOf("Basic poison, knockout"));
		setInventedContagions({ cough: { ...inventedContagion(DISEASE), name: "Smoke Cough" } });
		expect(pickPoison("Smoke Cough", "invented.cough"), "never a disease").toBe(null);
		setInventedContagions({});
	});
});

describe("vaccines (p156–157)", () => {
	it("take a known disease's Genetics task", () => {
		expect(contagion("disease.influenza")).toBeTruthy();
		expect(vaccineTask("disease.influenza")).toEqual(knownContagionTask(contagion("disease.influenza"), "disease"));
		expect(vaccineTask("disease.influenza", 1)).toEqual(knownContagionTask(contagion("disease.influenza"), "disease", 1));
	});

	it("take an invented disease's own DC, error range and Challenges", () => {
		const task = contagionTask(DISEASE);
		setInventedContagions({ cough: { ...inventedContagion(DISEASE), name: "Smoke Cough" } });
		expect(vaccineTask("invented.cough")).toMatchObject({ dc: task.dc, error: task.error, challenges: task.challenges, caliber: task.caliber });
		expect(vaccineTask("invented.cough", 1), "spending more lowers it").toMatchObject({ dc: task.dc - 5, error: task.error - 1, timeFactor: 2 });
		setInventedContagions({});
	});

	it("are only against diseases", () => {
		expect(vaccineTask("basic.knockout")).toBe(null);
		expect(vaccineTask("nothing.here")).toBe(null);
	});

	it("expose their maker to the disease, which Disease Basics doesn't guard", () => {
		expect(makerExposure({ type: "vaccine", kind: "disease", safe: ["disease"] })).toBe("exposed");
		expect(makerExposure({ type: "known", kind: "disease", safe: ["disease"] })).toBe("safe");
	});
});

describe("growing food (p154)", () => {
	it("grows the result in man-days in a month", () => {
		expect(FOOD_TIME).toEqual({ count: 1, unit: "month" });
		expect(foodGrown(23, "success")).toEqual({ manDays: 23, time: { count: 1, unit: "month" } });
	});

	it("takes 2 weeks with a threat, 2 months with an error, doubles with a critical success, and fails with a critical failure", () => {
		expect(foodGrown(23, "threat")).toEqual({ manDays: 23, time: { count: 2, unit: "week" } });
		expect(foodGrown(23, "error")).toEqual({ manDays: 23, time: { count: 2, unit: "month" } });
		expect(foodGrown(23, "criticalSuccess").manDays).toBe(46);
		expect(foodGrown(23, "criticalFailure").manDays).toBe(0);
	});
});

describe("repairing a structure (p153)", () => {
	it("costs $250 and 4 hours a square, with no check", () => {
		expect(STRUCTURE_REPAIR).toEqual({ perSquare: 250, hoursPerSquare: 4 });
		expect(structureRepair({ squares: 3 })).toEqual({ squares: 3, cost: 750, hours: 12 });
		expect(structureRepair({ squares: 3, total: 10 })).toEqual({ squares: 3, cost: 750, hours: 12 });
	});

	it("can't save a structure with every square broken", () => {
		expect(structureRepair({ squares: 10, total: 10 })).toEqual({ refused: "destroyed" });
		expect(structureRepair({ squares: 2, broken: 10, total: 10 })).toEqual({ refused: "destroyed" });
		expect(structureRepair({ squares: 0 })).toEqual({ refused: "noSquares" });
	});
});

describe("Chemistry builds acids and explosives (p151–152)", () => {
	it("by the Mechanics Build check's investment", () => {
		expect(BUILD_CHECKS["science.chemistry"]).toEqual({ level: "medium", money: true, page: 151 });
		expect(buildChecksFor({ type: "weapon", system: { category: "explosive" } })).toEqual(["science.chemistry"]);
		expect(buildChecksFor({ type: "gear", name: "Acid", system: { category: "T" } })).toEqual(["science.chemistry"]);
		const task = buildTask({ check: "science.chemistry", complexity: "20/+1", caliber: 1 });
		expect(task).toMatchObject({ dc: 20, error: 1, challenges: 2, level: "medium" });
		expect(buildTask({ check: "mechanics.build", complexity: "20/+1", caliber: 1 }).cost, "Build's money").toBe(task.cost);
	});

	it("with Build's threat and error", () => {
		expect(buildOutcome("science.chemistry", "threat", { invested: 250 }).refund).toBe(125);
		expect(buildOutcome("science.chemistry", "error", { invested: 250 }).extraCost).toBe(125);
	});

	it("spills the acid or sets the explosive off on its maker when it fails for good", () => {
		expect(chemistryMishap("science.chemistry", { type: "weapon", system: { category: "explosive" } })).toBe("blast");
		expect(chemistryMishap("science.chemistry", { type: "gear", name: "Acid", system: {} })).toBe("acid");
		expect(chemistryMishap("science.fabrication", { type: "weapon", system: { category: "explosive" } })).toBe(null);
	});

	it("repairs, modifies and sabotages them, which Mechanics leaves to it (p139)", () => {
		expect(chemistryItem({ type: "weapon", system: { category: "explosive" } })).toBe(true);
		expect(chemistryItem({ type: "weapon", system: { category: "rifle" } })).toBe(false);
		expect(itemSkills({ type: "weapon", system: { category: "explosive" } })).toEqual(["chemistry"]);
		expect(itemSkills({ type: "gear", name: "Acid", system: { category: "T" } })).toEqual(["chemistry"]);
		expect(itemSkills({ type: "weapon", system: { category: "rifle" } })).toEqual(["mechanics"]);
	});
});

describe("Table 4.8: scenery's Damage saves (p226)", () => {
	it("lists each material's save and Complexity", () => {
		const saves = Object.fromEntries(Object.entries(SCENERY_MATERIALS).map(([key, row]) => [key, row.save]));
		expect(saves).toEqual({
			paper: 0, pottery: 0, cloth: 1, ice: 2, dirt: 3, clay: 4, glass: 4, leather: 5, drywall: 6, wood: 7, bone: 8, asphalt: 10,
			concrete: 12, stone: 13, iron: 13, reinforcedConcrete: 14, steel: 14, militaryAlloy: 15
		});
		expect(SCENERY_MATERIALS.paper.complexity).toBe("5/-1");
		expect(SCENERY_MATERIALS.steel.complexity).toBe("30/+2");
		expect(SCENERY_MATERIALS.militaryAlloy.complexity).toBe("50/+4");
	});

	it("adds a Size, Nuisance +0 to Vast +15, or a thickness, up to 1 in. +0 to 4 ft. +15", () => {
		expect(SCENERY_SIZE).toEqual({ N: 0, F: 1, D: 2, T: 3, S: 4, M: 5, L: 6, H: 7, G: 8, C: 10, E: 12, V: 15 });
		expect(Object.values(SCENERY_THICKNESS)).toEqual([0, 1, 2, 4, 6, 8, 10, 12, 15]);
	});

	it("takes the material plus one of them, never both", () => {
		expect(scenerySaveBonus({ material: "wood", thickness: "inch2" }), "a wooden door").toBe(8);
		expect(scenerySaveBonus({ material: "concrete", size: "L" })).toBe(18);
		expect(scenerySaveBonus({ material: "concrete", size: "L", thickness: "foot1" }), "the thickness, not both").toBe(20);
		expect(scenerySaveBonus({ material: "glass" })).toBe(4);
		expect(scenerySaveBonus({ material: "adamantium" })).toBe(null);
	});
});

describe("R&R and an Interest (p151)", () => {
	it("adds 1 when the GC allows it", () => {
		expect(R_AND_R_INTEREST).toBe(1);
	});
});
