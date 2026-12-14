import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
	footprintSquares, hostFits, includedMatch, limitedUpgradeBarred, installTime, installedCost, locationsOverfilled, parseAvailableFor, parseIncludes,
	scaledDamage, scaledWeapon, upgradeBarred, upgradedWeight, weaponFit
} from "../../module/rules/gear-fit.js";

const PACKS = fileURLToPath(new URL("../../packs/src/", import.meta.url));
const entries = (folder) => readdirSync(`${PACKS}${folder}`).filter((file) => file.endsWith(".json"))
	.map((file) => JSON.parse(readFileSync(`${PACKS}${folder}/${file}`, "utf8")));

const weapon = (category, extra = {}) => ({ name: "Test", category, qualityList: [], hands: 2, sizeCategory: "M", fireModes: ["S"], ammoOptions: [], errorRange: 1, ...extra });
const q = (...codes) => codes.map((code) => ({ code, param: "" }));

describe("Available For (Tables 4.60, 4.62)", () => {
	it("reads every entry in the upgrades pack, except the ones that aren't checked", () => {
		const texts = new Set(entries("upgrades").map((doc) => doc.system?.availableFor ?? "").filter(Boolean));
		const unread = [...texts].filter((text) => !parseAvailableFor(text) && !/^special$|\bammo\b/i.test(text));
		expect(unread).toEqual([]);
	});

	it("leaves blank, special and ammunition-only entries unchecked", () => {
		expect(weaponFit("", weapon("assaultRifle"))).toBeNull();
		expect(weaponFit("special", weapon("assaultRifle"))).toBeNull();
		expect(weaponFit("FMJ, frangible, or JHP ammo", weapon("assaultRifle"))).toBeNull();
	});

	it("reads kinds of weapon, and families of them", () => {
		expect(weaponFit("any firearm", weapon("hmg")).fits).toBe(true);
		expect(weaponFit("any firearm", weapon("edged")).fits).toBe(false);
		expect(weaponFit("any handgun", weapon("huntingRevolver")).fits).toBe(true);
		expect(weaponFit("any SMG", weapon("assaultRifle"))).toEqual({ fits: false, reason: "kind" });
		expect(weaponFit("any rifle or machine gun", weapon("saw")).fits).toBe(true);
		expect(weaponFit("any bow or crossbow", weapon("exoticHurled", { subCategory: "BW" })).fits).toBe(true);
		expect(weaponFit("any bow or crossbow", weapon("exoticHurled", { subCategory: "TW" })).fits).toBe(false);
	});

	it("gives a bare adjective the next term's noun", () => {
		const text = "any service pistol, or service or hunting revolver";
		expect(weaponFit(text, weapon("serviceRevolver")).fits).toBe(true);
		expect(weaponFit(text, weapon("backupRevolver")).fits).toBe(false);
		expect(weaponFit("any blunt or edged melee weapon", weapon("blunt")).fits).toBe(true);
		expect(weaponFit("any blunt or edged melee weapon", weapon("exoticEdged")).fits).toBe(false);
		expect(weaponFit("any edged or exotic edged weapon", weapon("exoticEdged")).fits).toBe(true);
		expect(weaponFit("any break-action or pump-action shotgun without the QKY quality that is not fed from a detachable magazine",
			weapon("pumpActionShotgun")).fits).toBe(true);
	});

	it("checks qualities had and lacked", () => {
		expect(weaponFit("any firearm with the TBR quality", weapon("servicePistol"))).toEqual({ fits: false, reason: "quality", missing: ["TBR"], barred: [] });
		expect(weaponFit("any firearm with the TBR quality", weapon("servicePistol", { qualityList: q("TBR") })).fits).toBe(true);
		expect(weaponFit("any heavy SMG, rifle, or shotgun without the CLS or CMP qualities", weapon("heavySmg", { qualityList: q("CMP") })))
			.toEqual({ fits: false, reason: "quality", missing: [], barred: ["CMP"] });
	});

	it("checks hands, Size, feed, fire modes, error range and exceptions", () => {
		expect(weaponFit("any 1-handed melee weapon", weapon("edged", { hands: 2 })).fits).toBe(false);
		expect(weaponFit("any 1-handed melee weapon", weapon("edged", { hands: 1 })).fits).toBe(true);
		expect(weaponFit("any of Small or smaller Size", weapon("edged", { sizeCategory: "M" })).fits).toBe(false);
		expect(weaponFit("any of Small or smaller Size", weapon("edged", { sizeCategory: "T" })).fits).toBe(true);
		expect(weaponFit("any Small or larger firearm", weapon("holdoutPistol", { sizeCategory: "D" })).fits).toBe(false);
		const magazine = [{ type: "magazine" }];
		expect(weaponFit("any shotgun without the QKY quality that is not fed from a detachable magazine", weapon("semiAutoShotgun", { ammoOptions: magazine })).fits).toBe(false);
		expect(weaponFit("any SMG, semi-automatic rifle, or assault rifle not capable of Burst or Full Auto fire", weapon("assaultRifle", { fireModes: ["S", "B", "F"] })).fits).toBe(false);
		expect(weaponFit("any firearm with the DEP quality and an error range of 1", weapon("boltActionRifle", { qualityList: q("DEP"), errorRange: 2 })).fits).toBe(false);
		expect(weaponFit("any firearm except a holdout pistol or backup revolver", weapon("backupRevolver")).fits).toBe(false);
		expect(weaponFit("any handgun except a hunting revolver", weapon("serviceRevolver")).fits).toBe(true);
	});

	it("matches the vehicle tables' names: a family, or a vehicle weapon by name", () => {
		expect(weaponFit("Machine gun, heavy", weapon("hmg")).fits).toBe(true);
		expect(weaponFit("Machine gun, heavy", weapon("gpmg")).fits).toBe(false);
		expect(weaponFit("Cannon, 75mm", weapon("vehicle", { name: "Cannon, 75mm" })).fits).toBe(true);
		expect(weaponFit("Cannon, 75mm", weapon("vehicle", { name: "Cannon, 90mm" })).fits).toBe(false);
		expect(weaponFit("Grenade launcher, 40mm", weapon("grenadeLauncher")).fits).toBe(true);
	});

	it("bars weapon upgrades from explosives and launchers, but not their ammunition or detonators (p317)", () => {
		expect(upgradeBarred("rocketLauncher", { availableFor: "any firearm" })).toBe(true);
		expect(upgradeBarred("explosive", { availableFor: "", detonator: true })).toBe(false);
		expect(upgradeBarred("assaultRifle", { availableFor: "any firearm" })).toBe(false);
	});
});

describe("upgrade locations (Table 4.80, p317)", () => {
	const rifle = { optics: 1, rail: 1, underbarrel: 1 };
	it("takes 1 upgrade in each location, and any number with none", () => {
		expect(locationsOverfilled(rifle, ["optics", "rail", "underbarrel", "barrel", "", ""])).toEqual([]);
		expect(locationsOverfilled(rifle, ["optics", "optics"])).toEqual([{ location: "optics", used: 2, allowed: 1 }]);
		expect(locationsOverfilled({ optics: 1, rail: 0, underbarrel: 0 }, ["rail"])).toEqual([{ location: "rail", used: 1, allowed: 0 }]);
		expect(locationsOverfilled(rifle, ["barrel", "barrel"])).toEqual([{ location: "barrel", used: 2, allowed: 1 }]);
	});

	it("lets a spare underbarrel take a rail upgrade only where NUL allows it", () => {
		expect(locationsOverfilled(rifle, ["rail", "rail"])).toHaveLength(1);
		expect(locationsOverfilled(rifle, ["rail", "rail"], { flexibleUnderbarrel: true })).toEqual([]);
		expect(locationsOverfilled(rifle, ["rail", "rail", "underbarrel"], { flexibleUnderbarrel: true })).toHaveLength(1);
	});

	it("checks nothing on a weapon without locations", () => {
		expect(locationsOverfilled(null, ["rail", "rail"])).toEqual([]);
	});
});

describe("Small- and Large-scale melee weapons (p302)", () => {
	it("takes a Small weapon's flat bonus down by 1, or else its die", () => {
		expect(scaledDamage("1d4+1", "small")).toBe("1d4");
		expect(scaledDamage("1d6+2 subdual", "small")).toBe("1d6+1 subdual");
		expect(scaledDamage("1d6", "small")).toBe("1d4");
		expect(scaledDamage("2d6", "small")).toBe("1d12");
		expect(scaledDamage("1d10 subdual", "small")).toBe("1d8 subdual");
	});

	it("steps a Large weapon's die up, as the book's examples do", () => {
		expect(scaledDamage("1d4", "large")).toBe("2d4");
		expect(scaledDamage("1d6+1", "large")).toBe("1d8+1");
		expect(scaledDamage("1d12", "large")).toBe("2d6+1");
		expect(scaledDamage("1d12+1", "large")).toBe("2d6+2");
	});

	it("leaves entries with no die, and unscaled weapons, as printed", () => {
		expect(scaledDamage("+2 subdual", "small")).toBe("+2 subdual");
		expect(scaledDamage("1d6", "")).toBe("1d6");
	});

	it("moves the Size a step and narrows a Small weapon's wide threat range", () => {
		expect(scaledWeapon({ sizeCategory: "M", threatRange: 18 }, "small")).toEqual({ sizeCategory: "S", threatRange: 19 });
		expect(scaledWeapon({ sizeCategory: "M", threatRange: 19 }, "small")).toEqual({ sizeCategory: "S", threatRange: 20 });
		expect(scaledWeapon({ sizeCategory: "T", threatRange: 20 }, "small")).toEqual({ sizeCategory: "D", threatRange: 20 });
		expect(scaledWeapon({ sizeCategory: "M", threatRange: 19 }, "large")).toEqual({ sizeCategory: "L", threatRange: 19 });
	});
});

describe("weight from upgrades (p287, p318–321)", () => {
	it("applies each share in turn, rounded as the book says", () => {
		expect(upgradedWeight(6, [{ scale: 1.15, round: "up" }])).toBe(7);
		expect(upgradedWeight(7, [{ scale: 0.6, round: "down" }])).toBe(4);
		expect(upgradedWeight(15, [{ scale: 2 / 3, round: "down" }])).toBe(10);
		expect(upgradedWeight(8, [{ scale: 0.8, round: "up" }, { scale: 1.15, round: "up" }])).toBe(9);
		expect(upgradedWeight(8, [])).toBe(8);
	});
});

describe("what an item comes with", () => {
	it("splits counts and names", () => {
		expect(parseIncludes(["2 wetsuits and 2 SCUBA tanks"])).toEqual([
			{ count: 2, name: "wetsuits", text: "2 wetsuits" }, { count: 2, name: "SCUBA tanks", text: "2 SCUBA tanks" }
		]);
		expect(parseIncludes(["Gas mask"])).toEqual([{ count: 1, name: "Gas mask", text: "Gas mask" }]);
		expect(parseIncludes(["1 set of designer clothes and 1 bottle of champagne"]).map((part) => part.name)).toEqual(["designer clothes", "champagne"]);
	});

	it("finds each one's entry by its words, in any order", () => {
		const names = ["Helmet, racing", "Helmet, fire", "Flotation vest", "SCUBA tank", "Wetsuit", "Nomex underwear", "Helmet, hobbyist’s",
			"Emergency service package (police), kit", "Emergency service package (basic), kit", "Basic poison, lethal"].map((name) => ({ name }));
		expect(includedMatch("racing helmets", names)?.name).toBe("Helmet, racing");
		expect(includedMatch("flotation vests", names)?.name).toBe("Flotation vest");
		expect(includedMatch("Helmet, hobbyist’s", names)?.name).toBe("Helmet, hobbyist’s");
		expect(includedMatch("Police emergency service package", names)?.name).toBe("Emergency service package (police), kit");
		expect(includedMatch("wetsuits", names)?.name).toBe("Wetsuit");
		expect(includedMatch("doses of any Caliber I poison", names)).toBeNull();
		expect(includedMatch("champagne", names)).toBeNull();
	});

	it("finds every pack entry's inclusions that name an entry", () => {
		const all = ["armor", "gear", "upgrades", "vehicles", "weapons"].flatMap(entries);
		const missed = [];
		for (const doc of all) {
			for (const part of parseIncludes(doc.system?.includes ?? [])) {
				if (/common item|designer|champagne|poison/i.test(part.name)) continue;
				if (!includedMatch(part.name, all)) missed.push(`${doc.name}: ${part.text}`);
			}
		}
		expect(missed).toEqual([]);
	});
});

describe("a vehicle's footprint (p227)", () => {
	it("reads width by length in squares", () => {
		expect(footprintSquares("2×3")).toEqual({ width: 2, height: 3 });
		expect(footprintSquares("2×6, W7")).toEqual({ width: 2, height: 6 });
		expect(footprintSquares("")).toBeNull();
	});
});

describe("upgrade costs and install times", () => {
	it("halves personal tailoring on a Tuxedo liner, rounded up (p287)", () => {
		expect(installedCost({ name: "Personal tailoring", cost: 3 }, { name: "Tuxedo liner" })).toBe(2);
		expect(installedCost({ name: "Personal tailoring", cost: 3 }, { name: "Tactical vest" })).toBe(3);
		expect(installedCost({ name: "Weight reduction", cost: 1 }, { name: "Tuxedo liner" })).toBe(1);
	});

	it("reads the time from the table, 1 hour for armor that prints none (p287)", () => {
		expect(installTime({ target: "weapon", time: "30 min." })).toBe("30 min.");
		expect(installTime({ target: "armor", time: "" })).toBe("1 hour");
		expect(installTime({ target: "vehicle", time: "", variants: { ground: { time: "2 hours" } } }, "ground")).toBe("2 hours");
	});
});

describe("what an item may be tied to (F-065; Tables 4.60, 4.62, p214, p317, p322)", () => {
	const jhp = { type: "ammunition", availableFor: "any pistol, revolver, rifle, SMG, or machine gun" };
	it("offers ammunition only weapons its Available For allows", () => {
		expect(hostFits(jhp, { type: "weapon", ...weapon("servicePistol") })).toBe(true);
		expect(hostFits(jhp, { type: "weapon", ...weapon("shotgun") })).toBe(false);
		expect(hostFits(jhp, { type: "armor" })).toBe(false);
		// An entry the rules don't read leaves every weapon open.
		expect(hostFits({ type: "ammunition", availableFor: "special" }, { type: "weapon", ...weapon("shotgun") })).toBe(true);
	});
	it("offers a weapon upgrade only weapons it fits, never armor or a vehicle", () => {
		const sight = { type: "upgrade", target: "weapon", availableFor: "any firearm" };
		expect(hostFits(sight, { type: "weapon", ...weapon("servicePistol") })).toBe(true);
		expect(hostFits(sight, { type: "armor" })).toBe(false);
		expect(hostFits(sight, { type: "vehicle" })).toBe(false);
		expect(hostFits(sight, { type: "weapon", ...weapon("edged") })).toBe(false);
	});
	it("offers an armor upgrade armor and a helmet, and a vehicle upgrade vehicles", () => {
		const armor = { type: "upgrade", target: "armor" };
		expect(hostFits(armor, { type: "armor" })).toBe(true);
		expect(hostFits(armor, { type: "upgrade", target: "armor" })).toBe(true);
		expect(hostFits(armor, { type: "weapon", ...weapon("servicePistol") })).toBe(false);
		expect(hostFits({ type: "upgrade", target: "vehicle" }, { type: "vehicle" })).toBe(true);
		expect(hostFits({ type: "upgrade", target: "vehicle" }, { type: "armor" })).toBe(false);
	});
});

describe("limited upgrades (LUG, This Is My Rifle p4; F-063)", () => {
	it("refuse a rail, optic or underbarrel upgrade but for one the weapon came with", () => {
		const weapon = { id: "w", qualityList: [{ code: "LUG" }] };
		expect(limitedUpgradeBarred({ location: "rail" }, weapon)).toBe(true);
		expect(limitedUpgradeBarred({ location: "rail", includedWith: "w" }, weapon)).toBe(false);
		expect(limitedUpgradeBarred({ location: "barrel" }, weapon)).toBe(false);
		expect(limitedUpgradeBarred({ location: "rail" }, { id: "w", qualityList: [] })).toBe(false);
		expect(hostFits({ type: "upgrade", target: "weapon", availableFor: "any firearm", location: "optics" }, { type: "weapon", ...weapon, category: "servicePistol" })).toBe(false);
	});
});
