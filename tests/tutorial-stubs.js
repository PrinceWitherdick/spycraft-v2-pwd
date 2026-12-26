/**
 * What the group tutorial's two tests share (tests/tutorial-group-run.test.js and tutorial-group-setup.test.js): a
 * stand-in for Foundry's hooks, and a wait for what the run has queued.
 */

/** @returns {{on: Function, once: Function, callAll: Function}} Foundry's Hooks, as far as the tutorial needs them. A listener is never taken away. */
export function hooksStub() {
	const hooks = new Map();
	const on = (name, listener) => hooks.set(name, [...(hooks.get(name) ?? []), listener]);
	return { on, once: on, callAll: (name, ...args) => (hooks.get(name) ?? []).forEach((listener) => listener(...args)) };
}

/**
 * Let everything queued settle.
 * @param {(task: () => unknown) => Promise<unknown>} stages The run's queue (module/actions/tutorial-world.js).
 */
export async function settled(stages) {
	for (let turn = 0; turn < 12; turn++) {
		await new Promise((resolve) => setTimeout(resolve));
		await stages(() => {});
	}
}
