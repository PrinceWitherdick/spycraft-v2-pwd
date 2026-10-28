/**
 * Run the in-Foundry smoke suite (tests/foundry/) in a real Foundry server.
 *
 * Every run builds a throwaway sandbox of its own, so your worlds are never touched and Foundry
 * may stay open: a data folder with a copy of the system (packs compiled from packs/src), a fresh
 * world with a password-less Gamemaster, and the license copied from your Foundry's Config. It
 * then starts Foundry headless on a free port, joins as the Gamemaster in Chromium, runs the
 * suite in the page and prints the results. A player is logged in too, in a browser context of
 * its own, which tests drive through tests/foundry/player.js.
 *
 *   npm run smoke                      every batch
 *   npm run smoke -- --batch combat    only tests/foundry/combat.smoke.js (comma-separate several)
 *   npm run smoke -- --grep reload     tests whose "batch > name" contains the text
 *   npm run smoke -- --headed          watch it in a browser window
 *   npm run smoke -- --keep            leave the server running afterwards, to poke at by hand
 *   npm run smoke -- --modules a,b     run with these of your Foundry's modules, linked in and enabled
 *   npm run smoke -- --bundle --batch boot   boot the release bundle (npm run build first)
 *
 * Environment: FOUNDRY_APP (Foundry's resources/app folder), FOUNDRY_DATA (the dataPath holding
 * Config/license.json) and SMOKE_ROOT (where sandboxes go).
 */
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { compilePack } from "@foundryvtt/foundryvtt-cli";
import { chromium } from "playwright-core";
import { SYSTEM_ID } from "../module/system-id.js";
import { BUNDLE_OUTFILE } from "./bundle.js";

const root = join(import.meta.dirname, "..");
const APP = process.env.FOUNDRY_APP ?? "Z:/Foundry/Foundry Virtual Tabletop/resources/app";
const FOUNDRY_DATA = process.env.FOUNDRY_DATA ?? "Z:/Foundry/FoundryVTT";
export const SMOKE_ROOT = process.env.SMOKE_ROOT ?? "Z:/tmp/spycraft-smoke";
const WORLD = "spycraft-smoke";
// What system.json loads, plus the suite itself and the GM's test macros, which the world reads
// when it loads (module/test-macros.js). Packs are compiled rather than copied, since the built
// ones may be locked by an open world.
const SYSTEM_FILES = ["system.json", "spycraft.js", "module", "templates", "styles", "languages", "assets", "tests/foundry", "tests/macros"];
// Foundry ids are 16 letters or digits. tests/foundry/player.js knows the player's.
export const GM_ID = "smokeGamemaster1";
const PLAYER_ID = "smokePlayer00001";

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name) => {
	const at = args.indexOf(`--${name}`);
	return at === -1 ? null : args[at + 1];
};

export const freePort = (port) => new Promise((resolve) => {
	const server = createServer().once("error", () => resolve(freePort(port + 1)));
	server.listen(port, "127.0.0.1", () => server.close(() => resolve(port)));
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The modules a run asked for, linked into the sandbox from your Foundry's Data/modules. They're
 * junctions, not copies, since JB2A alone is gigabytes; removeSandbox unlinks them first so
 * deleting the sandbox can never reach the real folders.
 * @param {string} dataPath
 * @returns {string[]} The links.
 */
function moduleLinks(dataPath) {
	return (option("modules")?.split(",").filter(Boolean) ?? []).map((id) => join(dataPath, "Data/modules", id));
}

/** Delete the sandbox, unlinking its modules first. */
export function removeSandbox(dataPath) {
	for (const link of moduleLinks(dataPath)) if (existsSync(link)) unlinkSync(link);
	rmSync(dataPath, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}

/** Build the sandbox's data folder: Config, the system, the modules asked for and a fresh world. */
export async function buildSandbox(dataPath, port) {
	removeSandbox(dataPath);
	const config = join(dataPath, "Config");
	mkdirSync(config, { recursive: true });
	const license = join(FOUNDRY_DATA, "Config/license.json");
	if (!existsSync(license)) throw new Error(`No Foundry license at ${license}. Set FOUNDRY_DATA to your Foundry dataPath.`);
	cpSync(license, join(config, "license.json"));
	writeFileSync(join(config, "options.json"), JSON.stringify({
		dataPath, port, hostname: "localhost", upnp: false, world: WORLD, telemetry: false, hotReload: false
	}, null, 2));

	const system = join(dataPath, "Data/systems", SYSTEM_ID);
	for (const file of SYSTEM_FILES) cpSync(join(root, file), join(system, file), { recursive: true });
	if (flag("bundle")) useBundle(system);
	const { packs = [] } = JSON.parse(readFileSync(join(root, "system.json"), "utf8"));
	for (const pack of packs) await compileQuietly(join(root, "packs/src", pack.name), join(system, pack.path));

	const world = join(dataPath, "Data/worlds", WORLD);
	mkdirSync(world, { recursive: true });
	writeFileSync(join(world, "world.json"), JSON.stringify({
		id: WORLD, title: "Spycraft smoke test", system: SYSTEM_ID, coreVersion: "14.363",
		compatibility: { minimum: "14", verified: "14" }, description: ""
	}, null, 2));
	const users = join(dataPath, "users-src");
	mkdirSync(users, { recursive: true });
	writeFileSync(join(users, "gamemaster.json"), JSON.stringify({
		_id: GM_ID, name: "Gamemaster", role: 4, password: "", _key: `!users!${GM_ID}`
	}));
	writeFileSync(join(users, "player.json"), JSON.stringify({
		_id: PLAYER_ID, name: "Player", role: 1, password: "", _key: `!users!${PLAYER_ID}`
	}));
	await compileQuietly(users, join(world, "data/users"));

	const links = moduleLinks(dataPath);
	if (!links.length) return;
	mkdirSync(join(dataPath, "Data/modules"), { recursive: true });
	const enabled = {};
	for (const link of links) {
		const id = link.split(/[\\/]/).at(-1);
		const source = join(FOUNDRY_DATA, "Data/modules", id);
		if (!existsSync(join(source, "module.json"))) throw new Error(`No module ${id} in ${join(FOUNDRY_DATA, "Data/modules")}.`);
		symlinkSync(source, link, "junction");
		enabled[id] = true;
	}
	const settings = join(dataPath, "settings-src");
	mkdirSync(settings, { recursive: true });
	writeFileSync(join(settings, "modules.json"), JSON.stringify({
		_id: "smokeModuleConfg", key: "core.moduleConfiguration", value: JSON.stringify(enabled), _key: "!settings!smokeModuleConfg"
	}));
	await compileQuietly(settings, join(world, "data/settings"));
}

/**
 * --bundle: load the release bundle (npm run build) in place of the unbundled entry, as a release does
 * (scripts/release.js). The tests still import the unbundled modules, so state the bundle keeps isn't
 * theirs: it's a check that a release boots, for the boot batch, not a way to run the suite.
 */
function useBundle(system) {
	if (!existsSync(join(root, BUNDLE_OUTFILE))) throw new Error("No bundle: run npm run build first.");
	cpSync(join(root, "dist"), join(system, "dist"), { recursive: true, filter: (path) => !path.includes("release") });
	const manifest = JSON.parse(readFileSync(join(system, "system.json"), "utf8"));
	writeFileSync(join(system, "system.json"), JSON.stringify({ ...manifest, esmodules: [BUNDLE_OUTFILE] }, null, 2));
}

async function compileQuietly(src, dest) {
	try {
		await compilePack(src, dest);
	} catch (error) {
		// On Node 24 the database can close before an iterator does. Everything is written by then.
		if (error.code !== "LEVEL_ITERATOR_NOT_OPEN") throw error;
	}
}

/** Start Foundry and resolve once it answers on the port. */
export async function startFoundry(dataPath, port) {
	const server = spawn(process.execPath, [join(APP, "main.js"), `--dataPath=${dataPath}`, `--port=${port}`, `--world=${WORLD}`, "--noupnp"], {
		stdio: ["ignore", "pipe", "pipe"]
	});
	const log = [];
	server.stdout.on("data", (chunk) => log.push(String(chunk)));
	server.stderr.on("data", (chunk) => log.push(String(chunk)));
	const deadline = Date.now() + 90_000;
	while (Date.now() < deadline) {
		if (server.exitCode !== null) throw new Error(`Foundry exited early:\n${log.join("")}`);
		try {
			const response = await fetch(`http://localhost:${port}/join`);
			if (response.ok) return { server, log };
		} catch {
			// Not listening yet.
		}
		await sleep(500);
	}
	server.kill();
	throw new Error(`Foundry didn't answer on port ${port} within 90s:\n${log.join("")}`);
}

/** A console message, with the URL a failed load was for. */
const describe = (message) => {
	const url = message.location()?.url;
	return message.text().startsWith("Failed to load resource") && url ? `${message.text()} ${url}` : message.text();
};

/** Join as a user and wait for the game to be ready. A busy machine gets a second try. */
export async function joinGame(page, port, userId) {
	const url = `http://localhost:${port}/join`;
	await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90_000 })
		.catch(() => page.goto(url, { waitUntil: "domcontentloaded", timeout: 90_000 }));
	await page.locator("select[name=userid]").selectOption(userId);
	await page.locator("button[name=join]").click();
	try {
		await page.waitForURL("**/game", { timeout: 60_000 });
		await page.waitForFunction(() => globalThis.game?.ready === true, null, { timeout: 120_000 });
	} catch (error) {
		mkdirSync(join(root, ".smoke"), { recursive: true });
		await page.screenshot({ path: join(root, `.smoke/join-${userId}.png`) }).catch(() => {});
		throw error;
	}
}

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
	await page.evaluate(async () => {
		// As on the GM's page: with the sidebar collapsed each card pops up as a notification, and one
		// that changes during the pop-up's animation makes Foundry throw.
		ui.sidebar?.expand?.();
		await ui.sidebar?.changeTab?.("chat", "primary");
		Hooks.on("renderDialogV2", (dialog) => setTimeout(() => {
			if (!dialog.element?.isConnected || dialog.smokeAnswered) return;
			const buttons = [...dialog.element.querySelectorAll("footer button[data-action], .form-footer button[data-action]")];
			(buttons.find((b) => b.classList.contains("default") || b.autofocus) ?? buttons[0])?.click();
		}, 50));
	});
	// Anything the player's page logged while it loaded counts against the run.
	pageErrors.push(...errors.splice(0));
	await gmPage.exposeFunction("smokePlayer", (source, arg) => page.evaluate(({ source, arg }) => {
		const body = (0, eval)(`(${source})`);
		return body(arg);
	}, { source, arg }));
	await gmPage.exposeFunction("smokePlayerErrors", () => errors.splice(0));
}

async function main() {
	// Several runs may go at once (each in a sandbox of its own), so they start looking at different ports.
	const port = await freePort(30100 + (process.pid % 400) * 2);
	const dataPath = join(SMOKE_ROOT, `p${port}`).replaceAll("\\", "/");
	const wanted = option("batch")?.split(",");
	const batches = readdirSync(join(root, "tests/foundry"))
		.filter((file) => file.endsWith(".smoke.js"))
		.map((file) => file.slice(0, -".smoke.js".length))
		.filter((name) => !wanted || wanted.includes(name));
	if (!batches.length) throw new Error(`No batches match ${wanted}.`);
	console.log(`Building the sandbox in ${dataPath}`);
	await buildSandbox(dataPath, port);
	console.log(`Starting Foundry on port ${port}`);
	const { server, log } = await startFoundry(dataPath, port);
	const browser = await chromium.launch({ headless: !flag("headed") });
	let passed = false;
	try {
		const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
		// Errors before the suite starts (boot, ready hooks) count against the run; the suite
		// catches its own while tests run.
		const pageErrors = [];
		let inSuite = false;
		page.on("console", (message) => {
			if (message.type() === "error" && !inSuite) pageErrors.push(`console: ${describe(message)}`);
		});
		page.on("pageerror", (error) => {
			if (!inSuite) pageErrors.push(`page: ${error.stack ?? error.message}`);
		});
		await joinGame(page, port, GM_ID);
		await joinPlayer(browser, page, port, pageErrors);
		inSuite = true;
		const outcome = await page.evaluate(async ({ id, batches, grep }) => {
			const { run } = await import(`/systems/${id}/tests/foundry/run.js`);
			return run({ batches, grep });
		}, { id: SYSTEM_ID, batches, grep: option("grep") });
		inSuite = false;
		mkdirSync(join(root, ".smoke"), { recursive: true });
		writeFileSync(join(root, ".smoke/results.json"), JSON.stringify({ ...outcome, pageErrors }, null, 2));
		writeFileSync(join(root, ".smoke/foundry.log"), log.join(""));
		await page.screenshot({ path: join(root, ".smoke/final.png") });
		// Pack or world data that fails validation, which Foundry repairs on load and only logs.
		// eslint-disable-next-line no-control-regex
		const serverWarnings = log.join("").split("\n").filter((line) => line.includes("validation errors")).map((line) => line.replace(/\x1b\[\d+m/g, "").trim());
		passed = report(outcome, pageErrors, serverWarnings);
		if (flag("keep")) {
			console.log(`\nLeft running at http://localhost:${port} (Gamemaster or Player, no passwords). Ctrl+C to stop.`);
			await new Promise(() => {});
		}
	} catch (error) {
		console.error(error);
		console.error(`\nFoundry's log:\n${log.join("").slice(-4000)}`);
	} finally {
		await browser.close();
		server.kill();
	}
	// The server may hold its databases a moment after it's told to stop.
	await sleep(1000);
	removeSandbox(dataPath);
	process.exit(passed ? 0 : 1);
}

// Other scripts (scripts/premades.js) borrow the sandbox without running the suite.
if (import.meta.main ?? resolve(process.argv[1] ?? "") === import.meta.filename) await main();
