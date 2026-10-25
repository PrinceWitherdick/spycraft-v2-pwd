import { postNote } from "../chat/cards.js";
import { cardState, commitCheckChange, postCheckCard, recordCheckChange, registerCardAction, registerCardControls } from "../chat/check-card.js";
import { postDamageCard } from "../chat/damage-card.js";
import { signed, t, warn } from "../i18n.js";
import { askActiveGm } from "../queries.js";
import { ammoAp, blankFraction, fireShots, matchGradeBonus, rockSalt, scaledIncrement, shotDamage } from "../rules/ammo.js";
import { combatProfile } from "../rules/character.js";
import { cardOutcome, coverHitOf } from "../rules/check-card.js";
import {
	ACTIONS,
	ATTACK_ACTIONS,
	COUP_DE_GRACE,
	ATTACK_TRICKS,
	AUTOFIRE,
	COVER,
	FINAL_ATTACK,
	SQUARE_DEFENSE,
	STRAFE,
	assembleAttack,
	criticalEffectDice,
	dispositionSide,
	laserDamage,
	opposedSides,
	footprintsOverlap,
	sizeReach,
	squaresApart,
	standsOpposite,
	attackDefense,
	attackKind,
	attributeDamage,
	canFireIndirect,
	firesOnlyIndirect,
	coverFireDc,
	drAgainst,
	forwardObserver,
	guidanceModifier,
	hangTime,
	hasHangTime,
	hitsFor,
	isTactical,
	isTerminalGuided,
	maxIncrements,
	maxSquares,
	maxVolleys,
	parseRange,
	rangePenalty,
	recoilPenalty,
	shotsUsed,
	exposedDex,
	sightDefense,
	strafeHits,
	strengthToDamage,
	threatCost,
	totalCover,
	unarmedDamage,
	vehicleDefense,
	// Self-guided weapons and adjusted fire (p302).
	ADJUST_FIRE_DC,
	LOCK_ON_PENALTY,
	SELF_GUIDANCE,
	SELF_GUIDED_MIN_SIZE,
	adjustFireBonus,
	selfGuidance,
	// Shared with the targeting readout's estimate (module/actions/attack-estimate.js).
	attackConditionPenalty,
	coverDefense,
	outOfRange,
	targetAttackBonus
} from "../rules/combat.js";
import { doublesDice } from "../rules/classes.js";
import { DAMAGE_KINDS, parseDamage } from "../rules/damage.js";
import { hasQuality, parseErrorThreat, parseQualities, qualityValue } from "../rules/gear-codes.js";
import { FLUID_EVENTS, anticipatedThreat, massiveFluid } from "../rules/initiative.js";
import { ALL_THUMBS_ERROR, villainCheck, visionRangePenalty } from "../rules/npc-qualities.js";
import { BASE_THREAT } from "../rules/skills.js";
import { WEAPON_CATEGORIES, attackBasics } from "../rules/weapons.js";
import { sizeSteps } from "../rules/grapple.js";
import { SYSTEM_ID } from "../system-id.js";
import { spendRollerDice } from "./action-dice.js";
import { animateAttack, animateHits } from "./animations.js";
import { AMMO_FLAG, ammoProfile, firedRecord, tracksAmmo } from "./ammo.js";
import { aimArea, attackArea } from "./area.js";
import { activeCampaign, cqbRangeOf } from "./campaign.js";
import { campaignDefense, catchPhraseOffer, isPlayerOrSpecial, natureModifier } from "./campaign-play.js";
import { rangeBand } from "../rules/campaign-qualities.js";
import { stackModifiers } from "../rules/modifiers.js";
import { askText, chooseMany, chooseOption, coverOptions, formDialog, modifierFields, num, rollQuickCheck, underwaterOf } from "./check.js";
import { SETTINGS, getSetting } from "../settings.js";
import { UNDERWATER, attackBlock, conditionModifiers } from "../rules/conditions.js";
import { addStatus, effectsToward, hasCondition, hiddenFrom, removeStatuses, statusFocus } from "./conditions.js";
import { finalAttackBlock, rageBlock } from "./condition-play.js";
import { convertsToSubdual } from "../rules/condition-play.js";
import { applyDamage, registerSaveConsequence, targetKind } from "./damage.js";
import { actorSize, grappleOf, isGrappling, registerGrapples, startGrapple } from "./grapple.js";
import { rollMorale } from "./morale.js";
import { delayAttack, registerHangTime } from "./hang-time.js";
import { registerContests } from "./contest.js";
import { interruptsStandOff, offerStandOff, registerStandOffs } from "./stand-off.js";
import { ZONE_FLAG, feetTo, newZone, pickSquare, registerSuppression, squareOccupied } from "./suppression.js";
import { combatantOf, firstUntrainedUse } from "./initiative.js";
import { anticipatedBy, canAct, recordAttack, takeAction } from "./combat-actions.js";
import { actorRules, epochs, rollRules, rollerContext, ruleToggles, spendRuleUses, targetContext, tickedRules, firstRound } from "./feat-rules.js";
import { IMPRECISE_EFFECTS, gearEntryOf, heatAfter, overheatError, scopedPenalty } from "../rules/gear-rules.js";
import { COUNTERMEASURES_ERROR, NO_THREAT, POINT_DEFENSE, capitalScaleBlocks, confusedByCountermeasures, hostModifiers, warheadHit } from "../rules/vehicle-qualities.js";
import { driverOf, roundKey, signatureOf } from "./vehicle-qualities.js";
import { guidanceFinds, movementOf } from "../rules/vehicles.js";
import { chaseRange } from "./conflict.js";
import { availableTricks, maximizeDice, perDieDamage, ruleNotes, trickActionsOf, weaponDescriptor } from "../rules/feat-rules.js";
import { matchWhen } from "../rules/feat-conditions.js";
import { attackQualityEffects } from "./npc-situation.js";
import { rollSave } from "./save.js";
import { actorToken, currentTargets, distanceBetween } from "./scene.js";
import { isCornered, lightDefense, sightsOf, wallCover } from "./map-reading.js";
import { flanksInCqb, sideCoverOf, sideNeverFlanked, sideOf } from "./team-rules.js";
import { keptNatural } from "../rules/check-feats.js";
import { drawnWeapons, isImprovised, readyForAttack, readyToUse } from "./readiness.js";
import { heldOneHanded } from "../rules/readiness.js";
import { readiedSingly, rangeStep, weaponAttackTime } from "../rules/weapon-handling.js";
import { afterThrown, registerWeaponHandling } from "./weapon-handling.js";
import { registerDisarm, startDisarm } from "./disarm.js";
import { registerExplosives } from "./explosives.js";
import { disarmInRange } from "../rules/disarm.js";
import { COMPASS, SETTING } from "../rules/explosives.js";

/**
 * Attacks (p329–363): a dialog for the target and the options Table 5.15
 * gives, the attack check as a check card with the target's Defense for its
 * DC, and damage rolled from the card once it hits.
 */

/** The weapon key for unarmed attacks, for the untrained-once-a-round rule. */
const UNARMED = "unarmed";

/** GM query that suppresses a final attack's target the attacker doesn't own. */
const SUPPRESS_QUERY = `${SYSTEM_ID}.suppress`;

/** Message flag marking a final attack's card whose target has been suppressed. */
const SUPPRESSED_FLAG = "suppressed";

/** A 5-ft. square; a Medium character's Reach (p329). */
const SQUARE = 5;

/**
 * A token's footprint in grid squares.
 * @param {Token} token
 * @returns {{x: number, y: number, w: number, h: number}}
 */
function footprint(token) {
	const size = canvas.grid.size;
	const document = token.document;
	return { x: Math.round(document.x / size), y: Math.round(document.y / size), w: document.width, h: document.height };
}

/**
 * How far one token's nearest square is from another's, in feet: 5 ft. when
 * adjacent, whatever their Size (p329), and 0 when they share a square, which
 * is all a Tiny or smaller character reaches (p351). Null on a gridless scene.
 * @param {Token|undefined} from
 * @param {Token|undefined} to
 * @returns {number|null}
 */
export function edgeDistance(from, to) {
	if (!from || !to || !canvas.ready || canvas.grid.isGridless) return null;
	const [a, b] = [footprint(from), footprint(to)];
	if (from !== to && footprintsOverlap(a, b)) return 0;
	return (squaresApart(a, b) + 1) * canvas.grid.distance;
}

/**
 * Whether two tokens are on opposing sides: one friendly and the other hostile (or secret).
 * @param {Token} a
 * @param {Token} b
 * @returns {boolean}
 */
const opposing = (a, b) => opposedSides(a.document.disposition, b.document.disposition);

/**
 * Whether a token's character can still threaten anyone: not out of the fight
 * or unable to act.
 * @param {Token} token
 * @returns {boolean}
 */
const fighting = (token) => Boolean(token.actor) && !token.actor.system.conditionEffects?.noActions && !hasCondition(token.actor, "helpless");

/**
 * Whether a token is engaged in melee (p330): an opponent able to fight stands next to it.
 * @param {Token|undefined} token
 * @returns {boolean}
 */
export function engagedInMelee(token) {
	if (!token || !canvas.ready || canvas.grid.isGridless) return false;
	const own = footprint(token);
	return canvas.tokens.placeables.some((other) => other !== token && fighting(other) && opposing(token, other)
		&& squaresApart(own, footprint(other)) === 0);
}

/**
 * Whether the attacker flanks the target (p343): a teammate able to fight
 * stands directly opposite, within Reach or CQB Range of the target. The
 * attacker must be adjacent with a melee or unarmed attack, or within CQB
 * Range with a ranged one. Attacking from hiding within Melee Range counts as
 * flanking with no teammate needed (p344).
 * @param {Token|undefined} attacker
 * @param {Token} target
 * @param {object} input
 * @param {boolean} input.melee  A melee or unarmed attack.
 * @param {number} input.reach   The attacker's Reach in feet.
 * @param {boolean} [input.hidden=false] The attacker is hidden.
 * @param {boolean} [input.inCqb] flanksInCqb(attacker.actor), when already read.
 * @returns {boolean}
 */
export function flanking(attacker, target, { melee, reach, hidden = false, inCqb }) {
	if (!attacker || !target || !canvas.ready || canvas.grid.isGridless) return false;
	const near = (token) => edgeDistance(token, target);
	const cqb = cqbRangeOf(attacker.actor);
	const distance = near(attacker);
	if (hidden && distance <= reach) return true;
	if (melee ? distance > reach : distance > cqb) return false;
	// A feat may count every opponent within the attacker's CQB Range as flanked (Tac-Squad Supremacy, p177).
	if (distance <= cqb && (inCqb ?? flanksInCqb(attacker.actor))) return true;
	const width = (target.document.width * canvas.grid.size) / 2 + canvas.grid.size / 2;
	return canvas.tokens.placeables.some((ally) => ally !== attacker && ally !== target && fighting(ally)
		&& dispositionSide(ally.document.disposition) === dispositionSide(attacker.document.disposition) && near(ally) <= cqb
		&& standsOpposite({ attacker: attacker.center, target: target.center, ally: ally.center, width }));
}

/**
 * @typedef {object} TargetSituation
 * @property {number|null} distance  Feet between the tokens, or null off the map; in a chase, the chase's range (p367).
 * @property {boolean} aimed         The attacker aimed at this target this round (p356).
 * @property {boolean} hidden        The attacker is hidden from the target (p344).
 * @property {boolean} unflankable   The target can't be flanked, by its own ability or its side's (p84, p86).
 * @property {boolean} flankedStatus The target has the flanked status, and can be flanked.
 * @property {boolean} intoMelee     The target is engaged in melee (p330).
 * @property {boolean} outOfMelee    The attacker is engaged in melee (p330).
 * @property {number} coverStep      The target's cover in quarters, from a hostage and walls (p344, p347).
 * @property {number|null} edge      Feet from the attacker's nearest square to the target's (edgeDistance), or null,
 *   as in a chase, where the map doesn't measure it.
 * @property {{feet: number, lead: number, smash: number, per: number, room: string}|null} chase chaseRange() when the
 *   two are on opposite sides of an active chase.
 * @property {(input: {melee: boolean, reach: number}) => boolean} flanksWith flanking() for this target, worked out
 *   once for each reach and kind of attack, since it looks at every token on the map.
 */

/**
 * What the map and the round say about attacking a target, whatever the
 * weapon. The attack dialog starts from these, as does the targeting readout
 * (module/actions/targeting.js); the player may change any of it.
 * @param {Actor} actor
 * @param {{token: Token, actor: Actor}|null} target
 * @param {Token|undefined} from The attacker's token.
 * @param {object} [options]
 * @param {boolean} [options.inCqb] flanksInCqb(actor), when read once for many targets.
 * @param {Function} [options.holders] cachedHolders(), shared by many targets, so each side's holders are read once.
 * @returns {TargetSituation}
 */
export function targetSituation(actor, target, from, { inCqb, holders } = {}) {
	// A pinned character is a hostage, ½ cover for whoever holds them (p344).
	const hostage = target ? grappleOf(target.actor).holding.some((uuid) => hasCondition(fromUuidSync(uuid), "pinned")) : false;
	const hidden = target ? hiddenFrom(actor, target.actor) : actor.statuses.has("hidden");
	const flanks = new Map();
	// In a chase, the distance is the Lead's, with the target pilot's Smash added (p367).
	const chase = target ? chaseRange(actor, target.actor) : null;
	// The target's side on the map, read once for what it gives the target.
	const side = target ? sideOf(target.token) : [];
	// A target that can't be flanked: by its own ability (Uncanny Dodge II, p86) or its side's (Ten Against Ten
	// Thousand, p84).
	const unflankable = Boolean(target) && (neverFlanked(target.actor) || sideNeverFlanked(target.token, side, holders));
	return {
		unflankable,
		distance: chase ? chase.feet : distanceBetween(from, target?.token),
		edge: chase ? null : edgeDistance(from, target?.token),
		chase,
		aimed: Boolean(target && combatantOf(actor)?.system.aimTarget === target.actor.uuid),
		// Hidden from the target, a hidden attacker flanks it (p344).
		hidden,
		// A flanked status marks flanking the map can't show, such as on a gridless scene.
		flankedStatus: !unflankable && Boolean(target && hasCondition(target.actor, "flanked")),
		// Firing into melee, or while in it (p330), as the tokens stand.
		intoMelee: Boolean(target && engagedInMelee(target.token)),
		outOfMelee: engagedInMelee(from),
		// A hostage gives ½ cover (p344); walls between the two give what the map shows (p347).
		coverStep: Math.max(hostage ? (actor.system.featEffects?.halveShieldCover ? 1 : 2) : 0, wallCover(from, target?.token) ?? 0,
			// The target's side may give it cover wherever it stands (Horde Basics, Portable Cover, p176, p51).
			target ? sideCoverOf(target.token, side, holders) : 0),
		flanksWith: ({ melee, reach }) => {
			const key = `${melee}:${reach}`;
			if (!flanks.has(key)) flanks.set(key, Boolean(target) && !unflankable && flanking(from, target.token, { melee, reach, hidden, inCqb }));
			return flanks.get(key);
		}
	};
}

/**
 * Whether an attack at a distance is within the attacker's Reach, Melee Range (p329). While the distance is the
 * map's, it's measured from edge to edge, so a Large or bigger target next to the attacker is in reach; a distance
 * the player typed is taken as given. With no distance, a melee or unarmed attack is taken to be in reach.
 * @param {number} feet The attack's distance; 0 or less when unknown.
 * @param {TargetSituation} situation
 * @param {object} input
 * @param {number} input.reach
 * @param {boolean} input.melee A melee or unarmed attack.
 * @returns {boolean}
 */
export function inReach(feet, situation, { reach, melee }) {
	if (!(feet > 0)) return melee;
	const measured = feet === situation.distance && situation.edge != null ? situation.edge : feet;
	return measured <= reach;
}

/**
 * What a weapon makes of a target's situation: the attacker's Reach with it,
 * which their Size sets (Table 5.13, p351) and the reach quality lengthens when
 * trained (p304, p329), and whether they flank the target (p343).
 * @param {TargetSituation} situation
 * @param {object} weapon
 * @param {{code: string}[]} weapon.qualityList The weapon's qualities, with its round's.
 * @param {boolean} weapon.trained
 * @param {string} weapon.kind attackKind().
 * @param {string} [weapon.size="M"] The attacker's Size (actorSize).
 * @param {{token: Token, actor: Actor}|null} target
 * @returns {{reach: number, melee: boolean, flanks: boolean}}
 */
export function weaponSituation(situation, { qualityList, trained, kind, size = "M" }, target) {
	const reach = sizeReach(size, SQUARE) + (trained && qualityList.some((quality) => quality.code === "RCH") ? qualityValue(qualityList, "RCH") ?? 0 : 0);
	const melee = kind === "melee" || kind === "unarmed";
	// Neither counts against a target that can't be flanked (situation.unflankable).
	const flanks = target ? situation.flankedStatus || situation.flanksWith({ melee, reach }) : false;
	return { reach, melee, flanks };
}

/**
 * Roll an attack check's d20: a natural 20 One in a Million makes it (p51), or rolled twice keeping the better
 * (Million Dollar Skill, p82), whose card names both rolls as a check's does (`rolledTwice`, module/actions/check-feats.js).
 * @param {{attackNatural20?: boolean, attackTwice?: boolean}} effects The attack's rule effects.
 * @returns {Promise<{natural: number, roll: Roll, rolledTwice?: {kept: number, other: number}}>}
 */
async function rollAttackD20(effects) {
	if (effects.attackNatural20) return { natural: 20, roll: await new Roll("20").evaluate() };
	const roll = await new Roll("1d20").evaluate();
	if (!effects.attackTwice) return { natural: roll.total, roll };
	const second = await new Roll("1d20").evaluate();
	const kept = keptNatural(roll.total, second.total);
	return { natural: kept.natural, roll: kept.keptSecond ? second : roll, rolledTwice: { kept: kept.natural, other: kept.other } };
}

/**
 * Whether a character can't be flanked, by their own ability (Uncanny Dodge II, p86).
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
export const neverFlanked = (actor) => Boolean(actor?.system?.featEffects?.neverFlanked);

/**
 * A range penalty as the attacker's eyes leave it: improved vision takes 2
 * off unless blinded (p450).
 * @param {Actor} actor
 * @param {number} penalty
 * @returns {number}
 */
export const sightedRange = (actor, penalty) => visionRangePenalty(penalty, {
	improvedVision: Boolean(actor.system.traits?.includes("improvedVision")), blinded: hasCondition(actor, "blinded")
});

/**
 * A target's feats and abilities that certainly apply against an attack
 * (module/actions/feat-rules.js), for its Defense and the threat it cuts.
 * @param {Actor} target
 * @param {object} attack
 * @param {object} attack.weapon The weapon as feats read it (weaponDescriptor), with `ranged`.
 * @param {string|null} attack.band rangeBand().
 * @param {string} attack.action
 * @param {string} attack.trick
 * @param {Actor} [attack.attacker] Whose conditions the rules may read (Fleeting Shadow, p80).
 * @returns {{modifiers: object[], threat: number}}
 */
export function defenseRulesFor(target, { weapon, band, action, trick, attacker = null }) {
	const from = attacker ? { statuses: attacker.system?.conditionEffects?.active ?? [...(attacker.statuses ?? [])] } : undefined;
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
 * @returns {number}
 */
export function defenseFor(target, attacker, { ignoreDodge, effects, ranged, rules, weapon = null, chaseEdge, sights = null }) {
	const theirs = target.system.conditionEffects ?? null;
	// A fixated target is vulnerable to all but their focus, which their own Defense doesn't count (p343).
	const exposed = !theirs?.vulnerable && Boolean(effectsToward(target, attacker)?.vulnerable);
	const extraDodge = theirs?.vulnerable || exposed ? 0 : anticipatedBy(target, attacker).dodge;
	return defenseAgainst(target, {
		attacker, ignoreDodge: ignoreDodge || exposed, halveDodgeSize: Boolean(effects.halveDodgeSize), halveDodge: Boolean(effects.halveDodge),
		halveSize: Boolean(effects.halveSizeDefense), extraDodge, antiAircraft: Boolean(effects.antiAircraft)
	})
		+ (exposed ? exposedDex(target.system.defense) : 0)
		+ sightDefense(attacker.system.conditionEffects ?? {}, theirs, { onFocus: statusFocus(attacker, "fixated", "source") === target.uuid })
		// The light the target stands in (Table 5.14, module/actions/map-reading.js).
		+ lightDefense(attacker, actorToken(target), weapon, sights)
		// A chase round's Defense Advantage, against the other chase participants for 1 full round (p369).
		+ ((chaseEdge === undefined ? chaseRange(attacker, target)?.edge : chaseEdge)?.defense ?? 0)
		// Gladiators' Defense against ranged attacks, and a catch phrase's morale bonus (p408–409).
		+ campaignDefense(target, { ranged })
		// The target's feats and abilities (module/actions/feat-rules.js).
		+ stackModifiers(rules.modifiers.map((modifier) => ({ ...modifier, value: Number(modifier.value) || 0 }))).total;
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
 * @returns {number}
 */
export function defenseAgainst(target, {
	attacker, ignoreDodge = false, halveDodgeSize = false, halveDodge = false, halveSize = false, extraDodge = 0, antiAircraft = false
}) {
	if (target.type === "vehicle") {
		const system = target.system;
		const driver = driverOf(target);
		const attributes = attacker.system.attributes ?? {};
		return vehicleDefense({
			base: system.defense ?? 10,
			moving: system.moving,
			driverDex: driver?.system.attributes?.dex?.mod ?? 0,
			vehicle: { acceleration: system.acceleration, turning: system.turning },
			// An attacker on foot rates their Str and Dex modifiers (p366).
			attacker: { acceleration: Math.max(0, attributes.str?.mod ?? 0), turning: Math.max(0, attributes.dex?.mod ?? 0) },
			antiAircraft: antiAircraft && movementOf(system.vehicleType) === "air"
		})
			// Defense its statuses give it, such as a Prey's spent Smash point (p367).
			+ conditionModifiers(target.statuses).defense;
	}
	const defense = target.system.defense;
	return defense ? attackDefense(defense, { ignoreDodge, halveDodgeSize, halveDodge, halveSize, extraDodge }) : 10;
}

/**
 * Whether a self-guided weapon can't find a vehicle by the signature it tracks (p293).
 * @param {string|null} guidance selfGuidance's.
 * @param {Actor|null|undefined} target
 * @returns {boolean}
 */
export const guidedBlind = (guidance, target) => Boolean(guidance) && target?.type === "vehicle" && !guidanceFinds(guidance, movementOf(target.system.vehicleType));

/**
 * The signature Defense a self-guided weapon meets on a vehicle (Table 4.75, Table 4.78, p293–302), or null when
 * the weapon or the target doesn't use one.
 * @param {string|null} guidance selfGuidance's.
 * @param {Actor|null|undefined} target
 * @param {string|null} [room] The Maneuvering Room, in a chase.
 * @returns {number|null}
 */
export function guidedSignature(guidance, target, room = null) {
	const kind = SELF_GUIDANCE[guidance]?.signature;
	return kind && target?.type === "vehicle" ? signatureOf(target, kind, { room }) : null;
}

/**
 * The lock-on check a self-guided shot may use (p302): the latest successful one by this attacker, with this weapon,
 * on this target, that no shot has used yet.
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {Actor} target
 * @returns {string|null} The lock-on card's id.
 */
export function findLock(actor, weapon, target) {
	const recent = game.messages.contents.slice(-100).reverse();
	// Shots come after the lock they use, so walking back from the newest meets them first.
	const used = new Set();
	for (const message of recent) {
		const state = cardState(message);
		if (state?.actor !== actor.uuid || !state.attack) continue;
		if (state.attack.lockFrom) used.add(state.attack.lockFrom);
		const lock = state.attack.lockOn;
		if (lock?.weapon === weapon.id && lock.target === target.uuid && !used.has(message.id) && cardOutcome(state).success === true) {
			return message.id;
		}
	}
	return null;
}

/**
 * The adjustments a forward observer has made to this attacker's indirect fire on a target (p302).
 * @param {Actor} actor
 * @param {Actor|null|undefined} target
 * @returns {number}
 */
function adjustmentsOn(actor, target) {
	const adjusted = actor.getFlag(SYSTEM_ID, "adjustFire");
	return target && adjusted?.target === target.uuid ? adjusted.count ?? 0 : 0;
}

/**
 * A forward observer adjusts the fire an indirect attack card shows (p302): the selected character's Tactics (Int)
 * check against DC 15, and on a success the attacker's next indirect attack on the same target gains another +1
 * morale (up to their Wis modifier).
 * @param {ChatMessage} message
 */
async function adjustFire(message) {
	const state = cardState(message);
	const attacker = fromUuidSync(state?.actor ?? "");
	const target = state?.attack?.target?.uuid ?? "";
	const observer = canvas.tokens?.controlled.find((token) => token.actor && token.actor !== attacker)?.actor ?? null;
	if (!attacker || !target) return warn("spycraft.damage.noTargets");
	if (!observer) return warn("spycraft.attack.adjustNoObserver");
	const card = await rollQuickCheck(observer, { skill: "tactics", attribute: "int", dc: ADJUST_FIRE_DC, reason: t("spycraft.attack.adjustFire") });
	if (!card || cardOutcome(cardState(card)).success !== true) return;
	const adjusted = attacker.getFlag(SYSTEM_ID, "adjustFire");
	const next = adjusted?.target === target ? (adjusted.count ?? 0) + 1 : 1;
	if (attacker.isOwner) await attacker.setFlag(SYSTEM_ID, "adjustFire", { target, count: next });
	await postNote(attacker, t("spycraft.attack.adjusted", { name: observer.name, count: next }));
}

/**
 * Whether sneak attack dice apply against a target whatever the flanking:
 * it's flat-footed, helpless or vulnerable (p341).
 * @param {Actor} actor
 * @returns {boolean}
 */
const targetOpen = (actor) => ["flatFooted", "helpless", "vulnerable"].some((status) => hasCondition(actor, status));

/**
 * An agent's or NPC's weapons, and unarmed, as the dialog lists them.
 * @param {Actor} actor
 * @returns {Item[]}
 */
export function weaponsOf(actor) {
	return actor.items.filter((item) => item.type === "weapon").sort((a, b) => a.sort - b.sort);
}

/**
 * A weapon that belongs on a vehicle: a vehicle weapon, or one installed in a vehicle (p248, p299).
 * @param {Item} item
 * @returns {boolean}
 */
export const isVehicleWeapon = (item) => (item.system.category === "vehicle") || Boolean(item.system.installedIn);

/**
 * The weapons in an agent's Primary and Secondary Weapon boxes (p501): the ones
 * chosen for them, or else the first in sheet order. Vehicle weapons go with
 * their vehicle.
 * @param {Actor} actor
 * @returns {{weapons: Item[], primary: Item|undefined, secondary: Item|undefined}}
 */
export function weaponSlots(actor) {
	const gear = actor.system.gear;
	const weapons = weaponsOf(actor).filter((item) => !isVehicleWeapon(item));
	const chosen = (id, taken) => (id ? weapons.find((item) => (item.id === id) && (item !== taken)) : undefined);
	let primary = chosen(gear.primaryWeapon);
	let secondary = chosen(gear.secondaryWeapon, primary);
	const others = weapons.filter((item) => (item !== primary) && (item !== secondary));
	primary ??= others.shift();
	secondary ??= others.shift();
	return { weapons, primary, secondary };
}

/**
 * How the attacker uses a weapon (Table 4.77, p301): the attribute, and whether they're trained. An NPC's
 * proficiencies are derived (module/rules/npc.js): every one for an NPC that fights (p454).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {boolean} [indirect=false] Fired at a square out of sight (p302).
 */
function basicsFor(actor, weapon, indirect = false) {
	return attackBasics(weapon?.system.category ?? "unarmed", {
		proficiencies: [...(actor.system.proficiencies ?? [])], qualities: weapon?.system.qualityList ?? [],
		subCategory: weapon?.system.subCategory ?? "", indirect
	});
}

/**
 * How the attacker fires a weapon at a target in sight and, for one capable
 * of indirect fire, at a square out of sight, which uses Indirect with Int
 * (p302, p316). A weapon only its Indirect proficiency allows can still fire.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @param {{code: string}[]} [qualities] The weapon's qualities, with its round's.
 * @returns {{sighted: object, outOfSight: object|null, allowed: boolean}}
 */
export function fireBasics(actor, weapon, qualities = weapon?.system.qualityList ?? []) {
	const sighted = basicsFor(actor, weapon);
	const outOfSight = canFireIndirect(weapon?.system.category ?? "unarmed", qualities) ? basicsFor(actor, weapon, true) : null;
	return { sighted, outOfSight, allowed: sighted.allowed || Boolean(outOfSight?.allowed) };
}

/**
 * An actor's combat profile (module/rules/character.js): its base attack,
 * Size modifier, and the armor and helmet a Called Shot has to get past.
 * @param {Actor|null|undefined} actor
 * @returns {import("../rules/character.js").CombatProfile}
 */
export const combatOf = (actor) => actor?.system.combat ?? combatProfile();

/**
 * The attack modifiers a weapon takes from the vehicle it's installed in, such as a drone's −4 (p294).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {object[]} For an attack's rule modifiers.
 */
export function installedModifiers(actor, weapon) {
	const host = weapon?.system.installedIn ? actor.items.get(weapon.system.installedIn) : null;
	// Simulator Jockey ignores a drone's penalty (p195).
	return host && !actor.system?.featEffects?.droneControl ? hostModifiers(gearEntryOf(host)) : [];
}

/**
 * A weapon's range increment and how many increments it reaches (p303,
 * p349): the weapon's increment, or 5 ft. × (Str modifier + 1, at least 2)
 * for a thrown melee weapon; special ammunition's scaling and frangible's 2
 * increments less (p322); gunmen's doubled increments (p409). Also the penalty
 * per increment past the first: −3 for mortars and rocket launchers (p300, p317).
 * @param {object|undefined} system The weapon's system data.
 * @param {string} category
 * @param {object} input
 * @param {number} input.thrown    Hands a thrown melee weapon takes; 0 if not thrown.
 * @param {number} input.strMod
 * @param {object} input.effects   The loaded round's effects (ammoProfile).
 * @returns {{increment: number|null, limit: number, step: number}}
 */
export function weaponRange(system, category, { thrown, strMod, effects }) {
	const range = parseRange(system?.range);
	// The increment as the weapon's upgrades leave it (a heavy or extended barrel, a sawed-off shotgun, p317–320).
	const printed = system?.rangeIncrement ?? range.increment;
	const base = thrown ? SQUARE * Math.max(2, strMod + 1) : scaledIncrement(printed, effects.rangeScale ?? 1) + (printed ? effects.rangeAdd ?? 0 : 0);
	const increment = base ? base * activeCampaign().rangeIncrements : base;
	const limit = maxIncrements(category, thrown ? null : range.thrown, strMod) + (thrown ? 0 : effects.rangeIncrements ?? 0);
	return { increment, limit, step: rangeStep({ category, subCategory: system?.subCategory ?? "" }) };
}

/**
 * Whether a self-guided weapon can't take on a target: anything smaller than Large (p302).
 * @param {string|null} guidance selfGuidance().
 * @param {Actor|null|undefined} target
 * @returns {boolean}
 */
export const tooSmallToGuide = (guidance, target) => Boolean(guidance && target) && sizeSteps(SELF_GUIDED_MIN_SIZE, actorSize(target)) < 0;

/**
 * Whether an attack of this kind can't be made underwater without special gear: only unarmed, melee and explosive
 * attacks can (p351).
 * @param {boolean} underwater
 * @param {string} kind attackKind().
 * @returns {boolean}
 */
export const barredUnderwater = (underwater, kind) => underwater && !UNDERWATER.kinds.includes(kind);

/**
 * @typedef {object} AttackerStanding
 * @property {object} combat         combatOf(actor): Base Attack and Size.
 * @property {boolean} underwater
 * @property {number} campaignAttack The campaign's attack modifier (p410).
 * @property {{bonus: number, errorIncrease: number}} npc The NPC qualities' effects on an attack (attackQualityEffects).
 */

/**
 * What the attacker brings to every attack, whatever the weapon or target.
 * @param {Actor} actor
 * @returns {AttackerStanding}
 */
export const attackerStanding = (actor) => ({
	combat: combatOf(actor),
	underwater: underwaterOf(actor),
	campaignAttack: activeCampaign().attack,
	npc: attackQualityEffects(actor)
});

/**
 * The assembleAttack options (module/rules/combat.js) that come from the weapon, the map and the attacker's
 * choices. rollAttack adds those only its dialog asks for; the targeting readout (module/actions/attack-estimate.js)
 * takes these alone, so the two add up an attack the same way.
 * @param {Actor} actor
 * @param {object} attack
 * @param {object|undefined} attack.system   The weapon's system data; undefined unarmed.
 * @param {string} attack.category
 * @param {string} attack.kind               attackKind().
 * @param {string} attack.attribute          The attribute the attack uses.
 * @param {boolean} attack.ranged            Ranged, a thrown melee weapon included.
 * @param {boolean} attack.adjacent          Within Melee Range (inReach).
 * @param {Actor|null|undefined} attack.target
 * @param {number} attack.distancePenalty    rangePenalty()'s, before the attacker's eyes take it in.
 * @param {object|null} attack.guide         SELF_GUIDANCE's entry, for a self-guided weapon.
 * @param {boolean} attack.unlocked          A self-guided shot with no lock, which takes −20 (p302).
 * @param {object|null} attack.guided        A terminal-guided attack's Aims (guidanceModifier), or null.
 * @param {number} attack.delay              Rounds of hang time.
 * @param {object} attack.choices
 * @param {string} [attack.choices.action="standardAttack"]
 * @param {boolean} attack.choices.aim
 * @param {boolean} attack.choices.brace
 * @param {boolean} attack.choices.intoMelee
 * @param {boolean} attack.choices.outOfMelee
 * @param {boolean} attack.choices.flanking
 * @param {string} [attack.choices.mode="S"]  The fire mode, for recoil.
 * @param {boolean} [attack.choices.twoHands=false]
 * @param {boolean} [attack.choices.calculated=false] A calculated shot, for match grade rounds (p323).
 * @param {{modifiers: object[], effects: object}} attack.rules The attacker's attack rollRules().
 * @param {object|null} [attack.chaseEdge] The target situation's chase.edge.
 * @param {AttackerStanding} [standing]
 * @returns {object}
 */
export function attackOptions(actor, {
	system, category, kind, attribute, ranged, adjacent, target, distancePenalty, guide, unlocked, guided, delay, choices, rules, chaseEdge = null
}, standing = attackerStanding(actor)) {
	const { action = "standardAttack", aim, brace, intoMelee, outOfMelee, flanking: flanks, mode = "S", twoHands = false, calculated = false } = choices;
	const effects = rules.effects;
	const strength = actor.system.attributes.str.value;
	const strafe = action === "strafe";
	return {
		npc: actor.type !== "agent",
		// Improved vision takes 2 off the range penalty unless blinded (p450). A Strafe's targets each carry their own.
		range: strafe || guide?.noRange ? 0 : sightedRange(actor, distancePenalty),
		// An extended collapsible stock takes some off (p303).
		recoil: kind === "firearm" ? recoilPenalty({ recoil: Math.max(0, (system?.recoilValue ?? 0) - (effects.recoilCut ?? 0)), strength, mode, braced: brace, twoHands, strafe }) : 0,
		intoMelee,
		outOfMelee,
		reachAdjacent: adjacent,
		strength,
		aim,
		brace,
		flanking: flanks,
		// What the target's conditions give attackers (p342–344): helpless gives any attack from Melee Range +4.
		// A fixated target is blinded and deafened to all but their focus, so other attackers gain +2 (p343).
		target: targetAttackBonus(target ? effectsToward(target, actor)?.attackers : null, { adjacent, ranged }),
		// Drunk costs 2 with every Dex- and Wis-based check, attacks keyed to them included (p343).
		// Underwater, unarmed attacks take no penalty; melee ones take 2 more error range, explosives 2 to set (p351).
		conditions: attackConditionPenalty(actor.system.conditionEffects ?? {}, { ranged, attribute, kind, underwater: standing.underwater }),
		size: standing.combat.sizeModifier,
		// Subtle costs every attack 1 (p410). Black and white adds 2 against the other nature (p408).
		campaign: standing.campaignAttack + (strafe ? 0 : natureModifier(actor, target)),
		quality: standing.npc.bonus,
		// Special ammunition's own bonuses (p323).
		ammo: [
			{ value: effects.attack ?? 0 },
			{ type: "gear", value: action === "autofire" ? effects.autofireGear ?? 0 : 0 },
			{ value: matchGradeBonus({ calculated, aim, brace, action, wisMod: actor.system.attributes.wis.mod }) }
		].filter((modifier) => modifier.value),
		guidance: (guided && !delay ? guidanceModifier(guided) : 0) + (unlocked ? LOCK_ON_PENALTY : 0),
		// A forte with the weapon's proficiency: +1 with every attack using it (p30).
		forte: actor.system.proficiencyFortes?.has?.(WEAPON_CATEGORIES[category]?.proficiency ?? "") ? 1 : 0,
		// A chase round's Attack Advantage, against the other chase participants for 1 full round (p369).
		feats: chaseEdge?.attack ? [...rules.modifiers, { label: "feat", name: t("spycraft.conflictScenes.chaseAttack"), value: chaseEdge.attack }] : rules.modifiers,
		effects
	};
}

/**
 * Show only the attack dialog's fields the chosen action and trick use, and
 * hide a section left with none. Hidden fields are disabled too, so they're
 * neither submitted nor validated. A trick only goes with a Standard Attack.
 * @param {HTMLElement} root
 */
function toggleAttackFields(root) {
	const action = root.querySelector("[name=action]")?.value;
	// A feat's trick may go with an action besides a Standard Attack, such as a Kick (module/rules/feat-rules.js).
	const trickSelect = root.querySelector("[name=trick]");
	const trickActions = trickSelect?.closest("[data-show-action]")?.dataset.showAction.split(" ") ?? ["standardAttack"];
	const trick = trickActions.includes(action) ? trickSelect?.value : "none";
	// Firing into or out of melee only matters to a melee weapon once it's thrown (p303, p330).
	const thrown = Boolean(root.querySelector("[name=thrown]")?.checked);
	for (const element of root.querySelectorAll("[data-show-action], [data-show-trick], [data-show-thrown]")) {
		const { showAction, showTrick, showThrown } = element.dataset;
		const shown = (!showAction || showAction.split(" ").includes(action)) && (!showTrick || showTrick.split(" ").includes(trick))
			&& (showThrown === undefined || thrown);
		element.hidden = !shown;
		for (const field of element.querySelectorAll("input, select")) field.disabled = !shown;
	}
	for (const fieldset of root.querySelectorAll("fieldset[data-toggled]")) {
		fieldset.hidden = ![...fieldset.children].some((child) => child.tagName !== "LEGEND" && !child.hidden);
	}
}

/**
 * Ask for, roll and post an attack.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {string|null} [options.weapon] An owned weapon's id; null for unarmed.
 * @param {"attack"|"subdue"|"disarm"|null} [options.command] A trained animal's command (p448–453): subdue turns its
 *   damage to subdual, and disarm makes a Disarm action, an opposed check with no DC and 2 more error range (p358).
 * @param {{action?: string, finalFrom?: string, suppressed?: boolean}|null} [options.preset] Choices to open the
 *   dialog with, such as the final attack a move through suppressive fire draws; `suppressed` when the target has
 *   been suppressed already (module/actions/suppression.js).
 * @param {{contest: object, action: "disarm"|"disarmResist", modifiers: object[], free?: boolean}|null} [options.opposed]
 *   One side's check of an opposed Disarm, linked to its contest card (module/actions/disarm.js, p358): no target or DC,
 *   each side's bonuses for two hands and Size, and no action charged when `free`.
 * @param {{triggers: string[], directional: boolean, kit: boolean}|null} [options.charge] Setting an explosive
 *   (module/actions/explosives.js, p314): a 1-minute check against no target, −4 without a demolitions kit.
 * @param {boolean} [options.gadget=false] A gadget weapon's attack whose Mechanism's use is already spent
 *   (module/actions/gadgets.js).
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollAttack(actor, { weapon: weaponId = null, command = null, preset = null, opposed = null, charge = null, gadget = false } = {}) {
	if (!actor.isOwner) return warn("spycraft.dice.notOwner", { name: actor.name });
	// Dazed, stunned and unconscious characters take no actions (p342–344).
	if (!canAct(actor)) return null;
	// A paralyzed character, or a terrified one with nowhere to run, makes no attack at all (p344).
	// Terrified with nowhere to flee on the map (p344, module/actions/map-reading.js).
	const cornered = isCornered(actor);
	const ruledOut = attackBlock(actor.system.conditionEffects, null, { cornered });
	if (ruledOut) return warn(`spycraft.combat.${ruledOut}`, { name: actor.name });
	const weapon = weaponId ? actor.items.get(weaponId) : null;
	const system = weapon?.system;
	const category = system?.category ?? "unarmed";
	const kind = attackKind(category);
	// An explosive is set rather than attacked with (p314).
	if (category === "explosive" && !charge) {
		const { setCharge } = await import("./explosives.js");
		return setCharge(actor, weapon, rollAttack);
	}
	// A gadget's Attack Mechanism spends its use first, and a blast destroys the gadget after (p281).
	if (category === "gadget" && !gadget) {
		const { fireGadgetWeapon } = await import("./gadgets.js");
		return fireGadgetWeapon(actor, weapon, rollAttack);
	}
	const modes = system?.fireModes ?? [];
	// The round loaded may print its own error/threat and qualities, and has rules of its own (p322–323).
	const profile = ammoProfile(actor, weapon);
	// The round's effects, joined after the dialog by the feats' and abilities' (module/actions/feat-rules.js).
	let effects = profile.effects;
	const qualityList = [...(system?.qualityList ?? []), ...parseQualities(profile.qualities ?? "")];
	const has = (code) => qualityList.some((quality) => quality.code === code);
	const { sighted, outOfSight, allowed } = fireBasics(actor, weapon, qualityList);
	const indirectCapable = Boolean(outOfSight);
	// A mortar has no direct fire to choose (p302, p316).
	const indirectOnly = indirectCapable && (!sighted.allowed || firesOnlyIndirect(category));
	if (!allowed) return warn("spycraft.attack.trainedOnly", { weapon: weapon.name });
	const ammoRanges = profile.errorThreat ? parseErrorThreat(profile.errorThreat) : { error: null, threat: null };
	// An agent's shots are counted (p225, p356); an empty weapon can't Autofire, Strafe or burst.
	const ammo = tracksAmmo(actor, weapon) ? system.ammoState : null;
	const loaded = ammo ? ammo.loaded : Infinity;
	// What the weapon is, for feats and abilities that change the dialog's choices before it opens.
	const weaponContext = {
		...weaponDescriptor({ category, subCategory: system?.subCategory, hands: system?.hands, qualityList }, weapon?.name ?? "", weapon?.id ?? null),
		// A weapon not drawn yet is drawn before the attack (p358), so it's readied by the time it's made.
		readied: true, improvised: undefined
	};
	const roller = rollerContext(actor);
	// The attacker's rules, the vehicle they're aboard's among them (aboardVehicleRules), read once until the dialog
	// closes and once again after.
	const dialogRules = actorRules(actor);
	const earlyEffects = (action) => rollRules(actor, "attack", { ...roller, weapon: weaponContext, action }, { scope: "attack", rules: dialogRules }).effects;
	// Rock and Roll! makes each volley 2 shots, so the shots left reach further (p184).
	const autofireScale = earlyEffects("autofire").shotScale ?? 1;
	const strafeScale = earlyEffects("strafe").shotScale ?? 1;
	const volleyLimit = ammo ? maxVolleys(Math.floor(ammo.loaded / autofireScale + 1e-9), has("GAT")) : AUTOFIRE.maxVolleys;
	const squareLimit = ammo ? maxSquares(Math.floor(ammo.loaded / strafeScale + 1e-9)) : STRAFE.maxSquares;
	// A Disarm's opposed check and a charge's setting check are made against no target, range or cover, and draw
	// nothing first (p314, p358). A Disarm chosen in the dialog is still aimed at its target until its contest starts.
	const untargeted = Boolean(opposed || charge);
	const targets = untargeted ? [] : currentTargets();
	const target = targets[0] ?? null;
	// Caltrops attack a square, never a character (p307): with someone targeted, the user clears the target first.
	if (target && earlyEffects("standardAttack").squareOnly) return warn("spycraft.weaponHandling.squareOnly", { weapon: weapon.name });
	// Gladiators: no one interrupts a Stand Off (p409). The GC may still allow it.
	if (interruptsStandOff(actor, target?.actor)) {
		warn("spycraft.standOff.noInterrupt", { name: target.token.name });
		if (!game.user.isGM) return null;
	}
	// A self-guided weapon must lock on first and can't take on anything smaller than Large (p302).
	const guidance = weapon ? selfGuidance(qualityList) : null;
	if (tooSmallToGuide(guidance, target?.actor)) {
		warn("spycraft.attack.selfGuidedTooSmall", { name: target.token.name });
		if (!game.user.isGM) return null;
	}
	// Radar can't pick a ground vehicle out of the clutter, and only sonar finds anything by sonar (p293).
	if (guidedBlind(guidance, target?.actor)) {
		warn("spycraft.attack.guidanceBlind", { name: target.token.name });
		if (!game.user.isGM) return null;
	}
	const lock = guidance && target ? findLock(actor, weapon, target.actor) : null;
	const from = actorToken(actor)?.object;
	// An area attack with no one targeted is thrown or fired at a spot on the map, aimed before the check;
	// that gives its distance, and where a hit goes off or a miss deviates from (p331, p345, p348).
	const areaDamage = !target && !untargeted && weapon ? standardDamage(actor, weapon) : null;
	const aimSpot = areaDamage?.area?.kind ? await aimArea(weapon.name, areaDamage.area, areaDamage.formula) : null;
	// What the map and the round already say, for the dialog to start from; the player may change any of it.
	const situation = targetSituation(actor, target, from);
	const aimFeet = aimSpot ? distanceBetween(from, aimSpot) : null;
	const distance = situation.distance ?? aimFeet;
	const { aimed, chase } = situation;
	// Reach quality adds its feet (p304); flanking needs a teammate opposite, or hiding (p343–344).
	const { reach, melee, flanks } = weaponSituation(situation, { qualityList, trained: sighted.trained, kind, size: actorSize(actor) }, target);
	const armor = combatOf(target?.actor);
	const firearm = kind === "firearm";
	// A Disarm's opposed check, a commanded Disarm (p448, p358) and a charge's setting check have one action each.
	const fixedAction = opposed ? (opposed.action === "disarm" ? "disarm" : "standardAttack") : command === "disarm" ? "disarm" : charge ? "setCharge" : null;
	const actions = fixedAction ? [fixedAction] : ATTACK_ACTIONS.filter((action) => {
		if (action === "autofire") return modes.includes("F") && volleyLimit > 0;
		if (action === "strafe") return firearm && modes.includes("F") && squareLimit > 0;
		if (action === "suppressiveFire" || action === "coverFire") return firearm && loaded >= shotsUsed({ action });
		// A feat's or ability's final attack may be made with any weapon (Combat Instincts, Mobile Offense, p174, p177);
		// Cover Fire's and Suppressive Fire's come from a firearm.
		if (action === "finalAttack") return (firearm || preset?.finalFrom === "feat") && loaded >= 1;
		if (action === "kick" || action === "pummel") return kind === "unarmed";
		// Only against a helpless target in reach (p358).
		if (action === "coupDeGrace") return !target || hasCondition(target.actor, "helpless");
		// Unarmed, or holding a 1-handed weapon (p359).
		if (action === "grapple") return !weapon || system.hands === 1;
		return true;
	});
	const standardEffects = earlyEffects("standardAttack");
	const tricks = fixedAction ? [] : ATTACK_TRICKS.filter((trick) => {
		// Revolver Basics and Steel Rain let weapons without it fire a Burst (p184).
		if (trick === "burst") return (modes.includes("B") || Boolean(standardEffects.burstMode)) && loaded >= shotsUsed({ trick });
		if (trick === "bounce") return kind === "hurled" || Boolean(standardEffects.bounceMode);
		return true;
	});
	// Feats' and class abilities' tricks for this weapon's group, with the actions each goes with (p178).
	const featTricks = fixedAction ? [] : availableTricks(dialogRules, { kind, action: null });
	const trickActions = [...new Set(["standardAttack", ...featTricks.flatMap(trickActionsOf)])].join(" ");
	const strength = actor.system.attributes.str.value;
	// Strafe's chain of squares, nearest target first; empty squares between count too (p362–363).
	const chain = targets.map((entry) => ({ ...entry, distance: distanceBetween(from, entry.token) ?? 0 }))
		.sort((a, b) => a.distance - b.distance)
		.map((entry, index) => ({ ...entry, square: index + 1 }));
	if (target && hiddenFrom(target.actor, actor)) warn("spycraft.attack.targetHidden", { name: target.token.name });
	// Feats' and class abilities' rules (module/actions/feat-rules.js): those the dialog can't decide are boxes.
	const attackContext = {
		...roller, weapon: weaponContext, aimed, braced: actor.statuses.has("braced"),
		target: target ? { ...targetContext(target.actor), flanked: flanks } : undefined
	};
	const offeredRules = new Map([
		...rollRules(actor, "attack", attackContext, { scope: "attack", rules: dialogRules }).offered,
		...rollRules(actor, "damage", attackContext, { rules: dialogRules }).offered
	].map((entry) => [entry.ref, entry]));
	const featToggles = ruleToggles(actor, [...offeredRules.values()]);
	// Tradeoffs the player may take on this attack: a penalty for damage (All-Out Attack, Bullseye).
	// No Quarter gives up sneak attack dice, as many as the character has (p197).
	const sneakHeld = (actor.system.sneakAttack ?? 0) + (standardEffects.sneakDice ?? 0);
	const tradeoffs = dialogRules.filter((rule) => rule.kind === "tradeoff" && matchWhen(rule.when, attackContext) !== false && (rule.trade !== "sneak" || sneakHeld > 0))
		.map((rule, index) => ({ index, ref: rule.ref, name: rule.name, text: rule.text, max: rule.trade === "sneak" ? Math.min(rule.max, sneakHeld) : rule.max, rule }));

	// Adjusted fire's morale on this target so far (p302).
	const adjustedMorale = indirectCapable ? adjustFireBonus(adjustmentsOn(actor, target?.actor), actor.system.attributes?.wis?.mod ?? 0) : 0;
	const form = await formDialog("attack", {
		// Sneak attack dice the feats give, for a target that's flanked or can't defend itself (p341). An ambush's in the
		// surprise round it opened, against anyone, are a rule's (sneakDice, module/actions/ambush.js, p170).
		sneak: target && (flanks || targetOpen(target.actor)) ? actor.system.sneakAttack ?? 0 : 0,
		weapon: weapon?.name ?? t("spycraft.attack.unarmed"),
		target: target?.actor.name ?? "",
		aimedAt: aimSpot ? t("spycraft.attack.aimedAt", { feet: aimFeet ?? "?" }) : "",
		distance: distance ?? "",
		chaseRange: chase ? t("spycraft.attack.chaseRange", chase) : "",
		ranged: kind !== "melee" && kind !== "unarmed",
		melee: kind === "melee",
		oneHanded: system?.hands === 1,
		twoHanded: system?.hands === 2,
		finesse: has("FIN") && sighted.trained,
		convertible: kind === "unarmed" || kind === "melee" || kind === "hurled",
		actionOptions: actions.map((action) => ({ value: action, label: t(`spycraft.attack.actions.${action}`) })),
		trickOptions: [
			...tricks.map((trick) => ({ value: trick, label: t(`spycraft.attack.tricks.${trick}`) })),
			...featTricks.map((rule) => ({ value: rule.key, label: `${rule.text} (${rule.name})` }))
		],
		trickActions,
		bounce: tricks.includes("bounce"),
		armorOptions: ["", "P", "M", "F"].map((type) => ({ value: type, label: type ? t(`spycraft.armorTypes.${type}`) : t("spycraft.attack.noArmor") })),
		// A vehicle Called Shot takes −6 (p292), moderate armor's penalty.
		armor: target?.actor.type === "vehicle" ? "M" : armor.armorType,
		helmet: armor.helmet,
		coverOptions: coverOptions(),
		modifierFields: modifierFields(["discretionary", "gear", "morale", "unnamed"]),
		untrained: !sighted.trained,
		// Out of sight, the attack is made with Indirect (p302); the hint says whether that's trained.
		indirect: indirectCapable,
		// A self-guided weapon's lock-on check, and whether it's locked on already (p302).
		selfGuided: Boolean(guidance),
		lockedOn: Boolean(lock),
		// Adjusted fire's morale on this target so far (p302).
		adjusted: adjustedMorale,
		indirectOnly,
		indirectUntrained: Boolean(outOfSight && !outOfSight.trained),
		ammoLine: ammo ? t("spycraft.attack.ammoLoaded", { loaded: ammo.loaded, capacity: ammo.capacity, code: ammo.code }) : "",
		ammoName: profile.item?.name ?? "",
		maxVolleys: Math.max(1, volleyLimit),
		firearm,
		strafe: actions.includes("strafe"),
		maxSquares: Math.max(1, squareLimit),
		squares: Math.max(1, Math.min(squareLimit, chain.length || 1)),
		// Each Strafe target keeps its own distance and cover (p347, p349).
		chain: chain.map((entry) => ({ id: entry.token.id, name: entry.token.name, square: entry.square, distance: entry.distance || "" })),
		finalOptions: Object.keys(FINAL_ATTACK).map((key) => ({ value: key, label: t(`spycraft.attack.finalFrom.${key}`) })),
		actionSelected: actions.includes(preset?.action) ? preset.action : fixedAction ?? "standardAttack",
		finalSelected: preset?.finalFrom ?? "",
		// Accurate doubles an attack's boosting dice (p51, p65); the box covers other sources.
		accurate: doublesDice(actor.system.doubledDice, { attack: true }),
		grappling: isGrappling(actor),
		matchGrade: Boolean(effects.matchGrade),
		aimed,
		braced: actor.statuses.has("braced"),
		flanks,
		// A target that can't be flanked (p84, p86) leaves the box off, and it can't be ticked.
		unflankable: situation.unflankable,
		// Firing into melee, or while in it (p330), as the tokens stand.
		intoMelee: situation.intoMelee,
		outOfMelee: situation.outOfMelee,
		// A hostage gives ½ cover (p344); walls between the two give what the map shows (p347).
		coverSelected: situation.coverStep,
		featToggles,
		tradeoffs,
		// A Disarm's opposed check and a charge's setting check ask nothing of a target, its range or its cover.
		limited: untargeted,
		// A weapon found with Table 5.12 is improvised (p349).
		improvisedSelected: isImprovised(weapon),
		// A weapon not in hand is drawn first, which takes its own action (p358).
		drawFirst: !untargeted && !readyToUse(weapon),
		// A 2-handed weapon held beside another is used one-handed, at −4 (p349).
		oneHandSelected: system?.hands === 2 && heldOneHanded({ id: weapon.id, hands: 2 }, drawnWeapons(actor).map((item) => ({ id: item.id, hands: item.system.hands }))),
		charge: charge ? {
			triggers: charge.triggers.map((trigger) => ({ value: trigger, label: t(`spycraft.explosives.triggerNames.${trigger}`) })),
			timer: charge.triggers.includes("timer"),
			rounds: SETTING.rounds,
			directional: charge.directional,
			directions: COMPASS.map((angle, index) => ({ value: angle, label: t(`spycraft.explosives.directions.${index}`) })),
			noKit: !charge.kit
		} : null
	}, t(charge ? "spycraft.explosives.setTitle" : "spycraft.attack.title", { weapon: weapon?.name ?? t("spycraft.attack.unarmed") }), {
		icon: "fa-solid fa-crosshairs",
		render: (event, dialog) => {
			const root = dialog.element.querySelector(".spycraft-attack-dialog");
			if (!root) return;
			toggleAttackFields(root);
			root.addEventListener("change", (change) => {
				if (!["action", "trick", "thrown"].includes(change.target.name)) return;
				toggleAttackFields(root);
				dialog.setPosition({ height: "auto" });
			});
		}
	});
	if (!form) return null;

	// An indirect fire attack targets a square; relayed by a forward observer, it's capped at their Tactics result (p302).
	const indirect = indirectOnly || (indirectCapable && Boolean(form.indirect));
	const basics = indirect ? outOfSight : sighted;
	if (!basics.allowed) return warn("spycraft.attack.trainedOnly", { weapon: weapon.name });
	const observer = forwardObserver(indirect ? num(form.observer) : 0);
	// A lock-on check fires nothing; a shot without a lock takes −20 (p302).
	const lockCheck = Boolean(guidance && form.lockOn && target);
	const guide = guidance ? SELF_GUIDANCE[guidance] : null;
	if (!observer.allowed) return warn("spycraft.attack.observerFailed");
	const action = actions.includes(form.action) ? form.action : "standardAttack";
	// A held character may only try to break free; a bound one can still kick (p342, p344, p360).
	const limited = attackBlock(actor.system.conditionEffects, action, { cornered });
	if (limited) return warn(`spycraft.combat.${limited}`, { name: actor.name });
	// A nauseated character makes 1 final attack a round (p344).
	const finalSpent = finalAttackBlock(actor, action);
	if (finalSpent) return warn(finalSpent.key, finalSpent.data);
	// An enraged character attacks the nearest opponent with lethal damage, taking no option that costs the attack
	// (p343). A player is stopped; the GC is told, and may go on.
	const rage = rageBlock(actor, {
		target: untargeted ? null : target,
		subdual: convertsToSubdual({ action, command, convert: Boolean(form.convert), types: weapon ? parseDamage(profile.damage ?? system.damage).types : ["lethal"] }),
		trick: action === "standardAttack" ? form.trick ?? "none" : "none",
		penalty: tradeoffs.some((tradeoff) => tradeoff.rule.trade !== "sneak" && num(form[`tradeoff-${tradeoff.index}`]) > 0)
	});
	if (rage) {
		warn(rage.key, rage.data);
		if (!game.user.isGM) return null;
	}
	const featTrick = featTricks.find((rule) => rule.key === form.trick && trickActionsOf(rule).includes(action)) ?? null;
	const trick = (action === "standardAttack" && tricks.includes(form.trick)) || featTrick ? form.trick : "none";
	const mode = action === "autofire" || action === "strafe" ? "F" : trick === "burst" ? "B" : "S";
	const feet = num(form.distance);
	// A Disarm needs an opponent holding a weapon (p358), known before any weapon is drawn for it.
	if (action === "disarm" && !opposed) {
		if (!target) return warn("spycraft.disarm.noTarget");
		if (!drawnWeapons(target.actor).length) return warn("spycraft.disarm.unarmed", { name: target.token.name });
	}
	// A weapon not in hand is drawn first, with its own action (p358); hands already full stop the attack.
	if (!untargeted && !(await readyForAttack(actor, weapon))) return null;
	// Cover Fire and Suppressive Fire make no attack check of their own (p358, p363).
	if (action === "coverFire" || action === "suppressiveFire") {
		return layDownFire(actor, weapon, action, { target, feet, category, strMod: actor.system.attributes.str.mod, effects, ammo, from });
	}
	// A grapple is an opposed Athletics contest (p359).
	if (action === "grapple") {
		const posted = await startGrapple(actor, { target, weapon, convert: Boolean(form.convert), distance: feet > 0 ? feet : distance, reach });
		if (posted) await takeAction(actor, ACTIONS.grapple.time);
		return posted;
	}
	// Underwater, only unarmed, melee and explosive attacks can be made without special gear (p351).
	const standing = attackerStanding(actor);
	const { underwater } = standing;
	if (barredUnderwater(underwater, kind) && !game.user.isGM) return warn("spycraft.attack.underwaterKind");
	// A Coup de Grace needs a helpless target within reach (p358).
	if (action === "coupDeGrace" && (!target || !hasCondition(target.actor, "helpless"))) return warn("spycraft.attack.coupNeedsHelpless");
	// In a grapple, the only action besides free ones is the grapple check (p359).
	if (isGrappling(actor)) ui.notifications.info(t("spycraft.grapple.onlyChecks", { name: actor.name }));
	// Strafe: each target's square along the chain, as the player set them, and squares enough to reach the last.
	const strafed = action === "strafe" ? chain.map((entry) => ({
		...entry,
		square: Math.max(1, Math.trunc(num(form[`square-${entry.token.id}`])) || entry.square),
		distance: num(form[`distance-${entry.token.id}`]) || entry.distance,
		cover: COVER[num(form[`cover-${entry.token.id}`])]?.defense ?? 0
	})).sort((a, b) => a.square - b.square) : [];
	if (action === "strafe" && !strafed.length) return warn("spycraft.attack.strafeNoTargets");
	const lastSquare = Math.max(0, ...strafed.map((entry) => entry.square));
	if (lastSquare > squareLimit) return warn("spycraft.attack.strafeTooFar", { squares: squareLimit });
	const volleys = action === "autofire" ? Math.max(1, Math.min(volleyLimit, Math.trunc(num(form.volleys)) || 1))
		: action === "strafe" ? Math.max(lastSquare, Math.min(squareLimit, Math.trunc(num(form.squares)) || 1))
			: 1;
	// A weapon other than a firearm has no choice of where its final attack comes from: a feat's (p174–177).
	const chosenFinal = form.finalFrom ?? preset?.finalFrom;
	const finalFrom = action === "finalAttack" && Object.hasOwn(FINAL_ATTACK, chosenFinal) ? chosenFinal : null;
	const adjacent = inReach(feet, situation, { reach, melee });
	// Melee, CQB or beyond (p329); gladiators bring CQB's edge in to 20 ft., gunmen out to 60 ft. (p409).
	const band = rangeBand(feet, { reach, cqb: cqbRangeOf(actor) });
	const thrown = kind === "melee" && form.thrown ? system?.hands ?? 1 : 0;
	const ranged = kind !== "melee" && kind !== "unarmed" || thrown > 0;
	// A Disarm (p358): an opponent in Reach, or CQB Range with a ranged weapon, who holds a weapon. Its contest card
	// goes first; this attack card is the acting side's check.
	let disarmContest = null;
	if (action === "disarm" && !opposed) {
		if (disarmInRange({ feet: feet > 0 ? feet : distance, ranged, reach, cqb: cqbRangeOf(actor) }) === false) {
			warn("spycraft.disarm.outOfRange", { name: target.token.name });
			if (!game.user.isGM) return null;
		}
		const started = await startDisarm(actor, {
			weapon, target: target.actor, targetName: target.token.name, ranged,
			twoHands: Boolean(form.twoHands && system?.hands === 1) || (system?.hands === 2 && !form.oneHand)
		});
		if (!started) return null;
		disarmContest = started.message;
		opposed = { contest: { message: started.message.id, side: "a", round: 1 }, action: "disarm", modifiers: started.modifiers };
	}
	// What the check is for, now any Disarm's contest has started: a Disarm's and a charge's meet no Defense, offer no
	// stand off, and their cards say so (module/actions/exposure-flags.js).
	const purpose = opposed ? "disarm" : charge ? "charge" : "attack";
	// The feats' and abilities' rules now the action, trick and range are known; their effects join the round's.
	const ticked = tickedRules(form, featToggles);
	// The range as the round alone leaves it, for gear that works within so many feet or increments (a laser or red dot
	// sight, p319–320), and the round's kind (a duckbill's shot, p318).
	const early = weaponRange(system, category, { thrown, strMod: actor.system.attributes.str.mod, effects: profile.effects });
	// The flanking box, which a target that can't be flanked never lets count (p84, p86).
	const flanked = Boolean(form.flanking) && !situation.unflankable;
	const finalContext = {
		// The opponent's side of a Disarm is a Standard Attack made to resist it, as sure grip names it (p304).
		...attackContext, action: opposed?.action ?? action, trick, band, indirect, aimed: Boolean(form.aim) && action !== "finalAttack", braced: Boolean(form.brace),
		feet, increments: ranged && feet > 0 ? rangePenalty(feet, early.increment, early.step).increments : 1, ammo: profile.kind,
		weapon: { ...weaponContext, ranged, improvised: Boolean(form.improvised) },
		target: target ? { ...attackContext.target, flanked, adjacent } : undefined
	};
	const rules = actorRules(actor);
	const attackRules = rollRules(actor, "attack", finalContext, { ticked, scope: "attack", base: profile.effects, rules });
	const damageRules = rollRules(actor, "damage", finalContext, { ticked, rules });
	// Sneak attack dice given up for threat range (No Quarter, p197): only those the attack would deal (p341).
	let sneakGiven = 0;
	const sneakDealt = action === "standardAttack" && !form.convert && !(ranged && band === "long")
		? Math.max(0, Math.trunc(num(form.sneak))) + (attackRules.effects.sneakDice ?? 0) : 0;
	// The tradeoffs taken: the penalty on the attack, the damage for it, and a miss that leaves the attacker flat-footed.
	for (const tradeoff of tradeoffs) {
		if (matchWhen(tradeoff.rule.when, finalContext) === false) continue;
		const amount = Math.max(0, Math.min(tradeoff.max, Math.trunc(num(form[`tradeoff-${tradeoff.index}`]))));
		if (!amount) continue;
		if (tradeoff.rule.trade === "sneak") {
			const given = Math.min(amount, sneakDealt - sneakGiven);
			sneakGiven += given;
			attackRules.threat += given;
			continue;
		}
		attackRules.modifiers.push({ label: "feat", name: tradeoff.name, value: -amount, ref: tradeoff.ref });
		damageRules.modifiers.push({ label: "feat", name: tradeoff.name, value: amount * (tradeoff.rule.damage ?? 1), ref: tradeoff.ref });
		if (tradeoff.rule.missFlatFooted) attackRules.effects.missFlatFooted = true;
	}
	if (has("IMP")) Object.assign(attackRules.effects, IMPRECISE_EFFECTS);
	effects = attackRules.effects;
	// Qualities a feat gives the weapon, such as Axe Basics' armor-piercing (p178).
	if (effects.addQualities?.length) qualityList.push(...parseQualities(effects.addQualities.join(", ")).filter((quality) => !has(quality.code)));
	// A trick's or feat's saves on a hit (Haymaker's nausea, Eye Gouge's blindness…), and its reminders.
	const onHit = rules.filter((rule) => rule.kind === "onHit" && matchWhen(rule.when, finalContext) !== false)
		.map(({ name, text, save, status, rounds, on, hurt }) => ({
			name, text, ...(save ? { save } : {}), ...(status ? { status } : {}), ...(rounds ? { rounds } : {}), ...(on ? { on } : {}), ...(hurt ? { hurt } : {})
		}));
	// A Coup de Grace knocks the target out, or lands a free critical that the target must survive (p358).
	const coup = action === "coupDeGrace" ? (COUP_DE_GRACE.modes.includes(form.coupMode) ? form.coupMode : "critical") : null;
	if (coup === "knockout") onHit.push({ name: t("spycraft.attack.actions.coupDeGrace"), text: t("spycraft.attack.coupKnockout"), status: "unconscious" });
	if (coup === "critical") {
		onHit.push({
			name: t("spycraft.attack.actions.coupDeGrace"), text: t("spycraft.attack.coupSave"),
			save: { key: COUP_DE_GRACE.save, dc: COUP_DE_GRACE.dc, consequence: "coupDeGrace" }
		});
	}

	const strMod = actor.system.attributes.str.mod;
	const campaign = activeCampaign();
	const { increment, limit: reachLimit, step } = weaponRange(system, category, { thrown, strMod, effects });
	const incrementsTo = (distance) => (ranged && distance > 0 ? rangePenalty(distance, increment, step) : { penalty: 0, increments: 1 });
	const reachRange = incrementsTo(feet);
	if (ranged && outOfRange(reachRange.increments, increment, reachLimit)) warn("spycraft.attack.outOfRange");
	// A telescopic sight's increments an aimed shot ignores (p321); its rule holds only when the shot is aimed.
	const scoped = (range) => ({ ...range, penalty: scopedPenalty(range, effects.ignoredIncrements) });

	// A final attack gets nothing from Aim (p358, p363).
	const aim = Boolean(form.aim) && action !== "finalAttack";
	const twoHands = Boolean(form.twoHands) && system?.hands === 1;
	// A weapon with hang time fired 2 or more increments out makes its check rounds later (Table 4.79, p302).
	const delay = ranged && hasHangTime({ category, subCategory: system?.subCategory ?? "", indirect, name: weapon?.name ?? "" })
		? hangTime(reachRange.increments) : 0;
	// A terminal-guided attack must be aimed, and aimed again each round of its hang time (p302); the note counts those.
	const guided = isTerminalGuided(qualityList) ? { aimed: aim && action === "standardAttack", range: sightedRange(actor, reachRange.penalty), rounds: delay } : null;
	// Overheat: Full Auto fire in rounds running widens the error range until the weapon cools (p304).
	const overheats = has("OVH") && Boolean(weapon);
	const heatNow = { combat: game.combat?.started ? game.combat.id : "", round: game.combat?.started ? game.combat.round : 0, scene: epochs().scene };
	const heatError = overheats ? overheatError(system.heat, heatNow, ammoRanges.error ?? system?.errorRange ?? null) : 0;
	// Chaff and flares the target launched this round confuse thermal- and radar-guided missiles (p294).
	const confused = target?.actor.type === "vehicle" && confusedByCountermeasures(guidance, target.actor.system.countermeasures, roundKey())
		? COUNTERMEASURES_ERROR : 0;
	attackRules.modifiers.push(...installedModifiers(actor, weapon));
	// A Disarm's bonuses for two hands and a bigger weapon (p358).
	for (const modifier of opposed?.modifiers ?? []) attackRules.modifiers.push({ label: "feat", name: modifier.name, value: modifier.value });
	// Setting a charge without a demolitions kit (p314).
	if (charge && !charge.kit) attackRules.modifiers.push({ label: "feat", name: t("spycraft.explosives.noKit"), type: "gear", value: SETTING.noKit });
	const assembled = assembleAttack({
		base: standing.combat.baseAttack,
		attributeMod: actor.system.attributes[basics.attribute]?.mod ?? 0,
		basics,
		kind,
		qualities: qualityList,
		errorRange: ammoRanges.error ?? system?.errorRange ?? null,
		threatRange: ammoRanges.threat ?? system?.threatRange ?? null,
		action,
		trick,
		volleys,
		options: {
			// What the targeting readout's estimate adds up too (module/actions/attack-estimate.js).
			...attackOptions(actor, {
				system, category, kind, attribute: basics.attribute, ranged, adjacent, target: target?.actor, distancePenalty: scoped(reachRange).penalty,
				guide, unlocked: Boolean(guidance && !lockCheck && !lock), guided, delay, rules: attackRules, chaseEdge: chase?.edge,
				choices: {
					action, aim, brace: Boolean(form.brace), intoMelee: Boolean(form.intoMelee), outOfMelee: Boolean(form.outOfMelee),
					flanking: flanked, mode, twoHands, calculated: Boolean(form.calculated)
				}
			}, standing),
			oneHand: Boolean(form.oneHand) && system?.hands === 2,
			thrown,
			improvised: Boolean(form.improvised),
			convert: Boolean(form.convert),
			calledShot: { armor: form.armor ?? "", helmet: Boolean(form.helmet) },
			surfaces: num(form.surfaces),
			discretionary: num(form.discretionary),
			gear: num(form.gear),
			unnamed: num(form.unnamed),
			// Violent widens every threat range by 2 (p410).
			// A chase's Attack Advantage chosen more than once widens it too (p369).
			threatIncrease: num(form.threatIncrease) + campaign.attackThreat + attackRules.threat + (chase?.edge?.threat ?? 0),
			// All thumbs widens the error range of every attack made with a weapon (p448); clumsy after moving widens it
			// too (p448), and a Disarm's own +2 comes with its action (p358). Diurnal and nocturnal cost 4 in the wrong light (p449–450).
			errorIncrease: num(form.errorIncrease) + (weapon && actor.system.allThumbs ? ALL_THUMBS_ERROR : 0)
				+ standing.npc.errorIncrease + attackRules.error + heatError + confused
				+ (underwater && kind === "melee" ? UNDERWATER.meleeError : 0) + (underwater && kind === "explosive" ? UNDERWATER.explosiveError : 0)
				// A Shoddy Item event's, sabotage's and a fault's error range (p130, p405).
				+ (weapon?.system.addedError ?? 0)
				// A chase target's Defense Advantage chosen more than once widens the error range against it (p369).
				+ (chase?.edge?.error ?? 0),
			// Both Guns Blazing takes a handgun's final attack penalty away (p86).
			finalPenalty: finalFrom && !effects.noFinalPenalty ? FINAL_ATTACK[finalFrom].penalty : 0,
			// Adjusted fire's morale with an indirect attack at the same target (p302).
			morale: num(form.morale) + (indirect ? adjustedMorale : 0)
		}
	});

	// Flamethrower Basics and Rock and Roll! use fewer shots, rounded up (p183–184).
	if (effects.shotScale && effects.shotScale !== 1) assembled.shots = Math.ceil(assembled.shots * effects.shotScale - 1e-9);
	// A lock-on check uses no shots (p302), nor does resisting a Disarm.
	if (lockCheck || opposed?.action === "disarmResist") assembled.shots = 0;
	// Darts and shuriken make 2 or 3 Standard Attacks in one half action, a shot each (p306–307).
	const flurry = action === "standardAttack" && purpose === "attack" ? effects.flurry || 1 : 1;
	assembled.shots *= flurry;
	const fired = ammo ? fireShots(ammo.loaded, assembled.shots) : null;
	if (fired && !fired.enough) {
		// A Disarm that can't be made takes back the contest it opened.
		if (disarmContest?.isOwner) await disarmContest.delete();
		return warn("spycraft.ammo.notEnough", { weapon: weapon.name, loaded: ammo.loaded, needed: assembled.shots });
	}

	const damageAt = (distance) => damageFor(actor, {
		weapon, kind, basics, action, trick, form, twoHands, strength, profile: { ...profile, effects }, qualities: qualityList, feet: distance,
		increments: incrementsTo(distance).increments, command, thrown, featDamage: damageRules.modifiers, sneakGiven
	});
	const damage = damageAt(feet);
	// An indirect fire attack meets its square's Defense, whatever cover stands in it (p302, p331).
	// A feat may make up to ¾ cover count a step less (Sharpshooter Basics, CQB Supremacy, p182, p184).
	const cover = coverDefense(num(form.cover), { coverStep: effects.coverStep ?? 0, indirect });
	const ignoreDodge = damage.types.includes("laser") || (action === "autofire" && has("GAT")) || Boolean(effects.noDodge);
	// Each target's feats and abilities that certainly apply against this attack, for its Defense and the threat it cuts.
	const targetRules = new Map();
	const defenseRules = (actorTarget) => targetRules.get(actorTarget) ?? targetRules.set(actorTarget,
		defenseRulesFor(actorTarget, { weapon: { ...weaponContext, ranged }, band, action, trick, attacker: actor })).get(actorTarget);
	/** @param {Actor} actorTarget @returns {number} The target's Defense against this attack. */
	// What the attacker sees the dark with, the same against every target.
	const sights = sightsOf(actor, weapon);
	const defenseOf = (actorTarget) => defenseFor(actorTarget, actor, { ignoreDodge, effects, ranged, rules: defenseRules(actorTarget), weapon, sights });
	/**
	 * What a critical against one target takes: threats against a henchman or mastermind need a higher roll and
	 * cost more to activate (p449–450), as a vehicle's Size and heavy armor do (p226, p296); none of that adds to
	 * the critical's effect. A target's critical Anticipate shrinks the threat range (p356). Bulletproof and gritty
	 * change only a critical injury's price, against a player or special character (p408–409).
	 * @param {Actor|undefined} actorTarget
	 * @param {string[]} types The damage types that reach it.
	 */
	const criticalAgainst = (actorTarget, types) => {
		const villain = villainCheck({ threat: assembled.threat, threatCost: 0 }, actorTarget?.system.criticalDefense);
		const vehicle = actorTarget?.type === "vehicle";
		const heavyArmor = vehicle ? qualityValue(actorTarget.system.qualityList ?? [], "HAR") ?? 0 : 0;
		const cut = actorTarget ? anticipatedBy(actorTarget, actor).threatCut + defenseRules(actorTarget).threat : 0;
		return {
			// Capital scale: unarmed attacks, melee weapons and firearms never score a critical hit against it (p294).
			threat: vehicle && capitalScaleBlocks(actorTarget.system.qualityList, kind) ? NO_THREAT
				: anticipatedThreat(Math.min(BASE_THREAT, villain.threat), cut),
			threatCost: Math.max(0, threatCost({ types, itemSize: vehicle ? actorTarget.system.sizeCategory || "M" : null }) + heavyArmor + villain.extraCost),
			injuryCost: targetKind(actorTarget) === "special" ? campaign.criticalInjuryCost : 0
		};
	};
	// Distance-bound rounds (blank, shot, rock salt) deal each Strafe target damage at its own distance (p322–323).
	const perTargetDamage = Boolean(effects.blank || effects.shot || effects.rockSalt);
	// Strafe checks one result against each target, each with 2 more Defense per square along the chain (p363), and
	// its own cover and range penalty (p347, p349).
	const strafeTargets = strafed.map((entry) => {
		const own = perTargetDamage && entry.distance > 0 ? damageAt(entry.distance) : null;
		const range = scoped(incrementsTo(entry.distance));
		if (outOfRange(range.increments, increment, reachLimit)) warn("spycraft.attack.strafeOutOfRange", { name: entry.token.name });
		return {
			uuid: entry.actor.uuid, name: entry.token.name, square: entry.square, defense: defenseOf(entry.actor), cover: entry.cover,
			range: sightedRange(actor, range.penalty),
			...criticalAgainst(entry.actor, (own ?? damage).types),
			...(own ? { damage: own } : {})
		};
	});
	// A Strafe's card shows each target's own DC; its overall DC is the easiest of them.
	// A Disarm's opposed checks and a charge's setting check meet no Defense (p314, p358).
	const defense = purpose !== "attack" ? null : action === "strafe"
		? Math.min(...strafeHits(-Infinity, strafeTargets, { step: effects.strafeStep ?? undefined }).map((entry) => entry.dc)) - cover
		// An indirect attack, or an area attack thrown or fired at an empty square, meets the square's Defense of 15 (p302, p331).
		: indirect ? SQUARE_DEFENSE : lockCheck && guide?.defense ? guide.defense
			// A self-guided weapon meets a vehicle's signature Defense (Table 4.75, p302).
			: target ? (guidedSignature(guidance, target.actor, chase?.room) ?? defenseOf(target.actor)) : damage.area?.kind ? SQUARE_DEFENSE : null;
	// A Strafe's card offers the critical at the easiest target's range and price; the damage roll then lands it
	// only on a target whose own range and price it meets.
	const critical = action === "strafe"
		? {
			threat: Math.min(...strafeTargets.map((entry) => entry.threat)),
			threatCost: Math.min(...strafeTargets.map((entry) => entry.threatCost)),
			injuryCost: 0
		}
		: criticalAgainst(target?.actor, damage.types);

	// Fluid Initiative this attack costs (Table 5.2, p304, p349, p357, p360).
	const weaponKey = weapon?.id ?? UNARMED;
	const cost = (event) => ({ event, value: FLUID_EVENTS[event].value });
	const fluid = [];
	if (action === "kick" && !effects.noKickFluid) fluid.push(cost("kick"));
	if (action === "finalAttack" && !effects.noFinalPenalty) fluid.push(cost("finalAttack"));
	if (trick === "calledShot") fluid.push(cost("calledShot"));
	if (twoHands) fluid.push(cost("twoHands"));
	if (isTactical(category, indirect)) fluid.push(cost("tactical"));
	if (!basics.trained && firstUntrainedUse(actor, weaponKey)) fluid.push(cost("untrained"));
	if (has("SLA")) fluid.push(cost("slowAttack"));
	if (has("MAS") && massiveFluid(strMod) && !effects.noMassiveFluid) fluid.push({ event: "massive", value: massiveFluid(strMod) });
	const manual = qualityValue(system?.qualityList ?? [], "MAC");
	if (manual) fluid.push({ event: "manualAction", value: -Math.abs(manual) });

	// A special character attacked from melee or CQB Range may answer with a stand off before the check (p361).
	if (action !== "strafe" && purpose === "attack" && (await offerStandOff(actor, target, { weapon: weapon?.name ?? t("spycraft.attack.unarmed"), distance: feet > 0 ? feet : distance }))) {
		return null;
	}
	// Cover Fire's final attack costs 1 action die (p358).
	if (finalFrom && FINAL_ATTACK[finalFrom].dice && (await spendRollerDice(actor, FINAL_ATTACK[finalFrom].dice)) === false) return null;
	// A feat's or ability's own price in action dice (Fatal Attack's 1, p69).
	if (effects.diceCost > 0 && (await spendRollerDice(actor, effects.diceCost)) === false) return null;
	// A feat's or ability's use is spent as the card posts, and given back if it's deleted.
	const ruleUses = await spendRuleUses(actor, [...attackRules.applied, ...damageRules.applied]);
	// The shots are gone once the attack is made, before its card posts.
	const spent = {
		...(fired && assembled.shots ? { "system.shots": fired.loaded } : {}),
		...(overheats && weapon.isOwner ? { "system.heat": heatAfter(system.heat, heatNow, mode === "F") } : {})
	};
	if (Object.keys(spent).length) await weapon.update(spent);
	const catchPhrase = catchPhraseOffer(actor);
	const card = {
		actor: actor.uuid,
		attribute: basics.attribute,
		bonus: assembled.bonus,
		modifiers: assembled.modifiers,
		cap: observer.cap,
		threat: critical.threat,
		error: assembled.error,
		errorCost: assembled.errorCost,
		take: 0,
		// A Disarm is an opposed attack check, so it has no DC (p358).
		dc: defense == null ? null : defense + cover,
		...(opposed ? { contest: opposed.contest } : {}),
		mode: "active",
		boostable: true,
		threatCost: Math.max(0, critical.threatCost + (effects.critCost ?? 0)),
		// A miss leaves the attacker flat-footed (All-Out Attack, Bullseye, a Driving Punch…).
		...(effects.missFlatFooted ? { missFlatFooted: true } : {}),
		// A hit's Initiative Count gain (Gunplay, p85; module/rules/check-card.js cardFluid).
		...(effects.hitInitiative > 0 ? { hitFluid: { value: effects.hitInitiative, label: attackRules.applied.find((rule) => rule.key === "hitInitiative")?.name ?? "" } } : {}),
		// A standard NPC's threats stay threats unless it's treacherous (p331).
		noCritical: actor.type === "npc" && !actor.system.special && !actor.system.treacherous,
		// Accurate rolls 2 dice a boost (p51, p65); the box stands for any other ability that does.
		perDie: form.doubled || doublesDice(actor.system.doubledDice, { attack: true, firstRound: firstRound() }) ? 2 : 1,
		// Bloodbath makes a player or special character's threat on a hit a critical unless they pay (p408).
		autoCritical: activeCampaign().autoCriticals && isPlayerOrSpecial(actor),
		...(catchPhrase ? { catchPhrase } : {}),
		untrained: !basics.trained,
		...(ruleUses.length ? { ruleUses } : {}),
		attack: {
			// What the GC's handlers need of the weapon, kept here for a last grenade gone once it's thrown (afterThrown).
			weapon: {
				id: weapon?.id ?? null, name: weapon?.name ?? t("spycraft.attack.unarmed"), category,
				...(weapon ? { proficiency: system?.proficiency ?? "", hands: system?.hands ?? 1 } : {})
			},
			// An attack, a Disarm's opposed check or a charge's setting check.
			purpose,
			action,
			trick,
			mode,
			volleys,
			kind,
			// An improvised weapon's damage boosts may double (Ferocious, p67).
			improvised: Boolean(form.improvised),
			gatling: has("GAT"),
			shots: assembled.shots,
			ammo: fired ? { left: fired.loaded, capacity: ammo.capacity } : null,
			// Deleting the card gives these shots back (module/actions/ammo.js).
			fired: fired && assembled.shots ? firedRecord(actor, weapon, assembled.shots) : null,
			ammoName: profile.item?.name ?? "",
			target: action === "strafe" ? null : target ? { uuid: target.actor.uuid, name: target.token.name, cover } : null,
			targets: action === "strafe" ? strafeTargets : null,
			// The spot on the map it was aimed at, with no one targeted (module/actions/area.js).
			...(aimSpot ? { aim: aimSpot } : {}),
			finalFrom,
			band,
			// The weapon as feats read it, for reactions offered on the card (module/actions/feat-rules.js).
			featWeapon: finalContext.weapon,
			// A lock-on check, or the lock a shot used; an indirect attack, which an observer may adjust (p302).
			...(lockCheck ? { lockOn: { weapon: weapon.id, target: target.actor.uuid } } : {}),
			...(lock && !lockCheck ? { lockFrom: lock } : {}),
			...(guide?.deviation ? { deviationScale: guide.deviation } : {}),
			...(indirect ? { indirect: true } : {}),
			damage: { ...damage, injuryCost: critical.injuryCost ?? 0, onHit },
			...(featTrick ? { trickName: featTrick.text } : {}),
			...(coup === "critical" ? { freeCritical: true } : {}),
			// Autofire Supremacy's hits and Strafe step (p182).
			...(effects.autofireStep ? { autofireStep: effects.autofireStep } : {}),
			...(effects.strafeStep ? { strafeStep: effects.strafeStep } : {}),
			reminders: profile.reminders,
			// A net's hold, a bola's trip and an erring non-lethal round's lethal turn (module/actions/weapon-handling.js).
			...(effects.hitStatus?.length ? { hitStatus: [...effects.hitStatus] } : {}),
			...(effects.hitTrip ? { hitTrip: true } : {}),
			...(effects.lethalOnError ? { lethalOnError: effects.lethalOnError } : {}),
			// A subdual hit that leaves a flat-footed target so (Whack, p198; module/actions/combat-actions.js syncAttack).
			...(effects.keepFlatFooted && damage.types.includes("subdual") ? { keepFlatFooted: true } : {}),
			// No damage to roll: a net's or caltrops' hit does what its rules say (p307).
			...(!damage.formula && (effects.hitStatus?.length || effects.squareOnly) ? { noDamage: true } : {}),
			// The range increment, for a deviating miss once the weapon may be gone (a thrown grenade, p306).
			rangeIncrement: increment ?? null,
			// What the gear and feats leave to the players for this attack: a holster's ready time, a suppressor's noise (module/rules/gear-rules.js).
			notes: [
				...new Set(ruleNotes(rules.filter((rule) => rule.scope === "attack"), "attack", finalContext).map((note) => note.text)),
				// A guided missile at a vehicle with point defense clusters, which roll to destroy it (p296).
				...(has("GUI") && target?.actor.type === "vehicle" && hasQuality(target.actor.system.qualityList, "PDC")
					? [t("spycraft.vehicle.pointDefense", { name: target.actor.name, clusters: qualityValue(target.actor.system.qualityList, "PDC") ?? 1, ...POINT_DEFENSE })] : [])
			],
			fluid,
			damageMessage: null,
			// What sets the charge off, and when or which way, for its charge card (module/actions/explosives.js).
			...(charge ? {
				charge: {
					trigger: charge.triggers.includes(form.trigger) ? form.trigger : charge.triggers[0],
					rounds: Math.max(0, Math.trunc(num(form.timerRounds))),
					direction: charge.directional && COMPASS.includes(Number(form.direction)) ? Number(form.direction) : null
				}
			} : {})
		}
	};
	let message;
	if (delay > 0) message = await delayAttack(actor, card, { rounds: delay, weapon: weapon.name, guided });
	else {
		const { natural, roll, rolledTwice } = await rollAttackD20(attackRules.effects);
		message = await postCheckCard(actor, { ...card, natural, ...(rolledTwice ? { rolledTwice } : {}) }, roll);
		for (let extra = 1; extra < Math.max(1, featTrick?.attacks ?? 1, flurry); extra++) {
			const again = await new Roll("1d20").evaluate();
			await postCheckCard(actor, { ...card, ruleUses: undefined, attack: { ...card.attack, fired: null }, natural: again.total }, again);
		}
	}
	// Any error with an improvised weapon destroys it (p349).
	if (message && isImprovised(weapon) && cardOutcome(cardState(message)).error && weapon.isOwner) {
		await weapon.delete();
		await postNote(actor, t("spycraft.improvised.broken", { weapon: weapon.name }));
	}
	// A held check's weapon is fired now; its note has no dice to wait for.
	// A burst or Autofire fires round after round at its target; a Strafe, one at each.
	if (!charge && !opposed?.free) {
		animateAttack(actor, weapon, action === "strafe" ? strafed.map((entry) => entry.token) : [target?.token], {
			message, rounds: action === "strafe" ? 1 : assembled.shots, reach
		});
	}
	// The action's time against the round (Table 5.15; a final attack is free, p331), that the character attacked,
	// which makes bleeding hurt more (p342), and an untrained weapon's once-a-round cost.
	// Resisting a Disarm takes no action; setting a charge takes a minute, a round at a time in a fight (p314).
	if (!opposed?.free) {
		// A launcher's or heavy vehicle weapon's Standard Attack takes a full action (p299–300, p316–317).
		const time = featTrick?.time ?? weaponAttackTime({ category, subCategory: system?.subCategory ?? "", action }) ?? ACTIONS[action]?.time ?? "half";
		await recordAttack(actor, charge ? "round" : time, {
			untrained: fluid.some((entry) => entry.event === "untrained") ? weaponKey : null,
			// Feats that make the action cheaper (Alpha Strike's Autofire, Executioner's Coup de Grace, p73, p196).
			action: charge ? null : action
		});
	}
	// A grenade, molotov cocktail or thrown bomb is used up, and the next isn't in hand (p306).
	if (purpose === "attack" && message && readiedSingly(system)) await afterThrown(actor, weapon);
	// An attacker is no longer hidden from their target once the attack is made (p344).
	if (actor.statuses.has("hidden")) await removeStatuses(actor, ["hidden"]);
	// Whoever moves through suppressive fire takes −4 with attacks and skills for a round (p363).
	// A move through the square has already done so (module/actions/suppression.js).
	if (finalFrom === "suppressiveFire" && target && !preset?.suppressed && delay === 0) await suppress(target.actor, message);
	return message;
}

/**
 * Give a target the suppressed status for a round, asking the GM when this
 * user doesn't own it.
 * @param {Actor} target
 * @param {ChatMessage} message The final attack's card.
 */
async function suppress(target, message) {
	if (target.isOwner) {
		await addStatus(target, "suppressed", { rounds: 1 });
		await message.setFlag(SYSTEM_ID, SUPPRESSED_FLAG, true);
		return;
	}
	await askActiveGm(SUPPRESS_QUERY, { messageId: message.id });
}

/**
 * The GM's side of `suppress`: the card must be a final attack from
 * suppressive fire by one of the asking user's characters, and each card
 * suppresses once.
 * @param {{messageId: string}} data
 * @param {{user: User}} context
 * @returns {Promise<boolean>}
 */
async function onSuppressQuery({ messageId }, { user }) {
	const message = game.messages.get(messageId);
	const state = cardState(message);
	const attack = state?.attack;
	const attacker = state && fromUuidSync(state.actor);
	if (attack?.finalFrom !== "suppressiveFire" || !attack.target || !attacker?.testUserPermission(user, "OWNER")) return false;
	if (message.getFlag(SYSTEM_ID, SUPPRESSED_FLAG)) return false;
	const target = fromUuidSync(attack.target.uuid);
	if (!target) return false;
	// Marked first, so a second query arriving meanwhile finds it done.
	await message.setFlag(SYSTEM_ID, SUPPRESSED_FLAG, true);
	await addStatus(target, "suppressed", { rounds: 1 });
	return true;
}

/**
 * Cover Fire or Suppressive Fire (p358, p363): 5 shots with no attack check.
 * Cover Fire makes its target save against Will or be suppressed, and a
 * failure by 5 or more opens a final attack; Suppressive Fire lets the
 * shooter make a final attack at −4 on anyone moving through the square,
 * which the shooter picks on the canvas (module/actions/suppression.js).
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {"coverFire"|"suppressiveFire"} action
 * @param {object} input
 * @returns {Promise<ChatMessage|null>}
 */
async function layDownFire(actor, weapon, action, { target, feet, category, strMod, effects, ammo, from }) {
	const shots = shotsUsed({ action });
	const fired = ammo ? fireShots(ammo.loaded, shots) : null;
	if (fired && !fired.enough) return warn("spycraft.ammo.notEnough", { weapon: weapon.name, loaded: ammo.loaded, needed: shots });
	let zone = null;
	if (action === "suppressiveFire" && from) {
		// An empty square within the weapon's maximum range (p363).
		const square = await pickSquare(t("spycraft.attack.pickSquare"));
		if (!square) return null;
		if (squareOccupied(square)) return warn("spycraft.attack.squareOccupied");
		const { increment, limit } = weaponRange(weapon.system, category, { thrown: 0, strMod, effects });
		if (increment && feetTo(from, square) > increment * limit) return warn("spycraft.attack.outOfRange");
		zone = newZone({ actor, weapon, token: from, square });
	}
	if (action === "coverFire") {
		if (!target) return warn("spycraft.attack.coverFireNoTarget");
		// Only within half the weapon's maximum range (p358), as the round and the campaign stretch or shorten it.
		const { increment, limit } = weaponRange(weapon.system, category, { thrown: 0, strMod, effects });
		const reach = increment ? increment * limit : null;
		if (reach && feet > reach / 2) return warn("spycraft.attack.coverFireRange", { feet: Math.floor(reach / 2) });
	}
	if (fired) await weapon.update({ "system.shots": fired.loaded });
	const note = await postNote(actor, t(`spycraft.attack.${action}Note`, { name: actor.name, weapon: weapon.name, target: target?.token.name ?? "" }), {
		flags: ammo || zone ? {
			...(ammo ? { [AMMO_FLAG]: firedRecord(actor, weapon, shots) } : {}),
			...(zone ? { [ZONE_FLAG]: zone } : {})
		} : undefined
	});
	// Suppressive fire goes into a square, which A-A can't aim at; there's no damage roll to wait for either way.
	animateAttack(actor, weapon, action === "coverFire" ? [target.token] : [], { damage: false, rounds: shots });
	await recordAttack(actor, ACTIONS[action].time, { action });
	if (action !== "coverFire") return note;
	return rollSave(target.actor, "will", {
		dc: coverFireDc(attackBonus(actor, weapon)),
		reason: t("spycraft.attack.coverFireReason", { name: actor.name, weapon: weapon.name }),
		consequence: { type: "coverFire", attacker: actor.uuid, name: actor.name }
	});
}

/**
 * The damage a hit will deal, worked out when the attack is made (p331,
 * p341, p349, p357, p360): the weapon's or unarmed dice, the attribute
 * bonus, improvised and condition penalties, Pummel's doubling and sneak
 * attack dice. Special ammunition then changes it (p322–323): its own dice,
 * hollow points' +1d4, non-lethal and low-explosive damage types, a blank's
 * and shot's loss with distance, rock salt, armor-piercing and DR.
 * @param {Actor} actor
 * @param {object} input
 * @param {import("./ammo.js").AmmoProfile} input.profile
 * @param {object[]} input.qualities The weapon's qualities and the round's.
 * @param {number} input.feet        Distance to the target, 0 if unknown.
 * @param {number} input.increments  The range increment the target is in.
 * @returns {object} What the damage card needs; see rollDamage.
 */
function damageFor(actor, {
	weapon, kind, basics, action, trick, form, twoHands, strength, profile, qualities, feet, increments, command = null, thrown = 0, featDamage = [], sneakGiven = 0
}) {
	const system = weapon?.system;
	const effects = profile.effects;
	const has = (code) => qualities.some((quality) => quality.code === code);
	const proficientUnarmed = actor.type !== "agent" || actor.system.proficiencies.has("unarmed");
	let spec = weapon ? parseDamage(profile.damage ?? system.damage) : { formula: "", types: [], ap: null, min: null };
	// Shot loses a die per range increment after the second (p323).
	// A feat may deal its own damage in place of the weapon's standard damage, such as Style Over Caliber's (p185).
	if (weapon && effects.baseDamage) spec = { ...spec, formula: effects.baseDamage };
	let formula = effects.shot ? shotDamage(spec.formula, increments) : spec.formula;
	let types = spec.types;
	// Unarmed attacks, and knuckles that add their damage to them (p331, p303).
	if (!weapon || has("NKL")) {
		// Martial Arts and Master's Art deal more with bare hands (p188–189), and a trick may deal its own instead (Atemi, p190).
		const trained = effects.unarmedDamage && proficientUnarmed ? { formula: effects.unarmedDamage, type: "lethal" } : unarmedDamage(proficientUnarmed);
		const unarmed = !weapon && effects.baseDamage ? { ...trained, formula: effects.baseDamage } : trained;
		formula = weapon && spec.formula ? `${unarmed.formula} + ${spec.formula.replace(/^\+\s*/, "")}` : unarmed.formula;
		types = weapon && spec.types.some((type) => type !== "lethal") ? spec.types : [unarmed.type];
		if (!weapon) spec = { ...spec, types };
	}
	// A trick that changes each die, such as Double Jab's 2 less (p186), whether the dice are the weapon's or the fist's.
	if (effects.damagePerDie) formula = perDieDamage(formula, effects.damagePerDie);
	// Non-lethal rounds deal subdual, low-explosive ones explosive, rock salt by distance (p323).
	const salt = effects.rockSalt ? rockSalt(feet > 0 ? feet : null) : null;
	if (effects.types) types = [...effects.types];
	// A feat's own damage types (Atemi's and Brush's subdual, p190–191).
	if (effects.damageTypes?.length) types = [...effects.damageTypes];
	if (salt) types = salt.types;
	// Switching lethal and subdual (p347); Pummel is always subdual (p360).
	if (form.convert && types.length === 1 && DAMAGE_KINDS[types[0]]?.convert) types = [types[0] === "subdual" ? "lethal" : "subdual"];
	if (action === "pummel") types = ["subdual"];
	// An animal told to subdue turns all its damage to subdual (p453).
	if (command === "subdue") types = ["subdual"];
	// Laser damage, and so its armor-piercing, loses a die per range increment past the first (p340).
	if (types.includes("laser")) formula = laserDamage(formula, increments);

	const improvised = Boolean(form.improvised);
	const finesse = Boolean(form.finesse) && has("FIN") && basics.trained;
	// Darts and shuriken add no Strength to their damage (p306–307).
	let flat = strengthToDamage(kind, types, improvised) && !effects.noStrengthDamage
		? attributeDamage({ strength, dexMod: actor.system.attributes.dex.mod, twoHands, finesse, kick: action === "kick" })
		: 0;
	if (improvised && !effects.noImprovisedPenalty) flat -= 2;
	flat += actor.system.conditionEffects?.damage ?? 0;
	// Feats' and abilities' damage: flat bonuses before multipliers, dice after (p331).
	for (const modifier of featDamage) if (typeof modifier.value === "number") flat += modifier.value;
	const featDice = featDamage.filter((modifier) => typeof modifier.value === "string" && modifier.value).map((modifier) => modifier.value);
	// Underwater, a melee weapon's Strength damage is halved, rounded up (p351).
	if (kind === "melee" && flat > 0 && underwaterOf(actor)) flat = Math.ceil(flat / 2);
	// Pummel doubles; an illumination round's hit deals twice its burn (p360, p323).
	const multiplier = (action === "pummel" ? 2 : 1) * (effects.damageScale ?? 1);
	// Sneak attack dice join a Standard Attack's damage against a flanked or vulnerable target (p341), but not one
	// converted between lethal and subdual. A ranged or thrown attack adds them only within CQB Range, which
	// gladiators and gunmen move (p341, p409).
	const farShot = (thrown > 0 || (kind !== "melee" && kind !== "unarmed")) && rangeBand(feet, { reach: sizeReach(actorSize(actor), SQUARE), cqb: cqbRangeOf(actor) }) === "long";
	// Feats' sneak attack dice (Wolf Pack Mastery's against the flanked, p178) join the player's own.
	// No Quarter's dice given up for threat range don't roll (p197).
	const sneak = action === "standardAttack" && !farShot && !form.convert
		? Math.max(0, Math.max(0, Math.trunc(num(form.sneak))) + (effects.sneakDice ?? 0) - sneakGiven) : 0;
	// Whack adds to each die of subdual sneak attack damage (p198).
	const sneakPerDie = (effects.sneakPerDie ?? 0) + (types.includes("subdual") ? effects.subdualSneakPerDie ?? 0 : 0);
	const apQuality = qualities.find((quality) => quality.code === "AP");
	const keen = has("KEN") && basics.trained ? qualityValue(qualities, "KEN") ?? 0 : 0;
	const strMod = actor.system.attributes.str.mod;

	// Flat bonuses go on before multipliers, rolled ones after (p331): hollow points' die and sneak attack dice.
	let text = formula;
	if (text && flat) text = `${text} ${flat < 0 ? "-" : "+"} ${Math.abs(flat)}`;
	if (text && multiplier > 1) text = `(${text}) * ${multiplier}`;
	if (text && effects.extraDice) text = `${text} + ${effects.extraDice}`;
	for (const dice of featDice) if (text) text = `${text} + ${dice}`;
	// Deadly Precision adds to each sneak attack die (p196).
	// Darts and shuriken deal 1 point a die of it (p306–307).
	if (text && sneak) {
		text = effects.sneakFlat ? `${text} + ${sneak * (1 + sneakPerDie)}`
			: `${text} + ${sneak}d6${sneakPerDie ? ` + ${sneak * sneakPerDie}` : ""}`;
	}
	// A scale below 1 takes the whole damage down, rounded up; a hit still deals at least 1 (p331).
	if (text && multiplier > 0 && multiplier < 1) text = `ceil((${text}) * ${multiplier})`;
	// A blank hurts only up close: all in the same square, then half, a quarter, nothing (p322).
	if (text && effects.blank) {
		const fraction = blankFraction(feet > 0 ? feet : null);
		text = fraction === 1 ? text : fraction ? `floor((${text}) * ${fraction})` : "0";
	}
	const ap = spec.ap ?? (apQuality ? Number(apQuality.param) || null : null);
	const unnerving = unnervingStress(actor, kind);
	return {
		formula: text,
		// The weapon's own dice at their highest, bonus dice still rolled, for an unactivated threat (Cheap Shot, p68).
		...(effects.threatMaxDamage && formula && text && !effects.blank ? { maxFormula: text.replace(formula, () => maximizeDice(formula)) } : {}),
		types,
		ap: ammoAp(ap, effects),
		against: drAgainst(kind, types),
		// A low-explosive round fails a target's Damage save once at most, however badly (p323).
		blast: has("BLS") && !effects.singleFailure,
		// A tactical weapon's HE or HEAT warhead, which reactive armor answers (p296).
		warhead: warheadHit(weapon?.system.category ?? "unarmed", profile.kind ?? "standard", types),
		// The area it fills on the map, if any (module/actions/area.js).
		area: attackArea({ weapon, qualities, profile, types, formula: spec.formula, effects }),
		qualities: qualities.map((quality) => quality.code).filter((code) => ["TKD", "BLD", "INJ"].includes(code)),
		keen,
		subdualDcBonus: action === "pummel" ? Math.max(1, strMod) : 0,
		// Feats that make the hit's Damage and Fortitude saves harder, or its blast's Reflex save (This… is my Boom Stick!,
		// Bombard, p182, p185), and a miss that rolls deviation twice (p182–183).
		saveDcBonus: effects.saveDcBonus ?? 0,
		reduceDcBonus: effects.reduceDcBonus ?? 0,
		deviationTwice: Boolean(effects.deviationTwice),
		sneak: sneak > 0,
		min: effects.blank ? 0 : spec.min,
		strength,
		muscle: strengthToDamage(kind, types) || kind === "unarmed",
		drMultiplier: effects.drMultiplier ?? 1,
		takedownOver: effects.takedownOver ?? null,
		// Rock salt's stress comes as a second card, one roll per hit (p323), and so does an unnerving NPC's 1d4 a
		// grade with every unarmed or melee hit (p453).
		followUp: salt ? { formula: salt.stress, types: ["stress"] }
			: unnerving ? { formula: unnerving, types: ["stress"] }
				// A feat's damage of its own with each hit (Menacing Stance's stress, Punishing Stance's subdual, p178, p180).
				: effects.followUpDamage ?? null,
		trick
	};
}

/**
 * The stress an unnerving NPC's unarmed or melee hit adds (p453).
 * @param {Actor} actor
 * @param {string} kind
 * @returns {string} A formula, or "" for none.
 */
function unnervingStress(actor, kind) {
	const dice = actor.type === "npc" && (kind === "unarmed" || kind === "melee") ? actor.system.unnerving ?? 0 : 0;
	return dice > 0 ? `${dice}d4` : "";
}

/**
 * A weapon's damage for an ordinary Standard Attack, as a swarm deals it
 * (p453), with nothing chosen in a dialog.
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {object} As damageFor.
 */
export function standardDamage(actor, weapon) {
	const category = weapon?.system.category ?? "unarmed";
	const profile = ammoProfile(actor, weapon);
	const qualities = [...(weapon?.system.qualityList ?? []), ...parseQualities(profile.qualities ?? "")];
	return damageFor(actor, {
		weapon, kind: attackKind(category), basics: basicsFor(actor, weapon), action: "standardAttack", trick: "none", form: {},
		twoHands: false, strength: actor.system.attributes.str.value, profile, qualities, feet: 0, increments: 1
	});
}

/**
 * Ask which of several targets a Strafe's critical hit lands on (p363).
 * @param {{uuid: string, name: string}[]} targets
 * @returns {Promise<string|null>} The chosen target's uuid, or null if cancelled.
 */
function askCriticalTarget(targets) {
	return chooseOption({ title: t("spycraft.attack.criticalTarget"), options: targets.map((entry) => ({ value: entry.uuid, label: entry.name })) });
}

/**
 * Whether an attack card's check scored a threat or a critical.
 * @param {object} state
 * @returns {boolean}
 */
function threatened(state) {
	const outcome = cardOutcome(state);
	return Boolean(outcome.threat || outcome.critical);
}

/**
 * Whether an attack card's check scored a threat that wasn't activated as a critical hit (Cheap Shot, p68).
 * @param {object} state
 * @returns {boolean}
 */
function unactivatedThreat(state) {
	const outcome = cardOutcome(state);
	return Boolean(outcome.threat) && !outcome.critical && outcome.success === true;
}

/**
 * Post a damage card for some rolled hits on one target.
 * @param {object} state        The attack card's state.
 * @param {object} input
 * @param {string} input.formula
 * @param {Roll[]} input.rolls
 * @param {{uuid: string, name: string}|null} input.target
 * @param {number} input.criticalDice
 * @param {string} input.source The attack card's id.
 * @param {{formula: string, types: string[]}} [input.as] A follow-up's own formula and types, such as rock salt's stress.
 * @param {{total: boolean}|null} [input.cover] The hit lands on the target's cover first (p347).
 * @returns {Promise<ChatMessage|null>}
 */
function postHits(state, { formula, rolls, target, criticalDice, source, as = null, cover = null }) {
	const attack = state.attack;
	// A Strafe target may carry damage of its own, worked out at its distance.
	const damage = target?.damage ?? attack.damage;
	const floor = as ? 0 : damage.min ?? 1;
	const hits = rolls.map((roll) => ({ total: Math.max(floor, roll.total), boosted: false }));
	// Non-lethal rounds gain takedown on a hit of more than 10 (p323).
	const takedown = damage.takedownOver != null && hits.some((hit) => hit.total > damage.takedownOver);
	const attacker = fromUuidSync(state.actor);
	const card = {
		attacker: state.actor,
		attackerName: attacker?.name ?? "",
		target: target?.uuid ?? null,
		targetName: target?.name ?? "",
		weapon: attack.ammoName ? `${attack.weapon.name} (${attack.ammoName})` : attack.weapon.name,
		formula,
		hits,
		types: damage.types,
		ap: damage.ap,
		against: damage.against,
		criticalDice,
		// Bulletproof and gritty move a critical injury's price against a player or special character (p408–409).
		injuryCost: target?.injuryCost ?? attack.damage.injuryCost ?? 0,
		cover,
		calledShot: damage.trick === "calledShot",
		blast: damage.blast,
		area: damage.area ?? null,
		// Where a hit thrown at a square goes off.
		aim: attack.aim ?? null,
		qualities: [...damage.qualities, ...(takedown ? ["TKD"] : [])],
		keen: damage.keen,
		subdualDcBonus: damage.subdualDcBonus,
		saveDcBonus: damage.saveDcBonus ?? 0,
		sneak: damage.sneak,
		strength: damage.strength,
		muscle: damage.muscle,
		drMultiplier: damage.drMultiplier ?? 1,
		warhead: Boolean(damage.warhead),
		// A damage roll's boosts double by their own rules (Ferocious, Shoot First), not the attack check's (p65, p67, p71).
		perDie: doublesDice(attacker?.system.doubledDice, { damage: attack.improvised ? "improvised" : attack.kind, firstRound: firstRound() })
			|| (attack.improvised && doublesDice(attacker?.system.doubledDice, { damage: attack.kind })) ? 2 : 1,
		// A feat's or trick's saves on a hit (module/actions/feat-rules.js).
		onHit: (damage.onHit ?? []).filter((rule) => (rule.on !== "threat" || threatened(state)) && (rule.on !== "unactivated" || unactivatedThreat(state))),
		// An unarmed hit touches the target, which passes contagious diseases (p337).
		touch: attack.kind === "unarmed",
		source,
		applied: []
	};
	// A follow-up is plain damage of its own, with none of the weapon's extras.
	if (as) {
		Object.assign(card, {
			formula: as.formula, types: as.types, ap: null, criticalDice: 0, blast: false, area: null, qualities: [], keen: 0, sneak: false, muscle: false, drMultiplier: 1, warhead: false
		});
	}
	return postDamageCard(attacker, card, rolls);
}

/**
 * Roll a hit's damage from its attack card: once per hit, each at least 1
 * (p331), and post the damage card. A Strafe rolls once for each target it
 * hit, with a critical landing on one of them (p363). Rock salt's stress
 * follows on a card of its own (p323).
 * @param {ChatMessage} message
 * @param {object} state
 */
async function rollDamage(message, state) {
	const outcome = cardOutcome(state);
	// An attack that hits the cover deals its damage to the cover first (p347).
	const coverHit = coverHitOf(state, outcome);
	if (outcome.success !== true && !coverHit) return;
	const attack = state.attack;
	const cover = attack.target?.cover ?? 0;
	// Damage cards that land on the cover know whether it's total cover, which only damage past it gets through.
	const coverCard = coverHit ? { total: totalCover(cover) } : null;
	let formula = attack.damage.formula;
	if (!formula) {
		formula = await askText({ title: t("spycraft.attack.damageFormula") });
		if (!formula || !Roll.validate(formula)) return;
	}
	// The critical's effect counts the dice past its price, not a henchman's or a vehicle's surcharge; a laser's
	// free activation and a Triumph's free critical count as 1 die (p331, p333, p340, p449–450).
	const free = outcome.criticalDice - state.threatDice;
	const effectAt = (price) => (outcome.critical ? criticalEffectDice({ threatDice: state.threatDice, threatCost: price, free }) : 0);
	const criticalDice = effectAt(state.threatCost);
	const roll = (text, count) => Promise.all(Array.from({ length: count }, () => new Roll(text).evaluate()));

	// Who takes how many hits: each Strafe target hit once, or the one target.
	let volleys;
	if (attack.targets?.length) {
		const struck = strafeHits(outcome.result, attack.targets, { gatling: attack.gatling, step: attack.strafeStep ?? undefined }).map((entry, index) => ({ ...attack.targets[index], ...entry }))
			.filter((entry) => entry.hit);
		if (!struck.length) return;
		// The card offered the critical at the easiest target's range and price; it lands only where both are met
		// (p449–450). A Triumph's free critical lands anywhere (p333).
		const eligible = criticalDice
			? struck.filter((entry) => outcome.triumph || (state.natural >= (entry.threat ?? state.threat) && state.threatDice >= (entry.threatCost ?? state.threatCost)))
			: [];
		if (criticalDice && !eligible.length) warn("spycraft.attack.criticalNoTarget");
		const critical = eligible.length > 1 ? await askCriticalTarget(eligible) : eligible[0]?.uuid ?? null;
		if (eligible.length > 1 && !critical) return;
		// A gatling lands more than one on a target it beats by 5 or more (p303).
		volleys = struck.map((entry) => ({
			target: entry, count: Math.max(1, entry.hits ?? 1), criticalDice: entry.uuid === critical ? effectAt(entry.threatCost ?? state.threatCost) : 0
		}));
	} else {
		// A miss into the cover lands as it would have with no cover in the way.
		const margin = outcome.result - state.dc + (outcome.success === true ? 0 : cover);
		volleys = [{ target: attack.target, count: Math.max(1, hitsFor({ margin, ...attack })), criticalDice }];
	}

	const posted = [];
	for (const volley of volleys) {
		const damage = volley.target?.damage ?? attack.damage;
		// An unactivated threat may deal the weapon's dice at their highest (Cheap Shot, p68).
		const own = (damage.maxFormula && unactivatedThreat(state) ? damage.maxFormula : null) ?? (damage.formula || formula);
		const rolls = await roll(own, volley.count);
		posted.push(await postHits(state, {
			formula: own, rolls, target: volley.target, criticalDice: volley.criticalDice, source: message.id, cover: coverCard
		}));
		const followUp = damage.followUp;
		if (followUp) {
			const stress = await roll(followUp.formula, volley.count);
			posted.push(await postHits(state, {
				formula: own, rolls: stress, target: volley.target, criticalDice: 0, source: message.id, as: followUp, cover: coverCard
			}));
		}
	}
	const cards = posted.filter(Boolean);
	if (!cards.length) return;
	// The attack card may be the GM's, rolled for this player's agent; then the GM records it. If not, every card
	// this roll posted goes, so none is left to apply twice.
	if (!(await recordCheckChange(message, { type: "damage", message: cards[0].id }))) {
		await Promise.all(cards.map((card) => card.delete()));
		warn("spycraft.check.changeRefused");
		return;
	}
	const attacker = fromUuidSync(state.actor);
	const weapon = attack.weapon.id ? attacker?.items.get(attack.weapon.id) : null;
	// A weapon deleted since the attack has nothing left to animate.
	if (weapon !== undefined) animateHits(attacker, weapon, volleys.map((volley) => volley.target?.uuid).filter(Boolean), cards[0]);
}

/**
 * The attack bonus a sheet shows for a weapon: the base, the key attribute
 * and any untrained penalty (Table 4.77, p301).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {{label: string, allowed: boolean, trained: boolean}}
 */
export function attackLabel(actor, weapon) {
	const { sighted, allowed } = fireBasics(actor, weapon);
	return { label: signed(attackBonus(actor, weapon)), allowed, trained: sighted.trained };
}

/**
 * An actor's standing attack bonus with a weapon: the base, the key
 * attribute, any untrained penalty and Size (Table 4.77, p301).
 * @param {Actor} actor
 * @param {Item|null} weapon
 * @returns {number}
 */
export function attackBonus(actor, weapon) {
	const basics = basicsFor(actor, weapon);
	const { baseAttack, sizeModifier } = combatOf(actor);
	return baseAttack + (actor.system.attributes[basics.attribute]?.mod ?? 0) + basics.penalty + sizeModifier;
}

/** A Triumph's stress: 2d10 to each standard witness, 1d10 to each special one once a session (p333). */
const TRIUMPH_STRESS = Object.freeze({ standard: "2d10", special: "1d10" });

/** Actor flag: the session a special character last took a Triumph's stress in. */
const TRIUMPH_FLAG = "triumphSession";

/** Conditions that keep a character from seeing a Triumph. */
const UNSEEING = Object.freeze(["dead", "unconscious", "blinded"]);

/**
 * A Triumph shakes the opponents who see it (p333): each standard one suffers
 * 2d10 stress, each special one 1d10 once a session, and each makes a
 * Resolve/Morale check. The GM picks who saw it, from the attacker's
 * opponents on the scene who could: not the dead, unconscious (sleeping and
 * dying among them) or blinded. GM only.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function triumphWitnesses(message, state) {
	if (!game.user.isGM) return;
	const attacker = fromUuidSync(state.actor);
	const from = actorToken(attacker)?.object;
	const candidates = canvas.ready && from
		? canvas.tokens.placeables.filter((token) => token.actor && opposing(from, token) && targetKind(token.actor)
			&& !UNSEEING.some((id) => hasCondition(token.actor, id)))
		: [];
	if (!candidates.length) return warn("spycraft.attack.noWitnesses");
	const picked = await chooseMany({
		title: t("spycraft.attack.triumphTitle"),
		icon: "fa-solid fa-trophy",
		hint: t("spycraft.attack.triumphHint"),
		entries: candidates.map((token) => ({ id: token.id, label: token.name, checked: true })),
		ok: t("spycraft.attack.triumphApply")
	});
	if (!picked) return;
	const session = getSetting(SETTINGS.session) ?? 1;
	for (const token of candidates.filter((entry) => picked.has(entry.id))) {
		const witness = token.actor;
		const special = targetKind(witness) === "special";
		if (!special || witness.getFlag(SYSTEM_ID, TRIUMPH_FLAG) !== session) {
			const roll = await new Roll(special ? TRIUMPH_STRESS.special : TRIUMPH_STRESS.standard).evaluate();
			if (special) await witness.setFlag(SYSTEM_ID, TRIUMPH_FLAG, session);
			await applyDamage(witness, { amounts: [roll.total], types: ["stress"], reason: t("spycraft.attack.triumphStress"), source: `${message.id}-triumph` });
		}
		// A Triumph is one of Table 2.38's trigger events (p150); a construct never makes Resolve/Morale checks (p449).
		await rollMorale(witness, { trigger: "triumph", reason: t("spycraft.attack.triumphMorale", { name: attacker?.name ?? "" }) });
	}
	await commitCheckChange(message, { type: "triumphWitnesses" });
}

/** Called during init. */
export function registerAttacks() {
	CONFIG.queries[SUPPRESS_QUERY] = onSuppressQuery;
	registerCardAction("damage", {
		icon: "fa-solid fa-burst",
		label: () => t("spycraft.attack.rollDamage"),
		run: rollDamage
	});
	// A forward observer adjusts an indirect attack's fire (p302).
	registerCardControls((message, state) => (state?.attack?.indirect && message.isContentVisible
		? [{ action: "adjustFire", icon: "fa-solid fa-crosshairs", label: t("spycraft.attack.adjustFire"), run: () => adjustFire(message) }] : []));
	registerCardAction("triumphWitnesses", {
		icon: "fa-solid fa-trophy",
		label: () => t("spycraft.attack.triumphWitnesses"),
		run: triumphWitnesses
	});
	// A failed save after a Coup de Grace's critical: the target drops to −10 wounds, dead (p358).
	registerSaveConsequence("coupDeGrace", async (actor, _consequence, { lines }) => {
		if (actor.system.wounds) await actor.update(actor.system.healthUpdate("wounds", COUP_DE_GRACE.wounds));
		await addStatus(actor, "dead");
		lines.push(t("spycraft.damage.nowCondition", { condition: t("spycraft.conditions.dead") }));
	});
	// Grapples, stand offs, suppressed squares and hang time (p302, p359–363).
	registerContests();
	registerGrapples();
	registerStandOffs();
	registerSuppression({ finalAttack: rollAttack });
	registerHangTime();
	// Disarms, and charges set, detonated and disarmed (p314, p358).
	registerDisarm(rollAttack);
	registerExplosives();
	// Nets, bolas, non-lethal rounds, thrown grenades and caltrops (p306–307, p323).
	registerWeaponHandling();
}
