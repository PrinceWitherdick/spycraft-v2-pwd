/**
 * Gear the audit found missing: automatic grenade launchers (Table 4.57 Ω, p272), the bows' optic mount (p319–320),
 * tactical goggles (p287–288), the 81mm illumination round's blast (Table 4.62, p277), vehicles' maximum depths and
 * footnotes (Tables 4.24–4.27, p243–246), convertible and compatible firearms (p307–311), the sample Common Items
 * (p214) and the Net Worth divisor (p223). Page numbers are PDF pages.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { bookAliases } from "../../module/rules/book-aliases.js";
import { COMMON_ITEM_SAMPLES, commonItemSuggestions } from "../../module/rules/common-items.js";
import { NET_WORTH_SCALES, netWorthMoney } from "../../module/rules/campaign-qualities.js";
import { shotsUsed } from "../../module/rules/combat.js";
import { needsMount, weaponHandling } from "../../module/rules/field-gear.js";
import { DR_ONLY, wornProtection } from "../../module/rules/gear.js";
import { parseAmmo, parsePair, parseQualities, parseVehicleSize, vehicleMaxDepth } from "../../module/rules/gear-codes.js";
import { footprintSquares, hostFits, locationsOverfilled, opticMountTakes, weaponFit } from "../../module/rules/gear-fit.js";
import { upgradeEffects, upgradedWeapon } from "../../module/rules/gear-rules.js";
import { NET_WORTH_DIVISORS, startingNetWorth } from "../../module/rules/wealth.js";
import { weaponQuirks } from "../../module/rules/weapon-quirks.js";
import { maxDepthCell, speedCell } from "../../scripts/parse/gear.js";

const pack = (dir, file) => JSON.parse(fs.readFileSync(`packs/src/${dir}/${file}.json`, "utf8"));
const rulesOf = (dir, file) => pack(dir, file).system.rules ?? [];

describe("automatic grenade launchers (Table 4.57 Ω, p272)", () => {
	const launchers = ["rsa-ags-17-30mm-cal5", "saco-mk-19-40mm-cal5"];

	it("fire only from the tripod or a vehicle", () => {
		for (const file of launchers) {
			const handling = weaponHandling(upgradeEffects([], { own: rulesOf("weapons", file) }));
			expect(handling.mountOnly).toBe(true);
			expect(needsMount({ category: "grenadeLauncher", handling })).toBe(true);
			expect(needsMount({ category: "grenadeLauncher", handling, installedIn: "truck" })).toBe(false);
		}
		// Other grenade launchers fire from the shoulder.
		expect(needsMount({ category: "grenadeLauncher", handling: weaponHandling({}) })).toBe(false);
		expect(needsMount({ category: "hmg" })).toBe(true);
	});

	it("fire in Single-Shot, Burst or Full Auto", () => {
		for (const file of launchers) {
			const doc = pack("weapons", file);
			const effects = upgradeEffects([], { own: doc.system.rules });
			const upgraded = upgradedWeapon({ category: "grenadeLauncher", qualityList: parseQualities(doc.system.qualities) }, effects);
			expect(upgraded.fireModes).toEqual(["S", "B", "F"]);
		}
		expect(upgradedWeapon({ category: "grenadeLauncher", qualityList: [] }, {}).fireModes).toEqual(["S"]);
	});

	it("use 1 shot a volley or square, not 3", () => {
		for (const file of launchers) expect(weaponQuirks(upgradeEffects([], { own: rulesOf("weapons", file) })).volleyShots).toBe(1);
		expect(weaponQuirks({}).volleyShots).toBe(0);
		expect(shotsUsed({ action: "autofire", volleys: 4, volleyShots: 1 })).toBe(4);
		expect(shotsUsed({ action: "strafe", volleys: 5, volleyShots: 1 })).toBe(5);
		expect(shotsUsed({ action: "autofire", volleys: 4 })).toBe(12);
		expect(shotsUsed({ action: "strafe", volleys: 5 })).toBe(15);
		// Only volleys change: a Burst still spends its 3.
		expect(shotsUsed({ trick: "burst", volleyShots: 1 })).toBe(3);
	});

	it("leaves the man-portable QLB06 alone (Bag Full of Guns: Dragon's Fury p6: semi-automatic, with no such note)", () => {
		const effects = upgradeEffects([], { own: rulesOf("weapons", "qlb06-automatic-grenade-launcher-35mm-grenade-cal5") });
		expect(weaponHandling(effects).mountOnly).toBe(false);
		expect(weaponQuirks(effects).volleyShots).toBe(0);
	});
});

describe("the bows' optic mount (p319)", () => {
	const mount = pack("upgrades", "optic-mount-bows-only");
	const bow = (effects = {}) => {
		const doc = pack("weapons", "bow-long-cal1");
		const upgraded = upgradedWeapon({ category: doc.system.category, subCategory: doc.system.subCategory, qualityList: parseQualities(doc.system.qualities) }, effects);
		return { type: "weapon", name: doc.name, category: doc.system.category, subCategory: doc.system.subCategory, qualityList: upgraded.qualityList, locations: upgraded.locations };
	};
	const sight = pack("upgrades", "sight-red-dot");
	const asUpgrade = (doc) => ({ type: "upgrade", target: doc.system.target, availableFor: doc.system.availableFor, location: doc.system.location });

	it("is an upgrade for bows alone, with only what the book gives", () => {
		expect(mount.system.source).toBe("Spycraft 2.0 Rulebook p319");
		expect(mount.system.availableFor).toBe("any bow");
		expect(weaponFit("any bow", bow()).fits).toBe(true);
		expect(weaponFit("any bow", { name: "Crossbow, light", category: "exoticHurled", subCategory: "TW" }).fits).toBe(false);
		expect(hostFits(asUpgrade(mount), bow())).toBe(true);
		// No cost, time or street value is printed for it.
		expect([mount.system.cost, mount.system.time, mount.system.streetValue]).toEqual([0, "", ""]);
	});

	it("lets the bow take 1 firearm optics upgrade", () => {
		expect(bow().locations).toBeNull();
		expect(hostFits(asUpgrade(sight), bow())).toBe(false);
		const mounted = bow(upgradeEffects([{ rules: mount.system.rules }]));
		expect(mounted.locations).toEqual({ optics: 1, rail: 0, underbarrel: 0 });
		expect(opticMountTakes(asUpgrade(sight), mounted)).toBe(true);
		expect(hostFits(asUpgrade(sight), mounted)).toBe(true);
		// One, and only for the optics location.
		expect(locationsOverfilled(mounted.locations, ["optics", "optics"])).toEqual([{ location: "optics", used: 2, allowed: 1 }]);
		expect(hostFits({ ...asUpgrade(pack("upgrades", "bipod")) }, mounted)).toBe(false);
		// A crossbow isn't a bow.
		expect(opticMountTakes(asUpgrade(sight), { category: "exoticHurled", subCategory: "TW", locations: { optics: 1 } })).toBe(false);
	});

	it("reads a crossbow by its name, as Table 4.35 prints it the thrown sub-category (p254)", () => {
		const crossbow = { name: "Crossbow, heavy", category: "exoticHurled", subCategory: "TW" };
		expect(weaponFit("any bow or crossbow", crossbow).fits).toBe(true);
		expect(weaponFit("any bow or crossbow", { name: "Blowgun", category: "exoticHurled", subCategory: "TW" }).fits).toBe(false);
		expect(weaponFit("any bow or crossbow", bow()).fits).toBe(true);
	});
});

describe("tactical goggles (p287)", () => {
	const goggles = pack("upgrades", "tactical-goggles");

	it("are other protective gear with only what the book gives: no table row, so no DR or cost", () => {
		expect(goggles.system.source).toBe("Spycraft 2.0 Rulebook p287");
		expect(goggles.system.target).toBe("armor");
		expect(goggles.system.slot).toBe("other");
		expect([goggles.system.damageReduction, goggles.system.cost, goggles.system.weight, goggles.system.streetValue]).toEqual(["", 0, 0, ""]);
	});

	it("keep their DR for attacks at the eyes: out of the total, and out of a Called Shot's", () => {
		expect(upgradeEffects([], { own: goggles.system.rules }).drOnly).toEqual({ against: "eyes" });
		expect(DR_ONLY).toEqual(["calledShot", "eyes"]);
		const vest = { type: "P", dr: { melee: 2, ranged: 3 } };
		// With a DR the GC has entered for them.
		const worn = wornProtection([vest, { type: "", dr: { melee: 2, ranged: 2 }, drOnly: "eyes" }]);
		expect(worn.dr).toEqual({ melee: 2, ranged: 3 });
		expect(worn.calledShotDr).toEqual({ melee: 0, ranged: 0 });
		// Tactical glasses' counts against every Called Shot (M137).
		expect(wornProtection([vest, { type: "", dr: { melee: 2, ranged: 2 }, drOnly: "calledShot" }]).calledShotDr).toEqual({ melee: 2, ranged: 2 });
	});
});

describe("the 81mm illumination round's blast (Table 4.62, p277)", () => {
	it("reads the misprinted \"BLS 7550 ft.\" as 750 ft., between the 60mm round's and the Carl Gustav's", () => {
		const feet = (file) => Number(pack("upgrades", file).system.qualities.match(/BLS \(([\d,]+) ft\./)[1].replace(",", ""));
		expect(feet("40mm-illumination")).toBe(400);
		expect(feet("60mm-illumination")).toBe(550);
		expect(feet("81mm-illumination")).toBe(750);
		expect(feet("carl-gustav-illumination")).toBe(1000);
		// The other illumination round burning 5d6 rounds lights the same radius (Table 4.29, p248).
		const artillery = pack("upgrades", "illumination-ammo-artillery-120mm");
		expect(artillery.system.damage).toContain("5d6");
		expect(pack("upgrades", "81mm-illumination").system.damage).toContain("5d6");
		expect(feet("illumination-ammo-artillery-120mm")).toBe(750);
	});
});

describe("Dragon's Fury's launcher rounds in the book reader (Bag Full of Guns: Dragon's Fury p6, p10)", () => {
	it("looks each round up under the weapon whose paragraph names it, the book's only text for it", () => {
		for (const name of ["35mm HE", "35mm HE-DP", "35mm HE-I"]) {
			expect(bookAliases("bfog-dragons-fury", name)).toEqual(["Poly Technologies Ltd. QLB06 35mm Anti-Materiel Grenade Launcher"]);
		}
		for (const name of ["50mm high explosive", "50mm smoke", "50mm white phosphorous"]) {
			expect(bookAliases("bfog-dragons-fury", name)).toEqual(["NORINCO QLT-89 Mortar"]);
		}
		// The riot rounds keep their own heading.
		expect(bookAliases("bfog-dragons-fury", "35mm tear gas")).toEqual(["Riot Control Grenades"]);
	});
});

describe("vehicles' footnotes (Tables 4.20, 4.24–4.27, p241–246)", () => {
	const vehicle = (file) => pack("vehicles", file).system;

	it("reads a submarine's maximum depth out of its Size cell, apart from its footprint (Table 4.27 *, p246)", () => {
		expect(parseVehicleSize("H (2×13, 500 ft.)")).toEqual({ size: "H", footprint: "2×13", maxDepth: 500 });
		expect(parseVehicleSize("H (2×5, 15,000 ft.)")).toEqual({ size: "H", footprint: "2×5", maxDepth: 15000 });
		// A draft, a wingspan and a plain footprint are no depth.
		expect(parseVehicleSize("L (2×4, D 1 ft.)")).toEqual({ size: "L", footprint: "2×4, D 1 ft.", maxDepth: null });
		expect(parseVehicleSize("G (5×41, W17)")).toEqual({ size: "G", footprint: "5×41, W17", maxDepth: null });
		expect(parseVehicleSize("L (2×3)")).toEqual({ size: "L", footprint: "2×3", maxDepth: null });
		expect(footprintSquares(parseVehicleSize("E (8×115, 1,200 ft.)").footprint)).toEqual(footprintSquares("8×115"));
	});

	it("gives each submarine and the submersible sled a maximum depth of its own", () => {
		const depths = {
			"drone-rov-cal2": 3000, "mini-sub-cal2": 500, "deep-sea-research-sub-cal4": 15000, "rescue-sub-cal4": 5000,
			"attack-submarine-diesel-cal5": 1500, "attack-submarine-nuclear-rep": 1500, "ballistic-missile-submarine-rep": 1200,
			// Table 4.24 †, p244: its Size cell prints none.
			"submersible-sled-cal1": 120
		};
		for (const [file, feet] of Object.entries(depths)) {
			const system = vehicle(file);
			expect(vehicleMaxDepth(system.maxDepth, system.size), file).toBe(feet);
		}
		expect(vehicle("submersible-sled-cal1").size).toBe("M (1×2)");
		// A vehicle made before the column still reads its Size cell; a boat has none.
		expect(vehicleMaxDepth("", "H (2×13, 500 ft.)")).toBe(500);
		expect(vehicleMaxDepth("", vehicle("assault-boat-cal1").size)).toBeNull();
		expect(vehicleMaxDepth(undefined, "")).toBeNull();
	});

	it("reads the notes for the parser's cells", () => {
		expect(maxDepthCell("H (2×13, 500 ft.)", [{ field: "size", text: "This is the vehicle’s maximum depth." }])).toBe("500 ft.");
		expect(maxDepthCell("M (1×2)", [{ field: "size", text: "This vehicle can travel to a maximum depth of 120 ft." }])).toBe("120 ft.");
		expect(maxDepthCell("L (2×4, D 1 ft.)", [])).toBe("");
		const wind = [{ field: "accelerationTurning", text: "Per the wind (see page 295)." }, { field: "mph", text: "Per the wind (see page 295)." }];
		expect(speedCell("/0", wind, "accelerationTurning")).toBe("Wind/0");
		expect(speedCell("", wind, "mph")).toBe("Wind");
		expect(speedCell("", [{ field: "mph", text: "Per the Acrobatics/Skydiving check (see page 108)." }], "mph")).toBe("Skydiving");
		expect(speedCell("0/2", [], "accelerationTurning")).toBe("0/2");
		expect(speedCell("10/20", wind, "mph")).toBe("10/20");
	});

	it("shows the pointer where a speed cell prints no number", () => {
		expect(vehicle("hot-air-balloon-cal1").accelerationTurning).toBe("Wind/0");
		expect(vehicle("hot-air-balloon-cal1").mph).toBe("Wind");
		for (const file of ["sailboat-coastal-cal1", "sailboat-inland-cal1"]) expect(vehicle(file).accelerationTurning).toBe("Wind/1");
		for (const file of ["sailboat-ocean-cal2", "sailing-ship-clipper-cal3", "sailing-ship-schooner-cal3"]) expect(vehicle(file).accelerationTurning).toBe("Wind/0");
		// Table 4.25 prints the racing yacht's with the inflatable note's mark, a misprint for the wind's.
		expect(vehicle("yacht-racing-cal2").accelerationTurning).toBe("Wind/3");
		for (const file of ["hang-glider-x2-cal1", "parachute-aerobatic-cal1", "parachute-standard-cal1", "parachute-tandem-cal1"]) expect(vehicle(file).mph).toBe("Skydiving");
		// Every one the wind moves has the wind-powered quality, and the pointer still reads as no number.
		for (const file of ["hot-air-balloon-cal1", "sailboat-coastal-cal1", "yacht-racing-cal2", "sailing-ship-clipper-cal3"]) {
			expect(parseQualities(vehicle(file).qualities).some((quality) => quality.code === "WND"), file).toBe(true);
			expect(parsePair(vehicle(file).accelerationTurning)[0]).toBeNull();
		}
		expect(parsePair(vehicle("yacht-racing-cal2").accelerationTurning)).toEqual([null, 3]);
		expect(parsePair(vehicle("parachute-standard-cal1").mph)).toEqual([null, null]);
	});

	it("records the assault boat's inflation (Table 4.25 *, p244)", () => {
		const notes = rulesOf("vehicles", "assault-boat-cal1").filter((rule) => rule.kind === "note").map((rule) => rule.text);
		expect(notes.some((text) => /3 minutes/.test(text))).toBe(true);
	});
});

describe("convertible and compatible firearms (p307–311)", () => {
	const notes = (file) => rulesOf("weapons", file).filter((rule) => rule.kind === "note").map((rule) => rule.text).join(" ");

	it("notes the Steyr AUG's 10-minute conversions and the DSR-1's 1-minute barrel change (p310)", () => {
		expect(notes("steyr-aug-5-56x45mm-nato-cal3")).toMatch(/Carbine.*Para.*Hbar.*10 minutes/);
		for (const file of ["steyr-aug-carbine-5-56x45mm-nato-cal3", "steyr-aug-para-9mm-p-cal2", "steyr-aug-hbar-5-56x45mm-nato-cal4"]) expect(notes(file)).toMatch(/10 minutes/);
		for (const file of ["amp-dsr-1-300-winchester-cal3", "amp-dsr-1-338-laupa-cal3", "amp-dsr-1-7-62x51mm-nato-cal3", "amp-dsr-1-7-62x51mm-nato-subsonic-cal3"]) {
			expect(notes(file)).toMatch(/1 minute/);
		}
	});

	it("notes whose magazines, ammunition and parts fit whose (p307–308, p311)", () => {
		// The magazines the 93R and the KBU-88 borrow are ammunition choices their rows already print.
		expect(parseAmmo(pack("weapons", "beretta-93r-9mm-p-cal1").system.ammo).map((option) => option.code)).toContain("15M4");
		expect(parseAmmo(pack("weapons", "beretta-92-9mm-p-cal1").system.ammo)[0].shots).toBe(15);
		expect(notes("beretta-93r-9mm-p-cal1")).toMatch(/Beretta 92.*15-shot/);
		expect(parseAmmo(pack("weapons", "norinco-kbu-88-5-8x42mm-cal3").system.ammo).map((option) => option.code)).toContain("30M2");
		expect(parseAmmo(pack("weapons", "norinco-qbz-95-5-8x42mm-cal3").system.ammo)[0].shots).toBe(30);
		expect(notes("norinco-kbu-88-5-8x42mm-cal3")).toMatch(/QBZ-95.*30-shot/);
		const glocks = {
			"glock-26-9mm-p-cal2": /Glock 17 and Glock 18/, "glock-27-40-s-w-cal2": /Glock 22 and Glock 24/, "glock-29-10mm-acp-cal2": /Glock 20/,
			"glock-30-45-acp-cal2": /Glock 21/, "glock-33-357-sig-cal2": /Glock 31/, "glock-28-380-acp-cal1": /no other Glock/
		};
		for (const [file, partner] of Object.entries(glocks)) expect(notes(file), file).toMatch(partner);
		// Each pair fires the same cartridge.
		const cartridge = (file) => pack("weapons", file).name.split(", ")[1];
		expect(cartridge("glock-26-9mm-p-cal2")).toBe(cartridge("glock-17-9mm-p-cal2"));
		expect(cartridge("glock-27-40-s-w-cal2")).toBe(cartridge("glock-22-40-s-w-cal2"));
		expect(cartridge("glock-29-10mm-acp-cal2")).toBe(cartridge("glock-20-10mm-acp-cal2"));
		expect(cartridge("glock-30-45-acp-cal2")).toBe(cartridge("glock-21-45-acp-cal2"));
		expect(cartridge("glock-33-357-sig-cal2")).toBe(cartridge("glock-31-357-sig-cal2"));
	});
});

describe("the sample Common Items (p214–215)", () => {
	const names = JSON.parse(fs.readFileSync("languages/en.json", "utf8")).spycraft.loadout.commonSamples;

	it("names every sample in languages/en.json, and nothing else", () => {
		expect(Object.keys(names).sort()).toEqual([...COMMON_ITEM_SAMPLES].sort());
		expect(new Set(COMMON_ITEM_SAMPLES).size).toBe(COMMON_ITEM_SAMPLES.length);
		expect(COMMON_ITEM_SAMPLES.length).toBeGreaterThanOrEqual(90);
		for (const name of Object.values(names)) expect(name.trim()).not.toBe("");
		// The five with rules of their own (p214) are in the gear pack; three of them are on the list.
		for (const key of ["binoculars", "flashlight", "torchesX5"]) expect(COMMON_ITEM_SAMPLES).toContain(key);
		// What the book counts out by the Common Item keeps its number.
		expect(names.matches1Box).toBe("Matches (1 box)");
		expect(names.zipTiesX20).toBe("Zip ties (×20)");
	});

	it("suggests them in order, without those already listed", () => {
		const all = commonItemSuggestions((key) => names[key]);
		expect(all).toHaveLength(COMMON_ITEM_SAMPLES.length);
		expect(all).toEqual([...all].sort((a, b) => a.localeCompare(b)));
		const left = commonItemSuggestions((key) => names[key], ["Compass", " duct tape "]);
		expect(left).not.toContain("Compass");
		expect(left).not.toContain("Duct tape");
		expect(left).toHaveLength(COMMON_ITEM_SAMPLES.length - 2);
	});
});

describe("the Net Worth divisor (sidebar p223, note p442)", () => {
	it("offers the numbers the book names: 5, 10, 100 or 1,000", () => {
		expect(NET_WORTH_DIVISORS).toEqual([1, 5, 10, 100, 1000]);
		expect(NET_WORTH_SCALES).toEqual(NET_WORTH_DIVISORS);
		expect(NET_WORTH_DIVISORS.map((scale) => startingNetWorth(scale))).toEqual([100000, 20000, 10000, 1000, 100]);
		// Any other number is the standard scale.
		expect(startingNetWorth(7)).toBe(100000);
		expect(netWorthMoney(1, 5)).toBe(0.2);
		expect(netWorthMoney(1, 10)).toBe(0.1);
		expect(netWorthMoney(1, 7)).toBe(1);
	});

	it("has a setting choice for each", () => {
		const settings = fs.readFileSync("module/settings.js", "utf8");
		const words = JSON.parse(fs.readFileSync("languages/en.json", "utf8")).spycraft.settings.netWorthScale;
		const keys = { 1: "standard", 5: "fifth", 10: "tenth", 100: "hundredth", 1000: "thousandth" };
		for (const scale of NET_WORTH_DIVISORS) {
			expect(settings).toContain(`${scale}: "spycraft.settings.netWorthScale.${keys[scale]}"`);
			expect(words[keys[scale]]).toBeTruthy();
		}
	});
});

describe("small notes (p313–314, p321)", () => {
	const notes = (dir, file) => rulesOf(dir, file).filter((rule) => rule.kind === "note").map((rule) => rule.text).join(" ");

	it("notes how high a Bouncing Betty springs (p314)", () => {
		expect(notes("weapons", "mine-bouncing-betty-cal2")).toMatch(/1d4\+2 ft\./);
	});

	it("keeps the DShK's carriage, the patrol sling and the tactical flashlight as the book gives them", () => {
		expect(notes("weapons", "rsa-dshk-12-7x109mm-russian-cal4")).toMatch(/Small wheeled carriage.*half your Speed \(rounded down\)/);
		expect(notes("upgrades", "sling-patrol")).toMatch(/1 half action/);
		expect(notes("upgrades", "tactical-flashlight-visible")).toMatch(/20 ft\..*1 free action/);
	});
});
