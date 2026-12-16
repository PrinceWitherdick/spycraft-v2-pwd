import { appendControls, flagState, postCard, renderCard } from "../chat/cards.js";
import { t, warn } from "../i18n.js";
import { opposedSides } from "../rules/combat.js";
import { blastArea } from "../rules/areas.js";
import { MANEUVERS } from "../rules/maneuvers.js";
import { finalChoices } from "../rules/strikes.js";
import { secretWeaponNames } from "../rules/gear-feats.js";
import {
	CYCLONE_BARRED, CYCLONE_KINDS, LECTURE_CONDITION, LECTURE_SAVE, cycloneAttack, cycloneSpares, lectureOf, sweepWorthAsking
} from "../rules/sweeps.js";
import { inFight } from "../rules/team.js";
import { SYSTEM_ID } from "../system-id.js";
import { chooseOption, confirm, focusedCheck } from "./check.js";
import { fieldParts } from "../rules/expertise.js";
import { SKILLS } from "../config.js";
import { refuse } from "./check-results.js";
import { addStatus, gainConditionOn } from "./conditions.js";
import { registerSaveConsequence } from "./damage.js";
import { actorRules, armedOf, registerActionPart } from "./feat-rules.js";
import { tokensAdjacent } from "./grapple.js";
import { combatRound, combatantOf } from "./initiative.js";
import { actorToken, currentTargets, distanceBetween } from "./scene.js";
import { cqbRangeOf } from "./campaign.js";
import { inLineOfSight } from "./senses.js";

/**
 * M88: one action against everyone around you, the Foundry side (module/rules/sweeps.js).
 * - Sweeps: one maneuver against several opponents, rolled once (module/actions/contest.js postSweep). Quake Strike
 *   (Brawler, p68) is an action rule's `sweep` ({maneuver, sprawlOnCrit}): a full action that Trips every adjacent
 *   opponent. Fan Service (p205), the `sweepFor` effect, offers a Feint against every adjacent opponent, or a Diversion
 *   against every opponent in mutual line of sight, as a full action, when there are more than one.
 * - Cyclone (Raptor, p80), an action rule's `cyclone` ({stage}): the readied secret weapon's standard damage in a
 *   blast centered on the Raptor's square, sparing them and their side, on an ordinary area card; then flat-footed.
 * - Bamboozle's lecture (Virtuoso, p87), an action rule's `lecture`: the targeted listeners' Will saves against the
 *   Profession bonus, rolled from the card by the GC; a failed one's Apply fixates them on the Virtuoso.
 */

/** The flag on a lecture card. */
const LECTURE_FLAG = "lecture";

/* -------------------------------------------- */
/*  Who's in range                               */
/* -------------------------------------------- */

/**
 * The opponents' tokens on a character's token's scene that a sweep may reach: on the other side, shown, and still in
 * the fight.
 * @param {Actor} actor
 * @param {(own: TokenDocument, token: TokenDocument) => boolean} reaches
 * @returns {{actor: Actor, token: TokenDocument}[]}
 */
function opponentsAround(actor, reaches) {
	const own = actorToken(actor);
	const scene = own?.parent;
	if (!scene) return [];
	return scene.tokens.filter((token) => token !== own && token.actor && !token.hidden && token.actor !== actor
		&& opposedSides(token.disposition, own.disposition) && inFight(token.actor.statuses) && reaches(own, token))
		.map((token) => ({ actor: token.actor, token }));
}

/**
 * Why a maneuver can't reach its target on the map (M150): Feint, Tire and Trip need it beside them (p359, p363), a
 * Taunt within CQB Range (p363), and a Diversion each to see the other (p358). Null when it reaches, or when there's no
 * gridded scene holding both tokens to judge by.
 * @param {Actor} actor
 * @param {string} key A key of MANEUVERS, or "diversion".
 * @param {{actor: Actor, token: Token|TokenDocument}} target
 * @returns {string|null} The warning's key.
 */
export function reachRefusal(actor, key, target) {
	const own = actorToken(actor);
	const theirs = target?.token?.document ?? target?.token;
	const scene = own?.parent;
	if (!own || !theirs || theirs.parent !== scene || !scene?.grid || scene.grid.type === CONST.GRID_TYPES.GRIDLESS) return null;
	if (MANEUVERS[key]?.adjacent && !tokensAdjacent(own, theirs)) return "spycraft.maneuvers.notAdjacent";
	if (key === "taunt" && distanceBetween(own.object ?? own, theirs.object ?? theirs) > cqbRangeOf(actor)) return "spycraft.maneuvers.outOfCqb";
	if (key === "diversion" && !(inLineOfSight(own, theirs) && inLineOfSight(theirs, own))) return "spycraft.maneuvers.notInSight";
	return null;
}

/**
 * Stop a maneuver out of its reach on the map (reachRefusal): a player is refused, and the GC warned and let go ahead,
 * as the map may be wrong.
 * @param {Actor} actor
 * @param {string} key
 * @param {{actor: Actor, token: Token|TokenDocument}} target
 * @returns {boolean} Whether to stop.
 */
export function outOfReach(actor, key, target) {
	const refusal = reachRefusal(actor, key, target);
	if (!refusal) return false;
	warn(refusal, { name: target.token?.name ?? target.actor?.name ?? "", maneuver: t(key === "diversion" ? "spycraft.combat.diversion" : `spycraft.maneuvers.names.${key}`) });
	return !game.user.isGM;
}

/**
 * The opponents beside a character (Trip, Feint: p359, p363).
 * @param {Actor} actor
 * @returns {{actor: Actor, token: TokenDocument}[]}
 */
export const adjacentOpponents = (actor) => opponentsAround(actor, (own, token) => tokensAdjacent(own, token));

/**
 * The opponents a character and they see each other (a Diversion, p358).
 * @param {Actor} actor
 * @returns {{actor: Actor, token: TokenDocument}[]}
 */
export const opponentsInView = (actor) => opponentsAround(actor, (own, token) => inLineOfSight(own, token) && inLineOfSight(token, own));

/**
 * Whom a Fan Service sweep reaches (p205): for a Feint, the adjacent opponents not already beaten by one this round;
 * for a Diversion, those in mutual line of sight not already diverted this round (p358–359).
 * @param {Actor} actor
 * @param {"feint"|"diversion"} key
 * @returns {{actor: Actor, token: TokenDocument}[]}
 */
export function sweepTargets(actor, key) {
	const round = combatRound(combatantOf(actor));
	if (key === "diversion") {
		return opponentsInView(actor).filter(({ actor: other }) => !(round && combatantOf(other)?.system.divertedRound === round));
	}
	const found = adjacentOpponents(actor);
	if (!MANEUVERS[key]?.oncePerRound) return found;
	return found.filter(({ actor: other }) => !(round && combatantOf(other)?.system.maneuvered?.[key] === round));
}

/**
 * Fan Service's choice (p205): when the character may make this maneuver against every opponent in its range as a
 * full action, and more than one is, ask whether to. They target all of them or only 1.
 * @param {Actor} actor
 * @param {"feint"|"diversion"} key
 * @returns {Promise<{opponents: {actor: Actor, token: TokenDocument}[], name: string}|null>} Null to make it as usual.
 */
export async function offerSweep(actor, key) {
	if (!(actor?.system?.featEffects?.sweepFor ?? []).includes(key)) return null;
	const opponents = sweepTargets(actor, key);
	if (!sweepWorthAsking(opponents.length)) return null;
	const name = actorRules(actor).find((rule) => rule.kind === "effect" && rule.key === "sweepFor")?.name ?? "";
	const title = key === "diversion" ? t("spycraft.combat.diversionTitle") : t(`spycraft.maneuvers.names.${key}`);
	const yes = await confirm(title, t("spycraft.sweeps.ask", {
		rule: name, maneuver: title, count: opponents.length, names: opponents.map((entry) => entry.token.name).join(", ")
	}));
	return yes ? { opponents, name } : null;
}

/* -------------------------------------------- */
/*  Quake Strike (p68)                           */
/* -------------------------------------------- */

/**
 * A sweep action's opponents (Quake Strike: every adjacent one, p68). Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<object|false>}
 */
async function prepareSweep(actor, rule) {
	const key = rule.sweep?.maneuver;
	if (!MANEUVERS[key]) return false;
	if (!actorToken(actor)?.parent) return refuse("spycraft.sweeps.noToken", { name: actor.name });
	const { animalMay } = await import("./combat-actions.js");
	if (!animalMay(actor, key)) return refuse("spycraft.npc.animalCantAct", { name: actor.name, action: t(`spycraft.maneuvers.names.${key}`) });
	const opponents = adjacentOpponents(actor);
	if (!opponents.length) return refuse("spycraft.sweeps.noneAdjacent", { name: actor.name });
	return { key, opponents };
}

/**
 * Post the sweep's contests, one for each opponent.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{key: string, opponents: object[]}} state
 * @returns {Promise<boolean>}
 */
async function runSweep(actor, rule, { key, opponents }) {
	const { startSweep } = await import("./maneuvers.js");
	const posted = await startSweep(actor, key, opponents, { name: rule.label ?? rule.name, sprawlOnCrit: Boolean(rule.sweep.sprawlOnCrit) });
	return posted.length > 0;
}

/* -------------------------------------------- */
/*  Cyclone (p80)                                */
/* -------------------------------------------- */

/**
 * The weapons a cyclone attack may be made with (p80): those held ready that are melee or hurled, and of those, the
 * secret weapon its gear feats name, Favored Gear's from Level 1 (secretWeaponNames; F-257). With none picked yet, the
 * player says which.
 * @param {Actor} actor
 * @returns {object[]} armedOf's entries.
 */
function cycloneWeapons(actor) {
	const { weapons } = finalChoices(armedOf(actor), CYCLONE_KINDS);
	// The weapon type chosen at Level 1 with Favored Gear, then Signature and Trademark Gear's (p80; F-257). A pick not
	// made yet names nothing.
	const names = secretWeaponNames(actor.items.filter((item) => item.type === "feat").map((item) => ({ name: item.name, pick: item.system.pick })));
	if (!names.length) return weapons;
	return weapons.filter((weapon) => names.some((name) => String(weapon.name ?? "").toLowerCase().includes(name)));
}

/**
 * Whether a cyclone attack may be made, and with which weapon (p80): not bound or held, a token on the map, and a secret
 * weapon ready. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<object|false>}
 */
async function prepareCyclone(actor, rule) {
	const attack = cycloneAttack(rule.cyclone?.stage);
	if (!attack) return false;
	const barred = CYCLONE_BARRED.find((status) => actor.statuses?.has(status));
	if (barred) return refuse("spycraft.sweeps.cycloneBarred", { name: actor.name, status: t(`spycraft.conditions.${barred}`) });
	const token = actorToken(actor);
	if (!token?.parent || !canvas.ready || token.parent !== canvas.scene) return refuse("spycraft.sweeps.noToken", { name: actor.name });
	const weapons = cycloneWeapons(actor);
	if (!weapons.length) return refuse("spycraft.sweeps.cycloneNoWeapon", { name: actor.name });
	let picked = weapons[0];
	if (weapons.length > 1) {
		const id = await chooseOption({
			title: rule.label ?? rule.name, label: t("spycraft.sweeps.cycloneWeapon"),
			options: weapons.map((weapon) => ({ value: weapon.id, label: weapon.name }))
		});
		if (id === null || id === undefined) return false;
		picked = weapons.find((weapon) => weapon.id === id) ?? null;
	}
	const weapon = picked ? actor.items.get(picked.id) : null;
	if (!weapon) return false;
	const { standardDamage } = await import("./attack/damage.js");
	// With the damage the Raptor's feats add with it (Signature and Trademark Gear, p199; F-256).
	const damage = standardDamage(actor, weapon, { feats: true });
	if (!damage.formula || !Roll.validate(damage.formula)) return refuse("spycraft.sweeps.cycloneNoDamage", { weapon: weapon.name });
	return { attack, weapon, damage, token };
}

/**
 * The cyclone attack (p80): the weapon's standard damage, at its maximum from Cyclone II, in a blast centered on the
 * Raptor's square with a 1-square increment, sparing their side; then they're flat-footed.
 * @param {Actor} actor
 * @param {object} rule
 * @param {object} state prepareCyclone's.
 * @returns {Promise<boolean>}
 */
async function runCyclone(actor, rule, { attack, weapon, damage, token }) {
	const roll = await new Roll(damage.formula).evaluate(attack.maximize ? { maximize: true } : {});
	const spare = token.parent.tokens.filter((other) => other.actor && cycloneSpares(other.disposition, token.disposition)).map((other) => other.uuid);
	const { placeArea, tokenCenter } = await import("./area.js");
	const posted = await placeArea({
		actor,
		area: { ...blastArea(attack.increment), category: weapon.system.category ?? "" },
		damage: { formula: damage.formula, types: damage.types, ap: damage.ap ?? null, qualities: [...new Set([...(damage.qualities ?? []), ...attack.qualities])] },
		amount: roll.total,
		name: t("spycraft.sweeps.cycloneName", { rule: rule.label ?? rule.name, weapon: weapon.name }),
		point: tokenCenter(token),
		fixed: true,
		rolls: [roll],
		spare,
		fullRings: attack.fullRings,
		ask: false
	});
	// It's an attack with the weapon (p80): the fight knows it, and the Raptor is flat-footed after it. Its full action was
	// charged as the action was taken, so no time is charged again.
	const { recordAttack } = await import("./combat-actions.js");
	await recordAttack(actor, null, { weapon });
	await addStatus(actor, "flatFooted");
	return Boolean(posted);
}

/* -------------------------------------------- */
/*  Bamboozle's lecture (p87)                    */
/* -------------------------------------------- */

/**
 * The Profession bonus, its best (p87), with the field's related Profession focus, so the field's own bonus counts
 * (Field of Expertise, p86; F-246); without one, the agent's first Profession focus.
 * @param {Actor} actor
 * @returns {number}
 */
function professionBonus(actor) {
	if (!actor.system.skills?.profession) return 0;
	const related = (actor.system.featEffects?.expertField ?? []).map(fieldParts).find((field) => field.profession)?.profession;
	const focus = related || ([...(actor.system.skills.profession.focuses ?? [])][0] ?? "");
	return Math.max(0, ...SKILLS.profession.attributes.map((attribute) => focusedCheck(actor, "profession", attribute, focus).bonus));
}

/**
 * The lecture's listeners and numbers (p87): the user's targets are the willing listeners. Spends nothing.
 * @param {Actor} actor
 * @returns {Promise<object|false>}
 */
async function prepareLecture(actor) {
	const listeners = currentTargets().filter((entry) => entry.actor && entry.actor !== actor);
	if (!listeners.length) return refuse("spycraft.sweeps.lectureNoListeners");
	const numbers = lectureOf({ professionBonus: professionBonus(actor), intMod: actor.system.attributes?.int?.mod ?? 0 });
	if (!numbers.rounds) return refuse("spycraft.sweeps.lectureNoInt", { name: actor.name });
	return { ...numbers, listeners: listeners.map((entry) => ({ uuid: entry.actor.uuid, name: entry.token.name })) };
}

/**
 * Post the lecture's card, whose GC button rolls the listeners' Will saves.
 * @param {Actor} actor
 * @param {object} rule
 * @param {{dc: number, rounds: number, listeners: {uuid: string, name: string}[]}} state
 * @returns {Promise<boolean>}
 */
async function runLecture(actor, rule, { dc, rounds, listeners }) {
	const name = rule.label ?? rule.name;
	const lines = [t("spycraft.sweeps.lectureLine", { name: actor.name, names: listeners.map((entry) => entry.name).join(", "), dc, rounds })];
	const content = await renderCard("round-summary", { title: t("spycraft.sweeps.lectureTitle", { name: actor.name, rule: name }), lines });
	await postCard(actor, content, { flags: { [LECTURE_FLAG]: { by: actor.uuid, byName: actor.name, rule: name, dc, rounds, listeners, rolled: false } } });
	return true;
}

/**
 * Roll each listener's Will save against the lecture (GM only), carrying the fixation for the card's Apply.
 * @param {ChatMessage} message
 */
async function rollLectureSaves(message) {
	const state = flagState(message, LECTURE_FLAG);
	if (!game.user.isGM || !state || state.rolled) return;
	await message.setFlag(SYSTEM_ID, LECTURE_FLAG, { ...state, rolled: true });
	const { rollSave } = await import("./save.js");
	for (const listener of state.listeners) {
		const actor = fromUuidSync(listener.uuid);
		if (!actor) continue;
		await rollSave(actor, LECTURE_SAVE, {
			dc: state.dc, reason: t("spycraft.sweeps.lectureReason", { name: state.byName, rule: state.rule }),
			consequence: { type: "lecture", source: state.by, name: state.byName, rounds: state.rounds }
		});
	}
}

/**
 * A failed save against a lecture (p87): fixated on the Virtuoso for the rounds.
 * @param {Actor} actor
 * @param {{source: string, name: string, rounds: number}} consequence
 * @param {{lines: string[]}} context
 */
async function lectureFixates(actor, consequence, { lines }) {
	// The lecturing Virtuoso prompted it: it runs to their count (p87, p348).
	await gainConditionOn(actor, LECTURE_CONDITION, { rounds: Math.max(1, Math.trunc(consequence.rounds) || 1), prompter: consequence.source || null, flags: { source: consequence.source } });
	lines.push(t("spycraft.sweeps.lectureFixated", { name: actor.name, by: consequence.name ?? "", rounds: consequence.rounds }));
}

/* -------------------------------------------- */
/*  Registration                                 */
/* -------------------------------------------- */

/** Hook up Quake Strike's, Cyclone's and the lecture's actions, and the lecture card's button. Called during init. */
export function registerSweeps() {
	registerActionPart({ field: "sweep", posts: true, prepare: prepareSweep, run: runSweep });
	registerActionPart({ field: "cyclone", posts: true, prepare: prepareCyclone, run: runCyclone });
	registerActionPart({ field: "lecture", posts: true, prepare: prepareLecture, run: runLecture });
	registerSaveConsequence("lecture", lectureFixates);
	Hooks.on("renderChatMessageHTML", (message, html) => {
		const state = flagState(message, LECTURE_FLAG);
		if (!state || state.rolled || !game.user.isGM) return;
		appendControls(html, [{
			action: "saves", icon: "fa-solid fa-brain", label: t("spycraft.sweeps.lectureRoll", { count: state.listeners.length })
		}], "lectureAction", () => rollLectureSaves(game.messages.get(message.id) ?? message));
	});
}
