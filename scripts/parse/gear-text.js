/**
 * Descriptions for the gear compendiums (scripts/parse/gear.js). The text is
 * written in our own words in packs/text, one entry per heading of the
 * book's item descriptions (p276–323), plus "§" rules sections. Each table
 * row is matched to its heading by name, with the overrides below where the
 * book names a model or item differently in its table and its description.
 * Pure functions over the parsed rows and that written text.
 */
import { caliberNumeral } from "../../module/rules/wealth.js";
import { stripMarks } from "./tables.js";
import { normalize } from "./text.js";

/**
 * Rows whose description the headings can't find by name, by table: each
 * pair is a name (the entry's name, a firearm's model, or "group: name" for
 * ammunition) or a pattern over it, and the heading its text is under in the
 * table's text files. The book's headings often name a model differently
 * from its table row.
 */
export const DESCRIPTION_OVERRIDES = Object.freeze({
	// Signal gear follows the general signals rules (p277).
	"4.9": [
		[/^(?:Jammer|Radar unit|Sonar unit|Receiver|Transceiver)\b/, "§ Signals and Jamming"],
		// The Reputation-only programs are among those the software entry lists (p276).
		[/^Software, /, "Computer Software"]
	],
	// The options of a miniature gear pick share its entry (p278).
	"4.10": [[/^(?:Ahead of its time|Battery life boost|Power Rating boost|Result cap boost|Upgraded)$/, "Gear Pick, Miniature"]],
	"4.11": [["Body double", "Bodies"], ["Cell phone dump", "Phone Dump"]],
	"4.14": [["Camouflage", "Camouflage Pattern"], ["Face cage kit", "Face Cage"], ["Face shield kit", "Face Shield"]],
	// Every poison pick is described in the one poison entry and its table (p288).
	"4.15": [[/^(?:Basic|Improved) poison\b/, "Poison"]],
	"4.18": [["Car, police cruiser", "Police Cruiser"], ["Van, ambulance", "Ambulance"]],
	// The tractor-trailer's entry covers its cab, trailers and options (p291).
	"4.19": [[/^(?:Tractor-trailer|Trailer)\b/, "Tractor-Trailer Cab"]],
	"4.21": [["Tilt-rotor", "Helicopter, Tilt-Rotor"], ["UAV, tilt-rotor", "Drone, Tilt-Rotor UAV (Unmanned Aerial Vehicle)"]],
	"4.22": [["Fighter, multi-role", "Fighter, Light Multi-Role"], ["Fighter, next-gen", "Fighter, Next-Generation"]],
	"4.23": [
		["UAV, close-range", "Drone, Close-Range UAV (Unmanned Aerial Vehicle)"],
		["UAV, mid-range", "Drone, Mid-Range UAV (Unmanned Aerial Vehicle)"],
		["UAV, high-endurance", "Drone, High-Endurance UAV (Unmanned Aerial Vehicle)"]
	],
	"4.29": [
		["Sabot", "Sabot, Bullets"],
		// Vehicle weapons share their type's text: "Artillery, 105mm" uses "Artillery Guns" (p297–300).
		[/^Artillery\b/, "Artillery Guns"],
		[/^Bomb\b/, "Bombs"],
		[/^Cannon\b/, "Cannons"],
		[/^Flamethrower\b/, "Flamethrowers"],
		[/^Gatling gun\b/, "Machine Guns"],
		[/^Grenade launcher\b/, "Grenade Launchers"],
		[/^Machine gun\b/, "Machine Guns"],
		[/^Missile launcher\b/, "Missile Launchers"],
		[/^Rocket launcher\b/, "Rocket Launchers"],
		[/^Torpedo\b/, "Torpedoes"]
	],
	"4.31": [["Quarterstaff", "Staff, Quarter"]],
	"4.34": [["Grenade, concussive (×3)", "Grenade, Concussion"]],
	"4.37": [["General Motors Liberator", "General Motors Liberator FP-45 (USA)"]],
	"4.38": [["SiG P210", "SiG-Sauer P210 (Germany/Switzerland)"]],
	"4.40": [
		["Smith & Wesson Bodyguard", "Smith & Wesson J-Frame Bodyguard (USA)"],
		["Smith & Wesson Chief’s Special", "Smith & Wesson J-Frame Chef’s Special (USA)"],
		["Smith & Wesson Ladysmith", "Smith & Wesson J-Frame LadySmith (USA)"]
	],
	"4.45": [
		[/^Steyr AUG (?:Para|Carbine)$/, "Steyr AUG (Austria)"],
		["RSA AKS-74U", "RSA AK-74U/AKS-74U-UBN (Russia)"],
		["H&K G3 SG/1", "H&K G3SG/1 (Germany)"]
	],
	"4.46": [
		["Lee-Enfield DeLisle Carbine", "Lee-Enfield SMLE DeLisle Carbine (UK)"],
		["Lee-Enfield No. 1 Mk. 3", "Lee-Enfield SMLE Number 1 Mark 3 (UK)"],
		["Lee-Enfield No. 2", "Lee-Enfield SMLE Number 2 (UK)"],
		["Lee-Enfield No. 4 Mk. 1", "Lee-Enfield SMLE Number 4 Mark I (UK)"],
		["Lee-Enfield No. 5", "Lee-Enfield SMLE Number 5 (UK)"],
		["Weatherby Mk. V", "Weatherby Mark V (USA)"],
		["FN Ultra-Ratio Commando II", "FN Ultra-Ratio UR Commando II (Belgium/France)"],
		["Mini-Hecate", "FN Ultra-Ratio Mini-Hecate (Belgium/France)"],
		["FN Hecate II", "FN Ultra-Ratio Hecate II (Belgium/France)"],
		["Mosin-Nagant M1891 Sniper", "Mosin-Nagant M1891 (Russia)"],
		["Remington Model 700", "Remington 700 (USA)"],
		["Springfield Armory M1903A4", "Springfield Armory M1903 (USA)"]
	],
	"4.48": [[/^Remington Model 870P?$/, "Remington 870/870P (USA)"]],
	"4.49": [["Benelli M1 Practical", "Benelli Super 90 M1 Practical (Italy)"], ["Benelli M1 Tactical", "Benelli Super 90 M1 Tactical (Italy)"]],
	"4.56": [["Soltam Commando", "Soltam C-03 (Israel)"]],
	"4.57": [["Milkor MGL Mk. 1", "Milkor MGL Mk. I (South Africa)"]],
	"4.59": [[/^Bofors AT4 /, "Bofors AT4/AT4 CS (Sweden)"]],
	"4.60": [
		// The melee version of the custom grip is the custom handle (p317).
		["Melee and Hurled Weapon Upgrades: Custom grip", "Custom Handle"],
		["Detailing kit", "Detailing Upgrade"],
		["Ammunition, hot-loaded", "Hot Load Upgrade"],
		["Ammunition, subsonic", "Subsonic Upgrade"],
		["Bayonet lug + bayonet", "Bayonet Lug"],
		["Full auto, kit", "Full Auto Upgrade"],
		["Full auto, adjustment", "Full Auto Adjustment"],
		[/^Muzzle brake\b/, "Muzzle Brake, Removable"],
		["Stock kit, fixed", "Stock Upgrade, Fixed"],
		["Stock kit, folding", "Stock Upgrade, Folding"],
		["Stock kit, synthetic", "Stock Upgrade, Synthetic"]
	],
	"4.61": [
		["Det cord, 1 ft. (×3)", "Detonating (“Det”) Cord"],
		["Detonator, blasting cap (electric) (×3)", "Blasting Cap, Electric"],
		["Detonator, blasting cap, non-electric (×3)", "Blasting Cap, Non-Electric"],
		["Detonator, underwater fuse (×3)", "Detonator, Fuse (Non-Electric)"],
		["Detonator, pressure (booby trap) (×3)", "Detonator, Pressure (Booby Trap, Non-Electric)"],
		["Detonator, tripwire (booby trap) (×3)", "Detonator, Tripwire (Booby Trap, Non-Electric)"]
	],
	"4.62": [
		["Handgun, Rifle, SMG, and Machine Gun Ammunition (Bullets): Sabot", "Sabot, Bullets"],
		["Shotgun Ammunition (Shells): Sabot", "Sabot, Shells"],
		// The reloads only the launchers' footnotes give (M119; scripts/parse/gear.js EXTRA_AMMUNITION).
		[/^Launcher Reloads: Missiles\b/, "§ Missile Reloads"],
		[/^Launcher Reloads: Extra grenade\b/, "§ Underbarrel Grenades"],
		[/^Launcher Reloads: Reloads\b/, "§ Vehicle Weapon Reloads"]
	]
});

/**
 * The overriding heading for an entry, if any.
 * @param {string} table
 * @param {string[]} names What the entry is known by, most specific first.
 * @returns {string}
 */
export function overrideFor(table, names) {
	for (const [pattern, heading] of DESCRIPTION_OVERRIDES[table] ?? []) {
		if (names.some((name) => (typeof pattern === "string" ? pattern === name : pattern.test(name)))) return heading;
	}
	return "";
}

/**
 * Everything a heading can be matched by: its name as written, without a
 * trailing parenthetical ("(USA)", "(partial armor)"), the abbreviation in
 * one ("(FMJ)"), without a trailing range of grades ("I–III"), and each
 * model a slash separates ("Glock 17/17L").
 * @param {string} heading
 * @returns {string[]} Keys to compare (see compareKey).
 */
export function headingKeys(heading) {
	const base = lowerName(heading.replace(/^§\s*/, ""));
	const out = [];
	const add = (value) => addKey(out, value);
	add(base);
	let stripped = base;
	while (/\s\([^()]*\)$/.test(stripped)) stripped = stripped.replace(/\s\([^()]*\)$/, "");
	add(stripped);
	// "WP (White Phosphorus)" and "Full Metal Jacket (FMJ)" go by either name; "(helmet)" is only a type.
	const inner = /\(([^()]*)\)$/.exec(normalize(heading))?.[1];
	if (inner && /^[A-Z]/.test(inner)) add(lowerName(inner));
	add(stripped.replace(/\s+[ivx]+(?:[–-][ivx]+)?$/, ""));
	for (const value of [...out]) for (const alternative of slashAlternatives(value)) add(alternative);
	return out.map(compareKey).filter((value, index, all) => value && all.indexOf(value) === index);
}

/**
 * Everything a row's name can be matched by, most exact first: as printed,
 * without parentheticals, without the qualifier after a comma ("Bug, audio"
 * is a bug), turned around ("Sight, red dot" is a red dot sight), plural or
 * singular, and each alternative a slash separates.
 * @param {string} name
 * @returns {string[]}
 */
export function nameKeys(name) {
	const base = lowerName(name);
	const out = [];
	const add = (value) => addKey(out, value);
	add(base);
	const noParens = base.replace(/\s*\([^()]*\)?/g, "").replace(/\s+/g, " ").trim();
	add(noParens);
	const noGrade = (value) => value.replace(/\s+[ivx]+$/, "");
	add(noGrade(noParens));
	const [first, ...rest] = noParens.split(",");
	add(first);
	add(noGrade(first));
	if (rest.length) add(`${rest.join(",").trim()} ${first.trim()}`);
	for (const value of [...out]) {
		add(plural(value));
		add(singular(value));
	}
	for (const value of [...out]) for (const alternative of slashAlternatives(value)) add(alternative);
	return out.map(compareKey).filter((value, index, all) => value && all.indexOf(value) === index);
}

/** Lower case, straight quotes, no footnote marks, "(×4)" or quotation marks. */
function lowerName(text) {
	return normalize(stripMarks(text)).toLowerCase()
		.replace(/["“”]/g, "")
		.replace(/\s*\(×[^)]*\)/g, "")
		.replace(/\s+,/g, ",")
		.replace(/\s+/g, " ")
		.trim();
}

function addKey(list, value) {
	const clean = String(value ?? "").replace(/[,.\s]+$/, "").trim();
	if (clean && !list.includes(clean)) list.push(clean);
}

/** Hyphens and slashes as spaces, so "flash/bang" meets "Flash-Bang". */
function compareKey(value) {
	return value.replace(/[-/]/g, " ").replace(/\s+/g, " ").trim();
}

function plural(value) {
	if (/[^aeiou]y$/.test(value)) return value.replace(/y$/, "ies");
	if (/(?:s|x|ch|sh)$/.test(value)) return `${value}es`;
	return `${value}s`;
}

function singular(value) {
	if (/ies$/.test(value)) return value.replace(/ies$/, "y");
	if (/(?:s|x|ch|sh)es$/.test(value)) return value.replace(/es$/, "");
	if (/[^s]s$/.test(value)) return value.replace(/s$/, "");
	return value;
}

/**
 * The alternatives a slash separates, each completed from the first: "walther
 * pp/ppk" gives "walther pp" and "walther ppk".
 */
function slashAlternatives(value) {
	if (!value.includes("/")) return [];
	const parts = value.split("/").map((part) => part.trim()).filter(Boolean);
	if (parts.length < 2) return [];
	const words = parts[0].split(" ");
	const stem = words.slice(0, -1).join(" ");
	return [parts[0], ...parts.slice(1).map((part) => (part.split(" ")[0] === words[0] || !stem ? part : `${stem} ${part}`))];
}

/**
 * The written text, indexed for matching. Each heading keeps the file it's
 * in and the "§" section it sits under, which scopes a match when two
 * sections share a name (a flamethrower and a rocket launcher are both a
 * "U.S. Arsenal M9A1").
 * @param {Map<string, Record<string, string>>} texts From readText().
 */
export function textIndex(texts) {
	const byKey = new Map();
	const byHeading = new Map();
	for (const [file, entries] of texts) {
		let section = "";
		Object.keys(entries).forEach((heading, order) => {
			const isSection = heading.startsWith("§");
			if (isSection) section = heading;
			const record = { file, heading, section: isSection ? heading : section, isSection, order, html: entries[heading] };
			byHeading.set(`${file}:${heading}`, record);
			headingKeys(heading).forEach((key, rank) => {
				if (!byKey.has(key)) byKey.set(key, []);
				byKey.get(key).push({ ...record, rank });
			});
		});
	}
	return { byKey, byHeading, texts };
}

/**
 * The heading a row's text is under, or null.
 * @param {ReturnType<typeof textIndex>} index
 * @param {string} name The entry's name (a firearm's model).
 * @param {object} options
 * @param {string[]} options.files The table's text files.
 * @param {string} [options.scope] A "§" section to prefer.
 * @param {string} [options.override] A heading named outright.
 * @returns {object|null}
 */
export function findText(index, name, { files, scope = "", override = "" }) {
	if (override) {
		for (const file of files) {
			const record = index.byHeading.get(`${file}:${override}`);
			if (record) return record;
		}
		throw new Error(`Description override "${override}" for "${name}" isn't a heading in ${files.join(", ")}.`);
	}
	for (const key of nameKeys(name)) {
		const candidates = (index.byKey.get(key) ?? []).filter((record) => files.includes(record.file));
		if (!candidates.length) continue;
		candidates.sort((a, b) => (b.section === scope) - (a.section === scope) || a.isSection - b.isSection || a.rank - b.rank
			|| files.indexOf(a.file) - files.indexOf(b.file) || a.order - b.order);
		return candidates[0];
	}
	return null;
}

/** A section heading as shown in a description: "§ Rocket Launchers" is "Rocket Launchers". */
const sectionTitle = (heading) => heading.replace(/^§\s*/, "");

/**
 * An entry's description: its own text, then the rules sections that apply
 * to it, each under its heading. With no text found, a sentence made from
 * the entry's own data.
 * @returns {{html: string, heading: string|null}}
 */
export function describe(index, entry) {
	const config = entry.config;
	let own;
	if (entry.type === "ammunition") {
		// Ammunition text is by type: "30mm high explosive" and "High explosive ammo" are both high explosive.
		const name = (entry.row?.name ?? entry.name).replace(/\s+ammo$/i, "");
		const override = overrideFor(config.id, [`${entry.group}: ${name}`, name]);
		const words = name.split(" ");
		for (let start = 0; start < words.length && !own; start++) {
			own = findText(index, words.slice(start).join(" "), { files: config.text, override: start ? "" : override });
		}
	} else {
		const matchName = entry.model ?? entry.name;
		const override = overrideFor(config.id, [`${entry.group}: ${entry.name}`, entry.name, matchName]);
		own = findText(index, matchName, { files: config.text, scope: config.scope, override });
	}
	const sections = [...(config.section ?? [])];
	if (entry.type === "armor" && /\(sealed\)/i.test(entry.name)) sections.push("§ Sealed Armor");
	if (/^computer(?!\s+software)/i.test(entry.name)) sections.push("§ Computers");
	if (/software/i.test(entry.name)) sections.push("§ Software");
	const parts = [];
	if (own) parts.push(own.html);
	else parts.push(`<p>${generatedSentence(entry)}</p>`);
	for (const heading of sections) {
		if (own?.heading === heading) continue;
		const record = config.text.map((file) => index.byHeading.get(`${file}:${heading}`)).find(Boolean);
		if (!record) throw new Error(`No section "${heading}" for ${entry.name}.`);
		parts.push(`<h3>${sectionTitle(heading)}</h3>${record.html}`);
	}
	return { html: parts.join(""), heading: own ? `${own.file}: ${own.heading}` : null };
}

/** "A Caliber II service pistol." in our own words, from the row's table. */
export function generatedSentence(entry) {
	const noun = entry.noun ?? entry.config.noun;
	const article = /^[aeiou]/i.test(noun) ? "An" : "A";
	if (!entry.system.caliber || entry.caliberKey === "trailer") return `${article} ${noun} from the pick tables.`;
	if (entry.caliberKey === "rep") return `${article} ${noun} bought only with Reputation or Net Worth.`;
	return `A Caliber ${caliberNumeral(entry.system.caliber)} ${noun}.`;
}
