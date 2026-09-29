import { SYSTEM_ID } from "./system-id.js";

/**
 * The world macros the system gives the GM: the Import Book macro
 * (module/importer/macro.js) and the test macros (module/test-macros.js).
 */

/**
 * Whether this client is the one to seed the world's macros: only the active
 * GM does, so two GMs never both create them.
 * @returns {boolean}
 */
export const isSeedingGM = () => game.user.isGM && game.users.activeGM?.id === game.user.id;

/**
 * @param {string} flag
 * @param {*} [value=true]
 * @returns {Macro|undefined} The world's copy of a macro seedMacro gives it.
 */
export const seededMacro = (flag, value = true) => game.macros.find((macro) => macro.getFlag(SYSTEM_ID, flag) === value);

/**
 * Give the world a macro, once: a GM who deletes it keeps it deleted. While
 * it exists its script follows the system's, and a GM's rename, picture or
 * folder is kept.
 * @param {object} options
 * @param {string} options.flag       The system flag that marks the world's copy.
 * @param {*} [options.value=true]    The flag's value for this macro.
 * @param {boolean} options.seeded    Whether the world has been given it before.
 * @param {() => string|Promise<string>} options.command The script; "" when there's none to give.
 * @param {() => object|Promise<object>} options.data    A new macro's other fields.
 * @returns {Promise<boolean>} Whether it was created, for the caller to record as seeded.
 */
export async function seedMacro({ flag, value = true, seeded, command, data }) {
	const existing = seededMacro(flag, value);
	if (!existing && seeded) return false;
	const script = await command();
	if (!script) return false;

	if (existing) {
		if (existing.command !== script) await existing.update({ command: script });
		return false;
	}
	await CONFIG.Macro.documentClass.create({
		type: "script",
		scope: "global",
		...await data(),
		command: script,
		flags: { [SYSTEM_ID]: { [flag]: value } }
	});
	return true;
}
