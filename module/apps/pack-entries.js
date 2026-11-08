import { parseQualities } from "../rules/gear-codes.js";
import { PICKED_TYPES, defaultPickCategory, isPickable } from "../rules/gear.js";
import { packId } from "../system-id.js";

/**
 * Each compendium's entries, read once for each set of fields and types:
 * {name, entries} by name, fields and types. A change to a compendium reads it again.
 */
const packCache = new Map();

/**
 * A compendium's entries of some item or actor types, sorted by name.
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

/**
 * A compendium's document, picked from its index.
 * @param {string} name The compendium's name, as packId takes it.
 * @param {(index: object[]) => object|undefined} pick Finds the wanted index entry.
 * @returns {Promise<Document|null>}
 */
export async function packDocumentWhere(name, pick) {
	const pack = game.packs.get(packId(name));
	const entry = pack ? pick([...await pack.getIndex()]) : null;
	return entry ? (await pack.getDocument(entry._id)) ?? null : null;
}

/**
 * A compendium's document by its name.
 * @param {string} name The compendium's name, as packId takes it.
 * @param {string} entryName
 * @returns {Promise<Document|null>}
 */
export function packDocumentByName(name, entryName) {
	return packDocumentWhere(name, (index) => index.find((row) => row.name === entryName));
}

/**
 * The world's own items of some types that this user can see, shaped like packEntries' entries.
 * @param {string[]} types
 * @returns {{uuid: string, name: string, type: string, system: object}[]}
 */
export function worldEntries(types) {
	return game.items.filter((item) => types.includes(item.type) && item.visible)
		.map((item) => ({ uuid: item.uuid, name: item.name, type: item.type, system: item.system }));
}

/**
 * The compendiums gear picks come from. Upgrades and ammunition cost upgrades,
 * not picks (p214), so their compendium isn't one.
 */
const GEAR_PACKS = Object.freeze(["gear", "gadgets", "armor", "weapons", "vehicles"]);

/**
 * What a gear pick may take: the gear compendiums' items, and with `world`, the world's own the user can see.
 * @param {object} [options]
 * @param {boolean} [options.world=false]
 * @returns {Promise<{uuid: string, name: string, type: string, vehicle: boolean, caliber: number, category: string,
 *   qualities: string[]}[]>} `qualities` are the printed quality codes, such as INJ for Poison Basics' injector (p210).
 */
export async function pickCatalog({ world = false } = {}) {
	const fields = ["system.caliber", "system.category", "system.qualities"];
	const packs = await Promise.all(GEAR_PACKS.map((name) => packEntries(name, fields, PICKED_TYPES)));
	const own = world ? worldEntries(PICKED_TYPES) : [];
	return [...packs.flat(), ...own].filter(isPickable).map((entry) => ({
		uuid: entry.uuid,
		name: entry.name,
		type: entry.type,
		vehicle: entry.type === "vehicle",
		caliber: entry.system.caliber,
		category: defaultPickCategory(entry.type, entry.system.category),
		qualities: typeof entry.system.qualities === "string" ? parseQualities(entry.system.qualities).map((quality) => quality.code) : []
	}));
}

/** Called during init: forget a compendium's entries when one of its items or actors (the npcs compendium) changes. */
export function registerPackEntries() {
	for (const document of ["Item", "Actor"]) {
		for (const hook of [`create${document}`, `update${document}`, `delete${document}`]) {
			Hooks.on(hook, (entry) => {
				if (entry.pack) for (const [key, { name }] of packCache) if (entry.pack === packId(name)) packCache.delete(key);
			});
		}
	}
}
