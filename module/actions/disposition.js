import { MISSION_START_ORDER, registerMissionStart } from "./mission-steps.js";
import { appendControls, flagState, postCard, postNote, renderCard } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import {
	DISPOSITIONS,
	automaticShiftAllowed,
	cappedSteps,
	dispositionCheck,
	dispositionOrNeutral,
	dispositionSteps,
	endSceneDisposition,
	joinOffered,
	joinsCombat,
	loyaltyChoice,
	moveDisposition,
	newMissionDisposition,
	snitchKnowledge,
	silenceCost,
	softenedShift,
	strongestDisposition
} from "../rules/disposition.js";
import { spurnedCap } from "../rules/intel.js";
import { playerAgents } from "./action-dice.js";
import { activeCampaign } from "./campaign.js";
import { missionEpoch } from "./check-results.js";
import { registerActionPart } from "./feat-rules.js";
import { actorToken, targetedActor } from "./scene.js";
import { SYSTEM_ID } from "../system-id.js";
import { spycraftDialog } from "../dialogs.js";

/** GM query that makes an automatic shift for a player who doesn't own the NPC. */
const SHIFT_QUERY = `${SYSTEM_ID}.automaticShift`;

/**
 * Disposition in play (p459–460): each NPC's feeling toward each agent, and
 * toward the other NPCs the GC adds, lives on the NPC (`system.dispositions`),
 * and checks an agent aims at a targeted NPC pick up its Intimacy or Fondness
 * modifiers.
 */

/**
 * Set an NPC's disposition toward an agent, no more than 2 grades from where
 * it stood when the mission began (p459). The first change of a mission
 * records that starting point.
 * @param {Actor} npc
 * @param {string} agentId
 * @param {string} grade
 * @param {object} [options]
 * @param {boolean} [options.force=false] The GC setting it outright, past the limit.
 * @param {"scene"|"mission"|null} [options.lasts=null] A change undone when the scene or mission ends (p382, p389).
 * @returns {Promise<string|null>} The grade set, or null if nothing changed.
 */
export async function setDisposition(npc, agentId, grade, options = {}) {
	return (await setDispositions(npc, [agentId], grade, options))[agentId] ?? null;
}

/**
 * setDisposition toward several agents at once, in one update.
 * @param {Actor} npc
 * @param {string[]} agentIds
 * @param {string} grade
 * @param {object} [options] As setDisposition's.
 * @param {boolean} [options.force=false]
 * @param {"scene"|"mission"|null} [options.lasts=null]
 * @returns {Promise<Record<string, string>>} The grade set toward each agent whose disposition changed.
 */
export async function setDispositions(npc, agentIds, grade, { force = false, lasts = null } = {}) {
	if (!npc?.isOwner || npc.type !== "npc") return {};
	const target = dispositionOrNeutral(grade);
	const written = await changeDispositions(npc, agentIds, (entry) => {
		const result = moveDisposition(entry, force ? { to: target, lasts } : { steps: dispositionSteps(entry.grade, target), lasts });
		if (result.limited) warn("spycraft.disposition.limited", { name: npc.name });
		return result.moved ? result.entry : null;
	});
	return Object.fromEntries(Object.entries(written).map(([id, entry]) => [id, entry.grade]));
}

/**
 * Change an NPC's disposition entry toward someone, starting one at their grade now if there's none.
 * @param {Actor} npc
 * @param {string} actorId
 * @param {(entry: object) => object|null} change Given a copy of the entry, returns the entry to write, or null for none.
 * @param {object} [also] Other changes to the NPC, written in the same update whether or not the entry changes.
 * @returns {Promise<object|null>} The entry written.
 */
export async function changeDisposition(npc, actorId, change, also = {}) {
	return (await changeDispositions(npc, [actorId], change, also))[actorId] ?? null;
}

/**
 * changeDisposition for several entries, in one update.
 * @param {Actor} npc
 * @param {string[]} actorIds
 * @param {(entry: object) => object|null} change
 * @param {object} [also]
 * @returns {Promise<Record<string, object>>} The entries written, by actor id.
 */
export async function changeDispositions(npc, actorIds, change, also = {}) {
	const entries = foundry.utils.deepClone(npc.system._source.dispositions ?? []);
	const written = {};
	// A Prey who spurned a seduction never feels better toward its Predator this mission (p390; M123).
	const { intelEffects } = await import("./intel.js");
	const effects = intelEffects();
	for (const actorId of actorIds) {
		const index = entries.findIndex((entry) => entry.actor === actorId);
		const before = index >= 0 ? entries[index] : { actor: actorId, grade: npc.system.dispositionToward(actorId), start: "" };
		const next = change(before);
		if (!next) continue;
		if (dispositionSteps(before.grade, next.grade) > 0 && spurnedCap(effects, npc.uuid, game.actors.get(actorId)?.uuid ?? "")) {
			warn("spycraft.disposition.spurned", { name: npc.name, agent: game.actors.get(actorId)?.name ?? "" });
			continue;
		}
		if (index >= 0) entries[index] = next;
		else entries.push(next);
		written[actorId] = next;
	}
	const update = foundry.utils.isEmpty(written) ? also : { "system.dispositions": entries, ...also };
	if (!foundry.utils.isEmpty(update)) await npc.update(update);
	return written;
}

/**
 * A new mission starts every NPC's limit afresh (p459): the grades stay, and
 * the next shift counts from them. GM only.
 */
export async function startMissionDispositions() {
	if (!game.user.isGM) return;
	// A Triumph's shift lasts only until the mission ends (p99).
	const reset = (actor) => {
		const entries = actor.system._source.dispositions ?? [];
		if (!entries.some((entry) => entry.start || entry.temporary || entry.scene || entry.holds?.length)) return null;
		return { "system.dispositions": entries.map(newMissionDisposition) };
	};
	const updates = game.actors.filter((actor) => actor.type === "npc").flatMap((actor) => {
		const change = reset(actor);
		return change ? [{ _id: actor.id, ...change }] : [];
	});
	if (updates.length) await Actor.implementation.updateDocuments(updates);
	const tokens = game.scenes.contents.flatMap((scene) => scene.tokens.filter((token) => !token.actorLink && token.actor?.type === "npc"));
	await Promise.all(tokens.map((token) => {
		const change = reset(token.actor);
		return change ? token.actor.update(change) : null;
	}));
}

/**
 * The dispositions change as a scene ends: shifts that lasted only until then
 * are undone (p382). Returns the update for an NPC, or null.
 * @param {Actor} actor
 * @returns {object|null}
 */
export function endSceneDispositionUpdate(actor) {
	const entries = actor.type === "npc" ? actor.system._source.dispositions ?? [] : [];
	if (!entries.some((entry) => entry.scene || entry.holds?.some((hold) => hold.lasts === "scene"))) return null;
	return { "system.dispositions": entries.map(endSceneDisposition) };
}

/**
 * The NPC this user has targeted, if one: a check aimed at it reads its disposition.
 * @returns {Actor|null}
 */
export function targetedNpc() {
	const actor = targetedActor();
	return actor?.type === "npc" ? actor : null;
}

/**
 * What a targeted NPC's disposition does to a check aimed at it (p459): an agent's, or another NPC's, since every
 * NPC has a disposition toward every other. Diplomatic adds 1 to a positive bonus for a player or special character
 * (p408). Nothing against a villain.
 * @param {Actor} roller
 * @param {Actor|null} npc
 * @param {string} skill
 * @param {string|null} check
 * @returns {{name: string, grade: string, modifier: number, threat: number, error: number, column: string}|null}
 */
export function dispositionFor(roller, npc, skill, check) {
	if (!["agent", "npc"].includes(roller?.type) || !npc || npc === roller || npc.system.dispositionImmune) return null;
	const grade = npc.system.dispositionToward(roller.id);
	const diplomatic = roller.type === "agent" || Boolean(roller.system.special);
	const effect = dispositionCheck(skill, check, grade, { bonus: diplomatic ? activeCampaign().dispositionBonus : 0 });
	return effect ? { ...effect, name: npc.name, grade } : null;
}

/**
 * Start an NPC's feeling toward another NPC, at Neutral, so it shows on its
 * Disposition tab (p459): every NPC has a disposition toward every other.
 * @param {Actor} npc
 * @param {Actor} other
 * @returns {Promise<boolean>}
 */
export async function addDispositionToward(npc, other) {
	if (!npc?.isOwner || npc.type !== "npc" || !other || other.id === npc.id || !["npc", "agent"].includes(other.type)) return false;
	if (npc.system.dispositions.some((entry) => entry.actor === other.id)) return false;
	await npc.update({ "system.dispositions": [...npc.system._source.dispositions, { actor: other.id, grade: npc.system.dispositionToward(other.id), start: "" }] });
	return true;
}

/**
 * Stop tracking an NPC's feeling toward another, which goes back to Neutral (p459).
 * @param {Actor} npc
 * @param {string} actorId
 */
export async function removeDispositionToward(npc, actorId) {
	if (!npc?.isOwner || npc.type !== "npc") return;
	await npc.update({ "system.dispositions": npc.system._source.dispositions.filter((entry) => entry.actor !== actorId) });
}

/**
 * The characters an NPC has a feeling about: the players' agents, and the
 * other NPCs the GC added to its list.
 * @param {Actor} npc
 * @returns {Actor[]}
 */
export function dispositionTargets(npc) {
	const agents = playerAgents();
	const others = (npc.system.dispositions ?? []).map((entry) => game.actors.get(entry.actor))
		.filter((actor) => actor && actor.id !== npc.id && !agents.includes(actor));
	return [...agents, ...others];
}

/**
 * An NPC chooses a side outside combat (p459): the sides the GC names, the one
 * it feels strongest about first, a d20 against each one's Loyalty until it
 * sides with one or settles for the last. GM only; the card is whispered.
 * @param {Actor} npc
 * @param {string[]} actorIds The sides, by actor id.
 */
export async function rollLoyalty(npc, actorIds) {
	if (!game.user.isGM || npc?.type !== "npc") return null;
	if (npc.system.dispositionImmune) return warn("spycraft.disposition.villain", { name: npc.name });
	const sides = actorIds.map((id) => game.actors.get(id)).filter(Boolean).map((actor) => ({ id: actor.id, grade: npc.system.dispositionToward(actor.id) }));
	if (!sides.length) return warn("spycraft.disposition.pickSides");
	const rolls = [];
	for (let index = 0; index < sides.length; index++) rolls.push(await new Roll("1d20").evaluate());
	// A foil's decision rolls take its modifier, −5 to +5 (p449).
	const choice = loyaltyChoice(sides, rolls.map((roll) => roll.total + (npc.system.foil ?? 0)));
	const name = (id) => game.actors.get(id)?.name ?? "—";
	const steps = choice.rolls.map((entry) => (entry.roll == null
		? t("spycraft.disposition.loyaltySettles", { name: name(entry.id) })
		: t("spycraft.disposition.loyaltyRoll", { name: name(entry.id), roll: entry.roll, target: entry.target })));
	const text = choice.id ? t("spycraft.disposition.loyaltySides", { npc: npc.name, name: name(choice.id) }) : t("spycraft.disposition.loyaltyAgainst", { npc: npc.name, name: name(sides[0].id) });
	return postNote(npc, `${text} ${steps.join("; ")}`, { rolls: rolls.slice(0, choice.rolls.filter((entry) => entry.roll != null).length), mode: "gm" });
}

/**
 * Why an NPC can't take an automatic shift now (p459): it isn't an NPC, it's a
 * villain, or it has had one this mission.
 * @param {Actor|null} npc
 * @returns {{key: string, data?: object}|null} The warning to show, or null when it can.
 */
export function shiftRefusal(npc) {
	if (npc?.type !== "npc") return { key: "spycraft.disposition.onlyNpcs" };
	if (npc.system.dispositionImmune) return { key: "spycraft.disposition.villain", data: { name: npc.name } };
	if (!automaticShiftAllowed(npc.system.automaticShift, Number(missionEpoch()))) return { key: "spycraft.disposition.automaticUsed", data: { name: npc.name } };
	return null;
}

/**
 * An ability that shifts an NPC's disposition with no check (p459): no NPC
 * takes more than one a mission, and a villain none; the shift stays within
 * the 2-grade limit. GM or the NPC's owner.
 * @param {Actor} npc
 * @param {Actor} toward Whose standing it improves or worsens.
 * @param {number} steps Positive is better.
 * @param {object} [options]
 * @param {"scene"|"mission"|null} [options.lasts=null] A shift undone as the scene or mission ends (Doublespeak's scene, p35).
 * @param {boolean} [options.team=false] Toward the players' other agents too (Doublespeak's allies).
 * @param {string|null} [options.cap=null] The best grade an improvement may reach (Doublespeak's Supportive).
 * @returns {Promise<boolean>}
 */
export async function automaticShift(npc, toward, steps, { lasts = null, team = false, cap = null } = {}) {
	const refusal = shiftRefusal(npc);
	if (refusal) return warn(refusal.key, refusal.data);
	const mission = Number(missionEpoch());
	if (!npc.isOwner) {
		const { askActiveGm } = await import("../queries.js");
		return Boolean(await askActiveGm(SHIFT_QUERY, { npc: npc.uuid, toward: toward.uuid, steps, lasts, team, cap }));
	}
	const towardIds = [toward.id, ...(team ? playerAgents().filter((agent) => agent.id !== toward.id && agent.id !== npc.id).map((agent) => agent.id) : [])];
	const written = await changeDispositions(npc, towardIds, (entry) => {
		// A worsening toward someone whose rules soften it shifts less (No Hard Feelings, p69, p78).
		const shift = softenedShifts([{ steps, lasts }], game.actors.get(entry.actor))[0];
		const result = moveDisposition(entry, { steps: cappedSteps(entry.grade, shift.steps, cap), lasts: shift.lasts });
		if (result.limited) warn("spycraft.disposition.limited", { name: npc.name });
		return result.moved ? result.entry : null;
	}, { "system.automaticShift": mission });
	// One note for each grade reached, naming everyone the NPC now holds at it.
	const byGrade = Map.groupBy(Object.entries(written), ([, entry]) => entry.grade);
	await Promise.all([...byGrade].map(([grade, entries]) => postNote(npc, t("spycraft.disposition.automaticShifted", {
		npc: npc.name, name: entries.map(([id]) => game.actors.get(id)?.name ?? "").filter(Boolean).join(", "), grade: t(`spycraft.disposition.grades.${grade}`)
	}))));
	return !foundry.utils.isEmpty(written);
}

/**
 * Shifts toward a character, as their rules soften a worsening (No Hard Feelings, p69, p78): the `worseningCut` and
 * `worseningUndone` effects that certainly hold for them.
 * @param {{steps: number, lasts?: string|null}[]} shifts
 * @param {Actor|null|undefined} toward
 * @returns {object[]}
 */
export function softenedShifts(shifts, toward) {
	const effects = toward?.system?.featEffects ?? {};
	if (!effects.worseningCut && !effects.worseningUndone) return shifts;
	return shifts.map((shift) => ({ ...shift, ...softenedShift(shift, { cut: effects.worseningCut, undone: effects.worseningUndone }) }));
}

/**
 * The GM's side of automaticShift.
 * @param {{npc: string, toward: string, steps: number, lasts?: string|null, team?: boolean, cap?: string|null}} data
 * @returns {Promise<boolean>}
 */
async function onShiftQuery({ npc, toward, steps, lasts = null, team = false, cap = null }) {
	const target = fromUuidSync(npc);
	const actor = fromUuidSync(toward);
	if (!target || !actor) return false;
	return automaticShift(target, actor, Math.max(-2, Math.min(2, Math.trunc(steps) || 0)), {
		lasts: ["scene", "mission"].includes(lasts) ? lasts : null, team: Boolean(team), cap: Object.hasOwn(DISPOSITIONS, cap ?? "") ? cap : null
	});
}

/** Called during init. */
export function registerDisposition() {
	// Each NPC's disposition may move 2 grades again this mission (p459).
	registerMissionStart(() => startMissionDispositions(), { order: MISSION_START_ORDER.resets });
	CONFIG.queries[SHIFT_QUERY] = onShiftQuery;
	// A fight starting offers the GC the join roll for the NPCs on its scene (p459; M144).
	Hooks.on("combatStart", (combat) => offerJoinRolls(combat).catch((error) => console.error(error)));
	Hooks.on("renderChatMessageHTML", activateJoinCard);
	// An action that shifts the targeted NPC's disposition with no check, as Charm does (module/actions/feat-rules.js
	// useFeatAction): refused before anything is spent when the target can't take one.
	// With nothing targeted, the shift is on a character the GC has no actor for, such as one made up on the spot: the
	// player names them if they like, and a note tells the GC what to apply, in place of the "used" note (`untargeted`).
	registerActionPart({
		field: "shift",
		prepare: async (_actor, rule) => {
			const shifted = targetedActor();
			const refusal = shifted.type === "npc" ? shiftRefusal(shifted) : { key: "spycraft.disposition.onlyNpcs" };
			if (refusal) {
				ui.notifications.warn(t(refusal.key, refusal.data));
				return false;
			}
			if (!rule.shiftEither) return { npc: shifted, steps: rule.shift };
			// A shift the player may make either way (Doublespeak, p35).
			const { chooseOption } = await import("./check.js");
			const way = await chooseOption({ title: rule.text, label: t("spycraft.disposition.shiftWay", { name: shifted.name }), options: shiftWays() });
			if (!way) return false;
			return { npc: shifted, steps: shiftSteps(rule, way) };
		},
		run: (actor, rule, { npc, steps }) => automaticShift(npc, actor, steps, { lasts: rule.shiftLasts ?? null, team: Boolean(rule.shiftTeam), cap: rule.shiftCap ?? null }),
		untargeted: {
			prepare: (_actor, rule) => prepareUntargetedShift(rule),
			run: (actor, rule, state) => postNote(actor, untargetedShiftText(actor, rule, state))
		}
	});
}

/** The two ways a shift may go when the player picks (Doublespeak, p35). */
const shiftWays = () => [{ value: "better", label: t("spycraft.disposition.shiftBetter") }, { value: "worse", label: t("spycraft.disposition.shiftWorse") }];

/**
 * A shift rule's steps, the way picked.
 * @param {object} rule
 * @param {string|null} way "better", "worse", or null for the rule's own.
 * @returns {number}
 */
const shiftSteps = (rule, way) => (way ? (way === "worse" ? -1 : 1) * Math.abs(rule.shift) : rule.shift);

/**
 * A shift with no NPC targeted: who it's on, which may be left blank, and the way it goes when the rule lets the player
 * pick. Spends nothing.
 * @param {object} rule
 * @returns {Promise<{name: string, steps: number}|false>} False when the prompt was closed.
 */
async function prepareUntargetedShift(rule) {
	const { askWhom } = await import("./check.js");
	const form = await askWhom({
		title: rule.text, hint: t("spycraft.disposition.untargetedHint"), ok: t("spycraft.featRules.take"),
		fields: rule.shiftEither ? [{ name: "choice", label: t("spycraft.disposition.untargetedWay"), options: shiftWays() }] : []
	});
	if (!form) return false;
	return { name: form.whom, steps: shiftSteps(rule, form.choice ?? null) };
}

/**
 * The note for a shift on a character with no actor: what the GC applies, with the limits the system can't hold them
 * to (p459), and the rule's own: the scene, the team, the best grade (Doublespeak, p35).
 * @param {Actor} actor
 * @param {object} rule
 * @param {{name: string, steps: number}} state
 * @returns {string}
 */
export function untargetedShiftText(actor, rule, { name, steps }) {
	const label = rule.label || rule.name || rule.text;
	const action = rule.name && rule.name !== label ? `${label} (${rule.name})` : label;
	const count = Math.abs(steps);
	const way = t(`spycraft.disposition.${steps < 0 ? "worsens" : "improves"}${count === 1 ? "One" : "Many"}`, { steps: count });
	const whom = rule.shiftTeam ? t("spycraft.disposition.towardTeam", { name: actor.name }) : actor.name;
	const parts = [
		t("spycraft.disposition.untargetedUsed", { name: actor.name, action, npc: name || t("spycraft.untargeted.theNpc") }),
		t("spycraft.disposition.untargetedShift", {
			whom, way,
			lasts: rule.shiftLasts === "scene" ? t("spycraft.disposition.untilScene") : rule.shiftLasts === "mission" ? t("spycraft.disposition.untilMission") : "",
			cap: rule.shiftCap && steps > 0 ? t("spycraft.disposition.noBetter", { grade: t(`spycraft.disposition.grades.${rule.shiftCap}`) }) : ""
		}),
		t("spycraft.disposition.untargetedGc")
	];
	return parts.join(" ");
}

/**
 * Roll whether an NPC joins a fight on its own (p459), toward whichever side
 * it feels most strongly about: the fight's combatants, or with none the
 * agents and the NPCs on its list. GM only; the card is whispered.
 * @param {Actor} npc
 */
export async function rollJoinCombat(npc) {
	if (!game.user.isGM || npc?.type !== "npc") return;
	if (npc.system.dispositionImmune) return warn("spycraft.disposition.villain", { name: npc.name });
	const fighting = game.combat?.combatants.map((combatant) => combatant.actor).filter((actor) => actor && actor.id !== npc.id) ?? [];
	const candidates = fighting.length ? [...new Map(fighting.map((actor) => [actor.id, actor])).values()] : dispositionTargets(npc);
	const grade = strongestDisposition(candidates.map((actor) => npc.system.dispositionToward(actor.id)));
	const toward = candidates.filter((actor) => npc.system.dispositionToward(actor.id) === grade).map((actor) => actor.name).join(", ");
	const roll = await new Roll("1d20").evaluate();
	// A foil's decision rolls take its modifier, −5 to +5 (p449).
	const result = roll.total + (npc.system.foil ?? 0);
	const joins = joinsCombat(grade, result);
	const key = joins ? "spycraft.disposition.joins" : "spycraft.disposition.staysOut";
	await postNote(npc, t(key, {
		name: npc.name,
		grade: t(`spycraft.disposition.grades.${grade}`),
		toward: toward || "—",
		target: DISPOSITIONS[grade].combat.join,
		roll: result
	}), { rolls: [roll], mode: "gm" });
}

/** Flag on the GC's card offering the join roll as a fight starts: {combat, npcs: [{uuid, name, rolled}]}. */
const JOIN_FLAG = "joinCombat";

/**
 * The NPCs on a fight's scene offered the roll to join it (p459; M144): every NPC token that isn't a combatant, a
 * villain, or dead or out of action, and that sees or hears one of the combatants as the map reader has it (with the
 * sight reading off, any does).
 * @param {Combat} combat
 * @returns {Promise<Actor[]>}
 */
async function joinCandidates(combat) {
	const scene = combat.scene ?? canvas.scene;
	if (!scene) return [];
	const { perceivesToken } = await import("./senses.js");
	const fighting = combat.combatants.contents.map((combatant) => combatant.token).filter(Boolean);
	const ids = new Set(fighting.map((token) => token.id));
	const seen = new Set();
	const listed = [];
	for (const token of scene.tokens.contents) {
		const npc = token.actor;
		if (npc?.type !== "npc" || seen.has(npc.uuid)) continue;
		const out = ["dead", "unconscious", "helpless"].some((id) => npc.statuses?.has(id)) || Boolean(npc.system.conditionEffects?.noActions);
		const offered = joinOffered({
			fighting: ids.has(token.id) || combat.combatants.some((combatant) => combatant.actor === npc),
			immune: Boolean(npc.system.dispositionImmune), out,
			perceives: fighting.some((other) => perceivesToken(token, other))
		});
		if (!offered) continue;
		seen.add(npc.uuid);
		listed.push(npc);
	}
	return listed;
}

/**
 * As a fight starts, the GC gets one card listing the NPCs on its scene who might join it, each with its roll (p459;
 * M144). GM only, on the client that starts it.
 * @param {Combat} combat
 * @returns {Promise<ChatMessage|null>}
 */
export async function offerJoinRolls(combat) {
	if (!game.user.isGM || !combat) return null;
	const npcs = await joinCandidates(combat);
	if (!npcs.length) return null;
	return postNote(null, t("spycraft.disposition.joinCard", { names: npcs.map((npc) => actorToken(npc)?.name ?? npc.name).join(", ") }), {
		mode: "gm", flags: { [JOIN_FLAG]: { combat: combat.id, npcs: npcs.map((npc) => ({ uuid: npc.uuid, name: actorToken(npc)?.name ?? npc.name, rolled: false })) } }
	});
}

/**
 * The join card's buttons, for the GC: each NPC not yet rolled for.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateJoinCard(message, html) {
	const state = flagState(message, JOIN_FLAG);
	if (!state || !game.user.isGM) return;
	const controls = state.npcs.filter((entry) => !entry.rolled).map((entry) => ({
		action: "join", icon: "fa-solid fa-dice-d20", label: t("spycraft.disposition.rollToJoin", { name: entry.name }), data: { uuid: entry.uuid }
	}));
	if (!controls.length) return;
	appendControls(html, controls, "joinCombat", async (button) => {
		const current = flagState(game.messages.get(message.id) ?? message, JOIN_FLAG);
		const entry = current?.npcs.find((npc) => npc.uuid === button.dataset.uuid);
		const npc = entry && !entry.rolled ? fromUuidSync(entry.uuid) : null;
		if (!npc) return null;
		await message.setFlag(SYSTEM_ID, JOIN_FLAG, { ...current, npcs: current.npcs.map((npc) => (npc === entry ? { ...npc, rolled: true } : npc)) });
		return rollJoinCombat(npc);
	});
}

/**
 * Question an NPC for what it knows of its masters (p461–462): the GC enters
 * the agents' Impress/Persuasion or Intimidate/Coercion result, the NPC rolls
 * its Competence or Sense Motive bonus against it, and the margin gives a
 * grade of Table 7.15's knowledge, no higher than the NPC's Competence grade,
 * and no higher than III unless it's a villain. A steadfast NPC never talks
 * (p453). GM only; the card is whispered.
 * @param {Actor} npc
 */
export async function questionNpc(npc) {
	if (!game.user.isGM || npc?.type !== "npc") return;
	if (npc.system.traits?.includes("steadfast")) {
		await postNote(npc, t("spycraft.snitch.steadfast", { name: npc.name }), { mode: "gm" });
		return;
	}
	const competence = npc.system.stats?.competence ?? 0;
	const senseMotive = npc.system.skills?.senseMotive?.bonuses?.wis ?? competence;
	// Or the GC decides it knows nothing, for 1 or 2 action dice (p461–462; M125); never a mastermind.
	const cost = silenceCost({ villain: npc.system.villain ?? "standard", special: Boolean(npc.system.special) });
	const nothing = cost == null ? "" : `<div class="form-group"><label>${t("spycraft.snitch.how")}</label><div class="form-fields"><select name="how">
				<option value="question">${t("spycraft.snitch.question")}</option>
				<option value="nothing">${t("spycraft.snitch.knowsNothing", { dice: cost })}</option>
			</select></div></div>`;
	const form = await spycraftDialog.input({
		window: { title: t("spycraft.snitch.title", { name: npc.name }), icon: "fa-solid fa-comment-dots" },
		content: `<p class="hint">${t("spycraft.snitch.hint")}</p>${nothing}
			<div class="form-group"><label>${t("spycraft.snitch.result")}</label><div class="form-fields"><input type="number" name="result" step="1" autofocus></div></div>
			<div class="form-group"><label>${t("spycraft.snitch.against")}</label><div class="form-fields"><select name="against">
				<option value="competence">${t("spycraft.snitch.competence", { bonus: competence })}</option>
				<option value="senseMotive">${t("spycraft.snitch.senseMotive", { bonus: senseMotive })}</option>
			</select></div></div>`,
		ok: { label: t("spycraft.snitch.roll"), icon: "fa-solid fa-dice-d20" }
	});
	if (form?.how === "nothing" && cost != null) {
		const { spendGcDice } = await import("./action-dice.js");
		if (!(await spendGcDice(cost))) return;
		await postNote(npc, t("spycraft.snitch.nothing", { name: npc.name, dice: cost }), { mode: "gm" });
		return;
	}
	if (!form || !Number.isFinite(Number(form.result)) || form.result === "") return;
	const bonus = form.against === "senseMotive" ? senseMotive : competence;
	const roll = await new Roll(`1d20 + ${bonus}`).evaluate();
	const margin = Number(form.result) - roll.total;
	const grade = snitchKnowledge({ margin, competence: npc.system.grades?.competence ?? 0, villain: npc.system.villain ?? "standard" });
	// Each grade of knowledge brings every lower grade's too (Table 7.15).
	const lines = Array.from({ length: grade }, (_, index) => t(`spycraft.snitch.knowledge.${index + 1}`));
	const text = grade
		? t("spycraft.snitch.talks", { name: npc.name, roll: roll.total, margin, grade })
		: t("spycraft.snitch.silent", { name: npc.name, roll: roll.total });
	await postCard(npc, await renderCard("snitch-card", { text, lines }), { rolls: [roll], mode: "gm" });
}
