/**
 * Attacks (p329–332, p345–363): the attack check and what goes into it,
 * cover, range, recoil, Size, the actions and tricks of Table 5.15,
 * criticals, and the damage an attack deals before it meets armor. Pure
 * functions with no Foundry dependency. Page numbers are PDF page indexes
 * (printed page + 2).
 */

import { CHEAP_SHOT, CONDITIONS } from "./conditions.js";
import { TRIUMPH_RESULT, attributeModifier, narrowedError } from "./core-tables.js";
import { DAMAGE_KINDS, itemCriticalCost } from "./damage.js";
import { resolveCheck } from "./checks.js";
import { qualityParam, qualityValue } from "./gear-codes.js";
import { stackModifiers } from "./modifiers.js";
import { BASE_ERROR, BASE_THREAT, UNTRAINED_ERROR } from "./skills.js";
import { WEAPON_CATEGORIES } from "./weapons.js";

/** Firing into melee, or while in it: −4 and +2 error range, each (p330). */
export const MELEE_FIRE = Object.freeze({ penalty: -4, error: 2 });

/** Aim and Brace each give +1, unnamed, so they stack (p356). */
export const AIM_BONUS = 1;
export const BRACE_BONUS = 1;

/** A flanking attacker's bonus: +2 with an unarmed or melee attack, +1 with a ranged one (p343). */
export const FLANKING_BONUS = Object.freeze({ melee: 2, ranged: 1 });

/** Switching lethal and subdual damage costs −4 (p347). */
export const CONVERT_PENALTY = -4;

/** A 2-handed weapon used in one hand: −4; a 1-handed weapon in both: +4 Str for damage and recoil (p349). */
export const ONE_HAND_PENALTY = -4;
export const TWO_HANDS_STRENGTH = 4;

/** Throwing a melee weapon: −2 for a 1-handed one, −6 for a 2-handed one (p303). */
export const THROWN_MELEE_PENALTY = Object.freeze({ 1: -2, 2: -6 });

/** An improvised weapon: −2 gear with attacks and damage, +1 error range, no Str to damage (p349). */
export const IMPROVISED = Object.freeze({ attack: -2, damage: -2, error: 1 });

/**
 * Table 5.12: Improvised Weapons (p349). Finding one costs 1 action die and a Gear check; the result's line, or a
 * lower one, gives the weapon whose statistics it takes, and it lies within 4 squares. The tables print no plain
 * knife or stiletto, so the switchblade and the survival dagger stand in for them.
 */
export const IMPROVISED_WEAPONS = Object.freeze([
	{ min: 1, weapons: ["Club, light", "Knife, switchblade"] },
	{ min: 5, weapons: ["Hammer, tool", "Hook"] },
	{ min: 9, weapons: ["Club, heavy", "Knife, survival (dagger)"] },
	{ min: 13, weapons: ["Machete", "Pick"] },
	{ min: 17, weapons: ["Club, massive", "Chainsaw, light"] }
]);

/** What finding an improvised weapon costs, and how far away it lies (p349). */
export const IMPROVISED_SEARCH = Object.freeze({ dice: 1, squares: 4 });

/**
 * The weapons a Gear check for an improvised weapon offers: its line's and every lower line's (Table 5.12).
 * @param {number} result
 * @returns {string[]} Pack weapon names, best first.
 */
export function improvisedChoices(result) {
	return IMPROVISED_WEAPONS.filter((line) => result >= line.min).reverse().flatMap((line) => line.weapons);
}

/** The reach quality: −5 against an adjacent target (p304). */
export const REACH_ADJACENT_PENALTY = -5;

/** The massive quality: −4 for a wielder with Strength 14 or lower (p304). */
export const MASSIVE_STRENGTH = 14;
export const MASSIVE_PENALTY = -4;

/**
 * Table 5.10: Cover (p347), by quarters. A character's personal and
 * scenery cover add up to at most total cover (4 quarters).
 */
export const COVER = Object.freeze({
	0: { defense: 0, reflex: 0 },
	1: { defense: 2, reflex: 1 },
	2: { defense: 4, reflex: 2 },
	3: { defense: 6, reflex: 3 },
	4: { defense: 8, reflex: 4 }
});

/** Cover choices by name, for dialogs. */
export const COVER_LEVELS = Object.freeze(["none", "quarter", "half", "threeQuarters", "total"]);

/**
 * Personal and scenery cover together (p347), in quarters.
 * @param {number} personal
 * @param {number} scenery
 * @returns {number}
 */
export function stackCover(personal, scenery) {
	return Math.max(0, Math.min(4, (personal || 0) + (scenery || 0)));
}

/**
 * The Defense a target's cover adds against an attack (Table 5.10, p347).
 * A feat may make ¼ to ¾ cover count a step less (Sharpshooter Basics, CQB
 * Supremacy, p182, p184); an indirect attack meets its square's Defense,
 * whatever cover stands in it (p302).
 * @param {number} step       Cover in quarters, 0–4.
 * @param {object} [options]
 * @param {number} [options.coverStep=0] Steps a feat takes off.
 * @param {boolean} [options.indirect=false]
 * @returns {number}
 */
export function coverDefense(step, { coverStep = 0, indirect = false } = {}) {
	if (indirect) return 0;
	return COVER[step > 0 && step < 4 ? Math.max(0, step - coverStep) : step]?.defense ?? 0;
}

/**
 * Table 5.13: Size (p351). Each Size letter's modifier to Defense and
 * attack checks, and to Blend/Stealth and Sneak/Hide checks.
 */
export const SIZE_MODIFIERS = Object.freeze({
	N: { combat: 16, hide: 20 },
	F: { combat: 8, hide: 16 },
	D: { combat: 4, hide: 12 },
	T: { combat: 2, hide: 8 },
	S: { combat: 1, hide: 4 },
	M: { combat: 0, hide: 0 },
	L: { combat: -1, hide: -4 },
	H: { combat: -2, hide: -8 },
	G: { combat: -4, hide: -12 },
	C: { combat: -8, hide: -16 },
	E: { combat: -16, hide: -20 },
	V: { combat: -32, hide: -24 }
});

/**
 * The Size modifier to Defense and attack checks.
 * @param {string} [size="M"]
 * @returns {number}
 */
export function sizeModifier(size = "M") {
	return SIZE_MODIFIERS[size]?.combat ?? 0;
}

/** An item's Defense before its Size, standing still or moving (p103, p331). */
export const ITEM_DEFENSE = Object.freeze({ stationary: 5, moving: 10 });

/**
 * An item's Defense (p103, p331): 5 + its Size modifier standing still, 10 + it moving, or its holder's Defense + it
 * carried. Grasp's touch attack and an attack aimed at a carried item meet it.
 * @param {object} input
 * @param {string} [input.size="M"] The item's Size letter; "" counts as Medium.
 * @param {"stationary"|"moving"|"carried"} [input.state="stationary"]
 * @param {number} [input.holderDefense=10] The holder's Defense, for a carried item.
 * @returns {number}
 */
export function itemDefense({ size = "M", state = "stationary", holderDefense = 10 } = {}) {
	const modifier = sizeModifier(size || "M");
	if (state === "carried") return (Math.trunc(holderDefense) || 0) + modifier;
	return (ITEM_DEFENSE[state] ?? ITEM_DEFENSE.stationary) + modifier;
}

/**
 * Table 5.13: Size (p351). Each Size's Reach in squares: Tiny and smaller
 * reach only their own square (0), Small and Medium 1, Large and Huge 2,
 * Gargantuan and Colossal 3, Enormous and Vast 4.
 */
export const SIZE_REACH = Object.freeze({ N: 0, F: 0, D: 0, T: 0, S: 1, M: 1, L: 2, H: 2, G: 3, C: 3, E: 4, V: 4 });

/**
 * Table 5.13: Size (p351), the Squares column: the side, in squares, of the basic footprint of a character of each
 * Size from Large up. It's the most the Size takes up, and an actual footprint may be less (p349), so the GC may
 * resize a token. Vast is "51 × 51 or more". Medium and smaller stand in 1 square, the smaller ones sharing it
 * (SQUARE_SHARE).
 */
export const SIZE_SQUARES = Object.freeze({ L: 3, H: 6, G: 12, C: 25, E: 50, V: 51 });

/**
 * A character's basic footprint for its Size, as a token's width and height in squares (Table 5.13, p351).
 * @param {string} [size="M"] A Size letter; an unknown one counts as Medium.
 * @returns {{width: number, height: number}}
 */
export function sizeSquares(size = "M") {
	const side = SIZE_SQUARES[size] ?? 1;
	return { width: side, height: side };
}

/**
 * The footprint a token should take when its character's Size has changed, or null to leave it alone: the new
 * Size's squares (Table 5.13, p351), but only for a token that still stands at the footprint of the Size it was last
 * sized for. One the GC has resized by hand (the book expects real footprints to vary, p349) keeps its squares.
 * @param {object} input
 * @param {string} input.size The character's Size now.
 * @param {string} [input.sizedFor="M"] The Size its tokens were last sized for.
 * @param {number} [input.width=1] The token's width in squares.
 * @param {number} [input.height=1] Its height.
 * @returns {{width: number, height: number}|null}
 */
export function footprintChange({ size, sizedFor = "M", width = 1, height = 1 }) {
	const before = sizeSquares(sizedFor || "M");
	const after = sizeSquares(size || "M");
	if (width !== before.width || height !== before.height) return null;
	if (after.width === width && after.height === height) return null;
	return after;
}

/**
 * Square occupancy (p328, Table 5.13 p351): how many characters of a Size share one square. Medium and bigger fill
 * it alone; 2 Small, 4 Tiny, 8 Diminutive or 16 Fine fit; any number of Nuisance. Missing Sizes count as Medium.
 */
export const SQUARE_SHARE = Object.freeze({ N: 0, F: 1 / 16, D: 1 / 8, T: 1 / 4, S: 1 / 2 });

/** The order of Sizes, smallest first. */
const SIZES_SMALL_FIRST = Object.freeze(Object.keys(SIZE_MODIFIERS));

/**
 * Whether characters fit in one square together (p328): each takes its Size's share of it (SQUARE_SHARE), and the
 * shares may come to no more than the whole square. Mixed Sizes share it in proportion, which the book leaves open.
 * @param {string[]} sizes The Size letters of everyone who'd be in the square, the newcomer included.
 * @returns {boolean}
 */
export function squareRoom(sizes) {
	const filled = (sizes ?? []).reduce((sum, size) => sum + (SQUARE_SHARE[size] ?? 1), 0);
	return filled <= 1 + 1e-9;
}

/**
 * Whether a character may pass through a square another holds for being small enough (p328): the mover is Tiny or
 * smaller, or 3 or more Size categories apart from the occupant. Allies, the helpless and a Tumble are other ways.
 * @param {string} mover
 * @param {string} occupant
 * @returns {boolean}
 */
export function passesBySize(mover, occupant) {
	const index = (size) => {
		const found = SIZES_SMALL_FIRST.indexOf(size);
		return found < 0 ? SIZES_SMALL_FIRST.indexOf("M") : found;
	};
	return index(mover) <= index("T") || Math.abs(index(mover) - index(occupant)) >= 3;
}

/**
 * Whether a Size's character, killed, passes its leftover damage to another character in its square (Table 5.13 ∆∆,
 * p351): Small and smaller.
 * @param {string} size
 * @returns {boolean}
 */
export const sharesLeftover = (size) => size in SQUARE_SHARE;

/**
 * A Size's Reach in feet (Table 5.13, p351). An unknown Size reaches as Medium.
 * @param {string} [size="M"]
 * @param {number} [square=5] Feet in a square.
 * @returns {number}
 */
export function sizeReach(size = "M", square = 5) {
	return (SIZE_REACH[size] ?? SIZE_REACH.M) * square;
}

/**
 * Whether two footprints share a square, as a Tiny or smaller attacker must
 * with its target, its Reach being its own square (p351). Rectangles in squares.
 * @param {{x: number, y: number, w: number, h: number}} a
 * @param {{x: number, y: number, w: number, h: number}} b
 * @returns {boolean}
 */
export function footprintsOverlap(a, b) {
	return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/**
 * Whether a footprint stands in a square next to another's, sharing none (diagonals count): those a splash weapon's hit
 * may catch (SPL, Bag Full of Guns: This Is My Gun p3; F-063).
 * @param {{x: number, y: number, w: number, h: number}} target
 * @param {{x: number, y: number, w: number, h: number}} other
 * @returns {boolean}
 */
export function footprintAdjacent(target, other) {
	if (footprintsOverlap(target, other)) return false;
	return footprintsOverlap({ x: target.x - 1, y: target.y - 1, w: target.w + 2, h: target.h + 2 }, other);
}

/** A splash weapon's catch (SPL; F-063): a Reflex save at this DC, or half the damage dealt, rounded down. */
export const SPLASH = Object.freeze({ dc: 15 });

/**
 * Table 5.15: Actions (p354–355). `group`: attack, initiative, movement or
 * trick. `time`: free, half, full or round. `shots`: shots used (per volley
 * or per square where noted). `modes`: the fire modes it takes. `error`:
 * its error range modifier. `tags`: IDL (incidental) and PRF (proficiency).
 */
export const ACTIONS = Object.freeze({
	standardAttack: { group: "attack", time: "half", shots: 1, modes: ["S"], error: 0 },
	autofire: { group: "attack", time: "full", shots: 3, per: "volley", modes: ["F"], error: 2 },
	coupDeGrace: { group: "attack", time: "full", shots: 1, error: 0 },
	coverFire: { group: "attack", time: "full", shots: 5, error: 0 },
	disarm: { group: "attack", time: "half", shots: 1, error: 2, tags: ["PRF"] },
	grapple: { group: "attack", time: "full", shots: 0, error: 0, tags: ["PRF"] },
	kick: { group: "attack", time: "half", shots: 0, error: 0 },
	pummel: { group: "attack", time: "full", shots: 0, error: 0 },
	strafe: { group: "attack", time: "full", shots: 3, per: "square", modes: ["F"], error: 2 },
	suppressiveFire: { group: "attack", time: "full", shots: 5, error: 1 },
	taunt: { group: "attack", time: "half", shots: 0, error: 0 },
	threaten: { group: "attack", time: "half", shots: 0, error: 0 },
	trip: { group: "attack", time: "half", shots: 0, error: 1 },
	aim: { group: "initiative", time: "half", shots: 0, error: 0, tags: ["PRF"] },
	anticipate: { group: "initiative", time: "half", shots: 0, error: 0 },
	brace: { group: "initiative", time: "half", shots: 0, error: 0 },
	delay: { group: "initiative", time: "free", shots: 0, error: 0 },
	diversion: { group: "initiative", time: "half", shots: 0, error: 1 },
	dropReadyItem: { group: "initiative", time: "free", shots: 0, error: 0, tags: ["IDL"] },
	jointAction: { group: "initiative", time: "full", shots: 0, error: 1 },
	press: { group: "initiative", time: "free", shots: 0, error: 0 },
	ready: { group: "initiative", time: "full", shots: 0, error: 0 },
	refresh: { group: "initiative", time: "round", shots: 0, error: 0 },
	regroup: { group: "initiative", time: "round", shots: 0, error: 0 },
	standOff: { group: "initiative", time: "free", shots: 1, error: 0 },
	standardMove: { group: "movement", time: "half", shots: 0, error: 0 },
	bullRush: { group: "movement", time: "full", shots: 0, error: 0 },
	crouch: { group: "movement", time: "half", shots: 0, error: 0 },
	draw: { group: "movement", time: "half", shots: 0, error: 0, tags: ["IDL"] },
	dropProne: { group: "movement", time: "half", shots: 0, error: 0 },
	feint: { group: "movement", time: "half", shots: 0, error: 1 },
	reload: { group: "movement", time: "half", shots: 0, error: 0, tags: ["IDL", "PRF"] },
	run: { group: "movement", time: "full", shots: 0, error: 1 },
	standUp: { group: "movement", time: "half", shots: 0, error: 0 },
	tire: { group: "movement", time: "half", shots: 0, error: 1 },
	totalDefense: { group: "movement", time: "full", shots: 0, error: 0 },
	withdraw: { group: "movement", time: "full", shots: 0, error: 0 },
	bounce: { group: "trick", time: "free", shots: 0, modes: ["S"], error: 1, per: "surface", tags: ["PRF"] },
	burst: { group: "trick", time: "free", shots: 2, modes: ["B"], error: 1 },
	// Autofire Basics' Two-Shot Burst (p182): a Burst of 1 extra shot that lands at most 2 hits.
	twoShotBurst: { group: "trick", time: "free", shots: 1, modes: ["S", "B"], error: 1 },
	calledShot: { group: "trick", time: "free", shots: 0, modes: ["S"], error: 0 },
	cheapShot: { group: "trick", time: "free", shots: 0, error: 1 },
	fightDefensively: { group: "trick", time: "free", shots: 0, error: 0 },
	// Not an action of its own: the final attack Cover Fire and Suppressive Fire allow (p358, p363).
	finalAttack: { group: "attack", time: "free", shots: 1, modes: ["S"], error: 0 }
});

/**
 * The attacks the attack dialog makes. Grapple starts or continues an opposed
 * Athletics contest (module/rules/grapple.js), and Disarm an opposed attack
 * contest (module/rules/disarm.js). The others are described in the rules
 * reference and played by hand.
 */
export const ATTACK_ACTIONS = Object.freeze([
	"standardAttack", "autofire", "strafe", "suppressiveFire", "coverFire", "finalAttack", "kick", "pummel", "grapple", "disarm", "coupDeGrace"
]);

/**
 * Whether a full-action skill check may be split across two rounds (p325–326): started as the character's last half
 * action this round and finished, and rolled, as the first of the next. Attacks can't be split, nor a full action in a
 * surprise round, and a check that takes longer than a full action (taken 10 or 20) isn't one.
 * @param {object} input
 * @param {{count: number, unit: string}|string|null|undefined} input.time The check's time (a checks-table row's).
 * @param {number} input.left Half actions the character has left this round.
 * @param {string|null} [input.action] A combat action's key (ACTIONS), when it is one.
 * @param {boolean} [input.surprise=false] It's the surprise round.
 * @param {number} [input.take=0] Taking 10 or 20.
 * @returns {boolean}
 */
export function canSplit({ time, left, action = null, surprise = false, take = 0 }) {
	if (action && (ATTACK_ACTIONS.includes(action) || ACTIONS[action]?.group === "attack")) return false;
	const full = time === "full" || (time?.unit === "full" && time.count === 1);
	return full && left === 1 && !surprise && !(Number(take) > 0);
}

/**
 * Coup de Grace (p358): against 1 adjacent helpless opponent, either knock them out, or deal an automatic
 * critical hit at no action die cost; a target who survives that makes a Fortitude save (DC 10 + the damage)
 * or dies.
 */
export const COUP_DE_GRACE = Object.freeze({ modes: ["critical", "knockout"], save: "fortitude", dc: "10 + @damage", wounds: -10 });

/**
 * Terminal Situations (p352): outside combat, a helpless or vulnerable victim the GC says can't escape; any
 * opponent who can see them spends 1 action die to knock them out, or to drop them to −9 wounds.
 */
export const TERMINAL = Object.freeze({ dice: 1, outcomes: ["unconscious", "dying"], wounds: -9, victims: ["helpless", "vulnerable"] });

/** A square's Defense, occupied or not (p331). */
export const SQUARE_DEFENSE = 15;

/** CQB Range's far edge in feet (p329), unless a campaign quality moves it (p408–409). */
export const CQB_RANGE = 30;

/**
 * What a final attack comes from: Cover Fire's costs 1 action die, Suppressive Fire's −4 (p358, p363). `error`: the
 * error range the action gives its final attacks: Suppressive Fire's are the only checks it makes, so they take its +1
 * (p363; M150).
 */
export const FINAL_ATTACK = Object.freeze({
	coverFire: { dice: 1, penalty: 0, error: 0 },
	suppressiveFire: { dice: 0, penalty: -4, error: ACTIONS.suppressiveFire.error },
	// A feat's or class ability's reaction, which says what the attack carries (module/rules/feat-rules.js).
	feat: { dice: 0, penalty: 0, error: 0 }
});

/** Strafe: at least 9 shots, 3 a square (ACTIONS.strafe), at most 10 squares, each target +2 Defense more than the last (p362–363). */
export const STRAFE = Object.freeze({ minShots: 9, maxSquares: 10, defenseStep: 2 });

/** A target of Cover Fire saves against 10 + the ranged attack bonus, and fails by 5 or more to draw the final attack (p358). */
export const COVER_FIRE = Object.freeze({ baseDc: 10, failBy: 5 });

/** Tricks the attack dialog applies to a Standard Attack. */
export const ATTACK_TRICKS = Object.freeze(["none", "burst", "calledShot", "cheapShot", "bounce"]);

/**
 * Whether a hurled weapon bursts or explodes on contact, which Bounce can't ricochet (p356; F-274): one with a blast that
 * isn't a grenade or a thrown bomb, which go off by their fuse, may be leapt on while live (p345) and are what Grenade
 * Basics eases Bounce for (p183). A molotov cocktail shatters as it lands (p307).
 * @param {{name?: string, qualityCodes?: string[]}} weapon
 * @returns {boolean}
 */
export function burstsOnContact({ name = "", qualityCodes = [] } = {}) {
	if (!(qualityCodes ?? []).includes("BLS")) return false;
	return !/\b(grenades?|bombs?)\b/i.test(String(name ?? ""));
}

/** Called Shot's penalty by the target's armor type, −1 more for a helmet (p357). */
export const CALLED_SHOT_PENALTY = Object.freeze({ "": 0, P: -3, M: -6, F: -9 });
export const CALLED_SHOT_HELMET = -1;

// Cheap Shot's numbers (p357) live with the conditions it gives.

/** Bounce: −2 per surface, at most the Dex modifier's worth of surfaces (p356). */
export const BOUNCE_PENALTY = -2;

/**
 * Autofire: at least 6 shots left, at most 10 volleys and a third of the shots
 * left, −1 each, 1 more hit per 4 over Defense (per 2 with gatling) (p356,
 * p303). A gatling's Strafe and Suppressive Fire final attacks land 1 more hit
 * per 5 over each target's Defense (p303).
 */
export const AUTOFIRE = Object.freeze({
	minShots: 6, maxVolleys: 10, penalty: -1, step: 4, gatlingStep: 2, shots: 3, gatlingShots: 25, gatlingSpreadStep: 5
});

/**
 * How an attack with a weapon category is made, for the critical miss table
 * and armor's DR (Table 5.4, p332; Table 4.13 note, p235).
 * @param {string} category A key of WEAPON_CATEGORIES.
 * @returns {"unarmed"|"melee"|"hurled"|"firearm"|"explosive"}
 */
export function attackKind(category) {
	if (category === "unarmed") return "unarmed";
	if (["blunt", "exoticBlunt", "edged", "exoticEdged"].includes(category)) return "melee";
	if (["hurled", "exoticHurled"].includes(category)) return "hurled";
	if (category === "explosive") return "explosive";
	return "firearm";
}

/**
 * How an attack with a weapon is made, as attackKind, for one whose own rules fire it though its category is a melee
 * one (the ranged stun gun, p252; M137): a firearm's.
 * @param {{category?: string, attackAs?: import("./weapons.js").AttackAs|null}|undefined} system
 * @returns {"unarmed"|"melee"|"hurled"|"firearm"|"explosive"}
 */
export function attackKindOf(system) {
	return system?.attackAs?.ranged ? "firearm" : attackKind(system?.category ?? "unarmed");
}
/**
 * Which armor DR an attack meets (Table 4.13 note, p235): the melee number
 * for unarmed, melee and hurled attacks other than grenades, the other for
 * everything else.
 * @param {string} kind From attackKind.
 * @param {string[]} [types=["lethal"]] The damage types; explosive hurled weapons are grenades.
 * @returns {"melee"|"ranged"}
 */
export function drAgainst(kind, types = ["lethal"]) {
	if (kind === "unarmed" || kind === "melee") return "melee";
	if (kind === "hurled" && !types.some((type) => DAMAGE_KINDS[type]?.tapers)) return "melee";
	return "ranged";
}

/**
 * Whether an attack adds the Strength modifier to damage (p331): unarmed,
 * melee and non-explosive hurled attacks do; improvised weapons never do (p349).
 * @param {string} kind
 * @param {string[]} types
 * @param {boolean} [improvised=false]
 * @returns {boolean}
 */
export function strengthToDamage(kind, types, improvised = false) {
	if (improvised) return false;
	if (kind === "unarmed" || kind === "melee") return true;
	return kind === "hurled" && !types.some((type) => DAMAGE_KINDS[type]?.tapers);
}

/**
 * Whether an attack's damage is halved, rounded up, for being made underwater (p351): a melee weapon's whose damage
 * takes the wielder's Strength modifier, whatever the modifier comes to. Unarmed attacks are not a melee weapon's,
 * and a weapon that adds no Strength (an improvised one, p349) keeps its damage.
 * @param {object} input
 * @param {string} input.kind The attack's kind.
 * @param {boolean} input.strengthApplied Whether the Strength modifier goes on its damage.
 * @param {boolean} [input.underwater=false]
 * @returns {boolean}
 */
export function underwaterHalves({ kind, strengthApplied, underwater = false }) {
	return Boolean(underwater) && kind === "melee" && Boolean(strengthApplied);
}

/** What underwater takes a melee weapon's damage down to (p351), rounded up. */
export const UNDERWATER_DAMAGE = 1 / 2;

/**
 * Unarmed damage (p331): 1d4 lethal with the Unarmed proficiency, 1d3
 * subdual without.
 * @param {boolean} proficient
 * @returns {{formula: string, type: string}}
 */
export function unarmedDamage(proficient) {
	return proficient ? { formula: "1d4", type: "lethal" } : { formula: "1d3", type: "subdual" };
}

/**
 * The flat damage bonus from attributes (p331, p349, p303, p360).
 * - Kick applies a positive Str modifier twice.
 * - A 1-handed melee weapon in both hands counts Str 4 higher.
 * - Finesse (trained) may use Dex instead, without the two-hand benefit.
 * @param {object} input
 * @param {number} input.strength       The Str score.
 * @param {number} [input.dexMod=0]
 * @param {boolean} [input.twoHands=false]
 * @param {boolean} [input.finesse=false] Finesse, trained, and the player chose Dex.
 * @param {boolean} [input.kick=false]
 * @returns {number}
 */
export function attributeDamage({ strength, dexMod = 0, twoHands = false, finesse = false, kick = false }) {
	if (finesse) return dexMod;
	const strMod = attributeModifier(strength + (twoHands ? TWO_HANDS_STRENGTH : 0));
	return kick && strMod > 0 ? strMod * 2 : strMod;
}

/**
 * A range increment, as the tables print it: "25 ft." for firearms, or "10
 * ft. × 4" for hurled weapons with the increments they may be thrown (p227).
 * A vehicle bomb's "per MPH" has no increment of its own (`perMph`): bombIncrement gives it from the aircraft's speed.
 * @param {string} text
 * @returns {{increment: number|null, thrown: number|null, perMph: boolean}}
 */
export function parseRange(text) {
	const value = String(text ?? "").replace(/,/g, "");
	const increment = value.match(/(\d+(?:\.\d+)?)\s*ft/i);
	const thrown = value.match(/[×x]\s*(\d+)/i);
	return { increment: increment ? Number(increment[1]) : null, thrown: thrown ? Number(thrown[1]) : null, perMph: /\bper\s+mph\b/i.test(value) };
}

/**
 * A vehicle bomb's range increment (p299; M119): in feet, the carrying aircraft's current MPH (600 MPH, 600 ft.). Null
 * while the aircraft has no speed to give it.
 * @param {number|null|undefined} mph
 * @returns {number|null}
 */
export function bombIncrement(mph) {
	const speed = Math.round(Number(mph) || 0);
	return speed > 0 ? speed : null;
}

/** Firearms that reach only 5 increments (p227); every other firearm reaches 10. */
const SHORT_FIREARMS = Object.freeze(["holdoutPistol", "backupRevolver", "breakActionShotgun", "pumpActionShotgun", "semiAutoShotgun", "flamethrower"]);

/**
 * A weapon's maximum range in increments (p227): 5 or 10 for firearms; for a
 * hurled weapon its listed increments plus a positive Str modifier, at most 10.
 * @param {string} category
 * @param {number|null} thrown  Increments a hurled weapon lists.
 * @param {number} [strMod=0]
 * @returns {number}
 */
export function maxIncrements(category, thrown, strMod = 0) {
	if (thrown) return Math.min(10, thrown + Math.max(0, strMod));
	return SHORT_FIREARMS.includes(category) ? 5 : 10;
}

/** The usual penalty per range increment beyond the first (p349). */
export const RANGE_STEP = 2;

/**
 * The range penalty (p349): −2 per increment beyond the first, or −3 for a
 * mortar or rocket launcher (p317, module/rules/weapon-handling.js rangeStep).
 * @param {number} distance In feet.
 * @param {number|null} increment
 * @param {number} [step=RANGE_STEP] The penalty per increment.
 * @returns {{penalty: number, increments: number}}
 */
export function rangePenalty(distance, increment, step = RANGE_STEP) {
	if (!increment || !(distance > 0)) return { penalty: 0, increments: 1 };
	const increments = Math.max(1, Math.ceil(distance / increment));
	return { penalty: increments > 1 ? -step * (increments - 1) : 0, increments };
}

/**
 * Whether a target lies past a weapon's maximum range (p227, p349): more
 * increments away than the weapon reaches. A weapon with no increment has no
 * maximum range.
 * @param {number} increments The increments to the target.
 * @param {number|null} increment
 * @param {number} limit      The increments the weapon reaches (maxIncrements).
 * @returns {boolean}
 */
export function outOfRange(increments, increment, limit) {
	return Boolean(increment) && increments > limit;
}

/**
 * The recoil penalty (p227): with Strength below Recoil, −1 in Single-Shot
 * mode, or the difference in Burst and Full Auto. Brace adds 2 Str and both
 * hands on a 1-handed weapon add 4; Strafe doubles the penalty (p356, p349, p363).
 * @param {object} input
 * @param {number|null} input.recoil
 * @param {number} input.strength
 * @param {"S"|"B"|"F"} input.mode
 * @param {boolean} [input.braced=false]
 * @param {boolean} [input.twoHands=false]
 * @param {boolean} [input.strafe=false]
 * @returns {number}
 */
export function recoilPenalty({ recoil, strength, mode, braced = false, twoHands = false, strafe = false }) {
	if (!recoil) return 0;
	const effective = strength + (braced ? 2 : 0) + (twoHands ? TWO_HANDS_STRENGTH : 0);
	if (effective >= recoil) return 0;
	const penalty = mode === "S" ? -1 : effective - recoil;
	return strafe ? penalty * 2 : penalty;
}

/**
 * What a target's conditions give its attackers (p342–344): helpless gives
 * any attack from within Melee Range (the attacker's Reach) +4, pinned an
 * adjacent melee attack +4, and prone costs a ranged attack from a
 * non-adjacent attacker 2 (crouched 1).
 * @param {import("./conditions.js").ConditionModifiers["attackers"]|null|undefined} attackers The target's conditionModifiers().attackers.
 * @param {object} input
 * @param {boolean} input.adjacent In a square next to the target.
 * @param {boolean} [input.inMelee] Within the attacker's Reach, Melee Range (p329); `adjacent` when not given.
 * @param {boolean} input.ranged
 * @returns {number}
 */
export function targetAttackBonus(attackers, { adjacent, inMelee = adjacent, ranged }) {
	if (!attackers) return 0;
	return attackers.all + (inMelee ? attackers.inMelee ?? 0 : 0)
		+ (ranged ? attackers.ranged + (adjacent ? 0 : attackers.rangedFar) : attackers.melee + (adjacent ? attackers.adjacentMelee : 0));
}

/**
 * What the attacker's own conditions cost an attack (p342–344, p351): their
 * penalty with every attack, with melee and unarmed ones, and with attacks
 * keyed to an attribute (drunk's Dex and Wis), plus the underwater penalty,
 * which unarmed attacks don't take.
 * @param {import("./conditions.js").ConditionModifiers|null|undefined} conditions The attacker's conditionModifiers().
 * @param {object} input
 * @param {boolean} input.ranged
 * @param {string} input.attribute The attack's key attribute.
 * @param {string} input.kind      attackKind().
 * @param {number} [input.underwater=0] The underwater penalty, or 0 out of the water (underwaterPenalty).
 * @returns {number}
 */
export function attackConditionPenalty(conditions, { ranged, attribute, kind, underwater = 0 }) {
	const own = conditions ?? {};
	return (own.attack ?? 0) + (ranged ? 0 : own.meleeAttack ?? 0) + (own.attackAttributes?.[attribute] ?? 0)
		+ (kind === "unarmed" ? 0 : underwater);
}

/** What each modifier on an attack stands for; the chat card names them. */
export const ATTACK_MODIFIER_LABELS = Object.freeze([
	"bab", "attack", "attribute", "untrained", "range", "recoil", "intoMelee", "outOfMelee", "oneHand", "thrown", "inaccurate",
	"massive", "reach", "improvised", "aim", "brace", "flanking", "target", "conditions", "calledShot", "cheapShot", "convert",
	"volleys", "bounce", "size", "discretionary", "gear", "morale", "unnamed", "campaign", "quality", "ammo", "finalAttack", "guidance"
]);

/**
 * @typedef {object} AttackInput
 * @property {number} base             BAB for an agent, the Attack bonus for an NPC.
 * @property {number} attributeMod     The weapon category's key attribute (Table 4.77).
 * @property {{trained: boolean, penalty: number}} basics From attackBasics.
 * @property {"unarmed"|"melee"|"hurled"|"firearm"|"explosive"} kind
 * @property {string} [category]
 * @property {{code: string, param?: string}[]} [qualities]
 * @property {number|null} [errorRange] The weapon's printed error range top.
 * @property {number|null} [threatRange] The weapon's printed threat range bottom.
 * @property {string} [action="standardAttack"]
 * @property {string} [trick="none"]
 * @property {number} [volleys=1]
 * @property {object} [options]
 */

/**
 * Put an attack check together (p330–332, p345–363): the modifiers and how
 * they stack, the threat and error ranges, and what activating a critical
 * costs. Options the dialog asks for:
 * - `range` (penalty), `recoil` (penalty), `intoMelee`, `outOfMelee`;
 * - `aim`, `brace`, `twoHands` (a 1-handed weapon), `oneHand` (a 2-handed one), `thrown` (hands of a thrown melee weapon);
 * - `improvised`, `convert`, `reachAdjacent`, `strength` (for massive);
 * - `calledShot` ({armor: "", "P", "M" or "F", helmet}), `surfaces` (Bounce);
 * - `flanking`, `target` (what the target's conditions give attackers), `conditions` (the attacker's own penalties);
 * - `size`, `discretionary`, `gear`, `morale`, `unnamed`, `threatIncrease`, `errorIncrease`;
 * - `errorToOne`, a cut to the error range that never takes it below 1 (Bombard, Explosive, Grenade and Guided Weapon
 *   Basics, p176–183), from the range the rest leaves;
 * - `finalPenalty`, and `finalFrom` (a FINAL_ATTACK key), what a final attack comes from;
 * - `campaign`, what a campaign quality adds to every attack (subtle's −1, p410);
 * - `feats`, feats' and class abilities' modifiers, and `effects`, their effects on the attack
 *   (module/rules/feat-rules.js EFFECTS): aimBonus, flankBonus, noIntoMeleePenalty, noOutOfMeleePenalty,
 *   calledShotPenalty, cheapShotPenalty, bouncePenalty (each taken off the penalty, never past 0), and freeTricks
 *   (tricks with no penalty or wider error range at all).
 * @param {AttackInput} input
 */
export function assembleAttack({
	base, attributeMod, basics, kind, qualities = [], errorRange = null, threatRange = null,
	action = "standardAttack", trick = "none", volleys = 1, options = {}
}) {
	const has = (code) => qualities.some((quality) => quality.code === code);
	// A thrown melee weapon is a ranged attack: range increments, melee fire and flanking's +1 (p303, p330, p343).
	const ranged = kind === "firearm" || kind === "hurled" || kind === "explosive" || Boolean(options.thrown);
	const calledShot = trick === "calledShot" ? options.calledShot ?? {} : null;
	const surfaces = trick === "bounce" ? Math.max(0, options.surfaces ?? 0) : 0;
	const autofire = action === "autofire";
	const feat = options.effects ?? {};
	// Autofire Mastery's Burst and Caustic's verbal Cheap Shot cost nothing (p182, p20).
	const freeTrick = (feat.freeTricks ?? []).includes(trick);
	// A feat's cut to a penalty brings it toward 0, never past it.
	const eased = (penalty, cut) => (penalty < 0 ? Math.min(0, penalty + Math.max(0, cut ?? 0)) : penalty);
	const intoMelee = ranged && options.intoMelee && !feat.noIntoMeleePenalty;
	const outOfMelee = ranged && options.outOfMelee && !feat.noOutOfMeleePenalty;

	const stacked = stackModifiers([
		{ label: options.npc ? "attack" : "bab", value: base },
		{ label: "attribute", value: attributeMod },
		{ label: "untrained", value: basics.trained ? 0 : basics.penalty },
		// Named for what shortened it, a heavy load's throw (F-042).
		{ label: "range", value: ranged ? options.range ?? 0 : 0, ...(options.rangeName ? { name: options.rangeName } : {}) },
		{ label: "recoil", value: kind === "firearm" ? options.recoil ?? 0 : 0 },
		{ label: "intoMelee", value: intoMelee ? MELEE_FIRE.penalty : 0 },
		{ label: "outOfMelee", value: outOfMelee ? MELEE_FIRE.penalty : 0 },
		{ label: "oneHand", value: options.oneHand ? eased(ONE_HAND_PENALTY, feat.oneHandPenalty) : 0 },
		{ label: "thrown", value: options.thrown ? THROWN_MELEE_PENALTY[options.thrown] ?? 0 : 0 },
		{ label: "inaccurate", value: has("INA") ? -Math.abs(qualityValue(qualities, "INA") ?? 0) : 0 },
		{ label: "massive", value: has("MAS") && (options.strength ?? 10) <= MASSIVE_STRENGTH ? MASSIVE_PENALTY : 0 },
		// The reach quality's −5 comes with the Reach it lends, on a trained attack, against an adjacent target (p304;
		// F-062): `reachAdjacent` is a target in the square next to the attacker, not one anywhere in Reach.
		{ label: "reach", value: has("RCH") && basics.trained && options.reachAdjacent && !feat.noReachPenalty ? REACH_ADJACENT_PENALTY : 0 },
		{ label: "improvised", type: "gear", value: options.improvised && !feat.noImprovisedPenalty ? IMPROVISED.attack : 0 },
		// Aim and Brace are unnamed and stack; Aim helps Standard Attacks, Brace those and Autofire (p356).
		{ label: "aim", value: options.aim && action === "standardAttack" ? AIM_BONUS + (feat.aimBonus ?? 0) : 0 },
		{ label: "brace", value: options.brace && (action === "standardAttack" || autofire) ? BRACE_BONUS : 0 },
		{ label: "flanking", value: options.flanking ? FLANKING_BONUS[ranged ? "ranged" : "melee"] + (feat.flankBonus ?? 0) : 0 },
		{ label: "target", value: options.target ?? 0 },
		{ label: "conditions", value: options.conditions ?? 0 },
		{
			label: "calledShot",
			value: calledShot ? eased((CALLED_SHOT_PENALTY[calledShot.armor ?? ""] ?? 0) + (calledShot.helmet ? CALLED_SHOT_HELMET : 0), feat.calledShotPenalty) : 0
		},
		{ label: "cheapShot", value: trick === "cheapShot" && !freeTrick ? eased(CHEAP_SHOT.attack, feat.cheapShotPenalty) : 0 },
		{ label: "convert", value: options.convert && !feat.freeConvert ? CONVERT_PENALTY : 0 },
		{ label: "volleys", value: autofire ? AUTOFIRE.penalty * volleys : 0 },
		{ label: "bounce", value: eased(BOUNCE_PENALTY * surfaces, feat.bouncePenalty) },
		{ label: "size", type: "size", value: options.size ?? 0 },
		{ label: "discretionary", type: "discretionary", value: options.discretionary ?? 0 },
		{ label: "gear", type: "gear", value: options.gear ?? 0 },
		{ label: "morale", type: "morale", value: options.morale ?? 0 },
		{ label: "unnamed", value: options.unnamed ?? 0 },
		{ label: "campaign", value: options.campaign ?? 0 },
		// An NPC quality's penalty, such as diurnal's −4 at night (p449).
		{ label: "quality", value: options.quality ?? 0 },
		// Special ammunition: shot's +1, a tracer's gear bonus with Autofire, match grade's calculated shot (p323).
		...(options.ammo ?? []).map((modifier) => ({ label: "ammo", ...modifier })),
		{ label: "finalAttack", value: action === "finalAttack" ? options.finalPenalty ?? 0 : 0 },
		// A terminal-guided weapon's Aim actions (p302).
		{ label: "guidance", value: options.guidance ?? 0 },
		// A forte with the weapon's proficiency (p30), Weapon Focus's too (p178).
		{ label: "forte", value: options.forte ?? 0 },
		// Feats' and class abilities' modifiers, each with its source's name (module/rules/feat-rules.js).
		...(options.feats ?? [])
	]);

	// Ranges: the weapon's, widened by the action (but not a free trick), being untrained, melee fire and improvising
	// (p330–332, p354). A final attack takes what the action it comes from gives (FINAL_ATTACK).
	const trickError = freeTrick ? 0 : (ACTIONS[trick]?.error ?? 0);
	const finalError = action === "finalAttack" ? FINAL_ATTACK[options.finalFrom]?.error ?? 0 : 0;
	const actionError = (ACTIONS[action]?.error ?? 0) + finalError + (trick !== "none" ? trickError * (trick === "bounce" ? Math.max(1, surfaces) : 1) : 0);
	const error = Math.max(0, narrowedError((errorRange ?? BASE_ERROR)
		+ actionError
		+ (basics.trained ? 0 : UNTRAINED_ERROR + (proficiencyAction(action, trick) ? UNTRAINED_ERROR : 0))
		+ (intoMelee ? MELEE_FIRE.error : 0)
		+ (outOfMelee ? MELEE_FIRE.error : 0)
		+ (options.improvised ? IMPROVISED.error : 0)
		+ (options.errorIncrease ?? 0), Math.max(0, options.errorToOne ?? 0)));
	// Accurized and superior accuracy widen the threat range for trained, aimed (and braced) attacks (p303–304).
	const aimed = basics.trained && options.aim;
	const threatIncrease = (options.threatIncrease ?? 0) + (aimed && has("ACC") ? 1 : 0) + (aimed && options.brace && has("SPA") ? 1 : 0);
	const threat = (threatRange ?? BASE_THREAT) - threatIncrease;

	return {
		bonus: stacked.total,
		modifiers: stacked.modifiers,
		threat,
		error,
		// Dependable and unreliable change what an error costs the opponent (p303–304).
		errorCost: Math.max(0, 1 + (has("DEP") ? 1 : 0) - (has("UNR") ? 1 : 0)),
		shots: shotsUsed({ action, trick, volleys, gatling: has("GAT"), twoRound: has("2RB"), volleyShots: options.volleyShots ?? 0 })
	};
}

/**
 * Whether Cover Fire reaches its opponent: within half the weapon's maximum range (p358).
 * @param {number|null} feet How far off they are; null unknown.
 * @param {number|null} maxFeet The weapon's maximum range; null or 0 when it has none.
 * @returns {boolean|null} Null while the distance is unknown.
 */
export function coverFireInRange(feet, maxFeet) {
	if (!maxFeet) return true;
	return feet === null ? null : feet <= maxFeet / 2;
}

/**
 * Shots an attack uses (Table 5.15): 1 for a Standard Attack or a final
 * attack, 2 more for a burst, 3 per Autofire volley (25 with gatling), 3 per
 * square strafed, 5 for Cover Fire and Suppressive Fire, none for unarmed
 * actions. `volleys` counts Autofire's volleys or Strafe's squares. `volleyShots` is the shots a volley or square uses
 * with a weapon that says so: an automatic grenade launcher's 1, not 3 (Table 4.57 Ω, p272). The note changes only
 * what a volley uses, so the shots Autofire and Strafe need left and their third-of-the-shots limit stand (p356, p362).
 * @param {object} input
 * @returns {number}
 */
export function shotsUsed({ action = "standardAttack", trick = "none", volleys = 1, gatling = false, twoRound = false, volleyShots = 0 }) {
	if ((action === "autofire" || action === "strafe") && volleyShots > 0) return volleys * volleyShots;
	if (action === "autofire") return volleys * (gatling ? AUTOFIRE.gatlingShots : AUTOFIRE.shots);
	if (action === "strafe") return volleys * ACTIONS.strafe.shots;
	const base = ACTIONS[action]?.shots ?? 0;
	// A two-round burst weapon's Burst spends 1 more round, not 2 (2RB, Bag Full of Guns: This Is My Gun p3; F-063).
	if (trick === "burst" && twoRound) return base + ACTIONS.twoShotBurst.shots;
	return base + (trick === "burst" || trick === "twoShotBurst" ? ACTIONS[trick].shots : 0);
}

/**
 * The subdual damage a punishing weapon deals its shooter (PUN, Bag Full of Guns: This Is My Gun p3, Dragon's Fury p3;
 * F-063): 4 less their Strength modifier a shot, never below 0. No armor or ability reduces it.
 * @param {number} strengthModifier
 * @param {number} shots
 * @returns {number}
 */
export const punishingSubdual = (strengthModifier, shots) => Math.max(0, 4 - strengthModifier) * Math.max(0, shots);

/**
 * A submersible weapon underwater (SUB, Bag Full of Guns: Red Heat p3; F-063): the underwater attack penalty halved,
 * rounded down; any kind of attack allowed; submerged targets up to 5 range increments away (half increments below
 * the depth in brackets, which the map doesn't hold); and no Autofire, Strafe or Burst.
 */
export const SUBMERSIBLE = Object.freeze({ increments: 5, barredActions: Object.freeze(["autofire", "strafe"]), barredTricks: Object.freeze(["burst"]) });

/**
 * The underwater attack penalty with a submersible weapon: halved, rounded down (SUB; F-063).
 * @param {number} penalty underwaterPenalty's, 0 or below.
 * @returns {number}
 */
export const submersiblePenalty = (penalty) => -Math.floor(Math.abs(penalty || 0) / 2);

/**
 * Whether a target stands inside a minimum range weapon's arming distance (MIN, Bag Full of Guns: This Is My Gun p3;
 * F-063): its rounds arm only past the feet in brackets, so a closer target takes half damage, rounded down, at least 1.
 * An unknown distance isn't counted.
 * @param {number|null} feet To the target.
 * @param {string} param The quality's brackets, e.g. "10 ft.".
 * @returns {boolean}
 */
export function insideMinimumRange(feet, param) {
	const minimum = Number.parseFloat(String(param ?? ""));
	return Number.isFinite(minimum) && minimum > 0 && feet > 0 && feet < minimum;
}

/**
 * The most Autofire volleys a weapon with some shots left may fire (p356):
 * none below 6 shots, and at most 10 and a third of the shots left. A
 * gatling's volleys are 25 shots each (p303), so its shots must also cover
 * them; all three limits apply, and whichever is tightest wins.
 * @param {number} shots
 * @param {boolean} [gatling=false]
 * @returns {number}
 */
export function maxVolleys(shots, gatling = false) {
	if (!(shots >= AUTOFIRE.minShots)) return 0;
	const third = Math.floor(shots / AUTOFIRE.shots);
	const covered = gatling ? Math.floor(shots / AUTOFIRE.gatlingShots) : Infinity;
	return Math.max(0, Math.min(AUTOFIRE.maxVolleys, third, covered));
}

/**
 * The most squares a Strafe may cover with some shots left (p362): a third
 * of them, at most 10, and none below 9 shots.
 * @param {number} shots
 * @returns {number}
 */
export function maxSquares(shots) {
	if (shots < STRAFE.minShots) return 0;
	return Math.min(STRAFE.maxSquares, Math.floor(shots / ACTIONS.strafe.shots));
}

/**
 * One Strafe check against each target in its chain of squares (p363): each
 * target's Defense rises by 2 per square along the chain, empty ones
 * included, and each target hit takes the attack's damage once. Each target
 * keeps its own cover and range penalty (p347, p349): the one check is made
 * without a range penalty, and each target's penalty raises its DC instead.
 * A gatling lands 1 more hit per 5 over a target's Defense (p303).
 * @param {number} result The attack's result.
 * @param {{square: number, defense: number, cover?: number, range?: number}[]} targets
 *   `range` is the range penalty at that target's distance (0 or less).
 * @param {object} [options]
 * @param {boolean} [options.gatling=false]
 * @returns {{square: number, dc: number, hit: boolean, hits: number}[]} In the same order.
 */
export function strafeHits(result, targets, { gatling = false, step = STRAFE.defenseStep } = {}) {
	return targets.map(({ square, defense, cover = 0, range = 0 }) => {
		// Autofire Supremacy makes each square's step +1 (p182).
		const dc = defense + cover + step * Math.max(1, square) - Math.min(0, range);
		const hit = result >= dc;
		return { square, dc, hit, hits: hit ? 1 + (gatling ? Math.floor((result - dc) / AUTOFIRE.gatlingSpreadStep) : 0) : 0 };
	});
}

/**
 * A Strafe's chain with each target once for every strafed square it stands in (p363; M150): a target across 2 squares
 * of the chain is attacked at both, the second a square further along. Sorted by square.
 * @template {{square: number, spans?: number}} T
 * @param {T[]} entries Each target's first square, and how many of the chain's squares it stands in (1 by default).
 * @returns {(T & {pass: number})[]} `pass`: 0 for a target's first square, 1 for its next, and so on.
 */
export function strafeSquares(entries) {
	return entries.flatMap((entry) => Array.from({ length: Math.max(1, Math.trunc(entry.spans ?? 1)) }, (_, pass) => ({ ...entry, square: entry.square + pass, pass })))
		.sort((a, b) => a.square - b.square);
}

/**
 * The Will save DC against Cover Fire (p358): 10 + the attacker's ranged attack bonus.
 * @param {number} attackBonus
 * @returns {number}
 */
export function coverFireDc(attackBonus) {
	return COVER_FIRE.baseDc + attackBonus;
}

/**
 * Several multipliers on one value (p331): they don't multiply one another but add, less 1 for each past the first, so
 * ×2 and ×5 make ×6 and ×2 and ×2 make ×3. A fraction (Opportunist's ½, a shuriken's Strafe) isn't a multiplier in that
 * sense and still scales the result.
 * @param {number[]} list
 * @returns {number}
 */
export function combineMultipliers(list) {
	const values = (list ?? []).map(Number).filter((value) => Number.isFinite(value) && value > 0);
	const up = values.filter((value) => value > 1).reduce((total, value) => total + value - 1, 1);
	return values.filter((value) => value < 1).reduce((total, value) => total * value, up);
}

/**
 * A hit's damage formula with what beating Defense adds (p182, p187): Impale's +1 for each `perMargin` points over,
 * then One-Two's double damage at `doubleAt` or more over. Flat damage goes on before the multiplier and rolled bonuses
 * after it (p331), so when the damage's parts are known (`core`, its multiplier `scale` and the rolled `after`), Impale
 * joins the core and One-Two's ×2 joins the multipliers already on it, leaving sneak and bonus dice single.
 * @param {string} formula
 * @param {number|null} margin Result − Defense, or null when it isn't known (a Strafe, a hit on cover).
 * @param {object} [options]
 * @param {number} [options.perMargin=0]
 * @param {number} [options.doubleAt=0]
 * @param {string} [options.core] The base damage with its flat bonuses, before any multiplier.
 * @param {number} [options.scale=1] The multiplier on the core.
 * @param {string} [options.after=""] The rolled bonuses after it, each led by " + ".
 * @returns {string}
 */
export function marginDamage(formula, margin, { perMargin = 0, doubleAt = 0, core, scale = 1, after = "" } = {}) {
	if (!formula || margin == null || margin < 0) return formula;
	const extra = perMargin > 0 ? Math.floor(margin / perMargin) : 0;
	const doubles = doubleAt > 0 && margin >= doubleAt;
	if (!core) {
		let text = formula;
		if (extra) text = `${text} + ${extra}`;
		if (doubles) text = `(${text}) * 2`;
		return text;
	}
	if (!extra && !doubles) return formula;
	let text = extra ? `${core} + ${extra}` : core;
	const total = doubles ? combineMultipliers([scale, 2]) : scale;
	if (total > 1) text = `(${text}) * ${total}`;
	return `${text}${after}`;
}

/**
 * Hits from one attack check (p356–357): a Burst lands 1, 2 at 5 over
 * Defense and 3 at 10 over; Autofire lands 1 plus 1 per 4 over (per 2 with
 * gatling), at most one per volley. A gatling's final attack through
 * Suppressive Fire lands 1 more per 5 over (p303).
 * @param {object} input
 * @param {number} input.margin   Result − Defense; negative misses.
 * @param {string} [input.action="standardAttack"]
 * @param {string} [input.trick="none"]
 * @param {number} [input.volleys=1]
 * @param {boolean} [input.gatling=false]
 * @param {string|null} [input.finalFrom] What a final attack comes from.
 * @returns {number}
 */
export function hitsFor({ margin, action = "standardAttack", trick = "none", volleys = 1, gatling = false, finalFrom = null, autofireStep = null, twoRound = false }) {
	if (margin < 0) return 0;
	if (action === "autofire") {
		// Autofire Supremacy lands 1 more hit per 3 points instead (p182).
		const step = gatling ? AUTOFIRE.gatlingStep : autofireStep ?? AUTOFIRE.step;
		return Math.min(Math.max(1, volleys), 1 + Math.floor(margin / step));
	}
	if (action === "finalAttack" && finalFrom === "suppressiveFire" && gatling) return 1 + Math.floor(margin / AUTOFIRE.gatlingSpreadStep);
	// A two-round burst can't land a third hit (2RB, Bag Full of Guns: This Is My Gun p3; F-063).
	if (trick === "burst" && twoRound) return margin >= 5 ? 2 : 1;
	if (trick === "burst") return margin >= 10 ? 3 : margin >= 5 ? 2 : 1;
	if (trick === "twoShotBurst") return margin >= 5 ? 2 : 1;
	return 1;
}

/**
 * @typedef {object} AttackResult
 * @property {number} result
 * @property {boolean|null} hit    Null while the Defense is unknown.
 * @property {boolean} coverHit    Missed only because of cover, so the cover takes the hit (p347).
 * @property {number} margin       Result − Defense with cover.
 * @property {boolean} threat
 * @property {boolean} error
 * @property {boolean} triumph     75 or more, which counts as a 1-die critical hit (p333).
 */

/**
 * The outcome of an attack check (p329–333). There's no result cap, no
 * automatic hit on a 20 or miss on a 1, and a negative result is an error.
 * @param {object} input
 * @param {number} input.natural
 * @param {number} input.bonus
 * @param {number} input.threat
 * @param {number} input.error
 * @param {number|null} input.defense The target's Defense without cover.
 * @param {number} [input.cover=0]    Cover's Defense bonus.
 * @param {number} [input.boost=0]
 * @returns {AttackResult}
 */
export function resolveAttack({ natural, bonus, threat, error, defense, cover = 0, boost = 0 }) {
	const dc = defense == null ? null : defense + cover;
	const outcome = resolveCheck({ natural, bonus, cap: null, threat, error, dc, boost });
	return {
		result: outcome.result,
		hit: outcome.success,
		coverHit: coverTakesHit({ result: outcome.result, defense, cover, hit: outcome.success }),
		margin: dc == null ? 0 : outcome.result - dc,
		threat: outcome.threat,
		error: outcome.error,
		triumph: outcome.result >= TRIUMPH_RESULT && outcome.success !== false
	};
}

/**
 * Whether the cover takes an attack (p347): one that misses only because of
 * the cover's Defense bonus, and behind total cover any attack that would
 * hit, which must get through the cover first.
 * @param {object} input
 * @param {number} input.result
 * @param {number|null} input.defense The target's Defense without cover.
 * @param {number} input.cover        Cover's Defense bonus.
 * @param {boolean|null} input.hit    Whether the attack beat Defense with cover.
 * @returns {boolean}
 */
export function coverTakesHit({ result, defense, cover, hit }) {
	if (defense == null || !(cover > 0) || result < defense) return false;
	return hit !== true || totalCover(cover);
}

/**
 * Whether a cover bonus is total cover's (p347).
 * @param {number} cover Cover's Defense bonus.
 * @returns {boolean}
 */
export const totalCover = (cover) => cover >= COVER[4].defense;

/**
 * The dice a critical hit's effect counts (p331, p333, p340, p449–450):
 * activating it buys a 1-die critical, and each die spent past the price
 * makes it one die bigger. Extra dice a henchman, mastermind, heavy armor or
 * a big item demand go into the price, not the effect; a laser's free
 * activation still counts as 1 die. A Triumph's critical comes free, and
 * every die spent on it adds.
 * @param {object} input
 * @param {number} input.threatDice Dice spent on the threat.
 * @param {number} input.threatCost What activating it costs.
 * @param {number} [input.free=0]   Free dice: a Triumph's, or bloodbath's (p333, p408).
 * @returns {number}
 */
export function criticalEffectDice({ threatDice, threatCost, free = 0 }) {
	if (free > 0) return free + Math.max(0, threatDice);
	if (threatDice < threatCost) return 0;
	return 1 + Math.max(0, threatDice - threatCost);
}

/**
 * A damage formula with fewer of its dice: laser damage loses one per range
 * increment past the first (p340). The first dice term shrinks; a formula
 * without one is left alone, and it never drops below 1 die.
 * @param {string} formula
 * @param {number} increments The increment the target is in.
 * @returns {string}
 */
export function laserDamage(formula, increments) {
	const drop = Math.max(0, Math.trunc(increments) - 1);
	if (!drop) return formula;
	return String(formula).replace(/(\d+)d(\d+)/i, (_match, count, faces) => `${Math.max(1, Number(count) - drop)}d${faces}`);
}

/**
 * Grid squares between two tokens' footprints, edge to edge (0 when
 * adjacent or overlapping), as rectangles in squares.
 * @param {{x: number, y: number, w: number, h: number}} a
 * @param {{x: number, y: number, w: number, h: number}} b
 * @returns {number}
 */
export function squaresApart(a, b) {
	const gapX = Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w));
	const gapY = Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h));
	return Math.max(gapX, gapY);
}

/**
 * Whether an ally stands directly opposite an attacker across their target
 * (p343): the line from the attacker through the target's middle runs on
 * into the ally's square. Points are centers; `width` is how far from that
 * line still counts, half the target's width and half a square.
 * @param {object} input
 * @param {{x: number, y: number}} input.attacker
 * @param {{x: number, y: number}} input.target
 * @param {{x: number, y: number}} input.ally
 * @param {number} input.width
 * @returns {boolean}
 */
export function standsOpposite({ attacker, target, ally, width }) {
	const dx = target.x - attacker.x;
	const dy = target.y - attacker.y;
	const length = Math.hypot(dx, dy);
	if (!length) return false;
	const vx = ally.x - target.x;
	const vy = ally.y - target.y;
	const along = (vx * dx + vy * dy) / length;
	const across = Math.abs(vx * dy - vy * dx) / length;
	return along > 0 && across <= width;
}

/**
 * Action dice to activate a threat as a critical hit (p331, p340, p226): 1,
 * 1 fewer for laser damage (at least 0), or by Size against an item.
 * @param {object} input
 * @param {string[]} [input.types=["lethal"]]
 * @param {string|null} [input.itemSize] The target's Size when it's an item or vehicle.
 * @returns {number}
 */
export function threatCost({ types = ["lethal"], itemSize = null }) {
	const base = itemSize ? itemCriticalCost(itemSize) : 1;
	return Math.max(0, base - (types.includes("laser") ? 1 : 0));
}

/**
 * What a critical injury costs a special character's attacker (p331):
 * 2 dice while they have vitality, 1 once it's gone. Bulletproof adds a die
 * and gritty takes one off (p408–409), but a critical always takes 1.
 * @param {number} vitality
 * @param {number} [change=0] The campaign's change to the price.
 * @returns {number}
 */
export function injuryPrice(vitality, change = 0) {
	return Math.max(1, (vitality > 0 ? 2 : 1) + change);
}

/**
 * What a critical hit may do to its target (p331): a special character with
 * vitality takes the damage to wounds (1 die) or, when it tops their
 * Constitution, a critical injury instead (2 dice); one out of vitality
 * takes a critical injury on top for 1 die; a standard character fails 1
 * Damage save per die, up to 4; an item's failed saves double. Bulletproof
 * and gritty change the injury's price (injuryPrice).
 * @param {object} input
 * @param {number} input.dice      The critical's dice (criticalEffectDice).
 * @param {"special"|"standard"|"item"} input.target
 * @param {number} [input.damage=0]
 * @param {number} [input.con=10]
 * @param {number} [input.vitality=0]
 * @param {number} [input.injuryCost=0] The campaign's change to a critical injury's price.
 * @returns {{toWounds: boolean, injury: "choice"|"extra"|null, failures: number, doubled: boolean}}
 */
export function criticalEffect({ dice, target, damage = 0, con = 10, vitality = 0, injuryCost = 0 }) {
	const none = { toWounds: false, injury: null, failures: 0, doubled: false };
	if (!(dice > 0)) return none;
	if (target === "standard") return { ...none, failures: Math.min(4, dice) };
	if (target === "item") return { ...none, doubled: true };
	const price = injuryPrice(vitality, injuryCost);
	if (vitality <= 0) return { ...none, toWounds: true, injury: dice >= price ? "extra" : null };
	return { ...none, toWounds: true, injury: dice >= price && damage > con ? "choice" : null };
}

/**
 * Table 5.4: Critical Miss Effects (p332). Each row: the dice the opponent
 * spends, the error range the attack must have at least (its top), and the
 * effect. The opponent triggers one effect per error.
 */
export const CRITICAL_MISSES = Object.freeze({
	unarmed: [
		{ dice: 1, min: 1, key: "trip" },
		{ dice: 2, min: 1, key: "scenery1d6" },
		{ dice: 3, min: 2, key: "disoriented" },
		{ dice: 4, min: 3, key: "scenery2d6" }
	],
	melee: [
		{ dice: 1, min: 1, key: "dropWeapon" },
		{ dice: 2, min: 1, key: "stuck" },
		{ dice: 3, min: 2, key: "broken" },
		{ dice: 4, min: 3, key: "destroyedSelf" }
	],
	hurled: [
		{ dice: 1, min: 1, key: "dropWeapon" },
		{ dice: 2, min: 1, key: "wild" },
		{ dice: 2, min: 2, key: "hitsAdjacent" },
		{ dice: 3, min: 2, key: "broken" },
		{ dice: 4, min: 3, key: "hitsNearby" },
		{ dice: 4, min: 3, key: "dropExplosive" }
	],
	firearm: [
		{ dice: 1, min: 1, key: "dud" },
		{ dice: 2, min: 1, key: "jam" },
		{ dice: 2, min: 2, key: "hitsAdjacent" },
		{ dice: 3, min: 2, key: "broken" },
		{ dice: 4, min: 3, key: "hitsNearby" },
		{ dice: 4, min: 3, key: "chamberExplosion" }
	]
});

/**
 * Whether an action, or the trick made with it, has the Proficiency tag (Table 5.15, p354), which doubles its time and
 * widens its untrained error range without the proficiency.
 * @param {string} action A key of ACTIONS.
 * @param {string} [trick="none"] The trick's key of ACTIONS, if any.
 * @returns {boolean}
 */
export const proficiencyAction = (action, trick = "none") => [action, trick].some((key) => (ACTIONS[key]?.tags ?? []).includes("PRF"));

/** The critical miss rows that hit someone other than the target (Table 5.4, p332). */
export const STRAY_MISSES = Object.freeze(["hitsAdjacent", "hitsNearby"]);

/**
 * The critical miss effects the opponent may choose from, having spent some
 * dice on an error: the worst row those dice reach that the attack's error
 * range allows (p332). The price shifts the rows (p303–304): a dependable
 * weapon's extra die buys nothing more, and an unreliable weapon's free
 * activation is worth a die, so each die spent on it reaches a row higher.
 * Counter-Terrorist's Safe Attack makes the rows that hit someone other than the target cost 2 dice more (p71). A
 * weapon with safe action can't explode from a critical failure, so it has no chamber explosion row (p304; M151).
 * @param {string} kind       From attackKind; explosives use the hurled rows.
 * @param {number} dice       Dice spent.
 * @param {number} error      The attack's error range top.
 * @param {number} [cost=1]   What activating the error cost.
 * @param {number} [strayCost=0] Dice more for the rows that hit someone else.
 * @param {object} [options]
 * @param {boolean} [options.safe=false] The weapon has the safe action quality.
 * @returns {{dice: number, min: number, key: string}[]}
 */
export function criticalMissOptions(kind, dice, error, cost = 1, strayCost = 0, { safe = false } = {}) {
	const rows = (CRITICAL_MISSES[kind === "explosive" ? "hurled" : kind] ?? []).filter((row) => !(safe && row.key === "chamberExplosion"));
	const reach = Math.max(0, dice + 1 - cost);
	const price = (row) => row.dice + (STRAY_MISSES.includes(row.key) ? Math.max(0, strayCost) : 0);
	const allowed = rows.filter((row) => price(row) <= reach && error >= row.min);
	// The rows at the highest price reached, Safe Attack's raised prices included: 4 dice buy the hit beside the
	// target it makes cost 2 more (p71; F-313). The table's last row is "4 or more", so its rows stay once reached.
	const top = Math.max(0, ...allowed.map(price));
	const last = Math.max(0, ...rows.map((row) => row.dice));
	return allowed.filter((row) => price(row) === top || (row.dice === last && top >= last));
}

/**
 * A character's Defense against one attack, with any dodge bonus from
 * outside their own Defense, such as an Anticipate's against this attacker
 * (p356). Laser damage and gatling Autofire ignore dodge bonuses (p340,
 * p303); flechette halves the dodge and Size bonuses, rounded down (p322).
 * Only bonuses are lost, not penalties.
 * @param {{total: number, dodge?: number, size?: number}} defense
 * @param {object} [options]
 * @param {boolean} [options.ignoreDodge=false]
 * @param {boolean} [options.halveDodgeSize=false]
 * @param {number} [options.extraDodge=0]
 * @param {boolean} [options.doubleDodge=false] The dodge bonus left counts twice (Turning Punch, p187).
 * @returns {number}
 */
export function attackDefense(defense, {
	ignoreDodge = false, halveDodgeSize = false, halveDodge = false, halveSize = false, extraDodge = 0, doubleDodge = false
} = {}) {
	const extra = Math.max(0, extraDodge);
	const dodge = Math.max(0, defense.dodge ?? 0) + extra;
	const size = Math.max(0, defense.size ?? 0);
	// Halving a bonus rounds it down, so this much of it goes. A feat may halve the dodge or the Size bonus alone
	// (Shifting Stance, Sharpshooter Basics, p184, p188); a halved dodge rounds up for them, as they say.
	const halved = (bonus, halve, up = false) => (halve ? bonus - (up ? Math.ceil(bonus / 2) : Math.floor(bonus / 2)) : 0);
	const dodgeLost = ignoreDodge ? dodge : Math.max(halved(dodge, halveDodgeSize), halved(dodge, halveDodge, true));
	return defense.total + extra - dodgeLost - halved(size, halveDodgeSize || halveSize) + (doubleDodge ? dodge - dodgeLost : 0);
}

/**
 * The Dex bonus a character's Defense loses against an attacker they're
 * vulnerable to, when it was worked out without that (p344); their dodge
 * bonuses go as attackDefense's `ignoreDodge` takes them. A fixated character
 * is vulnerable to all but their focus (p343).
 * @param {{mod?: number}} defense As defenseParts gives it.
 * @returns {number} At most 0.
 */
export function exposedDex(defense) {
	return -Math.max(0, defense?.mod ?? 0);
}

/**
 * Which of a character's stacked cover a hit on it strikes (p347): the GC rolls, the page's example a d6 with 1–2 the
 * personal cover, 3–4 the scenery and 5–6 both, the damage then passing the scenery before the personal cover.
 */
export const COVER_STRUCK = Object.freeze({ die: "1d6", personal: 2, scenery: 4 });

/**
 * The cover a hit on stacked cover strikes, in the order the damage meets it (p347).
 * @param {number} roll The d6.
 * @returns {("scenery"|"personal")[]}
 */
export function coverStruck(roll) {
	if (roll <= COVER_STRUCK.personal) return ["personal"];
	if (roll <= COVER_STRUCK.scenery) return ["scenery"];
	return ["scenery", "personal"];
}

/**
 * Whether a hit on a target's cover may land on a person standing in it (p347): personal cover is someone between the
 * shooter and the target, such as a hostage, so with only scenery there (a wall) the cover is the scenery alone, and a
 * selected token can't take the hit for it. A card from before the parts were kept doesn't know, and leaves it open.
 * @param {{personal: number, scenery: number}|null|undefined} parts The cover's parts, in quarters.
 * @returns {boolean}
 */
export function holdsPersonalCover(parts) {
	if (!parts) return true;
	return (Number(parts.personal) || 0) > 0;
}

/**
 * The "unaware of any enemy" choice an attack from hiding offers (p344; M142): an attacker hidden from a target within
 * their Reach has them flanked, and a target who doesn't know any enemy is present is vulnerable for that attack too.
 * Whether the target knows is the GC's call; the box starts ticked when no started combat holds the target, since a
 * fight under way means they know.
 * @param {object} input
 * @param {boolean} input.hidden The attacker is hidden from the target.
 * @param {boolean} input.withinReach The target stands within the attacker's Reach.
 * @param {boolean} [input.fighting=false] A started combat holds the target.
 * @returns {{shown: boolean, ticked: boolean}}
 */
export function unawareChoice({ hidden, withinReach, fighting = false }) {
	const shown = Boolean(hidden) && Boolean(withinReach);
	return { shown, ticked: shown && !fighting };
}

/**
 * The side a token's disposition puts it on: friendly 1, neutral 0, and
 * hostile or secret −1, since a secret token is a hostile one the players
 * can't see as such.
 * @param {number|null|undefined} disposition
 * @returns {number}
 */
export const dispositionSide = (disposition) => Math.sign(disposition ?? 0);

/**
 * Whether two dispositions are on opposing sides: one friendly and the other
 * hostile (or secret). Neutral tokens oppose no one.
 * @param {number|null|undefined} a
 * @param {number|null|undefined} b
 * @returns {boolean}
 */
export const opposedSides = (a, b) => dispositionSide(a) * dispositionSide(b) < 0;

/**
 * Whether two dispositions are on the same side: both friendly, or both hostile (or secret). Neutral tokens are on no
 * side, so never a teammate's.
 * @param {number|null|undefined} a
 * @param {number|null|undefined} b
 * @returns {boolean}
 */
export const sameSide = (a, b) => dispositionSide(a) !== 0 && dispositionSide(a) === dispositionSide(b);

/**
 * What seeing, or not seeing, adds to a target's Defense against an attack
 * (p342–344, p353): whatever the attacker's own conditions add (blinded's +8),
 * the same +8 when an attacker who isn't blinded still can't see this target
 * (an invisible one, or anyone while fixated on someone else), and smoke
 * between them, counted once at its thickest (Table 5.14). An attacker who sees close by other means is never
 * blinded against this target (Night Training within 10 ft., p209; M75): neither blinded's +8 nor the unseen
 * target's counts, though the smoke still does.
 * @param {{active?: string[], targetDefense?: number, smoke?: number}|null} attacker The attacker's condition modifiers.
 * @param {{active?: string[], smoke?: number}|null} target The target's.
 * @param {object} [options]
 * @param {boolean} [options.onFocus=false] The target is what fixated the attacker.
 * @param {boolean} [options.closeSight=false] The attacker is never blinded against this target.
 * @returns {number}
 */
export function sightDefense(attacker, target, { onFocus = false, closeSight = false } = {}) {
	const has = (mods, id) => (mods?.active ?? []).includes(id);
	const smoke = Math.max(attacker?.smoke ?? 0, target?.smoke ?? 0);
	const blindness = has(attacker, "blinded") ? CONDITIONS.blinded.effects.targetDefense : 0;
	if (closeSight) return (attacker?.targetDefense ?? 0) - blindness + smoke;
	// A fixated attacker is blinded to everyone but whatever fixated them (p343).
	const blindTo = !blindness && (has(target, "invisible") || (has(attacker, "fixated") && !onFocus));
	return (attacker?.targetDefense ?? 0) + (blindTo ? CONDITIONS.blinded.effects.targetDefense : 0) + smoke;
}

/**
 * A vehicle's Defense against an attacker (p289): its base Defense, the
 * driver's Dex modifier while it's moving, and any lead it has over the
 * attacker in Acceleration and Turning. An attacker on foot rates their
 * Str and Dex modifiers, at least 0 (p366).
 * @param {object} input
 * @param {number} input.base
 * @param {boolean} [input.moving=false]
 * @param {number} [input.driverDex=0]
 * @param {{acceleration: number|null, turning: number|null}} [input.vehicle]
 * @param {{acceleration: number, turning: number}} [input.attacker]
 * @param {boolean} [input.antiAircraft=false] The attack is an anti-aircraft weapon's at an air vehicle.
 * @returns {number}
 */
export function vehicleDefense({ base, moving = false, driverDex = 0, vehicle = {}, attacker = null, antiAircraft = false }) {
	let defense = base + (moving ? driverDex : 0);
	if (attacker) {
		// An anti-aircraft weapon takes the Acceleration lead away from an aircraft (p303).
		if (!antiAircraft) defense += Math.max(0, (vehicle.acceleration ?? 0) - attacker.acceleration);
		defense += Math.max(0, (vehicle.turning ?? 0) - attacker.turning);
	}
	return defense;
}

/**
 * Table 4.79: Hang Time (p302), in rounds by range increments to the target:
 * none within the first, then 1, 2 and 3 rounds.
 */
export const HANG_TIME = Object.freeze([
	{ upTo: 1, rounds: 0 },
	{ upTo: 3, rounds: 1 },
	{ upTo: 6, rounds: 2 },
	{ upTo: 10, rounds: 3 }
]);

/**
 * The rounds of hang time for an attack at some range increment (Table
 * 4.79, p302). Beyond the table's 10 increments the last row still holds.
 * @param {number} increments The increment the target square is in (1 for the first).
 * @returns {number}
 */
export function hangTime(increments) {
	const row = HANG_TIME.find((entry) => increments <= entry.upTo) ?? HANG_TIME.at(-1);
	return row.rounds;
}

/**
 * A cruise missile (p300): no hang time, but it flies to its target as a vehicle travels, and may be attacked on the
 * way at Defense 20, with a +7 Damage save. Its speed isn't printed, so the rounds it flies are the GC's to say; 1 when
 * they aren't said (M146).
 */
export const CRUISE_MISSILE = Object.freeze({ defense: 20, save: 7, rounds: 1 });

/**
 * Whether a weapon fires cruise missiles (p300), as the vehicle missile launchers' names say.
 * @param {string} [name]
 * @returns {boolean}
 */
export const isCruiseMissile = (name = "") => /cruise/i.test(String(name ?? ""));

/**
 * The rounds a cruise missile flies before it strikes (p300; M146): the whole rounds typed, none below 0, or
 * CRUISE_MISSILE.rounds when nothing usable is.
 * @param {unknown} value
 * @returns {number}
 */
export function cruiseRounds(value) {
	if (value === "" || value == null) return CRUISE_MISSILE.rounds;
	const rounds = Math.trunc(Number(value));
	return Number.isFinite(rounds) && rounds >= 0 ? rounds : CRUISE_MISSILE.rounds;
}

/** Personal weapon categories whose every attack has hang time (p314–315). */
const HANG_TIME_CATEGORIES = Object.freeze(["grenadeLauncher", "missileLauncher", "mortar", "rocketLauncher"]);

/** Vehicle weapon types whose every attack has hang time (p299–300); artillery only when indirect. */
const HANG_TIME_VEHICLE = Object.freeze(["bomb", "torpedo", "grenadeLauncher", "missileLauncher", "rocketLauncher"]);

/**
 * Whether a weapon's attacks have hang time (p299–302, p314–315): grenade,
 * missile and rocket launchers, mortars, vehicular bombs and torpedoes, and
 * indirect artillery. Cruise missiles fly like vehicles instead (p300).
 * @param {object} input
 * @param {string} input.category
 * @param {string} [input.subCategory=""] A vehicle weapon's type.
 * @param {boolean} [input.indirect=false] Fired at a square out of sight.
 * @param {string} [input.name=""]
 * @returns {boolean}
 */
export function hasHangTime({ category, subCategory = "", indirect = false, name = "" }) {
	if (isCruiseMissile(name)) return false;
	if (category === "vehicle") return HANG_TIME_VEHICLE.includes(subCategory) || (subCategory === "artillery" && indirect);
	return HANG_TIME_CATEGORIES.includes(category);
}

/**
 * Whether a category's weapons use the Tactical proficiency, which costs −2
 * fluid Initiative to fire (Table 5.2).
 * @param {string} category
 * @param {boolean} [indirect=false]
 * @returns {boolean}
 */
export function isTactical(category, indirect = false) {
	const row = WEAPON_CATEGORIES[category];
	if (!row) return false;
	return (indirect && row.indirect ? row.indirect.proficiency : row.proficiency) === "tactical";
}

/** Categories whose every attack is indirect fire (p302, p316). */
const ALWAYS_INDIRECT = Object.freeze(["mortar"]);

/**
 * Whether a weapon can make an indirect fire attack (p302, p316): a mortar,
 * one with the indirect fire quality, or a grenade launcher fired out of
 * sight.
 * @param {string} category
 * @param {{code: string}[]} [qualities]
 * @returns {boolean}
 */
export function canFireIndirect(category, qualities = []) {
	return firesOnlyIndirect(category) || category === "grenadeLauncher" || qualities.some((quality) => quality.code === "IND");
}

/**
 * Whether every attack a weapon makes is indirect fire, with nothing to
 * choose: a mortar's (p302, p316).
 * @param {string} category
 * @returns {boolean}
 */
export function firesOnlyIndirect(category) {
	return ALWAYS_INDIRECT.includes(category);
}

/** A forward observer relays the target square with a Tactics check against this DC (p302). */
export const FORWARD_OBSERVER_DC = 15;

/**
 * What a forward observer's Tactics check leaves an indirect fire attack
 * (p302): with success the attack may go ahead, capped at the observer's
 * result; with failure it can't be made.
 * @param {number} result The observer's Tactics (Int) result; 0 or less when the attacker sees the square.
 * @returns {{allowed: boolean, cap: number|null}}
 */
export function forwardObserver(result) {
	if (!(result > 0)) return { allowed: true, cap: null };
	return result >= FORWARD_OBSERVER_DC ? { allowed: true, cap: result } : { allowed: false, cap: null };
}

/** The guidance systems a terminal-guided weapon's GUI quality names (p302); the others are self-guided. */
export const TERMINAL_GUIDANCE = Object.freeze(["laser", "television", "wire"]);

/**
 * Self-guided weapons by guidance (Table 4.78, p302): the signature Defense their lock-on check meets. GPS
 * meets a square's 15 and takes no range penalties, but its misses deviate 100 times as far and it can't hit a
 * moving target; infrared, radar and sonar meet the target's own signature (here its Defense) and take no vision
 * penalties.
 */
export const SELF_GUIDANCE = Object.freeze({
	gps: { defense: 15, noRange: true, deviation: 100, stillOnly: true },
	infrared: { signature: "thermal" },
	radar: { signature: "radar" },
	sonar: { signature: "sonar" }
});

/** A self-guided shot fired without a lock takes this (p302). */
export const LOCK_ON_PENALTY = -20;

/** Self-guided weapons can't attack anything smaller than Large (p302). */
export const SELF_GUIDED_MIN_SIZE = "L";

/**
 * A weapon's self-guidance (p302): its guided quality names GPS, infrared, radar or sonar.
 * @param {{code: string, param?: string}[]} qualities
 * @returns {string|null} A SELF_GUIDANCE key.
 */
export function selfGuidance(qualities) {
	const guidance = qualityParam(qualities, "GUI").toLowerCase();
	if (/\bgps\b|global positioning/.test(guidance)) return "gps";
	// The weapon tables write infrared as "IR".
	if (/\bir\b|infrared/.test(guidance)) return "infrared";
	return ["radar", "sonar"].find((kind) => guidance.includes(kind)) ?? null;
}

/** A forward observer adjusts fire with a Tactics check against this DC (p302). */
export const ADJUST_FIRE_DC = 15;

/**
 * Adjusted fire's morale bonus (p302): +1 for each successful adjustment on the same square, up to the attacker's
 * Wis modifier (none if it isn't positive).
 * @param {number} adjustments
 * @param {number} wisMod
 * @returns {number}
 */
export function adjustFireBonus(adjustments, wisMod) {
	return Math.max(0, Math.min(Math.trunc(adjustments) || 0, wisMod));
}

/** A terminal-guided attack not aimed through its whole flight takes this (p302). */
export const GUIDANCE_PENALTY = -20;

/**
 * Whether a weapon is terminal guided (p302): its guided quality names a
 * laser, television or wire.
 * @param {{code: string, param?: string}[]} qualities
 * @returns {boolean}
 */
export function isTerminalGuided(qualities) {
	const guidance = qualityParam(qualities, "GUI").toLowerCase();
	return TERMINAL_GUIDANCE.some((kind) => guidance.includes(kind));
}

/**
 * What a terminal-guided weapon's Aim actions leave on its attack check
 * (p302). The attack must be aimed, and another Aim taken in each round of
 * hang time, or it takes −20. Each Aim after the first takes away one range
 * increment's penalty.
 * @param {object} input
 * @param {boolean} input.aimed  The attack itself was aimed.
 * @param {number} [input.aims=0] Aim actions taken during the hang time, one a round.
 * @param {number} [input.rounds=0] Rounds of hang time.
 * @param {number} [input.range=0] The attack's range penalty (0 or less).
 * @returns {number}
 */
export function guidanceModifier({ aimed, aims = 0, rounds = 0, range = 0 }) {
	const taken = Math.max(0, Math.trunc(aims));
	const penalty = aimed && taken >= rounds ? 0 : GUIDANCE_PENALTY;
	return penalty + Math.min(-Math.min(0, range), 2 * taken);
}

/**
 * Whether a weapon is laser guided (p302), whose Aims anyone painting the target with a laser designator may take.
 * @param {{code: string, param?: string}[]} qualities
 * @returns {boolean}
 */
export function isLaserGuided(qualities) {
	return qualityParam(qualities, "GUI").toLowerCase().includes("laser");
}

/** A laser designator paints a target this far away (p279; the designator's Range, 3,000 ft.). */
export const LASER_DESIGNATOR = Object.freeze({ feet: 3000 });

/**
 * Why a character may not take a terminal-guided attack's Aim (p302; M146), or null when they may. The same character
 * takes every Aim, the first included. With television or wire guidance that's the attacker; with laser guidance it may be
 * anyone painting the target with a laser designator that's switched on (a timed battery runs while it's on), within
 * its range of the target.
 * @param {object} input
 * @param {string} input.painter   Who would take it, by uuid.
 * @param {string} input.attacker  Who fired, by uuid.
 * @param {string|null} [input.recorded] Who took the Aims so far, if anyone.
 * @param {boolean} [input.laser=false]
 * @param {{on: boolean, range?: number}|null} [input.designator] The painter's designator, if they carry one.
 * @param {number|null} [input.feet] The painter's distance to the target, when the map knows it.
 * @returns {"otherPainter"|"notLaser"|"noDesignator"|"designatorOff"|"outOfRange"|null}
 */
export function paintRefusal({ painter, attacker, recorded = null, laser = false, designator = null, feet = null }) {
	if (recorded && recorded !== painter) return "otherPainter";
	if (painter === attacker) return null;
	if (!laser) return "notLaser";
	if (!designator) return "noDesignator";
	if (!designator.on) return "designatorOff";
	const range = Number(designator.range) > 0 ? Number(designator.range) : LASER_DESIGNATOR.feet;
	return Number.isFinite(feet) && feet > range ? "outOfRange" : null;
}

/**
 * What a guided attack's next Aim is (p302; M146): the first one, when the attack was fired unaimed and a painter
 * takes it in the round it was fired (or with no rounds to count), or one of the hang time's, once a round in the rounds
 * after the one it was fired in.
 * @param {object} input
 * @param {boolean} input.aimed   The attack has had its first Aim.
 * @param {(number|null)[]} input.aims The rounds the hang time's Aims were taken in.
 * @param {number} input.rounds   Rounds of hang time.
 * @param {number|null} input.round This round, null outside a combat.
 * @param {number|null} input.fired The round it was fired in, null outside a combat.
 * @param {boolean} [input.painted=false] A painter other than the attacker takes it.
 * @returns {{first: boolean}|{refusal: "guidanceDone"|"guidanceTwice"|"guidanceEarly"}}
 */
export function nextAim({ aimed, aims, rounds, round, fired, painted = false }) {
	if (!aimed && painted && (round == null || round === fired)) return { first: true };
	if (aims.length >= rounds) return { refusal: "guidanceDone" };
	if (round != null && aims.includes(round)) return { refusal: "guidanceTwice" };
	if (round != null && fired != null && round <= fired) return { refusal: "guidanceEarly" };
	return { first: false };
}

/**
 * Table 5.1: Base Encounter Distance (p325), by location: a dice formula in feet, or line of sight indoors.
 */
export const ENCOUNTER_DISTANCES = Object.freeze({
	indoors: null,
	open: "6d6 * 20",
	wooded: "4d6 * 10",
	jungle: "2d6 * 10",
	mountains: "6d6 * 5"
});

/**
 * An encounter's distance (Table 5.1, p325): no more than the farthest anyone in any group can see or hear.
 * @param {number} rolled    Feet, as rolled.
 * @param {number|null} [farthest] The farthest visual or hearing range among everyone there, if known.
 * @returns {number}
 */
export function encounterDistance(rolled, farthest = null) {
	return farthest != null && farthest >= 0 ? Math.min(rolled, farthest) : rolled;
}