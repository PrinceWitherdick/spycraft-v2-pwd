/**
 * B12 of the live test's fixes: identities, disguise and dealing with people (docs/plans/live-test-findings.md). Each
 * test names the finding it would have caught.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { rollQuickCheck, rollSkillCheck } from "../../module/actions/check.js";
import { setDisposition } from "../../module/actions/disposition.js";
import { endMission, requestCheck } from "../../module/actions/gear.js";
import { endScene } from "../../module/actions/scene.js";
import { applyShifts } from "../../module/actions/social.js";
import { getConflict } from "../../module/actions/conflict.js";
import { socialEffect } from "../../module/rules/social.js";
import { coverItemsOf } from "../../module/actions/conflict/changes.js";
import { actorRules, epochs, useFeatAction, usesLeftFor } from "../../module/actions/feat-rules.js";
import { abilityKey } from "../../module/rules/classes.js";
import { CROWD_FLAG } from "../../module/rules/class-extras.js";
import { cardState, commitCheckChange } from "../../module/chat/check-card.js";
import { heldPowerOf } from "../../module/sheets/item-facts.js";
import { gearPlayContext, runGearPlay } from "../../module/sheets/gear-play.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, messagesSince, renderSheet, waitFor } from "./harness.js";
import {
	SLOW, advanceClock, cardElement, change, clickCard, everyDie, fight, fill, fillNext, flagOf, giveFeats, linked, loc, makePlayer, newMessage, onModern,
	openTab, pause, releaseTargets, rendered, setDc, tokenOf, tokensDrawn, viewScene, warnedBy, withDice
} from "./helpers.js";

/** An agent holding a homebrew feat with these rules, once they're worked out. */
async function agentWithRules(rules, data = {}) {
	const agent = await makeActor("agent", { ...linked, ...data });
	const [feat] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke People Habit", type: "feat", system: { rules } }]);
	await waitFor(() => rules.every((rule) => agent.system.rules.some((held) => held.ref === `feat:${feat.id}/${rule.id}`)), { message: "the feat's rules" });
	return agent;
}

/** Give an actor an item made from data. */
async function own(actor, data) {
	const [item] = await actor.createEmbeddedDocuments("Item", [data]);
	return item;
}

/** A cover identity pick at a Power Rating. */
const coverIdentity = (power, name = "Cover identity") => ({ name, type: "gear", system: { category: "T", caliber: 2, powerRating: String(power) } });

/** An agent with levels in one compendium class, and options picked for its abilities. */
async function classAgent(name, levels, picks = [], data = {}) {
	const agent = await makeActor("agent", { ...linked, ...data });
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

/** The agent's rule with this key, once their rules hold it. */
const ruleOf = (actor, key, kind = null) => waitFor(() => actor.system.rules?.find((rule) => rule.key === key && (!kind || rule.kind === kind)),
	{ timeout: 20_000, message: `the ${key} rule` });

/** Answer the next dialog: fill its fields, and tick the feat boxes whose labels hold these words. */
function answerWith(values, boxes = []) {
	answerDialog((_dialog, element) => {
		fill(element, values);
		for (const words of boxes) {
			const box = [...element.querySelectorAll("input[name^='featRules']")].find((input) => input.closest("label, .form-group")?.textContent.includes(words));
			expect(box, `a box for ${words}`).toBeTruthy();
			change(box, true);
		}
		return undefined;
	});
}

/** The action rule of an agent's with this key. */
const actionOf = (agent, key) => agent.system.rules.find((rule) => rule.kind === "action" && rule.key === key);

/** The play buttons of an item's sheet, by key. */
const playButtons = (item) => (gearPlayContext(item)?.buttons ?? []).map((button) => button.play);

/** Perfect Cover's rule, as the Illuminatus's pack has it (p76). */
const PERFECT_COVER = { id: "cover", kind: "action", key: "perfectCover", text: "Perfect cover", time: "free", dice: 1, boostItem: { kind: "coverIdentity", per: "scene", die: true } };

describe("B12 identities, disguise and dealing with people", () => {
	it("F-265: 1,000 Faces takes a persona only from a special character the Faceman's disguise mimics (p36)", async () => {
		releaseTargets();
		const faceman = await classAgent("Faceman", 1);
		const spy = await makeActor("npc", { ...linked, name: "Smoke Spy", system: { category: "special", interests: ["Opera", "Chess"], skilled: [{ skill: "profession", grade: 2, focus: "Banker" }] } });
		const other = await makeActor("npc", { ...linked, name: "Smoke Other", system: { category: "special" } });
		await viewScene([{ actor: faceman, x: 5, y: 5 }, { actor: spy, x: 7, y: 5 }, { actor: other, x: 9, y: 5 }]);
		const [, spyToken] = await tokensDrawn(faceman, spy, other);
		const faces = await waitFor(() => faceman.system.rules?.find((entry) => entry.newPersona?.from === "target"), { message: "the 1,000 Faces rule" });
		spyToken.setTarget(true, { releaseOthers: true });
		expect(await useFeatAction(faceman, faces.ref), "no disguise this mission").toBe(false);
		releaseTargets();
		// The Disguise check asks whom it mimics; the GC's Apply keeps it.
		const count = game.messages.size;
		answerWith({});
		fillNext({ choice: other.uuid });
		const card = await withDice([[15, 20]], () => rollSkillCheck(faceman, "falsify", { check: "disguise" }));
		expect(cardState(card).apply?.as?.uuid, "the card keeps whom it mimics").toBe(other.uuid);
		await clickCard(card, "[data-check-action=applyResult]");
		await waitFor(() => faceman.getFlag(SYSTEM_ID, "disguise")?.as?.uuid === other.uuid, { message: "the disguise kept" });
		expect(messagesSince(count).length > 0).toBe(true);
		spyToken.setTarget(true, { releaseOthers: true });
		expect(await useFeatAction(faceman, faces.ref), "the disguise mimics another").toBe(false);
		releaseTargets();
		const [, , otherToken] = await tokensDrawn(faceman, spy, other);
		otherToken.setTarget(true, { releaseOthers: true });
		fillNext({ focus: "Clerk", interest0: "Golf", interest1: "Bridge" });
		expect(await useFeatAction(faceman, faces.ref)).toBe(true);
		await waitFor(() => faceman.items.find((item) => item.flags?.[SYSTEM_ID]?.persona?.from === other.uuid), { message: "the persona" });
		releaseTargets();
	}, SLOW);

	it("F-264: Quick Change won't make a disguise of more than 2d4 minutes a free action (p36, p131)", async () => {
		const faceman = await classAgent("Faceman", 3);
		const rule = await ruleOf(faceman, "checkTimeFree");
		const left = usesLeftFor(faceman)(rule);
		const count = game.messages.size;
		const picks = [{ group: "disguise", row: "major" }, { group: "alterations", row: "sex" }];
		answerWith({ dcTable: JSON.stringify({ name: "disguise", picks }) }, ["Quick Change"]);
		const card = await withDice([[15, 20]], () => rollSkillCheck(faceman, "falsify", { check: "disguise" }));
		expect(card ?? null, "refused").toBe(null);
		await pause(500);
		expect(game.messages.size, "no card").toBe(count);
		expect(usesLeftFor(faceman)(rule), "no use spent").toBe(left);
		// A moderate disguise and nothing more is within it.
		answerWith({ dcTable: JSON.stringify({ name: "disguise", picks: [{ group: "disguise", row: "moderate" }] }) }, ["Quick Change"]);
		const quick = await withDice([[15, 20]], () => rollSkillCheck(faceman, "falsify", { check: "disguise" }));
		expect(cardState(quick).time?.unit).toBe("free");
	}, SLOW);

	it("F-227: a cover identity given its own name is still one, to the actions and a conflict (p288)", async () => {
		const agent = await agentWithRules([PERFECT_COVER]);
		await agent.update({ "system.actionDice.value": 3 });
		const cover = await own(agent, coverIdentity(4));
		await cover.update({ name: "Dr. Anna Weiss" });
		await waitFor(() => agent.items.get(cover.id).name === "Dr. Anna Weiss", { message: "the rename" });
		expect(cover.system.gearKind, "the kind its old name said, kept").toBe("coverIdentity");
		expect(cover.system.pickKind).toBe("coverIdentity");
		expect(await withDice([[2, agent.system.actionDice.die]], () => useFeatAction(agent, actionOf(agent, "perfectCover").ref)), "Perfect cover finds it").toBe(true);
		expect(coverItemsOf({ actors: [agent.uuid] }).map((entry) => entry.id), "the conflict finds it").toEqual([cover.uuid]);
	}, SLOW);

	it("F-228, F-229, F-231: a second Perfect Cover die adds to the first, and the conflict and sheet read the raised rating (p76)", async () => {
		const agent = await agentWithRules([PERFECT_COVER]);
		await agent.update({ "system.actionDice.value": 3 });
		const cover = await own(agent, coverIdentity(4));
		const sides = agent.system.actionDice.die;
		expect(await withDice([[3, sides]], () => useFeatAction(agent, actionOf(agent, "perfectCover").ref))).toBe(true);
		await waitFor(() => cover.system.powerValue === 7, { message: "4 + 3" });
		expect(await withDice([[2, sides]], () => useFeatAction(agent, actionOf(agent, "perfectCover").ref))).toBe(true);
		await waitFor(() => cover.system.powerValue === 9, { message: "the second die added, not in place of the first" });
		expect(coverItemsOf({ actors: [agent.uuid] })[0].rating, "the conflict reads the raised rating").toBe(9);
		expect(heldPowerOf(cover), "the sheet shows it").toBe(9);
		expect(await withDice([[6, sides]], () => useFeatAction(agent, actionOf(agent, "perfectCover").ref))).toBe(true);
		await waitFor(() => cover.system.powerValue === 10, { message: "10 at most" });
		// At 10 another die gains nothing, so none is spent.
		const dice = agent.system.actionDice.value;
		expect(await useFeatAction(agent, actionOf(agent, "perfectCover").ref), "refused at 10").toBe(false);
		expect(agent.system.actionDice.value).toBe(dice);
	}, SLOW);

	it("F-231: a dossier reads 1 higher for a holder with Permanent Record at Level 7 (p76)", async () => {
		const agent = await agentWithRules([{ id: "dossier", kind: "effect", key: "dossierPower", value: 1 }]);
		const dossier = await own(agent, { name: "Dossier", type: "gear", system: { category: "T", caliber: 1, powerRating: "3" } });
		expect(heldPowerOf(dossier)).toBe(4);
	}, SLOW);

	it("F-232: Usual Suspects' identities are 1 lower than his as Perfect Cover leaves it (p76)", async () => {
		const agent = await agentWithRules([PERFECT_COVER, { id: "share", kind: "action", key: "usualSuspects", text: "Usual suspects", time: "free", shareCover: true }]);
		await agent.update({ "system.actionDice.value": 3 });
		const cover = await own(agent, coverIdentity(4));
		expect(await withDice([[6, agent.system.actionDice.die]], () => useFeatAction(agent, actionOf(agent, "perfectCover").ref))).toBe(true);
		await waitFor(() => cover.system.powerValue === 10, { message: "the boost" });
		// A teammate is an agent a player owns (playerAgents).
		const player = await makePlayer();
		const ally = await makeActor("agent", { name: "Smoke Suspect", ...linked, ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		expect(await useFeatAction(agent, actionOf(agent, "usualSuspects").ref)).toBe(true);
		const copy = await waitFor(() => ally.items.find((item) => item.getFlag(SYSTEM_ID, "linkedCover") === cover.uuid), { message: "the linked identity" });
		expect(copy.system.powerValue).toBe(9);
	}, SLOW);

	it("F-230: looking into an Illuminatus's identity aims each Challenge at him, so Plausible Deniability widens its error range (p76)", async () => {
		releaseTargets();
		const errorOf = async (owner) => {
			const cover = await own(owner, coverIdentity(1));
			const investigator = await makeActor("npc");
			const count = game.messages.size;
			fillNext({ investigator: investigator.uuid, dossier: 0 });
			await runGearPlay(cover, "lookInto");
			const task = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.complexTask?.kind === "unmask", "the task card");
			const rolled = game.messages.size;
			let card = null;
			await withDice(everyDie(2), async () => {
				await clickCard(task, "[data-task-action=roll]");
				card = await newMessage(rolled, (message) => cardState(message)?.complexTask?.message === task.id, "the Challenge card");
			});
			return cardState(card).error;
		};
		const plain = await errorOf(await makeActor("agent", linked));
		const deniable = await errorOf(await agentWithRules([
			{ id: "error", kind: "modifier", roll: "against", field: "error", value: 4, when: { skill: ["analysis", "investigation"] } }
		]));
		expect(deniable - plain, "4 wider, nothing targeted").toBe(4);
	}, SLOW);

	it("F-233: Circumstantial Evidence's immunity comes only with the identity in use, and never a blown one (p77, p288)", async () => {
		const agent = await agentWithRules([{ id: "immune", kind: "effect", key: "coverImmunity", value: true }]);
		const cover = await own(agent, coverIdentity(6));
		expect(playButtons(cover), "not in use").not.toContain("pardon");
		await runGearPlay(cover, "useCover");
		await waitFor(() => playButtons(agent.items.get(cover.id)).includes("pardon"), { message: "the immunity while in use" });
		await cover.setFlag(SYSTEM_ID, "blown", true);
		await waitFor(() => !playButtons(agent.items.get(cover.id)).includes("pardon"), { message: "no immunity once blown" });
		expect((gearPlayContext(cover)?.lines ?? []).join(" "), "no line says it's in use").not.toContain("is using this cover identity");
	}, SLOW);

	it("F-296: a cargo named in a fight, by a player's client, has its count raised on the GC's (p85)", async () => {
		const transporter = await agentWithRules([{ id: "guard", kind: "effect", key: "cargoGuard", value: true }]);
		const cargo = await makeActor("agent", { ...linked, name: "Smoke Cargo" });
		await viewScene([{ actor: transporter, x: 5, y: 5 }, { actor: cargo, x: 6, y: 5 }]);
		const tokens = await tokensDrawn(transporter, cargo);
		const combat = await fight(tokens, [30, 20]);
		try {
			// The flag as runCargo writes it, which a player's client does without raising the count itself.
			await transporter.setFlag(SYSTEM_ID, "cargo", { uuid: cargo.uuid, name: cargo.name, before: [] });
			await waitFor(() => combat.combatants.find((entry) => entry.actorId === cargo.id)?.initiative === 30, { message: "the cargo's count raised to 30" });
		} finally {
			await combat.delete();
		}
	}, SLOW);

	it("F-297: an item may be named as cargo, and from Level 5 it gets false shipping papers (p85)", async () => {
		const transporter = await agentWithRules([
			{ id: "cargo", kind: "action", key: "protectPackage", text: "Name your cargo", time: "free", cargo: true },
			{ id: "guard", kind: "effect", key: "cargoGuard", value: true },
			{ id: "cover", kind: "effect", key: "cargoCover", value: true }
		]);
		const briefcase = await own(transporter, { name: "Briefcase", type: "gear", system: { category: "G", caliber: 1, sizeHands: "S/1h" } });
		fillNext({ choice: briefcase.uuid });
		expect(await useFeatAction(transporter, actionOf(transporter, "protectPackage").ref)).toBe(true);
		await waitFor(() => transporter.getFlag(SYSTEM_ID, "cargo")?.uuid === briefcase.uuid, { message: "the briefcase named" });
		const cover = await own(transporter, coverIdentity(5));
		const papers = await waitFor(() => transporter.items.find((item) => item.getFlag(SYSTEM_ID, "cargoCover")?.from === cover.uuid), { message: "the papers" });
		expect(papers.system.powerValue, "the same game effect").toBe(5);
		expect(coverItemsOf({ actors: [transporter.uuid] }).map((entry) => entry.id), "the papers aren't the Transporter's own cover").toEqual([cover.uuid]);
		// One the table has no item for is named.
		fillNext({ choice: "named" });
		fillNext({ text: "A crate of bearer bonds" });
		expect(await useFeatAction(transporter, actionOf(transporter, "protectPackage").ref)).toBe(true);
		await waitFor(() => transporter.getFlag(SYSTEM_ID, "cargo")?.name === "A crate of bearer bonds", { message: "the named cargo" });
	}, SLOW);

	it("F-096: Hard Core makes a 1-minute Influence at an Unfriendly NPC a full action, the disposition's Priority aside (p205)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", { ...linked, system: { attributes: { cha: { base: 16 } } } });
		await giveFeats(agent, ["Hard Core"]);
		const npc = await makeActor("npc", { ...linked, name: "Smoke Bodyguard" });
		await setDisposition(npc, agent.id, "unfriendly", { force: true });
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: npc, x: 6, y: 5 }]);
		await tokensDrawn(agent, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		answerWith({});
		fillNext({ choice: "quick" });
		const card = await withDice([[15, 20]], () => rollSkillCheck(agent, "impress", { check: "influence" }));
		expect(cardState(card).time, "1/10 of 1 minute, not × the Unfriendly Priority").toMatchObject({ count: 1, unit: "full" });
		releaseTargets();
	}, SLOW);

	it("F-222: No Hard Feelings softens Domination's aftermath, and the GC's Shift disposition (p79)", async () => {
		const politico = await agentWithRules([
			{ id: "cut", kind: "effect", key: "worseningCut", value: 1 },
			{ id: "undone", kind: "effect", key: "worseningUndone", value: true }
		]);
		const npc = await makeActor("npc", { ...linked, name: "Smoke Dominated" });
		await setDisposition(npc, politico.id, "neutral", { force: true });
		// A quick Domination won: Intrigued for the scene, then a drop of 1 below where it was found, which is softened away.
		await applyShifts(npc, politico.id, "domination", socialEffect("domination", "success", { pace: "quick" }).shifts, { won: true });
		await waitFor(() => npc.system.dispositionToward(politico.id) === "intrigued", { message: "Intrigued for the scene" });
		await endScene();
		await waitFor(() => npc.system.dispositionToward(politico.id) === "neutral", { message: "back to Neutral, not Aloof" });

		// The GC's −2 is −1, and only for the mission.
		releaseTargets();
		await viewScene([{ actor: politico, x: 5, y: 5 }, { actor: npc, x: 6, y: 5 }]);
		await tokensDrawn(politico, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		answerWith({});
		const card = await withDice([[15, 20]], () => rollSkillCheck(politico, "impress", { check: "influence" }));
		fillNext({ steps: -2 });
		await clickCard(card, "[data-check-action=shiftDisposition]");
		await waitFor(() => npc.system.dispositionToward(politico.id) === "aloof", { message: "one grade worse, not two" });
		expect(npc.system.dispositions.find((entry) => entry.actor === politico.id)?.temporary, "undone at the mission's end").toBe(-1);
		releaseTargets();
	}, SLOW);

	it("F-258: True Believer's grades last Cha minutes, past a scene's end, willing special characters join, and an Other use takes the +4 (p33)", async () => {
		releaseTargets();
		const advocate = await classAgent("Advocate", 14, [], { system: { attributes: { cha: { base: 16 } } } });
		const crowd = await makeActor("npc", { ...linked, name: "Smoke Bystander" });
		const spy = await makeActor("npc", { ...linked, name: "Smoke Willing Spy", system: { category: "special" } });
		await viewScene([{ actor: advocate, x: 5, y: 5 }, { actor: crowd, x: 7, y: 5 }, { actor: spy, x: 9, y: 5 }]);
		await tokensDrawn(advocate, crowd, spy);
		tokenOf(crowd).setTarget(true, { releaseOthers: true });
		tokenOf(spy).setTarget(true, { releaseOthers: false });
		const rule = await ruleOf(advocate, "trueBeliever");
		expect(await useFeatAction(advocate, rule.ref)).toBe(true);
		const rally = await waitFor(() => advocate.getFlag(SYSTEM_ID, "trueBeliever")?.swayed?.includes(crowd.uuid) && advocate.getFlag(SYSTEM_ID, "trueBeliever"), { message: "the rally" });
		expect(rally.willing, "the special character joins, unswayed").toEqual([spy.uuid]);
		const grade = () => crowd.system.dispositionToward(advocate.id);
		const swayedTo = grade();
		expect(swayedTo).not.toBe("neutral");
		// An "Other use" of a By Any Means skill takes the +4 too.
		const skill = rally.skills[0];
		if (skill) {
			answerWith({});
			const card = await withDice([[10, 20]], () => rollSkillCheck(advocate, skill, { check: "" }));
			expect(card.content, "the +4 on an untyped check").toContain("True Believer");
		}
		// A scene's end doesn't end it: the book gives only the minutes (rules as written).
		await endScene();
		expect(grade(), "still swayed after the scene").toBe(swayedTo);
		// Past Cha minutes, the grades go back.
		await advanceClock(17 * 60);
		await waitFor(() => grade() === "neutral", { message: "the sway ended with its minutes" });
		releaseTargets();
	}, SLOW);

	it("F-260: Cover-Up makes Search checks harder too, and Networking ones not (p32)", async () => {
		const advocate = await classAgent("Advocate", 20);
		await advocate.setFlag(SYSTEM_ID, "coverUps", [{ event: "The kidnapping", dc: 20, session: epochs().session }]);
		const searcher = await makeActor("agent", linked);
		answerWith({ dc: "15", coverUp: "0" });
		const card = await withDice([[10, 20]], () => rollSkillCheck(searcher, "search", { check: "perception" }));
		expect(cardState(card).dc, "15 + 20").toBe(35);
		// The book names Analysis, Investigation, Search and Request checks only: a Networking check isn't made harder, and
		// its dialog asks for no covered-up event.
		let field = null;
		answerDialog((_dialog, element) => {
			field = element.querySelector("[name=coverUp]");
			fill(element, { dc: "15" });
		});
		const asked = await withDice([[10, 20]], () => rollSkillCheck(searcher, "networking", { check: "" }));
		expect(field, "no Cover-Up choice on Networking").toBe(null);
		expect(cardState(asked).dc, "no Cover-Up on Networking (rules as written)").toBe(15);
	}, SLOW);

	it("F-156: Cover-Up's 4 hours with the supporters move the game clock, and its card says so (p32–33)", async () => {
		const advocate = await classAgent("Advocate", 6, [["Small Steps", "coverUp"]]);
		const rule = await ruleOf(advocate, "coverUp", "action");
		const count = game.messages.size;
		const clock = game.time.worldTime;
		fillNext({ event: "The break-in" });
		expect(await useFeatAction(advocate, rule.ref)).toBe(true);
		const card = await newMessage(count, (message) => flagOf(message, "askedAbility")?.kind === "coverUp", "the Cover-Up card");
		await waitFor(() => game.time.worldTime === clock + 4 * 3600, { message: "the clock 4 hours on" });
		// The system's t() settles the "hour(s)" plural, as the card's words are made.
		expect(card.content).toContain(loc("spycraft.ownGear.clockMoved", { count: 4 }));
	}, SLOW);

	it("F-261: Behind the Scenes is refused more than 500 miles from a city (p30, p32)", async () => {
		const advocate = await classAgent("Advocate", 2);
		const rule = await waitFor(() => advocate.system.rules.find((entry) => entry.key === "freeRequest"), { message: "Behind the Scenes" });
		const count = game.messages.size;
		fillNext({ free: rule.ref, location: "remote" });
		await warnedBy(() => requestCheck(advocate), "refused out of a city");
		expect(game.messages.size, "no Request card").toBe(count);
	}, SLOW);

	it("F-169: Safe House is declared as a scene begins, once a scene, and asks where the agent is (p211)", async () => {
		const agent = await makeActor("agent", { ...linked, system: { wealth: { lifestyle: 5 } } });
		// Two Tradecraft feats: two uses this mission, so only the scene stops the second.
		await giveFeats(agent, ["Safe House", "Cryptographer"]);
		const rule = await ruleOf(agent, "safeHouse", "action");
		expect(rule.sceneStart, "at the start of a scene, as the book has it").toBe(true);
		// Asked whether the scene is beginning (rules as written), then where.
		answerDialog(() => "yes");
		fillNext({ choice: "elsewhere" });
		expect(await useFeatAction(agent, rule.ref)).toBe(true);
		const houses = await waitFor(() => agent.getFlag(SYSTEM_ID, "safeHouses")?.length && agent.getFlag(SYSTEM_ID, "safeHouses"), { message: "the safe house" });
		expect(houses[0].city).toBe(false);
		answerDialog(() => "yes");
		expect(await useFeatAction(agent, rule.ref), "a second this scene").toBe(false);
		expect(agent.getFlag(SYSTEM_ID, "safeHouses").length).toBe(1);

		// The sheets say the safe houses held this mission beside the uses left (F-169): the agent file's Field and
		// Abilities tabs, and the Classic sheet's Feat Abilities.
		const held = game.i18n.format("spycraft.safeHouse.held", { count: 1 });
		await onModern(agent);
		let sheet = await renderSheet(agent);
		for (const tab of ["main", "abilities"]) {
			const panel = await openTab(sheet, tab);
			const button = await waitFor(() => panel.querySelector(`[data-action=featAction][data-ref="${rule.ref}"]`), { message: `Safe House on the ${tab} tab` });
			const row = button.closest(".spycraft-file-actions__item, .spycraft-file-row");
			expect(row.querySelector(".spycraft-file-held")?.textContent.trim(), `held, on the ${tab} tab`).toBe(held);
		}
		await sheet.close({ animate: false });
		await agent.update({ "flags.core.sheetClass": `${SYSTEM_ID}.ClassicAgentSheet` });
		sheet = await renderSheet(agent);
		const back = await openTab(sheet, "back");
		const classic = await waitFor(() => back.querySelector(`[data-action=featAction][data-ref="${rule.ref}"]`), { message: "Safe House on the Classic sheet" });
		expect(classic.textContent, "held, on the Classic sheet").toContain(held);
		await sheet.close({ animate: false });
		await agent.unsetFlag("core", "sheetClass");
	}, SLOW);

	it("F-293: a teammate's successful Sense Motive at the Con Artist gives no d4 (p70)", async () => {
		releaseTargets();
		const con = await classAgent("Con Artist", 6, [], { name: "Smoke Con" });
		await waitFor(() => con.system.featEffects?.baitAndSwitch, { message: "Bait and Switch" });
		const mate = await makeActor("agent", { ...linked, name: "Smoke Teammate" });
		await viewScene([{ actor: con, x: 5, y: 5 }, { actor: mate, x: 6, y: 5 }]);
		await tokensDrawn(con, mate);
		const card = await withDice([[15, 20]], () => rollQuickCheck(mate, { skill: "senseMotive", check: "detectLie", attribute: "wis", aimedAt: con, extra: { against: con.uuid } }));
		await setDc(card, 5);
		await pause(500);
		expect(document.querySelector(`#chat [data-message-id="${card.id}"] [data-card-extra=baitAndSwitch]`), "no d4 offered").toBe(null);
		expect(con.getFlag(SYSTEM_ID, "baited") ?? null, "nobody baited").toBe(null);
	}, SLOW);

	it("F-294: a check 100 Moves Ahead hides still gives the d4, and its failure says who decides what it tells (p70)", async () => {
		const player = await makePlayer();
		const con = await classAgent("Con Artist", 10, [], { name: "Smoke Deep Con", ownership: { [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER } });
		await waitFor(() => con.system.featEffects?.baitAndSwitch, { message: "Bait and Switch" });
		const spec = await makeActor("npc", { name: "Smoke Spec" });
		const held = () => con.system.actionDice.extra.filter((entry) => entry.count > 0);
		const won = await withDice([[15, 20]], () => rollQuickCheck(spec, { skill: "investigation", attribute: "int", aimedAt: con, extra: { against: con.uuid } }));
		await setDc(won, 5);
		await waitFor(() => held(con).length === 1, { message: "the d4 given by the GC" });
		const lost = await withDice([[2, 20]], () => rollQuickCheck(spec, { skill: "investigation", attribute: "int", aimedAt: con, extra: { against: con.uuid } }));
		await setDc(lost, 60);
		await waitFor(() => game.messages.get(lost.id).content.includes("100 Moves Ahead"), { message: "the failed card's note" });
	}, SLOW);

	it("F-295: Cool Customer is refused in a fight under way (p70)", async () => {
		releaseTargets();
		const con = await classAgent("Con Artist", 4, [], { name: "Smoke Cool Con" });
		const npc = await makeActor("npc", { ...linked, name: "Smoke Heavy" });
		await viewScene([{ actor: con, x: 5, y: 5 }, { actor: npc, x: 7, y: 5 }]);
		const combat = await fight(await tokensDrawn(con, npc), [20, 10]);
		await combat.startCombat();
		try {
			const rule = await ruleOf(con, "coolCustomer");
			expect(await useFeatAction(con, rule.ref), "not mid-scene").toBe(false);
		} finally {
			await combat.delete();
		}
	}, SLOW);

	it("F-268: Cold Read names a stranger with no token (p36)", async () => {
		releaseTargets();
		const face = await classAgent("Faceman", 2);
		const rule = await ruleOf(face, "coldRead");
		const count = game.messages.size;
		fillNext({ whom: "the barman" });
		expect(await useFeatAction(face, rule.ref)).toBe(true);
		const card = await newMessage(count, (message) => flagOf(message, "askedAbility")?.kind === "coldRead", "the Cold Read card");
		expect(card.content).toContain("the barman");
	}, SLOW);

	it("F-267: Smooth Operator's feats go at End Mission (p37)", async () => {
		const agent = await makeActor("agent", linked);
		const [feat] = await agent.createEmbeddedDocuments("Item", [{
			name: "Smoke Lent Feat", type: "feat", system: { held: "temporary" },
			flags: { [SYSTEM_ID]: { lent: { per: "mission", until: epochs().mission, from: agent.name, source: "Smooth Operator" } } }
		}]);
		answerDialog(() => "yes");
		await endMission();
		await waitFor(() => !agent.items.has(feat.id), { message: "the temporary feat gone at End Mission" });
	}, SLOW);

	it("F-314: Crowd Control's note names those instructed who aren't in the fight (p71)", async () => {
		releaseTargets();
		const officer = await classAgent("Counter-Terrorist", 1, [], { system: { attributes: { cha: { base: 10 } } } });
		const civilian = (name) => makeActor("npc", { name: `Smoke ${name}`, ...linked, system: { qualities: [{ key: "nonCombatant", rank: 1, choice: "" }] } });
		const inside = await civilian("Inside");
		const outside = await civilian("Bystander");
		await viewScene([{ actor: officer, x: 5, y: 5 }, { actor: inside, x: 7, y: 5 }, { actor: outside, x: 8, y: 5 }]);
		await tokensDrawn(officer, inside, outside);
		const combat = await fight([tokenOf(officer), tokenOf(inside)], [10, 10]);
		await combat.startCombat();
		try {
			tokenOf(inside).setTarget(true, { releaseOthers: true });
			tokenOf(outside).setTarget(true, { releaseOthers: false });
			const rule = await ruleOf(officer, "crowdControl");
			fillNext({ text: "Stay down" });
			expect(await useFeatAction(officer, rule.ref)).toBe(true);
			await waitFor(() => outside.getFlag(SYSTEM_ID, CROWD_FLAG)?.length, { message: "the bystander's instructions" });
			const count = game.messages.size;
			await combat.nextRound();
			const note = await newMessage(count, (message) => flagOf(message, "crowdRound"), "the GC's note");
			expect(note.content).toContain("Smoke Bystander");
			expect(note.content).toContain("Smoke Inside");
		} finally {
			await combat.delete();
			releaseTargets();
		}
	}, SLOW);

	it("F-095: Glint of Madness' free Threaten is taken once from a drop, however often it's pressed (p205)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", { ...linked, system: { attributes: { cha: { base: 14 } } } });
		await giveFeats(agent, ["Glint of Madness"]);
		const dropped = await makeActor("npc", { ...linked, name: "Smoke Dropped" });
		const next = await makeActor("npc", { ...linked, name: "Smoke Next" });
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: dropped, x: 6, y: 5 }, { actor: next, x: 6, y: 6 }]);
		await tokensDrawn(agent, dropped, next);
		const combat = await fight([tokenOf(agent), tokenOf(dropped), tokenOf(next)], [20, 10, 5]);
		await combat.startCombat();
		try {
			tokenOf(dropped).setTarget(true, { releaseOthers: true });
			let count = game.messages.size;
			fillNext({ action: "standardAttack" });
			await withDice(everyDie(18), () => rollAttack(agent, { weapon: null }));
			const attack = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
			// The drop as the GC's client marks it once the damage is settled (module/actions/hit-triggers.js).
			await attack.setFlag(SYSTEM_ID, "dropped", true);
			await rendered(attack, (element) => element.querySelector("[data-card-extra^=reaction-]"));
			tokenOf(next).setTarget(true, { releaseOthers: true });
			count = game.messages.size;
			const button = cardElement(attack).querySelector("[data-card-extra^=reaction-]");
			button.click();
			button.click();
			await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.contest?.maneuver === "threaten", "the free Threaten");
			await pause(1500);
			expect(messagesSince(count).filter((message) => message.flags?.[SYSTEM_ID]?.contest?.maneuver === "threaten").length, "one Threaten").toBe(1);
			await waitFor(() => (cardState(game.messages.get(attack.id)).attack.reactionsUsed ?? []).length === 1, { message: "the reaction marked used" });
		} finally {
			await combat.delete();
			releaseTargets();
		}
	}, SLOW);

	it("F-095: a free Threaten whose reaction is taken elsewhere while it's set up is withdrawn (p205)", async () => {
		releaseTargets();
		const agent = await makeActor("agent", { ...linked, system: { attributes: { cha: { base: 14 } } } });
		// Spirit Moves' One Warning is a Threaten trick, so the Threaten stops at its picker (module/actions/maneuvers.js).
		await giveFeats(agent, ["Glint of Madness", "Spirit Moves"]);
		const glint = await waitFor(() => actorRules(agent).find((rule) => rule.kind === "reaction" && rule.trigger === "drop"), { message: "the reaction" });
		const dropped = await makeActor("npc", { ...linked, name: "Smoke Dropped" });
		const next = await makeActor("npc", { ...linked, name: "Smoke Next" });
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: dropped, x: 6, y: 5 }, { actor: next, x: 6, y: 6 }]);
		await tokensDrawn(agent, dropped, next);
		const combat = await fight([tokenOf(agent), tokenOf(dropped), tokenOf(next)], [20, 10, 5]);
		await combat.startCombat();
		try {
			tokenOf(dropped).setTarget(true, { releaseOthers: true });
			let count = game.messages.size;
			fillNext({ action: "standardAttack" });
			await withDice(everyDie(18), () => rollAttack(agent, { weapon: null }));
			const attack = await newMessage(count, (message) => cardState(message)?.attack, "the attack card");
			await attack.setFlag(SYSTEM_ID, "dropped", true);
			await rendered(attack, (element) => element.querySelector("[data-card-extra^=reaction-]"));
			tokenOf(next).setTarget(true, { releaseOthers: true });
			count = game.messages.size;
			// Another client takes the reaction while this one's trick picker is open; then no trick.
			answerDialog(async () => {
				await commitCheckChange(game.messages.get(attack.id), { type: "featReaction", ref: glint.ref });
			});
			const button = [...cardElement(attack).querySelectorAll("[data-card-extra^=reaction-]")].find((entry) => entry.textContent.includes(glint.name));
			const shown = await warnedBy(() => button.click(), "the reaction taken");
			expect(shown).toContain(game.i18n.format("spycraft.featRules.reactionTaken", { name: glint.name }));
			const threatens = () => messagesSince(count).filter((message) => message.flags?.[SYSTEM_ID]?.contest?.maneuver === "threaten");
			await waitFor(() => !threatens().length, { message: "the Threaten withdrawn" });
			expect(cardState(game.messages.get(attack.id)).attack.reactionsUsed, "marked once").toEqual([glint.ref]);
		} finally {
			await combat.delete();
			releaseTargets();
		}
	}, SLOW);

	it("F-097: Simply Irresistible's disguise costs an opponent a die less to activate its error, at least 1 (p207)", async () => {
		const agent = await agentWithRules([{ id: "dear", kind: "effect", key: "errorCost", value: 1, when: { check: "falsify.disguise" } }]);
		await giveFeats(agent, ["Simply Irresistible"]);
		await waitFor(() => agent.system.rules.some((rule) => rule.key === "errorCostCut"), { message: "the feat's rules" });
		answerWith({});
		const card = await withDice([[1, 20]], () => rollSkillCheck(agent, "falsify", { check: "disguise" }));
		expect(cardState(card).errorCost, "2 less 1").toBe(1);
	}, SLOW);

	it("F-097: a manhunt Prey's Stealth check, which both of Simply Irresistible's cuts meet, costs 1 die less, not 2 (p207)", async () => {
		// Opponents pay 1 die more on any Stealth check, and 1 more again on a manhunt Prey's Blend check, so the two cuts
		// stacked would show as 1 die less than the one cut.
		const agent = await agentWithRules([
			{ id: "dear", kind: "effect", key: "errorCost", value: 2, when: { check: "blend.stealth" } },
			{ id: "hunted", kind: "effect", key: "errorCost", value: 1, when: { skill: "blend", conflict: "manhunt", role: "prey" } }
		]);
		await giveFeats(agent, ["Simply Irresistible"]);
		await waitFor(() => agent.system.rules.filter((rule) => rule.key === "errorCostCut").length === 2, { message: "the feat's rules" });
		answerWith({});
		const plain = await withDice(everyDie(10), () => rollSkillCheck(agent, "blend", { check: "stealth", attribute: "dex" }));
		expect(cardState(plain).errorCost, "outside a manhunt: 1 + 2, less 1").toBe(2);
		const answer = await game.system.api.startConflict({
			type: "manhunt", name: "Smoke F-097 manhunt", sides: { a: { actors: [], bonus: 0, label: "Smoke hunters" }, b: { actors: [agent.uuid] } }
		});
		expect(answer?.id, "started").toBeTruthy();
		const hunt = getConflict(answer.id);
		answerWith({});
		const prey = await withDice(everyDie(10), () => rollSkillCheck(agent, "blend", {
			check: "stealth", attribute: "dex",
			conflict: { id: hunt.id, round: hunt.round, side: "b", modifier: 0, called: 0, error: 0, tags: [], type: "manhunt", synergy: [] }
		}));
		expect(cardState(prey).errorCost, "as the Prey: 1 + 3, less 1 once").toBe(3);
	}, SLOW);
});
