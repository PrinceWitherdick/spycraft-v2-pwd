import { signed, t } from "../i18n.js";
import { rangeFeet } from "../rules/electronics.js";
import { sourcesKindOf } from "../rules/back-channels.js";
import { ARMOR_SAVES } from "../rules/gear.js";
import { heldPower } from "../rules/gear-feats.js";
import { complexityOf } from "../rules/repair.js";
import { featHoldLabel, featTreeLabel } from "./feat-labels.js";
import { FITTED_FIELDS } from "./gear-columns.js";

/**
 * What an item's sheet shows to read (M194): its filled-in fields as facts, a label and a value each. A field left
 * blank isn't a fact, so a read sheet has no empty rows. Built from the context the sheet's form is drawn from, so a
 * fact reads as the form's select or input does.
 *
 * @typedef {object} Fact
 * @property {string} label
 * @property {string|number} value
 * @property {string} [hint]   A tooltip for the label.
 * @property {string} [itemId] The owned item the value names, which its name opens.
 */

/**
 * Whether a field holds something to read: a blank, a 0 or the tables' dash doesn't.
 * @param {*} value
 * @returns {boolean}
 */
export const isFilled = (value) => value !== null && value !== undefined && value !== 0 && !["", "—", "–", "-"].includes(String(value).trim());

/**
 * The label a select shows for its value.
 * @param {{value: *, label: string}[]} options
 * @param {*} value
 * @returns {string}
 */
export const chosenLabel = (options, value) => options.find((option) => String(option.value) === String(value ?? ""))?.label ?? "";

/** @param {string} label A localization key. @param {*} value @param {object} [extra] @returns {Fact} */
const fact = (label, value, extra = {}) => ({ label: t(label), value, ...extra });

/**
 * A gear item's facts: its selects and columns as the gear tables print them. A select marked `setup` only sets the
 * system up (how an attack is drawn), and one with a `fact` reads as that, whatever it's set to.
 * @param {Item} item
 * @param {object} gear The sheet's gear context (SpycraftItemSheet #gearContext).
 * @returns {Fact[]}
 */
export function gearFacts(item, gear) {
	const facts = [];
	for (const { label, value, options, setup, fact: reads } of gear.selects) {
		if (!setup && (reads || isFilled(value))) facts.push(fact(label, reads ?? chosenLabel(options, value)));
	}
	for (const { key, label, value } of gear.columns) {
		// The qualities show by name, each with its rule, and one of something is the usual quantity.
		if ((key === "qualities" && gear.qualities.length) || (key === "quantity" && (value === 1 || gear.countsQuantity))) continue;
		if (isFilled(value)) facts.push(fact(label, value));
	}
	return facts;
}

/**
 * How an owned gear item stands on its agent: what pick it came from, how that was made, what it's fitted to and what
 * it has been through. Ammunition left, carried and worn aren't here: the read sheet has their fields, as it has the
 * selects marked `live`. One marked `always` is a fact whatever it holds, since each of its values says something.
 * @param {Item} item
 * @param {object} gear The sheet's gear context.
 * @returns {Fact[]}
 */
export function ownedFacts(item, gear, { threatLevel = 1 } = {}) {
	const system = item.system;
	const facts = [];
	if (!item.parent) return facts;
	if (system.pick?.source) {
		facts.push(fact("spycraft.gear.source", chosenLabel(gear.sourceOptions, system.pick.source), { hint: t("spycraft.gear.sourceHint") }));
		facts.push(fact("spycraft.gear.pickCategory", chosenLabel(gear.categoryOptions, system.pick.category)));
	}
	for (const { label, hint, value, options, live, always } of gear.ownedSelects) {
		if (live || !(always || (isFilled(value) && String(value) !== "0"))) continue;
		facts.push(fact(label, chosenLabel(options, value), hint ? { hint: t(hint) } : {}));
	}
	for (const { label, hint, value, options } of gear.links) {
		if (!value) continue;
		facts.push(fact(label, chosenLabel(options, value), { ...(hint && { hint: t(hint) }), ...(item.parent.items.has(value) && { itemId: value }) }));
	}
	for (const key of ["failedSaves", "criticalsTaken", "shoddy"]) {
		if (system[key] > 0) facts.push(fact(`spycraft.gear.${key}`, system[key], { hint: t(`spycraft.gear.${key}Hint`) }));
	}
	if (system.powerLost > 0) facts.push(fact("spycraft.electronics.powerLost", system.powerLost, { hint: t("spycraft.electronics.powerLostHint") }));
	facts.push(...ownerNumberFacts(item, { threatLevel }));
	return facts;
}

/**
 * An owned item's Power Rating as its holder counts it now, where that isn't the printed one (F-231): raised by Perfect
 * Cover or Custom 'Ware for the scene or mission (p37–38, p76), by a Request (p211), or a dossier's by Permanent Record
 * (p76). Null when it reads as printed, or prints none.
 * @param {Item} item
 * @returns {number|null}
 */
export function heldPowerOf(item) {
	const system = item?.system;
	if (!item?.parent || !system || !Number.isFinite(system.basePower)) return null;
	const dossier = sourcesKindOf({ name: item.name, gearKind: system.gearKind }) === "dossier";
	const now = heldPower({ value: system.powerValue, dossier }, item.parent.system?.featEffects ?? {});
	return now != null && now !== system.basePower ? now : null;
}

/**
 * What the item is as its owner uses it, where their feats change the printed numbers (F-146, F-280): its signal
 * (Electronic Warrior, Bug Basics, p199, p210), a security device's Power Rating and damage a die (Trap Master, p200),
 * its Damage save (Mother Hen, p199), a weapon's Recoil (Micro-Miniaturized, p199), a lapsed Clean and Polished (p199), and a code's Decipher DC (Complex
 * Substitution, p38). A favored item set aside says so in its gear-play lines (module/sheets/gear-play.js).
 * @param {Item} item
 * @param {object} [options]
 * @param {number} [options.threatLevel=1] The mission's, for a Complexity that reads it.
 * @returns {Fact[]}
 */
export function ownerNumberFacts(item, { threatLevel = 1 } = {}) {
	const system = item.system;
	const owned = system.ownerNumbers;
	const effects = item.parent?.system?.featEffects ?? {};
	const facts = [];
	if (owned) {
		const power = system.powerValue ?? 0;
		const increment = rangeFeet(system.range);
		if (owned.signal && owned.signal.power !== power) facts.push(fact("spycraft.gear.ownedFacts.signal", owned.signal.power));
		if (owned.signal && increment && owned.signal.increment !== increment) {
			facts.push(fact("spycraft.gear.ownedFacts.increment", t("spycraft.gear.ownedFacts.feet", { feet: Number(owned.signal.increment).toLocaleString(game.i18n.lang) })));
		}
		if (system.itemKind === "securityDevice" && owned.device && (owned.device.power !== power || owned.device.perDie)) {
			facts.push(fact("spycraft.gear.ownedFacts.device", t(owned.device.perDie ? "spycraft.gear.ownedFacts.devicePerDie" : "spycraft.gear.ownedFacts.devicePower", owned.device)));
		}
		if (owned.saveBonus > 0) {
			const save = (Number(system.save) || ARMOR_SAVES[system.armorType] || 0) + owned.saveBonus;
			facts.push(fact("spycraft.gear.ownedFacts.save", t("spycraft.gear.ownedFacts.saveValue", { save: signed(save), bonus: signed(owned.saveBonus) })));
		}
		// A miniature's Recoil, without the +5 its smaller Housing gave it when the owner's Mechanisms count smaller
		// (Micro-Miniaturized, p199, p281).
		if (Number.isFinite(owned.recoil) && Number.isFinite(system.recoilValue) && owned.recoil !== system.recoilValue) {
			facts.push(fact("spycraft.gear.ownedFacts.recoil", t("spycraft.gear.ownedFacts.recoilValue", { recoil: owned.recoil, printed: system.recoilValue })));
		}
	}
	const held = heldPowerOf(item);
	if (held != null) facts.push(fact("spycraft.gear.ownedFacts.power", t("spycraft.gear.ownedFacts.powerValue", { power: held, printed: system.basePower })));
	if (system.unpolished && system.pick?.source === "possession" && effects.polishedPossessions) {
		facts.push(fact("spycraft.gear.ownedFacts.polish", t("spycraft.gear.ownedFacts.polishLapsed")));
	}
	const codeBonus = Number(effects.codeDcBonus) || 0;
	if (codeBonus && isCodePick(item)) {
		const { dc } = complexityOf(system.complexity, threatLevel);
		if (dc != null) facts.push(fact("spycraft.gear.ownedFacts.decipher", t("spycraft.gear.ownedFacts.decipherValue", { dc: dc + codeBonus, bonus: codeBonus })));
	}
	return facts;
}

/**
 * Whether an item is a code pick (Tradecraft, p236): its Complexity is the Decipher DC of the code (p113).
 * @param {Item} item
 * @returns {boolean}
 */
const isCodePick = (item) => item.type === "gear" && item.system.category === "T" && /^code\b/i.test(item.name ?? "");

/**
 * What's fitted to an owned item: the upgrades installed in it, its ammunition, its Mechanisms and the launcher under it.
 * @param {Item} item
 * @returns {{id: string, name: string}[]}
 */
export const fittedTo = (item) => (item.parent?.items ?? [])
	.filter((other) => other.id !== item.id && FITTED_FIELDS.some((field) => other.system[field] === item.id))
	.map((other) => ({ id: other.id, name: other.name }));

/**
 * A feat's facts. Its prerequisites and its option show apart from these.
 * @param {Item} item
 * @returns {Fact[]}
 */
export function featFacts(item) {
	const system = item.system;
	const facts = [];
	if (system.tree) facts.push(fact("spycraft.feat.tree", featTreeLabel(system.tree)));
	if (!item.parent) return facts;
	const held = featHoldLabel(system.held);
	if (held) facts.push(fact("spycraft.feat.held", held, { hint: t("spycraft.feat.heldHint") }));
	if (system.choiceTree) facts.push(fact("spycraft.feat.choiceTree", featTreeLabel(system.choiceTree), { hint: t("spycraft.feat.choiceTreeHint") }));
	return facts;
}

/**
 * A class's facts.
 * @param {Item} item
 * @returns {Fact[]}
 */
export function classFacts(item) {
	const system = item.system;
	return [
		fact("spycraft.class.tier", t(`spycraft.tiers.${system.tier}`)),
		fact("spycraft.class.vitalityDie", `d${system.vitalityDie}`),
		fact("spycraft.class.skillPoints", system.skillPoints, { hint: t("spycraft.class.skillPointsHint") }),
		fact("spycraft.class.proficiencies", system.proficiencies, { hint: t("spycraft.class.proficienciesHint") }),
		fact("spycraft.class.coreAbility", system.coreAbility),
		fact("spycraft.class.prerequisites", system.prerequisites)
	].filter(({ value }) => isFilled(value));
}

/**
 * A contact's facts.
 * @param {Item} item
 * @param {object} contact The sheet's contact context (dossier-context.js).
 * @returns {Fact[]}
 */
export function contactFacts(item, contact) {
	const system = item.system;
	return [
		fact("spycraft.contacts.grade", chosenLabel(contact.gradeOptions, system.grade)),
		fact("spycraft.contacts.gainedFrom", chosenLabel(contact.sourceOptions, system.gainedFrom)),
		contact.themed && system.themeFeat && fact("spycraft.contacts.theme", chosenLabel(contact.themeOptions, system.themeFeat)),
		system.circle && fact("spycraft.contacts.circle", chosenLabel(contact.circleOptions, system.circle))
	].filter((entry) => entry && isFilled(entry.value));
}

/**
 * A Subplot's facts: its kind, what it's about, and an Impending Doom's threat and stake (p57–58). What an Amnesia hides
 * is the GC's alone, so it's here only in the GC's context.
 * @param {Item} item
 * @param {object} subplot The sheet's Subplot context (dossier-context.js).
 * @returns {Fact[]}
 */
export function subplotFacts(item, subplot) {
	const system = item.system;
	const doom = subplot.doom;
	return [
		fact("spycraft.subplot.kind", chosenLabel(subplot.kindOptions, system.kind)),
		fact("spycraft.subplot.details", system.details),
		system.crossroads && fact("spycraft.subplot.crossroads", chosenLabel(subplot.crossroadsOptions, system.crossroads)),
		doom && fact("spycraft.subplot.doom.form", chosenLabel(doom.formOptions, system.doom.form)),
		doom?.contagion && system.doom.contagion && fact("spycraft.subplot.doom.contagion", chosenLabel(doom.contagionOptions, system.doom.contagion)),
		doom && system.doom.stake && fact("spycraft.subplot.doom.stake", chosenLabel(doom.stakeOptions, system.doom.stake)),
		doom?.contactStake && system.doom.contact && fact("spycraft.subplot.doom.contact", chosenLabel(doom.contactOptions, system.doom.contact)),
		subplot.amnesia && system.hides && fact("spycraft.subplot.amnesia.hides", chosenLabel(subplot.amnesia.hidesOptions, system.hides)),
		subplot.challenges && fact("spycraft.subplot.challenges", system.challenges),
		subplot.standing && fact("spycraft.subplot.target", system.target)
	].filter((entry) => entry && isFilled(entry.value));
}
