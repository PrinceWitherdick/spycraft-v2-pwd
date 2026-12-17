import { canonical } from "./canonical.js";

/**
 * The agent file's Special Actions, gathered by where they come from, with one action that two sources grant shown
 * once. Witty and Playboy each give the same charm (p23, p26): an agent with both has two uses a session, each source's
 * tracked on its own, as two classes' same-named abilities are (p31). The two copies do the same thing at the same time,
 * so the Field tab draws them as one button holding both counts, and pressing it spends a copy that has a use left.
 * Pure: no Foundry globals.
 */

/**
 * What an action rule does, without what says which source it's from (its ref, the source's name and kind, its id
 * there): two rules with the same key are copies of one action.
 * @param {object} rule A rule as the actor holds it (module/rules/feat-rules.js).
 * @returns {string}
 */
export function sameActionKey(rule) {
	const { ref: _ref, name: _name, baseName: _baseName, source: _source, id: _id, ...what } = rule ?? {};
	return canonical(what);
}

/**
 * Copies of one action as one button: the first copy's, its count the copies' together, pressing the first copy with a
 * use left, disabled only when none has one.
 * @param {{source: string, button: object}[]} copies
 * @returns {object}
 */
function mergeCopies(copies) {
	const sources = [...new Set(copies.map((copy) => copy.source))];
	const buttons = copies.map((copy) => copy.button);
	const refs = buttons.map((button) => button.ref);
	const ready = buttons.find((button) => !button.disabled) ?? buttons[0];
	const counted = buttons.every((button) => Number.isFinite(button.left) && Number.isFinite(button.max));
	const left = counted ? buttons.reduce((sum, button) => sum + button.left, 0) : undefined;
	const max = counted ? buttons.reduce((sum, button) => sum + button.max, 0) : undefined;
	return {
		...buttons[0],
		ref: ready.ref,
		disabled: buttons.every((button) => button.disabled),
		...(counted ? { left, max, uses: `${left}/${max}` } : {}),
		sources,
		refs
	};
}

/**
 * The Special Actions list's buttons by source, in the order given. A button with a `same` key that another source's
 * button shares is merged with it (mergeCopies) and goes in a group of its own, named for all its sources, where the
 * first of them stood. Each button comes back with `sources` (the names it's from) and `refs` (every copy's ref; `ref`
 * is the one to press).
 * @param {{source: string, buttons: object[]}[]} entries Each source's name and its buttons (ruleButtons).
 * @returns {{sources: string[], buttons: object[]}[]}
 */
export function groupActions(entries) {
	const copies = new Map();
	for (const { source, buttons } of entries ?? []) {
		for (const button of buttons ?? []) {
			const key = button.same ? `same:${button.same}` : `own:${copies.size}`;
			if (!copies.has(key)) copies.set(key, []);
			copies.get(key).push({ source, button });
		}
	}
	const groups = new Map();
	for (const list of copies.values()) {
		const button = mergeCopies(list);
		const key = canonical(button.sources);
		if (!groups.has(key)) groups.set(key, { sources: button.sources, buttons: [] });
		groups.get(key).buttons.push(button);
	}
	return [...groups.values()];
}
