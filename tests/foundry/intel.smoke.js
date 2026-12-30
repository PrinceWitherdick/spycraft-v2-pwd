/**
 * Intel: what sides learn in Dramatic Conflicts, the GC's picks of what an information Advantage
 * reveals, the log and the cards the knowers get, what a player reads, and what outlasts a
 * conflict (a hack's back door and silhouettes, cleared or kept by the next mission).
 */
import { conflictAction, getConflict, readRoll, rollForSide } from "../../module/actions/conflict.js";
import { manualNote, relocateIntel, revealIntel } from "../../module/actions/intel.js";
import { newMission } from "../../module/actions/gear.js";
import { IntelApp } from "../../module/apps/IntelApp.js";
import { hiddenFacts } from "../../module/rules/intel.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, messagesSince, waitFor } from "./harness.js";
import { click, loc, setting, SLOW } from "./helpers.js";
import { PLAYER_ID, asPlayer, givePlayer } from "./player.js";
import { expectClean } from "./sheet-checks.js";

const INTEL_ID = `${SYSTEM_ID}-intel`;

/**
 * An organization with two goals, a turning point and two Sites, one at its HQ's city. Its Image keeps every facet
 * secret, so nothing is public record (p394; M143) and everything must be found out.
 */
const makeOrganization = () => makeActor("organization", {
	system: {
		ratings: { goals: 2, history: 1, image: 1, sites: 2, tools: 1 },
		image: { goals: "secretive", methods: "secretive", leaders: "secretive", members: "secretive", sites: "secretive" },
		goals: [{ key: "anarchy", means: "Smoke shell companies" }, { key: "conquest", means: "" }],
		turningPoints: [{ key: "allies", check: "", details: "" }],
		sites: [{ key: "armory", name: "Smoke warehouse" }, { key: "harbor", name: "Smoke docks" }],
		headquarters: "Smoke tower"
	}
});

/** Wait until the conflict matches. */
const until = (id, predicate, message) => waitFor(() => {
	const conflict = getConflict(id);
	return conflict && predicate(conflict) ? conflict : null;
}, { message });

/** The Intel window, open and rendered. */
async function intelWindow() {
	await IntelApp.open();
	return waitFor(() => {
		const app = foundry.applications.instances.get(INTEL_ID);
		return app?.rendered && app.element?.isConnected ? app : null;
	}, { message: "the Intel window" });
}

/** Tick the named boxes in a chooseMany dialog. */
const tick = (...names) => (_dialog, element) => {
	for (const name of names) {
		const box = element.querySelector(`input[name="${name}"]`);
		expect(box, `the ${name} choice`).toBeTruthy();
		box.checked = true;
	}
};

describe("intel", () => {
	it("an infiltrator's Intelligence reveals the secrets the GC picks, and the player reads them", async () => {
		const agent = await makeActor("agent");
		await givePlayer(agent);
		const organization = await makeOrganization();
		const answer = await game.system.api.startConflict({
			type: "infiltration", name: "Smoke infiltration", sides: { a: { actors: [agent.uuid] }, b: { actors: [organization.uuid], bonus: -100 } }
		});
		const id = answer.id;
		// Data Run needs a cover identity at 4 (p485); the GC gives the infiltrator one.
		await conflictAction("patch", { id, path: "sides.a.covers", value: [4] });
		await conflictAction("pick", { id, side: "a", strategy: "dataRun" });
		await conflictAction("pick", { id, side: "b", strategy: "counterIntelligence" });
		await conflictAction("reveal", { id });
		await until(id, (conflict) => conflict.step === "roll", "the reveal");
		await rollForSide(getConflict(id), "a");
		await waitFor(() => readRoll(getConflict(id), "a"), { message: "the infiltrator's roll" });
		await conflictAction("flatRoll", { id, side: "b" });
		await conflictAction("resolve", { id });
		const resolved = await until(id, (conflict) => conflict.step === "advantages", "the round to resolve");
		expect(resolved.outcome.winner).toBe("a");
		await conflictAction("advantages", { id, choices: { intelligence: 1 } });
		const applied = await until(id, (conflict) => conflict.step !== "advantages", "the Advantages");
		const change = applied.changes.find((entry) => entry.kind === "intel");
		expect(change, "the reveal waiting for the GC").toBeTruthy();
		expect(change.kinds).toEqual(["goal", "history", "profile"]);
		expect(change.knowers).toContain(agent.uuid);

		// The GC picks the first goal; the infiltrator now knows it, and the player gets a card.
		const before = game.messages.size;
		answerDialog(tick("goal-0"));
		await conflictAction("settleChange", { id, change: change.id, apply: true });
		await waitFor(() => organization.system._source.goals[0].known?.includes(agent.uuid), { message: "the goal to be known" });
		expect(organization.system._source.goals[1].known ?? []).toEqual([]);
		expect(getConflict(id).changes.find((entry) => entry.id === change.id).status).toBe("applied");
		const [log] = setting("intel").log;
		expect(log?.lines?.[0]?.detail).toBe("Smoke shell companies");
		const card = await waitFor(() => messagesSince(before).find((message) => message.flags?.[SYSTEM_ID]?.intelCard), { message: "the intel card" });
		expect(card.whisper).toContain(PLAYER_ID);
		expect(card.content).toContain("Smoke shell companies");

		// The GC's window shows it and who knows it; the player's shows it too, but not the goal they don't know.
		const app = await intelWindow();
		await waitFor(() => app.element.textContent.includes("Smoke shell companies"), { message: "the goal in the GC's window" });
		expect(app.element.textContent).toContain(agent.name);
		expectClean(app.element, "the GC's Intel window");
		const seen = await asPlayer(async () => {
			await game.system.api.openIntel();
			const started = Date.now();
			let element = null;
			while (Date.now() - started < 5000) {
				element = foundry.applications.instances.get(`${game.system.id}-intel`)?.element;
				if (element?.textContent.includes("Smoke")) break;
				await new Promise((resolve) => setTimeout(resolve, 100));
			}
			const text = element?.textContent ?? "";
			await foundry.applications.instances.get(`${game.system.id}-intel`)?.close();
			return { text, forget: Boolean(element?.querySelector("[data-action=forget]")) };
		});
		expect(seen.text).toContain("Smoke shell companies");
		expect(seen.text).not.toContain(loc("spycraft.intel.facts.goal", { goal: loc("spycraft.organization.goals.conquest") }));
		expect(seen.forget, "only the GC forgets").toBe(false);
	}, SLOW);

	it("asks who knows a thing with the players' agents ticked, and not the tutorial's copies of them", async () => {
		const own = await makeActor("agent", { name: "Smoke Own" });
		const copy = await makeActor("agent", { name: "Smoke Practice" });
		// Marked once it's made: a copy brought in with the mark loses it.
		await copy.update({ [`flags.${SYSTEM_ID}.tutorial`]: { run: "smoke", part: "agent" } });
		for (const actor of [own, copy]) await givePlayer(actor);
		let ticked = null;
		answerDialog((_dialog, element) => {
			const boxes = [own, copy].map((actor) => element.querySelector(`input[name="${actor.id}"]`));
			ticked = boxes.map((box) => box?.checked);
			// With nobody ticked, nothing's written down.
			for (const box of element.querySelectorAll(".spycraft-choose-many input")) box.checked = false;
		});
		expect(await manualNote()).toBe(null);
		expect(ticked).toEqual([true, false]);
	}, SLOW);

	it("winning an infiltration reveals every Rating and goal at once", async () => {
		const agent = await makeActor("agent");
		const organization = await makeOrganization();
		const answer = await game.system.api.startConflict({
			type: "infiltration", name: "Smoke takeover", sides: { a: { actors: [agent.uuid] }, b: { actors: [organization.uuid] } }
		});
		await conflictAction("end", { id: answer.id, winner: "a" });
		const ended = await until(answer.id, (conflict) => conflict.status === "ended", "the ending");
		const change = ended.changes.find((entry) => entry.kind === "intel");
		expect(change?.all, "the win's reveal").toBe(true);
		await conflictAction("settleChange", { id: answer.id, change: change.id, apply: true });
		await waitFor(() => organization.system._source.known.ratings.tools.includes(agent.uuid), { message: "the Ratings to be known" });
		const left = hiddenFacts(organization.system._source, [], [agent.uuid], ["goal", "rating"]);
		expect(left).toEqual([]);
	}, SLOW);

	it("the GC writes down what agents learned, and the log keeps it", async () => {
		const agent = await makeActor("agent");
		await givePlayer(agent);
		const app = await intelWindow();
		expect(app.element.textContent).toContain(loc("spycraft.intel.noLog"));
		// The knowers dialog ticks the player's agents; then the note.
		answerDialog((_dialog, element) => {
			expect(element.querySelector(`input[name="${agent.id}"]`)?.checked, "the player's agent ticked").toBe(true);
		});
		answerDialog((_dialog, element) => {
			element.querySelector("textarea[name=text]").value = "Smoke: the courier changes trains at midnight.";
		});
		await click(app, "[data-action=addNote]");
		await waitFor(() => app.element.textContent.includes("the courier changes trains"), { message: "the note in the log" });
		expect(setting("intel").log.at(-1).knowers).toContain(agent.uuid);
		expectClean(app.element, "the Intel window with a note");
		// Removing it asks first (M217).
		answerDialog(() => "yes");
		await click(app, "[data-action=removeLog]");
		await waitFor(() => !setting("intel").log.length, { message: "the note to go" });
	}, SLOW);

	it("a hack's back door and silhouettes carry into the next hack, and a new mission clears the silhouettes", async () => {
		const hacker = await makeActor("agent");
		const sides = { a: { actors: [hacker.uuid] }, b: { actors: [], bonus: 0, label: "Smoke Sysop" } };
		const first = await game.system.api.startConflict({ type: "hacking", name: "Smoke hack", sides });
		await conflictAction("patch", { id: first.id, path: "setup.backDoor", value: 2 });
		await conflictAction("patch", { id: first.id, path: "setup.silhouettes", value: 1 });
		// Ended for nobody: a Prey's win would lock the hacker out of the system for the mission (p376).
		await conflictAction("end", { id: first.id, winner: "none" });
		const effects = await waitFor(() => (setting("intel").effects.length === 2 ? setting("intel").effects : null), { message: "the effects" });
		expect(effects.map((effect) => effect.kind).sort()).toEqual(["backDoor", "silhouette"]);

		const second = await game.system.api.startConflict({ type: "hacking", name: "Smoke hack again", sides });
		const again = getConflict(second.id);
		expect(again.setup.priorBackDoor).toBe(2);
		// A hack starts 1 above the back door (p371).
		expect(again.lead).toBe(3);
		expect(again.setup.silhouettes).toBe(1);
		const app = await intelWindow();
		expect(app.element.querySelectorAll(".spycraft-intel__effects li")).toHaveLength(2);
		expectClean(app.element, "the Intel window with effects");

		await newMission();
		await waitFor(() => setting("intel").effects.length === 1, { message: "the silhouette to clear" });
		expect(setting("intel").effects[0].kind).toBe("backDoor");
	}, SLOW);

	// F-052: with no computer item named, each character's system is their own, not their organization's (p371, p375).
	it("a back door opens only the system it was left in, not another of the same organization's (F-052)", async () => {
		const hacker = await makeActor("agent");
		const organization = await makeOrganization();
		const boss = await makeActor("npc", { name: "Smoke boss", system: { organization: { id: organization.id } } });
		const guard = await makeActor("npc", { name: "Smoke guard", system: { organization: { id: organization.id } } });
		const hack = (target) => game.system.api.startConflict({ type: "hacking", name: "Smoke hack", sides: { a: { actors: [hacker.uuid] }, b: { actors: [target.uuid] } } });
		const first = await hack(boss);
		expect(getConflict(first.id).sides.b.organization, "the Prey's organization").toBe(organization.uuid);
		await conflictAction("patch", { id: first.id, path: "setup.backDoor", value: 1 });
		await conflictAction("end", { id: first.id, winner: "none" });
		const door = await waitFor(() => setting("intel").effects.find((effect) => effect.kind === "backDoor"), { message: "the back door" });
		expect(door.system, "keyed by the boss's own system").toBe(boss.uuid);

		const other = await hack(guard);
		expect(getConflict(other.id).setup.priorBackDoor ?? null, "no back door in the guard's system").toBeNull();
		const again = await hack(boss);
		expect(getConflict(again.id).setup.priorBackDoor, "the boss's back door still opens theirs").toBe(1);
	}, SLOW);

	it("Relocate hides a found Site's place, which a Transfer can find again", async () => {
		const agent = await makeActor("agent");
		const organization = await makeOrganization();
		answerDialog(tick("site-0"));
		expect(await revealIntel(organization, [agent.uuid], { kinds: ["site"], pieces: 1, title: "Smoke Reconnaissance" })).toBe(true);
		expect(organization.system._source.sites[0].located).toContain(agent.uuid);
		answerDialog(tick("site-0"));
		expect(await relocateIntel(organization, [agent.uuid], 1, { title: "Smoke Relocate", owners: [] })).toBe(true);
		expect(organization.system._source.sites[0].known).toContain(agent.uuid);
		expect(organization.system._source.sites[0].located).not.toContain(agent.uuid);
		const facts = hiddenFacts(organization.system._source, [], [agent.uuid], ["location"]);
		expect(facts.map((fact) => fact.id)).toEqual(["location-0"]);
		// A Transfer finds where it went (p381).
		answerDialog(tick("location-0"));
		expect(await revealIntel(organization, [agent.uuid], { kinds: ["location"], pieces: 1, title: "Smoke Transfer" })).toBe(true);
		expect(organization.system._source.sites[0].located).toContain(agent.uuid);
	}, SLOW);
});
