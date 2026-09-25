import { rollKnowledgeCheck, rollSkillCheck } from "./module/actions/check.js";
import { GcDicePanel } from "./module/apps/GcDicePanel.js";
import { GroupCheckApp } from "./module/apps/GroupCheckApp.js";
import { registerCheckCard } from "./module/chat/check-card.js";
import { registerGroupCard } from "./module/chat/group-card.js";
import { registerDice } from "./module/dice.js";
import * as actionDiceRules from "./module/rules/action-dice.js";
import { deriveAgent } from "./module/rules/agent.js";
import * as checkRules from "./module/rules/checks.js";
import { CHECKS } from "./module/rules/checks-table.js";
import * as coreTables from "./module/rules/core-tables.js";
import { registerSettings } from "./module/settings.js";
import { AgentSheet } from "./module/sheets/AgentSheet.js";
import { AgentModel } from "./module/data-models/agent.js";
import { HEALTH_TRACKS } from "./module/data-models/fields.js";
import { ClassModel, FeatModel, OriginModel } from "./module/data-models/items.js";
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
import { VehicleModel } from "./module/data-models/vehicle.js";
import { SpycraftActorSheet } from "./module/sheets/SpycraftActorSheet.js";
import { SpycraftItemSheet } from "./module/sheets/SpycraftItemSheet.js";
import { SYSTEM_ID } from "./module/system-id.js";

const ACTOR_MODELS = {
	agent: AgentModel,
	npc: NpcModel,
	vehicle: VehicleModel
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
	vehicle: VehicleItemModel
};

Hooks.once("init", () => {
	Object.assign(CONFIG.Actor.dataModels, ACTOR_MODELS);
	Object.assign(CONFIG.Item.dataModels, ITEM_MODELS);

	// Vitality and wound maximums are derived, so the schema alone doesn't show them as bars.
	CONFIG.Actor.trackableAttributes = {
		agent: { bar: ["vitality", "wounds"], value: [] }
	};

	const { DocumentSheetConfig } = foundry.applications.apps;
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, AgentSheet, {
		types: ["agent"],
		makeDefault: true
	});
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, SpycraftActorSheet, {
		types: ["npc", "vehicle"],
		makeDefault: true
	});
	DocumentSheetConfig.registerSheet(Item, SYSTEM_ID, SpycraftItemSheet, {
		types: Object.keys(ITEM_MODELS),
		makeDefault: true
	});

	registerSettings();
	registerDice();
	registerCheckCard();
	registerGroupCard();

	// Handy from the console while the system is young: game.system.api.rules.actionDice(6).
	game.system.api = {
		rules: { ...coreTables, ...checkRules, ...actionDiceRules, deriveAgent, CHECKS },
		rollSkillCheck,
		rollKnowledgeCheck,
		openGcDice: () => GcDicePanel.open(),
		openGroupCheck: () => GroupCheckApp.open()
	};
});

// The GC's action dice panel and group checks sit with the Token tools, for GMs.
Hooks.on("getSceneControlButtons", (controls) => {
	if (!controls.tokens) return;
	const tools = controls.tokens.tools;
	tools.spycraftGcDice = {
		name: "spycraftGcDice",
		title: "spycraft.dice.panelTitle",
		icon: "fa-solid fa-dice",
		order: Object.keys(tools).length,
		button: true,
		visible: game.user.isGM,
		onChange: () => GcDicePanel.open()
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
});

// A token bar sets an agent's current vitality or wounds, which the model stores as damage taken.
Hooks.on("modifyTokenAttribute", ({ attribute, isBar }, updates, actor) => {
	if (actor.type !== "agent" || !isBar || !HEALTH_TRACKS.includes(attribute)) return;
	const key = `system.${attribute}.value`;
	if (!(key in updates)) return;
	Object.assign(updates, actor.system.healthUpdate(attribute, updates[key]));
	delete updates[key];
});

// Agents judge their mission gear by the Caliber, so work them out again when it changes.
Hooks.on(`${SYSTEM_ID}.missionCaliber`, () => {
	for (const actor of game.actors.filter((entry) => entry.type === "agent")) {
		actor.reset();
		// Re-render only sheets already open; reading `actor.sheet` would build one for every agent.
		actor.render();
	}
});

// Keep the panel's numbers current as pools change.
Hooks.on(`${SYSTEM_ID}.gcActionDice`, () => GcDicePanel.refresh());
Hooks.on("updateActor", (actor, change) => {
	if (actor.type === "agent" && foundry.utils.hasProperty(change, "system.actionDice")) GcDicePanel.refresh();
});
