import * as coreTables from "./module/rules/core-tables.js";
import { AgentModel } from "./module/data-models/agent.js";
import {
	ArmorModel,
	ClassModel,
	FeatModel,
	GearModel,
	SpecialtyModel,
	TalentModel,
	WeaponModel
} from "./module/data-models/items.js";
import { NpcModel } from "./module/data-models/npc.js";
import { VehicleModel } from "./module/data-models/vehicle.js";
import { SpycraftActorSheet } from "./module/sheets/SpycraftActorSheet.js";
import { SpycraftItemSheet } from "./module/sheets/SpycraftItemSheet.js";
import { SYSTEM_ID, templatePath } from "./module/system-id.js";

const ACTOR_MODELS = {
	agent: AgentModel,
	npc: NpcModel,
	vehicle: VehicleModel
};

const ITEM_MODELS = {
	class: ClassModel,
	talent: TalentModel,
	specialty: SpecialtyModel,
	feat: FeatModel,
	weapon: WeaponModel,
	armor: ArmorModel,
	gear: GearModel
};

Hooks.once("init", () => {
	Object.assign(CONFIG.Actor.dataModels, ACTOR_MODELS);
	Object.assign(CONFIG.Item.dataModels, ITEM_MODELS);

	const { DocumentSheetConfig } = foundry.applications.apps;
	DocumentSheetConfig.registerSheet(Actor, SYSTEM_ID, SpycraftActorSheet, {
		types: Object.keys(ACTOR_MODELS),
		makeDefault: true
	});
	DocumentSheetConfig.registerSheet(Item, SYSTEM_ID, SpycraftItemSheet, {
		types: Object.keys(ITEM_MODELS),
		makeDefault: true
	});

	foundry.applications.handlebars.loadTemplates([
		templatePath("actor/actor-sheet.hbs"),
		templatePath("item/item-sheet.hbs")
	]);

	// Handy from the console while the system is young: game.system.api.rules.actionDice(6).
	game.system.api = { rules: coreTables };
});
