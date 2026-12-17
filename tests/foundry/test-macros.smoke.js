/**
 * The GC's test macros (tests/macros/, module/test-macros.js): each script run as its macro would
 * run it, and what it makes checked.
 */
import { currentIntelFiles } from "../../module/actions/briefing.js";
import { currentMission } from "../../module/actions/campaign.js";
import { currentBoard } from "../../module/actions/intel-phase.js";
import { weaponKind } from "../../module/rules/animation-preset.js";
import { EFFECT_KINDS, EFFECT_ROWS } from "../../module/rules/effect-catalogue.js";
import { fileOf, receiptTally } from "../../module/rules/intel-files.js";
import { describe, expect, it, waitFor } from "./harness.js";

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

/** Run a test macro's script, as a script macro runs its command, with `scope` in reach as Macro#execute gives it. */
async function runMacro(file, scope = {}) {
	const response = await fetch(foundry.utils.getRoute(`systems/${game.system.id}/tests/macros/${file}`));
	expect(response.ok, `the ${file} script`).toBe(true);
	await new AsyncFunction("scope", await response.text())(scope);
}

describe("test-macros", () => {
	it("builds a Level 5 agent for each base class, each with gear", async () => {
		await runMacro("level-5-agents.js", { replaceMission: true });
		const folder = game.folders.find((entry) => entry.type === "Actor" && entry.name === "Level 5 test agents");
		// McGunz, who carries a weapon of every animated kind, is checked on his own below.
		const agents = folder.contents.filter((actor) => actor.type === "agent" && !actor.getFlag(game.system.id, "testArsenal"));
		const mcgunz = folder.contents.find((actor) => actor.getFlag(game.system.id, "testArsenal"));
		expect(mcgunz?.name, "the animation test agent").toBe("McGunz");
		const kinds = new Set(mcgunz.items.filter((item) => item.type === "weapon").map((item) => weaponKind(item.system)));
		// A round's look (a tracer's, M159) goes with any gun, so no weapon is of its kind.
		for (const kind of EFFECT_KINDS.filter((entry) => !["unarmed", "shotgunShot"].includes(entry) && !EFFECT_ROWS[entry].round)) expect(kinds.has(kind), `McGunz's ${kind}`).toBe(true);
		expect(mcgunz.items.some((item) => item.type === "weapon" && /\(shot\)/.test(item.name)), "McGunz's shotgun firing shot").toBe(true);
		// His gadget weapons have a working Attack Mechanism behind them, so they fire (F-084).
		for (const type of ["laser", "electric"]) {
			const weapon = mcgunz.items.getName(`Attack Mechanism (${type})`);
			if (!weapon) continue;
			const mechanism = mcgunz.items.get(weapon.getFlag(game.system.id, "gadget")?.mechanism);
			expect(mechanism?.type, `the ${type} weapon's Mechanism`).toBe("mechanism");
			expect(mechanism.system.choice).toBe(type);
			expect(mechanism.system.condition).toBe("intact");
		}
		const bases = (await game.packs.get(`${game.system.id}.classes`).getDocuments()).filter((cls) => cls.system.tier === "base");
		expect(agents.length, "an agent per base class").toBe(bases.length);
		// Ready to hand to a tester: no class ability choice, named feat, origin focus or mission pick left for the
		// sheet to warn of (F-018).
		const FIXED = ["abilityPicksOpen", "classFeatMissing", "originFeatMissing", "originFocusLimit", "picksOver"];
		for (const actor of agents) {
			const keys = actor.system.warnings.map((warning) => warning.key.split(".").at(-1));
			expect(keys.filter((key) => FIXED.includes(key)), `${actor.name}'s warnings`).toEqual([]);
		}
		// Mission picks, Possessions and the Lifestyle's vehicle (p217–221).
		for (const actor of agents) {
			const from = (source) => actor.items.filter((item) => item.system.pick?.source === source).length;
			// The test mission's gear restriction takes one pick, so an agent whose random Charisma leaves 1 has none.
			if (actor.system.loadout.picks.total.allowed > 1) expect(from("mission") > 0, `${actor.name}'s mission gear`).toBe(true);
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

		// An example of each other actor sheet, tied to the agents.
		const of = (type) => folder.contents.filter((actor) => actor.type === type);
		const [agency, cell] = ["Transnational Intelligence Service", "Isolated Cell"].map((name) => of("organization").find((actor) => actor.name === name));
		expect(agency, "the Agency").toBeTruthy();
		expect(cell, "the cell").toBeTruthy();
		expect(cell.system.parentId, "the cell's parent").toBe(agency.id);
		expect(agents.every((actor) => actor.system.organization.id === agency.id), "every agent in the Agency").toBe(true);
		expect(agents.filter((actor) => actor.system.organization.leader).length, "one leader").toBe(1);
		expect(agents.some((actor) => actor.system.organization.goalDice.length), "a member with goal dice").toBe(true);
		const npcs = of("npc");
		expect(npcs.length, "the NPCs").toBe(5);
		expect(npcs.filter((actor) => actor.system.organization.id === cell.id).length, "NPCs in the cell").toBe(3);
		const vehicles = of("vehicle");
		expect(vehicles.length, "the vehicles").toBe(4);
		expect(vehicles.filter((actor) => actor.system.driver).length, "vehicles with drivers").toBe(3);
		for (const actor of [agency, cell, ...npcs, ...vehicles]) {
			await actor.sheet.render({ force: true });
			await waitFor(() => actor.sheet.rendered, { message: `${actor.name}'s sheet` });
			await actor.sheet.close();
		}

		// The test mission, in its Intel Phase, with the example NPCs and a draft bundle.
		const ledger = currentMission();
		expect(ledger.name, "the test mission").toBe("Operation Glass Harbor");
		expect(ledger.intelPhase, "in its Intel Phase").toBe(true);
		expect(ledger.location?.name, "its place on the globe").toBe("Lisbon");
		expect(ledger.objectives.length, "its objectives").toBe(4);
		expect(ledger.objectives.filter((objective) => objective.briefed).length, "objectives told to the team").toBe(3);
		expect(ledger.npcs.map((npc) => npc.name).sort(), "its NPCs").toEqual(["Bodyguard", "Crime Lord", "Hitman"]);
		expect(ledger.bundle.status, "a draft bundle").toBe("draft");
		expect(ledger.bundle.items.some((entry) => entry.kind === "pick" && entry.uuid), "gear in the bundle").toBe(true);
		expect(ledger.bundle.items.some((entry) => entry.kind === "pick" && !entry.uuid), "a pick to choose later").toBe(true);
		expect(ledger.bundle.items.filter((entry) => entry.kind === "common").length, "Common Items in the bundle").toBe(2);

		// A briefing in each look: two sent to test players only, with receipts back; one shown by hand; one not shown.
		const briefings = () => game.journal.filter((entry) => entry.getFlag(game.system.id, "testAgent")).flatMap((entry) => entry.pages.contents);
		const pages = briefings();
		expect(pages.map((page) => page.system.style).sort(), "a briefing in each look").toEqual(["cipher", "dossier", "terminal", "typewriter"]);
		const testPlayers = new Set(game.users.filter((user) => user.getFlag(game.system.id, "testPlayer")).map((user) => user.id));
		const sent = (list) => currentBoard().transmissions.filter((record) => list.some((page) => page.uuid === record.page));
		const transmissions = sent(pages);
		expect(transmissions.length, "the transmissions").toBe(2);
		expect(transmissions.every((record) => record.to.length && record.to.every((id) => testPlayers.has(id))), "sent to test players only").toBe(true);
		// Sent quietly, so the GC's screen doesn't play them as the macro runs.
		expect(transmissions.every((record) => record.quiet), "sent quietly").toBe(true);
		await new Promise((resolve) => setTimeout(resolve, 500));
		expect(Boolean(foundry.applications.instances.get(`${game.system.id}-briefing`)?.rendered), "no briefing playing").toBe(false);
		const files = currentIntelFiles();
		const page = (style) => pages.find((entry) => entry.system.style === style);
		const [sending] = fileOf(files, page("terminal").uuid).sent;
		expect(receiptTally(sending), "the terminal's receipts").toEqual({ audience: 4, opened: 2, finished: 1 });
		expect(fileOf(files, page("typewriter").uuid).shownBy, "the memo shown by hand").toBe("hand");
		expect(fileOf(files, page("dossier").uuid).shown, "the dossier not shown").toBe(false);
		expect(page("dossier").parent.folder, "the dossier unfiled").toBeFalsy();
		expect(page("terminal").parent.folder?.name, "the others filed").toBe("Level 5 test briefings");

		// A second run replaces everything rather than adding to it. One class is enough to show that.
		const [first] = bases;
		await runMacro("level-5-agents.js", { classes: [first.name], replaceMission: true });
		expect(agents.some((actor) => game.actors.has(actor.id)), "the first run's agents gone").toBe(false);
		const flagged = game.actors.filter((actor) => actor.getFlag(game.system.id, "testAgent"));
		expect(flagged.filter((actor) => actor.type === "agent").length, "the second run's one agent, and McGunz").toBe(2);
		expect(flagged.length, "one set of test actors").toBe(1 + 1 + 2 + 5 + 4);
		expect(pages.some((entry) => game.journal.has(entry.parent.id)), "the first run's briefings gone").toBe(false);
		expect(briefings().length, "one set of briefings").toBe(4);
		expect(sent(pages).length, "the first run's transmissions gone").toBe(0);
		expect(sent(briefings()).length, "the second run's transmissions").toBe(2);
		expect(currentMission().npcs.length, "the ledger's NPCs replaced, not added to").toBe(3);
	}, { timeout: 420_000 });
});
