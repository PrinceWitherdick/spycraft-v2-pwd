/**
 * Boxes the system can tick (M151): facts a rule's `when` used to ask about, read from the fight, the map or the roll
 * instead. Each is unknown (undefined, so still asked) wherever there's no fight or no map to read it from.
 * Pure functions; page numbers are PDF pages (printed page + 2).
 */
import { freeNeighbours, squareKey } from "./grapple.js";

/**
 * The words a save names for Rough Living's hazards (p45): cold, fire and heat damage, starvation, thirst, underwater
 * dangers and nature's fury. A save against one of them passes the word in its `against` (module/actions/save.js).
 */
export const HAZARD_AGAINST = Object.freeze({
	cold: "cold", fire: "fire", heat: "heat", starvation: "starvation", thirst: "thirst", underwater: "underwater", fury: "naturesFury"
});

/** What a save to avoid a security device is against, which Uncanny Dodge III reads (p35, p41). */
export const DEVICE_AGAINST = "securityDevice";

/** The damage types whose saves Rough Living counts (p45, p336–340). */
const HAZARD_DAMAGE = Object.freeze(["cold", "fire", "heat"]);

/**
 * The hazards a hit's damage brings, for the saves it calls for: its cold, fire and heat (p45, p336–340).
 * @param {string[]|undefined} types The hit's damage types.
 * @returns {string[]}
 */
export const hitHazards = (types) => HAZARD_DAMAGE.filter((type) => (types ?? []).includes(type));

/**
 * What a need's save is against (p351): going without food is starvation, without water thirst; sleep is neither.
 * @param {string} need A key of NEEDS (module/rules/needs.js).
 * @returns {string[]}
 */
export function needHazards(need) {
	if (need === "food") return [HAZARD_AGAINST.starvation];
	if (need === "water") return [HAZARD_AGAINST.thirst];
	return [];
}

/**
 * A save request's `against` with more words joined, each once (module/rules/hits.js SaveRequest).
 * @param {string|string[]|undefined} against
 * @param {string[]} more
 * @returns {string|string[]} The words as they were when nothing joins them.
 */
export function joinAgainst(against, more) {
	const words = [against ?? []].flat().filter(Boolean);
	const joined = [...new Set([...words, ...(more ?? []).filter(Boolean)])];
	if (joined.length === words.length) return against ?? "";
	return joined.length === 1 ? joined[0] : joined;
}

/**
 * What a save's rules read of what it's against (module/actions/save.js saveContext): the words, or undefined when
 * nothing at all says, as for a save rolled from the sheet, so a rule that reads `against` is asked there (M151).
 * @param {string[]} words
 * @returns {string[]|undefined}
 */
export const againstContext = (words) => (words.length ? words : undefined);

/**
 * Whether the character dropped an opponent this round and hasn't yet spent the drop on a free action (Stare Down,
 * p68): unknown outside a started fight.
 * @param {{dropRound?: number|null}|null|undefined} system The character's combatant's.
 * @param {number|null|undefined} round The fight's round, null when there's no fight under way.
 * @returns {boolean|undefined}
 */
export function droppedThisRound(system, round) {
	if (!system || !Number.isInteger(round) || round < 1) return undefined;
	return system.dropRound === round;
}

/**
 * Whether a hit cost a character anything (Unbeatable Stance's "suffered damage", p182): vitality, wounds, or a standard
 * character's scene damage.
 * @param {{vitality: number, wounds: number, damage: number}} prior Before the hit (module/actions/standing.js hurtPrior).
 * @param {{vitality: number, wounds: number, damage: number}} now After it.
 * @returns {boolean}
 */
export const sufferedDamage = (prior, now) => prior.vitality > now.vitality || prior.wounds > now.wounds || now.damage > prior.damage;

/**
 * Whether a square next to the character is empty to step into (Circling Stance, p181): no token there and no wall
 * between. Unknown off a square grid.
 * @param {{x: number, y: number}|null} square The character's square, null off the grid.
 * @param {Set<string>|null} blocked squareKey of each square taken or walled off around it.
 * @returns {boolean|undefined}
 */
export function emptyBeside(square, blocked) {
	if (!square || !blocked) return undefined;
	return freeNeighbours(square, new Set([...blocked, squareKey(square)])).length > 0;
}

/**
 * Which action rule a final attack comes from, for the rules bound to it (Opportunist's half damage, p177): the rule's
 * key when its button opened the attack, "" for a feat's final attack opened another way or any other attack, and
 * unknown (asked) for one picked as a feat's final attack in the dialog by hand.
 * @param {object} input
 * @param {string|undefined} input.preset What opened it said (featFinalAttack's `finalRule`).
 * @param {string} input.action
 * @param {string|null} input.finalFrom
 * @returns {string|undefined}
 */
export function finalRuleOf({ preset, action, finalFrom }) {
	if (typeof preset === "string") return preset;
	return action === "finalAttack" && finalFrom === "feat" ? undefined : "";
}

/**
 * Whether Snake Strike's sneak attack die goes with an attack (p177): the opponent was Feinted with Snake Strike this
 * round, no hit has used the die yet, and the attack is made with the weapon drawn for it. Unknown when the Feint kept
 * no weapon (it was drawn some other way) or the attack's weapon isn't known.
 * @param {{snake: boolean, weapon?: string|null, spent?: boolean}} feint What the Feint record says (feintState).
 * @param {string|null|undefined} weapon The attack's weapon id, "" unarmed.
 * @returns {boolean|undefined}
 */
export function snakeDie(feint, weapon) {
	if (!feint?.snake || feint.spent) return false;
	if (!feint.weapon || weapon === undefined || weapon === null) return undefined;
	return feint.weapon === weapon;
}

/**
 * The tokens a critical miss's stray hit may land on (Table 5.4, p332): anyone within the row's reach of the target,
 * nearest first, and the attacker wherever they stand, since the GC may pick them. The target isn't among them.
 * @param {{id: string, distance: number|null}[]} entries Each token on the scene with its distance from the target.
 * @param {object} input
 * @param {string} input.target The target's token id.
 * @param {string} input.attacker The attacker's token id.
 * @param {number} input.feet The row's reach: 5 beside the target, 30 nearby.
 * @returns {string[]} Token ids.
 */
export function strayCandidates(entries, { target, attacker, feet }) {
	return (entries ?? [])
		.filter((entry) => entry.id !== target && (entry.id === attacker || (Number.isFinite(entry.distance) && entry.distance <= feet)))
		.sort((a, b) => (a.id === attacker) - (b.id === attacker) || (a.distance ?? Infinity) - (b.distance ?? Infinity))
		.map((entry) => entry.id);
}

/**
 * The reminders an attack card prints for its round (module/actions/ammo.js ammoProfile), less what the system already
 * does: a tracer's giving the shooter away is applied in a fight (p323; M119), so its line shows only outside one.
 * @param {string[]} reminders Keys of spycraft.ammo.reminders.
 * @param {{inCombat: boolean}} input
 * @returns {string[]}
 */
export const shownReminders = (reminders, { inCombat }) => reminders.filter((key) => !(inCombat && key === "tracer"));
