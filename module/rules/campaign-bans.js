/**
 * What the GC leaves out of the campaign (Game Control's Campaign page, module/sheets/toolkit-campaign.js): classes
 * and feats. Pure functions with no Foundry globals. Page numbers are PDF pages.
 *
 * - Expert classes are always optional, and the GC may leave out some or all of them; a class left out for the
 *   agents is left out for NPCs too, unless the GC has a reason of the setting's or the story's (p67).
 * - A base class the GC rules out takes its entries off the Pointman's Cross-Class Ability list (p43), and so off the
 *   Schemer's, which picks from the same list (p81).
 * - A GC running something other than espionage may leave out some or all of the Tradecraft feats (p210). Any tree
 *   or feat may be left out the same way.
 *
 * A class or feat held already stays, with a warning: the GC decides what becomes of it. A new one is refused to a
 * player and left to the GC (mayAdd).
 */

/** The book's classes by tier, in its order (p32–54, p67–86), for the Campaign page's ticks. */
export const BOOK_CLASSES = Object.freeze({
	base: Object.freeze(["Advocate", "Explorer", "Faceman", "Hacker", "Intruder", "Pointman", "Scientist", "Scout", "Sleuth", "Snoop", "Soldier", "Wheelman"]),
	expert: Object.freeze([
		"Brawler", "Cleaner", "Con Artist", "Counter-Terrorist", "Field Analyst", "Grunt", "Guide", "Illuminatus", "Inventor", "Politico", "Raptor",
		"Schemer", "Sniper", "Stuntman", "Tactician", "Transporter", "Triggerman", "Virtuoso"
	])
});

/** The most names of one kind kept, and the longest a name may be. */
export const BAN_MAX = 400;
export const BAN_NAME_MAX = 80;

/** Nothing left out, as a world starts. */
export const BANS_DEFAULT = Object.freeze({ classes: Object.freeze([]), trees: Object.freeze([]), feats: Object.freeze([]) });

/** @param {unknown} name @returns {string} A name as the bans keep it: one line, its spaces single, as the GC wrote it. */
const cleanName = (name) => String(name ?? "").replace(/\s+/g, " ").trim().slice(0, BAN_NAME_MAX);

/**
 * A class's or feat's name as the bans match it: cleaned, in lower case.
 * @param {unknown} name
 * @returns {string}
 */
export const banKey = (name) => cleanName(name).toLowerCase();

/** @param {unknown} list @returns {string[]} Names, each once whatever its capitals, in order. */
function cleanList(list) {
	const seen = new Set();
	return (Array.isArray(list) ? list : []).map(cleanName).filter((name) => name && !seen.has(banKey(name)) && seen.add(banKey(name))).slice(0, BAN_MAX);
}

/**
 * The bans as stored: class names and feat names as the GC gave them, matched whatever their capitals (banKey), and
 * feat trees by their keys.
 * @param {object} [input]
 * @param {string[]} [treeKeys] The feat trees there are (FEAT_TREES); a tree not among them is dropped.
 * @returns {{classes: string[], trees: string[], feats: string[]}}
 */
export function cleanBans(input = {}, treeKeys = null) {
	const trees = [...new Set((Array.isArray(input?.trees) ? input.trees : []).map((tree) => String(tree ?? "").trim()).filter(Boolean))];
	return {
		classes: cleanList(input?.classes),
		trees: treeKeys ? trees.filter((tree) => treeKeys.includes(tree)) : trees,
		feats: cleanList(input?.feats)
	};
}

/**
 * The bans with one entry ticked or unticked.
 * @param {object} bans
 * @param {"classes"|"trees"|"feats"} kind
 * @param {string} key A class's or feat's name, or a tree's key.
 * @param {boolean} on Whether it's left out.
 * @returns {ReturnType<typeof cleanBans>}
 */
export function withBan(bans, kind, key, on) {
	const clean = cleanBans(bans);
	if (!(kind in clean)) return clean;
	const entry = kind === "trees" ? String(key ?? "").trim() : cleanName(key);
	if (!entry) return clean;
	const rest = clean[kind].filter((other) => (kind === "trees" ? other !== entry : banKey(other) !== banKey(entry)));
	return cleanBans({ ...clean, [kind]: on ? [...rest, entry] : rest });
}

/**
 * Feat names as typed in one field, apart by commas, semicolons or new lines.
 * @param {string} text
 * @returns {string[]} The names, each once.
 */
export const parseBanNames = (text) => cleanList(String(text ?? "").split(/[,;\n]+/));

/**
 * Whether a class is left out of the campaign (p67).
 * @param {{classes?: string[]}|null|undefined} bans
 * @param {string} name The class's name.
 * @returns {boolean}
 */
export const classBanned = (bans, name) => Boolean(bans?.classes?.length) && bans.classes.some((other) => banKey(other) === banKey(name));

/**
 * Whether a feat is left out of the campaign (p210): its tree is, or the feat itself by name.
 * @param {{trees?: string[], feats?: string[]}|null|undefined} bans
 * @param {{name?: string, tree?: string}} feat
 * @returns {boolean}
 */
export const featBanned = (bans, feat) => (Boolean(bans?.trees?.length) && bans.trees.includes(feat?.tree ?? ""))
	|| (Boolean(bans?.feats?.length) && bans.feats.some((other) => banKey(other) === banKey(feat?.name)));

/**
 * Whether a class or a feat may be added to a character, whatever brings it: a drop on the sheet, the feat tree's Add
 * button, a build's or a level's items, a class ability's or a Specialty's named feat, a feat lent for a scene.
 *
 * - One the GC left out is out of play (p210's words), so a player may not add it to an agent, even where a class
 *   ability or an origin names it: the book has no exception for a named feat, and the GC who wants one makes it.
 * - The GC may add it all the same: a reason of the setting's or the story's allows the discrepancy (p67). The
 *   agent's standing warning names it afterwards (heldBanned).
 * - An NPC is the GC's own, so nothing is refused there; its sheet's warning stays.
 * - Anything else, and anything not left out, is added as ever. What's held already is never touched.
 * @param {{classes?: string[], trees?: string[], feats?: string[]}|null|undefined} bans
 * @param {{type?: string, name?: string, tree?: string}} item What's being added: an item's type and name, and a
 *   feat's tree.
 * @param {object} [who]
 * @param {boolean} [who.gm=false] Whether the user adding it is the GC.
 * @param {string} [who.actorType="agent"] The type of the actor it's added to.
 * @returns {{allowed: boolean, banned: boolean, kind: "feat"|"class"|null, tell: boolean}} `kind` is set for one left
 *   out; `tell` when the user is to be told, refused or not.
 */
export function mayAdd(bans, item, { gm = false, actorType = "agent" } = {}) {
	const kind = item?.type === "feat" ? "feat" : item?.type === "class" ? "class" : null;
	const banned = kind === "feat" ? featBanned(bans, item) : kind === "class" ? classBanned(bans, item?.name) : false;
	if (!banned) return { allowed: true, banned: false, kind: null, tell: false };
	if (actorType !== "agent") return { allowed: true, banned: true, kind, tell: false };
	return { allowed: gm, banned: true, kind, tell: true };
}

/**
 * The Cross-Class Ability's entries still on offer (p43): those of a class left out are gone, but for one picked
 * already, which stays so the sheet can show it.
 * @template {{key: string, className?: string}} T
 * @param {{classes?: string[]}|null|undefined} bans
 * @param {T[]} entries The ability's `crossClass` entries, or anything with a `className`.
 * @param {Iterable<string>} [picked] Option keys picked already.
 * @returns {T[]}
 */
export function crossClassOnOffer(bans, entries, picked = []) {
	if (!bans?.classes?.length) return entries ?? [];
	const kept = new Set(picked);
	return (entries ?? []).filter((entry) => kept.has(entry.key) || !classBanned(bans, entry.className));
}

/**
 * The option keys of the Cross-Class Ability's entries that are off the list (p43), for a pick list to leave out.
 * @param {{classes?: string[]}|null|undefined} bans
 * @param {{key: string, className?: string}[]} entries
 * @returns {Set<string>}
 */
export const crossClassBarred = (bans, entries) => new Set((bans?.classes?.length ? entries ?? [] : [])
	.filter((entry) => classBanned(bans, entry.className)).map((entry) => entry.key));

/**
 * What a character holds that the campaign leaves out, by name, for a warning: nothing is taken away.
 * @param {{classes?: string[], trees?: string[], feats?: string[]}|null|undefined} bans
 * @param {object} held
 * @param {string[]} [held.classes] The names of the classes held.
 * @param {{name: string, tree?: string}[]} [held.feats]
 * @param {{label: string, className: string}[]} [held.crossClass] The cross-class picks made.
 * @returns {{classes: string[], feats: string[], crossClass: string[]}} Each name once.
 */
export function heldBanned(bans, { classes = [], feats = [], crossClass = [] } = {}) {
	const once = (list) => [...new Set(list)];
	return {
		classes: once(classes.filter((name) => classBanned(bans, name))),
		feats: once(feats.filter((feat) => featBanned(bans, feat)).map((feat) => feat.name)),
		crossClass: once(crossClass.filter((entry) => classBanned(bans, entry.className)).map((entry) => entry.label))
	};
}
