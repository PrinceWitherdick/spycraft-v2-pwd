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
import { hasQuality, parseQualities, qualityValue } from "./gear-codes.js";
import { readyWeapon } from "./readiness.js";
import { OPPOSED_WEAPON_QUALITIES, WEAPON_CATEGORIES, fireModes, upgradeLocations } from "./weapons.js";

/** The hand-written rule data of a gear item, which the parse keeps and owned copies take from the compendium. */
export const GEAR_RULE_FIELDS = Object.freeze(["rules", "rulesVersion"]);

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

/** A discreet weapon's bonus to conceal it, by category; any other discreet weapon's is +2 (p303). */
const DISCREET_BONUS = Object.freeze({ holdoutPistol: 6, backupPistol: 4 });

/** The checks that conceal an item: Stash Item on the person and in the scenery (p161). */
const CONCEAL_CHECKS = Object.freeze(["sleightOfHand.stashItemPerson", "sneak.stashItemScenery"]);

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
 * - composite, an integral suppressor and safe action are reminders.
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
	if (has("CLS")) add("CLS", { kind: "effect", key: "recoilCut", value: 2, when: { item: weapon.id, ask: true }, text: "Stock extended (easier to spot)" });
	if (has("AIR")) add("AIR", { kind: "effect", key: "antiAircraft", value: true, when: { item: weapon.id } });
	if (has("CMP")) add("CMP", { kind: "note", text: "Composite: a metal detector must make a Notice check (bonus = its Power Rating × 2) against Sleight of Hand/Stash Item to spot it." });
	if (has("INS")) add("INS", { kind: "note", scope: "attack", when: { item: weapon.id }, text: "Integral suppressor: −10 to Notice and Search checks to hear it fire (−15 with subsonic rounds)." });
	if (has("SAF")) add("SAF", { kind: "note", scope: "attack", when: { item: weapon.id }, text: "Safe action: a critical failure can't make it explode." });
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
			// What an upgrade does to its weapon is the weapon's now (upgradedWeapon), not the character's.
			.filter((rule) => rule.kind !== "effect" || !ITEM_EFFECTS.has(rule.key));
		const qualities = entry.type === "weapon" ? qualityRules(entry, { trained: proficiencies.includes(entry.proficiency) }) : [];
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
 * @typedef {object} WeaponColumns
 * @property {string} category
 * @property {{code: string, param: string}[]} qualityList
 * @property {number|null} recoil
 * @property {number|null} errorRange
 * @property {number|null} increment  The range increment in feet.
 * @property {string} sizeCategory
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
	if (error != null) error = Math.max(1, error + (effects.errorChange ?? 0));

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
	}

	const category = WEAPON_CATEGORIES[weapon.category] ?? {};
	let modes = fireModes(weapon.category, list);
	if (!category.fixedModes) modes = [...new Set([...modes, ...(effects.addFireModes ?? []).map((mode) => String(mode).toUpperCase())])];
	// A gatling fires in Full Auto only, whatever lets other weapons fire otherwise (p303).
	if (list.some((quality) => quality.code === "GAT")) modes = modes.filter((mode) => mode === "F");
	modes = ["S", "B", "F"].filter((mode) => modes.includes(mode));

	let locations = upgradeLocations(weapon.category, list);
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
		// A Size set is written as a list, so it passes resolveValue as it is.
		sizeCategory: [effects.sizeSet ?? []].flat()[0] || weapon.sizeCategory,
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
