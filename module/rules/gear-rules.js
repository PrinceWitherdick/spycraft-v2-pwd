/**
 * Gear rules as data (Chapter 4). Weapons, armor, gear, gadgets and upgrades
 * carry rules written as feats' are (module/rules/feat-rules.js), and a
 * character's gear in use brings them as rule sources beside the feats:
 *
 * - An item is in use while it's carried, worn (armor and the protective gear
 *   Table 4.14 lists) or installed in an item in use, and not broken or
 *   destroyed, since a broken item may not be used (p226).
 * - A rule with `when: {item: true}` holds only for attacks made with the
 *   weapon: the item's own, or the one an upgrade is installed in. `@caliber`
 *   in a value is that weapon's Caliber (Deadly Precision, Prongs, Razor
 *   Sharp, p318–319).
 * - Rules in the "item" scope change the weapon an upgrade is installed in
 *   rather than a roll (upgradedWeapon): its qualities, Recoil, error range,
 *   fire modes, upgrade locations, range increment and Size.
 * - Weapon qualities that change rolls become rules too (qualityRules), so
 *   the roll dialogs ask about them as they do about feats.
 *
 * Pure: no Foundry globals. Page numbers are PDF page indexes (printed page + 2).
 */

import { EFFECTS, ruleEffects, sourceRules } from "./feat-rules.js";
import { SIZE_ORDER, hasQuality, parseQualities, qualityValue } from "./gear-codes.js";
import { readyWeapon } from "./readiness.js";
import { MACHINE_GUNS, PISTOLS, REVOLVERS, SHOTGUNS, SMGS, sharedWithLauncher } from "./gear-fit.js";
import { OPPOSED_WEAPON_QUALITIES, fireModeRow, fireModes, upgradeLocations } from "./weapons.js";

/** The hand-written rule data of a gear item, which the parse keeps and owned copies take from the compendium. */
export const GEAR_RULE_FIELDS = Object.freeze(["rules", "rulesVersion"]);

/**
 * The marks a gear table prints that the loadout reads, which an owned copy takes from its compendium entry along with
 * its rules (module/actions/feat-rules.js rulesUpdate): armor that accepts trauma plates (Table 4.13 **, p235) and an
 * item only Reputation or Net Worth buys (p227). Both came with M120, so a copy made before it has neither until its
 * entry's rulesVersion rises. The parse reads them from the tables; they aren't hand-written, as GEAR_RULE_FIELDS are.
 */
export const GEAR_MARK_FIELDS = Object.freeze(["traumaPlates", "reputationOnly"]);

/** The most a hook quality may reach through upgrades (Prongs, p319). */
export const HOOK_MAX = 4;

/** The most upgrade locations a firearm may have for rail and underbarrel together (Extra Rail, p318). */
export const RAIL_UNDERBARREL_MAX = 3;

/** How many weapons' guard bonuses a character gains at once: one in each hand (p303). */
export const GUARD_WEAPONS = 2;

/** Sure grip's gear bonus to resist a Disarm aimed at the weapon (p304). */
export const SURE_GRIP = 3;

/** An imprecise weapon ignores what cuts the target's cover and what spares the penalties for firing into melee (p304). */
export const IMPRECISE_EFFECTS = Object.freeze({ coverStep: 0, noIntoMeleePenalty: false, noOutOfMeleePenalty: false });

/**
 * An attack's rule effects with an imprecise weapon's (p304) laid over them, unless a feat has the weapon ignore the
 * quality (Flamethrower Basics, p183). The attack's roll and its estimate both read it, so the dialog's read-out keeps
 * the CQB feats' melee exemptions as the card does (F-110). Changes `effects` in place.
 * @param {object} effects The attack's rule effects.
 * @param {boolean} imprecise The weapon has the imprecise quality.
 * @returns {object} `effects`.
 */
export function withImprecise(effects, imprecise) {
	if (imprecise && !effects.ignoreImprecise) Object.assign(effects, IMPRECISE_EFFECTS);
	return effects;
}

/** A discreet weapon's bonus to conceal it, by category; any other discreet weapon's is +2 (p303). */
const DISCREET_BONUS = Object.freeze({ holdoutPistol: 6, backupPistol: 4 });

/** The checks that conceal an item: Stash Item on the person and in the scenery (p161). */
export const CONCEAL_CHECKS = Object.freeze(["sleightOfHand.stashItemPerson", "sneak.stashItemScenery"]);

/** The checks that hear a shot: Notice/Awareness and Search/Perception (p303). */
const HEARING_CHECKS = Object.freeze(["notice.awareness", "search.perception"]);

/** An integral suppressor's penalty to them, with standard and subsonic rounds (p303). */
export const INTEGRAL_MUFFLE = Object.freeze({ normal: -10, subsonic: -15 });

/**
 * @typedef {object} GearEntry An owned gear item as the rules read it.
 * @property {string} id
 * @property {string} type        The item's type: weapon, armor, gear, upgrade…
 * @property {string} name
 * @property {object[]} [rules]
 * @property {boolean} [carried=true]
 * @property {boolean} [worn=false]
 * @property {string} [slot]       An upgrade worn on its own (a helmet) has one.
 * @property {string} [installedIn] The owned item an upgrade or vehicle weapon is installed in, or the computer a program runs on.
 * @property {string} [housedIn]   A Mechanism's Housing: an owned item's id, or a Common Item's name (p280).
 * @property {string} [pick]       A Mechanism's choice when it was requested, which its rules read as @pick.
 * @property {string} [condition="intact"]
 * @property {boolean} [idle=false] Its battery has run dry, or it's software that isn't running.
 * @property {number} [caliber=0]
 * @property {string} [category]   A weapon's category (WEAPON_CATEGORIES).
 * @property {string} [proficiency] A weapon's proficiency.
 * @property {{code: string, param: string}[]} [qualityList] A weapon's qualities, its upgrades' changes made.
 * @property {string} [ready]      A weapon's readiness (module/rules/readiness.js READINESS).
 */

/**
 * An item's rules for whoever holds it: a fitted grip's or stock's bonuses only for the one it's fitted to, and its
 * penalty only for anyone else (`fitted`: "owner" or "other", p318).
 * @param {object[]} rules
 * @param {boolean} foreign It was fitted to someone else.
 * @returns {object[]}
 */
export function fittedRules(rules, foreign) {
	if (!(rules ?? []).some((rule) => rule.fitted)) return rules ?? [];
	return rules.filter((rule) => !rule.fitted || (rule.fitted === "other") === Boolean(foreign));
}

/**
 * An owned gear item as the rules read it.
 * @param {{id: string, type: string, name: string, system: object}} item
 * @returns {GearEntry}
 */
export function gearEntryOf(item) {
	const system = item.system ?? {};
	return {
		id: item.id, type: item.type, name: item.name, rules: fittedRules(system.rules, system.foreign), carried: system.carried, worn: system.worn, slot: system.slot ?? "",
		installedIn: system.installedIn || system.runsOn || "", condition: system.condition ?? "intact", idle: Boolean(system.idle), caliber: system.caliber ?? 0,
		category: system.category ?? "", proficiency: system.proficiency ?? "", qualityList: system.qualityList ?? [], ready: system.ready,
		// An upgrade's location, and the rifle an underbarrel launcher is mounted on, which shares some of its upgrades (M119).
		...(item.type === "upgrade" ? { location: system.location ?? "" } : {}),
		...(item.type === "weapon" && system.mountedOn ? { mountedOn: system.mountedOn } : {}),
		// A Mechanism's Housing, and what was chosen when it was requested, which its rules read as @pick (p280–283).
		...(item.type === "mechanism" ? { housedIn: system.housing ?? "", pick: system.choice ?? "" } : {})
	};
}

/**
 * Whether an owned item is in use: carried (or, for armor and worn protective
 * gear, worn), or installed in an item in use, and neither broken nor destroyed,
 * nor idle: a battery run dry (p225), or software not running (p278).
 * @param {GearEntry} entry
 * @param {Map<string, GearEntry>} byId
 * @param {Set<string>} [seen] Hosts already followed, so a loop of installations ends.
 * @returns {boolean}
 */
export function gearInUse(entry, byId, seen = new Set()) {
	if (!entry || (entry.condition && entry.condition !== "intact") || entry.idle) return false;
	if (entry.installedIn) {
		if (seen.has(entry.id)) return false;
		seen.add(entry.id);
		return gearInUse(byId.get(entry.installedIn), byId, seen);
	}
	// A Mechanism in an owned item works only while that Housing does (p280); one in a Common Item, while carried.
	if (entry.housedIn && byId.has(entry.housedIn)) {
		if (seen.has(entry.id)) return false;
		seen.add(entry.id);
		return gearInUse(byId.get(entry.housedIn), byId, seen);
	}
	if (entry.type === "armor" || (entry.type === "upgrade" && entry.slot)) return Boolean(entry.worn);
	// Any other upgrade works only installed in its item (p214).
	if (entry.type === "upgrade") return false;
	return entry.carried !== false;
}

/**
 * A rule with its `when.item` switch bound to an item's id.
 * @param {object} rule
 * @param {string} id
 * @returns {object}
 */
function bindItem(rule, id) {
	return rule.when?.item === true ? { ...rule, when: { ...rule.when, item: id } } : rule;
}

/**
 * The rules a weapon's qualities make (p303–304), with ids of their own:
 * - discreet and bulky change the checks that conceal it;
 * - guard adds to Defense against melee and unarmed attacks, and tripping to
 *   Trip actions, for a character with the weapon's proficiency;
 * - hook adds to both sides' checks in a Disarm, and sure grip to resisting one
 *   aimed at the weapon;
 * guard, tripping, hook and sure grip only while the weapon is held ready (drawn);
 * - ornamented adds to Impress checks while it can be seen;
 * - a collapsible stock may be extended for less Recoil;
 * - anti-aircraft takes an aircraft's Acceleration lead out of its Defense (the antiAircraft effect);
 * - an integral suppressor muffles the shot; composite is the metal detector's to judge (module/actions/security.js),
 *   and safe action the critical misses' (module/rules/combat.js criticalMissOptions).
 * @param {GearEntry} weapon
 * @param {object} [options]
 * @param {boolean} [options.trained=false] The holder has the weapon's proficiency.
 * @returns {object[]}
 */
export function qualityRules(weapon, { trained = false } = {}) {
	const qualities = weapon.qualityList ?? [];
	const has = (code) => hasQuality(qualities, code);
	const value = (code) => Math.abs(qualityValue(qualities, code) ?? 0);
	const rules = [];
	const add = (code, rule) => rules.push({ id: `quality-${code}`, quality: code, ...rule });
	// "Holds this weapon ready" (p303–304): drawn, for an owned weapon held in the hands; a natural, mounted or installed one always is.
	const ready = weapon.ready === undefined || readyWeapon(weapon);
	if (has("DST")) {
		add("DST", {
			kind: "modifier", roll: "skill", value: DISCREET_BONUS[weapon.category] ?? 2,
			when: { check: CONCEAL_CHECKS, ask: true }, text: `Concealing the ${weapon.name}`
		});
	}
	if (has("BLK")) add("BLK", { kind: "modifier", roll: "skill", value: -2, when: { check: CONCEAL_CHECKS, ask: true }, text: `Concealing the ${weapon.name}` });
	if (has("GAR") && trained && ready && value("GAR")) add("GAR", { kind: "modifier", roll: "defense", value: value("GAR"), when: { weapon: { melee: true } } });
	if (has("TRP") && trained && ready) add("TRP", { kind: "modifier", roll: "skill", type: "gear", value: value("TRP"), when: { action: "trip" } });
	if (has("HOK") && ready && value("HOK")) add("HOK", { kind: "modifier", roll: "attack", type: "gear", value: value("HOK"), when: { item: weapon.id, action: ["disarm", "disarmResist"] } });
	if (has("SUR") && ready) add("SUR", { kind: "modifier", roll: "attack", type: "gear", value: SURE_GRIP, when: { item: weapon.id, action: "disarmResist" } });
	if (has("ORN")) add("ORN", { kind: "modifier", roll: "skill", type: "gear", value: 1, when: { skill: "impress", ask: true }, text: `The ${weapon.name} in plain sight` });
	if (has("CLS")) {
		add("CLS", { kind: "effect", key: "recoilCut", value: 2, when: { item: weapon.id, ask: true }, text: "Stock extended (easier to spot)" });
		// Extended, it's easier to spot: +2 to Notice and Search checks to find it, −2 to the Stash Item check (p303; M119).
		rules.push({
			id: "quality-CLS-spotted", quality: "CLS", kind: "modifier", roll: "skill", value: -2, when: { check: CONCEAL_CHECKS, ask: true },
			text: `Concealing the ${weapon.name} with its stock extended`
		});
	}
	if (has("AIR")) add("AIR", { kind: "effect", key: "antiAircraft", value: true, when: { item: weapon.id } });
	// Composite is played where a metal detector senses its carrier (module/actions/security.js; p303, M146).
	// An integral suppressor (p303; M119): Notice and Search checks to hear the shot fired this round take −10, −15 with
	// subsonic rounds, or what the weapon's own rules say (the SR25's −3 and −5, p311).
	if (has("INS")) {
		const muffle = (weapon.rules ?? []).find((rule) => rule.kind === "effect" && rule.key === "reportMuffle")?.value ?? INTEGRAL_MUFFLE;
		for (const subsonic of [false, true]) {
			rules.push({
				id: subsonic ? "quality-INS-subsonic" : "quality-INS", quality: "INS", kind: "modifier", roll: "against",
				value: Number(subsonic ? muffle.subsonic ?? muffle.normal : muffle.normal) || 0,
				when: { check: HEARING_CHECKS, fired: { item: weapon.id, subsonic } }, text: `${weapon.name} fired this round`
			});
		}
	}
	// Safe action takes the chamber explosion row off the weapon's critical misses (module/rules/combat.js
	// criticalMissOptions, p304; M151), so it needs no note.
	return rules;
}

/**
 * The rule sources a character's gear in use brings (module/rules/feat-rules.js
 * RuleSource): each item's own rules and its weapon qualities', with
 * `when.item` bound to the weapon, and an upgrade's to the weapon it's
 * installed in. Only the 2 best guard bonuses count (p303).
 * @param {GearEntry[]} items
 * @param {object} [options]
 * @param {string[]} [options.proficiencies] The character's weapon proficiencies.
 * @returns {import("./feat-rules.js").RuleSource[]}
 */
export function heldGear(items, { proficiencies = [] } = {}) {
	const byId = new Map((items ?? []).map((entry) => [entry.id, entry]));
	const sources = [];
	for (const entry of items ?? []) {
		if (!gearInUse(entry, byId)) continue;
		const host = entry.installedIn ? byId.get(entry.installedIn) : null;
		const weaponId = entry.type === "weapon" ? entry.id : host?.type === "weapon" ? host.id : null;
		const own = (entry.rules ?? []).map((rule) => (weaponId ? bindItem(rule, weaponId) : rule))
			// A rule marked `drawn` holds only while the item is in hand (a parabolic microphone in use, p279).
			.filter((rule) => !rule.drawn || entry.ready === "drawn")
			// One marked `holstered` holds only while the weapon it's installed in is put away in it, not drawn or dropped
			// (a tactical holster's strap, p319; M146).
			.filter((rule) => !rule.holstered || (host?.type === "weapon" && (host.ready ?? "stowed") === "stowed"))
			// What an upgrade does to its weapon is the weapon's now (upgradedWeapon), not the character's.
			.filter((rule) => rule.kind !== "effect" || !ITEM_EFFECTS.has(rule.key));
		const qualities = entry.type === "weapon" ? qualityRules(entry, { trained: proficiencies.includes(entry.proficiency) }) : [];
		// A launcher mounted under the rifle benefits from its grip, stock, recoil pad, sling, optics, rail and underbarrel
		// upgrades (Table 4.80 *, p317; M119): their attack rules hold for its attacks too.
		// Each copy gets its own id, so its ref (sourceRules) doesn't collide with the host's; a limited use stays one count
		// for the upgrade, shared through a pool.
		const launchers = entry.type === "upgrade" && host?.type === "weapon" && sharedWithLauncher(entry)
			? (items ?? []).filter((other) => other.type === "weapon" && other.mountedOn === host.id && gearInUse(other, byId)) : [];
		if (launchers.length) {
			const shared = (entry.rules ?? []).filter((rule) => rule.when?.item === true && (rule.kind !== "effect" || !ITEM_EFFECTS.has(rule.key))
				&& (!rule.drawn || entry.ready === "drawn"));
			const pooled = (rule) => (rule.uses && !rule.uses.pool && rule.id ? { ...rule, uses: { ...rule.uses, pool: `gear:${entry.id}/${rule.id}` } } : rule);
			const sharedIds = new Set(shared.map((rule) => rule.id).filter(Boolean));
			own.forEach((rule, index) => {
				if (sharedIds.has(rule.id)) own[index] = pooled(rule);
			});
			for (const launcher of launchers) {
				own.push(...shared.map((rule) => {
					const copy = pooled(bindItem(rule, launcher.id));
					return rule.id ? { ...copy, id: `${rule.id}@${launcher.id}` } : copy;
				}));
			}
		}
		if (!own.length && !qualities.length) continue;
		sources.push({
			ref: `gear:${entry.id}`, name: entry.name, source: "gear", grants: [], rules: [...own, ...qualities], options: [],
			pick: entry.pick ?? "", context: { caliber: (host ?? entry).caliber ?? 0 }
		});
	}
	// Guard: a weapon in each hand at most, the best two (p303).
	const guards = sources.flatMap((source) => source.rules.filter((rule) => rule.quality === "GAR").map((rule) => ({ source, rule })))
		.sort((a, b) => b.rule.value - a.rule.value);
	for (const { source, rule } of guards.slice(GUARD_WEAPONS)) source.rules = source.rules.filter((other) => other !== rule);
	return sources;
}

/** The effect keys that change an item rather than a roll (upgradedWeapon). */
const ITEM_EFFECTS = new Set(Object.keys(EFFECTS).filter((key) => EFFECTS[key].scope === "item"));

/**
 * What the upgrades installed in a weapon do to it, merged: the "item" scope
 * effects whose circumstances certainly hold, worked out with the weapon's
 * Caliber (@caliber).
 * @param {{name: string, rules?: object[]}[]} upgrades
 * @param {object} [options]
 * @param {number} [options.caliber=0] The weapon's Caliber.
 * @param {object[]} [options.own=[]] The weapon's own rules.
 * @param {object} [options.context={}] What the rules' circumstances read: whether the weapon is switched to its other
 *   way of working (`switched`, module/rules/weapon-quirks.js, M81).
 * @returns {object}
 */
export function upgradeEffects(upgrades, { caliber = 0, own = [], context = {} } = {}) {
	// Most weapons have no rules of their own and nothing installed; every actor's preparation asks.
	if (!own?.length && !(upgrades ?? []).some((upgrade) => upgrade.rules?.length)) return {};
	const sources = [{ name: "", rules: own }, ...(upgrades ?? [])].map((upgrade, index) => ({
		ref: `upgrade:${index}`, name: upgrade.name, source: "gear", grants: [], rules: upgrade.rules ?? [], options: [], context: { caliber }
	}));
	return ruleEffects(sourceRules(sources), "item", context).effects;
}

/** A quality as a weapon's column prints it. */
const qualityText = (quality) => (quality.param ? `${quality.code} (${quality.param})` : quality.code);

/**
 * A quality list's text form, as a weapon's column prints it: "AP (2), TRP (+2)".
 * @param {{code: string, param: string}[]} list
 * @returns {string}
 */
export const qualitiesText = (list) => (list ?? []).map(qualityText).join(", ");

/**
 * A quality list with one quality gained (p303): nothing if it's there already,
 * both lost if its opposite is, and superior accuracy not at all beside
 * imprecise or inaccurate.
 * @param {{code: string, param: string}[]} list
 * @param {{code: string, param: string}} quality
 * @param {object} [options]
 * @param {string[][]} [options.opposites] The pairs that cancel: a weapon's (p303), or a vehicle's (p294).
 * @returns {{code: string, param: string}[]}
 */
export function gainQuality(list, quality, { opposites = OPPOSED_WEAPON_QUALITIES } = {}) {
	if (list.some((entry) => entry.code === quality.code)) return list;
	if (quality.code === "SPA" && list.some((entry) => entry.code === "IMP" || entry.code === "INA")) return list;
	const opposite = opposites.find((pair) => pair.includes(quality.code))?.find((code) => code !== quality.code);
	if (opposite && list.some((entry) => entry.code === opposite)) return list.filter((entry) => entry.code !== opposite);
	return [...list, quality];
}

/**
 * A quality list with a numbered quality raised by an amount, or gained at it.
 * @param {{code: string, param: string}[]} list
 * @param {string} code    KEN, HOK or INA.
 * @param {number} amount
 * @param {object} [options]
 * @param {number} [options.max]
 * @returns {{code: string, param: string}[]}
 */
function stepQuality(list, code, amount, { max = Infinity } = {}) {
	if (!amount) return list;
	const current = Math.abs(qualityValue(list, code) ?? 0);
	const next = Math.min(max, current + amount);
	const param = code === "INA" ? `-${next}` : code === "HOK" ? `+${next}` : String(next);
	const rest = list.filter((entry) => entry.code !== code);
	return code === "INA" && !current ? gainQuality(rest, { code, param }) : [...rest, { code, param }];
}

/**
 * Precision Upgrade I–III, once (p319): an inaccurate penalty of 2 or more eases
 * by 1, an inaccurate (–1) goes, superior accuracy becomes accurized, and a
 * weapon with neither gains accurized.
 * @param {{code: string, param: string}[]} list
 * @returns {{code: string, param: string}[]}
 */
function precise(list) {
	const inaccurate = Math.abs(qualityValue(list, "INA") ?? 0);
	if (list.some((entry) => entry.code === "INA")) {
		const rest = list.filter((entry) => entry.code !== "INA");
		return inaccurate >= 2 ? [...rest, { code: "INA", param: `-${inaccurate - 1}` }] : rest;
	}
	if (list.some((entry) => entry.code === "SPA")) return gainQuality(list.filter((entry) => entry.code !== "SPA"), { code: "ACC", param: "" });
	return gainQuality(list, { code: "ACC", param: "" });
}

/** A range increment scaled: up to the nearest 5 ft. when it grows, down when it shrinks (p317, p320). */
const scaleIncrement = (feet, scale) => (scale >= 1 ? Math.round((feet * scale) / 5) * 5 : Math.floor((feet * scale) / 5) * 5);

/**
 * A Size moved so many categories, never past the smallest or largest; a blank Size stays blank.
 * @param {string} size A SIZES letter.
 * @param {number} steps Negative for smaller.
 * @returns {string}
 */
export function steppedSize(size, steps) {
	const index = SIZE_ORDER.indexOf(size);
	if (index < 0 || !steps) return size;
	return SIZE_ORDER[Math.max(0, Math.min(SIZE_ORDER.length - 1, index + Math.trunc(steps)))];
}

/** A flamethrower's fuel (p315; M119): napalm as standard (""), or gasoline or another field fuel. */
export const FIELD_FUEL = "field";
export const FLAMETHROWER_FUELS = Object.freeze(["", FIELD_FUEL]);

/**
 * @typedef {object} WeaponColumns
 * @property {string} category
 * @property {string} [subCategory]   A vehicle weapon's type, whose fire modes it follows (M119).
 * @property {{code: string, param: string}[]} qualityList
 * @property {number|null} recoil
 * @property {number|null} errorRange
 * @property {number|null} increment  The range increment in feet.
 * @property {string} sizeCategory
 * @property {string} [fuel]          A flamethrower's FLAMETHROWER_FUELS: field fuel takes its `fieldFuelError` and
 *   `fieldFuelRange` effects (p315; M119).
 */

/**
 * A weapon as its upgrades leave it (Table 4.60, p317–321): qualities lost,
 * gained (an opposite cancels both) and raised; Precision Upgrade, Reworked
 * Action and Rugged applied for each one installed; Recoil, the error range
 * (at least 1), the range increment (at least 5 ft.) and Size changed; fire
 * modes added unless the category's are fixed (a gatling fires Full Auto
 * only); rail and optics locations added, at most 3 for rail and underbarrel.
 * @param {WeaponColumns} weapon
 * @param {object} effects upgradeEffects'.
 * @returns {{qualityList: object[], qualities: string, recoil: number|null, errorRange: number|null, increment: number|null,
 *   sizeCategory: string, fireModes: string[], locations: object|null, speedloader: boolean}}
 */
export function upgradedWeapon(weapon, effects = {}) {
	let list = (weapon.qualityList ?? []).map((quality) => ({ ...quality }));
	const lose = new Set((effects.loseQualities ?? []).map((code) => String(code).toUpperCase()));
	list = list.filter((quality) => !lose.has(quality.code));
	for (const quality of parseQualities((effects.gainQualities ?? []).join(", "))) list = gainQuality(list, quality);
	list = stepQuality(list, "KEN", effects.keenStep ?? 0);
	list = stepQuality(list, "HOK", effects.hookStep ?? 0, { max: HOOK_MAX });
	list = stepQuality(list, "INA", effects.inaccurateStep ?? 0);
	for (let index = 0; index < (effects.precision ?? 0); index++) list = precise(list);
	let error = weapon.errorRange;
	for (let index = 0; index < (effects.reworkedAction ?? 0); index++) {
		if (list.some((quality) => quality.code === "UNR")) list = list.filter((quality) => quality.code !== "UNR");
		else if (list.some((quality) => quality.code === "DEP")) {
			list = list.filter((quality) => quality.code !== "DEP");
			if (error != null) error -= 1;
		} else list = gainQuality(list, { code: "DEP", param: "" });
	}
	if (effects.ruggedUpgrade) {
		list = list.some((quality) => quality.code === "FRG") ? list.filter((quality) => quality.code !== "FRG") : gainQuality(list, { code: "RGD", param: "" });
	}
	// A flamethrower filled with gasoline or another field fuel errs on 1 more, unless its own rules spare it (the Hydroar,
	// p316; M119).
	const fieldFuel = weapon.fuel === FIELD_FUEL;
	if (error != null) error = Math.max(1, error + (effects.errorChange ?? 0) + (fieldFuel ? effects.fieldFuelError ?? 0 : 0));

	let recoil = weapon.recoil;
	if (recoil != null) {
		const base = recoil;
		const percent = effects.recoilPercent ? Math.sign(effects.recoilPercent) * Math.max(1, Math.ceil(Math.abs(base * effects.recoilPercent) / 100)) : 0;
		recoil = Math.max(0, Math.round(base * (effects.recoilScale ?? 1)) + (effects.recoilChange ?? 0) + percent);
	}

	let increment = weapon.increment;
	if (increment) {
		if (effects.incrementSet !== undefined) increment = Number(effects.incrementSet) || increment;
		else if (effects.incrementScale && effects.incrementScale !== 1) increment = scaleIncrement(increment, effects.incrementScale);
		increment = Math.max(effects.incrementMin ?? 5, 5, increment + (effects.incrementAdd ?? 0));
		// Field fuel halves a flamethrower's range increment, rounded down to the nearest 5 ft. (p315; M119).
		if (fieldFuel && effects.fieldFuelRange && effects.fieldFuelRange !== 1) increment = Math.max(5, scaleIncrement(increment, effects.fieldFuelRange));
	}

	// A vehicle weapon fires as its type does (M119, p299–300).
	const category = fireModeRow(weapon.category, weapon.subCategory ?? "");
	let modes = fireModes(weapon.category, list, weapon.subCategory ?? "");
	if (!category.fixedModes) modes = [...new Set([...modes, ...(effects.addFireModes ?? []).map((mode) => String(mode).toUpperCase())])];
	// A gatling fires in Full Auto only, whatever lets other weapons fire otherwise (p303).
	if (list.some((quality) => quality.code === "GAT")) modes = modes.filter((mode) => mode === "F");
	modes = ["S", "B", "F"].filter((mode) => modes.includes(mode));

	let locations = upgradeLocations(weapon.category, list);
	// A bow's optic mount gives it the one optics location a firearm optics upgrade goes in (p319).
	if (!locations && (effects.extraOptics ?? 0) > 0 && String(weapon.subCategory ?? "").toUpperCase() === "BW") locations = { optics: 0, rail: 0, underbarrel: 0 };
	if (locations) {
		// The cap limits what Extra Rail adds; it never cuts the rail a weapon prints (the M4 SOPMOD's 3R/1U).
		const extra = effects.extraRail ?? 0;
		const rail = extra > 0
			? Math.max(locations.rail, Math.min(RAIL_UNDERBARREL_MAX - locations.underbarrel, locations.rail + extra))
			: Math.max(0, locations.rail + extra);
		locations = { ...locations, optics: locations.optics + (effects.extraOptics ?? 0), rail };
	}

	return {
		qualityList: list,
		qualities: qualitiesText(list),
		recoil,
		errorRange: error,
		increment,
		// A Size set is written as a list, so it passes resolveValue as it is; a step then moves it (a retractable weapon
		// folded, p320; M119).
		sizeCategory: steppedSize([effects.sizeSet ?? []].flat()[0] || weapon.sizeCategory, effects.sizeStep ?? 0),
		fireModes: modes,
		locations,
		speedloader: Boolean(effects.speedloader)
	};
}

/**
 * A range penalty with the increments a telescopic sight ignores taken off
 * (p321): each listed increment from the 2nd up to the target's no longer
 * counts. "Increments 2 and 4" at the 5th increment leaves 2 of its 4.
 * @param {{penalty: number, increments: number}} range rangePenalty's.
 * @param {number[]} [ignored]
 * @returns {number}
 */
export function scopedPenalty({ penalty, increments }, ignored = []) {
	if (!penalty || increments < 2 || !ignored?.length) return penalty;
	const per = penalty / (increments - 1);
	const skipped = new Set(ignored.map(Number).filter((step) => step >= 2 && step <= increments)).size;
	return penalty - per * skipped;
}

/* -------------------------------------------- */
/*  Factory upgrades (UPG, p304; M119)           */
/* -------------------------------------------- */

/** The magnification bands Table 4.60's sights come in, as their entries name them (p272, p321). */
const SIGHT_BANDS = Object.freeze([
	{ max: 4, band: "1.5×–4×" },
	{ max: 8, band: "4.1×–8×" },
	{ max: 16, band: "8.1×–16×" },
	{ max: Infinity, band: "16.1+×" }
]);

/**
 * The band a sight's magnification falls in: 6× and 9× land in the 4.1–8× and 8.1–16× rows (p321).
 * @param {number} power
 * @returns {string}
 */
export const sightBand = (power) => SIGHT_BANDS.find((entry) => Number(power) <= entry.max).band;

/** The handgun categories, whose suppressor and muzzle brake are the handgun's (Table 4.60). */
const HANDGUNS = Object.freeze([...PISTOLS, ...REVOLVERS]);
/** The machine guns and grenade launchers, whose muzzle brake is the machine gun's (Table 4.60). */
const HEAVY_BRAKES = Object.freeze([...MACHINE_GUNS, "grenadeLauncher"]);

/**
 * Factory upgrades that no entry holds: an integral suppressor is the weapon's own INS quality, and Dragon's Fury's
 * Chylevsky device (module/rules/books.js) is described in its pistols' text, with no row of its own.
 */
const NO_ENTRY = /integral suppressor|chylevsky device/;

/**
 * The upgrades a weapon's UPG quality names (p304), as the entries of Table 4.60 that hold their rules. Each name in
 * the quality's parentheses maps to one entry; a sight's magnification picks its band, and a removable suppressor is
 * the one for the weapon's kind. An integral suppressor is the weapon's own INS quality, so it maps to nothing.
 * @param {string} param The quality's parameter, e.g. "6× telescopic sight, bipod".
 * @param {object} [options]
 * @param {string} [options.category] The weapon's category (WEAPON_CATEGORIES).
 * @returns {{mapped: {phrase: string, name: string, key: string}[], skipped: string[], unknown: string[]}}
 *   `key` names the entry in a rule id (`upg-<key>-<n>`).
 */
export function factoryUpgrades(param, { category = "" } = {}) {
	const mapped = [];
	const skipped = [];
	const unknown = [];
	const add = (phrase, name) => mapped.push({ phrase, name, key: upgradeKey(name) });
	for (const raw of String(param ?? "").split(",")) {
		const phrase = raw.trim();
		if (!phrase) continue;
		const text = phrase.toLowerCase();
		const power = Number(text.match(/(\d+(?:\.\d+)?)\s*[x×]/)?.[1] ?? NaN);
		const band = Number.isFinite(power) ? sightBand(power) : "";
		if (NO_ENTRY.test(text)) skipped.push(phrase);
		else if (/airburst fire control system/.test(text)) add(phrase, "Airburst Fire Control System");
		else if (/day\/night sight/.test(text) && band) add(phrase, `Sight, day/night (${band})`);
		else if (/night vision sight/.test(text)) add(phrase, `Sight, night vision (${band || "no magnification"})`);
		else if (/therm(al|ographic) sight/.test(text)) add(phrase, `Sight, thermal (${band || "no magnification"})`);
		else if (/telescopic sight/.test(text) && band) add(phrase, `Sight, telescopic (${band})`);
		else if (/advanced combat sight/.test(text)) add(phrase, "Sight, Advanced Combat");
		else if (/red dot sight/.test(text)) add(phrase, "Sight, red dot");
		else if (/infrared laser sight/.test(text)) add(phrase, "Laser sight, infrared");
		else if (/multi-mode laser sight/.test(text)) add(phrase, "Laser sight, multi-mode");
		else if (/laser sight/.test(text)) add(phrase, "Laser sight, standard");
		else if (/suppressor/.test(text)) {
			// A suppressor named without "removable" is fitted for good (the supplements' QSW06 and QCW05).
			const kind = HANDGUNS.includes(category) ? "handgun" : SMGS.includes(category) ? "SMG" : "rifle";
			add(phrase, `Suppressor, ${kind} (${/removable/.test(text) ? "removable" : "fixed"})`);
		} else if (/muzzle brake/.test(text)) {
			const kind = HANDGUNS.includes(category) || SMGS.includes(category) ? "handgun/SMG"
				: SHOTGUNS.includes(category) ? "shotgun" : HEAVY_BRAKES.includes(category) ? "machine gun" : "rifle";
			add(phrase, `Muzzle brake, ${kind}`);
		} else if (/extended barrel/.test(text)) add(phrase, "Barrel, extended");
		else if (/recoil pad/.test(text)) add(phrase, "Recoil pad");
		else if (/tactical flashlight/.test(text)) add(phrase, "Tactical flashlight, visible");
		else if (/tactical sling/.test(text)) add(phrase, "Sling, tactical");
		else if (/patrol sling/.test(text)) add(phrase, "Sling, patrol");
		else if (/vertical foregrip/.test(text)) add(phrase, "Vertical foregrip");
		else if (/^(integral )?bipod$/.test(text)) add(phrase, "Bipod");
		else if (/^(integral )?tripod$/.test(text)) add(phrase, "Tripod");
		else if (/ported barrel/.test(text)) add(phrase, "Barrel, ported");
		else unknown.push(phrase);
	}
	return { mapped, skipped, unknown };
}

/** An entry's name as a rule id's key: "Sight, telescopic (4.1×–8×)" is "sightTelescopic41x8x". */
function upgradeKey(name) {
	const words = String(name).toLowerCase().replace(/×/g, "x").replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/);
	return words.map((word, index) => (index ? word[0].toUpperCase() + word.slice(1) : word)).join("");
}

/**
 * The effects an upgrade has that make no sense built in at the factory: losing a quality (a replacement barrel's INS,
 * Table 4.60) describes taking the old part off.
 */
const NOT_FACTORY = new Set(["loseQualities"]);

/**
 * A factory upgrade's rules as the weapon's own (M119): each of the entry's rules, with the id `upg-<key>-<n>`, less those
 * NOT_FACTORY names. `extraWhen` joins each rule's circumstances (the G36's choice of sight, `switched`).
 * @param {{key: string}} upgrade factoryUpgrades' entry.
 * @param {object[]|object} rules The entry's rules.
 * @param {object} [extraWhen]
 * @returns {object[]}
 */
export function factoryRules(upgrade, rules, extraWhen = null) {
	const list = [rules ?? []].flat().filter((rule) => !(rule.kind === "effect" && NOT_FACTORY.has(rule.key)));
	return list.map((rule, index) => {
		const { id: _id, ...rest } = rule;
		const copy = { id: `upg-${upgrade.key}-${index + 1}`, ...structuredClone(rest) };
		if (extraWhen) copy.when = { ...(copy.when ?? {}), ...extraWhen };
		return copy;
	});
}

/**
 * Weapons whose buyer picks one of two factory upgrades at no cost (M119): the G36 comes with an advanced combat sight
 * or a 6× telescopic sight (p310). The first is fitted unless the weapon is switched to the other (`switched`, on its
 * sheet: a choice made as it's bought, so outside a fight and for no action).
 */
export const FACTORY_CHOICES = Object.freeze({
	"H&K G36, 5.56x45mm NATO": Object.freeze({ fitted: "advanced combat sight", other: "6× telescopic sight", to: "telescopic" })
});

/**
 * What else a weapon's factory fit brings, written as its own rules (M119): the AI AW Covert's concealment case, which
 * comes with it and has the composite quality (p310). The case itself comes with the rifle (its `includes`).
 */
export const FACTORY_EXTRAS = Object.freeze({
	"AI AW Covert, 7.62×51mm NATO": Object.freeze([
		Object.freeze({
			id: "upg-concealmentCase-1", kind: "note",
			text: "Breaks down into the concealment case it comes with, which looks like a briefcase and has the composite quality: a metal detector must make a Notice check to spot it."
		})
	])
});

/**
 * A weapon's factory upgrades as rules of its own (M119, p304): each UPG upgrade's entry, copied with `upg-` ids, and
 * a factory choice's switch.
 * @param {{name: string, system: {qualities?: string, category?: string}}} weapon A weapon document's data.
 * @param {(name: string) => {system: {rules?: object[]|object}}|null} entryNamed Table 4.60's entry of a name.
 * @returns {{rules: object[], missing: string[], unknown: string[]}} Entries not found, and phrases that map to none.
 */
export function factoryWeaponRules(weapon, entryNamed) {
	const upg = parseQualities(weapon.system?.qualities ?? "").find((quality) => quality.code === "UPG");
	const choice = FACTORY_CHOICES[weapon.name] ?? null;
	const param = [upg?.param, choice?.other].filter(Boolean).join(", ");
	const { mapped, unknown } = factoryUpgrades(param, { category: weapon.system?.category ?? "" });
	const rules = [];
	const missing = [];
	const seen = new Set();
	for (const upgrade of mapped) {
		if (seen.has(upgrade.key)) continue;
		seen.add(upgrade.key);
		const entry = entryNamed(upgrade.name);
		if (!entry) {
			missing.push(upgrade.name);
			continue;
		}
		const phrase = upgrade.phrase.toLowerCase();
		const when = choice && phrase === choice.other.toLowerCase() ? { switched: true } : choice && phrase === choice.fitted ? { switched: false } : null;
		rules.push(...factoryRules(upgrade, entry.system?.rules, when));
	}
	if (choice) rules.push({ id: "upg-choice-1", kind: "effect", key: "operationSwitch", value: { to: choice.to, choice: true } });
	rules.push(...(FACTORY_EXTRAS[weapon.name] ?? []).map((rule) => structuredClone(rule)));
	return { rules, missing, unknown };
}

/**
 * A weapon document with its factory upgrades' rules brought up to date, its own rules kept and its rulesVersion
 * bumped; null when it's current. scripts/factory-upgrades.js writes these.
 * @param {object} doc
 * @param {(name: string) => object|null} entryNamed
 * @returns {object|null}
 */
export function factoryUpdate(doc, entryNamed) {
	const current = [doc.system?.rules ?? []].flat();
	const { rules } = factoryWeaponRules(doc, entryNamed);
	const next = [...current.filter((rule) => !String(rule.id ?? "").startsWith("upg-")), ...rules];
	if (JSON.stringify(next) === JSON.stringify(current)) return null;
	return { ...doc, system: { ...doc.system, rules: next, rulesVersion: (doc.system.rulesVersion ?? 0) + 1 } };
}

/** Overheat (p304): the most error range it may reach, and the rounds a weapon must lie unused to cool (10 minutes). */
export const OVERHEAT = Object.freeze({ maxError: 10, coolRounds: 100 });

/**
 * @typedef {object} Heat An overheating weapon's record (WeaponModel `heat`).
 * @property {number} streak   Rounds in a row it has fired in Full Auto mode.
 * @property {number} extra    The error range it has gained.
 * @property {string} combat   The combat it was last used in, "" outside one.
 * @property {number} round    That combat's round.
 * @property {string} scene    The scene count (feat-uses epochs) it was last used in.
 */

/**
 * Whether an overheated weapon has cooled: left unused for 10 minutes, which
 * a new scene or 100 rounds of the same combat stand for (p304).
 * @param {Heat|null|undefined} heat
 * @param {{combat: string, round: number, scene: string}} now
 * @returns {boolean}
 */
export function cooled(heat, now) {
	if (!heat?.extra && !heat?.streak) return true;
	if (heat.scene !== now.scene) return true;
	return Boolean(heat.combat) && heat.combat === now.combat && now.round - heat.round >= OVERHEAT.coolRounds;
}

/**
 * What overheat adds to a weapon's error range now, never past 1–10 (p304).
 * @param {Heat|null|undefined} heat
 * @param {{combat: string, round: number, scene: string}} now
 * @param {number|null} errorRange The weapon's error range without it.
 * @returns {number}
 */
export function overheatError(heat, now, errorRange) {
	if (cooled(heat, now)) return 0;
	return Math.max(0, Math.min(heat.extra ?? 0, OVERHEAT.maxError - (errorRange ?? 1)));
}

/**
 * An overheating weapon's record after an attack (p304): firing in Full Auto
 * the round after it last did makes a streak, and each round of it beyond the
 * first adds 1 to the error range until the weapon cools.
 * @param {Heat|null|undefined} heat
 * @param {{combat: string, round: number, scene: string}} now
 * @param {boolean} fullAuto The attack was made in Full Auto mode.
 * @returns {Heat}
 */
export function heatAfter(heat, now, fullAuto) {
	const warm = !cooled(heat, now);
	const extra = warm ? heat.extra ?? 0 : 0;
	// Any other use breaks the streak, though what it gained lingers.
	if (!fullAuto) return { streak: 0, extra, combat: now.combat, round: now.round, scene: now.scene };
	const sameCombat = warm && Boolean(now.combat) && heat.combat === now.combat;
	const streak = sameCombat && now.round === heat.round + 1 ? (heat.streak ?? 0) + 1
		: sameCombat && now.round === heat.round ? Math.max(1, heat.streak ?? 0) : 1;
	return { streak, extra: Math.max(extra, streak - 1), combat: now.combat, round: now.round, scene: now.scene };
}
