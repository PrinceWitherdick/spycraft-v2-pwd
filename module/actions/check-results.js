import { postCard, renderCard } from "../chat/cards.js";
import { recordCheckChange, registerCardAction } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { cardOutcome, resultTier } from "../rules/check-card.js";
import { applyDamage } from "./damage.js";
import { epochs, missionNow } from "./feat-rules.js";
import { animateHealing } from "./table-effects.js";

/**
 * What a settled skill check does to the body or a patient (M26): the
 * card's `apply` part names the kind, and its "Apply" button runs the kind's
 * handler once, with the tier the check came out at (module/rules/medicine.js
 * `resultTier`). Medicine, R&R, Bind, Escape, the boosts and Concentration
 * register their kinds here.
 */

/**
 * @typedef {object} ResultHandler
 * @property {string} label A localization key for the button.
 * @property {(message: ChatMessage, state: object, tier: string) => Promise<object|null>} [ask] The handler's prompts,
 *   asked before the card is marked applied, so closing one leaves the button there: their answers, or null when
 *   closed.
 * @property {(message: ChatMessage, state: object, tier: string, answers: object) => Promise<unknown>} run
 */

/**
 * The handlers, by kind.
 * @type {Map<string, ResultHandler>}
 */
const RESULTS = new Map();

/**
 * Add a kind of result.
 * @param {string} kind
 * @param {ResultHandler} handler
 */
export function registerResult(kind, handler) {
	RESULTS.set(kind, handler);
}

/**
 * The tier a card's check came out at.
 * @param {object} state
 * @returns {string|null}
 */
export const tierOf = (state) => resultTier(cardOutcome(state), { noDc: Boolean(state?.apply?.noDc) });

/**
 * A reference to a character for a card's state.
 * @param {Actor} actor
 * @returns {{uuid: string, name: string}}
 */
export const actorRef = (actor) => ({ uuid: actor.uuid, name: actor.name });

/**
 * A situation that only leaves a result on the card, for the roller's owner to apply once it settles.
 * @param {string} kind The result's kind (registerResult).
 * @param {object} [apply] More of the result's state, such as onFailure.
 */
export const applyOnly = (kind, apply = {}) => async (actor) => ({ state: { apply: { kind, by: "owner", ...apply, patient: actorRef(actor) } } });

/**
 * The character a card's result is for, warning when they're gone.
 * @param {object} state
 * @returns {Actor|null}
 */
export function patientOf(state) {
	const patient = fromUuidSync(state.apply?.patient?.uuid ?? "");
	if (!patient) warn("spycraft.check.gone");
	return patient ?? null;
}

/**
 * Refuse a roll with a warning.
 * @param {string} key
 * @param {object} [data]
 * @returns {false}
 */
export function refuse(key, data) {
	warn(key, data);
	return false;
}

/** The scene's and mission's numbers, for "once a scene" and "once a mission". */
export const sceneEpoch = () => epochs().scene;
export const missionEpoch = () => missionNow();

/**
 * Roll a formula, or take a number as it is.
 * @param {string|number} formula
 * @param {Roll[]} rolls Rolls made go here, for the card.
 * @returns {Promise<number>}
 */
export async function rollAmount(formula, rolls) {
	if (typeof formula === "number") return formula;
	const roll = await new Roll(String(formula)).evaluate();
	rolls.push(roll);
	return Math.max(0, roll.total);
}

/**
 * Give a character back vitality, wounds, subdual or stress, up to what they've lost.
 * @param {Actor} actor
 * @param {Record<string, string|number>} heal By track.
 * @param {Roll[]} rolls
 * @param {object} [options]
 * @param {string} [options.lines="spycraft.rest.healed"] The localization keys of the report's lines, by track below it.
 * @param {object} [options.data={}] What else the lines read, such as the character's name.
 * @returns {Promise<string[]>} Lines for a report.
 */
export async function healTracks(actor, heal, rolls, { lines: key = "spycraft.rest.healed", data = {} } = {}) {
	const system = actor.system;
	const update = {};
	const lines = [];
	let healed = false;
	for (const track of ["vitality", "wounds"]) {
		if (heal[track] === undefined || !system[track]) continue;
		const amount = await rollAmount(heal[track], rolls);
		const value = Math.min(system[track].max, system[track].value + amount);
		if (value > system[track].value) {
			Object.assign(update, system.healthUpdate(track, value));
			healed = true;
		}
		lines.push(t(`${key}.${track}`, { ...data, amount: Math.max(0, value - system[track].value) }));
	}
	for (const track of ["subdual", "stress"]) {
		if (heal[track] === undefined || system[track] === undefined) continue;
		const amount = await rollAmount(heal[track], rolls);
		const value = Math.max(0, system[track] - amount);
		update[`system.${track}`] = value;
		if (value < system[track]) healed = true;
		lines.push(t(`${key}.${track}`, { ...data, amount: system[track] - value }));
	}
	if (Object.keys(update).length) {
		await actor.update(update);
		// The patient glows as they heal (M162).
		if (healed) animateHealing(actor);
	}
	return lines;
}

/**
 * Deal a character damage of several types, each its own hit, past DR (the body's own harm).
 * @param {Actor} actor
 * @param {Record<string, string|number>} harm By damage type.
 * @param {string} reason
 * @param {Roll[]} rolls
 */
export async function harmTracks(actor, harm, reason, rolls) {
	for (const [type, formula] of Object.entries(harm ?? {})) {
		const amount = await rollAmount(formula, rolls);
		if (amount > 0) await applyDamage(actor, { amounts: [amount], types: [type], ignoreDr: true, reason });
	}
}

/**
 * Post a report of what a check did.
 * @param {Actor|null} actor
 * @param {string} title
 * @param {string[]} lines
 * @param {Roll[]} [rolls]
 * @param {object} [options]
 * @param {string} [options.mode] A message mode, as for postCard.
 */
export async function postResult(actor, title, lines, rolls = [], { mode } = {}) {
	if (!lines.length) lines.push(t("spycraft.results.nothing"));
	await postCard(actor, await renderCard("round-summary", { title, lines }), { rolls, mode });
}

/**
 * The card's Apply button: ask its kind's prompts, mark it applied, then run its handler.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function applyResult(message, state) {
	const handler = RESULTS.get(state.apply?.kind);
	const tier = tierOf(state);
	if (!handler || !tier) return;
	const answers = handler.ask ? await handler.ask(message, state, tier) : {};
	if (!answers) return;
	// Marked before anything changes, so a second click can't apply it twice.
	if (!(await recordCheckChange(message, { type: "applyResult" }))) return warn("spycraft.check.changeRefused");
	await handler.run(message, state, tier, answers);
}

/** Called during init. */
export function registerCheckResults() {
	registerCardAction("applyResult", {
		icon: "fa-solid fa-circle-check",
		label: (state) => t(RESULTS.get(state.apply?.kind)?.label ?? "spycraft.results.apply"),
		run: applyResult
	});
}
