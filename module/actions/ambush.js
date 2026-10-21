import { t } from "../i18n.js";
import { AMBUSH_SPEEDS, ambushEdge, ambushHolds } from "../rules/ambush.js";
import { sourceRules } from "../rules/feat-rules.js";
import { SYSTEM_ID } from "../system-id.js";
import { chooseOption, pickSides, registerCheckSituation } from "./check.js";
import { actorRef, patientOf, postResult, registerResult, sceneEpoch } from "./check-results.js";
import { combatantOf } from "./initiative.js";

/**
 * Ambush (p170, module/rules/ambush.js): the check asks whether it's quick or slow; the GC sets its DC from the
 * targets' Notice/Awareness or Search/Perception, and Apply marks those it favors (the ambushers, or the targets after
 * an error) with an `ambush` flag. The fight that starts next opens with a surprise round for them
 * (module/documents/combat.js), and the edge's Initiative bonus and sneak attack dice in that round are rules of
 * theirs while it holds (ambushRules, read by actorRules in module/actions/feat-rules.js).
 */

const FLAG = "ambush";

/**
 * A character's ambush edge while it holds (ambushHolds): this scene, until the next fight's surprise round is over.
 * And the fight they're in, if any.
 * @param {Actor|null} actor
 * @returns {{edge: {scene: string, combat: string|null, initiative: number, sneak: number, actions: number, side: string}, combat: Combat|null}|null}
 */
function heldEdge(actor) {
	const edge = actor?.getFlag?.(SYSTEM_ID, FLAG);
	if (!edge) return null;
	let combat = null;
	try {
		combat = combatantOf(actor)?.combat ?? null;
	} catch {
		// The combats may still be loading.
	}
	const holds = ambushHolds(edge, { scene: sceneEpoch(), combat: combat?.id ?? null, started: Boolean(combat?.started), surprise: Boolean(combat?.isSurpriseRound) });
	return holds ? { edge, combat } : null;
}

/**
 * A character's ambush edge, while it holds.
 * @param {Actor|null} actor
 * @returns {{scene: string, combat: string|null, initiative: number, sneak: number, actions: number, side: string}|null}
 */
export const ambushOf = (actor) => heldEdge(actor)?.edge ?? null;

/**
 * The rules an ambush's edge brings while it holds, as a rule source's (p170): its Initiative bonus, and its sneak
 * attack dice on attacks in the surprise round of the fight it opened. Read as the rules are, never as the actor is
 * prepared, as a vehicle's are (aboardVehicleRules).
 * @param {Actor|null} actor
 * @returns {object[]}
 */
export function ambushRules(actor) {
	const held = heldEdge(actor);
	if (!held) return [];
	const { edge, combat } = held;
	const rules = [
		...(edge.initiative ? [{ kind: "modifier", roll: "initiative", value: edge.initiative }] : []),
		...(edge.sneak && combat?.isSurpriseRound ? [{ kind: "effect", key: "sneakDice", value: edge.sneak }] : [])
	];
	if (!rules.length) return [];
	return sourceRules([{ ref: "ambush", name: t("spycraft.ambush.title"), source: "situation", grants: [], rules, options: [], context: {} }]);
}

/**
 * As a fight starts with no surprise round set by hand: those an ambush favors act in it, and their edge is tied to
 * this fight, to end with its surprise round.
 * @param {Combat} combat
 * @returns {Promise<string[]>} The combatant ids for the surprise round.
 */
export async function claimAmbush(combat) {
	const favored = combat.combatants.filter((combatant) => ambushOf(combatant.actor));
	await Promise.all(favored.filter((combatant) => combatant.actor.isOwner)
		.map(({ actor }) => actor.setFlag(SYSTEM_ID, FLAG, { ...ambushOf(actor), combat: combat.id })));
	return favored.map((combatant) => combatant.id);
}

/** Ambush (p170): quick or slow, opposed by the targets' Notice/Awareness or Search/Perception, which the GC sets. */
async function ambushSituation(actor) {
	const speed = await chooseOption({
		title: t("spycraft.ambush.title"), label: t("spycraft.ambush.speed"),
		options: Object.keys(AMBUSH_SPEEDS).map((key) => ({ value: key, label: t(`spycraft.ambush.speeds.${key}`) }))
	});
	if (!speed) return false;
	return {
		error: AMBUSH_SPEEDS[speed].error,
		reason: t("spycraft.ambush.reason", { speed: t(`spycraft.ambush.speeds.${speed}`) }),
		state: { apply: { kind: "ambush", by: "gm", speed, patient: actorRef(actor) } }
	};
}

/**
 * Who the ambush favors, the GC ticking who's on each side: the ambusher's side by default for a success, the others
 * for an error (p170).
 */
async function askAmbush(message, state, tier) {
	const actor = fromUuidSync(state.apply.patient?.uuid ?? "");
	const edge = ambushEdge(tier, state.apply.speed);
	if (!actor || !edge) return { picked: null };
	const picked = await pickSides(actor, {
		theirs: edge.side !== "ambushers",
		title: t(`spycraft.ambush.pick.${edge.side}`), icon: "fa-solid fa-person-rifle", hint: t("spycraft.ambush.pickHint"), ok: t("spycraft.ambush.ok")
	});
	return picked ? { picked } : null;
}

/** Mark those the ambush favors (p170). */
async function applyAmbush(message, state, tier, { picked }) {
	const actor = patientOf(state);
	if (!actor) return;
	const edge = ambushEdge(tier, state.apply.speed);
	if (!edge) return postResult(actor, t("spycraft.ambush.cardTitle", { name: actor.name }), [t("spycraft.ambush.standard")]);
	if (!picked) return;
	const favored = new Set(picked.actors);
	const own = picked.own;
	// A token not on the map (the roller's own actor, with none placed) still benefits for a success.
	if (edge.side === "ambushers" && !own) favored.add(actor);
	const record = { scene: sceneEpoch(), combat: null, ...edge };
	await Promise.all([...favored].map((each) => each.setFlag(SYSTEM_ID, FLAG, record)));
	const names = [...favored].map((each) => each.name).join(", ") || "—";
	const lines = [t(`spycraft.ambush.edge.${edge.side}`, { names })];
	if (edge.initiative) lines.push(t("spycraft.ambush.initiative", { bonus: edge.initiative }));
	if (edge.sneak) lines.push(t("spycraft.ambush.sneak", { dice: edge.sneak }));
	if (edge.actions > 1) lines.push(t("spycraft.ambush.actions", { actions: edge.actions }));
	await postResult(actor, t("spycraft.ambush.cardTitle", { name: actor.name }), lines, [], { mode: "gm" });
}

/** Called during init. */
export function registerAmbush() {
	registerCheckSituation("tactics.ambush", ambushSituation);
	registerResult("ambush", { label: "spycraft.ambush.apply", ask: askAmbush, run: applyAmbush });
}
