/**
 * M146 (group D): armor, detection and Wanted. A shield's bash and the DR it costs (p287; Q18), armor made for one
 * wearer (personal tailoring, p287 and Table 4.14 on p235; the hobbyist's plate harness, p286), composite weapons at a
 * metal detector (p303, Table 7.9 on p440), and a full auto adjustment's cheaper Wanted event (p319; with the unmarked
 * weapon's dearer one, p285).
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { copiedFromIds, deriveLoadout, refittedGear } from "../../module/rules/gear.js";
import { upgradeEffects } from "../../module/rules/gear-rules.js";
import { SHIELD_BASH, bashingShield, isShield, shieldDrLost } from "../../module/rules/shields.js";
import { COMPOSITE_SENSING, compositeAwareness, compositeOnly, deviceNumbers } from "../../module/rules/security.js";
import { attackBasics } from "../../module/rules/weapons.js";
import { parseErrorThreat, parseQualities } from "../../module/rules/gear-codes.js";
import { eventCost } from "../../module/rules/events.js";
import { UNMARKED_WANTED, wantedWeaponChange } from "../../module/rules/resource-picks.js";
import { upgradedWeight } from "../../module/rules/gear-fit.js";

const pack = (dir, file) => JSON.parse(fs.readFileSync(`packs/src/${dir}/${file}.json`, "utf8"));
const rulesOf = (dir, file) => pack(dir, file).system.rules ?? [];

const stored = { reserve: { picks: {}, items: 0, bonusPicks: 0, bonusItems: 0 }, teamPick: "", upgradeTrades: {}, commonItems: 0, missionItems: 0 };
const base = { stored, classPicks: { S: 2 }, strength: 10, wisdom: 10, wisMod: 0, chaMod: 0, allegiance: "faction", missionCaliber: 2, possessions: 0 };
const item = (overrides) => ({ id: overrides.name, type: "armor", caliber: 1, category: "S", source: "", weight: 0, quantity: 1, carried: true, ...overrides });
const keys = (loadout) => loadout.warnings.map((entry) => entry.key);

const SHIELDS = [["armor", "shield-hobbyist-s-cal1"], ["armor", "shield-tactical-cal1"], ["upgrades", "shield-briefcase"], ["upgrades", "shield-hobbyist-s"],
	["upgrades", "shield-riot"]];

describe("a shield as a weapon (p287)", () => {
	it("strikes for 1d4 subdual, error 1–2, no threat range and inaccurate (–2)", () => {
		// p287: the Shields entry.
		expect(parseErrorThreat(SHIELD_BASH.errorThreat)).toEqual({ error: 2, threat: null });
		expect(parseQualities(SHIELD_BASH.qualities)).toEqual([{ code: "INA", param: "-2" }]);
		expect(SHIELD_BASH.damage).toBe("1d4 subdual");
	});

	it("is a blunt weapon, the page naming no proficiency (Q18)", () => {
		// p287 names none; Q18's default is Blunt, which Table 4.77 (p301) gives Str and −2 untrained.
		expect(SHIELD_BASH.category).toBe("blunt");
		expect(attackBasics("blunt", { proficiencies: ["blunt"], qualities: [] })).toMatchObject({ trained: true, attribute: "str", penalty: 0 });
		expect(attackBasics("blunt", { proficiencies: [], qualities: [] })).toMatchObject({ trained: false, penalty: -2 });
	});

	it("keeps the shield's weight and Caliber, in hand already", () => {
		// p287: it's the worn shield that strikes.
		const weapon = bashingShield({ weight: 24, caliber: 1, slot: "shield", damageReduction: "3/3", rules: [{ id: "bullRush" }] });
		expect(weapon).toMatchObject({ weight: 24, caliber: 1, category: "blunt", ready: "drawn", carried: true, rules: [] });
		expect(weapon).not.toHaveProperty("damageReduction");
	});

	it("knows a shield by its slot, armor or Table 4.14's", () => {
		// Tables 4.13–4.14 (p234–235).
		for (const [dir, file] of SHIELDS) expect(isShield(pack(dir, file)), file).toBe(true);
		expect(isShield(pack("armor", "hobbyist-s-plate-harness-cal2"))).toBe(false);
		expect(isShield({ type: "weapon", system: { slot: "shield" } })).toBe(false);
	});

	it("has its bash played, so no shield keeps the note", () => {
		// p287.
		for (const [dir, file] of SHIELDS) {
			expect(rulesOf(dir, file).map((rule) => rule.id), file).toEqual(["bullRush"]);
			expect(pack(dir, file).system.rulesVersion, file).toBe(2);
		}
	});

	it("loses its DR for 1 full round from the attack, in that fight only", () => {
		// p287: "for 1 full round" after it strikes; Table 5.1's round (p354) comes round again at the same turn.
		const bash = { combat: "c1", round: 2, turn: 3 };
		expect(shieldDrLost(bash, { combat: "c1", round: 2, turn: 3 }), "the attack's own turn").toBe(true);
		expect(shieldDrLost(bash, { combat: "c1", round: 2, turn: 5 })).toBe(true);
		expect(shieldDrLost(bash, { combat: "c1", round: 3, turn: 0 })).toBe(true);
		expect(shieldDrLost(bash, { combat: "c1", round: 3, turn: 2 })).toBe(true);
		expect(shieldDrLost(bash, { combat: "c1", round: 3, turn: 3 }), "a full round on").toBe(false);
		expect(shieldDrLost(bash, { combat: "c1", round: 4, turn: 0 })).toBe(false);
		expect(shieldDrLost(bash, { combat: "c1", round: 1, turn: 0 }), "before it struck").toBe(false);
		expect(shieldDrLost(bash, { combat: "c2", round: 2, turn: 3 }), "another fight").toBe(false);
		expect(shieldDrLost(bash, null), "the fight over").toBe(false);
		expect(shieldDrLost(null, { combat: "c1", round: 2, turn: 3 })).toBe(false);
	});

	it("keeps a copied agent's fitted gear fitted to them", () => {
		expect(copiedFromIds({ duplicateSource: "Actor.old1", compendiumSource: "Compendium.x.agents.Actor.old2", exportSource: null })).toEqual(["old1", "old2"]);
		expect(copiedFromIds({ exportSource: { uuid: "Actor.old3" } })).toEqual(["old3"]);
		expect(copiedFromIds(null)).toEqual([]);
		const items = [
			{ _id: "a", system: { fittedTo: "old1" } },
			{ _id: "b", system: { fittedTo: "someoneElse" } },
			{ _id: "c", system: { fittedTo: "" } },
			{ _id: "d", system: {} }
		];
		// The original's own gear follows the copy; gear made for someone else stays theirs.
		expect(refittedGear(items, ["old1"], "new")).toEqual([{ _id: "a", "system.fittedTo": "new" }]);
		expect(refittedGear(items, [], "new")).toEqual([]);
	});

	it("gives the DR back at the striker's turn, wherever the order has moved it", () => {
		// Struck at index 3; by the next round a late arrival puts the striker at index 4.
		const bash = { combat: "c1", round: 2, turn: 3, combatant: "x" };
		expect(shieldDrLost(bash, { combat: "c1", round: 3, turn: 3, own: 4 }), "someone else's turn at the old index").toBe(true);
		expect(shieldDrLost(bash, { combat: "c1", round: 3, turn: 4, own: 4 }), "the striker's turn").toBe(false);
		// Moved earlier by a delay, it comes back sooner, at their own turn.
		expect(shieldDrLost(bash, { combat: "c1", round: 3, turn: 1, own: 1 })).toBe(false);
		expect(shieldDrLost(bash, { combat: "c1", round: 3, turn: 0, own: 1 })).toBe(true);
	});

	it("gives a bash made on someone else's turn a full round by the order's places", () => {
		// The striker acts at index 0 and bashes as a reaction on index 3's turn.
		const bash = { combat: "c1", round: 2, turn: 3, combatant: "x", own: 0 };
		expect(shieldDrLost(bash, { combat: "c1", round: 3, turn: 0, own: 0 }), "the striker's own turn, too soon").toBe(true);
		expect(shieldDrLost(bash, { combat: "c1", round: 3, turn: 2, own: 0 })).toBe(true);
		expect(shieldDrLost(bash, { combat: "c1", round: 3, turn: 3, own: 0 }), "a full round on").toBe(false);
		// The striker acting later than the bash doesn't stretch it.
		const late = { combat: "c1", round: 2, turn: 1, combatant: "x", own: 4 };
		expect(shieldDrLost(late, { combat: "c1", round: 3, turn: 1, own: 4 })).toBe(false);
		// Struck on their own turn, it still follows the striker.
		const own = { combat: "c1", round: 2, turn: 3, combatant: "x", own: 3 };
		expect(shieldDrLost(own, { combat: "c1", round: 3, turn: 3, own: 4 })).toBe(true);
	});

	it("leaves the shield's DR out of the loadout while lost, keeping its Defense bonus", () => {
		// p287: it loses its DR benefits; the personal cover bonus to Defense stays.
		const vest = item({ name: "vest", slot: "armor", armorType: "P", worn: true, dr: { melee: 4, ranged: 4 }, defense: -1, acp: -1, speed: 0 });
		const shield = item({ name: "shield", slot: "shield", worn: true, dr: { melee: 3, ranged: 3 }, defense: 3, acp: -5, speed: -10 });
		const held = deriveLoadout({ ...base, inventory: [vest, shield] }).protection;
		expect(held.dr).toEqual({ melee: 7, ranged: 7 });
		const lost = deriveLoadout({ ...base, inventory: [vest, { ...shield, drLost: true }] }).protection;
		expect(lost.dr).toEqual({ melee: 4, ranged: 4 });
		expect(lost.defense, "the shield's +3 still adds").toBe(held.defense);
		expect(lost.acp).toBe(held.acp);
	});
});

describe("armor made for one wearer (p286–287)", () => {
	it("gives personal tailoring a −5% weight and the fitted wearer (Table 4.14, p235)", () => {
		// Table 4.14 (p235): weight –5%; p287: it fits 1 wearer.
		const rules = rulesOf("upgrades", "personal-tailoring");
		const effects = upgradeEffects([{ name: "Personal tailoring", rules }]);
		expect(effects.weightScale).toBe(0.95);
		expect(effects.fittedWearer).toBe(true);
		// Rounded down to the pound, as the house's weight rule has it: a 60-lb. suit weighs 57.
		expect(upgradedWeight(60, [{ scale: effects.weightScale }])).toBe(57);
		expect(pack("upgrades", "personal-tailoring").system.defensePenalty).toBe("+1");
	});

	it("marks the plate harness as made for one wearer, its note gone", () => {
		// p286: nobody whose height or weight is more than 10% off can wear it.
		const rule = rulesOf("armor", "hobbyist-s-plate-harness-cal2").find((entry) => entry.id === "fitted");
		expect(rule).toMatchObject({ kind: "effect", key: "fittedWearer", value: true });
		expect(pack("armor", "hobbyist-s-plate-harness-cal2").system.rulesVersion).toBe(2);
	});

	it("gives tailoring's Defense and armor check changes only to the wearer it was fitted to", () => {
		// p287: anyone else doesn't gain its listed benefits.
		const suit = item({ name: "suit", id: "suit", slot: "armor", armorType: "M", worn: true, dr: { melee: 5, ranged: 5 }, defense: -2, acp: -3, speed: 0 });
		const tailoring = item({ name: "tailoring", type: "upgrade", slot: "", installedIn: "suit", caliber: 0, cost: 2, defense: 1, acp: 1 });
		const fitted = deriveLoadout({ ...base, inventory: [suit, tailoring] }).protection;
		expect(fitted).toMatchObject({ defense: -1, acp: -2 });
		const other = deriveLoadout({ ...base, inventory: [suit, { ...tailoring, misfit: true }] }).protection;
		expect(other).toMatchObject({ defense: -2, acp: -3 });
	});

	it("lets nobody else wear the plate harness: no protection, and a warning", () => {
		// p286: it can't be worn by anyone it wasn't made for.
		const harness = item({ name: "Hobbyist's plate harness", slot: "armor", armorType: "F", worn: true, dr: { melee: 8, ranged: 1 }, defense: -4, acp: -4, speed: -10 });
		const own = deriveLoadout({ ...base, inventory: [harness] });
		expect(own.protection.dr).toEqual({ melee: 8, ranged: 1 });
		expect(keys(own)).not.toContain("spycraft.warnings.madeForOther");
		const foreign = deriveLoadout({ ...base, inventory: [{ ...harness, misfit: true }] });
		expect(foreign.protection).toMatchObject({ dr: { melee: 0, ranged: 0 }, acp: 0, armorType: "" });
		expect(foreign.warnings).toContainEqual({ key: "spycraft.warnings.madeForOther", data: { name: "Hobbyist's plate harness" } });
	});
});

describe("composite weapons at a metal detector (p303)", () => {
	const cmp = [{ code: "CMP", param: "" }];
	it("meets a carrier whose every weapon is composite with a check, not automatically", () => {
		// p303: a metal detector doesn't automatically spot a composite weapon.
		expect(compositeOnly("metalDetector", [cmp])).toBe(true);
		expect(compositeOnly("metalDetector", [cmp, [{ code: "CMP" }, { code: "DST" }]])).toBe(true);
		expect(compositeOnly("metalDetector", [cmp, []]), "a metal weapon besides").toBe(false);
		expect(compositeOnly("metalDetector", []), "nothing to slip past it").toBe(false);
		expect(compositeOnly("xRayCheckpoint", [cmp]), "an X-ray isn't magnetic").toBe(false);
	});

	it("rolls Notice/Awareness at PR × 2 against Sleight of Hand/Stash Item", () => {
		// p303; the detector itself trips automatically (Table 7.9 ∆∆, p440).
		expect(compositeAwareness(3)).toBe(6);
		expect(compositeAwareness(0)).toBe(0);
		expect(COMPOSITE_SENSING).toMatchObject({ skill: "sleightOfHand", check: "stashItemPerson", attribute: "dex" });
		expect(deviceNumbers("metalDetector", 2)).toMatchObject({ trips: "auto", awareness: null });
	});
});

describe("a weapon's part in a Wanted event's cost (p285, p319)", () => {
	it("gives the full auto adjustment its discount, the note gone", () => {
		// p319: 1 die less if the police hear of the conversion.
		const rules = rulesOf("upgrades", "full-auto-adjustment");
		expect(rules.filter((rule) => rule.kind === "note")).toEqual([]);
		expect(upgradeEffects([{ name: "Full auto adjustment", rules }]).wantedDiscount).toBe(1);
		expect(upgradeEffects([{ name: "Full auto kit", rules: rulesOf("upgrades", "full-auto-kit") }]).wantedDiscount).toBeUndefined();
	});

	it("takes a die off for a converted weapon and adds one for an unmarked weapon", () => {
		// p319 and p285.
		expect(wantedWeaponChange({ discount: 1 })).toBe(-1);
		expect(wantedWeaponChange({ unmarked: true })).toBe(UNMARKED_WANTED);
		expect(wantedWeaponChange({ unmarked: true, discount: 1 })).toBe(0);
		expect(wantedWeaponChange()).toBe(0);
	});

	it("adds to a trigger's die off, never below 0, and nothing when prompted", () => {
		// p401: a trigger takes 1 off; p319's discount is a rule of its own.
		expect(eventCost(3, { adjust: -1 })).toBe(2);
		expect(eventCost(3, { triggered: true, adjust: -1 })).toBe(1);
		expect(eventCost(1, { triggered: true, adjust: -1 })).toBe(0);
		expect(eventCost(2, { adjust: 1 })).toBe(3);
		expect(eventCost(2, { prompted: true, adjust: 1 })).toBe(0);
		expect(eventCost(2)).toBe(2);
	});
});
