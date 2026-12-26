import { schemeOf } from "../dialogs.js";
import { formatList, t } from "../i18n.js";
import { clearSpot, homeOf, homeSpot, onScreen } from "../rules/coach-place.js";
import { advance, dismissMoment, goBack, goOn, missedMoments, panelState, passHeld, skipStep, startProgress, takeOffer } from "../rules/tutorial.js";
import { SETTINGS, safeSetting, setSetting } from "../settings.js";
import { templatePath } from "../system-id.js";
import { CoachRing, drawn, screenSize, seenBox } from "./coach-ring.js";

/**
 * The tutorial's coach on screen (M213, docs/plans/m213-m215-tutorial.md §4.5): a small panel with one step's words, and a
 * ring round what they're about. It keeps one reader's place in a script (module/rules/tutorial.js), is told what happens
 * in the game through `signal`, and hands each new place to `onProgress` to be stored.
 *
 * It isn't an ApplicationV2. Both pieces are popovers in the page's top layer, over every window, and neither has a frame
 * to raise, minimize or shut: Escape closes the windows and leaves the coach. A modal dialog is the one thing nothing
 * outside can be pressed over, so both move inside it while it's open.
 *
 * It never takes focus and never blocks: the page under it works as it always does, but for the panel's own few inches,
 * which move out of the way of what the ring is round.
 */

const TEMPLATE = "apps/coach.hbs";

/** How long Show me waits for a window it opened to draw what it points at, in milliseconds. */
const OPENING_MS = 4000;

/** One animation frame. */
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/** Carry the folds a reader has open over to a part's fresh contents, told by their headings, so drawing it again doesn't shut them. */
function keepFolds(part, fresh) {
	const heading = (fold) => fold.querySelector("summary")?.textContent;
	const open = new Set([...part.querySelectorAll("details[open]")].map(heading));
	for (const fold of fresh.querySelectorAll("details")) if (open.has(heading(fold))) fold.open = true;
}

/** Scroll the boxes between an element and its window so it's in the middle of them. The page itself never scrolls. */
function scrollTo(element, root) {
	for (let at = element.parentElement; at && root.contains(at); at = at.parentElement) {
		if (at.scrollHeight <= at.clientHeight || !/auto|scroll/.test(getComputedStyle(at).overflowY)) continue;
		const [box, inside] = [element.getBoundingClientRect(), at.getBoundingClientRect()];
		if (box.top >= inside.top && box.bottom <= inside.bottom) continue;
		at.scrollTop += (box.top + box.bottom) / 2 - (inside.top + inside.bottom) / 2;
	}
}

/**
 * @typedef {object} CoachWindow Something a step can point at or open, by the short key the script gives it.
 * @property {() => HTMLElement|null|undefined} element Its element, when it's on screen.
 * @property {() => unknown} [front] Bring it to the front, restored if it's minimized. Only asked while it's on screen.
 * @property {() => unknown} [open] Open it, or turn it to where the step's thing is.
 *
 * @typedef {{title: string, text?: string, why?: string}} CoachWords
 *
 * @typedef {object} CoachTable A group's GC's list of who's where (M215).
 * @property {() => {rows: {id: string, name: string, where: string, help: boolean, add: boolean}[], moveOn: boolean}} read
 *   The rows as they stand, and whether there's a next chapter to move on to.
 * @property {() => unknown} moveOn
 * @property {(id: string) => unknown} help Show a player what their card is about.
 * @property {(id: string) => unknown} add Bring in someone who isn't playing.
 */

export class CoachPanel {
	#script;
	#progress;
	#words;
	#windows;
	#holds;
	#openPage;
	#onProgress;
	#onClose;
	#offers;
	#table;
	#waitingFor;

	/** @type {HTMLElement|null} The panel, while it's open. */
	#panel = null;
	/** @type {CoachRing|null} */
	#ring = null;
	/** Whether Why? is open, and whether Show me found nothing, for the card on the panel. */
	#whyOpen = false;
	#missing = false;
	/** Where the panel stands; null to work it out afresh from its home, as each draw and a new screen size do. */
	#spot = null;
	/** The screen the spot was worked out for, as text. */
	#screen = "";
	/** The card the reader dragged the panel on. It stays where they put it until the next. */
	#dragged = false;
	/** Counts draws, so one overtaken by a later one while its template was read isn't shown. */
	#draws = 0;
	#following = 0;

	/**
	 * @param {object} options
	 * @param {import("../rules/tutorial.js").Script} options.script
	 * @param {(kind: "chapter"|"step"|"moment", id: string) => CoachWords} options.words Each card's words, localized.
	 * @param {Record<string, CoachWindow>} [options.windows] What the script's `point.app` and `open` name.
	 * @param {import("../rules/tutorial.js").Progress|null} [options.progress] Where the reader was; the start without one.
	 * @param {(until: object) => object|null|undefined} [options.holds] The signal that already stands for what a step
	 *   waits for, if one does (passHeld).
	 * @param {((page: number) => unknown)|null} [options.openPage] Opens the rulebook at a page, for a reader who has it.
	 * @param {(progress: import("../rules/tutorial.js").Progress) => unknown} [options.onProgress]
	 * @param {(progress: import("../rules/tutorial.js").Progress) => unknown} [options.onClose]
	 * @param {Record<string, () => unknown>} [options.offers] What the coach can do for the reader, by the `offer` a step
	 *   names. Its button's words are `spycraft.tutorial.offers.<name>`. False from one leaves the step as it was.
	 * @param {CoachTable|null} [options.table] The players, for a group's GC.
	 * @param {() => string[]} [options.waitingFor] The names of those a chapter's end waits for.
	 */
	constructor({ script, words, windows = {}, progress = null, holds = () => null, openPage = null, onProgress, onClose, offers = {}, table = null, waitingFor = () => [] }) {
		this.#script = script;
		this.#words = words;
		this.#windows = windows;
		this.#progress = progress ?? startProgress(script);
		this.#holds = holds;
		this.#openPage = openPage;
		this.#onProgress = onProgress;
		this.#onClose = onClose;
		this.#offers = offers;
		this.#table = table;
		this.#waitingFor = waitingFor;
	}

	/** @returns {import("../rules/tutorial.js").Progress} The reader's place. */
	get progress() {
		return this.#progress;
	}

	/** @returns {HTMLElement|null} The panel, while it's open. */
	get element() {
		return this.#panel;
	}

	/** @returns {HTMLElement|null} The ring, while the coach is open; `spycraft-coach-ring--off` when it's round nothing. */
	get ring() {
		return this.#ring?.element ?? null;
	}

	/* -------------------------------------------- */
	/*  Opening and shutting                         */
	/* -------------------------------------------- */

	/** Show the coach. @returns {Promise<CoachPanel>} Once the panel is drawn. */
	async open() {
		if (this.#panel) return this;
		this.#ring = new CoachRing();
		const panel = this.#panel = document.createElement("section");
		panel.popover = "manual";
		panel.tabIndex = -1;
		panel.setAttribute("role", "region");
		panel.setAttribute("aria-label", t("spycraft.tutorial.panel.label"));
		panel.addEventListener("click", (event) => this.#onClick(event));
		panel.addEventListener("pointerdown", (event) => this.#onPointerDown(event));
		this.#settle(this.#progress);
		await this.#draw();
		if (this.#panel !== panel) return this;
		this.#ring.pulse();
		this.#follow();
		return this;
	}

	/** Put the coach away. The reader's place is kept, to be picked up again. */
	close() {
		if (!this.#panel) return;
		cancelAnimationFrame(this.#following);
		this.#draws++;
		this.#panel.remove();
		this.#ring.element.remove();
		this.#panel = null;
		this.#ring = null;
		this.#onClose?.(this.#progress);
	}

	/* -------------------------------------------- */
	/*  The reader's place                           */
	/* -------------------------------------------- */

	/**
	 * Tell the coach what happened in the game.
	 * @param {import("../rules/tutorial.js").Signal} signal
	 * @returns {Promise<void>} Once any new card is drawn.
	 */
	signal(signal) {
		return this.#goTo(advance(this.#progress, this.#script, signal));
	}

	/**
	 * Take a place worked out elsewhere: a group's next chapter, or a step the GC saw done (module/rules/tutorial-group.js).
	 * @param {import("../rules/tutorial.js").Progress} progress
	 * @returns {Promise<void>} Once any new card is drawn.
	 */
	async take(progress) {
		if (JSON.stringify(progress) !== JSON.stringify(this.#progress)) await this.#goTo(progress);
	}

	/** Draw it again, when others have moved, if it shows anything of them: their rows, or who it waits for. @returns {Promise<void>} */
	async refresh() {
		if (this.#table || panelState(this.#progress, this.#script).waiting) await this.#draw();
	}

	/** The card on the panel: a moment over the step, or the step. */
	#card() {
		const { moment, step } = panelState(this.#progress, this.#script);
		return moment ?? step;
	}

	/** Take a place, past any step whose thing is already so. @returns {boolean} Whether it's a new one. */
	#settle(progress) {
		const next = passHeld(progress, this.#script, this.#holds);
		if (next === this.#progress) return false;
		this.#progress = next;
		this.#onProgress?.(next);
		return true;
	}

	/** Move to a place and show its card. */
	async #goTo(progress) {
		const before = this.#card();
		if (progress === this.#progress || !this.#settle(progress)) return;
		if (this.#card() !== before) {
			this.#whyOpen = false;
			this.#missing = false;
			this.#dragged = false;
			this.#ring?.pulse();
		}
		await this.#draw();
	}

	/* -------------------------------------------- */
	/*  Drawing                                      */
	/* -------------------------------------------- */

	/** What the template needs for the card shown now. */
	#context() {
		const state = panelState(this.#progress, this.#script);
		const { moment, step } = state;
		const card = moment ?? step;
		const words = moment ? this.#words("moment", moment.id) : step ? this.#words("step", step.id) : {
			title: t(`spycraft.tutorial.panel.${state.finished ? "finished" : "waiting"}.title`),
			text: t(`spycraft.tutorial.panel.${state.finished ? "finished" : "waiting"}.text`)
		};
		const waitingFor = state.waiting && !moment ? this.#waitingFor() : [];
		const table = this.#table?.read();
		// The tag says whose seat a step is for only to someone who has both.
		const gcTurn = !moment && step?.seat === "gc" && this.#progress.seats.includes("agent");
		// The button that puts this card behind the reader, where there's one. A step still to be done has Skip.
		const forward = moment ? ["dismiss", "gotIt"] : state.next ? ["next", "next"] : state.finished ? ["close", "done"] : null;
		return {
			progress: t("spycraft.tutorial.panel.progress", {
				chapter: state.chapter, chapters: state.chapters, title: this.#words("chapter", this.#progress.chapter).title
			}),
			tag: moment ? t("spycraft.tutorial.panel.moment") : gcTurn ? t("spycraft.tutorial.panel.gcTurn") : "",
			...words,
			whyOpen: this.#whyOpen && Boolean(words.why),
			missing: this.#missing,
			page: card?.page,
			pageOpens: Boolean(this.#openPage),
			showMe: Boolean(card?.point || card?.open),
			// The cards the run never brought up, for the step that goes through them.
			missed: !moment && step?.lists === "missed" ? missedMoments(this.#progress, this.#script).map(({ id, page }) => ({ ...this.#words("moment", id), page })) : [],
			offer: card?.offer ? t(`spycraft.tutorial.offers.${card.offer}`) : "",
			waitingFor: waitingFor.length ? t("spycraft.tutorial.panel.waitingFor", { names: formatList(waitingFor) }) : "",
			table: table?.rows.length ? {
				moveOn: table.moveOn,
				rows: table.rows.map((row) => ({
					...row,
					helpLabel: t("spycraft.tutorial.panel.helpFor", { name: row.name }), addLabel: t("spycraft.tutorial.panel.addFor", { name: row.name })
				}))
			} : null,
			back: state.back,
			forward: forward && { action: forward[0], label: t(`spycraft.tutorial.panel.${forward[1]}`) },
			skip: Boolean(step) && !forward
		};
	}

	/**
	 * Draw the card. The panel's parts stay and only their contents are swapped, so the words are in the same
	 * live region throughout and a screen reader hears each new step, and not each move of the players'.
	 */
	async #draw() {
		const panel = this.#panel;
		if (!panel) return;
		const draw = ++this.#draws;
		const html = await foundry.applications.handlebars.renderTemplate(templatePath(TEMPLATE), this.#context());
		if (draw !== this.#draws || panel !== this.#panel) return;
		// In the applications' colour scheme, as a dialog opened from no window is.
		const scheme = schemeOf();
		panel.className = ["application", "spycraft", "spycraft-classic", "spycraft-coach", ...(scheme ? ["themed", `theme-${scheme}`] : [])].join(" ");

		const focused = panel.contains(document.activeElement) ? document.activeElement : null;
		const template = document.createElement("template");
		template.innerHTML = html;
		if (!panel.childElementCount) panel.append(template.content);
		else {
			for (const part of panel.querySelectorAll(":scope > [data-part]")) {
				const fresh = template.content.querySelector(`[data-part="${part.dataset.part}"]`);
				keepFolds(part, fresh);
				if (part.innerHTML !== fresh.innerHTML) part.replaceChildren(...fresh.childNodes);
				part.hidden = fresh.hidden;
			}
		}
		// A reader on the keyboard keeps their button, or the one that took its place.
		if (focused && !focused.isConnected) {
			const { action, user } = focused.dataset;
			const same = panel.querySelector(`[data-action="${action}"]${user ? `[data-user="${user}"]` : ""}:not(:disabled)`);
			(same ?? panel.querySelector("[data-part=foot] .spycraft-coach__button--main") ?? panel).focus();
		}
		if (!this.#dragged) this.#spot = null;
		this.#stand();
	}

	/* -------------------------------------------- */
	/*  Following what it points at                  */
	/* -------------------------------------------- */

	/** The places the card points at. */
	#points() {
		return [this.#card()?.point ?? []].flat();
	}

	/**
	 * What the card points at. Of several places it's the last one drawn, since a later one is where pressing the first
	 * leads: the skill, then the button in the dialog it opens. In a window it's the first drawn match.
	 * @returns {{element: HTMLElement|null, app: string|undefined}} With nothing drawn, the first match of any, and its window.
	 */
	#aim() {
		const points = this.#points();
		const found = points.map(({ app, at }) => {
			const root = this.#windows[app]?.element();
			const all = !root ? [] : at ? [...root.querySelectorAll(at)] : [root];
			const shown = all.find(drawn);
			return { app, element: shown ?? all[0] ?? null, shown: Boolean(shown) };
		});
		return found.findLast((place) => place.shown) ?? found.find((place) => place.element) ?? { app: points[0]?.app, element: null };
	}

	/** The element the card points at now. */
	#target() {
		return this.#aim().element;
	}

	/** Each frame while it's open: stay in front, keep the ring round its thing, and stay clear of it. */
	#follow() {
		this.#following = requestAnimationFrame(() => this.#follow());
		this.#stand();
	}

	#stand() {
		if (!this.#panel?.childElementCount) return;
		this.#host();
		const box = seenBox(this.#target());
		// Read before the ring is moved, or the browser would have to lay the page out twice.
		const size = { width: this.#panel.offsetWidth, height: this.#panel.offsetHeight };
		this.#ring.around(box);
		const screen = screenSize();
		if (this.#screen !== `${screen.width}x${screen.height}`) {
			this.#screen = `${screen.width}x${screen.height}`;
			this.#spot = null;
		}
		const from = this.#spot ?? homeSpot(safeSetting(SETTINGS.coachPlace, null), size, screen);
		this.#moveTo(this.#dragged ? onScreen(from, size, screen) : clearSpot(from, size, box, screen));
	}

	/** Both pieces in the page's top layer, or in the modal dialog that's open: the last, if one opened another. */
	#host() {
		const host = [...document.querySelectorAll("dialog:modal")].at(-1) ?? document.body;
		for (const piece of [this.#ring.element, this.#panel]) {
			if (piece.parentElement !== host) {
				const focused = piece.contains(document.activeElement) ? document.activeElement : null;
				host.append(piece);
				piece.showPopover();
				focused?.focus();
			} else if (!piece.matches(":popover-open")) piece.showPopover();
		}
	}

	#moveTo(spot) {
		if (this.#spot?.left === spot.left && this.#spot?.top === spot.top) return;
		this.#spot = spot;
		Object.assign(this.#panel.style, { left: `${spot.left}px`, top: `${spot.top}px` });
	}

	/**
	 * Show me: bring what the step is about into sight, opening its window first if need be, and pulse the ring. If
	 * there's nothing to show, say so.
	 */
	async showMe() {
		const card = this.#card();
		if (!card) return;
		const { open } = card;
		const point = this.#points()[0];
		const window = this.#windows[this.#aim().app];
		if (window?.element()) await window.front?.();
		// Something in a shut fold is there to be shown once the fold is open.
		const unfold = (element) => {
			for (let fold = element?.closest("details:not([open])"); fold; fold = fold.parentElement.closest("details:not([open])")) fold.open = true;
		};
		unfold(this.#target());
		const opener = this.#windows[open ?? point?.app];
		if (opener?.open && !drawn(this.#target())) {
			await opener.open();
			for (const end = performance.now() + OPENING_MS; point && !drawn(this.#target()) && performance.now() < end;) {
				unfold(this.#target());
				await frame();
				// Opening it may have been the step.
				if (this.#card() !== card || !this.#panel) return;
			}
		}
		if (this.#card() !== card || !this.#panel) return;
		const target = this.#target();
		const missing = Boolean(point) && !drawn(target);
		if (point && !missing) {
			scrollTo(target, this.#windows[this.#aim().app].element());
			this.#stand();
			this.#ring.pulse();
		}
		if (missing === this.#missing) return;
		this.#missing = missing;
		await this.#draw();
	}

	/* -------------------------------------------- */
	/*  The reader's hands                           */
	/* -------------------------------------------- */

	/** What each button does. */
	#actions = {
		close: () => this.close(),
		back: () => this.#goTo(goBack(this.#progress)),
		next: () => this.#goTo(goOn(this.#progress, this.#script)),
		skip: () => this.#goTo(skipStep(this.#progress, this.#script)),
		dismiss: () => this.#goTo(dismissMoment(this.#progress)),
		showMe: () => this.showMe(),
		why: () => {
			this.#whyOpen = !this.#whyOpen;
			return this.#draw();
		},
		offer: () => this.#takeOffer(),
		moveOn: () => this.#table?.moveOn(),
		help: (button) => this.#table?.help(button.dataset.user),
		add: (button) => this.#table?.add(button.dataset.user),
		// The step's page, or a listed card's own.
		page: (button) => this.#openPage?.(Number(button.dataset.page) || this.#card().page)
	};

	/** @param {MouseEvent} event */
	#onClick(event) {
		// A modal dialog the panel is inside would take its buttons for the dialog's own.
		if (this.#panel.parentElement !== document.body) event.stopPropagation();
		const button = event.target.closest("[data-action]");
		this.#actions[button?.dataset.action]?.(button);
	}

	/** Do what the card offers, then go on from it. The button waits while it's done, so a second press does nothing. */
	async #takeOffer() {
		const { id, offer } = this.#card();
		const button = this.#panel.querySelector("[data-action=offer]");
		button.disabled = true;
		try {
			if (await this.#offers[offer]?.() === false) return;
		} finally {
			button.disabled = false;
		}
		// Doing it may have moved the coach on, or put it away.
		if (!this.#panel || this.#card()?.id !== id) return;
		await this.#goTo(this.#progress.due.length ? dismissMoment(this.#progress) : takeOffer(this.#progress, this.#script));
	}

	/** Drag the panel by its head, and keep it where it's dropped. @param {PointerEvent} event */
	#onPointerDown(event) {
		const head = event.target.closest(".spycraft-coach__head");
		if (event.button !== 0 || !head || event.target.closest("button")) return;
		const panel = this.#panel;
		const size = { width: panel.offsetWidth, height: panel.offsetHeight };
		const grip = { x: event.clientX - this.#spot.left, y: event.clientY - this.#spot.top };
		const listening = new AbortController();
		const on = (type, listener) => head.addEventListener(type, listener, { signal: listening.signal });
		let moved = false;
		on("pointermove", (move) => {
			moved = true;
			this.#dragged = true;
			this.#moveTo(onScreen({ left: move.clientX - grip.x, top: move.clientY - grip.y }, size, screenSize()));
		});
		for (const type of ["pointerup", "pointercancel"]) {
			on(type, () => {
				listening.abort();
				if (moved && this.#panel === panel) setSetting(SETTINGS.coachPlace, homeOf(this.#spot, size, screenSize()));
			});
		}
		head.setPointerCapture(event.pointerId);
	}
}
