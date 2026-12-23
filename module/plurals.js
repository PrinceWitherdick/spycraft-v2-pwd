/**
 * "(s)" plurals in the localized strings, settled by the number they count (F-046): "{count} round(s)" reads
 * "1 round" or "4 rounds", and a verb straight after it agrees ("1 feat is", "2 feats are"). Dice counted by a
 * number read "1 action die" (F-076). Pure, with no Foundry
 * globals, so module/i18n.js runs it on a string before filling it in.
 */

/** Words whose plural isn't the word and an s. */
const IRREGULAR = Object.freeze({ die: "dice", try: "tries", injury: "injuries" });

/** A verb straight after a counted word, plural to singular; "still" may stand between. */
const VERBS = Object.freeze({
	are: "is", have: "has", "haven't": "hasn't", "don't": "doesn't", need: "needs", hold: "holds", take: "takes",
	use: "uses", fill: "fills", treat: "treats"
});

/**
 * Whether a value counts as one: 1 or −1, a number or numeric words.
 * @param {*} value
 * @returns {boolean|null} Null when it isn't a number at all.
 */
function isOne(value) {
	if (value === null || value === undefined || value === "") return null;
	const number = typeof value === "number" ? value : Number(String(value).trim().replace(/^[−–]/, "-").replace(/^\+/, ""));
	if (!Number.isFinite(number)) return null;
	return Math.abs(number) === 1;
}

/**
 * Settle every "word(s)" in a template by the nearest placeholder before it holding a number: singular for 1, plural
 * otherwise. One with no number before it is left as it is.
 * @param {string} template The string with its {placeholders} still in.
 * @param {object} [data] The values it's filled with.
 * @returns {string}
 */
export function settlePlurals(template, data = {}) {
	if (typeof template !== "string") return template;
	// "{count} action dice", "{count} GC dice": 1 die (F-076).
	if (template.includes("dice")) template = template.replace(/\{([^}]+)\}( (?:[A-Za-z]+ )?)dice\b/g, (whole, name, between) => (isOne(data?.[name]) ? `{${name}}${between}die` : whole));
	if (!template.includes("(s)")) return template;
	return template.replace(/([A-Za-z]+)\(s\)((?: still)? ([a-z']+))?/g, (whole, word, after, verb, offset) => {
		const before = [...template.slice(0, offset).matchAll(/\{([^}]+)\}/g)].map((match) => isOne(data?.[match[1]])).filter((one) => one !== null);
		if (!before.length) return whole;
		const one = before.at(-1);
		const irregular = IRREGULAR[word.toLowerCase()];
		const plural = irregular ? word[0] + irregular.slice(1) : `${word}s`;
		const counted = one ? word : plural;
		if (!after) return counted;
		const agreed = one && VERBS[verb] ? after.replace(new RegExp(`${verb.replace(/'/g, "\\'")}$`), VERBS[verb]) : after;
		return counted + agreed;
	});
}
