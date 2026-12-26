import { packDocumentByName, packDocumentWhere } from "../apps/pack-entries.js";
import { spycraftDialog } from "../dialogs.js";
import { deletionUpdate } from "../foundry-compat.js";
import { t } from "../i18n.js";
import { serialQueue } from "../queries.js";
import { TUTORIAL_FLAG, gcDiceMoved, isRunMessage, madeBy, partIn } from "../rules/tutorial-run.js";
import { SETTINGS, patchSetting, safeSetting, setSetting } from "../settings.js";
import { SYSTEM_ID, SYSTEM_PATH } from "../system-id.js";
import { CAST, GUARD_WEAPON, PLAN, SQUARE, planWalls } from "../tutorial/scene.js";
import { gcDice, startingDice } from "./action-dice.js";
import { BRIEFING_TYPE } from "./briefing.js";
import { backOnFeet } from "./conditions.js";
import { enlist } from "./scene.js";
import { FORCED_MOVE } from "./token-moves.js";
import { NO_WRAP_UP } from "./wrap-up.js";

/**
 * What a run of the tutorial makes in the world, and how it's taken away again (M214 and M215,
 * docs/plans/m213-m215-tutorial.md §5): the map, the characters, the briefing and the fight. One person's run
 * (module/actions/tutorial.js) and a group's (module/actions/tutorial-group.js) are both made from these. Everything
 * carries the system's `tutorial` flag, and what a run changes that isn't its own is written in its record first, to be put back.
 */

/** The mission is at the first level (p425) and Caliber, which the GC's dice go by (p399). */
const LEVEL = 1;
export const CALIBER = 1;

/** A player's place in a group's run, on their own User: they can't write the run's record. */
export const PLACE_FLAG = "tutorialPlace";

/** World collections a run leaves things in, in the order they're taken away: nothing points at what's already gone. */
const TAKEN_AWAY = Object.freeze(["scenes", "actors", "journal", "folders"]);

/**
 * @typedef {object} LiveRun The run on this browser.
 * @property {string} id
 * @property {string} scene
 * @property {import("../apps/CoachPanel.js").CoachPanel} coach
 * @property {() => void} stop Puts its coach away and stops it listening.
 * @property {boolean} [group] A group's, which has the rest (module/actions/tutorial-group.js).
 * @property {boolean} [gc] Whether this is the browser of the GC who runs it.
 * @property {string} [chapter] The chapter this browser last saw open.
 * @property {{user: string, signal: import("../rules/tutorial.js").Signal}[]} [seen] What the GC's browser has seen for a
 *   player and not yet been able to write down, as their place hasn't reached it.
 */

/** `live.run` is null without a run. @type {{run: LiveRun|null}} */
export const live = { run: null };

/** Changes to the run's map and record, one after another: a step's map is set before the next step's. */
export const stages = serialQueue();

export const flagsOf = (document) => document?.flags?.[SYSTEM_ID];

/** What a run wrote on something it made. @returns {Partial<import("../rules/tutorial-run.js").TutorialFlag>} Empty on anything else. */
export const tagOf = (document) => flagsOf(document)?.[TUTORIAL_FLAG] ?? {};

/** A character's part in a run, or null. */
export const playsIn = (actor, run) => partIn(flagsOf(actor), run);

/** A run's agents, in no order. @returns {Actor[]} */
export const agentsOf = (run) => game.actors.filter((actor) => playsIn(actor, run.id) === "agent");

/** The players who could join: logged in, and not a GC. @returns {User[]} */
export const playersHere = () => game.users.filter((user) => user.active && !user.isGM);

/** @returns {import("../rules/tutorial-run.js").TutorialRun|null} The run under way in this world, on screen or paused. */
export function currentRun() {
	const run = safeSetting(SETTINGS.tutorialRun, null);
	return run?.id ? run : null;
}

/** Change the run's record, unless it's another's or gone by now. */
export const patchRun = (id, changes) => patchSetting(SETTINGS.tutorialRun, (stored) => (stored?.id === id ? { ...stored, ...changes(stored) } : null));

/**
 * Make a run this GC's, when another who has left began it, so that who's playing it is told by the right name.
 * @param {import("../rules/tutorial-run.js").TutorialRun} run
 * @returns {Promise<import("../rules/tutorial-run.js").TutorialRun>}
 */
export const takeOver = async (run) => (run.user === game.user.id ? run : await patchRun(run.id, () => ({ user: game.user.id })) ?? run);

/** The flags of something a run makes. */
export const runFlags = (run, more = {}) => ({ [SYSTEM_ID]: { [TUTORIAL_FLAG]: { run, ...more } } });

/**
 * Begin a run's record, with what the run may change that isn't its own as it is now. It's written before anything is
 * made, so a run that fails part way can still be cleared up.
 * @param {object} [more] More of the record's `before`.
 * @returns {Promise<string>} The run's id.
 */
export async function beginRecord(more = {}) {
	const id = foundry.utils.randomID();
	const before = { scene: canvas.scene?.id ?? null, gcDice: gcDice(), ...more };
	await setSetting(SETTINGS.tutorialRun, { id, user: game.user.id, scene: "", page: "", before, gcDice: before.gcDice, staged: [], progress: null });
	return id;
}

/* -------------------------------------------- */
/*  Making it                                    */
/* -------------------------------------------- */

/** A folder for each kind of the run's documents. @returns {Promise<{actors: string, scenes: string, journal: string}>} */
export async function makeFolders(flags) {
	const [actors, scenes, journal] = await Promise.all(["Actor", "Scene", "JournalEntry"]
		.map((type) => CONFIG.Folder.documentClass.create({ name: t("spycraft.tutorial.folder"), type, flags })));
	return { actors: actors.id, scenes: scenes.id, journal: journal.id };
}

/** A sample character's data, by its pack and id. */
async function sampleData({ pack, id }) {
	const source = await packDocumentWhere(pack, (index) => index.find((entry) => entry._id === id));
	if (!source) throw new Error(`The tutorial's "${id}" isn't in the "${pack}" compendium.`);
	return game.actors.fromCompendium(source);
}

/** An agent as they start: their own token, and the agent file, which the coach points at whichever sheet this world opens agents with. */
export const agentData = (data, { folder, flags }) => foundry.utils.mergeObject(data, {
	folder, flags: { ...flags, core: { sheetClass: `${SYSTEM_ID}.ModernAgentSheet` } }, "prototypeToken.actorLink": true
}, { inplace: true });

/** A ready-made agent's data. */
export const readyAgent = async (id, options) => agentData(await sampleData({ pack: CAST.agent.pack, id }), options);

/** The guard's or the porter's data: named by what they are, and the guard armed. */
export async function npcData(part, { folder, run, threatLevel = LEVEL, linked = true }) {
	const data = await sampleData(CAST[part]);
	data.name = t(`spycraft.tutorial.cast.${part}`);
	foundry.utils.mergeObject(data, {
		folder, flags: { ...runFlags(run, { part }), core: { sheetClass: `${SYSTEM_ID}.ModernNpcSheet` } },
		"system.threatLevel": threatLevel, "prototypeToken.actorLink": linked, "prototypeToken.name": data.name,
		"prototypeToken.appendNumber": false, "prototypeToken.prependAdjective": false,
		"prototypeToken.disposition": part === "guard" ? CONST.TOKEN_DISPOSITIONS.HOSTILE : CONST.TOKEN_DISPOSITIONS.NEUTRAL
	}, { inplace: true });
	if (part === "guard") {
		const weapon = await packDocumentByName(GUARD_WEAPON.pack, GUARD_WEAPON.name);
		if (weapon) data.items = [...(data.items ?? []), game.items.fromCompendium(weapon)];
	}
	return data;
}

/** Give agents a session's dice for their levels (p63), as no session is started for them. The opposition is of their own level, so it adds none. */
export const dealDice = (agents) => CONFIG.Actor.documentClass.updateDocuments(agents
	.map((agent) => ({ _id: agent.id, "system.actionDice.value": startingDice(agent.system.actionDice, LEVEL, []), "system.actionDice.spent": 0 })));

/** The scene, its floor plan and walls, and the tokens on it. */
export async function makeScene(tokens, { folder, flags }) {
	const scene = await CONFIG.Scene.documentClass.create({
		name: t("spycraft.tutorial.nightDesk.name"), folder, flags, width: PLAN.width, height: PLAN.height, padding: 0,
		grid: { size: SQUARE }, tokenVision: false, navigation: false
	});
	const { NORMAL } = CONST.WALL_SENSE_TYPES;
	await Promise.all([
		scene.createEmbeddedDocuments("Tile", [{ x: 0, y: 0, width: PLAN.width, height: PLAN.height, locked: true, texture: { src: `${SYSTEM_PATH}/${PLAN.picture}` } }]),
		scene.createEmbeddedDocuments("Wall", planWalls().map((c) => ({ c, move: CONST.WALL_MOVEMENT_TYPES.NORMAL, sight: NORMAL, light: NORMAL, sound: NORMAL }))),
		scene.createEmbeddedDocuments("Token", tokens)
	]);
	return scene;
}

/** A token's data for one of the run's characters. */
export const tokenData = async (actor, data) => (await actor.getTokenDocument(data)).toObject();

/** The briefing, in its own journal entry. */
export async function makeBriefing({ folder, flags }) {
	const name = t("spycraft.tutorial.nightDesk.name");
	const said = (key) => t(`spycraft.tutorial.nightDesk.briefing.${key}`);
	const entry = await CONFIG.JournalEntry.documentClass.create({
		name, folder, flags,
		pages: [{
			name, type: BRIEFING_TYPE, system: { from: said("from"), to: said("to"), subject: said("subject") },
			text: { content: ["job", "way", "word"].map((key) => `<p>${said(key)}</p>`).join("") }
		}]
	});
	return entry.pages.contents[0];
}

/** The run's fight, if it's been made. */
export const runFight = (run) => game.combats.find((combat) => madeBy(flagsOf(combat), run)) ?? null;

/**
 * The fight, made with everyone who fights in it. The readers roll Initiative and the GC begins it. Made again, it only
 * brings in whoever a first try that was cut short left out.
 */
export async function makeFight(run, scene) {
	const combat = runFight(run.id) ?? await CONFIG.Combat.documentClass.create({ scene: scene.id, active: true, flags: runFlags(run.id) });
	const missing = scene.tokens.filter((token) => ["agent", "guard"].includes(playsIn(token.actor, run.id)) && !combat.combatants.some(({ tokenId }) => tokenId === token.id));
	if (missing.length) await enlist(combat, missing);
}

/** Put tokens where a part of the mission wants them, through walls and at once. */
export async function placeTokens(scene, updates) {
	if (updates.length) await scene.updateEmbeddedDocuments("Token", updates, { [FORCED_MOVE]: TUTORIAL_FLAG, animate: false });
}

/** Let a fallen agent up, so the reader can go on: the mission is a lesson, and the agent's a copy. */
export async function getUp(agent) {
	if (agent) await backOnFeet(agent);
}

/* -------------------------------------------- */
/*  Taking it away                               */
/* -------------------------------------------- */

/** Put the GC's dice back as they were, asking first if something other than the run has changed them since. */
async function restoreDice(run) {
	const now = gcDice();
	if (now === run.before.gcDice) return;
	if (gcDiceMoved(run, now)) {
		const back = await spycraftDialog.confirm({
			window: { title: t("spycraft.tutorial.dice.title") },
			content: `<p>${t("spycraft.tutorial.dice.text", { now, before: run.before.gcDice })}</p>`,
			yes: { label: t("spycraft.tutorial.dice.back", { count: run.before.gcDice }), default: false },
			no: { label: t("spycraft.tutorial.dice.keep", { count: now }), default: true },
			rejectClose: false
		});
		if (!back) return;
	}
	await setSetting(SETTINGS.gcActionDice, run.before.gcDice);
}

/** Give each of a group's players the character they had, unless they've been given another since. */
async function restoreCharacters(run, ours) {
	const updates = Object.entries(run.before.characters ?? {}).flatMap(([id, character]) => {
		const user = game.users.get(id);
		const theirs = game.actors.get(user?._source.character ?? "");
		return user && (!theirs || ours(theirs)) ? [{ _id: id, character: game.actors.has(character) ? character : null }] : [];
	});
	if (updates.length) await CONFIG.User.documentClass.updateDocuments(updates);
}

/** Take the players' places off their Users. */
async function forgetPlaces() {
	const updates = game.users.filter((user) => flagsOf(user)?.[PLACE_FLAG]).map((user) => ({ _id: user.id, ...deletionUpdate(`flags.${SYSTEM_ID}.${PLACE_FLAG}`) }));
	if (updates.length) await CONFIG.User.documentClass.updateDocuments(updates);
}

/**
 * Take the tutorial away: the coach, everything the run made and everything it said in chat, and put the GC's dice and
 * view back, with a group's characters and active scene. What's found by its flag goes, so a run only half made is
 * cleared up as well.
 * @returns {Promise<boolean>} Whether there was one.
 */
export async function clearTutorial() {
	const run = currentRun();
	if (!game.user.isGM || !run) return false;
	// Told first, everyone else with a coach over it puts theirs away before what it points at goes.
	await patchRun(run.id, () => ({ clearing: true }));
	live.run?.stop();
	// A stage being set would put back what's being taken away.
	await stages(() => {});
	const ours = (document) => madeBy(flagsOf(document), run.id);
	const actors = game.actors.filter(ours).map((actor) => actor.id);
	await restoreCharacters(run, ours);
	const active = game.scenes.get(run.before.active ?? "");
	if (active && !active.active && game.scenes.get(run.scene)?.active) await active.activate();
	await game.scenes.get(run.before.scene ?? "")?.view();
	const remove = async (collection, is, options) => {
		const ids = collection.filter(is).map((document) => document.id);
		if (ids.length) await collection.documentClass.deleteDocuments(ids, options);
	};
	await remove(game.combats, (combat) => ours(combat) || (run.scene && combat.scene?.id === run.scene), { [NO_WRAP_UP]: true });
	await remove(game.messages, (message) => isRunMessage({ flags: flagsOf(message), speaker: message.speaker }, { run: run.id, actors }));
	// The Intel files and the Intel Phase's board forget the briefing as its journal entry goes (module/actions/briefing.js).
	for (const name of TAKEN_AWAY) await remove(game[name], ours);
	// Read afresh: the dice's last change may have been noted since.
	await restoreDice(currentRun() ?? run);
	// While the run's still being cleared: once it's gone, each player's browser would take its own place off as well.
	await forgetPlaces();
	await setSetting(SETTINGS.tutorialRun, {});
	return true;
}
