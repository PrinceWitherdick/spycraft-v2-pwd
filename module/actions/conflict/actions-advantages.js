import { postNote } from "../../chat/cards.js";
import { postDamageCard } from "../../chat/damage-card.js";
import { signed, t } from "../../i18n.js";
import { impactDamage } from "../../rules/conflict-play.js";
import { holdStress, quickWinner } from "../../rules/conflict-endings.js";
import { FIGHTS, chaseEdge } from "../../rules/conflict-scenes.js";
import {
	SOFTWARE_SKIP,
	applyAdvantages,
	ROLES,
	inFavorOf,
	otherSide,
	resolveCrisis,
	roleOf,
	sideOf,
	smashAfter
} from "../../rules/conflicts.js";
import { giveRollerDice } from "../action-dice.js";
import { activeCampaign } from "../campaign.js";
import { snap } from "../conflict-scenes.js";
import { applyDamage } from "../damage.js";
import { addEffects } from "../intel.js";
import { documentOf as actorOf } from "../vehicle-feats.js";
import { charactersOf, controlsSide, flatBonus, getConflict, levelsOf, sideAdvantages } from "./reading.js";
import { promptStatus, readRoll } from "./rolls.js";
import { advantageEntry, postConflictCard, postRoundCard, save, sideName } from "./run.js";
import { advantageChanges, conspiracyChange, effectBase, lastingEffects } from "./changes.js";
import { convertRounds, earmarkDice, leadEnding, markEnded, postEnding } from "./endings.js";
import { conflictEffects, withRoomEase } from "./setup.js";
import { HANDLERS } from "./handlers.js";
import { altitudeWithSmash, chaseSpeedOf, crashSide, crashTargets, crashedOut, grantSmashDefense } from "./chases.js";
import { postTakenOut, takeOutElsewhere, takeOutOfChase } from "./actions-fleet.js";
import { settleCards } from "./actions-cards.js";
import { noteLeftover } from "./undo-notes.js";
import { roundRecord, withRecord } from "../../rules/conflict-record.js";

// ---------- The actions: Advantages and the checks they call for ----------

Object.assign(HANDLERS, {
	/** The winner's Advantages (p365–390). */
	advantages: {
		async run(conflict, { choices = {}, spendSmash = false, room = null, smashInstead = 0, impactTarget = "", wipes = 0 }, user) {
			if (conflict.step !== "advantages" || !conflict.outcome) return { warning: "spycraft.conflict.notNow" };
			const winnerSide = conflict.outcome.winner;
			if (!controlsSide(conflict, winnerSide, user)) return { warning: "spycraft.conflict.notYourSide" };
			const winner = roleOf(conflict, winnerSide);
			const loserSide = otherSide(winnerSide);
			const offered = sideAdvantages(conflict, winnerSide);
			const counts = Object.fromEntries(Object.entries(choices)
				.map(([key, value]) => [key, Math.max(0, Math.trunc(Number(value) || 0))])
				.filter(([key, value]) => value > 0 && offered.includes(key)));
			const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
			if (total > conflict.outcome.advantages) return { warning: "spycraft.conflict.tooManyAdvantages" };
			// A chase's Room Advantage needs its grade, or it would be lost without a word (M157).
			if (counts.room && conflict.type === "chase" && !room) return { warning: "spycraft.conflict.roomNoGrade" };

			const levels = levelsOf(conflict);
			// Permanent Record's Shred takes more (p76; M93).
			const coverCut = counts.shred ? Number(conflictEffects(conflict, winnerSide).coverCut) || 0 : 0;
			// Speed-frame and thriller move each Lead Advantage (p410).
			const result = applyAdvantages(withRoomEase(conflict), {
				winner, choices: counts, spendSmash, levels, room, smashInstead, wipes, leadShift: activeCampaign().leadAdvantage, coverCut
			});
			const next = result.conflict;
			next.applied = { choices: counts, lead: result.lead };
			// Core Command and Seize Control give the winner commands on the opponent's computer this round (p375).
			if (conflict.type === "hacking" && (counts.coreCommand || counts.seizeControl)) {
				next.sides[winnerSide].commands = { advantage: counts.coreCommand ?? 0, seize: counts.seizeControl ?? 0 };
			}
			next.prompts = result.prompts.map((prompt) => ({ ...prompt, id: foundry.utils.randomID(), status: "", flat: null }));
			next.changes = [...(next.changes ?? []), ...advantageChanges(conflict, winnerSide, counts, { coverCut })];
			if (conflict.type === "chase") {
				altitudeWithSmash(next, conflict.setup.smash);
				// Attack and Defense give their bonus against the other chase participants for 1 full round (p369).
				const edge = chaseEdge(counts, conflict.round);
				if (edge) next.sides[winnerSide].edge = edge;
			}
			// A Showdown or Confront becomes a fight that decides the conflict (p380, p387).
			const fight = Object.keys(FIGHTS).find((key) => counts[key] && FIGHTS[key].conflict === conflict.type);
			if (fight) next.fight = { kind: fight, status: "pending", combat: "", fighters: null, round: conflict.round };
			// A Raid holds the infiltration until the Predator gets out or is caught, the GC's word (p380; M143).
			if (counts.raid && conflict.type === "infiltration") next.raid = { status: "pending", round: conflict.round };
			// An Impact between vehicles lets the winner's people leap aboard, with the GC's permission (p369).
			if (counts.impact && conflict.type === "chase") next.leap = impactLeap(conflict, winnerSide, impactTarget);
			next.step = next.prompts.length ? "prompts" : "outside";
			// A Crisis taken in the round the Lead ends a chase is rolled first, and the Lead ends it once the checks are
			// settled (p365 Step 3 applies every Advantage before the Lead is read; M158, the plan's Q2 default).
			const crisisFirst = conflict.type === "chase" && !result.ended && next.prompts.some((prompt) => prompt.kind === "crisis") && Boolean(leadEnding(next));
			const ending = result.ended ? { winner: result.ended, reason: result.reason ? `spycraft.conflict.endReasons.${result.reason}` : "spycraft.conflict.advantageEnds" }
				: crisisFirst ? null : leadEnding(next);
			if (ending) markEnded(next, ending.winner);
			// The round as it was played, for the strip under the board and the ending card (M162 item 1).
			next.history = withRecord(next.history, roundRecord(next));
			// The round's rolls are spent: nothing resolves it again, and its cards take no more boosts (M157).
			delete next.unresolved;
			await save(next);
			await settleCards(next);

			const lines = [{
				text: t("spycraft.conflict.wonRound", { name: sideName(conflict, winnerSide), margin: conflict.outcome.margin }),
				tone: "good"
			}];
			if (conflict.outcome.shift) lines.push({ text: t("spycraft.conflict.criticalShift", { shift: signed(conflict.outcome.shift) }) });
			if (result.lead.from !== result.lead.to) lines.push({ text: t("spycraft.conflict.leadMoved", result.lead) });
			if (next.predator !== conflict.predator) lines.push({ text: t("spycraft.conflict.swapped"), tone: "bad" });
			if (next.setup.room !== conflict.setup.room) lines.push({ text: t("spycraft.conflict.roomNow", { room: t(`spycraft.conflict.room.${next.setup.room}`) }) });
			for (const note of result.notes) lines.push({ text: t(`spycraft.conflict.notes.${note}`) });
			if (crisisFirst) lines.push({ text: t("spycraft.conflict.fleet.crisisFirst") });
			if (next.sides[winnerSide].commands && !actorOf(next.sides[loserSide].computer)) lines.push({ text: t("spycraft.coreCommand.noTarget") });
			const advantages = Object.entries(counts).map(([key, count]) => advantageEntry(conflict.type, key, count));
			await postRoundCard(next, "result", { heading: t("spycraft.conflict.resolutionHeading"), lines, advantages });

			// Stress hits everyone but the winner, and can't be recovered until the conflict ends (p369): the conflict holds
			// what it dealt, which recovery can't go below while it runs (module/actions/social.js heldStress).
			if (result.stress) {
				const dealt = await stressSide(next, loserSide, result.stress);
				const fresh = getConflict(next.id);
				if (fresh && Object.keys(dealt).length) {
					fresh.heldStress = Object.entries(dealt).reduce((held, [uuid, amount]) => holdStress(held, uuid, amount), fresh.heldStress);
					await save(fresh);
				}
			}
			// Revelation's bonus dice (p372, p380): the book sets no limit on spending them, and the GC gains none for them.
			if (result.dice) await giveDice(next, winnerSide, result.dice);
			if (counts.impact && conflict.type === "chase") await dealImpact(conflict, winnerSide, counts.impact, impactTarget);
			if (result.notes.includes("smashDefense")) await grantSmashDefense(next, winnerSide);
			const lasting = lastingEffects(next, winnerSide, counts);
			if (lasting.length) noteLeftover("intel");
			await addEffects(lasting);
			// A Raid's escape gives the Prey dice as many as the Lead, for the Predator alone (p380).
			if (counts.raid && conflict.type === "infiltration") await earmarkDice(next, "spycraft.conflictScenes.fromRaid");
			// Each Convert plays a round of the organization's seduction of the infiltrator (p379).
			if (counts.convert && conflict.type === "infiltration" && !ending) await convertRounds(next, counts.convert);
			if (ending) await postEnding(next, ending);
		}
	},

	/** A controller skips a Crisis, Trace or Probe check, giving up Lead instead (p369, p375). */
	promptSkip: {
		async run(conflict, { prompt: promptId }, user) {
			const prompt = conflict.prompts.find((entry) => entry.id === promptId);
			if (!prompt || !["crisis", "trace", "probe"].includes(prompt.kind)) return null;
			if (!controlsSide(conflict, prompt.side, user)) return { warning: "spycraft.conflict.notYourSide" };
			// Only while the prompts wait, and only one not yet settled or rolled: a failed check can't be skipped after (M157).
			if (conflict.status !== "active" || conflict.step !== "prompts" || prompt.status || readRoll(conflict, prompt.side, prompt)) return { warning: "spycraft.conflict.skipTooLate" };
			prompt.status = "skip";
			await save(conflict);
		}
	},

	/** The GM sets a prompt's result, for a check rolled some other way. */
	promptSet: {
		gm: true,
		async run(conflict, { prompt: promptId, status }) {
			const prompt = conflict.prompts.find((entry) => entry.id === promptId);
			if (!prompt || !["pass", "fail", "skip", ""].includes(status)) return null;
			prompt.status = status;
			await save(conflict);
		}
	},

	/** The GC rolls a prompt for a side with no character. */
	promptFlat: {
		gm: true,
		async run(conflict, { prompt: promptId }) {
			const prompt = conflict.prompts.find((entry) => entry.id === promptId);
			if (!prompt) return null;
			// Once, while the prompts wait (M157).
			if (conflict.step !== "prompts" || prompt.flat || prompt.status) return { warning: "spycraft.conflict.rolledAlready" };
			const bonus = flatBonus(conflict, prompt.side);
			const roll = await new Roll(`1d20 + ${bonus}`).evaluate();
			prompt.flat = { result: roll.total, bonus, natural: roll.total - bonus, critical: false, criticalFailure: false, success: roll.total >= prompt.dc };
			await save(conflict);
			await postNote(null, t("spycraft.conflict.promptRolled", { name: sideName(conflict, prompt.side), total: roll.total, dc: prompt.dc }), {
				rolls: [roll], mode: "public"
			});
		}
	},

	/** Settle the checks the Advantages called for (p369–387). */
	resolvePrompts: {
		gm: true,
		async run(conflict) {
			if (conflict.step !== "prompts") return { warning: "spycraft.conflict.notNow" };
			const statuses = conflict.prompts.map((prompt) => promptStatus(conflict, prompt));
			if (statuses.some((status) => !status)) return { warning: "spycraft.conflict.waitingForPrompts" };
			const lines = [];
			const effects = [];
			let winner = null;
			// Why a check ended it: a failed one, unless a quick version's check passed.
			let decidedBy = "spycraft.conflict.checkDecides";
			let crashed = [];
			const snapped = [];
			const crisis = conflict.prompts.filter((prompt) => prompt.kind === "crisis");
			if (crisis.length) {
				// Each participant makes it; a side fails only when all of them do (p369, p372; M123).
				const byRole = Object.fromEntries(ROLES.map((role) => [role, crisis.filter((prompt) => roleOf(conflict, prompt.side) === role).map((prompt) => promptStatus(conflict, prompt))]));
				const settled = resolveCrisis(conflict.type, byRole);
				conflict.lead += settled.shift;
				for (const role of settled.failed) {
					lines.push({ text: t(`spycraft.conflict.crisisFailed.${conflict.type}`, { name: sideName(conflict, sideOf(conflict, role)) }), tone: "bad" });
				}
				const failing = crisis.filter((prompt) => promptStatus(conflict, prompt) === "fail");
				// Failing a brainwashing's Crisis save snaps whoever made it (p372).
				if (conflict.type === "brainwashing") snapped.push(...failing.map((prompt) => actorOf(prompt.actor || conflict.sides[prompt.side].roller)).filter(Boolean));
				// In a chase, only those who fail crash: their vehicle, or themselves on foot (p369; M123).
				crashed = conflict.type === "chase" ? failing.map((prompt) => ({ side: prompt.side, actor: prompt.actor ?? "" })) : [];
				if (settled.winner === "none") winner = "none";
				else if (settled.winner) winner = sideOf(conflict, settled.winner);
				// A threat with a Crisis's Maneuver check moves Smash too (p367).
				if (conflict.type === "chase") {
					const threats = crisis.filter((prompt) => readRoll(conflict, prompt.side, prompt)?.threat).map((prompt) => prompt.side);
					conflict.setup.smash = smashAfter(conflict.setup.smash, null, threats);
				}
			}
			for (const prompt of conflict.prompts.filter((entry) => entry.kind !== "crisis")) {
				const status = promptStatus(conflict, prompt);
				const name = sideName(conflict, prompt.side);
				switch (prompt.kind) {
					case "trace":
					case "probe": {
						const winnerRole = roleOf(conflict, prompt.winner);
						if (status === "skip") conflict.lead += inFavorOf(winnerRole, SOFTWARE_SKIP);
						if (status === "fail") {
							lines.push({ text: t(`spycraft.conflict.promptFailed.${prompt.kind}`, { name }), tone: "bad" });
							// A traced invader loses the hack if the defender chooses (p376), which they always would.
							if (prompt.kind === "trace" && winnerRole === "prey") winner = prompt.winner;
							// The traced character's location is enough to start a manhunt (p376; M123): the GC's button.
							if (prompt.kind === "trace") conflict.traced = { hunter: prompt.winner, hunt: "" };
							// A failed Probe lets its winner run a core command at once (p375).
							if (prompt.kind === "probe") {
								const commands = conflict.sides[prompt.winner].commands ?? {};
								conflict.sides[prompt.winner].commands = { ...commands, probe: (commands.probe ?? 0) + 1 };
							}
						}
						break;
					}
					case "conspiracy": {
						if (status === "fail") conflict.lead += 1;
						lines.push({ text: t(`spycraft.conflict.conspiracy.${status}`, { name }) });
						// The turned characters stay neutral and out of the organization's fights for the mission (p379): the GC
						// picks them from the organization's members, or without one notes how many.
						if (status === "pass") {
							const organization = actorOf(conflict.sides[otherSide(prompt.side)].organization);
							if (organization?.type === "organization") conflict.changes = [...(conflict.changes ?? []), conspiracyChange(conflict, prompt, organization)];
							else effects.push({ kind: "conspiracy", targets: prompt.targets ?? 1, ...effectBase(conflict, prompt.side) });
						}
						break;
					}
					case "profile":
						// When the profiler arrives, before or after the Prey (Table 6.15, p387; M123).
						if (prompt.delay) {
							const roll = await new Roll(prompt.delay.formula).evaluate();
							lines.push({ text: t(`spycraft.conflict.profileDelay.${prompt.delay.before ? "before" : "after"}`, {
								name, count: roll.total * prompt.delay.times, unit: t(`spycraft.time.${prompt.delay.unit}`), formula: `${prompt.delay.formula}${prompt.delay.times > 1 ? ` × ${prompt.delay.times}` : ""}`
							}) });
						}
						if (status === "pass") conflict.setup.clues = (conflict.setup.clues ?? 0) + 1;
						lines.push({ text: t(`spycraft.conflict.profile.${status === "pass" ? "pass" : "fail"}`, { name }) });
						break;
					// A streamlined interrogation's check decides it (p382).
					case "quick":
						winner = sideOf(conflict, quickWinner(status === "pass"));
						// The check decides it either way: passed, as much as failed (p382; F-069).
						if (status === "pass") decidedBy = "spycraft.conflict.checkPassDecides";
						lines.push({ text: t(`spycraft.conflictEndings.quickResult.${status === "pass" ? "pass" : "fail"}`, { name }) });
						break;
				}
			}
			conflict.prompts = conflict.prompts.map((prompt, index) => ({ ...prompt, status: statuses[index] }));
			conflict.step = "outside";
			// What crashes, read while the sides still hold it; then it's out of the chase, with those aboard (p367; M158).
			const crashes = crashed.map(({ side, actor }) => ({ side, targets: crashTargets(conflict, side, actor) }));
			const mph = chaseSpeedOf(conflict);
			const outUuids = crashes.flatMap(({ targets }) => crashedOut(targets));
			const takenOut = crashes.length ? takeOutOfChase(conflict, outUuids) : null;
			const ending = winner ? { winner, reason: decidedBy } : takenOut?.ending ?? leadEnding(conflict);
			if (ending) markEnded(conflict, ending.winner);
			await save(conflict);
			// A quick version's check posts on its own card, not the round's (F-046).
			const quick = conflict.prompts.length && conflict.prompts.every((prompt) => prompt.kind === "quick");
			if (lines.length && quick) await postConflictCard(conflict, { title: t("spycraft.conflictEndings.quickTitle"), lines });
			else if (lines.length) await postRoundCard(conflict, "checks", { heading: t("spycraft.conflict.promptsTitle"), lines });
			if (takenOut) {
				await postTakenOut(conflict, { out: takenOut.out, ending: null });
				await takeOutElsewhere(conflict, outUuids);
			}
			for (const { side, targets } of crashes) await crashSide(conflict, side, { targets, mph });
			for (const actor of snapped) {
				const { lines: hurt, rolls } = await snap(actor);
				await postNote(actor, [t("spycraft.conflictScenes.snapped", { name: actor.name }), ...hurt].join(" "), { rolls, mode: "public" });
			}
			await addEffects(effects);
			if (ending) await postEnding(conflict, ending);
		}
	}
});

/**
 * Roll a Stress Advantage's damage for each character on a side (p369):
 * `dice`d4 stress each. Vehicles and a side with no characters take none.
 * @param {object} conflict
 * @param {string} side
 * @param {number} dice
 * @returns {Promise<Record<string, number>>} The stress each character's track actually rose by, by UUID.
 */
async function stressSide(conflict, side, dice) {
	const dealt = {};
	for (const actor of charactersOf(conflict.sides[side])) {
		const before = actor.system.stress ?? 0;
		const roll = await new Roll(`${dice}d4`).evaluate();
		await applyDamage(actor, { amounts: [roll.total], types: ["stress"], reason: t("spycraft.conflict.stressReason", { name: conflict.name }) });
		const rose = (actor.system.stress ?? 0) - before;
		if (rose > 0) dealt[actor.uuid] = rose;
		noteLeftover("stress");
	}
	return dealt;
}

/**
 * The leap an Impact between two vehicles offers the winner's people (p369), or null when either side isn't in one.
 * @param {object} conflict The chase as the round was fought.
 * @param {string} winnerSide
 * @param {string} [chosen] The opponent struck, by UUID.
 * @returns {{side: string, vehicle: string, target: string, round: number}|null}
 */
export function impactLeap(conflict, winnerSide, chosen = "") {
	const ours = impactTargetOf(conflict.sides[winnerSide]);
	const theirs = impactTargetOf(conflict.sides[otherSide(winnerSide)], chosen);
	if (ours?.type !== "vehicle" || theirs?.type !== "vehicle") return null;
	return { side: winnerSide, vehicle: ours.uuid, target: theirs.uuid, round: conflict.round };
}

/**
 * Bonus action dice for a side (p372, p387): its agent's pool, or the GC's
 * for an NPC or a side with no character.
 * @param {object} conflict
 * @param {string} side
 * @param {number} count
 */
async function giveDice(conflict, side, count) {
	noteLeftover("dice");
	await giveRollerDice(actorOf(conflict.sides[side].roller), count);
}

/**
 * Who in a chase an Impact strikes on a side (p369): the one chosen, else its
 * vehicle, else the character who rolls.
 * @param {object} side
 * @param {string} [chosen]
 * @returns {Actor|null}
 */
export function impactTargetOf(side, chosen = "") {
	return (side.actors.includes(chosen) ? actorOf(chosen) : null) ?? actorOf(side.vehicle) ?? actorOf(side.roller);
}

/**
 * Post Impact's collision damage (p369) as damage cards, one for the winner
 * and one for the opponent they struck, for the GM or owners to apply
 * (module/chat/damage-card.js).
 * @param {object} conflict The chase as the round was fought.
 * @param {string} winnerSide
 * @param {number} count
 * @param {string} [chosen] The opponent struck, by UUID.
 */
export async function dealImpact(conflict, winnerSide, count, chosen = "") {
	const loserSide = otherSide(winnerSide);
	const targets = { [winnerSide]: impactTargetOf(conflict.sides[winnerSide]), [loserSide]: impactTargetOf(conflict.sides[loserSide], chosen) };
	const participant = (side) => {
		const target = targets[side];
		const foot = target?.type !== "vehicle";
		return { foot, size: (foot ? target?.system?.size : target?.system?.sizeCategory) || "M", result: conflict.results?.[side]?.result ?? 0 };
	};
	const speed = chaseSpeedOf(conflict);
	const damage = impactDamage({ count, speed, winner: participant(winnerSide), loser: participant(loserSide) });
	for (const [side, hit] of [[winnerSide, damage.winner], [loserSide, damage.loser]]) {
		const target = targets[side];
		if (!hit || !target) continue;
		const rolls = hit.formula ? [await new Roll(hit.formula).evaluate()] : [];
		const total = Math.max(0, (rolls[0]?.total ?? hit.amount) - hit.minus);
		noteLeftover("damage");
		await postDamageCard(null, {
			target: target.uuid,
			targetName: target.name,
			weapon: t("spycraft.conflict.impactTitle", { name: conflict.name }),
			formula: hit.formula ?? String(hit.amount),
			hits: [{ total, boosted: true }],
			types: hit.types,
			ap: hit.ap || null,
			against: "melee",
			qualities: hit.takedown ? ["TKD"] : []
		}, rolls);
	}
}
