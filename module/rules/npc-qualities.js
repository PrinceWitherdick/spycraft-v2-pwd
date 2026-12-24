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

import { stashFits } from "./detection.js";
import { SIZE_ORDER, parseErrorThreat } from "./gear-codes.js";
import { wholeNumber } from "./modifiers.js";
import { BASE_THREAT } from "./skills.js";
import { SHIFT_CHECKS } from "./disposition.js";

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
 * terrain, a natural attack, a seek target, another quality, or free text.
 */
export const QUALITY_CHOICES = Object.freeze(["damageType", "terrain", "naturalAttack", "seekTarget", "quality", "text"]);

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
	// Up to +60 ft. of increase (p449, M144): the race horse prints +50 ft. (p458), so the 60 ft. caps the rise, not Speed.
	fleet: { xp: 3, xpRule: "limited", limitedXp: 1, rank: "tenFeet", max: 6, choice: "text", page: 449 },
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
	// Takes 1 XP off the quality it's linked to, which its choice names (p450).
	removableQuality: { xp: -1, xpRule: "flat", only: ["notAnimal"], choice: "quality", page: 450 },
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
		// Of claw, kick, slam and talon, and of tail and tentacle slap, an NPC gains only 1 (Table 7.12's note, p451).
		if (key === "naturalAttack" && sharedRowAttacks(mine).length) warnings.push({ key: "sharedRow", data: { quality: key } });
	}
	if (VILLAIN_RANKS.filter((key) => keys.has(key)).length > 1) warnings.push({ key: "villainRanks" });
	return warnings;
}

/** An NPC is Medium and moves 30 ft. unless a quality changes it (p454). */
export const NPC_SIZE = "M";
export const NPC_SPEED = 30;

/**
 * Sluggish stops Speed at 10 ft., flight at 100 ft. (p449, p452). Fleet's "maximum 60 ft." is the most it adds (6
 * applications, its `max`), not a cap on Speed: the race horse's +50 ft. (p458) only fits that reading (M144).
 */
export const SPEED_LIMITS = Object.freeze({ min: 10, flight: 100 });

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
 * @property {number} foil             The foil's decision modifier, −5 to +5 (p449).
 * @property {string[]} terrains       Where camouflaged hides it (p448).
 * @property {string[]} traits         Every quality it has, for the rules that act in play (npcCheckEffects and the rest).
 */

/**
 * Whether a removable quality's choice names a quality (p450): its key, or
 * its name written out ("damage reduction").
 * @param {string} choice
 * @param {string} key
 * @returns {boolean}
 */
const namesQuality = (choice, key) => String(choice ?? "").replace(/[\s\-/]/g, "").toLowerCase() === key.toLowerCase();

/**
 * The entries that work now: a removable quality whose item is lost takes the
 * quality it names away until the item comes back (p450), and a quality a
 * drain took is gone until that level is recovered (p343). The XP reward still
 * counts every entry.
 * @param {{key: string, rank?: number, choice?: string, lost?: boolean, drained?: number}[]} entries
 * @returns {{key: string, rank?: number, choice?: string}[]}
 */
export function activeQualities(entries) {
	const kept = entries.filter((entry) => !(entry.drained > 0));
	const lost = kept.filter((entry) => entry.key === "removableQuality" && entry.lost).map((entry) => entry.choice);
	return kept.filter((entry) => !lost.some((choice) => namesQuality(choice, entry.key)));
}

/**
 * Whether a fleet or sluggish entry's movement mode is Speed's own: every mode, or on foot (p449, p452).
 * @param {string} choice
 * @returns {boolean}
 */
export const landMode = (choice) => {
	const value = String(choice ?? "").trim();
	return !value || /\b(foot|land|ground|walk\w*)\b/i.test(value);
};

/**
 * What an NPC's quality entries do to its numbers (p448–453). What they do
 * in play is worked out from `traits` by the functions below.
 * @param {{key: string, rank?: number, choice?: string}[]} entries
 * @param {object} [options]
 * @param {number} [options.threatLevel=1] The TL its statistics use, for fear saves.
 * @returns {QualityEffects}
 */
export function qualityEffects(entries, { threatLevel = 1 } = {}) {
	const ranks = (key) => entries.filter((entry) => entry.key === key).reduce((sum, entry) => sum + entryRank(entry), 0);
	// Fleet and sluggish move Speed unless limited to flying or swimming; "on foot" is Speed's own mode (p449, p452).
	const unlimited = (key) => entries.filter((entry) => entry.key === key && landMode(entry.choice))
		.reduce((sum, entry) => sum + entryRank(entry), 0);
	const has = (key) => entries.some((entry) => entry.key === key);
	const cap = (key) => Math.min(NPC_QUALITIES[key].max ?? Infinity, ranks(key));

	const sizeIndex = SIZE_ORDER.indexOf(NPC_SIZE) + ranks("hulking") - ranks("undersized");
	const size = SIZE_ORDER[Math.min(SIZE_ORDER.length - 1, Math.max(0, sizeIndex))];
	const speed = Math.max(SPEED_LIMITS.min,
		NPC_SPEED + SPEED_STEP * (Math.min(NPC_QUALITIES.fleet.max, unlimited("fleet")) - Math.min(NPC_QUALITIES.sluggish.max, unlimited("sluggish"))));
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
		unnerving: cap("unnerving"),
		foil: has("foil") ? entryRank(entries.find((entry) => entry.key === "foil")) : 0,
		terrains: [...new Set(entries.filter((entry) => entry.key === "camouflaged" && entry.choice).map((entry) => entry.choice))],
		traits: [...new Set(entries.map((entry) => entry.key))].sort()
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
 * A skill check aimed at a henchman or mastermind (p449–450): its threat range
 * narrows as an attack's does, never past 20, and activating its critical
 * success costs the extra dice.
 * @param {{threat: number, threatCost: number}} ranges The check's lowest threatening roll and activation price.
 * @param {{threat: number, criticalCost: number}|null|undefined} defense The target's VILLAIN_DEFENSES entry.
 * @returns {{threat: number, threatCost: number, cut: number, extraCost: number}} `cut` and `extraCost` are what the
 *   villain changed; both 0 against anyone else.
 */
export function villainCheck({ threat, threatCost = 1 }, defense) {
	const cut = Math.max(0, Math.min(defense?.threat ?? 0, BASE_THREAT - threat));
	const extraCost = Math.max(0, defense?.criticalCost ?? 0);
	return { threat: threat + cut, threatCost: threatCost + extraCost, cut, extraCost };
}

/* -------------------------------------------- */
/*  Qualities in play                            */
/* -------------------------------------------- */

/**
 * Stress an animal takes from these damage types is doubled (p447).
 */
export const ANIMAL_DOUBLED_STRESS = Object.freeze(["bang", "fire", "flash"]);

/**
 * @param {boolean} animal
 * @param {string} type The damage type behind the stress.
 * @param {number} amount
 * @returns {number} The stress an animal suffers from bang, fire or flash doubled (p447).
 */
export function animalStress(animal, type, amount) {
	return animal && ANIMAL_DOUBLED_STRESS.includes(type) ? amount * 2 : amount;
}

/**
 * Captivating, fearsome and horrific (p448–450): those who meet the NPC make
 * a Will save, DC 10 + the Threat Level.
 * - `per`: when a save is owed. Captivating: the first meeting each mission,
 *   plus once per opponent per scene when the NPC spends a full action on one
 *   within CQB Range. Fearsome: the first meeting each scene. Horrific: every
 *   meeting.
 * - `failure`: the condition a failed save brings.
 * - `success`: a made save costs a captivated character their next half
 *   action and makes them immune to this NPC's captivating for the mission;
 *   against fearsome or horrific it still deals stress.
 */
export const PRESENCE_QUALITIES = Object.freeze({
	captivating: { per: "mission", failure: "fixated", success: { halfAction: true, immune: true }, page: 448 },
	fearsome: { per: "scene", failure: "frightened", success: { stress: "1d4+1" }, page: 449 },
	horrific: { per: "encounter", failure: "terrified", success: { stress: "2d4+2" }, page: 450 }
});

/**
 * @typedef {object} PresenceRecord  A save made against an NPC's presence, kept on the NPC.
 * @property {string} actor     The character's actor id.
 * @property {string} quality   A key of PRESENCE_QUALITIES.
 * @property {"mission"|"scene"} scope What it counts toward: the End scene button clears "scene", a new mission both.
 * @property {boolean} [resisted=false] The save was made.
 */

/**
 * Whether a character owes a save against one of an NPC's presence qualities
 * now (p448–450).
 * @param {string} quality
 * @param {PresenceRecord[]} records The NPC's.
 * @param {string} actorId
 * @param {object} [options]
 * @param {boolean} [options.action=false] Captivating's full action at one opponent, once a scene each.
 * @returns {boolean}
 */
export function presenceDue(quality, records, actorId, { action = false } = {}) {
	const def = PRESENCE_QUALITIES[quality];
	if (!def) return false;
	const mine = (records ?? []).filter((record) => record.actor === actorId && record.quality === quality);
	if (quality === "captivating") {
		// A made save shields the character from this NPC's captivating for the rest of the mission.
		if (mine.some((record) => record.resisted)) return false;
		return !mine.some((record) => record.scope === (action ? "scene" : "mission"));
	}
	if (def.per === "encounter") return true;
	return !mine.length;
}

/**
 * The scope a presence save counts toward (PresenceRecord).
 * @param {string} quality
 * @param {boolean} [action=false]
 * @returns {"mission"|"scene"}
 */
export const presenceScope = (quality, action = false) => (quality === "captivating" && !action ? "mission" : "scene");

/**
 * Swarm (p453): damage multiplied by how many squares around the foe the
 * swarm fills, as [least squares, multiplier], most first. Fewer than 2
 * squares can't swarm.
 */
export const SWARM_MULTIPLIERS = Object.freeze([[8, 4], [6, 3], [4, 2], [2, 1]]);

/**
 * @param {number} squares Squares adjacent to the foe filled by the animals.
 * @returns {number} The swarm's damage multiplier, 0 if it can't swarm (p453).
 */
export function swarmMultiplier(squares) {
	return SWARM_MULTIPLIERS.find(([least]) => squares >= least)?.[1] ?? 0;
}

/**
 * What a trained animal's trainer may command as a free action (p448–453):
 * - `attack`: an attack on a target in sight; `subdue` turns all its damage
 *   to subdual; `disarm` makes a Disarm action (p358), an opposed attack
 *   check with the error range 2 wider.
 * - `diversion`: a Diversion (p358) with Acrobatics (Dex) in place of Bluff,
 *   the error range 1 wider.
 * - `guard`: it attacks anyone but its trainer who comes within 20 ft. of
 *   where it stands until redirected or asleep.
 * - `task`: carry, retrieve, rescue or seek, which the card describes.
 */
export const ANIMAL_COMMANDS = Object.freeze({
	attackOnCommand: "attack",
	subdueOnCommand: "subdue",
	disarmOnCommand: "disarm",
	entertainOnCommand: "diversion",
	guardOnCommand: "guard",
	carryOnCommand: "task",
	retrieveOnCommand: "task",
	rescue: "task",
	seekOnCommand: "task"
});

/**
 * The error range increases of commands that aren't attacks: Diversion's +1 (p358). A commanded Disarm is the Disarm
 * action, whose +2 comes with it (ACTIONS.disarm, module/rules/combat.js).
 */
export const COMMAND_ERROR = Object.freeze({ diversion: 1 });

/**
 * How many riders of a Size a mount carries (p450; M144): 2 one Size smaller, 4 two smaller, 8 three smaller, doubling
 * on; none of its own Size or bigger.
 * @param {string} mountSize A SIZE_ORDER letter.
 * @param {string} riderSize
 * @returns {number}
 */
export function mountCapacity(mountSize, riderSize) {
	const steps = SIZE_ORDER.indexOf(mountSize) - SIZE_ORDER.indexOf(riderSize);
	return SIZE_ORDER.includes(mountSize) && SIZE_ORDER.includes(riderSize) && steps >= 1 ? 2 ** steps : 0;
}

/**
 * Whether riders of these Sizes fit on a mount together (p450; M144): each takes its share of the mount's back, 1 of
 * the capacity for its Size, so riders of mixed Sizes share it (a Large horse carries 2 Medium riders, or 1 Medium and
 * 2 Small).
 * @param {string} mountSize
 * @param {string[]} riderSizes
 * @returns {boolean}
 */
export function mountHolds(mountSize, riderSizes) {
	let load = 0;
	for (const size of riderSizes) {
		const capacity = mountCapacity(mountSize, size);
		if (!capacity) return false;
		load += 1 / capacity;
	}
	return load <= 1 + 1e-9;
}

/** A trained animal carries or fetches items at least 2 Size categories smaller than itself (p448, p452). */
const ERRAND_STEPS = 2;

/**
 * The largest item a trained animal may carry or fetch (p448, p452; M144): its Size less 2 categories, or null when
 * that's smaller than any.
 * @param {string} animalSize
 * @returns {string|null}
 */
export function errandLimit(animalSize) {
	const index = SIZE_ORDER.indexOf(animalSize) - ERRAND_STEPS;
	return index >= 0 ? SIZE_ORDER[index] : null;
}

/**
 * Whether a trained animal may carry or fetch an item of a Size (p448, p452; M144): no larger than its Size less 2.
 * An item of no known Size is the GC's call, and allowed.
 * @param {string} animalSize
 * @param {string} itemSize "" when unknown.
 * @returns {boolean}
 */
export function errandFits(animalSize, itemSize) {
	if (!itemSize || !SIZE_ORDER.includes(itemSize)) return true;
	return stashFits(itemSize, animalSize, ERRAND_STEPS);
}

/** Guard on command's reach, in feet (p449). */
export const GUARD_RADIUS = 20;

/** Clumsy widens the error range by 2 in a round the NPC moves (p448). */
export const CLUMSY_ERROR = 2;

/**
 * Situational bonuses and penalties (p448–452): camouflaged's +4 with
 * Blend/Stealth and Sneak/Hide in its terrain; diurnal's and nocturnal's −4
 * with attacks and skill checks in the wrong light; improved hearing's +6
 * with Notice/Awareness and Search/Perception against surprise unless
 * deafened; improved scent's +6 with Survival/Tracking; seductive's +4 with
 * checks made to shift disposition (SHIFT_CHECKS, p452, p459; F-329) and in seductions.
 */
export const SITUATIONAL = Object.freeze({
	camouflage: { bonus: 4, checks: ["stealth", "hide"] },
	light: -4,
	hearing: { bonus: 6, checks: ["awareness", "perception"] },
	scent: { bonus: 6, checks: ["tracking"] },
	seductive: { bonus: 4, checks: SHIFT_CHECKS.map((key) => key.split(".")[1]), conflict: "seduction" }
});

/**
 * An animal with 2 or more 'trained' qualities narrows its Morale error
 * range by 1, and its Morale result cap rises by twice its rider's Cha
 * modifier, if positive (p447).
 */
export const TRAINED_MORALE = Object.freeze({ qualities: 2, error: -1, capPerCha: 2 });

/** Improved vision takes 2 off each range penalty on its attacks, unless blinded (p450). */
export const VISION_RANGE_RELIEF = 2;

/**
 * @typedef {object} NpcSituation  What's true as the NPC acts.
 * @property {boolean} [moved=false]      It has moved (a 5-ft. step or any move action) this round.
 * @property {boolean} [dark=false]       Night or darkness; otherwise day or bright light.
 * @property {boolean} [inTerrain=false]  It stands in a terrain it's camouflaged for.
 * @property {boolean} [surprise=false]   The check is made to find out who's surprised.
 * @property {boolean} [deafened=false]
 * @property {string|null} [conflict=null] The Dramatic Conflict the check belongs to.
 * @property {number} [trained=0]         An animal's 'trained' qualities.
 * @property {number} [riderChaMod=0]     Its rider's Cha modifier.
 */

/**
 * What an NPC's qualities do to one of its checks in the situation at hand
 * (p447–452), beyond the fixed bonuses of qualityEffects. Checks and attacks
 * both feel clumsy, diurnal and nocturnal.
 * @param {object} input
 * @param {Iterable<string>} input.traits   The NPC's quality keys.
 * @param {string|null} [input.check=null]  The check's key; null for an attack.
 * @param {boolean} [input.attack=false]
 * @param {NpcSituation} [input.situation={}]
 * @returns {{bonus: number, errorIncrease: number, capBonus: number}}
 */
export function npcCheckEffects({ traits, check = null, attack = false, situation = {} }) {
	const has = new Set(traits ?? []);
	let bonus = 0;
	let errorIncrease = 0;
	let capBonus = 0;
	if (has.has("clumsy") && situation.moved) errorIncrease += CLUMSY_ERROR;
	if ((has.has("diurnal") && situation.dark) || (has.has("nocturnal") && !situation.dark)) bonus += SITUATIONAL.light;
	if (attack) return { bonus, errorIncrease, capBonus };
	if (has.has("camouflaged") && situation.inTerrain && SITUATIONAL.camouflage.checks.includes(check)) bonus += SITUATIONAL.camouflage.bonus;
	if (has.has("improvedHearing") && situation.surprise && !situation.deafened && SITUATIONAL.hearing.checks.includes(check)) {
		bonus += SITUATIONAL.hearing.bonus;
	}
	if (has.has("improvedScent") && SITUATIONAL.scent.checks.includes(check)) bonus += SITUATIONAL.scent.bonus;
	if (has.has("seductive") && (SITUATIONAL.seductive.checks.includes(check) || situation.conflict === SITUATIONAL.seductive.conflict)) {
		bonus += SITUATIONAL.seductive.bonus;
	}
	if (check === "morale" && (situation.trained ?? 0) >= TRAINED_MORALE.qualities) {
		errorIncrease += TRAINED_MORALE.error;
		capBonus += TRAINED_MORALE.capPerCha * Math.max(0, situation.riderChaMod ?? 0);
	}
	return { bonus, errorIncrease, capBonus };
}

/**
 * The range penalty on an attack by an NPC with improved vision (p450).
 * @param {number} penalty The usual range penalty, 0 or less.
 * @param {object} [options]
 * @param {boolean} [options.improvedVision=false]
 * @param {boolean} [options.blinded=false]
 * @returns {number}
 */
export function visionRangePenalty(penalty, { improvedVision = false, blinded = false } = {}) {
	if (!improvedVision || blinded || penalty >= 0) return penalty;
	return Math.min(0, penalty + VISION_RANGE_RELIEF);
}

/** A horde's squad is twice the usual size (p450); a minion squad matches the team (p450). */
export const HORDE_MULTIPLIER = 2;

/**
 * @param {Iterable<string>} traits
 * @param {number} team Player characters in the team.
 * @returns {number|null} How many a minion squad holds (p450); null for anything but minions.
 */
export function squadSize(traits, team) {
	const has = new Set(traits ?? []);
	if (!has.has("minion")) return null;
	return Math.max(1, team) * (has.has("horde") ? HORDE_MULTIPLIER : 1);
}

/**
 * A construct's severe internal damage (p449): a critical injury result of
 * 51 or more costs 4 points of one random physical attribute for good.
 */
export const CONSTRUCT_INTERNAL_DAMAGE = Object.freeze({ result: 51, value: -4, from: ["str", "dex", "con"] });

/**
 * The attribute a construct's internal damage strikes.
 * @param {() => number} [random=Math.random]
 * @returns {string}
 */
export function internalDamageAttribute(random = Math.random) {
	const { from } = CONSTRUCT_INTERNAL_DAMAGE;
	return from[Math.min(from.length - 1, Math.floor(random() * from.length))];
}

/** Table 7.12's damage and error/threat columns by Caliber I–V, for the rows several attacks share (p451). */
const CLAW_CALIBERS = Object.freeze([["1d4", "—/20"], ["1d6", "—/20"], ["1d8", "—/19–20"], ["1d10", "—/19–20"], ["2d6", "—/18–20"]]);
const SLAP_CALIBERS = Object.freeze([["1d6 subdual", "—/20"], ["1d8 subdual", "—/20"], ["1d10 subdual", "—/19–20"], ["1d12 subdual", "—/19–20"], ["2d6 subdual", "—/18–20"]]);

/**
 * Table 7.12: Natural Attacks (p451), by attack and Caliber I–V.
 * - `action` is the table's Attack Type: "standardAttack" for an unarmed Standard Attack, "kick" for a Kick action,
 *   or "linked" for poison, which has no attack of its own. The two shared rows are split by their footnotes: claw
 *   and slam are Standard Attacks and kick and talon Kick actions; a tentacle slap is a Standard Attack and a tail
 *   slap a Kick action. `row` names the shared row, of which an NPC gains only one attack.
 * - `damage` is a roll formula with "subdual" where it deals subdual; `quality` is a weapon quality code.
 * - `grapple`: the damage is dealt only during a grapple, and the ranges are those of the Athletics checks made in
 *   a Grapple action.
 * - `smaller`: the target must be at least this many Sizes smaller.
 * - Poison is linked to another natural attack, or another unarmed Standard Attack, Kick or Grapple attack, which
 *   gains the injector quality to deliver a poison of the Caliber.
 */
export const NATURAL_ATTACKS = Object.freeze({
	bite: {
		action: "standardAttack", quality: "",
		calibers: [["1d6", "1–2/18–20"], ["1d8", "1–2/18–20"], ["1d10", "1–2/17–20"], ["2d6", "1–2/17–20"], ["2d8", "1–2/16–20"]]
	},
	claw: { action: "standardAttack", quality: "", row: "claw", calibers: CLAW_CALIBERS },
	kick: { action: "kick", quality: "", row: "claw", calibers: CLAW_CALIBERS },
	slam: { action: "standardAttack", quality: "", row: "claw", calibers: CLAW_CALIBERS },
	talon: { action: "kick", quality: "", row: "claw", calibers: CLAW_CALIBERS },
	gore: {
		action: "standardAttack", quality: "BLD",
		calibers: [["1d4", "1/19–20"], ["1d6", "1/19–20"], ["1d8", "1/18–20"], ["1d10", "1/18–20"], ["2d6", "1/17–20"]]
	},
	poison: {
		action: "linked", quality: "INJ",
		calibers: [["", "1/—"], ["", "1/—"], ["", "1/—"], ["", "1/—"], ["", "1/—"]]
	},
	squeeze: {
		action: "standardAttack", quality: "", grapple: true,
		calibers: [["1d6+1 subdual", "—/20"], ["1d8+1 subdual", "—/19–20"], ["1d10+1 subdual", "—/19–20"], ["1d12+2 subdual", "—/18–20"], ["1d12+4 subdual", "—/18–20"]]
	},
	sting: {
		action: "kick", quality: "INJ",
		calibers: [["1d2", "1/19–20"], ["1d2", "1/19–20"], ["1d3", "1/18–20"], ["1d4", "1/18–20"], ["1d6", "1/17–20"]]
	},
	swallow: {
		action: "standardAttack", quality: "", grapple: true, smaller: 2,
		calibers: [["1d6+1", "1/18–20"], ["1d8+1", "1/17–20"], ["1d10+1", "1/17–20"], ["1d12+2", "1/16–20"], ["1d12+4", "1/16–20"]]
	},
	// A tail slap. The key is the one the row went by before it was split.
	tail: { action: "kick", quality: "", row: "tail", calibers: SLAP_CALIBERS },
	tentacle: { action: "standardAttack", quality: "", row: "tail", calibers: SLAP_CALIBERS },
	trample: {
		action: "kick", quality: "TKD", smaller: 1,
		calibers: [["1d6", "1/—"], ["1d8", "1/20"], ["1d10", "1/20"], ["2d6", "1/19–20"], ["2d8", "1/19–20"]]
	}
});

/**
 * The flag on a weapon made for a natural attack, naming which it is (a key of NATURAL_ATTACKS): the attack roll reads
 * its attack type, its grapple and its target's Size from it (module/actions/attack/roll.js).
 */
export const NATURAL_KIND_FLAG = "naturalKind";

/** The flag on a weapon a natural poison is linked to: the poison's Caliber (p451). */
export const NATURAL_POISON_FLAG = "naturalPoison";

/**
 * @typedef {object} NaturalAttack
 * @property {string} damage
 * @property {string} errorThreat
 * @property {string} qualities
 * @property {"standardAttack"|"kick"|"linked"} action The table's Attack Type.
 * @property {boolean} grapple Its damage is dealt only in a grapple.
 * @property {number} smaller How many Sizes smaller its target must be, or 0.
 */

/**
 * A natural attack at a Caliber, as a weapon's columns (p451).
 * @param {string} attack A key of NATURAL_ATTACKS.
 * @param {number} caliber 1–5.
 * @returns {NaturalAttack|null}
 */
export function naturalAttack(attack, caliber) {
	const row = Object.hasOwn(NATURAL_ATTACKS, attack) ? NATURAL_ATTACKS[attack] : null;
	const cell = row?.calibers[wholeNumber(caliber, { min: 1, max: 5 }) - 1];
	if (!cell) return null;
	return { damage: cell[0], errorThreat: cell[1], qualities: row.quality, action: row.action, grapple: Boolean(row.grapple), smaller: row.smaller ?? 0 };
}

/** The attack actions a natural attack's Attack Type sorts out (p451, p450): the rest aren't its business. */
const NATURAL_ACTIONS = Object.freeze({
	standardAttack: Object.freeze(["standardAttack", "finalAttack"]),
	kick: Object.freeze(["kick"])
});

/**
 * Whether a natural attack may be made with an attack action (p450–451). Every natural attack is an unarmed Standard
 * Attack or a Kick action, as Table 7.12 says, so one never stands in for the other, nor is either a Pummel. One
 * that deals its damage only in a grapple is made with the Grapple action alone. A Grapple, a Disarm or a Coup de
 * Grace is left to its own rules.
 * @param {string} attack A key of NATURAL_ATTACKS.
 * @param {string} action A key of ACTIONS (module/rules/combat.js).
 * @returns {boolean}
 */
export function naturalAttackAllows(attack, action) {
	const row = Object.hasOwn(NATURAL_ATTACKS, attack) ? NATURAL_ATTACKS[attack] : null;
	if (!row) return true;
	if (row.grapple) return action === "grapple";
	const sorted = Object.values(NATURAL_ACTIONS).flat();
	if (!sorted.includes(action) && action !== "pummel") return true;
	return (NATURAL_ACTIONS[row.action] ?? []).includes(action);
}

/**
 * Whether a natural attack's target is small enough (p451): a trample's is at least 1 Size smaller than the
 * attacker, and a swallow's at least 2.
 * @param {string} attack A key of NATURAL_ATTACKS.
 * @param {number} sizesAbove How many Sizes bigger the target is than the attacker (negative when smaller), as
 *   module/rules/grapple.js sizeSteps counts.
 * @returns {{allowed: boolean, smaller: number}} `smaller`: the Sizes smaller the attack asks.
 */
export function naturalAttackSize(attack, sizesAbove) {
	const smaller = (Object.hasOwn(NATURAL_ATTACKS, attack) ? NATURAL_ATTACKS[attack].smaller : 0) ?? 0;
	return { allowed: !smaller || -Math.trunc(Number(sizesAbove) || 0) >= smaller, smaller };
}

/**
 * The error and threat ranges of the Athletics checks made in a Grapple action with a squeeze or a swallow (p451):
 * the attack's own columns, in place of a skill check's.
 * @param {string} attack A key of NATURAL_ATTACKS.
 * @param {number} caliber 1–5.
 * @returns {{error: number, threat: number}|null} `error`: the highest roll that's an error (0 for none); `threat`:
 *   the lowest that threatens. Null for an attack that isn't made only in a grapple.
 */
export function naturalGrappleRanges(attack, caliber) {
	const made = naturalAttack(attack, caliber);
	if (!made?.grapple) return null;
	const { error, threat } = parseErrorThreat(made.errorThreat);
	return { error: error ?? 0, threat: threat ?? NO_NATURAL_THREAT };
}

/** A threat range no d20 reaches, for a column printed with a dash. */
const NO_NATURAL_THREAT = 21;

/**
 * The qualities of an attack a natural poison is linked to (p451): the attack gains the injector quality.
 * @param {string} qualities The attack's printed qualities, e.g. "BLD".
 * @returns {string}
 */
export function poisonLinked(qualities) {
	const codes = String(qualities ?? "").split(",").map((code) => code.trim()).filter((code) => code && code !== "—" && code !== "-");
	const injector = NATURAL_ATTACKS.poison.quality;
	return (codes.some((code) => code.split(/\s|\(/)[0] === injector) ? codes : [...codes, injector]).join(", ");
}

/**
 * The natural attacks an NPC has taken from one shared row of Table 7.12 (p451): of claw, kick, slam and talon, and
 * of tail and tentacle slap, it gains only 1.
 * @param {{key: string, choice?: string}[]} entries Its quality entries.
 * @returns {string[][]} Each row's attacks, where it has more than 1 of them.
 */
export function sharedRowAttacks(entries) {
	const rows = new Map();
	for (const entry of entries ?? []) {
		if (entry.key !== "naturalAttack" || !Object.hasOwn(NATURAL_ATTACKS, entry.choice ?? "")) continue;
		const { row } = NATURAL_ATTACKS[entry.choice];
		if (row) rows.set(row, [...(rows.get(row) ?? []), entry.choice]);
	}
	return [...rows.values()].filter((attacks) => attacks.length > 1);
}

/**
 * Whether a character can open a door (p450): anyone but an animal, and an animal trained with open doors.
 * @param {{category?: string, traits?: string[]}} system The character's data.
 * @returns {boolean}
 */
export function canOpenDoors(system) {
	return system?.category !== "animal" || (system.traits ?? []).includes("openDoors");
}

/* -------------------------------------------- */
/*  Burrow, extended training, augmented and     */
/*  alternate identity (M43)                     */
/* -------------------------------------------- */

/**
 * Burrow (p448): the animal tunnels through a substance whose Damage save bonus for a 1-in. thickness is no more
 * than half its Strength score (rounded up). It takes no Run actions while burrowing, and through a substance of +6
 * or less, nothing without the quality can follow it, as the substance fills in behind it.
 */
export const BURROW = Object.freeze({ sealedUpTo: 6 });

/**
 * What a burrowing animal can tunnel through (p448).
 * @param {number} strength Its Strength score.
 * @returns {{through: number, sealedUpTo: number}} The highest 1-in. Damage save bonus it tunnels through, and the
 *   highest that seals behind it.
 */
export function burrowing(strength) {
	return { through: Math.ceil(Math.max(0, Math.trunc(strength) || 0) / 2), sealedUpTo: BURROW.sealedUpTo };
}

/**
 * Whether a burrowing animal gets through a substance, and whether anyone can follow it (p448).
 * @param {number} strength Its Strength score.
 * @param {number} saveBonus The substance's Damage save bonus for a 1-in. thickness.
 * @returns {{passes: boolean, sealed: boolean}}
 */
export function burrowThrough(strength, saveBonus) {
	const { through, sealedUpTo } = burrowing(strength);
	const bonus = Math.trunc(Number(saveBonus) || 0);
	const passes = bonus <= through;
	return { passes, sealed: passes && bonus <= sealedUpTo };
}

/** Words for the weapon proficiencies (p30) that extended training's choices may use. */
const PROFICIENCY_WORDS = Object.freeze({
	blunt: "blunt", edged: "edged", exoticBlunt: "exoticBlunt", exoticEdged: "exoticEdged", exoticHurled: "exoticHurled",
	explosive: "explosives", explosives: "explosives", guided: "guided", handgun: "handgun", handguns: "handgun",
	hurled: "hurled", indirect: "indirectFire", indirectFire: "indirectFire", rifle: "rifle", rifles: "rifle",
	shotgun: "shotgun", shotguns: "shotgun", smg: "submachineGun", smgs: "submachineGun", submachineGun: "submachineGun",
	submachineGuns: "submachineGun", tactical: "tactical", unarmed: "unarmed", vehicleWeapon: "vehicleWeapon",
	vehicleWeapons: "vehicleWeapon"
});

/**
 * What extended training gives (p449): each application 1 weapon proficiency and 1 Drive focus. The entries' choices
 * name them together, "Hurled, Rotor-Wing Air Vehicles" (p455); a name that's a proficiency is one, and anything else
 * is a Drive focus.
 * @param {{key: string, choice?: string}[]} entries
 * @returns {{proficiencies: string[], focuses: string[]}}
 */
export function extendedTraining(entries) {
	const proficiencies = new Set();
	const focuses = new Set();
	for (const entry of entries ?? []) {
		if (entry.key !== "extendedTraining") continue;
		const parts = trainingParts(entry.choice);
		for (const key of parts.proficiencies) proficiencies.add(key);
		for (const focus of parts.focuses) focuses.add(focus);
	}
	return { proficiencies: [...proficiencies], focuses: [...focuses] };
}

/**
 * One extended training choice's names, sorted (p449): a name that's a weapon proficiency is one, anything else a
 * Drive focus.
 * @param {string} choice "Hurled, Rotor-Wing Air Vehicles".
 * @returns {{proficiencies: string[], focuses: string[]}}
 */
function trainingParts(choice) {
	const proficiencies = [];
	const focuses = [];
	for (const part of String(choice ?? "").split(/[,;/]/).map((word) => word.trim()).filter(Boolean)) {
		const words = part.toLowerCase().replace(/[’']/g, "").split(/[^a-z0-9]+/).filter(Boolean);
		const key = words.map((word, index) => (index ? word[0].toUpperCase() + word.slice(1) : word)).join("");
		if (PROFICIENCY_WORDS[key]) proficiencies.push(PROFICIENCY_WORDS[key]);
		else focuses.push(part);
	}
	return { proficiencies, focuses };
}

/**
 * How many times extended training is applied for the names it lists (p449; M144): each application gives 1 weapon
 * proficiency and 1 Drive focus, so the rank is the larger count, at least 1. "Hurled, Rotor-Wing Air Vehicles" is 1;
 * "Explosives, Hurled, Motor-Powered Water Vehicles, Rotor-Wing Air Vehicles" is 2 (p455).
 * @param {string} choice
 * @returns {number}
 */
export function extendedTrainingRank(choice) {
	const { proficiencies, focuses } = trainingParts(choice);
	return Math.max(1, proficiencies.length, focuses.length);
}

/**
 * The items an augmented NPC or animal has fitted (p448), as its entries' choices name them. Each is one it's
 * always proficient with, readies as a free action, and can't be disarmed of.
 * @param {{key: string, choice?: string}[]} entries
 * @returns {string[]}
 */
export function augmentedNames(entries) {
	return (entries ?? []).filter((entry) => entry.key === "augmented").map((entry) => String(entry.choice ?? "").trim()).filter(Boolean);
}

/**
 * Whether an item is one an augmented NPC has fitted (p448): it's marked as fitted, or an augmented entry names it.
 * @param {{key: string, choice?: string}[]} entries The NPC's qualities.
 * @param {{name: string, fitted?: boolean}} item
 * @returns {boolean}
 */
export function isAugmentedItem(entries, item) {
	if (!(entries ?? []).some((entry) => entry.key === "augmented")) return false;
	if (item?.fitted) return true;
	const name = String(item?.name ?? "").trim().toLowerCase();
	return Boolean(name) && augmentedNames(entries).some((choice) => name.includes(choice.toLowerCase()));
}

/**
 * Alternate identity or form (p448): while the NPC is in it, every skill check made to see its true identity or form
 * has its DC raised by 10, and changing between them takes 2 full rounds.
 */
export const ALTERNATE_IDENTITY = Object.freeze({ dc: 10, swapRounds: 2 });
