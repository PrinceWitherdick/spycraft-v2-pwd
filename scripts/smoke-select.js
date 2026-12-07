/**
 * Which smoke batches a change needs, for smoke:all -- --changed. A full run records which of the system's functions
 * each batch runs (smoke.js --coverage) and keeps the system as it was. A later change is read against that copy: the
 * batches that ran a changed function, and those whose templates, words, styles, packs or tests changed.
 *
 * Only the Gamemaster's page is recorded: what a player's page alone runs picks nothing by itself.
 *
 * It picks too many rather than too few. A change that nearly every batch runs picks nearly every batch, which is right:
 * it can break any of them.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import { SYSTEM_ID } from "../module/system-id.js";
import { SYSTEM_FILES } from "./files.js";

/** Run whatever the change: the system boots, every sheet draws, every window's layout holds. */
export const ALWAYS = Object.freeze(["boot", "documents", "layout"]);
/** What a stylesheet's change needs besides. */
const STYLES = Object.freeze(["classic-sheet", "hints", "minimize", "short-window"]);
/** What a compendium entry's change needs besides the tests that name the entry. */
const PACKS = Object.freeze(["catalog", "packs", "premades", "test-macros"]);
/** The suite's own machinery: a change to it can break any test. */
const MACHINERY = Object.freeze(["harness.js", "run.js", "dom.js"]);
/** A function this many of the batches run says nothing about which of them a change to its file's top needs. */
const COMMON = 0.5;

/** What a change may touch: what a sandbox holds but its pictures, and the packs' sources. */
const WATCHED = Object.freeze(SYSTEM_FILES.filter((path) => path !== "assets"));

/** Each line's first character, to turn offsets into lines. */
const lineStarts = (source) => [0, ...[...source.matchAll(/\n/g)].map((match) => match.index + 1)];

/** The files read already: a run asks for the same few hundred after every batch, and they don't change under it. */
const startsOf = new Map();

/** The 1-based line an offset is on. */
function lineOf(starts, offset) {
	let low = 0;
	let high = starts.length - 1;
	while (low < high) {
		const middle = (low + high + 1) >> 1;
		if (starts[middle] <= offset) low = middle;
		else high = middle - 1;
	}
	return low + 1;
}

/**
 * Add what a batch ran to the store: each of the system's files with the functions run in it, as "first-last" lines.
 * @param {Record<string, Record<string, string[]>>} store By batch, then file. Changed in place.
 * @param {string} batch
 * @param {object[]} scripts Profiler.takePreciseCoverage's result.
 * @param {string} base The folder the scripts were served from.
 */
export function addCoverage(store, batch, scripts, base) {
	const ran = store[batch] ??= {};
	for (const { url, functions } of scripts) {
		const path = new URL(url, "http://localhost").pathname.split(`/systems/${SYSTEM_ID}/`)[1];
		if (!path || !(path.startsWith("module/") || path === "spycraft.js")) continue;
		const full = join(base, path);
		if (!startsOf.has(full)) startsOf.set(full, existsSync(full) ? lineStarts(readFileSync(full, "utf8")) : null);
		const starts = startsOf.get(full);
		if (!starts) continue;
		const found = new Set(ran[path] ?? []);
		for (const { ranges: [range] } of functions) {
			if (range.count > 0) found.add(`${lineOf(starts, range.startOffset)}-${lineOf(starts, range.endOffset)}`);
		}
		ran[path] = [...found];
	}
}

/**
 * The lines of `before` that `after` changed, by the longest run of lines each end shares and, between them, the lines
 * `after` no longer has. A line only added counts as a change to the line it was added after.
 * @param {string} before
 * @param {string} after
 * @returns {number[]} 1-based.
 */
export function changedLines(before, after) {
	const old = before.split(/\r?\n/);
	const now = after.split(/\r?\n/);
	const changed = new Set();
	// Myers' shortest edit, over what the two ends don't share: files differ in a few hunks, so the search stays small.
	let top = 0;
	while (top < old.length && top < now.length && old[top] === now[top]) top++;
	let foot = 0;
	while (foot < old.length - top && foot < now.length - top && old[old.length - 1 - foot] === now[now.length - 1 - foot]) foot++;
	const a = old.slice(top, old.length - foot);
	const b = now.slice(top, now.length - foot);
	if (!a.length && !b.length) return [];
	const trace = [];
	let frontier = new Map([[1, 0]]);
	const most = a.length + b.length;
	search: for (let steps = 0; steps <= most; steps++) {
		trace.push(new Map(frontier));
		for (let k = -steps; k <= steps; k += 2) {
			let x = k === -steps || (k !== steps && (frontier.get(k - 1) ?? -1) < (frontier.get(k + 1) ?? -1)) ? frontier.get(k + 1) ?? 0 : (frontier.get(k - 1) ?? 0) + 1;
			let y = x - k;
			while (x < a.length && y < b.length && a[x] === b[y]) {
				x++;
				y++;
			}
			frontier.set(k, x);
			if (x >= a.length && y >= b.length) break search;
		}
	}
	let x = a.length;
	let y = b.length;
	for (let steps = trace.length - 1; steps > 0; steps--) {
		frontier = trace[steps];
		const k = x - y;
		const down = k === -steps || (k !== steps && (frontier.get(k - 1) ?? -1) < (frontier.get(k + 1) ?? -1));
		const beforeK = down ? k + 1 : k - 1;
		const beforeX = frontier.get(beforeK) ?? 0;
		const beforeY = beforeX - beforeK;
		while (x > beforeX && y > beforeY) {
			x--;
			y--;
		}
		// A line gone, or lines added after one.
		changed.add(Math.min(old.length, Math.max(1, top + (down ? beforeX : beforeX + 1))));
		x = beforeX;
		y = beforeY;
	}
	return [...changed].sort((one, other) => one - other);
}

const span = (text) => text.split("-").map(Number);

/** Each store's files, as batchesRunning reads them, by the store and then the file: the same few are asked of again and again. */
const spansOf = new WeakMap();

/**
 * The functions any batch ran in a file, each with the batches that did. The module's own "function", the whole file's,
 * is left out.
 * @param {Record<string, Record<string, string[]>>} coverage
 * @param {string} path
 * @returns {{range: number[], batches: Set<string>}[]}
 */
function functionsIn(coverage, path) {
	if (!spansOf.has(coverage)) spansOf.set(coverage, new Map());
	const files = spansOf.get(coverage);
	if (!files.has(path)) {
		const runners = new Map();
		for (const batch of Object.keys(coverage)) {
			for (const text of coverage[batch][path] ?? []) (runners.get(text) ?? runners.set(text, new Set()).get(text)).add(batch);
		}
		const spans = [...runners].map(([text, batches]) => ({ range: span(text), batches }));
		const last = Math.max(0, ...spans.map(({ range }) => range[1]));
		files.set(path, spans.filter(({ range: [from, to] }) => !(from === 1 && to >= last)));
	}
	return files.get(path);
}

/**
 * The batches that run a file's changed lines. A line belongs to the innermost function any batch ran over it; one in
 * no function (an import, a constant, the line a class names its templates on) to the batches that run something in
 * the file most batches don't.
 * @param {Record<string, Record<string, string[]>>} coverage
 * @param {string} path
 * @param {number[]} lines
 * @returns {Set<string>}
 */
export function batchesRunning(coverage, path, lines) {
	const batches = Object.keys(coverage).filter((name) => name !== "boot");
	const functions = functionsIn(coverage, path);
	const found = new Set();
	for (const line of lines) {
		const around = functions.filter(({ range: [from, to] }) => from <= line && line <= to).sort((one, other) => (one.range[1] - one.range[0]) - (other.range[1] - other.range[0]));
		if (around.length) {
			// Functions as small as the innermost: several may share its lines, as callbacks on one line do.
			const size = around[0].range[1] - around[0].range[0];
			for (const { range, batches: users } of around) if (range[1] - range[0] === size) for (const batch of users) found.add(batch);
			continue;
		}
		for (const { batches: all } of functions) {
			const users = [...all].filter((name) => name !== "boot");
			if (users.length <= batches.length * COMMON) for (const batch of users) found.add(batch);
		}
	}
	found.delete("boot");
	return found;
}

/** Every file under a folder, as paths from `base`. */
function filesUnder(base, path) {
	const full = join(base, path);
	if (!existsSync(full)) return [];
	if (!statSync(full).isDirectory()) return [path];
	return readdirSync(full, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesUnder(base, `${path}/${entry.name}`) : [`${path}/${entry.name}`]));
}

/** A file's words, or none when it isn't there. */
function read(base, path) {
	try {
		return readFileSync(join(base, path), "utf8");
	} catch (error) {
		if (error.code !== "ENOENT") throw error;
		return "";
	}
}

/**
 * The files that differ between the copy a full run kept and the checkout.
 * @param {string} kept
 * @param {string} root
 * @param {string[]} [wanted] The files or folders to read; every one when it's empty.
 * @returns {string[]}
 */
export function changedFiles(kept, root, wanted = []) {
	const asked = (file) => !wanted.length || wanted.some((path) => file === path || file.startsWith(`${path}/`));
	const both = (path, base) => filesUnder(base, path).filter((file) => !/\.(bak|png|webp|jpe?g|woff2?)$/.test(file));
	const system = WATCHED.flatMap((path) => [...new Set([...both(path, kept), ...both(path, root)])]);
	const packs = [...new Set([...both("packs/src", kept), ...both("packs/src", root)])];
	return [...system, ...packs].filter((path) => asked(path) && read(kept, path) !== read(root, path));
}

/** A flat map of an en.json's keys to its words. */
function flat(node, prefix = "", into = new Map()) {
	for (const [key, value] of Object.entries(node)) {
		const path = prefix ? `${prefix}.${key}` : key;
		if (value && typeof value === "object") flat(value, path, into);
		else into.set(path, value);
	}
	return into;
}

/**
 * The smoke batches in a system's tests/foundry, by name ("combat" for combat.smoke.js), in the folder's order.
 * @param {string} root The system's folder.
 * @returns {string[]}
 */
export function batchNames(root) {
	return readdirSync(join(root, "tests/foundry")).filter((file) => file.endsWith(".smoke.js")).map((file) => basename(file, ".smoke.js"));
}

/**
 * The batches a change needs.
 * @param {object} options
 * @param {Record<string, Record<string, string[]>>} options.coverage What each batch ran (addCoverage).
 * @param {string} options.kept The system as it was when that was recorded.
 * @param {string} options.root The checkout.
 * @param {string[]} options.files The files changed.
 * @returns {{batches: string[], why: Map<string, string[]>, all: string|null}} The batches, which each file picked, and
 *   the file that needs every batch, if one does.
 */
export function batchesFor({ coverage, kept, root, files }) {
	const names = batchNames(root);
	const tests = new Map(names.map((name) => [name, read(root, `tests/foundry/${name}.smoke.js`)]));
	const modules = filesUnder(kept, "module").filter((path) => path.endsWith(".js")).map((path) => {
		const source = read(kept, path);
		return { path, source, lines: source.split("\n") };
	});
	const templates = filesUnder(kept, "templates").map((path) => [path, read(kept, path)]);
	const why = new Map();
	const picked = new Set(ALWAYS.filter((name) => tests.has(name)));
	let all = null;
	const pick = (file, batches) => {
		const known = [...batches].filter((name) => tests.has(name));
		why.set(file, [...new Set([...(why.get(file) ?? []), ...known])]);
		for (const name of known) picked.add(name);
	};
	/** The batches that run the module lines a text is on. */
	const naming = (text) => modules.flatMap(({ path, source, lines }) => {
		if (!source.includes(text)) return [];
		return [...batchesRunning(coverage, path, lines.flatMap((line, index) => (line.includes(text) ? [index + 1] : [])))];
	});
	/** The batches that draw a template: those that run what names it, or a template that takes it as a partial. */
	const drawing = (path, seen = new Set()) => {
		if (seen.has(path)) return [];
		seen.add(path);
		const short = path.replace(/^templates\//, "");
		const found = [];
		const names = [`"${short}"`, `${short.replace(/\.hbs$/, "")}"`];
		for (const { path: file, source, lines: every } of modules) {
			if (!names.some((name) => source.includes(name))) continue;
			const lines = every.flatMap((line, index) => (names.some((name) => line.includes(name)) ? [index + 1] : []));
			// A list of partials names a template without drawing it: what draws it are the templates that take it.
			const partials = lines.map((line) => every[line - 1].match(/"(spycraft-[\w-]+)":\s*"/)?.[1]).filter(Boolean);
			for (const partial of partials) {
				for (const [other, text] of templates) if (text.includes(`{{> ${partial}`)) found.push(...drawing(other, seen));
			}
			if (partials.length < lines.length) found.push(...batchesRunning(coverage, file, lines));
		}
		return found;
	};
	/** Each changed template's, worked out once: a changed word may be in many templates, and a template in many words'. */
	const drawn = new Map();
	const drawingOf = (path) => drawn.get(path) ?? drawn.set(path, drawing(path)).get(path);
	for (const file of files) {
		if (file.startsWith("module/") || file === "spycraft.js") {
			pick(file, batchesRunning(coverage, file, changedLines(read(kept, file), read(root, file))));
			// A file with no record is new, or never ran: the tests that import it.
			if (!Object.values(coverage).some((ran) => ran[file])) pick(file, [...tests].filter(([, source]) => source.includes(basename(file))).map(([name]) => name));
		} else if (file.startsWith("templates/")) pick(file, drawingOf(file));
		else if (file.startsWith("styles/")) pick(file, STYLES);
		else if (file === "languages/en.json") {
			const [was, now] = [kept, root].map((base) => flat(JSON.parse(read(base, file) || "{}")));
			for (const key of new Set([...was.keys(), ...now.keys()])) {
				if (was.get(key) === now.get(key)) continue;
				pick(file, [...tests].filter(([, source]) => source.includes(key)).map(([name]) => name));
				pick(file, naming(`"${key}"`));
				for (const [path, text] of templates) if (text.includes(key)) pick(file, drawingOf(path));
			}
		} else if (file.startsWith("packs/src/")) {
			const entry = JSON.parse(read(root, file) || read(kept, file) || "{}");
			pick(file, [...PACKS, ...[...tests].filter(([, source]) => entry.name && source.includes(entry.name)).map(([name]) => name)]);
		} else if (file.startsWith("tests/foundry/")) {
			const name = basename(file);
			if (name.endsWith(".smoke.js")) pick(file, [basename(name, ".smoke.js")]);
			else if (MACHINERY.includes(name)) all ??= file;
			else if (name === "helpers.js") {
				// Its helpers by name: the batches that use one whose lines changed.
				const source = read(root, file).split("\n");
				const exported = [...new Set(changedLines(read(root, file), read(kept, file)).map((line) => {
					for (let at = line - 1; at >= 0; at--) {
						const found = source[at]?.match(/^export (?:async )?(?:function|const) (\w+)/);
						if (found) return found[1];
					}
					return null;
				}))];
				for (const helper of exported) pick(file, [...tests].filter(([, text]) => helper && new RegExp(`\\b${helper}\\b`).test(text)).map(([batch]) => batch));
			} else pick(file, [...tests].filter(([, source]) => source.includes(name)).map(([batch]) => batch));
		} else if (file.startsWith("tests/macros/")) pick(file, ["test-macros"]);
		else if (file === "system.json") all ??= file;
	}
	return { batches: all ? names : [...picked].sort(), why, all };
}
