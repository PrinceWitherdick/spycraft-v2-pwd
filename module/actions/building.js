import { packEntries, worldEntries } from "../apps/pack-entries.js";
import { postTaskCard, registerTaskKind, taskState } from "../chat/task-card.js";
import { GEAR_TYPES } from "../config.js";
import { checkTitle, money, signed, t, unitText, warn } from "../i18n.js";
import {
	BUILD_CHECKS,
	buildChecksFor,
	buildOutcome,
	buildTask,
	chemistryMishap,
	fabricationMishap,
	gadgetBuild,
	investmentSize,
	lowestPower
} from "../rules/building.js";
import { ruleEffects } from "../rules/feat-rules.js";
import { requestFeatures } from "../rules/gear-feats.js";
import { itemSize } from "../rules/gear-codes.js";
import { blastIncrement } from "../rules/areas.js";
import { INVESTMENT_SIZE_MULTIPLIERS } from "../rules/check-fields.js";
import { findCheck } from "../rules/checks-table.js";
import { parseDamage } from "../rules/damage.js";
import { acidApplication } from "../rules/field-gear.js";
import { retryRiseFor } from "../rules/inventions.js";
import { caliberNumeral } from "../rules/wealth.js";
import { SYSTEM_ID } from "../system-id.js";
import { placeBlast } from "./area.js";
import { cashCommit, hasCash, recordCash } from "./cash.js";
import { formDialog, formValues, liveSummary, offerInstead, registerCheckSituation } from "./check.js";
import { investmentTimeText } from "./check-fields.js";
import { actorRef, patientOf, postResult, refuse, registerResult } from "./check-results.js";
import { applyDamage } from "./damage.js";
import { CHEMISTRY_WORK } from "./repair.js";
import { actorToken } from "./scene.js";
import { currentThreatLevel } from "./threat-level.js";
import { weaponFocusDc } from "./workshop.js";

/**
 * Building items (module/rules/building.js): an Electronics or Mechanics Build check, or a Science (Chemistry),
 * (Fabrication), (Programming) or (Super-Science) check, made outside a Complex Task offers to build something from the
 * catalog, and posts its task card at the item's Complexity, 2 Challenges a Caliber (p128, p141, p151, p154, p157).
 * Each Challenge pays its Project Investment from cash on hand as it's rolled, and its card's Apply gives money back on
 * a threat or costs more on an error (Build, Chemistry, Fabrication), changes the time (Programming, Super-Science) or
 * blows up (a Super-Science error). Once the task is complete the item joins the builder's gear; a Fabrication that
 * fails for good turns a weapon on its maker (p154), and a Chemistry one spills its acid or sets its explosive off on
 * them (p152). Chemistry's check also modifies, repairs and sabotages acids and explosives (module/actions/repair.js),
 * so its offer lists those too. A Super-Science task's retries add 2 to the error range until each Challenge is done
 * (p157).
 */

/** The compendiums an item may be built from, with the types each holds. */
const BUILD_PACKS = Object.freeze({
	gear: ["gear", "kit"], gadgets: ["mechanism"], weapons: ["weapon"], armor: ["armor"], vehicles: ["vehicle"],
	upgrades: ["upgrade", "ammunition", "weapon"]
});

/** What the catalog reads of each item; a vehicle weapon's type (`subCategory`) sets its Weapon Focus proficiency. */
const FIELDS = Object.freeze([
	"system.caliber", "system.category", "system.subCategory", "system.complexity", "system.target", "system.gearKind", "system.size",
	"system.sizeHands", "system.powerRating"
]);

/** A gadget has at most 5 Mechanisms: each takes 2 Challenges or more, and a build has 10 at most (p157). */
const MECHANISM_SLOTS = 5;

/** The tiers whose outcome a Challenge's card applies; critical successes and failures move the task's count. */
const APPLIED_TIERS = Object.freeze(["threat", "error"]);

/**
 * Everything a check may build: the compendiums' items and the world's own the user can see.
 * @param {string} key A BUILD_CHECKS key.
 * @returns {Promise<{uuid: string, name: string, type: string, system: object}[]>}
 */
async function buildable(key) {
	const packs = await Promise.all(Object.entries(BUILD_PACKS).map(([name, types]) => packEntries(name, FIELDS, types)));
	return [...packs.flat(), ...worldEntries(GEAR_TYPES)].filter((entry) => buildChecksFor(entry).includes(key));
}

/**
 * The catalog grouped by type for the dialog's drop-downs.
 * @param {object[]} entries
 * @returns {{label: string, entries: object[]}[]}
 */
function groupsOf(entries) {
	const groups = new Map();
	for (const entry of entries) {
		if (!groups.has(entry.type)) groups.set(entry.type, { label: t(`TYPES.Item.${entry.type}`), entries: [] });
		const caliber = Math.trunc(Number(entry.system.caliber)) || 0;
		const complexity = String(entry.system.complexity ?? "").trim();
		groups.get(entry.type).entries.push({
			value: entry.uuid,
			label: [entry.name, caliber ? t("spycraft.building.caliber", { caliber: caliberNumeral(caliber) }) : "", complexity].filter(Boolean).join(" · "),
			complexity,
			caliber,
			size: investmentSize(itemSize(entry))
		});
	}
	return [...groups.values()];
}

/**
 * A line summing a build's task up, or why it can't be built.
 * @param {object} task buildTask's, or a refusal.
 * @returns {string}
 */
function summaryLine(task) {
	if (task.refused) return t(`spycraft.building.refused.${task.refused}`);
	const line = t(task.cost ? "spycraft.building.summary" : "spycraft.building.summaryFree", {
		challenges: task.challenges, dc: task.dc, error: signed(task.error), time: investmentTimeText(task.time), cost: money(task.cost)
	});
	const cut = task.powerCut ? ` ${t("spycraft.building.softwareCut", { cut: task.powerCut, dc: task.dc })}` : "";
	return task.focused ? `${line} ${t("spycraft.workshop.weaponFocus", { dc: task.dc })}` : `${line}${cut}`;
}

/**
 * Wire the dialog up: the filter hides what doesn't match, picking an item fills its Complexity and Size in, and the
 * summary follows every change.
 * @param {HTMLElement} root
 * @param {(values: object) => object} plan
 */
function wireDialog(root, plan) {
	if (root.dataset.ready) return;
	root.dataset.ready = "1";
	const filter = root.querySelector("[name=filter]");
	const lists = [...root.querySelectorAll("[data-build-item]")];
	filter?.addEventListener("input", () => {
		const words = filter.value.trim().toLowerCase();
		for (const option of lists.flatMap((list) => [...list.options])) option.hidden = Boolean(option.value) && !option.label.toLowerCase().includes(words);
	});
	const item = root.querySelector("[name=item]");
	item?.addEventListener("change", () => {
		const option = item.selectedOptions[0];
		if (!option) return;
		const complexity = root.querySelector("[name=complexity]");
		if (complexity) complexity.value = option.dataset.complexity ?? "";
		const size = root.querySelector("[name=size]");
		if (size) size.value = option.dataset.size || "M";
	});
	liveSummary(root, ".spycraft-build__summary", () => summaryLine(plan(formValues(root))));
}

/**
 * How much lower a programmer counts the Power Rating of software they create for its DC (Master Key, p38; F-278): the
 * same cut as their software Requests (module/rules/gear-feats.js requestFeatures).
 * @param {Actor} actor
 * @returns {Promise<number>}
 */
async function softwarePowerCut(actor) {
	const { actorRules } = await import("./feat-rules.js");
	return requestFeatures(ruleEffects(actorRules(actor), ["request"], { gearCategory: "E" }).effects).softwareCut;
}

/**
 * Ask what to build, and work its task out.
 * @param {Actor} actor
 * @param {string} key A BUILD_CHECKS key.
 * @returns {Promise<{name: string, picked: object[], task: object, size: string, housing: string}|null>}
 */
async function planBuild(actor, key) {
	const entries = await buildable(key);
	if (!entries.length) return refuse("spycraft.building.nothingToBuild");
	const gadget = Boolean(BUILD_CHECKS[key].gadget);
	const byUuid = new Map(entries.map((entry) => [entry.uuid, entry]));
	const threatLevel = currentThreatLevel();
	// Master Key counts software's Power Rating lower for the DC of software the Hacker creates (p38; F-278).
	const powerCut = key === "science.programming" ? await softwarePowerCut(actor) : 0;
	const plan = (values) => {
		const size = values.size || "M";
		if (gadget) {
			const picked = Array.from({ length: MECHANISM_SLOTS }, (_, slot) => byUuid.get(values[`mechanism${slot}`])).filter(Boolean);
			const numbers = gadgetBuild(picked.map((entry) => ({ complexity: entry.system.complexity, caliber: entry.system.caliber })), threatLevel);
			if (numbers.refused) return { refused: numbers.refused };
			return { picked, ...buildTask({ check: key, ...numbers, size, steps: Number(values.steps) || 0, threatLevel }) };
		}
		const entry = byUuid.get(values.item);
		if (!entry) return { refused: "noItem" };
		const task = buildTask({
			check: key, complexity: values.complexity, caliber: entry.system.caliber, size, threatLevel, power: lowestPower(entry.system.powerRating), powerCut
		});
		// Weapon Focus makes each Challenge on a weapon it covers 10 easier, never under DC 5 (p178; M84).
		const focus = task.refused ? null : weaponFocusDc(actor, entry, task.dc);
		return { picked: [entry], ...task, ...(focus?.focused ? { dc: focus.dc, focused: true } : {}) };
	};
	const [skill, check] = key.split(".");
	const form = await formDialog("build-item", {
		hint: t(`spycraft.building.hints.${check}`),
		gadget,
		groups: groupsOf(entries),
		slots: Array.from({ length: MECHANISM_SLOTS }, (_, slot) => ({ name: `mechanism${slot}`, label: t("spycraft.building.mechanism", { number: slot + 1 }) })),
		sizeOptions: ["M", ...Object.keys(INVESTMENT_SIZE_MULTIPLIERS)].map((size) => ({
			value: size, label: size === "M" ? t("spycraft.building.sizeMedium") : t(`spycraft.sizes.${size}`)
		}))
	}, t("spycraft.building.title", { check: checkTitle(skill, check) }), {
		label: t("spycraft.building.start"), icon: "fa-solid fa-screwdriver-wrench", okIcon: "fa-solid fa-list-check", width: 560,
		render: (event, dialog) => {
			const root = dialog.element.querySelector(".spycraft-build");
			if (root) wireDialog(root, plan);
		}
	});
	if (!form) return null;
	const planned = plan(form);
	if (planned.refused) return refuse(`spycraft.building.refused.${planned.refused}`);
	const housing = gadget ? String(form.housing ?? "").trim() : "";
	const name = gadget
		? t("spycraft.building.gadgetName", { housing: housing || t("spycraft.building.noHousing"), mechanisms: planned.picked.map((entry) => entry.name).join(", ") })
		: planned.picked[0].name;
	return { name, picked: planned.picked, task: planned, size: form.size || "M", housing };
}

/**
 * A build Challenge rolled from its task card: it pays the Challenge's money from cash on hand once the roll is sure
 * (only agents' money is tracked), and leaves its threat or error for the card's Apply.
 * @param {Actor} actor
 * @param {{message: string}} complexTask
 * @returns {Promise<object|null|false>}
 */
async function challengeSituation(actor, complexTask) {
	const task = game.messages.get(complexTask.message);
	// A task with a retry rise counts its own retries, so the roll adds none for the scene (p157).
	const retries = taskState(task)?.retryRise ? { retryHandled: true } : {};
	const data = taskState(task)?.build;
	if (!data) return Object.keys(retries).length ? retries : null;
	const paid = data.cost && actor.type === "agent" ? data.cost : 0;
	if (paid && !hasCash(actor, paid)) return false;
	return {
		...retries,
		reason: paid ? t("spycraft.building.paid", { cost: money(paid) }) : "",
		state: { apply: { kind: "build", by: "owner", tiers: APPLIED_TIERS, task: task.id, invested: paid, patient: actorRef(actor) } },
		...(paid ? cashCommit(actor, paid, t("spycraft.building.ledger", { name: data.name })) : {})
	};
}

/**
 * The situation of a check that builds (registerCheckSituation): a Challenge of a build pays for itself, and outside a
 * Complex Task, the check offers to start one and posts its card in place of the roll.
 * @param {string} key A BUILD_CHECKS key.
 */
function buildSituation(key) {
	const [skill, check] = key.split(".");
	return async (actor, context) => {
		const { complexTask } = context;
		if (complexTask?.message) return challengeSituation(actor, complexTask);
		if (complexTask) return null;
		// Chemistry also modifies, repairs and sabotages acids and explosives by the Mechanics rules (p151).
		const work = key === "science.chemistry" ? CHEMISTRY_WORK : {};
		const choice = await offerInstead({
			title: t("spycraft.building.offerTitle", { check: checkTitle(skill, check) }),
			label: t("spycraft.building.offer"),
			options: [
				{ value: "build", label: t(`spycraft.building.offers.${check}`) },
				...Object.keys(work).map((value) => ({ value, label: t(`spycraft.building.offers.${value}`) }))
			],
			roll: t("spycraft.building.offers.roll")
		});
		if (!choice) return choice;
		if (work[choice]) return work[choice](actor, context);
		const planned = await planBuild(actor, key);
		if (!planned) return false;
		const { task } = planned;
		await postTaskCard({
			actor: actor.uuid, skill, check, attribute: findCheck(skill, check)?.attributes[0] ?? "int", dc: task.dc, challenges: task.challenges,
			name: t("spycraft.building.taskName", { name: planned.name }), kind: "build", retryRise: retryRiseFor(check),
			data: {
				check: key, name: planned.name, items: planned.picked.map((entry) => entry.uuid), types: planned.picked.map((entry) => entry.type),
				size: planned.size, error: task.error, cost: task.cost, time: task.time, level: task.level, tableDc: task.tableDc,
				housing: planned.housing, done: false, made: []
			}
		});
		return false;
	};
}

/**
 * Make the finished items on the builder: copies of what was built, a gadget's Mechanisms in its Housing.
 * @param {Actor} actor
 * @param {object} data The task's `build`.
 * @returns {Promise<string[]>} The new items' ids.
 */
async function makeBuilt(actor, data) {
	const sources = await Promise.all(data.items.map((uuid) => fromUuid(uuid)));
	const objects = sources.filter(Boolean).map((source) => {
		const object = source.toObject();
		for (const key of ["_id", "folder", "sort", "ownership", "_stats"]) delete object[key];
		if (object.type === "mechanism" && data.housing) object.system.housing = data.housing;
		object.flags = { ...(object.flags ?? {}), [SYSTEM_ID]: { ...(object.flags?.[SYSTEM_ID] ?? {}), built: { check: data.check } } };
		return object;
	});
	if (objects.length < data.items.length) warn("spycraft.building.sourceGone", { name: data.name });
	const made = objects.length ? await actor.createEmbeddedDocuments("Item", objects) : [];
	return made.map((item) => item.id);
}

/**
 * A build on its Complex Task card (module/chat/task-card.js): its builder may post it, each Challenge spends its
 * Project Investment and takes the Complexity's error range, and once it's complete, the item is made, once.
 * @type {import("../chat/task-card.js").TaskKind}
 */
const BUILD_TASK = {
	lines: (state) => {
		const data = state.build;
		if (!data) return [];
		const lines = [{
			text: t(data.cost ? "spycraft.building.challengeLine" : "spycraft.building.challengeLineFree", { time: investmentTimeText(data.time), cost: money(data.cost) })
		}];
		if (data.error) lines.push({ text: t("spycraft.building.errorLine", { error: signed(data.error) }) });
		if (data.size && data.size !== "M") lines.push({ text: t("spycraft.building.sizeLine", { size: t(`spycraft.sizes.${data.size}`) }) });
		if (data.done) lines.push({ text: t("spycraft.building.done", { name: data.name }), tone: "good" });
		return lines;
	},
	error: (state) => state.build?.error ?? 0,
	mayPost: (state, actor) => Boolean(actor?.isOwner),
	investment: (state) => {
		const data = state.build;
		if (!data) return null;
		return { level: data.level, size: data.size, base: data.tableDc, time: data.time, cost: data.cost };
	},
	async onComplete(state, actor) {
		const data = state.build;
		if (!data || data.done || !actor) return null;
		const made = await makeBuilt(actor, data);
		await postResult(actor, t("spycraft.building.doneTitle", { name: data.name }), [t("spycraft.building.joins", { name: data.name, actor: actor.name })]);
		return { build: { ...data, done: true, made } };
	},
	async onFailed(state, progress) {
		const data = state.build;
		const actor = fromUuidSync(state.actor);
		if (!data || !actor) return;
		const lines = [];
		const rolls = [];
		// The mishaps below come of a critical failure taking the Challenges below 0, not of running out of time.
		const critical = !progress?.late;
		// A Fabrication critical failure below 0 turns a weapon on its maker (p154).
		if (critical && fabricationMishap(data.check, data.types?.[0])) {
			const weapon = await fromUuid(data.items[0]);
			const damage = parseDamage(weapon?.system.damageText ?? weapon?.system.damage);
			if (damage.formula && Roll.validate(damage.formula)) {
				const roll = await new Roll(damage.formula).evaluate();
				rolls.push(roll);
				await applyDamage(actor, { amounts: [roll.total], types: damage.types, reason: t("spycraft.building.mishapReason", { name: data.name }) });
				lines.push(t("spycraft.building.mishap", { name: actor.name, weapon: data.name, damage: roll.total }));
			}
		}
		// A Chemistry critical failure below 0 spills the acid or sets the explosive off on its maker (p152).
		if (critical && data.check === "science.chemistry") {
			const source = await fromUuid(data.items[0]);
			const mishap = source ? chemistryMishap(data.check, source) : null;
			if (mishap === "blast") lines.push(await setOffOnMaker(actor, source, data.name, rolls));
			if (mishap === "acid") lines.push(await spillOnMaker(actor, source, data.name, rolls));
		}
		// Super-Science loses its materials, which a retry buys again (p157).
		if (data.check === "science.superScience") lines.push(t("spycraft.building.materialsLost"));
		if (lines.length) await postResult(actor, t("spycraft.building.failedTitle", { name: data.name }), lines, rolls);
	}
};

/**
 * An explosive being built goes off on its maker (p152), with its own damage and blast increment.
 * @param {Actor} actor
 * @param {Item} weapon
 * @param {string} name
 * @param {Roll[]} rolls
 * @returns {Promise<string>}
 */
async function setOffOnMaker(actor, weapon, name, rolls) {
	const damage = parseDamage(weapon.system.damageText ?? weapon.system.damage);
	if (!damage.formula || !Roll.validate(damage.formula)) return t("spycraft.building.blastNothing");
	const blast = (weapon.system.qualityList ?? []).find((quality) => quality.code === "BLS");
	return blowUp(actor, damage.formula, name, rolls, blastIncrement(blast?.param ?? ""));
}

/**
 * An acid being made spills on its maker (p152): one application, 1d6 acid damage a Power Rating (p285).
 * @param {Actor} actor
 * @param {Item} item
 * @param {string} name
 * @param {Roll[]} rolls
 * @returns {Promise<string>}
 */
async function spillOnMaker(actor, item, name, rolls) {
	const acid = acidApplication(item.system.powerValue ?? item.system.basePower ?? 0);
	if (!acid) return t("spycraft.building.blastNothing");
	const roll = await new Roll(acid.formula).evaluate();
	rolls.push(roll);
	await applyDamage(actor, { amounts: [roll.total], types: acid.types, ap: acid.ap, reason: t("spycraft.building.spillReason", { name }) });
	return t("spycraft.building.spilled", { name: actor.name, item: name, damage: roll.total, formula: acid.formula });
}

/**
 * Blow something up at its maker: a Super-Science error (p157), or a Chemistry build gone wrong (p152). On the map as
 * a blast when the GC applies it and the maker's token is on the scene being viewed, otherwise straight onto the maker.
 * @param {Actor} actor
 * @param {string} formula
 * @param {string} name
 * @param {Roll[]} rolls
 * @param {number} [increment=1] The blast increment, in squares.
 * @returns {Promise<string>} A line for the report.
 */
export async function blowUp(actor, formula, name, rolls, increment = 1) {
	const token = actorToken(actor);
	const center = game.user.isGM && canvas.ready && token?.parent === canvas.scene ? token.object?.center : null;
	if (center) {
		await placeBlast({ name: t("spycraft.building.blastName", { name }), point: center, formula, increment });
		return t("spycraft.building.blastPlacedAt", { formula, increment });
	}
	const roll = await new Roll(formula).evaluate();
	rolls.push(roll);
	await applyDamage(actor, { amounts: [roll.total], types: ["explosive"], reason: t("spycraft.building.blastName", { name }) });
	return t("spycraft.building.blast", { name: actor.name, damage: roll.total, formula });
}

/**
 * A build Challenge's threat or error, from its card's Apply (p128, p141, p157).
 * @type {import("./check-results.js").ResultHandler}
 */
const BUILD_RESULT = {
	label: "spycraft.building.apply",
	async run(message, state, tier) {
		const actor = patientOf(state);
		const task = game.messages.get(state.apply.task);
		const taskData = taskState(task);
		const data = taskData?.build;
		if (!actor || !data) return warn("spycraft.check.gone");
		const outcome = buildOutcome(data.check, tier, { invested: state.apply.invested ?? 0, done: taskData.progress?.done ?? 0 });
		const lines = [];
		const rolls = [];
		if (outcome.refund) {
			await recordCash(actor, outcome.refund, t("spycraft.building.refundLedger", { name: data.name }));
			lines.push(t("spycraft.building.refund", { cost: money(outcome.refund) }));
		}
		if (outcome.extraCost) {
			const paid = await recordCash(actor, -outcome.extraCost, t("spycraft.building.errorLedger", { name: data.name }));
			lines.push(t(paid ? "spycraft.building.extraPaid" : "spycraft.building.extraOwed", { cost: money(outcome.extraCost) }));
		}
		if (outcome.timeFactor) {
			const minimum = outcome.minimumTime ? unitText(outcome.minimumTime.count, outcome.minimumTime.unit) : "";
			lines.push(t(outcome.timeFactor < 1 ? "spycraft.building.timeHalved" : "spycraft.building.timeDoubled", {
				time: investmentTimeText(data.time), minimum, rounding: t(outcome.roundUp ? "spycraft.building.roundUp" : "spycraft.building.roundDown")
			}));
		}
		if (outcome.blast) lines.push(await blowUp(actor, outcome.blast, data.name, rolls));
		else if (data.check === "science.superScience" && tier === "error") lines.push(t("spycraft.building.blastNothing"));
		await postResult(actor, t("spycraft.building.resultTitle", { name: data.name }), lines, rolls);
	}
};

/** Called during init. */
export function registerBuilding() {
	// Last, so a check another situation calls off has paid nothing.
	for (const key of Object.keys(BUILD_CHECKS)) registerCheckSituation(key, buildSituation(key), { order: 10 });
	registerTaskKind("build", BUILD_TASK);
	registerResult("build", BUILD_RESULT);
}
