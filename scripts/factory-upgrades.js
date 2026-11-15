/**
 * Copy the factory upgrades' rules into the weapons that come with them (M119): each weapon whose UPG quality names
 * upgrades from Table 4.60 (p304) gets their rules as its own, with ids `upg-<key>-<n>`, and its rulesVersion bumped
 * (module/rules/gear-rules.js factoryUpdate). A re-parse keeps them (GEAR_RULE_FIELDS). Run after changing one of those
 * upgrades' rules:
 *
 *   npm run factory-upgrades            write packs/src/weapons
 *   npm run factory-upgrades -- --check report whether they're current, and fail if not
 *
 * tests/rules/m119-weapons.test.js fails while they lag behind.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { factoryUpdate, factoryWeaponRules } from "../module/rules/gear-rules.js";

const WEAPONS = fileURLToPath(new URL("../packs/src/weapons/", import.meta.url));
const UPGRADES = fileURLToPath(new URL("../packs/src/upgrades/", import.meta.url));
const check = process.argv.includes("--check");

const read = (dir) => readdirSync(dir).filter((file) => file.endsWith(".json")).map((file) => ({ file, doc: JSON.parse(readFileSync(`${dir}${file}`, "utf8")) }));
const upgrades = new Map(read(UPGRADES).map(({ doc }) => doc).filter((doc) => doc.type === "upgrade").map((doc) => [doc.name, doc]));
const entryNamed = (name) => upgrades.get(name) ?? null;

let stale = 0;
const problems = [];
for (const { file, doc } of read(WEAPONS)) {
	if (doc.type !== "weapon") continue;
	const { missing, unknown } = factoryWeaponRules(doc, entryNamed);
	for (const name of missing) problems.push(`${doc.name}: no upgrade named "${name}"`);
	for (const phrase of unknown) problems.push(`${doc.name}: "${phrase}" names no upgrade`);
	const updated = factoryUpdate(doc, entryNamed);
	if (!updated) continue;
	stale++;
	console.log(`${check ? "Out of date" : "Updated"}: ${file}`);
	if (!check) writeFileSync(`${WEAPONS}${file}`, `${JSON.stringify(updated, null, "\t")}\n`);
}
for (const problem of problems) console.log(`  ${problem}`);
if (!stale) console.log("Factory upgrades are current.");
if (check && stale) process.exitCode = 1;
