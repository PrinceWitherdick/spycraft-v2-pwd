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
	"spycraft-box--wide", "spycraft-box--input", "spycraft-pairs", "spycraft-pair", "spycraft-tick", "spycraft-tick--on", "spycraft-tick-label",
	"spycraft-add-row", "spycraft-warnings", "spycraft-header__img"
];

/** A token another stylesheet may set again, and why. */
const OVERRIDES = [
	{ file: "styles/agent-sheet.css", token: "--spycraft-box-height", why: "the agent's record takes 2.1rem boxes, so a total like +23 fits" },
	{ file: "styles/rolls.css", token: "--spycraft-ink", why: "chat cards aren't sheets and draw their own fixed ink" },
	{ file: "styles/rolls.css", token: "--spycraft-on-ink", why: "chat cards aren't sheets and draw their own fixed paper" }
];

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

	it("is written up in the guide: every token and every piece", () => {
		expect(existsSync(join(ROOT, GUIDE)), GUIDE).toBe(true);
		const guide = read(GUIDE);
		for (const name of tokens()) expect(guide, `${name} in the guide`).toContain(`\`${name}\``);
		for (const name of COMPONENTS) expect(guide, `${name} in the guide`).toContain(`.${name}`);
		for (const { token } of OVERRIDES) expect(guide, `the ${token} override in the guide`).toContain(token);
	});
});
