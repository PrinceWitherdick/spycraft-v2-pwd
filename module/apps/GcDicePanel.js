import {
	activeAgents,
	adjustAgentDice,
	adjustGcDice,
	awardDie,
	countsAsPlayerCharacter,
	gcDice,
	grantExemplaryDie,
	missionThreatLevel,
	playerAgents,
	rollActionDice,
	spendGcDice,
	startSession,
	startingDice
} from "../actions/action-dice.js";
import { chooseOption, confirm, formDialog } from "../actions/check.js";
import { terminalSituation } from "../actions/combat-actions.js";
import { endMission, newMission } from "../actions/gear.js";
import { lowerCaliber, raiseCaliber } from "../actions/field-picks.js";
import { endScene, targetedActor } from "../actions/scene.js";
import { dramaticScene, endDramaticScene, startDramaticScene } from "../actions/dramatic.js";
import { postNote } from "../chat/cards.js";
import { MANUAL_TYPES, dealDamage } from "../chat/damage-card.js";
import { fallSelected } from "../actions/falling.js";
import { moraleSelected } from "../actions/morale.js";
import { CALIBERS, MAX_CALIBER } from "../config.js";
import { byName, qualityName, t } from "../i18n.js";
import { DIE_STEPS, GC_DICE, GC_GAINS, threatLevelRange } from "../rules/action-dice.js";
import { inLastScene } from "../rules/mission.js";
import { caliberNumeral } from "../rules/wealth.js";
import { SETTINGS, getSetting } from "../settings.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { activeCampaign, activeQualityKeys, currentMission, inIntelPhase } from "../actions/campaign.js";
import { setIntelPhase } from "../actions/mission.js";
import { adjustThreatLevel } from "../actions/threat-adjust.js";
import { startComplexTask } from "../chat/task-card.js";
import { promptEvent } from "../actions/events.js";
import { placeDevice } from "../actions/security.js";
import { repairStructure } from "../actions/inventions.js";
import { rollEncounterDistance, showOdds } from "../actions/encounters.js";
import { rollSelectedPossessions } from "../actions/possessions.js";
import { TERMINAL } from "../rules/combat.js";
import { IntelPhaseApp } from "./IntelPhaseApp.js";
import { MissionLedger } from "./MissionLedger.js";
import { SingletonApp } from "./SingletonApp.js";
import { spycraftDialog } from "../dialogs.js";

/** @returns {{action: string, icon: string, label: string, hint: string}} A tool's button: its action, icon and keys. */
const tool = (action, icon, label, hint) => Object.freeze({ action, icon, label, hint });

/** The buttons that open a tool, under the mission and under the scene, in the order the panel draws them. */
const TOOLS = Object.freeze({
	mission: Object.freeze([
		tool("newMission", "fa-flag", "spycraft.dice.newMission", "spycraft.dice.newMissionHint"),
		tool("endMission", "fa-box-archive", "spycraft.dice.endMission", "spycraft.dice.endMissionHint"),
		tool("ledger", "fa-book-journal-whills", "spycraft.mission.ledger", "spycraft.mission.ledgerHint"),
		tool("intelPhase", "fa-satellite-dish", "spycraft.intelPhase.title", "spycraft.intelPhase.openHint")
	]),
	scene: Object.freeze([
		tool("endScene", "fa-clapperboard", "spycraft.combat.endScene", "spycraft.combat.endSceneHint"),
		tool("dealDamage", "fa-burst", "spycraft.damage.deal", "spycraft.damage.dealHint"),
		tool("fall", "fa-person-falling", "spycraft.fall.panel", "spycraft.fall.panelHint"),
		tool("morale", "fa-person-running", "spycraft.morale.panel", "spycraft.morale.panelHint"),
		tool("terminal", "fa-skull-crossbones", "spycraft.combat.terminalButton", "spycraft.combat.terminalButtonHint"),
		tool("complexTask", "fa-list-check", "spycraft.complex.start", "spycraft.complex.startHint"),
		tool("event", "fa-bolt-lightning", "spycraft.events.button", "spycraft.events.buttonHint"),
		tool("securityDevice", "fa-shield-halved", "spycraft.security.button", "spycraft.security.buttonHint"),
		tool("encounter", "fa-binoculars", "spycraft.encounter.button", "spycraft.encounter.buttonHint"),
		tool("odds", "fa-percent", "spycraft.odds.button", "spycraft.odds.buttonHint"),
		tool("possessions", "fa-wallet", "spycraft.possessions.button", "spycraft.possessions.buttonHint"),
		tool("repairStructure", "fa-trowel-bricks", "spycraft.invention.repairButton", "spycraft.invention.repairButtonHint")
	])
});

/**
 * The GC's action dice (p399–400) and the agents' pools, in one small window:
 * start a session, note hints and Caliber rises, award dice, and roll a GC die
 * of whatever size the use calls for.
 */
export class GcDicePanel extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-gc-dice`,
		classes: ["spycraft", "spycraft-gc-dice"],
		tag: "section",
		window: { title: "spycraft.dice.panelTitle", icon: "fa-solid fa-dice", resizable: true },
		position: { width: 380, height: "auto" },
		actions: {
			adjust: GcDicePanel.#onAdjust,
			hint: GcDicePanel.#onHint,
			raiseCaliber: GcDicePanel.#onRaiseCaliber,
			lowerCaliber: GcDicePanel.#onLowerCaliber,
			newMission: GcDicePanel.#onNewMission,
			endMission: GcDicePanel.#onEndMission,
			startSession: GcDicePanel.#onStartSession,
			award: GcDicePanel.#onAward,
			exemplary: GcDicePanel.#onExemplary,
			adjustAgent: GcDicePanel.#onAdjustAgent,
			rollDie: GcDicePanel.#onRollDie,
			endScene: GcDicePanel.#onEndScene,
			dealDamage: GcDicePanel.#onDealDamage,
			fall: () => fallSelected(),
			morale: () => moraleSelected(),
			ledger: () => MissionLedger.open(),
			intelPhase: () => IntelPhaseApp.open(),
			complexTask: () => startComplexTask(),
			event: () => promptEvent(),
			securityDevice: () => placeDevice(),
			encounter: () => rollEncounterDistance(),
			odds: () => showOdds(),
			possessions: () => rollSelectedPossessions(),
			repairStructure: () => repairStructure(),
			terminal: GcDicePanel.#onTerminal
		}
	};

	/** Standard NPCs lose their damage and scene-long injuries heal (p333–335). */
	static async #onEndScene() {
		await endScene();
	}

	/** Deal damage by hand: falls, fires, explosions and anything else without an attack (p335–342). */
	static async #onDealDamage() {
		const form = await formDialog("deal-damage", {
			typeOptions: MANUAL_TYPES.map((type) => ({ value: type, label: t(`spycraft.damageTypes.${type}`) })),
			againstOptions: [
				{ value: "ranged", label: t("spycraft.damage.againstRanged") },
				{ value: "melee", label: t("spycraft.damage.againstMelee") }
			]
		}, t("spycraft.damage.deal"), { label: t("spycraft.damage.deal"), icon: "fa-solid fa-burst", okIcon: "fa-solid fa-burst" });
		if (form) await dealDamage(form);
	}

	static PARTS = {
		main: { template: templatePath("apps/gc-dice.hbs") }
	};

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const caliber = getSetting(SETTINGS.missionCaliber);
		const agents = activeAgents();
		const threatLevel = missionThreatLevel(agents);
		// As startSession counts them: a personal lieutenant isn't one of the team's player characters (p206; M96).
		const teamLevels = agents.filter(countsAsPlayerCharacter).map((actor) => actor.system.careerLevel);
		const range = threatLevelRange(threatLevel.default);
		return Object.assign(context, {
			dice: gcDice(),
			caliber: caliberNumeral(caliber),
			canRaise: caliber < MAX_CALIBER,
			canLower: caliber > Math.min(...CALIBERS),
			threatLevel,
			// Blank at the team's default, so the field follows it as agents level.
			threatLevelShown: threatLevel.fixed || threatLevel.adjustment !== 0,
			threatLevelMin: range.min,
			threatLevelMax: range.max,
			dramatic: getSetting(SETTINGS.dramaticScene),
			intelPhase: inIntelPhase(),
			missionTools: TOOLS.mission,
			sceneTools: TOOLS.scene,
			// Black and white gives a die for an exemplary act (p408).
			exemplary: activeCampaign().natureBonus > 0,
			// The campaign qualities in play, the season's and the mission's (p407).
			campaign: activeQualityKeys().map(qualityName).sort((a, b) => a.localeCompare(b, game.i18n.lang)).join(", "),
			// Every agent a player owns, logged in or not, so the GC can award or correct an absent player's dice; the
			// session's refill and the Threat Level still count only those in play (p63, p425).
			agents: playerAgents().sort(byName).map((actor) => ({
				id: actor.id,
				name: actor.name,
				img: actor.img,
				value: actor.system.actionDice.value,
				start: `${startingDice(actor.system.actionDice, threatLevel.value, teamLevels)}d${actor.system.actionDice.die}`,
				awarded: actor.system.actionDice.awarded,
				offline: !agents.includes(actor)
			})),
			dieOptions: [
				...Object.entries(GC_DICE).map(([key, die]) => ({ value: die, label: t(`spycraft.dice.gcDie.${key}`, { die }) })),
				...DIE_STEPS.filter((die) => !Object.values(GC_DICE).includes(die)).map((die) => ({ value: die, label: `d${die}` }))
			]
		});
	}

	static async #onAdjust(_event, target) {
		await adjustGcDice(Number(target.dataset.change));
	}

	static async #onHint() {
		await adjustGcDice(GC_GAINS.hint);
	}

	/**
	 * Raise the mission Caliber by one, which earns the GC 2 dice (p400),
	 * gives each agent 1 Reserve pick and 3 Reserve Common Items (p223), and
	 * ends the scene with a gear swap (p224).
	 */
	static async #onRaiseCaliber() {
		// The Caliber may rise during any scene but the mission's last (p400). Which scene is the last is the GC's to
		// say: the ledger's count is a plan, so the GC is asked, not stopped.
		const ledger = currentMission();
		if (inLastScene({ scenes: ledger.scenes, fieldSince: ledger.fieldSince, sceneNow: getSetting(SETTINGS.sceneCount) ?? 1 })
			&& !await confirm(t("spycraft.dice.raiseCaliber"), t("spycraft.dice.lastSceneConfirm", { scenes: ledger.scenes }))) return;
		await raiseCaliber();
	}

	/** Lower the mission Caliber by one (p223): gear already chosen stays. */
	static async #onLowerCaliber() {
		await lowerCaliber();
	}

	/** Set the Caliber for a new mission (p429). */
	static async #onNewMission() {
		await newMission();
	}

	/** Return every agent's mission gear (p224). */
	static async #onEndMission() {
		await endMission();
	}

	/** Refill every logged-in player's agent and the GC's pool. An absent player's agent keeps its dice. */
	static async #onStartSession() {
		const agents = activeAgents();
		// Players choose their agents' names, so escape them before they go into the dialog's HTML.
		const names = agents.map((actor) => foundry.utils.escapeHTML(actor.name)).join(", ") || "—";
		const confirmed = await spycraftDialog.confirm({
			window: { title: t("spycraft.dice.startSession") },
			content: `<p>${t("spycraft.dice.startSessionConfirm", { names })}</p>`
		}, this);
		if (confirmed) await startSession(agents);
	}

	static async #onAward(_event, target) {
		const actor = game.actors.get(target.closest("[data-actor-id]")?.dataset.actorId);
		if (actor) await awardDie(actor);
	}

	/**
	 * A Terminal Situation (p352): the selected token's character is the opponent, the targeted one the victim.
	 */
	static async #onTerminal() {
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

	/** Black and white: an exemplary act in keeping with the agent's nature earns a die (p408). */
	static async #onExemplary(_event, target) {
		const actor = game.actors.get(target.closest("[data-actor-id]")?.dataset.actorId);
		if (actor) await grantExemplaryDie(actor);
	}

	static async #onAdjustAgent(_event, target) {
		const actor = game.actors.get(target.closest("[data-actor-id]")?.dataset.actorId);
		if (actor) await adjustAgentDice(actor, Number(target.dataset.change));
	}

	/**
	 * Spend a GC die of the chosen size and roll it for the GM (p399). It
	 * explodes on its maximum, and in a dramatic scene on a 1 too (p426).
	 */
	static async #onRollDie() {
		const die = Number(this.element.querySelector("[name=die]")?.value) || GC_DICE.standard;
		if (!(await spendGcDice(1))) return;
		// The scene as it counts this round, a Tactician's critical moment included (p84).
		const dramatic = dramaticScene();
		const roll = await rollActionDice({ count: 1, die, dramatic });
		const key = dramatic ? "spycraft.dice.gcRolledDramatic" : "spycraft.dice.gcRolled";
		await postNote(null, t(key, { die, total: roll.total }), { rolls: [roll], mode: "gm" });
	}

	/**
	 * Set the mission's Threat Level, within 2 of the team's default; blank goes back to the default (p425). It's
	 * stored as Table 7.5's step, shown first with what it changes (module/actions/threat-adjust.js); turned down,
	 * the field shows the level as it was.
	 */
	async #onThreatLevel(event) {
		const value = Math.trunc(Number(event.target.value));
		const team = missionThreatLevel(activeAgents()).default;
		const { min, max } = threatLevelRange(team);
		const adjustment = event.target.value === "" || !Number.isFinite(value) ? 0 : Math.clamp(value, min, max) - team;
		if (!(await adjustThreatLevel(adjustment))) this.render();
	}

	/** Make the current scene dramatic, scripted or for 4 dice, or standard again (p400, p426). */
	static async #onDramatic(event) {
		const box = event.target;
		if (!box.checked) return endDramaticScene();
		if (!(await startDramaticScene())) box.checked = false;
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		this.element.querySelector("[name=threatLevel]")?.addEventListener("change", (event) => this.#onThreatLevel(event));
		this.element.querySelector("[name=dramatic]")?.addEventListener("change", GcDicePanel.#onDramatic);
		this.element.querySelector("[name=intelPhase]")?.addEventListener("change", (event) => setIntelPhase(event.target.checked));
	}
}
