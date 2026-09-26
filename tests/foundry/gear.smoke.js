/**
 * Gear (milestone M4): the Gear tab's mission picks against the class codes and Charisma, the
 * Reserve, upgrade trades, split and traded-down picks, Common Items and Possessions; worn armor on
 * Defense, Speed, the armor check penalty and Reflex; weight and load; Request and Gear checks; and
 * the GC panel's new mission, Caliber rise and end of mission. Items come from the compendiums.
 */
import { SYSTEM_ID } from "../../module/system-id.js";
import { grantCaliberRise } from "../../module/actions/gear.js";
import { previewCheck } from "../../module/actions/check.js";
import { answerDialog, describe, expect, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { checkSheet, expectClean } from "./sheet-checks.js";

const setting = (key) => game.settings.get(SYSTEM_ID, key);
const setSetting = (key, value) => game.settings.set(SYSTEM_ID, key, value);

/** Run the body with the next dice fixed, each entry [face, sides]; random again once they run out. */
async function withDice(faces, body) {
	const original = CONFIG.Dice.randomUniform;
	const queue = [...faces];
	CONFIG.Dice.randomUniform = () => {
		const next = queue.shift();
		return next ? 1 - ((next[0] - 0.5) / next[1]) : original();
	};
	try {
		return await body();
	} finally {
		CONFIG.Dice.randomUniform = original;
	}
}

/** Answer the next dialog by filling named fields, then pressing its default button (or `action`). */
function fillNext(values = {}, action) {
	answerDialog((_dialog, element) => {
		for (const [name, value] of Object.entries(values)) {
			const field = element.querySelector(`[name="${name}"]`);
			if (!field) throw new Error(`the dialog has no ${name} field`);
			if (field.type === "checkbox") field.checked = Boolean(value);
			else field.value = String(value);
		}
		return action;
	});
}

/**
 * A Soldier agent (Soldier 1 picks 1W; Soldier 3 picks 1W, 1S, p51) with Wisdom 12, so one
 * Reserve pick or Item may be held back (p221).
 */
async function soldier({ levels = 3, cha = 10, str = 14, allegiance = "faction", dice = 3, name } = {}) {
	const scores = { str, dex: 12, con: 12, int: 10, wis: 12, cha };
	const actor = await makeActor("agent", {
		...(name ? { name } : {}),
		system: { attributes: Object.fromEntries(Object.entries(scores).map(([key, base]) => [key, { base, bonus: 0 }])), allegiance }
	});
	const [cls] = await giveItems(actor, "classes", "Soldier");
	await actor.update({
		"system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })),
		"system.actionDice.value": dice
	});
	return actor;
}

/** One element in the sheet, failing the test if it isn't there. */
function find(sheet, selector) {
	const element = sheet.element.querySelector(selector);
	expect(element, `the sheet's ${selector}`).toBeTruthy();
	return element;
}

/** Type a value into a field and let it submit. */
function type(element, value) {
	if (element.type === "checkbox") element.checked = Boolean(value);
	else element.value = String(value);
	element.dispatchEvent(new Event("change", { bubbles: true }));
}

const parts = (sheet) => [...sheet.element.querySelectorAll("[data-application-part]")];

/** Wait for the sheet to draw again after an update, and for any render still queued to finish. */
async function redraw(sheet, act) {
	for (const part of parts(sheet)) part.dataset.smokeStale = "1";
	await act();
	await waitFor(() => sheet.rendered && !sheet.element.querySelector("[data-application-part][data-smoke-stale]"), { message: "the sheet to redraw", timeout: 15_000 });
	let drawn = parts(sheet);
	for (;;) {
		await new Promise((resolve) => setTimeout(resolve, 150));
		const now = parts(sheet);
		if (now.length === drawn.length && now.every((part, index) => part === drawn[index])) return;
		drawn = now;
	}
}

/** Open the agent's sheet on the Gear tab. */
async function gearTab(actor) {
	const sheet = await renderSheet(actor);
	sheet.changeTab("gear", "primary", { force: true });
	await waitFor(() => sheet.element.querySelector(".tab[data-tab=gear].active"), { message: "the Gear tab" });
	return sheet;
}

/** An inventory row's control for an owned item. */
const rowField = (sheet, item, field) => find(sheet, `.spycraft-inventory [data-item-id="${item.id}"] [data-item-field="${field}"]`);

/** The picks row of a category on the Gear tab. */
const categoryRow = (sheet, letter) => find(sheet, `input[name='system.gear.reserve.picks.${letter}']`).closest("tr");

const category = (actor, letter) => actor.system.loadout.picks.categories.find((entry) => entry.key === letter);
const warningKeys = (actor) => actor.system.warnings.map((warning) => warning.key);

describe("gear", () => {
	it("counts mission picks against the class codes on the Gear tab", async () => {
		const actor = await soldier({ levels: 3 });
		expect(actor.system.gearPicks).toBeTruthy();
		expect(category(actor, "W").class).toBe(1);
		expect(category(actor, "S").class).toBe(1);
		const [pistol, glock] = await giveItems(actor, "weapons", ["Beretta 92, 9mm P", "Glock 17, 9mm P"]);
		const sheet = await gearTab(actor);
		await redraw(sheet, () => type(rowField(sheet, pistol, "system.pick.source"), "mission"));
		expect(actor.items.get(pistol.id).system.pick.source).toBe("mission");
		expect(category(actor, "W").spent).toBe(1);
		expect(actor.system.loadout.picks.over).toBe(false);
		expect(categoryRow(sheet, "W").classList.contains("spycraft-row--bad")).toBe(false);

		// A second Weapon pick is one more than Soldier 3 gives, and a Faction agent's Charisma can't cover Weapons.
		await redraw(sheet, () => type(rowField(sheet, glock, "system.pick.source"), "mission"));
		expect(category(actor, "W").over).toBe(1);
		expect(warningKeys(actor)).toContain("spycraft.warnings.picksOver");
		expect(categoryRow(sheet, "W").classList.contains("spycraft-row--bad")).toBe(true);
		expect(find(sheet, ".tab[data-tab=gear] .spycraft-heading .spycraft-hint--bad"), "the total marked over").toBeTruthy();
		expectClean(find(sheet, ".tab[data-tab=gear]"), "the Gear tab");
	});

	it("adds Charisma picks from the allegiance's categories", async () => {
		const actor = await soldier({ levels: 1, cha: 14 });
		await giveItems(actor, "weapons", ["Beretta 92, 9mm P", "Glock 17, 9mm P"]);
		for (const item of actor.items.filter((entry) => entry.type === "weapon")) await item.update({ "system.pick.source": "mission" });
		// +2 Charisma: 2 more picks, but a Faction agent's come from Gadgets, Tradecraft, Vehicles and Resources (p221).
		expect(actor.system.loadout.picks.charisma.bonus).toBe(2);
		expect(actor.system.loadout.picks.total.allowed).toBe(3);
		expect(category(actor, "W").over).toBe(1);
		const sheet = await gearTab(actor);
		expect(find(sheet, ".tab[data-tab=gear]").innerText).toContain(game.i18n.localize("spycraft.gearCategories.G"));
		// A Freelancer's may be Weapons.
		await redraw(sheet, () => actor.update({ "system.allegiance": "freelance" }));
		expect(category(actor, "W").charisma).toBe(1);
		expect(category(actor, "W").over).toBe(0);
		expect(actor.system.loadout.picks.over).toBe(false);
		expect(find(sheet, `input[name='system.gear.reserve.picks.W']`).closest("tr").innerText).toContain("+1");
		// −1 Charisma takes a pick away instead.
		await actor.update({ "system.attributes.cha.base": 8 });
		expect(actor.system.loadout.picks.charisma.penalty).toBe(1);
		expect(actor.system.loadout.picks.total.allowed).toBe(0);
	});

	it("wears armor, which changes Defense, Speed, the armor check penalty and Reflex", async () => {
		const actor = await soldier({ levels: 1 });
		const before = { defense: actor.system.defense.total, speed: actor.system.speed, reflex: actor.system.saves.reflex.total };
		const [armor] = await giveItems(actor, "armor", "Hobbyist’s armor");
		expect(actor.system.defense.total, "not worn yet").toBe(before.defense);
		const sheet = await gearTab(actor);
		// Hobbyist's armor (Table 4.13): DR 4/1, Defense −4, ACP −3, Speed −10 ft.
		await redraw(sheet, () => type(rowField(sheet, armor, "system.worn"), true));
		const system = actor.system;
		expect(system.defense.armor).toBe(-4);
		expect(system.defense.total).toBe(before.defense - 4);
		expect(system.speed).toBe(before.speed - 10);
		expect(system.armorCheckPenalty).toBe(-3);
		expect(system.saves.reflex.armor).toBe(-3);
		expect(system.saves.reflex.total).toBe(before.reflex - 3);
		expect(system.loadout.protection.dr).toEqual({ melee: 4, ranged: 1 });
		expect(system.loadout.protection.armorType).toBe("M");
		expect(find(sheet, ".tab[data-tab=gear] .spycraft-facts").innerText).toContain("4/1");
		sheet.changeTab("main", "primary", { force: true });
		expect(find(sheet, `.spycraft-armor tr[data-item-id="${armor.id}"]`)).toBeTruthy();

		// A shield's Defense bonus adds (p286); two suits of armor at once are flagged.
		const [shield] = await giveItems(actor, "armor", "Shield, hobbyist’s");
		await shield.update({ "system.worn": true });
		expect(actor.system.defense.armor).toBe(-3);
		const [second] = await giveItems(actor, "armor", "Tactical vest");
		await second.update({ "system.worn": true });
		expect(warningKeys(actor)).toContain("spycraft.warnings.wornTwice");

		sheet.changeTab("gear", "primary", { force: true });
		await redraw(sheet, async () => {
			await second.update({ "system.worn": false });
			await shield.update({ "system.worn": false });
		});
		await redraw(sheet, () => type(rowField(sheet, armor, "system.worn"), false));
		expect(actor.system.defense.total).toBe(before.defense);
		expect(actor.system.speed).toBe(before.speed);
		expect(actor.system.armorCheckPenalty).toBe(0);
	});

	it("works out the load from what's carried", async () => {
		const actor = await soldier({ levels: 1, str: 10 });
		const [suit] = await giveItems(actor, "armor", "Diving hardsuit (sealed)");
		expect(actor.system.loadout.carrying.weight).toBe(1140);
		expect(actor.system.loadout.carrying.load).toBe("overloaded");
		expect(actor.system.speed, "an overloaded agent can't move").toBe(0);
		expect(warningKeys(actor)).toContain("spycraft.warnings.encumbered");
		const sheet = await gearTab(actor);
		expect(find(sheet, ".spycraft-load--current")).toBeTruthy();
		// Left behind, it weighs nothing.
		await redraw(sheet, () => type(rowField(sheet, suit, "system.carried"), false));
		expect(actor.system.loadout.carrying.weight).toBe(0);
		expect(actor.system.loadout.carrying.load).toBe("light");
		expect(actor.system.speed).toBe(30);
		expectClean(find(sheet, ".tab[data-tab=gear]"), "the Gear tab");
	});

	it("uses the best kit for the checks that need it", async () => {
		const actor = await soldier({ levels: 1 });
		// Appraise (Analysis) has the Gear tag and wants an Appraisal Kit: −4 without one (p103).
		const bare = previewCheck(actor, "analysis", "appraise", "int").bonus;
		await giveItems(actor, "gear", ["Appraisal Kit I"]);
		expect(actor.system.loadout.kits["Appraisal Kit"]).toBe(1);
		expect(previewCheck(actor, "analysis", "appraise", "int").bonus).toBe(bare + 4);
		await giveItems(actor, "gear", ["Appraisal Kit III"]);
		expect(actor.system.loadout.kits["Appraisal Kit"]).toBe(3);
		// Grade III: +1 gear bonus (p215).
		expect(previewCheck(actor, "analysis", "appraise", "int").bonus).toBe(bare + 5);
		const sheet = await gearTab(actor);
		const kit = actor.items.find((item) => item.name === "Appraisal Kit III");
		expect(find(sheet, `.spycraft-inventory [data-item-id="${kit.id}"]`).innerText).toContain("III");
	});

	it("makes a Request check from the Reserve", async () => {
		await setSetting("missionCaliber", 2);
		const actor = await soldier({ levels: 1, dice: 3 });
		const sheet = await gearTab(actor);
		await redraw(sheet, () => type(find(sheet, "input[name='system.gear.reserve.picks.W']"), 1));
		expect(actor.system.gear.reserve.picks.W).toBe(1);
		expect(actor.system.loadout.reserve.held).toBe(1);
		const count = game.messages.size;
		fillNext({ caliber: 2, diceSpent: 2 });
		await withDice([[18, 20]], async () => {
			find(sheet, "[data-action=requestCheck]").click();
			await waitFor(() => game.messages.size > count, { message: "the Request card" });
		});
		// Caliber II: DC 20, 2 dice (p221). 18 + Career Level 1 + Cha +0 falls short.
		expect(actor.system.gear.reserve.picks.W).toBe(0);
		expect(actor.system.actionDice.value).toBe(1);
		const message = game.messages.contents.at(-1);
		expect(message.rolls[0].total).toBe(19);
		const element = await waitFor(() => document.querySelector(`#chat [data-message-id="${message.id}"]`), { message: "the card" });
		expect(element.innerText).toContain("20");
		expectClean(element, "the Request card");

		// Nothing left in the Reserve: no roll.
		fillNext({});
		find(sheet, "[data-action=requestCheck]").click();
		await new Promise((resolve) => setTimeout(resolve, 500));
		expect(game.messages.size).toBe(count + 1);

		// A bonus pick from a Caliber rise pays instead, and a Caliber I request succeeds.
		await actor.update({ "system.gear.reserve.bonusPicks": 1 });
		fillNext({ caliber: 1, diceSpent: 1 });
		await withDice([[15, 20]], async () => {
			find(sheet, "[data-action=requestCheck]").click();
			await waitFor(() => game.messages.size > count + 1, { message: "the second Request card" });
		});
		expect(actor.system.gear.reserve.bonusPicks).toBe(0);
		const granted = game.messages.contents.at(-1);
		expect(granted.rolls).toHaveLength(2);
		const card = await waitFor(() => document.querySelector(`#chat [data-message-id="${granted.id}"]`), { message: "the card" });
		expectClean(card, "the granted Request card");
	});

	it("makes a Gear check with a Reserve Common Item", async () => {
		const actor = await soldier({ levels: 1 });
		const sheet = await gearTab(actor);
		await redraw(sheet, () => type(find(sheet, "input[name='system.gear.reserve.items']"), 1));
		const count = game.messages.size;
		fillNext({ item: "Rope" });
		await withDice([[20, 20]], async () => {
			find(sheet, "[data-action=gearCheck]").click();
			await waitFor(() => game.messages.size > count, { message: "the Gear check card" });
		});
		expect(actor.system.gear.reserve.items).toBe(0);
		const message = game.messages.contents.at(-1);
		expect(message.rolls[0].total, "20 + Career Level 1 + Wis +1").toBe(22);
		const element = await waitFor(() => document.querySelector(`#chat [data-message-id="${message.id}"]`), { message: "the card" });
		expect(element.innerText).toContain("Rope");
		expectClean(element, "the Gear check card");
		// None left: a warning and no dialog.
		find(sheet, "[data-action=gearCheck]").click();
		await new Promise((resolve) => setTimeout(resolve, 300));
		expect(game.messages.size).toBe(count + 1);
	});

	it("trades picks for upgrades, and counts upgrades on the item they came with", async () => {
		await setSetting("missionCaliber", 2);
		const actor = await soldier({ levels: 3 });
		const [pistol] = await giveItems(actor, "weapons", "FN Browning High-Power, 9mm P");
		const [barrel] = await giveItems(actor, "upgrades", "Barrel, extended");
		await pistol.update({ "system.pick.source": "mission" });
		await barrel.update({ "system.installedIn": pistol.id, "system.pick.source": "mission" });
		// The pistol comes with 2 upgrades (Table 4.29); the barrel uses 1.
		expect(actor.system.loadout.itemUpgrades[pistol.id]).toEqual({ allowed: 2, used: 1, over: false });
		const sheet = await gearTab(actor);
		expect(find(sheet, `.spycraft-inventory [data-item-id="${pistol.id}"]`).innerText).toContain("1");
		// A Security pick traded gives 2 × Caliber Security upgrades (p214).
		await redraw(sheet, () => type(find(sheet, "input[name='system.gear.upgradeTrades.S']"), 1));
		expect(actor.system.loadout.upgrades.S.traded).toBe(4);
		expect(category(actor, "S").spent).toBe(1);
		expect(find(sheet, ".tab[data-tab=gear]").innerText).toContain(game.i18n.localize("spycraft.loadout.upgrades"));
		expectClean(find(sheet, ".tab[data-tab=gear]"), "the Gear tab");
	});

	it("shares a split pick between two items and lowers a traded-down pick's Caliber", async () => {
		await setSetting("missionCaliber", 3);
		const actor = await soldier({ levels: 1, cha: 14 });
		await actor.update({ "system.allegiance": "freelance" });
		const [sniffer] = await giveItems(actor, "gear", "Bomb sniffer, commercial");
		const [poison] = await giveItems(actor, "gear", "Basic poison, fear");
		for (const item of [sniffer, poison]) await item.update({ "system.pick.source": "mission" });
		// Set each one's pick to split on its own sheet (p228): E Caliber II and T Caliber I.
		for (const item of [sniffer, poison]) {
			const itemSheet = await renderSheet(item);
			const select = find(itemSheet, "select[name='system.pick.mode']");
			type(select, "split");
			await waitFor(() => item.system.pick.mode === "split", { message: `${item.name}'s pick mode` });
			await itemSheet.close({ animate: false });
		}
		// A split pick at Caliber III gives items up to Caliber I, so the Caliber II sniffer is too high.
		expect(actor.system.loadout.tooHigh).toEqual([sniffer.id]);
		expect(warningKeys(actor)).toContain("spycraft.warnings.caliberOver");
		await sniffer.update({ "system.pick.mode": "", "system.pick.category": "T" });
		await poison.update({ "system.pick.category": "T" });
		const [second] = await giveItems(actor, "gear", "Basic poison, dementia");
		await second.update({ "system.pick.source": "mission", "system.pick.mode": "split" });
		// Two split items share one pick: the sniffer's whole pick plus one for the pair.
		expect(category(actor, "T").spent).toBe(2);
		expect(actor.system.loadout.tooHigh).toEqual([]);

		// Traded down: a Caliber II weapon at Caliber III, with 1 more upgrade on it (p214).
		const [pistol] = await giveItems(actor, "weapons", "Glock 17, 9mm P");
		await pistol.update({ "system.pick.source": "mission", "system.pick.mode": "down" });
		expect(actor.system.loadout.itemUpgrades[pistol.id].allowed).toBe(pistol.system.upgrades + 1);
		expect(actor.system.loadout.tooHigh).toEqual([]);
		// Split picks only come from the tables that list them.
		await pistol.update({ "system.pick.mode": "split" });
		expect(warningKeys(actor)).toContain("spycraft.warnings.pickModeCategory");
		await pistol.update({ "system.pick.mode": "down" });
		const sheet = await gearTab(actor);
		const row = find(sheet, `.spycraft-inventory [data-item-id="${pistol.id}"]`);
		expect(row.innerText).toContain(game.i18n.localize("spycraft.pickModes.down"));
		expect(find(sheet, `.spycraft-inventory [data-item-id="${poison.id}"]`).innerText).toContain(game.i18n.localize("spycraft.pickModes.split"));
		await checkSheet(actor);
	});

	it("keeps Common Items, the team pick and Possessions", async () => {
		await setSetting("missionCaliber", 2);
		const actor = await soldier({ levels: 1 });
		// Wisdom 12: 12 personal Common Items and 4 this mission (p219, p221).
		expect(actor.system.loadout.commonItems.allowed).toEqual({ creation: 12, mission: 4 });
		await actor.update({ "system.gear.missionItems": ["Rope", "Flashlight", "Duct tape", "Chalk", "Map"] });
		expect(warningKeys(actor)).toContain("spycraft.warnings.missionItemsOver");
		const sheet = await gearTab(actor);
		expect(find(sheet, ".tab[data-tab=gear] .spycraft-subheading.spycraft-hint--bad")).toBeTruthy();
		// The team pick takes a category's pick and is chosen one Caliber higher (p221).
		await redraw(sheet, () => type(find(sheet, "select[name='system.gear.teamPick']"), "W"));
		expect(category(actor, "W").spent).toBe(1);
		expect(actor.system.loadout.teamCaliber).toBe(3);
		const [rifle] = await giveItems(actor, "weapons", "AI AW, 7.62×51mm NATO");
		await rifle.update({ "system.pick.source": "team" });
		expect(actor.system.loadout.tooHigh, "Caliber III fits a team pick at Caliber II").toEqual([]);
		// Possessions: Table 4.2's personal picks from the Possessions statistic (p219).
		await actor.update({ "system.wealth.possessions": 4 });
		let pistol;
		await redraw(sheet, async () => {
			[pistol] = await giveItems(actor, "weapons", "Beretta 92, 9mm P");
		});
		await redraw(sheet, () => type(rowField(sheet, pistol, "system.pick.source"), "possession"));
		expect(actor.system.loadout.possessions.unplaced).toBe(0);
		expect(actor.system.loadout.possessions.slots.some((slot) => slot.used === 1)).toBe(true);
		sheet.changeTab("wealth", "primary", { force: true });
		expect(find(sheet, `.tab[data-tab=wealth] [data-item-id="${pistol.id}"]`)).toBeTruthy();
		await checkSheet(actor);
	});

	it("creates new gear from the Gear tab's buttons", async () => {
		const actor = await soldier({ levels: 1 });
		const sheet = await gearTab(actor);
		for (const type of ["weapon", "armor", "gear", "kit"]) {
			const count = actor.items.size;
			find(sheet, `.tab[data-tab=gear] [data-action=createItem][data-type=${type}]`).click();
			await waitFor(() => actor.items.size === count + 1, { message: `a new ${type}` });
			const item = actor.items.find((entry) => entry.type === type && !["Soldier"].includes(entry.name));
			await waitFor(() => item.sheet.rendered, { message: `the new ${type}'s sheet` });
			await checkSheet(item);
			await item.sheet.close({ animate: false });
		}
	});

	it("starts a new mission at the Caliber the GM picks", async () => {
		await setSetting("missionCaliber", 1);
		const actor = await soldier({ levels: 1 });
		const [rifle] = await giveItems(actor, "weapons", "AI AW, 7.62×51mm NATO");
		await rifle.update({ "system.pick.source": "mission" });
		expect(actor.system.loadout.tooHigh).toEqual([rifle.id]);
		const panel = await game.system.api.openGcDice();
		await waitFor(() => panel.rendered, { message: "the GC dice panel" });
		fillNext({ caliber: 3 });
		panel.element.querySelector("[data-action=newMission]").click();
		await waitFor(() => setting("missionCaliber") === 3, { message: "the new Caliber" });
		// Agents check their gear against it straight away.
		await waitFor(() => actor.system.loadout.missionCaliber === 3, { message: "the agent to follow" });
		expect(actor.system.loadout.tooHigh).toEqual([]);
		await panel.close({ animate: false });
	});

	it("gives every player's agent Reserve when the Caliber rises", async () => {
		await setSetting("missionCaliber", 1);
		await setSetting("gcActionDice", 0);
		const user = await CONFIG.User.documentClass.create({ name: "Smoke Player", role: CONST.USER_ROLES.PLAYER });
		try {
			const actor = await soldier({ levels: 1 });
			await actor.update({ [`ownership.${user.id}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
			const loner = await soldier({ levels: 1, name: "Smoke Loner" });
			const panel = await game.system.api.openGcDice();
			await waitFor(() => panel.rendered, { message: "the GC dice panel" });
			panel.element.querySelector("[data-action=raiseCaliber]").click();
			await waitFor(() => setting("missionCaliber") === 2, { message: "the Caliber to rise" });
			// 1 Reserve pick and 3 Reserve Common Items a step (p223), and 2 dice for the GC (p400).
			await waitFor(() => actor.system.gear.reserve.bonusPicks === 1, { message: "the bonus pick" });
			expect(actor.system.gear.reserve.bonusItems).toBe(3);
			expect(loner.system.gear.reserve.bonusPicks, "an agent no player owns").toBe(0);
			await waitFor(() => setting("gcActionDice") === 2, { message: "the GC's dice" });
			await grantCaliberRise(2);
			expect(actor.system.gear.reserve.bonusPicks).toBe(3);
			expect(actor.system.gear.reserve.bonusItems).toBe(9);
			// Bonus Reserve doesn't count against the Wisdom limit.
			expect(actor.system.warnings.map((warning) => warning.key)).not.toContain("spycraft.warnings.reserveOver");
			await panel.close({ animate: false });
		} finally {
			await user.delete();
		}
	});

	it("returns mission gear at the end of the mission", async () => {
		const actor = await soldier({ levels: 3 });
		const [mission] = await giveItems(actor, "weapons", "FN Browning High-Power, 9mm P");
		const [kept] = await giveItems(actor, "weapons", "Beretta 92, 9mm P");
		const [barrel] = await giveItems(actor, "upgrades", "Barrel, extended");
		const [found] = await giveItems(actor, "gear", "Bomb sniffer, commercial");
		await mission.update({ "system.pick.source": "mission" });
		await kept.update({ "system.pick.source": "possession" });
		await barrel.update({ "system.installedIn": mission.id });
		await actor.update({
			"system.gear.reserve.picks.W": 1,
			"system.gear.reserve.items": 1,
			"system.gear.teamPick": "S",
			"system.gear.missionItems": ["Rope"],
			"system.gear.commonItems": ["Wallet"]
		});
		const panel = await game.system.api.openGcDice();
		await waitFor(() => panel.rendered, { message: "the GC dice panel" });
		answerDialog(() => "yes");
		panel.element.querySelector("[data-action=endMission]").click();
		// The mission pick and the upgrade in it go back (p214, p224); Possessions and found gear stay.
		await waitFor(() => !actor.items.has(mission.id), { message: "the mission gear to go" });
		expect(actor.items.has(barrel.id), "the upgrade goes with its item").toBe(false);
		expect(actor.items.has(kept.id)).toBe(true);
		expect(actor.items.has(found.id)).toBe(true);
		await waitFor(() => actor.system.gear.missionItems.size === 0, { message: "the mission's Common Items to go" });
		expect(actor.system.gear.reserve.picks.W).toBe(0);
		expect(actor.system.gear.reserve.items).toBe(0);
		expect(actor.system.gear.teamPick).toBe("");
		expect([...actor.system.gear.commonItems]).toEqual(["Wallet"]);
		await panel.close({ animate: false });
	});

	it("renders a full loadout from every gear compendium cleanly", async () => {
		await setSetting("missionCaliber", 3);
		const actor = await soldier({ levels: 3 });
		const [pistol] = await giveItems(actor, "weapons", "FN Browning High-Power, 9mm P");
		const [armor] = await giveItems(actor, "armor", "Tactical vest");
		const [helmet] = await giveItems(actor, "upgrades", "Helmet, ballistic (modern)");
		const [shield] = await giveItems(actor, "upgrades", "Face shield kit");
		const [barrel] = await giveItems(actor, "upgrades", "Barrel, extended");
		await giveItems(actor, "gear", ["Appraisal Kit II", "Bomb sniffer, commercial", "Basic poison, fear"]);
		const [gadget] = await giveItems(actor, "gadgets", "Ahead of its time");
		const gadgetPack = game.packs.get(`${SYSTEM_ID}.gadgets`);
		const ammo = game.packs.get(`${SYSTEM_ID}.upgrades`).index.find((row) => row.type === "ammunition");
		const [ammunition] = await actor.createEmbeddedDocuments("Item", [(await game.packs.get(`${SYSTEM_ID}.upgrades`).getDocument(ammo._id)).toObject()]);
		await pistol.update({ "system.pick.source": "mission" });
		await armor.update({ "system.worn": true, "system.pick.source": "mission" });
		await helmet.update({ "system.worn": true });
		await shield.update({ "system.installedIn": helmet.id });
		await barrel.update({ "system.installedIn": pistol.id });
		await gadget.update({ "system.housing": pistol.id });
		await ammunition.update({ "system.weapon": pistol.id });
		expect(gadgetPack.index.size).toBeGreaterThan(0);
		expect(actor.system.loadout.protection.helmet).toBe(true);
		expect(actor.system.loadout.housings[pistol.id].count).toBe(1);
		const sheet = await checkSheet(actor);
		sheet.changeTab("gear", "primary", { force: true });
		for (const item of actor.items.filter((entry) => entry.type !== "class")) {
			expect(find(sheet, `.spycraft-inventory [data-item-id="${item.id}"]`), `${item.name} in the inventory`).toBeTruthy();
			const itemSheet = await checkSheet(item);
			await itemSheet.close({ animate: false });
		}
	}, { timeout: 60_000 });
});
