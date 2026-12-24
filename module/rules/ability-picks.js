/**
 * The choices a class's abilities ask for (M209): each ability's option slots (Fight On, p51; Perfect Killer, p82), a
 * cross-class pick's own options (p42), a chosen option's own picks (Hard-Wired's skills, p39) and the ability's own
 * picks (Weapon Specialist's proficiencies, p51; Field of Expertise's typed focuses, p86). Lifted from the class sheet
 * so the builder's Class step and the agent's warnings read the same slots. Pure, with no Foundry globals. Page numbers
 * are PDF page indexes (printed page + 2).
 *
 * A choice is `{value, label}` with the option's own label, or `{value, labelKey}` for a skill or proficiency, which
 * the caller localizes.
 */
import { PROFICIENCIES, SKILLS } from "../config.js";
import { abilityKey, abilityLevels, countPicks, optionSlots, optionsForSlot } from "./classes.js";
import { crossClassBarred } from "./campaign-bans.js";
import { crossClassSlots } from "./cross-class.js";
import { FIELD_SLOTS } from "./expertise.js";
import { OWN_PICKS, optionPickKey, ownPickCount } from "./feat-rules.js";

/**
 * @typedef {{value: string, label?: string, labelKey?: string}} PickChoice
 * @typedef {{slot: number, options: PickChoice[], selected: string, typed?: boolean, labelKey?: string}} PickSlot
 * @typedef {object} AbilityPicks
 * @property {number} index        The ability's place in the class's list, which the form's names use.
 * @property {string} key          abilityKey of its name.
 * @property {string} name
 * @property {number[]} levels     The class levels whose table entries name it.
 * @property {PickSlot[]} picks    Its option slots.
 * @property {{label: string, crossIndex: number, picks: PickSlot[]}[]} crossPicks
 * @property {{label: string, optionKey: string, pickKey: string, picks: PickSlot[]}[]} optionPicks
 * @property {PickSlot[]} ownPicks
 */

/** What joins a cross-class pick's key to its option's in the form's name for that option's own picks (F-199). */
export const CROSS_OPTION = "~";

/** An option as a choice for a select: its key, labelled as written. */
export const asChoice = (option) => ({ value: option.key, label: option.label || option.key });

/**
 * Skills to pick from: a class's own class skills, or any.
 * @param {string} kind
 * @param {Iterable<string>} classSkills
 * @returns {PickChoice[]}
 */
export const skillChoices = (kind, classSkills) => (kind === "classSkill" ? [...(classSkills ?? [])] : Object.keys(SKILLS))
	.map((skill) => ({ value: skill, labelKey: `spycraft.skills.${skill}` }));

/**
 * Weapon proficiencies as choices.
 * @param {string[]} keys
 * @returns {PickChoice[]}
 */
export const proficiencyChoices = (keys) => keys.map((value) => ({ value, labelKey: `spycraft.proficiencies.${value}` }));

/**
 * What abilityPickParts reads of a class: its system data, whose `rows` is its table to its last level, or the agent's
 * class source, which has only the `table`, at a class level.
 * @param {{abilities?: object[], rows?: object[], table?: object[], picks?: object[], classSkills?: Iterable<string>}} cls
 * @param {number} classLevel
 * @param {Iterable<string>|null} [proficiencies] The proficiencies the holder has; null for any.
 * @param {Iterable<string>|null} [heldClassSkills] The holder's class skills now; null off an agent.
 * @returns {Parameters<typeof abilityPickParts>[0]}
 */
export const classPickInput = (cls, classLevel, proficiencies = null, heldClassSkills = null, bans = null) => ({
	abilities: cls.abilities ?? [], rows: cls.rows ?? cls.table ?? [], classLevel, picks: cls.picks ?? [], classSkills: cls.classSkills ?? [], proficiencies,
	heldClassSkills,
	// The Cross-Class Ability's entries of a base class the GC ruled out, which are off its list (p43).
	barred: crossClassBarred(bans, (cls.abilities ?? []).flatMap((ability) => ability.crossClass ?? []))
});

/**
 * An agent's class skills now, from its derived skills (`system.skills`), for classPickInput; null off an agent.
 * @param {Record<string, {classSkill?: boolean}>|undefined} skills
 * @returns {string[]|null}
 */
export const heldClassSkillsOf = (skills) => (skills ? Object.entries(skills).filter(([, skill]) => skill?.classSkill).map(([key]) => key) : null);

/**
 * Whether an ability's options are cross-class skills to make class skills, and nothing more (Versatility, p41, p87):
 * each option grants its skill as a class skill, and the ability has no rules of its own. By Any Means, which may pick
 * any skill (p32), has its rules.
 * @param {object} ability
 * @returns {boolean}
 */
export const picksCrossClassSkills = (ability) => !(ability?.rules ?? []).length && (ability?.options ?? []).length > 0
	&& ability.options.every((option) => (ability.grants ?? []).some((grant) => grant.type === "classSkill" && grant.option === option.key));

/**
 * Every ability's choices at a class level, as the class sheet lists them, whether or not it asks for any.
 * @param {object} input
 * @param {object[]} input.abilities The class's ability list (`system.abilities`).
 * @param {{abilities: string}[]} input.rows The class's table from Level 1.
 * @param {number} input.classLevel The level held in the class; 0 off an agent.
 * @param {{ability: string, option: string}[]} [input.picks] What's chosen (`system.picks`).
 * @param {Iterable<string>} [input.classSkills]
 * @param {Iterable<string>|null} [input.proficiencies] The proficiencies the holder has; null or empty for any.
 * @param {Iterable<string>|null} [input.heldClassSkills] The holder's class skills; null off an agent.
 * @param {Set<string>|null} [input.only] Only these abilities, by key; the rest are left out unbuilt.
 * @param {Set<string>|null} [input.barred] Option keys the campaign leaves out (crossClassBarred, p43): each is offered
 *   only where it's picked already.
 * @returns {AbilityPicks[]}
 */
export function abilityPickParts({ abilities, rows, classLevel, picks = [], classSkills = [], proficiencies = null, heldClassSkills = null, only = null, barred = null }) {
	const levelsOf = new Map(abilityLevels(rows ?? []).map(({ key, levels }) => [key, levels]));
	// Each ability's latest table entry so far, for the picks its parentheses allow.
	const latestText = new Map(abilityLevels((rows ?? []).slice(0, classLevel)).map((entry) => [entry.key, entry.text]));
	// On an agent, only the proficiencies they hold, even none (p51; F-289); off one, any.
	const held = proficiencies ? [...proficiencies] : null;
	// The options picked, by the ability (or an option's own picks' key) they were picked for.
	const pickedFor = Map.groupBy(picks, (pick) => pick.ability);
	const optionsOf = (ability) => (pickedFor.get(ability) ?? []).map((pick) => pick.option);
	return (abilities ?? []).flatMap((ability, index) => {
		const key = abilityKey(ability.name);
		if (only && !only.has(key)) return [];
		const chosen = optionsOf(key);
		const levels = levelsOf.get(key) ?? [];
		const gainedTimes = levels.filter((level) => level <= classLevel).length;
		const slots = optionSlots(ability, gainedTimes, latestText.get(key));
		// Versatility picks cross-class skills (p41, p87): on an agent, a skill that's a class skill already from elsewhere
		// (the origin's "always a class skill", p20–23, or another class's, p30) isn't one, unless it's this slot's pick.
		// Those this ability gave aren't counted against it.
		const crossClassOnly = (entry, taken, slot) => {
			// An option the campaign leaves out isn't offered, unless it's this slot's pick already (p43).
			const options = optionsForSlot(entry, taken, slot).filter((option) => !barred?.has(option.key) || option.key === taken[slot]);
			if (!heldClassSkills || !picksCrossClassSkills(entry)) return options;
			const elsewhere = new Set([...heldClassSkills].filter((skill) => !taken.includes(skill)));
			return options.filter((option) => option.key === taken[slot] || !elsewhere.has(option.key));
		};
		// A cross-class pick with options of its own asks for them too (By Any Means' skill, Ph.D.'s, p42), once it's
		// picked: Ph.D.'s count comes from its table entry, not how often it was taken.
		const times = countPicks(chosen);
		const crossPicks = (ability.crossClass ?? []).flatMap((entry, crossIndex) => {
			const count = times[entry.key] ? crossClassSlots(entry, times[entry.key]) : 0;
			if (!count) return [];
			const own = optionsOf(entry.key);
			return [{ label: entry.label, crossIndex, picks: Array.from({ length: count }, (_, slot) => ({ slot, options: optionsForSlot(entry, own, slot).map(asChoice), selected: own[slot] ?? "" })) }];
		});
		// A chosen option's own picks (Hard-Wired's 3 Hacker class skills, p39), and those of an option chosen for a
		// cross-class pick (Skill Mastery's skill, p42, p44; F-199), kept under the picked ability's key and named in the form
		// by it and the option (CROSS_OPTION). A cross-class option's class skills are the emulated class's (p37, p42).
		const optionPick = (option, pickKey, optionKey, label, skills = classSkills) => {
			const own = optionsOf(pickKey);
			const choices = skillChoices(option.picks.kind, skills);
			return { label, optionKey, pickKey, picks: Array.from({ length: option.picks.count }, (_, slot) => ({ slot, options: choices, selected: own[slot] ?? "" })) };
		};
		const withPicks = (options, chosenOptions) => (options ?? []).filter((option) => option.picks?.count > 0 && chosenOptions.includes(option.key));
		const optionPicks = [
			...withPicks(ability.options, chosen).map((option) => optionPick(option, optionPickKey(key, option.key), option.key, option.label || option.key)),
			...(ability.crossClass ?? []).filter((entry) => times[entry.key]).flatMap((entry) => withPicks(entry.options, optionsOf(entry.key))
				.map((option) => optionPick(option, optionPickKey(entry.key, option.key), `${entry.key}${CROSS_OPTION}${option.key}`,
					`${entry.label}: ${option.label || option.key}`, entry.classSkills ?? classSkills)))
		];
		// The ability's own picks beside its options (Weapon Specialist's proficiencies, p51; M80): proficiencies the
		// character holds (F-289), or any on a class of its own. One picked already stays listed, so the sheet shows it,
		// though the agent's warnings say it isn't held. Only once the ability is gained, as its options are, since the
		// form keeps picks only beside those.
		const ownCount = gainedTimes > 0 ? ownPickCount(ability, chosen) : 0;
		const ownChosen = optionsOf(optionPickKey(key, OWN_PICKS));
		const ownChoices = ownCount && ability.picks.kind === "proficiency"
			? proficiencyChoices(held ? [...new Set([...held, ...ownChosen.filter(Boolean)])] : PROFICIENCIES)
			: ownCount ? skillChoices(ability.picks.kind, classSkills) : [];
		// Focuses are typed, each slot with a label of its own (Field of Expertise's key skill focus and Profession focus,
		// p86; M98).
		const typed = ability.picks?.kind === "focus";
		const ownPicks = Array.from({ length: ownCount }, (_, slot) => ({
			slot, options: ownChoices, selected: ownChosen[slot] ?? "",
			...(typed ? { typed: true, labelKey: `spycraft.expertise.picks.${FIELD_SLOTS[slot] ?? "keyFocus"}` } : {})
		}));
		return [{
			index,
			key,
			name: ability.name,
			levels,
			picks: Array.from({ length: slots }, (_, slot) => ({ slot, options: crossClassOnly(ability, chosen, slot).map(asChoice), selected: chosen[slot] ?? "" })),
			crossPicks,
			optionPicks,
			ownPicks
		}];
	});
}

/** Every slot of one ability's choices. */
const slotsOf = (group) => [...group.picks, ...group.crossPicks.flatMap((entry) => entry.picks), ...group.optionPicks.flatMap((entry) => entry.picks), ...group.ownPicks];

/**
 * What's chosen in one ability's slots, for its row to name (F-155, F-277): each option picked, as its slot offers it,
 * once each, with how many times when it's picked more than once; a typed pick as typed. Its options first, then a
 * cross-class pick's own, an option's own picks and the ability's own.
 * @param {AbilityPicks} group
 * @returns {(PickChoice & {count: number})[]}
 */
export function chosenChoices(group) {
	const chosen = new Map();
	for (const slot of slotsOf(group)) {
		const value = String(slot.selected ?? "").trim();
		if (!value) continue;
		const known = chosen.get(value);
		if (known) {
			known.count++;
			continue;
		}
		const offered = slot.options.find((option) => option.value === value);
		chosen.set(value, { ...(offered ?? { value, label: value }), count: 1 });
	}
	return [...chosen.values()];
}

/**
 * The abilities that ask for a choice, of those the holder has from the class: a core ability it doesn't give asks for
 * nothing (p30; M209). Only those held are built.
 * @param {Parameters<typeof abilityPickParts>[0]} input
 * @param {Iterable<string>|null} [held] The keys of the abilities held from the class; null for all of them.
 * @returns {AbilityPicks[]}
 */
export function heldPickGroups(input, held = null) {
	return abilityPickParts({ ...input, only: held ? new Set(held) : null }).filter((group) => slotsOf(group).length);
}

/**
 * How many of the choices are still open, and the abilities that have any: every slot with nothing chosen, typed
 * focuses too.
 * @param {AbilityPicks[]} groups
 * @returns {{open: number, names: string[]}}
 */
export function openAbilityPicks(groups) {
	let open = 0;
	const names = [];
	for (const group of groups ?? []) {
		const count = slotsOf(group).filter((slot) => !String(slot.selected ?? "").trim()).length;
		if (!count) continue;
		open += count;
		names.push(group.name);
	}
	return { open, names };
}

/**
 * A class's `picks` from its form's choices, by ability and slot, as the class sheet and the builder name them:
 * `abilityPicks.<index>.<slot>`, `crossPicks.<crossIndex>.<slot>`, `optionPicks.<index>.<optionKey>.<slot>` and
 * `ownPicks.<index>.<slot>`.
 * @param {object[]} stored The class's ability list as stored.
 * @param {object} values
 * @param {Record<string, Record<string, string>>} [values.abilityPicks]
 * @param {Record<string, Record<string, string>>} [values.crossPicks]
 * @param {Record<string, Record<string, Record<string, string>>>} [values.optionPicks]
 * @param {Record<string, Record<string, string>>} [values.ownPicks]
 * @returns {{ability: string, option: string}[]}
 */
export function picksFromForm(stored, { abilityPicks, crossPicks, optionPicks, ownPicks } = {}) {
	const picks = Object.entries(abilityPicks ?? {}).flatMap(([index, slots]) => {
		const ability = abilityKey(stored[Number(index)]?.name ?? "");
		return Object.values(slots ?? {}).filter(Boolean).map((option) => ({ ability, option }));
	});
	// A cross-class pick's own options, under its key (p42).
	const entries = stored.flatMap((ability) => ability.crossClass ?? []);
	for (const [crossIndex, slots] of Object.entries(crossPicks ?? {})) {
		const entry = entries[Number(crossIndex)];
		if (entry) picks.push(...Object.values(slots ?? {}).filter(Boolean).map((option) => ({ ability: entry.key, option })));
	}
	// An option's own picks, under the ability's and option's keys (Hard-Wired's skills, p39).
	for (const [index, byOption] of Object.entries(optionPicks ?? {})) {
		const ability = abilityKey(stored[Number(index)]?.name ?? "");
		for (const [option, slots] of Object.entries(byOption ?? {})) {
			// A cross-class pick's option's, under that pick's key (F-199).
			const [crossKey, crossOption] = option.split(CROSS_OPTION);
			const key = crossOption ? optionPickKey(crossKey, crossOption) : optionPickKey(ability, option);
			picks.push(...[...new Set(Object.values(slots ?? {}).filter(Boolean))].map((skill) => ({ ability: key, option: skill })));
		}
	}
	// The ability's own picks, under its key and OWN_PICKS (Weapon Specialist's proficiencies, p51; M80).
	for (const [index, slots] of Object.entries(ownPicks ?? {})) {
		const definition = stored[Number(index)];
		const ability = abilityKey(definition?.name ?? "");
		// Typed focuses keep their slots, an empty one too, since each slot means its own thing (p86; M98).
		const values = definition?.picks?.kind === "focus"
			? Object.entries(slots ?? {}).sort(([a], [b]) => Number(a) - Number(b)).map(([, value]) => String(value ?? "").trim())
			: [...new Set(Object.values(slots ?? {}).filter(Boolean))];
		picks.push(...values.map((value) => ({ ability: optionPickKey(ability, OWN_PICKS), option: value })));
	}
	return picks;
}

/**
 * How many picks each key holds room for at a class level: an ability's options, a cross-class pick's own (p42), a
 * chosen option's own (p39) and the ability's own (p51, p86).
 * @param {Parameters<typeof abilityPickParts>[0]} input
 * @returns {Map<string, number>}
 */
function pickRoom(input) {
	const room = new Map();
	const add = (key, count) => room.set(key, (room.get(key) ?? 0) + count);
	const crossKeys = new Map((input.abilities ?? []).map((ability) => [abilityKey(ability.name), (ability.crossClass ?? []).map((entry) => entry.key)]));
	for (const part of abilityPickParts(input)) {
		add(part.key, part.picks.length);
		for (const cross of part.crossPicks) add(crossKeys.get(part.key)?.[cross.crossIndex] ?? "", cross.picks.length);
		for (const option of part.optionPicks) add(option.pickKey, option.picks.length);
		add(optionPickKey(part.key, OWN_PICKS), part.ownPicks.length);
	}
	return room;
}

/**
 * A class's picks once a level of it is undone (F-017): each kind of pick the class level held kept to as many as the
 * level below has room for, the earliest first, so the choice the undone level made goes with it (Crash Course's
 * second Chase feat, p53). Picks the class doesn't know are kept.
 * @param {Parameters<typeof abilityPickParts>[0]} input At the class level before the undo.
 * @param {number} classLevel The class level after it.
 * @returns {{ability: string, option: string}[]}
 */
export function picksAtLevel(input, classLevel) {
	const known = pickRoom(input);
	let picks = [...(input.picks ?? [])];
	// Twice: fewer cross-class picks leave fewer of their own options (Ph.D.'s, p42).
	for (let pass = 0; pass < 2; pass++) {
		const room = pickRoom({ ...input, picks, classLevel });
		const used = new Map();
		picks = picks.filter((pick) => {
			if (!known.has(pick.ability)) return true;
			const count = (used.get(pick.ability) ?? 0) + 1;
			used.set(pick.ability, count);
			return count <= (room.get(pick.ability) ?? 0);
		});
	}
	return picks;
}
