import { describe, expect, it } from "vitest";
import { readPack } from "../../scripts/files.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { bombIncrement, parseRange } from "../../module/rules/combat.js";
import { gunfirePicks, gunfireRow, detectionAuto } from "../../module/rules/detection.js";
import { CONDITION_READERS } from "../../module/rules/feat-conditions.js";
import { rollModifiers, sourceRules } from "../../module/rules/feat-rules.js";
import { QUALITY_ALIASES, parseQualities } from "../../module/rules/gear-codes.js";
import {
	HOST_FAMILIES, launcherMayFire, sharedWithLauncher, underbarrelFit, underbarrelLauncher, underbarrelRecoilCut, upgradeBarred
} from "../../module/rules/gear-fit.js";
import {
	FACTORY_CHOICES, INTEGRAL_MUFFLE, factoryUpdate, factoryUpgrades, factoryWeaponRules, gearEntryOf, heldGear, qualityRules, sightBand,
	steppedSize, upgradeEffects, upgradedWeapon
} from "../../module/rules/gear-rules.js";
import { VEHICLE_RELOAD, ammunitionCost, vehicleReloadValue } from "../../module/rules/gear.js";
import { afterGather, caltropsGathered } from "../../module/rules/weapon-handling.js";
import {
	FLAMETHROWER_STRIKE, SHOT_REAL_MS, clockworkHolds, firedThisRound, flamethrowerBlast, weaponQuirks, wrongAmmo
} from "../../module/rules/weapon-quirks.js";
import { VEHICLE_WEAPON_TYPES, fireModes, upgradeLocations } from "../../module/rules/weapons.js";

const WEAPONS = readPack("weapons");
const UPGRADES = readPack("upgrades");
const weapon = (file) => WEAPONS.get(`${file}.json`);
const byName = new Map([...UPGRADES.values()].filter((doc) => doc.type === "upgrade").map((doc) => [doc.name, doc]));
const entryNamed = (name) => byName.get(name) ?? null;
const upgrade = (name) => byName.get(name);
const rulesList = (doc) => [doc.system.rules ?? []].flat();

/** A weapon's columns as its own rules leave them, switched or not, with a fuel. */
const asBuilt = (doc, { switched = false, fuel = "", size = "S" } = {}) => upgradedWeapon({
	category: doc.system.category, subCategory: doc.system.subCategory, qualityList: parseQualities(doc.system.qualities), recoil: null,
	errorRange: 2, increment: 50, sizeCategory: size, fuel
}, upgradeEffects([], { own: rulesList(doc), context: { switched } }));

describe("built-in upgrades (UPG, p304)", () => {
	it("maps each named upgrade to its Table 4.60 entry, a sight's magnification to its band (p321)", () => {
		expect(sightBand(1.5)).toBe("1.5×–4×");
		expect(sightBand(4)).toBe("1.5×–4×");
		expect(sightBand(6), "6× lands in 4.1–8×").toBe("4.1×–8×");
		expect(sightBand(9), "9× lands in 8.1–16×").toBe("8.1×–16×");
		expect(sightBand(20)).toBe("16.1+×");
		const { mapped, skipped, unknown } = factoryUpgrades("6× telescopic sight, bipod, integral suppressor, removable suppressor", { category: "servicePistol" });
		expect(mapped.map((entry) => entry.name)).toEqual(["Sight, telescopic (4.1×–8×)", "Bipod", "Suppressor, handgun (removable)"]);
		expect(skipped, "an integral suppressor is the weapon's own INS").toEqual(["integral suppressor"]);
		expect(unknown).toEqual([]);
		expect(factoryUpgrades("removable suppressor", { category: "assaultRifle" }).mapped[0].name).toBe("Suppressor, rifle (removable)");
		expect(factoryUpgrades("9× night vision sight").mapped[0].name).toBe("Sight, night vision (8.1×–16×)");
		expect(factoryUpgrades("4x day/night sight, permanent vertical foregrip, ported barrel").mapped.map((entry) => entry.name))
			.toEqual(["Sight, day/night (1.5×–4×)", "Vertical foregrip", "Barrel, ported"]);
	});

	it("reads the unknown codes ACS as UPG and NAP as NUL (p272–273)", () => {
		expect(QUALITY_ALIASES).toEqual({ ACS: "UPG", NAP: "NUL" });
		expect(parseQualities("INA (–15), ACS (2× telescopic sight)")).toEqual([{ code: "INA", param: "-15" }, { code: "UPG", param: "2× telescopic sight" }]);
		const ags = parseQualities(weapon("rsa-ags-17-30mm-cal5").system.qualities);
		expect(upgradeLocations("grenadeLauncher", ags), "1 optic and nothing else").toEqual({ optics: 1, rail: 0, underbarrel: 0 });
		expect(upgradeLocations("grenadeLauncher", []), "no locations otherwise").toBe(null);
		expect(upgradeBarred("grenadeLauncher", { availableFor: "any firearm" }), "launchers take no upgrades (p317)").toBe(true);
		expect(upgradeBarred("grenadeLauncher", { availableFor: "any firearm" }, ags), "but the AGS-17 takes its optic").toBe(false);
	});

	it("gives every UPG weapon its upgrades' rules, and keeps them current (scripts/factory-upgrades.js)", () => {
		const upgraded = [...WEAPONS.values()].filter((doc) => doc.type === "weapon" && parseQualities(doc.system.qualities).some((quality) => quality.code === "UPG"));
		expect(upgraded.length).toBeGreaterThan(60);
		for (const doc of upgraded) {
			const { rules, missing, unknown } = factoryWeaponRules(doc, entryNamed);
			expect(missing, doc.name).toEqual([]);
			expect(unknown, doc.name).toEqual([]);
			// A weapon whose factory upgrades are all skipped (an integral suppressor, the supplements' Chylevsky device) has no rules to carry.
			if (rules.length === 0 && factoryUpgrades(parseQualities(doc.system.qualities).find((quality) => quality.code === "UPG").param, { category: doc.system.category }).mapped.length === 0) continue;
			expect(rulesList(doc).some((rule) => String(rule.id).startsWith("upg-")), doc.name).toBe(true);
		}
		for (const doc of WEAPONS.values()) if (doc.type === "weapon") expect(factoryUpdate(doc, entryNamed), `${doc.name} is current`).toBe(null);
	});

	it("the L85A1's 4× scope ignores the 2nd increment when aimed, the HK33SG1 braces on its bipod", () => {
		const l85 = sourceRules(heldGear([gearEntryOf({ id: "l85", type: "weapon", name: "L85A1", system: weapon("enfield-l85a1-5-56x45mm-nato-cal3").system })]));
		const ignored = l85.find((rule) => rule.key === "ignoredIncrements");
		expect(ignored.value).toEqual([2]);
		expect(ignored.when).toEqual({ item: "l85", aimed: true });
		const hk = upgradeEffects([], { own: rulesList(weapon("h-k-hk33sg1-5-56x45mm-nato-cal3")) });
		expect(hk.bipodBrace).toBe(true);
		// A factory barrel takes no quality away: the printed columns are the weapon as it's sold.
		expect(rulesList(weapon("benelli-m1-practical-12-gauge-shot-cal3")).some((rule) => rule.key === "loseQualities")).toBe(false);
	});

	it("the G36 comes with its buyer's choice of sight (p310), picked by its switch", () => {
		const doc = weapon("h-k-g36-5-56x45mm-nato-cal3");
		expect(FACTORY_CHOICES[doc.name].to).toBe("telescopic");
		const quirks = weaponQuirks(upgradeEffects([], { own: rulesList(doc) }));
		expect(quirks).toMatchObject({ switchTo: "telescopic", switchChoice: true });
		const ignoredFor = (switched) => rulesList(doc).filter((rule) => rule.key === "ignoredIncrements")
			.filter((rule) => CONDITION_READERS.switched(rule.when.switched, { weapon: { switched } }));
		expect(ignoredFor(false).map((rule) => rule.value)).toEqual([[2]]);
		expect(ignoredFor(true).map((rule) => rule.value), "the 6× sight's increments 2 and 4").toEqual([[2, 4]]);
		// Its G36C and G36K variants have the advanced combat sight alone.
		expect(rulesList(weapon("h-k-g36c-5-56x45mm-nato-cal3")).some((rule) => rule.key === "operationSwitch")).toBe(false);
	});

	it("the AI AW Covert comes with its concealment case (p310)", () => {
		const doc = weapon("ai-aw-covert-7-62x51mm-nato-cal3");
		expect(doc.system.includes).toEqual(["Concealment case"]);
		expect(rulesList(doc).find((rule) => rule.id === "upg-concealmentCase-1").text).toMatch(/composite/);
	});
});

describe("vehicle weapons' fire modes (p299–300, p303)", () => {
	it("follows each type's modes, fixed for those that fire Single-Shot only", () => {
		expect(fireModes("vehicle", [], "machineGun")).toEqual(["B", "F"]);
		expect(fireModes("vehicle", [], "rocketLauncher")).toEqual(["S", "B", "F"]);
		expect(fireModes("vehicle", [], "flamethrower")).toEqual(["S", "B", "F"]);
		for (const type of ["artillery", "bomb", "cannon", "missileLauncher", "torpedo"]) {
			expect(fireModes("vehicle", [], type), type).toEqual(["S"]);
			expect(VEHICLE_WEAPON_TYPES[type].fixedModes, type).toBe(true);
		}
		const cannon = upgradedWeapon({ category: "vehicle", subCategory: "cannon", qualityList: [] }, { addFireModes: ["F"] });
		expect(cannon.fireModes, "no effect adds a mode to a cannon").toEqual(["S"]);
	});

	it("a Gatling fires Full Auto only, the 25mm too (its missing GAT, p249)", () => {
		const gatling = UPGRADES.get("gatling-gun-25mm.json");
		expect(gatling.system.qualities).toMatch(/^GAT\b/);
		expect(upgradedWeapon({ category: "vehicle", subCategory: "machineGun", qualityList: parseQualities(gatling.system.qualities) }).fireModes).toEqual(["F"]);
	});

	it("a bomb's range increment is the aircraft's MPH (p299)", () => {
		expect(parseRange("per MPH").perMph).toBe(true);
		expect(bombIncrement(600)).toBe(600);
		expect(bombIncrement(0)).toBe(null);
		expect(bombIncrement(null)).toBe(null);
	});
});

describe("underbarrel launchers (p272, p312, p316)", () => {
	const rifle = (file) => {
		const doc = weapon(file);
		return { name: doc.name, category: doc.system.category, sizeCategory: doc.system.sizeHands?.split("/")[0], locations: upgradeLocations(doc.system.category, parseQualities(doc.system.qualities)) };
	};

	it("fit only their rifles' families, with an underbarrel location", () => {
		expect(underbarrelFit({ name: "Colt M203, 40mm" }, rifle("colt-m16a3-5-56x45mm-nato-cal3")).fits).toBe(true);
		expect(underbarrelFit({ name: "Colt M203PI, 40mm" }, rifle("colt-m4-5-56x45mm-nato-cal3")).fits, "the M4 is the M16's carbine").toBe(true);
		expect(underbarrelFit({ name: "Colt M203, 40mm" }, rifle("rsa-ak-47-7-62x39mm-russian-cal3"))).toEqual({ fits: false, reason: "family" });
		expect(underbarrelFit({ name: "RSA GP-25, 40mm" }, rifle("rsa-ak-47-7-62x39mm-russian-cal3")).fits).toBe(true);
		expect(underbarrelFit({ name: "RSA BS-1" }, rifle("rsa-aks-74u-ubn-5-45x39mm-russian-cal3")).fits).toBe(true);
		expect(underbarrelFit({ name: "RSA BS-1" }, rifle("rsa-aks-74u-5-45x39mm-russian-cal3")).fits, "only the -UBN").toBe(false);
		expect(underbarrelFit({ name: "H&K AG36, 40mm" }, { name: "Big rifle", category: "assaultRifle", sizeCategory: "L", locations: { underbarrel: 1 } }).fits).toBe(true);
		expect(underbarrelFit({ name: "H&K AG36, 40mm" }, rifle("h-k-g36-5-56x45mm-nato-cal3")).fits, "a Small G36 isn't Large").toBe(false);
		expect(underbarrelFit({ name: "KAC Masterkey, 12 gauge (shot)" }, { name: "Rifle", category: "boltActionRifle", locations: { underbarrel: 0 } }))
			.toEqual({ fits: false, reason: "noUnderbarrel" });
		expect(underbarrelFit({ name: "Colt M79, 40mm" }, rifle("colt-m16a3-5-56x45mm-nato-cal3"))).toEqual({ fits: false, reason: "notLauncher" });
		expect(HOST_FAMILIES.ak47({ name: "RSA AKS-74, 5.45x39mm Russian", category: "assaultRifle" })).toBe(true);
	});

	it("cut the rifle's Recoil by their weight rounded up, or the Masterkey's 6", () => {
		expect(underbarrelRecoilCut({ name: "Colt M203, 40mm", weight: 3 })).toBe(3);
		expect(underbarrelRecoilCut({ name: "Colt M203PI, 40mm", weight: 2.2 })).toBe(3);
		expect(underbarrelRecoilCut({ name: "KAC Masterkey, 12 gauge (shot)", weight: 5.5 })).toBe(6);
		expect(underbarrelRecoilCut({ name: "Colt M79, 40mm", weight: 6 })).toBe(0);
	});

	it("fire only mounted, or alone with a detachable stock", () => {
		expect(launcherMayFire({ name: "Colt M203, 40mm" })).toBe(false);
		expect(launcherMayFire({ name: "Colt M203, 40mm", standalone: true }), "it has no stock").toBe(false);
		expect(launcherMayFire({ name: "Colt M203, 40mm", mountedOn: "rifle" })).toBe(true);
		expect(launcherMayFire({ name: "Colt M203PI, 40mm", standalone: true })).toBe(true);
		expect(launcherMayFire({ name: "Colt M79, 40mm" })).toBe(true);
		expect(underbarrelLauncher("H&K AG36, 40mm").stock).toBe(true);
	});

	it("share the rifle's sights, rail, underbarrel, grip, stock and sling, not its barrel", () => {
		expect(sharedWithLauncher({ name: "Sight, red dot", location: "optics" })).toBe(true);
		expect(sharedWithLauncher({ name: "Custom grip", location: "" })).toBe(true);
		expect(sharedWithLauncher({ name: "Sling, tactical", location: "" })).toBe(true);
		expect(sharedWithLauncher({ name: "Barrel, ported", location: "barrel" })).toBe(false);
		const items = [
			gearEntryOf({ id: "m16", type: "weapon", name: "Colt M16A3", system: { category: "assaultRifle" } }),
			gearEntryOf({ id: "m203", type: "weapon", name: "Colt M203, 40mm", system: { category: "grenadeLauncher", mountedOn: "m16" } }),
			gearEntryOf({ id: "dot", type: "upgrade", name: "Sight, red dot", system: { installedIn: "m16", location: "optics", rules: upgrade("Sight, red dot").system.rules } })
		];
		const bound = sourceRules(heldGear(items)).filter((rule) => rule.kind === "modifier").map((rule) => rule.when.item);
		expect(bound.sort()).toEqual(["m16", "m203"]);
	});

	it("give the launcher's copy of an upgrade's rule its own ref, with any limited use shared with the rifle's", () => {
		const rules = [{ id: "steady", kind: "modifier", value: 1, when: { item: true }, uses: { per: "scene", max: 1 } }];
		const items = [
			gearEntryOf({ id: "m16", type: "weapon", name: "Colt M16A3", system: { category: "assaultRifle" } }),
			gearEntryOf({ id: "m203", type: "weapon", name: "Colt M203, 40mm", system: { category: "grenadeLauncher", mountedOn: "m16" } }),
			gearEntryOf({ id: "grip", type: "upgrade", name: "Custom grip", system: { installedIn: "m16", location: "", rules } })
		];
		const copies = sourceRules(heldGear(items)).filter((rule) => rule.ref.startsWith("gear:grip/"));
		expect(copies.map((rule) => rule.when.item).sort()).toEqual(["m16", "m203"]);
		expect(new Set(copies.map((rule) => rule.ref)).size, "refs that don't collide").toBe(2);
		expect(new Set(copies.map((rule) => rule.uses.pool)), "one count of uses").toEqual(new Set(["gear:grip/steady"]));
	});
});

describe("reloads and their weights (p251, p272–273)", () => {
	it("gives each launcher's round its weight, and the footnotes' ammunition its own rows", () => {
		const weightOf = (file) => upgradeEffects([], { own: rulesList(weapon(file)) }).roundWeight;
		expect(weightOf("raytheon-javelin-cal5")).toBe(25.1);
		expect(weightOf("euromissile-milan-cal5")).toBe(14.8);
		expect(weightOf("raytheon-fim-92-cal5")).toBe(23);
		expect(weightOf("rsa-sa-7-cal5")).toBe(22);
		expect(weightOf("blacker-piat-cal3")).toBe(3);
		expect(weightOf("u-s-arsenal-m9a1-cal4"), "the rocket launcher").toBe(3);
		expect(weightOf("u-s-arsenal-m9a1-cal3"), "not the flamethrower of that name").toBe(undefined);
		expect(weightOf("rsa-bs-1-cal4")).toBe(0.4);
		const missiles = UPGRADES.get("missiles-raytheon-javelin.json");
		expect(missiles.system).toMatchObject({ availableFor: "Raytheon Javelin", cost: "2", weight: 50.2 });
		expect(UPGRADES.get("extra-grenade-rsa-bs-1.json").system).toMatchObject({ cost: "1", streetValue: "R$80", weight: 0.4 });
	});

	it("a vehicle weapon with no listed ammunition: 1 upgrade and 10% of its street value a stockpile", () => {
		expect(VEHICLE_RELOAD).toEqual({ upgrades: 1, percent: 10 });
		const blank = { upgrades: null, commonItems: null };
		expect(ammunitionCost({ cost: blank, stockpiles: 2, fallback: VEHICLE_RELOAD.upgrades }).upgrades).toBe(2);
		expect(ammunitionCost({ cost: blank, stockpiles: 2 }).upgrades, "no fallback, no cost").toBe(0);
		expect(vehicleReloadValue(65000)).toBe(6500);
		expect(vehicleReloadValue(1234)).toBe(124);
		expect(vehicleReloadValue(null)).toBe(null);
	});
});

describe("how loud a shot is (p121, p303, p311, p321)", () => {
	it("picks Table 2.25's row: suppressed, subsonic, or by distance", () => {
		expect(gunfireRow({ suppressed: true })).toBe("voice");
		expect(gunfireRow({ suppressed: true, subsonic: true })).toBe("whisper");
		expect(gunfireRow({ subsonic: true, feet: 1000 })).toBe("scream");
		expect(gunfireRow({ feet: 40 })).toBe("gunClose");
		expect(gunfireRow({ feet: 300 })).toBe("gunNear");
		expect(gunfireRow({ feet: 800 })).toBe("gunMid");
		expect(gunfireRow({ feet: 2000 })).toBe("gunFar");
		expect(gunfireRow({ feet: 3000 })).toBe(null);
		expect(gunfirePicks([{ suppressed: true }, { feet: 0 }, { burst: true }], 300), "the loudest, and autofire's")
			.toEqual([{ group: "actions", row: "gunNear" }, { group: "actions", row: "autofire" }]);
	});

	it("an integral suppressor takes −10 (−15 subsonic) off checks to hear it this round, the SR25's −3 (−5)", () => {
		expect(INTEGRAL_MUFFLE).toEqual({ normal: -10, subsonic: -15 });
		const rules = (doc, id) => qualityRules({ id, name: doc.name, category: doc.system.category, qualityList: parseQualities(doc.system.qualities), rules: rulesList(doc) });
		const valuesFor = (list, fired) => rollModifiers(sourceRules([{ ref: "gear:x", name: "x", source: "gear", grants: [], rules: list, options: [] }]), "against",
			{ skill: "notice", check: "awareness", fired }).modifiers.map((modifier) => modifier.value);
		const covert = rules(weapon("ai-aw-covert-7-62x51mm-nato-cal3"), "aw");
		expect(valuesFor(covert, [{ item: "aw", subsonic: false }])).toEqual([-10]);
		expect(valuesFor(covert, [{ item: "aw", subsonic: true }])).toEqual([-15]);
		expect(valuesFor(covert, []), "not fired this round").toEqual([]);
		const sr25 = rules(weapon("kac-sr25-7-62x51mm-nato-cal4"), "sr");
		expect(valuesFor(sr25, [{ item: "sr", subsonic: false }])).toEqual([-3]);
		expect(valuesFor(sr25, [{ item: "sr", subsonic: true }])).toEqual([-5]);
	});

	it("counts a shot as this round's in its fight's round, or within a round of world time outside one", () => {
		expect(firedThisRound({ combat: "c", round: 3 }, { combat: "c", round: 3, time: 0 })).toBe(true);
		expect(firedThisRound({ combat: "c", round: 2 }, { combat: "c", round: 3, time: 0 })).toBe(false);
		expect(firedThisRound({ combat: "", time: 100 }, { combat: "", time: 104 })).toBe(true);
		expect(firedThisRound({ combat: "", time: 100 }, { combat: "", time: 106 })).toBe(false);
		expect(firedThisRound(null, { combat: "", time: 0 })).toBe(false);
	});

	it("lets a shot outside a fight go stale on real time when the world clock stands still", () => {
		const shot = { combat: "", time: 100, at: 1_000 };
		expect(firedThisRound(shot, { combat: "", time: 100, at: 1_000 + SHOT_REAL_MS - 1 })).toBe(true);
		expect(firedThisRound(shot, { combat: "", time: 100, at: 1_000 + SHOT_REAL_MS })).toBe(false);
		// A record without a real time can't be dated, so it's stale once the reader has one.
		expect(firedThisRound({ combat: "", time: 100 }, { combat: "", time: 100, at: 1_000 })).toBe(false);
		// In a fight, the round decides whatever the clocks say.
		expect(firedThisRound({ combat: "c", round: 3, at: 0 }, { combat: "c", round: 3, time: 0, at: 10 * SHOT_REAL_MS })).toBe(true);
	});
});

describe("how easy a weapon is to spot (p303, p318, p321)", () => {
	it("an extended barrel −2 and a suppressor −4 to Stash Item, unasked; an extended stock −2, asked", () => {
		const stash = (name) => rulesList(upgrade(name)).find((rule) => rule.id === "spotted");
		expect(stash("Barrel, extended")).toMatchObject({ value: -2, when: { check: ["sleightOfHand.stashItemPerson", "sneak.stashItemScenery"] } });
		expect(stash("Suppressor, rifle (removable)").value).toBe(-4);
		expect(stash("Suppressor, rifle (removable)").when.ask).toBe(undefined);
		expect(upgradeEffects([upgrade("Suppressor, SMG (fixed)").system]).suppressed).toBe(true);
		const stock = qualityRules({ id: "w", name: "Rifle", qualityList: [{ code: "CLS", param: "" }] }).find((rule) => rule.id === "quality-CLS-spotted");
		expect(stock).toMatchObject({ value: -2, when: { ask: true } });
	});
});

describe("tracers, Clockwork Action and the duckbill (p318, p323)", () => {
	it("a shooter revealed by tracers is found by every check to locate them", () => {
		expect(detectionAuto({ auto: null }, { revealed: true })).toBe("detect");
		expect(detectionAuto({ auto: "success" }, { revealed: true })).toBe("detect");
		expect(detectionAuto({ auto: "success" })).toBe("escape");
	});

	it("Clockwork Action's even die keeps an error from being activated", () => {
		expect(clockworkHolds(2)).toBe(true);
		expect(clockworkHolds(5)).toBe(false);
		expect(upgradeEffects([upgrade("Clockwork action").system]).errorGuard).toBe(true);
		const card = (errorGuard) => ({
			natural: 1, bonus: 0, cap: 30, threat: 20, error: 1, dc: 15, take: 0, mode: "active", boostable: true, threatCost: 1,
			boosts: [], threatDice: 0, errorDice: 0, ...(errorGuard ? { errorGuard } : {})
		});
		expect(cardOutcome(card(null)).canActivateError).toBe(true);
		expect(cardOutcome(card({ roll: 4, held: true })).canActivateError).toBe(false);
		expect(cardOutcome(card({ roll: 3, held: false })).canActivateError).toBe(true);
	});

	it("a duckbill takes shot, flechette or rock salt only, a shot gun's standard round included", () => {
		const only = upgradeEffects([upgrade("Duckbill").system]).ammoOnly;
		expect(only).toEqual(["shot", "flechette", "rockSalt"]);
		expect(wrongAmmo(only, "standard", "Benelli M1 Tactical, 12 gauge (shot)")).toBe(false);
		expect(wrongAmmo(only, "standard", "Benelli M1 Tactical, 12 gauge (slug)")).toBe(true);
		expect(wrongAmmo(only, "rockSalt", "Benelli M1 Tactical, 12 gauge (slug)")).toBe(false);
		expect(wrongAmmo(only, "highExplosive", "Shotgun")).toBe(true);
		expect(wrongAmmo([], "highExplosive", "Shotgun")).toBe(false);
	});
});

describe("retractable weapons and the LAW (p306, p317, p320)", () => {
	it("folding takes a step of Size off; the collapsed LAW is Medium and readies in a half action", () => {
		expect(steppedSize("D", -1), "Diminutive folds to Fine").toBe("F");
		expect(steppedSize("N", -1)).toBe("N");
		const knife = weapon("knife-switchblade-cal1");
		expect(asBuilt(knife, { size: "D" }).sizeCategory).toBe("D");
		expect(asBuilt(knife, { size: "D", switched: true }).sizeCategory).toBe("F");
		expect(weaponQuirks(upgradeEffects([], { own: rulesList(knife) })).switchTo).toBe("folded");
		const retractable = upgradeEffects([upgrade("Retractable").system], { context: { switched: true } });
		expect(retractable.sizeStep).toBe(-1);
		const law = weapon("talley-m72-law-x2-cal3");
		expect(asBuilt(law, { switched: true }).sizeCategory).toBe("M");
		expect(asBuilt(law).sizeCategory).toBe("S");
		expect(upgradeEffects([], { own: rulesList(law), context: { switched: true } }).readyTime).toBe(1);
	});
});

describe("flamethrowers and caltrops (p307, p315–316)", () => {
	it("a destroyed flamethrower explodes with the shots in its tank, 10-ft. blast", () => {
		expect(FLAMETHROWER_STRIKE).toEqual({ dice: 4, blastFeet: 10 });
		expect(flamethrowerBlast({ loaded: 7, reloads: 10, feed: "supply" })).toEqual({ damage: 7, feet: 10 });
		expect(flamethrowerBlast({ loaded: 0 })).toBe(null);
	});

	it("gathering a square's caltrops takes 5 full rounds and gives a set back", () => {
		expect(caltropsGathered(1)).toEqual({ spent: 1, done: false, left: 4 });
		expect(caltropsGathered(5)).toEqual({ spent: 0, done: true, left: 0 });
		expect(afterGather({ name: "Caltrops, 1 set (×2)", quantity: 2 })).toEqual({ quantity: 3, name: "Caltrops, 1 set (×3)" });
		expect(afterGather({ name: "Caltrops, 1 set", quantity: 0 })).toEqual({ quantity: 1, name: "Caltrops, 1 set" });
	});
});
