/**
 * Turn parsed entries into compendium source documents for packs/src, and
 * merge them with what is already there. Parsed fields (names, numbers,
 * prerequisites, tables) are rewritten on every sync; written fields
 * (descriptions, ability descriptions, origin grants) are kept, so an author's
 * work survives re-running the parser.
 */
import { createHash } from "node:crypto";
import { abilityKey } from "../../module/rules/classes.js";
import { ABILITY_RULE_FIELDS, FEAT_RULE_FIELDS } from "../../module/rules/feat-rules.js";
import { SYSTEM_PATH } from "../../module/system-id.js";
import { slugify } from "./text.js";

/** Every entry cites its book by PDF page (docs/LEGAL.md): `sourceFor(page, bookKey)`, the rulebook by default. */
import { sourceFor } from "../../module/rules/books.js";

export { sourceFor };

/**
 * A stable document id from the pack and the entry's name, so links between
 * entries survive rebuilding the packs.
 * @param {string} pack
 * @param {string} name
 * @returns {string} 16 hex characters.
 */
export function documentId(pack, name) {
	return createHash("sha1").update(`${pack}:${name}`).digest("hex").slice(0, 16);
}

/** The file an entry is kept in, matching what `npm run unpack` writes. */
export const fileName = (name) => `${slugify(name)}.json`;

/** Pictures from Foundry's core icon set, by feat tree. */
export const FEAT_ICONS = Object.freeze({
	basicCombat: "icons/svg/combat.svg",
	meleeCombat: "icons/svg/sword.svg",
	rangedCombat: "icons/svg/target.svg",
	unarmedCombat: "icons/skills/melee/unarmed-punch-fist.webp",
	chance: "icons/sundries/gaming/dice-pair-white-green.webp",
	chase: "icons/commodities/tech/wheel.webp",
	covert: "icons/svg/invisible.svg",
	gear: "icons/svg/item-bag.svg",
	basicSkill: "icons/tools/scribal/ink-quill-red.webp",
	advancedSkill: "icons/tools/scribal/lens-blue.webp",
	style: "icons/skills/social/diplomacy-handshake.webp",
	terrain: "icons/svg/mountain.svg",
	tradecraft: "icons/sundries/documents/document-bound-white.webp"
});

/**
 * A picture from game-icons.net in one of assets/icons' folders (each has a CREDITS.md), named like its entry's file.
 * @param {string} folder
 * @param {string} name
 * @returns {string}
 */
export const iconPath = (folder, name) => `${SYSTEM_PATH}/assets/icons/${folder}/${slugify(name)}.svg`;

/** Each class's picture. */
export const classIcon = (name) => iconPath("classes", name);

/** The core icons classes had before they had pictures of their own, which a parse replaces. */
export const PLACEHOLDER_CLASS_ICONS = Object.freeze(["icons/svg/mystery-man.svg", "icons/svg/upgrade.svg"]);

/**
 * A class entry's picture: the one it has, unless that's missing or an old placeholder.
 * @param {string} name
 * @param {string} [img]
 * @returns {string}
 */
const classImg = (name, img) => (img && !PLACEHOLDER_CLASS_ICONS.includes(img) ? img : classIcon(name));
export const ORIGIN_ICONS = Object.freeze({ talent: "icons/svg/sun.svg", specialty: "icons/svg/book.svg" });

/**
 * A compendium folder. A subfolder's id comes from its parent's id and its
 * own name, so "Caliber I" can sit under several folders.
 * @param {string} pack
 * @param {string} name
 * @param {number} sort
 * @param {object|null} [parent] The parent folder's document.
 * @param {"Item"|"Actor"} [type="Item"] What the pack holds.
 */
export function folderDocument(pack, name, sort, parent = null, type = "Item") {
	const _id = documentId(pack, parent ? `folder:${parent._id}/${name}` : `folder:${name}`);
	return {
		_id,
		_key: `!folders!${_id}`,
		name,
		type,
		folder: parent?._id ?? null,
		description: "",
		sorting: "a",
		sort,
		color: null,
		flags: {}
	};
}

/**
 * The fields every Item document shares.
 * @param {object} options
 * @param {string} [options.idKey] What the id is made from, when the name isn't unique in the pack.
 */
export function itemDocument({ pack, name, idKey = name, type, img, folder = null, sort, system }) {
	const _id = documentId(pack, idKey);
	return { _id, _key: `!items!${_id}`, name, type, img, system, effects: [], folder, sort, ownership: { default: 0 }, flags: {} };
}

/** The hand-written parts of a feat's or ability's data (module/rules/feat-rules.js), an ability's in its own order. */
const WRITTEN_RULE_FIELDS = Object.freeze([...new Set([...ABILITY_RULE_FIELDS, ...FEAT_RULE_FIELDS])]);

/** What an origin carries besides its grants and rules: Test Subject's NPC qualities to choose from (M112). */
const WRITTEN_ORIGIN_FIELDS = Object.freeze(["options", "optionCount", "picks"]);

/** The fields of an entry's data that it has, in the order asked. */
const carried = (system, fields) => Object.fromEntries(fields.filter((key) => system?.[key] !== undefined).map((key) => [key, system[key]]));

/**
 * The hand-written rule data an existing entry carries, to keep through a re-parse.
 * @param {object|undefined} system
 * @returns {object}
 */
export const writtenRules = (system) => carried(system, WRITTEN_RULE_FIELDS);

/**
 * @param {object} feat A parsed feat: name, tree, page and prerequisites in shorthand.
 * @param {object|null} existing The entry already in packs/src, if any.
 * @param {object} [options]
 * @param {string|null} [options.folder]
 * @param {number} [options.sort]
 */
export function featDocument(feat, existing, { folder = null, sort = 0 } = {}) {
	return itemDocument({
		pack: "feats",
		name: feat.name,
		type: "feat",
		img: existing?.img ?? FEAT_ICONS[feat.tree] ?? "icons/svg/item-bag.svg",
		folder,
		sort,
		system: {
			description: existing?.system?.description ?? "",
			source: sourceFor(feat.page),
			tree: feat.tree,
			prerequisites: feat.prerequisites,
			waived: false,
			// What the feat does, as data, is written by hand (module/rules/feat-rules.js); a re-parse keeps it.
			...writtenRules(existing?.system)
		}
	});
}

/**
 * @param {object} cls A parsed class: the CLASS_PAGES entry merged with its prose and table.
 * @param {object|null} existing
 * @param {object} [options]
 * @param {string|null} [options.folder]
 * @param {number} [options.sort]
 */
export function classDocument(cls, existing, { folder = null, sort = 0 } = {}) {
	const written = new Map((existing?.system?.abilities ?? []).map((ability) => [abilityKey(ability.name), ability]));
	// An ability's description and its rules are written by hand; a re-parse keeps both.
	const abilities = cls.abilities.map(({ name }) => {
		const own = written.get(abilityKey(name));
		return { name, description: own?.description ?? "", ...writtenRules(own) };
	});
	// Keep anything an author added that the table doesn't name.
	const named = new Set(abilities.map(({ name }) => abilityKey(name)));
	for (const [key, ability] of written) if (!named.has(key)) abilities.push(ability);

	return itemDocument({
		pack: "classes",
		name: cls.name,
		type: "class",
		img: classImg(cls.name, existing?.img),
		folder,
		sort,
		system: {
			description: existing?.system?.description ?? "",
			source: sourceFor(cls.page),
			tier: cls.tier,
			abbreviation: cls.abbreviation,
			vitalityDie: cls.vitalityDie,
			skillPoints: cls.skillPoints,
			// Expert classes give no starting proficiencies; they're never a first class (p30, p66).
			proficiencies: cls.proficiencies ?? 0,
			classSkills: cls.classSkills,
			coreAbility: cls.coreAbility,
			prerequisites: cls.prerequisites,
			table: cls.rows.map(({ level: _level, ...row }) => row),
			abilities,
			...(existing?.system?.rulesVersion ? { rulesVersion: existing.system.rulesVersion } : {})
		}
	});
}

/**
 * @param {object} origin A parsed Talent or Specialty: name, kind and page.
 * @param {object|null} existing
 * @param {object} [options]
 * @param {number} [options.sort]
 */
export function originDocument(origin, existing, { sort = 0 } = {}) {
	return itemDocument({
		pack: origin.kind === "talent" ? "talents" : "specialties",
		name: origin.name,
		type: origin.kind,
		img: existing?.img ?? ORIGIN_ICONS[origin.kind],
		sort,
		system: {
			description: existing?.system?.description ?? "",
			source: sourceFor(origin.page),
			// The builder's filter kind (ORIGIN_CATEGORIES) is ours, set by hand; a re-parse keeps it.
			category: existing?.system?.category ?? "",
			grants: existing?.system?.grants ?? [],
			// Its options (Test Subject's NPC qualities, M112) and rules are written by hand too (module/rules/feat-rules.js
			// ORIGIN_RULE_FIELDS, and the empty list of picks an entry with options carries); a re-parse keeps them.
			...carried(existing?.system, WRITTEN_ORIGIN_FIELDS),
			...(existing?.system?.rules?.length ? { rules: existing.system.rules } : {}),
			...(existing?.system?.rulesVersion ? { rulesVersion: existing.system.rulesVersion } : {})
		}
	});
}
