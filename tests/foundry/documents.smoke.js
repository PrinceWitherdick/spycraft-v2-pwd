import { AGENT_IMAGE, NPC_IMAGE } from "../../module/documents/actor.js";
import { V14_ONLY_ICONS } from "../../module/rules/core-icons.js";
import { describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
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
	}

	// One agent holding a blank item of every type: its sheet is checked once, then each item's own.
	it("blank items of every type render on an agent, and on their own sheets there", async () => {
		const actor = await makeActor("agent");
		const items = await actor.createEmbeddedDocuments("Item", ITEM_TYPES.map((type) => ({ name: `Smoke ${type}`, type })));
		// Made side by side, so not always in the order given.
		expect(items.map((item) => item.type).sort()).toEqual([...ITEM_TYPES].sort());
		const sheet = await checkSheet(actor);
		await sheet.close({ animate: false });
		for (const item of items) {
			stage(`the ${item.type} item`);
			await checkSheet(item);
			await item.sheet.close({ animate: false });
		}
	});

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

	it("an agent's tokens go by its code name, or its name without one, and follow a rename", async () => {
		const plain = await makeActor("agent", { name: "Smoke Plain Agent" });
		expect(plain.prototypeToken.name, "no code name").toBe("Smoke Plain Agent");
		const agent = await makeActor("agent", { name: "Smoke Named Agent", system: { details: { codeName: "Kestrel" } } });
		expect(agent.prototypeToken.name, "code name").toBe("Kestrel");
		const scene = await foundry.documents.Scene.create({ name: "Smoke token names" });
		try {
			const [token] = await scene.createEmbeddedDocuments("Token", [await agent.getTokenDocument({ x: 0, y: 0 })]);
			await agent.update({ "system.details.codeName": "Osprey" });
			expect(agent.prototypeToken.name, "a new code name").toBe("Osprey");
			await waitFor(() => token.name === "Osprey", { message: "the placed token to follow" });
			await agent.update({ "system.details.codeName": "" });
			expect(agent.prototypeToken.name, "code name cleared").toBe("Smoke Named Agent");
			await agent.update({ "prototypeToken.name": "Bird" });
			await agent.update({ name: "Smoke Renamed Agent", "system.details.codeName": "Heron" });
			expect(agent.prototypeToken.name, "a token's own name is kept").toBe("Bird");
		} finally {
			await scene.delete();
		}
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

	it("a core icon Foundry 13 hasn't got is read as one both cores have, on an actor, its token and its items (F-004)", async () => {
		const old = "icons/environment/vehicles/car-automobile-classic.webp";
		const now = V14_ONLY_ICONS[old];
		const vehicle = await makeActor("vehicle", { img: old, prototypeToken: { texture: { src: old } } });
		expect(vehicle.img, "the actor's picture").toBe(now);
		expect(vehicle.prototypeToken.texture.src, "its token's").toBe(now);
		const [item] = await vehicle.createEmbeddedDocuments("Item", [{ name: "Smoke machete", type: "weapon", img: "icons/weapons/swords/machete.webp" }]);
		expect(item.img, "an item's").toBe(V14_ONLY_ICONS["icons/weapons/swords/machete.webp"]);
		const response = await fetch(foundry.utils.getRoute(now), { method: "HEAD" });
		expect(response.ok, `${now} exists on this core`).toBe(true);
	});
});
