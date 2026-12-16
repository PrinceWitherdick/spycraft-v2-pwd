import { attackDefense, exposedDex, sightDefense, vehicleDefense } from "../../rules/combat.js";
import { campaignDefense } from "../campaign-play.js";
import { dodgeApart } from "../../rules/modifiers.js";
import { conditionModifiers } from "../../rules/conditions.js";
import { attackerRatings } from "../../rules/conflicts.js";
import { effectsToward, statusFocus } from "../conditions.js";
import { anticipatedBy } from "../combat-actions.js";
import { roundDefenses } from "../stance-moves.js";
import { baitedBy, rollRules, rollerContext } from "../feat-rules.js";
import { driverOf, turningOf, vehicleAboard } from "../vehicle-qualities.js";
import { movementOf } from "../../rules/vehicles.js";
import { chaseMotion, chaseRange } from "../conflict.js";
import { actorToken } from "../scene.js";
import { lightDefense, weatherDefense } from "../map-reading.js";
import { seesClose } from "../senses.js";
import { familiarBonusOf, mountDefenseOf } from "../drivers.js";
import { cargoDefenseRaise, flatFootedThisRoundOf } from "../guarding.js";

/** A target's Defense against an attack (p331, p343–344, p353, p356), and the rules that change it. */

/**
 * A target's feats and abilities that certainly apply against an attack
 * (module/actions/feat-rules.js), for its Defense and the threat it cuts.
 * @param {Actor} target
 * @param {object} attack
 * @param {object} attack.weapon The weapon as feats read it (weaponDescriptor), with `ranged`.
 * @param {string|null} attack.band rangeBand().
 * @param {string} attack.action
 * @param {string} attack.trick
 * @param {Actor} [attack.attacker] Whose conditions the rules may read, and whether they've been flat-footed this round
 *   (Fleeting Shadow, p80; M80).
 * @returns {{modifiers: object[], threat: number}}
 */
export function defenseRulesFor(target, { weapon, band, action, trick, attacker = null }) {
	// Whether the target has baited the attacker this scene (Bait and Switch, p70; M104).
	const from = attacker ? {
		statuses: attacker.system?.conditionEffects?.active ?? [...(attacker.statuses ?? [])], flatFootedRound: flatFootedThisRoundOf(attacker),
		baited: baitedBy(target, attacker.uuid)
	} : undefined;
	return rollRules(target, "defense", { ...rollerContext(target), weapon, band, action, trick, attacker: from });
}

/**
 * A target's Defense against an attack: what the attacker can and can't see,
 * smoke between them, and an Anticipate's dodge bonus while the target isn't
 * vulnerable (p343–344, p353, p356), the light it stands in, the campaign's
 * and its own feats'.
 * @param {Actor} target
 * @param {Actor} attacker
 * @param {object} input
 * @param {boolean} input.ignoreDodge Laser damage and gatling Autofire ignore dodge bonuses (p340, p303).
 * @param {object} input.effects The attack's effects (flechette's halving, p322; an anti-aircraft weapon's, p303).
 * @param {boolean} input.ranged
 * @param {{modifiers: object[]}} input.rules The target's defenseRulesFor().
 * @param {Item|null} [input.weapon] The weapon attacking, whose night vision or thermal sight counts against the dark.
 * @param {object|null} [input.chaseEdge] chaseRange(attacker, target).edge, when the caller already has it.
 * @param {string[]} [input.sights] sightsOf(attacker, weapon), when read once for many targets.
 * @param {boolean} [input.unaware=false] The target, unaware of any enemy, is vulnerable to this attack from hiding (p344;
 *   M142).
 * @returns {number}
 */
export function defenseFor(target, attacker, { ignoreDodge, effects, ranged, rules, weapon = null, chaseEdge, sights = null, unaware = false }) {
	const theirs = target.system.conditionEffects ?? null;
	// A fixated target is vulnerable to all but their focus, which their own Defense doesn't count (p343), and one unaware
	// of any enemy to an attack from hiding (p344).
	const exposed = !theirs?.vulnerable && (unaware || Boolean(effectsToward(target, attacker)?.vulnerable));
	// An Anticipate's dodge, or a hit's or a feat's for 1 full round (p187, p189): the better, as dodge bonuses don't add up.
	const round = roundDefenses(target, attacker);
	// The target's rules' dodge bonuses join their dodge bonus, which a vulnerable character loses and laser damage
	// ignores (Eye of the Storm, Foibles, p86, p51, p344; F-220); their other bonuses add as they are.
	const { dodge: ruleDodge, plain: rulePlain } = dodgeApart(rules.modifiers);
	const extraDodge = theirs?.vulnerable || exposed ? 0 : Math.max(anticipatedBy(target, attacker).dodge, round.dodge) + ruleDodge;
	// Night Training: never blinded against a target within 10 ft., unless deafened (p209).
	const closeSight = seesClose(attacker, target);
	return defenseAgainst(target, {
		attacker, ignoreDodge: ignoreDodge || exposed, halveDodgeSize: Boolean(effects.halveDodgeSize),
		// The target's own effects may halve their dodge bonus, rounded down, as flying on a Flight Mechanism does (p281).
		halveDodge: Boolean(effects.halveDodge) || Boolean(theirs?.halveDodge),
		halveSize: Boolean(effects.halveSizeDefense), extraDodge, antiAircraft: Boolean(effects.antiAircraft),
		// Turning Punch counts the target's dodge bonus twice (p187).
		doubleDodge: Boolean(effects.doubleDodge)
	})
		+ (exposed ? exposedDex(target.system.defense) : 0)
		// A feat's plain Defense bonus against this attacker for 1 full round (Fake Out, p187).
		+ round.plain
		+ sightDefense(attacker.system.conditionEffects ?? {}, theirs, { onFocus: statusFocus(attacker, "fixated", "source") === target.uuid, closeSight })
		// The light the target stands in (Table 5.14, module/actions/map-reading.js).
		+ lightDefense(attacker, actorToken(target), weapon, sights, { closeSight })
		// The scene's weather (Table 5.14, p353).
		+ weatherDefense(attacker, target)
		// A chase round's Defense Advantage, against the other chase participants for 1 full round (p369).
		+ ((chaseEdge === undefined ? chaseRange(attacker, target)?.edge : chaseEdge)?.defense ?? 0)
		// Gladiators' Defense against ranged attacks, and a catch phrase's morale bonus (p408–409).
		+ campaignDefense(target, { ranged })
		// The target's feats and abilities (module/actions/feat-rules.js).
		+ rulePlain;
}

/**
 * A target's Defense against this attacker (p331, p289). Laser damage and
 * gatling Autofire ignore dodge bonuses (p340, p303).
 * @param {Actor} target
 * @param {object} options
 * @param {Actor} options.attacker
 * @param {boolean} [options.ignoreDodge=false]
 * @param {boolean} [options.halveDodgeSize=false] Flechette halves dodge and Size bonuses, rounded down (p322).
 * @param {number} [options.extraDodge=0] A dodge bonus from outside the target's Defense, such as an Anticipate's (p356).
 * @param {boolean} [options.antiAircraft=false] An anti-aircraft weapon, which takes an aircraft's Acceleration lead away (p303).
 * @param {boolean} [options.doubleDodge=false] The target's dodge bonus counts twice (Turning Punch, p187).
 * @returns {number}
 */
export function defenseAgainst(target, {
	attacker, ignoreDodge = false, halveDodgeSize = false, halveDodge = false, halveSize = false, extraDodge = 0, antiAircraft = false, doubleDodge = false
}) {
	if (target.type === "vehicle") {
		const system = target.system;
		const driver = driverOf(target);
		const attributes = attacker.system.attributes ?? {};
		// The vehicle the attacker drives or rides in sets its own Ratings against the target's (p291; M158).
		const ride = attacker.type === "vehicle" ? attacker : vehicleAboard(attacker)?.vehicle ?? null;
		const defense = vehicleDefense({
			base: system.defense ?? 10,
			// Everyone in a chase is moving (Table 6.1; M158), so the driver's Dex counts.
			moving: Boolean(system.moving) || Boolean(chaseMotion(target)),
			driverDex: driver?.system.attributes?.dex?.mod ?? 0,
			// Race tires change its Turning Rating by the ground it's on (p298; M146).
			vehicle: { acceleration: system.acceleration, turning: turningOf(target) },
			// An attacker on foot rates their Str and Dex modifiers (p366), unless their effects set both (Flight, p281).
			attacker: attackerRatings({
				vehicle: ride && ride !== target ? { acceleration: ride.system.acceleration, turning: turningOf(ride) } : null,
				str: attributes.str?.mod ?? 0, dex: attributes.dex?.mod ?? 0, rating: attacker.system.conditionEffects?.footRatings
			}),
			antiAircraft: antiAircraft && movementOf(system.vehicleType) === "air"
		});
		// A mount takes its rider's Defense when higher (Mount Up, p194), and a vehicle or mount someone picked as
		// familiar gains their bonus (Vehicle Familiarity, p53).
		return mountDefenseOf(target, driver, defense, { ignoreDodge, halveDodgeSize, halveDodge, halveSize, doubleDodge }) + familiarBonusOf(target)
			// Defense its statuses give it, such as a Prey's spent Smash point (p367).
			+ conditionModifiers(target.statuses).defense;
	}
	const defense = target.system.defense;
	// A Transporter's cargo within 15 ft. takes their Defense when lower, before cover and other effects (Protect the
	// Package, p85; M80).
	return (defense ? attackDefense(defense, { ignoreDodge, halveDodgeSize, halveDodge, halveSize, extraDodge, doubleDodge }) : 10) + cargoDefenseRaise(target);
}
