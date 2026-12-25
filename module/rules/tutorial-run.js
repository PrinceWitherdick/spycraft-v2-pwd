/**
 * One run of the tutorial (M214, docs/plans/m213-m215-tutorial.md §4.4 and §5): the flag everything a run makes carries,
 * and whose part a character plays in it. The coach's own glue, not the book's rules.
 */

/**
 * The system's flag on every document a run makes: the run's id, and on a character the part it plays.
 * @typedef {{run: string, part?: "agent"|"guard"|"porter"}} TutorialFlag
 */
export const TUTORIAL_FLAG = "tutorial";

/**
 * Whether a document was made by a run of the tutorial.
 * @param {object|null|undefined} flags The system's flags on it.
 * @returns {boolean}
 */
export const isTutorialMade = (flags) => Boolean(flags?.[TUTORIAL_FLAG]?.run);

/**
 * Whether a character is the tutorial's agent, whom the reader plays even where no player owns them.
 * @param {object|null|undefined} flags
 * @returns {boolean}
 */
export const playsTutorialAgent = (flags) => isTutorialMade(flags) && flags[TUTORIAL_FLAG].part === "agent";

/**
 * A character's part in one run.
 * @param {object|null|undefined} flags
 * @param {string} run The run's id.
 * @returns {string|null} Null for anyone else, another run's among them.
 */
export const partIn = (flags, run) => (run && flags?.[TUTORIAL_FLAG]?.run === run ? flags[TUTORIAL_FLAG].part ?? null : null);
