import { postNote } from "../../chat/cards.js";
import { money, signed, t } from "../../i18n.js";
import { edgeLapsed } from "../../rules/conflict-scenes.js";
import { findStrategy } from "../../rules/conflict-strategies.js";
import { parseCount } from "../../rules/modifiers.js";
import {
	CONFLICT_TYPES, FLAT_ACTIVATIONS, MANHUNT_SPENDING, PACES, ROLES, SIDES, clampLead, crisisPrompts, flatActivatable, incentivesOf, moneyOffer, oneSpendingBand, otherSide, roleOf, sideOf, smashAfter, strategyUse
} from "../../rules/conflicts.js";
import { sureRound } from "../../rules/sure-success.js";
import { PHOTO_FINISH, calledPenalty, greatEscape, photoFinished } from "../../rules/vehicle-feats.js";
import { capitalScaleLoses, capitalScaleRound } from "../../rules/vehicle-qualities.js";
import { SETTINGS, getSetting, setSetting } from "../../settings.js";
import { actorRules, refundRuleUses, spendRuleUses, usesLeftFor } from "../feat-rules.js";
import { documentOf as actorOf } from "../vehicle-feats.js";
import {
	bribeFloor,
	conflictRoundLength,
	controlsSide,
	featMoveProblem,
	flatBonus,
	flightTieBonus,
	groupPairs,
	isManeuverCheck,
	levelsOf,
	pendingCrisis,
	rememberPick,
	sideFacts,
	sideModifiers,
	sideStrategies,
	typedStat
} from "./reading.js";
import { helperRolls, readRoll, syncHelp } from "./rolls.js";
import { durationLabel, postBegins, postConflictCard, postRoundCard, save, saveAndBegin, sideName } from "./run.js";
import { leadFollows } from "../../rules/conflict-start.js";
import { barredRefusal } from "./changes.js";
import { leadEnding, markEnded, postEnding } from "./endings.js";
import { buildPairs, conflictEffects, refreshSide, suggestedLead } from "./setup.js";
import { recordCash } from "../cash.js";
import { spendGcDice, spendRollerDice } from "../action-dice.js";
import { HANDLERS } from "./handlers.js";
import { altitudeWithSmash, chasePatch, mismatchedChase } from "./chases.js";
import { conflictKind, registerConflictKind } from "./kinds.js";
import { settleCards } from "./actions-cards.js";
import { noteLeftover } from "./undo-notes.js";
import { roundRecord, withNudge, withRecord } from "../../rules/conflict-record.js";
import { SIDE_PICK_QUERY } from "./constants.js";
import { queryUser } from "../../queries.js";

/**
 * The role whose capital-scale vehicle loses this chase round's opposed Maneuver check outright (p294; M146): both
 * sides roll Maneuver checks, each from a vehicle, and only one of them is capital scale. Null otherwise.
 * @param {object} conflict
 * @returns {"predator"|"prey"|null}
 */
function capitalScaleLoser(conflict) {
	if (conflict.type !== "chase" || !SIDES.every((side) => isManeuverCheck(conflict, side))) return null;
	const qualities = Object.fromEntries(SIDES.map((side) => {
		const vehicle = actorOf(conflict.sides[side]?.vehicle);
		return [side, vehicle?.type === "vehicle" ? vehicle.system.qualityList ?? [] : null];
	}));
	const side = SIDES.find((key) => capitalScaleLoses(qualities[key], qualities[otherSide(key)]));
	return side ? roleOf(conflict, side) : null;
}

/**
 * A feat's or class ability's move, once its rule is known (HANDLERS.featMove).
 * @param {object} conflict
 * @param {{side: string, move: string, strategy: string, value: number|string, type: string, source: string}} data
 * @returns {Promise<{done: true}|{warning: string}>}
 */
async function makeFeatMove(conflict, { side, move, strategy = "", value = 0, type = "", role = "", source = "" }) {
	const problem = featMoveProblem(conflict, side, move, strategy, type, role);
	if (problem) return { warning: problem };
	const other = otherSide(side);
	const words = { name: sideName(conflict, side), other: sideName(conflict, other), source: String(source || t("spycraft.vehicleFeats.changeSource")) };
	if (move === "pace") {
		// Breaking Points halves the round, Hold Out doubles it, for +1 error range on the side's check (p210–211).
		if (readRoll(conflict, side)) return { warning: "spycraft.conflict.pace.rolled" };
		if (!PACES[value]) return { warning: "spycraft.conflict.notNow" };
		conflict.paced = { ...(conflict.paced ?? {}), [side]: { round: conflict.round, pace: value } };
		conflict.duration = conflictRoundLength(conflict, conflict.step === "roll" ? { predatorStrategy: conflict.strategies[conflict.predator] } : {});
		await save(conflict);
		const length = conflict.duration == null ? t("spycraft.conflict.pace.later") : durationLabel(conflict.duration);
		await postConflictCard(conflict, { title: t("spycraft.vehicleFeats.moveTitle"), lines: [{ text: t(`spycraft.conflict.pace.${value}`, { ...words, length }) }] });
		return { done: true };
	}
	// Defensive Driving: the opponent makes a Crisis check as a Crisis Advantage would have them (p194; M108).
	if (move === "giveCrisis") {
		const role = roleOf(conflict, other);
		const prompt = crisisPrompts(conflict, roleOf(conflict, side), 1, levelsOf(conflict)).find((entry) => entry.role === role);
		conflict.prompts = [{ kind: "crisis", side: other, dc: prompt.dc, skip: prompt.skip, id: foundry.utils.randomID(), status: "", flat: null, given: side }];
		conflict.step = "prompts";
		await save(conflict);
		await postConflictCard(conflict, { title: t("spycraft.vehicleFeats.moveTitle"), lines: [{ text: t("spycraft.vehicleFeats.moves.giveCrisis", { ...words, dc: prompt.dc }) }] });
		return { done: true };
	}
	// Offensive Driving: the side's Crisis passes with no check or save (p194; M108).
	if (move === "skipCrisis") {
		const pending = pendingCrisis(conflict, side);
		pending.status = "pass";
		pending.ignored = true;
		await save(conflict);
		await postConflictCard(conflict, { title: t("spycraft.vehicleFeats.moveTitle"), lines: [{ text: t("spycraft.vehicleFeats.moves.skipCrisis", words) }] });
		return { done: true };
	}
	if (move === "photoFinish") {
		// Every participant of every pair, the mover's side included (p195).
		const pairs = groupPairs(conflict);
		for (const pair of pairs) {
			for (const key of SIDES) {
				const side = pair.sides[key];
				side.stats = photoFinished(side.stats);
				// The drop lasts the chase, as the side's Ratings are read again (M158).
				const shift = side.shift ?? {};
				side.shift = { ...shift, acceleration: (shift.acceleration ?? 0) - PHOTO_FINISH, turning: (shift.turning ?? 0) - PHOTO_FINISH };
			}
		}
		// Once a round for a side, or the ratings could be driven down without end (the plan's reading of p195; M157).
		const own = pairs.find((pair) => pair.id === conflict.id) ?? conflict;
		own.photoFinish = { ...(own.photoFinish ?? {}), [side]: conflict.round };
		await save(...pairs);
	} else {
		if (move === "call") conflict.calls = { ...(conflict.calls ?? {}), [side]: { strategy, value: Math.max(0, Math.trunc(Number(value) || 0)) } };
		if (move === "lock") conflict.lockNext = { ...(conflict.lockNext ?? {}), [other]: "same" };
		if (move === "change") conflict.locks = { ...(conflict.locks ?? {}), [side]: "different", [other]: "different" };
		await save(conflict);
	}
	const strategyName = strategy ? t(`spycraft.conflict.strategies.${strategy}`) : "";
	await postConflictCard(conflict, { title: t("spycraft.vehicleFeats.moveTitle"), lines: [{ text: t(`spycraft.vehicleFeats.moves.${move}`, { ...words, strategy: strategyName, by: PHOTO_FINISH }) }] });
	return { done: true };
}

// ---------- The actions ----------

/**
 * Spend the use a class ability's Strategy costs (p369, p374, p377–378, p386; M108): 1 use of the first ability holding
 * one, as strategyUse picks it, when `on` is when that ability spends it. The Getaway adds its Advantages (p85). An NPC,
 * or a side with no character, spends nothing.
 * @param {object} conflict
 * @param {string} side
 * @param {"win"|"choice"} [on="win"] As the side wins, or as its Strategy is revealed (Insane Stunt, The Getaway; F-300).
 * @returns {Promise<{name: string, more: number, actor: string, spent: object[]}|null>}
 */
async function spendStrategyUse(conflict, side, on = "win") {
	const strategy = findStrategy(conflict.type, conflict.strategies?.[side]);
	const actor = actorOf(conflict.sides[side]?.roller);
	if (!strategy?.requires.some((term) => term.uses) || actor?.type !== "agent") return null;
	// A use spent choosing the Strategy this round isn't spent again by its win, which keeps its extra Advantages.
	const chosen = conflict.strategyChosen?.[side];
	if (on === "win" && chosen?.round === conflict.round) return { ...chosen, chosen: true };
	const use = strategyUse(strategy, sideFacts(conflict, side));
	if (!use || use.on !== on) return null;
	const left = usesLeftFor(actor);
	const rule = actorRules(actor).find((entry) => entry.id === use.rule && entry.uses && left(entry) > 0);
	if (!rule) return null;
	noteLeftover("uses");
	const spent = await spendRuleUses(actor, [rule]);
	const more = rule.key === "getawayAdvantages" ? Math.max(0, Math.trunc(Number(rule.value) || 0)) : 0;
	return { name: rule.name, more, actor: actor.uuid, spent };
}

/**
 * The Strategy use a round resolved again spends (M157): the first resolution's, when the same side wins again;
 * otherwise that one is given back and the new winner's is spent.
 * @param {object} conflict
 * @param {string} side The winner.
 * @param {object|null|undefined} before What the first resolution spent.
 * @returns {Promise<object|null>}
 */
async function strategyUseAgain(conflict, side, before) {
	if (before?.side === side) return before;
	// A use spent choosing the Strategy stays spent, whoever wins (F-300).
	if (before?.spent?.length && !before.chosen) await refundRuleUses(actorOf(before.actor), before.spent);
	return spendStrategyUse(conflict, side);
}

/**
 * Whether a step may run on its own: a group's pairs run each step together (p366, p385).
 * @param {object} conflict
 * @param {object} data
 * @returns {object|null} A warning, or null.
 */
export const needsGroup = (conflict, data) => (conflict.group && !data?.internal ? { warning: "spycraft.conflict.useGroup" } : null);

/**
 * Read an interrogation's money offer against the Prey's bribe minimum (Table 6.11 ††, p383; M159): each doubling of it
 * adds +2, and less than the minimum is no offer. A blank offer leaves the doublings as they were typed before.
 * @param {object} conflict Changed in place.
 * @param {unknown} value The offer typed.
 */
function settleMoneyOffer(conflict, value) {
	const offer = parseCount(value);
	conflict.setup.moneyOffer = offer;
	const read = offer == null ? null : moneyOffer(offer, bribeFloor(conflict));
	conflict.setup.moneyShort = Boolean(read?.short);
	if (read) conflict.setup.moneyDoublings = read.doublings;
}

/**
 * The interrogator pays what's still owed of the money offered (Table 6.11 ††; M159), from an agent's cash on hand. One
 * who can't pay it has made no offer. GM only, at the reveal.
 * @param {object} conflict Changed in place.
 * @returns {Promise<{text: string, tone?: string}|null>} The reveal card's line.
 */
async function payMoneyOffer(conflict) {
	const setup = conflict.setup;
	if (conflict.type !== "interrogation" || !incentivesOf(setup).includes("money") || setup.moneyShort || !Number.isFinite(setup.moneyOffer)) return null;
	const owed = setup.moneyOffer - (setup.moneyPaid ?? 0);
	if (owed <= 0) return null;
	const payer = actorOf(conflict.sides[sideOf(conflict, "predator")].roller);
	const name = payer?.name ?? sideName(conflict, sideOf(conflict, "predator"));
	if (payer?.type === "agent" && !(await recordCash(payer, -owed, t("spycraft.conflict.moneyReason", { conflict: conflict.name })))) {
		setup.moneyShort = true;
		return { text: t("spycraft.conflict.moneyUnpaid", { name, amount: money(owed) }), tone: "bad" };
	}
	setup.moneyPaid = setup.moneyOffer;
	noteLeftover("money");
	return { text: t("spycraft.conflict.moneyPaid", { name, amount: money(owed) }) };
}

registerConflictKind("chase", { patch: chasePatch });
registerConflictKind("hacking", {
	patch(conflict, path) {
		// A hack from one of the system's own terminals, or back from one (p374; M159).
		if (/^setup\.(access|terminal)$/.test(path)) refreshSide(conflict, conflict.predator);
		// Another computer brings the software it runs (p279).
		const chosen = /^sides\.([ab])\.computer$/.exec(path)?.[1];
		if (chosen) refreshSide(conflict, chosen);
	}
});
registerConflictKind("manhunt", {
	patch(conflict, path) {
		// Table 6.14's money-spent rows are bands of one sum: ticking one clears the others (p386).
		const key = /^setup\.modifiers\.(\w+)$/.exec(path)?.[1];
		if (MANHUNT_SPENDING.includes(key)) conflict.setup.modifiers = oneSpendingBand(conflict.setup.modifiers, key);
	}
});
registerConflictKind("interrogation", {
	patch(conflict, path, value) {
		// The money offered sets its doublings by the Prey's bribe minimum (Table 6.11 ††; M159).
		if (path === "setup.moneyOffer") settleMoneyOffer(conflict, value);
	}
});

/**
 * Tell the side's other players which Strategy a teammate picked, so they can agree on it in the window (F-055). The
 * world only records that the side picked; each of them keeps the card on their own client, as the picker does. Not
 * awaited: a player away doesn't hold up the pick.
 * @param {object} conflict
 * @param {string} side
 * @param {{strategy: string, pick: string, by: User}} picked
 */
function shareSidePick(conflict, side, { strategy, pick, by }) {
	const data = { id: conflict.id, round: conflict.round, side, strategy, pick };
	for (const user of game.users) {
		if (user.isGM || !user.active || user === by || !controlsSide(conflict, side, user)) continue;
		queryUser(user, SIDE_PICK_QUERY, data, { timeout: 30_000 }).catch((error) => console.warn(error));
	}
}

Object.assign(HANDLERS, {
	create: {
		gm: true,
		create: true,
		async run(_conflict, data) {
			if (!CONFLICT_TYPES[data.type]) return null;
			const pairs = buildPairs(data);
			// A Prey who held out bars the Predator from trying again this mission; the GC can lift it in the Intel window.
			const refused = barredRefusal(...pairs);
			if (refused) return refused;
			for (const conflict of pairs) await save(conflict);
			// A conflict from the dialog posts its "begins" card with its first reveal, its setup settled (M161 item 2).
			for (const conflict of pairs) if (conflict.announced !== false) await postBegins(conflict);
			return { id: pairs[0].id };
		}
	},

	/** The GM changes a number or choice in the tracker. */
	patch: {
		gm: true,
		async run(conflict, { path, value: given }) {
			// The Lead is a number, held from 0 to 10: "5" doesn't become "51" when it's moved (M157).
			const value = path === "lead" ? clampLead(given) : given;
			if (value === null && path === "lead") return null;
			if (!/^(name|lead|combat|note|setup\.[\w.]+|sides\.[ab]\.(label|bonus|roller|helpers|reserve|computer|stats\.\w+|software\.\w+|covers|org\.\w+))$/.test(path)) return null;
			// Whether the Lead follows the rules as the setup changes, until the first reveal (M161 item 2).
			const following = leadFollows(conflict);
			const leadBefore = conflict.lead;
			// Whether the conflict stood decided before the edit: a Crisis may still be waiting on a Lead at its end.
			const decidedBefore = Boolean(leadEnding(conflict));
			foundry.utils.setProperty(conflict, path, value);
			// The GC's Lead stands from now on.
			if (path === "lead") conflict.leadFollows = false;
			// Once the conflict is under way, a hand nudge of the Lead goes in its history (M162 item 1). One made after the
			// round's reveal is where that round's own move starts.
			if (path === "lead" && conflict.startLead != null && conflict.status === "active") {
				conflict.history = withNudge(conflict.history, { round: conflict.round, from: leadBefore, to: value });
				if (conflict.step !== "choose") conflict.roundLead = value;
			}
			// A Rating or computer the GC typed stands when the side's documents are read again, until they let it go (M158).
			const typed = typedStat(path);
			if (typed) conflict.sides[typed.side].typed = { ...(conflict.sides[typed.side].typed ?? {}), [typed.stat]: true };
			conflictKind(conflict.type).patch?.(conflict, path, value);
			// A side's computer gives it its Power Rating (Table 6.6, p373).
			const computer = /^sides\.[ab]\.computer$/.test(path) && value ? actorOf(value) : null;
			if (computer?.system?.computer) foundry.utils.setProperty(conflict, path.replace(/computer$/, "stats.computer"), computer.system.powerValue ?? 0);
			// Before anyone has rolled, the first round's length follows the setup.
			if (conflict.step === "choose" || conflict.step === "paused") conflict.duration = conflictRoundLength(conflict);
			if (following && path !== "lead" && path !== "name" && path !== "note") conflict.lead = suggestedLead(conflict).lead;
			// A Lead the GC moves to 0 or 10 once the conflict is under way ends it there, as a round's would (p365); before
			// the first reveal, the reveal ends it.
			// Any other edit that newly decides it ends it too: a manhunt's publicity reaching its limit calls the hunt off at
			// once (p384), the GC's edit as much as a round's.
			const decides = path === "lead" || !decidedBefore;
			const ending = decides && conflict.startLead != null && conflict.status === "active" ? leadEnding(conflict) : null;
			if (ending) markEnded(conflict, ending.winner);
			await save(conflict);
			if (ending) await postEnding(conflict, ending);
			return null;
		}
	},

	useSuggestedLead: {
		gm: true,
		async run(conflict) {
			conflict.lead = suggestedLead(conflict).lead;
			// Back to following the setup, while round 1's picks are still being made (M161 item 2).
			conflict.leadFollows = true;
			await save(conflict);
		}
	},

	/** A side picks its Strategy in secret (p365). */
	pick: {
		async run(conflict, { side, strategy }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return { warning: "spycraft.conflict.notYourSide" };
			if (conflict.status !== "active" || conflict.step !== "choose") return { warning: "spycraft.conflict.notNow" };
			// Once the opponent has called this side's Strategy aloud, it stands (Driving Instincts, p195; M157).
			if (conflict.calls?.[otherSide(side)]) return { warning: "spycraft.conflict.calledLocked" };
			const option = sideStrategies(conflict, side).find((entry) => entry.strategy.key === strategy);
			if (!option) return { warning: "spycraft.conflict.badStrategy" };
			if (option.met === false) return { warning: "spycraft.conflict.requirementsUnmet" };
			// A fresh id each time, so a client holding an older pick for this side can tell.
			const pick = foundry.utils.randomID();
			await rememberPick(conflict, side, strategy, pick);
			conflict.picked[side] = pick;
			// Who picked, for a side several players play (M160 item 6); never which card.
			conflict.pickedBy = { ...(conflict.pickedBy ?? {}), [side]: user.id };
			await save(conflict);
			shareSidePick(conflict, side, { strategy, pick, by: user });
			return { picked: pick };
		}
	},

	/**
	 * A feat's or class ability's move in a conflict (module/actions/vehicle-feats.js): call the opponent's Strategy
	 * (Driving Instincts, p195), lower every chase participant's ratings (Photo Finish, p195), hold a beaten opponent to
	 * their Strategy (Ghost in the Machine, p39), or make both sides change theirs (Shortest Way to the Heart, p70; The
	 * Game is Afoot and The Truth Will Set You Free, p48; Subvert, p50).
	 */
	featMove: {
		/**
		 * The move is the rule's, read here from the character's own rules by its ref, and its use is spent here, so a
		 * client can't name a feat its character lacks, a use it hasn't got or a bigger penalty (M157).
		 */
		async run(conflict, { side, actor: uuid = "", ref = "", strategy = "" }, user) {
			if (!SIDES.includes(side) || !controlsSide(conflict, side, user)) return { warning: "spycraft.conflict.notYourSide" };
			const entry = conflict.sides[side];
			const actor = actorOf(uuid);
			const onSide = actor && (entry.roller === actor.uuid || (entry.actors ?? []).includes(actor.uuid));
			if (!onSide || !(user.isGM || actor.testUserPermission(user, "OWNER"))) return { warning: "spycraft.conflict.notYourSide" };
			const rule = actorRules(actor).find((candidate) => candidate.kind === "action" && candidate.ref === ref && candidate.conflictMove);
			if (!rule) return { warning: "spycraft.vehicleFeats.noSuchMove" };
			if (rule.uses && usesLeftFor(actor)(rule) <= 0) return { warning: "spycraft.vehicleFeats.noUsesLeft" };
			const answer = await makeFeatMove(conflict, {
				side, strategy, move: rule.conflictMove, value: rule.pace ?? rule.value ?? 0, type: rule.conflict ?? "", role: rule.conflictRole ?? "", source: rule.name
			});
			if (answer?.done) await spendRuleUses(actor, [rule]);
			return answer;
		}
	},

	/** Both sides show their Strategies at once (p365). */
	reveal: {
		gm: true,
		async run(conflict, data) {
			const grouped = needsGroup(conflict, data);
			if (grouped) return grouped;
			if (conflict.step !== "choose" || !SIDES.every((side) => conflict.picked[side])) return { warning: "spycraft.conflict.notBothPicked" };
			// A mismatched chase is settled with one opposed check, not played in rounds (p366).
			if (mismatchedChase(conflict)) return { warning: "spycraft.conflict.mismatchedSingle" };
			const picks = foundry.utils.deepClone(getSetting(SETTINGS.conflictPicks) ?? {});
			const mine = picks[conflict.id] ?? {};
			const lost = SIDES.filter((side) => mine[side]?.round !== conflict.round || mine[side]?.pick !== conflict.picked[side]
				|| !findStrategy(conflict.type, mine[side]?.strategy));
			if (lost.length) {
				// This client never saw the pick (another GM's browser, say): ask for it again.
				for (const side of lost) conflict.picked[side] = false;
				await save(conflict);
				return { warning: "spycraft.conflict.pickLost" };
			}
			for (const side of SIDES) conflict.strategies[side] = mine[side].strategy;
			// An interrogator pays the money they offer once the round's checks are made (Table 6.11 ††; M159).
			const paid = await payMoneyOffer(conflict);
			// Step 2 of the round after Seize Control took a device: the device goes back (p375; M159).
			for (const side of SIDES) {
				const seized = conflict.sides[side].seized?.filter((entry) => entry.round >= conflict.round) ?? [];
				if (seized.length) conflict.sides[side].seized = seized;
				else delete conflict.sides[side].seized;
			}
			// Long Gone chosen only through Bail Out! crashes the side as the round ends (p193; module/actions/drivers.js).
			const bailing = SIDES.filter((side) => sideStrategies(conflict, side).find((option) => option.strategy.key === conflict.strategies[side])?.bailOut);
			for (const side of bailing) conflict.bailingOut = { ...(conflict.bailingOut ?? {}), [side]: conflict.round };
			// Driving Instincts: a right call costs the opponent the caller's Chase feats on their next Maneuver check (p195).
			const calls = SIDES.filter((side) => conflict.calls?.[side]).map((side) => {
				const penalty = calledPenalty(conflict.calls[side], conflict.strategies[otherSide(side)]);
				if (penalty) conflict.sides[otherSide(side)].called = Math.min(conflict.sides[otherSide(side)].called ?? 0, penalty);
				return { text: t(penalty ? "spycraft.vehicleFeats.calledRight" : "spycraft.vehicleFeats.calledWrong", { name: sideName(conflict, side), other: sideName(conflict, otherSide(side)), penalty: signed(penalty) }) };
			});
			for (const side of bailing) calls.push({ text: t("spycraft.drivers.bailingOut", { name: sideName(conflict, side) }), tone: "bad" });
			// Insane Stunt's and The Getaway's use is choosing That's Impossible!, won or lost (p83, p85; F-300).
			for (const side of SIDES) {
				const chosen = await spendStrategyUse(conflict, side, "choice");
				if (!chosen) continue;
				conflict.strategyChosen = { ...(conflict.strategyChosen ?? {}), [side]: { ...chosen, round: conflict.round } };
				calls.push({ text: t("spycraft.conflict.strategyChosenUse", {
					name: sideName(conflict, side), ability: chosen.name, strategy: t(`spycraft.conflict.strategies.${conflict.strategies[side]}`)
				}) });
			}
			delete picks[conflict.id];
			await setSetting(SETTINGS.conflictPicks, picks);

			conflict.duration = conflictRoundLength(conflict, { predatorStrategy: conflict.strategies[conflict.predator] });
			// Some manhunt Strategies stir up publicity whatever the result (Table 6.16 †† and ∆).
			if (conflict.type === "manhunt") {
				for (const side of SIDES) {
					const change = findStrategy("manhunt", conflict.strategies[side])?.publicity ?? 0;
					conflict.setup.publicity = Math.max(0, (conflict.setup.publicity ?? 0) + change);
				}
			}
			conflict.step = "roll";
			// Where the Lead stood as the round was revealed, and as the conflict began, for its history (M162 item 1).
			conflict.roundLead = conflict.lead;
			conflict.startLead ??= conflict.lead;
			const ending = leadEnding(conflict);
			if (ending) markEnded(conflict, ending.winner);
			await saveAndBegin(conflict);
			const lines = SIDES.map((side) => {
				const strategy = findStrategy(conflict.type, conflict.strategies[side]);
				return {
					text: t("spycraft.conflict.chose", {
						name: sideName(conflict, side),
						strategy: t(`spycraft.conflict.strategies.${strategy.key}`),
						modifier: signed(sideModifiers(conflict, side).modifier)
					})
				};
			});
			lines.push(...calls);
			if (paid) lines.push(paid);
			lines.push({ text: t("spycraft.conflict.roundLength", { length: durationLabel(conflict.duration) }) });
			// The round's one card, which its result, Advantages and checks join (M160 item 9).
			await postRoundCard(conflict, "reveal", { lines });
			if (ending) await postEnding(conflict, ending);
		}
	},

	/** The GC rolls for a side with no character: d20 + its bonus and the round's modifiers. */
	flatRoll: {
		gm: true,
		async run(conflict, { side }) {
			if (conflict.step !== "roll" || !SIDES.includes(side)) return { warning: "spycraft.conflict.notNow" };
			// Once: a double-click doesn't roll again over the first (M157).
			if (conflict.flat?.[side]) return { warning: "spycraft.conflict.rolledAlready" };
			const bonus = flatBonus(conflict, side) + sideModifiers(conflict, side).modifier;
			const roll = await new Roll(`1d20 + ${bonus}`).evaluate();
			const natural = roll.dice[0]?.total ?? roll.total - bonus;
			// A flat side's natural 20 is a threat the GC may activate with a GC die, and its natural 1 an error the other side
			// may activate with one of theirs (p98, p365): neither is a critical until it's paid for (flatActivate).
			conflict.flat[side] = { result: roll.total, bonus, natural, success: null };
			await save(conflict);
			await postNote(null, t("spycraft.conflict.flatRolled", { name: sideName(conflict, side), total: roll.total }), { rolls: [roll], mode: "public" });
		}
	},

	/**
	 * Activate a flat side's threat or error with an action die (p98, p365): its threat by the GC, from the GC's pool;
	 * its error by the other side, from that side's roller's pool (the GC's for an NPC or a flat side). Before the round is
	 * resolved, once each.
	 */
	flatActivate: {
		async run(conflict, { side, kind }, user) {
			const flat = conflict.flat?.[side];
			if (conflict.step !== "roll" || !flatActivatable(flat, kind)) return { warning: "spycraft.conflict.notNow" };
			const byGc = kind === "threat";
			const payer = byGc ? side : otherSide(side);
			if (byGc ? !user.isGM : !controlsSide(conflict, payer, user)) return { warning: "spycraft.conflict.notYourSide" };
			const roller = byGc ? null : actorOf(conflict.sides[payer].roller);
			const paid = roller ? await spendRollerDice(roller, 1) : await spendGcDice(1);
			if (!paid) return null;
			flat[FLAT_ACTIVATIONS[kind].sets] = true;
			await save(conflict);
			await postNote(null, t(`spycraft.conflict.flatActivated.${kind}`, { name: sideName(conflict, side), by: sideName(conflict, payer) }), { mode: "public" });
		}
	},

	/** Equal results and bonuses: each side rolls a d20, again until they differ (p93). */
	rollOff: {
		gm: true,
		async run(conflict) {
			const rolls = [];
			do {
				for (const side of SIDES) {
					const roll = await new Roll("1d20").evaluate();
					rolls.push(roll);
					conflict.rollOff[side] = roll.total;
				}
			} while (conflict.rollOff.a === conflict.rollOff.b);
			await save(conflict);
			await postNote(null, t("spycraft.conflict.rolledOff", {
				a: sideName(conflict, "a"), b: sideName(conflict, "b"), aRoll: conflict.rollOff.a, bRoll: conflict.rollOff.b
			}), { rolls, mode: "public" });
		}
	},

	/**
	 * Compare the rolls (p365): the winner, the margin, and critical results'
	 * shift to the Lead. Helpers must have rolled, and their help reaches the
	 * leaders' cards first (p93). A chase's Smash follows the Maneuver threats
	 * and the winner (p367).
	 */
	resolve: {
		gm: true,
		async run(conflict, data) {
			const grouped = needsGroup(conflict, data);
			if (grouped) return grouped;
			if (conflict.step !== "roll") return { warning: "spycraft.conflict.notNow" };
			if (SIDES.some((side) => [...helperRolls(conflict, side).values()].some((roll) => !roll))) return { warning: "spycraft.conflict.waitingForHelpers" };
			for (const side of SIDES) await syncHelp(conflict, side);
			const rolls = Object.fromEntries(SIDES.map((side) => [side, readRoll(conflict, side)]));
			if (SIDES.some((side) => !rolls[side])) return { warning: "spycraft.conflict.waitingForRolls" };
			const byRole = Object.fromEntries(ROLES.map((role) => {
				const side = sideOf(conflict, role);
				return [role, { ...rolls[side], rollOff: conflict.rollOff[side], tieBonus: flightTieBonus(conflict, side, rolls[side]) }];
			}));
			// Long Con's set result, a loser who wins anyway and Behind Closed Doors' Advantage (p34, p70, p79); then a
			// capital-scale vehicle's driver, who loses an opposed Maneuver check whatever the totals (p294; M146).
			const capitalLoser = capitalScaleLoser(conflict);
			const round = capitalScaleRound(sureRound(byRole), capitalLoser);
			if (round.needsRollOff) return { warning: "spycraft.conflict.needsRollOff" };
			// What the round was before it was resolved, so a card changed while the Advantages wait resolves it again, and
			// the rolls as read, to tell a changed card by (actions-cards.js; M157).
			const again = Boolean(data?.again);
			const usedBefore = again ? conflict.strategyUsedBefore : null;
			const lockBefore = again ? conflict.lockNextBefore : null;
			delete conflict.strategyUsedBefore;
			delete conflict.lockNextBefore;
			const { unresolved: _old, ...before } = conflict;
			conflict.unresolved = foundry.utils.deepClone(before);
			conflict.rolled = foundry.utils.deepClone(rolls);
			conflict.results = round.declared ? { ...rolls, [sideOf(conflict, round.declared)]: round.rolls[round.declared] } : rolls;
			if (conflict.type === "chase") {
				const threats = SIDES.filter((side) => rolls[side].threat && (conflict.flat?.[side] || String(rolls[side].check ?? "").startsWith("maneuver")));
				const before = conflict.setup.smash;
				conflict.setup.smash = smashAfter(conflict.setup.smash, round.winner ? sideOf(conflict, round.winner) : null, threats);
				altitudeWithSmash(conflict, before);
				// Last round's Attack and Defense have had their full round once this opposed check is settled (p369).
				for (const side of SIDES) if (edgeLapsed(conflict.sides[side].edge, conflict.round, true)) delete conflict.sides[side].edge;
			}
			if (round.noContest) {
				// Both sides' help went wrong: nobody wins the round (p93).
				conflict.outcome = null;
				conflict.step = "outside";
				conflict.history = withRecord(conflict.history, roundRecord(conflict));
				await save(conflict);
				await settleCards(conflict);
				await postRoundCard(conflict, "result", { heading: t("spycraft.conflict.resolutionHeading"), lines: [{ text: t("spycraft.conflict.noContest"), tone: "bad" }] });
				return null;
			}
			const winner = sideOf(conflict, round.winner);
			conflict.outcome = { winner, margin: round.margin, advantages: round.advantages, shift: round.shift, ruined: SIDES.filter((side) => rolls[side].ruined) };
			// A class ability's Strategy spends a use of the ability as it wins; The Getaway's wins more (p85; M108).
			const used = again ? await strategyUseAgain(conflict, winner, usedBefore) : await spendStrategyUse(conflict, winner);
			conflict.strategyUsed = used ? { ...used, side: winner } : null;
			// A Ghost in the Machine lock the same winner made before the round was resolved again stands.
			if (lockBefore?.winner === winner) conflict.lockNext = lockBefore.lockNext;
			if (used?.more) conflict.outcome.advantages += used.more;
			const sure = [
				used ? t(`spycraft.conflict.${used.chosen ? "strategyChosenWin" : "strategyUse"}${used.more ? "More" : ""}`, { name: sideName(conflict, winner), ability: used.name, count: used.more }) : "",
				round.declared ? t("spycraft.sureSuccess.conflictDeclared", { name: sideName(conflict, sideOf(conflict, round.declared)), result: round.rolls[round.declared].result }) : "",
				round.rescued ? t("spycraft.sureSuccess.conflictRescued", { name: sideName(conflict, winner) }) : "",
				round.moreAdvantages ? t("spycraft.sureSuccess.conflictMoreAdvantages", { name: sideName(conflict, winner), count: round.moreAdvantages }) : "",
				round.capitalLoser ? t("spycraft.conflict.capitalScaleLoses", { name: sideName(conflict, sideOf(conflict, round.capitalLoser)) }) : ""
			].filter(Boolean);
			conflict.lead += round.shift;
			conflict.step = "advantages";
			// A called Strategy's penalty lasts until the side's next Maneuver check, this one (Driving Instincts, p195).
			for (const side of SIDES) {
				if (conflict.sides[side].called && isManeuverCheck(conflict, side)) delete conflict.sides[side].called;
			}
			// The Great Escape: a Prey who wins a chase round by 4 or more gets away, as with Victory (p41).
			const escaped = conflict.type === "chase" && round.winner === "prey" && greatEscape(round.margin, conflictEffects(conflict, winner).preyEscape);
			if (escaped) {
				markEnded(conflict, winner);
				conflict.history = withRecord(conflict.history, roundRecord(conflict));
			}
			await save(conflict);
			if (sure.length) await postRoundCard(conflict, "resolve", { lines: sure.map((text) => ({ text })) });
			if (escaped) {
				await settleCards(conflict);
				await postEnding(conflict, { winner, reason: "spycraft.conflict.greatEscape" });
			}
		}
	}
});
