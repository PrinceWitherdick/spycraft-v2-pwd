/**
 * M120: gear picks and the loadout. What only Reputation or Net Worth buys (p227, p229–246), Table 4.10's three-way
 * split (p231), armor's trade-down (p234–235), trauma plates (p235, p288), mounts' upgrades (p238), repeated upgrades
 * (p214), kits' Sizes (p215–217), the security drone's recharge (p233), tractor-trailers (p240), Lifestyle's options
 * (p218), the sample Common Items (p214), a lodging's false name (p285) and Detention (p288). Page numbers are PDF
 * pages (printed page + 2).
 */
import { describe, expect, it } from "vitest";
import { readPack } from "../../scripts/files.js";
import { FRESH_POWER, batteryStatus, parseBattery, restedPower, selfRecharging, settleRoll, switchOff, switchOn } from "../../module/rules/battery.js";
import { CHECKS } from "../../module/rules/checks-table.js";
import { EFFECTS, ruleEffects, sourceRules } from "../../module/rules/feat-rules.js";
import { parseSizeName } from "../../module/rules/gear-codes.js";
import { gearKindOf } from "../../module/rules/gear-kinds.js";
import { GEAR_MARK_FIELDS, GEAR_RULE_FIELDS, upgradeEffects } from "../../module/rules/gear-rules.js";
import {
	ARMOR_TRADE_DOWN_UPGRADES, PICK_MODES, REPEATABLE_UPGRADES, TRIPLE_SPLIT, deriveLoadout, isPickable, isTraumaPlates, pickModeCaliber, picksUsed,
	repeatedUpgrades, tradeDown, tradeDownUpgrades, upgradeTitle
} from "../../module/rules/gear.js";
import { penaltyWithout, senseCheck, senseConditions, senseRange } from "../../module/rules/map-reading.js";
import { freePickChoices, freePickFits } from "../../module/rules/requested-gear.js";
import { DETENTION, LODGING_NAME, detention, lodgingNameCheck, supportKind } from "../../module/rules/resource-picks.js";
import {
	NO_UPGRADE_TYPE, OPTION_UPGRADES, TRAILER_KINDS, TRAILER_MAX, TRAILER_SLOTS, optionKey, optionUpgrades, optionedColumns, trailerLimit, trailersTaken,
	upgradeMisfit, upgradeMisfits
} from "../../module/rules/vehicle-upgrades.js";
import {
	HOME_SLOTS, homeChoices, lifestyleHomes, lifestyleOptions, parseStandingCost, personalVehicles, standingCostText
} from "../../module/rules/wealth.js";

const pack = (name) => [...readPack(name).values()].filter((doc) => doc._key.startsWith("!items!"));
const GEAR = pack("gear");
const GADGETS = pack("gadgets");
const ARMOR = pack("armor");
const VEHICLES = pack("vehicles");
const UPGRADES = pack("upgrades");
const named = (docs, name) => docs.find((doc) => doc.name === name);
const FOLDERS = Object.fromEntries(["gear", "gadgets", "vehicles"].map((name) => [name,
	new Map([...readPack(name).values()].filter((doc) => doc._key.startsWith("!folders!")).map((doc) => [doc._id, doc.name]))]));
const folders = (name) => FOLDERS[name];

/** A loadout input with nothing in it, at Caliber III. */
const base = {
	stored: { reserve: { picks: {}, items: 0, bonusPicks: 0, bonusItems: 0 }, teamPick: "", upgradeTrades: {}, commonItems: 0, missionItems: 0 },
	classPicks: { G: 2, S: 2, V: 2, W: 2, E: 1, T: 1, R: 1 }, strength: 12, wisdom: 12, wisMod: 1, chaMod: 0, allegiance: "faction", missionCaliber: 3, possessions: 3
};
let nextId = 0;
const item = (data) => ({ id: `item${nextId++}`, type: "gear", caliber: 1, category: "", source: "", weight: 0, quantity: 1, carried: false, ...data });
const keys = (loadout) => loadout.warnings.map((warning) => warning.key);

describe("what only Reputation or Net Worth buys (p227)", () => {
	it("reads a cost as the pick tables print it, and a vehicle's Reputation alone (p229, p242)", () => {
		expect(parseStandingCost("15/$750,000")).toEqual({ reputation: 15, netWorth: 750000 });
		expect(parseStandingCost("300/$15,000,000")).toEqual({ reputation: 300, netWorth: 15000000 });
		// The vehicle tables give the Reputation; the Net Worth is that × $50,000 (p242).
		expect(parseStandingCost("40")).toEqual({ reputation: 40, netWorth: 2000000 });
		expect(parseStandingCost("")).toBeNull();
		expect(parseStandingCost("—")).toBeNull();
		expect(standingCostText(15)).toBe("15/$750,000");
		expect(standingCostText(0)).toBe("");
	});

	it("marks every entry of the sections after Caliber V, with its cost (p229–246)", () => {
		const only = (docs) => docs.filter((doc) => doc.system.reputationOnly);
		expect(only(GEAR)).toHaveLength(34);
		expect(only(GADGETS)).toHaveLength(5);
		expect(only(VEHICLES)).toHaveLength(18);
		for (const doc of [...only(GEAR), ...only(GADGETS), ...only(VEHICLES)]) {
			expect(parseStandingCost(doc.system.reputation), doc.name).not.toBeNull();
		}
		const cost = (docs, name) => parseStandingCost(docs.find((doc) => doc.name === name && doc.system.reputationOnly).system.reputation);
		// Table 4.26's battleship is "40/5": 40 Reputation and 5 upgrades (p245).
		expect(cost(VEHICLES, "Battleship")).toEqual({ reputation: 40, netWorth: 2000000 });
		expect(named(VEHICLES, "Battleship").system.upgrades).toBe(5);
		expect(cost(VEHICLES, "Attack submarine, nuclear")).toEqual({ reputation: 50, netWorth: 2500000 });
		expect(cost(VEHICLES, "Bomber, supersonic")).toEqual({ reputation: 15, netWorth: 750000 });
		expect(named(VEHICLES, "Bomber, supersonic").system.upgrades).toBe(3);
		// "20/—": 20 Reputation and no upgrades (p245).
		expect(cost(VEHICLES, "Cruise ship")).toEqual({ reputation: 20, netWorth: 1000000 });
		expect(named(VEHICLES, "Cruise ship").system.upgrades).toBe(0);
		expect(cost(GADGETS, "Sensor mask")).toEqual({ reputation: 12, netWorth: 600000 });
		expect(cost(GADGETS, "Weather control, apocalyptic")).toEqual({ reputation: 500, netWorth: 25000000 });
		expect(cost(GEAR, "Translator")).toEqual({ reputation: 2, netWorth: 100000 });
		expect(cost(GEAR, "SATCOM Terminal (×2, encrypted)")).toEqual({ reputation: 25, netWorth: 1250000 });
	});

	it("keeps a Mechanism's cost out of its street value, and leaves a vehicle its own (p231, p245)", () => {
		expect(named(GADGETS, "Sensor mask").system.streetValue).toBe("");
		expect(named(VEHICLES, "Battleship").system.streetValue).toBe("R$2 billion");
	});

	it("marks nothing in Calibers I–V", () => {
		for (const doc of [...GEAR, ...GADGETS, ...VEHICLES]) {
			if (!doc.system.reputationOnly) continue;
			expect(folders(doc.type === "vehicle" ? "vehicles" : doc.type === "mechanism" ? "gadgets" : "gear").get(doc.folder), doc.name).toBe("Reputation/Net Worth Only");
		}
	});

	it("is no free pick's to bring either, though its name is a Caliber V pick's too (p20, p41, p227)", () => {
		const now = { missionCaliber: 5 };
		// Wildcard Gear's Electronic gear up to the mission's Caliber (p41): the Caliber V software, never the Power Rating 8 one.
		const electronic = { categories: ["E"], upToMission: true };
		const software = GEAR.filter((doc) => doc.name === "Software, Virus");
		expect(software.filter((doc) => doc.system.reputationOnly)).toHaveLength(1);
		expect(software.filter((doc) => freePickFits(doc, electronic, now)).map((doc) => doc.system.reputationOnly)).not.toContain(true);
		expect(GEAR.filter((doc) => freePickFits(doc, electronic, now)).length).toBeGreaterThan(10);
		// A pick that names its item at the mission's Caliber finds the one a pick buys, not its namesake past Caliber V.
		const named = freePickChoices(GEAR, { name: "Smuggling", atMission: true }, now);
		expect(named.map((doc) => [doc.system.caliber, doc.system.reputationOnly])).toEqual([[5, false]]);
		for (const doc of [...GEAR, ...GADGETS, ...VEHICLES].filter((entry) => entry.system.reputationOnly)) {
			expect(freePickFits(doc, { upToMission: true }, now), doc.name).toBe(false);
		}
	});

	it("is brought by a free pick that names it (p26, p38, p50; F-197, F-326)", () => {
		const now = { missionCaliber: 2 };
		// Eye in the Sky's keyhole reconnaissance and the Playboy's gaggle of civilians are only Reputation entries.
		for (const name of ["Reconnaissance, keyhole", "Civilians, gaggle"]) {
			const found = freePickChoices(GEAR, { name, caliber: 5 }, now);
			expect(found.map((doc) => [doc.name, doc.system.reputationOnly]), name).toEqual([[name, true]]);
		}
		// Trap Door: a dossier or cover identity up to half the class level's Power Rating, those past Caliber V's from
		// Level 11 (Power Rating 6 and up) and Level 17 (9 and up).
		const trapDoor = (classLevel) => freePickChoices(GEAR, { names: ["Cover identity", "Dossier"], maxCaliber: 5, maxPower: Math.ceil(classLevel / 2) }, now)
			.map((doc) => `${doc.name} ${doc.system.powerRating}`).sort();
		expect(trapDoor(10)).not.toContain("Dossier 6");
		expect(trapDoor(11)).toContain("Dossier 6");
		expect(trapDoor(19)).toEqual(expect.arrayContaining(["Cover identity 9", "Cover identity 10", "Dossier 7"]));
		// A pick that lets the player choose by kind still never brings one.
		expect(freePickChoices(GEAR, { categories: ["R"], upToMission: true }, { missionCaliber: 5 }).some((doc) => doc.system.reputationOnly)).toBe(false);
		// Held from the free pick, it's no warning (p227).
		const keyhole = item({ name: "Reconnaissance, keyhole", category: "R", caliber: 5, source: "origin", reputationOnly: true });
		expect(keys(deriveLoadout({ ...base, inventory: [keyhole] }))).not.toContain("spycraft.warnings.standingOnly");
	});

	it("warns when one is held from a pick, a Request or Possessions, and holds one bought to no Caliber", () => {
		const battleship = (source) => item({ name: "Battleship", type: "vehicle", category: "V", caliber: 5, source, reputationOnly: true });
		const picked = deriveLoadout({ ...base, missionCaliber: 5, inventory: [battleship("mission")] });
		expect(picked.warnings).toContainEqual({ key: "spycraft.warnings.standingOnly", data: { count: 1, names: "Battleship" } });
		expect(keys(deriveLoadout({ ...base, inventory: [battleship("request")] }))).toContain("spycraft.warnings.standingOnly");
		expect(keys(deriveLoadout({ ...base, inventory: [battleship("possession")] }))).toContain("spycraft.warnings.standingOnly");
		// Bought with Reputation it sits past the Calibers: neither the mission's Caliber nor the Tools hold it.
		const bought = deriveLoadout({ ...base, missionCaliber: 2, toolLimits: { E: 1, G: 1, R: 1, S: 1, T: 1, V: 1, W: 1 }, inventory: [battleship("reputation")] });
		expect(keys(bought)).not.toContain("spycraft.warnings.standingOnly");
		expect(keys(bought)).not.toContain("spycraft.warnings.caliberOver");
		expect(keys(bought)).not.toContain("spycraft.warnings.toolsOver");
		expect(bought.tooHigh).toEqual([]);
		// An ordinary Caliber V pick bought with Reputation is still held to the mission's Caliber (p223).
		const ordinary = deriveLoadout({ ...base, missionCaliber: 2, inventory: [item({ name: "Tank", type: "vehicle", category: "V", caliber: 5, source: "reputation" })] });
		expect(keys(ordinary)).toContain("spycraft.warnings.caliberOver");
		// The GC's bundle may hold anything (p431), and Long-Term Gear keeps what was bought (p224).
		expect(keys(deriveLoadout({ ...base, inventory: [battleship("bundle")] }))).not.toContain("spycraft.warnings.standingOnly");
		expect(keys(deriveLoadout({ ...base, allegiance: "freelance", longTerm: { netWorth: 1e12 }, inventory: [battleship("mission")] }))).not.toContain("spycraft.warnings.standingOnly");
	});
});

describe("Table 4.10's \"Any 3 Caliber I Mechanisms\" (p231)", () => {
	it("is a pick mode for a Gadget pick of Caliber IV or more, 3 Caliber I items to a pick", () => {
		expect(PICK_MODES).toContain("split3");
		expect(TRIPLE_SPLIT).toEqual({ category: "G", pickCaliber: 4, itemCaliber: 1, items: 3 });
		expect(pickModeCaliber("split3", 4)).toBe(1);
		expect(pickModeCaliber("split3", 5)).toBe(1);
		expect(pickModeCaliber("split3", 3), "the entry is listed at Caliber IV alone").toBe(0);
		const triple = { mode: "split3" };
		expect(picksUsed([triple, triple, triple])).toBe(1);
		expect(picksUsed([triple])).toBe(1);
		expect(picksUsed([triple, triple, triple, triple])).toBe(2);
		expect(picksUsed([triple, triple, triple, { mode: "split" }, { mode: "split" }, {}])).toBe(3);
	});

	it("counts three Caliber I Mechanisms as one Gadget pick, and warns outside its limits", () => {
		const mechanism = (caliber = 1, mode = "split3") => item({ type: "mechanism", category: "G", source: "mission", caliber, mode, housing: "" });
		const three = deriveLoadout({ ...base, missionCaliber: 4, inventory: [mechanism(), mechanism(), mechanism()] });
		expect(three.picks.categories.find((category) => category.key === "G").spent).toBe(1);
		expect(three.warnings).toEqual([]);
		// Below Caliber IV the entry isn't on the table.
		expect(keys(deriveLoadout({ ...base, missionCaliber: 3, inventory: [mechanism()] }))).toContain("spycraft.warnings.caliberOver");
		// Only Caliber I Mechanisms come of it.
		expect(keys(deriveLoadout({ ...base, missionCaliber: 5, inventory: [mechanism(2)] }))).toContain("spycraft.warnings.caliberOver");
		// And only Mechanisms: the other split tables list no such entry.
		const camera = item({ type: "gear", category: "T", source: "mission", caliber: 1, mode: "split3" });
		expect(keys(deriveLoadout({ ...base, missionCaliber: 4, inventory: [camera] }))).toContain("spycraft.warnings.pickModeCategory");
	});
});

describe("armor traded down (Table 4.13, p234–235)", () => {
	it("brings 2 upgrades at every Caliber, where other gear brings 1 at II and III (p214)", () => {
		expect(ARMOR_TRADE_DOWN_UPGRADES).toBe(2);
		for (const caliber of [2, 3, 4, 5]) expect(tradeDownUpgrades(caliber, "armor"), `Caliber ${caliber}`).toBe(2);
		expect(tradeDownUpgrades(1, "armor"), "Caliber I has no lower pick").toBe(0);
		expect(tradeDownUpgrades(2, "weapon")).toBe(tradeDown(2).upgrades);
		expect(tradeDownUpgrades(3, "vehicle")).toBe(1);
		expect(tradeDownUpgrades(4, "weapon")).toBe(2);
	});

	it("gives an armor in down mode 2 upgrades of its own", () => {
		const vest = item({ id: "vest", type: "armor", category: "S", source: "mission", caliber: 1, mode: "down", upgrades: 0 });
		const pistol = item({ id: "pistol", type: "weapon", category: "W", source: "mission", caliber: 1, mode: "down", upgrades: 0 });
		const loadout = deriveLoadout({ ...base, missionCaliber: 2, inventory: [vest, pistol] });
		expect(loadout.itemUpgrades.vest.allowed).toBe(2);
		expect(loadout.itemUpgrades.pistol.allowed).toBe(1);
	});
});

describe("trauma plates (p235, p288)", () => {
	it("fit the 11 armors Table 4.13 marks", () => {
		expect(ARMOR.filter((doc) => doc.system.traumaPlates).map((doc) => doc.name).sort()).toEqual([
			"Corrections suit", "Corrections vest", "Duty vest, Class II", "Duty vest, Class IIIA", "EOD suit", "Flotation vest",
			"Modular tactical armor, vest + guards", "Modular tactical armor, vest only", "Riot gear", "Tactical jacket", "Tactical vest"
		]);
		expect(isTraumaPlates(named(UPGRADES, "Trauma plates").name)).toBe(true);
		expect(isTraumaPlates("Weight reduction")).toBe(false);
	});

	it("warn in an armor that doesn't take them", () => {
		const plates = (host) => item({ name: "Trauma plates", type: "upgrade", category: "S", cost: 2, installedIn: host });
		const riot = item({ id: "riot", name: "Riot gear", type: "armor", category: "S", source: "mission", caliber: 3, upgrades: 2, traumaPlates: true });
		const jacket = item({ id: "jacket", name: "Motorcycle jacket", type: "armor", category: "S", source: "mission", caliber: 1, upgrades: 2 });
		expect(keys(deriveLoadout({ ...base, inventory: [riot, plates("riot")] }))).not.toContain("spycraft.warnings.traumaPlates");
		expect(deriveLoadout({ ...base, inventory: [jacket, plates("jacket")] }).warnings).toContainEqual({
			key: "spycraft.warnings.traumaPlates", data: { upgrade: "Trauma plates", armor: "Motorcycle jacket" }
		});
	});
});

describe("copies owned before the marks came (syncRules)", () => {
	it("names the marks an owned copy takes from its entry, apart from the hand-written rules", () => {
		expect(GEAR_MARK_FIELDS).toEqual(["traumaPlates", "reputationOnly"]);
		for (const key of GEAR_MARK_FIELDS) expect(GEAR_RULE_FIELDS).not.toContain(key);
	});

	it("raises the rulesVersion of every marked entry, so a copy made before takes the mark", () => {
		// A copy carries the version its entry had when it was made: 0 for an entry with no rules, which nothing is below.
		const marked = [...ARMOR, ...GEAR, ...GADGETS, ...VEHICLES].filter((doc) => GEAR_MARK_FIELDS.some((key) => doc.system[key]));
		expect(marked).toHaveLength(11 + 34 + 5 + 18);
		for (const doc of marked) {
			expect(doc.system.rulesVersion, doc.name).toBeGreaterThanOrEqual(1);
			expect(Array.isArray(doc.system.rules), doc.name).toBe(true);
		}
		// Those that had rules before M120 went up by one: the flotation vest's air supply was at 2, the tactical vest's
		// pockets at 1.
		expect(named(ARMOR, "Flotation vest").system.rulesVersion).toBeGreaterThanOrEqual(3);
		expect(named(ARMOR, "Tactical vest").system.rulesVersion).toBeGreaterThanOrEqual(2);
		expect(GADGETS.find((doc) => doc.name === "Silence" && doc.system.reputationOnly).system.rulesVersion).toBeGreaterThanOrEqual(2);
	});
});

describe("mounts and animal-drawn vehicles (Table 4.17 **, p238)", () => {
	it("take no upgrade at all", () => {
		const horse = { vehicleType: NO_UPGRADE_TYPE, size: "L", qualityList: [] };
		expect(NO_UPGRADE_TYPE).toBe("mount");
		expect(upgradeMisfit(horse, { name: "Armor, light", group: "Structural Modifications" })).toBe("mount");
		expect(upgradeMisfits(horse, [{ name: "Weatherproofing" }, { name: "Weatherproofing" }])).toEqual(["mount", "mount"]);
		expect(upgradeMisfit({ vehicleType: "standardGround", size: "L", qualityList: [] }, { name: "Armor, light" })).toBe("");
	});

	it("are every entry of Table 4.17, none of which comes with an upgrade", () => {
		const mounts = VEHICLES.filter((doc) => doc.system.vehicleType === "mount");
		expect(mounts).toHaveLength(18);
		for (const doc of mounts) expect(doc.system.upgrades, doc.name).toBe(0);
	});

	it("warn on the loadout", () => {
		const wagon = item({ id: "wagon", name: "Wagon, 1-horse/ox", type: "vehicle", category: "V", vehicleType: "mount", size: "L" });
		const paint = item({ name: "Paint job", type: "upgrade", category: "V", target: "vehicle", cost: 1, installedIn: "wagon", variants: {} });
		expect(deriveLoadout({ ...base, inventory: [wagon, paint] }).warnings).toContainEqual({
			key: "spycraft.warnings.vehicleUpgrade.mount", data: { vehicle: "Wagon, 1-horse/ox", upgrade: "Paint job", reason: "mount" }
		});
	});
});

describe("one upgrade installed twice (p214)", () => {
	const upgrade = (name, host, extra = {}) => item({ name, type: "upgrade", category: "W", cost: 0, installedIn: host, ...extra });

	it("finds the repeats in one host, by name", () => {
		expect(repeatedUpgrades([upgrade("Sling", "rifle"), upgrade("sling", "rifle"), upgrade("Sling", "shotgun"), upgrade("Bipod", "rifle")]))
			.toEqual([{ host: "rifle", upgrade: "Sling", count: 2 }]);
		// Staged upgrades are entries of their own.
		expect(repeatedUpgrades([upgrade("Precision upgrade I", "rifle"), upgrade("Precision upgrade II", "rifle")])).toEqual([]);
		// Not installed, they repeat nothing; detonators aren't installed upgrades (Table 4.61).
		expect(repeatedUpgrades([upgrade("Sling", ""), upgrade("Sling", "")])).toEqual([]);
		expect(repeatedUpgrades([upgrade("Detonator, fuse (×3)", "c4", { detonator: true }), upgrade("Detonator, fuse (×3)", "c4", { detonator: true })])).toEqual([]);
	});

	it("lets the technical conversion repeat, which the vehicle checks count (p299)", () => {
		expect(REPEATABLE_UPGRADES.some((pattern) => pattern.test("“Technical” conversion"))).toBe(true);
		const technical = named(UPGRADES, "“Technical” conversion") ?? UPGRADES.find((doc) => /technical/i.test(doc.name));
		expect(technical, "the pack has it").toBeTruthy();
		expect(repeatedUpgrades([upgrade(technical.name, "truck"), upgrade(technical.name, "truck")])).toEqual([]);
	});

	it("warns on the loadout, once for each", () => {
		const rifle = item({ id: "rifle", name: "Rifle", type: "weapon", category: "W", source: "mission", upgrades: 4 });
		const loadout = deriveLoadout({ ...base, inventory: [rifle, upgrade("Sling", "rifle"), upgrade("Sling", "rifle"), upgrade("Sling", "rifle")] });
		expect(loadout.warnings).toContainEqual({ key: "spycraft.warnings.upgradeRepeated", data: { upgrade: "Sling", host: "Rifle", count: 3 } });
		expect(keys(loadout).filter((key) => key === "spycraft.warnings.upgradeRepeated")).toHaveLength(1);
	});

	it("leaves a second weatherproofing to the vehicle checks' own warning (p299)", () => {
		const car = item({ id: "car", name: "Sedan", type: "vehicle", category: "V", vehicleType: "standardGround", size: "L", upgrades: 4 });
		const proofing = (name = "Weatherproofing") => item({ name, type: "upgrade", category: "V", target: "vehicle", cost: 1, installedIn: "car", variants: {} });
		for (const pair of [[proofing(), proofing()], [proofing("Weatherproofing, factory"), proofing("Weatherproofing, kit")]]) {
			const loadout = deriveLoadout({ ...base, inventory: [car, ...pair] });
			expect(keys(loadout)).toContain("spycraft.warnings.vehicleUpgrade.twice");
			expect(keys(loadout)).not.toContain("spycraft.warnings.upgradeRepeated");
		}
	});

	it("counts an upgrade fitted at the factory and again from a kit as the same upgrade (Table 4.28, p247)", () => {
		expect(upgradeTitle("Acceleration increase (stage I), factory")).toBe("Acceleration increase (stage I)");
		expect(upgradeTitle("Acceleration increase (stage I), kit")).toBe("Acceleration increase (stage I)");
		// Only the way it was installed is dropped: these stay names of their own.
		for (const name of ["Full auto, adjustment", "Stock kit, fixed", "Detailing kit", "Holster, tactical"]) expect(upgradeTitle(name), name).toBe(name);
		// Every pair the pack holds is one upgrade under two rows, and each stage is still its own.
		const titles = UPGRADES.filter((doc) => doc.type === "upgrade" && doc.system.target === "vehicle").map((doc) => upgradeTitle(doc.name));
		expect(titles.filter((title, index) => titles.indexOf(title) !== index).sort()).toEqual([
			"Acceleration increase (stage I)", "Control increase (stage I)", "Convertible roof", "Luxury fittings", "Top speed increase (stage I)", "Weatherproofing"
		]);
		expect(new Set(titles).has("Acceleration increase (stage II)")).toBe(true);
		expect(repeatedUpgrades([upgrade("Acceleration increase (stage I), factory", "car"), upgrade("Acceleration increase (stage I), kit", "car"),
			upgrade("Acceleration increase (stage II), kit", "car"), upgrade("Control increase (stage I), kit", "car")]))
			.toEqual([{ host: "car", upgrade: "Acceleration increase (stage I)", count: 2 }]);
		const car = item({ id: "car", name: "Sedan", type: "vehicle", category: "V", vehicleType: "standardGround", size: "L", upgrades: 4 });
		const fitted = (name) => item({ name, type: "upgrade", category: "V", target: "vehicle", cost: 1, installedIn: "car", variants: {} });
		const loadout = deriveLoadout({ ...base, inventory: [car, fitted("Control increase (stage I), factory"), fitted("Control increase (stage I), kit")] });
		expect(loadout.warnings).toContainEqual({ key: "spycraft.warnings.upgradeRepeated", data: { upgrade: "Control increase (stage I)", host: "Sedan", count: 2 } });
	});
});

describe("kits' Sizes (p215–217)", () => {
	it("are read for all 48 kits, Tiny to Large", () => {
		const kits = GEAR.filter((doc) => doc.type === "kit");
		expect(kits).toHaveLength(48);
		for (const kit of kits) expect(["T", "S", "M", "L"], kit.name).toContain(parseSizeName(kit.system.size));
		expect(named(GEAR, "Lockpicking Kit I").system.size).toBe("Tiny");
		expect(named(GEAR, "Mechanics Kit III").system.size).toBe("Large");
	});
});

describe("the security drone's recharge (Table 4.12 **, p233)", () => {
	const hour = 3600;
	const drone = named(GEAR, "Drone, security");
	const battery = selfRecharging(parseBattery(drone.system.battery), upgradeEffects([], { own: drone.system.rules }).rechargeOff);

	it("is 8 hours switched off, written as the drone's own rule", () => {
		expect(drone.system.battery).toBe("24 hours");
		expect(EFFECTS.rechargeOff).toEqual({ scope: "item", merge: "min" });
		expect(drone.system.rules).toEqual([{ id: "recharge", kind: "effect", key: "rechargeOff", value: 8 }]);
		expect(battery).toEqual({ kind: "time", seconds: 24 * hour, rechargeOff: 8 * hour });
		// Only a timed battery recharges this way.
		expect(selfRecharging({ kind: "uses", uses: 3 }, 8)).toEqual({ kind: "uses", uses: 3 });
		expect(selfRecharging(parseBattery("8 hrs."), 0)).toEqual({ kind: "time", seconds: 8 * hour });
	});

	it("is full again after 8 hours off, and not a minute sooner", () => {
		const on = switchOn(FRESH_POWER, 0, battery).power;
		const off = switchOff(on, 10 * hour);
		expect(off).toMatchObject({ on: false, used: 10 * hour, offSince: 10 * hour });
		expect(batteryStatus(battery, off, 17 * hour).left).toBe(14 * hour);
		expect(restedPower(battery, off, 18 * hour - 1)).toEqual(off);
		expect(restedPower(battery, off, 18 * hour)).toEqual({ ...FRESH_POWER });
		expect(batteryStatus(battery, off, 18 * hour).left).toBe(24 * hour);
		// Switched on after its rest, it starts from a full charge.
		expect(switchOn(off, 19 * hour, battery)).toEqual({ power: { ...FRESH_POWER, on: true, since: 19 * hour }, roll: false, dry: false });
	});

	it("comes back from dry the same way, and a battery without the rule never does", () => {
		const dry = settleRoll(battery, { ...FRESH_POWER, on: true, since: 0, used: 24 * hour, depleted: true }, 1, 30 * hour).power;
		expect(dry).toMatchObject({ dry: true, on: false, offSince: 30 * hour });
		expect(switchOn(dry, 31 * hour, battery)).toEqual({ power: null, roll: false, dry: true });
		expect(switchOn(dry, 38 * hour, battery).dry).toBe(false);
		const radio = parseBattery("8 hrs.");
		expect(restedPower(radio, dry, 1000 * hour)).toEqual(dry);
		expect(switchOn(dry, 1000 * hour, radio).dry).toBe(true);
		// While it's on, nothing recharges.
		const running = { ...FRESH_POWER, on: true, since: 0, used: 5 * hour, offSince: 0 };
		expect(restedPower(battery, running, 100 * hour)).toEqual(running);
	});
});

describe("tractor-trailers (Table 4.19 *, p240)", () => {
	const tractor = VEHICLES.find((doc) => doc.name === "Tractor-trailer" && doc.system.caliber === 2);
	const caliber3 = VEHICLES.filter((doc) => doc.name === "Tractor-trailer" && doc.system.caliber === 3).sort((a, b) => a.system.upgrades - b.system.upgrades);

	it("keeps the option rows on the tractor, which no pick buys alone", () => {
		expect(tractor.system.upgrades).toBe(2);
		expect(tractor.system.optionRows.map((row) => row.key)).toEqual(["sleeperCab", "trailers1", "trailers2"]);
		// Caliber III prints the cab twice, once with no upgrades and once with 2 and its options, a third trailer among them.
		expect(caliber3.map((doc) => [doc.system.upgrades, doc.system.optionRows.map((row) => row.key)])).toEqual([
			[0, []], [2, ["sleeperCab", "trailers1", "trailers2", "trailers3"]]
		]);
		expect(VEHICLES.filter((doc) => /^Tractor-trailer \(/.test(doc.name))).toEqual([]);
		expect(optionKey("Sleeper cab")).toBe("sleeperCab");
		expect(optionKey("1 trailer")).toBe("trailers1");
		expect(optionKey("3 trailers")).toBe("trailers3");
		expect(optionKey("Winch")).toBe("");
	});

	it("lists the four trailers each may be, which no pick buys", () => {
		expect(TRAILER_KINDS).toEqual(["boxCooler", "carTransport", "flatbed", "tanker"]);
		expect(TRAILER_SLOTS).toHaveLength(TRAILER_MAX);
		const trailers = VEHICLES.filter((doc) => /^Trailer, /.test(doc.name));
		expect(trailers.map((doc) => doc.name).sort()).toEqual(["Trailer, box/cooler", "Trailer, car transport", "Trailer, flatbed", "Trailer, tanker"]);
		for (const doc of trailers) expect(isPickable(doc), doc.name).toBe(false);
	});

	it("takes 1 upgrade for the sleeper cab and 1 for each trailer", () => {
		const rows = tractor.system.optionRows;
		expect(OPTION_UPGRADES).toBe(1);
		expect(optionUpgrades({}, rows)).toBe(0);
		expect(optionUpgrades({ sleeperCab: true }, rows)).toBe(1);
		expect(optionUpgrades({ trailers: { first: "flatbed", second: "", third: "" } }, rows)).toBe(1);
		expect(optionUpgrades({ sleeperCab: true, trailers: ["tanker", "boxCooler"] }, rows)).toBe(3);
		// The Caliber II cab tows 2 at most; the third is Caliber III's (p240).
		expect(trailerLimit(rows)).toBe(2);
		expect(trailerLimit(caliber3[1].system.optionRows)).toBe(3);
		expect(optionUpgrades({ trailers: ["tanker", "boxCooler", "flatbed"] }, rows)).toBe(2);
		expect(trailersTaken({ first: "", second: "tanker", third: "hovercraft" })).toEqual(["tanker"]);
		// A vehicle with no such rows takes none.
		expect(optionUpgrades({ sleeperCab: true, trailers: ["tanker"] }, [])).toBe(0);
	});

	it("gives the rig the statistics its rows print", () => {
		const columns = tractor.system;
		expect(optionedColumns(columns, columns.optionRows, {})).toBeNull();
		// The cab alone: H (2×5), 1+1, 0/2, 55/90, 8/+15, 200 lbs., 20/D, TRO.
		expect([columns.size, columns.occupancy, columns.accelerationTurning, columns.mph, columns.defenseSave, columns.cargo, columns.rangeFuel, columns.qualities])
			.toEqual(["H (2×5)", "1+1", "0/2", "55/90", "8/+15", "200 lbs.", "20/D", "TRO"]);
		expect(optionedColumns(columns, columns.optionRows, { sleeperCab: true })).toEqual({
			size: "H (2×5)", occupancy: "1+2", accelerationTurning: "0/2", mph: "65/90", defenseSave: "8/+15", cargo: "500 lbs.", rangeFuel: "10/D", qualities: "TRO, LVQ"
		});
		expect(optionedColumns(columns, columns.optionRows, { trailers: ["flatbed"] })).toMatchObject({
			size: "H (2×16)", occupancy: "1+1", accelerationTurning: "0/2", mph: "55/90", defenseSave: "8/+15", cargo: "200 lbs.", rangeFuel: "5/D"
		});
		// Two trailers: Colossal, Turning 1, Defense 6; the fuel cut leaves 1 hour at least.
		expect(optionedColumns(columns, columns.optionRows, { trailers: ["flatbed", "tanker"] })).toMatchObject({
			size: "C (2×28)", accelerationTurning: "0/1", defenseSave: "6/+15", rangeFuel: "1/D"
		});
		// The sleeper cab's row first, then the trailers'.
		expect(optionedColumns(columns, columns.optionRows, { sleeperCab: true, trailers: ["flatbed"] })).toMatchObject({
			size: "H (2×16)", occupancy: "1+2", mph: "55/90", cargo: "500 lbs.", rangeFuel: "1/D", qualities: "TRO, LVQ"
		});
		const three = caliber3[1].system;
		expect(optionedColumns(three, three.optionRows, { trailers: ["flatbed", "tanker", "boxCooler"] })).toMatchObject({
			size: "C (2×40)", accelerationTurning: "0/0", mph: "65/90", defenseSave: "6/+15"
		});
	});

	it("charges the options to the cab's own upgrades on the loadout", () => {
		const rig = (optionUpgradesTaken) => item({ id: "rig", name: "Tractor-trailer", type: "vehicle", category: "V", source: "mission", caliber: 2, upgrades: 2, optionUpgrades: optionUpgradesTaken });
		const two = deriveLoadout({ ...base, inventory: [rig(2)] });
		expect(two.itemUpgrades.rig).toMatchObject({ allowed: 2, used: 2, over: false });
		expect(keys(two)).not.toContain("spycraft.warnings.upgradesOver");
		const three = deriveLoadout({ ...base, inventory: [rig(3)] });
		expect(three.itemUpgrades.rig).toMatchObject({ allowed: 2, used: 3, over: true });
		expect(keys(three)).toContain("spycraft.warnings.upgradesOver");
		// A pick traded for Vehicle upgrades pays for the rest (p214).
		const traded = deriveLoadout({ ...base, stored: { ...base.stored, upgradeTrades: { V: 1 } }, inventory: [rig(3)] });
		expect(keys(traded)).not.toContain("spycraft.warnings.upgradesOver");
	});
});

describe("Lifestyle 5's and 10's options (Table 4.1 *, p218)", () => {
	it("come from lower Lifestyles that grant no options themselves", () => {
		expect(lifestyleOptions(5)).toEqual({ count: 2, from: [1, 2, 3, 4] });
		expect(lifestyleOptions(10)).toEqual({ count: 3, from: [1, 2, 3, 4, 6, 7, 8, 9] });
		for (const level of [1, 4, 6, 9]) expect(lifestyleOptions(level)).toEqual({ count: 0, from: [] });
	});

	it("give vehicles of different Calibers, since no two options may be identical", () => {
		expect(personalVehicles(5).calibers).toEqual([2, 1]);
		expect(personalVehicles(10).calibers).toEqual([4, 3, 2]);
		expect(personalVehicles(7)).toEqual({ count: 1, caliber: 3, calibers: [3] });
	});

	it("may be homes too: any two or three, no two the same", () => {
		expect(HOME_SLOTS).toHaveLength(3);
		expect(lifestyleHomes(5, [4, 3])).toEqual({
			allowed: 2, from: [1, 2, 3, 4], homes: [{ lifestyle: 4, housing: 8 }, { lifestyle: 3, housing: 6 }], housing: 14, invalid: []
		});
		// The same home twice, one of its own Lifestyle or higher, and one more than it gives.
		expect(lifestyleHomes(5, [4, 4]).invalid).toEqual([4]);
		expect(lifestyleHomes(5, [5, 6]).invalid).toEqual([5, 6]);
		expect(lifestyleHomes(5, [1, 2, 3])).toMatchObject({ homes: [{ lifestyle: 1, housing: 2 }, { lifestyle: 2, housing: 4 }], invalid: [3] });
		// Lifestyle 10 can't take Lifestyle 5's "any two" (the note's own example).
		expect(lifestyleHomes(10, [9, 5, 8, 7])).toMatchObject({
			homes: [{ lifestyle: 9, housing: 75 }, { lifestyle: 8, housing: 50 }, { lifestyle: 7, housing: 25 }], housing: 150, invalid: [5]
		});
		// None chosen is the Lifestyle's own home; other Lifestyles have no such choice.
		expect(lifestyleHomes(10, [0, 0, 0])).toMatchObject({ homes: [], invalid: [] });
		expect(lifestyleHomes(7, [3])).toMatchObject({ allowed: 0, homes: [], invalid: [3] });
	});

	it("reads an agent's choices from the slots its Lifestyle offers alone", () => {
		const stored = { first: 9, second: 8, third: 7 };
		expect(homeChoices(10, stored)).toEqual([9, 8, 7]);
		// Fallen to Lifestyle 5, the third home has no select any more; at Lifestyle 7 none has.
		expect(homeChoices(5, stored)).toEqual([9, 8]);
		expect(homeChoices(7, stored)).toEqual([]);
		expect(lifestyleHomes(7, homeChoices(7, stored)).invalid).toEqual([]);
		expect(homeChoices(5, null)).toEqual([0, 0]);
	});
});

describe("the sample Common Items with rules (p214)", () => {
	const common = [...folders("gear")].find(([, name]) => name === "Common Items")?.[0];
	const items = GEAR.filter((doc) => doc.folder === common);
	const rules = (name) => named(items, name).system.rules ?? [];

	it("are five entries no pick buys, citing their page", () => {
		expect(items.map((doc) => doc.name).sort()).toEqual(["Binoculars", "Fatigues", "Flashlight", "Tactical/headset radio, basic", "Torch"]);
		for (const doc of items) {
			expect(doc.system.caliber, doc.name).toBe(0);
			expect(isPickable(doc), doc.name).toBe(false);
			expect(doc.system.source, doc.name).toBe("Spycraft 2.0 Rulebook p214");
			// None of them is read as a pick the rules single out, but the flashlight, shone in the eyes (p214; M145).
			expect(gearKindOf(doc.system.gearKind ?? "", doc.name).itemKind, doc.name).toBe(doc.name === "Flashlight" ? "flashlight" : "");
		}
	});

	it("give the basic radio its listed numbers", () => {
		expect(named(items, "Tactical/headset radio, basic").system).toMatchObject({
			powerRating: "1", range: "1/4 mile", battery: "4 hrs.", damageSave: "+5", complexity: "15/+1", weight: 1, sizeHands: "T/1h"
		});
		expect(named(items, "Flashlight").system.sizeHands).toBe("T/1h");
		expect(named(items, "Torch").system).toMatchObject({ sizeHands: "T/1h", battery: "30 min." });
		expect(parseBattery(named(items, "Torch").system.battery)).toEqual({ kind: "time", seconds: 1800 });
	});

	it("let binoculars ignore the 2nd and 4th visual increments' penalties", () => {
		expect(EFFECTS.ignoredVisualIncrements).toEqual({ scope: "check", merge: "set" });
		expect(rules("Binoculars")).toEqual([{
			id: "increments", kind: "effect", key: "ignoredVisualIncrements", value: [2, 4], box: "binoculars", when: { tags: "VIS", ask: true },
			text: "Looking through the binoculars"
		}]);
		// Each increment past the 1st is −2: the 5th is −8, and without the 2nd and 4th, −4.
		expect(senseRange(450, 100)).toMatchObject({ penalty: -8, increments: 5 });
		expect(penaltyWithout({ penalty: -8, increments: 5 }, [2, 4])).toBe(-4);
		expect(penaltyWithout({ penalty: -2, increments: 2 }, [2, 4])).toBe(0);
		expect(penaltyWithout({ penalty: -4, increments: 3 }, [2, 4])).toBe(-2);
		expect(penaltyWithout({ penalty: 0, increments: 1 }, [2, 4])).toBe(0);
		expect(penaltyWithout({ penalty: -8, increments: 5 }, [])).toBe(-8);
		// Past the 10th increment only 10 count (p352).
		expect(penaltyWithout({ penalty: -18, increments: 14 }, [2, 4])).toBe(-14);
		const check = (ignoredVisual) => senseCheck({ tags: ["VIS"], conditions: senseConditions(), increments: { visual: 100, hearing: 50 }, feet: 450, ignoredVisual }).modifier;
		expect(check([])).toBe(-8);
		expect(check([2, 4])).toBe(-4);
		// Hearing isn't helped.
		expect(senseCheck({ tags: ["HER"], conditions: senseConditions(), increments: { visual: 100, hearing: 100 }, feet: 450, ignoredVisual: [2, 4] }).modifier).toBe(-8);
	});

	it("ask about the binoculars on a check, and take the increments only while their box is ticked", () => {
		const source = [{ ref: "gear:b", name: "Binoculars", source: "gear", grants: [], rules: rules("Binoculars"), options: [], context: {} }];
		const context = { skill: "notice", check: "awareness", tags: ["VIS", "HER"] };
		const unasked = ruleEffects(sourceRules(source), "check", context);
		expect(unasked.effects.ignoredVisualIncrements ?? []).toEqual([]);
		expect(unasked.offered.map((ask) => ask.text)).toEqual(["Looking through the binoculars"]);
		const ticked = new Set(unasked.offered.map((ask) => ask.ref));
		expect(ruleEffects(sourceRules(source), "check", context, { ticked }).effects.ignoredVisualIncrements).toEqual([2, 4]);
		// Only a check by sight has increments to ignore, so no other check's dialog shows the box.
		for (const other of [{ skill: "bluff", check: "deception", tags: ["LNG"] }, { skill: "notice", check: "awareness", tags: ["HER"] }]) {
			expect(ruleEffects(sourceRules(source), "check", other).offered, other.skill).toEqual([]);
		}
	});

	it("give fatigues a +1 gear bonus in their terrain, with the checks camouflage helps (p294)", () => {
		expect(rules("Fatigues")).toEqual([{
			id: "terrain", kind: "modifier", roll: "skill", type: "gear", value: 1, when: { check: ["blend.stealth", "sneak.hide"], ask: true },
			text: "In the terrain the fatigues match"
		}]);
		const checks = new Set(CHECKS.map((row) => `${row.skill}.${row.key}`));
		for (const key of rules("Fatigues")[0].when.check) expect(checks.has(key), key).toBe(true);
	});

	it("leave the flashlight's and the torch's light as notes", () => {
		// The flashlight's attack is its field gear play (module/actions/field-gear.js, M145).
		expect(rules("Flashlight").map((rule) => rule.kind)).toEqual(["note"]);
		expect(rules("Torch").map((rule) => rule.kind)).toEqual(["note"]);
		expect(rules("Tactical/headset radio, basic")).toEqual([]);
	});
});

describe("a lodging's false name (p285)", () => {
	it("is spotted with Investigation/Research at DC 20, with the Bribe and Language tags", () => {
		expect(LODGING_NAME).toEqual({ skill: "investigation", check: "research", dc: 20, tags: ["BRB", "LNG"] });
		expect(CHECKS.some((row) => row.skill === "investigation" && row.key === "research")).toBe(true);
		expect(lodgingNameCheck()).toEqual({ dc: 20, tags: ["BRB", "LNG"] });
		expect(lodgingNameCheck({ cover: true }).dc, "a cover identity put up leaves nothing to spot").toBeNull();
	});

	it("is every Lodging pick's, Calibers I–V (Table 4.12, p233)", () => {
		const lodgings = GEAR.filter((doc) => supportKind(doc.name) === "lodging");
		expect(lodgings.map((doc) => doc.system.caliber).sort()).toEqual([1, 2, 3, 4, 5]);
		for (const doc of lodgings) expect(gearKindOf("", doc.name).pickKind, doc.name).toBe("lodging");
	});
});

describe("Detention (p288)", () => {
	it("holds a target whose Lifestyle is no more than 2 × its Power Rating", () => {
		expect(DETENTION).toEqual({ lifestylePerPower: 2, minDays: 1 });
		expect(detention({ pr: 4, lifestyle: 8 })).toEqual({ allowed: true, limit: 8, days: 4 });
		expect(detention({ pr: 4, lifestyle: 9 })).toMatchObject({ allowed: false, limit: 8 });
	});

	it("for days equal to the difference between the Lifestyle and the Power Rating, 1 at least", () => {
		expect(detention({ pr: 6, lifestyle: 2 }).days).toBe(4);
		expect(detention({ pr: 2, lifestyle: 4 }).days).toBe(2);
		expect(detention({ pr: 5, lifestyle: 5 }).days, "no difference is still a day").toBe(1);
		expect(detention({ pr: 10, lifestyle: 10 })).toEqual({ allowed: true, limit: 20, days: 1 });
		expect(detention({ pr: 0, lifestyle: 1 }).allowed).toBe(false);
	});

	it("is every Detention pick's, each with a Power Rating (Table 4.15, p236–237)", () => {
		const picks = GEAR.filter((doc) => supportKind(doc.name) === "detention");
		expect(picks.length).toBeGreaterThanOrEqual(5);
		for (const doc of picks) {
			expect(Number(doc.system.powerRating), doc.name).toBeGreaterThan(0);
			expect(gearKindOf("", doc.name).pickKind, doc.name).toBe("detention");
		}
		// The one only Reputation or Net Worth buys has Power Rating 10 (p237).
		expect(picks.find((doc) => doc.system.reputationOnly).system).toMatchObject({ powerRating: "10", reputation: "25/$1,250,000" });
	});
});
