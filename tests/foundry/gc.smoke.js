/**
 * Game Control (M8): the season's campaign qualities, the mission ledger, disposition, exposure
 * and the Award, Game Control's Action dice and Mission pages, and the Dossier's Subplots, contacts and Interests.
 *
 * The ledger and Game Control count agents a player owns, and the sandbox has only the Gamemaster, so
 * those tests make a player of their own and delete it afterwards.
 */
import { currentMission, saveSeason } from "../../module/actions/campaign.js";
import { setIntelPhase } from "../../module/actions/mission.js";
import { cardState } from "../../module/chat/check-card.js";
import { CAMPAIGN_QUALITIES } from "../../module/rules/campaign-qualities.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, dialogLog, expect, giveItems, it, makeActor, messagesSince, renderSheet, waitFor } from "./harness.js";
import { cardWith, change, click, clickCard, closeGameControl, drop, fill, find, loc, makePlayer, newMessage, openGameControl, openWindow, pause, setSetting, setting, SLOW } from "./helpers.js";
import { checkSheet, expectClean } from "./sheet-checks.js";

/** An agent the player owns, at Career Level 1 in a base class. */
async function playerAgent(user, data = {}) {
	const actor = await makeActor("agent", foundry.utils.mergeObject({ ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } }, data));
	return levelUp(actor);
}

/** Give an agent Career Level 1 in the Soldier class. */
async function levelUp(actor) {
	const [soldier] = await giveItems(actor, "classes", "Soldier");
	await actor.update({ "system.advancement": [{ class: soldier.id, vitality: 0, attribute: "" }] });
	return actor;
}

describe("gc", () => {
	it("the campaign window saves a season that changes the agents' action dice", async () => {
		const agent = await levelUp(await makeActor("agent"));
		const before = { ...agent.system.actionDice };
		expect(before.explode).toBe("max");
		await game.system.api.openCampaign();
		const app = await openWindow(`${SYSTEM_ID}-campaign-qualities`);
		expectClean(app.element, "the campaign window");
		const spirited = app.element.querySelector("input[data-quality=spirited]");
		expect(spirited, "the spirited box").toBeTruthy();
		change(spirited, true);
		await click(app, "button[type=submit]");
		await waitFor(() => setting("campaign").qualities.includes("spirited"), { message: "the season to save" });
		await waitFor(() => !app.rendered, { message: "the window to close" });
		// Spirited: dice explode both ways, 2 more a session and a die size up (p410).
		await waitFor(() => agent.system.actionDice.explode === "both", { message: "the agent to follow the season" });
		expect(agent.system.actionDice.count).toBe(before.count + 2);
		expect(agent.system.actionDice.die).toBeGreaterThan(before.die);
		// Game Control's Mission page lists the qualities in play.
		const toolkit = await openGameControl("mission");
		await waitFor(() => toolkit.element.querySelector(".spycraft-gc-dice__campaign")?.textContent.includes(loc("spycraft.campaign.qualities.spirited.name")), {
			message: "the qualities in play on the Mission page"
		});
		await closeGameControl(toolkit);
	}, SLOW);

	it("the campaign window refuses qualities that contradict each other", async () => {
		await game.system.api.openCampaign();
		const app = await openWindow(`${SYSTEM_ID}-campaign-qualities`);
		// A quality worth 1 GC die says so, in the template as in code (F-076).
		const tags = [...app.element.querySelectorAll(".spycraft-campaign__tag")].map((tag) => tag.textContent.trim());
		expect(tags.some((text) => /^1 GC dice$/.test(text)), "no \"1 GC dice\"").toBe(false);
		expect(tags).toContain("1 GC die");
		change(app.element.querySelector("input[data-quality=bleak]"), true);
		change(app.element.querySelector("input[data-quality=spirited]"), true);
		await click(app, "button[type=submit]");
		await pause();
		expect(setting("campaign").qualities).toHaveLength(0);
		expect(app.rendered, "the window stays open").toBe(true);
		// A genre's suggestions, from its card on the By genre tab, tick on top of what's ticked, and survive a re-render.
		await click(app, "[data-action=clear]");
		await waitFor(() => !app.element.querySelector("input[data-quality]:checked"), { message: "the ticks to clear" });
		await click(app, "[data-action=tab][data-tab=genres]");
		await click(app, "[data-genre=horror] [data-action=applyGenre]");
		await waitFor(() => app.element.querySelector("input[data-quality=fragile]:checked"), { message: "horror's suggestions" });
		await app.render();
		expect(app.element.querySelector("input[data-quality=fragile]").checked, "kept through a re-render").toBe(true);
		expect(app.element.querySelector("[data-panel=genres]").classList.contains("active"), "the tab kept through a re-render").toBe(true);
		expectClean(app.element, "the campaign window with a genre");
		// Light-hearted suggests cakewalk and comedy of errors, which clash (p418): both are left for the GC, the rest added.
		await click(app, "[data-genre=lightHearted] [data-action=applyGenre]");
		await waitFor(() => app.element.querySelector("input[data-quality=bulletproof]:checked"), { message: "light-hearted's suggestions" });
		expect(app.element.querySelector("input[data-quality=cakewalk]").checked, "cakewalk left to choose").toBe(false);
		expect(app.element.querySelector("input[data-quality=comedyOfErrors]").checked, "comedy of errors left to choose").toBe(false);
		expect(app.element.querySelector("[data-campaign-conflicts]").children, "no clash shown").toHaveLength(0);
	}, SLOW);

	it("a season of fast growth halves the XP each level needs", async () => {
		const agent = await levelUp(await makeActor("agent"));
		const before = agent.system.nextLevel.xp;
		expect(before, "XP for Level 2").toBeGreaterThan(0);
		await saveSeason({ qualities: ["fastGrowth"], year: null });
		await waitFor(() => agent.system.nextLevel.xp === Math.floor(before / 2), { message: "the XP to halve" });
		await saveSeason({ qualities: ["slowGrowth"], year: null });
		await waitFor(() => agent.system.nextLevel.xp === before * 2, { message: "the XP to double" });
	}, SLOW);

	it("the ledger scripts a quality into the mission, or adds one in play for GC dice", async () => {
		const agent = await levelUp(await makeActor("agent"));
		await game.system.api.openLedger();
		const app = await openWindow(`${SYSTEM_ID}-mission-ledger`);
		expectClean(app.element, "the empty ledger");
		app.element.querySelector("[data-new-quality]").value = "bleak";
		await click(app, "[data-action=addQuality][data-how=script]");
		await waitFor(() => currentMission().qualities.some((entry) => entry.key === "bleak" && entry.scripted), { message: "bleak scripted" });
		// The mission's qualities are in play like the season's.
		await waitFor(() => agent.system.actionDice.explode === "none", { message: "bleak to reach the agent" });
		expect(game.system.api.activeCampaign().keys).toContain("bleak");
		// One added in play costs its GC dice and adds no XP (p400).
		const key = Object.keys(CAMPAIGN_QUALITIES).find((entry) => !CAMPAIGN_QUALITIES[entry].seasons && CAMPAIGN_QUALITIES[entry].gcDice
			&& !["spirited", "bleak"].includes(entry) && game.system.api.rules.campaign.qualityConflicts(["bleak", entry]).length === 0);
		await setSetting("gcActionDice", 10);
		const shown = await waitFor(() => app.element.querySelector(`[data-new-quality] option[value=${key}]`) && app, { message: `${key} offered` });
		// Only during the Intel Phase (p400, M47). A fresh ledger reads as in the phase, so it's ended first.
		await setIntelPhase(false);
		shown.element.querySelector("[data-new-quality]").value = key;
		await click(shown, "[data-action=addQuality][data-how=play]");
		await pause();
		expect(currentMission().qualities.some((entry) => entry.key === key), "a quality for dice outside the Intel Phase").toBe(false);
		expect(setting("gcActionDice")).toBe(10);
		await setIntelPhase(true);
		const again = await waitFor(() => app.element.querySelector(`[data-new-quality] option[value=${key}]`) && app, { message: `${key} offered again` });
		again.element.querySelector("[data-new-quality]").value = key;
		await click(again, "[data-action=addQuality][data-how=play]");
		await waitFor(() => currentMission().qualities.some((entry) => entry.key === key && !entry.scripted), { message: `${key} in play` });
		expect(setting("gcActionDice")).toBe(10 - CAMPAIGN_QUALITIES[key].gcDice);
		await waitFor(() => app.element.querySelectorAll(".spycraft-ledger__qualities li[data-index]").length === 2, { message: "both qualities listed" });
		expectClean(app.element, "the ledger with qualities");
	}, SLOW);

	it("the ledger takes a dropped NPC once, objectives and complications", async () => {
		const npc = await makeActor("npc", { name: "Smoke Henchman" });
		await game.system.api.openLedger();
		const app = await openWindow(`${SYSTEM_ID}-mission-ledger`);
		drop(app.element, npc);
		await waitFor(() => currentMission().npcs.length === 1, { message: "the NPC to join" });
		expect(currentMission().npcs[0].uuid).toBe(npc.uuid);
		expect(currentMission().npcs[0].xp).toBeFinite();
		// Each NPC type counts once (p443).
		drop(app.element, npc);
		await pause();
		expect(currentMission().npcs).toHaveLength(1);
		await waitFor(() => app.element.textContent.includes("Smoke Henchman"), { message: "the NPC row" });
		const baseBefore = Number(app.element.querySelector(".spycraft-heading .spycraft-stat__value").textContent);
		await click(app, "[data-action=addRow][data-list=objectives]");
		await waitFor(() => currentMission().objectives.length === 1, { message: "an objective" });
		const grade = await waitFor(() => app.element.querySelector("select[name='objectives.0.grade']"), { message: "the objective's grade" });
		change(grade, 4);
		await waitFor(() => currentMission().objectives[0]?.grade === 4, { message: "the grade to save" });
		const exposure = app.element.querySelector("input[name='exposure.honorCode']");
		change(exposure, true);
		await waitFor(() => currentMission().exposure.includes("honorCode"), { message: "the honor code exposure objective" });
		await waitFor(() => Number(app.element.querySelector(".spycraft-heading .spycraft-stat__value")?.textContent) > baseBefore, {
			message: "the base XP to rise"
		});
		expectClean(app.element, "the ledger with a mission");
		// Clearing starts it again, after the GM confirms, and leaves the Intel Phase as it was (F-071).
		await setIntelPhase(true);
		answerDialog(() => "yes");
		await click(app, "[data-action=clear]");
		await waitFor(() => !currentMission().npcs.length && !currentMission().objectives.length, { message: "the ledger to clear" });
		expect(currentMission().intelPhase, "still in the Intel Phase").toBe(true);
		expect(loc("spycraft.mission.intelOnly")).not.toContain("Tick Intel Phase");
		await setIntelPhase(false);
	}, SLOW);

	it("the open ledger lists an agent made while it's open, and drops one deleted (F-016)", async () => {
		const user = await makePlayer();
		await game.system.api.openLedger();
		const app = await openWindow(`${SYSTEM_ID}-mission-ledger`);
		// Made with a player's ownership in one create, as a finished build is.
		const agent = await makeActor("agent", { name: "Ledger Newcomer", ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		await waitFor(() => app.element.querySelector(`tr[data-actor-id="${agent.id}"]`), { message: "the new agent's row" });
		await agent.delete();
		await waitFor(() => !app.element.querySelector(`tr[data-actor-id="${agent.id}"]`), { message: "the row gone" });
	}, SLOW);

	it("exposure charged from the ledger costs Reputation at once", async () => {
		const user = await makePlayer();
		const agent = await playerAgent(user);
		const reputation = agent.system.reputation;
		await game.system.api.openLedger();
		const app = await openWindow(`${SYSTEM_ID}-mission-ledger`);
		change(app.element.querySelector("input[name='exposure.honorCode']"), true);
		await waitFor(() => currentMission().exposure.includes("honorCode"), { message: "the exposure objective" });
		answerDialog((_dialog, element) => {
			expectClean(element, "the exposure dialog");
			fill(element, { infraction: "honorCode.theft" });
		});
		await click(app, `tr[data-actor-id="${agent.id}"] [data-action=exposure]`);
		// Theft against the honor code: 2 Reputation (Table 7.7).
		await waitFor(() => agent.system.reputation === reputation - 2, { message: "the Reputation to drop" });
		await waitFor(() => currentMission().agents[agent.id]?.exposure?.length === 1, { message: "the infraction noted" });
		expect(dialogLog[0]?.answered).toBe("ok");
	}, SLOW);

	it("the Award pays XP and Reputation, logs the mission and clears the ledger", async () => {
		const user = await makePlayer();
		const agent = await playerAgent(user, { system: { actionDice: { awarded: 2 } } });
		const npc = await makeActor("npc");
		const { xp, reputation } = agent.system;
		const log = setting("missionLog").length;
		await game.system.api.openLedger();
		const app = await openWindow(`${SYSTEM_ID}-mission-ledger`);
		drop(app.element, npc);
		await waitFor(() => currentMission().npcs.length === 1, { message: "the NPC" });
		await click(app, "[data-action=addRow][data-list=objectives]");
		await waitFor(() => currentMission().objectives.length === 1, { message: "an objective" });
		const nameField = app.element.querySelector("input[name=name]");
		change(nameField, "Operation Smoke");
		await waitFor(() => currentMission().name === "Operation Smoke", { message: "the mission's name" });
		const row = await waitFor(() => app.element.querySelector(`tr[data-actor-id="${agent.id}"]`), { message: "the agent's row" });
		expectClean(row, "the agent's reward row");
		const before = game.messages.size;
		answerDialog(() => "yes");
		await click(app, "[data-action=award]");
		await waitFor(() => agent.system.xp > xp, { message: "the XP to be paid" });
		expect(agent.system.actionDice.awarded, "awarded dice start again").toBe(0);
		expect(agent.system.reputation, "Caliber I's Reputation").toBeGreaterThan(reputation);
		await waitFor(() => setting("missionLog").length === log + 1, { message: "the mission log" });
		const entry = setting("missionLog").at(-1);
		expect(entry.name).toBe("Operation Smoke");
		expect(entry.agents[0].xp).toBe(agent.system.xp - xp);
		await cardWith("Operation Smoke", before);
		// The ledger is cleared last, in a save of its own after the card and the log.
		await waitFor(() => !currentMission().npcs.length && !currentMission().objectives.length, { message: "the ledger to clear" });
	}, SLOW);

	it("disposition is held to 2 grades a mission and edited on the NPC's Disposition tab", async () => {
		const user = await makePlayer();
		const agent = await playerAgent(user);
		const npc = await makeActor("npc");
		expect(npc.system.dispositionToward(agent.id)).toBe("neutral");
		// Three grades toward friendly stops at two (p459).
		expect(await game.system.api.setDisposition(npc, agent.id, "supportive")).toBe("friendly");
		expect(npc.system.dispositionToward(agent.id)).toBe("friendly");
		const sheet = await checkSheet(npc);
		sheet.changeTab("disposition", "primary", { force: true });
		const select = await waitFor(() => sheet.element.querySelector(`tr[data-agent-id="${agent.id}"] select[data-disposition]`), {
			message: "the agent's disposition row"
		});
		expect(select.value).toBe("friendly");
		change(select, "aloof");
		await waitFor(() => npc.system.dispositionToward(agent.id) === "aloof", { message: "the grade to change" });
		// The GM may set one outright past the limit.
		await game.system.api.setDisposition(npc, agent.id, "adversarial", { force: true });
		expect(npc.system.dispositionToward(agent.id)).toBe("adversarial");
		const panel = await waitFor(() => sheet.element.querySelector(".tab[data-tab=disposition].active"), { message: "the Disposition tab" });
		expectClean(panel, "the Disposition tab");
		// A new mission starts the limit afresh.
		answerDialog(() => undefined);
		const gc = await openGameControl("mission");
		await click(gc, ".tab[data-tab=mission] [data-action=newMission]");
		await waitFor(() => !npc.system._source.dispositions.some((entry) => entry.start && entry.start !== entry.grade), {
			message: "the mission's starting grades to reset"
		});
		await closeGameControl(gc);
	}, SLOW);

	it("Game Control's buttons change the pool, the Caliber and the mission", async () => {
		const user = await makePlayer();
		const agent = await playerAgent(user);
		await agent.createEmbeddedDocuments("Item", [
			{ name: "Smoke mission pick", type: "gear", system: { category: "T", pick: { source: "mission" } } },
			{ name: "Smoke keepsake", type: "gear", system: { category: "T", pick: { source: "possession" } } }
		]);
		await setSetting("gcActionDice", 3);
		// The pool's controls are on the Action dice page, the Caliber's and the mission's on the Mission page.
		const dicePage = ".tab[data-tab=dice]";
		const missionPage = ".tab[data-tab=mission]";
		const app = await openGameControl("dice");
		expectClean(find(app, dicePage), "the Action dice page");
		await click(app, `${dicePage} [data-action=adjustGcDice][data-change='1']`);
		await waitFor(() => setting("gcActionDice") === 4, { message: "+1 die" });
		await click(app, `${dicePage} [data-action=adjustGcDice][data-change='-1']`);
		await waitFor(() => setting("gcActionDice") === 3, { message: "−1 die" });
		await click(app, `${dicePage} [data-action=gcHint]`);
		await waitFor(() => setting("gcActionDice") === 4, { message: "a hint's die" });
		// A Caliber rise: 2 GC dice, and every player's agent 1 Reserve pick and 3 Reserve Common Items (p223, p400).
		app.changeTab("mission", "primary", { force: true });
		expectClean(find(app, missionPage), "the Mission page");
		const reserve = { ...agent.system.gear.reserve };
		const caliber = setting("missionCaliber");
		await click(app, `${missionPage} [data-action=raiseCaliber]`);
		await waitFor(() => setting("missionCaliber") === caliber + 1 && setting("gcActionDice") === 6, { message: "the Caliber rise" });
		await waitFor(() => agent.system.gear.reserve.bonusPicks === reserve.bonusPicks + 1, { message: "the Reserve pick" });
		expect(agent.system.gear.reserve.bonusItems).toBe(reserve.bonusItems + 3);
		// New mission at Caliber III.
		answerDialog((_dialog, element) => {
			expectClean(element, "the new mission dialog");
			fill(element, { caliber: 3 });
		});
		await click(app, `${missionPage} [data-action=newMission]`);
		await waitFor(() => setting("missionCaliber") === 3, { message: "Caliber III" });
		// End mission returns mission gear and keeps Possessions (p224).
		answerDialog(() => "yes");
		await click(app, `${missionPage} [data-action=endMission]`);
		await waitFor(() => !agent.items.getName("Smoke mission pick"), { message: "the mission pick to go" });
		expect(agent.items.getName("Smoke keepsake"), "the Possession stays").toBeTruthy();
		// The Intel Phase record clears after the items go.
		await waitFor(() => agent.system.gear.reserve.bonusPicks === 0, { message: "the Reserve to clear" });
		// Start session refills the GC's pool and counts the session.
		app.changeTab("dice", "primary", { force: true });
		const session = setting("session");
		answerDialog(() => "yes");
		await click(app, `${dicePage} [data-action=startSession]`);
		await waitFor(() => setting("session") === session + 1, { message: "the new session" });
		// Rolling a GC die spends one.
		const dice = setting("gcActionDice");
		const before = game.messages.size;
		await click(app, `${dicePage} [data-action=rollGcDie]`);
		await waitFor(() => setting("gcActionDice") === dice - 1 && messagesSince(before).length, { message: "the GC die" });
		await waitFor(() => app.rendered && app.element.querySelector(`${dicePage} .spycraft-gc-dice__count .spycraft-stat__value`)?.textContent.trim() === String(dice - 1), {
			message: "the page to redraw"
		});
		expectClean(find(app, dicePage), "the Action dice page afterwards");
		await closeGameControl(app);
	}, SLOW);

	it("Game Control awards an absent player's agent, and Start session leaves its dice alone", async () => {
		const { givePlayer } = await import("./player.js");
		const here = await levelUp(await makeActor("agent", { name: "Smoke Present" }));
		await givePlayer(here);
		// A player who isn't logged in (p65, p400: the award doesn't wait for them).
		const away = await playerAgent(await makePlayer(), { name: "Smoke Absent" });
		await away.update({ "system.actionDice.value": 7 });
		await setSetting("gcActionDice", 2);
		const app = await openGameControl("dice");
		const row = await waitFor(() => app.element.querySelector(`tr[data-agent-id="${away.id}"]`), { message: "the absent agent's row" });
		expect(row.querySelector(".spycraft-gc-dice__offline"), "marked away").toBeTruthy();
		expect(app.element.querySelector(`tr[data-agent-id="${here.id}"] .spycraft-gc-dice__offline`), "the present one isn't").toBeFalsy();
		expectClean(find(app, ".tab[data-tab=dice]"), "the Action dice page with an absent agent");
		const { perGain, awarded } = away.system.actionDice;
		await click(app, `tr[data-agent-id="${away.id}"] [data-action=awardDie]`);
		await waitFor(() => away.system.actionDice.awarded === awarded + 1, { message: "the award" });
		expect(away.system.actionDice.value).toBe(7 + perGain);
		expect(setting("gcActionDice"), "the GC's die for the award").toBe(3);
		await click(app, `tr[data-agent-id="${away.id}"] [data-action=adjustAgentDice][data-change='1']`);
		await waitFor(() => away.system.actionDice.value === 8 + perGain, { message: "the absent agent's +1" });
		// The session refills those in play only.
		const session = setting("session");
		answerDialog(() => "yes");
		await click(app, ".tab[data-tab=dice] [data-action=startSession]");
		await waitFor(() => setting("session") === session + 1, { message: "the new session" });
		expect(away.system.actionDice.value, "the absent agent keeps its dice").toBe(8 + perGain);
		await closeGameControl(app);
	}, SLOW);

	it("the Action dice page deals no session's dice to the tutorial's copy of an agent, nor calls its player away", async () => {
		const user = await makePlayer();
		const own = await playerAgent(user, { name: "Smoke Own" });
		const copy = await playerAgent(user, { name: "Smoke Practice" });
		// Marked once it's made: a copy brought in with the mark loses it.
		await copy.update({ [`flags.${SYSTEM_ID}.tutorial`]: { run: "smoke", part: "agent" } });
		const app = await openGameControl("dice");
		const row = (actor) => app.element.querySelector(`tr[data-agent-id="${actor.id}"]`);
		await waitFor(() => row(own) && row(copy), { message: "both agents' rows" });
		const starts = loc("spycraft.gmToolkit.dice.start", { dice: "" }).trim();
		expect(row(own).textContent, "the player's own agent's start").toContain(starts);
		expect(row(copy).textContent, "the copy's").not.toContain(starts);
		expect(row(copy).querySelector(".spycraft-gc-dice__offline"), "the copy isn't marked away").toBeFalsy();
		await closeGameControl(app);
	}, SLOW);

	it("Subplots on the Dossier: the GM activates one for a die, and the agent rolls its Challenge", async () => {
		const user = await makePlayer();
		const agent = await playerAgent(user);
		const sheet = await renderSheet(agent);
		sheet.changeTab("dossier", "primary", { force: true });
		await click(sheet, "[data-action=createItem][data-type=subplot]");
		const subplot = await waitFor(() => agent.items.find((item) => item.type === "subplot"), { message: "the new Subplot" });
		await subplot.sheet.close();
		await subplot.update({ name: "Smoke double", "system.kind": "mistakenIdentity" });
		await agent.createEmbeddedDocuments("Item", [{ name: "Smoke second", type: "subplot", system: { kind: "amnesia" } }]);
		await setSetting("gcActionDice", 0);
		// The GC activates Subplots in the Intel Phase (p55, M47).
		await setIntelPhase(true);
		await click(sheet, `.spycraft-subplots [data-item-id="${subplot.id}"] [data-action=toggleSubplot]`);
		await waitFor(() => subplot.system.active && setting("gcActionDice") === 1, { message: "the Subplot to activate" });
		// One Subplot a character each mission (p55).
		const second = agent.items.getName("Smoke second");
		await click(sheet, `.spycraft-subplots [data-item-id="${second.id}"] [data-action=toggleSubplot]`);
		await pause();
		expect(second.system.active).toBe(false);
		expect(setting("gcActionDice")).toBe(1);
		// The ledger counts it as active.
		expect(agent.system.subplotEntries.some((entry) => entry.active)).toBe(true);
		const before = game.messages.size;
		await click(sheet, `.spycraft-subplots [data-item-id="${subplot.id}"] [data-action=rollSubplot]`);
		const card = await newMessage(before, (message) => cardState(message)?.skill === "impress", "the Challenge's check");
		expect(cardState(card).dc, "the Subplot's DC").toBeFinite();
		const dossier = await waitFor(() => sheet.element.querySelector(".tab[data-tab=dossier].active"), { message: "the Dossier panel" });
		expectClean(dossier, "the Dossier with Subplots");
		// Each Subplot listed once, with its Completed box; the record sheet's blank cells are the Classic sheet's
		// (classic-sheet.smoke.js).
		expect(dossier.querySelectorAll(".spycraft-subplots [data-item-id]")).toHaveLength(2);
		expect(dossier.querySelectorAll(".spycraft-subplots [data-item-field='system.completed']")).toHaveLength(2);
		await checkSheet(agent);
		// Taking it back returns the die.
		sheet.changeTab("dossier", "primary", { force: true });
		await click(sheet, `.spycraft-subplots [data-item-id="${subplot.id}"] [data-action=toggleSubplot]`);
		await waitFor(() => !subplot.system.active && setting("gcActionDice") === 0, { message: "the Subplot to go back" });
	}, SLOW);

	it("a contact's consultant is called with a Contact check and settled from the card", async () => {
		const agent = await levelUp(await makeActor("agent"));
		const [contact] = await agent.createEmbeddedDocuments("Item", [{
			name: "Smoke fixer", type: "contact",
			system: { people: [{ kind: "consultant", grade: "acquaintance", name: "Doc", skill: "analysis" }] }
		}]);
		const sheet = await renderSheet(agent);
		sheet.changeTab("dossier", "primary", { force: true });
		const before = game.messages.size;
		await click(sheet, `[data-item-id="${contact.id}"] [data-action=callContact][data-index='0']`);
		const call = await newMessage(before, (message) => cardState(message)?.contact, "the Contact check");
		expect(cardState(call).skill).toBe("networking");
		expect(cardState(call).dc).toBeFinite();
		const settled = game.messages.size;
		await clickCard(call, "[data-check-action=contact]");
		const reply = await cardWith("Smoke fixer", settled);
		expect(reply).toBeTruthy();
		const person = contact.system.people[0];
		if (person.summoned) {
			// The consultant came: he makes his one check, then withdraws.
			await waitFor(() => sheet.element.querySelector(`[data-item-id="${contact.id}"] [data-action=directContact]`), { message: "the Direct button" });
			const directed = game.messages.size;
			await click(sheet, `[data-item-id="${contact.id}"] [data-action=directContact]`);
			await newMessage(directed, (message) => cardState(message)?.skill === "analysis", "the consultant's check");
			await waitFor(() => contact.system.people[0].withdrawn, { message: "the consultant to withdraw" });
		} else {
			expect(contact.system.unavailable, "a failed call leaves the contact out of reach").toBeTruthy();
		}
		expectClean(sheet.element, "the agent sheet after the call");
	}, SLOW);

	it("Interests claimed on a check count against the session", async () => {
		const agent = await levelUp(await makeActor("agent", { system: { interests: ["Chess", "Opera"] } }));
		expect(agent.system.interestLimit, "the session's Interest bonuses").toBeGreaterThan(0);
		let offered = null;
		answerDialog((_dialog, element) => {
			const count = element.querySelector("[name=interests]");
			offered = count ? [...count.options].map((option) => option.value) : null;
			if (count) count.value = "1";
			const use = element.querySelector("[name=interestUse]");
			if (use) use.value = "shared";
		});
		const before = game.messages.size;
		await game.system.api.rollSkillCheck(agent, "impress");
		expect(offered, "the dialog asks about Interests").toBeTruthy();
		expect(offered).toContain("1");
		await waitFor(() => messagesSince(before).length, { message: "the check card" });
		await waitFor(() => agent.system.interestUses === 1, { message: "the Interest to count" });
		// With both Interests' bonuses spent the next dialog offers no more than what's left.
		await agent.update({ "system.interestUses": agent.system.interestLimit });
		let after = null;
		answerDialog((_dialog, element) => {
			after = element.querySelector("[name=interests]") ? [...element.querySelector("[name=interests]").options].map((option) => option.value) : [];
		});
		await game.system.api.rollSkillCheck(agent, "impress");
		expect(after).toEqual(["0"]);
	}, SLOW);
});
