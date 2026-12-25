/**
 * How gear fits together (Chapter 4), M52:
 * - what an upgrade or ammunition is "Available For" (Tables 4.60 and 4.62), read as a test of the weapon it goes on;
 * - a firearm's upgrade locations, 1 upgrade in each (Table 4.80, p317);
 * - melee weapons scaled for Small and Large characters (p302);
 * - the weight upgrades take off or add (p287, p318–321);
 * - the other entries an item comes with (`includes`), read from the book's wording;
 * - a vehicle's footprint as a token's squares (p227, p347);
 * - the Tuxedo liner's half-price tailoring (p287), and the time an upgrade takes to install (p287, p317).
 *
 * Pure: no Foundry globals. Page numbers are PDF page indexes (printed page + 2).
 */

import { SIZE_ORDER, hasQuality } from "./gear-codes.js";
import { FIREARM_CATEGORIES, NO_UPGRADE_CATEGORIES } from "./weapons.js";

/* -------------------------------------------- */
/*  Available For (Tables 4.60, 4.62)            */
/* -------------------------------------------- */

export const PISTOLS = Object.freeze(["servicePistol", "backupPistol", "holdoutPistol"]);
export const REVOLVERS = Object.freeze(["serviceRevolver", "backupRevolver", "huntingRevolver"]);
const RIFLES = ["semiAutoRifle", "assaultRifle", "boltActionRifle"];
export const SHOTGUNS = Object.freeze(["breakActionShotgun", "pumpActionShotgun", "semiAutoShotgun"]);
export const SMGS = Object.freeze(["lightSmg", "heavySmg"]);
/** The machine guns, which a light machine gun (the SAW) is too. */
export const MACHINE_GUNS = Object.freeze(["saw", "gpmg", "hmg"]);
const MELEE = ["blunt", "exoticBlunt", "edged", "exoticEdged"];
const HURLED = ["hurled", "exoticHurled"];

/**
 * The weapons each noun of the Available For column names, by category, longest phrase first so "assault rifle" wins
 * over "rifle". A SAW is a light machine gun, so "machine gun" takes it in too. Bows are exotic hurled weapons of the
 * bow sub-category (BW); crossbows print the thrown sub-category (TW, Table 4.35, p254), as other exotic hurled weapons
 * do, so a crossbow goes by the word in its name (the fourth entry).
 */
const NOUNS = Object.freeze([
	["exotic edged weapon", ["exoticEdged"]],
	["edged melee weapon", ["edged"]],
	["blunt melee weapon", ["blunt"]],
	["edged weapon", ["edged"]],
	["blunt weapon", ["blunt"]],
	["melee weapon", MELEE],
	["hurled weapon", HURLED],
	["service pistol", ["servicePistol"]],
	["backup pistol", ["backupPistol"]],
	["holdout pistol", ["holdoutPistol"]],
	["service revolver", ["serviceRevolver"]],
	["backup revolver", ["backupRevolver"]],
	["hunting revolver", ["huntingRevolver"]],
	["semi-automatic rifle", ["semiAutoRifle"]],
	["assault rifle", ["assaultRifle"]],
	["bolt-action rifle", ["boltActionRifle"]],
	["break-action shotgun", ["breakActionShotgun"]],
	["pump-action shotgun", ["pumpActionShotgun"]],
	["semi-automatic shotgun", ["semiAutoShotgun"]],
	["light smg", ["lightSmg"]],
	["heavy smg", ["heavySmg"]],
	["grenade launcher", ["grenadeLauncher"]],
	["rocket launcher", ["rocketLauncher"]],
	["missile launcher", ["missileLauncher"]],
	["machine gun", MACHINE_GUNS],
	["handgun", [...PISTOLS, ...REVOLVERS]],
	["firearm", FIREARM_CATEGORIES],
	["pistol", PISTOLS],
	["revolver", REVOLVERS],
	["rifle", RIFLES],
	["shotgun", SHOTGUNS],
	["smg", SMGS],
	["saw", ["saw"]],
	["gpmg", ["gpmg"]],
	["mortar", ["mortar"]],
	["crossbow", ["exoticHurled"], null, "crossbow"],
	["bow", ["exoticHurled"], "BW"],
	["weapon", null]
]);

/**
 * Words before a noun that name no other kind of weapon, so they're read past: the supplements' launchers "standalone"
 * or "underbarrel" (an airburst fire control system fits either), and the Frag-12's "12 gauge" shotgun (module/rules/books.js).
 */
const NEUTRAL_MODIFIERS = /^(?:standalone|underbarrel|\d+ gauge)\s+/;

/** The last word of each noun, which a bare adjective borrows from the next term: "break-action or pump-action shotgun". */
const NOUN_ENDINGS = new Set(NOUNS.map(([phrase]) => phrase.split(" ").at(-1)));

/** Table 4.62 and Table 4.29 name some weapons as the vehicle weapon tables do: "Machine gun, heavy", "Cannon, 75mm". */
const NAMED_FAMILIES = Object.freeze({
	"machine gun, heavy": ["hmg"],
	"machine gun, general purpose": ["gpmg"],
	"grenade launcher": ["grenadeLauncher"],
	"rocket launcher": ["rocketLauncher"],
	mortar: ["mortar"]
});

/**
 * @typedef {object} FitWeapon A weapon as the fit tests read it.
 * @property {string} name
 * @property {string} category        A WEAPON_CATEGORIES key.
 * @property {string} [subCategory]   Melee and hurled sub-category ("BW"), or a vehicle weapon's type.
 * @property {{code: string}[]} [qualityList]
 * @property {number|null} [hands]
 * @property {string} [sizeCategory]
 * @property {string[]} [fireModes]   "S", "B", "F".
 * @property {{type: string}[]} [ammoOptions]
 * @property {number|null} [errorRange]
 * @property {{optics: number}|null} [locations] Its upgrade locations, after its upgrades.
 */

/**
 * @typedef {object} FitTest What an Available For entry asks of a weapon.
 * @property {{categories: string[]|null, sub?: string, word?: string, hands?: number}[]} kinds  Any of these; null
 *   categories are any weapon, and `word` is one its name must hold (a crossbow).
 * @property {string[]} withQualities   Qualities it must have.
 * @property {string[]} withoutQualities Qualities it must not have.
 * @property {string[]} except          Categories ruled out.
 * @property {string|null} minSize      The smallest Size allowed.
 * @property {string|null} maxSize      The largest Size allowed.
 * @property {boolean} noMagazine       Not fed from a detachable magazine.
 * @property {boolean} singleOnly       Not capable of Burst or Full Auto fire.
 * @property {number|null} errorRange   An exact error range.
 * @property {string} [named]           A weapon named as the vehicle tables do, e.g. "cannon, 75mm".
 */

/** A phrase's codes: "the CLS or CMP qualities" gives ["CLS", "CMP"]. */
const codesIn = (text) => [...String(text).matchAll(/\b([A-Z]{3})\b/g)].map((match) => match[1]);

/**
 * One noun phrase as weapon kinds: "1-handed melee weapon", "service or hunting revolver" (once the adjective has
 * borrowed its noun). Null when it isn't one the column uses.
 * @param {string} phrase Lower case.
 * @returns {{categories: string[]|null, sub?: string, hands?: number}|null}
 */
function kindOf(phrase) {
	let text = phrase.trim().replace(/^(an?|any)\s+/, "");
	let hands;
	const handed = text.match(/^(\d)-handed\s+/);
	if (handed) {
		hands = Number(handed[1]);
		text = text.slice(handed[0].length);
	}
	text = text.replace(NEUTRAL_MODIFIERS, "");
	const noun = NOUNS.find(([words]) => text === words);
	if (!noun) return null;
	return { categories: noun[1], ...(noun[2] ? { sub: noun[2] } : {}), ...(noun[3] ? { word: noun[3] } : {}), ...(hands ? { hands } : {}) };
}

/**
 * The noun phrases of a list, with each bare adjective given the noun of the term after it: "service pistol, or
 * service or hunting revolver" is a service pistol, a service revolver or a hunting revolver.
 * @param {string} list Lower case.
 * @returns {string[]}
 */
function nounPhrases(list) {
	const terms = list.split(/\s*,\s*(?:or\s+)?|\s+or\s+/).map((term) => term.trim()).filter(Boolean);
	const phrases = [];
	for (let index = terms.length - 1; index >= 0; index--) {
		const term = terms[index];
		const last = term.split(" ").at(-1);
		if (NOUN_ENDINGS.has(last) || !phrases.length) phrases.unshift(term);
		else {
			// Borrow the noun of the next term: its words after the first modifier ("hunting revolver" lends "revolver",
			// "underbarrel grenade launcher" lends "grenade launcher").
			const next = phrases[0];
			const noun = NOUNS.filter(([words]) => next.endsWith(` ${words}`) && !term.endsWith(words.split(" ")[0]))
				.sort((a, b) => b[0].length - a[0].length)[0]?.[0] ?? next.split(" ").slice(-1)[0];
			phrases.unshift(`${term} ${noun}`);
		}
	}
	return phrases;
}

/**
 * Read an Available For entry (Tables 4.60, 4.62) as a test of the weapon it goes on. Blank, "special", ammunition's
 * own ("FMJ, frangible, or JHP ammo") and anything else it can't read give null: it isn't checked.
 * @param {string} text As printed, e.g. "any heavy SMG, rifle, or shotgun without the CLS quality".
 * @returns {FitTest|null}
 */
export function parseAvailableFor(text) {
	const raw = String(text ?? "").replace(/\s+/g, " ").trim();
	if (!raw || /^special$/i.test(raw) || /\bammo\b/i.test(raw)) return null;
	const test = {
		kinds: [], withQualities: [], withoutQualities: [], except: [], minSize: null, maxSize: null,
		noMagazine: false, singleOnly: false, errorRange: null
	};
	if (!/^any\b/i.test(raw)) {
		// As the vehicle tables name a weapon: its family's, and a vehicle weapon by the name it starts with.
		const named = raw.toLowerCase();
		const family = NAMED_FAMILIES[named] ?? NAMED_FAMILIES[named.split(",")[0].trim()] ?? null;
		return { ...test, kinds: family ? [{ categories: family }] : [], named };
	}
	let rest = raw.replace(/^any\s+/i, "");
	// The clauses after the nouns, each taken off as it's read.
	const take = (pattern, read) => {
		rest = rest.replace(pattern, (...match) => {
			read(...match);
			return "";
		}).trim();
	};
	take(/\s*and an error range of (\d+)\s*$/i, (_m, range) => (test.errorRange = Number(range)));
	take(/\s*that is not fed from a detachable magazine\s*$/i, () => (test.noMagazine = true));
	take(/\s*not capable of Burst or Full Auto fire\s*$/i, () => (test.singleOnly = true));
	take(/\s+without the ([A-Z]{3}(?:\s+or\s+[A-Z]{3})*) qualit(?:y|ies)\b/, (_m, codes) => test.withoutQualities.push(...codesIn(codes)));
	take(/\s+with the ([A-Z]{3}(?:\s+or\s+[A-Z]{3})*) qualit(?:y|ies)\b/, (_m, codes) => test.withQualities.push(...codesIn(codes)));
	take(/\s+except an? (.+)$/i, (_m, list) => {
		for (const phrase of nounPhrases(list.toLowerCase())) test.except.push(...(kindOf(phrase)?.categories ?? []));
	});
	// "of Small or smaller Size": any weapon; "Small or larger firearm": a firearm.
	take(/^of ([A-Za-z]+) or smaller Size$/i, (_m, size) => (test.maxSize = sizeLetter(size)));
	take(/^([A-Za-z]+) or larger\s+/i, (_m, size) => (test.minSize = sizeLetter(size)));
	if (rest === "") test.kinds.push({ categories: null });
	else {
		for (const phrase of nounPhrases(rest.toLowerCase())) {
			const kind = kindOf(phrase);
			if (!kind) return null;
			test.kinds.push(kind);
		}
	}
	if ((test.minSize === undefined) || (test.maxSize === undefined)) return null;
	return test;
}

/** A Size named in words, as its table letter; undefined when it isn't one. */
function sizeLetter(word) {
	const letter = { nuisance: "N", fine: "F", diminutive: "D", tiny: "T", small: "S", medium: "M", large: "L", huge: "H" }[String(word).toLowerCase()];
	return letter ?? undefined;
}

/**
 * Whether a weapon passes an Available For entry, and if not, why: its kind ("kind"), a quality it lacks or has
 * ("quality"), or another of the entry's conditions ("condition"). Null when the entry isn't checked.
 * @param {string} availableFor
 * @param {FitWeapon} weapon
 * @returns {{fits: boolean, reason?: "kind"|"quality"|"condition", missing?: string[], barred?: string[]}|null}
 */
export function weaponFit(availableFor, weapon) {
	const test = parseAvailableFor(availableFor);
	if (!test) return null;
	const category = weapon.category ?? "";
	const codes = new Set((weapon.qualityList ?? []).map((quality) => quality.code));
	if (test.named) {
		// A vehicle weapon goes by its name: "Cannon, 75mm" fits only the 75mm cannon.
		const named = String(weapon.name ?? "").toLowerCase().startsWith(test.named);
		const family = test.kinds.some((kind) => kind.categories?.includes(category));
		return named || family ? { fits: true } : { fits: false, reason: "kind" };
	}
	const kindFits = test.kinds.some((kind) => (kind.categories === null || kind.categories.includes(category))
		&& (!kind.sub || String(weapon.subCategory ?? "").toUpperCase() === kind.sub)
		&& (!kind.word || String(weapon.name ?? "").toLowerCase().includes(kind.word))
		&& (!kind.hands || weapon.hands === kind.hands));
	if (!kindFits || test.except.includes(category)) return { fits: false, reason: "kind" };
	const missing = test.withQualities.filter((code) => !codes.has(code));
	const barred = test.withoutQualities.filter((code) => codes.has(code));
	if (missing.length || barred.length) return { fits: false, reason: "quality", missing, barred };
	const size = SIZE_ORDER.indexOf(weapon.sizeCategory ?? "");
	if (test.minSize && size >= 0 && size < SIZE_ORDER.indexOf(test.minSize)) return { fits: false, reason: "condition" };
	if (test.maxSize && size >= 0 && size > SIZE_ORDER.indexOf(test.maxSize)) return { fits: false, reason: "condition" };
	if (test.noMagazine && (weapon.ammoOptions ?? []).some((option) => option.type === "magazine")) return { fits: false, reason: "condition" };
	if (test.singleOnly && (weapon.fireModes ?? []).some((mode) => mode === "B" || mode === "F")) return { fits: false, reason: "condition" };
	if (test.errorRange !== null && weapon.errorRange !== test.errorRange) return { fits: false, reason: "condition" };
	return { fits: true };
}

/**
 * Whether an upgrade may go on a weapon at all: the book's weapon upgrades never go on an explosive or a grenade,
 * missile or rocket launcher (p317), though what those fire is ammunition, and detonators go on explosives (Table 4.61).
 * @param {string} category The weapon's.
 * A launcher whose own quality names locations for it (the AGS-17's and Mk. 19's "1 optic", read as NUL, M119) takes
 * upgrades there.
 * @param {{availableFor?: string, detonator?: boolean}} upgrade
 * @param {{code: string}[]} [qualities] The weapon's.
 * @returns {boolean}
 */
export function upgradeBarred(category, upgrade, qualities = []) {
	if ((qualities ?? []).some((quality) => quality.code === "NUL")) return false;
	return NO_UPGRADE_CATEGORIES.includes(category) && !upgrade.detonator && Boolean(String(upgrade.availableFor ?? "").trim());
}

/**
 * Whether a bow's optic mount takes an upgrade (Optic Mount (Bows Only), p319): with the mount fitted the bow gains
 * any 1 firearm optics upgrade, so an upgrade for the optics location goes on it whatever its Available For says. The
 * mount gives the bow its one optics location (`extraOptics`, upgradedWeapon), which holds it to 1 (locationsOverfilled).
 * @param {{location?: string}} upgrade
 * @param {Partial<FitWeapon>} weapon
 * @returns {boolean}
 */
export function opticMountTakes(upgrade, weapon) {
	return String(upgrade?.location ?? "").toLowerCase() === "optics" && !FIREARM_CATEGORIES.includes(weapon?.category ?? "")
		&& String(weapon?.subCategory ?? "").toUpperCase() === "BW" && (weapon?.locations?.optics ?? 0) > 0;
}

/** The locations a limited upgrades weapon has no room for (LUG, Bag Full of Guns: This Is My Rifle p4; F-063). */
export const LIMITED_LOCATIONS = Object.freeze(["optics", "rail", "underbarrel"]);

/**
 * Whether a limited upgrades weapon refuses an upgrade (LUG; F-063): one that needs a rail, optic or underbarrel location,
 * unless it came with the weapon (its UPG quality's).
 * @param {{location?: string, includedWith?: string}} upgrade
 * @param {{id?: string, qualityList?: {code: string}[]}} weapon
 * @returns {boolean}
 */
export function limitedUpgradeBarred(upgrade, weapon) {
	if (!hasQuality(weapon?.qualityList, "LUG")) return false;
	return LIMITED_LOCATIONS.includes(upgrade?.location ?? "") && !(weapon.id && upgrade.includedWith === weapon.id);
}

/**
 * Whether a weapon upgrade goes on a weapon, by each rule in turn: a bow's optic mount takes any optics upgrade (p319),
 * nothing goes on an explosive or a launcher (p317), a limited upgrades weapon has no rail, optic or underbarrel location
 * but for what came with it (LUG; F-063), and the rest is its Available For (weaponFit).
 * @param {{location?: string, includedWith?: string, availableFor?: string, detonator?: boolean}} upgrade
 * @param {{id?: string} & Partial<FitWeapon>} weapon
 * @returns {{fits: boolean, reason?: string, missing?: string[], barred?: string[]}|null} `reason` is "barred", "limited"
 *   or weaponFit's; null for an Available For the rules can't read.
 */
export function upgradeFit(upgrade, weapon) {
	if (opticMountTakes(upgrade, weapon)) return { fits: true };
	if (upgradeBarred(weapon.category ?? "", upgrade, weapon.qualityList)) return { fits: false, reason: "barred" };
	if (limitedUpgradeBarred(upgrade, weapon)) return { fits: false, reason: "limited" };
	return weaponFit(upgrade.availableFor ?? "", weapon);
}

/**
 * Whether an owned item may be tied to another of its owner's items (F-065): ammunition to a weapon its Available For
 * allows (Table 4.62, p322), and an upgrade to an item of its target (p214): a weapon upgrade to a weapon its Available
 * For allows and not an explosive or launcher (Table 4.60, p317) or an optics upgrade to a bow with an optic mount
 * (p319), an armor upgrade to armor or protective gear that's
 * itself an upgrade (a helmet), a vehicle upgrade to a vehicle. An entry the rules can't read doesn't rule a weapon out.
 * @param {{type: string, target?: string, availableFor?: string, detonator?: boolean}} item
 * @param {{type: string} & Partial<FitWeapon>} host
 * @returns {boolean}
 */
export function hostFits(item, host) {
	const unlessBarred = (fit) => !fit || fit.fits;
	if (item.type === "ammunition") return host.type === "weapon" && unlessBarred(weaponFit(item.availableFor ?? "", host));
	if (item.type !== "upgrade") return true;
	switch (item.target ?? "weapon") {
		case "weapon": return host.type === "weapon" && unlessBarred(upgradeFit(item, host));
		case "armor": return host.type === "armor" || (host.type === "upgrade" && host.target === "armor");
		case "vehicle": return host.type === "vehicle";
		default: return true;
	}
}

/**
 * An owned item as hostFits and weaponFit read it, from its document.
 * @param {{id?: string, type: string, name: string, system: object}} item
 * @returns {{type: string} & Partial<FitWeapon>}
 */
export function fitHost(item) {
	const system = item.system;
	return {
		id: item.id, type: item.type, target: system.target, name: item.name, category: system.category, subCategory: system.subCategory, qualityList: system.qualityList,
		hands: system.hands, sizeCategory: system.sizeCategory, fireModes: system.fireModes, ammoOptions: system.ammoOptions, errorRange: system.errorRange,
		locations: system.locations ?? null
	};
}

/* -------------------------------------------- */
/*  Underbarrel launchers (p272, p312, p316)     */
/* -------------------------------------------- */

/**
 * The rifles each underbarrel launcher may be mounted on (M119): the M203 and M203PI on the Colt M16 family (the M4 is
 * its carbine, p309), the AG36 on a Large assault rifle, the BS-1 on the AKS-74U-UBN alone, the GP-25 on the RSA AK-47
 * family, and the Masterkey shotgun on any rifle (p312, p316). Each is read from the host's category, name and Size.
 */
export const HOST_FAMILIES = Object.freeze({
	m16: (host) => host.category === "assaultRifle" && /^colt m(?:16|4)(?:a\d|\b)/i.test(host.name ?? ""),
	largeAssault: (host) => host.category === "assaultRifle" && host.sizeCategory === "L",
	aks74uUbn: (host) => /^rsa aks-74u-ubn\b/i.test(host.name ?? ""),
	ak47: (host) => host.category === "assaultRifle" && /^rsa aks?-/i.test(host.name ?? ""),
	rifle: (host) => RIFLES.includes(host.category)
});

/**
 * The underbarrel launchers (Table 4.57 †, ††, p272; the Masterkey, p312), by the start of their names: the rifles they
 * fit (HOST_FAMILIES), whether a detachable stock lets them fire alone (††: the M203PI and AG36, 5 minutes to fit or
 * remove), and what they take off the rifle's Recoil when it isn't their weight in pounds, rounded up (the Masterkey's 6).
 */
export const UNDERBARREL_LAUNCHERS = Object.freeze([
	{ match: /^colt m203pi\b/i, hosts: "m16", stock: true },
	{ match: /^colt m203\b/i, hosts: "m16" },
	{ match: /^h&k ag36\b/i, hosts: "largeAssault", stock: true },
	{ match: /^rsa bs-1\b/i, hosts: "aks74uUbn" },
	{ match: /^rsa gp-25\b/i, hosts: "ak47" },
	{ match: /^kac masterkey\b/i, hosts: "rifle", recoilCut: 6 }
]);

/**
 * The underbarrel launcher a weapon is, from its name; null for any other weapon.
 * @param {string} name
 * @returns {{match: RegExp, hosts: string, stock?: boolean, recoilCut?: number}|null}
 */
export const underbarrelLauncher = (name) => UNDERBARREL_LAUNCHERS.find((entry) => entry.match.test(String(name ?? "").trim())) ?? null;

/**
 * Whether an underbarrel launcher may be mounted on a weapon (p272, p312, p316): a rifle of its family with an
 * underbarrel location to take it (Table 4.80; NUL's U, p304).
 * @param {{name: string}} launcher
 * @param {{name: string, category: string, sizeCategory?: string, locations?: {underbarrel: number}|null}} host
 * @returns {{fits: boolean, reason?: "notLauncher"|"family"|"noUnderbarrel"}}
 */
export function underbarrelFit(launcher, host) {
	const entry = underbarrelLauncher(launcher?.name);
	if (!entry) return { fits: false, reason: "notLauncher" };
	if (!host || !HOST_FAMILIES[entry.hosts](host)) return { fits: false, reason: "family" };
	if (!((host.locations?.underbarrel ?? 0) > 0)) return { fits: false, reason: "noUnderbarrel" };
	return { fits: true };
}

/**
 * What a mounted launcher takes off its rifle's Recoil (p272, p312): its weight in pounds, rounded up, or the
 * Masterkey's 6.
 * @param {{name: string, weight?: number}} launcher
 * @returns {number}
 */
export function underbarrelRecoilCut(launcher) {
	const entry = underbarrelLauncher(launcher?.name);
	if (!entry) return 0;
	return entry.recoilCut ?? Math.ceil(Math.max(0, Number(launcher.weight) || 0));
}

/**
 * Whether an underbarrel launcher may fire now (p272, p312): mounted on a rifle, or with its detachable stock fitted.
 * Any other weapon may.
 * @param {{name: string, mountedOn?: string, standalone?: boolean}} launcher
 * @returns {boolean}
 */
export function launcherMayFire(launcher) {
	const entry = underbarrelLauncher(launcher?.name);
	if (!entry) return true;
	return Boolean(launcher.mountedOn) || Boolean(entry.stock && launcher.standalone);
}

/**
 * The host's upgrades a mounted launcher benefits from (Table 4.80 *, p317): its custom grip, ergonomic stock, recoil
 * pad, sling, and its optics, rail and underbarrel upgrades. The rest go on the launcher separately.
 * @param {{name: string, location?: string}} upgrade
 * @returns {boolean}
 */
export const sharedWithLauncher = (upgrade) => ["optics", "rail", "underbarrel"].includes(String(upgrade?.location ?? "").toLowerCase())
	|| /\b(?:custom grip|ergonomic stock|recoil pad|sling)\b/i.test(upgrade?.name ?? "");

/* -------------------------------------------- */
/*  Upgrade locations (Table 4.80, p317)         */
/* -------------------------------------------- */

/**
 * The places an upgrade takes on a firearm. Table 4.60 also prints "barrel", and a firearm has one barrel, so it takes
 * one barrel upgrade (a reading: p317 names only optics, rail and underbarrel).
 */
export const FIT_LOCATIONS = Object.freeze(["optics", "rail", "underbarrel", "barrel"]);

/**
 * The locations a firearm's installed upgrades overfill (Table 4.80, p317): 1 upgrade in each location it has, and
 * any number with no location. A rail upgrade may take an underbarrel location the weapon has spare only where its
 * non-standard upgrade locations quality allows (NUL's U, p304).
 * @param {{optics: number, rail: number, underbarrel: number}|null} locations The weapon's, after its upgrades.
 * @param {string[]} placed The location of each upgrade installed in it, "" for none.
 * @param {object} [options]
 * @param {boolean} [options.flexibleUnderbarrel=false] Its NUL quality lets the underbarrel take a rail upgrade.
 * @returns {{location: string, used: number, allowed: number}[]}
 */
export function locationsOverfilled(locations, placed, { flexibleUnderbarrel = false } = {}) {
	if (!locations) return [];
	const used = Object.fromEntries(FIT_LOCATIONS.map((key) => [key, 0]));
	for (const location of placed) {
		const key = String(location ?? "").toLowerCase();
		if (key in used) used[key]++;
	}
	const allowed = { optics: locations.optics ?? 0, rail: locations.rail ?? 0, underbarrel: locations.underbarrel ?? 0, barrel: 1 };
	if (flexibleUnderbarrel) {
		const spare = Math.max(0, allowed.underbarrel - used.underbarrel);
		allowed.rail += spare;
	}
	return FIT_LOCATIONS.filter((key) => used[key] > allowed[key]).map((location) => ({ location, used: used[location], allowed: allowed[location] }));
}

/* -------------------------------------------- */
/*  Small- and Large-scale melee weapons (p302)  */
/* -------------------------------------------- */

/** How a melee weapon may be scaled: for a Small or a Large character (p302). */
export const WEAPON_SCALES = Object.freeze(["", "small", "large"]);

/** The categories a weapon may be scaled in: melee weapons (p302). */
export const SCALED_CATEGORIES = Object.freeze(MELEE);

/** The extra upgrade a Large-scale melee weapon costs, which the GC may waive (p302). */
export const LARGE_SCALE_UPGRADES = 1;

/** Die types in order, for stepping a weapon's damage. */
const DIE_STEPS = Object.freeze([2, 3, 4, 6, 8, 10, 12]);

/**
 * A damage entry scaled (p302). The die and the flat bonus are what change; the type ("subdual") stays.
 * - Small: a flat bonus drops by 1; with none, the die steps down (1d6 to 1d4, and 2d6 to 1d12 as the book says, so
 *   2d4 to 1d8 too).
 * - Large: the die steps up, the bonus kept (1d6+1 to 1d8+1); the book's 1d4 becomes 2d4 and 1d12 becomes 2d6+1.
 * An entry with no die (brass knuckles' "+2") or that it can't read is left as it is.
 * @param {string} damage As printed, e.g. "1d6+1 subdual".
 * @param {"small"|"large"|""} scale
 * @returns {string}
 */
export function scaledDamage(damage, scale) {
	const text = String(damage ?? "");
	if (!scale) return text;
	const match = text.match(/^(\s*\+?)(\d+)d(\d+)(\s*[+\-–−]\s*\d+)?/);
	if (!match) return text;
	const [whole, lead, countText, dieText, bonusText] = match;
	let count = Number(countText);
	let die = Number(dieText);
	let bonus = bonusText ? Number(bonusText.replace(/[–−]/, "-").replace(/\s+/g, "")) : 0;
	const step = DIE_STEPS.indexOf(die);
	if (scale === "small") {
		if (bonus > 0) bonus -= 1;
		else if (count === 2 && (die === 6 || die === 4)) {
			count = 1;
			die *= 2;
		} else if (step > 0) die = DIE_STEPS[step - 1];
		else if (die === 2 && count === 1) return `${lead}1${bonus ? signedText(bonus) : ""}${text.slice(whole.length)}`;
	} else {
		if (die === 12 && count === 1) {
			count = 2;
			die = 6;
			bonus += 1;
		} else if (die === 4 && count === 1) count = 2;
		else if (step >= 0 && step < DIE_STEPS.length - 1) die = DIE_STEPS[step + 1];
	}
	return `${lead}${count}d${die}${bonus ? signedText(bonus) : ""}${text.slice(whole.length)}`;
}

/** A bonus as a damage entry prints it: "+1", "–1". */
const signedText = (value) => (value < 0 ? `–${Math.abs(value)}` : `+${value}`);

/**
 * A scaled melee weapon's Size and threat range (p302): a Size smaller or larger, and for a Small one, a threat range
 * of 19–20 or better narrowed by 1 (18–20 to 19–20; 20 alone stays).
 * @param {{sizeCategory: string, threatRange: number|null}} weapon
 * @param {"small"|"large"|""} scale
 * @returns {{sizeCategory: string, threatRange: number|null}}
 */
export function scaledWeapon({ sizeCategory, threatRange }, scale) {
	if (!scale) return { sizeCategory, threatRange };
	const index = SIZE_ORDER.indexOf(sizeCategory);
	const size = index < 0 ? sizeCategory : SIZE_ORDER[Math.max(0, Math.min(SIZE_ORDER.length - 1, index + (scale === "small" ? -1 : 1)))];
	const threat = scale === "small" && threatRange != null && threatRange <= 19 ? threatRange + 1 : threatRange;
	return { sizeCategory: size, threatRange: threat };
}

/* -------------------------------------------- */
/*  Weight (p287, p318–321)                      */
/* -------------------------------------------- */

/**
 * An item's weight as its upgrades leave it: each one's share in turn, rounded as the book says, up or down to the
 * pound ("weight increases by 15% (rounded up)", "decreases to 2/3 standard (rounded down)"). Never below 0.
 * @param {number} weight Pounds, as printed.
 * @param {{scale: number, round?: "up"|"down"}[]} changes
 * @returns {number}
 */
export function upgradedWeight(weight, changes = []) {
	let pounds = Math.max(0, Number(weight) || 0);
	for (const { scale, round = "down" } of changes ?? []) {
		const value = Number(scale);
		if (!Number.isFinite(value) || value < 0) continue;
		const raw = pounds * value;
		// Floating point: 6 × 1.15 should be 6.9, not 6.8999….
		const tidy = Math.round(raw * 1000) / 1000;
		pounds = round === "up" ? Math.ceil(tidy) : Math.floor(tidy);
	}
	return Math.max(0, pounds);
}

/* -------------------------------------------- */
/*  What an item comes with (`includes`)         */
/* -------------------------------------------- */

/** Number words the tables use in what comes with an item. */
const NUMBER_WORDS = Object.freeze({ a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, six: 6, eight: 8, twelve: 12 });

/**
 * What an item comes with, as counts and names: "2 wetsuits and 2 SCUBA tanks" gives 2 "wetsuits" and 2 "SCUBA tanks";
 * "Gas mask" gives 1. Each name is still as printed (plural, any order of words); includedMatch finds its entry.
 * @param {string[]} includes
 * @returns {{count: number, name: string, text: string}[]}
 */
export function parseIncludes(includes) {
	const parts = [];
	for (const entry of includes ?? []) {
		for (const piece of String(entry).split(/\s+and\s+|\s*;\s*/)) {
			const text = piece.trim();
			if (!text) continue;
			const match = text.match(/^(\d+|a|an|one|two|three|four|six|eight|twelve)\s+(.+)$/i);
			const count = match ? Number(match[1]) || NUMBER_WORDS[match[1].toLowerCase()] : 1;
			parts.push({ count, name: (match ? match[2] : text).replace(/^(?:set|pair|bottle|dose)s? of\s+/i, ""), text });
		}
	}
	return parts;
}

/** A name's words, lower case and singular, without punctuation or "kit": "Helmet, racing" gives racing and helmet. */
function nameWords(name) {
	return String(name ?? "").toLowerCase().replace(/[’']s\b/g, "s").replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean)
		.map((word) => (word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word));
}

/**
 * The entry an included name stands for: one whose name has every word of it, in any order and singular ("racing
 * helmets" finds "Helmet, racing"), the one with the fewest other words. Null when none has them all, or two fit as
 * well, as for a choice ("any Caliber I poison") or a Common Item ("designer clothes").
 * @param {string} name
 * @param {{name: string}[]} entries
 * @returns {object|null}
 */
export function includedMatch(name, entries) {
	const wanted = nameWords(name).filter((word) => !["kit", "the"].includes(word));
	if (!wanted.length || wanted.includes("any")) return null;
	let best = null;
	let bestExtra = Infinity;
	let tied = false;
	for (const entry of entries ?? []) {
		const words = nameWords(entry.name);
		if (!wanted.every((word) => words.includes(word))) continue;
		const extra = words.filter((word) => !wanted.includes(word) && word !== "kit").length;
		if (extra < bestExtra) {
			best = entry;
			bestExtra = extra;
			tied = false;
		} else if (extra === bestExtra && entry.name !== best?.name) tied = true;
	}
	return tied ? null : best;
}

/* -------------------------------------------- */
/*  Vehicles' footprints (p227, p347)            */
/* -------------------------------------------- */

/**
 * A vehicle's footprint as a token's width and height in squares: "2×3" is 2 wide and 3 long (p227). Null when there's
 * none to read, so the token keeps its size.
 * @param {string} footprint As parseVehicleSize gives it, e.g. "2×3, W7".
 * @returns {{width: number, height: number}|null}
 */
export function footprintSquares(footprint) {
	const match = String(footprint ?? "").match(/(\d+(?:\.\d+)?)\s*[×x*]\s*(\d+(?:\.\d+)?)/i);
	if (!match) return null;
	const width = Number(match[1]);
	const height = Number(match[2]);
	return width > 0 && height > 0 ? { width, height } : null;
}

/* -------------------------------------------- */
/*  Upgrade costs and install times              */
/* -------------------------------------------- */

/**
 * What an upgrade costs on the item it's installed in: a Tuxedo liner, fitted to its wearer already, takes either
 * personal tailoring upgrade at half cost, rounded up (p287).
 * @param {{name: string, cost: number}} upgrade
 * @param {{name: string}|null} host
 * @returns {number}
 */
export function installedCost(upgrade, host) {
	const cost = Math.max(0, Number(upgrade.cost) || 0);
	const tailoring = /personal tailoring/i.test(upgrade.name ?? "");
	return tailoring && /tuxedo liner/i.test(host?.name ?? "") ? Math.ceil(cost / 2) : cost;
}

/** An armor upgrade takes 1 hour to install unless its entry says otherwise (p287). */
export const ARMOR_INSTALL_TIME = "1 hour";

/**
 * How long an upgrade takes to install, as its table prints it (Tables 4.14, 4.28, 4.60): a vehicle upgrade's for the
 * vehicle's kind, an armor upgrade's 1 hour unless it prints one (p287). "" when none is known.
 * @param {{target: string, time?: string, variants?: Record<string, {time?: string}>}} upgrade
 * @param {string} [movement] A vehicle's kind: "ground", "air" or "water".
 * @returns {string}
 */
export function installTime(upgrade, movement = "") {
	const own = String(upgrade.time ?? "").trim();
	if (upgrade.target === "vehicle") return String(upgrade.variants?.[movement]?.time ?? "").trim() || own;
	if (upgrade.target === "armor") return own || ARMOR_INSTALL_TIME;
	return own;
}
