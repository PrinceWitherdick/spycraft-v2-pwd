import { briefingHtml, isBriefing, markSeen, sendReceipt } from "../actions/briefing.js";
import { t } from "../i18n.js";
import { STYLE_TIMING, blockPause, briefingStyle, motionFor, nextSpeed, revealRate, seedOf, seededRandom } from "../rules/briefing.js";
import { soundOn } from "../audio/synth.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { SingletonApp } from "./SingletonApp.js";
import { Reveal } from "./briefing/reveal.js";
import { STYLE_DRIVERS } from "./briefing/styles.js";

/**
 * A briefing playing out (module/actions/briefing.js): the page's text typed on a green screen, struck on paper,
 * stamped in a dossier or decrypted from a cipher, with its sounds. It opens by itself when the GC sends a briefing,
 * and for the GC to preview one. Skip shows it all at once (as Space or Enter does), Replay plays it again, Speed
 * steps through 1×, 2× and 4×, and Sound turns this browser's briefing sounds off and on.
 *
 * When the GC names someone to read it aloud, everyone else sees a placard until they choose to look. Each browser
 * plays it as its Briefing animation setting says: in full, with fades only, or already finished.
 */
export class BriefingViewer extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-briefing`,
		classes: ["spycraft", "spycraft-briefing-viewer"],
		tag: "section",
		window: { title: "spycraft.briefing.viewerTitle", icon: "fa-solid fa-satellite-dish", resizable: true },
		position: { width: 720, height: 780 },
		actions: {
			skip: BriefingViewer.#onSkip,
			replay: BriefingViewer.#onReplay,
			speed: BriefingViewer.#onSpeed,
			sound: BriefingViewer.#onSound,
			showNow: BriefingViewer.#onShowNow
		}
	};

	static PARTS = {
		main: { template: templatePath("apps/briefing/viewer.hbs"), scrollable: ["[data-stage]"] }
	};

	/** @type {import("../rules/intel-phase.js").Transmission|null} What's playing, when it was sent. */
	record = null;

	/** @type {JournalEntryPage|null} */
	page = null;

	/** Whether to play it (false shows it finished). */
	animate = true;

	/** Whether it's the GC's preview, not sent. */
	preview = false;

	/** The control bar's speed. */
	speed = 1;

	/** Whether the placard is up while someone else reads it aloud. */
	waiting = false;

	/** @type {Reveal|null} */
	reveal = null;

	/** @type {number|null} The opening's timer. */
	#intro = null;

	/** @type {Promise<void>} */
	#finished = Promise.resolve();

	#resolve = () => {};

	/**
	 * Play a briefing, in place of whatever's playing.
	 * @param {import("../rules/intel-phase.js").Transmission|JournalEntryPage} source A transmission, or a page to preview.
	 * @param {object} [options]
	 * @param {boolean} [options.animate=true] False shows it finished.
	 * @param {boolean} [options.preview=false]
	 * @returns {Promise<BriefingViewer>}
	 */
	static async show(source, { animate = true, preview = false } = {}) {
		const app = this.instance ?? new this();
		const page = isBriefing(source) ? source : null;
		app.record = page ? null : source;
		app.page = page ?? null;
		app.animate = animate;
		app.preview = preview || Boolean(page);
		app.speed = 1;
		const reader = app.record?.reader ?? "";
		app.waiting = Boolean(reader) && reader !== game.user.id && !game.user.isGM && animate;
		// The header keeps the last briefing's name unless it's given the new one.
		await app.render({ force: true, window: { title: app.title } });
		app.bringToFront?.();
		return app;
	}

	/** Resolves once what's playing is all shown, skipped, closed, or replaced by a replay or another briefing. */
	get finished() {
		return this.#finished;
	}

	/** @override */
	get title() {
		return this.record?.title || this.page?.name || t(this.options.window.title);
	}


	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		if (this.record && !this.page) this.page = await fromUuid(this.record.page);
		const page = this.page;
		const sound = soundOn();
		const controls = {
			soundOn: sound,
			soundLabel: t(sound ? "spycraft.briefing.soundOn" : "spycraft.briefing.soundOff"),
			soundIcon: sound ? "fa-volume-high" : "fa-volume-xmark",
			speedLabel: t("spycraft.briefing.speed", { speed: this.speed })
		};
		if (!isBriefing(page)) return { ...context, ...controls, missing: true };
		const system = page.system;
		const style = briefingStyle(this.record?.style || system.style);
		this.style = style;
		const classification = system.classification === "none" ? "" : t(`spycraft.briefing.classifications.${system.classification}`);
		const memo = [["from", system.from], ["to", system.to], ["subject", system.subject]]
			.filter(([, value]) => value).map(([key, value]) => ({ label: t(`spycraft.briefing.memo.${key}`), value }));
		const boot = {
			terminal: [system.preamble || t("spycraft.briefing.boot.terminal"), t("spycraft.briefing.boot.terminalLink")],
			cipher: [system.preamble || t("spycraft.briefing.boot.cipher"), t("spycraft.briefing.boot.cipherKey")],
			typewriter: system.preamble ? [system.preamble] : [],
			dossier: system.preamble ? [system.preamble] : []
		}[style];
		const reader = this.record?.reader ? game.users.get(this.record.reader)?.name ?? "" : "";
		return {
			...context,
			...controls,
			style,
			title: page.name,
			html: await briefingHtml(page, { forPlayers: true }),
			classification,
			stamps: ["dossier", "typewriter"].includes(style)
				? [...system.stamps].map((key, index) => ({ key, index, label: t(`spycraft.briefing.stamps.${key}`) })) : [],
			folder: style === "dossier" ? classification || t("spycraft.briefing.classifications.secret") : "",
			memo,
			boot,
			endLine: { terminal: t("spycraft.briefing.end.terminal"), cipher: t("spycraft.briefing.end.cipher") }[style] ?? "",
			preview: this.preview,
			waiting: this.waiting,
			readerLine: reader ? t("spycraft.briefing.standingBy", { name: reader }) : "",
			missing: false
		};
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		this.#stop();
		// Whoever waited on what this replaces is told it's over, not left waiting.
		this.#resolve();
		this.#finished = new Promise((resolve) => {
			this.#resolve = resolve;
		});
		const stage = this.element.querySelector("[data-stage]");
		const sheet = this.element.querySelector("[data-reveal]");
		this.element.addEventListener("keydown", this.#onKey);
		if (context.missing || !stage || !sheet) return this.#done();
		const motion = motionFor(getSetting(SETTINGS.briefingMotion), matchMedia("(prefers-reduced-motion: reduce)").matches);
		stage.classList.toggle("spycraft-briefing--reduced", motion === "reduced");
		if (this.waiting) return;
		// The text is on screen from here: the GC's files note that this player opened it.
		if (this.#sent) sendReceipt(this.record.id, "opened");
		if (!this.animate || motion === "off") {
			stage.classList.add("spycraft-briefing--done");
			return this.#done();
		}
		const style = context.style;
		const timing = STYLE_TIMING[style];
		const driver = STYLE_DRIVERS[style];
		const pageSpeed = this.page?.system.speed ?? 1;
		const speed = () => this.speed * pageSpeed;
		const rng = seededRandom(seedOf(this.record?.id ?? this.page?.uuid ?? ""));
		const reveal = new Reveal(sheet, {
			mode: timing.mode,
			reduced: motion === "reduced",
			rate: 0,
			pause: blockPause(style, speed()),
			rng,
			cursor: driver.cursor && motion !== "reduced",
			onChars: driver.onChars,
			onBlockEnd: driver.onBlockEnd,
			onAtomic: driver.onAtomic
		});
		reveal.setRate(revealRate(reveal.total, style, speed()));
		this.reveal = reveal;
		this.speedFor = () => {
			reveal.setRate(revealRate(reveal.total, style, speed()));
			reveal.setPause(blockPause(style, speed()));
		};
		stage.setAttribute("aria-busy", "true");
		stage.classList.add("spycraft-briefing--playing");
		if (motion !== "reduced") driver.intro(stage);
		const start = () => {
			this.#intro = null;
			stage.classList.add("spycraft-briefing--typing");
			reveal.play();
		};
		reveal.finished.then(() => {
			if (this.reveal !== reveal) return;
			stage.removeAttribute("aria-busy");
			stage.classList.remove("spycraft-briefing--playing");
			stage.classList.add("spycraft-briefing--done");
			this.#done();
		});
		const wait = motion === "reduced" ? 0 : timing.introMs / speed();
		if (wait > 0) this.#intro = setTimeout(start, wait);
		else start();
	}

	/** Space or Enter skips, unless a control has the key. @param {KeyboardEvent} event */
	#onKey = (event) => {
		if (![" ", "Enter"].includes(event.key) || event.target.closest?.("button, a, input, select, textarea")) return;
		event.preventDefault();
		this.skip();
	};

	/** Whether what's showing is a transmission sent to this user, not the GC's preview, and past its placard. */
	get #sent() {
		return Boolean(this.record?.id) && !this.preview && !this.waiting;
	}

	/**
	 * What's playing is over.
	 * @param {object} [options]
	 * @param {boolean} [options.shown=true] Whether all of it was shown: false when the window closes part-way.
	 */
	#done({ shown = true } = {}) {
		this.#resolve();
		// Closed at the placard, it was never looked at: it isn't seen, and it opens again for a late joiner.
		if (!this.#sent) return;
		markSeen(this.record.id);
		if (shown) sendReceipt(this.record.id, "finished");
	}

	/** Stop what's playing, without showing the rest. */
	#stop() {
		if (this.#intro) clearTimeout(this.#intro);
		this.#intro = null;
		this.reveal?.stop();
		this.reveal = null;
	}

	/** Show it all now. */
	skip() {
		const reveal = this.reveal;
		if (!reveal) return;
		if (this.#intro) {
			clearTimeout(this.#intro);
			this.#intro = null;
			this.element?.querySelector("[data-stage]")?.classList.add("spycraft-briefing--typing");
		}
		reveal.skip();
	}

	/** Play it again from the start. */
	replay() {
		this.waiting = false;
		this.animate = true;
		return this.render();
	}

	/**
	 * @param {number} speed The control bar's speed: 1, 2 or 4.
	 */
	setSpeed(speed) {
		this.speed = speed;
		this.speedFor?.();
		const label = this.element?.querySelector("[data-speed-label]");
		if (label) label.textContent = t("spycraft.briefing.speed", { speed });
	}

	/** @override */
	async _onClose(options) {
		this.#stop();
		// Closing part-way isn't reading it to the end; one that had all been shown said so when it was.
		this.#done({ shown: false });
		this.element?.removeEventListener("keydown", this.#onKey);
		await super._onClose?.(options);
	}

	/** @this {BriefingViewer} */
	static #onSkip() {
		this.skip();
	}

	/** @this {BriefingViewer} */
	static #onReplay() {
		return this.replay();
	}

	/** @this {BriefingViewer} */
	static #onSpeed() {
		this.setSpeed(nextSpeed(this.speed));
	}

	/** @this {BriefingViewer} */
	static async #onSound(_event, target) {
		const on = !soundOn();
		await setSetting(SETTINGS.briefingSound, on);
		target.setAttribute("aria-pressed", String(on));
		target.querySelector("i")?.classList.replace(on ? "fa-volume-xmark" : "fa-volume-high", on ? "fa-volume-high" : "fa-volume-xmark");
		const label = target.querySelector("span");
		if (label) label.textContent = t(on ? "spycraft.briefing.soundOn" : "spycraft.briefing.soundOff");
	}

	/** @this {BriefingViewer} */
	static #onShowNow() {
		return this.replay();
	}
}
