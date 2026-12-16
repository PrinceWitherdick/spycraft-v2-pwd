import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deriveAgent } from "../../module/rules/agent.js";
import { DRAIN_RECOVERY, drainRecoveryDc, drainRoom, drainedGrade, drainedLevels, forfeitFeats, restoredQualities } from "../../module/rules/drain.js";
import { deriveNpc } from "../../module/rules/npc.js";
import { activeQualities } from "../../module/rules/npc-qualities.js";
import { parsePrerequisites } from "../../module/rules/prerequisites.js";

// The drained condition (p342–343).

describe("drain rules", () => {
	it("recovers at Resolve (Wis), DC 15 + 5 a drained level", () => {
		expect(DRAIN_RECOVERY).toMatchObject({ skill: "resolve", attribute: "wis" });
		expect(drainRecoveryDc(1)).toBe(20);
		expect(drainRecoveryDc(3)).toBe(30);
	});

	it("never drains below Level 1", () => {
		expect(drainedLevels(5, 2)).toBe(2);
		expect(drainedLevels(3, 7)).toBe(2);
		expect(drainedLevels(1, 1)).toBe(0);
		expect(drainedLevels(4, 0)).toBe(0);
	});

	it("drops a standard character's grades by 1 a drain, never below I, leaving None alone", () => {
		expect(drainedGrade(6, 1)).toBe(5);
		expect(drainedGrade(2, 3)).toBe(1);
		expect(drainedGrade(0, 2)).toBe(0);
		expect(drainedGrade(4, 0)).toBe(4);
	});

	it("forfeits the latest feats taken past the drained level's allowance", () => {
		const feats = [{ id: "a", created: 100 }, { id: "b", created: 300 }, { id: "c", created: 200 }];
		expect([...forfeitFeats(feats, 2)]).toEqual(["b"]);
		expect([...forfeitFeats(feats, 1)].sort()).toEqual(["b", "c"]);
		expect(forfeitFeats(feats, 3).size).toBe(0);
		// Without times, the last held goes first.
		expect([...forfeitFeats([{ id: "x" }, { id: "y" }], 1)]).toEqual(["y"]);
	});

	it("leaves room to drain down to Level 1, or grade I, and no further", () => {
		expect(drainRoom(4, 0)).toBe(3);
		expect(drainRoom(4, 3)).toBe(0);
		expect(drainRoom(2, 5)).toBe(0);
	});

	it("brings back the qualities the later drains took", () => {
		const entries = [{ drained: 0 }, { drained: 2 }, { drained: 1 }, {}];
		expect(restoredQualities(entries, 1).map((entry) => entry.drained)).toEqual([0, 0, 1, undefined]);
		expect(restoredQualities(entries, 0).map((entry) => entry.drained)).toEqual([0, 0, 0, undefined]);
		expect(restoredQualities(entries, 2)).toEqual(entries);
	});

	it("leaves a drained quality out of the qualities that work", () => {
		const entries = [{ key: "tough", rank: 1 }, { key: "fearless", rank: 2, drained: 1 }];
		expect(activeQualities(entries).map((entry) => entry.key)).toEqual(["tough"]);
	});
});

/** Invented classes with easy numbers: row n has BAB n. */
const table = (length) => Array.from({ length }, (_, index) => ({
	bab: index + 1, fortitude: index + 1, reflex: 0, will: 1, defense: index + 1, initiative: 1, wealth: index + 1, gear: "", abilities: ""
}));
const CLASSES = {
	operator: {
		name: "Operator", tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 4, classSkills: ["notice", "athletics"], table: table(20)
	}
};
const level = (vitality) => ({ class: "operator", vitality, attribute: "" });

function agent(levels, overrides = {}) {
	return deriveAgent({
		attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 12, bonus: 0 }])),
		advancement: [level(0), level(6), level(5), level(4), level(3), level(2)].slice(0, levels),
		classes: CLASSES,
		grants: [],
		skills: { notice: { bought: [4, 1, 1, 1, 1, 1], misc: 0 } },
		wealth: { lifestyle: 0, possessions: 0, spendingCash: 0 },
		interestsTaken: 0,
		xp: 0,
		...overrides
	});
}

describe("deriveAgent: a drained agent (p342–343)", () => {
	const full = agent(4);
	const lower = agent(3);
	const drained = agent(4, { drained: 1 });

	it("forfeits the latest Career Level's benefits", () => {
		expect(full.careerLevel).toBe(4);
		expect(drained.careerLevel).toBe(3);
		expect(drained.bab).toBe(lower.bab);
		expect(drained.vitality.max).toBe(lower.vitality.max);
		expect(drained.skills.notice.ranks).toBe(lower.skills.notice.ranks);
		expect(drained.drain).toEqual({ levels: 1, recorded: 4 });
	});

	it("keeps the drained level's ranks waiting rather than stale, and says it's drained", () => {
		const keys = drained.warnings.map((entry) => entry.key);
		expect(keys).toContain("spycraft.warnings.drained");
		expect(keys).not.toContain("spycraft.warnings.ranksStale");
	});

	it("is never drained below Level 1", () => {
		const result = agent(3, { drained: 9 });
		expect(result.careerLevel).toBe(1);
		expect(result.drain.levels).toBe(2);
	});

	it("forfeits the feats the lost levels gave, the latest taken first", () => {
		const atFull = agent(6).allowances.feats.allowed;
		const atDrained = agent(5).allowances.feats.allowed;
		expect(atFull).toBeGreaterThan(atDrained);
		const feats = Array.from({ length: atFull }, (_, index) => ({
			id: `f${index}`, name: `Feat ${index}`, tree: "basicCombat", requirements: parsePrerequisites(""), waived: false,
			choiceTree: "", grants: [], rules: [], created: 1000 + index
		}));
		const result = agent(6, { feats, drained: 1 });
		const forfeit = Object.entries(result.featChecks).filter(([, check]) => check.drained).map(([id]) => id);
		expect(forfeit).toEqual(feats.slice(atDrained).map((feat) => feat.id));
		expect(result.lapsed.feats).toEqual(forfeit);
		expect(result.warnings.map((entry) => entry.key)).not.toContain("spycraft.warnings.featsOver");
		expect(result.warnings.map((entry) => entry.key)).not.toContain("spycraft.warnings.featPrerequisites");
	});
});

describe("deriveAgent: a drained class's choices (p342; F-290)", () => {
	const doc = JSON.parse(readFileSync(new URL("../../packs/src/classes/soldier.json", import.meta.url), "utf8"));
	const soldier = {
		name: doc.name, tier: doc.system.tier, vitalityDie: doc.system.vitalityDie, skillPoints: doc.system.skillPoints,
		proficiencies: doc.system.proficiencies, classSkills: doc.system.classSkills, table: doc.system.table,
		coreAbility: doc.system.coreAbility, abilities: doc.system.abilities,
		// Fight On at Levels 1, 3 and 5: a bonus feat each time.
		picks: [{ ability: "fight on", option: "feat" }, { ability: "fight on", option: "feat" }, { ability: "fight on", option: "feat" }]
	};
	const soldierAt = (drained) => deriveAgent({
		attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 12, bonus: 0 }])),
		advancement: Array.from({ length: 6 }, (_, index) => ({ class: "soldier", vitality: index ? 6 : 0, attribute: index === 3 ? "str" : "" })),
		classes: { soldier }, grants: [], skills: {}, wealth: { lifestyle: 0, possessions: 0, spendingCash: 0 }, interestsTaken: 0, xp: 0, drained
	});

	it("loses the choices of the drained levels: Fight On's third bonus feat at Level 4", () => {
		expect(soldierAt(0).allowances.feats.classes).toBe(3);
		expect(soldierAt(2).allowances.feats.classes).toBe(2);
	});
});

const START = { weapon: [1, 0, 0, 0, 0], gear: [1, 0, 0, 0, 0], vehicle: [0, 0, 0, 0, 0], ammo: 0 };
const GRADES = { initiative: 4, attack: 4, defense: 6, resilience: 5, damageSave: 5, vitality: 3, competence: 1, wealth: 0 };

describe("deriveNpc: a drained NPC (p343)", () => {
	const guard = { category: "standard", threatLevel: 5, grades: GRADES, qualities: [], skilled: [{ skill: "notice", grade: 7, focus: "" }], equipment: START };

	it("drops each of a standard NPC's grades by 1, never below I", () => {
		const plain = deriveNpc(guard);
		const drained = deriveNpc({ ...guard, drained: 1 });
		const lowered = deriveNpc({ ...guard, grades: { ...GRADES, initiative: 3, attack: 3, defense: 5, resilience: 4, damageSave: 4, vitality: 2 } });
		expect(drained.stats).toEqual(lowered.stats);
		expect(drained.stats).not.toEqual(plain.stats);
		expect(drained.skills.notice.skilled).toBe(deriveNpc({ ...guard, skilled: [{ skill: "notice", grade: 6, focus: "" }] }).skills.notice.skilled);
		expect(drained.careerLevel).toBe(plain.careerLevel);
		expect(drained.warnings.map((entry) => entry.key)).toContain("drainedGrades");
	});

	it("takes a special NPC's levels from its Threat Level, never below 1", () => {
		const special = { ...guard, category: "special" };
		expect(deriveNpc({ ...special, drained: 2 }).careerLevel).toBe(deriveNpc(special).careerLevel - 2);
		expect(deriveNpc({ ...special, threatLevel: 1, drained: 3 }).careerLevel).toBe(1);
		expect(deriveNpc({ ...special, drained: 1 }).warnings.map((entry) => entry.key)).toContain("drainedLevels");
	});

	it("keeps its XP reward", () => {
		expect(deriveNpc({ ...guard, drained: 2 }).xp.total).toBe(deriveNpc(guard).xp.total);
	});
});
