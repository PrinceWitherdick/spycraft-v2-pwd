/**
 * `npm run wiki:shots`: take the wiki's screenshots (wiki/shots.json) into wiki/images/.
 *
 *   npm run wiki:shots                    every picture
 *   npm run wiki:shots -- --only a,b      just these
 *   npm run wiki:shots -- --headed        watch it in a browser window
 *
 * It runs in the smoke suite's sandbox (scripts/sandbox.js), as scripts/premades.js does: a
 * throwaway Foundry with the system and a fresh world, joined as the Gamemaster in Chromium. No
 * book is ever loaded there, so the pictures show only the system's own text and art.
 * tests/foundry/wiki-shots.js sets up each picture in the page and says which part of the screen
 * to take; this script takes it and saves it as webp, in each of wiki.js's SCHEMES (light alone).
 * The first scheme is set before any picture, since a dialog keeps the scheme it opened in (its
 * theme class comes from module/dialogs.js). Each picture is set up once and taken in every
 * scheme: switching restyles the open windows in place (core's Game#configureUI swaps the body's
 * theme class, which every window without a theme of its own follows). A full run also deletes
 * pictures that shots.json no longer lists.
 *
 * Run with the smoke lock held (docs/testing.md), since it starts a sandbox like a smoke run.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { SYSTEM_ID } from "../module/system-id.js";
import { ROOT } from "./files.js";
import { withSandbox } from "./sandbox.js";
import { SCHEMES, WIKI, imageFile, readShots } from "./wiki.js";

const IMAGES = join(WIKI, "images");
/**
 * The README's pictures: taken with the wiki's, in its first scheme, into docs/images/ (which git keeps, since
 * GitHub shows the README from the repo). tests/foundry/wiki-shots.js sets them up like the rest.
 */
const README_IMAGES = join(ROOT, "docs", "images");
const README_SHOTS = ["readme-sheets", "readme-globe"];
/** A wider screen for a picture that needs it: the Classic record and the agent file side by side are 2160px. */
const VIEWPORTS = { "readme-sheets": { width: 2600, height: 1200 } };
const { values: args } = parseArgs({
	options: {
		only: { type: "string" },
		headed: { type: "boolean", default: false }
	}
});

/**
 * A PNG as webp, encoded by the browser so the script needs no image library.
 * @param {import("playwright-core").Page} page A blank page.
 * @param {Buffer} png
 * @returns {Promise<Buffer>}
 */
async function toWebp(page, png) {
	const url = await page.evaluate(async (base64) => {
		const image = new Image();
		image.src = `data:image/png;base64,${base64}`;
		await image.decode();
		const canvas = document.createElement("canvas");
		canvas.width = image.naturalWidth;
		canvas.height = image.naturalHeight;
		canvas.getContext("2d").drawImage(image, 0, 0);
		return canvas.toDataURL("image/webp", 0.9);
	}, png.toString("base64"));
	return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}

/**
 * Wait out what a change of scheme sets off: core redraws the canvas when uiConfig changes, whose
 * "Loading" notification sits over the picture until half a second after it's done, and the windows'
 * colours ease into the new scheme's. Settled is when neither has been seen for `quiet` ms. (The
 * canvas itself is hidden, and its redraw needn't finish: it may never in a sandbox.)
 * @param {import("playwright-core").Page} page
 */
async function settle(page, { quiet = 500, timeout = 30_000 } = {}) {
	const busy = () => page.evaluate(() => {
		if (document.querySelector("#notifications .progress")) return "the canvas's Loading notification";
		const easing = document.getAnimations().filter((animation) => animation instanceof CSSTransition && animation.playState === "running");
		return easing.length ? `${easing.length} CSS transitions (${easing.slice(0, 3).map((animation) => animation.transitionProperty).join(", ")})` : null;
	});
	const deadline = Date.now() + timeout;
	for (let since = Date.now(); Date.now() - since < quiet; await new Promise((resolve) => setTimeout(resolve, 50))) {
		const what = await busy();
		if (!what) continue;
		if (Date.now() > deadline) throw new Error(`${what} still going ${timeout / 1000}s after the scheme changed`);
		since = Date.now();
	}
}

async function main() {
	const wiki = readShots();
	const all = [...wiki, ...README_SHOTS.map((image) => ({ image, readme: true }))];
	const only = args.only?.split(",");
	const shots = only ? all.filter((shot) => only.includes(shot.image)) : all;
	if (only && shots.length !== only.length) throw new Error(`shots.json has no ${only.filter((name) => !shots.some((shot) => shot.image === name)).join(", ")}`);

	const failed = [];
	// Wide enough that the widest sheet clears the sidebar.
	const options = { headless: !args.headed, viewport: { width: 1800, height: 1200 }, consoleErrors: false };
	await withSandbox(options, async ({ page, browser, errors }) => {
		await page.evaluate(async (id) => {
			globalThis.wikiShots = await import(`/systems/${id}/tests/foundry/wiki-shots.js`);
			await globalThis.wikiShots.prepare();
		}, SYSTEM_ID);
		await page.evaluate((scheme) => globalThis.wikiShots.theme(scheme), SCHEMES[0]);
		await settle(page);
		const blank = await browser.newPage();
		mkdirSync(IMAGES, { recursive: true });
		mkdirSync(README_IMAGES, { recursive: true });
		const fileOf = (image, scheme) => README_SHOTS.includes(image) ? `${image}.webp` : imageFile(image, scheme);
		const fail = async (image, scheme, error) => {
			const file = fileOf(image, scheme);
			failed.push(file);
			console.error(`  FAIL ${file}: ${error.message}`);
			mkdirSync(join(ROOT, ".smoke"), { recursive: true });
			await page.screenshot({ path: join(ROOT, ".smoke", `shot-${image}.${scheme}.png`) }).catch(() => {});
		};
		for (const { image, readme } of shots) {
			const schemes = readme ? SCHEMES.slice(0, 1) : SCHEMES;
			let clip;
			try {
				if (VIEWPORTS[image]) {
					await page.setViewportSize(VIEWPORTS[image]);
					await settle(page);
				}
				clip = await page.evaluate((name) => globalThis.wikiShots.show(name), image);
			} catch (error) {
				for (const scheme of schemes) await fail(image, scheme, error);
			}
			for (const scheme of clip ? schemes : []) {
				try {
					await page.evaluate((scheme) => globalThis.wikiShots.theme(scheme), scheme);
					await settle(page);
					const png = await page.screenshot({ clip });
					const file = fileOf(image, scheme);
					writeFileSync(join(readme ? README_IMAGES : IMAGES, file), await toWebp(blank, png));
					console.log(`  ${file} (${clip.width}×${clip.height})`);
				} catch (error) {
					await fail(image, scheme, error);
				}
			}
			await page.evaluate((name) => globalThis.wikiShots.hide(name), image).catch(() => {});
			if (VIEWPORTS[image]) await page.setViewportSize(options.viewport);
		}
		if (errors.length) console.log(`Page errors:\n${errors.join("\n")}`);
		if (!only) {
			const listed = new Set(wiki.flatMap((shot) => SCHEMES.map((scheme) => imageFile(shot.image, scheme))));
			for (const file of readdirSync(IMAGES).filter((file) => !listed.has(file))) {
				rmSync(join(IMAGES, file));
				console.log(`  removed ${file}, which shots.json no longer lists`);
			}
		}
	}).catch(() => failed.push("(setup)"));
	const total = shots.reduce((sum, shot) => sum + (shot.readme ? 1 : SCHEMES.length), 0);
	console.log(`${total - failed.length} of ${total} screenshots taken${failed.length ? `; failed: ${failed.join(", ")}` : ""}.`);
	process.exit(failed.length ? 1 : 0);
}

await main();
