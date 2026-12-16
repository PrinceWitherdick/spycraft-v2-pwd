import { MISSION_START_ORDER, registerMissionStart } from "./mission-steps.js";
import { postNote } from "../chat/cards.js";
import { commitCheckChange, recordCheckChange, registerCardAction, registerCardFields, rolledFromDialog } from "../chat/check-card.js";
import { personalShiftToward } from "../data-models/campaign-fields.js";
import { money, signed, t, warn } from "../i18n.js";
import {
	catchPhrase,
	featPurchase,
	levelsLeft,
	natureBonus,
	paranoidModifier,
	rangedDefenseBonus,
	revivalCost
} from "../rules/campaign-qualities.js";
import { HONORABLE } from "../rules/check-card.js";
import { findCheck } from "../rules/checks-table.js";
import { XP_BY_LEVEL } from "../rules/core-tables.js";
import { moveDisposition, personalDispositionCheck, shiftDisposition, shiftPersonal, triumphShift } from "../rules/disposition.js";
import { standingKey } from "../rules/mission.js";
import { SETTINGS, safeSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { adjustGcDice, playerAgents, refundRollerDice, spendGcDice, spendRollerDice } from "./action-dice.js";
import { activeCampaign } from "./campaign.js";
import { addStatus, removeStatuses } from "./conditions.js";
import { formDialog } from "./check.js";
import { changeDisposition, setDisposition, softenedShifts } from "./disposition.js";
import { diedInDramaticScene } from "./dramatic.js";
import { spycraftDialog } from "../dialogs.js";

/**
 * Campaign qualities and disposition rules in play (p99, p123, p408–410,
 * p460): what characters' natures, catch phrases and feats add to attacks and
 * checks; bloodbath's critical, a catch phrase, a Triumph's and a check's
 * disposition shifts, and an honorable bribe target from the check card;
 * bringing fallen agents back and buying feats with XP.
 */

/** Actor flag: the session in which the actor last used their catch phrase (p408). */
const CATCH_PHRASE_FLAG = "catchPhraseSession";

/** @returns {number} The session now, counted from Game Control's Start session. */
const currentSession = () => safeSetting(SETTINGS.session, 1);

/**
 * @param {Actor|null|undefined} actor
 * @returns {boolean} A player character or special NPC, whom several qualities single out.
 */
export const isPlayerOrSpecial = (actor) => actor?.type === "agent" || (actor?.type === "npc" && Boolean(actor.system.special));

/**
 * @param {Actor|null|undefined} actor
 * @returns {boolean} A player character or a villain, who have no disposition of their own (p460).
 */
export const takesPersonalShifts = (actor) => actor?.type === "agent" || (actor?.type === "npc" && Boolean(actor.system.dispositionImmune));

/**
 * @param {Actor} actor
 * @returns {number} A catch phrase's morale bonus while it lasts (p408), else 0.
 */
export function catchPhraseBonus(actor) {
	if (!actor?.statuses?.has("catchPhrase")) return 0;
	return catchPhrase(actor.system.attributes?.cha?.mod ?? 0, actor.system.careerLevel ?? 1).bonus;
}

/**
 * What the campaign adds to a character's Defense against one attack (p408–409):
 * gladiators' 1 per Melee and Unarmed Combat feat against ranged attacks, and
 * a catch phrase's morale bonus.
 * @param {Actor} target
 * @param {object} options
 * @param {boolean} options.ranged
 * @returns {number}
 */
export function campaignDefense(target, { ranged }) {
	if (!target || !["agent", "npc"].includes(target.type)) return 0;
	const trees = target.items.filter((item) => item.type === "feat").map((item) => item.system.tree);
	return (ranged ? rangedDefenseBonus(activeCampaign(), trees) : 0) + catchPhraseBonus(target);
}

/**
 * Black and white's +2 against a character of the other nature (p408).
 * @param {Actor} actor
 * @param {Actor|null|undefined} target
 * @returns {number}
 */
export const natureModifier = (actor, target) => natureBonus(activeCampaign(), actor?.system.nature ?? "", target?.system?.nature ?? "");

/**
 * The campaign's own modifiers with a skill check (p408–410): black and white
 * against the target, a catch phrase's morale with Resist checks, and paranoid.
 * @param {Actor} actor
 * @param {Actor|null} target
 * @param {object} check
 * @param {string} check.skill
 * @param {string|null} check.check
 * @param {boolean} [check.surprise=false] Made to find who gets the surprise round.
 * @returns {{type?: string, value: number}[]}
 */
export function checkCampaignModifiers(actor, target, { skill, check, surprise = false }) {
	const campaign = activeCampaign();
	const resist = /^resist/.test(check ?? "");
	return [
		{ value: natureModifier(actor, target) },
		{ type: "morale", value: resist ? catchPhraseBonus(actor) : 0 },
		{ type: "morale", value: paranoidModifier(campaign, { skill, check, surprise, player: isPlayerOrSpecial(actor) }) }
	].filter((modifier) => modifier.value);
}

/**
 * How a check aimed at a player character or villain fares after shifts
 * toward the roller (p460).
 * @param {Actor} roller
 * @param {Actor|null} target
 * @param {string} skill
 * @param {string|null} check
 * @returns {ReturnType<typeof personalDispositionCheck>}
 */
export function personalFor(roller, target, skill, check) {
	if (!takesPersonalShifts(target) || target === roller) return null;
	return personalDispositionCheck(skill, check, personalShiftToward(target.system, roller.id));
}

/**
 * Shift a player character's or villain's standing toward another character
 * one step (p460). GM only.
 * @param {Actor} target
 * @param {string} actorId Who the shift favors or harms.
 * @param {number} steps Positive for better; only its sign counts.
 * @returns {Promise<number|null>} The new level, or null if nothing changed.
 */
export async function shiftPersonalDisposition(target, actorId, steps) {
	if (!game.user.isGM || !takesPersonalShifts(target)) return null;
	const entries = foundry.utils.deepClone(target.system._source.personalShifts ?? []);
	const index = entries.findIndex((entry) => entry.actor === actorId);
	const before = index >= 0 ? entries[index].level : 0;
	const level = shiftPersonal(before, steps);
	if (level === before) return null;
	if (index >= 0) entries[index] = { actor: actorId, level };
	else entries.push({ actor: actorId, level });
	await target.update({ "system.personalShifts": entries.filter((entry) => entry.level !== 0) });
	return level;
}

/**
 * Move an NPC's disposition toward an agent by some grades, within the
 * mission's limit (p459); `temporary` marks grades lost when the mission ends.
 * @param {Actor} npc
 * @param {Actor} agent
 * @param {number} steps
 * @param {object} [options]
 * @param {boolean} [options.temporary=false]
 * @param {boolean} [options.triumph=false] Record this session's Triumph shift (p99).
 * @returns {Promise<boolean>}
 */
async function shiftNpcToward(npc, agent, steps, { temporary = false, triumph = false } = {}) {
	let moved = 0;
	await changeDisposition(npc, agent.id, (entry) => {
		const result = moveDisposition(entry, { steps, lasts: temporary ? "mission" : null });
		if (result.limited) warn("spycraft.disposition.limited", { name: npc.name });
		moved = result.moved;
		if (!moved && !triumph) return null;
		return triumph ? { ...result.entry, triumphSession: currentSession() } : result.entry;
	});
	return moved !== 0;
}

/**
 * The GM's disposition shift from a check card (p457–460): toward the roller,
 * an NPC's grade moves; a player character's or villain's standing moves a step.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function onShiftDisposition(message, state) {
	const roller = fromUuidSync(state.actor);
	const target = fromUuidSync(state.target?.uuid);
	if (!roller || !target) return warn("spycraft.check.gone");
	const form = await formDialog("disposition-shift", {
		name: target.name,
		roller: roller.name,
		stepOptions: [2, 1, -1, -2].map((steps) => ({ value: steps, label: t("spycraft.disposition.shiftSteps", { steps: signed(steps) }) })),
		personal: takesPersonalShifts(target)
	}, t("spycraft.disposition.shiftTitle"), { label: t("spycraft.disposition.shift"), icon: "fa-solid fa-heart-pulse", okIcon: "fa-solid fa-heart-pulse" });
	if (!form) return;
	const steps = Math.trunc(Number(form.steps)) || 0;
	if (!steps) return;
	// A worsening toward someone whose rules soften it shifts less, and from Level 8 lasts only the mission (No Hard
	// Feelings, p69, p79; F-222).
	const [shift] = softenedShifts([{ steps, lasts: null }], roller);
	if (shift.steps !== steps || shift.lasts) {
		await postNote(target, t("spycraft.disposition.softened", { name: roller.name, steps: signed(shift.steps) }), { mode: "gm" });
	}
	if (!shift.steps) return;
	if (takesPersonalShifts(target)) {
		const level = await shiftPersonalDisposition(target, roller.id, shift.steps);
		if (level !== null) await postNote(target, t("spycraft.disposition.personalShifted", { name: target.name, roller: roller.name, level: signed(level) }), { mode: "gm" });
		return;
	}
	if (target.type !== "npc" || roller.type !== "agent") return warn("spycraft.disposition.onlyTowardAgents");
	await setDisposition(target, roller.id, shiftDisposition({
		grade: target.system.dispositionToward(roller.id), steps: shift.steps
	}).grade, { lasts: shift.lasts });
}

/**
 * A Triumph moves those who saw it toward its scorer (p99): the GM selects
 * the witnesses' tokens first.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function onTriumphDispositions(message, state) {
	const roller = fromUuidSync(state.actor);
	if (roller?.type !== "agent") return warn("spycraft.disposition.triumphAgentsOnly");
	const witnesses = (canvas.tokens?.controlled ?? []).map((token) => token.actor).filter((actor) => actor?.type === "npc" && actor !== roller);
	if (!witnesses.length) return warn("spycraft.disposition.selectWitnesses");
	if (!(await commitCheckChange(message, { type: "triumphDispositions" }))) return warn("spycraft.check.changeRefused");
	const lines = [];
	for (const npc of witnesses) {
		const entry = npc.system.dispositions.find((row) => row.actor === roller.id);
		const shift = triumphShift({
			special: Boolean(npc.system.special),
			villain: Boolean(npc.system.dispositionImmune),
			shiftedThisSession: entry?.triumphSession === currentSession()
		});
		if (!shift) continue;
		if (shift.kind === "personal") {
			if ((await shiftPersonalDisposition(npc, roller.id, shift.steps)) !== null) lines.push(npc.name);
		} else if (await shiftNpcToward(npc, roller, shift.steps, { temporary: true, triumph: Boolean(npc.system.special) })) {
			lines.push(npc.name);
		}
	}
	await postNote(roller, t("spycraft.disposition.triumphShifted", { name: roller.name, witnesses: lines.join(", ") || "—" }), { mode: "gm" });
}

/**
 * Pay 1 die to keep bloodbath's automatic critical from happening (p408).
 * @param {ChatMessage} message
 * @param {object} state
 */
async function onDeclineCritical(message, state) {
	const actor = fromUuidSync(state.actor);
	if (!actor) return warn("spycraft.check.gone");
	const spent = await spendRollerDice(actor, 1);
	if (spent === false) return;
	if (!(await recordCheckChange(message, { type: "declineCritical" }))) {
		warn("spycraft.check.changeRefused");
		await refundRollerDice(actor, spent);
	}
}

/**
 * Utter the catch phrase (p408): once a session, on a threat, a morale bonus
 * to Defense and Resist checks for half the Career Level in rounds.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function onCatchPhrase(message, state) {
	const actor = fromUuidSync(state.actor);
	if (!actor?.isOwner) return warn("spycraft.check.gone");
	const session = currentSession();
	if (actor.getFlag(SYSTEM_ID, CATCH_PHRASE_FLAG) === session) return warn("spycraft.campaign.catchPhraseUsed", { name: actor.name });
	if (!(await recordCheckChange(message, { type: "catchPhrase" }))) return warn("spycraft.check.changeRefused");
	await actor.setFlag(SYSTEM_ID, CATCH_PHRASE_FLAG, session);
	await removeStatuses(actor, ["catchPhrase"]);
	await addStatus(actor, "catchPhrase", { rounds: state.catchPhrase.rounds, prompter: actor });
	await postNote(actor, t("spycraft.campaign.catchPhraseSaid", {
		name: actor.name, bonus: signed(state.catchPhrase.bonus), rounds: state.catchPhrase.rounds
	}));
}

/**
 * Make a bribe's target honorable (p123): the GC spends 1 die for a special
 * character or 2 for a standard one. Not under corrupt (p408), which never
 * offers it.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function onHonorable(message, state) {
	const target = fromUuidSync(state.target?.uuid);
	if (!target) return warn("spycraft.check.gone");
	if (!(await spendGcDice(state.honorable.dice))) return;
	if (!(await commitCheckChange(message, { type: "honorable" }))) {
		warn("spycraft.check.changeRefused");
		return adjustGcDice(state.honorable.dice);
	}
	if (target.type === "npc") await target.update({ "system.honorable": true });
}

/**
 * What a check card offers a bribe aimed at an NPC (p123): the price to make
 * it honorable, or that it already is. Nothing under corrupt (p408).
 * @param {Actor|null} target
 * @param {string|null} check
 * @returns {{dice: number, applied?: boolean}|null}
 */
export function honorableOffer(target, check) {
	if (check !== "bribe" || target?.type !== "npc") return null;
	if (target.system.honorable) return { dice: 0, applied: true };
	if (!activeCampaign().honorableBribes) return null;
	return { dice: target.system.special ? HONORABLE.dice.special : HONORABLE.dice.standard };
}

/**
 * Bring back agents who died in a standard scene (p410): at a new mission's
 * start, for 200 Reputation or $10,000,000 each, the GM confirming. Those
 * who died in a dramatic scene stay dead (p426).
 */
export async function reviveFallen() {
	if (!game.user.isGM) return;
	const campaign = activeCampaign();
	if (!campaign.revival) return;
	for (const actor of playerAgents().filter((agent) => agent.statuses.has("dead"))) {
		if (diedInDramaticScene(actor)) {
			await postNote(actor, t("spycraft.campaign.reviveDramatic", { name: actor.name }), { mode: "gm" });
			continue;
		}
		await reviveAgent(actor, campaign);
	}
}

/**
 * Bring one dead agent back under revolving door, for its price, the GM confirming (p410): at a new mission's start,
 * or with Guts 2d10 rounds into the next dramatic scene (p176; module/actions/endurance.js).
 * @param {Actor} actor
 * @param {object} [campaign] activeCampaign()'s.
 * @returns {Promise<boolean>} Whether they came back.
 */
export async function reviveAgent(actor, campaign = activeCampaign()) {
	if (!game.user.isGM || !campaign.revival || !actor.statuses.has("dead")) return false;
	const key = standingKey(actor.system.allegiance);
	const cost = revivalCost(campaign, key);
	const price = key === "reputation" ? t("spycraft.mission.reputationValue", { value: signed(-cost) })
		: t("spycraft.mission.netWorthValue", { value: signed(-cost, money) });
	const confirmed = await spycraftDialog.confirm({
		window: { title: t("spycraft.campaign.revive") },
		content: `<p>${t("spycraft.campaign.reviveConfirm", { name: foundry.utils.escapeHTML(actor.name), price })}</p>`
	});
	if (!confirmed) return false;
	await actor.update({
		[`system.${key}`]: actor.system[key] - cost,
		"system.vitality.damage": 0,
		"system.wounds.damage": 0,
		"system.stress": 0,
		"system.subdual": 0
	});
	await removeStatuses(actor, ["dead", "dying", "unconscious", "bleeding"]);
	await postNote(actor, t("spycraft.campaign.revived", { name: actor.name, price }));
	return true;
}

/** Cakewalk's picks last a mission (p408): a new one starts with none. GM only. */
export async function clearCakewalkPicks() {
	if (!game.user.isGM) return;
	const updates = playerAgents().filter((actor) => actor.system.cakewalkChecks?.size).map((actor) => ({ _id: actor.id, "system.cakewalkChecks": [] }));
	if (updates.length) await Actor.implementation.updateDocuments(updates);
}

/**
 * Buy a feat with XP at a mission's end (p409): 1,000 XP a Career Level, not
 * dropping below what the level needs. The feat itself is then added to the
 * sheet as usual.
 * @param {Actor} actor
 * @returns {Promise<boolean>}
 */
export async function buyFeat(actor) {
	if (actor?.type !== "agent" || !actor.isOwner) return false;
	const campaign = activeCampaign();
	const careerLevel = actor.system.careerLevel;
	const levelXp = Math.floor((XP_BY_LEVEL[careerLevel] ?? 0) * campaign.xpScale);
	const { cost, allowed } = featPurchase(campaign, { xp: actor.system.xp, careerLevel, levelXp });
	if (!allowed) {
		warn("spycraft.campaign.featPurchaseRefused", { cost });
		return false;
	}
	const confirmed = await spycraftDialog.confirm({
		window: { title: t("spycraft.campaign.buyFeat") },
		content: `<p>${t("spycraft.campaign.buyFeatConfirm", { cost: cost.toLocaleString(game.i18n.lang) })}</p>`
	});
	if (!confirmed) return false;
	await actor.update({ "system.xp": actor.system.xp - cost, "system.purchasedFeats": actor.system.purchasedFeats + 1 });
	await postNote(actor, t("spycraft.campaign.featBought", { name: actor.name, cost: cost.toLocaleString(game.i18n.lang) }));
	return true;
}

/**
 * Whether an agent may take another level now (p29, p409): only 1 between
 * missions, or 2 under fast growth. The GM may go past it.
 * @param {Actor} actor
 * @returns {boolean}
 */
export function mayGainLevel(actor) {
	const left = levelsLeft(activeCampaign(), actor.system.careerLevel, actor.system.missionLevel ?? null);
	if (left > 0) return true;
	if (game.user.isGM) {
		ui.notifications.info(t("spycraft.campaign.levelPastLimit", { count: activeCampaign().levelsBetweenMissions }));
		return true;
	}
	warn("spycraft.warnings.levelsBetweenMissions", { count: activeCampaign().levelsBetweenMissions });
	return false;
}

/**
 * Roll a class's vitality die for a Career Level, into the chat log (p61).
 * @param {Actor} actor
 * @param {{name: string, system: {vitalityDie: number}}} cls The class, or its data.
 * @param {number} careerLevel
 * @returns {Promise<number>}
 */
export async function rollVitality(actor, cls, careerLevel) {
	const roll = await new Roll(`1d${cls.system.vitalityDie}`).evaluate();
	await roll.toMessage({
		speaker: ChatMessage.getSpeaker({ actor }),
		flavor: t("spycraft.agent.vitalityRoll", { name: cls.name, level: careerLevel })
	});
	return roll.total;
}

/**
 * The card state for a catch phrase, when the roller may utter one (p408).
 * @param {Actor} actor
 * @returns {{bonus: number, rounds: number}|null}
 */
export function catchPhraseOffer(actor) {
	if (!activeCampaign().catchPhrase || !isPlayerOrSpecial(actor)) return null;
	if (actor.getFlag(SYSTEM_ID, CATCH_PHRASE_FLAG) === currentSession()) return null;
	return catchPhrase(actor.system.attributes?.cha?.mod ?? 0, actor.system.careerLevel ?? 1);
}

/**
 * How many more or fewer Challenges a Complex Task started from a check needs (registerCardFields): speed-frame and
 * thriller change it (p101, p410), and the roller's rules may cut it too (Forensic Genius, p211). A task card counts it;
 * a check made for a task already under way changes nothing.
 * @param {Actor} _actor
 * @param {object} state
 * @param {import("../chat/check-card.js").CardFieldContext} context
 * @returns {{complexShift?: number, complexRuleShift?: {change: number, names: string}}}
 */
function complexShiftField(_actor, state, context) {
	if (!rolledFromDialog(context) || state.complexTask || !state.check || !findCheck(state.skill, state.check)?.complex) return {};
	const campaign = activeCampaign();
	const cut = Number(context.featRules.effects.taskChallenges) || 0;
	// The campaign's change and the rules' each named apart: Tracking Mastery's −1 is the feat's (p209; F-103).
	const names = [...new Set((context.featRules.applied ?? []).filter((rule) => rule.key === "taskChallenges").map((rule) => rule.name))];
	return {
		...(campaign.complexChallenges ? { complexShift: campaign.complexChallenges } : {}),
		...(cut ? { complexRuleShift: { change: cut, names: names.join(", ") } } : {})
	};
}

/** Called during init. */
export function registerCampaignPlay() {
	// Revolving door brings the fallen back, and cakewalk's picks are made afresh each Intel Phase (p408, p410).
	registerMissionStart(async () => {
		await reviveFallen();
		await clearCakewalkPicks();
	}, { order: MISSION_START_ORDER.revive });
	registerCardFields(complexShiftField);
	registerCardAction("declineCritical", {
		icon: "fa-solid fa-hand",
		label: () => t("spycraft.campaign.declineCritical"),
		run: onDeclineCritical
	});
	registerCardAction("catchPhrase", {
		icon: "fa-solid fa-bullhorn",
		label: (state) => t("spycraft.campaign.catchPhrase", { bonus: signed(state.catchPhrase?.bonus ?? 1) }),
		run: onCatchPhrase
	});
	registerCardAction("shiftDisposition", {
		icon: "fa-solid fa-heart-pulse",
		label: () => t("spycraft.disposition.shift"),
		run: onShiftDisposition
	});
	registerCardAction("triumphDispositions", {
		icon: "fa-solid fa-trophy",
		label: () => t("spycraft.disposition.triumphShift"),
		run: onTriumphDispositions
	});
	registerCardAction("honorable", {
		icon: "fa-solid fa-scale-balanced",
		label: (state) => t("spycraft.campaign.honorable", { dice: state.honorable?.dice ?? 0 }),
		run: onHonorable
	});
}

