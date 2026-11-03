/**
 * Copy the cross-class abilities' data (p42) into the Pointman's and Schemer's Cross-Class Ability, from the
 * classes they emulate (module/rules/cross-class.js). Run after changing one of those abilities' rules:
 *
 *   npm run cross-class            write packs/src/classes/pointman.json and schemer.json
 *   npm run cross-class -- --check report whether they're current, and fail if not
 *
 * tests/rules/feats/m72-cross-class.test.js fails while they lag behind.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { crossClassUpdate } from "../module/rules/cross-class.js";

const DIR = fileURLToPath(new URL("../packs/src/classes/", import.meta.url));
const check = process.argv.includes("--check");
const files = readdirSync(DIR).filter((file) => file.endsWith(".json"));
const docs = files.map((file) => ({ file, doc: JSON.parse(readFileSync(`${DIR}${file}`, "utf8")) }));
const classes = docs.map(({ doc }) => doc).filter((doc) => doc.type === "class");

let stale = 0;
for (const { file, doc } of docs) {
	const updated = crossClassUpdate(doc, classes);
	if (!updated) continue;
	stale++;
	console.log(`${check ? "Out of date" : "Updated"}: ${file}`);
	if (!check) writeFileSync(`${DIR}${file}`, `${JSON.stringify(updated, null, "\t")}\n`);
}
if (!stale) console.log("Cross-class abilities are current.");
if (check && stale) process.exitCode = 1;
