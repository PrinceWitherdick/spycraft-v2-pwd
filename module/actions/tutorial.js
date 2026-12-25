import { CoachPanel } from "../apps/CoachPanel.js";
import { spycraftDialog } from "../dialogs.js";
import { t, warn } from "../i18n.js";
import { openRulebook } from "../rulebook/BookReader.js";
import { canOpenPage } from "../rulebook/store.js";
import { gcSessionDice } from "../rules/action-dice.js";
import { matchesSignal, resumeProgress, startProgress } from "../rules/tutorial.js";
import { TUTORIAL_FLAG, isSystemCard, partIn, stagesDue } from "../rules/tutorial-run.js";
import { SETTINGS, TUTORIAL_RUN_HOOK, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { NIGHT_DESK, nightDeskWords } from "../tutorial/night-desk.js";
import { CAST, stageFor, stagePlaces } from "../tutorial/scene.js";
import { watchTutorial } from "../tutorial/watch.js";
import { tutorialWindows } from "../tutorial/windows.js";
import { makeGroupRun, openGroup, registerTutorialGroup } from "./tutorial-group.js";
import {
	CALIBER, clearTutorial, currentRun, dealDice, flagsOf, getUp, live, makeBriefing, makeFight, makeFolders, makeScene, npcData, patchRun, placeTokens,
	readyAgent, runFlags, stages, tokenData, worldBefore
} from "./tutorial-world.js";

/**
 * Playing the tutorial, *The Night Desk* (M214, docs/plans/m213-m215-tutorial.md): one GC, alone, takes both seats, with
 * the coach (module/apps/CoachPanel.js) going over a map, three characters and a briefing made for the run
 * (module/actions/tutorial-world.js). A GC and their players play the same mission through module/actions/tutorial-group.js,
 * and both are started, gone on with and cleared up from here.
 *
 * It never starts a session, ends a scene or awards a mission: those are the campaign's.
 */

export { clearTutorial, currentRun };

/** A part's character in a run. */
const actorIn = (run, part) => game.actors.find((actor) => partIn(flagsOf(actor), run) === part) ?? null;

/* -------------------------------------------- */
/*  Setting it up                                */
/* -------------------------------------------- */

/**
 * Make a run's world and record it. The record is written first, so a run that fails part way can still be cleared up.
 * @returns {Promise<import("../rules/tutorial-run.js").TutorialRun>}
 */
async function makeRun() {
	const id = foundry.utils.randomID();
	const flags = runFlags(id);
	const before = worldBefore();
	await setSetting(SETTINGS.tutorialRun, { id, user: game.user.id, scene: "", page: "", before, gcDice: before.gcDice, staged: [], progress: null });

	const folders = await makeFolders(flags);
	const parts = ["agent", "guard", "porter"];
	const data = await Promise.all([
		readyAgent(CAST.agent.id, { folder: folders.actors, flags: runFlags(id, { part: "agent" }) }),
		...parts.slice(1).map((part) => npcData(part, { folder: folders.actors, run: id }))
	]);
	const made = await CONFIG.Actor.documentClass.createDocuments(data);
	// They needn't come back in the order they were asked for.
	const actors = Object.fromEntries(parts.map((part) => [part, made.find((actor) => partIn(flagsOf(actor), id) === part)]));
	await dealDice([actors.agent]);
	const tokens = await Promise.all(stagePlaces("yard").map(({ part, ...place }) => tokenData(actors[part], { ...place, actorLink: true })));
	const [scene, page] = await Promise.all([makeScene(tokens, { folder: folders.scenes, flags }), makeBriefing({ folder: folders.journal, flags })]);

	const dice = gcSessionDice({ characters: 1, caliber: CALIBER });
	await setSetting(SETTINGS.gcActionDice, dice);
	return patchRun(id, () => ({ scene: scene.id, page: page.uuid, gcDice: dice }));
}

/* -------------------------------------------- */
/*  Setting the stage                            */
/* -------------------------------------------- */

/** Put everyone where a step wants them. */
async function setStage(run, step) {
	const scene = game.scenes.get(run.scene);
	if (!scene) return;
	const key = stageFor(step.stage, currentRun()?.progress?.results);
	const updates = stagePlaces(key).flatMap(({ part, ...place }) => {
		const token = scene.tokens.find((other) => partIn(flagsOf(other.actor), run.id) === part);
		return token ? [{ _id: token.id, ...place }] : [];
	});
	await placeTokens(scene, updates);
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

/** Put the coach on screen over a run, where the reader left it. */
async function play(run) {
	const scene = game.scenes.get(run.scene);
	if (!scene || !actorIn(run.id, "agent")) {
		// Some of it was deleted by hand. What's left can only be cleared up.
		warn("spycraft.tutorial.broken");
		return clearTutorial();
	}
	if (canvas.scene?.id !== scene.id) await scene.view();
	const { windows, remove } = tutorialWindows({ actorsOf: (part) => [actorIn(run.id, part)].filter(Boolean), scene: () => scene, page: () => fromUuidSync(run.page) });
	let watch = null;
	const coach = new CoachPanel({
		script: NIGHT_DESK, words: nightDeskWords, windows,
		progress: resumeProgress(run.progress, NIGHT_DESK) ?? startProgress(NIGHT_DESK),
		holds: (until) => watch?.standing().find((signal) => matchesSignal(until, signal)) ?? null,
		openPage: canOpenPage() ? (page) => openRulebook({ page }) : null,
		offers: { getUp: () => getUp(actorIn(run.id, "agent")), clearUp: () => clearTutorial() },
		onProgress: (progress) => stages(() => onProgress(run, progress)).catch((error) => console.error(error)),
		onClose: () => {
			watch?.stop();
			remove();
			if (live.run?.coach === coach) live.run = null;
			Hooks.callAll(TUTORIAL_RUN_HOOK);
		}
	});
	watch = watchTutorial({
		partOf: (actor) => partIn(flagsOf(actor), run.id),
		actors: () => game.actors.filter((actor) => partIn(flagsOf(actor), run.id)),
		windows,
		onSignal: (signal) => coach.signal(signal).catch((error) => console.error(error))
	});
	live.run = { id: run.id, scene: scene.id, coach, stop: () => coach.close() };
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
	const run = currentRun();
	if (run?.group) return openGroup(run);
	if (live.run) return live.run.coach;
	if (run) {
		// Another GC is at it, on a screen of their own.
		const player = game.users.get(run.user);
		if (player?.active && !player.isSelf) return ui.notifications.warn(t("spycraft.tutorial.taken", { name: player.name }));
		return play(run);
	}
	return await confirmStart() ? start(async () => play(await makeRun())) : null;
}

/** Set a run up and play it. One that fails is cleared up. */
async function start(begin) {
	try {
		return await begin();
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

/**
 * Play the tutorial with the players who are logged in (M215), or go on with the run there is. GC only.
 * @returns {Promise<CoachPanel|null|undefined>} The GC's coach, once it's on screen.
 */
export function openTutorialGroup() {
	const begin = () => (currentRun() || !game.user.isGM ? openRun() : start(async () => {
		const run = await makeGroupRun();
		return run ? openGroup(run) : null;
	}));
	opening ??= begin().finally(() => { opening = null; });
	return opening;
}

/* -------------------------------------------- */
/*  Clearing up                                  */
/* -------------------------------------------- */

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
	if (!live.run || canvas.scene?.id !== live.run.scene || !isSystemCard({ content: message.content, flags: flagsOf(message) })) return;
	message.updateSource({ [`flags.${SYSTEM_ID}.${TUTORIAL_FLAG}`]: { run: live.run.id } });
}

/** While the run is on screen, what the GC's dice come to is its own doing. */
function noteDice() {
	if (!live.run || !game.user.isGM) return;
	const { id } = live.run;
	const now = getSetting(SETTINGS.gcActionDice);
	patchRun(id, () => ({ gcDice: now })).catch((error) => console.error(error));
}

/** Called during init. */
export function registerTutorial() {
	Hooks.on("preCreateChatMessage", markMessage);
	Hooks.on(`${SYSTEM_ID}.gcActionDice`, noteDice);
	registerTutorialGroup();
}
