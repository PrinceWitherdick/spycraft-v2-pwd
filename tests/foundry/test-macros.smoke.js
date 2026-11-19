/**
 * The GC's test macros (tests/macros/, module/test-macros.js): each script run as its macro would
 * run it, and what it makes checked.
 */
import { describe, expect, it, waitFor } from "./harness.js";

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

/** Run a test macro's script, as a script macro runs its command, with `scope` in reach as Macro#execute gives it. */
async function runMacro(file, scope = {}) {
	const response = await fetch(foundry.utils.getRoute(`systems/${game.system.id}/tests/macros/${file}`));
	expect(response.ok, `the ${file} script`).toBe(true);
	await new AsyncFunction("scope", await response.text())(scope);
}

describe("test-macros", () => {
	it("builds a Level 5 agent for each base class, each with gear", async () => {
		await runMacro("level-5-agents.js");
		const folder = game.folders.find((entry) => entry.type === "Actor" && entry.name === "Level 5 test agents");
		const agents = folder.contents.filter((actor) => actor.type === "agent");
		const bases = (await game.packs.get(`${game.system.id}.classes`).getDocuments()).filter((cls) => cls.system.tier === "base");
		expect(agents.length, "an agent per base class").toBe(bases.length);
		// Mission picks, Possessions and the Lifestyle's vehicle (p217–221).
		for (const actor of agents) {
			const from = (source) => actor.items.filter((item) => item.system.pick?.source === source).length;
			expect(from("mission") > 0, `${actor.name}'s mission gear`).toBe(true);
			expect(from("possession") > 0, `${actor.name}'s Possessions`).toBe(true);
			expect(from("lifestyle") > 0, `${actor.name}'s vehicle`).toBe(true);
			expect(actor.system.details.codeName, `${actor.name}'s code name`).toBeTruthy();
			const players = game.users.filter((user) => !user.isGM && actor.testUserPermission(user, "OWNER"));
			expect(players.length, `${actor.name}'s player`).toBe(1);
			// Multiclassed (p66): every class held has a Career Level, and there's more than one.
			const classes = actor.items.filter((item) => item.type === "class").map((item) => item.id);
			const levelled = new Set(actor.system.advancement.map((entry) => entry.class));
			expect(classes.length > 1, `${actor.name}'s classes`).toBe(true);
			expect(classes.every((id) => levelled.has(id)), `${actor.name}'s levels in each class`).toBe(true);
			expect(actor.system.advancement.length, `${actor.name}'s Career Level`).toBe(5);
		}

		// An example of each other actor sheet, tied to the agents.
		const of = (type) => folder.contents.filter((actor) => actor.type === type);
		const [agency, cell] = ["Transnational Intelligence Service", "Isolated Cell"].map((name) => of("organization").find((actor) => actor.name === name));
		expect(agency, "the Agency").toBeTruthy();
		expect(cell, "the cell").toBeTruthy();
		expect(cell.system.parentId, "the cell's parent").toBe(agency.id);
		expect(agents.every((actor) => actor.system.organization.id === agency.id), "every agent in the Agency").toBe(true);
		expect(agents.filter((actor) => actor.system.organization.leader).length, "one leader").toBe(1);
		expect(agents.some((actor) => actor.system.organization.goalDice.length), "a member with goal dice").toBe(true);
		const npcs = of("npc");
		expect(npcs.length, "the NPCs").toBe(5);
		expect(npcs.filter((actor) => actor.system.organization.id === cell.id).length, "NPCs in the cell").toBe(3);
		const vehicles = of("vehicle");
		expect(vehicles.length, "the vehicles").toBe(4);
		expect(vehicles.filter((actor) => actor.system.driver).length, "vehicles with drivers").toBe(3);
		for (const actor of [agency, cell, ...npcs, ...vehicles]) {
			await actor.sheet.render({ force: true });
			await waitFor(() => actor.sheet.rendered, { message: `${actor.name}'s sheet` });
			await actor.sheet.close();
		}

		// A second run replaces everything rather than adding to it. One class is enough to show that.
		const [first] = bases;
		await runMacro("level-5-agents.js", { classes: [first.name] });
		expect(agents.some((actor) => game.actors.has(actor.id)), "the first run's agents gone").toBe(false);
		const flagged = game.actors.filter((actor) => actor.getFlag(game.system.id, "testAgent"));
		expect(flagged.filter((actor) => actor.type === "agent").length, "the second run's one agent").toBe(1);
		expect(flagged.length, "one set of test actors").toBe(1 + 2 + 5 + 4);
	}, { timeout: 420_000 });
});
