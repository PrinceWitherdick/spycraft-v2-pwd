import { CoachPanel } from "../apps/CoachPanel.js";
import { packDocumentByName, packDocumentWhere } from "../apps/pack-entries.js";
import { spycraftDialog } from "../dialogs.js";
import { t, warn } from "../i18n.js";
import { serialQueue } from "../queries.js";
import { openRulebook } from "../rulebook/BookReader.js";
import { canOpenPage } from "../rulebook/store.js";
import { gcSessionDice } from "../rules/action-dice.js";
import { matchesSignal, resumeProgress, startProgress } from "../rules/tutorial.js";
import { TUTORIAL_FLAG, gcDiceMoved, isRunMessage, isSystemCard, partIn, stagesDue } from "../rules/tutorial-run.js";
import { SETTINGS, TUTORIAL_RUN_HOOK, getSetting, patchSetting, safeSetting, setSetting } from "../settings.js";
import { SYSTEM_ID, SYSTEM_PATH } from "../system-id.js";
import { NIGHT_DESK, nightDeskWords } from "../tutorial/night-desk.js";
import { CAST, GUARD_WEAPON, PLAN, SQUARE, planWalls, stageFor, stagePlaces } from "../tutorial/scene.js";
import { watchTutorial } from "../tutorial/watch.js";
import { tutorialWindows } from "../tutorial/windows.js";
import { gcDice, startingDice } from "./action-dice.js";
import { BRIEFING_TYPE } from "./briefing.js";
import { removeStatuses } from "./conditions.js";
import { FORCED_MOVE } from "./token-moves.js";
import { NO_WRAP_UP } from "./wrap-up.js";

/**
 * Playing the tutorial, *The Night Desk* (M214, docs/plans/m213-m215-tutorial.md): one GC, alone, takes both seats. It
 * makes a small map, three characters and a briefing of its own, sets the coach (module/apps/CoachPanel.js) going over
 * them, and takes it all away again. Everything it makes carries the system's `tutorial` flag, and it changes one thing
 * that isn't its own, the GC's action dice, which it puts back.
 *
 * It never starts a session, ends a scene or awards a mission: those are the campaign's.
 */

/** The agent and the mission are both at the first level (p425), so the GC starts with 3 dice (p399). */
const LEVEL = 1;
const CALIBER = 1;

/** Everything a fallen agent is let up from. */
const FALLEN = Object.freeze(["dead", "dying", "unconscious", "bleeding"]);

/** World collections a run leaves things in, in the order they're taken away: nothing points at what's already gone. */
const TAKEN_AWAY = Object.freeze(["scenes", "actors", "journal", "folders"]);

/**
 * The run on this screen.
 * @type {{id: string, scene: string, coach: CoachPanel}|null}
 */
let live = null;

/** Stages, one after another: a step's map is set before the next step's. */
const stages = serialQueue();

/** @returns {import("../rules/tutorial-run.js").TutorialRun|null} The run under way in this world, on screen or paused. */
export function currentRun() {
	const run = safeSetting(SETTINGS.tutorialRun, null);
	return run?.id ? run : null;
}

const flagsOf = (document) => document?.flags?.[SYSTEM_ID];

/** Change the run's record, unless it's another's or gone by now. */
const patchRun = (id, changes) => patchSetting(SETTINGS.tutorialRun, (stored) => (stored?.id === id ? { ...stored, ...changes(stored) } : null));

/** A part's character in a run. */
const actorIn = (run, part) => game.actors.find((actor) => partIn(flagsOf(actor), run) === part) ?? null;

/* -------------------------------------------- */
/*  Setting it up                                */
/* -------------------------------------------- */

/** A folder for one kind of the run's documents. */
const makeFolder = (type, flags) => CONFIG.Folder.documentClass.create({ name: t("spycraft.tutorial.folder"), type, flags });

/** A character for a part, copied from its sample. */
async function castData(part, { folder, run }) {
	const { pack, id } = CAST[part];
	const source = await packDocumentWhere(pack, (index) => index.find((entry) => entry._id === id));
	if (!source) throw new Error(`The tutorial's ${part} isn't in the "${pack}" compendium.`);
	const data = game.actors.fromCompendium(source);
	data.folder = folder;
	foundry.utils.mergeObject(data, { flags: { [SYSTEM_ID]: { [TUTORIAL_FLAG]: { run, part } } }, "prototypeToken.actorLink": true }, { inplace: true });
	if (part === "agent") {
		// The coach points at the agent file, whichever sheet this world opens agents with.
		foundry.utils.setProperty(data, "flags.core.sheetClass", `${SYSTEM_ID}.ModernAgentSheet`);
		return data;
	}
	foundry.utils.setProperty(data, "flags.core.sheetClass", `${SYSTEM_ID}.ModernNpcSheet`);
	data.name = t(`spycraft.tutorial.cast.${part}`);
	data.system.threatLevel = LEVEL;
	Object.assign(data.prototypeToken, { name: data.name, disposition: part === "guard" ? CONST.TOKEN_DISPOSITIONS.HOSTILE : CONST.TOKEN_DISPOSITIONS.NEUTRAL });
	if (part === "guard") {
		const weapon = await packDocumentByName(GUARD_WEAPON.pack, GUARD_WEAPON.name);
		if (weapon) data.items = [...(data.items ?? []), game.items.fromCompendium(weapon)];
	}
	return data;
}

/** The scene, its floor plan and walls, and everyone's tokens where the mission opens. */
async function makeScene(actors, { folder, flags }) {
	const scene = await CONFIG.Scene.documentClass.create({
		name: t("spycraft.tutorial.nightDesk.name"), folder, flags, width: PLAN.width, height: PLAN.height, padding: 0,
		grid: { size: SQUARE }, tokenVision: false, navigation: false
	});
	const { NORMAL } = CONST.WALL_SENSE_TYPES;
	await scene.createEmbeddedDocuments("Tile", [{ x: 0, y: 0, width: PLAN.width, height: PLAN.height, locked: true, texture: { src: `${SYSTEM_PATH}/${PLAN.picture}` } }]);
	await scene.createEmbeddedDocuments("Wall", planWalls().map((c) => ({ c, move: CONST.WALL_MOVEMENT_TYPES.NORMAL, sight: NORMAL, light: NORMAL, sound: NORMAL })));
	const tokens = await Promise.all(stagePlaces("yard").map(async ({ part, ...place }) => (await actors[part].getTokenDocument({ ...place, actorLink: true })).toObject()));
	await scene.createEmbeddedDocuments("Token", tokens);
	return scene;
}

/** The briefing, in its own journal entry. */
async function makeBriefing({ folder, flags }) {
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

/**
 * Make a run's world and record it. The record is written first, so a run that fails part way can still be cleared up.
 * @returns {Promise<import("../rules/tutorial-run.js").TutorialRun>}
 */
async function makeRun() {
	const id = foundry.utils.randomID();
	const flags = { [SYSTEM_ID]: { [TUTORIAL_FLAG]: { run: id } } };
	const before = { scene: canvas.scene?.id ?? null, gcDice: gcDice() };
	await setSetting(SETTINGS.tutorialRun, { id, user: game.user.id, scene: "", page: "", before, gcDice: before.gcDice, staged: [], progress: null });

	const [actorFolder, sceneFolder, journalFolder] = await Promise.all(["Actor", "Scene", "JournalEntry"].map((type) => makeFolder(type, flags)));
	const parts = Object.keys(CAST);
	const data = await Promise.all(parts.map((part) => castData(part, { folder: actorFolder.id, run: id })));
	const made = await CONFIG.Actor.documentClass.createDocuments(data);
	const actors = Object.fromEntries(parts.map((part, index) => [part, made[index]]));
	// She starts with a session's dice for her level (p63), as no session is started for her.
	await actors.agent.update({ "system.actionDice.value": startingDice(actors.agent.system.actionDice, LEVEL, [LEVEL]), "system.actionDice.spent": 0 });
	const [scene, page] = await Promise.all([makeScene(actors, { folder: sceneFolder.id, flags }), makeBriefing({ folder: journalFolder.id, flags })]);

	const dice = gcSessionDice({ characters: 1, caliber: CALIBER });
	await setSetting(SETTINGS.gcActionDice, dice);
	return patchRun(id, () => ({ scene: scene.id, page: page.uuid, gcDice: dice }));
}

/* -------------------------------------------- */
/*  Setting the stage                            */
/* -------------------------------------------- */

/** The fight, made with both fighters in it. The reader rolls Initiative and begins it. */
async function makeFight(run, scene) {
	if (game.combats.some((combat) => flagsOf(combat)?.[TUTORIAL_FLAG]?.run === run.id)) return;
	const combat = await CONFIG.Combat.documentClass.create({ scene: scene.id, active: true, flags: { [SYSTEM_ID]: { [TUTORIAL_FLAG]: { run: run.id } } } });
	const fighters = scene.tokens.filter((token) => ["agent", "guard"].includes(partIn(flagsOf(token.actor), run.id)));
	await combat.createEmbeddedDocuments("Combatant", fighters.map((token) => ({ tokenId: token.id, sceneId: scene.id, actorId: token.actorId })));
}

/** Put everyone where a step wants them. */
async function setStage(run, step) {
	const scene = game.scenes.get(run.scene);
	if (!scene) return;
	const key = stageFor(step.stage, currentRun()?.progress?.results);
	const updates = stagePlaces(key).flatMap(({ part, ...place }) => {
		const token = scene.tokens.find((other) => partIn(flagsOf(other.actor), run.id) === part);
		return token ? [{ _id: token.id, ...place }] : [];
	});
	if (updates.length) await scene.updateEmbeddedDocuments("Token", updates, { [FORCED_MOVE]: TUTORIAL_FLAG, animate: false });
	if (step.stage === "desk") await makeFight(run, scene);
	selectAgent(run);
}

/** Select the agent's token, which rolls from the map and the weapons beside a target go by. */
function selectAgent(run) {
	if (canvas.scene?.id !== run.scene) return;
	const agent = canvas.tokens.placeables.find((token) => partIn(flagsOf(token.actor), run.id) === "agent");
	agent?.control({ releaseOthers: true });
}

/** Store the reader's place, and set the stage for each step they've come to. */
async function onProgress(run, progress) {
	const stored = await patchRun(run.id, () => ({ progress }));
	if (!stored) return;
	for (const step of stagesDue(progress, NIGHT_DESK, stored.staged)) {
		await patchRun(run.id, ({ staged }) => ({ staged: [...staged, step.id] }));
		await setStage(run, step);
	}
}

/* -------------------------------------------- */
/*  Playing                                      */
/* -------------------------------------------- */

/** Let a fallen agent up, so the reader can go on: the mission is a lesson, and she's a copy. */
async function getUp(run) {
	const agent = actorIn(run.id, "agent");
	if (!agent) return;
	await agent.update({ "system.vitality.damage": 0, "system.wounds.damage": 0, "system.stress": 0, "system.subdual": 0 });
	await removeStatuses(agent, FALLEN.filter((status) => agent.statuses.has(status)));
}

/** Put the coach on screen over a run, where the reader left it. */
async function play(run) {
	const scene = game.scenes.get(run.scene);
	if (!scene || !actorIn(run.id, "agent")) {
		// Some of it was deleted by hand. What's left can only be cleared up.
		warn("spycraft.tutorial.broken");
		return clearTutorial();
	}
	if (canvas.scene?.id !== scene.id) await scene.view();
	const actorOf = (part) => actorIn(run.id, part);
	const { windows, remove } = tutorialWindows({ actorOf, scene: () => scene, page: () => fromUuidSync(run.page) });
	let watch = null;
	const coach = new CoachPanel({
		script: NIGHT_DESK, words: nightDeskWords, windows,
		progress: resumeProgress(run.progress, NIGHT_DESK) ?? startProgress(NIGHT_DESK),
		holds: (until) => watch?.standing().find((signal) => matchesSignal(until, signal)) ?? null,
		openPage: canOpenPage() ? (page) => openRulebook({ page }) : null,
		offers: { getUp: () => getUp(run), clearUp: () => clearTutorial() },
		onProgress: (progress) => stages(() => onProgress(run, progress)).catch((error) => console.error(error)),
		onClose: () => {
			watch?.stop();
			remove();
			if (live?.coach === coach) live = null;
			Hooks.callAll(TUTORIAL_RUN_HOOK);
		}
	});
	watch = watchTutorial({
		partOf: (actor) => partIn(flagsOf(actor), run.id),
		actors: () => game.actors.filter((actor) => partIn(flagsOf(actor), run.id)),
		windows,
		onSignal: (signal) => coach.signal(signal).catch((error) => console.error(error))
	});
	live = { id: run.id, scene: scene.id, coach };
	selectAgent(run);
	await coach.open();
	Hooks.callAll(TUTORIAL_RUN_HOOK);
	return coach;
}

/** Whether a campaign looks to be in the middle of something: players here, or a fight going. */
const tableBusy = () => game.users.some((user) => user.active && !user.isGM) || game.combats.some((combat) => combat.started);

/** Ask before anything's made, and say what will be. */
function confirmStart() {
	const lines = ["makes", "leaves", ...(tableBusy() ? ["busy"] : [])].map((key) => `<p>${t(`spycraft.tutorial.start.${key}`)}</p>`);
	return spycraftDialog.confirm({
		window: { title: t("spycraft.tutorial.start.title"), icon: "fa-solid fa-graduation-cap" },
		content: lines.join(""),
		yes: { label: t("spycraft.tutorial.start.yes"), icon: "fa-solid fa-play", default: true },
		no: { label: t("spycraft.tutorial.start.no"), default: false },
		rejectClose: false
	});
}

/** One press at a time: a second while the first is still making the scene would make another. */
let opening = null;

async function openRun() {
	if (!game.user.isGM) return warn("spycraft.tutorial.gcOnly");
	if (live) return live.coach;
	const run = currentRun();
	if (run) {
		// Another GC is at it, on a screen of their own.
		const player = game.users.get(run.user);
		if (player?.active && !player.isSelf) return ui.notifications.warn(t("spycraft.tutorial.taken", { name: player.name }));
		return play(run);
	}
	if (!await confirmStart()) return null;
	try {
		return await play(await makeRun());
	} catch (error) {
		console.error(error);
		ui.notifications.error(t("spycraft.tutorial.failed"));
		await clearTutorial();
		return null;
	}
}

/**
 * Play the tutorial: start it, or go on from where it was paused. GC only, since it makes a scene and characters.
 * @returns {Promise<CoachPanel|null|undefined>} The coach, once it's on screen.
 */
export function openTutorial() {
	opening ??= openRun().finally(() => { opening = null; });
	return opening;
}

/* -------------------------------------------- */
/*  Clearing up                                  */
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

/**
 * Take the tutorial away: the coach, everything the run made and everything it said in chat, and put the GC's dice and
 * view back. What's found by its flag goes, so a run only half made is cleared up as well.
 * @returns {Promise<boolean>} Whether there was one.
 */
export async function clearTutorial() {
	const run = currentRun();
	if (!game.user.isGM || !run) return false;
	live?.coach.close();
	// A stage being set would put back what's being taken away.
	await stages(() => {});
	const ours = (document) => flagsOf(document)?.[TUTORIAL_FLAG]?.run === run.id;
	const actors = game.actors.filter(ours).map((actor) => actor.id);
	await game.scenes.get(run.before.scene ?? "")?.view();
	const remove = async (collection, is, options) => {
		const ids = collection.filter(is).map((document) => document.id);
		if (ids.length) await collection.documentClass.deleteDocuments(ids, options);
	};
	await remove(game.combats, (combat) => ours(combat) || (run.scene && combat.scene?.id === run.scene), { [NO_WRAP_UP]: true });
	await remove(game.messages, (message) => isRunMessage({ content: message.content, flags: flagsOf(message), speaker: message.speaker }, { run: run.id, actors }));
	for (const name of TAKEN_AWAY) await remove(game[name], ours);
	// Read afresh: the dice's last change may have been noted since.
	await restoreDice(currentRun() ?? run);
	await setSetting(SETTINGS.tutorialRun, {});
	return true;
}

/** Clear the tutorial up, asking first: the button that isn't at the mission's own end. */
export async function askClearTutorial() {
	if (!currentRun()) return false;
	const sure = await spycraftDialog.confirm({
		window: { title: t("spycraft.tutorial.buttons.clear") },
		content: `<p>${t("spycraft.tutorial.clearConfirm")}</p>`,
		rejectClose: false
	});
	return sure ? clearTutorial() : false;
}

/** Mark what the game says on the run's own map as the run's: a round's summary, say, which names nobody. */
function markMessage(message) {
	if (!live || canvas.scene?.id !== live.scene || !isSystemCard({ content: message.content, flags: flagsOf(message) })) return;
	message.updateSource({ [`flags.${SYSTEM_ID}.${TUTORIAL_FLAG}`]: { run: live.id } });
}

/** While the run is on screen, what the GC's dice come to is its own doing. */
function noteDice() {
	if (!live) return;
	const { id } = live;
	const now = getSetting(SETTINGS.gcActionDice);
	patchRun(id, () => ({ gcDice: now })).catch((error) => console.error(error));
}

/** Called during init. */
export function registerTutorial() {
	Hooks.on("preCreateChatMessage", markMessage);
	Hooks.on(`${SYSTEM_ID}.gcActionDice`, noteDice);
}
