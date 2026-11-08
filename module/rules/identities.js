import { rankOpposed } from "./checks.js";

/**
 * Covers, identities and looking harmless (M86): Flawless Identity's alternate identities (p211), the linked
 * identities Usual Suspects hands out from Level 7 (p76), the cargo's matching cover under Protect the Package (p85),
 * Shadow Cabinet's cut to a teammate's exposure (p77), and Terminally Harmless at a fight's start (p76). Pure functions
 * with no Foundry dependency. Page numbers are PDF page indexes (printed page + 2).
 */

/**
 * An alternate identity (Flawless Identity, p211): documented as a cover identity of Power Rating 6, with 1 Profession
 * focus and 2 Interests. Getting into character costs 1 action die and takes 1 minute; dropping it is a free action.
 */
export const FLAWLESS = Object.freeze({ power: 6, interests: 2, dice: 1, minutes: 1 });

/** The skill whose focus an alternate identity brings (p211). */
export const PERSONA_SKILL = "profession";

/** The cover identity item's flag holding what it is as an alternate identity (Persona). */
export const PERSONA_FLAG = "persona";

/** The character's flag naming the item of the alternate identity they're in. */
export const IN_CHARACTER_FLAG = "inCharacter";

/** A cover identity's flag once it's blown (module/actions/covert-gear.js). */
export const BLOWN_FLAG = "blown";

/**
 * @typedef {object} Persona What an alternate identity holds (p211).
 * @property {boolean} flawless Held as with Flawless Identity, so only brainwashing uncovers its owner while in it.
 * @property {string} focus     Its Profession focus, "" while not yet chosen.
 * @property {string[]} interests Its Interests, 2 at most.
 * @property {boolean} [linked] Handed out by Usual Suspects at Level 7 (p76), not defined with the feat.
 */

/**
 * How many alternate identities Flawless Identity gives (p211): the character's starting action dice.
 * @param {number} startingDice
 * @returns {number}
 */
export const personaLimit = (startingDice) => Math.max(0, Math.trunc(Number(startingDice)) || 0);

/** @param {string} value @returns {string} Trimmed, its spaces run together. */
const clean = (value) => String(value ?? "").trim().replace(/\s+/g, " ");

/** @param {string} value @returns {string} The key two wordings of an entry are matched by, regardless of case or spacing. */
const matchKey = (value) => clean(value).toLowerCase();

/**
 * Entries without blanks or repeats, matched regardless of case or spacing, in their first wording.
 * @param {Iterable<string>} entries
 * @returns {string[]}
 */
function distinct(entries) {
	const seen = new Set();
	const kept = [];
	for (const entry of entries ?? []) {
		const value = clean(entry);
		if (!value || seen.has(matchKey(value))) continue;
		seen.add(matchKey(value));
		kept.push(value);
	}
	return kept;
}

/**
 * An alternate identity's focus and Interests as entered: trimmed, without repeats, 2 Interests at most (p211).
 * @param {object} input
 * @param {string} [input.focus]
 * @param {Iterable<string>} [input.interests]
 * @returns {{focus: string, interests: string[]}}
 */
export function personaDefinition({ focus = "", interests = [] } = {}) {
	return { focus: clean(focus), interests: distinct(interests).slice(0, FLAWLESS.interests) };
}

/**
 * Whether an alternate identity has been defined: its Profession focus and both Interests chosen (p211).
 * @param {Persona|null|undefined} persona
 * @returns {boolean}
 */
export const personaDefined = (persona) => Boolean(persona?.focus) && (persona?.interests?.length ?? 0) >= FLAWLESS.interests;

/**
 * Whether an alternate identity may be defined now (p211): one not yet defined at any time, since it's defined as the
 * feat is taken; a defined one is replaced only during a mission's Intel Phase.
 * @param {object} input
 * @param {boolean} input.defined     personaDefined().
 * @param {boolean} input.intelPhase  The mission's Intel Phase is running.
 * @returns {boolean}
 */
export const personaEditable = ({ defined, intelPhase }) => !defined || Boolean(intelPhase);

/**
 * Whether one more alternate identity may be made (p211): fewer than the limit held, or any number in the Intel Phase,
 * when an old one may be replaced. The limit counts only those defined with the feat, not Usual Suspects' (p76).
 * @param {object} input
 * @param {number} input.held   The character's own alternate identities.
 * @param {number} input.limit  personaLimit().
 * @returns {boolean}
 */
export const personaRoom = ({ held, limit }) => (Math.trunc(held) || 0) < limit;

/**
 * What an alternate identity in use adds while the character is in it (p211): its Profession focus and its Interests,
 * usable only then. Nothing for an identity blown or never meant as one.
 * @param {Persona|null|undefined} persona
 * @param {object} [state]
 * @param {boolean} [state.blown=false]
 * @returns {{focus: string, interests: string[]}|null}
 */
export function personaAdds(persona, { blown = false } = {}) {
	if (!persona?.flawless || blown) return null;
	const { focus, interests } = personaDefinition(persona);
	return { focus, interests };
}

/**
 * The alternate identity a character is in, as their sheet and checks read it (p211): the item they named with
 * IN_CHARACTER_FLAG, while it's still an alternate identity and not blown. Null otherwise.
 * @param {{id: string, name: string, flags?: object}|null|undefined} item The named item, its flags this system's.
 * @returns {{id: string, name: string, focus: string, interests: string[]}|null}
 */
export function personaInForce(item) {
	if (!item) return null;
	const adds = personaAdds(item.flags?.[PERSONA_FLAG], { blown: Boolean(item.flags?.[BLOWN_FLAG]) });
	return adds ? { id: item.id, name: item.name, ...adds } : null;
}

/**
 * A character's Interests in play: their own, and the alternate identity's while they're in it (p55, p211). The agent
 * data model derives it as `system.interestsInPlay`, which readers use.
 * @param {{interests?: Iterable<string>, persona?: {interests?: string[]}|null}} system
 * @returns {string[]}
 */
export const interestsInPlay = (system) => distinct([...(system?.interests ?? []), ...(system?.persona?.interests ?? [])]);

/**
 * A skill's focuses in play: the character's own, and for Profession the alternate identity's while they're in it
 * (p211). The agent data model derives it as each focus skill's `focusesInPlay`, which readers use.
 * @param {{skills?: object, persona?: {focus?: string}|null}} system
 * @param {string} skill
 * @returns {string[]}
 */
export function focusesInPlay(system, skill) {
	const own = [...(system?.skills?.[skill]?.focuses ?? [])];
	const extra = skill === PERSONA_SKILL ? system?.persona?.focus : "";
	return extra ? distinct([...own, extra]) : own;
}

/**
 * Whether looking into a cover identity is refused (Flawless Identity, p211): while its owner is in an alternate
 * identity, only a successful brainwashing uncovers them, and the documents hold.
 * @param {object} input
 * @param {boolean} input.flawless    The identity is held as with Flawless Identity.
 * @param {boolean} input.inCharacter Its owner is in it now.
 * @returns {boolean}
 */
export const unmaskBarred = ({ flawless, inCharacter }) => Boolean(flawless && inCharacter);

/* -------------------------------------------- */
/*  Shadow Cabinet (p77)                         */
/* -------------------------------------------- */

/** Shadow Cabinet's cut to a teammate's exposure penalty, and the least it leaves, by standing (p77). */
export const SHADOW_CABINET_STEP = Object.freeze({ reputation: 1, netWorth: 50000 });

/**
 * What Shadow Cabinet takes off a teammate's exposure penalty (p77): 1 Reputation or $50,000 of Net Worth, never
 * leaving less than that much. Nothing for a penalty no bigger than the step.
 * @param {number} loss  The penalty, in the standing's own units.
 * @param {"reputation"|"netWorth"} field
 * @returns {number}
 */
export function shadowCabinetCut(loss, field) {
	const step = SHADOW_CABINET_STEP[field] ?? SHADOW_CABINET_STEP.reputation;
	const penalty = Math.max(0, Number(loss) || 0);
	return Math.max(0, Math.min(step, penalty - step));
}

/* -------------------------------------------- */
/*  Terminally Harmless (p76)                    */
/* -------------------------------------------- */

/** Terminally Harmless's check, and the check each opponent opposes it with (p76). */
export const HARMLESS_CHECK = Object.freeze({ skill: "blend", check: "stealth", attributes: Object.freeze(["dex", "cha"]) });
export const HARMLESS_OPPOSED = Object.freeze({ skill: "senseMotive", attribute: "wis", tags: Object.freeze(["VIS"]) });

/**
 * The last round an opponent fooled by Terminally Harmless can't attack the Illuminatus (p76): a number of rounds equal
 * to the class level, counting the round the fight starts in.
 * @param {number} round      The fight's round as the check is applied (1 for its first).
 * @param {number} classLevel
 * @returns {number}
 */
export const harmlessUntil = (round, classLevel) => Math.max(1, Math.trunc(round) || 1) + Math.max(0, Math.trunc(classLevel) || 0) - 1;

/**
 * Whether an opponent is fooled by Terminally Harmless (p76): the Blend/Stealth result beats their Sense Motive (p93),
 * a tie going to the higher bonus. A tie that the bonuses don't break fools no one; the GC may roll it off.
 * @param {{result: number, bonus: number}} ours
 * @param {{result: number, bonus: number}|null} theirs Null when the opponent made no check.
 * @returns {boolean}
 */
export function harmlessFools(ours, theirs) {
	if (!theirs) return false;
	const places = rankOpposed([{ side: "ours", ...ours }, { side: "theirs", ...theirs }]);
	return places[0]?.length === 1 && places[0][0].side === "ours";
}

/**
 * @typedef {object} HarmlessEntry Those a character's Terminally Harmless fooled in a fight (p76).
 * @property {string} actor  The Illuminatus's uuid.
 * @property {string[]} from The fooled opponents' uuids.
 * @property {number} until  The last round they can't attack them (harmlessUntil).
 */

/**
 * Whether an attacker can't choose a target for an attack action (p76): the target's Terminally Harmless fooled them,
 * and its rounds haven't passed.
 * @param {HarmlessEntry[]} entries The fight's.
 * @param {object} input
 * @param {string} input.attacker The attacker's uuid.
 * @param {string} input.target   The target's uuid.
 * @param {number} input.round    The fight's round now.
 * @returns {boolean}
 */
export function harmlessBars(entries, { attacker, target, round }) {
	return (entries ?? []).some((entry) => entry.actor === target && entry.from?.includes(attacker) && round <= entry.until);
}

/**
 * The fight's entries without a character's: what readying a weapon, an attack action or an Intimidate check leaves
 * (p76).
 * @param {HarmlessEntry[]} entries
 * @param {string} actor
 * @returns {HarmlessEntry[]}
 */
export const harmlessEnded = (entries, actor) => (entries ?? []).filter((entry) => entry.actor !== actor);
