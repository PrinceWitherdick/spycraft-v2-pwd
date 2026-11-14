/**
 * M90: holds, chokes and clubbing. Pure parts; module/actions/holds.js is the Foundry side.
 *
 * - Clobber (Battering Blows, p178): a grapple check at −2 (−4 with a 2-handed weapon) that deals unarmed damage, then
 *   the weapon's once, twice or three times with takedown, moves the target, and ends the grapple whatever happens. The
 *   character's attacks on that opponent are barred for the rest of the round.
 * - Tighten the Noose (Garrote Basics, p181): the held opponent holds their breath as if for 2 × Con rounds already
 *   (p351).
 * - Trick Shot (p185): a hold in place of lethal damage, broken with a half-action Athletics (Str) check against the
 *   damage; a round's holds add up to one DC.
 * - This… is my Boom Stick! (p185): a readied shotgun clubs as a heavy club (p252).
 */
import { WEAPON_CATEGORIES } from "./weapons.js";

/** Clobber's grapple check penalty (p178): −2 with a 1-handed weapon, −4 with a 2-handed one. */
export const CLOBBER = Object.freeze({ oneHanded: -2, twoHanded: -4 });

/**
 * Clobber's penalty on the grapple check for a weapon of so many hands (p178).
 * @param {number} hands
 * @returns {number}
 */
export const clobberPenalty = (hands) => ((Number(hands) || 1) >= 2 ? CLOBBER.twoHanded : CLOBBER.oneHanded);

/**
 * How many times Clobber deals the weapon's damage (p178): once, again with Darting Weapon, and again with Flashing
 * Weapon (the `clobberHits` effect each gives).
 * @param {number} [extra=0]
 * @returns {number}
 */
export const clobberWeaponHits = (extra = 0) => 1 + Math.max(0, Math.trunc(Number(extra) || 0));

/**
 * @typedef {object} ClobberBar
 * @property {string} attacker The clobbering character's UUID.
 * @property {string} target   The opponent clobbered.
 * @property {number} round    The combat round it lasts through.
 */

/**
 * The bars a combat keeps after a Clobber (p178): the character may not target that opponent with attack actions for
 * the rest of the round. Older rounds' bars go.
 * @param {ClobberBar[]} bars
 * @param {ClobberBar} bar
 * @returns {ClobberBar[]}
 */
export function addClobberBar(bars, bar) {
	const kept = (bars ?? []).filter((entry) => entry.round >= bar.round && !(entry.attacker === bar.attacker && entry.target === bar.target));
	return [...kept, { attacker: bar.attacker, target: bar.target, round: bar.round }];
}

/**
 * Whether a Clobber bars this attack (p178): the same attacker, the same opponent, the same round.
 * @param {ClobberBar[]} bars
 * @param {{attacker: string, target: string, round: number}} attack
 * @returns {boolean}
 */
export function clobberBars(bars, { attacker, target, round }) {
	return (bars ?? []).some((entry) => entry.attacker === attacker && entry.target === target && entry.round === round);
}

/**
 * The breath an opponent Tighten the Noose chokes holds (p181): as if they'd held it for twice their Con score in
 * rounds already (p351), so the saves start next round.
 * @param {number} con The Con score the breath rules count.
 * @returns {number} The rounds held.
 */
export const nooseRounds = (con) => 2 * Math.max(0, Math.trunc(Number(con) || 0));

/** Breaking a Trick Shot hold (p185): a half-action Athletics (Str) check. */
export const SHOT_HOLD = Object.freeze({ skill: "athletics", attribute: "str", time: "half" });

/**
 * Whether a hit's damage may be a Trick Shot hold (p185): only lethal damage.
 * @param {string[]} types The damage's types.
 * @returns {boolean}
 */
export const shotHoldAllowed = (types) => (types ?? []).includes("lethal");

/**
 * @typedef {object} ShotHold
 * @property {number} dc      The Athletics DC that breaks it: the damage held in its place.
 * @property {number} round   The combat round of the holds counted.
 * @property {string} combat  The combat's id, or "" outside one.
 */

/**
 * A Trick Shot hold taken (p185): the damage is the DC, and holds in the same round of the same fight add theirs to
 * one DC. Another round's hold starts again.
 * @param {ShotHold|null|undefined} record What holds the character already.
 * @param {{damage: number, round: number, combat: string}} hold
 * @returns {ShotHold}
 */
export function addShotHold(record, { damage, round, combat }) {
	const amount = Math.max(0, Math.trunc(Number(damage) || 0));
	const same = record && record.combat === (combat ?? "") && record.round === round;
	return { dc: (same ? record.dc : 0) + amount, round, combat: combat ?? "" };
}

/** The heavy club's statistics (Table 4.9, p252), which a shotgun clubs with (This… is my Boom Stick!, p185). */
export const HEAVY_CLUB = Object.freeze({
	category: "blunt", subCategory: "CL", damage: "1d8+1 subdual", errorThreat: "1/20", qualities: "", ammo: "", range: "", recoil: ""
});

/**
 * Whether a weapon category is a shotgun (p267).
 * @param {string} category
 * @returns {boolean}
 */
export const isShotgun = (category) => WEAPON_CATEGORIES[category]?.proficiency === "shotgun";

/**
 * A shotgun's data as it clubs (p185): the heavy club's statistics, its own weight, hands and readiness.
 * @param {object} system The shotgun's system data.
 * @returns {object}
 */
export function clubbedShotgun(system) {
	const kept = Object.fromEntries(["weight", "quantity", "caliber", "carried", "ready", "sizeHands", "source", "streetValue", "complexity"]
		.filter((key) => system?.[key] !== undefined).map((key) => [key, system[key]]));
	return { ...kept, ...HEAVY_CLUB, upgrades: 0, installedIn: "" };
}

/**
 * Whether to ask a Boom Stick wielder to fire or club (p185): the shotgun is held ready, and the target is in reach or
 * no one is targeted.
 * @param {object} input
 * @param {boolean} input.readied
 * @param {boolean} input.targeted Someone is targeted.
 * @param {boolean} input.inReach The target is in the character's melee reach.
 * @returns {boolean}
 */
export function clubOffered({ readied, targeted, inReach }) {
	return Boolean(readied) && (!targeted || Boolean(inReach));
}

/**
 * Sleeper Hold (Brawling Supremacy, p187; M110): a free action forcing an opponent the character holds or pins into a
 * Fortitude save at DC 15, +1 for each round in a row the character used it before. Failing, the opponent sleeps for
 * the character's Str modifier + 1d6 minutes.
 */
export const SLEEPER_HOLD = Object.freeze({ save: "fortitude", dc: 15, perRound: 1, condition: "sleeping", die: "1d6" });

/**
 * A Sleeper Hold's run and DC (p187): on the same opponent in the round straight after the last use, the run grows by
 * 1; again in the same round, it stays; on anyone else, after a round without it, or out of a fight, it starts over.
 * @param {{target: string, round: number|null, streak: number}|null} last The holder's last Sleeper Hold.
 * @param {{target: string, round: number|null}} now
 * @returns {{target: string, round: number|null, streak: number, dc: number}}
 */
export function sleeperUse(last, { target, round }) {
	const known = Number.isInteger(round) && last?.target === target && Number.isInteger(last.round);
	const before = Math.max(0, Math.trunc(Number(last?.streak) || 0));
	const streak = !known ? 0 : last.round === round ? before : last.round === round - 1 ? before + 1 : 0;
	return { target, round: Number.isInteger(round) ? round : null, streak, dc: SLEEPER_HOLD.dc + SLEEPER_HOLD.perRound * streak };
}

/**
 * How long a Sleeper Hold's sleep lasts (p187): the holder's Str modifier + 1d6 minutes, at least 1.
 * @param {number} strMod
 * @param {number} rolled The d6.
 * @returns {number} Minutes.
 */
export const sleeperMinutes = (strMod, rolled) => Math.max(1, Math.trunc(Number(strMod) || 0) + Math.trunc(Number(rolled) || 0));
