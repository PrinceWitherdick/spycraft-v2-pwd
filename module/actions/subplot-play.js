import { packEntries } from "../apps/pack-entries.js";
import { MISSION_START_ORDER, SCENE_END_ORDER, registerMissionStart, registerSceneEnd } from "./mission-steps.js";
import { appendControls, flagState, postNote } from "../chat/cards.js";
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
	amnesiaOutcome,
	bringsSurprise,
	collectorsWithdraw,
	completesAtAward,
	debtCollectors,
	debtOwed,
	discreditedCharged,
	discreditedDrop,
	draftDiscredited,
	nemesisTier,
	subplotDc,
	subplotProgress,
	subplotSaveCount,
	subplotSaveFailure,
	surpriseDice,
	subplotThreatLevel
} from "../rules/subplots.js";
import { freePickFits } from "../rules/requested-gear.js";
import { caliberNumeral } from "../rules/wealth.js";
import { SETTINGS, getSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { adjustGcDice, playerAgents, spendGcDice } from "./action-dice.js";
import { activeCampaign } from "./campaign.js";
import { cashOf } from "./cash.js";
import { missionEpoch } from "./check-results.js";
import { askNumber, formDialog } from "./check.js";
import { makeSampleNpc } from "./companions.js";
import { durationOf, gainConditionOn, hasCondition } from "./conditions.js";
import { applyDamage, registerSaveConsequence } from "./damage.js";
import { standingAmount } from "./gear.js";
import { rollSave } from "./save.js";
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
	const weapons = await collectorWeapons();
	const form = await formDialog("debt-collectors", {
		hint: t("spycraft.subplot.collectorsHint", { name: item.parent.name, owed: money(debtFor(item.parent)) }),
		moreMax: DEBT.maxThugs - DEBT.thugs,
		tierMax: DEBT.maxTier - DEBT.tier,
		weaponOptions: [{ value: "", label: t("spycraft.subplot.collectorsUnarmed") },
			...weapons.map((entry) => ({ value: entry.uuid, label: `${entry.name} (${caliberNumeral(entry.system.caliber)})` }))]
	}, title, { label: title, icon: "fa-solid fa-hand-fist", okIcon: "fa-solid fa-hand-fist", width: 420 });
	if (!form) return null;
	const party = debtCollectors({ moreThugs: form.moreThugs, higherTier: form.higherTier });
	if (!party.allowed) {
		warn("spycraft.subplot.collectorsDice", { max: DEBT.maxDice });
		return null;
	}
	if (party.dice && !(await spendGcDice(party.dice))) return null;
	// Each carries 1 weapon of any Caliber up to the mission's (p57; M139).
	const weapon = weapons.some((entry) => entry.uuid === form.weapon) ? await fromUuid(form.weapon) : null;
	const actor = await makeNpc({
		npc: THUG, name: t("spycraft.subplot.collectorName", { name: item.parent.name }), tier: party.tier, item, count: party.count,
		items: weapon ? [weapon.toObject()] : []
	});
	if (!actor) return null;
	await postNote(item.parent, t("spycraft.subplot.collectorsSent", {
		count: party.count, tier: caliberNumeral(party.tier), name: item.parent.name, dice: party.dice
	}) + (weapon ? ` ${t("spycraft.subplot.collectorsArmed", { weapon: weapon.name })}` : ""), { mode: "gm" });
	return actor;
}

/** The index fields a collector's weapon is read with (module/rules/requested-gear.js freePickFits). */
const WEAPON_FIELDS = Object.freeze(["system.caliber", "system.category", "system.reputationOnly"]);

/**
 * The weapons a Debt's collectors may carry (p57): any of the weapons compendium's up to the mission's Caliber.
 * @returns {Promise<object[]>} Pack entries, by name.
 */
async function collectorWeapons() {
	const entries = await packEntries("weapons", WEAPON_FIELDS, ["weapon"]);
	const now = { missionCaliber: getSetting(SETTINGS.missionCaliber) };
	return entries.filter((entry) => freePickFits(entry, { upToMission: true }, now)).sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
}

/**
 * A Debt's collectors on the scenes, by the Subplot: their tokens.
 * @param {Item} item
 * @returns {TokenDocument[]}
 */
const collectorTokens = (item) => game.scenes.contents.flatMap((scene) => scene.tokens.filter((token) => {
	const actor = token.actor ?? game.actors.get(token.actorId);
	return actor?.getFlag(SYSTEM_ID, SUBPLOT_FLAG)?.subplot === item.uuid;
}));

/** The flag on a "collectors withdraw" card: {subplot, removed}. */
const WITHDRAW_FLAG = "collectorsWithdraw";

/** The Debts whose collectors' withdrawal the GC has been told of, until their tokens go. */
const WITHDRAW_TOLD = new Set();

/** The option a change to an agent carries their wounds, injuries and consciousness in, from before it. */
const HARM_BEFORE = "spycraftCollectorsBefore";

/**
 * @param {Actor} actor
 * @returns {{wounds: number, unconscious: boolean, injuries: number}} What a Debt's collectors watch for (p57).
 */
const harmOf = (actor) => ({
	wounds: actor.system.wounds?.value ?? 0, unconscious: hasCondition(actor, "unconscious"), injuries: actor.system.injuries?.length ?? 0
});

/**
 * Unpaid, a Debt's collectors attack until the agent falls unconscious or takes a wound or a critical injury, then
 * withdraw (p57; M139): the GC is told, with a button that removes their tokens. Active GM only.
 * @param {Actor} actor
 * @param {object|null} before harmOf, before the change; null when the agent has just fallen unconscious.
 */
async function checkCollectors(actor, before) {
	if (!game.user.isActiveGM || actor?.type !== "agent") return;
	if (before && !collectorsWithdraw(before, harmOf(actor))) return;
	for (const item of activeOf(actor, "debt")) {
		const tokens = collectorTokens(item);
		if (!tokens.length) {
			WITHDRAW_TOLD.delete(item.uuid);
			continue;
		}
		if (WITHDRAW_TOLD.has(item.uuid)) continue;
		WITHDRAW_TOLD.add(item.uuid);
		await postNote(actor, t("spycraft.subplot.collectorsWithdraw", { name: actor.name, subplot: item.name }), {
			mode: "gm", flags: { [WITHDRAW_FLAG]: { subplot: item.uuid, removed: false } }
		});
	}
}

/**
 * The "collectors withdraw" card's button, for the GC: removes the collectors' tokens.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateWithdrawCard(message, html) {
	const state = flagState(message, WITHDRAW_FLAG);
	if (!state?.subplot || state.removed || !game.user.isGM) return;
	appendControls(html, [{ action: "remove", icon: "fa-solid fa-person-walking-arrow-right", label: t("spycraft.subplot.collectorsRemove") }],
		"collectorsWithdraw", async () => {
			const item = fromUuidSync(state.subplot);
			const tokens = item ? collectorTokens(item) : [];
			const byScene = Map.groupBy(tokens, (token) => token.parent);
			for (const [scene, list] of byScene) await scene.deleteEmbeddedDocuments("Token", list.map((token) => token.id));
			WITHDRAW_TOLD.delete(state.subplot);
			await message.update({ [`flags.${SYSTEM_ID}.${WITHDRAW_FLAG}.removed`]: true });
		});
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
 * @param {object[]} [input.items] Item data it carries besides the sample's, such as a collector's weapon.
 * @returns {Promise<Actor|null>}
 */
const makeNpc = ({ npc, name, tier, item, count = 0, items = [] }) => makeSampleNpc({
	npc, name, tier, near: item.parent, count, folder: FOLDER, flag: "subplots", flags: { [SUBPLOT_FLAG]: { subplot: item.uuid } }, items
});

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
 * Charge the Discredited Subplots a finished build took (p57; M139): each costs the fall entered in the builder, or the
 * least the book allows, from the agent's starting standing, which winning back completes.
 * @param {Actor} actor
 * @returns {Promise<number>} The Subplots charged.
 */
export async function chargeBuiltDiscredited(actor) {
	if (actor?.type !== "agent") return 0;
	const key = standingKey(actor.system.allegiance);
	const falls = draftDiscredited(actor.items.map((item) => item.toObject()), key, activeCampaign().money).filter((fall) => fall.valid);
	if (!falls.length) return 0;
	const before = actor.system[key];
	const total = falls.reduce((sum, fall) => sum + fall.amount, 0);
	await actor.update({
		[`system.${key}`]: before - total,
		items: falls.map((fall) => ({ _id: fall.id, "system.drop": fall.amount, "system.target": before }))
	});
	await postNote(actor, t("spycraft.subplot.drop.charged", {
		name: actor.name, loss: key === "netWorth" ? signed(-total, money) : signed(-total),
		now: standingAmount(key, before - total), target: standingAmount(key, before)
	}));
	return falls.length;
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
	// An Impending Doom brings them only as an enemy force (p57; M139).
	if (bringsSurprise(item.system)) {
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
		if (item.type !== "subplot" || !item.system.active || !item.system.open || item.system.hidden || !completesAtAward(item.system.kind)) continue;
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

/* -------------------------------------------- */
/*  Amnesia's hidden Subplot (p56; M139)         */
/* -------------------------------------------- */

/** The option a change to an Amnesia carries the Subplot it hid before, so every client knows what it let go. */
const HIDES_BEFORE = "spycraftHidesBefore";

/** The flag on the GC's card when an Amnesia fails: {amnesia, hidden, done}. */
const AMNESIA_FLAG = "amnesiaLost";

/**
 * The open Amnesia that hides a Subplot, if any (p56).
 * @param {Item} item
 * @returns {Item|null}
 */
export function hidingAmnesia(item) {
	if (item?.type !== "subplot" || !item.parent) return null;
	return item.parent.items.find((entry) => entry.type === "subplot" && entry.system.kind === "amnesia" && entry.system.open
		&& entry.system.hides === item.id) ?? null;
}

/**
 * Before a Subplot changes (p56): an Amnesia notes what it hid, and a hidden Subplot can't be completed while it waits
 * for the memory (the Dossier's button and the mission's end don't offer it, and a tick on its sheet is refused).
 * @param {Item} item
 * @param {object} changes
 * @param {object} options
 * @returns {boolean|void}
 */
function beforeSubplotChange(item, changes, options) {
	if (item.type !== "subplot") return;
	if (item.system.kind === "amnesia" && foundry.utils.hasProperty(changes, "system.hides")) options[HIDES_BEFORE] = item.system.hides;
	const hidden = foundry.utils.getProperty(changes, "system.hidden") ?? item.system.hidden;
	if (hidden && foundry.utils.getProperty(changes, "system.completed") === true) {
		foundry.utils.setProperty(changes, "system.completed", false);
		warn("spycraft.subplot.amnesia.cantComplete", { name: item.name });
	}
}

/**
 * After an Amnesia changes (p56): the Subplot it now hides is hidden, the one it let go is shown unless another hides
 * it; a won Amnesia reveals its Subplot, and a lost one asks the GC to drop it or keep it for later. Active GM only.
 * @param {Item} item
 * @param {object} changes
 * @param {object} options
 */
async function afterAmnesiaChange(item, changes, options) {
	if (!game.user.isActiveGM || item.type !== "subplot" || item.system.kind !== "amnesia" || !item.parent) return;
	const actor = item.parent;
	const updates = [];
	if (foundry.utils.hasProperty(changes, "system.hides")) {
		const before = actor.items.get(options[HIDES_BEFORE] ?? "");
		// Re-pointed while open, it lets the old one go; a lost one kept for later stays hidden for the GC.
		if (before && item.system.open && before.system.hidden && !hidingAmnesia(before)) updates.push({ _id: before.id, "system.hidden": false });
		const now = actor.items.get(item.system.hides);
		if (now && item.system.open && !now.system.hidden) updates.push({ _id: now.id, "system.hidden": true });
	}
	const hidden = actor.items.get(item.system.hides);
	const outcome = foundry.utils.hasProperty(changes, "system.completed") || foundry.utils.hasProperty(changes, "system.failed")
		? amnesiaOutcome(item.system) : null;
	if (hidden && outcome === "reveal" && hidden.system.hidden) {
		updates.push({ _id: hidden.id, "system.hidden": false });
		await postNote(actor, t("spycraft.subplot.amnesia.revealed", { name: actor.name, subplot: hidden.name }));
	}
	if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
	if (hidden && outcome === "ask") {
		await postNote(actor, t("spycraft.subplot.amnesia.lost", { name: actor.name, amnesia: item.name, subplot: hidden.name }), {
			mode: "gm", flags: { [AMNESIA_FLAG]: { amnesia: item.uuid, hidden: hidden.uuid, done: false } }
		});
	}
}

/**
 * The lost Amnesia card's buttons, for the GC (p56): drop the hidden Subplot, or keep it hidden for later, when the GC
 * reveals it from the Dossier.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateAmnesiaCard(message, html) {
	const state = flagState(message, AMNESIA_FLAG);
	if (!state?.hidden || state.done || !game.user.isGM) return;
	appendControls(html, [
		{ action: "drop", icon: "fa-solid fa-trash", label: t("spycraft.subplot.amnesia.drop") },
		{ action: "keep", icon: "fa-solid fa-box-archive", label: t("spycraft.subplot.amnesia.keep") }
	], "amnesiaLost", async (button) => {
		const hidden = fromUuidSync(state.hidden);
		const amnesia = fromUuidSync(state.amnesia);
		if (button.dataset.amnesiaLost === "drop") await hidden?.delete();
		// Kept, it's no longer this Amnesia's: the GC introduces it later (revealSubplot).
		else if (amnesia?.system.hides === hidden?.id) await amnesia.update({ "system.hides": "" });
		await message.update({ [`flags.${SYSTEM_ID}.${AMNESIA_FLAG}.done`]: true });
	});
}

/**
 * The GC introduces a hidden Subplot kept for later (p56): it shows on the Dossier and takes a slot. One an open Amnesia
 * hides waits for the memory. GM only.
 * @param {Item} item
 * @returns {Promise<boolean>}
 */
export async function revealSubplot(item) {
	if (!game.user.isGM || item?.type !== "subplot" || !item.system.hidden) return false;
	const amnesia = hidingAmnesia(item);
	if (amnesia) {
		warn("spycraft.subplot.amnesia.stillHidden", { subplot: item.name, amnesia: amnesia.name });
		return false;
	}
	await item.update({ "system.hidden": false });
	await postNote(item.parent, t("spycraft.subplot.amnesia.introduced", { name: item.parent.name, subplot: item.name }));
	return true;
}

/** Called during init. */
export function registerSubplotPlay() {
	registerMissionStart(() => startMissionSubplots(), { order: MISSION_START_ORDER.subplots });
	// A Debt's collectors harass the agent at each scene's end (p57).
	registerSceneEnd(() => endSceneSubplots(), { order: SCENE_END_ORDER.subplots });
	registerSaveConsequence("subplot", resolveSubplotSave);
	Hooks.on("createChatMessage", (message) => queueSubplotSave(message));
	Hooks.on("updateChatMessage", (message) => queueSubplotSave(message));
	Hooks.on("deleteChatMessage", (message) => queueSubplotSave(message, true));

	Hooks.on("updateItem", offerDiscredited);
	// Amnesia's hidden Subplot (p56; M139).
	Hooks.on("preUpdateItem", beforeSubplotChange);
	Hooks.on("updateItem", (item, changes, options) => afterAmnesiaChange(item, changes, options).catch((error) => console.error(error)));
	Hooks.on("renderChatMessageHTML", activateAmnesiaCard);
	// A Debt's collectors withdraw once the agent is hurt badly enough (p57; M139).
	Hooks.on("preUpdateActor", (actor, _changes, options) => {
		if (actor.type === "agent" && activeOf(actor, "debt").length) options[HARM_BEFORE] = harmOf(actor);
	});
	Hooks.on("updateActor", (actor, _changes, options) => {
		if (options[HARM_BEFORE]) checkCollectors(actor, options[HARM_BEFORE]).catch((error) => console.error(error));
	});
	Hooks.on("createActiveEffect", (effect) => {
		if (effect.statuses?.has("unconscious") && effect.parent instanceof Actor) checkCollectors(effect.parent, null).catch((error) => console.error(error));
	});
	Hooks.on("renderChatMessageHTML", activateWithdrawCard);
}
