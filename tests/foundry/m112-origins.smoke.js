/**
 * M112: origins and cross-class picks as named grants. The builder shows an origin's weapon proficiency ticked and
 * locked, and ticks the focus it names (p20–28); a proficiency two origins name gives a forte (p20); Test Subject's
 * NPC qualities are picked in the builder and on the Specialty's sheet (p27, p448–453); and a cross-class Uncanny
 * Dodge I stacks with an Explorer's on the sheet (p31, p42–43).
 *
 * The origins and classes come from the compendium.
 */
import { windowId } from "../../module/apps/AgentBuilder.js";
import { abilityKey } from "../../module/rules/classes.js";
import { describe, expect, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { BUILDING, builderWindow, change, click, find, linked, loc, redraw, warningKeys } from "./helpers.js";

/** Open a new agent's builder from its sheet's Build button. */
async function openBuilder(actor) {
	const sheet = await renderSheet(actor);
	await click(sheet, "[data-action=openBuilder]");
	return builderWindow(windowId(actor));
}

/** Show one of the builder's steps. */
async function goTo(builder, step) {
	await redraw(builder, () => click(builder, `[data-action=goStep][data-step="${step}"]`));
	expect(builder.step).toBe(step);
}

/** Take a Talent or Specialty from the Origin step's rows. */
async function chooseOrigin(builder, type, name) {
	const button = builder.element.querySelector(`[data-name="${name}"] [data-action=chooseOrigin][data-type=${type}]`);
	expect(button, `the ${name} row`).toBeTruthy();
	await redraw(builder, () => button.click());
}

/** The builder's proficiency row for a key. */
const proficiencyRow = (builder, key) => find(builder, `.spycraft-builder__proficiencies input[value=${key}]`).closest("li");

describe("m112-origins", () => {
	it("ticks and locks a Burly's Unarmed in the builder, and ticks Financier's Science (Economy)", async () => {
		const actor = await makeActor("agent");
		const builder = await openBuilder(actor);
		await goTo(builder, "origin");
		await chooseOrigin(builder, "talent", "Burly");
		await chooseOrigin(builder, "specialty", "Financier");
		// The focus the Specialty names comes ticked (p25).
		expect(builder.draft.system.skills.science.focuses).toContain("Economy");
		expect(warningKeys(builder.preview)).not.toContain("spycraft.warnings.originFocusLimit");

		await goTo(builder, "skills");
		const row = proficiencyRow(builder, "unarmed");
		expect(row.classList.contains("spycraft-builder__granted")).toBe(true);
		const [held, forte] = row.querySelectorAll("input");
		expect([held.checked, held.disabled, held.dataset.toggleSet]).toEqual([true, true, undefined]);
		// A forte in it may still be bought with the allowance.
		expect(forte.disabled).toBe(false);
		expect(builder.preview.system.proficiencies.has("unarmed")).toBe(true);
		expect(builder.preview.system.allowances.proficiencies.taken).toBe(0);
		// Rifle isn't granted, so ticking it uses the allowance (p20).
		await redraw(builder, () => change(find(builder, "input[data-toggle-set='system.proficiencies'][value=rifle]"), true));
		expect(builder.preview.system.allowances.proficiencies.taken).toBe(1);
		expect(builder.draft.system.proficiencies).not.toContain("unarmed");

		// Unticking Economy brings the warning back.
		await redraw(builder, () => change(find(builder, "input[data-toggle-set='system.skills.science.focuses'][value=Economy]"), false));
		expect(warningKeys(builder.preview)).toContain("spycraft.warnings.originFocusLimit");
		await builder.close();
	}, BUILDING);

	it("gives a forte in Unarmed to a Burly Warrior, locked in the builder (p20, p28)", async () => {
		const actor = await makeActor("agent");
		await giveItems(actor, "talents", "Burly");
		await giveItems(actor, "specialties", "Warrior");
		await waitFor(() => actor.system.proficiencyFortes.has("unarmed"), { message: "the forte" });
		expect([...actor.system.proficiencies].sort()).toEqual(["hurled", "unarmed"]);
		expect(actor.system.allowances.proficiencies.taken).toBe(0);
		// Nothing was written to the agent: the grants are derived.
		expect(actor._source.system.proficiencies).toEqual([]);
		expect(actor._source.system.proficiencyFortes).toEqual([]);

		// The builder, for a new agent taking the same two.
		const builder = await openBuilder(await makeActor("agent"));
		await goTo(builder, "origin");
		await chooseOrigin(builder, "talent", "Burly");
		await chooseOrigin(builder, "specialty", "Warrior");
		await goTo(builder, "skills");
		const boxes = [...proficiencyRow(builder, "unarmed").querySelectorAll("input")];
		expect(boxes.map((box) => [box.checked, box.disabled, "granted" in box.dataset])).toEqual([[true, true, true], [true, true, true]]);
		expect(proficiencyRow(builder, "hurled").querySelectorAll("input[data-granted]").length).toBe(1);
		expect(builder.preview.system.allowances.proficiencies.taken).toBe(0);
		await builder.close();
	}, BUILDING);

	it("picks Test Subject's NPC qualities in the builder and on the Specialty's sheet (p27, p449)", async () => {
		const actor = await makeActor("agent");
		const builder = await openBuilder(actor);
		await goTo(builder, "origin");
		await chooseOrigin(builder, "specialty", "Test Subject");
		const pickSelect = (slot, part) => find(builder, `[data-name="Test Subject"] select[data-origin-pick="${slot}"][data-part=${part}]`);
		expect(warningKeys(builder.preview)).toContain("spycraft.warnings.originPicksOpen");
		await redraw(builder, () => change(pickSelect(0, "option"), "fleet"));
		await redraw(builder, () => change(pickSelect(1, "option"), "camouflaged"));
		// Camouflaged asks for its terrain; fleet asks for nothing.
		expect(builder.element.querySelector(`[data-name="Test Subject"] select[data-origin-pick="0"][data-part=pick]`)).toBe(null);
		expect(warningKeys(builder.preview)).toContain("spycraft.warnings.originPicksBad");
		await redraw(builder, () => change(pickSelect(1, "pick"), "forest"));
		const specialty = builder.draft.items.find((item) => item.type === "specialty");
		expect(specialty.system.picks).toEqual([{ option: "fleet", pick: "" }, { option: "camouflaged", pick: "forest" }]);
		expect(warningKeys(builder.preview).filter((key) => key.startsWith("spycraft.warnings.originPicks"))).toEqual([]);
		// Fleet's +10 ft. (p449).
		expect(builder.preview.system.speed).toBe(40);
		await builder.close();

		// On an agent's own copy, the Specialty's sheet picks them.
		const agent = await makeActor("agent");
		const [item] = await giveItems(agent, "specialties", "Test Subject");
		const sheet = await renderSheet(item);
		const sheetSelect = (name) => find(sheet, `select[name="${name}"]`);
		await redraw(sheet, () => change(sheetSelect("system.picks.0.option"), "damageResistance"));
		await waitFor(() => item.system.picks[0]?.option === "damageResistance", { message: "the first pick" });
		await redraw(sheet, () => change(sheetSelect("system.picks.0.pick"), "fireResistance"));
		await waitFor(() => item.system.picks[0]?.pick === "fireResistance", { message: "its damage type" });
		await redraw(sheet, () => change(sheetSelect("system.picks.1.option"), "lowLightVision"));
		await waitFor(() => agent.system.combat.resistances.fire === 4 && agent.system.featEffects.lowLightVision, { message: "the qualities' rules" });
		expect(warningKeys(agent).filter((key) => key.startsWith("spycraft.warnings.originPicks"))).toEqual([]);
		// The sheet lists the rules of the qualities picked, not the other 17.
		expect(sheet.element.querySelectorAll(".spycraft-feat-rules li").length).toBe(2);
		// A new option clears the old one's damage type.
		await redraw(sheet, () => change(sheetSelect("system.picks.0.option"), "fleet"));
		await waitFor(() => item.system.picks[0]?.option === "fleet", { message: "the new pick" });
		expect(item.system.picks[0].pick).toBe("");
		await sheet.close();
	}, BUILDING);

	it("stacks a cross-class Uncanny Dodge I with an Explorer's on the sheet (p31, p42–43)", async () => {
		const agent = await makeActor("agent", { ...linked });
		const [explorer, pointman] = await giveItems(agent, "classes", ["Explorer", "Pointman"]);
		await pointman.update({ "system.picks": [{ ability: abilityKey("Cross-Class Ability"), option: "intruder: uncanny dodge" }] });
		const level = (cls, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" });
		await agent.update({ "system.advancement": [...Array(4).fill(explorer), ...Array(6).fill(pointman)].map(level) });
		await waitFor(() => agent.system.careerLevel === 10, { message: "Career Level 10" });
		await waitFor(() => agent.system.legacy["uncanny dodge"]?.stage === 2, { message: "Uncanny Dodge II" });
		expect(agent.system.legacy["uncanny dodge"].classes).toEqual(["Explorer", "Intruder"]);
		// Uncanny Dodge II: never flanked (p35).
		expect(agent.system.featEffects.neverFlanked).toBe(true);
		const sheet = await renderSheet(agent);
		const tag = await waitFor(() => [...sheet.element.querySelectorAll(".spycraft-abilities .spycraft-tag")]
			.find((entry) => entry.textContent.trim() === loc("spycraft.agent.legacyStage", { stage: 2 })), { message: "the legacy stage on the sheet" });
		expect(tag.closest("li").querySelector(".spycraft-ability__name").textContent).toMatch(/Uncanny dodge/i);
		await sheet.close();
	}, BUILDING);
});
