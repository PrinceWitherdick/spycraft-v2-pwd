import { existsSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	NEW_AGENT_HOTBAR_FLAG,
	NEW_AGENT_IMAGE,
	NEW_AGENT_MACRO_COMMAND,
	NEW_AGENT_MACRO_FLAG,
	ensureNewAgentHotbar,
	ensureNewAgentMacro
} from "../module/apps/new-agent-macro.js";
import { SETTINGS } from "../module/settings.js";
import { SYSTEM_ID } from "../module/system-id.js";
import { systemFile } from "../scripts/files.js";

const AsyncFunction = (async () => {}).constructor;

/** The macro as game.macros holds it. */
const worldMacro = (props = {}) => ({
	id: "new",
	command: NEW_AGENT_MACRO_COMMAND,
	canExecute: true,
	update: vi.fn(),
	getFlag: (scope, key) => scope === SYSTEM_ID && key === NEW_AGENT_MACRO_FLAG,
	...props
});

afterEach(() => {
	for (const key of ["game", "CONFIG", "CONST", "foundry"]) delete globalThis[key];
});

describe("New Agent macro", () => {
	it("wears the agent's picture", () => {
		expect(existsSync(systemFile(NEW_AGENT_IMAGE))).toBe(true);
	});

	it("opens the builder for an agent not made yet", async () => {
		const openBuilder = vi.fn();
		await new AsyncFunction("game", NEW_AGENT_MACRO_COMMAND)({ system: { api: { openBuilder } } });
		expect(openBuilder).toHaveBeenCalledWith();
	});
});

describe("ensureNewAgentMacro", () => {
	function installWorld({ isGM = true, activeGM = true, seeded = false, existing = null } = {}) {
		const user = { id: "gc", isGM };
		const create = vi.fn();
		const setSetting = vi.fn();
		globalThis.game = {
			user,
			users: { activeGM: activeGM ? user : { id: "other" } },
			macros: { find: (test) => [existing].filter(Boolean).find(test) },
			settings: {
				get: (scope, key) => scope === SYSTEM_ID && key === SETTINGS.newAgentMacroSeeded && seeded,
				set: setSetting
			},
			i18n: { localize: (key) => key }
		};
		globalThis.CONFIG = { Macro: { documentClass: { create } } };
		globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { LIMITED: 1 } };
		return { create, setSetting };
	}

	it("gives a new world a copy every player can run, once", async () => {
		const { create, setSetting } = installWorld();
		await ensureNewAgentMacro();
		expect(create).toHaveBeenCalledWith(expect.objectContaining({
			name: "spycraft.builder.newAgent",
			type: "script",
			img: NEW_AGENT_IMAGE,
			command: NEW_AGENT_MACRO_COMMAND,
			ownership: { default: 1 },
			flags: { [SYSTEM_ID]: { [NEW_AGENT_MACRO_FLAG]: true } }
		}));
		expect(setSetting).toHaveBeenCalledWith(SYSTEM_ID, SETTINGS.newAgentMacroSeeded, true);
	});

	it("is left to the active GC, and a deleted copy stays deleted", async () => {
		for (const options of [{ isGM: false }, { activeGM: false }, { seeded: true }]) {
			const { create } = installWorld(options);
			await ensureNewAgentMacro();
			expect(create).not.toHaveBeenCalled();
		}
	});
});

describe("ensureNewAgentHotbar", () => {
	function installWorld({ isGM = false, placed = false, macro = worldMacro(), hotbar = {} } = {}) {
		const update = vi.fn();
		const setFlag = vi.fn();
		globalThis.game = {
			user: { isGM, hotbar, update, setFlag, getFlag: (scope, key) => scope === SYSTEM_ID && key === NEW_AGENT_HOTBAR_FLAG && placed },
			macros: { find: (test) => [macro].filter(Boolean).find(test) }
		};
		globalThis.foundry = { utils: { objectsEqual: (a, b) => JSON.stringify(a) === JSON.stringify(b) } };
		return { update, setFlag };
	}

	it("puts the macro in a player's slot 1, moving theirs along, once", async () => {
		const { update, setFlag } = installWorld({ hotbar: { 1: "mine" } });
		await ensureNewAgentHotbar();
		expect(update).toHaveBeenCalledWith({ hotbar: { 1: "new", 2: "mine" } }, expect.objectContaining({ diff: false }));
		expect(setFlag).toHaveBeenCalledWith(SYSTEM_ID, NEW_AGENT_HOTBAR_FLAG, true);
	});

	it("leaves GCs, players it has placed, and a macro they can't run alone", async () => {
		for (const options of [{ isGM: true }, { placed: true }, { macro: null }, { macro: worldMacro({ canExecute: false }) }]) {
			const { update, setFlag } = installWorld(options);
			await ensureNewAgentHotbar();
			expect(update).not.toHaveBeenCalled();
			expect(setFlag).not.toHaveBeenCalled();
		}
	});
});
