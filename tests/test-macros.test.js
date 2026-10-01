import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SETTINGS } from "../module/settings.js";
import { SYSTEM_ID } from "../module/system-id.js";
import { TEST_MACROS, TEST_MACRO_FLAG, TEST_MACRO_IMG, ensureTestMacros, removeTestMacros } from "../module/test-macros.js";
import { systemFile } from "../scripts/files.js";

const [{ key, src }] = TEST_MACROS;
const script = readFileSync(systemFile(src), "utf8").trim();

afterEach(() => {
	for (const name of ["game", "CONFIG", "CONST", "foundry", "fetch", "ui"]) delete globalThis[name];
});

describe("test macros", () => {
	it("read scripts and wear a picture the system ships", () => {
		expect(existsSync(systemFile(TEST_MACRO_IMG))).toBe(true);
		for (const macro of TEST_MACROS) expect(existsSync(systemFile(macro.src))).toBe(true);
	});
});

/** A world with the GM active and the Test macros setting on, and the macro if one is given. */
function installWorld({ isGM = true, on = true, macro = null, seeded = [], folder = null, fileOk = true } = {}) {
	const create = vi.fn(async (data) => ({ id: "made", ...data }));
	const deleteDocuments = vi.fn();
	const setSetting = vi.fn();
	const warn = vi.fn();
	const user = { id: "gm", isGM };
	const macros = [macro].filter(Boolean);
	const values = { [SETTINGS.testMacros]: on, [SETTINGS.testMacrosSeeded]: seeded };
	globalThis.game = {
		user,
		users: { activeGM: user },
		i18n: { localize: (text) => text, format: (text) => text },
		macros: { find: (test) => macros.find(test), filter: (test) => macros.filter(test), some: (test) => macros.some(test) },
		folders: { find: (test) => [folder].filter(Boolean).find(test) },
		settings: {
			get: (scope, name) => (scope === SYSTEM_ID ? values[name] : undefined),
			set: setSetting
		}
	};
	globalThis.CONFIG = { Macro: { documentClass: { create, deleteDocuments } }, Folder: { documentClass: { create } } };
	globalThis.CONST = { DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0 } };
	globalThis.foundry = { utils: { getRoute: (path) => `/${path}` } };
	globalThis.fetch = vi.fn(async () => ({ ok: fileOk, text: async () => `${script}\n` }));
	globalThis.ui = { notifications: { warn } };
	return { create, deleteDocuments, setSetting, warn };
}

/** A test macro as game.macros holds it. */
const worldMacro = (props = {}) => ({
	id: "m1",
	folder: null,
	command: script,
	update: vi.fn(),
	getFlag: (scope, flag) => (scope === SYSTEM_ID && flag === TEST_MACRO_FLAG ? key : undefined),
	...props
});

/** The testing folder, as game.folders holds it. */
const testFolder = () => ({ id: "tests", type: "Macro", name: "spycraft.testMacros.folder", delete: vi.fn() });

describe("ensureTestMacros", () => {
	it("makes the macro in the testing folder, out of players' reach, once", async () => {
		const { create, setSetting } = installWorld();
		await ensureTestMacros();
		expect(create).toHaveBeenCalledWith({ name: "spycraft.testMacros.folder", type: "Macro" });
		expect(create).toHaveBeenCalledWith({
			name: "spycraft.testMacros.level5Agents",
			type: "script",
			scope: "global",
			img: TEST_MACRO_IMG,
			command: script,
			folder: "made",
			ownership: { default: 0 },
			flags: { [SYSTEM_ID]: { [TEST_MACRO_FLAG]: key } }
		});
		expect(setSetting).toHaveBeenCalledWith(SYSTEM_ID, SETTINGS.testMacrosSeeded, [key]);
	});

	it("reuses the folder a GM already has", async () => {
		const { create } = installWorld({ folder: { id: "kept", type: "Macro", name: "spycraft.testMacros.folder" } });
		await ensureTestMacros();
		expect(create).toHaveBeenCalledTimes(1);
		expect(create.mock.calls[0][0].folder).toBe("kept");
	});

	it("brings an existing macro's script up to date with the file", async () => {
		const macro = worldMacro({ command: "old" });
		const { create } = installWorld({ macro, seeded: [key] });
		await ensureTestMacros();
		expect(macro.update).toHaveBeenCalledWith({ command: script });
		expect(create).not.toHaveBeenCalled();
	});

	it("brings a macro given before the setting existed up to date, with the setting off", async () => {
		const macro = worldMacro({ command: "old" });
		const { create, setSetting } = installWorld({ macro, on: false, seeded: [key] });
		await ensureTestMacros();
		expect(macro.update).toHaveBeenCalledWith({ command: script });
		expect(create).not.toHaveBeenCalled();
		expect(setSetting).not.toHaveBeenCalled();
	});

	it("leaves a deleted macro deleted", async () => {
		const { create } = installWorld({ seeded: [key] });
		await ensureTestMacros();
		expect(create).not.toHaveBeenCalled();
		expect(globalThis.fetch).not.toHaveBeenCalled();
	});

	it("does nothing for players, with the setting off, or when the file can't be read", async () => {
		for (const options of [{ isGM: false }, { on: false }, { fileOk: false }]) {
			const { create, setSetting, warn } = installWorld(options);
			await ensureTestMacros();
			expect(create).not.toHaveBeenCalled();
			expect(setSetting).not.toHaveBeenCalled();
			expect(warn).not.toHaveBeenCalled();
		}
	});

	it("says so when the setting is turned on in a release without the scripts", async () => {
		const { create, warn } = installWorld({ fileOk: false });
		await ensureTestMacros({ notify: true });
		expect(create).not.toHaveBeenCalled();
		expect(warn).toHaveBeenCalledWith("spycraft.testMacros.missing");
	});
});

describe("removeTestMacros", () => {
	it("deletes the macros and their emptied folder, and forgets they were given", async () => {
		const folder = testFolder();
		const { deleteDocuments, setSetting } = installWorld({ macro: worldMacro(), seeded: [key], folder });
		await removeTestMacros();
		expect(deleteDocuments).toHaveBeenCalledWith(["m1"]);
		expect(folder.delete).toHaveBeenCalled();
		expect(setSetting).toHaveBeenCalledWith(SYSTEM_ID, SETTINGS.testMacrosSeeded, []);
	});

	it("keeps a folder the GC has put other macros in", async () => {
		const folder = testFolder();
		const own = { id: "own", folder, getFlag: () => undefined };
		const { deleteDocuments } = installWorld({ macro: own, folder });
		await removeTestMacros();
		expect(deleteDocuments).not.toHaveBeenCalled();
		expect(folder.delete).not.toHaveBeenCalled();
	});

	it("leaves it to the active GC", async () => {
		const { deleteDocuments, setSetting } = installWorld({ isGM: false, macro: worldMacro() });
		await removeTestMacros();
		expect(deleteDocuments).not.toHaveBeenCalled();
		expect(setSetting).not.toHaveBeenCalled();
	});
});
