import { templatePath } from "../system-id.js";
import { AgentSheet } from "./AgentSheet.js";

/**
 * The Modern agent sheet: the book's record sheet (p501–502) laid out in the
 * system's own style. The statistics block writes each derived value out as
 * "total = parts", then come skills and focuses, career, gear, Wealth and the
 * dossier, each on its own tab.
 */
export class ModernAgentSheet extends AgentSheet {
	static PARTS = {
		header: { template: templatePath("actor/agent/header.hbs") },
		tabs: { template: templatePath("actor/tab-rail.hbs") },
		main: { template: templatePath("actor/agent/main.hbs"), scrollable: [""] },
		career: { template: templatePath("actor/agent/career.hbs"), scrollable: [""] },
		gear: { template: templatePath("actor/agent/gear.hbs"), scrollable: [""] },
		wealth: { template: templatePath("actor/agent/wealth.hbs"), scrollable: [""] },
		dossier: { template: templatePath("actor/agent/dossier.hbs"), scrollable: [""] },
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
