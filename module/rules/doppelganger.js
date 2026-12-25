/**
 * Doppelganger (Faceman, Level 14, p37; M147): once a mission, the Faceman plays a character they've made a persona with
 * 1,000 Faces (p36) on that character's own sheet: attribute scores, feats and skills. Pure functions with no Foundry
 * dependency; module/actions/doppelganger.js makes the copy. Page numbers are PDF page indexes (printed page + 2).
 *
 * - A portrayal of a character of a higher career level than the Faceman's is played at the Faceman's class level, with
 *   everything the lost levels gave gone. The real character keeps their levels.
 * - No "powers" are copied (the core rules have none), nor implanted gear or permanent modifications (implanted gadgets,
 *   augmentations, chems) unless the Faceman holds the same.
 * - A character of another species can't be copied, nor their own Doppelganger ability.
 */

/** The rule key of the ability, which a copy never holds (p37). */
export const DOPPELGANGER_KEY = "doppelganger";

/** The flag on a copy: {of, from, persona, mission}, the Faceman's and the source's uuids, the persona's item id. */
export const DOPPELGANGER_FLAG = "doppelganger";

/**
 * The item flags that mark what's built into a character (module/actions/readiness.js, module/actions/test-subject.js),
 * an NPC's natural attack weapons among them (module/actions/npc.js, the NATURAL_KIND_FLAG of rules/npc-qualities.js).
 */
export const IMPLANT_FLAGS = Object.freeze(["fitted", "naturalAttack", "naturalKind"]);

/** The NPC quality whose items are fitted into the character (p448). */
const AUGMENTED = "augmented";

/** @param {unknown} value @returns {string} A name as two wordings of it are matched. */
const nameKey = (value) => String(value ?? "").trim().toLowerCase();

/**
 * Whether an actor is a Doppelganger copy, by its flags (this system's).
 * @param {object|null|undefined} flags The actor's flags under this system's id.
 * @returns {boolean}
 */
export const isDoppelgangerCopy = (flags) => Boolean(flags?.[DOPPELGANGER_FLAG]);

/**
 * Why Doppelganger is refused, or null when it may be used (p37). The character must be one the Faceman made a persona
 * with 1,000 Faces, the persona the one they're operating in, with an actor to copy, of the Faceman's own species. Only
 * an animal is another species among the core rules' characters.
 * @param {object} input
 * @param {boolean} input.inPersona   The Faceman is in a 1,000 Faces persona, not blown.
 * @param {string|null} input.from    The persona's source, by uuid; null when it was made with no actor.
 * @param {{type: string, category?: string}|null} input.source The source actor, null when it's gone.
 * @param {boolean} [input.self=false] The source is the Faceman.
 * @returns {"notInPersona"|"noActor"|"gone"|"self"|"species"|null}
 */
export function doppelgangerRefusal({ inPersona, from, source, self = false }) {
	if (!inPersona) return "notInPersona";
	if (!from) return "noActor";
	if (!source) return "gone";
	if (self) return "self";
	if (source.type === "npc" && source.category === "animal") return "species";
	return null;
}

/**
 * The career level the Faceman portrays the character at (p37): their own, unless it's higher than the Faceman's
 * career level, when it becomes the Faceman's class level. The page compares the target's career level with "yours"
 * and caps it at "your class level", so both are read as printed.
 * @param {object} input
 * @param {number} input.target      The character's career level.
 * @param {number} input.careerLevel The Faceman's career level.
 * @param {number} input.classLevel  The Faceman's Faceman level.
 * @returns {{level: number, capped: boolean, lost: number}}
 */
export function portrayalLevel({ target, careerLevel, classLevel }) {
	const own = Math.max(1, Math.trunc(Number(target)) || 1);
	const capped = own > (Math.trunc(Number(careerLevel)) || 0);
	const level = capped ? Math.max(1, Math.min(own, Math.trunc(Number(classLevel)) || 1)) : own;
	return { level, capped: level < own, lost: own - level };
}

/**
 * An agent's stored levels cut to a career level (p37): the advancement record and the skill ranks bought at each
 * level, kept to the first that many, with no drain left over (the levels a drain took are already gone from the career
 * level portrayed). The feats the lost levels gave are worked out from the agent's own record (a drain of the same
 * levels, module/rules/drain.js forfeitFeats) and dropped apart.
 * @param {{advancement?: object[], skills?: Record<string, {bought?: number[]}>}} system The agent's stored system data.
 * @param {number} level
 * @returns {{advancement: object[], skills: Record<string, {bought: number[]}>, drained: number}} The changes to it.
 */
export function cappedAgentData(system, level) {
	const keep = Math.max(1, Math.trunc(Number(level)) || 1);
	return {
		advancement: (system?.advancement ?? []).slice(0, keep).map((entry) => ({ ...entry })),
		skills: Object.fromEntries(Object.entries(system?.skills ?? {}).map(([key, skill]) => [key, { bought: [...(skill?.bought ?? [])].slice(0, keep) }])),
		drained: 0
	};
}

/**
 * The Threat Level a special NPC's copy is stored at, so it stands at a career level (p37; an NPC's Threat Level stands
 * in for its levels, p443): what it meets lowered by the levels lost. At least 1.
 * @param {object} input
 * @param {number} input.met     The Threat Level it meets now (its own, or the mission's when it follows that).
 * @param {number} input.current The career level it stands at now (its Tier and a drain taken into account).
 * @param {number} input.level   The career level to stand at.
 * @returns {number}
 */
export function cappedThreatLevel({ met, current, level }) {
	const lost = Math.max(0, (Math.trunc(Number(current)) || 0) - (Math.trunc(Number(level)) || 0));
	return Math.max(1, (Math.trunc(Number(met)) || 1) - lost);
}

/**
 * A rule list without the Doppelganger ability (p37).
 * @param {object[]|undefined} rules
 * @returns {object[]|undefined}
 */
const withoutDoppelganger = (rules) => (Array.isArray(rules) ? rules.filter((rule) => rule?.key !== DOPPELGANGER_KEY) : rules);

/**
 * Whether a rule list holds the Doppelganger ability.
 * @param {object[]|undefined} rules
 * @returns {boolean}
 */
const holdsDoppelganger = (rules) => Array.isArray(rules) && rules.some((rule) => rule?.key === DOPPELGANGER_KEY);

/**
 * What a copy takes of the character's items and NPC qualities (p37): everything but implanted gear and permanent
 * modifications the Faceman doesn't hold too, and with the Doppelganger ability taken off every class, feat and other
 * item that brings it. Implanted means built in (an augmented agent's or NPC's fitted item, a natural attack's weapon,
 * p27, p448) or named by an NPC's augmented quality, whose entry goes too.
 * @param {object} input
 * @param {object[]} input.items   The character's item data (toObject()).
 * @param {{key: string, choice?: string}[]} [input.qualities] An NPC's quality entries.
 * @param {Iterable<string>} [input.held] The names of what the Faceman has built in themselves.
 * @param {string} input.systemId  The flag scope the implant flags are under.
 * @returns {{items: object[], qualities: object[], stripped: string[], ability: boolean}} The kept items and entries,
 *   the names of what was left out, and whether a Doppelganger ability was taken off.
 */
export function copiedParts({ items, qualities = [], held = [], systemId }) {
	const own = new Set([...held].map(nameKey).filter(Boolean));
	const fitted = (qualities ?? []).filter((entry) => entry?.key === AUGMENTED && nameKey(entry.choice))
		.filter((entry) => !own.has(nameKey(entry.choice)));
	const fittedNames = fitted.map((entry) => nameKey(entry.choice));
	const implanted = (item) => {
		const flags = item?.flags?.[systemId] ?? {};
		const name = nameKey(item?.name);
		if (own.has(name)) return false;
		return IMPLANT_FLAGS.some((flag) => flags[flag]) || fittedNames.some((choice) => name.includes(choice));
	};
	const stripped = [];
	let ability = false;
	const kept = [];
	for (const item of items ?? []) {
		if (implanted(item)) {
			stripped.push(item.name);
			continue;
		}
		const system = item.system ?? {};
		const abilities = Array.isArray(system.abilities) ? system.abilities : null;
		const found = holdsDoppelganger(system.rules) || Boolean(abilities?.some((entry) => holdsDoppelganger(entry?.rules)));
		if (!found) {
			kept.push(item);
			continue;
		}
		ability = true;
		kept.push({
			...item,
			// Unlinked from its compendium entry, so bringing it up to the entry's rules never gives the ability back
			// (module/actions/feat-rules.js syncRules).
			_stats: { ...(item._stats ?? {}), compendiumSource: null, duplicateSource: null },
			system: {
				...system,
				...(Array.isArray(system.rules) ? { rules: withoutDoppelganger(system.rules) } : {}),
				...(abilities ? { abilities: abilities.map((entry) => (holdsDoppelganger(entry?.rules) ? { ...entry, rules: withoutDoppelganger(entry.rules) } : entry)) } : {})
			}
		});
	}
	// An NPC's Doppelganger as a class ability quality (p448), and the augmented entries for what's left out.
	const keptQualities = [];
	for (const entry of qualities ?? []) {
		if (fitted.includes(entry)) {
			stripped.push(String(entry.choice).trim());
			continue;
		}
		if (entry?.key === "classAbility" && /doppelganger/i.test(String(entry.choice ?? ""))) {
			ability = true;
			continue;
		}
		keptQualities.push(entry);
	}
	return { items: kept, qualities: keptQualities, stripped: [...new Set(stripped)], ability };
}
