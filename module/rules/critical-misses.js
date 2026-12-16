/**
 * What each row of Table 5.4: Critical Miss Effects does once the opponent activates it (p332). The rows themselves,
 * with the dice and error range each needs, are CRITICAL_MISSES in module/rules/combat.js; this says what applying
 * one changes. Pure: module/actions/critical-miss.js carries it out. Page numbers are PDF page indexes (printed + 2).
 */

/**
 * @typedef {object} MissEffect
 * @property {string} [status]       A condition the attacker gains.
 * @property {number} [rounds]       How long the status lasts, in rounds.
 * @property {{formula: string, types: string[]}} [selfDamage] Damage the attacker takes.
 * @property {"drop"|"jam"|"broken"|"destroyed"} [weapon] What happens to the weapon: dropped in the attacker's square,
 *   jammed (or stuck) until cleared, broken until repaired, or destroyed.
 * @property {"half"|"full"} [clear] What clearing a jam or freeing a stuck weapon takes.
 * @property {boolean} [loseAim]     The attacker's Aim and Brace benefits are lost.
 * @property {boolean} [selfHit]     The attack lands on the attacker: its damage card is posted on them.
 * @property {"adjacent"|"nearby"} [stray] The attack hits someone else the GC picks: next to the target, or within
 *   `feet` of them. The GC may pick the attacker.
 * @property {number} [feet]         How far from the target a stray hit may land.
 * @property {number} [squares]      How far the GC may move a wild throw's deviation.
 * @property {boolean} [explosive]   An explosive dropped in the attacker's own square.
 * @property {{key: string, dc: number, condition: string, rounds: string}} [save] A save the attacker makes, or gains
 *   the condition for the rounds rolled.
 */

/** @type {Readonly<Record<string, MissEffect>>} */
export const MISS_EFFECTS = Object.freeze({
	// Unarmed: sprawled, knocked against the scenery, disoriented (stunned to the end of the next round's count).
	trip: Object.freeze({ status: "sprawled" }),
	scenery1d6: Object.freeze({ selfDamage: Object.freeze({ formula: "1d6", types: Object.freeze(["subdual"]) }) }),
	disoriented: Object.freeze({ status: "stunned", rounds: 1 }),
	scenery2d6: Object.freeze({ selfDamage: Object.freeze({ formula: "2d6", types: Object.freeze(["subdual"]) }) }),
	// Melee: dropped (a half action to pick up), stuck (a full action to free), broken, destroyed with the blow landing on
	// the wielder.
	dropWeapon: Object.freeze({ weapon: "drop" }),
	stuck: Object.freeze({ weapon: "jam", clear: "full" }),
	broken: Object.freeze({ weapon: "broken" }),
	destroyedSelf: Object.freeze({ weapon: "destroyed", selfHit: true }),
	// Hurled: wild (the GC moves its deviation up to 6 squares), a hit on someone adjacent to the target or within 30 ft.
	// of them, an explosive dropped in the thrower's own square.
	wild: Object.freeze({ squares: 6 }),
	hitsAdjacent: Object.freeze({ stray: "adjacent", feet: 5 }),
	hitsNearby: Object.freeze({ stray: "nearby", feet: 30 }),
	dropExplosive: Object.freeze({ weapon: "drop", explosive: true }),
	// Firearm: a dud (a half action to clear) or a jam (a full action), both losing Aim and Brace, and a chamber explosion:
	// the weapon destroyed, 2d6 lethal damage and a Fortitude save (DC 20) or blinded for 1d4 rounds.
	dud: Object.freeze({ weapon: "jam", clear: "half", loseAim: true }),
	jam: Object.freeze({ weapon: "jam", clear: "full", loseAim: true }),
	chamberExplosion: Object.freeze({
		weapon: "destroyed",
		selfDamage: Object.freeze({ formula: "2d6", types: Object.freeze(["lethal"]) }),
		save: Object.freeze({ key: "fortitude", dc: 20, condition: "blinded", rounds: "1d4" })
	})
});

/**
 * What applying a critical miss row does (Table 5.4, p332).
 * @param {string} key A row's key from CRITICAL_MISSES.
 * @returns {MissEffect|null}
 */
export const missEffect = (key) => MISS_EFFECTS[key] ?? null;

/** The weapon flag that holds a jam, a dud or a stuck weapon (jamOf). */
export const JAM_FLAG = "jammed";

/**
 * A jam, dud or stuck weapon as it's kept on the weapon (its `jammed` flag): what clearing it takes.
 * @param {string} key The row that jammed it.
 * @returns {{key: string, clear: "half"|"full"}|null}
 */
export function jamOf(key) {
	const effect = missEffect(key);
	return effect?.weapon === "jam" ? { key, clear: effect.clear } : null;
}

/**
 * Whether a weapon is held fast by a jam, a dud or being stuck, so it can't attack until cleared (p332).
 * @param {{clear?: string}|null|undefined} jammed The weapon's `jammed` flag.
 * @returns {boolean}
 */
export const isJammed = (jammed) => jammed?.clear === "half" || jammed?.clear === "full";

/**
 * What a critical miss row leaves the weapon as. A Signature Gear item can't be destroyed by a critical failure (p199):
 * the row's destruction simply doesn't happen to it, and the rest of the row (the blow on the wielder, the chamber
 * explosion's 2d6 and save) still does. The book doesn't break it in its place, so it stays as it was.
 * @param {MissEffect|null} effect The row's effect (missEffect).
 * @param {boolean} [spared] Whether the weapon is shielded from destruction by a critical failure (unbreakableItem).
 * @returns {"broken"|"destroyed"|null} The condition to set, or null to leave the weapon's condition alone.
 */
export function missWeaponCondition(effect, spared = false) {
	if (effect?.weapon === "broken") return "broken";
	if (effect?.weapon === "destroyed") return spared ? null : "destroyed";
	return null;
}
