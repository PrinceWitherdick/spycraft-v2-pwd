import { rollSkillCheck } from "../actions/check.js";
import { ORIGIN_TYPES } from "../config.js";
import { t } from "../i18n.js";
import { NPC_CATEGORIES, equipmentToPick } from "../rules/npc.js";
import { NPC_QUALITIES } from "../rules/npc-qualities.js";
import { gradeNumeral } from "../rules/npc-tables.js";
import { templatePath } from "../system-id.js";
import { blankRows } from "./actor-sheets.js";
import { NpcSheet } from "./NpcSheet.js";

/** The record sheet's Statistics box, line by line (p495). */
const STATISTICS = Object.freeze([
	["initiative", "defense", "damageSave", "competence"],
	["attack", "resilience", "vitality"]
]);

/** How many ruled lines the record sheet gives its Skills, Qualities and Gear (p495). */
const LINES = Object.freeze({ skills: 6, qualities: 2, gear: 4 });

/**
 * Where a Statistics pair sits, as CSS custom properties for its label and line (styles/classic-worksheet.css): on
 * the form's grid of four pairs a line; folded to two a line for a narrow sheet, the third and fourth pairs going
 * under the first two lines; and one a line for a narrower one still, in that order.
 * @param {number} row  The form's line, from 0.
 * @param {number} pair Its place on the line, from 0.
 * @returns {string} The style attribute's value.
 */
function statPlace(row, pair) {
	const narrowRow = row + 1 + (pair >= 2 ? STATISTICS.length : 0);
	const narrowCol = 2 * (pair % 2) + 1;
	return [
		`--row: ${row + 1}`, `--col: ${2 * pair + 1}`, `--line: ${2 * pair + 2}`,
		`--narrow-row: ${narrowRow}`, `--narrow-col: ${narrowCol}`, `--narrow-line: ${narrowCol + 1}`,
		`--single-row: ${2 * (narrowRow - 1) + (pair % 2) + 1}`
	].join("; ");
}

/**
 * The qualities split over the Qualities box's two lines, in order, the break where the two come closest to the same
 * length of text. It falls between qualities unless that leaves the lines far apart, as one long feat list would;
 * then it may fall between the items in a quality's brackets. Each piece carries its comma, and its quality's hint.
 * The last line that holds any carries the On Build link (`onBuild`).
 * @param {{text: string, hint: string}[]} qualities
 * @returns {[{pieces: object[], onBuild: boolean}, {pieces: object[], onBuild: boolean}]}
 */
function halves(qualities) {
	const pieces = qualities.flatMap((quality, index) => quality.text.split(/(?<=,) /).map((text, part, all) => ({
		text: index < qualities.length - 1 && part === all.length - 1 ? `${text},` : text,
		hint: quality.hint,
		between: part === 0 && index > 0
	})));
	// The length of text before each split.
	const before = [0];
	for (const piece of pieces) before.push(before.at(-1) + piece.text.length + 1);
	const total = before.at(-1);
	const imbalance = (split) => Math.abs(2 * before[split] - total);
	const best = (splits) => splits.reduce((found, split) => (found === null || imbalance(split) < imbalance(found) ? split : found), null);
	const splits = pieces.map((_piece, index) => index).slice(1);
	const between = best(splits.filter((split) => pieces[split].between));
	const anywhere = best(splits);
	const split = between !== null && imbalance(between) <= total / 4 ? between : anywhere ?? pieces.length;
	const second = pieces.slice(split);
	return [{ pieces: pieces.slice(0, split), onBuild: !second.length }, { pieces: second, onBuild: second.length > 0 }];
}

/** Item types the Gear box leaves to the Qualities box: they count as qualities (p449, p452–453). */
const NOT_GEAR = Object.freeze(["feat", ...ORIGIN_TYPES]);

/**
 * The Classic NPC sheet: the book's NPC/Animal Record Sheet (p495) as its
 * first page, Record, with the Modern sheet's Combat, Stat block, Disposition
 * and Notes tabs after it. The Record edits what the record sheet holds (the
 * category, motivation, appearance, grades and skilled skills), so the Stat
 * block and Disposition tabs leave those out (`classic` in the context). The
 * Modern sheet (NpcSheet) supplies the context and actions; this one only lays
 * them out, adding a roll for any skill the Record doesn't list.
 */
export class ClassicNpcSheet extends NpcSheet {
	static DEFAULT_OPTIONS = {
		classes: ["spycraft-npc-classic", "spycraft-classic", "spycraft-worksheet-sheet"],
		position: { width: 760 },
		actions: {
			rollOtherSkill: ClassicNpcSheet.#onRollOtherSkill
		}
	};

	static PARTS = {
		tabs: { template: templatePath("actor/tab-rail.hbs") },
		record: { template: templatePath("actor/npc/classic/record.hbs"), scrollable: [""] },
		combat: { template: templatePath("actor/npc/combat.hbs"), scrollable: [""] },
		build: { template: templatePath("actor/npc/build.hbs"), scrollable: [""] },
		disposition: { template: templatePath("actor/npc/disposition.hbs"), scrollable: [""] },
		notes: { template: templatePath("actor/notes.hbs"), scrollable: [""] }
	};

	static TABS = {
		primary: {
			initial: "record",
			labelPrefix: "spycraft.npc.classicTabs",
			tabs: [
				{ id: "record", icon: "fa-solid fa-file" },
				{ id: "combat", icon: "fa-solid fa-crosshairs" },
				{ id: "build", icon: "fa-solid fa-sliders" },
				{ id: "disposition", icon: "fa-solid fa-handshake" },
				{ id: "notes", icon: "fa-solid fa-book-open" }
			]
		}
	};

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const system = this.actor.system;
		const grades = new Map(context.grades.map((grade) => [grade.key, grade]));
		const skillBonus = new Map(context.skills.map((skill) => [skill.key, skill.bonus]));
		const skills = context.skilled.map((entry) => ({ ...entry, total: skillBonus.get(entry.skill) ?? entry.bonus }));
		const qualities = context.qualityLines.map((line) => ({
			text: line.text,
			hint: NPC_QUALITIES[line.key] ? t(`spycraft.npc.qualityHints.${line.key}`) : ""
		}));
		const gear = this.#gearRows(context);
		const wealth = grades.get("wealth");
		return Object.assign(context, {
			classic: true,
			// "NPC/Group/Animal Name", free to break after a slash when the identity box is narrow.
			nameLabel: t("spycraft.npc.record.name").replaceAll("/", "/​"),
			// Standard NPC, Special NPC and Animal, the record sheet's boxes and the one it leaves out.
			categoryTicks: NPC_CATEGORIES.map((key) => ({
				key, label: t(`spycraft.npc.record.${key}`), on: system.category === key
			})),
			// Each in its place on the form's grid, a label column then a line column apiece; a narrow sheet folds the
			// right two pairs of each line under the left two (styles/classic-worksheet.css). A grade the category has
			// none of, like an animal's Competence, is left out, and its place left empty; but Damage Save Bonus, as on
			// the form, always shows, its line blank for a special NPC.
			statistics: STATISTICS.flatMap((line, row) => line.map((key, pair) => ({ key, place: statPlace(row, pair) })))
				.filter(({ key }) => grades.has(key) || key === "damageSave")
				.map(({ key, place }) => ({ key, place, label: t(`spycraft.npc.record.${key}`), grade: grades.get(key) })),
			// A standard NPC's damage this scene and Tough take the second line's empty places.
			healthPlaces: { sceneDamage: statPlace(1, 2), tough: statPlace(1, 3) },
			recordSkills: skills,
			skillBlanks: blankRows(LINES.skills, skills.length),
			otherSkillOptions: Object.fromEntries(context.skills.map((skill) => [skill.key, skill.label])),
			wealth: wealth ?? null,
			// In the record sheet's order, not WEALTH_STATS's.
			// Three pairs on one line, or one a line for a narrow sheet.
			wealthLines: ["spendingCash", "lifestyle", "possessions"].map((key, index) => ({
				key, label: t(`spycraft.wealth.${key}`), value: wealth?.numeral ?? "—",
				place: `--row: 1; --col: ${2 * index + 1}; --line: ${2 * index + 2}; --single-row: ${index + 1}`
			})),
			recordQualities: halves(qualities),
			gear,
			gearBlanks: blankRows(LINES.gear, gear.length),
			// The Combat tab's health, read here; it's typed on the Record.
			combatStats: [...this.#healthTiles(), ...context.combatStats]
		});
	}

	/**
	 * The Gear box's rows: the weapons, with their attack buttons; the other owned gear; and the equipment by kind and
	 * Caliber still to be picked (p445–447).
	 * @param {object} context
	 * @returns {object[]}
	 */
	#gearRows(context) {
		const weapons = context.combat.weapons.map((weapon) => ({ weapon }));
		const weaponIds = new Set(context.combat.weapons.map((weapon) => weapon.id));
		const items = this.actor.items.filter((item) => !NOT_GEAR.includes(item.type) && !weaponIds.has(item.id))
			.sort((a, b) => a.type.localeCompare(b.type) || a.sort - b.sort)
			.map((item) => ({ item: { id: item.id, name: item.name, typeLabel: t(`TYPES.Item.${item.type}`) } }));
		// Only the picks the NPC's items don't fill yet, at the Calibers it carries (big budget or shoe string move them).
		const system = this.actor.system;
		const toPick = equipmentToPick(system.equipmentCarried ?? system.equipmentCounts,
			this.actor.items.map((item) => ({ type: item.type, caliber: item.system.caliber })));
		const equipment = context.equipment.map((row) => {
			const counts = (toPick[row.kind] ?? []).map((count, index) => (count > 0 ? t("spycraft.npc.record.equipmentCount", { count, caliber: gradeNumeral(index + 1) }) : "")).filter(Boolean);
			return counts.length ? { equipment: t("spycraft.npc.record.equipmentLine", { kind: row.label, counts: counts.join(", ") }) } : null;
		}).filter(Boolean);
		return [...weapons, ...items, ...equipment];
	}

	/** Vitality and wounds for a special NPC, or the damage this scene, as read-only tiles for the Combat tab. */
	#healthTiles() {
		const system = this.actor.system;
		const tile = (label, value) => ({ label, value });
		if (system.special) {
			return [
				// Blood of Heroes' temporary vitality, while it lasts (p84; M94).
				tile(t("spycraft.agent.vitality"), `${system.vitality.value}/${system.vitality.max}${system.vitality.temp ? ` ${t("spycraft.agent.tempVitality", { value: system.vitality.temp })}` : ""}`),
				tile(t("spycraft.agent.wounds"), `${system.wounds.value}/${system.wounds.max}`)
			];
		}
		return [tile(t("spycraft.npc.sceneDamage"), system.sceneDamage)];
	}

	/** Roll a skill the Record doesn't list, picked beside its roll button. */
	static async #onRollOtherSkill() {
		const skill = this.element.querySelector("[data-other-skill]")?.value;
		if (skill) await rollSkillCheck(this.actor, skill);
	}
}
