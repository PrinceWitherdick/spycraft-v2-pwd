import { isPending } from "../actions/build-review.js";
import { groupActions } from "../rules/action-groups.js";
import { applyOpsMotion, bootOps, decodeText } from "../apps/ops/motion.js";
import { dialogClasses } from "../dialogs.js";
import { signed, t } from "../i18n.js";
import { matchesSearch } from "../rules/catalog.js";
import { fileStamp } from "../rules/file-stamp.js";
import { meterShare as share } from "../rules/meter.js";
import { KNOWLEDGE_PIN, PIN_CAP, isPinned, prunePins, togglePin } from "../rules/pins.js";
import { templatePath } from "../system-id.js";
import { ALL_THEME_CLASSES, applyAgentFileTheme } from "./agent-file-theme.js";
import { bindFilterButtons, bindSearchField, watchWidth } from "./actor-sheets.js";
import { AgentSheet } from "./AgentSheet.js";
import { pickSourceOptions } from "./gear-labels.js";
import { inventoryEntry } from "../data-models/agent.js";
import { emptyPickCategory, gearScope, loadZones, picksOverrun } from "../rules/gear-ledger.js";
import { loadWeightOf } from "../rules/gear.js";
import { attackKindOf } from "../rules/combat.js";
import { weaponTypeKey } from "../rules/weapons.js";

/**
 * A vehicle's spec on the Gear list and the Wealth tab's Possessions, in reading order: what it is and holds, how it
 * moves, how tough it is, then how far it goes. Each its record's key (Table 4.16–4.27, p238–246), the words before it, the long
 * name a shortened one gives as its hint, and the words its value is set in.
 */
const VEHICLE_SPEC = Object.freeze([
	{ key: "size", label: "spycraft.gearColumns.size" },
	{ key: "occupancy", label: "spycraft.gearColumns.occupancy" },
	{ key: "mph", label: "spycraft.agent.file.vehicleSpec.speed", value: "spycraft.agent.file.vehicleSpec.mph" },
	{ key: "accelerationTurning", label: "spycraft.agent.file.vehicleSpec.accelerationTurning", hint: "spycraft.gearColumns.accelerationTurning" },
	{ key: "defenseSave", label: "spycraft.gearColumns.defenseSave" },
	{ key: "cargo", label: "spycraft.gearColumns.cargo" },
	{ key: "rangeFuel", label: "spycraft.gearColumns.rangeFuel" }
]);

/** Past this many dice the tray shows a count rather than a die for each. */
const TRAY_DICE = 8;

/**
 * Warnings that tell how the agent stands in play rather than a mistake in the build: a note, not a thing to fix. Each
 * is drawn as a bold title and a line (spycraft.agent.file.note.<name>), then a link to the tab that deals with it. The
 * Classic sheet draws the warning's own words.
 */
const NOTE_WARNINGS = new Map([
	["spycraft.warnings.encumbered", { name: "encumbered", tab: "gear" }],
	["spycraft.warnings.drained", { name: "drained", tab: "career" }],
	["spycraft.warnings.ranksWaiting", { name: "ranksWaiting", tab: "main" }],
	["spycraft.warnings.picksRestricted", { name: "picksRestricted", tab: "gear" }]
]);

/**
 * "See your {tab}." split round the tab's name ("Gear tab"), so the name alone is the link.
 * @param {string} tab The tab's id.
 * @returns {{before: string, after: string, tabName: string}}
 */
function seeTab(tab) {
	const [before = "", after = ""] = t("spycraft.agent.file.seeTab", { tab: "\u0000" }).split("\u0000");
	return { before, after, tabName: t("spycraft.agent.file.tabLink", { name: t(`spycraft.agent.fileTabs.${tab}`) }) };
}

/**
 * Each die's outline in the tray, drawn on a 20-unit square, with its pip at the shape's middle: a d4 a triangle, a d6
 * a square, a d8 a diamond, a d10 a kite and a d12 a pentagon. Any other size is drawn as a d6.
 */
const TRAY_SHAPES = Object.freeze({
	4: { path: "M10 1.6 18.8 17.4H1.2Z", pip: 12.1 },
	6: { path: "M4.5 1.5h11a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3v-11a3 3 0 0 1 3-3Z", pip: 10 },
	8: { path: "M10 1 19 10 10 19 1 10Z", pip: 10 },
	10: { path: "M10 0.8 18.2 6.2 10 19.4 1.8 6.2Z", pip: 8.4 },
	12: { path: "M10 1.4 18.6 7.6 15.3 17.8H4.7L1.4 7.6Z", pip: 10.3 }
});

/** Up to this many uses an action draws a dot for each; past it, "n/m". */
const USE_DOTS = 6;

/**
 * An action button as the file's action control draws it (action-button.hbs): its uses left as dots, and the words on
 * its button, the action's own (the Abilities tab, whose row is its source) or "Use" and "Spent" (the Field tab, whose
 * row names the action).
 * @param {object} button A button from ruleButtons or groupActions, changed in place.
 * @param {{own?: boolean}} [options] Whether the button says the action's name.
 * @returns {object} The button.
 */
function markUses(button, { own = false } = {}) {
	const counted = Number.isFinite(button.left) && Number.isFinite(button.max);
	const dots = counted && button.max > 0 && button.max <= USE_DOTS
		? Array.from({ length: button.max }, (_, index) => ({ on: index < button.left })) : [];
	const spent = counted && button.left <= 0 && button.disabled;
	return Object.assign(button, {
		dots,
		usesLabel: counted ? t("spycraft.agent.file.usesLeft", { left: button.left, max: button.max }) : button.uses ?? "",
		useLabel: own ? button.label : t(spent ? "spycraft.agent.file.spent" : "spycraft.agent.file.use")
	});
}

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

	/** The Abilities tab's filter: "all", or "actions" for the rows with a stance or action. Kept across redraws. */
	#abilityFilter = "all";

	/** The Gear list's filter, "mission", "owned" or "all", once the user picks one; until then it follows the mission. */
	#gearFilter = null;

	/** What a pin may point at as the sheet was last drawn: the skills, weapons and actions on the Field tab. */
	#pinTargets = null;

	/** The Abilities tab's search, applied again, for when edit mode changes which rows show. */
	#applyAbilitySearch = null;

	static DEFAULT_OPTIONS = {
		classes: ["spycraft-agent-modern", "spycraft-ops"],
		position: { width: 920, height: 860 },
		actions: {
			togglePin: ModernAgentSheet.#onTogglePin,
			toggleFocuses: ModernAgentSheet.#onToggleFocuses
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
		const kit = this.#gearTabContext(context);
		return Object.assign(context, {
			file: this.#fileContext(context),
			field,
			pins: this.#pinsContext(field),
			pinCap: PIN_CAP,
			powers: this.#abilitiesContext(context),
			kit,
			possessionItems: ModernAgentSheet.#possessionRows(context.possessionItems, kit.groups),
			career: this.#careerContext(context)
		});
	}

	/**
	 * The Wealth tab's Possessions (p218): each item's details as the Gear list has them, on a line under its name with its
	 * qualities, and whether Possessions or Lifestyle bought it, to read against the picks in the section's head.
	 * @param {object[]} items The base sheet's possession rows.
	 * @param {{rows: object[]}[]} groups The Gear list's groups (#gearTabContext).
	 * @returns {object[]}
	 */
	static #possessionRows(items, groups) {
		const listed = new Map(groups.flatMap((group) => group.rows.map((row) => [row.id, row])));
		return items.map((item) => {
			const row = listed.get(item.id);
			if (!row) return item;
			// A vehicle's spec sheet, each value after its name, then its notes; any other item's line of words.
			const facts = row.spec
				? [...row.spec.map(({ label, hint, value }) => ({ label, labelHint: hint, value })), ...(row.specNotes ?? []).map((value) => ({ value }))]
				: row.details ? [{ value: row.details }] : [];
			return { ...item, facts, qualities: row.qualities ?? [], sourceLabel: row.sourceLabel };
		});
	}

	/**
	 * The Career tab's band: the XP toward the next Career Level as a bar (Table 1.1, p29). At the top level there's no
	 * next figure, and no bar.
	 * @param {object} context The base sheet's, whose header has the next level's XP written out.
	 * @returns {{next: number|null, share: number, xpLabel: string, xpLine: string}}
	 */
	#careerContext(context) {
		const system = this.actor.system;
		const next = system.nextLevel?.xp ?? null;
		return {
			next,
			share: next ? share(system.xp, next) : 0,
			xpLabel: next ? t("spycraft.agent.file.xpTo", { level: system.careerLevel + 1 }) : "",
			xpLine: next ? `${Number(system.xp ?? 0).toLocaleString(game.i18n.lang)} / ${context.header.nextXp}` : ""
		};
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
			skills: new Set(skills.keys()),
			itemIds: new Set(weapons.keys()),
			refs: new Set(actions.keys()),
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
					disabled: !weapon.rollable, tooltip: weapon.rollHint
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
	 * Open or close a focus skill's known focuses from its "3 focuses" note, the mockup's only mark of them: the fold
	 * under the row has no line of its own (main.hbs), so it keeps its open state (data-keep-open) as before.
	 * @this {ModernAgentSheet}
	 * @param {PointerEvent} _event
	 * @param {HTMLElement} target
	 */
	static #onToggleFocuses(_event, target) {
		const fold = target.closest("li")?.nextElementSibling?.querySelector(":scope > details");
		if (!fold) return;
		fold.open = !fold.open;
		target.setAttribute("aria-expanded", String(fold.open));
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
		return Boolean(there?.has(ref));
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
		const { light, medium, heavy } = carrying.capacity;
		const encumbered = gear.encumbered;
		const bar = loadZones({ light, medium, heavy }, carrying.weight);
		// Every item once, in its kind's order, the Mission Gear's own facts on its row (design A's Gear list).
		const mission = new Map(gear.missionGear.map((row) => [row.id, row]));
		const missionIds = new Set(mission.keys());
		const sources = new Map(pickSourceOptions().map(({ value, label }) => [value, label]));
		const armor = new Map(context.armor.map((row) => [row.id, row]));
		// Each row's pounds as the load counts them: a worn diving hardsuit's 8 lbs. underwater too (p286).
		const underwater = this.actor.statuses.has("underwater");
		// The list in groups by kind (Weapons, Armor, Gear…), each under its own head, so a vehicle's record isn't read
		// against a pistol's. A vehicle's record is a line of named values under its name, as the Possessions draw it; every
		// other item has its line of words.
		const groups = gear.groups.filter((group) => group.items.length).map((group) => ({
			type: group.type,
			label: group.label,
			rows: group.items.map((row) => {
				const item = this.actor.items.get(row.id);
				const scope = gearScope(row, missionIds);
				const pounds = item ? loadWeightOf(inventoryEntry(item), underwater) : null;
				const spec = group.type === "vehicle" && item ? ModernAgentSheet.#vehicleSpec(item) : null;
				const category = mission.get(row.id)?.category ?? "";
				return {
					...row,
					...(mission.get(row.id) ?? {}),
					scope,
					weight: pounds > 0 ? Math.round(pounds * 10) / 10 : "—",
					sourceLabel: row.source ? sources.get(row.source) ?? row.source : "",
					details: spec ? "" : this.#gearRowDetails(row, armor.get(row.id)),
					spec,
					// Under the spec sheet: its pick's category, then how the agent came by it (a pick's mode, upgrades).
					specNotes: spec ? [category, ...(row.facts ?? []).filter((fact) => fact.extra).map((fact) => fact.value)].filter(Boolean) : []
				};
			})
		}));
		const rows = groups.flatMap((group) => group.rows);
		const counts = {
			mission: rows.filter((row) => row.scope === "mission").length,
			owned: rows.filter((row) => row.scope === "owned").length,
			all: rows.length
		};
		// The picks by category: in play only those with a pick to their name; edit mode draws every one (§4).
		const pickRows = gear.categories.map((category) => ({ ...category, empty: emptyPickCategory(category) }));
		const emptyPicks = pickRows.filter((category) => category.empty).length;
		return {
			load: {
				label: t("spycraft.agent.file.load", { load: gear.load }),
				value: carrying.weight,
				tooltip: [t("spycraft.agent.file.loadHint", { light }), encumbered ? gear.encumbrance : ""].filter(Boolean).join(". "),
				// The bar's three zones and the marker at the weight carried (module/rules/gear-ledger.js).
				zones: bar.zones.map((zone) => ({ ...zone, label: t(`spycraft.agent.file.loadTo.${zone.key}`, { limit: zone.to }), percent: `${(zone.share * 100).toFixed(2)}%` })),
				marker: `${(bar.marker * 100).toFixed(2)}%`,
				over: bar.over,
				heavy
			},
			groups,
			counts,
			filter: this.#gearFilter ?? (counts.mission ? "mission" : "all"),
			pickRows,
			emptyPicks,
			emptyPicksLine: emptyPicks === 1 ? t("spycraft.agent.file.noPicksOne") : t("spycraft.agent.file.noPicks", { count: emptyPicks }),
			// How many picks are spent past what's allowed: the total's overrun, or else the categories' (p220–221).
			overLine: gear.picks.over ? t("spycraft.agent.file.picksOver", { count: picksOverrun(gear.picks) }) : "",
			// The team pick's category, or none, for its fold's line.
			teamPickLabel: gear.teamPickOptions.find((option) => option.value === (this.actor.system.gear.teamPick ?? ""))?.label ?? "",
			commonLine: `${gear.personalLabel} · ${gear.missionLabel}`
		};
	}

	/**
	 * Worn armor's DR, Defense, ACP and Speed, each with its short label, those it has: the Field tab's armor line and a
	 * gear row's details.
	 * @param {{dr?: string, defense?: string, acp?: string, speed?: string}} facts
	 * @returns {{key: string, label: string, value: string}[]}
	 */
	static #armorFacts(facts) {
		return ["dr", "defense", "acp", "speed"].filter((key) => facts[key]).map((key) => ({ key, label: t(`spycraft.agent.file.armorFacts.${key}`), value: facts[key] }));
	}

	/**
	 * A gear row's line of words: worn armor's facts (DR, resistances, Defense, ACP, Speed, Notice DC), or the row's own
	 * short line (a weapon's damage, error/threat, attack and shots). It sits beside the name when it fits, else under it,
	 * wrapping.
	 * @param {object} row An inventory row.
	 * @param {object} [armor] Its worn armor's entry (context.armor).
	 * @returns {string}
	 */
	#gearRowDetails(row, armor) {
		if (!armor) return row.info ?? "";
		const { resistances, notice } = armor.facts;
		const fact = new Map(ModernAgentSheet.#armorFacts(armor.facts).map(({ key, label, value }) => [key, `${label} ${value}`]));
		return [fact.get("dr"), resistances, fact.get("defense"), fact.get("acp"), fact.get("speed"), notice ? `${t("spycraft.gearColumns.noticeDc")} ${notice}` : ""]
			.filter(Boolean).join(" · ");
	}

	/**
	 * A vehicle's spec sheet: its record's values, each under its full name, those it has (VEHICLE_SPEC). A tractor-trailer's
	 * are the rig's, with its sleeper cab and trailers (Table 4.19, p240; M120).
	 * @param {Item} vehicle
	 * @returns {{label: string, hint: string, value: string}[]}
	 */
	static #vehicleSpec(vehicle) {
		const system = vehicle.system;
		return VEHICLE_SPEC.map(({ key, label, hint, value }) => {
			const raw = system.equipped?.[key] ?? system[key];
			if (!raw && raw !== 0) return null;
			return { label: t(label), hint: hint ? t(hint) : "", value: value ? t(value, { [key]: raw }) : String(raw) };
		}).filter(Boolean);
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
		// A row's own buttons say only what they do, by the action's name; the row says where they're from.
		// A row with none gives no stance or action, for the With an action filter.
		const own = (buttons = []) => ({
			buttons: buttons.map((button) => markUses({ ...button, tooltip: button.hint }, { own: true })),
			hasAction: buttons.length > 0
		});
		const classes = context.classes.filter((cls) => cls.abilities.length).map((cls) => ({
			id: cls.id,
			name: cls.name,
			abilities: cls.abilities.map((ability) => ({
				...ability,
				...own(ability.buttons),
				keepOpen: `ability:${cls.id}:${ability.key}`,
				search: lower(ability.text, cls.name)
			}))
		}));
		// The feats by tree, in the order of each tree's first feat on the sheet, drawn as one list, each with its tree.
		const trees = new Map();
		for (const feat of context.feats) {
			const label = feat.treeLabel || t("spycraft.agent.file.otherFeats");
			if (!trees.has(label)) trees.set(label, []);
			trees.get(label).push({ ...feat, treeLabel: label, ...own(feat.buttons), search: lower(feat.name, label) });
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
				...own(row?.buttons),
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
			filter: this.#abilityFilter,
			classes,
			flatFeats: [...trees.values()].flat(),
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
		const skills = this.actor.system.skills;
		const rows = context.skillColumns.flat().map((row) => {
			const known = focusGroups.get(row.key) ?? [];
			// A roll pill per key attribute (p89): two show the attribute each is rolled with, and each opens the roll
			// dialog on it.
			const bonuses = (skills[row.key]?.bonuses ?? []).map(({ attribute, total }) => ({
				attribute,
				abbr: t(`spycraft.attributesAbbr.${attribute}`),
				total: signed(total)
			}));
			return {
				...row,
				bonuses,
				twoBonuses: bonuses.length > 1,
				lone: bonuses.length === 1 ? bonuses[0] : null,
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
		// charm, p23, p26; module/rules/action-groups.js). Each carries its source's text from the GC's import of the book
		// alone, never the system's own description: until the book is imported, an action has nothing to open on.
		const entries = [
			...context.classes.flatMap((cls) => cls.abilities.map((ability) => ({ source: ability.text, buttons: ability.buttons, text: ability.book && { book: ability.book } }))),
			...context.feats.map((feat) => ({ source: feat.name, buttons: feat.buttons, text: feat.book && { book: feat.book } })),
			...context.originRows.map((origin) => ({ source: origin.name, buttons: origin.buttons, text: origin.book && { book: origin.book } }))
		];
		// What each action's source says, to open under its row: a merged action's every source's, each once.
		const texts = new Map(entries.flatMap(({ source, buttons, text }) => (text ? buttons.map((button) => [button.ref, { source, ...text }]) : [])));
		const textsOf = (refs) => [...new Map(refs.map((ref) => texts.get(ref)).filter(Boolean).map((text) => [text.source, text])).values()];
		const actionGroups = groupActions(entries).map((group) => {
			const source = sources.format(group.sources);
			return {
				label: source,
				buttons: group.buttons.map((button) => markUses(Object.assign(button, {
					source,
					texts: textsOf(button.refs),
					tooltip: [t("spycraft.agent.file.actionFrom", { kind: t(`spycraft.agent.file.actionKinds.${kinds[button.action] ?? "action"}`), source }), button.hint]
						.filter(Boolean).join(". ")
				})))
			};
		});
		const [unarmed, melee, ranged] = context.attacks.rows;
		const bases = { melee, ranged };
		const knowledge = context.checks[0];
		// Attribute damage held, named in its cell's hint; the fields are under the strip (p19).
		const damage = new Map(context.combat.attributeDamage.map((row) => [row.key, row]));
		return {
			attributes: context.attributes.map((attribute) => {
				const held = damage.get(attribute.key);
				return {
					...attribute,
					modLabel: attribute.conditions ? attribute.tempModLabel : attribute.permanentModLabel,
					score: attribute.conditions ? attribute.tempValue : attribute.permanent,
					tooltip: [
						attribute.label,
						attribute.conditions && t("spycraft.agent.file.attributeTemp", { score: attribute.permanent, mod: attribute.permanentModLabel }),
						(held?.temporary || held?.permanent) && t("spycraft.combat.attributeDamaged", held)
					].filter(Boolean).join(". ")
				};
			}),
			skills: rows,
			knowledge: { ...knowledge, search: knowledge.short.toLocaleLowerCase(game.i18n.lang) },
			skillFilter: filter,
			skillSearch: this.#skillSearch,
			weapons: context.weapons.map((weapon) => this.#weaponCard(weapon, bases)),
			// A vehicle's weapons go with it, on the Gear tab.
			vehicleWeapons: context.vehicleWeapons.map((weapon) => this.#weaponCard(weapon, bases)),
			unarmed,
			// Every action once, each with its source's name, for the Actions list and the pins (#pinsContext): the same
			// objects as the groups', so a pin's mark reaches the row.
			actions: actionGroups.flatMap((group) => group.buttons),
			armor: context.armor.map((armor) => {
				const { resistances, notice } = armor.facts;
				return {
					...armor,
					facts: ModernAgentSheet.#armorFacts(armor.facts),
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
	 * A weapon as the Field tab's card: its row, and its error and threat spaced as the mockup's ("1–2 / 20"). Its pill's
	 * tooltip also gives the base attack it's built on, melee or ranged, as the Base Attacks fold under the list did.
	 * @param {object} weapon A weapon line from the base sheet.
	 * @param {{melee?: object, ranged?: object}} [bases] The Melee and Ranged rows of the attack bonuses.
	 * @returns {object}
	 */
	#weaponCard(weapon, bases = {}) {
		const system = this.actor.items.get(weapon.id)?.system;
		const kind = attackKindOf(system);
		const base = ["unarmed", "melee"].includes(kind) ? bases.melee : bases.ranged;
		const typeKey = weaponTypeKey(system ?? {});
		return {
			...weapon,
			// What kind of weapon it is (Holdout Pistol, Knife), first on the dim line under the name: a model's name alone
			// doesn't say.
			weaponType: typeKey ? t(typeKey) : "",
			errorThreat: weapon.errorThreat ? String(weapon.errorThreat).replace(/\s*\/\s*/g, " / ") : weapon.errorThreat,
			// The attack pill's words, as the shared attack button's (attack-button.hbs): an explosive's own (set it, build it).
			rollHint: t(weapon.attackHint),
			baseHint: base && !weapon.explosive ? `${base.label} ${base.total} = ${base.breakdown}` : "",
			// Only an explosive's pill shows its icon (set it, build it); a plain attack is its number alone.
			pillIcon: weapon.explosive ? weapon.attackIcon : ""
		};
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
		// The warnings, the build's mistakes first, then the notes on how the agent stands in play (a heavy load), which
		// aren't mistakes and aren't counted as things to fix.
		const listed = system.warnings.map(({ key, data }) => {
			const note = NOTE_WARNINGS.get(key);
			// A mistake's bold title ("Picks overspent."), by its key under spycraft.warnings; none if it has none.
			if (!note) {
				const title = `spycraft.agent.file.fixTitle.${key.replace(/^spycraft\.warnings\./, "")}`;
				return { text: t(key, data), note: false, title: game.i18n.has(title) ? t(title) : "" };
			}
			const words = `spycraft.agent.file.note.${note.name}`;
			return { text: t(key, data), note: true, title: t(`${words}.title`), body: t(`${words}.body`, data), tab: note.tab, see: seeTab(note.tab) };
		});
		const warnings = [...listed.filter((entry) => !entry.note), ...listed.filter((entry) => entry.note)];
		const fixes = warnings.filter((entry) => !entry.note).length;
		const notes = warnings.length - fixes;
		const parts = [];
		if (fixes) parts.push(fixes === 1 ? t("spycraft.agent.file.thingToFix") : t("spycraft.agent.file.thingsToFix", { count: fixes }));
		if (notes) parts.push(notes === 1 ? t("spycraft.agent.file.oneNote") : t("spycraft.agent.file.notes", { count: notes }));
		return {
			codeName: system.details.codeName?.trim() || "",
			stamp: this.#stamp(),
			// The warnings' folded line (header.hbs); amber, not red, when nothing needs fixing.
			warnings,
			warningsLine: parts.join(" · "),
			warningsNotesOnly: !fixes,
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
				// Each drawn in its own die's shape.
				shape: TRAY_SHAPES[system.actionDice.die] ?? TRAY_SHAPES[6],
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
		this.#bindGearFilter(context.kit?.filter);
		this.#bindGearLines();
	}

	/**
	 * The Gear list's filter: this mission's gear, what's owned, or all. It hides rows without a redraw, and a kind's head
	 * when it leaves that kind none, and keeps what was picked across the next one.
	 * @param {string} [initial]
	 */
	#bindGearFilter(initial) {
		const tab = this.element.querySelector(".spycraft-file-gear");
		if (!tab) return;
		const none = tab.querySelector("[data-gear-none]");
		const apply = () => {
			const filter = this.#gearFilter ?? initial ?? "all";
			const rows = [...tab.querySelectorAll(".spycraft-file-gear__list > .spycraft-file-gear-row")];
			for (const row of rows) row.hidden = filter !== "all" && row.dataset.scope !== filter;
			if (none) none.hidden = rows.some((row) => !row.hidden);
			// A head stands over the rows after it, up to the next head.
			let head = null;
			for (const entry of tab.querySelectorAll(".spycraft-file-gear__list > :is([data-gear-group], .spycraft-file-gear-row)")) {
				if (entry.matches("[data-gear-group]")) {
					head = entry;
					head.hidden = true;
				} else if (head && !entry.hidden) head.hidden = false;
			}
		};
		bindFilterButtons(tab, "gear", this.#gearFilter ?? initial ?? "all", (choice) => { this.#gearFilter = choice; }, () => {
			apply();
			ModernAgentSheet.#fitGearLines(tab);
		});
		apply();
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
	 * it doesn't. Measured again when the tab's width changes (the tab shown, the window resized) and the filter changes.
	 * The tab is watched, not its lists: it's as big as the window, so a row moving its details never resizes it.
	 */
	#bindGearLines() {
		this.#gearLines?.disconnect();
		this.#gearLines = null;
		const tab = this.element.querySelector(".spycraft-file-gear");
		if (!tab) return;
		this.#gearLines = watchWidth(tab, () => ModernAgentSheet.#fitGearLines(tab));
	}

	/**
	 * Lays the gear rows within an element out: each row's details back under it first, then up at the end of its name's
	 * cell (`__main`, the Item column), for every row whose cell has room to show them whole before the Caliber column.
	 * Every row is reset, then every row measured, then every row placed, so the lists cost one layout together, not one
	 * each. A hidden row (the filter's) is left under.
	 * @param {HTMLElement} within The Gear tab, or a part of it.
	 */
	static #fitGearLines(within) {
		const rows = [...within.querySelectorAll(".spycraft-list > .spycraft-file-gear-row")].map((item) => ({
			item,
			main: item.querySelector(":scope > .spycraft-file-gear-row__main"),
			info: item.querySelector(".spycraft-file-gear-row__info")
		})).filter(({ main, info }) => main && info);
		for (const { item, info } of rows) {
			if (info.parentElement !== item) item.append(info);
			item.classList.remove("spycraft-file-gear-row--one-line");
		}
		const measured = rows.filter(({ item, main }) => !item.hidden && main.offsetWidth);
		if (!measured.length) return;
		// The details' own width: a block's is the row's, so each is read as wide as its words, padding aside.
		for (const { info } of measured) info.style.width = "max-content";
		const fits = measured.filter(({ main, info }) => {
			const lead = main.lastElementChild;
			if (!lead) return false;
			const style = getComputedStyle(info);
			const width = info.getBoundingClientRect().width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
			const gap = parseFloat(getComputedStyle(main).columnGap) || 0;
			const room = main.getBoundingClientRect().right - parseFloat(getComputedStyle(main).paddingRight) - lead.getBoundingClientRect().right;
			return Math.ceil(width) + gap <= room;
		});
		for (const { info } of rows) info.style.removeProperty("width");
		for (const { item, main, info } of fits) {
			main.append(info);
			item.classList.add("spycraft-file-gear-row--one-line");
		}
	}

	/**
	 * The Abilities tab's search and its All / With an action filter: they hide the rows whose words don't match, or that
	 * give no stance or action, and any group or section left with no rows, without a redraw, and keep what was typed
	 * and picked across the next one (§7). Only the rows of the mode showing count: play's proficiency pills in play,
	 * edit mode's ticks in edit mode.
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
			// With an action: only the rows that give a stance or an action; a row that can't (a proficiency) goes.
			const actions = this.#abilityFilter === "actions";
			const narrowed = Boolean(text) || actions;
			const otherMode = this.element.classList.contains("spycraft-editing") ? ".spycraft-play-only" : ".spycraft-edit-only";
			const shown = (row) => !row.hidden && !row.closest(otherMode);
			for (const row of rows) row.hidden = (Boolean(text) && !matchesSearch(row.dataset.search, text)) || (actions && row.dataset.hasAction !== "true");
			// Narrowed, a group with rows, none of them shown, goes too; one with no rows to search (edit mode's drop
			// hints) stays.
			for (const { group, rows: inGroup } of groups) group.hidden = narrowed && inGroup.length > 0 && !inGroup.some(shown);
			if (none) none.hidden = !narrowed || rows.some(shown);
		};
		bindFilterButtons(tab, "ability", this.#abilityFilter, (choice) => { this.#abilityFilter = choice; }, apply);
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
		const apply = () => {
			const filter = this.#skillFilter ?? initial;
			const text = this.#skillSearch.trim().toLocaleLowerCase(game.i18n.lang);
			for (const row of list.querySelectorAll(".spycraft-list__row[data-search]")) {
				// Trained shows the skills with ranks, and any pinned (M153).
				const trained = row.dataset.ranked === "true" || row.dataset.pinned === "true";
				row.hidden = (text && !matchesSearch(row.dataset.search, text)) || (filter === "trained" && !trained);
				// A focus skill's opened focuses go with its row.
				const more = row.nextElementSibling?.matches(".spycraft-list__focuses") ? row.nextElementSibling : null;
				if (more) more.hidden = row.hidden;
			}
		};
		bindFilterButtons(list, "skill", this.#skillFilter ?? initial, (choice) => { this.#skillFilter = choice; }, apply);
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
		// A warning's note says "See below." in place of its link on the tab it points to (header.hbs).
		if (this.element) this.element.dataset.fileTab = tab;
	}
}
