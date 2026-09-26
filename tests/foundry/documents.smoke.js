import { describe, expect, it, makeActor, waitFor } from "./harness.js";
import { checkSheet } from "./sheet-checks.js";

const ACTOR_TYPES = ["agent", "npc", "vehicle", "organization"];
const ITEM_TYPES = [
	"class", "talent", "specialty", "feat", "weapon", "armor", "gear", "kit", "mechanism", "upgrade", "ammunition",
	"vehicle", "subplot", "contact"
];

describe("documents", () => {
	for (const type of ACTOR_TYPES) {
		it(`a blank ${type} renders every tab`, async () => {
			const actor = await makeActor(type);
			await checkSheet(actor);
			await actor.sheet.close();
		});
	}

	for (const type of ITEM_TYPES) {
		it(`a blank ${type} item renders`, async () => {
			const item = await Item.create({ name: `Smoke ${type}`, type });
			await checkSheet(item);
			await item.sheet.close();
		});

		it(`a blank ${type} item renders on an agent`, async () => {
			const actor = await makeActor("agent");
			const [item] = await actor.createEmbeddedDocuments("Item", [{ name: `Smoke ${type}`, type }]);
			await checkSheet(actor);
			await checkSheet(item);
		});
	}

	it("the agent sheet saves a typed name", async () => {
		const actor = await makeActor("agent");
		const sheet = await checkSheet(actor);
		const input = sheet.element.querySelector("input[name=name]");
		expect(input, "name input").toBeTruthy();
		input.value = "Renamed Agent";
		input.dispatchEvent(new Event("change", { bubbles: true }));
		await waitFor(() => actor.name === "Renamed Agent", { message: "the name to save" });
	});

	it("the NPC sheet saves a typed name", async () => {
		const actor = await makeActor("npc");
		const sheet = await checkSheet(actor);
		const input = sheet.element.querySelector("input[name=name]");
		expect(input, "name input").toBeTruthy();
		input.value = "Renamed NPC";
		input.dispatchEvent(new Event("change", { bubbles: true }));
		await waitFor(() => actor.name === "Renamed NPC", { message: "the name to save" });
	});
});
