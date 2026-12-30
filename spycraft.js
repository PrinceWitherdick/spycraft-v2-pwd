import { registerAmmo } from "./module/actions/ammo.js";
import { registerAnimations } from "./module/actions/animations.js";
import { registerEffects } from "./module/actions/effects.js";
import { registerAttackMarks } from "./module/actions/attack-marks.js";
import { registerTableEffects } from "./module/actions/table-effects.js";
import { registerAreas } from "./module/actions/area.js";
import { registerEffectRegistry } from "./module/actions/effect-registry.js";
import { registerEffectExpiry } from "./module/actions/effect-expiry.js";
import { registerAttacks, rollAttack } from "./module/actions/attack.js";
import { activeCampaign, registerCampaign } from "./module/actions/campaign.js";
import { registerCampaignPlay } from "./module/actions/campaign-play.js";
import { awardMission, chargeExposure, registerMission } from "./module/actions/mission.js";
import { registerMissionGear } from "./module/actions/gear.js";
import { registerDisposition, setDisposition } from "./module/actions/disposition.js";
import { promptEvent, registerEvents } from "./module/actions/events.js";
import { registerWind } from "./module/actions/wind.js";
import { registerSubplotPlay } from "./module/actions/subplot-play.js";
import { registerImpendingDoom } from "./module/actions/impending-doom.js";
import { registerExposureFlags } from "./module/actions/exposure-flags.js";
import { placeDevice, registerSecurity } from "./module/actions/security.js";
import { registerBatteries } from "./module/actions/battery.js";
import { registerModular } from "./module/actions/modular.js";
import { registerElectronics } from "./module/actions/electronics.js";
import { registerCoreCommands } from "./module/actions/core-commands.js";
import { registerSealed } from "./module/actions/sealed.js";
import { registerNeeds } from "./module/actions/needs.js";
import { registerRecovery } from "./module/actions/recovery.js";
import { registerEnvironment } from "./module/actions/environment.js";
import { registerRepair } from "./module/actions/repair.js";
import { registerResources } from "./module/actions/resources.js";
import { registerResourcePicks } from "./module/actions/resource-picks.js";
import { registerCovertGear } from "./module/actions/covert-gear.js";
import { registerWeaponContagions } from "./module/actions/weapon-contagions.js";
import { registerFieldGear } from "./module/actions/field-gear.js";
import { registerGearArrivals } from "./module/actions/gear-arrivals.js";
import { registerPickItems } from "./module/actions/pick-items.js";
import { registerGearFeats } from "./module/actions/gear-feats.js";
import { registerGadgets } from "./module/actions/gadgets.js";
import { registerCompanions } from "./module/actions/companions.js";
import { registerFriends } from "./module/actions/friends.js";
import { registerSweeps } from "./module/actions/sweeps.js";
import { registerCoverFeats } from "./module/actions/cover-feats.js";
import { registerHolds } from "./module/actions/holds.js";
import { registerBackChannels } from "./module/actions/back-channels.js";
import { registerSumUp } from "./module/actions/sum-up.js";
import { registerOwnGear } from "./module/actions/own-gear.js";
import { registerGunFu } from "./module/actions/gun-fu.js";
import { registerWorkbench } from "./module/actions/workbench.js";
import { registerTestSubject } from "./module/actions/test-subject.js";
import { registerTeamwork } from "./module/actions/teamwork.js";
import { registerClassDice } from "./module/actions/class-dice.js";
import { registerChance } from "./module/actions/chance.js";
import { registerSickBay } from "./module/actions/sick-bay.js";
import { registerPartners } from "./module/actions/partners.js";
import { registerWheels } from "./module/actions/wheels.js";
import { registerSizingUp } from "./module/actions/sizing-up.js";
import { registerClassOptions } from "./module/actions/class-options.js";
import { registerClassPlay } from "./module/actions/class-play.js";
import { registerStanceMoves } from "./module/actions/stance-moves.js";
import { registerHitTriggers } from "./module/actions/hit-triggers.js";
import { registerStyleMoves } from "./module/actions/style-moves.js";
import { registerBlackCat } from "./module/actions/black-cat.js";
import { registerRerolls } from "./module/actions/rerolls.js";
import { registerDcTables } from "./module/actions/dc-tables.js";
import { registerCheckTags } from "./module/actions/check-tags.js";
import { registerCheckSideRules } from "./module/actions/check-side-rules.js";
import { registerCheckAssist } from "./module/actions/check-assist.js";
import { registerStanding } from "./module/actions/standing.js";
import { registerBodyOutcomes } from "./module/actions/body-outcomes.js";
import { registerAmbush } from "./module/actions/ambush.js";
import { registerCheckDcs } from "./module/actions/check-dcs.js";
import { registerDetection } from "./module/actions/detection.js";
import { registerInventions } from "./module/actions/inventions.js";
import { registerBuilding } from "./module/actions/building.js";
import { registerCodes } from "./module/actions/codes.js";
import { registerRedHerrings } from "./module/actions/red-herrings.js";
import { registerJinx } from "./module/actions/jinx.js";
import { registerSceneryStash } from "./module/actions/scenery-stash.js";
import { registerClassExtras } from "./module/actions/class-extras.js";
import { registerAskedAbilities } from "./module/actions/gc-asked-abilities.js";
import { registerCash } from "./module/actions/cash.js";
import { registerFieldPicks } from "./module/actions/field-picks.js";
import { registerRequestDice } from "./module/actions/request-dice.js";
import { registerFalsify } from "./module/actions/falsify.js";
import { registerForaging } from "./module/actions/foraging.js";
import { setInventedContagions } from "./module/rules/contagions.js";
import { expandOrganization, grantGoalDice, registerOrganizations, spinOffSubsidiary } from "./module/actions/organization.js";
import { CampaignQualitiesApp } from "./module/apps/CampaignQualitiesApp.js";
import { CatalogBrowser } from "./module/apps/CatalogBrowser.js";
import { headerButton } from "./module/apps/header-button.js";
import { registerImagePreview } from "./module/apps/image-preview.js";
import { registerComboFields } from "./module/apps/combo-field.js";
import { registerDropPanels } from "./module/apps/drop-panel.js";
import { registerHintReach, registerNoCloseHint } from "./module/apps/hint-reach.js";
import { registerRuleEnds } from "./module/apps/rule-ends.js";
import { registerBookArtButtons } from "./module/importer/book-art.js";
import { MissionLedger } from "./module/apps/MissionLedger.js";
import { GM_TOOLKIT_TYPE, openGmToolkit, registerGmToolkitHooks } from "./module/actions/gm-toolkit.js";
import { ensureRequestHotbar, ensureRequestMacro, ensureToolkitHotbar, ensureToolkitMacro } from "./module/actions/toolkit-macro.js";
import { BookImportApp } from "./module/importer/BookImportApp.js";
import { BookReader, followRulebook, openRulebook, reopenableReader } from "./module/rulebook/BookReader.js";
import { RulebookSetup } from "./module/rulebook/RulebookSetup.js";
import { importBookText, registerBookText } from "./module/importer/book-text.js";
import { ensureImportHotbar, ensureImportMacro } from "./module/importer/macro.js";
import * as campaignRules from "./module/rules/campaign-qualities.js";
import * as dispositionRules from "./module/rules/disposition.js";
import * as missionRules from "./module/rules/mission.js";
import * as organizationRules from "./module/rules/organizations.js";
import { rollKnowledgeCheck, rollSkillCheck } from "./module/actions/check.js";
import { registerStatusEffects } from "./module/actions/conditions.js";
import { registerConflicts, startConflict } from "./module/actions/conflict.js";
import { registerConflictScenes } from "./module/actions/conflict-scenes.js";
import { registerConflictEndings } from "./module/actions/conflict-endings.js";
import { registerIntel } from "./module/actions/intel.js";
import { applyDamage, registerDamage } from "./module/actions/damage.js";
import { registerHazards } from "./module/actions/hazards.js";
import { registerInitiative } from "./module/actions/initiative.js";
import { registerCombatActions } from "./module/actions/combat-actions.js";
import { registerConditionPlay } from "./module/actions/condition-play.js";
import { registerCheapShot } from "./module/actions/cheap-shot.js";
import { registerFooting } from "./module/actions/footing.js";
import { registerFreezeUp } from "./module/actions/freeze-up.js";
import { registerBullRush } from "./module/actions/bull-rush.js";
import { registerStash } from "./module/actions/stash.js";
import { registerFallCatch } from "./module/actions/fall-catch.js";
import { registerDirected } from "./module/actions/directed.js";
import { registerAppraise } from "./module/actions/appraise.js";
import { registerBoostEnds } from "./module/actions/attribute-damage.js";
import { registerDrain } from "./module/actions/drain.js";
import { registerKnowledge } from "./module/actions/knowledge.js";
import { registerCheckResults } from "./module/actions/check-results.js";
import { registerMedicine } from "./module/actions/medicine.js";
import { registerBodyChecks } from "./module/actions/body-checks.js";
import { registerCheckFields } from "./module/actions/check-fields.js";
import { registerFalling } from "./module/actions/falling.js";
import { registerVehicles } from "./module/actions/vehicles.js";
import { registerVehicleUpgrades } from "./module/actions/vehicle-upgrades.js";
import { registerConcentration } from "./module/actions/concentration.js";
import { registerBleedRelapse } from "./module/actions/bleed-relapse.js";
import { registerSocial } from "./module/actions/social.js";
import { registerTalk } from "./module/actions/talk.js";
import { registerMorale } from "./module/actions/morale.js";
import { importStatBlock } from "./module/actions/npc.js";
import { registerNpcPlay } from "./module/actions/npc-play.js";
import { registerDramatic } from "./module/actions/dramatic.js";
import { rollSave } from "./module/actions/save.js";
import { rederiveActors } from "./module/actions/scene.js";
import { registerThreatAdjust } from "./module/actions/threat-adjust.js";
import { registerThreatLevel } from "./module/actions/threat-level.js";
import { registerCombatWindow } from "./module/apps/combat-window.js";
import { SpycraftCombatTracker, registerCombatTracker } from "./module/apps/CombatTracker.js";
import { ConflictTracker, registerConflictTracker } from "./module/apps/ConflictTracker.js";
import { IntelApp, registerIntelApp } from "./module/apps/IntelApp.js";
import { IntelPhaseApp, registerIntelPhaseApp } from "./module/apps/IntelPhaseApp.js";
import { registerIntelPhase } from "./module/actions/intel-phase.js";
import { BRIEFING_TYPE, openBriefing, registerBriefings, transmitBriefing } from "./module/actions/briefing.js";
import { openLocationEditor, openLocator, registerLocator, setMissionLocation, showLocation } from "./module/actions/locator.js";
import { BriefingPageModel } from "./module/data-models/briefing.js";
import { BriefingPageSheet } from "./module/sheets/BriefingPageSheet.js";
import { registerPackEntries } from "./module/apps/pack-entries.js";
import { registerFluidInitiativeApp } from "./module/apps/FluidInitiativeApp.js";
import { AgentBuilder, registerAgentBuilder } from "./module/apps/AgentBuilder.js";
import { GearPicksApp } from "./module/apps/GearPicksApp.js";
import { registerBuilderLaunch } from "./module/apps/builder-launch.js";
import { registerFinish } from "./module/apps/agent-builder/finish.js";
import { registerBuildNotice } from "./module/actions/build-notice.js";
import { registerNewAgentMacro } from "./module/apps/new-agent-macro.js";
import { GroupCheckApp } from "./module/apps/GroupCheckApp.js";
import { RollRequestApp } from "./module/apps/RollRequestApp.js";
import { registerCheckCard } from "./module/chat/check-card.js";
import { registerDamageCard } from "./module/chat/damage-card.js";
import { registerHitUndo } from "./module/actions/hit-undo.js";
import { registerGuideButtons } from "./module/apps/guide-pages.js";
import { registerSearchSelects } from "./module/apps/search-select.js";
import { registerHitFolds } from "./module/chat/hit-folds.js";
import { registerWaiting } from "./module/chat/waiting.js";
import { registerRetarget } from "./module/actions/retarget.js";
import { registerGroupCard } from "./module/chat/group-card.js";
import { registerTaskCard, startComplexTask } from "./module/chat/task-card.js";
import { clearTutorial, openTutorial, openTutorialGroup, registerTutorial } from "./module/actions/tutorial.js";
import { postWelcome, registerWelcomeCard } from "./module/chat/welcome-card.js";
import { registerSessionCard } from "./module/chat/session-card.js";
import { registerFeatRules, syncRules } from "./module/actions/feat-rules.js";
import { registerCheckFeats } from "./module/actions/check-feats.js";
import { registerOriginRules } from "./module/actions/origin-rules.js";
import { registerLentFeats } from "./module/actions/lent-feats.js";
import { registerSkillBank } from "./module/actions/skill-bank.js";
import { registerEndurance } from "./module/actions/endurance.js";
import { registerStrikes } from "./module/actions/strikes.js";
import { registerFightTiming } from "./module/actions/fight-timing.js";
import { registerHiding } from "./module/actions/hiding.js";
import { registerKeptResults } from "./module/actions/kept-results.js";
import { registerSureSuccess } from "./module/actions/sure-success.js";
import { registerGuarding } from "./module/actions/guarding.js";
import { registerWeaponQuirks } from "./module/actions/weapon-quirks.js";
import { registerShieldBash } from "./module/actions/shield-bash.js";
import { registerSurveillance } from "./module/actions/surveillance.js";
import { registerCloseCombat } from "./module/actions/close-combat.js";
import { registerWorkshop } from "./module/actions/workshop.js";
import { registerBonusDice } from "./module/actions/bonus-dice.js";
import { registerIdentities } from "./module/actions/identities.js";
import { registerManeuvers } from "./module/actions/maneuvers.js";
import { loadClassAbilities } from "./module/actions/class-abilities.js";
import { registerMapReading } from "./module/actions/map-reading.js";
import { registerTargeting } from "./module/actions/targeting.js";
import { registerMoveRuler } from "./module/actions/move-ruler.js";
import { combatAction, openTurnPanel, quickAttack, registerTurn } from "./module/actions/turn.js";
import { attackWithGroup, registerCrowd } from "./module/actions/crowd.js";
import { registerDials } from "./module/actions/dials.js";
import { registerWrapUp } from "./module/actions/wrap-up.js";
import { registerConditionHud } from "./module/actions/condition-tips.js";
import { registerVehicleCrew } from "./module/actions/vehicle-crew.js";
import { registerVehicleFeats } from "./module/actions/vehicle-feats.js";
import { registerRequestCard } from "./module/chat/request-card.js";
import { registerDice } from "./module/dice.js";
import { defaultTokenRotation, registerActor } from "./module/documents/actor.js";
import { registerCombat } from "./module/documents/combat.js";
import { registerItem } from "./module/documents/item.js";
import * as actionDiceRules from "./module/rules/action-dice.js";
import { deriveAgent } from "./module/rules/agent.js";
import * as checkRules from "./module/rules/checks.js";
import { CHECKS } from "./module/rules/checks-table.js";
import * as combatRules from "./module/rules/combat.js";
import * as conditionRules from "./module/rules/conditions.js";
import { STRATEGIES } from "./module/rules/conflict-strategies.js";
import * as conflictRules from "./module/rules/conflicts.js";
import * as coreTables from "./module/rules/core-tables.js";
import * as damageRules from "./module/rules/damage.js";
import * as initiativeRules from "./module/rules/initiative.js";
import { deriveNpc, npcXp } from "./module/rules/npc.js";
import * as npcTables from "./module/rules/npc-tables.js";
import { parseStatBlock } from "./module/rules/stat-block.js";
import { BOOK_TEXT_HOOK, MISSION_HOOK, SETTINGS, getSetting, registerSettings } from "./module/settings.js";
import { ClassicAgentSheet } from "./module/sheets/ClassicAgentSheet.js";
import { ClassicNpcSheet } from "./module/sheets/ClassicNpcSheet.js";
import { ClassicOrganizationSheet } from "./module/sheets/ClassicOrganizationSheet.js";
import { ClassicVehicleSheet } from "./module/sheets/ClassicVehicleSheet.js";
import { ModernAgentSheet } from "./module/sheets/ModernAgentSheet.js";
import { registerActorPartials } from "./module/sheets/actor-sheets.js";
import { applyAgentSheetStyle, registerAgentSheetSetting } from "./module/sheets/agent-sheet-style.js";
import { registerAgentFileThemeSetting } from "./module/sheets/agent-file-theme.js";
import { GmToolkitSheet } from "./module/sheets/GmToolkitSheet.js";
import { ModernNpcSheet } from "./module/sheets/ModernNpcSheet.js";
import { OrganizationSheet } from "./module/sheets/OrganizationSheet.js";
import { registerRestorableWindow, registerSheetRestore, restoreOpenSheets } from "./module/sheets/restore-open-sheets.js";
import { registerSettingsTabHooks } from "./module/sheets/settings-tab.js";
import { registerWindowOwners } from "./module/apps/window-owner.js";
import { offerCampaignSetup, registerCampaignSetupSetting } from "./module/actions/campaign-setup.js";
import { CampaignPageMenu } from "./module/apps/campaign-page-menu.js";
import { VehicleSheet } from "./module/sheets/VehicleSheet.js";
import { AgentModel } from "./module/data-models/agent.js";
import { GmToolkitModel } from "./module/data-models/gm-toolkit.js";
import { HEALTH_TRACKS } from "./module/data-models/fields.js";
import { CombatantModel } from "./module/data-models/combatant.js";
import { ClassModel, FeatModel, OriginModel } from "./module/data-models/items.js";
import { ContactModel, SubplotModel } from "./module/data-models/dossier.js";
import { StrategyModel } from "./module/data-models/strategy.js";
import { callContact, registerContacts } from "./module/actions/contacts.js";
import { migrateDossiers } from "./module/actions/dossier.js";
import { linkAgentTokens, sightAgentTokens } from "./module/actions/link-agents.js";
import {
	AmmunitionModel,
	ArmorModel,
	GearModel,
	KitModel,
	MechanismModel,
	UpgradeModel,
	VehicleItemModel,
	WeaponModel
} from "./module/data-models/gear.js";
import { NpcModel } from "./module/data-models/npc.js";
import { OrganizationModel } from "./module/data-models/organization.js";
import { VehicleModel } from "./module/data-models/vehicle.js";
import { SpycraftItemSheet } from "./module/sheets/SpycraftItemSheet.js";
import { registerLocalizeHelper, t } from "./module/i18n.js";
import { SYSTEM_ID } from "./module/system-id.js";
import { registerTestMacros } from "./module/test-macros.js";
import { registerQueryAskers } from "./module/queries.js";

const ACTOR_MODELS = {
	agent: AgentModel,
	npc: NpcModel,
	vehicle: VehicleModel,
	organization: OrganizationModel,
	[GM_TOOLKIT_TYPE]: GmToolkitModel
};

const ITEM_MODELS = {
	class: ClassModel,
	talent: OriginModel,
	specialty: OriginModel,
	feat: FeatModel,
	weapon: WeaponModel,
	armor: ArmorModel,
	gear: GearModel,
	kit: KitModel,
	mechanism: MechanismModel,
	upgrade: UpgradeModel,
	ammunition: AmmunitionModel,
	vehicle: VehicleItemModel,
	// The Dossier's Subplots and contacts (module/data-models/dossier.js).
	subplot: SubplotModel,
	contact: ContactModel,
	// The Dramatic Conflict Strategy cards (module/data-models/strategy.js).
	strategy: StrategyModel
};

Hooks.once("init", () => {
	Object.assign(CONFIG.Actor.dataModels, ACTOR_MODELS);
	// New agents start with the spy portrait (module/documents/actor.js).
	registerActor();
	Object.assign(CONFIG.Item.dataModels, ITEM_MODELS);
	// Core's Create Item and delete dialogs in the system's look (module/documents/item.js).
	registerItem();
	// Hover a picture in a Spycraft window to see it larger (module/apps/image-preview.js).
	registerImagePreview();
	// Plurals settled in templates as in code (module/i18n.js; F-076).
	registerLocalizeHelper();
	// A hover hint shows over its title's words, not a row's or a cell's empty width (module/apps/hint-reach.js).
	registerHintReach();
	// No "Close Window" hint on a window's × (module/apps/hint-reach.js).
	registerNoCloseHint();
	// No rule under the last row of a column, over the next heading (module/apps/rule-ends.js).
	registerRuleEnds();
	// A text field with a list to pick from or type past (module/apps/combo-field.js).
	registerComboFields();
	registerDropPanels();
	// Every diagram button shows the book's picture, or its page (module/importer/book-art.js).
	registerBookArtButtons();
	// A combatant's fluid Initiative for the round (module/data-models/combatant.js).
	CONFIG.Combatant.dataModels.base = CombatantModel;
	// Intel Phase briefings, written as journal pages and played out for the players (M128, module/actions/briefing.js).
	CONFIG.JournalEntryPage.dataModels[BRIEFING_TYPE] = BriefingPageModel;
	CONFIG.JournalEntryPage.typeIcons[BRIEFING_TYPE] = "fa-solid fa-satellite-dish";
	CONFIG.Combat.initiative = { formula: "1d20", decimals: 0 };
	// A round is 6 seconds (p367; 10 to a minute). Core's is 0, which ended every rounds effect outside a fight at the
	// clock's first step on v14 and never on v13 (F-292, F-323); core also moves the clock a round's time each round.
	CONFIG.time.roundTime = conflictRules.ROUND_SECONDS;
	CONFIG.ui.combat = SpycraftCombatTracker;

	// Vitality and wound values are derived, so the schema alone doesn't show them as bars.
	CONFIG.Actor.trackableAttributes = {
		agent: { bar: ["vitality", "wounds"], value: ["stress", "subdual"] },
		// An NPC's health is a derived bar too (M154): a standard one's from its scene damage.
		npc: { bar: ["vitality", "wounds", "health"], value: ["sceneDamage", "stress", "subdual"] },
		vehicle: { bar: [], value: ["failedSaves"] },
		organization: { bar: [], value: [] },
		[GM_TOOLKIT_TYPE]: { bar: [], value: [] }
	};

	const { DocumentSheetConfig } = foundry.applications.apps;
	// Agents open the agent file (M207); Configure Sheet and the agentSheet setting offer the Classic sheet, the book's
	// record sheet (module/sheets/agent-sheet-style.js).
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, ClassicAgentSheet, {
		types: ["agent"],
		label: "spycraft.agent.sheets.classic"
	});
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, ModernAgentSheet, {
		types: ["agent"],
		makeDefault: true,
		label: "spycraft.agent.sheets.modern"
	});
	// NPCs and animals open the NPC file (M203–M207); Configure Sheet offers the Classic sheet, the book's NPC/Animal Record
	// Sheet (p495). NpcSheet is the two sheets' shared base, registered as neither. Vehicles open theirs, after the record
	// sheet's Vehicle box (p502), and Configure Sheet offers Modern.
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, ClassicNpcSheet, { types: ["npc"], label: "spycraft.agent.sheets.classic" });
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, ModernNpcSheet, { types: ["npc"], makeDefault: true, label: "spycraft.agent.sheets.modern" });
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, ClassicVehicleSheet, { types: ["vehicle"], makeDefault: true, label: "spycraft.agent.sheets.classic" });
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, VehicleSheet, { types: ["vehicle"], label: "spycraft.agent.sheets.modern" });
	// Organizations open the Classic sheet, the book's Organization Record Worksheet (p496); Configure Sheet offers Modern.
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, ClassicOrganizationSheet, {
		types: ["organization"],
		makeDefault: true,
		label: "spycraft.agent.sheets.classic"
	});
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, OrganizationSheet, { types: ["organization"], label: "spycraft.agent.sheets.modern" });
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, GmToolkitSheet, {
		types: [GM_TOOLKIT_TYPE],
		makeDefault: true,
		label: "spycraft.gmToolkit.name"
	});
	DocumentSheetConfig.registerSheet(Item, SYSTEM_ID, SpycraftItemSheet, {
		types: Object.keys(ITEM_MODELS),
		makeDefault: true
	});
	DocumentSheetConfig.registerSheet(foundry.documents.JournalEntryPage, SYSTEM_ID, BriefingPageSheet, {
		types: [BRIEFING_TYPE],
		makeDefault: true,
		label: "TYPES.JournalEntryPage.briefing"
	});

	registerSettings();
	// Which agent sheet this browser opens (module/sheets/agent-sheet-style.js).
	registerAgentSheetSetting();
	// The Modern sheet's look in this browser, paper or terminal (module/sheets/agent-file-theme.js).
	registerAgentFileThemeSetting();
	registerDice();
	registerStatusEffects();
	// After the conditions, whose token class the crowd's wraps (M154).
	registerCrowd();
	// The fight's dials and its wrap-up card (M156).
	registerDials();
	registerWrapUp();
	registerCombat();
	registerCheckCard();
	registerGroupCard();
	registerTaskCard();
	registerFeatRules();
	registerCheckFeats();
	registerOriginRules();
	// Feats lent to the team, and the contacts feats bring (M44).
	registerLentFeats();
	registerSkillBank();
	registerEndurance();
	// Final attacks and special strikes (M74).
	registerStrikes();
	// When in a fight an action may be taken: the start of a count, the opening round (B6).
	registerFightTiming();
	// Hiding things and finding them (M78).
	registerHiding();
	registerKeptResults();
	// Sure successes and Complex Tasks (M79).
	registerSureSuccess();
	// Guarding others, Defense and cover (M80).
	registerGuarding();
	// One-off weapon rules: springs, pump action, slow fire, suppressors, thermite (M81).
	registerWeaponQuirks();
	// A shield striking as a melee weapon, and the DR it costs (p287; M146).
	registerShieldBash();
	registerSurveillance();
	// Sneak attacks, stances and close-quarters reactions (M83).
	registerCloseCombat();
	// Fixing, building and taking things apart: the whack, Weapon Focus, Breakdown and False Start (M84).
	registerWorkshop();
	registerBonusDice();
	// Covers, identities and looking harmless: alternate identities, linked and cargo covers, Shadow Cabinet and
	// Terminally Harmless (M86).
	registerIdentities();
	registerRequestCard();
	registerDamageCard();
	// Applying hits (M152): the GC's Undo on a damage report, and Change target on attack and damage cards.
	registerHitUndo();
	registerHitFolds();
	registerSearchSelects();
	registerGuideButtons();
	registerWaiting();
	registerRetarget();
	registerAttacks();
	registerAnimations();
	// Blasts, cones and what they leave, drawn with Sequencer whether or not A-A is on (M157).
	registerEffects();
	// An activated critical hit's or error's mark on the map (M158).
	registerAttackMarks();
	// Healing, conditions, vehicles, set charges and the ground cracking (M162).
	registerTableEffects();
	// The GCs are told once which free modules the system makes use of.
	registerWelcomeCard();
	registerTutorial();
	// As the GC opens the world, a card with Start session on it, never two in a row.
	registerSessionCard();
	registerAmmo();
	registerDamage();
	// A deleted scene's timed effects leave Foundry's expiry registry (a core gap).
	registerEffectRegistry();
	// Foundry 13 expires no timed effects: the active GM does (M211).
	registerEffectExpiry();
	registerAreas();
	registerHazards();
	registerInitiative();
	registerCombatActions();
	registerConditionPlay();
	registerCheapShot();
	registerFooting();
	registerFreezeUp();
	registerBullRush();
	registerStash();
	registerFallCatch();
	registerDirected();
	// Bonuses a check takes from its situation (module/actions/check.js registerCheckSituation): a pose's or a surprise
	// check's from the dialog (M58), teammates' (Follow My Lead, Cleaning Crew), another skill's in place of the check's own.
	registerCheckSideRules();
	registerCheckAssist();
	registerStanding();
	registerAppraise();
	registerBoostEnds();
	registerDrain();
	registerKnowledge();
	// What Medicine, R&R, Bind, Escape, the boosts and Concentration checks do, and falls (M26).
	registerCheckResults();
	registerMedicine();
	registerBodyChecks();
	// Retries, Bribes in place of a check, Cross-Checks and Project Investments on the check card (M31).
	registerCheckFields();
	registerCheckTags();
	registerBodyOutcomes();
	registerAmbush();
	registerCheckDcs();
	registerFalling();
	registerVehicles();
	// Vehicle upgrades, mounts and the rest of the vehicle qualities (M42).
	registerVehicleUpgrades();
	// The Chase feats and the vehicle and conflict class abilities (M44).
	registerVehicleFeats();
	registerConcentration();
	// A contagion's bleeding that begins again once stopped (Table 2.41 **, p155).
	registerBleedRelapse();
	registerSocial();
	registerTalk();
	registerMorale();
	registerManeuvers();
	registerMapReading();
	registerTargeting();
	registerVehicleCrew();
	registerFluidInitiativeApp();
	// The turn panel opening itself, quick attacks, the hotbar and keys, and the drag ruler's bands (M153).
	registerTurn();
	// The token HUD's conditions: their tooltips, the marks left out and "for … rounds" (M155).
	registerConditionHud();
	registerMoveRuler();
	// Before the builder, whose own item hooks read the compendiums again.
	registerPackEntries();
	registerAgentBuilder();
	registerBuilderLaunch();
	// A player's Finish asks the GM's client to create the agent when they may not (CONFIG.queries), and the GC is told.
	registerFinish();
	registerBuildNotice();
	// Players start or carry on a new agent from their hotbar's New Agent macro.
	registerNewAgentMacro();
	registerActorPartials();
	registerThreatLevel();
	registerThreatAdjust();
	registerConflicts();
	registerConflictScenes();
	registerConflictEndings();
	registerConflictTracker();
	// The combat tracker's strip of conflicts alongside the fight (M161 item 4).
	registerCombatTracker();
	// What sides learn in conflicts, and what outlasts them (module/actions/intel.js).
	registerIntel();
	registerIntelApp();
	// The Intel Phase: the bundle's votes and the Ready ticks reach the GC, and its window opens for the players (M127).
	registerIntelPhase();
	registerIntelPhaseApp();
	registerBriefings();
	registerLocator();
	registerCampaign();
	registerCampaignPlay();
	// Mission tools for the GC (M32): events, security devices, exposure as it happens, and dispositions.
	registerMission();
	registerMissionGear();
	registerEvents();
	registerWind();
	registerSubplotPlay();
	registerImpendingDoom();
	registerSecurity();
	registerExposureFlags();
	registerDisposition();
	// Electronics and the environment (M33): batteries, signals and software, sealed suits, sleep, food and water,
	// Repair and Sabotage, and resource picks.
	registerBatteries();
	// A modular weapon's Reconfigure (MOD; F-063).
	registerModular();
	registerElectronics();
	// M45: a computer's core commands (p376).
	registerCoreCommands();
	registerSealed();
	registerNeeds();
	registerRecovery();
	registerEnvironment();
	registerRepair();
	registerResources();
	registerResourcePicks();
	registerCovertGear();
	registerWeaponContagions();
	// M49: medical gear, acid, the grapple and flare guns, mortars that come apart, and armor under clothes.
	registerFieldGear();
	registerGearArrivals();
	registerPickItems();
	// M44: abilities that boost a computer or cover identity for a while (Custom 'Ware, Perfect Cover).
	registerGearFeats();
	registerGadgets();
	registerCompanions();
	// M87: friends on call (Backup, a new security detail).
	registerFriends();
	// M88: one action against everyone around you (Quake Strike, Cyclone, the lecture).
	registerSweeps();
	// M89: cover that's better than it looks (Aquatic Training, Home Turf, Superior Cover).
	registerCoverFeats();
	registerHolds();
	// M91: back channels (Sources, Total Control's Caliber rise).
	registerBackChannels();
	registerSumUp();
	registerOwnGear();
	// F-224: Gun-Fu picks up a firearm someone else dropped.
	registerGunFu();
	registerWorkbench();
	// M138: Test Subject's augmented, natural attack and alternate identity, played for an agent.
	registerTestSubject();
	registerTeamwork();
	// M107: bonus dice, team marks and free gear from class abilities and feats.
	registerClassDice();
	// M110: the Chance feats' reactions on attack cards.
	registerChance();
	registerSickBay();
	registerPartners();
	registerWheels();
	// M101: Mark, Gunslinger's Eye, Digital Fingerprints and Current Dossier read the character targeted.
	registerSizingUp();
	registerClassOptions();
	registerClassPlay();
	registerStanceMoves();
	// M65: what hits, threats and drops give.
	registerHitTriggers();
	registerStyleMoves();
	registerBlackCat();
	registerRerolls();
	// M34: Chapter 2's DC tables, hiding, inventions and money.
	registerDcTables();
	registerDetection();
	registerInventions();
	registerCash();
	registerFieldPicks();
	registerRequestDice();
	// Disguises and forgeries as standing DCs, Cover Up on a Forensics mystery, and Foraging (M38).
	registerFalsify();
	registerForaging();
	// Building items, and making and cracking codes (M39).
	registerBuilding();
	registerCodes();
	registerRedHerrings();
	registerJinx();
	registerSceneryStash();
	registerClassExtras();
	registerAskedAbilities();
	registerBookText();
	// After the old text is forgotten, so the window reads the new.
	Hooks.on(BOOK_TEXT_HOOK, () => BookImportApp.refresh());
	registerTestMacros();
	// The GC's campaign setup: the Organization and campaign names new agents take, asked once.
	registerCampaignSetupSetting();
	registerOrganizations();
	registerContacts();
	registerNpcPlay();
	registerDramatic();
	// The GM Toolkit (module/actions/gm-toolkit.js): one per world, each GM's character so C opens it.
	registerGmToolkitHooks();
	registerSettingsTabHooks();
	// A sheet's dialogs and pickers stay in front of it.
	registerWindowOwners();

	// Sheets and windows left open come back where they were, on the same tab, after a reload.
	registerSheetRestore();
	// The tracker pops out in front of everyone when a combat starts (module/apps/combat-window.js).
	registerCombatWindow();
	const gmWindow = (App) => () => (game.user.isGM ? (App.instance ?? new App()) : null);
	for (const App of [MissionLedger, GroupCheckApp, RollRequestApp, CampaignQualitiesApp, BookImportApp]) {
		registerRestorableWindow(App.name, gmWindow(App));
	}
	registerRestorableWindow(ConflictTracker.name, () => ConflictTracker.instance ?? new ConflictTracker());
	registerRestorableWindow(IntelApp.name, () => IntelApp.instance ?? new IntelApp());
	registerRestorableWindow(IntelPhaseApp.name, () => IntelPhaseApp.instance ?? new IntelPhaseApp());
	registerRestorableWindow(CatalogBrowser.name, () => CatalogBrowser.instance ?? new CatalogBrowser());
	registerRestorableWindow(BookReader.name, () => reopenableReader());
	// An open book follows the world's file, whichever GM changes it (module/rulebook/BookReader.js).
	followRulebook();
	registerRestorableWindow(AgentBuilder.name, (key) => AgentBuilder.reopen(key), (builder) => AgentBuilder.restoreKey(builder));
	registerRestorableWindow(GearPicksApp.name, (uuid) => GearPicksApp.reopen(uuid), (app) => app.document.uuid);

	game.settings.registerMenu(SYSTEM_ID, "setupMenu", {
		name: "spycraft.campaignSetup.menuName",
		label: "spycraft.campaignSetup.menuLabel",
		hint: "spycraft.campaignSetup.menuHint",
		icon: "fa-solid fa-flag",
		type: CampaignPageMenu,
		restricted: true
	});
	// Game Control tools (M8): the season's campaign qualities and the optional book importer.
	game.settings.registerMenu(SYSTEM_ID, "campaignMenu", {
		name: "spycraft.campaign.menuName",
		label: "spycraft.campaign.menuLabel",
		hint: "spycraft.campaign.menuHint",
		icon: "fa-solid fa-masks-theater",
		type: CampaignQualitiesApp,
		restricted: true
	});
	game.settings.registerMenu(SYSTEM_ID, "importerMenu", {
		name: "spycraft.importer.menuName",
		label: "spycraft.importer.menuLabel",
		hint: "spycraft.importer.menuHint",
		icon: "fa-solid fa-book-open",
		type: BookImportApp,
		restricted: true
	});
	// Which file the GM Toolkit's book opens (module/rulebook/).
	game.settings.registerMenu(SYSTEM_ID, "rulebookMenu", {
		name: "spycraft.rulebook.menuName",
		label: "spycraft.rulebook.menuLabel",
		hint: "spycraft.rulebook.menuHint",
		icon: "fa-solid fa-book",
		type: RulebookSetup,
		restricted: true
	});

	// Handy from the console while the system is young: game.system.api.rules.actionDice(6).
	game.system.api = {
		rules: {
			...coreTables, ...checkRules, ...actionDiceRules, ...combatRules, ...conditionRules, ...damageRules, ...initiativeRules,
			...npcTables, deriveAgent, deriveNpc, npcXp, parseStatBlock, CHECKS, conflicts: conflictRules, STRATEGIES,
		campaign: campaignRules, mission: missionRules, disposition: dispositionRules, organizations: organizationRules
		},
		rollSkillCheck,
		rollKnowledgeCheck,
		rollAttack,
		// Your turn (M153): game.system.api.quickAttack(actorUuid, weaponId), combatAction(actorUuid, "aim"), openTurnPanel(actor).
		quickAttack,
		// Running a crowd (M154): game.system.api.attackWithGroup(tokens), this user's controlled tokens by default.
		attackWithGroup,
		combatAction,
		openTurnPanel,
		rollSave,
		applyDamage,
		importStatBlock,
		// Game Control on its Action dice page, where the GC's dice are run (M202; once the Action Dice window).
		openGcDice: () => openGmToolkit("dice"),
		promptEvent,
		placeDevice,
		openGroupCheck: () => GroupCheckApp.open(),
		// Ask agents for a roll, optionally naming them: game.system.api.openRollRequest({ agents: [actor] }).
		openRollRequest: (options) => RollRequestApp.open(options),
		openConflicts: () => ConflictTracker.open(),
		openIntel: () => IntelApp.open(),
		openIntelPhase: () => IntelPhaseApp.open(),
		// A briefing by its page's uuid (the newest sent of it, or the GC's preview), and sending one: game.system.api.transmitBriefing(page, { to: [userId] }).
		openBriefing,
		transmitBriefing,
		// The mission globe (module/actions/locator.js): open it, set the mission's place, e.g.
		// game.system.api.setMissionLocation({ name: "Dubai", lat: 25.2048, lon: 55.2708 }), and show the team.
		openLocator,
		openLocationEditor,
		setMissionLocation,
		showLocation,
		// A Complex Task's card, from a dialog that may start from some values: game.system.api.startComplexTask({ challenges: 5 }).
		startComplexTask,
		// The catalog browser, optionally on one list: game.system.api.openCatalog("weapons").
		openCatalog: (source) => CatalogBrowser.open({ source }),
		startConflict,
		activeCampaign,
		setDisposition,
		chargeExposure,
		awardMission,
		importBookText,
		openBookImport: () => BookImportApp.open(),
		openLedger: () => MissionLedger.open(),
		openCampaign: () => CampaignQualitiesApp.open(),
		grantGoalDice,
		expandOrganization,
		spinOffSubsidiary,
		callContact,
		openBuilder: (actor) => (actor ? AgentBuilder.open(actor) : AgentBuilder.openNew()),
		openGmToolkit,
		// The tutorial (M214, M215): play it alone or with the players here, or go on with it, and take away everything it made.
		openTutorial,
		openTutorialGroup,
		clearTutorial,
		openRulebook,
		openRulebookSetup: () => RulebookSetup.open(),
		// The welcome card again, naming the recommended modules and which are on.
		postWelcome
	};
});

// Tokens don't turn to face the way they move unless the GC turns it on (module/documents/actor.js).
Hooks.once("setup", () => defaultTokenRotation());

// Every system query is told who asked, on Foundry 13 as on 14, once init has registered them all (M211).
Hooks.once("ready", () => registerQueryAskers());

// The GC's hotbar macros: Game Control in slot 1, Request a Roll in slot 2 and Import Book in slot 0. The
// macros can be made together, but their slots are filled one after another, since each writes the whole hotbar.
Hooks.once("ready", async () => {
	await Promise.all([ensureImportMacro(), ensureToolkitMacro(), ensureRequestMacro()]);
	await ensureImportHotbar();
	await ensureToolkitHotbar();
	await ensureRequestHotbar();
});
// The GC who opens a world first is shown Game Control's Campaign page, once (module/actions/campaign-setup.js).
Hooks.once("ready", () => offerCampaignSetup(() => CampaignPageMenu.open()));
// The contagions the agents have invented join the system's (module/actions/inventions.js).
Hooks.once("setup", () => setInventedContagions(getSetting(SETTINGS.inventions)?.contagions));
// Subplots and contacts became items; the GM's client moves any Dossier rows from before (module/actions/dossier.js).
Hooks.once("ready", () => migrateDossiers());
// Owned feats and classes take the compendium's rules when they've changed (module/actions/feat-rules.js).
Hooks.once("ready", () => syncRules());
// NPCs' class ability qualities read the classes compendium's written abilities (module/actions/class-abilities.js).
Hooks.once("ready", () => loadClassAbilities());
// Agents from before their tokens were linked by default get linked once (module/actions/link-agents.js).
Hooks.once("ready", async () => {
	await linkAgentTokens();
	await sightAgentTokens();
});
// This browser's agent sheet style, then the sheets open when the page last unloaded, so agents reopen in that style.
Hooks.once("ready", async () => {
	await applyAgentSheetStyle();
	await restoreOpenSheets();
});

// Game Control's Action dice page, the ledger, group checks and roll requests sit with the Token tools, for GMs.
Hooks.on("getSceneControlButtons", (controls) => {
	if (!controls.tokens) return;
	const tools = controls.tokens.tools;
	tools.spycraftGcDice = {
		name: "spycraftGcDice",
		title: "spycraft.gmToolkit.dice.tool",
		icon: "fa-solid fa-dice",
		order: Object.keys(tools).length,
		button: true,
		visible: game.user.isGM,
		onChange: () => openGmToolkit("dice")
	};
	tools.spycraftLedger = {
		name: "spycraftLedger",
		title: "spycraft.mission.appTitle",
		icon: "fa-solid fa-book-journal-whills",
		order: Object.keys(tools).length,
		button: true,
		visible: game.user.isGM,
		onChange: () => MissionLedger.open()
	};
	tools.spycraftGroupCheck = {
		name: "spycraftGroupCheck",
		title: "spycraft.group.appTitle",
		icon: "fa-solid fa-people-group",
		order: Object.keys(tools).length,
		button: true,
		visible: game.user.isGM,
		onChange: () => GroupCheckApp.open()
	};
	tools.spycraftRollRequest = {
		name: "spycraftRollRequest",
		title: "spycraft.rollRequest.appTitle",
		icon: "fa-solid fa-bullhorn",
		order: Object.keys(tools).length,
		button: true,
		visible: game.user.isGM,
		onChange: () => RollRequestApp.open()
	};
	// Everyone may open the Dramatic Conflicts, since players pick their own Strategies there.
	tools.spycraftConflicts = {
		name: "spycraftConflicts",
		title: "spycraft.conflict.appTitle",
		icon: "fa-solid fa-chess-knight",
		order: Object.keys(tools).length,
		button: true,
		visible: true,
		onChange: () => ConflictTracker.open()
	};
	// Everyone may read what their own agents have found out.
	tools.spycraftIntel = {
		name: "spycraftIntel",
		title: "spycraft.intel.appTitle",
		icon: "fa-solid fa-user-secret",
		order: Object.keys(tools).length,
		button: true,
		visible: true,
		onChange: () => IntelApp.open()
	};
	// Everyone takes part in the Intel Phase: the briefings, the bundle's vote and the team's gear (M127).
	tools.spycraftIntelPhase = {
		name: "spycraftIntelPhase",
		title: "spycraft.intelPhase.title",
		icon: "fa-solid fa-satellite-dish",
		order: Object.keys(tools).length,
		button: true,
		visible: true,
		onChange: () => IntelPhaseApp.open()
	};
	// Everyone may browse the gear and feats; the NPC lists are the GC's alone (module/rules/catalog.js).
	tools.spycraftCatalog = {
		name: "spycraftCatalog",
		title: "spycraft.catalog.title",
		icon: "fa-solid fa-magnifying-glass",
		order: Object.keys(tools).length,
		button: true,
		visible: true,
		onChange: () => CatalogBrowser.open()
	};
});

// The catalog browser from the Compendium tab too, where people look for these things first.
Hooks.on("renderCompendiumDirectory", (_app, html) => {
	const header = html.querySelector(".directory-header .header-actions") ?? html.querySelector(".directory-header");
	if (!header || header.querySelector(".spycraft-catalog-open")) return;
	header.append(headerButton({
		icon: "fa-magnifying-glass",
		label: t("spycraft.catalog.open"),
		className: "spycraft-catalog-open",
		onClick: () => CatalogBrowser.open()
	}));
});

// A token bar sets a character's current vitality or wounds, which the models store as damage taken.
Hooks.on("modifyTokenAttribute", ({ attribute, isBar }, updates, actor) => {
	if (typeof actor.system?.healthUpdate !== "function" || !isBar || !HEALTH_TRACKS.includes(attribute)) return;
	const key = `system.${attribute}.value`;
	if (!(key in updates)) return;
	Object.assign(updates, actor.system.healthUpdate(attribute, updates[key]));
	delete updates[key];
});

// Agents judge their mission gear by the Caliber, so work them out again when it changes.
Hooks.on(`${SYSTEM_ID}.missionCaliber`, () => rederiveActors(game.actors.filter((entry) => entry.type === "agent")));

Hooks.on(MISSION_HOOK, () => MissionLedger.refresh());
// Paying a mission out updates every agent at once, so the ledger redraws once for the lot.
const refreshLedger = foundry.utils.debounce(() => MissionLedger.refresh(), 100);
// An agent made or removed while it's open is in its Rewards table at once, as is one changed (F-016).
for (const hook of ["createActor", "updateActor", "deleteActor"]) {
	Hooks.on(hook, (actor) => {
		if (actor.type === "agent" || actor.type === "npc") refreshLedger();
	});
}
