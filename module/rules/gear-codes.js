/**
 * Readers for the codes the gear tables print (column key, p225–227): street
 * values, ammunition codes, qualities, error/threat ranges, Complexity, Size
 * and hands, weights, armor DR and resistances, and the vehicle columns.
 * Items store a column as the book prints it; these turn it into numbers
 * where a rule needs them. Pure functions with no Foundry dependency. Page
 * numbers are PDF page indexes (printed page + 2).
 */

/** Size categories by their table letter, smallest first, with Table 4.8's Damage save bonus (p226). */
export const SIZES = Object.freeze({
	N: { key: "nuisance", save: 0 },
	F: { key: "fine", save: 1 },
	D: { key: "diminutive", save: 2 },
	T: { key: "tiny", save: 3 },
	S: { key: "small", save: 4 },
	M: { key: "medium", save: 5 },
	L: { key: "large", save: 6 },
	H: { key: "huge", save: 7 },
	G: { key: "gargantuan", save: 8 },
	C: { key: "colossal", save: 10 },
	E: { key: "enormous", save: 12 },
	V: { key: "vast", save: 15 }
});

/** Size letters, smallest first, for comparing Sizes (Table 5.13, p347). */
export const SIZE_ORDER = Object.freeze(Object.keys(SIZES));

/** Ammunition code letters (p225, p321). */
export const AMMO_TYPES = Object.freeze({ M: "magazine", S: "supply", B: "belt", D: "drum" });

/**
 * Damage types an armor resists, by the code the tables print (p227). The
 * column key calls acid "AD", but Tables 4.13–4.14 print "AC".
 */
export const DAMAGE_TYPES = Object.freeze({
	AC: "acid", AD: "acid", BN: "bang", CD: "cold", CN: "contagion", EL: "electric", EX: "explosive", FA: "falling",
	FR: "fire", FL: "flash", HT: "heat", LA: "laser", VC: "vacuum"
});

/** Vehicle fuel types after the slash in R/F (p227). */
export const FUEL_TYPES = Object.freeze({
	A: "alcohol", B: "battery", D: "diesel", E: "dieselElectric", F: "fuelOil", G: "gas", J: "jetFuel", N: "nuclear",
	P: "propane", U: "unique", V: "avGas"
});

/** A table's "no value" dashes. */
const EMPTY = /^[—–-]*$/;

/**
 * A cell as text with the tables' dashes and minus signs made plain: "—" is
 * blank, and "–2" or "−2" is "-2".
 * @param {unknown} text
 * @returns {string}
 */
export function plain(text) {
	const value = String(text ?? "").replace(/\s+/g, " ").trim();
	if (EMPTY.test(value)) return "";
	return value.replace(/[–−]/g, "-");
}

/**
 * A whole or decimal number with an optional sign, e.g. "+6", "–2", "1,500".
 * @param {unknown} text
 * @returns {number|null} Null for a blank or non-numeric cell.
 */
export function parseNumber(text) {
	const match = plain(text).match(/^([+-]?)\s*(\d[\d,]*(?:\.\d+)?)/);
	if (!match) return null;
	const value = Number(match[2].replace(/,/g, ""));
	return match[1] === "-" ? -value : value;
}

/**
 * Street Value (SV). An "R" before the price marks a restricted item (p227).
 * Only a plain dollar price has a `value`; "+100% of weapon cost", "33%" or
 * "$400 per day" keep their text.
 * @param {string} text e.g. "R$2,500"
 * @returns {{text: string, value: number|null, restricted: boolean}}
 */
export function parseStreetValue(text) {
	let value = plain(text);
	const restricted = /^R\s*\$/.test(value);
	if (restricted) value = value.replace(/^R\s*/, "");
	const price = value.match(/^\$(\d[\d,]*(?:\.\d+)?)$/);
	return { text: value, value: price ? Number(price[1].replace(/,/g, "")) : null, restricted };
}

/**
 * Ammunition codes: shots, the kind of feed, and reloads supplied, e.g.
 * "15M4" is four loaded 15-shot magazines (p225). A weapon listing several
 * codes comes with one of them, the player's choice. For an internal supply
 * (S) the reloads are loose shots, as "6S36" for a revolver shows. A weapon
 * with two tubes adds them up ("6+6S40"), and a belt may print a thousands
 * comma ("1,000B1").
 * @param {string} text e.g. "20M8, 30M5" or "1S15"
 * @returns {{code: string, shots: number, type: string, reloads: number}[]}
 */
export function parseAmmo(text) {
	const codes = plain(text).toUpperCase().replace(/(\d),(\d{3})/g, "$1$2");
	return [...codes.matchAll(/(\d+(?:\+\d+)*)\s*([MSBD])\s*(\d+)/g)].map(([code, shots, letter, reloads]) => ({
		code: code.replace(/\s+/g, ""),
		shots: shots.split("+").reduce((sum, tube) => sum + Number(tube), 0),
		type: AMMO_TYPES[letter],
		reloads: Number(reloads)
	}));
}

/**
 * Split on a separator outside parentheses.
 * @param {string} text
 * @param {string} separator One character.
 * @returns {string[]} Trimmed, non-empty parts.
 */
export function splitOutside(text, separator) {
	const parts = [];
	let depth = 0;
	let current = "";
	for (const char of text) {
		if (char === "(") depth++;
		if (char === ")") depth = Math.max(0, depth - 1);
		if (char === separator && depth === 0) {
			parts.push(current);
			current = "";
		} else current += char;
	}
	parts.push(current);
	return parts.map((part) => part.trim()).filter(Boolean);
}

/**
 * Codes the tables print that p303–304 never define, read as the qualities they stand for (M119): "ACS (…)" on the
 * Javelin and Carl Gustav lists their factory sights, as UPG does (p273); "NAP (1 optic)" on the AGS-17 and Mk. 19 gives
 * their upgrade locations, as NUL does (p272).
 */
export const QUALITY_ALIASES = Object.freeze({ ACS: "UPG", NAP: "NUL" });

/**
 * Weapon or vehicle qualities: three-letter codes (AP is two; 2RB opens with a digit), each with an
 * optional parameter in parentheses, e.g. "AP (2), TRP (+2), NUL (2R/1U)"
 * (p303, p294). An alias the tables print is read as its quality (QUALITY_ALIASES).
 * @param {string} text
 * @returns {{code: string, param: string}[]} Codes in upper case; `param` is "" when there's none.
 */
export function parseQualities(text) {
	return splitOutside(plain(text), ",").flatMap((part) => {
		// A code is two or three letters, or a digit and letters (the supplements' 2RB).
		const match = part.match(/^((?=\d?[A-Za-z])[A-Za-z0-9]{2,3})\b\s*(?:\((.*)\))?$/);
		if (!match) return [];
		const code = match[1].toUpperCase();
		return [{ code: QUALITY_ALIASES[code] ?? code, param: (match[2] ?? "").trim() }];
	});
}

/**
 * The parts of a quality list that don't read as a code the catalog has.
 * @param {string} text
 * @param {Record<string, object>} catalog WEAPON_QUALITIES or VEHICLE_QUALITIES (module/rules/weapons.js).
 * @returns {string[]}
 */
export function unknownQualities(text, catalog) {
	return splitOutside(plain(text), ",").filter((part) => {
		const [quality] = parseQualities(part);
		return !quality || !catalog[quality.code];
	});
}

/**
 * A quality list split for display: each part as written, with its code and
 * parameter when it reads as one (p294, p303).
 * @param {string} text
 * @returns {{text: string, code: string, param: string}[]} `code` is "" for a part that isn't a code.
 */
export function qualityParts(text) {
	if (!plain(text)) return [];
	return splitOutside(String(text).replace(/\s+/g, " ").trim(), ",").map((part) => {
		const [quality] = parseQualities(part);
		return { text: part, code: quality?.code ?? "", param: quality?.param ?? "" };
	});
}

/**
 * Whether a list of qualities has one.
 * @param {{code: string}[]|null|undefined} qualities
 * @param {string} code
 * @returns {boolean}
 */
export const hasQuality = (qualities, code) => (qualities ?? []).some((quality) => quality.code === code);

/**
 * A quality's brackets as written, trimmed, e.g. "10 ft." for MIN (10 ft.); "" if the list lacks it or it has none.
 * @param {{code: string, param?: string}[]|null|undefined} qualities
 * @param {string} code
 * @returns {string}
 */
export const qualityParam = (qualities, code) => String((qualities ?? []).find((quality) => quality.code === code)?.param ?? "").trim();

/**
 * A quality's numeric parameter, e.g. 3 for AP (3) or -2 for INA (–2).
 * @param {{code: string, param?: string}[]} qualities
 * @param {string} code
 * @returns {number|null} Null if the weapon lacks the quality or its parameter isn't a number.
 */
export function qualityValue(qualities, code) {
	const quality = qualities.find((entry) => entry.code === code);
	return quality ? parseNumber(quality.param) : null;
}

/**
 * Error/threat ranges, e.g. "1–2/19–20": errors on 2 or less, threatens on
 * 19 or more. "As ammo" (or a dash) leaves a range to the ammunition (p226).
 * @param {string} text
 * @returns {{error: number|null, threat: number|null}}
 */
export function parseErrorThreat(text) {
	const [error = "", threat = ""] = plain(text).split("/");
	const top = (range) => {
		const numbers = range.match(/\d+/g);
		return numbers ? Number(numbers.at(-1)) : null;
	};
	const bottom = (range) => {
		const numbers = range.match(/\d+/g);
		return numbers ? Number(numbers[0]) : null;
	};
	return { error: top(error), threat: bottom(threat) };
}

/**
 * Complexity: a DC and the error range modifier for checks targeting the
 * item, e.g. "25/+1" (p226). "TL" DCs depend on the Threat Level, and some
 * items give two DCs ("10 or 15/+0"); both leave `dc` null.
 * @param {string} text
 * @returns {{dc: number|null, error: number|null}}
 */
export function parseComplexity(text) {
	const [dc = "", error = ""] = plain(text).split("/");
	return { dc: /^\d+$/.test(dc.trim()) ? Number(dc) : null, error: parseNumber(error) };
}

/**
 * Size/Hands, e.g. "F/1h" or "—/2h" (p227).
 * @param {string} text
 * @returns {{size: string, hands: number|null}} `size` is a SIZES letter, or "".
 */
export function parseSizeHands(text) {
	const [size = "", hands = ""] = String(text ?? "").split("/");
	const letter = plain(size).toUpperCase();
	return { size: letter in SIZES ? letter : "", hands: parseNumber(hands) };
}

/**
 * A Size written out, as the kits print it: "Small" (p215–217).
 * @param {string} text
 * @returns {string} A SIZES letter, or "".
 */
export function parseSizeName(text) {
	const name = plain(text).toLowerCase();
	return Object.keys(SIZES).find((letter) => SIZES[letter].key === name) ?? "";
}

/**
 * An item's Size letter, as its type prints it: a vehicle's "L (2×3, D —)", a kit's "Small", or anything else's
 * "S/1h" (p227).
 * @param {{type: string, system?: object}} entry
 * @returns {string} A SIZES letter, or "" when it prints none.
 */
export function itemSize({ type, system = {} }) {
	if (type === "vehicle") {
		const letter = String(system.size ?? "").trim().charAt(0).toUpperCase();
		return letter in SIZES ? letter : "";
	}
	if (type === "kit") return parseSizeName(system.size);
	return parseSizeHands(system.sizeHands).size;
}

/**
 * A weight in pounds: "0.1 lbs.", "1,500 lbs." or "1.5 tons".
 * @param {string} text
 * @returns {number} 0 when there's none.
 */
export function parseWeight(text) {
	const value = parseNumber(text);
	if (value === null) return 0;
	return /\btons?\b/i.test(String(text)) ? value * 2000 : value;
}

/**
 * Armor damage reduction: before the slash against hurled, melee and unarmed
 * attacks other than grenades, after it against everything else (Table 4.13
 * note, p235).
 * @param {string} text e.g. "4/2"
 * @returns {{melee: number, ranged: number}}
 */
export function parseArmorDr(text) {
	const [melee = "", ranged = melee] = plain(text).split("/");
	return { melee: parseNumber(melee) ?? 0, ranged: parseNumber(ranged) ?? 0 };
}

/**
 * Damage resistances, e.g. "AC15, CN (all), VC4" (p227). A resistance of
 * "all" makes a sealed suit immune while it holds (p286).
 * @param {string} text
 * @returns {{type: string, value: number|"all"}[]}
 */
export function parseResistances(text) {
	return splitOutside(plain(text), ",").flatMap((part) => {
		const match = part.match(/^([A-Za-z]{2})\s*(?:\((all)\)|(\d+))$/i);
		if (!match) return [];
		return [{ type: match[1].toUpperCase(), value: match[2] ? "all" : Number(match[3]) }];
	});
}

/**
 * Two numbers with a slash between, as the vehicle tables print A/T, MPH and
 * D/S: "4/3", "65/110", "9/+8". "PD" (per driver) and "NPC" stay null.
 * @param {string} text
 * @returns {[number|null, number|null]}
 */
export function parsePair(text) {
	const [first = "", second = ""] = plain(text).split("/");
	return [parseNumber(first), parseNumber(second)];
}

/**
 * A vehicle's Size and footprint, e.g. "L (2×3)"; aircraft add a wingspan or
 * rotorspan and watercraft a draft (p227), kept as text. Table 4.27 prints a
 * submarine's maximum depth there in the draft's place, as bare feet: "H (2×13,
 * 500 ft.)" (p246, its * note). That's no part of the footprint, so it comes
 * back apart, in feet.
 * @param {string} text
 * @returns {{size: string, footprint: string, maxDepth: number|null}}
 */
export function parseVehicleSize(text) {
	const value = plain(text);
	const size = value.match(/^([NFDTSMLHGCEV])\b/i)?.[1]?.toUpperCase() ?? "";
	const inside = value.match(/\(([^)]*)\)/)?.[1] ?? "";
	// A draft has its letter ("D 2 ft."); a depth is the bare feet after the footprint's comma.
	const depth = inside.match(/,\s*(\d[\d,]*)\s*ft\.?\s*$/i);
	return { size, footprint: depth ? inside.slice(0, depth.index).trim() : inside, maxDepth: depth ? parseNumber(depth[1]) : null };
}

/**
 * A vehicle's maximum depth in feet (Tables 4.24 † and 4.27 *, p244, p246): what its own column gives, or else what
 * its Size column prints, as a submarine's does. Null for a vehicle with none.
 * @param {string} maxDepth The column, e.g. "500 ft.".
 * @param {string} [size] The Size column, e.g. "H (2×13, 500 ft.)".
 * @returns {number|null}
 */
export function vehicleMaxDepth(maxDepth, size = "") {
	return parseNumber(maxDepth) ?? parseVehicleSize(size).maxDepth;
}

/**
 * Occupancy: crew, or crew + passengers (p227).
 * @param {string} text e.g. "1+4"
 * @returns {{crew: number|null, passengers: number}}
 */
export function parseOccupancy(text) {
	const [crew = "", passengers = ""] = plain(text).split("+");
	return { crew: parseNumber(crew), passengers: parseNumber(passengers) ?? 0 };
}

/**
 * Range/Fuel: hours at cruising speed, then the fuel letter (p227).
 * @param {string} text e.g. "7/G"
 * @returns {{range: string, fuel: string}} `fuel` is a FUEL_TYPES key, or "".
 */
export function parseRangeFuel(text) {
	const [range = "", fuel = ""] = plain(text).split("/");
	const letter = fuel.trim().toUpperCase();
	return { range: range.trim(), fuel: letter in FUEL_TYPES ? letter : "" };
}
