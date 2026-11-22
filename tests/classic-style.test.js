/**
 * The Classic sheets' shared look (styles/classic.css, docs/design/classic-style.md): its tokens set once, its
 * components styled in one place, no raw colours, and the guide naming all of them.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "../scripts/files.js";

const manifest = JSON.parse(readFileSync(join(ROOT, "system.json"), "utf8"));
const read = (path) => readFileSync(join(ROOT, path), "utf8");

const SHARED = "styles/classic.css";
/** The stylesheets that draw the Classic sheets. */
const CLASSIC = [SHARED, "styles/agent-sheet.css", "styles/agent-sheet-sections.css", "styles/classic-sheet.css", "styles/classic-worksheet.css"];
/** Where a raw colour may be named: only as a token's value. */
const TOKEN_FILES = ["styles/spycraft.css", SHARED];
const GUIDE = "docs/design/classic-style.md";

/** The pieces classic.css alone styles, each by its class. */
const COMPONENTS = [
	"spycraft-panel", "spycraft-panel--bare", "spycraft-panel--open", "spycraft-panel--flush", "spycraft-heading--large", "spycraft-heading--medium",
	"spycraft-heading__box", "spycraft-chip", "spycraft-chip--compact", "spycraft-box", "spycraft-box--total", "spycraft-box--temp",
	"spycraft-box--wide", "spycraft-box--input", "spycraft-pairs", "spycraft-pair", "spycraft-tick", "spycraft-tick--on", "spycraft-tick-label", "spycraft-tick-target",
	"spycraft-add-row", "spycraft-warnings", "spycraft-header__img"
];

/** A token another stylesheet may set again, and why. */
const OVERRIDES = [
	{ file: "styles/agent-sheet.css", token: "--spycraft-box-height", why: "the agent's record takes 2.1rem boxes, so a total like +23 fits" },
	{ file: "styles/rolls.css", token: "--spycraft-ink", why: "chat cards aren't sheets and draw their own fixed ink" },
	{ file: "styles/rolls.css", token: "--spycraft-on-ink", why: "chat cards aren't sheets and draw their own fixed paper" }
];

/** The stylesheets whose Classic rules take the scales. sheet-extras.css is mostly the GC Toolkit's, which isn't Classic. */
const SCALED = [...CLASSIC, "styles/sheet-extras.css"];
/** A rule written for a Classic window: each of its selectors starts in one. Rules for every window (.spycraft) aren't. */
const CLASSIC_SCOPE = /^(:is\()?\.spycraft-(classic|agent|builder|agent-classic|worksheet-sheet|npc-classic|organization-classic|vehicle-classic)(?![\w-])/;
/** The type floor (docs/plans/ui-style-audit.md, Decided): nothing a player reads under 0.75rem. */
const PLAYABLE_REM = 0.75;

/**
 * Classic declarations that keep a value off the scales, and why. Matched by file, the rule's first selector and the
 * property. Never a font size under the floor: C4 of docs/plans/ui-style-audit.md raised the last of those.
 */
const OFF_SCALE = [
	{ file: "styles/classic.css", selector: ".spycraft-classic button.spycraft-chip::after", property: "font-size", why: "the die marking a chip that rolls is an icon, not words, sized to sit over the capitals" },
	{ file: "styles/classic.css", selector: ".spycraft-classic button.spycraft-chip::after", property: "font-weight", why: "Font Awesome's solid face is its 900 weight" },
	{ file: "styles/agent-sheet.css", selector: ".spycraft-agent-classic .spycraft-record__body", property: "gap", why: "the gap beside the weapons widens with the tab, from md at 60rem to 2rem at 70rem" }
];

/** A list split at its top-level separators, leaving those inside brackets: selectors at commas, values at spaces. */
function splitTop(text, separator) {
	const parts = [];
	let depth = 0;
	let part = "";
	for (const char of text) {
		if (char === "(") depth++;
		if (char === ")") depth--;
		if (depth === 0 && separator.test(char)) {
			parts.push(part);
			part = "";
		} else part += char;
	}
	parts.push(part);
	return parts.map((piece) => piece.replace(/\s+/g, " ").trim()).filter(Boolean);
}

/** The Classic rules of a stylesheet: those whose every selector starts in a Classic window. */
function classicRules(path) {
	const found = [];
	const text = read(path).replace(/\/\*[\s\S]*?\*\//g, "");
	const pattern = /([^{}]+)\{([^{}]*)\}/g;
	for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
		const head = match[1].trim();
		if (head.startsWith("@")) continue;
		const selectors = splitTop(head, /,/);
		if (!selectors.length || !selectors.every((selector) => CLASSIC_SCOPE.test(selector))) continue;
		const declarations = match[2].split(";").map((line) => line.trim()).filter((line) => line.includes(":")).map((line) => {
			const colon = line.indexOf(":");
			return { property: line.slice(0, colon).trim(), value: line.slice(colon + 1).trim() };
		});
		found.push({ selectors, declarations });
	}
	return found;
}

const STEP = "var\\(--spycraft-font-(?:2xs|xs|sm|md|base|lg|xl|2xl)\\)";
const FONT_STEP = new RegExp(`^${STEP}$`);
/** A size that follows its context but never drops under a step: max(step, …), or clamp(step, …, step). */
const FLOORED = new RegExp(`^(max\\(${STEP}, [^,]+\\)|clamp\\(${STEP}, [^,]+, ${STEP}\\))$`);
const BOOK_SIZE = /^calc\(([\d.]+) \* var\(--spycraft-book-pt\)\)$/;
/** Whether a Classic declaration of a scaled property is on its scale. */
function onScale(property, value, selectors) {
	if (property === "font-size") {
		if (value === "inherit" || FONT_STEP.test(value) || FLOORED.test(value)) return true;
		// A book size is words a player reads, so it holds to xs, not the furniture's 2xs.
		const book = value.match(BOOK_SIZE);
		return Boolean(book) && (Number(book[1]) * 2.1) / 18 / 0.67 >= PLAYABLE_REM;
	}
	if (property === "font-weight") return /^(normal|inherit|var\(--spycraft-weight-(bold|heavy)\))$/.test(value);
	if (/^(gap|row-gap|column-gap)$/.test(property)) {
		return splitTop(value, /\s/).every((part) => /^(0|[1-4]px|var\(--spycraft-space-(xs|sm|md|lg|xl|2xl)\)|var\(--spycraft-panel-gap(, [\d.]+rem)?\))$/.test(part));
	}
	if (/radius$/.test(property)) return splitTop(value, /\s/).every((part) => /^(0|var\(--spycraft-(radius|chip-radius)\))$/.test(part));
	// Text fades by colour. Opacity fades a whole control, on hover or disabled, or undoes core's.
	if (property === "opacity") return ["0", "1"].includes(value) || selectors.every((selector) => /:(hover|disabled)/.test(selector));
	return true;
}

/** Every rule in a stylesheet, comments stripped, @-rules' own rules included: { selectors, declarations }. */
function rules(css) {
	const found = [];
	const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
	const pattern = /([^{}]+)\{([^{}]*)\}/g;
	for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
		const head = match[1].trim();
		if (head.startsWith("@")) continue;
		const selectors = head.replace(/^@[^{]*\{/, "").split(",").map((selector) => selector.replace(/\s+/g, " ").trim()).filter(Boolean);
		const declarations = match[2].split(";").map((line) => line.trim()).filter(Boolean).map((line) => {
			const colon = line.indexOf(":");
			return { property: line.slice(0, colon).trim(), value: line.slice(colon + 1).trim() };
		});
		found.push({ selectors, declarations });
	}
	return found;
}

/** The custom properties classic.css sets in its token rules: those whose every declaration is a custom property. */
function tokens() {
	const names = new Set();
	for (const rule of rules(read(SHARED))) {
		if (rule.declarations.length && rule.declarations.every(({ property }) => property.startsWith("--"))) {
			for (const { property } of rule.declarations) names.add(property);
		}
	}
	return names;
}

/** Every rule in a stylesheet with the @-rules it sits in, outermost first: { selectors, declarations, within }. */
function rulesWithin(css) {
	const found = [];
	const stack = [];
	let head = "";
	for (const char of css.replace(/\/\*[\s\S]*?\*\//g, "")) {
		if (char === "{") {
			stack.push(head.replace(/\s+/g, " ").trim());
			head = "";
		} else if (char === "}") {
			const selector = stack.pop();
			if (selector !== undefined && !selector.startsWith("@")) {
				const declarations = head.split(";").map((line) => line.trim()).filter((line) => line.includes(":")).map((line) => {
					const colon = line.indexOf(":");
					return { property: line.slice(0, colon).trim(), value: line.slice(colon + 1).trim() };
				});
				found.push({ selectors: splitTop(selector, /,/), declarations, within: stack.filter((entry) => entry.startsWith("@")) });
			}
			head = "";
		} else head += char;
	}
	return found;
}

/** What may ease under reduced motion: a colour's fade moves nothing (docs/design/classic-style.md, Motion). */
const STILL = /^(color|background|background-color|border-color|outline-color|opacity|--spycraft-scroll-thumb)$/;
const NO_PREFERENCE = /^@media \(prefers-reduced-motion: no-preference\)$/;
/** The properties a transition eases, from its shorthand or transition-property; "all" when it names none. */
const eased = ({ property, value }) => property === "transition-property"
	? splitTop(value, /,/)
	: splitTop(value, /,/).map((part) => splitTop(part, /\s/).find((word) => !/^(\d|ease|linear|step|cubic|allow-discrete|normal)/.test(word)) ?? "all");

const NAMED = /\b(white|black|red|green|blue|gray|grey|silver|orange|yellow|purple|brown|pink)\b/;
/** A value's colours, leaving out a var()'s fallback, which only shows where the theme's variable is missing. */
const rawColours = (value) => {
	const bare = value.replace(/var\(--[\w-]+\s*,[^()]*(\([^()]*\))?[^()]*\)/g, "");
	return bare.match(/#[0-9a-f]{3,8}\b|\b(rgb|rgba|hsl|hsla)\(/i) || bare.match(NAMED);
};

describe("the Classic sheets' shared look", () => {
	it("loads classic.css straight after the shared variables, and gives every Classic window its class", () => {
		expect(manifest.styles.slice(0, 2)).toEqual(["styles/spycraft.css", SHARED]);
		for (const path of ["module/sheets/ClassicAgentSheet.js", "module/sheets/ClassicNpcSheet.js", "module/sheets/ClassicOrganizationSheet.js",
			"module/sheets/ClassicVehicleSheet.js", "module/apps/GearPicksApp.js"]) {
			expect(read(path), path).toMatch(/classes: \[[^\]]*"spycraft-classic"/);
		}
	});

	it("names no raw colour outside a token", () => {
		const found = [];
		for (const path of CLASSIC) {
			for (const { selectors, declarations } of rules(read(path))) {
				for (const { property, value } of declarations) {
					if (property.startsWith("--") && TOKEN_FILES.includes(path)) continue;
					// A mask is only ever opaque or clear, so its black is no colour.
					if (property.startsWith("mask")) continue;
					const colour = rawColours(value);
					if (colour) found.push(`${path}: ${selectors[0]} { ${property}: ${value} }`);
				}
			}
		}
		expect(found).toEqual([]);
	});

	it("sets each token once, in classic.css, but for the overrides with a reason", () => {
		const names = tokens();
		expect(names.size, "classic.css has its tokens").toBeGreaterThan(8);
		const found = [];
		for (const path of manifest.styles.filter((style) => style !== SHARED)) {
			for (const { selectors, declarations } of rules(read(path))) {
				for (const { property } of declarations) {
					if (!names.has(property)) continue;
					if (OVERRIDES.some((override) => override.file === path && override.token === property)) continue;
					found.push(`${path}: ${selectors[0]} sets ${property}`);
				}
			}
		}
		expect(found).toEqual([]);
	});

	it("styles each shared piece only in classic.css: no other stylesheet draws it from scratch", () => {
		// .spycraft alone scopes the plain, Modern pieces (spycraft.css), not these.
		const scopes = "\\.spycraft(-agent|-builder|-classic|-agent-classic|-worksheet-sheet|-npc-classic|-organization-classic|-vehicle-classic)";
		const bare = new RegExp(`^${scopes}( (span|button|input|a|label|h3))? (\\.(${COMPONENTS.join("|")})|\\.spycraft-panel > \\.spycraft-heading)(:(hover|focus-visible|checked))?$`);
		const found = [];
		for (const path of manifest.styles.filter((style) => style !== SHARED)) {
			for (const { selectors } of rules(read(path))) {
				for (const selector of selectors) if (bare.test(selector)) found.push(`${path}: ${selector}`);
			}
		}
		expect(found).toEqual([]);
	});

	it("keeps none of the worksheets' old copies of the pieces", () => {
		const old = /spycraft-worksheet__(chip|pairs?|rating|tick|tickbox|add|box(?![-\w]))\b|spycraft-worksheet__box--/;
		const paths = [...manifest.styles, "templates/actor/npc/classic/record.hbs", "templates/actor/organization/classic/worksheet.hbs",
			"templates/actor/organization/classic/rating.hbs", "templates/actor/vehicle/classic/record.hbs", "tests/foundry/helpers.js"];
		for (const path of paths) expect(read(path), path).not.toMatch(old);
	});

	it("sets its type, spacing, radii, weights and muted words from the scales, but for the exceptions with a reason", () => {
		const found = [];
		const used = new Set();
		for (const path of SCALED) {
			for (const { selectors, declarations } of classicRules(path)) {
				for (const { property, value } of declarations) {
					if (property.startsWith("--") || onScale(property, value, selectors)) continue;
					const exception = OFF_SCALE.find((entry) => entry.file === path && entry.selector === selectors[0] && entry.property === property);
					if (exception) used.add(exception);
					else found.push(`${path}: ${selectors[0]} { ${property}: ${value} }`);
				}
			}
		}
		expect(found).toEqual([]);
		expect(OFF_SCALE.filter((entry) => !used.has(entry)), "exceptions that no longer apply").toEqual([]);
	});

	it("slides and turns nothing for someone who asked for less motion", () => {
		const found = [];
		let gated = 0;
		for (const path of SCALED) {
			for (const { selectors, declarations, within } of rulesWithin(read(path))) {
				const still = within.some((rule) => NO_PREFERENCE.test(rule));
				for (const declaration of declarations) {
					if (/^animation(-name)?$/.test(declaration.property) && declaration.value !== "none" && !still) found.push(`${path}: ${selectors[0]} { ${declaration.property}: ${declaration.value} }`);
					if (!/^transition(-property)?$/.test(declaration.property)) continue;
					const moving = eased(declaration).filter((property) => !STILL.test(property) && property !== "none");
					if (moving.length && still) gated++;
					else if (moving.length) found.push(`${path}: ${selectors[0]} eases ${moving.join(", ")}`);
				}
			}
		}
		expect(found).toEqual([]);
		// A pass means something: the arrows' turns and the edit switch's slide were found, under the gate.
		expect(gated, "transitions under prefers-reduced-motion: no-preference").toBeGreaterThanOrEqual(3);
	});

	it("gives each Classic window a minimum size, no wider than it opens", () => {
		// C5 of docs/plans/ui-style-audit.md. Core and the rail's clamp read a window's minimum from its CSS; the layout
		// batch draws each window at it ("the Classic windows at their minimum widths").
		const windows = [
			{ js: "module/sheets/AgentSheet.js", css: "styles/agent-sheet.css", selector: ".spycraft-agent-classic.application" },
			{ js: "module/apps/GearPicksApp.js", css: "styles/agent-sheet.css", selector: ".spycraft-agent-classic.spycraft-gear-picks-window.application" },
			{ js: "module/sheets/ClassicNpcSheet.js", css: "styles/classic-worksheet.css", selector: ".spycraft-npc-classic.application" },
			{ js: "module/sheets/ClassicOrganizationSheet.js", css: "styles/classic-worksheet.css", selector: ".spycraft-organization-classic.application" },
			{ js: "module/sheets/ClassicVehicleSheet.js", css: "styles/classic-worksheet.css", selector: ".spycraft-vehicle-classic.application" }
		];
		for (const { js, css, selector } of windows) {
			const opening = Number(read(js).match(/position: \{ width: (\d+)/)?.[1]);
			const rule = rules(read(css)).find(({ selectors }) => selectors.length === 1 && selectors[0] === selector);
			const value = (property) => rule?.declarations.find((entry) => entry.property === property)?.value ?? "";
			const width = Number(value("min-width").match(/^(\d+)px$/)?.[1]);
			expect(opening, `${js} opens at a width`).toBeGreaterThan(0);
			expect(width, `${selector} sets a min-width in px`).toBeGreaterThan(0);
			expect(width, `${selector}: its min-width is no wider than it opens`).toBeLessThanOrEqual(opening);
			expect(value("min-height"), `${selector} sets a min-height`).toMatch(/^\d+px$/);
		}
	});

	it("starts the type scale at the floor", () => {
		const css = read(SHARED);
		expect(css).toMatch(/--spycraft-font-2xs: 0\.6875rem;/);
		expect(css).toMatch(/--spycraft-font-xs: 0\.75rem;/);
	});

	it("is written up in the guide: every token and every piece", () => {
		expect(existsSync(join(ROOT, GUIDE)), GUIDE).toBe(true);
		const guide = read(GUIDE);
		for (const name of tokens()) expect(guide, `${name} in the guide`).toContain(`\`${name}\``);
		for (const name of COMPONENTS) expect(guide, `${name} in the guide`).toContain(`.${name}`);
		for (const { token } of OVERRIDES) expect(guide, `the ${token} override in the guide`).toContain(token);
	});
});
