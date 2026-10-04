import { templatePath } from "../system-id.js";
import { AgentSheet } from "./AgentSheet.js";

/**
 * The Modern agent sheet: the record sheet's contents (p501–502) in the
 * system's own plain style, like the NPC sheet's. A header with the agent's
 * classes and the numbers most used in play, then tabs: the attributes,
 * saves, checks, weapons, armor and skills as tiles and tables, each tile's
 * sum in its tooltip, with the class abilities beside them; career; gear; Wealth; the dossier; and notes. Its own
 * templates are in templates/actor/agent/modern/, and the Career and Gear tabs
 * share their panels with the Classic sheet's Back, which styles them as the
 * record sheet under its own class.
 */
export class ModernAgentSheet extends AgentSheet {
	static DEFAULT_OPTIONS = {
		classes: ["spycraft-agent-modern"],
		// The tiles and tables reflow, so the sheet needn't be as wide as the record sheet's three columns.
		position: { width: 960 }
	};

	static PARTS = {
		header: { template: templatePath("actor/agent/modern/header.hbs") },
		tabs: { template: templatePath("actor/tab-rail.hbs") },
		main: { template: templatePath("actor/agent/modern/main.hbs"), scrollable: [""] },
		career: { template: templatePath("actor/agent/modern/career.hbs"), scrollable: [""] },
		gear: { template: templatePath("actor/agent/modern/gear.hbs"), scrollable: [""] },
		wealth: { template: templatePath("actor/agent/modern/wealth.hbs"), scrollable: [""] },
		dossier: { template: templatePath("actor/agent/modern/dossier.hbs"), scrollable: [""] },
		notes: { template: templatePath("actor/notes.hbs"), scrollable: [""] }
	};

	static TABS = {
		primary: {
			initial: "main",
			labelPrefix: "spycraft.agent.tabs",
			tabs: [
				{ id: "main", icon: "fa-solid fa-user-secret" },
				{ id: "career", icon: "fa-solid fa-stairs" },
				{ id: "gear", icon: "fa-solid fa-toolbox" },
				{ id: "wealth", icon: "fa-solid fa-briefcase" },
				{ id: "dossier", icon: "fa-solid fa-address-card" },
				{ id: "notes", icon: "fa-solid fa-book-open" }
			]
		}
	};
}
