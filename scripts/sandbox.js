/**
 * A throwaway Foundry to drive in Chromium, which the smoke suite (scripts/smoke.js), the premade
 * agents (scripts/premades.js) and the wiki's screenshots (scripts/wiki-shots.js) all run in.
 *
 * Each sandbox is a data folder of its own, so your worlds are never touched and Foundry may stay
 * open: a copy of the system (packs compiled from packs/src), a fresh world with a password-less
 * Gamemaster and a Player, and the license copied from your Foundry's Config. withSandbox() builds
 * one, starts Foundry headless on a free port, joins as the Gamemaster and hands over the page;
 * afterwards it stops Foundry and deletes the sandbox.
 *
 * Environment: FOUNDRY_APP (Foundry's resources/app folder), FOUNDRY_DATA (the dataPath holding
 * Config/license.json), SMOKE_ROOT (where sandboxes go) and SMOKE_GPU (0 to draw the canvas on the CPU).
 */
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { compilePack } from "@foundryvtt/foundryvtt-cli";
import { chromium } from "playwright-core";
import { SYSTEM_ID } from "../module/system-id.js";
import { BUNDLE_OUTFILE } from "./bundle.js";
import { ROOT } from "./files.js";

const APP = process.env.FOUNDRY_APP ?? "Z:/Foundry/Foundry Virtual Tabletop/resources/app";
const FOUNDRY_DATA = process.env.FOUNDRY_DATA ?? "Z:/Foundry/FoundryVTT";
export const SMOKE_ROOT = process.env.SMOKE_ROOT ?? "Z:/tmp/spycraft-smoke";
const WORLD = "spycraft-smoke";
// Headless Chromium draws WebGL on the CPU (SwiftShader) unless told to use the GPU, and Foundry's
// canvas then keeps the CPU busy: tests run slower, and runs side by side starve each other.
const GPU_ARGS = process.env.SMOKE_GPU === "0" ? [] : process.platform === "win32" ? ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] : ["--enable-gpu", "--ignore-gpu-blocklist"];
// What system.json loads, plus the suite itself and the GM's test macros, which the world reads
// when it loads (module/test-macros.js). Packs are compiled rather than copied, since the built
// ones may be locked by an open world.
const SYSTEM_FILES = ["system.json", "spycraft.js", "module", "templates", "styles", "languages", "assets", "tests/foundry", "tests/macros"];
// Foundry ids are 16 letters or digits. tests/foundry/player.js knows the player's.
export const GM_ID = "smokeGamemaster1";
export const PLAYER_ID = "smokePlayer00001";
// How long Foundry gets to exit once it's told to stop, before the sandbox is deleted anyway.
const STOP_TIMEOUT = 15_000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const freePort = (port) => new Promise((resolve) => {
	const server = createServer().once("error", () => resolve(freePort(port + 1)));
	server.listen(port, "127.0.0.1", () => server.close(() => resolve(port)));
});

/**
 * Delete the sandbox. The modules in its Data/modules are junctions to your Foundry's own (JB2A alone
 * is gigabytes), so they're unlinked first: deleting the sandbox can never reach the real folders.
 * @param {string} dataPath
 */
export function removeSandbox(dataPath) {
	const modules = join(dataPath, "Data/modules");
	if (existsSync(modules)) {
		for (const entry of readdirSync(modules, { withFileTypes: true })) {
			if (entry.isSymbolicLink()) unlinkSync(join(modules, entry.name));
		}
	}
	rmSync(dataPath, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}

/**
 * Build the sandbox's data folder: Config, the system, the modules asked for and a fresh world.
 * @param {string} dataPath
 * @param {number} port
 * @param {{modules?: string[], bundle?: boolean}} [options]  `modules`: ids of your Foundry's modules
 *   to link in and enable. `bundle`: load the release bundle in place of the unbundled entry.
 */
export async function buildSandbox(dataPath, port, { modules = [], bundle = false } = {}) {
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
	for (const file of SYSTEM_FILES) cpSync(join(ROOT, file), join(system, file), { recursive: true });
	if (bundle) useBundle(system);
	const { packs = [] } = JSON.parse(readFileSync(join(ROOT, "system.json"), "utf8"));
	for (const pack of packs) await compileQuietly(join(ROOT, "packs/src", pack.name), join(system, pack.path));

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

	// The GC's campaign setup counts as seen, so it never opens over a test (module/apps/CampaignSetupApp.js).
	const settings = join(dataPath, "settings-src");
	mkdirSync(settings, { recursive: true });
	writeFileSync(join(settings, "campaign-setup.json"), JSON.stringify({
		_id: "smokeCampaignSet", key: `${SYSTEM_ID}.campaignSetup`, value: JSON.stringify({ done: true, organization: "", campaign: "" }),
		_key: "!settings!smokeCampaignSet"
	}));

	if (!modules.length) {
		await compileQuietly(settings, join(world, "data/settings"));
		return;
	}
	const links = join(dataPath, "Data/modules");
	mkdirSync(links, { recursive: true });
	const enabled = {};
	for (const id of modules) {
		const source = join(FOUNDRY_DATA, "Data/modules", id);
		if (!existsSync(join(source, "module.json"))) throw new Error(`No module ${id} in ${join(FOUNDRY_DATA, "Data/modules")}.`);
		symlinkSync(source, join(links, id), "junction");
		enabled[id] = true;
	}
	writeFileSync(join(settings, "modules.json"), JSON.stringify({
		_id: "smokeModuleConfg", key: "core.moduleConfiguration", value: JSON.stringify(enabled), _key: "!settings!smokeModuleConfg"
	}));
	await compileQuietly(settings, join(world, "data/settings"));
}

/**
 * Load the release bundle (npm run build) in place of the unbundled entry, as a release does
 * (scripts/release.js). The tests still import the unbundled modules, so state the bundle keeps isn't
 * theirs: it's a check that a release boots, for the boot batch, not a way to run the suite.
 */
function useBundle(system) {
	if (!existsSync(join(ROOT, BUNDLE_OUTFILE))) throw new Error("No bundle: run npm run build first.");
	cpSync(join(ROOT, "dist"), join(system, "dist"), { recursive: true, filter: (path) => !path.includes("release") });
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

/**
 * Start Foundry and resolve once it answers on the port.
 * @returns {Promise<{server: import("node:child_process").ChildProcess, log: string[]}>}
 */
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
	await stopFoundry(server);
	throw new Error(`Foundry didn't answer on port ${port} within 90s:\n${log.join("")}`);
}

/**
 * Stop Foundry and wait for it to exit, when it has let go of its databases and the sandbox can be
 * deleted. One that won't exit is given up on after `timeout`; removeSandbox retries a locked file.
 * @param {import("node:child_process").ChildProcess} server
 * @param {number} [timeout]
 */
export function stopFoundry(server, timeout = STOP_TIMEOUT) {
	if (server.exitCode !== null || server.signalCode !== null) return Promise.resolve();
	return new Promise((resolve) => {
		const timer = setTimeout(resolve, timeout);
		server.once("exit", () => {
			clearTimeout(timer);
			resolve();
		});
		server.kill();
	});
}

/** A console message, with the URL a failed load was for. */
export const describe = (message) => {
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
		mkdirSync(join(ROOT, ".smoke"), { recursive: true });
		await page.screenshot({ path: join(ROOT, `.smoke/join-${userId}.png`) }).catch(() => {});
		throw error;
	}
}

/**
 * @typedef {object} Sandbox
 * @property {import("playwright-core").Page} page  The Gamemaster's page, joined and ready.
 * @property {import("playwright-core").Browser} browser
 * @property {number} port
 * @property {string} dataPath
 * @property {import("node:child_process").ChildProcess} server  Foundry.
 * @property {string[]} log  What Foundry has printed, chunk by chunk.
 * @property {string[]} errors  What the page has thrown (and, with `consoleErrors`, logged as an error)
 *   since it opened, boot included. Clear it to start afresh.
 */

/**
 * Run `body` in a fresh sandbox, then stop Foundry and delete the sandbox whatever happens. Several
 * runs may go at once (each in a sandbox of its own), so they start looking for a port at different ones.
 * When anything throws, the error and the end of Foundry's log are printed and the error is rethrown
 * once the sandbox is gone, so a caller need only pick its exit code.
 * @template T
 * @param {object} [options]
 * @param {boolean} [options.headless=true]  False to watch in a browser window.
 * @param {{width: number, height: number}} [options.viewport]  The Gamemaster's page's.
 * @param {string[]} [options.modules]  Your Foundry's modules to link in and enable (buildSandbox).
 * @param {boolean} [options.bundle]  Boot the release bundle (buildSandbox).
 * @param {boolean} [options.consoleErrors=true]  Count console errors in `errors`, not only thrown ones.
 * @param {(sandbox: Sandbox) => Promise<T>} body
 * @returns {Promise<T>} What `body` returns.
 */
export async function withSandbox({ headless = true, viewport = { width: 1600, height: 1000 }, modules, bundle, consoleErrors = true } = {}, body) {
	const port = await freePort(30100 + (process.pid % 400) * 2);
	const dataPath = join(SMOKE_ROOT, `p${port}`).replaceAll("\\", "/");
	let server = null;
	let log = [];
	let browser = null;
	try {
		console.log(`Building the sandbox in ${dataPath}`);
		await buildSandbox(dataPath, port, { modules, bundle });
		console.log(`Starting Foundry on port ${port}`);
		({ server, log } = await startFoundry(dataPath, port));
		browser = await chromium.launch({ headless, args: GPU_ARGS });
		const page = await browser.newPage({ viewport });
		const errors = [];
		page.on("pageerror", (error) => errors.push(`page: ${error.stack ?? error.message}`));
		if (consoleErrors) {
			page.on("console", (message) => {
				if (message.type() === "error") errors.push(`console: ${describe(message)}`);
			});
		}
		await joinGame(page, port, GM_ID);
		return await body({ page, browser, port, dataPath, server, log, errors });
	} catch (error) {
		console.error(error);
		if (log.length) console.error(`\nFoundry's log:\n${log.join("").slice(-4000)}`);
		throw error;
	} finally {
		await browser?.close().catch(() => {});
		if (server) await stopFoundry(server);
		removeSandbox(dataPath);
	}
}
