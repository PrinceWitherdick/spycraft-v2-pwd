import { chooseOption, confirm, formDialog } from "../actions/check.js";
import { activeQualityKeys, currentMission } from "../actions/campaign.js";
import { terminalSituation } from "../actions/combat-actions.js";
import { endDramaticScene, startDramaticScene } from "../actions/dramatic.js";
import { rollEncounterDistance, showOdds } from "../actions/encounters.js";
import { promptEvent } from "../actions/events.js";
import { fallSelected } from "../actions/falling.js";
import { lowerCaliber, raiseCaliber } from "../actions/field-picks.js";
import { endMission, newMission } from "../actions/gear.js";
import { openHazardTool } from "../actions/hazards.js";
import { repairStructure } from "../actions/inventions.js";
import { moraleSelected } from "../actions/morale.js";
import { rollSelectedPossessions } from "../actions/possessions.js";
import { endScene, targetedActor } from "../actions/scene.js";
import { placeDevice } from "../actions/security.js";
import { askClearTutorial, currentRun, openTutorial, openTutorialGroup } from "../actions/tutorial.js";
import { GroupCheckApp } from "../apps/GroupCheckApp.js";
import { openGuide } from "../apps/guide-pages.js";
import { IntelPhaseApp } from "../apps/IntelPhaseApp.js";
import { MissionLedger } from "../apps/MissionLedger.js";
import { MANUAL_TYPES, dealDamage } from "../chat/damage-card.js";
import { startComplexTask } from "../chat/task-card.js";
import { postWelcome } from "../chat/welcome-card.js";
import { CALIBERS, MAX_CALIBER } from "../config.js";
import { compareText, qualityName, t } from "../i18n.js";
import { TERMINAL } from "../rules/combat.js";
import { inLastScene } from "../rules/mission.js";
import { caliberNumeral } from "../rules/wealth.js";
import { SETTINGS, getSetting } from "../settings.js";

/**
 * Game Control's Mission page (module/sheets/GmToolkitSheet.js, templates/actor/gm-toolkit/mission.hbs): the GC's tools
 * for the mission and for the scene, which were the Action Dice window's until M202.
 * - The mission: its Caliber raised or lowered (p223, p400), a new mission or its end (p224, p429), the ledger, the
 *   Intel Phase's window, where the phase is started and ended (p219), and the campaign qualities in play (p407).
 * - The scene: whether it's dramatic (p400, p426), its end, and the tools the GC reaches for during one.
 * - Learning the game: the tutorial played or gone on with, and cleared up once there's one (M214).
 * The Threat Level is the banner's (module/sheets/toolkit-threat.js), and the dice the Action dice page's
 * (module/sheets/toolkit-dice.js). Page numbers are PDF pages (printed page + 2).
 */

/** The page's context: the Caliber, the dramatic scene tick, the tools and the qualities in play. */
export function toolkitMissionContext() {
	const caliber = getSetting(SETTINGS.missionCaliber);
	return {
		caliber: caliberNumeral(caliber),
		canRaise: caliber < MAX_CALIBER,
		canLower: caliber > Math.min(...CALIBERS),
		dramatic: getSetting(SETTINGS.dramaticScene),
		missionTools: MISSION_TOOLS.mission,
		sceneTools: MISSION_TOOLS.scene,
		learnTools: [...(currentRun() ? LEARN_TOOLS.paused : LEARN_TOOLS.none), ...HELP_TOOLS],
		// The campaign qualities in play, the season's and the mission's (p407).
		campaign: activeQualityKeys().map(qualityName).sort(compareText).join(", ")
	};
}

/**
 * Raise the mission Caliber by one, which earns the GC 2 dice (p400), gives each agent 1 Reserve pick and 3 Reserve
 * Common Items (p223), and ends the scene with a gear swap (p224).
 */
async function onRaiseCaliber() {
	// The Caliber may rise during any scene but the mission's last (p400). Which scene is the last is the GC's to say: the
	// ledger's count is a plan, so the GC is asked, not stopped.
	const ledger = currentMission();
	if (inLastScene({ scenes: ledger.scenes, fieldSince: ledger.fieldSince, sceneNow: getSetting(SETTINGS.sceneCount) ?? 1 })
		&& !await confirm(t("spycraft.dice.raiseCaliber"), t("spycraft.dice.lastSceneConfirm", { scenes: ledger.scenes }))) return;
	await raiseCaliber();
}

/**
 * End the scene, once the GC says so: it can't be taken back, and the button stands among the scene's other tools.
 * The fight's wrap-up card ends it without asking (module/actions/wrap-up.js), where the press can only mean that.
 */
async function onEndScene() {
	if (await confirm(t("spycraft.combat.endScene"), t("spycraft.combat.endSceneConfirm"))) await endScene();
}

/** Deal damage by hand: falls, fires, explosions and anything else without an attack (p335–342). */
async function onDealDamage() {
	const form = await formDialog("deal-damage", {
		typeOptions: MANUAL_TYPES.map((type) => ({ value: type, label: t(`spycraft.damageTypes.${type}`) })),
		againstOptions: [
			{ value: "ranged", label: t("spycraft.damage.againstRanged") },
			{ value: "melee", label: t("spycraft.damage.againstMelee") }
		]
	}, t("spycraft.damage.deal"), { label: t("spycraft.damage.deal"), icon: "fa-solid fa-burst", okIcon: "fa-solid fa-burst" });
	if (form) await dealDamage(form);
}

/** A Terminal Situation (p352): the selected token's character is the opponent, the targeted one the victim. */
async function onTerminal() {
	const opponent = canvas.tokens?.controlled[0]?.actor ?? null;
	const victim = targetedActor();
	if (!opponent || !victim) return ui.notifications.warn(t("spycraft.combat.terminalPick"));
	const outcome = await chooseOption({
		title: t("spycraft.combat.terminalTitle", { name: victim.name }),
		options: TERMINAL.outcomes.map((value) => ({ value, label: t(`spycraft.combat.terminalOutcomes.${value}`) })),
		hint: t("spycraft.combat.terminalHint", { opponent: opponent.name })
	});
	if (outcome) await terminalSituation(opponent, victim, outcome);
}

/**
 * A tool's button: its data-action, icon and keys, and what pressing it does.
 * @param {string} action
 * @param {string} icon
 * @param {string} label
 * @param {string} hint
 * @param {() => unknown} run
 * @returns {{action: string, icon: string, label: string, hint: string, run: () => unknown}}
 */
const tool = (action, icon, label, hint, run) => Object.freeze({ action, icon, label, hint, run });

/** The buttons that open a tool, under the mission and under the scene, in the order the page draws them. */
const MISSION_TOOLS = Object.freeze({
	mission: Object.freeze([
		// Set the Caliber for a new mission (p429).
		tool("newMission", "fa-flag", "spycraft.dice.newMission", "spycraft.dice.newMissionHint", () => newMission()),
		// Return every agent's mission gear (p224).
		tool("endMission", "fa-box-archive", "spycraft.dice.endMission", "spycraft.dice.endMissionHint", () => endMission()),
		tool("ledger", "fa-book-journal-whills", "spycraft.mission.ledger", "spycraft.mission.ledgerHint", () => MissionLedger.open()),
		// The Intel Phase window: briefings, the mission bundle and the team's gear (M127), and the phase's start and end.
		tool("openIntelPhase", "fa-satellite-dish", "spycraft.intelPhase.title", "spycraft.intelPhase.openHint", () => IntelPhaseApp.open())
	]),
	scene: Object.freeze([
		// Standard NPCs lose their damage and scene-long injuries heal (p333–335).
		tool("endScene", "fa-clapperboard", "spycraft.combat.endScene", "spycraft.combat.endSceneHint", onEndScene),
		tool("dealDamage", "fa-burst", "spycraft.damage.deal", "spycraft.damage.dealHint", onDealDamage),
		tool("fall", "fa-person-falling", "spycraft.fall.panel", "spycraft.fall.panelHint", () => fallSelected()),
		tool("morale", "fa-person-running", "spycraft.morale.panel", "spycraft.morale.panelHint", () => moraleSelected()),
		tool("terminal", "fa-skull-crossbones", "spycraft.combat.terminalButton", "spycraft.combat.terminalButtonHint", onTerminal),
		tool("complexTask", "fa-list-check", "spycraft.complex.start", "spycraft.complex.startHint", () => startComplexTask()),
		tool("groupCheck", "fa-people-group", "spycraft.group.appTitle", "spycraft.group.openHint", () => GroupCheckApp.open()),
		tool("hazards", "fa-fire-flame-curved", "spycraft.area.toolButton", "spycraft.area.toolHint", () => openHazardTool()),
		tool("event", "fa-bolt-lightning", "spycraft.events.button", "spycraft.events.buttonHint", () => promptEvent()),
		tool("securityDevice", "fa-shield-halved", "spycraft.security.button", "spycraft.security.buttonHint", () => placeDevice()),
		tool("encounter", "fa-binoculars", "spycraft.encounter.button", "spycraft.encounter.buttonHint", () => rollEncounterDistance()),
		tool("odds", "fa-percent", "spycraft.odds.button", "spycraft.odds.buttonHint", () => showOdds()),
		tool("possessions", "fa-wallet", "spycraft.possessions.button", "spycraft.possessions.buttonHint", () => rollSelectedPossessions()),
		tool("repairStructure", "fa-trowel-bricks", "spycraft.invention.repairButton", "spycraft.invention.repairButtonHint", () => repairStructure())
	])
});

/** Under the tutorial's: the guide, and the welcome card once more, for a GC who deleted it (M217). */
const HELP_TOOLS = Object.freeze([
	tool("openGuide", "fa-book-open", "spycraft.welcome.guide", "spycraft.guide.gcHint", () => openGuide("start")),
	tool("postWelcome", "fa-user-secret", "spycraft.guide.welcome", "spycraft.guide.welcomeHint", () => postWelcome())
]);

/** The tutorial's buttons: to play it alone or with the players here, or while there's a run, to go on with it and to clear it up. */
const LEARN_TOOLS = Object.freeze({
	none: Object.freeze([
		tool("openTutorial", "fa-graduation-cap", "spycraft.tutorial.buttons.play", "spycraft.tutorial.buttons.playHint", () => openTutorial()),
		tool("openTutorialGroup", "fa-people-group", "spycraft.tutorial.buttons.playGroup", "spycraft.tutorial.buttons.playGroupHint", () => openTutorialGroup())
	]),
	paused: Object.freeze([
		tool("openTutorial", "fa-play", "spycraft.tutorial.buttons.resume", "spycraft.tutorial.buttons.resumeHint", () => openTutorial()),
		tool("clearTutorial", "fa-broom", "spycraft.tutorial.buttons.clear", "spycraft.tutorial.buttons.clearHint", () => askClearTutorial())
	])
});

/** The page's buttons, by their data-action, for the sheet's actions: the Caliber's, and each tool's. */
export const MISSION_ACTIONS = Object.freeze({
	raiseCaliber: onRaiseCaliber,
	// Gear already chosen stays (p223).
	lowerCaliber: () => lowerCaliber(),
	...Object.fromEntries([...Object.values(MISSION_TOOLS), ...Object.values(LEARN_TOOLS), HELP_TOOLS].flat().map(({ action, run }) => [action, run]))
});

/**
 * The Mission page's dramatic scene tick changed (data-mission-toggle): the scene made dramatic, scripted or for 4 dice,
 * or standard again (p400, p426). A dramatic scene turned down leaves the tick clear.
 * @param {HTMLInputElement} box
 * @returns {Promise<void>}
 */
export async function onMissionToggle(box) {
	if (!box.checked) return endDramaticScene();
	if (!(await startDramaticScene())) box.checked = false;
}
