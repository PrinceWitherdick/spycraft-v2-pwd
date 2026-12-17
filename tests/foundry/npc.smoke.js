/**
 * NPCs (M6) in a live world: the sample NPCs imported from the pack, grades at the Threat Level,
 * qualities, XP, the stat block written out and read back in, skill checks, natural attacks and the
 * qualities played from the Combat tab; and the Classic sheet, the book's NPC/Animal Record Sheet (p495),
 * with the edit switch both sheets share.
 */
import { cardState } from "../../module/chat/check-card.js";
import { forgetBookText, setBookTextForTests } from "../../module/importer/book-text.js";
import { cardOutcome } from "../../module/rules/check-card.js";
import { countedGrades } from "../../module/rules/npc.js";
import { npcQualityLines, npcStatBlock } from "../../module/sheets/NpcSheet.js";
import { BOOK_TEXT_HOOK } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";
import { CLASSIC_NPC_SHEET, answerDialog, describe, expect, giveItems, importFromPack, it, makeActor, messagesSince, renderSheet, sceneWithTokens, stage, sweep, waitFor, withDefaultSheet } from "./harness.js";
import {
	change, click, clickCard, editToggle, everyDie, expectClassicDefault, find, expectNamesOnce, expectPairsLevel, expectPortraitTopLeft, WORKSHEET_BANNERS, expectScrollsUnsquashed, fight, fill, fillNext, flagOf, inked, loc, newMessage, onModern, openTab, pause,
	redraw, rendered, setEditMode, setSetting, setting, sheetOn, SLOW, tokenOf, tokensDrawn, withDice, withSetting
} from "./helpers.js";
import { PLAYER_ID, asPlayer } from "./player.js";
import { checkSheet, expectClean } from "./sheet-checks.js";

// ---- Helpers ----

/** The header menu's entries for this user, by action. */
const menuActions = (sheet) => [...sheet._headerControlButtons()].map((control) => control.action);

/** Whether the Stat block tab offers Import stat block (M189). */
const importShown = (sheet) => Boolean(sheet.element.querySelector("[data-action=importStatBlock]"));

/** Run the Stat block tab's Copy stat block and return what it put on the clipboard. */
async function copiedStatBlock(sheet) {
	find(sheet, "[data-action=copyStatBlock]");
	const clipboard = game.clipboard;
	const real = clipboard.copyPlainText;
	let copied = null;
	clipboard.copyPlainText = async (text) => { copied = text; };
	try {
		await sheet.options.actions.copyStatBlock.call(sheet);
	} finally {
		clipboard.copyPlainText = real;
	}
	expect(copied, "the copied stat block").toBeTruthy();
	return copied;
}

/** The sample NPCs' names. */
const sampleNames = () => game.packs.get(`${SYSTEM_ID}.npcs`).index.filter((row) => row.type === "npc").map((row) => row.name).sort();

/** An agent and an NPC on a scene, the agent targeted, as the NPC's GC would set up a scene. */
async function facingAgent(npcActor) {
	stage(`a scene with ${npcActor.name}`);
	const agent = await makeActor("agent", { prototypeToken: { actorLink: true } });
	await sceneWithTokens([agent, npcActor]);
	// Let the tokens finish drawing before targeting, or Foundry's target arrows have nothing to draw on.
	await tokensDrawn(agent, npcActor);
	tokenOf(agent).setTarget(true, { releaseOthers: true });
	return { agent, agentToken: tokenOf(agent), npcToken: tokenOf(npcActor), npc: tokenOf(npcActor).actor };
}

/**
 * The sample NPCs whose sheets are checked besides the Classic samples: a construct, a flier, a mastermind, a minion,
 * a swarm, a legless swimmer, a commander, a non-combatant and an undead construct (all 79 under --full).
 */
const SHEET_SAMPLES = ["Android", "Bat, Vampire", "Crime Lord", "Cyborg", "Rat", "Shark", "Special Forces Trooper", "Academic", "Zombie"];

/** The sample NPCs the Classic sheet is checked with: standard, special, animals and a construct. */
const CLASSIC_SAMPLES = ["Thug", "Hitman", "Werewolf", "Wolf", "Security Drone", "Giant Brute"];

/** A banner's own words, leaving out a box in it like Wealth's grade. */
const bannerText = (banner) => [...banner.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent).join("").trim();

/** The fields a locked Classic Record still shows: what the NPC has taken, typed in play, and the other-skill roll. */
const LIVE_FIELDS = "[name='system.sceneDamage'], [name='system.vitality.value'], [name='system.wounds.value'], [data-other-skill]";

/** The finite numbers every NPC should derive. */
function expectNumbers(actor) {
	const system = actor.system;
	const label = actor.name;
	for (const [what, value] of Object.entries({
		defense: system.defense.total, initiative: system.initiative.total, damageSave: system.damageSaveTotal,
		melee: system.attackBonus.melee, ranged: system.attackBonus.ranged, xp: system.xp.total, mission: system.xp.mission,
		fortitude: system.saves.fortitude.total, reflex: system.saves.reflex.total, will: system.saves.will.total,
		speed: system.speed, knowledge: system.knowledge, gcDie: system.gcDie, vitality: system.vitality.max, wounds: system.wounds.max
	})) expect(value, `${label} ${what}`).toBeFinite();
	expect(system.xp.total >= 0, `${label} XP not below 0`).toBeTruthy();
	for (const [key, skill] of Object.entries(system.skills)) {
		for (const bonus of skill.bonuses) expect(bonus.total, `${label} ${key}`).toBeFinite();
	}
}

// ---- Tests ----

describe("npc", () => {
	it("every sample NPC imports with finite numbers, and a spread of them with a clean sheet", async () => {
		const names = sampleNames();
		// 51 sample NPCs, 26 animals, the security drone and the vehicle crew member (p285, p291, p455–458).
		expect(names.length).toBe(79);
		const pack = game.packs.get(`${SYSTEM_ID}.npcs`);
		const sources = (await pack.getDocuments()).filter((document) => document.type === "npc");
		const actors = await Actor.implementation.createDocuments(sources.map((document) => document.toObject()));
		expect(actors.length).toBe(79);
		for (const actor of actors) expectNumbers(actor);
		// Every sheet is the same template; these reach the parts that differ (the Classic samples are checked below).
		for (const actor of sweep(actors, (entry) => SHEET_SAMPLES.includes(entry.name))) {
			stage(`${actor.name}'s sheet`);
			const sheet = await checkSheet(actor);
			await sheet.close({ animate: false });
		}
	}, { timeout: 480_000 });

	it("standard and special NPCs take damage differently", async () => {
		const thug = await importFromPack("npcs", "Thug");
		const hitman = await importFromPack("npcs", "Hitman");
		expect(thug.system.special).toBe(false);
		expect(thug.system.damageKind).toBe("standard");
		expect(thug.system.vitality.max).toBe(0);
		expect(hitman.system.special).toBe(true);
		expect(hitman.system.damageKind).toBe("special");
		expect(hitman.system.vitality.max).toBeGreaterThan(0);
		expect(hitman.system.wounds.max).toBeGreaterThan(0);
		// A special NPC counts ×4 toward the mission.
		expect(hitman.system.xp.mission).toBe(hitman.system.xp.total * 4);
		const combatTab = async (actor) => (await sheetOn(actor, "combat")).element.querySelector(".tab[data-tab=combat]");
		expect((await combatTab(thug)).textContent).toContain(game.i18n.localize("spycraft.npc.stats.damageSave"));
		expect((await combatTab(hitman)).textContent.includes(game.i18n.localize("spycraft.npc.stats.damageSave"))).toBe(false);
	});

	it("the Threat Level setting changes every NPC's numbers", async () => {
		await setSetting("threatLevel", 1);
		const thug = await importFromPack("npcs", "Thug");
		const hitman = await importFromPack("npcs", "Hitman");
		expect(thug.system.threatLevels.met).toBe(1);
		const low = { attack: thug.system.stats.attack, defense: thug.system.defense.total, vitality: hitman.system.vitality.max };
		const sheet = await sheetOn(thug, "combat");
		await setSetting("threatLevel", 15);
		await waitFor(() => thug.system.threatLevels.met === 15, { message: "the Thug to read Threat Level 15" });
		expect(thug.system.stats.attack).toBeGreaterThan(low.attack);
		expect(thug.system.defense.total).toBeGreaterThan(low.defense);
		expect(hitman.system.vitality.max).toBeGreaterThan(low.vitality);
		// An open sheet redraws with the new numbers.
		await waitFor(() => sheet.element.textContent.includes(game.i18n.format("spycraft.npc.usedLevel", { value: thug.system.threatLevels.used })),
			{ message: "the sheet to show the new level" });
		// A fixed Threat Level on the NPC wins over the mission's.
		await thug.update({ "system.threatLevel": 3 });
		expect(thug.system.threatLevels.met).toBe(3);
	});

	it("Tier and a grade picked on the sheet move the numbers", async () => {
		await setSetting("threatLevel", 8);
		const thug = await importFromPack("npcs", "Thug");
		const sheet = await sheetOn(thug, "build");
		// The Thug has its grades, so its sheet opens locked; the Classic sheet's grades are on its Record.
		await setEditMode(sheet, true);
		const grade = thug.system.grades.attack;
		const attack = thug.system.attackBonus.melee;
		const next = Math.min(10, grade + 3);
		fill(sheet.element, { "system.grades.attack": next });
		await waitFor(() => thug.system.grades.attack === next, { message: "the grade to save" });
		expect(thug.system.attackBonus.melee).toBeGreaterThan(attack);
		const used = thug.system.threatLevels.used;
		await thug.update({ "system.tier": 5 });
		expect(thug.system.threatLevels.used).toBeGreaterThan(used);
		expectClean(sheet.element, "the build tab");
	});

	// The book's stat block has no attributes line: every score is its start unless a superior or inferior attribute
	// moves it (p450, p453, p454), so a locked sheet shows the box only then. An animal's Int starts at 2 (p447).
	it("the Attributes box shows on a locked sheet only while a score is off its start", async () => {
		const npc = await makeActor("npc");
		const sheet = await sheetOn(npc, "build");
		const shown = () => [...sheet.element.querySelectorAll(".spycraft-heading")].some((heading) => heading.textContent.trim() === loc("spycraft.npc.attributes"));
		await setEditMode(sheet, false);
		await waitFor(() => !shown(), { message: "no Attributes box at the starting scores" });
		await npc.update({ "system.attributes.str.base": 14 });
		await waitFor(shown, { message: "the Attributes box with Str 14" });
		await npc.update({ "system.attributes.str.base": 10 });
		await waitFor(() => !shown(), { message: "the box gone with Str back at 10" });
		await setEditMode(sheet, true);
		await waitFor(shown, { message: "the box in edit mode" });
		await setEditMode(sheet, false);
		await npc.update({ "system.category": "animal" });
		await waitFor(() => npc.system.attributes.int.base === 2, { message: "the animal's Int at 2" });
		expect(shown(), "an animal's Int of 2 is its start").toBe(false);
		await npc.update({ "system.attributes.int.base": 4 });
		await waitFor(shown, { message: "the box with the animal's Int raised" });
		const lines = npcQualityLines(npc).map((line) => line.text);
		expect(lines.some((text) => text.includes(`${loc("spycraft.attributesAbbr.int")} 4`) && text.startsWith(loc("spycraft.npc.qualityNames.superiorAttribute").toLowerCase())), `superior, not inferior: ${lines.join("; ")}`).toBe(true);
	});

	// Feat and skilled are qualities (p449, p452), edited elsewhere: their rows name the entries, give the limit (5
	// feats, 3 skills for a standard NPC), and turn to the panel that edits them, the Classic Record's for skills.
	it("the Qualities rows for feats and skilled skills name them, give the limit and go to their panel", async () => {
		const npc = await makeActor("npc", {
			system: { skilled: ["athletics", "notice", "sneak", "bluff"].map((skill) => ({ skill, grade: 4, focus: "" })) }
		});
		await giveItems(npc, "feats", ["Iron Will"]);
		const sheet = await sheetOn(npc, "build");
		const row = (key) => [...sheet.element.querySelectorAll(".spycraft-tab.active .spycraft-npc-qualities__derived")]
			.find((tr) => tr.querySelector("th").textContent.trim() === loc(`spycraft.npc.qualityNames.${key}`));
		await waitFor(() => row("feat") && row("skilled"), { message: "the feat and skilled rows" });
		const feat = row("feat").textContent;
		expect(feat.includes("Iron Will") && feat.includes("1 of 5") && feat.includes("+2 XP"), feat).toBe(true);
		const skilled = row("skilled");
		expect(skilled.textContent.includes(`${loc("spycraft.skills.athletics")} IV`), skilled.textContent).toBe(true);
		expect(skilled.querySelector(".spycraft-warning-text")?.textContent.includes("4 of 3"), "four skills flagged over the standard NPC's 3").toBe(true);
		skilled.querySelector("[data-action=showEntries]").click();
		await waitFor(() => sheet.tabGroups.primary === "record", { message: "the Classic sheet turned to its Record for the skills" });
		await sheet.close({ animate: false });
		await onModern(npc);
		const modern = await sheetOn(npc, "build");
		await click(modern, ".spycraft-tab.active .spycraft-npc-qualities__derived [data-panel=skilled]");
		expect(modern.tabGroups.primary, "the Modern sheet's skilled panel is on the Stat block tab").toBe("build");
		await waitFor(() => document.activeElement === modern.element.querySelector("[data-entries=skilled] .spycraft-heading"), { message: "focus on the Skilled heading" });
	});

	it("qualities added on the sheet apply, and deleting them takes them back", async () => {
		const thug = await importFromPack("npcs", "Thug");
		const sheet = await sheetOn(thug, "build");
		await setEditMode(sheet, true);
		const speed = thug.system.speed;
		const xp = thug.system.xp.total;
		const add = async (key) => {
			const select = await waitFor(() => sheet.element.querySelector("[data-new-quality]"), { message: "the quality list" });
			select.value = key;
			await click(sheet.element, "[data-action=addQuality]");
			await waitFor(() => thug.system.qualities.some((entry) => entry.key === key), { message: `${key} to be added` });
		};
		await add("fleet");
		expect(thug.system.speed).toBe(speed + 10);
		expect(thug.system.xp.total).toBeGreaterThan(xp);
		await add("hulking");
		expect(thug.system.size).toBe("L");
		await add("damageReduction");
		expect(thug.system.dr).toBeGreaterThan(0);
		await waitFor(() => sheet.element.querySelectorAll("tr[data-index] [data-action=deleteQuality]").length >= 3, { message: "the rows" });
		expectClean(sheet.element, "the build tab with qualities");
		const index = thug.system.qualities.findIndex((entry) => entry.key === "fleet");
		await click(sheet.element, `tr[data-index="${index}"] [data-action=deleteQuality]`);
		await waitFor(() => !thug.system.qualities.some((entry) => entry.key === "fleet"), { message: "fleet to go" });
		expect(thug.system.speed).toBe(speed);
	});

	// A quality's hint is our description, or the GC's imported one (invented words here, never the book's), redrawn
	// when an import lands: in the Field tab's fold, in paragraphs, and on the Build tab's row.
	it("a quality's hint takes the imported text, its paragraphs kept", async () => {
		const npc = await onModern(await makeActor("npc", { name: "Smoke book NPC", system: { qualities: [{ key: "fleet", rank: 1, choice: "" }] } }));
		const sheet = await sheetOn(npc, "combat");
		const ours = game.i18n.localize("spycraft.npc.qualityHints.fleet");
		const fold = () => sheet.element.querySelector("details[data-keep-open^=\"quality:\"] .spycraft-list__more");
		try {
			await waitFor(() => fold()?.textContent.includes(ours), { message: "our words without an import" });

			stage("an import lands");
			Hooks.callAll(BOOK_TEXT_HOOK);
			// The hook forgets the loaded text at once; the sheet redraws a moment later, reading the stand-in.
			setBookTextForTests({}, { npcQualities: { fleet: "Stand-in words for a test.\n\nA second paragraph of them." } });
			await waitFor(() => fold()?.querySelectorAll("p").length === 2, { message: "the imported words, in two paragraphs" });
			expect(fold().textContent, "the imported words").toContain("Stand-in words for a test.");
			expect(fold().textContent, "our words gone").not.toContain(ours);
			expectClean(sheet.element, "the Field tab with the imported hint");

			stage("the Build tab's row");
			await openTab(sheet, "build");
			expect(sheet.element.querySelector(".tab[data-tab=build] [data-tooltip*=\"Stand-in words for a test\"]"), "the row's hint").toBeTruthy();
		} finally {
			forgetBookText();
		}
	});

	it("XP adds up and follows the GC's adjustment", async () => {
		for (const name of ["Thug", "Hitman", "Werewolf", "Zombie", "Giant Brute"]) {
			const actor = await importFromPack("npcs", name);
			const xp = actor.system.xp;
			expect(xp.total, `${name} XP`).toBeFinite();
			expect(xp.base, `${name} base`).toBeGreaterThan(0);
			const before = xp.total;
			await actor.update({ "system.xpAdjustment": Math.min(10, (actor.system.xpAdjustment ?? 0) + 2) });
			expect(actor.system.xp.total, `${name} adjusted`).toBe(before + 2);
			const sheet = await sheetOn(actor, "build");
			expect(sheet.element.textContent).toContain(String(actor.system.xp.total));
			await sheet.close({ animate: false });
		}
	});

	for (const name of ["Thug", "Giant Brute", "Femme Fatale", "Werewolf", "Special Forces Trooper", "Hitman"]) {
		it(`${name}'s stat block reads back into a blank NPC`, async () => {
			const original = await importFromPack("npcs", name);
			const source = await sheetOn(original, "build");
			const text = (await copiedStatBlock(source)).trim();
			expect(text).toContain(name);
			const copy = await makeActor("npc");
			const sheet = await sheetOn(copy, "build");
			// Import is on the Stat block tab, for an owner with the sheet unlocked (a blank NPC opens unlocked).
			await setEditMode(sheet, false);
			expect(importShown(sheet), "Import hidden locked").toBe(false);
			await setEditMode(sheet, true);
			expect(importShown(sheet), "Import shown unlocked").toBe(true);
			fillNext({ text });
			await sheet.options.actions.importStatBlock.call(sheet);
			await waitFor(() => copy.name === original.name, { message: "the import" });
			await waitFor(() => copy.items.size === original.items.filter((item) => ["feat", "talent", "specialty"].includes(item.type)).length,
				{ message: "the feats and origins" });
			expect(copy.system.category).toBe(original.system.category);
			// A stat block lists only the grades the NPC's type counts (p445); the rest go to the lowest grade, as the pack stores them (F-041).
			const counted = (actor) => Object.fromEntries(countedGrades(actor.system.category).map((key) => [key, actor.system.grades[key]]));
			expect(counted(copy)).toEqual(counted(original));
			expect(copy.system._source.grades, "every grade, the uncounted ones too").toEqual(original.system._source.grades);
			const entries = (actor) => actor.system.qualities.map(({ key, rank, choice }) => `${key}/${rank}/${choice}`).sort();
			expect(entries(copy)).toEqual(entries(original));
			const skilled = (actor) => actor.system.skilled.map(({ skill, grade, focus }) => `${skill}/${grade}/${focus}`).sort();
			expect(skilled(copy)).toEqual(skilled(original));
			const names = (actor) => actor.items.map((item) => item.name).sort();
			expect(names(copy)).toEqual(names(original));
			// The block prints the XP, so the import sets the group and the GC's adjustment that bring it back (F-041).
			expect(copy.system.xp.total, "the printed XP").toBe(original.system.xp.total);
			expect(copy.system.xp.mission, "the mission's XP").toBe(original.system.xp.mission);
			// A block doesn't say whether the NPC comes as a group: the setting that matches the printed XP with no
			// adjustment is taken first (importedXpFit), so a group whose adjustment stands in for its own vehicle comes
			// back as one person with none, the reward the same (the Special Forces Trooper).
			if (copy.system._source.group === original.system._source.group) expect(copy.system.xpAdjustment, "the adjustment").toBe(original.system.xpAdjustment);
			else expect(copy.system.xpAdjustment, "an exact match with the other group setting").toBe(0);
			if (original.system.category === "special") expect(copy.system._source.group, "a special NPC isn't a group").toBe(false);
			expect(npcStatBlock(copy).trim().length, "the copy's stat block").toBeGreaterThan(0);
		});
	}

	it("NPC skill checks roll from the NPC file's Field tab with Competence or the skilled grade", async () => {
		// The NPC file lists the skills on its Field tab (M205); the Classic sheet rolls from its Record (below).
		const thug = await onModern(await importFromPack("npcs", "Thug"));
		const sheet = await sheetOn(thug, "combat");
		const skill = Object.keys(thug.system.skills).find((key) => thug.system.skills[key].available && key === "athletics") ?? "notice";
		const count = game.messages.size;
		answerDialog(() => undefined);
		await click(sheet.element, `[data-action=rollSkill][data-skill="${skill}"]`);
		const card = await newMessage(count, (message) => cardState(message)?.skill === skill, "the skill check card");
		const state = cardState(card);
		expect(state.bonus).toBeFinite();
		// The ranks the card counts are the better of Competence and the skilled grade.
		expect(thug.system.skills[skill].ranks).toBe(Math.max(thug.system.stats.competence, thug.system.skills[skill].skilled ?? 0));
		expect(state.noCritical, "a standard NPC's threats stay threats").toBe(true);
		expectClean(await rendered(card), "the NPC's check card");
		expectClean(sheet.element, "the Field tab");
	});

	it("a natural attack becomes a weapon the Combat tab rolls", async () => {
		const brute = await importFromPack("npcs", "Giant Brute");
		const { npc } = await facingAgent(brute);
		const sheet = await sheetOn(npc, "build");
		await setEditMode(sheet, true);
		const index = npc.system.qualities.findIndex((entry) => entry.key === "naturalAttack");
		expect(index >= 0).toBeTruthy();
		await click(sheet.element, `tr[data-index="${index}"] [data-action=makeWeapon]`);
		const weapon = await waitFor(() => npc.items.find((item) => item.type === "weapon"), { message: "the claw weapon" });
		expect(weapon.system.category).toBe("unarmed");
		expect(weapon.system.damage).toBe("2d6");
		sheet.changeTab("combat", "primary", { force: true });
		const count = game.messages.size;
		answerDialog(() => undefined);
		await click(sheet.element, `[data-item-id="${weapon.id}"] [data-action=rollAttack]`);
		const card = await newMessage(count, (message) => cardState(message)?.attack, "the claw attack");
		const attack = cardState(card).attack;
		expect(attack.weapon.id).toBe(weapon.id);
		expect(attack.damage.formula).toContain("2d6");
		expect(cardState(card).noCritical, "a special NPC may crit").toBe(false);
		expectClean(await rendered(card), "the claw attack card");
	});

	it("a feral NPC rages once per combat", async () => {
		const werewolf = await importFromPack("npcs", "Werewolf");
		const { npc, agentToken, npcToken } = await facingAgent(werewolf);
		const combat = await fight([agentToken, npcToken]);
		await combat.startCombat();
		const sheet = await sheetOn(npc, "combat");
		await click(sheet.element, "[data-action=feral]");
		// The rage's status is set before its combat is written (feralRage, module/actions/npc-play.js): wait for both.
		await waitFor(() => npc.statuses.has("enraged") && npc.system.feralCombat === combat.id, { message: "the rage, marked for this combat" });
		await waitFor(() => sheet.element.querySelector("[data-action=feral]")?.disabled, { message: "the button to grey out" });
	});

	it("a fearsome NPC's presence calls for Will saves once a scene, and the GM applies a failure", async () => {
		const werewolf = await importFromPack("npcs", "Werewolf");
		const { npc, agent } = await facingAgent(werewolf);
		expect(npc.system.fearDc).toBeGreaterThan(10);
		const sheet = await sheetOn(npc, "combat");
		const count = game.messages.size;
		await withDice(everyDie(1), () => click(sheet.element, "[data-action=rollPresence][data-quality=fearsome]"));
		const save = await newMessage(count, (message) => cardState(message)?.save?.consequence?.type === "presence", "the Will save");
		expect(cardState(save).actor).toBe(agent.uuid);
		expect(cardState(save).dc).toBe(npc.system.fearDc);
		await waitFor(() => npc.system.presence.length === 1, { message: "the save recorded on the NPC" });
		await waitFor(() => cardOutcome(cardState(game.messages.get(save.id))).success !== null, { message: "the save's outcome" });
		if (cardOutcome(cardState(game.messages.get(save.id))).success === false) {
			await clickCard(save, "[data-check-action=resolve]");
			await waitFor(() => agent.statuses.has("frightened"), { message: "the agent to be frightened" });
		}
		// Fearsome asks once a scene.
		const again = game.messages.size;
		await click(sheet.element, "[data-action=rollPresence][data-quality=fearsome]");
		await pause();
		expect(messagesSince(again).some((message) => cardState(message)?.save)).toBe(false);
	});

	it("the GM promotes a standard NPC with 2 of the GC's dice", async () => {
		await setSetting("gcActionDice", 5);
		const thug = await importFromPack("npcs", "Thug");
		const sheet = await sheetOn(thug, "combat");
		await click(sheet.element, "[data-action=promote]");
		await waitFor(() => thug.system.promoted, { message: "the promotion" });
		expect(setting("gcActionDice")).toBe(3);
		expect(thug.system.damageKind).toBe("special");
		expect(thug.system.vitality.max).toBeGreaterThan(0);
		expect(thug.system.xp.perScene).toBeTruthy();
		await waitFor(() => !sheet.element.querySelector("[data-action=promote]"), { message: "Promote to go" });
		expectClean(sheet.element, "the promoted NPC's Combat tab");
	});

	it("spending Reputation adds a quarter of the cost to the XP", async () => {
		const hitman = await importFromPack("npcs", "Hitman");
		const sheet = await sheetOn(hitman, "combat");
		const xp = hitman.system.xp.total;
		fillNext({ label: "a favour", cost: 6 });
		await click(sheet.element, "[data-action=spendReputation]");
		await waitFor(() => hitman.system.reputationCosts.length === 1, { message: "the cost recorded" });
		expect(hitman.system.xp.total).toBe(xp + 2);
		await waitFor(() => sheet.element.querySelector("[data-action=deleteReputation]"), { message: "the cost's row" });
		expectClean(sheet.element, "the Combat tab with Reputation spent");
		await click(sheet.element, "[data-action=deleteReputation]");
		await waitFor(() => hitman.system.reputationCosts.length === 0, { message: "the cost removed" });
		expect(hitman.system.xp.total).toBe(xp);
	});

	it("a trained animal attacks on command, and a swarm hits automatically", async () => {
		const dog = await makeActor("npc", {
			name: "Smoke dog",
			system: {
				category: "animal",
				qualities: [{ key: "naturalAttack", rank: 2, choice: "bite" }, { key: "attackOnCommand", rank: 1, choice: "" }, { key: "swarm", rank: 1, choice: "" }]
			}
		});
		expect(dog.system.animal).toBe(true);
		const { npc, agent } = await facingAgent(dog);
		let sheet = await sheetOn(npc, "build");
		await setEditMode(sheet, true);
		await click(sheet.element, "tr[data-index=\"0\"] [data-action=makeWeapon]");
		const bite = await waitFor(() => npc.items.find((item) => item.type === "weapon"), { message: "the bite" });
		sheet = await sheetOn(npc, "combat");
		let count = game.messages.size;
		answerDialog(() => undefined);
		await click(sheet.element, "[data-action=command][data-quality=attackOnCommand]");
		const attack = await newMessage(count, (message) => cardState(message)?.attack, "the commanded attack");
		expect(cardState(attack).attack.weapon.id).toBe(bite.id);
		count = game.messages.size;
		fillNext({ squares: 5 });
		await click(sheet.element, "[data-action=swarm]");
		const damage = await newMessage(count, (message) => flagOf(message, "damage"), "the swarm's damage card");
		expect(flagOf(damage, "damage").target).toBe(agent.uuid);
		expect(flagOf(damage, "damage").formula, "5 squares double the damage").toMatch(/\*\s*2$/);
		expectClean(await rendered(damage), "the swarm's damage card");
		expectClean(sheet.element, "the animal's Combat tab");
	});

	it("a clumsy NPC's move is marked from the Combat tab in combat", async () => {
		const zombie = await importFromPack("npcs", "Zombie");
		const { npc, agentToken, npcToken } = await facingAgent(zombie);
		const combat = await fight([agentToken, npcToken], [20, 19]);
		await combat.startCombat();
		const sheet = await sheetOn(npc, "combat");
		await click(sheet.element, "[data-action=toggleMoved]");
		const combatant = combat.combatants.find((entry) => entry.tokenId === npcToken.id);
		await waitFor(() => combatant.system.moved > 0, { message: "the move to be marked" });
		// A standard construct makes an item's Damage save and breaks.
		expect(npc.system.construct).toBe(true);
		expect(npc.system.constructCondition).toBe("intact");
		await expectClean(sheet.element, "the Zombie's Combat tab");
	});

	it("an NPC with feats and an origin renders every tab after play", async () => {
		const trooper = await importFromPack("npcs", "Special Forces Trooper");
		await giveItems(trooper, "feats", (await game.packs.get(`${SYSTEM_ID}.feats`).getIndex()).contents[0].name);
		await trooper.update({ "system.stress": 3, "system.subdual": 2 });
		const sheet = await checkSheet(trooper);
		expect(await copiedStatBlock(sheet)).toContain("Special Forces Trooper");
	});

	it("the title bar's menu holds only core's entries, and the sheet holds ours (M189)", async () => {
		const ours = ["turnPanel", "healVitality", "healWounds", "boostDefense", "findImprovised", "drainLevel", "recoverLevel", "copyStatBlock", "importStatBlock"];
		const dice = (sheet) => [...sheet.element.querySelectorAll(":is(.spycraft-npc-play__dice, .spycraft-file-rail .spycraft-dice-tray__spend) [data-action]")].map((button) => button.dataset.action);
		const special = await makeActor("npc", { name: "Smoke Menu Special", system: { category: "special" } });
		await special.update({ "system.drained": 1 });
		const standard = await makeActor("npc", { name: "Smoke Menu Standard" });
		for (const sheetClass of Object.keys(CONFIG.Actor.sheetClasses.npc)) {
			const name = sheetClass.split(".").pop();
			for (const npc of [special, standard]) await npc.update({ "flags.core.sheetClass": sheetClass });
			const sheet = await renderSheet(special);
			const menu = menuActions(sheet);
			expect(ours.filter((action) => menu.includes(action)), `${name}: none of ours in the menu`).toEqual([]);
			expect((sheet.options.window.controls ?? []).filter((control) => String(control.label).startsWith("spycraft.")), `${name}: no system controls`).toEqual([]);
			await openTab(sheet, "combat");
			expect(dice(sheet), `${name}: a special, drained NPC's dice row`).toEqual(["healVitality", "healWounds", "boostDefense", "findImprovised", "drainLevel", "recoverLevel"]);
			await openTab(sheet, "build");
			expect(sheet.element.querySelectorAll("[data-action=copyStatBlock]").length, `${name}: one Copy stat block`).toBe(1);
			await sheet.close({ animate: false });
			const plain = await renderSheet(standard);
			await openTab(plain, "combat");
			expect(dice(plain), `${name}: a standard NPC's dice row`).toEqual(["healVitality", "boostDefense", "findImprovised", "drainLevel"]);
			await plain.close({ animate: false });
		}
	});

	it("a player sees only Find an improvised weapon in the dice row, and an observer only Copy stat block (M189)", async () => {
		if (typeof window.smokePlayer !== "function") return;
		const npc = await makeActor("npc", { name: "Smoke Player NPC", system: { category: "special" } });
		await npc.update({ "system.drained": 1 });
		const look = (id) => asPlayer(async (actorId) => {
			const { renderSheet: render } = await import(`/systems/${game.system.id}/tests/foundry/dom.js`);
			const sheet = await render(game.actors.get(actorId));
			const copy = sheet.element.querySelector("[data-action=copyStatBlock]");
			const seen = {
				dice: [...sheet.element.querySelectorAll(":is(.spycraft-npc-play__dice, .spycraft-file-rail .spycraft-dice-tray__spend) [data-action]")].map((button) => button.dataset.action),
				copy: Boolean(copy), copyEnabled: Boolean(copy && !copy.disabled),
				menu: [...sheet._headerControlButtons()].map((control) => control.action).filter(Boolean)
			};
			await sheet.close({ animate: false });
			return seen;
		}, id);
		const { OWNER, OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
		for (const [level, dice] of [[OWNER, ["findImprovised"]], [OBSERVER, []]]) {
			await npc.update({ [`ownership.${PLAYER_ID}`]: level });
			await waitFor(() => asPlayer((id) => game.actors.get(id)?.testUserPermission(game.user, "OBSERVER") ?? false, npc.id), { message: "the player to see the NPC" });
			const seen = await look(npc.id);
			expect(seen.dice, `level ${level}: the dice row`).toEqual(dice);
			expect(seen.copyEnabled, `level ${level}: Copy stat block works`).toBe(true);
			expect(seen.menu.filter((action) => ["healVitality", "boostDefense", "findImprovised", "copyStatBlock"].includes(action)), `level ${level}: the menu`).toEqual([]);
		}
	});

	it("at Limited ownership a player sees the NPC's name, picture and looks, never its stat block (F-024)", async () => {
		const npc = await makeActor("npc", { name: "Smoke Limited NPC", system: { appearance: "Grey suit, mirrored glasses" } });
		const { LIMITED, OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
		const look = (id) => asPlayer(async (actorId) => {
			const { renderSheet: render } = await import(`/systems/${game.system.id}/tests/foundry/dom.js`);
			const sheet = await render(game.actors.get(actorId));
			const seen = {
				limited: Boolean(sheet.element.querySelector(".spycraft-limited-view")),
				text: sheet.element.querySelector(".window-content")?.innerText ?? "",
				tabs: sheet.element.querySelectorAll(".tab[data-tab]").length
			};
			await sheet.close({ animate: false });
			return seen;
		}, id);
		await npc.update({ [`ownership.${PLAYER_ID}`]: LIMITED });
		await waitFor(() => asPlayer((id) => game.actors.get(id)?.testUserPermission(game.user, "LIMITED") ?? false, npc.id), { message: "the player to see the NPC" });
		const limited = await look(npc.id);
		expect(limited.limited, "the Limited view").toBe(true);
		expect(limited.tabs, "no tabs").toBe(0);
		expect(limited.text).toContain("Smoke Limited NPC");
		expect(limited.text).toContain("Grey suit");
		expect(limited.text, "no Defense").not.toContain(loc("spycraft.agent.defense"));
		await npc.update({ [`ownership.${PLAYER_ID}`]: OBSERVER });
		await waitFor(() => asPlayer((id) => game.actors.get(id)?.testUserPermission(game.user, "OBSERVER") ?? false, npc.id), { message: "the player to observe the NPC" });
		const observed = await look(npc.id);
		expect(observed.limited, "Observer sees the whole sheet").toBe(false);
		expect(observed.tabs).toBeGreaterThan(0);
		// The GC always does.
		const sheet = await renderSheet(npc);
		expect(sheet.element.querySelector(".spycraft-limited-view"), "the GC's sheet").toBeNull();
	});

	it("NPCs open the Classic sheet, the book's record sheet, in the suite's world, and Configure Sheet offers Modern", async () => {
		const npc = await makeActor("npc", { name: "Smoke Classic NPC" });
		const sheet = await expectClassicDefault(npc, ["record", "combat", "build", "disposition", "notes"], { blank: "NPC" });
		// The record sheet's boxes in its order (p495), each under an ink banner.
		const record = sheet.element.querySelector(".tab[data-tab=record]");
		expectPortraitTopLeft(record);
		const banners = [...record.querySelectorAll(WORKSHEET_BANNERS)];
		expect(banners.map(bannerText), "the boxes").toEqual([
			loc("spycraft.npc.record.title"), loc("spycraft.npc.record.statistics"), loc("spycraft.npc.record.skills"),
			loc("spycraft.npc.record.wealth"), loc("spycraft.npc.record.gear")
		]);
		for (const banner of banners) expect(inked(banner), `${bannerText(banner)} in ink`).toBe(true);
		expect(record.querySelectorAll("input[name='system.category']"), "Standard, Special and Animal").toHaveLength(3);
		// Locking it turns the fields to text, and the mode lasts through a redraw.
		await setEditMode(sheet, false);
		await sheet.render();
		await waitFor(() => !sheet.element.querySelector("input[name='name']"), { message: "still locked after a redraw" });
		expect(sheet.element.querySelector(".tab[data-tab=record] .spycraft-worksheet__name")?.textContent, "the name as text").toBe("Smoke Classic NPC");
		expectClean(sheet.element, "the Classic sheet");
	}, SLOW);

	it("the sample NPCs render clean on the Classic sheet, locked and unlocked, and some on Modern", async () => {
		// The NPC file: a standard NPC, a special one and an animal check it (every sample under --full).
		const onModernToo = new Set(sweep(CLASSIC_SAMPLES, (name) => ["Thug", "Hitman", "Wolf"].includes(name)));
		for (const name of CLASSIC_SAMPLES) {
			const actor = await importFromPack("npcs", name);
			const system = actor.system;
			const sheet = await checkSheet(actor);
			expect(sheet.constructor.name, `${name}'s sheet`).toBe("ClassicNpcSheet");
			expect(editToggle(sheet)?.checked, `${name} opens locked`).toBe(false);
			const record = await openTab(sheet, "record");
			expect(record.querySelector(`input:not(:is(${LIVE_FIELDS})), select:not(:is(${LIVE_FIELDS}))`), `${name} shows no build fields locked`).toBe(null);
			// What it has taken stays typed in play: vitality and wounds for a special NPC, the scene's damage otherwise.
			const health = system.special ? ["system.vitality.value", "system.wounds.value"] : ["system.sceneDamage"];
			for (const field of health) expect(record.querySelector(`[name='${field}']`), `${name}'s ${field}`).toBeTruthy();
			// Each box is ruled out to the paper form's lines.
			expect(record.querySelectorAll(".spycraft-npc-record__skills tbody tr").length, `${name}'s Skills lines`).toBeGreaterThan(5);
			expect(record.querySelectorAll(".spycraft-npc-record__gear tbody tr").length, `${name}'s Gear lines`).toBeGreaterThan(3);
			expect(record.querySelectorAll(".spycraft-npc-record__qualities tbody tr"), `${name}'s Qualities lines`).toHaveLength(2);
			expect(record.querySelectorAll(".spycraft-tick--on"), `${name}'s category ticked`).toHaveLength(1);
			await setEditMode(sheet, true);
			await checkSheet(actor);
			expect(sheet.element.querySelectorAll("[name^='system.grades.']"), `${name}'s grades, on the Record only`).toHaveLength(countedGrades(system.category).length);
			expectNamesOnce(sheet, `${name} unlocked`);
			await sheet.close({ animate: false });
			if (!onModernToo.has(name)) continue;
			// The Modern sheet, locked as text and then with its fields.
			await onModern(actor);
			const modern = await checkSheet(actor);
			expect(modern.constructor.name, `${name} on Modern`).toBe("ModernNpcSheet");
			expect(modern.element.querySelector(".tab[data-tab=build] input[type=number], .tab[data-tab=build] select"), `${name}'s Stat block locked`).toBe(null);
			await setEditMode(modern, true);
			await checkSheet(actor);
			expectNamesOnce(modern, `${name} on Modern`);
			await modern.close({ animate: false });
		}
	}, { timeout: 240_000 });

	it("the Classic sheet edits the record sheet's lines, and saves each field once", async () => {
		const thug = await importFromPack("npcs", "Thug");
		const sheet = await sheetOn(thug, "record");
		await setEditMode(sheet, true);
		const record = () => sheet.element.querySelector(".tab[data-tab=record]");
		change(record().querySelector("input[name='system.motivation']"), "Smoke greed");
		await waitFor(() => thug.system.motivation === "Smoke greed", { message: "the motivation" });
		change(record().querySelector("input[name='system.appearance']"), "Smoke scar");
		await waitFor(() => thug.system.appearance === "Smoke scar", { message: "the appearance" });
		const next = thug.system.grades.attack === 10 ? 9 : thug.system.grades.attack + 1;
		change(record().querySelector("select[name='system.grades.attack']"), next);
		await waitFor(() => thug.system.grades.attack === next, { message: "the Attack grade" });
		expect(typeof thug.system._source.grades.attack, "a grade saved as a number, not a list").toBe("number");
		// The Wealth grade is chosen in its banner.
		change(record().querySelector(".spycraft-heading select[name='system.grades.wealth']"), 3);
		await waitFor(() => thug.system.grades.wealth === 3, { message: "the Wealth grade" });
		// A skilled skill added, changed and removed on the Record.
		await click(sheet.element, ".tab[data-tab=record] [data-action=addSkilled]");
		await waitFor(() => thug.system.skilled.length === 1, { message: "the skilled skill" });
		change(await waitFor(() => record().querySelector("select[name='system.skilled.0.grade']"), { message: "its grade" }), 7);
		await waitFor(() => thug.system.skilled[0]?.grade === 7, { message: "its grade saved" });
		await click(sheet.element, ".tab[data-tab=record] tr[data-index='0'] [data-action=deleteSkilled]");
		await waitFor(() => thug.system.skilled.length === 0, { message: "the skilled skill removed" });
		// The category's boxes are radios on the Record.
		const special = record().querySelector("input[name='system.category'][value='special']");
		special.checked = true;
		special.dispatchEvent(new Event("change", { bubbles: true }));
		await waitFor(() => thug.system.category === "special", { message: "the category" });
		await waitFor(() => record().querySelector("[name='system.vitality.value']"), { message: "a special NPC's vitality" });
		expectNamesOnce(sheet, "the Thug unlocked");
		// Locked, the lines read as text.
		await setEditMode(sheet, false);
		expect(record().textContent, "the motivation").toContain("Smoke greed");
		expect(record().textContent, "the appearance").toContain("Smoke scar");
		expectClean(sheet.element, "the edited Record");
	}, SLOW);

	it("skills, other skills and Knowledge roll from the Classic Record", async () => {
		const hitman = await importFromPack("npcs", "Hitman");
		const sheet = await sheetOn(hitman, "record");
		const rolled = async (act, what) => {
			const count = game.messages.size;
			answerDialog(() => undefined);
			await act();
			return newMessage(count, (message) => cardState(message), what);
		};
		const skill = hitman.system.skilled[0].skill;
		const card = await rolled(() => click(sheet.element, `.tab[data-tab=record] [data-action=rollSkill][data-skill="${skill}"]`), "the skilled skill's card");
		expect(cardState(card).skill, "the skilled skill").toBe(skill);
		sheet.element.querySelector("[data-other-skill]").value = "notice";
		const other = await rolled(() => click(sheet.element, "[data-action=rollOtherSkill]"), "the other skill's card");
		expect(cardState(other).skill, "the skill picked").toBe("notice");
		const knowledge = await rolled(() => click(sheet.element, ".tab[data-tab=record] [data-action=rollKnowledge]"), "the Knowledge card");
		expect(cardState(knowledge).knowledge, "a Knowledge check").toBeTruthy();
		expectClean(await rendered(knowledge), "the Knowledge card");
	}, SLOW);

	it("the Classic NPC sheet's chips, boxes and ticks line up", async () => {
		for (const name of ["Hitman", "Thug"]) {
			const actor = await importFromPack("npcs", name);
			const sheet = await sheetOn(actor, "record");
			for (const on of [false, true]) {
				if (on) await setEditMode(sheet, true);
				const record = sheet.element.querySelector(".tab[data-tab=record]");
				expectPairsLevel(record);
				// Only the grades its category has show, a special NPC's Vitality/Wound Points in place of a Damage save; but
				// Damage Save Bonus always shows, as on the form, blank where the NPC has none.
				const lines = [...record.querySelectorAll(".spycraft-npc-record__stats > .spycraft-npc-record__line")];
				const keyOf = (line) => [...line.classList].find((cls) => cls.startsWith("spycraft-npc-record__stat--")).split("--")[1];
				const has = countedGrades(actor.system.category).filter((key) => key !== "wealth");
				const shown = lines.map(keyOf).filter((key) => !["sceneDamage", "tough"].includes(key));
				expect(shown.sort(), `${name}: the grades shown`).toEqual([...new Set([...has, "damageSave"])].sort());
				// Locked, a grade shows only what it gives; editing adds its grade picker. One it hasn't got is blank.
				for (const line of lines) {
					const graded = has.includes(keyOf(line));
					expect(line.querySelectorAll("select").length, `${name}: ${keyOf(line)}'s grade picker`).toBe(graded && on ? 1 : 0);
					if (keyOf(line) === "damageSave" && !graded) expect(line.textContent.trim(), `${name}: a blank Damage Save Bonus`).toBe("");
				}
				// As on the form, labels and lines, no chips or boxes; each figure sits on its label's baseline.
				expect(record.querySelectorAll(":is(.spycraft-npc-record__stats, .spycraft-npc-record__wealth) :is(.spycraft-chip, .spycraft-box)"), `${name}: no chips`).toHaveLength(0);
				for (const label of record.querySelectorAll(".spycraft-npc-record__lines > .spycraft-npc-record__label")) {
					const line = label.nextElementSibling;
					const figure = line.querySelector("input, select, span");
					const bottom = (element) => element.getBoundingClientRect().bottom;
					expect(Math.abs(bottom(label) - bottom(line)), `${name}: ${label.textContent.trim()} on its line`).toBeLessThan(6);
					expect(figure, `${name}: ${label.textContent.trim()} has a figure`).toBeTruthy();
				}
				// Each tick box sits on its label's capitals.
				for (const tick of record.querySelectorAll(".spycraft-tick-label")) {
					const box = tick.querySelector(".spycraft-tick, input").getBoundingClientRect();
					const text = tick.querySelector(":scope > span:last-child").getBoundingClientRect();
					expect(Math.abs((box.top + box.bottom) / 2 - (text.top + text.bottom) / 2), `${name}: ${tick.textContent.trim()} centred`).toBeLessThan(1);
				}
				// Buttons on a dropdown's row are as tall as the dropdown.
				for (const row of record.querySelectorAll(".spycraft-button-row:has(> select)")) {
					const select = row.querySelector(":scope > select").getBoundingClientRect();
					for (const button of row.querySelectorAll(":scope > button")) {
						const rect = button.getBoundingClientRect();
						expect(Math.abs(rect.height - select.height), `${name}: ${button.textContent.trim()} as tall as the dropdown`).toBeLessThan(1);
					}
				}
			}
			await sheet.close({ animate: false });
		}
	}, SLOW);

	it("a narrow Classic NPC sheet puts the name under its head and Statistics on more lines, never scrolling sideways", async () => {
		const hitman = await importFromPack("npcs", "Hitman");
		const sheet = await sheetOn(hitman, "record");
		const record = () => sheet.element.querySelector(".tab[data-tab=record]");
		const rowsOf = (selector) => new Set([...record().querySelectorAll(`${selector} > .spycraft-npc-record__label`)].map((label) => Math.round(label.getBoundingClientRect().top))).size;
		const nameBelowHead = () => {
			const head = record().querySelector(".spycraft-npc-record__name-row > th").getBoundingClientRect();
			return record().querySelector(".spycraft-npc-record__name").getBoundingClientRect().top >= head.bottom - 1;
		};
		for (const [width, statRows, below] of [[760, 2, false], [600, 4, true], [420, 7, true]]) {
			for (const on of [false, true]) {
				await setEditMode(sheet, on);
				sheet.setPosition({ width });
				// The narrow layout is the stylesheet's own, so it holds as soon as the window has its width.
				await waitFor(() => Math.round(sheet.element.getBoundingClientRect().width) === width, { message: `the sheet at ${width}px` });
				for (const part of [".spycraft-worksheet__identity", ".spycraft-npc-record__stats", ".spycraft-npc-record__wealth", ".spycraft-worksheet__top"]) {
					const element = record().querySelector(part);
					expect(element.scrollWidth - element.clientWidth, `${width}px${on ? ", editing" : ""}: ${part} fits`).toBeLessThan(2);
				}
				expect(record().scrollWidth - record().clientWidth, `${width}px: no sideways scroll`).toBeLessThan(2);
				expect(rowsOf(".spycraft-npc-record__stats"), `${width}px: Statistics' lines`).toBe(statRows);
				expect(nameBelowHead(), `${width}px: the name under its head`).toBe(below);
			}
		}
		await setEditMode(sheet, false);
		await sheet.close({ animate: false });
	}, SLOW);

	it("a short Classic NPC sheet scrolls its Record rather than squashing its boxes", async () => {
		const hitman = await importFromPack("npcs", "Hitman");
		await expectScrollsUnsquashed(await sheetOn(hitman, "record"), "record", 450);
	}, SLOW);
});

/** A roll's card after an act on the sheet, the roll dialog answered with its default. */
async function rolledFrom(act, what) {
	const count = game.messages.size;
	answerDialog(() => undefined);
	await act();
	return newMessage(count, (message) => cardState(message), what);
}

describe("npc file", () => {
	it("a new NPC opens the NPC file in a world that hasn't chosen, and Classic is one choice away (M207)", async () => {
		// The harness makes Classic the NPCs' default for the suite's run; this test lifts that and puts it back.
		const modern = `${SYSTEM_ID}.ModernNpcSheet`;
		await withDefaultSheet("npc", modern, async () => {
			const { defaultClass } = foundry.applications.apps.DocumentSheetConfig.getSheetClassesForSubType("Actor", "npc");
			expect(defaultClass, "the registered default").toBe(modern);
			const npc = await makeActor("npc", { name: "Smoke Default NPC" });
			const sheet = await renderSheet(npc);
			expect(sheet.constructor.name, "a new NPC's sheet").toBe("ModernNpcSheet");
			expect(editToggle(sheet)?.checked, "a blank NPC opens unlocked").toBe(true);
			await sheet.close({ animate: false });
			// Configure Sheet's choice for this NPC alone.
			await npc.update({ "flags.core.sheetClass": CLASSIC_NPC_SHEET });
			const classic = await renderSheet(npc);
			expect(classic.constructor.name, "Classic for this NPC").toBe("ClassicNpcSheet");
			await classic.close({ animate: false });
			expect(Object.keys(CONFIG.Actor.sheetClasses.npc).sort(), "Configure Sheet's choices").toEqual([CLASSIC_NPC_SHEET, modern]);
		});
	});

	it("an NPC put on Modern opens the NPC file in this browser's look, with four tabs (M203)", async () => {
		const npc = await onModern(await importFromPack("npcs", "Thug"));
		await withSetting("agentFileTheme", "paper", async () => {
			const sheet = await renderSheet(npc);
			expect(sheet.constructor.name).toBe("ModernNpcSheet");
			for (const name of ["spycraft-npc-modern", "spycraft-file-sheet", "spycraft-ops", "themed", "theme-light", "spycraft-ops--paper"]) {
				expect(sheet.element.classList.contains(name), name).toBe(true);
			}
			expect(sheet.element.dataset.opsMotion, "the ops motion set").toBeTruthy();
			expect([...sheet.element.querySelectorAll("nav.spycraft-tab-rail [data-tab]")].map((tab) => tab.dataset.tab), "the tabs").toEqual(["combat", "build", "disposition", "notes"]);
			expect(sheet.element.classList.contains("spycraft-file--field"), "the card full on the Field tab").toBe(true);
			await openTab(sheet, "build");
			expect(sheet.element.classList.contains("spycraft-file--field"), "the card a line on the Stat block tab").toBe(false);
			// The theme turns the open file without a redraw.
			const form = sheet.element.querySelector(".tab[data-tab=combat]");
			await setSetting("agentFileTheme", "terminal");
			await waitFor(() => sheet.element.classList.contains("theme-dark") && !sheet.element.classList.contains("spycraft-ops--paper"), { message: "the terminal look" });
			expect(sheet.element.querySelector(".tab[data-tab=combat]"), "no redraw").toBe(form);
			expectClean(sheet.element, "the NPC file");
		});
	});

	it("the rail's meters take +n and -n, the stamp follows the NPC's state, and a save rolls from its tile (M204)", async () => {
		const hitman = await onModern(await importFromPack("npcs", "Hitman"));
		const sheet = await renderSheet(hitman);
		const rail = () => sheet.element.querySelector(".spycraft-file-rail");
		const vitality = hitman.system.vitality.value;
		// The Hitman has 5 vitality.
		change(rail().querySelector("input[name='system.vitality.value']"), "-3");
		await waitFor(() => hitman.system.vitality.value === vitality - 3, { message: "3 vitality off" });
		await waitFor(() => rail().querySelector("[role=meter]")?.getAttribute("aria-valuenow") === String(hitman.system.vitality.value), { message: "the meter follows" });
		const stamp = () => sheet.element.querySelector(".spycraft-file-card__stamp")?.textContent.trim() ?? "";
		expect(stamp(), "no stamp in good standing").toBe("");
		await hitman.update(hitman.system.healthUpdate("wounds", 0));
		await waitFor(() => stamp() === loc("spycraft.agent.file.stamp.critical"), { message: "Critical at 0 wounds" });
		await hitman.toggleStatusEffect("dead", { active: true });
		await waitFor(() => stamp() === loc("spycraft.agent.file.stamp.deceased"), { message: "Deceased once dead" });
		await hitman.toggleStatusEffect("dead", { active: false });
		const card = await rolledFrom(() => click(sheet.element, ".spycraft-file-rail [data-action=rollSave][data-save=will]"), "the Will save");
		expect(cardState(card).save, "a save's card").toBeTruthy();
		for (const on of [false, true]) {
			await setEditMode(sheet, on);
			expectNamesOnce(sheet, `the Hitman ${on ? "unlocked" : "locked"}`);
		}
		await setEditMode(sheet, false);
		// A standard NPC's rail has its damage this scene, which takes +3, and no vitality.
		const thug = await onModern(await importFromPack("npcs", "Thug"));
		const plain = await renderSheet(thug);
		const railOf = plain.element.querySelector(".spycraft-file-rail");
		expect(railOf.querySelector("[name='system.vitality.value']"), "no vitality on a standard NPC").toBe(null);
		const damage = thug.system.sceneDamage;
		change(railOf.querySelector("input[name='system.sceneDamage']"), "+3");
		await waitFor(() => thug.system.sceneDamage === damage + 3, { message: "3 damage this scene" });
		expectClean(plain.element, "the Thug's file");
	});

	it("a condition picked on the rail shows there, and an observer's fields are off while Copy stat block works (M204)", async () => {
		const hitman = await onModern(await importFromPack("npcs", "Hitman"));
		const sheet = await renderSheet(hitman);
		const { addStatus } = await import("../../module/actions/conditions.js");
		await addStatus(hitman, "fatigued", { swap: false });
		await waitFor(() => sheet.element.querySelector(".spycraft-file-rail [data-condition=fatigued]"), { message: "the condition on the rail" });
		if (typeof window.smokePlayer !== "function") return;
		const { OBSERVER } = CONST.DOCUMENT_OWNERSHIP_LEVELS;
		await hitman.update({ [`ownership.${PLAYER_ID}`]: OBSERVER });
		await waitFor(() => asPlayer((id) => game.actors.get(id)?.testUserPermission(game.user, "OBSERVER") ?? false, hitman.id), { message: "the player to see the NPC" });
		const seen = await asPlayer(async (actorId) => {
			const { renderSheet: render } = await import(`/systems/${game.system.id}/tests/foundry/dom.js`);
			const file = await render(game.actors.get(actorId));
			const meter = file.element.querySelector(".spycraft-file-rail input[name='system.vitality.value']");
			file.changeTab("build", "primary", { force: true });
			const copy = file.element.querySelector("[data-action=copyStatBlock]");
			const result = { name: file.constructor.name, meterOff: Boolean(meter?.disabled), copyOn: Boolean(copy && !copy.disabled) };
			await file.close({ animate: false });
			return result;
		}, hitman.id);
		expect(seen, "the observer's NPC file").toEqual({ name: "ModernNpcSheet", meterOff: true, copyOn: true });
	});

	it("the Field tab attacks from a weapon row and unarmed, and reloads (M205)", async () => {
		const { PISTOL } = await import("./helpers.js");
		await setSetting("npcAmmo", true);
		try {
			const hitman = await onModern(await importFromPack("npcs", "Hitman"));
			const [pistol] = await giveItems(hitman, "weapons", PISTOL);
			const { npc } = await facingAgent(hitman);
			const sheet = await sheetOn(npc, "combat");
			const row = await waitFor(() => sheet.element.querySelector(`.spycraft-weapon-card[data-item-id="${pistol.id}"]`), { message: "the pistol's row" });
			const card = await rolledFrom(() => click(row, "[data-action=rollAttack]"), "the pistol's attack");
			expect(cardState(card).attack?.weapon?.id, "the pistol's attack").toBe(pistol.id);
			const unarmed = await rolledFrom(() => click(sheet.element, ".spycraft-weapon-card--unarmed [data-action=rollAttack]"), "the unarmed attack");
			expect(cardState(unarmed).attack, "an unarmed attack").toBeTruthy();
			const reload = await waitFor(() => sheet.element.querySelector(`.spycraft-weapon-card[data-item-id="${pistol.id}"] [data-action=reloadWeapon]`), { message: "Reload" });
			expect(sheet.element.querySelector(`.spycraft-weapon-card[data-item-id="${pistol.id}"] .spycraft-weapon-card__shots`), "the shots shown").toBeTruthy();
			expect(reload.disabled, "Reload pressable").toBe(false);
			expectClean(sheet.element, "the Field tab's attacks");
		} finally {
			await setSetting("npcAmmo", false);
		}
	});

	it("the Field tab's skills roll by name and pill, filter and search across a redraw, and Knowledge rolls (M205)", async () => {
		const hitman = await onModern(await importFromPack("npcs", "Hitman"));
		const sheet = await sheetOn(hitman, "combat");
		const skills = () => sheet.element.querySelector(".spycraft-field__skills");
		const skill = hitman.system.skilled[0].skill;
		const byName = await rolledFrom(() => click(skills(), `.spycraft-skill-name[data-action=rollSkill][data-skill="${skill}"]`), "the skill by name");
		expect(cardState(byName).skill).toBe(skill);
		const byPill = await rolledFrom(() => click(skills(), `.spycraft-skills__pills [data-action=rollSkill][data-skill="${skill}"]`), "the skill by its pill");
		expect(cardState(byPill).skill).toBe(skill);
		const knowledge = await rolledFrom(() => click(skills(), ".spycraft-skill-name[data-action=rollKnowledge]"), "the Knowledge check");
		expect(cardState(knowledge).knowledge, "a Knowledge check").toBeTruthy();
		const shown = () => [...skills().querySelectorAll(".spycraft-list__row[data-search]")].filter((row) => !row.hidden);
		const available = Object.values(hitman.system.skills).filter((entry) => entry.available).length;
		expect(shown().length, "All: every skill it can use, and Knowledge").toBe(available + 1);
		skills().querySelector("[data-skill-filter=skilled]").click();
		const skilledCount = new Set(hitman.system.skilled.map((entry) => entry.skill)).size;
		expect(shown().length, "Skilled: its skilled skills, and Knowledge").toBe(skilledCount + 1);
		const search = skills().querySelector("input[data-skill-search]");
		search.value = loc(`spycraft.skills.${skill}`).slice(0, 4);
		search.dispatchEvent(new Event("input", { bubbles: true }));
		const narrowed = shown().length;
		expect(narrowed, "the search narrows").toBeLessThanOrEqual(skilledCount + 1);
		expect(narrowed, "the search keeps the skill").toBeGreaterThan(0);
		// A redraw keeps both.
		const stress = hitman.system.stress;
		await redraw(sheet, () => hitman.update({ "system.stress": stress + 1 }));
		expect(skills().querySelector("[data-skill-filter=skilled]").getAttribute("aria-pressed"), "Skilled kept").toBe("true");
		expect(skills().querySelector("input[data-skill-search]").value, "the search kept").toBe(search.value);
		expect(shown().length, "the rows kept").toBe(narrowed);
		// An animal makes no Knowledge check.
		const wolf = await onModern(await importFromPack("npcs", "Wolf"));
		const animal = await sheetOn(wolf, "combat");
		expect(animal.element.querySelector("[data-action=rollKnowledge]"), "no Knowledge row on an animal").toBe(null);
		expectClean(animal.element, "the Wolf's file");
	});

	it("the Field tab's actions: a feat's stance switches on, a trained animal's command and a feral rage act (M205)", async () => {
		const { giveFeats } = await import("./helpers.js");
		const hitman = await onModern(await importFromPack("npcs", "Hitman"));
		await giveFeats(hitman, ["Vital Points Basics"]);
		const stance = await waitFor(() => hitman.system.rules.find((rule) => rule.kind === "stance"), { message: "the feat's stance" });
		const sheet = await sheetOn(hitman, "combat");
		const toggle = await waitFor(() => sheet.element.querySelector(`.spycraft-file-actions [data-action=featStance][data-ref="${stance.ref}"]`), { message: "the stance's switch" });
		expect(toggle.getAttribute("aria-pressed")).toBe("false");
		toggle.click();
		await waitFor(() => hitman.system.stance === stance.ref, { message: "the stance taken" });
		await waitFor(() => sheet.element.querySelector(`.spycraft-file-actions [data-action=featStance][data-ref="${stance.ref}"]`)?.getAttribute("aria-pressed") === "true", { message: "the switch on" });
		// The feral Werewolf's Rage, on its file.
		const werewolf = await onModern(await importFromPack("npcs", "Werewolf"));
		const { npc, agentToken, npcToken } = await facingAgent(werewolf);
		const combat = await fight([agentToken, npcToken]);
		await combat.startCombat();
		const feral = await sheetOn(npc, "combat");
		await click(feral.element, ".spycraft-file-actions [data-action=feral]");
		await waitFor(() => npc.statuses.has("enraged") && npc.system.feralCombat === combat.id, { message: "the rage, marked for this combat" });
		await waitFor(() => feral.element.querySelector(".spycraft-file-actions [data-action=feral]")?.disabled, { message: "the button to grey out" });
		// A trained animal's commands are rows of their own.
		const wolf = await onModern(await importFromPack("npcs", "Wolf"));
		await wolf.update({ "system.qualities": [...wolf.system._source.qualities, { key: "guardOnCommand", rank: 1, choice: "" }] });
		const animal = await sheetOn(wolf, "combat");
		expect(animal.element.querySelector(".spycraft-file-actions [data-action=command][data-quality=guardOnCommand]"), "the command's row").toBeTruthy();
	});

	it("the Stat block and Disposition tabs work under the file: Import unlocked only, a disposition chosen, an actor dropped (M206)", async () => {
		const npc = await onModern(await importFromPack("npcs", "Thug"));
		const sheet = await sheetOn(npc, "build");
		await setEditMode(sheet, false);
		expect(importShown(sheet), "Import hidden locked").toBe(false);
		expect(sheet.element.querySelector(".tab[data-tab=combat] :is(input, select)[name^='system.grades.']"), "no build fields on the Field tab").toBe(null);
		await setEditMode(sheet, true);
		expect(importShown(sheet), "Import shown unlocked").toBe(true);
		expectNamesOnce(sheet, "the NPC file unlocked");
		// Motivation and appearance are fields on the Disposition tab alone.
		for (const name of ["system.motivation", "system.appearance"]) {
			expect([...sheet.element.querySelectorAll(`[name='${name}']`)].map((field) => field.closest(".tab")?.dataset.tab), name).toEqual(["disposition"]);
		}
		await setEditMode(sheet, false);
		await openTab(sheet, "combat");
		// An agent dropped on the file joins those the NPC feels about, and the file turns to its Disposition tab.
		const agent = await makeActor("agent", { name: "Smoke File Ally" });
		await sheet._onDropActor(new DragEvent("drop"), agent);
		await waitFor(() => sheet.tabGroups.primary === "disposition", { message: "the Disposition tab" });
		const select = await waitFor(() => sheet.element.querySelector(`[data-agent-id="${agent.id}"] select[data-disposition]`), { message: "the agent's row" });
		change(select, "friendly");
		await waitFor(() => npc.system.dispositionToward(agent.id) === "friendly", { message: "the grade chosen" });
		expectClean(sheet.element, "the NPC file's Disposition tab");
	});

	it("an opened quality fold stays open across a redraw (M205)", async () => {
		const werewolf = await onModern(await importFromPack("npcs", "Werewolf"));
		const sheet = await sheetOn(werewolf, "combat");
		const fold = await waitFor(() => sheet.element.querySelector(".tab[data-tab=combat] details[data-keep-open^='quality:']"), { message: "a quality's fold" });
		const key = fold.dataset.keepOpen;
		fold.open = true;
		await waitFor(() => fold.open, { message: "the fold open" });
		await pause(50);
		await redraw(sheet, () => werewolf.update({ "system.stress": werewolf.system.stress + 1 }));
		expect(sheet.element.querySelector(`details[data-keep-open="${key}"]`)?.open, "still open").toBe(true);
	});
});
