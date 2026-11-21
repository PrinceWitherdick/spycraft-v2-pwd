/**
 * Run the whole smoke suite quickly: the batches split into groups (a single run of all of them
 * crashes Chromium), several groups at once, each in its own sandbox and Foundry server
 * (scripts/smoke.js). Then every failing test runs again by itself: one that passes alone is
 * reported as flaky, and only one that fails alone too fails the run.
 *
 *   npm run smoke:all                  every batch but animations and a11y, 2 groups at a time
 *   npm run smoke:all -- --jobs 3      more at once
 *   npm run smoke:all -- --group 12    at most 12 batches a group (default 18)
 *   npm run smoke:all -- --no-retry    report the group runs' failures as they are
 *   npm run smoke:all -- --full        the long sweeps over every entry (smoke.js --full)
 *   npm run smoke:all -- --modules sequencer,socketlib,autoanimations,JB2A_DnD5e   with animations
 *
 * It holds the lock folder SMOKE_LOCK (default SMOKE_ROOT + "-lock") while it runs, as parallel
 * sessions do by hand, and waits for it if another run holds it. Each group's output and results
 * go in .smoke/all/.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ROOT } from "./files.js";
import { SMOKE_ROOT } from "./sandbox.js";

const { values: args } = parseArgs({
	options: {
		jobs: { type: "string", default: "2" },
		group: { type: "string", default: "18" },
		"no-retry": { type: "boolean", default: false },
		full: { type: "boolean", default: false },
		modules: { type: "string" }
	}
});

const LOCK = process.env.SMOKE_LOCK ?? `${SMOKE_ROOT}-lock`;
const OUT = join(ROOT, ".smoke/all");
const SUITE = join(ROOT, "tests/foundry");
const jobs = Math.max(1, Number(args.jobs) || 2);
const perGroup = Math.max(1, Number(args.group) || 18);

/** The batches, longest file first, so the groups come out about even. */
function batches() {
	return readdirSync(SUITE)
		.filter((file) => file.endsWith(".smoke.js"))
		.filter((file) => args.modules || file !== "animations.smoke.js")
		// The accessibility audit only reports, and takes screenshots for minutes: run it on its own (docs/testing.md).
		.filter((file) => file !== "a11y.smoke.js")
		.map((file) => ({ name: file.slice(0, -".smoke.js".length), size: statSync(join(SUITE, file)).size }))
		.sort((a, b) => b.size - a.size);
}

/** Split the batches into groups of about equal size, each batch going to the lightest group yet. */
function groupsOf(list) {
	const groups = Array.from({ length: Math.ceil(list.length / perGroup) }, () => ({ batches: [], size: 0 }));
	for (const batch of list) {
		const group = groups.filter((each) => each.batches.length < perGroup).reduce((a, b) => (b.size < a.size ? b : a));
		group.batches.push(batch.name);
		group.size += batch.size;
	}
	return groups.map((group) => group.batches.sort());
}

/**
 * One smoke.js run, its output kept in a log rather than printed.
 * @returns {Promise<{code: number, results: object[], pageErrors: string[], log: string, out: string}>}
 */
function smoke(label, extra) {
	const out = join(OUT, label);
	rmSync(out, { recursive: true, force: true });
	mkdirSync(out, { recursive: true });
	const argv = ["scripts/smoke.js", "--out", join(".smoke/all", label), ...extra];
	if (args.modules) argv.push("--modules", args.modules);
	if (args.full) argv.push("--full");
	return new Promise((resolve) => {
		const child = spawn(process.execPath, argv, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
		let text = "";
		child.stdout.on("data", (chunk) => (text += chunk));
		child.stderr.on("data", (chunk) => (text += chunk));
		child.on("close", (code) => {
			const log = join(out, "output.log");
			writeFileSync(log, text);
			let results = [];
			let pageErrors = [];
			try {
				({ results = [], pageErrors = [] } = JSON.parse(readFileSync(join(out, "results.json"), "utf8")));
			} catch {
				// No results: the run broke before the suite finished (the output says why).
			}
			resolve({ code, results, pageErrors, log, out });
		});
	});
}

/** Run the tasks, at most `limit` at once, in order. */
async function pool(tasks, limit) {
	const outcomes = new Array(tasks.length);
	let next = 0;
	const worker = async () => {
		while (next < tasks.length) {
			const index = next++;
			outcomes[index] = await tasks[index]();
		}
	};
	await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker));
	return outcomes;
}

const seconds = (start) => `${Math.round((Date.now() - start) / 1000)}s`;

async function takeLock() {
	let told = false;
	for (;;) {
		try {
			mkdirSync(LOCK);
			return;
		} catch (error) {
			if (error.code !== "EEXIST") throw error;
			if (!told) console.log(`Waiting for another smoke run to finish (${LOCK})…`);
			told = true;
			await new Promise((resolve) => setTimeout(resolve, 10_000));
		}
	}
}

async function main() {
	const groups = groupsOf(batches());
	await takeLock();
	const start = Date.now();
	let real;
	let flaky = [];
	let broken;
	try {
		mkdirSync(OUT, { recursive: true });
		console.log(`${groups.length} groups, ${Math.min(jobs, groups.length)} at a time. Logs in ${OUT}`);
		const runs = await pool(groups.map((list, index) => async () => {
			const label = `group-${index + 1}`;
			const run = await smoke(label, ["--batch", list.join(",")]);
			const failed = run.results.filter((result) => !result.ok);
			const status = run.results.length
				? `${run.results.length - failed.length} passed, ${failed.length} failed${run.pageErrors.length ? `, ${run.pageErrors.length} page errors` : ""}`
				: `broke before its results (exit ${run.code})`;
			console.log(`  ${label} ${status} (${seconds(start)}) ${list.join(",")}`);
			return { label, list, run, failed };
		}), jobs);
		broken = runs.filter(({ run }) => !run.results.length || run.pageErrors.length || (run.code && !run.results.some((result) => !result.ok)));
		const failures = runs.flatMap(({ list, failed }) => failed.map((result) => ({ list, result })));
		if (args["no-retry"] || !failures.length) {
			real = failures;
		} else {
			console.log(`\nRunning the ${failures.length} failures again, each by itself…`);
			const retries = await pool(failures.map(({ list, result }, index) => async () => {
				const title = `${result.batch} > ${result.name}`;
				const again = await smoke(`retry-${index + 1}`, ["--batch", list.join(","), "--grep", title]);
				const passed = again.results.length > 0 && again.results.every((each) => each.ok);
				console.log(`  ${passed ? "flaky " : "FAILS "} ${title}`);
				return { list, result, passed, again };
			}), Math.min(jobs, 3));
			flaky = retries.filter((retry) => retry.passed);
			real = retries.filter((retry) => !retry.passed);
		}
	} finally {
		rmSync(LOCK, { recursive: true, force: true });
	}
	console.log(`\nDone in ${seconds(start)}: ${groups.length} groups.`);
	if (flaky.length) console.log(`\n${flaky.length} flaky (failed in a group, passed alone):\n${flaky.map(({ result }) => `  ${result.batch} > ${result.name}`).join("\n")}`);
	for (const { result } of real) console.log(`\n--- FAIL ${result.batch} > ${result.name}\n${result.error}`);
	for (const { label, run } of broken) console.log(`\n--- ${label} broke or logged page errors: see ${run.log}`);
	console.log(`\n${real.length} failed, ${flaky.length} flaky, ${broken.length} broken groups`);
	process.exit(real.length || broken.length ? 1 : 0);
}

if (!existsSync(SUITE)) throw new Error(`No suite at ${SUITE}`);
await main();
