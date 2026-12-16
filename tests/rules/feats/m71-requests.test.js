/**
 * M71: requested gear and Possessions. Each rule is read from the packs and held to its page.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { abilityKey, abilityLevels, legacyAbilities } from "../../../module/rules/classes.js";
import { boxRef, heldAbilities, ruleEffects, sourceRules, weaponDescriptor } from "../../../module/rules/feat-rules.js";
import { requestedChanges, requestedContext } from "../../../module/rules/requested-gear.js";
import { pickFeatures } from "../../../module/rules/gear-feats.js";
import { effectsOf, rulesOf } from "./feat-data.js";

const DIR = fileURLToPath(new URL("../../../packs/src/classes/", import.meta.url));
const CLASSES = readdirSync(DIR).map((file) => JSON.parse(readFileSync(`${DIR}${file}`, "utf8"))).filter((doc) => doc.type === "class");

/** A character with levels in one class and the options picked, as module/rules/agent.js reads them. */
function abilityRules(name, level, { picks = [], context = {} } = {}) {
	const doc = CLASSES.find((entry) => entry.name === name);
	const cls = { id: "c", name: doc.name, level, table: doc.system.table, abilities: abilityLevels(doc.system.table.slice(0, level)) };
	return sourceRules(heldAbilities({ classes: [cls], sources: { c: doc.system.abilities }, legacy: legacyAbilities([cls]), picks: { c: picks } }), context);
}

const notes = (rules) => rules.filter((entry) => entry.kind === "note").map((entry) => entry.text);

/** What a requested weapon's arrival reads. */
const weapon = (category, { sub = "", fireModes = ["S"], name = "A weapon" } = {}) => requestedContext({
	weapon: weaponDescriptor({ category, subCategory: sub }, { name, id: "w" }), fireModes
});
const requested = (files, context) => effectsOf(rulesOf(files), "requested", context);

describe("weapons requested (p183–185)", () => {
	it("Grenade Basics brings 1 more hand grenade, not a molotov", () => {
		const grenade = requested(["grenade-basics"], weapon("hurled", { sub: "HG", name: "Grenade, fragmentation (×3)" }));
		expect(requestedChanges({ quantity: 3 }, grenade)).toEqual({ quantity: 4 });
		expect(requested(["grenade-basics"], weapon("hurled", { sub: "MG", name: "Molotov cocktail (×2)" }))).toEqual({});
		expect(notes(rulesOf(["grenade-basics"]))).toEqual([]);
	});

	it("Guided Weapon Basics doubles a guided weapon's missiles", () => {
		expect(requested(["guided-weapon-basics"], weapon("missileLauncher"))).toEqual({ requestShotScale: 2 });
		expect(requested(["guided-weapon-basics"], weapon("rocketLauncher"))).toEqual({});
		expect(notes(rulesOf(["guided-weapon-basics"]))).toEqual([]);
	});

	it("Rock and Roll! doubles the shots of a weapon that fires on full auto, or its ammunition", () => {
		expect(requested(["rock-and-roll"], weapon("assaultRifle", { fireModes: ["S", "B", "F"] }))).toEqual({ requestShotScale: 2 });
		expect(requested(["rock-and-roll"], weapon("boltActionRifle", { fireModes: ["S"] }))).toEqual({});
		const ammo = requestedContext({ weapon: weaponDescriptor({ category: "heavySmg" }, { name: "An SMG", id: "w" }), fireModes: ["S", "F"] });
		expect(requested(["rock-and-roll"], ammo)).toEqual({ requestShotScale: 2 });
		expect(notes(rulesOf(["rock-and-roll"]))).toEqual([]);
	});

	it("Style Over Caliber doubles a pistol's shots", () => {
		expect(requested(["style-over-caliber"], weapon("servicePistol"))).toEqual({ requestShotScale: 2 });
		expect(requested(["style-over-caliber"], weapon("assaultRifle"))).toEqual({});
		expect(notes(rulesOf(["style-over-caliber"]))).toEqual([]);
	});

	it("two doublings on one weapon double it once", () => {
		const effects = requested(["rock-and-roll", "style-over-caliber"], weapon("servicePistol", { fireModes: ["S", "F"] }));
		expect(requestedChanges({ reloads: 4 }, effects)).toEqual({ reloads: 8 });
	});
});

describe("covert gear requested, and its Possessions (p210–211)", () => {
	it("Bug Basics gives a bug Possession, doubles requested bugs and the range of those planted", () => {
		const rules = rulesOf(["bug-basics"]);
		expect(pickFeatures(effectsOf(rules, "picks", {}), 7).kindPossessions).toEqual([{ count: 1, caliber: 3, kind: "bug", quantity: 1 }]);
		expect(requestedChanges({ quantity: 4 }, requested(["bug-basics"], requestedContext({ gearKind: "bug" })))).toEqual({ quantity: 8 });
		expect(requested(["bug-basics"], requestedContext({ gearKind: "jammer" }))).toEqual({});
		expect(effectsOf(rules, "actor", {}).bugRangeScale).toBe(2);
		expect(notes(rules)).toEqual([]);
	});

	it("Poison Basics gives an injector Possession and 1 more dose of a requested poison", () => {
		const rules = rulesOf(["poison-basics"]);
		expect(pickFeatures(effectsOf(rules, "picks", {}), 1).kindPossessions).toEqual([{ count: 1, caliber: 1, kind: "injector" }]);
		expect(requestedChanges({ doses: 3 }, requested(["poison-basics"], requestedContext({ gearKind: "poison" })))).toEqual({ doses: 4 });
		// Its maker's safety in the lab is a rule since M95 (labSafe).
		expect(notes(rules)).toEqual([]);
	});

	it("Superior Documentation gives a cover identity Possession, and requested covers 1 more Power Rating", () => {
		const rules = rulesOf(["superior-documentation"]);
		expect(pickFeatures(effectsOf(rules, "picks", {}), 10).kindPossessions).toEqual([{ count: 1, caliber: 4, kind: "coverIdentity" }]);
		expect(requestedChanges({ power: 4 }, requested(["superior-documentation"], requestedContext({ gearKind: "coverIdentity" })))).toEqual({ power: 1 });
		expect(notes(rules)).toEqual([]);
	});
});

describe("finding gear in the field (p181, p199)", () => {
	it("Personal Stash adds the Gear feats at home, and once a session spends no Common Item", () => {
		const rules = rulesOf(["personal-stash"], { context: { featCount: { gear: 3 } } });
		const { offered } = ruleEffects(rules, "gearCheck", {});
		expect(offered.map((entry) => entry.text)).toEqual(["At home: your Gear feats", "At home: no Reserve Common Item (once a session)"]);
		const ticked = new Set(offered.map((entry) => entry.ref));
		expect(ruleEffects(rules, "gearCheck", {}, { ticked }).effects).toEqual({ gearCheckBonus: 3, gearCheckFree: true });
		expect(rules.find((entry) => entry.key === "gearCheckFree").uses).toEqual({ per: "session", max: 1 });
		expect(notes(rules)).toEqual([]);
		// Not read by Request checks, which share only the "fieldGear" scope.
		expect(ruleEffects(rules, "fieldGear", {}).offered).toEqual([]);
	});

	it("Improvised Weapon Basics adds 3 to the search for an improvised weapon", () => {
		const rules = rulesOf(["improvised-weapon-basics"]);
		expect(effectsOf(rules, "improvised", {})).toEqual({ improvisedBonus: 3 });
		expect(notes(rules)).toEqual([]);
	});

	it("Improvised Weapon Mastery picks the type, next to the character, and searches once a combat without a die", () => {
		const rules = rulesOf(["improvised-weapon-mastery"]);
		const { effects, offered } = ruleEffects(rules, "improvised", {});
		expect(effects).toEqual({ improvisedAnyType: true });
		expect(offered.map((entry) => entry.rule.key)).toEqual(["improvisedFree"]);
		expect(offered[0].rule.uses).toEqual({ per: "combat", max: 1 });
		expect(ruleEffects(rules, "improvised", {}, { ticked: new Set([offered[0].ref]) }).effects.improvisedFree).toBe(true);
		expect(rules.some((entry) => entry.kind === "action")).toBe(false);
		expect(notes(rules)).toEqual([]);
	});

	it("Signature Gear spares the item it names from a critical failure", () => {
		const rules = rulesOf(["signature-gear"], { picks: { "signature-gear": "Walther PPK" } });
		// A typed pick names no one item (F-153).
		expect(effectsOf(rules, "actor", {}).unbreakable).toEqual([{ name: "Walther PPK", item: "" }]);
		expect(notes(rules)).toEqual([]);
	});
});

describe("Procure (Intruder, p40)", () => {
	it("brings Request checks' gear in half the time", () => {
		const rules = abilityRules("Intruder", 6, { picks: [{ ability: abilityKey("Criminal Mind"), option: "procure" }] });
		// Only in a city (p30; M111).
		expect(effectsOf(rules, "request", { terrain: "urban" })).toMatchObject({ requestDeliveryHalf: true, requestCaliberUp: 1 });
		expect(notes(rules).filter((text) => text.startsWith("Procure"))).toEqual([]);
		// One box for both, where the map doesn't show a city.
		expect(boxRef(rules.find((entry) => entry.key === "requestDeliveryHalf"))).toContain("box:procure");
	});
});
