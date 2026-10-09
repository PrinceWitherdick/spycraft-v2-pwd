import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { ACTIONS } from "../rules/combat.js";
import { SIZE_ORDER } from "../rules/gear-codes.js";
import { MANEUVERS, maneuverEffects, sizeAllows, sizeModifiers } from "../rules/maneuvers.js";
import { addStatus } from "./conditions.js";
import { postContest, registerContestKind } from "./contest.js";
import { applyDamage } from "./damage.js";
import { combatantOf } from "./initiative.js";
import { actorToken, currentTargets } from "./scene.js";

/**
 * Combat maneuvers settled by opposed checks (module/rules/maneuvers.js): the
 * acting character picks one against the user's target, a contest card
 * rolls both sides' checks, and resolving it applies the outcome. The checks
 * carry the maneuver as their action, so feats about "skill checks for the
 * Trip action" find them (module/rules/feat-rules.js).
 */

/**
 * @param {Actor} actor
 * @returns {number} The actor's Size as a step, bigger higher.
 */
const sizeStep = (actor) => SIZE_ORDER.indexOf(actor.system.sizeCategory || actor.system.size || "M");

/**
 * Start a maneuver against the user's target: check it may be made, count its
 * time, and post its contest.
 * @param {Actor} actor
 * @param {string} key A key of MANEUVERS.
 * @returns {Promise<ChatMessage|null>}
 */
export async function startManeuver(actor, key) {
	const maneuver = MANEUVERS[key];
	const [target] = currentTargets();
	if (!maneuver || !actor) return null;
	if (!target) return warn("spycraft.maneuvers.noTarget");
	if (maneuver.sized && !sizeAllows(sizeStep(actor), sizeStep(target.actor))) return warn("spycraft.maneuvers.tooBig", { name: target.token.name });
	const theirs = combatantOf(target.actor);
	const round = theirs?.combat?.round ?? 0;
	if (maneuver.oncePerRound && theirs?.system.maneuvered?.[key] === round && round) {
		return warn("spycraft.maneuvers.already", { name: target.token.name, maneuver: t(`spycraft.maneuvers.names.${key}`) });
	}
	const { takeAction } = await import("./combat-actions.js");
	await takeAction(actor, ACTIONS[key]?.time ?? maneuver.time);
	const sizes = maneuver.sized ? sizeModifiers(sizeStep(actor), sizeStep(target.actor)) : { actor: 0, target: 0 };
	const self = { uuid: actor.uuid, name: actorToken(actor)?.name ?? actor.name };
	return postContest({
		kind: "maneuver",
		maneuver: key,
		round: 1,
		combatRound: round,
		sides: [
			{ key: "a", name: self.name, members: [self], modifiers: sizes.actor ? [{ label: "size", value: sizes.actor }] : [] },
			{
				key: "b", name: target.token.name, members: [{ uuid: target.actor.uuid, name: target.token.name }],
				modifiers: sizes.target ? [{ label: "size", value: sizes.target }] : []
			}
		]
	});
}

/**
 * Resolve a maneuver (GM's client): the outcome's statuses, damage and
 * notes, and for a once-a-round maneuver, the round its target was beaten in.
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {{winner: string, critical: boolean}} summary
 * @returns {Promise<object>}
 */
async function resolveManeuver(_message, state, summary) {
	const [first, second] = state.sides;
	const actor = fromUuidSync(first.members[0].uuid);
	const target = fromUuidSync(second.members[0].uuid);
	const actorWon = summary.winner === first.key;
	const lines = [t("spycraft.contest.won", { name: (actorWon ? first : second).name })];
	const names = { actor: first.name, target: second.name };
	for (const effect of maneuverEffects(state.maneuver, { actorWon, critical: summary.critical })) {
		const who = effect.to === "actor" ? actor : target;
		if (!who) continue;
		if (effect.status) {
			const rounds = effect.rounds ? (await new Roll(effect.rounds).evaluate()).total : undefined;
			await addStatus(who, effect.status, rounds ? { rounds } : {});
			lines.push(t("spycraft.maneuvers.status", { name: names[effect.to], status: t(`spycraft.conditions.${effect.status}`) }));
		}
		if (effect.damage) {
			const roll = await new Roll(effect.damage.formula).evaluate();
			await applyDamage(who, { amounts: [roll.total], types: effect.damage.types, reason: t(`spycraft.maneuvers.names.${state.maneuver}`) });
			lines.push(t("spycraft.maneuvers.damage", { name: names[effect.to], amount: roll.total, type: t(`spycraft.damageTypes.${effect.damage.types[0]}`) }));
		}
		if (effect.note) lines.push(t(`spycraft.maneuvers.notes.${effect.note}`, { actor: names.actor, target: names.target }));
	}
	if (actorWon && MANEUVERS[state.maneuver]?.oncePerRound) {
		const theirs = combatantOf(target);
		if (theirs?.isOwner) await theirs.update({ [`system.maneuvered.${state.maneuver}`]: state.combatRound ?? 0 });
	}
	return { over: true, lines };
}

/**
 * Post a maneuver's outcome on its own when the contest's resolve can't (it always can; kept for macros).
 * @param {Actor} actor
 * @param {string} text
 */
export const noteManeuver = (actor, text) => postNote(actor, text);

/** Called during init. */
export function registerManeuvers() {
	registerContestKind("maneuver", {
		title: (state) => t(`spycraft.maneuvers.names.${state.maneuver}`),
		roller: (_state, side) => side.members[0]?.uuid ?? null,
		check: (state, side) => {
			const maneuver = MANEUVERS[state.maneuver];
			const part = side.key === "a" ? maneuver.actor : maneuver.opponent;
			const other = state.sides.find((entry) => entry.key !== side.key)?.name ?? "";
			return {
				...part,
				tags: [...part.tags],
				// The acting side's check is made for the maneuver, which feats may name (module/rules/feat-conditions.js).
				...(side.key === "a" ? { action: state.maneuver } : { action: `${state.maneuver}Resist` }),
				reason: t(side.key === "a" ? "spycraft.maneuvers.reason" : "spycraft.maneuvers.resist", {
					maneuver: t(`spycraft.maneuvers.names.${state.maneuver}`), name: other
				})
			};
		},
		resolve: resolveManeuver
	});
}
