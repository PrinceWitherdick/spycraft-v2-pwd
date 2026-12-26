/**
 * One run of the tutorial (M214, docs/plans/m213-m215-tutorial.md §4.4 and §5): the flag everything a run makes carries,
 * and whose part a character plays in it. The coach's own glue, not the book's rules.
 */

/**
 * The system's flag on every document a run makes: the run's id, and on a character the part it plays.
 * In a group's run (M215) an agent's also has its player, and a guard's token its number.
 * @typedef {{run: string, part?: "agent"|"guard"|"porter", user?: string, index?: number}} TutorialFlag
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
 * Whether a document was made by one run.
 * @param {object|null|undefined} flags The system's flags on it.
 * @param {string} run The run's id.
 * @returns {boolean}
 */
export const madeBy = (flags, run) => Boolean(run) && flags?.[TUTORIAL_FLAG]?.run === run;

/**
 * A character's part in one run.
 * @param {object|null|undefined} flags
 * @param {string} run The run's id.
 * @returns {string|null} Null for anyone else, another run's among them.
 */
export const partIn = (flags, run) => (madeBy(flags, run) ? flags[TUTORIAL_FLAG].part ?? null : null);

/**
 * A run as the world setting `tutorialRun` keeps it. An empty object is no run.
 * @typedef {object} TutorialRun
 * @property {string} id
 * @property {string} user The GC who plays it.
 * @property {string} scene The scene it made.
 * @property {string} page Its briefing's uuid.
 * @property {{scene: string|null, gcDice: number, active?: string|null, characters?: Record<string, string|null>}} before
 *   What to put back: the scene the GC was looking at, the GC's action dice, and for a group the active scene and each
 *   player's own character by user id.
 * @property {number} gcDice The GC's dice as the run last left them. Any other count now is someone else's doing.
 * @property {string[]} staged The steps whose stage has been set, so going Back doesn't set it again.
 * @property {import("./tutorial.js").Progress|null} progress The GC's place, or the reader's when they're alone.
 * @property {import("./tutorial-group.js").GroupRecord} [group] A group's run, once it's all made.
 * @property {boolean} [clearing] A group's run that's being taken away.
 */

/**
 * Whether a message is a card or note the system made, rather than something the table typed.
 * @param {{content?: string, flags?: object}} message The message, with the system's flags.
 * @returns {boolean}
 */
export const isSystemCard = ({ content = "", flags }) => Object.keys(flags ?? {}).length > 0 || /class="[^"]*\bspycraft\b/.test(content);

/**
 * Whether a chat message belongs to a run, to be taken away with it: one marked as the run's, or a card that names one
 * of its characters. What the table typed is theirs, whoever they spoke as.
 * @param {{content?: string, flags?: object, speaker?: {actor?: string|null}}} message The message, with the system's flags.
 * @param {{run: string, actors: string[]}} of The run's id and its characters' ids.
 * @returns {boolean}
 */
export function isRunMessage(message, { run, actors }) {
	if (madeBy(message.flags, run)) return true;
	if (!isSystemCard(message)) return false;
	const said = JSON.stringify(message.flags ?? {});
	return actors.some((id) => message.speaker?.actor === id || said.includes(id));
}

/**
 * The steps whose stages are still to be set, in order: those the reader has come to in the chapter, since one whose
 * thing was already so is passed without being shown.
 * @param {import("./tutorial.js").Progress} progress
 * @param {import("./tutorial.js").Script} script
 * @param {string[]} staged
 * @returns {import("./tutorial.js").Step[]}
 */
export function stagesDue(progress, script, staged) {
	const reached = [...progress.trail, progress.step];
	const chapter = script.chapters.find(({ id }) => id === progress.chapter);
	return (chapter?.steps ?? []).filter(({ id, stage }) => stage && reached.includes(id) && !staged.includes(id));
}

/**
 * Whether the GC's dice were changed by something other than the run, so putting the old count back needs asking first.
 * @param {TutorialRun} run
 * @param {number} now
 * @returns {boolean}
 */
export const gcDiceMoved = (run, now) => now !== run.gcDice && now !== run.before.gcDice;
