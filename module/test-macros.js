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
 * They delete and rebuild actors, so a world only gets them once the GC turns
 * on the Test macros setting, and turning it off takes them away again. A
 * campaign world never sees them unless someone asks.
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

/** @returns {Folder|undefined} The folder the macros live in, if the world has it. */
const findTestFolder = () => game.folders.find((folder) => folder.type === "Macro" && folder.name === t("spycraft.testMacros.folder"));

/** @returns {Promise<Folder>} The folder the macros live in. */
async function testFolder() {
	return findTestFolder() ?? CONFIG.Folder.documentClass.create({ name: t("spycraft.testMacros.folder"), type: "Macro" });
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
 * Give the world each test macro, once, while the Test macros setting is on:
 * a GM who deletes one keeps it deleted. While it exists its script follows
 * the file, even with the setting off, since a world given one before the
 * setting existed still has it. Players get no access, since running one
 * deletes and rebuilds its test actors. Only the active GM does this, so two
 * GMs never both create them.
 * @param {object} [options]
 * @param {boolean} [options.notify=false] Say so when a script can't be read, as when the setting is just turned on.
 */
export async function ensureTestMacros({ notify = false } = {}) {
	if (!isSeedingGM()) return;

	await adoptImportedCopies();
	const on = getSetting(SETTINGS.testMacros);
	const seeded = getSetting(SETTINGS.testMacrosSeeded);
	let unread = false;
	for (const { key, name, src } of TEST_MACROS) {
		if (!on && !seededMacro(TEST_MACRO_FLAG, key)) continue;
		const created = await seedMacro({
			flag: TEST_MACRO_FLAG,
			value: key,
			seeded: seeded.includes(key),
			command: async () => {
				const script = await readScript(src);
				unread ||= !script;
				return script;
			},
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
	// A release without the tests folder has no scripts to give.
	if (unread && notify) ui.notifications.warn(t("spycraft.testMacros.missing"));
}

/**
 * Take the test macros out of the world, and their folder once it's empty.
 * They're forgotten as given, so turning the setting on again gives them back.
 */
export async function removeTestMacros() {
	if (!isSeedingGM()) return;
	const ids = game.macros.filter((macro) => macro.getFlag(SYSTEM_ID, TEST_MACRO_FLAG)).map((macro) => macro.id);
	if (ids.length) await CONFIG.Macro.documentClass.deleteDocuments(ids);
	const folder = findTestFolder();
	if (folder && !game.macros.some((macro) => macro.folder?.id === folder.id)) await folder.delete();
	await setSetting(SETTINGS.testMacrosSeeded, []);
}

/** Called during init. */
export function registerTestMacros() {
	game.settings.register(SYSTEM_ID, SETTINGS.testMacros, {
		name: "spycraft.settings.testMacros.name",
		hint: "spycraft.settings.testMacros.hint",
		scope: "world",
		config: true,
		restricted: true,
		type: Boolean,
		default: false,
		onChange: (on) => (on ? ensureTestMacros({ notify: true }) : removeTestMacros())
	});
	Hooks.once("ready", () => ensureTestMacros());
}
