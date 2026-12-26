/** The world as a run of the tutorial has to leave it, for the `tutorial` and `tutorial-group` batches. */
import { SETTINGS } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/**
 * What a run mustn't change: which documents there are, the active scene, each user's character and flags, and the
 * system's world settings but the run's own.
 */
export function worldNow() {
	const ids = (collection) => collection.map((document) => document.id).sort();
	const settings = game.settings.storage.get("world").contents.filter(({ key }) => key.startsWith(`${SYSTEM_ID}.`) && key !== `${SYSTEM_ID}.${SETTINGS.tutorialRun}`);
	return {
		...Object.fromEntries(["actors", "scenes", "journal", "folders", "combats", "messages"].map((name) => [name, ids(game[name])])),
		active: game.scenes.active?.id ?? null,
		users: Object.fromEntries(game.users.map((user) => [user.id, { character: user._source.character ?? null, place: user.flags?.[SYSTEM_ID]?.tutorialPlace ?? null }])),
		settings: Object.fromEntries(settings.map(({ key, value }) => [key, JSON.stringify(value)]).sort(([a], [b]) => a.localeCompare(b)))
	};
}
