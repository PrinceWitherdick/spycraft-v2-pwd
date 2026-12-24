import { describe, expect, it } from "vitest";
import {
	BLEEDING_RELAPSE,
	CONTAGION_CONDITIONS,
	DAMAGE_GRADES,
	INVENTION_FOCUSES,
	ONSET_GRADES,
	STRUCTURE_MATERIALS,
	contagionTask,
	firstRelapse,
	inventedContagion,
	relapseHours,
	saveDcOf,
	structureTask
} from "../../module/rules/inventions.js";
import { contagion, contagionIds, isDisease, setInventedContagions, spreadsBy } from "../../module/rules/contagions.js";

describe("Table 2.40: Engineering Checks (p153)", () => {
	it("prints the materials", () => {
		expect(STRUCTURE_MATERIALS.ice).toEqual({ dc: 2, error: 3 });
		expect(STRUCTURE_MATERIALS.steel).toEqual({ dc: 20, error: 1 });
	});

	it("sets a quick structure's DC from its scope and material", () => {
		expect(structureTask({ squares: 8, material: "wood", slow: false })).toMatchObject({
			dc: 22, error: 0, challenges: 1, cost: 0, minutes: 8, weeks: null, permanent: false
		});
	});

	it("builds anything over 10 squares slowly, at $1,000 a square and a week a Challenge", () => {
		expect(structureTask({ squares: 40, material: "concrete", slow: false })).toEqual({ refused: "slowOnly" });
		expect(structureTask({ squares: 40, material: "concrete", slow: true })).toMatchObject({
			dc: 32, error: 1, challenges: 4, cost: 40000, weeks: 4, permanent: true, threatRefund: 10000, errorCost: 10000
		});
		expect(structureTask({ squares: 2000, material: "steel", slow: true })).toMatchObject({ dc: 55, error: 5, challenges: 10 });
	});

	it("refuses nothing to build or an unknown material", () => {
		expect(structureTask({ squares: 0, material: "wood", slow: true })).toEqual({ refused: "noSquares" });
		expect(structureTask({ squares: 5, material: "cheese", slow: true })).toEqual({ refused: "material" });
	});
});

describe("Table 2.41: Contagion Invention (p155)", () => {
	// The book's example: onset 1d4 days, save DC 26, 1d2 Con, then 1d4 Con (p154).
	const example = {
		kind: "disease", onset: 9, save: 8,
		primary: [{ type: "attribute", grade: 2, attribute: "con" }],
		secondary: [{ type: "attribute", grade: 4, attribute: "con" }]
	};

	it("prints its grades", () => {
		expect(ONSET_GRADES[8]).toEqual([2, 20, 3]);
		expect(DAMAGE_GRADES[7]).toEqual([2, 20, 3]);
		expect(saveDcOf(8)).toBe(26);
		expect(CONTAGION_CONDITIONS.drained).toMatchObject({ challenges: 4, dc: 30, error: 4, secondaryOnly: true });
	});

	it("works out the book's example: DC 70, error range 1–9", () => {
		expect(contagionTask(example)).toMatchObject({ dc: 70, error: 9, challenges: 6, caliber: 3, secondaryOnset: 9, secondarySave: 9 });
	});

	it("lowers the DC and error range for each step of time and money, not below 20 and 2", () => {
		expect(contagionTask({ ...example, steps: 1 })).toMatchObject({ dc: 65, error: 8, timeFactor: 2 });
		expect(contagionTask({ ...example, steps: 2 })).toMatchObject({ dc: 60, error: 7, timeFactor: 3 });
		expect(contagionTask({ ...example, steps: 20 })).toMatchObject({ dc: 20, error: 2 });
	});

	it("cuts 5 and 1 for each grade the secondary phase is slowed or eased", () => {
		expect(contagionTask({ ...example, secondaryOnsetCut: 2, secondarySaveCut: 1 })).toMatchObject({
			dc: 55, error: 6, secondaryOnset: 7, secondarySave: 8
		});
	});

	it("needs 2 Challenges at least, and refuses more than 10", () => {
		const small = { kind: "poison", onset: 1, save: 1, primary: [{ type: "lethal", grade: 1 }], secondary: [{ type: "condition", condition: "bleeding" }] };
		expect(contagionTask(small)).toMatchObject({ dc: 20, error: 1, challenges: 2 });
		const huge = { ...example, secondary: [{ type: "condition", condition: "drained" }, { type: "condition", condition: "paralyzed", duration: "longest" }] };
		expect(contagionTask(huge)).toEqual({ refused: "tooMany" });
	});

	it("keeps unconsciousness and drain to the secondary phase", () => {
		expect(contagionTask({ ...example, primary: [{ type: "condition", condition: "unconscious" }] })).toEqual({ refused: "effect" });
	});

	it("charges more for permanent damage and repeated small damage", () => {
		const permanent = contagionTask({ ...example, primary: [{ type: "attribute", grade: 2, attribute: "con", permanent: "all" }] });
		expect(permanent).toMatchObject({ dc: 90, error: 13, timeFactor: 4 });
		const twice = contagionTask({ ...example, primary: [{ type: "attribute", grade: 1, attribute: "con" }, { type: "attribute", grade: 1, attribute: "str" }] });
		// Grade 1 twice: 2 Challenges, +0 each, and the second costs 5 and 1 more.
		expect(twice).toMatchObject({ dc: 70, error: 10, challenges: 7 });
	});

	it("becomes a contagion the hazards can run", () => {
		const record = inventedContagion({ ...example, secondary: [{ type: "condition", condition: "nauseated" }], contagious: true });
		expect(record.primary).toMatchObject({ onset: { formula: "1d4", unit: "day" }, dc: 26, text: "1d2 Con" });
		expect(record.secondary.effect.conditions).toEqual([{ id: "nauseated", duration: "1d6", unit: "day" }]);
		expect(record.secondary.text).toBe("Nauseated for 1d6 days");
		setInventedContagions({ abc: { ...record, name: "Grey Cough" } });
		expect(contagionIds()).toContain("invented.abc");
		expect(contagion("invented.abc").name).toBe("Grey Cough");
		expect(isDisease("invented.abc")).toBe(true);
		expect(spreadsBy({ contagion: "invented.abc", delivery: "inhalation" })).toBe("air");
		setInventedContagions({});
		expect(contagion("invented.abc")).toBeNull();
	});
});

describe("what each Science focus invents (p153)", () => {
	it("is a structure, a disease or a poison", () => {
		expect(INVENTION_FOCUSES).toEqual({ engineering: "structure", genetics: "disease", pharmacology: "poison" });
	});
});

describe("Table 2.41's ** note: bleeding that begins again (p155)", () => {
	it("gives a stopped bleed a 1 in 6 chance each hour", () => {
		expect(BLEEDING_RELAPSE).toEqual({ on: 1, faces: 6, seconds: 3600 });
		expect(CONTAGION_CONDITIONS.bleeding.relapse).toBe(BLEEDING_RELAPSE);
		// No other condition carries the note.
		expect(Object.entries(CONTAGION_CONDITIONS).filter(([, row]) => row.relapse).map(([key]) => key)).toEqual(["bleeding"]);
	});

	it("owes a roll for each whole hour since it was stopped or last rolled for", () => {
		expect(relapseHours(1000, 1000 + 3599)).toBe(0);
		expect(relapseHours(1000, 1000 + 3600)).toBe(1);
		expect(relapseHours(1000, 1000 + 5 * 3600 + 30)).toBe(5);
		expect(relapseHours(1000, 500), "the clock set back").toBe(0);
	});

	it("begins again in the first hour to roll a 1", () => {
		expect(firstRelapse([4, 6, 2])).toBe(0);
		expect(firstRelapse([4, 1, 1])).toBe(2);
		expect(firstRelapse([1])).toBe(1);
		expect(firstRelapse([])).toBe(0);
	});
});
