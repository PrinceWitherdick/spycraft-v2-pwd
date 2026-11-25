/**
 * M147: Doppelganger (Faceman, Level 14, p37). The pack's rule, and the pure rules a copy is made by: which personas may
 * be copied, the career level portrayed, the levels cut from an agent's record, and what's left off.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { deriveAgent } from "../../../module/rules/agent.js";
import { abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import {
	DOPPELGANGER_KEY, cappedAgentData, cappedThreatLevel, copiedParts, doppelgangerRefusal, isDoppelgangerCopy, portrayalLevel
} from "../../../module/rules/doppelganger.js";
import { heldAbilities, sourceRules } from "../../../module/rules/feat-rules.js";
import { npcThreatLevel } from "../../../module/rules/npc-tables.js";
import { parsePrerequisites } from "../../../module/rules/prerequisites.js";

const FACEMAN = JSON.parse(readFileSync(fileURLToPath(new URL("../../../packs/src/classes/faceman.json", import.meta.url)), "utf8"));

/** The Faceman's abilities as rule sources at a class level. */
function facemanRules(level) {
	const cls = { id: "c", name: FACEMAN.name, level, table: FACEMAN.system.table, abilities: abilityLevels(FACEMAN.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: FACEMAN.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: [] } }),
		{ startingDice: 3, classLevel: level, mod: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 } });
}

describe("M147 Doppelganger's rule in the pack (p37)", () => {
	it("comes at Level 14, once a mission, and carries the class level for the cap", () => {
		expect(facemanRules(13).some((rule) => rule.key === DOPPELGANGER_KEY)).toBe(false);
		const rule = facemanRules(16).find((entry) => entry.key === DOPPELGANGER_KEY);
		expect(rule).toMatchObject({ kind: "action", doppelganger: true, value: 16, uses: { per: "mission", max: 1 } });
	});
});

describe("M147 which personas Doppelganger copies (p36–37)", () => {
	const agent = { type: "agent" };

	it("needs the Faceman in a 1,000 Faces persona made from a character with an actor", () => {
		expect(doppelgangerRefusal({ inPersona: false, from: "Actor.a", source: agent })).toBe("notInPersona");
		expect(doppelgangerRefusal({ inPersona: true, from: null, source: null })).toBe("noActor");
		expect(doppelgangerRefusal({ inPersona: true, from: "Actor.a", source: null })).toBe("gone");
		expect(doppelgangerRefusal({ inPersona: true, from: "Actor.a", source: agent, self: true })).toBe("self");
	});

	it("refuses a character of another species, and takes a special NPC or an agent", () => {
		expect(doppelgangerRefusal({ inPersona: true, from: "Actor.a", source: { type: "npc", category: "animal" } })).toBe("species");
		expect(doppelgangerRefusal({ inPersona: true, from: "Actor.a", source: { type: "npc", category: "special" } })).toBe(null);
		expect(doppelgangerRefusal({ inPersona: true, from: "Actor.a", source: agent })).toBe(null);
	});

	it("knows a copy by its flag", () => {
		expect(isDoppelgangerCopy({ doppelganger: { of: "Actor.f" } })).toBe(true);
		expect(isDoppelgangerCopy({})).toBe(false);
		expect(isDoppelgangerCopy(undefined)).toBe(false);
	});
});

describe("M147 the career level portrayed (p37)", () => {
	it("keeps a character's level when it's no higher than the Faceman's career level", () => {
		expect(portrayalLevel({ target: 12, careerLevel: 16, classLevel: 14 })).toEqual({ level: 12, capped: false, lost: 0 });
		expect(portrayalLevel({ target: 16, careerLevel: 16, classLevel: 14 })).toEqual({ level: 16, capped: false, lost: 0 });
	});

	it("drops a higher one to the Faceman's class level, not their career level", () => {
		expect(portrayalLevel({ target: 18, careerLevel: 16, classLevel: 14 })).toEqual({ level: 14, capped: true, lost: 4 });
		expect(portrayalLevel({ target: 15, careerLevel: 14, classLevel: 14 })).toEqual({ level: 14, capped: true, lost: 1 });
	});
});

const table = (length) => Array.from({ length }, (_, index) => ({
	bab: index + 1, fortitude: index + 1, reflex: 0, will: 1, defense: index + 1, initiative: 1, wealth: index + 1, gear: "", abilities: ""
}));
const CLASSES = {
	operator: { name: "Operator", tier: "base", vitalityDie: 10, skillPoints: 6, proficiencies: 4, classSkills: ["notice"], table: table(20) }
};
const level = (vitality) => ({ class: "operator", vitality, attribute: "" });

function agent(system, overrides = {}) {
	return deriveAgent({
		attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 12, bonus: 0 }])),
		advancement: system.advancement,
		drained: system.drained ?? 0,
		classes: CLASSES,
		grants: [],
		skills: Object.fromEntries(Object.entries(system.skills).map(([key, skill]) => [key, { misc: 0, ...skill }])),
		wealth: { lifestyle: 0, possessions: 0, spendingCash: 0 },
		interestsTaken: 0,
		xp: 0,
		...overrides
	});
}

describe("M147 an agent's copy at a lower career level (p37)", () => {
	const source = { advancement: [level(0), level(6), level(5), level(4), level(3), level(2)], skills: { notice: { bought: [4, 1, 1, 1, 1, 1] } } };

	it("cuts the record and the ranks to the level played, with no drain left", () => {
		const cut = cappedAgentData(source, 4);
		expect(cut.advancement).toHaveLength(4);
		expect(cut.skills.notice.bought).toEqual([4, 1, 1, 1]);
		expect(cut.drained).toBe(0);
		// The source is left as it is: only the portrayal loses levels.
		expect(source.advancement).toHaveLength(6);
		expect(source.skills.notice.bought).toHaveLength(6);
	});

	it("loses everything the cut levels gave, as a drain of them does", () => {
		const copy = agent(cappedAgentData(source, 4));
		const drained = agent({ ...source, drained: 2 });
		expect(copy.careerLevel).toBe(4);
		expect(copy.bab).toBe(drained.bab);
		expect(copy.vitality.max).toBe(drained.vitality.max);
		expect(copy.skills.notice.ranks).toBe(drained.skills.notice.ranks);
		expect(copy.drain).toEqual({ levels: 0, recorded: 4 });
		expect(copy.warnings.map((entry) => entry.key)).not.toContain("spycraft.warnings.drained");
	});

	it("leaves the feats past the level's allowance for the drain's forfeit to pick out", () => {
		const allowed = agent(cappedAgentData(source, 6)).allowances.feats.allowed;
		const lower = agent(cappedAgentData(source, 4)).allowances.feats.allowed;
		expect(allowed).toBeGreaterThan(lower);
		const feats = Array.from({ length: allowed }, (_, index) => ({
			id: `f${index}`, name: `Feat ${index}`, tree: "basicCombat", requirements: parsePrerequisites(""), waived: false,
			choiceTree: "", grants: [], rules: [], created: 1000 + index
		}));
		const forfeit = Object.entries(agent({ ...source, drained: 2 }, { feats }).featChecks).filter(([, check]) => check.drained).map(([id]) => id);
		expect(forfeit).toEqual(feats.slice(lower).map((feat) => feat.id));
		const copy = agent(cappedAgentData(source, 4), { feats: feats.filter((feat) => !forfeit.includes(feat.id)) });
		expect(copy.warnings.map((entry) => entry.key)).not.toContain("spycraft.warnings.featsOver");
	});
});

describe("M147 a special NPC's copy at a lower career level (p37, p443)", () => {
	it("lowers the Threat Level it's stored at by the levels lost", () => {
		expect(cappedThreatLevel({ met: 18, current: 18, level: 14 })).toBe(14);
		// A Tier that raises the level: what it meets falls by as much as the level must.
		const current = npcThreatLevel(16, { tier: 4 });
		const stored = cappedThreatLevel({ met: 16, current, level: 14 });
		expect(npcThreatLevel(stored, { tier: 4 })).toBe(14);
		expect(cappedThreatLevel({ met: 2, current: 20, level: 1 })).toBe(1);
	});
});

describe("M147 what a copy leaves off (p37)", () => {
	const SYSTEM = "sys";
	const items = [
		{ name: "Pistol", type: "weapon", system: {}, flags: {} },
		{ name: "Arm blade", type: "weapon", system: {}, flags: { [SYSTEM]: { fitted: true } } },
		{ name: "Claws", type: "weapon", system: {}, flags: { [SYSTEM]: { fitted: true, naturalAttack: "claws" } } },
		{ name: "Night-vision eye", type: "gear", system: {}, flags: {} },
		{
			name: "Faceman", type: "class", flags: {},
			system: { abilities: [{ name: "Doppelganger", rules: [{ id: "doppelganger", key: DOPPELGANGER_KEY, kind: "action" }] }, { name: "Cold Read", rules: [{ id: "cold", key: "coldRead" }] }] }
		},
		{ name: "Mimic", type: "feat", flags: {}, system: { rules: [{ key: DOPPELGANGER_KEY }, { key: "other" }] } }
	];
	const qualities = [{ key: "augmented", choice: "Night-vision eye" }, { key: "tough", rank: 1 }, { key: "classAbility", choice: "Doppelganger" }];

	it("leaves off built-in items and an NPC's augmented ones, with their entries", () => {
		const parts = copiedParts({ items, qualities, systemId: SYSTEM });
		expect(parts.items.map((item) => item.name)).toEqual(["Pistol", "Faceman", "Mimic"]);
		expect(parts.qualities).toEqual([{ key: "tough", rank: 1 }]);
		expect(parts.stripped).toEqual(["Arm blade", "Claws", "Night-vision eye"]);
	});

	it("keeps those the Faceman has built in too", () => {
		const parts = copiedParts({ items, qualities, held: ["arm blade", "Night-vision eye"], systemId: SYSTEM });
		expect(parts.items.map((item) => item.name)).toEqual(["Pistol", "Arm blade", "Night-vision eye", "Faceman", "Mimic"]);
		expect(parts.qualities.map((entry) => entry.key)).toEqual(["augmented", "tough"]);
		expect(parts.stripped).toEqual(["Claws"]);
	});

	it("takes the Doppelganger ability off every class and feat, and an NPC's class ability quality", () => {
		const parts = copiedParts({ items, qualities, systemId: SYSTEM });
		expect(parts.ability).toBe(true);
		const faceman = parts.items.find((item) => item.name === "Faceman");
		expect(faceman.system.abilities.map((entry) => entry.rules.length)).toEqual([0, 1]);
		expect(faceman._stats.compendiumSource).toBe(null);
		expect(parts.items.find((item) => item.name === "Mimic").system.rules).toEqual([{ key: "other" }]);
		// The character's own items are left as they were.
		expect(items[4].system.abilities[0].rules).toHaveLength(1);
		expect(copiedParts({ items: items.slice(0, 1), systemId: SYSTEM }).ability).toBe(false);
	});
});
