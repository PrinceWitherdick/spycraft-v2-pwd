import { t } from "../../i18n.js";
import { pairsReached } from "../../rules/conflict-play.js";
import { edgeLapsed, nextLasting } from "../../rules/conflict-scenes.js";
import { SIDES, demandFavor } from "../../rules/conflicts.js";
import { accessPointLeft } from "../../rules/intel.js";
import { removeStatuses } from "../conditions.js";
import { burnFuel } from "../vehicles.js";
import { DAILY_MODIFIERS } from "./constants.js";
import { conflictRoundLength, controlsSide, getConflict, groupPairs } from "./reading.js";
import { commandsLeft, postConflictCard, save, sideName } from "./run.js";
import { leadEnding, markEnded, postEnding } from "./endings.js";
import { freshRound } from "./setup.js";
import { HANDLERS } from "./handlers.js";
import { needsGroup } from "./actions-check.js";
import { chaseSideVehicles, smashHolder } from "./chases.js";
import { crashBailedOut } from "../drivers.js";

// ---------- The actions: the next round, groups, commands, Favors and set-aside dice ----------

Object.assign(HANDLERS, {
	/** On to the next round (p365), or through a paused one (p369). */
	nextRound: {
		gm: true,
		async run(conflict, data) {
			const grouped = needsGroup(conflict, data);
			if (grouped) return grouped;
			if (conflict.status !== "active" || !["outside", "paused"].includes(conflict.step)) return { warning: "spycraft.conflict.notNow" };
			// A Showdown or Confront is fought out before the conflict goes on (p380, p387).
			if (conflict.fight && ["pending", "running"].includes(conflict.fight.status)) return { warning: "spycraft.conflictScenes.fightFirst" };
			const checked = Boolean(conflict.outcome);
			// The round ends: a Prey who chose Long Gone through Bail Out! crashes (p193).
			await crashBailedOut(conflict);
			conflict.elapsed += conflict.duration ?? 0;
			for (const side of SIDES) {
				const entry = conflict.sides[side];
				delete entry.commands;
				entry.elude = Math.max(0, (entry.elude ?? 0) - 1);
				// A Twist lasts until the side's next opposed check.
				if (checked && entry.twist && entry.twist < conflict.round) entry.twist = 0;
			}
			if (conflict.type === "manhunt") for (const key of DAILY_MODIFIERS) delete conflict.setup.modifiers?.[key];
			// A chase round on its own burns a minute of fuel, and ends a Smash Defense bonus; alongside a combat, the
			// combat's rounds see to both (p367).
			if (conflict.type === "chase" && !conflict.combat) {
				await burnFuel(chaseSideVehicles(conflict));
				for (const side of SIDES) {
					const holder = smashHolder(conflict.sides[side]);
					if (holder?.statuses.has("smashDefense")) await removeStatuses(holder, ["smashDefense"]);
				}
			}
			if (conflict.type === "infiltration") conflict.setup.contactMinutes = 0;
			// An Access Point gives only so many hours at the terminal; then the hacker goes on from their own computer
			// with External Access (p379).
			const point = conflict.type === "hacking" && conflict.setup.access === "internal" ? conflict.setup.accessPoint : null;
			const lapsed = Boolean(point) && accessPointLeft(point.hours, conflict.elapsed) <= 0;
			if (lapsed) {
				conflict.setup.access = "external";
				conflict.sides[conflict.predator].stats.computer = point.own ?? null;
			}
			// Last round's Strategies, and the locks on this one's (Ghost in the Machine, Shortest Way to the Heart, p39, p70).
			if (checked) conflict.previous = { ...conflict.strategies };
			conflict.locks = conflict.lockNext ?? {};
			conflict.lockNext = {};
			Object.assign(conflict, freshRound());
			conflict.round += 1;
			conflict.haste = conflict.hasteNext ?? 0;
			conflict.hasteNext = 0;
			const previous = conflict.duration;
			// Attack and Defense from before a Pause have had their round (p369).
			for (const side of SIDES) if (edgeLapsed(conflict.sides[side].edge, conflict.round)) delete conflict.sides[side].edge;
			// A Convert's or a Romance's seduction plays only the rounds given to it (p60, p379).
			const lasting = conflict.lasting && !(conflict.paused > 0) ? nextLasting(conflict.lasting) : null;
			if (lasting) conflict.lasting = lasting.lasting;
			if (lasting?.held) {
				conflict.step = "held";
				conflict.duration = conflictRoundLength(conflict);
			} else if (conflict.paused > 0) {
				conflict.paused -= 1;
				conflict.step = "paused";
				conflict.duration = conflictRoundLength(conflict) ?? previous;
			} else {
				conflict.step = "choose";
				conflict.duration = conflictRoundLength(conflict);
			}
			await save(conflict);
			if (lapsed) await postConflictCard(conflict, { title: t("spycraft.conflict.roundTitle", { round: conflict.round }), lines: [{ text: t("spycraft.conflict.accessPointOver") }] });
		}
	},

	/** Spend one of the core commands an Advantage gave a side this round (module/actions/core-commands.js, p375). */
	spendCommand: {
		async run(conflict, { side, grant }, user) {
			const left = commandsLeft(conflict.id, side, grant, user);
			if (left.count < 1) return { spent: false };
			conflict.sides[side].commands = { ...conflict.sides[side].commands, [grant]: left.count - 1 };
			await save(conflict);
			return { spent: true };
		}
	},

	/** Reveal every pair's Strategies, in the group's order (p366, p385). */
	groupReveal: {
		gm: true,
		async run(conflict) {
			const pairs = groupPairs(conflict).filter((pair) => pair.status === "active");
			if (pairs.some((pair) => pair.step !== "choose" || !SIDES.every((side) => pair.picked[side]))) return { warning: "spycraft.conflict.groupNotPicked" };
			return runPairs(pairs, "reveal");
		}
	},

	/** Resolve every pair's opposed check, in the group's order (p366, p385). */
	groupResolve: {
		gm: true,
		async run(conflict) {
			const pairs = groupPairs(conflict).filter((pair) => pair.status === "active");
			if (!pairsReached(pairs, "roll")) return { warning: "spycraft.conflict.groupBehind" };
			return runPairs(pairs.filter((pair) => pair.step === "roll"), "resolve");
		}
	},

	/** Start the next round for every pair, once all have finished this one (p366, p385). */
	groupNext: {
		gm: true,
		async run(conflict) {
			const pairs = groupPairs(conflict).filter((pair) => pair.status === "active");
			if (pairs.some((pair) => !["outside", "paused"].includes(pair.step))) return { warning: "spycraft.conflict.groupBehind" };
			return runPairs(pairs, "nextRound");
		}
	},

	/** A side calls in a Favor it's owed, giving its opponent a point of Lead (p389). */
	demandFavor: {
		async run(conflict, { side }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return { warning: "spycraft.conflict.notYourSide" };
			if (conflict.status !== "active") return { warning: "spycraft.conflict.notNow" };
			const result = demandFavor(conflict, side);
			if (!result) return null;
			const next = result.conflict;
			const ending = leadEnding(next);
			if (ending) markEnded(next, ending.winner);
			await save(next);
			await postConflictCard(next, {
				title: t("spycraft.conflict.favorTitle"),
				lines: [
					{ text: t("spycraft.conflict.favorCalled", { name: sideName(next, side), penalty: result.favor.penalty }) },
					{ text: t("spycraft.conflict.leadMoved", { from: conflict.lead, to: next.lead }) }
				]
			});
			if (ending) await postEnding(next, ending);
		}
	},

	/** Spend dice set aside for a side's checks in this conflict (p387). */
	spendReserve: {
		async run(conflict, { side, count }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return { warning: "spycraft.conflict.notYourSide" };
			const amount = Math.max(0, Math.trunc(Number(count) || 0));
			if (conflict.status !== "active" || (conflict.sides[side].reserve ?? 0) < amount) return { warning: "spycraft.conflict.noReserve" };
			conflict.sides[side].reserve -= amount;
			await save(conflict);
			return { spent: true };
		}
	},

	/** Hand back reserved dice a card refused. */
	refundReserve: {
		async run(conflict, { side, count }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return null;
			conflict.sides[side].reserve = (conflict.sides[side].reserve ?? 0) + Math.max(0, Math.trunc(Number(count) || 0));
			await save(conflict);
		}
	}
});

/**
 * Run one step for each of a group's pairs in turn, stopping at the first that can't.
 * @param {object[]} pairs In the order they resolve.
 * @param {string} action A key of HANDLERS.
 * @returns {Promise<object|null>} The first warning, if any.
 */
async function runPairs(pairs, action) {
	for (const pair of pairs) {
		const fresh = getConflict(pair.id);
		if (!fresh || fresh.status !== "active") continue;
		const answer = await HANDLERS[action].run(fresh, { internal: true }, game.user);
		if (answer?.warning) return answer;
	}
	return null;
}
