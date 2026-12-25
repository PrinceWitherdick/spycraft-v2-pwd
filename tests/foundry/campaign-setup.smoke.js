/**
 * The GC's campaign setup, on Game Control's Campaign page (module/sheets/toolkit-campaign.js): reached from the
 * Settings page and Foundry's settings window, a ready-made name filling the Organization, each field written as it's
 * changed, and new agents taking the names where theirs are blank. Shown once when a GC first opens a world; the smoke
 * worlds start with it shown (scripts/sandbox.js), so it never opens over another test.
 */
import { describe, expect, it, makeActor, stage, waitFor } from "./harness.js";
import { builderWindow, change, find, loc, openWindow, setSetting, setting } from "./helpers.js";
import { offerCampaignSetup } from "../../module/actions/campaign-setup.js";
import { theGmToolkit } from "../../module/actions/gm-toolkit.js";
import { AgentBuilder, windowId } from "../../module/apps/AgentBuilder.js";
import { FeatTreeApp } from "../../module/apps/FeatTreeApp.js";
import { CampaignPageMenu } from "../../module/apps/campaign-page-menu.js";
import { forgetBookText, setBookTextForTests } from "../../module/importer/book-text.js";
import { BOOK_TEXT_HOOK, SETTINGS } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/** The toolkit's Campaign page, once it's in sight. */
const campaignPage = (toolkit) => waitFor(() => toolkit?.rendered && toolkit.element.querySelector(".tab[data-tab=campaign].active"), { message: "the Campaign page" });

describe("campaign setup", () => {
	it("isn't shown in a smoke world", () => {
		expect(setting(SETTINGS.campaignSetup)?.done, "the setup shown").toBe(true);
	});

	it("is set on the Campaign page, each field as it's changed, and new agents take the names", async () => {
		const before = { setup: setting(SETTINGS.campaignSetup), level: setting(SETTINGS.startingLevel), initiative: setting(SETTINGS.initiativeMode) };
		const made = [];
		const toolkit = await game.system.api.openGmToolkit("settings");
		try {
			await setSetting(SETTINGS.campaignSetup, { done: true, organization: "", campaign: "" });

			stage("the Settings page's button turns to the Campaign page");
			find(toolkit, "[data-action=openSettingsMenu][data-menu=setupMenu]").click();
			const page = await campaignPage(toolkit);
			expect(page.querySelector("[data-campaign-name=organization]"), "the Organization field").toBeTruthy();

			stage("the list holds the ready-made names, in their groups");
			const list = () => find(toolkit, ".tab[data-tab=campaign] .spycraft-combo__list");
			find(toolkit, ".tab[data-tab=campaign] .spycraft-combo__toggle").click();
			await waitFor(() => list().matches(":popover-open"), { message: "the list open" });
			expect(list().querySelectorAll(".spycraft-combo__group").length, "a group per kind").toBe(2);
			expect(list().querySelectorAll("[role=option]").length, "every ready-made name").toBe(17);

			stage("typing narrows the list, and a group with nothing left goes");
			const organization = find(toolkit, "[data-campaign-name=organization]");
			organization.value = "Bur";
			organization.dispatchEvent(new Event("input", { bubbles: true }));
			const shown = [...list().querySelectorAll("[role=option]:not([hidden])")].map((option) => option.dataset.value);
			expect(shown, "the names holding it").toEqual(["The Bureau"]);
			expect([...list().querySelectorAll(".spycraft-combo__group")].map((group) => group.hidden), "the real services' group hidden").toEqual([true, false]);

			stage("a name picked from the list is saved");
			list().querySelector("[data-value='The Bureau']").click();
			await waitFor(() => setting(SETTINGS.campaignSetup)?.organization === "The Bureau", { message: "the Organization saved" });
			expect(list().matches(":popover-open"), "the list shut").toBe(false);

			stage("the agents' own name, typed");
			change(find(toolkit, "[data-campaign-name=organization]"), "Our own outfit");
			await waitFor(() => setting(SETTINGS.campaignSetup)?.organization === "Our own outfit", { message: "their own name saved" });
			change(find(toolkit, "[data-campaign-name=organization]"), "The Bureau");
			change(find(toolkit, "[data-campaign-name=campaign]"), "  Operation   Smoke ");
			await waitFor(() => setting(SETTINGS.campaignSetup)?.campaign === "Operation Smoke", { message: "the campaign name saved, tidied" });
			expect(setting(SETTINGS.campaignSetup)).toEqual({ done: true, organization: "The Bureau", campaign: "Operation Smoke" });
			expect(toolkit.actor.toObject().system, "nothing written to the toolkit").toEqual({});

			stage("the level and the initiative rules");
			change(find(toolkit, ".tab[data-tab=campaign] [data-setting=startingLevel]"), "3");
			await waitFor(() => setting(SETTINGS.startingLevel) === 3, { message: "the starting level saved" });
			const initiative = find(toolkit, ".tab[data-tab=campaign] [data-setting=initiativeMode]");
			const other = [...initiative.options].find((option) => option.value !== before.initiative).value;
			change(initiative, other);
			await waitFor(() => setting(SETTINGS.initiativeMode) === other, { message: "the initiative rules saved" });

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
			await setSetting(SETTINGS.initiativeMode, before.initiative);
			toolkit.changeTab("agents", "primary", { force: true });
			await toolkit.close({ animate: false });
			for (const actor of made) await actor.delete();
		}
	});

	// The gate every new class and feat passes (module/actions/campaign-bans.js; p67, p210): a player's are refused with
	// a word on why, on whatever route; the GC's are made, with a word that they're left out; an NPC takes them unasked.
	it("refuses a player a class or feat left out, and lets the GC add it", async () => {
		const { asPlayer, givePlayer } = await import("./player.js");
		const before = setting(SETTINGS.campaignBans);
		const made = [];
		try {
			await setSetting(SETTINGS.campaignBans, { classes: ["Sniper"], trees: ["tradecraft"], feats: [] });
			const classes = game.packs.get(`${game.system.id}.classes`);
			const feats = game.packs.get(`${game.system.id}.feats`);
			const index = await feats.getIndex({ fields: ["system.tree"] });
			const sniper = await classes.getDocument(classes.index.find((row) => row.name === "Sniper")._id);
			const banned = await feats.getDocument([...index].find((row) => row.system?.tree === "tradecraft")._id);
			const free = await feats.getDocument([...index].find((row) => row.system?.tree === "chase")._id);
			const agent = await makeActor("agent", { name: "Smoke gated agent" });
			made.push(agent);
			await givePlayer(agent);

			stage("a player's are refused, and what isn't left out is added");
			await waitFor(() => asPlayer((key) => game.settings.get(game.system.id, key)?.classes?.includes("Sniper") ?? false, SETTINGS.campaignBans),
				{ message: "the player's page to know what's left out" });
			const tried = await asPlayer(async ({ actorId, uuids }) => {
				const actor = game.actors.get(actorId);
				const shown = [];
				const original = ui.notifications.warn;
				ui.notifications.warn = (text, ...rest) => {
					shown.push(String(text));
					return original.call(ui.notifications, text, ...rest);
				};
				try {
					const data = (await Promise.all(uuids.map((uuid) => fromUuid(uuid)))).map((document) => document.toObject());
					const created = await actor.createEmbeddedDocuments("Item", data);
					return { created: created.map((item) => item.name), shown };
				} finally {
					ui.notifications.warn = original;
				}
			}, { actorId: agent.id, uuids: [banned.uuid, sniper.uuid, free.uuid] });
			expect(tried.created, "only the feat still in the campaign").toEqual([free.name]);
			expect(tried.shown, "a word for each refused").toHaveLength(2);
			expect(tried.shown.join(" "), "the feat named").toContain(banned.name);
			expect(tried.shown.join(" "), "the class named").toContain("Sniper");
			await waitFor(() => agent.items.some((item) => item.name === free.name), { message: "the free feat on the agent" });
			expect(agent.items.some((item) => item.name === banned.name || item.type === "class"), "nothing left out on the agent").toBe(false);

			stage("the feat tree's panel offers a player no Add for it");
			const panel = await asPlayer(async ({ actorId, uuid }) => {
				const { FeatTreeApp } = await import(`/systems/${game.system.id}/module/apps/FeatTreeApp.js`);
				const { waitFor: wait } = await import(`/systems/${game.system.id}/tests/foundry/dom.js`);
				const app = await FeatTreeApp.open({ actor: game.actors.get(actorId), feat: uuid });
				await wait(() => app.element?.querySelector(".spycraft-feat-tree__detail .spycraft-feat-tree__title"), { message: "the panel" });
				const seen = {
					add: Boolean(app.element.querySelector("[data-action=addToAgent]")),
					note: app.element.querySelector(".spycraft-feat-tree__note:not([data-style-progress])")?.textContent.trim() ?? ""
				};
				await app.close({ animate: false });
				return seen;
			}, { actorId: agent.id, uuid: banned.uuid });
			expect(panel.add, "no Add button").toBe(false);
			expect(panel.note.length, "a word on why").toBeGreaterThan(0);

			stage("the GC adds them all the same, and is told");
			const told = [];
			const info = ui.notifications.info;
			ui.notifications.info = (text, ...rest) => {
				told.push(String(text));
				return info.call(ui.notifications, text, ...rest);
			};
			try {
				const created = await agent.createEmbeddedDocuments("Item", [banned.toObject(), sniper.toObject()]);
				expect(created.map((item) => item.name), "both made").toEqual([banned.name, "Sniper"]);
			} finally {
				ui.notifications.info = info;
			}
			expect(told.filter((text) => text.includes(banned.name) || text.includes("Sniper")), "a word for each").toHaveLength(2);
			expect(agent.system.warnings.map((warning) => warning.key), "the standing warning").toContain("spycraft.warnings.featBanned");

			stage("a feat tree and a builder left open follow a change to what's left out");
			const looker = await makeActor("agent", { name: "Smoke looking agent" });
			made.push(looker);
			const tree = await FeatTreeApp.open({ actor: looker, feat: free });
			AgentBuilder.open(looker);
			const builder = await builderWindow(windowId(looker));
			try {
				const barred = () => tree.element?.querySelector(".spycraft-feat-tree__detail")?.textContent.includes(loc("spycraft.bans.featLeftOut"));
				expect(barred(), "the feat in play").toBe(false);
				const worked = builder.preview;
				await setSetting(SETTINGS.campaignBans, { classes: ["Sniper"], trees: ["tradecraft", "chase"], feats: [] });
				await waitFor(barred, { message: "the feat barred in the open tree" });
				expect(builder.preview, "the build worked out again").not.toBe(worked);
			} finally {
				await builder.close({ animate: false });
				await tree.close({ animate: false });
			}

			stage("an NPC takes them with no word");
			const npc = await makeActor("npc", { name: "Smoke gated NPC" });
			made.push(npc);
			const quiet = [];
			ui.notifications.info = (text, ...rest) => {
				quiet.push(String(text));
				return info.call(ui.notifications, text, ...rest);
			};
			try {
				const [held] = await npc.createEmbeddedDocuments("Item", [banned.toObject()]);
				expect(held?.name, "the feat on the NPC").toBe(banned.name);
			} finally {
				ui.notifications.info = info;
			}
			expect(quiet.filter((text) => text.includes(banned.name)), "nothing said").toEqual([]);
		} finally {
			await setSetting(SETTINGS.campaignBans, before);
			for (const actor of made) await actor.delete();
		}
	});

	// What the GC leaves out (p43, p67, p210): a tick and the feats' field are written as they're changed, an agent holding
	// a class left out keeps it with a warning, and the builder's catalog stops offering it.
	it("leaves classes and feats out of the campaign from the Campaign page", async () => {
		const before = setting(SETTINGS.campaignBans);
		const made = [];
		const toolkit = await game.system.api.openGmToolkit("campaign");
		try {
			await setSetting(SETTINGS.campaignBans, { classes: [], trees: [], feats: [] });
			const page = await campaignPage(toolkit);
			const tick = (kind, value) => waitFor(() => [...toolkit.element.querySelectorAll(`[data-campaign-ban=${kind}]`)].find((box) => box.value === value),
				{ message: `the ${value} tick` });

			stage("a tick for each of the book's classes and feat trees");
			expect(page.querySelectorAll("[data-campaign-ban=classes]").length, "the classes").toBeGreaterThanOrEqual(30);
			expect(page.querySelectorAll("[data-campaign-ban=trees]").length, "the feat trees").toBe(13);

			stage("a class and a tree ticked, and a feat named");
			const sniper = await tick("classes", "Sniper");
			sniper.checked = true;
			sniper.dispatchEvent(new Event("change", { bubbles: true }));
			await waitFor(() => setting(SETTINGS.campaignBans)?.classes?.includes("Sniper"), { message: "the class left out" });
			const tradecraft = await tick("trees", "tradecraft");
			tradecraft.checked = true;
			tradecraft.dispatchEvent(new Event("change", { bubbles: true }));
			await waitFor(() => setting(SETTINGS.campaignBans)?.trees?.includes("tradecraft"), { message: "the tree left out" });
			change(find(toolkit, "[data-campaign-banned-feats]"), " Brawl ,  Mole");
			await waitFor(() => setting(SETTINGS.campaignBans)?.feats?.length === 2, { message: "the feats left out" });
			expect(setting(SETTINGS.campaignBans)).toEqual({ classes: ["Sniper"], trees: ["tradecraft"], feats: ["Brawl", "Mole"] });
			expect(toolkit.actor.toObject().system, "nothing written to the toolkit").toEqual({});

			stage("an agent who holds the class keeps it, with a warning");
			const agent = await makeActor("agent", { name: "Smoke left-out agent" });
			made.push(agent);
			const pack = game.packs.get(`${game.system.id}.classes`);
			const entry = pack.index.find((row) => row.name === "Sniper");
			const [cls] = await agent.createEmbeddedDocuments("Item", [(await pack.getDocument(entry._id)).toObject()]);
			await agent.update({ "system.advancement": [{ class: cls.id, vitality: 8, attribute: "" }] });
			expect(agent.system.warnings.map((warning) => warning.key), "the warning").toContain("spycraft.warnings.classBanned");
			expect(agent.system.classes.find((held) => held.id === cls.id)?.level, "the class kept").toBe(1);

			stage("unticked, the warning goes");
			const again = await tick("classes", "Sniper");
			again.checked = false;
			again.dispatchEvent(new Event("change", { bubbles: true }));
			await waitFor(() => !setting(SETTINGS.campaignBans)?.classes?.length, { message: "the class back in" });
			await waitFor(() => !agent.system.warnings.some((warning) => warning.key === "spycraft.warnings.classBanned"), { message: "the warning gone" });
		} finally {
			await setSetting(SETTINGS.campaignBans, before);
			toolkit.changeTab("agents", "primary", { force: true });
			await toolkit.close({ animate: false });
			for (const actor of made) await actor.delete();
		}
	});

	// The historical quality's year: no row on the Campaign page without the quality, a row with it, written as it's
	// changed with the qualities kept, and what money is worth then; the Campaign Qualities window has no year, and
	// saving there keeps it.
	it("sets the historical year on the Campaign page, not in the qualities window", async () => {
		const before = setting(SETTINGS.campaign);
		const toolkit = await game.system.api.openGmToolkit("campaign");
		const year = () => toolkit.element.querySelector(".tab[data-tab=campaign] [data-campaign-year]");
		try {
			await setSetting(SETTINGS.campaign, { qualities: ["gritty"], year: null });
			await waitFor(() => toolkit.element.querySelector(".tab[data-tab=campaign] [data-quality=gritty]") && !year(), { message: "the page without a year" });

			stage("historical in play draws the year");
			await setSetting(SETTINGS.campaign, { qualities: ["gritty", "historical"], year: null });
			await waitFor(() => year(), { message: "the year's row" });
			change(year(), "1940");
			await waitFor(() => setting(SETTINGS.campaign)?.year === 1940, { message: "the year saved" });
			expect(setting(SETTINGS.campaign).qualities, "the qualities kept").toEqual(["gritty", "historical"]);
			await waitFor(() => toolkit.element.querySelector(".spycraft-gm-toolkit__campaign-money")?.textContent.includes("0.06"), { message: "the money note" });

			stage("the qualities window has no year, and saving there keeps it");
			await game.system.api.openCampaign();
			const app = await openWindow(`${SYSTEM_ID}-campaign-qualities`);
			expect(app.element.querySelector("[name=year], [data-campaign-year]"), "no year in the window").toBe(null);
			app.element.querySelector("button[type=submit]").click();
			await waitFor(() => !app.rendered, { message: "the window saved and closed" });
			expect(setting(SETTINGS.campaign), "the year kept").toEqual({ qualities: ["gritty", "historical"], year: 1940 });

			stage("a cleared field clears it");
			change(year(), "");
			await waitFor(() => setting(SETTINGS.campaign)?.year === null, { message: "the year cleared" });
		} finally {
			await setSetting(SETTINGS.campaign, before);
			toolkit.changeTab("agents", "primary", { force: true });
			await toolkit.close({ animate: false });
		}
	});

	// A quality chip's tooltip is our description, or the GC's imported one (invented words here, never the book's),
	// redrawn when an import lands.
	it("the Campaign page's quality tooltips take the imported text", async () => {
		const before = setting(SETTINGS.campaign);
		const toolkit = await game.system.api.openGmToolkit("campaign");
		const chip = () => toolkit.element.querySelector(".tab[data-tab=campaign] [data-quality=gritty]");
		const ours = game.i18n.localize("spycraft.campaign.qualities.gritty.text");
		try {
			await setSetting(SETTINGS.campaign, { qualities: ["gritty"], year: null });
			await waitFor(() => chip()?.dataset.tooltip.includes(ours), { message: "our words without an import" });

			stage("an import lands");
			Hooks.callAll(BOOK_TEXT_HOOK);
			// The hook forgets the loaded text at once; the page redraws a moment later, reading the stand-in.
			setBookTextForTests({}, { qualities: { gritty: "Stand-in words for a test, in place of an import." } });
			await waitFor(() => chip()?.dataset.tooltip.includes("Stand-in words for a test"), { message: "the imported words" });
			expect(chip().dataset.tooltip, "our words gone").not.toContain(ours);
		} finally {
			forgetBookText();
			await setSetting(SETTINGS.campaign, before);
			toolkit.changeTab("agents", "primary", { force: true });
			await toolkit.close({ animate: false });
		}
	});

	it("Foundry's settings window and a new world's first load open the Campaign page", async () => {
		const before = setting(SETTINGS.campaignSetup);
		let toolkit = null;
		try {
			stage("the settings window's menu");
			const menu = game.settings.menus.get(`${game.system.id}.setupMenu`);
			expect(menu.type, "the menu's class").toBe(CampaignPageMenu);
			toolkit = theGmToolkit().sheet;
			await toolkit.close({ animate: false });
			await new menu.type().render(true);
			await campaignPage(toolkit);
			toolkit.changeTab("agents", "primary", { force: true });
			await toolkit.close({ animate: false });

			stage("a world that hasn't shown it");
			await setSetting(SETTINGS.campaignSetup, { ...before, done: false });
			let opened = 0;
			await offerCampaignSetup(() => opened++);
			expect(opened, "shown").toBe(1);
			expect(setting(SETTINGS.campaignSetup).done, "marked shown").toBe(true);
			await offerCampaignSetup(() => opened++);
			expect(opened, "not shown twice").toBe(1);
		} finally {
			await setSetting(SETTINGS.campaignSetup, before);
			await toolkit?.close({ animate: false });
		}
	});
});
