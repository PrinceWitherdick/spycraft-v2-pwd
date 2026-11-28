import { isPending } from "../actions/build-review.js";
import { groupActions } from "../rules/action-groups.js";
import { applyOpsMotion, bootOps, decodeText } from "../apps/ops/motion.js";
import { dialogClasses } from "../dialogs.js";
import { t } from "../i18n.js";
import { fileStamp } from "../rules/file-stamp.js";
import { meterShare as share } from "../rules/meter.js";
import { KNOWLEDGE_PIN, PIN_CAP, isPinned, prunePins, togglePin } from "../rules/pins.js";
import { templatePath } from "../system-id.js";
import { ALL_THEME_CLASSES, applyAgentFileTheme } from "./agent-file-theme.js";
import { bindSearchField, watchWidth } from "./actor-sheets.js";
import { AgentSheet } from "./AgentSheet.js";
import { pickSourceOptions } from "./gear-labels.js";

/** Past this many dice the tray shows a count rather than a die for each. */
const TRAY_DICE = 8;

/** Up to this many shots a weapon's card draws a pip for each. */
const SHOT_PIPS = 12;

/** @type {{lang: string, format: Intl.ListFormat}|null} Joins an action's sources' names ("Witty and Playboy"), made once per language. */
let sourceFormat = null;

/** @returns {Intl.ListFormat} */
function sourceList() {
	if (sourceFormat?.lang !== game.i18n.lang) sourceFormat = { lang: game.i18n.lang, format: new Intl.ListFormat(game.i18n.lang, { type: "conjunction" }) };
	return sourceFormat.format;
}

/**
 * The Modern agent sheet, rebuilt as the agent's file (docs/plans/m148-m154-agent-file.md): the ops look
 * (styles/agent-file.css, docs/design/ops-style.md, "On a sheet"), as a paper file or a field terminal
 * (module/sheets/agent-file-theme.js). A rail down the left holds what's needed every round, on every tab: vitality,
 * wounds, subdual and stress as meters that take "+5" and "-7", Defense, Initiative, Speed and DR, the action dice,
 * the saves, and the conditions and injuries held. The file card over the open tab says who the agent is. The tabs
 * are the Field (main), Abilities, Gear, Dossier, Wealth, Career and Notes; the Career and Gear tabs share their
 * panels with the Classic sheet's Back. Its own templates are in templates/actor/agent/modern/.
 */
export class ModernAgentSheet extends AgentSheet {
	/** The skills list's filter, "trained" or "all", once the user picks one; until then it follows the ranks (§7). */
	#skillFilter = null;

	/** What's typed in the skills list's search field, kept across redraws: the field has no name, so it never submits. */
	#skillSearch = "";

	/** What's typed in the Abilities tab's search field, kept across redraws, as the skills search is. */
	#abilitySearch = "";

	/** What a pin may point at as the sheet was last drawn: the skills, weapons and actions on the Field tab. */
	#pinTargets = null;

	/** The Abilities tab's search, applied again, for when edit mode changes which rows show. */
	#applyAbilitySearch = null;

	static DEFAULT_OPTIONS = {
		classes: ["spycraft-agent-modern", "spycraft-ops"],
		position: { width: 920, height: 860 },
		actions: {
			togglePin: ModernAgentSheet.#onTogglePin
		}
	};

	static PARTS = {
		rail: { template: templatePath("actor/agent/modern/rail.hbs") },
		header: { template: templatePath("actor/agent/modern/header.hbs") },
		tabs: { template: templatePath("actor/tab-rail.hbs") },
		main: { template: templatePath("actor/agent/modern/main.hbs"), scrollable: [""] },
		abilities: { template: templatePath("actor/agent/modern/abilities.hbs"), scrollable: [""] },
		career: { template: templatePath("actor/agent/modern/career.hbs"), scrollable: [""] },
		gear: { template: templatePath("actor/agent/modern/gear.hbs"), scrollable: [""] },
		wealth: { template: templatePath("actor/agent/modern/wealth.hbs"), scrollable: [""] },
		dossier: { template: templatePath("actor/agent/modern/dossier.hbs"), scrollable: [""] },
		notes: { template: templatePath("actor/notes.hbs"), scrollable: [""] }
	};

	static TABS = {
		primary: {
			initial: "main",
			// The file's own words: the first tab is the Field, not the Classic sheet's Agent.
			labelPrefix: "spycraft.agent.fileTabs",
			tabs: [
				{ id: "main", icon: "fa-solid fa-crosshairs" },
				{ id: "abilities", icon: "fa-solid fa-bolt" },
				{ id: "gear", icon: "fa-solid fa-toolbox" },
				{ id: "dossier", icon: "fa-solid fa-address-card" },
				{ id: "wealth", icon: "fa-solid fa-briefcase" },
				{ id: "career", icon: "fa-solid fa-stairs" },
				{ id: "notes", icon: "fa-solid fa-book-open" }
			]
		}
	};

	/**
	 * The document's sheet theme (core's sheet configuration) is left off: the agent file draws its own light and dark,
	 * put on as the frame is drawn.
	 * @override
	 */
	_initializeApplicationOptions(options) {
		options = super._initializeApplicationOptions(options);
		const own = new Set(["themed", ...ALL_THEME_CLASSES]);
		options.classes = options.classes.filter((name) => !own.has(name) && !name.startsWith("theme-"));
		return options;
	}

	/**
	 * The window is born in this browser's look; a sheet closed and opened again keeps its options, so each opening
	 * puts on the look this browser has now.
	 * @override
	 */
	async _renderFrame(options) {
		const frame = await super._renderFrame(options);
		applyAgentFileTheme(frame);
		return frame;
	}

	/** Put this browser's look on the open window, after the setting changes (module/sheets/agent-file-theme.js). */
	applyFileTheme() {
		applyAgentFileTheme(this.element);
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		if (context.start) return context;
		const field = this.#fieldContext(context);
		return Object.assign(context, {
			file: this.#fileContext(context),
			field,
			pins: this.#pinsContext(field),
			pinCap: PIN_CAP,
			powers: this.#abilitiesContext(context),
			kit: this.#gearTabContext(context)
		});
	}

	/**
	 * The rail's pins (M153): each a button that does the thing, with its readout. A pin whose target isn't drawn now (a
	 * weapon deleted, a feat given up, an action that shows only while a status is held) isn't drawn either, but stays on
	 * the actor until a deleted item's pin is dropped or room is needed (#setPin). Each skill row, weapon card and action
	 * on the Field tab learns whether it's pinned, for its toggle.
	 * @param {object} field The Field tab's context, which this marks.
	 * @returns {object[]}
	 */
	#pinsContext(field) {
		// Each skill's pin as the rail draws it; the Knowledge check is rolled like one (p89).
		const { knowledge } = field;
		const skills = new Map([
			[KNOWLEDGE_PIN, { label: knowledge.short, value: knowledge.total, action: knowledge.action, icon: "fa-solid fa-book", tooltip: knowledge.tooltip }],
			...field.skills.map((row) => [row.key, { label: row.label, value: row.bonus, action: "rollSkill", skill: row.key, icon: "fa-solid fa-dice-d20", tooltip: row.bonusTooltip }])
		]);
		const weapons = new Map([...field.weapons, ...field.vehicleWeapons].map((weapon) => [weapon.id, weapon]));
		// A merged action (module/rules/action-groups.js) answers to each of its copies' refs, and its pin is the copy
		// already pinned, else the first: it stays put while the copy pressed moves to one with a use left.
		const actions = new Map(field.actions.flatMap((button) => button.refs.map((ref) => [ref, button])));
		this.#pinTargets = {
			skills: [...skills.keys()],
			itemIds: [...weapons.keys()],
			refs: [...actions.keys()],
			buttons: new Map([...actions].map(([ref, button]) => [ref, button.refs]))
		};
		const pins = prunePins(this.#onePinEach(this.actor.system.pins), this.#pinTargets);
		const mark = (kind, ref) => ({ pinned: isPinned(pins, { kind, ref }), pinKind: kind, pinRef: ref });
		Object.assign(knowledge, mark("skill", KNOWLEDGE_PIN));
		for (const row of field.skills) Object.assign(row, mark("skill", row.key));
		for (const weapon of weapons.values()) Object.assign(weapon, mark("item", weapon.id));
		for (const button of field.actions) {
			Object.assign(button, mark("action", button.refs.find((ref) => isPinned(pins, { kind: "action", ref })) ?? button.refs[0]));
		}
		return pins.map(({ kind, ref }) => {
			if (kind === "skill") return { kind, ref, ...skills.get(ref) };
			if (kind === "item") {
				const weapon = weapons.get(ref);
				return {
					kind, ref, label: weapon.name, value: weapon.attack, action: "rollAttack", itemId: ref, icon: `fa-solid ${weapon.attackIcon}`,
					disabled: !weapon.rollable, tooltip: weapon.attackHint ? t(weapon.attackHint) : ""
				};
			}
			const button = actions.get(ref);
			return {
				kind, ref, press: button.ref, label: button.label, value: button.uses, action: button.action, icon: button.icon, active: button.active,
				disabled: button.disabled, tooltip: button.tooltip
			};
		});
	}

	/**
	 * Pin a skill, weapon or action to the rail, or take it off (M153).
	 * @this {ModernAgentSheet}
	 * @param {PointerEvent} _event
	 * @param {HTMLElement} target
	 */
	static async #onTogglePin(_event, target) {
		await this.#setPin({ kind: target.dataset.pinKind, ref: target.dataset.pinRef });
	}

	/**
	 * Whether a pin points at something the Field tab drew this time: a skill, one of this agent's weapons, an action.
	 * @param {{kind: string, ref: string}} pin
	 * @returns {boolean}
	 */
	#isPinTarget({ kind, ref }) {
		const targets = this.#pinTargets;
		const there = { skill: targets?.skills, item: targets?.itemIds, action: targets?.refs }[kind];
		return Boolean(there?.includes(ref));
	}

	/**
	 * The pins with one pin kept for each merged action drawn now: two copies pinned before they were merged (or two
	 * that merge only while a status is held) count once towards PIN_CAP and come off with one press.
	 * @param {{kind: string, ref: string}[]} pins
	 * @returns {{kind: string, ref: string}[]}
	 */
	#onePinEach(pins) {
		const buttons = this.#pinTargets?.buttons;
		const seen = new Set();
		return (pins ?? []).filter(({ kind, ref }) => {
			const refs = kind === "action" && buttons?.get(ref);
			if (!refs) return true;
			if (seen.has(refs)) return false;
			seen.add(refs);
			return true;
		});
	}

	/**
	 * Put a pin on or take it off. Only a pin for a deleted item is dropped as the list is written: an action that shows
	 * only while a status is held keeps its pin while it's hidden. Those not drawn now give up their places only when the
	 * rail is full.
	 * @param {{kind: string, ref: string}} pin
	 * @param {{only?: "on"}} [options] "on" pins without ever unpinning (a drop onto the rail).
	 */
	async #setPin(pin, { only } = {}) {
		if (!this.isEditable || !this.#pinTargets) return;
		const items = this.actor.items;
		const stored = this.#onePinEach(this.actor.system.pins).filter((entry) => entry.kind !== "item" || items.has(entry.ref));
		// A merged action's press names one copy; the pin stored may be another's.
		const siblings = pin.kind === "action" && this.#pinTargets.buttons?.get(pin.ref);
		if (siblings) pin = { kind: pin.kind, ref: siblings.find((ref) => isPinned(stored, { kind: "action", ref })) ?? pin.ref };
		const pinned = isPinned(stored, pin);
		if (pinned ? only === "on" : !this.#isPinTarget(pin)) return;
		let { pins, full } = togglePin(stored, pin);
		if (full) ({ pins, full } = togglePin(prunePins(stored, this.#pinTargets), pin));
		if (full) {
			ui.notifications.warn(t("spycraft.agent.file.pinsFull", { count: PIN_CAP }));
			return;
		}
		await this.actor.update({ "system.pins": pins });
	}

	/**
	 * Dragging a skill row or a weapon card (`.draggable`, core's drag and drop) onto the rail pins it (M153); the toggle
	 * on each is the keyboard's way. Core gives a weapon its Item drag data, so it drops on the hotbar or another sheet
	 * as any item does, and the pin rides along with it.
	 * @override
	 */
	_onDragStart(event) {
		// Not awaited: the drag data can be written only while the event is being dispatched.
		const started = super._onDragStart(event);
		const source = event.currentTarget;
		if (!("pinDrag" in source.dataset) || "link" in event.target.dataset) return started;
		let data = {};
		try {
			data = JSON.parse(event.dataTransfer.getData("text/plain") || "{}");
		} catch {
			// Nothing core wrote, or not its JSON: the pin goes alone.
		}
		const { pinKind: kind, pinRef: ref } = source.dataset;
		event.dataTransfer.setData("text/plain", JSON.stringify({ ...data, spycraftPin: { kind, ref } }));
		return started;
	}

	/**
	 * A pin dropped on the rail goes on it, when it's this agent's own: a weapon dragged from another agent's file is
	 * copied here as any dropped item is. Anywhere else on the sheet, the drop is core's.
	 * @override
	 */
	async _onDrop(event) {
		const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
		const pin = data?.spycraftPin;
		const own = pin && (pin.kind !== "item" || !data.uuid || data.uuid === this.actor.items.get(pin.ref)?.uuid);
		if (own && this.#isPinTarget(pin) && event.target.closest?.(".spycraft-file-rail")) return this.#setPin(pin, { only: "on" });
		return super._onDrop(event);
	}

	/**
	 * The Gear tab (M152): the load carried as a meter toward the most that's still a Light load (p220), and the line
	 * each closed section shows in its summary. The rows are the base sheet's gear context.
	 * @param {object} context
	 * @returns {object}
	 */
	#gearTabContext(context) {
		const { carrying } = this.actor.system.loadout;
		const gear = context.gear;
		const light = carrying.capacity.light;
		const encumbered = gear.encumbered;
		const items = gear.groups.reduce((sum, group) => sum + group.items.length, 0);
		return {
			load: {
				label: t("spycraft.agent.file.load", { load: gear.load }),
				value: carrying.weight,
				max: light,
				meter: share(carrying.weight, light),
				amber: !encumbered,
				alert: encumbered,
				tooltip: [t("spycraft.agent.file.loadHint", { light }), encumbered ? gear.encumbrance : ""].filter(Boolean).join(". ")
			},
			commonLine: `${gear.personalLabel} · ${gear.missionLabel}`,
			itemsLine: t(items === 1 ? "spycraft.agent.file.itemCountOne" : "spycraft.agent.file.itemCount", { count: items })
		};
	}

	/**
	 * The menu a gear row's ⋮ opens in play (M152): open the item, delete it, or say where it came from, the rare
	 * actions edit mode shows as the row's own buttons and source dropdown.
	 */
	#bindGearMenu() {
		const itemOf = (target) => this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
		const sourceOf = (target) => target.closest("[data-item-id]")?.dataset.source ?? "";
		const icon = (name) => `<i class="fa-solid ${name}" inert></i>`;
		new foundry.applications.ux.ContextMenu(this.element, "[data-gear-menu]", [
			{ label: t("spycraft.agent.edit"), icon: icon("fa-pen"), onClick: (_event, target) => itemOf(target)?.sheet.render(true) },
			{
				// Only the inventory's rows, as in edit mode: the Mission Gear's are the mission's.
				label: t("spycraft.agent.delete"), icon: icon("fa-trash"),
				visible: (target) => "inventory" in (target.closest("[data-item-id]")?.dataset ?? {}),
				onClick: (_event, target) => itemOf(target)?.deleteDialog({ classes: dialogClasses(this) })
			},
			...pickSourceOptions().map(({ value, label }) => ({
				label: t("spycraft.agent.file.moveTo", { source: label }),
				icon: icon("fa-right-left"),
				group: "source",
				visible: (target) => sourceOf(target) !== value,
				onClick: (_event, target) => itemOf(target)?.update({ "system.pick.source": value })
			}))
		], { jQuery: false, fixed: true, eventName: "click", relative: "target" });
	}

	/**
	 * The Abilities tab (M151): the class abilities by class, the feats by tree, the Talent and Specialty with what they
	 * grant, and the weapon proficiencies, each row with the words its search matches.
	 * @param {object} context
	 * @returns {object}
	 */
	#abilitiesContext(context) {
		const lower = (...words) => words.filter(Boolean).join(" ").toLocaleLowerCase(game.i18n.lang);
		// A row's own buttons say only what they do; the row says where they're from.
		const own = (buttons) => buttons.map((button) => ({ ...button, tooltip: button.hint }));
		const classes = context.classes.filter((cls) => cls.abilities.length).map((cls) => ({
			id: cls.id,
			name: cls.name,
			abilities: cls.abilities.map((ability) => ({
				...ability,
				buttons: own(ability.buttons),
				keepOpen: `ability:${cls.id}:${ability.key}`,
				search: lower(ability.text, cls.name)
			}))
		}));
		// The feats by tree, in the order of each tree's first feat on the sheet.
		const trees = new Map();
		for (const feat of context.feats) {
			const label = feat.treeLabel || t("spycraft.agent.file.otherFeats");
			if (!trees.has(label)) trees.set(label, []);
			trees.get(label).push({ ...feat, buttons: own(feat.buttons), search: lower(feat.name, label) });
		}
		// The Talent and Specialty, with their actions and reminders (originRows) beside what they grant.
		const rules = new Map(context.originRows.map((row) => [row.id, row]));
		const origins = context.origins.map((origin) => {
			const item = origin.item;
			const row = item ? rules.get(item.id) : null;
			const label = item ? t(`TYPES.Item.${item.type}`) : "";
			return {
				...origin,
				label,
				buttons: own(row?.buttons ?? []),
				reminders: row?.reminders ?? [],
				search: item ? lower(item.name, label) : ""
			};
		});
		// The proficiencies in the book's order.
		const proficiencies = context.proficiencies.map((entry) => ({
			...entry,
			held: entry.taken || entry.granted,
			fortes: entry.forte || entry.forteGranted,
			search: lower(entry.label)
		}));
		const held = proficiencies.filter((entry) => entry.held);
		const anyFeats = context.feats.length > 0;
		const anyOrigin = origins.some((origin) => origin.item);
		return {
			search: this.#abilitySearch,
			classes,
			feats: [...trees].map(([label, feats]) => ({ label, feats })),
			anyFeats,
			origins,
			anyOrigin,
			proficiencies,
			held,
			any: classes.length > 0 || anyFeats || anyOrigin || held.length > 0
		};
	}

	/**
	 * The Field tab (M150): the attributes as modifiers, the skills as one list, the weapons as cards, every action the
	 * abilities and feats give in one row, and the armor worn on a line each.
	 * @param {object} context
	 * @returns {object}
	 */
	#fieldContext(context) {
		// Each focus skill's known focuses, fortes marked, for the count chip that opens under its row (p99–100).
		const focusGroups = new Map(context.focusColumns.flat().map((group) => [group.key, group.rows.filter((row) => row.known)]));
		const captions = {
			mods: t("spycraft.agent.record.attributeModShort"),
			error: t("spycraft.agent.record.errorRange"),
			threat: t("spycraft.agent.record.threatRange")
		};
		const rows = context.skillColumns.flat().map((row) => {
			const known = focusGroups.get(row.key) ?? [];
			return {
				...row,
				ranked: row.ranks > 0,
				search: row.label.toLocaleLowerCase(game.i18n.lang),
				bonusTooltip: `${captions.mods} ${row.attributeMods} · ${captions.error} ${row.errorRange} · ${captions.threat} ${row.threatRange}`
					+ (row.bonusHint ? `. ${row.bonusHint}` : ""),
				focuses: known.map((focus) => ({ label: focus.label, forte: focus.forte })),
				focusCount: known.length > 1 ? t("spycraft.agent.file.focusCount", { count: known.length })
					: known.length ? t("spycraft.agent.file.focusCountOne") : ""
			};
		});
		// Trained, the default once the agent has ranks; a new agent starts on All (§7).
		const filter = this.#skillFilter ?? (rows.some((row) => row.ranked) ? "trained" : "all");
		const kinds = { featStance: "stance", featAction: "action", featMove: "move" };
		const sources = sourceList();
		// The actions by where they're from, one that two sources give shown once with both counts (Witty's and Playboy's
		// charm, p23, p26; module/rules/action-groups.js).
		const actionGroups = groupActions([
			...context.classes.flatMap((cls) => cls.abilities.map((ability) => ({ source: ability.text, buttons: ability.buttons }))),
			...context.feats.map((feat) => ({ source: feat.name, buttons: feat.buttons })),
			...context.originRows.map((origin) => ({ source: origin.name, buttons: origin.buttons }))
		]).map((group) => {
			const source = sources.format(group.sources);
			return {
				label: source,
				buttons: group.buttons.map((button) => Object.assign(button, {
					tooltip: [t("spycraft.agent.file.actionFrom", { kind: t(`spycraft.agent.file.actionKinds.${kinds[button.action] ?? "action"}`), source }), button.hint]
						.filter(Boolean).join(". ")
				}))
			};
		});
		const [unarmed] = context.attacks.rows;
		const knowledge = context.checks[0];
		return {
			attributes: context.attributes.map((attribute) => ({
				...attribute,
				modLabel: attribute.conditions ? attribute.tempModLabel : attribute.permanentModLabel,
				score: attribute.conditions ? attribute.tempValue : attribute.permanent,
				tooltip: attribute.conditions
					? `${attribute.label}. ${t("spycraft.agent.file.attributeTemp", { score: attribute.permanent, mod: attribute.permanentModLabel })}`
					: attribute.label
			})),
			skills: rows,
			knowledge: { ...knowledge, search: knowledge.short.toLocaleLowerCase(game.i18n.lang) },
			skillFilter: filter,
			skillSearch: this.#skillSearch,
			weapons: context.weapons.map((weapon) => this.#weaponCard(weapon)),
			// A vehicle's weapons go with it, on the Gear tab.
			vehicleWeapons: context.vehicleWeapons.map((weapon) => this.#weaponCard(weapon)),
			unarmed,
			actionGroups,
			// Every action once, for the pins (#pinsContext); the same objects as the groups'.
			actions: actionGroups.flatMap((group) => group.buttons),
			armor: context.armor.map((armor) => {
				const { dr, resistances, defense, acp, speed, notice } = armor.facts;
				const fact = (key, value) => (value ? { label: t(`spycraft.agent.file.armorFacts.${key}`), value } : null);
				return {
					...armor,
					facts: [fact("dr", dr), fact("defense", defense), fact("acp", acp), fact("speed", speed)].filter(Boolean),
					tooltip: [
						resistances && `${t("spycraft.gearColumns.resistances")}: ${resistances}`,
						notice && `${t("spycraft.gearColumns.noticeDc")}: ${notice}`,
						armor.special && `${t("spycraft.agent.specialHint")}: ${armor.special}`
					].filter(Boolean).join(". ")
				};
			})
		};
	}

	/**
	 * A weapon as the Field tab's card: its row, and its shots as pips when there are few enough to count by eye.
	 * @param {object} weapon A weapon line from the base sheet.
	 * @returns {object}
	 */
	#weaponCard(weapon) {
		const ammo = weapon.ammo;
		const pips = ammo && ammo.capacity > 0 && ammo.capacity <= SHOT_PIPS
			? Array.from({ length: ammo.capacity }, (_, index) => ({ on: index < ammo.loaded })) : [];
		return { ...weapon, pips, pipsLabel: ammo ? t("spycraft.agent.file.shots", { loaded: ammo.loaded, capacity: ammo.capacity }) : "" };
	}

	/**
	 * What the rail and the file card draw, from what the base sheet already worked out.
	 * @param {object} context
	 * @returns {object}
	 */
	#fileContext(context) {
		const actor = this.actor;
		const system = actor.system;
		const { vitality, wounds } = system;
		const temp = Math.max(0, vitality.temp ?? 0);
		// Subdual and stress: thin meters toward the next threshold, quiet at 0 (p341–342).
		const track = (key, value, next) => ({
			label: t(`spycraft.combat.${key}`),
			name: `system.${key}`,
			delta: "min0",
			value,
			max: next,
			meter: share(value, next),
			thin: true,
			amber: true,
			quiet: !value,
			tooltip: `${context.combat[key].label}. ${t("spycraft.combat.nextThreshold")}: ${next}`
		});
		const lowWounds = wounds.value < wounds.max / 2;
		const dice = context.actionDice;
		const value = system.actionDice.value;
		const shown = Math.max(dice.start, value);
		return {
			codeName: system.details.codeName?.trim() || "",
			stamp: this.#stamp(),
			meters: {
				health: [
					// Blood of Heroes' temporary vitality, a second slice past the value (p84).
					{
						label: t("spycraft.agent.vitality"), name: "system.vitality.value", delta: "", value: vitality.value, max: vitality.max,
						meter: share(vitality.value, vitality.max), extra: share(temp, vitality.max), green: true,
						tooltip: temp ? `${t("spycraft.agent.tempVitality", { value: temp })}. ${t("spycraft.agent.tempVitalityHint")}` : ""
					},
					// Wounds turn to the alert colour below half.
					{
						label: t("spycraft.agent.wounds"), name: "system.wounds.value", delta: "", value: wounds.value, max: wounds.max,
						meter: share(wounds.value, wounds.max), amber: !lowWounds, alert: lowWounds
					}
				],
				tracks: [track("subdual", system.subdual, context.combat.subdual.next), track("stress", system.stress, context.combat.stress.next)]
			},
			// Speed's number alone, with its unit small beside it.
			speed: system.speed,
			saves: context.saves.rows.map((row) => ({ ...row, key: row.data.save, short: t(`spycraft.agent.file.savesShort.${row.data.save}`) })),
			dice: {
				die: dice.die,
				value,
				start: dice.start,
				// A die for each, lit up to the pool, unless there are too many to draw.
				dice: shown <= TRAY_DICE ? Array.from({ length: shown }, (_, index) => ({ lit: index < value })) : [],
				more: shown > TRAY_DICE ? t("spycraft.agent.file.diceMore", { count: value }) : "",
				label: t("spycraft.agent.file.diceCount", { count: value, start: dice.start })
			},
			anyInjury: context.combat.injuries.length > 0
		};
	}

	/**
	 * The stamp on the file card (module/rules/file-stamp.js).
	 * @returns {{label: string, good: boolean}}
	 */
	#stamp() {
		const actor = this.actor;
		const { key, good } = fileStamp({
			dead: actor.statuses.has("dead"),
			wounds: actor.system.wounds.value,
			pending: isPending(actor),
			allegiance: actor.system.allegiance
		});
		return { label: t(`spycraft.agent.file.stamp.${key}`), good };
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		// The file powers up once as it opens, as the Intel Phase window does, and the code name decodes. Only what's on
		// screen is put in order: the hidden tabs' panels counted too would keep a tab opened soon after blank for a second.
		bootOps(this.element, ".spycraft-ops__panel, .spycraft-tab.active .spycraft-panel");
		decodeText(this.element.querySelector(".spycraft-file-card__code"));
		// The window's element outlasts its redraws, so the gear rows' menu is bound to it once, editable or not: the ⋮
		// is drawn only while the sheet is, which can start after it opens.
		this.#bindGearMenu();
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		applyOpsMotion(this.element);
		this.#markTab(this.tabGroups.primary);
		this.#bindSkillFilter(context.field?.skillFilter);
		this.#bindAbilitySearch();
		this.#bindGearLines();
	}

	/** @override */
	_onClose(options) {
		super._onClose(options);
		this.#gearLines?.disconnect();
		this.#gearLines = null;
	}

	/** Watches the Gear tab's width, to fit each row's details on its line (#fitGearLines). */
	#gearLines = null;

	/**
	 * The Gear tab's rows set their details on the name's line when the line has room for all of them, and under it when
	 * it doesn't. Measured again when the tab's width changes (the tab shown, the window resized) and when a fold opens.
	 * The tab is watched, not its lists: it's as big as the window, so a row moving its details never resizes it.
	 */
	#bindGearLines() {
		this.#gearLines?.disconnect();
		this.#gearLines = null;
		const tab = this.element.querySelector(".spycraft-file-gear");
		if (!tab) return;
		this.#gearLines = watchWidth(tab, () => ModernAgentSheet.#fitGearLines(tab));
		// A fold's lists have no width while it's closed. The tab is drawn afresh with each render, so this goes with it.
		tab.addEventListener("toggle", (event) => {
			if (event.target.open) ModernAgentSheet.#fitGearLines(event.target);
		}, { capture: true });
	}

	/**
	 * Lays the gear rows within an element out: each row's details back under it first, then up on its line, between
	 * the name and the controls, for every row whose line has room to show them whole. Every row is reset, then every
	 * row measured, then every row placed, so the lists cost one layout together, not one each.
	 * @param {HTMLElement} within The Gear tab, or a fold in it.
	 */
	static #fitGearLines(within) {
		const lists = [...within.querySelectorAll(".spycraft-list:has(> .spycraft-file-gear-row)")];
		const rows = lists.flatMap((list) => [...list.querySelectorAll(":scope > .spycraft-file-gear-row")]).map((item) => {
			const line = item.querySelector(":scope > .spycraft-list__row");
			return {
				item,
				list: item.parentElement,
				line,
				info: item.querySelector(".spycraft-file-gear-row__info"),
				controls: line?.querySelector(":scope > :is(.spycraft-ready-group, .spycraft-inventory__caliber)")
			};
		}).filter(({ line, info }) => line && info);
		for (const { item, info } of rows) {
			if (info.parentElement !== item) item.append(info);
			item.classList.remove("spycraft-file-gear-row--one-line");
		}
		// A list with no width (a closed fold's) keeps its rows' details under them.
		const shown = new Set(lists.filter((list) => list.offsetWidth));
		const measured = rows.filter(({ list }) => shown.has(list));
		if (!measured.length) return;
		// The details' own width: a block's is the row's, so each is read as wide as its words, padding aside.
		for (const { info } of measured) info.style.width = "max-content";
		const fits = measured.filter(({ line, info, controls }) => {
			const lead = controls?.previousElementSibling;
			if (!lead) return false;
			const style = getComputedStyle(info);
			const width = info.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
			const gap = parseFloat(getComputedStyle(line).columnGap) || 0;
			const room = controls.getBoundingClientRect().left - lead.getBoundingClientRect().right;
			return Math.ceil(width) + 2 * gap <= room;
		});
		for (const { info } of rows) info.style.removeProperty("width");
		for (const { item, line, info, controls } of fits) {
			line.insertBefore(info, controls);
			item.classList.add("spycraft-file-gear-row--one-line");
		}
	}

	/**
	 * The Abilities tab's search: it hides the rows whose words don't match, and any group or section it leaves with
	 * no rows, without a redraw, and keeps what was typed across the next one (§7). Only the rows of the mode showing
	 * count: play's proficiency pills in play, edit mode's ticks in edit mode.
	 */
	#bindAbilitySearch() {
		this.#applyAbilitySearch = null;
		const tab = this.element.querySelector(".spycraft-file-abilities");
		const search = tab?.querySelector("input[data-ability-search]");
		if (!search) return;
		const rows = [...tab.querySelectorAll("[data-search]")];
		const groups = [...tab.querySelectorAll("[data-search-group]")].map((group) => ({ group, rows: [...group.querySelectorAll("[data-search]")] }));
		const none = tab.querySelector("[data-search-none]");
		const apply = () => {
			const text = this.#abilitySearch.trim().toLocaleLowerCase(game.i18n.lang);
			const otherMode = this.element.classList.contains("spycraft-editing") ? ".spycraft-play-only" : ".spycraft-edit-only";
			const shown = (row) => !row.hidden && !row.closest(otherMode);
			for (const row of rows) row.hidden = Boolean(text) && !row.dataset.search.includes(text);
			// Searching, a group with rows, none of them shown, goes too; one with no rows to search (edit mode's drop
			// hints) stays.
			for (const { group, rows: inGroup } of groups) group.hidden = Boolean(text) && inGroup.length > 0 && !inGroup.some(shown);
			if (none) none.hidden = !text || rows.some(shown);
		};
		bindSearchField(search, (text) => { this.#abilitySearch = text; }, apply);
		this.#applyAbilitySearch = apply;
		apply();
	}

	/** @override */
	_onEditModeShown(on) {
		super._onEditModeShown(on);
		this.#applyAbilitySearch?.();
		// Edit mode's dropdown and buttons take room on the gear rows' line, without changing the lists' width. A hidden
		// Gear tab is laid out when it's shown (#bindGearLines).
		const gear = this.tabGroups.primary === "gear" && this.element.querySelector(".spycraft-file-gear");
		if (gear) ModernAgentSheet.#fitGearLines(gear);
	}


	/**
	 * The skills list's filter bar: Trained or All, and the search, which hide rows without a redraw and keep what was
	 * picked and typed on the sheet across the next one.
	 * @param {string} [initial]
	 */
	#bindSkillFilter(initial) {
		const list = this.element.querySelector(".spycraft-field__skills");
		if (!list) return;
		const search = list.querySelector("input[data-skill-search]");
		let filter = initial;
		const apply = () => {
			const text = this.#skillSearch.trim().toLocaleLowerCase(game.i18n.lang);
			for (const row of list.querySelectorAll(".spycraft-list__row[data-search]")) {
				// Trained shows the skills with ranks, and any pinned (M153).
				const trained = row.dataset.ranked === "true" || row.dataset.pinned === "true";
				row.hidden = (text && !row.dataset.search.includes(text)) || (filter === "trained" && !trained);
				// A focus skill's opened focuses go with its row.
				const more = row.nextElementSibling?.matches(".spycraft-list__focuses") ? row.nextElementSibling : null;
				if (more) more.hidden = row.hidden;
			}
			for (const chip of list.querySelectorAll("[data-skill-filter]")) chip.setAttribute("aria-pressed", String(chip.dataset.skillFilter === filter));
		};
		for (const chip of list.querySelectorAll("[data-skill-filter]")) {
			chip.addEventListener("click", () => {
				filter = this.#skillFilter = chip.dataset.skillFilter;
				apply();
			});
		}
		bindSearchField(search, (text) => { this.#skillSearch = text; }, apply);
		apply();
	}

	/** @override */
	changeTab(tab, group, options) {
		super.changeTab(tab, group, options);
		if (group === "primary") this.#markTab(tab);
	}

	/**
	 * The file card shrinks to a line on every tab but the Field, so the others get its height (a class on the window,
	 * not a redraw).
	 * @param {string} tab
	 */
	#markTab(tab) {
		this.element?.classList.toggle("spycraft-file--field", tab === "main");
	}
}
