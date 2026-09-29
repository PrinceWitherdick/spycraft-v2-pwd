import { t } from "../i18n.js";
import { isSeedingGM, seedMacro, seededMacro } from "../macros.js";
import { LAST_SLOT, placeInSlot } from "../rules/hotbar.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { GM_TOOLKIT_IMAGE } from "./gm-toolkit.js";

/**
 * The GC Toolkit macro: the GC's one click into their toolkit
 * (module/actions/gm-toolkit.js), kept in the first hotbar slot as Mythic
 * Bastionland keeps its own.
 */

/** Marks the world's copy of the macro, so a GC's rename doesn't lose it. */
export const TOOLKIT_MACRO_FLAG = "gcToolkitMacro";

/** User flag set once this GC has been given the hotbar slot. */
export const TOOLKIT_HOTBAR_FLAG = "gcToolkitHotbar";

/** The hotbar slot the macro takes. */
export const TOOLKIT_SLOT = 1;

export const TOOLKIT_MACRO_COMMAND = "game.system.api.openGmToolkit();";

/**
 * Give the world the macro, once: a GC who deletes it keeps it deleted. While
 * it exists its script follows the system, and a GC's rename or picture is kept.
 */
export async function ensureToolkitMacro() {
	if (!isSeedingGM()) return;

	const created = await seedMacro({
		flag: TOOLKIT_MACRO_FLAG,
		seeded: getSetting(SETTINGS.toolkitMacroSeeded),
		command: () => TOOLKIT_MACRO_COMMAND,
		data: () => ({ name: t("spycraft.gmToolkit.name"), img: GM_TOOLKIT_IMAGE })
	});
	if (created) await setSetting(SETTINGS.toolkitMacroSeeded, true);
}

/**
 * Put the macro in each GC's slot 1, once, moving whatever was there along
 * the bar. A GC who moves or removes it afterwards keeps it that way.
 */
export async function ensureToolkitHotbar() {
	const user = game.user;
	if (!user.isGM || user.getFlag(SYSTEM_ID, TOOLKIT_HOTBAR_FLAG)) return;
	const macro = seededMacro(TOOLKIT_MACRO_FLAG);
	if (!macro) return;

	// Import Book's slot stays free for it (module/importer/macro.js).
	const hotbar = placeInSlot(user.hotbar, macro.id, TOOLKIT_SLOT, [LAST_SLOT]);
	// Replaced whole, as assignHotbarMacro does, so emptied slots are removed rather than merged back.
	if (!foundry.utils.objectsEqual(hotbar, user.hotbar ?? {})) {
		await user.update({ hotbar }, { diff: false, recursive: false, noHook: true });
	}
	await user.setFlag(SYSTEM_ID, TOOLKIT_HOTBAR_FLAG, true);
}
