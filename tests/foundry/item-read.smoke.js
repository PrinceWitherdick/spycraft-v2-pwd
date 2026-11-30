/**
 * Item sheets to read (milestone M194): an item opens to read, with fields only for what changes in play or is chosen
 * on an agent, and the title bar's switch turns it into the form. Names on the actor sheets open it to read, pencils
 * to edit, and a new item opens to be filled in.
 */
import { SYSTEM_ID } from "../../module/system-id.js";
import { describe, expect, fromPack, giveItems, it, makeActor, messagesSince, renderSheet, stage, waitFor } from "./harness.js";
import { change, click, editToggle, find, itemForm, loc, newMessage, onModern, openTab, redraw, setEditMode } from "./helpers.js";
import { checkSheet, expectClean } from "./sheet-checks.js";

/** The names of the fields a sheet's form has, hidden ones left out. */
const fields = (sheet) => [...sheet.element.querySelectorAll(".window-content [name]")].filter((field) => field.type !== "hidden").map((field) => field.name);

/** What a sheet's facts say: each label and its value. */
const facts = (sheet) => Object.fromEntries([...sheet.element.querySelectorAll(".spycraft-item-facts > div")]
	.map((row) => [row.querySelector("dt").textContent.trim(), row.querySelector("dd").textContent.trim()]));

const reading = (sheet) => Boolean(sheet.rendered && sheet.element.querySelector(".spycraft-item-read"));
const editing = (sheet) => Boolean(sheet.rendered && sheet.element.querySelector("input[name=name]"));

describe("item sheets to read (M194)", () => {
	it("opens to read; the switch shows the form and puts it back, and closing it goes back to reading", async () => {
		const agent = await makeActor("agent");
		const [pistol] = await giveItems(agent, "weapons", "Beretta 92, 9mm P");
		const sheet = await renderSheet(pistol);
		expect(reading(sheet), "opens to read").toBe(true);
		expect(facts(sheet)[loc("spycraft.gearColumns.damage")], "its damage as a fact").toBe(pistol.system.damage);
		expect(Object.values(facts(sheet)).every((value) => value && value !== "—"), "no empty facts").toBe(true);
		expect(fields(sheet).sort(), "fields for what changes in play only").toEqual(["system.carried", "system.reloads", "system.shots"]);
		expectClean(sheet.element, "the weapon to read");
		stage("the switch on");
		await setEditMode(sheet, true);
		expect(reading(sheet), "the read page gone").toBe(false);
		expect(sheet.element.querySelectorAll("input[name='system.shots']").length, "each field once").toBe(1);
		change(find(sheet, "input[name=name]"), "Smoke sidearm");
		await waitFor(() => pistol.name === "Smoke sidearm", { message: "the new name" });
		stage("the switch off");
		await setEditMode(sheet, false);
		expect(sheet.element.querySelectorAll("[data-application-part]").length, "the form gone").toBe(1);
		expect(find(sheet, ".spycraft-item-read__name").textContent).toBe("Smoke sidearm");
		stage("closed in the form");
		await setEditMode(sheet, true);
		await sheet.close({ animate: false });
		await renderSheet(pistol);
		await waitFor(() => reading(pistol.sheet), { message: "to read again" });
		expect(editToggle(pistol.sheet).checked).toBe(false);
		await pistol.sheet.close({ animate: false });
	});

	it("saves what changes in play without touching the rest", async () => {
		const agent = await makeActor("agent");
		const [pistol] = await giveItems(agent, "weapons", "Beretta 92, 9mm P");
		const before = pistol.toObject();
		const sheet = await renderSheet(pistol);
		change(find(sheet, "input[name='system.shots']"), "4");
		await waitFor(() => pistol.system.shots === 4, { message: "the shots left" });
		const carried = find(sheet, "input[name='system.carried']");
		const was = carried.checked;
		await redraw(sheet, () => change(carried, !was));
		await waitFor(() => pistol.system.carried === !was, { message: "carried or not" });
		const after = pistol.toObject();
		for (const key of Object.keys(before.system)) {
			if (!["shots", "carried", "reloads"].includes(key)) expect(JSON.stringify(after.system[key]), `${key} as it was`).toBe(JSON.stringify(before.system[key]));
		}
		expect([after.name, after.img]).toEqual([before.name, before.img]);
		await sheet.close({ animate: false });
	});

	it("a benefit's choice is made to read, the rest of the benefit kept", async () => {
		const agent = await makeActor("agent");
		const [talent] = await agent.createEmbeddedDocuments("Item", [{
			name: "Smoke knack", type: "talent", system: {
				description: "<p>Smoke.</p>",
				grants: [{ type: "note", text: "Smoke note" }, { type: "attribute", key: "any", value: 1, levels: "4" }]
			}
		}]);
		const before = talent.toObject().system.grants;
		const sheet = await renderSheet(talent);
		change(find(sheet, "select[name='system.grants.1.choice']"), "dex");
		await waitFor(() => talent.system.grants[1].choice === "dex", { message: "the choice" });
		expect(talent.toObject().system.grants).toEqual([before[0], { ...before[1], choice: "dex" }]);
		await sheet.close({ animate: false });
	});

	it("an item's Carried and Worn ticks agree: left behind is taken off and stowed, and put on is carried", async () => {
		const agent = await makeActor("agent");
		const [vest] = await giveItems(agent, "armor", "Tactical vest");
		const [pistol] = await giveItems(agent, "weapons", "Beretta 92, 9mm P");
		expect(vest.system.worn, "worn as it came").toBe(true);
		await pistol.update({ "system.ready": "drawn" });
		const tick = async (item, field, on) => {
			const sheet = await renderSheet(item);
			await redraw(sheet, () => change(find(sheet, `input[name='system.${field}']`), on));
			await sheet.close({ animate: false });
		};
		await tick(vest, "carried", false);
		await waitFor(() => !vest.system.carried && !vest.system.worn, { message: "the vest left behind, and off" });
		await tick(vest, "worn", true);
		await waitFor(() => vest.system.carried && vest.system.worn, { message: "the vest on, and carried" });
		await tick(pistol, "carried", false);
		await waitFor(() => !pistol.system.carried && pistol.system.ready === "stowed", { message: "the pistol left behind, and stowed" });
	});

	it("names open an item to read and pencils to edit, on the agent sheets and the NPC's", async () => {
		const agent = await onModern(await makeActor("agent"));
		const [feat] = await giveItems(agent, "feats", "Iron Will");
		const sheet = await renderSheet(agent);
		await openTab(sheet, "abilities");
		const row = () => find(sheet, `[data-item-id="${feat.id}"]`);
		find(row(), "[data-action=viewItem]").click();
		await waitFor(() => reading(feat.sheet), { message: "the feat to read" });
		stage("the pencil, with the feat open to read");
		await setEditMode(sheet, true);
		find(row(), "[data-action=editItem]").click();
		await waitFor(() => editing(feat.sheet), { message: "the feat's fields" });
		expect(editToggle(feat.sheet).checked, "its switch on").toBe(true);
		await feat.sheet.close({ animate: false });
		stage("the pencil, with it shut");
		find(row(), "[data-action=editItem]").click();
		await waitFor(() => editing(feat.sheet), { message: "the feat's fields" });
		await feat.sheet.close({ animate: false });
		await sheet.close({ animate: false });
		stage("an NPC's weapon");
		const npc = await makeActor("npc");
		const [pistol] = await giveItems(npc, "weapons", "Beretta 92, 9mm P");
		const npcSheet = await renderSheet(npc);
		find(npcSheet, `[data-item-id="${pistol.id}"] [data-action=viewItem], [data-item-id="${pistol.id}"][data-action=viewItem]`).click();
		await waitFor(() => reading(pistol.sheet), { message: "the weapon to read" });
		await pistol.sheet.close({ animate: false });
		await npcSheet.close({ animate: false });
		stage("a vehicle's upgrade");
		const vehicle = await makeActor("vehicle");
		const [upgrade] = await giveItems(vehicle, "upgrades", "Machine gun, general purpose");
		const vehicleSheet = await renderSheet(vehicle);
		for (const { id } of vehicleSheet.constructor.TABS?.primary?.tabs ?? []) {
			if (vehicleSheet.element.querySelector(`.tab[data-tab="${id}"] [data-item-id="${upgrade.id}"] [data-action=viewItem]`)) await openTab(vehicleSheet, id);
		}
		find(vehicleSheet, `[data-item-id="${upgrade.id}"] [data-action=viewItem]`).click();
		await waitFor(() => reading(upgrade.sheet), { message: "the upgrade to read" });
		await upgrade.sheet.close({ animate: false });
		await vehicleSheet.close({ animate: false });
	});

	it("a new item opens to be filled in, and one brought in with its description opens to read", async () => {
		const blank = await Item.create({ name: "Smoke new gear", type: "gear" }, { renderSheet: true });
		await waitFor(() => editing(blank.sheet), { message: "the new item's fields" });
		await blank.sheet.close({ animate: false });
		const sheet = await renderSheet(blank);
		expect(reading(sheet), "opened again, to read").toBe(true);
		await sheet.close({ animate: false });
		const feat = await Item.create((await fromPack("feats", "Iron Will")).toObject(), { renderSheet: true });
		await waitFor(() => reading(feat.sheet), { message: "the feat to read" });
		await feat.sheet.close({ animate: false });
	});

	it("a locked compendium's item reads in full, with no switch, and goes to chat", async () => {
		const feat = await fromPack("feats", "Armor Basics");
		const sheet = await renderSheet(feat);
		expect(reading(sheet)).toBe(true);
		expect(editToggle(sheet), "no switch").toBe(null);
		expect(find(sheet, ".spycraft-notes .editor-content").textContent.trim().length, "its description").toBeGreaterThan(0);
		expect(sheet.element.querySelectorAll(".spycraft-requirement, .spycraft-feat-rules li").length, "its prerequisites and rules").toBeGreaterThan(0);
		expect(find(sheet, "[data-action=showInTree]").disabled).toBe(false);
		const count = game.messages.size;
		await click(sheet, "[data-action=showInChat]");
		const card = await newMessage(count, (message) => message.content.includes("spycraft-item-card"), "the feat's card");
		expect(card.content).toContain(feat.name);
		expect(card.content).toContain(loc(`spycraft.featTrees.${feat.system.tree}`));
		expect(messagesSince(count)).toHaveLength(1);
		await sheet.close({ animate: false });
	});

	it("says what an item is fitted to and with, each opening the other", async () => {
		const agent = await makeActor("agent");
		const [rifle] = await giveItems(agent, "weapons", "Colt M16, 5.56x45mm NATO");
		const [laser] = await giveItems(agent, "upgrades", "Laser sight, standard");
		await laser.update({ "system.installedIn": rifle.id });
		const sheet = await renderSheet(rifle);
		find(sheet, `[data-action=viewLinked][data-linked="${laser.id}"]`).click();
		await waitFor(() => reading(laser.sheet), { message: "the sight to read" });
		expect(facts(laser.sheet)[loc("spycraft.gear.installedIn")]).toBe(rifle.name);
		await sheet.close({ animate: false });
		find(laser.sheet, `[data-action=viewLinked][data-linked="${rifle.id}"]`).click();
		await waitFor(() => reading(rifle.sheet), { message: "the rifle to read" });
		await laser.sheet.close({ animate: false });
		await rifle.sheet.close({ animate: false });
	});

	it("takes a Subplot's progress and a contact's availability", async () => {
		const agent = await makeActor("agent");
		const [first, second] = [
			(await agent.createEmbeddedDocuments("Item", [{ name: "Smoke double", type: "subplot", system: { kind: "mistakenIdentity", progress: 1 } }]))[0],
			(await agent.createEmbeddedDocuments("Item", [{ name: "Smoke friend", type: "contact" }]))[0]
		];
		const subplot = await renderSheet(first);
		expect(fields(subplot).filter((name) => ["system.kind", "system.crossroads", "name"].includes(name)), "no setup fields").toEqual([]);
		change(find(subplot, "input[name='system.progress']"), "2");
		await waitFor(() => first.system.progress === 2, { message: "its progress" });
		expect(first.system.kind).toBe("mistakenIdentity");
		await subplot.close({ animate: false });
		const contact = await renderSheet(second);
		expect(fields(contact).sort()).toEqual(["system.dodging", "system.unavailable"]);
		change(find(contact, "select[name='system.unavailable']"), "scene");
		await waitFor(() => second.system.unavailable === "scene", { message: "out of reach" });
		await contact.close({ animate: false });
	});

	it("every kind of item reads clean, on an agent and from the compendiums, and so does its form", async () => {
		const agent = await makeActor("agent");
		const given = [];
		for (const pack of ["weapons", "armor", "gear", "gadgets", "upgrades", "vehicles", "feats", "talents", "specialties", "classes"]) {
			const entry = game.packs.get(`${SYSTEM_ID}.${pack}`).index.contents[0];
			given.push(...await giveItems(agent, pack, entry.name));
			stage(`${pack} from the compendium`);
			const loose = await checkSheet(await fromPack(pack, entry.name));
			await loose.close({ animate: false });
		}
		for (const item of given) {
			stage(`${item.type} ${item.name}`);
			const sheet = await checkSheet(item);
			expect(reading(sheet)).toBe(true);
			await sheet.close({ animate: false });
			if (item.type === "class") continue;
			const form = await itemForm(item);
			expectClean(form.element, `${item.name}'s form`);
			await form.close({ animate: false });
		}
	});
});
