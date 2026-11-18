import { postTaskCard, registerTaskKind, taskState } from "../chat/task-card.js";
import { ATTRIBUTES } from "../config.js";
import { money, t, unitText, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { findCheck } from "../rules/checks-table.js";
import { CONTAGIONS, contagionIds, isDisease } from "../rules/contagions.js";
import { POISON_FLAG } from "../rules/covert-gear.js";
import {
	CONDITION_DURATIONS,
	CONTAGION_CONDITIONS,
	DAMAGE_AMOUNTS,
	INVENTION_FOCUSES,
	ONSET_TIMES,
	PERMANENCE,
	STRUCTURE_MATERIALS,
	TEAM_POISON_USES,
	contagionTask,
	foodGrown,
	inventedContagion,
	knownContagionTask,
	retryRiseFor,
	saveDcOf,
	structureRepair,
	structureTask,
	vaccineTask
} from "../rules/inventions.js";
import { askOrRun } from "../queries.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { registerGearPlay } from "../sheets/gear-play.js";
import { SYSTEM_ID } from "../system-id.js";
import { activeAgents } from "./action-dice.js";
import { recordCash } from "./cash.js";
import { askFields, formDialog, formValues, liveSummary, offerInstead, registerCheckSituation } from "./check.js";
import { actorRef, patientOf, postResult, refuse, registerResult } from "./check-results.js";
import { cureFromItem } from "./covert-gear.js";
import { contagionName, runningContagions } from "./hazards.js";
import { targetedActor } from "./scene.js";
import { exposeMaker } from "./sick-bay.js";
import { giveTeamGear } from "./team-gear.js";

/**
 * Inventions (p153–156): an Engineering, Genetics or Pharmacology check made
 * outside a Complex Task offers to start one, a structure from Table 2.40 or
 * a contagion from Table 2.41 (or one already in Table 4.70), and posts its
 * task card with each Challenge's DC and error range. A finished contagion
 * joins the world's contagions, which every contagion picker lists, and the
 * Tradecraft gear of its inventor and their team (module/actions/team-gear.js);
 * a poison comes with 3 doses (p156). M118 adds:
 * - a vaccine against a disease (p156–157), a Pharmacology task with the disease's Genetics numbers, whose item's
 *   Vaccinate cures it through the antidote flow;
 * - growing food with Genetics (p154), a plain check whose card's Apply reads foodGrown;
 * - a slow structure's money (p153): a Challenge's threat gives back and its error costs a quarter of the total on the
 *   cash ledger, a task that fails for good loses the materials, and repairStructure for the GC's panel;
 * - Genetics and Pharmacology tasks carry a retry rise of 2, lingering until each Challenge is done (p154, p157).
 */

/** The GC's side of a player's Vaccinate on another's character. */
const QUERY = `${SYSTEM_ID}.vaccinate`;

/** The flag on a vaccine's item naming the disease it cures (p156). */
export const VACCINE_FLAG = "vaccine";

/** How many effects each phase's form offers. */
const EFFECT_SLOTS = 3;

/**
 * The effects a phase's slots hold.
 * @param {object} form
 * @param {string} phase
 * @returns {import("../rules/inventions.js").ContagionEffectChoice[]}
 */
function effectsOf(form, phase) {
	const effects = [];
	for (let slot = 0; slot < EFFECT_SLOTS; slot++) {
		const value = (key) => form[`${phase}${slot}__${key}`];
		const type = value("type");
		if (type === "attribute") effects.push({ type, grade: Number(value("grade")) || 1, attribute: value("attribute"), permanent: value("permanent") || "none" });
		else if (type === "lethal") effects.push({ type, grade: Number(value("grade")) || 1 });
		else if (type === "condition") effects.push({ type, condition: value("condition"), duration: value("duration") || "base" });
	}
	return effects;
}

/**
 * The design a contagion form holds.
 * @param {object} form
 * @param {"disease"|"poison"} kind
 * @returns {import("../rules/inventions.js").ContagionDesign}
 */
const designOf = (form, kind) => ({
	kind,
	onset: Number(form.onset) || 1,
	save: Number(form.save) || 1,
	primary: effectsOf(form, "primary"),
	secondary: effectsOf(form, "secondary"),
	secondaryOnsetCut: Number(form.secondaryOnsetCut) || 0,
	secondarySaveCut: Number(form.secondarySaveCut) || 0,
	contagious: kind === "disease" && Boolean(form.contagious),
	immunity: Boolean(form.immunity),
	steps: Number(form.steps) || 0
});

/**
 * A line summing a design's task up.
 * @param {ReturnType<typeof contagionTask>} task
 * @returns {string}
 */
const taskLine = (task) => (task.refused
	? t(`spycraft.invention.refused.${task.refused}`)
	: t("spycraft.invention.summary", { dc: task.dc, error: task.error, challenges: task.challenges, caliber: task.caliber }));

/**
 * Ask for a new contagion's design (Table 2.41).
 * @param {"disease"|"poison"} kind
 * @returns {Promise<{name: string, design: object, task: object}|null>}
 */
async function designContagion(kind) {
	const units = (index) => t(`spycraft.time.${ONSET_TIMES[kind][index].split(" ")[1]}`);
	const conditionKeys = Object.keys(CONTAGION_CONDITIONS);
	const form = await formDialog("invention-contagion", {
		disease: kind === "disease",
		onsetOptions: ONSET_TIMES[kind].map((time, index) => ({ value: index + 1, label: `${index + 1}: ${time.split(" ")[0]} ${units(index)}` })),
		saveOptions: Array.from({ length: 9 }, (_, index) => ({ value: index + 1, label: `${index + 1}: DC ${saveDcOf(index + 1)}` })),
		phases: ["primary", "secondary"].map((phase) => ({
			label: t(`spycraft.invention.phases.${phase}`),
			slots: Array.from({ length: EFFECT_SLOTS }, (_, slot) => ({ prefix: `${phase}${slot}__` }))
		})),
		typeOptions: ["", "attribute", "lethal", "condition"].map((value) => ({ value, label: t(`spycraft.invention.types.${value || "none"}`) })),
		gradeOptions: DAMAGE_AMOUNTS.attribute.map((amount, index) => ({ value: index + 1, label: `${index + 1}: ${amount} / ${DAMAGE_AMOUNTS.lethal[index]}` })),
		attributeOptions: ATTRIBUTES.map((key) => ({ value: key, label: t(`spycraft.attributes.${key}`) })),
		permanentOptions: Object.keys(PERMANENCE).map((value) => ({ value, label: t(`spycraft.invention.permanence.${value}`) })),
		conditionOptions: conditionKeys.map((value) => ({ value, label: t(`spycraft.conditions.${value}`) })),
		durationOptions: Object.keys(CONDITION_DURATIONS).map((value) => ({
			value, label: t(`spycraft.invention.durations.${value}`, { unit: t(`spycraft.time.${CONDITION_DURATIONS[value][kind]}`) })
		}))
	}, t(`spycraft.invention.titles.${kind}`), {
		label: t("spycraft.invention.start"), icon: "fa-solid fa-flask", okIcon: "fa-solid fa-list-check", width: 640,
		render: (event, dialog) => {
			const root = dialog.element.querySelector(".spycraft-invention");
			if (!root) return;
			liveSummary(root, ".spycraft-invention__summary", () => taskLine(contagionTask(designOf(formValues(root), kind))));
		}
	});
	if (!form) return null;
	const design = designOf(form, kind);
	const task = contagionTask(design);
	if (task.refused) return refuse(`spycraft.invention.refused.${task.refused}`);
	const name = String(form.name ?? "").trim() || t(`spycraft.invention.unnamed.${kind}`);
	return { name, design, task };
}

/**
 * Ask which contagion of a list to work on, and how much more to spend.
 * @param {string[]} ids
 * @param {{title: string, icon: string, hint?: string, label: string}} dialog
 * @param {(id: string, steps: number) => object|null} taskFor
 * @returns {Promise<{name: string, id: string, task: object}|null>}
 */
async function pickContagion(ids, { title, icon, hint, label }, taskFor) {
	const form = await askFields({
		title, icon, hint,
		fields: [
			{ name: "id", label, options: ids.map((id) => ({ value: id, label: contagionName(id) })) },
			{ name: "steps", label: t("spycraft.invention.steps"), value: 0, min: 0 }
		],
		ok: t("spycraft.invention.start")
	});
	if (!form || !ids.includes(form.id)) return null;
	const task = taskFor(form.id, Number(form.steps) || 0);
	return task ? { name: contagionName(form.id), id: form.id, task } : null;
}

/**
 * Ask which known contagion to culture or brew (Table 4.70), and how much more to spend.
 * @param {"disease"|"poison"} kind
 * @returns {Promise<{name: string, id: string, task: object}|null>}
 */
const pickKnownContagion = (kind) => pickContagion(
	contagionIds().filter((id) => CONTAGIONS[id] && (kind === "disease") === isDisease(id)),
	{ title: t(`spycraft.invention.knownTitles.${kind}`), icon: "fa-solid fa-vial", label: t("spycraft.invention.known") },
	(id, steps) => knownContagionTask(CONTAGIONS[id], kind, steps)
);

/**
 * Ask which disease a vaccine fights (p156): any of Table 4.70's or the world's invented ones, and how much more to spend.
 * @returns {Promise<{name: string, id: string, task: object}|null>}
 */
const pickVaccine = () => pickContagion(
	contagionIds().filter((id) => isDisease(id)),
	{ title: t("spycraft.invention.vaccineTitle"), icon: "fa-solid fa-syringe", hint: t("spycraft.invention.vaccineHint"), label: t("spycraft.invention.vaccineDisease") },
	vaccineTask
);

/**
 * Ask for a structure (Table 2.40), and pay a slow one's cost.
 * @param {Actor} actor
 * @returns {Promise<{name: string, structure: object}|null>}
 */
async function designStructure(actor) {
	const form = await askFields({
		title: t("spycraft.invention.titles.structure"),
		icon: "fa-solid fa-trowel-bricks",
		hint: t("spycraft.invention.structureHint"),
		fields: [
			{ name: "name", label: t("spycraft.invention.name"), text: true },
			{ name: "squares", label: t("spycraft.invention.squares"), value: 4, min: 1 },
			{ name: "material", label: t("spycraft.invention.material"), options: Object.keys(STRUCTURE_MATERIALS).map((key) => ({ value: key, label: t(`spycraft.invention.materials.${key}`) })) },
			{ name: "pace", label: t("spycraft.invention.pace"), options: [{ value: "quick", label: t("spycraft.invention.quick") }, { value: "slow", label: t("spycraft.invention.slow") }] }
		],
		ok: t("spycraft.invention.start")
	});
	if (!form) return null;
	const slow = form.pace === "slow";
	const structure = structureTask({ squares: Number(form.squares), material: form.material, slow });
	if (structure.refused) return refuse(`spycraft.invention.refused.${structure.refused}`);
	// A slow structure's cost is paid once, as building starts (p153).
	if (structure.cost && !(await recordCash(actor, -structure.cost, t("spycraft.invention.ledger", { name: form.name || t("spycraft.invention.unnamed.structure") })))) return null;
	return { name: String(form.name ?? "").trim() || t("spycraft.invention.unnamed.structure"), structure: { ...structure, material: form.material, squares: Number(form.squares) } };
}

/**
 * The situation of an Engineering, Genetics or Pharmacology check (registerCheckSituation): outside a Complex Task's
 * Challenge, it offers to start an invention, and posts its task card in place of the roll.
 * @param {string} focus
 */
function inventionSituation(focus) {
	return async (actor, { complexTask }) => {
		if (complexTask?.message) return challengeSituation(actor, complexTask);
		if (complexTask) return null;
		const made = INVENTION_FOCUSES[focus];
		const kinds = Object.entries(INVENTION_KINDS).filter(([, kind]) => kind.makes.includes(made));
		const choice = await offerInstead({
			title: t(`spycraft.invention.offerTitles.${focus}`),
			label: t("spycraft.invention.offer"),
			options: [
				...kinds.map(([, kind]) => ({ value: kind.choice, label: kind.offer(made) })),
				// Genetics grows food (p154).
				...(made === "disease" ? [{ value: "food", label: t("spycraft.invention.offers.food") }] : [])
			],
			roll: t("spycraft.invention.offers.roll")
		});
		if (!choice) return choice;
		// Growing food is the check itself, with no DC: its card's Apply says what grew (p154).
		if (choice === "food") {
			return { reason: t("spycraft.invention.foodReason"), state: { apply: { kind: "food", by: "owner", noDc: true, patient: actorRef(actor) } } };
		}
		const [type, kind] = kinds.find(([, entry]) => entry.choice === choice) ?? [];
		const plan = kind ? await kind.plan(actor, made) : null;
		if (!plan) return false;
		const { task } = plan;
		const base = findCheck("science", focus)?.error ?? 1;
		await postTaskCard({
			actor: actor.uuid, skill: "science", check: focus, attribute: "int", dc: task.dc, challenges: task.challenges,
			name: kind.title?.(plan.name) ?? t("spycraft.invention.taskName", { name: plan.name }), kind: "invention",
			// A Genetics or Pharmacology retry adds 2 to the error range until its Challenge is done (p154, p157).
			retryRise: retryRiseFor(focus),
			// Each Challenge's error range beyond the check's own (1–2 for Genetics, 1 for the others).
			data: { type, ...plan.data, name: plan.name, extraError: task.error - base, done: false }
		});
		return false;
	};
}

/**
 * A Challenge rolled from an invention's task card: a slow structure's threat or error leaves its money on the card
 * for Apply (p153), and a task with a retry rise counts its own retries, so the roll adds none for the scene (p154).
 * @param {Actor} actor
 * @param {{message: string}} complexTask
 * @returns {object|null}
 */
function challengeSituation(actor, complexTask) {
	const state = taskState(game.messages.get(complexTask.message));
	if (!state) return null;
	const data = state.invention;
	const part = state.retryRise ? { retryHandled: true } : {};
	if (data?.type === "structure" && data.permanent) {
		part.state = { apply: { kind: "structure", by: "owner", tiers: ["threat", "error"], task: complexTask.message, patient: actorRef(actor) } };
	}
	return Object.keys(part).length ? part : null;
}

/**
 * Keep a finished contagion in the world, and give its inventor it as Tradecraft gear (p154, p156).
 * @param {Actor} actor
 * @param {object} data The task's `invention`.
 * @returns {Promise<string|null>} The contagion's id.
 */
async function finishContagion(actor, data) {
	const record = inventedContagion(data.design);
	if (!record) return null;
	const key = foundry.utils.randomID();
	const inventions = foundry.utils.deepClone(getSetting(SETTINGS.inventions) ?? { contagions: {} });
	inventions.contagions = { ...(inventions.contagions ?? {}), [key]: { ...record, name: data.name, inventor: actor.uuid } };
	await setSetting(SETTINGS.inventions, inventions);
	const phase = (stage) => t("spycraft.invention.phaseLine", {
		phase: t(`spycraft.invention.phases.${stage}`), onset: `${record[stage].onset.formula} ${t(`spycraft.time.${record[stage].onset.unit}`)}`,
		dc: record[stage].dc, effect: record[stage].text
	});
	const poison = data.design?.kind === "poison";
	// A poison plays as a Poison pick, by the contagion it names: 3 doses gained with a pick, and no antidotes (p156).
	await giveTeamGear(actor, {
		type: "gear", name: data.name,
		system: {
			category: "T", caliber: record.caliber, ...(poison ? { gearKind: "poison" } : {}),
			description: `<p>${foundry.utils.escapeHTML(phase("primary"))}</p><p>${foundry.utils.escapeHTML(phase("secondary"))}</p>`,
			source: t("spycraft.invention.source")
		},
		flags: { [SYSTEM_ID]: { contagion: `invented.${key}`, ...(poison ? { [POISON_FLAG]: { doses: TEAM_POISON_USES, antidotes: 0 } } : {}) } }
	});
	return `invented.${key}`;
}

/**
 * Give a finished vaccine's maker its item (p156): it cures the disease it fights.
 * @param {Actor} actor
 * @param {object} data The task's `invention`.
 * @returns {Promise<Item|null>}
 */
async function finishVaccine(actor, data) {
	const [item] = await actor.createEmbeddedDocuments("Item", [{
		type: "gear", name: t("spycraft.invention.vaccineItem", { name: data.name }),
		system: {
			category: "T", caliber: data.caliber ?? 1,
			description: `<p>${foundry.utils.escapeHTML(t("spycraft.invention.vaccineText", { name: data.name }))}</p>`,
			source: t("spycraft.invention.vaccineSource")
		},
		flags: { [SYSTEM_ID]: { [VACCINE_FLAG]: data.contagion } }
	}]);
	return item ?? null;
}

/**
 * What a contagion's or a vaccine's task card keeps of its task: its time factor and caliber.
 * @param {{task: {caliber: number, timeFactor: number}}} picked What the dialog gave.
 * @returns {{caliber: number, timeFactor: number}}
 */
const contagionPlan = ({ task }) => ({ timeFactor: task.timeFactor, caliber: task.caliber });

/**
 * A contagion's or a vaccine's lines on its task card.
 * @param {object} data The task's `invention`.
 * @returns {string[]}
 */
const contagionLines = (data) => [
	t("spycraft.invention.caliberLine", { caliber: data.caliber }),
	...(data.timeFactor > 1 ? [t("spycraft.invention.timeFactor", { factor: data.timeFactor })] : [])
];

/**
 * @typedef {object} InventionKind
 * @property {string[]} makes What a focus invents (INVENTION_FOCUSES) for the kind to be offered.
 * @property {string} choice Its value in the check's offer.
 * @property {(made: string) => string} offer Its label in the offer.
 * @property {(actor: Actor, made: string) => Promise<{name: string, task: {dc: number, error: number, challenges: number}, data: object}|null>} plan
 *   Ask what to make: its name, the task's numbers, and what the task's `invention` keeps besides its type.
 * @property {(name: string) => string} [title] The task's name, when it isn't "Invent ...".
 * @property {(data: object) => string[]} lines More lines for its task card.
 * @property {(actor: Actor, data: object) => Promise<object|null>} finish What completing it does, once: more for the
 *   task's `invention`, or null if it couldn't be made.
 * @property {(data: object) => string|null} lost The line for the materials a failed task loses (p153–157), or null.
 */

/**
 * Each kind of invention a Science check outside a Complex Task offers to start (p153–157), by the type its task keeps.
 * @type {Record<string, InventionKind>}
 */
const INVENTION_KINDS = {
	structure: {
		makes: ["structure"], choice: "structure",
		offer: () => t("spycraft.invention.offers.structure"),
		async plan(actor) {
			const built = await designStructure(actor);
			return built ? { name: built.name, task: built.structure, data: built.structure } : null;
		},
		lines: (data) => [
			t(data.permanent ? "spycraft.invention.slowLine" : "spycraft.invention.quickLine", {
				squares: data.squares, material: t(`spycraft.invention.materials.${data.material}`),
				cost: money(data.cost), weeks: data.weeks, minutes: data.minutes
			}),
			...(data.permanent ? [t("spycraft.invention.structureTiers", { refund: money(data.threatRefund), cost: money(data.errorCost) })] : [])
		],
		async finish(actor, data) {
			await postResult(actor, t("spycraft.invention.done.structure", { name: data.name }), [
				t(data.permanent ? "spycraft.invention.permanent" : "spycraft.invention.temporary")
			]);
			return {};
		},
		// A quick structure uses what's at hand, so it loses nothing.
		lost: (data) => (data.permanent ? t("spycraft.invention.materialsLostCost", { cost: money(data.cost) }) : null)
	},
	contagion: {
		makes: ["disease", "poison"], choice: "new",
		offer: (made) => t(`spycraft.invention.offers.new.${made}`),
		async plan(_actor, made) {
			const designed = await designContagion(made);
			return designed ? { name: designed.name, task: designed.task, data: { kind: made, design: designed.design, ...contagionPlan(designed) } } : null;
		},
		lines: contagionLines,
		async finish(actor, data) {
			const id = await finishContagion(actor, data);
			return id ? { contagion: id } : null;
		},
		lost: () => t("spycraft.invention.materialsLost")
	},
	known: {
		makes: ["disease", "poison"], choice: "known",
		offer: (made) => t(`spycraft.invention.offers.known.${made}`),
		async plan(_actor, made) {
			const known = await pickKnownContagion(made);
			return known ? { name: known.name, task: known.task, data: { contagion: known.id, kind: made, ...contagionPlan(known) } } : null;
		},
		lines: contagionLines,
		async finish(actor, data) {
			await postResult(actor, t("spycraft.invention.done.known", { name: data.name }), [t("spycraft.invention.knownDone")]);
			return {};
		},
		lost: () => t("spycraft.invention.materialsLost")
	},
	// Pharmacology makes a vaccine (p156).
	vaccine: {
		makes: ["poison"], choice: "vaccine",
		offer: () => t("spycraft.invention.offers.vaccine"),
		async plan() {
			const vaccine = await pickVaccine();
			// The maker's errors expose them to the disease (p157), so its kind is the disease's.
			return vaccine ? { name: vaccine.name, task: vaccine.task, data: { contagion: vaccine.id, kind: "disease", ...contagionPlan(vaccine) } } : null;
		},
		title: (name) => t("spycraft.invention.vaccineName", { name }),
		lines: contagionLines,
		async finish(actor, data) {
			const item = await finishVaccine(actor, data);
			await postResult(actor, t("spycraft.invention.done.vaccine", { name: data.name }), [t("spycraft.invention.vaccineJoins", { name: actor.name, item: item?.name ?? "" })]);
			return {};
		},
		lost: () => t("spycraft.invention.materialsLost")
	}
};

/**
 * An invention on its Complex Task card (module/chat/task-card.js): its inventor may post it, each Challenge takes
 * its error range, and once it's complete, its kind finishes it, once.
 * @type {import("../chat/task-card.js").TaskKind}
 */
const INVENTION_TASK = {
	lines: (state) => {
		const data = state.invention;
		const kind = INVENTION_KINDS[data?.type];
		if (!kind) return [];
		return [
			...kind.lines(data).map((text) => ({ text })),
			...(data.done ? [{ text: t(`spycraft.invention.done.${data.type}`, { name: data.name }), tone: "good" }] : [])
		];
	},
	error: (state) => Math.max(0, state.invention?.extraError ?? 0),
	// A Challenge's error exposes a disease's or poison's maker to its lowest secondary effect (p154, p157; M95).
	onError: (state, actor) => exposeMaker(actor, state.invention).then(() => undefined),
	mayPost: (state, actor) => Boolean(actor?.isOwner),
	async onComplete(state, actor) {
		const data = state.invention;
		const kind = INVENTION_KINDS[data?.type];
		if (!kind || data.done || !actor) return null;
		const more = await kind.finish(actor, data);
		return more ? { invention: { ...data, ...more, done: true } } : null;
	},
	// A critical failure that takes the Challenges below 0 loses the materials, which a retry must buy again (p153–157).
	// Running out of time isn't one.
	async onFailed(state, progress) {
		const data = state.invention;
		const line = progress?.late ? null : INVENTION_KINDS[data?.type]?.lost(data);
		if (line) await postResult(fromUuidSync(state.actor) ?? null, t("spycraft.invention.failedTitle", { name: data.name }), [line]);
	}
};

/* -------------------------------------------- */
/*  A slow structure's money (p153)              */
/* -------------------------------------------- */

/**
 * A slow structure's Challenge, from its card's Apply (p153): a threat gives back a quarter of the total cost (at
 * least $1,000), and an error costs a quarter again to go on.
 * @type {import("./check-results.js").ResultHandler}
 */
const STRUCTURE_RESULT = {
	label: "spycraft.invention.applyStructure",
	async run(_message, state, tier) {
		const actor = patientOf(state);
		const data = taskState(game.messages.get(state.apply.task))?.invention;
		if (!actor || !data) return warn("spycraft.check.gone");
		const lines = [];
		if (tier === "threat" && data.threatRefund) {
			await recordCash(actor, data.threatRefund, t("spycraft.invention.refundLedger", { name: data.name }));
			lines.push(t("spycraft.invention.refund", { cost: money(data.threatRefund) }));
		}
		if (tier === "error" && data.errorCost) {
			const paid = await recordCash(actor, -data.errorCost, t("spycraft.invention.errorLedger", { name: data.name }));
			lines.push(t(paid ? "spycraft.invention.errorPaid" : "spycraft.invention.errorOwed", { cost: money(data.errorCost) }));
		}
		if (lines.length) await postResult(actor, t("spycraft.invention.structureResult", { name: data.name }), lines);
	}
};

/**
 * Repair a structure (p153), from the GC's panel: no check, $250 and 4 hours a broken 5-ft. square, paid by an agent
 * if one is named. A structure with every square broken is destroyed instead, and must be built again. GC only.
 * @returns {Promise<ChatMessage|null>}
 */
export async function repairStructure() {
	if (!game.user.isGM) return null;
	const agents = activeAgents();
	const form = await askFields({
		title: t("spycraft.invention.repairTitle"), icon: "fa-solid fa-trowel-bricks", hint: t("spycraft.invention.repairHint"),
		fields: [
			{ name: "name", label: t("spycraft.invention.name"), text: true },
			{ name: "squares", label: t("spycraft.invention.repairSquares"), value: 1, min: 1 },
			{ name: "total", label: t("spycraft.invention.repairTotal"), value: 0, min: 0 },
			{
				name: "payer", label: t("spycraft.invention.repairPayer"),
				options: [{ value: "", label: t("spycraft.invention.repairNoPayer") }, ...agents.map((actor) => ({ value: actor.uuid, label: actor.name }))]
			}
		],
		ok: t("spycraft.invention.repair")
	});
	if (!form) return null;
	const name = String(form.name ?? "").trim() || t("spycraft.invention.unnamed.structure");
	const repair = structureRepair({ squares: Number(form.squares), total: Number(form.total) });
	const title = t("spycraft.invention.repairCard", { name });
	if (repair.refused === "destroyed") return postResult(null, title, [t("spycraft.invention.destroyed", { name })]);
	if (repair.refused) return refuse(`spycraft.invention.refused.${repair.refused}`) || null;
	const payer = form.payer ? fromUuidSync(form.payer) : null;
	if (payer && !(await recordCash(payer, -repair.cost, t("spycraft.invention.repairLedger", { name })))) return null;
	return postResult(payer, title, [
		t("spycraft.invention.repaired", { name, squares: repair.squares, cost: money(repair.cost), hours: repair.hours }),
		...(payer ? [t("spycraft.invention.repairPaid", { name: payer.name, cost: money(repair.cost) })] : [])
	]);
}

/* -------------------------------------------- */
/*  Growing food (p154)                          */
/* -------------------------------------------- */

/**
 * A Genetics check that grows food, from its card's Apply (p154): its result in man-days, in a month; a threat in 2
 * weeks, an error in 2 months, a critical success twice as much and a critical failure none.
 * @type {import("./check-results.js").ResultHandler}
 */
const FOOD_RESULT = {
	label: "spycraft.invention.applyFood",
	async run(_message, state, tier) {
		const actor = patientOf(state);
		if (!actor) return;
		const food = foodGrown(cardOutcome(state).result, tier);
		await postResult(actor, t("spycraft.invention.foodTitle", { name: actor.name }), [
			t(food.manDays ? "spycraft.invention.foodGrown" : "spycraft.invention.foodNone", { days: food.manDays, time: unitText(food.time.count, food.time.unit) })
		]);
	}
};

/* -------------------------------------------- */
/*  Vaccinate (p156)                             */
/* -------------------------------------------- */

/**
 * Whether a vaccine cures a running contagion: only the disease it fights.
 * @param {Item} item
 * @param {{contagion: string}} entry A running contagion's (runningContagions).
 * @returns {boolean}
 */
const vaccineCures = (item, entry) => Boolean(item.getFlag(SYSTEM_ID, VACCINE_FLAG)) && entry.contagion === item.getFlag(SYSTEM_ID, VACCINE_FLAG);

/**
 * The patient's running disease a vaccine cures.
 * @param {Item} item
 * @param {Actor} patient
 * @returns {object|undefined} The running contagion's entry (runningContagions).
 */
const curedBy = (item, patient) => runningContagions(patient).find((entry) => vaccineCures(item, entry));

/**
 * Give a vaccine to the character targeted, or its owner: it cures the disease it fights (p156), through the same
 * treatment an antidote's cure takes (module/actions/hazards.js treatContagion).
 * @param {Item} item
 */
async function vaccinate(item) {
	const actor = item.parent;
	const disease = item.getFlag(SYSTEM_ID, VACCINE_FLAG);
	const patient = targetedActor() ?? actor;
	const running = patient ? curedBy(item, patient) : null;
	if (!running) return warn("spycraft.invention.notSick", { name: patient?.name ?? "—", disease: contagionName(disease ?? "") });
	const lines = await askOrRun(QUERY, answerVaccine, { item: item.uuid, target: patient.uuid, entry: running.id }, { local: patient.isOwner });
	if (!lines?.length) return null;
	return postResult(actor, item.name, lines);
}

/**
 * Cure a vaccine's disease in someone the asking user can't update. Only for a vaccine the user owns, and only its disease.
 * @param {{item: string, target: string, entry: string}} request
 * @param {{user: User}} options
 * @returns {Promise<string[]|null>}
 */
const answerVaccine = (request, { user }) => cureFromItem(request, user, vaccineCures);

/**
 * The gear sheet's line and button for a vaccine.
 * @param {Item} item
 * @param {import("../sheets/gear-play.js").GearPlayHelpers} helpers
 */
function vaccinePlay(item, { editable, button }) {
	const disease = item.getFlag(SYSTEM_ID, VACCINE_FLAG);
	if (!disease) return null;
	return {
		lines: [t("spycraft.invention.vaccineLine", { disease: contagionName(disease) })],
		buttons: editable ? [button("vaccinate", "spycraft.invention.vaccinate", "fa-solid fa-syringe")] : []
	};
}

/** Called during init. */
export function registerInventions() {
	for (const focus of Object.keys(INVENTION_FOCUSES)) registerCheckSituation(`science.${focus}`, inventionSituation(focus));
	registerTaskKind("invention", INVENTION_TASK);
	registerResult("structure", STRUCTURE_RESULT);
	registerResult("food", FOOD_RESULT);
	CONFIG.queries[QUERY] = answerVaccine;
	registerGearPlay("vaccine", { order: 72, context: vaccinePlay, actions: { vaccinate } });
}
