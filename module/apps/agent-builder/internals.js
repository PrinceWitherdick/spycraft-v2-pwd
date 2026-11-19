/**
 * What the character builder's modules (module/apps/agent-builder/) reach of
 * a builder window's own state and steps, which the AgentBuilder class keeps
 * in private fields: each window hands its own over as it's made.
 */

/**
 * @typedef {object} BuilderInternals
 * @property {object|null} catalog What the window offers from the compendiums and the world.
 * @property {object|null} before Level mode: the agent before the new level.
 * @property {object} featFilter The feat list's filter.
 * @property {{talent: string, specialty: string}} originFilter The kind each half of the Origin step shows.
 * @property {object[]} archetypeNotes What the archetype last filled in couldn't make as planned.
 * @property {Set<string>} base The ids of the agent's items when the draft was read.
 * @property {{name: string, system: object, items: Map<string, object>}} snapshot The agent as the draft was read from it.
 * @property {Map<string, string>} sources Where each item the build fetched came from.
 * @property {Promise|null} saving The save of the draft under way.
 * @property {boolean} dirty Whether the draft has changes not yet saved.
 * @property {boolean} finished Whether Finish has started writing the build.
 * @property {boolean} pendingFill Level mode: a new level the archetype plans, to fill.
 * @property {boolean} canSave Whether this user may keep the draft where it's kept.
 * @property {(key: string, text?: string) => Promise<string>} enrich
 * @property {() => Promise<Set<string>>} gearListed The heldKey of everything the gear step offers.
 * @property {(cls: object) => {allowed: boolean, unmet: string[]}} classEntry
 * @property {(change: (draft: object) => void) => Promise<void>} change
 * @property {(uuid: string, id?: string) => Promise<object|null>} sourceItem
 * @property {(fill: Function) => Promise<boolean>} fillFromArchetype
 * @property {() => Promise<void>} saveDraft
 * @property {() => Promise<void>} prepare
 */

/** Each window's internals. */
const INTERNALS = new WeakMap();

/**
 * @param {import("../AgentBuilder.js").AgentBuilder} app
 * @returns {BuilderInternals}
 */
export const internals = (app) => INTERNALS.get(app);

/**
 * Called by each window as it's made.
 * @param {import("../AgentBuilder.js").AgentBuilder} app
 * @param {BuilderInternals} kit
 */
export function keepInternals(app, kit) {
	INTERNALS.set(app, kit);
}
