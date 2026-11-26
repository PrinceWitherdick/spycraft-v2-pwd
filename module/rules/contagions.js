/**
 * Contagions (p337, Table 4.70 p289–290): diseases and poisons, each with a
 * primary and a secondary phase. An exposed character incubates it for the
 * primary onset time, then saves against the primary DC: success shrugs it
 * off, failure brings the primary effect and the secondary onset. From then
 * on each failed save against the secondary DC brings the secondary effect
 * and another secondary onset, until a save succeeds. Pure functions with no
 * Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

import { TIME_UNITS } from "./time.js";

/**
 * Table 4.70, row by row: complexity, then each phase's onset, Fortitude DC
 * and effect as the table prints them. `contagious` marks the diseases that
 * spread from person to person (p337); `once` those caught only once.
 * A trailing † makes half an attribute loss permanent, †† all of it.
 */
const ROWS = {
	disease: {
		eColi: ["30/+2", ["3d4 days", 12, "1 Con"], ["2d4 days", 14, "1d2 Con"]],
		minorInfection: ["40/+4", ["1d4 days", 12, "1 Con"], ["1d4 days", 14, "1 Con"]],
		dengueFever: ["45/+5", ["2d4 days", 14, "1 Con"], ["1d4 days", 16, "1d4 Con"]],
		cold: ["45/+6", ["2d4 days", 14, "1 Con"], ["1d4 days", 16, "1 Con"], { contagious: true }],
		chickenpox: ["50/+3", ["1d4 days", 14, "1 Cha"], ["3d4 days", 16, "1 Cha"], { contagious: true, once: true }],
		measles: ["50/+3", ["3d4 days", 14, "1 Con, 1 Cha"], ["3d4 days", 16, "1d2 Con, 1d2 Cha"], { contagious: true }],
		typhusFever: ["50/+3", ["3d4 days", 14, "1 Con, 1 Str"], ["3d4 days", 16, "1d4 Con, 1d4 Str"]],
		moderateInfection: ["50/+5", ["1d4 days", 12, "1 Con"], ["1d4 days", 14, "1d4 Con"]],
		influenza: ["50/+6", ["2d4 days", 12, "1 Con"], ["1d4 days", 14, "1d2 Con"], { contagious: true }],
		pneumonia: ["50/+7", ["2d4 days", 14, "1 Con"], ["1d4 days", 16, "1d3 Con"], { contagious: true }],
		severeInfection: ["50/+6", ["1d4 days", 14, "1 Con"], ["1d4 days", 16, "1d6 Con"]],
		hantavirus: ["55/+4", ["1d4 weeks", 16, "1 Con, 1 Str"], ["3d4 days", 18, "1d4 Con, 1d4 Str"]],
		leprosy: ["55/+7", ["1d4 years", 14, "1 Dex, 1 Cha"], ["1d4 years", 16, "1d6 Dex, 1d6 Cha†"], { contagious: true }],
		lupus: ["60/+6", ["1d4 years", 14, "1 Con, 1 Str, 1 Cha"], ["1d4 years", 16, "1d4 Con†, 1d6 Str, 1 Cha"], { contagious: true }],
		blackFever: ["60/+7", ["2d4 days", 14, "1 Con, 1 Cha"], ["1d4 days", 16, "1d3 Con, 1d2 Cha†"]],
		malaria: ["60/+8", ["2d4 days", 12, "1 Con"], ["1d4 days", 14, "1d3 Con†"], { contagious: true }],
		lassaFever: ["60/+9", ["1d4 weeks", 12, "1 Con"], ["2d4 days", 20, "2d6 Con"], { contagious: true }],
		tetanus: ["65/+8", ["1d4 days", 14, "1 Con, 1 Str"], ["1d4 days", 16, "1d4 Con†, 1d4 Str"]],
		yellowFever: ["70/+8", ["2d4 days", 14, "1 Con, 1 Dex"], ["1d4 days", 16, "1d2 Con††, 1d2 Dex††"]],
		sars: ["70/+9", ["2d4 days", 16, "1 Con"], ["1d4 days", 18, "1d6 Con†"], { contagious: true }],
		fleshEating: ["70/+10", ["2d4 days", 14, "1 Con"], ["1d4 days", 16, "1d8 Con†"], { contagious: true }],
		marburg: ["75/+8", ["2d4 days", 16, "1 Con, 1 Str"], ["1d4 days", 18, "1d4 Con, 1d4 Str"], { contagious: true }],
		anthrax: ["75/+8", ["2d4 days", 16, "1 Con, 1 Str"], ["1d4 days", 18, "1d8 Con, 1d8 Str"]],
		cancer: ["75/+9", ["2d4 months", 18, "1 Con, 1 Str"], ["2d4 weeks", 22, "1d12 Con, 1d8 Str"]],
		smallpox: ["80/+11", ["2d4 days", 18, "1 Con, 1 Cha"], ["1d4 days", 20, "1d6 Con, 1d6 Cha"], { contagious: true }],
		dementia: ["80/+11", ["3d4 months", 14, "1 Int, 1 Cha"], ["2d4 months", 16, "1d6 Int††, 1d4 Cha††"]],
		encephalitis: ["90/+12", ["2d4 days", 14, "1 Con, 1 Wis"], ["1d4 days", 16, "1d6 Int†, 1d6 Wis†"], { contagious: true }],
		tuberculosis: ["105/+15", ["2d4 days", 14, "1 Con, 1 Str"], ["1d4 days", 16, "1d2 Con††, 1d4 Str††"], { contagious: true }],
		bubonicPlague: ["125/+16", ["2d4 days", 24, "1 Con, 1 Str"], ["2d4 days", 26, "2d6 Con††, 2d6 Str"], { contagious: true }],
		ebola: ["130/+18", ["3d4 days", 28, "1 Str, 1 Con"], ["3d4 days", 30, "2d6 Con††, 2d6 Str†"], { contagious: true }]
	},
	basic: {
		alcohol: ["40/+0", ["1d4 hours", 12, "1 Wis"], ["3d4 hours", 14, "Drunk for 1d6 hours"]],
		blisterAgent: ["50/+5", ["3d4 rounds", 12, "Deafened for 1d6 rounds"], ["1d4 rounds", 14, "Blinded for 1d6 rounds"]],
		dementiaPoison: ["35/+3", ["3d4 rounds", 12, "1 Int"], ["2d4 rounds", 14, "1d3 Int"]],
		fearPoison: ["40/+3", ["3d4 rounds", 12, "Frightened for 1d6 rounds"], ["2d4 rounds", 14, "1d2 Wis"]],
		hallucinogen: ["50/+6", ["3d4 rounds", 12, "Fixated for 1d6 rounds"], ["2d4 rounds", 14, "Dazed for 1d6 rounds"]],
		knockoutPoison: ["65/+8", ["3d4 rounds", 12, "Stunned for 1d6 rounds"], ["2d4 rounds", 14, "Unconscious for 1d6 rounds"]],
		lethalPoison: ["55/+6", ["2d4 rounds", 12, "2d6 lethal"], ["2d4 rounds", 14, "2d6 lethal"]],
		necrotizingPoison: ["45/+3", ["2d4 minutes", 12, "1d2 Con"], ["2d4 minutes", 14, "1d4 Con†"]],
		neurotoxin: ["40/+4", ["3d4 rounds", 12, "Drunk for 1d6 rounds"], ["2d4 rounds", 14, "1d3 Dex"]],
		paralyticPoison: ["60/+6", ["3d4 rounds", 12, "Exhausted for 1d6 rounds"], ["2d4 rounds", 14, "Paralyzed for 1d6 rounds"]],
		psychotropicPoison: ["45/+3", ["2d4 minutes", 12, "1d2 Cha"], ["2d4 minutes", 14, "1d4 Cha†"]],
		radiationPoison: ["75/+10", ["2d4 rounds", 16, "1d6 lethal"], ["2d4 rounds", 18, "1d2 Con††"]],
		truthSerum: ["45/+3", ["2d4 minutes", 12, "1d2 Wis"], ["2d4 minutes", 14, "1d4 Wis†"]],
		weakeningPoison: ["35/+3", ["3d4 rounds", 12, "1 Str"], ["2d4 rounds", 14, "1d3 Str"]]
	},
	improved: {
		alcohol: ["45/+0", ["2d4 minutes", 16, "1d2 Wis"], ["3d4 hours", 18, "Drunk for 1d6 hours"]],
		blisterAgent: ["70/+6", ["2d4 rounds", 16, "Deafened for 1d6 minutes"], ["1d4 rounds", 18, "Blinded for 1d6 minutes"]],
		dementiaPoison: ["55/+5", ["2d4 rounds", 16, "1d2 Int"], ["1d4 rounds", 18, "1d4 Int"]],
		fearPoison: ["65/+6", ["2d4 rounds", 16, "Frightened for 1d6 minutes"], ["1d4 rounds", 18, "1d3 Wis"]],
		hallucinogen: ["90/+7", ["2d4 rounds", 16, "Fixated for 1d6 minutes"], ["1d4 rounds", 18, "Dazed for 1d6 minutes"]],
		knockoutPoison: ["105/+6", ["2d4 rounds", 16, "Stunned for 1d6 minutes"], ["1d4 rounds", 18, "Unconscious for 1d6 minutes"]],
		lethalPoison: ["65/+8", ["1d4 rounds", 16, "3d6 lethal"], ["1d4 rounds", 18, "3d6 lethal"]],
		necrotizingPoison: ["50/+6", ["1d4 minutes", 16, "1d3 Con"], ["1d4 minutes", 18, "1d6 Con†"]],
		neurotoxin: ["70/+6", ["2d4 rounds", 16, "Drunk for 1d6 minutes"], ["1d4 rounds", 18, "1d4 Dex"]],
		paralyticPoison: ["100/+8", ["2d4 rounds", 16, "Exhausted for 1d6 minutes"], ["1d4 rounds", 18, "Paralyzed for 1d6 minutes"]],
		psychotropicPoison: ["50/+6", ["1d4 minutes", 16, "1d3 Cha"], ["1d4 minutes", 18, "1d6 Cha†"]],
		radiationPoison: ["90/+12", ["1d4 rounds", 20, "2d6 lethal"], ["1d4 rounds", 22, "1d6 Con††"]],
		truthSerum: ["50/+6", ["1d4 minutes", 16, "1d3 Wis"], ["1d4 minutes", 18, "1d6 Wis†"]],
		weakeningPoison: ["55/+5", ["2d4 rounds", 16, "1d2 Str"], ["1d4 rounds", 18, "1d4 Str"]]
	},
	advanced: {
		alcohol: ["55/+0", ["2d4 minutes", 20, "1d3 Wis"], ["3d4 hours", 22, "Drunk for 1d6 hours"]],
		blisterAgent: ["125/+7", ["1d4 rounds", 20, "Deafened for 1d6 hours"], ["1d4 rounds", 22, "Blinded for 1d6 hours"]],
		dementiaPoison: ["65/+8", ["1d4 rounds", 20, "1d3 Int"], ["1d4 rounds", 22, "1d6 Int"]],
		fearPoison: ["95/+7", ["1d4 rounds", 20, "Frightened for 1d6 hours"], ["1d4 rounds", 22, "1d4 Wis"]],
		hallucinogen: ["130/+9", ["1d4 rounds", 20, "Fixated for 1d6 hours"], ["1d4 rounds", 22, "Dazed for 1d6 hours"]],
		knockoutPoison: ["145/+11", ["1d4 rounds", 20, "Stunned for 1d6 hours"], ["1d4 rounds", 22, "Unconscious for 1d6 hours"]],
		lethalPoison: ["80/+9", ["1d4 rounds", 20, "4d6 lethal"], ["1d4 rounds", 22, "4d6 lethal"]],
		necrotizingPoison: ["65/+7", ["1d4 minutes", 20, "1d4 Con"], ["1d4 minutes", 22, "1d8 Con†"]],
		neurotoxin: ["95/+8", ["1d4 rounds", 20, "Drunk for 1d6 hours"], ["1d4 rounds", 22, "1d6 Dex"]],
		paralyticPoison: ["140/+9", ["1d4 rounds", 20, "Exhausted for 1d6 hours"], ["1d4 rounds", 22, "Paralyzed for 1d6 hours"]],
		psychotropicPoison: ["65/+7", ["1d4 minutes", 20, "1d4 Cha"], ["1d4 minutes", 22, "1d8 Cha†"]],
		radiationPoison: ["105/+14", ["1d4 rounds", 24, "4d6 lethal"], ["1d4 rounds", 26, "1d8 Con††"]],
		truthSerum: ["55/+6", ["1d4 minutes", 20, "1d4 Wis"], ["1d4 minutes", 22, "1d8 Wis†"]],
		weakeningPoison: ["65/+8", ["1d4 rounds", 20, "1d3 Str"], ["1d4 rounds", 22, "1d6 Str"]]
	}
};

/** Words the table uses for conditions, and the status each is. */
const CONDITION_WORDS = Object.freeze({
	blinded: "blinded", dazed: "dazed", deafened: "deafened", drunk: "drunk", exhausted: "exhausted", fixated: "fixated",
	frightened: "frightened", paralyzed: "paralyzed", stunned: "stunned", unconscious: "unconscious"
});

/** Attribute abbreviations the table uses. */
const ATTRIBUTE_WORDS = Object.freeze({ str: "str", dex: "dex", con: "con", int: "int", wis: "wis", cha: "cha" });

/** Extra doses beyond the first cost −1 each with the saves, to at most −10 (p337). */
export const DOSE_PENALTY = Object.freeze({ per: -1, max: -10 });

/**
 * @typedef {object} ContagionEffect
 * @property {{attribute: string, amount: string, permanent: "none"|"half"|"all"}[]} attributes
 * @property {{id: string, duration: string, unit: string}|null} condition
 * @property {string|null} lethal A dice formula of lethal damage.
 * @property {{id: string, duration: string|null, unit: string|null}[]} [conditions] More conditions, as an invented
 *   contagion may have; one with no duration lasts until it's lost as usual.
 */

/**
 * An onset time as the table prints it, e.g. "3d4 days".
 * @param {string} text
 * @returns {{formula: string, unit: string}}
 */
export function parseTime(text) {
	const match = String(text).trim().match(/^(\S+)\s+(round|minute|hour|day|week|month|year)s?$/i);
	if (!match) throw new Error(`Unreadable contagion time: ${text}`);
	return { formula: match[1], unit: match[2].toLowerCase() };
}

/**
 * An effect as the table prints it: attribute losses ("1d4 Con†, 1 Str"), a
 * timed condition ("Stunned for 1d6 rounds") or lethal damage ("2d6 lethal").
 * @param {string} text
 * @returns {ContagionEffect}
 */
export function parseEffect(text) {
	const value = String(text).trim();
	const condition = value.match(/^(\w+) for (\S+) (round|minute|hour)s?$/i);
	if (condition) {
		const id = CONDITION_WORDS[condition[1].toLowerCase()];
		if (!id) throw new Error(`Unknown contagion condition: ${text}`);
		return { attributes: [], condition: { id, duration: condition[2], unit: condition[3].toLowerCase() }, lethal: null };
	}
	const lethal = value.match(/^(\S+) lethal$/i);
	if (lethal) return { attributes: [], condition: null, lethal: lethal[1] };
	const attributes = value.split(",").map((part) => {
		const match = part.trim().match(/^(\S+) (\w{3})(†{0,2})$/);
		const attribute = match && ATTRIBUTE_WORDS[match[2].toLowerCase()];
		if (!attribute) throw new Error(`Unreadable contagion effect: ${text}`);
		return { attribute, amount: match[1], permanent: match[3] === "††" ? "all" : match[3] === "†" ? "half" : "none" };
	});
	return { attributes, condition: null, lethal: null };
}

/**
 * @typedef {object} ContagionPhase
 * @property {{formula: string, unit: string}} onset
 * @property {number} dc
 * @property {ContagionEffect} effect
 * @property {string} text The effect as printed, for the card.
 */

/**
 * @typedef {object} Contagion
 * @property {string} key
 * @property {string} group "disease", "basic", "improved" or "advanced".
 * @property {string} complexity
 * @property {ContagionPhase} primary
 * @property {ContagionPhase} secondary
 * @property {boolean} contagious
 * @property {boolean} once
 */

/**
 * @param {[string, number, string]} row
 * @returns {ContagionPhase}
 */
const phase = ([onset, dc, text]) => Object.freeze({ onset: Object.freeze(parseTime(onset)), dc, effect: parseEffect(text), text });

/** Table 4.70, keyed `group.key` (p289–290). */
export const CONTAGIONS = Object.freeze(Object.fromEntries(Object.entries(ROWS).flatMap(([group, rows]) =>
	Object.entries(rows).map(([key, [complexity, primary, secondary, flags = {}]]) => [`${group}.${key}`, Object.freeze({
		key, group, complexity, primary: phase(primary), secondary: phase(secondary),
		contagious: Boolean(flags.contagious), once: Boolean(flags.once)
	})]))));

/**
 * The blinding blister agent riot-gas rounds carry (p322): basic blister
 * agent, except that every phase blinds.
 * @returns {Contagion}
 */
export function blindingBlister() {
	const base = CONTAGIONS["basic.blisterAgent"];
	return {
		...base,
		primary: { ...base.primary, effect: { ...base.primary.effect, condition: { ...base.primary.effect.condition, id: "blinded" } } }
	};
}

/**
 * Poisons a feat delivers, shaped as Table 4.70's rows are (M74). Black Palm's exotic poison (p190): its primary phase
 * strikes at once (DC 20, 1d2 Con), its secondary 12 hours later (DC 20, drained 1 level). A character suffers only
 * one at a time and is immune to another until they heal all its damage (`strikesOnce`, module/rules/strikes.js
 * poisonImmune), its `attribute` and drained levels included.
 * @type {Readonly<Record<string, Contagion>>}
 */
export const STRIKE_POISONS = Object.freeze({
	"exotic.blackPalm": Object.freeze({
		key: "blackPalm", group: "exotic", complexity: "", contagious: false, once: false, strikesOnce: true, attribute: "con",
		primary: phase(["0 rounds", 20, "1d2 Con"]),
		secondary: Object.freeze({
			onset: Object.freeze(parseTime("12 hours")), dc: 20, text: "Drained (1 level)",
			effect: Object.freeze({ attributes: [], condition: null, lethal: null, conditions: [{ id: "drained", duration: null, unit: null }] })
		})
	})
});

/**
 * Contagions Nature's Fury brings, shaped as Table 4.70's rows are (M144). A volcano's poison gas (Table 7.3, p404):
 * primary onset 1d4 rounds, Fortitude DC 15, 1d2 Con damage and fatigued; secondary onset 1d4 minutes, DC 20, 1d4 Con
 * damage and fatigued.
 * @type {Readonly<Record<string, Contagion>>}
 */
export const NATURE_CONTAGIONS = Object.freeze({
	"nature.volcanicGas": Object.freeze({
		key: "volcanicGas", group: "nature", complexity: "", contagious: false, once: false,
		primary: Object.freeze({
			onset: Object.freeze(parseTime("1d4 rounds")), dc: 15, text: "1d2 Con, fatigued",
			effect: Object.freeze({ ...parseEffect("1d2 Con"), conditions: [{ id: "fatigued", duration: null, unit: null }] })
		}),
		secondary: Object.freeze({
			onset: Object.freeze(parseTime("1d4 minutes")), dc: 20, text: "1d4 Con, fatigued",
			effect: Object.freeze({ ...parseEffect("1d4 Con"), conditions: [{ id: "fatigued", duration: null, unit: null }] })
		})
	})
});

/**
 * A contagion by id, with the blinding variant of the blister agent.
 * @param {string} id `group.key`, or "gas.blisterAgent" for the blinding variant.
 * @returns {Contagion|null}
 */
export function contagion(id) {
	if (id === "gas.blisterAgent") return blindingBlister();
	return CONTAGIONS[id] ?? STRIKE_POISONS[id] ?? NATURE_CONTAGIONS[id] ?? INVENTED.get(id) ?? null;
}

/**
 * Contagions the agents have invented (Table 2.41, p154–156), by id `invented.<key>`, each shaped as Table 4.70's
 * rows are (module/rules/inventions.js inventedContagion), with its `name`. The world keeps them and hands them
 * here as they change.
 * @type {Map<string, object>}
 */
const INVENTED = new Map();

/**
 * Replace the invented contagions.
 * @param {Record<string, object>} [records] By key.
 */
export function setInventedContagions(records = {}) {
	INVENTED.clear();
	for (const [key, record] of Object.entries(records ?? {})) {
		if (record?.primary && record?.secondary) INVENTED.set(`invented.${key}`, Object.freeze({ ...record, key }));
	}
}

/**
 * Every contagion's id: Table 4.70's, then the invented ones.
 * @returns {string[]}
 */
export const contagionIds = () => [...Object.keys(CONTAGIONS), ...INVENTED.keys()];

/**
 * A save's penalty for extra doses of the same contagion (p337).
 * @param {number} doses
 * @returns {number}
 */
export function dosePenalty(doses) {
	const extra = Math.max(0, Math.trunc(doses) - 1);
	return extra ? Math.max(DOSE_PENALTY.max, DOSE_PENALTY.per * extra) : 0;
}

/**
 * The save a contagion's phase calls for.
 * @param {Contagion} entry
 * @param {"primary"|"secondary"} stage
 * @param {number} [doses=1]
 * @param {number} [shift=0] What Stabilize and Treatment checks have taken off its DC (p144–145).
 * @returns {{dc: number, modifier: number}}
 */
export function contagionSave(entry, stage, doses = 1, shift = 0) {
	return { dc: entry[stage].dc + shift, modifier: dosePenalty(doses) };
}

/**
 * Whether a contagion is a disease, which Treatment fights, rather than a
 * poison, which Stabilize does (p144–145).
 * @param {string} id
 * @returns {boolean}
 */
export const isDisease = (id) => contagion(id)?.group === "disease";

/**
 * What comes after a contagion's save (p337): success shrugs it off; failure
 * brings the phase's effect and incubates the secondary phase next.
 * @param {"primary"|"secondary"} stage
 * @param {boolean} saved
 * @returns {{cured: boolean, effect: "primary"|"secondary"|null, next: "secondary"|null}}
 */
export function contagionStep(stage, saved) {
	if (saved) return { cured: true, effect: null, next: null };
	return { cured: false, effect: stage, next: "secondary" };
}

/**
 * The permanent part of an attribute loss (Table 4.70's † and ††).
 * @param {number} amount
 * @param {"none"|"half"|"all"} permanent
 * @returns {{temporary: number, permanent: number}}
 */
export function splitLoss(amount, permanent) {
	const lasting = permanent === "all" ? amount : permanent === "half" ? Math.floor(amount / 2) : 0;
	return { temporary: amount - lasting, permanent: lasting };
}

/**
 * An onset or duration in seconds of game time.
 * @param {number} count
 * @param {string} unit
 * @returns {number}
 */
export function toSeconds(count, unit) {
	return Math.max(0, count) * (TIME_UNITS[unit] ?? TIME_UNITS.round);
}

/**
 * How far and how long a contagious disease carried through the air reaches
 * (p337): anyone who stays within 100 ft. of the carrier for 10 rounds.
 */
export const SPREAD = Object.freeze({ feet: 100, rounds: 10 });

/**
 * How a character's running contagion passes to others (p337): a contagious
 * disease delivered by inhalation through the air, any other by touch. Its
 * delivery is how it reached them (a gas cloud's is inhalation).
 * @param {{contagion: string, delivery?: string}} record A running contagion.
 * @returns {"air"|"touch"|null} Null when it doesn't spread.
 */
export function spreadsBy(record) {
	if (!contagion(record?.contagion ?? "")?.contagious) return null;
	return record.delivery === "inhalation" ? "air" : "touch";
}

/**
 * What a contagion's save is against, for the rules that read it (p285–287; M115): "disease" or "poison" (every poison
 * of Table 4.70's grades, and any contagion not a disease, invented or a feat's); how it was delivered ("inhalation",
 * "injury" and so on), when that's known; the phase, "primary" or "secondary"; and for radiation poisoning,
 * "radiation" with "radiationPrimary" in its primary phase, which a radiation suit's and a space suit's bonus read.
 * @param {{contagion: string, stage?: string, delivery?: string}} record A running contagion.
 * @returns {string[]}
 */
export function contagionReasons(record) {
	const entry = contagion(record?.contagion ?? "");
	if (!entry) return [];
	const stage = record.stage === "secondary" ? "secondary" : "primary";
	const radiation = entry.key === "radiationPoison";
	return [
		entry.group === "disease" ? "disease" : "poison",
		...(record.delivery ? [record.delivery] : []),
		stage,
		...(radiation ? ["radiation", ...(stage === "primary" ? ["radiationPrimary"] : [])] : [])
	];
}

/** The injector quality's Reflex save: 10 + the damage before DR (p303). */
export const INJECTOR_SAVE_BASE = 10;

/** A standard character's successful Damage save against a contaminated weapon exposes them by this much or less (p337). */
export const CONTAMINATED_SAVE_MARGIN = 5;

/** The conditions under which a character may be dosed with 1 half action, with no attack (p337). */
export const DOSABLE_STATUSES = Object.freeze(["held", "pinned", "helpless", "sleeping", "unconscious"]);

/**
 * Whether a hit with a weapon carrying a contagion exposes its target (p303, p337). An injector (INJ) exposes anyone
 * whose wounds the hit costs, and otherwise calls for a Reflex save at 10 + the damage before DR. Any other
 * contaminated weapon needs lethal damage: it exposes a special character it costs a wound or more after DR and
 * resistance, and a standard one who makes the Damage save by 5 or less.
 * @param {object} input
 * @param {boolean} [input.injector=false] The weapon has the INJ quality.
 * @param {boolean} [input.special=true]   A special character, rather than a standard NPC.
 * @param {boolean} [input.lethal=true]    The hit dealt lethal damage.
 * @param {number} [input.wounds=0]        Wound points the hit cost.
 * @param {number|null} [input.savedBy=null] A standard character's Damage save result less its DC, when it was made.
 * @param {number} [input.damage=0]        The hit's damage before DR.
 * @param {boolean} [input.contact=false]  The dose is a contact poison on the weapon, which any successful melee or
 *   unarmed hit delivers, hurt or not (p337; M150).
 * @param {boolean} [input.touch=false]    The hit was a melee or unarmed attack's.
 * @returns {{exposed: boolean, save: {key: "reflex", dc: number}|null}}
 */
export function weaponExposure({ injector = false, special = true, lethal = true, wounds = 0, savedBy = null, damage = 0, contact = false, touch = false } = {}) {
	if (contact) return { exposed: touch, save: null };
	if (injector) {
		if (wounds > 0) return { exposed: true, save: null };
		return damage > 0 ? { exposed: false, save: { key: "reflex", dc: INJECTOR_SAVE_BASE + Math.trunc(damage) } } : { exposed: false, save: null };
	}
	if (!lethal) return { exposed: false, save: null };
	if (special) return { exposed: wounds >= 1, save: null };
	return { exposed: savedBy !== null && savedBy >= 0 && savedBy <= CONTAMINATED_SAVE_MARGIN, save: null };
}

/** Weapon flag: the contagion a weapon carries, {contagion, name, item}, loaded from a Poison pick (p303, p337; M117). */
export const LOADED_CONTAGION_FLAG = "loadedContagion";
