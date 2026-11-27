import { appendControls, flagState, postCard, postNote, renderCard } from "../chat/cards.js";
import { MISSION_START_ORDER, SCENE_END_ORDER, registerMissionStart, registerSceneEnd } from "./mission-steps.js";
import { healMissionInjuries } from "./recovery.js";
import { money, qualityName, signed, t, warn } from "../i18n.js";
import { CAMPAIGN_QUALITIES, qualityConflicts } from "../rules/campaign-qualities.js";
import {
	EXPOSURE,
	characterXp,
	crucialCheck,
	distributedXp,
	emptyMission,
	exposurePenalty,
	failedObjectiveInfraction,
	ledgerInput,
	missionScene,
	missionXp,
	normalizeMission,
	rewardWithheld,
	scriptedDramatic,
	standing,
	standingKey,
	standingReward,
	standingWorsened,
	subplotCounts
} from "../rules/mission.js";
import { ignoredObjectives } from "../rules/events.js";
import { missionFeatures } from "../rules/gear-feats.js";
import { FULL_SPECIAL_XP } from "../rules/npc.js";
import { caliberNumeral } from "../rules/wealth.js";
import { serialQueue } from "../queries.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { activeAgents, missionThreatLevel, playerAgents, spendGcDice } from "./action-dice.js";
import { activeCampaign, activeQualityKeys, currentMission, inIntelPhase, scriptedQualitiesXp, seasonCampaign } from "./campaign.js";
import { subplotPayoutUpdates } from "./dossier.js";
import { awardCompletions, projectedCompletions } from "./subplot-play.js";
import { spycraftDialog } from "../dialogs.js";

/**
 * The mission ledger in play (p428–442): the GC records the mission's
 * antagonists, objectives, complications and bundle as it's designed; at the
 * end the ledger works out each agent's XP and Reputation or Net Worth, pays
 * them out and files the mission in the log.
 */

/** Flag on the note that an agent is burned, with the button that takes their mission gear back (p442). */
const BURNED_FLAG = "burned";

/**
 * Writes to the ledger, one at a time: each reads it and saves its copy, so two at once would lose one's change. Only
 * the read and the write go in the queue. What follows from a save runs after, and may change the ledger itself.
 */
const ledgerWrites = serialQueue();

/**
 * Store a ledger.
 * @param {import("../rules/mission.js").Ledger} ledger
 * @returns {Promise<{before: Map<string, object>, next: import("../rules/mission.js").Ledger}>} The objectives it
 *   replaced, by id, and the ledger as stored.
 */
async function writeMission(ledger) {
	const before = new Map(currentMission().objectives.map((objective) => [objective.id, objective]));
	const next = normalizeMission(ledger);
	await setSetting(SETTINGS.mission, next);
	return { before, next };
}

/**
 * What a save sets off: an objective newly met or failed moves a review on (p406), and a critical one failed is
 * flagged as exposure for each agent (Table 7.7).
 * @param {{before: Map<string, object>, next: import("../rules/mission.js").Ledger}} saved
 */
async function objectivesMoved({ before, next }) {
	const { reviewObjective } = await import("./events.js");
	const { flagInfraction } = await import("./exposure-flags.js");
	for (const objective of next.objectives) {
		const was = before.get(objective.id);
		if (!was) continue;
		if (objective.done && !was.done) await reviewObjective("met");
		if (objective.failed && !was.failed) {
			await reviewObjective("failed");
			if (!objective.critical) continue;
			const why = t("spycraft.exposureFlags.failedObjective", { objective: objective.label || t(`spycraft.mission.objectiveTypes.${objective.type}`) });
			for (const actor of playerAgents()) await flagInfraction(actor, "critical", failedObjectiveInfraction(objective.grade), why);
		}
	}
}

/**
 * Save the ledger, in place of what's stored. GM only.
 * @param {import("../rules/mission.js").Ledger} ledger
 */
export async function saveMission(ledger) {
	if (!game.user.isGM) return;
	await objectivesMoved(await ledgerWrites(() => writeMission(ledger)));
}

/**
 * The update option holding each agent's standing before an update, by actor id: one
 * updateDocuments call shares its options among all the agents it changes.
 */
const STANDING_BEFORE = "spycraftStandingBefore";

/**
 * Tell the GC an agent has fallen to burned or targeted for liquidation (p442),
 * with a button to take their mission gear back, which they lose access to.
 * @param {Actor} actor
 */
async function noteStanding(actor) {
	const now = actor.system.standing;
	await postCard(actor, await renderCard("dice-note", { text: t(`spycraft.mission.became.${now}`, { name: actor.name }) }), {
		mode: "gm", flags: { [BURNED_FLAG]: { actor: actor.uuid } }
	});
}

/**
 * Remember an agent's standing before an update, to tell afterward whether it fell.
 * @param {Actor} actor
 * @param {object} _changes
 * @param {object} options
 */
function standingBeforeUpdate(actor, _changes, options) {
	if (actor.type === "agent") options[STANDING_BEFORE] = { ...options[STANDING_BEFORE], [actor.id]: actor.system.standing };
}

/**
 * After an update, on the client that made it only: an agent whose Reputation
 * or Net Worth fell far enough to burn them or target them for liquidation
 * gets the GC's note, whatever lowered it (p442).
 * @param {Actor} actor
 * @param {object} _changes
 * @param {object} options
 * @param {string} userId
 */
async function standingAfterUpdate(actor, _changes, options, userId) {
	if (actor.type !== "agent" || userId !== game.user.id) return;
	if (!standingWorsened(options[STANDING_BEFORE]?.[actor.id], actor.system.standing)) return;
	try {
		await noteStanding(actor);
	} catch (error) {
		console.error(error);
	}
}

/**
 * Add the burned note's button for the GC.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateBurned(message, html) {
	const state = flagState(message, BURNED_FLAG);
	if (!state || !game.user.isGM) return;
	appendControls(html, [{ action: "return", icon: "fa-solid fa-box-archive", label: t("spycraft.mission.returnGear") }], "burnedAction", async () => {
		const actor = fromUuidSync(state.actor);
		if (!actor) return null;
		const { returnMissionGear } = await import("./gear.js");
		const count = await returnMissionGear(actor);
		ui.notifications.info(t("spycraft.mission.gearReturned", { name: actor.name, count }));
		return count;
	});
}

/** Called during init. */
export function registerMission() {
	Hooks.on("renderChatMessageHTML", activateBurned);
	// The Intel Phase is over once a scene is (p219), and the next scene may be scripted dramatic in the ledger's scene
	// list, and starts so, free (p426, p432; M125).
	registerSceneEnd(async () => {
		// A manhunt's Prey who escaped can be found again (p388; M159).
		const { intelEffects, settleEffects } = await import("./intel.js");
		const { sceneBarsEnded } = await import("../rules/intel.js");
		if (sceneBarsEnded(intelEffects()).length !== intelEffects().length) await settleEffects((effects) => sceneBarsEnded(effects));
		await setIntelPhase(false);
		await startScriptedScene();
	}, { order: SCENE_END_ORDER.intelPhase });
	// A new mission opens with its Intel Phase (p219, p400), and a Compulsion's or Fear's immunity is over (p56–57). Its
	// scenes in the field are counted from when this Intel Phase ends (module/rules/mission.js missionScene).
	registerMissionStart(async () => {
		await setIntelPhase(true);
		await changeMission((ledger) => {
			ledger.fieldSince = null;
			ledger.sumUp = null;
		});
	}, { order: MISSION_START_ORDER.intelPhase });
	// Each agent's and special NPC's critical injuries heal 1 increment before the mission starts (Table 5.5, p334; M142).
	registerMissionStart(() => healMissionInjuries(), { order: MISSION_START_ORDER.injuries });
	Hooks.on("preUpdateActor", standingBeforeUpdate);
	Hooks.on("updateActor", standingAfterUpdate);
	for (const hook of ["createChatMessage", "updateChatMessage"]) Hooks.on(hook, (message) => noteTriumph(message).catch((error) => console.error(error)));
}

/**
 * An agent's Triumph ticks the Mission Ledger's once-a-mission +10% XP (p99, p333; M150), on the active GC's client,
 * with a note for the GC. The GC may untick it there.
 * @param {ChatMessage} message
 */
async function noteTriumph(message) {
	if (game.users.activeGM?.isSelf !== true || currentMission().triumph) return;
	const { cardState } = await import("../chat/check-card.js");
	const { cardOutcome } = await import("../rules/check-card.js");
	const state = cardState(message);
	if (!state || state.initiative || !cardOutcome(state).triumph) return;
	const roller = fromUuidSync(state.actor ?? "");
	if (roller?.type !== "agent") return;
	await changeMission((ledger) => {
		ledger.triumph = true;
	});
	await postNote(null, t("spycraft.mission.triumphTicked", { name: roller.name }), { mode: "gm" });
}

/**
 * Change the ledger, after any change already under way. GM only.
 * @param {(ledger: import("../rules/mission.js").Ledger) => void} change Changes the copy it's given.
 */
export async function changeMission(change) {
	if (!game.user.isGM) return;
	await objectivesMoved(await ledgerWrites(() => {
		const ledger = foundry.utils.deepClone(currentMission());
		change(ledger);
		return writeMission(ledger);
	}));
}

/**
 * Start or end the mission's Intel Phase (p219, p400). New Mission starts it, and the first scene's end ends it, so
 * the GC need only tick the box on the dice panel when play doesn't go that way. GM only.
 * @param {boolean} on
 */
export async function setIntelPhase(on) {
	if (!game.user.isGM || inIntelPhase() === Boolean(on)) return;
	await changeMission((ledger) => {
		ledger.intelPhase = Boolean(on);
		// The mission's first scene in the field starts when its Intel Phase first ends (module/rules/mission.js missionScene).
		if (!on && ledger.fieldSince == null) ledger.fieldSince = getSetting(SETTINGS.sceneCount) ?? 1;
		// A Sum Up's extra Intel Phase is over with it (module/actions/sum-up.js).
		if (!on) ledger.sumUp = null;
	});
	// The first scene in the field may be scripted dramatic (M125).
	if (!on) await startScriptedScene();
}

/**
 * Post a crucial skill check objective's task for the team (Table 7.6, p433; M125): the standard check, as a task of
 * one Challenge, or the Complex Task of so many Challenges, at the grade's DC plus the Threat Level, with the skill and
 * check the GC picks. The dialog says what an opposed check or a Dramatic Conflict for the grade would take. GM only.
 * @param {number} index The objective's place in the ledger.
 * @returns {Promise<ChatMessage|null>}
 */
export async function postCrucialTask(index) {
	if (!game.user.isGM) return null;
	const objective = currentMission().objectives[index];
	if (!objective || objective.type !== "crucialSkillCheck") return null;
	const lead = playerAgents()[0];
	if (!lead) return warn("spycraft.mission.crucial.noAgents");
	const numbers = crucialCheck(objective.grade, missionThreatLevel(activeAgents()).value);
	const forms = [
		...(numbers.check === null ? [] : [{ value: "check", label: t("spycraft.mission.crucial.check", { dc: numbers.check }) }]),
		...(numbers.task ? [{ value: "task", label: t("spycraft.mission.crucial.task", { ...numbers.task }) }] : [])
	];
	const { SKILLS } = await import("../config.js");
	const { askFields, checkChoices, parseCheck } = await import("./check.js");
	const checks = Object.keys(SKILLS).flatMap((skill) => checkChoices(skill, `${skill}|`)
		.map((choice) => ({ value: choice.value, label: `${t(`spycraft.skills.${skill}`)}: ${choice.label}` })));
	const hint = [
		numbers.opposed ? t("spycraft.mission.crucial.opposed", { bonus: t(`spycraft.mission.crucial.bonus.${numbers.opposed}`) }) : "",
		numbers.conflict ? t("spycraft.mission.crucial.conflict", { min: numbers.conflict.min, max: numbers.conflict.max, bonus: t(`spycraft.mission.crucial.bonus.${numbers.conflict.opposed}`) }) : ""
	].filter(Boolean).join(" ");
	const form = await askFields({
		title: t("spycraft.mission.crucial.title", { grade: caliberNumeral(numbers.grade) }), icon: "fa-solid fa-list-check", hint,
		fields: [
			{ name: "form", label: t("spycraft.mission.crucial.form"), options: forms },
			{ name: "check", label: t("spycraft.mission.crucial.skill"), options: checks },
			...(numbers.task ? [{ name: "challenges", label: t("spycraft.mission.crucial.challenges", { ...numbers.task }), value: numbers.task.min, min: numbers.task.min }] : [])
		],
		ok: t("spycraft.mission.crucial.post")
	});
	const picked = parseCheck(form?.check);
	if (!form || !picked) return null;
	const task = form.form === "task" || numbers.check === null ? numbers.task : null;
	const challenges = task ? Math.min(task.max, Math.max(task.min, Math.trunc(Number(form.challenges)) || task.min)) : 1;
	const { postTaskCard } = await import("../chat/task-card.js");
	return postTaskCard({
		actor: lead.uuid, skill: picked.skill, check: picked.check, attribute: picked.attribute, dc: task ? task.dc : numbers.check, challenges,
		name: objective.label || t("spycraft.mission.objectiveTypes.crucialSkillCheck"), team: true
	});
}

/**
 * Start the scene play has reached dramatic, free, when the ledger's scene list scripts it so (p426, p432; M125).
 * End Scene and the Intel Phase's end call this. Nothing happens when it's already dramatic. GM only.
 * @returns {Promise<boolean>} Whether it started one.
 */
export async function startScriptedScene() {
	if (!game.user.isGM) return false;
	const ledger = currentMission();
	const scene = missionScene({ fieldSince: ledger.fieldSince, sceneNow: getSetting(SETTINGS.sceneCount) ?? 1 });
	if (!scriptedDramatic(ledger, scene) || getSetting(SETTINGS.dramaticScene)) return false;
	const { startDramaticScene } = await import("./dramatic.js");
	return startDramaticScene({ how: "scripted" });
}

/**
 * A 'full' special NPC: an agent built with the player character rules that
 * no player owns, which the GC runs as an antagonist (p454).
 * @param {Actor} actor
 * @returns {boolean}
 */
export const isFullSpecialNpc = (actor) => actor?.type === "agent" && !actor.hasPlayerOwner;

/**
 * An NPC's XP for the mission: a special NPC's counts ×4 (p452); a 'full'
 * special NPC, or a standard one the GC promoted, adds 300 for each scene it
 * appears in, one ledger row a scene (p400, p454).
 * @param {Actor} actor
 * @returns {number}
 */
const npcMissionXp = (actor) => (isFullSpecialNpc(actor) ? FULL_SPECIAL_XP : actor.system.xp?.mission ?? actor.system.xp?.total ?? 0);

/**
 * @param {Actor} actor
 * @returns {boolean} Whether it counts once a scene rather than once a mission (p400, p454).
 */
const countsPerScene = (actor) => isFullSpecialNpc(actor) || Boolean(actor?.system.xp?.perScene);

/**
 * Add an NPC type to the ledger; each counts once however often it appears
 * (p443), save a 'full' or promoted special NPC, which counts once a scene:
 * another row goes in at the next scene.
 * @param {Actor} actor
 * @param {number} [scene=1]
 * @returns {Promise<boolean>}
 */
export async function addNpc(actor, scene = 1) {
	if (actor?.type !== "npc" && !isFullSpecialNpc(actor)) return false;
	const rows = currentMission().npcs.filter((npc) => npc.uuid === actor.uuid);
	if (rows.length && !countsPerScene(actor)) {
		warn("spycraft.mission.npcTwice", { name: actor.name });
		return false;
	}
	const at = rows.length ? Math.max(scene, ...rows.map((npc) => npc.scene + 1)) : scene;
	await changeMission((ledger) => {
		ledger.npcs.push({ id: foundry.utils.randomID(), uuid: actor.uuid, name: actor.name, xp: npcMissionXp(actor), scene: at });
	});
	return true;
}

/**
 * Count an NPC as defeated in the ledger, adding it first if it isn't there:
 * a special NPC saved by cheating fate is worth its XP as if defeated (p400).
 * GM only.
 * @param {Actor} actor
 */
export async function markNpcDefeated(actor) {
	if (!currentMission().npcs.some((npc) => npc.uuid === actor.uuid)) await addNpc(actor);
	await changeMission((ledger) => {
		for (const npc of ledger.npcs) if (npc.uuid === actor.uuid) npc.done = true;
	});
}

/**
 * The ledger's NPCs with their XP brought up to date from any that still exist.
 * @param {import("../rules/mission.js").Ledger} ledger
 * @returns {object[]}
 */
export function liveNpcs(ledger) {
	return ledger.npcs.map((npc) => {
		const actor = fromUuidSync(npc.uuid);
		return actor?.system ? { ...npc, name: actor.name, xp: npcMissionXp(actor) } : npc;
	});
}

/**
 * Add a campaign quality to this mission (p400, p437): scripted, it adds its
 * XP; added in play, it costs the GC its dice and adds none, and only during
 * the Intel Phase. Seasons-only
 * qualities can't be added to a mission, nor one that can't be in play with
 * a quality already active (EXCLUSIVE_QUALITIES). GM only.
 * @param {string} key
 * @param {boolean} scripted
 * @returns {Promise<boolean>}
 */
export async function addMissionQuality(key, scripted) {
	const quality = CAMPAIGN_QUALITIES[key];
	if (!quality) return false;
	if (quality.seasons) {
		warn("spycraft.mission.seasonsOnly");
		return false;
	}
	const ledger = currentMission();
	if (ledger.qualities.some((entry) => entry.key === key) || seasonCampaign().qualities.includes(key)) {
		warn("spycraft.mission.qualityTwice");
		return false;
	}
	const conflict = qualityConflicts([...activeQualityKeys(), key]).find((pair) => pair.includes(key));
	if (conflict) {
		const [a, b] = conflict;
		warn("spycraft.campaign.conflict", { a: qualityName(a), b: qualityName(b) });
		return false;
	}
	if (!scripted) {
		// The GC adds qualities for dice during the Intel Phase (p400).
		if (!inIntelPhase()) {
			warn("spycraft.mission.intelOnly");
			return false;
		}
		if (quality.gcDice == null) {
			warn("spycraft.mission.noGcCost");
			return false;
		}
		if (!(await spendGcDice(quality.gcDice))) return false;
	}
	await changeMission((draft) => draft.qualities.push({ key, scripted }));
	return true;
}

/**
 * The agent's Subplot entries for the ledger, with those the mission's end completes marked completed.
 * @param {Actor} actor
 * @param {Set<string>} completes Subplot item ids.
 * @returns {object[]}
 */
function completedEntries(actor, completes) {
	const entries = actor.system.subplotEntries ?? [];
	if (!completes.size) return entries;
	// The items' entries come first, then the rows from before Subplots were items (module/data-models/agent.js).
	const items = actor.items.filter((item) => item.type === "subplot");
	const ofItems = items.map((item) => (completes.has(item.id) ? { ...item.system.ledger, completed: true } : item.system.ledger));
	return [...ofItems, ...entries.slice(items.length)];
}

/**
 * Everything the ledger works out: the base XP, the Threat Level, and each
 * agent's XP and Reputation or Net Worth.
 * @param {import("../rules/mission.js").Ledger} [ledger]
 * @param {object} [options]
 * @param {boolean} [options.projected=false] Count a bundle the team hasn't accepted yet, as the ledger shows it. What's
 *   paid never does (p219).
 */
export function missionTotals(ledger = currentMission(), { projected = false } = {}) {
	const campaign = activeCampaign();
	const npcs = liveNpcs(ledger);
	const xp = missionXp({ ...ledgerInput(ledger, { qualitiesXp: scriptedQualitiesXp(), projected }), npcs });
	// Only what the antagonists and objectives beaten or met carry, unless it's all paid as one (p442).
	const distributed = distributedXp(xp, { distribution: ledger.distribution, npcs, objectives: ledger.objectives });
	const threat = missionThreatLevel(activeAgents());
	const caliber = getSetting(SETTINGS.missionCaliber);
	const agents = playerAgents().map((actor) => {
		const own = ledger.agents[actor.id] ?? {};
		const system = actor.system;
		const reward = standingReward({
			allegiance: system.allegiance,
			caliber,
			threatShift: threat.value - threat.default,
			accomplishment: own.accomplishment ?? "none",
			money: campaign.money,
			// Career Agent's +1 Reputation or +$50,000 Net Worth (p210).
			career: missionFeatures(system.featEffects ?? {}).missionReward,
			// A failed critical objective withholds the Caliber's base reward (p441; M125).
			withheld: rewardWithheld(ledger.objectives)
		});
		// A Debt paid off or a Discredited agent's standing won back completes as the mission ends (p57).
		const completes = projectedCompletions(actor, reward);
		const earned = characterXp({
			base: distributed.earned,
			careerLevel: system.careerLevel,
			threatLevel: threat.value,
			awardedDice: system.actionDice.awarded,
			triumph: ledger.triumph,
			triumphXp: campaign.triumphXp,
			crossroads: system.crossroadsXp ?? 0,
			subplots: subplotCounts(completedEntries(actor, completes), own),
			adjustment: Math.trunc(own.adjustment ?? 0)
		});
		return { actor, own, xp: earned, reward, completes };
	});
	return { xp, distributed, threat, caliber, agents };
}

/**
 * Pay the mission out (p442): each agent gains their XP and Reputation or Net
 * Worth, and their awarded dice start again from 0. A card sums it up, the
 * mission goes into the log, and the ledger starts afresh. GM only.
 * @returns {Promise<boolean>}
 */
export async function awardMission() {
	if (!game.user.isGM) return false;
	const ledger = currentMission();
	const totals = missionTotals(ledger);
	if (!totals.agents.length) {
		warn("spycraft.mission.noAgents");
		return false;
	}
	const confirmed = await spycraftDialog.confirm({
		window: { title: t("spycraft.mission.award") },
		content: `<p>${t("spycraft.mission.awardConfirm", { count: totals.agents.length })}</p>`
	});
	if (!confirmed) return false;

	// An agent this burns or targets gets the GC's note from the update (standingAfterUpdate).
	await Actor.implementation.updateDocuments(totals.agents.map(({ actor, xp, reward }) => {
		const after = actor.system[reward.key] + reward.total;
		const targeted = standing(after, reward.key, activeCampaign().money) === "targeted";
		return {
			_id: actor.id,
			"system.xp": actor.system.xp + xp.total,
			[`system.${reward.key}`]: after,
			"system.actionDice.awarded": 0,
			"system.liquidationMissions": targeted ? actor.system.liquidationMissions + 1 : 0,
			// Levels come between missions: 1, or 2 under fast growth, from here (p29, p409).
			"system.missionLevel": actor.system.careerLevel,
			// A completed Subplot's XP is paid once (p55).
			"system.subplots": actor.system._source.subplots.map((subplot) => (subplot.completed ? { ...subplot, awarded: true } : subplot))
		};
	}));
	// Subplot items: those the mission's end completes (p57), completion paid, and this mission's activations over
	// (module/actions/dossier.js).
	await awardCompletions(totals.agents);
	await Promise.all(totals.agents.map(({ actor }) => {
		const updates = subplotPayoutUpdates(actor);
		return updates.length ? actor.updateEmbeddedDocuments("Item", updates) : null;
	}));

	const rows = totals.agents.map(({ actor, xp, reward }) => ({
		name: actor.name,
		xp: xp.total.toLocaleString(game.i18n.lang),
		reward: formatReward(reward.key, reward.total)
	}));
	await postCard(null, await renderCard("mission-card", {
		title: ledger.name || t("spycraft.mission.untitled"),
		base: totals.distributed.earned,
		caliber: caliberNumeral(totals.caliber),
		threatLevel: totals.threat.value,
		// Why the Caliber's base reward wasn't paid (p441; M125).
		withheld: rewardWithheld(ledger.objectives) ? t("spycraft.mission.withheld") : "",
		rows
	}));
	const log = getSetting(SETTINGS.missionLog) ?? [];
	await setSetting(SETTINGS.missionLog, [...log, {
		name: ledger.name,
		date: new Date().toISOString(),
		base: totals.distributed.earned,
		caliber: totals.caliber,
		threatLevel: totals.threat.value,
		// The objectives the team ignored, which the next Under Review event reads (p406; M125).
		ignored: ignoredObjectives(ledger.objectives),
		// What exposure cost each agent and how their Accomplishment check went, which the next mission's events read (p404–406).
		agents: totals.agents.map(({ actor, own, xp, reward }) => ({
			id: actor.id, name: actor.name, xp: xp.total, [reward.key]: reward.total, exposure: own.exposure ?? [], accomplishment: own.accomplishment ?? "none"
		}))
	}]);
	// The GC keeps the way XP is handed out from one mission to the next (p442).
	await saveMission({ ...emptyMission(), distribution: ledger.distribution });
	return true;
}

/**
 * A Reputation or Net Worth change as text.
 * @param {"reputation"|"netWorth"} key
 * @param {number} value
 * @returns {string}
 */
export function formatReward(key, value) {
	if (key === "reputation") return t("spycraft.mission.reputationValue", { value: signed(value) });
	return t("spycraft.mission.netWorthValue", { value: signed(value, money) });
}

/**
 * The infractions a GC may charge in this mission, grouped by the exposure
 * objective they break (Table 7.7): those the ledger has, and failed critical
 * objectives when it has any.
 * @param {import("../rules/mission.js").Ledger} ledger
 * @returns {{group: string, label: string, options: {value: string, label: string}[]}[]}
 */
export function exposureChoices(ledger) {
	const groups = [...ledger.exposure];
	if (ledger.objectives.some((objective) => objective.critical)) groups.push("critical");
	return groups.filter((group) => EXPOSURE[group]).map((group) => ({
		group,
		label: t(`spycraft.mission.exposure.${group}`),
		options: Object.keys(EXPOSURE[group].infractions).map((key) => {
			const penalty = exposurePenalty(group, key);
			return {
				value: `${group}.${key}`,
				label: `${t(`spycraft.mission.infractions.${group}.${key}`)} (${signed(-penalty.reputation)}/${signed(-penalty.netWorth, money)})`
			};
		})
	}));
}

/**
 * Charge an agent with an infraction (p437): their Reputation or Net Worth
 * drops at once, by half (rounded up) when they did it to stop something at
 * least as bad. Corrupt and virtuous change honor code penalties (p408, p410).
 * GM only.
 * @param {Actor} actor
 * @param {string} group
 * @param {string} key
 * @param {boolean} [preventing=false]
 */
export async function chargeExposure(actor, group, key, preventing = false) {
	if (!game.user.isGM || actor?.type !== "agent") return;
	const campaign = activeCampaign();
	const penalty = exposurePenalty(group, key, {
		honorExposure: campaign.honorExposure, preventing, money: campaign.money,
		// Shadow Cabinet halves it, rounded up (p77).
		halved: missionFeatures(actor.system.featEffects ?? {}).exposureHalf
	});
	if (!penalty) return;
	const field = standingKey(actor.system.allegiance);
	// A teammate's Shadow Cabinet may take 1 Reputation or $50,000 off, once a session (p77; M86).
	const { shadowCabinet } = await import("./identities.js");
	const loss = penalty[field] - await shadowCabinet(actor, field, penalty[field], t(`spycraft.mission.infractions.${group}.${key}`));
	// An agent this burns or targets gets the GC's note from the update (standingAfterUpdate).
	await actor.update({ [`system.${field}`]: actor.system[field] - loss });
	await changeMission((ledger) => {
		const own = ledger.agents[actor.id] ?? {};
		own.exposure = [...(own.exposure ?? []), { group, key, [field]: loss }];
		ledger.agents[actor.id] = own;
	});
	await postNote(actor, t("spycraft.mission.charged", {
		name: actor.name,
		infraction: t(`spycraft.mission.infractions.${group}.${key}`),
		loss: formatReward(field, -loss)
	}), { mode: "gm" });
}
