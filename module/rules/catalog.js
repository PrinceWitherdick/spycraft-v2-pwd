/**
 * The catalog browser's lists and filtering (module/apps/CatalogBrowser.js), after Stonetop's
 * catalogue browser. No Foundry globals, so what a viewer sees can be tested without a game.
 *
 * A ROW carries `facets`: `{ groupKey: value }`, or `{ groupKey: [values] }` for an entry that
 * sits under several at once. A GROUP names a filter: `{ key, chips: [{ key, label }] }`, drawn as
 * buttons or, with `select: true`, as a dropdown. ACTIVE is `{ groupKey: chipKey }`; "" or a
 * missing key leaves that group unfiltered, so a chip key may never be "".
 */

/**
 * The browser's tabs, in order. `packs` maps each compendium to the document types taken from it;
 * `worldTypes` are the types taken from the world's own documents, a GC's homebrew and copies
 * dragged out of the packs. A `gcOnly` list holds the GC's material and is hidden from players.
 */
export const CATALOG_SOURCES = Object.freeze([
	{ key: "weapons", icon: "fa-solid fa-gun", documentName: "Item", packs: { weapons: ["weapon"] }, worldTypes: ["weapon"] },
	{ key: "armor", icon: "fa-solid fa-shield-halved", documentName: "Item", packs: { armor: ["armor"] }, worldTypes: ["armor"] },
	{
		key: "gear",
		icon: "fa-solid fa-toolbox",
		documentName: "Item",
		packs: { gear: ["gear", "kit"], gadgets: ["mechanism"] },
		worldTypes: ["gear", "kit", "mechanism"]
	},
	{ key: "vehicles", icon: "fa-solid fa-car-side", documentName: "Item", packs: { vehicles: ["vehicle"] }, worldTypes: ["vehicle"] },
	{
		key: "upgrades",
		icon: "fa-solid fa-screwdriver-wrench",
		documentName: "Item",
		// The vehicle weapons are weapons, but they're bought as vehicle upgrades (p248).
		packs: { upgrades: ["upgrade", "ammunition", "weapon"] },
		worldTypes: ["upgrade", "ammunition"]
	},
	{ key: "feats", icon: "fa-solid fa-star", documentName: "Item", packs: { feats: ["feat"] }, worldTypes: ["feat"] },
	{
		key: "origins",
		icon: "fa-solid fa-id-badge",
		documentName: "Item",
		packs: { classes: ["class"], talents: ["talent"], specialties: ["specialty"] },
		worldTypes: ["class", "talent", "specialty"]
	},
	{ key: "npcs", icon: "fa-solid fa-user-secret", documentName: "Actor", packs: { npcs: ["npc"] }, worldTypes: ["npc"], gcOnly: true },
	{
		key: "agencies",
		icon: "fa-solid fa-building-flag",
		documentName: "Actor",
		packs: { organizations: ["organization"] },
		worldTypes: ["organization"],
		gcOnly: true
	}
]);

/**
 * @param {string} key
 * @returns {object|undefined} The catalog list with that key.
 */
export const catalogSource = (key) => CATALOG_SOURCES.find((source) => source.key === key);

/**
 * The list a world document belongs in, if any.
 * @param {string} documentName "Item" or "Actor".
 * @param {string} type
 * @returns {object|undefined}
 */
export const sourceForType = (documentName, type) =>
	CATALOG_SOURCES.find((source) => source.documentName === documentName && source.worldTypes.includes(type));

/** Whether one row carries `chipKey` in the group `groupKey`. */
export function rowMatchesChip(row, groupKey, chipKey) {
	const value = row?.facets?.[groupKey];
	return Array.isArray(value) ? value.includes(chipKey) : value === chipKey;
}

/**
 * Whether the chosen filters hide a row. Groups combine with AND; a group with nothing chosen
 * hides nothing.
 */
export function isRowHidden(row, active = {}) {
	return Object.entries(active).some(([groupKey, chipKey]) => chipKey && !rowMatchesChip(row, groupKey, chipKey));
}

/**
 * Choose a chip, or clear it if it was already chosen. One chip per group, so no group needs an
 * "Any" chip.
 * @returns {object} The new ACTIVE map; the one passed in is left alone.
 */
export function toggleChip(active, groupKey, chipKey) {
	return { ...active, [groupKey]: active[groupKey] === chipKey ? "" : chipKey };
}

/**
 * The groups ready to draw: each chip marked chosen or not, with how many rows it holds. The
 * counts are of every row, not of what the other filters leave, so a chip says the same thing
 * whichever order the filters were chosen in. Chips that hold nothing are dropped, and so is a
 * group left with fewer than two, which couldn't narrow the list.
 */
export function buildFacetGroups(groups, rows, active = {}) {
	return groups
		.map((group) => {
			const chips = group.chips
				.map((chip) => ({
					...chip,
					active: (active[group.key] ?? "") === chip.key,
					count: rows.filter((row) => rowMatchesChip(row, group.key, chip.key)).length
				}))
				.filter((chip) => chip.count || chip.active);
			return { ...group, chips, anyActive: chips.some((chip) => chip.active) };
		})
		.filter((group) => group.chips.length > 1 || group.anyActive);
}

/**
 * Chips for a group whose values only the rows know, alphabetical by label.
 * @param {object[]} rows
 * @param {string} groupKey
 * @param {(key: string) => string} [label]
 */
export function chipsFromRows(rows, groupKey, label = (key) => key) {
	const keys = new Set(rows.flatMap((row) => [].concat(row?.facets?.[groupKey] ?? [])).filter(Boolean));
	return [...keys].map((key) => ({ key, label: label(key) })).sort((a, b) => a.label.localeCompare(b.label));
}

/** A row's lowercase search text, from whatever of it is worth finding. */
export function searchIndex(...parts) {
	return parts.flat().filter(Boolean).join(" ").toLowerCase();
}

/**
 * Whether a row's search text holds every word of a query, in any order: "pistol 9mm" finds
 * "Glock 17, 9mm P" filed under Service Pistols.
 * @param {string} search The row's `search`.
 * @param {string} query What was typed.
 */
export function matchesSearch(search, query) {
	const words = String(query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
	return words.every((word) => search.includes(word));
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", "#39": "'" };

/**
 * An HTML description's opening as plain text, cut at a word, for a row's one-line summary.
 * @param {string} html
 * @param {number} [max] Characters, before the ellipsis.
 */
export function summarize(html, max = 160) {
	const text = String(html ?? "")
		.replace(/<(h\d)[^>]*>.*?<\/\1>/gis, " ")
		.replace(/<[^>]*>/g, " ")
		.replace(/&(\w+|#39);/g, (whole, name) => ENTITIES[name] ?? whole)
		.replace(/\s+/g, " ")
		.trim();
	if (text.length <= max) return text;
	const cut = text.slice(0, max);
	const space = cut.lastIndexOf(" ");
	return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.–—-]+$/, "")}…`;
}

/**
 * The entries in a list, world documents first: a world entry with the same name and type as a
 * pack entry replaces it, since it's the GC's own version.
 * @param {object[]} world Rows from world documents.
 * @param {object[]} packed Rows from the compendiums.
 * @returns {object[]} Sorted by title.
 */
export function mergeRows(world, packed) {
	const taken = new Set(world.map((row) => `${row.type}|${row.title}`));
	return [...world, ...packed.filter((row) => !taken.has(`${row.type}|${row.title}`))]
		.sort((a, b) => a.title.localeCompare(b.title));
}

/** What every row reads from a world document beyond its list's own fields: who can see it is its ownership. */
const ROW_PATHS = Object.freeze(["name", "img", "type", "ownership"]);

/**
 * Whether an update to a world document can change its row, so the browser reads the list again
 * only then: a linked NPC losing vitality in a fight leaves the NPC list alone.
 * @param {object} changed The update's changes, as the update hook passes them.
 * @param {string[]} fields The list's index fields, e.g. "system.caliber".
 * @returns {boolean}
 */
export function changesRow(changed, fields) {
	const at = (path) => path.split(".").reduce((value, key) => value?.[key], changed);
	return [...ROW_PATHS, ...fields].some((path) => at(path) !== undefined);
}