import { applyOpsMotion, bootOps, decodeText } from "../apps/ops/motion.js";
import { signed, t } from "../i18n.js";
import { matchesSearch } from "../rules/catalog.js";
import { fileStamp } from "../rules/file-stamp.js";
import { meterShare as share } from "../rules/meter.js";
import { weaponTypeKey } from "../rules/weapons.js";
import { bindFilterButtons, bindSearchField } from "./actor-sheets.js";
import { ALL_THEME_CLASSES, applyAgentFileTheme } from "./agent-file-theme.js";

/**
 * What the agent file (ModernAgentSheet) and the NPC file (ModernNpcSheet) share in their code: the window's look and
 * its first draw, the health meters, the skills' pills and filter, a weapon's ledger fields, an action's uses drawn as
 * dots, and folds that stay open across redraws.
 */

/**
 * The file's window: core's sheet theme left off for the file's own light and dark (module/sheets/agent-file-theme.js),
 * put on as the frame is drawn; the ops look powering up once as it opens, the name decoding; and the file card shrunk
 * to a line on every tab but the Field (a class on the window, not a redraw).
 * @param {typeof foundry.applications.api.ApplicationV2} Base
 * @param {{fieldTab: string}} options The Field tab's id.
 * @returns {typeof foundry.applications.api.ApplicationV2}
 */
export function FileSheetMixin(Base, { fieldTab }) {
	return class FileSheet extends Base {
		/** @override */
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
		async _onFirstRender(context, options) {
			await super._onFirstRender(context, options);
			// Only what's on screen is put in order: the hidden tabs' panels counted too would keep a tab opened soon after
			// blank for a second.
			bootOps(this.element, ".spycraft-ops__panel, .spycraft-tab.active .spycraft-panel");
			decodeText(this.element.querySelector(".spycraft-file-card__code"));
		}

		/** @override */
		async _onRender(context, options) {
			await super._onRender(context, options);
			applyOpsMotion(this.element);
			this._markTab(this.tabGroups.primary);
		}

		/** @override */
		changeTab(tab, group, options) {
			super.changeTab(tab, group, options);
			if (group === "primary") this._markTab(tab);
		}

		/**
		 * Mark the window for the primary tab now open.
		 * @param {string} tab
		 * @protected
		 */
		_markTab(tab) {
			this.element?.classList.toggle("spycraft-file--field", tab === fieldTab);
		}
	};
}

/**
 * The stamp on the file card (module/rules/file-stamp.js), in words: Deceased, or Critical at 0 wounds; none in good
 * standing.
 * @param {Actor} actor
 * @param {{wounds: number}} state The wounds left (an NPC with none to run out of passes 1).
 * @returns {string}
 */
export function stampLabel(actor, { wounds }) {
	const key = fileStamp({ dead: actor.statuses.has("dead"), wounds });
	return key ? t(`spycraft.agent.file.stamp.${key}`) : "";
}

/**
 * Vitality and wounds as the rail's meters: Blood of Heroes' temporary vitality a second slice past the value (p84),
 * wounds turning to the alert colour below half.
 * @param {{vitality: object, wounds: object}} system
 * @returns {object[]}
 */
export function healthMeters({ vitality, wounds }) {
	const temp = Math.max(0, vitality.temp ?? 0);
	const lowWounds = wounds.value < wounds.max / 2;
	return [
		{
			label: t("spycraft.agent.vitality"), name: "system.vitality.value", delta: "", value: vitality.value, max: vitality.max,
			meter: share(vitality.value, vitality.max), extra: share(temp, vitality.max), green: true,
			tooltip: temp ? `${t("spycraft.agent.tempVitality", { value: temp })}. ${t("spycraft.agent.tempVitalityHint")}` : ""
		},
		{
			label: t("spycraft.agent.wounds"), name: "system.wounds.value", delta: "", value: wounds.value, max: wounds.max,
			meter: share(wounds.value, wounds.max), amber: !lowWounds, alert: lowWounds
		}
	];
}

/**
 * Subdual or stress as a thin meter toward its next threshold, quiet at 0 (p341–342).
 * @param {"subdual"|"stress"} key
 * @param {{value: number, next: number, label: string}} track The track's value, next threshold and its words.
 * @returns {object}
 */
export function trackMeter(key, { value, next, label }) {
	return {
		label: t(`spycraft.combat.${key}`), name: `system.${key}`, delta: "min0", value, max: next, meter: share(value, next),
		thin: true, amber: true, quiet: !value, tooltip: `${label}. ${t("spycraft.combat.nextThreshold")}: ${next}`
	};
}

/**
 * A skill's roll pills, one per key attribute (p89): two show the attribute each is rolled with, and each opens the
 * roll dialog on it (skill-pills.hbs).
 * @param {object} [skill] The skill's data (system.skills[key]).
 * @returns {{bonuses: object[], twoBonuses: boolean, lone: object|null}}
 */
export function skillPills(skill) {
	const bonuses = (skill?.bonuses ?? []).map(({ attribute, total }) => ({
		attribute, abbr: t(`spycraft.attributesAbbr.${attribute}`), total: signed(total)
	}));
	return { bonuses, twoBonuses: bonuses.length > 1, lone: bonuses.length === 1 ? bonuses[0] : null };
}

/**
 * The Field tab's skills list: its filter buttons (All, or the rows `keeps` keeps) and its search, which hide rows
 * without a redraw and keep what was picked and typed in `state` across the next one. A focus skill's opened focuses
 * go with its row; the "none" line shows when nothing does.
 * @param {HTMLElement} element The sheet's element.
 * @param {{filter: string, search: string}} state The sheet's own record, changed as the user picks and types.
 * @param {(row: HTMLElement) => boolean} keeps Whether a filter other than All keeps the row.
 */
export function bindSkillFilter(element, state, keeps) {
	const list = element.querySelector(".spycraft-field__skills");
	if (!list) return;
	// The list is redrawn whole, never in place: its rows can be found once.
	const rows = [...list.querySelectorAll(".spycraft-list__row[data-search]")];
	const none = list.querySelector("[data-skills-none]");
	const apply = () => {
		const text = state.search.trim();
		for (const row of rows) {
			row.hidden = (Boolean(text) && !matchesSearch(row.dataset.search, text)) || (state.filter !== "all" && !keeps(row));
			const more = row.nextElementSibling?.matches(".spycraft-list__focuses") ? row.nextElementSibling : null;
			if (more) more.hidden = row.hidden;
		}
		if (none) none.hidden = rows.some((row) => !row.hidden);
	};
	bindFilterButtons(list, "skill", state.filter, (choice) => { state.filter = choice; }, apply);
	bindSearchField(list.querySelector("input[data-skill-search]"), (text) => { state.search = text; }, apply);
	apply();
}

/**
 * A weapon's fields the file's ledger row adds to its line from the base sheet: what kind of weapon it is (Holdout
 * Pistol, Knife; a model's name alone doesn't say), its error and threat spaced ("1–2 / 20"), the attack pill's words as
 * the shared attack button's (attack-button.hbs), and its icon, an explosive's alone (set it, build it).
 * @param {object} weapon A weapon line from the base sheet.
 * @param {object} [system] The weapon item's system data.
 * @returns {object}
 */
export function fileWeapon(weapon, system = {}) {
	const typeKey = weaponTypeKey(system);
	const errorThreat = weapon.errorThreat ?? system.errorThreat;
	return {
		...weapon,
		weaponType: typeKey ? t(typeKey) : "",
		errorThreat: errorThreat ? String(errorThreat).replace(/\s*\/\s*/g, " / ") : "",
		rollHint: t(weapon.attackHint),
		// An explosive's setting is always asked, so only an attack rolls at once (M217).
		quickHint: weapon.attackHint === "spycraft.attack.roll" ? t("spycraft.check.shiftHint") : "",
		pillIcon: weapon.explosive ? weapon.attackIcon : ""
	};
}

/** Up to this many uses an action draws a dot for each; past it, "n/m". */
const USE_DOTS = 6;

/** The feats' stances, actions and moves, by their buttons' action, and the kind each is called (action-button.hbs). */
export const RULE_ACTION_KINDS = Object.freeze({ featStance: "stance", featAction: "action", featMove: "move" });

/**
 * The warnings' folded line in the file card's header (header.hbs): "1 thing to fix" or "3 things to fix".
 * @param {number} count
 * @returns {string}
 */
export const fixesLine = (count) => (count === 1 ? t("spycraft.agent.file.thingToFix") : t("spycraft.agent.file.thingsToFix", { count }));

/**
 * An action button as the file's action control draws it (action-button.hbs): its uses left as dots, and the words on
 * its button, the action's own (the Abilities tab, whose row is its source) or "Use" and "Spent" (the Field tab, whose
 * row's name is the button: the words are its aria-label's end there, and the NPC file's Use button's).
 * @param {object} button A button from ruleButtons or groupActions, changed in place.
 * @param {{own?: boolean}} [options] Whether the button says the action's name.
 * @returns {object} The button.
 */
export function markUses(button, { own = false } = {}) {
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

/**
 * Every `<details data-keep-open>` in a sheet keeps the state the user left it in across redraws: templates draw only
 * the default (the point buy open while invalid).
 * @param {HTMLElement} element The sheet's element.
 * @param {Map<string, boolean>} store The sheet's own record of each fold's state, by its key.
 */
export function keepDetailsOpen(element, store) {
	for (const details of element.querySelectorAll("details[data-keep-open]")) {
		const kept = store.get(details.dataset.keepOpen);
		if (kept !== undefined) details.open = kept;
		// Drawing a <details> already open fires a toggle too; only the user's own opening or closing is kept.
		const drawnOpen = details.open;
		details.addEventListener("toggle", () => {
			if (details.open !== drawnOpen || store.has(details.dataset.keepOpen)) {
				store.set(details.dataset.keepOpen, details.open);
			}
		});
	}
}
