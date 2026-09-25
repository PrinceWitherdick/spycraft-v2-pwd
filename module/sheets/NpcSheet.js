import { playerAgents } from "../actions/action-dice.js";
import { rollJoinCombat, setDisposition } from "../actions/disposition.js";
import { importStatBlock, makeNaturalWeapon } from "../actions/npc.js";
import { ATTRIBUTES, CALIBERS, ORIGIN_TYPES, SKILLS } from "../config.js";
import { CALIBER_KEYS } from "../data-models/npc.js";
import { signed, t } from "../i18n.js";
import { DAMAGE_KINDS } from "../rules/damage.js";
import { DISPOSITIONS, DISPOSITION_ORDER } from "../rules/disposition.js";
import { EQUIPMENT_KINDS, NPC_CATEGORIES, countedGrades, startingEquipment } from "../rules/npc.js";
import {
	ENTRY_QUALITIES,
	NATURAL_ATTACKS,
	NPC_QUALITIES,
	SEEK_TARGETS,
	TERRAINS,
	naturalAttack,
	qualityXp
} from "../rules/npc-qualities.js";
import { TIER_OFFSETS, gradeHealth, gradeNumeral, skillGradeBonus } from "../rules/npc-tables.js";
import { formatQuality, formatStatBlock } from "../rules/stat-block.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { actorSheetActions, enrichNotes, healthFormData, listFormData } from "./actor-sheets.js";
import { combatActions, combatContext } from "./combat-context.js";
import { membershipContext } from "./membership-context.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/** The quality entry lists edited by index. */
const ENTRY_LISTS = Object.freeze(["qualities", "skilled"]);

/** Items that count as NPC qualities (p449, p452–453). */
const QUALITY_ITEMS = Object.freeze(["feat", ...ORIGIN_TYPES]);

/** @param {string} key @returns {string} A quality's name. */
const qualityLabel = (key) => (NPC_QUALITIES[key] ? t(`spycraft.npc.qualityNames.${key}`) : key);

/** @param {string} key @returns {string} A quality's hint. */
const qualityHint = (key) => (NPC_QUALITIES[key] ? t(`spycraft.npc.qualityHints.${key}`) : "");

/** The sheet's choice lists and names, localized once: they don't change while the world is open. */
let fixedLists = null;

/** @returns {object} */
function lists() {
	if (fixedLists) return fixedLists;
	const gradeOptions = Object.fromEntries(Array.from({ length: 10 }, (_, index) => [index + 1, gradeNumeral(index + 1)]));
	const list = (key, values, prefix) => ({ key, options: values.map((value) => ({ value, label: t(`${prefix}.${value}`) })) });
	fixedLists = {
		gradeOptions,
		wealthOptions: { 0: t("spycraft.npc.none"), ...gradeOptions },
		categoryOptions: Object.fromEntries(NPC_CATEGORIES.map((key) => [key, `spycraft.npc.categories.${key}`])),
		tierOptions: Object.fromEntries(Object.keys(TIER_OFFSETS).map((tier) => [tier, `spycraft.npc.tiers.${tier}`])),
		qualityOptions: ENTRY_QUALITIES.map((key) => ({ value: key, label: qualityLabel(key) }))
			.sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang))
			.reduce((choices, { value, label }) => Object.assign(choices, { [value]: label }), {}),
		// Suggestions for the quality choices that name something from a list.
		choiceLists: [
			list("damageType", Object.keys(DAMAGE_KINDS), "spycraft.damageTypes"),
			list("terrain", TERRAINS, "spycraft.npc.terrains"),
			list("seekTarget", SEEK_TARGETS, "spycraft.npc.seekTargets"),
			list("naturalAttack", Object.keys(NATURAL_ATTACKS), "spycraft.npc.naturalAttacks")
		],
		skillNames: Object.fromEntries(Object.keys(SKILLS).map((key) => [key, t(`spycraft.skills.${key}`)])),
		categoryNames: Object.fromEntries(NPC_CATEGORIES.map((key) => [key, t(`spycraft.npc.categories.${key}`)])),
		caliberLabels: CALIBERS.map((caliber) => gradeNumeral(caliber))
	};
	return fixedLists;
}

/**
 * An NPC's sheet (p443–454). The Stat block tab builds the NPC the way the
 * book does: grades, attributes, qualities, skilled skills and equipment,
 * with the bonuses each gives at the current Threat Level and the XP
 * reward they add up to. The Combat and Skills tabs roll with the results.
 */
export class NpcSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "spycraft", "spycraft-actor-window", "spycraft-npc"],
		position: { width: 720, height: 800 },
		window: { resizable: true },
		form: { submitOnChange: true },
		actions: {
			addQuality: NpcSheet.#onAddQuality,
			deleteQuality: NpcSheet.#onDeleteQuality,
			makeWeapon: NpcSheet.#onMakeWeapon,
			addSkilled: NpcSheet.#onAddSkilled,
			deleteSkilled: NpcSheet.#onDeleteSkilled,
			copyStatBlock: NpcSheet.#onCopyStatBlock,
			importStatBlock: NpcSheet.#onImportStatBlock,
			joinCombat: NpcSheet.#onJoinCombat,
			...actorSheetActions,
			...combatActions
		}
	};

	static PARTS = {
		header: { template: templatePath("actor/npc/header.hbs") },
		tabs: { template: "templates/generic/tab-navigation.hbs" },
		build: { template: templatePath("actor/npc/build.hbs"), scrollable: [""] },
		combat: { template: templatePath("actor/npc/combat.hbs"), scrollable: [""] },
		skills: { template: templatePath("actor/npc/skills.hbs"), scrollable: [""] },
		disposition: { template: templatePath("actor/npc/disposition.hbs"), scrollable: [""] },
		notes: { template: templatePath("actor/notes.hbs"), scrollable: [""] }
	};

	static TABS = {
		primary: {
			initial: "combat",
			labelPrefix: "spycraft.npc.tabs",
			tabs: [
				{ id: "combat", icon: "fa-solid fa-crosshairs" },
				{ id: "skills", icon: "fa-solid fa-list-check" },
				{ id: "build", icon: "fa-solid fa-sliders" },
				{ id: "disposition", icon: "fa-solid fa-handshake" },
				{ id: "notes", icon: "fa-solid fa-book-open" }
			]
		}
	};

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const actor = this.actor;
		const system = actor.system;
		const used = system.threatLevels.used;
		const fixed = lists();

		return Object.assign(context, {
			actor,
			system,
			header: this.#headerContext(),
			membership: membershipContext(actor),
			missionLevel: system.threatLevels.met,
			categoryOptions: fixed.categoryOptions,
			tierOptions: fixed.tierOptions,
			hasCommander: system.qualities.some((entry) => entry.key === "commander"),
			gradeOptions: fixed.gradeOptions,
			grades: countedGrades(system.category).map((key) => ({
				key,
				label: t(`spycraft.npc.gradeNames.${key}`),
				grade: system.grades[key],
				options: key === "wealth" ? fixed.wealthOptions : fixed.gradeOptions,
				bonus: this.#gradeBonus(key)
			})),
			attributes: ATTRIBUTES.map((key) => {
				const attribute = system.attributes[key];
				return {
					key,
					label: t(`spycraft.attributesAbbr.${key}`),
					base: attribute.base,
					value: attribute.value,
					talent: attribute.talent ? signed(attribute.talent) : "",
					mod: signed(attribute.mod)
				};
			}),
			choiceLists: fixed.choiceLists,
			qualities: system.qualities.map((entry, index) => this.#qualityRow(entry, index)),
			qualityOptions: fixed.qualityOptions,
			derivedQualities: this.#derivedQualities(),
			skillOptions: fixed.skillNames,
			skilled: system.skilled.map((entry, index) => ({
				index,
				...entry,
				focusSkill: SKILLS[entry.skill]?.focus ?? false,
				bonus: signed(skillGradeBonus(entry.grade, used))
			})),
			caliberLabels: fixed.caliberLabels,
			equipment: this.#equipmentRows(),
			ownedItems: actor.items.filter((item) => QUALITY_ITEMS.includes(item.type))
				.sort((a, b) => (a.type.localeCompare(b.type)) || (a.sort - b.sort))
				.map((item) => ({ id: item.id, name: item.name, img: item.img, typeLabel: t(`TYPES.Item.${item.type}`) })),
			originNotes: [...system.origin.feats, ...system.origin.notes],
			reward: this.#rewardRows(),
			statBlock: this.#statBlock(),
			combatStats: this.#combatStats(),
			reminders: [...new Set(system.qualities.map((entry) => entry.key))].filter((key) => NPC_QUALITIES[key])
				.map((key) => ({ label: qualityLabel(key), hint: qualityHint(key) })),
			combat: combatContext(actor),
			knowledge: signed(system.knowledge),
			skills: this.#skillsContext(),
			disposition: this.#dispositionContext(),
			isGM: game.user.isGM,
			enrichedNotes: await enrichNotes(actor)
		});
	}

	/** How the NPC feels about each agent, and what that does (Table 7.14, p459). */
	#dispositionContext() {
		const system = this.actor.system;
		const grade = (key) => t(`spycraft.disposition.grades.${key}`);
		const range = (entry, kind) => (entry[kind] ? t(`spycraft.disposition.${kind}Range`, { value: entry[kind] }) : "");
		const cell = (entry, kind) => [signed(entry.modifier), range(entry, kind)].filter(Boolean).join(" · ");
		return {
			immune: system.dispositionImmune,
			gradeOptions: Object.fromEntries(DISPOSITION_ORDER.map((key) => [key, grade(key)])),
			rows: playerAgents().map((agent) => {
				const key = system.dispositionToward(agent.id);
				const row = DISPOSITIONS[key];
				const start = system.dispositions.find((entry) => entry.actor === agent.id)?.start;
				return {
					id: agent.id,
					name: agent.name,
					img: agent.img,
					grade: key,
					start: start && start !== key ? t("spycraft.disposition.startedAt", { grade: grade(start) }) : "",
					intimacy: cell(row.intimacy, "error"),
					fondness: cell(row.fondness, row.fondness.threat ? "threat" : "error"),
					loyalty: row.loyalty,
					combat: `${row.combat.dc ?? t("spycraft.disposition.triumphOnly")} / ${row.combat.join}`,
					priority: `×${Math.round(row.priority * 100) / 100}`
				};
			})
		};
	}

	/** The header: type, Threat Level, XP and anything to check. */
	#headerContext() {
		const system = this.actor.system;
		const { met, used } = system.threatLevels;
		const type = [t(`spycraft.npc.categories.${system.category}`)];
		if (system.villain !== "standard") type.push(t(`spycraft.npc.villains.${system.villain}`));
		return {
			typeLine: type.join(", "),
			levelLine: t("spycraft.npc.usedLevel", { value: used }),
			levelHint: t("spycraft.npc.usedLevelHint", { met }),
			xpHint: system.special
				? t("spycraft.npc.xpMission", { xp: system.xp.total, mission: system.xp.mission })
				: t("spycraft.npc.xpLine", { xp: system.xp.total }),
			damageSave: signed(system.damageSaveTotal),
			warnings: system.warnings.map(({ key, data = {} }) => t(`spycraft.npc.warnings.${key}`, {
				...data,
				quality: data.quality ? qualityLabel(data.quality) : "",
				attribute: data.attribute ? t(`spycraft.attributesAbbr.${data.attribute}`) : "",
				skill: data.skill ? t(`spycraft.skills.${data.skill}`) : ""
			}))
		};
	}

	/**
	 * What a grade gives at the Threat Level the NPC is built at (Table 7.11).
	 * @param {string} key
	 * @returns {string}
	 */
	#gradeBonus(key) {
		const system = this.actor.system;
		if (key === "wealth") return "";
		if (key === "vitality") {
			const health = gradeHealth(system.grades.vitality, system.threatLevels.used);
			return `${health.vitality}/${health.wounds}`;
		}
		return signed(system.stats[key]);
	}

	/**
	 * One quality entry as the Stat block tab shows it.
	 * @param {{key: string, rank: number, choice: string}} entry
	 * @param {number} index
	 */
	#qualityRow(entry, index) {
		const def = NPC_QUALITIES[entry.key];
		const attack = entry.key === "naturalAttack" ? naturalAttack(entry.choice, entry.rank) : null;
		return {
			index,
			key: entry.key,
			label: qualityLabel(entry.key),
			hint: qualityHint(entry.key),
			rankLabel: def?.rank ? t(`spycraft.npc.ranks.${def.rank}`) : "",
			rank: entry.rank,
			minRank: def?.minRank ?? 1,
			maxRank: def?.maxRank ?? def?.max ?? null,
			choice: Boolean(def?.choice),
			list: def?.choice && def.choice !== "text" ? def.choice : null,
			value: entry.choice,
			xp: signed(qualityXp(entry)),
			attack: attack ? [attack.damage, attack.errorThreat, attack.qualities].filter(Boolean).join(" · ") : "",
			canMakeWeapon: this.isEditable && Boolean(attack?.damage)
		};
	}

	/** The qualities other entries stand for: owned feats and origins, attributes and skilled. */
	#derivedQualities() {
		const system = this.actor.system;
		const { parts } = system.xp;
		const named = (type) => this.actor.items.find((item) => item.type === type)?.name;
		const rows = [];
		const feats = this.actor.items.filter((item) => item.type === "feat").length;
		if (feats) rows.push({ key: "feat", label: t("spycraft.npc.derivedQualities.feat", { count: feats }), xp: parts.feats });
		if (named("specialty")) rows.push({ key: "specialty", label: t("spycraft.npc.derivedQualities.specialty", { name: named("specialty") }), xp: parts.specialty });
		if (named("talent")) rows.push({ key: "talented", label: t("spycraft.npc.derivedQualities.talented", { name: named("talent") }), xp: parts.talent });
		if (parts.attributes) rows.push({ key: parts.attributes > 0 ? "superiorAttribute" : "inferiorAttribute", label: t("spycraft.npc.derivedQualities.attributes"), xp: parts.attributes });
		if (system.skilled.length) rows.push({ key: "skilled", label: t("spycraft.npc.derivedQualities.skilled", { count: system.skilled.length }), xp: parts.skilled });
		return rows.map((row) => ({ ...row, hint: qualityHint(row.key), xp: signed(row.xp) }));
	}

	/** Equipment by kind and Caliber, with what each row adds to the XP reward. */
	#equipmentRows() {
		const system = this.actor.system;
		const start = startingEquipment(system.category, system.group && !system.special);
		return EQUIPMENT_KINDS.map((kind) => ({
			kind,
			label: t(`spycraft.npc.equipmentKinds.${kind}`),
			startLabel: t("spycraft.npc.start", { count: start[kind] }),
			counts: CALIBER_KEYS.map((key, index) => ({ key, value: system.equipment[kind][key], caliber: gradeNumeral(index + 1) })),
			xp: signed(system.xp.gear.kinds[kind].xp)
		}));
	}

	/** The XP reward, part by part (p448, p452). */
	#rewardRows() {
		const { xp, special } = this.actor.system;
		const label = (key) => t(`spycraft.npc.rewardParts.${key}`);
		return [
			{ label: label("base"), value: xp.base },
			{ label: label("gear"), value: signed(xp.gear.total) },
			{ label: label("qualities"), value: signed(xp.qualities) },
			...(xp.floored ? [{ label: label("floored"), value: Math.ceil(xp.base / 2) }] : []),
			{ label: label("total"), value: xp.total },
			...(special ? [{ label: label("mission"), value: xp.mission }] : [])
		];
	}

	/** The NPC written out as a stat block (p445). */
	#statBlock() {
		const actor = this.actor;
		const system = actor.system;
		const itemNames = (type) => actor.items.filter((item) => item.type === type).map((item) => item.name);
		const attributes = (above) => ATTRIBUTES.filter((key) => (above ? system.attributes[key].base > 10 : system.attributes[key].base < 10)
			&& !(system.animal && key === "int" && system.attributes[key].base === 2))
			.map((key) => `${t(`spycraft.attributesAbbr.${key}`)} ${system.attributes[key].base}`);
		const listed = (key, names) => (names.length ? [`${qualityLabel(key).toLowerCase()} (${names.join(", ")})`] : []);
		const qualities = [
			...system.qualities.map((entry) => formatQuality(entry, qualityLabel(entry.key).toLowerCase())),
			...listed("feat", itemNames("feat")),
			...listed("inferiorAttribute", attributes(false)),
			...listed("specialty", itemNames("specialty")),
			...listed("superiorAttribute", attributes(true)),
			...listed("talented", itemNames("talent"))
		].sort((a, b) => a.localeCompare(b, game.i18n.lang));
		return formatStatBlock({
			name: actor.name,
			category: system.category,
			xp: system.xp.total,
			grades: system.grades,
			skilled: system.skilled,
			equipment: system.equipmentCounts,
			qualities
		}, {
			skills: lists().skillNames,
			categories: lists().categoryNames
		});
	}

	/** The numbers the Combat tab leads with. */
	#combatStats() {
		const system = this.actor.system;
		const stat = (label, value, tooltip) => ({ label, value, tooltip });
		const resistances = Object.entries(system.resistanceMap)
			.map(([type, value]) => `${t(`spycraft.damageTypes.${type}`)} ${value}`).join(", ");
		return [
			stat(t("spycraft.agent.defense"), system.defense.total),
			stat(t("spycraft.agent.initiative"), signed(system.initiative.total)),
			stat(t("spycraft.agent.melee"), signed(system.attackBonus.melee)),
			stat(t("spycraft.agent.ranged"), signed(system.attackBonus.ranged)),
			...(system.special ? [] : [stat(t("spycraft.npc.stats.damageSave"), signed(system.damageSaveTotal))]),
			...(system.tough ? [stat(t("spycraft.npc.stats.tough"), `${system.toughUsed}/${system.tough}`, t("spycraft.npc.stats.toughUsed", { used: system.toughUsed, tough: system.tough }))] : []),
			stat(t("spycraft.agent.speed"), t("spycraft.agent.feet", { value: system.speed })),
			...(system.flightSpeed ? [stat(t("spycraft.npc.stats.flight"), t("spycraft.agent.feet", { value: system.flightSpeed }))] : []),
			stat(t("spycraft.npc.stats.size"), t(`spycraft.sizes.${system.size}`)),
			...(system.dr ? [stat(t("spycraft.npc.stats.dr"), system.dr)] : []),
			...(resistances ? [stat(t("spycraft.npc.stats.resistances"), resistances)] : []),
			...(system.susceptible.length
				? [stat(t("spycraft.npc.stats.susceptible"), system.susceptible.map((type) => (DAMAGE_KINDS[type] ? t(`spycraft.damageTypes.${type}`) : type)).join(", "))]
				: []),
			stat(t("spycraft.npc.stats.gcDie"), `d${system.gcDie}`),
			...(system.fearDc ? [stat(t("spycraft.npc.stats.fearDc"), system.fearDc)] : []),
			...(system.animal ? [stat(t("spycraft.npc.stats.trainingDc"), system.trainingDc)] : [])
		];
	}

	/** The skills an NPC can use, with the numbers the roll starts from. */
	#skillsContext() {
		const system = this.actor.system;
		return Object.entries(SKILLS).filter(([key]) => system.skills[key].available).map(([key, config]) => {
			const skill = system.skills[key];
			return {
				key,
				label: t(`spycraft.skills.${key}`),
				attributes: config.attributes.map((attribute) => t(`spycraft.attributesAbbr.${attribute}`)).join("/"),
				focuses: [...skill.focuses].join(", "),
				ranks: skill.ranks,
				classSkill: skill.classSkill,
				bonus: skill.bonuses.map(({ total }) => signed(total)).join("/"),
				resultCap: skill.resultCap,
				threatRange: skill.threatRange,
				errorRange: skill.errorRange,
				untrained: skill.untrained
			};
		});
	}

	/**
	 * A special NPC's current vitality and wounds are typed in, but stored as
	 * damage taken. Quality and skilled rows come back keyed by index, and are
	 * merged into the stored lists.
	 * @override
	 */
	_processFormData(event, form, formData) {
		return listFormData(this.actor, healthFormData(this.actor, super._processFormData(event, form, formData)), ENTRY_LISTS);
	}

	/**
	 * An NPC has one Talent and one Specialty at most (p452–453): a new one replaces the old.
	 * @override
	 */
	async _onDropItem(event, item) {
		if (this.actor.isOwner && item.parent?.uuid !== this.actor.uuid && ORIGIN_TYPES.includes(item.type)) {
			const old = this.actor.items.filter((owned) => owned.type === item.type).map((owned) => owned.id);
			if (old.length) await this.actor.deleteEmbeddedDocuments("Item", old);
		}
		return super._onDropItem(event, item);
	}

	/**
	 * Change one of the entry lists.
	 * @param {"qualities"|"skilled"} path
	 * @param {(list: object[]) => object[]} change
	 */
	async #changeList(path, change) {
		const list = foundry.utils.deepClone(this.actor.system._source[path]);
		await this.actor.update({ [`system.${path}`]: change(list) });
	}

	/** @param {HTMLElement} target @returns {number} */
	static #index(target) {
		return Number(target.closest("[data-index]")?.dataset.index);
	}

	static async #onAddQuality() {
		const key = this.element.querySelector("[data-new-quality]")?.value;
		const def = NPC_QUALITIES[key];
		if (!def) return;
		// A foil's modifier starts at +0; everything else at its first rank.
		const rank = key === "foil" ? 0 : 1;
		await this.#changeList("qualities", (list) => [...list, { key, rank, choice: "" }]);
	}

	static async #onDeleteQuality(_event, target) {
		const index = NpcSheet.#index(target);
		await this.#changeList("qualities", (list) => list.filter((_, other) => other !== index));
	}

	static async #onMakeWeapon(_event, target) {
		await makeNaturalWeapon(this.actor, NpcSheet.#index(target));
	}

	static async #onAddSkilled() {
		const taken = new Set(this.actor.system.skilled.map((entry) => entry.skill));
		const skill = Object.keys(SKILLS).find((key) => !taken.has(key) && this.actor.system.skills[key].available) ?? "notice";
		await this.#changeList("skilled", (list) => [...list, { skill, grade: 5, focus: "" }]);
	}

	static async #onDeleteSkilled(_event, target) {
		const index = NpcSheet.#index(target);
		await this.#changeList("skilled", (list) => list.filter((_, other) => other !== index));
	}

	static async #onCopyStatBlock() {
		await game.clipboard.copyPlainText(this.element.querySelector(".spycraft-npc__statblock")?.textContent ?? "");
		ui.notifications.info(t("spycraft.npc.copied"));
	}

	static async #onImportStatBlock() {
		await importStatBlock(this.actor);
	}

	static async #onJoinCombat() {
		await rollJoinCombat(this.actor);
	}

	/**
	 * Disposition selects change the stored list directly, since a shift is
	 * held to 2 grades a mission (p459); the GM may hold Shift to set it outright.
	 * @override
	 */
	async _onRender(context, options) {
		await super._onRender(context, options);
		for (const select of this.element.querySelectorAll("select[data-disposition]")) {
			select.addEventListener("change", async (event) => {
				event.stopPropagation();
				const agentId = select.closest("[data-agent-id]")?.dataset.agentId;
				// The update re-renders the sheet; only a refused or held-back change needs the select put back.
				const set = await setDisposition(this.actor, agentId, select.value, { force: game.user.isGM && this.#forceDisposition });
				if (set !== select.value) this.render();
			});
			select.addEventListener("pointerdown", (event) => {
				this.#forceDisposition = event.shiftKey;
			});
		}
	}

	/** Whether the GM held Shift while choosing a disposition. */
	#forceDisposition = false;
}
