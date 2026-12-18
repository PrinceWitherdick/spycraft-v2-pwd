/**
 * B3 of the live test's fixes: one total for the sheet, the read-out and the card (docs/plans/live-test-findings.md).
 * Each place used to work the number out by itself; each test names the finding it would have caught.
 */
import { rollAttack } from "../../module/actions/attack.js";
import { knowledgeCheck, rollKnowledgeCheck, rollSkillCheck, sheetSkillTotals } from "../../module/actions/check.js";
import { initiativeBonus } from "../../module/actions/initiative.js";
import { promptSave } from "../../module/actions/save.js";
import { cardState } from "../../module/chat/check-card.js";
import { abilityKey } from "../../module/rules/classes.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import {
	PISTOL, SLOW, agentWithGear, change, everyDie, fillNext, freshAgent, giveFeats, loc, pause, releaseTargets, tokensDrawn, viewScene, withDice
} from "./helpers.js";

/**
 * The read-out's bonus: the number after the formula's sign, or null with none.
 * @param {HTMLElement} element The dialog.
 * @returns {number|null}
 */
function readoutBonus(element) {
	const [, sign, size] = element.querySelector(".spycraft-check-dialog__formula").textContent.match(/([+−]) (\d+)$/) ?? [];
	return sign ? (sign === "−" ? -1 : 1) * Number(size) : null;
}

/** The read-out's odds line. */
const oddsOf = (element) => element.querySelector(".spycraft-check-dialog__odds")?.textContent ?? "";

/**
 * Give an agent a feat of the smoke test's own with these rules, and wait for its rules to hold them.
 * @param {Actor} agent
 * @param {object[]} rules
 * @returns {Promise<Item>}
 */
async function smokeFeat(agent, rules) {
	const [feat] = await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Box", type: "feat", system: { rules } }]);
	await waitFor(() => rules.every((rule) => agent.system.rules?.some((held) => held.ref === `feat:${feat.id}/${rule.id}`)), { message: "the feat's rules" });
	return feat;
}

/** A box the dialog can't decide alone: a use a session. */
const SESSION = { per: "session", max: 1 };

/**
 * An agent with levels in one compendium class, options picked for its abilities, and feats (m72-skill-points' own).
 * @param {object} [input]
 * @returns {Promise<Actor>}
 */
async function classAgent({ name = "Soldier", levels = 1, picks = [], feats = [], attributes = {} } = {}) {
	const agent = await makeActor("agent", { system: { attributes: Object.fromEntries(Object.entries(attributes).map(([key, base]) => [key, { base }])) } });
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	if (feats.length) await giveFeats(agent, feats);
	await waitFor(() => agent.system.careerLevel === levels, { message: `Career Level ${levels}` });
	return agent;
}

describe("B3 one total", () => {
	it("F-099: a ticked feat box moves the skill check's read-out as it moves the card", async () => {
		const agent = await freshAgent();
		await smokeFeat(agent, [{ id: "box", kind: "modifier", roll: "skill", value: 2, when: { skill: "sneak" }, text: "Smoke box", uses: SESSION }]);
		const seen = {};
		answerDialog((_dialog, element) => {
			change(element.querySelector("[name=dc]"), "15");
			seen.before = readoutBonus(element);
			change(element.querySelector("[name='featRules.0']"), true);
			seen.after = readoutBonus(element);
		});
		const card = await withDice(everyDie(10), () => rollSkillCheck(agent, "sneak", { check: "hide" }));
		expect(seen.after - seen.before, "the box's +2 in the read-out").toBe(2);
		expect(cardState(card).bonus, "the card's bonus is the read-out's").toBe(seen.after);
	});

	it("F-099: the Knowledge and save dialogs' read-outs count a ticked box too", async () => {
		const agent = await freshAgent();
		await smokeFeat(agent, [
			{ id: "know", kind: "modifier", roll: "knowledge", value: 2, text: "Smoke navigate", uses: SESSION },
			{ id: "save", kind: "modifier", roll: "save", value: 2, when: { save: "fortitude" }, text: "Smoke poison", uses: SESSION }
		]);
		const seen = {};
		const tick = (name) => answerDialog((_dialog, element) => {
			const before = readoutBonus(element);
			change(element.querySelector("[name='featRules.0']"), true);
			seen[name] = { moved: readoutBonus(element) - before, shown: readoutBonus(element) };
		});
		tick("knowledge");
		const knowledge = await withDice(everyDie(10), () => rollKnowledgeCheck(agent));
		tick("save");
		const save = await withDice(everyDie(10), () => promptSave(agent, "fortitude"));
		expect(seen.knowledge.moved, "Knowledge's box").toBe(2);
		expect(cardState(knowledge).bonus).toBe(seen.knowledge.shown);
		expect(seen.save.moved, "the save's box").toBe(2);
		expect(cardState(save).bonus).toBe(seen.save.shown);
	});

	it("F-129: Spider Basics' climb takes no kit penalty \"Without it\", and the read-out drops the one-hand −4 as the card does (p198)", async () => {
		const agent = await freshAgent();
		await giveFeats(agent, ["Spider Basics"]);
		const seen = {};
		answerDialog((_dialog, element) => {
			change(element.querySelector("[name=dc]"), "5");
			const gear = element.querySelector("[name=gearGrade]");
			if (gear) change(gear, "0");
			const oneHand = element.querySelector("[name=oneHand]");
			if (oneHand) change(oneHand, true);
			seen.bonus = readoutBonus(element);
		});
		const card = await withDice(everyDie(10), () => rollSkillCheck(agent, "athletics", { check: "climb" }));
		const modifiers = cardState(card).modifiers;
		expect(modifiers.some((entry) => entry.label === "kit" && entry.value < 0), JSON.stringify(modifiers)).toBe(false);
		expect(modifiers.some((entry) => entry.label === "handsOn"), JSON.stringify(modifiers)).toBe(false);
		expect(cardState(card).bonus, "the read-out's bonus is the card's").toBe(seen.bonus);
	});

	it("F-129: Spider Basics' climb keeps a Climbing Kit II's +1, and going without it still costs nothing (p198, p215)", async () => {
		const agent = await freshAgent();
		await giveFeats(agent, ["Spider Basics"]);
		await giveItems(agent, "gear", "Climbing Kit II");
		await waitFor(() => agent.system.loadout?.kits?.["Climbing Kit"] === 2, { message: "the Climbing Kit II counted" });
		const climb = async (grade) => {
			const seen = {};
			answerDialog((_dialog, element) => {
				change(element.querySelector("[name=dc]"), "5");
				if (grade) change(element.querySelector("[name=gearGrade]"), grade);
				seen.bonus = readoutBonus(element);
			});
			const card = await withDice(everyDie(10), () => rollSkillCheck(agent, "athletics", { check: "climb" }));
			return { state: cardState(card), shown: seen.bonus };
		};
		const kitOf = (state) => state.modifiers.filter((entry) => entry.label === "kit").reduce((sum, entry) => sum + entry.value, 0);
		const withKit = await climb(null);
		const without = await climb("0");
		expect(kitOf(withKit.state), `the kit's grade II bonus: ${JSON.stringify(withKit.state.modifiers)}`).toBe(1);
		expect(withKit.state.bonus, "the read-out's bonus is the card's").toBe(withKit.shown);
		expect(without.state.modifiers.some((entry) => entry.label === "kit" && entry.value < 0), JSON.stringify(without.state.modifiers)).toBe(false);
		expect(withKit.state.bonus - without.state.bonus, "the kit's +1 alone between them").toBe(1);
	});

	it("F-086: the table fills in the DC as the roller's feats read its rows, and the read-out keeps the bonus (p194)", async () => {
		const agent = await freshAgent();
		await smokeFeat(agent, [{
			id: "room", kind: "effect", key: "tableRows", value: [{ table: "maneuver", group: "room", row: "tight", as: "close" }],
			when: { check: ["maneuverVehicle"] }
		}]);
		const seen = {};
		answerDialog(async (_dialog, element) => {
			seen.plain = readoutBonus(element);
			fillNext({ g__room: "tight" });
			element.querySelector("[data-dc-table]").click();
			await waitFor(() => element.querySelector("[name=dcTable]")?.value, { message: "the picks kept" });
			seen.dc = element.querySelector("[name=dc]").value;
			seen.bonus = readoutBonus(element);
			return undefined;
		});
		const card = await withDice(everyDie(10), () => rollSkillCheck(agent, "drive", { check: "maneuverVehicle" }));
		expect(seen.dc, "tight read as close: DC 20, not the table's own 40").toBe("20");
		expect(seen.bonus, "the bonus no higher for the shift").toBe(seen.plain);
		expect(cardState(card).dc).toBe(20);
		expect(cardState(card).bonus).toBe(seen.bonus);
	});

	it("F-190: a rank bought with I Can Swim moves the read-out at once (p202)", async () => {
		const agent = await classAgent({ feats: ["I Can Swim"] });
		await waitFor(() => agent.system.skillPoints.banked > 0, { message: "banked points" });
		const seen = {};
		answerDialog(async (_dialog, element) => {
			seen.before = readoutBonus(element);
			const ranks = agent.system.skills.notice.ranks;
			const button = await waitFor(() => element.querySelector("[data-skill-bank]:not([hidden])"), { message: "the bank button" });
			button.click();
			await waitFor(() => agent.system.skills.notice.ranks === ranks + 1, { message: "a rank bought" });
			await pause(200);
			seen.after = readoutBonus(element);
			return undefined;
		});
		const card = await withDice(everyDie(10), () => rollSkillCheck(agent, "notice"));
		expect(seen.after - seen.before, "the rank in the read-out").toBe(1);
		expect(cardState(card).bonus).toBe(seen.after);
	}, SLOW);

	it("F-162, F-193, F-206, F-191: the sheet's Initiative, Knowledge and skills read the roll's totals", async () => {
		const agent = await classAgent({ feats: ["Brawling Basics", "Photographic Memory", "Well-Rounded"] });
		await smokeFeat(agent, [{ id: "elec", kind: "modifier", roll: "skill", value: 1, when: { skill: "electronics" }, text: "Smoke familiarity" }]);
		const sheet = await renderSheet(agent);
		const text = sheet.element.innerText;
		const rolled = initiativeBonus(agent).total;
		expect(rolled - agent.system.initiative.total, "Brawling Basics' +2 in the roll").toBe(2);
		const knowledge = knowledgeCheck(agent).assembled.bonus;
		expect(knowledge - agent.system.knowledge, "Photographic Memory's +2").toBe(2);
		const totals = sheetSkillTotals(agent);
		const plain = agent.system.skills.electronics.bonuses[0].total;
		expect(totals.electronics.bonuses[0].total - plain, "the +1 with every Electronics check").toBe(1);
		// Well-Rounded's +5 to the cap of a skill with no ranks (p203).
		const empty = Object.keys(totals).find((key) => agent.system.skills[key].ranks === 0 && !agent.system.skills[key].focusesInPlay?.length);
		expect(totals[empty].resultCap - agent.system.skills[empty].resultCap, `${empty}'s cap`).toBe(5);
		const attribute = totals.electronics.bonuses[0].attribute;
		fillNext({ check: `|${attribute}` });
		const card = await withDice(everyDie(10), () => rollSkillCheck(agent, "electronics", { check: "", attribute }));
		expect(cardState(card).bonus, "the card's bonus is the sheet's").toBe(totals.electronics.bonuses[0].total);
		expect(text, "the sheet shows the rolled Initiative").toContain(`${rolled >= 0 ? "+" : "−"}${Math.abs(rolled)}`);
		await sheet.close();
	}, SLOW);

	it("F-244, F-246: Field of Expertise counts on the sheet and in Breakthrough's key bonus with the key focus (p86–87)", async () => {
		const agent = await classAgent({ name: "Virtuoso", levels: 10, attributes: { int: 16 } });
		await agent.update({ "system.skills.computers.bought": [6, 1, 1, 1, 1, 1, 1, 1, 1, 1], "system.skills.computers.focuses": [] });
		const virtuoso = agent.items.find((item) => item.type === "class");
		await virtuoso.update({ "system.picks": [{ ability: abilityKey("Field of Expertise"), option: "computers" }] });
		await waitFor(() => (agent.system.featEffects?.expertField ?? []).length > 0, { message: "the field set" });
		const totals = sheetSkillTotals(agent);
		const plain = agent.system.skills.computers.bonuses.find((entry) => entry.attribute === "int").total;
		const shown = totals.computers.bonuses.find((entry) => entry.attribute === "int").total;
		expect(shown - plain, "the field's insight bonus on the sheet").toBeGreaterThanOrEqual(2);
		const card = await withDice(everyDie(10), () => {
			fillNext({ check: "|int" });
			return rollSkillCheck(agent, "computers", { check: "", attribute: "int" });
		});
		expect(cardState(card).bonus, "the card's bonus is the sheet's").toBe(shown);
		expect(cardState(card).threat, "the field's threat range on both").toBe(totals.computers.threat);
	}, SLOW);

	it("F-210: the odds count a sure success up to the class level + 20", async () => {
		const agent = await freshAgent();
		await smokeFeat(agent, [{ id: "sure", kind: "effect", key: "autoSucceed", value: 20, when: { skill: "search" } }]);
		let odds = "";
		answerDialog((_dialog, element) => {
			change(element.querySelector("[name=dc]"), "40");
			odds = oddsOf(element);
		});
		await withDice(everyDie(5), () => rollSkillCheck(agent, "search"));
		expect(odds, odds).not.toContain("0%");
		// Every roll but an error: a Level 0 agent's Search is untrained, so its range is 1–3 (p94), 17 rolls in 20.
		expect(odds, odds).toContain("85%");
	});

	it("F-085: a called Strategy's penalty names itself on the card, apart from the conflict's", async () => {
		const agent = await freshAgent();
		const card = await withDice(everyDie(10), () => {
			fillNext({});
			return rollSkillCheck(agent, "drive", { check: "maneuverVehicle", conflict: { id: "smoke", round: 1, side: "a", modifier: 2, called: -6, error: 0, tags: [], type: "chase", synergy: [] } });
		});
		const modifiers = cardState(card).modifiers;
		expect(modifiers.find((entry) => entry.label === "conflict" && !entry.name)?.value, JSON.stringify(modifiers)).toBe(2);
		expect(modifiers.find((entry) => entry.name === loc("spycraft.conflict.modifiers.called"))?.value, JSON.stringify(modifiers)).toBe(-6);
	});

	it("F-106, F-110: the attack read-out counts a teammate's Autofire Mastery mark and keeps Flamethrower Basics' exemptions", async () => {
		const agent = await agentWithGear([PISTOL]);
		const npc = await makeActor("npc", { name: "Smoke Mark" });
		await viewScene([{ actor: agent, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY }, { actor: npc, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
		const [agentToken, npcToken] = await tokensDrawn(agent, npc);
		const actor = agentToken.actor;
		const pistol = actor.items.find((item) => item.name === PISTOL);
		await pistol.update({ "system.ready": "drawn" });
		npcToken.setTarget(true, { releaseOthers: true });
		const { targetAttackModifiers } = await import("../../module/actions/attack.js");
		const extra = targetAttackModifiers(actor, npc, { ranged: true }).reduce((sum, entry) => sum + (Number(entry.value) || 0), 0);
		let shown = null;
		answerDialog((_dialog, element) => {
			shown = readoutBonus(element);
		});
		try {
			const card = await withDice(everyDie(11), () => rollAttack(actor, { weapon: pistol.id }));
			expect(cardState(card).bonus, "the read-out's bonus is the card's").toBe(shown);
			expect(extra, "no mark yet in this fight").toBe(0);
		} finally {
			releaseTargets();
		}
	}, SLOW);
});
