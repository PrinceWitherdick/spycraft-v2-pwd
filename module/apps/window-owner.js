/**
 * A dialog or picker stays in front of the sheet that opened it (Alex's list, 2026-11-27). Without this, clicking the
 * sheet brings it forward over its own question, which then hides behind it.
 *
 * Each such window is adopted by its opener. Core raises a window through the public bringToFront, on a press in it
 * and on a forced render (application.mjs), so wrapping that once raises the opener's adopted windows after it. When
 * the opener closes, its windows stay open (a dialog's promise must still resolve); only the link goes.
 *
 * Not adopted: the builder, item sheets and the Catalog, which a player reads beside the sheet.
 */

/** Opener to the set of windows it adopted. */
const children = new WeakMap();

/** Window to the opener that adopted it. */
const owners = new WeakMap();

/** Window to the opener it had as it closed: core leaves a closed window as the active one. */
const formerOwners = new WeakMap();

/**
 * Whether `app` is `ancestor` or sits under it in the chain of openers, read through `ownerOf`.
 * Pure, so the rule is tested without Foundry.
 * @template T
 * @param {T} app
 * @param {T} ancestor
 * @param {(app: T) => T|undefined} ownerOf
 * @returns {boolean}
 */
export function descendsFrom(app, ancestor, ownerOf) {
	const seen = new Set();
	for (let at = app; at && !seen.has(at); at = ownerOf(at)) {
		if (at === ancestor) return true;
		seen.add(at);
	}
	return false;
}

/**
 * The windows to raise after `app`, in the order to raise them: each adopted window, then its own, depth first.
 * @template T
 * @param {T} app
 * @param {(app: T) => Iterable<T>} childrenOf
 * @returns {T[]}
 */
export function raiseOrder(app, childrenOf) {
	const order = [];
	const seen = new Set([app]);
	const visit = (parent) => {
		for (const child of childrenOf(parent)) {
			if (seen.has(child)) continue;
			seen.add(child);
			order.push(child);
			visit(child);
		}
	};
	visit(app);
	return order;
}

/**
 * The nearest window still open from `app` up through the openers closed windows had: a question asked right after
 * another closes still belongs to the sheet that asked the first (M198).
 * Pure, so the rule is tested without Foundry.
 * @template T
 * @param {T|null|undefined} app
 * @param {(app: T) => boolean} isOpen
 * @param {(app: T) => T|undefined} formerOwnerOf
 * @returns {T|null}
 */
export function nearestOpen(app, isOpen, formerOwnerOf) {
	const seen = new Set();
	let at = app;
	while (at && !isOpen(at) && !seen.has(at)) {
		seen.add(at);
		at = formerOwnerOf(at);
	}
	return at && isOpen(at) ? at : null;
}

/** @param {unknown} app @returns {boolean} Whether it's a framed window that's drawn. */
const framed = (app) => app instanceof foundry.applications.api.ApplicationV2 && app.rendered && Boolean(app.hasFrame);

/**
 * The window a dialog is being opened from: the one given, or else the window in front, if it's a drawn, framed
 * window that isn't minimized. So the many dialogs opened without naming their window still find the sheet clicked.
 * @param {ApplicationV2} [app]
 * @returns {ApplicationV2|null}
 */
export function ownerNow(app) {
	const candidate = nearestOpen(app ?? ui.activeWindow, framed, (closed) => formerOwners.get(closed));
	return candidate && !candidate.minimized ? candidate : null;
}

/**
 * Keep `child` in front of `owner` from now until it closes.
 * @param {ApplicationV2|null} owner
 * @param {ApplicationV2} child
 */
export function adopt(owner, child) {
	if (!owner || !child || owner === child || !framed(owner) || !framed(child)) return;
	if (owners.get(child) === owner) return;
	// An opener can't be put in front of its own window, which would raise each over the other in turn.
	if (descendsFrom(owner, child, (app) => owners.get(app))) return;
	owners.get(child) && children.get(owners.get(child))?.delete(child);
	owners.set(child, owner);
	if (!children.has(owner)) children.set(owner, new Set());
	children.get(owner).add(child);
	child.addEventListener?.("close", () => {
		const last = owners.get(child);
		children.get(last)?.delete(child);
		if (last) formerOwners.set(child, last);
		owners.delete(child);
	}, { once: true });
	child.bringToFront();
}

/** @param {ApplicationV2} app @returns {ApplicationV2|null} The window that adopted it. */
export const ownerOf = (app) => owners.get(app) ?? null;

/** Set while the windows after one are being raised, so raising them doesn't start it again. */
let raising = false;

/** Called during init: raise a window's adopted windows whenever it's raised. */
export function registerWindowOwners() {
	const proto = foundry.applications.api.ApplicationV2.prototype;
	const original = proto.bringToFront;
	proto.bringToFront = function bringToFront(...args) {
		const result = original.apply(this, args);
		if (raising || !children.get(this)?.size) return result;
		raising = true;
		try {
			for (const child of raiseOrder(this, (app) => [...(children.get(app) ?? [])].filter(framed))) original.apply(child, args);
		} finally {
			raising = false;
		}
		return result;
	};
}

/**
 * Keep a window about to open in front of the one it's opened from, once it's drawn. The opener is found now, before
 * the new window takes the front.
 * @param {ApplicationV2} child Not yet drawn, or drawn and being raised again.
 * @param {ApplicationV2} [opener] The window it's opened from; else the window in front.
 * @returns {ApplicationV2} The child, for chaining.
 */
export function adoptOnRender(child, opener) {
	const owner = ownerNow(opener);
	if (!owner || owner === child) return child;
	if (child.rendered) adopt(owner, child);
	else child.addEventListener?.("render", () => adopt(owner, child), { once: true });
	return child;
}
