/**
 * Entry point for the in-Foundry smoke suite. scripts/smoke.js imports this in the page once the
 * game is ready, with the batches it found in tests/foundry/*.smoke.js; each registers its tests
 * on import.
 */
import { quickMoves } from "./dom.js";
import { runTests, sweeps } from "./harness.js";

/** @param {{ batches: string[], grep?: string|null, full?: boolean }} options */
export async function run({ batches, grep = null, full = false }) {
	quickMoves();
	// A --grep can name any test of a sweep, so it registers them all; the grep still picks which run.
	sweeps.full = full || Boolean(grep);
	const broken = [];
	for (const name of batches) {
		try {
			await import(`./${name}.smoke.js`);
		} catch (error) {
			broken.push({ batch: name, name: "(loading the batch)", ok: false, error: error?.stack ?? String(error), ms: 0, dialogs: [] });
		}
	}
	const results = [...broken, ...await runTests({ grep })];
	return { passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results };
}
