import { packEntries } from "../apps/pack-entries.js";
import { postNote } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { queueSubplotCard, subplotCardUpdate } from "../chat/task-card.js";
import { money, signed, t, unitText, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { standingKey } from "../rules/mission.js";
import {
	DEBT,
	SAVES_TO_COMPLETE,
	SAVE_RANGES,
	SUBPLOT_KINDS,
	activationDice,
	completesAtAward,
	debtCollectors,
	debtOwed,
	discreditedCharged,
	discreditedDrop,
	nemesisTier,
	subplotDc,
	subplotProgress,
	subplotSaveCount,
	subplotSaveFailure,
	surpriseDice,
	subplotThreatLevel
} from "../rules/subplots.js";
import { caliberNumeral } from "../rules/wealth.js";
import { SYSTEM_ID } from "../system-id.js";
import { adjustGcDice, playerAgents, spendGcDice } from "./action-dice.js";
import { activeCampaign } from "./campaign.js";
import { cashOf } from "./cash.js";
import { missionEpoch } from "./check-results.js";
import { askNumber, formDialog } from "./check.js";
import { npcFolderId, sampleNpc } from "./companions.js";
import { durationOf, gainConditionOn } from "./conditions.js";
import { applyDamage, registerSaveConsequence } from "./damage.js";
import { standingAmount } from "./gear.js";
import { rollSave } from "./save.js";
import { actorToken } from "./scene.js";
import { currentThreatLevel } from "./threat-level.js";

/**
 * Subplots in play, past activating them and their Challenges (p55–61):
 * - Compulsion and Fear: a Will save each time the focus turns up, the first in a mission activating the Subplot for
 *   the GC's die. Its card counts toward the 10 needed, a critical success makes the character immune for the
 *   mission, and the card's Apply frightens or terrifies (Fear) or holds the character to the focus (Compulsion).
 * - Debt: 2d4 stress at each scene's end while active, the collectors the GC sends, and completion at the Award
 *   when the cash on hand covers it.
 * - Discredited: the Reputation or Net Worth lost when it's gained, and completion at the Award once it's back.
 * - Wanted, Nemesis and Impending Doom: activating one posts the GC its free Wanted event or its Surprise Chase and
 *   Combat dice (module/actions/events.js), and the GC makes the nemesis from the sample special NPCs at his Tier.
 */

/** Part of a save card's state naming the Compulsion or Fear it's against: {subplot}. */
const SAVE_LINK = "subplotSave";

/** Flag on an effect that holds a character to a Compulsion's focus, and on an NPC a Subplot brought: {subplot}. */
const SUBPLOT_FLAG = "subplot";

/** The world folder for the NPCs Subplots bring. */
const FOLDER = "Subplots";

/** The sample NPC a Debt's collectors are made from (p57). */
const THUG = "Thug";

/** The icon on a compelled character's effect. */
const COMPELLED_ICON = "icons/svg/target.svg";

/**
 * A Subplot's Threat Level this mission (p55–58).
 * @param {Item} item
 * @returns {number}
 */
const threatOf = (item) => subplotThreatLevel({
	threatLevel: currentThreatLevel(), raise: item.system.raise, crossroads: item.system.crossroads, finale: item.system.finale
});

/** @param {Item} item @returns {string} What the Subplot's kind does with it. */
const progressOf = (item) => SUBPLOT_KINDS[item.system.kind]?.progress ?? "";

/* -------------------------------------------- */
/*  Compulsion and Fear                          */
/* -------------------------------------------- */

/**
 * Roll the Will save a Compulsion or Fear calls for as its focus turns up (p56–57), against 10 + its Threat Level.
 * It threatens on a 20 and errs on a 1, as its critical results need. Not once the character is immune.
 * @param {Item} item
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollSubplotSave(item) {
	const actor = item.parent;
	if (item.system.immune) {
		warn("spycraft.subplot.immune", { name: actor.name, subplot: item.name });
		return null;
	}
	return rollSave(actor, "will", {
		dc: subplotDc(item.system.kind, threatOf(item)),
		reason: t("spycraft.subplot.saveReason", { name: item.name }),
		consequence: { type: "subplot", subplot: item.uuid, kind: item.system.kind, focus: item.system.details || item.name },
		cardExtra: { ...SAVE_RANGES, noCriticals: false, [SAVE_LINK]: { subplot: item.uuid } }
	});
}

/**
 * Work a save card out for its Subplot after any earlier card for the same Subplot (module/chat/task-card.js).
 * @param {ChatMessage} message
 * @param {boolean} [deleted=false]
 * @returns {Promise<void>}
 */
const queueSubplotSave = (message, deleted = false) => queueSubplotCard(cardState(message)?.[SAVE_LINK]?.subplot, () => syncSubplotSave(message, deleted));

/**
 * A Compulsion or Fear save card moves the Subplot's count by the difference it makes now (p56–57): a success
 * counts 1 of the 10, a critical success makes the character immune until the mission ends, and deleting the card
 * takes both back. The first save of a mission means the focus turned up, so it activates the Subplot for the GC's
 * die; deleting that save takes the activation back too. Active GM only.
 * @param {ChatMessage} message
 * @param {boolean} [deleted=false]
 */
async function syncSubplotSave(message, deleted = false) {
	const state = cardState(message);
	const link = state?.[SAVE_LINK];
	if (!link?.subplot) return;
	const subplot = fromUuidSync(link.subplot);
	if (subplot?.type !== "subplot") return;
	const system = subplot.system;
	const recorded = system.challengeCards.find((entry) => entry.card === message.id);
	if (deleted && !recorded) return;
	const count = deleted ? { counts: 0, immune: false } : subplotSaveCount(cardOutcome(state));
	const update = {};
	const agent = subplot.parent?.name ?? "";
	const activating = !deleted && !recorded && !system.active && system.open;
	if (activating) {
		Object.assign(update, { "system.active": true, "system.missionsActive": system.missionsActive + 1 });
		const dice = activationDice(system.raise);
		await adjustGcDice(dice);
		await postNote(null, t("spycraft.subplot.encountered", { name: subplot.name, agent, dice }), { mode: "gm" });
	}
	// Deleting the save that activated it this mission takes the activation and the GC's dice back.
	if (deleted && recorded.activated && system.active && (state.missionCount ?? missionEpoch()) === missionEpoch()) {
		Object.assign(update, { "system.active": false, "system.missionsActive": Math.max(0, system.missionsActive - 1) });
		const dice = activationDice(system.raise);
		await adjustGcDice(-dice);
		await postNote(null, t("spycraft.subplot.encounterUndone", { name: subplot.name, agent, dice }), { mode: "gm" });
	}
	if (!recorded || deleted || count.counts !== recorded.delta || count.immune !== recorded.immune) {
		Object.assign(update, subplotCardUpdate(system, message.id, {
			after: count.counts, need: SAVES_TO_COMPLETE, deleted, entry: { immune: count.immune, activated: activating || Boolean(recorded?.activated) }
		}));
		if (count.immune !== Boolean(recorded?.immune)) update["system.immune"] = count.immune;
	}
	// The agent may have been deleted while the dice and the note were dealt with, as when a card and its agent are
	// cleared away together: then there's no Subplot left to update.
	if (!foundry.utils.isEmpty(update) && fromUuidSync(link.subplot)) await subplot.update(update);
}

/**
 * The save card's Apply for a failed Compulsion or Fear save (p56–57): Fear frightens, or terrifies on a critical
 * failure; a Compulsion holds the character to its focus for the rounds the save missed by, or minutes.
 * @param {Actor} actor
 * @param {{kind: string, subplot: string, focus: string}} consequence
 * @param {{margin: number, message: ChatMessage, lines: string[]}} context
 */
async function resolveSubplotSave(actor, consequence, { margin, message, lines }) {
	const outcome = cardOutcome(cardState(message));
	const failure = subplotSaveFailure(consequence.kind, { margin, criticalFailure: outcome.criticalFailure });
	if (failure.condition) {
		const added = await gainConditionOn(actor, failure.condition);
		lines.push(...added.map((id) => t("spycraft.damage.nowCondition", { condition: t(`spycraft.conditions.${id}`) })));
	}
	if (failure.compelled) {
		await compel(actor, consequence, failure.compelled);
		lines.push(t("spycraft.subplot.compelled", {
			name: actor.name, focus: consequence.focus, time: unitText(failure.compelled.count, failure.compelled.unit)
		}));
	}
}

/**
 * Hold a character to a Compulsion's focus (p57): an effect for the rounds or minutes, which Foundry ends as they
 * pass, saying they act only for the focus and take twice as long doing it.
 * @param {Actor} actor
 * @param {{subplot: string, focus: string}} consequence
 * @param {{count: number, unit: "round"|"minute"}} compelled
 */
async function compel(actor, consequence, { count, unit }) {
	await actor.createEmbeddedDocuments("ActiveEffect", [{
		name: t("spycraft.subplot.compelledEffect", { focus: consequence.focus }),
		img: COMPELLED_ICON,
		description: t("spycraft.subplot.compelledText", { focus: consequence.focus }),
		duration: durationOf(count, `${unit}s`),
		start: foundry.documents.ActiveEffect.implementation.getEffectStart(),
		flags: { [SYSTEM_ID]: { [SUBPLOT_FLAG]: { subplot: consequence.subplot } } }
	}]);
}

/* -------------------------------------------- */
/*  Debt                                         */
/* -------------------------------------------- */

/**
 * @param {Actor} actor
 * @param {string} progress How the kinds wanted progress (SUBPLOT_KINDS).
 * @returns {Item[]} The agent's open Subplots that are active this mission, of those kinds.
 */
const activeOf = (actor, progress) => actor.items.filter((item) => item.type === "subplot" && item.system.active && item.system.open
	&& progressOf(item) === progress);

/**
 * The scene's end for Subplots (p57): each active Debt's collectors deal 2d4 stress. GM only.
 */
export async function endSceneSubplots() {
	if (!game.user.isGM) return;
	for (const actor of playerAgents()) {
		for (const item of activeOf(actor, "debt")) {
			const roll = await new Roll(DEBT.stress).evaluate();
			const reason = t("spycraft.subplot.harassment", { name: item.name });
			await applyDamage(actor, { amounts: [roll.total], types: ["stress"], ignoreDr: true, reason });
			await postNote(actor, t("spycraft.subplot.harassed", { name: actor.name, subplot: item.name, stress: roll.total }), { mode: "gm", rolls: [roll] });
		}
	}
}

/**
 * Send a Debt's collectors to "check in" (p57): 2 Tier II thugs, more or higher for the GC's dice (no more than 4).
 * They're made from the sample thug, beside the agent if they're on the scene. GM only.
 * @param {Item} item
 * @returns {Promise<Actor|null>}
 */
export async function sendCollectors(item) {
	if (!game.user.isGM) return null;
	const title = t("spycraft.subplot.collectors");
	const form = await formDialog("debt-collectors", {
		hint: t("spycraft.subplot.collectorsHint", { name: item.parent.name, owed: money(debtFor(item.parent)) }),
		moreMax: DEBT.maxThugs - DEBT.thugs,
		tierMax: DEBT.maxTier - DEBT.tier
	}, title, { label: title, icon: "fa-solid fa-hand-fist", okIcon: "fa-solid fa-hand-fist", width: 420 });
	if (!form) return null;
	const party = debtCollectors({ moreThugs: form.moreThugs, higherTier: form.higherTier });
	if (!party.allowed) {
		warn("spycraft.subplot.collectorsDice", { max: DEBT.maxDice });
		return null;
	}
	if (party.dice && !(await spendGcDice(party.dice))) return null;
	const actor = await makeNpc({ npc: THUG, name: t("spycraft.subplot.collectorName", { name: item.parent.name }), tier: party.tier, item, count: party.count });
	if (!actor) return null;
	await postNote(item.parent, t("spycraft.subplot.collectorsSent", {
		count: party.count, tier: caliberNumeral(party.tier), name: item.parent.name, dice: party.dice
	}), { mode: "gm" });
	return actor;
}

/** @param {Actor} actor @returns {number} What a Debt Subplot's agent owes (p57). */
const debtFor = (actor) => debtOwed(actor.system.careerLevel, activeCampaign().money);

/* -------------------------------------------- */
/*  The NPCs Subplots bring                      */
/* -------------------------------------------- */


/**
 * Make an NPC a Subplot brings from the npcs compendium's sample, at a Tier, and put its tokens beside the Subplot's
 * agent if they're on the scene the GC is viewing. GM only.
 * @param {object} input
 * @param {string} input.npc   The sample's name or UUID.
 * @param {string} input.name
 * @param {number} input.tier
 * @param {Item} input.item    The Subplot.
 * @param {number} [input.count=0] Tokens to place; 0 places none.
 * @returns {Promise<Actor|null>}
 */
async function makeNpc({ npc, name, tier, item, count = 0 }) {
	const sample = await sampleNpc(npc);
	if (!sample) {
		warn("spycraft.companions.noSample", { name: npc });
		return null;
	}
	const data = sample.toObject();
	data.name = name || data.name;
	data.folder = await npcFolderId(FOLDER, "subplots");
	data.system = foundry.utils.mergeObject(data.system ?? {}, { tier });
	data.prototypeToken = { ...(data.prototypeToken ?? {}), name: data.name, actorLink: false, disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE };
	data.flags = foundry.utils.mergeObject(data.flags ?? {}, { [SYSTEM_ID]: { [SUBPLOT_FLAG]: { subplot: item.uuid } } });
	data._stats = { compendiumSource: sample.uuid };
	const actor = await Actor.implementation.create(data);
	if (actor && count) await placeNear(actor, item.parent, count);
	return actor;
}

/**
 * Put an NPC's tokens in a row beside an agent's, on the agent's scene, if the GC is viewing it.
 * @param {Actor} actor
 * @param {Actor} agent
 * @param {number} count
 */
async function placeNear(actor, agent, count) {
	const token = actorToken(agent);
	const scene = token?.parent ?? null;
	if (!scene || scene !== canvas.scene) return;
	const size = scene.grid.size;
	const tokens = await Promise.all(Array.from({ length: count }, (_, index) => actor.getTokenDocument({
		x: token.x + size * (Math.max(1, token.width ?? 1) + index), y: token.y + size
	})));
	await scene.createEmbeddedDocuments("Token", tokens.map((document) => document.toObject()));
}

/**
 * Make or bring up a Nemesis Subplot's nemesis (p60): a sample special NPC of the GC's choice at Tier III, 1 higher
 * every 3 missions it's been active (Tier V at most). Once made, the same NPC is brought up to that Tier and shown.
 * A nemesis built as a full special character is the GC's to make. GM only.
 * @param {Item} item
 * @returns {Promise<Actor|null>}
 */
export async function bringNemesis(item) {
	if (!game.user.isGM) return null;
	const tier = nemesisTier(item.system.missionsActive);
	const made = item.system.npc ? await fromUuid(item.system.npc) : null;
	if (made) {
		if (made.system.tier !== tier) await made.update({ "system.tier": tier });
		made.sheet.render(true);
		await postNote(null, t("spycraft.subplot.nemesisRises", { name: made.name, tier: caliberNumeral(tier) }), { mode: "gm" });
		return made;
	}
	const samples = (await packEntries("npcs", ["system.category"], ["npc"])).filter((entry) => entry.system.category === "special");
	if (!samples.length) {
		warn("spycraft.subplot.noNemesis");
		return null;
	}
	const title = t("spycraft.subplot.nemesis");
	const form = await formDialog("nemesis", {
		hint: t("spycraft.subplot.nemesisHint", { tier: caliberNumeral(tier) }),
		sampleOptions: samples.map((entry) => ({ value: entry.uuid, label: entry.name })),
		name: ""
	}, title, { label: title, icon: "fa-solid fa-user-secret", okIcon: "fa-solid fa-user-secret", width: 420 });
	if (!form?.sample) return null;
	const actor = await makeNpc({ npc: form.sample, name: String(form.name ?? "").trim(), tier, item });
	if (!actor) return null;
	await item.update({ "system.npc": actor.uuid });
	actor.sheet.render(true);
	await postNote(null, t("spycraft.subplot.nemesisMade", { name: actor.name, agent: item.parent.name, tier: caliberNumeral(tier) }), { mode: "gm" });
	return actor;
}

/* -------------------------------------------- */
/*  Discredited                                  */
/* -------------------------------------------- */

/**
 * Charge a Discredited Subplot's fall when it's gained (p57): the player chooses at least 10 Reputation or $500,000
 * of Net Worth in $50,000 steps, which the agent loses now; winning back what they had completes it.
 * @param {Item} item
 * @returns {Promise<boolean>}
 */
export async function chargeDiscredited(item) {
	const actor = item.parent;
	if (actor?.type !== "agent" || discreditedCharged(item.system) || !actor.isOwner) return false;
	const key = standingKey(actor.system.allegiance);
	const scale = activeCampaign().money;
	const rule = discreditedDrop(key, 0, scale);
	const amount = await askNumber({
		title: t("spycraft.subplot.kinds.discredited"),
		label: t(`spycraft.subplot.drop.${key}`),
		hint: t(`spycraft.subplot.drop.${key}Hint`, { min: standingAmount(key, rule.min), step: money(rule.step) }),
		value: rule.min, min: rule.min, icon: "fa-solid fa-user-slash"
	});
	if (amount === null) return false;
	const drop = discreditedDrop(key, amount, scale);
	if (!drop.valid) {
		warn(`spycraft.subplot.drop.${key}Invalid`, { min: standingAmount(key, drop.min), step: money(drop.step) });
		return false;
	}
	const before = actor.system[key];
	// An agent this burns or targets gets the GC's note from the update (module/actions/mission.js).
	await actor.update({
		[`system.${key}`]: before - drop.amount, items: [{ _id: item.id, "system.drop": drop.amount, "system.target": before }]
	});
	await postNote(actor, t("spycraft.subplot.drop.charged", {
		name: actor.name, loss: key === "netWorth" ? signed(-drop.amount, money) : signed(-drop.amount),
		now: standingAmount(key, before - drop.amount), target: standingAmount(key, before)
	}));
	return true;
}

/**
 * Offer the Discredited charge when a Subplot's owner makes it Discredited on its sheet (p57). Not at creation: the
 * builder and archetypes make their Subplots before the agent's starting standing is set.
 * @param {Item} item
 * @param {object} changes
 * @param {object} _options
 * @param {string} userId
 */
function offerDiscredited(item, changes, _options, userId) {
	if (userId !== game.user.id || item.type !== "subplot" || changes.system?.kind !== "discredited") return;
	if (item.parent?.type === "agent" && !discreditedCharged(item.system)) chargeDiscredited(item);
}

/* -------------------------------------------- */
/*  Activation: Wanted, Nemesis, Impending Doom   */
/* -------------------------------------------- */

/**
 * What activating a Subplot brings the GC at the start of a mission (p57, p60–61): Wanted's free Wanted event on
 * the agent; a Nemesis' or Impending Doom's dice for Surprise Chases and Combats, 1 and 1 a mission since the first,
 * which only those events may spend. GM only.
 * @param {Item} item
 */
export async function postActivationPrompts(item) {
	if (!game.user.isGM) return;
	const actor = item.parent;
	if (item.system.kind === "wanted") {
		const { postEventPrompt } = await import("./events.js");
		await postEventPrompt(actor, t("spycraft.subplot.wantedPrompt", { name: actor.name, subplot: item.name }), "wanted");
	}
	if (SUBPLOT_KINDS[item.system.kind]?.surprise) {
		const dice = surpriseDice(item.system.missionsActive);
		const { postEventBudget } = await import("./events.js");
		await postEventBudget({
			actor, text: t(`spycraft.subplot.surprisePrompt.${item.system.kind}`, { name: actor.name, subplot: item.name, dice }),
			events: ["surpriseChase", "surpriseCombat"], dice, target: actor, source: item.uuid
		});
	}
}

/* -------------------------------------------- */
/*  The mission's end                            */
/* -------------------------------------------- */

/**
 * The Subplots the mission's end completes for an agent (p57): an active Debt whose cash on hand covers it, and an
 * active Discredited Subplot whose standing is back, counting this mission's Reputation or Net Worth.
 * @param {Actor} actor
 * @param {{key: string, total: number}} reward This mission's (standingReward).
 * @returns {Set<string>} Subplot item ids.
 */
export function projectedCompletions(actor, reward) {
	const ids = new Set();
	const system = actor.system;
	const key = standingKey(system.allegiance);
	const context = {
		careerLevel: system.careerLevel, standing: (system[key] ?? 0) + (reward?.key === key ? reward.total : 0),
		cash: cashOf(actor).onHand, money: activeCampaign().money
	};
	for (const item of actor.items) {
		if (item.type !== "subplot" || !item.system.active || !item.system.open || !completesAtAward(item.system.kind)) continue;
		if (subplotProgress(item.system, context).met) ids.add(item.id);
	}
	return ids;
}

/**
 * Mark completed the Subplots the mission's end completes (projectedCompletions), as the Award pays them. GM only.
 * @param {{actor: Actor, completes?: Set<string>}[]} agents From missionTotals.
 */
export async function awardCompletions(agents) {
	await Promise.all(agents.map(({ actor, completes }) => {
		const updates = [...(completes ?? [])].map((id) => ({ _id: id, "system.completed": true }));
		return updates.length ? actor.updateEmbeddedDocuments("Item", updates) : null;
	}));
}

/**
 * A new mission ends a Compulsion's or Fear's immunity (p56–57), in case the last one wasn't paid out. GM only.
 */
export async function startMissionSubplots() {
	if (!game.user.isGM) return;
	await Promise.all(playerAgents().map((actor) => {
		const updates = actor.items.filter((item) => item.type === "subplot" && item.system.immune)
			.map((item) => ({ _id: item.id, "system.immune": false }));
		return updates.length ? actor.updateEmbeddedDocuments("Item", updates) : null;
	}));
}

/** Called during init. */
export function registerSubplotPlay() {
	registerSaveConsequence("subplot", resolveSubplotSave);
	Hooks.on("createChatMessage", (message) => queueSubplotSave(message));
	Hooks.on("updateChatMessage", (message) => queueSubplotSave(message));
	Hooks.on("deleteChatMessage", (message) => queueSubplotSave(message, true));

	Hooks.on("updateItem", offerDiscredited);
}
