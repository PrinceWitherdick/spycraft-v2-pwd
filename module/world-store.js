import { SYSTEM_ID } from "./system-id.js";
import { deletionEntry } from "./foundry-compat.js";

/**
 * The large world state (conflicts, intel, the mission ledger and log, codes and
 * inventions) lives in the flags of one hidden JournalEntry rather than in world
 * settings. A setting is sent whole to every client each time it changes, while
 * a document update carries only what changed: storeChanges works that out, with
 * deletions for whatever went.
 *
 * Flags can't hold every value a setting could: update keys are split at dots,
 * and arrays are replaced whole. So each value is stored encoded. Keys are
 * escaped, and arrays become objects keyed by index, with their length under LIST.
 * settings.js routes these keys here, so getSetting and setSetting work as before.
 */

/** The keys kept here, with the value each has before anything's stored. */
export const STORE_DEFAULTS = Object.freeze({
	conflicts: {},
	intel: { log: [], effects: [] },
	mission: {},
	missionLog: [],
	codes: {},
	inventions: { contagions: {} },
	intelPhaseBoard: {},
	intelFiles: { files: {} }
});

/** @param {string} key */
export const isStoreKey = (key) => Object.hasOwn(STORE_DEFAULTS, key);

/** The flag marking the store's JournalEntry, and the one holding the values. */
const MARK_FLAG = "worldStore";
const DATA_FLAG = "store";

/** The key an encoded array keeps its length under. Real keys starting with "_" are escaped, so it can't clash. */
const LIST = "__list";

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Escapes what an update key can't hold: dots, a leading operator or underscore, and the escape itself. */
const escapeKey = (key) => key.replace(/%/g, "%25").replace(/\./g, "%2E").replace(/^[-=_]/, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
const unescapeKey = (key) => key.replace(/%(2E|2D|3D|5F|25)/g, (_match, code) => String.fromCharCode(parseInt(code, 16)));

/**
 * @param {*} value Any value a setting could hold. It's read as JSON would be, as a setting is.
 * @returns {*} The value as the store's flags keep it.
 */
export function encode(value) {
	const plain = value === undefined ? undefined : JSON.parse(JSON.stringify(value));
	const walk = (entry) => {
		if (Array.isArray(entry)) return { [LIST]: entry.length, ...Object.fromEntries(entry.map((item, index) => [String(index), walk(item)])) };
		if (isObject(entry)) return Object.fromEntries(Object.entries(entry).map(([key, item]) => [escapeKey(key), walk(item)]));
		return entry;
	};
	return walk(plain);
}

/**
 * @param {*} value A value as the store's flags keep it.
 * @returns {*} The value as it was given to encode.
 */
export function decode(value) {
	if (!isObject(value)) return value;
	// An index with no entry is a hole two writes from one base left: it's dropped, not read as null (M157).
	if (typeof value[LIST] === "number") {
		return Array.from({ length: value[LIST] }, (_item, index) => String(index)).filter((index) => Object.hasOwn(value, index)).map((index) => decode(value[index]));
	}
	return Object.fromEntries(Object.entries(value).map(([key, item]) => [unescapeKey(key), decode(item)]));
}

/**
 * The update that turns one encoded value into another, touching only what differs.
 * @param {*} before The value stored now.
 * @param {*} after The value wanted.
 * @param {(key: string) => [string, *]} remove Makes the entry that deletes a key (module/foundry-compat.js deletionEntry):
 *   v14's operator under the key, v13's `-=key` with null.
 * @returns {*} An object of changes ({} when nothing changed), or `after` itself when it isn't an object over an object.
 */
export function storeChanges(before, after, remove) {
	if (!isObject(before) || !isObject(after)) return after;
	const changes = {};
	for (const [key, value] of Object.entries(after)) {
		if (!Object.hasOwn(before, key)) changes[key] = value;
		else if (isObject(value) && isObject(before[key])) {
			const inner = storeChanges(before[key], value, remove);
			if (Object.keys(inner).length) changes[key] = inner;
		} else if (!Object.is(value, before[key])) changes[key] = value;
	}
	for (const key of Object.keys(before)) {
		if (Object.hasOwn(after, key)) continue;
		const [deleting, value] = remove(key);
		changes[deleting] = value;
	}
	return changes;
}

// ---------- The store's document ----------

/**
 * Whether a document is the store's JournalEntry, by its marker flag.
 * @param {foundry.abstract.Document} document
 * @returns {boolean}
 */
export const isStoreEntry = (document) => Boolean(document.flags?.[SYSTEM_ID]?.[MARK_FLAG]);

/** @returns {JournalEntry|undefined} */
export const storeEntry = () => game.journal?.find(isStoreEntry);

/** Decoded values, until the store's document next changes. */
const cache = new Map();

/** The settings these keys were kept in, read until the store exists, and copied into it then. */
const legacyValue = (key) => {
	try {
		return game.settings.get(SYSTEM_ID, key);
	} catch {
		return undefined;
	}
};

/**
 * @param {string} key One of STORE_DEFAULTS.
 * @returns {*} The stored value. Shared, as a setting's is: copy it before changing it.
 */
export function getStored(key) {
	const entry = storeEntry();
	if (!entry) return legacyValue(key) ?? foundry.utils.deepClone(STORE_DEFAULTS[key]);
	if (!cache.has(key)) {
		const raw = entry.flags[SYSTEM_ID][DATA_FLAG]?.[key];
		cache.set(key, raw === undefined ? foundry.utils.deepClone(STORE_DEFAULTS[key]) : decode(raw));
	}
	return cache.get(key);
}

let creating = null;

/**
 * The store's document, made by the GC's client the first time it's needed. The values from the settings these keys
 * used to live in move into it, and the settings go back to their defaults.
 * @returns {Promise<JournalEntry>}
 */
export function ensureStore() {
	const existing = storeEntry();
	if (existing) return Promise.resolve(existing);
	creating ??= (async () => {
		const legacy = Object.fromEntries(Object.keys(STORE_DEFAULTS).map((key) => [key, legacyValue(key) ?? STORE_DEFAULTS[key]]));
		const entry = await CONFIG.JournalEntry.documentClass.create({
			name: game.i18n.localize("spycraft.worldStore.name"),
			ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
			flags: { [SYSTEM_ID]: { [MARK_FLAG]: true, [DATA_FLAG]: Object.fromEntries(Object.entries(legacy).map(([key, value]) => [key, encode(value)])) } }
		});
		for (const key of Object.keys(STORE_DEFAULTS)) {
			const setting = game.settings.settings.get(`${SYSTEM_ID}.${key}`);
			if (setting && !foundry.utils.objectsEqual({ value: legacyValue(key) }, { value: setting.default })) {
				await game.settings.set(SYSTEM_ID, key, foundry.utils.deepClone(setting.default));
			}
		}
		return entry;
	})().finally(() => {
		creating = null;
	});
	return creating;
}

/**
 * @param {string} key One of STORE_DEFAULTS.
 * @param {*} value
 * @returns {Promise<*>} The value, as setting a setting returns it.
 */
export async function setStored(key, value) {
	const entry = await ensureStore();
	const before = entry._source.flags?.[SYSTEM_ID]?.[DATA_FLAG]?.[key];
	const changes = storeChanges(before, encode(value), deletionEntry);
	if (isObject(changes) && !Object.keys(changes).length) return value;
	await entry.update({ flags: { [SYSTEM_ID]: { [DATA_FLAG]: { [key]: changes } } } });
	return value;
}

/**
 * Keep the cache current and tell each client what changed, as the settings' onChange did.
 * @param {Record<string, (value: *) => void>} onChange By key.
 */
export function registerStoreHooks(onChange) {
	const changedKeys = (changed) => {
		const data = changed?.flags?.[SYSTEM_ID]?.[DATA_FLAG];
		return data ? Object.keys(data).filter(isStoreKey) : [];
	};
	const announce = (keys) => {
		for (const key of keys) onChange[key]?.(getStored(key));
	};
	Hooks.on("createJournalEntry", (entry) => {
		if (!isStoreEntry(entry)) return;
		cache.clear();
		announce(Object.keys(STORE_DEFAULTS));
	});
	Hooks.on("updateJournalEntry", (entry, changed) => {
		if (!isStoreEntry(entry)) return;
		const keys = changedKeys(changed);
		for (const key of keys) cache.delete(key);
		announce(keys);
	});
	Hooks.on("deleteJournalEntry", (entry) => {
		if (!isStoreEntry(entry)) return;
		cache.clear();
		announce(Object.keys(STORE_DEFAULTS));
	});
	// The store is the system's, not a journal: it stays out of the Journal sidebar.
	Hooks.on("renderJournalDirectory", (_app, html) => {
		const entry = storeEntry();
		if (entry) html.querySelector?.(`[data-entry-id="${entry.id}"]`)?.remove();
	});
	// The active GC makes the store, moving what the settings held, so the first write doesn't have to.
	Hooks.once("ready", () => {
		if (game.user === game.users.activeGM) ensureStore();
	});
}
