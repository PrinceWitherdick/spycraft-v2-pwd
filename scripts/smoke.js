/**
 * Run the in-Foundry smoke suite (tests/foundry/) in a real Foundry server.
 *
 * Every run builds a throwaway sandbox of its own (scripts/sandbox.js), so your worlds are never
 * touched and Foundry may stay open: a data folder with a copy of the system (packs compiled from
 * packs/src), a fresh world with a password-less Gamemaster, and the license copied from your
 * Foundry's Config. It then starts Foundry headless on a free port, joins as the Gamemaster in
 * Chromium, runs the suite in the page and prints the results. A player is logged in too, in a
 * browser context of its own, which tests drive through tests/foundry/player.js.
 *
 *   npm run smoke                      every batch
 *   npm run smoke -- --batch combat    only tests/foundry/combat.smoke.js (comma-separate several)
 *   npm run smoke -- --grep reload     tests whose "batch > name" contains the text
 *   npm run smoke -- --full            the long sweeps over every entry, not a sample (see harness.js sweep)
 *   npm run smoke -- --headed          watch it in a browser window
 *   npm run smoke -- --keep            leave the server running afterwards, to poke at by hand
 *   npm run smoke -- --modules a,b     run with these of your Foundry's modules, linked in and enabled
 *   npm run smoke -- --bundle --batch boot   boot the release bundle (npm run build first)
 *   npm run smoke -- --out .smoke/x   write results.json, foundry.log and final.png there (default .smoke)
 *   npm run smoke -- --batch a11y      the accessibility audit, written to <out>/ui-audit (npm run a11y:report)
 *
 * npm run smoke:all runs every batch in groups at once (scripts/smoke-all.js).
 *
 * Environment: FOUNDRY_APP (Foundry's resources/app folder), FOUNDRY_DATA (the dataPath holding
 * Config/license.json) and SMOKE_ROOT (where sandboxes go).
 */
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { SYSTEM_ID } from "../module/system-id.js";
import { ROOT } from "./files.js";
import { PLAYER_ID, describe, joinGame, withSandbox } from "./sandbox.js";

const { values: args } = parseArgs({
	options: {
		batch: { type: "string" },
		grep: { type: "string" },
		full: { type: "boolean", default: false },
		headed: { type: "boolean", default: false },
		keep: { type: "boolean", default: false },
		modules: { type: "string" },
		bundle: { type: "boolean", default: false },
		out: { type: "string", default: ".smoke" }
	}
});

function report(outcome, pageErrors, serverWarnings) {
	const { results } = outcome;
	let batch = null;
	for (const result of results) {
		if (result.batch !== batch) console.log(`\n${batch = result.batch}`);
		const mark = result.ok ? "  ok  " : "  FAIL";
		console.log(`${mark} ${result.name}${result.ms > 2000 ? ` (${(result.ms / 1000).toFixed(1)}s)` : ""}`);
	}
	const failures = results.filter((result) => !result.ok);
	for (const failure of failures) console.log(`\n--- ${failure.batch} > ${failure.name}\n${failure.error}`);
	if (pageErrors.length) console.log(`\n--- Page errors outside tests (${pageErrors.length})\n${pageErrors.join("\n")}`);
	if (serverWarnings.length) console.log(`\n--- Documents the server found invalid (${serverWarnings.length})\n${serverWarnings.slice(0, 20).join("\n")}`);
	console.log(`\n${results.length - failures.length} passed, ${failures.length} failed, ${pageErrors.length} page errors, ${serverWarnings.length} invalid documents`);
	return failures.length === 0 && pageErrors.length === 0 && serverWarnings.length === 0;
}

/**
 * Log the player in, in a context of its own so it has its own session, and let the GM's page run
 * code there: window.smokePlayer(source, arg) evaluates a function's source on the player's page,
 * and window.smokePlayerErrors() hands over (and clears) the errors the player's page logged.
 */
async function joinPlayer(browser, gmPage, port, pageErrors) {
	const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
	const page = await context.newPage();
	const errors = [];
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(`player console: ${describe(message)}`);
	});
	page.on("pageerror", (error) => errors.push(`player page: ${error.stack ?? error.message}`));
	await joinGame(page, port, PLAYER_ID);
	// Dialogs on the player's page are answered with their default button, as the GM's are by the
	// harness, unless the function the test runs there answers them itself first.
	await page.evaluate(async (id) => {
		const { pressDefault, quickMoves } = await import(`/systems/${id}/tests/foundry/dom.js`);
		quickMoves();
		// As on the GM's page: with the sidebar collapsed each card pops up as a notification, and one
		// that changes during the pop-up's animation makes Foundry throw.
		ui.sidebar?.expand?.();
		await ui.sidebar?.changeTab?.("chat", "primary");
		Hooks.on("renderDialogV2", (dialog) => setTimeout(() => {
			if (dialog.element?.isConnected && !dialog.smokeAnswered) pressDefault(dialog);
		}, 50));
	}, SYSTEM_ID);
	// Anything the player's page logged while it loaded counts against the run.
	pageErrors.push(...errors.splice(0));
	await gmPage.exposeFunction("smokePlayer", (source, arg) => page.evaluate(({ source, arg }) => {
		const body = (0, eval)(`(${source})`);
		return body(arg);
	}, { source, arg }));
	await gmPage.exposeFunction("smokePlayerErrors", () => errors.splice(0));
}

/**
 * Let the GM's page use the browser as a person would, for the accessibility batch (a11y.smoke.js):
 * smokeKey(key) presses a real key, so :focus-visible matches as it does for a keyboard user;
 * smokeMouse(x, y) moves the real mouse, so :hover matches; smokeWheel(x, y, deltaY) turns the real wheel there,
 * so whatever would take a person's scroll takes it; smokeViewport(w, h) resizes the page;
 * smokeShot(name, clip) and smokeSave(name, text) write a screenshot or a file into <out>/ui-audit.
 */
async function exposeAuditTools(page, out) {
	const dir = join(out, "ui-audit");
	const file = (name) => {
		if (!/^[\w.-]+$/.test(name)) throw new Error(`Not a plain file name: ${name}`);
		mkdirSync(dir, { recursive: true });
		return join(dir, name);
	};
	await page.exposeFunction("smokeKey", (key) => page.keyboard.press(key));
	await page.exposeFunction("smokeMouse", (x, y) => page.mouse.move(x, y));
	await page.exposeFunction("smokeWheel", async (x, y, deltaY) => {
		await page.mouse.move(x, y);
		await page.mouse.wheel(0, deltaY);
	});
	await page.exposeFunction("smokeViewport", (width, height) => page.setViewportSize({ width, height }));
	await page.exposeFunction("smokeShot", async (name, clip) => {
		await page.screenshot({ path: file(name), ...(clip ? { clip } : {}) });
	});
	await page.exposeFunction("smokeSave", (name, text) => writeFileSync(file(name), text));
}

async function main() {
	const wanted = args.batch?.split(",");
	const batches = readdirSync(join(ROOT, "tests/foundry"))
		.filter((file) => file.endsWith(".smoke.js"))
		.map((file) => file.slice(0, -".smoke.js".length))
		.filter((name) => !wanted || wanted.includes(name));
	if (!batches.length) throw new Error(`No batches match ${wanted}.`);
	const options = {
		headless: !args.headed,
		viewport: { width: 1600, height: 1000 },
		modules: args.modules?.split(",").filter(Boolean),
		bundle: args.bundle
	};
	const passed = await withSandbox(options, async ({ page, browser, port, log, errors }) => {
		// Errors before the suite starts (boot, ready hooks) count against the run; the suite
		// catches its own while tests run.
		const pageErrors = errors.splice(0);
		await joinPlayer(browser, page, port, pageErrors);
		await exposeAuditTools(page, join(ROOT, args.out));
		pageErrors.push(...errors.splice(0));
		const outcome = await page.evaluate(async ({ id, batches, grep, full }) => {
			const { run } = await import(`/systems/${id}/tests/foundry/run.js`);
			return run({ batches, grep, full });
		}, { id: SYSTEM_ID, batches, grep: args.grep ?? null, full: args.full });
		errors.length = 0;
		const out = join(ROOT, args.out);
		mkdirSync(out, { recursive: true });
		writeFileSync(join(out, "results.json"), JSON.stringify({ ...outcome, pageErrors }, null, 2));
		writeFileSync(join(out, "foundry.log"), log.join(""));
		await page.screenshot({ path: join(out, "final.png") });
		// Pack or world data that fails validation, which Foundry repairs on load and only logs.
		// eslint-disable-next-line no-control-regex
		const serverWarnings = log.join("").split("\n").filter((line) => line.includes("validation errors")).map((line) => line.replace(/\x1b\[\d+m/g, "").trim());
		const passed = report(outcome, pageErrors, serverWarnings);
		if (args.keep) {
			console.log(`\nLeft running at http://localhost:${port} (Gamemaster or Player, no passwords). Ctrl+C to stop.`);
			await new Promise(() => {});
		}
		return passed;
	}).catch(() => false);
	process.exit(passed ? 0 : 1);
}

await main();
