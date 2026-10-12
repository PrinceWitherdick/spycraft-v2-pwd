import { describe, expect, it } from "vitest";
import { COMBAT_WINDOW_WIDTH, combatOnScene, combatWindowPlacement, combatWindowStep } from "../../module/rules/combat-window.js";

describe("combatOnScene", () => {
	const here = { id: "a", sceneId: "s1", started: true };
	const elsewhere = { id: "b", sceneId: "s2", started: true };
	const unlinked = { id: "c", sceneId: null, started: true };
	const waiting = { id: "d", sceneId: "s1", started: false };

	it("finds the started combat on the viewed scene", () => {
		expect(combatOnScene([elsewhere, here], "s1")).toBe("a");
		expect(combatOnScene([elsewhere], "s1")).toBeNull();
	});

	it("waits until the combat starts", () => {
		expect(combatOnScene([waiting], "s1")).toBeNull();
	});

	it("counts a combat with no scene on every scene", () => {
		expect(combatOnScene([unlinked], "s2")).toBe("c");
	});

	it("prefers the combat the tracker shows", () => {
		expect(combatOnScene([here, unlinked], "s1", "c")).toBe("c");
		// Not when it doesn't count here.
		expect(combatOnScene([here, elsewhere], "s1", "b")).toBe("a");
	});
});

describe("combatWindowStep", () => {
	const seen = { canSeeSomeone: true, auto: true };

	it("opens once when a combat starts", () => {
		const first = combatWindowStep(null, { combatId: "a", ...seen });
		expect(first).toEqual({ decided: "a", action: "open" });
		expect(combatWindowStep(first.decided, { combatId: "a", ...seen })).toEqual({ decided: "a", action: null });
	});

	it("closes when the combat ends", () => {
		expect(combatWindowStep("a", { combatId: null, ...seen })).toEqual({ decided: null, action: "close" });
		expect(combatWindowStep(null, { combatId: null, ...seen })).toEqual({ decided: null, action: null });
	});

	it("keeps a player's window shut until they can see someone", () => {
		expect(combatWindowStep(null, { combatId: "a", canSeeSomeone: false, auto: true })).toEqual({ decided: null, action: null });
		expect(combatWindowStep(null, { combatId: "a", ...seen }).action).toBe("open");
	});

	it("stays shut on a combat the reader closed it on, but opens for the next", () => {
		expect(combatWindowStep(null, { combatId: "a", ...seen, closedId: "a" })).toEqual({ decided: "a", action: null });
		expect(combatWindowStep("a", { combatId: "b", ...seen, closedId: "a" }).action).toBe("open");
	});

	it("doesn't open when the reader turned it off", () => {
		expect(combatWindowStep(null, { combatId: "a", canSeeSomeone: true, auto: false })).toEqual({ decided: "a", action: null });
	});
});

describe("combatWindowPlacement", () => {
	const viewport = { width: 1920, height: 1080 };

	it("opens at the top against the sidebar", () => {
		expect(combatWindowPlacement({ viewport, sidebarLeft: 1600 }))
			.toEqual({ left: 1600 - COMBAT_WINDOW_WIDTH - 16, top: 16, width: COMBAT_WINDOW_WIDTH });
		expect(combatWindowPlacement({ viewport }).left).toBe(1920 - COMBAT_WINDOW_WIDTH - 16);
	});

	it("opens where the reader left it, kept on screen", () => {
		expect(combatWindowPlacement({ viewport, saved: { left: 100, top: 200, width: 400 } })).toEqual({ left: 100, top: 200, width: 400 });
		expect(combatWindowPlacement({ viewport, saved: { left: 3000, top: 2000, width: 400 } })).toEqual({ left: 1520, top: 1032, width: 400 });
	});
});
