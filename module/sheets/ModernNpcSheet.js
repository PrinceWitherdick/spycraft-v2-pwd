import { t } from "../i18n.js";
import { meterShare as share } from "../rules/meter.js";
import { templatePath } from "../system-id.js";
import { sheetTool } from "./combat-context.js";
import { bindSkillFilter, FileSheetMixin, fileWeapon, healthMeters, keepDetailsOpen, markUses, skillPills, stampLabel, trackMeter } from "./file-parts.js";
import { NpcSheet } from "./NpcSheet.js";

/**
 * The combat statistics the rail draws as tiles; the Field tab's band has the rest (NpcSheet#combatStats). The GC die
 * heads the rail's GC dice, which are drawn only with their buttons: without them it stays on the Field tab.
 */
const RAIL_STATS = new Set(["defense", "initiative", "speed", "dr", "damageSave", "tough"]);

/** The play buttons drawn as tools atop the Field tab: what the GC does to the NPC, not what it does in a fight. */
const TOOL_ACTIONS = new Set(["promote", "cheatFate", "spendReputation"]);

/** The GC's dice buttons whose words are too long for the rail's tray, and the short words drawn instead. */
const DICE_SHORT = Object.freeze({
	boostDefense: "spycraft.agent.file.boostDefense",
	findImprovised: "spycraft.npc.file.diceShort.findImprovised",
	recoverLevel: "spycraft.npc.file.diceShort.recoverLevel"
});

/** The feats' stances, actions and moves, which the Field tab draws as the agent file does (action-button.hbs). */
const RULE_ACTIONS = new Set(["featStance", "featAction", "featMove"]);

/**
 * The Modern NPC sheet, rebuilt as the NPC's file after the agent's (M203–M207, ModernAgentSheet): the ops look in the
 * paper and terminal themes (styles/agent-file.css, shared by the scope `spycraft-file-sheet`, and styles/npc-file.css),
 * a rail down the left with what the GC needs every round (health as meters that take "+5" and "-7", Defense,
 * Initiative and Speed, the saves, the GC's dice, the conditions and injuries), a file card over the open tab, and the
 * tabs Field, Stat block, Disposition and Notes. The Field tab holds the attacks, special actions, what's in play, the
 * qualities' reminders and the skills, with Knowledge; the Stat block and Disposition tabs are NpcSheet's shared
 * templates. Edit mode redraws, as NpcSheet's does. Its own templates are in templates/actor/npc/modern/.
 */
export class ModernNpcSheet extends FileSheetMixin(NpcSheet, { fieldTab: "combat" }) {
	/**
	 * The skills list's filter, "skilled" or "all", All until the user picks (as the agent file's, §7); and what's typed in
	 * its search field, kept across redraws: the field has no name, so it never submits.
	 */
	#skills = { filter: "all", search: "" };

	/** Whether each `<details data-keep-open>` was left open, by its key, so a redraw keeps it that way. */
	#openDetails = new Map();

	static DEFAULT_OPTIONS = {
		classes: ["spycraft-npc-modern", "spycraft-file-sheet", "spycraft-ops"],
		// The agent file's width: under it the Field tab's two columns stack (styles/agent-file.css, "A narrow tab").
		position: { width: 920, height: 800 }
	};

	static PARTS = {
		rail: { template: templatePath("actor/npc/modern/rail.hbs") },
		header: { template: templatePath("actor/npc/modern/header.hbs") },
		tabs: { template: templatePath("actor/tab-rail.hbs") },
		combat: { template: templatePath("actor/npc/modern/field.hbs"), scrollable: [""] },
		build: { template: templatePath("actor/npc/build.hbs"), scrollable: [""] },
		disposition: { template: templatePath("actor/npc/disposition.hbs"), scrollable: [""] },
		notes: { template: templatePath("actor/notes.hbs"), scrollable: [""] }
	};

	static TABS = {
		primary: {
			initial: "combat",
			labelPrefix: "spycraft.npc.fileTabs",
			tabs: [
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
		return Object.assign(context, {
			file: this.#fileContext(context),
			field: this.#fieldContext(context)
		});
	}

	/**
	 * What the rail and the file card draw, from what NpcSheet already worked out.
	 * @param {object} context
	 * @returns {object}
	 */
	#fileContext(context) {
		const actor = this.actor;
		const system = actor.system;
		const stats = new Map(context.combatStats.map((stat) => [stat.key, stat]));
		// A standard NPC has no vitality or wounds: the damage it took this scene, which its Damage saves are made against
		// (p334). Its bar grows with the damage, held within the token's bar (system.health.max).
		const health = system.special ? healthMeters(system) : [{
			label: t("spycraft.npc.sceneDamage"), name: "system.sceneDamage", delta: "min0", value: system.sceneDamage,
			now: Math.min(system.sceneDamage, system.health.max), max: system.health.max,
			meter: share(system.sceneDamage, system.health.max), thin: true,
			amber: true, quiet: !system.sceneDamage, tooltip: t("spycraft.npc.sceneDamageHint")
		}];
		const tile = (key, extra = {}) => {
			const stat = stats.get(key);
			return stat ? { label: stat.label, value: stat.value, tooltip: stat.tooltip ?? "", ...extra } : null;
		};
		const warnings = context.header.warnings;
		return {
			kind: t(`spycraft.npc.file.kind.${system.category}`),
			// A standard NPC has no wounds to run out of.
			stamp: stampLabel(actor, { wounds: system.special ? system.wounds.value : 1 }),
			motivation: system.motivation?.trim() ?? "",
			appearance: system.appearance?.trim() ?? "",
			warnings,
			warningsLine: warnings.length === 1 ? t("spycraft.agent.file.thingToFix") : t("spycraft.agent.file.thingsToFix", { count: warnings.length }),
			meters: { health, tracks: [trackMeter("subdual", context.combat.subdual), trackMeter("stress", context.combat.stress)] },
			tiles: [
				tile("defense"),
				tile("initiative"),
				// Speed's number alone, with its unit small beside it.
				{ label: t("spycraft.agent.speed"), value: system.speed, sub: t("spycraft.agent.file.feet") },
				tile("dr"),
				// "Damage save" in full doesn't fit a tile: its words are its hint.
				tile("damageSave", { label: t("spycraft.npc.file.damageSaveShort"), tooltip: t("spycraft.npc.stats.damageSave") }),
				tile("tough")
			].filter(Boolean),
			saves: context.combat.saves.map((save) => ({ ...save, short: t(`spycraft.agent.file.savesShort.${save.key}`) })),
			gcDie: `d${system.gcDie}`,
			// The rail's tray is narrow: a button's words are short, its full name in its hint.
			dice: context.play.dice.map((button) => {
				const short = DICE_SHORT[button.action];
				return short ? { ...button, label: t(short), hint: [button.label, button.hint].filter(Boolean).join(". ") } : button;
			})
		};
	}

	/**
	 * The Field tab: the statistics the rail doesn't show, the attributes when any is off its start, the GC's tools, the
	 * attacks, the special actions, what's in play, the qualities' reminders and the skills.
	 * @param {object} context
	 * @returns {object}
	 */
	#fieldContext(context) {
		const actor = this.actor;
		const system = actor.system;
		const lower = (text) => text.toLocaleLowerCase(game.i18n.lang);
		const play = context.play;
		const tools = [
			...(context.combat.fighting ? [sheetTool("turnPanel")] : []),
			...(context.combat.rests ? [sheetTool("rest")] : []),
			...play.buttons.filter((button) => TOOL_ACTIONS.has(button.action))
		];
		// The feats' stances and actions, with whether a stance is on and an action's uses: the play buttons carry only
		// what the Combat tab's plain buttons drew.
		const owner = actor.isOwner;
		const actions = [
			...play.buttons.filter((button) => !TOOL_ACTIONS.has(button.action) && !RULE_ACTIONS.has(button.action))
				.map((button) => markUses({ ...button, tooltip: button.hint ?? "" })),
			...play.rules.map((entry) => markUses({ ...entry, rule: true, tooltip: entry.hint, disabled: !owner || Boolean(entry.disabled) }))
		];
		return {
			facts: context.combatStats.filter((stat) => !RAIL_STATS.has(stat.key) && (stat.key !== "gcDie" || !play.dice.length)),
			attributes: context.attributesShown && !this.editMode ? context.attributes : [],
			tools,
			weapons: context.combat.weapons.map((weapon) => this.#weaponRow(weapon)),
			unarmed: context.combat.unarmed,
			actions,
			inPlay: Boolean(play.alternate || play.camouflaged || play.clumsy || play.animal || play.construct),
			// The book's description where the GC imported it, in paragraphs and with the tables it names (NpcSheet's blocks).
			qualities: context.reminders.map((reminder, index) => ({ ...reminder, key: `${index}:${reminder.label}` })),
			skills: context.skills.map((skill) => ({
				...skill,
				...skillPills(system.skills[skill.key]),
				search: lower(skill.label),
				tooltip: `${t("spycraft.agent.cap")} ${skill.resultCap} · ${t("spycraft.agent.threat")} ${skill.threatRange} · ${t("spycraft.agent.error")} ${skill.errorRange}`
			})),
			knowledge: system.animal ? null : { total: context.knowledge, label: t("spycraft.npc.knowledge"), search: lower(t("spycraft.npc.knowledge")) },
			skillFilter: this.#skills.filter,
			skillSearch: this.#skills.search
		};
	}

	/**
	 * A weapon as the Field tab's ledger row (weapon-row.hbs): its row from combatContext, with its damage, error and
	 * threat and range apart, and what kind of weapon it is.
	 * @param {object} weapon
	 * @returns {object}
	 */
	#weaponRow(weapon) {
		const system = this.actor.items.get(weapon.id)?.system ?? {};
		return {
			...fileWeapon(weapon, system),
			damage: system.damageText ?? system.damage ?? "",
			range: system.range ?? ""
		};
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		keepDetailsOpen(this.element, this.#openDetails);
		// Skilled keeps the skilled skills and Knowledge.
		bindSkillFilter(this.element, this.#skills, (row) => row.dataset.ranked === "true");
	}
}
