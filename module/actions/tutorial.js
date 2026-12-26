import { CoachPanel } from "../apps/CoachPanel.js";
import { OF_COMBAT_FLAG, flagState } from "../chat/cards.js";
import { spycraftDialog } from "../dialogs.js";
import { t, warn } from "../i18n.js";
import { openRulebook } from "../rulebook/BookReader.js";
import { canOpenPage } from "../rulebook/store.js";
import { appsWaitedFor, matchesSignal, resumeProgress, startProgress } from "../rules/tutorial.js";
import { TUTORIAL_FLAG, isHalfMade, isSystemCard, stagesDue } from "../rules/tutorial-run.js";
import { SETTINGS, TUTORIAL_RUN_HOOK, getSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { NIGHT_DESK, nightDeskWords } from "../tutorial/night-desk.js";
import { CAST, stageFor, stagePlaces } from "../tutorial/scene.js";
import { watchTutorial } from "../tutorial/watch.js";
import { tutorialWindows } from "../tutorial/windows.js";
import { confirm } from "./check.js";
import { placedToken } from "./scene.js";
import { makeGroupRun, openGroup, registerTutorialGroup } from "./tutorial-group.js";
import {
	BY_RUN, agentsOf, clearTutorial, currentRun, dealDice, dealGcDice, flagsOf, getUp, live, makeBriefing, makeFight, makeFolders, makeScene, npcData,
	patchRun, placeTokens, playersHere, playsIn, readyAgent, registerTutorialWorld, runFlags, setUp, stages, tagOf, takeOver, tokenData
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
const actorIn = (run, part) => game.actors.find((actor) => playsIn(actor, run) === part) ?? null;

/* -------------------------------------------- */
/*  Setting it up                                */
/* -------------------------------------------- */

/**
 * Make a run's world and record it.
 * @returns {Promise<import("../rules/tutorial-run.js").TutorialRun|null>} Null when it was stopped (setUp).
 */
const makeRun = () => setUp({}, async (id, keepOn) => {
	const flags = runFlags(id);
	const folders = await makeFolders(flags);
	keepOn();
	const parts = ["agent", "guard", "porter"];
	const data = await Promise.all([
		readyAgent(CAST.agent.id, { folder: folders.actors, flags: runFlags(id, { part: "agent" }) }),
		...parts.slice(1).map((part) => npcData(part, { folder: folders.actors, run: id }))
	]);
	const made = await CONFIG.Actor.documentClass.createDocuments(data, BY_RUN);
	keepOn();
	// They needn't come back in the order they were asked for.
	const actors = Object.fromEntries(parts.map((part) => [part, made.find((actor) => playsIn(actor, id) === part)]));
	await dealDice([actors.agent]);
	const tokens = await Promise.all(stagePlaces("yard").map(({ part, ...place }) => tokenData(actors[part], { ...place, actorLink: true })));
	const [scene, page] = await Promise.all([makeScene(tokens, { folder: folders.scenes, flags }), makeBriefing({ folder: folders.journal, flags })]);
	keepOn();
	await dealGcDice(id, 1);
	await patchRun(id, () => ({ scene: scene.id, page: page.uuid }));
});

/* -------------------------------------------- */
/*  Setting the stage                            */
/* -------------------------------------------- */

/** Put everyone where a step wants them. */
async function setStage(run, step) {
	const scene = game.scenes.get(run.scene);
	if (!scene) return;
	const key = stageFor(step.stage, currentRun()?.progress?.results);
	const updates = stagePlaces(key).flatMap(({ part, ...place }) => {
		const token = scene.tokens.find((other) => playsIn(other.actor, run.id) === part);
		return token ? [{ _id: token.id, ...place }] : [];
	});
	await placeTokens(scene, updates);
	if (step.fight) await makeFight(run, scene);
	selectAgent(run);
}

/** Select the agent's token, which rolls from the map and the weapons beside a target go by. */
function selectAgent(run) {
	if (canvas.scene?.id === run.scene) placedToken(actorIn(run.id, "agent"))?.control({ releaseOthers: true });
}

/** Store the reader's place, and set the stage for each step they've come to. */
async function onProgress(run, progress) {
	const stored = await patchRun(run.id, () => ({ progress }));
	if (!stored || stored.clearing) return;
	// Only this writes `staged`, and one at a time (stages). A stage is noted once it's set, so one cut short is set again.
	for (const step of stagesDue(progress, NIGHT_DESK, stored.staged)) {
		await setStage(run, step);
		await patchRun(run.id, ({ staged }) => ({ staged: [...staged, step.id] }));
	}
}

/* -------------------------------------------- */
/*  Playing                                      */
/* -------------------------------------------- */

/** Put the coach on screen over a run, where the reader left it. @returns {Promise<CoachPanel|null>} Null for a run that's gone. */
async function play(run) {
	const scene = game.scenes.get(run.scene);
	if (canvas.scene?.id !== scene?.id) await scene?.view();
	// It may have been cleared up while its map was drawn.
	if (currentRun()?.id !== run.id || currentRun().clearing) return null;
	const { windows, remove } = tutorialWindows({ actorsOf: (part) => [actorIn(run.id, part)].filter(Boolean), scene: () => scene, page: () => fromUuidSync(run.page) });
	let watch = null;
	const keep = (progress) => stages(() => onProgress(run, progress)).catch((error) => console.error(error));
	const coach = new CoachPanel({
		script: NIGHT_DESK, words: nightDeskWords, windows,
		progress: resumeProgress(run.progress, NIGHT_DESK) ?? startProgress(NIGHT_DESK),
		holds: (until) => watch?.standing().find((signal) => matchesSignal(until, signal)) ?? null,
		openPage: canOpenPage() ? (page) => openRulebook({ page }) : null,
		offers: { getUp: () => getUp(actorIn(run.id, "agent")), clearUp: () => clearTutorial() },
		onProgress: keep,
		onClose: () => {
			watch?.stop();
			remove();
			if (live.run?.coach === coach) live.run = null;
		}
	});
	watch = watchTutorial({
		partOf: (actor) => playsIn(actor, run.id),
		actors: () => game.actors.filter((actor) => playsIn(actor, run.id)),
		windows, apps: appsWaitedFor(NIGHT_DESK),
		onSignal: (signal) => coach.signal(signal).catch((error) => console.error(error))
	});
	live.run = { id: run.id, scene: scene.id, coach, stop: () => coach.close() };
	selectAgent(run);
	// The stage of the step they're on may have been cut short as they left.
	keep(coach.progress);
	return coach.open();
}

/** Put a lone reader's coach away once the run isn't theirs: another GC has cleared it up, or taken it on. */
function letGo() {
	if (!live.run || live.run.group) return;
	const run = currentRun();
	if (run?.id !== live.run.id || run.clearing || run.user !== game.user.id) live.run.stop();
}

/** Whether a campaign looks to be in the middle of something: players here, or a fight going. */
const tableBusy = () => playersHere().length > 0 || game.combats.some((combat) => combat.started);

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
	if (live.run && !run?.group) return live.run.coach;
	if (!run) return await confirmStart() ? start(makeRun, play) : null;
	// Another GC is at it, on a screen of their own.
	const host = game.users.get(run.user);
	if (host?.active && !host.isSelf) return ui.notifications.warn(t("spycraft.tutorial.taken", { name: host.name }));
	if (isHalfMade(run) || !game.scenes.has(run.scene) || !agentsOf(run).length) {
		// Setting it up or clearing it up was cut short, or some of it was deleted by hand. What's left can only be cleared up.
		warn("spycraft.tutorial.broken");
		return clearTutorial();
	}
	return run.group ? openGroup(run) : play(await takeOver(run));
}

/**
 * Set a run up and play it. One that fails is cleared up.
 * @param {() => Promise<object|null>} make Null when it was called off.
 * @param {(run: object) => Promise<CoachPanel|null>} begin
 */
async function start(make, begin) {
	try {
		const run = await make();
		return run ? await begin(run) : null;
	} catch (error) {
		console.error(error);
		ui.notifications.error(t("spycraft.tutorial.failed"));
		// Not another GC's, begun while this one was asking who's playing.
		if (currentRun()?.user === game.user.id) await clearTutorial();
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
	const begin = () => (currentRun() || !game.user.isGM ? openRun() : start(makeGroupRun, openGroup));
	opening ??= begin().finally(() => { opening = null; });
	return opening;
}

/* -------------------------------------------- */
/*  Clearing up                                  */
/* -------------------------------------------- */

/** Clear the tutorial up, asking first: the button that isn't at the mission's own end. */
export async function askClearTutorial() {
	if (!currentRun()) return false;
	return await confirm(t("spycraft.tutorial.buttons.clear"), t("spycraft.tutorial.clearConfirm")) ? clearTutorial() : false;
}

/**
 * Mark what the game says on the run's own map as the run's, and what it says of the run's fight: a round's summary, say,
 * which names nobody, and is posted by the active GC's browser whoever has the coach.
 */
function markMessage(message) {
	if (!isSystemCard(flagsOf(message))) return;
	const run = live.run && canvas.scene?.id === live.run.scene ? live.run.id : tagOf(game.combats.get(flagState(message, OF_COMBAT_FLAG) ?? "")).run;
	if (run) message.updateSource({ [`flags.${SYSTEM_ID}.${TUTORIAL_FLAG}`]: { run } });
}

/**
 * While the run is being played, what the GC's dice come to is its own doing. A coach put away or at its end isn't
 * playing, though a group's still listens: the dice are the campaign's again, and clearing up asks about them.
 */
function noteDice() {
	const coach = live.run?.coach;
	if (!coach?.element || coach.progress.finished || !game.user.isGM) return;
	const { id } = live.run;
	const now = getSetting(SETTINGS.gcActionDice);
	patchRun(id, () => ({ gcDice: now })).catch((error) => console.error(error));
}

/** Called during init. */
export function registerTutorial() {
	Hooks.on("preCreateChatMessage", markMessage);
	Hooks.on(`${SYSTEM_ID}.gcActionDice`, noteDice);
	Hooks.on(TUTORIAL_RUN_HOOK, letGo);
	registerTutorialWorld();
	registerTutorialGroup();
}
