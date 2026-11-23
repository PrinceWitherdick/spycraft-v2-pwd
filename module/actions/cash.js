import { cardState, commitCheckChange, registerCardControls } from "../chat/check-card.js";
import { checkTitle, money, signed, t, warn } from "../i18n.js";
import { cardOutcome, succeeded } from "../rules/check-card.js";
import {
	GAMES, NO_LIMIT, PLAYS, TABLE_STREAK, canPay, canPlay, gamblingLoss, gamblingPayout, hagglePrice, houseGambler, lotPenalty, playLimit,
	restrictedLotPenalty
} from "../rules/cash.js";
import { lingeringEffects } from "../rules/check-tags.js";
import { cardReading } from "../rules/dc-tables.js";
import { caliberNumeral } from "../rules/wealth.js";
import { wholeNumber } from "../rules/modifiers.js";
import { askFields, askNumber, confirm, formDialog, registerCheckSituation, rollQuickCheck, rollSkillCheck } from "./check.js";
import { sceneCards } from "./check-fields.js";
import { actorRef, missionEpoch, postResult, refuse, registerResult, tierOf } from "./check-results.js";
import { missionThreatLevel, playerAgents } from "./action-dice.js";
import { rederiveActors } from "./scene.js";
import { PERIOD_HOOK } from "../settings.js";
import { recordRestrictedTrust, restrictedStanding } from "./social.js";

/**
 * Money in the field (p219–222, p164–167): each agent's cash on hand this
 * mission, as the mission's Spending Cash plus a ledger of what came in and
 * went out. Bribes, Black Market searches, Haggle and Gambling checks,
 * liquidated assets and Requests for money write to it; anything else is
 * written from the Wealth panel's ledger.
 */

/**
 * An agent's cash this mission, as the agent worked it out (module/data-models/agent.js, module/rules/cash.js).
 * @param {Actor} actor
 * @returns {{start: number, onHand: number, entries: object[]}}
 */
export function cashOf(actor) {
	const system = actor.system;
	const start = system.wealth?.cash ?? 0;
	return { start, onHand: system.cashOnHand ?? start, entries: system.cashEntries ?? [] };
}

/**
 * Whether an agent has the money on hand, warning when not. Other characters' money isn't tracked.
 * @param {Actor} actor
 * @param {number} amount
 * @returns {boolean}
 */
export function hasCash(actor, amount) {
	if (actor?.type !== "agent") return true;
	const { onHand } = cashOf(actor);
	if (canPay(onHand, amount)) return true;
	warn("spycraft.cash.short", { name: actor.name, amount: money(amount), onHand: money(onHand) });
	return false;
}

/**
 * The update that writes money in (positive) or out (negative) to an agent's ledger, dropping earlier missions'
 * entries, for a caller to fold into its own. Money out must be on hand.
 * @param {Actor} actor
 * @param {number} amount
 * @param {string} reason
 * @returns {object|null} Null when there's nothing to write.
 */
export function cashUpdate(actor, amount, reason) {
	const value = Math.trunc(Number(amount)) || 0;
	if (actor?.type !== "agent" || !value) return null;
	if (value < 0 && !hasCash(actor, -value)) return null;
	const { entries } = cashOf(actor);
	return { "system.cashLedger": [...entries, { mission: missionEpoch(), amount: value, reason: String(reason ?? "") }] };
}

/**
 * Write money in (positive) or out (negative) to an agent's ledger (cashUpdate).
 * @param {Actor} actor
 * @param {number} amount
 * @param {string} reason
 * @returns {Promise<boolean>} Whether it was written.
 */
export async function recordCash(actor, amount, reason) {
	const update = cashUpdate(actor, amount, reason);
	if (update) await actor.update(update);
	return Boolean(update);
}

/**
 * Money out of an agent's cash on hand as a check's commit (module/actions/check.js CheckSituation): paid once nothing
 * can call the roll off, and taken back out of the ledger if a later commit calls it off after all, such as a
 * Challenge's money and a Project Investment that together come to more than is on hand (p103–104; M140).
 * @param {Actor} actor
 * @param {number} amount What's paid, positive.
 * @param {string} reason The ledger's line.
 * @returns {{commit: () => Promise<boolean>, undo: () => Promise<void>}}
 */
export function cashCommit(actor, amount, reason) {
	let before = null;
	return {
		async commit() {
			before = foundry.utils.deepClone(actor.system._source.cashLedger ?? []);
			const paid = await recordCash(actor, -amount, reason);
			if (!paid) before = null;
			return paid;
		},
		async undo() {
			if (before === null) return;
			await actor.update({ "system.cashLedger": before });
			before = null;
		}
	};
}

/**
 * The Wealth panel's ledger: this mission's entries, and a line to write money in or out.
 * @param {Actor} actor An agent.
 * @returns {Promise<boolean>}
 */
export async function openLedger(actor) {
	const { start, onHand, entries } = cashOf(actor);
	const form = await formDialog("cash-ledger", {
		start: money(start),
		onHand: money(onHand),
		entries: entries.map((entry) => ({ amount: signed(entry.amount, money), reason: entry.reason, out: entry.amount < 0 })),
		editable: actor.isOwner,
		directionOptions: { out: "spycraft.cash.spend", in: "spycraft.cash.gain" }
	}, t("spycraft.cash.title", { name: actor.name }), { label: t("spycraft.cash.write"), icon: "fa-solid fa-wallet", okIcon: "fa-solid fa-pen" });
	if (!form || !actor.isOwner) return false;
	const amount = Math.abs(Math.trunc(Number(form.amount)) || 0);
	if (!amount) return false;
	return recordCash(actor, form.direction === "in" ? amount : -amount, String(form.reason ?? "").trim() || t("spycraft.cash.noReason"));
}

/* -------------------------------------------- */
/*  Haggle (p164–167)                            */
/* -------------------------------------------- */

/**
 * A Haggle check's situation: buying or selling, the street value and how many items, and who's on the other side.
 * An agent selling their own things or mission gear (module/actions/wealth.js) sells one, from its starting price.
 * @param {Actor} actor
 * @param {{aimedAt: Actor|null, cardExtra: object|null}} context
 */
async function haggleSituation(actor, { aimedAt, cardExtra }) {
	const other = aimedAt && aimedAt !== actor && ["agent", "npc"].includes(aimedAt.type) ? aimedAt : null;
	const sale = cardExtra?.sale ?? null;
	if (sale) {
		// An agent's own restricted thing needs the buyer's trust first (p167; M140).
		const caliber = sale.restricted ? Math.max(1, actor.items.get(sale.item ?? "")?.system.caliber ?? 1) : 0;
		if (caliber && !(await restrictedGate(actor, other, caliber))) return false;
		return {
			reason: t("spycraft.sell.reason", { name: sale.name, price: money(sale.price), value: money(sale.value) }),
			state: { apply: { kind: "haggle", by: "owner", side: "seller", value: sale.price, items: 1, sale, ...(other ? { patient: actorRef(other) } : {}) } }
		};
	}
	const form = await askFields({
		title: t("spycraft.haggle.title"),
		icon: "fa-solid fa-handshake",
		hint: t(other ? "spycraft.haggle.hintTarget" : "spycraft.haggle.hint", { name: other?.name ?? "" }),
		fields: [
			{ name: "side", label: t("spycraft.haggle.side"), options: [{ value: "buyer", label: t("spycraft.haggle.buyer") }, { value: "seller", label: t("spycraft.haggle.seller") }] },
			{ name: "value", label: t("spycraft.haggle.value"), value: 100, min: 0 },
			{ name: "items", label: t("spycraft.haggle.items"), value: 1, min: 1 },
			// Selling Restricted items: the highest Caliber among them, for the buyer's trust check (p167; M140).
			{
				name: "restricted", label: t("spycraft.haggle.restricted.field"), value: "0",
				options: [{ value: "0", label: t("spycraft.haggle.restricted.none") }, ...[1, 2, 3, 4, 5].map((caliber) => ({ value: String(caliber), label: caliberNumeral(caliber) }))]
			}
		],
		ok: t("spycraft.check.roll")
	});
	if (!form) return false;
	const value = wholeNumber(form.value);
	// An item without a street value can't be haggled over (Table 2.46).
	if (!value) return refuse("spycraft.haggle.noValue");
	const items = wholeNumber(form.items, { min: 1 });
	const side = form.side === "seller" ? "seller" : "buyer";
	const caliber = side === "seller" ? wholeNumber(form.restricted) : 0;
	if (caliber && !(await restrictedGate(actor, other, caliber))) return false;
	return {
		modifier: lotPenalty(items),
		reason: t(`spycraft.haggle.reason.${side}`, { value: money(value), items }),
		state: { apply: { kind: "haggle", by: "owner", side, value, items, ...(other ? { patient: actorRef(other) } : {}) } }
	};
}

/**
 * Whether a seller may haggle over Restricted items with a buyer (p167; M140): only once the team has won the buyer's
 * trust with an Impress check this mission. Without it, the seller may make that check now instead, and a failure bars
 * Haggling with the buyer. The buyer must be targeted, since their Resolve/Resist Impress opposes the check.
 * @param {Actor} actor
 * @param {Actor|null} buyer
 * @param {number} caliber The highest Caliber among the restricted items.
 * @returns {Promise<boolean>} Whether the Haggle goes on.
 */
async function restrictedGate(actor, buyer, caliber) {
	if (!buyer) return refuse("spycraft.haggle.restricted.noBuyer");
	const standing = restrictedStanding(actor, buyer);
	if (standing === "trusted") return true;
	if (standing === "barred") return refuse("spycraft.haggle.restricted.barred", { name: buyer.name });
	const penalty = restrictedLotPenalty(caliber);
	if (await confirm(t("spycraft.haggle.restricted.askTitle"), t("spycraft.haggle.restricted.ask", { name: buyer.name, penalty: signed(penalty) }))) {
		await rollQuickCheck(actor, {
			skill: "impress", attribute: "cha",
			modifiers: [{ label: "restricted", name: t("spycraft.haggle.restricted.penalty", { caliber: caliberNumeral(caliber) }), value: penalty }],
			reason: t("spycraft.haggle.restricted.reason", { name: buyer.name, caliber: caliberNumeral(caliber) }),
			aimedAt: buyer,
			extra: {
				apply: { kind: "restrictedTrust", by: "gm", patient: actorRef(buyer), caliber },
				oppose: { check: "resolve.resistImpress", modifier: 0, error: 0 }
			}
		});
	}
	return false;
}

/**
 * A trust check's Apply (p167; M140): won, the team may haggle with the buyer this mission; lost, the roller may not.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} tier
 */
async function applyRestrictedTrust(message, state, tier) {
	const roller = fromUuidSync(state.actor);
	const buyer = fromUuidSync(state.apply.patient?.uuid ?? "");
	if (!roller || !buyer) return warn("spycraft.check.gone");
	const won = succeeded(tier);
	const team = roller.type === "agent" && playerAgents().includes(roller) ? playerAgents() : [roller];
	await recordRestrictedTrust(roller, buyer, won, team);
	await postResult(roller, t("spycraft.haggle.restricted.title", { name: buyer.name }), [
		t(won ? "spycraft.haggle.restricted.won" : "spycraft.haggle.restricted.lost", { name: roller.name, buyer: buyer.name })
	]);
}

/**
 * Roll the other side's Haggle check and make its result the card's DC. GM only.
 * @param {ChatMessage} message
 */
async function rollOtherHaggler(message) {
	const state = cardState(message);
	const other = fromUuidSync(state?.apply?.patient?.uuid ?? "");
	if (!other) return warn("spycraft.check.gone");
	const card = await rollQuickCheck(other, {
		skill: "streetwise", check: "haggle", attribute: "wis",
		reason: t("spycraft.haggle.opposing", { name: fromUuidSync(state.actor)?.name ?? "" })
	});
	if (!card) return;
	if (!(await commitCheckChange(message, { type: "dc", dc: cardOutcome(cardState(card)).result }))) warn("spycraft.check.changeRefused");
}

/**
 * A Haggle check's Apply: the price Table 2.46 and the haggler's tier set, and whether to go through with it. A
 * player character needn't (p165).
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} tier
 */
async function applyHaggle(message, state, tier) {
	const apply = state.apply;
	const roller = fromUuidSync(state.actor);
	if (!roller) return warn("spycraft.check.gone");
	const opposed = state.dcTyped ?? state.dc;
	const { percent, price } = hagglePrice({ streetValue: apply.value, side: apply.side, result: cardOutcome(state).result, opposed, tier });
	const lines = [t(`spycraft.haggle.price.${apply.side}`, { price: money(price), percent, value: money(apply.value) })];
	if (await confirm(t("spycraft.haggle.dealTitle"), t(`spycraft.haggle.deal.${apply.side}`, { name: roller.name, price: money(price) }))) {
		const reason = t(`spycraft.haggle.ledger.${apply.side}`, { items: apply.items });
		const done = await recordCash(roller, apply.side === "buyer" ? -price : price, apply.sale ? t("spycraft.sell.ledger", { name: apply.sale.name }) : reason);
		lines.push(done ? t(`spycraft.haggle.done.${apply.side}`, { name: roller.name, price: money(price) }) : t("spycraft.haggle.notPaid"));
		// A sale of the agent's own things or mission gear closes now, with what it costs (p222–224).
		if (done && apply.sale) {
			const { completeSale } = await import("./wealth.js");
			lines.push(...await completeSale(roller, apply.sale));
		}
	} else lines.push(t("spycraft.haggle.walkedAway", { name: roller.name }));
	await postResult(roller, t("spycraft.haggle.resultTitle", { name: roller.name }), lines);
}

/* -------------------------------------------- */
/*  Gambling (p165–166)                          */
/* -------------------------------------------- */

/**
 * A character's rounds at a game's table this scene, oldest first: their Gambling checks there, and the bluffs and
 * cheats made in place of them. A game is one table for the scene (p166).
 * @param {Actor} actor
 * @param {string} game
 * @param {string} [play] Only the rounds played this way.
 * @returns {(string|null)[]} How each came out.
 */
const tableTiers = (actor, game, play) => sceneCards(actor, (state) => state.apply?.kind === "gambling" && state.apply.game === game
	&& (!play || (state.apply.play ?? "straight") === play)).map(tierOf);

/**
 * How far the gambler may still widen their threat range bluffing or cheating at a table this scene (p166).
 * @param {Actor} actor
 * @param {string} game
 * @param {string} play "bluff" or "cheat".
 * @returns {number}
 */
const tableLimit = (actor, game, play) => playLimit(actor.system.attributes[PLAYS[play].limit]?.mod ?? 0, tableTiers(actor, game, play));

/**
 * Ask for the round: the game, the bet, the table and how it's played.
 * @returns {Promise<object|null>}
 */
async function askRound() {
	const form = await askFields({
		title: t("spycraft.gambling.title"),
		icon: "fa-solid fa-dice",
		hint: t("spycraft.gambling.hint"),
		fields: [
			{ name: "game", label: t("spycraft.gambling.game"), options: Object.keys(GAMES).map((key) => ({ value: key, label: t(`spycraft.gambling.games.${key}`) })) },
			{ name: "bet", label: t("spycraft.gambling.bet"), value: 100, min: 1 },
			{ name: "players", label: t("spycraft.gambling.players"), value: 3, min: 1 },
			{ name: "noLimit", label: t("spycraft.gambling.noLimit"), options: [{ value: "", label: t("spycraft.gambling.limit") }, { value: "1", label: t("spycraft.gambling.noLimitYes") }] },
			{ name: "play", label: t("spycraft.gambling.play"), options: Object.keys(PLAYS).map((key) => ({ value: key, label: t(`spycraft.gambling.plays.${key}`) })) }
		],
		ok: t("spycraft.check.roll")
	});
	if (!form || !GAMES[form.game]) return null;
	return {
		game: form.game,
		bet: wholeNumber(form.bet, { min: 1 }),
		players: wholeNumber(form.players, { min: 1 }),
		noLimit: form.game === "poker" && Boolean(form.noLimit),
		play: PLAYS[form.play] ? form.play : "straight",
		widen: 0
	};
}

/**
 * Bluff or cheat (p166): how far to widen the threat range, then the Bluff/Deception or Sleight of Hand/Conceal
 * Action check made in place of the Gambling check, whose card the Gambling roll ends with.
 * @param {Actor} actor
 * @param {object} round askRound's answers.
 * @returns {Promise<{rolledInstead: ChatMessage|null}|false>}
 */
async function playInstead(actor, round) {
	const game = t(`spycraft.gambling.games.${round.game}`);
	if (!canPlay(round.game, round.play)) return refuse("spycraft.gambling.bluffHouse", { game });
	// Out of room to widen: no more bluffing at the table this scene, or the cheat is found out.
	const limit = tableLimit(actor, round.game, round.play);
	if (!limit) return refuse(`spycraft.gambling.spent.${round.play}`, { name: actor.name, game });
	const widen = await askNumber({
		title: t(`spycraft.gambling.plays.${round.play}`),
		label: t("spycraft.gambling.widen", { limit }),
		hint: t(`spycraft.gambling.widenHint.${round.play}`),
		value: 0, min: 0, max: limit
	});
	if (widen === null) return false;
	const { skill, check } = PLAYS[round.play];
	const card = await rollSkillCheck(actor, skill, { check, standIn: { key: "streetwise.gambling", data: { ...round, widen: Math.min(wholeNumber(widen), limit) } } });
	return { rolledInstead: card };
}

/**
 * A Gambling check's situation: the game, the bet, the table, and the money to cover it. A bluff or cheat made in
 * place of it (p166) takes this situation too, with what was asked.
 * @param {Actor} actor
 * @param {{attribute: string, standIn: import("./check.js").StandIn|null}} context
 */
async function gamblingSituation(actor, { attribute, standIn }) {
	const round = standIn?.data ?? await askRound();
	if (!round) return false;
	const { game, bet, players, noLimit, play, widen } = round;
	const gameName = t(`spycraft.gambling.games.${game}`);
	if (!standIn) {
		if (!hasCash(actor, bet)) return false;
		if (PLAYS[play]) return playInstead(actor, round);
		// The game sets the key attribute: Wisdom against the House, Charisma against other players (p165).
		if (attribute !== GAMES[game].attribute) {
			return refuse("spycraft.gambling.attribute", { game: gameName, attribute: t(`spycraft.attributes.${GAMES[game].attribute}`) });
		}
	}
	// A hot or cold streak at the table lasts the scene, until a loss or a win (p166).
	const streak = lingeringEffects(TABLE_STREAK, tableTiers(actor, game));
	const house = GAMES[game].house;
	const lines = [t(PLAYS[play] ? `spycraft.gambling.reason.${play}` : house ? "spycraft.gambling.reasonHouse" : "spycraft.gambling.reasonTable", {
		game: gameName, bet: money(bet), time: `${GAMES[game].time[0]} ${t(`spycraft.time.${GAMES[game].time[1]}`)}`
	})];
	if (widen) lines.push(t("spycraft.gambling.widened", { widen }));
	for (const tier of streak.from) lines.push(t(`spycraft.gambling.streak.${tier}`));
	return {
		error: GAMES[game].error + (noLimit ? NO_LIMIT.error : 0) + widen + streak.error,
		cap: noLimit ? NO_LIMIT.cap : 0,
		threat: widen,
		reason: lines.join(" · "),
		state: { apply: { kind: "gambling", by: "owner", game, bet, players, noLimit, play, widen } }
	};
}

/**
 * Roll the House's Gambling check (p165) and make the card's DC beat it. GM only.
 * @param {ChatMessage} message
 */
async function rollHouse(message) {
	const house = houseGambler(missionThreatLevel(playerAgents()).value);
	const roll = await new Roll(`1d20 + ${house.bonus}`).evaluate();
	const result = Math.min(roll.total, house.cap);
	await postResult(null, t("spycraft.gambling.house"), [t("spycraft.gambling.houseFlavor", { bonus: house.bonus, cap: house.cap, result })], [roll], { mode: "gm" });
	// A player wins with a result higher than the House's (p165).
	if (!(await commitCheckChange(message, { type: "dc", dc: result + 1 }))) warn("spycraft.check.changeRefused");
}

/**
 * A Gambling check's Apply: the payout or the loss (Table 2.45, p165–166).
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} tier
 */
async function applyGambling(message, state, tier) {
	const apply = state.apply;
	const roller = fromUuidSync(state.actor);
	if (!roller) return warn("spycraft.check.gone");
	const game = t(`spycraft.gambling.games.${apply.game}`);
	const lines = [];
	if (succeeded(tier)) {
		const won = gamblingPayout(apply.game, apply.bet, { critical: tier === "criticalSuccess", dice: state.threatDice ?? 1, players: apply.players });
		await recordCash(roller, won, t("spycraft.gambling.ledgerWon", { game }));
		lines.push(t(tier === "criticalSuccess" ? "spycraft.gambling.jackpot" : "spycraft.gambling.won", { name: roller.name, amount: money(won), game }));
	} else {
		// A cheat's critical failure has no most it can cost (p166).
		const lost = tier === "criticalFailure" ? gamblingLoss(apply.bet, { gcDice: state.errorDice ?? 0, cheated: apply.play === "cheat" }) : apply.bet;
		const paid = await recordCash(roller, -Math.min(lost, cashOf(roller).onHand), t("spycraft.gambling.ledgerLost", { game }));
		lines.push(t("spycraft.gambling.lost", { name: roller.name, amount: money(lost), game }));
		if (!paid || lost > apply.bet) lines.push(t("spycraft.gambling.owes", { name: roller.name }));
	}
	if (tier === "threat") lines.push(t("spycraft.gambling.hot"));
	if (tier === "error") lines.push(t("spycraft.gambling.cold"));
	// An error or critical failure bluffing or cheating narrows how far the next may widen; at none, no more bluffing
	// at the table this scene, and a cheat is found out (p166). This card counts among the table's.
	if (PLAYS[apply.play] && ["error", "criticalFailure"].includes(tier)) {
		const limit = tableLimit(roller, apply.game, apply.play);
		lines.push(limit ? t("spycraft.gambling.limitLeft", { limit }) : t(`spycraft.gambling.spent.${apply.play}`, { name: roller.name, game }));
	}
	await postResult(roller, t("spycraft.gambling.resultTitle", { name: roller.name }), lines);
}

/* -------------------------------------------- */
/*  Black Market (p164)                          */
/* -------------------------------------------- */

/**
 * A Black Market check's situation (p164–165): one a scene for the agents' team. The area searched, and what earlier
 * searches there this mission left, are the "blackMarket" lingering group's (module/actions/check-tags.js).
 * @param {Actor} actor
 */
async function blackMarketSituation(actor) {
	// Each team makes only 1 Black Market check a scene (p165); the agents are the team.
	if (actor.type === "agent") {
		const made = sceneCards(null, (state) => state.apply?.kind === "blackMarket" && fromUuidSync(state.actor)?.type === "agent");
		if (made.length) return refuse("spycraft.blackMarket.oncePerScene", { name: fromUuidSync(made[0].actor)?.name ?? "" });
	}
	return { state: { apply: { kind: "blackMarket", by: "owner" } } };
}
/**
 * A Black Market check's Apply: pay the search's cost and say what it found (Table 2.44, p165).
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} tier
 */
async function applyBlackMarket(message, state, tier) {
	const roller = fromUuidSync(state.actor);
	if (!roller) return warn("spycraft.check.gone");
	const reading = cardReading(state, "blackMarket");
	const cost = reading?.cost ?? await askNumber({ title: t("spycraft.blackMarket.costTitle"), label: t("spycraft.blackMarket.cost"), value: 0, min: 0 });
	const lines = [];
	if (cost) {
		const paid = await recordCash(roller, -cost, t("spycraft.blackMarket.ledger"));
		lines.push(t(paid ? "spycraft.blackMarket.paid" : "spycraft.blackMarket.unpaid", { name: roller.name, cost: money(cost) }));
	}
	if (succeeded(tier)) {
		lines.push(reading?.caliber ? t("spycraft.blackMarket.dealerCaliber", { caliber: caliberNumeral(reading.caliber) }) : t("spycraft.blackMarket.dealer"));
		lines.push(t("spycraft.blackMarket.haggle"));
	} else lines.push(t("spycraft.blackMarket.none"));
	if (["threat", "criticalSuccess", "error", "criticalFailure"].includes(tier)) lines.push(t(`spycraft.blackMarket.tiers.${tier}`));
	await postResult(roller, t("spycraft.blackMarket.resultTitle", { name: roller.name }), lines);
}

/** Called during init. */
export function registerCash() {
	registerCheckSituation("streetwise.haggle", haggleSituation);
	registerCheckSituation("streetwise.gambling", gamblingSituation);
	// Before the area's prompt (module/actions/check-tags.js).
	registerCheckSituation("streetwise.blackMarket", blackMarketSituation, { order: -3 });
	registerResult("haggle", { label: "spycraft.haggle.apply", run: applyHaggle });
	registerResult("restrictedTrust", { label: "spycraft.haggle.restricted.apply", run: applyRestrictedTrust });
	registerResult("gambling", { label: "spycraft.gambling.apply", run: applyGambling });
	registerResult("blackMarket", { label: "spycraft.blackMarket.apply", run: applyBlackMarket });
	registerCardControls((message, state) => {
		const apply = state?.apply;
		if (!game.user.isGM || apply?.applied || state.dc != null) return [];
		if (apply?.kind === "haggle" && apply.patient) {
			return [{
				action: "haggleOther", icon: "fa-solid fa-scale-balanced",
				label: t("spycraft.haggle.rollOther", { name: apply.patient.name, check: checkTitle("streetwise", "haggle") }),
				run: () => rollOtherHaggler(message)
			}];
		}
		if (apply?.kind === "gambling" && GAMES[apply.game]?.house) {
			return [{ action: "rollHouse", icon: "fa-solid fa-building-columns", label: t("spycraft.gambling.rollHouse"), run: () => rollHouse(message) }];
		}
		return [];
	});
	// A new mission brings its own Spending Cash (p224): the agents with ledger entries work out their cash again.
	Hooks.on(PERIOD_HOOK, () => rederiveActors(game.actors.filter((actor) => actor.type === "agent" && actor.system.cashLedger?.length)));
}
