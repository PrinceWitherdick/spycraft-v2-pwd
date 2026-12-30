/**
 * A window that keeps what's being typed in it over a redraw (M217). A sheet redraws whenever its actor changes, from
 * any client: a hit, a condition, a shot. Foundry gives the field its focus back, but draws it at its stored value, so
 * half a word or a half-typed number was lost. Here the redrawn field takes the typing, and the cursor, back.
 *
 * What's typed isn't saved until the field is left, as always. Chrome sends a `change` for a half-typed field as it's
 * taken off the page, which saved a "-1" on its way to being "-12", so that one is stopped. It counts a value put back
 * as the field's own, and would send no `change` for it later, so one is sent as the field is left, or on Enter.
 *
 * A text editor being typed in (the Notes tab's) can't be moved into a redrawn part. The part it's in is left as it is
 * instead, and drawn once the editor shuts.
 */

/** The fields that are typed in. A tick, a slider and a menu are saved as they change, so a redraw loses nothing. */
const TYPED = "textarea, input:not([type=checkbox], [type=radio], [type=range], [type=button], [type=submit], [type=file], [type=color], [type=hidden])";

/** Rows that repeat the same nameless field, each its own item's. */
const ROW = "[data-item-id]";

/** How long to wait before looking again whether an editor has shut, in ms, and how many times to look. */
const EDITOR_WAIT = 200;
const EDITOR_LOOKS = 25;

/**
 * Whether an element is a field that's typed in.
 * @param {EventTarget|null} element
 * @returns {boolean}
 */
const isTyped = (element) => Boolean(element?.matches?.(TYPED));

/**
 * A selector for a field, for finding it in the part drawn over it: by its id, or its name, or by what else it carries
 * (`data-item-field`, on an inventory row) in the row it's in.
 * @param {HTMLElement} field
 * @returns {string} "" when nothing sets it apart.
 */
export function fieldSelector(field) {
	if (field.id) return `#${CSS.escape(field.id)}`;
	const tag = field.tagName.toLowerCase();
	const row = field.closest(ROW)?.dataset.itemId;
	const within = row ? `[data-item-id="${CSS.escape(row)}"] ` : "";
	if (field.name) return `${within}${tag}[name="${CSS.escape(field.name)}"]`;
	const marks = [...field.attributes].filter(({ name }) => name.startsWith("data-") && !name.startsWith("data-tooltip"));
	if (!marks.length) return "";
	return `${within}${tag}${marks.map(({ name, value }) => `[${name}="${CSS.escape(value)}"]`).join("")}`;
}

/**
 * The same field in a part drawn over the one it was in: the only one its selector finds, or the one at the same place
 * among as many.
 * @param {HTMLElement} prior The part before.
 * @param {HTMLElement} next The part drawn over it.
 * @param {HTMLElement} field
 * @returns {HTMLElement|null}
 */
export function sameField(prior, next, field) {
	const selector = fieldSelector(field);
	if (!selector) return null;
	const before = [...prior.querySelectorAll(selector)];
	const after = [...next.querySelectorAll(selector)];
	return before.length === after.length ? after[before.indexOf(field)] ?? null : null;
}

/**
 * Where the cursor is in a field. A number field doesn't say.
 * @param {HTMLInputElement|HTMLTextAreaElement} field
 * @returns {[number, number, string]|null}
 */
function selectionOf(field) {
	const { selectionStart, selectionEnd, selectionDirection } = field;
	return typeof selectionStart === "number" ? [selectionStart, selectionEnd, selectionDirection] : null;
}

/**
 * Whether a part holds a text editor that's open. ProseMirror gives what it edits this class, in either core.
 * @param {HTMLElement|null|undefined} part
 * @returns {boolean}
 */
const editorOpen = (part) => Boolean(part?.querySelector("prose-mirror .ProseMirror"));

/**
 * @template {typeof foundry.applications.api.ApplicationV2} T
 * @param {T} Base A class built with HandlebarsApplicationMixin.
 * @returns {T}
 */
export const KeepTypingMixin = (Base) => class extends Base {
	/** The fields typed in since they last changed. One already sent isn't put back, or a typed "-5" would land twice. */
	#unsaved = new WeakSet();

	/** The field being carried over to the part drawn over its own, while they change places. */
	#carried = null;

	/** @type {Set<string>} The parts left as they were for the editor open in them. */
	#held = new Set();

	/** Whether the wait for an editor to shut is under way. */
	#waiting = false;

	/** @param {string} partId */
	#partElement(partId) {
		return this.element?.querySelector(`[data-application-part="${partId}"]`);
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		// On the window, and on the way down, so a field that stops its own events is heard too.
		this.element.addEventListener("input", ({ target }) => {
			if (isTyped(target)) this.#unsaved.add(target);
		}, true);
		this.element.addEventListener("change", (event) => {
			const { target } = event;
			if (target === this.#carried) {
				event.stopImmediatePropagation();
				return;
			}
			this.#unsaved.delete(target);
			if (target.matches?.("prose-mirror")) this.#drawHeld();
		}, true);
		// A submit saves the named field in use with the rest.
		this.element.addEventListener("submit", () => {
			const field = this.element.ownerDocument.activeElement;
			if (field?.name && this.element.contains(field)) this.#unsaved.delete(field);
		}, true);
		this.element.addEventListener("close", ({ target }) => {
			if (target.matches?.("prose-mirror")) this.#drawHeld();
		}, true);
	}

	/** @override */
	async _renderHTML(context, options) {
		const result = await super._renderHTML(context, options);
		if (options.isFirstRender) return result;
		for (const partId of Object.keys(result)) {
			if (this.isEditable === false || !editorOpen(this.#partElement(partId))) {
				this.#held.delete(partId);
				continue;
			}
			delete result[partId];
			this.#held.add(partId);
		}
		if (this.#held.size) options.parts = options.parts?.filter((partId) => !this.#held.has(partId));
		return result;
	}

	/** Draw the parts held back, once no editor is open in them. */
	async #drawHeld() {
		if (this.#waiting) return;
		this.#waiting = true;
		try {
			for (let look = 0; look < EDITOR_LOOKS && this.#held.size; look += 1) {
				await new Promise((resolve) => setTimeout(resolve, EDITOR_WAIT));
				if (!this.rendered) return;
				const parts = [...this.#held].filter((partId) => !editorOpen(this.#partElement(partId)));
				if (parts.length) await this.render({ parts });
			}
		} finally {
			this.#waiting = false;
		}
	}

	/** @override */
	_preSyncPartState(partId, newElement, priorElement, state) {
		super._preSyncPartState(partId, newElement, priorElement, state);
		const field = priorElement.ownerDocument.activeElement;
		if (!isTyped(field) || !priorElement.contains(field)) return;
		const next = sameField(priorElement, newElement, field);
		if (!next) return;
		this.#carried = field;
		state.typing = { next, value: field.value, unsaved: this.#unsaved.has(field), selection: selectionOf(field) };
	}

	/** @override */
	_syncPartState(partId, newElement, priorElement, state) {
		this.#carried = null;
		super._syncPartState(partId, newElement, priorElement, state);
		if (!state.typing) return;
		const { next, value, unsaved, selection } = state.typing;
		const moved = unsaved && next.value !== value;
		if (moved) next.value = value;
		if (next.ownerDocument.activeElement !== next) next.focus();
		if (selection && (moved || next.value === value)) next.setSelectionRange(...selection);
		if (!unsaved) return;
		this.#unsaved.add(next);
		// Left without another key pressed, the browser sees no change to send. On Enter it may send one of its own, or the
		// form's submit, so this waits to see.
		const send = () => {
			if (next.isConnected && this.#unsaved.has(next)) next.dispatchEvent(new Event("change", { bubbles: true }));
		};
		next.addEventListener("blur", send, { once: true });
		next.addEventListener("keydown", (event) => {
			if (event.key === "Enter" && next.tagName === "INPUT") setTimeout(send);
		});
	}
};
