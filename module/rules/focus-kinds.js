/**
 * A focus skill's focuses set out by kind, as Drive's are in the book: ground
 * vehicles, aircraft and watercraft (Drive focuses, p126). Each list that ticks
 * them (the builder's Skills step, both agent sheets) draws a caption before a
 * kind's first focus and indents the kind's rows under it.
 */

/**
 * The focuses in kind order, each with its kind and whether it opens one.
 * Within a kind they keep the book's order. A focus of no kind, such as one a
 * GC allowed, comes last under "other". With no kinds the names keep their
 * order and none has a kind.
 * @param {string[]} names
 * @param {Record<string, string[]>|undefined} kinds Kind to its focuses, in order.
 * @returns {{name: string, kind: string|null, first: boolean}[]}
 */
export function focusKindOrder(names, kinds) {
	if (!kinds) return names.map((name) => ({ name, kind: null, first: false }));
	const given = new Set(names);
	const placed = new Set();
	const order = [];
	for (const [kind, focuses] of Object.entries(kinds)) {
		const own = focuses.filter((name) => given.has(name) && !placed.has(name));
		own.forEach((name, index) => {
			placed.add(name);
			order.push({ name, kind, first: index === 0 });
		});
	}
	const others = names.filter((name) => !placed.has(name));
	others.forEach((name, index) => order.push({ name, kind: "other", first: index === 0 }));
	return order;
}
