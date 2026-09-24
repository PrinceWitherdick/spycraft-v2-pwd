/**
 * The release bundle: every ES module the system loads, rolled into `dist/spycraft.js`.
 *
 * Foundry serves each file with `Cache-Control: no-cache`, so a player's browser asks the server
 * about every module on every load, six at a time over HTTP/1.1. One file is one request. The
 * Mythic Bastionland and Stonetop systems made the same change.
 *
 * A checkout still runs the unbundled source: `system.json` names `spycraft.js`, and only a release
 * would point the shipped manifest at the bundle. Day-to-day development needs no build.
 *
 *   keepNames   Foundry builds hook names and stored sheet ids out of class names, and bundling
 *               renames any top-level name two modules share. keepNames restores `.name`.
 *   splitting   Off, so the system starts on one request.
 *   warnings    Treated as errors, so anything esbuild is unsure about stops the build.
 */
import * as esbuild from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** The entry a checkout loads, as system.json names it. */
export const BUNDLE_ENTRY = "spycraft.js";

/** Where the bundle is written. */
export const BUNDLE_OUTFILE = "dist/spycraft.js";

export const BUNDLE_OPTIONS = Object.freeze({
	absWorkingDir: ROOT,
	entryPoints: [BUNDLE_ENTRY],
	outfile: BUNDLE_OUTFILE,
	bundle: true,
	splitting: false,
	format: "esm",
	platform: "browser",
	// Foundry v14 runs in current Chromium and Electron, so nothing needs lowering.
	target: "esnext",
	keepNames: true,
	minify: false,
	charset: "utf8",
	sourcemap: "linked",
	sourcesContent: false,
	metafile: true,
	logLevel: "silent"
});

/**
 * Build the bundle. `write: false` holds the output in memory.
 * @param {{write?: boolean}} [options]
 */
export async function buildBundle({ write = true } = {}) {
	const result = await esbuild.build({ ...BUNDLE_OPTIONS, write });
	if (result.warnings.length) {
		const text = await esbuild.formatMessages(result.warnings, { kind: "warning" });
		throw new Error(`The bundle has ${result.warnings.length} warning(s), and each one counts as an error:\n${text.join("\n")}`);
	}
	return result;
}
