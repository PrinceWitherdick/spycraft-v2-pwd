/**
 * module/queries.js registerQueryAskers and queryUser (M211): every system query handler is told who asked on both
 * cores, and a claimed GM id is never believed. Core-version glue, no book page.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { queryUser, registerQueryAskers } from "../module/queries.js";
import { SYSTEM_ID } from "../module/system-id.js";

afterEach(() => vi.unstubAllGlobals());

describe("registerQueryAskers", () => {
	it("wraps the system's handlers, leaves core's alone, and wraps one set later with a warning", () => {
		const player = { id: "p1", isGM: false };
		const gm = { id: "g1", isGM: true };
		vi.stubGlobal("game", { users: new Map([[player.id, player], [gm.id, gm]]) });
		const ours = vi.fn((_data, { user }) => user?.id ?? null);
		const core = vi.fn(() => "core");
		vi.stubGlobal("CONFIG", { queries: { [`${SYSTEM_ID}.ask`]: ours, dialog: core } });
		registerQueryAskers();
		// v13: only {timeout} from core, so the id the sender added is read.
		expect(CONFIG.queries[`${SYSTEM_ID}.ask`]({ userId: "p1" }, { timeout: 1 })).toBe("p1");
		expect(CONFIG.queries[`${SYSTEM_ID}.ask`]({ userId: "g1" }, { timeout: 1 })).toBeNull();
		// v14: core's context wins.
		expect(CONFIG.queries[`${SYSTEM_ID}.ask`]({ userId: "p1" }, { user: gm })).toBe("g1");
		expect(CONFIG.queries.dialog).toBe(core);
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const late = vi.fn((_data, { user }) => user?.id ?? null);
		CONFIG.queries[`${SYSTEM_ID}.late`] = late;
		expect(warn).toHaveBeenCalledOnce();
		expect(CONFIG.queries[`${SYSTEM_ID}.late`]({ userId: "p1" }, {})).toBe("p1");
		CONFIG.queries.other = core;
		expect(CONFIG.queries.other).toBe(core);
		warn.mockRestore();
	});

	it("leaves a handler that reads its own sender as it is", () => {
		vi.stubGlobal("game", { users: new Map() });
		const own = Object.assign(vi.fn(() => "own"), { withAsker: true });
		vi.stubGlobal("CONFIG", { queries: { [`${SYSTEM_ID}.own`]: own } });
		registerQueryAskers();
		expect(CONFIG.queries[`${SYSTEM_ID}.own`]).toBe(own);
	});
});

describe("queryUser", () => {
	it("sends the query with the sender's id, which v13's handlers read (F-055)", async () => {
		vi.stubGlobal("game", { user: { id: "g1" } });
		const user = { query: vi.fn(async () => "answer") };
		await expect(queryUser(user, `${SYSTEM_ID}.ask`, { side: "a" }, { timeout: 5 })).resolves.toBe("answer");
		expect(user.query).toHaveBeenCalledWith(`${SYSTEM_ID}.ask`, { side: "a", userId: "g1" }, { timeout: 5 });
	});
});
