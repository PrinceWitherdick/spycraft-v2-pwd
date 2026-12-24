/**
 * Conditions (p342–344) and the two combat stances that change Defense
 * (Fight Defensively and Total Defense, p359, p363). Pure data and functions
 * with no Foundry dependency: the system registers each entry as a status
 * effect, and the data models read an actor's statuses back through
 * `conditionModifiers`. Page numbers are PDF page indexes (printed page + 2).
 *
 * The effects of all conditions stack unless a rule says otherwise (p342).
 * A condition that "operates identically to" another implies it here, so
 * shaken IV carries shaken III, II and I with it.
 */

import { DEFENSE_BOOST } from "./action-dice.js";
import { SMASH_DEFENSE } from "./vehicles.js";
import { SYSTEM_PATH } from "../system-id.js";

/**
 * A picture of the system's own for a condition that core's icons/svg has none distinct for, in
 * assets/icons/conditions (drawn by scripts/condition-icons.js; M155).
 * @param {string} name The file's name without `.svg`.
 * @returns {string}
 */
export const conditionIcon = (name) => `${SYSTEM_PATH}/assets/icons/conditions/${name}.svg`;

/** What a Black Cat's curse adds to its targets' error ranges (p191). */
export const BLACK_CAT_ERROR = 2;

/**
 * Cheap Shot (p357): −4 to attack; a hit costs the target −2 with one attribute's checks or −10 ft. Speed, until the
 * scene ends or a Fortitude save at DC 20, 2 lower a minute since, tried once a minute. One lands on a character a
 * scene. Here rather than in combat.js, which re-exports it, because the conditions it makes are registered below.
 */
export const CHEAP_SHOT = Object.freeze({ attack: -4, checks: -2, speed: -10, save: "fortitude", dc: 20, perMinute: 2 });

/** What a Cheap Shot may aim at: an attribute, or Speed (p357). */
export const CHEAP_SHOT_WEAKNESSES = Object.freeze(["str", "dex", "con", "int", "wis", "cha", "speed"]);

/**
 * The status a Cheap Shot at a weakness gives.
 * @param {string} weakness One of CHEAP_SHOT_WEAKNESSES.
 * @returns {string}
 */
export const cheapShotStatus = (weakness) => `cheapShot${weakness.charAt(0).toUpperCase()}${weakness.slice(1)}`;

/** Every Cheap Shot status. */
export const CHEAP_SHOT_STATUSES = Object.freeze(CHEAP_SHOT_WEAKNESSES.map(cheapShotStatus));

/**
 * The Fortitude save's DC that shakes off a Cheap Shot (p357): 20, less 2 for each whole minute since it landed.
 * @param {number} seconds Game time since the Cheap Shot.
 * @returns {number}
 */
export const cheapShotDc = (seconds) => Math.max(0, CHEAP_SHOT.dc - CHEAP_SHOT.perMinute * Math.floor(Math.max(0, seconds) / 60));

/**
 * The combat actions a held or pinned character can't take: all but the grapple check to break free and free actions
 * (p344; M150). By ACTIONS key (module/rules/combat.js); attacks are ruled out by `attackLimits`.
 */
const HELD_BARS = Object.freeze(["aim", "anticipate", "brace", "diversion", "jointAction", "ready", "refresh", "regroup", "standOff",
	"standardMove", "bullRush", "crouch", "draw", "dropProne", "feint", "reload", "run", "standUp", "tire", "totalDefense", "withdraw"]);

/**
 * The combat actions a paralyzed character can't take: everything that moves the body. Purely mental ones (Anticipate,
 * Regroup, Refresh, Delay, Press) are left (p344; M150).
 */
const PARALYZED_BARS = Object.freeze(["aim", "brace", "diversion", "jointAction", "ready", "standOff", "dropReadyItem",
	"standardMove", "bullRush", "crouch", "draw", "dropProne", "feint", "reload", "run", "standUp", "tire", "totalDefense", "withdraw"]);

/** A sleeping character takes only passive actions (p344; M150): none of the combat actions. */
const SLEEPING_BARS = Object.freeze([...new Set([...PARALYZED_BARS, ...HELD_BARS, "delay", "press"])]);

/**
 * Every condition, by the status id it's registered under.
 * - `img`: the token icon, from Foundry's own set, or the system's own where it has none distinct (conditionIcon).
 * - `implies`: conditions that come with it.
 * - `effects`: its numbers, as `conditionModifiers` adds them up:
 *   - `attributes`: changes to attribute scores;
 *   - `attack`, `meleeAttack`: penalties with every attack check, or melee ones;
 *   - `skill`: with every skill check; `skillAttributes`: with skill checks by key attribute;
 *   - `save`: with every saving throw; `saves`: with particular ones;
 *   - `damage`: with damage rolls; `initiative`: with Initiative checks;
 *   - `error`: added to the error range of every check, attacks included; `threatCost`: action dice more to activate
 *     each threat (a Black Cat's curse and Tough Luck's, p191, p193);
 *   - `tags`/`caps`: modifiers and result cap changes for skill checks with a tag;
 *   - `aimedCaps`: result cap changes for skill checks with a tag that others aim at this character;
 *   - `attackLimits`: attacks ruled out, as `{only, reason, trapped}`: only the actions listed may be made, for the
 *     reason (a key under spycraft.combat), and with `trapped` only while the character can't move;
 *   - `targetDefense`: what every target of this character's attacks adds to Defense;
 *   - `attackers`: bonuses opponents gain against this character, by kind of attack;
 *   - `dodge`: a dodge bonus to Defense; `defense`: a bonus to Defense that being vulnerable doesn't take away;
 *   - `fluid`: a fluid Initiative modifier each round (Table 5.2); `speed`: feet added to Speed, before halving;
 *   - `loseDexUnder`: the Dex bonus to Defense is lost unless the character has `ranks` in `skill`, and damage calls
 *     for that skill's `check` again at DC +5 (balancing, climbing, swimming; p108, p115, p120);
 *   - flags: `vulnerable`, `speedHalf`, `noTake`, `noActions`, `halfSkills`, `noSkills`, `loseDex` (the Dex bonus to
 *     Defense goes outright, a failed Tumble, p111);
 *   - `diceSurcharge`: extra action dice for any action die benefit (Infinity: none may be spent);
 *   - `noChecks`: skill checks ruled out, by the check's key (enraged's Tumble);
 *   - `barredActions`: combat actions ruled out, by ACTIONS key (enraged's Withdraw);
 *   - `finalAttacks`: the most final attacks a round (nauseated's 1); `noHold`: nothing may be held;
 *   - `rage`: whom an enraged character must attack, the nearest "opponent" or, frenzied, "character".
 * - `overlay`: the token shows it over its whole image.
 * - `notCondition`: a stance, a catch phrase, breathing gear or a marker of the system's, which Regroup and
 *   Refresh don't count as a condition (p361).
 */
export const CONDITIONS = Object.freeze({
	baffled: { img: "icons/svg/card-joker.svg", effects: { halfSkills: true } },
	bleeding: { img: "icons/svg/blood.svg", effects: { fluid: -1 } },
	blinded: {
		img: "icons/svg/blind.svg",
		implies: ["vulnerable"],
		// Table 5.14 adds the −8 with Vision checks and the target's +8 Defense (p353).
		effects: { tags: { VIS: -8 }, caps: { VIS: -20 }, targetDefense: 8, attackers: { all: 2 }, speedHalf: true }
	},
	// A bound character can't use their hands, though they can still kick (p342, p360).
	bound: {
		img: "icons/svg/padlock.svg",
		implies: ["entangled", "helpless"],
		effects: { noTags: ["GSP", "HDO"], immobile: true, attackLimits: [{ only: ["kick"], reason: "boundHands" }] }
	},
	buried: { img: "icons/svg/ruins.svg", effects: { immobile: true } },
	crouched: { img: "icons/svg/down.svg", effects: { speedHalf: true, attackers: { rangedFar: -1 } } },
	dazed: { img: "icons/svg/aura.svg", effects: { noActions: true } },
	dead: { img: "icons/svg/skull.svg", overlay: true, implies: ["helpless"], effects: { noActions: true } },
	// A Language check aimed at a deafened character has its result cap 20 lower (p342).
	deafened: { img: "icons/svg/deaf.svg", effects: { tags: { HER: -8 }, caps: { HER: -10 }, aimedCaps: { LNG: -20 } } },
	destroyed: { img: "icons/svg/explosion.svg", overlay: true, implies: ["dead"] },
	drained: { img: "icons/svg/degen.svg" },
	// Every Dex- and Wis-based check: skill checks and the attacks keyed to them (p343).
	drunk: { img: "icons/svg/tankard.svg", effects: { skillAttributes: { dex: -2, wis: -2 }, attackAttributes: { dex: -2, wis: -2 } } },
	dying: { img: "icons/svg/hazard.svg", implies: ["unconscious"] },
	// No Tumble, Concentration or Language checks, nor Regroup, Refresh or Withdraw; attacks only on the nearest
	// opponent (p343, module/actions/condition-play.js). Fight Defensively is an attack's trick, which the attack
	// refuses (module/rules/condition-play.js rageAttackProblem).
	enraged: {
		img: "icons/svg/fire.svg",
		effects: { noTags: ["CNC", "LNG"], noChecks: ["tumble"], barredActions: ["regroup", "refresh", "withdraw"], rage: "opponent" }
	},
	// No Refresh, Regroup, Run, Jump or Tumble (p343).
	entangled: {
		img: "icons/svg/net.svg",
		effects: { attack: -2, skillAttributes: { dex: -4 }, speedHalf: true, noRun: true, noChecks: ["jump", "tumble"], barredActions: ["refresh", "regroup"] }
	},
	exhausted: {
		img: "icons/svg/downgrade.svg",
		effects: { attributes: { str: -6, dex: -6 }, speedHalf: true, fluid: -10, noRun: true }
	},
	fatigued: { img: "icons/svg/leg.svg", effects: { attributes: { str: -2, dex: -2 }, fluid: -3, noRun: true } },
	fixated: { img: "icons/svg/eye.svg" },
	// Flanking is between attacker, target and teammate, so the attack works it out from where they stand (p343);
	// the status marks it where the map can't show it, and ticks the attack's flanking box.
	flanked: { img: "icons/svg/thrust.svg" },
	flatFooted: { img: "icons/svg/dice-target.svg", implies: ["vulnerable"] },
	// Enraged, but attacking the nearest character of any side (p344).
	frenzied: { img: "icons/svg/fire-shield.svg", implies: ["enraged"], effects: { rage: "character" } },
	frightened: { img: "icons/svg/cowled.svg" },
	// A held character may only try to break free (p344).
	held: {
		img: "icons/svg/card-hand.svg",
		implies: ["vulnerable"],
		effects: { immobile: true, attackLimits: [{ only: ["grapple"], reason: "heldOnly" }], barredActions: [...HELD_BARS] }
	},
	// Any attack from within Melee Range gains +4 against a helpless character (p344).
	helpless: { img: "icons/svg/statue.svg", implies: ["vulnerable"], effects: { attackers: { inMelee: 4 } } },
	hidden: { img: "icons/svg/mystery-man.svg" },
	incompetent: { img: "icons/svg/stoned.svg", effects: { noSkills: true } },
	invisible: { img: "icons/svg/invisible.svg" },
	// No speaking, and no Language checks (p344).
	mute: { img: "icons/svg/silenced.svg", effects: { noTags: ["LNG"] } },
	// 1 half action a round (actionBudget), 1 final attack, and no Concentration checks (p344).
	nauseated: { img: "icons/svg/poison.svg", effects: { noTags: ["CNC"], finalAttacks: 1 } },
	// A paralyzed character may take only mental actions, and can't speak (p344).
	paralyzed: {
		img: "icons/svg/paralysis.svg",
		implies: ["helpless"],
		effects: {
			noAttributes: ["str", "dex"], noTags: ["LNG"], immobile: true, attackLimits: [{ only: [], reason: "paralyzed" }],
			barredActions: [...PARALYZED_BARS]
		}
	},
	pinned: { img: "icons/svg/anchor.svg", implies: ["held"], effects: { attackers: { adjacentMelee: 4 } } },
	// Prone characters may crawl only by the bonus 5-ft. step (p344).
	prone: { img: "icons/svg/falling.svg", effects: { meleeAttack: -2, attackers: { rangedFar: -2 }, crawl: true } },
	reeling: { img: "icons/svg/clockwork.svg" },
	shaken1: { img: conditionIcon("shaken1"), effects: { noTake: true, skillAttributes: { cha: -4, wis: -4 } } },
	shaken2: { img: conditionIcon("shaken2"), implies: ["shaken1"], effects: { diceSurcharge: 1, initiative: -4, fluid: -2 } },
	shaken3: { img: conditionIcon("shaken3"), implies: ["shaken2"], effects: { diceSurcharge: 2, saves: { reflex: -4, will: -4 } } },
	shaken4: { img: conditionIcon("shaken4"), implies: ["shaken3"], effects: { diceSurcharge: Infinity, attack: -4 } },
	sickened: { img: "icons/svg/biohazard.svg", effects: { attack: -2, skill: -2, damage: -2, save: -2 } },
	// A sleeping character takes only passive actions (p344): no moving, attacking or combat action, though the Notice
	// check that wakes them still rolls, so they keep their checks.
	sleeping: {
		img: "icons/svg/sleep.svg",
		implies: ["blinded", "helpless"],
		effects: { immobile: true, attackLimits: [{ only: [], reason: "sleeping" }], barredActions: [...SLEEPING_BARS] }
	},
	// Sprawled characters may only Crouch, Drop Prone or Stand Up, none of which moves them (p344).
	sprawled: { img: "icons/svg/stone-path.svg", implies: ["vulnerable"], effects: { attack: -2, immobile: true } },
	// Stunned and terrified characters hold nothing in their hands (p344).
	stunned: { img: "icons/svg/daze.svg", implies: ["vulnerable"], effects: { noActions: true, noHold: true } },
	// Terrified with nowhere to run, a character may only Fight Defensively or take Total Defense (p344).
	terrified: {
		img: "icons/svg/terror.svg", implies: ["frightened"],
		effects: { noHold: true, attackLimits: [{ only: [], reason: "terrifiedTrapped", trapped: true }] }
	},
	unconscious: { img: "icons/svg/unconscious.svg", implies: ["helpless"], effects: { noActions: true } },
	vulnerable: { img: "icons/svg/target.svg", effects: { vulnerable: true } },
	// Stances rather than conditions, kept here because attackers need to see their Defense.
	fightDefensively: { img: "icons/svg/shield.svg", notCondition: true, effects: { attack: -4, skill: -4, dodge: 2 } },
	totalDefense: { img: "icons/svg/holy-shield.svg", notCondition: true, effects: { dodge: 4 } },
	// Not a condition the book names: −4 with attack and skill checks for a round after failing
	// the save against Cover Fire or moving through Suppressive Fire (p358, p363).
	// Suppressive or Cover Fire's −4 (p358, p363), the system's mark rather than a book condition, so it doesn't bar
	// Regroup or Refresh (M150).
	suppressed: { img: "icons/svg/cancel.svg", notCondition: true, effects: { attack: -4, skill: -4 } },
	// Not a condition the book names: hit by an unarmed attack from someone in Ready Stance, −2 with attack checks
	// until the round ends (p187). The end of the round takes it off (module/documents/combat.js).
	readyStanceHit: { img: "icons/svg/downgrade.svg", notCondition: true, endsWithRound: true, effects: { attack: -2 } },
	// Not a condition the book names: fired tracers this round, so every Notice or Search check to locate them succeeds
	// (p323; M119; module/rules/detection.js detectionAuto). The end of the round takes it off.
	revealedShooter: { img: "icons/svg/sun.svg", notCondition: true, endsWithRound: true },
	// Not a condition the book names: a construct that fails its Damage saves as an item is broken, out of action
	// until repaired with Mechanics, and destroyed at twice as many failures (p449, p226).
	broken: { img: "icons/svg/clockwork.svg", implies: ["helpless"], effects: { noActions: true } },
	// Not a condition the book names: a catch phrase's morale bonus to Defense and Resist checks, twice the
	// Charisma modifier, which attacks and checks read from the character (p408).
	catchPhrase: { img: "icons/svg/sound.svg", notCondition: true },
	// Not a condition the book names: an agent in Test Subject's alternate identity, which raises the DC to see through it
	// by 10 (p27, p448; M138; module/actions/test-subject.js).
	alternateIdentity: { img: "icons/svg/mystery-man.svg", notCondition: true },
	// Not a condition the book names: an action die spent boosting Defense, +2 for as many rounds as it rolls (p64, p399).
	defenseBoost: { img: "icons/svg/upgrade.svg", notCondition: true, effects: { defense: DEFENSE_BOOST } },
	// Not a condition the book names: a chase's Prey spent a Smash point, +4 Defense until the start of their next
	// Initiative Count (p367). It may be on the Prey's vehicle, whose Defense reads it too.
	smashDefense: { img: "icons/svg/wing.svg", notCondition: true, effects: { defense: SMASH_DEFENSE } },
	// Not a condition the book names: firing a weapon on a vehicle's firmpoint exposes the gunner at ½ cover until the
	// start of their next Initiative Count (p295). Attacks read it as cover (module/actions/attack.js targetSituation).
	firmpointGunner: { img: "icons/svg/target.svg", notCondition: true },
	// Not a condition the book names: a passenger who shoots out through a vehicle's firing ports keeps near-total cover,
	// read as ¾, until the start of their next Initiative Count (p297; M146, Q20).
	portGunner: { img: "icons/svg/target.svg", notCondition: true },
	// Not conditions the book names: standing in smoke, by Table 5.14's light, moderate and dense fog or smoke.
	// Vision checks suffer, and an attack into or out of the cloud meets its Defense bonus once, at the thickest
	// smoke either side stands in (p353).
	smokeLight: { img: conditionIcon("smokeLight"), effects: { tags: { VIS: -1 }, smoke: 1 } },
	smokeModerate: { img: conditionIcon("smokeModerate"), effects: { tags: { VIS: -2 }, smoke: 2 } },
	smokeDense: { img: conditionIcon("smokeDense"), effects: { tags: { VIS: -4 }, smoke: 4 } },
	// Not conditions the book names: on fire (p339), holding one's breath (p351), and breathing from a mask or
	// air supply, which ignores smoke and gas (p351). The fire's damage lives on the actor (module/actions/hazards.js).
	burning: { img: "icons/svg/fire.svg" },
	holdingBreath: { img: "icons/svg/windmill.svg", notCondition: true },
	airSupply: { img: "icons/svg/oak.svg", notCondition: true },
	// Underwater (p351): its penalties depend on Athletics ranks, so the rolls work them out (underwaterPenalty). The
	// Hearing-tagged result cap drops by 20 under the water (Table 5.14 †, p353; M115).
	underwater: { img: "icons/svg/waterfall.svg", notCondition: true, effects: { caps: { HER: -20 } } },
	// Not a condition the book names: bracing a firearm, which costs 4 with Reflex saves until the character moves (p356).
	braced: { img: "icons/svg/wall-direction.svg", notCondition: true, effects: { saves: { reflex: -4 } } },
	// Not a condition the book names: working at a check with the Concentration tag, flat-footed the whole time, and
	// interrupted by losing 5 vitality or any wounds (p103, module/actions/concentration.js). It lasts the check's time
	// (rounds in a fight, the game clock otherwise), and never past the scene it began in.
	concentrating: { img: "icons/svg/book.svg", notCondition: true, endsWithScene: true, implies: ["flatFooted"] },
	// Morale effects (p150), not conditions the book names: each lasts until the combat ends or a Morale check succeeds
	// (module/actions/morale.js). Extraction and retreat say where the character must move; a routed one only runs for
	// total cover, and one who surrenders neither attacks nor moves.
	extraction: { img: "icons/svg/door-exit.svg", notCondition: true },
	retreat: { img: "icons/svg/wingfoot.svg", notCondition: true },
	rout: { img: "icons/svg/hazard.svg", notCondition: true, effects: { attackLimits: [{ only: [], reason: "routed" }] } },
	surrender: { img: "icons/svg/tower-flag.svg", notCondition: true, effects: { immobile: true, attackLimits: [{ only: [], reason: "surrendered" }] } },
	// Not conditions the book names: a Cheap Shot's weakness (p357), −2 with every attack and skill check keyed to one
	// attribute, or −10 ft. Speed, until the scene ends or a Fortitude save (module/actions/cheap-shot.js).
	...Object.fromEntries(CHEAP_SHOT_WEAKNESSES.filter((key) => key !== "speed").map((key) => [cheapShotStatus(key), {
		img: conditionIcon(cheapShotStatus(key)), notCondition: true, endsWithScene: true,
		effects: { skillAttributes: { [key]: CHEAP_SHOT.checks }, attackAttributes: { [key]: CHEAP_SHOT.checks } }
	}])),
	[cheapShotStatus("speed")]: { img: conditionIcon(cheapShotStatus("speed")), notCondition: true, endsWithScene: true, effects: { speed: CHEAP_SHOT.speed } },
	// Not conditions the book names (M65; module/actions/hit-triggers.js). An Atemi's temporary point off Str, Dex or Wis
	// until the scene ends (p190), and Undermine's hold on a Taunt's loser, who can't spend action dice (p207). Each
	// effect's own numbers, its `adds` flag, say how much (the attribute, the Cha modifier off Initiative and skills).
	atemi: { img: "icons/svg/pawprint.svg", notCondition: true, endsWithScene: true },
	// Mental Leap's raised score, held in its effect's adds for 10 rounds (p80; module/actions/endurance.js).
	mentalLeap: { img: "icons/svg/upgrade.svg", notCondition: true },
	// No Fear II's stress resistance, for Wis modifier + 1 rounds (p83; M106): the Stuntman's derived rule reads it.
	noFear: { img: "icons/svg/aura.svg", notCondition: true },
	// Fake It's 10 minutes of a skill feigned, +20 with Bluff/Deception to pass as having it (p36; M106).
	fakeIt: { img: "icons/svg/mystery-man.svg", notCondition: true },
	undermined: { img: "icons/svg/sun.svg", notCondition: true, effects: { noDice: true } },
	// Not a condition the book names: beaten by a Taunt, the character must attack the taunter with their next available
	// action (p363; M142). Its `source` flag names the taunter; module/actions/condition-play.js plays it.
	taunted: { img: "icons/svg/sound.svg", notCondition: true },
	// Not a condition the book names (M68; module/actions/black-cat.js): a Black Cat's curse, 2 more error range with
	// every check until the scene ends (p191). Its effect's `adds` carry Tough Luck's dearer threats (p193), and its
	// `by` flag the curser, since nobody bears 2 Black Cats at once.
	blackCat: { img: "icons/svg/card-hand.svg", notCondition: true, endsWithScene: true, effects: { error: BLACK_CAT_ERROR } },
	// Not conditions the book names: off-balance on a narrow or slippery surface, climbing and swimming. Attackers gain
	// +2, the Dex bonus to Defense goes under 5 ranks, and damage calls for the check again at DC +5 (p108, p115,
	// p120; module/actions/body.js).
	balancing: { img: "icons/svg/windmill.svg", notCondition: true, effects: { attackers: { all: 2 }, loseDexUnder: [{ skill: "acrobatics", ranks: 5, check: "balance" }] } },
	climbing: { img: "icons/svg/mountain.svg", notCondition: true, effects: { attackers: { all: 2 }, loseDexUnder: [{ skill: "athletics", ranks: 5, check: "climb" }] } },
	swimming: { img: "icons/svg/waterfall.svg", notCondition: true, effects: { attackers: { all: 2 }, loseDexUnder: [{ skill: "athletics", ranks: 5, check: "swim" }] } },
	// Not conditions the book names (M115; module/actions/environment.js). Treading water: swimming in place, safe for
	// Con hours before the Fortitude saves start, with a Swim check each hour (p120). A stimulant shot's 4 hours, when
	// fatigued and exhausted can't be gained (p285). Euphoria after a long dive below 50 ft.: −4 with Int- and Wis-based
	// skill checks (p352).
	treading: { img: "icons/svg/waterfall.svg", notCondition: true, effects: { attackers: { all: 2 }, loseDexUnder: [{ skill: "athletics", ranks: 5, check: "swim" }] } },
	stimulated: { img: "icons/svg/lightning.svg", notCondition: true },
	euphoric: { img: "icons/svg/daze.svg", notCondition: true, effects: { skillAttributes: { int: -4, wis: -4 } } },
	// Not conditions the book names (M114; module/actions/freeze-up.js, module/actions/body-outcomes.js). Frozen up on a
	// ledge, a wall or in the water at the GC's cost of 2 action dice: no action until steadied or a Resolve/Concentration
	// check succeeds (p108, p116, p120). A failed Tumble's lost Dex bonus to Defense, until the tumbler's next
	// Initiative Count starts (p111).
	frozen: { img: "icons/svg/frozen.svg", notCondition: true, effects: { immobile: true, attackLimits: [{ only: [], reason: "frozen" }] } },
	tumbleFailed: { img: "icons/svg/falling.svg", notCondition: true, effects: { loseDex: true } },
	// Not a condition the book names: an earthquake's penalty with attack checks and Dex-based skill checks while it
	// lasts (Table 7.3, p403; M144). Its effect's `adds` hold the intensity's numbers (quakeAdds), its `fury` flag the
	// intensity, whose save comes again each round (module/actions/events.js).
	quaking: { img: "icons/svg/obelisk.svg", notCondition: true },
	// Not a condition the book names: a flashlight shone in the eyes, −1 with every action with the Vision tag (p214;
	// M145), given for 1 round (module/rules/field-gear.js FLASHLIGHT).
	dazzled: { img: "icons/svg/sun.svg", notCondition: true, effects: { tags: { VIS: -1 } } }
});

/** Shaken I–IV by numeral (p344). */
export const SHAKEN = Object.freeze(["shaken1", "shaken2", "shaken3", "shaken4"]);

/**
 * Whether a character suffers no condition at all, as Regroup and Refresh
 * ask (p361).
 * @param {Iterable<string>} statuses
 * @returns {boolean}
 */
export function freeOfConditions(statuses) {
	return [...(statuses ?? [])].every((id) => !(id in CONDITIONS) || CONDITIONS[id].notCondition);
}

/** Conditions that apply a fluid Initiative modifier once in each round they're present (Table 5.2, p326). */
export const ROUND_CONDITIONS = Object.freeze(Object.keys(CONDITIONS).filter((id) => CONDITIONS[id].effects?.fluid));

/**
 * Whether a condition costs Initiative while it's held (Table 5.2 †): one of
 * ROUND_CONDITIONS, or a shaken numeral, whose II and worse cost 4 when it arrives (p344).
 * @param {string} id
 * @returns {boolean}
 */
export const costsInitiative = (id) => ROUND_CONDITIONS.includes(id) || SHAKEN.includes(id);

/**
 * Every condition a set of statuses amounts to, with those they imply.
 * Unknown ids pass through, so another module's statuses do no harm.
 * @param {Iterable<string>} statuses
 * @param {object} [options]
 * @param {boolean} [options.awake=false] Dying doesn't make the character unconscious (Must Complete the Mission, p69).
 * @returns {Set<string>}
 */
export function expandConditions(statuses, { awake = false } = {}) {
	const result = new Set();
	const add = (id) => {
		if (result.has(id)) return;
		result.add(id);
		for (const implied of CONDITIONS[id]?.implies ?? []) if (!(awake && id === "dying" && implied === "unconscious")) add(implied);
	};
	for (const id of statuses ?? []) add(id);
	return result;
}

/**
 * @typedef {object} ConditionModifiers
 * @property {Record<string, number>} attributes
 * @property {number} attack       With every attack check.
 * @property {number} meleeAttack  With melee and unarmed attack checks, on top of `attack`.
 * @property {number} skill
 * @property {Record<string, number>} skillAttributes
 * @property {number} save
 * @property {Record<string, number>} saves
 * @property {number} damage
 * @property {number} initiative
 * @property {number} speed        Feet added to Speed (a Cheap Shot's −10), before any halving.
 * @property {Record<string, number>} tags
 * @property {Record<string, number>} caps
 * @property {Record<string, number>} aimedCaps Result cap changes for checks others aim at the character, by tag.
 * @property {number} targetDefense
 * @property {number} smoke        The thickest smoke held: its Defense bonus, counted once per attack (Table 5.14).
 * @property {Record<string, number>} attackAttributes With attack checks by key attribute.
 * @property {{all: number, melee: number, ranged: number, adjacentMelee: number, rangedFar: number, inMelee: number}} attackers
 * @property {number} dodge
 * @property {number} defense      A bonus to Defense that being vulnerable leaves alone.
 * @property {number} error        Added to every check's error range (a Black Cat's curse, p191).
 * @property {number} threatCost   Action dice more to activate each threat (Tough Luck, p193).
 * @property {boolean} vulnerable
 * @property {boolean} speedHalf
 * @property {boolean} noTake
 * @property {boolean} noActions
 * @property {boolean} halfSkills
 * @property {boolean} noSkills
 * @property {boolean} immobile    May not move at all.
 * @property {boolean} crawl       May move only by the bonus 5-ft. step.
 * @property {boolean} noRun
 * @property {string[]} noAttributes Key attributes whose checks can't be made (paralyzed's Str and Dex).
 * @property {string[]} noTags     Skill tags whose checks can't be made (bound's Grasp and Hands-On).
 * @property {{only: string[], reason: string, trapped?: boolean}[]} attackLimits The attacks conditions rule out.
 * @property {number} diceSurcharge
 * @property {string[]} noChecks   Checks that can't be made, by key (enraged's and entangled's Tumble).
 * @property {string[]} barredActions Combat actions that can't be taken, by ACTIONS key.
 * @property {Record<string, string>} [barredWhy] The warning's localization key for a barred action, when its source
 *   names one (Flight, rules/gadgets.js withGadgetFlight); otherwise the condition's.
 * @property {boolean} [halveDodge] The character's own dodge bonus is halved, rounded down (Flight, p281).
 * @property {number} [footRatings] Acceleration and Turning on foot, set outright (Flight's 4, p281).
 * @property {number} finalAttacks The most final attacks a round; Infinity for no limit.
 * @property {boolean} noHold      Nothing may be held in the hands (stunned, terrified).
 * @property {boolean} noDice      No action dice may be spent (undermined, p207).
 * @property {boolean} loseDex     The Dex bonus to Defense is lost outright (a failed Tumble, p111).
 * @property {"opponent"|"character"|null} rage Whom an enraged character must attack.
 * @property {{skill: string, ranks: number, check: string}[]} loseDexUnder The Dex bonus to Defense goes without the
 *   ranks; damage calls for the check again (balancing, climbing, swimming).
 * @property {string[]} active     Every condition in effect, implied ones included.
 */

/**
 * What a character's conditions add to every check and attack they make: a Black Cat's curse, 2 more error range, and
 * with Tough Luck 1 action die more for each threat (p191, p193).
 * @param {{error?: number, threatCost?: number}|null|undefined} effects The character's ConditionModifiers.
 * @returns {{error: number, threatCost: number}}
 */
export const conditionCosts = (effects) => ({ error: Math.max(0, Number(effects?.error) || 0), threatCost: Number(effects?.threatCost) || 0 });

/**
 * What a set of statuses does to a character's numbers.
 * @param {Iterable<string>} statuses
 * @param {object[]} [adds=[]] Numbers some held statuses add to their own, from each effect's `adds` flag: a doubled or
 *   crippling Cheap Shot's, an Atemi's attribute point, Undermine's penalty (M65; module/actions/conditions.js
 *   statusAdds), Mental Leap's score (M73). Only their number fields count.
 * @param {object} [options]
 * @param {boolean} [options.awake=false] As for expandConditions.
 * @param {boolean} [options.shrugFatigue=false] Fatigued's numbers don't count, though it still bars running (Guts, p176).
 * @returns {ConditionModifiers}
 */
export function conditionModifiers(statuses, adds = [], { awake = false, shrugFatigue = false } = {}) {
	const active = expandConditions(statuses, { awake });
	const total = {
		attributes: {}, attack: 0, meleeAttack: 0, skill: 0, skillAttributes: {}, save: 0, saves: {}, damage: 0,
		initiative: 0, speed: 0, tags: {}, caps: {}, aimedCaps: {}, targetDefense: 0, smoke: 0, attackAttributes: {}, error: 0, threatCost: 0,
		attackers: { all: 0, melee: 0, ranged: 0, adjacentMelee: 0, rangedFar: 0, inMelee: 0 },
		dodge: 0, defense: 0, vulnerable: false, speedHalf: false, noTake: false, noActions: false, halfSkills: false, noSkills: false,
		immobile: false, crawl: false, noRun: false, noAttributes: [], noTags: [], attackLimits: [],
		diceSurcharge: 0, noChecks: [], barredActions: [], finalAttacks: Infinity, noHold: false, noDice: false, rage: null, loseDex: false, loseDexUnder: [], active: [...active]
	};
	const addAll = (target, source) => {
		for (const [key, value] of Object.entries(source ?? {})) target[key] = (target[key] ?? 0) + value;
	};
	const addNumbers = (effects) => {
		for (const key of ["attack", "meleeAttack", "skill", "save", "damage", "initiative", "speed", "targetDefense", "dodge", "defense", "error", "threatCost"]) {
			total[key] += Number(effects[key]) || 0;
		}
		for (const key of ["attributes", "skillAttributes", "attackAttributes", "saves", "tags", "caps", "aimedCaps", "attackers"]) addAll(total[key], effects[key]);
	};
	for (const extra of adds ?? []) if (extra && typeof extra === "object") addNumbers(extra);
	for (const id of active) {
		const effects = CONDITIONS[id]?.effects;
		if (!effects) continue;
		if (!(shrugFatigue && id === "fatigued")) addNumbers(effects);
		for (const key of ["vulnerable", "speedHalf", "noTake", "noActions", "halfSkills", "noSkills", "immobile", "crawl", "noRun", "noHold", "noDice", "loseDex"]) {
			total[key] ||= Boolean(effects[key]);
		}
		for (const key of ["noAttributes", "noTags", "noChecks", "barredActions"]) total[key] = [...new Set([...total[key], ...(effects[key] ?? [])])];
		total.finalAttacks = Math.min(total.finalAttacks, effects.finalAttacks ?? Infinity);
		// Frenzied's "any character" outranks enraged's "opponent" (p344).
		if (effects.rage && total.rage !== "character") total.rage = effects.rage;
		total.attackLimits.push(...(effects.attackLimits ?? []));
		total.loseDexUnder.push(...(effects.loseDexUnder ?? []));
		total.smoke = Math.max(total.smoke, effects.smoke ?? 0);
		// Shaken's surcharges replace each other rather than adding up (p344).
		total.diceSurcharge = Math.max(total.diceSurcharge, effects.diceSurcharge ?? 0);
	}
	// A character who can take no actions can't move either (p342–344).
	total.immobile ||= total.noActions;
	return total;
}

/**
 * Whether a character is vulnerable only by being flat-footed (Concentration's included), which Uncanny Dodge keeps
 * the Dex bonus through; held and the rest still take it (p86, p344).
 * @param {Iterable<string>} statuses
 * @returns {boolean}
 */
export function vulnerableOnlyFlatFooted(statuses) {
	const held = [...(statuses ?? [])];
	if (!conditionModifiers(held).vulnerable) return false;
	return !conditionModifiers(held.filter((id) => id !== "flatFooted" && id !== "concentrating")).vulnerable;
}

/** What a stimulant shot keeps a character from becoming while it lasts (p285). */
export const STIMULANT_BLOCKS = Object.freeze(["fatigued", "exhausted"]);

/**
 * Whether a status can't come to a character for the statuses they hold: fatigued or exhausted while a stimulant shot
 * lasts (p285; M115).
 * @param {Iterable<string>} statuses
 * @param {string} id
 * @returns {boolean}
 */
export const statusBlocked = (statuses, id) => new Set(statuses ?? []).has("stimulated") && STIMULANT_BLOCKS.includes(id);

/** What a fixated character is to all but the source of their fixation (p343). */
export const FIXATED_SENSES = Object.freeze(["blinded", "deafened"]);

/**
 * A fixated character's conditions toward anything but their focus (p343):
 * blinded and deafened as well. That brings their Vision and Hearing
 * penalties and caps, deafened's lower cap on Language checks aimed at them,
 * attackers' +2, and being vulnerable. It leaves out the +8 Defense their
 * targets gain, which sightDefense counts per target, and blinded's halved
 * Speed, since they may still walk toward their focus.
 * @param {ConditionModifiers|null} mods
 * @returns {ConditionModifiers|null} The same mods when the character isn't fixated.
 */
export function unfocused(mods) {
	if (!mods?.active?.includes("fixated")) return mods;
	return borrowConditions(mods, FIXATED_SENSES);
}

/**
 * A character's conditions with the sense conditions of some they don't hold added on, as a fixated character's
 * (unfocused) or one whose visual range has fallen below 0 ft. (sightless): their tag modifiers and caps, aimed caps,
 * attackers' bonuses and being vulnerable. The targets' Defense and the halved Speed are left out, since what borrows
 * them reads those itself.
 * @param {ConditionModifiers|null} mods
 * @param {string[]} ids
 * @returns {ConditionModifiers|null} The same mods when it holds them all already.
 */
export function borrowConditions(mods, ids) {
	if (!mods) return mods;
	const missing = ids.filter((id) => !mods.active.includes(id));
	if (!missing.length) return mods;
	const borrowed = conditionModifiers(missing);
	const add = (own, more) => {
		const sum = { ...own };
		for (const [key, value] of Object.entries(more)) sum[key] = (sum[key] ?? 0) + value;
		return sum;
	};
	return {
		...mods,
		tags: add(mods.tags, borrowed.tags),
		caps: add(mods.caps, borrowed.caps),
		aimedCaps: add(mods.aimedCaps, borrowed.aimedCaps),
		attackers: add(mods.attackers, borrowed.attackers),
		vulnerable: mods.vulnerable || borrowed.vulnerable
	};
}

/**
 * A character whose visual range increment has fallen below 0 ft. is blinded until it improves (Table 5.14 *, p353;
 * M115): blinded's sense numbers, as borrowConditions gives them.
 * @param {ConditionModifiers|null} mods
 * @param {boolean} blind
 * @returns {ConditionModifiers|null}
 */
export function sightless(mods, blind) {
	return blind ? borrowConditions(mods, ["blinded"]) : mods;
}

/**
 * Underwater (p351): the penalty with attack checks, Reflex saves and skill checks (but Athletics/Swim) for 4 or
 * fewer Athletics ranks, or for 5 or more; melee attacks' error range +2 and half their Strength damage (rounded
 * up); the attacks that can be made at all without special gear (unarmed, melee and explosive); and an
 * explosive's blast increment doubled, with 2 more error range to set it.
 */
export const UNDERWATER = Object.freeze({ penalty: { untrained: -4, trained: -2 }, trainedRanks: 5, meleeError: 2, explosiveError: 2, kinds: ["unarmed", "melee", "explosive"] });

/**
 * The underwater penalty for a character's Athletics ranks (p351).
 * @param {number} athleticsRanks
 * @returns {number}
 */
export const underwaterPenalty = (athleticsRanks) => (athleticsRanks >= UNDERWATER.trainedRanks ? UNDERWATER.penalty.trained : UNDERWATER.penalty.untrained);

/**
 * What a character's conditions do to one skill check (p342–344): penalties
 * by the check's key attribute and tags, lower result caps for Vision and
 * Hearing checks, no taking 10 or 20 while shaken, the skill bonus halved
 * while baffled or dropped to +0 while incompetent, and checks a condition
 * rules out (paralyzed's Str and Dex, bound's Grasp and Hands-On, mute's
 * Language, nauseated's Concentration, enraged's Tumble). The
 * conditions of whoever the check is aimed at may lower its cap too
 * (deafened's against Language checks).
 * @param {ConditionModifiers} mods
 * @param {object} check
 * @param {string} check.attribute
 * @param {string[]} [check.tags]
 * @param {string|null} [check.check] The check's key, such as "tumble".
 * @param {ConditionModifiers|null} [check.aimedAt] The conditions of the character the check is aimed at.
 * @returns {{modifier: number, cap: number, noTake: boolean, rule: "zero"|"half"|null, blocked: boolean}}
 */
export function checkConditions(mods, { attribute, tags = [], check = null, aimedAt = null }) {
	if (!mods) return { modifier: 0, cap: 0, noTake: false, rule: null, blocked: false };
	const byTag = (table) => tags.reduce((sum, tag) => sum + (table[tag] ?? 0), 0);
	return {
		modifier: mods.skill + (mods.skillAttributes[attribute] ?? 0) + byTag(mods.tags),
		cap: byTag(mods.caps) + byTag(aimedAt?.aimedCaps ?? {}),
		noTake: mods.noTake,
		rule: mods.noSkills ? "zero" : mods.halfSkills ? "half" : null,
		blocked: (mods.noAttributes ?? []).includes(attribute) || tags.some((tag) => (mods.noTags ?? []).includes(tag))
			|| (Boolean(check) && (mods.noChecks ?? []).includes(check))
	};
}

/**
 * A character's conditions with the rage's bar on Language checks lifted, for an Intimidate check by one whose feat
 * lets them make it while raging (Berserker Mastery, p186; F-271). The feat is the narrower rule, so it goes before the
 * enraged condition's bar (p343); frenzied is enraged too (p344). Another condition that bars Language checks (mute,
 * paralyzed) still does.
 * @param {ConditionModifiers|null} mods
 * @returns {ConditionModifiers|null}
 */
export function rageIntimidateMods(mods) {
	if (!mods?.noTags?.includes("LNG")) return mods;
	const rages = ["enraged", "frenzied"];
	const barredElse = (mods.active ?? []).some((id) => !rages.includes(id) && (CONDITIONS[id]?.effects?.noTags ?? []).includes("LNG"));
	return barredElse ? mods : { ...mods, noTags: mods.noTags.filter((tag) => tag !== "LNG") };
}

/**
 * Whether a character's conditions rule out a combat action (p343): enraged's Fight Defensively, Regroup, Refresh
 * and Withdraw, entangled's Refresh and Regroup.
 * @param {ConditionModifiers|null} mods
 * @param {string} action A key of ACTIONS.
 * @returns {boolean}
 */
export const actionBarred = (mods, action) => (mods?.barredActions ?? []).includes(action);

/**
 * A character's bonus with a save made to resist a condition they already
 * have (p342–343): +8 against baffled or enraged while baffled or enraged,
 * +6 against fatigued while fatigued or exhausted, and against exhausted
 * while exhausted.
 */
export const REPEAT_RESIST = Object.freeze({
	baffled: { while: ["baffled"], bonus: 8 },
	enraged: { while: ["enraged"], bonus: 8 },
	fatigued: { while: ["fatigued", "exhausted"], bonus: 6 },
	exhausted: { while: ["exhausted"], bonus: 6 }
});

/**
 * The bonus a save resisting some conditions gets from those already held.
 * @param {Iterable<string>} statuses
 * @param {string[]} resists The conditions failing the save would bring.
 * @returns {number}
 */
export function repeatResistBonus(statuses, resists = []) {
	const held = expandConditions(statuses);
	return Math.max(0, ...resists.map((id) => REPEAT_RESIST[id]).filter(Boolean)
		.filter((rule) => rule.while.some((condition) => held.has(condition))).map((rule) => rule.bonus));
}

/**
 * How far a character may move this time, by their conditions (p342–344):
 * not at all while immobile, a 5-ft. step while prone, and no Run while
 * fatigued, exhausted or entangled. Running is moving past two Standard
 * Moves in a round.
 * @param {ConditionModifiers} mods
 * @param {object} input
 * @param {number} input.feet       This move.
 * @param {number} input.movedFeet  Already moved this round.
 * @param {number} input.speed      The character's Speed.
 * @param {number} [input.step=5]
 * @param {boolean} [input.grappling=false] In a grapple, whose only action is the grapple check (p359).
 * @returns {"immobile"|"grappling"|"crawl"|"noRun"|null} Why the move isn't allowed, or null.
 */
export function movementBlock(mods, { feet, movedFeet, speed, step = 5, grappling = false }) {
	if (!mods || !(feet > 0)) return null;
	if (mods.immobile) return "immobile";
	if (grappling) return "grappling";
	if (mods.crawl && movedFeet + feet > step) return "crawl";
	if (mods.noRun && speed > 0 && movedFeet + feet > speed * 2) return "noRun";
	return null;
}

/**
 * Why a character's conditions rule out an attack, if they do (p342–344):
 * paralyzed allows only mental actions, held only the grapple check to break
 * free, bound no use of the hands but a kick, and terrified with nowhere to
 * run only Fight Defensively or Total Defense.
 * @param {ConditionModifiers} mods
 * @param {string|null} [action] The attack action; null for whether any attack might still be made.
 * @param {object} [options]
 * @param {boolean} [options.cornered=false] The map shows nowhere to flee (module/actions/map-reading.js).
 * @returns {string|null} The reason, a key under spycraft.combat; null if the attack may be made.
 */
export function attackBlock(mods, action = null, { cornered = false } = {}) {
	for (const limit of mods?.attackLimits ?? []) {
		if (limit.trapped && !mods.immobile && !cornered) continue;
		if (action === null ? !limit.only.length : !limit.only.includes(action)) return limit.reason;
	}
	return null;
}

/**
 * The highest shaken numeral among some statuses, 0 for none.
 * @param {Iterable<string>} statuses
 * @returns {number}
 */
export function shakenLevel(statuses) {
	const set = new Set(statuses ?? []);
	return SHAKEN.reduce((level, id, index) => (set.has(id) ? index + 1 : level), 0);
}

/**
 * What gaining a condition does to the ones a character has (p342–344):
 * - a second fatigue makes a character exhausted, and fatigue or exhaustion on
 *   top of exhaustion knocks them unconscious;
 * - baffled twice is incompetent, and enraged twice frenzied;
 * - shaken numerals add together, to at most IV;
 * - otherwise a condition they already have changes nothing.
 * @param {Iterable<string>} statuses What the character has now, without implied conditions.
 * @param {string} id                  The condition gained; for shaken, one of SHAKEN.
 * @returns {{add: string[], remove: string[]}}
 */
export function gainCondition(statuses, id) {
	const has = new Set(statuses ?? []);
	const none = { add: [], remove: [] };
	const shaken = SHAKEN.indexOf(id);
	if (shaken >= 0) {
		const current = shakenLevel(has);
		const level = Math.min(SHAKEN.length, current + shaken + 1);
		return { add: [SHAKEN[level - 1]], remove: SHAKEN.filter((other, index) => index !== level - 1 && has.has(other)) };
	}
	switch (id) {
		case "fatigued":
			if (has.has("exhausted")) return has.has("unconscious") ? none : { add: ["unconscious"], remove: [] };
			if (has.has("fatigued")) return { add: ["exhausted"], remove: ["fatigued"] };
			break;
		case "exhausted":
			if (has.has("exhausted")) return has.has("unconscious") ? none : { add: ["unconscious"], remove: [] };
			return { add: ["exhausted"], remove: has.has("fatigued") ? ["fatigued"] : [] };
		case "baffled":
			if (has.has("baffled")) return has.has("incompetent") ? none : { add: ["incompetent"], remove: [] };
			break;
		case "enraged":
			if (has.has("enraged")) return has.has("frenzied") ? none : { add: ["frenzied"], remove: [] };
			break;
	}
	return has.has(id) ? none : { add: [id], remove: [] };
}

/**
 * Conditions a character suffers in place of others, by the feat effect (module/rules/feat-rules.js) that swaps them:
 * with Must Complete the Mission, harm that would stun nauseates instead (p69).
 */
export const CONDITION_SWAPS = Object.freeze({
	stunNauseates: Object.freeze({ stunned: "nauseated" }),
	// Prone Stance: whatever would sprawl the character leaves them prone (p190). Read from the stance, not the feat
	// effects (module/actions/conditions.js statusInPlaceOf).
	sprawlProne: Object.freeze({ sprawled: "prone" })
});

/** The statuses that end with the round they were gained in (Ready Stance's −2, p187). */
export const ROUND_END_STATUSES = Object.freeze(Object.keys(CONDITIONS).filter((id) => CONDITIONS[id].endsWithRound));

/**
 * The statuses only a fight gives, which go when it ends (M149): flat-footed from its start (p325), reeling from a
 * round's end (p326), and the stances that last to the character's next count (p348, p356).
 */
export const FIGHT_END_STATUSES = Object.freeze(["flatFooted", "reeling", "braced", "totalDefense", "fightDefensively"]);

/** The statuses that end with the scene, quietly (a Cheap Shot's weakness, p357). */
export const SCENE_END_STATUSES = Object.freeze(Object.keys(CONDITIONS).filter((id) => CONDITIONS[id].endsWithScene));

/**
 * The condition a character suffers in place of one, by their feat effects (CONDITION_SWAPS); the same one otherwise.
 * @param {string} id
 * @param {Record<string, unknown>|null|undefined} effects The character's featEffects.
 * @returns {string}
 */
export function swappedCondition(id, effects) {
	for (const [key, swaps] of Object.entries(CONDITION_SWAPS)) {
		if (effects?.[key] && swaps[id]) return swaps[id];
	}
	return id;
}

/**
 * The fluid Initiative modifiers from the conditions a character had at any
 * time during a round: each applies once, even if the condition ended before
 * the round did (Table 5.2 †, p326).
 * @param {Iterable<string>} seen
 * @param {object} [options]
 * @param {boolean} [options.shrugFatigue=false] Fatigued's −3 doesn't count (Guts, p176), as for conditionModifiers.
 * @returns {{id: string, value: number}[]}
 */
export function roundConditionFluid(seen, { shrugFatigue = false } = {}) {
	const active = expandConditions(seen);
	return ROUND_CONDITIONS.filter((id) => active.has(id) && !(shrugFatigue && id === "fatigued")).map((id) => ({ id, value: CONDITIONS[id].effects.fluid }));
}

/**
 * Whether a character's conditions take their Dex bonus to Defense for want of ranks (p108, p115, p120): off-balance
 * under 5 Acrobatics ranks, climbing or swimming under 5 Athletics.
 * @param {ConditionModifiers} mods
 * @param {(skill: string) => number} ranksIn
 * @returns {boolean}
 */
export const losesDexForRanks = (mods, ranksIn) => Boolean(mods?.loseDex) || (mods?.loseDexUnder ?? []).some((entry) => (ranksIn(entry.skill) ?? 0) < entry.ranks);

/** The numbers a check or attack that shrugs off stress leaves out: the shaken numerals' (p344). */
const STEADY_FIELDS = Object.freeze(["skill", "attack", "meleeAttack", "save"]);
const STEADY_RECORDS = Object.freeze(["skillAttributes", "attackAttributes", "saves"]);

/**
 * A character's conditions on a check or attack that ignores stress damage's penalties (Hard-Wired, Tunnel Vision,
 * p39, p82): the shaken numerals stress brings (p333) take nothing off it. What else is wrong stays.
 * @param {ConditionModifiers|null} mods
 * @returns {ConditionModifiers|null} The same mods when the character isn't shaken.
 */
export function steadyModifiers(mods) {
	const shaken = SHAKEN.filter((id) => mods?.active?.includes(id));
	if (!shaken.length) return mods;
	const own = conditionModifiers(shaken);
	const steady = { ...mods };
	for (const key of STEADY_FIELDS) steady[key] = (mods[key] ?? 0) - own[key];
	for (const key of STEADY_RECORDS) {
		steady[key] = { ...mods[key] };
		for (const [field, value] of Object.entries(own[key])) steady[key][field] = (steady[key][field] ?? 0) - value;
	}
	return steady;
}

/**
 * A climber whose feat denies attackers their bonus (Spider Basics, p198): the climbing status's +2 comes off what
 * attackers gain. Anything else that gives attackers a bonus stays.
 * @param {ConditionModifiers} mods
 * @param {{climbUnhindered?: boolean}} [effects] The character's feat effects.
 * @returns {ConditionModifiers} The same mods when nothing changes.
 */
export function withClimbingFeats(mods, effects = {}) {
	if (!effects?.climbUnhindered || !mods?.active?.includes("climbing")) return mods;
	const own = CONDITIONS.climbing.effects.attackers.all;
	return { ...mods, attackers: { ...mods.attackers, all: mods.attackers.all - own } };
}
