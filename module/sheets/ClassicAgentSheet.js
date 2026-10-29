import { templatePath } from "../system-id.js";
import { AgentSheet } from "./AgentSheet.js";
import { SETTINGS_TAB_ENTRY, SETTINGS_TAB_PART, SettingsTabMixin } from "./settings-tab.js";

/**
 * The Classic agent sheet: the book's record sheet (p501–502) as its two
 * pages, Front and Back, with Notes and Settings after them. The header is
 * the Front's top lines, so it's drawn there rather than over every page. The
 * Front draws the Agent tab's record less its vehicles, and the Back lays
 * out the Career, Gear and Dossier panels in the record sheet's two columns,
 * with the Wealth panel and the vehicle boxes (templates/actor/agent/classic/).
 */
export class ClassicAgentSheet extends SettingsTabMixin(AgentSheet) {
	static DEFAULT_OPTIONS = {
		classes: ["spycraft-classic", "spycraft-agent-classic"]
	};

	static PARTS = {
		tabs: { template: templatePath("actor/tab-rail.hbs") },
		front: { template: templatePath("actor/agent/classic/front.hbs"), scrollable: [""] },
		back: { template: templatePath("actor/agent/classic/back.hbs"), scrollable: [""] },
		notes: { template: templatePath("actor/notes.hbs"), scrollable: [""] },
		settings: SETTINGS_TAB_PART
	};

	static TABS = {
		primary: {
			initial: "front",
			labelPrefix: "spycraft.agent.classicTabs",
			tabs: [
				{ id: "front", icon: "fa-solid fa-file" },
				{ id: "back", icon: "fa-solid fa-file-lines" },
				{ id: "notes", icon: "fa-solid fa-book-open" },
				SETTINGS_TAB_ENTRY
			]
		}
	};
}
