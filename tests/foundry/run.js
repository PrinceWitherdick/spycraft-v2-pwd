/**
 * Entry point for the in-Foundry smoke suite. scripts/smoke.js imports this in the page once the
 * game is ready, with the batches it found in tests/foundry/*.smoke.js; each registers its tests
 * on import.
 */
import { quickMoves } from "./dom.js";
import { inFile, runTests, sweeps } from "./harness.js";

/** @param {{ batches: string[], grep?: string|null, titles?: string[]|null, skip?: string[], full?: boolean }} options */
export async function run({ batches, grep = null, titles = null, skip = [], full = false }) {
	quickMoves();
	// A --grep or a list of titles can name any test of a sweep, so it registers them all; it still picks which run.
	sweeps.full = full || Boolean(grep) || Boolean(titles);
	const broken = [];
	for (const name of batches) {
		inFile(name);
		try {
			await import(`./${name}.smoke.js`);
		} catch (error) {
			broken.push({ file: name, batch: name, name: "(loading the batch)", ok: false, error: error?.stack ?? String(error), ms: 0, dialogs: [] });
		}
	}
	const results = [...broken, ...await runTests({ grep, titles, skip })];
	return { passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results };
}
