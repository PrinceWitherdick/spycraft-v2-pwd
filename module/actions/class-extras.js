import { appendControls, flagState, postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { SWITCHEROO, SWITCHEROO_CARD, switcherooWait } from "../rules/class-extras.js";
import { fieldParts } from "../rules/expertise.js";
import { SKILLS } from "../config.js";
import { SYSTEM_ID } from "../system-id.js";
import { ANY_CHECK, askText, defaultCheck, previewCheck, registerCheckSituation, rollSkillCheck, skillChecks } from "./check.js";
import { advanceClockFor } from "./class-dice.js";
import { epochs, registerActionPart } from "./feat-rules.js";
import { cargoOf } from "./guarding.js";
import { documentOf as resolved } from "./vehicle-feats.js";

/**
 * Two class abilities M126 gives handlers (module/rules/class-extras.js):
 * - Breakthrough (Virtuoso, p86): once a scene, the action readies the key skill's total bonus, and the next Int- or
 *   Wis-based skill check this scene takes the difference from its own as a modifier. Knowledge checks roll apart from
 *   skill checks, so the GC adds it to one by hand.
 * - Nimble's Acrobatics (Raptor, p79): for 1 action die, once a round, a half-action Acrobatics check as a free action.
 *   The action pays the die and opens the check.
 *
 * M147 adds the Switcheroo (Transporter, p85), an action rule's `switcheroo`: once a session, the cargo the Transporter
 * lost was a decoy. The player says what it stood in for (the cargo Protect the Package named, by default), and its
 * card (`switcheroo` flag) gives the GC "Spot the decoy", an Analysis (Wis) DC 15 check by the selected character,
 * refused until a minute of game time has passed; and the Transporter's players and the GC "Fetch the cargo", which
 * moves the clock on an hour (in a started fight the clock is the combat's, so the card only says so).
 */

/** The flag holding a readied Breakthrough: {scene}. */
const BREAKTHROUGH_FLAG = "breakthrough";

/** The attributes a check must be based on for Breakthrough (p86). */
const BREAKTHROUGH_ATTRIBUTES = Object.freeze(["int", "wis"]);

/**
 * The Virtuoso's key skill total bonus: the best of its attributes (p86).
 * @param {Actor} actor
 * @returns {{skill: string, bonus: number}|null}
 */
function keySkillBonus(actor) {
	const field = (actor.system.featEffects?.expertField ?? []).map(fieldParts).find((entry) => SKILLS[entry.skill]);
	if (!field) return null;
	const bonus = Math.max(...SKILLS[field.skill].attributes.map((attribute) => defaultCheck(actor, field.skill, null, attribute).bonus));
	return { skill: field.skill, bonus };
}

/**
 * Breakthrough readies the key skill's bonus for the scene's next Int- or Wis-based check. Refused with no key skill.
 * @param {Actor} actor
 * @returns {object|false}
 */
function prepareBreakthrough(actor) {
	const key = keySkillBonus(actor);
	if (!key) {
		warn("spycraft.classAbilities.breakthrough.noKey", { name: actor.name });
		return false;
	}
	return key;
}

/**
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{skill: string, bonus: number}} key
 */
async function runBreakthrough(actor, _rule, key) {
	await actor.setFlag(SYSTEM_ID, BREAKTHROUGH_FLAG, { scene: epochs().scene });
	ui.notifications.info(t("spycraft.classAbilities.breakthrough.ready", { name: actor.name, skill: t(`spycraft.skills.${key.skill}`), bonus: key.bonus }));
}

/**
 * A readied Breakthrough on an Int- or Wis-based check this scene (p86): the key skill's total bonus in place of the
 * check's own, as a modifier of the difference, when it's higher; the readiness is spent as the check is made.
 * @param {Actor} actor
 * @param {{skill: string, check: string, attribute: string}} context
 * @returns {object|null}
 */
function breakthroughSituation(actor, { skill, check, attribute }) {
	const ready = actor?.getFlag?.(SYSTEM_ID, BREAKTHROUGH_FLAG);
	if (!ready || ready.scene !== epochs().scene || !BREAKTHROUGH_ATTRIBUTES.includes(attribute)) return null;
	const key = keySkillBonus(actor);
	if (!key || key.skill === skill) return null;
	const own = previewCheck(actor, skill, check || null, attribute).bonus;
	const value = key.bonus - own;
	return {
		...(value > 0 ? { modifiers: [{ label: "breakthrough", name: t("spycraft.classAbilities.breakthrough.name"), value }] } : {}),
		commit: async () => {
			await actor.unsetFlag(SYSTEM_ID, BREAKTHROUGH_FLAG);
			return true;
		}
	};
}

/**
 * Nimble's Acrobatics check as a free action (p79): the action paid its die; this opens the check.
 * @param {Actor} actor
 */
async function runNimbleAcrobatics(actor) {
	return rollSkillCheck(actor, "acrobatics");
}

/**
 * Spider Supremacy (p198; M126): a climber holding it as a combat starts gives each opponent a morale penalty on the
 * checks made to decide the surprise round, as many as the climber's Covert feats. Those checks are the Blend and
 * Sneak checks with the roll dialog's surprise box ticked (module/actions/check-side-rules.js).
 * @param {Actor} actor The roller.
 * @param {{form?: object}} context
 * @returns {object|null}
 */
function spiderSurpriseSituation(actor, { form }) {
	if (!form?.surprise || !canvas?.ready) return null;
	const own = canvas.tokens.placeables.find((token) => token.actor === actor)?.document;
	if (!own) return null;
	const climbers = canvas.tokens.placeables.map((token) => token.document)
		.filter((token) => token.actor && token.actor !== actor && token.disposition !== own.disposition
			&& Number(token.actor.system?.featEffects?.climbSurprise) > 0 && token.actor.statuses?.has("climbing"));
	const value = Math.max(0, ...climbers.map((token) => Number(token.actor.system.featEffects.climbSurprise) || 0));
	return value ? { modifiers: [{ label: "spiderSurprise", name: t("spycraft.classAbilities.spiderSurprise"), type: "morale", value: -value }] } : null;
}

/* -------------------------------------------- */
/*  The Switcheroo (p85; M147)                   */
/* -------------------------------------------- */

/**
 * What the decoy stood in for: the player's words, the named cargo's name to start with. Closing the dialog spends
 * nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{cargo: string}|false>}
 */
async function prepareSwitcheroo(actor, rule) {
	const cargo = await askText({
		title: rule.label || rule.text, label: t("spycraft.classAbilities.switcheroo.ask"), icon: "fa-solid fa-people-arrows",
		hint: t("spycraft.classAbilities.switcheroo.hint"), value: cargoOf(actor)?.name ?? "",
		ok: { label: t("spycraft.classAbilities.switcheroo.reveal"), icon: "fa-solid fa-check" }
	});
	return cargo ? { cargo } : false;
}

/**
 * Post the reveal, with its buttons.
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{cargo: string}} state
 */
async function runSwitcheroo(actor, _rule, { cargo }) {
	await postNote(actor, t("spycraft.classAbilities.switcheroo.revealed", { name: actor.name, cargo, dc: SWITCHEROO.dc }), {
		flags: { [SWITCHEROO_CARD]: { holder: actor.uuid, cargo, at: game.time.worldTime, fetched: false } }
	});
}

/**
 * The GC's check to see through the decoy (p85): Analysis (Wis) DC 15, by the character the GC has selected, no sooner
 * than a minute after the reveal.
 * @param {ChatMessage} message
 */
async function spotDecoy(message) {
	const state = flagState(message, SWITCHEROO_CARD);
	const wait = switcherooWait(state.at, game.time.worldTime);
	if (wait > 0) return warn("spycraft.classAbilities.switcheroo.tooSoon", { seconds: wait });
	const examiner = canvas?.tokens?.controlled?.[0]?.actor ?? null;
	if (!examiner) return warn("spycraft.classAbilities.switcheroo.selectExaminer");
	return rollSkillCheck(examiner, SWITCHEROO.skill, { check: "", attribute: SWITCHEROO.attribute, dc: SWITCHEROO.dc, fresh: true });
}

/**
 * An hour fetching the real cargo (p85): the clock moves on, and the card loses its buttons.
 * @param {ChatMessage} message
 */
async function fetchCargo(message) {
	const state = flagState(message, SWITCHEROO_CARD);
	const holder = resolved(state.holder);
	if (!holder || state.fetched) return;
	const moved = await advanceClockFor(holder, SWITCHEROO.fetch);
	await message.setFlag(SYSTEM_ID, SWITCHEROO_CARD, { ...state, fetched: true });
	await postNote(holder, t(moved ? "spycraft.classAbilities.switcheroo.fetched" : "spycraft.classAbilities.switcheroo.fetchedInFight", {
		name: holder.name, cargo: state.cargo
	}));
}

/**
 * The reveal's buttons, until the cargo is fetched: Spot the decoy for the GC, Fetch the cargo for the GC and the
 * player who revealed it.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateSwitcheroo(message, html) {
	const state = flagState(message, SWITCHEROO_CARD);
	if (!state || state.fetched) return;
	const controls = [
		...(game.user.isGM ? [{ action: "spot", icon: "fa-solid fa-magnifying-glass", label: t("spycraft.classAbilities.switcheroo.spot") }] : []),
		...(game.user.isGM || message.isAuthor ? [{ action: "fetch", icon: "fa-solid fa-box-open", label: t("spycraft.classAbilities.switcheroo.fetch") }] : [])
	];
	if (!controls.length) return;
	appendControls(html, controls, "switcheroo", (button) => (button.dataset.switcheroo === "spot" ? spotDecoy(message) : fetchCargo(message)));
}

/** Called during init. */
export function registerClassExtras() {
	for (const skill of ["blend", "sneak"]) registerCheckSituation(skillChecks(skill), spiderSurpriseSituation, { everyRoll: true });
	registerActionPart({ field: "breakthrough", prepare: prepareBreakthrough, run: runBreakthrough });
	registerCheckSituation(ANY_CHECK, breakthroughSituation);
	registerActionPart({ field: "acrobaticsCheck", posts: true, run: runNimbleAcrobatics });
	registerActionPart({ field: "switcheroo", posts: true, prepare: prepareSwitcheroo, run: runSwitcheroo });
	Hooks.on("renderChatMessageHTML", activateSwitcheroo);
}
