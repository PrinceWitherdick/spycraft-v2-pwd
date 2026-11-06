import { opposedSides } from "../rules/combat.js";
import { closeSight, halvedRise, perceives, slowedSpeed } from "../rules/senses.js";
import { inFight } from "../rules/team.js";
import { hasCondition, hiddenFrom } from "./conditions.js";
import { inHearing, inSight, rangeIncrements, readsMap } from "./map-reading.js";
import { actorToken, distanceBetween } from "./scene.js";
import { holdersOf } from "./team-rules.js";

/**
 * M75: sight, hearing and the senses, on the map. The pure parts are module/rules/senses.js.
 * - Whether one character can see or hear another (p352): with the GC's "sight" map reading on, no wall that blocks
 *   sight (or sound) between their tokens, eyes (or ears) that work, and, with the "senses" reading on, within 10 range
 *   increments. Off the map, or with the reading off, a teammate is taken to see or hear, as before.
 * - What a holder's line of sight does to their opponents (Containment Supremacy's half Speed, Horde Supremacy's
 *   halved Initiative rises, p176): a token in it, the holder not blinded, and no wall that blocks sight between them.
 * - Night Training's sight within 10 ft. (p209).
 */

/** @param {Token|TokenDocument|null|undefined} token @returns {TokenDocument|null} */
const docOf = (token) => token?.document ?? token ?? null;

/** @param {Token|TokenDocument} token @returns {Token|TokenDocument} The placeable when it's drawn, for measuring. */
const placed = (token) => docOf(token)?.object ?? token;

/**
 * Whether both tokens stand on the scene the canvas shows, whose walls can be tested.
 * @param {TokenDocument} a
 * @param {TokenDocument} b
 * @returns {boolean}
 */
const bothShown = (a, b) => canvas.ready && Boolean(canvas.scene) && a?.parent === canvas.scene && b?.parent === canvas.scene;

/**
 * Whether a character can see or hear another (p352). A character always perceives themself.
 * @param {Token|TokenDocument|null|undefined} viewer
 * @param {Token|TokenDocument|null|undefined} subject
 * @returns {boolean}
 */
export function perceivesToken(viewer, subject) {
	const [from, to] = [docOf(viewer), docOf(subject)];
	if (!from || !to) return false;
	if (from === to) return true;
	if (!readsMap("sight") || !bothShown(from, to)) return true;
	const [looker, seen] = [from.actor, to.actor];
	const increments = looker ? rangeIncrements(looker) : null;
	return perceives({
		blind: hasCondition(looker, "blinded"),
		deaf: hasCondition(looker, "deafened"),
		unseen: hasCondition(seen, "invisible") || hiddenFrom(seen, looker),
		sightWalled: !inSight(from, to),
		soundWalled: !inHearing(from, to),
		feet: increments ? distanceBetween(placed(from), placed(to)) : null,
		// Pitch black leaves no visual increment: nobody some way off is seen.
		visual: increments ? increments.visual ?? 0 : null,
		hearing: increments ? increments.hearing : null
	});
}

/**
 * Whether two actors' tokens on the canvas see or hear one way (perceivesToken); either without a token counts as yes.
 * @param {Actor|null|undefined} viewer
 * @param {Actor|null|undefined} subject
 * @returns {boolean}
 */
export function perceivesActor(viewer, subject) {
	if (!viewer || !subject) return false;
	if (viewer === subject) return true;
	const [from, to] = [actorToken(viewer), actorToken(subject)];
	return !from || !to ? true : perceivesToken(from, to);
}

/**
 * Whether a token stands in a holder's line of sight (p176–177): the holder isn't blinded and no wall that blocks sight
 * stands between them. With the "sight" reading off, everyone is.
 * @param {Token|TokenDocument} holder
 * @param {Token|TokenDocument} token
 * @returns {boolean}
 */
export function inLineOfSight(holder, token) {
	const [from, to] = [docOf(holder), docOf(token)];
	if (!from || !to) return false;
	if (!readsMap("sight")) return true;
	return !hasCondition(from.actor, "blinded") && inSight(from, to);
}

/**
 * The opponents of a token on the canvas whose own rules give an effect now (team-rules.js holdersOf, with the map's
 * 2-to-1 reading), and who have it in their line of sight.
 * @param {Token|TokenDocument} token
 * @param {string} key An actor-scope EFFECTS key.
 * @returns {{member: Token, actor: Actor, sources: string[]}[]}
 */
export function opponentsInSightWith(token, key) {
	const doc = docOf(token);
	if (!doc || !canvas.ready || doc.parent !== canvas.scene) return [];
	const opposed = canvas.tokens.placeables.filter((other) => other.actor && other.document !== doc
		&& opposedSides(other.document.disposition, doc.disposition) && inFight(other.actor.statuses));
	if (!opposed.length) return [];
	return holdersOf(opposed, key).filter(({ member }) => inLineOfSight(member, doc));
}

/**
 * A token's Speed for a move, at half (rounded up to 5 ft.) while an opponent with Containment Supremacy has it in
 * sight with a 2-to-1 advantage (p176).
 * @param {Token|TokenDocument} token
 * @param {number} speed
 * @returns {number}
 */
export function speedInSight(token, speed) {
	return opponentsInSightWith(token, "slowInSight").length ? slowedSpeed(speed) : speed;
}

/**
 * A combatant's new Initiative Count, a rise in it at half (rounded down) while an opponent with Horde Supremacy has
 * them in sight with a 2-to-1 advantage (p176). A fall is left whole.
 * @param {Combatant} combatant
 * @param {number} to The count it would rise to.
 * @returns {{count: number, sources: string[]}} The count, and the names of the opponents who halved the rise.
 */
export function countInSight(combatant, to) {
	const from = combatant.initiative;
	if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || !combatant.token) return { count: to, sources: [] };
	const by = opponentsInSightWith(combatant.token, "halfRiseInSight");
	if (!by.length) return { count: to, sources: [] };
	return { count: from + halvedRise(to - from), sources: [...new Set(by.map((entry) => entry.member.name))] };
}

/**
 * Whether an attacker who can't see still targets someone as though they could (Night Training, p209): within the
 * feat's 10 ft. and not deafened. Needs both tokens on the canvas.
 * @param {Actor} attacker
 * @param {Actor} target
 * @returns {boolean}
 */
export function seesClose(attacker, target) {
	const within = Number(attacker?.system?.featEffects?.closeSight) || 0;
	if (!within) return false;
	const [from, to] = [actorToken(attacker), actorToken(target)];
	const feet = from && to ? distanceBetween(placed(from), placed(to)) : null;
	return closeSight({ within, feet, deafened: hasCondition(attacker, "deafened") });
}
