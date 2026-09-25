/**
 * NPC qualities (p448–453) and Table 7.12's natural attacks (p451). Pure
 * data and functions with no Foundry dependency. Page numbers are PDF page
 * indexes (printed page + 2).
 *
 * An NPC stores its qualities as entries `{key, rank, choice}`. `rank` is
 * how many times the quality is applied, or the grade, points, Caliber or
 * level it's bought at; `choice` names what the quality applies to (a damage
 * type, a terrain, a linked quality). A quality bought "per" something, such
 * as achilles heel per damage type or augmented per item, takes one entry for
 * each.
 *
 * Six qualities aren't entries, because the NPC's other data already says
 * them (`derived` in the catalog): feat (owned feat items), specialty and
 * talented (an owned Specialty or Talent), superior and inferior attribute
 * (the attribute scores), and skilled (the NPC's skill list).
 */

import { SIZE_ORDER } from "./gear-codes.js";

/**
 * Who may take a quality (p448: "animals only", "special NPCs only" and so on).
 * - `animal`, `special`, `standard`: only that type of NPC. Constructs may
 *   also take animal-only qualities (p449).
 * - `notAnimal`, `notSpecial`, `notStandard`: any other type.
 * - `minion`: only an NPC with the minion quality.
 * - `group`: only an NPC group, a type met in numbers.
 */
export const QUALITY_RESTRICTIONS = Object.freeze(["animal", "special", "standard", "notAnimal", "notSpecial", "notStandard", "minion", "group"]);

/**
 * What a quality's choice picks from, for the sheet: a damage type, a
 * terrain, a natural attack, a seek target, or free text.
 */
export const QUALITY_CHOICES = Object.freeze(["damageType", "terrain", "naturalAttack", "seekTarget", "text"]);

/** Camouflaged's terrains (p448). */
export const TERRAINS = Object.freeze(["aquatic", "arctic", "desert", "forest", "jungle", "mountain", "plains", "swamp"]);

/** Seek on command's targets (p452). */
export const SEEK_TARGETS = Object.freeze(["animals", "chemicals", "drugs", "explosives", "food", "people"]);

/**
 * @typedef {object} QualityDef
 * @property {number} xp               XP per rank; `xpRule` changes how it's counted.
 * @property {string} [xpRule]         "flat" (per entry, whatever the rank), or "limited" (fleet and sluggish:
 *   1 XP per rank when the choice limits it to some movement modes, p449, p452).
 * @property {number} [limitedXp]      XP per rank under the "limited" rule.
 * @property {string} [rank]           What the rank counts, for the sheet: "times", "grade", "points", "caliber",
 *   "tenFeet", "twentyFeet", "sizes", "level", "modifier". Absent for a quality with no rank.
 * @property {number} [minRank=1]
 * @property {number} [maxRank]        Highest rank one entry may have.
 * @property {number} [max]            Highest rank all entries together may reach.
 * @property {number} [maxEntries]     Most entries; per NPC type when an object keyed "standard"/"special".
 * @property {string} [choice]         One of QUALITY_CHOICES.
 * @property {string[]} [only]         QUALITY_RESTRICTIONS; all must hold.
 * @property {boolean} [trained]       Can be taught to an animal in play (p448, p165).
 * @property {boolean} [derived]       Not an entry: worked out from other data.
 * @property {number} page
 */

/** @type {Readonly<Record<string, QualityDef>>} */
export const NPC_QUALITIES = Object.freeze({
	achillesHeel: { xp: -3, choice: "damageType", page: 448 },
	allThumbs: { xp: -2, page: 448 },
	alternateIdentity: { xp: 4, page: 448 },
	aquatic: { xp: 3, page: 448 },
	attackOnCommand: { xp: 2, only: ["animal"], trained: true, page: 448 },
	// +3 per Caliber, per item, up to 4 items (p448).
	augmented: { xp: 3, rank: "caliber", maxRank: 5, maxEntries: 4, choice: "text", page: 448 },
	burrow: { xp: 3, only: ["animal"], page: 448 },
	camouflaged: { xp: 3, choice: "terrain", page: 448 },
	captivating: { xp: 5, only: ["special"], page: 448 },
	carryOnCommand: { xp: 1, only: ["animal"], trained: true, page: 448 },
	// Costs the lowest level the class gains the ability at; up to 5 (standard) or 10 (special) (p448).
	classAbility: { xp: 1, rank: "level", maxRank: 20, maxEntries: { standard: 5, special: 10 }, choice: "text", page: 448 },
	clumsy: { xp: -2, page: 448 },
	commander: { xp: 3, only: ["minion"], page: 449 },
	construct: { xp: 8, page: 449 },
	damageReduction: { xp: 3, rank: "points", max: 8, page: 449 },
	damageResistance: { xp: 1, rank: "points", max: 8, choice: "damageType", page: 449 },
	disarmOnCommand: { xp: 2, only: ["animal"], trained: true, page: 449 },
	diurnal: { xp: -1, only: ["animal"], page: 449 },
	diving: { xp: 1, only: ["animal"], page: 449 },
	entertainOnCommand: { xp: 1, only: ["animal"], trained: true, page: 449 },
	extendedTraining: { xp: 1, rank: "times", only: ["notAnimal"], choice: "text", page: 449 },
	fastHealing: { xp: 2, page: 449 },
	// +4 with Resolve/Morale per grade, at most +20 (p449).
	fearless: { xp: 1, rank: "grade", max: 5, trained: true, page: 449 },
	fearsome: { xp: 5, page: 449 },
	feat: { xp: 2, derived: true, page: 449 },
	feral: { xp: 2, page: 449 },
	// +10 ft. per rank, to at most 60 ft. (p449).
	fleet: { xp: 3, xpRule: "limited", limitedXp: 1, rank: "tenFeet", max: 3, choice: "text", page: 449 },
	// 20 ft. of flying Speed per rank, at most 100 ft. (p449).
	flight: { xp: 4, rank: "twentyFeet", max: 5, page: 449 },
	// Costs its decision modifier, –5 to +5 (p449).
	foil: { xp: 1, rank: "modifier", minRank: -5, maxRank: 5, only: ["notAnimal"], page: 449 },
	guardOnCommand: { xp: 2, only: ["animal"], trained: true, page: 449 },
	henchman: { xp: 4, only: ["special"], page: 449 },
	horde: { xp: 4, only: ["minion"], page: 450 },
	horrific: { xp: 8, only: ["notStandard"], page: 450 },
	hulking: { xp: 5, rank: "sizes", page: 450 },
	improvedHearing: { xp: 3, page: 450 },
	improvedScent: { xp: 3, page: 450 },
	improvedVision: { xp: 3, page: 450 },
	inferiorAttribute: { xp: -1, derived: true, page: 450 },
	lowLightVision: { xp: 2, page: 450 },
	mastermind: { xp: 8, only: ["special"], page: 450 },
	// –4 with Resolve/Morale per grade, at most –20 (p450).
	meek: { xp: -1, rank: "grade", max: 5, page: 450 },
	minion: { xp: 2, only: ["standard"], page: 450 },
	mount: { xp: 1, only: ["animal"], trained: true, page: 450 },
	// +2 per Caliber, per attack, up to 4 attacks (p450).
	naturalAttack: { xp: 2, rank: "caliber", maxRank: 5, maxEntries: 4, choice: "naturalAttack", page: 450 },
	nocturnal: { xp: -1, only: ["animal"], page: 450 },
	nonCombatant: { xp: -3, page: 450 },
	openDoors: { xp: 1, only: ["animal"], trained: true, page: 450 },
	prodigy: { xp: 5, only: ["standard"], page: 450 },
	// Takes 1 XP off the quality it's linked to (p450).
	removableQuality: { xp: -1, xpRule: "flat", only: ["notAnimal"], choice: "text", page: 450 },
	rescue: { xp: 3, only: ["animal"], trained: true, page: 450 },
	retrieveOnCommand: { xp: 1, only: ["animal"], trained: true, page: 452 },
	seductive: { xp: 3, only: ["special"], page: 452 },
	seekOnCommand: { xp: 2, only: ["animal"], trained: true, choice: "seekTarget", page: 452 },
	// The skilled quality lives in the NPC's skill list (p452).
	skilled: { xp: 1, derived: true, trained: true, page: 452 },
	// –10 ft. per rank, to at least 10 ft. (p452).
	sluggish: { xp: -2, xpRule: "limited", limitedXp: -1, rank: "tenFeet", max: 2, choice: "text", page: 452 },
	specialty: { xp: 5, derived: true, page: 452 },
	squadItem: { xp: 8, rank: "times", only: ["group", "notAnimal"], choice: "text", page: 452 },
	squadWeapon: { xp: 8, rank: "times", only: ["group", "notAnimal"], choice: "text", page: 453 },
	steadfast: { xp: 3, only: ["notAnimal"], page: 453 },
	// Each application raises the GC's die a step, to at most d12 (p453).
	storyCritical: { xp: 3, rank: "times", page: 453 },
	// +4 with Resist checks per grade, at most +20 (p453).
	strongMinded: { xp: 2, rank: "grade", max: 5, page: 453 },
	subdueOnCommand: { xp: 2, only: ["animal"], trained: true, page: 453 },
	superiorAttribute: { xp: 1, derived: true, page: 453 },
	swarm: { xp: 3, only: ["animal"], page: 453 },
	synchronized: { xp: 2, only: ["group"], trained: true, page: 453 },
	talented: { xp: 5, derived: true, page: 453 },
	tough: { xp: 5, rank: "grade", max: 5, only: ["notSpecial"], page: 453 },
	treacherous: { xp: 5, only: ["notSpecial"], page: 453 },
	uncoordinated: { xp: -2, only: ["group"], page: 453 },
	undersized: { xp: -3, rank: "sizes", page: 453 },
	// 1d4 stress per grade, at most 3d4 (p453).
	unnerving: { xp: 3, rank: "grade", max: 3, page: 453 }
});

/** The qualities the GC adds as entries, in the catalog's (alphabetical) order. */
export const ENTRY_QUALITIES = Object.freeze(Object.keys(NPC_QUALITIES).filter((key) => !NPC_QUALITIES[key].derived));

/** A villain is one of these at most (p449–450). */
export const VILLAIN_RANKS = Object.freeze(["minion", "henchman", "mastermind"]);

/**
 * Feats an NPC may take with the feat quality: 5, or 10 for a henchman or
 * foil and 15 for a mastermind (p449–450).
 * @param {Set<string>|string[]} keys The NPC's quality keys.
 * @returns {number}
 */
export function featLimit(keys) {
	const has = (key) => (keys instanceof Set ? keys.has(key) : keys.includes(key));
	if (has("mastermind")) return 15;
	if (has("henchman") || has("foil")) return 10;
	return 5;
}

/** Skills the skilled quality may give: 3 for a standard NPC or animal, 5 for a special NPC (p452). */
export const SKILLED_LIMIT = Object.freeze({ standard: 3, special: 5, animal: 3 });

/**
 * @param {{key: string, rank?: number, choice?: string}} entry
 * @returns {number} The entry's rank, held to its quality's range.
 */
export function entryRank(entry) {
	const def = NPC_QUALITIES[entry.key];
	if (!def?.rank) return 1;
	const rank = Math.trunc(Number(entry.rank ?? 1) || 0);
	return Math.min(def.maxRank ?? Infinity, Math.max(def.minRank ?? 1, rank));
}

/**
 * What one quality entry adds to the XP reward (p448–453).
 * @param {{key: string, rank?: number, choice?: string}} entry
 * @returns {number}
 */
export function qualityXp(entry) {
	const def = NPC_QUALITIES[entry.key];
	if (!def || def.derived) return 0;
	if (def.xpRule === "flat") return def.xp;
	const perRank = def.xpRule === "limited" && String(entry.choice ?? "").trim() ? def.limitedXp : def.xp;
	return perRank * entryRank(entry);
}

/**
 * @typedef {object} QualityContext
 * @property {"standard"|"special"|"animal"} category
 * @property {boolean} [group=false] An NPC group (p445).
 */

/**
 * Whether an NPC may take a quality (p448–453).
 * @param {string} key
 * @param {QualityContext & {keys: Set<string>}} npc `keys`: the qualities it has.
 * @returns {string|null} The first restriction it breaks, or null.
 */
export function qualityRestriction(key, { category, group = false, keys }) {
	const construct = keys.has("construct");
	for (const only of NPC_QUALITIES[key]?.only ?? []) {
		const broken = {
			animal: category !== "animal" && !construct,
			special: category !== "special",
			standard: category !== "standard",
			notAnimal: category === "animal",
			notSpecial: category === "special",
			notStandard: category === "standard",
			minion: !keys.has("minion"),
			group: !group
		}[only];
		if (broken) return only;
	}
	return null;
}

/**
 * Problems with an NPC's quality entries: restrictions broken, too many
 * applications, and more than one villain rank.
 * @param {{key: string, rank?: number, choice?: string}[]} entries
 * @param {QualityContext} context
 * @returns {{key: string, data?: object}[]} Localization keys under spycraft.npc.warnings, with data.
 */
export function qualityWarnings(entries, context) {
	const keys = new Set(entries.map((entry) => entry.key));
	const warnings = [];
	for (const key of keys) {
		const def = NPC_QUALITIES[key];
		if (!def) {
			warnings.push({ key: "unknownQuality", data: { quality: key } });
			continue;
		}
		const restriction = qualityRestriction(key, { ...context, keys });
		if (restriction) warnings.push({ key: `restriction.${restriction}`, data: { quality: key } });
		const mine = entries.filter((entry) => entry.key === key);
		const maxEntries = typeof def.maxEntries === "object" ? def.maxEntries[context.category === "special" ? "special" : "standard"] : def.maxEntries;
		// A quality with no rank and no choice may be taken once (p448).
		const once = !def.rank && !def.choice;
		if (mine.length > (once ? 1 : maxEntries ?? Infinity)) warnings.push({ key: "tooManyEntries", data: { quality: key, max: once ? 1 : maxEntries } });
		const total = mine.reduce((sum, entry) => sum + entryRank(entry), 0);
		if (def.max && total > def.max) warnings.push({ key: "overMax", data: { quality: key, max: def.max } });
		// One entry per damage type, terrain or target.
		if (def.choice && def.choice !== "text" && def.choice !== "naturalAttack") {
			const choices = mine.map((entry) => entry.choice);
			if (new Set(choices).size < choices.length) warnings.push({ key: "repeatedChoice", data: { quality: key } });
		}
	}
	if (VILLAIN_RANKS.filter((key) => keys.has(key)).length > 1) warnings.push({ key: "villainRanks" });
	return warnings;
}

/** An NPC is Medium and moves 30 ft. unless a quality changes it (p454). */
export const NPC_SIZE = "M";
export const NPC_SPEED = 30;

/** Fleet stops at 60 ft., sluggish at 10 ft., flight at 100 ft. (p449, p452). */
export const SPEED_LIMITS = Object.freeze({ max: 60, min: 10, flight: 100 });

/** Feet of Speed per rank of fleet or sluggish, and of flying Speed per rank of flight (p449, p452). */
export const SPEED_STEP = 10;
export const FLIGHT_STEP = 20;

/** Resolve/Morale per grade of fearless or meek, and Resist checks per grade of strong-minded (p449, p450, p453). */
export const RESOLVE_STEP = 4;

/**
 * All thumbs widens the error range by 2 on attacks and checks made with a
 * weapon or tool, or with the Grasp or Hands-On tags (p448). The skill tags
 * that stand for these are Gear, Gear Only, Grasp and Hands-On.
 */
export const ALL_THUMBS_ERROR = 2;
export const ALL_THUMBS_TAGS = Object.freeze(["GER", "GRO", "GSP", "HDO"]);

/** The checks strong-minded helps with (p453): Resolve's and Sense Motive's Resist checks. */
export const RESIST_CHECKS = Object.freeze(["resistImpress", "resistIntimidate", "resistManipulate"]);

/**
 * @typedef {object} QualityEffects
 * @property {string} size             Size letter after hulking and undersized.
 * @property {number} speed            Speed after fleet and sluggish that aren't limited to some modes.
 * @property {number} flightSpeed      0 without flight.
 * @property {number} dr
 * @property {Record<string, number>} resistances By damage type.
 * @property {string[]} susceptible    Damage types achilles heel doubles.
 * @property {number} tough
 * @property {boolean} treacherous
 * @property {boolean} prodigy
 * @property {boolean} construct
 * @property {"standard"|"minion"|"henchman"|"mastermind"} villain
 * @property {number} storyCritical
 * @property {Record<string, number>} checkBonuses By check key: fearless and meek on Morale, strong-minded on Resist checks.
 * @property {number} trained          Trained qualities, for an animal's Morale and Training DC (p447).
 * @property {number} fearDc           Will save DC for captivating, fearsome and horrific: 10 + the TL (p448–450); 0 without.
 * @property {number} unnerving        d4s of stress per damaging melee or unarmed hit (p453).
 */

/**
 * What an NPC's quality entries do to its numbers (p448–453). Anything not
 * here is a reminder the sheet lists with the quality.
 * @param {{key: string, rank?: number, choice?: string}[]} entries
 * @param {object} [options]
 * @param {number} [options.threatLevel=1] The TL its statistics use, for fear saves.
 * @returns {QualityEffects}
 */
export function qualityEffects(entries, { threatLevel = 1 } = {}) {
	const ranks = (key) => entries.filter((entry) => entry.key === key).reduce((sum, entry) => sum + entryRank(entry), 0);
	const unlimited = (key) => entries.filter((entry) => entry.key === key && !String(entry.choice ?? "").trim())
		.reduce((sum, entry) => sum + entryRank(entry), 0);
	const has = (key) => entries.some((entry) => entry.key === key);
	const cap = (key) => Math.min(NPC_QUALITIES[key].max ?? Infinity, ranks(key));

	const sizeIndex = SIZE_ORDER.indexOf(NPC_SIZE) + ranks("hulking") - ranks("undersized");
	const size = SIZE_ORDER[Math.min(SIZE_ORDER.length - 1, Math.max(0, sizeIndex))];
	const speed = Math.min(SPEED_LIMITS.max, Math.max(SPEED_LIMITS.min,
		NPC_SPEED + SPEED_STEP * (Math.min(NPC_QUALITIES.fleet.max, unlimited("fleet")) - Math.min(NPC_QUALITIES.sluggish.max, unlimited("sluggish")))));
	const resistances = {};
	for (const entry of entries) {
		if (entry.key !== "damageResistance" || !entry.choice) continue;
		resistances[entry.choice] = (resistances[entry.choice] ?? 0) + entryRank(entry);
	}
	const villain = VILLAIN_RANKS.find(has) ?? "standard";
	const checkBonuses = {};
	const morale = RESOLVE_STEP * (cap("fearless") - cap("meek"));
	if (morale) checkBonuses.morale = morale;
	for (const key of RESIST_CHECKS) if (cap("strongMinded")) checkBonuses[key] = RESOLVE_STEP * cap("strongMinded");
	const fear = ["captivating", "fearsome", "horrific"].some(has);
	return {
		size,
		speed,
		flightSpeed: Math.min(SPEED_LIMITS.flight, FLIGHT_STEP * ranks("flight")),
		dr: cap("damageReduction"),
		resistances,
		susceptible: [...new Set(entries.filter((entry) => entry.key === "achillesHeel" && entry.choice).map((entry) => entry.choice))],
		tough: cap("tough"),
		treacherous: has("treacherous"),
		prodigy: has("prodigy"),
		construct: has("construct"),
		villain,
		storyCritical: ranks("storyCritical"),
		checkBonuses,
		trained: new Set(entries.filter((entry) => NPC_QUALITIES[entry.key]?.trained).map((entry) => entry.key)).size,
		fearDc: fear ? 10 + threatLevel : 0,
		unnerving: cap("unnerving")
	};
}

/**
 * The conditions a construct never gains (p449). It's also immune to stress
 * and subdual damage, contagions and sneak attacks.
 */
export const CONSTRUCT_IMMUNITIES = Object.freeze([
	"bleeding", "dazed", "drained", "drunk", "enraged", "exhausted", "fatigued", "fixated", "frenzied", "frightened",
	"nauseated", "paralyzed", "shaken", "sickened", "sleeping", "terrified", "unconscious"
]);

/** Damage types a construct ignores (p449). */
export const CONSTRUCT_DAMAGE_IMMUNITIES = Object.freeze(["stress", "subdual", "contagion", "sneakAttack"]);

/**
 * What a villain's rank does to attacks against it (p449–450): the threat
 * range narrows by `threat` (never past 20), and activating a critical hit
 * costs `criticalCost` more dice.
 */
export const VILLAIN_DEFENSES = Object.freeze({
	standard: { threat: 0, criticalCost: 0 },
	minion: { threat: 0, criticalCost: 0 },
	henchman: { threat: 1, criticalCost: 1 },
	mastermind: { threat: 2, criticalCost: 2 }
});

/**
 * Table 7.12: Natural Attacks (p451), by attack and Caliber I–V. `action` is
 * how the attack is made ("standard" for an unarmed Standard Attack, "kick",
 * or "either"); `damage` is a roll formula with "subdual" where it deals
 * subdual; `quality` is a weapon quality code. Poison has no dice of its own:
 * it gives another attack the injector quality to deliver a poison of its
 * Caliber.
 */
export const NATURAL_ATTACKS = Object.freeze({
	bite: {
		action: "standard", quality: "",
		calibers: [["1d6", "1–2/18–20"], ["1d8", "1–2/18–20"], ["1d10", "1–2/17–20"], ["2d6", "1–2/17–20"], ["2d8", "1–2/16–20"]]
	},
	claw: {
		action: "either", quality: "",
		calibers: [["1d4", "—/20"], ["1d6", "—/20"], ["1d8", "—/19–20"], ["1d10", "—/19–20"], ["2d6", "—/18–20"]]
	},
	gore: {
		action: "standard", quality: "BLD",
		calibers: [["1d4", "1/19–20"], ["1d6", "1/19–20"], ["1d8", "1/18–20"], ["1d10", "1/18–20"], ["2d6", "1/17–20"]]
	},
	poison: {
		action: "linked", quality: "INJ",
		calibers: [["", "1/—"], ["", "1/—"], ["", "1/—"], ["", "1/—"], ["", "1/—"]]
	},
	// Only in a grapple; its ranges are for the grapple's Athletics checks.
	squeeze: {
		action: "standard", quality: "", grapple: true,
		calibers: [["1d6+1 subdual", "—/20"], ["1d8+1 subdual", "—/19–20"], ["1d10+1 subdual", "—/19–20"], ["1d12+2 subdual", "—/18–20"], ["1d12+4 subdual", "—/18–20"]]
	},
	sting: {
		action: "kick", quality: "INJ",
		calibers: [["1d2", "1/19–20"], ["1d2", "1/19–20"], ["1d3", "1/18–20"], ["1d4", "1/18–20"], ["1d6", "1/17–20"]]
	},
	// Only in a grapple, and against a target 2 Sizes smaller.
	swallow: {
		action: "standard", quality: "", grapple: true, smaller: 2,
		calibers: [["1d6+1", "1/18–20"], ["1d8+1", "1/17–20"], ["1d10+1", "1/17–20"], ["1d12+2", "1/16–20"], ["1d12+4", "1/16–20"]]
	},
	tail: {
		action: "either", quality: "",
		calibers: [["1d6 subdual", "—/20"], ["1d8 subdual", "—/20"], ["1d10 subdual", "—/19–20"], ["1d12 subdual", "—/19–20"], ["2d6 subdual", "—/18–20"]]
	},
	// Only against a target 1 Size smaller.
	trample: {
		action: "kick", quality: "TKD", smaller: 1,
		calibers: [["1d6", "1/—"], ["1d8", "1/20"], ["1d10", "1/20"], ["2d6", "1/19–20"], ["2d8", "1/19–20"]]
	}
});

/**
 * A natural attack at a Caliber, as a weapon's columns (p451).
 * @param {string} attack A key of NATURAL_ATTACKS.
 * @param {number} caliber 1–5.
 * @returns {{damage: string, errorThreat: string, qualities: string, action: string}|null}
 */
export function naturalAttack(attack, caliber) {
	const row = NATURAL_ATTACKS[attack];
	const cell = row?.calibers[Math.min(5, Math.max(1, Math.trunc(caliber) || 1)) - 1];
	if (!cell) return null;
	return { damage: cell[0], errorThreat: cell[1], qualities: row.quality, action: row.action };
}
