import { describe, expect, it } from "vitest";
import { deriveLoadout } from "../../module/rules/gear.js";
import { fittedRules, gearEntryOf } from "../../module/rules/gear-rules.js";

// M52: what the loadout makes of gear fit (Tables 4.60, 4.62, 4.80), scaled melee weapons (p302), tailoring on a
// Tuxedo liner (p287), what an item comes with, and fitted grips and stocks (p318).

const stored = { reserve: { picks: {}, items: 0, bonusPicks: 0, bonusItems: 0 }, teamPick: "", upgradeTrades: {}, commonItems: 0, missionItems: 0 };
const base = { stored, classPicks: { W: 2, S: 1 }, strength: 10, wisdom: 10, wisMod: 0, chaMod: 0, allegiance: "faction", missionCaliber: 2, possessions: 0 };
const item = (overrides) => ({ id: overrides.name, type: "gear", caliber: 1, category: "", source: "mission", weight: 0, quantity: 1, carried: true, ...overrides });
const rifle = (overrides = {}) => item({
	name: "rifle", type: "weapon", category: "W", weaponCategory: "assaultRifle", qualityList: [], size: "M", hands: 2, fireModes: ["S", "B", "F"],
	ammoOptions: [{ type: "magazine" }], errorRange: 1, locations: { optics: 1, rail: 1, underbarrel: 1 }, upgrades: 4, ...overrides
});
const upgrade = (name, overrides = {}) => item({ name, type: "upgrade", category: "W", caliber: 0, cost: 1, installedIn: "rifle", availableFor: "any firearm", location: "", ...overrides });
const keys = (loadout) => loadout.warnings.map((entry) => entry.key);

describe("gear fit in the loadout (Tables 4.60, 4.62, 4.80)", () => {
	it("warns of an upgrade made for another kind of weapon", () => {
		const loadout = deriveLoadout({ ...base, inventory: [rifle(), upgrade("speedloader", { availableFor: "any revolver" })] });
		expect(loadout.warnings).toContainEqual({ key: "spycraft.warnings.upgradeFit", data: { upgrade: "speedloader", weapon: "rifle", availableFor: "any revolver" } });
	});

	it("names the quality a weapon lacks, or has that it mustn't", () => {
		expect(keys(deriveLoadout({ ...base, inventory: [rifle(), upgrade("suppressor", { availableFor: "any firearm with the TBR quality" })] })))
			.toContain("spycraft.warnings.upgradeQuality");
		const cls = rifle({ qualityList: [{ code: "CLS", param: "" }] });
		expect(keys(deriveLoadout({ ...base, inventory: [cls, upgrade("stock", { availableFor: "any rifle or shotgun without the CLS quality" })] })))
			.toContain("spycraft.warnings.upgradeBarredQuality");
	});

	it("checks ammunition against the weapon it's for", () => {
		const ammo = item({ name: "shells", type: "ammunition", category: "W", caliber: 0, weapon: "rifle", availableFor: "any shotgun", ammoCost: { upgrades: 1, commonItems: null }, stockpiles: 0 });
		expect(keys(deriveLoadout({ ...base, inventory: [rifle(), ammo] }))).toContain("spycraft.warnings.upgradeFit");
	});

	it("keeps a limited upgrades weapon's rail, optic and underbarrel to what it came with (LUG, This Is My Rifle p4; F-063)", () => {
		const limited = rifle({ qualityList: [{ code: "LUG", param: "" }] });
		expect(keys(deriveLoadout({ ...base, inventory: [limited, upgrade("scope", { location: "optics" })] }))).toContain("spycraft.warnings.upgradeLimited");
		expect(keys(deriveLoadout({ ...base, inventory: [limited, upgrade("scope", { location: "optics", includedWith: "rifle" })] }))).not.toContain("spycraft.warnings.upgradeLimited");
		expect(keys(deriveLoadout({ ...base, inventory: [limited, upgrade("sling")] }))).not.toContain("spycraft.warnings.upgradeLimited");
	});

	it("bars weapon upgrades from launchers (p317)", () => {
		const launcher = rifle({ weaponCategory: "rocketLauncher", locations: null });
		expect(keys(deriveLoadout({ ...base, inventory: [launcher, upgrade("scope")] }))).toContain("spycraft.warnings.upgradeBarred");
	});

	it("takes 1 upgrade in each location", () => {
		const fine = deriveLoadout({ ...base, inventory: [rifle(), upgrade("scope", { location: "optics" }), upgrade("laser", { location: "rail" })] });
		expect(keys(fine)).not.toContain("spycraft.warnings.upgradeLocation");
		const crowded = deriveLoadout({ ...base, inventory: [rifle(), upgrade("scope", { location: "optics" }), upgrade("night sight", { location: "optics" })] });
		expect(crowded.warnings).toContainEqual({ key: "spycraft.warnings.upgradeLocation", data: { weapon: "rifle", location: "optics", used: 2, allowed: 1 } });
	});

	it("lets NUL's flexible underbarrel take a second rail upgrade (p304)", () => {
		const nul = rifle({ qualityList: [{ code: "NUL", param: "1R/1U" }] });
		const loadout = deriveLoadout({ ...base, inventory: [nul, upgrade("laser", { location: "rail" }), upgrade("light", { location: "rail" })] });
		expect(keys(loadout)).not.toContain("spycraft.warnings.upgradeLocation");
	});
});

describe("what upgrades cost in the loadout", () => {
	it("charges a Large-scale melee weapon 1 more upgrade (p302)", () => {
		const sword = item({ name: "sword", type: "weapon", category: "W", weaponCategory: "edged", scale: "large", upgrades: 0 });
		expect(deriveLoadout({ ...base, inventory: [sword] }).upgrades.W.used).toBe(1);
		expect(deriveLoadout({ ...base, inventory: [{ ...sword, scale: "" }] }).upgrades.W.used).toBe(0);
	});

	it("halves personal tailoring on a Tuxedo liner, rounded up (p287)", () => {
		const liner = item({ name: "Tuxedo liner", id: "liner", type: "armor", category: "S", upgrades: 0 });
		const tailoring = item({ name: "Personal tailoring", type: "upgrade", category: "S", caliber: 0, cost: 3, installedIn: "liner" });
		expect(deriveLoadout({ ...base, inventory: [liner, tailoring] }).upgrades.S.used).toBe(2);
	});
});

describe("what an item comes with", () => {
	it("costs no pick and isn't held to the Caliber", () => {
		const suit = item({ name: "NBC gear", type: "armor", category: "S", caliber: 2 });
		const mask = item({ name: "Gas mask", type: "gear", category: "S", caliber: 3, includedWith: "NBC gear" });
		const loadout = deriveLoadout({ ...base, inventory: [suit, mask] });
		expect(loadout.picks.total.spent).toBe(1);
		expect(loadout.tooHigh).toEqual([]);
	});

	it("counts once its host is gone", () => {
		const mask = item({ name: "Gas mask", type: "gear", category: "S", caliber: 1, includedWith: "gone" });
		expect(deriveLoadout({ ...base, inventory: [mask] }).picks.total.spent).toBe(1);
	});
});

describe("fitted grips and stocks (p318)", () => {
	const rules = [
		{ kind: "modifier", roll: "attack", value: 1, fitted: "owner" },
		{ kind: "modifier", roll: "attack", value: -2, fitted: "other" },
		{ kind: "note", text: "always" }
	];

	it("keep the bonus for the one they're fitted to and the penalty for anyone else", () => {
		expect(fittedRules(rules, false).map((rule) => rule.value ?? rule.text)).toEqual([1, "always"]);
		expect(fittedRules(rules, true).map((rule) => rule.value ?? rule.text)).toEqual([-2, "always"]);
		expect(fittedRules([{ kind: "note" }], true)).toHaveLength(1);
	});

	it("read whose they are from the item", () => {
		const entry = (foreign) => gearEntryOf({ id: "grip", type: "upgrade", name: "Custom grip", system: { rules, foreign } });
		expect(entry(false).rules.map((rule) => rule.value ?? rule.text)).toEqual([1, "always"]);
		expect(entry(true).rules.map((rule) => rule.value ?? rule.text)).toEqual([-2, "always"]);
	});
});
