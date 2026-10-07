/**
 * Write each compendium back out to JSON in packs/src/<name>, to keep changes
 * made inside Foundry. Entries whose only changes are timestamps are left as
 * they are. Run with Foundry closed or at the Setup screen.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { extractPack } from "@foundryvtt/foundryvtt-cli";

const root = join(import.meta.dirname, "..");
const { packs = [] } = JSON.parse(readFileSync(join(root, "system.json"), "utf8"));

/** A new entry's file, named after it, such as combat-instincts.json. */
const slug = (entry) => entry.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/**
 * The source files already in a pack's folder, by document id.
 * @param {string} dir
 * @returns {Map<string, string>}
 */
function filesById(dir) {
	const files = new Map();
	if (!existsSync(dir)) return files;
	for (const file of readdirSync(dir).filter((name) => name.endsWith(".json"))) {
		const { _id } = JSON.parse(readFileSync(join(dir, file), "utf8"));
		if (_id) files.set(_id, file);
	}
	return files;
}

/**
 * Name each entry's file. An entry goes back to the file it came from, since
 * parse names some its own way (folder-*.json, or a Strategy's conflict
 * first). A new one is named after it, with its id when that name is taken.
 * @param {string} dir
 * @returns {(entry: object) => string}
 */
function fileNamer(dir) {
	const known = filesById(dir);
	const taken = new Set(known.values());
	return (entry) => {
		if (known.has(entry._id)) return known.get(entry._id);
		let file = `${slug(entry)}.json`;
		if (taken.has(file)) file = `${slug(entry)}-${entry._id}.json`;
		taken.add(file);
		return file;
	};
}

for (const pack of packs) {
	const dest = join(root, "packs/src", pack.name);
	await extractPack(join(root, pack.path), dest, {
		log: true,
		omitVolatile: true,
		transformName: fileNamer(dest)
	});
}

process.exit(0);
