/**
 * `npm run a11y:report`: count what the accessibility batch measured (tests/foundry/a11y.smoke.js) into
 * Markdown tables, for the write-up C1 asks for (docs/plans/ui-style-audit.md).
 *
 *   npm run smoke -- --batch a11y        measure, into .smoke/ui-audit/
 *   npm run a11y:report                  .smoke/ui-audit/*.json -> .smoke/ui-audit/summary.md
 *   npm run a11y:report -- --in .smoke/x/ui-audit --out somewhere.md
 *
 * For each window, a table of findings counted in each mode and scheme, summed over its tabs; then the
 * narrowest usable width of each tab, the twenty worst cases with their screenshots, and the plan's
 * source counts beside what rendering found. Header controls and title text are Foundry's, not the
 * sheet's, and are left out. It judges nothing it wasn't given: the thresholds are WCAG 2.2 AA's and
 * the plan's type floor (THRESHOLDS in tests/foundry/a11y-audit.js).
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ROOT } from "./files.js";

const { values: args } = parseArgs({
	options: {
		in: { type: "string", default: ".smoke/ui-audit" },
		out: { type: "string" }
	}
});

const PLAYABLE = 12;
const FLOOR = 11;
const TARGET = 24;

/** The findings, each a test over one view's records. */
const FINDINGS = [
	{ label: "Text under 12px", of: (view) => view.text.filter((entry) => entry.size < PLAYABLE) },
	{ label: "Text under 11px", of: (view) => view.text.filter((entry) => entry.size < FLOOR) },
	{ label: "Text under its contrast ratio", of: (view) => view.text.filter((entry) => !entry.uncertain && entry.ratio < entry.needs) },
	{ label: "Text on an image or see-through ground (check by eye)", of: (view) => view.text.filter((entry) => entry.uncertain) },
	{ label: "Text faded by opacity", of: (view) => view.text.filter((entry) => entry.opacity < 1) },
	{ label: "Action controls that can't take focus", of: (view) => view.controls.filter((entry) => entry.action && !entry.focusable) },
	// A rail's closed tabs are out of the Tab order on purpose: the arrow keys move between them.
	{ label: "Controls Tab doesn't reach", of: (view) => view.controls.filter((entry) => !entry.reached && !(entry.role === "tab" && entry.tabIndex < 0)) },
	// A sheet's rail tabs and portrait are pressed by its script (scriptPress), not natively.
	{ label: "Controls Enter or Space can't press", of: (view) => view.controls.filter((entry) => !entry.press && !entry.scriptPress) },
	{ label: "Focused with no ring", of: (view) => view.order.filter((entry) => !entry.ring) },
	{ label: "Rings cut off by a box", of: (view) => view.order.filter((entry) => entry.clipped) },
	{ label: "Controls with no name", of: (view) => view.controls.filter((entry) => !entry.name) },
	{ label: "Icon controls with no name", of: (view) => view.controls.filter((entry) => entry.iconOnly && !entry.name) },
	{ label: "Targets under 24px", of: (view) => view.controls.filter((entry) => Math.min(entry.hitWidth, entry.hitHeight) < TARGET) },
	{ label: "Fields focused as they look hovered", of: (view) => view.fields.filter((entry) => entry.focusVsHover && !entry.focusVsHover.length) },
	{ label: "Focus traps", of: (view) => (view.trap ? [{ path: view.trap }] : []) }
];

/** A view's records less the window header's, which are Foundry's own. */
function ownView(view) {
	const own = (list) => list.filter((entry) => !entry.header);
	return { ...view, text: own(view.text), controls: own(view.controls), order: own(view.order) };
}

const column = (view) => (view.mode === "only" ? view.scheme : `${view.mode} ${view.scheme}`);
const cell = (value) => String(value).replace(/\|/g, "\\|");

function windowTable(name, views) {
	const columns = [...new Set(views.map(column))];
	const lines = [`### ${name}`, "", `| Finding | ${columns.join(" | ")} |`, `|---|${columns.map(() => "---:").join("|")}|`];
	for (const finding of FINDINGS) {
		const counts = columns.map((col) => views.filter((view) => column(view) === col).reduce((sum, view) => sum + finding.of(view).length, 0));
		lines.push(`| ${finding.label} | ${counts.join(" | ")} |`);
	}
	const measured = columns.map((col) => {
		const these = views.filter((view) => column(view) === col);
		return `${these.reduce((sum, view) => sum + view.text.length, 0)} / ${these.reduce((sum, view) => sum + view.controls.length, 0)}`;
	});
	lines.push(`| *Text / controls measured* | ${measured.join(" | ")} |`, "");
	// Widths are measured in the first scheme only; the others reuse them.
	const widths = views.filter((view) => view.narrowest && view.scheme === views[0].scheme);
	if (widths.length) {
		lines.push("| Tab | Mode | Opens at | Narrowest usable | What breaks next |", "|---|---|---:|---:|---|");
		for (const view of widths) {
			lines.push(`| ${view.tab} | ${view.mode} | ${view.width}px | ${view.narrowest.width}px | ${cell(view.narrowest.broke.slice(0, 2).join("; ") || "nothing, down to the limit")} |`);
		}
		lines.push("");
	}
	return lines;
}

/** Each measured case scored by how far it is from passing, for the worst-cases list. */
function cases(views) {
	const out = [];
	for (const view of views) {
		const where = { window: view.window, tab: view.tab, mode: view.mode, scheme: view.scheme, shot: view.shots[0] ?? "" };
		for (const entry of view.text) {
			if (!entry.uncertain && entry.ratio < entry.needs) out.push({ ...where, path: entry.path, what: `contrast ${entry.ratio}:1 (needs ${entry.needs}), ${entry.fg} on ${entry.bg}, “${entry.text}”`, score: entry.needs / entry.ratio });
			if (entry.size < PLAYABLE) out.push({ ...where, path: entry.path, what: `${entry.size}px text, “${entry.text}”`, score: PLAYABLE / entry.size });
		}
		for (const entry of view.controls) {
			const side = Math.min(entry.hitWidth, entry.hitHeight);
			if (side < TARGET && side > 0) out.push({ ...where, path: entry.path, what: `${entry.hitWidth}×${entry.hitHeight}px target (${entry.name || entry.tooltip || entry.tag})`, score: TARGET / side });
			if (entry.action && !entry.focusable) out.push({ ...where, path: entry.path, what: `${entry.tag} with data-action=${entry.action} can't take focus${entry.name ? "" : " and has no name"}`, score: entry.name ? 2 : 3 });
		}
	}
	return out;
}

function worst(all, count = 20) {
	const best = new Map();
	for (const entry of all) {
		const key = `${entry.window}|${entry.path}|${entry.what.replace(/ \d.*$/, "")}`;
		if (!best.has(key) || best.get(key).score < entry.score) best.set(key, entry);
	}
	return [...best.values()].sort((a, b) => b.score - a.score).slice(0, count);
}

/** Distinct elements (window, path and name) across every view, for comparing with the plan's source counts. */
function distinct(views, test) {
	return new Set(views.flatMap((view) => view.controls.filter(test).map((entry) => `${view.window}|${entry.path}|${entry.name}|${entry.action}`))).size;
}

function main() {
	const dir = join(ROOT, args.in);
	if (!existsSync(dir)) throw new Error(`Nothing measured in ${args.in}: run npm run smoke -- --batch a11y first.`);
	const files = readdirSync(dir).filter((file) => file.endsWith(".json")).sort();
	if (!files.length) throw new Error(`No records in ${args.in}.`);
	const windows = files.map((file) => JSON.parse(readFileSync(join(dir, file), "utf8")));
	const lines = [
		"# The Classic sheets' accessibility audit: measured counts",
		"",
		`Written by \`npm run a11y:report\` from ${files.join(", ")}, measured ${windows.map((entry) => entry.measured).sort()[0] ?? "?"}.`,
		"Each count sums a mode's and scheme's tabs, so an element on two tabs counts twice. Window headers are left out.",
		"Targets are raw boxes: WCAG 2.2's spacing and inline-text exceptions aren't applied, so read that row as an upper bound.",
		""
	];
	const allViews = [];
	for (const { window: name, views } of windows) {
		const own = views.map(ownView);
		allViews.push(...own);
		const method = new Set(own.map((view) => view.method));
		if (!method.has("keyboard")) lines.push(`> ${name} was focused by script, not by the keyboard: its rings may not show as a keyboard user sees them.`, "");
		lines.push(...windowTable(name, own));
	}
	lines.push("## The twenty worst cases", "", "| # | Window | Tab | Mode | Scheme | Where | What | Screenshot |", "|---:|---|---|---|---|---|---|---|");
	worst(cases(allViews)).forEach((entry, index) => {
		lines.push(`| ${index + 1} | ${entry.window} | ${entry.tab} | ${entry.mode} | ${entry.scheme} | \`${cell(entry.path)}\` | ${cell(entry.what)} | ${entry.shot} |`);
	});
	lines.push(
		"",
		"## The plan's source counts, rendered",
		"",
		"The plan counted markup; these count distinct rendered elements, across every tab and mode.",
		"",
		"| The plan said | Rendered |",
		"|---|---:|",
		`| 53 \`<a data-action>\` without an \`href\`, \`role\` or \`tabindex\` | ${distinct(allViews, (entry) => entry.tag === "a" && entry.action && !entry.focusable && !entry.role)} |`,
		`| 15 \`a.spycraft-icon\` with no \`aria-label\` | ${distinct(allViews, (entry) => entry.iconOnly && entry.tag === "a" && /spycraft-icon/.test(entry.path) && !entry.name)} |`,
		`| 11 actions on a \`span\`, \`img\`, \`li\` or the like | ${distinct(allViews, (entry) => entry.action && !/^(a|button|input|select|textarea)(\[|$)/.test(entry.tag))} |`,
		""
	);
	const out = args.out ? join(ROOT, args.out) : join(dir, "summary.md");
	writeFileSync(out, `${lines.join("\n")}\n`);
	console.log(`Wrote ${out}: ${windows.length} windows, ${allViews.length} views.`);
}

main();
