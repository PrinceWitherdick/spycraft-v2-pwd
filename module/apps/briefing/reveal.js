import { scramble, inkJitter } from "../../rules/briefing.js";

/**
 * The briefing viewer's reveal (module/apps/BriefingViewer.js): it plays out a page of finished HTML a few characters
 * a frame, keeping its headings, images and redaction bars. Every text node is split into what's shown and a hidden
 * rest that still takes its room, so the page is laid out once and nothing moves as the words land. Images, rules,
 * tables and redactions land whole.
 *
 * It plays one of three ways (module/rules/briefing.js STYLE_TIMING): "type" grows each line, "strike" lands each
 * frame's letters as a separately inked chunk (the typewriter), and "scramble" shows a block as cipher glyphs that
 * resolve from the left. With reduced motion, each block fades in whole.
 */

/** What lands whole rather than letter by letter. */
const ATOMIC = "img, hr, table, video, iframe, .spycraft-redact, .spycraft-briefing__whole";

/** What counts as a block: a pause follows each, and a cipher block scrambles as one. */
const BLOCKS = "p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, figure, td, th, dt, dd, div";

/** Characters' worth of time a whole piece takes to land. */
const ATOMIC_COST = 8;

/** The longest frame counted (ms), so a tab left in the background doesn't jump ahead when it's back. */
const MAX_FRAME = 100;

/** How long an image may take to load before the reveal starts without it (ms). */
const IMAGE_WAIT = 2000;

/**
 * @typedef {object} RevealOptions
 * @property {"type"|"strike"|"scramble"} mode
 * @property {boolean} [reduced=false] Fade each block in whole instead.
 * @property {number} rate Characters a second.
 * @property {number} pause The pause after each block (ms).
 * @property {() => number} rng Numbers in [0, 1), seeded so every client inks alike.
 * @property {boolean} [cursor=false] Show a block cursor where the text is landing.
 * @property {(text: string) => void} [onChars] Characters just landed.
 * @property {() => void} [onBlockEnd] A block just finished.
 * @property {(element: Element) => void} [onAtomic] A whole piece just landed.
 */

export class Reveal {
	/** @type {Map<Element, object[]>} The text units still to land, by the block they sit in. */
	#pendingByBlock = new Map();

	/**
	 * @param {HTMLElement} root What to reveal: everything in it.
	 * @param {RevealOptions} options
	 */
	constructor(root, options) {
		this.root = root;
		this.options = { reduced: false, cursor: false, ...options };
		/** @type {object[]} */
		this.units = [];
		this.index = 0;
		this.budget = 0;
		this.paused = 0;
		this.block = null;
		this.done = false;
		this.frame = null;
		this.last = 0;
		this.finished = new Promise((resolve) => {
			this.resolve = resolve;
		});
		this.#prepare();
	}

	/** The characters there are to reveal. */
	get total() {
		return this.units.reduce((sum, unit) => sum + (unit.kind === "text" ? unit.full.length : ATOMIC_COST), 0);
	}

	/**
	 * File what's under a node as units, in document order: text nodes, and whole pieces without looking inside them.
	 * @param {Node} parent
	 */
	#collect(parent) {
		for (const node of parent.childNodes) {
			if (node.nodeType === Node.TEXT_NODE) {
				if (node.data.length) this.units.push({ kind: "text", node, full: node.data, shown: 0, block: this.#blockOf(node.parentElement) });
			} else if (node.nodeType === Node.ELEMENT_NODE) {
				if (node.matches(ATOMIC)) this.units.push({ kind: "atomic", element: node, block: this.#blockOf(node.parentElement) });
				else this.#collect(node);
			}
		}
	}

	/** Split the text and hide what's to come. */
	#prepare() {
		const root = this.root;
		this.#collect(root);
		for (const unit of this.units) {
			if (unit.kind === "atomic") {
				unit.element.classList.add("spycraft-briefing__hidden");
				continue;
			}
			// Whitespace between blocks lands at once: there's nothing to see.
			if (!unit.full.trim()) {
				unit.shown = unit.full.length;
				continue;
			}
			const pending = root.ownerDocument.createElement("span");
			pending.className = "spycraft-briefing__pending";
			pending.textContent = unit.full;
			unit.node.after(pending);
			unit.node.data = "";
			unit.pending = pending;
		}
		this.units = this.units.filter((unit) => unit.kind === "atomic" || unit.shown < unit.full.length);
		for (const unit of this.units) {
			if (!unit.pending) continue;
			if (!this.#pendingByBlock.has(unit.block)) this.#pendingByBlock.set(unit.block, []);
			this.#pendingByBlock.get(unit.block).push(unit);
		}
		if (this.options.cursor) {
			this.cursor = root.ownerDocument.createElement("span");
			this.cursor.className = "spycraft-briefing__cursor";
			this.cursor.setAttribute("aria-hidden", "true");
		}
	}

	/** @param {Element|null} element @returns {Element} The block an element sits in, within the root. */
	#blockOf(element) {
		const block = element?.closest(BLOCKS);
		return block && this.root.contains(block) ? block : this.root;
	}

	/**
	 * Start playing, once the images have loaded (or taken too long).
	 * @returns {Promise<void>} When it's all shown.
	 */
	async play() {
		const images = [...this.root.querySelectorAll("img")];
		await Promise.race([Promise.allSettled(images.map((image) => image.decode?.())), new Promise((resolve) => setTimeout(resolve, IMAGE_WAIT))]);
		if (this.done) return this.finished;
		if (!this.units.length) {
			this.#finish();
			return this.finished;
		}
		this.last = performance.now();
		this.frame = requestAnimationFrame((now) => this.#tick(now));
		return this.finished;
	}

	/** @param {number} rate Characters a second from now. */
	setRate(rate) {
		this.options.rate = rate;
	}

	/** @param {number} pause The pause after each block from now (ms). */
	setPause(pause) {
		this.options.pause = pause;
	}

	/** Show everything now. */
	skip() {
		if (this.done) return;
		for (let index = this.index; index < this.units.length; index++) this.#land(this.units[index], { all: true, quiet: true });
		this.index = this.units.length;
		this.#finish();
	}

	/** Stop without showing the rest: the window closed. */
	stop() {
		if (this.frame) cancelAnimationFrame(this.frame);
		this.frame = null;
		this.done = true;
		this.resolve();
	}

	/** @param {number} now */
	#tick(now) {
		this.frame = null;
		if (this.done) return;
		const elapsed = Math.min(MAX_FRAME, Math.max(0, now - this.last));
		this.last = now;
		if (this.paused > 0) this.paused -= elapsed;
		else this.budget += (elapsed * this.options.rate) / 1000;
		const landed = [];
		while (this.paused <= 0 && this.index < this.units.length) {
			const unit = this.units[this.index];
			if (unit.block !== this.block) {
				const starting = this.block !== null;
				this.block = unit.block;
				this.#startBlock(unit.block);
				if (starting) {
					this.options.onBlockEnd?.();
					this.paused = this.options.reduced ? Math.max(350, this.options.pause * 2) : this.options.pause;
					break;
				}
			}
			if (this.options.reduced) {
				// The whole block at once, then the pause.
				while (this.index < this.units.length && this.units[this.index].block === this.block) this.#land(this.units[this.index++], { all: true, quiet: true });
				this.budget = 0;
				continue;
			}
			if (unit.kind === "atomic") {
				if (this.budget < ATOMIC_COST && landed.length) break;
				this.budget = Math.max(0, this.budget - ATOMIC_COST);
				this.#land(unit, { all: true });
				this.index++;
				continue;
			}
			const take = Math.min(Math.floor(this.budget), unit.full.length - unit.shown);
			if (take <= 0) break;
			landed.push(unit.full.slice(unit.shown, unit.shown + take));
			this.budget -= take;
			this.#land(unit, { count: take });
			if (unit.shown >= unit.full.length) this.index++;
		}
		if (landed.length) this.options.onChars?.(landed.join(""));
		if (this.options.mode === "scramble") this.#rescramble();
		if (this.index >= this.units.length) {
			this.options.onBlockEnd?.();
			this.#finish();
			return;
		}
		this.frame = requestAnimationFrame((time) => this.#tick(time));
	}

	/** A new block begins: a list entry shows its bullet, and a cipher block its glyphs. @param {Element} block */
	#startBlock(block) {
		block.classList?.add("spycraft-briefing__started");
		block.closest?.("li")?.classList.add("spycraft-briefing__started");
		if (this.options.mode !== "scramble" || this.options.reduced) return;
		for (const unit of this.#pendingByBlock.get(block) ?? []) {
			if (!unit.pending) continue;
			unit.pending.classList.add("spycraft-briefing__pending--scrambled");
			unit.pending.textContent = scramble(unit.full.slice(unit.shown), 0, this.options.rng);
		}
	}

	/** Change the current cipher block's glyphs, as a decryption flickers. */
	#rescramble() {
		for (let index = this.index; index < this.units.length; index++) {
			const unit = this.units[index];
			if (unit.block !== this.block) break;
			if (unit.pending) unit.pending.textContent = scramble(unit.full.slice(unit.shown), 0, this.options.rng);
		}
	}

	/**
	 * Show some of a unit, or the rest of it.
	 * @param {object} unit
	 * @param {{count?: number, all?: boolean, quiet?: boolean}} how
	 */
	#land(unit, { count = 0, all = false, quiet = false }) {
		if (unit.kind === "atomic") {
			unit.element.classList.remove("spycraft-briefing__hidden");
			if (!quiet) {
				unit.element.classList.add("spycraft-briefing__landed");
				this.options.onAtomic?.(unit.element);
			}
			return;
		}
		const next = all ? unit.full.length : Math.min(unit.full.length, unit.shown + count);
		const text = unit.full.slice(unit.shown, next);
		if (this.options.mode === "strike" && !all && text.trim()) {
			const ink = unit.node.ownerDocument.createElement("span");
			const { y, rotate, ink: opacity } = inkJitter(this.options.rng);
			ink.className = "spycraft-briefing__ink";
			ink.style.setProperty("--spycraft-ink-y", `${y}px`);
			ink.style.setProperty("--spycraft-ink-turn", `${rotate}deg`);
			ink.style.setProperty("--spycraft-ink", String(opacity));
			ink.textContent = text;
			unit.pending.before(ink);
		} else if (this.options.mode === "strike") {
			unit.pending.before(unit.node.ownerDocument.createTextNode(text));
		} else {
			// The shown node always holds what's shown so far, so the frame's letters are only added to its end.
			unit.node.appendData(text);
		}
		unit.shown = next;
		if (unit.shown >= unit.full.length) {
			unit.pending?.remove();
			unit.pending = null;
			if (this.options.reduced) unit.node.parentElement?.classList.add("spycraft-briefing__faded");
		} else {
			// A cipher block's glyphs are redrawn by #rescramble after each frame's landing.
			// What's still hidden loses the letters just shown from its start, in place.
			if (this.options.mode !== "scramble") unit.pending.firstChild?.deleteData(0, text.length);
			if (this.cursor) unit.pending.before(this.cursor);
		}
	}

	/** Everything's shown. */
	#finish() {
		if (this.frame) cancelAnimationFrame(this.frame);
		this.frame = null;
		this.cursor?.remove();
		for (const pending of this.root.querySelectorAll(".spycraft-briefing__pending")) pending.remove();
		this.done = true;
		this.resolve();
	}
}
