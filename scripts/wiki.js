/**
 * `npm run wiki`: check the wiki and build it into dist/wiki/.
 *
 *   npm run wiki                          check, then write dist/wiki/github and dist/wiki/site
 *   npm run wiki -- --publish             the same, then mirror dist/wiki/github into the GitHub wiki
 *   npm run wiki -- --publish --dry-run   stage the mirror and print the diff, no commit
 *
 * The wiki is the hand-written pages in wiki/ plus a page for every page of the Guides compendium
 * (packs/src/journal), so the wiki and the guides inside Foundry say the same thing. Edit a guide
 * in its journal source, not in dist/. _Sidebar.md's `<!-- GUIDES -->` line becomes the guides'
 * links. The layout matches ../mythic-bastionland-pwd's wiki.
 *
 * dist/wiki/github is the GitHub wiki's own layout: bare page-name links and HTML in Markdown.
 * dist/wiki/site is the same pages as static HTML, to open from disk while the repo is private.
 *
 * The GitHub wiki is its own git repository (<repo>.wiki.git). It exists only once the repo is
 * public (or on a plan with private wikis) and a first page has been saved in the web UI.
 * dist/wiki/github is the source of truth there: pages removed here are removed there.
 *
 * Screenshots: wiki/shots.json says which picture goes on which page, under which heading, and
 * `npm run wiki:shots` (scripts/wiki-shots.js) takes them into wiki/images/, in Foundry's light
 * scheme (Alex's choice, 2026-12-11: light pictures whichever scheme the reader's browser prefers). A picture not taken
 * yet is left out. wiki/images/ is gitignored, as in the sibling wikis: the pictures are binary
 * churn that the script can always make again, and they reach only this machine and the wiki repo.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { marked } from "marked";
import { SYSTEM_ID } from "../module/system-id.js";
import { ROOT, readPack } from "./files.js";
import { escapeRegExp } from "./parse/text.js";

export const WIKI = join(ROOT, "wiki");
export const OUT = join(ROOT, "dist", "wiki");
const MANIFEST = JSON.parse(readFileSync(join(ROOT, "system.json"), "utf8"));
const REMOTE = `${MANIFEST.url}.wiki.git`;
const CLONE = process.env.SPYCRAFT_WIKI_CLONE ?? `Z:/tmp/${SYSTEM_ID}.wiki`;
/** Pages the sidebar needn't link to: GitHub shows them on every page. */
const SPECIAL = new Set(["Home", "_Sidebar", "_Footer"]);
const GUIDES_MARKER = "<!-- GUIDES -->";

/**
 * A wiki page name: ASCII words joined by hyphens, apostrophes dropped.
 * @param {string} text e.g. "Player's Guide"
 * @returns {string} e.g. "Players-Guide"
 */
export function slug(text) {
	return text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
		.replace(/['\u2019]/g, "")
		.replace(/[^A-Za-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}

/**
 * The Guides compendium's journals and their pages, in the compendium's order.
 * @returns {{guide: string, slug: string, pages: {name: string, slug: string, html: string}[]}[]}
 */
export function guidePages() {
	const bySort = (a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name);
	return [...readPack("journal").values()].sort(bySort).map((doc) => ({
		guide: doc.name,
		slug: slug(doc.name),
		pages: doc.pages.filter((page) => page.type === "text").sort(bySort).map((page) => ({
			name: page.name,
			slug: `${slug(doc.name)}-${slug(page.name)}`,
			html: page.text.content
		}))
	}));
}

/**
 * The sidebar's links to each guide and its pages.
 * @param {ReturnType<typeof guidePages>} guides
 * @returns {string}
 */
function guidesSidebar(guides) {
	return guides.map(({ guide, slug, pages }) => [`**[${guide}](${slug})**`,
		...pages.map((page) => `- [${page.name}](${page.slug})`)].join("\n")).join("\n\n");
}

/**
 * Where each screenshot goes: wiki/shots.json, which `npm run wiki:shots` takes the pictures for.
 * @returns {{image: string, page: string, after?: string, alt: string}[]} `after` is the heading
 *   whose section the picture ends; without it, the picture ends the page's opening.
 */
export function readShots() {
	return JSON.parse(readFileSync(join(WIKI, "shots.json"), "utf8"));
}


/**
 * Where a picture goes in a page: the end of the section `after` heads, or before the first
 * section. A hand-written page's sections are `## ` lines; a guide page's are `<h2>` tags.
 * @returns {number} -1 when the page has no such heading.
 */
function sectionEnd(text, written, after) {
	const next = written ? /\n## / : /<h2>/;
	let from = 0;
	if (after) {
		const heading = written ? new RegExp(`^## ${escapeRegExp(after)}[ \\t]*$`, "m") : new RegExp(`<h2>${escapeRegExp(after)}</h2>`);
		const match = heading.exec(text);
		if (!match) return -1;
		from = match.index + match[0].length;
	}
	const end = text.slice(from).search(next);
	return end === -1 ? text.length : from + end;
}

/**
 * Foundry's colour schemes the screenshots are taken in: light alone, shown to every reader. Listing
 * "dark" as well would take each picture in both and show the dark one to a reader whose browser prefers dark.
 */
export const SCHEMES = ["light"];

/**
 * A screenshot's file in wiki/images.
 * @param {string} image Its name in shots.json.
 * @param {"light"|"dark"} scheme
 */
export const imageFile = (image, scheme) => `${image}.${scheme}.webp`;

/**
 * A page with a picture placed in it, in whichever schemes it was taken: a <picture> that shows
 * the dark one to a reader whose browser prefers dark (the HTML site and GitHub both honour it).
 * It's HTML in a hand-written page too, since Markdown's images can't switch.
 * @param {{name: string, text: string, written: boolean}} page
 * @param {{image: string, after?: string, alt: string}} shot
 * @param {string[]} [schemes] The schemes it was taken in.
 */
export function placeImage(page, { image, after, alt }, schemes = SCHEMES) {
	const at = sectionEnd(page.text, page.written, after);
	if (at === -1 || !schemes.length) return page;
	const [first] = schemes;
	const img = `<img src="images/${imageFile(image, first)}" alt="${escapeHtml(alt)}">`;
	const dark = first !== "dark" && schemes.includes("dark")
		? `<source media="(prefers-color-scheme: dark)" srcset="images/${imageFile(image, "dark")}">` : "";
	const picture = `<p><picture>${dark}${img}</picture></p>`;
	const before = page.text.slice(0, at).trimEnd();
	const rest = page.text.slice(at).trimStart();
	// In a guide page's HTML block a blank line would end the block early.
	const gap = page.written ? "\n\n" : "\n";
	return { ...page, text: `${before}${gap}${picture}${rest ? `${gap}${rest}` : "\n"}` };
}

/**
 * What's wrong with wiki/shots.json: pictures for pages or headings that don't exist, and names used twice.
 * @param {ReturnType<typeof wikiPages>} pages
 * @param {ReturnType<typeof readShots>} shots
 * @returns {string[]}
 */
export function checkShots(pages, shots) {
	const problems = [];
	const byName = new Map(pages.map((page) => [page.name, page]));
	const seen = new Set();
	for (const { image, page, after, alt } of shots) {
		if (!/^[a-z0-9-]+$/.test(image ?? "")) problems.push(`shots.json: ${image} isn't a lower-case hyphenated name`);
		if (seen.has(image)) problems.push(`shots.json: ${image} is listed twice`);
		seen.add(image);
		if (!alt?.trim()) problems.push(`shots.json: ${image} has no alt text`);
		if (alt?.includes("—")) problems.push(`shots.json: ${image}'s alt text has an em dash`);
		const target = byName.get(page);
		if (!target) problems.push(`shots.json: ${image} is for a page that does not exist: ${page}`);
		else if (sectionEnd(target.text, target.written, after) === -1) problems.push(`shots.json: ${image}: ${page} has no heading "${after}"`);
	}
	return problems;
}

/**
 * Every page of the wiki in the GitHub wiki's layout, with the screenshots that have been taken.
 * @param {string[]} [images] The pictures in wiki/images.
 * @returns {{name: string, text: string, written: boolean}[]} `written` marks a page from wiki/.
 */
export function wikiPages(images = listImages()) {
	const taken = new Set(images);
	const schemesOf = (shot) => SCHEMES.filter((scheme) => taken.has(`images/${imageFile(shot.image, scheme)}`));
	const shots = readShots();
	return pagesWithoutImages().map((page) => shots.filter((shot) => shot.page === page.name)
		.reduce((placed, shot) => placeImage(placed, shot, schemesOf(shot)), page));
}

/** Every page of the wiki, before any screenshots are placed. */
export function pagesWithoutImages() {
	const guides = guidePages();
	const written = readdirSync(WIKI).filter((file) => file.endsWith(".md")).sort().map((file) => ({
		name: file.slice(0, -3),
		text: readFileSync(join(WIKI, file), "utf8").replace(/\r\n/g, "\n"),
		written: true
	}));
	for (const page of written) {
		if (page.name === "_Sidebar") page.text = page.text.replace(GUIDES_MARKER, guidesSidebar(guides));
	}
	const generated = guides.flatMap(({ guide, slug, pages }) => [
		{
			name: slug,
			text: [`# ${guide}`, `The ${guide} is also in the system's **Guides** compendium, inside Foundry.`,
				pages.map((page, i) => `${i + 1}. [${page.name}](${page.slug})`).join("\n")].join("\n\n")
		},
		...pages.map((page) => ({
			name: page.slug,
			// Raw HTML in Markdown: one HTML block, so no blank lines inside it.
			text: [`# ${page.name}`, `*From the [${guide}](${slug}).*`, page.html.replace(/\n\s*\n/g, "\n")].join("\n\n")
		}))
	]);
	const changelog = readFileSync(join(ROOT, "CHANGELOG.md"), "utf8").replace(/\r\n/g, "\n");
	generated.push({ name: "Changelog", text: `# Changelog\n\n${changelog.slice(changelog.indexOf("\n## ") + 1)}` });
	return [...written, ...generated.map((page) => ({ ...page, written: false }))];
}

/** Every image in wiki/images, as a link target. */
export function listImages() {
	const dir = join(WIKI, "images");
	if (!existsSync(dir)) return [];
	return readdirSync(dir).filter((file) => !file.startsWith(".")).map((file) => `images/${file}`).sort();
}

/** A page's prose, with fenced and inline code stripped out. */
function prose(text) {
	return text.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
}

/** Every Markdown or HTML link target on a page. */
function linkTargets(text) {
	const out = [];
	for (const m of prose(text).matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) out.push(m[1]);
	for (const m of prose(text).matchAll(/<(?:img|a|source)\b[^>]*\b(?:src|href|srcset)="([^"]+)"/gi)) out.push(m[1]);
	return out;
}

/**
 * What's wrong with the wiki: links to nowhere, pages the sidebar misses, unused images and
 * house style (no em dashes in the hand-written pages, GC rather than GM everywhere).
 * @param {ReturnType<typeof wikiPages>} pages
 * @param {string[]} [images]
 * @returns {string[]} Empty when the wiki is fine.
 */
export function checkWiki(pages, images = listImages()) {
	const problems = [];
	const names = new Set();
	for (const { name } of pages) {
		if (names.has(name)) problems.push(`two pages are named ${name}`);
		names.add(name);
	}
	const imageSet = new Set(images);
	const usedImages = new Set();

	for (const { name, text, written } of pages) {
		const lines = text.split("\n");
		if (written) {
			lines.forEach((line, i) => {
				if (line.includes("\u2014")) problems.push(`${name}.md:${i + 1}: em dash`);
				if (/\s\u2013\s/.test(line)) problems.push(`${name}.md:${i + 1}: en dash used as a dash`);
			});
		}
		// The book says Game Control; readers never see "GM". Link targets and code may still say it.
		prose(text).replace(/\]\([^)]*\)/g, "](").split("\n").forEach((line, i) => {
			if (/\bGMs?\b/.test(line)) problems.push(`${name}.md:${i + 1}: says GM, not GC`);
		});
		for (const target of linkTargets(text)) {
			if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#")) continue;
			const bare = decodeURIComponent(target.split("#")[0]);
			if (bare.startsWith("images/")) {
				usedImages.add(bare);
				if (!imageSet.has(bare)) problems.push(`${name}.md: missing image ${bare}`);
			} else if (!names.has(bare)) {
				problems.push(`${name}.md: link to a page that does not exist: ${target}`);
			}
		}
	}
	for (const image of images) if (!usedImages.has(image)) problems.push(`unreferenced image ${image}`);

	if (!names.has("Home")) problems.push("no Home.md");
	const sidebar = pages.find((page) => page.name === "_Sidebar");
	if (sidebar) {
		if (sidebar.text.includes(GUIDES_MARKER)) problems.push(`_Sidebar.md: ${GUIDES_MARKER} was not filled in`);
		const linked = new Set(linkTargets(sidebar.text).map((target) => decodeURIComponent(target.split("#")[0])));
		for (const name of names) {
			if (!SPECIAL.has(name) && !linked.has(name)) problems.push(`${name} is not linked from _Sidebar.md`);
		}
	} else {
		problems.push("no _Sidebar.md");
	}
	return problems;
}

/**
 * Write the pages in the GitHub wiki's own layout.
 * @param {ReturnType<typeof wikiPages>} pages
 * @param {string} outDir
 */
export function writeGithub(pages, outDir) {
	rmSync(outDir, { recursive: true, force: true });
	mkdirSync(outDir, { recursive: true });
	for (const { name, text } of pages) writeFileSync(join(outDir, `${name}.md`), text);
	copyImages(outDir);
}

function copyImages(outDir) {
	const images = join(WIKI, "images");
	if (existsSync(images)) cpSync(images, join(outDir, "images"), { recursive: true });
}

const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * A heading's anchor, as GitHub makes it.
 * @param {string} html The heading's contents.
 * @returns {string}
 */
export function anchor(html) {
	return html.replace(/<[^>]+>/g, "").replace(/&[a-z]+;|&#\d+;/g, "").toLowerCase().trim()
		.replace(/[^a-z0-9 -]/g, "").replace(/ /g, "-");
}

/**
 * A rendered page made fit to open from disk: wiki links lead to .html files, headings get
 * anchors and tables scroll on their own on a narrow screen.
 * @param {string} html
 * @returns {string}
 */
export function siteHtml(html) {
	return html
		.replace(/\bhref="([^"]*)"/g, (match, href) => {
			const [, page, hash = ""] = /^([^#]*)(#.*)?$/.exec(href);
			if (!page || /^[a-z][a-z0-9+.-]*:/i.test(page) || /[/.]/.test(page)) return match;
			return `href="${page}.html${hash}"`;
		})
		.replace(/<h([1-6])>([\s\S]*?)<\/h\1>/g, (_match, level, inner) => `<h${level} id="${anchor(inner)}">${inner}</h${level}>`)
		.replace(/<table>[\s\S]*?<\/table>/g, (table) => `<div class="spycraft-wiki-table">${table}</div>`);
}

/**
 * Write the pages as a static HTML site, with Home as index.html too.
 * @param {ReturnType<typeof wikiPages>} pages
 * @param {string} outDir
 */
export function renderSite(pages, outDir) {
	rmSync(outDir, { recursive: true, force: true });
	mkdirSync(outDir, { recursive: true });
	const byName = new Map(pages.map((page) => [page.name, page.text]));
	const render = (text) => siteHtml(marked.parse(text ?? "", { gfm: true }));
	const sidebar = render(byName.get("_Sidebar"));
	const footer = render(byName.get("_Footer"));
	const site = escapeHtml(MANIFEST.title);

	for (const { name, text } of pages) {
		if (name.startsWith("_")) continue;
		const title = escapeHtml(/^# (.+)$/m.exec(text)?.[1] ?? name.replace(/-/g, " "));
		const nav = sidebar.replace(`href="${name}.html"`, `href="${name}.html" aria-current="page"`);
		const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · ${site} wiki</title>
<style>${CSS}</style>
<script>${THEME_EARLY}</script>
</head>
<body>
<div class="spycraft-wiki">
<nav class="spycraft-wiki-nav" id="pages" aria-label="Wiki pages">
<a class="spycraft-wiki-site" href="index.html">${site}</a>
${nav}
</nav>
<main class="spycraft-wiki-main">
<div class="spycraft-wiki-top">
<p class="spycraft-wiki-jump"><a href="index.html">${site}</a> · <a href="#pages">All pages</a></p>
<button type="button" class="spycraft-wiki-theme" data-theme-toggle>Dark mode</button>
</div>
<article>
${render(text)}
</article>
<footer class="spycraft-wiki-footer">
${footer}
</footer>
</main>
</div>
<script>${THEME_SWITCH}</script>
</body>
</html>
`;
		writeFileSync(join(outDir, `${name}.html`), html);
		if (name === "Home") writeFileSync(join(outDir, "index.html"), html);
	}
	copyImages(outDir);
}

/**
 * The reader's own choice of light or dark, kept in their browser, set before the page draws so it
 * doesn't flash the other scheme first. Without a choice the page follows the browser's preference.
 */
const THEME_KEY = "spycraft-wiki-theme";
const THEME_EARLY = `try { const theme = localStorage.getItem("${THEME_KEY}"); if (theme) document.documentElement.dataset.theme = theme; } catch {}`;

/**
 * The switch: flips the scheme, remembers it, and points each screenshot's dark <source> at the
 * scheme shown ("all" or "not all") rather than at the browser's preference.
 */
const THEME_SWITCH = `
(() => {
	const prefersDark = matchMedia("(prefers-color-scheme: dark)");
	const chosen = () => document.documentElement.dataset.theme;
	const dark = () => (chosen() ? chosen() === "dark" : prefersDark.matches);
	const show = () => {
		const media = chosen() ? (chosen() === "dark" ? "all" : "not all") : "(prefers-color-scheme: dark)";
		for (const source of document.querySelectorAll("picture > source")) source.media = media;
		for (const button of document.querySelectorAll("[data-theme-toggle]")) {
			button.textContent = dark() ? "Light mode" : "Dark mode";
			button.title = dark() ? "Show the wiki light" : "Show the wiki dark";
		}
	};
	for (const button of document.querySelectorAll("[data-theme-toggle]")) {
		button.addEventListener("click", () => {
			const theme = dark() ? "light" : "dark";
			document.documentElement.dataset.theme = theme;
			try { localStorage.setItem("${THEME_KEY}", theme); } catch {}
			show();
		});
	}
	prefersDark.addEventListener("change", show);
	show();
})();
`;

const DARK = `
	color-scheme: dark;
	--paper: #16181b;
	--panel: #1e2125;
	--ink: #e4e2dc;
	--muted: #9aa0a8;
	--rule: #34383e;
	--accent: #e0786d;
	--code: #262a2f;`;

const CSS = `
:root {
	color-scheme: light;
	--paper: #f7f5f0;
	--panel: #efece4;
	--ink: #1f2226;
	--muted: #5b6068;
	--rule: #d6d1c4;
	--accent: #9e2a22;
	--code: #e8e4da;
}
@media (prefers-color-scheme: dark) {
	:root:not([data-theme="light"]) {${DARK}
	}
}
:root[data-theme="dark"] {${DARK}
}
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body {
	margin: 0;
	background: var(--paper);
	color: var(--ink);
	font: 16px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
a { color: var(--accent); }
.spycraft-wiki { display: grid; grid-template-columns: 17rem minmax(0, 1fr); min-height: 100vh; }
.spycraft-wiki-nav {
	position: sticky;
	top: 0;
	height: 100vh;
	overflow-y: auto;
	padding: 1.5rem 1.25rem;
	background: var(--panel);
	border-right: 1px solid var(--rule);
	font-size: 0.9rem;
	line-height: 1.45;
}
.spycraft-wiki-site {
	display: block;
	margin-bottom: 1.25rem;
	color: var(--ink);
	font-weight: 700;
	letter-spacing: 0.04em;
	text-decoration: none;
	text-transform: uppercase;
}
.spycraft-wiki-nav p { margin: 1.1rem 0 0.35rem; }
.spycraft-wiki-nav strong, .spycraft-wiki-nav strong a { color: var(--ink); }
.spycraft-wiki-nav ul { margin: 0; padding: 0; list-style: none; }
.spycraft-wiki-nav li { margin: 0; padding: 0.2rem 0 0.2rem 0.6rem; border-left: 2px solid transparent; }
.spycraft-wiki-nav li a { color: var(--muted); text-decoration: none; }
.spycraft-wiki-nav li a:hover { color: var(--accent); text-decoration: underline; }
.spycraft-wiki-nav li:has(> a[aria-current]) { border-left-color: var(--accent); }
.spycraft-wiki-nav a[aria-current] { color: var(--ink); font-weight: 600; }
.spycraft-wiki-main { max-width: 48rem; padding: 2rem 2.5rem 3rem; }
h1, h2, h3 { line-height: 1.25; }
h1 { margin: 0 0 1rem; font-size: 2rem; }
h2 { margin: 2rem 0 0.75rem; padding-bottom: 0.3rem; border-bottom: 1px solid var(--rule); font-size: 1.35rem; }
h3 { margin: 1.5rem 0 0.5rem; font-size: 1.1rem; }
article li + li { margin-top: 0.25rem; }
code { padding: 0.1em 0.3em; border-radius: 3px; background: var(--code); font-size: 0.9em; }
pre { overflow-x: auto; padding: 0.85rem 1rem; border-radius: 4px; background: var(--code); }
pre code { padding: 0; background: none; }
article img { display: block; max-width: 100%; height: auto; margin: 1.25rem 0; border: 1px solid var(--rule); border-radius: 4px; }
.spycraft-wiki-table { overflow-x: auto; margin: 1rem 0; }
table { border-collapse: collapse; font-size: 0.92rem; }
th, td { padding: 0.4rem 0.7rem; border: 1px solid var(--rule); text-align: left; vertical-align: top; }
th { background: var(--panel); }
.spycraft-wiki-footer { margin-top: 3rem; padding-top: 1rem; border-top: 1px solid var(--rule); color: var(--muted); font-size: 0.85rem; }
.spycraft-wiki-top { display: flex; align-items: center; justify-content: flex-end; gap: 1rem; margin: 0 0 1rem; }
.spycraft-wiki-jump { display: none; margin: 0 auto 0 0; font-size: 0.9rem; }
/* A chip whose words are trimmed to their capitals, so even padding centres them (inline-block, as the trim needs). */
.spycraft-wiki-theme {
	display: inline-block;
	margin: 0;
	padding: 0.45rem 0.8rem;
	border: 1px solid var(--rule);
	border-radius: 999px;
	background: var(--panel);
	color: var(--ink);
	font: 600 0.82rem/1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
	text-box: trim-both cap alphabetic;
	cursor: pointer;
}
.spycraft-wiki-theme:hover { border-color: var(--accent); color: var(--accent); }
.spycraft-wiki-theme:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@media (max-width: 760px) {
	/* The page first, then the list of pages under it. */
	.spycraft-wiki { display: flex; flex-direction: column; }
	.spycraft-wiki-nav { order: 2; position: static; height: auto; padding: 1rem 16px; border-right: 0; border-top: 1px solid var(--rule); }
	.spycraft-wiki-jump { display: block; }
	.spycraft-wiki-main { padding: 1.25rem 16px 2rem; }
	h1 { font-size: 1.6rem; }
}
`;

function git(cwd, ...args) {
	return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
}

/**
 * Mirror a GitHub-wiki tree into the wiki repo, commit and push.
 * @param {string} from
 * @param {boolean} dryRun Stage the changes and stop.
 */
function publish(from, dryRun) {
	try {
		execFileSync("git", ["ls-remote", REMOTE], { stdio: "ignore", env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } });
	} catch {
		console.error(`Can't reach ${REMOTE}. GitHub makes the wiki repo once the repo is public (or on a plan with`);
		console.error("private wikis) and a first wiki page has been saved in the web UI.");
		process.exit(1);
	}
	if (existsSync(join(CLONE, ".git"))) {
		const url = git(CLONE, "remote", "get-url", "origin");
		if (url !== REMOTE) throw new Error(`${CLONE} points at ${url}, not ${REMOTE}; refusing to publish there`);
		git(CLONE, "fetch", "origin");
		git(CLONE, "reset", "--hard", "origin/HEAD");
	} else {
		execFileSync("git", ["clone", REMOTE, CLONE], { stdio: "inherit" });
	}
	for (const entry of readdirSync(CLONE)) {
		if (entry !== ".git") rmSync(join(CLONE, entry), { recursive: true, force: true });
	}
	cpSync(from, CLONE, { recursive: true });
	git(CLONE, "add", "-A");
	if (!git(CLONE, "status", "--porcelain")) {
		console.log("The wiki already matches; nothing to publish.");
		return;
	}
	console.log(git(CLONE, "diff", "--cached", "--stat"));
	if (dryRun) {
		console.log(`Dry run: the changes are staged in ${CLONE}, not committed.`);
		return;
	}
	git(CLONE, "commit", "-m", `Sync wiki from ${SYSTEM_ID}@${git(ROOT, "rev-parse", "--short", "HEAD")}`);
	execFileSync("git", ["push", "origin", "HEAD"], { cwd: CLONE, stdio: "inherit" });
	console.log("Wiki published.");
}

function main() {
	const { values } = parseArgs({ options: { publish: { type: "boolean" }, "dry-run": { type: "boolean" } } });
	const pages = wikiPages();
	const shots = readShots();
	const problems = [...checkShots(pagesWithoutImages(), shots), ...checkWiki(pages)];
	if (problems.length) {
		for (const problem of problems) console.error(`  ${problem}`);
		console.error(`The wiki has ${problems.length} problem(s).`);
		process.exit(1);
	}
	writeGithub(pages, join(OUT, "github"));
	renderSite(pages, join(OUT, "site"));
	console.log(`Wrote ${pages.length} pages and ${listImages().length} images to dist/wiki/github and dist/wiki/site.`);
	const images = listImages();
	const untaken = shots.flatMap((shot) => SCHEMES.map((scheme) => `images/${imageFile(shot.image, scheme)}`)).filter((file) => !images.includes(file));
	if (untaken.length) console.log(`${untaken.length} of ${shots.length * SCHEMES.length} screenshots aren't taken yet, so they're left out: run npm run wiki:shots.`);
	console.log(`Open ${join(OUT, "site", "index.html")} in a browser.`);
	if (values.publish) publish(join(OUT, "github"), values["dry-run"]);
}

if (import.meta.filename === process.argv[1]) main();
