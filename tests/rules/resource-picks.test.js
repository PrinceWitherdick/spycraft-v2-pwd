import { describe, expect, it } from "vitest";
import {
	CIVILIANS, COMPANIONS, PHONE_TRACE, RECONNAISSANCE, SUPPORT_KINDS, WORK_GROUPS, civilianCount, companionTier, hospitalRate,
	skeletonCrew, smuggles, supportKind, supportVariant, traceArea, traceComputer, traceSeconds, trainedAnimalChoice, trainedAnimalXp,
	unmarkedCovers, workGroupResult
} from "../../module/rules/resource-picks.js";

describe("the resource picks by name (p283–285)", () => {
	it("knows them as the packs name them", () => {
		const names = {
			"Animal, trained": "trainedAnimal", "Body, corpse": "bodies", "Body double": "bodies", "Body, clone": "bodies",
			"Cell phone dump": "phoneDump", "Civilians, gaggle": "civilians", "Hospitalization, private": "hospitalization", Manhunt: "manhunt",
			"Medical assistance": "medicalAssistance", "Phone line trace": "phoneTrace", "Reconnaissance, keyhole": "reconnaissance",
			Smuggling: "smuggling", Translator: "translator", "Unmarked weapon (any other)": "unmarkedWeapon", "Work group": "workGroup",
			// M120: a Security pick's lodging (p285) and a Tradecraft pick's detention (p288).
			"Lodging, 3-star hotel/loft": "lodging", Detention: "detention"
		};
		for (const [name, kind] of Object.entries(names)) expect(supportKind(name), name).toBe(kind);
		expect(new Set(Object.values(names))).toEqual(new Set(SUPPORT_KINDS));
		expect(supportKind("Bodyguard"), "a body must be a body").toBeNull();
		expect(supportKind("Radio, base")).toBeNull();
	});

	it("reads which version a name is", () => {
		expect(supportVariant("civilians", "Civilians, swarm")).toBe("swarm");
		expect(supportVariant("reconnaissance", "Reconnaissance, narrow")).toBe("narrow");
		expect(supportVariant("bodies", "Body double")).toBe("double");
		expect(supportVariant("bodies", "Body, clone")).toBe("clone");
		expect(supportVariant("bodies", "Body, corpse")).toBe("corpse");
		expect(supportVariant("hospitalization", "Hospitalization, public")).toBe("public");
		expect(supportVariant("unmarkedWeapon", "Unmarked weapon (melee, handgun, hurled)")).toBe("short");
		expect(supportVariant("unmarkedWeapon", "Unmarked weapon (rifle, shotgun, SMG)")).toBe("long");
		expect(supportVariant("unmarkedWeapon", "Unmarked weapon (any other)")).toBe("other");
	});
});

describe("the people a pick sends (p283–285)", () => {
	it("sends each sample at the Tier the pick sets", () => {
		expect(COMPANIONS.translator).toMatchObject({ npc: "Academic", tier: 1, lasts: "scene", leavesHurt: true });
		expect(COMPANIONS.civilians).toMatchObject({ tier: 1, lasts: "scene" });
		expect(COMPANIONS.bodies).toMatchObject({ npc: "Bystander", tier: 2 });
		expect(companionTier("manhunt", { caliber: 4 }), "the detective at the Caliber").toBe(4);
		expect(companionTier("medicalAssistance", { caliber: 3, power: 2 }), "the doctor at the Power Rating").toBe(2);
		expect(companionTier("medicalAssistance", { caliber: 9, power: 9 }), "Tiers stop at V").toBe(5);
		expect(companionTier("translator", { caliber: 5 })).toBe(1);
		expect(COMPANIONS.medicalAssistance.lasts).toBe("day");
	});

	it("counts a gaggle by fives and a swarm by tens", () => {
		expect(CIVILIANS.gaggle.dice).toBe("4d6");
		expect(civilianCount("gaggle", 14)).toBe(70);
		expect(civilianCount("swarm", 14)).toBe(140);
	});

	it("brings a trained animal worth up to 10 XP a point of Power Rating", () => {
		expect(trainedAnimalXp(4)).toBe(40);
		expect(trainedAnimalChoice({ xp: 40, trained: 0 }, 4)).toEqual({ allowed: true, needsTraining: true });
		expect(trainedAnimalChoice({ xp: 46, trained: 1 }, 4)).toEqual({ allowed: false, needsTraining: false });
	});

	it("sends civilians and a translator away once one goes down, fails a Morale check or is critically injured", () => {
		expect(COMPANIONS.civilians.leavesHurt).toBe(true);
		expect(COMPANIONS.translator.leavesHurt).toBe(true);
		expect(COMPANIONS.medicalAssistance.leavesHurt).toBe(false);
	});
});

describe("Hospitalization (p284, p335)", () => {
	it("heals at least at double the natural rate, keeping a better Treatment rate", () => {
		expect(hospitalRate(1, true)).toBe(2);
		expect(hospitalRate(3, true)).toBe(3);
		expect(hospitalRate(1, false)).toBe(1);
	});
});

describe("Work Group (p285)", () => {
	it("delivers the result of a check taken 20 with 5 a point of Power Rating, in twice the time", () => {
		expect(workGroupResult(4)).toEqual({ bonus: 20, result: 40, timeScale: 2 });
		expect(WORK_GROUPS.repairShop.skills).toEqual(["electronics", "mechanics"]);
		expect(WORK_GROUPS.workshop).toEqual({ skills: ["science"], focus: "Fabrication" });
	});
});

describe("Smuggling (p285)", () => {
	it("takes an item of the pick's Caliber or less, a Restricted one counting a Caliber higher", () => {
		expect(smuggles({ caliber: 3, bought: false, itemCaliber: 3, restricted: false }).allowed).toBe(true);
		expect(smuggles({ caliber: 3, bought: false, itemCaliber: 3, restricted: true })).toEqual({ allowed: false, counts: 4, limit: 3 });
		expect(smuggles({ caliber: 5, bought: false, itemCaliber: 5, restricted: true }).allowed, "Restricted Caliber V needs standing").toBe(false);
		expect(smuggles({ caliber: 5, bought: true, itemCaliber: 5, restricted: true }).allowed).toBe(true);
	});
});

describe("Reconnaissance and Phone Line Trace (p284)", () => {
	it("studies photographs at their penalty", () => {
		expect(RECONNAISSANCE.broad.penalty).toBe(-6);
		expect(RECONNAISSANCE.narrow.penalty).toBe(-3);
		expect(RECONNAISSANCE.keyhole.penalty).toBe(0);
	});

	it("traces in up to 7 checks at DC 20, each holding the line open a time by Caliber", () => {
		expect(PHONE_TRACE.dc).toBe(20);
		expect([traceSeconds(3), traceSeconds(4), traceSeconds(5)]).toEqual([60, 30, 6]);
		expect([traceArea(0), traceArea(1), traceArea(3), traceArea(7), traceArea(9)]).toEqual([null, "continent", "city", "phone", "phone"]);
		expect(traceComputer(4, 4)).toBe(true);
		expect(traceComputer(3, 4)).toBe(false);
	});
});

describe("Unmarked Weapon (p285)", () => {
	it("covers the weapons its pick names", () => {
		expect(unmarkedCovers("short", "servicePistol")).toBe(true);
		expect(unmarkedCovers("short", "hurled")).toBe(true);
		expect(unmarkedCovers("short", "assaultRifle")).toBe(false);
		expect(unmarkedCovers("long", "assaultRifle")).toBe(true);
		expect(unmarkedCovers("long", "lightSmg")).toBe(true);
		expect(unmarkedCovers("other", "lightSmg")).toBe(false);
	});
});

describe("skeleton crews (p291)", () => {
	it("crews a Possession with its first Occupancy less 1, and mission gear with it less the team", () => {
		expect(skeletonCrew({ occupancy: 5, source: "possession" })).toBe(4);
		expect(skeletonCrew({ occupancy: 5, source: "mission", team: 3 })).toBe(2);
		expect(skeletonCrew({ occupancy: 2, source: "mission", team: 4 })).toBe(0);
		expect(skeletonCrew({ occupancy: 1, source: "lifestyle" })).toBe(0);
	});
});
