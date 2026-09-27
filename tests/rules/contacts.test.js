import { describe, expect, it } from "vitest";
import {
	APPROACH,
	consultantBonus,
	contactAllowance,
	contactCheck,
	contactGrade,
	contactOutcome,
	legacyContact,
	missionCondition,
	originContactsHeld,
	peopleWarnings,
	responseMinutes,
	SPECIALIST_LEVELS
} from "../../module/rules/contacts.js";

describe("origin contacts (p20)", () => {
	it("counts a merged contact once for each acquaintance-grade contact in it", () => {
		expect(originContactsHeld([
			{ source: "origin", base: "associate" },
			{ source: "origin", base: "acquaintance" },
			{ source: "networking", base: "acquaintance" }
		])).toBe(3);
		expect(originContactsHeld()).toBe(0);
	});
});

describe("contact grades (p146, p460)", () => {
	it("adds improvements to the grade a contact entered play at, up to partner", () => {
		expect(contactGrade({ base: "acquaintance" })).toBe("acquaintance");
		expect(contactGrade({ base: "acquaintance", improvements: 2 })).toBe("confederate");
		expect(contactGrade({ base: "associate", improvements: 3 })).toBe("partner");
	});

	it("raises a Talent's or Specialty's contact at Career Levels 6, 12 and 18", () => {
		const origin = { base: "acquaintance", source: "origin" };
		expect(contactGrade(origin, 5)).toBe("acquaintance");
		expect(contactGrade(origin, 6)).toBe("associate");
		expect(contactGrade(origin, 18)).toBe("partner");
		expect(contactGrade({ base: "acquaintance", source: "networking" }, 18)).toBe("acquaintance");
	});

	it("gives 1 contact at Level 1 and 1 per 4 Networking ranks, spent on contacts and improvements", () => {
		expect(contactAllowance({ careerLevel: 0, networkingRanks: 0, contacts: [] }).allowed).toBe(0);
		expect(contactAllowance({ careerLevel: 1, networkingRanks: 8, contacts: [] }).allowed).toBe(3);
		const contacts = [{ source: "networking", improvements: 1 }, { source: "origin", improvements: 1 }, { source: "feat" }];
		expect(contactAllowance({ careerLevel: 4, networkingRanks: 4, contacts })).toEqual({ allowed: 2, spent: 3, over: true });
	});

	it("allows 1 consultant or specialist per grade, none above the contact's", () => {
		expect(peopleWarnings("acquaintance", [{ grade: "acquaintance" }])).toEqual({ tooMany: false, tooHigh: 0 });
		expect(peopleWarnings("acquaintance", [{ grade: "acquaintance" }, { grade: "acquaintance" }]).tooMany).toBe(true);
		expect(peopleWarnings("associate", [{ grade: "confederate" }]).tooHigh).toBe(1);
	});
});

describe("the Contact check (Table 2.35, p146)", () => {
	it("reads the grade's DC, error range and times", () => {
		expect(APPROACH.acquaintance).toEqual({ summon: 3600, dc: 30, error: 3, response: 4 });
		expect(contactCheck({ grade: "partner", threatLevel: 5, careerLevel: 5 })).toMatchObject({
			dc: 15, error: 1, errorIncrease: 0, summonSeconds: 60, responseDice: 1, responseFactor: 1
		});
	});

	it("compares the mission's Threat Level with the caller's level", () => {
		expect(missionCondition(3, 5)).toBe("lower");
		expect(missionCondition(7, 5)).toBe("higher");
		const lower = contactCheck({ grade: "confederate", threatLevel: 3, careerLevel: 5 });
		expect(lower).toMatchObject({ dc: 15, error: 1, summonSeconds: 300, responseFactor: 0.5 });
		const higher = contactCheck({ grade: "acquaintance", threatLevel: 9, careerLevel: 5 });
		expect(higher).toMatchObject({ dc: 35, error: 5, summonSeconds: 7200, responseFactor: 2 });
	});

	it("keeps the error range at 1 or more after the mission's conditions", () => {
		expect(contactCheck({ grade: "partner", threatLevel: 1, careerLevel: 5 }).error).toBe(1);
	});

	it("adds +5 DC and +1 error range per error this mission", () => {
		expect(contactCheck({ grade: "associate", threatLevel: 5, careerLevel: 5, dodging: 2 })).toMatchObject({ dc: 35, error: 5 });
	});

	it("halves a feat's contact's time and narrows its error range by 2, to 0 at least", () => {
		const favored = contactCheck({ grade: "associate", threatLevel: 5, careerLevel: 5, favored: true });
		expect(favored).toMatchObject({ error: 1, errorIncrease: 0, summonSeconds: 900 });
		expect(contactCheck({ grade: "partner", threatLevel: 5, careerLevel: 5, favored: true }).error).toBe(0);
	});

	it("cuts the response time on a threat or critical success, with floors", () => {
		expect(responseMinutes(10, 1)).toBe(600);
		expect(responseMinutes(10, 1, "threat")).toBe(300);
		expect(responseMinutes(10, 1, "critical")).toBe(150);
		expect(responseMinutes(1, 0.5, "threat")).toBe(15);
		expect(responseMinutes(1, 0.5, "critical")).toBe(7);
		expect(responseMinutes(0, 1, "critical")).toBe(5);
	});

	it("settles what a result does to the contact", () => {
		expect(contactOutcome({ success: true })).toEqual({ summoned: true, unavailable: "", dodge: 0 });
		expect(contactOutcome({ success: false })).toEqual({ summoned: false, unavailable: "scene", dodge: 0 });
		expect(contactOutcome({ success: false, error: true })).toEqual({ summoned: false, unavailable: "scene", dodge: 1 });
		expect(contactOutcome({ success: false, error: true, criticalFailure: true }).unavailable).toBe("mission");
	});
});

describe("consultants and specialists (p460–461)", () => {
	it("gives a consultant the Threat Level + 8/12/16/20", () => {
		expect(consultantBonus("acquaintance", 4)).toBe(12);
		expect(consultantBonus("partner", 4)).toBe(24);
	});

	it("limits a specialist's ability by class level", () => {
		expect(SPECIALIST_LEVELS.acquaintance).toEqual({ base: 6, expert: 2 });
		expect(SPECIALIST_LEVELS.partner).toEqual({ base: 12, expert: 8 });
	});

	it("turns a Dossier row from before into a contact item", () => {
		expect(legacyContact({ name: "Fence", acquaintance: "Appraiser", associate: "", confederate: "Forger", partner: "" })).toEqual({
			name: "Fence",
			system: {
				base: "acquaintance",
				improvements: 2,
				gainedFrom: "networking",
				people: [{ kind: "", grade: "acquaintance", name: "Appraiser" }, { kind: "", grade: "confederate", name: "Forger" }]
			}
		});
		expect(legacyContact({}).system.improvements).toBe(0);
	});
});
