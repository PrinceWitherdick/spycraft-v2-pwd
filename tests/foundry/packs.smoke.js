import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, it } from "./harness.js";
import { checkSheet } from "./sheet-checks.js";

// The counts the ROADMAP promises (M3, M6, M9).
const COUNTS = { classes: 30, talents: 28, specialties: 40, feats: 314, npcs: 79, organizations: 4, strategies: 137 };
// How many of each pack's entries to open on a sheet; all of the small ones.
const SAMPLE = 12;

const systemPacks = () => game.packs.filter((pack) => pack.metadata.packageName === SYSTEM_ID);

/** Every nth entry, so the sample spreads across the pack. */
const spread = (list, count) => list.length <= count ? list : list.filter((_, index) => index % Math.ceil(list.length / count) === 0);

describe("packs", () => {
	it("every entry loads and validates", async () => {
		for (const pack of systemPacks()) {
			const documents = await pack.getDocuments();
			expect(pack.invalidDocumentIds.size, `${pack.collection} invalid entries`).toBe(0);
			expect(documents.length, `${pack.collection} entries`).toBe(pack.index.size);
			const expected = COUNTS[pack.metadata.name];
			if (expected) expect(documents.length, `${pack.collection} count`).toBe(expected);
			for (const document of documents) {
				// Macros have no rules to cite, only a command to run.
				if (document.documentName === "Macro") expect(document.command, `${document.uuid} ${document.name} command`).toBeTruthy();
				// The guides are our own writing, with a page or more each.
				else if (document.documentName === "JournalEntry") expect(document.pages.size > 0, `${document.uuid} ${document.name} pages`).toBe(true);
				// A premade agent is a character, not a rule: its items cite the book instead.
				else if (document.type === "agent") expect(document.items.size > 0, `${document.uuid} ${document.name} items`).toBe(true);
				else expect(document.system.source, `${document.uuid} ${document.name} source`).toBeTruthy();
			}
		}
	}, { timeout: 120_000 });

	for (const name of ["classes", "talents", "specialties", "feats", "gear", "gadgets", "armor", "weapons", "vehicles", "upgrades", "npcs", "organizations", "strategies"]) {
		it(`a sample of ${name} renders`, async () => {
			const pack = game.packs.get(`${SYSTEM_ID}.${name}`);
			const documents = await pack.getDocuments();
			const sample = name === "classes" || name === "organizations" ? documents : spread(documents, SAMPLE);
			for (const document of sample) {
				const sheet = await checkSheet(document);
				await sheet.close({ animate: false });
			}
		}, { timeout: 120_000 });
	}
});
