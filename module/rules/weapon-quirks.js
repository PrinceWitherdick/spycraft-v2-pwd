/**
 * M81: one-off weapon rules. The weapons whose own descriptions change how they're loaded, worked or fired, and the
 * incendiaries whose fire won't go out as fire does. Pure functions with no Foundry globals. Page numbers are PDF page
 * indexes (printed page + 2).
 *
 * A weapon's own rules mark these with "item" effects (module/rules/feat-rules.js EFFECTS), which the weapon's data
 * model reads (weaponQuirks):
 * - `springWind`: the spring must be wound after each reload before it fires (the Reutech Striker, p312);
 * - `operationSwitch` ({to}): a second way of working it, switched to with a half action while it's held ready,
 *   whose own rules say `when: {switched: true}` (the SPAS-12's and SPAS-15's pump action, p312); `free` for one that
 *   takes no action (the ranged stun gun, used in melee or fired, p252; M137);
 * - `slowSingleShot`: it fires in Single-Shot mode once every other round (the Browning M2hB, p313);
 * - `subsonicSuppressor`: firing a round that isn't subsonic destroys the suppressor fitted to it (the Hecate II, p310);
 * - `lastingFire` ({fire}): its fire lasts in its own way ("thermite", p307 and p315; "phosphorus", p307).
 * The two take objects, since a rule's string value is read as a formula.
 * Manual action's first attack after a reload is free here too (p304).
 */

import { ROUNDS_PER_MINUTE } from "./areas.js";

/** Winding a Striker's spring (p312): 1 full action, or 2 for a character whose Strength is below 11. */
export const SPRING = Object.freeze({ actions: 1, weakActions: 2, strength: 11 });

/** Switching a weapon to its other way of working takes a half action, with the weapon held ready (p312). */
export const SWITCH_TIME = "half";

/** The fires that last in their own way (p307, p315). */
export const LASTING_FIRES = Object.freeze(["thermite", "phosphorus"]);

/** Thermite's fire doesn't fade as fire does (p307, p315): each round it burns, 1d4; on a 4 it drops by 1. */
export const THERMITE = Object.freeze({ die: "1d4", on: 4, drop: 1 });

/** The attacks that lay down fire, which aren't a Single-Shot attack whatever the trick (Cover Fire's 5 shots, p358). */
const LAY_DOWN = Object.freeze(["coverFire", "suppressiveFire"]);

/**
 * @typedef {object} WeaponQuirks
 * @property {boolean} spring     The spring must be wound after each reload.
 * @property {string} switchTo    The other way of working it may be switched to ("pump"), or "".
 * @property {boolean} slowSingle Single-Shot once every other round.
 * @property {boolean} subsonicSuppressor A round that isn't subsonic destroys its suppressor.
 * @property {string} lastingFire One of LASTING_FIRES, or "".
 * @property {boolean} switchChoice The switch is a choice made as it's bought, made outside a fight for no action (the
 *   G36's sight, p310; M119).
 * @property {boolean} switchFree The switch takes no action and needs nothing ready (the ranged stun gun, p252; M137).
 * @property {boolean} errorGuard An error rolls 1d6, and on an even result can't become a critical failure (p318; M119).
 * @property {boolean} suppressed A suppressor upgrade is fitted or built in (p321; M119).
 * @property {string[]} ammoOnly The only ammunition kinds it may fire (a duckbill's, p318; M119); [] for any.
 * @property {{normal: number, subsonic: number}|null} reportMuffle What its integral suppressor takes off checks to hear it,
 *   in place of the standard −10/−15 (the SR25, p311; M119).
 * @property {boolean} twin      Two magazines that may hold different rounds (the Truvelo Neostead, p312; M146).
 * @property {boolean} cylinder  A cylinder whose rounds may be mixed in a set order (the Hawk MM-1, Milkor MGL, p316; M146).
 * @property {boolean} returns   Thrown, it comes back on a miss that isn't an error (a boomerang, p307; M146).
 * @property {number} switchHalves The half actions its switch takes: 1, or a day/night sight's 2 (p318; M146).
 * @property {number} volleyShots The shots each Autofire volley or square strafed uses in place of 3 (an automatic
 *   grenade launcher's 1, Table 4.57 Ω, p272); 0 for the action's own.
 */

/**
 * What a weapon's own rules say of these quirks, from its "item" effects (module/rules/gear-rules.js upgradeEffects).
 * @param {object} [effects]
 * @returns {WeaponQuirks}
 */
export function weaponQuirks(effects = {}) {
	const muffle = effects.reportMuffle;
	return {
		spring: Boolean(effects.springWind),
		switchTo: typeof effects.operationSwitch?.to === "string" ? effects.operationSwitch.to : "",
		switchChoice: Boolean(effects.operationSwitch?.choice),
		switchFree: Boolean(effects.operationSwitch?.free),
		slowSingle: Boolean(effects.slowSingleShot),
		subsonicSuppressor: Boolean(effects.subsonicSuppressor),
		lastingFire: LASTING_FIRES.includes(effects.lastingFire?.fire) ? effects.lastingFire.fire : "",
		errorGuard: Boolean(effects.errorGuard),
		suppressed: Boolean(effects.suppressed),
		ammoOnly: [...(effects.ammoOnly ?? [])].map(String),
		// M146 (p307, p312, p316).
		twin: Boolean(effects.twinMagazines),
		cylinder: Boolean(effects.cylinder),
		returns: Boolean(effects.returns),
		switchHalves: Math.max(1, Math.trunc(Number(effects.operationSwitch?.halves) || 1)),
		volleyShots: Math.max(0, Math.trunc(Number(effects.volleyShots) || 0)),
		reportMuffle: muffle && Number.isFinite(Number(muffle.normal)) ? { normal: Number(muffle.normal), subsonic: Number(muffle.subsonic ?? muffle.normal) } : null
	};
}

/* -------------------------------------------- */
/*  M119                                         */
/* -------------------------------------------- */

/**
 * Weapon flag: its last shot, {combat, round, time, at, subsonic, suppressed, burst, tracer}, which detection reads
 * (p121, p303). `time` is the world time, `at` the real time in ms.
 */
export const LAST_FIRED_FLAG = "lastFired";

/** A round's seconds, for a shot outside a fight: world time a round on and it's no longer "this round". */
const ROUND_SECONDS = 60 / ROUNDS_PER_MINUTE;

/**
 * Outside a fight the GC may not move the clock at all, so a shot also stops being "this round" after this much real
 * time: about how long a round takes at the table.
 */
export const SHOT_REAL_MS = 60_000;

/**
 * Whether a weapon's last shot was this round (M119): in a started fight, its round; outside one, a shot made outside
 * a fight less than a round of world time and less than SHOT_REAL_MS of real time ago.
 * @param {{combat?: string, round?: number, time?: number, at?: number}|null|undefined} record LAST_FIRED_FLAG's.
 * @param {{combat: string, round: number, time: number, at?: number}} now `combat` "" outside the shooter's started
 *   fight; `at` the real time in ms.
 * @returns {boolean}
 */
export function firedThisRound(record, now) {
	if (!record) return false;
	if (now.combat) return record.combat === now.combat && Number(record.round) === Number(now.round);
	if (record.combat || Math.abs((Number(now.time) || 0) - (Number(record.time) || 0)) >= ROUND_SECONDS) return false;
	const real = Number(now.at);
	const shot = Number(record.at);
	return !Number.isFinite(real) || (Number.isFinite(shot) && Math.abs(real - shot) < SHOT_REAL_MS);
}

/**
 * A flamethrower struck in place of its wearer (p316): on a threat, the attacker may spend 4 action dice to put the
 * critical on the flamethrower, which takes all the damage. Destroyed, it explodes: explosive damage equal to the shots
 * left in its tank, a 10-ft. blast increment, and no Reflex save for whoever wears it.
 */
export const FLAMETHROWER_STRIKE = Object.freeze({ dice: 4, blastFeet: 10 });

/**
 * A destroyed flamethrower's explosion (p316): the shots left in its tank, the ones loaded, as its damage. The fuel
 * for refills isn't in the tank.
 * @param {{loaded?: number}|null} ammoState The weapon's (module/rules/ammo.js ammoState).
 * @returns {{damage: number, feet: number}|null} Null when its tank is empty.
 */
export function flamethrowerBlast(ammoState) {
	const shots = Math.max(0, Math.trunc(Number(ammoState?.loaded) || 0));
	return shots > 0 ? { damage: shots, feet: FLAMETHROWER_STRIKE.blastFeet } : null;
}

/** The proficiencies of the guns and tactical weapons whose shots Table 2.25 counts (p121). */
export const GUN_PROFICIENCIES = Object.freeze(["handgun", "rifle", "shotgun", "submachineGun", "tactical", "vehicleWeapon"]);

/** Clockwork Action (p318): on an error, 1d6; an even result keeps the error from being activated as a critical failure. */
export const CLOCKWORK = Object.freeze({ die: "1d6" });

/**
 * Whether Clockwork Action's die holds an error back from a critical failure (p318).
 * @param {number} roll The 1d6.
 * @returns {boolean}
 */
export const clockworkHolds = (roll) => Number.isInteger(Number(roll)) && Number(roll) % 2 === 0;

/**
 * What firing a round through a weapon that takes only some does (a duckbill, p318): nothing when the round's kind is
 * one of them, or the weapon takes any; otherwise the attack fails, the duckbill is destroyed and the gun saves against
 * the round's most damage.
 * A shotgun's standard stockpile is what its name says it fires: a "12 gauge (shot)" gun's standard round is shot.
 * @param {string[]} only The weapon's ammoOnly kinds.
 * @param {string} kind The loaded round's kind (module/rules/ammo.js ammoKind), "" for standard.
 * @param {string} [weaponName]
 * @returns {boolean} Whether the round misfires this way.
 */
export function wrongAmmo(only, kind, weaponName = "") {
	if (!only?.length) return false;
	const standard = !kind || kind === "standard";
	const named = /\(shot\)/i.test(weaponName) ? "shot" : /\(flechette\)/i.test(weaponName) ? "flechette" : "standard";
	return !only.includes(standard ? named : kind);
}

/**
 * The full actions winding a Striker's spring takes (p312).
 * @param {number|null|undefined} strength The character's Strength score.
 * @returns {number}
 */
export function windActions(strength) {
	const score = Number(strength);
	return Number.isFinite(score) && score < SPRING.strength ? SPRING.weakActions : SPRING.actions;
}

/**
 * Where winding a spring a full action at a time stands (p312).
 * @param {number} needed windActions.
 * @param {number} spent The full actions spent so far, this one included.
 * @returns {{spent: number, done: boolean}}
 */
export function windProgress(needed, spent) {
	const total = Math.max(1, Math.trunc(Number(needed) || 1));
	const sofar = Math.max(0, Math.trunc(Number(spent) || 0));
	return sofar >= total ? { spent: 0, done: true } : { spent: sofar, done: false };
}

/**
 * Whether an attack is fired in Single-Shot mode: not a Burst, Autofire or Strafe (p303), and not Cover Fire or
 * Suppressive Fire, which lay down fire.
 * @param {string} mode "S", "B" or "F", as the attack dialog sets it.
 * @param {string} action The attack action's key.
 * @returns {boolean}
 */
export const singleShot = (mode, action) => mode === "S" && !LAY_DOWN.includes(action);

/**
 * Whether a slow-firing weapon may not fire in Single-Shot mode now (p313): it fired that way this round or last
 * round, in the same fight. Burst and Full Auto have no such limit, and outside a fight no rounds are counted.
 * @param {object} input
 * @param {boolean} input.slowSingle The weapon's quirk.
 * @param {string} input.mode
 * @param {string} input.action
 * @param {{combat: string, round: number}|null} input.now The fight and round, or null outside one.
 * @param {{combat: string, round: number}|null|undefined} input.last When it last fired in Single-Shot mode.
 * @returns {boolean}
 */
export function singleShotBarred({ slowSingle, mode, action, now, last }) {
	if (!slowSingle || !now || !last || !singleShot(mode, action)) return false;
	if (last.combat !== now.combat) return false;
	return Number(now.round) - Number(last.round) < 2;
}

/**
 * What manual action costs an attack's Initiative Count (p304): its value, unless this is the first attack since the
 * weapon was reloaded. The weapon's magazine changes with each reload (module/actions/ammo.js), so an attack from a
 * magazine it hasn't fired from yet is the first; a weapon never fired counts as just loaded.
 * @param {number|null|undefined} manual The MAC quality's value.
 * @param {object} input
 * @param {string} input.magazine The magazine loaded now.
 * @param {string|null|undefined} input.firedFrom The magazine of its last attack, if any.
 * @returns {number}
 */
export function manualActionCost(manual, { magazine, firedFrom }) {
	const value = Math.abs(Number(manual) || 0);
	if (!value || firedFrom == null) return 0;
	return firedFrom === (magazine ?? "") ? value : 0;
}

/**
 * Whether a round is subsonic: subsonic ammunition loaded (module/rules/ammo.js ammoKind), or a weapon whose own
 * cartridge is, such as the Hecate II's .50 BMG Subsonic (p265).
 * @param {object} input
 * @param {string} [input.load] The loaded round's load: "", "hot" or "subsonic".
 * @param {string} [input.weaponName]
 * @returns {boolean}
 */
export const subsonicRound = ({ load = "", weaponName = "" }) => load === "subsonic" || /subsonic/i.test(weaponName);

/**
 * Whether an upgrade is a suppressor, by its name (Table 4.63, p275).
 * @param {string} name
 * @returns {boolean}
 */
export const isSuppressor = (name) => /suppressor/i.test(String(name ?? ""));

/**
 * Whether firing a weapon destroys its suppressor (the Hecate II, p310): a round that isn't subsonic through a fitted
 * suppressor.
 * @param {object} input
 * @param {boolean} input.subsonicSuppressor The weapon's quirk.
 * @param {boolean} input.suppressed A suppressor is fitted and intact.
 * @param {boolean} input.subsonic subsonicRound.
 * @returns {boolean}
 */
export const suppressorBurns = ({ subsonicSuppressor, suppressed, subsonic }) => Boolean(subsonicSuppressor && suppressed && !subsonic);

/**
 * Thermite's fire after a round (p307, p315): 1d4, and on a 4 the damage drops by 1. It never drops otherwise.
 * @param {number} damage
 * @param {number} roll The 1d4.
 * @returns {number}
 */
export function thermiteFade(damage, roll) {
	const now = Math.max(0, Math.trunc(Number(damage) || 0));
	return Number(roll) >= THERMITE.on ? Math.max(0, now - THERMITE.drop) : now;
}

/**
 * Whether a way of putting out a fire may lower a lasting one (p307, p315, p339): nothing lowers thermite's, and
 * dropping and rolling doesn't lower white phosphorus'. Water, a blanket and an extinguisher still work on phosphorus.
 * @param {string} lasting One of LASTING_FIRES, or "".
 * @param {string} method "water", "blanket", "extinguisher" or "roll" (module/rules/areas.js FIRE_DOUSING).
 * @returns {boolean}
 */
export function lowersFire(lasting, method) {
	if (lasting === "thermite") return false;
	if (lasting === "phosphorus") return method !== "roll";
	return true;
}

/**
 * Whether a fire lasts in its own way at the end of a round, in place of its Damage save (p315): thermite's does, and
 * so neither burns down nor spreads. A ruling: the book swaps the save's fading for the 1d4 and says thermite burns
 * until it consumes itself.
 * @param {string} lasting
 * @returns {boolean}
 */
export const fadesByDie = (lasting) => lasting === "thermite";

/**
 * The rules a bomb built from a raw explosive keeps from it (p315): its lasting fire, since a thermite bomb burns as
 * thermite does. The rest are the raw explosive's own.
 * @param {object[]} [rules] The raw explosive's rules.
 * @returns {object[]}
 */
export const bombRules = (rules = []) => (rules ?? []).filter((rule) => rule?.kind === "effect" && rule.key === "lastingFire");
