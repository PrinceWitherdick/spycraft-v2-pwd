import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readPack } from "../../../scripts/files.js";
import { parseErrorThreat, parseQualities, qualityValue } from "../../../module/rules/gear-codes.js";
import { upgradeEffects, upgradedWeapon } from "../../../module/rules/gear-rules.js";
import {
	SPRING, THERMITE, bombRules, fadesByDie, isSuppressor, lowersFire, manualActionCost, singleShot, singleShotBarred, subsonicRound, suppressorBurns,
	thermiteFade, weaponQuirks, windActions, windProgress
} from "../../../module/rules/weapon-quirks.js";

const WEAPONS = readPack("weapons");
const EN = JSON.parse(readFileSync(new URL("../../../languages/en.json", import.meta.url), "utf8"));

/** A pack weapon's own "item" effects, as its data model reads them, switched or not. */
const ownEffects = (file, switched = false) => upgradeEffects([], { own: WEAPONS.get(`${file}.json`).system.rules, context: { switched } });

/** A pack weapon's quirks. */
const quirksOf = (file) => weaponQuirks(ownEffects(file));

/** A pack weapon's notes left. */
const notesOf = (file) => WEAPONS.get(`${file}.json`).system.rules.filter((rule) => rule.kind === "note").map((rule) => rule.text);

describe("one-off weapon rules (M81)", () => {
	it("the Striker's spring is wound after each reload: 1 full action, 2 below Strength 11 (p312)", () => {
		expect(SPRING).toEqual({ actions: 1, weakActions: 2, strength: 11 });
		expect(windActions(11)).toBe(1);
		expect(windActions(10)).toBe(2);
		expect(windActions(undefined)).toBe(1);
		expect(windProgress(2, 1)).toEqual({ spent: 1, done: false });
		expect(windProgress(2, 2)).toEqual({ spent: 0, done: true });
		expect(windProgress(1, 1).done).toBe(true);
		for (const file of ["reutech-striker-12-gauge-shot-cal3", "reutech-striker-12-gauge-slug-cal3"]) {
			expect(quirksOf(file).spring, file).toBe(true);
			// Its factory bipod's reminder is the only note (M119's factory upgrades, p304).
			expect(notesOf(file).filter((text) => !text.startsWith("Bipod:")), file).toEqual([]);
		}
		expect(quirksOf("franchi-spas-12-12-gauge-shot-cal3").spring).toBe(false);
	});

	it("the SPAS-12 and SPAS-15 switched to pump action gain manual action (−2) and 1 less error range (p312)", () => {
		for (const file of ["franchi-spas-12-12-gauge-shot-cal3", "franchi-spas-12-12-gauge-slug-cal3", "franchi-spas-15-12-gauge-shot-cal3", "franchi-spas-15-12-gauge-slug-cal3"]) {
			const doc = WEAPONS.get(`${file}.json`);
			expect(quirksOf(file).switchTo, file).toBe("pump");
			// Its factory bipod's reminder is the only note (M119's factory upgrades, p304).
			expect(notesOf(file).filter((text) => !text.startsWith("Bipod:")), file).toEqual([]);
			const columns = (switched) => upgradedWeapon({
				category: doc.system.category, qualityList: parseQualities(doc.system.qualities), recoil: Number(doc.system.recoil),
				errorRange: parseErrorThreat(doc.system.errorThreat).error, increment: 30, sizeCategory: "S"
			}, ownEffects(file, switched));
			const printed = parseErrorThreat(doc.system.errorThreat).error;
			expect(columns(false).errorRange, file).toBe(printed);
			expect(qualityValue(columns(false).qualityList, "MAC"), file).toBeFalsy();
			expect(columns(true).errorRange, file).toBe(printed - 1);
			expect(Math.abs(qualityValue(columns(true).qualityList, "MAC")), file).toBe(2);
		}
	});

	it("manual action costs nothing on the first attack since a reload (p304)", () => {
		expect(manualActionCost(2, { magazine: "a", firedFrom: undefined })).toBe(0);
		expect(manualActionCost(2, { magazine: "a", firedFrom: null })).toBe(0);
		expect(manualActionCost(2, { magazine: "a", firedFrom: "a" })).toBe(2);
		expect(manualActionCost(-2, { magazine: "b", firedFrom: "a" })).toBe(0);
		expect(manualActionCost(-2, { magazine: "", firedFrom: "" })).toBe(2);
		expect(manualActionCost(0, { magazine: "a", firedFrom: "a" })).toBe(0);
	});

	it("every circumstance the switched weapons' rules read is named on the item sheet (grant-labels.js describeRule)", () => {
		const keys = new Set([...WEAPONS.values()].flatMap((doc) => (doc.system?.rules ?? []).flatMap((rule) => Object.keys(rule.when ?? {}))));
		expect(keys).toContain("switched");
		for (const key of keys) expect(EN.spycraft.featRules.when[key], key).toBeTruthy();
	});

	it("the M2hB fires Single-Shot once every other round; Burst and Full Auto aren't limited (p313)", () => {
		expect(quirksOf("browning-m2hb-50-bmg-cal4").slowSingle).toBe(true);
		expect(notesOf("browning-m2hb-50-bmg-cal4")).toEqual([expect.stringMatching(/mounted on a tripod/)]);
		const last = { combat: "c", round: 3 };
		const at = (round, mode = "S", action = "standardAttack") => singleShotBarred({ slowSingle: true, mode, action, now: { combat: "c", round }, last });
		expect(at(3)).toBe(true);
		expect(at(4)).toBe(true);
		expect(at(5)).toBe(false);
		expect(at(4, "B")).toBe(false);
		expect(at(4, "F", "autofire")).toBe(false);
		// Cover Fire lays down 5 shots (p358).
		expect(at(4, "S", "coverFire")).toBe(false);
		expect(singleShot("S", "suppressiveFire")).toBe(false);
		expect(singleShotBarred({ slowSingle: true, mode: "S", action: "standardAttack", now: { combat: "d", round: 4 }, last })).toBe(false);
		expect(singleShotBarred({ slowSingle: true, mode: "S", action: "standardAttack", now: null, last })).toBe(false);
		expect(singleShotBarred({ slowSingle: false, mode: "S", action: "standardAttack", now: { combat: "c", round: 4 }, last })).toBe(false);
	});

	it("the Hecate II's suppressor is destroyed by a round that isn't subsonic (p310)", () => {
		for (const file of ["fn-hecate-ii-50-bmg-cal5", "fn-hecate-ii-50-bmg-subsonic-cal5"]) {
			expect(quirksOf(file).subsonicSuppressor, file).toBe(true);
			// Its factory bipod's reminder is the only note (M119's factory upgrades, p304).
			expect(notesOf(file).filter((text) => !text.startsWith("Bipod:")), file).toEqual([]);
		}
		expect(isSuppressor("Suppressor, rifle (removable)")).toBe(true);
		expect(isSuppressor("Bipod")).toBe(false);
		expect(subsonicRound({ load: "subsonic", weaponName: "FN Hecate II, .50 BMG" })).toBe(true);
		expect(subsonicRound({ load: "", weaponName: "FN Hecate II, .50 BMG Subsonic" })).toBe(true);
		expect(subsonicRound({ load: "hot", weaponName: "FN Hecate II, .50 BMG" })).toBe(false);
		expect(suppressorBurns({ subsonicSuppressor: true, suppressed: true, subsonic: false })).toBe(true);
		expect(suppressorBurns({ subsonicSuppressor: true, suppressed: true, subsonic: true })).toBe(false);
		expect(suppressorBurns({ subsonicSuppressor: true, suppressed: false, subsonic: false })).toBe(false);
		expect(suppressorBurns({ subsonicSuppressor: false, suppressed: true, subsonic: false })).toBe(false);
	});

	it("thermite's fire drops by 1 on a 4 on 1d4, and nothing lowers it; rolling doesn't lower white phosphorus' (p307, p315)", () => {
		expect(THERMITE).toEqual({ die: "1d4", on: 4, drop: 1 });
		expect(thermiteFade(12, 4)).toBe(11);
		expect(thermiteFade(12, 3)).toBe(12);
		expect(thermiteFade(1, 4)).toBe(0);
		expect(thermiteFade(0, 4)).toBe(0);
		for (const file of ["grenade-thermite-x2-cal3", "thermite-1-lb-x4-cal2"]) {
			expect(quirksOf(file).lastingFire, file).toBe("thermite");
			// Its factory bipod's reminder is the only note (M119's factory upgrades, p304).
			expect(notesOf(file).filter((text) => !text.startsWith("Bipod:")), file).toEqual([]);
		}
		expect(quirksOf("grenade-white-phosphorus-x2-cal3").lastingFire).toBe("phosphorus");
		// The hot casing is its own effect since M146 (p307; tests/rules/m146-areas.test.js).
		expect(notesOf("grenade-white-phosphorus-x2-cal3")).toEqual([]);
		for (const method of ["water", "blanket", "extinguisher", "roll"]) {
			expect(lowersFire("thermite", method), method).toBe(false);
			expect(lowersFire("", method), method).toBe(true);
		}
		expect(lowersFire("phosphorus", "roll")).toBe(false);
		expect(lowersFire("phosphorus", "water")).toBe(true);
		expect(fadesByDie("thermite")).toBe(true);
		expect(fadesByDie("phosphorus")).toBe(false);
		expect(weaponQuirks({ lastingFire: { fire: "napalm" } }).lastingFire).toBe("");
		// A bomb built from raw thermite keeps its lasting fire, and nothing else of the raw explosive's (p315).
		const raw = WEAPONS.get("thermite-1-lb-x4-cal2.json").system.rules;
		expect(weaponQuirks(upgradeEffects([], { own: bombRules(raw) })).lastingFire).toBe("thermite");
		expect(bombRules([{ kind: "note", text: "x" }, { kind: "effect", key: "springWind", value: true }])).toEqual([]);
		expect(bombRules(undefined)).toEqual([]);
	});
});
