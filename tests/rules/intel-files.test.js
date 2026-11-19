import { describe, expect, it } from "vitest";
import {
	MAX_SENDINGS,
	UNFILED,
	addReceipt,
	addSending,
	emptyFile,
	fileCabinet,
	fileOf,
	markShown,
	nextUnshown,
	normalizeIntelFiles,
	pruneFiles,
	receiptStage,
	receiptTally
} from "../../module/rules/intel-files.js";

const EMPTY = { files: {} };
const PAGE = "JournalEntry.aaa.JournalEntryPage.bbb";
const sending = (id, extra = {}) => ({ id, at: 1000, mission: 3, to: [], audience: ["ann", "bob"], reader: "", style: "terminal", ...extra });

describe("the GC's Intel files", () => {
	it("reads a missing or broken store as no files", () => {
		expect(normalizeIntelFiles(undefined)).toEqual(EMPTY);
		expect(normalizeIntelFiles({ files: "x" })).toEqual(EMPTY);
		expect(normalizeIntelFiles({ files: { [PAGE]: null } })).toEqual(EMPTY);
		expect(fileOf(EMPTY, PAGE)).toEqual(emptyFile());
	});

	it("drops a receipt from someone a sending didn't go to, and a mark's details from a file not shown", () => {
		const stored = { files: { [PAGE]: { shown: false, shownAt: 5, shownBy: "hand", sent: [{ ...sending("t1"), receipts: { ann: { opened: 7 }, eve: { opened: 9 } } }, { at: 2 }] } } };
		const file = normalizeIntelFiles(stored).files[PAGE];
		expect(file.shownAt).toBe(0);
		expect(file.shownBy).toBe("");
		expect(file.sent).toHaveLength(1);
		expect(file.sent[0].receipts).toEqual({ ann: { opened: 7, finished: 0 } });
	});

	it("marks a briefing shown when it's sent, and keeps the first mark", () => {
		const once = addSending(EMPTY, PAGE, sending("t1"));
		expect(fileOf(once, PAGE)).toMatchObject({ shown: true, shownAt: 1000, shownMission: 3, shownBy: "sent" });
		const twice = addSending(once, PAGE, sending("t2", { at: 2000, mission: 4 }));
		expect(fileOf(twice, PAGE)).toMatchObject({ shownAt: 1000, shownMission: 3 });
		expect(fileOf(twice, PAGE).sent.map((entry) => entry.id)).toEqual(["t1", "t2"]);
		// The store it was given isn't changed.
		expect(EMPTY).toEqual({ files: {} });
	});

	it("keeps the newest sendings only", () => {
		let state = EMPTY;
		for (let index = 0; index < MAX_SENDINGS + 3; index++) state = addSending(state, PAGE, sending(`t${index}`));
		const { sent } = fileOf(state, PAGE);
		expect(sent).toHaveLength(MAX_SENDINGS);
		expect(sent.at(-1).id).toBe(`t${MAX_SENDINGS + 2}`);
		expect(sent[0].id).toBe("t3");
	});

	it("marks a briefing shown by hand, and clears the mark without losing its sendings", () => {
		const marked = markShown(EMPTY, PAGE, true, { at: 50, mission: 2 });
		expect(fileOf(marked, PAGE)).toMatchObject({ shown: true, shownAt: 50, shownMission: 2, shownBy: "hand" });
		// Marking it again changes nothing.
		expect(markShown(marked, PAGE, true, { at: 99 })).toBe(marked);
		const sent = addSending(EMPTY, PAGE, sending("t1"));
		const cleared = markShown(sent, PAGE, false);
		expect(fileOf(cleared, PAGE).shown).toBe(false);
		expect(fileOf(cleared, PAGE).sent).toHaveLength(1);
	});

	it("records each player's receipt once, at its first time", () => {
		const sent = addSending(EMPTY, PAGE, sending("t1"));
		const opened = addReceipt(sent, "t1", "ann", "opened", 1100);
		expect(opened).toMatchObject({ known: true, changed: true });
		expect(fileOf(opened.state, PAGE).sent[0].receipts.ann).toEqual({ opened: 1100, finished: 0 });
		const again = addReceipt(opened.state, "t1", "ann", "opened", 1500);
		expect(again).toMatchObject({ known: true, changed: false });
		expect(again.state).toBe(opened.state);
		const finished = addReceipt(opened.state, "t1", "ann", "finished", 1900);
		expect(fileOf(finished.state, PAGE).sent[0].receipts.ann).toEqual({ opened: 1100, finished: 1900 });
	});

	it("takes a browser that finished without opening to have opened then", () => {
		const sent = addSending(EMPTY, PAGE, sending("t1"));
		const { state } = addReceipt(sent, "t1", "bob", "finished", 1700);
		expect(fileOf(state, PAGE).sent[0].receipts.bob).toEqual({ opened: 1700, finished: 1700 });
	});

	it("refuses a receipt from someone it wasn't sent to, for a transmission it doesn't know, or of no known stage", () => {
		const sent = addSending(EMPTY, PAGE, sending("t1"));
		for (const result of [addReceipt(sent, "t1", "eve", "opened", 5), addReceipt(sent, "nope", "ann", "opened", 5), addReceipt(sent, "t1", "ann", "skimmed", 5)]) {
			expect(result).toEqual({ state: sent, known: false, changed: false });
		}
	});

	it("tallies who opened and who read to the end", () => {
		let state = addSending(EMPTY, PAGE, sending("t1", { audience: ["ann", "bob", "cy"] }));
		state = addReceipt(state, "t1", "ann", "finished", 10).state;
		state = addReceipt(state, "t1", "bob", "opened", 11).state;
		const [entry] = fileOf(state, PAGE).sent;
		expect(receiptTally(entry)).toEqual({ audience: 3, opened: 2, finished: 1 });
		expect(["ann", "bob", "cy"].map((id) => receiptStage(entry, id))).toEqual(["finished", "opened", "sent"]);
	});

	it("forgets the files of briefings that are gone", () => {
		const state = markShown(markShown(EMPTY, PAGE, true), "gone", true);
		expect(Object.keys(pruneFiles(state, [PAGE]).files)).toEqual([PAGE]);
		expect(pruneFiles(state, [PAGE, "gone"])).toBe(state);
	});

	it("files briefings in a drawer for each folder, and filters them", () => {
		const pages = [
			{ uuid: "a", drawer: "f1", drawerName: "Act one" },
			{ uuid: "b", drawer: UNFILED, drawerName: "Unfiled" },
			{ uuid: "c", drawer: "f1", drawerName: "Act one" }
		];
		const state = markShown(EMPTY, "c", true);
		const all = fileCabinet(pages, state);
		expect(all.map((drawer) => [drawer.id, drawer.total, drawer.shown, drawer.files.map((file) => file.uuid)])).toEqual([["f1", 2, 1, ["a", "c"]], [UNFILED, 1, 0, ["b"]]]);
		// A drawer the filter empties is left out; the counts are of all its briefings.
		const shown = fileCabinet(pages, state, { filter: "shown" });
		expect(shown.map((drawer) => [drawer.id, drawer.total, drawer.files.map((file) => file.uuid)])).toEqual([["f1", 2, ["c"]]]);
		expect(fileCabinet(pages, state, { filter: "unshown" }).flatMap((drawer) => drawer.files.map((file) => file.uuid))).toEqual(["a", "b"]);
		expect(nextUnshown(pages, state)?.uuid).toBe("a");
		expect(nextUnshown([pages[2]], state)).toBe(null);
	});
});
