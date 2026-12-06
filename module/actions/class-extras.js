import { appendControls, flagState, postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { askOrRun } from "../queries.js";
import {
	DOPPELGANGER_FLAG, SWITCHEROO_DC, SWITCHEROO_FETCH, doppelgangerCap, doppelgangerLeaves, doppelgangerPlayable, switcherooWait
} from "../rules/class-extras.js";
import { classLevels } from "../rules/classes.js";
import { fieldParts } from "../rules/expertise.js";
import { spentRecords } from "../rules/feat-uses.js";
import { BLOWN_FLAG, PERSONA_FLAG } from "../rules/identities.js";
import { SKILLS } from "../config.js";
import { SYSTEM_ID } from "../system-id.js";
import { refuse } from "./check-results.js";
import { ANY_CHECK, askText, chooseItem, defaultCheck, previewCheck, registerCheckSituation, rollSkillCheck, skillChecks } from "./check.js";
import { advanceClockFor } from "./class-dice.js";
import { epochs, refundRuleUses, registerActionPart } from "./feat-rules.js";
import { isDoppelgangerCopy } from "./action-dice.js";
import { WEAPON_FLAG as GADGET_WEAPON_FLAG } from "./gadgets.js";
import { FITTED_FLAG } from "./readiness.js";
import { cargoOf } from "./guarding.js";
import { personasOf } from "./identities.js";
import { MISSION_END_ORDER, registerMissionEnd } from "./mission-steps.js";
import { shownName } from "./scene.js";

/**
 * Two class abilities M126 gives handlers (module/rules/class-extras.js):
 * - Breakthrough (Virtuoso, p86): once a scene, the action readies the key skill's total bonus, and the next Int- or
 *   Wis-based skill check this scene takes the difference from its own as a modifier. Knowledge checks roll apart from
 *   skill checks, so the GC adds it to one by hand.
 * - Nimble's Acrobatics (Raptor, p79): for 1 action die, once a round, a half-action Acrobatics check as a free action.
 *   The action pays the die and opens the check.
 *
 * M147 adds the two M126 left as counters (module/rules/class-extras.js):
 * - The Switcheroo (Transporter, p85): once a session, the Transporter reveals the cargo taken was a decoy. Its card
 *   gives the GC "Spot the decoy", an Analysis (Wis) check at DC 15 for the selected token, refused for the first minute
 *   of the game clock; and the Transporter "Fetch the cargo", which moves the clock an hour.
 * - Doppelganger (Faceman, p37): once a mission, the Faceman picks a 1,000 Faces persona made from a character with a
 *   sheet, and the GC's client makes a copy of that sheet the Faceman's players own, without implanted gear or gadgets.
 *   Its card's "Stop playing" removes it, and End Mission removes any left.
 */

/** The GC query making or removing a Doppelganger's copy. */
const QUERY = `${SYSTEM_ID}.classExtras`;

/** The flag on a Switcheroo's card: {holder, cargo, at, fetched}. */
const SWITCHEROO_CARD = "switcheroo";

/** The flag on a Doppelganger's card: {holder, copy}. */
const DOPPELGANGER_CARD = "doppelgangerCard";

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
 * The cargo the Switcheroo saves: the Transporter's named cargo, or asked for. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{cargo: string}|false>}
 */
async function prepareSwitcheroo(actor, rule) {
	const named = cargoOf(actor)?.name;
	const cargo = named || await askText({
		title: rule.label || rule.text, label: t("spycraft.classAbilities.switcheroo.ask"), icon: "fa-solid fa-box",
		ok: { label: t("spycraft.classAbilities.switcheroo.reveal"), icon: "fa-solid fa-check" }
	});
	return cargo ? { cargo } : false;
}

/**
 * Reveal the decoy, with the card the decoy and the real cargo are played from.
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{cargo: string}} state
 */
async function runSwitcheroo(actor, _rule, { cargo }) {
	await postNote(actor, t("spycraft.classAbilities.switcheroo.revealed", {
		name: shownName(actor), cargo, dc: SWITCHEROO_DC, hours: SWITCHEROO_FETCH / 3600
	}), { flags: { [SWITCHEROO_CARD]: { holder: actor.uuid, cargo, at: game.time.worldTime, fetched: false } } });
}

/**
 * "Spot the decoy": the selected token's Analysis (Wis) check at DC 15, not before a minute has passed (p85).
 * @param {{cargo: string, at: number}} state
 */
async function spotDecoy(state) {
	const wait = switcherooWait(state.at, game.time.worldTime);
	if (wait > 0) return warn("spycraft.classAbilities.switcheroo.tooSoon", { cargo: state.cargo, seconds: wait });
	const examiner = canvas?.tokens?.controlled?.[0]?.actor;
	if (!examiner) return warn("spycraft.classAbilities.switcheroo.selectExaminer");
	return rollSkillCheck(examiner, "analysis", { check: "", attribute: "wis", dc: SWITCHEROO_DC, fresh: true });
}

/**
 * "Fetch the cargo": an hour on the game clock (p85), once. The GC's client marks the card fetched first, whoever owns
 * the card, so a second click finds it done; with no GC logged in nothing happens. In a running fight the clock is the
 * combat's, so the card only says how long it takes.
 * @param {ChatMessage} message
 * @param {Actor} holder
 * @param {{cargo: string}} state
 */
async function fetchCargo(message, holder, state) {
	if (!await askOrRun(QUERY, answer, { action: "fetch", actor: holder.uuid, message: message.id })) return;
	const moved = await advanceClockFor(holder, SWITCHEROO_FETCH);
	const key = moved ? "spycraft.classAbilities.switcheroo.fetched" : "spycraft.classAbilities.switcheroo.fetchedLater";
	await postNote(holder, t(key, { name: shownName(holder), cargo: state.cargo, hours: SWITCHEROO_FETCH / 3600 }));
}

/**
 * A Switcheroo card's buttons: "Spot the decoy" for the GC, "Fetch the cargo" for the Transporter's players and the GC
 * until it's done.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateSwitcheroo(message, html) {
	const state = flagState(message, SWITCHEROO_CARD);
	if (!state?.holder) return;
	const holder = fromUuidSync(state.holder);
	const controls = [];
	if (game.user.isGM) controls.push({ action: "spot", icon: "fa-solid fa-magnifying-glass", label: t("spycraft.classAbilities.switcheroo.spot") });
	if (!state.fetched && holder?.isOwner) controls.push({ action: "fetch", icon: "fa-solid fa-box-open", label: t("spycraft.classAbilities.switcheroo.fetch") });
	if (!controls.length) return;
	appendControls(html, controls, "switcheroo", (button) => (button.dataset.switcheroo === "spot" ? spotDecoy(state) : fetchCargo(message, holder, state)));
}

/* -------------------------------------------- */
/*  Doppelganger (p37; M147)                     */
/* -------------------------------------------- */

/**
 * The character a persona was made from, if their sheet is still there.
 * @param {Item} item
 * @returns {Actor|null}
 */
function personaSource(item) {
	const from = item.getFlag(SYSTEM_ID, PERSONA_FLAG)?.from;
	const source = from ? fromUuidSync(from) : null;
	return source instanceof Actor ? source : null;
}

/** A Faceman's copies in play: the world's actors flagged as theirs. */
const copiesOf = (actor) => game.actors.filter((other) => other.getFlag(SYSTEM_ID, DOPPELGANGER_FLAG)?.holder === actor.uuid);

/**
 * The persona to play (p37): a 1,000 Faces persona whose character has a sheet to copy. A copy can't use Doppelganger
 * itself, and a Faceman plays one copy at a time. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{persona: Item}|false>}
 */
async function prepareDoppelganger(actor, rule) {
	const name = rule.label || rule.text;
	if (actor.getFlag(SYSTEM_ID, DOPPELGANGER_FLAG)) return refuse("spycraft.classAbilities.doppelganger.copy", { name });
	if (copiesOf(actor).length) return refuse("spycraft.classAbilities.doppelganger.playing", { name: shownName(actor) });
	const items = personasOf(actor).filter((item) => doppelgangerPlayable({
		from: item.getFlag(SYSTEM_ID, PERSONA_FLAG)?.from, sheet: Boolean(personaSource(item)), blown: Boolean(item.getFlag(SYSTEM_ID, BLOWN_FLAG))
	}));
	if (!items.length) return refuse("spycraft.classAbilities.doppelganger.none", { name: shownName(actor) });
	const persona = await chooseItem({ title: name, label: t("spycraft.identities.persona"), items, actor });
	return persona ? { persona } : false;
}

/**
 * The copy's data: the source's whole sheet, without implanted gear or gadgets (p37), owned as the Faceman is, and
 * flagged so End Mission removes it.
 * @param {Actor} holder
 * @param {Actor} source
 * @param {Item} persona
 * @returns {object}
 */
function copyData(holder, source, persona) {
	const data = source.toObject();
	delete data._id;
	delete data.folder;
	delete data._stats;
	const kept = source.items.filter((item) => !doppelgangerLeaves({
		type: item.type, pickCategory: item.system?.pickCategory, fitted: Boolean(item.getFlag(SYSTEM_ID, FITTED_FLAG)),
		gadgetWeapon: Boolean(item.getFlag(SYSTEM_ID, GADGET_WEAPON_FLAG))
	})).map((item) => item.id);
	data.items = data.items.filter((item) => kept.includes(item._id));
	data.name = t("spycraft.classAbilities.doppelganger.copyName", { persona: source.name, name: holder.name });
	data.ownership = { ...holder.ownership };
	// The copy is the Faceman's to play, so its tokens stand on the Faceman's side, whatever side the source was on.
	data.prototypeToken = { ...data.prototypeToken, name: source.name, actorLink: true, disposition: holder.prototypeToken.disposition };
	data.flags = { ...data.flags, [SYSTEM_ID]: {
		...data.flags?.[SYSTEM_ID],
		[DOPPELGANGER_FLAG]: { holder: holder.uuid, from: source.uuid, persona: persona.id, mission: epochs().mission }
	} };
	return data;
}

/**
 * Remove Doppelganger copies, with the tokens placed for them on every scene, which would be left linked to nothing.
 * GC only.
 * @param {Actor[]} copies
 */
async function removeCopies(copies) {
	if (!copies.length) return;
	const ids = new Set(copies.map((copy) => copy.id));
	for (const scene of game.scenes) {
		const tokens = scene.tokens.filter((token) => ids.has(token.actorId)).map((token) => token.id);
		if (tokens.length) await scene.deleteEmbeddedDocuments("Token", tokens);
	}
	await Actor.implementation.deleteDocuments([...ids]);
}

/**
 * On the GC's client, for a user who owns the character: make or remove a Doppelganger's copy, or mark a Switcheroo's
 * cargo fetched (once, whoever owns the card).
 * @param {{action: "make"|"drop"|"fetch", actor: string, persona?: string, copy?: string, message?: string}} data
 * @param {{user: User}} context
 * @returns {Promise<string|boolean>} The copy's uuid when made; otherwise whether it was done.
 */
async function answer({ action, actor, persona, copy, message }, { user }) {
	const holder = await fromUuid(actor ?? "");
	if (!holder?.testUserPermission(user, "OWNER") || !game.user.isGM) return false;
	if (action === "fetch") {
		const card = game.messages.get(message ?? "");
		const state = flagState(card, SWITCHEROO_CARD);
		if (!state || state.fetched || state.holder !== holder.uuid) return false;
		await card.setFlag(SYSTEM_ID, SWITCHEROO_CARD, { ...state, fetched: true });
		return true;
	}
	if (action === "drop") {
		const made = await fromUuid(copy ?? "");
		if (made?.getFlag(SYSTEM_ID, DOPPELGANGER_FLAG)?.holder !== holder.uuid) return false;
		await removeCopies([made]);
		return true;
	}
	if (action !== "make") return false;
	const item = holder.items.get(persona ?? "");
	const source = item ? personaSource(item) : null;
	if (!source || copiesOf(holder).length) return false;
	const made = await Actor.implementation.create(copyData(holder, source, item));
	return made?.uuid ?? false;
}

/**
 * The Faceman's level in the class whose ability this is, for the level cap (p37).
 * @param {Actor} actor
 * @returns {number}
 */
function facemanLevel(actor) {
	const cls = actor.items.find((item) => item.type === "class"
		&& (item.system.abilities ?? []).some((ability) => (ability.rules ?? []).some((rule) => rule.key === "doppelganger")));
	return cls ? classLevels(actor.system.advancement ?? []).get(cls.id) ?? 0 : 0;
}

/**
 * Make the copy through the GC's client, open it, and post the card. Without a copy the use comes back.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{persona: Item}} state
 */
async function runDoppelganger(actor, rule, { persona }) {
	const uuid = await askOrRun(QUERY, answer, { action: "make", actor: actor.uuid, persona: persona.id });
	const copy = uuid ? await fromUuid(uuid) : null;
	if (!copy) {
		if (rule.uses) await refundRuleUses(actor, spentRecords(rule, epochs({ actor })));
		return warn("spycraft.classAbilities.doppelganger.failed", { name: shownName(actor) });
	}
	const source = personaSource(persona);
	const level = facemanLevel(actor);
	const lines = [t("spycraft.classAbilities.doppelganger.made", { name: shownName(actor), persona: persona.name })];
	// Only a target above the Faceman's own career level is capped, and then at their class level (p37).
	const career = Number(source?.system?.careerLevel) || 0;
	const own = Number(actor.system.careerLevel) || 0;
	const cap = doppelgangerCap({ career, own, classLevel: level });
	if (cap) lines.push(t("spycraft.classAbilities.doppelganger.capped", { persona: persona.name, career, own, level: cap }));
	lines.push(t("spycraft.classAbilities.doppelganger.gc"));
	await postNote(actor, lines.join(" "), { flags: { [DOPPELGANGER_CARD]: { holder: actor.uuid, copy: copy.uuid } } });
	copy.sheet?.render(true);
}

/**
 * A Doppelganger card's "Stop playing", while the copy is there, for the Faceman's players and the GC.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateDoppelganger(message, html) {
	const state = flagState(message, DOPPELGANGER_CARD);
	const holder = state?.holder ? fromUuidSync(state.holder) : null;
	if (!holder?.isOwner || !fromUuidSync(state.copy ?? "")) return;
	appendControls(html, [{ action: "drop", icon: "fa-solid fa-masks-theater", label: t("spycraft.classAbilities.doppelganger.drop") }], "doppelganger", async () => {
		if (await askOrRun(QUERY, answer, { action: "drop", actor: holder.uuid, copy: state.copy })) {
			await postNote(holder, t("spycraft.classAbilities.doppelganger.dropped", { name: shownName(holder) }));
		}
	});
}

/**
 * End Mission removes every Doppelganger's copy and its tokens (p37: once a mission), first, so no later step takes a
 * copy for one of the team.
 */
const dropCopies = () => removeCopies(game.actors.filter(isDoppelgangerCopy));

/** Called during init. */
export function registerClassExtras() {
	CONFIG.queries[QUERY] = answer;
	registerActionPart({ field: "switcheroo", posts: true, prepare: prepareSwitcheroo, run: runSwitcheroo });
	Hooks.on("renderChatMessageHTML", activateSwitcheroo);
	registerActionPart({ field: "doppelganger", posts: true, prepare: prepareDoppelganger, run: runDoppelganger });
	Hooks.on("renderChatMessageHTML", activateDoppelganger);
	registerMissionEnd(dropCopies, { order: MISSION_END_ORDER.doppelganger });
	for (const skill of ["blend", "sneak"]) registerCheckSituation(skillChecks(skill), spiderSurpriseSituation, { everyRoll: true });
	registerActionPart({ field: "breakthrough", prepare: prepareBreakthrough, run: runBreakthrough });
	registerCheckSituation(ANY_CHECK, breakthroughSituation);
	registerActionPart({ field: "acrobaticsCheck", posts: true, run: runNimbleAcrobatics });
}
