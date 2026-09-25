import { postCard, postNote, renderCard } from "../chat/cards.js";
import { money, qualityName, signed, t, warn } from "../i18n.js";
import { CAMPAIGN_QUALITIES, qualityConflicts } from "../rules/campaign-qualities.js";
import {
	EXPOSURE,
	characterXp,
	emptyMission,
	exposurePenalty,
	ledgerInput,
	missionXp,
	normalizeMission,
	standing,
	standingKey,
	standingReward,
	subplotCounts
} from "../rules/mission.js";
import { caliberNumeral } from "../rules/wealth.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { activeAgents, missionThreatLevel, playerAgents, spendGcDice } from "./action-dice.js";
import { activeCampaign, activeQualityKeys, currentMission, scriptedQualitiesXp, seasonCampaign } from "./campaign.js";

/**
 * The mission ledger in play (p428–442): the GC records the mission's
 * antagonists, objectives, complications and bundle as it's designed; at the
 * end the ledger works out each agent's XP and Reputation or Net Worth, pays
 * them out and files the mission in the log.
 */

/**
 * Save the ledger. GM only.
 * @param {import("../rules/mission.js").Ledger} ledger
 */
export async function saveMission(ledger) {
	if (!game.user.isGM) return;
	await setSetting(SETTINGS.mission, normalizeMission(ledger));
}

/**
 * Change the ledger. GM only.
 * @param {(ledger: import("../rules/mission.js").Ledger) => void} change Changes the copy it's given.
 */
export async function changeMission(change) {
	const ledger = foundry.utils.deepClone(currentMission());
	change(ledger);
	await saveMission(ledger);
}

/**
 * An NPC's XP for the mission: a special NPC's counts ×4 (p452).
 * @param {Actor} actor
 * @returns {number}
 */
const npcMissionXp = (actor) => actor.system.xp?.mission ?? actor.system.xp?.total ?? 0;

/**
 * Add an NPC type to the ledger; each counts once however often it appears (p443).
 * @param {Actor} actor
 * @param {number} [scene=1]
 * @returns {Promise<boolean>}
 */
export async function addNpc(actor, scene = 1) {
	if (actor?.type !== "npc") return false;
	if (currentMission().npcs.some((npc) => npc.uuid === actor.uuid)) {
		warn("spycraft.mission.npcTwice", { name: actor.name });
		return false;
	}
	await changeMission((ledger) => {
		ledger.npcs.push({ id: foundry.utils.randomID(), uuid: actor.uuid, name: actor.name, xp: npcMissionXp(actor), scene });
	});
	return true;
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
 * XP; added in play, it costs the GC its dice and adds none. Seasons-only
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
 * Everything the ledger works out: the base XP, the Threat Level, and each
 * agent's XP and Reputation or Net Worth.
 * @param {import("../rules/mission.js").Ledger} [ledger]
 */
export function missionTotals(ledger = currentMission()) {
	const campaign = activeCampaign();
	const xp = missionXp({ ...ledgerInput(ledger, { qualitiesXp: scriptedQualitiesXp() }), npcs: liveNpcs(ledger) });
	const threat = missionThreatLevel(activeAgents());
	const caliber = getSetting(SETTINGS.missionCaliber);
	const agents = playerAgents().map((actor) => {
		const own = ledger.agents[actor.id] ?? {};
		const system = actor.system;
		const earned = characterXp({
			base: xp.total,
			careerLevel: system.careerLevel,
			threatLevel: threat.value,
			awardedDice: system.actionDice.awarded,
			triumph: ledger.triumph,
			triumphXp: campaign.triumphXp,
			crossroads: system.crossroadsXp ?? 0,
			subplots: subplotCounts(system.subplots, own),
			adjustment: Math.trunc(own.adjustment ?? 0)
		});
		const reward = standingReward({
			allegiance: system.allegiance,
			caliber,
			threatShift: threat.value - threat.default,
			accomplishment: own.accomplishment ?? "none",
			money: campaign.money
		});
		return { actor, own, xp: earned, reward };
	});
	return { xp, threat, caliber, agents };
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
	const confirmed = await foundry.applications.api.DialogV2.confirm({
		window: { title: t("spycraft.mission.award") },
		content: `<p>${t("spycraft.mission.awardConfirm", { count: totals.agents.length })}</p>`
	});
	if (!confirmed) return false;

	await Actor.implementation.updateDocuments(totals.agents.map(({ actor, xp, reward }) => {
		const after = actor.system[reward.key] + reward.total;
		const targeted = standing(after, reward.key) === "targeted";
		return {
			_id: actor.id,
			"system.xp": actor.system.xp + xp.total,
			[`system.${reward.key}`]: after,
			"system.actionDice.awarded": 0,
			"system.liquidationMissions": targeted ? actor.system.liquidationMissions + 1 : 0,
			// A completed Subplot's XP is paid once (p55).
			"system.subplots": actor.system._source.subplots.map((subplot) => (subplot.completed ? { ...subplot, awarded: true } : subplot))
		};
	}));

	const rows = totals.agents.map(({ actor, xp, reward }) => ({
		name: actor.name,
		xp: xp.total.toLocaleString(game.i18n.lang),
		reward: formatReward(reward.key, reward.total)
	}));
	await postCard(null, await renderCard("mission-card", {
		title: ledger.name || t("spycraft.mission.untitled"),
		base: totals.xp.total,
		caliber: caliberNumeral(totals.caliber),
		threatLevel: totals.threat.value,
		rows
	}));
	const log = getSetting(SETTINGS.missionLog) ?? [];
	await setSetting(SETTINGS.missionLog, [...log, {
		name: ledger.name,
		date: new Date().toISOString(),
		base: totals.xp.total,
		caliber: totals.caliber,
		threatLevel: totals.threat.value,
		agents: totals.agents.map(({ actor, xp, reward }) => ({ id: actor.id, name: actor.name, xp: xp.total, [reward.key]: reward.total }))
	}]);
	await saveMission(emptyMission());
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
	const penalty = exposurePenalty(group, key, { honorExposure: campaign.honorExposure, preventing, money: campaign.money });
	if (!penalty) return;
	const field = standingKey(actor.system.allegiance);
	const loss = penalty[field];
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
