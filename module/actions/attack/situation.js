import {
	dispositionSide,
	opposedSides,
	footprintsOverlap,
	sizeReach,
	squaresApart,
	standsOpposite
} from "../../rules/combat.js";
import { SQUARE_FEET } from "../../rules/areas.js";
import { qualityValue } from "../../rules/gear-codes.js";
import { cqbRangeOf } from "../campaign.js";
import { hasCondition, hiddenFrom } from "../conditions.js";
import { combatantOf } from "../initiative.js";
import { chaseRange } from "../conflict.js";
import { distanceBetween } from "../scene.js";
import { wallCover } from "../map-reading.js";
import { flanksInCqb, sideNeverFlanked, sideOf } from "../team-rules.js";
import { inLineOfSight } from "../senses.js";
import { flankBarredByLevel } from "../../rules/style-moves.js";
import { ignoredCoverOf } from "../../rules/guarding.js";
import { coverParts, coverRulesOf } from "../cover-feats.js";

/** Where attacker and target stand (p329–330, p343–344): distance, melee, flanking, Reach and the target's situation. */

/**
 * A token's footprint in grid squares.
 * @param {Token} token
 * @returns {{x: number, y: number, w: number, h: number}}
 */
export function footprint(token) {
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
export const opposing = (a, b) => opposedSides(a.document.disposition, b.document.disposition);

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
	// A feat may count every opponent within the attacker's CQB Range and line of sight as flanked (Tac-Squad
	// Supremacy, p177).
	if (distance <= cqb && (inCqb ?? flanksInCqb(attacker.actor)) && inLineOfSight(attacker, target)) return true;
	const feats = attacker.actor?.system?.featEffects ?? {};
	const own = footprint(target);
	const adjacent = (token) => squaresApart(own, footprint(token)) === 0;
	const sideOfToken = (token) => dispositionSide(token.document.disposition);
	// Wolf Pack Mastery: an adjacent opponent is flanked whenever a teammate is adjacent to them too (p178).
	if (feats.flankAdjacent && adjacent(attacker) && canvas.tokens.placeables.some((ally) => ally !== attacker && ally !== target
		&& fighting(ally) && sideOfToken(ally) === sideOfToken(attacker) && adjacent(ally))) return true;
	// Equilibrium Supremacy: in the opponent's own square, one with no ally beside him is flanked (p196).
	if (feats.flankSharedSquare && footprintsOverlap(own, footprint(attacker)) && !canvas.tokens.placeables.some((other) => other !== target
		&& other !== attacker && fighting(other) && sideOfToken(other) === sideOfToken(target) && adjacent(other))) return true;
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
 * @property {number} coverStep      The target's cover in quarters, from a hostage, walls, their side and the vehicle
 *   they ride (p344, p347, p295–296).
 * @property {{personal: number, scenery: number}} coverParts That cover's personal and scenery parts, in quarters (p347).
 * @property {number} ignoredCover   The quarters of their side's cover that ignore the attacks hitting it (Horde Basics,
 *   p176; M80), when it's the only cover there (ignoredCoverOf).
 * @property {{rises: number, offered: object[]}} coverRules What makes the target's cover ¼ better (Aquatic Training,
 *   Home Turf, p208–209; M89; coverRulesOf): the rises that apply or likely do, and those the attack dialog asks about.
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
	const hidden = target ? hiddenFrom(actor, target.actor) : actor.statuses.has("hidden");
	const flanks = new Map();
	// In a chase, the distance is the Lead's, with the target pilot's Smash added (p367).
	const chase = target ? chaseRange(actor, target.actor) : null;
	// The target's side on the map, read once for what it gives the target.
	const side = target ? sideOf(target.token) : [];
	// A target that can't be flanked: by its own ability (Uncanny Dodge II, p86) or its side's (Ten Against Ten
	// Thousand, p84).
	// Whirling Stance: characters of a lower career level than the target's can't flank them (p181).
	const unflankable = Boolean(target) && (neverFlanked(target.actor) || sideNeverFlanked(target.token, side, holders) || levelGuarded(target.actor, actor));
	// A hostage, the target's side (Horde Basics' ignores the attacks that hit it, M80), the walls between the two as the
	// map shows them and the vehicle they ride (p344, p347, p295–296), with personal and scenery cover added up (M89). The
	// attacker may count a hostage as ¼ cover (halveShieldCover).
	const cover = coverParts(target?.actor ?? null, target?.token ?? null, {
		walls: wallCover(from, target?.token) ?? 0, side, holders, halveShield: Boolean(actor.system.featEffects?.halveShieldCover)
	});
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
		coverStep: cover.steps,
		// Its personal and scenery parts, in quarters, for which a hit on the cover strikes (p347; M142).
		coverParts: { personal: cover.personal, scenery: cover.scenery },
		// Only when it's the only cover there; beside other cover the GC rolls which was hit (p347).
		ignoredCover: ignoredCoverOf({ ignored: cover.side.ignored, personal: Math.max(cover.hostage, cover.side.other), scenery: cover.scenery }),
		// The target's cover may be ¼ better (Aquatic Training, Home Turf, p208–209; M89).
		coverRules: target ? coverRulesOf(target.actor) : { rises: 0, offered: [] },
		flanksWith: ({ melee, reach }) => {
			const key = `${melee}:${reach}`;
			if (!flanks.has(key)) flanks.set(key, Boolean(target) && !unflankable && flanking(from, target.token, { melee, reach, hidden, inCqb }));
			return flanks.get(key);
		}
	};
}

/**
 * A distance as Melee Range measures it (p329): the map's own is taken from edge to edge, so a Large or bigger target
 * next to the attacker is adjacent; one the player typed is taken as given.
 * @param {number|null} feet
 * @param {TargetSituation} situation
 * @returns {number|null}
 */
export const measuredFeet = (feet, situation) => (feet === situation.distance && situation.edge != null ? situation.edge : feet);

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
	return measuredFeet(feet, situation) <= reach;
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
	const reach = sizeReach(size, SQUARE_FEET) + (trained && qualityList.some((quality) => quality.code === "RCH") ? qualityValue(qualityList, "RCH") ?? 0 : 0);
	const melee = kind === "melee" || kind === "unarmed";
	// Neither counts against a target that can't be flanked (situation.unflankable).
	const flanks = target ? situation.flankedStatus || situation.flanksWith({ melee, reach }) : false;
	return { reach, melee, flanks };
}

/**
 * Whether a character can't be flanked, by their own ability (Uncanny Dodge II, p86).
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
export const neverFlanked = (actor) => Boolean(actor?.system?.featEffects?.neverFlanked);

/**
 * A character's career level; an NPC's is its Threat Level (p454), which its data model works out as careerLevel.
 * @param {Actor|null} actor
 * @returns {number}
 */
const careerLevelOf = (actor) => Number(actor?.system?.careerLevel) || 0;

/**
 * Whether a feat keeps an attacker of a lower career level from flanking the target (Whirling Stance, p181).
 * @param {Actor} target
 * @param {Actor} attacker
 * @returns {boolean}
 */
export const levelGuarded = (target, attacker) => flankBarredByLevel(target?.system?.featEffects?.levelFlankGuard, careerLevelOf(target), careerLevelOf(attacker));
