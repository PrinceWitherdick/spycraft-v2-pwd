import { t, warn } from "../i18n.js";
import { DISARM_FLIGHT, disarmModifiers, disarmOutcome } from "../rules/disarm.js";
import { attackKind } from "../rules/combat.js";
import { addStatusFor } from "./conditions.js";
import { postContest, registerContestKind } from "./contest.js";
import { actorSize } from "./grapple.js";
import { chooseOption } from "./check.js";
import { disarmable, dropWeapon, handsFreeFor } from "./readiness.js";
import { actorToken, shownName } from "./scene.js";
import { followUpControls, followUpUsed, takeFollowUp } from "./maneuvers.js";

/**
 * The Disarm action (module/rules/disarm.js, p358): the acting character and
 * their opponent make opposed Standard Attack checks, as attack cards linked to
 * a contest card. Resolving it drops the opponent's weapon, or hands it to the
 * winner, or leaves the acting character flat-footed and open to the opponent's
 * answer. The opponent's own check is a Standard Attack made to resist, which
 * feats and qualities name as `disarmResist` (sure grip, hook).
 */

/**
 * The names a contest card shows for each side's modifiers.
 * @param {{label: string, value: number}[]} modifiers
 * @returns {{label: string, name: string, value: number}[]}
 */
const named = (modifiers) => modifiers.map((modifier) => ({ ...modifier, name: t(`spycraft.disarm.modifiers.${modifier.label}`) }));

/**
 * Start a Disarm against a target: pick the weapon it holds, work out each side's
 * bonus, and post the contest. The acting character's own attack card follows,
 * from module/actions/attack.js.
 * @param {Actor} actor
 * @param {object} input
 * @param {Item|null} input.weapon      The acting character's weapon; null unarmed.
 * @param {Actor} input.target
 * @param {string} input.targetName
 * @param {boolean} input.twoHands      The acting character holds their weapon in both hands.
 * @param {boolean} input.ranged        They use a ranged weapon, which takes no Size bonus.
 * @returns {Promise<{message: ChatMessage, modifiers: object[]}|null>}
 */
export async function startDisarm(actor, { weapon, target, targetName, twoHands, ranged }) {
	const { state, held } = disarmable(target);
	if (state === "unarmed") return warn("spycraft.disarm.unarmed", { name: targetName });
	if (state === "fitted") return warn("spycraft.disarm.fitted", { name: targetName });
	const id = held.length === 1 ? held[0].id : await chooseOption({
		title: t("spycraft.disarm.whichWeapon", { name: targetName }), options: held.map((item) => ({ value: item.id, label: item.name }))
	});
	const targetWeapon = target.items.get(id);
	if (!targetWeapon) return null;
	const modifiers = disarmModifiers({
		actor: { weapon: weapon?.system ?? null, size: actorSize(actor), twoHands: Boolean(twoHands), ranged: Boolean(ranged) },
		// A 2-handed weapon held alone is held in both hands (p349).
		opponent: { weapon: targetWeapon.system, size: actorSize(target), twoHands: (targetWeapon.system.hands ?? 1) >= 2 && held.length === 1 }
	});
	const self = { uuid: actor.uuid, name: shownName(actor) };
	const message = await postContest({
		kind: "disarm",
		round: 1,
		weapon: weapon?.id ?? null,
		targetWeapon: targetWeapon.id,
		targetWeaponName: targetWeapon.name,
		ranged: Boolean(ranged),
		sides: [
			{ key: "a", name: self.name, members: [self], modifiers: named(modifiers.actor) },
			{ key: "b", name: targetName, members: [{ uuid: target.uuid, name: targetName }], modifiers: named(modifiers.opponent) }
		]
	});
	return message ? { message, modifiers: named(modifiers.actor) } : null;
}

/**
 * Resolve a Disarm (GM's client), as disarmOutcome says (p358).
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {{winner: string, sides: object[]}} summary
 * @returns {Promise<object>}
 */
async function resolveDisarm(_message, state, summary) {
	const [first, second] = state.sides;
	const actor = fromUuidSync(first.members[0].uuid);
	const target = fromUuidSync(second.members[0].uuid);
	const actorWon = summary.winner === first.key;
	const outcomes = Object.fromEntries(summary.sides.map((side) => [side.key, side.outcome ?? {}]));
	const winner = outcomes[actorWon ? first.key : second.key];
	const loser = outcomes[actorWon ? second.key : first.key];
	const result = disarmOutcome({ actorWon, winner, loser, safe: Boolean(actor?.system.featEffects?.safeDisarm) });
	const names = { actor: first.name, target: second.name, weapon: state.targetWeaponName };
	const lines = [t("spycraft.contest.won", { name: (actorWon ? first : second).name })];
	const weapon = target?.items.get(state.targetWeapon);
	// The taken weapon Gun-Fu's final attack is made with, by its new id.
	let gunFuFinal = "";
	if (result.drop && weapon) {
		// A weapon the winner takes goes straight into their hands; otherwise it falls. Gun-Fu readies an adjacent
		// opponent's firearm in a free hand, a critical Disarm's too, and fires it back as a free final attack (p85; F-223).
		const gunFu = actorWon && await gunFuReach(actor, target, weapon);
		const taking = result.take || (gunFu && handsFreeFor(actor, weapon)) ? await takeWeapon(actor, weapon, names) : null;
		if (gunFu && taking?.taken) {
			lines.push(t("spycraft.disarm.gunFu", names));
			gunFuFinal = taking.item.id;
		} else if (gunFu && !result.take) lines.push(t("spycraft.disarm.gunFuHands", names));
		if (!taking?.taken) await dropWeapon(target, weapon, { reason: "disarm" });
		// Where it lands only for a weapon that falls: one taken goes straight to the winner's hands (F-226).
		const falls = !taking?.taken;
		if (falls && result.landing === "choose") {
			const flight = await new Roll(DISARM_FLIGHT).evaluate();
			const direction = await new Roll("1d8").evaluate();
			lines.push(t("spycraft.disarm.landsChoice", { ...names, squares: flight.total, direction: direction.total }));
		} else if (falls) {
			lines.push(t("spycraft.disarm.landsAdjacent", names));
		}
		if (taking) lines.push(taking.line);
	}
	if (result.flatFooted && actor) {
		await addStatusFor(actor, "flatFooted");
		lines.push(t("spycraft.maneuvers.status", { name: names.actor, status: t("spycraft.conditions.flatFooted") }));
	}
	if (result.counter) lines.push(t("spycraft.disarm.counter", names));
	if (result.finalAttack) lines.push(t("spycraft.disarm.finalAttack", names));
	// Each is a button for the opponent's owners, as a Trip's follow-ups are (M150).
	const followUps = target && actor ? [
		...(result.counter ? [{ id: "disarmBack", kind: "disarmBack", by: target.uuid, byName: names.target, against: actor.uuid, penalty: 0, used: false }] : []),
		...(result.finalAttack ? [{ id: "disarmFinal", kind: "finalAttack", by: target.uuid, byName: names.target, against: actor.uuid, penalty: 0, used: false }] : []),
		// Gun-Fu's free final attack with the weapon taken, a button for the winner's owners (p85; F-223).
		...(gunFuFinal ? [{
			id: "gunFuFinal", kind: "finalAttack", by: actor.uuid, byName: names.actor, against: target.uuid, penalty: 0, used: false, weapon: gunFuFinal, finalRule: "gunFu"
		}] : [])
	] : [];
	return { over: true, lines, followUps };
}

/**
 * Whether Gun-Fu reaches the winner of a Disarm's weapon (p85): a firearm, from an opponent next to them, as far as the
 * map shows. They ready it only with a hand free for it.
 * @param {Actor|null} actor
 * @param {Actor|null} target
 * @param {Item} weapon
 * @returns {Promise<boolean>}
 */
async function gunFuReach(actor, target, weapon) {
	if (!actor?.system.featEffects?.gunFu || attackKind(weapon.system.category) !== "firearm") return false;
	const { edgeDistance } = await import("./attack.js");
	const feet = edgeDistance(actorToken(actor)?.object, actorToken(target)?.object);
	return feet === null || feet <= 5;
}

/**
 * A critical Disarm (p358): the acting character takes the weapon if they have a hand free; otherwise a teammate or
 * ally beside the opponent with a free hand may, which the GC settles.
 * @param {Actor|null} actor
 * @param {Item} weapon
 * @param {object} names
 * @returns {Promise<{taken: boolean, line: string, item?: Item}>} Whether the acting character took it, the card's line, and
 *   the weapon in their hands.
 */
async function takeWeapon(actor, weapon, names) {
	const ally = { taken: false, line: t("spycraft.disarm.allyTakes", names) };
	if (!actor || !handsFreeFor(actor, weapon)) return ally;
	const data = weapon.toObject();
	delete data._id;
	data.system = { ...data.system, ready: "drawn", carried: true, installedIn: "", pick: { source: "", category: "", mode: "" } };
	const [taken] = await actor.createEmbeddedDocuments("Item", [data]);
	if (!taken) return ally;
	await weapon.delete();
	return { taken: true, line: t("spycraft.disarm.takes", names), item: taken };
}

/**
 * Called during init.
 * @param {(actor: Actor, options: object) => Promise<ChatMessage|null>} rollAttack module/actions/attack.js's.
 */
export function registerDisarm(rollAttack) {
	registerContestKind("disarm", {
		title: () => t("spycraft.attack.actions.disarm"),
		tags: (state) => [state.targetWeaponName].filter(Boolean),
		roller: (_state, side) => side.members[0]?.uuid ?? null,
		check: (state, side) => ({ label: t(side.key === "a" ? "spycraft.disarm.attackCheck" : "spycraft.disarm.resistCheck") }),
		// Each side's check is a Standard Attack with its weapon (p358); the acting side's carries the action's error range.
		roll: (state, side, actor, contest) => rollAttack(actor, {
			weapon: side.key === "a" ? state.weapon : state.targetWeapon,
			opposed: { contest, action: side.key === "a" ? "disarm" : "disarmResist", modifiers: side.modifiers ?? [], free: true }
		}),
		resolve: resolveDisarm,
		afterControls: followUpControls,
		after: takeFollowUp,
		actions: { followUpUsed },
		afterActions: ["followUpUsed"]
	});
}
