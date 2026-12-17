import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deriveAgent } from "../../module/rules/agent.js";
import { chosenChoices } from "../../module/rules/ability-picks.js";

// F-155: a class ability's cards credit the option chosen for it, as its row on the Abilities tab names it (Research
// Project's abilities, Scientist, p44): its rules are named "Research Project (Elbow Grease)", worked out from the picks
// in force with the sheet's own words (chosenLabel, given here as the options' labels).
describe("deriveAgent: a class ability's rules named with the options chosen (F-155)", () => {
	const doc = JSON.parse(readFileSync(new URL("../../packs/src/classes/scientist.json", import.meta.url), "utf8"));
	const scientist = (picks) => ({
		name: doc.name, tier: doc.system.tier, vitalityDie: doc.system.vitalityDie, skillPoints: doc.system.skillPoints,
		proficiencies: doc.system.proficiencies, classSkills: doc.system.classSkills, table: doc.system.table,
		coreAbility: doc.system.coreAbility, abilities: doc.system.abilities, picks
	});
	const label = (group) => chosenChoices(group).map((choice) => choice.label).join(", ");
	const derive = (picks, { levels = 5, drained = 0, chosenLabel = label } = {}) => deriveAgent({
		attributes: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map((key) => [key, { base: 12, bonus: 0 }])),
		advancement: Array.from({ length: levels }, (_, index) => ({ class: "sci", vitality: index ? 6 : 0, attribute: index === 3 ? "int" : "" })),
		classes: { sci: scientist(picks) }, grants: [], skills: {}, wealth: { lifestyle: 0, possessions: 0, spendingCash: 0 }, interestsTaken: 0, xp: 0,
		drained, chosenLabel
	});
	const named = (derived, id) => derived.rules.find((rule) => rule.ref === `ability:sci:research project/${id}`);

	it("names Research Project's rules with the ability picked, keeping its own name", () => {
		const rule = named(derive([{ ability: "research project", option: "elbowGrease" }]), "elbowGrease");
		expect(rule).toMatchObject({ name: "Research Project (Elbow Grease)", baseName: "Research Project" });
	});

	it("names it alone with no words for the choice", () => {
		expect(named(derive([{ ability: "research project", option: "elbowGrease" }], { chosenLabel: null }), "elbowGrease").name).toBe("Research Project");
	});

	it("names only the picks in force: a drained level's pick goes from the name (p342; F-290)", () => {
		const picks = [{ ability: "research project", option: "elbowGrease" }, { ability: "research project", option: "electronicsFamiliarity" }];
		expect(named(derive(picks, { levels: 9 }), "elbowGrease").name).toBe("Research Project (Elbow Grease, Electronics Familiarity)");
		const drained = derive(picks, { levels: 9, drained: 4 });
		expect(named(drained, "elbowGrease").name).toBe("Research Project (Elbow Grease)");
		expect(named(drained, "electronicsFamiliarity")).toBeUndefined();
	});
});
