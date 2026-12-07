import { t } from "../i18n.js";
import { contagion } from "../rules/contagions.js";
import { inventedContagion } from "../rules/inventions.js";
import { SAMPLE_PREFIX, diseaseSampleOptions, lowestEffect, makerExposure } from "../rules/sick-bay.js";
import { SYSTEM_ID } from "../system-id.js";
import { chooseOption } from "./check.js";
import { postResult, refuse } from "./check-results.js";
import { registerActionPart } from "./feat-rules.js";
import { controls } from "./gear.js";
import { contagionEffect, contagionName } from "./hazards.js";
import { sourceFor } from "../rules/books.js";

/**
 * M95: patch-ups and pathogens, the Foundry side (module/rules/sick-bay.js). Bandage's kit and halved combat error are
 * read by module/actions/medicine.js.
 * - A contagion's maker (p154, p157): the invention task's `onError` (module/actions/inventions.js) calls exposeMaker for
 *   each Genetics or Pharmacology Challenge that errs, on the active GC's client. The maker suffers the contagion's
 *   lowest secondary effect with no save, unless their `labSafe` names its kind (Disease Basics, Poison Basics,
 *   p210–211).
 * - Disease Basics' sample (p210): an action rule's `diseaseSample` asks for one of Table 3.2's diseases the career level
 *   allows, and adds it as a Tradecraft Possession of the `diseaseSample` gear kind, which the feat's Possession pick
 *   (`kindPossession`) takes. One at a time: it's refused while the agent holds one.
 */

/* -------------------------------------------- */
/*  A contagion's maker (p154, p157)             */
/* -------------------------------------------- */

/**
 * The secondary effect of the contagion an invention task makes: a known one's from Table 4.70, or an invented design's;
 * for a vaccine, the disease's.
 * @param {object} data The task's `invention`.
 * @returns {import("../rules/contagions.js").ContagionEffect|null}
 */
function secondaryOf(data) {
	// A vaccine's maker is exposed to the disease it fights (p157).
	if (data.type === "known" || data.type === "vaccine") return contagion(data.contagion)?.secondary?.effect ?? null;
	return inventedContagion(data.design)?.secondary?.effect ?? null;
}

/**
 * Expose a contagion's maker after a Challenge's error (p154, p157), or say what kept them safe. The active GC's client.
 * @param {Actor|null} actor The maker.
 * @param {object} data The task's `invention`.
 * @returns {Promise<ChatMessage|null>}
 */
export async function exposeMaker(actor, data) {
	if (!actor || !data) return null;
	const reading = makerExposure({ type: data.type, kind: data.kind, safe: actor.system?.featEffects?.labSafe ?? [] });
	if (!reading) return null;
	const title = t("spycraft.sickBay.exposedTitle", { name: actor.name });
	if (reading === "safe") {
		return postResult(actor, title, [t(`spycraft.sickBay.safe.${data.kind}`, { name: actor.name, contagion: data.name })]);
	}
	const effect = lowestEffect(secondaryOf(data));
	if (!effect) return postResult(actor, title, [t("spycraft.sickBay.noEffect", { name: actor.name, contagion: data.name })]);
	const reason = t("spycraft.sickBay.reason", { contagion: data.name });
	const lines = await contagionEffect(actor, effect, reason);
	return postResult(actor, title, [t("spycraft.sickBay.exposed", { name: actor.name, contagion: data.name }), ...lines]);
}

/* -------------------------------------------- */
/*  Disease Basics' sample (p210)                */
/* -------------------------------------------- */

/**
 * Whether an item is a disease sample (Disease Basics' Possession).
 * @param {Item} item
 * @returns {boolean}
 */
const isSample = (item) => item.type === "gear" && item.system.pickKind === "diseaseSample";

/**
 * Ask which disease the sample holds (Table 3.2, p210). Spends nothing.
 * @param {Actor} actor
 * @returns {Promise<{id: string}|false>}
 */
async function prepareSample(actor) {
	if (!controls(actor)) return false;
	const held = actor.items.find(isSample);
	if (held) return refuse("spycraft.sickBay.sampleHeld", { name: actor.name, item: held.name });
	const ids = diseaseSampleOptions(actor.system.careerLevel).filter((id) => contagion(id));
	if (!ids.length) return refuse("spycraft.sickBay.noSamples", { name: actor.name });
	const id = await chooseOption({
		title: t("spycraft.sickBay.sampleTitle", { name: actor.name }),
		label: t("spycraft.sickBay.sampleLabel", { level: actor.system.careerLevel ?? 0 }),
		options: ids.map((value) => ({ value, label: contagionName(value) })),
		ok: t("spycraft.sickBay.take")
	});
	return id && ids.includes(id) ? { id } : false;
}

/**
 * Add the sample as a Tradecraft Possession (p210), with its phases as the description.
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{id: string}} state
 */
async function runSample(actor, _rule, { id }) {
	const entry = contagion(id);
	if (!entry) return null;
	const disease = contagionName(id);
	const phase = (stage) => t("spycraft.invention.phaseLine", {
		phase: t(`spycraft.invention.phases.${stage}`), onset: `${entry[stage].onset.formula} ${t(`spycraft.time.${entry[stage].onset.unit}`)}`,
		dc: entry[stage].dc, effect: entry[stage].text
	});
	const [item] = await actor.createEmbeddedDocuments("Item", [{
		type: "gear",
		name: t("spycraft.sickBay.sampleName", { prefix: SAMPLE_PREFIX, disease }),
		system: {
			category: "T", caliber: 1, gearKind: "diseaseSample", carried: true,
			pick: { source: "possession", category: "T", mode: "" },
			complexity: entry.complexity,
			description: `<p>${foundry.utils.escapeHTML(phase("primary"))}</p><p>${foundry.utils.escapeHTML(phase("secondary"))}</p>`,
			source: sourceFor(210)
		},
		flags: { [SYSTEM_ID]: { contagion: id } }
	}]);
	return postResult(actor, t("spycraft.sickBay.sampleTitle", { name: actor.name }), [t("spycraft.sickBay.taken", { name: actor.name, item: item?.name ?? disease })]);
}

/** Hook up Disease Basics' sample. Called during init. */
export function registerSickBay() {
	registerActionPart({ field: "diseaseSample", posts: true, prepare: prepareSample, run: runSample });
}
