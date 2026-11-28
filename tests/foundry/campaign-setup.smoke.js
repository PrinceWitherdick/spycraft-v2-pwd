/**
 * The GC's campaign setup (module/apps/CampaignSetupApp.js): opened from the GC Toolkit's Settings page, a ready-made
 * name filling the Organization field, Save writing the setup and the starting level, and new agents taking the
 * names where theirs are blank. The smoke worlds start with the setup seen (scripts/sandbox.js), so it never opens
 * over another test.
 */
import { describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
import { change, find, setSetting, setting } from "./helpers.js";
import { CampaignSetupApp } from "../../module/apps/CampaignSetupApp.js";
import { SETTINGS } from "../../module/settings.js";

describe("campaign setup", () => {
	it("isn't asked in a smoke world", () => {
		expect(setting(SETTINGS.campaignSetup)?.done, "the setup seen").toBe(true);
		expect(CampaignSetupApp.instance, "no setup window").toBeFalsy();
	});

	it("fills the Organization from a ready-made name, saves, and new agents take the names", async () => {
		const before = { setup: setting(SETTINGS.campaignSetup), level: setting(SETTINGS.startingLevel) };
		const made = [];
		try {
			stage("open from the Settings page");
			const toolkit = await game.system.api.openGmToolkit();
			await waitFor(() => toolkit?.rendered, { message: "the toolkit" });
			toolkit.changeTab("settings", "primary", { force: true });
			find(toolkit, "[data-action=openSettingsMenu][data-menu=setupMenu]").click();
			const app = await waitFor(() => CampaignSetupApp.instance?.rendered && CampaignSetupApp.instance, { message: "the setup window" });
			await toolkit.close({ animate: false });

			stage("a ready-made name");
			const chip = find(app, "[data-action=pickPreset][data-name='The Bureau']");
			chip.click();
			expect(find(app, "input[name=organization]").value).toBe("The Bureau");
			expect(chip.getAttribute("aria-pressed"), "the name picked pressed").toBe("true");
			expect(app.element.querySelectorAll("[data-action=pickPreset][aria-pressed=true]").length, "only that one").toBe(1);
			change(find(app, "input[name=campaign]"), "Operation Smoke");
			change(find(app, "input[name=startingLevel]"), "3");

			stage("save");
			find(app, "button[type=submit]").click();
			await waitFor(() => setting(SETTINGS.campaignSetup)?.organization === "The Bureau", { message: "the setup saved" });
			expect(setting(SETTINGS.campaignSetup)).toEqual({ done: true, organization: "The Bureau", campaign: "Operation Smoke" });
			expect(setting(SETTINGS.startingLevel)).toBe(3);
			await waitFor(() => !CampaignSetupApp.instance, { message: "the window closed" });

			stage("new agents");
			const faction = await makeActor("agent", { name: "Smoke setup Faction agent" });
			made.push(faction);
			expect(faction.system.faction).toBe("The Bureau");
			expect(faction.system.details.campaign).toBe("Operation Smoke");
			const own = await makeActor("agent", { name: "Smoke setup own agent", system: { faction: "Own outfit" } });
			made.push(own);
			expect(own.system.faction, "an agent's own faction kept").toBe("Own outfit");
			const freelancer = await makeActor("agent", { name: "Smoke setup Freelancer", system: { allegiance: "freelance" } });
			made.push(freelancer);
			expect(freelancer.system.faction, "a Freelancer answers to no one").toBe("");
		} finally {
			await setSetting(SETTINGS.campaignSetup, before.setup);
			await setSetting(SETTINGS.startingLevel, before.level);
			await CampaignSetupApp.instance?.close({ animate: false });
			for (const actor of made) await actor.delete();
		}
	});
});
