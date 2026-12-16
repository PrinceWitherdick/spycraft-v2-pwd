/**
 * M83: sneak attacks, stances and close-quarters reactions. Pure parts; module/actions/close-combat.js is the Foundry
 * side, and module/actions/attack/damage.js, module/actions/attack/roll.js, module/rules/hits.js,
 * module/actions/exertion.js, module/actions/maneuvers.js, module/actions/stance-moves.js and module/actions/detection.js
 * read what's here. Page numbers are PDF pages (printed page + 2).
 * - Sneak attack dice join only a Standard Attack that isn't converted between lethal and subdual, and a ranged one only
 *   within CQB Range (p341). Bludgeon keeps them on a lethal attack converted to subdual, as subdual (p195), and Ranged
 *   Sneak Attack reaches as many range increments as the Sniper's class level with a 2-handed firearm or a hurled
 *   weapon (p82).
 * - Snake Strike's free Feint is once per opponent a combat (p177), and draws a weapon not used this combat.
 * - Tricky answers an adjacent attacker's miss by 5 or more with a free Tire made with Acrobatics (Dex) (p41).
 * - Open Stance's free Grapple or Trip after a miss reaches only an attacker within the holder's Reach, who's drawn into
 *   the holder's square first (p191). Closed Stance bars an opponent in the boxer's square from a bonus 5-ft. step
 *   (p186).
 * - Rolling Basics' Stand Up is a free action, so it isn't a move (p189).
 * - Lifeline stops a hit at 0 vitality, flat-footed, for the Explorer or an adjacent teammate, and the Explorer's own
 *   wounds at 0, sprawled (p35).
 * - Master of Camouflage's invisibility goes for 1 minute once its holder moves faster than ½ their Speed (rounded up),
 *   attacks or draws a weapon (p75).
 */
import { ACTIONS } from "./combat.js";

/* -------------------------------------------- */
/*  Sneak attack dice (p82, p195, p341)          */
/* -------------------------------------------- */

/**
 * Whether a hit's sneak attack dice join its damage (p341): only a Standard Attack's, never one converted between
 * lethal and subdual, and a ranged or thrown one only within CQB Range. Bludgeon lets a lethal attack converted to
 * subdual keep them, as subdual damage (p195). Ranged Sneak Attack reaches past CQB Range, up to as many range
 * increments as the Sniper's class level (p82).
 * @param {object} attack
 * @param {string} attack.action
 * @param {boolean} [attack.convert=false] The dialog's switch between lethal and subdual is on.
 * @param {boolean} [attack.toSubdual=false] The switch turned lethal damage into subdual.
 * @param {boolean} [attack.convertSneak=false] Bludgeon's `convertSneak` effect.
 * @param {boolean} [attack.far=false] A ranged or thrown attack past CQB Range.
 * @param {number} [attack.increments=1] The range increment the target is in.
 * @param {number} [attack.reach=0] The `sneakIncrements` effect: range increments sneak attack reaches past CQB Range.
 * @returns {boolean}
 */
export function sneakCounts({ action, convert = false, toSubdual = false, convertSneak = false, far = false, increments = 1, reach = 0 }) {
	if (action !== "standardAttack") return false;
	if (convert && !(toSubdual && convertSneak)) return false;
	if (far && !(Number(reach) > 0 && Math.max(1, Math.trunc(Number(increments) || 1)) <= Number(reach))) return false;
	return true;
}

/* -------------------------------------------- */
/*  Once per opponent a combat (p177)            */
/* -------------------------------------------- */

/**
 * The key under an opponent's combatant `system.maneuvered` that says a character has used a once-per-opponent rule on
 * them this combat (Snake Strike, p177). Made only of letters, digits and dashes, so it stays one key in an update.
 * @param {string} ref The rule's ref.
 * @param {string} actorId The character who used it.
 * @returns {string}
 */
export const opponentOnceKey = (ref, actorId) => `once-${String(ref ?? "").replace(/[^A-Za-z0-9]+/g, "-")}-${actorId}`;

/**
 * The weapons Snake Strike's free Feint may draw (p177; F-143): a stowed one, carried, that the character hasn't used
 * this combat. Drawing one isn't using it; attacking with it is (the combatant's `usedWeapons`).
 * @param {{id: string, stowed: boolean, carried?: boolean}[]} weapons The character's hand-held weapons.
 * @param {Iterable<string>} used The ids of those attacked with this combat.
 * @returns {string[]} The ids that may be drawn.
 */
export function snakeDrawable(weapons, used = []) {
	const spent = new Set(used);
	return (weapons ?? []).filter((weapon) => weapon.stowed && weapon.carried !== false && !spent.has(weapon.id)).map((weapon) => weapon.id);
}

/* -------------------------------------------- */
/*  Stances up close (p186, p189, p191)          */
/* -------------------------------------------- */

/**
 * Whether Open Stance reaches the attacker who missed (p191): within the holder's Reach.
 * @param {number|null} feet How far apart the two stand; null when the map can't tell.
 * @param {number} reach The holder's Reach, in feet.
 * @returns {boolean}
 */
export const withinReach = (feet, reach) => feet == null || (Number.isFinite(Number(feet)) && Number(feet) <= Number(reach));

/**
 * How far a character's bonus 5-ft. steps take them this round (p328): none at all while an opponent in Closed Stance
 * shares their square (p186).
 * @param {object} input
 * @param {number} input.grid Feet a square.
 * @param {number} input.steps Bonus steps the character's stance gives (bonusSteps).
 * @param {boolean} [input.pinned=false] A Closed Stance boxer shares the character's square.
 * @returns {number}
 */
export const bonusStepFeet = ({ grid, steps, pinned = false }) => (pinned ? 0 : grid * steps);

/**
 * Whether a Closed Stance boxer shares one of a character's squares (p186). With `stops`, only a square the boxer also
 * holds the character beside, being able to act (p328), counts: one who's flat-footed, stunned and so on still bars the
 * bonus step but doesn't hold the character to a Withdraw.
 * @param {object} input
 * @param {string[]} input.own The character's squares' keys.
 * @param {string[]} input.boxer The boxer's squares' keys.
 * @param {string[]|null} [input.stops=null] The keys of the squares whose occupants stop the character (p328).
 * @returns {boolean}
 */
export function sharesSquare({ own, boxer, stops = null }) {
	const mine = new Set(own ?? []);
	const holding = stops ? new Set(stops) : null;
	return (boxer ?? []).some((key) => mine.has(key) && (!holding || holding.has(key)));
}

/** The statuses whose loss is the Stand Up action (p362). */
export const STAND_UP_STATUSES = Object.freeze(["prone", "sprawled", "crouched"]);

/**
 * Whether losing a status is a move that counts against the round (p358, p362): Stand Up is, unless Rolling Basics makes
 * it a free action (p189).
 * @param {Iterable<string>} statuses The statuses lost.
 * @param {boolean} [free=false] The `standUpFree` effect.
 * @returns {boolean}
 */
export function standUpMoves(statuses, free = false) {
	const standing = [...(statuses ?? [])].some((id) => STAND_UP_STATUSES.includes(id));
	return !(standing && free);
}

/**
 * The half action a change of stance is (p355, p358, p362; M150): gaining crouched is Crouch, gaining prone Drop
 * Prone, and getting up from prone or sprawled Stand Up. Rising from a crouch is a Crouch too.
 * @param {"gained"|"lost"} change
 * @param {Iterable<string>} statuses The statuses gained or lost.
 * @returns {"crouch"|"dropProne"|"standUp"|null}
 */
export function stanceAction(change, statuses) {
	const ids = new Set(statuses ?? []);
	if (change === "gained") return ids.has("prone") ? "dropProne" : ids.has("crouched") ? "crouch" : null;
	if (ids.has("prone") || ids.has("sprawled")) return "standUp";
	return ids.has("crouched") ? "crouch" : null;
}

/* -------------------------------------------- */
/*  Lifeline (p35)                               */
/* -------------------------------------------- */

/** How long a hit waits for the Explorer's player to answer a Lifeline, in ms. */
export const LIFELINE_TIMEOUT = 30000;

/** How long the Explorer's player has to answer, in ms: less than the hit waits, so a late yes never spends a use. */
export const LIFELINE_ANSWER_TIME = LIFELINE_TIMEOUT - 5000;

/**
 * Whether a Lifeline's yes came while the hit was still waiting for it, so its use may be spent.
 * @param {number} elapsed Ms since the question was put to the player.
 * @returns {boolean}
 */
export const lifelineInTime = (elapsed) => Number.isFinite(Number(elapsed)) && Number(elapsed) <= LIFELINE_ANSWER_TIME;

/** What a Lifeline leaves its character (p35): flat-footed at 0 vitality, sprawled at 0 wounds. */
export const LIFELINE_STATUS = Object.freeze({ vitality: "flatFooted", wounds: "sprawled" });

/**
 * Which Lifelines a special character's hit could call for, in the order they're offered (p35): stopping at 0 vitality,
 * when they have 1 or more and the hit would take them below 0, then stopping at 0 wounds, when they have 1 or more and
 * the hit would take them below 0. A hit that goes straight to wounds doesn't lower vitality.
 * @param {object} input
 * @param {number} input.vitality Before the hit.
 * @param {number} input.wounds Before the hit.
 * @param {number} input.amount The damage after DR and resistance.
 * @param {boolean} [input.toWounds=false]
 * @returns {("vitality"|"wounds")[]}
 */
export function lifelineNeeds({ vitality, wounds, amount, toWounds = false }) {
	const damage = Math.max(0, Number(amount) || 0);
	const needs = [];
	if (!toWounds && vitality >= 1 && damage > vitality) needs.push("vitality");
	const rest = toWounds || vitality <= 0 ? damage : Math.max(0, damage - vitality);
	if (wounds >= 1 && wounds - rest < 0) needs.push("wounds");
	return needs;
}

/**
 * Where a hit leaves a special character after a Lifeline (p35): the rest of the damage is lost. At 0 vitality the
 * wounds stay as they were; at 0 wounds, the vitality the hit took first is still gone.
 * @param {"vitality"|"wounds"} held
 * @param {object} input As lifelineNeeds.
 * @returns {{vitality: number, wounds: number, lostVitality: number, lostWounds: number}}
 */
export function lifelineResult(held, { vitality, wounds, amount, toWounds = false }) {
	const damage = Math.max(0, Number(amount) || 0);
	if (held === "vitality") return { vitality: 0, wounds, lostVitality: vitality, lostWounds: 0 };
	const lostVitality = toWounds || vitality <= 0 ? 0 : Math.min(vitality, damage);
	return { vitality: vitality - lostVitality, wounds: 0, lostVitality, lostWounds: wounds };
}

/* -------------------------------------------- */
/*  Master of Camouflage (p75)                   */
/* -------------------------------------------- */

/** How long Master of Camouflage stays off once broken (p75), in seconds. */
export const CAMOUFLAGE_OFF_SECONDS = 60;

/**
 * Whether a round's movement breaks Master of Camouflage (p75): moving faster than ½ the character's Speed, rounded up.
 * @param {number} feet Moved this round.
 * @param {number} speed
 * @returns {boolean}
 */
export const camouflageMoveBreaks = (feet, speed) => Number(feet) > Math.ceil(Math.max(0, Number(speed) || 0) / 2);

/**
 * Whether Master of Camouflage is off (p75): broken less than a minute ago.
 * @param {number|null|undefined} until The world time it comes back, in seconds.
 * @param {number} now The world time.
 * @returns {boolean}
 */
export const camouflageOff = (until, now) => Number.isFinite(Number(until)) && until !== null && Number(now) < Number(until);

/** The contest kinds that are attack actions of their own: a Grapple and a Disarm (p358–359). */
const ATTACK_CONTESTS = Object.freeze(["grapple", "disarm"]);

/**
 * Who takes an attack action with a contest card, which breaks Master of Camouflage as an attack card does (p75): a
 * Grapple's or a Disarm's maker, or a maneuver's that's an attack action (Taunt, Threaten, Trip, p363). A Feint or a
 * Tire is a movement action (p359, p363), and other contests aren't attacks.
 * @param {object|null} state A contest card's state.
 * @returns {string|null} The acting side's first member's uuid.
 */
export function contestAttacker(state) {
	const attack = ATTACK_CONTESTS.includes(state?.kind) || (state?.kind === "maneuver" && ACTIONS[state.maneuver]?.group === "attack");
	return attack ? state.sides?.[0]?.members?.[0]?.uuid ?? null : null;
}

/* -------------------------------------------- */
/*  Checking the data                            */
/* -------------------------------------------- */

/**
 * What's wrong with a rule's M83 fields: a reaction's `swap` (the skill its free maneuver is made with, Tricky's
 * Acrobatics (Dex)) and `pull` (Open Stance's draw into the holder's square), and an effect's `oncePerOpponent`
 * (Snake Strike's once per opponent a combat).
 * @param {object} rule
 * @returns {string[]}
 */
export function closeCombatProblems(rule) {
	const problems = [];
	if (rule.swap !== undefined) {
		const swap = rule.swap;
		if (!(rule.kind === "reaction" && rule.maneuver)) problems.push("only a reaction's free maneuver has a swap");
		if (!(swap && typeof swap === "object" && typeof swap.skill === "string" && typeof swap.attribute === "string")) problems.push("a swap is {skill, attribute, tags}");
		else if (swap.tags !== undefined && !Array.isArray(swap.tags)) problems.push("a swap's tags are a list");
	}
	if (rule.pull !== undefined && !(rule.pull === true && rule.kind === "reaction" && ["grapple", "trip"].includes(rule.maneuver))) {
		problems.push("only a reaction's free Grapple or Trip pulls, and pull is true");
	}
	if (rule.oncePerOpponent !== undefined && rule.kind === "effect" && !(rule.oncePerOpponent === "combat" && rule.key === "actionTime")) {
		problems.push("only a cheaper action is once per opponent a combat");
	}
	return problems;
}
