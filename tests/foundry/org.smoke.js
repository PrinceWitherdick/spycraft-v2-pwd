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
import { answerDialog, describe, dialogLog, expect, importFromPack, it, makeActor, messagesSince, renderSheet, waitFor } from "./harness.js";
import {
	cardWith, change, click, clickCard, editToggle, expectClassicDefault, expectPairsLevel, expectPortraitTopLeft, WORKSHEET_BANNERS, expectScrollsUnsquashed, fill, fillNext, flagOf, inked, loc, newMessage, onModern, openTab, pause,
	setEditMode, setSetting, sheetOn, SLOW
} from "./helpers.js";
import { checkSheet, expectClean } from "./sheet-checks.js";

const PICK_FLAG = "organizationPick";

/** The bonus pick items an organization gave an actor. */
const picksOf = (actor) => actor.items.filter((item) => flagOf(item, PICK_FLAG));

/** The sample Agencies in the organizations pack. */
const AGENCIES = ["Global Protectorate", "Isolated Cell", "Servant of a Minor Power", "Transnational Intelligence Service"];

describe("org", () => {
	it("each sample Agency imports and its Modern sheet renders every tab clean", async () => {
		for (const name of AGENCIES) {
			const organization = await onModern(await importFromPack("organizations", name));
			const system = organization.system;
			expect(system.total, `${name} total`).toBe(RATINGS.reduce((sum, key) => sum + system.ratings[key], 0));
			// Only a Triumphant turning point waiting for the GC to pick its check is flagged (the Global Protectorate's).
			expect(system.warnings.filter((entry) => entry.key !== "spycraft.organization.warnings.triumphantCheck"), `${name} warnings`).toHaveLength(0);
			// A sample Agency has goals, so its sheet opens locked, as text. Check it that way, then with its fields.
			const sheet = await checkSheet(organization);
			expect(editToggle(sheet)?.checked, `${name} opens locked`).toBe(false);
			expect(sheet.element.querySelector(".window-content input[type=text], .window-content select"), `${name} shows no text fields locked`).toBe(null);
			await setEditMode(sheet, true);
			await checkSheet(organization);
			// Only as many goals, turning points and Sites as the Ratings allow count (p391–396).
			expect(system.active.sites.length, `${name} active Sites`).toBe(Math.min(system.sites.length, system.ratings.sites));
			const assets = await openTab(sheet, "assets");
			expect(assets.querySelectorAll("[name^='system.sites']").length, `${name} Site fields`).toBeGreaterThan(0);
			expect(assets.querySelectorAll("[name^='system.image']").length, `${name} Image facets`).toBe(5);
			expect(assets.querySelectorAll("[name^='system.tools']").length, `${name} Tools`).toBe(7);
			const notes = await openTab(sheet, "notes");
			expect(notes.querySelector("[name='system.source']")?.value, `${name} source, on the Notes tab`).toBe(system.source);
			await sheet.close({ animate: false });
		}
	}, SLOW);

	it("the sheet edits a Rating and adds a goal", async () => {
		const organization = await onModern(await importFromPack("organizations", "Isolated Cell"));
		const sheet = await sheetOn(organization, "power");
		const goals = organization.system.goals.length;
		await setEditMode(sheet, true);
		change(sheet.element.querySelector("input[name='system.ratings.goals']"), 3);
		await waitFor(() => organization.system.ratings.goals === 3, { message: "the Goals Rating" });
		await click(sheet, "[data-action=addEntry][data-list=goals]");
		await waitFor(() => organization.system.goals.length === goals + 1, { message: "the new goal" });
		expect(new Set(organization.system.goals.map((goal) => goal.key)).size, "the new goal is one it lacked").toBe(goals + 1);
		// A goal past the Rating is muted, and says why.
		change(sheet.element.querySelector("input[name='system.ratings.goals']"), 1);
		const muted = await waitFor(() => sheet.element.querySelector(".tab[data-tab=power] tr.spycraft-muted[data-index='1']"), { message: "the muted goal" });
		// The reason is on the goal's name (its pick, in edit mode), not the whole row.
		expect(muted.dataset.tooltip, "the row carries no hint").toBe(undefined);
		expect(muted.querySelector("[data-tooltip]")?.dataset.tooltip, "the muted goal's tooltip").toContain(loc("spycraft.organization.ratings.goals"));
		expectClean(sheet.element, "the organization sheet after edits");
	}, SLOW);

	it("locked, the sheet reads as text; unlocked, it shows its fields", async () => {
		const organization = await onModern(await importFromPack("organizations", "Isolated Cell"));
		const sheet = await sheetOn(organization, "power");
		const name = sheet.element.querySelector("h1.spycraft-header__name");
		expect(name?.textContent, "the name as a title").toBe(organization.name);
		const goal = organization.system.goals[0];
		const tab = sheet.element.querySelector(".tab[data-tab=power]");
		expect(tab.textContent, "the first goal in words").toContain(loc(`spycraft.organization.goals.${goal.key}`));
		for (const action of ["addEntry", "deleteEntry", "editImage"]) {
			expect(sheet.element.querySelector(`.window-content [data-action=${action}]`), `no ${action} locked`).toBe(null);
		}
		await setEditMode(sheet, true);
		expect(sheet.element.querySelector("select[name='system.goals.0.key']")?.value, "the first goal's select").toBe(goal.key);
		expect(sheet.element.querySelector("[data-action=addEntry][data-list=goals]"), "the add button").toBeTruthy();
		expect(sheet.element.classList.contains("spycraft-editing"), "the window marked").toBe(true);
		// A redraw keeps the mode.
		await sheet.render();
		expect(editToggle(sheet).checked, "kept through a redraw").toBe(true);
		expect(sheet.element.querySelector("input[name='name']"), "the name field kept").toBeTruthy();
		await setEditMode(sheet, false);
		expect(sheet.element.querySelector("h1.spycraft-header__name"), "the title back").toBeTruthy();
		// An empty organization has nothing to read, so it opens with its fields.
		const blank = await makeActor("organization", { name: "Smoke Blank Org" });
		const blankSheet = await renderSheet(blank);
		expect(editToggle(blankSheet)?.checked, "a new organization opens unlocked").toBe(true);
		expect(blankSheet.element.querySelector("input[name='name']"), "its name field").toBeTruthy();
	}, SLOW);

	it("an agent joins by a drop, gets its bonus picks, leads, and leaves", async () => {
		const organization = await importFromPack("organizations", "Global Protectorate");
		const agent = await makeActor("agent");
		const sheet = await sheetOn(organization, "members");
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
		// The agent's Dossier names it in the Profile, with the Leader box and what it gives.
		const agentSheet = await checkSheet(agent);
		agentSheet.changeTab("dossier", "primary", { force: true });
		const card = await waitFor(() => agentSheet.element.querySelector(".spycraft-file-dossier__card"), { message: "the profile card" });
		expect(card.querySelector("input[name='organizationName']").value, "the organization's name").toBe(organization.name);
		expect(card.querySelector("input[name='system.organization.leader']")?.checked, "the Leader box").toBe(true);
		expect(card.textContent, "what it gives").toContain(loc("spycraft.organization.picksLine"));
		expect(agentSheet.element.querySelector(".spycraft-membership"), "no panel of its own").toBe(null);
		expectClean(card, "the profile card");
		await click(sheet, `tr[data-actor-id="${agent.id}"] [data-action=removeMember]`);
		await waitFor(() => !agent.system.organization.id, { message: "the agent to leave" });
		await waitFor(() => picksOf(agent).length === 0, { message: "the bonus pick to go" });
	}, SLOW);

	it("the Profile's one Organization field picks from its own list or takes a typed name", async () => {
		const organization = await importFromPack("organizations", "Isolated Cell");
		const other = await importFromPack("organizations", "Global Protectorate");
		const agent = await makeActor("agent", { system: { allegiance: "faction", faction: "Smoke Outfit" } });
		const sheet = await sheetOn(agent, "dossier");
		const tab = () => sheet.element.querySelector(".tab[data-tab=dossier]");
		const field = () => tab()?.querySelector(".spycraft-combo > input[name='organizationName']");
		const list = () => tab()?.querySelector(".spycraft-combo__list");
		const shown = () => [...list().querySelectorAll("[role=option]")].filter((option) => !option.hidden).map((option) => option.dataset.value);
		const option = (name) => [...list().querySelectorAll("[role=option]")].find((entry) => entry.dataset.value === name);
		const toggle = () => tab().querySelector(".spycraft-combo__toggle").click();
		await waitFor(field, { message: "the Organization field" });
		expect(field().value, "the typed name").toBe("Smoke Outfit");
		expect(tab().querySelectorAll("[name='organizationName'], [name='system.faction'], [name='system.organization.id']").length, "one field").toBe(1);
		// The arrow shows every organization, whatever the field holds.
		toggle();
		await waitFor(() => list().matches(":popover-open"), { message: "the list to open" });
		expect(field().getAttribute("aria-expanded"), "the field says so").toBe("true");
		expect(shown(), "the field's own organization listed").toContain(organization.name);
		expect(shown(), "the other listed").toContain(other.name);
		option(organization.name).click();
		await waitFor(() => game.actors.get(agent.system.organization.id)?.name === organization.name, { message: "the picked one to link" });
		await waitFor(() => field()?.value === organization.name, { message: "the linked name shown" });
		expect(agent.system.faction, "the typed name kept").toBe("Smoke Outfit");
		// Linked, the arrow still lists the others, the one held marked, so another can be picked.
		toggle();
		await waitFor(() => list().matches(":popover-open"), { message: "the list to open again" });
		expect(shown(), "the others still listed").toContain(other.name);
		expect(option(organization.name).getAttribute("aria-selected"), "the one held marked").toBe("true");
		option(other.name).click();
		await waitFor(() => game.actors.get(agent.system.organization.id)?.name === other.name, { message: "the other to link" });
		// Typing narrows the list; Escape closes it and leaves the window open.
		await waitFor(field, { message: "the field redrawn" });
		field().focus();
		field().value = "isolat";
		field().dispatchEvent(new Event("input", { bubbles: true }));
		await waitFor(() => list().matches(":popover-open"), { message: "the list to open on typing" });
		expect(shown().every((name) => name.toLowerCase().includes("isolat")), `only the matches (${shown()})`).toBe(true);
		field().dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
		await waitFor(() => !list().matches(":popover-open"), { message: "Escape to close the list" });
		expect(sheet.rendered, "the window still open").toBe(true);
		// A listed name typed, in any case, links that organization; a name the world doesn't have unlinks it and is kept.
		change(field(), organization.name.toUpperCase());
		await waitFor(() => game.actors.get(agent.system.organization.id)?.name === organization.name, { message: "the typed listed name to link" });
		await waitFor(field, { message: "the field redrawn" });
		change(field(), "Smoke Other Outfit");
		await waitFor(() => !agent.system.organization.id && agent.system.faction === "Smoke Other Outfit", { message: "the typed name to unlink" });
		// Cleared, it belongs to none.
		await waitFor(() => field()?.value === "Smoke Other Outfit", { message: "the typed name shown" });
		change(field(), "");
		await waitFor(() => agent.system.faction === "", { message: "the name cleared" });
		await waitFor(() => field()?.placeholder === loc("spycraft.organization.none"), { message: "None shown" });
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
		const orgView = await sheetOn(organization, "members");
		await waitFor(() => orgView.element.querySelector(`tr[data-actor-id="${npc.id}"]`), { message: "the NPC in the member list" });
	}, SLOW);

	it("the GM grants goal dice once a session, and the member spends them", async () => {
		const organization = await importFromPack("organizations", "Global Protectorate");
		const agent = await makeActor("agent", { system: { organization: { id: organization.id, leader: false } } });
		const sheet = await sheetOn(organization, "members");
		// The grant sits with the members who hold the dice, not in the header.
		expect(sheet.element.querySelector(".tab[data-tab=members] [data-action=grantGoalDice]"), "the grant on the Members tab").toBeTruthy();
		expect(sheet.element.querySelectorAll("[data-action=grantGoalDice]").length, "one grant button").toBe(1);
		answerDialog((_dialog, element) => {
			expectClean(element, "the goal dice dialog");
			fill(element, { member: agent.id });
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
		answerDialog((_dialog, element) => {
			expectClean(element, "the spend dialog");
			fill(element, { use: `${goal}|release`, count: 1 });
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
		const sheet = await sheetOn(organization);
		answerDialog((_dialog, element) => {
			expectClean(element, "the expansion dialog");
			fill(element, { agent: agent.id });
		});
		const before = game.messages.size;
		await click(sheet, "[data-action=expand]");
		const check = await newMessage(before, (message) => cardState(message)?.economy, "the Economy check");
		const state = cardState(check);
		expect(state.skill).toBe("science");
		expect(state.check).toBe("economy");
		expect(state.economy.organization).toBe(organization.id);
		expect(state.dc).toBeFinite();
		const applied = game.messages.size;
		await clickCard(check, "[data-check-action=economy]");
		await cardWith(organization.name, applied);
		const outcome = state.natural;
		const after = organization.system.ratings;
		const changed = RATINGS.filter((key) => after[key] !== ratings[key]);
		// A success raises one Rating (two on a critical), a critical failure lowers one, a failure changes none.
		expect(changed.length, `Ratings changed after a natural ${outcome}`).toBeLessThan(3);
		// The expansion dialog, the check's own and the GM's Apply dialog.
		expect(dialogLog.map((entry) => entry.answered)).toEqual(["ok", "ok", "ok"]);
	}, SLOW);

	it("an organization is made and opens on either core, and an old `parent` id is read back (F-321)", async () => {
		// v13 threw on a schema field named `parent`, DataModel's own read-only property: none could be made or opened.
		const head = await makeActor("organization");
		expect(head?.id, "made").toBeTruthy();
		const sheet = await renderSheet(head);
		expect(sheet.rendered, "its sheet open").toBe(true);
		await sheet.close({ animate: false });
		// One stored before the field was renamed keeps its parent.
		const old = await makeActor("organization", { system: { parent: head.id } });
		expect(old.system.parentId, "the old parent id").toBe(head.id);
		expect(old.system.parentOrganization).toBe(head.id);
		expect(old.system._source.parent, "the old key gone").toBeUndefined();
		const pack = game.packs.get(`${SYSTEM_ID}.organizations`);
		const entry = await pack.getDocument(pack.index.contents[0]._id);
		expect(entry?.system?.parentOrganization, "a compendium entry opens").toBe("");
	}, SLOW);

	it("a subsidiary spins off at 5 in every Rating", async () => {
		const small = await importFromPack("organizations", "Isolated Cell");
		expect(small.system.canSpinOff, "Isolated Cell is too small").toBe(false);
		const organization = await importFromPack("organizations", "Global Protectorate");
		const ratings = { ...organization.system.ratings };
		const sheet = await sheetOn(organization);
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
		// The subsidiary's Worksheet names its parent in the Subsidiaries box, and the parent's lists it there. The new
		// subsidiary has no goals, so it opens unlocked.
		const childView = await checkSheet(subsidiary);
		await openTab(childView, "worksheet");
		const parentSelect = await waitFor(() => childView.element.querySelector(".tab[data-tab=worksheet].active select[name='system.parentOrganization']"), { message: "the parent select" });
		expect(parentSelect.value, "the parent chosen").toBe(organization.id);
		const parentView = await sheetOn(organization, "worksheet");
		await waitFor(() => parentView.element.querySelector(`.tab[data-tab=worksheet] [data-action=openActor][data-actor-id="${subsidiary.id}"]`), { message: "the subsidiary listed" });
		// The Modern sheet keeps them on its Members tab.
		await parentView.close({ animate: false });
		const modernView = await sheetOn(await onModern(organization), "members");
		await waitFor(() => modernView.element.querySelector(`.tab[data-tab=members] [data-action=openActor][data-actor-id="${subsidiary.id}"]`), { message: "the subsidiary on Modern" });
	}, SLOW);

	it("organizations open the Classic sheet, the book's worksheet, and Configure Sheet offers Modern", async () => {
		const organization = await makeActor("organization", { name: "Smoke Classic Org" });
		const sheet = await expectClassicDefault(organization, ["worksheet", "members", "notes"]);
		// The worksheet's boxes in its order (p496), each under an ink banner with its column heads in the same ink.
		const worksheet = sheet.element.querySelector(".tab[data-tab=worksheet]");
		expectPortraitTopLeft(worksheet);
		const banners = [...worksheet.querySelectorAll(WORKSHEET_BANNERS)];
		expect(banners.map((banner) => banner.firstElementChild?.textContent.trim() || banner.textContent.trim()), "the boxes").toEqual([
			loc("spycraft.organization.worksheet.title"), loc("spycraft.organization.goalsHeading"), loc("spycraft.organization.historyHeading"),
			loc("spycraft.organization.imageHeading"), loc("spycraft.organization.sitesHeading"), loc("spycraft.organization.toolsHeading"),
			loc("spycraft.organization.worksheet.subsidiaries")
		]);
		for (const banner of banners) expect(inked(banner), `${banner.textContent.trim()} in ink`).toBe(true);
		for (const head of worksheet.querySelectorAll(".spycraft-worksheet__table thead th")) {
			expect(getComputedStyle(head).backgroundColor, "a column head in the banner's ink").toBe(getComputedStyle(banners[1]).backgroundColor);
		}
		// The Image facets' labels are ink cells, and each of the five Ratings sits in its box's banner.
		expect(worksheet.querySelectorAll(".spycraft-worksheet__image tbody th")).toHaveLength(5);
		for (const label of worksheet.querySelectorAll(".spycraft-worksheet__image tbody th")) expect(inked(label), "an ink label cell").toBe(true);
		expect(worksheet.querySelectorAll(".spycraft-heading [name^='system.ratings.']"), "the Ratings in the banners").toHaveLength(RATINGS.length);
		// The Members tab leaves the parent to the Worksheet.
		const members = await openTab(sheet, "members");
		expect(members.querySelector("[name='system.parentOrganization']"), "no parent on the Members tab").toBe(null);
		expect(inked(members.querySelector(".spycraft-panel > .spycraft-heading")), "the Members banner in ink").toBe(true);
		expectClean(sheet.element, "the Classic sheet");
	}, SLOW);

	it("each sample Agency renders clean on the Classic sheet, locked and unlocked", async () => {
		for (const name of AGENCIES) {
			const organization = await importFromPack("organizations", name);
			const system = organization.system;
			const sheet = await checkSheet(organization);
			expect(sheet.constructor.name, `${name}'s sheet`).toBe("ClassicOrganizationSheet");
			expect(editToggle(sheet)?.checked, `${name} opens locked`).toBe(false);
			// Locked, only the Sites' Operational boxes stay live, since that changes in play.
			const worksheet = await openTab(sheet, "worksheet");
			expect(worksheet.querySelector("input:not([type=checkbox]), select"), `${name} shows no fields locked`).toBe(null);
			expect(worksheet.querySelectorAll("[name$='.operational']").length, `${name} Operational boxes`).toBe(system.sites.length);
			expect(worksheet.querySelector(".spycraft-worksheet__name")?.textContent, `${name} by name`).toBe(organization.name);
			// Each box is ruled out to its Rating.
			const [goals, history] = worksheet.querySelectorAll(".spycraft-worksheet__table");
			const sites = worksheet.querySelector(".spycraft-worksheet__sites");
			expect(goals.querySelectorAll("tbody tr").length, `${name} goal rows`).toBe(Math.max(system.goals.length, system.ratings.goals));
			expect(history.querySelectorAll("tbody tr").length, `${name} history rows`).toBe(Math.max(system.turningPoints.length, system.ratings.history));
			expect(sites.querySelectorAll("tbody tr").length, `${name} Site rows`).toBe(Math.max(system.sites.length, system.ratings.sites));
			expect(worksheet.querySelectorAll(".spycraft-worksheet__tools .spycraft-pair"), `${name} Tools`).toHaveLength(7);
			await setEditMode(sheet, true);
			await checkSheet(organization);
			const fields = await openTab(sheet, "worksheet");
			expect(fields.querySelectorAll("[name^='system.image.']"), `${name} Awareness`).toHaveLength(5);
			expect(fields.querySelectorAll("[name^='system.imageNotes.']"), `${name} Image notes`).toHaveLength(5);
			expect(fields.querySelectorAll("[name^='system.tools.']"), `${name} Tools fields`).toHaveLength(7);
			expect(fields.querySelector("[name='system.headquarters']"), `${name} headquarters`).toBeTruthy();
			await sheet.close({ animate: false });
		}
	}, SLOW);

	it("the Classic sheet edits the concept, notes and Ratings, and adds and removes rows", async () => {
		const organization = await importFromPack("organizations", "Isolated Cell");
		const sheet = await sheetOn(organization, "worksheet");
		await setEditMode(sheet, true);
		const worksheet = () => sheet.element.querySelector(".tab[data-tab=worksheet]");
		change(worksheet().querySelector("input[name='system.concept']"), "Smoke concept");
		await waitFor(() => organization.system.concept === "Smoke concept", { message: "the concept" });
		change(worksheet().querySelector("input[name='system.imageNotes.methods']"), "Smoke methods note");
		await waitFor(() => organization.system.imageNotes.methods === "Smoke methods note", { message: "the Methods note" });
		change(worksheet().querySelector("input[name='system.goals.0.means']"), "Smoke means");
		await waitFor(() => organization.system.goals[0].means === "Smoke means", { message: "the goal's notes" });
		// Raising the Goals Rating rules another blank row.
		const rating = organization.system.ratings.goals;
		const rows = () => worksheet().querySelectorAll(".spycraft-worksheet__table")[0].querySelectorAll("tbody tr").length;
		const before = rows();
		change(worksheet().querySelector(".spycraft-heading input[name='system.ratings.goals']"), rating + 1);
		await waitFor(() => organization.system.ratings.goals === rating + 1, { message: "the Goals Rating" });
		await waitFor(() => rows() === Math.max(organization.system.goals.length, rating + 1), { message: "the rows to the new Rating" });
		expect(rows(), "one more row ruled").toBe(Math.max(before, rating + 1));
		const goals = organization.system.goals.length;
		await click(sheet, ".tab[data-tab=worksheet] [data-action=addEntry][data-list=goals]");
		await waitFor(() => organization.system.goals.length === goals + 1, { message: "the new goal" });
		await click(sheet, `.tab[data-tab=worksheet] tr[data-index='${goals}'] [data-action=deleteEntry][data-list=goals]`);
		await waitFor(() => organization.system.goals.length === goals, { message: "the goal removed" });
		// Locked, the notes read as text, and the Awareness cell names the checks' modifiers.
		await setEditMode(sheet, false);
		expect(worksheet().textContent, "the concept").toContain("Smoke concept");
		expect(worksheet().textContent, "the Methods note").toContain("Smoke methods note");
		const awareness = worksheet().querySelector(".spycraft-worksheet__image tbody tr:nth-child(2) td");
		expect(awareness.dataset.tooltip, "the Awareness tooltip").toContain(loc("spycraft.checks.canvassArea"));
		// The Modern sheet shows the concept under the name.
		await sheet.close({ animate: false });
		const modern = await renderSheet(await onModern(organization));
		expect(modern.element.querySelector(".spycraft-organization__concept")?.textContent, "the concept on Modern").toBe("Smoke concept");
		expectClean(modern.element, "the Modern sheet");
	}, SLOW);

	it("a short Classic sheet scrolls its Worksheet rather than squashing its boxes", async () => {
		const organization = await importFromPack("organizations", "Global Protectorate");
		// Every box keeps its full height: none is cut short to fit the window.
		const tab = await expectScrollsUnsquashed(await sheetOn(organization, "worksheet"), "worksheet", 500);
		expect(getComputedStyle(tab).overflowY, "a scrolling tab").toBe("auto");
		// The last box can be scrolled into view.
		tab.scrollTop = tab.scrollHeight;
		const last = [...tab.querySelectorAll(":scope > .spycraft-panel")].at(-1).getBoundingClientRect();
		expect(last.bottom, "the Subsidiaries box reached").toBeLessThan(tab.getBoundingClientRect().bottom + 1);
	}, SLOW);

	it("the Classic sheet's chips and boxes line up", async () => {
		const organization = await importFromPack("organizations", "Transnational Intelligence Service");
		const sheet = await sheetOn(organization, "worksheet");
		for (const on of [false, true]) {
			if (on) await setEditMode(sheet, true);
			// Each Tools chip and the totals' chips stand as tall as their boxes, butted to them, and each Rating box sits
			// halfway down its banner.
			expectPairsLevel(sheet.element.querySelector(".tab[data-tab=worksheet]"));
		}
	}, SLOW);

	it("Tools limit a Faction agent's mission gear and Request checks", async () => {
		// Isolated Cell's Tools give Electronic picks up to Caliber III.
		const organization = await importFromPack("organizations", "Isolated Cell");
		await setSetting("missionCaliber", 5);
		const agent = await makeActor("agent", {
			system: {
				allegiance: "faction", organization: { id: organization.id, leader: false }, gear: { reserve: { bonusPicks: 2 } }, actionDice: { value: 3 }
			}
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
		fillNext({ category: "E", caliber: 4 });
		const sheet = await renderSheet(agent);
		sheet.changeTab("gear", "primary", { force: true });
		await click(sheet, "[data-action=requestCheck]");
		await waitFor(() => dialogLog[0]?.answered, { message: "the Request dialog" });
		await pause();
		expect(messagesSince(before)).toHaveLength(0);
		expect(agent.system.gear.reserve.bonusPicks).toBe(2);
		// Within the Tools it goes ahead.
		// The dice paid come to the Caliber (p221).
		fillNext({ category: "E", caliber: 3, diceSpent: 3 });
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
			fill(element, { check: check.value, dc: 15, targetOrganization: organization.id, targetFacet: "methods" });
		});
		const before = game.messages.size;
		await game.system.api.rollSkillCheck(agent, "investigation");
		const card = await newMessage(before, (message) => cardState(message)?.skill === "investigation", "the check");
		// A secretive Methods facet adds 5 to a Canvass Area DC (Table 6.20).
		expect(cardState(card).dc).toBe(20);
	}, SLOW);
});
