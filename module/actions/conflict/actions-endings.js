import { postNote } from "../../chat/cards.js";
import { signed, t } from "../../i18n.js";
import {
	COMPELLED_PENALTY, FORGOTTEN_HOURS, KEEP_TABS_LEAD, LEGAL_ACTION, SLOW_AMBUSH_DICE, STAY_INSIDE_LEAD, stringAlongState
} from "../../rules/conflict-endings.js";
import { FIGHTS, fightOutcome, raidEnding, raidPending, romanceDue, startLasting } from "../../rules/conflict-scenes.js";
import { ROLES, SIDES, holdLead, otherSide, sideOf } from "../../rules/conflicts.js";
import { INFILTRATION_WIN } from "../../rules/intel.js";
import { onceAtATime } from "../../queries.js";
import { SETTINGS, getSetting, setSetting } from "../../settings.js";
import { grantAmbush } from "../ambush.js";
import { chooseOption, confirm } from "../check.js";
import { chooseFighters, fightStanding, startFightCombat } from "../conflict-scenes.js";
import { changeStanding, formatStanding } from "../gear.js";
import { intelEffects, removeIntel, settleEffects } from "../intel.js";
import { documentOf as actorOf } from "../vehicle-feats.js";
import { CHASE_RESERVE, DAILY_MODIFIERS } from "./constants.js";
import { activeConflicts, charactersOf, conflictRoundLength, controlsSide, getConflict, knowersOf } from "./reading.js";
import { postBegins, postConflictCard, save, sideName } from "./run.js";
import { deletedWith } from "../../rules/conflict-start.js";
import { withReset } from "../../rules/conflict-record.js";
import { applyChange, barredRefusal, sideNotes, stealChanges } from "./changes.js";
import { claimEnding, endingMoves } from "./actions-closing.js";
import { earmarkDice, finish, giveRounds, leadEnding, markEnded, postEnding } from "./endings.js";
import { buildConflict, freshRound } from "./setup.js";
import { HANDLERS } from "./handlers.js";
import { conflictKind } from "./kinds.js";

/**
 * Take conflicts out of the world, and the picks this client remembers for them (M161 item 5).
 * @param {string[]} ids
 */
async function removeConflicts(ids) {
	if (!ids.length) return;
	// The others go back as stored, as save() leaves them: every read brings them up to this version's shape.
	const conflicts = { ...storedConflicts() };
	for (const id of ids) delete conflicts[id];
	await setSetting(SETTINGS.conflicts, conflicts);
	const picks = foundry.utils.deepClone(getSetting(SETTINGS.conflictPicks) ?? {});
	if (ids.some((id) => id in picks)) {
		for (const id of ids) delete picks[id];
		await setSetting(SETTINGS.conflictPicks, picks);
	}
}

/**
 * The conflicts as stored, not copied: for reading their ids, groups and status, which upgradeConflict leaves alone.
 * @returns {Record<string, object>}
 */
const storedConflicts = () => getSetting(SETTINGS.conflicts) ?? {};

/** The changes being applied on this client, so a second click doesn't apply one twice while the first asks. */
const applying = onceAtATime();

/**
 * Whether a manhunt's Chase is still being run, which holds the manhunt (p387; M157).
 * @param {object} conflict
 * @returns {boolean}
 */
export const chaseRunning = (conflict) => Boolean(conflict.chase?.id) && getConflict(conflict.chase.id)?.status === "active";

// ---------- The endings a winner picks one of (p372, p381, p388; M123) ----------

/**
 * Open a finished conflict again, as an ending that goes on does (p381, p388): no winner, a fresh round at the Lead
 * given, and the moves open again for its next end. The round starts as its type has it (an infiltration's
 * Out-in-the-Cold minutes from none).
 * @param {object} conflict
 * @param {object} changes
 * @param {number} changes.lead
 * @param {string} [changes.step="choose"] "held" for an infiltrator staying inside, until they seek a benefit.
 */
function reopen(conflict, { lead, step = "choose" }) {
	Object.assign(conflict, freshRound(), { status: "active", winner: "", lead, step, ending: {} });
	conflict.round += 1;
	conflict.duration = conflictRoundLength(conflict);
	conflictKind(conflict.type).newRound?.(conflict);
}

/**
 * Take an ending move for a finished conflict's winner, and post its card.
 * @param {object} conflict
 * @param {string} move
 * @param {(conflict: object) => Promise<{lines: object[], changes?: object[]}|null>|{lines: object[], changes?: object[]}|null} act
 * @returns {Promise<object|null>}
 */
async function takeEnding(conflict, move, act) {
	if (!claimEnding(conflict, move)) return { warning: "spycraft.conflict.notNow" };
	const result = await act(conflict);
	if (!result) return null;
	// A move that reopens the conflict takes back what its end left and nobody has applied yet: the bar and the blown
	// covers, which the next end adds again (M157).
	if (conflict.status === "active") {
		conflict.changes = (conflict.changes ?? []).filter((entry) => !(entry.ending && !entry.status));
		await settleEffects((effects) => effects.filter((effect) => effect.endedConflict !== conflict.id));
	}
	if (result.changes?.length) conflict.changes = [...(conflict.changes ?? []), ...result.changes];
	await save(conflict);
	await postConflictCard(conflict, { title: t(`spycraft.conflict.endingMoves.${move}`), lines: result.lines });
	return null;
}

/** The conflicts whose infiltrator is learning now, so updates during the reveal don't start another. */
const LEARNING = new Set();

/**
 * The Tools of the organizations a character is inside, staying in after winning an infiltration (p381; M123): a
 * source of borrowed Tools for a Request (module/actions/gear.js registerToolSource).
 * @param {Actor} actor
 * @returns {Record<string, number>[]}
 */
export function insideTools(actor) {
	return Object.values(getSetting(SETTINGS.conflicts) ?? {})
		.filter((conflict) => conflict?.type === "infiltration" && conflict.status === "active" && conflict.inside)
		.filter((conflict) => (conflict.sides?.[sideOf(conflict, "predator")]?.actors ?? []).includes(actor.uuid))
		.map((conflict) => conflict.sides[sideOf(conflict, "prey")]?.organization)
		.filter(Boolean)
		.map((uuid) => fromUuidSync(uuid)?.system?.tools)
		.filter(Boolean);
}

/**
 * An infiltrator inside learns of the organization's new goals, henchmen and Site benefits as they come (p381; M123):
 * once the organization or one of its members changes, every fact the knowers don't know yet. Nothing happens when
 * nothing new is hidden, so an ordinary change to a member, or the reveal's own update, is quiet. The active GC's client.
 * @param {Actor} actor The organization, or an NPC who may be one of its members.
 */
export async function learnInside(actor) {
	if (!game.user.isActiveGM || !actor) return;
	// Every actor update lands here, so read the stored conflicts without copying them: nothing below changes them.
	const inside = Object.values(getSetting(SETTINGS.conflicts) ?? {})
		.filter((conflict) => conflict.type === "infiltration" && conflict.status === "active" && conflict.inside);
	for (const conflict of inside) {
		if (LEARNING.has(conflict.id)) continue;
		const organization = actorOf(conflict.sides[sideOf(conflict, "prey")].organization);
		if (!organization || (actor !== organization && actor.system?.organization !== organization.id && actor.system?.organization !== organization.uuid)) continue;
		const { hasHiddenIntel, revealIntel } = await import("../intel.js");
		const predator = conflict.sides[sideOf(conflict, "predator")];
		const knowers = knowersOf(predator);
		if (!hasHiddenIntel(organization, knowers, INFILTRATION_WIN)) continue;
		LEARNING.add(conflict.id);
		try {
			await revealIntel(organization, knowers, {
				kinds: INFILTRATION_WIN, all: true, title: t("spycraft.conflictEndings.stayInsideTitle"), source: conflict.name, who: predator.label
			});
		} finally {
			LEARNING.delete(conflict.id);
		}
	}
}

/** The characters of a conflict's role, for an ambush's edge. */
const roleCharacters = (conflict, role) => charactersOf(conflict.sides[sideOf(conflict, role)]);

/** The name of a conflict's side in a role. */
const roleName = (conflict, role) => sideName(conflict, sideOf(conflict, role));

/** @param {Actor[]} actors @returns {string} */
const namesOf = (actors) => actors.map((actor) => actor.name).join(", ");

/**
 * An ending that gives a role's characters an ambush's edge (p381, p388).
 * @param {string} move
 * @param {"predator"|"prey"} role Who ambushes.
 * @param {"quick"|"slow"} speed
 * @param {string} key The card line's localization key.
 * @param {object} [data] More for the line.
 * @param {string} [tone]
 * @returns {(conflict: object) => Promise<object|null>}
 */
const ambushEnding = (move, role, speed, key, data = {}, tone = undefined) => (conflict) => takeEnding(conflict, move, async (next) => {
	const team = roleCharacters(next, role);
	await grantAmbush(team, speed);
	return { lines: [{ text: t(key, { names: namesOf(team) || roleName(next, role), ...data }), ...(tone ? { tone } : {}) }] };
});

/**
 * The sides a manhunt's chase begins with (p387): the Predator first.
 * @param {object} conflict The manhunt.
 * @returns {{a: object, b: object}} As startConflict's.
 */
export const chaseInputs = (conflict) => Object.fromEntries(ROLES.map((role, index) => {
	const side = conflict.sides[sideOf(conflict, role)];
	return [SIDES[index], { actors: side.actors, roller: side.roller, label: side.label, bonus: side.bonus }];
}));

Object.assign(HANDLERS, {
	/**
	 * The infiltrator stays inside (p381): no rounds run until they seek a new benefit, and they may slip away at any
	 * time. Meanwhile they learn of the organization's new goals, henchmen and Site benefits, make outside contact with
	 * no Out-in-the-Cold penalty, and Request with its Tools (insideTools).
	 */
	endStayInside: {
		gm: true,
		run: (conflict) => takeEnding(conflict, "stayInside", (next) => {
			const winner = next.winner;
			reopen(next, { lead: STAY_INSIDE_LEAD, step: "held" });
			next.inside = { winner, since: game.time.worldTime };
			return { lines: [{ text: t("spycraft.conflictEndings.stayInside", { name: roleName(next, "predator") }), tone: "good" }] };
		})
	},

	/** An infiltrator inside seeks a new benefit (p381): the conflict goes on at Lead 2. */
	seekBenefit: {
		gm: true,
		async run(conflict) {
			if (conflict.status !== "active" || !conflict.inside) return { warning: "spycraft.conflict.notNow" };
			delete conflict.inside;
			conflict.step = "choose";
			conflict.lead = STAY_INSIDE_LEAD;
			await save(conflict);
			await postConflictCard(conflict, { title: t("spycraft.conflict.roundTitle", { round: conflict.round }), lines: [{ text: t("spycraft.conflictEndings.seekBenefit", { lead: STAY_INSIDE_LEAD }) }] });
			return null;
		}
	},

	/** An infiltrator inside slips away (p381), with no chance of being caught: the conflict ends as it had. */
	slipAway: {
		gm: true,
		async run(conflict) {
			if (conflict.status !== "active" || !conflict.inside) return { warning: "spycraft.conflict.notNow" };
			Object.assign(conflict, { status: "ended", winner: conflict.inside.winner, step: "outside", ending: { stayInside: "left" } });
			delete conflict.inside;
			await save(conflict);
			await postConflictCard(conflict, { title: t("spycraft.conflict.ended"), lines: [{ text: t("spycraft.conflictEndings.slippedAway", { name: roleName(conflict, "predator") }) }] });
			return null;
		}
	},

	/** The infiltrator steals or destroys a Site benefit and escapes for the scene; their cover is blown (p381). */
	endStealBenefit: {
		gm: true,
		run: (conflict) => takeEnding(conflict, "stealBenefit", (next) => ({
			changes: stealChanges(next),
			lines: [{ text: t("spycraft.conflictEndings.stealBenefit", { name: roleName(next, "predator") }), tone: "good" }]
		}))
	},

	/**
	 * The infiltrator sets up an ambush (p381): quick on the organization's mastermind, or slow on another of its
	 * special NPCs, where the GC places it.
	 */
	endSetAmbush: {
		gm: true,
		async ask(conflict) {
			if (!endingMoves(conflict).includes("setAmbush")) return { warning: "spycraft.conflict.notNow" };
			const speed = await chooseOption({
				title: t("spycraft.conflict.endingMoves.setAmbush"), label: t("spycraft.conflictEndings.ambushOn"),
				options: [{ value: "quick", label: t("spycraft.conflictEndings.ambushMastermind") }, { value: "slow", label: t("spycraft.conflictEndings.ambushSpecial") }]
			});
			return ["quick", "slow"].includes(speed) ? { speed } : null;
		},
		async run(conflict, { asked }) {
			const speed = asked?.speed;
			if (!["quick", "slow"].includes(speed)) return null;
			if (!endingMoves(conflict).includes("setAmbush")) return { warning: "spycraft.conflict.notNow" };
			return ambushEnding("setAmbush", "predator", speed, `spycraft.conflictEndings.setAmbush.${speed}`, {}, "good")(conflict);
		}
	},

	/**
	 * The organization ejects the infiltrator (p381). With legal protection, which the GC says it has, legal action costs
	 * each of the Predator's agents 4 Reputation or $200,000 Net Worth.
	 */
	endEject: {
		gm: true,
		async ask(conflict) {
			if (!endingMoves(conflict).includes("eject")) return { warning: "spycraft.conflict.notNow" };
			const organization = actorOf(conflict.sides[sideOf(conflict, "prey")].organization);
			return { legal: await confirm(t("spycraft.conflict.endingMoves.eject"), t("spycraft.conflictEndings.legalAsk", { name: organization?.name ?? roleName(conflict, "prey") })) };
		},
		async run(conflict, { asked }) {
			if (!asked) return null;
			const legal = Boolean(asked.legal);
			return takeEnding(conflict, "eject", async (next) => {
				const lines = [{ text: t("spycraft.conflictEndings.eject", { name: roleName(next, "predator") }) }];
				if (!legal) return { lines };
				for (const agent of roleCharacters(next, "predator").filter((actor) => actor.type === "agent")) {
					const { key, amount } = await changeStanding(agent, LEGAL_ACTION, -1);
					lines.push({ text: t("spycraft.conflictEndings.legalAction", { name: agent.name, cost: formatStanding(key, amount) }), tone: "bad" });
				}
				return { lines };
			});
		}
	},

	/**
	 * The organization strings the infiltrator along (p381): the conflict goes on at Lead 8, the Predator's error range
	 * with its checks 1 higher and the Prey 2 dice for its defence, each time it's chosen adding as much again: the
	 * second time grants 4 dice, as the book's example has it, on top of any left.
	 */
	endStringAlong: {
		gm: true,
		run: (conflict) => takeEnding(conflict, "stringAlong", (next) => {
			const times = (next.strungAlong ?? 0) + 1;
			const state = stringAlongState(times);
			const prey = sideOf(next, "prey");
			reopen(next, { lead: state.lead });
			next.strungAlong = times;
			next.sides[prey].reserve = (next.sides[prey].reserve ?? 0) + state.dice;
			return { lines: [{ text: t("spycraft.conflictEndings.stringAlong", { name: sideName(next, prey), lead: state.lead, error: state.error, dice: state.dice }) }] };
		})
	},

	/** The organization sets up a slow ambush on the infiltrator, with 4 free action dice for it (p381). */
	endSlowAmbush: {
		gm: true,
		run: ambushEnding("slowAmbush", "prey", "slow", "spycraft.conflictEndings.slowAmbush", { dice: SLOW_AMBUSH_DICE })
	},

	/** The hunter moves in on the Prey they found, with a slow ambush's edge (p388). */
	endMoveIn: {
		gm: true,
		run: ambushEnding("moveIn", "predator", "slow", "spycraft.conflictEndings.moveIn", {}, "good")
	},

	/** The hunter keeps tabs on the Prey instead (p388): the Lead goes back to 1, and the hunt goes on the next day. */
	endKeepTabs: {
		gm: true,
		run: (conflict) => takeEnding(conflict, "keepTabs", (next) => {
			// The reset goes in the record, so the Lead's path and the story show it (F-046).
			next.history = withReset(next.history, { round: next.round, from: next.lead, to: KEEP_TABS_LEAD, move: "keepTabs" });
			reopen(next, { lead: KEEP_TABS_LEAD });
			for (const key of DAILY_MODIFIERS) delete next.setup.modifiers?.[key];
			return { lines: [{ text: t("spycraft.conflictEndings.keepTabs", { name: roleName(next, "predator"), lead: KEEP_TABS_LEAD }) }] };
		})
	},

	/** A brainwashed Prey forgets 1 event of up to 24 hours for good (p372): a note on their record, for the GC. */
	endForget: {
		gm: true,
		run: (conflict) => takeEnding(conflict, "forget", (next) => ({
			changes: sideNotes(next.sides[sideOf(next, "prey")], "forgotten", { hours: FORGOTTEN_HOURS }),
			lines: [{ text: t("spycraft.conflictEndings.forget", { name: roleName(next, "prey"), hours: FORGOTTEN_HOURS }) }]
		}))
	},

	/**
	 * A brainwashed Prey performs 1 compelled act (p372): as a Persuasion success with a penalty of up to −18, as a
	 * called-in Favor is (p389), and never one that would expose them.
	 */
	endCompel: {
		gm: true,
		run: (conflict) => takeEnding(conflict, "compel", (next) => ({
			lines: [{ text: t("spycraft.conflictEndings.compel", { name: roleName(next, "prey"), penalty: signed(COMPELLED_PENALTY) }) }]
		}))
	},

	/**
	 * Hunt down a character a Trace located (p376; M123): a manhunt with the trace's winner the Predator and the
	 * traced side the Prey. Once.
	 */
	huntTraced: {
		gm: true,
		async run(conflict) {
			const traced = conflict.traced;
			if (!traced || traced.hunt) return { warning: "spycraft.conflict.notNow" };
			const side = (key) => {
				const entry = conflict.sides[key];
				return { actors: entry.actors, roller: entry.roller, label: entry.label };
			};
			const manhunt = buildConflict({
				type: "manhunt", name: t("spycraft.conflictEndings.huntName", { name: conflict.sides[otherSide(traced.hunter)].label }),
				sides: { a: side(traced.hunter), b: side(otherSide(traced.hunter)) }
			});
			const refused = barredRefusal(manhunt);
			if (refused) return refused;
			await save(manhunt);
			const fresh = getConflict(conflict.id) ?? conflict;
			fresh.traced = { ...traced, hunt: manhunt.id };
			await save(fresh);
			await postConflictCard(manhunt, {
				title: t("spycraft.conflict.begins"),
				lines: [{ text: t("spycraft.conflictEndings.huntBegins", { name: manhunt.sides.a.label, target: manhunt.sides.b.label }) }, { text: t("spycraft.conflict.startingLead", { lead: manhunt.lead }) }]
			});
			return { id: manhunt.id };
		}
	},

	/** The GM applies a waiting change to its document, or sets it aside. */
	settleChange: {
		gm: true,
		/** Applying a change may ask the GC (a Site to lose, the facts revealed), so it happens before the queue (M157). */
		async ask(conflict, { change: changeId, apply = true }) {
			const entry = (conflict.changes ?? []).find((item) => item.id === changeId && !item.status);
			if (!entry || applying.busy(changeId)) return null;
			if (!apply) return { applied: false };
			return applying(changeId, async () => ((await applyChange(entry)) ? { applied: true } : null), null);
		},
		async run(conflict, { change: changeId, apply = true, asked }) {
			if (!asked || (apply && !asked.applied)) return null;
			if (!(conflict.changes ?? []).some((item) => item.id === changeId && !item.status)) return null;
			conflict.changes = conflict.changes.map((item) => (item.id === changeId ? { ...item, status: apply ? "applied" : "dismissed" } : item));
			await save(conflict);
		}
	},

	/** A side gives in, and the other wins (p365). */
	concede: {
		async run(conflict, { side }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return { warning: "spycraft.conflict.notYourSide" };
			if (conflict.status !== "active") return null;
			return finish(conflict, otherSide(side), "spycraft.conflict.conceded");
		}
	},

	end: {
		gm: true,
		async run(conflict, { winner }) {
			if (![...SIDES, "none"].includes(winner)) return null;
			// Once only: a second click doesn't post a second ending or pass the round's time again (M157).
			if (conflict.status !== "active") return null;
			return finish(conflict, winner, "spycraft.conflict.gcEnds");
		}
	},

	/** Delete a conflict, a group's pairs together (M161 item 5). */
	delete: {
		gm: true,
		async run(conflict) {
			await removeConflicts(deletedWith(Object.values(storedConflicts()), conflict));
		}
	},

	/** Clear ended conflicts from the window's list (M161 item 5): only those that have ended. */
	clearEnded: {
		gm: true,
		create: true,
		async run(_conflict, { ids = [] }) {
			const conflicts = storedConflicts();
			await removeConflicts((Array.isArray(ids) ? ids : []).filter((id) => conflicts[id]?.status === "ended"));
		}
	},

	/** A quiet start's Prey learns of the manhunt (M161 item 6): its cards go to everyone again, the first saying so. */
	tellPrey: {
		gm: true,
		async run(conflict) {
			if (!conflict.quiet) return null;
			conflict.quiet = false;
			await save(conflict);
			// One still to reveal its first round posts its "begins" card then, as any other.
			if (conflict.announced !== false) await postBegins(conflict, { told: true });
			return null;
		}
	},

	/**
	 * A Romance's round this mission (p60): the first starts the seduction of the Subplot's NPC by its agent, and
	 * each mission the Subplot is active after gives it one more.
	 */
	romance: {
		gm: true,
		create: true,
		async run(_conflict, { subplot, npc }) {
			const item = fromUuidSync(subplot);
			const agent = item?.parent;
			if (!agent || !actorOf(npc)) return { warning: "spycraft.conflictScenes.noRomanceNpc" };
			const missions = item.system.missionsActive;
			const running = activeConflicts().find((entry) => entry.lasting?.subplot === subplot);
			if (running) {
				if (!romanceDue(running.lasting, missions)) return { warning: "spycraft.conflictScenes.romanceDone" };
				running.lasting = { ...running.lasting, granted: missions };
				await giveRounds(running, 1);
				return { id: running.id };
			}
			const seduction = buildConflict({
				type: "seduction", name: t("spycraft.conflictScenes.romanceName", { name: item.name }), sides: { a: { actors: [agent.uuid] }, b: { actors: [npc] } }
			});
			const refused = barredRefusal(seduction);
			if (refused) return refused;
			seduction.lasting = startLasting("romance", 1, { subplot, granted: missions });
			await save(seduction);
			await postConflictCard(seduction, {
				title: t("spycraft.conflict.begins"),
				lines: [{ text: t("spycraft.conflictScenes.romanceBegins", { name: agent.name, target: seduction.sides.b.label }) }, { text: t("spycraft.conflict.startingLead", { lead: seduction.lead }) }]
			});
			return { id: seduction.id };
		}
	},

	/** Set up a Showdown's or Confront's fight (p380, p387): the GC picks who fights, and a combat starts for it. */
	startFight: {
		gm: true,
		async ask(conflict) {
			if (conflict.status !== "active" || conflict.fight?.status !== "pending") return { warning: "spycraft.conflict.notNow" };
			const fighters = await chooseFighters(conflict, conflict.fight.kind);
			return fighters ? { fighters } : null;
		},
		async run(conflict, { asked }) {
			const fight = conflict.fight;
			const fighters = asked?.fighters;
			if (!fighters) return null;
			if (conflict.status !== "active" || fight?.status !== "pending") return { warning: "spycraft.conflict.notNow" };
			const combat = await startFightCombat(fight.kind, fighters);
			const fresh = getConflict(conflict.id) ?? conflict;
			fresh.fight = { ...fight, fighters, status: "running", combat: combat?.id ?? "" };
			await save(fresh);
			const names = (list) => list.map((uuid) => actorOf(uuid)?.name).filter(Boolean).join(", ");
			const lines = [{ text: t(`spycraft.conflictScenes.fightBegins.${fight.kind}`, { predator: names(fighters.predator), prey: names(fighters.prey) }) }];
			if (FIGHTS[fight.kind].ambush) lines.push({ text: t("spycraft.conflictScenes.confrontAmbush", { name: names(fighters.prey) }) });
			lines.push({ text: t(combat ? "spycraft.conflictScenes.fightCombat" : "spycraft.conflictScenes.fightByHand") });
			await postConflictCard(fresh, { title: t(`spycraft.conflict.advantages.${fight.kind}`), lines });
			return null;
		}
	},

	/**
	 * A fight's end decides the conflict (p380, p387): from its combat's end, or the GC's word. Whether each role's
	 * fighters are all out says who won it.
	 */
	settleFight: {
		gm: true,
		async run(conflict, { predatorOut = false, preyOut = false, read = false }) {
			const fight = conflict.fight;
			if (conflict.status !== "active" || !["pending", "running"].includes(fight?.status)) return null;
			// "As it stands" reads the fighters where they are now.
			const standing = read && fight.fighters ? fightStanding(fight.fighters, game.combats.get(fight.combat) ?? null) : { predatorOut: Boolean(predatorOut), preyOut: Boolean(preyOut) };
			const outcome = fightOutcome(fight.kind, standing);
			conflict.fight = { ...fight, status: "over", outcome };
			conflict.lead += outcome.lead;
			const ending = outcome.winner ? { winner: sideOf(conflict, outcome.winner), reason: "spycraft.conflictScenes.fightDecides" } : leadEnding(conflict);
			if (ending) markEnded(conflict, ending.winner);
			await save(conflict);
			const key = outcome.winner ? `${fight.kind}.${outcome.winner}` : `${fight.kind}.none`;
			const lines = [{ text: t(`spycraft.conflictScenes.fightOver.${key}`, { lead: conflict.lead }) }];
			await postConflictCard(conflict, { title: t(`spycraft.conflict.advantages.${fight.kind}`), lines });
			if (outcome.dice) await earmarkDice(conflict, "spycraft.conflictScenes.fromShowdown");
			if (ending) await postEnding(conflict, ending);
			return null;
		}
	},

	/**
	 * How a Raid's escape went (p380; M143): out, the infiltration ends with nobody winning, covers kept; caught, the Prey
	 * wins it (Q11). The GC's word, since what the escape takes is played outside the conflict.
	 */
	settleRaid: {
		gm: true,
		async run(conflict, { caught = false }) {
			if (!raidPending(conflict)) return { warning: "spycraft.conflict.notNow" };
			const ending = raidEnding(Boolean(caught));
			conflict.raid = { ...conflict.raid, status: "over", caught: Boolean(caught) };
			await finish(conflict, ending.winner ? sideOf(conflict, ending.winner) : "none", `spycraft.conflictScenes.raidEnds.${ending.reason}`);
			return null;
		}
	},

	/**
	 * Settle a Free Time's late return (p379): a failed Bluff unmasks the infiltrator, so the Prey wins the
	 * infiltration and gains dice as many as its Lead for the Predator alone. Either way the Free Time is spent.
	 */
	lateReturn: {
		gm: true,
		create: true,
		async run(_conflict, { effect: effectId, failed }) {
			const effect = intelEffects().find((entry) => entry.id === effectId && entry.kind === "freeTime");
			if (!effect) return null;
			await removeIntel("effects", effect.id);
			const who = effect.labels?.by ?? "";
			if (!failed) {
				await postNote(null, t("spycraft.conflictScenes.backInTime", { name: who }), { mode: "public" });
				return null;
			}
			const conflict = effect.conflictId ? getConflict(effect.conflictId) : null;
			await postNote(null, t("spycraft.conflictScenes.lateUnmasked", { name: who, organization: effect.labels?.organization ?? "" }), { mode: "public" });
			// An infiltration already over can't be won again, and its final Lead gives the Prey nothing (p379).
			if (conflict?.status !== "active") return null;
			await finish(conflict, sideOf(conflict, "prey"), "spycraft.conflictScenes.unmasked");
			await earmarkDice(getConflict(conflict.id) ?? conflict, "spycraft.conflictScenes.fromFreeTime");
			return null;
		}
	},

	/**
	 * A manhunt's Chase Advantage (p387): a chase at the manhunt's Lead, with
	 * 2 bonus dice the Predator may spend only on the chase's checks. Whoever
	 * wins the chase wins the manhunt.
	 */
	startChase: {
		gm: true,
		async run(conflict, { using = {} } = {}) {
			// Once for the Advantage that gave it, and not while the last is still run (M157).
			if (conflict.type !== "manhunt" || conflict.status !== "active" || !((conflict.applied?.choices?.chase ?? 0) > 0)) return { warning: "spycraft.conflict.notNow" };
			if (conflict.chase?.round === conflict.round || chaseRunning(conflict)) return { warning: "spycraft.conflict.chaseStarted" };
			// What each side was said to travel in (M200) goes over the manhunt's own sides.
			const given = chaseInputs(conflict);
			const sides = Object.fromEntries(SIDES.map((key) => [key, { ...given[key], ...(using?.[key] ?? {}) }]));
			const chase = buildConflict({ type: "chase", name: t("spycraft.conflict.chaseFrom", { name: conflict.name }), sides });
			chase.lead = holdLead(conflict.lead);
			chase.sides.a.reserve = CHASE_RESERVE;
			chase.parent = { id: conflict.id, sides: { a: sideOf(conflict, "predator"), b: sideOf(conflict, "prey") } };
			await save(chase);
			conflict.chase = { id: chase.id, round: conflict.round };
			await save(conflict);
			await postConflictCard(chase, {
				title: t("spycraft.conflict.begins"),
				lines: [
					{ text: t("spycraft.conflict.chaseDice", { name: chase.sides.a.label, count: CHASE_RESERVE }) },
					{ text: t("spycraft.conflict.startingLead", { lead: chase.lead }) }
				]
			});
			return { id: chase.id };
		}
	}
});
