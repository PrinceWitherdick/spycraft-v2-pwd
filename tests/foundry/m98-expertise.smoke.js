/**
 * M98: the Virtuoso's field of expertise. Field of Expertise's key skill, its focus and a Profession focus picked on
 * the class sheet, with the insight, threat range and Meticulous going by them, and the sheet's warnings (p86–87);
 * Brain Trust's bonus lent through a directed check (p87); Professional Courtesy by the key skill's focus (p87).
 */
import { rollSkillCheck } from "../../module/actions/check.js";
import { teachWatchers } from "../../module/actions/directed.js";
import { rollRules, rollerContext } from "../../module/actions/feat-rules.js";
import { OWN_PICKS, optionPickKey } from "../../module/rules/feat-rules.js";
import { cardState } from "../../module/chat/check-card.js";
import { describe, expect, giveItems, it, makeActor, renderSheet, waitFor } from "./harness.js";
import { SLOW, change, everyDie, fillNext, linked, rollGcCheck, warningKeys, withDice } from "./helpers.js";

const FIELD = "Field of Expertise";
const expertiseWarnings = (actor) => warningKeys(actor).filter((key) => key.startsWith("spycraft.expertise.")).map((key) => key.split(".").pop());

/** A Virtuoso of so many levels, its prerequisites cleared, with Science (Engineering, Economy, Chemistry) and Profession (Architect). */
async function virtuoso(levels) {
	const actor = await makeActor("agent", linked);
	const [cls] = await giveItems(actor, "classes", "Virtuoso");
	if (cls.system.prerequisites) await cls.update({ "system.prerequisites": "" });
	await actor.update({
		"system.advancement": Array.from({ length: levels }, (_, index) => ({ class: cls.id, vitality: index ? 6 : 0, attribute: "" })),
		"system.skills.science.bought": [4, 1, 1, 1], "system.skills.science.focuses": ["Engineering", "Economy", "Chemistry"],
		"system.skills.profession.bought": [2], "system.skills.profession.focuses": ["Architect"]
	});
	await waitFor(() => actor.system.skills.science.ranks >= 7, { message: `Science ranks ${actor.system.skills.science.ranks}` });
	return { actor, cls };
}

/** Field of Expertise's picks set straight on the class: the key skill, its focus and the Profession focus. */
const pickField = (cls, skill, focuses) => cls.update({
	"system.picks": [{ ability: "field of expertise", option: skill }, ...focuses.map((option) => ({ ability: optionPickKey("field of expertise", OWN_PICKS), option }))]
});

describe("m98-expertise", () => {
	it("Field of Expertise's picks on the class sheet set the field, and the sheet warns until they're made (p86)", async () => {
		const { actor, cls } = await virtuoso(9);
		const index = cls.system.abilities.findIndex((ability) => ability.name === FIELD);
		const sheet = await renderSheet(cls);
		const field = (name) => sheet.element.querySelector(`[name="${name}"]`);
		change(field(`abilityPicks.${index}.0`), "science");
		await waitFor(() => actor.system.featEffects?.expertField?.[0]?.skill === "science", { message: "the key skill" });
		await waitFor(() => expertiseWarnings(actor).includes("noFocus"), { message: `warnings ${expertiseWarnings(actor)}` });
		expect(expertiseWarnings(actor).sort()).toEqual(["noFocus", "noProfession"]);
		// The two typed focuses, each in its own slot: the Profession focus first, so the key focus's slot stays empty.
		await waitFor(() => field(`ownPicks.${index}.1`), { message: "the focus fields" });
		expect(field(`ownPicks.${index}.0`).type).toBe("text");
		change(field(`ownPicks.${index}.1`), "Architect");
		await waitFor(() => actor.system.featEffects.expertField[0].focuses?.[1] === "Architect", { message: JSON.stringify(actor.system.featEffects.expertField) });
		expect(actor.system.featEffects.expertField[0].focuses[0]).toBe("");
		await waitFor(() => field(`ownPicks.${index}.0`), { message: "the re-rendered field" });
		change(field(`ownPicks.${index}.0`), "Engineering");
		await waitFor(() => actor.system.featEffects.expertField[0].focuses[0] === "Engineering", { message: JSON.stringify(actor.system.featEffects.expertField) });
		expect(actor.system.featEffects.expertField).toEqual([{ skill: "science", focuses: ["Engineering", "Architect"] }]);
		await waitFor(() => !expertiseWarnings(actor).length, { message: "no warnings" }).catch(() => {
			throw new Error(`warnings ${expertiseWarnings(actor)}; field ${JSON.stringify(actor.system.featEffects.expertField)}; all ${JSON.stringify(actor.system.warnings)}`);
		});
		await sheet.close();
		// A focus the agent doesn't have.
		await pickField(cls, "science", ["Physics", "Architect"]);
		await waitFor(() => expertiseWarnings(actor).includes("focusMissing"), { message: `warnings ${expertiseWarnings(actor)}` });
	}, SLOW);

	it("an agent's class sheet takes its ability picks but never changes the class itself", async () => {
		const { actor, cls } = await virtuoso(9);
		const index = cls.system.abilities.findIndex((ability) => ability.name === FIELD);
		const { tier, name } = { tier: cls.system.tier, name: cls.name };
		const sheet = await renderSheet(cls);
		const field = (fieldName) => sheet.element.querySelector(`[name="${fieldName}"]`);
		expect(Boolean(sheet.element.querySelector(".spycraft-class__locked"))).toBe(true);
		// It only reads (M194): no switch, and no field but the picks.
		expect(sheet.element.querySelector(".spycraft-edit-toggle")).toBe(null);
		for (const locked of ["name", "system.tier", "system.coreAbility", "system.table.0.abilities"]) expect(field(locked)).toBe(null);
		expect(field(`system.abilities.${index}.name`)).toBe(null);
		expect(sheet.element.querySelector("[data-action='addEntry']")).toBe(null);
		expect(field(`abilityPicks.${index}.0`).disabled).toBe(false);
		// A field for the class put in the form doesn't reach it; the pick sent with it does.
		const forced = Object.assign(document.createElement("input"), { name: "name", value: "Renamed" });
		sheet.element.querySelector(".spycraft-item-read").append(forced);
		change(field(`abilityPicks.${index}.0`), "science");
		await waitFor(() => actor.system.featEffects?.expertField?.[0]?.skill === "science", { message: "the key skill" });
		expect(cls.name).toBe(name);
		expect(cls.system.tier).toBe(tier);
		await sheet.close();
	}, SLOW);

	it("a check in the field takes the masteries' insight and threat range and Meticulous' error range; another focus doesn't (p86–87)", async () => {
		const { actor, cls } = await virtuoso(9);
		// Science/Economy is a plain check, not a Complex Task.
		await pickField(cls, "science", ["Economy", "Architect"]);
		await waitFor(() => actor.system.featEffects?.expertField?.[0]?.focuses?.[0] === "Economy", { message: "the field" });
		const inField = await rollGcCheck(actor, "science", "economy", { values: { focus: "Economy" }, natural: 10 });
		const outside = await rollGcCheck(actor, "science", "economy", { values: { focus: "Chemistry" }, natural: 10 });
		expect(Boolean(inField && outside), "both cards").toBe(true);
		const [field, other] = [cardState(inField), cardState(outside)];
		// Perfect Skill Mastery (Field of Expertise) at Level 9: +5 insight and 16–20.
		expect(field.bonus - other.bonus, JSON.stringify(field.modifiers)).toBe(5);
		expect([field.threat, other.threat]).toEqual([16, 20]);
		expect(field.error, "Meticulous").toBeLessThan(other.error);
		// The Profession focus is in the field; Meticulous isn't, being the key skill's alone.
		const profession = (focus) => rollRules(actor, "skill", { ...rollerContext(actor), skill: "profession", focus });
		expect(profession("Architect").threat).toBe(4);
		expect(profession("Architect").error).toBe(0);
		expect(profession("Soldier").threat).toBe(0);
	}, SLOW);

	it("Brain Trust's tutor lends their bonus to a watcher's next identical check in place of the synergy (p87)", async () => {
		const watcher = await makeActor("agent");
		const own = watcher.system.skills.analysis.bonuses.find((entry) => entry.attribute === "int").total;
		await teachWatchers({
			skill: "analysis", check: "appraise", ranks: 8, critical: false, watchers: [{ id: watcher.uuid, bonus: 2 }],
			tutor: { name: "Tutor", bonus: own + 9 }
		});
		fillNext({ dc: "15" });
		const card = await withDice(everyDie(10), () => rollSkillCheck(watcher, "analysis", { check: "appraise" }));
		const modifiers = cardState(card).modifiers;
		expect(modifiers.some((entry) => entry.type === "synergy" && entry.value === 2), JSON.stringify(modifiers)).toBe(false);
		expect(modifiers.find((entry) => entry.label === "unnamed")?.value, JSON.stringify(modifiers)).toBe(9);
	}, SLOW);

	it("Professional Courtesy starts NPCs with the key skill's focus 2 grades better at Level 8 (p87)", async () => {
		const { actor, cls } = await virtuoso(8);
		await pickField(cls, "science", ["Engineering", "Architect"]);
		await waitFor(() => actor.system.featEffects?.friendlyStart?.length === 2, { message: JSON.stringify(actor.system.featEffects?.friendlyStart) });
		const engineer = await makeActor("npc", { system: { threatLevel: 10, skilled: [{ skill: "science", grade: 10, focus: "Engineering" }] } });
		const chemist = await makeActor("npc", { system: { threatLevel: 10, skilled: [{ skill: "science", grade: 10, focus: "Chemistry" }] } });
		await waitFor(() => engineer.system.skills.science.ranks >= 10, { message: `science ranks ${engineer.system.skills.science.ranks}` });
		await waitFor(() => engineer.system.dispositionToward(actor.id) === "friendly", { message: engineer.system.dispositionToward(actor.id) });
		expect(chemist.system.dispositionToward(actor.id)).toBe("neutral");
	}, SLOW);
});
