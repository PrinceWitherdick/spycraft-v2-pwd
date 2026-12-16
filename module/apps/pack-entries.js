import { EXPANSIONS } from "../rules/books.js";
import { itemSize, parseQualities, parseSizeHands, parseSizeName } from "../rules/gear-codes.js";
import { gearKindOf } from "../rules/gear-kinds.js";
import { PICKED_TYPES, defaultPickCategory, isPickable } from "../rules/gear.js";
import { parseStandingCost } from "../rules/wealth.js";
import { ARMOR_TABLE, assemblyService, assemblyTable } from "../rules/workbench.js";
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
 * @returns {Promise<{uuid: string, name: string, img: string, type: string, system: object, folder: string|null}[]>}
 *   `folder` is the entry's folder id in the compendium, if any.
 */
export function packEntries(name, fields, types) {
	const key = JSON.stringify([name, fields, types]);
	if (!packCache.has(key)) {
		packCache.set(key, { name, entries: (async () => {
			const pack = game.packs.get(packId(name));
			if (!pack) return [];
			const index = await pack.getIndex({ fields: ["img", ...fields] });
			return [...index].filter((entry) => types.includes(entry.type))
				.map((entry) => ({
					uuid: entry.uuid ?? pack.getUuid(entry._id), name: entry.name, img: entry.img, type: entry.type, system: entry.system ?? {},
					folder: entry.folder ?? null
				}))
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
 * @returns {{uuid: string, name: string, img: string, type: string, system: object}[]}
 */
export function worldEntries(types) {
	return game.items.filter((item) => types.includes(item.type) && item.visible)
		.map((item) => ({ uuid: item.uuid, name: item.name, img: item.img, type: item.type, system: item.system }));
}

/**
 * The compendiums gear picks come from. Upgrades and ammunition cost upgrades,
 * not picks (p214), so their compendium isn't one.
 */
const GEAR_PACKS = Object.freeze(["gear", "gadgets", "armor", "weapons", "vehicles"]);

/**
 * What a gear pick may take: the gear compendiums' items, and with `world`, the world's own the user can see. What only
 * Reputation or Net Worth buys (p227) is no pick's to take, so it's left out; `standing` asks for those alone, each with
 * its cost (M120).
 * @param {object} [options]
 * @param {boolean} [options.world=false]
 * @param {string[]} [options.fields] More index fields, kept in each entry's `system` (the gear picker's rows read them).
 * @param {boolean} [options.standing=false] List only what Reputation or Net Worth alone buys, with `standingCost`
 *   ({reputation, netWorth}, module/rules/wealth.js parseStandingCost).
 * @returns {Promise<{uuid: string, name: string, img: string, type: string, system: object, world: boolean, vehicle: boolean,
 *   caliber: number, category: string, qualities: string[]}[]>} `qualities` are the printed quality codes, such as INJ for
 *   Poison Basics' injector (p210). `system` is the index's, or the world item's own.
 */
export async function pickCatalog({ world = false, fields: more = [], standing = false } = {}) {
	const fields = [...new Set(["system.caliber", "system.category", "system.qualities", "system.gearKind", "system.reputationOnly", "system.reputation", ...more])];
	const packs = await Promise.all(GEAR_PACKS.map((name) => packEntries(name, fields, PICKED_TYPES)));
	const own = world ? worldEntries(PICKED_TYPES).map((entry) => ({ ...entry, world: true })) : [];
	return [...packs.flat(), ...own].filter(isPickable).filter((entry) => Boolean(entry.system.reputationOnly) === Boolean(standing)).map((entry) => ({
		uuid: entry.uuid,
		name: entry.name,
		img: entry.img,
		type: entry.type,
		system: entry.system,
		world: Boolean(entry.world),
		vehicle: entry.type === "vehicle",
		caliber: entry.system.caliber,
		category: defaultPickCategory(entry.type, entry.system.category),
		// What it works as, for picks that bring only some kinds (Sources, p47; module/rules/back-channels.js).
		gearKind: entry.system.gearKind ?? "",
		qualities: typeof entry.system.qualities === "string" ? parseQualities(entry.system.qualities).map((quality) => quality.code) : [],
		...(standing ? { standingCost: parseStandingCost(entry.system.reputation) } : {})
	}));
}

/** The compendiums whose gear tables Assembly builds from (p77): Mechanisms need a Housing, so the gadgets aren't one. */
const ASSEMBLY_PACKS = Object.freeze(["gear", "armor", "weapons", "vehicles"]);

/**
 * What Assembly may build (Inventor, p77; M93): each gear compendium's picks with the gear table of Table 4.7 they're
 * listed on (p225; F-320, module/rules/workbench.js assemblyTable): the first folder that isn't a Caliber's, a Grade's,
 * the Reputation-only list's or a supplement's; the armor is one table, and a supplement's weapon in a Caliber folder
 * alone joins its category's table. What comes with other picks is on no table. Its Size is read as the item tables
 * print it, a vehicle's "L (2×4)" too (F-319), and a pick with none that's a service or a place is marked `service`.
 * @returns {Promise<{uuid: string, name: string, type: string, caliber: number, size: string, service: boolean, table: string}[]>}
 *   `size` is a Size letter, or "" when the entry has none.
 */
export async function assemblyCatalog() {
	const fields = ["folder", "system.caliber", "system.category", "system.sizeHands", "system.size", "system.reputationOnly", "system.gearKind"];
	const supplements = EXPANSIONS.map((book) => book.short);
	const lists = await Promise.all(ASSEMBLY_PACKS.map(async (name) => {
		const pack = game.packs.get(packId(name));
		if (!pack) return [];
		const entries = await packEntries(name, fields, PICKED_TYPES);
		const folderOf = (id) => (typeof id === "string" ? pack.folders?.get(id) ?? null : id ?? null);
		const pathOf = (id) => {
			const path = [];
			for (let folder = folderOf(id); folder; folder = folderOf(folder.folder)) path.unshift(folder.name);
			return path;
		};
		const fallback = name === "armor" ? ARMOR_TABLE : "";
		// What only Reputation or Net Worth buys isn't a gear pick to build (p227; M120).
		return entries.filter(isPickable).filter((entry) => !entry.system.reputationOnly).map((entry) => {
			const kind = gearKindOf(entry.system.gearKind ?? "", entry.name);
			return {
				uuid: entry.uuid, name: entry.name, type: entry.type, caliber: Number(entry.system.caliber) || 1, category: entry.system.category ?? "",
				size: itemSize(entry) || parseSizeHands(entry.system.sizeHands).size || parseSizeName(entry.system.size),
				service: assemblyService({ type: entry.type, category: entry.system.category, resourceKind: kind.resourceKind, pickKind: kind.pickKind }),
				table: assemblyTable(pathOf(entry.folder), { supplements, fallback })
			};
		});
	}));
	// A supplement's weapon with no category folder joins the table its category's weapons are on.
	const byCategory = new Map(lists.flat().filter((entry) => entry.type === "weapon" && entry.table).map((entry) => [entry.category, entry.table]));
	const all = lists.flat().map((entry) => (entry.table || entry.type !== "weapon" ? entry : { ...entry, table: byCategory.get(entry.category) ?? null }))
		.filter((entry) => entry.table);
	const { compare } = new Intl.Collator(game.i18n.lang);
	return all.sort((a, b) => compare(a.table, b.table) || b.caliber - a.caliber || compare(a.name, b.name));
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
