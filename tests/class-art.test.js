import { afterEach, describe, expect, it } from "vitest";
import { classArt } from "../module/apps/agent-builder/class-art.js";
import { forgetBookText, setBookTextForTests } from "../module/importer/book-text.js";
import { SYSTEM_ID } from "../module/system-id.js";

afterEach(() => forgetBookText());

describe("classArt", () => {
	const uuid = `Compendium.${SYSTEM_ID}.classes.Item.abc123`;

	it("finds a catalog entry's picture by its uuid, and a draft class's by the entry it came from", async () => {
		setBookTextForTests({ "classes.abc123": { page: 30, text: "", art: "worlds/w/art/soldier.webp" } });
		expect(await classArt({ uuid })).toBe("worlds/w/art/soldier.webp");
		expect(await classArt({ _stats: { compendiumSource: uuid } })).toBe("worlds/w/art/soldier.webp");
	});

	it("gives null without an import, a picture, or a compendium source", async () => {
		setBookTextForTests({ "classes.abc123": { page: 30, text: "" } });
		expect(await classArt({ uuid })).toBeNull();
		expect(await classArt({ uuid: "Item.local" })).toBeNull();
		expect(await classArt(null)).toBeNull();
		setBookTextForTests({});
		expect(await classArt({ uuid })).toBeNull();
	});
});
