import { packDocumentWhere } from "../apps/pack-entries.js";
import { ATTRIBUTES, ORIGIN_TYPES } from "../config.js";
import { CALIBER_KEYS } from "../data-models/npc.js";
import { t } from "../i18n.js";
import { abilityKey, classAbilityLevels } from "../rules/classes.js";
import { EQUIPMENT_KINDS, NPC_GRADES, defaultAttributes } from "../rules/npc.js";
import { naturalAttack } from "../rules/npc-qualities.js";
import { parseStatBlock } from "../rules/stat-block.js";
import { packId } from "../system-id.js";
import { formDialog } from "./check.js";
import { sourceFor } from "../rules/books.js";

/**
 * NPC building from the sheet: importing a stat block written the book's
 * way (p445), and turning a natural attack into a weapon the Combat tab can
 * roll (Table 7.12, p451).
 */

/** The compendium each kind of named item is looked up in. */
const ITEM_PACKS = Object.freeze({ feat: "feats", specialty: "specialties", talent: "talents" });

/**
 * @param {string} name
 * @returns {string} The name without case, punctuation or spacing, for matching.
 */
const loose = (name) => String(name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Find an item by name in one of the system's compendiums.
 * @param {"feat"|"specialty"|"talent"} type
 * @param {string} name
 * @returns {Promise<object|null>} Item data ready to embed, or null.
 */
async function compendiumItem(type, name) {
	if (!name) return null;
	const document = await packDocumentWhere(ITEM_PACKS[type], (index) => index.find((row) => loose(row.name) === loose(name)));
	return document ? game.items.fromCompendium(document) : null;
}

/**
 * Ask for a stat block and rebuild the NPC from it. Its grades, attributes,
 * qualities, skills and equipment are replaced, and so are its feats,
 * Talent and Specialty, which are found by name in the compendiums. What
 * couldn't be read is reported.
 * @param {Actor} actor
 */
export async function importStatBlock(actor) {
	const form = await formDialog("import-stat-block", {}, t("spycraft.npc.importTitle"), {
		label: t("spycraft.npc.import"), icon: "fa-solid fa-file-import", okIcon: "fa-solid fa-file-import"
	});
	const text = String(form?.text ?? "").trim();
	if (!text) return;
	const parsed = parseStatBlock(text);
	const current = actor.system._source;

	// A class ability costs the lowest level a class gains it at (p448).
	const abilities = parsed.qualities.filter((entry) => entry.key === "classAbility");
	const classes = abilities.length ? await game.packs.get(packId("classes"))?.getDocuments() : null;
	if (classes) {
		const levels = classAbilityLevels(classes);
		for (const entry of abilities) {
			const level = levels.get(abilityKey(entry.choice));
			if (!level) continue;
			entry.rank = level;
			parsed.review = parsed.review.filter((part) => !part.includes(`(${entry.choice})`));
		}
	}
	const defaults = defaultAttributes(parsed.category);

	const found = [];
	const missing = [];
	const wanted = [
		...parsed.feats.map((name) => ["feat", name]),
		...(parsed.specialty ? [["specialty", parsed.specialty]] : []),
		...(parsed.talent ? [["talent", parsed.talent]] : [])
	];
	const items = await Promise.all(wanted.map(([type, name]) => compendiumItem(type, name)));
	for (const [index, data] of items.entries()) {
		if (data) found.push(data);
		else missing.push(wanted[index][1]);
	}

	await actor.update({
		...(parsed.name ? { name: parsed.name } : {}),
		system: {
			category: parsed.category,
			grades: Object.fromEntries(NPC_GRADES.map((key) => [key, parsed.grades[key] ?? (key === "wealth" ? 0 : current.grades[key])])),
			attributes: Object.fromEntries(ATTRIBUTES.map((key) => [key, { base: parsed.attributes[key] ?? defaults[key] }])),
			qualities: parsed.qualities,
			skilled: parsed.skilled,
			equipment: {
				...Object.fromEntries(EQUIPMENT_KINDS.map((kind) => [kind, Object.fromEntries(
					CALIBER_KEYS.map((key, index) => [key, parsed.equipment[kind]?.[index] ?? 0])
				)])),
				ammo: 0
			}
		}
	});
	const replaced = actor.items.filter((item) => item.type === "feat" || ORIGIN_TYPES.includes(item.type)).map((item) => item.id);
	if (replaced.length) await actor.deleteEmbeddedDocuments("Item", replaced);
	if (found.length) await actor.createEmbeddedDocuments("Item", found);

	ui.notifications.info(t("spycraft.npc.imported", { name: actor.name }));
	const list = (parts) => parts.join("; ");
	if (parsed.unknown.length) ui.notifications.warn(t("spycraft.npc.importUnknown", { parts: list(parsed.unknown) }), { permanent: true });
	if (parsed.review.length) ui.notifications.warn(t("spycraft.npc.importReview", { parts: list(parsed.review) }), { permanent: true });
	if (missing.length) ui.notifications.warn(t("spycraft.npc.importMissing", { names: list(missing) }), { permanent: true });
}

/**
 * Add a natural attack quality entry to the NPC as an unarmed weapon, with
 * Table 7.12's damage, ranges and quality at its Caliber (p451).
 * @param {Actor} actor
 * @param {number} index The entry's place in `system.qualities`.
 * @returns {Promise<Item|null>}
 */
export async function makeNaturalWeapon(actor, index) {
	const entry = actor.system.qualities[index];
	const attack = entry && naturalAttack(entry.choice, entry.rank);
	if (!attack?.damage) return null;
	const name = t(`spycraft.npc.naturalAttacks.${entry.choice}`);
	const [item] = await actor.createEmbeddedDocuments("Item", [{
		type: "weapon",
		name,
		img: "icons/skills/melee/unarmed-punch-fist.webp",
		system: {
			category: "unarmed",
			caliber: entry.rank,
			damage: attack.damage,
			errorThreat: attack.errorThreat,
			qualities: attack.qualities,
			source: sourceFor(451)
		}
	}]);
	if (item) ui.notifications.info(t("spycraft.npc.weaponMade", { name }));
	return item ?? null;
}
