import { postTaskCard, registerTaskKind } from "../chat/task-card.js";
import { ATTRIBUTES } from "../config.js";
import { money, t } from "../i18n.js";
import { findCheck } from "../rules/checks-table.js";
import { CONTAGIONS, contagionIds, isDisease } from "../rules/contagions.js";
import {
	CONDITION_DURATIONS,
	CONTAGION_CONDITIONS,
	DAMAGE_AMOUNTS,
	INVENTION_FOCUSES,
	ONSET_TIMES,
	PERMANENCE,
	STRUCTURE_MATERIALS,
	contagionTask,
	inventedContagion,
	knownContagionTask,
	saveDcOf,
	structureTask
} from "../rules/inventions.js";
import { SETTINGS, getSetting, setSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { recordCash } from "./cash.js";
import { askFields, chooseOption, formDialog, liveSummary, registerCheckSituation } from "./check.js";
import { postResult, refuse } from "./check-results.js";
import { contagionName } from "./hazards.js";

/**
 * Inventions (p153–156): an Engineering, Genetics or Pharmacology check made
 * outside a Complex Task offers to start one, a structure from Table 2.40 or
 * a contagion from Table 2.41 (or one already in Table 4.70), and posts its
 * task card with each Challenge's DC and error range. A finished contagion
 * joins the world's contagions, which every contagion picker lists, and its
 * inventor gains it as Tradecraft gear.
 */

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
			liveSummary(root, ".spycraft-invention__summary", () => {
				const values = {};
				for (const element of root.querySelectorAll("[name]")) values[element.name] = element.type === "checkbox" ? element.checked : element.value;
				return taskLine(contagionTask(designOf(values, kind)));
			});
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
 * Ask which known contagion to culture or brew (Table 4.70), and how much more to spend.
 * @param {"disease"|"poison"} kind
 * @returns {Promise<{name: string, id: string, task: object}|null>}
 */
async function pickKnownContagion(kind) {
	const ids = contagionIds().filter((id) => CONTAGIONS[id] && (kind === "disease") === isDisease(id));
	const form = await askFields({
		title: t(`spycraft.invention.knownTitles.${kind}`),
		icon: "fa-solid fa-vial",
		fields: [
			{ name: "id", label: t("spycraft.invention.known"), options: ids.map((id) => ({ value: id, label: contagionName(id) })) },
			{ name: "steps", label: t("spycraft.invention.steps"), value: 0, min: 0 }
		],
		ok: t("spycraft.invention.start")
	});
	if (!form || !CONTAGIONS[form.id]) return null;
	const task = knownContagionTask(CONTAGIONS[form.id], kind, Number(form.steps) || 0);
	return task ? { name: contagionName(form.id), id: form.id, task } : null;
}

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
		if (complexTask) return null;
		const made = INVENTION_FOCUSES[focus];
		const choice = await chooseOption({
			title: t(`spycraft.invention.offerTitles.${focus}`),
			label: t("spycraft.invention.offer"),
			options: [
				...(made === "structure" ? [{ value: "structure", label: t("spycraft.invention.offers.structure") }] : [
					{ value: "new", label: t(`spycraft.invention.offers.new.${made}`) },
					{ value: "known", label: t(`spycraft.invention.offers.known.${made}`) }
				]),
				{ value: "roll", label: t("spycraft.invention.offers.roll") }
			]
		});
		if (choice === null) return false;
		if (choice === "roll") return null;
		const check = findCheck("science", focus);
		const base = check?.error ?? 1;
		let plan;
		if (choice === "structure") {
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
			name: t("spycraft.invention.taskName", { name: plan.name }), kind: "invention",
			// Each Challenge's error range beyond the check's own (1–2 for Genetics, 1 for the others).
			data: { ...plan.data, name: plan.name, extraError: plan.error - base, done: false }
		});
		return false;
	};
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
	await actor.createEmbeddedDocuments("Item", [{
		type: "gear", name: data.name,
		system: {
			category: "T", caliber: record.caliber,
			description: `<p>${foundry.utils.escapeHTML(phase("primary"))}</p><p>${foundry.utils.escapeHTML(phase("secondary"))}</p>`,
			source: t("spycraft.invention.source")
		},
		flags: { [SYSTEM_ID]: { contagion: `invented.${key}` } }
	}]);
	return `invented.${key}`;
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
	mayPost: (state, actor) => Boolean(actor?.isOwner),
	async onComplete(state, actor) {
		const data = state.invention;
		if (!data || data.done || !actor) return null;
		if (data.type === "contagion") {
			const id = await finishContagion(actor, data);
			if (!id) return null;
			return { invention: { ...data, done: true, contagion: id } };
		}
		await postResult(actor, t(`spycraft.invention.done.${data.type}`, { name: data.name }), [
			t(data.type === "structure" ? (data.permanent ? "spycraft.invention.permanent" : "spycraft.invention.temporary") : "spycraft.invention.knownDone")
		]);
		return { invention: { ...data, done: true } };
	}
};

/** Called during init. */
export function registerInventions() {
	for (const focus of Object.keys(INVENTION_FOCUSES)) registerCheckSituation(`science.${focus}`, inventionSituation(focus));
	registerTaskKind("invention", INVENTION_TASK);
}
