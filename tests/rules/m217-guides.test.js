import { readFileSync, readdirSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { packId } from "../../module/system-id.js";

// The window that opens a page is Foundry's; what's checked here is that each page named is one the pack holds.
vi.mock("../../module/actions/briefing.js", () => ({ openBriefingPage: () => {} }));

const folder = new URL("../../packs/src/journal/", import.meta.url);
const pages = readdirSync(folder).map((file) => JSON.parse(readFileSync(new URL(file, folder), "utf8")))
	.flatMap((entry) => (entry.pages ?? []).map((page) => `Compendium.${packId("journal")}.JournalEntry.${entry._id}.JournalEntryPage.${page._id}`));

describe("the guide's pages by topic (M217)", () => {
	let guide;
	beforeAll(async () => { guide = await import("../../module/apps/guide-pages.js"); });

	it("name pages the Guides pack holds", () => {
		for (const [topic, byReader] of Object.entries(guide.GUIDE_TOPICS)) {
			for (const [reader, page] of Object.entries(byReader)) expect(pages, `${topic}, for a ${reader}`).toContain(guide.guideUuid(page));
		}
	});

	it("give the GC and players a page each where both use the window", () => {
		for (const topic of ["start", "missions", "combat", "conflicts"]) {
			expect(Object.keys(guide.GUIDE_TOPICS[topic]).sort(), topic).toEqual(["gc", "player"]);
		}
	});
});
