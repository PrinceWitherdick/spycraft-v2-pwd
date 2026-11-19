/**
 * The grammar of a rule's formula: sums of products of numbers, references, bracketed parts and function calls, such
 * as "1 + floor(@careerLevel / 4)". resolveValue (feat-rules.js) reads one to work it out, and formulaWords
 * (formula-words.js) to say it. Each brings its own tokens and a reader for what the grammar finds. No Foundry globals.
 */

/**
 * @typedef {object} FormulaReader
 * @property {(token: string|undefined) => *} atom A token standing alone; undefined when the formula ended early.
 * @property {(token: string|undefined, next: string|undefined) => boolean} isCall Whether a token names a function.
 * @property {(name: string, args: Array<*>) => *} call
 * @property {(value: *) => *} negate
 * @property {(operator: string, left: *, right: *) => *} binary
 * @property {(count: *, die: number) => *} [dice] A dice count: "{@gained}d4".
 * @property {boolean} [strict] Throw at a missing bracket or anything left over; otherwise read on regardless.
 */

/**
 * Read a formula's tokens.
 * @param {string[]} tokens
 * @param {FormulaReader} reader
 * @returns {*} What the reader made of the whole formula.
 * @throws {Error} Only for a strict reader, or from the reader itself.
 */
export function readFormula(tokens, reader) {
	const { strict = false } = reader;
	let index = 0;
	const peek = () => tokens[index];
	const take = () => tokens[index++];
	const close = (expected) => {
		const token = take();
		if (strict && token !== expected) throw new Error(`expected ${expected}`);
	};
	const primary = () => {
		const token = take();
		if (token === "-") return reader.negate(primary());
		if (token === "+" && !strict) return primary();
		let value;
		if (token === "(" || token === "{") {
			value = sum();
			close(token === "(" ? ")" : "}");
		} else if (reader.isCall(token, peek())) {
			take();
			const args = [sum()];
			while (peek() === ",") {
				take();
				args.push(sum());
			}
			close(")");
			value = reader.call(token, args);
		} else value = reader.atom(token);
		if (reader.dice && /^d\d+$/.test(peek() ?? "")) value = reader.dice(value, Number(take().slice(1)));
		return value;
	};
	const product = () => {
		let value = primary();
		while (peek() === "*" || peek() === "/") value = reader.binary(take(), value, primary());
		return value;
	};
	const sum = () => {
		let value = product();
		while (peek() === "+" || peek() === "-") value = reader.binary(take(), value, product());
		return value;
	};
	const value = sum();
	if (strict && index !== tokens.length) throw new Error(`unexpected ${peek()}`);
	return value;
}
