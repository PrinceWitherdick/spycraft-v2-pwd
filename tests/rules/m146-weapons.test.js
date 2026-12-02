/**
 * M146, group A: ammunition and weapon handling. Hot-loaded rounds' error range (p319), the tactical holster's −4
 * (p319), the twin-magazine shotgun and the revolving grenade launchers (p312, p316), the boomerang (p307) and the
 * day/night sight (p318). Page numbers are PDF pages.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import {
	CYLINDER_TURN, HOT_LOAD_ERROR, ammoState, ammoTubes, cylinderRounds, cylinderRuns, loadCylinder, loadDamage, loadError, magazineSwitchTime, reload,
	turnCylinder
} from "../../module/rules/ammo.js";
import { parseAmmo } from "../../module/rules/gear-codes.js";
import { heldGear, upgradeEffects } from "../../module/rules/gear-rules.js";
import { ruleEffects, rollModifiers, sourceRules } from "../../module/rules/feat-rules.js";
import { afterBoomerang, boomerangBack, boomerangReturns, caughtBoomerang } from "../../module/rules/weapon-handling.js";
import { weaponQuirks } from "../../module/rules/weapon-quirks.js";
import { weaponHandling } from "../../module/rules/field-gear.js";

const pack = (dir, file) => JSON.parse(fs.readFileSync(`packs/src/${dir}/${file}.json`, "utf8"));
const rulesOf = (dir, file) => pack(dir, file).system.rules ?? [];
const notesOf = (dir, file) => rulesOf(dir, file).filter((rule) => rule.kind === "note").map((rule) => rule.text);
const quirksOf = (file) => weaponQuirks(upgradeEffects([], { own: rulesOf("weapons", file) }));

describe("hot-loaded ammunition's error range (p319, Table 4.81 p318)", () => {
	it("widens the error range by 1, and only for a cartridge the table lists", () => {
		expect(HOT_LOAD_ERROR).toBe(1);
		expect(loadError("hot")).toBe(1);
		expect(loadError("hot", { allowed: true })).toBe(1);
		// A cartridge Table 4.81 doesn't list can't be hot-loaded, so it fires as standard (p318 *).
		expect(loadError("hot", loadDamage("hot", null))).toBe(0);
		expect(loadError("hot", loadDamage("hot", "9mmP"))).toBe(1);
		expect(loadError("subsonic")).toBe(0);
		expect(loadError("")).toBe(0);
	});
});

describe("the tactical holster's strap (p319)", () => {
	const pistol = { id: "gun", type: "weapon", name: "Pistol", rules: [], carried: true, category: "servicePistol", ready: "stowed" };
	const holster = { id: "hol", type: "upgrade", name: "Holster, tactical", rules: rulesOf("upgrades", "holster-tactical"), carried: true, installedIn: "gun" };
	const against = (weapon, context) => rollModifiers(sourceRules(heldGear([weapon, holster])), "against", context).modifiers;

	it("turns the note's −4 into an `against` modifier on lifting the weapon, the note keeping the half action", () => {
		expect(rulesOf("upgrades", "holster-tactical")).toContainEqual(expect.objectContaining({
			id: "strap", kind: "modifier", roll: "against", value: -4, holstered: true, when: { check: ["sleightOfHand.concealAction"] }
		}));
		expect(notesOf("upgrades", "holster-tactical")).toEqual(["Tactical holster: readying from it takes 1 half action."]);
	});

	it("gives −4 to a Conceal Action check against the wearer while the weapon is in it", () => {
		const lift = { skill: "sleightOfHand", check: "concealAction" };
		expect(against(pistol, lift).map((modifier) => modifier.value)).toEqual([-4]);
		expect(against(pistol, { skill: "sleightOfHand", check: "stashItemPerson" })).toEqual([]);
		expect(against(pistol, { skill: "notice", check: "noticeItem" })).toEqual([]);
	});

	it("gives nothing once the weapon is drawn or dropped", () => {
		const lift = { skill: "sleightOfHand", check: "concealAction" };
		expect(against({ ...pistol, ready: "drawn" }, lift)).toEqual([]);
		expect(against({ ...pistol, ready: "dropped" }, lift)).toEqual([]);
	});
});

describe("the twin-magazine shotgun (p312)", () => {
	it("is marked by its own rules, the note gone", () => {
		for (const file of ["truvelo-neostead-12-gauge-shot-cal3", "truvelo-neostead-12-gauge-slug-cal3"]) {
			expect(quirksOf(file).twin, file).toBe(true);
			expect(notesOf("weapons", file), file).toEqual([]);
		}
		expect(quirksOf("franchi-spas-12-12-gauge-shot-cal3").twin).toBe(false);
	});

	it("holds two magazines of 6 from its 6+6S40 code", () => {
		const [option] = parseAmmo("6+6S40");
		expect(ammoTubes(option)).toEqual([6, 6]);
		expect(ammoTubes(parseAmmo("30M5")[0])).toEqual([30]);
		expect(ammoTubes(null)).toEqual([]);
		const first = ammoState({ ...option, shots: ammoTubes(option)[0] }, { shots: null });
		expect(first).toMatchObject({ capacity: 6, loaded: 6, reloads: 40, feed: "supply" });
	});

	it("switches magazines as a free action with the proficiency, a half action without", () => {
		expect(magazineSwitchTime(true)).toBe("free");
		expect(magazineSwitchTime(false)).toBe("half");
	});
});

describe("the revolving grenade launchers (p316)", () => {
	it("are marked by their own rules, the notes gone", () => {
		for (const file of ["hawk-mm-1-40mm-cal4", "milkor-mgl-mk-1-40mm-cal4"]) {
			expect(quirksOf(file).cylinder, file).toBe(true);
			expect(notesOf("weapons", file), file).toEqual([]);
		}
		expect(CYLINDER_TURN).toBe("half");
	});

	it("keeps the rounds left as the last of the order loaded, the uncovered ones the weapon's loaded kind", () => {
		expect(cylinderRounds([], 6, "")).toEqual(["", "", "", "", "", ""]);
		expect(cylinderRounds(["he", "he", "smoke"], 2)).toEqual(["he", "smoke"]);
		expect(cylinderRounds(["he", "smoke"], 4, "he")).toEqual(["he", "he", "he", "smoke"]);
		expect(cylinderRounds(["he"], 0)).toEqual([]);
	});

	it("loads another kind behind the rounds in it, without emptying it", () => {
		const rounds = cylinderRounds([], 2, "he");
		expect(loadCylinder(rounds, "smoke", 3)).toEqual(["he", "he", "smoke", "smoke", "smoke"]);
		// The Reload tops a single-fed weapon up by 3 from the stockpile chosen (p361).
		expect(reload({ feed: "supply", capacity: 6, loaded: 2, from: { reloads: 12, partials: [] } })).toMatchObject({ loaded: 5, from: { reloads: 9 } });
	});

	it("turns so a round of another kind fires next, the rest keeping their order", () => {
		const rounds = ["he", "he", "smoke", "gas"];
		expect(turnCylinder(rounds, "smoke")).toEqual(["smoke", "gas", "he", "he"]);
		expect(turnCylinder(rounds, "he")).toBeNull();
		expect(turnCylinder(rounds, "flare")).toBeNull();
		expect(cylinderRuns(rounds)).toEqual([{ id: "he", count: 2 }, { id: "smoke", count: 1 }, { id: "gas", count: 1 }]);
	});
});

describe("the boomerang (p307)", () => {
	it("is marked by its own rules, the note gone", () => {
		for (const file of ["boomerang-cal1", "boomerang-hunting-cal1"]) {
			expect(quirksOf(file).returns, file).toBe(true);
			expect(notesOf("weapons", file), file).toEqual([]);
		}
	});

	it("comes back on a miss that isn't an error", () => {
		expect(boomerangReturns({ success: false, error: false })).toBe(true);
		expect(boomerangReturns({ success: false, error: true })).toBe(false);
		expect(boomerangReturns({ success: true, error: false })).toBe(false);
		expect(boomerangReturns({ success: null, error: false })).toBe(false);
	});

	it("is back in the thrower's square only at the end of the round it was thrown in (p307)", () => {
		const thrown = { combat: "c1", round: 2 };
		expect(boomerangBack(thrown, { combat: "c1", round: 2 }), "still in the air this round").toBe(false);
		expect(boomerangBack(thrown, { combat: "c1", round: 3 })).toBe(true);
		// The fight over or gone, or thrown outside one: back at once.
		expect(boomerangBack(thrown, null)).toBe(true);
		expect(boomerangBack(thrown, { combat: "c2", round: 1 })).toBe(true);
		expect(boomerangBack({}, { combat: "c1", round: 2 })).toBe(true);
	});

	it("leaves the hand once thrown, and a catch puts it back", () => {
		expect(afterBoomerang({ name: "Boomerang", quantity: 1 })).toEqual({ ready: "dropped" });
		expect(afterBoomerang({ name: "Boomerang (×3)", quantity: 3 })).toEqual({ quantity: 2, name: "Boomerang (×2)" });
		expect(caughtBoomerang({ name: "Boomerang", quantity: 1, ready: "dropped" })).toEqual({ ready: "drawn" });
		expect(caughtBoomerang({ name: "Boomerang (×2)", quantity: 2, ready: "drawn" })).toEqual({ quantity: 3, name: "Boomerang (×3)" });
	});
});

describe("the day/night sight (p318, p319)", () => {
	const files = ["sight-day-night-1-5x-4x", "sight-day-night-4-1x-8x", "sight-day-night-8-1x-16x"];
	const sight = (file) => ({ name: "Sight", rules: rulesOf("upgrades", file) });

	it("switches between eyepieces in 2 half actions, the swap note gone", () => {
		for (const file of files) {
			const quirks = weaponQuirks(upgradeEffects([sight(file)]));
			expect(quirks.switchTo, file).toBe("night");
			expect(quirks.switchHalves, file).toBe(2);
			expect(notesOf("upgrades", file).some((text) => /swapping/i.test(text)), file).toBe(false);
		}
		expect(weaponQuirks(upgradeEffects([{ name: "Retractable", rules: rulesOf("upgrades", "retractable") }])).switchHalves).toBe(1);
	});

	it("sees in the dark only with the night eyepiece fitted", () => {
		const day = weaponHandling(upgradeEffects([sight("sight-day-night-1-5x-4x")], { context: { switched: false } }));
		const night = weaponHandling(upgradeEffects([sight("sight-day-night-1-5x-4x")], { context: { switched: true } }));
		expect(day.sights).toEqual([]);
		expect(night.sights).toEqual(["nightVision"]);
	});

	it("magnifies by day in any light, and by night only while night vision works (faint light or darker)", () => {
		const weapon = { id: "rifle", type: "weapon", name: "Rifle", rules: [], carried: true, category: "assaultRifle", ready: "drawn" };
		const upgrade = { id: "s", type: "upgrade", name: "Sight", rules: rulesOf("upgrades", "sight-day-night-4-1x-8x"), carried: true, installedIn: "rifle" };
		const rules = sourceRules(heldGear([weapon, upgrade]));
		const ignored = (switched, light) => ruleEffects(rules, "attack", { weapon: { id: "rifle", switched }, aimed: true, light }).effects.ignoredIncrements;
		expect(ignored(false, "bright")).toEqual([2, 4]);
		expect(ignored(false, "faint")).toEqual([2, 4]);
		expect(ignored(true, "faint")).toEqual([2, 4]);
		expect(ignored(true, "none")).toEqual([2, 4]);
		expect(ignored(true, "dim")).toBeUndefined();
		expect(ignored(true, "bright")).toBeUndefined();
	});

	it("a plain night vision sight magnifies only while it works, the Javelin's built-in one too (p319; M198)", () => {
		const weapon = { id: "rifle", type: "weapon", name: "Rifle", rules: [], carried: true, category: "assaultRifle", ready: "drawn" };
		const ignoredBy = (items, light) => ruleEffects(sourceRules(heldGear(items)), "attack", { weapon: { id: "rifle" }, aimed: true, light }).effects.ignoredIncrements;
		for (const [file, increments] of [["1-5x-4x", [2]], ["4-1x-8x", [2, 4]], ["8-1x-16x", [3, 5, 7]]]) {
			const upgrade = { id: "s", type: "upgrade", name: "Sight", rules: rulesOf("upgrades", `sight-night-vision-${file}`), carried: true, installedIn: "rifle" };
			for (const light of ["none", "faint"]) expect(ignoredBy([weapon, upgrade], light), `${file} ${light}`).toEqual(increments);
			for (const light of ["dim", "moderate", "bright"]) expect(ignoredBy([weapon, upgrade], light), `${file} ${light}`).toBeUndefined();
		}
		const javelin = [{ ...weapon, rules: rulesOf("weapons", "raytheon-javelin-cal5") }];
		expect(ignoredBy(javelin, "bright"), "its telescopic sight").toEqual([2]);
		expect(ignoredBy(javelin, "faint")).toEqual(expect.arrayContaining([3, 5, 7]));
	});
});
