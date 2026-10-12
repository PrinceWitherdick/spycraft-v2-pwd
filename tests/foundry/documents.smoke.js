import { AGENT_IMAGE, NPC_IMAGE } from "../../module/documents/actor.js";
import { describe, expect, it, makeActor, waitFor } from "./harness.js";
import { change } from "./helpers.js";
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

	it("a new agent starts with the spy portrait and token, an NPC with the blank face, a vehicle with core's", async () => {
		const agent = await makeActor("agent");
		expect(agent.img).toBe(AGENT_IMAGE);
		expect(agent.prototypeToken.texture.src).toBe(AGENT_IMAGE);
		const npc = await makeActor("npc");
		expect(npc.img).toBe(NPC_IMAGE);
		expect(npc.prototypeToken.texture.src).toBe(NPC_IMAGE);
		const vehicle = await makeActor("vehicle");
		expect(vehicle.img).toBe(CONST.DEFAULT_TOKEN);
	});

	it("new actors' tokens show their name on hover, and tokens don't turn to face their path", async () => {
		for (const type of ACTOR_TYPES) {
			const actor = await makeActor(type);
			expect(actor.prototypeToken.displayName, type).toBe(CONST.TOKEN_DISPLAY_MODES.HOVER);
		}
		const owner = await makeActor("npc", { prototypeToken: { displayName: CONST.TOKEN_DISPLAY_MODES.OWNER } });
		expect(owner.prototypeToken.displayName, "a chosen mode is kept").toBe(CONST.TOKEN_DISPLAY_MODES.OWNER);
		expect(game.settings.settings.get("core.tokenAutoRotate").default).toBe(false);
	});

	it("the agent sheet saves a typed name", async () => {
		const actor = await makeActor("agent");
		const sheet = await checkSheet(actor);
		const input = sheet.element.querySelector("input[name=name]");
		expect(input, "name input").toBeTruthy();
		change(input, "Renamed Agent");
		await waitFor(() => actor.name === "Renamed Agent", { message: "the name to save" });
	});

	it("the NPC sheet saves a typed name", async () => {
		const actor = await makeActor("npc");
		const sheet = await checkSheet(actor);
		const input = sheet.element.querySelector("input[name=name]");
		expect(input, "name input").toBeTruthy();
		change(input, "Renamed NPC");
		await waitFor(() => actor.name === "Renamed NPC", { message: "the name to save" });
	});
});
