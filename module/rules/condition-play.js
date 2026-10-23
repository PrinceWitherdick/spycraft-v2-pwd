/**
 * Conditions in play, second pass (M46, p342–344): how some conditions end, what calms them, how long a buried
 * character's air lasts, when an invisible character becomes hidden, and what an enraged or frenzied character may
 * attack with. Pure data and functions with no Foundry dependency; module/actions/condition-play.js plays them.
 * Page numbers are PDF page indexes (printed page + 2).
 */

/**
 * The checks that end a condition when another character makes them (p343–344): 1-round Tactics (Cha) at DC 20 to
 * calm an enraged character (DC 30 when frenzied) or DC 30 to distract a fixated one, and 1-minute Impress (Cha) at
 * DC 20 to pacify a frightened one (terrified works as frightened does). Each may be retried and carries the
 * Disposition, Hearing and Language tags.
 * - `ends`: the statuses success takes away.
 * - `dcs`: the DC by the worst status held, in order.
 */
export const CALMING = Object.freeze({
	enraged: { skill: "tactics", attribute: "cha", time: "round", ends: ["enraged", "frenzied"], dcs: [["frenzied", 30], ["enraged", 20]] },
	fixated: { skill: "tactics", attribute: "cha", time: "round", ends: ["fixated"], dcs: [["fixated", 30]] },
	frightened: { skill: "impress", attribute: "cha", time: "minute", ends: ["frightened", "terrified"], dcs: [["terrified", 20], ["frightened", 20]] }
});

/** The tags every calming check carries (p101, p343–344). */
export const CALMING_TAGS = Object.freeze(["DSP", "HER", "LNG"]);

/** Which calming check a status calls for: frenzied is calmed as enraged is, terrified pacified as frightened is. */
export const CALMED_BY = Object.freeze(Object.fromEntries(Object.entries(CALMING).flatMap(([kind, entry]) => entry.ends.map((status) => [status, kind]))));

/**
 * The calming check that would end one of a character's conditions, at the DC its worst status sets.
 * @param {string} kind A key of CALMING.
 * @param {Iterable<string>} statuses The character's own statuses.
 * @returns {{kind: string, skill: string, attribute: string, time: string, dc: number, ends: string[]}|null} Null when
 *   the character holds none of them.
 */
export function calmingCheck(kind, statuses) {
	const entry = CALMING[kind];
	if (!entry) return null;
	const held = new Set(statuses ?? []);
	const worst = entry.dcs.find(([status]) => held.has(status));
	if (!worst) return null;
	return { kind, skill: entry.skill, attribute: entry.attribute, time: entry.time, dc: worst[1], ends: [...entry.ends] };
}

/** Conditions that end with the scene (p343–344): enraged and frenzied, fixated, frightened and terrified. */
export const SCENE_ENDS = Object.freeze(Object.values(CALMING).flatMap((entry) => entry.ends));

/**
 * Conditions that end after so many rounds in a row without sight of someone (p343–344):
 * - enraged (and frenzied): 5 rounds with no opponent in sight, then the character falls unconscious;
 * - fixated: 5 rounds with the source of the fixation out of range;
 * - frightened (and terrified): 10 rounds with the source of the fear out of sight.
 * `ends` are the statuses taken away, `then` any gained.
 */
export const OUT_OF_SIGHT = Object.freeze({
	enraged: { rounds: 5, of: "opponent", ends: CALMING.enraged.ends, then: ["unconscious"] },
	fixated: { rounds: 5, of: "source", ends: CALMING.fixated.ends, then: [] },
	frightened: { rounds: 10, of: "source", ends: CALMING.frightened.ends, then: [] }
});

/**
 * One more round toward an out-of-sight ending: the count starts again whenever what's watched is in sight.
 * @param {number} count Rounds in a row so far.
 * @param {boolean} seen Whether it was in sight this round.
 * @param {number} rounds How many end the condition.
 * @returns {{count: number, over: boolean}}
 */
export function sightCount(count, seen, rounds) {
	const next = seen ? 0 : Math.max(0, Math.trunc(count) || 0) + 1;
	return { count: next, over: next >= rounds };
}

/**
 * Those an enraged character ignores entirely (p343): dying, helpless, sleeping and unconscious characters, read
 * with the conditions they imply (the dead are helpless). They don't count as the nearest, nor as in sight.
 */
export const RAGE_IGNORES = Object.freeze(["dying", "helpless", "sleeping", "unconscious"]);

/**
 * Whom an enraged character may attack (p343): the nearest opponent, or while frenzied the nearest character of
 * any side. Ties are all allowed. Characters the rage ignores don't count.
 * @param {{id: string, distance: number|null, opponent: boolean, ignored: boolean}[]} candidates Everyone else on
 *   the scene, with their distance in feet; a null distance can't be measured.
 * @param {"opponent"|"character"} rage
 * @returns {Set<string>|null} The ids of those nearest; null when nobody can be measured.
 */
export function rageTargets(candidates, rage) {
	const eligible = (candidates ?? []).filter((entry) => !entry.ignored && Number.isFinite(entry.distance)
		&& (rage === "character" || entry.opponent));
	if (!eligible.length) return null;
	const nearest = Math.min(...eligible.map((entry) => entry.distance));
	return new Set(eligible.filter((entry) => entry.distance === nearest).map((entry) => entry.id));
}

/**
 * What an enraged character's attack may not do (p343): turn lethal damage to subdual (switching it, a Pummel, or a
 * command to subdue), or take a character option that penalizes the attack check (Fight Defensively, or a feat's
 * tradeoff of attack bonus for something else).
 * @param {object} attack
 * @param {boolean} [attack.subdual=false] The attack turns lethal damage to subdual.
 * @param {string} [attack.trick="none"]
 * @param {boolean} [attack.penalty=false] A feat's tradeoff takes some of the attack bonus.
 * @returns {"rageSubdual"|"rageDefensive"|"ragePenalty"|null} A key under spycraft.conditions.play, or null.
 */
export function rageAttackProblem({ subdual = false, trick = "none", penalty = false } = {}) {
	if (subdual) return "rageSubdual";
	if (trick === "fightDefensively") return "rageDefensive";
	if (penalty) return "ragePenalty";
	return null;
}

/**
 * Whether an attack turns lethal damage to subdual (p347, p360, p453): a Pummel, a command to subdue, or switching
 * a lethal attack's damage.
 * @param {object} attack
 * @param {string} attack.action
 * @param {string|null} [attack.command]
 * @param {boolean} [attack.convert=false] The dialog's switch between lethal and subdual.
 * @param {string[]} [attack.types=["lethal"]] The attack's own damage types.
 * @returns {boolean}
 */
export function convertsToSubdual({ action, command = null, convert = false, types = ["lethal"] }) {
	if (action === "pummel" || command === "subdue") return true;
	return Boolean(convert) && types.length === 1 && types[0] === "lethal";
}

/**
 * Whether an invisible character becomes hidden as the round ends (p344): their last action in it was a move that
 * left them 5 ft. or more from where the round's movement began.
 * @param {object} round
 * @param {boolean} round.movedLast The round's last action was a move.
 * @param {number|null} round.feet How far they ended from where their movement began, in feet; null for no move.
 * @param {number} [round.step=5]
 * @returns {boolean}
 */
export const invisibleHides = ({ movedLast, feet, step = 5 }) => Boolean(movedLast) && Number.isFinite(feet) && feet >= step;

/**
 * Buried (p342): the air pockets around a buried character last twice their Constitution score in minutes; after
 * that they hold their breath and suffocate (p351). Freeing oneself is an Athletics/Smash check at −8 (p118).
 */
export const BURIED = Object.freeze({ airPerCon: 2, freeSelf: -8 });

/**
 * The minutes a buried character's air lasts.
 * @param {number} con The Constitution score.
 * @returns {number}
 */
export const buriedAirMinutes = (con) => BURIED.airPerCon * Math.max(0, Math.trunc(con) || 0);
