/**
 * The sample NPCs (p455–457) as Actor documents for the npcs pack. Their
 * statistics are Open Game Content and their names are generic ("Security
 * Guard", "Hitman"). Each is read with the same stat block parser the NPC
 * sheet's import uses, and its feats, Specialty and Talent are copied in
 * from the item packs.
 */
import { EQUIPMENT_KINDS, NPC_GRADES, defaultAttributes, npcXp, xpAsPrinted } from "../../module/rules/npc.js";
import { parseStatBlock } from "../../module/rules/stat-block.js";
import { packId } from "../../module/system-id.js";
import { documentId, iconPath, sourceFor } from "./documents.js";

/** A stat block's first line: "Name (Standard NPC — 43 XP):", "Name (Animal — 47 XP):", or with no reward (p285). */
const HEADING = /^[^():;]+ \((?:Standard NPC|Special NPC|Animal)(?:\s*[—–-]+\s*\d+ XP)?\)/;

/**
 * Slips in the printed stat blocks, mended before they're read: the monkey's skills lack their label, and two cats
 * name a feat "or" another, which is read as the first, to match the terrain camouflaged takes (p458).
 */
const BLOCK_FIXES = Object.freeze([
	["Damage Save: I; Acrobatics V, Athletics VII", "Damage Save: I; Skills: Acrobatics V, Athletics VII"],
	["feat (Jungle or Forest Training)", "feat (Forest Training)"],
	["feat (Forest Training or Jungle Training)", "feat (Forest Training)"]
]);

/**
 * Cut a block at the full stop that ends its Qualities field, dropping the
 * headings and sidebars that follow it on the page.
 * @param {string} text
 * @returns {string}
 */
function endOfBlock(text) {
	const start = text.indexOf("Qualities:");
	if (start < 0) return text;
	let depth = 0;
	for (let index = start; index < text.length; index++) {
		const char = text[index];
		if (char === "(") depth++;
		else if (char === ")") depth = Math.max(0, depth - 1);
		else if (char === "." && depth === 0 && /^(\s|$)/.test(text.slice(index + 1, index + 2))) return text.slice(0, index + 1);
	}
	return text;
}

/**
 * The stat blocks on the sample pages, each with the page it starts on.
 * @param {{page: number, text: string}[]} pages
 * @returns {{page: number, text: string}[]}
 */
/** The sample animals with other than 4 legs, by a word in their name: birds, bats and apes walk on 2, sharks on none. */
const ANIMAL_LEGS = Object.freeze([[/\bbat\b/i, 2], [/\braptor\b/i, 2], [/\braven\b/i, 2], [/\bgorilla\b/i, 2], [/\bmonkey\b/i, 2], [/\bshark\b/i, 0]]);

/**
 * A sample animal's legs (p349), from its name.
 * @param {string} name
 * @returns {number}
 */
const animalLegs = (name) => ANIMAL_LEGS.find(([pattern]) => pattern.test(name))?.[1] ?? 4;

export function splitStatBlocks(pages) {
	const blocks = [];
	for (const { page, text } of pages) {
		for (const line of text.split("\n")) {
			if (HEADING.test(line.trim())) blocks.push({ page, lines: [line.trim()] });
			else if (blocks.length) blocks.at(-1).lines.push(line.trim());
		}
	}
	const mend = (text) => BLOCK_FIXES.reduce((value, [from, to]) => value.replace(from, to), text);
	return blocks.map(({ page, lines }) => ({ page, text: mend(endOfBlock(lines.filter(Boolean).join(" ").replace(/\s+/g, " "))) }));
}

/** The item pack each copied type comes from, for the link back that keeps a copy in step (module/actions/feat-rules.js syncRules). */
const SOURCE_PACKS = Object.freeze({ feat: "feats", specialty: "specialties", talent: "talents" });

/** Store keys for items per Caliber (module/data-models/npc.js). */
const CALIBER_KEYS = ["c1", "c2", "c3", "c4", "c5"];

/**
 * One sample NPC as an Actor document.
 * @param {{page: number, text: string}} block
 * @param {object} options
 * @param {(type: string, name: string) => object|null} options.lookup A feat, Specialty or Talent's pack document by name.
 * @param {(ability: string) => number|null} [options.abilityLevel] The lowest class level that grants an ability.
 * @param {string|null} options.folder
 * @param {number} options.sort
 * @returns {{document: object, missing: string[], unknown: string[]}}
 */
export function npcDocument(block, { lookup, abilityLevel = () => null, folder, sort }) {
	const parsed = parseStatBlock(block.text);
	// The class ability quality costs the lowest level a class gains the ability at (p448).
	for (const entry of parsed.qualities) {
		if (entry.key !== "classAbility") continue;
		const level = abilityLevel(entry.choice);
		if (!level) continue;
		entry.rank = level;
		parsed.review = parsed.review.filter((part) => !part.includes(`(${entry.choice})`));
	}
	const _id = documentId("npcs", parsed.name);
	const special = parsed.category === "special";
	const defaults = defaultAttributes(parsed.category);
	const attributes = { ...defaults, ...parsed.attributes };
	const equipment = Object.fromEntries(EQUIPMENT_KINDS.map((kind) => [kind, parsed.equipment[kind] ?? [0, 0, 0, 0, 0]]));
	const grades = Object.fromEntries(NPC_GRADES.map((key) => [key, parsed.grades[key] ?? (key === "wealth" ? 0 : 1)]));

	const missing = [];
	const items = [];
	const wanted = [
		...parsed.feats.map((name) => ["feat", name]),
		...(parsed.specialty ? [["specialty", parsed.specialty]] : []),
		...(parsed.talent ? [["talent", parsed.talent]] : [])
	];
	for (const [type, name] of wanted) {
		const source = lookup(type, name);
		if (!source) {
			missing.push(name);
			continue;
		}
		const itemId = documentId("npcs", `${parsed.name}/${source.name}`);
		const { _key: _ignored, folder: _folder, ...rest } = structuredClone(source);
		items.push({
			...rest, _id: itemId, _key: `!actors.items!${_id}.${itemId}`, folder: null, sort: (items.length + 1) * 100,
			_stats: { ...rest._stats, compendiumSource: `Compendium.${packId(SOURCE_PACKS[type])}.Item.${source._id}` }
		});
	}

	// The book's printed reward where the formula comes out differently: the GC's ±10 (p457) as far as it goes, and
	// past that the print's own gap, so every sample shows the reward its block prints (xpAsPrinted).
	const found = items.map((item) => item.type);
	const computed = npcXp({
		category: parsed.category,
		group: !special,
		grades,
		qualities: parsed.qualities,
		skilled: parsed.skilled,
		attributes,
		feats: found.filter((type) => type === "feat").length,
		specialty: found.includes("specialty"),
		talent: found.includes("talent"),
		equipment
	}).total;
	const { adjustment: xpAdjustment, printGap: xpPrintGap } = xpAsPrinted(parsed.xp, computed);
	// Its portrait and token, drawn by scripts/icons.js.
	const img = iconPath("npcs", parsed.name);

	const document = {
		_id,
		_key: `!actors!${_id}`,
		name: parsed.name,
		type: "npc",
		img,
		system: {
			category: parsed.category,
			group: !special,
			threatLevel: 0,
			tier: 3,
			commander: false,
			// 4 or more legs carry 50% more (p349): the sample animals' own, from what they are.
			...(parsed.category === "animal" ? { legs: animalLegs(parsed.name) } : {}),
			grades,
			attributes: Object.fromEntries(Object.entries(attributes).map(([key, base]) => [key, { base }])),
			qualities: parsed.qualities,
			skilled: parsed.skilled,
			equipment: {
				...Object.fromEntries(EQUIPMENT_KINDS.map((kind) => [kind, Object.fromEntries(CALIBER_KEYS.map((key, index) => [key, equipment[kind][index]]))])),
				ammo: 0
			},
			xpAdjustment,
			// Only where the print stands past the adjustment's reach, so the other samples' documents stay as they were.
			...(xpPrintGap ? { xpPrintGap } : {}),
			vitality: { damage: 0 },
			wounds: { damage: 0 },
			sceneDamage: 0,
			toughUsed: 0,
			stress: 0,
			subdual: 0,
			injuries: [],
			notes: "",
			source: sourceFor(block.page)
		},
		items,
		effects: [],
		// A special NPC is one person, so its tokens share the actor; a standard NPC type's don't.
		// The size is written out because Foundry's v14 migration works out a token's depth from it.
		// Its name shows on hover (30 is CONST.TOKEN_DISPLAY_MODES.HOVER), as for actors made in the world.
		prototypeToken: { name: parsed.name, displayName: 30, actorLink: special, width: 1, height: 1, texture: { src: img } },
		folder,
		sort,
		ownership: { default: 0 },
		flags: {}
	};
	return { document, missing, unknown: [...parsed.unknown, ...parsed.review] };
}
