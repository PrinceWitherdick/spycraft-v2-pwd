/**
 * M143: conflicts and organizations. A Raid holds the infiltration until the Predator escapes or is caught (p380); a
 * seduction favor won with a marked Strategy adds its time to the round (p390); a Profile's check is Canvass Area or
 * Perception (p387); an organization's public Image is known to all (p394); a Site helps only its own kind of
 * Request (p395–396); each side's share of a round shows on the board (p370–389); the Agency grows with game time
 * (p397); and an interrogation's torture flags exposure (p383, p438).
 *
 * Rounds are set straight to the step a test needs, so the dice never decide what's tested.
 */
import { conflictAction, getConflict, readRoll } from "../../module/actions/conflict.js";
import { requestCheck } from "../../module/actions/gear.js";
import { hasHiddenIntel } from "../../module/actions/intel.js";
import { changeMission } from "../../module/actions/mission.js";
import { offerGrowth } from "../../module/actions/organization.js";
import { addPickItem } from "../../module/actions/pick-items.js";
import { sideName } from "../../module/actions/conflict/run.js";
import { ConflictTracker } from "../../module/apps/ConflictTracker.js";
import { IntelApp } from "../../module/apps/IntelApp.js";
import { cardState } from "../../module/chat/check-card.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, it, makeActor, messagesSince, waitFor } from "./harness.js";
import { SLOW, clickCard, fillNext, flagOf, linked, loc, makePlayer, newMessage, setSetting, setting, warnedBy, withDice } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";

const TRACKER_ID = `${SYSTEM_ID}-conflicts`;
const INTEL_ID = `${SYSTEM_ID}-intel`;
const DAY = 86400;

/** A side of characters, by actor. */
const side = (...actors) => ({ actors: actors.map((actor) => actor.uuid) });

/** Start a conflict and return it, freshly read. */
async function start(type, a, b) {
	const answer = await game.system.api.startConflict({ type, name: `Smoke ${type}`, sides: { a, b } });
	expect(answer?.id, `${type} started`).toBeTruthy();
	return getConflict(answer.id);
}

/** Wait until the conflict matches. */
const until = (id, predicate, message) => waitFor(() => {
	const conflict = getConflict(id);
	return conflict && predicate(conflict) ? conflict : null;
}, { message });

/** Change a stored conflict, as a test's setup. */
async function force(id, changes) {
	const all = foundry.utils.deepClone(setting("conflicts"));
	all[id] = foundry.utils.mergeObject(all[id], changes, { inplace: false });
	await setSetting("conflicts", all);
	return getConflict(id);
}

/** Put a conflict at its Advantages step, the side having won with the Strategy. */
const wonWith = (id, winner, strategy, { count = 3, lead } = {}) => force(id, {
	step: "advantages", strategies: { a: winner === "a" ? strategy : "", b: winner === "b" ? strategy : "" },
	outcome: { winner, margin: 10, advantages: count, shift: 0, ruined: [] }, ...(lead == null ? {} : { lead })
});

/** Choose Advantages for the round's winner. */
async function choose(id, choices) {
	const answer = await conflictAction("advantages", { id, choices });
	expect(answer?.warning ?? null, "the Advantages applied").toBe(null);
	return getConflict(id);
}

/** The tracker, open on a conflict and rendered. */
async function tracker(id) {
	await ConflictTracker.show(id);
	return waitFor(() => {
		const app = foundry.applications.instances.get(TRACKER_ID);
		return app?.rendered && app.element?.isConnected && app.selected === id ? app : null;
	}, { message: "the Dramatic Conflicts window" });
}

/** An infiltrator agent with a cover identity, after a Break In won at Lead 3 with a high-profile approach. */
async function raided() {
	const mole = await makeActor("agent");
	const organization = await makeActor("organization", { name: "Smoke Outfit", system: { ratings: { goals: 1, history: 1, image: 1, sites: 1, tools: 1 } } });
	const conflict = await start("infiltration", side(mole), side(organization));
	await force(conflict.id, { setup: { approach: "high" }, sides: { a: { covers: [3] } } });
	await wonWith(conflict.id, "a", "breakIn", { lead: 3 });
	const after = await choose(conflict.id, { raid: 1 });
	return { mole, organization, conflict: after };
}

/** Each facet of an Image at one awareness level. */
const imageAt = (level) => ({ goals: level, methods: level, leaders: level, members: level, sites: level });

describe("m143-conflicts", () => {
	it("a Raid holds the infiltration until the GC says the Predator escaped: nobody wins, the cover kept (p380)", async () => {
		const { conflict } = await raided();
		expect(conflict.raid?.status, "the escape waits").toBe("pending");
		expect(conflict.status).toBe("active");
		const app = await tracker(conflict.id);
		await waitFor(() => app.element.querySelector("[data-action=raidEscaped]") && app.element.querySelector("[data-action=raidCaught]"), { message: "the Raid's buttons" });
		expect(app.element.querySelector("[data-action=nextRound]"), "no next round while it waits").toBe(null);
		expect(app.element.textContent).toContain(loc("spycraft.conflict.info.raid"));
		expectClean(app.element, "the Raid's escape");
		const answer = await conflictAction("nextRound", { id: conflict.id });
		expect(answer?.warning).toBe("spycraft.conflictScenes.raidFirst");
		const count = game.messages.size;
		app.element.querySelector("[data-action=raidEscaped]").click();
		const ended = await until(conflict.id, (entry) => entry.status === "ended", "the infiltration's end");
		expect(ended.winner).toBe("none");
		expect(ended.sides.a.covers.length, "the cover kept").toBe(1);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.conflictScenes.raidEnds.escaped")), "the escape's ending card");
	}, SLOW);

	it("a Raider caught getting out loses the infiltration to the Prey (p380; Q11)", async () => {
		const { conflict } = await raided();
		await conflictAction("settleRaid", { id: conflict.id, caught: true });
		const ended = await until(conflict.id, (entry) => entry.status === "ended", "the infiltration's end");
		expect(ended.winner).toBe("b");
		expect(ended.raid.status).toBe("over");
		expect(ended.raid.caught).toBe(true);
		const again = await conflictAction("settleRaid", { id: conflict.id, caught: false });
		expect(again?.warning).toBe("spycraft.conflict.notNow");
	}, SLOW);

	it("a favor won with a Strategy Table 6.17 marks adds the minutes it takes to the round (p390)", async () => {
		const [seducer, mark] = await Promise.all([makeActor("agent"), makeActor("npc")]);
		const conflict = await start("seduction", side(seducer), side(mark));
		await wonWith(conflict.id, "a", "hardSell", { lead: 3 });
		const owed = await choose(conflict.id, { favor: 1 });
		expect(owed.sides.a.favors[0].timed).toBe(true);
		// The next round under way at Hard Sell's minute, where the face-off offers the favor.
		await force(conflict.id, { step: "roll", round: 2, duration: 60 });
		const app = await tracker(conflict.id);
		const count = game.messages.size;
		fillNext({ minutes: 20 });
		await waitFor(() => app.element.querySelector("[data-action=demandFavor][data-side=a]"), { message: "the Call in a Favor button" }).then((button) => button.click());
		const called = await until(conflict.id, (entry) => !(entry.sides.a.favors ?? []).length, "the favor called in");
		expect(called.duration).toBe(60 + 20 * 60);
		expect(called.favorTime).toEqual({ round: 2, seconds: 1200 });
		await newMessage(count, (message) => message.content.includes(loc("spycraft.conflict.favorTitle")), "the favor's card");
	}, SLOW);

	it("a Profile's check is Canvass Area or Perception, the Predator's pick (p387)", async () => {
		const [hunter, quarry] = await Promise.all([makeActor("agent"), makeActor("agent")]);
		const conflict = await start("manhunt", side(hunter), side(quarry));
		await force(conflict.id, { step: "prompts", prompts: [{ id: "smokeProfile", kind: "profile", side: "a", dc: 15, status: "", flat: null }] });
		const app = await tracker(conflict.id);
		const buttons = await waitFor(() => {
			const found = app.element.querySelectorAll("[data-action=promptRoll][data-prompt=smokeProfile][data-check]");
			return found.length === 2 ? found : null;
		}, { message: "the Profile's two checks" });
		expect([...buttons].map((button) => button.textContent.trim())).toEqual([
			`${loc("spycraft.skills.investigation")} / ${loc("spycraft.checks.canvassArea")}`,
			`${loc("spycraft.skills.search")} / ${loc("spycraft.checks.perception")}`
		]);
		expectClean(app.element, "the Profile's checks");
		const count = game.messages.size;
		await withDice([[15, 20]], async () => {
			buttons[1].click();
			await waitFor(() => readRoll(getConflict(conflict.id), "a", getConflict(conflict.id).prompts[0]), { message: "the Profile's roll" });
		});
		const card = messagesSince(count).find((message) => cardState(message)?.conflict?.prompt === "smokeProfile");
		expect(cardState(card)?.skill).toBe("search");
		expect(cardState(card)?.check).toBe("perception");
	}, SLOW);

	it("an organization's On Record goals, Sites and leaders are public, never hidden facts (p394–395)", async () => {
		const agent = await makeActor("agent");
		const organization = await makeActor("organization", {
			name: "Smoke Public Outfit",
			system: {
				ratings: { goals: 1, history: 1, image: 1, sites: 1, tools: 1 },
				goals: [{ key: "anarchy", means: "" }],
				sites: [{ key: "armory", name: "Smoke depot" }],
				image: { ...imageAt("recorded"), members: "secretive" }
			}
		});
		const [boss, fixer] = await Promise.all([
			makeActor("npc", { name: "Smoke Boss", system: { category: "special", organization: { id: organization.id, leader: true } } }),
			makeActor("npc", { name: "Smoke Fixer", system: { category: "special", organization: { id: organization.id, leader: false } } })
		]);
		expect(hasHiddenIntel(organization, [agent.uuid], ["goal"]), "the goal is public").toBe(false);
		expect(hasHiddenIntel(organization, [agent.uuid], ["site"]), "the Site is public").toBe(false);
		expect(hasHiddenIntel(organization, [agent.uuid], ["rating"]), "the Ratings stay hidden").toBe(true);
		expect(hasHiddenIntel(organization, [agent.uuid], ["codeName"]), "the secret member's code name stays hidden").toBe(true);
		expect(hasHiddenIntel(organization, [agent.uuid], ["profile"]), "and their profile").toBe(true);
		await IntelApp.open();
		const app = await waitFor(() => {
			const found = foundry.applications.instances.get(INTEL_ID);
			return found?.rendered && found.element.querySelector(`[data-uuid="${organization.uuid}"]`) ? found : null;
		}, { message: "the organization in the Intel window" });
		const entry = app.element.querySelector(`[data-uuid="${organization.uuid}"]`);
		// The goal, the Site, and the leader's profile and code name, as a learned leader's would show (Q12).
		expect(entry.querySelectorAll(".spycraft-tag").length, "goal, Site, the leader's profile and code name").toBe(4);
		expect(entry.querySelector(`[data-fact="profile-${boss.id}"] .spycraft-tag`), "the leader's profile, public").toBeTruthy();
		expect(entry.querySelector(`[data-fact="codeName-${boss.id}"] .spycraft-tag`), "the leader's code name, public").toBeTruthy();
		expect(entry.querySelector(`[data-fact="profile-${fixer.id}"]`), "the secret member").toBe(null);
		expect(entry.textContent).toContain(loc("spycraft.intel.publicRecord"));
		expect(entry.textContent).toContain(boss.name);
		expect(entry.textContent).not.toContain(fixer.name);
		expect(entry.querySelector("[data-action=forget]"), "public record isn't forgotten").toBe(null);
		expectClean(app.element, "the Intel window's public record");
		await organization.update({ "system.image": imageAt("secretive") });
		expect(hasHiddenIntel(organization, [agent.uuid], ["goal"]), "a secretive goal").toBe(true);
		await app.close({ animate: false });
	}, SLOW);

	it("a Site helps only its own kind of Request, and the item must be one it serves (p395–396)", async () => {
		await setSetting("missionCaliber", 1);
		const organization = await makeActor("organization", {
			name: "Smoke Jailers", system: { ratings: { goals: 1, history: 1, image: 1, sites: 1, tools: 1 }, sites: [{ key: "prison", name: "Smoke cells" }] }
		});
		const agent = await makeActor("agent", {
			...linked, system: { actionDice: { value: 6 }, organization: { id: organization.id, leader: false }, gear: { reserve: { picks: { T: 1, W: 1 } } } }
		});
		// A firearm Request gets nothing from a prison.
		fillNext({ category: "W", caliber: 1, diceSpent: 1, location: "city", site: "0" });
		const warnings = await warnedBy(() => withDice([[20, 20], [10, 20], [10, 20], [10, 20]], () => requestCheck(agent)));
		expect(warnings).toContain(loc("spycraft.request.siteCategory", { category: loc("spycraft.gearCategories.W") }));
		const count = game.messages.size;
		fillNext({ category: "T", caliber: 1, diceSpent: 1, location: "city", site: "0" });
		await withDice([[20, 20], [10, 20], [10, 20], [10, 20]], () => requestCheck(agent));
		const card = await newMessage(count, (message) => flagOf(message, "pickItem")?.site === "prison", "the Request card with its Site");
		expect(card.content).toContain("Smoke cells");
		let offered = [];
		answerDialog((_dialog, element) => {
			offered = [...element.querySelectorAll("select[name=choice] option")].map((option) => option.textContent);
		});
		await addPickItem(card);
		expect(offered.length, "something to pick").toBeGreaterThan(0);
		for (const label of offered) expect(label.startsWith("Detention"), label).toBe(true);
		await waitFor(() => agent.items.some((item) => item.name.startsWith("Detention")), { message: "the detention pick added" });
	}, SLOW);

	it("the board says how much of the round each side must be there for (p377)", async () => {
		const [mole, outfit] = await Promise.all([makeActor("agent"), makeActor("organization", { name: "Smoke Watchers" })]);
		const conflict = await start("infiltration", side(mole), side(outfit));
		await force(conflict.id, { setup: { approach: "high" }, duration: 4 * 3600 });
		const app = await tracker(conflict.id);
		const names = { predator: sideName(getConflict(conflict.id), "a"), prey: sideName(getConflict(conflict.id), "b") };
		await waitFor(() => app.element.textContent.includes(loc("spycraft.conflict.info.involvement.whole", { name: names.predator })), { message: "the Predator's whole round" });
		expect(app.element.textContent).toContain(loc("spycraft.conflict.info.involvement.part", { name: names.prey, time: loc("spycraft.conflict.durations.hours", { count: 2 }) }));
		expectClean(app.element, "the involvement facts");
	}, SLOW);

	it("an organization with a player's agent asks the GC to raise a Rating every three months of game time (p397)", async () => {
		const player = await makePlayer();
		const organization = await makeActor("organization", { name: "Smoke Agency", system: { ratings: { goals: 2, history: 2, image: 2, sites: 2, tools: 2 } } });
		await makeActor("agent", { ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }, system: { organization: { id: organization.id, leader: false } } });
		await offerGrowth();
		await waitFor(() => Number.isFinite(organization.system.grownAt), { message: "the count started" });
		const count = game.messages.size;
		await offerGrowth();
		expect(messagesSince(count).some((message) => flagOf(message, "organizationGrowth")), "not due yet").toBe(false);
		await organization.update({ "system.grownAt": game.time.worldTime - 91 * DAY });
		await offerGrowth();
		const card = await newMessage(count, (message) => flagOf(message, "organizationGrowth")?.organization === organization.uuid, "the growth card");
		expect(organization.system.grownAt, "the count starts again").toBe(game.time.worldTime);
		fillNext({ choice: "tools" });
		await clickCard(card, "[data-organization-growth=raise]");
		await waitFor(() => organization.system.ratings.tools === 3, { message: "Tools raised" });
		await waitFor(() => flagOf(game.messages.get(card.id), "organizationGrowth")?.raised === "tools", { message: "the card done" });
	}, SLOW);

	it("torture in an interrogation flags the interrogator's brutal force for the GC (p383, p438)", async () => {
		const player = await makePlayer();
		const [cop, suspect] = await Promise.all([
			makeActor("agent", { name: "Smoke Cop", ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } }),
			makeActor("npc", { name: "Smoke Suspect" })
		]);
		await setSetting("exposureFlags", true);
		await changeMission((ledger) => { ledger.exposure = [...new Set([...(ledger.exposure ?? []), "honorCode"])]; });
		const interrogation = await start("interrogation", side(cop), side(suspect));
		const count = game.messages.size;
		await conflictAction("inflict", { id: interrogation.id, act: "torture", damage: 0, critical: true });
		await until(interrogation.id, (entry) => entry.setup.duress === "actTorture", "the duress set");
		const flag = await newMessage(count, (message) => flagOf(message, "exposureFlag")?.actor === cop.uuid, "the exposure flag");
		expect(flagOf(flag, "exposureFlag").group).toBe("honorCode");
		expect(flagOf(flag, "exposureFlag").key).toBe("brutality");
		// An act of violence on a Prey who isn't a bystander isn't an honor code infraction.
		const later = game.messages.size;
		await conflictAction("inflict", { id: interrogation.id, act: "violence", damage: 99 });
		await until(interrogation.id, (entry) => entry.setup.duress === "actViolence", "the violence's duress");
		expect(messagesSince(later).some((message) => flagOf(message, "exposureFlag")), "no flag for violence on a captive").toBe(false);
	}, SLOW);
});
