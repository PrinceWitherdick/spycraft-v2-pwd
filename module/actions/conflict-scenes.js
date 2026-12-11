import { SCENE_END_ORDER, registerSceneEnd } from "./mission-steps.js";
import { cardState } from "../chat/check-card.js";
import { t, warn } from "../i18n.js";
import { cardOutcome, succeeded } from "../rules/check-card.js";
import { EARMARKED_EVENTS, FIGHTS, SNAP_DAMAGE, outOfFight } from "../rules/conflict-scenes.js";
import { promptModifiers, sideOf } from "../rules/conflicts.js";
import { PERSONAL_SOURCES } from "../rules/gear.js";
import { CONFRONT_FLAG, leftForConfront } from "../rules/own-gear.js";
import { SUBPLOT_KINDS } from "../rules/subplots.js";
import { SYSTEM_ID } from "../system-id.js";
import { grantAmbush } from "./ambush.js";
import { damageAttribute } from "./attribute-damage.js";
import { chooseMany, chooseOption, rollSkillCheck } from "./check.js";
import { actorRef, registerResult } from "./check-results.js";
import { heldConditions } from "./conditions.js";
import { registerSaveConsequence } from "./damage.js";
import { intelStore } from "./intel.js";
import { membersOf } from "./membership.js";
import { rollSave } from "./save.js";
import { sceneCharacters } from "./scene.js";
import { deletionUpdate } from "../foundry-compat.js";

/**
 * Conflict leftovers II, on the Foundry side (module/rules/conflict-scenes.js, M50). module/actions/conflict.js runs
 * the conflicts; this module does what they start outside the tracker:
 * - a GC note holding the Prey's dice for a Surprise Chase, Surprise Combat or Wanted event against the Predator,
 *   from a Raid, a lost Showdown or a failed Free Time Bluff (p379–380);
 * - a brainwashing's snap: 1d3 temporary Wis and Cha (p372);
 * - the fight a Showdown or Confront starts (p380, p387): who fights, the combat it's run in, and what its end decides;
 * - Free Time's late-return Bluff check, offered from the Intel window (p379);
 * - a converted infiltrator's Will save to break free at each scene's end (p379);
 * - a Romance Subplot's round each mission (p60), from the Dossier.
 */


/** The result kind of a Free Time's late-return Bluff card. */
const FREE_TIME_RESULT = "freeTimeLate";

/** The save consequence of a converted infiltrator's Will save. */
const CONVERTED_SAVE = "converted";


/**
 * The conflict module, loaded when first needed: it imports this one.
 * @returns {Promise<typeof import("./conflict.js")>}
 */
const conflicts = () => import("./conflict.js");

/* -------------------------------------------- */
/*  Dice for the Predator alone (p379–380)       */
/* -------------------------------------------- */

/**
 * Give the Prey dice that may only bring a Surprise Chase, Surprise Combat or Wanted event on the Predator (p379–380):
 * a GC note whose buttons spend them (module/actions/events.js). GM only.
 * @param {object} input
 * @param {number} input.dice
 * @param {Actor|null} input.target The Predator's character.
 * @param {string} input.label The Predator, in words.
 * @param {string} input.reason A localization key for what gave them.
 * @returns {Promise<ChatMessage|null>}
 */
export async function postEarmarkedDice({ dice, target, label, reason }) {
	if (!game.user.isGM || !(dice > 0)) return null;
	const { postEventBudget } = await import("./events.js");
	return postEventBudget({
		text: t("spycraft.conflictScenes.diceNote", { dice, target: label, reason: t(reason) }), events: EARMARKED_EVENTS, dice, target
	});
}

/* -------------------------------------------- */
/*  A brainwashing's snap (p372)                 */
/* -------------------------------------------- */

/**
 * A participant who failed a brainwashing's Crisis save snaps (p372): 1d3 temporary Wis and 1d3 temporary Cha.
 * GM only.
 * @param {Actor} actor
 * @returns {Promise<{lines: string[], rolls: Roll[]}>}
 */
export async function snap(actor) {
	const lines = [];
	const rolls = [];
	if (!actor?.system?.attributeDamage) return { lines, rolls };
	for (const [attribute, formula] of Object.entries(SNAP_DAMAGE)) {
		const roll = await new Roll(formula).evaluate();
		rolls.push(roll);
		lines.push(...(await damageAttribute(actor, { attribute, amount: roll.total })));
	}
	return { lines, rolls };
}

/* -------------------------------------------- */
/*  Fights that decide a conflict (p380, p387)   */
/* -------------------------------------------- */

/**
 * The characters of a side, by UUID.
 * @param {object} side
 * @returns {string[]}
 */
const characterUuids = (side) => (side?.actors ?? []).filter((uuid) => fromUuidSync(uuid)?.system?.isCharacter);

/**
 * Who a Showdown sets against the infiltrator (p380): one of the organization's special NPCs and, if it has any, a
 * squad of its minions. The GC picks them, from the organization's members or else the NPCs on the scene.
 * @param {object} conflict The infiltration.
 * @param {string} preySide
 * @returns {Promise<string[]|null>} UUIDs, or null when closed.
 */
async function showdownFoes(conflict, preySide) {
	const organization = fromUuidSync(conflict.sides[preySide].organization ?? "");
	const pool = organization?.type === "organization" ? membersOf(organization)
		: [...new Set(sceneCharacters((token) => token.actor.type === "npc").map((token) => token.actor))];
	const npcs = pool.filter((actor) => actor.type === "npc");
	if (!npcs.length) {
		warn("spycraft.conflictScenes.noFoes");
		return null;
	}
	const kindOf = (actor) => (actor.system.special ? "special" : (actor.system.qualities ?? []).some((entry) => entry.key === "minion") ? "minion" : "standard");
	const picked = await chooseMany({
		title: t("spycraft.conflict.advantages.showdown"),
		icon: "fa-solid fa-hand-fist",
		hint: t("spycraft.conflictScenes.showdownHint"),
		entries: npcs.sort((a, b) => Number(b.system.special) - Number(a.system.special))
			.map((actor) => ({ id: actor.id, label: t(`spycraft.conflictScenes.foeKinds.${kindOf(actor)}`, { name: actor.name }) })),
		ok: t("spycraft.conflictScenes.startFight")
	});
	if (!picked?.size) return null;
	const chosen = npcs.filter((actor) => picked.has(actor.id));
	if (chosen.filter((actor) => actor.system.special).length !== 1) {
		warn("spycraft.conflictScenes.oneSpecial");
		return null;
	}
	// The mastermind only once a Transfer has posted the infiltrator to the HQ (p380; M123).
	const mastermind = chosen.find((actor) => (actor.system.qualities ?? []).some((entry) => entry.key === "mastermind"));
	if (mastermind && conflict.setup?.posting !== "hq") {
		warn("spycraft.conflictScenes.mastermindAtHq", { name: mastermind.name });
		return null;
	}
	return chosen.map((actor) => actor.uuid);
}

/**
 * The fighters of a fight an Advantage started, by role (p380, p387): a Showdown's infiltrator against the foes the GC
 * picks, a Confront's Predator against the Prey. GM only.
 * @param {object} conflict
 * @param {string} kind A key of FIGHTS.
 * @returns {Promise<{predator: string[], prey: string[]}|null>}
 */
export async function chooseFighters(conflict, kind) {
	const predator = characterUuids(conflict.sides[sideOf(conflict, "predator")]);
	const preySide = sideOf(conflict, "prey");
	const prey = kind === "showdown" ? await showdownFoes(conflict, preySide) : characterUuids(conflict.sides[preySide]);
	if (!prey?.length || !predator.length) {
		if (prey) warn("spycraft.conflictScenes.noFighters");
		return null;
	}
	return { predator, prey };
}

/**
 * The tokens on the viewed scene that stand for these actors.
 * @param {string[]} uuids
 * @returns {TokenDocument[]}
 */
function tokensFor(uuids) {
	const wanted = new Set(uuids);
	return sceneCharacters((token) => wanted.has(token.actor.uuid) || (token.actorLink && wanted.has(`Actor.${token.actorId}`)));
}

/**
 * Start a fight's combat on the viewed scene with the fighters' tokens (p380, p387). A Confront's Prey springs a
 * quick ambush (p387), which the combat's surprise round takes up. GM only.
 * @param {string} kind A key of FIGHTS.
 * @param {{predator: string[], prey: string[]}} fighters
 * @returns {Promise<Combat|null>} The combat, or null when no fighter is on the scene, to be fought some other way.
 */
export async function startFightCombat(kind, fighters) {
	if (FIGHTS[kind]?.ambush) await grantAmbush(fighters[FIGHTS[kind].ambush].map((uuid) => fromUuidSync(uuid)).filter(Boolean), "quick");
	const tokens = tokensFor([...fighters.predator, ...fighters.prey]);
	if (!tokens.length || !canvas.scene) {
		warn("spycraft.conflictScenes.noTokens");
		return null;
	}
	const combat = await CONFIG.Combat.documentClass.create({ scene: canvas.scene.id, active: true });
	await combat.createEmbeddedDocuments("Combatant", tokens.map((token) => ({ tokenId: token.id, sceneId: canvas.scene.id, actorId: token.actorId, hidden: token.hidden })));
	// Both sides of a Confront carry only their Possessions (p387; M123): an agent's other weapons and armor are set
	// aside while its combat lasts.
	if (kind === "confront") {
		for (const actor of [...fighters.predator, ...fighters.prey].map((uuid) => fromUuidSync(uuid)).filter((entry) => entry?.type === "agent")) {
			const left = actor.items.filter((item) => leftForConfront(item.type, item.system.pick?.source ?? "", PERSONAL_SOURCES));
			if (left.length) await actor.updateEmbeddedDocuments("Item", left.map((item) => ({ _id: item.id, [`flags.${SYSTEM_ID}.${CONFRONT_FLAG}`]: combat.id })));
		}
	}
	return combat;
}

/**
 * Whether every fighter of a role is out (p380): defeated in the combat, or captured or killed.
 * @param {string[]} uuids
 * @param {Combat|null} combat
 * @returns {boolean}
 */
function allOut(uuids, combat) {
	return uuids.length > 0 && uuids.every((uuid) => {
		const actor = fromUuidSync(uuid);
		const combatants = combat ? combat.combatants.filter((entry) => entry.actor?.uuid === uuid || entry.actorId === actor?.id) : [];
		const defeated = combatants.length > 0 && combatants.every((entry) => entry.defeated);
		return outOfFight({ statuses: heldConditions(actor), defeated });
	});
}

/**
 * How a fight stands: whether each role's fighters are all out.
 * @param {{predator: string[], prey: string[]}} fighters
 * @param {Combat|null} [combat]
 * @returns {{predatorOut: boolean, preyOut: boolean}}
 */
export const fightStanding = (fighters, combat = null) => ({ predatorOut: allOut(fighters.predator, combat), preyOut: allOut(fighters.prey, combat) });

/**
 * As a fight's combat ends, it decides the conflict it came from (p380, p387). Active GM only.
 * @param {Combat} combat
 */
async function onCombatDeleted(combat) {
	if (game.users.activeGM !== game.user) return;
	const { allConflicts, conflictAction } = await conflicts();
	for (const conflict of Object.values(allConflicts())) {
		const fight = conflict.fight;
		if (fight?.combat !== combat.id) continue;
		if (conflict.status === "active" && fight.status === "running") await conflictAction("settleFight", { id: conflict.id, ...fightStanding(fight.fighters, combat) });
		await returnConfrontGear(fight.fighters, combat.id);
	}
}

/**
 * A Confront's fighters take back what was set aside for its combat (p387; M123), clearing the mark the gear data
 * model's `setAside` reads. That getter's own check on the combat still covers a mark this misses.
 * @param {{predator: string[], prey: string[]}} fighters
 * @param {string} combatId
 */
async function returnConfrontGear(fighters, combatId) {
	for (const actor of [...fighters?.predator ?? [], ...fighters?.prey ?? []].map((uuid) => fromUuidSync(uuid)).filter((entry) => entry?.type === "agent")) {
		const back = actor.items.filter((item) => item.getFlag(SYSTEM_ID, CONFRONT_FLAG) === combatId);
		if (back.length) await actor.updateEmbeddedDocuments("Item", back.map((item) => ({ _id: item.id, ...deletionUpdate(`flags.${SYSTEM_ID}.${CONFRONT_FLAG}`) })));
	}
}

/* -------------------------------------------- */
/*  Free Time's late return (p379)               */
/* -------------------------------------------- */

/**
 * Roll a Free Time's late-return Bluff check (p379): the infiltrator contrives an excuse, against DC 20 + 4 × Goals.
 * The card's Apply, for the GC, settles it. Anyone who plays the infiltrator may roll it.
 * @param {object} effect The freeTime effect.
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollLateReturn(effect) {
	const actor = (effect.by ?? []).map((uuid) => fromUuidSync(uuid)).find((entry) => entry?.system?.isCharacter && entry.isOwner);
	if (!actor) return warn("spycraft.conflictScenes.noLateRoller");
	// An infiltrator strung along takes the error range on every skill check of the infiltration (p381; M137).
	const { getConflict } = await import("./conflict/reading.js");
	const conflict = effect.conflictId ? getConflict(effect.conflictId) : null;
	const every = conflict?.status === "active" ? promptModifiers(conflict, "predator", { maneuver: false }) : null;
	const request = every && (every.value || every.error)
		? { message: "", dc: effect.dc, hideDc: false, threat: 0, error: every.error, modifier: every.value, mode: "", reason: "" } : undefined;
	return rollSkillCheck(actor, "bluff", {
		// Bluff's deception check carries the Bribe, Disposition and Language tags the book gives it (p122, p379).
		check: "deception", dc: effect.dc, ...(request ? { request } : {}),
		cardExtra: { apply: { kind: FREE_TIME_RESULT, by: "gm", effect: effect.id, patient: actorRef(actor) } }
	});
}

/**
 * Settle a late return (p379): failing it unmasks the infiltrator, so the Prey wins the infiltration and gains dice as
 * many as its Lead for the Predator alone. Either way the Free Time is spent.
 * @param {ChatMessage} _message
 * @param {object} state
 * @param {string} tier
 */
async function settleLateReturn(_message, state, tier) {
	const { conflictAction } = await conflicts();
	await conflictAction("lateReturn", { effect: state.apply.effect, failed: !succeeded(tier) });
}

/* -------------------------------------------- */
/*  Converted (p379)                             */
/* -------------------------------------------- */

/**
 * At each scene's end, an infiltrator a Convert won over may make a Will save against the organization's Impress
 * bonus to break free (p379): a card for each, which the infiltrator's player rolls. GM only.
 */
export async function endSceneConverted() {
	if (!game.user.isGM) return;
	for (const effect of intelStore().effects.filter((entry) => entry.kind === "converted")) {
		for (const actor of (effect.against ?? []).map((uuid) => fromUuidSync(uuid)).filter((entry) => entry?.system?.saves)) {
			await rollSave(actor, "will", {
				dc: effect.dc, reason: t("spycraft.conflictScenes.breakFree", { organization: effect.labels?.by ?? "" }),
				consequence: { type: CONVERTED_SAVE, onSuccess: true, effect: effect.id }
			});
		}
	}
}

/**
 * A converted infiltrator's save (p379): passing it breaks the conversion.
 * @param {Actor} actor
 * @param {{effect: string}} consequence
 * @param {{message: ChatMessage, lines: string[]}} context
 */
async function resolveConverted(actor, consequence, { message, lines }) {
	if (!cardOutcome(cardState(message)).success) {
		lines.push(t("spycraft.conflictScenes.stillConverted", { name: actor.name }));
		return;
	}
	const { removeIntel } = await import("./intel.js");
	await removeIntel("effects", consequence.effect);
	lines.push(t("spycraft.conflictScenes.brokeFree", { name: actor.name }));
}

/* -------------------------------------------- */
/*  Romance (p60)                                */
/* -------------------------------------------- */

/**
 * The NPC a Romance plays out with: the Subplot's, or one the GC picks from the world's NPCs and records on it.
 * GM only.
 * @param {Item} item
 * @returns {Promise<Actor|null>}
 */
async function romanceNpc(item) {
	const known = item.system.npc ? fromUuidSync(item.system.npc) : null;
	if (known) return known;
	const npcs = game.actors.filter((actor) => actor.type === "npc").sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
	if (!npcs.length) return warn("spycraft.conflictScenes.noRomanceNpc");
	const choice = await chooseOption({
		title: t("spycraft.subplot.kinds.romance"), label: t("spycraft.conflictScenes.romanceWho"),
		options: npcs.map((actor) => ({ value: actor.uuid, label: actor.name })), hint: t("spycraft.conflictScenes.romanceWhoHint")
	});
	if (!choice) return null;
	await item.update({ "system.npc": choice });
	return fromUuidSync(choice);
}

/**
 * Play a Romance's round this mission (p60): the GC's Dossier button. The first starts the seduction, with the agent
 * as Predator and the NPC as Prey; each mission the Subplot is active after gives it one more round. GM only.
 * @param {Item} item
 * @returns {Promise<unknown>}
 */
export async function playRomance(item) {
	if (!game.user.isGM) return warn("spycraft.subplot.gmRolls");
	if (SUBPLOT_KINDS[item.system.kind]?.progress !== "conflict" || !item.system.active || !item.system.open) return null;
	const npc = await romanceNpc(item);
	if (!npc) return null;
	const { conflictAction } = await conflicts();
	const answer = await conflictAction("romance", { subplot: item.uuid, npc: npc.uuid });
	if (answer?.id) {
		const { ConflictTracker } = await import("../apps/ConflictTracker.js");
		ConflictTracker.show(answer.id);
	}
	return answer;
}

/** Called during init. */
export function registerConflictScenes() {
	// An infiltrator a Convert won over may try to break free at each scene's end (p379).
	registerSceneEnd(() => endSceneConverted(), { order: SCENE_END_ORDER.converted });
	Hooks.on("deleteCombat", onCombatDeleted);
	registerResult(FREE_TIME_RESULT, { label: "spycraft.conflictScenes.settleLate", run: settleLateReturn });
	registerSaveConsequence(CONVERTED_SAVE, resolveConverted);
}
