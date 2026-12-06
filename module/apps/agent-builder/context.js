import { archetypeByKey } from "../../archetypes/index.js";
import { SAVES } from "../../config.js";
import { signed, t } from "../../i18n.js";
import { ARCHETYPE_LEVELS } from "../../rules/archetypes.js";
import { standingKey } from "../../rules/mission.js";
import { internals } from "./internals.js";
import { LEVEL_PARTIALS, draftItems, startingLevelSetting } from "./shared.js";
import {
	attributesContext, classContext, conceptContext, levelAttributesContext, levelClassContext, originContext, reviewContext
} from "./steps-concept-to-class.js";
import {
	descriptionContext, featsContext, gearContext, interestsContext, skillsContext, subplotsContext
} from "./steps-skills-to-gear.js";

/**
 * What the character builder (module/apps/AgentBuilder.js) draws: the rail,
 * summary and footer around the step showing, and which step context to
 * prepare. Each function takes the builder window.
 */

/** Each step's icon in the rail. */
const STEP_ICONS = Object.freeze({
	concept: "fa-lightbulb",
	attributes: "fa-dumbbell",
	origin: "fa-fingerprint",
	class: "fa-user-tie",
	skills: "fa-list-check",
	feats: "fa-star",
	interests: "fa-heart",
	subplots: "fa-masks-theater",
	description: "fa-id-card",
	gear: "fa-toolbox",
	review: "fa-clipboard-check"
});

/** An issue's mark in the list under the step's title. */
const STATUS_ICONS = Object.freeze({ done: "fa-circle-check", confirm: "fa-circle-question", blocked: "fa-circle-xmark" });

/** A step's status as the strip of steps marks it: a bare tick, question mark or exclamation mark after its name. */
const STEP_MARKS = Object.freeze({ done: "fa-check", confirm: "fa-question", blocked: "fa-exclamation" });

/**
 * What the window shows around the step, and the step's own context
 * (AgentBuilder#_prepareContext), once the draft and catalog are read.
 * @param {import("../AgentBuilder.js").AgentBuilder} app
 * @param {object} context ApplicationV2's own context, which this adds to.
 * @returns {Promise<object>}
 */
export async function windowContext(app, context) {
	const status = app.status();
	const steps = app.steps;
	const step = app.step;
	const index = steps.indexOf(step);
	const system = app.preview.system;
	const [talent] = draftItems(app, "talent");
	const [specialty] = draftItems(app, "specialty");
	const levelMode = app.mode === "level";
	// Level mode's steps have their own titles and hints, and some their own partials.
	const stepKey = levelMode ? "levelSteps" : "steps";
	return Object.assign(context, {
		step,
		levelMode,
		partial: `spycraft-builder-${levelMode ? (LEVEL_PARTIALS[step] ?? step) : step}`,
		stepTitle: t(`spycraft.builder.${stepKey}.${step}.title`),
		stepHint: t(`spycraft.builder.${stepKey}.${step}.hint`),
		issues: status.steps[step].issues.map((issue) => ({
			text: t(issue.key, issue.data),
			blocking: issue.blocking,
			icon: STATUS_ICONS[issue.blocking ? "blocked" : "confirm"]
		})),
		stepsLabel: t(levelMode ? "spycraft.builder.levelStepsLabel" : "spycraft.builder.stepsLabel"),
		summaryLabel: t("spycraft.builder.summaryLabel"),
		rail: steps.map((key, number) => ({
			key,
			// Chapter 1 numbers its steps from 0 (p14); a level's are counted from 1.
			number: levelMode ? number + 1 : number,
			label: t(`spycraft.builder.${stepKey}.${key}.title`),
			icon: STEP_ICONS[key],
			status: status.steps[key].status,
			statusIcon: STEP_MARKS[status.steps[key].status],
			statusLabel: t(`spycraft.builder.status.${status.steps[key].status}`),
			current: key === step
		})),
		summary: railSections(system, {
			agent: [
				["spycraft.agent.careerLevel", system.careerLevel],
				["spycraft.agent.talent", talent?.name ?? "—"],
				["spycraft.agent.specialty", specialty?.name ?? "—"],
				[levelMode ? "spycraft.agent.classLevels" : "spycraft.agent.class", classLine(app)]
			]
		}),
		first: index === 0,
		last: index === steps.length - 1,
		blocking: status.blocking,
		// A build waiting for the GM says so in place of what it lacks.
		blockingLine: app.locked ? t("spycraft.builder.review.waiting")
			: status.blocking ? t(levelMode ? "spycraft.builder.levelBlockingLine" : "spycraft.builder.blockingLine", { count: status.blocking })
				: t("spycraft.builder.ready"),
		canFinish: !status.blocking || game.user.isGM,
		isGM: game.user.isGM,
		archetype: archetypeContext(app),
		finishLevels: finishLevelsContext(app),
		...approvalContext(app),
		...await stepContext(app, step)
	});
}

/**
 * The footer's Finish, and where the GM's review of a player's build stands
 * (module/actions/build-review.js). A player's Finish sends the build; the
 * GM's approves it.
 */
function approvalContext(app) {
	const review = app.review;
	const { locked, reviewing } = app;
	const sends = app.mode === "create" && !game.user.isGM;
	const finish = reviewing ? { label: t("spycraft.builder.review.approve"), icon: "fa-stamp" }
		: sends ? { label: t("spycraft.builder.review.send"), icon: "fa-paper-plane" }
			: { label: t("spycraft.builder.finish"), icon: "fa-flag-checkered" };
	let banner = null;
	if (review?.state === "pending") {
		banner = {
			icon: "fa-hourglass-half",
			text: reviewing ? t("spycraft.builder.review.pendingLine", { user: game.users.get(review.user)?.name ?? "—" }) : t("spycraft.builder.review.waitingLine")
		};
	} else if (review?.state === "returned") banner = { icon: "fa-reply", text: t("spycraft.builder.review.returnedLine"), note: review.note };
	return {
		locked,
		reviewing,
		banner,
		finishLabel: finish.label,
		finishIcon: finish.icon
	};
}

/** The archetype the draft follows, and what it couldn't make as planned, for the banner over each step. */
function archetypeContext(app) {
	const kit = internals(app);
	const archetype = archetypeByKey(app.draft.archetype);
	if (!archetype) return null;
	const name = t(`spycraft.archetypes.${archetype.key}.name`);
	// Past the plan's last level (Level 10), the level is the player's own (M208).
	const pastPlan = app.mode === "level" && (app.draft.level ?? 0) > archetype.classes.length;
	const line = pastPlan
		? t("spycraft.archetypes.pastPlan", { name, level: archetype.classes.length })
		: t(app.mode === "level" ? "spycraft.archetypes.followingLevel" : "spycraft.archetypes.following", { name });
	return {
		icon: archetype.icon,
		line,
		notes: kit.archetypeNotes.map((entry) => t(entry.key, entry.data))
	};
}

/**
 * Level mode's "Apply remaining levels": shown while the archetype plans
 * more levels before the one the game starts at (p29). Each is gained in
 * turn and checked as any level is; the first that blocks stops it.
 * @returns {{label: string, hint: string}|null}
 */
function finishLevelsContext(app) {
	if (app.mode !== "level" || !archetypeByKey(app.draft.archetype)) return null;
	const target = Math.min(startingLevelSetting(), ARCHETYPE_LEVELS);
	if (app.actor.system.missionLevel != null || (app.draft.level ?? 0) >= target) return null;
	return {
		label: t("spycraft.archetypes.finishLevels", { level: target }),
		hint: t("spycraft.archetypes.finishLevelsHint", { level: target })
	};
}

/**
 * What the step showing needs.
 * @param {string} step
 * @returns {Promise<object>}
 */
async function stepContext(app, step) {
	if (app.mode === "level") {
		switch (step) {
			case "class": return levelClassContext(app);
			case "attributes": return levelAttributesContext(app);
			case "review": return reviewContext(app);
		}
	}
	switch (step) {
		case "concept": return conceptContext(app);
		case "attributes": return attributesContext(app);
		case "origin": return originContext(app);
		case "class": return classContext(app);
		case "skills": return skillsContext(app);
		case "feats": return featsContext(app);
		case "interests": return interestsContext(app);
		case "subplots": return subplotsContext(app);
		case "description": return descriptionContext(app);
		default: return gearContext(app);
	}
}

/**
 * The summary left of the step: who the agent is, then the derived
 * values (the book's Step 8, p61–62), worked out as the sheet does. They
 * follow every choice, so they stay in sight rather than having a step of
 * their own. Each section is captioned, so like values sit together.
 * @param {object} system The preview's derived values.
 * @param {{agent: [string, string|number][]}} rows The agent section's rows, as [label key, value].
 * @returns {{key: string, label: string, rows: {label: string, value: string|number}[]}[]}
 */
function railSections(system, { agent }) {
	const standing = standingKey(system.allegiance);
	const sections = {
		agent,
		health: [
			["spycraft.agent.vitality", system.vitality.max],
			["spycraft.agent.wounds", system.wounds.max]
		],
		combat: [
			["spycraft.agent.defense", system.defense.total],
			["spycraft.agent.initiative", signed(system.initiative.total)],
			["spycraft.agent.bab", signed(system.bab)],
			["spycraft.agent.melee", signed(system.attack.melee)],
			["spycraft.agent.ranged", signed(system.attack.ranged)],
			["spycraft.agent.speed", t("spycraft.agent.feet", { value: system.speed })]
		],
		saves: Object.keys(SAVES).map((save) => [`spycraft.saves.${save}`, signed(system.saves[save].total)]),
		checks: [
			["spycraft.agent.knowledge", signed(system.knowledge)],
			["spycraft.agent.request", signed(system.request)],
			["spycraft.agent.gearCheck", signed(system.gearCheck)],
			["spycraft.agent.actionDice", `${system.actionDice.count}d${system.actionDice.die}`]
		],
		standing: [
			["spycraft.agent.wealth", system.wealth.total],
			[`spycraft.agent.${standing}`, system[standing].toLocaleString(game.i18n.lang)]
		]
	};
	return Object.entries(sections).map(([key, rows]) => ({
		key,
		label: t(`spycraft.builder.railSections.${key}`),
		rows: rows.map(([label, value]) => ({ label: t(label), value }))
	}));
}

/** @returns {string} The classes with levels, as the rail's summary shows them ("Soldier 2 / Scout 1" in level mode). */
function classLine(app) {
	const classes = app.preview.system.classes.filter((cls) => cls.level > 0);
	return classes.map((cls) => (app.mode === "level" ? `${cls.name} ${cls.level}` : cls.name)).join(" / ") || "—";
}
