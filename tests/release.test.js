import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TEST_MACROS } from "../module/test-macros.js";
import { BUNDLE_OUTFILE } from "../scripts/bundle.js";
import { ROOT, systemFile } from "../scripts/files.js";
import { RELEASE_ASSETS, RELEASE_FILES, releaseManifest, releaseNotes } from "../scripts/release.js";

const manifest = JSON.parse(readFileSync(join(ROOT, "system.json"), "utf8"));
const changelog = readFileSync(join(ROOT, "CHANGELOG.md"), "utf8");
const repo = "owner/name";

/** Whether a path the system serves is inside what a release copies. */
const shipped = (path) => [...RELEASE_FILES, BUNDLE_OUTFILE, ...manifest.packs.map((pack) => pack.path)]
	.some((root) => path === root || path.startsWith(`${root}/`));

describe("the checkout's manifest (system.json)", () => {
	it("links the project, its latest release, license, readme, issues and changelog", () => {
		for (const field of ["url", "manifest", "download", "license", "readme", "bugs", "changelog"]) {
			expect(manifest[field], field).toMatch(/^https:\/\/github\.com\//);
		}
		expect(manifest.manifest).toBe(`${manifest.url}/releases/latest/download/${RELEASE_ASSETS.manifest}`);
		expect(manifest.download).toBe(`${manifest.url}/releases/latest/download/${RELEASE_ASSETS.zip}`);
	});

	it("loads the unbundled entry, so a checkout needs no build", () => {
		expect(manifest.esmodules).toEqual(["spycraft.js"]);
	});
});

describe("releaseManifest", () => {
	const released = releaseManifest(manifest, { version: "1.2.3", repo });

	it("sets the version, loads the bundle, and pins the download to its tag", () => {
		expect(released.version).toBe("1.2.3");
		expect(released.esmodules).toEqual([BUNDLE_OUTFILE]);
		expect(released.url).toBe("https://github.com/owner/name");
		expect(released.manifest).toBe("https://github.com/owner/name/releases/latest/download/system.json");
		expect(released.download).toBe("https://github.com/owner/name/releases/download/v1.2.3/system.zip");
	});

	it("keeps everything else, and leaves the checkout's manifest alone", () => {
		expect(released.packs).toEqual(manifest.packs);
		expect(released.styles).toEqual(manifest.styles);
		expect(released.id).toBe(manifest.id);
		expect(manifest.esmodules).toEqual(["spycraft.js"]);
	});

	it("refuses what isn't a version", () => {
		expect(() => releaseManifest(manifest, { version: "v1.2.3", repo })).toThrow();
		expect(() => releaseManifest(manifest, { version: "1.2", repo })).toThrow();
		expect(releaseManifest(manifest, { version: "1.0.0-beta.1", repo }).version).toBe("1.0.0-beta.1");
	});
});

describe("what a release ships", () => {
	it("holds every file the manifest names", () => {
		const named = [...manifest.styles, ...manifest.languages.map((lang) => lang.path)];
		for (const path of named) expect(shipped(path), path).toBe(true);
		for (const path of RELEASE_FILES) expect(existsSync(join(ROOT, path)), path).toBe(true);
	});

	it("keeps the test macros and the modules they import, and leaves out the smoke suite and pack sources", () => {
		for (const macro of TEST_MACROS) {
			const file = systemFile(macro.src).slice(ROOT.length + 1).replaceAll("\\", "/");
			expect(shipped(file), file).toBe(true);
		}
		expect(shipped("module/config.js")).toBe(true);
		expect(shipped("tests/foundry/harness.js")).toBe(false);
		expect(shipped("packs/src/feats/alertness.json")).toBe(false);
	});
});

describe("releaseNotes", () => {
	const text = "# Changelog\n\nIntro.\n\n## [1.1.0]\n\n- New.\n\n## [1.0.0] - 2026-01-01\n\n### Fixed\n- Old.\n";

	it("returns a version's section without its heading", () => {
		expect(releaseNotes(text, "1.1.0")).toBe("- New.");
		expect(releaseNotes(text, "1.0.0")).toBe("### Fixed\n- Old.");
		expect(releaseNotes(text, "2.0.0")).toBe("");
	});

	it("finds CHANGELOG.md's Unreleased section until it's given a version", () => {
		expect(releaseNotes(changelog, "Unreleased")).toContain("M54");
	});
});
