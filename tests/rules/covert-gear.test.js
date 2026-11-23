import { describe, expect, it } from "vitest";
import {
	COVERT_KINDS, DART_POISON, DART_POISON_TEXT, POISON_PICK, SECURITY_DRONE, agentDeviceLimit, agentDevices, antidoteWorks, covertKind,
	dartPoisonOptions, dartPoisonUpgrades, deviceCatches, poisonOf, poisonStock, unmaskTask
} from "../../module/rules/covert-gear.js";
import { kindFromName, gearKindOf } from "../../module/rules/gear-kinds.js";

describe("covert gear by name (p285–290)", () => {
	it("knows the picks as the packs name them", () => {
		expect(covertKind("Security device")).toBe("securityDevice");
		expect(covertKind("Drone, security")).toBe("drone");
		expect(covertKind("Basic poison, knockout")).toBe("poison");
		expect(covertKind("Improved poison, truth serum")).toBe("poison");
		expect(covertKind("Cover identity")).toBe("coverIdentity");
		expect(covertKind("Poison Basics"), "a feat isn't a pick").toBeNull();
		// Bugs, which Bug Basics doubles and lengthens (p210, M71); a bug sweeper isn't one.
		expect(covertKind("Bug, audio (×4)")).toBe("bug");
		expect(covertKind("Bug, tracer (×4)")).toBe("bug");
		expect(covertKind("Bug sweeper, commercial")).toBeNull();
		// Disease Basics' sample (p210, M95).
		expect(covertKind("Disease sample, influenza")).toBe("diseaseSample");
		expect(COVERT_KINDS).toHaveLength(6);
	});

	it("names them as gear kinds too", () => {
		expect(kindFromName("Security device")).toBe("securityDevice");
		expect(kindFromName("Work group")).toBe("workGroup");
		expect(gearKindOf("", "Cover identity")).toMatchObject({ itemKind: "coverIdentity", pickKind: "coverIdentity", resourceKind: null });
	});
});

describe("an agent's Security Device (p285)", () => {
	it("may be any device with an XP multiplier up to half the Threat Level, rounded up", () => {
		expect(agentDevices(1).map((device) => device.key).sort()).toEqual(["doorHinge", "padlock"]);
		expect(agentDevices(3).every((device) => device.xp <= 2)).toBe(true);
		expect(agentDevices(20).length).toBeGreaterThan(agentDevices(10).length - 1);
		expect([1, 2, 3, 4, 7].map(agentDeviceLimit)).toEqual([1, 1, 2, 2, 4]);
		expect(agentDeviceLimit(0)).toBe(1);
	});

	it("catches everyone but the team, as the GC's catches only the team", () => {
		expect(deviceCatches("agents", false)).toBe(true);
		expect(deviceCatches("agents", true)).toBe(false);
		expect(deviceCatches("gc", true)).toBe(true);
		expect(deviceCatches("gc", false)).toBe(false);
	});
});

describe("the security drone (p285)", () => {
	it("is a Tier III standard NPC", () => {
		expect(SECURITY_DRONE).toEqual({ npc: "Security Drone", tier: 3 });
	});
});

describe("Poison (p290)", () => {
	it("reads its Table 4.70 row from the name", () => {
		expect(poisonOf("Basic poison, knockout")).toBe("basic.knockoutPoison");
		expect(poisonOf("Basic poison, dementia"), "not the disease").toBe("basic.dementiaPoison");
		expect(poisonOf("Improved poison, blister")).toBe("improved.blisterAgent");
		expect(poisonOf("Improved poison, truth serum")).toBe("improved.truthSerum");
	});

	it("gives 3 doses and 3 antidotes that cure that poison alone", () => {
		expect(POISON_PICK).toEqual({ doses: 3, antidotes: 3 });
		expect(poisonStock(null)).toEqual({ doses: 3, antidotes: 3 });
		expect(poisonStock({ doses: 1, antidotes: 0 })).toEqual({ doses: 1, antidotes: 0 });
		expect(antidoteWorks("basic.knockoutPoison", "basic.knockoutPoison")).toBe(true);
		expect(antidoteWorks("basic.knockoutPoison", "improved.knockoutPoison")).toBe(false);
	});
});

describe("unmasking a cover identity (p288)", () => {
	it("takes a Complex Task of as many Challenges as its Power Rating, at DC 10 + 5 × it", () => {
		expect(unmaskTask(4)).toEqual({ power: 4, challenges: 4, dc: 30 });
	});

	it("lowers the Power Rating by a dossier's", () => {
		expect(unmaskTask(4, 3)).toEqual({ power: 1, challenges: 1, dc: 15 });
		expect(unmaskTask(2, 5)).toEqual({ power: 0, challenges: 1, dc: 10 });
	});
});

describe("a dart gun's poison (p257, p265; M145)", () => {
	const entries = [
		{ uuid: "a", name: "Basic poison, knockout", caliber: 2 },
		{ uuid: "b", name: "Basic poison, fear", caliber: 1 },
		{ uuid: "c", name: "Improved poison, fear", caliber: 3 },
		{ uuid: "d", name: "Bag full of guns", caliber: 1 }
	];

	it("comes as 12 doses with no antidotes", () => {
		expect(DART_POISON).toMatchObject({ doses: 12, antidotes: 0 });
		expect(poisonStock({ doses: DART_POISON.doses, antidotes: DART_POISON.antidotes })).toEqual({ doses: 12, antidotes: 0 });
		expect(DART_POISON_TEXT.test("12 doses of any Caliber I poison")).toBe(true);
	});

	it("may be any Caliber I poison, or a Caliber II one for the gun's upgrade", () => {
		expect(dartPoisonOptions(entries)).toEqual([
			{ uuid: "b", name: "Basic poison, fear", caliber: 1, upgrade: false },
			{ uuid: "a", name: "Basic poison, knockout", caliber: 2, upgrade: true }
		]);
	});

	it("spends the gun's 1 upgrade only on a Caliber II poison", () => {
		expect(dartPoisonUpgrades(1)).toBe(0);
		expect(dartPoisonUpgrades(2)).toBe(1);
		expect(dartPoisonUpgrades(undefined)).toBe(0);
	});
});
