import { postNote } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { ACTIONS } from "../rules/combat.js";
import { actorSize } from "./grapple.js";
import { MANEUVERS, maneuverEffects, sizeAllows, sizeModifiers } from "../rules/maneuvers.js";
import { confirm } from "./check.js";
import { addStatusFor } from "./conditions.js";
import { postContest, registerContestKind } from "./contest.js";
import { applyDamage } from "./damage.js";
import { combatantOf } from "./initiative.js";
import { currentTargets, shownName } from "./scene.js";

/**
 * Combat maneuvers settled by opposed checks (module/rules/maneuvers.js): the
 * acting character picks one against the user's target, a contest card
 * rolls both sides' checks, and resolving it applies the outcome. The checks
 * carry the maneuver as their action, so feats about "skill checks for the
 * Trip action" find them (module/rules/feat-rules.js).
 */

/**
 * Start a maneuver against the user's target: check it may be made, count its
 * time, and post its contest.
 * @param {Actor} actor
 * @param {string} key A key of MANEUVERS.
 * @param {object} [options]
 * @param {boolean} [options.free=false] It takes no action, as a reaction's does (Thrust Kick, Weather the Storm, p187).
 * @param {{actor: Actor, token: Token|TokenDocument}} [options.against] Its target, in place of the user's.
 * @returns {Promise<ChatMessage|null>}
 */
export async function startManeuver(actor, key, { free = false, against = null } = {}) {
	const maneuver = MANEUVERS[key];
	const [target] = against ? [against] : currentTargets();
	if (!maneuver || !actor) return null;
	if (!target) return warn("spycraft.maneuvers.noTarget");
	const { animalMay } = await import("./combat-actions.js");
	if (!animalMay(actor, key)) return warn("spycraft.npc.animalCantAct", { name: actor.name, action: t(`spycraft.maneuvers.names.${key}`) });
	if (maneuver.sized && !sizeAllows(actorSize(actor), actorSize(target.actor))) return warn("spycraft.maneuvers.tooBig", { name: target.token.name });
	const theirs = combatantOf(target.actor);
	const round = theirs?.combat?.round ?? 0;
	if (maneuver.oncePerRound && theirs?.system.maneuvered?.[key] === round && round) {
		return warn("spycraft.maneuvers.already", { name: target.token.name, maneuver: t(`spycraft.maneuvers.names.${key}`) });
	}
	const { takeAction } = await import("./combat-actions.js");
	if (!free) await takeAction(actor, ACTIONS[key]?.time ?? maneuver.time, { action: key });
	const sizes = maneuver.sized ? sizeModifiers(actorSize(actor), actorSize(target.actor)) : { actor: 0, target: 0 };
	const self = { uuid: actor.uuid, name: shownName(actor) };
	const swap = await impressSwap(actor, key);
	return postContest({
		kind: "maneuver",
		maneuver: key,
		round: 1,
		combatRound: round,
		sides: [
			{ key: "a", name: self.name, members: [self], modifiers: sizes.actor ? [{ label: "size", value: sizes.actor }] : [], ...(swap ? { swap } : {}) },
			{
				key: "b", name: target.token.name, members: [{ uuid: target.actor.uuid, name: target.token.name }],
				modifiers: sizes.target ? [{ label: "size", value: sizes.target }] : []
			}
		]
	});
}

/**
 * Whether a character makes a maneuver with Impress (Cha) in place of its skill, as a feat lets them (Fan Service,
 * p205): asked, since it's their choice. The skill and attribute the acting side's check takes, or null.
 * @param {Actor} actor
 * @param {string} key "feint", "diversion" or another maneuver's key.
 * @returns {Promise<{skill: string, attribute: string, tags: string[]}|null>}
 */
export async function impressSwap(actor, key) {
	if (!(actor?.system?.featEffects?.impressFor ?? []).includes(key)) return null;
	const title = key === "diversion" ? t("spycraft.combat.diversionTitle") : t(`spycraft.maneuvers.names.${key}`);
	const yes = await confirm(title, t("spycraft.maneuvers.useImpress"));
	return yes ? { skill: "impress", attribute: "cha", tags: ["VIS"] } : null;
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
			await addStatusFor(who, effect.status, effect.rounds);
			lines.push(t("spycraft.maneuvers.status", { name: names[effect.to], status: t(`spycraft.conditions.${effect.status}`) }));
		}
		if (effect.damage) {
			// A feat's stress on top of a won Threaten's (Glint of Madness's Cha modifier, p205).
			const extra = state.maneuver === "threaten" && actorWon ? Math.max(0, Number(actor?.system.featEffects?.threatenStress) || 0) : 0;
			const roll = await new Roll(extra ? `${effect.damage.formula} + ${extra}` : effect.damage.formula).evaluate();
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
				// Impress (Cha) in place of the maneuver's own skill (Fan Service, p205).
				...(side.key === "a" ? side.swap : {}),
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
