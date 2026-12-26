import { CoachPanel } from "../apps/CoachPanel.js";
import { deletionUpdate, replacementUpdate, touches } from "../foundry-compat.js";
import { compareText, t, warn } from "../i18n.js";
import { onceAtATime, queryUser } from "../queries.js";
import { openRulebook } from "../rulebook/BookReader.js";
import { canOpenPage } from "../rulebook/store.js";
import { isDown } from "../rules/bookends.js";
import { transmissionsFor } from "../rules/intel-phase.js";
import { appsWaitedFor, chapterIndex, matchesSignal } from "../rules/tutorial.js";
import { comesBack, groupGate, nextChapter, openNext, playerSteps, readerPlace, settleFor, shareResults, startGroup } from "../rules/tutorial-group.js";
import { madeBy } from "../rules/tutorial-run.js";
import { forPlayer, gcSettles } from "../rules/tutorial-signals.js";
import { SETTINGS, TUTORIAL_RUN_HOOK, setSetting } from "../settings.js";
import { SYSTEM_ID, packId } from "../system-id.js";
import { NIGHT_DESK_GROUP, nightDeskGroupWords } from "../tutorial/night-desk-group.js";
import { CAST, MAX_PLAYERS, TEAM, groupPlaces, isAlarmed, wentRound } from "../tutorial/scene.js";
import { watchTutorial } from "../tutorial/watch.js";
import { tutorialWindows } from "../tutorial/windows.js";
import { gcDice, playerAgents } from "./action-dice.js";
import { currentIntelFiles, openBriefing, previewBriefing } from "./briefing.js";
import { chooseMany, chooseOption } from "./check.js";
import { UNHURT } from "./conditions.js";
import { currentBoard } from "./intel-phase.js";
import { enlist, placedToken } from "./scene.js";
import {
	BY_RUN, PLACE_FLAG, agentData, agentsOf, clearTutorial, currentRun, dealDice, dealGcDice, flagsOf, getUp, live, makeBriefing, makeFight, makeFolders,
	makeScene, npcData, patchRun, placeTokens, playersHere, playsIn, readyAgent, runFight, runFlags, setUp, stages, tagOf, takeOver, tokenData
} from "./tutorial-world.js";

/**
 * Playing the tutorial as a group (M215, docs/plans/m213-m215-tutorial.md §6): a GC and up to 6 players, each with a
 * coach on their own screen. The GC's browser makes the world, keeps the run's record, and sets the map as each chapter
 * opens. Each player's keeps its own place on their User. What the two come to is module/rules/tutorial-group.js's.
 *
 * There's one guard to an agent, all tokens of one character, so they roll Initiative together (p325).
 */

const SCRIPT = NIGHT_DESK_GROUP;

/** Asks a player who they'll play, on their own screen. */
const AGENT_QUERY = `${SYSTEM_ID}.tutorialAgent`;

/** Brings a player's coach back and shows them what its card is about. */
const HELP_QUERY = `${SYSTEM_ID}.tutorialHelp`;

/** How long a player has to choose an agent before they're given the first on the list, in milliseconds. */
const CHOOSING_MS = 120_000;

const PLACE_PATH = `flags.${SYSTEM_ID}.${PLACE_FLAG}`;

/** What a player last stored of their place in a run. @returns {import("../rules/tutorial-group.js").StoredPlace|null} */
const storedBy = (run, id) => {
	const stored = flagsOf(game.users.get(id))?.[PLACE_FLAG];
	return stored?.run === run.id ? stored : null;
};

/** A player's place in a run as they last stored it. */
const storedPlace = (run, id) => storedBy(run, id)?.progress ?? null;

/** Everyone in a run, for its gates and the GC's list. */
const membersOf = (run) => [
	{ id: run.user, gc: true, here: Boolean(game.users.get(run.user)?.active), progress: run.progress },
	...run.group.players.map((id) => ({ id, here: Boolean(game.users.get(id)?.active), progress: storedPlace(run, id) }))
];

/* -------------------------------------------- */
/*  Who plays whom                               */
/* -------------------------------------------- */

/** Ask the GC who's playing. @returns {Promise<User[]|null>} Null when it's called off. */
async function choosePlayers() {
	const here = playersHere();
	if (!here.length) {
		warn("spycraft.tutorial.group.nobody");
		return null;
	}
	for (;;) {
		const picked = await chooseMany({
			title: t("spycraft.tutorial.group.who"), icon: "fa-solid fa-graduation-cap", hint: t("spycraft.tutorial.group.whoHint"),
			entries: here.map((user, index) => ({ id: user.id, label: user.name, checked: index < MAX_PLAYERS })), ok: t("spycraft.tutorial.group.play")
		});
		if (!picked?.size) return null;
		if (picked.size <= MAX_PLAYERS) return here.filter((user) => picked.has(user.id));
		ui.notifications.warn(t("spycraft.tutorial.group.tooMany", { max: MAX_PLAYERS }));
	}
}

/**
 * Ask a player who they'll play: a ready-made agent, or a copy of one of their own. No answer takes the first.
 * @param {User} user
 * @param {number} index Their number in the group, so each is offered a different agent first.
 * @returns {Promise<{ready: string}|{own: string}>} An id in the agents pack, or a world actor's.
 */
async function askForAgent(user, index) {
	const names = new Map([...await game.packs.get(packId(CAST.agent.pack)).getIndex()].map((entry) => [entry._id, entry.name]));
	const [first, ...rest] = TEAM.map((_id, step) => TEAM[(index + step) % TEAM.length]).filter((id) => names.has(id))
		.map((id) => ({ value: `ready.${id}`, label: t("spycraft.tutorial.group.premade", { name: names.get(id) }) }));
	const own = playerAgents().filter((actor) => actor.testUserPermission(user, "OWNER"))
		.sort((a, b) => Number(b === user.character) - Number(a === user.character) || compareText(a.name, b.name))
		.map((actor) => ({ value: `own.${actor.id}`, label: t("spycraft.tutorial.group.own", { name: actor.name }) }));
	const options = [first, ...own, ...rest.sort((a, b) => compareText(a.label, b.label))].filter(Boolean);
	const answer = await queryUser(user, AGENT_QUERY, { options }, { timeout: CHOOSING_MS }).catch((error) => {
		console.warn(error);
		return null;
	});
	const [kind, id] = (options.find(({ value }) => value === answer) ?? options[0]).value.split(".");
	return { [kind]: id };
}

/** The question, on the player's screen. */
const answerAgent = ({ options }, { user } = {}) => (user?.isGM && Array.isArray(options)
	? chooseOption({ title: t("spycraft.tutorial.group.agent"), options, hint: t("spycraft.tutorial.group.agentHint") }) : null);

/** A copy of a player's own agent, fit and well: what's befallen them in the campaign isn't the lesson's. */
function ownAgent(id, options) {
	const data = game.actors.get(id).toObject();
	delete data._id;
	// As core marks a duplicate, so gear fitted to the original is fitted to the copy (module/data-models/agent.js _onCreate).
	data._stats = { ...data._stats, duplicateSource: `Actor.${id}` };
	data.effects = data.effects.filter((effect) => !effect.statuses?.length);
	foundry.utils.mergeObject(data, { ...UNHURT, "system.vitality.temp": 0 }, { inplace: true });
	return agentData(data, options);
}

/** The data of a player's agent, theirs to play. */
async function playerAgentData(user, choice, { run, folder }) {
	const options = { folder, flags: runFlags(run, { part: "agent", user: user.id }) };
	const data = choice.own && game.actors.has(choice.own) ? ownAgent(choice.own, options) : await readyAgent(choice.ready ?? TEAM[0], options);
	data.ownership = { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE, [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER };
	return data;
}

/** The character a player has now, to be given back. */
const ownCharacter = (user) => user._source.character ?? null;

/* -------------------------------------------- */
/*  Setting it up                                */
/* -------------------------------------------- */

/** A guard's token: one of several of the same character, numbered so the tracker's rows can be told apart. */
const guardToken = (actor, run, { index, x, y, hidden }) => tokenData(actor, {
	x, y, hidden, actorLink: false, name: `${actor.name} ${index + 1}`, flags: runFlags(run, { part: "guard", index })
});

/** Tokens for places on the map. */
const tokensFor = (places, { run, agents, guard, porter }) => Promise.all(places.map(({ part, index, ...place }) => (part === "guard"
	? guardToken(guard, run, { index, ...place }) : tokenData(part === "agent" ? agents[index] : porter, { ...place, actorLink: true }))));

/**
 * Ask who's playing and as whom, then make the run's world, move everyone to it and record it.
 * @returns {Promise<import("../rules/tutorial-run.js").TutorialRun|null>} Null when the GC called it off, or it was stopped (setUp).
 */
export async function makeGroupRun() {
	const players = await choosePlayers();
	if (!players) return null;
	ui.notifications.info(t("spycraft.tutorial.group.choosing"));
	const choices = await Promise.all(players.map(askForAgent));

	const before = { active: game.scenes.active?.id ?? null, characters: Object.fromEntries(players.map((user) => [user.id, ownCharacter(user)])) };
	return setUp(before, (id, keepOn) => makeGroupWorld(id, keepOn, { players, choices }));
}

/** Make a group's world, and move everyone to it. */
async function makeGroupWorld(id, keepOn, { players, choices }) {
	const flags = runFlags(id);
	const folders = await makeFolders(flags);
	keepOn();
	const { documentClass } = CONFIG.Actor;
	// Neither these nor the two below need come back in the order they were asked for.
	const made = await documentClass.createDocuments(await Promise.all(players.map((user, index) => playerAgentData(user, choices[index], { run: id, folder: folders.actors }))), BY_RUN);
	keepOn();
	const agents = players.map((user) => made.find((actor) => tagOf(actor).user === user.id));
	await dealDice(agents);
	const threatLevel = Math.max(1, Math.round(agents.reduce((sum, agent) => sum + agent.system.careerLevel, 0) / agents.length));
	const others = await documentClass.createDocuments(await Promise.all([
		npcData("guard", { folder: folders.actors, run: id, threatLevel, linked: false }), npcData("porter", { folder: folders.actors, run: id })
	]), BY_RUN);
	keepOn();
	const [guard, porter] = ["guard", "porter"].map((part) => others.find((actor) => playsIn(actor, id) === part));

	const places = groupPlaces(SCRIPT.chapters[0].id, { agents: players.map(() => ({ round: false })) });
	const scene = await makeScene(await tokensFor(places, { run: id, agents, guard, porter }), { folder: folders.scenes, flags });
	const page = await makeBriefing({ folder: folders.journal, flags });
	keepOn();
	await dealGcDice(id, players.length);
	await CONFIG.User.documentClass.updateDocuments(players.map((user, index) => ({ _id: user.id, character: agents[index].id })));
	await patchRun(id, () => ({ scene: scene.id }));
	keepOn();
	await scene.activate();
	await patchRun(id, () => ({ page: page.uuid, group: startGroup(SCRIPT, players.map((user) => user.id)) }));
}

/**
 * Bring in someone who's just arrived: an agent of their own beside the others, and a guard for them if the fight is
 * still to come. Their coach opens at the chapter the group is on.
 * @param {string} id The user's id.
 */
async function addPlayer(id) {
	const user = game.users.get(id);
	const asked = currentRun();
	if (!user || !asked?.group) return;
	const choice = await askForAgent(user, asked.group.players.length);
	await stages(async () => {
		const run = currentRun();
		if (run?.id !== asked.id || !run.group || run.clearing || run.group.players.includes(id)) return;
		const { players, chapter } = run.group;
		if (players.length >= MAX_PLAYERS) return warn("spycraft.tutorial.group.full");
		await patchRun(run.id, ({ before }) => ({ before: { ...before, characters: { ...before.characters, [id]: ownCharacter(user) } } }));
		const agent = await CONFIG.Actor.documentClass.create(await playerAgentData(user, choice, { run: run.id, folder: folderOf(run) }), BY_RUN);
		await dealDice([agent]);

		const index = players.length;
		const at = chapterIndex(SCRIPT, chapter);
		const agents = [...players, id].map(() => ({ round: false }));
		// A chapter that moves nobody leaves everyone where the one before it put them.
		const places = SCRIPT.chapters.slice(0, at + 1).map((entry) => groupPlaces(entry.id, { agents })).findLast((each) => each.length);
		const fight = runFight(run.id);
		const guarded = fight ? !fight.started : at < SCRIPT.chapters.findIndex((entry) => entry.fight);
		const scene = game.scenes.get(run.scene);
		const guard = game.actors.find((actor) => playsIn(actor, run.id) === "guard");
		const mine = places.filter((place) => place.index === index && (place.part === "agent" || (place.part === "guard" && guard && guarded)));
		const tokens = await scene.createEmbeddedDocuments("Token", await tokensFor(mine, { run: run.id, agents: { [index]: agent }, guard }));
		if (fight) await enlist(fight, tokens);
		// A die for each player here (p399).
		const dice = gcDice();
		await setSetting(SETTINGS.gcActionDice, dice + 1);
		await user.update({ character: agent.id });
		// The die is the run's own, even with the GC's coach put away since Add was pressed.
		await patchRun(run.id, ({ group, gcDice: noted }) => ({ gcDice: noted === dice ? dice + 1 : noted, group: { ...group, players: [...group.players, id] } }));
	});
}

/** The run's folder of characters, if it's still there. */
const folderOf = (run) => game.folders.find((folder) => folder.type === "Actor" && madeBy(flagsOf(folder), run.id))?.id ?? null;

/* -------------------------------------------- */
/*  The map, a chapter at a time                 */
/* -------------------------------------------- */

/** The token of a player's agent, or of a guard by its number, or the porter's. */
const tokenAt = (scene, run, part, index) => scene.tokens.find((token) => {
	if (playsIn(token.actor, run.id) !== part) return false;
	if (part === "agent") return tagOf(token.actor).user === run.group.players[index];
	return part !== "guard" || tagOf(token).index === index;
}) ?? null;

/** Set the map for a chapter, and for the fight, make it. */
async function setChapter(run, chapter) {
	const scene = game.scenes.get(run.scene);
	if (!scene) return;
	const results = run.group.players.map((id) => storedPlace(run, id)?.results);
	const places = groupPlaces(chapter, { agents: results.map((theirs) => ({ round: wentRound(theirs) })), alarmed: isAlarmed(run.group, results) });
	await placeTokens(scene, places.flatMap(({ part, index, ...place }) => {
		const token = tokenAt(scene, run, part, index);
		return token ? [{ _id: token.id, ...place }] : [];
	}));
	if (SCRIPT.chapters[chapterIndex(SCRIPT, chapter)].fight) await makeFight(run, scene);
}

/** Open the chapter after `from`, if that's still the one that's open. */
async function moveOnFrom(from) {
	const run = currentRun();
	const next = run?.group && !run.clearing && run.group.chapter === from ? nextChapter(run.group, SCRIPT) : null;
	if (!next) return;
	await setChapter(run, next);
	await patchRun(run.id, ({ group }) => ({ group: openNext(group, SCRIPT) }));
}

/* -------------------------------------------- */
/*  Each reader's coach                          */
/* -------------------------------------------- */

/** Whether this user has a part in a run. */
const takesPart = (run) => Boolean(run?.group) && !run.clearing && (run.group.players.includes(game.user.id) || (game.user.isGM && run.user === game.user.id));

/** This reader's place, from what they have here or else what's stored. */
const placeNow = (run, gc, progress = gc ? run.progress : storedPlace(run, game.user.id)) => readerPlace(SCRIPT, {
	run: run.id, user: game.user.id, gc, group: run.group, stored: progress ? { run: run.id, progress } : null
});

/** Look after the group, on the GC's browser: write down what was seen for a player, and open the next chapter once everyone's ready. */
async function tend() {
	const session = live.run;
	let run = currentRun();
	if (!session?.gc || run?.id !== session.id || run.clearing) return;
	for (const seen of [...session.seen]) {
		const settled = (group) => settleFor(group, SCRIPT, { user: seen.user, progress: storedPlace(run, seen.user), signal: seen.signal });
		if (settled(run.group) === run.group) continue;
		session.seen.splice(session.seen.indexOf(seen), 1);
		run = await patchRun(run.id, ({ group }) => ({ group: settled(group) })) ?? run;
	}
	const { open, next } = groupGate(run.group, SCRIPT, membersOf(run));
	// With every player away for a moment, a GC who's done doesn't leave them behind.
	if (open && next && run.group.players.some((id) => game.users.get(id)?.active)) await moveOnFrom(run.group.chapter);
}

const report = (error) => console.error(error);

/** Queue the GC's look round the group. */
const tendSoon = () => { if (live.run?.gc) stages(tend).catch(report); };

/** What this reader last stored: their progress, and the chapter their coach is put away in. */
const keptHere = (run, gc) => {
	const { progress = null, shut = null } = (gc ? run : storedBy(run, game.user.id)) ?? {};
	return { progress, shut };
};

/** Store this reader's place, and whether their coach is put away. */
async function store(session, progress) {
	const run = currentRun();
	if (run?.id !== session.id || run.clearing) return;
	const kept = { progress, shut: session.shut };
	const same = JSON.stringify(keptHere(run, session.gc)) === JSON.stringify(kept);
	if (!session.gc) return same ? null : game.user.update(replacementUpdate(PLACE_PATH, { run: run.id, ...kept }));
	if (!same) await patchRun(run.id, ({ group }) => ({ ...kept, group: shareResults(group, SCRIPT, progress) }));
	await tend();
}

/** The GC's list of who's where, and what its buttons do. */
function tableOf() {
	const once = onceAtATime();
	return {
		read: () => {
			const run = currentRun();
			if (!run?.group) return { rows: [], moveOn: false };
			const nameOf = (id) => game.users.get(id)?.name ?? "";
			const where = ({ here, step, done }) => {
				if (!here) return t("spycraft.tutorial.panel.away");
				if (done) return t("spycraft.tutorial.panel.ready");
				return step ? nightDeskGroupWords("step", step).title : t("spycraft.tutorial.panel.notStarted");
			};
			const playing = playerSteps(run.group, SCRIPT, membersOf(run)).map((player) => ({ id: player.id, name: nameOf(player.id), where: where(player), help: player.here, add: false }));
			const others = playing.length < MAX_PLAYERS ? playersHere().filter((user) => !run.group.players.includes(user.id)) : [];
			return {
				rows: [...playing, ...others.map((user) => ({ id: user.id, name: user.name, where: t("spycraft.tutorial.panel.notPlaying"), help: false, add: true }))],
				moveOn: Boolean(nextChapter(run.group, SCRIPT))
			};
		},
		moveOn: () => {
			const from = currentRun()?.group?.chapter;
			return stages(() => moveOnFrom(from)).catch(report);
		},
		help: (id) => {
			const user = game.users.get(id);
			if (user?.active) queryUser(user, HELP_QUERY, {}, { timeout: 10_000 }).catch((error) => console.warn(error));
		},
		add: (id) => once(id, () => addPlayer(id)).catch(report)
	};
}

/** Whether this browser's the one of the GC who runs it. */
const runsIt = (run) => run.user === game.user.id && game.user.isGM;

/**
 * Start this reader's coach over a run.
 * @param {import("../rules/tutorial-run.js").TutorialRun} run
 * @param {object} [options]
 * @param {boolean} [options.shown=true] Whether to bring it up, and the GC to the run's map. One that isn't listens all
 *   the same, for the next chapter or for Help.
 * @returns {Promise<CoachPanel>}
 */
async function begin(run, { shown = true } = {}) {
	if (live.run) return live.run.coach;
	const gc = runsIt(run);
	const scene = () => game.scenes.get(run.scene) ?? null;
	const page = () => (run.page ? fromUuidSync(run.page) : null);
	// A player's own agent is the one their cards are about, and the rest are friends. All of them are, to the GC.
	const partOf = (actor) => {
		const part = playsIn(actor, run.id);
		return part === "agent" && !gc && tagOf(actor).user !== game.user.id ? "ally" : part;
	};
	const cast = () => (scene()?.tokens.contents ?? []).map((token) => token.actor).filter((actor) => actor && partOf(actor));
	/** A part's characters, whoever's turn it is first and the fallen last. */
	const actorsOf = (part) => {
		const turn = runFight(run.id)?.combatant?.actor?.uuid;
		const rank = (actor) => (actor.uuid === turn ? 0 : isDown(actor.statuses) ? 2 : 1);
		return cast().filter((actor) => partOf(actor) === part).sort((a, b) => rank(a) - rank(b));
	};
	/** What a signal means to this reader, or null for one that isn't for them. */
	const heard = (signal) => {
		// The guards are beaten once the last is down.
		if (signal.signal === "down" && signal.who === "guard") return actorsOf("guard").every((actor) => isDown(actor.statuses)) ? signal : null;
		return gc ? signal : forPlayer(signal);
	};
	const { windows, remove } = tutorialWindows({
		actorsOf, scene, page,
		// A player has only what they've been sent.
		readBriefing: (briefing) => {
			if (gc) return previewBriefing(briefing);
			return transmissionsFor(currentBoard(), game.user.id, false).some((record) => record.page === briefing.uuid) ? openBriefing(briefing.uuid) : null;
		}
	});
	let watch = null;
	const session = { id: run.id, scene: run.scene, group: true, gc, chapter: run.group.chapter, shut: shown ? null : keptHere(run, gc).shut, seen: [], coach: null, stop: null };
	const keep = (progress) => stages(() => store(session, progress)).catch(report);
	const coach = session.coach = new CoachPanel({
		script: SCRIPT, words: nightDeskGroupWords, windows, progress: placeNow(run, gc),
		holds: (until) => watch?.standing().map(heard).find((signal) => signal && matchesSignal(until, signal)) ?? null,
		openPage: canOpenPage() ? (number) => openRulebook({ page: number }) : null,
		offers: { getUp: () => getUp(actorsOf("agent")[0]), clearUp: () => clearTutorial(), talk: () => true },
		onProgress: keep,
		// It's only put away: it goes on hearing, and keeps the reader's place (follow).
		onClose: (progress) => {
			if (live.run !== session) return;
			session.shut = session.chapter;
			keep(progress);
			if (!gc && !progress.finished) ui.notifications.info(t("spycraft.tutorial.group.paused"));
		},
		table: gc ? tableOf() : null,
		waitingFor: () => {
			const now = currentRun();
			return now?.group ? groupGate(now.group, SCRIPT, membersOf(now)).waiting.map((id) => game.users.get(id)?.name).filter(Boolean) : [];
		}
	});
	session.stop = () => {
		if (live.run === session) live.run = null;
		watch?.stop();
		coach.close();
		remove();
	};
	live.run = session;
	watch = watchTutorial({
		partOf, actors: cast, windows, apps: appsWaitedFor(SCRIPT),
		briefed: () => Boolean(currentIntelFiles().files[run.page]?.sent.length),
		onSignal: (signal) => {
			const user = gc && gcSettles(signal) ? tagOf(fromUuidSync(signal.actor ?? "")).user : null;
			if (user) {
				session.seen.push({ user, signal });
				tendSoon();
			}
			const mine = heard(signal);
			if (mine) coach.signal(mine).catch(report);
		}
	});
	if (shown) {
		if (gc && canvas.scene?.id !== run.scene) await scene()?.view();
		// It may have been cleared up while its map was drawn.
		if (live.run !== session) return coach;
		selectOwn();
		await coach.open();
	}
	// The others see where a reader is from their first card on.
	keep(coach.progress);
	return coach;
}

/** Bring this reader's coach up, from wherever it was put away. */
async function bringUp() {
	const session = live.run;
	const { shut } = session;
	session.shut = null;
	await session.coach.open();
	if (shut) stages(() => store(session, session.coach.progress)).catch(report);
}

/** Keep this browser's coach with the run: start it, move it on with the group, or put it away with the run. */
async function follow() {
	const run = currentRun();
	const session = live.run?.group ? live.run : null;
	const mine = takesPart(run);
	if (session && (!mine || session.id !== run.id)) session.stop();
	if (!mine) {
		// A run cleared up while this player was away leaves their place behind.
		if (!run && flagsOf(game.user)?.[PLACE_FLAG]) await game.user.update(deletionUpdate(PLACE_PATH));
		return;
	}
	if (!live.run) {
		const gc = runsIt(run);
		return begin(run, { shown: comesBack(placeNow(run, gc), { shut: keptHere(run, gc).shut, group: run.group }) });
	}
	if (live.run !== session) return;
	const opened = session.chapter !== run.group.chapter;
	session.chapter = run.group.chapter;
	await session.coach.take(placeNow(run, session.gc, session.coach.progress));
	if (opened) {
		selectOwn();
		await bringUp();
	}
	await session.coach.refresh();
}

const followSoon = () => { follow().catch(report); };

/** Select a player's own agent, which rolls from the map and the weapons beside a target go by. */
function selectOwn() {
	const session = live.run;
	if (!session?.group || session.gc || !canvas.ready || canvas.scene?.id !== session.scene) return;
	placedToken(agentsOf(session).find((actor) => tagOf(actor).user === game.user.id))?.control({ releaseOthers: true });
}

/**
 * Bring the GC's coach up over a group's run, from a run just made or one put away. Another GC may take it on when the
 * one who began it has left.
 * @param {import("../rules/tutorial-run.js").TutorialRun} run
 * @returns {Promise<CoachPanel>}
 */
export async function openGroup(run) {
	const coach = await begin(await takeOver(run));
	// One put away was listening from wherever the GC was.
	if (canvas.scene?.id !== run.scene) await game.scenes.get(run.scene)?.view();
	if (live.run?.coach === coach) await bringUp();
	return coach;
}

/** Bring a player's coach back and show them what its card is about, for a GC who asks. */
function answerHelp(_data, { user } = {}) {
	const session = live.run;
	if (!user?.isGM || !session?.group) return false;
	bringUp().then(() => session.coach.showMe()).catch(report);
	return true;
}

/** Called during init. */
export function registerTutorialGroup() {
	CONFIG.queries[AGENT_QUERY] = answerAgent;
	CONFIG.queries[HELP_QUERY] = answerHelp;
	Hooks.once("ready", followSoon);
	Hooks.on(TUTORIAL_RUN_HOOK, followSoon);
	Hooks.on("canvasReady", selectOwn);
	const others = () => {
		if (!live.run?.group) return;
		tendSoon();
		live.run.coach.refresh().catch(report);
	};
	Hooks.on("updateUser", (_user, changes) => { if (touches(changes, PLACE_PATH)) others(); });
	Hooks.on("userConnected", others);
}
