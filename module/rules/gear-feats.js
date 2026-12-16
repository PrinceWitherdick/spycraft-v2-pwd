import { markInForce } from "./feat-uses.js";
import { MISSION_SOURCES } from "./gear.js";
import { KEPT_SOURCE } from "./long-term-gear.js";
import { bugIncrement, kindPossessions } from "./requested-gear.js";
import { withBonus } from "./wealth.js";

/**
 * What feats and class abilities do to the character's own gear (M44): signals, security devices, codes, Possessions'
 * saves, gadget Housings, and Power Ratings an ability raises for a while. Each reads the character's "actor" effects
 * (module/rules/feat-rules.js EFFECTS, kept as `system.featEffects`). Pure functions with no Foundry dependency. Page
 * numbers are PDF page indexes (printed page + 2).
 */

/** The highest Power Rating an ability's boost reaches (Custom 'Ware, Perfect Cover, p37–38, p76). */
export const BOOSTED_POWER_MAX = 10;

/** The item flag holding an item's ability boosts. */
export const BOOST_FLAG = "powerBoosts";

/** The periods an item's boost may last. */
export const BOOST_PERIODS = Object.freeze(["scene", "mission"]);

/**
 * Whether an item is among the character's Possessions or mission gear, by its pick source (p219, p224). Gear found in
 * the field, or the Lifestyle vehicle, is neither.
 * @param {string} source
 * @returns {boolean}
 */
export const ownGear = (source) => source === "possession" || source === KEPT_SOURCE || MISSION_SOURCES.includes(source);

/**
 * A signal's Power Rating (its Signal Rating) and range increment for its owner (Electronic Warrior, p199): +2 Signal
 * Rating on any of their Possessions or mission gear, and an Electronic item's increment 25% longer, rounded up.
 * @param {object} signal
 * @param {number} signal.power
 * @param {number|null} signal.increment Feet.
 * @param {string} [signal.source]   The item's pick source.
 * @param {string} [signal.category] The item's gear category letter.
 * @param {string} [signal.kind]     The item's gear kind: a bug the owner plants has Bug Basics' longer increment, from any
 *   source (p210, M71).
 * @param {object} [effects] The owner's.
 * @returns {{power: number, increment: number|null}}
 */
export function signalOf({ power, increment, source = "", category = "", kind = "" }, effects = {}) {
	const planted = kind === "bug" ? bugIncrement(increment, effects.bugRangeScale) : increment;
	if (!ownGear(source)) return { power, increment: planted };
	const percent = category === "E" ? Number(effects.electronicRange) || 0 : 0;
	return {
		power: power + (Number(effects.signalBoost) || 0),
		increment: planted ? withBonus(planted, percent) : planted
	};
}

/**
 * An item's Damage save bonus for its owner: a Possession's raised (Mother Hen's +4, p199).
 * @param {number} save
 * @param {string} source The item's pick source.
 * @param {object} [effects]
 * @returns {number}
 */
export const possessionSave = (save, source, effects = {}) => (source === "possession" ? save + (Number(effects.possessionSave) || 0) : save);

/**
 * A security device's Power Rating when its owner sets it up from their Possessions or mission gear (Trap Master's +2,
 * p200), and the damage each die of a trap they install deals more (+1). A device found in the field gains neither.
 * @param {number} power
 * @param {object} [effects]
 * @param {string} [source="possession"] The device's pick source.
 * @returns {{power: number, perDie: number}}
 */
export function deviceBoost(power, effects = {}, source = "possession") {
	const own = ownGear(source);
	return {
		power: Math.max(0, Math.trunc(power) || 0) + (own ? Number(effects.devicePower) || 0 : 0),
		perDie: own ? Number(effects.trapPerDie) || 0 : 0
	};
}

/**
 * An item's numbers as its owner uses it, with their effects: its signal (signalOf, p199), its Power Rating and damage
 * a die as a security device they set up (deviceBoost, p200), and what its Damage save gains (possessionSave, p199).
 * Without effects, as printed. Worked out for every gear item an agent or NPC holds (module/data-models/gear.js
 * prepareOwnedGear).
 * @param {object} item
 * @param {number} item.power             Its Power Rating.
 * @param {number|null} item.increment    Its range increment, in feet.
 * @param {string} [item.source]          Its pick source.
 * @param {string} [item.category]        Its gear category letter.
 * @param {string} [item.kind]            Its gear kind (module/rules/gear-kinds.js).
 * @param {object} [effects] The owner's.
 * @returns {{signal:{power: number, increment: number|null}, device: {power: number, perDie: number}, saveBonus: number}}
 */
export const ownedNumbers = ({ power, increment, source = "", category = "", kind = "" }, effects = {}) => ({
	signal: signalOf({ power, increment, source, category, kind }, effects),
	device: deviceBoost(power, effects, source),
	saveBonus: possessionSave(0, source, effects)
});

/**
 * A code's Power Rating as its breaker counts it (Cryptographer's 2 lower, p210), never below 0.
 * @param {number} power
 * @param {object} [effects] The breaker's.
 * @returns {number}
 */
export const codePowerFor = (power, effects = {}) => Math.max(0, (Math.trunc(power) || 0) - (Number(effects.codePowerCut) || 0));

/**
 * The computer's Power Rating a code is written or cracked with (Living Cipher, p211): with none, the Intelligence
 * modifier (at least 0); with one, 1 higher, 10 at most.
 * @param {number|null} power The computer's, null for none.
 * @param {object} [effects]
 * @returns {number|null} Null without a computer, as before.
 */
export function cipherComputer(power, effects = {}) {
	if (!("cipherPower" in effects)) return power;
	if (power == null) return Math.max(0, Number(effects.cipherPower) || 0);
	return Math.max(power, Math.min(BOOSTED_POWER_MAX, power + 1));
}

/**
 * The most Mechanisms a gadget Housing holds for its owner: Table 4.66's, and 1 more with Micro-Miniaturized (p199).
 * @param {number|null} max
 * @param {object} [effects]
 * @returns {number|null}
 */
export const housingMax = (max, effects = {}) => (max == null ? null : max + (Number(effects.extraMechanisms) || 0));

/**
 * What a dossier takes off a cover identity's Power Rating for whoever holds it (p236, p288): its own Power Rating, 1
 * more for a holder with Permanent Record at Level 7, and the holder's Wisdom modifier more (at least 1) at Level 2.
 * Nothing without a dossier.
 * @param {number} dossier Its Power Rating.
 * @param {object} [effects] The holder's.
 * @returns {number}
 */
export function dossierCut(dossier, effects = {}) {
	const power = Math.max(0, Math.trunc(dossier) || 0);
	if (!power) return 0;
	return power + (Number(effects.dossierPower) || 0) + (Number(effects.coverCut) || 0);
}

/**
 * An item's Power Rating as its holder counts it now (F-231): the rating with its boosts and what it gained as it was
 * requested (Perfect Cover, Custom 'Ware, p37–38, p76; module/data-models/gear.js), and for a dossier, Permanent
 * Record's +1 at Level 7 (p76), 10 at most. Null for an item that prints none.
 * @param {object} item
 * @param {number|null} item.value   Its worked Power Rating (`powerValue`).
 * @param {boolean} [item.dossier]   It's a dossier (module/rules/back-channels.js sourcesKindOf).
 * @param {object} [effects] The holder's.
 * @returns {number|null}
 */
export function heldPower({ value, dossier = false }, effects = {}) {
	if (!Number.isFinite(value)) return null;
	const raised = dossier ? Number(effects.dossierPower) || 0 : 0;
	return raised ? Math.max(value, Math.min(BOOSTED_POWER_MAX, value + raised)) : value;
}

/* -------------------------------------------- */
/*  What M41's Request, pick and mission code reads */
/* -------------------------------------------- */

/** The most starting action dice Improved Fortune adds to one character, from every Pointman together (p43). */
export const TEAM_DICE_MAX = 3;

/**
 * What a Request check gains from the requester's "request" effects, worked out with the category asked for in the
 * context (`gearCategory`): Priority Request's bonus (p68, p72), Halls of Power's dice rolled into the result (p78),
 * Total Control's Caliber V (p211), and how much lower a code's or software's Power Rating counts for its DC (Master
 * Key, p38; Cryptographer, p210), and, from the "fieldGear" effects it shares with Gear checks, the action dice that
 * buy an outright success (Technophile, p77; 0 for none).
 * @param {object} [effects] The "request" and "fieldGear" effects of ruleEffects(rules, scope, {gearCategory}), together.
 * Cryptographer counts only codes lower, Master Key codes and software alike (`softwareRequestCut`).
 * @returns {{bonus: number, rollDice: boolean, caliberV: boolean, codeCut: number, softwareCut: number, autoSuccess: number}}
 */
export const requestFeatures = (effects = {}) => ({
	bonus: Number(effects.categoryRequestBonus) || 0,
	rollDice: Boolean(effects.requestDiceRolled),
	caliberV: Boolean(effects.caliberVRequests),
	codeCut: Number(effects.codeRequestCut) || 0,
	softwareCut: Number(effects.softwareRequestCut) || 0,
	autoSuccess: autoSuccessPrice(effects),
	// Office Gossip may take 10 (p211).
	take10: Boolean(effects.requestTake10)
});

/**
 * How much lower a code's or software's Power Rating counts for a Request's DC (p38, p210).
 * @param {ReturnType<typeof requestFeatures>} features
 * @param {"code"|"software"|string} kind
 * @returns {number}
 */
export const powerCutFor = (features, kind) => (kind === "software" ? features.softwareCut : kind === "code" ? features.codeCut : 0) || 0;

/**
 * The action dice that buy a Request's or Gear check's success outright (Technophile, p77): 0 for none.
 * @param {object} [effects] ruleEffects(rules, "fieldGear", context).effects.
 * @returns {number}
 */
export const autoSuccessPrice = (effects = {}) => Math.max(0, Number(effects.gearAutoSuccess) || 0);

/**
 * The highest Power Rating a code or a piece of software has at each Caliber (Tables 4.9 and 4.15, p229, p237): a
 * code's is fixed, software's is the top of the range chosen when it's requested.
 */
export const REQUEST_POWERS = Object.freeze({
	code: Object.freeze([1, 2, 4, 6, 8]),
	software: Object.freeze([2, 4, 5, 6, 7])
});

/** The gear category each kind is requested from: codes are Tradecraft, software Electronic. */
export const REQUEST_POWER_CATEGORIES = Object.freeze({ code: "T", software: "E" });

/**
 * The Caliber whose Request DC a code or software is requested at when its Power Rating counts lower (Master Key, p38;
 * Cryptographer, p210): the lowest Caliber whose Power Rating reaches the lowered one, Caliber I at least.
 * @param {"code"|"software"} kind
 * @param {number} caliber The Caliber asked for.
 * @param {number} cut     How much lower its Power Rating counts.
 * @returns {number}
 */
export function codeRequestCaliber(kind, caliber, cut) {
	const powers = REQUEST_POWERS[kind];
	const at = Math.max(1, Math.min(powers?.length ?? 1, Math.trunc(caliber) || 1));
	if (!powers || !(cut > 0)) return at;
	const lowered = powers[at - 1] - cut;
	return Math.min(at, Math.max(1, powers.findIndex((power) => power >= lowered) + 1));
}

/** War Chest's cash for each point the dice roll (p79). */
export const WAR_CHEST_CASH = 500;

/**
 * War Chest's cash (p79): $500 × the dice's total.
 * @param {number} total
 * @returns {number}
 */
export const warChestCash = (total) => Math.max(0, Math.trunc(total) || 0) * WAR_CHEST_CASH;

/**
 * What the character's gear picks gain from their "picks" effects (p39, p52, p74, p77, p80, p199, p211): the category
 * letters of Extra Gear's extra picks; Favored Gear's extra Possessions, each of Caliber ⅓ the career level at most
 * (rounded up); the picks chosen as if the Caliber were 1 higher, by category ("" any), which at Caliber V give the
 * starting action dice in extra upgrades instead; Utility Belt's extra Reserve Common Items; Procure's Reserve picks or Common Items held past the Wisdom modifier
 * (p40); Total Control's rise; and
 * the Possessions of one kind that Bug Basics, Poison Basics and Superior Documentation give (p210–211).
 * @param {object} [effects] ruleEffects(rules, "picks", {}).effects.
 * @param {number} [careerLevel=1]
 * @returns {{extraPicks: string[], favored: number, favoredCaliber: number, caliberUp: {category: string, picks: number}[],
 *   reserveItems: number, reserveHeld: number, teamCaliberRise: boolean, kindPossessions: {count: number, caliber: number, kind: string}[]}}
 */
export function pickFeatures(effects = {}, careerLevel = 1) {
	const favoredCaliber = Math.ceil(Math.max(1, Math.trunc(careerLevel) || 1) / 3);
	return {
		extraPicks: [effects.extraPicks ?? []].flat().filter(Boolean),
		favored: Number(effects.favoredGear) || 0,
		favoredCaliber,
		caliberUp: [effects.caliberUpPicks ?? []].flat().filter((entry) => entry && Number(entry.picks) > 0),
		reserveItems: Number(effects.extraReserveItems) || 0,
		reserveHeld: Number(effects.extraReserveHeld) || 0,
		teamCaliberRise: Boolean(effects.teamCaliberRise),
		kindPossessions: kindPossessions(effects.kindPossession, favoredCaliber)
	};
}

/**
 * What the character's "actor" effects do between and around missions: Career Agent's rewards a mission (p210), War
 * Chest's dice and whether the team gets the same (p79), Circumstantial Evidence's legal immunity (p77), Shadow
 * Cabinet's halved exposure penalties (p77).
 * @param {object} [effects]
 * @returns {{missionReward: number, warChest: {dice: number, team: boolean}|null, coverImmunity: boolean, exposureHalf: boolean}}
 */
export const missionFeatures = (effects = {}) => ({
	missionReward: Number(effects.missionReward) || 0,
	warChest: "warChest" in effects ? { dice: Math.max(0, Number(effects.warChest) || 0), team: Boolean(effects.warChestTeam) } : null,
	coverImmunity: Boolean(effects.coverImmunity),
	exposureHalf: Boolean(effects.exposureHalf)
});

/**
 * @typedef {object} PowerBoost A boost an ability put on an item's Power Rating for a while.
 * @property {number} boost
 * @property {"scene"|"mission"} per
 * @property {string} until The period's epoch it was put on in.
 */

/**
 * What an item's ability boosts add to its Power Rating now: those put on in the current scene or mission.
 * @param {Record<string, PowerBoost>|null|undefined} boosts By the rule's key.
 * @param {Record<string, string>} now The current epochs (module/actions/feat-rules.js epochs).
 * @returns {number}
 */
export function activeBoost(boosts, now) {
	let total = 0;
	for (const entry of Object.values(boosts ?? {})) {
		if (!entry || !BOOST_PERIODS.includes(entry.per) || !markInForce({ per: entry.per, until: String(entry.until ?? "") }, now ?? {})) continue;
		total += Math.max(0, Math.trunc(entry.boost) || 0);
	}
	return total;
}

/**
 * The boost an ability's rule leaves on an item as it's used again (Perfect Cover, p76; F-228): each die's result is
 * added to what the same rule put on it this period, so a second die never lowers the first's.
 * @param {PowerBoost|null|undefined} entry What the rule put on the item before, if anything.
 * @param {number} boost What this use adds.
 * @param {"scene"|"mission"} per
 * @param {Record<string, string>} now The current epochs.
 * @returns {PowerBoost}
 */
export function stackedBoost(entry, boost, per, now) {
	const added = Math.max(0, Math.trunc(boost) || 0);
	const live = entry?.per === per ? activeBoost({ entry }, now) : 0;
	return { boost: live + added, per, until: String(now?.[per] ?? "") };
}

/**
 * An item's Power Rating with its ability boosts: never past 10 from them, and never lowered (p37–38, p76).
 * @param {number|null} power
 * @param {number} boost activeBoost's.
 * @returns {number|null}
 */
export function boostedPower(power, boost) {
	if (power == null || !boost) return power;
	return Math.max(power, Math.min(BOOSTED_POWER_MAX, power + boost));
}

/**
 * Whether a critical failure can't destroy one of the owner's items (Signature Gear, p199): its name is one an
 * `unbreakable` effect names, as the feat's pick matches a weapon (the name holds it, in any case), and it's one of the
 * owner's Possessions, since the feat names an item gained through Favored Gear: mission gear of the same name isn't
 * covered (F-153). An effect that names one item by id (the feat's `pickItem`) covers that item alone, not another of
 * its name.
 * @param {string} name The item's.
 * @param {object} [effects] The owner's "actor" effects.
 * @param {string} [source="possession"] The item's pick source.
 * @param {string} [id=""] The item's id.
 * @returns {boolean}
 */
export function unbreakableItem(name, effects = {}, source = "possession", id = "") {
	const value = String(name ?? "").toLowerCase();
	return Boolean(value) && source === "possession" && [effects.unbreakable ?? []].flat()
		.some((entry) => (entry?.item ? entry.item === id
			: typeof entry?.name === "string" && entry.name.trim() && value.includes(entry.name.trim().toLowerCase())));
}

/** The gear feats Secret Weapon grants, all for its one weapon type (Raptor, p80; M126). */
export const SECRET_WEAPON_FEATS = Object.freeze(["Signature Gear", "Trademark Gear"]);

/** The feat Secret Weapon grants at Level 1, for the weapon type chosen then (p80; F-257). */
const SECRET_WEAPON_FIRST = "Favored Gear";

/**
 * The gear feats that name a Raptor's secret weapon (p80; F-257): Signature and Trademark Gear once they're held
 * (Levels 5 and 9), and before that the Favored Gear granted at Level 1, when it's the only one held. A Favored Gear
 * taken for other gear can't be told from it, so with several and no Signature Gear yet, none is named.
 * @param {{name: string, pick?: string}[]} feats The agent's feats, with their picks.
 * @returns {{name: string, pick: string}[]} Those with a pick made.
 */
export function secretWeaponFeats(feats) {
	const picked = (feats ?? []).filter((feat) => String(feat.pick ?? "").trim() && !String(feat.pick).trim().startsWith("@"));
	const later = picked.filter((feat) => SECRET_WEAPON_FEATS.includes(feat.name));
	if (later.length) return later;
	const favored = (feats ?? []).filter((feat) => feat.name === SECRET_WEAPON_FIRST);
	return favored.length === 1 ? picked.filter((feat) => feat.name === SECRET_WEAPON_FIRST) : [];
}

/**
 * The names of the weapons a cyclone attack may be made with (p80; F-257): what the secret weapon's gear feats pick, or,
 * with several Favored Gear and no Signature Gear yet, what any of them picks. Empty when none is picked yet, which
 * leaves any melee or hurled weapon to the player.
 * @param {{name: string, pick?: string}[]} feats
 * @returns {string[]} In lower case.
 */
export function secretWeaponNames(feats) {
	const named = secretWeaponFeats(feats);
	const from = named.length ? named : (feats ?? []).filter((feat) => feat.name === SECRET_WEAPON_FIRST && String(feat.pick ?? "").trim() && !String(feat.pick).trim().startsWith("@"));
	return [...new Set(from.map((feat) => String(feat.pick).trim().toLowerCase()))];
}

/**
 * What the agent sheet warns of about a Secret Weapon (p80; M126): its gear feats picking different gear, or picking
 * one of the agent's weapons that isn't a melee or hurled weapon.
 * @param {{name: string, pick: string}[]} feats The agent's Signature and Trademark Gear, with their picks.
 * @param {{name: string, kind: string}[]} weapons The agent's weapons, each with its attack kind.
 * @returns {{key: string, data: object}[]}
 */
export function secretWeaponWarnings(feats, weapons) {
	const picks = [...new Set(secretWeaponFeats(feats).map((feat) => String(feat.pick).trim()))];
	const warnings = [];
	if (picks.length > 1) warnings.push({ key: "spycraft.warnings.secretWeaponSplit", data: { picks: picks.join(", ") } });
	for (const pick of picks) {
		const weapon = (weapons ?? []).find((entry) => entry.name.toLowerCase() === pick.toLowerCase());
		if (weapon && !["melee", "hurled"].includes(weapon.kind)) warnings.push({ key: "spycraft.warnings.secretWeaponKind", data: { name: pick } });
	}
	return warnings;
}
