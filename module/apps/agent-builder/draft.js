import { ARCHETYPE_FLAG } from "../../actions/archetypes.js";
import { agentSetupUpdate } from "../../actions/campaign-setup.js";
import { archetypeByKey } from "../../archetypes/index.js";
import { ARCHETYPE_LEVELS } from "../../rules/archetypes.js";
import { canGainLevel } from "../../rules/classes.js";
import { CREATION_STEPS, LEVEL_STEPS, applyDraftChanges, draftChanges } from "../../rules/creation.js";
import { SYSTEM_ID } from "../../system-id.js";
import { internals } from "./internals.js";
import { DRAFT_VERSION, startingLevelSetting } from "./shared.js";
import { reviewRows } from "./steps-concept-to-class.js";

/**
 * The character builder's draft (module/apps/AgentBuilder.js): read from the
 * agent with a kept draft's changes on top, and what the flag keeps of it.
 * Each function takes the builder window.
 */

/**
 * The draft: the agent as it is now, with a kept draft's changes on top.
 * Items the build removed stay removed, and anything added to the agent
 * since joins the draft.
 */
export async function loadDraft(app) {
	const kit = internals(app);
	const saved = app.constructor.savedDraft(app.holder, app.mode);
	const source = app.actor.toObject();
	// An agent not created yet starts with no name, so the Concept step asks for one.
	if (app.user) source.name = "";
	// A level kept for a Career Level the agent has since gained (or lost) on the sheet is started again.
	const level = source.system.advancement.length + 1;
	const current = saved?.version === DRAFT_VERSION && (app.mode === "create" || saved.level === level);
	const kept = current ? saved : null;
	// A draft in an older shape is started again, and replaced when the window closes.
	kit.dirty = Boolean(saved) && !kept;
	// The agent's items when the draft was kept, and what the build did with each.
	const earlier = new Set(kept?.base ?? []);
	const entries = new Map((kept?.items ?? []).map((entry) => [entry._id, entry]));
	kit.base = new Set(source.items.map((item) => item._id));
	kit.snapshot = { name: source.name, system: foundry.utils.deepClone(source.system), items: new Map() };
	kit.sources = new Map();
	const items = [];
	for (const item of source.items) {
		const entry = entries.get(item._id);
		if (earlier.has(item._id) && !entry) continue;
		kit.snapshot.items.set(item._id, foundry.utils.deepClone(item));
		items.push(earlier.has(item._id) ? applyDraftChanges(item, entry.changes) : item);
	}
	for (const entry of kept?.items ?? []) {
		// Items on the agent are done above, and one deleted on the sheet since stays deleted.
		if (kit.base.has(entry._id) || earlier.has(entry._id)) continue;
		if (entry.uuid) {
			const data = await kit.sourceItem(entry.uuid, entry._id);
			if (data) items.push(applyDraftChanges(data, entry.changes));
		} else if (entry.data) items.push(entry.data);
	}
	app.draft = {
		name: kept?.name ?? source.name,
		// The builder makes Level 0 or 1 (p29); a game the GC starts higher goes on in level mode.
		startingLevel: kept?.startingLevel ?? Math.min(1, startingLevelSetting()),
		step: kept?.step ?? (app.mode === "level" ? LEVEL_STEPS[0] : CREATION_STEPS[0]),
		system: applyDraftChanges(source.system, kept?.system),
		items,
		// The archetype the build follows (module/actions/archetypes.js): the draft's, or the one the agent was built from.
		archetype: kept?.archetype ?? (app.user ? "" : app.actor.getFlag(SYSTEM_ID, ARCHETYPE_FLAG) ?? ""),
		// Whether the agent takes the book's picture of its first class as its portrait (the description step).
		portrait: Boolean(kept?.portrait)
	};
	// A new agent starts with the campaign setup's names where its own are blank (module/actions/campaign-setup.js).
	if (app.mode === "create" && !kept) {
		for (const [path, value] of Object.entries(agentSetupUpdate(app.draft.system))) {
			foundry.utils.setProperty(app.draft, path, value);
		}
	}
	if (app.mode === "level") startLevel(app, level, Boolean(kept));
}

/**
 * Level mode: remember the agent as it stands before the level, and add the
 * level itself to a new draft, in the class of the last level when it has
 * room (p29), or at Level 0 the one class held. Its vitality die is rolled in the window.
 * @param {number} level The Career Level being gained.
 * @param {boolean} kept Whether the draft already holds it.
 */
function startLevel(app, level, kept) {
	const kit = internals(app);
	const system = app.actor.system;
	kit.before = {
		careerLevel: system.careerLevel,
		warnings: [...system.warnings],
		allowances: foundry.utils.deepClone(system.allowances),
		wealth: { ...system.wealth },
		facts: foundry.utils.deepClone(system.prerequisiteFacts),
		rows: reviewRows(system)
	};
	app.draft.level = level;
	if (kept) return;
	const advancement = app.draft.system.advancement;
	// A Level 0 agent has no last level: the one class it holds is the level's (F-011).
	const held = app.draft.items.filter((item) => item.type === "class");
	const last = advancement.length ? app.draft.items.find((item) => item._id === advancement.at(-1)?.class) : held.length === 1 ? held[0] : null;
	const room = last && canGainLevel(advancement, last._id, last.system.tier).allowed;
	// Kept with the first change, so a level only looked at leaves nothing behind.
	advancement.push({ class: room ? last._id : "", vitality: 0, attribute: "" });
	// An archetype's plan fills the level in, once the catalog is read too (_prepareContext).
	kit.pendingFill = Boolean(archetypeByKey(app.draft.archetype)) && level <= ARCHETYPE_LEVELS;
}

/**
 * What the flag keeps of the draft: the changes to the agent's own data
 * and items, each item fetched for the build as where it's from and its
 * changes since, and only the items made in the window whole.
 * @returns {object}
 */
export function serialize(app) {
	const kit = internals(app);
	const { name, startingLevel, level, step, system, items, archetype, portrait } = app.draft;
	const saved = {
		version: DRAFT_VERSION,
		...(app.mode === "level" ? { level } : { startingLevel }),
		...(archetype ? { archetype } : {}),
		...(portrait ? { portrait } : {}),
		step,
		base: [...kit.base],
		system: draftChanges(kit.snapshot.system, system),
		items: items.map((item) => {
			const id = item._id;
			const changes = () => draftChanges(kit.snapshot.items.get(id), item);
			if (kit.base.has(id)) return { _id: id, changes: changes() };
			if (kit.sources.has(id)) return { _id: id, uuid: kit.sources.get(id), changes: changes() };
			return { _id: id, data: item };
		})
	};
	if (name !== kit.snapshot.name) saved.name = name;
	return saved;
}
