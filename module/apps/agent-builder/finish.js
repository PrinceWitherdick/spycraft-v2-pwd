import { ARCHETYPE_FLAG } from "../../actions/archetypes.js";
import { noticeBuild } from "../../actions/build-notice.js";
import { activeCampaign } from "../../actions/campaign.js";
import { t, warn } from "../../i18n.js";
import { ARCHETYPE_LEVELS } from "../../rules/archetypes.js";
import { applyDraftChanges, startingXp } from "../../rules/creation.js";
import { SYSTEM_ID } from "../../system-id.js";
import { chargeBuiltDiscredited } from "../../actions/subplot-play.js";
import { serialize } from "./draft.js";
import { internals } from "./internals.js";
import { DRAFT_FLAG, LEVELS_APPLIED_HOOK, stampTakenAt, startingLevelSetting, windowId } from "./shared.js";
import { spycraftDialog } from "../../dialogs.js";
import { AGENT_IMAGE } from "../../documents/actor.js";
import { withoutVersion } from "../../rulebook/store.js";
import { firstClassArt } from "./class-art.js";
import { onceAtATime, queryUser } from "../../queries.js";

/**
 * Finishing a build or level in the character builder
 * (module/apps/AgentBuilder.js): the checks, then writing it to the agent.
 * A player's build is written at once, with no approval to wait for, and the
 * GC is told (module/actions/build-notice.js). The buttons are called with
 * the window as `this`; the rest take it as their first argument, and reach
 * the AgentBuilder class as its constructor, so this module needn't import it
 * back.
 */

/**
 * Finish the build (p14): every step's requirements met, or the GM
 * overriding them, and the points left unspent confirmed.
 */
export async function onFinish() {
	return finish(this);
}

/**
 * Level mode: gain this level and each after it the archetype plans, up to
 * the level the game starts at (p29), one at a time. Each is checked as any
 * level is, and the first with anything blocking stops there to be fixed.
 */
export async function onFinishLevels() {
	try {
		const actor = await finishPlannedLevel(this);
		if (!actor) return;
		await this.close();
		actor.sheet.render(true);
		await gainPlannedLevels(this.constructor, actor);
	} finally {
		Hooks.callAll(LEVELS_APPLIED_HOOK, this.actor);
	}
}

/**
 * "Apply levels" after the level showing: each level after it is read,
 * filled from the archetype's plan and written as its window would be,
 * without drawing one. The first that blocks opens, filled in, to be fixed;
 * past the plan's last level (ARCHETYPE_LEVELS), the next level opens for
 * the player as after any Finish.
 * @param {Actor} actor
 */
async function gainPlannedLevels(Builder, actor) {
	while (Builder.belowStartingLevel(actor)) {
		// A level window already open is brought forward as it stands.
		if (actor.system.careerLevel >= ARCHETYPE_LEVELS || foundry.applications.instances.has(windowId(actor, "level"))) {
			return Builder.open(actor, { mode: "level" });
		}
		const builder = new Builder(actor, { mode: "level" });
		let next;
		try {
			await internals(builder).prepare();
			next = await finishPlannedLevel(builder);
		} catch (error) {
			// A level the data models refuse to write stays open with its draft, as a window's Finish leaves it.
			if (builder.draft) builder.render({ force: true });
			throw error;
		}
		if (!next) return builder.render({ force: true });
		actor = next;
	}
}

/**
 * Level mode, gaining levels in a row: nothing left unspent is asked
 * about, and a level with anything blocking stops the run.
 * @returns {Promise<Actor|null>} The agent written, or null when the level stops here.
 */
async function finishPlannedLevel(app) {
	if (stale(app)) {
		warn("spycraft.builder.levelStale");
		return null;
	}
	const { blocking } = app.status();
	if (blocking) {
		warn("spycraft.archetypes.autoStopped", { level: app.draft.level, count: blocking });
		return null;
	}
	return commit(app);
}

/** @returns {boolean} Level mode: whether a level was gained or lost on the sheet since the draft was read; reopening starts it again. */
function stale(app) {
	return app.mode === "level" && app.actor.system._source.advancement.length !== app.draft.level - 1;
}

/** Builds being finished, by window: Finish pressed twice would make the agent, or gain the level, twice (M217). */
const finishing = onceAtATime();

/** Finish the build or level. */
const finish = (app) => finishing(app.id, () => runFinish(app));

/** Finish, once a press while it's under way is turned away. */
async function runFinish(app) {
	const levelMode = app.mode === "level";
	if (stale(app)) return warn("spycraft.builder.levelStale");
	const status = app.status();
	if (status.blocking) {
		if (!game.user.isGM) return warn("spycraft.builder.blocked", { count: status.blocking });
		const override = await spycraftDialog.confirm({
			window: { title: t("spycraft.builder.finish") },
			content: `<p>${t(levelMode ? "spycraft.builder.levelOverrideConfirm" : "spycraft.builder.overrideConfirm", { count: status.blocking })}</p>`
		}, app);
		if (!override) return;
	}
	if (status.confirm.length) {
		const list = status.confirm.map((issue) => `<li>${t(issue.key, issue.data)}</li>`).join("");
		const confirmed = await spycraftDialog.confirm({
			window: { title: t("spycraft.builder.finish") },
			content: `<p>${t(levelMode ? "spycraft.builder.levelConfirmIntro" : "spycraft.builder.confirmIntro")}</p><ul>${list}</ul>`
		}, app);
		if (!confirmed) return;
	}
	// A player's build is written as the GC's is, with no approval to wait for; the GC looks the sheet over later.
	let actor;
	try {
		actor = await commit(app);
	} catch (error) {
		// The player has been warned, and the build is kept to finish again.
		if (!(error instanceof AgentNotCreated)) throw error;
		// Unless the GM's client made the agent after all and cleared the draft: nothing is left here to finish.
		if (app.user && !app.constructor.hasDraft(app.user)) await app.close({ discard: true });
		return;
	}
	// A Discredited Subplot taken in the builder costs its fall now, from the starting standing (p57; M139).
	if (!levelMode) await chargeBuiltDiscredited(actor);
	await app.close();
	actor.sheet.render(true);
	// The GC is told of a player's new agent, with a button to its sheet.
	if (!levelMode) await noticeBuild(actor).catch((error) => console.error(error));
	// A game the GC starts above Level 1 goes on to the next level at once, one at a time, for whoever finished (p15, p29).
	if (app.constructor.belowStartingLevel(actor)) app.constructor.open(actor, { mode: "level" });
}

/**
 * Write the finished build or level to the agent, once it's been checked:
 * from a window's Finish, or from "Apply levels" with no window drawn.
 * @returns {Promise<Actor>} The agent written.
 */
async function commit(app) {
	const kit = internals(app);
	// A new agent starts with the XP of the level the game starts at (p29): 1,000 at Level 1.
	if (app.mode !== "level") {
		const xp = startingXp(app.draft.startingLevel < 1 ? 0 : Math.max(1, startingLevelSetting()), activeCampaign().xpScale);
		app.draft.system.xp = Math.max(app.draft.system.xp, xp);
	}
	// Nothing saves the draft from here on, and a save already under way lands first.
	kit.finished = true;
	await kit.saving;
	try {
		return await writeBuild(app);
	} catch (error) {
		kit.finished = false;
		kit.dirty = true;
		throw error;
	}
}

/**
 * Write what the build changed to the agent, keeping whatever was changed
 * on the sheet meanwhile. The agent's own data goes first, so the Career
 * Levels no longer name a class about to be removed and
 * ClassModel#_onDelete leaves them be. Then the items the build removed,
 * changed and made (the new ones with the draft ids the Career Levels
 * name), and last the kept draft.
 * @returns {Promise<Actor>} The agent written.
 */
async function writeBuild(app) {
	const kit = internals(app);
	if (app.user) return createAgent(app);
	const actor = app.actor;
	const { items } = app.draft;
	const saved = serialize(app);
	const changes = {};
	if ("name" in saved) changes.name = saved.name;
	if (saved.system.length) changes.system = applyDraftChanges({}, saved.system);
	// Later levels and mission picks follow the archetype the agent was built from.
	const archetype = app.draft.archetype ?? "";
	if (archetype !== (actor.getFlag(SYSTEM_ID, ARCHETYPE_FLAG) ?? "")) changes[`flags.${SYSTEM_ID}.${ARCHETYPE_FLAG}`] = archetype;
	// The book's class picture as the portrait, only over the default one, and as the token too where that's still the
	// default: a picture the agent or its token was given stays.
	const portrait = await portraitPath(app);
	const defaults = [AGENT_IMAGE, CONST.DEFAULT_TOKEN];
	if (portrait && defaults.includes(actor.img)) {
		changes.img = portrait;
		if (defaults.includes(actor.prototypeToken.texture.src)) changes["prototypeToken.texture.src"] = portrait;
	}
	if (Object.keys(changes).length) await actor.update(changes);
	const ids = new Set(items.map((item) => item._id));
	const gone = [...kit.base].filter((id) => !ids.has(id) && actor.items.has(id));
	if (gone.length) await actor.deleteEmbeddedDocuments("Item", gone);
	// An item deleted on the sheet meanwhile stays deleted.
	const changed = saved.items.filter((entry) => kit.base.has(entry._id) && entry.changes.length && actor.items.has(entry._id))
		.map((entry) => ({ ...applyDraftChanges({}, entry.changes), _id: entry._id }));
	if (changed.length) await actor.updateEmbeddedDocuments("Item", changed);
	// A feat the build adds says the level it came at, as the agent was made or the level gained (F-134, F-196).
	const added = items.filter((item) => !kit.base.has(item._id) && !actor.items.has(item._id)).map((item) => stampTakenAt(item, app));
	if (added.length) await actor.createEmbeddedDocuments("Item", added, { keepId: true });
	await actor.unsetFlag(SYSTEM_ID, app.constructor.draftFlag(app.mode));
	return actor;
}

/**
 * The book's picture of the first class, when the description step's tick took it as the portrait and the GC's import
 * saved it (class-art.js): its path without the cache-busting query, for the agent's `img` and token. Never when
 * gaining a level.
 * @returns {Promise<string|null>}
 */
async function portraitPath(app) {
	if (!app.draft.portrait) return null;
	const { art } = await firstClassArt(app);
	return art ? withoutVersion(art) : null;
}

/**
 * Create an agent not created yet, owned by the user whose build it is,
 * and clear the draft from their flags. Its items keep the draft's ids,
 * which the Career Levels name. A player with no character yet gets this
 * agent as theirs. A player Foundry doesn't let create actors (by default
 * only Assistant GMs and up may) has the active GM's client create it
 * (CREATE_QUERY).
 * @returns {Promise<Actor>}
 */
async function createAgent(app) {
	const { name, system, items } = app.draft;
	const data = { name: name || t("spycraft.builder.unnamed"), system, items };
	if (app.draft.archetype) data.flags = { [SYSTEM_ID]: { [ARCHETYPE_FLAG]: app.draft.archetype } };
	const portrait = await portraitPath(app);
	if (portrait) Object.assign(data, { img: portrait, prototypeToken: { texture: { src: portrait } } });
	if (game.user.isGM || game.user.can("ACTOR_CREATE")) return makeAgent(data, app.user);
	// The GM's client makes an agent only for a user with a build kept, and a build that isn't made stays kept. Finish
	// stops the debounced save, so one changed and finished at once is kept here first.
	if (!app.constructor.hasDraft(app.user)) await app.user.setFlag(SYSTEM_ID, DRAFT_FLAG, JSON.stringify(serialize(app)));
	const gm = game.users.activeGM;
	if (!gm) {
		warn("spycraft.builder.noGM");
		throw new AgentNotCreated("No GM is logged in to create the agent.");
	}
	let id;
	try {
		id = await queryUser(gm, CREATE_QUERY, { data, token: createToken(app) }, { timeout: CREATE_TIMEOUT });
	} catch (error) {
		console.error(error);
		warn("spycraft.builder.createFailed");
		throw new AgentNotCreated("The GM's client didn't answer.");
	}
	const actor = game.actors.get(id);
	if (actor) return actor;
	warn("spycraft.builder.createFailed");
	throw new AgentNotCreated("The GM's client didn't create the agent.");
}

/** The query a player's Finish sends the active GM when Foundry doesn't let them create actors (createAgent). */
const CREATE_QUERY = `${SYSTEM_ID}.createAgent`;

/** How long a player waits for the GM's client to create their agent, in ms. */
const CREATE_TIMEOUT = 60_000;

/** A player's agent the GM's client couldn't make, or didn't answer for in time: they've been warned already. */
class AgentNotCreated extends Error {}

/** Each window's token for the createAgent query, the same on every try, so a retry gets the agent a late answer made. */
const CREATE_TOKENS = new WeakMap();

/** @returns {string} The window's createAgent token. */
function createToken(app) {
	if (!CREATE_TOKENS.has(app)) CREATE_TOKENS.set(app, foundry.utils.randomID());
	return CREATE_TOKENS.get(app);
}

/** The active GM's answers to createAgent, by user and token: the agent's id, or the creation under way. */
const CREATED = new Map();

/**
 * Create the agent for a user: theirs alone unless they're a GM, their
 * character if they have none, their draft cleared.
 * @param {object} data The actor's data.
 * @param {User} user Whose build it is.
 * @returns {Promise<Actor>}
 */
async function makeAgent(data, user) {
	const { NONE, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
	const made = { ...data, type: "agent" };
	if (!user.isGM) made.ownership = { default: NONE, [user.id]: OWNER };
	const actor = await Actor.implementation.create(made);
	await user.unsetFlag(SYSTEM_ID, DRAFT_FLAG);
	if (!user.isGM && !user.character) await user.update({ character: actor.id });
	return actor;
}

/**
 * The active GM's client creates the agent a player built, as theirs (createAgent). Only for a user with a build kept
 * (a player can't make agents any other way), and once for each of their window's tokens: a try again after an answer
 * that came too late gets the agent already made. Only what a build writes is taken from the request.
 * @param {{data: object, token: string}} query
 * @param {{user: User}} context The player who asked.
 * @returns {Promise<string|null>} The agent's id, or null when the user has no build to make.
 */
async function answerCreate({ data, token } = {}, { user } = {}) {
	if (!user || typeof token !== "string" || !token) return null;
	const key = `${user.id}.${token}`;
	if (CREATED.has(key)) return CREATED.get(key);
	if (!user.getFlag(SYSTEM_ID, DRAFT_FLAG) || !data || typeof data !== "object") return null;
	const { name, system, items, img } = data;
	const made = { name: String(name || t("spycraft.builder.unnamed")), system, items: Array.isArray(items) ? items : [] };
	const archetype = data.flags?.[SYSTEM_ID]?.[ARCHETYPE_FLAG];
	if (typeof archetype === "string" && archetype) made.flags = { [SYSTEM_ID]: { [ARCHETYPE_FLAG]: archetype } };
	if (typeof img === "string" && img) Object.assign(made, { img, prototypeToken: { texture: { src: img } } });
	const creating = makeAgent(made, user).then((actor) => actor.id);
	CREATED.set(key, creating);
	try {
		const id = await creating;
		CREATED.set(key, id);
		return id;
	} catch (error) {
		CREATED.delete(key);
		throw error;
	}
}

/** Called during init. */
export function registerFinish() {
	CONFIG.queries[CREATE_QUERY] = answerCreate;
}
