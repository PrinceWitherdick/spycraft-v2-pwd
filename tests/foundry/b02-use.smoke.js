/**
 * B2 of the live test's fixes: things an agent has but can't use (docs/plans/live-test-findings.md). Each test names
 * the finding it would have caught.
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { useFeatAction } from "../../module/actions/feat-rules.js";
import { setIntelPhase } from "../../module/actions/mission.js";
import { FluidInitiativeApp } from "../../module/apps/FluidInitiativeApp.js";
import { gearPickerCatalog } from "../../module/apps/GearPicker.js";
import { chooseMissionGear, missionPickState } from "../../module/apps/intel-phase/mission-gear-host.js";
import { cardState } from "../../module/chat/check-card.js";
import { abilityKey } from "../../module/rules/classes.js";
import { crossClassKey } from "../../module/rules/cross-class.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, messagesSince, renderSheet, waitFor } from "./harness.js";
import {
	PISTOL, SLOW, agentWithGear, attackFromSheet, clickCard, everyDie, fight, fill, fillNext, giveFeats, linked, loc, newMessage, onModern, openTab, releaseTargets,
	setSetting, setting, tokenOf, tokensDrawn, viewScene, warningKeys, withDice
} from "./helpers.js";

/**
 * An agent with levels in one compendium class, and options picked for its abilities.
 * @param {string} name
 * @param {number} levels
 * @param {[string, string][]} [picks] Ability names (or keys) and option keys.
 * @returns {Promise<Actor>}
 */
async function classAgent(name, levels, picks = []) {
	const agent = await makeActor("agent", linked);
	const [cls] = await giveItems(agent, "classes", name);
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	if (picks.length) await cls.update({ "system.picks": picks.map(([ability, option]) => ({ ability: abilityKey(ability), option })) });
	await agent.update({ "system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })) });
	await waitFor(() => agent.system.careerLevel === levels, { message: `${name} ${levels}` });
	return agent;
}

/** The agent's rule a test asks for, once their rules hold it. */
const ruleWhere = (actor, test, what) => waitFor(() => actor.system.rules?.find(test), { timeout: 20_000, message: what });

/** The agent file's Abilities tab, on the Modern sheet. */
async function abilitiesTab(actor) {
	await onModern(actor);
	const sheet = await renderSheet(actor);
	return { sheet, tab: await openTab(sheet, "abilities") };
}

describe("B2 things an agent has but can't use", () => {
	it("F-197: Eye in the Sky hands out the keyhole reconnaissance, a Reputation entry (p50)", async () => {
		const snoop = await classAgent("Snoop", 14);
		const rule = await ruleWhere(snoop, (entry) => entry.freePick?.name === "Reconnaissance, keyhole", "Eye in the Sky's free pick");
		expect(await useFeatAction(snoop, rule.ref)).toBe(true);
		const item = await waitFor(() => snoop.items.find((entry) => entry.name === "Reconnaissance, keyhole"), { message: "the keyhole reconnaissance" });
		expect(item.system.reputationOnly).toBe(true);
		expect(item.system.pick.source).toBe("origin");
		expect(warningKeys(snoop), "no Reputation-only warning").not.toContain("spycraft.warnings.standingOnly");
	}, SLOW);

	it("F-197: Trap Door offers the dossiers past Caliber V from Level 11 (p38)", async () => {
		const hacker = await classAgent("Hacker", 11);
		const rule = await ruleWhere(hacker, (entry) => entry.freePick?.names, "Trap Door's free pick");
		let labels = [];
		answerDialog((_dialog, element) => {
			const options = [...element.querySelectorAll("select[name=choice] option")];
			labels = options.map((option) => option.textContent);
			const dossier = options.find((option) => option.textContent.startsWith("Dossier"));
			if (dossier) fill(element, { choice: dossier.value });
			return undefined;
		});
		await useFeatAction(hacker, rule.ref);
		expect(labels.filter((label) => label.startsWith("Dossier")).length, `the dossiers offered: ${labels.join(", ")}`).toBeGreaterThan(5);
	}, SLOW);

	it("F-326: the Playboy's free civilians arrive, once a mission (p26)", async () => {
		const agent = await makeActor("agent", linked);
		const [origin] = await giveItems(agent, "specialties", "Playboy");
		const rule = await ruleWhere(agent, (entry) => entry.ref.startsWith(`origin:${origin.id}/`) && entry.freePick, "the free civilians");
		expect(await useFeatAction(agent, rule.ref)).toBe(true);
		await waitFor(() => agent.items.find((entry) => entry.name === "Civilians, gaggle"), { message: "the gaggle of civilians" });
		expect(await useFeatAction(agent, rule.ref), "once a mission").toBe(false);
	}, SLOW);

	it("F-277: a Cross-Class Ability's pick has its button, and the row names it (p42)", async () => {
		const trapDoor = crossClassKey("Hacker", "Trap Door");
		const pointman = await classAgent("Pointman", 6, [["Cross-Class Ability", trapDoor]]);
		const cls = pointman.items.find((item) => item.type === "class");
		await ruleWhere(pointman, (entry) => entry.ref.startsWith(`ability:${cls.id}:${trapDoor}/`) && entry.kind === "action", "Trap Door's action");
		const { sheet, tab } = await abilitiesTab(pointman);
		try {
			const buttons = [...tab.querySelectorAll("[data-action=featAction]")].map((button) => button.dataset.ref);
			expect(buttons.some((ref) => ref.startsWith(`ability:${cls.id}:${trapDoor}/`)), `Trap Door's button: ${buttons.join(", ")}`).toBe(true);
			expect([...tab.querySelectorAll(".spycraft-file-row__chosen")].map((note) => note.textContent).join(" ")).toMatch(/Trap Door/i);
		} finally {
			await sheet.close();
		}
		// The Classic record's class abilities draw it too.
		await pointman.update({ "flags.core.sheetClass": `${SYSTEM_ID}.ClassicAgentSheet` });
		const classic = await renderSheet(pointman);
		try {
			const ref = await waitFor(() => [...classic.element.querySelectorAll(".spycraft-abilities [data-action=featAction]")]
				.find((button) => button.dataset.ref.startsWith(`ability:${cls.id}:${trapDoor}/`)), { message: "Trap Door's button on the Classic record" });
			expect(ref).toBeTruthy();
		} finally {
			await classic.close();
		}
	}, SLOW);

	it("F-327: Test Subject's natural attack and alternate identity have buttons, and the row names them (p27)", async () => {
		const agent = await makeActor("agent", linked);
		const [origin] = await giveItems(agent, "specialties", "Test Subject");
		await origin.update({ "system.picks": [{ option: "naturalAttack", pick: "claw" }, { option: "alternateIdentity", pick: "" }] });
		await ruleWhere(agent, (entry) => entry.ref.startsWith(`origin:${origin.id}:naturalAttack/`) && entry.kind === "action", "the natural attack's action");
		const { sheet, tab } = await abilitiesTab(agent);
		try {
			const row = tab.querySelector(`li[data-item-id="${origin.id}"]`);
			const labels = [...row.querySelectorAll("[data-action=featAction]")].map((button) => button.textContent.trim()).join(" | ");
			expect(labels).toContain("Natural attack");
			expect(labels).toContain("Other identity");
			expect(row.querySelector(".spycraft-file-row__chosen")?.textContent ?? "").toContain("Alternate identity");
		} finally {
			await sheet.close();
		}
	}, SLOW);

	it("F-155: two Favored Gear feats name their picks on their rows (p199)", async () => {
		const agent = await makeActor("agent", linked);
		await giveFeats(agent, ["Favored Gear", "Favored Gear"]);
		const feats = agent.items.filter((item) => item.name === "Favored Gear");
		await feats[0].update({ "system.pick": "Smoke P239" });
		await feats[1].update({ "system.pick": "Smoke Glock" });
		const { sheet, tab } = await abilitiesTab(agent);
		try {
			const named = (feat) => tab.querySelector(`li[data-item-id="${feat.id}"] .spycraft-file-row__chosen`)?.textContent ?? "";
			expect([named(feats[0]), named(feats[1])]).toEqual(["Smoke P239", "Smoke Glock"]);
		} finally {
			await sheet.close();
		}
	}, SLOW);

	it("F-155: a card and the Field tab credit Research Project with the abilities picked for it (p44)", async () => {
		const scientist = await classAgent("Scientist", 9, [["Research Project", "electronicsFamiliarity"], ["Research Project", "faculty"]]);
		const named = "Research Project (Electronics Familiarity, Faculty)";
		const faculty = await ruleWhere(scientist, (entry) => entry.kind === "action" && entry.key === "faculty", "Faculty's action");
		expect(faculty.name).toBe(named);
		expect(faculty.baseName).toBe("Research Project");
		// The check's card names the bonus's source with its option, as the ability's row does.
		answerDialog(() => {});
		// An Electronics check of no listed kind (its "other use"), which the dialog would otherwise ask for.
		const card = await withDice(everyDie(10), () => rollSkillCheck(scientist, "electronics", { check: "" }));
		const modifiers = cardState(card).modifiers;
		expect(modifiers.find((entry) => entry.label === "feat" && String(entry.name).startsWith("Research Project"))?.name, JSON.stringify(modifiers)).toBe(named);
		// The Field tab's action is from the ability with its options.
		await onModern(scientist);
		const sheet = await renderSheet(scientist);
		try {
			const tab = await openTab(sheet, "main");
			const row = await waitFor(() => tab.querySelector(`.spycraft-file-actions [data-ref="${CSS.escape(faculty.ref)}"]`)?.closest(".spycraft-file-actions__item"),
				{ message: "Faculty's row" });
			expect(row.querySelector(".spycraft-file-actions__source").textContent).toContain("(Electronics Familiarity, Faculty)");
		} finally {
			await sheet.close();
		}
	}, SLOW);

	it("F-269: a class ability's name stays whole beside its button; its levels give way", async () => {
		const soldier = await classAgent("Soldier", 20);
		const { sheet, tab } = await abilitiesTab(soldier);
		try {
			sheet.setPosition({ width: 1000 });
			await waitFor(() => tab.querySelector(".spycraft-file-row__levels"), { message: "the levels" });
			const names = [...tab.querySelectorAll(".spycraft-list__row")]
				.filter((row) => row.querySelector(".spycraft-file-row__controls button"))
				.map((row) => row.querySelector(".spycraft-ability__name"))
				.filter(Boolean);
			expect(names.length, "rows with a button (Fortunes of War's Double DR)").toBeGreaterThan(0);
			const cut = names.filter((name) => name.scrollWidth > name.clientWidth + 1).map((name) => name.textContent);
			expect(cut, "names cut short").toEqual([]);
		} finally {
			await sheet.close();
		}
	}, SLOW);

	it("F-307: Persistent's free retries are on its row, with how many are left (p23)", async () => {
		const agent = await makeActor("agent", linked);
		const [origin] = await giveItems(agent, "talents", "Persistent");
		await ruleWhere(agent, (entry) => entry.ref.startsWith(`origin:${origin.id}/`) && entry.key === "freeRetry", "the free retries");
		const { sheet, tab } = await abilitiesTab(agent);
		try {
			const lines = [...tab.querySelectorAll(`li[data-item-id="${origin.id}"] .spycraft-feat-rules li`)].map((line) => line.textContent).join(" | ");
			expect(lines).toMatch(/Retry/);
			expect(lines).toMatch(/left this session/);
		} finally {
			await sheet.close();
		}
	}, SLOW);

	it("F-104: the turn panel offers a feat's stance, and takes it", async () => {
		const agent = await agentWithGear([PISTOL]);
		await giveFeats(agent, ["Vital Points Basics"]);
		const stance = await ruleWhere(agent, (entry) => entry.kind === "stance", "the feat's stance");
		const thug = await makeActor("npc", { name: "Smoke thug", system: { category: "special" } });
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: thug, x: 8, y: 5, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE }]);
		const tokens = await tokensDrawn(agent, thug);
		const combat = await fight(tokens, [20, 10]);
		await combat.startCombat();
		const combatant = combat.combatants.find((entry) => entry.actorId === agent.id);
		const app = await FluidInitiativeApp.open(combatant);
		try {
			const button = await waitFor(() => app.element?.querySelector(`details[data-fold=abilities] [data-action=featStance][data-ref="${CSS.escape(stance.ref)}"]`),
				{ message: "the stance's button" });
			button.click();
			await waitFor(() => agent.system.stance === stance.ref, { message: "the stance taken" });
			await waitFor(() => app.element?.querySelector("details[data-fold=abilities] [aria-pressed=true]"), { message: "the stance pressed" });
		} finally {
			await app.close();
			await combat.delete();
		}
	}, SLOW);

	it("F-202: Gear Prep's pick a Caliber higher is a button in the Intel Phase's picker (p39)", async () => {
		const was = setting("missionCaliber");
		await setSetting("missionCaliber", 3);
		await setIntelPhase(true);
		try {
			const intruder = await classAgent("Intruder", 1);
			// Charisma 10: a lower score's negative modifier takes a pick off the total (p221), leaving none.
			await intruder.update({ "system.attributes.cha.base": 10 });
			await waitFor(() => intruder.system.loadout?.raised?.allowed.length, { message: "Gear Prep's allowance" });
			const catalog = await gearPickerCatalog();
			// The Intruder's one pick at Level 1 is a Gear pick (its class table), so the raised pick is a Caliber IV gear entry.
			const entry = catalog.find((row) => row.category === "G" && Number(row.caliber) === 4);
			expect(entry, "a Caliber IV gear entry").toBeTruthy();
			const raised = missionPickState(intruder).stateOf(entry).buttons.find((button) => button.source === "up");
			expect(raised, "the button a Caliber higher").toBeTruthy();
			await chooseMissionGear(intruder, entry, raised);
			const item = await waitFor(() => intruder.items.find((each) => each.name === entry.name), { message: "the pick" });
			expect([item.system.pick.source, item.system.pick.mode]).toEqual(["mission", "up"]);
			expect(warningKeys(intruder)).not.toContain("spycraft.warnings.raisedPicksOver");
			expect(warningKeys(intruder)).not.toContain("spycraft.warnings.caliberOver");
			// Its one allowance is spent: a second Caliber IV entry has no such button.
			const other = catalog.find((row) => row !== entry && row.category === "G" && Number(row.caliber) === 4);
			expect(missionPickState(intruder).stateOf(other).buttons.some((button) => button.source === "up" && !button.pressed)).toBe(false);
		} finally {
			await setIntelPhase(false);
			await setSetting("missionCaliber", was);
		}
	}, SLOW);

	it("F-223: Gun-Fu's free final attack is a button on the Disarm card (p85)", async () => {
		releaseTargets();
		const agent = await agentWithGear([PISTOL]);
		const pistol = agent.items.find((item) => item.name === PISTOL);
		await pistol.update({ "system.ready": "drawn" });
		await agent.createEmbeddedDocuments("Item", [{ name: "Smoke Gun-Fu", type: "feat", system: { rules: [{ id: "disarm", kind: "effect", key: "gunFu", value: true }], waived: true } }]);
		await waitFor(() => agent.system.featEffects?.gunFu, { message: "Gun-Fu" });
		const npc = await makeActor("npc", { name: "Smoke shooter", prototypeToken: { actorLink: true }, system: { category: "special" } });
		const [glock] = await giveItems(npc, "weapons", [PISTOL]);
		await glock.update({ "system.ready": "drawn" });
		await viewScene([{ actor: agent, x: 5, y: 5 }, { actor: npc, x: 6, y: 5 }]);
		await tokensDrawn(agent, npc);
		tokenOf(npc).setTarget(true, { releaseOthers: true });
		const count = game.messages.size;
		await withDice(everyDie(18), () => attackFromSheet(agent, pistol, { action: "disarm", distance: 5 }));
		const contest = await newMessage(count, (message) => message.flags?.[SYSTEM_ID]?.contest?.kind === "disarm", "the Disarm contest");
		const sideCards = () => messagesSince(count).filter((message) => cardState(message)?.contest?.message === contest.id);
		await waitFor(() => sideCards().length === 1, { message: "the acting side's card" });
		await withDice(everyDie(3), async () => {
			await clickCard(contest, "[data-contest-action=roll][data-side=b]");
			await waitFor(() => sideCards().length === 2, { message: "the opponent's card" });
		});
		await clickCard(contest, "[data-contest-action=resolve]");
		const over = await waitFor(() => (game.messages.get(contest.id)?.flags?.[SYSTEM_ID]?.contest?.over ? game.messages.get(contest.id) : null), { message: "the contest over" });
		const state = over.flags[SYSTEM_ID].contest;
		const followUp = state.followUps?.find((entry) => entry.id === "gunFuFinal");
		expect(followUp, JSON.stringify(state.lines)).toBeTruthy();
		const taken = agent.items.get(followUp.weapon);
		expect(taken?.name, "the taken pistol").toBe(PISTOL);
		// A weapon taken in hand doesn't land anywhere (F-226).
		const lands = [loc("spycraft.disarm.landsAdjacent", { target: "@", weapon: "@" }), loc("spycraft.disarm.landsChoice", { target: "@", weapon: "@", actor: "@", squares: "@", direction: "@" })]
			.map((line) => line.split("@").filter(Boolean)[1]);
		expect(state.lines.filter((line) => lands.some((words) => line.includes(words))), "no landing line").toEqual([]);
		const before = game.messages.size;
		fillNext({});
		await clickCard(game.messages.get(over.id), "[data-contest-action=finalAttack]");
		const card = await newMessage(before, (message) => cardState(message)?.attack, "the final attack");
		expect(cardState(card).attack.finalFrom).toBe("feat");
		expect(cardState(card).weapon ?? cardState(card).attack.weapon).toBeTruthy();
		await waitFor(() => game.messages.get(over.id).flags[SYSTEM_ID].contest.followUps.every((entry) => entry.used), { message: "the follow-up used" });
		releaseTargets();
	}, SLOW);
});
