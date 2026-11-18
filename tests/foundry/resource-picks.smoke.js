/**
 * The resource picks covert-gear.smoke.js leaves (module/actions/resource-picks.js, p283–285), from the gear sheet's
 * "In play" buttons: a body double, clone and corpse, a manhunt's detective, Hospitalization's stay and faster healing,
 * an Unmarked Weapon's stripped marks, a Phone Line Trace's computer, misses, last step and fresh start, Smuggling that
 * gets an item across (with the Reputation pick's extra Caliber), Reconnaissance's narrow photographs, and each pick's
 * sheet lines.
 */
import { passTimeFor } from "../../module/actions/rest.js";
import { hospitalStay } from "../../module/actions/resource-picks.js";
import { cardState } from "../../module/chat/check-card.js";
import { signed } from "../../module/i18n.js";
import { caliberNumeral } from "../../module/rules/wealth.js";
import { gearPlayContext } from "../../module/sheets/gear-play.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, giveItems, it, makeActor, renderSheet, stage, waitFor } from "./harness.js";
import { expectClean } from "./sheet-checks.js";
import {
	PISTOL, RIFLE, agentWithGear, applyResult, fillNext, linked, loc, makePlayer, newMessage, pause, releaseTargets, tokenOf, tokensDrawn,
	viewScene, withDice, SLOW
} from "./helpers.js";

/** Give an actor an item made from data. */
async function own(actor, data) {
	const [item] = await actor.createEmbeddedDocuments("Item", [data]);
	return item;
}

/** A resource pick. */
const resource = (name, system = {}) => ({ name, type: "gear", system: { category: "R", caliber: 1, ...system } });

/** The companions an item sent. */
const sentBy = (item) => game.actors.filter((actor) => actor.getFlag(SYSTEM_ID, "companion")?.resource === item.uuid);

/** The companion an item sent, once it's there. */
const sentFor = (item) => waitFor(() => sentBy(item)[0], { message: `what ${item.name} sends` });

/** The play buttons an item's sheet offers now. */
const plays = (item) => (gearPlayContext(item)?.buttons ?? []).map((button) => button.play);

/**
 * Give an actor compendium items, each found again by its name: the documents created needn't come back in the order
 * asked for.
 * @returns {Promise<Item[]>} In the order of `names`.
 */
async function giveNamed(actor, pack, names) {
	const created = await giveItems(actor, pack, names);
	return names.map((name) => {
		const item = created.find((entry) => entry.name === name);
		expect(item, `the ${name} given`).toBeTruthy();
		return item;
	});
}

/**
 * Press a play button on an item's sheet, once the sheet has settled: the same button found twice, 200 ms apart, so a
 * redraw still on its way (the last button's own, or the item's update) can't swap it for a new one under the click.
 */
async function clickPlay(item, play) {
	const sheet = item.sheet;
	await sheet.render({ force: true });
	let seen = null;
	const button = await waitFor(async () => {
		const found = sheet.element?.querySelector(`[data-play="${play}"]`) ?? null;
		if (found && found === seen && found.isConnected) return found;
		seen = found;
		await pause(200);
		return null;
	}, { message: `the ${play} button, settled` });
	button.click();
}

/**
 * Press a play button the item refuses, and wait for the warning that says why: the handler runs after the click, and
 * returns as it warns (module/actions/resource-picks.js).
 */
async function refusedPlay(item, play, key, data) {
	const text = loc(key, data);
	const shown = [];
	const original = ui.notifications.warn;
	ui.notifications.warn = (message, ...rest) => {
		shown.push(String(message));
		return original.call(ui.notifications, message, ...rest);
	};
	try {
		await clickPlay(item, play);
		await waitFor(() => shown.some((line) => line.includes(text)), { message: `the warning "${text}"` });
	} finally {
		ui.notifications.warn = original;
	}
}

/** Press a play button that rolls a check, with the dice fixed until its card is posted. */
function rollFromPlay(item, play, dice, isCard, what) {
	const count = game.messages.size;
	return withDice(dice, async () => {
		await clickPlay(item, play);
		return newMessage(count, isCard, what);
	});
}

/** A message's text as it reads, the HTML escapes undone. */
function textOf(message) {
	const holder = document.createElement("div");
	holder.innerHTML = message.content;
	return holder.textContent;
}

/** Wait for a card posted since `count` that reads a localized line. */
const reportWith = (count, key, data) => {
	const text = loc(key, data);
	return newMessage(count, (message) => textOf(message).includes(text), `a card saying "${text}"`);
};

/** Press a play button and wait for the card that reads a localized line. */
async function playFor(item, play, key, data) {
	const count = game.messages.size;
	await clickPlay(item, play);
	return reportWith(count, key, data);
}

describe("resource-picks", () => {
	it("a body double takes a target to copy, a clone has their attributes, and a corpse is only a body (p283)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", linked);
		const original = await makeActor("agent", { name: "Smoke Original", ...linked, system: { attributes: { str: { base: 16 }, int: { base: 14 } } } });
		await viewScene([agent, original]);
		await tokensDrawn(agent, original);
		const [double, clone, corpse] = await giveNamed(agent, "gear", ["Body double", "Body, clone", "Body, corpse"]);
		expect(gearPlayContext(double).lines).toContain(loc("spycraft.support.bodyHint"));
		stage("no target");
		await refusedPlay(double, "sendFor", "spycraft.support.bodyTarget");
		expect(sentBy(double), "no one to copy").toHaveLength(0);
		stage("the double");
		tokenOf(original).setTarget(true, { releaseOthers: true });
		let count = game.messages.size;
		await clickPlay(double, "sendFor");
		const lookalike = await sentFor(double);
		expect(lookalike.name).toBe(loc("spycraft.support.bodyNames.double", { name: original.name }));
		expect(lookalike.system.tier).toBe(2);
		await reportWith(count, "spycraft.support.bodyLines.double", { name: original.name });
		expect(plays(double), "sent for already").not.toContain("sendFor");
		stage("the clone");
		count = game.messages.size;
		await clickPlay(clone, "sendFor");
		const copy = await sentFor(clone);
		expect(copy.name).toBe(loc("spycraft.support.bodyNames.clone", { name: original.name }));
		expect(copy.system.attributes.str.base, "the original's Strength").toBe(16);
		expect(copy.system.attributes.int.base).toBe(14);
		await reportWith(count, "spycraft.support.bodyLines.clone", { name: original.name });
		stage("the corpse");
		expect(gearPlayContext(corpse).lines, "nothing to target for a corpse").not.toContain(loc("spycraft.support.bodyHint"));
		// Its card is all the handler does for a corpse.
		await playFor(corpse, "sendFor", "spycraft.support.corpse");
		expect(sentBy(corpse), "no NPC for a corpse").toHaveLength(0);
		releaseTargets();
	}, SLOW);

	it("a manhunt's detective comes at the resource's Caliber in Tier (p284)", async () => {
		const agent = await makeActor("agent");
		const manhunt = await own(agent, resource("Manhunt", { caliber: 3 }));
		const count = game.messages.size;
		await clickPlay(manhunt, "sendFor");
		const detective = await sentFor(manhunt);
		expect(detective.system.tier).toBe(3);
		await reportWith(count, "spycraft.support.detectiveLine", { tier: caliberNumeral(3) });
		expect(gearPlayContext(manhunt).lines).toContain(loc("spycraft.support.here", { names: detective.name }));
	}, SLOW);

	it("Hospitalization admits one of the team, who heals at double the rate there; admitting another moves the stay (p284)", async () => {
		// An agent with Career Level 3, and a player's agent on the team.
		const agent = await agentWithGear([]);
		const player = await makePlayer();
		const teammate = await makeActor("agent", { name: "Smoke Teammate", ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		const hospital = await own(agent, resource("Hospitalization, private", { caliber: 4 }));
		expect(gearPlayContext(hospital).lines).toContain(loc("spycraft.support.hospitalHint"));
		stage("admitted");
		fillNext({ choice: agent.id });
		await playFor(hospital, "admit", "spycraft.support.admitted", { name: agent.name });
		expect(hospitalStay(agent)).toEqual({ resource: hospital.uuid, variant: "private" });
		expect(plays(hospital)).toEqual(["admit", "discharge"]);
		stage("healing");
		const level = agent.system.careerLevel;
		expect(agent.system.vitality.max, "room to heal").toBeGreaterThan(4 * level + 1);
		await agent.update(agent.system.healthUpdate("vitality", 1));
		// 2 hours at double the rate: 4 hours' vitality.
		await passTimeFor(agent, { seconds: 7200, resting: true });
		expect(agent.system.vitality.value).toBe(1 + 4 * level);
		stage("moved");
		fillNext({ choice: teammate.id });
		await playFor(hospital, "admit", "spycraft.support.admitted", { name: teammate.name });
		expect(hospitalStay(agent), "the stay moved").toBe(null);
		expect(hospitalStay(teammate)?.resource).toBe(hospital.uuid);
		stage("discharged");
		await playFor(hospital, "discharge", "spycraft.support.discharged", { name: teammate.name });
		expect(hospitalStay(teammate)).toBe(null);
		expect(plays(hospital)).toEqual(["admit"]);
	}, SLOW);

	it("an Unmarked Weapon strips the marks from one weapon it covers, moving off the last one; one it doesn't cover isn't offered (p285)", async () => {
		const agent = await makeActor("agent");
		const [pistol, rifle, machete] = await giveNamed(agent, "weapons", [PISTOL, RIFLE, "Machete"]);
		const pick = await own(agent, resource("Unmarked weapon (melee, handgun, hurled)"));
		expect(gearPlayContext(pick).lines).toContain(loc("spycraft.support.unmarkedCovers.short"));
		stage("the pistol");
		// The rifle isn't one it covers, so the choice is the pistol or the machete.
		fillNext({ choice: pistol.uuid });
		await playFor(pick, "unmark", "spycraft.support.unmarked", { weapon: pistol.name, dice: 1 });
		expect(pistol.getFlag(SYSTEM_ID, "unmarked")).toBe(pick.uuid);
		expect(gearPlayContext(pick).lines).toContain(loc("spycraft.support.unmarkedLine", { weapon: pistol.name, dice: 1 }));
		stage("the machete");
		fillNext({ choice: machete.uuid });
		await playFor(pick, "unmark", "spycraft.support.unmarked", { weapon: machete.name, dice: 1 });
		expect(machete.getFlag(SYSTEM_ID, "unmarked")).toBe(pick.uuid);
		expect(pistol.getFlag(SYSTEM_ID, "unmarked"), "the pistol's marks back").toBeFalsy();
		expect(rifle.getFlag(SYSTEM_ID, "unmarked")).toBeFalsy();
		stage("none covered");
		const long = await own(agent, resource("Unmarked weapon (rifle, shotgun, SMG)", { caliber: 3 }));
		const count = game.messages.size;
		await clickPlay(long, "unmark");
		await waitFor(() => rifle.getFlag(SYSTEM_ID, "unmarked") === long.uuid, { message: "the only rifle stripped" });
		await reportWith(count, "spycraft.support.unmarked", { weapon: rifle.name, dice: 1 });
	}, SLOW);

	it("a Phone Line Trace needs a computer of its Caliber; a miss narrows nothing, the 7th success finds the phone, and it starts over (p284)", async () => {
		const agent = await makeActor("agent");
		const trace = await own(agent, resource("Phone line trace", { caliber: 4 }));
		stage("no computer");
		const before = game.messages.size;
		await refusedPlay(trace, "trace", "spycraft.support.traceComputer", { caliber: 4 });
		expect(game.messages.size, "no check without a computer").toBe(before);
		const weak = await own(agent, { name: "Computer, laptop", type: "gear", system: { category: "E", caliber: 1, powerRating: "3" } });
		await refusedPlay(trace, "trace", "spycraft.support.traceComputer", { caliber: 4 });
		expect(game.messages.size, "nor on Power Rating 3").toBe(before);
		await weak.update({ "system.powerRating": "4" });
		stage("a miss");
		const isTrace = (message) => cardState(message)?.apply?.kind === "phoneTrace";
		fillNext({ dc: 99 });
		const miss = await rollFromPlay(trace, "trace", [[10, 20]], isTrace, "the trace check");
		let count = game.messages.size;
		await applyResult(miss);
		await reportWith(count, "spycraft.support.traceMissed");
		expect(trace.getFlag(SYSTEM_ID, "phoneTrace") ?? 0).toBe(0);
		stage("the last step");
		await trace.setFlag(SYSTEM_ID, "phoneTrace", 6);
		fillNext({ dc: 5 });
		const hit = await rollFromPlay(trace, "trace", [[18, 20]], isTrace, "the 7th check");
		expect(cardState(hit).dc).toBe(5);
		expect(cardState(hit).natural, "the fixed d20").toBe(18);
		count = game.messages.size;
		await applyResult(hit);
		await reportWith(count, "spycraft.support.traceNarrowed", { area: loc("spycraft.support.traceAreas.phone"), count: 7 });
		expect(trace.getFlag(SYSTEM_ID, "phoneTrace")).toBe(7);
		expect(plays(trace), "nothing left to trace").toEqual(["resetTrace"]);
		stage("a new trace");
		await clickPlay(trace, "resetTrace");
		await waitFor(() => !trace.getFlag(SYSTEM_ID, "phoneTrace"), { message: "the trace started over" });
		expect(plays(trace)).toEqual(["trace"]);
	}, SLOW);

	it("Smuggling gets an item of its Caliber across, and bought with Reputation a Restricted item a Caliber higher (p285)", async () => {
		const agent = await makeActor("agent");
		const smuggling = await own(agent, resource("Smuggling", { caliber: 3 }));
		const crate = await own(agent, resource("Smoke crate", { category: "T", caliber: 3 }));
		const rifleCase = await own(agent, resource("Smoke rifle case", { category: "T", caliber: 5, streetValue: "R$2,500" }));
		expect(rifleCase.system.restricted).toBe(true);
		stage("within its Caliber");
		fillNext({ choice: crate.uuid });
		await playFor(smuggling, "smuggle", "spycraft.support.smuggles", { item: crate.name, counts: caliberNumeral(3), limit: caliberNumeral(3), restricted: "" });
		stage("bought with Reputation");
		const standing = await own(agent, resource("Smuggling", { caliber: 5, reputation: "15/$750,000" }));
		expect(gearPlayContext(standing).lines.join(" ")).toContain(loc("spycraft.support.smugglingStanding"));
		fillNext({ choice: rifleCase.uuid });
		await playFor(standing, "smuggle", "spycraft.support.smuggles", {
			item: rifleCase.name, counts: caliberNumeral(5), limit: caliberNumeral(5), restricted: loc("spycraft.support.restrictedNote")
		});
	}, SLOW);

	it("narrow Reconnaissance photographs make the Search/Perception check at −3 (p284)", async () => {
		const agent = await makeActor("agent");
		const photographs = await own(agent, resource("Reconnaissance, narrow", { caliber: 3 }));
		expect(gearPlayContext(photographs).lines).toContain(loc("spycraft.support.recon.narrow", { penalty: signed(-3) }));
		fillNext({});
		const look = await rollFromPlay(photographs, "photographs", [[10, 20]], (message) => cardState(message)?.skill === "search", "the Search card");
		expect(cardState(look).check).toBe("perception");
		expect(cardState(look).reason).toContain(loc("spycraft.support.reconReason", { item: photographs.name, penalty: signed(-3) }));
	}, SLOW);

	it("each pick's sheet shows its lines and buttons cleanly", async () => {
		const agent = await makeActor("agent");
		const picks = [
			resource("Body double", { caliber: 4 }), resource("Civilians, swarm", { caliber: 5 }), resource("Hospitalization, public", { caliber: 2 }),
			resource("Manhunt", { caliber: 2 }), resource("Medical assistance", { caliber: 3, powerRating: "3" }), resource("Cell phone dump", { caliber: 4 }),
			resource("Phone line trace", { caliber: 5 }), resource("Reconnaissance, keyhole", { caliber: 4 }), resource("Smuggling", { caliber: 2 }),
			resource("Translator", { caliber: 5 }), resource("Unmarked weapon (any other)", { caliber: 5 }), resource("Work group", { caliber: 3, powerRating: "2" }),
			resource("Animal, trained", { caliber: 2, powerRating: "2" })
		];
		for (const data of picks) {
			const item = await own(agent, data);
			expect(gearPlayContext(item)?.buttons?.length, `${item.name}'s buttons`).toBeGreaterThan(0);
			const sheet = await renderSheet(item);
			await waitFor(() => sheet.element?.querySelector(".spycraft-gear-play"), { message: `${item.name}'s play section` });
			expectClean(sheet.element, item.name);
			await sheet.close();
		}
	}, SLOW);
});
