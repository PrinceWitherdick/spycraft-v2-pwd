/**
 * M111: what a character's rules know about the one a check or attack is against, so a box that used to be asked can be
 * answered (module/rules/feat-conditions.js reads these facts from `context.target`). Pure functions with no Foundry
 * dependency. Page numbers are PDF page indexes (printed page + 2).
 *
 * - Absolute Certainty (Advocate, p32): an opponent the character beat in an opposed Resolve check this scene.
 * - A Sucker Born Every Minute (Con Artist, p70): someone the character targeted with Mark (p205) this mission.
 * - Long Con (p70): someone the character has seduced, which cuts a Complex Task's Challenges or a conflict's start.
 * - Side Stance and Snake Strike (p180, p177): an opponent the character has Feinted.
 * - Coiled Stance (p187): an opponent whose Reflex save bonus is lower.
 * - Old School (p211): a character who shares 1 class ability or 3 feats, at the mission's Threat Level or below.
 * - Intense Stance (Whip Basics, p182): a round in the stance with no attack checks.
 * - Unfair Advantage (p203): every insight bonus with a skill check 1 higher.
 * - Local Hero (p209): the checks Networking may oppose on home turf.
 */

/** @param {unknown} value @returns {object[]} */
const entries = (value) => (Array.isArray(value) ? value.filter((entry) => entry && typeof entry === "object") : []);

/* -------------------------------------------- */
/*  Characters kept for a period                */
/* -------------------------------------------- */

/**
 * @typedef {object} KeptEntry Someone a character keeps for a period: beaten this scene, Marked this mission.
 * @property {string} uuid  The other character's.
 * @property {string} epoch The period's, as module/actions/feat-rules.js epochs() gives it.
 */

/**
 * The entries still in their period: those of earlier ones are dropped.
 * @param {KeptEntry[]|undefined} kept
 * @param {string|number} epoch
 * @returns {KeptEntry[]}
 */
export const keptIn = (kept, epoch) => entries(kept).filter((entry) => entry.epoch === String(epoch) && typeof entry.uuid === "string");

/**
 * What a character keeps once they add someone: this period's entries, and the new one.
 * @param {KeptEntry[]|undefined} kept
 * @param {string|number} epoch
 * @param {string} uuid
 * @returns {KeptEntry[]}
 */
export const withKept = (kept, epoch, uuid) => [...keptIn(kept, epoch).filter((entry) => entry.uuid !== uuid), { uuid, epoch: String(epoch) }];

/**
 * Whether a character keeps someone this period.
 * @param {KeptEntry[]|undefined} kept
 * @param {string|number} epoch
 * @param {string|null|undefined} uuid
 * @returns {boolean}
 */
export const isKept = (kept, epoch, uuid) => Boolean(uuid) && keptIn(kept, epoch).some((entry) => entry.uuid === uuid);

/* -------------------------------------------- */
/*  Absolute Certainty (p32)                    */
/* -------------------------------------------- */

/** The skill an opposed check must be made with to count for Absolute Certainty (p32). */
export const CERTAINTY_SKILL = "resolve";

/**
 * Whether winning an opposed check counts for Absolute Certainty (p32): it was the winner's Resolve check, against a
 * known opponent other than themself.
 * @param {object} input
 * @param {string} input.skill    The winner's check's skill.
 * @param {string} input.winner   The winner's uuid.
 * @param {string|null} input.loser The loser's uuid.
 * @returns {boolean}
 */
export const certaintyWin = ({ skill, winner, loser }) => skill === CERTAINTY_SKILL && Boolean(loser) && loser !== winner;

/* -------------------------------------------- */
/*  Long Con against the seduced (p70)          */
/* -------------------------------------------- */

/**
 * Those a character has seduced, once more: the list without repeats, the new one last. A seduction stays done, so the
 * list has no period.
 * @param {string[]|undefined} kept
 * @param {string} uuid
 * @returns {string[]}
 */
export const withSeduced = (kept, uuid) => [...(Array.isArray(kept) ? kept : []).filter((entry) => typeof entry === "string" && entry !== uuid), uuid];

/* -------------------------------------------- */
/*  Feints (p177, p180, p359)                   */
/* -------------------------------------------- */

/**
 * @typedef {object} FeintEntry An opponent the character has Feinted in a combat (p359).
 * @property {string} uuid   The opponent's.
 * @property {string} combat The combat's id.
 * @property {number} round  The round it was won in.
 * @property {boolean} [snake] Made with Snake Strike's free draw and Feint (p177).
 * @property {string} [weapon] The weapon Snake Strike drew for it, by id (M151): only its attacks take the die.
 * @property {boolean} [snakeSpent] A hit has taken Snake Strike's die (M151).
 * @property {boolean} [used]  An attack on them has since been made, which Side Stance's die went with (p180).
 */

/**
 * What a character keeps once they win a Feint: this combat's entries, with the opponent's replaced by the new one.
 * @param {FeintEntry[]|undefined} kept
 * @param {{uuid: string, combat: string, round: number, snake?: boolean, weapon?: string}} feint `weapon`: the one Snake
 *   Strike drew for it (M151).
 * @returns {FeintEntry[]}
 */
export function withFeint(kept, { uuid, combat, round, snake = false, weapon = "" }) {
	const others = entries(kept).filter((entry) => entry.combat === combat && entry.uuid !== uuid);
	return [...others, { uuid, combat, round: Math.trunc(Number(round)) || 0, ...(snake ? { snake: true } : {}), ...(snake && weapon ? { weapon } : {}) }];
}

/**
 * What the character's Feints say about an opponent now: whether one won this combat still waits for an attack (Side
 * Stance, p180), and whether a Snake Strike Feint was won on them this round (p177), whose die lasts the round.
 * @param {FeintEntry[]|undefined} kept
 * @param {{uuid: string, combat: string, round: number}} now
 * @returns {{feinted: boolean, snake: boolean}}
 */
export function feintState(kept, { uuid, combat, round }) {
	const entry = combat ? entries(kept).find((item) => item.uuid === uuid && item.combat === combat) : null;
	return { feinted: Boolean(entry && !entry.used), snake: Boolean(entry?.snake && entry.round === Math.trunc(Number(round))) };
}

/**
 * A Snake Strike Feint on an opponent this round (p177; M151), for module/rules/known-boxes.js snakeDie: whether there's
 * one, the weapon it drew (null when none was kept) and whether a hit has taken its die.
 * @param {FeintEntry[]|undefined} kept
 * @param {{uuid: string, combat: string, round: number}} now
 * @returns {{snake: boolean, weapon: string|null, spent: boolean}}
 */
export function snakeFeintOf(kept, { uuid, combat, round }) {
	const entry = combat ? entries(kept).find((item) => item.uuid === uuid && item.combat === combat) : null;
	const snake = Boolean(entry?.snake && entry.round === Math.trunc(Number(round)));
	return { snake, weapon: snake ? entry.weapon ?? null : null, spent: snake && Boolean(entry.snakeSpent) };
}

/**
 * The entries once an attack card's hit takes Snake Strike's die on an opponent, or a boost takes the hit back (p177;
 * M151): this round's Snake Strike Feint on them is marked spent, or not.
 * @param {FeintEntry[]|undefined} kept
 * @param {string} uuid
 * @param {boolean} spent
 * @returns {FeintEntry[]}
 */
export const withSnakeSpent = (kept, uuid, spent) => entries(kept).map((entry) => {
	if (entry.uuid !== uuid || !entry.snake) return entry;
	const { snakeSpent: _old, ...rest } = entry;
	return spent ? { ...rest, snakeSpent: true } : rest;
});

/**
 * The entries once an attack on an opponent is made: the Feint on them is used up for Side Stance's "next attack"
 * (p180). A Snake Strike Feint's die stays for the round's first hit, which the player judges (p177).
 * @param {FeintEntry[]|undefined} kept
 * @param {string} uuid
 * @returns {FeintEntry[]}
 */
export const feintsAfterAttack = (kept, uuid) => entries(kept).map((entry) => (entry.uuid === uuid ? { ...entry, used: true } : entry));

/* -------------------------------------------- */
/*  Coiled Stance (p187)                        */
/* -------------------------------------------- */

/**
 * Whether an opponent's Reflex save bonus is lower than the character's (Coiled Stance, p187). Unknown without both.
 * @param {number|undefined} theirs
 * @param {number|undefined} own
 * @returns {boolean|undefined}
 */
export function reflexBelow(theirs, own) {
	if (!Number.isFinite(theirs) || !Number.isFinite(own)) return undefined;
	return theirs < own;
}

/* -------------------------------------------- */
/*  Old School (p211)                           */
/* -------------------------------------------- */

/** What Old School's target must share with the character: 1 class ability or 3 feats (p211). */
export const OLD_SCHOOL = Object.freeze({ abilities: 1, feats: 3 });

/** @param {Iterable<string>} names @returns {Set<string>} Matched regardless of case and spacing. */
const nameSet = (names) => new Set([...(names ?? [])].map((name) => String(name).trim().toLowerCase()).filter(Boolean));

/**
 * How many names two lists share, regardless of case and spacing.
 * @param {Iterable<string>} ours
 * @param {Iterable<string>} theirs
 * @returns {number}
 */
export function sharedNames(ours, theirs) {
	const own = nameSet(ours);
	return [...nameSet(theirs)].filter((name) => own.has(name)).length;
}

/**
 * Whether two characters share at least 1 class ability or 3 feats (Old School, p211).
 * @param {{abilities?: Iterable<string>, feats?: Iterable<string>}} ours
 * @param {{abilities?: Iterable<string>, feats?: Iterable<string>}} theirs
 * @returns {boolean}
 */
export const sharesTraining = (ours, theirs) => sharedNames(ours?.abilities, theirs?.abilities) >= OLD_SCHOOL.abilities
	|| sharedNames(ours?.feats, theirs?.feats) >= OLD_SCHOOL.feats;

/**
 * Whether a character's career level or Threat Level is at most the mission's Threat Level (Old School, p211). Unknown
 * without either.
 * @param {number|undefined} level
 * @param {number|undefined} threatLevel
 * @returns {boolean|undefined}
 */
export function withinThreat(level, threatLevel) {
	if (!Number.isFinite(level) || !Number.isFinite(threatLevel)) return undefined;
	return level <= threatLevel;
}

/* -------------------------------------------- */
/*  Intense Stance (p182)                       */
/* -------------------------------------------- */

/**
 * Whether a round in the stance leaves a character ready for Intense Stance's bonus next round (p182): they made no
 * attack check in it. The caller has found them in the stance as the round ends.
 * @param {boolean} attacked Whether they made an attack check this round.
 * @returns {boolean}
 */
export const idleRoundReady = (attacked) => !attacked;

/* -------------------------------------------- */
/*  Unfair Advantage (p203)                     */
/* -------------------------------------------- */

/**
 * A skill check's modifiers with every insight bonus raised (Unfair Advantage, p203). Insight bonuses don't stack, so
 * raising each raises the one that counts by the same amount. Penalties and other types stay as they are.
 * @template {{type?: string, value: unknown}} T
 * @param {T[]} modifiers
 * @param {number} up
 * @returns {T[]}
 */
export function raisedInsight(modifiers, up) {
	const by = Math.trunc(Number(up)) || 0;
	if (!by) return modifiers;
	return modifiers.map((modifier) => (modifier?.type === "insight" && Number(modifier.value) > 0 ? { ...modifier, value: Number(modifier.value) + by } : modifier));
}

/**
 * What Unfair Advantage adds to an origin's insight bonus with a skill (p203): its raise, when there is one.
 * @param {number} insight The origin's insight bonus alone.
 * @param {number} up
 * @returns {number}
 */
export const originInsightRaise = (insight, up) => (Number(insight) > 0 ? Math.trunc(Number(up)) || 0 : 0);

/* -------------------------------------------- */
/*  Local Hero (p209)                           */
/* -------------------------------------------- */

/** The checks aimed at a Local Hero that Networking may oppose on home turf (p209). */
export const HOME_TURF_OPPOSED = Object.freeze(["investigation", "notice", "sneak", "streetwise", "survival"]);

/** The skill a Local Hero opposes them with (p209). */
export const HOME_TURF_SKILL = "networking";

/**
 * Whether a Local Hero on home turf may oppose a check with Networking (p209): it's one of the five skills.
 * @param {string} skill The other side's check's.
 * @param {string[]|undefined} skills The effect's list, or the five.
 * @returns {boolean}
 */
export const networkingOpposes = (skill, skills = HOME_TURF_OPPOSED) => (Array.isArray(skills) && skills.length ? skills : HOME_TURF_OPPOSED).includes(skill);
