/**
 * Entry point for the in-Foundry smoke suite. scripts/smoke.js imports this in the page once the
 * game is ready, with the batches it found in tests/foundry/*.smoke.js; each registers its tests
 * on import.
 */
import { quickMoves } from "./dom.js";
import { runTests } from "./harness.js";

/** @param {{ batches: string[], grep?: string|null }} options */
export async function run({ batches, grep = null }) {
	quickMoves();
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
