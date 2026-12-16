/**
 * The premade agents pack (M55, scripts/premades.js): one Level 1 agent for each archetype. Each is
 * opened from the compendium, imported into the world as a player or GC would, and its sheet must
 * show every tab without warnings, unlocalized keys or broken numbers.
 */
import { describe, expect, it } from "./harness.js";
import { checkSheet } from "./sheet-checks.js";
import { ARCHETYPE_FLAG } from "../../module/actions/archetypes.js";
import { ARCHETYPES } from "../../module/archetypes/index.js";
import { SYSTEM_ID } from "../../module/system-id.js";

const pack = () => game.packs.get(`${SYSTEM_ID}.agents`);

/** The premade built from an archetype, from the compendium. */
async function premade(key) {
	const documents = await pack().getDocuments();
	const document = documents.find((entry) => entry.getFlag(SYSTEM_ID, ARCHETYPE_FLAG) === key);
	expect(document, `a premade for ${key}`).toBeTruthy();
	return document;
}

describe("premade agents", () => {
	it("hold one valid agent for each archetype", async () => {
		const documents = await pack().getDocuments();
		expect(pack().invalidDocumentIds.size, "invalid entries").toBe(0);
		expect(documents.every((document) => document.type === "agent")).toBe(true);
		expect(documents.map((document) => document.getFlag(SYSTEM_ID, ARCHETYPE_FLAG)).sort()).toEqual(ARCHETYPES.map(({ key }) => key).sort());
	});

	for (const archetype of ARCHETYPES) {
		it(`${archetype.key}: imports at Level 1 and shows a clean sheet`, async () => {
			const source = await premade(archetype.key);
			const actor = await Actor.implementation.create(game.actors.fromCompendium(source));
			expect(actor.system.careerLevel).toBe(1);
			expect(actor.items.get(actor.system.advancement[0].class)?.name).toBe(archetype.classes[0]);
			expect(actor.system.details.codeName, "code name").toBeTruthy();
			expect(actor.system.warnings.map(({ key }) => key)).toEqual([]);
			// The armor and helmet the build puts on come worn (F-003).
			for (const item of actor.items.filter((entry) => entry.type === "armor" || (entry.type === "upgrade" && /^Helmet\b/.test(entry.name)))) {
				expect(item.system.worn, `${item.name} worn`).toBe(true);
			}
			const sheet = await checkSheet(actor);
			expect(sheet.element.querySelector(".spycraft-warnings")?.innerText.trim() ?? "", "the sheet's warnings").toBe("");
			await sheet.close({ animate: false });
		});
	}
});
