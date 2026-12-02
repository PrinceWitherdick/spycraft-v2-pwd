import { describe, expect, it } from "vitest";
import { descendsFrom, nearestOpen, raiseOrder } from "../module/apps/window-owner.js";

/** Openers as a map of window to the window that adopted it. */
const chain = (pairs) => {
	const owner = new Map(pairs);
	const kids = new Map();
	for (const [child, parent] of pairs) kids.set(parent, [...(kids.get(parent) ?? []), child]);
	return { ownerOf: (app) => owner.get(app), childrenOf: (app) => kids.get(app) ?? [] };
};

describe("window owners", () => {
	const { ownerOf, childrenOf } = chain([["dialog", "sheet"], ["picker", "sheet"], ["confirm", "picker"]]);

	it("knows a window's openers, and itself", () => {
		expect(descendsFrom("confirm", "sheet", ownerOf)).toBe(true);
		expect(descendsFrom("confirm", "picker", ownerOf)).toBe(true);
		expect(descendsFrom("sheet", "sheet", ownerOf)).toBe(true);
		expect(descendsFrom("sheet", "dialog", ownerOf)).toBe(false);
		expect(descendsFrom("dialog", "picker", ownerOf)).toBe(false);
	});

	it("stops on a loop", () => {
		const loop = chain([["a", "b"], ["b", "a"]]);
		expect(descendsFrom("a", "c", loop.ownerOf)).toBe(false);
		expect(raiseOrder("a", loop.childrenOf)).toEqual(["b"]);
	});

	it("raises each adopted window after its opener, depth first", () => {
		expect(raiseOrder("sheet", childrenOf)).toEqual(["dialog", "picker", "confirm"]);
		expect(raiseOrder("picker", childrenOf)).toEqual(["confirm"]);
		expect(raiseOrder("dialog", childrenOf)).toEqual([]);
	});
});

describe("nearestOpen", () => {
	const former = { second: "first", first: "sheet", a: "b", b: "a" };
	const nearest = (app, open) => nearestOpen(app, (at) => open.includes(at), (at) => former[at]);

	it("keeps an open window, and goes up from a closed one to the window that asked it", () => {
		expect(nearest("second", ["second", "sheet"])).toBe("second");
		expect(nearest("second", ["sheet"])).toBe("sheet");
	});

	it("gives none when nothing above it is open, or the openers loop", () => {
		expect(nearest("second", [])).toBeNull();
		expect(nearest("a", ["sheet"])).toBeNull();
		expect(nearest(null, ["sheet"])).toBeNull();
	});
});
