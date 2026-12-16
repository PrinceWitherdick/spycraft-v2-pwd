import { readFormula } from "./formula.js";

/**
 * A rule's formula in words, for the item sheets' "What it does" lines (module/sheets/grant-labels.js).
 * resolveValue (feat-rules.js) works these out; this only reads them: "min(5, floor(@ranks.investigation / 5))"
 * becomes "Investigation ranks ÷ 5, rounded down, up to 5". No Foundry globals: the caller names each part.
 */

/**
 * @callback FormulaLabel
 * @param {"ref"|"roundDown"|"roundUp"|"upTo"|"atLeast"|"lower"|"higher"} kind
 * @param {object} data `{path}` for a ref ("ranks.investigation", "ranks.@option"); `{value}` for rounding;
 *   `{value, limit}` for upTo/atLeast; `{a, b}` for lower/higher.
 * @returns {string}
 */

// How tightly each node binds: a phrase ("x, rounded down") is wrapped in parentheses inside any arithmetic.
const PHRASE = 0;
const SUM = 1;
const PRODUCT = 2;
const UNARY = 3;
const ATOM = 4;

const SYMBOLS = { "+": "+", "-": "−", "*": "×", "/": "÷" };

/**
 * The formula's pieces: numbers, @references, operators, brackets, commas and function names.
 * @param {string} text
 * @returns {string[]|null} Null when something in it isn't understood.
 */
function tokenize(text) {
	const pattern = /\s*(@[a-zA-Z]+(?:\.@?[a-zA-Z]+)?|\d+(?:\.\d+)?|d\d+\b|[a-zA-Z]+|[-+*/(),{}])/y;
	const tokens = [];
	let at = 0;
	while (at < text.length) {
		if (/^\s+$/.test(text.slice(at))) break;
		pattern.lastIndex = at;
		const found = pattern.exec(text);
		if (!found) return null;
		tokens.push(found[1]);
		at = pattern.lastIndex;
	}
	return tokens;
}

/** Reads a formula into a tree, refusing anything it doesn't understand. @type {import("./formula.js").FormulaReader} */
const TREE_READER = Object.freeze({
	strict: true,
	isCall: (token, next) => next === "(" && /^[a-zA-Z]+$/.test(token),
	call: (call, args) => ({ call, args }),
	atom(token) {
		if (token?.startsWith("@")) return { ref: token.slice(1) };
		if (/^\d/.test(token ?? "")) return { number: Number(token) };
		throw new Error(`unexpected ${token}`);
	},
	negate: (negate) => ({ negate }),
	binary: (op, left, right) => ({ op, left, right }),
	dice: (dice, die) => ({ dice, die })
});

/**
 * The formula as a tree.
 * @param {string[]} tokens
 * @returns {object|null}
 */
function parse(tokens) {
	try {
		return readFormula(tokens, TREE_READER);
	} catch {
		return null;
	}
}

/**
 * A node in words, with how tightly it binds.
 * @param {object} node
 * @param {FormulaLabel} label
 * @returns {{text: string, rank: number}}
 */
function words(node, label) {
	if ("number" in node) return { text: String(node.number), rank: ATOM };
	if ("ref" in node) return { text: label("ref", { path: node.ref }), rank: ATOM };
	if ("negate" in node) return { text: `−${inside(node.negate, label, UNARY)}`, rank: UNARY };
	if ("dice" in node) return { text: `${inside(node.dice, label, ATOM)}d${node.die}`, rank: ATOM };
	if ("op" in node) {
		// "0 - x" is how a formula writes a penalty.
		if (node.op === "-" && node.left.number === 0) return words({ negate: node.right }, label);
		const rank = node.op === "+" || node.op === "-" ? SUM : PRODUCT;
		// The right side of − and ÷ needs its brackets even at the same rank: a − (b + c).
		const right = inside(node.right, label, node.op === "-" || node.op === "/" ? rank + 1 : rank);
		return { text: `${inside(node.left, label, rank)} ${SYMBOLS[node.op]} ${right}`, rank };
	}
	const [first, second] = node.args;
	switch (node.call) {
		case "floor":
		case "ceil":
			return { text: label(node.call === "floor" ? "roundDown" : "roundUp", { value: words(first, label).text }), rank: PHRASE };
		case "min":
		case "max": {
			// A bound and an amount, in either order: "min(5, x)" is x, up to 5.
			const bound = "number" in first ? first : "number" in second ? second : null;
			if (bound) {
				const value = bound === first ? second : first;
				return { text: label(node.call === "min" ? "upTo" : "atLeast", { value: words(value, label).text, limit: String(bound.number) }), rank: PHRASE };
			}
			return { text: label(node.call === "min" ? "lower" : "higher", { a: words(first, label).text, b: words(second, label).text }), rank: PHRASE };
		}
		default:
			throw new Error(`unknown function ${node.call}`);
	}
}

/** A node's words, bracketed when it binds looser than where it sits. */
function inside(node, label, rank) {
	const part = words(node, label);
	return part.rank < rank ? `(${part.text})` : part.text;
}

/**
 * A formula in words.
 * @param {string} formula Such as "1 + floor(@careerLevel / 4)".
 * @param {FormulaLabel} label Names each reference and phrase.
 * @returns {{text: string, simple: boolean}} `simple` when it's a single number or reference, or one negated, which
 *   reads without brackets after a sign. A formula that can't be read keeps its own text, its references named.
 */
export function formulaWords(formula, label) {
	const text = String(formula).trim();
	const tokens = tokenize(text);
	const tree = tokens && parse(tokens);
	if (tree) {
		try {
			const part = words(tree, label);
			return { text: part.text, simple: part.rank >= UNARY };
		} catch {
			// Fall through to naming the references in place.
		}
	}
	return { text: text.replace(/@([a-zA-Z]+(?:\.@?[a-zA-Z]+)?)/g, (_, path) => label("ref", { path })), simple: false };
}

/**
 * Whether a rule's value is a formula, rather than a number or plain words.
 * @param {unknown} value
 * @returns {boolean}
 */
export const isFormula = (value) => typeof value === "string" && /@|\b(?:min|max|floor|ceil)\(/.test(value);

/**
 * "maneuverVehicle" as "maneuver vehicle": a key in words when nothing else names it.
 * @param {string} key
 * @returns {string}
 */
export const keyWords = (key) => String(key).replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/[-_]+/g, " ").toLowerCase();

/**
 * @callback ScaledLabel
 * @param {"halfUp"|"halfDown"|"partUp"|"partDown"} kind A half or another fraction, rounded up or down; "halfDown" is a
 *   minimum-range round's, at least 1.
 * @param {{formula: string, fraction: number}} data
 * @returns {string}
 */

/**
 * A damage roll's formula with its scaling said in words rather than as code (F-144): Opportunist's half damage,
 * "ceil((1d6 + 7) * 0.5)", reads "half of 1d6 + 7, rounded up"; a minimum-range round's "max(1, floor((2d6) / 2))"
 * "half of 2d6, rounded down, at least 1". The formula rolled is unchanged; this is for the cards alone.
 * @param {string} formula
 * @param {ScaledLabel} label
 * @returns {string}
 */
export function damageFormulaWords(formula, label) {
	if (typeof formula !== "string") return formula;
	const inner = "([^()]*(?:\\([^()]*\\)[^()]*)*)";
	return formula
		.replace(new RegExp(`max\\(1, floor\\(\\(${inner}\\) / 2\\)\\)`, "g"), (_whole, part) => label("halfDown", { formula: part, fraction: 0.5 }))
		.replace(new RegExp(`(ceil|floor)\\(\\(${inner}\\) \\* ([\\d.]+)\\)`, "g"), (_whole, round, part, fraction) => {
			const half = Number(fraction) === 0.5;
			return label(`${half ? "half" : "part"}${round === "ceil" ? "Up" : "Down"}`, { formula: part, fraction: Number(fraction) });
		});
}
