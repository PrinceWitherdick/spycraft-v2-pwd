/**
 * Pictures of the agent file's static mock-up (docs/design/mockups/agent-file.html; M148 of
 * docs/plans/m148-m154-agent-file.md), with no Foundry: npm run mockup.
 *
 * Serves the checkout over a local port, opens the page in Chromium at each size below, at
 * deviceScaleFactor 2, and writes PNGs to .smoke/mockups/. The window is drawn at the named size; the
 * viewport is a little larger, so the tab rail off its right edge is in the picture.
 *
 * Fonts: the page asks for Font Awesome at fontawesome/ beside it, which this script serves from the
 * first of: --fonts <node_modules> (holding @fortawesome/fontawesome-free), or FOUNDRY_APP's copy.
 * Signika comes from Google Fonts, or from @fontsource/signika in --fonts when it's there. Without
 * them the page still draws, in a fallback face and with no icons.
 *
 * Each picture's window is also run through the layout audit (tests/foundry/layout-audit.js), as the
 * layout batch does in Foundry; the script lists what it finds and exits non-zero.
 *
 * Options: --only name,name (shots by name) and --fonts <dir>. CHROMIUM_PATH picks the browser.
 */
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { chromium } from "playwright-core";
import { ROOT } from "./files.js";

const OUT = join(ROOT, ".smoke", "mockups");
const PAGE = "docs/design/mockups/agent-file.html";

/** The pictures: the plan's three sizes, then every skill and edit mode at the default size; then the paper theme's. */
export const SHOTS = [
	{ name: "field-920", width: 920, height: 860 },
	{ name: "field-720", width: 720, height: 860 },
	{ name: "field-1400", width: 1400, height: 900 },
	{ name: "field-920-all", width: 920, height: 860, query: "filter=all" },
	{ name: "field-920-edit", width: 920, height: 860, query: "edit=1&filter=all" },
	{ name: "paper-920", width: 920, height: 860, query: "theme=paper" },
	{ name: "paper-720", width: 720, height: 860, query: "theme=paper" },
	{ name: "paper-1400", width: 1400, height: 900, query: "theme=paper" },
	{ name: "paper-920-edit", width: 920, height: 860, query: "theme=paper&edit=1&filter=all" }
];

const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".png": "image/png", ".webp": "image/webp" };

function option(name) {
	const index = process.argv.indexOf(`--${name}`);
	return index > 0 ? process.argv[index + 1] : undefined;
}

/** Where Font Awesome's folder is, and Signika's, if anywhere. */
function fontDirs() {
	const modules = option("fonts");
	const app = process.env.FOUNDRY_APP;
	const awesome = [
		modules && join(modules, "@fortawesome", "fontawesome-free"),
		app && join(app, "public", "fonts", "fontawesome"),
		app && join(app, "public", "css", "fontawesome")
	].find((dir) => dir && existsSync(join(dir, "css", "all.min.css")));
	const signika = modules && join(modules, "@fontsource", "signika");
	return { awesome, signika: signika && existsSync(signika) ? signika : undefined };
}

/** A file server over the checkout, with Font Awesome mapped in beside the page. */
function serve({ awesome }) {
	const server = createServer((request, response) => {
		const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
		const fa = "/docs/design/mockups/fontawesome/";
		const base = path.startsWith(fa) && awesome ? awesome : ROOT;
		const file = join(base, normalize(base === ROOT ? path : path.slice(fa.length)));
		// Inside the folder itself: a sibling whose name only starts the same isn't.
		if (file !== base && !file.startsWith(base + sep)) return response.writeHead(403).end();
		if (!existsSync(file)) return response.writeHead(404).end();
		response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
		response.end(readFileSync(file));
	});
	return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

/** Signika's faces from @fontsource, as Google Fonts would give them. */
function signikaCss(dir) {
	return [300, 400, 500, 600, 700].filter((weight) => existsSync(join(dir, "files", `signika-latin-${weight}-normal.woff2`))).map((weight) => `@font-face {
	font-family: "Signika";
	font-weight: ${weight};
	src: url("data:font/woff2;base64,${readFileSync(join(dir, "files", `signika-latin-${weight}-normal.woff2`)).toString("base64")}") format("woff2");
}`).join("\n");
}

async function main() {
	const only = option("only")?.split(",");
	const shots = only ? SHOTS.filter((shot) => only.includes(shot.name)) : SHOTS;
	const fonts = fontDirs();
	if (!fonts.awesome) console.warn("No Font Awesome found (--fonts or FOUNDRY_APP): the icons won't draw.");
	// Read once: every shot is given the same fonts.
	const signika = fonts.signika ? signikaCss(fonts.signika) : null;
	mkdirSync(OUT, { recursive: true });
	const server = await serve(fonts);
	const { port } = server.address();
	// CHROMIUM_PATH points at a Chromium of its own when playwright-core's own build isn't installed (a cloud session's is
	// /opt/pw-browsers/chromium).
	const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
	const findings = [];
	try {
		for (const shot of shots) {
			const page = await browser.newPage({ viewport: { width: shot.width + 80, height: shot.height + 32 }, deviceScaleFactor: 2 });
			if (signika) await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: signika }));
			const query = [`w=${shot.width}`, `h=${shot.height}`, shot.query].filter(Boolean).join("&");
			await page.goto(`http://127.0.0.1:${port}/${PAGE}?${query}`, { waitUntil: "networkidle" });
			await page.evaluate(() => document.fonts.ready);
			const path = join(OUT, `${shot.name}.png`);
			await page.screenshot({ path });
			console.log(`Wrote ${path}`);
			const found = await page.evaluate(async () => {
				const { auditLayout } = await import("/tests/foundry/layout-audit.js");
				const sheet = document.getElementById("sheet");
				return { findings: auditLayout(sheet), measured: auditLayout(sheet, { all: true }).length };
			});
			console.log(`  ${found.measured} measured, ${found.findings.length} off`);
			findings.push(...found.findings.map((finding) => ({ shot: shot.name, ...finding })));
			await page.close();
		}
	} finally {
		await browser.close();
		server.close();
	}
	for (const { shot, kind, path, text, off } of findings) console.log(`${shot} ${kind} ${off}px: ${path} "${text}"`);
	if (findings.length) process.exitCode = 1;
}

await main();
