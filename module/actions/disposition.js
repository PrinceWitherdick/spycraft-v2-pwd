import { postCard, postNote, renderCard } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import {
	DISPOSITIONS,
	dispositionCheck,
	dispositionOrNeutral,
	dispositionSteps,
	endSceneDisposition,
	joinsCombat,
	moveDisposition,
	newMissionDisposition,
	snitchKnowledge,
	strongestDisposition
} from "../rules/disposition.js";
import { playerAgents } from "./action-dice.js";
import { activeCampaign } from "./campaign.js";

/**
 * Disposition in play (p459–460): each NPC's feeling toward each agent lives
 * on the NPC (`system.dispositions`), and checks an agent aims at a targeted
 * NPC pick up its Intimacy or Fondness modifiers.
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
export async function setDisposition(npc, agentId, grade, { force = false, lasts = null } = {}) {
	if (!npc?.isOwner || npc.type !== "npc") return null;
	const target = dispositionOrNeutral(grade);
	const written = await changeDisposition(npc, agentId, (entry) => {
		const result = moveDisposition(entry, force ? { to: target, lasts } : { steps: dispositionSteps(entry.grade, target), lasts });
		if (result.limited) warn("spycraft.disposition.limited", { name: npc.name });
		return result.moved ? result.entry : null;
	});
	return written?.grade ?? null;
}

/**
 * Change an NPC's disposition entry toward someone, starting one at their grade now if there's none.
 * @param {Actor} npc
 * @param {string} actorId
 * @param {(entry: object) => object|null} change Given a copy of the entry, returns the entry to write, or null for none.
 * @returns {Promise<object|null>} The entry written.
 */
export async function changeDisposition(npc, actorId, change) {
	const entries = foundry.utils.deepClone(npc.system._source.dispositions ?? []);
	const index = entries.findIndex((entry) => entry.actor === actorId);
	const next = change(index >= 0 ? entries[index] : { actor: actorId, grade: npc.system.dispositionToward(actorId), start: "" });
	if (!next) return null;
	if (index >= 0) entries[index] = next;
	else entries.push(next);
	await npc.update({ "system.dispositions": entries });
	return next;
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
	const actor = game.user.targets.first()?.actor;
	return actor?.type === "npc" ? actor : null;
}

/**
 * What a targeted NPC's disposition does to an agent's check (p459), with
 * diplomatic's +1 (p408). Nothing against a villain, or for anyone but an agent.
 * @param {Actor} roller
 * @param {Actor|null} npc
 * @param {string} skill
 * @param {string|null} check
 * @returns {{name: string, grade: string, modifier: number, threat: number, error: number, column: string}|null}
 */
export function dispositionFor(roller, npc, skill, check) {
	if (roller?.type !== "agent" || !npc || npc.system.dispositionImmune) return null;
	const grade = npc.system.dispositionToward(roller.id);
	const effect = dispositionCheck(skill, check, grade, { bonus: activeCampaign().dispositionBonus });
	return effect ? { ...effect, name: npc.name, grade } : null;
}

/**
 * Roll whether an NPC joins a fight on its own (p459), toward whichever agent
 * it feels most strongly about. GM only; the card is whispered.
 * @param {Actor} npc
 */
export async function rollJoinCombat(npc) {
	if (!game.user.isGM || npc?.type !== "npc") return;
	if (npc.system.dispositionImmune) return warn("spycraft.disposition.villain", { name: npc.name });
	const agents = playerAgents();
	const grade = strongestDisposition(agents.map((agent) => npc.system.dispositionToward(agent.id)));
	const toward = agents.filter((agent) => npc.system.dispositionToward(agent.id) === grade).map((agent) => agent.name).join(", ");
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
	const form = await foundry.applications.api.DialogV2.input({
		window: { title: t("spycraft.snitch.title", { name: npc.name }), icon: "fa-solid fa-comment-dots" },
		classes: ["spycraft", "spycraft-dialog"],
		content: `<p class="hint">${t("spycraft.snitch.hint")}</p>
			<div class="form-group"><label>${t("spycraft.snitch.result")}</label><div class="form-fields"><input type="number" name="result" step="1" autofocus></div></div>
			<div class="form-group"><label>${t("spycraft.snitch.against")}</label><div class="form-fields"><select name="against">
				<option value="competence">${t("spycraft.snitch.competence", { bonus: competence })}</option>
				<option value="senseMotive">${t("spycraft.snitch.senseMotive", { bonus: senseMotive })}</option>
			</select></div></div>`,
		ok: { label: t("spycraft.snitch.roll"), icon: "fa-solid fa-dice-d20" }
	});
	if (!form || !Number.isFinite(Number(form.result)) || form.result === "") return;
	const bonus = form.against === "senseMotive" ? senseMotive : competence;
	const roll = await new Roll(`1d20 + ${bonus}`).evaluate();
	const margin = Number(form.result) - roll.total;
	const grade = snitchKnowledge({ margin, competence: npc.system.grades?.competence ?? 0, villain: Boolean(npc.system.villain) });
	// Each grade of knowledge brings every lower grade's too (Table 7.15).
	const lines = Array.from({ length: grade }, (_, index) => t(`spycraft.snitch.knowledge.${index + 1}`));
	const text = grade
		? t("spycraft.snitch.talks", { name: npc.name, roll: roll.total, margin, grade })
		: t("spycraft.snitch.silent", { name: npc.name, roll: roll.total });
	await postCard(npc, await renderCard("snitch-card", { text, lines }), { rolls: [roll], mode: "gm" });
}
