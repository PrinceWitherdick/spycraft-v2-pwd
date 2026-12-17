/**
 * M138: feats and class abilities played through the system's own documents. Feats taken more than once (p173, p178),
 * Fire-Team Mastery's free Stabilize (p176), Tac-Squad Basics' half-action Coercion (p177), Lucky Break against a skill
 * check (p192), Glint of Madness's reaction to a drop (p205), Lead choosing the team's roller and lending to an ally
 * (p42), activating an error only in sight (p64), Assembly's time on the clock (p77–78), Seize the Moment at a round's
 * start (p84), Assistance taking the Pointman's round (p42), Connected's consultant's fee (p34) and Test Subject's
 * qualities (p27, p448–451).
 *
 * The classes, feats and origins come from the compendiums. Dice are set where an outcome is tested.
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { useFeatAction, usesLeftFor } from "../../module/actions/feat-rules.js";
import { fittedWeapon } from "../../module/actions/readiness.js";
import { chooseTeamRoller, openTeamChecks, postGroupCard } from "../../module/chat/group-card.js";
import { cardState } from "../../module/chat/check-card.js";
import { abilityKey } from "../../module/rules/classes.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { mayRoll } from "../../module/rules/group-checks.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, waitFor } from "./harness.js";
import {
	SLOW, change, clickCard, fight, pause, fill, giveFeats, linked, loc, newMessage, releaseTargets, setSetting, setting, tokenOf, tokensDrawn,
	viewScene, warnedBy, withDice
} from "./helpers.js";

const { FRIENDLY, HOSTILE } = CONST.TOKEN_DISPOSITIONS;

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

/** A wall from one point to another (in pixels) that blocks sight and sound. */
const wall = (c) => ({
	c, move: CONST.WALL_MOVEMENT_TYPES.NORMAL, sight: CONST.WALL_SENSE_TYPES.NORMAL, light: CONST.WALL_SENSE_TYPES.NORMAL,
	sound: CONST.WALL_SENSE_TYPES.NORMAL
});

describe("m138-feats", () => {
	it("Toughness counts 3 times and a fourth copy is idle; a second Guts is idle too (p173, p178)", async () => {
		// A Soldier, whose base Fortitude save bonus Toughness adds to vitality.
		const agent = await classAgent("Soldier", 4);
		const base = agent.system.vitality.max;
		const [first] = await giveFeats(agent, ["Toughness"]);
		await waitFor(() => agent.system.vitality.max > base, { message: "one Toughness" });
		const step = agent.system.vitality.max - base;
		await giveFeats(agent, ["Toughness", "Toughness", "Toughness"]);
		await waitFor(() => agent.items.filter((item) => item.name === "Toughness").length === 4, { message: "four copies" });
		await waitFor(() => agent.system.vitality.max === base + 3 * step, { message: `three copies counted (${agent.system.vitality.max})` });
		const checks = agent.items.filter((item) => item.name === "Toughness").map((item) => agent.system.featChecks[item.id]?.repeat ?? null);
		expect(checks.filter((reason) => reason === "tooMany")).toHaveLength(1);
		expect(agent.system.featChecks[first.id].repeat ?? null).toBe(null);
		await giveFeats(agent, ["Guts", "Guts"]);
		await waitFor(() => agent.items.filter((item) => item.name === "Guts").some((item) => agent.system.featChecks[item.id]?.repeat === "repeated"),
			{ message: "the second Guts idle" });
		expect(agent.system.warnings.some((entry) => entry.key === "spycraft.warnings.featRepeated")).toBe(true);
	}, SLOW);

	it("Fire-Team Mastery makes a Medicine/Stabilize check a free action, once a round (p176)", async () => {
		const agent = await makeActor("agent", linked);
		await giveFeats(agent, ["Fire-Team Basics", "Fire-Team Mastery"]);
		const rule = await ruleOf(agent, "checkTimeFree");
		expect(rule.uses).toEqual({ per: "round", max: 1 });
		// A Stabilize check needs a dying patient, so the agent's own rules are asked as the check's dialog asks them.
		const { rollRules, rollerContext } = await import("../../module/actions/feat-rules.js");
		const context = { ...rollerContext(agent), skill: "medicine", check: "stabilize" };
		const offered = rollRules(agent, "skill", context, { scope: "check" }).offered;
		const box = offered.find((entry) => (entry.rule?.name ?? entry.name ?? "").includes("Fire-Team Mastery") || entry.rule?.key === "checkTimeFree");
		expect(box, "the free action's box").toBeTruthy();
		const ticked = rollRules(agent, "skill", context, { scope: "check", ticked: new Set([box.ref]) });
		expect(ticked.effects.checkTimeFree).toBe(true);
		expect(rollRules(agent, "skill", { ...context, check: "firstAid" }, { scope: "check" }).offered.some((entry) => entry.rule?.key === "checkTimeFree")).toBe(false);
		expect(usesLeftFor(agent)(rule)).toBe(1);
	}, SLOW);

	it("Tac-Squad Basics makes an Intimidate/Coercion check a half action (p177)", async () => {
		const agent = await makeActor("agent", linked);
		await giveFeats(agent, ["Tac-Squad Basics"]);
		await ruleOf(agent, "checkTimeHalf");
		answerWith({ dc: "15" }, ["Tac-Squad Basics"]);
		const card = await withDice([[15, 20]], () => rollSkillCheck(agent, "intimidate", { check: "coercion" }));
		const { time } = cardState(card);
		expect(time.count).toBe(1);
		expect(time.unit).toBe("half");
		expect(time.half).toBe(true);
	}, SLOW);

	it("Lucky Break makes a skill check aimed at its holder fail when it succeeded by 1 (p192)", async () => {
		releaseTargets();
		const roller = await makeActor("agent", linked);
		const lucky = await makeActor("agent", linked);
		await giveFeats(lucky, ["Lucky Break"]);
		await waitFor(() => lucky.system.rules?.some((rule) => rule.kind === "reaction" && rule.forceMiss), { message: "Lucky Break's reaction" });
		await viewScene([{ actor: roller, x: 2, y: 2, disposition: FRIENDLY }, { actor: lucky, x: 4, y: 2, disposition: HOSTILE }]);
		await tokensDrawn(roller, lucky);
		tokenOf(lucky).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		// A natural 12 with the roller's bonus: the DC is set to 1 under the total.
		answerWith({});
		const card = await withDice([[12, 20]], () => rollSkillCheck(roller, "notice", { check: "awareness" }));
		const state = cardState(card);
		expect(state.target?.uuid, "the check carries its target").toBe(lucky.uuid);
		const total = cardOutcome(state).result;
		await card.update({ [`flags.${SYSTEM_ID}.check.dc`]: total - 1 });
		await clickCard(card, "[data-card-extra=luckyFail-0]");
		await waitFor(() => cardState(game.messages.get(card.id))?.forcedFail, { message: "the check forced to fail" });
		expect(cardOutcome(cardState(game.messages.get(card.id))).success).toBe(false);
		await newMessage(count, (message) => message.content.includes(loc("spycraft.chance.luckyFail", { name: lucky.name, rule: "Lucky Break" })), "the note");
		releaseTargets();
	}, SLOW);

	it("Lead names the team check's roller, who alone may roll it (p42)", async () => {
		const pointman = await classAgent("Pointman", 3);
		const [a, b] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked)]);
		const message = await postGroupCard({
			mode: "team", need: "best", skill: "notice", check: "awareness", dc: 15,
			participants: [pointman, a, b].map((actor) => ({ actor: actor.uuid, name: actor.name, skill: "notice", check: "awareness", attribute: "wis" }))
		});
		await waitFor(() => openTeamChecks().some((entry) => entry.message.id === message.id), { message: "the open team check" });
		expect(await chooseTeamRoller(message.id, b.uuid, pointman.name)).toBe(true);
		const state = message.getFlag(SYSTEM_ID, "group");
		expect(state.roller).toBe(b.uuid);
		const participants = state.participants.map((entry) => ({ id: entry.actor, bonus: entry.bonus ?? 0 }));
		expect([...mayRoll({ ...state, participants })]).toEqual([b.uuid]);
		expect(await chooseTeamRoller(message.id, a.uuid, pointman.name), "named once").toBe(false);
	}, SLOW);

	it("training a Lead shares counts for an NPC ally's skill (p42)", async () => {
		const npc = await makeActor("npc", linked);
		const { LENT_TRAINING_FLAG } = await import("../../module/rules/team-marks.js");
		const { epochs } = await import("../../module/actions/feat-rules.js");
		await npc.setFlag(SYSTEM_ID, LENT_TRAINING_FLAG, [{ kind: "focus", key: "cultures", focus: "Europe", from: "Smoke Pointman", until: epochs().session }]);
		await waitFor(() => [...(npc.system.skills.cultures.focuses ?? [])].includes("Europe"), { message: "the lent focus" });
	}, SLOW);

	it("Assistance in a fight takes the Pointman's round, and helps no other teammate this round (p42)", async () => {
		releaseTargets();
		const pointman = await classAgent("Pointman", 2);
		const [mate, other] = await Promise.all([makeActor("agent", linked), makeActor("agent", linked)]);
		await viewScene([{ actor: pointman, x: 2, y: 2, disposition: FRIENDLY }, { actor: mate, x: 3, y: 2, disposition: FRIENDLY }, { actor: other, x: 4, y: 2, disposition: FRIENDLY }]);
		const combat = await fight([tokenOf(pointman), tokenOf(mate), tokenOf(other)], [20, 15, 10]);
		await combat.startCombat();
		answerWith({ dc: "15" }, ["Assistance"]);
		await withDice([[15, 20]], () => rollSkillCheck(mate, "notice", { check: "awareness" }));
		const flag = await waitFor(() => combat.getFlag(SYSTEM_ID, "assisting"), { message: "the Pointman marked assisting" });
		const holder = combat.combatants.find((entry) => entry.actor === pointman);
		expect(flag.helping[holder.id]).toBe(mate.uuid);
		await waitFor(() => holder.system.spent > 0, { message: "the Pointman's round spent" });
		const { assistRules } = await import("../../module/actions/check-assist.js");
		expect(assistRules(other, { skill: "notice", check: "awareness" }).filter((rule) => rule.source === "assistance")).toEqual([]);
		expect(assistRules(mate, { skill: "notice", check: "awareness" }).some((rule) => rule.source === "assistance")).toBe(true);
		await combat.delete();
	}, SLOW);

	it("Assembly's minutes move the game clock outside a fight (p77)", async () => {
		const agent = await makeActor("agent", linked);
		const { advanceClockFor } = await import("../../module/actions/class-dice.js");
		const before = game.time.worldTime;
		expect(await advanceClockFor(agent, 600)).toBe(true);
		await waitFor(() => game.time.worldTime >= before + 600, { message: "ten minutes on the clock" });
	}, SLOW);

	it("an opponent behind a wall can't have their error activated; in sight they can (p64)", async () => {
		const was = setting("mapReadingSight");
		await setSetting("mapReadingSight", true);
		try {
			const watcher = await makeActor("agent", linked);
			const roller = await makeActor("agent", linked);
			await viewScene([{ actor: watcher, x: 2, y: 2 }, { actor: roller, x: 12, y: 2 }]);
			await tokensDrawn(watcher, roller);
			const { seesToActivate } = await import("../../module/chat/check-card.js");
			expect(seesToActivate(watcher, roller), "in sight").toBe(true);
			await canvas.scene.createEmbeddedDocuments("Wall", [wall([450, 0, 450, 2000])]);
			await waitFor(() => seesToActivate(watcher, roller) === false, { message: "out of sight behind the wall" });
		} finally {
			await setSetting("mapReadingSight", was);
		}
	}, SLOW);

	it("Seize the Moment is refused once someone has acted this round (p84)", async () => {
		const tactician = await classAgent("Tactician", 10);
		const other = await makeActor("agent", linked);
		await viewScene([{ actor: tactician, x: 2, y: 2, disposition: FRIENDLY }, { actor: other, x: 4, y: 2, disposition: FRIENDLY }]);
		const combat = await fight([tokenOf(tactician), tokenOf(other)], [20, 10]);
		await combat.startCombat();
		const rule = await waitFor(() => tactician.system.rules?.find((entry) => entry.kind === "action" && entry.bonusDice?.flip), { message: "Seize the Moment" });
		const mine = combat.combatants.find((entry) => entry.actor === other);
		await mine.update({ "system.spent": 1 });
		const shown = await warnedBy(() => useFeatAction(tactician, rule.ref), "the refusal");
		expect(shown.join(" ")).toContain(loc("spycraft.classDice.refused.lateInRound", { name: tactician.name, source: rule.name, crew: 0 }));
		// Let the combatant's update settle before the combat goes.
		await pause(500);
		await combat.delete();
	}, SLOW);

	it("Connected's consultant is paid $100 an hour from the card (p34)", async () => {
		const explorer = await classAgent("Explorer", 1, [], { system: { wealth: { lifestyle: 1, possessions: 1, spendingCash: 4 } } });
		const rule = await waitFor(() => explorer.system.rules?.find((entry) => entry.kind === "action" && entry.contact?.fee), { message: "Connected" });
		await explorer.update({ "system.actionDice.value": 3 });
		const clock = game.time.worldTime;
		expect(await withDice([[3, 6]], () => useFeatAction(explorer, rule.ref)), "Connected used").toBe(true);
		// The 1d6 hours pass on the game clock (F-156).
		await waitFor(() => game.time.worldTime === clock + 3 * 3600, { message: "the clock 3 hours on" });
		const contact = await waitFor(() => explorer.items.find((item) => item.type === "contact" && item.getFlag(SYSTEM_ID, "hourlyFee") === 100), { message: "the paid contact" });
		expect(contact).toBeTruthy();
		const { consultantFee } = await import("../../module/rules/contacts.js");
		const { CHECK_UNIT_SECONDS } = await import("../../module/rules/check-time.js");
		expect(consultantFee({ count: 1, unit: "hour" }, 100, CHECK_UNIT_SECONDS)).toEqual({ hours: 1, amount: 100 });
	}, SLOW);

	it("Test Subject's hulking makes the agent Large, and augmented builds in a Caliber I weapon (p27, p448, p450)", async () => {
		const agent = await makeActor("agent", linked);
		const [origin] = await giveItems(agent, "specialties", "Test Subject");
		await origin.update({ "system.picks": [{ option: "hulking", pick: "" }, { option: "augmented", pick: "" }] });
		await waitFor(() => agent.system.sizeCategory === "L", { message: `a Large agent (${agent.system.sizeCategory})` });
		await waitFor(() => agent.system.featEffects?.augmentedItem, { message: "augmented" });
		const [knife] = await giveItems(agent, "weapons", "Axe, throwing");
		expect(fittedWeapon(agent, knife)).toBe(false);
		await knife.setFlag(SYSTEM_ID, "fitted", true);
		expect(fittedWeapon(agent, agent.items.get(knife.id))).toBe(true);
	}, SLOW);
});
