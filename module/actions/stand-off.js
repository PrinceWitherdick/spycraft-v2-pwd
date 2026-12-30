import { boost, cardState } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { cardOutcome } from "../rules/check-card.js";
import { cqbRange } from "../rules/campaign-qualities.js";
import { FLUID_EVENTS } from "../rules/initiative.js";
import {
	STAND_OFF,
	beAttacked,
	canStandOff,
	cracks,
	sideRoller,
	standOffDc,
	standOffOver,
	standOffStress
} from "../rules/stand-off.js";
import { standOffAsked } from "../rules/turn-panel.js";
import { SYSTEM_ID } from "../system-id.js";
import { answerBy, answererFor, askAnswerer } from "../queries.js";
import { rollerDice, spendRollerDice } from "./action-dice.js";
import { registerAttackStep } from "./attack-steps.js";
import { activeCampaign } from "./campaign.js";
import { addStatus } from "./conditions.js";
import { contestState, contestsOf, openContests, postContest, registerContestKind, updateContest } from "./contest.js";
import { applyDamage, targetKind } from "./damage.js";
import { dropVulnerable } from "./grapple.js";
import { addFluid, combatantOf } from "./initiative.js";
import { rollSave } from "./save.js";
import { actorToken, distanceBetween, goneActorUuid, shownName } from "./scene.js";
import { spycraftDialog } from "../dialogs.js";

/**
 * Stand offs (p361–362). When an attack targets a special character from
 * within melee or CQB Range, the target's player is asked, before the attack
 * check, whether to spend an action die and 5 Initiative on a Reflex save.
 * Success cancels the attack and posts a stand off card (a contest, module/
 * actions/contest.js). At the start of each round the sides make an opposed
 * Resolve (Wis) check; the GM resolves it and the losers take stress. A
 * participant who cracks chooses to surrender or be attacked from the card.
 * Anyone within CQB Range may join; damage to a participant ends it.
 */

/** Query asking a target's player whether to answer an attack with a stand off. */
const OFFER_QUERY = `${SYSTEM_ID}.standOff`;

/** How long the target's player has to answer, in ms. */
const OFFER_TIMEOUT = 60_000;

/** How long the attacker waits in all: the answer, then the save and any boosts to it, already paid for. */
const SAVE_TIMEOUT = 3 * 60_000;

/** Participants whose stress the stand off itself is dealing right now, on the GM's client. */
const dealing = new Set();

/**
 * The damage a participant has taken, for noticing new damage (p361):
 * vitality, wounds, subdual and a standard NPC's scene damage. Stress, which
 * the stand off deals itself, doesn't count.
 * @param {Actor} actor
 * @returns {number}
 */
function hurt(actor) {
	const system = actor?.system ?? {};
	return (system.vitality?.damage ?? 0) + (system.wounds?.damage ?? 0) + (system.subdual ?? 0) + (system.sceneDamage ?? 0);
}

/**
 * A character's Resolve (Wis) bonus, for choosing a side's roller.
 * @param {Actor|null} actor
 * @returns {number}
 */
function resolveBonus(actor) {
	return actor?.system.skills?.resolve?.bonuses?.find((entry) => entry.attribute === STAND_OFF.attribute)?.total ?? 0;
}

/** The user who answers for a character (module/queries.js), as the modules that ask one have imported it from here. */
export { answererFor };

/**
 * Ask whether to answer an attack with a stand off, and if so spend the die
 * and Initiative and roll the save (p361), offering boosts while it fails.
 * Runs on the answering user's client.
 * @param {{attacker: string, target: string, weapon: string, dc: number}} data
 * @returns {Promise<{accepted: boolean, success: boolean}>}
 */
async function answerOffer({ attacker: attackerUuid, target: targetUuid, weapon, dc, free = "", ...data }) {
	const closeAt = answerBy(data);
	const target = fromUuidSync(targetUuid);
	const attacker = fromUuidSync(attackerUuid);
	const no = { accepted: false, success: false };
	if (!target?.isOwner || !attacker) return no;
	// A tick on the question stops it being asked again this fight (M153); the turn panel turns it back on.
	const combatant = combatantOf(target);
	const tick = combatant?.combat?.started
		? `<label class="spycraft-stand-off__quiet"><input type="checkbox" name="quiet"> ${t("spycraft.turnPanel.standOffQuiet")}</label>` : "";
	const answer = (accepted) => ({ callback: (_event, button) => ({ accepted, quiet: Boolean(button.form?.elements.quiet?.checked) }) });
	const reply = await spycraftDialog.confirm({
		window: { title: t("spycraft.standOff.title") },
		content: `<p>${t("spycraft.standOff.offer", { name: attacker.name, target: target.name, weapon, dc })}</p>${tick}`,
		yes: answer(true),
		no: answer(false),
		closeAt,
		rejectClose: false
	});
	if (reply?.quiet && combatant?.isOwner) await combatant.update({ "system.standOffAsk": false });
	if (!reply?.accepted) return no;
	// Showdown spends a use in place of the action die (p52; M106): asked while there are dice to spend instead.
	const freeRule = free ? await showdownRule(target, free) : null;
	const useFree = Boolean(freeRule) && (rollerDice(target).value < STAND_OFF.dice || await spycraftDialog.confirm({
		window: { title: freeRule.name },
		content: `<p>${t("spycraft.standOff.useShowdown", { name: freeRule.name })}</p>`,
		closeAt,
		rejectClose: false
	}));
	if (useFree) {
		const { spendRuleUses } = await import("./feat-rules.js");
		await spendRuleUses(target, [freeRule]);
	} else if ((await spendRollerDice(target, STAND_OFF.dice)) === false) return no;
	await addFluid(target, "standOff", FLUID_EVENTS.standOff.value);
	let message = await rollSave(target, "reflex", { dc, reason: t("spycraft.standOff.saveReason", { name: attacker.name }) });
	// The save may be boosted before the attack goes ahead (p63).
	while (message && cardOutcome(cardState(message)).success === false && cardOutcome(cardState(message)).canBoost
		&& rollerDice(target).value > 0) {
		const again = await spycraftDialog.confirm({
			window: { title: t("spycraft.standOff.title") },
			content: `<p>${t("spycraft.standOff.boostSave", { result: cardOutcome(cardState(message)).result, dc })}</p>`,
			rejectClose: false
		});
		if (!again) break;
		const before = cardState(message).boosts.length;
		await boost(message, target);
		message = game.messages.get(message.id);
		if (cardState(message).boosts.length === before) break;
	}
	return { accepted: true, success: cardOutcome(cardState(message)).success === true };
}

/**
 * A Showdown use the character has left with a covered weapon ready (p52; M106): an effect rule `freeStandOff`.
 * @param {Actor} actor
 * @param {string} [ref] The rule's ref, when it's known.
 * @returns {Promise<object|null>}
 */
async function showdownRule(actor, ref = "") {
	const { actorRules, rollerContext, usesLeftFor } = await import("./feat-rules.js");
	const { matchWhen } = await import("../rules/feat-conditions.js");
	const left = usesLeftFor(actor);
	const context = rollerContext(actor);
	return actorRules(actor).find((rule) => rule.kind === "effect" && rule.key === "freeStandOff" && (!ref || rule.ref === ref)
		&& left(rule) > 0 && matchWhen(rule.when, context) !== false) ?? null;
}

/**
 * Offer the target of an attack a stand off, before the attack check (p361).
 * @param {Actor} attacker
 * @param {{token: Token, actor: Actor}|null} target
 * @param {object} input
 * @param {string} input.weapon    The weapon's name.
 * @param {number|null} input.distance
 * @returns {Promise<boolean>} True when the attack is cancelled for a stand off.
 */
export async function offerStandOff(attacker, target, { weapon, distance }) {
	if (!target || targetKind(target.actor) !== "special" || target.actor === attacker) return false;
	const cqb = cqbRange(activeCampaign());
	// Showdown makes one with no action die, while a covered weapon is ready (p52; M106).
	const free = await showdownRule(target.actor);
	const dice = rollerDice(target.actor).value + (free ? STAND_OFF.dice : 0);
	if (!canStandOff({ special: true, dice, distance, cqb, unable: Boolean(target.actor.system.conditionEffects?.noActions) })) return false;
	// In a fight, a character whose combatant says not to isn't asked: the GC's NPCs by default, and anyone who ticked
	// "don't ask me this fight" (M153).
	const asked = combatantOf(target.actor);
	if (asked?.combat?.started && !standOffAsked(asked.system.standOffAsk, target.actor.hasPlayerOwner)) return false;
	const data = {
		attacker: attacker.uuid, target: target.actor.uuid, weapon, dc: standOffDc(attacker.system.combat?.baseAttack ?? 0), ...(free ? { free: free.ref } : {})
	};
	const answer = await askAnswerer(target.actor, OFFER_QUERY, answerOffer, data, {
		timeout: SAVE_TIMEOUT, within: OFFER_TIMEOUT, waiting: t("spycraft.standOff.waiting", { name: target.token.name })
	});
	if (!answer?.success) return false;
	await beginStandOff(attacker, target.actor, { name: target.token.name });
	return true;
}

/**
 * Post a stand off's card between an attacker and the character who answered them (p361): the attack's target, or a
 * Transporter guarding them (You Better Think Again, p85; M80).
 * @param {Actor} attacker
 * @param {Actor} defender
 * @param {object} [options]
 * @param {string} [options.name] The defender's name as shown; their token's by default.
 * @param {string} [options.line] The card's first line, in place of the usual one.
 * @returns {Promise<ChatMessage|null>}
 */
export async function beginStandOff(attacker, defender, { name = shownName(defender), line = "" } = {}) {
	const attackerName = shownName(attacker);
	return postContest({
		kind: "standOff",
		waiting: true,
		sides: [
			{ key: "a", name: attackerName, members: [{ uuid: attacker.uuid, name: attackerName, hurt: hurt(attacker) }] },
			{ key: "b", name, members: [{ uuid: defender.uuid, name, hurt: hurt(defender) }] }
		],
		lines: [line || t("spycraft.standOff.started", { name, attacker: attackerName })]
	});
}

/**
 * Those still in a side.
 * @param {object} side
 * @returns {object[]}
 */
const active = (side) => side.members.filter((member) => !member.out);

/**
 * Every member of every side, out or not.
 * @param {object} state
 * @returns {object[]}
 */
const everyone = (state) => state.sides.flatMap((side) => side.members);

/**
 * The state once a stand off is over: everyone stops being vulnerable (p361),
 * unless something else still keeps them so.
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string[]} lines
 * @returns {Promise<object>}
 */
async function endStandOff(message, state, lines) {
	for (const member of everyone(state)) {
		const actor = fromUuidSync(member.uuid);
		if (actor) await dropVulnerable(actor, { endingStandOff: message.id });
	}
	const left = state.sides.find((side) => active(side).length);
	return { over: true, waiting: false, lines: [...lines, t("spycraft.standOff.over", { name: left?.name ?? "—" })] };
}

/**
 * The changes after one member leaves: the stand off ends once one side is left (p362).
 * @param {ChatMessage} message
 * @param {object} state
 * @param {string} uuid
 * @param {string} line
 * @returns {Promise<object>}
 */
async function leave(message, state, uuid, line) {
	const sides = state.sides.map((side) => ({
		...side, members: side.members.map((member) => (member.uuid === uuid ? { ...member, out: true, cracked: false } : member))
	}));
	const lines = [...(state.lines ?? []), line];
	if (standOffOver(sides)) return { sides, ...(await endStandOff(message, { ...state, sides }, lines)) };
	return { sides, lines };
}

/**
 * Resolve a round's Resolve contest (p362), on the GM's client: each member
 * of the losing side takes 1d6 + the winner's Wis modifier in stress, and
 * cracks if it passes a stress threshold.
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {{winner: string}} summary
 * @returns {Promise<object>}
 */
async function resolveRound(_message, state, summary) {
	const winnerSide = state.sides.find((side) => side.key === summary.winner);
	const winner = fromUuidSync(standOffRoller(state, winnerSide));
	const wisMod = winner?.system.attributes.wis.mod ?? 0;
	const lines = [...(state.lines ?? []), t("spycraft.contest.won", { name: winnerSide.name })];
	const sides = [];
	for (const side of state.sides) {
		if (side.key === summary.winner) {
			sides.push(side);
			continue;
		}
		const members = [];
		for (const member of side.members) {
			const actor = !member.out && fromUuidSync(member.uuid);
			if (!actor) {
				members.push(member);
				continue;
			}
			const roll = await new Roll(STAND_OFF.stress).evaluate();
			const stress = standOffStress(roll.total, wisMod);
			const before = actor.system.stress ?? 0;
			dealing.add(actor.uuid);
			try {
				await applyDamage(actor, { amounts: [stress], types: ["stress"], ignoreDr: true, reason: t("spycraft.standOff.title") });
			} finally {
				dealing.delete(actor.uuid);
			}
			const cracked = cracks(before, actor.system.stress ?? before + stress, actor.system.attributes.wis.value);
			lines.push(t(cracked ? "spycraft.standOff.cracked" : "spycraft.standOff.stress", { name: member.name, stress }));
			members.push({ ...member, cracked: member.cracked || cracked, hurt: hurt(actor) });
		}
		sides.push({ ...side, members });
	}
	return { sides, lines, waiting: true };
}

/**
 * The member who rolls for a side: the best Resolve bonus among those left (p362).
 * @param {object} _state
 * @param {object} side
 * @returns {string|null}
 */
function standOffRoller(_state, side) {
	const members = active(side).map((member) => ({ id: member.uuid, bonus: resolveBonus(fromUuidSync(member.uuid)) }));
	return sideRoller(members)?.id ?? null;
}

/**
 * Whether a user may act for a stand off member.
 * @param {User} user
 * @param {string} uuid
 * @returns {boolean}
 */
const actsFor = (user, uuid) => user.isGM || Boolean(fromUuidSync(uuid)?.testUserPermission(user, "OWNER"));

/** What the stand off card's buttons do, on the GM's client (module/actions/contest.js). */
const ACTIONS = {
	/** Surrender, before a round's check or on cracking (p362). */
	async surrender(message, state, { uuid }, user) {
		const member = everyone(state).find((entry) => entry.uuid === uuid && !entry.out);
		if (!member || !actsFor(user, uuid)) return null;
		return leave(message, state, uuid, t("spycraft.standOff.surrendered", { name: member.name }));
	},

	/** A cracked participant takes the strike instead (p362). */
	async attacked(message, state, { uuid }, user) {
		const member = everyone(state).find((entry) => entry.uuid === uuid && entry.cracked && !entry.out);
		const actor = member && fromUuidSync(uuid);
		if (!actor || !actsFor(user, uuid)) return null;
		const result = beAttacked(targetKind(actor) === "special" ? "special" : "standard");
		dealing.add(actor.uuid);
		try {
			if (result.wounds !== null && typeof actor.system.healthUpdate === "function") {
				await actor.update(actor.system.healthUpdate("wounds", result.wounds));
			}
			await addStatus(actor, result.status);
		} finally {
			dealing.delete(actor.uuid);
		}
		return leave(message, state, uuid, t("spycraft.standOff.struck", { name: member.name }));
	},

	/** Join as a half action from within CQB Range, on a side (p362). */
	async join(_message, state, { uuid, side: key, name }, user) {
		const actor = fromUuidSync(uuid);
		const side = state.sides.find((entry) => entry.key === key);
		if (activeCampaign().noStandOffJoin) return null;
		if (!actor || !side || !actsFor(user, uuid) || state.sides.some((entry) => entry.members.some((member) => member.uuid === uuid))) return null;
		// Only from within CQB Range of someone in it, and as a half action (p362; M150).
		if (!inJoiningRange(actor, state)) return null;
		const { takeAction } = await import("./combat-actions.js");
		await takeAction(actor, "half");
		await addStatus(actor, "vulnerable");
		const sides = state.sides.map((entry) => (entry === side
			? { ...entry, members: [...entry.members, { uuid, name: name || actor.name, hurt: hurt(actor) }] }
			: entry));
		return { sides, lines: [...(state.lines ?? []), t("spycraft.standOff.joined", { name: name || actor.name, side: side.name })] };
	},

	/** Start a round's Resolve check by hand, outside a combat (p362). GM only. */
	async round(_message, state, _data, user) {
		if (!user.isGM || !state.waiting) return null;
		return { waiting: false, round: (state.round ?? 1) + (state.started ? 1 : 0), started: true };
	}
};

/**
 * Whether a character may join a stand off from where they stand (p362; M150): within CQB Range of someone still in
 * it. Without tokens on one scene to measure, the table decides.
 * @param {Actor} actor
 * @param {object} state
 * @returns {boolean}
 */
function inJoiningRange(actor, state) {
	const own = actorToken(actor);
	const others = everyone(state).filter((member) => !member.out).map((member) => actorToken(fromUuidSync(member.uuid))).filter(Boolean);
	const measurable = own && others.filter((token) => token.parent === own.parent);
	if (!measurable?.length) return true;
	const range = cqbRange(activeCampaign());
	return measurable.some((token) => distanceBetween(own.object ?? own, token.object ?? token) <= range);
}

/**
 * Buttons on a stand off card for this user.
 * @param {object} state
 * @param {User} user
 * @returns {object[]}
 */
function controls(state, user) {
	const list = [];
	for (const member of everyone(state)) {
		if (member.out || !fromUuidSync(member.uuid)?.isOwner) continue;
		list.push({ action: "surrender", data: { uuid: member.uuid }, icon: "fa-solid fa-flag", label: t("spycraft.standOff.surrender", { name: member.name }) });
		if (member.cracked) list.push({ action: "attacked", data: { uuid: member.uuid }, icon: "fa-solid fa-skull", label: t("spycraft.standOff.beAttacked", { name: member.name }) });
	}
	// A controlled token not yet in it may join either side, unless gladiators forbids it (p409).
	const joiner = canvas.ready && !activeCampaign().noStandOffJoin ? canvas.tokens.controlled.find((token) => token.actor?.isOwner) : null;
	if (joiner && !state.sides.some((side) => side.members.some((member) => member.uuid === joiner.actor.uuid)) && inJoiningRange(joiner.actor, state)) {
		for (const side of state.sides) {
			list.push({
				action: "join", data: { uuid: joiner.actor.uuid, side: side.key, name: joiner.name }, icon: "fa-solid fa-user-plus",
				label: t("spycraft.standOff.join", { name: joiner.name, side: side.name })
			});
		}
	}
	if (user.isGM && state.waiting) list.push({ action: "round", icon: "fa-solid fa-hourglass-start", label: t("spycraft.standOff.startRound") });
	return list;
}

/**
 * A new stand off makes everyone in it vulnerable (p361), on the GM's client.
 * @param {ChatMessage} message
 */
async function onCreated(message) {
	const state = contestState(message);
	if (state?.kind !== "standOff" || game.user !== game.users.activeGM) return;
	for (const member of everyone(state)) {
		const actor = fromUuidSync(member.uuid);
		if (actor) await addStatus(actor, "vulnerable");
	}
}

/**
 * A stand off card deleted before it's over leaves no one vulnerable for it (M149). Active GM.
 * @param {ChatMessage} message
 */
async function onDeleted(message) {
	const state = contestState(message);
	if (state?.kind !== "standOff" || state.over || game.user !== game.users.activeGM) return;
	for (const member of everyone(state)) {
		const actor = fromUuidSync(member.uuid);
		if (actor) await dropVulnerable(actor, { endingStandOff: message.id });
	}
}

/**
 * A member whose token is deleted leaves every stand off they're in, which ends one with a side left alone (M149).
 * Active GM.
 * @param {TokenDocument} token
 */
async function onTokenDeleted(token) {
	if (game.user !== game.users.activeGM) return;
	const uuid = goneActorUuid(token);
	if (!uuid) return;
	for (const message of contestsOf(uuid, "standOff")) {
		const state = contestState(message);
		await updateContest(message, await leave(message, state, uuid, t("spycraft.standOff.gone", { name: token.name })));
	}
}

/**
 * Each round starts with the stand off's Resolve check (p362): the GM's
 * client opens a new round on every stand off still going.
 * @param {Combat} combat
 * @param {object} change
 */
async function onCombatRound(combat, change) {
	if (game.user !== game.users.activeGM || !("round" in change) || !combat.started) return;
	for (const message of openContests("standOff")) {
		const state = contestState(message);
		if (!state.waiting) continue;
		await updateContest(message, { waiting: false, round: (state.round ?? 1) + (state.started ? 1 : 0), started: true });
	}
}

/**
 * Damage to a participant ends the stand off (p361), on the GM's client.
 * @param {Actor} actor
 */
async function onActorUpdated(actor) {
	if (game.user !== game.users.activeGM || dealing.has(actor.uuid)) return;
	for (const message of contestsOf(actor.uuid, "standOff")) {
		const state = contestState(message);
		const member = everyone(state).find((entry) => entry.uuid === actor.uuid);
		if (!member || hurt(actor) <= (member.hurt ?? 0)) continue;
		await updateContest(message, await endStandOff(message, state, [...(state.lines ?? []), t("spycraft.standOff.hurt", { name: member.name })]));
	}
}

/**
 * Under gladiators nobody may interrupt a Stand Off (p409): whether an attack
 * on a target would, because the target is in one the attacker isn't in.
 * @param {Actor} attacker
 * @param {Actor|null} target
 * @returns {boolean}
 */
export function interruptsStandOff(attacker, target) {
	if (!target || !activeCampaign().noStandOffJoin) return false;
	return contestsOf(target.uuid, "standOff").some((message) => !everyone(contestState(message)).some((member) => member.uuid === attacker.uuid));
}

/** Called during init. */
export function registerStandOffs() {
	CONFIG.queries[OFFER_QUERY] = answerOffer;
	// The attack's steps (module/actions/attack-steps.js). Gladiators: no one interrupts a Stand Off (p409). The GC may
	// still allow it. After a duckbill's misfire (module/actions/weapon-quirks.js).
	registerAttackStep("gladiators", {
		order: 20,
		open: ({ actor, target }) => {
			if (!interruptsStandOff(actor, target?.actor)) return undefined;
			warn("spycraft.standOff.noInterrupt", { name: target.token.name });
			return game.user.isGM ? undefined : { stop: true };
		}
	});
	// A special character attacked from melee or CQB Range may answer with a stand off before the check (p361). Before a
	// Transporter's for their cargo (module/actions/guarding.js).
	registerAttackStep("standOff", {
		order: 10,
		ready: async ({ actor, target, action, purpose, weaponName, distance }) => {
			if (action === "strafe" || purpose !== "attack") return undefined;
			return (await offerStandOff(actor, target, { weapon: weaponName, distance })) ? { stop: true } : undefined;
		}
	});
	registerContestKind("standOff", {
		title: () => t("spycraft.standOff.title"),
		tags: (state) => [state.waiting ? t("spycraft.standOff.waitingRound") : t("spycraft.standOff.round", { round: state.round ?? 1 })],
		roller: standOffRoller,
		check: (state, side) => ({
			skill: STAND_OFF.skill,
			attribute: STAND_OFF.attribute,
			tags: [...STAND_OFF.tags],
			// What rules bound to a Stand Off read (You Better Think Again, p85; F-127).
			action: "standOff",
			reason: t("spycraft.standOff.reason", { name: state.sides.find((entry) => entry.key !== side.key)?.name ?? "" })
		}),
		waiting: (state) => Boolean(state.waiting),
		resolve: resolveRound,
		controls,
		actions: ACTIONS
	});
	Hooks.on("createChatMessage", onCreated);
	Hooks.on("deleteChatMessage", (message) => onDeleted(message).catch((error) => console.error(error)));
	Hooks.on("deleteToken", (token) => onTokenDeleted(token).catch((error) => console.error(error)));
	Hooks.on("updateCombat", onCombatRound);
	Hooks.on("updateActor", onActorUpdated);
}
