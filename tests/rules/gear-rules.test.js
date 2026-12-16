import { describe, expect, it } from "vitest";
import { reload, reloadHalves } from "../../module/rules/ammo.js";
import { qualitySaveBonus } from "../../module/rules/damage.js";
import { matchWhen } from "../../module/rules/feat-conditions.js";
import { rollModifiers, ruleEffects, sourceRules } from "../../module/rules/feat-rules.js";
import { parseQualities } from "../../module/rules/gear-codes.js";
import {
	cooled,
	gainQuality,
	gearInUse,
	heatAfter,
	heldGear,
	IMPRECISE_EFFECTS,
	withImprecise,
	overheatError,
	qualitiesText,
	qualityRules,
	scopedPenalty,
	upgradeEffects,
	upgradedWeapon
} from "../../module/rules/gear-rules.js";

const q = (text) => parseQualities(text);
const weapon = (overrides = {}) => ({
	category: "assaultRifle", qualityList: [], recoil: 8, errorRange: 1, increment: 60, sizeCategory: "M", ...overrides
});
const effectsOf = (rules, caliber = 1) => upgradeEffects([{ name: "Upgrade", rules }], { caliber });
const item = (key, value) => ({ kind: "effect", key, value });

describe("gear in use (p226)", () => {
	const byId = (...entries) => new Map(entries.map((entry) => [entry.id, entry]));

	it("needs gear carried, armor worn and nothing broken", () => {
		expect(gearInUse({ id: "a", type: "gear" }, byId())).toBe(true);
		expect(gearInUse({ id: "a", type: "gear", carried: false }, byId())).toBe(false);
		expect(gearInUse({ id: "a", type: "armor", worn: false }, byId())).toBe(false);
		expect(gearInUse({ id: "a", type: "armor", worn: true }, byId())).toBe(true);
		expect(gearInUse({ id: "a", type: "upgrade", slot: "helmet", worn: true }, byId())).toBe(true);
		expect(gearInUse({ id: "a", type: "gear", condition: "broken" }, byId())).toBe(false);
	});

	it("follows an upgrade to the item it's installed in", () => {
		const gun = { id: "gun", type: "weapon", carried: false };
		const sight = { id: "sight", type: "upgrade", installedIn: "gun", carried: true };
		expect(gearInUse(sight, byId(gun, sight))).toBe(false);
		gun.carried = true;
		expect(gearInUse(sight, byId(gun, sight))).toBe(true);
		expect(gearInUse({ ...sight, installedIn: "" }, byId(gun, sight)), "an upgrade not installed").toBe(false);
		const loop = { id: "x", type: "upgrade", installedIn: "x" };
		expect(gearInUse(loop, byId(loop))).toBe(false);
	});
});

describe("gear as rule sources", () => {
	const gun = { id: "gun", type: "weapon", name: "Rifle", caliber: 3, proficiency: "rifle", qualityList: [] };
	const laser = {
		id: "laser", type: "upgrade", name: "Laser sight", installedIn: "gun",
		rules: [{ kind: "modifier", roll: "attack", type: "gear", value: 2, when: { item: true, within: 50 } }, item("recoilChange", -2)]
	};

	it("binds an upgrade's rules to its weapon and leaves its weapon changes out", () => {
		const [source] = heldGear([gun, laser]);
		expect(source.ref).toBe("gear:laser");
		expect(source.rules).toHaveLength(1);
		expect(source.rules[0].when.item).toBe("gun");
		expect(source.context.caliber).toBe(3);
		const rules = sourceRules(heldGear([gun, laser]));
		const atTarget = (weaponId, feet) => rollModifiers(rules, "attack", { weapon: { id: weaponId }, feet }).modifiers;
		expect(atTarget("gun", 30)).toEqual([expect.objectContaining({ value: 2, type: "gear", name: "Laser sight" })]);
		expect(atTarget("gun", 60)).toEqual([]);
		expect(atTarget("pistol", 30)).toEqual([]);
	});

	it("works out an upgrade's formula with its weapon's Caliber (Deadly Precision, p318)", () => {
		const precision = {
			id: "dp", type: "upgrade", name: "Deadly Precision", installedIn: "gun",
			rules: [{ kind: "effect", key: "critCost", value: -1, when: { item: true }, uses: { per: "combat", max: "1 + min(1, floor(@caliber / 3))" }, text: "x" }]
		};
		expect(sourceRules(heldGear([gun, precision]))[0].uses.max).toBe(2);
		expect(sourceRules(heldGear([{ ...gun, caliber: 2 }, precision]))[0].uses.max).toBe(1);
	});

	it("counts only the 2 best guard bonuses (p303)", () => {
		const guard = (id, value) => ({ id, type: "weapon", name: id, proficiency: "edged", qualityList: q(`GAR (+${value})`) });
		const sources = heldGear([guard("a", 1), guard("b", 3), guard("c", 2)], { proficiencies: ["edged"] });
		const totals = rollModifiers(sourceRules(sources), "defense", { weapon: { melee: true } }).modifiers.map((modifier) => modifier.value);
		expect(totals.sort()).toEqual([2, 3]);
		expect(heldGear([guard("a", 1)])).toEqual([]);
	});
});

describe("weapon qualities as rules (p303–304)", () => {
	const rulesOf = (qualities, category = "servicePistol", trained = true) => qualityRules({ id: "w", name: "Gun", category, qualityList: q(qualities) }, { trained });

	it("makes discreet's and bulky's concealment bonuses", () => {
		expect(rulesOf("DST", "holdoutPistol")[0].value).toBe(6);
		expect(rulesOf("DST", "backupPistol")[0].value).toBe(4);
		expect(rulesOf("DST")[0].value).toBe(2);
		expect(rulesOf("BLK")[0].value).toBe(-2);
		expect(rulesOf("DST")[0].when.check).toContain("sleightOfHand.stashItemPerson");
	});

	it("gives guard and tripping only to the trained, and hook to both sides of a Disarm with the weapon", () => {
		expect(rulesOf("GAR (+2)", "edged", false)).toEqual([]);
		expect(rulesOf("TRP (+2)")[0]).toMatchObject({ roll: "skill", type: "gear", value: 2, when: { action: "trip" } });
		expect(rulesOf("HOK (+1)")[0]).toMatchObject({ roll: "attack", value: 1, when: { item: "w", action: ["disarm", "disarmResist"] } });
		expect(rulesOf("SUR")[0]).toMatchObject({ roll: "attack", type: "gear", value: 3, when: { item: "w", action: "disarmResist" } });
	});

	it("makes anti-aircraft an effect of attacks with that weapon only (p303)", () => {
		const rules = sourceRules(heldGear([{ id: "w", type: "weapon", name: "Launcher", qualityList: q("AIR, GUI (IR)") }]));
		expect(ruleEffects(rules, "attack", { weapon: { id: "w" } }).effects.antiAircraft).toBe(true);
		expect(ruleEffects(rules, "attack", { weapon: { id: "other" } }).effects.antiAircraft).toBeUndefined();
	});

	it("holds guard, tripping, hook and sure grip back until the weapon is drawn (p303–304)", () => {
		const stowed = (qualities) => qualityRules({ id: "w", name: "Gun", category: "edged", qualityList: q(qualities), ready: "stowed" }, { trained: true });
		expect(stowed("GAR (+2), TRP (+2), HOK (+1), SUR")).toEqual([]);
		expect(qualityRules({ id: "w", name: "Gun", category: "edged", qualityList: q("GAR (+2)"), ready: "drawn" }, { trained: true })).toHaveLength(1);
	});

	it("counts a natural or installed weapon as ready, since it's never drawn", () => {
		const stowed = (extra) => qualityRules({ id: "w", name: "Claws", qualityList: q("GAR (+2), TRP (+2)"), ready: "stowed", ...extra }, { trained: true });
		expect(stowed({ category: "unarmed" })).toHaveLength(2);
		expect(stowed({ category: "edged", installedIn: "car" })).toHaveLength(2);
	});

	it("offers an extended collapsible stock's Recoil as a box", () => {
		const [stock] = rulesOf("CLS", "assaultRifle");
		const rules = sourceRules([{ ref: "gear:w", name: "Gun", source: "gear", grants: [], rules: [stock], options: [], context: {} }]);
		const context = { weapon: { id: "w" } };
		expect(ruleEffects(rules, "attack", context).offered).toHaveLength(1);
		expect(ruleEffects(rules, "attack", context, { ticked: new Set([rules[0].ref]) }).effects.recoilCut).toBe(2);
	});
});

describe("weapon upgrades (Table 4.60, p317–321)", () => {
	it("gains, loses and cancels qualities", () => {
		expect(qualitiesText(gainQuality(q("AP (2)"), { code: "ACC", param: "" }))).toBe("AP (2), ACC");
		// Gaining an opposite loses both (p303).
		expect(qualitiesText(gainQuality(q("IMP"), { code: "ACC", param: "" }))).toBe("");
		expect(qualitiesText(gainQuality(q("INA (-1)"), { code: "SPA", param: "" }))).toBe("INA (-1)");
		expect(upgradedWeapon(weapon({ qualityList: q("QKY, AP (1)") }), effectsOf([item("loseQualities", ["QKY"])])).qualities).toBe("AP (1)");
	});

	it("raises keen and hook by the weapon's Caliber (Razor Sharp, Prongs)", () => {
		const razor = [item("keenStep", "5 + min(1, floor(@caliber / 3)) + floor(@caliber / 5)")];
		expect(upgradedWeapon(weapon({ category: "edged" }), effectsOf(razor, 1)).qualities).toBe("KEN (5)");
		expect(upgradedWeapon(weapon({ category: "edged" }), effectsOf(razor, 4)).qualities).toBe("KEN (6)");
		expect(upgradedWeapon(weapon({ category: "edged", qualityList: q("KEN (2)") }), effectsOf(razor, 5)).qualities).toBe("KEN (9)");
		const prongs = [item("hookStep", "1 + min(1, floor(@caliber / 3))")];
		expect(upgradedWeapon(weapon({ category: "edged", qualityList: q("HOK (+3)") }), effectsOf(prongs, 3)).qualities).toBe("HOK (+4)");
	});

	it("applies each Precision Upgrade in turn", () => {
		const twice = effectsOf([item("precision", 1)]);
		twice.precision = 2;
		// −2 eases to −1, then −1 goes; a third would bring accurized.
		expect(upgradedWeapon(weapon({ qualityList: q("INA (-2)") }), twice).qualities).toBe("");
		expect(upgradedWeapon(weapon({ qualityList: q("SPA") }), effectsOf([item("precision", 1)])).qualities).toBe("ACC");
		expect(upgradedWeapon(weapon({ qualityList: q("INA (-3)") }), effectsOf([item("precision", 1)])).qualities).toBe("INA (-2)");
	});

	it("reworks the action: unreliable goes, dependable trades for less error range", () => {
		const reworked = effectsOf([item("reworkedAction", 1)]);
		expect(upgradedWeapon(weapon({ qualityList: q("UNR") }), reworked).qualities).toBe("");
		const dependable = upgradedWeapon(weapon({ qualityList: q("DEP"), errorRange: 2 }), reworked);
		expect([dependable.qualities, dependable.errorRange]).toEqual(["", 1]);
		expect(upgradedWeapon(weapon(), reworked).qualities).toBe("DEP");
	});

	it("makes a weapon rugged unless it was fragile", () => {
		const rugged = effectsOf([item("ruggedUpgrade", true)]);
		expect(upgradedWeapon(weapon({ qualityList: q("FRG") }), rugged).qualities).toBe("");
		expect(upgradedWeapon(weapon(), rugged).qualities).toBe("RGD");
	});

	it("changes Recoil, error range and range increment", () => {
		const heavy = upgradedWeapon(weapon({ increment: 70 }), effectsOf([item("incrementScale", 1.1), item("recoilChange", -1)]));
		expect([heavy.increment, heavy.recoil]).toEqual([75, 7]);
		const nub = upgradedWeapon(weapon({ category: "pumpActionShotgun", increment: 25 }),
			effectsOf([item("incrementScale", 0.5), item("incrementMin", 15), item("sizeSet", ["T"]), item("inaccurateStep", 3)]));
		expect([nub.increment, nub.sizeCategory, nub.qualities]).toEqual([15, "T", "INA (-3)"]);
		expect(upgradedWeapon(weapon({ recoil: 6 }), effectsOf([item("recoilPercent", 10)])).recoil).toBe(7);
		expect(upgradedWeapon(weapon({ recoil: 3 }), effectsOf([item("recoilScale", 2)])).recoil).toBe(6);
		expect(upgradedWeapon(weapon({ recoil: 1 }), effectsOf([item("recoilChange", -3)])).recoil).toBe(0);
		expect(upgradedWeapon(weapon({ errorRange: 1 }), effectsOf([item("errorChange", 2)])).errorRange).toBe(3);
	});

	it("adds fire modes, unless the category's are fixed or it's a gatling", () => {
		const auto = effectsOf([item("addFireModes", ["B", "F"])]);
		expect(upgradedWeapon(weapon({ category: "semiAutoRifle" }), auto).fireModes).toEqual(["S", "B", "F"]);
		expect(upgradedWeapon(weapon({ category: "rocketLauncher" }), auto).fireModes).toEqual(["S"]);
		expect(upgradedWeapon(weapon({ category: "hmg", qualityList: q("GAT") }), auto).fireModes).toEqual(["F"]);
	});

	it("adds rail and optics locations, at most 3 for rail and underbarrel", () => {
		const rail = effectsOf([item("extraRail", 1), item("extraOptics", 1)]);
		expect(upgradedWeapon(weapon({ category: "servicePistol" }), rail).locations).toEqual({ optics: 2, rail: 2, underbarrel: 0 });
		const lots = effectsOf([item("extraRail", 5)]);
		expect(upgradedWeapon(weapon({ category: "assaultRifle" }), lots).locations.rail).toBe(2);
		expect(upgradedWeapon(weapon({ category: "edged" }), rail).locations).toBeNull();
		// The cap is on what Extra Rail adds: a weapon printed 3R/1U keeps its 3 rail.
		const printed = weapon({ category: "assaultRifle", qualityList: [{ code: "NUL", param: "3R/1U" }] });
		expect(upgradedWeapon(printed, {}).locations.rail).toBe(3);
		expect(upgradedWeapon(printed, lots).locations.rail).toBe(3);
	});

	it("lets a speedloader fill a revolver in one Reload (p321)", () => {
		const from = { reloads: 18, partials: [] };
		expect(reload({ feed: "supply", capacity: 6, loaded: 0, from }).loaded).toBe(3);
		expect(reload({ feed: "supply", capacity: 6, loaded: 0, from, speedloader: true }).loaded).toBe(6);
		expect(upgradedWeapon(weapon(), effectsOf([item("speedloader", true)])).speedloader).toBe(true);
	});
});

describe("a telescopic sight (p321)", () => {
	it("ignores the listed increments' penalties", () => {
		// 5th increment: −8, of which the 2nd and 4th increments' are ignored.
		expect(scopedPenalty({ penalty: -8, increments: 5 }, [2, 4])).toBe(-4);
		expect(scopedPenalty({ penalty: -2, increments: 2 }, [2])).toBe(0);
		expect(scopedPenalty({ penalty: -4, increments: 3 }, [4, 6])).toBe(-4);
		expect(scopedPenalty({ penalty: -4, increments: 3 }, undefined)).toBe(-4);
	});
});

describe("weapon qualities in play (p304)", () => {
	it("reads slow loading's half actions", () => {
		expect(reloadHalves(q("SLD (3)"))).toBe(3);
		expect(reloadHalves(q("AP (2)"))).toBe(1);
	});

	it("gives rugged and fragile items their Damage save change", () => {
		expect(qualitySaveBonus(q("RGD"), "L")).toBe(4);
		expect(qualitySaveBonus(q("FRG"), "M")).toBe(-2);
		expect(qualitySaveBonus([], "M")).toBe(0);
	});

	it("overheats with Full Auto in rounds running, and cools with time", () => {
		const now = (round, combat = "c1", scene = "1") => ({ combat, round, scene });
		let heat = heatAfter(null, now(1), true);
		expect(overheatError(heat, now(1), 1)).toBe(0);
		heat = heatAfter(heat, now(2), true);
		heat = heatAfter(heat, now(3), true);
		expect(overheatError(heat, now(3), 1)).toBe(2);
		// The streak breaks, but what it gained lingers until the weapon cools.
		heat = heatAfter(heat, now(5), true);
		expect(heat.streak).toBe(1);
		expect(overheatError(heat, now(5), 1)).toBe(2);
		expect(overheatError(heat, now(5), 9)).toBe(1);
		expect(cooled(heat, now(5, "c1", "2"))).toBe(true);
		expect(cooled(heat, now(105))).toBe(true);
		expect(heatAfter(heat, now(6), false).streak).toBe(0);
	});
});

describe("gear conditions", () => {
	it("read the attack's weapon, round and range", () => {
		expect(matchWhen({ item: "gun" }, { weapon: { id: "gun" } })).toBe(true);
		expect(matchWhen({ item: "gun" }, {})).toBeUndefined();
		expect(matchWhen({ ammo: ["shot"] }, { ammo: "standard" })).toBe(false);
		expect(matchWhen({ within: 50 }, { feet: 40 })).toBe(true);
		expect(matchWhen({ within: 50 }, { feet: 0 })).toBeUndefined();
		expect(matchWhen({ increments: 5 }, { increments: 6 })).toBe(false);
	});
});

describe("withImprecise (p304; Flamethrower Basics, p183; F-110)", () => {
	it("lays the imprecise quality's effects over the attack's", () => {
		const effects = withImprecise({ noIntoMeleePenalty: true, noOutOfMeleePenalty: true, coverStep: 1 }, true);
		expect(effects).toMatchObject(IMPRECISE_EFFECTS);
	});
	it("leaves them when a feat has the weapon ignore the quality", () => {
		const effects = withImprecise({ ignoreImprecise: true, noIntoMeleePenalty: true, noOutOfMeleePenalty: true }, true);
		expect(effects).toMatchObject({ noIntoMeleePenalty: true, noOutOfMeleePenalty: true });
	});
	it("does nothing to a precise weapon", () => expect(withImprecise({ coverStep: 1 }, false)).toEqual({ coverStep: 1 }));
});
