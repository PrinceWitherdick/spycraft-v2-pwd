import { t, warn } from "../i18n.js";
import { TERRAIN_AMBUSH_PENALTY, ambushEdge, ambushExtended, ambushHolds, ambushSpeedOptions, ambushTerms } from "../rules/ambush.js";
import { dispositionSide } from "../rules/combat.js";
import { sourceRules } from "../rules/feat-rules.js";
import { SYSTEM_ID } from "../system-id.js";
import { chooseOption, pickSides, registerCheckSituation } from "./check.js";
import { actorRef, patientOf, postResult, registerResult, sceneEpoch } from "./check-results.js";
import { combatantOf } from "./initiative.js";
import { sideEffect } from "./team-rules.js";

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
	let combatant = null;
	try {
		combatant = combatantOf(actor) ?? null;
	} catch {
		// The combats may still be loading.
	}
	const combat = combatant?.combat ?? null;
	const now = { scene: sceneEpoch(), combat: combat?.id ?? null, started: Boolean(combat?.started), surprise: Boolean(combat?.isSurpriseRound) };
	if (ambushHolds(edge, now)) return { edge, combat, live: now.surprise };
	// Past the surprise round, a feat on the character's side may stretch the edge (Containment Basics, p174).
	const surprise = combat?.started ? combat.getFlag(SYSTEM_ID, "surpriseRound") : null;
	if (!Number.isFinite(surprise) || !(combat.round > surprise) || edge.combat !== combat.id || edge.scene !== now.scene) return null;
	const stretched = { ...now, after: combat.round - surprise, extra: extension(combatant) };
	return ambushHolds(edge, stretched) ? { edge, combat, live: ambushExtended(stretched) } : null;
}

/** The rounds past the surprise round each side's feats stretch an ambush's edge, for the fight round they were read in. */
const stretch = { round: "", sides: new Map() };

/**
 * How many rounds past its surprise round a feat on the character's side makes an ambush's edge last (Containment
 * Basics, p174): the best of those on their side still in the fight, read with the map's numerical advantage once a
 * round of the fight, since every roll asks.
 * @param {Combatant} combatant
 * @returns {number}
 */
function extension(combatant) {
	const round = `${combatant.combat.id}:${combatant.combat.round}`;
	if (stretch.round !== round) Object.assign(stretch, { round, sides: new Map() });
	// A character on no side has only their own feats.
	const side = dispositionSide(combatant.token?.disposition) || combatant.id;
	if (!stretch.sides.has(side)) {
		stretch.sides.set(side, Number(sideEffect(combatant, "ambushRounds", { merge: "max", context: { combat: true } })) || 0);
	}
	return stretch.sides.get(side);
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
	const { edge, live } = held;
	const rules = [
		...(edge.initiative ? [{ kind: "modifier", roll: "initiative", value: edge.initiative }] : []),
		// In the surprise round, and the rounds a feat adds to it (Containment Basics, p174).
		...(edge.sneak && live ? [{ kind: "effect", key: "sneakDice", value: edge.sneak }] : [])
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

/**
 * Ambush (p170): quick or slow, or rushed with Ambush Mastery or Supremacy (p195), opposed by the targets'
 * Notice/Awareness or Search/Perception, which the GC sets. Planned in a Terrain Training's terrain, the targets take
 * −2 to determine surprise (p208–209), which lowers the DC the GC sets by as much.
 */
async function ambushSituation(actor, { ruleEffects = {} } = {}) {
	// During a fight it may be made only while hidden, and a success adds a surprise round at the next round's start
	// (p170; M117).
	const fight = fightOf(actor);
	if (fight && !actor.statuses?.has("hidden")) {
		warn("spycraft.ambush.notHidden", { name: actor.name });
		return false;
	}
	const option = await chooseOption({
		title: t("spycraft.ambush.title"), label: t("spycraft.ambush.speed"),
		options: ambushSpeedOptions(ruleEffects.ambushRush ?? []).map((key) => ({ value: key, label: t(`spycraft.ambush.speeds.${key}`) }))
	});
	if (!option) return false;
	const { speed, error } = ambushTerms(option);
	const terrain = ruleEffects.terrainAmbush ? TERRAIN_AMBUSH_PENALTY : 0;
	return {
		error,
		...(terrain ? { addedDc: -terrain } : {}),
		reason: [
			t("spycraft.ambush.reason", { speed: t(`spycraft.ambush.speeds.${option}`) }),
			...(terrain ? [t("spycraft.ambush.terrain", { penalty: terrain })] : []),
			...(fight ? [t("spycraft.ambush.midCombat")] : [])
		].join(" "),
		state: { apply: { kind: "ambush", by: "gm", speed, patient: actorRef(actor), ...(fight ? { combat: fight.id } : {}) } }
	};
}

/**
 * The started fight a character is in, if any.
 * @param {Actor} actor
 * @returns {Combat|null}
 */
function fightOf(actor) {
	try {
		const combat = combatantOf(actor)?.combat ?? null;
		return combat?.started ? combat : null;
	} catch {
		return null;
	}
}

/** Combat flag: a surprise round an Ambush made during the fight adds at the next round's start (p170; M117). */
export const EXTRA_SURPRISE_FLAG = "extraSurprise";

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
	// Made during a fight, the edge is that fight's, and its surprise round comes as the next round starts (p170; M117).
	const combat = state.apply.combat ? game.combats.get(state.apply.combat) : null;
	const fight = combat?.started ? combat : null;
	const record = { scene: sceneEpoch(), combat: fight?.id ?? null, ...edge };
	await Promise.all([...favored].map((each) => each.setFlag(SYSTEM_ID, FLAG, record)));
	const names = [...favored].map((each) => each.name).join(", ") || "—";
	const lines = [t(`spycraft.ambush.edge.${edge.side}`, { names })];
	if (fight) {
		const ids = fight.combatants.filter((combatant) => favored.has(combatant.actor)).map((combatant) => combatant.id);
		await fight.setFlag(SYSTEM_ID, EXTRA_SURPRISE_FLAG, { round: fight.round + 1, ids });
		lines.push(t("spycraft.ambush.extraRound", { round: fight.round + 1 }));
	}
	if (edge.initiative) lines.push(t("spycraft.ambush.initiative", { bonus: edge.initiative }));
	if (edge.sneak) lines.push(t("spycraft.ambush.sneak", { dice: edge.sneak }));
	if (edge.actions > 1) lines.push(t("spycraft.ambush.actions", { actions: edge.actions }));
	await postResult(actor, t("spycraft.ambush.cardTitle", { name: actor.name }), lines, [], { mode: "gm" });
}

/**
 * Give characters an ambush's edge without a check, as a rule that grants one does (Confront's quick ambush, p387):
 * a success's, for the next fight this scene. The caller must be able to update them.
 * @param {Actor[]} actors
 * @param {"quick"|"slow"} speed
 */
export async function grantAmbush(actors, speed) {
	const record = { scene: sceneEpoch(), combat: null, ...ambushEdge("success", speed) };
	await Promise.all(actors.filter((actor) => actor?.isOwner).map((actor) => actor.setFlag(SYSTEM_ID, FLAG, record)));
}

/**
 * Give characters a plain half-action surprise round in the next fight this scene, with no Initiative bonus or sneak
 * attack dice, as a chase the Predator wins does for their team (p369, p325). The caller must be able to update them.
 * @param {Actor[]} actors
 */
export async function grantSurprise(actors) {
	const record = { scene: sceneEpoch(), combat: null, side: "ambushers", initiative: 0, sneak: 0, actions: 1 };
	await Promise.all(actors.filter((actor) => actor?.isOwner).map((actor) => actor.setFlag(SYSTEM_ID, FLAG, record)));
}

/** Called during init. */
export function registerAmbush() {
	registerCheckSituation("tactics.ambush", ambushSituation);
	registerResult("ambush", { label: "spycraft.ambush.apply", ask: askAmbush, run: applyAmbush });
}
