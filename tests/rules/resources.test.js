import { describe, expect, it } from "vitest";
import {
	BAG_ROLLS, RESOURCE_KINDS, bagWeapon, immediateStrike, pardonCovers, pardonRelease, resourceKind, strikePower, strikeWeapons, trainableFeat, trainingRanks
} from "../../module/rules/resources.js";

describe("resource picks by name", () => {
	it("knows them as the packs name them", () => {
		expect(resourceKind("Skill training")).toBe("skillTraining");
		expect(resourceKind("Feat training")).toBe("featTraining");
		expect(resourceKind("Bag full of guns")).toBe("bagOfGuns");
		expect(resourceKind("Guided/indirect strike")).toBe("strike");
		expect(resourceKind("Legal help, pardon")).toBe("pardon");
		expect(resourceKind("Legal help, immunity")).toBe("immunity");
		expect(resourceKind("Radio, base")).toBeNull();
	});

	it("names only kinds an item may be set to (p283–284, p288, p290)", () => {
		const names = ["Skill training", "Feat training", "Bag full of guns", "Guided/indirect strike", "Legal help, pardon", "Legal help, immunity"];
		expect(names.map(resourceKind)).toEqual(RESOURCE_KINDS);
	});
});

describe("Skill training (p284)", () => {
	it("adds its Power Rating's ranks to up to 3 skills", () => {
		expect(trainingRanks({ allocation: { athletics: 2, drive: 2 }, power: 4, held: {} })).toEqual({ ranks: { athletics: 2, drive: 2 }, spent: 4, warnings: [] });
	});

	it("takes no skill past 4 ranks", () => {
		const { ranks, warnings } = trainingRanks({ allocation: { athletics: 4 }, power: 4, held: { athletics: 2 } });
		expect(ranks).toEqual({ athletics: 2 });
		expect(warnings).toEqual(["pastCap"]);
	});

	it("spends no more than its Power Rating, in no more than 3 skills", () => {
		expect(trainingRanks({ allocation: { athletics: 2, drive: 2 }, power: 2, held: {} })).toMatchObject({ ranks: { athletics: 2 }, warnings: ["overPower"] });
		expect(trainingRanks({ allocation: { a: 1, b: 1, c: 1, d: 1 }, power: 8, held: {} })).toMatchObject({ spent: 3, warnings: ["tooManySkills"] });
	});
});

describe("Feat training (p283–284)", () => {
	it("offers its Caliber's feats", () => {
		expect(trainableFeat({ name: "Bandage", tree: "basicCombat" }, 1)).toBe(true);
		expect(trainableFeat({ name: "Bandage", tree: "basicCombat" }, 2)).toBe(false);
		expect(trainableFeat({ name: "Fire-Team Basics", tree: "basicCombat" }, 3)).toBe(true);
	});

	it("offers any Basic Skill feat at Caliber IV", () => {
		expect(trainableFeat({ name: "Techie", tree: "basicSkill" }, 4)).toBe(true);
		expect(trainableFeat({ name: "Techie", tree: "basicSkill" }, 5)).toBe(false);
	});
});

describe("Bag full of guns (Table 4.67)", () => {
	it("rolls by Caliber", () => {
		expect(BAG_ROLLS[1]).toBe("2d4+8");
		expect(BAG_ROLLS[5]).toBe("2d12");
	});

	it("gives the roll's weapon", () => {
		expect(bagWeapon(2).name).toBe("Barrett M82A1");
		expect(bagWeapon(9)).toEqual({ name: "Walther PPK", note: ".380 ACP" });
		expect(bagWeapon(24)).toMatchObject({ name: "Thompson M1928", anyCaliber: true });
	});
});

describe("Guided/indirect strikes (Table 4.68)", () => {
	it("offers the weapons at its Power Rating and below", () => {
		expect(strikePower(3)).toBe(3);
		const weapons = strikeWeapons(2);
		expect(weapons.every((weapon) => weapon.power <= 2)).toBe(true);
		expect(weapons.map((weapon) => weapon.name)).toContain("Raytheon Javelin missile");
	});

	it("limits an immediate strike to weapons a Caliber lower, which may miss", () => {
		expect(strikeWeapons(2, { immediate: true }).every((weapon) => weapon.power === 1)).toBe(true);
		expect(immediateStrike(4)).toEqual({ minutes: "3d10", attack: 4 });
	});
});

describe("Pardons (Table 4.69)", () => {
	it("covers crimes up to its Power Rating", () => {
		expect(pardonCovers(3)).toEqual(["minorInfraction", "infraction", "misdemeanor"]);
		expect(pardonCovers(10)).toHaveLength(10);
	});

	it("frees those in custody in 1d8 hours plus a fifth of its cost", () => {
		expect(pardonRelease(3)).toBe("1d8 + 1");
		expect(pardonRelease(40)).toBe("1d8 + 8");
	});
});
