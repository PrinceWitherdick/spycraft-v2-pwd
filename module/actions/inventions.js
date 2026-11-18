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
import { contagionName, runningContagions, treatContagion } from "./hazards.js";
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
		const choice = await offerInstead({
			title: t(`spycraft.invention.offerTitles.${focus}`),
			label: t("spycraft.invention.offer"),
			options: made === "structure" ? [{ value: "structure", label: t("spycraft.invention.offers.structure") }] : [
				{ value: "new", label: t(`spycraft.invention.offers.new.${made}`) },
				{ value: "known", label: t(`spycraft.invention.offers.known.${made}`) },
				// Genetics grows food (p154); Pharmacology makes a vaccine (p156).
				...(made === "disease" ? [{ value: "food", label: t("spycraft.invention.offers.food") }] : []),
				...(made === "poison" ? [{ value: "vaccine", label: t("spycraft.invention.offers.vaccine") }] : [])
			],
			roll: t("spycraft.invention.offers.roll")
		});
		if (!choice) return choice;
		// Growing food is the check itself, with no DC: its card's Apply says what grew (p154).
		if (choice === "food") {
			return { reason: t("spycraft.invention.foodReason"), state: { apply: { kind: "food", by: "owner", noDc: true, patient: actorRef(actor) } } };
		}
		const check = findCheck("science", focus);
		const base = check?.error ?? 1;
		let plan;
		if (choice === "vaccine") {
			const vaccine = await pickVaccine();
			if (!vaccine) return false;
			plan = {
				name: vaccine.name, title: t("spycraft.invention.vaccineName", { name: vaccine.name }),
				dc: vaccine.task.dc, error: vaccine.task.error, challenges: vaccine.task.challenges,
				// The maker's errors expose them to the disease (p157), so its kind is the disease's.
				data: { type: "vaccine", contagion: vaccine.id, kind: "disease", timeFactor: vaccine.task.timeFactor, caliber: vaccine.task.caliber }
			};
		} else if (choice === "structure") {
			const built = await designStructure(actor);
			if (!built) return false;
			plan = { name: built.name, dc: built.structure.dc, error: built.structure.error, challenges: built.structure.challenges, data: { type: "structure", ...built.structure } };
		} else if (choice === "known") {
			const known = await pickKnownContagion(made);
			if (!known) return false;
			plan = { name: known.name, dc: known.task.dc, error: known.task.error, challenges: known.task.challenges, data: { type: "known", contagion: known.id, kind: made, timeFactor: known.task.timeFactor, caliber: known.task.caliber } };
		} else {
			const designed = await designContagion(made);
			if (!designed) return false;
			plan = {
				name: designed.name, dc: designed.task.dc, error: designed.task.error, challenges: designed.task.challenges,
				data: { type: "contagion", kind: made, design: designed.design, timeFactor: designed.task.timeFactor, caliber: designed.task.caliber }
			};
		}
		await postTaskCard({
			actor: actor.uuid, skill: "science", check: focus, attribute: "int", dc: plan.dc, challenges: plan.challenges,
			name: plan.title ?? t("spycraft.invention.taskName", { name: plan.name }), kind: "invention",
			// A Genetics or Pharmacology retry adds 2 to the error range until its Challenge is done (p154, p157).
			retryRise: retryRiseFor(focus),
			// Each Challenge's error range beyond the check's own (1–2 for Genetics, 1 for the others).
			data: { ...plan.data, name: plan.name, extraError: plan.error - base, done: false }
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
 * An invention on its Complex Task card (module/chat/task-card.js): its inventor may post it, each Challenge takes
 * its error range, and once it's complete, a contagion is made, once.
 * @type {import("../chat/task-card.js").TaskKind}
 */
const INVENTION_TASK = {
	lines: (state) => {
		const data = state.invention;
		if (!data) return [];
		const lines = [];
		if (data.type === "structure") {
			lines.push({ text: t(data.permanent ? "spycraft.invention.slowLine" : "spycraft.invention.quickLine", {
				squares: data.squares, material: t(`spycraft.invention.materials.${data.material}`),
				cost: money(data.cost), weeks: data.weeks, minutes: data.minutes
			}) });
			if (data.permanent) lines.push({ text: t("spycraft.invention.structureTiers", { refund: money(data.threatRefund), cost: money(data.errorCost) }) });
		} else {
			lines.push({ text: t("spycraft.invention.caliberLine", { caliber: data.caliber }) });
			if (data.timeFactor > 1) lines.push({ text: t("spycraft.invention.timeFactor", { factor: data.timeFactor }) });
		}
		if (data.done) lines.push({ text: t(`spycraft.invention.done.${data.type}`, { name: data.name }), tone: "good" });
		return lines;
	},
	error: (state) => Math.max(0, state.invention?.extraError ?? 0),
	// A Challenge's error exposes a disease's or poison's maker to its lowest secondary effect (p154, p157; M95).
	onError: (state, actor) => exposeMaker(actor, state.invention).then(() => undefined),
	mayPost: (state, actor) => Boolean(actor?.isOwner),
	async onComplete(state, actor) {
		const data = state.invention;
		if (!data || data.done || !actor) return null;
		if (data.type === "contagion") {
			const id = await finishContagion(actor, data);
			if (!id) return null;
			return { invention: { ...data, done: true, contagion: id } };
		}
		if (data.type === "vaccine") {
			const item = await finishVaccine(actor, data);
			await postResult(actor, t("spycraft.invention.done.vaccine", { name: data.name }), [t("spycraft.invention.vaccineJoins", { name: actor.name, item: item?.name ?? "" })]);
			return { invention: { ...data, done: true } };
		}
		await postResult(actor, t(`spycraft.invention.done.${data.type}`, { name: data.name }), [
			t(data.type === "structure" ? (data.permanent ? "spycraft.invention.permanent" : "spycraft.invention.temporary") : "spycraft.invention.knownDone")
		]);
		return { invention: { ...data, done: true } };
	},
	// A critical failure that takes the Challenges below 0 loses the materials, which a retry must buy again (p153–157).
	// A quick structure uses what's at hand, so it loses nothing.
	// Running out of time isn't one.
	async onFailed(state, progress) {
		const data = state.invention;
		if (progress?.late || !data || (data.type === "structure" && !data.permanent)) return;
		const line = data.type === "structure" ? t("spycraft.invention.materialsLostCost", { cost: money(data.cost) }) : t("spycraft.invention.materialsLost");
		await postResult(fromUuidSync(state.actor) ?? null, t("spycraft.invention.failedTitle", { name: data.name }), [line]);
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
 * The patient's running disease a vaccine cures.
 * @param {Item} item
 * @param {Actor} patient
 * @returns {object|undefined} The running contagion's entry (runningContagions).
 */
const curedBy = (item, patient) => runningContagions(patient).find((entry) => entry.contagion === item.getFlag(SYSTEM_ID, VACCINE_FLAG));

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
async function answerVaccine(request, { user }) {
	const item = request?.item ? await fromUuid(request.item) : null;
	const target = request?.target ? await fromUuid(request.target) : null;
	if (!item?.testUserPermission(user, "OWNER") || !target) return null;
	const running = curedBy(item, target);
	if (!running || running.id !== request.entry) return null;
	return treatContagion(target, running.id, { cured: true }, null);
}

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
