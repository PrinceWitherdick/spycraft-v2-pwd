/**
 * M127: the Intel Phase window. The GC drops gear in the mission ledger's bundle and offers it, the players vote, the
 * GC confirms and hands it out (p219, p431); every agent's mission gear shows on the team's board, picked from the
 * gear picker (p220–221); and the agents say when they're ready before the GC ends the phase.
 */
import { currentMission, inIntelPhase } from "../../module/actions/campaign.js";
import {
	addBundleEntry,
	addBundleItem,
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
import { answerDialog, describe, expect, fromPack, importFromPack, it, makeActor, waitFor } from "./harness.js";
import { PISTOL, change, drop, openWindow, redraw } from "./helpers.js";
import { asPlayer, givePlayer } from "./player.js";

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
		change(box, true);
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
		const app = await intelWindow();
		await redraw(app, () => app.render());
		expect(app.element.querySelector(".spycraft-intel-phase__votes")?.textContent ?? "").toContain(agent.name);
		await asPlayer(() => foundry.applications.instances.get(`${game.system.id}-intel-phase`)?.close({ animate: false }));

		await decideBundle("accepted");
		for (const entry of currentBundle().items) await updateBundleEntry(entry.id, { holder: agent.id });
		expect(await issueBundle()).toBe(2);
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
