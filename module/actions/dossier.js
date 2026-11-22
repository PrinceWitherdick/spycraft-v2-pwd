import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { legacyContact } from "../rules/contacts.js";
import {
	ACTIVATION_LIMITS,
	SUBPLOT_KINDS,
	activationDice,
	climaxReached,
	discreditedCharged,
	legacySubplot,
	subplotDc,
	subplotThreatLevel
} from "../rules/subplots.js";
import { adjustGcDice, playerAgents } from "./action-dice.js";
import { inIntelPhase } from "./campaign.js";
import { confirm, rollSkillCheck } from "./check.js";
import { epochs } from "./feat-rules.js";
import { missionEpoch } from "./check-results.js";
import { cardState } from "../chat/check-card.js";
import { cardOutcome } from "../rules/check-card.js";
import { LIAISON_GOAL_BONUS, SUBPLOT_PACING, challengeRefusal } from "../rules/subplots.js";
import { SYSTEM_ID } from "../system-id.js";
import { actorsInPlay } from "./scene.js";
import { bringNemesis, chargeDiscredited, postActivationPrompts, rollSubplotSave, sendCollectors } from "./subplot-play.js";
import { currentThreatLevel } from "./threat-level.js";

/**
 * Subplots in play (p55–61) and moving the Dossier's old rows into items.
 * The GC activates Subplots at the start of each mission, in its Intel Phase,
 * gaining a die for each and one per level he raises its Threat Level; the
 * agent rolls its Challenges and saves from the Dossier; paying the mission
 * out marks completed Subplots paid and clears the activations. What each
 * kind does past that is in module/actions/subplot-play.js.
 */

/**
 * A Subplot's Threat Level this mission (p55–58).
 * @param {Item} item
 * @returns {number}
 */
export const itemThreatLevel = (item) => subplotThreatLevel({
	threatLevel: currentThreatLevel(), raise: item.system.raise, crossroads: item.system.crossroads, finale: item.system.finale
});

/**
 * @param {Actor} actor
 * @returns {{mine: number, team: number}} Subplots the GC chose to activate: the agent's and the team's.
 */
function activeCounts(actor) {
	const chosen = (agent) => agent.items.filter((item) => item.type === "subplot" && item.system.active
		&& !SUBPLOT_KINDS[item.system.kind]?.encounter).length;
	return { mine: chosen(actor), team: playerAgents().reduce((sum, agent) => sum + chosen(agent), 0) };
}

/**
 * Activate a Subplot for this mission, or take it back (p55). The GC gains
 * 1 die, and 1 per level raised; taking it back returns them. He chooses at
 * the start of the mission, in its Intel Phase, 1 per character and 3 per
 * mission; a Compulsion or Fear activates itself when its focus turns up, so
 * it doesn't count and may come at any time. Activating a Wanted, Nemesis or
 * Impending Doom Subplot posts what it brings the GC (p57, p60–61). GM only.
 * @param {Item} item
 * @returns {Promise<boolean>}
 */
export async function toggleSubplot(item) {
	if (!game.user.isGM || item.type !== "subplot") return false;
	const system = item.system;
	if (!system.open && !system.active) { warn("spycraft.subplot.closed"); return false; }
	// One an Amnesia hides can't come into play until it's revealed (p56; M139).
	if (system.hidden && !system.active) { warn("spycraft.subplot.amnesia.cantActivate", { name: item.name }); return false; }
	const dice = activationDice(system.raise);
	if (system.active) {
		await item.update({ "system.active": false, "system.missionsActive": Math.max(0, system.missionsActive - 1) });
		await adjustGcDice(-dice);
		return true;
	}
	if (!SUBPLOT_KINDS[system.kind]?.encounter) {
		if (!inIntelPhase()) { warn("spycraft.subplot.intelOnly"); return false; }
		const counts = activeCounts(item.parent);
		if (counts.mine >= ACTIVATION_LIMITS.character) { warn("spycraft.subplot.limitCharacter", { name: item.parent.name }); return false; }
		if (counts.team >= ACTIVATION_LIMITS.mission) { warn("spycraft.subplot.limitMission"); return false; }
	}
	await item.update({ "system.active": true, "system.missionsActive": system.missionsActive + 1 });
	await adjustGcDice(dice);
	await postNote(null, t("spycraft.subplot.activated", { name: item.name, agent: item.parent.name, dice }), { mode: "gm" });
	await postActivationPrompts(item);
	return true;
}

/**
 * Raise or lower an active Subplot's Threat Level (p55): the GC's dice
 * follow, 1 a level. He raises it before the mission begins, in its Intel
 * Phase; lowering it gives the dice back at any time. GM only.
 * @param {Item} item
 * @param {number} raise 0–2.
 */
export async function setSubplotRaise(item, raise) {
	if (!game.user.isGM || item.type !== "subplot") return;
	const before = item.system.raise;
	if (raise > before && !inIntelPhase()) { warn("spycraft.subplot.raiseIntelOnly"); return; }
	await item.update({ "system.raise": raise });
	const after = item.system.raise;
	if (item.system.active && after !== before) await adjustGcDice(after - before);
}

/**
 * What the Dossier's button does for a Subplot (p56–61), and so whether it
 * shows: a Challenge's check or a Compulsion's or Fear's Will save for its
 * owner while open; a Discredited Subplot's fall to charge while it's not;
 * and for the GC, the climax roll, a Debt's collectors or the nemesis while
 * active.
 * @param {Item} item
 * @param {boolean} [isGM=game.user.isGM]
 * @returns {""|"roll"|"climax"|"collectors"|"nemesis"|"discredited"}
 */
export function subplotButton(item, isGM = game.user.isGM) {
	const system = item.system;
	if (!system.open || system.hidden) return "";
	const progress = SUBPLOT_KINDS[system.kind]?.progress;
	if (progress === "challenges" || progress === "saves") return "roll";
	if (progress === "standing" && !discreditedCharged(system)) return "discredited";
	if (!isGM || !system.active) return "";
	if (progress === "climax") return "climax";
	if (progress === "debt") return "collectors";
	if (progress === "nemesis") return "nemesis";
	// A Romance's seduction plays a round each mission it's active (p60).
	if (progress === "conflict") return "romance";
	return "";
}

/** The flag on a paced Subplot holding its Challenge tries: [{mission, scene, card}] (p56, p59; M126). */
const ATTEMPTS_FLAG = "challengeAttempts";

/**
 * A paced Subplot's earlier Challenge tries, each with its card's outcome; a deleted card's try counts for nothing.
 * @param {Item} item
 * @returns {{mission: string, scene: string, success: boolean|null}[]}
 */
function challengeAttempts(item) {
	return (item.getFlag(SYSTEM_ID, ATTEMPTS_FLAG) ?? []).flatMap((entry) => {
		const state = cardState(game.messages.get(entry.card));
		return state ? [{ mission: entry.mission, scene: entry.scene, success: cardOutcome(state).success ?? null }] : [];
	});
}

/**
 * Do what the Subplot's button does (subplotButton): roll a Challenge's
 * check, a Will save against a Compulsion or Fear, or the GC's climax roll;
 * send a Debt's collectors; make the nemesis; charge a Discredited fall;
 * play a Romance's round this mission.
 * @param {Item} item
 * @returns {Promise<unknown>}
 */
export async function rollSubplot(item) {
	const actor = item.parent;
	const rules = SUBPLOT_KINDS[item.system.kind] ?? {};
	const threatLevel = itemThreatLevel(item);
	const dc = subplotDc(item.system.kind, threatLevel);
	switch (rules.progress) {
		case "challenges": {
			// Some Subplots pace their Challenges (p56, p59; M126).
			const refusal = challengeRefusal(item.system.kind, challengeAttempts(item), epochs());
			if (refusal) return warn(`spycraft.subplot.pacing.${refusal}`, { name: item.name });
			// Liaison's +4 when compared with a party whose goal was met this mission (p59).
			const goalMet = item.system.kind === "liaison" && await confirm(item.name, t("spycraft.subplot.pacing.liaisonGoal", { bonus: LIAISON_GOAL_BONUS }));
			// The card names the Subplot, whose count follows it (module/chat/task-card.js).
			const card = await rollSkillCheck(actor, rules.check.skill, {
				check: rules.check.check, attribute: rules.check.attribute, dc, complexTask: { subplot: item.uuid, kind: "challenge" },
				...(goalMet ? { parts: [{ modifiers: [{ label: "liaisonGoal", name: t("spycraft.subplot.pacing.liaisonGoalName"), value: LIAISON_GOAL_BONUS }] }] } : {})
			});
			if (card && SUBPLOT_PACING[item.system.kind]) {
				const { mission, scene } = epochs();
				await item.setFlag(SYSTEM_ID, ATTEMPTS_FLAG, [...(item.getFlag(SYSTEM_ID, ATTEMPTS_FLAG) ?? []).slice(-19), { mission, scene, card: card.id }]);
			}
			return card;
		}
		case "saves":
			return rollSubplotSave(item);
		case "standing":
			return chargeDiscredited(item);
		case "debt":
			return sendCollectors(item);
		case "nemesis":
			return bringNemesis(item);
		case "conflict": {
			const { playRomance } = await import("./conflict-scenes.js");
			return playRomance(item);
		}
		case "climax": {
			if (!game.user.isGM) return warn("spycraft.subplot.gmRolls");
			const roll = await new Roll("1d20").evaluate();
			const climax = climaxReached(roll.total, item.system.missionsActive);
			return postNote(null, t(climax ? "spycraft.subplot.climax" : "spycraft.subplot.noClimax", {
				name: item.name, roll: roll.total, most: 2 * item.system.missionsActive
			}), { mode: "gm", rolls: [roll] });
		}
		default:
			return null;
	}
}

/**
 * The item updates paying a mission out makes to an agent's Subplots (p55):
 * a completed one's XP is paid, and every activation ends with the mission.
 * @param {Actor} actor
 * @returns {object[]}
 */
export function subplotPayoutUpdates(actor) {
	return actor.items.filter((item) => item.type === "subplot").flatMap((item) => {
		const system = item.system;
		const update = {};
		if ((system.completed || system.failed) && !system.awarded) update["system.awarded"] = true;
		if (system.active || system.raise || system.finale) Object.assign(update, { "system.active": false, "system.raise": 0, "system.finale": false });
		// An Impending Doom's contagion saves at the mission's end, which may come after the payout (p57; M139).
		if (system.active && system.kind === "impendingDoom") update["system.doom.lastActive"] = missionEpoch();
		// A Compulsion's or Fear's immunity lasts the mission (p56–57).
		if (system.immune) update["system.immune"] = false;
		return foundry.utils.isEmpty(update) ? [] : [{ _id: item.id, ...update }];
	});
}

/**
 * Move Subplot and contact rows from before they were items into items, on
 * the active GM's client when the world loads. The rows are cleared once the
 * items exist, so nothing is lost if it fails halfway.
 */
export async function migrateDossiers() {
	if (game.user !== game.users.activeGM) return;
	for (const actor of actorsInPlay({ allScenes: true, type: "agent" })) {
		const { subplots = [], contacts = [] } = actor._source.system ?? {};
		if (!subplots.length && !contacts.length) continue;
		const named = (entry, type, index) => ({
			type,
			name: entry.name || t("spycraft.dossier.unnamed", { type: t(`TYPES.Item.${type}`), number: index + 1 }),
			system: entry.system
		});
		try {
			await actor.createEmbeddedDocuments("Item", [
				...subplots.map((row, index) => named(legacySubplot(row), "subplot", index)),
				...contacts.map((row, index) => named(legacyContact(row), "contact", index))
			]);
			await actor.update({ "system.subplots": [], "system.contacts": [] });
		} catch (error) {
			console.error(error);
		}
	}
}
