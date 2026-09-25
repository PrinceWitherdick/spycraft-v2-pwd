import { t } from "../i18n.js";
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

/** The first page's last slot, the one Foundry labels 0. */
export const LAST_SLOT = 10;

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

/** @returns {Macro|undefined} The world's copy of the macro. */
const findImportMacro = () => game.macros.find((macro) => macro.getFlag(SYSTEM_ID, IMPORT_MACRO_FLAG));

/**
 * Give the world the macro, once: a GM who deletes it keeps it deleted. While
 * it exists its script follows the system, and a GM's rename or picture is kept.
 * Only the active GM does this, so two GMs never both create it.
 */
export async function ensureImportMacro() {
	if (!game.user.isGM || game.users.activeGM?.id !== game.user.id) return;

	const existing = findImportMacro();
	if (existing) {
		if (existing.command !== IMPORT_MACRO_COMMAND) await existing.update({ command: IMPORT_MACRO_COMMAND });
		return;
	}
	if (getSetting(SETTINGS.bookMacroSeeded)) return;

	await CONFIG.Macro.documentClass.create({
		name: t("spycraft.importer.macroName"),
		type: "script",
		scope: "global",
		img: IMPORT_MACRO_IMG,
		command: IMPORT_MACRO_COMMAND,
		flags: { [SYSTEM_ID]: { [IMPORT_MACRO_FLAG]: true } }
	});
	await setSetting(SETTINGS.bookMacroSeeded, true);
}

/**
 * Put the macro in each GM's slot 0, once, so a GM who moves or removes it
 * keeps it that way.
 */
export async function ensureImportHotbar() {
	if (!game.user.isGM || game.user.getFlag(SYSTEM_ID, IMPORT_HOTBAR_FLAG)) return;
	const macro = findImportMacro();
	if (!macro) return;

	const slot = importSlot(game.user.hotbar, macro.id);
	if (slot) await game.user.assignHotbarMacro(macro, slot);
	// Set even when the slot is taken, so it never turns up later in a slot the GM cleared for something else.
	await game.user.setFlag(SYSTEM_ID, IMPORT_HOTBAR_FLAG, true);
}

/** Called during init. */
export function registerImportMacro() {
	Hooks.once("ready", async () => {
		await ensureImportMacro();
		await ensureImportHotbar();
	});
}
