import { ARCHETYPE_FLAG } from "../../actions/archetypes.js";
import { approveBuild, returnBuild, sendForReview, withdrawReview } from "../../actions/build-review.js";
import { activeCampaign } from "../../actions/campaign.js";
import { t, warn } from "../../i18n.js";
import { ARCHETYPE_LEVELS } from "../../rules/archetypes.js";
import { applyDraftChanges, startingXp } from "../../rules/creation.js";
import { SYSTEM_ID } from "../../system-id.js";
import { chargeBuiltDiscredited } from "../../actions/subplot-play.js";
import { serialize } from "./draft.js";
import { internals } from "./internals.js";
import { DRAFT_FLAG, LEVELS_APPLIED_HOOK, startingLevelSetting, windowId } from "./shared.js";
import { spycraftDialog } from "../../dialogs.js";
import { AGENT_IMAGE } from "../../documents/actor.js";
import { withoutVersion } from "../../rulebook/store.js";
import { firstClassArt } from "./class-art.js";

/**
 * Finishing a build or level in the character builder
 * (module/apps/AgentBuilder.js): the checks, the GC's review of a player's
 * build, and writing it to the agent. The buttons are called with the window
 * as `this`; the rest take it as their first argument, and reach the
 * AgentBuilder class as its constructor, so this module needn't import it back.
 */

/**
 * Finish the build (p14): every step's requirements met, or the GM
 * overriding them, and the points left unspent confirmed. A player's build
 * then goes to the GM, whose Finish approves it (p55, p62–63).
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

/** Finish the build or level. */
async function finish(app) {
	if (app.locked) return;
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
	// The GC approves every player's build (p55, p62–63). A level goes straight to the agent.
	if (!levelMode && !game.user.isGM) return submit(app);
	const review = app.review;
	const actor = await commit(app);
	// A Discredited Subplot taken in the builder costs its fall now, from the starting standing (p57; M139).
	if (!levelMode) await chargeBuiltDiscredited(actor);
	await app.close();
	actor.sheet.render(true);
	const below = app.constructor.belowStartingLevel(actor);
	// A player's build: they're told, and gain the levels after 1 themselves, from the Career tab.
	if (review) return approveBuild(review, app.holder, actor, below ? startingLevelSetting() : 0);
	// A game the GC starts above Level 1 goes on to the next level at once, one at a time (p15, p29).
	if (below) app.constructor.open(actor, { mode: "level" });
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
 * A player's finished build goes to the GM (module/actions/build-review.js),
 * kept as it stands. It can't be changed until the GM sends it back or the
 * player withdraws it.
 */
async function submit(app) {
	const kit = internals(app);
	kit.dirty = true;
	await kit.saving;
	await kit.saveDraft();
	await sendForReview(app.holder, app.draft.name);
	ui.notifications.info(t("spycraft.builder.review.sent", { name: app.draft.name }));
	await app.close();
}

/** Take a build back from the GM, to change it. */
export async function onWithdraw() {
	await withdrawReview(this.holder);
	await this.render();
}

/** The GM sends a player's build back with a note saying what to change; the GM's own changes are kept with it. */
export async function onSendBack() {
	const kit = internals(this);
	const note = await spycraftDialog.prompt({
		window: { title: t("spycraft.builder.review.sendBack") },
		content: `<p>${t("spycraft.builder.review.noteHint")}</p><textarea name="note" rows="4"></textarea>`,
		ok: { label: t("spycraft.builder.review.sendBack"), icon: "fa-solid fa-reply", callback: (_event, button) => button.form.elements.note.value }
	}, this);
	if (note == null) return;
	await kit.saving;
	await kit.saveDraft();
	await returnBuild(this.holder, note.trim());
	await this.close();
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
	const added = items.filter((item) => !kit.base.has(item._id) && !actor.items.has(item._id));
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
 * agent as theirs.
 * @returns {Promise<Actor>}
 */
async function createAgent(app) {
	const { name, system, items } = app.draft;
	const user = app.user;
	const { NONE, OWNER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
	const data = { name: name || t("spycraft.builder.unnamed"), type: "agent", system, items };
	if (app.draft.archetype) data.flags = { [SYSTEM_ID]: { [ARCHETYPE_FLAG]: app.draft.archetype } };
	const portrait = await portraitPath(app);
	if (portrait) Object.assign(data, { img: portrait, prototypeToken: { texture: { src: portrait } } });
	if (!user.isGM) data.ownership = { default: NONE, [user.id]: OWNER };
	const actor = await Actor.implementation.create(data);
	await user.unsetFlag(SYSTEM_ID, DRAFT_FLAG);
	if (!user.isGM && !user.character) await user.update({ character: actor.id });
	return actor;
}
