/**
 * Run the smoke suite quickly: the batches split into groups (a single run of all of them
 * crashes Chromium), several groups at once, each in its own sandbox and Foundry server
 * (scripts/smoke.js). Then the tests that failed run again, a group's together in a fresh sandbox and
 * any that fail there by themselves: one that passes is reported as flaky, and only one that fails
 * every time fails the run.
 *
 *   npm run smoke:all                  every batch but animations and a11y
 *   npm run smoke:all -- --changed     only the batches your changes since the last full run need
 *   npm run smoke:all -- --changed module/rules/wealth.js templates/item    the same, for those files or folders alone
 *   npm run smoke:all -- --jobs 3      how many groups at once (by default, what the free memory holds: 1 to 3)
 *   npm run smoke:all -- --group 12    at most 12 batches a group (default 18)
 *   npm run smoke:all -- --no-retry    report the group runs' failures as they are
 *   npm run smoke:all -- --full        the long sweeps over every entry (smoke.js --full)
 *   npm run smoke:all -- --modules sequencer,socketlib,autoanimations,JB2A_DnD5e   with animations
 *
 * The system is copied once, as the run starts, and every group and retry runs on that copy, so editing the
 * checkout doesn't change what the run tests. A run of every batch that finishes records what each batch runs
 * (scripts/smoke-select.js), which --changed reads, and every run records how long its batches took, which evens out
 * the next one's groups.
 *
 * It holds the lock folder SMOKE_LOCK (default SMOKE_ROOT + "-lock") while it runs, as parallel
 * sessions do by hand, and waits for it if another run holds it. Each group's output and results
 * go in .smoke/all/, what --changed reads in .smoke/last-full/ and the times in .smoke/times.json.
 */
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { freemem } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ROOT } from "./files.js";
import { SMOKE_ROOT, buildSystem, discardSandbox } from "./sandbox.js";
import { batchesFor, changedFiles } from "./smoke-select.js";

const { values: args, positionals: paths } = parseArgs({
	allowPositionals: true,
	options: {
		jobs: { type: "string" },
		group: { type: "string", default: "18" },
		changed: { type: "boolean", default: false },
		"no-retry": { type: "boolean", default: false },
		full: { type: "boolean", default: false },
		modules: { type: "string" }
	}
});
if (paths.length && !args.changed) throw new Error("Files are for --changed.");

const LOCK = process.env.SMOKE_LOCK ?? `${SMOKE_ROOT}-lock`;
const OUT = join(ROOT, ".smoke/all");
const LAST = join(ROOT, ".smoke/last-full");
const TIMES = join(ROOT, ".smoke/times.json");
// Beside the sandboxes rather than in SMOKE_ROOT, where every folder is a sandbox's: the system, and the sources of its
// packs, which are thousands of files no sandbox needs.
const COPY = `${SMOKE_ROOT}-system`;
const SYSTEM = join(COPY, "system");
const PACKS = join(COPY, "packs-src");
const perGroup = Math.max(1, Number(args.group) || 18);
/** What a group's Foundry and browser take, and what to leave the rest of the machine, in GB. Three ran well in 6.3 free. */
const GROUP_MEMORY = 1.4;
const SPARE_MEMORY = 2;
/** How long a test takes, for a batch no run has timed yet: the suite's average, by the size of its file. */
const SECONDS_PER_KB = 0.4;

const readJson = (path, otherwise) => {
	try {
		return JSON.parse(readFileSync(path, "utf8"));
	} catch {
		return otherwise;
	}
};

/** How many groups to run at once: as many as were asked for, or as the free memory holds. */
function jobsFor(groups) {
	if (args.jobs) return Math.max(1, Number(args.jobs) || 1);
	const room = Math.floor((freemem() / 1024 ** 3 - SPARE_MEMORY) / GROUP_MEMORY);
	return Math.min(groups, Math.max(1, Math.min(3, room)));
}

/** The batches wanted, each with how long it takes: as the last run timed it, or going by its file's size. */
function batches(wanted) {
	const times = readJson(TIMES, {});
	const suite = join(SYSTEM, "tests/foundry");
	return readdirSync(suite)
		.filter((file) => file.endsWith(".smoke.js"))
		.filter((file) => args.modules || file !== "animations.smoke.js")
		// The accessibility audit only reports, and takes screenshots for minutes: run it on its own (docs/testing.md).
		.filter((file) => file !== "a11y.smoke.js")
		.map((file) => ({ name: file.slice(0, -".smoke.js".length), size: statSync(join(suite, file)).size }))
		.filter(({ name }) => !wanted || wanted.includes(name))
		.map(({ name, size }) => ({ name, seconds: times[name] ?? (size / 1024) * SECONDS_PER_KB }))
		.sort((a, b) => b.seconds - a.seconds);
}

/** Split the batches into groups that take about as long, each batch going to the lightest group yet; longest first. */
function groupsOf(list) {
	const groups = Array.from({ length: Math.ceil(list.length / perGroup) }, () => ({ batches: [], seconds: 0 }));
	for (const batch of list) {
		const group = groups.filter((each) => each.batches.length < perGroup).reduce((a, b) => (b.seconds < a.seconds ? b : a));
		group.batches.push(batch.name);
		group.seconds += batch.seconds;
	}
	return groups.sort((a, b) => b.seconds - a.seconds).map((group) => group.batches.sort());
}

/** The smoke.js runs going, to be stopped with this one, and the sandboxes of those that have finished being deleted. */
const children = new Set();
const discarding = [];
/** How many runs have started: each looks for a port of its own, as two that found the same one at once both broke. */
let started = 0;

/** Delete what's left of a run, every sandbox it built. */
async function discardRoot(root) {
	if (!existsSync(root)) return;
	for (const name of readdirSync(root)) await discardSandbox(join(root, name));
	await rm(root, { recursive: true, force: true });
}

/**
 * One smoke.js run, its sandboxes in a folder of its own and its output kept in a log rather than printed, but for what can't wait.
 * @returns {Promise<{code: number, results: object[], pageErrors: string[], unfinished: string, log: string, out: string}>}
 */
function smoke(label, extra) {
	const out = join(OUT, label);
	rmSync(out, { recursive: true, force: true });
	mkdirSync(out, { recursive: true });
	const root = join(SMOKE_ROOT, label);
	const argv = ["scripts/smoke.js", "--out", join(".smoke/all", label), ...extra];
	if (args.modules) argv.push("--modules", args.modules);
	if (args.full) argv.push("--full");
	return new Promise((resolve) => {
		const child = spawn(process.execPath, argv, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, SMOKE_ROOT: root, SMOKE_SYSTEM: SYSTEM, SMOKE_DISCARD: "0", SMOKE_PORT: String(31000 + (started++ % 50) * 10) } });
		children.add(child);
		let text = "";
		const hear = (chunk) => {
			text += chunk;
			for (const line of String(chunk).split("\n")) if (/^The page (froze|crashed)|^Going on/.test(line)) console.log(`  ${label}: ${line}`);
		};
		child.stdout.on("data", hear);
		child.stderr.on("data", hear);
		child.on("close", (code) => {
			children.delete(child);
			discarding.push(discardRoot(root));
			const log = join(out, "output.log");
			writeFileSync(log, text);
			// No results: the run broke before the suite finished (the output says why).
			const { results = [], pageErrors = [], unfinished = "" } = readJson(join(out, "results.json"), {});
			resolve({ code, results, pageErrors, unfinished, log, out });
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
const title = (result) => `${result.batch} > ${result.name}`;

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

/** The batches --changed picks, said why, or null for every batch. */
function changedBatches() {
	if (!args.changed) return null;
	const coverage = readJson(join(LAST, "coverage.json"), null);
	if (!coverage) {
		console.log("No full run has recorded what its batches run yet, so every batch runs.");
		return null;
	}
	const wanted = paths.map((path) => path.replaceAll("\\", "/").replace(/\/$/, ""));
	const files = changedFiles(join(LAST, "system"), ROOT, wanted);
	const { batches: picked, why, all } = batchesFor({ coverage, kept: join(LAST, "system"), root: ROOT, files });
	console.log(`${files.length} files changed since the last full run${wanted.length ? ", of those named" : ""}:`);
	for (const file of files) console.log(`  ${file}${why.has(file) ? ` (${why.get(file).length} batches)` : ""}`);
	if (all) {
		console.log(`${all} can break any test, so every batch runs.`);
		return null;
	}
	return picked;
}

/** Keep how long each batch took, for the next run's groups. */
function recordTimes(runs) {
	const times = readJson(TIMES, {});
	const took = {};
	for (const { run } of runs) for (const { file, ms } of run.results) if (file) took[file] = (took[file] ?? 0) + ms / 1000;
	writeFileSync(TIMES, JSON.stringify({ ...times, ...took }, null, 1));
}

/** Keep what each batch runs, and the system it ran on, for --changed. */
function recordCoverage(runs) {
	const coverage = {};
	for (const { run } of runs) {
		for (const [batch, ran] of Object.entries(readJson(join(run.out, "coverage.json"), {}))) {
			if (batch !== "boot") coverage[batch] = ran;
			// Every group boots; what any of them ran counts.
			else for (const [path, spans] of Object.entries(ran)) (coverage.boot ??= {})[path] = [...new Set([...(coverage.boot[path] ?? []), ...spans])];
		}
	}
	rmSync(LAST, { recursive: true, force: true });
	mkdirSync(LAST, { recursive: true });
	cpSync(SYSTEM, join(LAST, "system"), { recursive: true, filter: (path) => !/[\\/]assets([\\/]|$)/.test(path.slice(SYSTEM.length)) });
	cpSync(PACKS, join(LAST, "system/packs/src"), { recursive: true });
	writeFileSync(join(LAST, "coverage.json"), JSON.stringify(coverage));
}

/**
 * Run the failures again: each group's together in a fresh sandbox, then each that failed again by itself.
 * @returns {Promise<object[]>} Each failure with whether it passed.
 */
async function retry(runs, jobs) {
	const groups = runs.filter(({ failed }) => failed.length);
	console.log(`\nRunning the ${groups.reduce((sum, { failed }) => sum + failed.length, 0)} failures again, ${groups.length} groups' worth…`);
	const again = (label, list, results) => {
		const file = join(OUT, `${label}.json`);
		writeFileSync(file, JSON.stringify(results.map(title)));
		return smoke(label, ["--batch", list.join(","), "--titles", file]);
	};
	const passedIn = (run, result) => run.results.some((each) => each.ok && title(each) === title(result));
	const together = (await pool(groups.map(({ label, list, failed }) => async () => {
		const run = await again(`retry-${label}`, list, failed);
		return failed.map((result) => ({ list, result, passed: passedIn(run, result), alone: failed.length === 1 }));
	}), jobs)).flat();
	const left = together.filter(({ passed, alone }) => !passed && !alone);
	await pool(left.map((entry, index) => async () => {
		entry.passed = passedIn(await again(`retry-alone-${index + 1}`, entry.list, [entry.result]), entry.result);
	}), jobs);
	for (const { passed, result } of together) console.log(`  ${passed ? "flaky " : "FAILS "} ${title(result)}`);
	return together;
}

async function main() {
	await takeLock();
	const stop = () => {
		for (const child of children) child.kill();
		rmSync(LOCK, { recursive: true, force: true });
		process.exit(1);
	};
	process.on("SIGINT", stop);
	process.on("SIGTERM", stop);
	const start = Date.now();
	let real = [];
	let flaky = [];
	let broken;
	try {
		const wanted = changedBatches();
		rmSync(COPY, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
		await buildSystem(SYSTEM);
		// What a whole run runs is kept for --changed, with the packs' sources for it to tell which entries changed. Modules
		// and full sweeps run other things.
		const whole = !wanted && !args.modules && !args.full;
		if (whole) cpSync(join(ROOT, "packs/src"), PACKS, { recursive: true });
		const list = batches(wanted);
		const groups = groupsOf(list);
		const jobs = jobsFor(groups.length);
		mkdirSync(OUT, { recursive: true });
		console.log(`${list.length} batches in ${groups.length} groups, ${jobs} at a time. Logs in ${OUT}`);
		const runGroup = async (names, label) => {
			const run = await smoke(label, ["--batch", names.join(","), ...(whole ? ["--coverage"] : [])]);
			const failed = run.results.filter((result) => !result.ok);
			const status = run.results.length
				? `${run.results.length - failed.length} passed, ${failed.length} failed${run.pageErrors.length ? `, ${run.pageErrors.length} page errors` : ""}${run.unfinished ? `, unfinished (${run.unfinished})` : ""}`
				: `broke before its results (exit ${run.code})`;
			console.log(`  ${label} ${status} (${seconds(start)}) ${names.join(",")}`);
			for (const result of failed) console.log(`    failed: ${title(result)}`);
			return { label, list: names, run, failed };
		};
		const runs = await pool(groups.map((names, index) => async () => {
			const first = await runGroup(names, `group-${index + 1}`);
			// A sandbox that broke (a locked folder, a server that never answered) says nothing about the tests: once more.
			if (!first.run.unfinished && first.run.results.length) return first;
			return runGroup(names, `group-${index + 1}-again`);
		}), jobs);
		broken = runs.filter(({ run }) => !run.results.length || run.unfinished || run.pageErrors.length || (run.code && !run.results.some((result) => !result.ok)));
		recordTimes(runs);
		if (runs.some(({ failed }) => failed.length)) {
			if (args["no-retry"]) real = runs.flatMap(({ failed }) => failed.map((result) => ({ result })));
			else {
				const retries = await retry(runs, jobs);
				flaky = retries.filter(({ passed }) => passed);
				real = retries.filter(({ passed }) => !passed);
			}
		}
		if (whole && !broken.length) recordCoverage(runs);
	} finally {
		await Promise.allSettled(discarding);
		rmSync(COPY, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
		rmSync(LOCK, { recursive: true, force: true });
	}
	console.log(`\nDone in ${seconds(start)}.`);
	if (flaky.length) console.log(`\n${flaky.length} flaky (failed in a group, passed on a retry):\n${flaky.map(({ result }) => `  ${title(result)}`).join("\n")}`);
	for (const { result } of real) console.log(`\n--- FAIL ${title(result)}\n${result.error}`);
	for (const { label, run } of broken) console.log(`\n--- ${label} broke or logged page errors: see ${run.log}`);
	console.log(`\n${real.length} failed, ${flaky.length} flaky, ${broken.length} broken groups`);
	process.exit(real.length || broken.length ? 1 : 0);
}

if (!existsSync(join(ROOT, "tests/foundry"))) throw new Error("No suite in tests/foundry");
await main();
