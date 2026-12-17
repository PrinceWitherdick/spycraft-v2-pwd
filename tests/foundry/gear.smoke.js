/**
 * Gear (milestone M4): the Gear tab's mission picks against the class codes and Charisma, the
 * Reserve, upgrade trades, split and traded-down picks, Common Items and Possessions; worn armor on
 * Defense, Speed, the armor check penalty and Reflex; weight and load; Request and Gear checks; and
 * Game Control's new mission, Caliber rise and end of mission (its Mission page). Items come from the compendiums.
 */
import { SYSTEM_ID } from "../../module/system-id.js";
import { grantCaliberRise } from "../../module/actions/gear.js";
import { previewCheck } from "../../module/actions/check.js";
import { answerDialog, describe, expect, fromPack, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { itemForm, change, closeGameControl, fillNext, find, loc, makePlayer, openGameControl, pause, redraw, rendered, setSetting, setting, sheetOn as sheetOnTab, warnedBy, warningKeys, withDice } from "./helpers.js";
import { checkSheet, expectClean } from "./sheet-checks.js";

/**
 * A sheet open on a tab. On the agent file's Gear tab every fold is opened, as a player reading the Reserve, Common
 * Items, carrying capacity or inventory would have it (they start closed, M152), and the sheet keeps them open.
 */
async function sheetOn(actor, tab) {
	const sheet = await sheetOnTab(actor, tab);
	const folds = [...sheet.element.querySelectorAll(".tab[data-tab=gear] details.spycraft-file-fold:not([open])")];
	// The sheet records each fold's toggle, which fires after this task; its listener was bound first, so it has run by
	// the time this one does.
	const toggled = folds.map((fold) => new Promise((resolve) => fold.addEventListener("toggle", resolve, { once: true })));
	for (const fold of folds) fold.open = true;
	await Promise.all(toggled);
	return sheet;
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

/** An inventory row's control for an owned item. */
const rowField = (sheet, item, field) => find(sheet, `.spycraft-inventory [data-item-id="${item.id}"] [data-item-field="${field}"]`);

/** Tap a Gear row's carried button until the item is where it's wanted: carried, worn or left behind. */
async function carryTo(sheet, item, state) {
	const button = () => find(sheet, `.spycraft-inventory [data-item-id="${item.id}"] [data-action=cycleCarry]`);
	for (let taps = 0; taps < 3 && button().dataset.carry !== state; taps++) await redraw(sheet, () => button().click());
	expect(button().dataset.carry, `${item.name} ${state}`).toBe(state);
}

/** The picks row of a category on the Gear tab. */
const categoryRow = (sheet, letter) => find(sheet, `input[name='system.gear.reserve.picks.${letter}']`).closest("tr");

const category = (actor, letter) => actor.system.loadout.picks.categories.find((entry) => entry.key === letter);

describe("gear", () => {
	// The book's weapon pictures by kind (module/importer/book-art.js), stood in for by a test image: a service pistol's
	// fold shows the pistol picture, captioned as its kind, under the book's text or alone; a revolver, a kind with no
	// picture, shows none; with no import nothing new is drawn. The item's own icon is never changed.
	it("a weapon's sheet shows the book's picture of its kind, and none for a kind without one", async () => {
		const { setBookArtForTests } = await import("../../module/importer/book-art.js");
		const { forgetBookText, setBookTextForTests } = await import("../../module/importer/book-text.js");
		const { fromPack } = await import("./harness.js");
		const { SYSTEM_PATH } = await import("../../module/system-id.js");
		const art = `${SYSTEM_PATH}/assets/icons/macros/test-only.svg`;
		const caption = loc("spycraft.bookArt.kind", { category: loc("spycraft.weaponCategories.servicePistol") });
		const pistol = await fromPack("weapons", "Beretta 92, 9mm P");
		const revolver = await fromPack("weapons", "Colt Police Positive, .38 Special");
		const loose = await Item.create({ name: "Smoke kind pistol", type: "weapon", system: { category: "servicePistol" } });
		const fold = async (item) => {
			const sheet = await renderSheet(item);
			await sheet.render();
			await waitFor(() => sheet.rendered && sheet.element.querySelector(".spycraft-item-read"), { message: `${item.name} to read` });
			return sheet;
		};
		try {
			forgetBookText();
			let sheet = await fold(loose);
			expect(sheet.element.querySelector(".spycraft-book-text"), "no fold with no import").toBeNull();
			await sheet.close();
			setBookTextForTests({ [`weapons.${pistol.id}`]: { page: 258, text: "Smoke: a paraphrase of the pistol's write-up." } });
			await setBookArtForTests({ "weapon.pistol": art });
			sheet = await fold(pistol);
			const figure = await waitFor(() => sheet.element.querySelector(".spycraft-book-text .spycraft-book-text__kind"), { message: "the pistol's kind picture" });
			expect(figure.querySelector("img").getAttribute("src")).toBe(art);
			expect(figure.querySelector("figcaption").textContent.trim()).toBe(caption);
			expect(sheet.element.querySelector(".spycraft-book-text summary").textContent.trim(), "the book's page")
				.toBe(loc("spycraft.importer.fromTheBook", { page: 258 }));
			await sheet.close();
			sheet = await fold(loose);
			const alone = await waitFor(() => sheet.element.querySelector(".spycraft-book-text"), { message: "the fold with the picture alone" });
			expect(alone.querySelector("summary").textContent.trim()).toBe(loc("spycraft.bookArt.kindSummary"));
			expect(alone.querySelector(".spycraft-book-text__kind img")?.getAttribute("src")).toBe(art);
			expect(alone.querySelector(".spycraft-book-text__body"), "no text").toBeNull();
			await sheet.close();
			sheet = await fold(revolver);
			expect(sheet.element.querySelector(".spycraft-book-text__kind"), "no picture for a revolver").toBeNull();
			await sheet.close();
			expect(loose.img, "the weapon keeps its own icon").not.toBe(art);
			expect(pistol.img).not.toBe(art);
		} finally {
			forgetBookText();
			await loose.delete();
		}
	});

	it("counts mission picks against the class codes on the Gear tab", async () => {
		const actor = await soldier({ levels: 3 });
		expect(actor.system.gearPicks).toBeTruthy();
		expect(category(actor, "W").class).toBe(1);
		expect(category(actor, "S").class).toBe(1);
		const [pistol, glock] = await giveItems(actor, "weapons", ["Beretta 92, 9mm P", "Glock 17, 9mm P"]);
		const sheet = await sheetOn(actor, "gear");
		await redraw(sheet, () => change(rowField(sheet, pistol, "system.pick.source"), "mission"));
		expect(actor.items.get(pistol.id).system.pick.source).toBe("mission");
		expect(category(actor, "W").spent).toBe(1);
		expect(actor.system.loadout.picks.over).toBe(false);
		expect(categoryRow(sheet, "W").classList.contains("spycraft-row--bad")).toBe(false);
		// The Gear list's mission rows are the gear itself, as the record sheet's box does (p502); the picks by category
		// sit beside it.
		const mission = (item) => find(sheet, `.tab[data-tab=gear] .spycraft-file-gear-row[data-scope=mission][data-item-id="${item.id}"]`);
		expect(mission(pistol).classList.contains("spycraft-item--unassigned"), "the mission pick counted").toBe(false);
		expect(mission(glock).classList.contains("spycraft-item--unassigned"), "the Glock not yet given a source").toBe(true);

		// A second Weapon pick is one more than Soldier 3 gives, and a Faction agent's Charisma can't cover Weapons.
		await redraw(sheet, () => change(rowField(sheet, glock, "system.pick.source"), "mission"));
		expect(category(actor, "W").over).toBe(1);
		expect(warningKeys(actor)).toContain("spycraft.warnings.picksOver");
		expect(categoryRow(sheet, "W").classList.contains("spycraft-row--bad")).toBe(true);
		expect(find(sheet, ".tab[data-tab=gear] .spycraft-file-head .spycraft-hint--bad"), "the total marked over").toBeTruthy();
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
		const sheet = await sheetOn(actor, "gear");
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

	it("copies pack entries with their own stats, so core logs no flags.exportSource deprecation (F-008)", async () => {
		// Foundry 14's toObject shims the old flag; data whose _stats lost exportSource has core migrate it, reading the shim.
		const logged = [];
		const original = globalThis.logger.warn;
		globalThis.logger.warn = (...args) => {
			const text = args.map((arg) => String(arg?.message ?? arg)).join(" ");
			if (text.includes("exportSource")) logged.push(text);
			return original.apply(globalThis.logger, args);
		};
		try {
			const actor = await soldier({ levels: 1 });
			// Included gear (gear-arrivals.js includedData), as the racing motorcycle's helmet came to three archetypes.
			const [armor] = await giveItems(actor, "armor", "Hobbyist’s armor");
			const { arrivalsSettled } = await import("../../module/actions/gear-arrivals.js");
			await arrivalsSettled();
			expect(actor.items.some((item) => item.system.includedWith === armor.id), "its helmet and shield came").toBe(true);
			// A pick's copy (pick-items.js ownedCopy), as the Gear Picker, the Intel Phase and the builder make.
			const { ownedCopy } = await import("../../module/actions/pick-items.js");
			const entry = await fromPack("gear", "Lockpicking Kit II");
			const [copy] = await actor.createEmbeddedDocuments("Item", [ownedCopy(entry, { source: "team" })]);
			expect(copy._stats.compendiumSource, "still linked to its entry").toBe(entry.uuid);
		} finally {
			globalThis.logger.warn = original;
		}
		expect(logged, "no exportSource deprecation").toEqual([]);
	});

	it("wears armor, which changes Defense, Speed, the armor check penalty and Reflex", async () => {
		const actor = await soldier({ levels: 1 });
		const before = { defense: actor.system.defense.total, speed: actor.system.speed, reflex: actor.system.saves.reflex.total };
		const [armor] = await giveItems(actor, "armor", "Hobbyist’s armor");
		// Armor added to an agent starts worn, and so do the helmet and shield it comes with, each in a slot of its own.
		const { arrivalsSettled } = await import("../../module/actions/gear-arrivals.js");
		await arrivalsSettled();
		const included = actor.items.filter((item) => item.system.includedWith === armor.id);
		expect(armor.system.worn, "worn as it came").toBe(true);
		expect(included.length, "its helmet and shield").toBeGreaterThan(0);
		expect(included.every((item) => item.system.worn), "worn with it").toBe(true);
		// The suit alone, to read its own numbers: Hobbyist's armor (Table 4.13): DR 4/1, Defense −4, ACP −3, Speed −10 ft.
		for (const item of included) await item.update({ "system.worn": false });
		const sheet = await sheetOn(actor, "gear");
		const system = actor.system;
		expect(system.defense.armor, "armor Defense").toBe(-4);
		expect(system.defense.total, "Defense worn").toBe(before.defense - 4);
		expect(system.speed).toBe(before.speed - 10);
		expect(system.armorCheckPenalty).toBe(-3);
		expect(system.saves.reflex.armor).toBe(-3);
		expect(system.saves.reflex.total, "Reflex worn").toBe(before.reflex - 3);
		expect(system.loadout.protection.dr).toEqual({ melee: 4, ranged: 1 });
		expect(system.loadout.protection.armorType).toBe("M");
		expect(find(sheet, ".tab[data-tab=gear] .spycraft-capacity__footer").innerText).toContain("4/1");
		// Worn: a line on the Field tab, and its facts on its Gear row.
		find(sheet, `.tab[data-tab=main] .spycraft-armor-line[data-item-id="${armor.id}"]`);
		expect(find(sheet, `.tab[data-tab=gear] .spycraft-file-gear-row[data-item-id="${armor.id}"] .spycraft-file-gear-row__info`).textContent).toContain("4/1");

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
		// Carried, not worn: no Defense, Speed or penalty from it.
		await carryTo(sheet, armor, "carried");
		expect(actor.system.defense.total, "Defense carried").toBe(before.defense);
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
		const sheet = await sheetOn(actor, "gear");
		expect(find(sheet, ".spycraft-load--current")).toBeTruthy();
		// Left behind, it weighs nothing.
		await carryTo(sheet, suit, "leftBehind");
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
		const sheet = await sheetOn(actor, "gear");
		const kit = actor.items.find((item) => item.name === "Appraisal Kit III");
		expect(find(sheet, `.spycraft-inventory [data-item-id="${kit.id}"]`).innerText).toContain("III");
	});

	it("makes a Request check from the Reserve", async () => {
		await setSetting("missionCaliber", 2);
		const actor = await soldier({ levels: 1, dice: 3 });
		const sheet = await sheetOn(actor, "gear");
		await redraw(sheet, () => change(find(sheet, "input[name='system.gear.reserve.picks.W']"), 1));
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
		const element = await rendered(message);
		expect(element.innerText).toContain("20");
		expectClean(element, "the Request card");

		// Nothing left in the Reserve: no roll.
		fillNext({});
		find(sheet, "[data-action=requestCheck]").click();
		await pause(500);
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
		const card = await rendered(granted);
		expectClean(card, "the granted Request card");
	});

	it("makes a Gear check with a Reserve Common Item", async () => {
		const actor = await soldier({ levels: 1 });
		const sheet = await sheetOn(actor, "gear");
		await redraw(sheet, () => change(find(sheet, "input[name='system.gear.reserve.items']"), 1));
		const count = game.messages.size;
		fillNext();
		await withDice([[20, 20]], async () => {
			find(sheet, "[data-action=gearCheck]").click();
			await waitFor(() => game.messages.size > count, { message: "the Gear check card" });
		});
		expect(actor.system.gear.reserve.items).toBe(0);
		const message = game.messages.contents.at(-1);
		expect(message.rolls[0].total, "20 + Career Level 1 + Wis +1").toBe(22);
		const element = await rendered(message);
		// textContent, since the card's title is set in capitals.
		expect(element.textContent).toContain(game.i18n.format("spycraft.gearCheck.cardUnnamed", { name: actor.name }));
		expectClean(element, "the Gear check card");
		// None left: a warning and no dialog.
		const warned = await warnedBy(() => find(sheet, "[data-action=gearCheck]").click(), "the no-items warning");
		expect(warned).toEqual([loc("spycraft.gearCheck.noItems")]);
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
		const sheet = await sheetOn(actor, "gear");
		expect(find(sheet, `.spycraft-inventory [data-item-id="${pistol.id}"]`).innerText).toContain("1");
		// A Security pick traded gives 2 × Caliber Security upgrades (p214).
		await redraw(sheet, () => change(find(sheet, "input[name='system.gear.upgradeTrades.S']"), 1));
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
			const itemSheet = await itemForm(item);
			const select = find(itemSheet, "select[name='system.pick.mode']");
			change(select, "split");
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
		const sheet = await sheetOn(actor, "gear");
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
		const sheet = await sheetOn(actor, "gear");
		expect(find(sheet, ".tab[data-tab=gear] .spycraft-subheading.spycraft-hint--bad")).toBeTruthy();
		// The team pick takes a category's pick and is chosen one Caliber higher (p221).
		await redraw(sheet, () => change(find(sheet, "select[name='system.gear.teamPick']"), "W"));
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
		await redraw(sheet, () => change(rowField(sheet, pistol, "system.pick.source"), "possession"));
		expect(actor.system.loadout.possessions.unplaced).toBe(0);
		expect(actor.system.loadout.possessions.slots.some((slot) => slot.used === 1)).toBe(true);
		sheet.changeTab("wealth", "primary", { force: true });
		expect(find(sheet, `.tab[data-tab=wealth] [data-item-id="${pistol.id}"]`)).toBeTruthy();
		await checkSheet(actor);
	});

	it("creates new gear from the Gear tab's buttons", async () => {
		const actor = await soldier({ levels: 1 });
		const sheet = await sheetOn(actor, "gear");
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
		const panel = await openGameControl("mission");
		fillNext({ caliber: 3 });
		panel.element.querySelector(".tab[data-tab=mission] [data-action=newMission]").click();
		await waitFor(() => setting("missionCaliber") === 3, { message: "the new Caliber" });
		// Agents check their gear against it straight away.
		await waitFor(() => actor.system.loadout.missionCaliber === 3, { message: "the agent to follow" });
		expect(actor.system.loadout.tooHigh).toEqual([]);
		await closeGameControl(panel);
	});

	it("gives every player's agent Reserve when the Caliber rises", async () => {
		await setSetting("missionCaliber", 1);
		await setSetting("gcActionDice", 0);
		const user = await makePlayer();
		const actor = await soldier({ levels: 1 });
		await actor.update({ [`ownership.${user.id}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
		const loner = await soldier({ levels: 1, name: "Smoke Loner" });
		const panel = await openGameControl("mission");
		panel.element.querySelector(".tab[data-tab=mission] [data-action=raiseCaliber]").click();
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
		expect(warningKeys(actor)).not.toContain("spycraft.warnings.reserveOver");
		await closeGameControl(panel);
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
		const panel = await openGameControl("mission");
		answerDialog(() => "yes");
		panel.element.querySelector(".tab[data-tab=mission] [data-action=endMission]").click();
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
		await closeGameControl(panel);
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
	});
});
