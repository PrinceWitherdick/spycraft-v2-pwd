/**
 * What a gear pick works as, for the rules that single some out: computers,
 * software and jammers (p278–279), the resource picks (p283–284, p288,
 * p290), and the field gear of field-gear.js (p279, p285). The owner may say so on the item (`system.gearKind`); left blank, it's
 * read from the name as the packs print it, so items made before the field
 * existed keep working. Pure functions with no Foundry dependency. Page numbers
 * are PDF page indexes (printed page + 2).
 */

import { PROGRAM_KINDS, isComputer, isJammer, isSoftware, programKind } from "./electronics.js";
import { RESOURCE_KINDS, resourceKind } from "./resources.js";
import { SUPPORT_KINDS, supportKind } from "./resource-picks.js";
import { COVERT_KINDS, covertKind } from "./covert-gear.js";
import { FIELD_GEAR_KINDS, fieldGearKind } from "./field-gear.js";

/** The picks M43 plays: the resource picks of module/rules/resource-picks.js and the covert gear of covert-gear.js. */
const PICK_KINDS = Object.freeze([...SUPPORT_KINDS, ...COVERT_KINDS]);

/** The kinds a gear pick may be set to. Software that fights over a computer is a program kind of its own (p279). */
export const GEAR_KINDS = Object.freeze(["computer", "software", ...PROGRAM_KINDS, "jammer", ...RESOURCE_KINDS, ...PICK_KINDS, ...FIELD_GEAR_KINDS]);

/** The stored choices: blank reads the name, and "none" says it's none of them whatever its name. */
export const GEAR_KIND_CHOICES = Object.freeze(["", "none", ...GEAR_KINDS]);

/**
 * What a pick's name says it is (Table 4.9, p278–279, p283–290), or the field gear it is (p279, p285).
 * @param {string} name
 * @returns {string|null} One of GEAR_KINDS.
 */
export function kindFromName(name) {
	if (isComputer(name)) return "computer";
	if (isSoftware(name)) return programKind(name) ?? "software";
	if (isJammer(name)) return "jammer";
	return resourceKind(name) ?? supportKind(name) ?? covertKind(name) ?? fieldGearKind(name);
}

/**
 * What a gear pick works as: the kind entered, or else what its name says.
 * @param {string} stored The item's `gearKind`: "" reads the name.
 * @param {string} name
 * @returns {{itemKind: string, computer: boolean, software: boolean, programKind: string|null, jammer: boolean,
 *   resourceKind: string|null, pickKind: string|null}} `itemKind` is "" for none; `pickKind` is one of M43's kinds.
 */
export function gearKindOf(stored, name) {
	const kind = stored === "none" ? null : (GEAR_KINDS.includes(stored) ? stored : kindFromName(name));
	return {
		itemKind: kind ?? "",
		computer: kind === "computer",
		software: kind === "software" || PROGRAM_KINDS.includes(kind),
		programKind: PROGRAM_KINDS.includes(kind) ? kind : null,
		jammer: kind === "jammer",
		resourceKind: RESOURCE_KINDS.includes(kind) ? kind : null,
		pickKind: PICK_KINDS.includes(kind) ? kind : null
	};
}

/**
 * The kind to keep on a gear pick its owner renames (F-227): an item whose kind is read from its name, such as a cover
 * identity given the identity's own name (p288), keeps what its old name said, so renaming it never changes what it
 * works as. Nothing to keep when a kind is entered (now or by this change), or the new name says the same.
 * @param {object} input
 * @param {string} input.stored   The item's `gearKind` before the change.
 * @param {string|undefined} input.changed The `gearKind` the change writes, if any.
 * @param {string} input.from     The old name.
 * @param {string} input.to       The new name.
 * @returns {string|null} The kind to write into `gearKind`, or null to leave it.
 */
export function keptKind({ stored, changed, from, to }) {
	if (stored || changed || from === to) return null;
	const old = kindFromName(from);
	return old && kindFromName(to) !== old ? old : null;
}
