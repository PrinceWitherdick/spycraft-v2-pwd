import { gcDice } from "../actions/action-dice.js";
import { extraDice, extraLabel } from "../actions/bonus-dice.js";
import { heldGoalDice } from "../actions/membership.js";
import { t } from "../i18n.js";
import { GC_DICE } from "../rules/action-dice.js";
import { diceIn } from "../rules/bonus-dice.js";
import { SETTINGS, getSetting } from "../settings.js";

/**
 * The GC Toolkit's Action dice page (module/sheets/GmToolkitSheet.js): every place action dice are kept, and what each
 * holds now.
 * - The GC's pool, a world setting (p399), rolled at each NPC's own die size (p453–454).
 * - Each agent's pool, `system.actionDice.value`, of their career level's die (p63). Some of it may go at a fight's or a
 *   scene's end (`fleeting`; Hot-Blooded, p73; Adrenaline Junkie, p83).
 * - Dice an agent holds apart from the pool, each of its own size and span (`extra`; Bait and Switch, p70; Improved
 *   Fortune, p43; Fortune's Fool, p191; Favored Gear, p199).
 * - Goal dice an organization's leaders granted a member, for what that goal supports (p391). An NPC's are the GC's.
 * - A Dramatic Conflict side's own dice, such as a manhunt's Chase dice, for that conflict's checks (p387).
 * An animal partner keeps none of its own: it spends its agent's (p203). Page numbers are PDF pages (printed page + 2).
 */

/**
 * @param {{goal: string, count: number}[]} entries
 * @returns {string} e.g. "2 Greed, 1 Secrecy".
 */
const goalText = (entries) => entries.filter((entry) => entry.count > 0)
	.map((entry) => t("spycraft.gmToolkit.dice.goalEntry", { count: entry.count, goal: t(`spycraft.organization.goals.${entry.goal}`) }))
	.join(", ");

/**
 * A held-apart entry's words, with the favored item it's tied to (p199).
 * @param {{item?: string}} entry
 * @returns {string}
 */
const heldText = (entry) => (entry.item ? t("spycraft.gmToolkit.dice.forItem", { label: extraLabel(entry), item: entry.item }) : extraLabel(entry));

/**
 * One agent's dice, store by store.
 * @param {Actor} actor An agent.
 * @param {Actor[]} partners The animal partners that spend this agent's dice (p203).
 */
export function agentDiceRow(actor, partners = []) {
	const dice = actor.system.actionDice;
	const held = extraDice(actor);
	const goal = heldGoalDice(actor).filter((entry) => entry.count > 0);
	const fleeting = (dice.fleeting ?? []).filter((entry) => entry.count > 0)
		.map((entry) => t("spycraft.bonusDice.fleeting", { count: entry.count, lasts: t(`spycraft.bonusDice.lasts.${entry.lasts}`) }));
	const notes = [
		// A personal lieutenant holds 1 die at most, and earns no awards (p206).
		Number.isFinite(dice.max) ? t("spycraft.gmToolkit.dice.ceiling", { count: dice.max }) : "",
		partners.length ? t("spycraft.gmToolkit.dice.partners", { names: partners.map((partner) => partner.name).join(", ") }) : ""
	].filter(Boolean);
	return {
		id: actor.id,
		name: actor.name,
		img: actor.img,
		pool: dice.value,
		die: dice.die,
		fleeting,
		held: held.map(heldText),
		goal: goalText(goal),
		total: dice.value + diceIn(held) + diceIn(goal),
		spent: dice.spent,
		awarded: dice.awarded,
		notes
	};
}

/**
 * The dice a conflict's sides hold for its own checks, while it's being played (p387).
 * @returns {{conflict: string, side: string, count: number}[]}
 */
function conflictDice() {
	const conflicts = Object.values(getSetting(SETTINGS.conflicts) ?? {});
	return conflicts.filter((conflict) => conflict?.status === "active").flatMap((conflict) => Object.values(conflict.sides ?? {})
		.filter((side) => (side?.reserve ?? 0) > 0)
		.map((side) => ({ conflict: conflict.name, side: side.label, count: side.reserve })));
}

/**
 * The page's context: the GC's dice, each agent's, the NPCs' goal dice and the conflicts' own, with totals for the GC
 * and for the agents.
 */
export function toolkitDiceContext() {
	const actors = game.actors?.contents ?? [];
	const byName = (a, b) => a.name.localeCompare(b.name, game.i18n.lang);
	const npcs = actors.filter((actor) => actor.type === "npc");
	const agents = actors.filter((actor) => actor.type === "agent").sort(byName);
	const partners = new Map();
	for (const npc of npcs) {
		const holder = npc.system.partner;
		if (holder) partners.set(holder, [...(partners.get(holder) ?? []), npc]);
	}
	const rows = agents.map((actor) => agentDiceRow(actor, partners.get(actor.id)));
	const npcGoals = npcs.map((npc) => ({ npc, entries: heldGoalDice(npc).filter((entry) => entry.count > 0) }))
		.filter(({ entries }) => entries.length)
		.map(({ npc, entries }) => ({ id: npc.id, name: npc.name, goal: goalText(entries), count: diceIn(entries) }))
		.sort(byName);
	const conflicts = conflictDice();
	const pool = gcDice();
	const npcGoalCount = npcGoals.reduce((sum, row) => sum + row.count, 0);
	return {
		gc: {
			pool,
			dies: Object.entries(GC_DICE).map(([key, die]) => t(`spycraft.dice.gcDie.${key}`, { die })).join(", "),
			goal: npcGoalCount,
			total: pool + npcGoalCount
		},
		rows,
		agentTotal: rows.reduce((sum, row) => sum + row.total, 0),
		npcGoals,
		conflicts,
		stores: STORES.map((key) => ({
			key, label: t(`spycraft.gmToolkit.dice.stores.${key}.label`), text: t(`spycraft.gmToolkit.dice.stores.${key}.text`)
		}))
	};
}

/** Every way action dice are kept, in the order the page explains them. */
export const STORES = Object.freeze(["gcPool", "pool", "fleeting", "held", "goal", "conflict", "partner"]);
