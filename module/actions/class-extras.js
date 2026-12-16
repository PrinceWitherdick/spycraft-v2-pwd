import { appendControls, flagState, flaggedMessages, postNote, postNotes } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { onceAtATime } from "../queries.js";
import {
	CROWD_FLAG, DECOY_CHECK, FETCH_TIME, SWITCHEROO_FLAG, crowdClash, crowdTargets, decoyWait, followsCrowdOrders
} from "../rules/class-extras.js";
import { fieldParts } from "../rules/expertise.js";
import { SKILLS } from "../config.js";
import { SYSTEM_ID } from "../system-id.js";
import { ANY_CHECK, askText, focusedCheck, previewCheck, registerCheckSituation, registerKnowledgePart, rollSkillCheck, skillChecks } from "./check.js";
import { refuse } from "./check-results.js";
import { clockAdvance } from "./class-dice.js";
import { epochs, registerActionPart, roundSeconds } from "./feat-rules.js";
import { cargoOf } from "./guarding.js";
import { actorToken, shownName } from "./scene.js";
import { perceivesToken } from "./senses.js";
import { documentOf as resolved } from "./vehicle-feats.js";

/**
 * Two class abilities M126 gives handlers (module/rules/class-extras.js):
 * - Breakthrough (Virtuoso, p86): once a scene, the action readies the key skill's total bonus, and the next Int- or
 *   Wis-based skill check this scene, an untyped one too, or Knowledge check takes the difference from its own as a
 *   modifier (F-246).
 * - Nimble's Acrobatics (Raptor, p79): for 1 action die, once a round, a half-action Acrobatics check as a free action.
 *   The action pays the die and opens the check.
 *
 * M147 adds the last two class abilities left as counters (module/rules/class-extras.js):
 * - The Switcheroo (Transporter, p85), an action rule's `switcheroo`: once a session, the Transporter's player says the
 *   lost cargo was a decoy. Its card has the GC's "Spot the decoy", an Analysis (Wis) check at DC 15 for each controlled
 *   character, refused for the first minute on the game clock, and the Transporter's "Fetch the cargo", which moves the
 *   clock on an hour (outside a started fight, whose clock is the combat's).
 * - Crowd Control (Counter-Terrorist, p71), an action rule's `crowdControl`: the user targets non-combatant standard
 *   NPCs who can see or hear them, up to 10 × the Charisma score of them, and writes one set of instructions. The GC's
 *   client keeps them on each NPC (`crowdControl` flag), and as the next round starts a note to the GC lists who follows
 *   them. Instructions another Counter-Terrorist gave the same NPCs in the same round put a button on the GC's note:
 *   if the two contradict, it cancels both (the uses stay spent).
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
	// With the key focus for a focus skill, so the field's own bonus counts (Field of Expertise, p86; F-246).
	const focus = SKILLS[field.skill].focus ? field.keyFocus : undefined;
	const bonus = Math.max(...SKILLS[field.skill].attributes.map((attribute) => focusedCheck(actor, field.skill, attribute, focus).bonus));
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
 * A readied Breakthrough on a Knowledge check this scene (p86; F-246): the key skill's total bonus in place of the
 * check's own, as Breakthrough's on a skill check (breakthroughSituation); the readiness is spent as it's rolled.
 * @param {Actor} actor
 * @param {{bonus: number}} own The Knowledge check as it stands without it.
 * @returns {{modifiers: object[], commit: () => Promise<boolean>}|null}
 */
function breakthroughKnowledge(actor, { bonus }) {
	const ready = actor?.getFlag?.(SYSTEM_ID, BREAKTHROUGH_FLAG);
	if (!ready || ready.scene !== epochs().scene) return null;
	const key = keySkillBonus(actor);
	if (!key) return null;
	const value = key.bonus - bonus;
	return {
		modifiers: value > 0 ? [{ label: "breakthrough", name: t("spycraft.classAbilities.breakthrough.name"), value }] : [],
		commit: async () => {
			await actor.unsetFlag(SYSTEM_ID, BREAKTHROUGH_FLAG);
			return true;
		}
	};
}

/**
 * Nimble's Acrobatics check as a free action (p79): the action paid its die; this opens the check, whose card says it
 * took a free action. Closed with no roll, the action gives back its die and use (undoneOnClose; F-254).
 * @param {Actor} actor
 * @returns {Promise<ChatMessage|null>}
 */
async function runNimbleAcrobatics(actor) {
	return rollSkillCheck(actor, "acrobatics", { free: true });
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
/*  The Switcheroo (p85)                         */
/* -------------------------------------------- */

/** The flag on a Switcheroo's card: {holder, at, cargo}. */
const SWITCHEROO_CARD = "switcherooCard";

/**
 * The cargo the Switcheroo saves: the one the Transporter named, or, for cargo the table has no actor for (an item),
 * the one the player names now. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{cargo: string}|false>}
 */
async function prepareSwitcheroo(actor, rule) {
	const named = cargoOf(actor)?.name;
	if (named) return { cargo: named };
	const cargo = await askText({ title: rule.label || rule.text, label: t("spycraft.classAbilities.switcheroo.which"), icon: "fa-solid fa-box" });
	return cargo ? { cargo } : false;
}

/**
 * Post the decoy's card and keep when it was used.
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{cargo: string}} state
 */
async function runSwitcheroo(actor, _rule, { cargo }) {
	const at = game.time.worldTime;
	const message = await postNote(actor, t("spycraft.classAbilities.switcheroo.used", { name: shownName(actor), cargo }), {
		flags: { [SWITCHEROO_CARD]: { holder: actor.uuid, at, cargo } }
	});
	await actor.setFlag(SYSTEM_ID, SWITCHEROO_FLAG, { card: message?.id ?? null, at, cargo, fetched: false });
}

/**
 * Draw a holder's Switcheroo cards again when their kept flag changes, on every client: the card is drawn before the
 * flag names it, and shows the Fetch button only once it's drawn again; an earlier card the flag no longer names loses
 * its Fetch button.
 * @param {Actor} actor
 * @param {object} changed
 */
function redrawSwitcheroo(actor, changed) {
	if (!foundry.utils.hasProperty(changed, `flags.${SYSTEM_ID}.${SWITCHEROO_FLAG}`)) return;
	for (const message of flaggedMessages(SWITCHEROO_CARD)) {
		if (flagState(message, SWITCHEROO_CARD)?.holder === actor.uuid) ui.chat?.updateMessage?.(message);
	}
}

/**
 * Roll the decoy check for each character the user controls (the GC's NPCs) or their own, from a minute on (p85).
 * @param {{holder: string, at: number}} state
 */
async function spotDecoy(state) {
	const wait = decoyWait(state.at, game.time.worldTime);
	if (wait > 0) return warn("spycraft.classAbilities.switcheroo.tooSoon", { seconds: wait });
	const holder = resolved(state.holder);
	const controlled = (canvas?.ready ? canvas.tokens.controlled : []).map((token) => token.actor);
	const spotters = [...new Set(controlled.length ? controlled : [game.user.character])].filter((other) => other && other !== holder);
	if (!spotters.length) return warn("spycraft.classAbilities.switcheroo.noSpotter");
	for (const spotter of spotters) {
		await rollSkillCheck(spotter, DECOY_CHECK.skill, { check: "", attribute: DECOY_CHECK.attribute, dc: DECOY_CHECK.dc, fresh: true });
	}
}

/** The Switcheroo cards whose cargo is being fetched on this client: a second click before the flag is saved would move the clock on twice. */
const fetching = onceAtATime();

/** The note for each way the fetch's hour went (class-dice.js clockAdvance). */
const FETCH_NOTES = Object.freeze({ moved: "fetched", fight: "fetchedFight", refused: "fetchedAway" });

/**
 * The Transporter spends an hour fetching the real cargo (p85).
 * @param {ChatMessage} message
 * @param {Actor} holder
 * @returns {Promise<void>}
 */
const fetchCargo = (message, holder) => fetching(message.id, async () => {
	const kept = holder.getFlag(SYSTEM_ID, SWITCHEROO_FLAG);
	if (!kept || kept.card !== message.id || kept.fetched) return;
	await holder.setFlag(SYSTEM_ID, SWITCHEROO_FLAG, { ...kept, fetched: true });
	const key = FETCH_NOTES[await clockAdvance(holder, FETCH_TIME)];
	await postNote(holder, t(`spycraft.classAbilities.switcheroo.${key}`, { name: shownName(holder), cargo: kept.cargo }));
});

/**
 * A Switcheroo card's buttons: the GC's (or another player's) decoy check, and the Transporter's fetch while it's due.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateSwitcheroo(message, html) {
	const state = flagState(message, SWITCHEROO_CARD);
	if (!state?.holder) return;
	const holder = resolved(state.holder);
	const kept = holder?.getFlag(SYSTEM_ID, SWITCHEROO_FLAG);
	const controls = [];
	if (game.user.isGM || !holder?.isOwner) {
		controls.push({ action: "spot", icon: "fa-solid fa-magnifying-glass", label: t("spycraft.classAbilities.switcheroo.spot") });
	}
	if (holder?.isOwner && kept?.card === message.id && !kept.fetched) {
		controls.push({ action: "fetch", icon: "fa-solid fa-box-open", label: t("spycraft.classAbilities.switcheroo.fetch") });
	}
	if (!controls.length) return;
	appendControls(html, controls, "switcheroo", (button) => (button.dataset.switcheroo === "fetch" ? fetchCargo(message, holder) : spotDecoy(state)));
}

/* -------------------------------------------- */
/*  Crowd Control (p71)                          */
/* -------------------------------------------- */

/** The flag on a Crowd Control's card: {by, byName, text, targets, combat, round, at}. */
const CROWD_CARD = "crowdCard";

/** The flag on the GC's note naming who follows instructions this round: {combat, round}. */
const CROWD_ROUND = "crowdRound";

/** The flag on the GC's note offering to cancel contradictory instructions: {cards, targets}. */
const CROWD_CLASH = "crowdClash";

/**
 * The NPCs the user targets for Crowd Control, and the instructions (p71). Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{targets: {uuid: string, name: string}[], text: string}|false>}
 */
async function prepareCrowd(actor, rule) {
	const name = rule.label || rule.text;
	const tokens = [...game.user.targets].filter((token) => token.actor && token.actor !== actor);
	if (tokens.some((token) => token.actor.type !== "npc")) return refuse("spycraft.classAbilities.crowdControl.npcsOnly", { name });
	const own = actorToken(actor);
	const { problem, limit } = crowdTargets(tokens.map((token) => ({
		special: token.actor.system.damageKind === "special",
		nonCombatant: Boolean(token.actor.system.traits?.includes("nonCombatant")),
		perceives: own ? perceivesToken(token, own) : true,
		crowd: token.actor.system.crowd
	})), actor.system.attributes?.cha?.value);
	if (problem) return refuse(`spycraft.classAbilities.crowdControl.${problem}`, { name, count: limit });
	const text = await askText({
		title: name, label: t("spycraft.classAbilities.crowdControl.ask"), hint: t("spycraft.classAbilities.crowdControl.hint"),
		icon: "fa-solid fa-bullhorn", ok: { label: t("spycraft.classAbilities.crowdControl.give"), icon: "fa-solid fa-check" },
		required: "spycraft.classAbilities.crowdControl.empty"
	});
	if (!text) return false;
	return { targets: tokens.map((token) => ({ uuid: token.actor.uuid, name: token.name })), text };
}

/**
 * Post the instructions; the GC's client keeps them on the NPCs.
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{targets: {uuid: string, name: string}[], text: string}} state
 */
async function runCrowd(actor, _rule, { targets, text }) {
	const combat = game.combat?.started ? game.combat : null;
	const given = { by: actor.uuid, byName: shownName(actor), text, combat: combat?.id ?? null, round: combat?.round ?? null, at: game.time.worldTime };
	await postNote(actor, t("spycraft.classAbilities.crowdControl.given", { name: given.byName, names: targets.map((entry) => entry.name).join(", "), order: text }), {
		flags: { [CROWD_CARD]: { ...given, targets } }
	});
}

/**
 * The instructions an NPC still holds: those of this combat, or given out of combat within the last round.
 * @param {Actor} npc
 * @returns {object[]}
 */
function heldOrders(npc) {
	const held = npc.getFlag(SYSTEM_ID, CROWD_FLAG);
	return (Array.isArray(held) ? held : []).filter((entry) => (entry.combat ? game.combats.has(entry.combat)
		: game.time.worldTime - (Number(entry.at) || 0) <= roundSeconds()));
}

/**
 * Keep a Crowd Control card's instructions on its NPCs, once. Instructions another Counter-Terrorist gave the same NPCs
 * at the same time put a cancel button on a note to the GC. Active GC only, as the card is made.
 * @param {ChatMessage} message
 */
async function keepCrowdOrders(message) {
	if (!game.users.activeGM?.isSelf) return;
	const state = flagState(message, CROWD_CARD);
	if (!state?.targets?.length) return;
	const fresh = { by: state.by, byName: state.byName, text: state.text, card: message.id, combat: state.combat, round: state.round, at: state.at };
	const clashes = new Set();
	const npcs = [...new Set(state.targets.map((entry) => resolved(entry.uuid)).filter(Boolean))];
	await Promise.all(npcs.map((npc) => {
		const held = heldOrders(npc).filter((entry) => entry.card !== message.id);
		for (const entry of held) if (crowdClash(entry, fresh, roundSeconds())) clashes.add(entry.card);
		return npc.setFlag(SYSTEM_ID, CROWD_FLAG, [...held, fresh]);
	}));
	const reached = npcs.map((npc) => npc.uuid);
	if (!clashes.size) return;
	await postNote(null, t("spycraft.classAbilities.crowdControl.clash", { name: state.byName }), {
		mode: "gm", flags: { [CROWD_CLASH]: { cards: [message.id, ...clashes], targets: reached } }
	});
}

/**
 * Cancel contradictory instructions (p71): every one of the cards on the NPCs they reached. The uses stay spent.
 * @param {{cards: string[], targets: string[]}} state
 */
async function cancelCrowdOrders({ cards, targets }) {
	const cancel = new Set(cards);
	const touched = new Set(targets);
	for (const id of cards) for (const entry of flagState(game.messages.get(id), CROWD_CARD)?.targets ?? []) touched.add(entry.uuid);
	await Promise.all([...new Set([...touched].map(resolved).filter(Boolean))].map((npc) => {
		const held = npc.getFlag(SYSTEM_ID, CROWD_FLAG);
		return Array.isArray(held) ? npc.setFlag(SYSTEM_ID, CROWD_FLAG, held.map((entry) => (cancel.has(entry.card) ? { ...entry, cancelled: true } : entry))) : null;
	}));
	await postNote(null, t("spycraft.classAbilities.crowdControl.cancelled"));
}

/**
 * The GC's note's button cancelling contradictory instructions.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateCrowdClash(message, html) {
	const state = flagState(message, CROWD_CLASH);
	if (!state?.cards || !game.user.isGM) return;
	appendControls(html, [{ action: "cancel", icon: "fa-solid fa-ban", label: t("spycraft.classAbilities.crowdControl.cancel") }],
		"crowdClash", () => cancelCrowdOrders(state));
}

/**
 * As a combat's round starts, tell the GC which NPCs follow instructions given in the round before (p71). Active GC
 * only.
 * @param {Combat} combat
 * @param {object} changed
 */
async function crowdRoundStarts(combat, changed) {
	if (!game.users.activeGM?.isSelf || !("round" in changed) || !combat.started) return;
	const byCard = new Map();
	// The fight's combatants, and everyone its instructions reached who isn't in the tracker (a bystander on the scene,
	// a crowd with no one in it; p71; F-314).
	const people = new Map(combat.combatants.filter((combatant) => combatant.actor).map((combatant) => [combatant.actor.uuid, { npc: combatant.actor, name: combatant.name }]));
	for (const message of flaggedMessages(CROWD_CARD)) {
		const state = flagState(message, CROWD_CARD);
		if (state?.combat !== combat.id) continue;
		for (const entry of state.targets ?? []) {
			const npc = resolved(entry.uuid);
			if (npc && !people.has(npc.uuid)) people.set(npc.uuid, { npc, name: shownName(npc) });
		}
	}
	for (const { npc, name } of people.values()) {
		for (const entry of heldOrders(npc).filter((held) => followsCrowdOrders(held, combat.id, combat.round))) {
			const list = byCard.get(entry.card) ?? { entry, names: [] };
			list.names.push(name);
			byCard.set(entry.card, list);
		}
	}
	await postNotes([...byCard.values()].map(({ entry, names }) => {
		const named = [...new Set(names)];
		return {
			actor: null,
			text: t(named.length === 1 ? "spycraft.classAbilities.crowdControl.followOne" : "spycraft.classAbilities.crowdControl.follow", {
				name: entry.byName, names: named.join(", "), order: entry.text
			}),
			options: { mode: "gm", flags: { [CROWD_ROUND]: { combat: combat.id, round: combat.round } } }
		};
	}));
}

/* -------------------------------------------- */

/** Called during init. */
export function registerClassExtras() {
	for (const skill of ["blend", "sneak"]) registerCheckSituation(skillChecks(skill), spiderSurpriseSituation, { everyRoll: true });
	registerActionPart({ field: "breakthrough", prepare: prepareBreakthrough, run: runBreakthrough });
	// An untyped check too: Notice or Search as "Other use" (p86; F-246).
	registerCheckSituation(ANY_CHECK, breakthroughSituation, { untyped: true });
	registerKnowledgePart(breakthroughKnowledge);
	registerActionPart({ field: "acrobaticsCheck", posts: true, undoneOnClose: true, run: runNimbleAcrobatics });
	// The Switcheroo (p85) and Crowd Control (p71; M147).
	registerActionPart({ field: "switcheroo", posts: true, prepare: prepareSwitcheroo, run: runSwitcheroo });
	Hooks.on("renderChatMessageHTML", activateSwitcheroo);
	Hooks.on("updateActor", redrawSwitcheroo);
	registerActionPart({ field: "crowdControl", posts: true, prepare: prepareCrowd, run: runCrowd });
	Hooks.on("createChatMessage", (message) => {
		keepCrowdOrders(message).catch((error) => console.error(error));
	});
	Hooks.on("renderChatMessageHTML", activateCrowdClash);
	Hooks.on("updateCombat", (combat, changed) => {
		crowdRoundStarts(combat, changed).catch((error) => console.error(error));
	});
}
