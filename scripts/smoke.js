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
 *   npm run smoke -- --titles x.json   the tests a JSON list names, each "batch > name"
 *   npm run smoke -- --coverage        write what each batch runs to <out>/coverage.json (scripts/smoke-select.js)
 *   npm run smoke -- --full            the long sweeps over every entry, not a sample (see harness.js sweep)
 *   npm run smoke -- --headed          watch it in a browser window
 *   npm run smoke -- --keep            leave the server running afterwards, to poke at by hand
 *   npm run smoke -- --modules a,b     run with these of your Foundry's modules, linked in and enabled
 *   npm run smoke -- --bundle --batch boot   boot the release bundle (npm run build first)
 *   npm run smoke -- --out .smoke/x   write results.json, foundry.log and final.png there (default .smoke)
 *   npm run smoke -- --batch a11y      the accessibility audit, written to <out>/ui-audit (npm run a11y:report)
 *
 * A page that freezes (nothing from it for a test's timeout and a minute) is given up on: the test it froze in fails,
 * and the rest go on in a new sandbox.
 *
 * npm run smoke:all runs every batch in groups at once (scripts/smoke-all.js).
 *
 * Environment: FOUNDRY_APP (Foundry's resources/app folder), FOUNDRY_DATA (the dataPath holding
 * Config/license.json) and SMOKE_ROOT (where sandboxes go).
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { SYSTEM_ID } from "../module/system-id.js";
import { ROOT } from "./files.js";
import { PLAYER_ID, describe, joinGame, withSandbox } from "./sandbox.js";
import { addCoverage } from "./smoke-select.js";

const { values: args } = parseArgs({
	options: {
		batch: { type: "string" },
		grep: { type: "string" },
		titles: { type: "string" },
		coverage: { type: "boolean", default: false },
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

/** Grace past a test's own timeout, and for what runs between tests (loading the batches, cleaning up), before the page counts as frozen. */
const GRACE = 60_000;
/** How many times a run whose page froze may go on in a new sandbox. */
const RESTARTS = 3;

/**
 * Run the suite in one sandbox, following it test by test. A page that stops reporting has frozen: its own timeouts
 * can't fire, so the run is given up on, with the results so far and the test it froze in.
 * @param {object} options withSandbox's.
 * @param {object} run What run.js takes: batches, grep, titles, skip and full.
 * @param {(batch: string, coverage: object[]) => void} [onCoverage] Given what each batch ran, if asked for.
 * @returns {Promise<object>} The results, page errors, Foundry's log and the test frozen in, if it froze.
 */
function runSuite(options, run, onCoverage) {
	return withSandbox(options, async ({ page, browser, port, log, errors }) => {
		// Errors before the suite starts (boot, ready hooks) count against the run; the suite
		// catches its own while tests run.
		const pageErrors = errors.splice(0);
		await joinPlayer(browser, page, port, pageErrors);
		await exposeAuditTools(page, join(ROOT, args.out));
		const out = join(ROOT, args.out);
		const results = [];
		let current = null;
		let heard = Date.now();
		let profiler = null;
		if (onCoverage) {
			profiler = await page.context().newCDPSession(page);
			await profiler.send("Profiler.enable");
			await profiler.send("Profiler.startPreciseCoverage", { callCount: true, detailed: false });
		}
		const takeCoverage = async (name) => {
			if (profiler && name) onCoverage(name, (await profiler.send("Profiler.takePreciseCoverage")).result);
		};
		let file = "boot";
		await page.exposeFunction("smokeReport", async (event) => {
			heard = Date.now();
			if (event.event === "start") {
				if (event.file !== file) await takeCoverage(file);
				file = event.file;
				current = event;
			} else {
				current = null;
				results.push(event.result);
				if (!event.result.ok) console.log(`  failed: ${event.result.batch} > ${event.result.name}`);
			}
		});
		pageErrors.push(...errors.splice(0));
		let watch;
		const frozen = new Promise((resolve) => {
			watch = setInterval(() => {
				const silent = Date.now() - heard;
				if (silent > (current?.timeout ?? 0) + GRACE) resolve({ frozen: current, silent });
			}, 1000);
			page.on("crash", () => resolve({ frozen: current, silent: 0, crashed: true }));
		});
		const suite = page.evaluate(async ({ id, run }) => (await import(`/systems/${id}/tests/foundry/run.js`)).run(run), { id: SYSTEM_ID, run });
		// Given up on, it rejects when the browser closes.
		suite.catch(() => {});
		const outcome = await Promise.race([suite, frozen]);
		clearInterval(watch);
		errors.length = 0;
		mkdirSync(out, { recursive: true });
		if (Object.hasOwn(outcome, "frozen")) {
			const what = outcome.crashed ? "The page crashed" : `The page froze (nothing for ${Math.round(outcome.silent / 1000)}s)`;
			console.log(`${what} ${current ? `in: ${current.batch} > ${current.name}` : "between tests"}`);
			if (current) results.push({ file: current.file, batch: current.batch, name: current.name, ok: false, error: what, ms: outcome.silent, dialogs: [] });
			return { results, pageErrors, log: log.join(""), stopped: true, at: current };
		}
		await takeCoverage(file);
		await page.screenshot({ path: join(out, "final.png") });
		if (args.keep) {
			report(outcome, pageErrors, []);
			console.log(`\nLeft running at http://localhost:${port} (Gamemaster or Player, no passwords). Ctrl+C to stop.`);
			await new Promise(() => {});
		}
		return { results: outcome.results, pageErrors, log: log.join(""), stopped: false, at: null };
	});
}

async function main() {
	const wanted = args.batch?.split(",");
	const batches = readdirSync(join(process.env.SMOKE_SYSTEM ?? ROOT, "tests/foundry"))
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
	const titles = args.titles ? JSON.parse(readFileSync(args.titles, "utf8")) : null;
	const out = join(ROOT, args.out);
	const all = { results: [], pageErrors: [], log: "" };
	const coverage = {};
	const onCoverage = args.coverage ? (name, scripts) => addCoverage(coverage, name, scripts, process.env.SMOKE_SYSTEM ?? ROOT) : null;
	// Why the run never finished, if it didn't: the sandbox broke, or its page kept freezing.
	let unfinished = "";
	for (let go = 0; ; go++) {
		const done = all.results.map((result) => `${result.batch} > ${result.name}`);
		const part = await runSuite(options, { batches, grep: args.grep ?? null, titles, skip: done, full: args.full }, onCoverage).catch((error) => ({ broke: error }));
		if (part.broke) {
			unfinished = String(part.broke);
			break;
		}
		all.results.push(...part.results);
		all.pageErrors.push(...part.pageErrors);
		all.log += part.log;
		if (!part.stopped) break;
		// Frozen again before its first test finished, or too often: more sandboxes won't help.
		if (go >= RESTARTS || (!part.at && !part.results.length)) {
			unfinished = "the page kept freezing";
			break;
		}
		console.log("Going on with the rest in a new sandbox.");
	}
	mkdirSync(out, { recursive: true });
	writeFileSync(join(out, "results.json"), JSON.stringify({ results: all.results, pageErrors: all.pageErrors, unfinished }, null, 2));
	writeFileSync(join(out, "foundry.log"), all.log);
	if (args.coverage) writeFileSync(join(out, "coverage.json"), JSON.stringify(coverage));
	// Pack or world data that fails validation, which Foundry repairs on load and only logs.
	// eslint-disable-next-line no-control-regex
	const serverWarnings = all.log.split("\n").filter((line) => line.includes("validation errors")).map((line) => line.replace(/\x1b\[\d+m/g, "").trim());
	const passed = report(all, all.pageErrors, serverWarnings);
	if (unfinished) console.log(`\nThe run didn't finish: ${unfinished}`);
	process.exit(passed && !unfinished ? 0 : 1);
}

await main();
