import { cardState } from "../chat/check-card.js";
import { t } from "../i18n.js";
import { askActiveGm } from "../queries.js";
import { FORAGING, forageRate, forageRecord, foragingOutcome, starving } from "../rules/foraging.js";
import { gameDay } from "../rules/medicine.js";
import { TIME_UNITS } from "../rules/time.js";
import { SYSTEM_ID } from "../system-id.js";
import { pickSides, registerCheckSituation } from "./check.js";
import { applyOnly, patientOf, postResult, registerResult, tierOf } from "./check-results.js";
import { foragingNeeds } from "./needs.js";

/**
 * Foraging in play (module/rules/foraging.js, p168): Table 2.47 sets the DC from the roll dialog, and Apply asks who's
 * in the party. Each one fed heals at the standard rate and, with the needs clock on, counts as having eaten; each one
 * hungry heals at half that day (module/actions/rest.js), and starts starving after 3 hungry days running. An error or
 * critical failure slows the party's overland travel, which the card says.
 *
 * Flag: a character's `foraging`, their ForageRecord.
 */

const FLAG = "foraging";
const FORAGE_QUERY = `${SYSTEM_ID}.forage`;

/**
 * The healing rate a character's foraging leaves for today (p168).
 * @param {Actor} actor
 * @returns {number}
 */
export const forageRateOf = (actor) => forageRate(actor?.getFlag?.(SYSTEM_ID, FLAG) ?? null, gameDay(game.time.worldTime));

/**
 * Write one of the party's foraging record, and what it does to their needs, in one write. Their owner's client.
 * @param {Actor} actor
 * @param {string} tier
 * @returns {Promise<{name: string, ate: string[], starving: boolean}>}
 */
async function forageFor(actor, tier) {
	const now = game.time.worldTime;
	const { fedDays } = foragingOutcome(tier);
	const record = forageRecord(actor.getFlag(SYSTEM_ID, FLAG) ?? null, { day: gameDay(now), tier });
	const needs = foragingNeeds(actor, { fedFrom: fedDays ? now + (fedDays - 1) * TIME_UNITS.day : null, starving: starving(record), now });
	await actor.update({ [`flags.${SYSTEM_ID}.${FLAG}`]: record, ...needs.update });
	return { name: actor.name, ate: await needs.after(), starving: starving(record) };
}

/**
 * The GM's side of forageFor, for a party member the forager's player doesn't own: the card must be an applied
 * Foraging card the asking user owns the roller of.
 * @param {{messageId: string, actor: string}} data
 * @param {{user: User}} context
 */
async function onForageQuery({ messageId, actor }, { user }) {
	const state = cardState(game.messages.get(messageId));
	const roller = state ? fromUuidSync(state.actor) : null;
	const member = fromUuidSync(actor ?? "");
	const tier = state ? tierOf(state) : null;
	if (state?.apply?.kind !== "foraging" || !state.apply.applied || !tier || !member || !roller?.testUserPermission(user, "OWNER")) return null;
	return forageFor(member, tier);
}

/** The party, the characters on the forager's side of the scene ticked to start with. */
async function askForaging(message, state) {
	const forager = fromUuidSync(state.apply.patient?.uuid ?? "");
	if (!forager) return { party: [] };
	const picked = await pickSides(forager, {
		withActor: false,
		title: t("spycraft.foraging.partyTitle"), icon: "fa-solid fa-campground", hint: t("spycraft.foraging.partyHint"), ok: t("spycraft.foraging.ok")
	});
	return picked ? { party: picked.actors } : null;
}

/** Feed the party, or leave them hungry, and slow them after an error (p168). */
async function applyForaging(message, state, tier, { party: others }) {
	const forager = patientOf(state);
	if (!forager) return;
	const party = [forager, ...others.filter((actor) => actor !== forager)];
	const outcome = foragingOutcome(tier);
	const names = party.map((actor) => actor.name).join(", ");
	const lines = [outcome.fedDays
		? t("spycraft.foraging.fed", { names, days: outcome.fedDays })
		: t("spycraft.foraging.hungry", { names })];
	// The GC writes for those the user doesn't own.
	const fed = (await Promise.all(party.map((actor) => (actor.isOwner ? forageFor(actor, tier)
		: askActiveGm(FORAGE_QUERY, { messageId: message.id, actor: actor.uuid }))))).filter(Boolean);
	lines.push(...fed.flatMap((each) => each.ate));
	const starved = fed.filter((each) => each.starving).map((each) => each.name);
	if (starved.length) lines.push(t("spycraft.foraging.starving", { names: starved.join(", "), days: FORAGING.starveAfter }));
	if (outcome.travel < 1) lines.push(t(`spycraft.foraging.travel.${tier}`));
	await postResult(forager, t("spycraft.foraging.title", { name: forager.name }), lines);
}

/** Called during init. */
export function registerForaging() {
	// Carried out for the party once it settles.
	registerCheckSituation("survival.foraging", applyOnly("foraging"));
	registerResult("foraging", { label: "spycraft.foraging.apply", ask: askForaging, run: applyForaging });
	CONFIG.queries[FORAGE_QUERY] = onForageQuery;
}
