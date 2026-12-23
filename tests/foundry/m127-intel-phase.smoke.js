/**
 * M127: the Intel Phase window. The GC drops gear in the mission ledger's bundle and offers it, the players vote, the
 * GC confirms and hands it out (p219, p431); every agent's mission gear shows on the team's board, picked from the
 * gear picker (p220–221); and the agents say when they're ready before the GC ends the phase.
 *
 * M131–M132: the team's vote settles the bundle once they agree, the GC builds it in the window and starts the phase
 * there, the mission's facts and briefed objectives show to everyone, a planning countdown runs for the table, and each
 * agent's card carries their steps and, for its owner, the Reserve and Common Items.
 */
import { currentMission, inIntelPhase } from "../../module/actions/campaign.js";
import {
	addBundleEntry,
	addBundleItem,
	castVote,
	currentBoard,
	currentBundle,
	decideBundle,
	endIntelPhase,
	issueBundle,
	offerBundle,
	reclaimBundle,
	reclaimBundleEntry,
	startMissionBundle,
	updateBundleEntry,
	withdrawBundle
} from "../../module/actions/intel-phase.js";
import { endMission, newMission } from "../../module/actions/gear.js";
import { changeMission, missionTotals, setIntelPhase } from "../../module/actions/mission.js";
import { ownedCopy } from "../../module/actions/pick-items.js";
import { gearPickerCatalog } from "../../module/apps/GearPicker.js";
import { chooseMissionGear, missionPickState, openMissionPicker } from "../../module/apps/intel-phase/mission-gear-host.js";
import { pickRoom } from "../../module/rules/intel-phase.js";
import { answerDialog, describe, expect, fromPack, giveItems, importFromPack, it, makeActor, messagesSince, waitFor } from "./harness.js";
import { PISTOL, change, click, drop, fillNext, loc, makePlayer, openWindow, pause, redraw } from "./helpers.js";
import { PLAYER_ID, asPlayer, givePlayer } from "./player.js";

const WINDOW = "intel-phase";

/**
 * A premade agent from the compendium, with class picks to spend, holding no mission gear yet.
 * @param {string} [name] Which one; the pack's first if left out.
 */
async function premadeAgent(name) {
	const actor = await importFromPack("agents", name);

	const mission = actor.items.filter((item) => ["mission", "team", "request", "reputation", "bundle"].includes(item.system.pick?.source));
	if (mission.length) await actor.deleteEmbeddedDocuments("Item", mission.map((item) => item.id));
	return actor;
}

/** The Intel Phase window on the GC's page. */
async function intelWindow() {
	await game.system.api.openIntelPhase();
	return openWindow(`${game.system.id}-${WINDOW}`);
}

describe("m127-intel-phase", () => {
	it("gear dropped on the ledger's bundle costs 10 × Caliber XP, and a Common Item 1 (p431)", async () => {
		await setIntelPhase(true);
		const pistol = await fromPack("weapons", PISTOL);
		await game.system.api.openLedger();
		const ledger = await openWindow(`${game.system.id}-mission-ledger`);
		await redraw(ledger, () => drop(ledger.element.querySelector("[data-bundle-drop]"), pistol));
		await waitFor(() => currentBundle().items.length === 1, { message: "the pistol in the bundle" });
		const [entry] = currentBundle().items;
		expect(entry.name).toBe(pistol.name);
		expect(entry.caliber).toBe(pistol.system.caliber);
		await addBundleEntry("common", { name: "Rope" });
		await waitFor(() => currentBundle().items.length === 2, { message: "the rope in the bundle" });
		const cost = 10 * pistol.system.caliber + 1;
		// Its cost shows ahead, and only counts once accepted.
		expect(missionTotals(currentMission(), { projected: true }).xp.bundle, "what the ledger shows").toBe(-cost);
		expect(missionTotals(currentMission()).xp.bundle, "what would be paid").toBe(-0);
		await redraw(ledger, () => ledger.render());
		expect(ledger.element.querySelector("[data-bundle-drop]").textContent).toContain(String(cost));
		await decideBundle("accepted");
		expect(missionTotals(currentMission()).xp.bundle, "accepted").toBe(-cost);
		await decideBundle("refused");
		expect(missionTotals(currentMission()).xp.bundle).toBe(-0);
		expect(missionTotals(currentMission(), { projected: true }).xp.bundle, "refused, nothing to show").toBe(-0);
	});

	it("a pick dropped on a placeholder fills it", async () => {
		await addBundleEntry("pick", { caliber: 2 });
		const [placeholder] = currentBundle().items;
		expect(placeholder.uuid).toBe("");
		const pistol = await fromPack("weapons", PISTOL);
		await addBundleItem(pistol, placeholder.id);
		const [filled] = currentBundle().items;
		expect(filled.id).toBe(placeholder.id);
		expect(filled.uuid).toBe(pistol.uuid);
		expect(currentBundle().items).toHaveLength(1);
	});

	it("gear dropped on a Common Item or a chosen pick joins the bundle beside it", async () => {
		const pistol = await fromPack("weapons", PISTOL);
		await addBundleEntry("common", { name: "Rope" });
		await addBundleItem(pistol, currentBundle().items[0].id);
		expect(currentBundle().items.map((entry) => entry.name)).toEqual(["Rope", pistol.name]);
		await addBundleItem(pistol, currentBundle().items[1].id);
		expect(currentBundle().items.map((entry) => entry.name)).toEqual(["Rope", pistol.name, pistol.name]);
	});

	/** An accepted bundle of what's been added, every entry carried by this agent. */
	async function acceptFor(agent) {
		await decideBundle("accepted");
		for (const entry of currentBundle().items) await updateBundleEntry(entry.id, { holder: agent.id });
	}

	it("two Common Items of one name are two, and taking one back leaves the other", async () => {
		const agent = await makeActor("agent");
		await addBundleEntry("common", { name: "Rope" });
		await addBundleEntry("common", { name: "Rope" });
		await acceptFor(agent);
		expect(await issueBundle()).toBe(2);
		expect([...agent.system.gear.bundleItems]).toEqual(["Rope", "Rope"]);
		await reclaimBundleEntry(currentBundle().items[0].id);
		expect([...agent.system.gear.bundleItems]).toEqual(["Rope"]);
		expect(currentBundle().items.map((entry) => Boolean(entry.issued))).toEqual([false, true]);
	});

	it("handing out twice at once makes each item once", async () => {
		const agent = await makeActor("agent");
		await addBundleItem(await fromPack("weapons", PISTOL));
		await acceptFor(agent);
		expect(await Promise.all([issueBundle(), issueBundle()])).toEqual([1, 0]);
		const made = agent.items.filter((item) => item.system.pick?.source === "bundle");
		expect(made).toHaveLength(1);
		expect(currentBundle().items[0].issued.item).toBe(made[0].id);
	});

	it("a holder whose share fails leaves the others recorded, and pressing again makes only theirs", async () => {
		const [first, second] = [await makeActor("agent"), await makeActor("agent")];
		const pistol = await fromPack("weapons", PISTOL);
		await addBundleItem(pistol);
		await addBundleItem(pistol);
		await decideBundle("accepted");
		const [one, two] = currentBundle().items;
		await updateBundleEntry(one.id, { holder: first.id });
		await updateBundleEntry(two.id, { holder: second.id });
		first.createEmbeddedDocuments = () => Promise.reject(new Error("smoke: this holder's share fails"));
		// The failure is logged, which the harness would count against the test.
		const logError = console.error;
		const logged = [];
		console.error = (...parts) => logged.push(parts);
		try {
			expect(await issueBundle()).toBe(1);
		} finally {
			console.error = logError;
			delete first.createEmbeddedDocuments;
		}
		expect(logged, "the failure logged").toHaveLength(1);
		expect(await issueBundle()).toBe(1);
		for (const actor of [first, second]) {
			expect(actor.items.filter((item) => item.system.pick?.source === "bundle"), actor.name).toHaveLength(1);
		}
	});

	it("New Mission puts an accepted bundle back to a draft, to be offered afresh (p219)", async () => {
		await addBundleEntry("common", { name: "Rope" });
		await decideBundle("accepted");
		await startMissionBundle();
		expect(currentBundle().status).toBe("draft");
		expect(missionTotals(currentMission()).xp.bundle, "no cost until it's accepted again").toBe(-0);
	});

	it("reopening an accepted bundle takes its gear back, since a draft costs the mission nothing (p431)", async () => {
		const agent = await makeActor("agent");
		await addBundleItem(await fromPack("weapons", PISTOL));
		await addBundleEntry("common", { name: "Rope" });
		await acceptFor(agent);
		expect(await issueBundle()).toBe(2);
		await withdrawBundle();
		expect(currentBundle().status).toBe("draft");
		expect(agent.items.filter((item) => item.system.pick?.source === "bundle"), "the pick back").toHaveLength(0);
		expect([...agent.system.gear.bundleItems], "the Common Item back").toEqual([]);
		expect(currentBundle().items.some((entry) => entry.issued), "nothing left out").toBe(false);
	});

	it("New Mission takes back what the last mission's bundle still has out, since a draft costs the mission nothing (p431)", async () => {
		const agent = await makeActor("agent");
		await addBundleItem(await fromPack("weapons", PISTOL));
		await addBundleEntry("common", { name: "Rope" });
		await acceptFor(agent);
		expect(await issueBundle()).toBe(2);
		await startMissionBundle();
		expect(currentBundle().status).toBe("draft");
		expect(agent.items.filter((item) => item.system.pick?.source === "bundle"), "the pick back").toHaveLength(0);
		expect([...agent.system.gear.bundleItems], "the Common Item back").toEqual([]);
		expect(currentBundle().items.some((entry) => entry.issued), "nothing left out").toBe(false);
	});

	it("clearing the ledger takes back what its bundle handed out", async () => {
		const agent = await makeActor("agent");
		await addBundleItem(await fromPack("weapons", PISTOL));
		await addBundleEntry("common", { name: "Rope" });
		await acceptFor(agent);
		await issueBundle();
		await reclaimBundle();
		expect(agent.items.filter((item) => item.system.pick?.source === "bundle")).toHaveLength(0);
		expect([...agent.system.gear.bundleItems]).toEqual([]);
	});

	it("an entry whose holder is gone isn't handed out, and the GC is told", async () => {
		await addBundleEntry("common", { name: "Rope" });
		await decideBundle("accepted");
		await updateBundleEntry(currentBundle().items[0].id, { holder: foundry.utils.randomID() });
		const warned = [];
		const { warn } = ui.notifications;
		ui.notifications.warn = (message) => warned.push(message);
		try {
			expect(await issueBundle()).toBe(0);
		} finally {
			ui.notifications.warn = warn;
		}
		expect(warned).toEqual([game.i18n.format("spycraft.bundle.cantIssue", { count: 1 })]);
	});

	it("New Mission ends the last mission's Threat Level step (p425)", async () => {
		await game.settings.set(game.system.id, "threatAdjustment", 2);
		answerDialog(() => "ok");
		await newMission();
		expect(game.settings.get(game.system.id, "threatAdjustment")).toBe(0);
	});

	it("an item held as a mission pick can be taken again while picks are left", async () => {
		await setIntelPhase(true);
		const catalog = await gearPickerCatalog();
		// Not every premade has two picks in one category, so the first that does.
		let agent = null;
		let entry = null;
		for (const { name } of game.packs.get(`${game.system.id}.agents`).index) {
			agent = await premadeAgent(name);
			const { picks } = agent.system.loadout;
			const state = missionPickState(agent);
			entry = catalog.find((row) => row.type !== "kit" && pickRoom(picks, row.category).total > 1 && state.stateOf(row).fits);
			if (entry) break;
		}
		expect(entry, "gear with two picks left for it").toBeTruthy();
		await chooseMissionGear(agent, entry, { source: "mission", itemId: "", pressed: false });
		const held = () => agent.items.filter((item) => item.name === entry.name && item.system.pick?.source === "mission");
		expect(held()).toHaveLength(1);
		const [putBack, ...rest] = missionPickState(agent).stateOf(entry).buttons;
		expect(putBack.pressed, "the first button puts it back").toBe(true);
		const another = rest.at(-1);
		expect([another.source, another.pressed, another.itemId], "the last button makes a new one").toEqual(["mission", false, ""]);
		await chooseMissionGear(agent, entry, another);
		expect(held()).toHaveLength(2);
		await chooseMissionGear(agent, entry, putBack);
		expect(held(), "putting one back leaves the other").toHaveLength(1);
	});

	// F-056: a gear restriction's pick comes off the total (p439, Table 7.8): once that's spent, nothing more fits as a
	// mission pick, in the picker or the Signature kit.
	it("the picks a gear restriction leaves are all the picker and the kit may take (F-056)", async () => {
		await changeMission((ledger) => {
			ledger.gearRestrictions = [{ id: "g1", key: "onePickPlayer", ignored: false }];
		});
		await setIntelPhase(true);
		const catalog = (await gearPickerCatalog()).filter((row) => row.type !== "kit" && row.category);
		const agent = await premadeAgent();
		const total = () => agent.system.loadout.picks.total;
		const before = total();
		expect(agent.system.loadout.picks.restricted.taken, "the restriction takes a pick").toBe(1);
		for (let left = before.allowed - before.spent; left > 0; left--) {
			const state = missionPickState(agent);
			const entry = catalog.find((row) => state.stateOf(row).fits);
			expect(entry, `a pick with ${left} left`).toBeTruthy();
			await chooseMissionGear(agent, entry, { source: "mission", itemId: "", pressed: false });
		}
		expect(total().spent, "every pick spent").toBe(total().allowed);
		const state = missionPickState(agent);
		const fitting = catalog.filter((row) => state.fitFor(row, "mission").fits);
		expect(fitting.map((row) => row.name), "nothing more fits").toEqual([]);
		const { applyMissionKit } = await import("../../module/actions/archetypes.js");
		expect(await applyMissionKit(agent), "the kit takes nothing").toEqual([]);
		expect(total().spent).toBe(total().allowed);
	});

	// F-057: a resource's rows, one per Caliber, come in Caliber order, and only the one held reads as held; one above the
	// mission's Caliber says so rather than "No room".
	it("a held resource reads as held at its own Caliber alone (F-057)", async () => {
		await setIntelPhase(true);
		const catalog = await gearPickerCatalog();
		const rows = catalog.filter((row) => row.name === "Smuggling" && Number.isFinite(Number(row.caliber)));
		expect(rows.length, "a row per Caliber").toBeGreaterThan(2);
		expect(rows.map((row) => Number(row.caliber)), "in Caliber order").toEqual(rows.map((row) => Number(row.caliber)).sort((a, b) => a - b));
		let agent = null;
		for (const { name } of game.packs.get(`${game.system.id}.agents`).index) {
			agent = await premadeAgent(name);
			if (missionPickState(agent).stateOf(rows[0]).fits) break;
			agent = null;
		}
		expect(agent, "an agent with a Resource pick").toBeTruthy();
		// With room left, a row above the mission's Caliber says that's why.
		const above = rows.find((row) => Number(row.caliber) > agent.system.loadout.missionCaliber);
		if (above) expect(missionPickState(agent).stateOf(above).reason, "above the mission's Caliber").toBe("aboveCaliber");
		await chooseMissionGear(agent, rows[0], { source: "mission", itemId: "", pressed: false });
		const state = missionPickState(agent);
		expect(state.stateOf(rows[0]).held, "the row taken").toBe(true);
		for (const row of rows.slice(1)) {
			const other = state.stateOf(row);
			expect(other.held, `Caliber ${row.caliber} not held`).toBe(false);
			expect(other.buttons.some((button) => button.pressed), `Caliber ${row.caliber}'s buttons unpressed`).toBe(false);
		}
	});

	it("three agents' picks from different categories buy one team pick from any of them, once a mission (p221)", async () => {
		await setIntelPhase(true);
		const agents = [await makeActor("agent"), await makeActor("agent"), await makeActor("agent")];
		const given = ["W", "E", "T"];
		for (const [index, agent] of agents.entries()) {
			await givePlayer(agent);
			await agent.update({ "system.gear.teamPick": given[index] });
		}
		const kit = (await gearPickerCatalog()).find((entry) => entry.type === "kit");
		for (const category of given) expect(missionPickState(agents[0]).fitIn(kit, "team", category).reason, `${category} open`).not.toBe("noRoom");
		expect(missionPickState(agents[0]).fitIn(kit, "team", "S").reason, "a category nobody gave").toBe("noRoom");
		answerDialog((_dialog, element) => {
			element.querySelector("select[name=category]").value = "W";
		});
		await chooseMissionGear(agents[0], kit, { source: "team", itemId: "", pressed: false });
		const item = agents[0].items.find((entry) => entry.system.pick?.source === "team");
		expect(item?.system.pickCategory).toBe("W");
		for (const category of given) expect(missionPickState(agents[1]).fitIn(kit, "team", category).reason, `${category} spent`).toBe("noRoom");
	});

	// F-061: the picker's ground is opaque in either theme, so the Intel Phase window doesn't show through it.
	it("the gear picker hides what's under it", async () => {
		await setIntelPhase(true);
		await intelWindow();
		const picker = await openMissionPicker(await makeActor("agent"));
		await waitFor(() => picker.element.querySelector("[data-action=choose]"), { message: "the picker's rows" });
		const alpha = (color) => {
			const parts = color.match(/[\d.]+/g)?.map(Number) ?? [];
			return color.startsWith("rgba") || color.includes("/") ? parts.at(-1) : 1;
		};
		const ground = getComputedStyle(picker.element).backgroundColor;
		expect(alpha(ground), `the picker's ground (${ground})`).toBe(1);
		expect(getComputedStyle(picker.element).backdropFilter, "no blur standing in for a ground").toMatch(/^(none|)$/);
		await picker.close({ animate: false });
	});

	it("a choice that changes nothing gives the picker's button back", async () => {
		await setIntelPhase(true);
		const picker = await openMissionPicker(await makeActor("agent"));
		const button = await waitFor(() => picker.element.querySelector("[data-action=choose]"), { message: "a row's button" });
		button.disabled = true;
		// An entry whose item can't be found: nothing is made, so no item hook redraws the picker.
		await picker.host.choose({ uuid: `Item.${foundry.utils.randomID()}`, type: "gear", category: "W", caliber: 1, name: "Nothing" }, { source: "mission", itemId: "", pressed: false });
		expect(picker.element.querySelector("[data-action=choose]").disabled).toBe(false);
		await picker.close({ animate: false });
	});

	it("a Ready tick that's refused goes back", async () => {
		await setIntelPhase(true);
		const agent = await makeActor("agent");
		await givePlayer(agent);
		const app = await intelWindow();
		await waitFor(() => app.element.querySelector(`[data-ready="${agent.id}"]`), { message: "the Ready tick" });
		await setIntelPhase(false);
		const box = app.element.querySelector(`[data-ready="${agent.id}"]`);
		// With Common Items unchosen the agent is asked first (p221), and says yes; it's the phase being over that refuses.
		answerDialog(() => "yes");
		change(box, true);
		await pause(400);
		await waitFor(() => !box.checked, { message: "the tick taken back" });
		expect(currentBoard().ready[agent.id]).toBe(undefined);
	});

	it("the GC offers the bundle, the player's window opens and their vote reaches the GC; accepted, it's handed out and the mission's end takes it back", async () => {
		await setIntelPhase(true);
		const agent = await makeActor("agent");
		await givePlayer(agent);
		const pistol = await fromPack("weapons", PISTOL);
		await addBundleItem(pistol);
		await addBundleEntry("common", { name: "Duct tape" });
		await offerBundle();
		await waitFor(() => asPlayer(() => Boolean(foundry.applications.instances.get(`${game.system.id}-intel-phase`)?.rendered)), {
			message: "the Intel Phase window open for the player"
		});
		await asPlayer(async (id) => {
			const { castVote } = await import(`/systems/${game.system.id}/module/actions/intel-phase.js`);
			await castVote(game.actors.get(id), "accept");
		}, agent.id);
		await waitFor(() => currentBundle().votes[agent.id] === "accept", { message: "the player's vote on the GC's ledger" });
		await asPlayer(() => foundry.applications.instances.get(`${game.system.id}-intel-phase`)?.close({ animate: false }));
		// The only agent on the team has accepted, so the team has: it's settled and handed out with no more from the GC.
		await waitFor(() => currentBundle().status === "accepted" && currentBundle().items.every((entry) => entry.issued), { message: "the bundle settled and handed out" });
		expect(await issueBundle(), "nothing left to hand out").toBe(0);
		const item = agent.items.find((entry) => entry.name === pistol.name);
		expect(item?.system.pick.source).toBe("bundle");
		expect([...agent.system.gear.bundleItems]).toEqual(["Duct tape"]);
		expect(currentBundle().items.every((entry) => entry.issued)).toBe(true);

		answerDialog(() => "yes");
		await endMission();
		expect(agent.items.some((entry) => entry.name === pistol.name), "the bundle's pistol taken back").toBe(false);
		expect([...agent.system.gear.bundleItems]).toEqual([]);
	});

	it("hands each holder their share, and a refusal takes it all back", async () => {
		const [first, second] = [await makeActor("agent"), await makeActor("agent")];
		const pistol = await fromPack("weapons", PISTOL);
		await addBundleItem(pistol);
		await addBundleItem(pistol);
		await addBundleEntry("common", { name: "Rope" });
		await addBundleEntry("common", { name: "Tape" });
		const holders = [first, second, first, second];
		await decideBundle("accepted");
		await Promise.all(currentBundle().items.map((entry, index) => updateBundleEntry(entry.id, { holder: holders[index].id })));
		expect(await issueBundle()).toBe(4);
		const fromBundle = (actor) => actor.items.filter((item) => item.system.pick?.source === "bundle");
		currentBundle().items.slice(0, 2).forEach((entry, index) => {
			expect(entry.issued.actor, "the pick's holder").toBe(holders[index].id);
			expect(holders[index].items.get(entry.issued.item)?.name, "the pick's item").toBe(pistol.name);
		});
		expect([...first.system.gear.bundleItems]).toEqual(["Rope"]);
		expect([...second.system.gear.bundleItems]).toEqual(["Tape"]);

		await decideBundle("refused");
		for (const actor of [first, second]) {
			expect(fromBundle(actor), `${actor.name}'s picks taken back`).toHaveLength(0);
			expect([...actor.system.gear.bundleItems], `${actor.name}'s Common Items taken back`).toEqual([]);
		}
		expect(currentBundle().items.some((entry) => entry.issued), "nothing left out").toBe(false);
	});

	it("changes to the ledger and the bundle made at once all land", async () => {
		await setIntelPhase(true);
		await Promise.all([
			addBundleEntry("common", { name: "Chalk" }),
			changeMission((ledger) => {
				ledger.name = "Smoke at once";
			}),
			addBundleEntry("common", { name: "Twine" }),
			setIntelPhase(false)
		]);
		const ledger = currentMission();
		expect(ledger.name).toBe("Smoke at once");
		expect(ledger.intelPhase).toBe(false);
		expect(ledger.bundle.items.map((entry) => entry.name)).toEqual(["Chalk", "Twine"]);
	});

	it("redraws only the part that shows what changed", async () => {
		await setIntelPhase(true);
		const agent = await makeActor("agent");
		await givePlayer(agent);
		const app = await intelWindow();
		const part = (name) => app.element.querySelector(`[data-application-part="${name}"]`);
		await addBundleEntry("common", { name: "Chalk" });
		await waitFor(() => part("bundle")?.textContent.includes("Chalk"), { message: "the entry in the bundle" });

		const bundle = part("bundle");
		const pistol = await fromPack("weapons", PISTOL);
		await agent.createEmbeddedDocuments("Item", [ownedCopy(pistol, { source: "mission" })]);
		await waitFor(() => part("board").querySelector(`[data-actor-id="${agent.id}"]`)?.textContent.includes(pistol.name), { message: "the pick on the board" });
		expect(part("bundle"), "the bundle left as drawn").toBe(bundle);

		const board = part("board");
		await addBundleEntry("common", { name: "Twine" });
		await waitFor(() => part("bundle").textContent.includes("Twine"), { message: "the new entry in the bundle" });
		expect(part("board"), "the board left as drawn").toBe(board);
	});

	/** A plain agent on the team: one the player owns. */
	const teamAgent = async () => {
		const actor = await makeActor("agent");
		await actor.update({ [`ownership.${PLAYER_ID}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
		return actor;
	};

	it("settles the bundle once every agent has voted the same way, and hands it out once, even with the last votes at once (p219)", async () => {
		await setIntelPhase(true);
		const team = [await teamAgent(), await teamAgent(), await teamAgent()];
		const pistol = await fromPack("weapons", PISTOL);
		await addBundleItem(pistol);
		await addBundleEntry("common", { name: "Rope" });
		await offerBundle();
		// Offering gave each entry someone to carry it.
		expect(currentBundle().items.every((entry) => team.some((actor) => actor.id === entry.holder)), "carriers given").toBe(true);
		const count = game.messages.size;
		await castVote(team[0], "accept");
		expect(currentBundle().status, "one vote of three decides nothing").toBe("offered");
		// The window shows the votes while it's offered.
		const app = await intelWindow();
		await redraw(app, () => app.render());
		expect(app.element.querySelector(".spycraft-intel-phase__votes")?.textContent ?? "").toContain(team[0].name);
		await Promise.all([castVote(team[1], "accept"), castVote(team[2], "accept")]);
		await waitFor(() => currentBundle().status === "accepted" && currentBundle().items.every((entry) => entry.issued), { message: "settled and handed out" });
		await pause(400);
		const pistols = team.flatMap((actor) => actor.items.filter((item) => item.system.pick?.source === "bundle"));
		expect(pistols, "one pistol for the team").toHaveLength(1);
		expect(team.flatMap((actor) => [...actor.system.gear.bundleItems])).toEqual(["Rope"]);
		const decided = messagesSince(count).filter((message) => message.content.includes(loc("spycraft.bundle.decided.accepted", { count: 2, xp: 10 * pistol.system.caliber + 1 })));
		expect(decided, "told once").toHaveLength(1);
	});

	it("settles a refusal the same way, and leaves a split vote to the GC", async () => {
		await setIntelPhase(true);
		const team = [await teamAgent(), await teamAgent()];
		await addBundleEntry("common", { name: "Chalk" });
		await offerBundle();
		await castVote(team[0], "accept");
		await castVote(team[1], "refuse");
		await pause(300);
		expect(currentBundle().status, "a split vote waits").toBe("offered");
		// The GC may decide for the team at any time.
		await decideBundle("accepted");
		expect(currentBundle().status).toBe("accepted");
		await withdrawBundle();
		await offerBundle();
		await castVote(team[0], "refuse");
		await castVote(team[1], "refuse");
		await waitFor(() => currentBundle().status === "refused", { message: "the refusal settled" });
		expect(team.flatMap((actor) => [...actor.system.gear.bundleItems]), "nothing handed out").toEqual([]);
	});

	// Live test 2026-12-22: with two players in, the phase counted and waited on all twelve agents in the world.
	it("counts and waits only for the agents of players logged in, marks the rest Away, and tells the table when it ends", async () => {
		await setIntelPhase(true);
		const here = await teamAgent();
		const stranger = await makePlayer();
		const absent = await makeActor("agent");
		await absent.update({ [`ownership.${stranger.id}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
		await addBundleEntry("common", { name: "Chalk" });
		await offerBundle();
		expect(currentBundle().items[0].holder, "carried by the agent at the table").toBe(here.id);
		const app = await intelWindow();
		await redraw(app, () => app.render());
		const text = (selector) => app.element.querySelector(selector)?.textContent ?? "";
		expect(text("[data-application-part=header]")).toContain(loc("spycraft.intelPhase.readyCount", { ready: 0, count: 1 }));
		expect(text(`[data-actor-id="${absent.id}"] .spycraft-intel-card__head`), "the absent agent's card").toContain(loc("spycraft.intelPhase.away"));
		expect(text(`[data-actor-id="${here.id}"] .spycraft-intel-card__head`), "the card of the agent at the table").not.toContain(loc("spycraft.intelPhase.away"));
		expect(text(".spycraft-intel-phase__votes"), "the absent agent's vote row").toContain(loc("spycraft.bundle.vote.away"));
		// The one vote at the table settles it.
		await castVote(here, "accept");
		await waitFor(() => currentBundle().status === "accepted", { message: "settled without the absent agent's vote" });
		const count = game.messages.size;
		// The agent at the table isn't ready, so the end asks, naming them alone.
		let asked = "";
		answerDialog((_dialog, element) => {
			asked = element.textContent;
			return "yes";
		});
		expect(await endIntelPhase(), "the phase ended").toBe(true);
		expect(asked, "asks about the agent at the table").toContain(here.name);
		expect(asked, "not about the absent one").not.toContain(absent.name);
		expect(messagesSince(count).some((message) => message.content.includes(loc("spycraft.intelPhase.endedNote"))), "the table told").toBe(true);
	});

	it("builds the bundle in the window: a drop, a pick to choose later and a Common Item, and asks before taking handed-out gear back", async () => {
		await setIntelPhase(true);
		const agent = await teamAgent();
		const app = await intelWindow();
		const pistol = await fromPack("weapons", PISTOL);
		drop(app.element.querySelector("[data-bundle-drop]"), pistol);
		await waitFor(() => currentBundle().items.length === 1, { message: "the dropped pistol" });
		await waitFor(() => app.element.querySelector("[data-action=addBundlePick]"), { message: "the add controls" });
		app.element.querySelector("[data-new-bundle-caliber]").value = "2";
		await click(app, "[data-action=addBundlePick]");
		await waitFor(() => currentBundle().items.length === 2, { message: "the pick to choose later" });
		expect(currentBundle().items[1]).toEqual({ ...currentBundle().items[1], kind: "pick", caliber: 2, uuid: "" });
		await waitFor(() => app.element.querySelector("[data-new-bundle-common]"), { message: "the Common Item's box" });
		app.element.querySelector("[data-new-bundle-common]").value = "Flare";
		await click(app, "[data-action=addBundleCommon]");
		await waitFor(() => currentBundle().items.length === 3, { message: "the Common Item" });
		// A pistol dropped on the pick with nothing chosen fills it.
		await waitFor(() => app.element.querySelector(`[data-bundle-entry="${currentBundle().items[1].id}"]`), { message: "the pick's row" });
		drop(app.element.querySelector(`[data-bundle-entry="${currentBundle().items[1].id}"]`), pistol);
		await waitFor(() => currentBundle().items[1].uuid === pistol.uuid, { message: "the pick filled" });
		expect(currentBundle().items).toHaveLength(3);
		await click(app, "[data-action=offer]");
		await waitFor(() => currentBundle().status === "offered", { message: "offered" });
		await castVote(agent, "accept");
		await waitFor(() => currentBundle().items.every((entry) => entry.issued), { message: "handed out" });
		// Changing an accepted bundle takes its gear back, so the GC is asked; the default answer leaves it.
		await waitFor(() => app.element.querySelector("[data-action=withdraw]"), { message: "the Change button" });
		await click(app, "[data-action=withdraw]");
		await pause(500);
		expect(currentBundle().status, "left alone on No").toBe("accepted");
		answerDialog(() => "yes");
		await click(app, "[data-action=withdraw]");
		await waitFor(() => currentBundle().status === "draft", { message: "back to a draft" });
		expect(agent.items.some((item) => item.system.pick?.source === "bundle"), "the gear taken back").toBe(false);
	});

	it("starts the phase from the window, and shows everyone the mission's facts with only the briefed objectives to players", async () => {
		await setIntelPhase(false);
		await changeMission((ledger) => {
			ledger.timeLimit = { scene: 2, ignored: false };
			ledger.gearRestrictions = [{ id: "g1", key: "onePickPlayer", ignored: false }];
			ledger.objectives = [
				{ id: "told", type: "infiltrate", grade: 2, scene: 1, label: "The customs house", briefed: true },
				{ id: "kept", type: "neutralize", grade: 3, scene: 2, label: "The harbor master" }
			];
		});
		await teamAgent();
		const app = await intelWindow();
		await click(app, "[data-action=startPhase]");
		await waitFor(() => inIntelPhase(), { message: "the phase started" });
		await waitFor(() => app.element.querySelector("[data-action=endPhase]"), { message: "the End button back" });
		const fact = (key) => app.element.querySelector(`[data-fact="${key}"] .spycraft-ops__fact-value`)?.textContent ?? "";
		expect(fact("time")).toContain("2");
		expect(fact("gear")).toBe(loc("spycraft.mission.gearRestrictions.onePickPlayer"));
		expect(Number(fact("threat")), "the Threat Level").toBeGreaterThan(0);
		// The GC sees both objectives, each with its tick.
		expect([...app.element.querySelectorAll("[data-objective]")].map((row) => row.dataset.objective)).toEqual(["told", "kept"]);
		const seen = () => asPlayer(async (id) => {
			await game.system.api.openIntelPhase();
			const open = () => foundry.applications.instances.get(id);
			for (let tries = 0; tries < 50 && !open()?.element?.querySelector("[data-fact]"); tries++) await new Promise((resolve) => setTimeout(resolve, 100));
			// Give a redraw in flight time to land.
			await new Promise((resolve) => setTimeout(resolve, 300));
			return {
				objectives: [...open().element.querySelectorAll("[data-objective]")].map((row) => row.dataset.objective),
				ticks: open().element.querySelectorAll("[data-briefed]").length,
				gc: Boolean(open().element.querySelector("[data-action=endPhase]"))
			};
		}, `${game.system.id}-intel-phase`);
		expect(await seen(), "the player sees what was briefed").toEqual({ objectives: ["told"], ticks: 0, gc: false });
		// Ticking the other tells the team of it.
		change(app.element.querySelector("[data-briefed=kept]"), true);
		await waitFor(() => currentMission().objectives.find((entry) => entry.id === "kept")?.briefed === true, { message: "the objective briefed" });
		await waitFor(async () => (await seen()).objectives.length === 2, { message: "the player sees both" });
		await asPlayer((id) => foundry.applications.instances.get(id)?.close({ animate: false }), `${game.system.id}-intel-phase`);
	});

	it("scrolls when its parts outgrow the window, down to the GC's controls", async () => {
		await setIntelPhase(true);
		await teamAgent();
		const app = await intelWindow();
		app.setPosition({ height: 360 });
		const content = app.element.querySelector(".window-content");
		await waitFor(() => content.scrollHeight > content.clientHeight + 50, { message: "more to see than the window holds" });
		const gc = app.element.querySelector("[data-application-part=gc]");
		const below = () => gc.getBoundingClientRect().bottom - content.getBoundingClientRect().bottom;
		expect(below() > 0, "the GC's controls start out of view").toBe(true);
		// The real wheel, turned over each part in view, moves the page. Foundry's welcome tour would take it first.
		game.tours?.active?.exit?.();
		for (const element of document.querySelectorAll(".tour-overlay, .tour, .tour-fadeout")) element.remove();
		const stuck = [];
		for (const part of app.element.querySelectorAll("[data-application-part]")) {
			const box = part.getBoundingClientRect();
			const view = content.getBoundingClientRect();
			const y = Math.max(box.top, view.top) + 10;
			if (!box.width || !box.height || y > view.bottom - 10) continue;
			content.scrollTop = 0;
			await pause(50);
			const x = box.left + box.width / 2;
			const under = document.elementFromPoint(x, y);
			await globalThis.smokeWheel(x, y, 200);
			await pause(250);
			if (content.scrollTop === 0) stuck.push(`${part.dataset.applicationPart} (under the mouse: ${under?.tagName}#${under?.id}.${[...under?.classList ?? []].join(".")})`);
		}
		expect(stuck, "parts the wheel doesn't scroll over").toEqual([]);
		content.scrollTop = content.scrollHeight;
		await waitFor(() => below() <= 1, { message: "the GC's controls scrolled into view" });
		// Every part keeps its own height rather than being squashed to fit.
		for (const part of app.element.querySelectorAll("[data-application-part]")) {
			expect(part.scrollHeight <= part.clientHeight + 1, `the ${part.dataset.applicationPart} part whole`).toBe(true);
		}
		app.setPosition({ height: 860 });
	});

	it("runs a planning countdown everyone sees, and stops it (p425)", async () => {
		await setIntelPhase(true);
		await teamAgent();
		const app = await intelWindow();
		expect(app.element.querySelector("[data-countdown]"), "no countdown yet").toBe(null);
		app.element.querySelector("[data-timer-minutes]").value = "5";
		await click(app, "[data-action=startTimer]");
		await waitFor(() => currentBoard().timer?.minutes === 5, { message: "the countdown on the board" });
		const digits = await waitFor(() => app.element.querySelector("[data-countdown]"), { message: "the countdown in the head" });
		expect(digits.textContent).toMatch(/^0[45]:\d\d$/);
		const theirs = await asPlayer(async (id) => {
			await game.system.api.openIntelPhase();
			const open = () => foundry.applications.instances.get(id);
			for (let tries = 0; tries < 50 && !open()?.element?.querySelector("[data-countdown]"); tries++) await new Promise((resolve) => setTimeout(resolve, 100));
			const text = open().element.querySelector("[data-countdown]")?.textContent ?? "";
			await open().close({ animate: false });
			return text;
		}, `${game.system.id}-intel-phase`);
		expect(theirs, "the player's countdown").toMatch(/^0[45]:\d\d$/);
		await waitFor(() => app.element.querySelector("[data-action=stopTimer]"), { message: "the Stop button" });
		await click(app, "[data-action=stopTimer]");
		await waitFor(() => !currentBoard().timer, { message: "the countdown stopped" });
		await waitFor(() => !app.element.querySelector("[data-countdown]"), { message: "the countdown gone" });
		// Ending the phase stops one that's running.
		await click(app, "[data-action=startTimer]");
		await waitFor(() => currentBoard().timer, { message: "running again" });
		answerDialog(() => "yes");
		expect(await endIntelPhase()).toBe(true);
		await waitFor(() => !currentBoard().timer, { message: "stopped with the phase" });
	});

	it("shows each agent's steps in the book's order, and lets their owner fill in the Reserve on the card (p219–221)", async () => {
		await setIntelPhase(true);
		const agent = await premadeAgent();
		await givePlayer(agent);
		const app = await intelWindow();
		const card = () => app.element.querySelector(`[data-actor-id="${agent.id}"]`);
		await waitFor(() => card()?.querySelector("[data-step]"), { message: "the steps" });
		expect([...card().querySelectorAll("[data-step]")].map((step) => step.dataset.step)).toEqual(["bundle", "picks", "commons", "load", "reserve", "ready"]);
		// No bundle is offered, the picks are all to spend, and the GC, who owns the agent, has buttons.
		expect(card().querySelector("[data-step=bundle]").dataset.state).toBe("skip");
		expect(card().querySelector("[data-step=picks]").dataset.state).toBe("todo");
		expect(card().querySelector("[data-step=picks]").tagName).toBe("BUTTON");
		// The Items step opens the card's Reserve and Common Items.
		await click(app, `[data-actor-id="${agent.id}"] [data-step=commons]`);
		expect(card().querySelector("[data-gear-editor]").open, "the editor open").toBe(true);
		const limit = agent.system.loadout.reserve.limit;
		change(card().querySelector("[data-gear-field='system.gear.reserve.items']"), 1);
		await waitFor(() => agent.system.gear.reserve.items === 1, { message: "the Reserve item saved" });
		// It stays open through the redraw, and the step reads the Reserve.
		await waitFor(() => card()?.querySelector("[data-gear-field='system.gear.reserve.items']")?.value === "1", { message: "the card redrawn" });
		expect(card().querySelector("[data-gear-editor]").open, "still open").toBe(true);
		expect(card().querySelector("[data-step=reserve]").dataset.state).toBe(limit >= 1 ? "todo" : "warn");
		const select = card().querySelector("[data-gear-field='system.gear.teamPick']");
		change(select, [...select.options].find((option) => option.value).value);
		await waitFor(() => agent.system.gear.teamPick !== "", { message: "the team pick's category saved" });
		// A player who doesn't own an agent sees its steps, with nothing to press.
		const stranger = await makePlayer();
		const other = await makeActor("agent");
		await other.update({ [`ownership.${stranger.id}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER, [`ownership.${PLAYER_ID}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER });
		const theirs = await asPlayer(async ({ id, actor }) => {
			await game.system.api.openIntelPhase();
			const open = () => foundry.applications.instances.get(id);
			for (let tries = 0; tries < 50 && !open()?.element?.querySelector(`[data-actor-id="${actor}"] [data-step]`); tries++) await new Promise((resolve) => setTimeout(resolve, 100));
			const card = open().element.querySelector(`[data-actor-id="${actor}"]`);
			const found = { tag: card?.querySelector("[data-step=picks]")?.tagName ?? "", editor: Boolean(card?.querySelector("[data-gear-editor]")) };
			await open().close({ animate: false });
			return found;
		}, { id: `${game.system.id}-intel-phase`, actor: other.id });
		expect(theirs, "another's card, as a player sees it").toEqual({ tag: "SPAN", editor: false });
	});

	it("leaves a pick's details for later in the Intel Phase, and finalizes it for half the delivery time (p222)", async () => {
		await setIntelPhase(true);
		const agent = await teamAgent();
		const pistol = await fromPack("weapons", PISTOL);
		const [item] = await agent.createEmbeddedDocuments("Item", [ownedCopy(pistol, { source: "mission" })]);
		const app = await intelWindow();
		const row = () => app.element.querySelector(`[data-actor-id="${agent.id}"] [data-item-id="${item.id}"]`);
		await waitFor(() => row()?.querySelector("[data-action=delayGear]"), { message: "the Details later control" });
		row().querySelector("[data-action=delayGear]").click();
		await waitFor(() => item.system.pick.delayed === true, { message: "its details delayed" });
		expect(item.system.carried, "not carried into the field").toBe(false);
		await waitFor(() => row()?.querySelector("[data-delayed]") && row().querySelector("[data-action=finalizeGear]"), { message: "the chip and the Finalize control" });
		// Once the phase is over it can't be declared, but what was is still finalized.
		await setIntelPhase(false);
		await waitFor(() => row() && !row().querySelector("[data-action=delayGear]"), { message: "no declaring after the phase" });
		const { delayGearDetails } = await import("../../module/actions/gear.js");
		const [late] = await agent.createEmbeddedDocuments("Item", [ownedCopy(pistol, { source: "mission" })]);
		expect(await delayGearDetails(late, true), "declared too late").toBe(false);
		const count = game.messages.size;
		answerDialog((_dialog, element) => {
			element.querySelector("select[name=choice]").value = "city";
		});
		row().querySelector("[data-action=finalizeGear]").click();
		const card = await waitFor(() => messagesSince(count).find((message) => message.content.includes(item.name)), { message: "the delivery card" });
		expect(card.rolls).toHaveLength(1);
		await waitFor(() => item.system.pick.delayed === false && item.system.carried === true, { message: "finalized, and carried" });
		// Half of 3d20 minutes, rounded up.
		const minutes = Math.ceil(card.rolls[0].total / 2);
		expect(card.content).toContain(loc("spycraft.request.minutes", { count: minutes }));
	});

	it("asks the GC before raising the Caliber in what the ledger plans as the last scene (p400)", async () => {
		const { closeGameControl, openGameControl, setting, setSetting } = await import("./helpers.js");
		await setSetting("missionCaliber", 2);
		await setIntelPhase(true);
		await changeMission((ledger) => {
			ledger.scenes = 1;
			ledger.fieldSince = null;
		});
		// The phase ends: the mission's only planned scene begins.
		await setIntelPhase(false);
		expect(currentMission().fieldSince, "the first scene in the field noted").toBe(setting("sceneCount") ?? 1);
		const panel = await openGameControl("mission");
		await click(panel, "[data-action=raiseCaliber]");
		await pause(500);
		expect(setting("missionCaliber"), "left alone on No").toBe(2);
		answerDialog(() => "yes");
		await click(panel, "[data-action=raiseCaliber]");
		await waitFor(() => setting("missionCaliber") === 3, { message: "raised on Yes" });
		// With scenes still to come, it isn't asked.
		await changeMission((ledger) => { ledger.scenes = 4; });
		await click(panel, "[data-action=raiseCaliber]");
		await waitFor(() => setting("missionCaliber") === 4, { message: "raised with no question" });
		await closeGameControl(panel);
	});

	it("Sum Up opens an extra Intel Phase: a new session, and only the analyst exchanging gear they chose (p73)", async () => {
		const { startSumUp } = await import("../../module/actions/sum-up.js");
		const { setting } = await import("./helpers.js");
		await setIntelPhase(false);
		const analyst = await premadeAgent();
		await givePlayer(analyst);
		const other = await premadeAgent();
		await other.update({ [`ownership.${PLAYER_ID}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
		// The analyst chose one piece of gear in the mission's own Intel Phase.
		const catalog = await gearPickerCatalog();
		const fits = (actor) => {
			const state = missionPickState(actor);
			return catalog.filter((row) => row.type !== "kit" && state.stateOf(row).fits);
		};
		await setIntelPhase(true);
		const [first] = fits(analyst);
		expect(first, "something the analyst may pick").toBeTruthy();
		await chooseMissionGear(analyst, first, { source: "mission", itemId: "", pressed: false });
		const held = () => analyst.items.filter((item) => item.system.pick?.source === "mission");
		await waitFor(() => held().length === 1, { message: "the analyst's pick" });
		await setIntelPhase(false);
		const session = setting("session");
		expect(await startSumUp({ actor: analyst.uuid }), "the extra Intel Phase opens").toBe(true);
		expect(inIntelPhase()).toBe(true);
		expect(currentMission().sumUp).toEqual({ by: analyst.id, held: 1 });
		await waitFor(() => setting("session") !== session, { message: "a new session" });
		// It can't be opened over a phase already under way.
		expect(await startSumUp({ actor: analyst.uuid })).toBe(false);
		// Nothing new: with their gear still held nothing fits, for the analyst or anyone.
		expect(fits(analyst), "nothing new for the analyst").toHaveLength(0);
		expect(fits(other), "nothing for anyone else").toHaveLength(0);
		// Put back, it may be replaced, by one piece and no more.
		await chooseMissionGear(analyst, first, { source: "mission", itemId: held()[0].id, pressed: true });
		await waitFor(() => held().length === 0, { message: "the gear put back" });
		const [swap] = fits(analyst).filter((row) => row.name !== first.name);
		expect(swap, "a replacement fits").toBeTruthy();
		expect(fits(other), "still nothing for anyone else").toHaveLength(0);
		await chooseMissionGear(analyst, swap, { source: "mission", itemId: "", pressed: false });
		await waitFor(() => held().length === 1 && held()[0].name === swap.name, { message: "the replacement" });
		expect(fits(analyst), "one exchanged for one").toHaveLength(0);
		// The window says whose phase it is.
		const app = await intelWindow();
		await waitFor(() => app.element.querySelector("[data-sum-up]")?.textContent.includes(analyst.name), { message: "the Sum Up line" });
		// Ending the phase ends the Sum Up.
		answerDialog(() => "yes");
		expect(await endIntelPhase()).toBe(true);
		expect(currentMission().sumUp).toBe(null);
	});

	it("Sum Up is a city ability: its rule and description say so (F-318, p30, p73)", async () => {
		const analyst = await makeActor("agent", { prototypeToken: { actorLink: true } });
		const [cls] = await giveItems(analyst, "classes", "Field Analyst");
		if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
		await analyst.update({ "system.advancement": Array.from({ length: 10 }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
		const rule = await waitFor(() => analyst.system.rules?.find((entry) => entry.kind === "action" && entry.sumUp), { message: "Sum Up" });
		expect(rule.when).toEqual({ terrain: "urban" });
		expect(cls.system.abilities.find((ability) => ability.name === "Sum Up").description).toContain("city");
	});

	it("Sum Up gives back the Intel Phase's abilities used this mission, and takes its hour (F-317, F-156, p73)", async () => {
		const { startSumUp } = await import("../../module/actions/sum-up.js");
		const { spendRuleUses, usesLeftFor } = await import("../../module/actions/feat-rules.js");
		await setIntelPhase(false);
		const analyst = await makeActor("agent", { prototypeToken: { actorLink: true } });
		const [inventor] = await giveItems(analyst, "classes", "Inventor");
		if (inventor.system.prerequisites) await inventor.update({ "system.prerequisites": "" });
		await analyst.update({ "system.advancement": Array.from({ length: 4 }, (_, index) => ({ class: inventor.id, vitality: index ? 6 : 0, attribute: "" })) });
		const fieldTest = await waitFor(() => analyst.system.rules?.find((rule) => rule.kind === "action" && rule.fieldTest), { message: "Field Test" });
		await spendRuleUses(analyst, [fieldTest]);
		await waitFor(() => usesLeftFor(analyst)(fieldTest) === 0, { message: "Field Test used this mission" });
		const clock = game.time.worldTime;
		expect(await startSumUp({ actor: analyst.uuid }), "the extra Intel Phase opens").toBe(true);
		await waitFor(() => usesLeftFor(analyst)(fieldTest) === 1, { message: "Field Test works again" });
		// Its hour moves the game clock on (F-156).
		await waitFor(() => game.time.worldTime === clock + 3600, { message: "the clock an hour on" });
		answerDialog(() => "yes");
		expect(await endIntelPhase()).toBe(true);
	});

	it("Long-Term Gear: a Freelance agent keeps and brings their gear, sells it freely, makes no Gear checks and carries their cash (p224)", async () => {
		const { setSetting } = await import("./helpers.js");
		const { gearCheck } = await import("../../module/actions/gear.js");
		const { recordCash } = await import("../../module/actions/cash.js");
		const { completeSale } = await import("../../module/actions/wealth.js");
		await setSetting("longTermGear", true);
		await setIntelPhase(true);
		const agent = await teamAgent();
		await agent.update({ "system.allegiance": "freelance", "system.netWorth": 200000 });
		const company = await teamAgent();
		await company.update({ "system.allegiance": "faction" });
		const pistol = await fromPack("weapons", PISTOL);
		const [gun, spare] = await agent.createEmbeddedDocuments("Item", [ownedCopy(pistol, { source: "mission" }), ownedCopy(pistol, { source: "mission" })]);
		const [theirs] = await company.createEmbeddedDocuments("Item", [ownedCopy(pistol, { source: "mission" })]);
		await waitFor(() => agent.system.loadout.longTerm, { message: "the variant on the Freelance agent" });
		expect(company.system.loadout.longTerm, "not on the Faction agent").toBe(null);
		// Gear checks aren't used.
		expect(await gearCheck(agent), "no Gear check").toBe(null);
		await recordCash(agent, 500, "Smoke takings");
		const onHand = agent.system.cashOnHand;
		// The mission ends: the Freelance agent's gear is theirs, left behind; the Faction agent's goes back.
		answerDialog(() => "yes");
		await endMission();
		await waitFor(() => gun.system.pick.source === "kept" && spare.system.pick.source === "kept", { message: "the gear kept" });
		expect(gun.system.carried, "left behind").toBe(false);
		expect(company.items.has(theirs.id), "the Faction agent's gear returned").toBe(false);
		// A new mission: what was on hand is carried over, on top of the new Spending Cash.
		fillNext({});
		await newMission();
		await waitFor(() => agent.system.cashOnHand === (agent.system.wealth.cash ?? 0) + onHand, { message: `cash carried (${agent.system.cashOnHand})` });
		// Kept gear is brought from the agent's card, as one of their picks.
		const app = await intelWindow();
		const row = (item) => app.element.querySelector(`[data-actor-id="${agent.id}"] [data-item-id="${item.id}"]`);
		await waitFor(() => row(gun)?.querySelector("[data-action=bringGear]"), { message: "the kept gear on the card" });
		expect(app.element.querySelector(`[data-actor-id="${company.id}"] [data-long-term]`), "no kept gear for the Faction agent").toBe(null);
		expect(agent.system.loadout.picks.total.spent, "kept gear is no pick").toBe(0);
		row(gun).querySelector("[data-action=bringGear]").click();
		await waitFor(() => gun.system.pick.source === "mission" && gun.system.carried, { message: "the gun brought" });
		expect(agent.system.loadout.picks.total.spent).toBe(1);
		// Put back in the picker, it's left behind again, not handed in.
		const entry = (await gearPickerCatalog()).find((candidate) => candidate.name === pistol.name);
		await chooseMissionGear(agent, entry, { source: "mission", itemId: gun.id, pressed: true });
		await waitFor(() => gun.system.pick.source === "kept", { message: "left behind again" });
		expect(agent.items.has(gun.id), "still theirs").toBe(true);
		// Sold, it costs no Net Worth.
		const lines = await completeSale(agent, { kind: "missionGear", item: spare.id, name: spare.name, value: 800 });
		expect(agent.items.has(spare.id), "sold").toBe(false);
		expect(agent.system.gear.sold, "nothing charged at the mission's end").toHaveLength(0);
		expect(lines.join(" ")).toContain(loc("spycraft.longTerm.soldFreely", { name: agent.name }));
	});

	it("a player's vote for an agent they don't own is refused", async () => {
		await setIntelPhase(true);
		const theirs = await makeActor("agent");
		const someoneElse = await makeActor("agent");
		await givePlayer(theirs);
		await addBundleEntry("common", { name: "Chalk" });
		await offerBundle();
		const answer = await asPlayer(async (id) => {
			const { castVote } = await import(`/systems/${game.system.id}/module/actions/intel-phase.js`);
			return castVote(game.actors.get(id), "refuse");
		}, someoneElse.id);
		expect(answer?.warning).toBe("spycraft.intelPhase.notYours");
		expect(currentBundle().votes[someoneElse.id]).toBe(undefined);
	});

	it("a bundle offered once the Intel Phase is over can still be voted on", async () => {
		await setIntelPhase(false);
		const agent = await makeActor("agent");
		await givePlayer(agent);
		await addBundleEntry("common", { name: "Chalk" });
		await offerBundle();
		const answer = await asPlayer(async (id) => {
			const { castVote } = await import(`/systems/${game.system.id}/module/actions/intel-phase.js`);
			return castVote(game.actors.get(id), "accept");
		}, agent.id);
		expect(answer?.warning).toBe(undefined);
		await waitFor(() => currentBundle().votes[agent.id] === "accept", { message: "the player's vote on the GC's ledger" });
		await withdrawBundle();
	});

	it("a request naming something every object has, not a handler, is refused", async () => {
		const agent = await makeActor("agent");
		await givePlayer(agent);
		const answer = await asPlayer((id) => game.users.activeGM.query(`${game.system.id}.intelPhase`, { action: "constructor", actor: id }), agent.id);
		expect(answer).toEqual({ warning: "spycraft.intelPhase.refused" });
	});

	it("a second team pick, taken by a player at the same moment as the first, goes back (p221)", async () => {
		await setIntelPhase(true);
		const first = await makeActor("agent");
		const second = await makeActor("agent");
		await givePlayer(first);
		await givePlayer(second);
		const pistol = await fromPack("weapons", PISTOL);
		// Each client checks the pool by its own view, so both items are made: the GC's client settles it.
		const made = await asPlayer(async ({ ids, uuid }) => {
			const { ownedCopy } = await import(`/systems/${game.system.id}/module/actions/pick-items.js`);
			const data = ownedCopy(await fromUuid(uuid), { source: "team", category: "" });
			const items = await Promise.all(ids.map((id) => game.actors.get(id).createEmbeddedDocuments("Item", [data])));
			return items.flat().length;
		}, { ids: [first.id, second.id], uuid: pistol.uuid });
		expect(made).toBe(2);
		const teamItems = () => [first, second].flatMap((actor) => actor.items.filter((item) => item.system.pick?.source === "team"));
		await waitFor(() => teamItems().length === 1, { message: "one team pick left" });
	});

	it("an agent's change that shows on no card leaves the board as drawn, and one that does redraws it", async () => {
		await setIntelPhase(true);
		const agent = await makeActor("agent");
		await givePlayer(agent);
		const app = await intelWindow();
		const board = () => app.element.querySelector("[data-application-part='board']");
		await waitFor(() => board()?.querySelector(`[data-actor-id="${agent.id}"]`), { message: "the agent's card" });
		const drawn = board();
		await agent.setFlag("world", "smokeNote", 1);
		await pause(400);
		expect(board(), "the same board after a flag").toBe(drawn);
		await agent.update({ name: `${agent.name} II` });
		await waitFor(() => board() !== drawn && board().textContent.includes(agent.name), { message: "the board redrawn with the new name" });
	});

	it("an agent made or deleted joins or leaves the open window's cards", async () => {
		await setIntelPhase(true);
		const app = await intelWindow();
		const agent = await makeActor("agent");
		await givePlayer(agent);
		await waitFor(() => app.element.querySelector(`[data-actor-id="${agent.id}"]`), { message: "the new agent's card" });
		await agent.delete();
		await waitFor(() => !app.element.querySelector(`[data-actor-id="${agent.id}"]`), { message: "the card gone" });
	});

	it("a player picks mission gear in the picker, and the GC's board shows it; Ready reaches the GC, who ends the phase", async () => {
		await setIntelPhase(true);
		const agent = await premadeAgent();
		await givePlayer(agent);
		const picked = await asPlayer(async (id) => {
			const actor = game.actors.get(id);
			const host = await import(`/systems/${game.system.id}/module/apps/intel-phase/mission-gear-host.js`);
			const picker = await host.openMissionPicker(actor);
			const entries = await picker.host.catalog();
			const state = host.missionPickState(actor);
			// A kit asks which category pays for it; anything else that fits will do.
			const entry = entries.find((row) => row.type !== "kit" && state.stateOf(row).fits);
			if (!entry) return null;
			await host.chooseMissionGear(actor, entry, { source: "mission", itemId: "", pressed: false });
			const shown = picker.element?.isConnected ?? false;
			await picker.close({ animate: false });
			return { name: entry.name, shown };
		}, agent.id);
		expect(picked, "gear that fits a mission pick").toBeTruthy();
		expect(picked.shown, "the picker drawn on the player's page").toBe(true);
		await waitFor(() => agent.items.some((item) => item.name === picked.name && item.system.pick.source === "mission"), { message: "the pick on the agent" });
		const app = await intelWindow();
		await waitFor(() => app.element.querySelector(`[data-actor-id="${agent.id}"]`)?.textContent.includes(picked.name), {
			message: "the pick on the GC's board"
		});

		await asPlayer(async (id) => {
			const { setReady } = await import(`/systems/${game.system.id}/module/actions/intel-phase.js`);
			await setReady(game.actors.get(id), true);
		}, agent.id);
		await waitFor(() => currentBoard().ready[agent.id] === true, { message: "the Ready tick on the board" });
		// Other agents players own in the world aren't ready, so the GC is asked first.
		answerDialog(() => "yes");
		expect(await endIntelPhase()).toBe(true);
		expect(inIntelPhase()).toBe(false);
		// Once it's over, a player's pick is refused.
		const refused = await waitFor(() => asPlayer(async (id) => {
			const actor = game.actors.get(id);
			const host = await import(`/systems/${game.system.id}/module/apps/intel-phase/mission-gear-host.js`);
			const { gearPickerCatalog } = await import(`/systems/${game.system.id}/module/apps/GearPicker.js`);
			const entry = (await gearPickerCatalog()).find((row) => row.type === "weapon");
			return host.missionPickState(actor).fitFor(entry, "mission");
		}, agent.id).then((fit) => fit.reason === "phaseOver" && fit), { message: "the phase over on the player's page" });
		expect(refused).toEqual({ fits: false, reason: "phaseOver" });
	});
});
