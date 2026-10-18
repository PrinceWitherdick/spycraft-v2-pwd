import { cardState, commitCheckChange, registerCardControls } from "../chat/check-card.js";
import { checkTitle, money, signed, t, warn } from "../i18n.js";
import { cardOutcome, succeeded } from "../rules/check-card.js";
import { GAMES, NO_LIMIT, canPay, gamblingLoss, gamblingPayout, hagglePrice, houseGambler, lotPenalty } from "../rules/cash.js";
import { caliberNumeral } from "../rules/wealth.js";
import { wholeNumber } from "../rules/modifiers.js";
import { askFields, askNumber, formDialog, registerCheckSituation, rollQuickCheck } from "./check.js";
import { actorRef, missionEpoch, postResult, refuse, registerResult } from "./check-results.js";
import { missionThreatLevel, playerAgents } from "./action-dice.js";
import { readPicks } from "./dc-tables.js";
import { rederiveActors } from "./scene.js";
import { PERIOD_HOOK } from "../settings.js";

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
 * @param {Actor} actor
 * @param {{aimedAt: Actor|null}} context
 */
async function haggleSituation(actor, { aimedAt }) {
	const other = aimedAt && aimedAt !== actor && ["agent", "npc"].includes(aimedAt.type) ? aimedAt : null;
	const form = await askFields({
		title: t("spycraft.haggle.title"),
		icon: "fa-solid fa-handshake",
		hint: t(other ? "spycraft.haggle.hintTarget" : "spycraft.haggle.hint", { name: other?.name ?? "" }),
		fields: [
			{ name: "side", label: t("spycraft.haggle.side"), options: [{ value: "buyer", label: t("spycraft.haggle.buyer") }, { value: "seller", label: t("spycraft.haggle.seller") }] },
			{ name: "value", label: t("spycraft.haggle.value"), value: 100, min: 0 },
			{ name: "items", label: t("spycraft.haggle.items"), value: 1, min: 1 }
		],
		ok: t("spycraft.check.roll")
	});
	if (!form) return false;
	const value = wholeNumber(form.value);
	// An item without a street value can't be haggled over (Table 2.46).
	if (!value) return refuse("spycraft.haggle.noValue");
	const items = wholeNumber(form.items, { min: 1 });
	const side = form.side === "seller" ? "seller" : "buyer";
	return {
		modifier: lotPenalty(items),
		reason: t(`spycraft.haggle.reason.${side}`, { value: money(value), items }),
		state: { apply: { kind: "haggle", by: "owner", side, value, items, ...(other ? { patient: actorRef(other) } : {}) } }
	};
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
	const go = await foundry.applications.api.DialogV2.confirm({
		window: { title: t("spycraft.haggle.dealTitle") },
		content: `<p>${foundry.utils.escapeHTML(t(`spycraft.haggle.deal.${apply.side}`, { name: roller.name, price: money(price) }))}</p>`,
		rejectClose: false
	});
	if (go) {
		const reason = t(`spycraft.haggle.ledger.${apply.side}`, { items: apply.items });
		const done = await recordCash(roller, apply.side === "buyer" ? -price : price, reason);
		lines.push(done ? t(`spycraft.haggle.done.${apply.side}`, { name: roller.name, price: money(price) }) : t("spycraft.haggle.notPaid"));
	} else lines.push(t("spycraft.haggle.walkedAway", { name: roller.name }));
	await postResult(roller, t("spycraft.haggle.resultTitle", { name: roller.name }), lines);
}

/* -------------------------------------------- */
/*  Gambling (p165–166)                          */
/* -------------------------------------------- */

/**
 * A Gambling check's situation: the game, the bet, the table, and the money to cover it.
 * @param {Actor} actor
 * @param {{attribute: string}} context
 */
async function gamblingSituation(actor, { attribute }) {
	const form = await askFields({
		title: t("spycraft.gambling.title"),
		icon: "fa-solid fa-dice",
		hint: t("spycraft.gambling.hint"),
		fields: [
			{ name: "game", label: t("spycraft.gambling.game"), options: Object.keys(GAMES).map((key) => ({ value: key, label: t(`spycraft.gambling.games.${key}`) })) },
			{ name: "bet", label: t("spycraft.gambling.bet"), value: 100, min: 1 },
			{ name: "players", label: t("spycraft.gambling.players"), value: 3, min: 1 },
			{ name: "noLimit", label: t("spycraft.gambling.noLimit"), options: [{ value: "", label: t("spycraft.gambling.limit") }, { value: "1", label: t("spycraft.gambling.noLimitYes") }] }
		],
		ok: t("spycraft.check.roll")
	});
	if (!form) return false;
	const game = GAMES[form.game] ? form.game : null;
	if (!game) return false;
	// The game sets the key attribute: Wisdom against the House, Charisma against other players (p165).
	if (attribute !== GAMES[game].attribute) {
		return refuse("spycraft.gambling.attribute", { game: t(`spycraft.gambling.games.${game}`), attribute: t(`spycraft.attributes.${GAMES[game].attribute}`) });
	}
	const bet = wholeNumber(form.bet, { min: 1 });
	if (!hasCash(actor, bet)) return false;
	const noLimit = game === "poker" && Boolean(form.noLimit);
	const players = wholeNumber(form.players, { min: 1 });
	const house = GAMES[game].house;
	return {
		error: GAMES[game].error + (noLimit ? NO_LIMIT.error : 0),
		cap: noLimit ? NO_LIMIT.cap : 0,
		reason: t(house ? "spycraft.gambling.reasonHouse" : "spycraft.gambling.reasonTable", {
			game: t(`spycraft.gambling.games.${game}`), bet: money(bet), time: `${GAMES[game].time[0]} ${t(`spycraft.time.${GAMES[game].time[1]}`)}`
		}),
		state: { apply: { kind: "gambling", by: "owner", game, bet, players, noLimit } }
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
		const lost = tier === "criticalFailure" ? gamblingLoss(apply.bet, { gcDice: state.errorDice ?? 0 }) : apply.bet;
		const paid = await recordCash(roller, -Math.min(lost, cashOf(roller).onHand), t("spycraft.gambling.ledgerLost", { game }));
		lines.push(t("spycraft.gambling.lost", { name: roller.name, amount: money(lost), game }));
		if (!paid || lost > apply.bet) lines.push(t("spycraft.gambling.owes", { name: roller.name }));
	}
	if (tier === "threat") lines.push(t("spycraft.gambling.hot"));
	if (tier === "error") lines.push(t("spycraft.gambling.cold"));
	await postResult(roller, t("spycraft.gambling.resultTitle", { name: roller.name }), lines);
}

/* -------------------------------------------- */
/*  Black Market (p164)                          */
/* -------------------------------------------- */

/**
 * A Black Market check's Apply: pay the search's cost, and say what it found (Table 2.44).
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} tier
 */
async function applyBlackMarket(message, state, tier) {
	const roller = fromUuidSync(state.actor);
	if (!roller) return warn("spycraft.check.gone");
	const reading = state.dcTable?.name === "blackMarket" ? readPicks("blackMarket", state.dcTable.picks ?? []) : null;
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
	registerCheckSituation("streetwise.blackMarket", async () => ({ state: { apply: { kind: "blackMarket", by: "owner" } } }));
	registerResult("haggle", { label: "spycraft.haggle.apply", run: applyHaggle });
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
