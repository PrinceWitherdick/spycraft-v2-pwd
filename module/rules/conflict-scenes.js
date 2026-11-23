/**
 * Conflict leftovers II (M50): what a Dramatic Conflict's Advantages and endings start outside the round. Pure: the
 * Foundry side is module/actions/conflict-scenes.js.
 * - Chase Attack and Defense give their bonus against chase participants in combat for 1 full round (p369).
 * - A brainwashing Crisis failed snaps the one who failed (p372).
 * - Convert (p379) and a Romance Subplot (p60) are lasting seductions, which play only the rounds given to them.
 * - Showdown (p380) and Confront (p387) are fights that decide the conflict they came from.
 * - Raid, a lost Showdown and a failed Free Time Bluff give the Prey action dice for the Predator alone (p379–380).
 * - A Raid holds the infiltration until the Predator escapes or is caught (p380; M143).
 * - Altitude gives Smash to a powered aircraft 200 ft. above the rest of a chase (p367).
 * - In Step 4 of a chase run with a combat, its drivers, pilots and runners get 1 half action (p367).
 * - An interrogation's end leaves a later one between the pair easier, or barred (p384).
 */

/* -------------------------------------------- */
/*  Chase Attack and Defense (p369)              */
/* -------------------------------------------- */

/**
 * The edge a chase round's winner takes into combat from its Attack and Defense Advantages (p369): +4 with attacks
 * against other chase participants (or Defense against theirs), +2 more and 1 more threat (or error) range for each
 * time beyond the first.
 * @param {Record<string, number>} counts The Advantages chosen, by key.
 * @param {number} round The Conflict round they were won in.
 * @returns {{attack: number, threat: number, defense: number, error: number, round: number}|null} Null with neither.
 */
export function chaseEdge(counts, round) {
	const attack = Math.max(0, Math.trunc(counts?.attack ?? 0));
	const defense = Math.max(0, Math.trunc(counts?.defense ?? 0));
	if (!attack && !defense) return null;
	const beyond = (count) => Math.max(0, count - 1);
	return {
		attack: attack ? 4 + 2 * beyond(attack) : 0,
		threat: beyond(attack),
		defense: defense ? 4 + 2 * beyond(defense) : 0,
		error: beyond(defense),
		round
	};
}

/**
 * Whether a chase edge has run its full round (p369). Won in a round's Step 3, it lasts through that round's Step 4
 * and until the next round's opposed check is settled. A Pause lets the next round go by unsettled, so the edge ends
 * as the round after it starts.
 * @param {{round: number}|null} edge
 * @param {number} round The round now.
 * @param {boolean} [settling=false] This round's opposed check is being settled.
 * @returns {boolean}
 */
export function edgeLapsed(edge, round, settling = false) {
	if (!edge) return false;
	return settling ? edge.round < round : edge.round < round - 1;
}

/**
 * What an attack between two chase sides gains from their edges (p369): the attacker's Attack, and the target's
 * Defense.
 * @param {object|null} attackerEdge
 * @param {object|null} targetEdge
 * @returns {{attack: number, threat: number, defense: number, error: number}}
 */
export const edgeBetween = (attackerEdge, targetEdge) => ({
	attack: attackerEdge?.attack ?? 0,
	threat: attackerEdge?.threat ?? 0,
	defense: targetEdge?.defense ?? 0,
	error: targetEdge?.error ?? 0
});

/* -------------------------------------------- */
/*  A brainwashing's snap (p372)                 */
/* -------------------------------------------- */

/** A participant who fails a brainwashing's Crisis save snaps: 1d3 temporary Wis and 1d3 temporary Cha (p372). */
export const SNAP_DAMAGE = Object.freeze({ wis: "1d3", cha: "1d3" });

/* -------------------------------------------- */
/*  Lasting seductions: Convert and Romance      */
/* -------------------------------------------- */

/**
 * A Convert's seduction bonus (p379): the organization's Impress and every other skill bonus it uses in the seduction
 * are 2 × its Image or Tools Rating, whichever is higher.
 * @param {{image?: number|null, tools?: number|null}} ratings
 * @returns {number}
 */
export const convertBonus = ({ image, tools } = {}) => 2 * Math.max(0, Number(image) || 0, Number(tools) || 0);

/**
 * A new lasting seduction, which plays only the rounds given to it (p60, p379), given its first rounds: the first of
 * them starts now.
 * @param {"convert"|"romance"} kind
 * @param {number} rounds
 * @param {object} [extra] What else it remembers: the infiltration it came from, the Subplot it plays out.
 * @returns {object}
 */
export const startLasting = (kind, rounds, extra = {}) => ({ ...extra, kind, left: Math.max(0, Math.trunc(rounds) - 1) });

/**
 * Whether a lasting seduction may start another round, and what it has left after (p60, p379).
 * @param {{left: number}} lasting
 * @returns {{lasting: object, held: boolean}} Held: it waits for more rounds.
 */
export function nextLasting(lasting) {
	if ((lasting.left ?? 0) <= 0) return { lasting: { ...lasting, left: 0 }, held: true };
	return { lasting: { ...lasting, left: lasting.left - 1 }, held: false };
}

/**
 * More rounds for a lasting seduction: a held one starts the first of them at once.
 * @param {{left: number}} lasting
 * @param {number} rounds
 * @param {boolean} held It's waiting now.
 * @returns {{lasting: object, start: boolean}}
 */
export function grantLasting(lasting, rounds, held) {
	const given = { ...lasting, left: (lasting.left ?? 0) + Math.max(0, Math.trunc(rounds)) };
	if (!held || given.left <= 0) return { lasting: given, start: false };
	return { lasting: { ...given, left: given.left - 1 }, start: true };
}

/**
 * Whether a Romance is owed its round this mission (p60): one each mission the Subplot is active, counted by the
 * missions it has been active.
 * @param {{granted?: number}|null} lasting
 * @param {number} missionsActive
 * @returns {boolean}
 */
export const romanceDue = (lasting, missionsActive) => (lasting?.granted ?? 0) < (missionsActive ?? 0);

/**
 * What a Romance's seduction ending does to its Subplot (p60–61): the agent's win completes it, a loss fails it
 * without XP. No winner leaves it.
 * @param {"predator"|"prey"|null} winner The winning role; the agent is the Predator.
 * @returns {"completed"|"failed"|null}
 */
export const romanceEnding = (winner) => (winner === "predator" ? "completed" : winner === "prey" ? "failed" : null);

/* -------------------------------------------- */
/*  Fights that decide a conflict                */
/* -------------------------------------------- */

/**
 * The fights an Advantage starts (p380, p387): which conflict it belongs to and who must choose it.
 * - Showdown: the infiltrator against one of the organization's special NPCs and a squad of its minions.
 * - Confront: the hunter against the hunted, the Prey with a quick ambush.
 */
export const FIGHTS = Object.freeze({
	showdown: Object.freeze({ conflict: "infiltration", page: 380 }),
	confront: Object.freeze({ conflict: "manhunt", page: 387, ambush: "prey" })
});

/** The Lead a Showdown the Predator survives adds (p380). */
export const SHOWDOWN_LEAD = 2;

/** Statuses that take a fighter out of a fight: captured or killed (p380). */
export const OUT_OF_FIGHT = Object.freeze(["dead", "dying", "unconscious", "helpless", "bound", "surrender", "destroyed"]);

/**
 * Whether a fighter is out of the fight: defeated in the tracker, or captured or killed (p380).
 * @param {{statuses: Iterable<string>, defeated?: boolean}} fighter
 * @returns {boolean}
 */
export function outOfFight({ statuses = [], defeated = false } = {}) {
	if (defeated) return true;
	const held = new Set(statuses);
	return OUT_OF_FIGHT.some((status) => held.has(status));
}

/**
 * What a fight's end decides (p380, p387).
 * - Showdown: if every one of the organization's fighters is out, the infiltration goes on with the Lead 2 higher;
 *   otherwise the Prey wins it and gains dice for the Predator alone.
 * - Confront: the side that put the other down, and stayed up, wins the manhunt; otherwise it goes on.
 * @param {string} kind A key of FIGHTS.
 * @param {{predatorOut: boolean, preyOut: boolean}} result Whether all of each role's fighters are out.
 * @returns {{winner: "predator"|"prey"|null, lead: number, dice: boolean}}
 */
export function fightOutcome(kind, { predatorOut, preyOut }) {
	if (kind === "showdown") return preyOut ? { winner: null, lead: SHOWDOWN_LEAD, dice: false } : { winner: "prey", lead: 0, dice: true };
	if (predatorOut === preyOut) return { winner: null, lead: 0, dice: false };
	return { winner: preyOut ? "predator" : "prey", lead: 0, dice: false };
}

/* -------------------------------------------- */
/*  A Raid's escape (p380; M143)                 */
/* -------------------------------------------- */

/**
 * How a Raid leaves the infiltration (p380): the Predator takes or wrecks a Site's benefit and must then get out, so the
 * infiltration waits on the escape. Getting out ends it with nobody winning: no cover is blown and nothing bars another
 * try. Caught, the infiltrator is unmasked and the Prey wins (Q11's default). The Prey's dice for the Predator are given
 * either way, as the Raid is chosen.
 * @param {boolean} caught The GC's word that the Predator was caught.
 * @returns {{winner: "prey"|null, reason: string}} `reason` names the ending (spycraft.conflictScenes.raidEnds.*).
 */
export const raidEnding = (caught) => (caught ? { winner: "prey", reason: "caught" } : { winner: null, reason: "escaped" });

/**
 * Whether a Raid's escape still holds the infiltration (p380): it waits until the GC says how the escape went.
 * @param {object} conflict
 * @returns {boolean}
 */
export const raidPending = (conflict) => conflict?.status === "active" && conflict.raid?.status === "pending";

/* -------------------------------------------- */
/*  Dice for the Predator alone                  */
/* -------------------------------------------- */

/** The events dice a Raid, a lost Showdown or a failed Free Time Bluff gives may be spent on, aimed at the Predator (p379–380). */
export const EARMARKED_EVENTS = Object.freeze(["surpriseChase", "surpriseCombat", "wanted"]);

/**
 * The dice the Prey gains: as many as the Lead (p379–380).
 * @param {number} lead
 * @returns {number}
 */
export const earmarkedDice = (lead) => Math.max(0, Math.trunc(Number(lead) || 0));

/* -------------------------------------------- */
/*  Smash from altitude (p367)                   */
/* -------------------------------------------- */

/** How far above the nearest opponent a pilot must be to gain Smash (p367). */
export const SMASH_ALTITUDE = 200;

/**
 * The Smash altitude gives (p367): a pilot of a powered air vehicle at least 200 ft. above every opponent holds 1
 * Smash point for each Lead point's distance (Table 6.2) between them, at least 1. Only one side may hold it.
 * @param {object} input
 * @param {Record<string, number|null>} input.altitude Each side's altitude in feet, by side key.
 * @param {Record<string, boolean>} input.powered Whether each side flies a powered air vehicle.
 * @param {number} input.per Table 6.2's feet a Lead point.
 * @returns {{side: string|null, points: number}}
 */
export function altitudeSmash({ altitude = {}, powered = {}, per }) {
	const none = { side: null, points: 0 };
	const known = Object.entries(altitude).filter(([, feet]) => Number.isFinite(feet));
	if (known.length < 2) return none;
	const [high, next] = [...known].sort((a, b) => b[1] - a[1]);
	const gap = high[1] - next[1];
	if (!powered[high[0]] || gap < SMASH_ALTITUDE) return none;
	return { side: high[0], points: Math.max(1, Math.floor(gap / Math.max(1, per || 1))) };
}

/**
 * The altitudes after Smash changes in play (p367): every change to Smash is a change of altitude, so the holder
 * climbs or dives to stand that many Lead points above the other side. Smash lost leaves them level.
 * @param {Record<string, number|null>} altitude
 * @param {{side: string|null, points: number}} before
 * @param {{side: string|null, points: number}} after
 * @param {number} per
 * @returns {Record<string, number|null>}
 */
export function altitudeAfter(altitude, before, after, per) {
	const holder = before?.side;
	if (!holder || (after?.side === holder && after.points === before.points)) return altitude;
	const other = Object.keys(altitude).find((key) => key !== holder);
	if (!other || !Number.isFinite(altitude[holder]) || !Number.isFinite(altitude[other])) return altitude;
	const points = after?.side === holder ? after.points : 0;
	return { ...altitude, [holder]: altitude[other] + points * Math.max(1, per || 1) };
}

/* -------------------------------------------- */
/*  Interrogation endings (p384)                 */
/* -------------------------------------------- */

/** A Predator's win takes this off the starting Lead of a later interrogation of the pair this mission (p384). */
export const CRACKED_LEAD = 2;

/**
 * A later interrogation's starting Lead with the pair's earlier one in mind (p384): 2 lower, at least 1.
 * @param {number} lead
 * @returns {number}
 */
export const crackedLead = (lead) => Math.max(1, lead - CRACKED_LEAD);
