import { rollSkillCheck } from "../actions/check.js";
import { ORIGIN_TYPES } from "../config.js";
import { t } from "../i18n.js";
import { NPC_CATEGORIES } from "../rules/npc.js";
import { NPC_QUALITIES } from "../rules/npc-qualities.js";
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
			// Standard NPC, Special NPC and Animal, the record sheet's boxes and the one it leaves out.
			categoryTicks: NPC_CATEGORIES.map((key) => ({
				key, label: t(`spycraft.npc.record.${key}`), on: system.category === key
			})),
			statistics: STATISTICS.map((line) => line.map((key) => ({
				key,
				label: t(`spycraft.npc.record.${key}`),
				// A grade the category has none of, like an animal's Competence, is struck through.
				grade: grades.get(key) ?? null
			}))),
			recordSkills: skills,
			skillBlanks: blankRows(LINES.skills, skills.length),
			otherSkillOptions: Object.fromEntries(context.skills.map((skill) => [skill.key, skill.label])),
			wealth: wealth ?? null,
			// In the record sheet's order, not WEALTH_STATS's.
			wealthLines: ["spendingCash", "lifestyle", "possessions"].map((key) => ({
				label: t(`spycraft.wealth.${key}`), value: wealth?.numeral ?? "—"
			})),
			recordQualities: qualities,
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
		const equipment = context.equipment.map((row) => {
			const counts = row.counts.filter((count) => count.value > 0).map((count) => `${count.value} × ${count.caliber}`);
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
				tile(t("spycraft.agent.vitality"), `${system.vitality.value}/${system.vitality.max}`),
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
