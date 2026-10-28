/**
 * `npm run release -- --version 1.2.3`: lay out a release in dist/release/,
 * ready to zip, after `npm run build` and `npm run pack`. Nothing is
 * uploaded; .github/workflows/release.yml zips the folder and publishes it
 * when a `v*` tag is pushed.
 *
 * The release loads the bundle (scripts/bundle.js), not the unbundled entry.
 * It still ships module/: the test macros import the system's modules by
 * path (tests/macros), and the bundle's source map points there. The test
 * macros stay in every release; tests/foundry, the pack sources and the
 * tooling don't.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { SYSTEM_ID } from "../module/system-id.js";
import { BUNDLE_OUTFILE } from "./bundle.js";
import { ROOT } from "./files.js";

/** Where the release is laid out. */
export const RELEASE_DIR = join(ROOT, "dist", "release");

/** What a release copies from the checkout, besides the compiled packs and the bundle. */
export const RELEASE_FILES = Object.freeze([
	"module", "templates", "styles", "languages", "assets", "tests/macros",
	"README.md", "CHANGELOG.md", "LICENSE", "LICENSE-OGL.md"
]);

/** The release's names for its zip and manifest, as GitHub serves them from a release. */
export const RELEASE_ASSETS = Object.freeze({ zip: "system.zip", manifest: "system.json" });

/**
 * The manifest a release ships: its version, the bundle as its one module,
 * and a download pinned to its own tag. The checkout's manifest keeps the
 * unbundled entry and the latest release's links.
 * @param {object} manifest  The checkout's system.json.
 * @param {{version: string, repo: string}} options  `repo` is "owner/name" on GitHub.
 * @returns {object}
 */
export function releaseManifest(manifest, { version, repo }) {
	if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version)) throw new Error(`Not a version: ${version}`);
	const base = `https://github.com/${repo}`;
	return {
		...manifest,
		version,
		esmodules: [BUNDLE_OUTFILE],
		url: base,
		manifest: `${base}/releases/latest/download/${RELEASE_ASSETS.manifest}`,
		download: `${base}/releases/download/v${version}/${RELEASE_ASSETS.zip}`
	};
}

/**
 * The CHANGELOG section for a version, as the release's notes.
 * @param {string} changelog  CHANGELOG.md's text.
 * @param {string} version
 * @returns {string} Empty when the version has no section.
 */
export function releaseNotes(changelog, version) {
	const sections = changelog.split(/^(?=## )/m);
	const section = sections.find((part) => part.match(/^## \[?v?([^\]\s]+)/)?.[1] === version);
	return section ? section.replace(/^## .*\n/, "").trim() : "";
}

/**
 * Lay out the release.
 * @param {{version: string, repo: string}} options
 */
export function layOutRelease({ version, repo }) {
	const manifest = JSON.parse(readFileSync(join(ROOT, "system.json"), "utf8"));
	const missing = [BUNDLE_OUTFILE, ...manifest.packs.map((pack) => pack.path)].filter((path) => !existsSync(join(ROOT, path)));
	if (missing.length) throw new Error(`Run npm run build and npm run pack first. Missing: ${missing.join(", ")}`);
	if (!releaseNotes(readFileSync(join(ROOT, "CHANGELOG.md"), "utf8"), version)) {
		throw new Error(`CHANGELOG.md has no "## [${version}]" section.`);
	}

	rmSync(RELEASE_DIR, { recursive: true, force: true });
	mkdirSync(RELEASE_DIR, { recursive: true });
	const copy = (path) => {
		mkdirSync(dirname(join(RELEASE_DIR, path)), { recursive: true });
		cpSync(join(ROOT, path), join(RELEASE_DIR, path), { recursive: true });
	};
	for (const path of RELEASE_FILES) copy(path);
	for (const pack of manifest.packs) copy(pack.path);
	copy(BUNDLE_OUTFILE);
	copy(`${BUNDLE_OUTFILE}.map`);
	writeFileSync(join(RELEASE_DIR, "system.json"), `${JSON.stringify(releaseManifest(manifest, { version, repo }), null, 2)}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
	const option = (name) => {
		const index = process.argv.indexOf(`--${name}`);
		return index < 0 ? undefined : process.argv[index + 1];
	};
	const version = option("version") ?? JSON.parse(readFileSync(join(ROOT, "system.json"), "utf8")).version;
	const repo = option("repo") ?? process.env.GITHUB_REPOSITORY ?? `PrinceWitherdick/${SYSTEM_ID}`;
	try {
		layOutRelease({ version, repo });
		console.log(`Laid out ${SYSTEM_ID} ${version} in ${RELEASE_DIR}.`);
	} catch (error) {
		console.error(error.message);
		process.exit(1);
	}
}
