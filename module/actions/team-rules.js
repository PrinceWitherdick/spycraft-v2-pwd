import { ofCombat, postNote } from "../chat/cards.js";
import { t } from "../i18n.js";
import { dispositionSide, opposedSides } from "../rules/combat.js";
import { ruleEffects } from "../rules/feat-rules.js";
import { inFight, mergeSide, sideBonuses, sideCoverSteps } from "../rules/team.js";
import { ignoringCoverSteps } from "../rules/guarding.js";
import { sideCoverKinds } from "../rules/cover-feats.js";
import { diceHolder, giveRollerDice } from "./action-dice.js";
import { offerStartDicePass } from "./bonus-dice.js";
import { mapContext, rulesReadMap } from "./map-reading.js";
import { perceivesToken } from "./senses.js";
import { dramaticScene } from "./dramatic.js";

/**
 * Feats and class abilities that reach a character's whole side (module/rules/team.js): a side that can't be
 * flanked or outnumbered, one that counts double, cover for those near a holder, opponents a holder counts as flanked,
 * an ambush's edge that lasts longer, easier Joint Actions, Initiative Counts raised as each round starts, and bonus
 * action dice as a fight starts. A teammate "who can see or hear you" is one on the holder's side who can (Stratagem,
 * Ten Against Ten Thousand, p83–84; module/actions/senses.js perceivesToken, M75); with the map's sight reading off,
 * anyone on the holder's side on the scene, or in the fight, still in it.
 *
 * Every holder's effect is read one way (effectNow): their own feats' and abilities' rules for that effect, worked
 * out with what's known now. Only what certainly applies counts, since nobody is asked.
 */

/**
 * The members of a character's side, itself always included: given a combatant, its fight's combatants on its side;
 * given a token (placeable or document), the tokens on the scene the canvas shows on its side. A side is the tokens'
 * disposition; with none (neutral), or no canvas, the character stands alone.
 * @param {Token|TokenDocument|Combatant|null|undefined} subject
 * @param {object} [options]
 * @param {boolean} [options.able=true] Only those still in the fight (inFight, p174); false keeps the fallen too.
 * @returns {(Token|Combatant)[]}
 */
export function sideOf(subject, { able = true } = {}) {
	if (!subject) return [];
	const keeps = (actor) => !able || inFight(actor.statuses);
	if (subject.documentName === "Combatant") {
		const side = dispositionSide(subject.token?.disposition);
		return subject.combat.combatants.filter((other) => other === subject
			|| (side && other.actor && other.token && dispositionSide(other.token.disposition) === side && keeps(other.actor)));
	}
	const doc = subject.document ?? subject;
	const side = dispositionSide(doc.disposition);
	if (!side || !canvas.ready) return [subject];
	return canvas.tokens.placeables.filter((other) => other.actor && dispositionSide(other.document.disposition) === side
		&& (other.document === doc || keeps(other.actor)));
}

/**
 * Whether a holder's teammate can see or hear them (p83–84; module/actions/senses.js perceivesToken, M75), so a bonus of
 * theirs that needs it reaches the teammate. Either one with no token counts as able to.
 * @param {TokenDocument|Token|null|undefined} member
 * @param {TokenDocument|Token|null|undefined} holder
 * @returns {boolean}
 */
const perceivesHolder = (member, holder) => !member || !holder || perceivesToken(member, holder);

/**
 * A combatant's teammates in the fight who can see or hear them (Seize the Moment, Synchronized, Tempo's Surge of Speed,
 * p39, p83–84): the others on their side (sideOf) whom perceivesHolder lets the holder reach.
 * @param {Combatant} combatant The holder.
 * @param {object} [options] As for sideOf: `able: false` keeps the fallen too.
 * @returns {Combatant[]}
 */
export function teammatesInSight(combatant, options) {
	return sideOf(combatant, options).filter((member) => member !== combatant && perceivesHolder(member.token, combatant.token));
}

/**
 * The tokens on the canvas opposing a token's side, still in the fight (inFight, p174).
 * @param {Token|TokenDocument|null|undefined} token
 * @returns {Token[]}
 */
export function opponentsOf(token) {
	const doc = token?.document ?? token;
	if (!doc || !canvas.ready || doc.parent !== canvas.scene) return [];
	return canvas.tokens.placeables.filter((other) => other.actor && other.document !== doc
		&& opposedSides(other.document.disposition, doc.disposition) && inFight(other.actor.statuses));
}

/**
 * What a character's `when` conditions read for a side-wide effect: their statuses, whether a fight is on, whether the
 * scene is dramatic, and the map (their terrain, light and side's numerical advantage) when a rule reads it.
 * @param {Actor} actor
 * @param {object[]} rules The rules being read.
 * @param {boolean} map Whether to read the map.
 * @returns {object}
 */
function sideContext(actor, rules, map) {
	return {
		statuses: [...(actor.statuses ?? [])],
		combat: Boolean(game.combat?.started),
		dramatic: dramaticScene(),
		...(map && rulesReadMap(rules) ? mapContext(actor) : {})
	};
}

/**
 * One actor-scope effect a character's own feats and abilities give now, and the rules it came from. Read from their
 * rules, not as the actor was prepared, so circumstances the preparation can't know (the map's numerical advantage, a
 * dramatic scene) count; never the rules an ambush or a vehicle adds, which bring no such effect.
 * @param {Actor|null|undefined} actor
 * @param {string} key An "actor" scope EFFECTS key.
 * @param {object} [options]
 * @param {boolean} [options.map=true] Read the map for the rules' conditions; false leaves those that need it out
 *   (the numerical advantage itself can't depend on the map's odds).
 * @param {object} [options.context] What the caller knows better, over what's read.
 * @returns {{value: unknown, sources: string[]}|null} Null when nothing gives it.
 */
export function effectNow(actor, key, { map = true, context = {} } = {}) {
	const rules = (actor?.system?.rules ?? []).filter((rule) => rule.kind === "effect" && rule.key === key);
	if (!rules.length) return null;
	const read = rules.some((rule) => rule.when) ? { ...sideContext(actor, rules, map), ...context } : context;
	const { effects, applied } = ruleEffects(rules, "actor", read);
	if (!applied.length) return null;
	return { value: effects[key], sources: [...new Set(applied.map((rule) => rule.name).filter(Boolean))] };
}

/**
 * The members whose own rules give an effect now (effectNow), each with its value and source rules' names.
 * @param {(Token|Combatant|Actor)[]} members
 * @param {string} key
 * @param {object} [options] As for effectNow.
 * @returns {{member: Token|Combatant|Actor, actor: Actor, value: unknown, sources: string[]}[]}
 */
export function holdersOf(members, key, options) {
	const held = [];
	for (const member of members ?? []) {
		const actor = member?.documentName === "Actor" ? member : member?.actor;
		const found = effectNow(actor, key, options);
		if (found) held.push({ member, actor, ...found });
	}
	return held;
}

/**
 * holdersOf, with each member's effect read only once, for many targets read together (the targeting readout): the
 * same side's holders, and the map their rules read, aren't read again for each target.
 * @returns {(members: (Token|Combatant|Actor)[], key: string) => ReturnType<typeof holdersOf>}
 */
export function cachedHolders() {
	const read = new Map();
	return (members, key) => (members ?? []).flatMap((member) => {
		const id = `${key}|${member?.document?.uuid ?? member?.uuid ?? member?.id}`;
		if (!read.has(id)) read.set(id, holdersOf([member], key));
		return read.get(id);
	});
}

/**
 * What an effect its holders on a character's side give the whole side, merged (mergeSide).
 * @param {Token|TokenDocument|Combatant|null|undefined} subject
 * @param {string} key
 * @param {object} [options] As for effectNow, and:
 * @param {"any"|"max"|"sum"|"set"} [options.merge="any"]
 * @param {(Token|Combatant|Actor)[]} [options.members] Those to count instead of sideOf(subject): a Joint Action's
 *   participants, a side already read.
 * @returns {boolean|number|unknown[]}
 */
export function sideEffect(subject, key, { merge = "any", members, ...options } = {}) {
	return mergeSide(holdersOf(members ?? sideOf(subject), key, options).map((entry) => entry.value), merge);
}

/**
 * Whether a target can't be flanked: they hold Ten Against Ten Thousand, or someone on their side they can see or hear
 * does (p84).
 * @param {Token|null|undefined} token
 * @param {Token[]} [side] sideOf(token), when already read.
 * @param {typeof holdersOf} [holders] How the holders are read: cachedHolders() for many targets.
 * @returns {boolean}
 */
export function sideNeverFlanked(token, side, holders = holdersOf) {
	if (!token) return false;
	const reached = holders(side ?? sideOf(token), "sideNeverFlanked").filter((entry) => perceivesToken(token, entry.member));
	return Boolean(mergeSide(reached.map((entry) => entry.value), "any"));
}

/**
 * The cover in quarters a target's side gives it whatever the walls say (Horde Basics, Portable Cover, p176, p51).
 * @param {Token|null|undefined} token
 * @param {Token[]} [side] sideOf(token), when already read.
 * @param {typeof holdersOf} [holders] How the holders are read: cachedHolders() for many targets.
 * @returns {number}
 */
export function sideCoverOf(token, side, holders = holdersOf) {
	return sideCoverParts(token, side, holders).steps;
}

/**
 * The cover a target's side gives it (sideCoverOf), and how much of it is personal cover that ignores the attacks
 * hitting it (Horde Basics, p176; M80).
 * @param {Token|null|undefined} token
 * @param {Token[]} [side] sideOf(token), when already read.
 * @param {typeof holdersOf} [holders] How the holders are read: cachedHolders() for many targets.
 * @returns {{steps: number, ignored: number, other: number, personal: number, scenery: number}} All in quarters;
 *   `other` is the best of the side's personal cover that doesn't ignore attacks, and `personal` and `scenery` the best
 *   of each kind (Portable Cover's is scenery cover, p51; M89).
 */
export function sideCoverParts(token, side, holders = holdersOf) {
	if (!token) return { steps: 0, ignored: 0, other: 0, personal: 0, scenery: 0 };
	const entries = holders(side ?? sideOf(token), "sideCover").flatMap(({ member, value }) => {
		const feet = member === token ? 0 : canvas.grid.measurePath([member.center, token.center]).distance;
		return (value ?? []).map((entry) => ({ ...entry, feet }));
	});
	return {
		steps: sideCoverSteps(entries),
		ignored: ignoringCoverSteps(entries),
		other: sideCoverSteps(entries.filter((entry) => !entry.ignores && !entry.scenery)),
		...sideCoverKinds(entries)
	};
}

/**
 * Whether an attacker counts every opponent within their CQB Range as flanked (Tac-Squad Supremacy, p177).
 * @param {Actor|null|undefined} actor
 * @returns {boolean}
 */
export const flanksInCqb = (actor) => Boolean(effectNow(actor, "flankInCqb")?.value);

/**
 * What each round's start adds to the side's Initiative Counts (Stratagem, p83), by combatant id.
 * @param {Combat} combat
 * @returns {Map<string, {value: number, from: string}>}
 */
export function roundInitiativeBonuses(combat) {
	const { members, reaches } = sideMembers(combat, "roundInitiative");
	return sideBonuses(members, reaches);
}

/**
 * A combat's members as module/rules/team.js sideBonuses reads them, with each one's value of an effect, and whether a
 * holder's bonus reaches a member: only teammates who can see or hear the holder gain it (p83, p84; M75).
 * @param {Combat} combat
 * @param {string} key The effect.
 * @param {object} [options] As for effectNow.
 * @returns {{members: {id: string, side: number, value: number, able: boolean}[], reaches: (holder: string, member: string) => boolean}}
 */
export function sideMembers(combat, key, options) {
	const tokenOf = (id) => combat.combatants.get(id)?.token;
	return {
		members: combat.combatants.map((combatant) => ({
			id: combatant.id,
			side: dispositionSide(combatant.token?.disposition),
			value: Number(effectNow(combatant.actor, key, options)?.value) || 0,
			able: Boolean(combatant.actor) && !combatant.isDefeated && inFight(combatant.actor.statuses)
		})),
		reaches: (holder, member) => perceivesHolder(tokenOf(member), tokenOf(holder))
	};
}

/**
 * Post one note for each holder whose ability gave its side something (sideBonuses' or temporaryGrants' results), naming
 * those who gained it.
 * @param {Combat} combat
 * @param {Iterable<[string, {value: number, from: string}]>} gains By combatant id.
 * @param {string} key The note's localization key, given names, value and source.
 */
export async function noteByHolder(combat, gains, key) {
	for (const [from, entries] of Map.groupBy([...gains], ([, gain]) => gain.from)) {
		const names = entries.map(([id]) => combat.combatants.get(id)?.name).filter(Boolean).join(", ");
		await postNote(null, t(key, { names, value: entries[0][1].value, source: combat.combatants.get(from)?.name ?? "" }), { flags: ofCombat(combat) });
	}
}

/**
 * Post who gained what at a round's start, by the holder whose ability it was, and whose rise an opponent's Horde
 * Supremacy halved (module/actions/senses.js countInSight; M75).
 * @param {Combat} combat
 * @param {Map<string, {value: number, from: string}>} bonuses
 * @param {Map<string, {count: number, sources: string[]}>} [sights] countInSight's results, by combatant id.
 */
export async function noteRoundInitiative(combat, bonuses, sights = new Map()) {
	await noteByHolder(combat, bonuses, "spycraft.featRules.roundInitiative");
	for (const [id, sight] of sights) {
		const name = combat.combatants.get(id)?.name;
		if (!name || !sight.sources?.length) continue;
		await postNote(null, t("spycraft.senses.riseHalvedTo", { name, names: sight.sources.join(", "), count: sight.count }), { flags: ofCombat(combat) });
	}
}

/**
 * Bonus action dice for those whose abilities give some as a fight starts (Hot-Blooded's 1, 2 in a dramatic scene,
 * p73), and one note for each count and source. GM's client, as the fight starts.
 * @param {Combat} combat
 */
export async function grantStartDice(combat) {
	const grants = [];
	for (const actor of new Set(combat.combatants.map((combatant) => combatant.actor).filter(Boolean))) {
		const held = effectNow(actor, "combatStartDice", { context: { combat: true } });
		const count = Math.max(0, Number(held?.value) || 0);
		if (count) grants.push({ actor, count, source: held.sources.join(", ") });
	}
	if (!grants.length) return;
	// Agents' pools are their own, and an animal partner's dice are its holder's (p203; M96); every other NPC's dice go
	// to the GC's one pool, given at once.
	const ownPool = (grant) => diceHolder(grant.actor)?.type === "agent";
	const gc = grants.filter((grant) => !ownPool(grant)).reduce((total, grant) => total + grant.count, 0);
	await Promise.all([
		// An agent's go at the fight's end (p73; module/actions/bonus-dice.js).
		...grants.filter(ownPool).map((grant) => giveRollerDice(grant.actor, grant.count, { lasts: "combat", source: grant.source })),
		...(gc ? [giveRollerDice(null, gc)] : [])
	]);
	const groups = Map.groupBy(grants, (grant) => `${grant.count}\u0000${grant.source}`);
	await Promise.all([...groups.values()].map((group) => {
		const { actor, count, source } = group[0];
		return group.length === 1
			? postNote(actor, t("spycraft.featRules.combatStartDice", { name: actor.name, count, source }))
			: postNote(null, t("spycraft.featRules.combatStartDiceMany", { names: group.map((grant) => grant.actor.name).join(", "), count, source }), { flags: ofCombat(combat) });
	}));
	// Hot-Blooded may pass one of them to a teammate (p73). The fight goes on while the player chooses.
	offerStartDicePass(combat, grants).catch((error) => console.error(error));
}
