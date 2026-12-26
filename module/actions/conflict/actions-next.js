import { t } from "../../i18n.js";
import { pairsReached } from "../../rules/conflict-play.js";
import { edgeLapsed, nextLasting, raidPending } from "../../rules/conflict-scenes.js";
import {
	FREE_TO_LEAVE, SIDES, actInfraction, splintered, actQualifies, demandFavor, sideOf, tortureThreshold, transferSeconds, violenceThreshold, worseDuress
} from "../../rules/conflicts.js";
import { documentOf as actorOf } from "../vehicle-feats.js";
import { transferRounds } from "../../rules/core-commands.js";
import { accessPointLeft } from "../../rules/intel.js";
import { removeStatuses } from "../conditions.js";
import { burnFuel } from "../vehicles.js";
import { DAILY_MODIFIERS } from "./constants.js";
import { conflictRoundLength, activePairs, controlsSide, getConflict } from "./reading.js";
import { commandsLeft, durationLabel, postConflictCard, save, sideName } from "./run.js";
import { leadEnding, markEnded, passRoundTime, postEnding } from "./endings.js";
import { freshRound, refreshSide } from "./setup.js";
import { HANDLERS } from "./handlers.js";
import { conflictKind, registerConflictKind } from "./kinds.js";
import { needsGroup } from "./actions-check.js";
import { chaseRunning } from "./actions-endings.js";
import { chaseSideVehicles, smashHolder } from "./chases.js";
import { postTakenOut, takeOutElsewhere, takeOutOfChase } from "./actions-fleet.js";
import { crashBailedOut } from "../drivers.js";
import { wholeNumber } from "../../rules/modifiers.js";
import { noteLeftover } from "./undo-notes.js";
import { hasRoundRecord, roundRecord, withRecord } from "../../rules/conflict-record.js";

// ---------- What each type does between rounds ----------

// A manhunt's Prey-actions rows cover the last 24 hours, so they clear each round (Table 6.14).
registerConflictKind("manhunt", {
	endRound(conflict) {
		for (const key of DAILY_MODIFIERS) delete conflict.setup.modifiers?.[key];
	}
});

// A chase round on its own burns a minute of fuel, and ends a Smash Defense bonus; alongside a combat, the combat's
// rounds see to both (p367).
registerConflictKind("chase", {
	async endRound(conflict) {
		if (conflict.combat) return;
		// What an undo of the round can't take back (M162 item 2): the fuel burnt and the bonus ended.
		const vehicles = chaseSideVehicles(conflict);
		if (vehicles.length) noteLeftover("fuel");
		await burnFuel(vehicles);
		for (const side of SIDES) {
			const holder = smashHolder(conflict.sides[side]);
			if (!holder?.statuses.has("smashDefense")) continue;
			noteLeftover("status");
			await removeStatuses(holder, ["smashDefense"]);
		}
	}
});

// Out in the cold, the minutes spent talking to the outside count each round from none (p377).
registerConflictKind("infiltration", {
	newRound(conflict) {
		conflict.setup.contactMinutes = 0;
	}
});

registerConflictKind("hacking", {
	endRound(conflict) {
		// A file transfer counts down with each round's time; one done is gone (p375; M124).
		if (conflict.setup.transfers) {
			for (const key of SIDES) {
				const left = (conflict.setup.transfers[key]?.seconds ?? 0) - (conflict.duration ?? 0);
				if (left > 0) conflict.setup.transfers[key].seconds = left;
				else delete conflict.setup.transfers[key];
			}
		}
		// An Access Point gives only so many hours at the terminal; then the hacker goes on from their own computer
		// with External Access (p379).
		const point = conflict.setup.access === "internal" ? conflict.setup.accessPoint : null;
		if (!point || accessPointLeft(point.hours, conflict.elapsed) > 0) return [];
		conflict.setup.access = "external";
		conflict.sides[conflict.predator].stats.computer = point.own ?? null;
		return [{ text: t("spycraft.conflict.accessPointOver") }];
	}
});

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
			// A manhunt's Chase is run out first, as a Showdown is fought out (p387; M157).
			if (chaseRunning(conflict)) return { warning: "spycraft.conflict.chaseFirst" };
			// A Raid's escape is settled before the infiltration goes on (p380; M143).
			if (raidPending(conflict)) return { warning: "spycraft.conflictScenes.raidFirst" };
			const checked = Boolean(conflict.outcome);
			// The round ends: a Prey who chose Long Gone through Bail Out! crashes (p193), and its time passes (M123).
			// Whoever crashes is out of the chase, which ends if that empties a side (p367).
			const bailedOut = await crashBailedOut(conflict);
			const takenOut = bailedOut.length ? takeOutOfChase(conflict, bailedOut) : null;
			// Once this chase is saved: its card, and the same crashes out of any other chase that holds them.
			const announceOut = async () => {
				if (!takenOut) return;
				await postTakenOut(conflict, takenOut);
				await takeOutElsewhere(conflict, bailedOut);
			};
			if (takenOut?.ending) {
				markEnded(conflict, takenOut.ending.winner);
				await save(conflict);
				await announceOut();
				return null;
			}
			// A round of a day or more may go on without moving the clock, when the GC says so (M161 item 5).
			if (!data?.keepClock) await passRoundTime(conflict);
			conflict.elapsed += conflict.duration ?? 0;
			// The next round starts now on the game clock, for when a slow one is due (M161 item 5).
			conflict.roundStarted = game.time.worldTime;
			for (const side of SIDES) {
				const entry = conflict.sides[side];
				delete entry.commands;
				entry.elude = Math.max(0, (entry.elude ?? 0) - 1);
				// A Twist lasts until the side's next opposed check.
				if (checked && entry.twist && entry.twist < conflict.round) entry.twist = 0;
			}
			// What the conflict's type does as its round ends, and as the next starts (registerConflictKind below).
			const kind = conflictKind(conflict.type);
			const notes = (await kind.endRound?.(conflict)) ?? [];
			kind.newRound?.(conflict);
			// Last round's Strategies, and the locks on this one's (Ghost in the Machine, Shortest Way to the Heart, p39, p70).
			if (checked) conflict.previous = { ...conflict.strategies };
			// A round played to its end without a record yet goes in the history before it's wiped (M162 item 1).
			if (!hasRoundRecord(conflict.history, conflict.round)) {
				conflict.history = withRecord(conflict.history, roundRecord(conflict));
			}
			conflict.locks = conflict.lockNext ?? {};
			conflict.lockNext = {};
			Object.assign(conflict, freshRound());
			// Each Choose step reads the sides' Ratings afresh from their vehicles and computers (M158).
			for (const key of SIDES) refreshSide(conflict, key);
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
				// A paused round makes no check, so a Splinter it falls in lasts a round more, as a Twist waits for the next
				// opposed check (p369, p372; M157).
				for (const side of SIDES) {
					const splinter = conflict.sides[side].splinter;
					if (splinter && splintered(conflict, side)) conflict.sides[side].splinter = { ...splinter, rounds: splinter.rounds + 1 };
				}
			} else {
				conflict.step = "choose";
				conflict.duration = conflictRoundLength(conflict);
			}
			await save(conflict);
			await announceOut();
			if (notes.length) await postConflictCard(conflict, { title: t("spycraft.conflict.roundTitle", { round: conflict.round }), lines: notes });
		}
	},

	/**
	 * Start an Extract File's transfer for a side (p375–376; M124): full rounds by the file's Complexity DC over the
	 * lower Power Rating of the two computers, after any Research the GC times for an unknown file. While it outlasts a
	 * round, the side takes −4 on that round's opposed check.
	 */
	startTransfer: {
		gm: true,
		async run(conflict, { side, dc, research = 0 }) {
			if (conflict.type !== "hacking" || conflict.status !== "active" || !SIDES.includes(side)) return { warning: "spycraft.conflict.notNow" };
			const target = Math.trunc(Number(dc));
			if (!Number.isFinite(target) || target < 1) return null;
			const rounds = transferRounds(target, SIDES.map((key) => conflict.sides[key].stats?.computer ?? 0));
			const seconds = transferSeconds({ rounds, researchSeconds: Math.max(0, Number(research) || 0) * 60 });
			conflict.setup.transfers = { ...(conflict.setup.transfers ?? {}), [side]: { seconds, rounds } };
			await save(conflict);
			await postConflictCard(conflict, {
				title: t("spycraft.conflict.transferTitle"),
				lines: [{ text: t("spycraft.conflict.transferStarted", { name: sideName(conflict, side), rounds, minutes: Math.max(0, Number(research) || 0) }) }]
			});
			return null;
		}
	},

	/**
	 * An act of violence or torture on an interrogation's Prey (p382–383, p435; M124): the damage card is posted, and
	 * once it deals enough lethal damage (or, for torture, a critical injury) the duress is set to the act. A Prey free
	 * to leave never submits to either.
	 */
	inflict: {
		gm: true,
		async run(conflict, { act, damage, critical = false }) {
			if (conflict.type !== "interrogation" || conflict.status !== "active" || !["violence", "torture"].includes(act)) return { warning: "spycraft.conflict.notNow" };
			if (conflict.setup.situation === FREE_TO_LEAVE) return { warning: "spycraft.conflict.freeToLeave" };
			const prey = actorOf(conflict.sides[sideOf(conflict, "prey")].roller);
			if (!prey) return { warning: "spycraft.conflictEndings.needsRoller" };
			const actKey = act === "torture" ? "actTorture" : "actViolence";
			const amount = wholeNumber(damage);
			const wounds = prey.system.wounds?.max ?? 0;
			const qualifies = actQualifies(act, { damage: amount, wounds, critical });
			if (amount > 0) {
				const { postDamageCard } = await import("../../chat/damage-card.js");
				await postDamageCard(null, {
					target: prey.uuid, targetName: prey.name, weapon: t(`spycraft.conflict.inflict.${actKey}`), formula: String(amount),
					hits: [{ total: amount, boosted: true }], types: ["lethal"]
				}, []);
			}
			// The act sets its row, unless the duress in play is already worse (Table 6.11, p383).
			if (qualifies) conflict.setup.duress = worseDuress(conflict.setup.duress, actKey);
			await save(conflict);
			// What the act costs the interrogator in exposure waits in the ledger for the GC (Table 7.7, p438; M143). The
			// Prey is a bystander as a hit is judged.
			const { flagInfraction, isBystander } = qualifies ? await import("../exposure-flags.js") : {};
			const infraction = qualifies ? actInfraction(act, { bystander: isBystander(prey) }) : null;
			const interrogator = infraction ? actorOf(conflict.sides[sideOf(conflict, "predator")].roller) : null;
			if (interrogator) {
				await flagInfraction(interrogator, infraction.group, infraction.key, t("spycraft.exposureFlags.interrogation", {
					name: interrogator.name, target: prey.name, act: t(`spycraft.conflict.inflict.${actKey}`)
				}));
			}
			const needed = act === "torture" ? tortureThreshold(wounds) : violenceThreshold(wounds);
			await postConflictCard(conflict, {
				title: t(`spycraft.conflict.inflict.${actKey}`),
				lines: [
					{ text: t(qualifies ? "spycraft.conflict.inflict.qualifies" : "spycraft.conflict.inflict.short", { name: prey.name, amount, needed, act: t(`spycraft.conflict.inflict.${actKey}`) }), tone: qualifies ? "bad" : "" },
					{ text: t("spycraft.conflict.inflict.exposure") }
				]
			});
			return null;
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

	/**
	 * A device Seize Control took from the target computer (p375; M159): held until Step 2 of the next round, when the
	 * reveal lets it go. GM only, from the core command that spent the Advantage.
	 */
	seizeDevice: {
		gm: true,
		async run(conflict, { side, device }) {
			const name = String(device ?? "").trim().slice(0, 200);
			if (conflict.type !== "hacking" || conflict.status !== "active" || !SIDES.includes(side) || !name) return { warning: "spycraft.conflict.notNow" };
			conflict.sides[side].seized = [...(conflict.sides[side].seized ?? []), { name, round: conflict.round }];
			await save(conflict);
			return null;
		}
	},

	/** Give back a core command spent on one that didn't run (core-commands.js; M157). GM only. */
	refundCommand: {
		gm: true,
		async run(conflict, { side, grant }) {
			if (conflict.type !== "hacking" || conflict.status !== "active" || !SIDES.includes(side) || !conflict.sides[side].commands) return null;
			const commands = conflict.sides[side].commands;
			conflict.sides[side].commands = { ...commands, [grant]: (commands[grant] ?? 0) + 1 };
			await save(conflict);
			return null;
		}
	},

	/** Reveal every pair's Strategies, in the group's order (p366, p385). */
	groupReveal: {
		gm: true,
		async run(conflict) {
			const pairs = activePairs(conflict);
			// Only the pairs still to reveal: one already shown this round, its partner's pick lost, doesn't hold the rest
			// (M157). Each reveals on its own, so a lost pick stops only its pair.
			const waiting = pairs.filter((pair) => pair.step === "choose");
			if (!waiting.length || pairs.some((pair) => !["choose", "roll"].includes(pair.step))
				|| waiting.some((pair) => !SIDES.every((side) => pair.picked[side]))) return { warning: "spycraft.conflict.groupNotPicked" };
			return runPairs(waiting, "reveal", { each: true });
		}
	},

	/** Resolve every pair's opposed check, in the group's order (p366, p385). */
	groupResolve: {
		gm: true,
		async run(conflict) {
			const pairs = activePairs(conflict);
			if (!pairsReached(pairs, "roll")) return { warning: "spycraft.conflict.groupBehind" };
			return runPairs(pairs.filter((pair) => pair.step === "roll"), "resolve");
		}
	},

	/** Start the next round for every pair, once all have finished this one (p366, p385). */
	groupNext: {
		gm: true,
		async run(conflict, data) {
			const pairs = activePairs(conflict);
			if (pairs.some((pair) => !["outside", "paused"].includes(pair.step))) return { warning: "spycraft.conflict.groupBehind" };
			return runPairs(pairs, "nextRound", { keepClock: Boolean(data?.keepClock) });
		}
	},

	/**
	 * A side calls in a Favor it's owed, giving its opponent a point of Lead (p389). A favor won with a Strategy Table 6.17
	 * marks adds the minutes it takes to this round (p390; M143).
	 */
	demandFavor: {
		async run(conflict, { side, minutes = 0 }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return { warning: "spycraft.conflict.notYourSide" };
			// A favor still owed when the seduction ended may be called in after it, with no Lead to move (p389, p492).
			const after = conflict.status === "ended";
			if (conflict.status !== "active" && !after) return { warning: "spycraft.conflict.notNow" };
			const result = demandFavor(conflict, side, { minutes });
			if (!result) return null;
			const next = result.conflict;
			const ending = after ? null : leadEnding(next);
			if (ending) markEnded(next, ending.winner);
			await save(next);
			const lines = [
				{ text: t("spycraft.conflict.favorCalled", { name: sideName(next, side), penalty: result.favor.penalty }) },
				{ text: after ? t("spycraft.conflict.favorAfter") : t("spycraft.conflict.leadMoved", { from: conflict.lead, to: next.lead }) }
			];
			if (result.seconds) lines.push({ text: t("spycraft.conflict.favorTime", { time: durationLabel(result.seconds), round: durationLabel(next.duration) }) });
			await postConflictCard(next, { title: t("spycraft.conflict.favorTitle"), lines });
			if (ending) await postEnding(next, ending);
		}
	},

	/**
	 * Spend dice set aside for a side's checks in this conflict (p387). The spend is kept by a token, so the card can
	 * hand back only what it took (M157).
	 */
	spendReserve: {
		async run(conflict, { side, count }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return { warning: "spycraft.conflict.notYourSide" };
			const amount = Math.max(0, Math.trunc(Number(count) || 0));
			if (conflict.status !== "active" || (conflict.sides[side].reserve ?? 0) < amount) return { warning: "spycraft.conflict.noReserve" };
			const token = foundry.utils.randomID();
			conflict.sides[side].reserve -= amount;
			conflict.sides[side].reserveSpends = keepSpend(conflict.sides[side].reserveSpends, token, amount);
			await save(conflict);
			return { spent: true, token };
		}
	},

	/** Hand back reserved dice a card refused: no more than the spend its token names, once (M157). */
	refundReserve: {
		async run(conflict, { side, count, token }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return null;
			const spends = conflict.sides[side].reserveSpends ?? {};
			const held = Object.hasOwn(spends, token ?? "") ? spends[token] : 0;
			const amount = Math.min(held, Math.max(0, Math.trunc(Number(count) || 0)));
			if (!held) return { warning: "spycraft.conflict.noRefund" };
			const { [token]: _gone, ...rest } = spends;
			conflict.sides[side].reserveSpends = rest;
			conflict.sides[side].reserve = (conflict.sides[side].reserve ?? 0) + amount;
			await save(conflict);
			return { refunded: amount };
		}
	}
});

/** How many reserve spends a side keeps the tokens of: a refund follows its spend at once. */
const KEPT_SPENDS = 10;

/**
 * A side's reserve spends with one more, the oldest dropped past KEPT_SPENDS.
 * @param {Record<string, number>|undefined} spends
 * @param {string} token
 * @param {number} amount
 * @returns {Record<string, number>}
 */
const keepSpend = (spends, token, amount) => Object.fromEntries([...Object.entries(spends ?? {}), [token, amount]].slice(-KEPT_SPENDS));

/**
 * Run one step for each of a group's pairs in turn, stopping at the first that can't.
 * @param {object[]} pairs In the order they resolve.
 * @param {string} action A key of HANDLERS.
 * @param {{each?: boolean}} [options] each: go on past a pair that can't, for a step each pair takes alone (M157).
 * @returns {Promise<object|null>} The first warning, if any.
 */
async function runPairs(pairs, action, { each = false, keepClock = false } = {}) {
	let first = null;
	for (const pair of pairs) {
		const fresh = getConflict(pair.id);
		if (!fresh || fresh.status !== "active") continue;
		const answer = await HANDLERS[action].run(fresh, { internal: true, keepClock }, game.user);
		if (answer?.warning && !each) return answer;
		first ??= answer?.warning ? answer : null;
	}
	return first;
}
