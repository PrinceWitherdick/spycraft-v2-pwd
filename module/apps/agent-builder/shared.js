import { POINT_BUY_COST } from "../../rules/core-tables.js";
import { SETTINGS, safeSetting } from "../../settings.js";
import { TAKEN_AT_FLAG } from "../../rules/partners.js";
import { SYSTEM_ID } from "../../system-id.js";

/**
 * The character builder's (module/apps/AgentBuilder.js) flags, window ids and
 * constants, and the small helpers its modules share.
 */

/**
 * The actor flag that keeps an unfinished build between sessions, as JSON:
 * only what the build changed (serialize in agent-builder/draft.js), so it stays small
 * and what's done on the sheet in the meantime isn't undone.
 */
export const DRAFT_FLAG = "draft";

/** The flag that keeps a level being gained, in the same shape. */
export const LEVEL_DRAFT_FLAG = "levelDraft";

/**
 * The actor flag set when a new agent's owner chose to fill the sheet in by
 * hand: its sheet stops opening on the choice between the builder and the
 * sheet (templates/actor/agent/start.hbs), and the Build button stays.
 */
export const BY_HAND_FLAG = "byHand";

/** The shape of the draft kept; one in another shape is started again. */
export const DRAFT_VERSION = 2;

/**
 * The window's modes: building a new agent (Chapter 1's steps) or gaining one
 * Career Level (p15, p29).
 */
export const BUILDER_MODES = Object.freeze(["create", "level"]);

/** Called with the agent once "Apply levels" is done, whether it reached the starting level or stopped at a level to fix. */
export const LEVELS_APPLIED_HOOK = `${SYSTEM_ID}.levelsApplied`;

/** The steps whose level mode partial differs from creation's. */
export const LEVEL_PARTIALS = Object.freeze({ class: "level-class", attributes: "level-attributes" });

/** Partials the steps share. */
export const SHARED_PARTIALS = Object.freeze(["class-card", "class-row", "class-picks"]);

/** The scores the point buy prices (Table 1.1, p17). */
const POINT_BUY_SCORES = Object.keys(POINT_BUY_COST).map(Number);
export const POINT_BUY_MIN = Math.min(...POINT_BUY_SCORES);
export const POINT_BUY_MAX = Math.max(...POINT_BUY_SCORES);

/**
 * The Career Level the GC starts new agents at (p29); the builder makes 0 or
 * 1, and level mode the rest.
 * @returns {number}
 */
export const startingLevelSetting = () => safeSetting(SETTINGS.startingLevel, 1);

/**
 * @param {Actor} actor
 * @param {string} [mode="create"] One of BUILDER_MODES.
 * @returns {string} The id of an agent's builder or level-up window.
 */
export const windowId = (actor, mode = "create") => `${SYSTEM_ID}-${mode === "level" ? "level" : "builder"}-${actor.id}`;

/**
 * Close every open builder of the agent's, throwing its draft away (AgentBuilder#_preClose): for a reset or a
 * deleted agent, whose draft must not be written back.
 * @param {Actor} actor
 * @returns {Promise<unknown>} Resolves once no builder will save to the agent.
 */
export const closeBuilders = (actor) => Promise.all(BUILDER_MODES.map((mode) =>
	foundry.applications.instances.get(windowId(actor, mode))?.close({ discard: true })));

/**
 * @param {User} user
 * @returns {string} The id of the builder for a user's agent not created yet: one at a time.
 */
export const newWindowId = (user) => `${SYSTEM_ID}-builder-new-${user.id}`;

/** The compendium each kind of choice comes from, and the index fields the window reads. */
export const CATALOG_PACKS = Object.freeze({
	class: { pack: "classes", fields: ["system.tier", "system.vitalityDie", "system.skillPoints", "system.proficiencies", "system.prerequisites",
		"system.description", "system.classSkills", "system.coreAbility", "system.abilities"] },
	talent: { pack: "talents", fields: ["system.description", "system.category"] },
	specialty: { pack: "specialties", fields: ["system.description", "system.category"] },
	feat: { pack: "feats", fields: ["system.tree", "system.prerequisites", "system.repeatable", "system.maxTimes"] }
});

/**
 * A new random id for an item in the draft, so Finish can keep it.
 * @returns {string}
 */
export const newId = () => foundry.utils.randomID();

/**
 * Record a skill's ranks bought at one Career Level, with 0 at the levels
 * before it rather than holes.
 * @param {{bought: (number|null)[]}} skill The draft's skill.
 * @param {number} levelIndex
 * @param {number} ranks
 */
export function setRanks(skill, levelIndex, ranks) {
	const bought = Array.from({ length: Math.max(skill.bought.length, levelIndex + 1) }, (_, index) => skill.bought[index] ?? 0);
	bought[levelIndex] = ranks;
	skill.bought = bought;
}

/**
 * The draft's items of a type, in the order added.
 * @param {string} type
 * @returns {object[]}
 */
export function draftItems(app, type) {
	return app.draft.items.filter((item) => item.type === type);
}

/**
 * A feat's data marked with the Career Level it's taken at, unless it says already: the level being gained in the
 * level window, 0 for one taken as the agent is made (F-134, F-196; module/actions/partners.js stamps the rest).
 * @param {object} data A feat's data, changed in place.
 * @param {{mode: string, draft: {level?: number}}} app The builder.
 * @returns {object} The same data.
 */
export function stampTakenAt(data, app) {
	if (data?.type !== "feat" || Number.isFinite(data.flags?.[SYSTEM_ID]?.[TAKEN_AT_FLAG])) return data;
	const level = app.mode === "level" ? Number(app.draft.level) || 0 : 0;
	foundry.utils.setProperty(data, `flags.${SYSTEM_ID}.${TAKEN_AT_FLAG}`, level);
	return data;
}
