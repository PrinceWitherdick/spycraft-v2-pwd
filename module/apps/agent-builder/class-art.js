import { bookTextFor } from "../../importer/book-text.js";

/**
 * The book's picture of a class, for the builder's class cards and the chosen
 * class's header, when the GC's import saved one (savePortraits in
 * module/importer/book-text.js). The picture lives in the world's Data folder,
 * never in the system; without an import a class keeps its icon.
 *
 * A catalog entry is known by its uuid, a class on the draft by the entry it
 * was copied from: bookKey reads both off the compendium source.
 * @param {{uuid?: string, _stats?: {compendiumSource?: string}}|null|undefined} cls
 * @returns {Promise<string|null>} The picture's path, or null.
 */
export async function classArt(cls) {
	if (!cls) return null;
	const item = cls._stats?.compendiumSource || cls.pack ? cls : { _stats: { compendiumSource: cls.uuid ?? "" } };
	return (await bookTextFor(item))?.art ?? null;
}

/**
 * The draft's first class and its book picture, for the description step's portrait tick and the agent it makes. Never
 * when gaining a level.
 * @param {object} app The Agent Builder.
 * @returns {Promise<{first: object|undefined, art: string|null}>}
 */
export async function firstClassArt(app) {
	if (app.mode === "level") return { first: undefined, art: null };
	const first = app.draft.items.find((item) => item._id === app.draft.system.advancement?.[0]?.class);
	return { first, art: await classArt(first) };
}

/**
 * What a class card or header draws: the book's picture when there is one (`art` says so), else the class's icon.
 * @param {{img?: string}} cls
 * @returns {Promise<{img: string|undefined, art: boolean}>}
 */
export async function classImage(cls) {
	const art = await classArt(cls);
	return { img: art ?? cls?.img, art: Boolean(art) };
}
