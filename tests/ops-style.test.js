/**
 * The ops look (styles/ops.css, docs/design/ops-style.md): its colours named once, as tokens; nothing moving for
 * someone who asked it not to; each ops window carrying its classes; and the guide naming every token and piece.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "../scripts/files.js";

const manifest = JSON.parse(readFileSync(join(ROOT, "system.json"), "utf8"));
const read = (path) => readFileSync(join(ROOT, path), "utf8");

const SHARED = "styles/ops.css";
/** The stylesheets that draw ops surfaces. */
const OPS = [SHARED, "styles/intel-phase.css", "styles/intel-files.css", "styles/locator.css", "styles/agent-file.css", "styles/npc-file.css"].filter((path) => existsSync(join(ROOT, path)));
const GUIDE = "docs/design/ops-style.md";

/** The shared pieces ops.css styles, each by its class. */
const PIECES = [
	"spycraft-ops__panel", "spycraft-ops__panel--navy", "spycraft-ops__panel--lit", "spycraft-ops__head", "spycraft-ops__ident", "spycraft-ops__title",
	"spycraft-ops__chip", "spycraft-ops__chip--good",
	"spycraft-ops__chip--bad", "spycraft-ops__chip--amber", "spycraft-ops__chip--muted", "spycraft-ops__button", "spycraft-ops__button--primary",
	"spycraft-ops__button--danger", "spycraft-ops__row", "spycraft-ops__rows", "spycraft-ops__grow", "spycraft-ops__fact", "spycraft-ops__fact-name",
	"spycraft-ops__leader", "spycraft-ops__fact-value", "spycraft-ops__led-icon", "spycraft-ops__readout", "spycraft-ops__stamp",
	"spycraft-ops__countdown", "spycraft-ops__countdown--urgent", "spycraft-ops__countdown--over",
	"spycraft-ops__meter", "spycraft-ops__meter-head", "spycraft-ops__meter-label", "spycraft-ops__meter-value", "spycraft-ops__meter-bar",
	"spycraft-ops__meter--green", "spycraft-ops__meter--amber", "spycraft-ops__meter--alert", "spycraft-ops__meter--thin", "spycraft-ops__meter--quiet",
	"spycraft-ops__tile", "spycraft-ops__tile-label", "spycraft-ops__tile-value", "spycraft-ops__tile-sub",
	"spycraft-ops--paper"
];

/** The agent file's own pieces (styles/agent-file.css), each named in the guide's "On a sheet". */
const SHEET_PIECES = [
	"spycraft-file-card", "spycraft-file-rail", "spycraft-file-head", "spycraft-dice-tray", "spycraft-list", "spycraft-list__head",
	"spycraft-list__row", "spycraft-list__name", "spycraft-list__cell", "spycraft-list__more", "spycraft-list-tools", "spycraft-file-attrs",
	"spycraft-weapon-card", "spycraft-file-actions", "spycraft-armor-line", "spycraft-file-more",
	"spycraft-file-fold", "spycraft-file-gear-row", "spycraft-file-table",
	// Design A's ledger pieces (PLAN.md, Phase 1).
	"spycraft-file-roll", "spycraft-file-button", "spycraft-file-switch", "spycraft-file-uses", "spycraft-file-seg", "spycraft-file-band",
	"spycraft-file-fact", "spycraft-file-cols", "spycraft-file-note", "spycraft-file-warnings"
];

/** The NPC file's own pieces (styles/npc-file.css, M203–M207), each named in the guide's "On a sheet". */
const NPC_PIECES = ["spycraft-npc-file__about", "spycraft-npc-file__toggles", "spycraft-npc-file__pick", "spycraft-npc-file__notes"];

/** The windows and dialogs in the look: each carries the class and core's dark theme. */
const SURFACES = ["module/apps/IntelPhaseApp.js", "module/actions/briefing.js", "module/apps/LocatorViewer.js", "module/apps/LocationEditor.js"];

/** The pages in the look inside another window: each carries the classes on its own element. */
const PAGES = ["templates/actor/gm-toolkit/intel.hbs"];

/** A selector list's selectors: split at its commas, but not those inside :is() or :where(). */
function topLevel(list) {
	const parts = [];
	let depth = 0;
	let part = "";
	for (const char of list) {
		if (char === "(") depth++;
		if (char === ")") depth--;
		if (char === "," && depth === 0) {
			parts.push(part);
			part = "";
		} else part += char;
	}
	parts.push(part);
	return parts;
}

/** Every rule in a stylesheet, comments stripped: { selectors, declarations }. */
function rules(css) {
	const found = [];
	const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
	const pattern = /([^{}]+)\{([^{}]*)\}/g;
	for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
		const head = match[1].trim();
		if (head.startsWith("@") || /^(\d+%|from|to)(\s*,\s*(\d+%|from|to))*$/.test(head)) continue;
		const selectors = topLevel(head).map((selector) => selector.replace(/\s+/g, " ").trim()).filter(Boolean);
		const declarations = match[2].split(";").map((line) => line.trim()).filter(Boolean).map((line) => {
			const colon = line.indexOf(":");
			return { property: line.slice(0, colon).trim(), value: line.slice(colon + 1).trim() };
		});
		found.push({ selectors, declarations });
	}
	return found;
}

/** The custom properties ops.css sets. */
function tokens() {
	const names = new Set();
	for (const rule of rules(read(SHARED))) for (const { property } of rule.declarations) if (property.startsWith("--spycraft-ops-")) names.add(property);
	return names;
}

const NAMED = /\b(white|black|red|green|blue|gray|grey|silver|orange|yellow|purple|brown|pink)\b/;
/** A value's raw colours, leaving out a var()'s fallback. */
const rawColours = (value) => {
	const bare = value.replace(/var\(--[\w-]+\s*,[^()]*(\([^()]*\))?[^()]*\)/g, "");
	return bare.match(/#[0-9a-f]{3,8}\b|\b(rgb|rgba|hsl|hsla)\(/i) || bare.match(NAMED);
};

describe("the ops look", () => {
	it("loads ops.css straight after the Classic tokens, and gives every ops surface its classes", () => {
		expect(manifest.styles.slice(0, 3)).toEqual(["styles/spycraft.css", "styles/classic.css", SHARED]);
		for (const path of OPS) expect(manifest.styles, path).toContain(path);
		for (const path of SURFACES) {
			expect(read(path), path).toMatch(/classes: \[[^\]]*"spycraft-ops", "themed", "theme-dark"/);
		}
		for (const path of PAGES) expect(read(path), path).toMatch(/class="[^"]*spycraft-ops spycraft-ops--surface themed theme-dark/);
	});

	it("names a raw colour only as a token's value, in ops.css", () => {
		const offenders = [];
		for (const path of OPS) {
			for (const { selectors, declarations } of rules(read(path))) {
				for (const { property, value } of declarations) {
					if (path === SHARED && property.startsWith("--spycraft-ops-")) continue;
					if (rawColours(value)) offenders.push(`${path}: ${selectors[0]} { ${property}: ${value} }`);
				}
			}
		}
		expect(offenders).toEqual([]);
	});

	it("sets no Classic token", () => {
		const classic = new Set();
		for (const rule of rules(read("styles/classic.css"))) {
			if (rule.declarations.length && rule.declarations.every(({ property }) => property.startsWith("--"))) {
				for (const { property } of rule.declarations) classic.add(property);
			}
		}
		const offenders = [];
		for (const path of OPS) {
			for (const { selectors, declarations } of rules(read(path))) {
				for (const { property } of declarations) if (classic.has(property)) offenders.push(`${path}: ${selectors[0]} sets ${property}`);
			}
		}
		expect(offenders).toEqual([]);
	});

	it("moves nothing unless the surface is marked for full motion", () => {
		const offenders = [];
		for (const path of OPS) {
			for (const { selectors, declarations } of rules(read(path))) {
				if (!declarations.some(({ property }) => property === "animation" || property === "animation-name")) continue;
				for (const selector of selectors) if (!selector.includes('[data-ops-motion="full"]')) offenders.push(`${path}: ${selector}`);
			}
		}
		expect(offenders).toEqual([]);
	});

	it("gives the paper file a value for every colour token the terminal has", () => {
		const blocks = rules(read(SHARED));
		const terminal = blocks.find(({ selectors }) => selectors.length === 1 && selectors[0] === ".spycraft-ops");
		const paper = blocks.find(({ selectors }) => selectors.length === 1 && selectors[0] === ".spycraft-ops.spycraft-ops--paper");
		const colours = terminal.declarations.filter(({ property, value }) => property.startsWith("--spycraft-ops-") && rawColours(value)).map(({ property }) => property);
		const set = new Set(paper.declarations.map(({ property }) => property));
		const manila = /manila|stamp/;
		expect(colours.filter((token) => !manila.test(token) && !set.has(token))).toEqual([]);
	});

	it("styles each shared piece in ops.css", () => {
		const css = read(SHARED);
		for (const piece of PIECES) expect(css, piece).toMatch(new RegExp(`\\.${piece}(?![\\w-])`));
	});

	it("draws the globe in the look's tokens, and names no colour of its own", () => {
		const renderer = read("module/apps/globe/renderer.js");
		const named = tokens();
		const used = [...renderer.matchAll(/"(--spycraft-ops-[\w-]+)"/g)].map((match) => match[1]);
		expect(used.length).toBeGreaterThan(5);
		for (const token of used) expect(named, token).toContain(token);
		expect(renderer.match(/#[0-9a-f]{3,8}\b|\b(rgb|rgba|hsl|hsla)\(/i)).toBeNull();
	});

	it("is described by its guide, token by token and piece by piece", () => {
		expect(existsSync(join(ROOT, GUIDE)), GUIDE).toBe(true);
		const guide = read(GUIDE);
		for (const token of tokens()) expect(guide, token).toContain(`\`${token}\``);
		for (const piece of PIECES) expect(guide, piece).toContain(`\`${piece}\``);
	});

	it("styles the agent file's pieces in its own stylesheet, scoped to the file sheets, and names each in the guide", () => {
		const css = read("styles/agent-file.css");
		const guide = read(GUIDE);
		for (const piece of SHEET_PIECES) {
			expect(css, piece).toMatch(new RegExp(`\\.${piece}(?![\\w-])`));
			expect(guide, piece).toContain(`\`${piece}\``);
		}
		for (const { selectors } of rules(css)) {
			for (const selector of selectors) expect(selector, selector).toMatch(/^\.spycraft-file-sheet(?![\w-])/);
		}
	});

	it("styles the NPC file's own pieces in its own stylesheet, scoped to the NPC file, and names each in the guide", () => {
		const css = read("styles/npc-file.css");
		const guide = read(GUIDE);
		for (const piece of NPC_PIECES) {
			expect(css, piece).toMatch(new RegExp(`\\.${piece}(?![\\w-])`));
			expect(guide, piece).toContain(`\`${piece}\``);
		}
		for (const { selectors } of rules(css)) {
			for (const selector of selectors) expect(selector, selector).toMatch(/^\.spycraft-npc-modern(?![\w-])/);
		}
	});
});
