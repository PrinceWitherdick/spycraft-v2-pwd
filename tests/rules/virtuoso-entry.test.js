import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkPrerequisites, parsePrerequisites } from "../../module/rules/prerequisites.js";
import { CLASS_OVERRIDES } from "../../scripts/parse/classes.js";

const doc = JSON.parse(readFileSync(new URL("../../packs/src/classes/virtuoso.json", import.meta.url), "utf8"));

describe("the Virtuoso's requirements (p86)", () => {
	const requirements = parsePrerequisites(doc.system.prerequisites);
	const facts = (ranks, extra = {}) => ({
		attributes: { int: 15 }, skills: { science: { ranks }, notice: { ranks: 2 } }, feats: [{ name: "Advanced Skill Mastery", tree: "advancedSkill" }], ...extra
	});

	it("are Int 15+, 6+ ranks in a skill to be the key skill, and any 1 Advanced Skill feat", () => {
		expect(doc.system.prerequisites).toBe("Int 15, Any skill 6, 1 Advanced Skill feat");
		expect(CLASS_OVERRIDES.Virtuoso.prerequisites).toBe(doc.system.prerequisites);
		expect(requirements.map((term) => term.type)).toEqual(["attribute", "anySkill", "featCount"]);
		expect(requirements[1]).toMatchObject({ type: "anySkill", value: 6 });
	});

	it("are met with 6 ranks in any one skill (Field of Expertise picks any such skill, p87)", () => {
		expect(checkPrerequisites(requirements, facts(6)).met).toBe(true);
		expect(checkPrerequisites(requirements, facts(9)).met).toBe(true);
	});

	it("aren't with no skill at 6 ranks, short Intelligence, or no Advanced Skill feat", () => {
		expect(checkPrerequisites(requirements, facts(5)).unmet).toEqual(["Any skill 6"]);
		expect(checkPrerequisites(requirements, facts(6, { attributes: { int: 14 } })).unmet).toEqual(["Int 15"]);
		expect(checkPrerequisites(requirements, facts(6, { feats: [] })).unmet).toEqual(["1 Advanced Skill feat"]);
		expect(checkPrerequisites(requirements, { attributes: { int: 15 } }).unmet).toContain("Any skill 6");
	});

	it("no longer says the ranks can't be checked", () => {
		expect(doc.system.description).not.toMatch(/can't check/);
	});
});
