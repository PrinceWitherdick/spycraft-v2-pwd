import { postCard, postNote, renderCard } from "../chat/cards.js";
import { money, signed, t } from "../i18n.js";
import { adjustedThreatLevel } from "../rules/action-dice.js";
import { threatChange } from "../rules/threat-level.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { activeAgents, countsAsPlayerCharacter, missionThreatLevel, playerAgents } from "./action-dice.js";
import { activeCampaign } from "./campaign.js";
import { formatReward } from "./mission.js";
import { MISSION_START_ORDER, registerMissionStart } from "./mission-steps.js";
import { actorsInPlay } from "./scene.js";
import { spycraftDialog } from "../dialogs.js";

/**
 * The GC moves the mission's Threat Level from the team's default by up to 2 either way (p425). Each move is shown
 * first, every number it changes old beside new, and posted to the table once applied (Table 7.5's rewards, XP,
 * action dice, DCs and the NPCs built at it).
 */

/** Table 7.5's rows by adjustment, as language keys under spycraft.threat.steps. */
const STEP_KEYS = Object.freeze({ "-2": "down2", "-1": "down1", 0: "default", 1: "up1", 2: "up2" });

/**
 * A Table 7.5 step's name, "Increased by 1" and so on.
 * @param {number} adjustment
 * @param {"steps"|"short"} [form="steps"]
 * @returns {string}
 */
export const threatStepLabel = (adjustment, form = "steps") => t(`spycraft.threat.${form}.${STEP_KEYS[adjustment] ?? "default"}`);

/**
 * NPCs that follow the mission's Threat Level, in the world or on any scene: not those held at their own level or an
 * animal partner, which reads its holder's (p203).
 * @returns {number}
 */
const followingNpcs = () => actorsInPlay({ allScenes: true, type: "npc" })
	.filter((actor) => !actor.system.threatLevel && !(actor.system.category === "animal" && actor.system.partner)).length;

/**
 * A number before and after: just the one when it doesn't move.
 * @param {*} from
 * @param {*} to
 * @returns {{text: string, changed: boolean}}
 */
const pair = (from, to) => ({ text: from === to ? `${to}` : `${from} → ${to}`, changed: from !== to });

/**
 * Everything a move from one Threat Level to another changes, in words, for the dialog and the card.
 * @param {number} from
 * @param {number} to
 * @returns {object} The threat-card template's context.
 */
function threatChangeContext(from, to) {
	const team = missionThreatLevel(activeAgents());
	const change = threatChange({
		defaultLevel: team.default,
		from,
		to,
		agents: playerAgents().map((actor) => ({
			id: actor.id, name: actor.name, careerLevel: actor.system.careerLevel, allegiance: actor.system.allegiance
		})),
		// As a session's start counts them (startSession): a personal lieutenant isn't one of the team (p206).
		teamLevels: activeAgents().filter(countsAsPlayerCharacter).map((actor) => actor.system.careerLevel),
		money: activeCampaign().money
	});
	const { rewards, difficulty } = change;
	const rows = [
		["reputation", pair(signed(rewards.reputation.from), signed(rewards.reputation.to))],
		["netWorth", pair(signed(rewards.netWorth.from, money), signed(rewards.netWorth.to, money))],
		["accomplishment", pair(difficulty.accomplishment.from, difficulty.accomplishment.to)],
		["quickHack", pair(difficulty.quickHack.from, difficulty.quickHack.to)],
		["deviceLimit", pair(`×${difficulty.deviceLimit.from}`, `×${difficulty.deviceLimit.to}`)]
	].map(([key, value]) => ({ label: t(`spycraft.threat.rows.${key}`), ...value }));
	return {
		title: t("spycraft.threat.title", { from, to }),
		defaultLevel: change.defaultLevel,
		step: threatStepLabel(change.adjustment.to),
		npcLine: t("spycraft.threat.npcs", { count: followingNpcs(), level: to }),
		rows,
		agents: change.agents.map((agent) => ({
			name: agent.name,
			level: agent.careerLevel,
			xp: pair(`×${agent.xp.from}`, `×${agent.xp.to}`),
			dice: pair(signed(agent.dice.from), signed(agent.dice.to)),
			reward: pair(formatReward(agent.key, agent.reward.from), formatReward(agent.key, agent.reward.to))
		}))
	};
}

/**
 * Move the mission's Threat Level to the team's default plus `adjustment` (Table 7.5, p425): the GC sees what it
 * changes and applies it, and a card tells the table. A level fixed by a test or macro is cleared by it. GM only.
 * @param {number} adjustment −2 to +2.
 * @returns {Promise<boolean>} Whether it was applied.
 */
export async function adjustThreatLevel(adjustment) {
	if (!game.user.isGM) return false;
	const now = missionThreatLevel(activeAgents());
	const to = adjustedThreatLevel(now.default, adjustment);
	if (!now.fixed && to === now.value) return false;
	const context = threatChangeContext(now.value, to);
	const card = await renderCard("threat-card", context);
	const confirmed = await spycraftDialog.confirm({
		window: { title: t("spycraft.threat.confirmTitle"), icon: "fa-solid fa-gauge-high" },
		classes: ["spycraft-threat-dialog"],
		position: { width: 520 },
		content: `<p class="hint">${t("spycraft.threat.confirm", { from: now.value, to, step: context.step })}</p>${card}`,
		yes: { label: t("spycraft.threat.apply"), icon: "fa-solid fa-check" },
		rejectClose: false
	});
	if (!confirmed) return false;
	await Promise.all([
		setSetting(SETTINGS.threatAdjustment, to - now.default),
		now.fixed ? setSetting(SETTINGS.threatLevel, 0) : null
	]);
	await postCard(null, card);
	return true;
}

/**
 * The team's Threat Level is worked out at the start of each mission (p425), so the GC's step on the last one ends with
 * it. The GC is told, since that step moved NPCs, DCs and rewards.
 */
async function startMissionThreat() {
	if (!getSetting(SETTINGS.threatAdjustment)) return;
	await setSetting(SETTINGS.threatAdjustment, 0);
	await postNote(null, t("spycraft.threat.newMission", { level: missionThreatLevel(activeAgents()).default }), { mode: "gm" });
}

/** Called during init: New Mission ends the GC's Threat Level step. */
export function registerThreatAdjust() {
	registerMissionStart(startMissionThreat, { order: MISSION_START_ORDER.threat });
}
