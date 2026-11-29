/**
 * The welcome card (module/chat/welcome-card.js): whispered to the GCs once a world, naming the
 * recommended modules and which are on. Run without --modules, the sandbox has none of the
 * animation modules, so that feature reads as needing them.
 */
import { postWelcome } from "../../module/chat/welcome-card.js";
import { SETTINGS } from "../../module/settings.js";
import { describe, expect, it, waitFor } from "./harness.js";
import { clickCard, flagOf, loc, rendered, setting } from "./helpers.js";

const welcomes = () => game.messages.filter((message) => flagOf(message, "welcome"));

describe("welcome", () => {
	it("is whispered to the GCs once, as the world first loads", () => {
		expect(welcomes().length, "one welcome card").toBe(1);
		expect(setting(SETTINGS.welcomePosted)).toBe(true);
		const gcs = game.users.filter((user) => user.isGM).map((user) => user.id);
		expect(welcomes()[0].whisper.toSorted()).toEqual(gcs.toSorted());
	});

	it("shows which modules are on, and what a feature still needs", async () => {
		const message = await postWelcome();
		const card = await rendered(message, (element) => element.querySelector("[data-welcome-ready]")?.textContent);
		const feature = (key) => card.querySelector(`[data-welcome-feature="${key}"]`);
		const rows = [...feature("animations").querySelectorAll("[data-welcome-module]")];
		expect(rows.length, "a row per animation module").toBe(4);
		const aa = game.modules.get("autoanimations")?.active;
		const aaRow = feature("animations").querySelector("[data-welcome-module='Automated Animations']");
		expect(aaRow?.classList.contains("is-on"), "Automated Animations' row").toBe(Boolean(aa));
		const tag = feature("animations").querySelector("[data-welcome-ready]").textContent;
		// Sequencer and a JB2A are what it needs; Automated Animations adds its menus (M161).
		const needed = game.modules.get("sequencer")?.active && ["JB2A_DnD5e", "jb2a_patreon"].some((id) => game.modules.get(id)?.active);
		if (!needed) expect(tag.includes("Sequencer") || tag.includes("JB2A"), `"${tag}" names what it needs`).toBe(true);
		else if (!aa) expect(tag.includes("Automated Animations"), `"${tag}" names what A-A would add`).toBe(true);
		else expect(tag).toBe(loc("spycraft.welcome.working"));
		const dice = game.modules.get("dice-so-nice")?.active;
		expect(feature("dice").querySelector("[data-welcome-ready]").textContent).toBe(dice ? loc("spycraft.welcome.working") : loc("spycraft.welcome.needs", { modules: "Dice So Nice" }));
	});

	it("opens Manage Modules from its button", async () => {
		const message = await postWelcome();
		await clickCard(message, "[data-welcome-action='modules']");
		const { ModuleManagement } = foundry.applications.sidebar.apps;
		const app = await waitFor(() => [...foundry.applications.instances.values()].find((open) => open instanceof ModuleManagement && open.rendered), { message: "Manage Modules to open" });
		await app.close();
	});
});
