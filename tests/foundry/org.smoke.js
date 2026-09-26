/**
 * Organizations (M9): the sample Agencies' sheets, membership and bonus picks, goal dice, the
 * Economy check, spin-offs, Tools limits on a Faction agent's gear, and a conflict side's Ratings.
 */
import { getConflict } from "../../module/actions/conflict.js";
import { membersOf } from "../../module/actions/membership.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { cardState } from "../../module/chat/check-card.js";
import { organizationSecurity } from "../../module/rules/conflicts.js";
import { memberPicks, RATINGS } from "../../module/rules/organizations.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, dialogLog, expect, importFromPack, it, makeActor, messagesSince, renderSheet, waitFor as waitShort } from "./harness.js";
import { checkSheet, expectClean } from "./sheet-checks.js";

/** Parallel smoke runs can slow Foundry down a lot, so tests and waits get room. */
const SLOW = { timeout: 90_000 };
const waitFor = (predicate, options = {}) => waitShort(predicate, { timeout: 15_000, ...options });

const PICK_FLAG = "organizationPick";
const loc = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/** Wait for a button in a window, as it re-renders, and click it. */
async function click(app, selector) {
	const button = await waitFor(() => {
		const found = app.element?.querySelector(selector);
		return found && !found.disabled ? found : null;
	}, { message: `an enabled ${selector}` });
	button.click();
	return button;
}

/** Change a form field and let the form hear it. */
function change(field, value) {
	if (field.type === "checkbox") field.checked = Boolean(value);
	else field.value = String(value);
	field.dispatchEvent(new Event("change", { bubbles: true }));
}

/** An organization sheet, open on a tab. */
async function orgSheet(organization, tab) {
	const sheet = await renderSheet(organization);
	if (tab) {
		sheet.changeTab(tab, "primary", { force: true });
		await waitFor(() => sheet.element.querySelector(`.tab[data-tab=${tab}].active`), { message: `the ${tab} tab` });
	}
	return sheet;
}

/** Visit every tab and check the panel itself (the tab nav's links carry the same data-tab). */
async function checkPanels(sheet, label) {
	for (const { id } of sheet.constructor.TABS.primary.tabs) {
		sheet.changeTab(id, "primary", { force: true });
		const panel = await waitFor(() => sheet.element.querySelector(`.tab[data-tab=${id}].active`), { message: `${label}'s ${id} panel` });
		expect(panel.childElementCount, `${label}'s ${id} panel is empty`).toBeGreaterThan(0);
		expectClean(panel, `${label}'s ${id} panel`);
	}
}

/** The bonus pick items an organization gave an actor. */
const picksOf = (actor) => actor.items.filter((item) => item.flags?.[SYSTEM_ID]?.[PICK_FLAG]);

/** A chat message since `since` whose content holds the text. */
const cardWith = (text, since = 0) => waitFor(() => messagesSince(since).find((message) => message.content.includes(text)), {
	message: `a card saying "${text}"`
});

describe("org", () => {
	it("each sample Agency imports and its sheet renders every tab clean", async () => {
		for (const name of ["Global Protectorate", "Isolated Cell", "Servant of a Minor Power", "Transnational Intelligence Service"]) {
			const organization = await importFromPack("organizations", name);
			const system = organization.system;
			expect(system.total, `${name} total`).toBe(RATINGS.reduce((sum, key) => sum + system.ratings[key], 0));
			// Only a Triumphant turning point waiting for the GC to pick its check is flagged (the Global Protectorate's).
			expect(system.warnings.filter((entry) => entry.key !== "spycraft.organization.warnings.triumphantCheck"), `${name} warnings`).toHaveLength(0);
			const sheet = await checkSheet(organization);
			await checkPanels(sheet, name);
			// Only as many goals, turning points and Sites as the Ratings allow count (p391–396).
			expect(system.active.sites.length, `${name} active Sites`).toBe(Math.min(system.sites.length, system.ratings.sites));
			sheet.changeTab("assets", "primary", { force: true });
			const assets = await waitFor(() => sheet.element.querySelector(".tab[data-tab=assets].active"), { message: "the Assets tab" });
			expect(assets.querySelectorAll("[name^='system.sites']").length, `${name} Site fields`).toBeGreaterThan(0);
			expect(assets.querySelectorAll("[name^='system.image']").length, `${name} Image facets`).toBe(5);
			expect(assets.querySelectorAll("[name^='system.tools']").length, `${name} Tools`).toBe(7);
			await sheet.close({ animate: false });
		}
	}, SLOW);

	it("the sheet edits a Rating and adds a goal", async () => {
		const organization = await importFromPack("organizations", "Isolated Cell");
		const sheet = await orgSheet(organization, "power");
		const goals = organization.system.goals.length;
		change(sheet.element.querySelector("input[name='system.ratings.goals']"), 3);
		await waitFor(() => organization.system.ratings.goals === 3, { message: "the Goals Rating" });
		await click(sheet, "[data-action=addEntry][data-list=goals]");
		await waitFor(() => organization.system.goals.length === goals + 1, { message: "the new goal" });
		expect(new Set(organization.system.goals.map((goal) => goal.key)).size, "the new goal is one it lacked").toBe(goals + 1);
		expectClean(sheet.element, "the organization sheet after edits");
	}, SLOW);

	it("an agent joins by a drop, gets its bonus picks, leads, and leaves", async () => {
		const organization = await importFromPack("organizations", "Global Protectorate");
		const agent = await makeActor("agent");
		const sheet = await orgSheet(organization, "members");
		await sheet._onDropActor(new DragEvent("drop"), agent);
		await waitFor(() => agent.system.organization.id === organization.id, { message: "the agent to join" });
		expect(membersOf(organization).map((actor) => actor.id)).toContain(agent.id);
		// A mysterious Members facet gives members a cover identity at Power Rating 5 (Table 6.20).
		const expected = memberPicks(organization.system.image, false);
		expect(expected.coverIdentity).toBe(5);
		await waitFor(() => picksOf(agent).length === 1, { message: "the bonus pick" });
		expect(picksOf(agent)[0].system.powerRating).toBe("5");
		const row = await waitFor(() => sheet.element.querySelector(`tr[data-actor-id="${agent.id}"]`), { message: "the member row" });
		expectClean(row, "the member row");
		// A leader's cover identity is better (7).
		await click(sheet, `tr[data-actor-id="${agent.id}"] [data-action=toggleLeader]`);
		await waitFor(() => agent.system.organization.leader, { message: "the agent to lead" });
		await waitFor(() => picksOf(agent)[0]?.system.powerRating === "7", { message: "the leader's pick" });
		// The agent's Dossier shows what it belongs to.
		const agentSheet = await checkSheet(agent);
		agentSheet.changeTab("dossier", "primary", { force: true });
		const panel = await waitFor(() => agentSheet.element.querySelector(".spycraft-membership"), { message: "the membership panel" });
		expect(panel.querySelector("select[name='system.organization.id']").value).toBe(organization.id);
		expectClean(panel, "the membership panel");
		await click(sheet, `tr[data-actor-id="${agent.id}"] [data-action=removeMember]`);
		await waitFor(() => !agent.system.organization.id, { message: "the agent to leave" });
		await waitFor(() => picksOf(agent).length === 0, { message: "the bonus pick to go" });
	}, SLOW);

	it("an NPC joins from its own membership panel", async () => {
		const organization = await importFromPack("organizations", "Isolated Cell");
		const npc = await makeActor("npc");
		const sheet = await checkSheet(npc);
		const tab = sheet.constructor.TABS.primary.tabs.find((entry) => sheet.element.querySelector(`[data-tab=${entry.id}] .spycraft-membership`));
		expect(tab, "a tab with the membership panel").toBeTruthy();
		sheet.changeTab(tab.id, "primary", { force: true });
		const select = await waitFor(() => sheet.element.querySelector(".spycraft-membership select[name='system.organization.id']"), { message: "the select" });
		expect([...select.options].map((option) => option.value)).toContain(organization.id);
		change(select, organization.id);
		await waitFor(() => npc.system.organization.id === organization.id, { message: "the NPC to join" });
		const orgView = await orgSheet(organization, "members");
		await waitFor(() => orgView.element.querySelector(`tr[data-actor-id="${npc.id}"]`), { message: "the NPC in the member list" });
	}, SLOW);

	it("the GM grants goal dice once a session, and the member spends them", async () => {
		const organization = await importFromPack("organizations", "Global Protectorate");
		const agent = await makeActor("agent", { system: { organization: { id: organization.id, leader: false } } });
		const sheet = await orgSheet(organization);
		answerDialog((_dialog, element) => {
			expectClean(element, "the goal dice dialog");
			element.querySelector("[name=member]").value = agent.id;
		});
		const before = game.messages.size;
		await click(sheet, "[data-action=grantGoalDice]");
		// 2 dice for each of its 7 goals (p391).
		await waitFor(() => agent.system.organization.goalDice.length === 7, { message: "the goal dice" });
		expect(agent.system.organization.goalDice.every((entry) => entry.count === 2)).toBe(true);
		await waitFor(() => organization.system.goalDiceGranted, { message: "the grant recorded" });
		await cardWith(organization.name, before);
		await waitFor(() => sheet.element.querySelector("[data-action=grantGoalDice]")?.disabled, { message: "the grant button to lock" });
		// A second grant this session is refused.
		const again = game.messages.size;
		expect(await game.system.api.grantGoalDice(organization) instanceof ChatMessage).toBe(false);
		expect(game.messages.size).toBe(again);
		// The GM moves one of the member's dice into its ordinary pool.
		const pool = agent.system.actionDice.value;
		const goal = agent.system.organization.goalDice[0].goal;
		sheet.changeTab("members", "primary", { force: true });
		answerDialog((_dialog, element) => {
			expectClean(element, "the spend dialog");
			element.querySelector("[name=use]").value = `${goal}|release`;
			element.querySelector("[name=count]").value = "1";
		});
		await click(sheet, `tr[data-actor-id="${agent.id}"] [data-action=useGoalDice]`);
		await waitFor(() => agent.system.organization.goalDice.find((entry) => entry.goal === goal)?.count === 1, { message: "a goal die spent" });
		await waitFor(() => agent.system.actionDice.value === pool + 1, { message: "the die in the pool" });
		expect(dialogLog.map((entry) => entry.answered)).toEqual(["ok", "ok"]);
	}, SLOW);

	it("an Economy check expands an organization and the GM applies it from the card", async () => {
		const organization = await importFromPack("organizations", "Isolated Cell");
		const agent = await makeActor("agent", { name: "Smoke Investor" });
		const ratings = { ...organization.system.ratings };
		const sheet = await orgSheet(organization);
		answerDialog((_dialog, element) => {
			expectClean(element, "the expansion dialog");
			element.querySelector("[name=agent]").value = agent.id;
		});
		const before = game.messages.size;
		await click(sheet, "[data-action=expand]");
		const check = await waitFor(() => messagesSince(before).find((message) => cardState(message)?.economy), { message: "the Economy check" });
		const state = cardState(check);
		expect(state.skill).toBe("science");
		expect(state.check).toBe("economy");
		expect(state.economy.organization).toBe(organization.id);
		expect(state.dc).toBeFinite();
		const apply = await waitFor(() => document.querySelector(`#chat [data-message-id="${check.id}"] [data-check-action=economy]`), { message: "the Apply button" });
		const applied = game.messages.size;
		apply.click();
		await cardWith(organization.name, applied);
		const outcome = state.natural;
		const after = organization.system.ratings;
		const changed = RATINGS.filter((key) => after[key] !== ratings[key]);
		// A success raises one Rating (two on a critical), a critical failure lowers one, a failure changes none.
		expect(changed.length, `Ratings changed after a natural ${outcome}`).toBeLessThan(3);
		// The expansion dialog, the check's own and the GM's Apply dialog.
		expect(dialogLog.map((entry) => entry.answered)).toEqual(["ok", "ok", "ok"]);
	}, SLOW);

	it("a subsidiary spins off at 5 in every Rating", async () => {
		const small = await importFromPack("organizations", "Isolated Cell");
		expect(small.system.canSpinOff, "Isolated Cell is too small").toBe(false);
		const organization = await importFromPack("organizations", "Global Protectorate");
		const ratings = { ...organization.system.ratings };
		const sheet = await orgSheet(organization);
		answerDialog(() => "yes");
		await click(sheet, "[data-action=spinOff]");
		await waitFor(() => dialogLog[0]?.answered, { message: "the spin-off confirmation" });
		expect(dialogLog[0].answered).toBe("yes");
		const subsidiary = await waitFor(() => game.actors.find((actor) => actor.type === "organization" && actor.system.parentId === organization.id), {
			message: "the subsidiary"
		});
		// The parent gives up 2 in each Rating and the subsidiary starts at 1 (p152).
		for (const key of RATINGS) {
			expect(organization.system.ratings[key], key).toBe(ratings[key] - 2);
			expect(subsidiary.system.ratings[key], key).toBe(1);
		}
		// The subsidiary's sheet names its parent, and the parent's lists it.
		const childView = await checkSheet(subsidiary);
		childView.changeTab("members", "primary", { force: true });
		const parentSelect = await waitFor(() => childView.element.querySelector(".tab[data-tab=members].active select[name='system.parent']"), { message: "the parent select" });
		expect(parentSelect.value, "the parent chosen").toBe(organization.id);
		const parentView = await orgSheet(organization, "members");
		await waitFor(() => parentView.element.querySelector(`.tab[data-tab=members] a[data-actor-id="${subsidiary.id}"]`), { message: "the subsidiary listed" });
	}, SLOW);

	it("Tools limit a Faction agent's mission gear and Request checks", async () => {
		// Isolated Cell's Tools give Electronic picks up to Caliber III.
		const organization = await importFromPack("organizations", "Isolated Cell");
		await game.settings.set(SYSTEM_ID, "missionCaliber", 5);
		const agent = await makeActor("agent", {
			system: { allegiance: "faction", organization: { id: organization.id, leader: false }, gear: { reserve: { bonusPicks: 2 } } }
		});
		expect(agent.system.toolLimits?.E).toBe(3);
		await agent.createEmbeddedDocuments("Item", [{ name: "Smoke scanner", type: "gear", system: { category: "E", caliber: 4, pick: { source: "mission" } } }]);
		await waitFor(() => agent.system.warnings.some((entry) => entry.key === "spycraft.warnings.toolsOver"), { message: "the Tools warning" });
		// A Freelancer isn't held to the Tools (p221).
		await agent.update({ "system.allegiance": "freelance" });
		expect(agent.system.toolLimits).toBe(null);
		expect(agent.system.warnings.some((entry) => entry.key === "spycraft.warnings.toolsOver")).toBe(false);
		await agent.update({ "system.allegiance": "faction" });
		// A Request for Electronic gear above Caliber III is refused before anything is spent.
		const before = game.messages.size;
		answerDialog((_dialog, element) => {
			element.querySelector("[name=category]").value = "E";
			element.querySelector("[name=caliber]").value = "4";
		});
		const sheet = await renderSheet(agent);
		sheet.changeTab("gear", "primary", { force: true });
		await click(sheet, "[data-action=requestCheck]");
		await waitFor(() => dialogLog[0]?.answered, { message: "the Request dialog" });
		await new Promise((resolve) => setTimeout(resolve, 300));
		expect(messagesSince(before)).toHaveLength(0);
		expect(agent.system.gear.reserve.bonusPicks).toBe(2);
		// Within the Tools it goes ahead.
		answerDialog((_dialog, element) => {
			element.querySelector("[name=category]").value = "E";
			element.querySelector("[name=caliber]").value = "3";
			element.querySelector("[name=diceSpent]").value = "0";
		});
		await click(sheet, "[data-action=requestCheck]");
		await waitFor(() => messagesSince(before).length === 1, { message: "the Request card" });
		expect(agent.system.gear.reserve.bonusPicks).toBe(1);
	}, SLOW);

	it("a conflict side takes its Ratings from an organization", async () => {
		const organization = await importFromPack("organizations", "Transnational Intelligence Service");
		const agent = await makeActor("agent", { system: { organization: { id: organization.id, leader: false } } });
		const target = await importFromPack("organizations", "Isolated Cell");
		const answer = await game.system.api.startConflict({
			type: "infiltration", name: "Smoke infiltration",
			sides: { a: { actors: [agent.uuid] }, b: { actors: [target.uuid] } }
		});
		const conflict = getConflict(answer.id);
		// The Predator's Ratings come from its roller's organization, the Prey's from the one on its side.
		for (const key of RATINGS) {
			expect(conflict.sides.a.org[key], `Predator ${key}`).toBe(organization.system.ratings[key]);
			expect(conflict.sides.b.org[key], `Prey ${key}`).toBe(target.system.ratings[key]);
		}
		expect(conflict.sides.b.organization).toBe(target.uuid);
		// An organization never rolls: the Prey's flat bonus is its Security, 2 × the better of Sites and Tools (p377).
		expect(conflict.sides.b.roller).toBe("");
		await ConflictTracker.show(conflict.id);
		const app = await waitFor(() => {
			const open = foundry.applications.instances.get(`${SYSTEM_ID}-conflicts`);
			return open?.rendered && open.selected === conflict.id ? open : null;
		}, { message: "the tracker" });
		const security = organizationSecurity(target.system.ratings);
		expect(security).toBe(10);
		expect(app.element.textContent).toContain(loc("spycraft.conflict.flatSideBonus", { bonus: "+10" }));
		// The side's Ratings show for the GM to edit.
		expect(app.element.querySelector("[data-path='sides.b.org.tools']")?.value).toBe(String(target.system.ratings.tools));
		expectClean(app.element, "the infiltration tracker");
	}, SLOW);

	it("a Canvass Area check aimed at an organization reads its Image", async () => {
		const organization = await importFromPack("organizations", "Global Protectorate");
		const agent = await makeActor("agent");
		answerDialog((_dialog, element) => {
			const check = [...element.querySelector("[name=check]").options].find((option) => option.value.startsWith("canvassArea|"));
			element.querySelector("[name=check]").value = check.value;
			element.querySelector("[name=dc]").value = "15";
			element.querySelector("[name=targetOrganization]").value = organization.id;
			element.querySelector("[name=targetFacet]").value = "methods";
		});
		const before = game.messages.size;
		await game.system.api.rollSkillCheck(agent, "investigation");
		const card = await waitFor(() => messagesSince(before).find((message) => cardState(message)?.skill === "investigation"), { message: "the check" });
		// A secretive Methods facet adds 5 to a Canvass Area DC (Table 6.20).
		expect(cardState(card).dc).toBe(20);
	}, SLOW);
});
