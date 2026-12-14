import { getSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { ClassicAgentSheet } from "./ClassicAgentSheet.js";
import { ModernAgentSheet } from "./ModernAgentSheet.js";

/**
 * Which agent sheet this browser opens, Modern or Classic. It's a client
 * setting, so each browser has its own. Left at its default it follows the
 * world's default sheet, which the GC sets in core's Configure Sheet. An
 * agent given a sheet of its own from the sheet's header keeps that sheet.
 * It's in Foundry's settings window and on Game Control's Settings page
 * (module/rules/settings-tab.js).
 */

/** Client setting holding the style. */
export const AGENT_SHEET_SETTING = "agentSheet";

/** The setting's value for following the world's default sheet. */
export const WORLD_DEFAULT = "";

/** The styles, by the value the setting stores. */
const STYLES = Object.freeze({
	modern: ModernAgentSheet,
	classic: ClassicAgentSheet
});

/** Called during init, after the sheets are registered. */
export function registerAgentSheetSetting() {
	game.settings.register(SYSTEM_ID, AGENT_SHEET_SETTING, {
		name: "spycraft.settings.agentSheet.name",
		hint: "spycraft.settings.agentSheet.hint",
		scope: "client",
		config: true,
		type: String,
		choices: {
			[WORLD_DEFAULT]: "spycraft.agent.sheets.worldDefault",
			modern: "spycraft.agent.sheets.modern",
			classic: "spycraft.agent.sheets.classic"
		},
		default: WORLD_DEFAULT,
		onChange: () => applyAgentSheetStyle()
	});
}

/**
 * The sheet the world's default names: the one the GC chose in Configure
 * Sheet, or else the one registered as the default (Modern, the agent file, M207).
 * @param {Record<string, {cls: Function}>} sheets The agent sheets by id.
 * @returns {Function}
 */
function worldDefaultSheet(sheets) {
	return sheets[game.settings.get("core", "sheetClasses")?.Actor?.agent]?.cls ?? ModernAgentSheet;
}

/**
 * Make this browser's style the agents' default sheet. Core sets the defaults
 * from its world setting just before ready, so this runs at ready and again
 * whenever the setting changes. Agents that follow the default drop the sheet
 * they had, and any of those sheets that were open reopen in the new style.
 */
export async function applyAgentSheetStyle() {
	const byId = CONFIG.Actor.sheetClasses.agent ?? {};
	const wanted = STYLES[getSetting(AGENT_SHEET_SETTING)] ?? worldDefaultSheet(byId);
	const sheets = Object.values(byId);
	if (!sheets.some((entry) => entry.cls === wanted)) return;
	for (const entry of sheets) entry.default = entry.cls === wanted;

	const followsDefault = (actor) => actor.type === "agent" && !(actor.getFlag("core", "sheetClass") in CONFIG.Actor.sheetClasses.agent);
	// Open sheets include those of unlinked tokens, which aren't in game.actors. Core keeps a closed sheet's instance,
	// so only those drawn now are reopened in the other look (F-012).
	const open = [...foundry.applications.instances.values()]
		.filter((app) => app.rendered && app.document instanceof Actor && followsDefault(app.document) && !(app instanceof wanted));
	for (const actor of game.actors) if (followsDefault(actor) && !(actor._sheet instanceof wanted)) actor._sheet = null;
	for (const app of open) {
		await app.close();
		app.document._sheet = null;
		app.document.sheet.render({ force: true });
	}
}
