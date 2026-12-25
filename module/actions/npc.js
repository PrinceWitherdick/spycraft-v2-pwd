import { packDocumentWhere } from "../apps/pack-entries.js";
import { ATTRIBUTES, ORIGIN_TYPES } from "../config.js";
import { CALIBER_KEYS } from "../data-models/npc.js";
import { t } from "../i18n.js";
import { abilityKey, classAbilityLevels } from "../rules/classes.js";
import { EQUIPMENT_KINDS, defaultAttributes } from "../rules/npc.js";
import { NATURAL_KIND_FLAG, NATURAL_POISON_FLAG, naturalAttack, poisonLinked } from "../rules/npc-qualities.js";
import { importedGrades, importedXpFit, parseStatBlock } from "../rules/stat-block.js";
import { SYSTEM_ID, packId } from "../system-id.js";
import { chooseOption, formDialog } from "./check.js";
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
			grades: importedGrades(parsed.category, parsed.grades, current.grades),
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
	const xpOff = await fitImportedXp(actor, parsed.xp);

	ui.notifications.info(t("spycraft.npc.imported", { name: actor.name }));
	const list = (parts) => parts.join("; ");
	if (parsed.unknown.length) ui.notifications.warn(t("spycraft.npc.importUnknown", { parts: list(parsed.unknown) }), { permanent: true });
	if (parsed.review.length) ui.notifications.warn(t("spycraft.npc.importReview", { parts: list(parsed.review) }), { permanent: true });
	if (missing.length) ui.notifications.warn(t("spycraft.npc.importMissing", { names: list(missing) }), { permanent: true });
	if (xpOff) ui.notifications.warn(t("spycraft.npc.importXpOff", xpOff), { permanent: true });
}

/**
 * Set the group setting and XP adjustment that bring the imported NPC's
 * reward to its stat block's printed XP (p454, p457). A special NPC is never a
 * group (p445).
 * @param {Actor} actor
 * @param {number|null} printed
 * @returns {Promise<{printed: number, total: number}|null>} The two rewards, when no adjustment brings them together.
 */
async function fitImportedXp(actor, printed) {
	if (printed === null || printed === undefined) return null;
	const groups = actor.system.category === "special" ? [false] : [true, false];
	const totals = new Map(groups.map((group) => [group, actor.clone({ system: { group, xpAdjustment: 0, xpPrintGap: 0 } }).system.xp.total]));
	const preferred = groups.includes(actor.system._source.group) ? actor.system._source.group : false;
	const fit = importedXpFit(printed, totals, preferred);
	if (fit) {
		await actor.update({ system: { group: fit.group, xpAdjustment: fit.adjustment, xpPrintGap: 0 } });
		return null;
	}
	await actor.update({ system: { ...(groups.length === 1 ? { group: false } : {}), xpAdjustment: 0, xpPrintGap: 0 } });
	return { printed, total: actor.system.xp.total };
}

/**
 * Link a natural poison to one of the NPC's attacks (Table 7.12's note, p451): another natural attack, or another
 * unarmed attack, which gains the injector quality to deliver a poison of the Caliber. The GC picks the attack when
 * there's more than one, and still names the poison and loads it as any injector's.
 * @param {Actor} actor
 * @param {number} caliber The poison's.
 * @returns {Promise<Item|null>} The attack's weapon, or null when there's none to link, or none was picked.
 */
async function linkNaturalPoison(actor, caliber) {
	const attacks = actor.items.filter((item) => item.type === "weapon" && item.system.category === "unarmed" && !item.getFlag(SYSTEM_ID, NATURAL_POISON_FLAG));
	if (!attacks.length) return void ui.notifications.warn(t("spycraft.npc.natural.noAttackToPoison", { name: actor.name }));
	const picked = attacks.length === 1 ? attacks[0].id : await chooseOption({
		title: t("spycraft.npc.natural.poisonWhich", { name: actor.name }), label: t("spycraft.npc.natural.poisonAttack"),
		options: attacks.map((item) => ({ value: item.id, label: item.name }))
	});
	const item = picked ? actor.items.get(picked) : null;
	if (!item) return null;
	await item.update({ "system.qualities": poisonLinked(item.system.qualities), [`flags.${SYSTEM_ID}.${NATURAL_POISON_FLAG}`]: Number(caliber) || 1 });
	ui.notifications.info(t("spycraft.npc.natural.poisonLinked", { weapon: item.name, caliber: Number(caliber) || 1 }));
	return item;
}

/**
 * A natural attack as an unarmed weapon's item data, with Table 7.12's damage, ranges and quality at its Caliber (p451).
 * It names which attack it is, for its attack type, grapple and target Size (module/actions/attack/roll.js).
 * @param {string} kind A key of NATURAL_ATTACKS.
 * @param {number} caliber
 * @param {object} [flags] This system's other flags for it.
 * @returns {object}
 */
export function naturalWeaponData(kind, caliber, flags = {}) {
	const { damage, errorThreat, qualities } = naturalAttack(kind, caliber);
	return {
		type: "weapon",
		name: t(`spycraft.npc.naturalAttacks.${kind}`),
		img: "icons/skills/melee/unarmed-punch-fist.webp",
		system: { category: "unarmed", caliber, damage, errorThreat, qualities, source: sourceFor(451) },
		flags: { [SYSTEM_ID]: { ...flags, [NATURAL_KIND_FLAG]: kind } }
	};
}

/**
 * Add a natural attack quality entry to the NPC as an unarmed weapon
 * (naturalWeaponData; p451). A poison makes no weapon: it's linked to
 * one of the NPC's other attacks.
 * @param {Actor} actor
 * @param {number} index The entry's place in `system.qualities`.
 * @returns {Promise<Item|null>}
 */
export async function makeNaturalWeapon(actor, index) {
	const entry = actor.system.qualities[index];
	const attack = entry && naturalAttack(entry.choice, entry.rank);
	if (attack?.action === "linked") return linkNaturalPoison(actor, entry.rank);
	if (!attack?.damage) return null;
	const [item] = await actor.createEmbeddedDocuments("Item", [naturalWeaponData(entry.choice, entry.rank)]);
	if (item) ui.notifications.info(t("spycraft.npc.weaponMade", { name: item.name }));
	return item ?? null;
}
