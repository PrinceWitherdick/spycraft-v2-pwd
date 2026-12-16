/**
 * M80: guarding others, Defense and cover. Pure parts; module/actions/guarding.js is the Foundry side, and
 * module/actions/attack/defense.js, module/actions/save.js, module/chat/damage-card.js, module/actions/attribute-damage.js
 * and module/actions/attack/roll.js read what's here. Page numbers are PDF pages (printed page + 2).
 * - The Transporter's cargo (p85): within 15 ft., its Initiative Count, Reflex save and (from Level 9) Defense, before
 *   cover and other effects, rise to the Transporter's when lower. Take the Hit swaps places with an adjacent character
 *   a melee or unarmed attack hits (DC ½ the attack result, rounded up), or from Level 7 a ranged one (DC the result).
 *   You Better Think Again answers an attack on the cargo with a Stand Off that cancels it, with no action die.
 * - Weapon Specialist's options apply with the weapons of the proficiencies picked: 1, and 1 more for each "Another
 *   proficiency" option (p51–52). Foibles gives +1 dodge and DR 1/— against attacks with those weapons.
 * - Fleeting Shadow counts an attacker who has been flat-footed at any time this round (p80).
 * - Horde Basics' personal cover ignores the attacks that hit it (p176).
 * - Armor Mastery bars a Coup de Grace on its wearer unless they're helpless, whatever else allows it (p174).
 * - "Not the Face!" resists Charisma damage by the Charisma modifier under Total Defense or Fighting Defensively (p206).
 */
import { registerCardChange } from "./card-changes.js";
import { SIZE_ORDER } from "./gear-codes.js";
import { sideCoverSteps } from "./team.js";

/** How near the cargo must be for Protect the Package and You Better Think Again (p85), in feet. */
export const CARGO_REACH = 15;


/** How far Take the Hit reaches: an adjacent character (p85), in feet. */
export const TAKE_HIT_REACH = 5;

/** Foibles' DR 1/— and +1 dodge bonus against attacks with the chosen proficiencies' weapons (p51). */
export const FOIBLES = Object.freeze({ dr: 1, dodge: 1 });

/**
 * A cargo's number raised to the Transporter's when it's lower (Protect the Package, p85): Initiative Count, Reflex
 * save or Defense, each before cover and other effects. Nothing changes out of reach, or with no Transporter's number.
 * @param {number} own The cargo's.
 * @param {number|null|undefined} guard The Transporter's.
 * @param {boolean} near The cargo is within 15 ft. of the Transporter.
 * @returns {number} How much it rises, 0 or more.
 */
export function cargoRaise(own, guard, near) {
	if (!near || !Number.isFinite(Number(guard)) || !Number.isFinite(Number(own))) return 0;
	return Math.max(0, Number(guard) - Number(own));
}

/**
 * Whether an item may be named as cargo (p85): Medium or smaller. An item that prints no Size counts as small enough.
 * @param {string} size Its Size letter (module/rules/gear-codes.js itemSize), "" for none.
 * @returns {boolean}
 */
export const cargoSized = (size) => !size || !SIZE_ORDER.includes(size) || SIZE_ORDER.indexOf(size) <= SIZE_ORDER.indexOf("M");

/**
 * The Transporter's cover identities their cargo holds a match of from Level 5 (p85; F-299): those received since the
 * cargo was named, not yet blown. A cargo named before the Transporter's identities were kept on it (no `before`) holds
 * a match of each.
 * @param {{uuid: string, blown: boolean}[]} held The Transporter's own cover identities.
 * @param {string[]|undefined} before Those they held as the cargo was named.
 * @returns {string[]} The uuids to match.
 */
export function cargoCoverFrom(held, before) {
	const old = new Set(Array.isArray(before) ? before : []);
	return held.filter((entry) => !entry.blown && !old.has(entry.uuid)).map((entry) => entry.uuid);
}

/**
 * Whether a cargo is near enough to its Transporter (p85): within 15 ft. on the map, and never when the distance
 * can't be read.
 * @param {number|null|undefined} feet
 * @returns {boolean}
 */
export const cargoNear = (feet) => Number.isFinite(feet) && feet <= CARGO_REACH;

/**
 * Whether a Transporter's cargo is within 15 ft. of them (You Better Think Again, p85; F-127): an item cargo they carry
 * is with them, wherever the map is; otherwise as the map measures it, and unknown where it can't.
 * @param {object} input
 * @param {boolean} [input.carried=false] The cargo is an item the Transporter carries.
 * @param {number|null} [input.feet=null] Feet between them on the map, null when it can't tell.
 * @returns {boolean|undefined}
 */
export function cargoWithin({ carried = false, feet = null }) {
	if (carried) return true;
	return feet === null || feet === undefined ? undefined : cargoNear(feet);
}

/**
 * The Reflex save DC Take the Hit asks (p85): ½ the attack result rounded up against a melee or unarmed hit, the full
 * result against a ranged one.
 * @param {number} result The attack check's result.
 * @param {boolean} ranged
 * @returns {number}
 */
export function takeHitDc(result, ranged) {
	const total = Math.max(0, Math.trunc(Number(result) || 0));
	return ranged ? total : Math.ceil(total / 2);
}

/**
 * Whether Take the Hit may answer an attack (p85): a hit, on a character within 5 ft. of the Transporter other than
 * the Transporter, before its damage is rolled; a ranged one only from the second stage.
 * @param {object} input
 * @param {boolean} input.hit The attack hit its target.
 * @param {boolean} input.ranged
 * @param {number} input.stage Take the Hit's stage held: 1, or 2 from Level 7.
 * @param {number|null} input.feet Feet between the Transporter and the target, edge to edge.
 * @param {boolean} [input.damaged=false] Its damage has been rolled already.
 * @param {boolean} [input.self=false] The Transporter is the target.
 * @returns {boolean}
 */
export function takeHitOffered({ hit, ranged, stage, feet, damaged = false, self = false }) {
	if (!hit || damaged || self || !(stage >= 1)) return false;
	if (ranged && stage < 2) return false;
	return Number.isFinite(feet) && feet <= TAKE_HIT_REACH;
}

// Take the Hit's card change: the attack hits the Transporter (`change.target`) in place of its target, once, before
// its damage (p85; M80). module/actions/guarding.js records it once the Reflex save is made.
registerCardChange({
	type: "takeHit",
	apply: (state, change) => {
		const attack = state.attack;
		const by = change.target;
		if (!attack?.target || attack.tookHit || attack.damageMessage || !by?.uuid || by.uuid === attack.target.uuid) return null;
		return {
			...state,
			attack: {
				...attack,
				target: { ...attack.target, uuid: by.uuid, name: String(by.name ?? ""), cover: 0 },
				tookHit: { uuid: attack.target.uuid, name: attack.target.name }
			}
		};
	}
});

/**
 * Whether You Better Think Again may answer an attack on the cargo (p85): held (from Level 7), the cargo within
 * 15 ft. of the Transporter, and the Transporter neither the attacker nor the target.
 * @param {object} input
 * @param {boolean} input.held The Transporter holds its second stage.
 * @param {number|null} input.feet Feet between the cargo and the Transporter.
 * @param {boolean} [input.involved=false] The Transporter is the attacker or the target.
 * @returns {boolean}
 */
export function thinkAgainOffered({ held, feet, involved = false }) {
	return Boolean(held) && !involved && cargoNear(feet);
}

/**
 * The DR Foibles' entries give against an attack's weapon (p51): DR 1/— when the weapon's proficiency is one picked.
 * Entries from several sources add up.
 * @param {{proficiencies?: string[], dr?: number}[]|null|undefined} entries Each holder's `weaponDr` effect value.
 * @param {{proficiency?: string}|null|undefined} weapon The attack's weapon as feats read it.
 * @returns {number}
 */
export function weaponDrAgainst(entries, weapon) {
	const proficiency = weapon?.proficiency;
	if (!proficiency) return 0;
	return (entries ?? []).reduce((sum, entry) => sum + ((entry?.proficiencies ?? []).includes(proficiency) ? Math.max(0, Number(entry.dr) || 0) : 0), 0);
}

/**
 * Whether an attacker counts as flat-footed for Fleeting Shadow (p80): flat-footed now, or at any time during the
 * current round, as the round they last stopped being so says.
 * @param {object} input
 * @param {boolean} input.now Flat-footed now.
 * @param {number|null|undefined} input.lastRound The combat round they last stopped being flat-footed in.
 * @param {number|null|undefined} input.round The current round; none outside a fight.
 * @returns {boolean}
 */
export function flatFootedThisRound({ now, lastRound, round }) {
	if (now) return true;
	return Number.isFinite(round) && round > 0 && lastRound === round;
}

/**
 * The cover an attack meets, split into what Horde Basics' personal cover ignores (p176): an attack that hits that
 * cover is ignored. The cover in play counts whole when it's no more than the ignoring cover, since the side's cover
 * is then all of it.
 * @param {number} steps The cover chosen for the attack, in quarters.
 * @param {number} ignored The quarters of the target's cover that ignore the attacks hitting it.
 * @returns {boolean} Whether an attack that hits the cover is ignored.
 */
export function coverHitIgnored(steps, ignored) {
	return steps > 0 && steps < 4 && ignored > 0 && steps <= ignored;
}

/**
 * How much of a target's cover ignores the attacks that hit it (Horde Basics, p176): all of the ignoring cover when
 * it's the only cover there. Beside scenery cover (walls, an open vehicle), or other personal cover as good (a
 * hostage, Portable Cover), the GC rolls which cover an attack hit (p347), so none is ignored by itself.
 * @param {object} input All in quarters.
 * @param {number} input.ignored The side's ignoring cover (ignoringCoverSteps).
 * @param {number} [input.personal=0] The best other personal cover.
 * @param {number} [input.scenery=0] The scenery cover between the two.
 * @returns {number}
 */
export function ignoredCoverOf({ ignored, personal = 0, scenery = 0 }) {
	return ignored > 0 && !(scenery > 0) && !(personal >= ignored) ? ignored : 0;
}

/**
 * The best ignoring cover among a side's entries that reach a member (Horde Basics, p176): like sideCoverSteps, but only
 * the entries marked `ignores`.
 * @param {{steps: number, within?: number|null, feet: number, ignores?: boolean}[]} entries
 * @returns {number}
 */
export function ignoringCoverSteps(entries) {
	return sideCoverSteps((entries ?? []).filter((entry) => entry?.ignores));
}

/**
 * Whether a Coup de Grace may be made on a target (p358): only a helpless one, and Armor Mastery's wearer in a chosen
 * type only that way, whatever trick would otherwise allow it (p174). Uncanny Dodge V asks more still (p86).
 * @param {object} input
 * @param {boolean} input.helpless
 * @param {boolean} input.trick A trick allows it on a target who isn't helpless (Curb Stomp's sprawled target, p187).
 * @param {boolean} input.guarded The target's Armor Mastery bars any but a helpless target's.
 * @returns {boolean}
 */
export function coupAllowed({ helpless, trick, guarded }) {
	if (helpless) return true;
	return Boolean(trick) && !guarded;
}

/**
 * Charisma damage after "Not the Face!"'s damage resistance (p206): the Cha modifier off it, never below 0.
 * @param {number} amount
 * @param {number} dr
 * @returns {number}
 */
export function resistedAttributeDamage(amount, dr) {
	return Math.max(0, Math.trunc(Number(amount) || 0) - Math.max(0, Math.trunc(Number(dr) || 0)));
}
