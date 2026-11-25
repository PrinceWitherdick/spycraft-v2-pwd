/**
 * Pins on the agent file's rail (docs/plans/m148-m154-agent-file.md, M153): the skills, weapons and actions a player
 * keeps in sight on every tab. A pin is `{ kind, ref }`: a skill's key (or "knowledge"), an item's id, or a rule
 * button's ref. Pure: no Foundry globals.
 */

/** What can be pinned. */
export const PIN_KINDS = Object.freeze(["skill", "item", "action"]);

/** The most pins a rail holds. */
export const PIN_CAP = 12;

/** The Knowledge check's pin ref: it's rolled like a skill but isn't one of SKILLS. */
export const KNOWLEDGE_PIN = "knowledge";

/**
 * Whether two pins are the same.
 * @param {{kind: string, ref: string}} a
 * @param {{kind: string, ref: string}} b
 * @returns {boolean}
 */
const samePin = (a, b) => a.kind === b.kind && a.ref === b.ref;

/**
 * Whether a pin is in a list.
 * @param {{kind: string, ref: string}[]} pins
 * @param {{kind: string, ref: string}} pin
 * @returns {boolean}
 */
export const isPinned = (pins, pin) => (pins ?? []).some((entry) => samePin(entry, pin));

/**
 * The pins with one taken off if it's there, or put on the end if it isn't and there's room.
 * @param {{kind: string, ref: string}[]} pins
 * @param {{kind: string, ref: string}} pin
 * @returns {{pins: {kind: string, ref: string}[], full: boolean}} The new list, and whether it was full so the pin
 *   couldn't go on.
 */
export function togglePin(pins, pin) {
	const list = (pins ?? []).map(({ kind, ref }) => ({ kind, ref }));
	if (isPinned(list, pin)) return { pins: list.filter((entry) => !samePin(entry, pin)), full: false };
	if (!PIN_KINDS.includes(pin.kind) || !pin.ref) return { pins: list, full: false };
	if (list.length >= PIN_CAP) return { pins: list, full: true };
	return { pins: [...list, { kind: pin.kind, ref: pin.ref }], full: false };
}

/**
 * The pins whose target is still there, each once, at most PIN_CAP: a deleted weapon, a skill key that's gone or a
 * feat no longer held takes its pin with it.
 * @param {{kind: string, ref: string}[]} pins
 * @param {{skills?: Iterable<string>, itemIds?: Iterable<string>, refs?: Iterable<string>}} targets What's there now.
 * @returns {{kind: string, ref: string}[]}
 */
export function prunePins(pins, { skills = [], itemIds = [], refs = [] } = {}) {
	const there = { skill: new Set(skills), item: new Set(itemIds), action: new Set(refs) };
	const kept = [];
	for (const pin of pins ?? []) {
		if (!there[pin.kind]?.has(pin.ref) || isPinned(kept, pin)) continue;
		kept.push({ kind: pin.kind, ref: pin.ref });
		if (kept.length === PIN_CAP) break;
	}
	return kept;
}
