import { t } from "../i18n.js";
import { isSeedingGM, seedMacro, seededMacro } from "../macros.js";
import { placeInSlot } from "../rules/hotbar.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID, SYSTEM_PATH } from "../system-id.js";
import { deepEquals } from "../foundry-compat.js";

/**
 * The New Agent macro: a player's way into the builder for an agent not made
 * yet (module/apps/AgentBuilder.js), with no need for Foundry's Create Actor
 * permission. It opens the draft they left, or the build waiting for the GC,
 * just as it opens a new one. It's kept in each player's first hotbar slot, as
 * Game Control macro is in the GC's (module/actions/toolkit-macro.js).
 */

/** Marks the world's copy of the macro, so a GC's rename doesn't lose it. */
export const NEW_AGENT_MACRO_FLAG = "newAgentMacro";

/** User flag set once this player has been given the hotbar slot. */
export const NEW_AGENT_HOTBAR_FLAG = "newAgentHotbar";

/** The hotbar slot the macro takes. */
export const NEW_AGENT_SLOT = 1;

export const NEW_AGENT_MACRO_COMMAND = "game.system.api.openBuilder();";

/** The agent's own portrait (assets/icons/actors/CREDITS.md). */
export const NEW_AGENT_IMAGE = `${SYSTEM_PATH}/assets/icons/actors/agent.svg`;

/**
 * Give the world the macro, once: a GC who deletes it keeps it deleted. Every
 * player may run it. While it exists its script follows the system, and a
 * GC's rename or picture is kept.
 */
export async function ensureNewAgentMacro() {
	if (!isSeedingGM()) return;

	const created = await seedMacro({
		flag: NEW_AGENT_MACRO_FLAG,
		seeded: getSetting(SETTINGS.newAgentMacroSeeded),
		command: () => NEW_AGENT_MACRO_COMMAND,
		data: () => ({
			name: t("spycraft.builder.newAgent"),
			img: NEW_AGENT_IMAGE,
			ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED }
		})
	});
	if (created) await setSetting(SETTINGS.newAgentMacroSeeded, true);
}

/**
 * Put the macro in each player's slot 1, once, moving whatever was there
 * along the bar. A player who moves or removes it afterwards keeps it that way.
 */
export async function ensureNewAgentHotbar() {
	const user = game.user;
	if (user.isGM || user.getFlag(SYSTEM_ID, NEW_AGENT_HOTBAR_FLAG)) return;
	const macro = seededMacro(NEW_AGENT_MACRO_FLAG);
	if (!macro?.canExecute) return;

	const hotbar = placeInSlot(user.hotbar, macro.id, NEW_AGENT_SLOT);
	// Replaced whole, as assignHotbarMacro does, so emptied slots are removed rather than merged back.
	if (!deepEquals(hotbar, user.hotbar ?? {})) {
		await user.update({ hotbar }, { diff: false, recursive: false, noHook: true });
	}
	await user.setFlag(SYSTEM_ID, NEW_AGENT_HOTBAR_FLAG, true);
}

/** Called during init. */
export function registerNewAgentMacro() {
	// A macro the GC's browser makes while a player is here reaches their hotbar as it arrives.
	Hooks.on("createMacro", (macro) => {
		if (!game.user.isGM && macro.getFlag(SYSTEM_ID, NEW_AGENT_MACRO_FLAG)) ensureNewAgentHotbar();
	});
	Hooks.once("ready", async () => {
		await ensureNewAgentMacro();
		await ensureNewAgentHotbar();
	});
}
