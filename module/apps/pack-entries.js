import { packId } from "../system-id.js";

/**
 * Each compendium's entries, read once for each set of fields and types:
 * {name, entries} by name, fields and types. A change to a compendium reads it again.
 */
const packCache = new Map();

/**
 * A compendium's entries of some item types, sorted by name.
 * @param {string} name The compendium's name, as packId takes it.
 * @param {string[]} fields Index fields beyond the image.
 * @param {string[]} types
 * @returns {Promise<{uuid: string, name: string, img: string, type: string, system: object}[]>}
 */
export function packEntries(name, fields, types) {
	const key = JSON.stringify([name, fields, types]);
	if (!packCache.has(key)) {
		packCache.set(key, { name, entries: (async () => {
			const pack = game.packs.get(packId(name));
			if (!pack) return [];
			const index = await pack.getIndex({ fields: ["img", ...fields] });
			return [...index].filter((entry) => types.includes(entry.type))
				.map((entry) => ({ uuid: entry.uuid ?? pack.getUuid(entry._id), name: entry.name, img: entry.img, type: entry.type, system: entry.system ?? {} }))
				.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
		})() });
	}
	return packCache.get(key).entries;
}

/** Called during init: forget a compendium's entries when one of its items changes. */
export function registerPackEntries() {
	for (const hook of ["createItem", "updateItem", "deleteItem"]) {
		Hooks.on(hook, (item) => {
			if (item.pack) for (const [key, { name }] of packCache) if (item.pack === packId(name)) packCache.delete(key);
		});
	}
}
