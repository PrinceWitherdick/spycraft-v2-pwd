/**
 * M116: results that linger, and checks that read each other. A critical success keeps its Awareness or Resist result
 * without rolling (p148, p151, p161); a Resist error hands the roller a threat (p151); Tracking loses the trail after
 * three failures, or two against covered tracks (p169–170); a spotter points a hidden character out (p163); an escape
 * hidden from watchers earns its surprise half action (p116); one Concentration check at a time (p100, p103); the
 * cooperative Size limit and the Accomplishment check's limits (Table 2.9, p148, p442); Innuendo's sender is Hands-On
 * (p160); Canvass Area and Detect Search say what they learn (p138–139); an erred stash fails at 0 (p162); and Therapy
 * clears a recorded conditioning episode (p145).
 */
import { rollQuickCheck, rollSkillCheck } from "../../module/actions/check.js";
import { addStatus, statusFocus } from "../../module/actions/conditions.js";
import { applyChange } from "../../module/actions/conflict/changes.js";
import { setIntelPhase } from "../../module/actions/mission.js";
import { currentMission } from "../../module/actions/campaign.js";
import { stashedItems } from "../../module/actions/stash.js";
import { cardState, commitCheckChange } from "../../module/chat/check-card.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { canvassStatements } from "../../module/rules/check-dcs.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, stage, waitFor } from "./harness.js";
import {
	advanceClock, applyResult, cardWith, change, clickCard, everyDie, fillNext, linked, loc, newMessage, releaseTargets, rollGcCheck, setDc,
	tokenOf, tokensDrawn, viewScene, withDice
} from "./helpers.js";

/** The latest state of a card. */
const now = (message) => cardState(game.messages.get(message.id));

/** Target one token alone. */
const target = (actor) => tokenOf(actor).setTarget(true, { releaseOthers: true });

/** Tracking checks against the targeted quarry, each failing. */
async function track(tracker, face, values = {}) {
	fillNext(values);
	return withDice([[face, 20]], () => rollSkillCheck(tracker, "survival", { check: "tracking" }));
}

describe("m116 results that linger", () => {
	it("an Awareness critical success keeps its result for the next minute, without a roll (p148)", async () => {
		const agent = await makeActor("agent");
		const quick = (face) => withDice([[face, 20]], () => rollQuickCheck(agent, { skill: "notice", check: "awareness", attribute: "wis" }));
		const first = await quick(20);
		expect(await commitCheckChange(first, { type: "threat", dice: 1 }), "the critical success").toBe(true);
		const result = cardOutcome(now(first)).result;
		stage("the kept check");
		const kept = await quick(2);
		expect(cardState(kept).kept?.result, "kept").toBe(result);
		expect(cardState(kept).natural, "no die").toBe(null);
		expect(cardOutcome(cardState(kept)).result).toBe(result);
		stage("a minute on");
		await advanceClock(61);
		const later = await quick(2);
		expect(Boolean(cardState(later).kept), "rolled again").toBe(false);
		expect(cardState(later).natural).toBe(2);
	});

	it("a kept Resist result counts for every Resist check (p151, p161)", async () => {
		const agent = await makeActor("agent");
		const first = await withDice([[20, 20]], () => rollQuickCheck(agent, { skill: "resolve", check: "resistImpress", attribute: "wis" }));
		await commitCheckChange(first, { type: "threat", dice: 1 });
		const other = await withDice([[3, 20]], () => rollQuickCheck(agent, { skill: "senseMotive", check: "resistManipulate", attribute: "wis" }));
		expect(cardState(other).kept?.result).toBe(cardOutcome(now(first)).result);
	});

	it("a Resist error counts as a threat for the roller (p151)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { attributes: { cha: { base: 16 } } } });
		const npc = await makeActor("npc", { name: "Smoke Mark", ...linked });
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: npc, x: 3, y: 2 }]);
		await tokensDrawn(agent, npc);
		target(npc);
		const card = await rollGcCheck(agent, "impress", "influence", { natural: 18, more: [{ choice: "quick" }] });
		const count = game.messages.size;
		await withDice([[1, 20]], async () => {
			await clickCard(card, "[data-card-extra=oppose]");
			await newMessage(count, (message) => cardState(message)?.check === "resistImpress", "the Resist Impress check");
		});
		await waitFor(() => now(card)?.grantedThreat, { message: "the granted threat" });
		const outcome = cardOutcome(now(card));
		expect(outcome.success, "the Influence succeeds").toBe(true);
		expect(outcome.canActivateThreat, "a threat to activate").toBe(true);
	});

	it("three Tracking failures in a row lose the quarry for good (p169)", async () => {
		const tracker = await makeActor("agent", linked);
		const quarry = await makeActor("agent", { name: "Smoke Quarry", ...linked });
		await viewScene([{ actor: tracker, x: 2, y: 2 }, { actor: quarry, x: 5, y: 2 }]);
		await tokensDrawn(tracker, quarry);
		target(quarry);
		for (let index = 0; index < 3; index++) {
			stage(`failure ${index + 1}`);
			const card = await track(tracker, 5, { dc: "99" });
			expect(cardOutcome(cardState(card)).success, `failure ${index + 1}`).toBe(false);
		}
		const count = game.messages.size;
		expect(await track(tracker, 5, { dc: "99" }), "the trail lost").toBeFalsy();
		expect(game.messages.size).toBe(count);
	});

	it("covered tracks oppose Tracking with the Cover Up's result, and two failures lose them (p131, p169)", async () => {
		const tracker = await makeActor("agent", linked);
		const quarry = await makeActor("agent", { name: "Smoke Quarry", ...linked });
		await viewScene([{ actor: tracker, x: 2, y: 2 }, { actor: quarry, x: 5, y: 2 }]);
		await tokensDrawn(tracker, quarry);
		stage("covering tracks");
		releaseTargets();
		fillNext({});
		fillNext({ choice: "tracks" });
		const cover = await withDice([[18, 20]], () => rollSkillCheck(quarry, "falsify", { check: "coverUp" }));
		expect(cardState(cover).coveringTracks).toBe(true);
		const result = cardOutcome(cardState(cover)).result;
		target(quarry);
		const first = await track(tracker, 2);
		expect(cardState(first).dc, "the Cover Up's result as the DC").toBe(result);
		expect(cardState(first).trailCover?.result).toBe(result);
		await track(tracker, 2);
		expect(await track(tracker, 2), "lost after two opposed failures").toBeFalsy();
	});

	it("a spotter points a hidden character out to their side (p163)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { attributes: { dex: { base: 16 } } } });
		const spotter = await makeActor("npc", { name: "Smoke Spotter", ...linked, system: { category: "special" } });
		const other = await makeActor("npc", { name: "Smoke Other", ...linked, system: { category: "special" } });
		await viewScene([{ actor: agent, x: 2, y: 2 }, { actor: spotter, x: 5, y: 2 }, { actor: other, x: 5, y: 4 }]);
		await tokensDrawn(agent, spotter, other);
		target(spotter);
		tokenOf(other).setTarget(true, { releaseOthers: false });
		const card = await rollGcCheck(agent, "blend", "stealth", { natural: 12, more: [{}] });
		const observers = cardState(card).apply.observers.map((entry) => entry.uuid);
		expect(observers.length, "two observers").toBe(2);
		stage("the observers");
		const count = game.messages.size;
		// The spotter sees through it; the other misses.
		const faces = observers.map((uuid) => [uuid === spotter.uuid ? 20 : 2, 20]);
		await withDice(faces, async () => {
			await clickCard(card, "[data-card-extra=rollObservers]");
			await waitFor(() => game.messages.contents.slice(count).filter((message) => cardState(message)?.detection?.message === card.id).length === 2,
				{ message: "both observers' checks" });
		});
		await applyResult(card);
		await waitFor(() => (statusFocus(agent, "hidden", "from") ?? []).includes(other.uuid), { message: "hidden from the other" });
		stage("pointing out");
		await clickCard(card, `[data-card-extra="pointOut-${spotter.id}"]`);
		await waitFor(() => !agent.statuses.has("hidden"), { message: "hidden lost against the told" });
	});

	it("an escape hidden from watchers earns its critical success's surprise half action (p116)", async () => {
		const agent = await makeActor("agent", linked);
		await viewScene([{ actor: agent, x: 2, y: 2 }]);
		await tokensDrawn(agent);
		await addStatus(agent, "bound");
		const card = await rollGcCheck(agent, "athletics", "escape", { natural: 20, more: [{ choice: "handcuffs" }] });
		await setDc(card, 5);
		stage("hiding the attempt");
		const count = game.messages.size;
		await withDice([[15, 20]], async () => {
			await clickCard(card, "[data-card-extra=hideEscape]");
			await newMessage(count, (message) => cardState(message)?.escapeWatch?.message === card.id, "the Conceal Action check");
		});
		expect(await commitCheckChange(game.messages.get(card.id), { type: "threat", dice: 1 }), "the critical success").toBe(true);
		await clickCard(card, "[data-card-extra=escapeSurprise]");
		await waitFor(() => agent.getFlag(SYSTEM_ID, "ambush")?.actions === 1, { message: "the surprise round" });
	});

	it("one Concentration check at a time, and multi-tasking needs a full-round check (p100, p103)", async () => {
		const agent = await makeActor("agent");
		await addStatus(agent, "concentrating", { flags: { concentration: { message: "", hits: [] } } });
		fillNext({ dc: "10", multitasking: true });
		expect(await withDice(everyDie(10), () => rollSkillCheck(agent, "investigation", { check: "research" })), "refused while multi-tasking").toBeFalsy();
		stage("giving the first up");
		fillNext({ dc: "10" });
		answerDialog(() => "yes");
		const card = await withDice(everyDie(10), () => rollSkillCheck(agent, "investigation", { check: "research" }));
		expect(cardState(card)?.check).toBe("research");
		stage("a short check multi-tasked");
		const other = await makeActor("agent");
		fillNext({ multitasking: true });
		// The confirm's default is no: the other check isn't a full round.
		expect(await withDice(everyDie(10), () => rollSkillCheck(other, "sleightOfHand", { check: "concealAction" })), "called off").toBeFalsy();
	});

	it("the Group Check window keeps helpers off a Tiny item, and refuses an Accomplishment check (Table 2.9, p442)", async () => {
		const leader = await makeActor("agent", { name: "Smoke Leader" });
		const helper = await makeActor("agent", { name: "Smoke Helper" });
		const open = async (mode, check) => {
			const app = await game.system.api.openGroupCheck();
			await waitFor(() => app.rendered, { message: "the Group Check window" });
			const form = app.element;
			change(form.querySelector("[name=mode]"), mode);
			form.querySelector("[name=check]").value = check;
			for (const actor of [leader, helper]) form.querySelector(`[name="agents.${actor.id}.include"]`).checked = true;
			const lead = form.querySelector(`[name=lead][value="${leader.id}"]`);
			if (lead) lead.checked = true;
			return app;
		};
		const count = game.messages.size;
		let app = await open("cooperative", "athletics|smash|str");
		fillNext({ choice: "T" });
		// The window warns as it refuses, and posts nothing after (module/apps/GroupCheckApp.js).
		const tooSmall = loc("spycraft.group.itemSize.tooSmall", { size: loc("spycraft.sizes.T") });
		const shown = [];
		const warn = ui.notifications.warn;
		ui.notifications.warn = (message, ...rest) => {
			shown.push(String(message));
			return warn.call(ui.notifications, message, ...rest);
		};
		try {
			app.element.querySelector("button[type=submit]").click();
			await waitFor(() => shown.includes(tooSmall), { message: `the warning "${tooSmall}"` });
		} finally {
			ui.notifications.warn = warn;
		}
		expect(game.messages.size, "no card for a Tiny item").toBe(count);
		await app.close();
		stage("a Medium item");
		app = await open("cooperative", "athletics|smash|str");
		fillNext({ choice: "M" });
		app.element.querySelector("button[type=submit]").click();
		const group = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.group, "the group card");
		expect(group.flags[SYSTEM_ID].group.itemSize).toBe("M");
		stage("Accomplishment");
		const before = game.messages.size;
		app = await open("team", "profession|accomplishment|cha");
		app.element.querySelector("button[type=submit]").click();
		await waitFor(() => app.rendered, { message: "the window still open" });
		expect(game.messages.size, "no group card").toBe(before);
		await app.close();
	});

	it("an Accomplishment check's critical success costs 2 dice, and its tier goes on the ledger (p148)", async () => {
		await setIntelPhase(false);
		const agent = await makeActor("agent", { name: "Smoke Accomplished" });
		const card = await rollGcCheck(agent, "profession", "accomplishment", { values: { dc: "5" }, natural: 15, more: [{}] });
		expect(cardState(card).threatCost).toBe(2);
		await waitFor(() => currentMission().agents[agent.id]?.accomplishment === "success", { message: "the ledger's success" });
	});

	it("an Innuendo sender's message is Hands-On: one hand costs −4 (p160)", async () => {
		const agent = await makeActor("agent");
		fillNext({ dc: "15", oneHand: true });
		const plain = await withDice(everyDie(10), () => rollSkillCheck(agent, "senseMotive", { check: "innuendo" }));
		fillNext({ dc: "15", oneHand: true });
		const sent = await withDice(everyDie(10), () => rollSkillCheck(agent, "senseMotive", { check: "innuendo", extraTags: ["HDO"] }));
		expect(cardState(sent).bonus - cardState(plain).bonus).toBe(-4);
		expect(cardState(sent).extraTags).toEqual(["HDO"]);
	});

	it("Canvass Area's Apply whispers how many statements it gained (p138)", async () => {
		const agent = await makeActor("agent");
		const card = await rollGcCheck(agent, "investigation", "canvassArea", { values: { dc: "10" }, natural: 20, more: [{ place: "Smoke Town" }] });
		const state = cardState(card);
		const tier = cardOutcome(state).threat ? "threat" : "success";
		const { count } = canvassStatements(tier, { result: cardOutcome(state).result, dc: state.dc });
		const before = game.messages.size;
		await applyResult(card);
		await cardWith(loc("spycraft.findings.canvass", { name: agent.name, count }), before);
	});

	it("Detect Search reads the latest search of a character (p139)", async () => {
		const guard = await makeActor("agent", { name: "Smoke Guard", ...linked });
		const searched = await makeActor("agent", { name: "Smoke Searched", ...linked });
		const sleuth = await makeActor("agent", { name: "Smoke Sleuth", ...linked });
		await viewScene([{ actor: guard, x: 2, y: 2 }, { actor: searched, x: 3, y: 2 }, { actor: sleuth, x: 4, y: 2 }]);
		await tokensDrawn(guard, searched, sleuth);
		target(searched);
		const frisk = await rollGcCheck(guard, "search", "perception", { values: { dc: "5" } });
		expect(Number.isFinite(cardState(frisk).rolledAt), "the frisk's time").toBe(true);
		const card = await rollGcCheck(sleuth, "investigation", "detectSearch", { natural: 19, more: [{}] });
		await setDc(card, 1);
		const before = game.messages.size;
		await applyResult(card);
		await cardWith(loc("spycraft.detectSearch.searched", { name: sleuth.name, target: searched.name }), before);
	});

	it("an erred Stash Item stashes at a result of 0 (p162)", async () => {
		releaseTargets();
		const agent = await makeActor("agent");
		const [pistol] = await giveItems(agent, "weapons", ["Glock 17, 9mm P"]);
		const guard = await makeActor("npc", { system: { category: "special" } });
		await viewScene([{ actor: agent, x: 4, y: 4 }, { actor: guard, x: 6, y: 4 }]);
		await tokensDrawn(agent, guard);
		fillNext({});
		answerDialog(() => undefined);
		const stash = await withDice([[1, 20]], () => rollSkillCheck(agent, "sleightOfHand", { check: "stashItemPerson" }));
		answerDialog((_dialog, element) => {
			element.querySelector("[name=choice]").value = pistol.id;
		});
		await clickCard(stash, "[data-card-extra=stashMark]");
		await waitFor(() => stashedItems(agent).find((entry) => entry.id === pistol.id)?.result === 0, { message: "stashed at 0" });
	});

	it("a conflict's brainwashing is recorded, and Therapy clears it (p145)", async () => {
		const therapist = await makeActor("agent", { name: "Smoke Therapist", ...linked });
		const patient = await makeActor("agent", { name: "Smoke Patient", ...linked });
		expect(await applyChange({ kind: "conditioning", actor: patient.uuid, conditioning: "brainwashing", source: "Smoke Conflict" })).toBe(true);
		expect(patient.getFlag(SYSTEM_ID, "conditioning")?.length, "the episode recorded").toBe(1);
		await viewScene([{ actor: therapist, x: 2, y: 2 }, { actor: patient, x: 3, y: 2 }]);
		await tokensDrawn(therapist, patient);
		target(patient);
		// The recorded episode is the first subject offered.
		const card = await rollGcCheck(therapist, "medicine", "therapy", { natural: 15, more: [{}] });
		expect(cardState(card).apply.subject.episode, "the episode treated").toBeTruthy();
		expect(cardState(card).dc).toBe(40);
		await setDc(card, 1);
		await applyResult(card);
		await waitFor(() => (patient.getFlag(SYSTEM_ID, "conditioning") ?? []).length === 0, { message: "the episode cleared" });
	});
});
