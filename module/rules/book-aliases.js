/**
 * The names the Bag Full of Guns supplements describe their gear under, where
 * they differ from the gear's name in their tables (module/rules/books.js):
 * the importer looks an entry up by its name and these aliases
 * (module/importer/book-text.js wantedEntries; book-text.js findEntries). A
 * table's "KAC M110" is written up as "Knights Armament Co. M110 …", Red Heat
 * spells its maker two ways, and a sub-model shares its family's entry.
 *
 * Pure: no Foundry globals.
 */
import { nameAliases, sourcePage } from "./book-text.js";
import { sourceBook } from "./books.js";

/** @type {Readonly<Record<string, [RegExp, string[]][]>>} By book key: patterns over an entry's name, and the headings it goes by. */
export const BOOK_ALIASES = Object.freeze({
	"bfog-rifle": [
		[/^H&K XM29 OICW/, ["Heckler & Koch XM29 OICW/SABR", "Heckler & Koch XM29 OICW"]],
		[/^H&K XM8 Lightweight Modular Carbine/, ["Heckler & Koch XM8 Lightweight Modular Carbine System"]],
		[/^FN EGLM/, ["FN Enhanced Grenade Launcher Module"]],
		[/^XM26 LSS/, ["XM26 Lightweight Shotgun System"]],
		[/airburst programmable HE$/i, ["Airburst Programmable HE"]]
	],
	"bfog-red-heat": [
		[/^Tsniitochmash PSS Silent Pistol/, ["Tsniitochmach PSS Silent Pistol"]],
		[/^Tsniitochmash SPP-1M Underwater Pistol/, ["Tsniitochmach SPP-1M Underwater Pistol"]],
		[/^Tsniitochmash SR-2 Veresk/, ["Tsniitochmach SR-2 Veresk"]],
		[/^Tsniitochmash VSS Silent Sniping Rifle/, ["Tsiinotchmach VSS Silent Sniping Rifle"]],
		[/^Stechkin AP[SB]/, ["Stechkin APS and APB"]],
		[/^KBP OTs-38/, ["KBP OTs-38 Silent Revolver"]],
		[/^KBP PP-2000/, ["KBP PP-2000 PDW"]]
	],
	"bfog-gun": [
		[/^TDI KRISS XSMG/, ["Transformational Defense Industries KRISS XSMG"]],
		[/^KAC M110/, ["Knights Armament Co. M110 Semi-Automatic Sniper Rifle System"]],
		[/^Heckler & Koch HK416/, ["Heckler & Koch HK416 Assault Carbine"]],
		[/^Barrett REC7/, ["Barrett REC7 (M468) Assault Rifle"]],
		[/^MPS Auto Assault 12/, ["Military Police Systems, Inc. Auto Assault 12 Machine Shotgun"]],
		[/^Advanced Crew Served Weapon/, ["XM307/312 Advanced Crew Served Weapon"]],
		[/^Frag-12/, ["Frag-12 12 Gauge Shotgun Ammunition"]],
		[/^Taser XREP/, ["Taser XREP 12 Gauge Shotgun Ammunition"]],
		[/airburst programmable HE$/i, ["Airburst Programmable HE"]],
		[/^Camouflage frame/, ["Camouflaged Frame"]],
		[/^Dragon Skin/, ["Dragon Skin Armor"]],
		[/^Interceptor armor/, ["Interceptor Body Armor"]],
		[/^Boomerang ASDS/, ["Boomerang Acoustic Shooter Detection System"]],
		[/^Commander’s Digital Assistant/, ["Commander’s Digital Assistant"]]
	],
	"bfog-dragons-fury": [
		[/^NORINCO QSZ-92-9/, ["QSZ-92-9", "NORINCO QSZ-92 Pistol System"]],
		[/^NORINCO QSZ-92-5\.8/, ["QSZ-92-5.8", "NORINCO QSZ-92 Pistol System"]],
		[/^NORINCO NP42/, ["NP42", "NORINCO QSZ-92 Pistol System"]],
		[/^NORINCO QSW06/, ["QSW06", "NORINCO QSZ-92 Pistol System"]],
		[/^NORINCO Type 77/, ["NORINCO Type 77 and 77b Series Pistols"]],
		[/^Changfeng CF05/, ["Changfeng CF05 Heavy Submachine Gun"]],
		[/^Jianshe JS 9mm/, ["Jianshe JS 9mm Submachine Gun"]],
		[/^(Jianshe|NORINCO) QC[WQ]05/, ["Jianshe QCW05 Heavy Submachine Gun"]],
		[/^NORINCO Type 85/, ["NORINCO Type 85 Submachine Gun"]],
		[/^NORINCO QBU-88/, ["NORINCO QBU-88 Sniper Rifle"]],
		[/^(NORINCO M99|Poly Technologies Ltd\. M99b)/, ["NORINCO M99 and Poly Technologies Ltd. M99b Anti-Materiel Rifles"]],
		[/^NORINCO QBZ-03/, ["NORINCO QBZ-03 Assault Rifle"]],
		[/^Jianshe JS, /, ["JS Series Sniper Rifles"]],
		[/^QBB-95/, ["NORINCO QBB-95"]],
		[/^QJY-88/, ["NORINCO QJY-88"]],
		[/^Single-Shot Riot Gun/, ["38mm Single-Shot Riot Gun", "38mm Riot Gun Series"]],
		[/^Multiple-Shot Riot Gun/, ["38mm Multiple-Shot Riot Gun", "38mm Riot Gun Series"]],
		[/^Under-Barrel Riot Grenade Launcher/, ["38mm Under-Barrel Riot Grenade Launcher", "38mm Riot Gun Series"]],
		[/^QL[GL]91/, ["NORINCO QLG91 and QLL91 35mm Grenade Launchers"]],
		[/^QLB06/, ["Poly Technologies Ltd. QLB06 35mm Anti-Materiel Grenade Launcher"]],
		[/^QLT-89/, ["NORINCO QLT-89 Mortar"]],
		[/^3[58]mm (dye|stun|tear gas|rubber buckshot)$/, ["Riot Control Grenades"]],
		// Dragon's Fury writes nothing up for its lethal launcher rounds: Table 2 (p10) is all it gives them. The one place
		// its text names them is the weapon that fires them: the QLB06's paragraph lists the 35mm HE, HE-DP and HE-I
		// rounds, and the QLT-89's the 50mm rounds it takes (p6).
		[/^35mm HE(-DP|-I)?$/, ["Poly Technologies Ltd. QLB06 35mm Anti-Materiel Grenade Launcher"]],
		[/^50mm (high explosive|smoke|white phosphorous)$/, ["NORINCO QLT-89 Mortar"]]
	]
});

/**
 * The headings an entry of a book also goes by, besides its own name.
 * @param {string} book The book's key.
 * @param {string} name The entry's name.
 * @returns {string[]}
 */
export function bookAliases(book, name) {
	return (BOOK_ALIASES[book] ?? []).filter(([pattern]) => pattern.test(name)).flatMap(([, aliases]) => aliases);
}

/**
 * What the importer looks for in a book for a compendium entry (book-text.js findEntries), or null when the entry
 * cites none of the book's pages. The importer (module/importer/book-text.js) and scripts/book-audit.js both build
 * their entries with this.
 * @param {import("./books.js").Book} book
 * @param {string} pack The entry's pack.
 * @param {{_id: string, name: string, type: string, system?: {source?: string}}} doc The entry, or its index entry.
 * @returns {import("./book-text.js").EntryWanted|null}
 */
export function wantedEntry(book, pack, doc) {
	const source = doc.system?.source;
	const page = sourcePage(source);
	if (!page || sourceBook(source).key !== book.key) return null;
	const entry = { key: `${pack}.${doc._id}`, name: doc.name, page, type: doc.type };
	// The headings its book writes it up under go first, then the name's own variants (findEntries' default).
	const headings = bookAliases(book.key, doc.name);
	if (headings.length) entry.aliases = [...headings, ...nameAliases(doc.name, doc.type)];
	return entry;
}
