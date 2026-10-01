/**
 * The GC's test macros (tests/macros/, module/test-macros.js): each script run as its macro would
 * run it, and what it makes checked.
 */
import { describe, expect, it } from "./harness.js";

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

/** Run a test macro's script, as a script macro runs its command. */
async function runMacro(file) {
	const response = await fetch(foundry.utils.getRoute(`systems/${game.system.id}/tests/macros/${file}`));
	expect(response.ok, `the ${file} script`).toBe(true);
	await new AsyncFunction(await response.text())();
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
	}, { timeout: 300_000 });
});
