/**
 * Parse stage for the gear pick tables (Tables 4.9–4.62, PDF p228–277) and
 * the kits (p215–217). The tables come from xpdf's table mode, read by
 * tables.js; this module turns their rows into compendium entries for the
 * gear, gadgets, armor, weapons, vehicles and upgrades packs.
 *
 * Only table data leaves this module: numbers, codes and names. Descriptions
 * are assembled from the text written in our own words in packs/text
 * (docs/LEGAL.md), matched to each row by the book's description headings.
 * Everything here is a pure function over page text and that written text.
 */
import { VEHICLE_TYPES } from "../../module/config.js";
import { RULEBOOK, bookOf } from "../../module/rules/books.js";
import { parseNumber, parseWeight } from "../../module/rules/gear-codes.js";
import { optionKey } from "../../module/rules/vehicle-upgrades.js";
import { caliberNumeral, standingCostText } from "../../module/rules/wealth.js";
import { vehicleWeaponType } from "../../module/rules/weapons.js";
import { folderDocument, itemDocument, sourceFor } from "./documents.js";
import { marksOf, readTable, stripMarks, tableSegments } from "./tables.js";
import { normalize, slugify } from "./text.js";

/** The book's Ω footnote mark, the ohm sign. */
const OMEGA = String.fromCodePoint(0x2126);

/** Picks bought only with Reputation or Net Worth sit above Caliber V (e.g. Table 4.9, p229). */
const REPUTATION_FOLDER = "Reputation/Net Worth Only";

/** Icons from Foundry's core set, by family. */
export const GEAR_ICONS = Object.freeze({
	electronic: "icons/commodities/tech/antenna-powered-purple.webp",
	resource: "icons/sundries/documents/document-bound-white.webp",
	security: "icons/equipment/head/goggles-leather-grey.webp",
	tradecraft: "icons/tools/navigation/spyglass-telescope-brass.webp",
	kit: "icons/containers/bags/pack-simple-leather.webp",
	mechanism: "icons/commodities/tech/cog-steel.webp",
	armor: "icons/equipment/chest/breastplate-layered-steel-grey.webp",
	helmet: "icons/equipment/head/cap-steel.webp",
	shield: "icons/equipment/shield/heater-steel-worn.webp",
	otherProtection: "icons/equipment/head/goggles-leather-grey.webp",
	armorUpgrade: "icons/equipment/chest/breastplate-collared-steel-grey.webp",
	groundVehicle: "icons/commodities/tech/wheel.webp",
	mount: "icons/svg/mountain.svg",
	aircraft: "icons/svg/wing.svg",
	watercraft: "icons/skills/trades/profession-sailing-ship.webp",
	vehicleUpgrade: "icons/tools/smithing/anvil.webp",
	vehicleWeapon: "icons/weapons/artillery/cannon-simple.webp",
	vehicleAmmunition: "icons/weapons/ammunition/shot-round-lead.webp",
	melee: "icons/weapons/clubs/club-simple-black.webp",
	edged: "icons/weapons/swords/sword-machete-white.webp",
	hurled: "icons/weapons/thrown/grenade-round.webp",
	pistol: "icons/weapons/guns/gun-pistol-brown.webp",
	smg: "icons/weapons/guns/gun-topbarrel.webp",
	rifle: "icons/weapons/guns/gun-worn-steel.webp",
	shotgun: "icons/weapons/guns/gun-double-barrel.webp",
	machineGun: "icons/containers/ammunition/bullets-belt.webp",
	flamethrower: "icons/skills/ranged/cannon-barrel-firing-orange.webp",
	explosive: "icons/weapons/thrown/dynamite-red.webp",
	mortar: "icons/weapons/artillery/cannon-banded.webp",
	grenadeLauncher: "icons/skills/ranged/bomb-grenade-thrown-gray.webp",
	missileLauncher: "icons/weapons/thrown/rocket.webp",
	rocketLauncher: "icons/skills/ranged/cannon-barrel-gray.webp",
	weaponUpgrade: "icons/commodities/tech/pipe-metal.webp",
	detonator: "icons/commodities/tech/detonator-timer.webp",
	ammunition: "icons/weapons/ammunition/bullets-cartridge-shell-gray.webp"
});

/** Rows that aren't items: split picks, cross-references and a heading for options (p228–237). */
const SKIP = /^(?:Any \d+ Caliber [IVX]+\b|Armor or protective gear \(see|Gear pick, miniature \(options only\))/i;

/**
 * Lines the table reader can't split alone, fixed before they're read. Each
 * replaces a single space between two cells with a tab, or moves a stray
 * cell, keeping the rest of the line where it was.
 */
export const LINE_FIXES = Object.freeze({
	// p242: the name runs into the Size column.
	"4.22": [[/(Fighter, ground attack) (H \()/, "$1\t$2"]],
	// p245: Size runs into Occupancy, Cargo into R/F, and the Upg column into Comp.
	"4.26": [
		[/(D 35 ft\.\)) (1,100\+1,600)/, "$1\t$2"],
		[/(15,000 tons) (20 years)/, "$1\t$2"],
		[/(\d+\/—\*\*) (\d+\/\+\d)/, "$1\t$2"]
	],
	// p252: the name runs into Damage.
	"4.30": [[/(Stun gun, ranged\*\*) (3d8)/, "$1\t$2"]],
	// p257: E/T, Ammo and Recoil print as one word ("1–3/2031M2 or 19M317").
	"4.38": [[/1–3\/2031M2 or 19M317/, "1–3/20\t31M2 or 19M3\t17"]],
	// p265: Year runs into SV, and the AP ratings under Damage print a column to the right.
	"4.46": [
		[/1993 (R\$11,000)/, "1993\t$1"],
		[/^(\s*\.50 BMG\s+2d12\+2)/, "$1 (AP 10)"],
		[/^(\s*\.50 BMG Subsonic\s+4d4)/, "$1 (AP 5)"],
		[/^(\s*14\.5mm Russian\s+3d10\+1)/, "$1 (AP 12)"],
		[/^(\s*)\(AP (?:10|5|12)\)/, (_, lead) => `${lead}       `]
	],
	// p273: the second name line under two rocket launchers names their ammunition family (Table 4.62), not the weapon.
	"4.59": [
		[/^(\s*)Carl Gustav(?=\t)/, (_, lead) => `${lead}           `],
		[/^\s*RPG-7\s*$/, ""]
	],
	// p276: det cord has no upgrade cost; its cells print a column to the left.
	"4.61": [[/(Det cord, 1 ft\. \(×3\)\s+)3d4\*(\s+)1–3\/—(\s+)—(\s+)/, "$1—$2 3d4*$3 1–3/—$4"]],
	// This Is My Rifle p5–6: Damage runs into E/T, a second magazine prints under E/T rather than Ammo, a quality's
	// last word stands apart, and the EGLM's Comp, Year and SV print as one word.
	"TMR.weapons": [
		[/(4d4\+2) (1–2\/19[–-]20)/, "$1  $2"],
		[/^\s+(30M5, or 100D1)(\s*)/, (_, ammo, gap) => `${" ".repeat(36)}${ammo}${" ".repeat(Math.max(2, gap.length - 7))}`],
		[/^\s+(or 30M5)$/, (_, ammo) => `${" ".repeat(36)}${ammo}`],
		[/barrel\s{2,}mod\)/, "barrel mod)"],
		[/(5\.56×45mm)\s{2,}NATO/, "$1 NATO"],
		[/(MOD \(10 min\.\),) (5\.5 lbs\.)/, "$1  $2"],
		[/(25\/\+1) (2006) (R\$4,000)/, "$1  $2  $3"]
	],
	// Red Heat p6: the ballistic knife's range runs into its size, and a quality's last word stands apart.
	"RH.1": [
		[/(10 ft\. × 4) (D\/1h)/, "$1  $2"],
		[/vertical\s{3,}foregrip\)/, "vertical foregrip)"]
	],
	// This Is My Gun p9–10: Damage runs into E/T, and a quality's last words stand apart.
	"TMG.1": [
		[/(4d4\+2) (1–2\/19–20)/, "$1  $2"],
		[/CLS,\s{2}DEP,\s{2}NUL\s{3}\(3R,\s{2}1U\)/, "CLS, DEP, NUL (3R, 1U)"],
		[/DEP,\s{2}NUL\s{3}\(3R,\s{2}1U\),\s{2}TBR/, "DEP, NUL (3R, 1U), TBR"],
		[/\(10×\s{2,}telescopic sight,\s{2,}bipod\)/, "(10× telescopic sight, bipod)"],
		[/integral\s{3,}tripod\)/, "integral tripod)"]
	],
	// p11: an ammunition's name runs into what it's available for.
	"TMG.2": [[/(programmable HE) (Grenade launchers)/, "$1  $2"]],
	// p10: an upgrade's availability runs into its location.
	"TMG.3": [[/grenade\s{3,}launcher\s{2,}Rail/, "grenade launcher  Rail"]],
	// Dragon's Fury p8–9: a cartridge's name and a quality's last words stand apart.
	"DF.1": [
		[/“heavy\s{2,}round”/, "“heavy round”"],
		[/\(Chylevsky\s{2,}device\)/, "(Chylevsky device)"],
		[/sight,\s{3,}bipod\)/, "sight, bipod)"],
		[/sight,\s{2,}bipod,\s{2,}muzzle brake\)/, "sight, bipod, muzzle brake)"]
	],
	// p10: a blast increment stands far from its BLS.
	"DF.2": [[/BLS\s{3,}\((\d+ ft\.)\)/, "BLS ($1)"]]
});

/**
 * Lines of every supplement's tables, fixed before they're read: a range or weight whose unit table mode sets apart
 * ("30  ft.", "4.6  lbs.") is one cell.
 */
const SUPPLEMENT_FIXES = Object.freeze([
	[/(\d)\s{2,}(ft\.)/g, "$1 $2"],
	[/(\d)\s{2,}(lbs?\.)/g, "$1 $2"]
]);

/** Misprinted names, by the name as printed. */
export const NAME_FIXES = Object.freeze({
	"Ahead of it’s time": "Ahead of its time",
	"Deonator, fuse (×3)": "Detonator, fuse (×3)",
	"Spingfield Armory M1903A4": "Springfield Armory M1903A4",
	"Rough-field capability, factoy": "Rough-field capability, factory",
	"Top speed increase (stage I, factory": "Top speed increase (stage I), factory",
	"Barrel , extended/threaded": "Barrel, extended/threaded"
});

/**
 * Misprinted cells, by table, row name (as fixed) and field. Each is a clear
 * typo that would stop a reader from parsing the cell.
 */
export const CELL_FIXES = Object.freeze([
	{ table: "4.15", name: "Code", field: "streetValue", from: "—’", to: "" },
	{ table: "4.15", name: "Improved poison, necrotizing", field: "streetValue", from: "$500)", to: "$500" },
	{ table: "4.18", name: "Pickup truck, light", field: "accelerationTurning", from: "3.4", to: "3/4" },
	{ table: "4.18", name: "Pickup truck, rally", field: "qualities", from: "APP (20), EVN (desert), ORD", to: "APP (20), ENV (desert), ORD" },
	{ table: "4.19", name: "APC, wheeled", field: "rangeFuel", from: "15//D", to: "15/D" },
	{ table: "4.29", name: "Missile launcher, super-heavy radar-guided anti-surface", field: "damage", from: "6d10 AP (60)", to: "6d10 (AP 60)" },
	{ table: "4.33", name: "Harpoon", field: "qualities", from: "BLD, (KEN +3)", to: "BLD, KEN (+3)" },
	{ table: "4.34", name: "Molotov cocktail (×2)", field: "qualities", from: "(AP 12), BLS (5 ft.)", to: "AP (12), BLS (5 ft.)" },
	{ table: "4.36", name: "Makarov PM, 9x18mm Makarov", field: "streetValue", from: "S180", to: "$180" },
	// The MP5K's Qualities cell prints "2", which isn't a quality.
	{ table: "4.42", name: "H&K MP5K, 9mm P", field: "qualities", from: "2", to: "" },
	// p277 prints "BLS 7550 ft., special)": the opening bracket is missing and a digit is wrong. Read as 750 ft., not the
	// 550 ft. a "7" standing for the bracket would give: 550 ft. is the 60mm round's (3d6), the launcher rounds' radii
	// rise with their size (40mm 400 ft., 60mm 550 ft., Carl Gustav 1,000 ft.), and the book's only other illumination
	// round burning 5d6 rounds, the 120mm artillery's (Table 4.29, p248), lights 750 ft. No errata settles it.
	{ table: "4.62", name: "81mm illumination", field: "qualities", from: "BLS 7550 ft., special)", to: "BLS (750 ft., special)" },
	// p260: the Thompson M1928's Ammo cell prints "special*", and the table's note lists the capacities it may come with.
	{ table: "4.43", name: "Thompson M1928, .45 ACP", field: "ammo", from: "special", to: "20M6 or 30M4 or 50D3 or 100D1" },
	// p249: the 25mm Gatling gun alone of the three prints no gatling quality, which every Gatling gun has (p303; M119).
	{ table: "4.29", name: "Gatling gun, 25mm", field: "qualities", from: "IMP, INA (–4)", to: "GAT, IMP, INA (–4)" },
	// This Is My Rifle p5–6: a grenade launcher's damage and threat are its ammunition's (the table's ∆ marks), the XM8's
	// street value loses a digit, and one threat range prints with a hyphen.
	{ table: "TMR.weapons", name: "H&K XM29 OICW, 20mm Grenade", field: "damage", from: "", to: "as ammo" },
	{ table: "TMR.weapons", name: "H&K XM29 OICW, 20mm Grenade", field: "errorThreat", from: "1–2/", to: "1–2/as ammo" },
	{ table: "TMR.weapons", name: "FN EGLM", field: "damage", from: "", to: "as ammo" },
	{ table: "TMR.weapons", name: "FN EGLM", field: "errorThreat", from: "1–3/", to: "1–3/as ammo" },
	{ table: "TMR.weapons", name: "H&K XM8 Lightweight Modular Carbine, 5.56×45mm NATO, Standard", field: "streetValue", from: "R$3,75", to: "R$3,750" },
	{ table: "TMR.weapons", name: "FN S.C.A.R.-H (Mk. 17), 7.62×51mm NATO, Carbine", field: "errorThreat", from: "1–2/19-20", to: "1–2/19–20" },
	// This Is My Gun p11: the Frag-12's range bonus and the Taser's one shot are text in the Qualities column; the
	// description keeps them.
	{ table: "TMG.2", name: "Frag-12 High Explosive Armor Piercing (HE-AP)", field: "qualities", from: "MIN (10 ft.), +20 ft. range", to: "MIN (10 ft.)" },
	{ table: "TMG.2", name: "Taser XREP (Extended Range Electronic Projectile)", field: "qualities", from: "Single shot only", to: "" },
	// p11: its Available For column names the kind of weapon as the rulebook's Table 4.62 does.
	{ table: "TMG.2", name: "25mm airburst programmable HE", field: "availableFor", from: "Grenade launchers", to: "Any grenade launcher" },
	// Red Heat p6 has no sub-category column; the ballistic knife is a knife (Table 4.32's KN).
	{ table: "RH.1", name: "Ballistic knife", field: "subCategory", from: "", to: "KN" }
]);

/**
 * What a weapon comes with that its row doesn't print (M119): the AI AW Covert's concealment case (p310).
 */
export const INCLUDES = Object.freeze({ "AI AW Covert, 7.62×51mm NATO": ["Concealment case"] });

/**
 * Ammunition the tables give only in footnotes (M119), as Table 4.62 rows of their own:
 * - each personal missile launcher's missiles, 2 upgrades a stockpile, weighing what its weight column's second figure
 *   gives for each missile (Table 4.58 ** and †, p273);
 * - the BS-1's extra grenades, 1 upgrade or R$80 each, 0.4 lbs. each (Table 4.57 ∆∆, p272);
 * - the reloads of a vehicle weapon that lists no ammunition, such as a missile launcher or torpedo: 1 upgrade and 10%
 *   of the weapon's street value (rounded up) a stockpile (Table 4.29 *, p251), the cost the loadout gives a blank.
 * A stockpile's weight is the rounds in one, which the weapon's ammo code gives.
 */
export const EXTRA_AMMUNITION = Object.freeze([
	{ name: "Missiles (Euromissile Milan)", availableFor: "Euromissile Milan", cost: "2", each: 14.8, rounds: 2, page: 273 },
	{ name: "Missiles (Raytheon FIM-92)", availableFor: "Raytheon FIM-92", cost: "2", each: 23, rounds: 2, page: 273 },
	{ name: "Missiles (Raytheon Javelin)", availableFor: "Raytheon Javelin", cost: "2", each: 25.1, rounds: 2, page: 273 },
	{ name: "Missiles (RSA SA-7)", availableFor: "RSA SA-7", cost: "2", each: 22, rounds: 2, page: 273 },
	{ name: "Extra grenade (RSA BS-1)", availableFor: "RSA BS-1", cost: "1", each: 0.4, rounds: 1, streetValue: "R$80", page: 272 },
	{ name: "Reloads (vehicle weapon without listed ammunition)", availableFor: "special", cost: "", each: 0, rounds: 0, page: 251, vehicle: true }
]);

/**
 * Upgrades the book describes but its tables don't list, as rows of their table: the bows' optic mount (p319), which
 * Table 4.60 leaves out, and tactical goggles (p287), other protective gear that Table 4.14 leaves out beside the
 * tactical glasses it does list. Each has a description and nothing else. The book gives no upgrade cost, time,
 * weight, DR, Complexity or street value, so those stay blank for the GC to set, as each one's written rule note says
 * (packs/src/upgrades).
 */
export const EXTRA_UPGRADES = Object.freeze([
	{ table: "4.60", name: "Optic mount (bows only)", page: 319, fields: { target: "weapon", availableFor: "any bow", group: "Melee and Hurled Weapon Upgrades" } },
	{ table: "4.14", name: "Tactical goggles", page: 287, fields: { target: "armor", slot: "other" } }
]);

/**
 * Every table, in book order: the pack it fills, how its rows are built
 * (`family`), its folder and the packs/text files its descriptions come
 * from. `noun` names one of its items for a generated description.
 */
const VEHICLE_TABLES = [
	["4.16", "Personal Ground Vehicles", "personal ground vehicle", "groundVehicle"],
	["4.17", "Mounts and Animal-Drawn Vehicles", "mount or animal-drawn vehicle", "mount"],
	["4.18", "Standard Ground Vehicles", "standard ground vehicle", "groundVehicle"],
	["4.19", "Heavy Ground Vehicles", "heavy ground vehicle", "groundVehicle"],
	["4.20", "Personal Aircraft", "personal aircraft", "aircraft"],
	["4.21", "Rotary-Wing Aircraft", "rotary-wing aircraft", "aircraft"],
	["4.22", "Performance Aircraft", "performance aircraft", "aircraft"],
	["4.23", "Service Aircraft", "service aircraft", "aircraft"],
	["4.24", "Personal Watercraft", "personal watercraft", "watercraft"],
	["4.25", "Standard Watercraft", "standard watercraft", "watercraft"],
	["4.26", "Ships", "ship", "watercraft"],
	["4.27", "Submarines", "submarine", "watercraft"]
].map(([id, folder, noun, icon], index) => ({
	id, pack: "vehicles", family: "vehicle", folder, noun, icon, vehicleType: VEHICLE_TYPES[index], text: ["vehicles"]
}));

/** The weapon pick tables: id, WEAPON_CATEGORIES key, folder, noun, icon and any extra config. */
const WEAPON_TABLE_LIST = [
	["4.30", "blunt", "Blunt Melee Weapons", "blunt melee weapon", "melee"],
	["4.31", "exoticBlunt", "Exotic Blunt Melee Weapons", "exotic blunt melee weapon", "melee"],
	["4.32", "edged", "Edged Melee Weapons", "edged melee weapon", "edged"],
	["4.33", "exoticEdged", "Exotic Edged Melee Weapons", "exotic edged melee weapon", "edged"],
	["4.34", "hurled", "Hurled Weapons", "hurled weapon", "hurled", { section: ["§ Hurled Weapons"], scope: "§ Hurled Weapons" }],
	["4.35", "exoticHurled", "Exotic Hurled Weapons", "exotic hurled weapon", "hurled", { section: ["§ Hurled Weapons"], scope: "§ Hurled Weapons" }],
	["4.36", "backupPistol", "Backup Pistols", "backup pistol", "pistol", { modelLines: true }],
	["4.37", "holdoutPistol", "Holdout Pistols", "holdout pistol", "pistol", { modelLines: true }],
	["4.38", "servicePistol", "Service Pistols", "service pistol", "pistol", { modelLines: true }],
	["4.39", "serviceRevolver", "Service Revolvers", "service revolver", "pistol", { modelLines: true }],
	["4.40", "backupRevolver", "Backup Revolvers", "backup revolver", "pistol", { modelLines: true }],
	["4.41", "huntingRevolver", "Hunting Revolvers", "hunting revolver", "pistol", { modelLines: true }],
	["4.42", "lightSmg", "Light Submachine Guns", "light submachine gun", "smg", { modelLines: true, section: ["§ Light Submachine Guns"] }],
	["4.43", "heavySmg", "Heavy Submachine Guns", "heavy submachine gun", "smg", { modelLines: true }],
	["4.44", "semiAutoRifle", "Semi-Automatic Rifles", "semi-automatic rifle", "rifle", { modelLines: true }],
	["4.45", "assaultRifle", "Assault Rifles", "assault rifle", "rifle", { modelLines: true }],
	["4.46", "boltActionRifle", "Bolt-Action Rifles", "bolt-action rifle", "rifle", { modelLines: true, section: ["§ Bolt-Action Rifles"] }],
	["4.47", "breakActionShotgun", "Break-Action Shotguns", "break-action shotgun", "shotgun", { modelLines: true, section: ["§ Break-Action Shotguns"] }],
	["4.48", "pumpActionShotgun", "Pump-Action Shotguns", "pump-action shotgun", "shotgun", { modelLines: true, section: ["§ Pump-Action Shotguns"] }],
	["4.49", "semiAutoShotgun", "Semi-Automatic Shotguns", "semi-automatic shotgun", "shotgun", { modelLines: true }],
	["4.50", "saw", "Squad Automatic Weapons", "squad automatic weapon", "machineGun", { modelLines: true }],
	["4.51", "gpmg", "General Purpose Machine Guns", "general purpose machine gun", "machineGun", { modelLines: true, section: ["§ General Purpose Machine Guns"] }],
	["4.52", "hmg", "Heavy Machine Guns", "heavy machine gun", "machineGun", { modelLines: true, section: ["§ Heavy Machine Guns"] }],
	["4.53", "flamethrower", "Flamethrowers", "flamethrower", "flamethrower", { section: ["§ Flamethrowers"], scope: "§ Flamethrowers" }],
	["4.54", "explosive", "Explosive Charges and Mines", "explosive charge or mine", "explosive", { section: ["§ Explosives", "§ Charges and Mines"], scope: "§ Charges and Mines" }],
	["4.55", "explosive", "Raw Explosives", "raw explosive", "explosive", { section: ["§ Explosives", "§ Raw Explosives"], scope: "§ Raw Explosives" }],
	["4.56", "mortar", "Mortars", "mortar", "mortar", { modelLines: true, section: ["§ Mortars"], scope: "§ Mortars" }],
	["4.57", "grenadeLauncher", "Grenade Launchers", "grenade launcher", "grenadeLauncher", { modelLines: true, section: ["§ Grenade Launchers"], scope: "§ Grenade Launchers" }],
	["4.58", "missileLauncher", "Missile Launchers", "missile launcher", "missileLauncher", { section: ["§ Missile Launchers"], scope: "§ Missile Launchers" }],
	["4.59", "rocketLauncher", "Rocket Launchers", "rocket launcher", "rocketLauncher", { section: ["§ Rocket Launchers"], scope: "§ Rocket Launchers" }]
];

/**
 * What each weapon category's table gives its entries: the folder (the book's
 * heading for the category), the noun of its generated sentence and its icon.
 * A supplement's one weapon table holds every category under group headings,
 * so its rows take these from their group (groupCategory).
 */
export const WEAPON_KINDS = Object.freeze(Object.fromEntries(WEAPON_TABLE_LIST.map(([, category, folder, noun, icon]) => [category, { folder, noun, icon }])));

/** A supplement's group heading, e.g. "Backup Pistols" or "Squad Automatic Weapons (SAW)": one naming a category (groupCategory). */
const WEAPON_GROUP = Object.freeze({ test: (label) => groupCategory(label) !== null });

/**
 * The weapon category a supplement's group heading names.
 * @param {string} label e.g. "Semi-Automatic Rifles"
 * @returns {string|null} A WEAPON_CATEGORIES key.
 */
export function groupCategory(label) {
	const plain = String(label ?? "").replace(/\s*\([A-Z]+\)$/, "").replace(/\s+/g, " ").trim().toLowerCase();
	return Object.entries(WEAPON_KINDS).find(([, kind]) => kind.folder.toLowerCase() === plain)?.[0] ?? null;
}

/** The side running head the supplements print, which table mode tacks onto a line. */
const NOISE = /\s*spycraft 2\.0 \| introduction\s*$/i;

/** A supplement's ammunition tables group their rows as Table 4.62 does. */
const AMMUNITION_GROUPS = /^[A-Z][A-Za-z ,]* Ammunition(?: \([^)]*\))?$/;

/**
 * The Bag Full of Guns supplements' tables (module/rules/books.js), read from
 * `.extract/books/<key>/table/`. Each book's weapons are one table under
 * category group headings; its upgrades, ammunition, armor and gadgets are
 * tables of their own, in the rulebook's columns. Entries go in a folder
 * named for the book (its `short`), then the subfolder given, the group and
 * the Caliber; their written text is in packs/text/<book>.json.
 */
const bookTable = (book, subfolder, config) => ({ ...config, book, folder: [bookOf(book).short, ...(subfolder ? [subfolder] : [])], text: [book] });
const EXPANSION_TABLES = [
	bookTable("bfog-rifle", null, { id: "TMR.weapons", pack: "weapons", family: "weapon", category: "assaultRifle", modelLines: true }),
	bookTable("bfog-rifle", "Weapon Upgrades", { id: "TMR.upgrades", pack: "upgrades", family: "weaponUpgrade", noun: "weapon upgrade", icon: "weaponUpgrade" }),
	bookTable("bfog-rifle", "Ammunition", { id: "TMR.ammunition", pack: "upgrades", family: "ammunition", noun: "type of ammunition", icon: "ammunition", groups: AMMUNITION_GROUPS }),
	bookTable("bfog-red-heat", null, { id: "RH.1", pack: "weapons", family: "weapon", groups: WEAPON_GROUP, groupFolders: true, modelLines: true }),
	bookTable("bfog-gun", null, { id: "TMG.1", pack: "weapons", family: "weapon", groups: WEAPON_GROUP, groupFolders: true, modelLines: true }),
	bookTable("bfog-gun", "Ammunition", { id: "TMG.2", pack: "upgrades", family: "ammunition", noun: "type of ammunition", icon: "ammunition", groups: AMMUNITION_GROUPS }),
	bookTable("bfog-gun", "Weapon Upgrades", { id: "TMG.3", pack: "upgrades", family: "weaponUpgrade", noun: "weapon upgrade", icon: "weaponUpgrade" }),
	bookTable("bfog-gun", null, { id: "TMG.4", pack: "armor", family: "armor", noun: "piece of armor", icon: "armor" }),
	bookTable("bfog-gun", null, { id: "TMG.5", pack: "gadgets", family: "mechanism", noun: "gadget Mechanism", icon: "mechanism" }),
	bookTable("bfog-dragons-fury", null, { id: "DF.1", pack: "weapons", family: "weapon", groups: WEAPON_GROUP, groupFolders: true, modelLines: true }),
	bookTable("bfog-dragons-fury", "Ammunition", { id: "DF.2", pack: "upgrades", family: "ammunition", noun: "type of ammunition", icon: "ammunition", groups: AMMUNITION_GROUPS })
];

export const GEAR_TABLES = Object.freeze([
	{ id: "4.9", pack: "gear", family: "gear", category: "E", folder: "Electronic", noun: "Electronic pick", icon: "electronic", text: ["electronic"] },
	{ id: "4.10", pack: "gadgets", family: "mechanism", folder: null, noun: "gadget Mechanism", icon: "mechanism", text: ["gadgets"] },
	{ id: "4.11", pack: "gear", family: "gear", category: "R", folder: "Resources", noun: "Resource pick", icon: "resource", text: ["resources"] },
	{ id: "4.12", pack: "gear", family: "gear", category: "S", folder: "Security", noun: "Security pick", icon: "security", text: ["security"] },
	{ id: "4.13", pack: "armor", family: "armor", folder: null, noun: "piece of armor or protective gear", icon: "armor", text: ["armor"] },
	{
		id: "4.14", pack: "upgrades", family: "armorUpgrade", folder: "Armor Upgrades", noun: "armor upgrade", icon: "armorUpgrade", text: ["armor"],
		extraUpgrades: EXTRA_UPGRADES.filter((extra) => extra.table === "4.14")
	},
	{ id: "4.15", pack: "gear", family: "gear", category: "T", folder: "Tradecraft", noun: "Tradecraft pick", icon: "tradecraft", text: ["tradecraft"] },
	...VEHICLE_TABLES,
	{
		id: "4.28", pack: "upgrades", family: "vehicleUpgrade", folder: "Vehicle Upgrades", noun: "vehicle upgrade", icon: "vehicleUpgrade",
		text: ["vehicle-upgrades"], groups: /^(?:(?:Appearance|Engine|Control|General|Structural|Tire) Modifications|Weapons)$/
	},
	{
		id: "4.29", pack: "upgrades", family: "vehicleWeapon", folder: "Vehicle Weapons", noun: "vehicle weapon", icon: "vehicleWeapon",
		text: ["vehicle-weapons", "ammunition"]
	},
	...WEAPON_TABLE_LIST.map(([id, category, folder, noun, icon, extra = {}]) => ({
		id, pack: "weapons", family: "weapon", folder, noun, icon, category, text: ["weapons", "firearms-1", "firearms-2"], ...extra
	})),
	{
		id: "4.60", pack: "upgrades", family: "weaponUpgrade", folder: "Weapon Upgrades", noun: "weapon upgrade", icon: "weaponUpgrade",
		text: ["weapon-upgrades"], groups: /^(?:Melee and Hurled Weapon Upgrades|Firearm Upgrades(?: Continued)?|Explosives Upgrades \(Detonators\))$/,
		extraUpgrades: EXTRA_UPGRADES.filter((extra) => extra.table === "4.60")
	},
	{ id: "4.61", pack: "upgrades", family: "detonator", folder: "Explosive Detonators", noun: "explosive detonator", icon: "detonator", text: ["weapons"], scope: "§ Raw Explosives" },
	{
		id: "4.62", pack: "upgrades", family: "ammunition", folder: "Ammunition", noun: "type of ammunition", icon: "ammunition",
		text: ["ammunition"], groups: AMMUNITION_GROUPS, extras: EXTRA_AMMUNITION
	},
	...EXPANSION_TABLES
]);

/** Column headings, as printed, to the fields they fill. */
const LABELS = Object.freeze({
	"picks by caliber": "name", "mechanisms by caliber": "name", "armor name": "name", "upgrade name": "name", upgrade: "name",
	vehicle: "name", "weapon name": "name", "ammunition type": "name", weapon: "name", ammunition: "name", mechanisms: "name",
	pr: "powerRating", cap: "cap", rng: "range", "sz/hand": "sizeHands", "sz/h": "sizeHands", battery: "battery", save: "damageSave",
	weight: "weight", wgt: "weight", comp: "complexity", year: "year", "street value": "streetValue", sv: "streetValue", value: "streetValue",
	"reputation/net worth": "reputation", type: "armorType", dr: "damageReduction", resistances: "resistances", dp: "defensePenalty",
	acp: "armorCheckPenalty", speed: "speed", "search dc": "noticeDc", upg: "upgrades", size: "size", occ: "occupancy",
	"a/t": "accelerationTurning", mph: "mph", "d/s": "defenseSave", cargo: "cargo", "r/f": "rangeFuel", qualities: "qualities",
	damage: "damage", dmg: "damage", "e/t": "errorThreat", ammo: "ammo", rec: "recoil", recoil: "recoil", sc: "subCategory", cost: "cost", time: "time",
	"available for": "availableFor", location: "location",
	// The supplements' columns: a range spelt out, the armor table's Notice DC, and an ammunition table with its blast and threat apart.
	range: "range", "notice/search dc": "noticeDc", "blast increment": "blast", "threat range": "threat"
});

/**
 * How each supplement's table-mode pages are cut into tables (tables.js
 * tableSegments), by book key: the pages its tables are on, the prefix of
 * their ids, their title line or, for a book without titles, the first
 * column label of each kind of table. `headerFixes` mend header lines table
 * mode splits or runs together; `labels` lets a header cell holding several
 * labels a single space apart be split into them. Every supplement drops its
 * running head (`noise`) and its bare page numbers (`pageNumbers`), and fixes
 * every line with `lineFixes` before its tables' own LINE_FIXES.
 */
const SUPPLEMENT_TABLES = Object.freeze({ noise: NOISE, labels: new Set(Object.keys(LABELS)), pageNumbers: true, lineFixes: SUPPLEMENT_FIXES });
/** A supplement's table title: "Table 1: Weapons". */
const NUMBERED_TITLE = /^Table\s+(\d+)\s*:\s*(.*)$/i;
export const BOOK_TABLES = Object.freeze({
	"bfog-rifle": {
		...SUPPLEMENT_TABLES, pages: { first: 5, last: 6 }, prefix: "TMR", untitled: { "weapon name": "weapons", upgrade: "upgrades", "ammunition type": "ammunition" },
		headerFixes: [[/Blast\s+Increment/, "Blast Increment"]]
	},
	"bfog-red-heat": { ...SUPPLEMENT_TABLES, pages: { first: 6, last: 7 }, prefix: "RH", title: NUMBERED_TITLE },
	"bfog-gun": { ...SUPPLEMENT_TABLES, pages: { first: 9, last: 11 }, prefix: "TMG", title: NUMBERED_TITLE, headerFixes: [[/Notice\/Search\s+DC/, "Notice/Search DC"]] },
	"bfog-dragons-fury": { ...SUPPLEMENT_TABLES, pages: { first: 7, last: 10 }, prefix: "DF", title: NUMBERED_TITLE }
});

/**
 * The fields a header's columns fill. A heading repeated in one header
 * (Table 4.28's SV, Time and Comp for ground, air and water vehicles) gets
 * "#2", "#3" on its later copies.
 * @param {string[]} labels
 * @returns {string[]}
 */
export function headerFields(labels) {
	const seen = new Map();
	return labels.map((label) => {
		const field = LABELS[stripMarks(label).toLowerCase()];
		if (!field) throw new Error(`Unknown gear table column "${label}".`);
		const count = (seen.get(field) ?? 0) + 1;
		seen.set(field, count);
		return count > 1 ? `${field}#${count}` : field;
	});
}

/**
 * A cell as stored: footnote marks dropped, an empty "—" cell blank, and a
 * dangling comma from a wrapped line trimmed. Dashes inside a cell stay as
 * printed ("—/1h", "1–2/19–20").
 */
export function cellValue(text) {
	const value = stripMarks(text).replace(/\s*,\s*$/, "");
	return /^[—–-]*$/.test(value) ? "" : value;
}

/**
 * Weapon or vehicle qualities with the commas a wrapped line drops put back:
 * "UNF SEN (radar 5)" is "UNF, SEN (radar 5)". Only top-level gaps count, so
 * a parameter such as "(radar M, thermal L)" is left alone.
 * @param {string} text
 * @returns {string}
 */
export function tidyQualities(text) {
	let depth = 0;
	let out = "";
	const value = String(text ?? "");
	for (let index = 0; index < value.length; index++) {
		const char = value[index];
		if (char === "(") depth++;
		if (char === ")") depth = Math.max(0, depth - 1);
		if (depth === 0 && char === " " && /[A-Z)]$/.test(out) && /^\d?[A-Z]{2,3}\b/.test(value.slice(index + 1)) && !out.endsWith(",")) {
			out += ", ";
			continue;
		}
		if (depth === 0 && char === "," && value[index + 1] && value[index + 1] !== " ") {
			out += ", ";
			continue;
		}
		out += char;
	}
	return out.replace(/\s+/g, " ").trim();
}

/**
 * How many come with one pick: "(×4)" and "(×2, encrypted)" in a name (p228).
 * @param {string} name
 * @returns {number}
 */
export function quantityOf(name) {
	return Number(/\(×\s*(\d+)/.exec(name)?.[1] ?? 1);
}

/** A weight in pounds, 0 for a relative weight ("+1 lbs." counts, "–25%" doesn't). */
function weightOf(text) {
	if (/%/.test(text)) return 0;
	return Math.max(0, parseWeight(text));
}

/** A whole number from a count cell ("1*", "—", "15/3" for Reputation cost/upgrades). */
function countOf(text) {
	const parts = String(text).split("/");
	return Math.max(0, parseNumber(parts.at(-1)) ?? 0);
}

/* -------------------------------------------- */
/*  Reading the tables                          */
/* -------------------------------------------- */

/**
 * Every table's rows as named fields, with wrapped rows joined, sub-rows
 * attached and non-item rows skipped.
 * @param {{page: number, text: string}[]} pages Table-mode pages, p228–277.
 * @returns {{tables: object[], skipped: object[], orphans: object[]}}
 */
export function readGearTables(pages, book = RULEBOOK) {
	const segments = tableSegments(pages, { book: BOOK_TABLES[book] ?? null });
	const result = { tables: [], skipped: [], orphans: [] };
	for (const config of GEAR_TABLES.filter((table) => (table.book ?? RULEBOOK) === book)) {
		const mine = segments.filter((segment) => segment.id === config.id);
		if (!mine.length) throw new Error(`Table ${config.id} wasn't found in the extracted pages.`);
		const table = readGearTable(config, mine);
		result.tables.push(table);
		for (const key of ["skipped", "orphans"]) result[key].push(...table[key].map((entry) => ({ table: config.id, ...entry })));
	}
	return result;
}

/**
 * One table's rows as named fields.
 * @param {object} config A GEAR_TABLES entry.
 * @param {ReturnType<typeof tableSegments>} segments The table's segments.
 */
export function readGearTable(config, segments) {
	const table = readTable(segments, {
		groups: config.groups, skip: SKIP, modelLines: config.modelLines, fixes: [...(BOOK_TABLES[config.book]?.lineFixes ?? []), ...(LINE_FIXES[config.id] ?? [])]
	});
	// Each page's header may order or name its columns differently (Table 4.62 drops a column on p277).
	const fieldsByPage = new Map(segments.map((segment) => [segment.page, headerFields(segment.header.map(({ text }) => text))]));
	const rows = table.items.map((item) => rowFields(config, item, fieldsByPage.get(item.page)));
	return { config, title: table.title, rows, footnotes: table.footnotes, skipped: table.skipped, orphans: table.orphans };
}

/** A row's cells as named fields, with its name, marks and sub-rows. */
function rowFields(config, item, fields) {
	const named = (cells) => {
		const values = {};
		const marks = {};
		fields.forEach((field, index) => {
			values[field] = cellValue(cells[index]);
			marks[field] = marksOf(cells[index]);
		});
		return { values, marks };
	};
	const { values, marks } = named(item.cells);
	const main = fixName(cellValue(item.nameParts.main));
	const tails = item.nameParts.tails.map(cellValue).filter(Boolean);
	const lead = fixName(cellValue(item.nameParts.lead));
	const row = {
		table: config.id,
		page: item.page,
		caliber: item.caliber,
		group: item.group,
		indented: item.indented,
		afterSection: item.afterSection,
		afterFootnotes: item.afterFootnotes,
		values,
		marks,
		nameParts: { lead, main, tails },
		name: fixName(values.name),
		subRows: item.subRows.map((sub) => ({ page: sub.page, isRow: sub.isRow, ...named(sub.cells), text: stripMarks(sub.cells.filter(Boolean).join(" ")) }))
	};
	return row;
}

function fixName(name) {
	return NAME_FIXES[name] ?? name;
}

/** Apply CELL_FIXES to a row's fields, noting each one used. */
function applyCellFixes(tableId, name, system, used) {
	for (const fix of CELL_FIXES) {
		if (fix.table !== tableId || fix.name !== name) continue;
		const [field, sub] = fix.field.split(".");
		const holder = sub ? system[field] : system;
		const key = sub ?? field;
		if (holder?.[key] === fix.from) {
			holder[key] = fix.to;
			used.add(fix);
		}
	}
}

/* -------------------------------------------- */
/*  Building entries                            */
/* -------------------------------------------- */

/**
 * baseSystem for a table's entry, cited from the table's book.
 * @param {{book?: string}} config The table's config.
 * @param {object} fields baseSystem's fields but the book.
 */
const bookSystem = (config, fields) => baseSystem({ ...fields, book: config.book });

/** The fields every gear model shares (gearSchema in module/data-models/gear.js). */
function baseSystem({ page, book = RULEBOOK, caliber, weight = 0, quantity = 1, complexity = "", year = "", streetValue = "", includes = [] }) {
	return {
		description: "",
		source: sourceFor(page, book),
		caliber,
		weight,
		quantity,
		complexity: tidyComplexity(complexity),
		year,
		streetValue,
		includes,
		pick: { source: "", category: "" },
		carried: true
	};
}

/** Complexity with a dropped slash put back: "20+1" is "20/+1" (p257). */
function tidyComplexity(text) {
	return /^\d+\+\d+$/.test(text) ? text.replace("+", "/+") : text;
}

/** The empty columns of an upgrade (UpgradeModel), for the builders to fill. */
function upgradeSystem(base, fields) {
	const variant = () => ({ streetValue: "", time: "", complexity: "" });
	return {
		...base,
		slot: "",
		worn: false,
		target: "weapon",
		cost: 0,
		availableFor: "",
		location: "",
		time: "",
		group: "",
		ground: variant(),
		air: variant(),
		water: variant(),
		damageReduction: "",
		resistances: "",
		defensePenalty: "",
		armorCheckPenalty: "",
		speed: "",
		noticeDc: "",
		damage: "",
		errorThreat: "",
		sizeHands: "",
		qualities: "",
		installedIn: "",
		...fields
	};
}

function weaponSystem(base, fields) {
	return {
		...base,
		category: "blunt",
		damage: "",
		errorThreat: "",
		ammo: "",
		recoil: "",
		range: "",
		sizeHands: "",
		qualities: "",
		subCategory: "",
		upgrades: 0,
		upgradeCost: 0,
		time: "",
		installedIn: "",
		...fields
	};
}

function ammunitionSystem(base, fields) {
	return { ...base, availableFor: "", damage: "", errorThreat: "", qualities: "", cost: "", firstStockpile: false, stockpiles: 1, weapon: "", ...fields };
}

/** The Caliber a row's section gives it, and the key its id uses: 1–5, "rep", or 0 for upgrades. */
function caliberOf(row) {
	if (row.caliber === "rep") return { caliber: 5, key: "rep" };
	return { caliber: row.caliber ?? 0, key: row.caliber ?? 0 };
}

/**
 * The footnotes a row's marks point at, by field.
 * @returns {{field: string, mark: string, text: string}[]}
 */
function rowFootnotes(row, footnotes) {
	return Object.entries(row.marks).flatMap(([field, marks]) => marks.flatMap((mark) => {
		const note = footnotes.find((footnote) => footnote.mark === mark);
		return note ? [{ field, mark, text: note.text }] : [];
	}));
}

/** Footnotes that set a field: a team gets one vehicle each (p238, p241, p244), a weapon comes with poison (p257, p265). */
const PER_TEAM = /per team member/i;
/** Table 4.9's †: each pick gives each team member one (p229). Laptops carry the mark for its recharging only (Q16; M145). */
const TEAM_GEAR = /to each team member/i;
const POISON = /comes with 12 doses of any Caliber I poison/i;
/** Footnotes M120 reads: an armor that takes trauma plates (p235), a Reputation-only vehicle's cost in its Upg cell (p242–246), and the tractor-trailer's options (p240). */
const TRAUMA_PLATES = /can accept trauma plates/i;
const REPUTATION_UPGRADES = /left of the slash is the vehicle.s Reputation cost/i;
const TRAILER_OPTIONS = /If the sleeper cab is chosen/i;
/**
 * Footnotes the vehicle tables print against a cell (p241–246):
 * - a speed "per the wind" (Tables 4.20, 4.25, 4.26; the WND quality, p297) or "per the Acrobatics/Skydiving check"
 *   (Table 4.20; p110): the cell has no number, so it takes the pointer's word in the number's place;
 * - a maximum depth: Table 4.27's is the feet in its Size cell, the submersible sled's is in its note (Table 4.24 †);
 * - the inflatable assault boat (Table 4.25 *), whose 3 minutes its written rule note gives (packs/src/vehicles).
 * Table 4.25 prints the racing yacht's Acceleration as "*", the inflatable note's mark; on a speed cell that can only
 * be the wind's "**" misprinted, as the yacht's WND quality bears out.
 */
const PER_WIND = /^Per the wind/i;
const PER_SKYDIVING = /^Per the Acrobatics\/Skydiving check/i;
const INFLATABLE = /is inflatable/i;
const DEPTH_IN_SIZE = /^This is the vehicle.s maximum depth/i;
const DEPTH_IN_NOTE = /maximum depth of ([\d,]+ ft\.)/i;
const SPEED_FIELDS = Object.freeze(["accelerationTurning", "mph"]);
/** The word a speed cell's pointer puts where its number would be: "Wind/1", "Skydiving". */
export const SPEED_POINTERS = Object.freeze({ wind: "Wind", skydiving: "Skydiving" });

/**
 * A vehicle's speed cell with its footnote's pointer in the place of the number it doesn't print.
 * @param {string} cell The cell without its marks: "/1", "", "0/2".
 * @param {{field: string, text: string}[]} notes The row's footnotes.
 * @param {string} field "accelerationTurning" or "mph".
 * @returns {string}
 */
export function speedCell(cell, notes, field) {
	const mine = notes.filter((note) => note.field === field);
	const word = mine.some((note) => PER_WIND.test(note.text) || INFLATABLE.test(note.text)) ? SPEED_POINTERS.wind
		: mine.some((note) => PER_SKYDIVING.test(note.text)) ? SPEED_POINTERS.skydiving : "";
	if (!word) return cell ?? "";
	const value = String(cell ?? "");
	return value.startsWith("/") || value === "" ? `${word}${value}` : value;
}

/**
 * A vehicle's maximum depth as its column holds it, e.g. "500 ft.": the feet a submarine's Size cell prints (Table
 * 4.27 *, p246), or what the submersible sled's note gives (Table 4.24 †, p244). "" for a vehicle with none.
 * @param {string} size The Size cell.
 * @param {{field: string, text: string}[]} notes The row's footnotes.
 * @returns {string}
 */
export function maxDepthCell(size, notes) {
	const mine = notes.filter((note) => note.field === "size");
	const noted = mine.map((note) => DEPTH_IN_NOTE.exec(note.text)?.[1]).find(Boolean);
	if (noted) return noted;
	if (!mine.some((note) => DEPTH_IN_SIZE.test(note.text))) return "";
	return String(size ?? "").match(/([\d,]+ ft\.)\s*\)/)?.[1] ?? "";
}

/** Footnotes marking the ammunition a weapon comes with, which set `firstStockpile` (p249, p275). */
const FIRST_STOCKPILE = /first stockpile that comes with|automatically comes with any 1 ammunition type bearing/i;

/**
 * Every entry the tables give, grouped by pack, with folder paths.
 * @param {ReturnType<typeof readGearTables>} read
 * @returns {{entries: object[], report: object}}
 */
export function buildGearEntries(read) {
	const entries = [];
	const report = { footnotes: [], cellFixes: new Set(), merged: [] };
	for (const { config, rows, footnotes } of read.tables) {
		const used = new Set();
		const noted = (row) => {
			const notes = rowFootnotes(row, footnotes);
			for (const note of notes) {
				if (PER_TEAM.test(note.text) && config.family === "vehicle" && note.field === "name") continue;
				if (POISON.test(note.text) || FIRST_STOCKPILE.test(note.text)) continue;
				if (config.family === "armor" && note.field === "name" && TRAUMA_PLATES.test(note.text)) continue;
				if (config.family === "vehicle" && note.field === "upgrades" && (REPUTATION_UPGRADES.test(note.text) || TRAILER_OPTIONS.test(note.text))) continue;
				if (config.family === "vehicle" && SPEED_FIELDS.includes(note.field) && (PER_WIND.test(note.text) || PER_SKYDIVING.test(note.text) || INFLATABLE.test(note.text))) continue;
				if (config.family === "vehicle" && note.field === "size" && (DEPTH_IN_SIZE.test(note.text) || DEPTH_IN_NOTE.test(note.text))) continue;
				if (config.family === "vehicle" && note.field === "name" && INFLATABLE.test(note.text)) continue;
				used.add(`${note.mark} ${note.text.slice(0, 60)}`);
			}
			return notes;
		};
		let model = "";
		let weapon = null;
		for (const row of rows) {
			const notes = noted(row);
			const built = buildRow(config, row, notes, { model, weapon });
			if (built.model !== undefined) model = built.model;
			if (built.weapon !== undefined) weapon = built.weapon;
			for (const entry of built.entries) {
				applyCellFixes(config.id, entry.name, entry.system, report.cellFixes);
				entries.push(entry);
			}
		}
		for (const note of used) report.footnotes.push(`${config.id} ${note}`);
		entries.push(...(config.extras ?? []).map((extra) => extraAmmunition(config, extra)));
		entries.push(...(config.extraUpgrades ?? []).map((extra) => extraUpgrade(config, extra)));
	}
	return { entries: dedupe(entries, report), report };
}

/**
 * Drop repeats: a row printed twice in one section (Table 4.19's tractor-
 * trailer), and armor sub-items that come with several suits, which keep
 * the lowest Caliber.
 */
function dedupe(entries, report) {
	const kept = new Map();
	const out = [];
	for (const entry of entries) {
		// A vehicle's option rows hang under one of its two printed rows (Table 4.19's tractor-trailer), so they don't tell them apart.
		const statKey = JSON.stringify({ ...entry.system, caliber: 0, source: "", includes: [], ...(entry.system.optionRows ? { optionRows: [] } : {}) }).replace(/[+–−-]0\b/g, "0");
		const key = entry.shared ? `${entry.table}:${entry.name}:${statKey}` : `${entry.table}:${entry.name}:${entry.caliberKey}:${entry.group ?? ""}:${statKey}`;
		const earlier = kept.get(key);
		if (earlier) {
			report.merged.push(`${entry.table} ${entry.name}`);
			if (entry.shared && entry.system.caliber < earlier.system.caliber) earlier.system.caliber = entry.system.caliber;
			if (entry.system.optionRows?.length && !earlier.system.optionRows?.length) earlier.system.optionRows = entry.system.optionRows;
			continue;
		}
		kept.set(key, entry);
		out.push(entry);
	}
	return out;
}

/**
 * One table row's entries.
 * @returns {{entries: object[], model?: string, weapon?: object|null}}
 */
function buildRow(config, row, notes, state) {
	const { caliber, key } = caliberOf(row);
	const v = row.values;
	const page = row.page;
	const common = { table: config.id, pack: config.pack, caliberKey: key, group: row.group, row, config };
	switch (config.family) {
		case "gear": {
			const reputationOnly = key === "rep" && config.category !== "R";
			const system = {
				...bookSystem(config, { page, caliber, weight: weightOf(v.weight ?? ""), quantity: quantityOf(row.name), complexity: v.complexity ?? "", year: v.year ?? "",
					streetValue: reputationOnly ? "" : v.streetValue ?? "" }),
				category: config.category,
				powerRating: v.powerRating ?? "",
				cap: v.cap ?? "",
				range: v.range ?? "",
				sizeHands: v.sizeHands ?? "",
				battery: v.battery ?? "",
				damageSave: v.damageSave ?? "",
				// When only Reputation or Net Worth buys it, the SV column lists that cost (p229 note).
				reputation: reputationOnly ? v.streetValue ?? "" : v.reputation ?? "",
				// The section after Caliber V: bought only that way, Resources too (p227, p232; M120).
				reputationOnly: key === "rep",
				// One to each team member (Table 4.9 †, p229): the note gives "1 radio" each, so only the radio rows, not the
				// laptops, receivers or transceivers its free recharge also covers (Q16; M145, M147).
				perTeam: notes.some((note) => note.field === "name" && TEAM_GEAR.test(note.text)) && /^radio\b/i.test(row.name)
			};
			return { entries: [{ ...common, name: row.name, type: "gear", icon: config.icon, system }] };
		}
		case "mechanism": {
			// When only Reputation or Net Worth buys it, the Street Value column lists that cost (Table 4.10 *, p231; M120).
			const standing = key === "rep";
			const system = {
				...bookSystem(config, { page, caliber, weight: weightOf(v.weight), quantity: quantityOf(row.name), complexity: v.complexity, year: v.year,
					streetValue: standing ? "" : v.streetValue }),
				reputation: standing ? v.streetValue ?? "" : "",
				reputationOnly: standing,
				powerRating: v.powerRating,
				cap: v.cap,
				range: v.range,
				sizeHands: v.sizeHands,
				battery: v.battery,
				damageSave: v.damageSave,
				housing: ""
			};
			return { entries: [{ ...common, name: row.name, type: "mechanism", icon: config.icon, system }] };
		}
		case "armor": {
			const subs = row.subRows.filter((sub) => sub.isRow).map((sub) => {
				const name = cellValue(sub.values.name).replace(/^\+\s*/, "");
				return { ...common, name, type: "armor", shared: true, caliberKey: "included", group: "Included Items", ...armorEntry(config, sub, name, caliber) };
			});
			const main = { ...common, name: row.name, type: "armor", ...armorEntry(config, row, row.name, caliber) };
			main.system.includes = subs.map((sub) => sub.name);
			// **: this armor can accept trauma plates (Table 4.13, p235; M120).
			main.system.traumaPlates = notes.some((note) => note.field === "name" && TRAUMA_PLATES.test(note.text));
			return { entries: [main, ...subs] };
		}
		case "armorUpgrade": {
			const system = upgradeSystem(bookSystem(config, { page, caliber: 0, weight: weightOf(v.weight), complexity: v.complexity, year: v.year, streetValue: v.streetValue }), {
				target: "armor",
				slot: INSTALLED_ARMOR_UPGRADES.test(row.name) ? "" : armorSlot(row.name, false),
				cost: countOf(v.cost),
				damageReduction: v.damageReduction,
				resistances: v.resistances,
				defensePenalty: v.defensePenalty,
				armorCheckPenalty: v.armorCheckPenalty,
				speed: v.speed,
				noticeDc: v.noticeDc
			});
			return { entries: [{ ...common, name: row.name, type: "upgrade", icon: config.icon, system }] };
		}
		case "vehicle":
			return { entries: vehicleEntries(config, row, notes, common, caliber) };
		case "vehicleUpgrade": {
			const variant = (suffix) => ({ streetValue: v[`streetValue${suffix}`], time: v[`time${suffix}`], complexity: tidyComplexity(v[`complexity${suffix}`]) });
			const system = upgradeSystem(bookSystem(config, { page, caliber: 0 }), {
				target: "vehicle",
				cost: countOf(v.cost),
				group: row.group,
				ground: variant(""),
				air: variant("#2"),
				water: variant("#3")
			});
			return { entries: [{ ...common, name: row.name, type: "upgrade", icon: config.icon, system }] };
		}
		case "vehicleWeapon":
			return vehicleWeaponEntries(config, row, common, state);
		case "weapon":
			return weaponEntries(config, row, notes, common, caliber, state);
		case "weaponUpgrade":
		case "detonator": {
			const system = upgradeSystem(bookSystem(config, { page, caliber: 0, weight: weightOf(v.weight ?? ""), quantity: quantityOf(row.name),
				complexity: v.complexity ?? "", year: v.year ?? "", streetValue: v.streetValue ?? "" }), {
				target: "weapon",
				cost: countOf(v.cost ?? ""),
				availableFor: v.availableFor ?? "",
				location: v.location ?? "",
				time: v.time ?? "",
				group: config.family === "detonator" ? config.folder : row.group,
				damage: v.damage ?? "",
				errorThreat: v.errorThreat ?? "",
				sizeHands: v.sizeHands ?? "",
				qualities: tidyQualities(v.qualities ?? "")
			});
			return { entries: [{ ...common, group: system.group, name: row.name, type: "upgrade", icon: config.icon, system }] };
		}
		case "ammunition": {
			const system = ammunitionSystem(bookSystem(config, { page, caliber: 0, weight: weightOf(v.weight ?? ""), quantity: quantityOf(row.name), complexity: v.complexity ?? "", streetValue: v.streetValue ?? "" }), {
				availableFor: v.availableFor ?? GROUP_AVAILABILITY[row.group] ?? "",
				damage: v.damage ?? "",
				// A table with its threat range in a column of its own has no error range to print.
				errorThreat: v.errorThreat ?? (v.threat ? `—/${v.threat}` : ""),
				// Likewise a blast increment of its own is the BLS quality.
				qualities: tidyQualities(v.qualities ?? (v.blast ? `BLS (${v.blast.trim()})` : "")),
				cost: v.cost ?? "",
				// Ω: may be chosen as the first stockpile that comes with the weapon (p275); a supplement says so in a footnote.
				firstStockpile: row.marks.name.includes(OMEGA) || notes.some((note) => note.field === "name" && FIRST_STOCKPILE.test(note.text))
			});
			return { entries: [{ ...common, name: row.name, type: "ammunition", icon: config.icon, system }] };
		}
		default:
			throw new Error(`No builder for ${config.family}.`);
	}
}

/**
 * One of EXTRA_AMMUNITION's rows as a Table 4.62 entry, in a group of its own.
 * @param {object} config The table's.
 * @param {(typeof EXTRA_AMMUNITION)[number]} extra
 * @returns {object}
 */
function extraAmmunition(config, extra) {
	const weight = Math.round(extra.each * Math.max(1, extra.rounds) * 10) / 10;
	const system = ammunitionSystem(baseSystem({ page: extra.page, caliber: 0, weight: extra.rounds ? weight : 0, streetValue: extra.streetValue ?? "" }), {
		availableFor: extra.availableFor, cost: extra.cost
	});
	// Vehicle weapons' reloads are Vehicle gear, as the weapons are (p301).
	if (extra.vehicle) system.pick = { source: "", category: "V" };
	return { table: config.id, pack: config.pack, caliberKey: 0, group: "Launcher Reloads", config, name: extra.name, type: "ammunition", icon: config.icon, system };
}

/**
 * One of EXTRA_UPGRADES' rows as an entry of its table, in the group it names.
 * @param {object} config The table's.
 * @param {(typeof EXTRA_UPGRADES)[number]} extra
 * @returns {object}
 */
function extraUpgrade(config, extra) {
	const system = upgradeSystem(baseSystem({ page: extra.page, caliber: 0 }), extra.fields);
	return { table: config.id, pack: config.pack, caliberKey: 0, group: extra.fields.group, config, name: extra.name, type: "upgrade", icon: config.icon, system };
}

/** p275 prints no Available For column; its group headings say what each group fits. */
const GROUP_AVAILABILITY = Object.freeze({
	"Grenade Launcher Ammunition": "any grenade launcher",
	"Mortar Ammunition": "any mortar",
	"Rocket Launcher Ammunition": "any rocket launcher"
});

/**
 * Table 4.14's true upgrades, installed in a piece of armor or protective gear.
 * Its other rows are helmets, shields and other protective gear (p286–288).
 */
const INSTALLED_ARMOR_UPGRADES = /^(camouflage|face (cage|shield) kit|personal tailoring|trauma plates|weight reduction)$/i;

/**
 * The slot a piece of armor or protective gear takes (p286).
 * @param {string} name
 * @param {boolean} armored Whether it has an armor type (P, M or F).
 */
function armorSlot(name, armored) {
	return /^helmet\b/i.test(name) ? "helmet" : /^shield\b/i.test(name) ? "shield" : armored ? "armor" : "other";
}

/** An armor row's system and slot (Table 4.13, p232–233). */
function armorEntry(config, row, name, caliber) {
	const v = row.values;
	const type = /^[PMF]$/.test(v.armorType) ? v.armorType : "";
	const slot = armorSlot(name, Boolean(type));
	const system = {
		...bookSystem(config, { page: row.page, caliber, weight: weightOf(v.weight), quantity: quantityOf(name), complexity: v.complexity, year: v.year, streetValue: v.streetValue }),
		slot,
		armorType: type,
		damageReduction: v.damageReduction,
		resistances: v.resistances,
		defensePenalty: v.defensePenalty,
		armorCheckPenalty: v.armorCheckPenalty,
		speed: v.speed,
		noticeDc: v.noticeDc,
		upgrades: countOf(v.upgrades),
		traumaPlates: false,
		worn: false
	};
	const icon = { armor: "armor", helmet: "helmet", shield: "shield", other: "otherProtection" }[slot];
	return { system, icon };
}

/** A vehicle row, with what comes with it and, for Table 4.19's tractor-trailer, its cab and trailer options. */
function vehicleEntries(config, row, notes, common, caliber) {
	const standing = common.caliberKey === "rep";
	const vehicle = (source, name, extra = {}) => {
		const v = source.values;
		return {
			...common,
			name,
			type: "vehicle",
			icon: config.icon,
			system: {
				...bookSystem(config, { page: source.page, caliber, quantity: quantityOf(name), complexity: v.complexity, year: v.year, streetValue: v.streetValue }),
				vehicleType: config.vehicleType,
				size: v.size,
				occupancy: v.occupancy,
				// A speed its note gives by the wind or the Skydiving check takes the pointer (p241, p244–245).
				accelerationTurning: source === row ? speedCell(v.accelerationTurning, notes, "accelerationTurning") : v.accelerationTurning,
				mph: source === row ? speedCell(v.mph, notes, "mph") : v.mph,
				defenseSave: v.defenseSave,
				upgrades: countOf(v.upgrades),
				cargo: v.cargo,
				rangeFuel: v.rangeFuel,
				qualities: tidyQualities(v.qualities),
				// A submarine's maximum depth, and the submersible sled's (p244, p246); blank for every other vehicle.
				maxDepth: source === row ? maxDepthCell(v.size, notes) : "",
				perTeam: false,
				// A Reputation-only vehicle's Upg cell is "Reputation/upgrades"; its Net Worth is the Reputation × $50,000
				// (p242–246; M120).
				reputation: standing ? standingCostText(parseNumber(String(v.upgrades).split("/")[0]) ?? 0) : "",
				reputationOnly: standing,
				optionRows: [],
				...extra
			}
		};
	};
	const perTeam = notes.some((note) => note.field === "name" && PER_TEAM.test(note.text));
	// The trailers listed under Table 4.19's notes go with the tractor-trailer, a Caliber II pick (p240).
	if (row.afterFootnotes) {
		// Each is taken with the cab for 1 of its upgrades, never with a pick of its own (Table 4.19 *; M120).
		const trailer = vehicle(row, row.name);
		trailer.system.caliber = 0;
		return [{ ...trailer, group: "Trailers", caliberKey: "trailer" }];
	}
	const main = vehicle(row, row.name, { perTeam });
	main.system.includes = row.subRows.filter((sub) => !sub.isRow).map((sub) => sub.text.replace(/^\+\s*/, "").replace(/\s*\(see page \d+\)\s*$/i, ""));
	// Stat rows under a vehicle are its options: the tractor-trailer's sleeper cab and trailers (p240). Each is taken
	// with the vehicle for 1 of its upgrades (Table 4.19 *), so they're kept on it, with the cells each prints (M120).
	main.system.optionRows = row.subRows.filter((sub) => sub.isRow).map((sub) => {
		const name = cellValue(sub.values.name).replace(/^\+\s*/, "");
		const s = sub.values;
		return {
			key: optionKey(name), name, size: s.size, occupancy: s.occupancy, accelerationTurning: s.accelerationTurning, mph: s.mph,
			defenseSave: s.defenseSave, cargo: s.cargo, rangeFuel: s.rangeFuel, qualities: tidyQualities(s.qualities), year: s.year, streetValue: s.streetValue
		};
	});
	return [main];
}

/** A vehicle weapon, or an ammunition row under the weapon above it (Table 4.29, p246–249). */
function vehicleWeaponEntries(config, row, common, state) {
	const v = row.values;
	const base = bookSystem(config, { page: row.page, caliber: 0, complexity: v.complexity, year: v.year, streetValue: v.streetValue });
	if (/^\+/.test(v.cost)) {
		const weapon = state.weapon;
		// Like the weapon, its ammunition is Vehicle gear (p301).
		const system = ammunitionSystem({ ...base, pick: { source: "", category: "V" } }, {
			availableFor: weapon?.name ?? "",
			damage: v.damage,
			errorThreat: v.errorThreat,
			qualities: tidyQualities(v.qualities),
			cost: v.cost,
			// *: one type so marked comes with the weapon (p249).
			firstStockpile: row.marks.name.includes("*")
		});
		return { entries: [{ ...common, name: `${row.name} (${weapon?.name ?? ""})`, type: "ammunition", icon: "vehicleAmmunition", group: "Ammunition", ammoFor: weapon?.name, system }] };
	}
	const system = weaponSystem(base, {
		category: "vehicle",
		subCategory: vehicleWeaponType(row.name),
		damage: v.damage,
		errorThreat: v.errorThreat,
		ammo: v.ammo,
		range: v.range,
		qualities: tidyQualities(v.qualities),
		upgradeCost: countOf(v.cost),
		time: v.time
	});
	const entry = { ...common, name: row.name, type: "weapon", icon: config.icon, system };
	return { entries: [entry], weapon: entry };
}

/**
 * A weapon row. Firearm tables print a model on its own line with a row per
 * cartridge under it, or the model on the row and the cartridge on the line
 * below; either way the entry is "Model, cartridge".
 */
function weaponEntries(config, row, notes, common, caliber, state) {
	const v = row.values;
	let model = state.model;
	let name = row.name;
	if (config.modelLines) {
		const cartridge = (parts) => parts.filter(Boolean).join(" ");
		// A Caliber or group heading ends the model above it.
		if (row.afterSection) model = "";
		if (row.nameParts.lead) model = row.nameParts.lead;
		// A row indented under its model is one of its cartridges or configurations ("Standard", "Carbine"; This Is My Rifle p5).
		if (row.nameParts.lead || /^[.\d]/.test(row.nameParts.main) || (row.indented && model)) {
			name = `${model}, ${cartridge([row.nameParts.main, ...row.nameParts.tails])}`;
		} else {
			model = row.nameParts.main;
			const chamber = cartridge(row.nameParts.tails);
			name = chamber ? `${model}, ${chamber}` : model;
		}
	}
	// A supplement's model line may carry its cartridge after a dash: "FN SCAR-L (Mk. 16) — 5.56×45mm NATO".
	name = name.replace(/\s+—\s+/g, ", ");
	model = model?.replace(/\s+—\s+/g, ", ");
	const includes = notes.some((note) => POISON.test(note.text)) ? ["12 doses of any Caliber I poison"] : [...(INCLUDES[name] ?? [])];
	// A supplement's weapon table takes each row's category from its group heading, or from CATEGORY_FIXES where the
	// row's weapon isn't what the heading says (an assault rifle's underbarrel grenade launcher).
	const fixed = (CATEGORY_FIXES[config.id] ?? []).find(([pattern]) => pattern.test(name))?.[1];
	const category = fixed ?? config.category ?? groupCategory(row.group);
	if (!category) throw new Error(`${config.id}: no weapon category for "${name}" under "${row.group}".`);
	const kind = WEAPON_KINDS[category];
	const system = weaponSystem(bookSystem(config, { page: row.page, caliber, weight: weightOf(v.weight ?? ""), quantity: quantityOf(name), complexity: v.complexity ?? "",
		year: v.year ?? "", streetValue: v.streetValue ?? "", includes }), {
		category,
		damage: v.damage,
		errorThreat: v.errorThreat,
		ammo: v.ammo,
		recoil: v.recoil ?? "",
		range: v.range,
		sizeHands: v.sizeHands,
		qualities: tidyQualities(v.qualities),
		subCategory: v.subCategory ?? "",
		upgrades: countOf(v.upgrades ?? "")
	});
	return { entries: [{ ...common, name, model: config.modelLines ? model : name, type: "weapon", icon: config.icon ?? kind.icon, noun: config.noun ?? kind.noun, system }], model };
}

/**
 * Rows of a supplement's weapon table whose category isn't its group's or table's, by table id: patterns over the
 * entry's name and the category each is.
 */
export const CATEGORY_FIXES = Object.freeze({
	// This Is My Rifle (p5–6) is assault rifles, but the XM29's upper half is a 20mm grenade launcher (NSP), the EGLM a
	// grenade launcher, and the XM26 a shotgun that counts as pump-action.
	"TMR.weapons": [
		[/^H&K XM29 OICW, 20mm/i, "grenadeLauncher"],
		[/^FN EGLM/i, "grenadeLauncher"],
		[/^XM26 LSS/i, "pumpActionShotgun"]
	]
});

/* -------------------------------------------- */
/*  Kits                                        */
/* -------------------------------------------- */

const KIT_LINE = /^(.+?) Kit (I{1,3}) \(([^,]+), ([^)]+)\):/;

/**
 * The 48 kits (p215–217): "Appraisal Kit I (Small, 5 lbs.): …". Any pick of
 * Caliber I, II or III buys a kit of that Grade (p215), so a kit's Caliber is
 * its Grade.
 * @param {{page: number, text: string}[]} pages Reading-order pages.
 * @returns {{name: string, kit: string, grade: number, size: string, weight: number, portable: boolean, page: number}[]}
 */
export function parseKits(pages) {
	const kits = [];
	for (const { page, text } of pages) {
		for (const line of normalize(text).split(/\r?\n/)) {
			const match = KIT_LINE.exec(line.trim());
			if (!match) continue;
			const [, base, roman, size, weight] = match;
			const kit = `${base} Kit`;
			const portable = !/non-portable/i.test(weight);
			kits.push({ name: `${kit} ${roman}`, kit, grade: roman.length, size, weight: portable ? parseWeight(weight) : 0, portable, page });
		}
	}
	return kits;
}

/** A kit's entry (KitModel). */
export function kitEntry(kit) {
	return {
		table: "kits",
		pack: "gear",
		name: kit.name,
		type: "kit",
		icon: "kit",
		caliberKey: kit.grade,
		group: "",
		config: { id: "kits", folder: "Kits", noun: "kit", text: ["kits"] },
		system: {
			...baseSystem({ page: kit.page, caliber: kit.grade, weight: kit.weight }),
			kit: kit.kit,
			grade: kit.grade,
			size: kit.size,
			portable: kit.portable
		}
	};
}

/* -------------------------------------------- */
/*  Common Items                                */
/* -------------------------------------------- */

/**
 * The sample Common Items the book gives rules (p214; M120), as gear no pick buys: Caliber 0, in a folder of their
 * own. The radio's numbers are the ones its entry lists; the rest have only a Size and hands, or nothing. What each
 * does as data is written by hand in packs/src (module/rules/gear-rules.js), and a re-parse keeps it.
 */
export const COMMON_ITEMS = Object.freeze([
	{ name: "Binoculars", category: "T" },
	{ name: "Fatigues", category: "S" },
	{ name: "Flashlight", category: "T", sizeHands: "T/1h" },
	{
		name: "Tactical/headset radio, basic", category: "E", sizeHands: "T/1h", powerRating: "1", range: "1/4 mile", battery: "4 hrs.", damageSave: "+5",
		complexity: "15/+1", weight: 1
	},
	{ name: "Torch", category: "T", sizeHands: "T/1h", battery: "30 min." }
]);

/** A Common Item's entry (GearModel), which no pick buys. */
export function commonItemEntry(item) {
	return {
		table: "common",
		pack: "gear",
		name: item.name,
		type: "gear",
		icon: "kit",
		caliberKey: 0,
		group: "",
		config: { id: "common", folder: "Common Items", noun: "Common Item", text: ["common-items"] },
		system: {
			...baseSystem({ page: 214, caliber: 0, weight: item.weight ?? 0, complexity: item.complexity ?? "" }),
			category: item.category,
			powerRating: item.powerRating ?? "",
			cap: "",
			range: item.range ?? "",
			sizeHands: item.sizeHands ?? "",
			battery: item.battery ?? "",
			damageSave: item.damageSave ?? "",
			reputation: "",
			reputationOnly: false,
			perTeam: false
		}
	};
}

/* -------------------------------------------- */
/*  Documents                                   */
/* -------------------------------------------- */

/** An entry's table's folder, as a new array of names: none, one or a path. */
const tableFolders = (entry) => [].concat(entry.config.folder ?? []);

/** The folder an entry goes in, as a path of names. */
function folderPath(entry) {
	const path = tableFolders(entry);
	if (entry.table === "kits") return [...path, `Grade ${caliberNumeral(entry.system.grade)}`];
	// A group named like its table's folder (the detonators) adds no level.
	if (entry.group && entry.pack === "upgrades" && entry.group !== path.at(-1)) return [...path, entry.group];
	if (entry.group === "Included Items" || entry.group === "Trailers") return [...path, entry.group];
	// A supplement's weapon table holds every category under group headings, each a folder (EXPANSION_TABLES).
	if (entry.group && entry.config.groupFolders) path.push(entry.group);
	if (entry.caliberKey === "rep") return [...path, REPUTATION_FOLDER];
	if (entry.system.caliber) return [...path, `Caliber ${caliberNumeral(entry.system.caliber)}`];
	return path;
}

/**
 * Compendium documents for every pack: folders, then items, each with the
 * file it's kept in. Ids come from the table, name, Caliber and group, so
 * they survive re-parsing; a name printed twice in one section (Table
 * 4.15's Reputation-only Codes) is numbered.
 * @param {object[]} entries With `system.description` filled in.
 * @returns {Map<string, {file: string, document: object}[]>} By pack.
 */
export function gearDocuments(entries) {
	const packs = new Map();
	const folders = new Map();
	const used = new Map();
	const files = new Map();
	const folderFor = (pack, path) => {
		let parent = null;
		for (let depth = 1; depth <= path.length; depth++) {
			const key = `${pack}:${path.slice(0, depth).join("/")}`;
			if (!folders.has(key)) {
				const siblings = [...folders.values()].filter((folder) => folder.pack === pack && folder.document.folder === (parent?._id ?? null)).length;
				const document = folderDocument(pack, path[depth - 1], (siblings + 1) * 100000, parent);
				folders.set(key, { pack, document, file: `folder-${slugify(path.slice(0, depth).join(" "))}.json` });
			}
			parent = folders.get(key).document;
		}
		return parent;
	};
	const sortIn = new Map();
	for (const entry of entries) {
		const folder = path => (path.length ? folderFor(entry.pack, path) : null);
		const parent = folder(folderPath(entry));
		const baseKey = [entry.table, entry.name, entry.caliberKey, entry.group].filter((part) => part !== "" && part !== undefined).join(":");
		const count = (used.get(`${entry.pack}:${baseKey}`) ?? 0) + 1;
		used.set(`${entry.pack}:${baseKey}`, count);
		const idKey = count > 1 ? `${baseKey}:${count}` : baseKey;
		const sortKey = parent?._id ?? "";
		const sort = ((sortIn.get(sortKey) ?? 0) + 1);
		sortIn.set(sortKey, sort);
		const document = itemDocument({
			pack: entry.pack,
			name: entry.name,
			idKey,
			type: entry.type,
			img: GEAR_ICONS[entry.icon],
			folder: parent?._id ?? null,
			sort: sort * 100,
			system: entry.system
		});
		if (!packs.has(entry.pack)) packs.set(entry.pack, []);
		packs.get(entry.pack).push({ file: itemFile(entry, count, files), document });
	}
	for (const [pack, items] of packs) {
		const own = [...folders.values()].filter((folder) => folder.pack === pack).map(({ file, document }) => ({ file, document }));
		packs.set(pack, [...own, ...items]);
	}
	return packs;
}

/** A name as a file name: "Bug, audio (×4)" is "bug-audio-x4". */
const fileSlug = (text) => slugify(String(text).replace(/×/g, "x"));

/** A unique file name in the pack: "bug-audio-x4-cal2.json", with the table or group added only when needed. */
function itemFile(entry, count, files) {
	const caliber = entry.caliberKey === "rep" ? "-rep" : entry.caliberKey === "trailer" || !entry.system.caliber ? "" : `-cal${entry.system.caliber}`;
	const candidates = [
		`${fileSlug(entry.name)}${caliber}`,
		`${fileSlug(entry.name)}${caliber}-${fileSlug(entry.group || tableFolders(entry).join(" ") || entry.table)}`,
		`${fileSlug(entry.name)}${caliber}-${fileSlug(entry.table)}`
	];
	const taken = files.get(entry.pack) ?? new Set();
	files.set(entry.pack, taken);
	for (const candidate of candidates) {
		const file = `${candidate}${count > 1 ? `-${count}` : ""}.json`;
		if (!taken.has(file)) {
			taken.add(file);
			return file;
		}
	}
	throw new Error(`No unique file name for ${entry.name} in ${entry.pack}.`);
}
