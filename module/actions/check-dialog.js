/**
 * The roll dialogs' Advanced fold and read-out (M184, templates/dialogs/check.hbs; M185, the Knowledge, save and attack
 * dialogs). The fold says how many of its
 * controls stand off their standard values, hides its empty groups, opens itself when the game set something inside it,
 * and otherwise opens as the player last left it. The read-out shows the roll as it stands: the dice and bonus, where the
 * bonus comes from, and Table 7.1's odds against the DC (p399), or whether a check taken as 10 or 20 meets it (p99–100).
 */
import { modifierLabel } from "../chat/check-card.js";
import { screenWidth } from "../dialogs.js";
import { signed, t } from "../i18n.js";
import { checkChance, offStandard, readoutFormula, takeOutcome } from "../rules/check-readout.js";
import { modifierGuide } from "../rules/modifier-guide.js";
import { SETTINGS, safeSetting, setSetting } from "../settings.js";

/**
 * Whether an element is hidden, or under a hidden ancestor below `within`.
 * @param {HTMLElement} element
 * @param {HTMLElement} within
 * @returns {boolean}
 */
function hiddenWithin(element, within) {
	for (let node = element; node && node !== within; node = node.parentElement) {
		if (node.hidden) return true;
	}
	return false;
}

/**
 * The named controls under an element that a player may change: no hidden inputs, no buttons.
 * @param {HTMLElement} element
 * @returns {HTMLElement[]}
 */
const controlsIn = (element) => [...element.querySelectorAll("[name]")]
	.filter((control) => control.type !== "hidden" && control.tagName !== "BUTTON");

/** How wide an open fold's content stands beside the fields, and the gap before it: the columns styles/rolls.css draws. */
const SIDE_WIDTHS = { advanced: 400, guide: 432 };
const SIDE_GAP = 24;

/** Each roll dialog's width with nothing open, by its root. */
const baseWidths = new WeakMap();

/**
 * Fit a roll dialog's window to its open folds (M196): each one's content stands in a column of its own beside the
 * fields while the screen has room for it, so the window widens rather than growing past the screen's foot. With room
 * for one of two, the Advanced fold has the column and the guide stays under its title. A browser that can't place a
 * fold's content apart from its title keeps both under it.
 * @param {HTMLElement} root The dialog's `.spycraft-check-dialog--quick`.
 * @param {{setPosition?: Function, position?: {width: number}, element?: HTMLElement}|null} dialog
 * @param {object} [options]
 * @param {boolean} [options.centre=false] As the dialog opens, so it stands in the middle at its new width.
 */
function fitFolds(root, dialog, { centre = false } = {}) {
	if (!dialog?.setPosition || !root.isConnected) return;
	if (!baseWidths.has(root)) baseWidths.set(root, Number(dialog.position?.width) || dialog.element?.offsetWidth || 460);
	const base = baseWidths.get(root);
	const open = ["advanced", "guide"].filter((part) => root.querySelector(`.spycraft-check-dialog__${part}`)?.open);
	const room = CSS.supports("selector(details::details-content)") ? screenWidth() : 0;
	let width = base;
	const beside = [];
	for (const part of open) {
		const wider = width + SIDE_WIDTHS[part] + SIDE_GAP;
		if (wider > room) continue;
		width = wider;
		beside.push(part);
	}
	if (beside.length) root.dataset.beside = beside.join(" ");
	else delete root.dataset.beside;
	root.style.setProperty("--spycraft-beside", beside.map((part) => `${SIDE_WIDTHS[part]}px`).join(" "));
	root.style.setProperty("--spycraft-beside-gap", `${SIDE_GAP}px`);
	dialog.setPosition({ width, height: "auto", ...(centre ? { left: Math.round((window.innerWidth - width) / 2) } : {}) });
}

/**
 * Run something on every change and keystroke in a roll dialog, once each: a select, tick or radio sends `change` right
 * after its `input`, when the parts have reacted to it, so only a typed field's `input` counts.
 * @param {HTMLElement} root
 * @param {() => void} update
 */
export function onDialogChange(root, update) {
	root.addEventListener("change", () => update());
	root.addEventListener("input", (event) => {
		if (!event.target.matches?.("select, input:is([type=checkbox], [type=radio])")) update();
	});
}

/**
 * A fold that opens as the player last left it, and fits the window to it: opening it from code isn't remembered.
 * @param {HTMLDetailsElement} fold
 * @param {HTMLElement} root The dialog's `.spycraft-check-dialog`.
 * @param {{setPosition?: Function}|null} dialog
 * @param {string} setting The client setting that remembers it.
 * @returns {(needed?: boolean) => void} Opens the fold when it's needed or was left open, and else closes it.
 */
function rememberFold(fold, root, dialog, setting) {
	let byCode = false;
	fold.addEventListener("toggle", () => {
		if (byCode) byCode = false;
		else setSetting(setting, fold.open);
		fitFolds(root, dialog);
	});
	return (needed = false) => {
		const open = needed || Boolean(safeSetting(setting, false));
		if (fold.open === open) return;
		byCode = true;
		fold.open = open;
		fitFolds(root, dialog, { centre: true });
	};
}

/**
 * Wire the Advanced fold: its count, its empty groups, and whether it starts open.
 * @param {HTMLElement} root The dialog's `.spycraft-check-dialog`.
 * @param {{setPosition?: Function}|null} dialog The DialogV2, to fit its window to the fold.
 * @param {object} [options]
 * @param {string} [options.setting] The client setting that remembers whether the player left it open: the skill check,
 *   Knowledge and save dialogs share SETTINGS.checkAdvancedOpen; the attack dialog keeps its own (M185).
 * @returns {{refresh: () => void}} Counts the fold and hides its empty groups again, as after any change. The first call
 *   also opens the fold, so it comes once the parts have hidden what doesn't apply.
 */
export function wireAdvancedFold(root, dialog, { setting = SETTINGS.checkAdvancedOpen } = {}) {
	const fold = root.querySelector(".spycraft-check-dialog__advanced");
	if (!fold) return { refresh: () => {} };
	const count = fold.querySelector(".spycraft-check-dialog__advanced-count");
	const groups = [...fold.querySelectorAll(".spycraft-check-dialog__group")];
	const changed = () => offStandard(controlsIn(fold).map((control) => ({
		type: control.type,
		value: control.value,
		checked: Boolean(control.checked),
		first: control.tagName === "SELECT" ? control.options[0]?.value ?? null : null,
		hidden: hiddenWithin(control, fold),
		// A control that starts set as standard names it (data-standard), such as an attack's Finesse box.
		standard: control.dataset.standard ?? null
	})));
	const open = rememberFold(fold, root, dialog, setting);
	let first = true;
	const refresh = () => {
		for (const group of groups) {
			group.hidden = !controlsIn(group).some((control) => !hiddenWithin(control, group));
		}
		const changes = changed();
		if (count) count.textContent = changes ? t("spycraft.check.advancedCount", { count: changes }) : t("spycraft.check.advancedStandard");
		if (!first) return;
		// On the first count, after the parts have hidden what doesn't apply: the game set something inside (a likely feat
		// box, an auto-ticked One hand, a preset Made with), so it opens, unsaved. Otherwise it opens as the player left it.
		first = false;
		open(changes > 0);
	};
	return { refresh };
}

/**
 * Show only the controls the chosen check takes (M187; module/rules/check-options.js checkOptionsShown): each element
 * marked `data-option="<name>"` is shown or hidden as `read()` says, and a control hidden is put back to the value the
 * template gave it (a tick as drawn, or a select's option marked selected), so nothing stale reaches the roll and a
 * control that comes back reads as it first did. No event is sent for the reset.
 * @param {HTMLElement} root The dialog's `.spycraft-check-dialog`.
 * @param {() => Record<string, boolean>} read Which options the dialog as it stands shows.
 * @returns {{refresh: () => void}} Works it out again, as after any change.
 */
export function wireCheckOptions(root, read) {
	const options = [...root.querySelectorAll("[data-option]")];
	const refresh = () => {
		if (!options.length) return;
		const shown = read();
		for (const element of options) {
			const show = shown[element.dataset.option] ?? true;
			element.hidden = !show;
			if (show) continue;
			for (const control of element.matches("[name]") ? [element] : element.querySelectorAll("[name]")) {
				if (control.type === "checkbox") control.checked = control.defaultChecked;
				else if (control.tagName === "SELECT") {
					const drawn = [...control.options].findIndex((option) => option.defaultSelected);
					control.selectedIndex = Math.max(0, drawn);
				}
			}
		}
	};
	return { refresh };
}

/**
 * Say in the dialog when the check's mode hides its roll (M187): a secret or passive check posts blind, to the GC alone
 * (p91). An active check, or one whose mode the GC's request or a group sets (which says so itself), shows nothing.
 * @param {HTMLElement} root The dialog's `.spycraft-check-dialog`.
 * @param {string} mode The mode the roll would be made in.
 * @param {boolean} [forced=false] The mode is forced, and the dialog already says so.
 */
export function fillModeNote(root, mode, forced = false) {
	const note = root.querySelector(".spycraft-check-dialog__mode-note");
	if (!note) return;
	const said = !forced && (mode === "secret" || mode === "passive");
	note.hidden = !said;
	note.textContent = said ? t(`spycraft.check.modeNote.${mode}`) : "";
}

/**
 * A guide row's amount in words: "−4 to +4", "up to +5", "−2 / −6" or "Varies", with the error range it adds.
 * @param {import("../rules/modifier-guide.js").GuideRow} row
 * @returns {string}
 */
function guideAmount(row) {
	const amount = row.form === "range" ? t("spycraft.check.guide.range", { min: signed(row.values[0]), max: signed(row.values[1]) })
		: row.form === "upTo" ? t("spycraft.check.guide.upTo", { max: signed(row.values[0]) })
			: row.form === "varies" ? t("spycraft.check.guide.varies")
				: row.values.map((value) => signed(value)).join(" / ");
	return row.error ? t("spycraft.check.guide.error", { amount, error: signed(row.error) }) : amount;
}

/**
 * The modifier guide's rows in words, for a roll dialog's context (`guideRows`; templates/dialogs/parts/modifier-guide.hbs).
 * @param {"check"|"knowledge"|"save"|"attack"} kind
 * @returns {{key: string, label: string, amount: string, who: string}[]}
 */
export const guideRows = (kind) => modifierGuide(kind).map((row) => ({
	key: row.key,
	label: t(`spycraft.check.guide.rows.${row.key}`),
	amount: guideAmount(row),
	who: t(`spycraft.check.guide.${row.who}`)
}));

/**
 * Wire the modifier guide's fold (M187): it opens as the player last left it, in any roll dialog, and fits the window
 * to it. It holds no field, so it never counts as changed.
 * @param {HTMLElement|null} root The dialog's `.spycraft-check-dialog`.
 * @param {{setPosition?: Function}|null} dialog
 */
export function wireModifierGuide(root, dialog) {
	const guide = root?.querySelector(".spycraft-check-dialog__guide");
	if (!guide || !root.isConnected) return;
	rememberFold(guide, root, dialog, SETTINGS.modifierGuideOpen)();
}

/**
 * Fill the read-out with the roll as it stands.
 * @param {HTMLElement} root The dialog's `.spycraft-check-dialog`.
 * @param {object} input
 * @param {number} [input.take=0] 10 or 20 when taken.
 * @param {number|null} input.bonus Null with no attribute chosen.
 * @param {object[]} [input.modifiers=[]] The assembled check's modifiers.
 * @param {number|null} [input.dc=null] The DC, or an attack's Defense with its cover.
 * @param {"dc"|"defense"} [input.against="dc"] What the odds are against, in their words.
 * @param {number|null} [input.chance] The chance in percent, when the caller works it out (an attack's, hitChance);
 *   else Table 7.1's.
 * @param {string} [input.note=""] Words that stand in for the odds, when they'd mislead (an attack's other action, M209).
 * @param {number|null} [input.cap=null] A skill check's result cap, which the odds hold to: a threat lifts it only on a success under it (p98; F-050).
 * @param {number} [input.threat=20] The lowest natural roll in its threat range.
 * @param {number} [input.error=1] The highest natural roll in its error range.
 * @param {number} [input.autoSucceed=0] The highest DC it succeeds against anyway but on an error (F-210).
 */
export function fillReadout(root, { take = 0, bonus, modifiers = [], dc = null, against = "dc", chance = null, note = "", cap = null, threat = 20, error = 1, autoSucceed = 0 }) {
	const formula = root.querySelector(".spycraft-check-dialog__formula");
	if (formula) formula.textContent = readoutFormula({ take, bonus });
	const breakdown = root.querySelector(".spycraft-check-dialog__breakdown");
	if (breakdown) {
		const text = bonus === null ? "" : modifiers.filter((modifier) => modifier.value && modifier.applied !== false)
			.map((modifier) => `${modifierLabel(modifier)} ${signed(modifier.value)}`).join(" · ");
		breakdown.textContent = text;
		if (text) breakdown.dataset.tooltip = text;
		else delete breakdown.dataset.tooltip;
	}
	// A GC's request shows no odds, so its dialog has no odds line.
	const odds = root.querySelector(".spycraft-check-dialog__odds");
	if (!odds) return;
	// A note may run long, so it wraps rather than being cut at the read-out's edge (F-181).
	odds.classList.toggle("spycraft-check-dialog__odds--note", Boolean(note && bonus !== null));
	if (note && bonus !== null) {
		odds.textContent = note;
		return;
	}
	if (bonus === null || !Number.isFinite(dc)) {
		odds.textContent = "";
		return;
	}
	const outcome = takeOutcome({ take, bonus, dc, cap });
	// A check taken short of the DC still succeeds where it succeeds anyway, since a taken roll never errs (F-210).
	const taken = outcome === "short" && autoSucceed > 0 && dc <= autoSucceed ? "meets" : outcome;
	odds.textContent = taken ? t(`spycraft.check.readout.${taken}`, { dc })
		: t(against === "defense" ? "spycraft.check.readout.oddsDefense" : "spycraft.check.readout.odds", { chance: chance ?? checkChance({ dc, bonus, cap, threat, error, autoSucceed }), dc });
}

/**
 * Wire a roll dialog built on the quick roll's pieces (M185: the Knowledge, save and attack dialogs): its read-out, worked
 * out again on every change and keystroke, its Advanced fold, and its modifier guide (M187). A form built off the page (quickForm) shows nothing,
 * so nothing is wired for it.
 * @param {HTMLElement|null} root The dialog's `.spycraft-check-dialog--quick`.
 * @param {{setPosition?: Function}|null} dialog
 * @param {object} options
 * @param {() => object} options.readout fillReadout's input as the dialog stands.
 * @param {string} [options.setting] wireAdvancedFold's.
 */
export function wireQuickDialog(root, dialog, { readout, setting }) {
	if (!root?.isConnected) return;
	const fold = wireAdvancedFold(root, dialog, { setting });
	wireModifierGuide(root, dialog);
	const update = () => {
		fillReadout(root, readout());
		fold.refresh();
	};
	onDialogChange(root, update);
	update();
}
