import { describe, expect, it } from "vitest";
import { combatProfile } from "../../module/rules/character.js";
import { resolveRound } from "../../module/rules/conflicts.js";
import { upgradeEffects } from "../../module/rules/gear-rules.js";
import { planSpecialHit } from "../../module/rules/hits.js";
import { lightFor } from "../../module/rules/map-reading.js";
import {
	FLARE,
	GRAPPLE_GUN,
	acidApplication,
	armorConcealment,
	assemblyProgress,
	bestLight,
	braceCost,
	bruiseSpared,
	fieldGearKind,
	flareShot,
	flightSuitTieBonus,
	lightThrough,
	liquidSkinHealing,
	medicalKind,
	needsMount,
	readyCost,
	readyCountChange,
	reelActions,
	spottable,
	upgradedNoticeDc,
	swimLoad,
	swimWeight,
	weaponHandling
} from "../../module/rules/field-gear.js";

describe("readying a weapon from a holster, sheath, sling or case (p318–321)", () => {
	it("reads the upgrades' rules into the weapon's handling", () => {
		const effects = upgradeEffects([
			{ name: "Holster, holdout", rules: [{ kind: "effect", key: "readyTime", value: 2 }] },
			{ name: "Holster, concealed", rules: [{ kind: "effect", key: "readyCount", value: -2 }] },
			{ name: "Custom grip", rules: [{ kind: "effect", key: "firstReadyCount", value: 2 }] },
			{ name: "Sight, thermal", rules: [{ kind: "effect", key: "sights", value: ["thermal"] }] },
			{ name: "Bipod", rules: [{ kind: "effect", key: "bipodBrace", value: true }] }
		]);
		expect(weaponHandling(effects)).toEqual({
			readyTime: "full", readyCount: -2, firstReadyCount: 2, sights: ["thermal"], bipod: true, tripod: false, assembly: 0, mountOnly: false
		});
		expect(weaponHandling({})).toEqual({
			readyTime: null, readyCount: 0, firstReadyCount: 0, sights: [], bipod: false, tripod: false, assembly: 0, mountOnly: false
		});
	});

	it("takes a full action from a holdout holster or case, never free beside a move", () => {
		expect(readyCost({ readyTime: "full", moving: true, incidentalUsed: false })).toBe("full");
		expect(readyCost({ readyTime: "half", moving: true, incidentalUsed: false })).toBe("free");
		expect(readyCost({ readyTime: null, moving: true, incidentalUsed: true })).toBe("half");
		expect(readyCost({ moving: false, incidentalUsed: false })).toBe("half");
	});

	it("changes the Initiative Count each time, or the first time each combat", () => {
		// A concealed holster's −2 each time; a tactical sling's +4 the first time only.
		expect(readyCountChange({ readyCount: -2, firstReadyCount: 0 }, true)).toBe(-2);
		expect(readyCountChange({ readyCount: -2, firstReadyCount: 0 }, false)).toBe(-2);
		expect(readyCountChange({ readyCount: 0, firstReadyCount: 4 }, true)).toBe(4);
		expect(readyCountChange({ readyCount: 0, firstReadyCount: 4 }, false)).toBe(0);
		expect(readyCountChange(null, true)).toBe(0);
	});
});

describe("seeing in the dark (p319, p321, p450)", () => {
	it("leaves each light level as each sight sees it", () => {
		expect(lightThrough("faint", "lowLight")).toBe("moderate");
		expect(lightThrough("none", "lowLight")).toBe("none");
		// Night vision amplifies faint light, shuts down in twilight, and has nothing to work with in pitch black.
		expect(lightThrough("faint", "nightVision")).toBe("moderate");
		expect(lightThrough("dim", "nightVision")).toBe("dim");
		expect(lightThrough("none", "nightVision")).toBe("none");
		// Thermal sees warm things in any dark, cold ones not at all better.
		expect(lightThrough("none", "thermal")).toBe("moderate");
		expect(lightThrough("none", "thermal", { warm: false })).toBe("none");
		// Bright light stays bright, with its bonus.
		expect(lightThrough("bright", "thermal")).toBe("bright");
	});

	it("takes the best of a character's sights", () => {
		expect(bestLight("dim", ["nightVision", "lowLight"])).toBe("moderate");
		expect(bestLight("none", [])).toBe("none");
		expect(lightFor(bestLight("faint", ["nightVision"])).defense).toBe(0);
		expect(lightFor(bestLight("dim", ["nightVision"])).check).toBe(-2);
	});

	it("knows goggles, which are worn, from field glasses and cameras", () => {
		expect(fieldGearKind("Goggles")).toBe("goggles");
		expect(fieldGearKind("Field glasses")).toBe(null);
	});
});

describe("armor under clothes (p227)", () => {
	it("hides partial armor under clothing and moderate armor under an overcoat", () => {
		expect(armorConcealment({ noticeDc: "12", armorType: "P", under: "clothing" })).toEqual({ state: "hidden", dc: 12 });
		expect(armorConcealment({ noticeDc: "12", armorType: "P", under: "" })).toEqual({ state: "seen", dc: null });
		expect(armorConcealment({ noticeDc: "16", armorType: "M", under: "clothing" })).toEqual({ state: "seen", dc: null });
		expect(armorConcealment({ noticeDc: "16", armorType: "M", under: "overcoat" })).toEqual({ state: "hidden", dc: 16 });
		expect(armorConcealment({ noticeDc: "20", armorType: "F", under: "overcoat" })).toEqual({ state: "seen", dc: null });
	});

	it("counts the upgrades built into it (Table 4.14, p235)", () => {
		expect(upgradedNoticeDc("16", ["+4"])).toBe("20");
		expect(upgradedNoticeDc("16", ["–2"])).toBe("14");
		expect(upgradedNoticeDc("20D", ["+4", "–2", "", "—"])).toBe("22D");
		expect(upgradedNoticeDc("16", ["obvious", "24"]), "a column of its own").toBe("16");
		for (const column of ["obvious", "as clothing", "—", ""]) expect(upgradedNoticeDc(column, ["+4"])).toBe(column);
	});

	it("reads D, obvious and as clothing", () => {
		expect(armorConcealment({ noticeDc: "30D", armorType: "P" })).toEqual({ state: "disguised", dc: 30 });
		expect(armorConcealment({ noticeDc: "obvious", armorType: "M", under: "overcoat" }).state).toBe("obvious");
		expect(armorConcealment({ noticeDc: "as clothing" }).state).toBe("clothing");
		expect(armorConcealment({ noticeDc: "" }).state).toBe("none");
		expect(spottable({ state: "disguised" })).toBe(true);
		expect(spottable({ state: "seen" })).toBe(false);
	});
});

describe("medical gear, acid, the grapple gun and the flare gun (p285)", () => {
	it("knows the field gear by the names the packs print", () => {
		expect(fieldGearKind("Medical gear, atropine shot (×3)")).toBe("atropine");
		expect(fieldGearKind("Medical gear, blood expander (×3)")).toBe("bloodExpander");
		expect(fieldGearKind("Medical gear, liquid skin patch (×3)")).toBe("liquidSkin");
		// The shots that last (M115).
		expect(fieldGearKind("Medical gear, stimulant shot (×3)")).toBe("stimulant");
		expect(fieldGearKind("Medical gear, antibiotic shot (×3)")).toBe("antibiotic");
		expect(fieldGearKind("Medical gear, antivenin shot (×3)")).toBe("antivenin");
		expect(fieldGearKind("Acid, concentrated")).toBe("acid");
		expect(fieldGearKind("Grapple gun, standard")).toBe("grappleGun");
		expect(fieldGearKind("Grapple gun, winch")).toBe("grappleWinch");
		expect(fieldGearKind("Flare gun")).toBe("flareGun");
		// A rifle chambered in .300 Winchester is no winch.
		expect(fieldGearKind("AI AWM, .300 Winchester")).toBe(null);
	});

	it("treats only the medical kinds as medical gear", () => {
		expect(medicalKind("liquidSkin")).toBe("liquidSkin");
		expect(medicalKind("acid")).toBe(null);
		expect(medicalKind("")).toBe(null);
	});

	it("heals 1d6 with the first liquid skin patch a scene, 1d4 after", () => {
		expect(liquidSkinHealing(0)).toBe("1d6");
		expect(liquidSkinHealing(2)).toBe("1d4");
	});

	it("deals 1d6 acid a Power Rating with AP twice that", () => {
		expect(acidApplication(3)).toEqual({ formula: "3d6", types: ["acid"], ap: 6 });
		expect(acidApplication(0)).toBe(null);
	});

	it("anchors at DC 20 and reels in by the model", () => {
		expect(GRAPPLE_GUN).toMatchObject({ dc: 20, climbUp: 15, climbAcross: 20, balanceAcross: 25 });
		expect(reelActions("grappleGun")).toBe(2);
		expect(reelActions("grappleWinch")).toBe(1);
	});

	it("lights the night for a minute, and signals at DC 20 by day or 15 at night", () => {
		expect(flareShot(0.8)).toEqual({ lights: true, radius: FLARE.side / 2, rounds: 10, signalDc: 15, miles: 5 });
		expect(flareShot(0)).toMatchObject({ lights: false, signalDc: 20 });
	});
});

describe("armor that changes the body's rules (p286–287)", () => {
	it("spares the bruise against melee attacks or the damage types listed", () => {
		expect(bruiseSpared(["melee"], { against: "melee" }, "lethal")).toBe(true);
		expect(bruiseSpared(["melee"], { against: "ranged" }, "lethal")).toBe(false);
		expect(bruiseSpared(["fire", "heat"], { against: "ranged" }, "fire")).toBe(true);
		expect(bruiseSpared([], { against: "melee" }, "lethal")).toBe(false);
	});

	it("leaves a red man suit's wearer no subdual when DR stops a punch", async () => {
		const scores = { str: 10, dex: 10, con: 12, int: 10, wis: 12, cha: 10 };
		const target = (spared) => ({
			statuses: [], combat: combatProfile({ dr: { melee: 5, ranged: 0 } }), scores, saves: { fortitude: 2, reflex: 2, will: 2 },
			vitality: 30, wounds: 12, woundsMax: 12, size: "M", stress: 0, subdual: 0, injuries: [], bruiseSpared: spared
		});
		const dice = { random: () => 0, roll: () => 1 };
		const bare = await planSpecialHit(target([]), { amounts: [3], against: "melee" }, dice);
		expect(bare.update.subdual).toBe(1);
		const suited = await planSpecialHit(target(["melee"]), { amounts: [3], against: "melee" }, dice);
		expect(suited.update.subdual ?? 0).toBe(0);
	});

	it("counts a flotation vest's wearer's swim load 50 lbs. lighter", () => {
		const capacity = { light: 40, medium: 80, heavy: 120, extreme: 240 };
		expect(swimWeight(70, 50)).toBe(20);
		expect(swimWeight(30, 50)).toBe(0);
		expect(swimLoad({ weight: 70, load: "medium", capacity }, 50)).toBe("light");
		expect(swimLoad({ weight: 70, load: "medium", capacity }, 0)).toBe("medium");
		expect(swimLoad(null)).toBe(null);
	});

	it("breaks a tied Maneuver check with a flight suit's Constitution modifier", () => {
		expect(flightSuitTieBonus(2)).toBe(2);
		expect(flightSuitTieBonus(-1)).toBe(0);
		const tied = resolveRound({ predator: { result: 18, bonus: 9, tieBonus: 0 }, prey: { result: 18, bonus: 6, tieBonus: 2 } });
		expect(tied).toMatchObject({ winner: "prey", margin: 2 });
		// Only a tie: an untied result keeps its winner.
		expect(resolveRound({ predator: { result: 19, bonus: 9 }, prey: { result: 18, bonus: 6, tieBonus: 3 } }).winner).toBe("predator");
	});
});

describe("heavy weapons (p313, p317, p318, p321)", () => {
	it("keeps a heavy machine gun off the shoulder unless it's on a vehicle", () => {
		expect(needsMount({ category: "hmg" })).toBe(true);
		expect(needsMount({ category: "hmg", installedIn: "car" })).toBe(false);
		expect(needsMount({ category: "saw" })).toBe(false);
	});

	it("braces free with a bipod rested, at a half action otherwise", () => {
		expect(braceCost({ bipod: true, rested: true })).toBe("free");
		expect(braceCost({ bipod: true, rested: false })).toBe("half");
		expect(braceCost({ bipod: false, rested: true })).toBe("half");
	});

	it("counts a mortar's assembly a half action at a time", () => {
		expect(assemblyProgress(6, 5)).toEqual({ spent: 5, left: 1, done: false });
		expect(assemblyProgress(6, 6)).toEqual({ spent: 6, left: 0, done: true });
		expect(assemblyProgress(6, 9)).toEqual({ spent: 6, left: 0, done: true });
	});
});
