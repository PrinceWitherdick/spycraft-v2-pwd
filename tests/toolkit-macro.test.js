import { existsSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GM_TOOLKIT_IMAGE } from "../module/actions/gm-toolkit.js";
import {
	REQUEST_HOTBAR_FLAG,
	REQUEST_MACRO_COMMAND,
	REQUEST_MACRO_FLAG,
	REQUEST_MACRO_IMAGE,
	TOOLKIT_HOTBAR_FLAG,
	TOOLKIT_MACRO_COMMAND,
	TOOLKIT_MACRO_FLAG,
	ensureRequestHotbar,
	ensureRequestMacro,
	ensureToolkitHotbar,
	ensureToolkitMacro
} from "../module/actions/toolkit-macro.js";
import { SETTINGS } from "../module/settings.js";
import { SYSTEM_ID } from "../module/system-id.js";
import { systemFile } from "../scripts/files.js";

const AsyncFunction = (async () => {}).constructor;

/** A macro as game.macros holds it. */
const worldMacro = (props = {}) => ({
	id: "kit",
	command: TOOLKIT_MACRO_COMMAND,
	update: vi.fn(),
	getFlag: (scope, key) => scope === SYSTEM_ID && key === TOOLKIT_MACRO_FLAG,
	...props
});

afterEach(() => {
	for (const key of ["game", "CONFIG", "foundry"]) delete globalThis[key];
});

describe("Game Control macro", () => {
	it("wears the toolkit's picture", () => {
		expect(existsSync(systemFile(GM_TOOLKIT_IMAGE))).toBe(true);
	});

	it("opens the toolkit", async () => {
		const openGmToolkit = vi.fn();
		await new AsyncFunction("game", TOOLKIT_MACRO_COMMAND)({ system: { api: { openGmToolkit } } });
		expect(openGmToolkit).toHaveBeenCalledOnce();
	});
});

describe("ensureToolkitMacro", () => {
	function installWorld({ isGM = true, activeGM = true, seeded = false, existing = null } = {}) {
		const user = { id: "gc", isGM };
		const create = vi.fn();
		const setSetting = vi.fn();
		globalThis.game = {
			user,
			users: { activeGM: activeGM ? user : { id: "other" } },
			macros: { find: (test) => [existing].filter(Boolean).find(test) },
			settings: {
				get: (scope, key) => scope === SYSTEM_ID && key === SETTINGS.toolkitMacroSeeded && seeded,
				set: setSetting
			},
			i18n: { localize: (key) => key }
		};
		globalThis.CONFIG = { Macro: { documentClass: { create } } };
		return { create, setSetting };
	}

	it("does nothing for players or a GC who isn't the active one", async () => {
		for (const options of [{ isGM: false }, { activeGM: false }]) {
			const { create } = installWorld(options);
			await ensureToolkitMacro();
			expect(create).not.toHaveBeenCalled();
		}
	});

	it("gives a new world its flagged copy, once", async () => {
		const { create, setSetting } = installWorld();
		await ensureToolkitMacro();
		expect(create).toHaveBeenCalledWith(expect.objectContaining({
			name: "spycraft.gmToolkit.name",
			type: "script",
			img: GM_TOOLKIT_IMAGE,
			command: TOOLKIT_MACRO_COMMAND,
			flags: { [SYSTEM_ID]: { [TOOLKIT_MACRO_FLAG]: true } }
		}));
		expect(setSetting).toHaveBeenCalledWith(SYSTEM_ID, SETTINGS.toolkitMacroSeeded, true);
	});

	it("leaves a deleted copy deleted", async () => {
		const { create } = installWorld({ seeded: true });
		await ensureToolkitMacro();
		expect(create).not.toHaveBeenCalled();
	});

	it("renames a copy still called GC Toolkit to Game Control, and keeps a GC's own name", async () => {
		for (const [name, renamed] of [["GC Toolkit", true], ["GM Toolkit", true], ["My kit", false]]) {
			const existing = worldMacro({ name });
			installWorld({ seeded: true, existing });
			await ensureToolkitMacro();
			if (renamed) expect(existing.update).toHaveBeenCalledWith({ name: "spycraft.gmToolkit.name" });
			else expect(existing.update).not.toHaveBeenCalled();
		}
	});
});

describe("ensureToolkitHotbar", () => {
	function installWorld({ isGM = true, placed = false, macro = worldMacro(), hotbar = {} } = {}) {
		const update = vi.fn();
		const setFlag = vi.fn();
		globalThis.game = {
			user: { isGM, hotbar, update, setFlag, getFlag: (scope, key) => scope === SYSTEM_ID && key === TOOLKIT_HOTBAR_FLAG && placed },
			macros: { find: (test) => [macro].filter(Boolean).find(test) }
		};
		globalThis.foundry = { utils: { objectsEqual: (a, b) => JSON.stringify(a) === JSON.stringify(b) } };
		return { update, setFlag };
	}

	it("puts the macro in a GC's slot 1, moving theirs along, once", async () => {
		const { update, setFlag } = installWorld({ hotbar: { 1: "mine", 10: "import" } });
		await ensureToolkitHotbar();
		expect(update).toHaveBeenCalledWith({ hotbar: { 1: "kit", 2: "mine", 10: "import" } }, expect.objectContaining({ diff: false }));
		expect(setFlag).toHaveBeenCalledWith(SYSTEM_ID, TOOLKIT_HOTBAR_FLAG, true);
	});

	it("leaves players, GCs it has already placed, and worlds without the macro alone", async () => {
		for (const options of [{ isGM: false }, { placed: true }, { macro: null }]) {
			const { update, setFlag } = installWorld(options);
			await ensureToolkitHotbar();
			expect(update).not.toHaveBeenCalled();
			expect(setFlag).not.toHaveBeenCalled();
		}
	});
});

describe("Request a Roll macro", () => {
	it("opens the Request a Roll window", async () => {
		const openRollRequest = vi.fn();
		await new AsyncFunction("game", REQUEST_MACRO_COMMAND)({ system: { api: { openRollRequest } } });
		expect(openRollRequest).toHaveBeenCalledOnce();
	});

	it("gives a new world its flagged copy, once", async () => {
		const user = { id: "gc", isGM: true };
		const create = vi.fn();
		const setSetting = vi.fn();
		globalThis.game = {
			user,
			users: { activeGM: user },
			macros: { find: () => undefined },
			settings: { get: () => false, set: setSetting },
			i18n: { localize: (key) => key }
		};
		globalThis.CONFIG = { Macro: { documentClass: { create } } };
		await ensureRequestMacro();
		expect(create).toHaveBeenCalledWith(expect.objectContaining({
			name: "spycraft.rollRequest.appTitle",
			img: REQUEST_MACRO_IMAGE,
			command: REQUEST_MACRO_COMMAND,
			flags: { [SYSTEM_ID]: { [REQUEST_MACRO_FLAG]: true } }
		}));
		expect(setSetting).toHaveBeenCalledWith(SYSTEM_ID, SETTINGS.requestMacroSeeded, true);
	});

	it("goes in a GC's slot 2, once, moving theirs past the toolkit's and Import Book's slots", async () => {
		const update = vi.fn();
		const setFlag = vi.fn();
		const macro = {
			id: "ask",
			command: REQUEST_MACRO_COMMAND,
			getFlag: (scope, key) => scope === SYSTEM_ID && key === REQUEST_MACRO_FLAG
		};
		globalThis.game = {
			user: { isGM: true, hotbar: { 1: "kit", 2: "mine", 10: "import" }, update, setFlag, getFlag: () => false },
			macros: { find: (test) => [macro].find(test) }
		};
		globalThis.foundry = { utils: { objectsEqual: (a, b) => JSON.stringify(a) === JSON.stringify(b) } };
		await ensureRequestHotbar();
		expect(update).toHaveBeenCalledWith({ hotbar: { 1: "kit", 2: "ask", 3: "mine", 10: "import" } }, expect.objectContaining({ diff: false }));
		expect(setFlag).toHaveBeenCalledWith(SYSTEM_ID, REQUEST_HOTBAR_FLAG, true);
	});
});
