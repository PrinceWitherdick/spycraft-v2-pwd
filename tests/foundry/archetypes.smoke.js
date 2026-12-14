/**
 * Archetypes (M35): the builder's Concept step fills a whole build from one,
 * level mode fills each later level from its plan, "Apply levels" takes the
 * agent on to the game's starting level, and the gear picks panel takes the
 * archetype's signature mission gear. Archetypes are built to Level 10 and
 * must pass the builder's own checks at each level, with every class level
 * where its plan puts it: three of them by default (one class all the way,
 * a base class into an expert class, and a plan that dips into a second base
 * class), every one under --full. tests/rules/archetypes.test.js checks every
 * plan's data.
 */
import { answerDialog, describe, expect, it, makeActor, renderSheet, sweep, waitFor } from "./harness.js";
import { BUILDING, builderWindow, change, click, find, redraw, setSetting, setting } from "./helpers.js";
import { expectClean } from "./sheet-checks.js";
import { ARCHETYPE_FLAG, applyMissionKit } from "../../module/actions/archetypes.js";
import { AgentBuilder, LEVELS_APPLIED_HOOK, windowId } from "../../module/apps/AgentBuilder.js";
import { ARCHETYPES, archetypeByKey } from "../../module/archetypes/index.js";
import { WARNING_STEPS } from "../../module/rules/creation.js";
import { SETTINGS } from "../../module/settings.js";
import { SYSTEM_ID } from "../../module/system-id.js";

/** Building and checking ten levels takes a while. */
const TEN_LEVELS = { timeout: 600_000 };

/** A new agent's builder, opened from its sheet's Build button. */
async function openBuilder(actor) {
	const sheet = await renderSheet(actor);
	await click(sheet, "[data-action=openBuilder]");
	return builderWindow(windowId(actor));
}

/** The blocking issues of a build or level, as their keys. */
const blocking = (status) => Object.values(status.steps).flatMap((step) => step.issues).filter((issue) => issue.blocking).map((issue) => issue.key);

/** The agent's warnings of the kinds the builder blocks on. */
const creationWarnings = (actor) => actor.system.warnings.map((warning) => warning.key.split(".").at(-1)).filter((key) => key in WARNING_STEPS);

/**
 * Fill a new agent's build from an archetype on the Concept step, name it and
 * finish it as the GM.
 * @param {string} key
 * @returns {Promise<{actor: Actor, builder: AgentBuilder}>}
 */
async function buildFrom(key) {
	const actor = await makeActor("agent");
	const builder = await openBuilder(actor);
	await redraw(builder, () => change(find(builder, "[name=name]"), `Smoke ${key}`));
	await redraw(builder, () => click(builder, `[data-action=chooseArchetype][data-archetype="${key}"]`));
	return { actor, builder };
}

/**
 * Click "Apply levels" and wait until it's done, counting the agent's builder
 * windows drawn meanwhile. A level that blocks opens with what blocks it: then
 * fail, saying what that is.
 * @param {AgentBuilder} level The level window showing.
 * @param {number} target The level it should reach.
 * @returns {Promise<number>} How many times a builder window was drawn for the agent.
 */
async function applyLevels(level, target) {
	const { actor } = level;
	let done = false;
	let drawn = 0;
	const hooks = {
		[LEVELS_APPLIED_HOOK]: Hooks.on(LEVELS_APPLIED_HOOK, (who) => {
			if (who === actor) done = true;
		}),
		renderAgentBuilder: Hooks.on("renderAgentBuilder", (app) => {
			if (app.actor === actor) drawn++;
		})
	};
	try {
		await click(level, "[data-action=finishLevels]");
		await waitFor(() => done, { timeout: 540_000, message: `Level ${target}` });
	} finally {
		for (const [name, id] of Object.entries(hooks)) Hooks.off(name, id);
	}
	const open = foundry.applications.instances.get(windowId(actor, "level"));
	if (actor.system.careerLevel < target) {
		throw new Error(`stopped at Level ${open?.draft?.level ?? actor.system.careerLevel + 1}: ${open ? JSON.stringify(blocking(open.status())) : "no window"}`);
	}
	return drawn;
}

/** Finish a build or level, saying yes to what's left unspent. */
async function finish(builder) {
	if (builder.status().confirm.length) answerDialog(() => "yes");
	await click(builder, "[data-action=finish]");
}

describe("archetypes", () => {
	it("are offered on the Concept step, and fill every step without broken text", async () => {
		const actor = await makeActor("agent");
		const builder = await openBuilder(actor);
		const cards = builder.element.querySelectorAll("[data-action=chooseArchetype]");
		expect(cards.length).toBe(ARCHETYPES.length);
		await redraw(builder, () => click(builder, "[data-action=chooseArchetype][data-archetype=gentlemanSpy]"));
		expect(builder.draft.archetype).toBe("gentlemanSpy");
		for (const step of builder.steps) {
			await redraw(builder, () => click(builder, `[data-action=goStep][data-step="${step}"]`));
			expectClean(builder.element, `the ${step} step`);
		}
		// Filling again over the choices made asks first; the default answer keeps them.
		const talent = builder.draft.items.find((item) => item.type === "talent")._id;
		await click(builder, "[data-action=goStep][data-step=concept]");
		let classes = null;
		answerDialog((dialog) => {
			classes = [...dialog.element.classList];
		});
		await click(builder, "[data-action=chooseArchetype][data-archetype=spymaster]");
		await waitFor(() => classes && builder.rendered, { message: "the confirmation" });
		expect(classes, "the confirmation in the system's look").toContain("spycraft-dialog");
		expect(builder.draft.archetype).toBe("gentlemanSpy");
		expect(builder.draft.items.find((item) => item.type === "talent")._id).toBe(talent);
		// The chosen card's button, clicked again, lets the archetype go and keeps what it filled.
		const chosen = find(builder, "[data-action=chooseArchetype][data-archetype=gentlemanSpy]");
		expect(chosen.getAttribute("aria-pressed")).toBe("true");
		expect(chosen.textContent.trim()).toBe(game.i18n.localize("spycraft.builder.selected"));
		await redraw(builder, () => chosen.click());
		expect(builder.draft.archetype).toBe("");
		expect(builder.draft.items.find((item) => item.type === "talent")._id).toBe(talent);
		expect(find(builder, "[data-action=chooseArchetype][data-archetype=gentlemanSpy]").getAttribute("aria-pressed")).toBe("false");
	}, BUILDING);

	it("each fill every step with nothing left to ask about or warn of (F-009)", async () => {
		for (const { key } of ARCHETYPES) {
			const { builder } = await buildFrom(key);
			const status = builder.status();
			expect(blocking(status), `${key}: nothing blocks`).toEqual([]);
			expect(status.confirm.map((issue) => issue.key), `${key}: nothing to confirm`).toEqual([]);
			expect(builder.preview.system.warnings.map((warning) => warning.key), `${key}: no warnings`).not.toContain("spycraft.warnings.featContactMissing");
			await builder.close();
		}
	}, { timeout: BUILDING.timeout * 4 });

	it("take an agent's signature mission gear with the picks left (p220–221)", async () => {
		const before = setting(SETTINGS.startingLevel);
		await setSetting(SETTINGS.startingLevel, 1);
		try {
			const { actor, builder } = await buildFrom("gentlemanSpy");
			await finish(builder);
			await waitFor(() => !builder.rendered && actor.system.careerLevel === 1, { message: "the build to be written", timeout: 45_000 });
			expect(actor.getFlag(SYSTEM_ID, ARCHETYPE_FLAG)).toBe("gentlemanSpy");
			const taken = await applyMissionKit(actor);
			expect(taken.length).toBeGreaterThan(0);
			expect(taken.every((item) => item.system.pick.source === "mission")).toBe(true);
			expect(actor.system.loadout.picks.over).toBe(false);
			// Nothing is taken twice.
			const again = await applyMissionKit(actor);
			expect(again.some((item) => taken.some((other) => other.name === item.name))).toBe(false);
			// A Possession the agent has with them counts as held; one left at home won't be on the mission.
			const wanted = taken.find((item) => item.system.carried === true);
			expect(wanted, "a kit item that can be left at home").toBeTruthy();
			const { name } = wanted;
			await wanted.update({ "system.pick.source": "possession", "system.carried": false });
			const atHome = await applyMissionKit(actor);
			expect(atHome.some((item) => item.name === name), "left at home, it's picked again").toBe(true);
			await actor.deleteEmbeddedDocuments("Item", atHome.map((item) => item.id));
			await wanted.update({ "system.carried": true });
			expect((await applyMissionKit(actor)).some((item) => item.name === name), "carried, it isn't").toBe(false);
		} finally {
			await setSetting(SETTINGS.startingLevel, before);
		}
	}, BUILDING);

	const sample = new Set(["digitalGhost", "teamLeader", "gentlemanSpy"]);
	for (const { key } of sweep(ARCHETYPES, (archetype) => sample.has(archetype.key))) {
		it(`build ${key} to Level 10 by its plan and the rules`, async () => {
			const archetype = archetypeByKey(key);
			const before = setting(SETTINGS.startingLevel);
			await setSetting(SETTINGS.startingLevel, 10);
			try {
				const { actor, builder } = await buildFrom(key);
				expect(blocking(builder.status())).toEqual([]);
				await finish(builder);
				await waitFor(() => !builder.rendered && actor.system.careerLevel === 1, { message: "Level 1 to be written", timeout: 45_000 });

				// Level 2 opens filled in from the plan; "Apply levels" takes the rest without drawing a window for each.
				const level = await builderWindow(windowId(actor, "level"));
				expect(level.draft.level).toBe(2);
				expect(blocking(level.status())).toEqual([]);
				expect(await applyLevels(level, 10)).toBe(0);
				expect(actor.system.careerLevel).toBe(10);
				expect(foundry.applications.instances.has(windowId(actor, "level"))).toBe(false);

				const classes = actor.system.advancement.map((entry) => actor.items.get(entry.class)?.name);
				expect(classes).toEqual(archetype.classes);
				expect(creationWarnings(actor)).toEqual([]);
				const { feats, proficiencies } = actor.system.allowances;
				expect(feats.taken).toBe(feats.allowed);
				expect(proficiencies.taken).toBe(proficiencies.allowed);
				expect(actor.items.some((item) => item.system.pick?.source === "possession")).toBe(true);

				// Every feat is one the plan wants, one an origin or class names, or an origin's "any … feat" filled: none fell back.
				const named = new Set([...actor.items].flatMap((item) => [...(item.system.grants ?? []), ...(item.system.abilities ?? []).flatMap((ability) => ability.grants ?? [])])
					.filter((grant) => grant.type === "feat").map((grant) => grant.text.toLowerCase()));
				const wanted = new Set(archetype.feats.map((name) => name.toLowerCase()));
				const strays = actor.items.filter((item) => item.type === "feat" && !item.system.choiceTree)
					.map((item) => item.name).filter((name) => !wanted.has(name.toLowerCase()) && !named.has(name.toLowerCase()));
				expect(strays, "feats off the plan").toEqual([]);
				// An ability with a list of options takes each once (Mad Skillz, p38).
				for (const cls of actor.items.filter((item) => item.type === "class")) {
					const picks = (cls.system.picks ?? []).filter((pick) => (cls.system.abilities.find((ability) => ability.name.toLowerCase() === pick.ability)?.options?.length ?? 0) > 2);
					expect(new Set(picks.map((pick) => `${pick.ability}:${pick.option}`)).size, `${cls.name}'s options`).toBe(picks.length);
				}
				// Feats have their options, and what the agent carries is a light load.
				const keys = actor.system.warnings.map((warning) => warning.key.split(".").at(-1));
				expect(keys.filter((warningKey) => ["featChoice", "featOptionNamed", "encumbered"].includes(warningKey))).toEqual([]);

				// Level 11 is past the plan, and the window says so (M209).
				await actor.update({ "system.xp": 200_000 });
				AgentBuilder.open(actor, { mode: "level" });
				const eleventh = await builderWindow(windowId(actor, "level"));
				expect(eleventh.draft.level).toBe(11);
				const name = game.i18n.localize(`spycraft.archetypes.${key}.name`);
				expect(eleventh.element.textContent).toContain(game.i18n.format("spycraft.archetypes.pastPlan", { name, level: 10 }));
				await eleventh.close();
			} finally {
				await setSetting(SETTINGS.startingLevel, before);
			}
		}, TEN_LEVELS);
	}
});
