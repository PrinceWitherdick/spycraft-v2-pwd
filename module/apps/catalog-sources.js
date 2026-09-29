import { ARMOR_TYPES } from "../rules/gear.js";
import { CALIBERS, CLASS_TIERS, FEAT_TREES, GEAR_CATEGORIES, PROFICIENCIES, VEHICLE_TYPES } from "../config.js";
import { t } from "../i18n.js";
import { searchIndex, summarize } from "../rules/catalog.js";
import { parseStreetValue } from "../rules/gear-codes.js";
import { NPC_CATEGORIES } from "../rules/npc.js";
import { NUMERALS, TIER_OFFSETS } from "../rules/npc-tables.js";
import { caliberNumeral } from "../rules/wealth.js";
import { WEAPON_CATEGORIES } from "../rules/weapons.js";
import { categoryLabel } from "../sheets/gear-labels.js";

/**
 * How each of the catalog browser's lists reads (module/rules/catalog.js names the lists): the
 * index fields its rows need from a compendium, its filter groups, and how one entry becomes a
 * row. An ENTRY is `{ name, img, uuid, type, system, world }`, from a compendium index or a world
 * document alike, so a GC's homebrew reads the same as the book's.
 */

/** A column's name, for a badge's tooltip. */
const column = (key) => t(`spycraft.gearColumns.${key}`);

/** A badge with the column it came from as its tooltip, or nothing when the column is blank. */
const badge = (value, key) => (value || value === 0 ? [{ label: String(value), hint: column(key) }] : []);

/** The Caliber chips, I to V. */
const caliberGroup = () => ({
	key: "caliber",
	label: column("caliber"),
	chips: CALIBERS.map((caliber) => ({ key: String(caliber), label: caliberNumeral(caliber) }))
});

/** A pick's Caliber as a facet key, or "" for things no pick buys alone. */
const caliberKey = (caliber) => (caliber >= 1 && caliber <= 5 ? String(caliber) : "");

/** "Caliber II". */
const caliberBadge = (caliber) =>
	(caliberKey(caliber) ? [{ label: t("spycraft.catalog.caliber", { caliber: caliberNumeral(caliber) }), hint: column("caliber") }] : []);

/** The flags a pick carries on its title line: restricted items are marked R in the tables (p227). */
const gearFlags = (system) => (parseStreetValue(system.streetValue).restricted ? [{ label: t("spycraft.catalog.restricted"), mod: "bad" }] : []);

/** The fields every pick's row reads. */
const GEAR_FIELDS = ["system.caliber", "system.streetValue", "system.description"];

/** The kinds in the upgrades list, in the book's order (Tables 4.14, 4.28, 4.29, 4.60–4.62). */
export const UPGRADE_KINDS = ["weapon", "armor", "vehicle", "vehicleWeapon", "ammunition"];

/** Each list's rows and filters, by the list's key. */
export const SOURCE_ROWS = {
	weapons: {
		fields: [...GEAR_FIELDS, "system.category", "system.damage", "system.errorThreat", "system.range", "system.qualities"],
		groups: () => [
			{
				key: "proficiency",
				label: t("spycraft.catalog.groups.proficiency"),
				select: true,
				chips: PROFICIENCIES.map((key) => ({ key, label: t(`spycraft.proficiencies.${key}`) }))
			},
			{
				key: "weaponType",
				label: column("weaponCategory"),
				select: true,
				chips: Object.keys(WEAPON_CATEGORIES).map((key) => ({ key, label: t(`spycraft.weaponCategories.${key}`) }))
					.sort((a, b) => a.label.localeCompare(b.label))
			},
			caliberGroup()
		],
		row({ system }) {
			const proficiency = WEAPON_CATEGORIES[system.category]?.proficiency ?? "";
			const weaponType = system.category ? t(`spycraft.weaponCategories.${system.category}`) : "";
			return {
				facets: { proficiency, weaponType: system.category, caliber: caliberKey(system.caliber) },
				flags: gearFlags(system),
				badges: [
					...(weaponType ? [{ label: weaponType, hint: column("weaponCategory") }] : []),
					...caliberBadge(system.caliber),
					...badge(system.damage, "damage"),
					...badge(system.errorThreat, "errorThreat"),
					...badge(system.range, "range")
				],
				note: system.qualities,
				search: [weaponType, proficiency && t(`spycraft.proficiencies.${proficiency}`)]
			};
		}
	},

	armor: {
		fields: [...GEAR_FIELDS, "system.armorType", "system.damageReduction", "system.defensePenalty", "system.armorCheckPenalty", "system.speed"],
		groups: () => [
			{
				key: "armorType",
				label: column("armorType"),
				chips: [
					...Object.keys(ARMOR_TYPES).map((key) => ({ key, label: t(`spycraft.armorTypes.${key}`) })),
					{ key: "none", label: t("spycraft.catalog.protective") }
				]
			},
			caliberGroup()
		],
		row({ system }) {
			const armorType = system.armorType || "none";
			const typeLabel = system.armorType ? t(`spycraft.armorTypes.${system.armorType}`) : t("spycraft.catalog.protective");
			return {
				facets: { armorType, caliber: caliberKey(system.caliber) },
				flags: gearFlags(system),
				badges: [
					{ label: typeLabel, hint: column("armorType") },
					...caliberBadge(system.caliber),
					...(system.damageReduction ? [{ label: t("spycraft.catalog.dr", { dr: system.damageReduction }), hint: column("damageReduction") }] : []),
					...badge(system.defensePenalty, "defensePenalty"),
					...badge(system.armorCheckPenalty, "armorCheckPenalty")
				],
				search: [typeLabel]
			};
		}
	},

	gear: {
		fields: [...GEAR_FIELDS, "system.category", "system.grade"],
		groups: () => [
			{
				key: "section",
				label: column("category"),
				chips: [
					...["E", "R", "S", "T"].map((key) => ({ key, label: categoryLabel(key) })),
					{ key: "kit", label: t("TYPES.Item.kit") },
					{ key: "mechanism", label: t("TYPES.Item.mechanism") }
				]
			},
			caliberGroup()
		],
		row({ type, system }) {
			const section = type === "gear" ? system.category : type;
			const sectionLabel = type === "gear" && GEAR_CATEGORIES[system.category]
				? categoryLabel(system.category) : t(`TYPES.Item.${type}`);
			return {
				facets: { section, caliber: caliberKey(system.caliber) },
				flags: gearFlags(system),
				badges: [
					{ label: sectionLabel, hint: column("category") },
					...caliberBadge(system.caliber),
					...(type === "kit" && system.grade ? [{ label: t("spycraft.catalog.grade", { grade: caliberNumeral(system.grade) }), hint: column("grade") }] : [])
				],
				search: [sectionLabel]
			};
		}
	},

	vehicles: {
		fields: [...GEAR_FIELDS, "system.vehicleType", "system.size", "system.occupancy", "system.mph", "system.defenseSave"],
		groups: () => [
			{
				key: "vehicleType",
				label: column("vehicleType"),
				select: true,
				chips: VEHICLE_TYPES.map((key) => ({ key, label: t(`spycraft.vehicleTypes.${key}`) }))
			},
			caliberGroup()
		],
		row({ system }) {
			const typeLabel = system.vehicleType ? t(`spycraft.vehicleTypes.${system.vehicleType}`) : "";
			return {
				facets: { vehicleType: system.vehicleType, caliber: caliberKey(system.caliber) },
				flags: gearFlags(system),
				badges: [
					...(typeLabel ? [{ label: typeLabel, hint: column("vehicleType") }] : []),
					...caliberBadge(system.caliber),
					...badge(system.size, "size"),
					...badge(system.occupancy, "occupancy"),
					...badge(system.mph, "mph"),
					...badge(system.defenseSave, "defenseSave")
				],
				search: [typeLabel]
			};
		}
	},

	upgrades: {
		fields: ["system.description", "system.target", "system.cost", "system.availableFor", "system.location", "system.damage"],
		groups: () => [{
			key: "kind",
			label: column("category"),
			chips: UPGRADE_KINDS.map((key) => ({ key, label: t(`spycraft.catalog.upgradeKinds.${key}`) }))
		}],
		row({ type, system }) {
			const kind = type === "ammunition" ? "ammunition" : type === "weapon" ? "vehicleWeapon" : system.target;
			const kindLabel = kind ? t(`spycraft.catalog.upgradeKinds.${kind}`) : "";
			return {
				facets: { kind },
				badges: [
					...(kindLabel ? [{ label: kindLabel, hint: column("category") }] : []),
					...badge(system.location, "location"),
					...(type === "weapon" ? badge(system.damage, "damage") : badge(system.cost, type === "ammunition" ? "ammoCost" : "cost"))
				],
				note: system.availableFor,
				search: [kindLabel]
			};
		}
	},

	feats: {
		fields: ["system.description", "system.tree", "system.prerequisites"],
		groups: () => [{
			key: "tree",
			label: t("spycraft.catalog.groups.tree"),
			select: true,
			chips: FEAT_TREES.map((key) => ({ key, label: t(`spycraft.featTrees.${key}`) }))
		}],
		row({ system }) {
			const tree = system.tree ? t(`spycraft.featTrees.${system.tree}`) : "";
			return {
				facets: { tree: system.tree },
				badges: tree ? [{ label: tree, hint: t("spycraft.catalog.groups.tree") }] : [],
				note: system.prerequisites ? t("spycraft.catalog.prerequisites", { list: system.prerequisites }) : "",
				search: [tree]
			};
		}
	},

	origins: {
		fields: ["system.description", "system.tier"],
		groups: () => [{
			key: "kind",
			label: column("category"),
			chips: [
				...CLASS_TIERS.map((key) => ({ key, label: t(`spycraft.tiers.${key}`) })),
				{ key: "talent", label: t("TYPES.Item.talent") },
				{ key: "specialty", label: t("TYPES.Item.specialty") }
			]
		}],
		row({ type, system }) {
			const kind = type === "class" ? system.tier || "base" : type;
			const label = type === "class" ? t(`spycraft.tiers.${kind}`) : t(`TYPES.Item.${type}`);
			return { facets: { kind }, badges: [{ label, hint: column("category") }], search: [label] };
		}
	},

	npcs: {
		fields: ["system.notes", "system.category", "system.tier"],
		groups: () => [
			{ key: "category", label: column("category"), chips: NPC_CATEGORIES.map((key) => ({ key, label: t(`spycraft.npc.categories.${key}`) })) },
			{
				key: "tier",
				label: t("spycraft.npc.tier"),
				chips: Object.keys(TIER_OFFSETS).map((key) => ({ key, label: NUMERALS[key - 1] }))
			}
		],
		row({ system }) {
			const category = system.category ? t(`spycraft.npc.categories.${system.category}`) : "";
			const tier = TIER_OFFSETS[system.tier] === undefined ? "" : String(system.tier);
			return {
				facets: { category: system.category, tier },
				badges: [
					...(category ? [{ label: category, hint: column("category") }] : []),
					...(tier ? [{ label: t("spycraft.catalog.tier", { tier: t(`spycraft.npc.tiers.${tier}`) }), hint: t("spycraft.npc.tier") }] : [])
				],
				summary: summarize(system.notes),
				search: [category]
			};
		}
	},

	agencies: {
		fields: ["system.notes"],
		groups: () => [],
		row: ({ system }) => ({ summary: summarize(system.notes) })
	}
};

/**
 * One entry as a row of its list (module/rules/catalog.js describes the row).
 * @param {string} key The list's key.
 * @param {{name: string, img: string, uuid: string, type: string, system: object, world: boolean}} entry
 */
export function catalogRow(key, entry) {
	const built = SOURCE_ROWS[key].row(entry);
	const system = entry.system ?? {};
	const summary = built.summary ?? summarize(system.description);
	const flags = [...(entry.world ? [{ label: t("spycraft.catalog.world") }] : []), ...(built.flags ?? [])];
	const badges = built.badges ?? [];
	return {
		key: entry.uuid,
		uuid: entry.uuid,
		type: entry.type,
		title: entry.name,
		img: entry.img,
		flags,
		badges,
		note: built.note ?? "",
		summary,
		facets: built.facets ?? {},
		search: searchIndex(entry.name, summary, built.note, built.search, badges.map((item) => item.label))
	};
}
