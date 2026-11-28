import { t } from "./i18n.js";
import { isSeedingGM, seedMacro, seededMacro } from "./macros.js";
import { SETTINGS, getSetting, setSetting } from "./settings.js";
import { SYSTEM_ID, SYSTEM_PATH } from "./system-id.js";

/**
 * The GM's test macros, kept in the Macro Directory's "For Testing Purposes"
 * folder as Stonetop keeps its own, and never put on the hotbar. Each one's
 * script is a file in tests/macros, read when the world loads so that file
 * stays the only copy.
 *
 * Every world's GC is given them (Alex's call, 2026-11-27): there is no
 * setting. They're out of players' reach, since they delete and rebuild
 * actors, and one a GC deletes stays deleted.
 */

/** Marks a world macro as one of these; the value is its key below. */
export const TEST_MACRO_FLAG = "testMacro";

export const TEST_MACRO_IMG = `${SYSTEM_PATH}/assets/icons/macros/test-only.svg`;

export const TEST_MACROS = Object.freeze([
	{ key: "level5Agents", name: "spycraft.testMacros.level5Agents", src: `${SYSTEM_PATH}/tests/macros/level-5-agents.js` }
]);

/**
 * @param {string} src
 * @returns {Promise<string>} The script, or "" when the file can't be read.
 */
async function readScript(src) {
	try {
		// Not from the browser's cache, so an edited script reaches the macro on the next load.
		const response = await fetch(foundry.utils.getRoute(src), { cache: "no-store" });
		return response.ok ? (await response.text()).trim() : "";
	} catch {
		return "";
	}
}

/** @returns {Promise<Folder>} The folder the macros live in, made if the world hasn't it. */
async function testFolder() {
	const name = t("spycraft.testMacros.folder");
	return game.folders.find((folder) => folder.type === "Macro" && folder.name === name) ?? CONFIG.Folder.documentClass.create({ name, type: "Macro" });
}

/**
 * Whether a macro came from this system's compendiums, or wears the test macros' icon, as only
 * a copy of one would. A GC's own macro that happens to share a name is neither.
 * @param {Macro} macro
 * @returns {boolean}
 */
const fromSystem = (macro) => macro.img === TEST_MACRO_IMG
	|| String(macro._stats?.compendiumSource ?? "").startsWith(`Compendium.${SYSTEM_ID}.`);

/**
 * Mark a test macro imported from the Macros compendium before its entry carried the flag, so
 * its script follows the file like a given one's. A world that has a marked copy is left alone.
 */
async function adoptImportedCopies() {
	for (const { key, name } of TEST_MACROS) {
		if (seededMacro(TEST_MACRO_FLAG, key)) continue;
		const copy = game.macros.find((macro) => macro.type === "script" && macro.name === t(name)
			&& !macro.getFlag(SYSTEM_ID, TEST_MACRO_FLAG) && fromSystem(macro));
		if (copy) await copy.setFlag(SYSTEM_ID, TEST_MACRO_FLAG, key);
	}
}

/**
 * Give the world each test macro, once: a GC who deletes one keeps it
 * deleted. While it exists its script follows the file. Players get no
 * access, since running one deletes and rebuilds its test actors. Only the
 * active GC does this, so two GCs never both create them. A release without
 * the tests folder has no scripts, and so gives nothing.
 */
export async function ensureTestMacros() {
	if (!isSeedingGM()) return;

	await adoptImportedCopies();
	const seeded = getSetting(SETTINGS.testMacrosSeeded);
	for (const { key, name, src } of TEST_MACROS) {
		const created = await seedMacro({
			flag: TEST_MACRO_FLAG,
			value: key,
			seeded: seeded.includes(key),
			command: () => readScript(src),
			data: async () => ({
				name: t(name),
				img: TEST_MACRO_IMG,
				folder: (await testFolder()).id,
				ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE }
			})
		});
		if (!created) continue;
		seeded.push(key);
		await setSetting(SETTINGS.testMacrosSeeded, seeded);
	}
}

/** Called during init. */
export function registerTestMacros() {
	Hooks.once("ready", () => ensureTestMacros());
}
