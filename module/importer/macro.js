import { t } from "../i18n.js";
import { isSeedingGM, seedMacro, seededMacro } from "../macros.js";
import { LAST_SLOT } from "../rules/hotbar.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID, SYSTEM_PATH } from "../system-id.js";

/**
 * The Import Book macro: a GM's one-click way into the importer, kept in the
 * first page's last hotbar slot as Mythic Bastionland and Stonetop keep theirs.
 */

/** Marks the world's copy of the macro, so a GM's rename doesn't lose it. */
export const IMPORT_MACRO_FLAG = "importBookMacro";

/** User flag set once this GM has been given the hotbar slot. */
export const IMPORT_HOTBAR_FLAG = "importBookHotbar";

export const IMPORT_MACRO_COMMAND = "game.system.api.openBookImport();";

export const IMPORT_MACRO_IMG = `${SYSTEM_PATH}/assets/icons/macros/import-pdf.svg`;

/**
 * @param {Record<number, string>} hotbar Macro ids by slot.
 * @param {string} macroId
 * @returns {number|null} The slot labelled 0, or null when the macro is already
 *   on the hotbar or the user keeps their own macro there.
 */
export function importSlot(hotbar, macroId) {
	if (Object.values(hotbar ?? {}).includes(macroId)) return null;
	return hotbar?.[LAST_SLOT] ? null : LAST_SLOT;
}

/**
 * Give the world the macro, once: a GM who deletes it keeps it deleted. While
 * it exists its script follows the system, and a GM's rename or picture is kept.
 * Only the active GM does this, so two GMs never both create it.
 */
export async function ensureImportMacro() {
	if (!isSeedingGM()) return;

	const created = await seedMacro({
		flag: IMPORT_MACRO_FLAG,
		seeded: getSetting(SETTINGS.bookMacroSeeded),
		command: () => IMPORT_MACRO_COMMAND,
		data: () => ({ name: t("spycraft.importer.macroName"), img: IMPORT_MACRO_IMG })
	});
	if (created) await setSetting(SETTINGS.bookMacroSeeded, true);
}

/**
 * Put the macro in each GM's slot 0, once, so a GM who moves or removes it
 * keeps it that way.
 */
export async function ensureImportHotbar() {
	if (!game.user.isGM || game.user.getFlag(SYSTEM_ID, IMPORT_HOTBAR_FLAG)) return;
	const macro = seededMacro(IMPORT_MACRO_FLAG);
	if (!macro) return;

	const slot = importSlot(game.user.hotbar, macro.id);
	if (slot) await game.user.assignHotbarMacro(macro, slot);
	// Set even when the slot is taken, so it never turns up later in a slot the GM cleared for something else.
	await game.user.setFlag(SYSTEM_ID, IMPORT_HOTBAR_FLAG, true);
}
