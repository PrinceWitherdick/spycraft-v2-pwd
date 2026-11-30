import { t } from "../i18n.js";
import { addEditToggle } from "./actor-sheets.js";

/**
 * Gives an actor or item sheet the title bar's edit switch, as on the Stonetop sheets: locked, the sheet reads as text, and
 * the switch redraws it with its fields. Things that change in play stay live either way; the templates test
 * `editMode` for the rest. The agent sheets set EDIT_MODE_REDRAWS off: their switch only shows and hides the
 * `.spycraft-edit-only` parts by the window's `spycraft-editing` class.
 * @param {typeof foundry.applications.api.DocumentSheetV2} Base
 */
export const EditModeMixin = (Base) => class extends Base {
	/** The switch's tooltip, an i18n key: what edit mode lets you change. */
	static EDIT_MODE_HINT = "";

	/** Whether flipping the switch redraws the sheet; without it, only the window's class changes. */
	static EDIT_MODE_REDRAWS = true;

	/**
	 * The actions that only look, such as an item's name opening it to read: core switches off the form's buttons on a
	 * sheet that can't be edited, but theirs stay on.
	 */
	static LOOK_ONLY = ["viewItem"];

	/** Whether the fields show. */
	#editMode;

	constructor(options) {
		super(options);
		this.#editMode = this._startsUnlocked();
	}

	/**
	 * Whether the sheet opens with its fields showing: a new, empty actor does, since there's nothing to read yet.
	 * @returns {boolean}
	 */
	_startsUnlocked() {
		return false;
	}

	/** Whether this sheet has an edit mode for its user: only a sheet they can edit does. */
	get _hasEditMode() {
		return this.isEditable;
	}

	/** Edit mode, for a sheet its user can edit. */
	get editMode() {
		return this._hasEditMode && this.#editMode;
	}

	/**
	 * Have the sheet open, the next time it does, with its fields showing or not. An open sheet isn't changed.
	 * @param {boolean} on
	 */
	_presetEditMode(on) {
		this.#editMode = on;
	}

	/** Open the sheet with its fields showing, flipping the switch if it's open already. */
	async startEditing() {
		const box = this.rendered ? this.element.querySelector(".spycraft-edit-toggle input") : null;
		if (box && !box.checked) {
			box.checked = true;
			this.#flip(this.element, true, { redraw: false });
		}
		else if (!box) this._presetEditMode(true);
		await this.render({ force: true });
	}

	/**
	 * What the switch does: redraw the sheet, its fields or its text, unless the sheet shows and hides them by CSS.
	 * @param {HTMLElement} frame
	 * @param {boolean} on
	 * @param {object} [options]
	 * @param {boolean} [options.redraw=true] Off for a caller that draws the sheet itself.
	 */
	#flip(frame, on, { redraw = true } = {}) {
		this.#editMode = on;
		frame.classList.toggle("spycraft-editing", on);
		if (!this.constructor.EDIT_MODE_REDRAWS) this._onEditModeShown(on);
		else if (redraw) this.render();
	}

	/**
	 * Add the edit switch left of the window title.
	 * @override
	 */
	async _renderFrame(options) {
		const frame = await super._renderFrame(options);
		frame.classList.toggle("spycraft-editing", this.editMode);
		if (!this._hasEditMode) return frame;
		addEditToggle(this, {
			checked: this.#editMode,
			tooltip: t(this.constructor.EDIT_MODE_HINT),
			onChange: (on) => this.#flip(frame, on)
		});
		return frame;
	}

	/**
	 * After the switch flips on a sheet that doesn't redraw for it, with the window's class already changed: for what
	 * depends on which parts show, such as a search's "no match".
	 * @param {boolean} _on Whether edit mode is now on.
	 */
	_onEditModeShown(_on) {}

	/** @override */
	_toggleDisabled(disabled) {
		super._toggleDisabled(disabled);
		const looking = this.constructor.LOOK_ONLY.map((action) => `[data-action="${action}"]`).join(", ");
		for (const button of this.element?.querySelectorAll(looking) ?? []) button.disabled = false;
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		context.editMode = this.editMode;
		return context;
	}
};
