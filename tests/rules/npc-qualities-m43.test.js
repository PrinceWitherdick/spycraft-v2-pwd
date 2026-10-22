import { describe, expect, it } from "vitest";
import {
	ALTERNATE_IDENTITY, augmentedNames, burrowThrough, burrowing, extendedTraining, isAugmentedItem, landMode, qualityEffects, qualityXp
} from "../../module/rules/npc-qualities.js";
import { deriveNpc } from "../../module/rules/npc.js";
import { heldGear } from "../../module/rules/gear-rules.js";
import { PROFICIENCIES } from "../../module/config.js";
import { parseStatBlock } from "../../module/rules/stat-block.js";

// A hand-made mole and courier, not the book's samples.
const MOLE = {
	category: "animal", threatLevel: 4,
	grades: { initiative: 2, attack: 2, defense: 2, resilience: 3, damageSave: 2, vitality: 1, competence: 1, wealth: 0 },
	attributes: { str: 9 }, qualities: [{ key: "burrow", rank: 1 }]
};
const COURIER = {
	category: "standard", threatLevel: 4,
	grades: { initiative: 3, attack: 2, defense: 3, resilience: 3, damageSave: 3, vitality: 1, competence: 5, wealth: 2 },
	qualities: [{ key: "nonCombatant", rank: 1 }, { key: "extendedTraining", rank: 2, choice: "Handgun, Standard Ground Vehicles" }]
};

describe("burrow (p448)", () => {
	it("tunnels through a Damage save up to half the animal's Strength, rounded up", () => {
		expect(burrowing(9)).toEqual({ through: 5, sealedUpTo: 6 });
		expect(burrowThrough(9, 5)).toEqual({ passes: true, sealed: true });
		expect(burrowThrough(9, 6)).toEqual({ passes: false, sealed: false });
	});

	it("seals behind it up to +6, so nothing without the quality follows", () => {
		expect(burrowThrough(20, 6).sealed).toBe(true);
		expect(burrowThrough(20, 8)).toEqual({ passes: true, sealed: false });
	});

	it("comes through on the animal's numbers", () => {
		expect(deriveNpc(MOLE).burrow).toEqual({ through: 5, sealedUpTo: 6 });
		expect(deriveNpc({ ...MOLE, qualities: [] }).burrow).toBeNull();
	});
});

describe("extended training (p449)", () => {
	it("splits its choices into weapon proficiencies and Drive focuses", () => {
		expect(extendedTraining([{ key: "extendedTraining", choice: "Explosives, Hurled, Motor-Powered Water Vehicles, Rotor-Wing Air Vehicles" }]))
			.toEqual({ proficiencies: ["explosives", "hurled"], focuses: ["Motor-Powered Water Vehicles", "Rotor-Wing Air Vehicles"] });
		expect(extendedTraining([{ key: "fleet", choice: "Rifle" }])).toEqual({ proficiencies: [], focuses: [] });
	});

	it("gives a non-combatant its proficiency, and Drive its focus", () => {
		const courier = deriveNpc(COURIER);
		expect(courier.extraProficiencies).toEqual(["handgun"]);
		expect(courier.skills.drive.focuses.has("Standard Ground Vehicles")).toBe(true);
		expect(courier.skills.drive.untrained, "a focus makes Drive trained").toBe(false);
		expect(deriveNpc({ ...COURIER, qualities: [] }).skills.drive.untrained).toBe(true);
	});

	it("derives the weapon proficiencies its attacks and weapon qualities go by (p449–450)", () => {
		expect(deriveNpc(COURIER).proficiencies, "a non-combatant: its fists and extended training's").toEqual(["unarmed", "handgun"]);
		expect(deriveNpc({ ...COURIER, qualities: [] }).proficiencies, "an NPC that fights has every one").toEqual(PROFICIENCIES);
		const pistol = { id: "p1", type: "weapon", name: "Pistol", category: "servicePistol", proficiency: "handgun", qualityList: [{ code: "TRP", param: "2" }] };
		const trip = (proficiencies) => heldGear([pistol], { proficiencies }).flatMap((source) => source.rules).some((rule) => rule.quality === "TRP");
		expect(trip(deriveNpc(COURIER).proficiencies), "extended training brings the weapon's quality rules").toBe(true);
		expect(trip(["unarmed"])).toBe(false);
	});
});

describe("augmented (p448)", () => {
	it("names the items it fits", () => {
		const entries = [{ key: "augmented", rank: 3, choice: "Retractable claws" }, { key: "augmented", rank: 2, choice: "" }];
		expect(augmentedNames(entries)).toEqual(["Retractable claws"]);
		expect(isAugmentedItem(entries, { name: "Retractable claws" })).toBe(true);
		expect(isAugmentedItem(entries, { name: "Knife" })).toBe(false);
		expect(isAugmentedItem(entries, { name: "Knife", fitted: true }), "an item marked fitted").toBe(true);
		expect(isAugmentedItem([], { name: "Knife", fitted: true }), "only with the quality").toBe(false);
	});
});

describe("alternate identity (p448)", () => {
	it("adds 10 to the DC of checks to see through it, while in it", () => {
		const sleeper = { ...COURIER, qualities: [{ key: "alternateIdentity", rank: 1 }] };
		expect(ALTERNATE_IDENTITY).toEqual({ dc: 10, swapRounds: 2 });
		expect(deriveNpc({ ...sleeper, alternateForm: true }).seeThroughDc).toBe(10);
		expect(deriveNpc(sleeper).seeThroughDc).toBe(0);
	});
});

describe("fleet and sluggish on foot (p449, p452)", () => {
	it("count on-foot entries toward Speed, at the limited XP", () => {
		expect(landMode("")).toBe(true);
		expect(landMode("on foot")).toBe(true);
		expect(landMode("when swimming")).toBe(false);
		expect(qualityEffects([{ key: "sluggish", rank: 2, choice: "on foot" }]).speed).toBe(10);
		expect(qualityEffects([{ key: "fleet", rank: 3, choice: "when swimming" }]).speed).toBe(30);
		expect(qualityXp({ key: "sluggish", rank: 2, choice: "on foot" })).toBe(-2);
	});
});

describe("the stat block parser's M43 readings (p285, p458)", () => {
	it("reads a heading with no XP reward, and Competence printed as a dash", () => {
		const drone = parseStatBlock("Drone (Standard NPC): Init III; Atk IV; Def III; Resilience II; Damage Save: V; Competence: —; Skills: None; Wealth: None; Weapons: 1 × Caliber II; Gear: None; Vehicle: None; Qualities: construct.");
		expect(drone).toMatchObject({ name: "Drone", category: "standard", xp: null, unknown: [] });
		expect(drone.grades.competence).toBe(1);
	});

	it("reads an animal's heading, and its movement modes", () => {
		const bat = parseStatBlock("Bat (Animal — 15 XP): Init III; Atk I; Def II; Resilience IV; Damage Save: I; Skills: Notice IV; Qualities: flight (40 ft.), sluggish (–20 ft. on foot), fleet (+30 ft. when swimming), Achilles heal (heat).");
		expect(bat).toMatchObject({ name: "Bat", category: "animal", xp: 15, unknown: [] });
		expect(bat.qualities).toEqual(expect.arrayContaining([
			{ key: "sluggish", rank: 2, choice: "on foot" },
			{ key: "fleet", rank: 3, choice: "when swimming" },
			{ key: "achillesHeel", rank: 1, choice: "heat" }
		]));
	});
});
