import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	IMPORT_HOTBAR_FLAG,
	IMPORT_MACRO_COMMAND,
	IMPORT_MACRO_FLAG,
	IMPORT_MACRO_IMG,
	LAST_SLOT,
	ensureImportHotbar,
	ensureImportMacro,
	importSlot
} from "../../module/importer/macro.js";
import { SETTINGS } from "../../module/settings.js";
import { SYSTEM_ID, SYSTEM_PATH } from "../../module/system-id.js";

const root = join(import.meta.dirname, "../..");
const AsyncFunction = (async () => {}).constructor;

/** A macro as game.macros holds it. */
const worldMacro = (props = {}) => ({
	id: "import",
	command: IMPORT_MACRO_COMMAND,
	update: vi.fn(),
	getFlag: (scope, key) => scope === SYSTEM_ID && key === IMPORT_MACRO_FLAG,
	...props
});

afterEach(() => {
	for (const key of ["game", "CONFIG"]) delete globalThis[key];
});

describe("Import Book macro", () => {
	it("wears a picture the system ships", () => {
		expect(existsSync(join(root, IMPORT_MACRO_IMG.replace(`${SYSTEM_PATH}/`, "")))).toBe(true);
	});

	it("opens the importer", async () => {
		const openBookImport = vi.fn();
		await new AsyncFunction("game", IMPORT_MACRO_COMMAND)({ system: { api: { openBookImport } } });
		expect(openBookImport).toHaveBeenCalledOnce();
	});
});

describe("importSlot", () => {
	it("is the slot Foundry labels 0", () => {
		expect(LAST_SLOT).toBe(10);
		expect(importSlot({ 1: "mine" }, "import")).toBe(10);
		expect(importSlot(undefined, "import")).toBe(10);
	});

	it("leaves the macro where it is, and a user's own macro in slot 0", () => {
		expect(importSlot({ 3: "import" }, "import")).toBeNull();
		expect(importSlot({ 10: "mine" }, "import")).toBeNull();
	});
});

describe("ensureImportMacro", () => {
	function installWorld({ isGM = true, activeGM = true, seeded = false, existing = null } = {}) {
		const user = { id: "gm", isGM };
		const create = vi.fn();
		const setSetting = vi.fn();
		globalThis.game = {
			user,
			users: { activeGM: activeGM ? user : { id: "other" } },
			macros: { find: (test) => [existing].filter(Boolean).find(test) },
			settings: {
				get: (scope, key) => scope === SYSTEM_ID && key === SETTINGS.bookMacroSeeded && seeded,
				set: setSetting
			},
			i18n: { localize: (key) => key }
		};
		globalThis.CONFIG = { Macro: { documentClass: { create } } };
		return { create, setSetting };
	}

	it("does nothing for players or a GM who isn't the active GM", async () => {
		for (const options of [{ isGM: false }, { activeGM: false }]) {
			const { create } = installWorld(options);
			await ensureImportMacro();
			expect(create).not.toHaveBeenCalled();
		}
	});

	it("gives a new world its flagged copy, once", async () => {
		const { create, setSetting } = installWorld();
		await ensureImportMacro();
		expect(create).toHaveBeenCalledWith(expect.objectContaining({
			name: "spycraft.importer.macroName",
			type: "script",
			img: IMPORT_MACRO_IMG,
			command: IMPORT_MACRO_COMMAND,
			flags: { [SYSTEM_ID]: { [IMPORT_MACRO_FLAG]: true } }
		}));
		expect(setSetting).toHaveBeenCalledWith(SYSTEM_ID, SETTINGS.bookMacroSeeded, true);
	});

	it("leaves a deleted copy deleted", async () => {
		const { create } = installWorld({ seeded: true });
		await ensureImportMacro();
		expect(create).not.toHaveBeenCalled();
	});

	it("brings an existing copy's script up to date and keeps its name", async () => {
		const existing = worldMacro({ name: "My Importer", command: "old" });
		const { create } = installWorld({ seeded: true, existing });
		await ensureImportMacro();
		expect(existing.update).toHaveBeenCalledWith({ command: IMPORT_MACRO_COMMAND });
		expect(create).not.toHaveBeenCalled();
	});
});

describe("ensureImportHotbar", () => {
	function installWorld({ isGM = true, placed = false, macro = worldMacro(), hotbar = {} } = {}) {
		const assign = vi.fn();
		const setFlag = vi.fn();
		globalThis.game = {
			user: { isGM, hotbar, assignHotbarMacro: assign, setFlag, getFlag: (scope, key) => scope === SYSTEM_ID && key === IMPORT_HOTBAR_FLAG && placed },
			macros: { find: (test) => [macro].filter(Boolean).find(test) }
		};
		return { assign, setFlag };
	}

	it("puts the macro in a GM's slot 0, once", async () => {
		const { assign, setFlag } = installWorld({ hotbar: { 1: "mine" } });
		await ensureImportHotbar();
		expect(assign).toHaveBeenCalledWith(expect.objectContaining({ id: "import" }), 10);
		expect(setFlag).toHaveBeenCalledWith(SYSTEM_ID, IMPORT_HOTBAR_FLAG, true);
	});

	it("remembers a GM whose slot 0 is taken, without moving their macro", async () => {
		const { assign, setFlag } = installWorld({ hotbar: { 10: "mine" } });
		await ensureImportHotbar();
		expect(assign).not.toHaveBeenCalled();
		expect(setFlag).toHaveBeenCalledWith(SYSTEM_ID, IMPORT_HOTBAR_FLAG, true);
	});

	it("leaves players, GMs it has already placed, and worlds without the macro alone", async () => {
		for (const options of [{ isGM: false }, { placed: true }, { macro: null }]) {
			const { assign, setFlag } = installWorld(options);
			await ensureImportHotbar();
			expect(assign).not.toHaveBeenCalled();
			expect(setFlag).not.toHaveBeenCalled();
		}
	});
});
