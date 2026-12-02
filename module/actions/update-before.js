import { SYSTEM_ID } from "../system-id.js";

/**
 * Follow a document's updates with what it was before each. What's read before the update travels in the update's
 * options, so every client has it after; it's kept by the document's uuid, since a batch update hands every document
 * the same options.
 * @template T
 * @param {string} type The document's name, such as "Actor".
 * @param {string} name Tells this watch from others.
 * @param {(doc: foundry.abstract.Document, changes: object) => T|undefined} read What to keep, as the client making the
 *   update starts it, given the update's changes; undefined to leave the document alone.
 * @param {(doc: foundry.abstract.Document, before: T, userId: string, changes: object) => void} after Runs on every
 *   client.
 */
export function watchUpdate(type, name, read, after) {
	const key = `${SYSTEM_ID}Before${name}`;
	Hooks.on(`preUpdate${type}`, (doc, changes, options) => {
		const before = read(doc, changes);
		if (before !== undefined) (options[key] ??= {})[doc.uuid] = before;
	});
	Hooks.on(`update${type}`, (doc, changes, options, userId) => {
		const before = options[key]?.[doc.uuid];
		if (before !== undefined) after(doc, before, userId, changes);
	});
}
