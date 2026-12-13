import { t } from "../i18n.js";
import { isSeedingGM, seedMacro, seededMacro } from "../macros.js";
import { LAST_SLOT, placeInSlot } from "../rules/hotbar.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { GM_TOOLKIT_IMAGE, OLD_NAMES } from "./gm-toolkit.js";
import { deepEquals } from "../foundry-compat.js";

/**
 * The GC's own hotbar macros: Game Control (module/actions/gm-toolkit.js)
 * in the first slot, as Mythic Bastionland keeps its own, and Request a Roll
 * (module/apps/RollRequestApp.js) beside it, so its number key asks the table
 * for a roll.
 */

/** Marks the world's copy of the macro, so a GC's rename doesn't lose it. */
export const TOOLKIT_MACRO_FLAG = "gcToolkitMacro";

/** User flag set once this GC has been given the hotbar slot. */
export const TOOLKIT_HOTBAR_FLAG = "gcToolkitHotbar";

/** The hotbar slot the macro takes. */
export const TOOLKIT_SLOT = 1;

export const TOOLKIT_MACRO_COMMAND = "game.system.api.openGmToolkit();";

/** Marks the world's copy of the Request a Roll macro. */
export const REQUEST_MACRO_FLAG = "gcRequestMacro";

/** User flag set once this GC has been given the Request a Roll slot. */
export const REQUEST_HOTBAR_FLAG = "gcRequestHotbar";

/** The hotbar slot Request a Roll takes, beside the toolkit. */
export const REQUEST_SLOT = 2;

export const REQUEST_MACRO_COMMAND = "game.system.api.openRollRequest();";

/** Core's d20 on a target: a roll against a DC. */
export const REQUEST_MACRO_IMAGE = "icons/svg/dice-target.svg";

/**
 * Give the world one of the GC's macros, once: a GC who deletes it keeps it
 * deleted. While it exists its script follows the system, and a GC's rename
 * or picture is kept. One still under a name the system has since dropped takes the new one.
 * @param {{flag: string, setting: string, command: string, name: string, img: string, oldNames?: string[]}} macro
 */
async function ensureGcMacro({ flag, setting, command, name, img, oldNames = [] }) {
	if (!isSeedingGM()) return;
	const existing = seededMacro(flag);
	if (existing && oldNames.includes(existing.name)) await existing.update({ name: t(name) });
	const created = await seedMacro({
		flag,
		seeded: getSetting(setting),
		command: () => command,
		data: () => ({ name: t(name), img })
	});
	if (created) await setSetting(setting, true);
}

/**
 * Put one of the GC's macros in their slot, once, moving whatever was there
 * along the bar. A GC who moves or removes it afterwards keeps it that way.
 * @param {{flag: string, hotbarFlag: string, slot: number, kept: number[]}} macro
 */
async function ensureGcHotbar({ flag, hotbarFlag, slot, kept }) {
	const user = game.user;
	if (!user.isGM || user.getFlag(SYSTEM_ID, hotbarFlag)) return;
	const macro = seededMacro(flag);
	if (!macro) return;

	const hotbar = placeInSlot(user.hotbar, macro.id, slot, kept);
	// Replaced whole, as assignHotbarMacro does, so emptied slots are removed rather than merged back.
	if (!deepEquals(hotbar, user.hotbar ?? {})) {
		await user.update({ hotbar }, { diff: false, recursive: false, noHook: true });
	}
	await user.setFlag(SYSTEM_ID, hotbarFlag, true);
}

/** Give the world Game Control macro, once. */
export const ensureToolkitMacro = () => ensureGcMacro({
	flag: TOOLKIT_MACRO_FLAG,
	setting: SETTINGS.toolkitMacroSeeded,
	command: TOOLKIT_MACRO_COMMAND,
	name: "spycraft.gmToolkit.name",
	img: GM_TOOLKIT_IMAGE,
	oldNames: OLD_NAMES
});

/** Put Game Control in each GC's slot 1, once. Import Book's slot stays free for it (module/importer/macro.js). */
export const ensureToolkitHotbar = () => ensureGcHotbar({
	flag: TOOLKIT_MACRO_FLAG,
	hotbarFlag: TOOLKIT_HOTBAR_FLAG,
	slot: TOOLKIT_SLOT,
	kept: [LAST_SLOT]
});

/** Give the world the Request a Roll macro, once. */
export const ensureRequestMacro = () => ensureGcMacro({
	flag: REQUEST_MACRO_FLAG,
	setting: SETTINGS.requestMacroSeeded,
	command: REQUEST_MACRO_COMMAND,
	name: "spycraft.rollRequest.appTitle",
	img: REQUEST_MACRO_IMAGE
});

/** Put Request a Roll in each GC's slot 2, once, keeping the toolkit's and Import Book's slots free. */
export const ensureRequestHotbar = () => ensureGcHotbar({
	flag: REQUEST_MACRO_FLAG,
	hotbarFlag: REQUEST_HOTBAR_FLAG,
	slot: REQUEST_SLOT,
	kept: [LAST_SLOT, TOOLKIT_SLOT]
});
