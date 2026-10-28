import { CONFLICT_HOOK, SETTINGS, getSetting, setSetting } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { STORE_DEFAULTS, ensureStore, storeEntry } from "../../module/world-store.js";
import { describe, expect, it, waitFor } from "./harness.js";

/** The flag changes the next update of the world store's entry carries. */
function nextStoreChange() {
	return new Promise((resolve) => {
		const id = Hooks.on("updateJournalEntry", (entry, changed) => {
			if (entry !== storeEntry()) return;
			Hooks.off("updateJournalEntry", id);
			resolve(changed.flags?.[SYSTEM_ID]?.store ?? {});
		});
	});
}

describe("world store", () => {
	it("holds the world state in one hidden journal entry players can read", async () => {
		const entry = storeEntry();
		expect(Boolean(entry), "the store").toBe(true);
		expect(game.journal.filter((journal) => journal.flags?.[SYSTEM_ID]?.worldStore)).toHaveLength(1);
		expect(entry.ownership.default).toBe(CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER);
		await ui.journal.render({ force: true });
		await waitFor(() => ui.journal.rendered, { message: "the journal directory" });
		expect(Boolean(ui.journal.element.querySelector(`[data-entry-id="${entry.id}"]`)), "the store in the sidebar").toBe(false);
	});

	it("reads back what's set, and sends only what changed", async () => {
		const before = foundry.utils.deepClone(getSetting(SETTINGS.conflicts));
		const conflicts = {
			...before,
			smokeA: { id: "smokeA", round: 1, sides: { a: { lead: 2, rolled: { "Actor.x.Item.y": 4 } } }, log: [1, 2] },
			smokeB: { id: "smokeB", round: 3 }
		};
		let fired = 0;
		const hook = Hooks.on(CONFLICT_HOOK, () => fired++);
		try {
			await setSetting(SETTINGS.conflicts, conflicts);
			expect(getSetting(SETTINGS.conflicts).smokeA, "a dotted key and a list").toEqual(conflicts.smokeA);
			expect(fired > 0, "the conflicts hook").toBe(true);

			const change = nextStoreChange();
			const next = foundry.utils.deepClone(conflicts);
			next.smokeA.round = 2;
			next.smokeA.log.push(3);
			await setSetting(SETTINGS.conflicts, next);
			const sent = await change;
			expect(Object.keys(sent.conflicts), "only the conflict that changed").toEqual(["smokeA"]);
			expect(getSetting(SETTINGS.conflicts).smokeA.log).toEqual([1, 2, 3]);

			const gone = foundry.utils.deepClone(next);
			delete gone.smokeB;
			delete gone.smokeA.sides.a.rolled;
			await setSetting(SETTINGS.conflicts, gone);
			expect("smokeB" in getSetting(SETTINGS.conflicts), "a deleted conflict").toBe(false);
			expect(getSetting(SETTINGS.conflicts).smokeA.sides.a).toEqual({ lead: 2 });
		} finally {
			Hooks.off(CONFLICT_HOOK, hook);
		}
	});

	it("moves what a world's settings held into a new store", async () => {
		const codes = { smokeCode: { name: "Smoke Code", challenges: 2 } };
		const kept = foundry.utils.deepClone(getSetting(SETTINGS.mission));
		await storeEntry().delete();
		// Without the store, the old setting is read.
		await game.settings.set(SYSTEM_ID, SETTINGS.codes, codes);
		expect(getSetting(SETTINGS.codes)).toEqual(codes);
		const entry = await ensureStore();
		expect(entry === storeEntry(), "the new store").toBe(true);
		expect(getSetting(SETTINGS.codes), "the codes moved").toEqual(codes);
		expect(game.settings.get(SYSTEM_ID, SETTINGS.codes), "the old setting cleared").toEqual(STORE_DEFAULTS.codes);
		// The harness puts the rest back as it does after any test.
		expect(getSetting(SETTINGS.mission) !== undefined).toBe(true);
		await setSetting(SETTINGS.mission, kept);
	});
});
