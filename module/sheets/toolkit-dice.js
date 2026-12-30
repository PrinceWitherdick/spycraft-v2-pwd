import {
	activeAgents,
	adjustAgentDice,
	adjustGcDice,
	awardDie,
	takeBackAward,
	gcDice,
	grantExemplaryDie,
	missionThreatLevel,
	playerAgents,
	rollActionDice,
	spendGcDice,
	startingDice,
	teamLevels
} from "../actions/action-dice.js";
import { extraDice, extraLabel, gcHeldDice } from "../actions/bonus-dice.js";
import { activeCampaign } from "../actions/campaign.js";
import { dramaticScene } from "../actions/dramatic.js";
import { heldGoalDice } from "../actions/membership.js";
import { postNote } from "../chat/cards.js";
import { confirmStartSession } from "../chat/session-card.js";
import { byName, t } from "../i18n.js";
import { DIE_STEPS, GC_DICE, GC_GAINS } from "../rules/action-dice.js";
import { diceIn } from "../rules/bonus-dice.js";
import { SETTINGS, getSetting } from "../settings.js";

/**
 * Game Control's Action dice page (module/sheets/GmToolkitSheet.js): every place action dice are kept, what each holds
 * now, and the GC's controls over them, which were the Action Dice window's until M202: the GC's pool raised or lowered,
 * a die from it rolled at the size the use calls for (p399), a die for a hint (p400), each agent's pool corrected, an
 * award (p65, p400) or black and white's die for an exemplary act (p408), and the session's start (p63, p399).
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
 * @param {{goal: string, count: number}[]} entries Those with dice.
 * @returns {string} e.g. "2 Greed, 1 Secrecy".
 */
const goalText = (entries) => entries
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
 * @param {{all: Actor[], active: Actor[], threatLevel: number, teamLevels: number[]}} team The players' agents, those in
 *   play, the mission's Threat Level and the Career Levels the session's dice count.
 */
function agentDiceRow(actor, partners, team) {
	const dice = actor.system.actionDice;
	const onTeam = team.all.includes(actor);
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
		// What a session's start deals them, for a player's agent: the session refills only those (p63, p425), and no copy
		// of one, the tutorial's or a Doppelganger's (playerAgents).
		start: onTeam ? `${startingDice(dice, team.threatLevel, team.teamLevels)}d${dice.die}` : "",
		// A player's agent whose player is away: still awarded and corrected, but left out of the session's refill.
		offline: onTeam && !team.active.includes(actor),
		// A pool with a ceiling earns no awards (p206).
		canAward: !Number.isFinite(dice.max),
		notes
	};
}

/**
 * The GC's controls over the pool: the die sizes to roll, the one chosen first, and whether black and white's
 * exemplary die is offered (p408).
 * @param {number} chosen The die size the GC last picked.
 */
function bankContext(chosen) {
	const named = Object.values(GC_DICE);
	const die = DIE_STEPS.includes(chosen) ? chosen : GC_DICE.standard;
	return {
		dieOptions: [
			...Object.entries(GC_DICE).map(([key, value]) => ({ value, label: t(`spycraft.dice.gcDie.${key}`, { die: value }) })),
			...DIE_STEPS.filter((value) => !named.includes(value)).map((value) => ({ value, label: `d${value}` }))
		],
		die,
		exemplary: activeCampaign().natureBonus > 0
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
 * The page's context: the GC's controls, the GC's dice, each agent's, the NPCs' goal dice and the conflicts' own, with
 * totals for the GC and for the agents.
 * @param {number} [chosenDie] The die size the GC last picked to roll; the standard die for none.
 */
export function toolkitDiceContext(chosenDie) {
	const actors = game.actors?.contents ?? [];
	const npcs = actors.filter((actor) => actor.type === "npc");
	const agents = actors.filter((actor) => actor.type === "agent").sort(byName);
	const partners = new Map();
	for (const npc of npcs) {
		const holder = npc.system.partner;
		if (holder) partners.set(holder, [...(partners.get(holder) ?? []), npc]);
	}
	// As startSession counts them: a personal lieutenant isn't one of the team's player characters (p206; M96).
	const active = activeAgents();
	const team = {
		all: playerAgents(),
		active,
		threatLevel: missionThreatLevel(active).value,
		teamLevels: teamLevels(active)
	};
	const rows = agents.map((actor) => agentDiceRow(actor, partners.get(actor.id) ?? [], team));
	const npcGoals = npcs.map((npc) => ({ npc, entries: heldGoalDice(npc).filter((entry) => entry.count > 0) }))
		.filter(({ entries }) => entries.length)
		.map(({ npc, entries }) => ({ id: npc.id, name: npc.name, goal: goalText(entries), count: diceIn(entries) }))
		.sort(byName);
	const conflicts = conflictDice();
	const pool = gcDice();
	// The GC's dice held apart: Fortunate's d4 (p191; F-131).
	const gcHeld = gcHeldDice();
	const npcGoalCount = npcGoals.reduce((sum, row) => sum + row.count, 0);
	return {
		bank: bankContext(chosenDie),
		gc: {
			pool,
			dies: Object.entries(GC_DICE).map(([key, die]) => t(`spycraft.dice.gcDie.${key}`, { die })).join(", "),
			held: gcHeld.map(heldText),
			goal: npcGoalCount,
			total: pool + diceIn(gcHeld) + npcGoalCount
		},
		rows,
		agentTotal: rows.reduce((sum, row) => sum + row.total, 0),
		npcGoals,
		conflicts
	};
}

/**
 * The agent a control on Game Control's page is for: their row on the Agents or Action dice page.
 * @param {HTMLElement} target
 * @returns {Actor|undefined}
 */
export const agentOf = (target) => game.actors.get(target.closest("[data-agent-id]")?.dataset.agentId);

/**
 * A button's action that does something to the agent whose row it's on, if they're still there.
 * @param {(actor: Actor, target: HTMLElement) => unknown} act Given the agent, and the button for what else it holds.
 * @returns {(event: Event, target: HTMLElement) => unknown}
 */
export const forAgent = (act) => (_event, target) => {
	const actor = agentOf(target);
	if (actor) return act(actor, target);
};

/**
 * Spend a GC die of the chosen size and roll it for the GC (p399). It explodes on its maximum, and in a dramatic scene on
 * a 1 too (p426). @this {GmToolkitSheet}
 */
async function onRollGcDie() {
	const die = Number(this.element.querySelector("[data-gc-die]")?.value) || GC_DICE.standard;
	if (!(await spendGcDice(1))) return;
	// The scene as it counts this round, a Tactician's critical moment included (p84).
	const dramatic = dramaticScene();
	const roll = await rollActionDice({ count: 1, die, dramatic });
	const key = dramatic ? "spycraft.dice.gcRolledDramatic" : "spycraft.dice.gcRolled";
	await postNote(null, t(key, { die, total: roll.total }), { rolls: [roll], mode: "gm" });
}

/** The page's buttons, by their data-action, for the sheet's actions. */
export const DICE_ACTIONS = Object.freeze({
	adjustGcDice: (_event, target) => adjustGcDice(Number(target.dataset.change)),
	// The GC gains a die for each hint given (p400).
	gcHint: () => adjustGcDice(GC_GAINS.hint),
	rollGcDie: onRollGcDie,
	// Refill every logged-in player's agent and the GC's pool. An absent player's agent keeps its dice.
	startSession() {
		return confirmStartSession(this);
	},
	adjustAgentDice: forAgent((actor, target) => adjustAgentDice(actor, Number(target.dataset.change))),
	awardDie: forAgent(awardDie),
	takeBackAward: forAgent(takeBackAward),
	exemplaryDie: forAgent(grantExemplaryDie)
});