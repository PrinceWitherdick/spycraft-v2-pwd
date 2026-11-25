import { safeSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";

/**
 * Which look the agent file (the Modern agent sheet, docs/plans/m148-m154-agent-file.md) takes in this browser: the
 * paper file, dark ink on white (`spycraft-ops--paper` under core's light theme), or the field terminal, green on dark
 * like the Intel Phase window. Both have the same markup; the paper file is the ops tokens' second set of values
 * (styles/ops.css). A client setting, on the GC Toolkit's Settings page beside the agent sheet's.
 */

/** Client setting holding the look. */
export const AGENT_FILE_THEME_SETTING = "agentFileTheme";

/** The looks, each with the classes its window carries. */
export const AGENT_FILE_THEMES = Object.freeze({
	paper: Object.freeze(["theme-light", "spycraft-ops--paper"]),
	terminal: Object.freeze(["theme-dark"])
});

/** Every class a look puts on the window, so a change takes the old one's off. */
export const ALL_THEME_CLASSES = Object.freeze([...new Set(Object.values(AGENT_FILE_THEMES).flat())]);

/** Called during init. */
export function registerAgentFileThemeSetting() {
	game.settings.register(SYSTEM_ID, AGENT_FILE_THEME_SETTING, {
		name: "spycraft.settings.agentFileTheme.name",
		hint: "spycraft.settings.agentFileTheme.hint",
		scope: "client",
		config: true,
		type: String,
		choices: {
			paper: "spycraft.agent.file.themes.paper",
			terminal: "spycraft.agent.file.themes.terminal"
		},
		default: "paper",
		// The look is the window's classes alone (no template reads it), so the open files change without a redraw.
		onChange: () => {
			for (const app of foundry.applications.instances.values()) {
				if (typeof app.applyFileTheme === "function" && app.rendered) app.applyFileTheme();
			}
		}
	});
}

/** @returns {"paper"|"terminal"} This browser's look. */
export function agentFileTheme() {
	const theme = safeSetting(AGENT_FILE_THEME_SETTING, "paper");
	return Object.hasOwn(AGENT_FILE_THEMES, theme) ? theme : "paper";
}

/**
 * Put this browser's look on an agent file's window, taking the other's classes off.
 * @param {HTMLElement|null|undefined} element The window.
 */
export function applyAgentFileTheme(element) {
	if (!element) return;
	element.classList.remove(...ALL_THEME_CLASSES);
	element.classList.add("themed", ...AGENT_FILE_THEMES[agentFileTheme()]);
}
