/**
 * The action-rule guard (M106): every `kind: "action"` rule in the compendium's classes, feats and other sources does
 * something beyond spending its use and posting "X used Y" (useFeatAction in module/actions/feat-rules.js). It carries a
 * generic field useFeatAction acts on, or a field a registerActionPart(...) call handles, or it's on the COUNTERS
 * allowlist below with the reason it's still only a counter.
 *
 * The premade agents (packs/src/agents) and sample NPCs (packs/src/npcs) are left out: their rules are copies of the
 * class and feat entries, refreshed by `npm run premades` and `npm run parse -- --only npcs`, and neither holds an
 * action rule of its own.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT } from "../../../scripts/files.js";

/** The fields useFeatAction acts on itself. */
const GENERIC = ["mark", "status", "finalAttack", "extraHalf", "gainDice", "ends"];

/**
 * Action rules that still only count uses, by rule key, with why. A later milestone removes the keys it handles; a key
 * listed here whose rules all have a handler fails the test.
 */
const COUNTERS = {
	// Left by M110, whose brief has only the Chance feats' reactions.
	jinx: "M126: a cheaper error activation for whoever activates it, which the card's error flow doesn't know yet",
	// M126: the long tail.
	sumUp: "M126: a personal Intel Phase, swapping gear picks and starting a session for one agent, needs new state",
	redHerrings: "M126: the system keeps no record of which checks examine the spoiled square",
	breakthrough: "M126: the Virtuoso's breakthrough",
	nimbleAcrobatics: "M126: the Raptor's acrobatics",
	safeHouse: "M126: a scenery stash",
	// Listed for M108 by M106, but no Strategy: each needs new state (M126), or is the GC's to play out.
	coldRead: "M126: the GC answers the questions; the target's dice to refuse need a budget",
	interceptCommunication: "M126: the next message to or from a place is the GC's to give",
	trueBeliever: "M126: a crowd's dispositions and synergy for Cha minutes need new state",
	doppelganger: "the GC: a persona's own character sheet is the table's to run",
	crowdControl: "the GC: what a crowd does with its orders is the GC's to play",
	switcheroo: "the GC: which cargo was a decoy is the player's story to tell"
};

/** Every .js file under a folder. */
const walk = (dir, ext) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
	const path = join(dir, entry.name);
	if (entry.isDirectory()) return walk(path, ext);
	return entry.name.endsWith(ext) ? [path] : [];
});

/** The fields registered as action parts in module/: `registerActionPart({ field: "x", … })` or a named part object. */
function registeredFields() {
	const fields = new Set();
	for (const file of walk(join(ROOT, "module"), ".js")) {
		const source = readFileSync(file, "utf8");
		for (const match of source.matchAll(/registerActionPart\(\s*\{[^}]*?field:\s*["'](\w+)["']/gs)) fields.add(match[1]);
		for (const match of source.matchAll(/registerActionPart\(\s*([A-Z_]+)\s*\)/g)) {
			const named = source.match(new RegExp(`${match[1]}\\s*=\\s*\\{[^}]*?field:\\s*["'](\\w+)["']`, "s"));
			if (named) fields.add(named[1]);
		}
	}
	return fields;
}

/**
 * The fields registered as reactions in module/ (`registerReaction({ fields: ["x", …], … })`), which
 * module/actions/feat-rules.js react hands on in place of the plain reaction: a shift, maneuver or turned damage, a
 * poison, healing or Smash, bonus dice, a cleave's step, and the Chance feats' miss, dodge die and discard.
 */
function reactionFields() {
	const fields = new Set();
	for (const file of walk(join(ROOT, "module"), ".js")) {
		const source = readFileSync(file, "utf8");
		for (const match of source.matchAll(/registerReaction\(\s*\{[^}]*?fields:\s*\[([^\]]*)\]/gs)) {
			for (const field of match[1].matchAll(/["'](\w+)["']/g)) fields.add(field[1]);
		}
	}
	return fields;
}

/** Every rule of a kind in the compendium's sources, nested ones included. */
function actionRules(kind = "action") {
	const found = [];
	const visit = (node, file) => {
		if (Array.isArray(node)) return node.forEach((entry) => visit(entry, file));
		if (!node || typeof node !== "object") return;
		if (node.kind === kind) found.push({ file, rule: node });
		for (const value of Object.values(node)) visit(value, file);
	};
	const packs = join(ROOT, "packs", "src");
	for (const file of walk(packs, ".json")) {
		const path = relative(packs, file).replaceAll("\\", "/");
		if (path.startsWith("agents/") || path.startsWith("npcs/")) continue;
		visit(JSON.parse(readFileSync(file, "utf8")), path);
	}
	return found;
}

describe("action rules (M106)", () => {
	const fields = registeredFields();
	const rules = actionRules();
	const handled = (rule) => GENERIC.some((field) => rule[field] !== undefined && rule[field] !== null && rule[field] !== false)
		|| [...fields].some((field) => rule[field] !== undefined && rule[field] !== null && rule[field] !== false);

	it("finds the registered parts and the action rules", () => {
		for (const field of ["hint", "orders", "temporaryFeat", "ownCount", "lend"]) expect(fields.has(field), field).toBe(true);
		expect(rules.length).toBeGreaterThan(100);
	});

	it("gives every action rule a handler, or a reason on the allowlist", () => {
		const bare = rules.filter(({ rule }) => !handled(rule) && !(rule.key in COUNTERS)).map(({ file, rule }) => `${file}: ${rule.id} (${rule.key})`);
		expect(bare).toEqual([]);
	});

	it("drops a key from the allowlist once its rules have handlers", () => {
		const stale = Object.keys(COUNTERS).filter((key) => {
			const listed = rules.filter(({ rule }) => rule.key === key);
			return !listed.length || listed.every(({ rule }) => handled(rule));
		});
		expect(stale).toEqual([]);
	});
});

describe("reactions that make no attack (M110)", () => {
	// Read once, outside the test's time limit, as the action rules are.
	const reactions = actionRules("reaction").filter(({ rule }) => rule.attack === false);

	it("give each a field react() acts on, so none only posts \"X used Y\"", () => {
		expect(reactions.length).toBeGreaterThan(15);
		const fields = [...reactionFields()];
		expect(fields).toEqual(expect.arrayContaining(["shift", "maneuver", "turnDamage", "poison", "heal", "smash", "gainDice", "forceMiss", "dodgeRoll", "discard"]));
		const bare = reactions.filter(({ rule }) => !fields.some((field) => rule[field] !== undefined && rule[field] !== null && rule[field] !== false))
			.map(({ file, rule }) => `${file}: ${rule.id}`);
		expect(bare).toEqual([]);
	});
});
