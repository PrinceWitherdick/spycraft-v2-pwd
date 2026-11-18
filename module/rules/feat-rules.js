/**
 * Feats and class abilities as data (Chapter 1's abilities, Chapter 3's
 * feats). Each carries the grants an origin does (module/rules/grants.js)
 * for what's always true, and a list of rules for what depends on the
 * moment:
 *
 * - `modifier`: a bonus or penalty to a roll (`roll`: skill, knowledge,
 *   attack, damage, defense, save, initiative), or to a derived number
 *   (`roll: "derived"`, `target` one of DERIVED_TARGETS). `field` says which
 *   part of a check it changes: the bonus (default), the threat or error
 *   range, or the result cap. `type` is a named modifier type, which
 *   doesn't stack with its own kind (module/rules/modifiers.js). An
 *   `against` modifier changes checks others aim at the character, read
 *   with the check's skill and key (module/actions/feat-rules.js againstRules).
 * - `effect`: a keyed change the attack, check or character reads (EFFECTS),
 *   such as a longer range increment or a cheaper Called Shot.
 * - `note`: what the system can't do, as a reminder on the sheet, and on the
 *   cards of rolls it fits.
 * - `stance` (p178): one the character may enter, one at a time; its effects
 *   are the feat's other rules with `when: {stance: key}`.
 * - `trick` (p178): an attack option the attack dialog offers for weapons of
 *   its `group`; its effects are rules with `when: {trick: key}`. A grapple
 *   trick (`group: "grapple"`) is offered among the grapple benefits when
 *   its `needs` are met, with its own statuses, damage and save
 *   (module/actions/grapple.js useGrappleTrick).
 * - `onHit`: what a hit does beyond damage, such as a save against a
 *   condition at DC 10 + the damage dealt (`@damage`).
 * - `reaction`: an attack the character may answer with, offered on the
 *   card that triggers it (`trigger`, and `side` when it's the target's).
 * - `action`: something the character does from the sheet, for its time and
 *   uses, that sets a status or a mark (a feat's own state for a while); with
 *   `input`, an amount the player chooses, kept on the mark (@markValue). It
 *   may cost action dice (`dice`), shift a targeted NPC's disposition (`shift`;
 *   for the scene with `shiftLasts`, toward the whole team with `shiftTeam`, either
 *   way with `shiftEither`, no better than `shiftCap`), ask the GC for a
 *   hint that gives `hint` bonus dice if refused, hand out an item
 *   (`freePick`), or have the GC roll a targeted NPC's pockets with a bonus
 *   (`pockets`); see module/actions/origin-rules.js. A Black Cat's `curse` puts its curse on up to that many
 *   targeted opponents (module/actions/black-cat.js).
 * - `tradeoff`: a penalty the player takes on an attack, up to `max`, for
 *   `damage` (per point) more damage (All-Out Attack, Bullseye, p178, p182);
 *   with `trade: "sneak"`, sneak attack dice given up for as much threat range
 *   (No Quarter, p197).
 *
 * Every rule may have `when` (module/rules/feat-conditions.js), `option` (a
 * feat's or ability's choice it belongs to) or `eachOption` (one copy for
 * each option chosen, its key in place of "@option"),`uses` ({per, max}, see
 * module/rules/feat-uses.js) and `text`, a short line in our own words that
 * the roll dialog shows when it has to ask; rules of a source sharing a `box`
 * key are asked in one box (boxRef). An action or stance whose text is longer
 * than LABEL_LENGTH has a `label` of a few words for its sheet button, which
 * shows the text on hover. Values may be formulas
 * (resolveValue). Page numbers are PDF page indexes (printed page + 2).
 */

import { CONDITION_KEYS, likelyWhen, matchWhen, weaponConditionProblems } from "./feat-conditions.js";
import { MODIFIER_TYPES } from "./modifiers.js";
import { abilityKey, countPicks, readAbility } from "./classes.js";
import { attackKind } from "./combat.js";
import { WEAPON_CATEGORIES } from "./weapons.js";
import { readyWeapon } from "./readiness.js";
import { DISPOSITION_ORDER } from "./disposition.js";
import { FEAT_TREES } from "../config.js";
import { SHIFT_KINDS } from "./stance-moves.js";
import { MOVE_ALSO } from "./conflicts.js";
import { MANEUVER_KEYS, TRICK_WIN_KEYS } from "./maneuvers.js";
import { SWEEP_TIME } from "./sweeps.js";
import { validAftermath } from "./endurance.js";
import { strikeProblems } from "./strikes.js";
import { closeCombatProblems } from "./close-combat.js";
import { HALVED_SENSES } from "./senses.js";
import { SIZES } from "./gear-codes.js";

/** The longest a sheet button's words may be: an action's text past this needs a `label`. */
export const LABEL_LENGTH = 24;

/** What a rule may be. */
export const RULE_KINDS = Object.freeze(["modifier", "effect", "note", "stance", "trick", "onHit", "reaction", "action", "tradeoff"]);

/**
 * What a grapple trick needs of the winner's standing, as GRAPPLE_BENEFITS'
 * benefits do (module/rules/grapple.js): pinned or held, the loser held or
 * pinned, holding them.
 */
export const GRAPPLE_NEEDS = Object.freeze(["selfPinned", "selfHeld", "opponentHeld", "opponentPinned", "holdingHeld", "holding", "allHeld",
	// The winner's check scored a threat against an opponent they hold (Tighten the Noose, p181; M90).
	"threatHolding"]);

/** Which weapons a trick goes with: unarmed attacks, melee weapons, ranged weapons, or grapple benefits. */
export const TRICK_GROUPS = Object.freeze(["unarmed", "melee", "ranged", "grapple"]);

/**
 * What may set off a reaction, each with whether an attack card's outcome does (reactionTriggered): the reaction, the
 * outcome, the DC and what's known of the card beyond its outcome.
 * @type {Readonly<Record<string, (reaction: object, outcome: object, dc: number|null, card: object) => boolean>>}
 */
export const REACTION_TRIGGERS = Object.freeze({
	hit: (_reaction, outcome) => outcome.success === true,
	// Hitting by `by` or less (Lucky Break's 1, p192).
	hitBy: (reaction, outcome, dc) => outcome.success === true && dc != null && outcome.result - dc <= (reaction.by ?? 1),
	miss: (_reaction, outcome) => outcome.success === false,
	// Falling short by `by` or more (Combat Instincts' 5, p174).
	missBy: (reaction, outcome, dc) => outcome.success === false && dc != null && dc - outcome.result >= (reaction.by ?? 5),
	// Misfortune's threat is one left unactivated (p192; M110).
	threat: (reaction, outcome) => Boolean(outcome.threat) && outcome.success !== false && !(reaction.discard && outcome.critical),
	critical: (_reaction, outcome) => Boolean(outcome.critical),
	// Any attack once it's settled, hit or miss (Fend, Circling Stance, p180–181).
	attack: (_reaction, outcome) => outcome.success === true || outcome.success === false,
	// The second non-final unarmed hit on one opponent this round (Brawling Supremacy, p187).
	secondHit: (_reaction, outcome, _dc, card) => outcome.success === true && Boolean(card.secondHit),
	// An opponent coming near, read from the map, never from an attack card (Striking Stance, p181).
	approach: () => false
});

/** The maneuvers a reaction may make for free (Thrust Kick's Bull Rush, Weather the Storm's Tire; p187). */
export const REACTION_MANEUVERS = Object.freeze(["bullRush", "tire", "trip", "grapple"]);

/** How long an action's status or mark lasts. A mark for 1 full round lasts until the character's count comes round again (M74). */
export const DURATIONS = Object.freeze(["round", "rounds", "scene", "combat", "session", "fullRound"]);

/** The rolls a modifier may change. */
export const MODIFIER_ROLLS = Object.freeze(["skill", "knowledge", "attack", "damage", "defense", "save", "initiative", "derived", "against"]);

/** Which part of a check a modifier changes. */
export const MODIFIER_FIELDS = Object.freeze(["bonus", "threat", "error", "cap"]);

/**
 * The derived targets that raise a resistance, and the resistance each raises: stress and subdual, cold, heat and
 * falling (the Terrain trainings, p208–209), and any other type but plain lethal (a Damage resistance Mechanism, p281).
 */
export const RESISTANCE_TARGETS = Object.freeze({
	acidResistance: "acid", bangResistance: "bang", coldResistance: "cold", collisionResistance: "collision",
	contagionResistance: "contagion", electricResistance: "electric", explosiveResistance: "explosive", fallingResistance: "falling",
	fireResistance: "fire", flashResistance: "flash", heatResistance: "heat", laserResistance: "laser", vacuumResistance: "vacuum",
	stressResistance: "stress", subdualResistance: "subdual"
});

/**
 * Derived numbers a `derived` modifier may change, worked out with the
 * character (module/rules/agent.js, module/rules/npc.js). Armor's are the
 * worn armor's own numbers, which a feat can only bring toward 0.
 */
export const DERIVED_TARGETS = Object.freeze([
	// Attribute scores while the rule holds, such as a berserker's rage: temporary, so they don't change skill points.
	"str", "dex", "con", "int", "wis", "cha",
	"vitality", "wounds", "speed", "defense", "initiative", "knowledge", "actionDice",
	"fortitude", "reflex", "will",
	"drMelee", "drRanged", "armorDefense", "armorAcp", "armorSpeed",
	"stressThreshold", "subdualThreshold",
	// Sneak attack dice (Ambush Basics, p195), and steps up the action die (Fortune Favors the Bold, p191).
	"sneakAttack", "actionDieStep",
	// Subplots in play at once (Trouble Magnet, p193).
	"subplots",
	...Object.keys(RESISTANCE_TARGETS)
]);

/** The hand-written rule data of a class's ability (module/data-models/items.js). */
export const ABILITY_RULE_FIELDS = Object.freeze(["grants", "rules", "options", "slots", "crossClass"]);

/** The hand-written rule data of a feat. */
export const FEAT_RULE_FIELDS = Object.freeze(["grants", "rules", "options", "pickKind", "repeatable", "rulesVersion"]);

/**
 * The hand-written rule data of a Talent or Specialty, beside its grants: an owned copy's grants hold the player's
 * choices, so they're brought up to date apart (module/actions/feat-rules.js rulesUpdate).
 */
export const ORIGIN_RULE_FIELDS = Object.freeze(["rules", "options", "optionCount", "rulesVersion"]);

/**
 * Where a rule's `uses` are counted: module/rules/feat-uses.js. A Complex Task's are counted on its card (Long Con's
 * uses a task, p70; module/actions/feat-rules.js epochs).
 */
export const USE_PERIODS = Object.freeze(["round", "scene", "combat", "session", "mission", "conflict", "task"]);

/**
 * The keyed changes an `effect` may make, and how several add up: "sum",
 * "max" (the best), "min", "product" (multipliers), "any" (a switch), "set"
 * (every value, once), "last" (one value; the last source's wins) or "bestSource"
 * (multipliers within one source, the lowest source's product across them).
 * `scope` says what reads it.
 */
export const EFFECTS = Object.freeze({
	// Attacks (module/actions/attack.js), alongside the ammunition's own effects.
	rangeScale: { scope: "attack", merge: "product" },
	rangeIncrements: { scope: "attack", merge: "sum" },
	halveDodgeSize: { scope: "attack", merge: "any" },
	critCost: { scope: "attack", merge: "sum" },
	coverStep: { scope: "attack", merge: "sum" },
	halveSizeDefense: { scope: "attack", merge: "any" },
	calledShotPenalty: { scope: "attack", merge: "sum" },
	bouncePenalty: { scope: "attack", merge: "sum" },
	cheapShotPenalty: { scope: "attack", merge: "sum" },
	// Tricks that cost the attack nothing, neither their penalty nor their wider error range: ["burst", "twoShotBurst"]
	// (Autofire Mastery, p182), ["cheapShot"] (Caustic's verbal Cheap Shot at Charisma, p20).
	freeTricks: { scope: "attack", merge: "set" },
	noIntoMeleePenalty: { scope: "attack", merge: "any" },
	noOutOfMeleePenalty: { scope: "attack", merge: "any" },
	aimBonus: { scope: "attack", merge: "sum" },
	flankBonus: { scope: "attack", merge: "sum" },
	sneakDice: { scope: "attack", merge: "sum" },
	deviationTwice: { scope: "attack", merge: "any" },
	reduceDcBonus: { scope: "attack", merge: "sum" },
	saveDcBonus: { scope: "attack", merge: "sum" },
	// The takedown quality's save DC alone (Clothesline's +4, p191).
	takedownDcBonus: { scope: "attack", merge: "sum" },
	// +1 damage for each this many points the attack beats Defense by (Impale's 2, p182).
	damagePerMargin: { scope: "attack", merge: "min" },
	// Double damage when the attack beats Defense by at least this much (One-Two's 4, p187).
	doubleDamageAt: { scope: "attack", merge: "min" },
	baseDamage: { scope: "attack", merge: "last" },
	// Qualities the weapon gains, written as a stat block does: "AP (2)", "TKD", "FIN".
	addQualities: { scope: "attack", merge: "set" },
	halveDodge: { scope: "attack", merge: "any" },
	// Damage of its own with every hit, such as Menacing Stance's 2 stress: {formula, types}.
	followUpDamage: { scope: "attack", merge: "last" },
	rangeAdd: { scope: "attack", merge: "sum" },
	noImprovisedPenalty: { scope: "attack", merge: "any" },
	freeConvert: { scope: "attack", merge: "any" },
	noReachPenalty: { scope: "attack", merge: "any" },
	noMassiveFluid: { scope: "attack", merge: "any" },
	noKickFluid: { scope: "attack", merge: "any" },
	missFlatFooted: { scope: "attack", merge: "any" },
	autofireStep: { scope: "attack", merge: "min" },
	// A weapon that may fire in Burst mode though it has none (Revolver Basics, Steel Rain, p184).
	burstMode: { scope: "attack", merge: "any" },
	// A weapon other than a hurled one that may Bounce (Flamethrower Basics, p183).
	bounceMode: { scope: "attack", merge: "any" },
	// The shots an attack uses, scaled and rounded up (Flamethrower Basics' ½, Rock and Roll!'s 2 a volley, p183–184).
	shotScale: { scope: "attack", merge: "product" },
	// Taken off the −4 for firing a 2-handed weapon with 1 hand (Rock and Roll!, p184).
	oneHandPenalty: { scope: "attack", merge: "sum" },
	strafeStep: { scope: "attack", merge: "min" },
	damagePerDie: { scope: "attack", merge: "sum" },
	// Unarmed damage in place of 1d4 (Martial Arts' 1d6, p188), damage types in place of the weapon's (Atemi's subdual,
	// p190), and a multiplier on the damage (Turning Punch's triple, p187); one below 1 scales the whole damage, rounded up.
	unarmedDamage: { scope: "attack", merge: "last" },
	damageTypes: { scope: "attack", merge: "set" },
	damageScale: { scope: "attack", merge: "product" },
	// Initiative (module/actions/initiative.js): roll twice and keep the better.
	initiativeTwice: { scope: "actor", merge: "any" },
	// Movement (module/actions/exertion.js): a Run that reaches further, or doesn't leave the runner
	// flat-footed (Mobile Defense, p177); standing up that doesn't (Rolling Basics, p189).
	runScale: { scope: "actor", merge: "product" },
	runFooting: { scope: "actor", merge: "any" },
	// The turns a Run may make, none sharper than 90° (Combat Mobility's Dex modifier, at least 1, p174), and a precarious
	// surface crossed at any pace taking 1 Acrobatics/Balance check (Equilibrium Basics, p196). M102: module/rules/running.js.
	runTurns: { scope: "actor", merge: "max" },
	balanceOnce: { scope: "actor", merge: "any" },
	standUpFooting: { scope: "actor", merge: "any" },
	// Checks (module/actions/check.js): gear a check no longer needs (Bandage's First Aid Kit).
	dropGear: { scope: "check", merge: "set" },
	// The character (module/rules/agent.js, the action code).
	classSkill: { scope: "actor", merge: "set" },
	// How far the character's CQB Range reaches, in feet (Marksmanship Supremacy, p184).
	cqbRange: { scope: "actor", merge: "max" },
	// Action dice that explode on their two highest faces (Lady Luck's Smile, p192), and a lone boosting die
	// that comes back on a natural 1 (Better Luck Next Time, p191).
	explodeWide: { scope: "actor", merge: "any" },
	refundOnOne: { scope: "actor", merge: "any" },
	// A tree's prerequisites read the base attack bonus and career level higher: {tree, value} (the Mark feats, p192);
	// `on: "bab"` or "careerLevel" for one alone (Magic Touch, p82). See module/rules/feat-picks.js.
	prereqBoost: { scope: "actor", merge: "set" },
	// A Basic Skill feat, and the Skill Mastery feats chosen for it, cover another skill: {option, skill} (Glib
	// Explanation's Intimidate for Hustler, p68). Read from the class abilities before the feats' rules are worked out.
	featCovers: { scope: "actor", merge: "set" },
	// Each boosting die rolls twice on this check (Card Shark's Gambling, p203).
	doubleBoost: { scope: "check", merge: "any" },
	// The same on the damage roll of an attack (Trademark Gear's item, p199; module/actions/attack/damage.js).
	damageDoubleBoost: { scope: "attack", merge: "any" },
	// Points of sneak attack damage per die (Deadly Precision, p196).
	sneakPerDie: { scope: "attack", merge: "sum" },
	// The sneak attack damage the character takes (module/rules/damage.js sneakTaken): none (Armor Supremacy, armored),
	// half (Dirty Fighting Basics) or 6 less (Vital Points Basics; p174, p187, p190).
	sneakImmune: { scope: "actor", merge: "any" },
	sneakHalved: { scope: "actor", merge: "any" },
	sneakResistance: { scope: "actor", merge: "sum" },
	// A natural roll below this counts as it, unless it's an error (Practice Makes Perfect's 10, p202).
	naturalFloor: { scope: "check", merge: "max" },
	// A retry free of its Retry entry's penalties: no wider error range, nothing paid again (Persistent, p22).
	freeRetry: { scope: "check", merge: "any" },
	// A Bribe check made at the minimum Bribe value, which isn't paid (Suit, p27).
	freeBribe: { scope: "check", merge: "any" },
	// Added to each synergy bonus the character gains from a cooperative or directed check's helpers or tutor (Student, p27).
	synergyBoost: { scope: "actor", merge: "sum" },
	// A Request check that costs no action dice, in these gear categories (CATEGORY_LETTERS), or any when the list is
	// empty (Veteran, Contract Professional, Geek, p23–25). Read by the Request dialog (module/actions/gear.js).
	freeRequest: { scope: "request", merge: "set" },
	// A percentage more money from Reputation, Net Worth, a Reserve pick or a Reserve Common Item cashed in (Financier,
	// p25). Read by module/actions/wealth.js and the Request for money (module/actions/gear.js).
	cashInBonus: { scope: "actor", merge: "sum" },
	// Dramatic Conflicts (module/actions/conflict.js), for the conflicts and roles `when` names: the starting Lead moved,
	// every Strategy open whatever its requirements, chase ratings counted higher (p194, p210–211).
	leadShift: { scope: "actor", merge: "sum" },
	anyStrategy: { scope: "actor", merge: "any" },
	strategyRatings: { scope: "actor", merge: "sum" },
	// M63: the chase Strategy sides whose Maneuver penalties are halved, "prey" or "predator" (Defensive and Offensive
	// Driving, p194); every Strategy offering the Lead Advantage (Jackrabbit Start, Relentless Pursuit, p194–195); Ice Man's
	// raised Power Rating as a hacking Prey (p39); and the synergy maximum with the check (Always Get Your Man, Escape
	// and Evasion Training, p208), read by module/actions/check.js.
	halveStrategyPenalty: { scope: "actor", merge: "set" },
	offersLead: { scope: "actor", merge: "any" },
	iceMan: { scope: "actor", merge: "any" },
	synergyMax: { scope: "check", merge: "max" },
	// Feats a class ability adds to the allowance, kept or lent for the mission (Bonus Feat, Smooth Operator, p33, p35).
	bonusFeats: { scope: "actor", merge: "sum" },
	temporaryFeats: { scope: "actor", merge: "sum" },
	// Boosts that roll 2 dice a die (p65): {attack}, {attributes} or {checks}, as doublesDice reads them.
	doubledDice: { scope: "actor", merge: "set" },
	// A failed check without an error succeeds if the DC is at most these class levels + 20 (All Over the World, p34), at
	// the lowest grade of success; against an opposing result, it's that result (module/rules/sure-success.js).
	autoSucceed: { scope: "check", merge: "sum" },
	// The same against a check's DC only, never an opposing result ("Put Your Backs Into It!", p74).
	autoSucceedDc: { scope: "check", merge: "sum" },
	// M79: a Charisma-based check in a Complex Task or a Dramatic Conflict set to its DC + 1, or the opposing result + 1
	// (Long Con, p70); a success that completes more Challenges, or wins more Advantages (Behind Closed Doors, p79); and
	// Persistent's die before a Complex Task's first Challenge (p32). Read by module/rules/check-card.js cardOutcome,
	// module/chat/task-card.js and module/rules/sure-success.js sureRound.
	declareResult: { scope: "check", merge: "any" },
	challengeBonus: { scope: "check", merge: "max" },
	moreAdvantages: { scope: "check", merge: "max" },
	persistentTask: { scope: "actor", merge: "any" },
	// A Reflex save against damage: none on a success (1), half on a failure (2) (Evasion, p39).
	evasion: { scope: "actor", merge: "max" },
	// Crash damage cut by 1 a die on a failed Reflex save, to no less than 1 a die (Bail Out!, p193; module/rules/vehicles.js).
	bailOut: { scope: "actor", merge: "any" },
	// Minutes of air an item holds: a sealed suit's or a SCUBA tank's (module/rules/sealed.js, p286–287).
	airSupply: { scope: "item", merge: "max" },
	// Gear in the field (module/rules/field-gear.js weaponHandling, M49). With a weapon: readying it from where it's
	// carried takes a half action (1) or a full one (2), changes the Initiative Count each time or the first time each
	// combat (holsters, slings and grips, p318–321); the sights that see in the dark it carries (p319–321); Brace free
	// with a bipod or set up on a tripod (p318, p321); and the half actions assembling it takes (a mortar, p317).
	readyTime: { scope: "item", merge: "max" },
	readyCount: { scope: "item", merge: "sum" },
	firstReadyCount: { scope: "item", merge: "sum" },
	sights: { scope: "item", merge: "set" },
	bipodBrace: { scope: "item", merge: "any" },
	tripodBrace: { scope: "item", merge: "any" },
	assemblyActions: { scope: "item", merge: "max" },
	// One-off weapon rules (module/rules/weapon-quirks.js weaponQuirks, M81): a spring wound after each reload (the
	// Striker, p312), a way of working it switched to (the SPAS-12's pump action, p312), Single-Shot once every other
	// round (the M2hB, p313), a suppressor only subsonic rounds spare (the Hecate II, p310), and a fire that lasts in
	// its own way (thermite and white phosphorus, p307, p315).
	springWind: { scope: "item", merge: "any" },
	operationSwitch: { scope: "item", merge: "last" },
	slowSingleShot: { scope: "item", merge: "any" },
	subsonicSuppressor: { scope: "item", merge: "any" },
	lastingFire: { scope: "item", merge: "last" },
	// M119: an error the 1d6 may keep from becoming a critical failure (Clockwork Action, p318); the rounds a duckbill takes
	// (p318); how much an integral suppressor muffles, {normal, subsonic} (the SR25's −3 and −5, p311); a flamethrower's
	// field fuel, its error range and range increment (p315; the Hydroar has no error, p316); a step in Size (a retractable
	// weapon folded, p320).
	errorGuard: { scope: "item", merge: "any" },
	// A suppressor fitted or built in: as loud as a normal voice, or a whisper with subsonic rounds (p321; M119).
	suppressed: { scope: "item", merge: "any" },
	ammoOnly: { scope: "item", merge: "set" },
	reportMuffle: { scope: "item", merge: "last" },
	fieldFuelError: { scope: "item", merge: "sum" },
	fieldFuelRange: { scope: "item", merge: "product" },
	sizeStep: { scope: "item", merge: "sum" },
	// The weight of each missile, rocket or grenade a launcher fires, apart from its own (p272–273; M119).
	roundWeight: { scope: "item", merge: "max" },
	// Recordings, taps and listening gear (module/rules/surveillance.js, M82): a recording device's grade and media
	// (p288), a voice modulator (p280), a Media-safe Mechanism (p282), a tap on a line and its DC to hear it click,
	// and a tap detector's cut to that DC (p280). A fiberscope's visual range increment, in feet, while it's ticked (p288).
	records: { scope: "item", merge: "last" },
	voiceMask: { scope: "item", merge: "any" },
	mediaSafe: { scope: "item", merge: "last" },
	tapLine: { scope: "item", merge: "last" },
	tapDetector: { scope: "item", merge: "max" },
	visualIncrement: { scope: "check", merge: "min" },
	// Armor (p286–287): the 1 subdual DR leaves spared against "melee" attacks or damage types (a red man suit, a crash
	// rescue suit), pounds the load counts lighter for Athletics/Swim and no checks to stay afloat (a flotation vest),
	// and the Constitution modifier added to a tied opposed Maneuver check piloting an aircraft (a military flight suit).
	bruiseSpared: { scope: "actor", merge: "set" },
	swimLighter: { scope: "actor", merge: "sum" },
	afloat: { scope: "actor", merge: "any" },
	aircraftTieCon: { scope: "actor", merge: "any" },
	// The roll is an automatic natural 20 (One in a Million, 10-Second Solution, p43, p51).
	autoNatural20: { scope: "check", merge: "any" },
	attackNatural20: { scope: "attack", merge: "any" },
	// Gear (module/rules/gear-rules.js). With a weapon: Recoil taken off (an extended collapsible stock, p303), range
	// increments whose penalty an aimed shot ignores (a telescopic sight, p321), and the target's dodge bonus lost
	// (a duckbill with shot, p318).
	recoilCut: { scope: "attack", merge: "sum" },
	ignoredIncrements: { scope: "attack", merge: "set" },
	noDodge: { scope: "attack", merge: "any" },
	// An anti-aircraft weapon's attack takes an aircraft's Acceleration lead out of its Defense (AIR, p303).
	antiAircraft: { scope: "attack", merge: "any" },
	// Hurled weapons (module/actions/weapon-handling.js, p306–307): the Standard Attacks one half action allows (darts'
	// 2, shuriken's 3), no Strength modifier to damage, sneak attack damage of 1 point a die, statuses a hit gives
	// (a net's held), a hit that trips (a bola), and an attack made at a square, never a character (caltrops).
	flurry: { scope: "attack", merge: "max" },
	noStrengthDamage: { scope: "attack", merge: "any" },
	sneakFlat: { scope: "attack", merge: "any" },
	hitStatus: { scope: "attack", merge: "set" },
	hitTrip: { scope: "attack", merge: "any" },
	squareOnly: { scope: "attack", merge: "any" },
	// A gadget's Attack Mechanism fired as a cone blast, which spreads from the attacker (module/actions/gadgets.js, p281).
	coneBlast: { scope: "attack", merge: "any" },
	// Gadget Mechanisms switched on (module/rules/gadgets.js, p280–282): who a Burrow was requested for ("housing", or
	// its unchosen "@pick" for the user), which gives the user the burrow NPC quality (system.burrow); and Incorporeal,
	// which lets physical damage pass through (module/actions/damage.js) and opens the Phase movement action.
	burrow: { scope: "actor", merge: "set" },
	incorporeal: { scope: "actor", merge: "any" },
	// What an upgrade does to the weapon it's installed in (upgradedWeapon): qualities gained and lost, keen, hook and
	// inaccurate raised by so much (or gained at it), Recoil changed by points, a percentage (at least 1) or a
	// multiple, the error range, fire modes added, rail and optics locations added, the range increment's feet added,
	// scaled (to the nearest 5 ft.), set or held to a minimum, its Size set, and the Precision, Reworked Action and
	// Rugged upgrades, whose effect depends on the qualities already there (p317–321).
	gainQualities: { scope: "item", merge: "set" },
	loseQualities: { scope: "item", merge: "set" },
	keenStep: { scope: "item", merge: "sum" },
	hookStep: { scope: "item", merge: "sum" },
	inaccurateStep: { scope: "item", merge: "sum" },
	recoilChange: { scope: "item", merge: "sum" },
	recoilPercent: { scope: "item", merge: "sum" },
	recoilScale: { scope: "item", merge: "product" },
	errorChange: { scope: "item", merge: "sum" },
	addFireModes: { scope: "item", merge: "set" },
	extraRail: { scope: "item", merge: "sum" },
	extraOptics: { scope: "item", merge: "sum" },
	incrementAdd: { scope: "item", merge: "sum" },
	incrementScale: { scope: "item", merge: "product" },
	incrementSet: { scope: "item", merge: "last" },
	incrementMin: { scope: "item", merge: "max" },
	sizeSet: { scope: "item", merge: "last" },
	precision: { scope: "item", merge: "sum" },
	reworkedAction: { scope: "item", merge: "sum" },
	ruggedUpgrade: { scope: "item", merge: "any" },
	// The hardpoints each missile of a hardpoint-mounted weapon takes: a cruise missile's 2 (p300).
	hardpointsEach: { scope: "item", merge: "max" },
	// A speedloader: a revolver fully reloaded in one Reload (p321).
	speedloader: { scope: "item", merge: "any" },
	// An item's weight as an upgrade leaves it: a multiple, rounded down to the pound unless it says up (p287, p318–321).
	weightScale: { scope: "item", merge: "product" },
	weightRoundUp: { scope: "item", merge: "any" },
	// What a vehicle upgrade does to its vehicle (module/rules/vehicle-upgrades.js upgradedVehicle, p298–299): the
	// Acceleration and Turning Ratings (a ground vehicle's only, for groundTurning), top MPH by a percentage, fuel range in hours, the Damage save bonus by points
	// or a percentage, firmpoints added, a hidden turret's hardpoints (p283), the Turning a punctured tire costs
	// (run-flat), race tires, and an acceleration boost to trigger.
	vehicleAcceleration: { scope: "item", merge: "sum" },
	vehicleTurning: { scope: "item", merge: "sum" },
	groundTurning: { scope: "item", merge: "sum" },
	vehicleTopPercent: { scope: "item", merge: "sum" },
	vehicleFuelHours: { scope: "item", merge: "sum" },
	vehicleSave: { scope: "item", merge: "sum" },
	vehicleSavePercent: { scope: "item", merge: "sum" },
	firmpoints: { scope: "item", merge: "sum" },
	hiddenHardpoints: { scope: "item", merge: "sum" },
	tireTurning: { scope: "item", merge: "min" },
	raceTires: { scope: "item", merge: "any" },
	accelerationBoost: { scope: "item", merge: "any" },
	// The action dice it costs to activate an error on the check, beyond the usual 1 (a dependable, unreliable or
	// forgiving vehicle's Maneuver checks, p294–297).
	errorCost: { scope: "check", merge: "sum" },
	// The action dice a threat on the check costs less to activate, at least 0 (Ambush Supremacy, p195).
	threatCostCut: { scope: "check", merge: "sum" },
	// Checks ("skill.check") that gain the CrossCheck tag when the character makes or helps with one (Ambush Basics, p195).
	crossCheckTag: { scope: "check", merge: "set" },
	// Ambush speeds the character may rush (module/rules/ambush.js AMBUSH_RUSHES): Ambush Mastery's quick one in a round,
	// Ambush Supremacy's slow one in a minute (p195).
	ambushRush: { scope: "check", merge: "set" },
	// An ambush planned in the Terrain Training's terrain: the targets take −2 to determine surprise (p208–209).
	terrainAmbush: { scope: "check", merge: "any" },
	// M44 (combatA): combat actions and their costs, numerical advantage and the team at a fight's start.
	// An action that costs less: {actions, time, dice} (module/rules/action-time.js), such as Containment Mastery's free
	// Diversion or Taunt (p174). Read as the action's time is charged (module/actions/combat-actions.js actionTimeFor).
	actionTime: { scope: "action", merge: "set" },
	// The character's side counts each of its members twice for numerical advantage (Tactical Advantage, p177), and
	// can't be outnumbered or flanked (Ten Against Ten Thousand, p84). Read by module/actions/map-reading.js oddsFor and
	// module/actions/attack.js targetSituation.
	sideCountsDouble: { scope: "actor", merge: "any" },
	sideNeverOutnumbered: { scope: "actor", merge: "any" },
	sideNeverFlanked: { scope: "actor", merge: "any" },
	// Cover the character and their side always have: {steps (quarters), within (ft.)} (Horde Basics, Portable Cover,
	// p176, p51), with `scenery` when it's scenery cover, which adds to personal cover (p347; M89). Read by
	// module/actions/attack.js targetSituation.
	sideCover: { scope: "actor", merge: "set" },
	// Rises that take the character's cover of ¼ to ¾ a quarter better each (Aquatic Training, Home Turf, p208–209;
	// module/rules/cover-feats.js raisedCover). Read wherever their cover is (module/actions/cover-feats.js coverRulesOf,
	// and a Reflex save's own rules); M89.
	coverRise: { scope: "cover", merge: "sum" },
	// Sight and hearing (p352): a range increment of Wis × this many feet in place of Wis × 10 or × 5 (a parabolic
	// microphone's hearing 30, p279), and feet added to both and to the scent range (Keen Senses' 20, p45). Read by
	// module/rules/agent.js senses.
	senseVisionPerWis: { scope: "actor", merge: "max" },
	senseHearingPerWis: { scope: "actor", merge: "max" },
	senseFeet: { scope: "actor", merge: "sum" },
	// M100: a scent range of Wis × this many feet in place of Wis × 1 (Night Training's 3, p209; module/rules/senses.js
	// scentRange). Read by module/rules/agent.js and npc.js senses.
	scentPerWis: { scope: "actor", merge: "max" },
	// Low light's vision penalties are ignored except in no light at all (Low-Light Vision, p45, p82), as an NPC's trait.
	lowLightVision: { scope: "actor", merge: "any" },
	// M112: NPC qualities an agent has as an NPC does, by key (Test Subject's aquatic, fast healing and improved vision,
	// p27), which module/data-models/agent.js gives the agent as `traits` for the play code that reads an NPC's; and an
	// unnerving grade's d4s of stress with each damaging unarmed or melee hit (p453; module/actions/attack/damage.js).
	npcQualities: { scope: "actor", merge: "set" },
	unnerving: { scope: "actor", merge: "sum" },
	// The Decipher DC of codes the character makes rises by this much (Complex Substitution, p38; module/actions/codes.js).
	codeDcBonus: { scope: "actor", merge: "sum" },
	// Added to the Lifestyle appearance modifier (The Look, p205). Read by module/rules/agent.js.
	appearanceBonus: { scope: "actor", merge: "sum" },
	// The healer's Career Level counts with the patient's for the vitality First Aid gives back, while they have a first
	// aid kit (Bandage, p174; module/rules/sick-bay.js firstAidCareerLevel).
	firstAidLevel: { scope: "actor", merge: "any" },
	// M95: Medicine's error range in combat rises by only half as much (Bandage, p174; sick-bay.js medicineCombatError).
	medicineCombatHalf: { scope: "actor", merge: "any" },
	// M95: the contagion kinds ("disease", "poison") whose making can't expose the character on an error (Disease Basics
	// and Poison Basics, p210–211; module/actions/sick-bay.js exposeMaker).
	labSafe: { scope: "actor", merge: "set" },
	// A missed Cheap Shot leaves the attacker no flat-footed (Style Over Caliber with a pistol, p185).
	cheapShotSafe: { scope: "attack", merge: "any" },
	// Uncanny Dodge (p86): +N Defense against security devices' attacks (III), only half of what others' attacks and
	// effects cost the Initiative Count (IV), and never flat-footed nor open to a Coup de Grace unless held, paralyzed
	// or unconscious (V). Read by module/actions/security.js, initiative.js and conditions.js.
	deviceDefense: { scope: "actor", merge: "sum" },
	halfFluidLoss: { scope: "actor", merge: "any" },
	neverFlatFooted: { scope: "actor", merge: "any" },
	// Attribute scores worn gear puts in place of the character's own, by key: a diving hardsuit's joints' Str 16 and
	// Dex 8 (p286). Read by module/rules/agent.js; conditions still change the score.
	attributeSet: { scope: "actor", merge: "last" },
	// Every opponent within the character's CQB Range counts as flanked by them (Tac-Squad Supremacy, p177).
	flankInCqb: { scope: "actor", merge: "any" },
	// An adjacent opponent with a teammate adjacent too is flanked (Wolf Pack Mastery, p178); one whose square the
	// character shares, with no ally beside them, is (Equilibrium Supremacy, p196). Read by attack/situation.js flanking.
	flankAdjacent: { scope: "actor", merge: "any" },
	flankSharedSquare: { scope: "actor", merge: "any" },
	// The character may end a move in an opponent's square (Closed Stance, p186; Equilibrium Supremacy, p196). Read by
	// module/actions/map-reading.js.
	shareOpponentSquare: { scope: "actor", merge: "any" },
	// The character goes prone where they'd be sprawled (Prone Stance, p190; module/rules/conditions.js
	// CONDITION_SWAPS).
	sprawlProne: { scope: "actor", merge: "any" },
	// An ambush's edge lasts this many rounds past the surprise round for the character's side (Containment Basics,
	// p174). Read by module/actions/ambush.js.
	ambushRounds: { scope: "actor", merge: "max" },
	// The Joint Actions the character takes part in are this much easier (Tactical Advantage, p177).
	jointActionEase: { scope: "actor", merge: "max" },
	// Added to the character's side's Initiative Counts as each round starts (Stratagem, p83), and the bonus action
	// dice the character gains as a fight starts (Hot-Blooded, p73). Read by module/actions/team-rules.js.
	roundInitiative: { scope: "actor", merge: "max" },
	combatStartDice: { scope: "actor", merge: "sum" },
	// Stress a won Threaten adds (Glint of Madness, p205), and the maneuvers the character may make with Impress (Cha)
	// (Fan Service, p205). Read by module/actions/maneuvers.js and the Diversion (module/actions/combat-actions.js).
	threatenStress: { scope: "actor", merge: "sum" },
	impressFor: { scope: "actor", merge: "set" },
	// The maneuvers the character may make against every opponent in range at once, as a full action (Fan Service, p205;
	// M88). Read by module/actions/sweeps.js.
	sweepFor: { scope: "actor", merge: "set" },
	// M90 (module/actions/holds.js): Clobber deals its weapon's damage this many more times (Darting Weapon, Flashing
	// Weapon, p178); those the character takes hold of are mute while a readied garrote is in hand (Garrote Basics, p180);
	// a weapon made for grapples whatever its hands (a garrote, p305); a hold that takes the place of the hit's damage
	// (Trick Shot, p185); and a readied shotgun that may club as a heavy club (This… is my Boom Stick!, p185).
	clobberHits: { scope: "actor", merge: "sum" },
	garroteMutes: { scope: "actor", merge: "any" },
	grappleWith: { scope: "attack", merge: "any" },
	shotHold: { scope: "attack", merge: "any" },
	shotgunClub: { scope: "actor", merge: "any" },
	// M64: what a maneuver's outcome does, read with the weapons held ready as it's resolved (module/actions/maneuvers.js).
	// An opponent who beats the character's Threaten gains this much less with their next attack (CQB Mastery, p183), and
	// a failed Threaten gives the character 1 final attack on its target (CQB Supremacy, p184).
	threatenLossCut: { scope: "maneuver", merge: "max" },
	threatenLostAttack: { scope: "maneuver", merge: "any" },
	// A lost Disarm leaves the character neither flat-footed nor open to a Disarm back (Expert Disarm, p176).
	safeDisarm: { scope: "actor", merge: "any" },
	// The character may take a Standard Move away from adjacent opponents (Combat Mobility, p174; module/actions/exertion.js).
	moveAway: { scope: "actor", merge: "any" },
	// M44 (checks): how skill checks roll (module/actions/check.js rollSkillCheck, unless it says otherwise).
	// Every check the rule fits is active (Two-Faced, Keen, p69, p72), and rolls twice, keeping the better (Eye for
	// Detail, p73).
	activeMode: { scope: "check", merge: "any" },
	rollTwice: { scope: "check", merge: "any" },
	// Taking 10 or 20 allowed where the check's entry bars it ([10], [20]), the highest error range taking 20 allows (1
	// at most otherwise), taking 10 without doubling the time, taking 20 in this many times the time, and taking 20 with
	// no result cap (Tracking Basics and Mastery, Attention to Detail, False Start, p202, p209).
	mayTake: { scope: "check", merge: "set" },
	take20Error: { scope: "check", merge: "max" },
	take10NoDouble: { scope: "check", merge: "any" },
	take20Time: { scope: "check", merge: "min" },
	take20NoCap: { scope: "check", merge: "any" },
	// The character's secret checks carry the Cross-Check tag, so they may be made actively in triple the time (p202).
	secretCrossCheck: { scope: "check", merge: "any" },
	// What the check's time is multiplied by (Bookworm's ½, Charmer's 1/10, Short Con's, p35, p70, p204). Only
	// one option shortens an activity at a time (p31): an ability's own stages multiply, but two sources don't.
	timeScale: { scope: "check", merge: "bestSource" },
	// The shortest a cut time may become, in seconds, in place of 1 round (Bookworm's 300, Booby Trap's 3; p35, p40),
	// and a cut that rounds up (Assistance, p42). Read by module/rules/checks.js checkTime (module/rules/check-time.js).
	timeMin: { scope: "check", merge: "max" },
	timeRoundUp: { scope: "check", merge: "any" },
	// M103: what a check's money from its table is multiplied by, and the fewest dollars a cut leaves (Friends in Low
	// Places' 1/2, 1/4 or 1/10 of a Canvass Area's, at least $10, p74–75). Read by module/actions/dc-tables.js
	// (module/rules/dc-tables.js cutCost).
	costScale: { scope: "check", merge: "bestSource" },
	costMin: { scope: "check", merge: "max" },
	// M103: the penalty for a Remote-tagged check made without talking to its targets directly, in place of −6 (Media
	// Personality's −4, p33). Read by module/actions/check-tags.js (module/rules/check-tags.js remotePenalty).
	remotePenalty: { scope: "check", merge: "max" },
	// The stage of the Pointman's Assistance, which a teammate's check offers (p42; module/actions/check-assist.js).
	assistance: { scope: "actor", merge: "max" },
	// Added to the Challenges a Complex Task with the check needs, never below 1 (Forensic Genius' −2, p211). Read by
	// module/chat/task-card.js postTaskCard.
	taskChallenges: { scope: "check", merge: "sum" },
	// A bonus action die of these faces rolled into the check's result as it's posted (…I Know What I'm Doing's d10,
	// p83; module/actions/check-feats.js).
	freeBoost: { scope: "check", merge: "max" },
	// Action dice the character gains when an opponent activates their error (School of Hard Knocks, p83), and the value
	// the lowest die of their boosts counts as at least (Calculating's Int modifier, p80; module/actions/check-feats.js).
	errorDie: { scope: "actor", merge: "sum" },
	lowDieValue: { scope: "actor", merge: "max" },
	// The character may boost a teammate's roll with one of their own dice, once a roll (Generous, p41).
	boostOthers: { scope: "actor", merge: "any" },
	// The skills whose team checks the character's own bonus may stand in for (Interpreter, Trust Me…, p75, p83). Read
	// by module/chat/group-card.js.
	teamStandIn: { scope: "actor", merge: "set" },
	// M98 (expertise): the character's fields of expertise, each {skill, focuses: [keyFocus, professionFocus]}, which a
	// rule's `field` condition reads (Field of Expertise, p86; module/rules/expertise.js). Read into a roll's context by
	// module/actions/feat-rules.js rollerContext.
	expertField: { scope: "actor", merge: "set" },
	// The character's bonus with a skill of their field stands in for a team check's, and their directed checks with one
	// lend it to those they direct (Brain Trust, p87; module/chat/group-card.js, module/actions/directed.js).
	brainTrust: { scope: "actor", merge: "any" },
	// A Knowledge check taken as 10 (Overland Shortcut's navigation, p75). Read by rollKnowledgeCheck.
	knowledgeTake10: { scope: "knowledge", merge: "any" },
	// M44 (against): checks aimed at the character, hiding, and dispositions toward them.
	// A check aimed at the character is passive (100 Moves Ahead, p69), or takes this many times as long (Faceless'
	// ×3, p197). Read from the target's rules by module/actions/feat-rules.js againstRules, as `against` modifiers are.
	aimedPassive: { scope: "against", merge: "any" },
	aimedTime: { scope: "against", merge: "product" },
	// An Analysis Complex Task examining the character needs this many more Challenges, to 10 at most (Traceless' 2,
	// p198; module/chat/task-card.js).
	aimedChallenges: { scope: "against", merge: "max" },
	// Stealth in public gains synergy equal to the crowd's Size Rating (Mingling Basics, p197); a successful Stealth in a
	// crowd of at least this many makes the character invisible (Mingling Mastery's 500, Supremacy's 50); a successful
	// Stealth or Hide does so wherever the rule holds (Master of Camouflage, the Ghost feats' cover, p74, p197). Read by
	// module/actions/detection.js.
	crowdSynergy: { scope: "check", merge: "any" },
	crowdInvisible: { scope: "check", merge: "min" },
	hiddenInvisible: { scope: "check", merge: "any" },
	// Size categories smaller an item stashed on the character counts as (Concealed Carry, p195).
	stashSizeSteps: { scope: "check", merge: "sum" },
	// Tags the check loses: FLT (no flat-footed on a failure), DSP (no disposition modifier) (Mingling Basics and
	// Mastery, p197); HDO and VIS lose their penalties, though not what conditions rule out (Spider Basics, p198). Read
	// by module/actions/check-tags.js and module/actions/check.js.
	dropTags: { scope: "check", merge: "set" },
	// The result cap change with no shared language, in place of −20 (Silver Tongue's −5, p207; module/actions/check-tags.js).
	languageCap: { scope: "check", merge: "max" },
	// A worsening of a disposition toward the character shifts this many grades less, and lasts only until the mission
	// ends (No Hard Feelings, p69, p78). Read by module/actions/social.js and module/actions/disposition.js.
	worseningCut: { scope: "actor", merge: "max" },
	worseningUndone: { scope: "actor", merge: "any" },
	// M44 (combatB): attacks, Defense, damage, falls, healing and jumps.
	// An unactivated threat deals the weapon's dice at their highest (Cheap Shot, p68), the attack roll is made twice,
	// keeping the better (Million Dollar Skill, p82), and it costs action dice before its card posts (Fatal Attack, p69).
	threatMaxDamage: { scope: "attack", merge: "any" },
	attackTwice: { scope: "attack", merge: "any" },
	diceCost: { scope: "attack", merge: "sum" },
	// A subdual hit leaves a flat-footed target flat-footed, and subdual sneak attack damage deals more a die (Whack, p198).
	keepFlatFooted: { scope: "attack", merge: "any" },
	subdualSneakPerDie: { scope: "attack", merge: "sum" },
	// A hit raises the attacker's Initiative Count by this much (Gunplay, p85), and a final attack costs neither its
	// attack penalty nor its Initiative (Both Guns Blazing, p86).
	hitInitiative: { scope: "attack", merge: "sum" },
	noFinalPenalty: { scope: "attack", merge: "any" },
	// Stances and tricks (M62; module/actions/stance-moves.js). Each attack made raises the attacker's count by this
	// much as the round ends (Furious Stance, p179); a hit gives the attacker a dodge bonus for 1 full round,
	// {value, against: "target"|"all"} (Back Flip, Sway, p187, p189); an adjacent opponent's miss takes this off their
	// count (Dueling Mastery's −2, p180); and a melee weapon's attack keeps an unarmed stance (Dueling Mastery).
	attackInitiative: { scope: "attack", merge: "sum" },
	hitDodge: { scope: "attack", merge: "last" },
	missedInitiative: { scope: "actor", merge: "min" },
	meleeInUnarmedStance: { scope: "actor", merge: "any" },
	// The character keeps their Dex bonus to Defense while flat-footed, and is never flanked (Uncanny Dodge, p86).
	keepDex: { scope: "actor", merge: "any" },
	neverFlanked: { scope: "actor", merge: "any" },
	// A human shield's cover counts half against the character's attacks (Safe Attack, p71).
	halveShieldCover: { scope: "actor", merge: "any" },
	// Half of each hit's lethal damage past DR becomes subdual (Juggernaut, p68); a critical injury's stun nauseates
	// instead, and 0 wounds doesn't knock the character out (Must Complete the Mission, p69). Read by module/rules/hits.js.
	lethalToSubdual: { scope: "actor", merge: "any" },
	stunNauseates: { scope: "actor", merge: "any" },
	consciousAtZero: { scope: "actor", merge: "any" },
	// M73: Guts (p176): the Table of Ouch's die (module/rules/hits.js), and under revolving door a return 2d10 rounds into
	// the next dramatic scene (module/actions/endurance.js).
	ouchDie: { scope: "actor", merge: "min" },
	gutsReturn: { scope: "actor", merge: "any" },
	// Fatigued's numbers don't count, though it still bars running (Guts, p176; module/rules/agent.js).
	shrugFatigue: { scope: "actor", merge: "any" },
	// A check or attack that ignores fatigue, attribute damage and stress (Hard-Wired, Tunnel Vision, p39, p82): it
	// takes the score's steadyMod and leaves the shaken numerals out (module/rules/endurance.js).
	steadyCheck: { scope: "check", merge: "any" },
	steadyAttack: { scope: "attack", merge: "any" },
	// Losing wounds to an attack, a fall or an explosion gives an action die, within the rule's uses (Adrenaline Junkie,
	// p83; module/actions/hurt-rules.js).
	adrenalineDie: { scope: "actor", merge: "any" },
	// Boosting Defense with a die adds its roll to the Initiative Count (Watchful, p85).
	watchful: { scope: "actor", merge: "any" },
	// A firearm won with a Disarm comes into the winner's hands (Gun-Fu, p85).
	gunFu: { scope: "actor", merge: "any" },
	// Points off each die of falling and collision damage, to no less than 1 a die (Fall Guy, Spider Mastery, p83, p198).
	fallingCut: { scope: "actor", merge: "sum" },
	collisionCut: { scope: "actor", merge: "sum" },
	// Natural healing's rate multiplied (Quick Healer's ×2, p177; module/rules/healing.js passTime).
	healingRate: { scope: "actor", merge: "product" },
	// Jumps carry this many percent farther, and with no limit from height (Wuxia, p80).
	jumpBonus: { scope: "actor", merge: "sum" },
	jumpUnbounded: { scope: "actor", merge: "any" },
	// M70: climbing, footing and the outdoors.
	// Running jumps carry this many percent farther, rounded up (Dash's 25, p194; module/rules/athletics.js jumpDistance).
	runningJumpBonus: { scope: "actor", merge: "sum" },
	// While climbing: attackers gain no +2 (Spider Basics, p198; module/rules/conditions.js withClimbingFeats); damage
	// calls for no Climb check again (Spider Supremacy; module/actions/footing.js); and the climber goes up and down at
	// these multiples of Speed (Spider Mastery's ½ and 1, Supremacy's 1 and 2; module/rules/athletics.js climbFeet).
	climbUnhindered: { scope: "actor", merge: "any" },
	climbSteady: { scope: "actor", merge: "any" },
	climbUp: { scope: "actor", merge: "max" },
	climbDown: { scope: "actor", merge: "max" },
	// A fall may be caught along a surface up to this DC, past the usual 29 (Spider Mastery's 40, p198;
	// module/rules/falling.js fallCatch).
	catchFallUpTo: { scope: "actor", merge: "max" },
	// Feet taken off every fall's distance (Equilibrium Basics' 20, p196; module/actions/falling.js).
	fallShorter: { scope: "actor", merge: "sum" },
	// A Tumble goes the full Speed (Equilibrium Mastery, p196; module/rules/athletics.js tumbleOutcome).
	tumbleFull: { scope: "actor", merge: "any" },
	// Opponents don't stop the character's movement (Equilibrium Supremacy, p196; module/actions/exertion.js).
	passOpponents: { scope: "actor", merge: "any" },
	// A Standard Move taken under Total Defense reaches this many times the Speed (Combat Mobility's 2, p174;
	// module/rules/movement.js movementAction).
	totalDefenseMove: { scope: "actor", merge: "max" },
	// The terrains the character's Terrain feats cover (p208–209), and the Speed they add moving through one of them
	// (Silent Rush's 10, p46; module/actions/exertion.js).
	terrainCovers: { scope: "actor", merge: "set" },
	terrainSpeed: { scope: "actor", merge: "sum" },
	// Terrains whose overland travel counts the Speed 10 ft. higher (the Terrain feats, p208–209), and travel a grade
	// less rugged (Overland Shortcut, p75; module/rules/athletics.js overlandTravel).
	overlandTerrains: { scope: "actor", merge: "set" },
	overlandEase: { scope: "actor", merge: "any" },
	// Added to the insight bonus from each Terrain feat (Woodcraft's 1, p46; raiseTreeInsight).
	terrainInsight: { scope: "actor", merge: "sum" },
	// Extra rounds of held breath before the saves start (Aquatic Training's Athletics ranks, p208; module/rules/areas.js
	// breathSaveDc).
	breathRounds: { scope: "actor", merge: "sum" },
	// Added to the check's DC, now or as the GC sets it on the card (Equilibrium Mastery's and Spider Supremacy's −5,
	// p196, p198; module/actions/check.js).
	checkDc: { scope: "check", merge: "sum" },
	// M44 (building): skill points, class skills, Subplots and feats lent to the team.
	// Skill points any Career Level may spend, 1 rank a point even cross-class (Training, Evolved Mind, Hyperconscious,
	// p203, p80; module/rules/skills.js spendSkillPoints).
	bonusSkillPoints: { scope: "actor", merge: "sum" },
	// M72: skill points for one skill, the rule's `skill` (Field of Expertise's key skill, Plausible Deniability's
	// Bureaucracy, p76, p86). Read from the rules by module/rules/skills.js earmarkedSkillPoints, one entry a rule.
	skillPointsFor: { scope: "actor", merge: "sum" },
	// Ranks up to which every rank costs 1 point, even cross-class (Well-Rounded's 3, p203; module/rules/skills.js).
	cheapRanks: { scope: "actor", merge: "max" },
	// Pairs of skills where a rank bought in one gives one in the other (Talented, p203; module/rules/skills.js
	// pairedRanks).
	pairedSkills: { scope: "actor", merge: "set" },
	// The latest level's skill points may wait to be spent before a check (I Can Swim, p202; module/actions/skill-bank.js).
	bankSkillPoints: { scope: "actor", merge: "any" },
	// Every skill is a class skill for the levels of the ability's class from this class level on (Evolved Mind, p80).
	// Read from the rules by module/rules/agent.js, which takes the class from the rule's ref.
	allClassSkills: { scope: "actor", merge: "max" },
	// Skills each level must raise to their maximum before spending points on others (Unlocked Potential, p203).
	maxFirst: { scope: "actor", merge: "set" },
	// The character must always have a Subplot in play (Trouble Magnet, p193; module/data-models/agent.js).
	subplotRequired: { scope: "actor", merge: "any" },
	// Feats, by name, the character and every teammate in the fight hold as temporary feats until it ends (Fire Team's
	// Autofire Basics, and Autofire Mastery from Level 8, p73; module/actions/lent-feats.js).
	combatFeats: { scope: "actor", merge: "set" },
	// NPCs in the character's field start some grades friendlier toward them: entries of {skill, ranks, matchFocus?, focus?,
	// steps?} (Professional Recognition, Hacker Culture, Professional Courtesy, p33, p39, p44, p87; module/rules/disposition.js
	// friendlyStartSteps).
	friendlyStart: { scope: "actor", merge: "set" },
	// M44 (vehicles): vehicles, mounts and chases (module/actions/vehicle-feats.js, module/rules/vehicle-feats.js).
	// In a chase, tight Maneuvering Room counts as close and close as open for the character's Crisis DC and top MPH
	// bonus (Dash, Lane Dancer, Mount Up, Wave Runner, Wind Rider, p194–195; module/actions/conflict.js).
	roomEase: { scope: "actor", merge: "any" },
	// Changes to a table's picked rows (module/rules/dc-tables.js readTable's RowChange): [{table, group, row, as,
	// scale, dcMod, modifier, error, observerModifier}], a row read as another (Lane Dancer's tight as close), its
	// values scaled (Mingling Mastery's halved moving penalties) or added to (Get Radical!'s stunts, Ghost Mastery's −4
	// for a distracted observer), in a Chapter 2 table or a detection table (p194, p197). Read by
	// module/actions/dc-tables.js and module/actions/detection.js.
	tableRows: { scope: "check", merge: "set" },
	// What the character's feats do to a vehicle they operate (Demolition Derby's Damage save and collision damage a
	// die, Get Radical!'s halved falling damage, p194) or are aboard (Duct Tape and Bubblegum's, the best one only).
	// Read by module/actions/damage.js through module/actions/vehicle-feats.js crewEffects.
	drivenSave: { scope: "actor", merge: "sum" },
	aboardSave: { scope: "actor", merge: "max" },
	drivenCollisionCut: { scope: "actor", merge: "sum" },
	drivenFallingHalf: { scope: "actor", merge: "any" },
	// Wounds at 0 or below don't knock the character out, and only −Con kills them (Death Ride, p194; module/rules/hits.js).
	rideOn: { scope: "actor", merge: "any" },
	// No penalty with attacks and Maneuver checks through a drone, and Regroup while operating one (Simulator Jockey,
	// p195; module/actions/combat-actions.js regroupCombatant).
	droneControl: { scope: "actor", merge: "any" },
	// M76 (drivers): module/rules/drivers.js and module/actions/drivers.js.
	// Vehicle Familiarity's bonus (its numeral): a vehicle or mount the character picked as familiar this mission gains
	// it to Defense and Damage saves (p53).
	familiarBonus: { scope: "actor", merge: "max" },
	// The vehicle categories Rough Riding counts as off-road under the character, on Table 4.76 (p46, p53).
	roughRiding: { scope: "actor", merge: "set" },
	// A mount the character rides takes their Defense when it's higher (Mount Up, p194).
	mountRiderDefense: { scope: "actor", merge: "any" },
	// Added to Constitution for how long the character holds their breath (Wave Runner, p195; module/actions/hazards.js).
	breathCon: { scope: "actor", merge: "sum" },
	// As a chase's Prey, winning the round by this much ends it in the Prey's favor (The Great Escape, p41).
	preyEscape: { scope: "actor", merge: "min" },
	// M44 (gear): the character's own gear (module/rules/gear-feats.js), and what M41's Request and pick code reads.
	// Signal Rating +2 on the character's Possessions and mission gear, and an Electronic item's range increment this many
	// percent longer (Electronic Warrior, p199; module/actions/electronics.js pickUpSignal and jammers).
	signalBoost: { scope: "actor", merge: "sum" },
	electronicRange: { scope: "actor", merge: "sum" },
	// A Possession's Damage save bonus (Mother Hen's +4, p199; module/actions/gadgets.js saveUnits).
	possessionSave: { scope: "actor", merge: "sum" },
	// M92 (module/actions/own-gear.js): a Possession the character touches may pass them half the damage it takes
	// (Mother Hen, p199), and a Possession away from them more than 24 hours loses Clean and Polished's benefit until
	// it's cleaned (p199), so the item's record of when it went is kept.
	shieldPossessions: { scope: "actor", merge: "any" },
	polishedPossessions: { scope: "actor", merge: "any" },
	// A security device the character sets up gains Power Rating, and a trap of theirs deals more a die (Trap Master,
	// p200; module/actions/covert-gear.js).
	devicePower: { scope: "actor", merge: "sum" },
	trapPerDie: { scope: "actor", merge: "sum" },
	// A code the character cracks counts its Power Rating this much lower for Table 2.16's time (Cryptographer, p210),
	// and the computer they code with is the Int modifier's Power Rating without one, or 1 higher (Living Cipher, p211;
	// module/actions/codes.js).
	codePowerCut: { scope: "actor", merge: "sum" },
	cipherPower: { scope: "actor", merge: "max" },
	// M93: a code the character writes counts its Power Rating this much lower, so a critical success reaches that many
	// Challenges past the computer (Cryptographer, p210; module/rules/workbench.js codeWriteLimit).
	codeWriteCut: { scope: "actor", merge: "sum" },
	// A gadget Housing holds this many more Mechanisms (Micro-Miniaturized, p199; module/actions/gadgets.js gadgetOf).
	extraMechanisms: { scope: "actor", merge: "sum" },
	// M93: each Mechanism counts this many Size categories smaller, for a miniature's fit and Recoil (Micro-Miniaturized,
	// p199; module/rules/workbench.js miniatureOversize).
	mechanismSizeCut: { scope: "actor", merge: "max" },
	// M93: Assembly takes half the time (Edison, p78; module/actions/workbench.js).
	assemblyHalfTime: { scope: "actor", merge: "any" },
	// A dossier the character holds takes more off a cover identity's Power Rating (Permanent Record, p76;
	// module/actions/covert-gear.js lookInto).
	dossierPower: { scope: "actor", merge: "sum" },
	coverCut: { scope: "actor", merge: "max" },
	// Read by M41's Request check (module/actions/gear.js requestCheck), with the category in the context
	// (`gearCategory`): a bonus (Priority Request's class level, p68, p72; Local Hero's, p209); the action dice spent also rolled into the
	// result (Halls of Power, p78); Caliber V gear open to Requests (Total Control, p211); the Power Rating of codes and
	// software requested counted this much lower for the DC (Master Key, p38; Cryptographer's 2 for codes, p210).
	categoryRequestBonus: { scope: "request", merge: "sum" },
	requestDiceRolled: { scope: "request", merge: "any" },
	caliberVRequests: { scope: "request", merge: "any" },
	// Request checks treat the mission's Caliber as this much higher, still at most IV (Procure, p40).
	requestCaliberUp: { scope: "request", merge: "max" },
	codeRequestCut: { scope: "request", merge: "sum" },
	// Software's Power Rating counts this much lower for a Request's DC: Master Key's alone, not Cryptographer's (p38; M93).
	softwareRequestCut: { scope: "request", merge: "sum" },
	// Read by M41's gear picks (module/rules/gear.js deriveLoadout): an extra pick each Intel Phase in each category letter
	// named (Extra Gear, p199); extra Possessions held to ⅓ of the career level in Caliber (Favored Gear, p199); picks
	// chosen as if the Caliber were 1 higher ([{category, picks}], "" for any category: Heavily Armed, Gear Prep, Cutting
	// Edge, Custom Ride, p39, p52, p74, p80), which at Caliber V give extra upgrades equal to the starting action dice
	// instead; Reserve Common Items added (Utility Belt, p77); the team may raise the mission's Caliber by 1 for 2 dice a
	// session (Total Control, p211; the GC's to apply, so pickFeatures only reports it).
	extraPicks: { scope: "picks", merge: "set" },
	favoredGear: { scope: "picks", merge: "sum" },
	caliberUpPicks: { scope: "picks", merge: "set" },
	extraReserveItems: { scope: "picks", merge: "sum" },
	teamCaliberRise: { scope: "picks", merge: "any" },
	// M71: gear the character requests (module/rules/requested-gear.js), read as each item reaches them
	// (module/actions/gear-arrivals.js), with the item in the context (`weapon`, `gearKind`). The reloads its stockpile
	// comes with, multiplied (Guided Weapon Basics, Rock and Roll!, Style Over Caliber, p183–185), and the quantity
	// (Bug Basics' doubled bugs, p210); more of it (Grenade Basics' extra grenade, p183); more doses of a poison (Poison
	// Basics, p211); a higher Power Rating, 10 at most (Superior Documentation's cover identity, p211).
	requestShotScale: { scope: "requested", merge: "max" },
	requestQuantityScale: { scope: "requested", merge: "max" },
	requestExtra: { scope: "requested", merge: "sum" },
	requestDoses: { scope: "requested", merge: "sum" },
	requestPower: { scope: "requested", merge: "sum" },
	// A Possession of one kind ({kind}: "bug", "injector", "coverIdentity"), its Caliber ⅓ the career level at most (Bug
	// Basics, Poison Basics, Superior Documentation, p210–211; module/rules/gear.js deriveLoadout).
	kindPossession: { scope: "picks", merge: "set" },
	// A bug the character plants has its range increment multiplied (Bug Basics' ×2, p210; module/rules/gear-feats.js signalOf).
	bugRangeScale: { scope: "actor", merge: "product" },
	// A Request check's gear arrives in half the delivery time, rounded up (Procure, p40).
	requestDeliveryHalf: { scope: "request", merge: "any" },
	// Read by a Gear check alone (module/actions/gear.js gearCheck), beside the "fieldGear" scope: a bonus (Personal
	// Stash's Gear feats at home, p199), and a check that spends no Reserve Common Item (Personal Stash, once a session).
	gearCheckBonus: { scope: "gearCheck", merge: "sum" },
	gearCheckFree: { scope: "gearCheck", merge: "any" },
	// A Common Item gained with no Gear check rolled and no Reserve item spent, as a full action (Improvisation, p40, p44;
	// M106).
	gearCheckSure: { scope: "gearCheck", merge: "any" },
	// A Joint Action led with any number of teammates and no Tactics check, the leader's choice as they lead one
	// (Tactical Commander, p72; module/actions/combat-actions.js jointAction; M106).
	jointCommand: { scope: "jointAction", merge: "any" },
	// A Stand Off with no action die, while its `when` holds (Showdown's covered weapon, p52; module/actions/stand-off.js;
	// M106).
	freeStandOff: { scope: "standOff", merge: "any" },
	// A check made as a free action, whatever its time (Quick Change, p36; module/rules/check-time.js freeCheckTime; M106).
	checkTimeFree: { scope: "check", merge: "any" },
	// A failed check or save beats its DC by 1 instead, from the card (Cheat Death, p83; module/actions/sure-success.js;
	// M106).
	cheatDeath: { scope: "card", merge: "any" },
	// M107: attributes a skill check may use in place of its key attribute, offered in the check dialog's choice and its
	// use spent only when one is picked (All According to Plan, p81; module/rules/team-marks.js attributeChoices).
	keyAttribute: { scope: "keyAttribute", merge: "set" },
	// The Challenges a Complex Task's card may cut from what's left, once a task, as a full action (The Notebook, p35;
	// module/chat/task-card.js).
	notebookCut: { scope: "complexTask", merge: "max" },
	// M108: a check that succeeds with no roll, its result the DC, when the DC is at most these class levels + 20 (Master
	// Cracker p38, Master Tracker p46, That's Impossible! p54, Insane Stunt p83; module/rules/sure-success.js). The same
	// rules' uses pay for their class-ability Strategies (module/rules/conflict-strategies.js `uses`).
	skipCheck: { scope: "check", merge: "max" },
	// The Advantages more a chase's Prey wins with "That's Impossible!" through The Getaway, whose use it spends (p85).
	getawayAdvantages: { scope: "strategy", merge: "max" },
	// A successful check that would see through the holder's disguise or cover re-rolled, from its card, for 1 action die
	// (Convincing, p36; module/actions/sure-success.js).
	convincing: { scope: "card", merge: "any" },
	// A critical hit's effects held off the vehicle the holder drives until the next scene, from the vehicle damage card
	// (Baby It, p193; module/actions/vehicle-damage.js).
	babyIt: { scope: "card", merge: "any" },
	// A critical success that costs fewer dice to activate, offered on the card and its use spent only when it's taken
	// (Shill, p70; module/actions/check.js threatCutField; M106).
	threatCutOnUse: { scope: "card", merge: "sum" },
	// Read by the search for an improvised weapon (module/actions/readiness.js findImprovised): a bonus with its Gear
	// check (Improvised Weapon Basics' +3, p181); the character picks any type, found in an adjacent square; a search that
	// costs no action die (Improvised Weapon Mastery, once a combat, p181).
	improvisedBonus: { scope: "improvised", merge: "sum" },
	improvisedAnyType: { scope: "improvised", merge: "any" },
	improvisedFree: { scope: "improvised", merge: "any" },
	// Items a critical failure can't destroy ({name}: Signature Gear's pick, p199; module/actions/repair.js).
	unbreakable: { scope: "actor", merge: "set" },
	// Read by M41's mission's end and Wealth code: +1 Reputation or $50,000 Net Worth a mission (Career Agent, p210;
	// module/actions/mission.js missionTotals); cash in the Intel Phase for up to this many action dice, $500 × their
	// total, and the same to each teammate (War Chest, p79; an action's `warChest`, module/actions/gear-feats.js); a cover
	// identity serves as legal immunity of its Power Rating (Circumstantial Evidence, p77; module/actions/resources.js);
	// exposure penalties halved, rounded up (Shadow Cabinet, p77; module/actions/mission.js chargeExposure).
	missionReward: { scope: "actor", merge: "sum" },
	warChest: { scope: "actor", merge: "max" },
	warChestTeam: { scope: "actor", merge: "any" },
	coverImmunity: { scope: "actor", merge: "any" },
	exposureHalf: { scope: "actor", merge: "any" },
	// Every teammate starts each mission with this many more action dice, 3 at most from every Pointman together
	// (Improved Fortune, p43), added as each session starts, of the die the Pointman's career level sets; another size
	// than the teammate's pool is held apart (module/actions/action-dice.js startSession, module/rules/bonus-dice.js).
	teamStartingDice: { scope: "actor", merge: "sum" },
	// M94: as each combat begins, this much temporary vitality for the holder and each teammate who can see or hear
	// them (Blood of Heroes, p84; module/actions/teamwork.js grantTemporaryVitality).
	combatTempVitality: { scope: "actor", merge: "max" },
	// M44 (wiring): spend this many action dice to succeed outright with a Request check or a Gear check (Technophile, p77;
	// module/actions/gear.js requestCheck and gearCheck). Both read the "fieldGear" scope, a Request with its category in
	// the context; a Gear check names none, so a `gearCategory` condition limits only Requests.
	gearAutoSuccess: { scope: "fieldGear", merge: "max" },
	// M65: hits, threats and drops (module/actions/hit-triggers.js, module/rules/hit-triggers.js).
	// The character counts as armed for Intimidate checks, which a Coercion demand that needs a weapon asks (Stone Cold,
	// Martial Arts, a Berserker Mastery rage; p186, p188, p207, Table 2.31).
	armedIntimidate: { scope: "actor", merge: "any" },
	// Each opponent the character's attacks drop gives +1 with Intimidate for the combat, up to this (Stone Cold's +4, p207).
	dropIntimidate: { scope: "actor", merge: "max" },
	// The final attacks the character's Overrun gives the team, in all (the Scout's class level, p46).
	overrunAttacks: { scope: "actor", merge: "max" },
	// After an opponent's hit, the next attack on them may deal the same damage with an unarmed strike or a handgun
	// (Gun-Fu from Level 7, p86).
	vengeance: { scope: "actor", merge: "any" },
	// A ranged hit gives teammates this much with ranged attacks on the target for 1 full round, once a round per
	// opponent (Autofire Mastery's +2, p182).
	teamMark: { scope: "attack", merge: "max" },
	// The attack gives +4 morale with Intimidate checks against the target for 1 minute (Backhand, p68). The subdual it
	// deals is a damageTypes rule in the same box.
	backhand: { scope: "attack", merge: "any" },
	// A Cheap Shot's penalties double (Submission Basics with an unarmed attack, p190), take Crippling Strike's −1 or
	// −5 ft. more against a vulnerable opponent (p196), and may land on someone who has suffered one this scene, with a
	// different penalty (Submission Supremacy, p190).
	cheapShotDouble: { scope: "attack", merge: "any" },
	cheapShotCrippling: { scope: "attack", merge: "any" },
	cheapShotRepeat: { scope: "attack", merge: "any" },
	// A won Taunt bars the target's action dice and costs them the Cha modifier with Initiative and skill checks, 1 round
	// per Style feat (Undermine, p207): the value is the rounds, "@featCount.style". Read with the maneuver's outcome
	// (module/actions/maneuvers.js).
	tauntUndermine: { scope: "maneuver", merge: "max" },
	// M67: weapons in hand (module/actions/readiness.js, module/actions/attack/roll.js). Read with the weapon in the
	// context. The weapon counts as readied wherever it's carried, so attacking with it draws nothing (Knife Basics'
	// knives, Steel Rain's hurled weapons without a blast increment, p181, p184).
	alwaysReady: { scope: "attack", merge: "any" },
	// The weapon may lay down Cover Fire and Suppressive Fire though it's no firearm (Steel Rain, p184), and Strafe
	// without Full Auto mode (Trick Shot's non-grenade hurled weapons, p185), the Strafe using this many shots in all
	// however many squares it crosses (Trick Shot's 1).
	layDownFire: { scope: "attack", merge: "any" },
	strafeMode: { scope: "attack", merge: "any" },
	strafeShots: { scope: "attack", merge: "min" },
	// The imprecise quality doesn't apply (Flamethrower Basics, p183).
	ignoreImprecise: { scope: "attack", merge: "any" },
	// Each Aim may Brace too, as a free action (Marksmanship Basics, p184; module/actions/combat-actions.js aimCombatant).
	aimBraces: { scope: "actor", merge: "any" },
	// M68: luck, die costs and taking 10 (module/actions/check.js, module/actions/attack/roll.js, module/rules/check-card.js).
	// An attack's error costs this many dice more to activate (Clean and Polished with a Possession, p199), and its
	// critical miss rows that hit someone other than the target this many more (Counter-Terrorist's Safe Attack, p71).
	missCost: { scope: "attack", merge: "sum" },
	strayCost: { scope: "attack", merge: "sum" },
	// An error on the roll may be activated though the result succeeds, as a critical failure or miss (All or Nothing,
	// p191): the check's key and the attack's.
	anyError: { scope: "check", merge: "any" },
	anyAttackError: { scope: "attack", merge: "any" },
	// Each boost raises the check's result cap by this much, to 60 at most (Well-Rounded, p203).
	boostCap: { scope: "check", merge: "max" },
	// The highest error range taking 10 allows, past the usual 1 (Well-Funded's any, p200).
	take10Error: { scope: "check", merge: "max" },
	// A Request check may be taken as 10 (Office Gossip, p211). Read by module/actions/gear.js requestCheck.
	requestTake10: { scope: "request", merge: "any" },
	// Knowledge checks are active, so action dice boost them (Photographic Memory, Card Shark about gambling, p202–203),
	// and may be taken as 10 in 1 round or 20 in 1 minute (Photographic Memory). Read by rollKnowledgeCheck.
	knowledgeActive: { scope: "knowledge", merge: "any" },
	knowledgeTake: { scope: "knowledge", merge: "any" },
	// A save that may be taken as 10 (Evasion's Reflex saves from Level 19, p39), and one that's an automatic natural 20
	// (One in a Million's Fortitude save, p52). Read by module/actions/save.js rollSave.
	saveTake10: { scope: "save", merge: "any" },
	saveNatural20: { scope: "save", merge: "any" },
	// A check its card may re-roll, once: {dice, failedOnly} (Perfect Skill Mastery's failures, p202; Meticulous' key
	// skill, even an error, for 1 die, p87). Its own scope, so no roll gathers it: the card offers it, and its uses are
	// spent when it's taken (module/actions/rerolls.js).
	reroll: { scope: "reroll", merge: "set" },
	// The character's Black Cat makes its targets' threats cost this many dice more (Tough Luck, p193;
	// module/actions/black-cat.js).
	curseThreatCost: { scope: "actor", merge: "sum" },
	// M69: style moves, third pass (module/rules/style-moves.js, module/actions/style-moves.js).
	// The target's dodge bonus counts twice against the attack (Turning Punch, p187; module/actions/attack/defense.js).
	doubleDodge: { scope: "attack", merge: "any" },
	// DR against an opponent sharing the character's square (Closed Stance's 2, p186), or beside it (Sticky Fingers' 5
	// under Total Defense, p189), applied as the damage card is (closeDr).
	sharedSquareDr: { scope: "actor", merge: "max" },
	adjacentDr: { scope: "actor", merge: "max" },
	// Characters of a lower career level can't flank the character (Whirling Stance, p181; attack/situation.js).
	levelFlankGuard: { scope: "actor", merge: "any" },
	// A 5-ft. move before each cleave attack, within the character's Speed for the round (Cleave Supremacy, p179): read
	// by a reaction marked `cleave`.
	cleaveStep: { scope: "actor", merge: "any" },
	// M74: final attacks and special strikes (module/rules/strikes.js, module/actions/strikes.js).
	// A melee attack may reach this many feet beyond the attacker's Reach, and a miss then leaves them flat-footed
	// (Dueling Basics' 5, once a round, p180).
	reachStretch: { scope: "attack", merge: "max" },
	// Surge of Speed's extra action also gives a teammate a free non-attack half action, and may be a final attack
	// (Tempo from Levels 5 and 9, p83).
	surgeTeammate: { scope: "actor", merge: "any" },
	surgeFinal: { scope: "actor", merge: "any" },
	// The penalty for a Hands-On check made with 1 hand, in place of −4 (Two-Weapon Basics' −2, p178;
	// module/actions/check-tags.js).
	handsOnPenalty: { scope: "actor", merge: "max" },
	// M75: sight, hearing and the senses (module/rules/senses.js, module/actions/senses.js).
	// Sense penalties that fall to half (module/rules/senses.js HALVED_SENSES): the light's visual range penalty at dawn,
	// dusk and night (Night Training, p209), smoke's (Firefighter Training, p208), and the visual range penalty of a
	// Notice check (Wind Rider, p195). Read by module/actions/map-reading.js senseModifier.
	senseHalved: { scope: "actor", merge: "set" },
	// The character is never blinded against a target this many feet away or nearer, unless deafened (Night Training's
	// 10, p209). Read by module/actions/attack/defense.js.
	closeSight: { scope: "actor", merge: "max" },
	// Damage types whose stress the character takes at half (Firefighter Training's fire, p208). Read by
	// module/actions/damage.js.
	halfStressFrom: { scope: "actor", merge: "set" },
	// Exposures whose damage, and so whose Fortitude saves, come half as often (Firefighter Training's heat, p208; M115).
	// Read by module/actions/environment.js.
	exposureHalfOften: { scope: "actor", merge: "set" },
	// Opponents in the character's line of sight move at half Speed (Containment Supremacy, p176) and raise their
	// Initiative Counts by only half (Horde Supremacy, p176): with a 2-to-1 advantage, as the rule's `when` says. Read
	// by module/actions/senses.js.
	slowInSight: { scope: "actor", merge: "any" },
	halfRiseInSight: { scope: "actor", merge: "any" },
	// M77: dispositions, threats and favors (module/rules/standing.js, module/actions/standing.js).
	// A character holding the feats an entry names starts this many grades worse toward the holder: entries of {tree,
	// feats, steps} (the Marks' 2 grades for 2 or more feats of their tree, p192). Read by module/data-models/npc.js.
	hostileStart: { scope: "actor", merge: "set" },
	// A Threaten may humiliate an opponent the character hasn't hurt (Glint of Madness, p205). Read by
	// module/actions/maneuvers.js.
	threatenUnhurt: { scope: "actor", merge: "any" },
	// Another skill's bonus stands in for the check's own, when ticked (Hostile Negotiator's Intimidate, p72). Read by
	// module/actions/check.js.
	skillBonusFrom: { scope: "check", merge: "set" },
	// A Bribe's honorable target is bribed without the penalty (Favor for a Favor, p33, p36). Read by
	// module/actions/check.js.
	favorBribe: { scope: "check", merge: "any" },
	// Winning a seduction Conflict deals the loser temporary Wisdom damage, never below 6 (Silver Tongue, p207). Read by
	// module/actions/conflict/changes.js.
	seductionToll: { scope: "actor", merge: "max" },
	// A bonus the character gives a teammate's check (Follow My Lead, p36; Cleaning Crew, p69): the rule's `team`
	// says which check, the bonus type and how near. Read from the rules by module/actions/check-assist.js.
	teamCheck: { scope: "actor", merge: "max" },
	// M78: hiding things and finding them (module/rules/hiding.js, module/actions/hiding.js).
	// A Stash Item (Person) check's object, of 1 lb. or less, escapes a search that doesn't threaten (Stash It, p41), or
	// is hidden on the character the check is aimed at, the same way (Wired for Sound, p50). Read by
	// module/actions/stash.js.
	stashUnfound: { scope: "check", merge: "any" },
	stashOnOther: { scope: "check", merge: "any" },
	// The armor types the wearer's rules make 4 harder to spot (Armor Basics' partial armor, Armor Supremacy's every
	// type, p174). Read by module/actions/field-gear.js.
	armorSpotDc: { scope: "actor", merge: "set" },
	// Added to the Reflex save DC against the explosives the character places (Explosive Basics' 2, p176). Read by
	// module/actions/explosives.js.
	placedSaveDc: { scope: "actor", merge: "sum" },
	// How much lower a code's Power Rating counts for skill check DCs alone, not its time (Master Key, p38). Read by
	// module/actions/electronics.js.
	codeDcCut: { scope: "actor", merge: "sum" },
	// The character may follow a Traceless quarry and reads whether it was hurt and its conditions from a successful
	// Tracking check (Tracking Basics, p209); the character's trail bars any other tracker once Traceless takes its DC to
	// 20 (p198); and proof the character is alive turns up only on a threat or critical success (Zeroed, p198). Read
	// by module/actions/hiding.js.
	readsTrail: { scope: "actor", merge: "any" },
	tracelessTrail: { scope: "actor", merge: "any" },
	zeroed: { scope: "actor", merge: "any" },
	// M80: guarding others, Defense and cover (module/rules/guarding.js, module/actions/guarding.js).
	// The character's cargo within 15 ft. takes their Initiative Count and Reflex save when lower, and from Level 9
	// their Defense (Protect the Package, p85). Read by module/actions/guarding.js.
	cargoGuard: { scope: "actor", merge: "any" },
	cargoDefense: { scope: "actor", merge: "any" },
	// Take the Hit's stage (p85): 1 answers melee and unarmed hits on an adjacent character, 2 ranged ones too; and
	// an attack on the cargo answered with a Stand Off that costs no action die (You Better Think Again, p85). Read
	// by module/actions/guarding.js.
	takeHit: { scope: "actor", merge: "max" },
	thinkAgain: { scope: "actor", merge: "any" },
	// DR against attacks with weapons of some proficiencies: {proficiencies, dr} (Foibles, p51). Read by
	// module/chat/damage-card.js.
	weaponDr: { scope: "actor", merge: "set" },
	// No Coup de Grace on the character unless they're helpless, whatever a trick allows (Armor Mastery, p174). Read by
	// module/actions/attack/roll.js.
	coupNeedsHelpless: { scope: "actor", merge: "any" },
	// Damage resistance against Charisma damage ("Not the Face!", p206). Read by module/actions/attribute-damage.js.
	chaDamageDr: { scope: "actor", merge: "max" },
	// M83: sneak attacks, stances and close-quarters reactions (module/rules/close-combat.js, module/actions/close-combat.js).
	// A lethal attack converted to subdual keeps its sneak attack dice, as subdual (Bludgeon, p195), and sneak attack
	// reaches this many range increments past CQB Range (Ranged Sneak Attack, p82). Read by module/actions/attack/damage.js
	// and module/actions/attack/roll.js.
	convertSneak: { scope: "attack", merge: "any" },
	sneakIncrements: { scope: "attack", merge: "max" },
	// An opponent in the character's square takes no bonus 5-ft. step (Closed Stance, p186), and Stand Up is a free
	// action, not a move (Rolling Basics, p189). Read by module/actions/exertion.js.
	pinStep: { scope: "actor", merge: "any" },
	standUpFree: { scope: "actor", merge: "any" },
	// A hit stops at 0 vitality for the character or an adjacent teammate, or at 0 wounds for the character, within the
	// rule's uses (Lifeline, p35). Read by module/actions/close-combat.js.
	lifeline: { scope: "actor", merge: "any" },
	// Hidden is invisible on the check, unless the invisibility was broken in the last minute (Master of Camouflage,
	// p75). Read by module/actions/detection.js.
	camouflageInvisible: { scope: "check", merge: "any" },
	// M84: fixing, building and taking things apart (module/rules/workshop.js, module/actions/workshop.js).
	// A failed Mechanics, Electronics or Security check that may be retried succeeds after a whack when its DC is no
	// higher than these class levels + 20 (Manual Adjustment, p52–53). Never a box in the roll's dialog: the roll reads
	// the rules with a use left (module/rules/workshop.js whackLevels), and the card's button spends the use.
	manualAdjustment: { scope: "actor", merge: "sum" },
	// The weapon proficiencies whose Build, Modify and Repair checks are 10 easier, never under DC 5 (Weapon Focus,
	// p178). Read by module/actions/workshop.js weaponFocusDc.
	weaponWorkFocus: { scope: "actor", merge: "set" },
	// What the Complexity a check's time is read at on Table 2.8 moves by (Breakdown's −10 on Disable, p78). Read by
	// module/actions/check.js.
	timeComplexity: { scope: "check", merge: "sum" },
	// A failed unopposed check taking longer than 1 round may be stopped and begun again (False Start, p202). Read by
	// module/actions/check.js and module/actions/workshop.js.
	falseStart: { scope: "check", merge: "any" },
	// M85: action dice that come and go (module/rules/bonus-dice.js, module/actions/bonus-dice.js).
	// As a fight starts, one of the dice it gives may go to a teammate in it (Hot-Blooded, p73).
	passStartDie: { scope: "actor", merge: "any" },
	// An opponent's successful Investigation or Sense Motive check aimed at the character gives a d4 for the scene
	// (Bait and Switch, p70). The card's button claims it.
	baitAndSwitch: { scope: "actor", merge: "any" },
	// M104: such a check also baits that opponent for the scene, whose attacks and checks against the character then take
	// −2 (Bait and Switch from Level 9, p70). The GC's client keeps who (module/actions/class-options.js), and the
	// ability's `baited` and `attackerBaited` rules apply the −2.
	baitPenalty: { scope: "actor", merge: "any" },
	// An error an opponent activated with dice lets the roller trade 1 of their dice for 1 of the opponent's (Fortune's
	// Fool, p191). The card's button makes the trade.
	fortunesFool: { scope: "actor", merge: "any" },
	// M86: covers, identities and looking harmless (module/rules/identities.js, module/actions/identities.js).
	// How many alternate identities Flawless Identity gives: the starting action dice (p211).
	personaLimit: { scope: "actor", merge: "max" },
	// Usual Suspects' linked identities are held as with Flawless Identity, from Level 7 (p76).
	sharedFlawless: { scope: "actor", merge: "any" },
	// A character cargo gets a cover identity matching each of the Transporter's (Protect the Package, Level 5, p85).
	cargoCover: { scope: "actor", merge: "any" },
	// As a fight starts, a Blend/Stealth check keeps fooled opponents from attacking for the class level's rounds
	// (Terminally Harmless, p76).
	harmlessStart: { scope: "actor", merge: "max" },
	// Once a session, a teammate's exposure penalty drops by 1 Reputation or $50,000 (Shadow Cabinet, p77). It has uses,
	// so it's read from the rules, never from the effects.
	exposureShield: { scope: "actor", merge: "any" },
	// M87: friends on call (module/rules/friends.js, module/actions/friends.js).
	// Backup's friends arrive in 1d4 hours and start Helpful toward the caller (Old Debts, p36).
	oldDebts: { scope: "actor", merge: "any" },
	// M99: spare keys and long jumps (module/rules/wheels.js, module/actions/wheels.js).
	// A missing focus costs half the ranks and error range on the check (It's All Relative, p83, with a vehicle the
	// character has the feel of; module/actions/vehicle-qualities.js aboardVehicleRules). Read by module/rules/checks.js.
	focusEase: { scope: "check", merge: "any" },
	// The percentage a vehicle the character jumps clears farther (Get Radical!'s 50, p194). Read by
	// module/actions/wheels.js.
	vehicleJumpBonus: { scope: "actor", merge: "max" },
	// M109: combat and social class abilities (module/rules/class-abilities.js, module/actions/class-play.js). Each
	// with uses is read from the rules, never from the effects.
	// A tactical weapon's damage card offers this many d4 straight to 1 target's wounds (Dead to Rights, p74).
	deadToRights: { scope: "card", merge: "last" },
	// First Strike's round: hits leave a flat-footed target so (p72), as the attack card's keepFlatFooted does.
	flatFootedKept: { scope: "attack", merge: "any" },
	// A Cool Customer's mellow scene is standard too, and can't turn dramatic, from Level 8 (p70).
	coolStandard: { scope: "actor", merge: "any" },
	// An error on the holder's or a teammate's check card may be taken back before it's activated ("Abort!", p50).
	abortError: { scope: "card", merge: "any" },
	// The lethal damage from 1 source drops by this much, from the damage card (Spirit Basics' base attack bonus, p189).
	absorbLethal: { scope: "card", merge: "max" },
	// A won Taunt's target may be crushed instead: no attacks until attacked or the scene ends (Venomous Dialogue, p207).
	tauntCrush: { scope: "card", merge: "any" },
	// M111: answered asks (module/rules/opponent-facts.js, module/actions/opponent-facts.js).
	// Each insight bonus with a skill check is this much higher: an origin's in the skill's bonus (module/rules/agent.js),
	// and a rule's as the check is made (module/rules/checks.js assembleCheck) (Unfair Advantage, p203).
	insightUp: { scope: "actor", merge: "max" },
	// The checks aimed at the character a contest lets them oppose with Networking, on home turf (Local Hero, p209).
	homeTurfOppose: { scope: "check", merge: "set" }
});

/** Every key an effect may use. */
export const EFFECT_KEYS = Object.freeze(Object.keys(EFFECTS));

/**
 * A character's `effect` rules with one key.
 * @param {object[]} rules
 * @param {string} key One of EFFECT_KEYS.
 * @returns {object[]}
 */
export const effectRules = (rules, key) => (rules ?? []).filter((rule) => rule.kind === "effect" && rule.key === key);

/* -------------------------------------------- */
/*  What class abilities add up to              */
/* -------------------------------------------- */

/**
 * The feats the class abilities add to the allowance: kept, and lent for the
 * mission (p31).
 * @param {object[]} rules From sourceRules.
 * @returns {{bonus: number, temporary: number}}
 */
export function classFeatCounts(rules) {
	const { bonusFeats = 0, temporaryFeats = 0 } = ruleEffects(rules, "actor", {}).effects;
	return { bonus: bonusFeats, temporary: temporaryFeats };
}

/**
 * Which boosts roll 2 dice a die, from the core abilities held (p65): the
 * shape doublesDice (module/rules/classes.js) reads.
 * @param {object[]} rules From sourceRules.
 * @returns {import("./classes.js").DoubledDice}
 */
export function doubledDiceOf(rules) {
	const held = effectRules(rules, "doubledDice");
	const each = (key) => [...new Set(held.flatMap((rule) => rule.value?.[key] ?? []))];
	return {
		abilities: [...new Set(held.map((rule) => abilityKey(rule.name)))], attack: held.some((rule) => Boolean(rule.value?.attack)),
		attributes: each("attributes"), checks: each("checks"), damage: each("damage"), firstRound: held.some((rule) => Boolean(rule.value?.firstRound))
	};
}

/* -------------------------------------------- */
/*  Weapons                                     */
/* -------------------------------------------- */

/**
 * A weapon as the `weapon` and `armed` conditions read it (module/rules/feat-conditions.js).
 * @param {object} weapon A weapon's system data, or the parts of it below.
 * @param {string} [weapon.category="unarmed"]
 * @param {string} [weapon.subCategory=""] Its type code, such as "AX" (axe) or "HG" (hand grenade).
 * @param {number} [weapon.hands=0]
 * @param {{code: string}[]} [weapon.qualityList=[]]
 * @param {{source: string}|null} [weapon.pick=null] Where an owned weapon came from: a Possession's source is "possession".
 * @param {boolean} [weapon.unpolished=false] A Possession whose Clean and Polished lapsed (module/rules/own-gear.js).
 * @param {number} [weapon.underTest=0] The error range Field Test takes off it this mission (module/rules/workbench.js).
 * @param {boolean} [weapon.assembled=false] Built with Assembly (p77).
 * @param {string} [weapon.sizeCategory=""] Its Size letter.
 * @param {object} [options]
 * @param {string} [options.name=""]
 * @param {string|null} [options.id=null] The owned weapon's id, which a gear rule's `item` condition reads; null unarmed.
 * @param {string} [options.category] The attack's category in place of the weapon's (an unarmed or improvised attack's, say).
 * @param {{code: string}[]} [options.qualityList] In place of the weapon's: with the loaded ammunition's qualities.
 * @returns {object}
 */
export function weaponDescriptor(weapon, { name = "", id = null, category = weapon?.category ?? "unarmed", qualityList = weapon?.qualityList ?? [] } = {}) {
	// Destructured, not spread: underTest and assembled are the gear model's getters.
	const { subCategory = "", hands = 0, pick = null, unpolished = false, underTest = 0, assembled = false, sizeCategory = "", switched = false } = weapon ?? {};
	const kind = attackKind(category);
	const melee = kind === "melee" || kind === "unarmed";
	// One of the character's Possessions, and whether Clean and Polished still counts for it (p199; M92).
	const possession = pick?.source === "possession";
	const proficiency = WEAPON_CATEGORIES[category]?.proficiency ?? "";
	return {
		id, kind, category, sub: subCategory ?? "", proficiency, name, hands: hands ?? 0,
		possession, polished: possession && !unpolished,
		// M93: built with Assembly or under test (p77), and its Size letter, which a condition's `maxSize` reads (Smartgun,
		// p78).
		assembled: Boolean(assembled), underTest: (Number(underTest) || 0) > 0, size: sizeCategory ?? "",
		// Switched to its other way of working, or its other factory sight (the `switched` condition, M81, M119).
		switched: Boolean(switched),
		qualities: (qualityList ?? []).map((quality) => quality.code), ranged: !melee, melee
	};
}

/**
 * The weapons a character holds ready, for the `armed` condition: those drawn, those never held in the hands, such as
 * natural attacks (module/rules/readiness.js, p358), and those a feat says are always readied (`alwaysReady`, Knife
 * Basics, Steel Rain, p181, p184). Each says whether it's improvised (Table 5.12), for Whatever's Handy (p67).
 * @param {{id?: string, name: string, system: object}[]} weapons Weapon items.
 * @param {object} [options]
 * @param {(weapon: object) => boolean} [options.improvised] Whether an item is an improvised weapon.
 * @param {object[]} [options.rules] The character's rules, for their `alwaysReady` effects.
 * @returns {object[]}
 */
export function armedWith(weapons, { improvised = () => false, rules = [] } = {}) {
	const always = effectRules(rules, "alwaysReady");
	// Filtered once, as each weapon reads them.
	const lending = effectRules(rules, "addQualities");
	return (weapons ?? []).flatMap((weapon) => {
		const system = weapon.system ?? {};
		const ready = readyWeapon(system);
		// One not drawn counts only while it's carried and a feat readies it wherever it's carried.
		if (!ready && (!always.length || leftBehind(system))) return [];
		const descriptor = withLentQualities(weaponDescriptor(system, { name: weapon.name ?? "", id: weapon.id ?? null }), lending);
		if (!ready && !alwaysReadyFor(always, descriptor, system)) return [];
		return [{ ...descriptor, improvised: Boolean(improvised(weapon)) }];
	});
}

/**
 * The qualities the character's rules give a weapon whatever the attack (`addQualities` effects whose conditions the
 * weapon alone meets: Finesse Basics' finesse on a 1-handed melee weapon, p180), less those it has already.
 * @param {object[]} rules The character's rules.
 * @param {object} weapon A weaponDescriptor.
 * @returns {string[]} The qualities as written ("AP (2)", "FIN").
 */
export function lentQualities(rules, weapon) {
	const seen = new Set(weapon?.qualities ?? []);
	const lent = [];
	for (const rule of effectRules(rules, "addQualities")) {
		if (matchWhen(rule.when, { weapon }) !== true) continue;
		for (const entry of [rule.value].flat()) {
			const code = qualityCodeOf(entry);
			if (!code || seen.has(code)) continue;
			seen.add(code);
			lent.push(String(entry).trim());
		}
	}
	return lent;
}

/** A written quality's code: "AP (2)" is AP. */
const qualityCodeOf = (entry) => String(entry ?? "").trim().match(/^[A-Za-z]+/)?.[0]?.toUpperCase() ?? "";

/**
 * A weaponDescriptor with the qualities the character's rules lend it (lentQualities), so a feat that needs one (Fencing
 * Basics' finesse sword, p180) or is lost with it (Sword Basics', p182) sees them.
 * @param {object} weapon A weaponDescriptor.
 * @param {object[]} rules
 * @returns {object}
 */
export function withLentQualities(weapon, rules) {
	const lent = lentQualities(rules, weapon);
	return lent.length ? { ...weapon, qualities: [...weapon.qualities, ...lent.map(qualityCodeOf)] } : weapon;
}

/**
 * Whether a feat counts a weapon as readied wherever it's carried (`alwaysReady`: Knife Basics' knives, Steel Rain's
 * hurled weapons without a blast increment, p181, p184). Only one on the character: not dropped, nor left behind.
 * @param {object[]} rules The character's rules.
 * @param {object} weapon A weaponDescriptor.
 * @param {{ready?: string, carried?: boolean}} [system] The weapon's system data: where it is (READINESS), and whether it's carried.
 * @returns {boolean}
 */
export function alwaysReadyFor(rules, weapon, system = {}) {
	return !leftBehind(system) && effectRules(rules, "alwaysReady").some((rule) => matchWhen(rule.when, { weapon }) === true);
}

/**
 * Whether a weapon isn't on the character: dropped, or left behind.
 * @param {{ready?: string, carried?: boolean}} [system] The weapon's system data.
 * @returns {boolean}
 */
const leftBehind = ({ ready = "", carried = true } = {}) => ready === "dropped" || carried === false;

/* -------------------------------------------- */
/*  Formulas                                    */
/* -------------------------------------------- */

/**
 * A value from a formula context by path, such as "mod.dex"; 0 if it's missing.
 * @param {object} context
 * @param {string} path
 * @returns {number}
 */
function lookup(context, path) {
	const value = path.split(".").reduce((node, part) => (node == null ? undefined : node[part]), context);
	const number = Number(value);
	return Number.isFinite(number) ? number : 0;
}

/** The functions a formula may call. */
const FORMULA_FUNCTIONS = Object.freeze({ floor: Math.floor, ceil: Math.ceil, min: Math.min, max: Math.max });

/**
 * Evaluate plain arithmetic: numbers, + − * /, parentheses, and the
 * functions floor, ceil, min and max. No names, no code.
 * @param {string} text
 * @returns {number}
 */
function evaluate(text) {
	const tokens = String(text).replace(/−/g, "-").match(/\d+(?:\.\d+)?|[a-z]+|[-+*/(),]/gi) ?? [];
	let index = 0;
	const peek = () => tokens[index];
	const take = () => tokens[index++];
	function primary() {
		const token = take();
		if (token === "(") {
			const value = sum();
			take();
			return value;
		}
		if (token === "-") return -primary();
		if (token === "+") return primary();
		// Own keys only, so a word such as "constructor" is no function.
		if (Object.hasOwn(FORMULA_FUNCTIONS, token)) {
			take();
			const args = [sum()];
			while (peek() === ",") {
				take();
				args.push(sum());
			}
			take();
			return FORMULA_FUNCTIONS[token](...args);
		}
		const number = Number(token);
		return Number.isFinite(number) ? number : 0;
	}
	function product() {
		let value = primary();
		while (peek() === "*" || peek() === "/") {
			const operator = take();
			const right = primary();
			value = operator === "*" ? value * right : (right ? value / right : 0);
		}
		return value;
	}
	function sum() {
		let value = product();
		while (peek() === "+" || peek() === "-") {
			const operator = take();
			const right = product();
			value = operator === "+" ? value + right : value - right;
		}
		return value;
	}
	return tokens.length ? sum() : 0;
}

/**
 * A rule's value. A number stands as it is; a formula names what it depends
 * on with @, such as "@numeral", "@classLevel", "@careerLevel",
 * "@startingDice", "@mod.dex", "@ranks.tactics", "@base.fortitude",
 * "@featCount.chase" or "@cell.uses". Division rounds down at the end unless
 * the formula says ceil(). A dice formula keeps its dice: "{@numeral}d6"
 * works out the braces and returns "2d6".
 * @param {number|string|null|undefined} value
 * @param {object} [context]
 * @returns {number|string|boolean}
 */
export function resolveValue(value, context = {}) {
	if (typeof value === "number") return value;
	// A switch, such as an effect that's simply on; a list or object, such as qualities to add.
	if (typeof value === "boolean" || (value !== null && typeof value === "object")) return value;
	if (value == null || value === "") return 0;
	const named = String(value).replace(/@([a-zA-Z]+(?:\.[a-zA-Z]+)?)/g, (_, path) => String(lookup(context, path)));
	if (/\d\s*d\s*\d|\}d\d/i.test(named)) {
		return named.replace(/\{([^}]*)\}/g, (_, inner) => String(Math.max(0, Math.floor(evaluate(inner))))).replace(/\s+/g, "");
	}
	return Math.floor(evaluate(named));
}

/**
 * How many feats a character holds in each tree, for "@featCount.<tree>".
 * @param {{tree?: string}[]} feats
 * @returns {Record<string, number>}
 */
export function featCountByTree(feats) {
	const counts = {};
	for (const feat of feats ?? []) counts[feat.tree] = (counts[feat.tree] ?? 0) + 1;
	return counts;
}

/**
 * What a class table's cell says beyond the ability's name: its uses
 * ("2/session") and bonus ("+1d6", "+2").
 * @param {string} text e.g. "Mental leap 1/session", "Ranged sneak attack +1d6"
 * @returns {{uses: number, per: string, bonus: number|string}}
 */
export function readCell(text) {
	const plain = String(text ?? "").replace(/\s*\([^)]*\)/g, "");
	const uses = /(\d+)\/(session|mission|scene|round|combat)\b/i.exec(plain);
	const dice = /[+](\d+d\d+)\s*$/i.exec(plain);
	const bonus = /[+](\d+)\s*$/.exec(plain);
	return {
		uses: uses ? Number(uses[1]) : 0,
		per: uses ? uses[2].toLowerCase() : "",
		bonus: dice ? dice[1] : bonus ? Number(bonus[1]) : 0
	};
}

/* -------------------------------------------- */
/*  What a character holds                      */
/* -------------------------------------------- */

/**
 * @typedef {object} RuleSource
 * @property {string} ref     "feat:<id>", "ability:<classId>:<key>", "origin:<id>" or "gear:<id>" (module/rules/gear-rules.js).
 * @property {string} name
 * @property {"feat"|"ability"|"origin"|"gear"} source
 * @property {object[]} grants
 * @property {object[]} rules
 * @property {string[]} options The options chosen, if the source has any.
 * @property {string} [pick]    What a feat's choice names (a skill, proficiency, weapon…).
 * @property {Record<string, string[]>} [optionPicks] An ability's options' own picks, by option key (Hard-Wired's skills).
 * @property {string[]} [abilityPicks] An ability's own picks beside its options (Weapon Specialist's proficiencies, M80).
 * @property {object} context   Its own part of the formula context: numeral, classLevel, cell.
 */

/**
 * A class ability as a rule source.
 * @param {string} ref
 * @param {{name: string, grants?: object[], rules?: object[]}} definition Its written data.
 * @param {object} held
 * @param {string[]} [held.options] The options picked.
 * @param {number} held.numeral    The stage held.
 * @param {number} held.classLevel
 * @param {number} held.gained     How many times it was gained.
 * @param {object} held.cell       readCell's, from the table entry.
 * @param {Record<string, number>} held.optionCount
 * @returns {RuleSource}
 */
export function abilitySource(ref, definition, { options = [], optionPicks = {}, abilityPicks = null, ...context }) {
	return { ref, name: definition.name, source: "ability", grants: definition.grants ?? [], rules: definition.rules ?? [], options, optionPicks, abilityPicks, context };
}

/**
 * The key an option's own picks are kept under in a class's `picks` (Hard-Wired's skills under Mad Skillz, p39).
 * @param {string} ability The ability's key.
 * @param {string} option The option's key.
 * @returns {string}
 */
export const optionPickKey = (ability, option) => `${ability}.${option}`;

/** The option key an ability's own picks are kept under, beside its options' (Weapon Specialist's proficiencies, M80). */
export const OWN_PICKS = "own";

/**
 * How many picks of its own an ability asks for (Weapon Specialist, p51; M80): its `picks.count`, and 1 more each time
 * the option `picks.more` was chosen ("Another proficiency").
 * @param {{picks?: {count?: number, more?: string}}} ability
 * @param {string[]} chosen The options chosen.
 * @returns {number}
 */
export function ownPickCount(ability, chosen = []) {
	const base = Math.max(0, Number(ability?.picks?.count) || 0);
	if (!base) return 0;
	const more = ability.picks.more ? chosen.filter((key) => key === ability.picks.more).length : 0;
	return base + more;
}

/**
 * An entry with tokens in its keys and texts replaced, in one JSON round trip: the entry itself when there's nothing to
 * replace or none of the tokens is there.
 * @param {object} entry
 * @param {[RegExp, () => string][]} swaps Each token (global) and its replacement, written as JSON.
 * @returns {object}
 */
function substituteTokens(entry, swaps) {
	if (!swaps.length) return entry;
	const text = JSON.stringify(entry);
	let out = text;
	for (const [token, replacement] of swaps) out = out.replace(token, replacement);
	return out === text ? entry : JSON.parse(out);
}

/**
 * The swaps that put an option's own picks in place of "@optionPicks" in a rule for that option, and the ability's own
 * in place of "@abilityPicks" in any of its rules, each as a list (none until picked). Only an ability's rules name
 * them, so everything else has none, and skips the JSON round trip.
 * @param {object} entry
 * @param {Record<string, string[]>} [optionPicks] By option key; only ability sources carry them.
 * @param {string[]|null} [abilityPicks] The ability's own picks (Weapon Specialist's proficiencies, M80).
 * @returns {[RegExp, () => string][]}
 */
function optionPickSwaps(entry, optionPicks, abilityPicks) {
	const swaps = [];
	if (optionPicks && entry.option) swaps.push([/"@optionPicks"/g, () => JSON.stringify(optionPicks[entry.option] ?? [])]);
	if (abilityPicks) swaps.push([/"@abilityPicks"/g, () => JSON.stringify(abilityPicks)]);
	return swaps;
}

/**
 * The class abilities a character holds, each with what it brings: the
 * latest stage's cell, the legacy stage (p31), and the class level.
 * @param {object} input
 * @param {{id: string, name: string, level: number, abilities: {key: string, text: string, levels: number[]}[]}[]} input.classes
 *   The character's classes, with abilityLevels up to their level.
 * @param {Record<string, {name: string, grants?: object[], rules?: object[], options?: object[]}[]>} input.sources
 *   Each class's ability list, by class id.
 * @param {Record<string, {stage: number}>} [input.legacy] legacyAbilities' result.
 * @param {Record<string, {ability: string, option: string}[]>} [input.picks] The options chosen, by class id.
 * @param {Set<string>} [input.native] Cross-class option keys (module/rules/cross-class.js crossClassKey) of the
 *   abilities the character holds from those classes' own levels, which a cross-class pick doesn't add again (p42).
 * @param {Set<string>} [input.folded] Cross-class option keys of legacy abilities held already, whose numeral counts in
 *   that ability's stage instead (module/rules/cross-class.js foldedCrossClass; p31, M112).
 * @returns {RuleSource[]}
 */
export function heldAbilities({ classes, sources, legacy = {}, picks = {}, native = new Set(), folded = new Set() }) {
	const held = [];
	for (const cls of classes ?? []) {
		if (!(cls.level > 0)) continue;
		const list = sources?.[cls.id] ?? [];
		const optionsOf = (key) => (picks[cls.id] ?? []).filter((entry) => entry.ability === key).map((entry) => entry.option);
		for (const ability of cls.abilities ?? []) {
			const definition = list.find((entry) => abilityKey(entry.name) === ability.key);
			if (!definition) continue;
			const stage = legacy[ability.key]?.stage ?? readAbility(ability.text).numeral;
			const chosen = optionsOf(ability.key);
			const counts = countPicks(chosen);
			// An option's own picks, under its key (Hard-Wired's skills, p39).
			const optionPicks = Object.fromEntries((definition.options ?? []).filter((option) => option.picks?.count > 0 && chosen.includes(option.key))
				.map((option) => [option.key, optionsOf(optionPickKey(ability.key, option.key))]));
			// Its own picks beside its options (Weapon Specialist's proficiencies, p51; M80), as many as it asks for.
			// Only an ability that asks for them has any, so the rest skip the substitution.
			const abilityPicks = definition.picks?.count > 0 ? optionsOf(optionPickKey(ability.key, OWN_PICKS)).slice(0, ownPickCount(definition, chosen)) : null;
			held.push(abilitySource(`ability:${cls.id}:${ability.key}`, definition, {
				options: chosen, optionPicks, abilityPicks, numeral: stage, classLevel: cls.level, gained: ability.levels.length, cell: readCell(ability.text), optionCount: counts
			}));
			// The Cross-Class Ability's picks: each another class's ability at the lowest class level that grants it, its
			// stage and uses as the list gives them, gained as often as it was picked (p42). Its own options are picked
			// under its key. A legacy ability's stage adds its numeral to the same ability from the other classes (p31; M112).
			for (const entry of definition.crossClass ?? []) {
				if (!counts[entry.key] || native.has(entry.key) || folded.has(entry.key)) continue;
				const own = optionsOf(entry.key);
				const read = readAbility(entry.cell);
				held.push(abilitySource(`ability:${cls.id}:${entry.key}`, entry, {
					options: own, numeral: read.numeral && (legacy[read.key]?.stage ?? read.numeral), classLevel: entry.level, gained: Math.min(counts[entry.key], entry.grades ?? 1),
					cell: readCell(entry.cell), optionCount: countPicks(own)
				}));
			}
		}
	}
	return held;
}

/**
 * The feats a character holds as rule sources.
 * @param {{id: string, name: string, grants?: object[], rules?: object[], choice?: string, pick?: string}[]} feats
 * @returns {RuleSource[]}
 */
export function heldFeats(feats) {
	return (feats ?? []).map((feat) => ({
		ref: `feat:${feat.id}`,
		name: feat.name,
		source: "feat",
		grants: feat.grants ?? [],
		rules: feat.rules ?? [],
		options: feat.choice ? [feat.choice] : [],
		pick: feat.pick ?? "",
		context: {}
	}));
}

/**
 * A character's Talent and Specialty as rule sources (p19–28): their rules
 * only, since their grants are added up with the origin's own
 * (module/rules/grants.js).
 * Each option picked (Test Subject's NPC qualities, p27; M112) is a source of its own, with that option's rules alone
 * and its own pick (camouflaged's terrain) in place of their "@pick".
 * @param {{id: string, name: string, rules?: object[], options?: {key: string, label: string}[], picks?: {option: string, pick?: string}[]}[]} origins
 * @returns {RuleSource[]}
 */
export function heldOrigins(origins) {
	return (origins ?? []).filter((origin) => origin.rules?.length).flatMap((origin) => {
		const base = { ref: `origin:${origin.id}`, name: origin.name, source: "origin", grants: [], rules: origin.rules, options: [], pick: "", context: {} };
		const offered = new Map((origin.options ?? []).map((option) => [option.key, option.label]));
		const picked = [...new Map((origin.picks ?? []).filter((entry) => offered.has(entry.option)).map((entry) => [entry.option, entry])).values()];
		return [base, ...picked.map(({ option, pick = "" }) => ({
			...base,
			ref: `origin:${origin.id}:${option}`,
			name: `${origin.name} (${offered.get(option) || option})`,
			rules: origin.rules.filter((rule) => rule.option === option),
			options: [option],
			pick
		}))];
	});
}

/**
 * Whether an entry belongs to the options a source has chosen: entries with
 * no option always do.
 * @param {{option?: string}} entry
 * @param {string[]} options
 * @returns {boolean}
 */
const chosen = (entry, options) => !entry.option || options.includes(entry.option);

/**
 * The swaps that put a feat's pick in place of "@pick" in an entry's keys, so Weapon Focus's forte lands on the
 * proficiency chosen. A key that is the pick takes it whole; a text that names it ("Made with your favored item,
 * @pick") takes its words.
 * @param {string} [pick]
 * @returns {[RegExp, () => string][]}
 */
const pickSwaps = (pick) => (pick ? [[/"@pick"/g, () => JSON.stringify(pick)], [/@pick/g, () => JSON.stringify(pick).slice(1, -1)]] : []);

/**
 * A grant or rule once for each option chosen when it has `eachOption`, with the option's key in place of "@option";
 * else once as it is.
 * @param {object} entry
 * @param {string[]} options The source's options chosen.
 * @returns {[object, string|null][]} Each copy, with its option.
 */
const optionCopies = (entry, options) => (entry.eachOption
	? [...new Set(options)].map((option) => [substituteTokens(entry, [[/@option\b/g, () => option]]), option])
	: [[entry, null]]);

/**
 * The grants the sources bring, as plain grants module/rules/grants.js adds
 * up: their values worked out (a formula's from the source's own numbers and
 * the character's) and their option chosen.
 * @param {RuleSource[]} sources
 * @param {object} [context] The character's part of the formula context.
 * @returns {object[]}
 */
export function sourceGrants(sources, context = {}) {
	const grants = [];
	for (const source of sources) {
		const own = { ...context, ...source.context };
		// A grant with `eachOption` counts once for each option chosen, as a rule does (Field of Expertise, p86).
		for (const grant of source.grants.flatMap((entry) => optionCopies(entry, source.options).map(([copy]) => copy))) {
			if (!chosen(grant, source.options) || !reached(grant, own)) continue;
			const entry = substituteTokens(grant, pickSwaps(source.pick));
			const value = entry.formula ? resolveValue(entry.formula, own) : entry.value;
			grants.push({ ...entry, value: typeof value === "number" ? value : 0, source: source.ref });
		}
	}
	return grants;
}

/**
 * Whether an ability's rule or grant has come into force: some start at a later stage of a legacy ability
 * (`minStage`) or a later class level (`minLevel`).
 * @param {object} entry
 * @param {object} context The source's context: numeral and classLevel.
 * @returns {boolean}
 */
const reached = (entry, context) => (!entry.minStage || (context.numeral ?? 0) >= entry.minStage) && (!entry.minLevel || (context.classLevel ?? 0) >= entry.minLevel);

/**
 * A rule without its `withoutFeat` condition, which sourceRules has settled by
 * then: rolls that don't know the feats held still apply it.
 * @param {object} rule
 * @returns {object}
 */
function withoutSettled(rule) {
	if (rule.when?.withoutFeat === undefined) return rule;
	const { withoutFeat: _settled, ...when } = rule.when;
	return { ...rule, when };
}

/**
 * The key of the stance a character is in, for rules' `stance` condition, or "" for none.
 * @param {object[]} rules The character's rules (sourceRules).
 * @param {string} [ref] The stance rule's ref the character holds (`system.stance`).
 * @returns {string}
 */
export const stanceKeyOf = (rules, ref) => (ref ? rules.find((rule) => rule.kind === "stance" && rule.ref === ref)?.key ?? "" : "");

/**
 * A rule's counts that may be formulas, worked out with its source's numbers and never below 0, each with what it
 * counts when its object is there but it isn't:
 * - `uses.max` (1); a pool is uses several feats draw on together, such as every Berserker feat's rages
 *   (module/rules/feat-uses.js);
 * - `input.max` (0);
 * - `hint`: the bonus action dice a refused hint gives, which may grow with the ability (Intuition, p48);
 * - `max`;
 * - `freePick.maxCaliber`: a free pick's top Caliber, which may grow with the ability (Armor Use, p51, p71);
 * - `enterInitiative`: the Initiative Count a stance gives as it's entered (Power Stance's Strength score, p180);
 * - `curse`: how many opponents a Black Cat targets, one a Chance feat (p191).
 */
const COUNT_FIELDS = Object.freeze({
	"uses.max": 1, "input.max": 0, hint: undefined, max: undefined, "freePick.maxCaliber": undefined, enterInitiative: undefined, curse: undefined,
	// Backup's stage, its numeral (p37; M87), and the cyclone attack's (p80; M88).
	"backup.stage": undefined, "cyclone.stage": undefined,
	// Sources' stage and the class level it adds in place of the career level (p47; M91).
	"sources.stage": undefined, "sources.level": undefined,
	// Synchronized's stage: 1 teammate, or any number from the second (p38–39; M94).
	"synchronized.stage": undefined,
	// M104: Orders' synergy, its stage (p42), and how many standard NPCs Status Quo may target, the career level (p69).
	"orders.bonus": undefined, "statusQuo.standard": undefined,
	// M107: the bonus action dice an action gives (Master Plan's Int modifier, p81), a free pick's stage and top Power
	// Rating (Wildcard Gear's Small items at Level 20, Trap Door's half the class level, p38, p41).
	"bonusDice.count": undefined, "freePick.stage": undefined, "freePick.maxPower": undefined, "forage.stage": undefined
});

/** COUNT_FIELDS split once, as each rule of each actor reads them. */
const COUNT_PATHS = Object.freeze(Object.entries(COUNT_FIELDS).map(([path, fallback]) => {
	const [head, tail] = path.split(".");
	return { head, tail, fallback };
}));

/**
 * @typedef {object} ExpandedSource
 * @property {object} context The source's own part of the formula context.
 * @property {object[]} rules Its rules as they stand whatever the character's numbers: each copy of an `eachOption`
 *   rule, of the options chosen and not taken over, its picks put in, with its name, source and ref; formulas not yet
 *   worked out.
 */

/**
 * The part of sourceRules that doesn't depend on the character's numbers, which a character's derivation works out
 * once and resolves with each context it reaches (resolveSourceRules).
 * @param {RuleSource[]} sources
 * @returns {ExpandedSource[]}
 */
export function expandSourceRules(sources) {
	// A greater feat held takes over a lesser one's rules that say so (`when.withoutFeat`), wherever they'd apply.
	const held = new Set(sources.map((source) => String(source.name ?? "").toLowerCase()));
	const superseded = (rule) => [rule.when?.withoutFeat ?? []].flat().some((name) => held.has(String(name).toLowerCase()));
	return sources.map((source) => {
		const rules = [];
		for (const [index, rule] of source.rules.entries()) {
			// A rule with `eachOption` counts once for each option chosen, with the option's key in place of "@option" (Ph.D.'s
			// synergy with each skill picked, p43, p86).
			for (const [copy, option] of optionCopies(rule, source.options)) {
				if (!chosen(copy, source.options) || superseded(copy)) continue;
				const entry = substituteTokens(withoutSettled(copy), [...optionPickSwaps(copy, source.optionPicks, source.abilityPicks), ...pickSwaps(source.pick)]);
				const suffix = option === null ? "" : `:${option}`;
				rules.push({ ...entry, ref: `${source.ref}/${entry.id ?? index}${suffix}`, name: source.name, source: source.source });
			}
		}
		return { context: source.context, rules };
	});
}

/**
 * Expanded sources' rules with the character's numbers: those come into force (`minStage`, `minLevel`), each with its
 * value, rounds and counts worked out.
 * @param {ExpandedSource[]} expanded From expandSourceRules.
 * @param {object} [context] The character's part of the formula context.
 * @returns {object[]} New objects each time, so contexts don't share them.
 */
export function resolveSourceRules(expanded, context = {}) {
	const rules = [];
	for (const source of expanded) {
		const own = { ...context, ...source.context };
		for (const entry of source.rules) {
			if (!reached(entry, own)) continue;
			const resolved = { ...entry };
			if ("value" in entry) resolved.value = resolveValue(entry.value, own);
			// A status's rounds that read the character, such as No Fear II's Wis modifier + 1 (p83; M106): worked out here,
			// while a dice formula stays one for the roll (Knock Out's 1d4 minutes).
			if (typeof entry.rounds === "string" && entry.rounds.includes("@")) resolved.rounds = resolveValue(entry.rounds, own);
			for (const { head, tail, fallback } of COUNT_PATHS) {
				const holder = tail ? entry[head] : entry;
				const raw = holder?.[tail ?? head] ?? (holder ? fallback : undefined);
				if (raw === undefined) continue;
				const count = Math.max(0, Number(resolveValue(raw, own)) || 0);
				resolved[head] = tail ? { ...resolved[head], [tail]: count } : count;
			}
			rules.push(resolved);
		}
	}
	return rules;
}

/**
 * The rules the sources bring, each with its source's name and a ref that
 * stays the same while the source does (for uses and the dialog's boxes),
 * its option chosen and its value worked out.
 * @param {RuleSource[]} sources
 * @param {object} [context]
 * @returns {object[]}
 */
export const sourceRules = (sources, context = {}) => resolveSourceRules(expandSourceRules(sources), context);

/**
 * The insight bonuses some feats give, raised (Woodcraft's +1 to each Terrain feat's, p46). Since insight bonuses
 * don't add up, the raise goes on each one rather than standing beside them.
 * @param {object[]} rules Worked out, as sourceRules gives them.
 * @param {Iterable<string>} names The feats whose bonuses rise.
 * @param {number} [by=0]
 * @returns {object[]} The same rules when nothing rises.
 */
export function raiseTreeInsight(rules, names, by = 0) {
	const raised = new Set(names);
	if (!(by > 0) || !raised.size) return rules;
	return rules.map((rule) => (rule.kind === "modifier" && rule.type === "insight" && raised.has(rule.name)
		&& typeof rule.value === "number" && rule.value > 0 ? { ...rule, value: rule.value + by } : rule));
}

/* -------------------------------------------- */
/*  Applying rules                              */
/* -------------------------------------------- */

/**
 * @typedef {object} OfferedRule
 * @property {string} ref
 * @property {string} name   The feat's or ability's.
 * @property {string} text   What the player is asked about.
 * @property {object} rule
 * @property {boolean} [likely] Its box starts ticked (likelyWhen).
 */

/**
 * Split the rules that fit a roll into those that apply and those the
 * dialog has to ask about. A rule whose uses have run out doesn't apply;
 * one that's asked about applies only when ticked.
 * @param {object[]} rules
 * @param {(rule: object) => boolean} fits The rule's kind and target.
 * @param {object} context What the roll knows (module/rules/feat-conditions.js).
 * @param {object} [options]
 * @param {Set<string>} [options.ticked]       Refs of the boxes ticked.
 * @param {(rule: object) => number} [options.usesLeft] Uses left of a rule with `uses`.
 * @returns {{applied: object[], offered: OfferedRule[]}}
 */
export function splitRules(rules, fits, context, { ticked = new Set(), usesLeft = () => Infinity } = {}) {
	const applied = [];
	const offered = [];
	for (const rule of rules ?? []) {
		if (!fits(rule)) continue;
		if (rule.uses && usesLeft(rule) <= 0) continue;
		const match = matchWhen(rule.when, context);
		if (match === false) continue;
		// A rule with uses is always the player's choice, so a use isn't spent unasked.
		if (match === true && !rule.uses) applied.push(rule);
		else {
			// Rules of one source with the same `box` are asked as one: Short Con's wider error range and shorter time.
			const ref = boxRef(rule);
			// A likely rule's box starts ticked (Aquatic Training's cover, p208; M89).
			if (!offered.some((entry) => entry.ref === ref)) {
				offered.push({ ref, name: rule.name, text: rule.text || rule.name, rule, ...(likelyWhen(rule.when, context) ? { likely: true } : {}) });
			}
			if (ticked.has(ref)) applied.push(rule);
		}
	}
	return { applied, offered };
}

/**
 * The source a resolved rule comes from: its ref up to the rule's own id ("feat:<id>" of "feat:<id>/3"), or the whole
 * ref when it has no id. A teammate's rule keeps its teammate and its own source ("team:<id>/feat:<id>" of
 * "team:<id>/feat:<id>/3"; module/rules/teamwork.js).
 * @param {{ref?: string}} rule
 * @returns {string}
 */
export function ruleSourceRef(rule) {
	const ref = String(rule?.ref ?? "");
	const slash = ref.lastIndexOf("/");
	return slash < 0 ? ref : ref.slice(0, slash);
}

/**
 * The ref of the box a rule is asked in: its own, or its `box`'s, shared with its source's other rules in that box.
 * @param {{ref: string, box?: string}} rule
 * @returns {string}
 */
export const boxRef = (rule) => (rule.box ? `${ruleSourceRef(rule)}/box:${rule.box}` : rule.ref);

/**
 * One part of a roll's modifiers, from splitRules: those applied as module/rules/modifiers.js takes them, with the feat's
 * name for the card, and those offered with their values.
 * @param {{applied: object[], offered: OfferedRule[]}} split
 * @returns {{modifiers: object[], offered: OfferedRule[], applied: object[]}}
 */
const modifierPart = ({ applied, offered }) => ({
	modifiers: applied.map((rule) => ({ label: "feat", name: rule.name, ...(rule.type ? { type: rule.type } : {}), value: rule.value, ref: rule.ref })),
	offered: offered.map((entry) => ({ ...entry, value: entry.rule.value })),
	applied
});

/**
 * The modifiers rules make to one part of a roll, as module/rules/modifiers.js takes
 * them, with the feat's name for the card.
 * @param {object[]} rules
 * @param {string} roll One of MODIFIER_ROLLS.
 * @param {object} context
 * @param {object} [options] As for splitRules, plus `field` (default "bonus").
 * @returns {{modifiers: {label: string, name: string, type?: string, value: number|string, ref: string}[], offered: OfferedRule[], applied: object[]}}
 */
export function rollModifiers(rules, roll, context, { field = "bonus", ...options } = {}) {
	return modifierPart(splitRules(rules, (rule) => rule.kind === "modifier" && rule.roll === roll && (rule.field ?? "bonus") === field,
		{ ...context, roll }, options));
}

/**
 * rollModifiers for every part of a roll at once (MODIFIER_FIELDS), the rules sorted by part in one pass.
 * @param {object[]} rules
 * @param {string} roll One of MODIFIER_ROLLS.
 * @param {object} context
 * @param {object} [options] As for splitRules.
 * @returns {Record<string, {modifiers: object[], offered: OfferedRule[], applied: object[]}>} By field.
 */
export function rollFieldModifiers(rules, roll, context, options = {}) {
	const byField = Object.fromEntries(MODIFIER_FIELDS.map((field) => [field, []]));
	for (const rule of rules ?? []) if (rule.kind === "modifier" && rule.roll === roll) byField[rule.field ?? "bonus"]?.push(rule);
	const rollContext = { ...context, roll };
	return Object.fromEntries(MODIFIER_FIELDS.map((field) => [field, modifierPart(splitRules(byField[field], () => true, rollContext, options))]));
}

/**
 * Add one effect's value into a running set by its merge rule.
 * @param {object} effects
 * @param {string} key
 * @param {unknown} value
 */
function mergeEffect(effects, key, value) {
	const merge = EFFECTS[key]?.merge ?? "sum";
	const current = effects[key];
	switch (merge) {
		case "product": effects[key] = (current ?? 1) * Number(value || 1); break;
		case "max": effects[key] = Math.max(current ?? -Infinity, Number(value) || 0); break;
		case "min": effects[key] = Math.min(current ?? Infinity, Number(value) || 0); break;
		case "any": effects[key] = Boolean(current) || Boolean(value ?? true); break;
		case "set": effects[key] = [...new Set([...(current ?? []), ...(Array.isArray(value) ? value : [value])])]; break;
		case "last": effects[key] = value; break;
		default: effects[key] = (current ?? 0) + (Number(value) || 0);
	}
}

/**
 * The effects rules make in one scope, merged, on top of some already there
 * (an attack's ammunition's, for instance).
 * @param {object[]} rules
 * @param {string|string[]} scope `attack`, `check`, `actor` and so on; several when a check reads more than one
 *   (a Request's `request` and `fieldGear`).
 * @param {object} context
 * @param {object} [options] As for splitRules, plus `base`, the effects to start from.
 * @returns {{effects: object, offered: OfferedRule[], applied: object[]}}
 */
export function ruleEffects(rules, scope, context, { base = {}, ...options } = {}) {
	const scopes = [scope].flat();
	const { applied, offered } = splitRules(rules, (rule) => rule.kind === "effect" && scopes.includes(EFFECTS[rule.key]?.scope), context, options);
	const effects = { ...base };
	/** @type {Map<string, Map<string, number>>} Each "bestSource" key's product so far, by source. */
	const bySource = new Map();
	for (const rule of applied) {
		const value = "value" in rule ? rule.value : true;
		if (EFFECTS[rule.key]?.merge !== "bestSource") {
			mergeEffect(effects, rule.key, value);
			continue;
		}
		const sources = bySource.get(rule.key) ?? bySource.set(rule.key, new Map()).get(rule.key);
		const source = ruleSourceRef(rule);
		sources.set(source, (sources.get(source) ?? 1) * Number(value || 1));
	}
	for (const [key, sources] of bySource) effects[key] = Math.min(effects[key] ?? Infinity, ...sources.values());
	return { effects, offered, applied };
}

/**
 * The names of the feats and abilities behind the rules applied, once each, for a card's line.
 * @param {object[]} applied ruleEffects' `applied`.
 * @param {string} [key] Only the rules for this effect.
 * @returns {string} Joined with commas.
 */
export const appliedNames = (applied, key) => [...new Set((applied ?? []).filter((rule) => !key || rule.key === key)
	.map((rule) => rule.name).filter(Boolean))].join(", ");

/**
 * The effects of one key a card may offer, whose uses are spent only when one is taken: those with a use left whose
 * circumstances hold, or can't be told and whose box was ticked in the roll's dialog.
 * @param {object[]} rules
 * @param {string} key One of EFFECT_KEYS.
 * @param {object} context
 * @param {object} [options]
 * @param {Set<string>} [options.ticked] The boxes ticked; none by default, so only circumstances that hold count.
 * @param {(rule: object) => number} [options.usesLeft]
 * @returns {object[]}
 */
export function offeredEffects(rules, key, context, { ticked = new Set(), usesLeft = () => Infinity } = {}) {
	return effectRules(rules, key).filter((rule) => {
		if (!(usesLeft(rule) > 0)) return false;
		const match = matchWhen(rule.when, context);
		return match === true || (match === undefined && ticked.has(boxRef(rule)));
	});
}

/**
 * The re-rolls a check's card may offer (M68): `reroll` effects whose circumstances hold, or whose box was ticked (as
 * Meticulous' shares its key skill box, p87), with uses left. Their uses are spent only when one is taken.
 * @param {object[]} rules
 * @param {object} context
 * @param {object} [options]
 * @param {Set<string>} [options.ticked]
 * @param {(rule: object) => number} [options.usesLeft]
 * @returns {{ref: string, name: string, dice: number, failedOnly: boolean}[]}
 */
export function rerollOffers(rules, context, options = {}) {
	return offeredEffects(rules, "reroll", context, options)
		.map((rule) => ({ ref: rule.ref, name: rule.name ?? "", dice: Math.max(0, Number(rule.value?.dice) || 0), failedOnly: Boolean(rule.value?.failedOnly) }));
}

/**
 * The cheaper critical successes a check's card may offer as its threat is activated (Shill, p70; M106):
 * `threatCutOnUse` effects whose circumstances hold, with uses left. Shill's circumstances are settled by the check
 * itself (a cooperative Charisma-based check), so no ticked box stands in for them. Their uses are spent only when one
 * is taken (module/rules/check-card.js threatCutsLeft).
 * @param {object[]} rules
 * @param {object} context
 * @param {object} [options]
 * @param {(rule: object) => number} [options.usesLeft]
 * @returns {{ref: string, name: string, value: number}[]}
 */
export function threatCutOffers(rules, context, { usesLeft } = {}) {
	return offeredEffects(rules, "threatCutOnUse", context, { usesLeft })
		.map((rule) => ({ ref: rule.ref, name: rule.name ?? "", value: Math.max(0, Number(rule.value) || 0) }));
}

/**
 * The reminders that fit a roll: notes whose circumstances hold or can't be told.
 * @param {object[]} rules
 * @param {string|null} scope The roll's scope ("attack", "skill", "save"…), or null for the sheet's list.
 * @param {object} [context]
 * @returns {{name: string, text: string}[]}
 */
export function ruleNotes(rules, scope, context = {}) {
	return (rules ?? []).filter((rule) => rule.kind === "note" && (scope === null || !rule.scope || rule.scope === scope)
		&& (scope === null || matchWhen(rule.when, context) !== false))
		.map((rule) => ({ name: rule.name, text: rule.text ?? "" }));
}

/**
 * What `derived` modifiers add to each derived number. Only those whose
 * circumstances certainly hold count, since nobody is asked; armor's come
 * off its penalties without passing 0 (applied by the caller).
 * @param {object[]} rules
 * @param {object} context
 * @returns {Record<string, number>}
 */
export function derivedModifiers(rules, context) {
	return derivedBy(rules, context, false, (total, value) => total + value);
}

/**
 * The `derived` modifiers that hold now, unasked: no uses, and circumstances that certainly hold. Each target's values
 * combined, from 0.
 * @param {object[]} rules
 * @param {object} context
 * @param {boolean} apart Those marked `apart`, or the rest.
 * @param {(total: number, value: number) => number} combine
 * @returns {Record<string, number>}
 */
function derivedBy(rules, context, apart, combine) {
	const totals = {};
	for (const rule of rules ?? []) {
		if (rule.kind !== "modifier" || rule.roll !== "derived" || rule.uses || Boolean(rule.apart) !== apart) continue;
		if (matchWhen(rule.when, context) !== true) continue;
		totals[rule.target] = combine(totals[rule.target] ?? 0, Number(rule.value) || 0);
	}
	return totals;
}

/**
 * The `derived` modifiers marked `apart`, which don't combine with the same benefit from gear or a class ability: an
 * NPC quality an agent holds (Test Subject, p27; "no quality benefit may be combined with any identical gear or class
 * ability benefit", p448). Each target's best one, which the derivation sets against the rest (apartBest) instead of
 * adding to them.
 * @param {object[]} rules
 * @param {object} context
 * @returns {Record<string, number>}
 */
export function apartModifiers(rules, context) {
	return derivedBy(rules, context, true, Math.max);
}

/**
 * A number with an `apart` benefit set against it: the better of the two, not their sum (p448).
 * @param {number} value What gear and the other rules give.
 * @param {number|undefined} apart
 * @returns {number}
 */
export const apartBest = (value, apart) => (apart ? Math.max(value, apart) : value);

/**
 * Resistances with the `apart` ones set against them, each the better of the two (p448); a total one ("all") stays so.
 * @param {Record<string, number|"all">} resistances
 * @param {Record<string, number>} apartBy As apartModifiers gives them.
 * @returns {Record<string, number|"all">}
 */
export function withApartResistances(resistances, apartBy) {
	return mapResistances(resistances, apartBy, apartBest);
}

/**
 * Resistances with what the rules give each (RESISTANCE_TARGETS) combined in; one that's total ("all") stays so.
 * @param {Record<string, number|"all">} resistances
 * @param {Record<string, number>} by By derived target.
 * @param {(resistance: number, value: number) => number} combine
 * @returns {Record<string, number|"all">}
 */
function mapResistances(resistances, by, combine) {
	const result = { ...resistances };
	for (const [key, type] of Object.entries(RESISTANCE_TARGETS)) {
		if (by[key] && result[type] !== "all") result[type] = combine(result[type] ?? 0, by[key]);
	}
	return result;
}

/**
 * Resistances with what the `derived` modifiers add to them; one that's total ("all") stays so.
 * @param {Record<string, number|"all">} resistances
 * @param {Record<string, number>} derivedBy As derivedModifiers gives them.
 * @returns {Record<string, number|"all">}
 */
export function withRuleResistances(resistances, derivedBy) {
	return mapResistances(resistances, derivedBy, (resistance, value) => resistance + value);
}

/* -------------------------------------------- */
/*  Stances, tricks, reactions and actions      */
/* -------------------------------------------- */

/**
 * The weapon group an attack's kind belongs to, for its tricks.
 * @param {string} kind "unarmed", "melee", "hurled", "firearm" or "explosive".
 * @returns {string}
 */
export const trickGroup = (kind) => (kind === "unarmed" || kind === "melee" ? kind : "ranged");

/**
 * The attack actions a trick goes with.
 * @param {object} trick
 * @returns {string[]}
 */
export const trickActionsOf = (trick) => trick.actions ?? ["standardAttack"];

/**
 * The tricks a character's rules offer for an attack: those of the weapon's group that go with the action.
 * @param {object[]} rules
 * @param {object} attack
 * @param {string} attack.kind
 * @param {string|null} [attack.action] Null for every action.
 * @returns {object[]}
 */
export function availableTricks(rules, { kind, action = "standardAttack" }) {
	const group = trickGroup(kind);
	return (rules ?? []).filter((rule) => rule.kind === "trick" && (rule.group ?? "unarmed") === group
		&& (action === null || trickActionsOf(rule).includes(action)));
}

/**
 * Whether an attack card's outcome sets off a reaction.
 * @param {{trigger: string, by?: number}} reaction
 * @param {{success: boolean|null, threat?: boolean, critical?: boolean, result?: number}} outcome
 * @param {number|null} dc
 * @param {{secondHit?: boolean}} [card] What's known of the card beyond its outcome: whether it's the character's second
 *   non-final unarmed hit on its target this round (Brawling Supremacy, p187; module/actions/hit-triggers.js).
 * @returns {boolean}
 */
export function reactionTriggered(reaction, outcome, dc, card = {}) {
	return Object.hasOwn(REACTION_TRIGGERS, reaction.trigger) && REACTION_TRIGGERS[reaction.trigger](reaction, outcome, dc, card);
}

/**
 * The saves a hit forces, worked out for the damage it dealt: each onHit rule's save key, DC and what failing does.
 * @param {object[]} onHit The attack's onHit rules.
 * @param {number} damage What the hit dealt.
 * @returns {{name: string, save: string, dc: number, consequence: object}[]}
 */
export function hitSaves(onHit, damage) {
	return (onHit ?? []).filter((rule) => rule.save).map((rule) => ({
		name: rule.name,
		save: rule.save.key,
		dc: Number(resolveValue(rule.save.dc ?? "10 + @damage", { damage })) || 10,
		consequence: rule.save.consequence
			? { type: rule.save.consequence, name: rule.name }
			: { type: "featCondition", condition: rule.save.condition, rounds: rule.save.rounds ?? "", name: rule.name }
	}));
}

/* -------------------------------------------- */
/*  Checking the data                           */
/* -------------------------------------------- */

/** The fields a grapple trick may carry beyond statuses, damage, a save and Tighten the Noose (M110; module/actions/grapple.js). */
export const GRAPPLE_TRICK_FIELDS = Object.freeze(["coupPinned", "suffocate", "sleeper", "attributeDamage", "jointLock"]);

/**
 * What's wrong with a grapple trick's own fields (p187–191; M110): a Coup de Grace on the pinned opponent (Death Grip,
 * Back Breaker, with `time` "free" for Back Breaker's), suffocation until the pin ends (Breathtaking Hold), Sleeper Hold's
 * growing save, Bone Grind's attribute point and Joint Lock's escape penalty.
 * @param {object} rule
 * @returns {string[]}
 */
function grappleTrickProblems(rule) {
	const problems = [];
	const used = GRAPPLE_TRICK_FIELDS.filter((key) => rule[key] !== undefined);
	if (used.length && rule.group !== "grapple") problems.push(`only a grapple trick has ${used.join(", ")}`);
	for (const key of ["coupPinned", "suffocate", "jointLock"]) if (rule[key] !== undefined && rule[key] !== true) problems.push(`${key} is true or left out`);
	if ((rule.coupPinned || rule.suffocate) && rule.needs !== "opponentPinned") problems.push("a Coup de Grace or suffocation needs a pinned opponent");
	if (rule.sleeper !== undefined && rule.sleeper !== true) problems.push("sleeper is true or left out");
	const damage = rule.attributeDamage;
	if (damage !== undefined && !(Array.isArray(damage?.choose) && damage.choose.length && damage.choose.every((key) => ["str", "dex", "con", "int", "wis", "cha"].includes(key))
		&& (damage.amount === undefined || (Number.isInteger(damage.amount) && damage.amount > 0)))) problems.push("an attributeDamage chooses attributes and a whole amount");
	return problems;
}

/**
 * What's wrong with a trick made with a maneuver (module/rules/maneuvers.js ManeuverTrick): what its win does, what a
 * loss spares, its bonus with the check and how often it may be used.
 * @param {object} rule
 * @returns {string[]}
 */
function maneuverTrickProblems(rule) {
	const problems = [];
	const withManeuver = (rule.actions ?? []).some((action) => MANEUVER_KEYS.includes(action));
	if ((rule.win || rule.spare || rule.modifier != null || rule.oncePerOpponent) && !withManeuver) problems.push("only a maneuver's trick has a win, spare, modifier or once-per-opponent");
	for (const key of Object.keys(rule.win ?? {})) if (!TRICK_WIN_KEYS.includes(key)) problems.push(`unknown trick win ${key}`);
	if (rule.win?.damage && rule.win.damage.from !== "unarmed") problems.push("a maneuver trick deals unarmed damage");
	if (rule.win?.save && !["fortitude", "reflex", "will"].includes(rule.win.save.key)) problems.push(`unknown save ${rule.win.save.key}`);
	const self = rule.win?.self;
	if (self && (typeof self !== "object" || Array.isArray(self) || ![self.add ?? [], self.remove ?? []].every(Array.isArray))) {
		problems.push("a trick's self is {add, remove}, lists of statuses");
	}
	for (const key of Object.keys(rule.spare ?? {})) if (!["lose", "critLose"].includes(key) || !Array.isArray(rule.spare[key])) problems.push(`odd spare ${key}`);
	if (rule.modifier != null && !Number.isInteger(rule.modifier)) problems.push("a trick's modifier is a whole number");
	if (rule.oncePerOpponent != null && rule.oncePerOpponent !== "combat") problems.push(`odd once-per-opponent ${rule.oncePerOpponent}`);
	// A Threaten trick that reaches an opponent the character hasn't hurt (One Warning, p189; M77 review).
	if (rule.unhurt !== undefined && !(rule.unhurt === true && (rule.actions ?? []).includes("threaten"))) problems.push("only a Threaten's trick reaches the unhurt");
	return problems;
}

/**
 * What's wrong with a trick's M69 fields: its move before the attack (`moveFirst`, p181, p187, p189), the statuses its
 * target must have (`against`: One Finger's flat-footed, p190), and a Coup de Grace on a sprawled target
 * (`coupSprawled`: Curb Stomp, p187).
 * @param {object} rule
 * @returns {string[]}
 */
function styleTrickProblems(rule) {
	const problems = [];
	const move = rule.moveFirst;
	if (move !== undefined) {
		if (typeof move !== "object" || move === null) problems.push("moveFirst is {feet|speed, toward, through}");
		else {
			if (!move.speed && !(Number.isInteger(move.feet) && move.feet > 0 && move.feet % 5 === 0)) problems.push("a move first goes the Speed or feet, in 5s");
			if (move.toward !== undefined && !(Number.isInteger(move.toward) && move.toward > 0 && move.toward % 5 === 0)) problems.push("toward is feet, in 5s");
		}
	}
	if (rule.against !== undefined && !(Array.isArray(rule.against) && rule.against.length && rule.against.every((key) => typeof key === "string"))) {
		problems.push("against lists the statuses a target needs");
	}
	if (rule.coupSprawled !== undefined && (rule.coupSprawled !== true || !trickActionsOf(rule).includes("coupDeGrace"))) {
		problems.push("coupSprawled goes on a Coup de Grace trick");
	}
	// Clobber is a melee weapon's trick made with the Grapple action (Battering Blows, p178; M90).
	if (rule.clobber !== undefined && (rule.clobber !== true || rule.group !== "melee" || !trickActionsOf(rule).includes("grapple"))) {
		problems.push("clobber goes on a melee weapon's Grapple trick");
	}
	return problems;
}

/** How long a class ability's helpers stay (module/actions/companions.js). */
const CALL_IN_LASTS = Object.freeze(["scene", "nextScene", "mission"]);

/** The packs a free pick may come from (module/actions/origin-rules.js). */
export const FREE_PICK_PACKS = Object.freeze(["armor", "gear", "weapons", "gadgets"]);

/**
 * What's wrong with an action's free pick: the item an origin hands out without
 * a Request check or a pick spent (p20). It names an entry by `name` and
 * `caliber`, or lets the player choose a weapon by `kind` (or armor, kind
 * "armor") up to `maxCaliber`.
 * @param {object} pick
 * @returns {string[]}
 */
function freePickProblems(pick) {
	const problems = [];
	// One pack, or several (Wildcard Gear's gear, weapons and gadgets, p41; M107).
	const packs = [pick.packs ?? pick.pack].flat();
	for (const pack of packs) if (!FREE_PICK_PACKS.includes(pack)) problems.push(`unknown free pick pack ${pack}`);
	// What's chosen among (M107): gear pick categories, named items, a kit's grade.
	const among = pick.kind || pick.categories || pick.names || pick.kitGrade;
	if (!pick.name && !among) problems.push("a free pick names an item or a kind to choose from");
	if (pick.name && !(Number(pick.caliber) >= 1) && !pick.atMission) problems.push("a named free pick needs its caliber");
	// A formula, such as the stage (Armor Use, p51), is worked out as the rule is; the mission's Caliber as it's taken.
	if (among && !pick.upToMission && !pick.kitGrade && !(Number(pick.maxCaliber) >= 1) && !String(pick.maxCaliber ?? "").startsWith("@")) problems.push("a chosen free pick needs a maximum caliber");
	if ((pick.kind === "armor") !== (pick.pack === "armor") && pick.kind) problems.push("armor comes from the armor pack, and only armor");
	for (const size of [pick.maxSize ?? []].flat()) if (!(size in SIZES)) problems.push(`unknown free pick size ${size}`);
	return problems;
}

/**
 * What's wrong with a rule, if anything, for the pack tests.
 * @param {object} rule
 * @param {object} [owner] The feat, ability or origin: its option keys.
 * @param {string[]} [owner.options]
 * @returns {string[]} Problems, empty when it's fine.
 */
export function ruleProblems(rule, { options = [] } = {}) {
	const problems = [];
	if (!RULE_KINDS.includes(rule?.kind)) return [`unknown kind ${rule?.kind}`];
	if (rule.option && !options.includes(rule.option)) problems.push(`unknown option ${rule.option}`);
	for (const key of Object.keys(rule.when ?? {})) if (!CONDITION_KEYS.includes(key)) problems.push(`unknown condition ${key}`);
	// A weapon condition's keys, and an armed one given as an object (module/rules/feat-conditions.js weaponMatches).
	if (rule.when?.weapon !== undefined) problems.push(...weaponConditionProblems(rule.when.weapon));
	if (rule.when?.armed && typeof rule.when.armed === "object" && !Array.isArray(rule.when.armed)) problems.push(...weaponConditionProblems(rule.when.armed));
	if (["ask", "settledBy", "likely"].some((key) => rule.when?.[key] !== undefined) && !rule.text) problems.push("an asked rule needs text");
	if (rule.uses && (!USE_PERIODS.includes(rule.uses.per) || rule.uses.max == null)) problems.push("uses need a period and a max");
	if (rule.uses && !rule.text) problems.push("a rule with uses needs text");
	// A round's cap on uses counted over a longer period, shared by a roundPool (Contempt, Surge of Speed; M74).
	if (rule.uses?.round !== undefined && !(Number.isInteger(rule.uses.round) && rule.uses.round > 0 && rule.uses.per !== "round")) {
		problems.push("uses.round caps a longer period's uses, a whole number a round");
	}
	if (rule.uses?.roundPool !== undefined && !(typeof rule.uses.roundPool === "string" && rule.uses.round)) problems.push("a roundPool shares a uses.round");
	problems.push(...strikeProblems(rule));
	problems.push(...closeCombatProblems(rule));
	switch (rule.kind) {
		case "modifier":
			if (!MODIFIER_ROLLS.includes(rule.roll)) problems.push(`unknown roll ${rule.roll}`);
			if (rule.field && !MODIFIER_FIELDS.includes(rule.field)) problems.push(`unknown field ${rule.field}`);
			if (rule.type && !(rule.type in MODIFIER_TYPES)) problems.push(`unknown modifier type ${rule.type}`);
			// "@pick" is a gadget Mechanism's choice, made when it's requested (module/rules/gear-rules.js heldGear).
			if (rule.roll === "derived" && !DERIVED_TARGETS.includes(rule.target) && rule.target !== "@pick") problems.push(`unknown derived target ${rule.target}`);
			if (rule.value == null) problems.push("a modifier needs a value");
			break;
		case "effect":
			if (!EFFECT_KEYS.includes(rule.key)) problems.push(`unknown effect ${rule.key}`);
			// A re-roll's price in dice, and whether only a failure that isn't an error may take it (M68).
			if (rule.key === "reroll" && (typeof rule.value !== "object" || !(Number.isInteger(rule.value?.dice ?? 0) && (rule.value?.dice ?? 0) >= 0))) {
				problems.push("a reroll's value is {dice, failedOnly}");
			}
			if (rule.key === "reroll" && !rule.uses) problems.push("a reroll needs uses");
			// The sense penalties a feat halves (M75).
			if (rule.key === "senseHalved" && !(Array.isArray(rule.value) && rule.value.length && rule.value.every((key) => HALVED_SENSES.includes(key)))) {
				problems.push(`senseHalved names some of ${HALVED_SENSES.join(", ")}`);
			}
			// The check and bonus type a teammate's bonus reaches (M77).
			if (rule.key === "teamCheck" && !(rule.team?.type in MODIFIER_TYPES && (rule.team.skill || rule.team.check))) {
				problems.push("a teamCheck's team names a skill or check and a modifier type");
			}
			break;
		case "note":
			if (!rule.text) problems.push("a note needs text");
			break;
		case "stance":
		case "trick":
		case "action":
			if (!rule.key) problems.push(`${rule.kind} needs a key`);
			if (!rule.text) problems.push(`${rule.kind} needs text`);
			if (rule.kind === "trick" && rule.group && !TRICK_GROUPS.includes(rule.group)) problems.push(`unknown trick group ${rule.group}`);
			if (rule.kind === "trick" && rule.needs && !GRAPPLE_NEEDS.includes(rule.needs)) problems.push(`unknown grapple need ${rule.needs}`);
			if (rule.kind === "trick") problems.push(...maneuverTrickProblems(rule), ...styleTrickProblems(rule), ...grappleTrickProblems(rule));
			// The attacks a stance keeps (p178, p185), and what ends it in place of the book's statuses (Prone Stance, p190).
			if (rule.kind === "stance" && rule.attacks && !["melee", "unarmed"].includes(rule.attacks)) problems.push(`unknown stance attacks ${rule.attacks}`);
			if (rule.kind === "stance" && rule.endsOn && !Array.isArray(rule.endsOn)) problems.push("a stance's endsOn is a list of statuses");
			// The mark a round in the stance with no attack check sets for the next round (Intense Stance, p182; M111).
			if (rule.idleMark !== undefined && (rule.kind !== "stance" || typeof rule.idleMark !== "string" || !rule.idleMark)) problems.push("idleMark is a stance's mark key");
			// What a stance does to the character's numbers and conditions while held is a rule with a `stance` condition, such
			// as the sprawlProne effect. What it limits, the movement and checks made in it, are the stance's own fields, read
			// with the stance by module/rules/style-moves.js: `speedMax`, and since M69 no Run in it (Guard and Open Stance,
			// p190–191), bonus 5-ft. steps a round (Coiled Stance's 2, p187), and the checks it rules out (Guard Stance's
			// Acrobatics/Tumble).
			if (rule.kind === "stance" && rule.sprawlProne !== undefined) problems.push("sprawlProne is an effect with a stance condition");
			if (rule.kind === "stance" && rule.noRun !== undefined && rule.noRun !== true) problems.push("noRun is true or left out");
			if (rule.kind === "stance" && rule.steps !== undefined && !(Number.isInteger(rule.steps) && rule.steps > 1)) problems.push("a stance's steps are a whole number past 1");
			if (rule.kind === "stance" && rule.bars !== undefined && !(Array.isArray(rule.bars) && rule.bars.length && rule.bars.every((key) => typeof key === "string"))) {
				problems.push("a stance's bars are skill or check keys");
			}
			if (rule.kind === "action" && rule.duration && !DURATIONS.includes(rule.duration)) problems.push(`unknown duration ${rule.duration}`);
			// An automatic disposition shift is a grade or two either way (p459).
			if (rule.kind === "action" && rule.shift != null && ![-2, -1, 1, 2].includes(rule.shift)) problems.push(`odd shift ${rule.shift}`);
			// A shift that lasts the scene or mission, and the best grade it may reach (Doublespeak's Supportive, p35).
			if (rule.kind === "action" && rule.shiftLasts && !["scene", "mission"].includes(rule.shiftLasts)) problems.push(`odd shift duration ${rule.shiftLasts}`);
			if (rule.kind === "action" && rule.shiftCap && !DISPOSITION_ORDER.includes(rule.shiftCap)) problems.push(`unknown grade ${rule.shiftCap}`);
			// Action dice the action costs (Doublespeak's 1, p35).
			if (rule.kind === "action" && rule.dice != null && !(Number.isInteger(rule.dice) && rule.dice > 0)) problems.push("an action's dice are a whole number");
			// M96: what an action makes, Animal Partner's or Personal Lieutenant's (p203, p206; module/actions/partners.js).
			if (rule.kind === "action" && rule.partner != null && !["animal", "lieutenant"].includes(rule.partner)) problems.push(`unknown partner ${rule.partner}`);
			if (rule.kind === "action" && rule.hint != null && !["number", "string"].includes(typeof rule.hint)) problems.push("a hint gives a number of dice");
			if (rule.kind === "action" && rule.freePick) problems.push(...freePickProblems(rule.freePick));
			// M73: what follows the status the action sets or boosts with (a rage's exhaustion), a status it ends early, and a
			// score it raises for a while (Mental Leap) (module/actions/endurance.js).
			if (rule.kind === "action" && rule.after !== undefined && (!validAftermath(rule.after) || !(rule.status || rule.boost))) {
				problems.push("an action's after is {status, per} on one that sets a status");
			}
			if (rule.kind === "action" && rule.ends !== undefined && typeof rule.ends !== "string") problems.push("an action ends one status");
			if (rule.kind === "action" && rule.boost !== undefined && (!rule.boost.status || !(rule.boost.rounds > 0)
				|| !(rule.boost.attributes ?? []).length || rule.value == null)) problems.push("a boost needs a status, rounds, attributes and a value");
			// A temporary feat of a tree for the mission (p31), helpers called in (p44, p48, p53, p79), and the conflict a
			// move is made in (p48, p50).
			if (rule.kind === "action" && rule.temporaryFeat && !FEAT_TREES.includes(rule.temporaryFeat.tree)) problems.push(`unknown feat tree ${rule.temporaryFeat.tree}`);
			if (rule.kind === "action" && rule.callIn && (!rule.callIn.npc || !CALL_IN_LASTS.includes(rule.callIn.lasts ?? "nextScene"))) {
				problems.push("helpers called in need an NPC and how long they stay");
			}
			// M87: Backup's friend (p37) and a new security detail (p79).
			if (rule.kind === "action" && rule.backup !== undefined && rule.backup?.stage == null) problems.push("backup needs a stage");
			if (rule.kind === "action" && rule.replaceDetail !== undefined && !rule.replaceDetail?.of) problems.push("a new detail names the action that brought the first");
			// M104: Orders' synergy (p42) and Status Quo's standard NPCs (p69), both counts.
			if (rule.kind === "action" && rule.orders !== undefined && rule.orders?.bonus == null) problems.push("orders need a bonus");
			if (rule.kind === "action" && rule.statusQuo !== undefined && rule.statusQuo?.standard == null) problems.push("status quo needs its standard NPCs' count");
			// M88: Quake Strike's sweep of maneuvers (p68), the cyclone attack's stage (p80) and the lecture (p87).
			if (rule.kind === "action" && rule.sweep !== undefined && !MANEUVER_KEYS.includes(rule.sweep?.maneuver)) problems.push("a sweep names its maneuver");
			if (rule.kind === "action" && rule.cyclone !== undefined && rule.cyclone?.stage == null) problems.push("a cyclone needs a stage");
			// M91: Sources' Request through informants (p47).
			if (rule.kind === "action" && rule.sources !== undefined && (rule.sources?.stage == null || rule.sources?.level == null)) {
				problems.push("sources needs a stage and a level");
			}
			// Marks an action is or isn't: a lecture; Total Control's Caliber rise (p211; M91); cleaning a Possession whose
			// Clean and Polished lapsed (p199; M92); an action taken only in the Intel Phase (Custom 'Ware, Field Test, p37,
			// p77), Field Test's picks under test and Assembly's build (p77; M93).
			for (const field of ["lecture", "caliberRise", "polish", "intelPhase", "fieldTest", "assemble"]) {
				if (rule.kind === "action" && rule[field] !== undefined && rule[field] !== true) problems.push(`${field} is true or left out`);
			}
			if ((rule.sweep || rule.cyclone || rule.lecture) && rule.time !== SWEEP_TIME) problems.push("a sweep, a cyclone or a lecture is a full action");
			if (rule.kind === "action" && rule.conflict && !(MOVE_ALSO[rule.conflictMove]?.includes(rule.conflict))) {
				problems.push(`no move is made in ${rule.conflict}`);
			}
			// A boost to one of the character's items for a while: a computer or cover identity, for a scene or mission
			// (module/rules/gear-feats.js BOOST_PERIODS).
			if (rule.kind === "action" && rule.boostItem && (!["computer", "coverIdentity"].includes(rule.boostItem.kind)
				|| !["scene", "mission"].includes(rule.boostItem.per))) problems.push("a boosted item needs a kind and a period");
			if (rule.kind === "action" && rule.pockets != null && !(Number(rule.pockets?.bonus) > 0)) problems.push("pockets need a bonus");
			// A Black Cat's targets: how many opponents it may curse, a number or formula (p191; module/actions/black-cat.js).
			if (rule.kind === "action" && rule.curse != null && !["number", "string"].includes(typeof rule.curse)) problems.push("a curse names how many it targets");
			// A dodge bonus for 1 full round, against everyone or the targeted opponent, and a change to the count with it
			// (Dueling Basics, Mobile Defense, p177, p180; module/actions/stance-moves.js).
			if (rule.kind === "action" && rule.dodge && (!(Number(rule.dodge.value) > 0) || !["all", "target"].includes(rule.dodge.against))) {
				problems.push("a dodge needs a value and whom it's against");
			}
			if (rule.kind === "action" && rule.initiative != null && !Number.isInteger(rule.initiative)) problems.push("an action's initiative is a whole number");
			if (["action", "stance"].includes(rule.kind) && !rule.label && rule.text?.length > LABEL_LENGTH) problems.push(`a long ${rule.kind} needs a label`);
			if (rule.label?.length > LABEL_LENGTH) problems.push("a label should be a few words");
			break;
		case "tradeoff":
			if (!rule.text) problems.push("a tradeoff needs text");
			if (rule.max == null) problems.push("a tradeoff needs a max");
			if (rule.trade !== undefined && rule.trade !== "sneak") problems.push(`unknown trade ${rule.trade}`);
			break;
		case "onHit":
			if (!rule.text) problems.push("an onHit needs text");
			if (rule.save && !["fortitude", "reflex", "will"].includes(rule.save.key)) problems.push(`unknown save ${rule.save.key}`);
			// A push of so many feet, or 1d4 subdual when it's blocked (p180); `pushOnce` pushes a target once a round
			// (Hurricane Kick, p187).
			if (rule.push != null && !(Number.isInteger(rule.push) && rule.push > 0 && rule.push % 5 === 0)) problems.push("a push is feet, in 5s");
			// A temporary point off an attribute the attacker picks until the scene ends (Atemi, p190).
			if (rule.attributeHit && !(Array.isArray(rule.attributeHit.choose) && rule.attributeHit.choose.length && rule.attributeHit.choose.every((key) => ["str", "dex", "con", "int", "wis", "cha"].includes(key)))) problems.push("an attributeHit chooses attributes");
			break;
		case "reaction":
			if (!Object.hasOwn(REACTION_TRIGGERS, rule.trigger)) problems.push(`unknown trigger ${rule.trigger}`);
			if (!rule.text) problems.push("a reaction needs text");
			// What pressing it does in place of a final attack (module/actions/stance-moves.js): a shift, a free maneuver,
			// or the attack's damage turned on the attacker (Hand of God, p190).
			if (rule.shift && !SHIFT_KINDS.includes(rule.shift)) problems.push(`unknown shift ${rule.shift}`);
			if (rule.maneuver && !REACTION_MANEUVERS.includes(rule.maneuver)) problems.push(`unknown maneuver ${rule.maneuver}`);
			if ((rule.shift || rule.maneuver || rule.turnDamage) && rule.attack !== false) problems.push("a shift, maneuver or turned damage makes no attack");
			// The Chance feats' reactions (p192; M110; module/actions/chance.js): the hit misses (Lucky Break), a die's odd
			// roll makes it miss (Peculiar Dodge), or the attacker's die makes the target discard (Misfortune).
			for (const key of ["forceMiss", "dodgeRoll"]) {
				if (rule[key] !== undefined && (rule[key] !== true || rule.side !== "target" || rule.attack !== false)) problems.push(`${key} is the target's, and makes no attack`);
			}
			if (rule.discard !== undefined && !(Number.isInteger(rule.discard) && rule.discard > 0 && rule.attack === false && rule.trigger === "threat" && (rule.side ?? "attacker") === "attacker")) {
				problems.push("a discard is whole dice, the attacker's on a threat, and makes no attack");
			}
			// Bonus action dice it earns, taking its time (Strut, p68; module/actions/hit-triggers.js).
			if (rule.gainDice != null && !(Number.isInteger(rule.gainDice) && rule.gainDice > 0 && rule.attack === false)) problems.push("a reaction gains whole dice, and makes no attack");
			if (rule.time != null && !["free", "half", "full"].includes(rule.time)) problems.push(`odd reaction time ${rule.time}`);
			// An opponent coming near is read from the map, not an attack card: the holder's final attack (Striking Stance, p181).
			if (rule.trigger === "approach" && (rule.attack === false || rule.side)) problems.push("an approach reaction is the holder's final attack");
			if (rule.cleave !== undefined && (rule.cleave !== true || rule.attack === false)) problems.push("cleave marks a reaction's final attack");
			break;
	}
	if (typeof rule.value === "string" && !/^[\d\s@a-zA-Z.+\-*/(),{}]+$/.test(rule.value)) problems.push(`odd formula ${rule.value}`);
	return problems;
}
