/**
 * Injury and death (p333–342): damage types, damage reduction and
 * resistance, vitality and wounds, the Table of Ouch, Damage saves for
 * standard NPCs and items, and the stress and subdual thresholds. Pure
 * functions with no Foundry dependency. Page numbers are PDF page indexes
 * (printed page + 2).
 */

import { SIZE_ORDER, hasQuality } from "./gear-codes.js";

/**
 * The damage types (p335–342), by key. What each one does:
 * - `track`: where it goes. "health" is vitality and wounds (or a Damage save);
 *   "subdual" and "stress" build up against Con and Wis thresholds; "save"
 *   types (bang, flash) become a Fortitude save DC; "exposure" is a contagion.
 * - `apCharacters`: armor-piercing against characters: "all", or "damage" for
 *   AP equal to the unmodified damage. Against anything else only "damage" holds.
 * - `stress`: stress a special character suffers per point of vitality or
 *   wounds lost, rounded `round`; standard characters take it with each Damage save.
 * - `boost`: action dice may boost it. Only plain lethal damage allows it.
 * - `convert`: may be switched with subdual by unarmed, melee and hurled attacks (p347).
 * - `charactersOnly`: objects and vehicles ignore it.
 * - `tapers`: blast damage by nature (p343).
 */
export const DAMAGE_KINDS = Object.freeze({
	lethal: { track: "health", boost: true, convert: true },
	acid: { track: "health", stress: 0.5, round: "down" },
	bang: { track: "save", apCharacters: "all", tapers: true, charactersOnly: true },
	cold: { track: "subdual", apCharacters: "all" },
	collision: { track: "health", stress: 0.25, round: "down" },
	contagion: { track: "exposure", charactersOnly: true },
	electric: { track: "subdual", apCharacters: "damage", apObjects: "damage", stress: 0.25, round: "down" },
	explosive: { track: "health", tapers: true, stress: 0.25, round: "down" },
	falling: { track: "health" },
	fire: { track: "health", stress: 1, round: "down" },
	flash: { track: "save", apCharacters: "all", tapers: true, charactersOnly: true },
	heat: { track: "subdual", apCharacters: "all" },
	laser: { track: "health", apCharacters: "damage", apObjects: "damage", stress: 0.25, round: "down" },
	sneakAttack: { track: "health", charactersOnly: true },
	stress: { track: "stress", apCharacters: "all", charactersOnly: true },
	subdual: { track: "subdual", convert: true, charactersOnly: true },
	vacuum: { track: "health", apCharacters: "all", stress: 0.5, round: "up" }
});

/** Words the weapon tables use for damage types, and the key each means. */
const TYPE_WORDS = Object.freeze({
	lethal: "lethal", acid: "acid", bang: "bang", cold: "cold", collision: "collision", contagion: "contagion",
	electric: "electric", electrical: "electric", explosive: "explosive", falling: "falling", fire: "fire",
	flash: "flash", heat: "heat", laser: "laser", stress: "stress", subdual: "subdual", vacuum: "vacuum"
});

/**
 * @typedef {object} DamageSpec
 * @property {string} formula    Dice and bonus as a roll formula, e.g. "2d12 + 2"; "" when the entry has none
 *   ("special", "as arrow").
 * @property {string[]} types    Keys of DAMAGE_KINDS; several when one attack deals more than one (flash & bang).
 * @property {number|null} ap    Armor-piercing from the entry, e.g. 10 for "(AP 10)".
 * @property {boolean} modifier  The entry changes a weapon's damage rather than setting it (ammunition, "+1d4–1").
 * @property {number|null} min   A floor the entry sets, e.g. "(min. 0)".
 */

/**
 * A damage entry as the weapon and ammunition tables print it (p225):
 * "2d12+2 (AP 10)", "1d4 subdual", "3d10 fire (AP 24)", "4d8 (flash & bang)",
 * "1 + 1d6 subdual", "+1d4–1 (min. 0)".
 * @param {string} text
 * @returns {DamageSpec}
 */
export function parseDamage(text) {
	const value = String(text ?? "").replace(/[–−]/g, "-").replace(/\s+/g, " ").trim().toLowerCase();
	const ap = value.match(/\bap\s*\(?\s*(\d+)/)?.[1];
	const min = value.match(/\bmin\.?\s*(-?\d+)/)?.[1];
	const withoutNotes = value.replace(/\([^)]*\)/g, " ");
	const formula = withoutNotes.match(/^[+-]?\s*\d[\dd+\-\s]*/)?.[0].trim() ?? "";
	const types = [...new Set([...value.matchAll(/[a-z]+/g)].map(([word]) => TYPE_WORDS[word]).filter(Boolean))];
	return {
		formula: formula.replace(/\s*([+-])\s*/g, " $1 ").replace(/^ ?([+-]) /, "$1").trim(),
		types: types.length ? types : ["lethal"],
		ap: ap === undefined ? null : Number(ap),
		modifier: /^[+-]/.test(value),
		min: min === undefined ? null : Number(min)
	};
}

/**
 * A damage formula with each die changed by an amount, never below 1 a die
 * (Double Jab's 2 less per die rolled, p186): "2d6 + 3" by −2 is
 * "max(2, 2d6 - 4) + 3".
 * @param {string} formula
 * @param {number} change Per die.
 * @returns {string}
 */
export function perDieDamage(formula, change) {
	if (!change) return formula;
	return String(formula).replace(/(\d+)d(\d+)/g, (term, count) => {
		const total = Number(count) * change;
		return `max(${count}, ${term} ${total < 0 ? "-" : "+"} ${Math.abs(total)})`;
	});
}

/**
 * A damage formula with every die at its highest face (Cheap Shot's unactivated threat, p68): "2d6 + 3" is "12 + 3".
 * @param {string} formula
 * @returns {string}
 */
export function maximizeDice(formula) {
	return String(formula).replace(/(\d*)d(\d+)/g, (_, count, faces) => String((Number(count) || 1) * Number(faces)));
}

/**
 * The DR an attack meets from worn armor: the number before the slash
 * against hurled, melee and unarmed attacks (grenades aside), after it
 * against everything else (Table 4.13 note, p235).
 * @param {{melee: number, ranged: number}} dr
 * @param {"melee"|"ranged"} against
 * @returns {number}
 */
export function armorDrAgainst(dr, against) {
	return Math.max(0, (against === "melee" ? dr?.melee : dr?.ranged) ?? 0);
}

/**
 * @typedef {object} Reduction
 * @property {number} amount   What gets through.
 * @property {number} reduced  What DR stopped.
 * @property {number} resisted What resistance stopped.
 * @property {number} bruise   Subdual damage from DR taking the damage to 0 (p332).
 * @property {boolean} negated Nothing got through, so the damage's special effects don't happen (p332, p333).
 */

/**
 * Damage reduction, then resistance (p332–333).
 * - DR stops damage of every type; armor-piercing lowers it for this hit only.
 * - Against subdual damage DR counts double (p339).
 * - Resistance stops only its own type, never plain lethal, after DR. A
 *   resistance of "all" means immunity.
 * - When DR takes a character's damage to 0 they still take 1 subdual (bruising).
 * @param {object} input
 * @param {number} input.amount
 * @param {string} [input.type="lethal"]      A key of DAMAGE_KINDS.
 * @param {number|"all"|null} [input.ap=0]    The attack's armor-piercing.
 * @param {number} [input.dr=0]
 * @param {number|"all"} [input.resistance=0] Resistance to this type.
 * @param {boolean} [input.character=true]    False for objects and vehicles.
 * @returns {Reduction}
 */
export function reduceDamage({ amount, type = "lethal", ap = 0, dr = 0, resistance = 0, character = true }) {
	const kind = DAMAGE_KINDS[type] ?? DAMAGE_KINDS.lethal;
	const start = Math.max(0, Math.trunc(amount));
	if (!start) return { amount: 0, reduced: 0, resisted: 0, bruise: 0, negated: true };

	const inherent = character ? kind.apCharacters : kind.apObjects;
	let piercing = ap === "all" ? Infinity : Math.max(0, ap ?? 0);
	if (inherent === "all") piercing = Infinity;
	else if (inherent === "damage") piercing = Math.max(piercing, start);
	let effective = Math.max(0, dr - piercing);
	if (character && kind.track === "subdual") effective *= 2;
	const afterDr = Math.max(0, start - effective);

	const resists = type !== "lethal" ? resistance : 0;
	const resisted = resists === "all" ? afterDr : Math.min(afterDr, Math.max(0, resists ?? 0));
	const final = afterDr - resisted;
	return {
		amount: final,
		reduced: start - afterDr,
		resisted,
		bruise: character && effective > 0 && afterDr === 0 ? 1 : 0,
		negated: final === 0
	};
}

/**
 * Stress a character suffers alongside damage of some types (p335–342): a
 * share of the vitality and wounds lost, or for a standard character of the
 * damage behind each Damage save.
 * @param {string} type
 * @param {number} lost
 * @returns {number}
 */
export function stressFromDamage(type, lost) {
	const kind = DAMAGE_KINDS[type];
	if (!kind?.stress || lost <= 0) return 0;
	const share = lost * kind.stress;
	return kind.round === "up" ? Math.ceil(share) : Math.floor(share);
}

/** Explosive damage costs every character it reaches 1d4 stress on top (p338); bang and flash cost 1d4 when they stun or blind (p336, p340). */
export const BLAST_STRESS = "1d4";

/** A sneak attack costs its target 1 stress (p341). */
export const SNEAK_ATTACK_STRESS = 1;

/**
 * The sneak attack damage a character still takes after their own resistance to it (p174, p187, p190): none while an
 * immunity holds (Armor Supremacy's, armored), half rounded up (Dirty Fighting Basics), then less a resistance
 * (Vital Points Basics' 6).
 * @param {number} sneak The hit's sneak attack damage.
 * @param {{sneakImmune?: boolean, sneakHalved?: boolean, sneakResistance?: number}|null|undefined} effects The target's.
 * @returns {number}
 */
export function sneakTaken(sneak, effects) {
	const amount = Math.max(0, Math.trunc(Number(sneak)) || 0);
	if (!amount || effects?.sneakImmune) return 0;
	const halved = effects?.sneakHalved ? Math.ceil(amount / 2) : amount;
	return Math.max(0, halved - Math.max(0, Number(effects?.sneakResistance) || 0));
}

/* -------------------------------------------- */
/*  Special characters                           */
/* -------------------------------------------- */

/** Wound thresholds (p333, p342): unconscious at 0, dying below, dead at −10, destroyed at −25. */
export const WOUND_THRESHOLDS = Object.freeze({ unconscious: 0, dying: -1, dead: -10, destroyed: -25 });

/** A single hit of this much calls for a Fortitude save against a critical injury; the second also drops wounds to −9 (p333). */
export const MASSIVE_DAMAGE = Object.freeze({ injury: 25, severe: 50, severeWounds: -9 });

/**
 * Where a special character's damage goes (p333): vitality for a standard
 * hit and wounds for a critical one, and once vitality is gone the rest of
 * the hit goes to wounds. The book says only that damage goes to wounds when
 * there's no vitality left, but the Explorer's Lifeline (p35), which lets a
 * hit that would take vitality below 0 stop at 0 with "all excess damage
 * ignored", only does something if the excess carries over.
 * @param {object} input
 * @param {number} input.vitality Current vitality.
 * @param {number} input.wounds   Current wounds.
 * @param {number} input.amount   Damage after DR and resistance.
 * @param {boolean} [input.toWounds=false] A critical hit, or anything else that goes straight to wounds.
 * @returns {{vitality: number, wounds: number, lostVitality: number, lostWounds: number}}
 */
export function applyToHealth({ vitality, wounds, amount, toWounds = false }) {
	const damage = Math.max(0, amount);
	if (toWounds || vitality <= 0) return { vitality, wounds: wounds - damage, lostVitality: 0, lostWounds: damage };
	const lost = Math.min(vitality, damage);
	const rest = damage - lost;
	return { vitality: vitality - lost, wounds: wounds - rest, lostVitality: lost, lostWounds: rest };
}

/**
 * The damage a health track's typed current value comes to (p333): vitality can't go below 0, so a vitality typed
 * below it is the damage past it, which goes to wounds; wounds may go below 0. Neither goes above its maximum.
 * @param {"vitality"|"wounds"} track
 * @param {number} value The value typed.
 * @param {object} input
 * @param {number} input.max The track's maximum.
 * @param {number|null} [input.woundsDamage] The wounds taken now, for vitality typed below 0; null when there are
 *   no wounds to take it.
 * @returns {{vitality?: number, wounds?: number}} The damage to store, by track.
 */
export function typedHealth(track, value, { max, woundsDamage = null }) {
	const typed = Math.trunc(value);
	if (track === "vitality" && typed < 0 && woundsDamage !== null) return { vitality: max, wounds: woundsDamage - typed };
	const damage = Math.max(0, max - typed);
	return { [track]: track === "vitality" ? Math.min(max, damage) : damage };
}

/**
 * The health tracks a sheet's submit really changes: those typed as a whole number other than what they hold now. A
 * sheet sends both fields whenever either changes, so a track left as it stands is passed over, or it would write back
 * the wounds a vitality typed below 0 has just spilt into (typedHealth; p333, F-021).
 * @param {{vitality?: unknown, wounds?: unknown}} typed The values typed, by track.
 * @param {{vitality?: {value: number}, wounds?: {value: number}}} current The tracks as they stand.
 * @returns {("vitality"|"wounds")[]} Vitality first.
 */
export function changedHealthTracks(typed, current) {
	return ["vitality", "wounds"].filter((track) => Number.isFinite(typed?.[track]) && current?.[track]
		&& Math.trunc(typed[track]) !== current[track].value);
}

/**
 * Table 5.13's Wounds column (p351): what a special character's Size multiplies their wounds by, a Medium character's
 * being their Constitution score. Each is `[numerator, denominator]`, so the fractions round exactly.
 */
export const WOUND_SIZE_FRACTIONS = Object.freeze({
	N: [1, 8], F: [1, 4], D: [1, 3], T: [1, 2], S: [2, 3], M: [1, 1], L: [3, 2], H: [2, 1], G: [3, 1], C: [4, 1], E: [5, 1], V: [6, 1]
});

/**
 * A figure scaled by a Size's fraction of Table 5.13's Wounds column (p351). The Small and smaller rows round up (the
 * table's first note) and Large's 1.5 rounds down (its second); the bigger rows are whole.
 * @param {number} value
 * @param {string} [size="M"] A SIZES letter; anything else counts as Medium.
 * @returns {number}
 */
function scaledBySize(value, size = "M") {
	const [numerator, denominator] = WOUND_SIZE_FRACTIONS[size] ?? WOUND_SIZE_FRACTIONS.M;
	const scaled = (value * numerator) / denominator;
	return numerator < denominator ? Math.ceil(scaled) : Math.floor(scaled);
}

/**
 * A special character's wounds for their Size (Table 5.13, p351; "Wounds", p349): the figure a Medium character has
 * (their Constitution score), times the Size's fraction. A standard character's Damage save is unaffected by Size.
 * @param {number} base The wounds a Medium character would have.
 * @param {string} [size="M"] A SIZES letter.
 * @returns {number}
 */
export function sizedWounds(base, size = "M") {
	return scaledBySize(Math.trunc(Number(base) || 0), size);
}

/**
 * The negative wounds at which a character of some Size dies: −10, scaled
 * down for Small and smaller characters as their wounds are (Table 5.13
 * note, p351: a Small character dies at −7). The note covers only the rows
 * it marks, so a Large or bigger character still dies at −10.
 * @param {string} [size="M"] A SIZES letter.
 * @returns {number}
 */
export function deathThreshold(size = "M") {
	const [numerator, denominator] = WOUND_SIZE_FRACTIONS[size] ?? WOUND_SIZE_FRACTIONS.M;
	return numerator < denominator ? -scaledBySize(-WOUND_THRESHOLDS.dead, size) : WOUND_THRESHOLDS.dead;
}

/**
 * The conditions a special character's vitality and wounds put them in
 * (p333): fatigued once vitality is gone or wounds are down, unconscious at
 * 0 wounds, dying below that, dead at −10 and destroyed at −25.
 * @param {object} input
 * @param {number} input.vitality
 * @param {number} input.wounds
 * @param {number} input.woundsMax
 * @param {string} [input.size="M"]
 * @returns {string[]} Condition ids, worst last.
 */
export function healthConditions({ vitality, wounds, woundsMax, size = "M" }) {
	const conditions = [];
	if (vitality <= 0 || wounds < woundsMax) conditions.push("fatigued");
	if (wounds <= WOUND_THRESHOLDS.destroyed) conditions.push("destroyed");
	else if (wounds <= deathThreshold(size)) conditions.push("dead");
	else if (wounds <= WOUND_THRESHOLDS.dying) conditions.push("dying");
	else if (wounds <= WOUND_THRESHOLDS.unconscious) conditions.push("unconscious");
	return conditions;
}

/**
 * Whether a dying character's wounds have come back out of the dying band (p343: dying is −1 to −9 wounds), so the
 * dying condition ends as stabilizing ends it: at 0 wounds or more, by any healing. They stay unconscious, which only
 * sleep ends (p344); the fatigue lost wounds bring stays too (p343).
 * @param {number} wounds The wounds they have now.
 * @param {Iterable<string>} held The statuses they hold.
 * @returns {boolean}
 */
export function dyingHealedOut(wounds, held) {
	return new Set(held).has("dying") && Number.isFinite(wounds) && wounds > WOUND_THRESHOLDS.dying;
}

/**
 * Of the conditions wounds bring (healthConditions', or Death Ride's in their place), those a character takes: not a
 * fatigue they already hold (fatigued or exhausted), and not unconscious with Must Complete the Mission (p69). Every
 * place that applies them goes through here.
 * @param {string[]} conditions
 * @param {object} [options]
 * @param {Iterable<string>} [options.held] The statuses the character holds.
 * @param {boolean} [options.consciousAtZero=false] Must Complete the Mission's effect.
 * @returns {string[]}
 */
export function woundConditions(conditions, { held = [], consciousAtZero = false } = {}) {
	const have = new Set(held);
	return conditions.filter((id) => !(id === "fatigued" && (have.has("fatigued") || have.has("exhausted")))
		&& !(id === "unconscious" && consciousAtZero));
}

/**
 * The Fortitude save a single big hit calls for (p333): 25–49 damage risks a
 * critical injury, 50 or more also drops wounds to −9 on a failure. The DC is
 * half the damage suffered. The keen quality raises the damage that decides
 * whether the save is needed, and the injury's severity, but not the DC (p303).
 * @param {number} amount   Damage suffered, after DR.
 * @param {number} [keen=0]
 * @param {{injury: number, severe: number}} [thresholds] Where bulletproof and gritty move the two (p408–409).
 * @returns {{dc: number, severe: boolean, injury: number}|null} `injury` is what the Table of Ouch roll adds.
 */
export function massiveDamageSave(amount, keen = 0, thresholds = MASSIVE_DAMAGE) {
	const counted = amount + Math.max(0, keen);
	if (amount <= 0 || counted < thresholds.injury) return null;
	return { dc: Math.floor(amount / 2), severe: counted >= thresholds.severe, injury: counted };
}

/**
 * Table 5.5: The Table of Ouch (p334), by the top of each result band. Each
 * row names the injury, the Medicine/Surgery DC that shortens it, its
 * healing time in missions (a formula; "scene" heals at the scene's end),
 * and the condition or attribute loss it brings. A broken or maimed limb costs the use of an arm, or 20 ft. of Speed for
 * a leg, the GC picking which (injurySpeed and handsFor). Results above 70 use the last row.
 */
export const TABLE_OF_OUCH = Object.freeze([
	{ max: 35, key: "bleeding", surgery: 20, heal: "scene", condition: "bleeding", stress: "1d8" },
	{ max: 40, key: "brokenLimb", surgery: 20, heal: "1d4", limb: true },
	{ max: 45, key: "internalRupture", surgery: 25, heal: "1d4", attribute: { from: ["str", "dex", "con"], value: -2 } },
	{ max: 50, key: "maimedLimb", surgery: 30, heal: "1d6", limb: true },
	{ max: 55, key: "brainDamage", surgery: 35, heal: "1d4", attribute: { from: ["int", "wis", "cha"], value: -2 } },
	{ max: 60, key: "systemTrauma", surgery: 40, heal: "1d4", condition: "sickened" },
	{ max: 65, key: "nerveDamage", surgery: 45, heal: "1d3", condition: "nauseated" },
	{ max: Infinity, key: "spinalInjury", surgery: 50, heal: "1", condition: "paralyzed" }
]);

/**
 * The permanent attribute damage healed critical injuries leave behind (Table 5.5, p334; Q9, M147): an internal
 * rupture's or brain damage's −2 is permanent, so it outlasts the injury's healing time as permanent damage (p19),
 * which only Surgery heals (p144).
 * @param {{key: string, attribute?: string}[]} injuries The injuries healed.
 * @returns {Record<string, number>} Points of permanent damage, by attribute.
 */
export function lastingInjuryDamage(injuries) {
	const damage = {};
	for (const injury of injuries ?? []) {
		const rule = TABLE_OF_OUCH.find((row) => row.key === injury?.key)?.attribute;
		if (!rule || !rule.from.includes(injury.attribute)) continue;
		damage[injury.attribute] = (damage[injury.attribute] ?? 0) - rule.value;
	}
	return damage;
}

/**
 * Electrical damage's two critical injuries (p338): each time a character suffers 25 or more points of it from one
 * attack, a Fortitude save (DC 15) or 1 point of Dex lost for good (nerve damage); 50 or more calls for a second
 * Fortitude save (DC 15) or paralysis for 2d6 rounds.
 */
export const ELECTRIC_INJURY = Object.freeze({
	nerve: Object.freeze({ at: 25, dc: 15, attribute: "dex", loss: 1 }),
	paralysis: Object.freeze({ at: 50, dc: 15, condition: "paralyzed", rounds: "2d6" })
});

/**
 * The Fortitude saves an attack's electrical damage calls for (p338), each with what failing it does: an `attribute`
 * consequence that costs the point for good, and a `condition` one that paralyzes for the rounds rolled.
 * @param {number} amount The electrical damage the attack dealt, after DR and resistance.
 * @returns {{key: "fortitude", dc: number, injury: "nerve"|"paralysis", consequence: object}[]}
 */
export function electricInjurySaves(amount) {
	const { nerve, paralysis } = ELECTRIC_INJURY;
	const saves = [];
	if (amount >= nerve.at) {
		saves.push({
			key: "fortitude", dc: nerve.dc, injury: "nerve",
			consequence: { type: "attribute", attribute: nerve.attribute, amount: nerve.loss, permanent: true }
		});
	}
	if (amount >= paralysis.at) {
		saves.push({
			key: "fortitude", dc: paralysis.dc, injury: "paralysis",
			consequence: { type: "condition", condition: paralysis.condition, rounds: paralysis.rounds }
		});
	}
	return saves;
}

/**
 * What's left of damage a Reflex save reduces, an attack's or an event's (a blast, a trap, acid), with Evasion (p39;
 * F-198): a made save halves it, or with Evasion I leaves none; a failed save leaves all of it, or with Evasion II half.
 * Evasion counts for nothing while the character is flat-footed.
 * @param {object} input
 * @param {boolean} input.saved Whether the Reflex save was made.
 * @param {number} [input.evasion=0] The Evasion stage held, 0 to 3.
 * @param {boolean} [input.flatFooted=false]
 * @returns {"none"|"half"|"full"}
 */
export function reflexShare({ saved, evasion = 0, flatFooted = false }) {
	const stage = flatFooted ? 0 : Math.max(0, Number(evasion) || 0);
	if (saved) return stage >= 1 ? "none" : "half";
	return stage >= 2 ? "half" : "full";
}

/**
 * The damage a share leaves (reflexShare): half rounded down, or none.
 * @param {number} amount
 * @param {"none"|"half"|"full"} share
 * @returns {number}
 */
export const sharedDamage = (amount, share) => (share === "none" ? 0 : share === "half" ? Math.floor(amount / 2) : amount);

/**
 * Whether a save rolled with no dialog is taken as 10, where the character's rules let them take 10 with it (Evasion
 * III, p39; F-200): the player would take 10 when 10 makes the save, and roll when it doesn't. A save whose DC isn't
 * known, or a character barred from taking 10 (shaken, p344), rolls.
 * @param {object} input
 * @param {boolean} input.allowed The rules let them take 10 with this save.
 * @param {number} input.bonus The save's bonus.
 * @param {number|null} input.dc
 * @param {boolean} [input.barred=false]
 * @returns {boolean}
 */
export const takesTenOnSave = ({ allowed, bonus, dc, barred = false }) => Boolean(allowed) && !barred && Number.isFinite(dc) && 10 + bonus >= dc;

/**
 * Shedding armor or an item against acid (p335): before the Reflex save, the character may give up 1 or both of the
 * half actions of their next Initiative Count to take off their armor or 1 item, +1 with the save for each. Armor taken
 * off gives no DR against the acid.
 */
export const ACID_SHED = Object.freeze({ maxHalves: 2, perHalf: 1, what: Object.freeze(["armor", "item"]) });

/**
 * What shedding gear against acid gives (p335): the Reflex save's bonus and the half actions it costs.
 * @param {number} halves Half actions given up, 0 to 2.
 * @param {string} [what=""] "armor" or "item"; nothing is shed without one.
 * @returns {{halves: number, bonus: number, what: string, armorOff: boolean}}
 */
export function acidShed(halves, what = "") {
	const kept = ACID_SHED.what.includes(what) ? Math.max(0, Math.min(ACID_SHED.maxHalves, Math.trunc(Number(halves) || 0))) : 0;
	return { halves: kept, bonus: kept * ACID_SHED.perHalf, what: kept ? what : "", armorOff: kept > 0 && what === "armor" };
}

/** The limbs a broken or maimed limb may be (Table 5.5, p334): the GC picks one. */
export const LIMBS = Object.freeze(["arm", "leg"]);

/**
 * How many of a character's critical injuries still healing are broken or maimed limbs of one kind (Table 5.5, p334).
 * @param {{key: string, limb?: string}[]|null|undefined} injuries
 * @param {"arm"|"leg"} limb
 * @returns {number}
 */
export function limbsLost(injuries, limb) {
	return (injuries ?? []).filter((injury) => injury.limb === limb && TABLE_OF_OUCH.find((row) => row.key === injury.key)?.limb).length;
}

/**
 * The critical injury a Table of Ouch result gives.
 * @param {number} result 1d20 + the damage suffered.
 * @returns {typeof TABLE_OF_OUCH[number]}
 */
export function criticalInjury(result) {
	return TABLE_OF_OUCH.find((row) => result <= row.max);
}

/**
 * The attribute an internal rupture or brain damage lowers: the highest of
 * the three, ties left to chance (p334).
 * @param {{from: string[]}} rule
 * @param {Record<string, number>} scores
 * @param {() => number} [random=Math.random]
 * @returns {string}
 */
export function injuredAttribute(rule, scores, random = Math.random) {
	const best = Math.max(...rule.from.map((key) => scores[key] ?? 0));
	const tied = rule.from.filter((key) => (scores[key] ?? 0) === best);
	return tied[Math.min(tied.length - 1, Math.floor(random() * tied.length))];
}

/* -------------------------------------------- */
/*  Standard characters and items                */
/* -------------------------------------------- */

/**
 * A Damage save's DC: 10 + half the damage (p333, p226). A standard NPC's
 * damage builds up over the scene; an item's counts one hit at a time.
 * @param {number} damage
 * @returns {number}
 */
export function damageSaveDc(damage) {
	return 10 + Math.floor(Math.max(0, damage) / 2);
}

/**
 * How many Damage saves a failed roll counts as (p334, p226): one, plus one
 * per 10 full points missed by when the damage has a blast increment.
 * @param {object} input
 * @param {number} input.dc
 * @param {number} input.result
 * @param {boolean} [input.blast=false]
 * @returns {number}
 */
export function failedSaves({ dc, result, blast = false }) {
	if (result >= dc) return 0;
	return 1 + (blast ? Math.floor((dc - result) / 10) : 0);
}

/**
 * What a standard NPC's Damage save comes to (p333–334). A critical hit
 * adds one automatic failure per action die spent on it. The tough quality
 * shrugs off that many failures a scene (p453). The NPC's scene damage
 * clears on any failure.
 * @param {object} input
 * @param {number} input.failures   From failedSaves.
 * @param {number} [input.criticalDice=0]
 * @param {number} [input.tough=0]  Times the quality is applied.
 * @param {number} [input.toughUsed=0] Failures it has already absorbed this scene.
 * @param {string} [input.type="lethal"] The injury's damage type.
 * @returns {{failures: number, absorbed: number, toughUsed: number, outcome: "dead"|"unconscious"|null}}
 */
export function standardDamageOutcome({ failures, criticalDice = 0, tough = 0, toughUsed = 0, type = "lethal" }) {
	const total = failures + Math.max(0, criticalDice);
	const absorbed = Math.min(total, Math.max(0, tough - toughUsed));
	const down = total - absorbed > 0;
	const track = DAMAGE_KINDS[type]?.track;
	return {
		failures: total,
		absorbed,
		toughUsed: toughUsed + absorbed,
		// Subdual or stress knocks a standard NPC out; anything else kills (p334).
		outcome: down ? (track === "subdual" || track === "stress" ? "unconscious" : "dead") : null
	};
}

/**
 * An item's Damage save bonus against a hit (p226): doubled when it's
 * greater than the attacker's Strength against an unarmed, melee or
 * non-explosive hurled attack, then lowered by armor-piercing.
 * @param {object} input
 * @param {number} input.bonus
 * @param {number} [input.ap=0]
 * @param {boolean} [input.muscle=false] An unarmed, melee or non-explosive hurled attack.
 * @param {number} [input.strength]      The attacker's Strength score.
 * @returns {number}
 */
export function itemSaveBonus({ bonus, ap = 0, muscle = false, strength }) {
	const doubled = muscle && strength !== undefined && bonus > strength ? bonus * 2 : bonus;
	return doubled - (ap === "all" ? doubled : Math.max(0, ap ?? 0));
}

/**
 * Damage saves an item fails from one hit (p226): a critical hit doubles them.
 * @param {object} input As for failedSaves, plus `critical`.
 * @returns {number}
 */
export function itemFailedSaves({ dc, result, blast = false, critical = false }) {
	return failedSaves({ dc, result, blast }) * (critical ? 2 : 1);
}

/**
 * Failed Damage saves that break an item of some Size; twice as many
 * destroy it (p226). Medium and smaller break at the first.
 * @param {string} size A SIZES letter; "" counts as Medium.
 * @returns {number}
 */
export function breakingPoint(size) {
	return { L: 3, H: 6, G: 9, C: 12, E: 15, V: 18 }[size] ?? 1;
}

/**
 * An item's state after some failed Damage saves.
 * @param {number} failures
 * @param {string} size
 * @returns {"intact"|"broken"|"destroyed"}
 */
export function itemCondition(failures, size) {
	const point = breakingPoint(size);
	if (failures >= point * 2) return "destroyed";
	return failures >= point ? "broken" : "intact";
}

/**
 * Action dice to activate a critical hit against an item (p226): 1 up to
 * Large, 2 for Huge and Gargantuan, 3 for Colossal and Enormous, 4 for Vast.
 * @param {string} size
 * @returns {number}
 */
export function itemCriticalCost(size) {
	return { H: 2, G: 2, C: 3, E: 3, V: 4 }[size] ?? 1;
}

/**
 * The rugged quality's Damage save bonus: +2 up to Medium and 2 more per Size above (p304, p296).
 * @param {string} size A SIZES letter.
 * @returns {number}
 */
export function ruggedBonus(size) {
	return 2 + 2 * Math.max(0, SIZE_ORDER.indexOf(size) - SIZE_ORDER.indexOf("M"));
}

/** The fragile quality's penalty with Damage saves (p304). */
export const FRAGILE_PENALTY = -2;

/**
 * What an item's qualities add to its Damage saves: rugged's bonus by Size, fragile's −2 (p296, p304).
 * @param {{code: string}[]} qualities
 * @param {string} size A SIZES letter.
 * @returns {number}
 */
export function qualitySaveBonus(qualities, size) {
	return (hasQuality(qualities, "RGD") ? ruggedBonus(size || "M") : 0) + (hasQuality(qualities, "FRG") ? FRAGILE_PENALTY : 0);
}

/* -------------------------------------------- */
/*  Stress and subdual                           */
/* -------------------------------------------- */

/**
 * Table 5.8: Stress Damage DCs (p341), by the multiple of Wisdom exceeded.
 * A failed Will save brings the condition; stress heals at the rate of the
 * worst condition held, and only outside combat.
 */
export const STRESS_THRESHOLDS = Object.freeze([
	{ dc: 12, condition: "shaken1", healing: "minute" },
	{ dc: 16, condition: "shaken2", healing: "tenMinutes" },
	{ dc: 20, condition: "shaken3", healing: "hour" },
	{ dc: 24, condition: "shaken4", healing: "day" },
	{ dc: 28, condition: "drained", healing: "week" }
]);

/**
 * Table 5.9: Subdual Damage DCs (p341), by the multiple of Constitution
 * exceeded. A failed Fortitude save knocks the character out for the
 * listed time × half the margin of failure.
 */
export const SUBDUAL_THRESHOLDS = Object.freeze([
	{ dc: 12, knockout: "round", healing: "minute" },
	{ dc: 16, knockout: "minute", healing: "tenMinutes" },
	{ dc: 20, knockout: "hour", healing: "hour" },
	{ dc: 24, knockout: "day", healing: "day" },
	{ dc: 28, knockout: "week", healing: "week" }
]);

/** A critical hit forces a threshold save even below the first threshold, at this DC, or the highest one's DC + 4 (p341–342). */
export const CRITICAL_THRESHOLD_DC = 16;
export const CRITICAL_THRESHOLD_BONUS = 4;

/**
 * How many multiples of a score a total exceeds, at most 5.
 * @param {number} total
 * @param {number} score
 * @returns {number}
 */
export function thresholdsExceeded(total, score) {
	if (score <= 0) return total > 0 ? 5 : 0;
	return Math.min(5, Math.max(0, Math.ceil(total / score) - 1));
}

/**
 * Where a character's stress and subdual stand (Tables 5.8–5.9, p341): each
 * track's threshold is Wis or Con, and how many thresholds it has passed.
 * @param {{stress?: number, subdual?: number, wis: number, con: number}} input
 * @returns {{stressThreshold: number, subdualThreshold: number, stressLevel: number, subdualLevel: number}}
 */
export function buildUpTracks({ stress, subdual, wis, con }) {
	return {
		stressThreshold: wis,
		subdualThreshold: con,
		stressLevel: thresholdsExceeded(stress ?? 0, wis),
		subdualLevel: thresholdsExceeded(subdual ?? 0, con)
	};
}

/**
 * The save a character makes after suffering stress or subdual damage
 * (p341–342): whenever the total exceeds a multiple of the score, against the
 * DC of the highest threshold exceeded; a critical hit forces one regardless.
 * @param {object} input
 * @param {number} input.total    The running total, the new damage included.
 * @param {number} input.score    Wisdom for stress, Constitution for subdual.
 * @param {"stress"|"subdual"} input.track
 * @param {boolean} [input.critical=false]
 * @param {number} [input.dcBonus=0] E.g. Pummel's Str modifier, for subdual (p360).
 * @returns {{dc: number, level: number, row: object|null}|null} `row` is the threshold's table row; null below the first.
 */
export function thresholdSave({ total, score, track, critical = false, dcBonus = 0 }) {
	const table = track === "stress" ? STRESS_THRESHOLDS : SUBDUAL_THRESHOLDS;
	const level = thresholdsExceeded(total, score);
	const row = level ? table[level - 1] : null;
	if (!row && !critical) return null;
	const dc = critical ? (row ? row.dc + CRITICAL_THRESHOLD_BONUS : CRITICAL_THRESHOLD_DC) : row.dc;
	return { dc: dc + dcBonus, level, row };
}

/**
 * How long a failed subdual save knocks a character out (p341): the
 * threshold's unit × half the margin of failure, rounded up, at least 1.
 * @param {object} row  A SUBDUAL_THRESHOLDS row; below the first threshold a critical hit uses the first.
 * @param {number} dc
 * @param {number} result
 * @returns {{count: number, unit: string}}
 */
export function knockoutTime(row, dc, result) {
	return { count: Math.max(1, Math.ceil((dc - result) / 2)), unit: (row ?? SUBDUAL_THRESHOLDS[0]).knockout };
}

/* -------------------------------------------- */
/*  Scenery's Damage saves (Table 4.8)           */
/* -------------------------------------------- */

/**
 * Table 4.8's materials (p226): each one's Damage save bonus and its Complexity, for scenery and items the tables
 * don't give a save.
 */
export const SCENERY_MATERIALS = Object.freeze({
	paper: { save: 0, complexity: "5/-1" },
	pottery: { save: 0, complexity: "10/+0" },
	cloth: { save: 1, complexity: "10/+0" },
	ice: { save: 2, complexity: "20/+1" },
	dirt: { save: 3, complexity: "10/+0" },
	clay: { save: 4, complexity: "10/+0" },
	glass: { save: 4, complexity: "25/+1" },
	leather: { save: 5, complexity: "15/+0" },
	drywall: { save: 6, complexity: "15/+0" },
	wood: { save: 7, complexity: "20/+1" },
	bone: { save: 8, complexity: "25/+1" },
	asphalt: { save: 10, complexity: "15/+0" },
	concrete: { save: 12, complexity: "25/+1" },
	stone: { save: 13, complexity: "20/+1" },
	iron: { save: 13, complexity: "25/+1" },
	reinforcedConcrete: { save: 14, complexity: "25/+1" },
	steel: { save: 14, complexity: "30/+2" },
	militaryAlloy: { save: 15, complexity: "50/+4" }
});

/** Table 4.8's Size bonuses (p226), Nuisance to Vast. */
export const SCENERY_SIZE = Object.freeze({ N: 0, F: 1, D: 2, T: 3, S: 4, M: 5, L: 6, H: 7, G: 8, C: 10, E: 12, V: 15 });

/** Table 4.8's thickness bonuses (p226), thinnest first: up to 1 in., 2 in., 3 in., 4–7 in., 8–11 in., 1, 2, 3 and 4+ ft. */
export const SCENERY_THICKNESS = Object.freeze({
	inch1: 0, inch2: 1, inch3: 2, inch4: 4, inch8: 6, foot1: 8, foot2: 10, foot3: 12, foot4: 15
});

/**
 * A piece of scenery's Damage save bonus from Table 4.8 (p226): its material's, plus one of its Size's or its
 * thickness's, never both (Size for a thing blown up, thickness for a surface punched through).
 * @param {object} input
 * @param {string} input.material A key of SCENERY_MATERIALS.
 * @param {string|null} [input.size]      A key of SCENERY_SIZE.
 * @param {string|null} [input.thickness] A key of SCENERY_THICKNESS, taken over the Size when both are given.
 * @returns {number|null} Null for a material the table doesn't list.
 */
export function scenerySaveBonus({ material, size = null, thickness = null }) {
	const stuff = SCENERY_MATERIALS[material];
	if (!stuff) return null;
	const measure = thickness != null && thickness in SCENERY_THICKNESS ? SCENERY_THICKNESS[thickness] : SCENERY_SIZE[size] ?? 0;
	return stuff.save + measure;
}
