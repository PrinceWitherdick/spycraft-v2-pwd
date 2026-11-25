import { t } from "../i18n.js";
import { addEditToggle } from "./actor-sheets.js";

/**
 * Gives an actor sheet the title bar's edit switch, as on the Stonetop sheets: locked, the sheet reads as text, and
 * the switch redraws it with its fields. Things that change in play stay live either way; the templates test
 * `editMode` for the rest. The agent sheets set EDIT_MODE_REDRAWS off: their switch only shows and hides the
 * `.spycraft-edit-only` parts by the window's `spycraft-editing` class.
 * @param {typeof foundry.applications.sheets.ActorSheetV2} Base
 */
export const EditModeMixin = (Base) => class extends Base {
	/** The switch's tooltip, an i18n key: what edit mode lets you change. */
	static EDIT_MODE_HINT = "";

	/** Whether flipping the switch redraws the sheet; without it, only the window's class changes. */
	static EDIT_MODE_REDRAWS = true;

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

	/** Edit mode, for a sheet its user can edit. */
	get editMode() {
		return this.isEditable && this.#editMode;
	}

	/**
	 * Add the edit switch left of the window title. Flipping it redraws the sheet, its fields or its text, unless the
	 * sheet shows and hides them by CSS.
	 * @override
	 */
	async _renderFrame(options) {
		const frame = await super._renderFrame(options);
		frame.classList.toggle("spycraft-editing", this.editMode);
		if (!this.isEditable) return frame;
		addEditToggle(this, {
			checked: this.#editMode,
			tooltip: t(this.constructor.EDIT_MODE_HINT),
			onChange: (on) => {
				this.#editMode = on;
				frame.classList.toggle("spycraft-editing", on);
				if (this.constructor.EDIT_MODE_REDRAWS) this.render();
				else this._onEditModeShown(on);
			}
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
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		context.editMode = this.editMode;
		return context;
	}
};
