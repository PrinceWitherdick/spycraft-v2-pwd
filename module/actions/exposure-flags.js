import { appendControls, flagState, postCard, renderCard } from "../chat/cards.js";
import { cardState } from "../chat/check-card.js";
import { money, signed, t } from "../i18n.js";
import { askActiveGm } from "../queries.js";
import { SIZE_ORDER, parseSizeHands } from "../rules/gear-codes.js";
import { attackInfraction, drawInfraction, exposureInPlay, exposurePenalty, standingKey } from "../rules/mission.js";
import { safeSetting } from "../settings.js";
import { SYSTEM_ID } from "../system-id.js";
import { playerAgents } from "./action-dice.js";
import { activeCampaign, currentMission } from "./campaign.js";
import { onHitLanded } from "./damage.js";
import { chargeExposure } from "./mission.js";
import { actorToken } from "./scene.js";

/**
 * Exposure as it happens (Table 7.7, p437–439): when an agent does something
 * the system can see that breaks one of the mission's exposure objectives —
 * draws or uses a weapon, hurts or kills a bystander, attacks a teammate,
 * becomes wanted, fails a critical objective — the GC is whispered a card to
 * charge it (at half, if it was done to stop something at least as bad) or
 * let it go. Whether anyone saw it, or meant it, is the GC's call. A world
 * setting turns it off.
 */

/** Flag holding a flag card's state. */
const FLAG = "exposureFlag";

/** GM query that flags an infraction seen on a player's client. */
const FLAG_QUERY = `${SYSTEM_ID}.exposureFlag`;

/** The world setting that turns flagging on. */
const EXPOSURE_FLAGS_SETTING = "exposureFlags";

/** @param {ChatMessage|undefined} message @returns {object|null} */
const flagCardState = (message) => flagState(message, FLAG);

/** @returns {boolean} Whether infractions are flagged in this world. */
const flagging = () => safeSetting(EXPOSURE_FLAGS_SETTING, false);

/** @param {Actor|null} actor @returns {boolean} One of the players' agents, whose exposure counts. */
const isAgent = (actor) => actor?.type === "agent" && actor.hasPlayerOwner;

/**
 * Flag an infraction for the GC, if the mission has the objective it breaks
 * (Table 7.7). A player's client hands it to the active GC.
 * @param {Actor} actor An agent.
 * @param {string} group A key of EXPOSURE.
 * @param {string} key   The infraction.
 * @param {string} [why=""] What the system saw, in words.
 * @returns {Promise<ChatMessage|null>}
 */
export async function flagInfraction(actor, group, key, why = "") {
	if (!flagging() || !isAgent(actor)) return null;
	if (!exposureInPlay(currentMission(), group)) return null;
	const penalty = exposurePenalty(group, key);
	if (!penalty || (!penalty.reputation && !penalty.netWorth)) return null;
	if (!game.user.isGM) return askActiveGm(FLAG_QUERY, { actor: actor.uuid, group, key, why });
	const state = { actor: actor.uuid, group, key, why, status: "" };
	return postCard(null, await renderFlag(state), { mode: "gm", flags: { [FLAG]: state } });
}

/**
 * The GM's side of flagInfraction.
 * @param {{actor: string, group: string, key: string, why: string}} data
 * @returns {Promise<boolean>}
 */
async function onFlagQuery({ actor, group, key, why }) {
	const found = fromUuidSync(actor);
	if (!found) return false;
	return Boolean(await flagInfraction(found, group, key, String(why ?? "")));
}

/**
 * A flag card's HTML.
 * @param {object} state
 * @returns {Promise<string>}
 */
function renderFlag(state) {
	const actor = fromUuidSync(state.actor);
	const campaign = activeCampaign();
	const penalty = exposurePenalty(state.group, state.key, {
		honorExposure: campaign.honorExposure, money: campaign.money, halved: Boolean(actor?.system.featEffects?.exposureHalf)
	});
	const field = standingKey(actor?.system.allegiance);
	return renderCard("exposure-flag", {
		title: t("spycraft.exposureFlags.title", { name: actor?.name ?? "—" }),
		objective: t(`spycraft.mission.exposure.${state.group}`),
		penalty: field === "netWorth" ? signed(-penalty.netWorth, money) : signed(-penalty.reputation),
		text: t(`spycraft.mission.infractions.${state.group}.${state.key}`),
		why: state.why,
		status: state.status ? t(`spycraft.exposureFlags.status.${state.status}`) : "",
		charged: state.status === "charged" || state.status === "half"
	});
}

/**
 * Add the flag card's buttons for the GC: charge it, charge half, or let it go.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateFlag(message, html) {
	const state = flagCardState(message);
	if (!state || state.status || !game.user.isGM) return;
	appendControls(html, [
		{ action: "charge", icon: "fa-solid fa-user-secret", label: t("spycraft.exposureFlags.charge") },
		{ action: "half", icon: "fa-solid fa-scale-balanced", label: t("spycraft.exposureFlags.half") },
		{ action: "dismiss", icon: "fa-solid fa-xmark", label: t("spycraft.exposureFlags.dismiss") }
	], "flagAction", async (button) => {
		const current = game.messages.get(message.id) ?? message;
		const now = flagCardState(current);
		if (!now || now.status) return;
		const action = button.dataset.flagAction;
		const actor = fromUuidSync(now.actor);
		if (action !== "dismiss" && actor) await chargeExposure(actor, now.group, now.key, action === "half");
		const next = { ...now, status: action === "dismiss" ? "dismissed" : action === "half" ? "half" : "charged" };
		await current.update({ content: await renderFlag(next), [`flags.${SYSTEM_ID}.${FLAG}`]: next });
	});
}

/* -------------------------------------------- */
/*  What the system sees                          */
/* -------------------------------------------- */

/**
 * A weapon drawn: noise by its Size (Table 7.7). Active GC's client.
 * @param {Item} item
 * @param {object} change
 */
async function onItemUpdate(item, change) {
	if (game.user !== game.users.activeGM || item.type !== "weapon" || change?.system?.ready !== "drawn") return;
	const actor = item.parent;
	if (!isAgent(actor)) return;
	const size = parseSizeHands(item.system.sizeHands).size || "M";
	await flagInfraction(actor, "noise", drawInfraction(size, SIZE_ORDER), t("spycraft.exposureFlags.drew", { name: actor.name, weapon: item.name }));
}

/**
 * An attack made: noise by the weapon, and an attack on a teammate (Table 7.7). Setting a charge is no attack; setting
 * it off is flagged when it goes off. Active GC's client.
 * @param {ChatMessage} message
 */
async function onAttackCard(message) {
	if (game.user !== game.users.activeGM) return;
	const state = cardState(message);
	const attack = state?.attack;
	if (!attack || (attack.purpose ?? "attack") !== "attack") return;
	const actor = fromUuidSync(state.actor ?? "");
	if (!isAgent(actor)) return;
	// The weapon may be gone, a last grenade used up as it was thrown: the card keeps what's needed of it.
	const weapon = attack.weapon?.id ? actor.items.get(attack.weapon.id) : null;
	const system = weapon?.system ?? (attack.weapon?.id ? attack.weapon : null);
	const key = attackInfraction(system ? { category: system.category, proficiency: system.proficiency, hands: system.hands } : null);
	const name = attack.weapon?.name ?? t("spycraft.attack.unarmed");
	await flagInfraction(actor, "noise", key, t("spycraft.exposureFlags.attacked", { name: actor.name, weapon: name }));
	const targets = [attack.target?.uuid, ...(attack.targets ?? []).map((entry) => entry.uuid ?? entry.actor)].filter(Boolean);
	for (const uuid of new Set(targets)) {
		const target = fromUuidSync(uuid);
		if (isAgent(target) && target !== actor) {
			await flagInfraction(actor, "cooperation", "attackTeammate", t("spycraft.exposureFlags.teammate", { name: actor.name, target: target.name }));
		}
	}
}

/**
 * Who dealt a hit, from the card it came from: a damage card's attacker, an area's, or a check card's roller.
 * @param {string} source A message id, maybe with a suffix after a hyphen.
 * @returns {Actor|null}
 */
function attackerOf(source) {
	const message = game.messages.get(String(source ?? "").split("-")[0]);
	if (!message) return null;
	const flags = message.flags?.[SYSTEM_ID] ?? {};
	const uuid = flags.damage?.attacker ?? flags.area?.attacker ?? flags.check?.actor ?? null;
	return uuid ? fromUuidSync(uuid) : null;
}

/**
 * Whether a character is a bystander, as Table 7.7's honor code judges one: their token is neutral.
 * @param {Actor} actor
 * @returns {boolean}
 */
export const isBystander = (actor) => actorToken(actor)?.disposition === CONST.TOKEN_DISPOSITIONS.NEUTRAL;

/**
 * A hit on a bystander, a character whose token is neutral: harm, or a kill if it leaves them dead (Table 7.7's honor
 * code). Whether it was intended is the GC's call.
 * @param {Actor} actor The one hit.
 * @param {object} hit
 */
async function onHit(actor, hit) {
	if (!flagging() || isAgent(actor) || actor.type === "vehicle" || !isBystander(actor)) return;
	const token = actorToken(actor);
	const attacker = attackerOf(hit.source);
	if (!isAgent(attacker) || !playerAgents().includes(attacker)) return;
	const killed = actor.statuses?.has("dead");
	await flagInfraction(attacker, "honorCode", killed ? "kill" : "harm", t(killed ? "spycraft.exposureFlags.killed" : "spycraft.exposureFlags.hurt", {
		name: attacker.name, target: token.name
	}));
}

/** Called during init. */
export function registerExposureFlags() {
	game.settings.register(SYSTEM_ID, EXPOSURE_FLAGS_SETTING, {
		name: "spycraft.settings.exposureFlags.name",
		hint: "spycraft.settings.exposureFlags.hint",
		scope: "world",
		config: true,
		type: Boolean,
		default: true
	});
	CONFIG.queries[FLAG_QUERY] = onFlagQuery;
	Hooks.on("renderChatMessageHTML", activateFlag);
	Hooks.on("updateItem", onItemUpdate);
	Hooks.on("createChatMessage", onAttackCard);
	onHitLanded(onHit);
}
