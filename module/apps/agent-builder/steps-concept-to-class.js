import { ATTRIBUTES, ORIGIN_CATEGORIES, ORIGIN_TYPES, SAVES } from "../../config.js";
import { regionOptions } from "../../sheets/region-options.js";
import { archetypeCards } from "../../actions/archetypes.js";
import { activeCampaign } from "../../actions/campaign.js";
import { campaignBans } from "../../actions/campaign-bans.js";
import { signed, t } from "../../i18n.js";
import { ARCHETYPE_LEVELS } from "../../rules/archetypes.js";
import { classBanned } from "../../rules/campaign-bans.js";
import { abilityKey, abilityTitles, givesAbility, tierRules } from "../../rules/classes.js";
import { classPickInput, heldClassSkillsOf, heldPickGroups, openAbilityPicks } from "../../rules/ability-picks.js";
import { localizedPickParts } from "../../sheets/ability-pick-labels.js";
import { pointBuyCost } from "../../rules/core-tables.js";
import { STARTING_LEVELS } from "../../rules/creation.js";
import { choicesTaken, isOpenGrant, linkGrantChoices } from "../../rules/grants.js";
import { attributeTiesOn, describeGrant, grantChoiceOptions, originPickContext } from "../../sheets/grant-labels.js";
import { classImage } from "./class-art.js";
import { internals } from "./internals.js";
import { POINT_BUY_MAX, POINT_BUY_MIN, draftItems, startingLevelSetting } from "./shared.js";

/**
 * What the character builder's (module/apps/AgentBuilder.js) steps from the
 * Concept to the class need, in both modes, and level mode's review. Each
 * function takes the builder window.
 */

/** Step 0: who the agent is, whom they work for, and the level the game starts at (p14, p29). */
export function conceptContext(app) {
	const system = app.draft.system;
	return {
		name: app.draft.name,
		codeName: system.details.codeName,
		campaign: system.details.campaign,
		allegiance: system.allegiance,
		allegianceOptions: { faction: "spycraft.allegiance.faction", freelance: "spycraft.allegiance.freelance" },
		isFaction: system.allegiance === "faction",
		faction: system.faction,
		// The homeland the Level 1 Cultures focus must be, and Table 2.27's listener region (p100, p125; M126).
		homeRegion: system.homeRegion ?? "",
		regionOptions: regionOptions(),
		startingLevel: app.draft.startingLevel,
		levelOptions: STARTING_LEVELS.map((level) => ({ value: level, label: t(`spycraft.builder.startingLevels.${level}`) })),
		// The level a game starts at is the GC's (p29).
		levelLocked: !game.user.isGM,
		startingLevelLine: startingLevelSetting() > 1 ? t("spycraft.builder.startingAbove", { level: startingLevelSetting() }) : "",
		archetypes: archetypeCards(app.draft.archetype),
		archetypeLevels: ARCHETYPE_LEVELS
	};
}

/** Step 1: the point buy (Table 1.1, p17), with the Talent's and age's changes beside each score. */
export function attributesContext(app) {
	const system = app.preview.system;
	return {
		pointBuyLine: t("spycraft.agent.pointBuy", system.pointBuy),
		pointsOver: system.pointBuy.remaining < 0,
		attributes: ATTRIBUTES.map((key) => {
			const attribute = system.attributes[key];
			const base = app.draft.system.attributes[key].base;
			return {
				key,
				label: t(`spycraft.attributes.${key}`),
				base,
				min: POINT_BUY_MIN,
				max: POINT_BUY_MAX,
				atMin: base <= POINT_BUY_MIN,
				atMax: base >= POINT_BUY_MAX,
				cost: pointBuyCost(base) ?? "—",
				talent: attribute.talent ? signed(attribute.talent) : "",
				aging: attribute.aging ? signed(attribute.aging) : "",
				score: attribute.permanent,
				mod: signed(attribute.permanentMod)
			};
		})
	};
}

/**
 * Step 2: one Talent and one Specialty (p19–28), every one a row with what
 * it gives, and the held one with the choices its grants leave open.
 */
export async function originContext(app) {
	const kit = internals(app);
	const level = app.preview.system.careerLevel;
	const halves = await Promise.all(ORIGIN_TYPES.map(async (type) => {
		const [item] = draftItems(app, type);
		const source = item?._stats?.compendiumSource ?? "";
		const ties = item ? attributeTiesOn(app.preview, type, item.system.grants) : new Map();
		// A grant that takes another's choice shows it, and asks nothing of its own (Gifted's one skill, p22; F-302).
		const grants = item ? linkGrantChoices(item.system.grants.map((grant) => ({ ...grant }))) : [];
		const held = item && {
			id: item._id,
			name: item.name,
			chosen: true,
			description: await kit.enrich(item._id, item.system.description),
			source: item.system.source,
			grants: grants.map((grant, index) => {
				// A lowest or highest attribute offers only those tied for it, and none when it isn't tied (p19, p22).
				const tied = ties.get(index);
				const open = isOpenGrant(grant) && (!tied || tied.length > 1);
				return {
					index,
					summary: describeGrant(grant, Math.max(1, level), { ties: tied }),
					open,
					// A note that asks the player to name something takes typed words (Clergyman's religion, p23; F-333).
					asks: Boolean(grant.asks),
					choice: grant.choice,
					// A skill another of its kind took isn't offered again (Reliable's class skills, p22; F-330).
					choiceOptions: !open ? [] : grantChoiceOptions(grant.type)
						.filter(({ value }) => (!tied || tied.includes(value)) && !choicesTaken(grants, index).has(value))
				};
			}),
			// Test Subject's NPC qualities to pick, with the GC's approval (p27; M112).
			picks: originPickContext(item.system)
		};
		const filter = kit.originFilter[type];
		const rows = await Promise.all(kit.catalog[type].map(async (entry) => {
			const category = entry.system.category ?? "";
			if (held && (entry.uuid === source || (!source && entry.name === item.name))) return { ...held, uuid: entry.uuid, category };
			return {
				uuid: entry.uuid,
				name: entry.name,
				category,
				hidden: !originShown({ category, chosen: false }, filter),
				description: await kit.enrich(entry.uuid, entry.system.description)
			};
		}));
		// An origin from elsewhere (dropped on the sheet before) stays shown.
		if (held && !rows.some((row) => row.chosen)) rows.unshift({ ...held, category: item.system.category ?? "" });
		return {
			type,
			label: t(`spycraft.agent.${type}`),
			// One chip per type, with how many it holds; none on shows every card. A type with none isn't offered.
			chips: ORIGIN_CATEGORIES[type]
				.map((key) => ({
					key,
					label: t(`spycraft.origin.categories.${key}`),
					count: rows.filter((row) => row.category === key).length,
					active: filter === key
				}))
				.filter((chip) => chip.count),
			rows
		};
	}));
	return { halves };
}

/**
 * Whether the Origin step shows a Talent or Specialty under its half's filter:
 * the one chosen always shows, whatever the filter.
 * @param {{category: string, chosen: boolean}} row
 * @param {string} filter The kind shown (ORIGIN_CATEGORIES), "" for every kind.
 * @returns {boolean}
 */
export function originShown(row, filter) {
	return row.chosen || !filter || row.category === filter;
}

/** Step 3: the base class for Career Level 1 (p28–54), or none at Level 0. */
export async function classContext(app) {
	const kit = internals(app);
	const [chosen] = draftItems(app, "class");
	const source = chosen?._stats?.compendiumSource;
	// A class the GC left out of the campaign isn't offered (p67), unless it's the one chosen already.
	const bans = campaignBans();
	const isChosen = (entry) => Boolean(chosen) && (entry.uuid === source || entry.name === chosen.name);
	const classes = await Promise.all(kit.catalog.class.filter((entry) => tierRules(entry.system.tier).canBeFirst
		&& (!classBanned(bans, entry.name) || isChosen(entry))).map(async (entry) => ({
		...entry,
		line: t("spycraft.builder.classLine", {
			die: entry.system.vitalityDie ?? "—",
			points: entry.system.skillPoints ?? "—",
			proficiencies: entry.system.proficiencies ?? "—"
		}),
		about: await classAbout(app, entry, entry.uuid),
		// The book's picture of the class, when the GC's import saved one; else its icon.
		...(await classImage(entry)),
		chosen: isChosen(entry)
	})));
	return {
		levelZero: app.draft.startingLevel < 1,
		classes,
		withArt: classes.some((cls) => cls.art),
		chosen: chosen && await chosenClassContext(app, chosen._id)
	};
}

/**
 * What a class card's fold tells about the class before it's chosen: its
 * description, class skills, core ability (p28) and an expert class's
 * prerequisites (p66).
 * @param {{system: object}} cls A class item's data, or a catalog entry.
 * @param {string} key What the class is known by, for the fold and its enriched texts.
 */
async function classAbout(app, cls, key) {
	const kit = internals(app);
	const system = cls.system;
	const core = system.coreAbility ? (system.abilities ?? []).find((ability) => abilityKey(ability.name) === abilityKey(system.coreAbility)) : null;
	return {
		key: `class.${key}`,
		description: await kit.enrich(`${key}.about`, system.description),
		classSkills: [...(system.classSkills ?? [])].map((skill) => t(`spycraft.skills.${skill}`)).sort().join(", "),
		coreAbility: system.coreAbility ?? "",
		coreDescription: await kit.enrich(`${key}.aboutCore`, core?.description),
		prerequisites: system.prerequisites ?? ""
	};
}

/**
 * A class as the preview's agent holds it (module/rules/agent.js `classes`).
 * @param {object} app
 * @param {string} id The class item's id.
 * @returns {object|undefined}
 */
const previewClass = (app, id) => app.preview.system.classes?.find((cls) => cls.id === id);

/**
 * Whether the preview's agent holds a class's core ability: only the first base and first expert class give it (p30).
 * @param {object} app
 * @param {string} id The class item's id.
 * @returns {boolean}
 */
const holdsCore = (app, id) => Boolean(previewClass(app, id)?.core);

/**
 * A class table's abilities cell as the builder lists it, capitalized, without a core ability the class doesn't give
 * this agent (p30; M209).
 * @param {object} app
 * @param {Item} item The class.
 * @param {string} cell
 * @returns {string}
 */
function abilityLine(app, item, cell) {
	return abilityTitles(cell, givesAbility(item.system.coreAbility, holdsCore(app, item.id))) || "—";
}

/**
 * The choices a class's abilities ask for at a class level, for the abilities the agent holds from it: a core ability it
 * doesn't give asks for nothing (p30; M209).
 * @param {object} app
 * @param {object} system The class's system data.
 * @param {number} classLevel
 * @param {object|undefined} held The class as the preview's agent holds it (previewClass).
 * @returns {object[]}
 */
const heldClassPicks = (app, system, classLevel, held) => heldPickGroups(classPickInput(system, classLevel, app.preview.system.proficiencies ?? null,
	heldClassSkillsOf(app.preview.system.skills), campaignBans()),
	(held?.abilities ?? []).map((ability) => ability.key));

/**
 * The choices a class's abilities ask for at a class level, as the class sheet shows them, for the abilities the agent
 * holds from it (heldClassPicks).
 * @param {object} app
 * @param {Item} item The class, in the preview.
 * @param {number} classLevel
 * @returns {object[]}
 */
function pickGroupsOf(app, item, classLevel) {
	return localizedPickParts(heldClassPicks(app, item.system, classLevel, previewClass(app, item.id)));
}

/**
 * Level mode's other classes with ability choices still open (M209): the warning holds the level until they're made, and
 * the chosen class's block shows only its own. Each lists all of its class's choices, since a change reads the block's
 * fields back into the class's whole `picks` (inputs.js abilityPick).
 * @param {object} app
 * @param {string} [chosenId] The class this level goes to, whose block shows its choices already.
 * @returns {{id: string, heading: string, pickGroups: object[]}[]}
 */
function otherClassPicks(app, chosenId) {
	return draftItems(app, "class").filter((item) => item._id !== chosenId).flatMap((item) => {
		const held = previewClass(app, item._id);
		const level = held?.level ?? 0;
		if (!(level > 0)) return [];
		const groups = heldClassPicks(app, item.system, level, held);
		if (!openAbilityPicks(groups).open) return [];
		return [{ id: item._id, heading: t("spycraft.builder.classPicks", { name: item.name }), pickGroups: localizedPickParts(groups) }];
	});
}

/**
 * The chosen class at a class level: that row of its table, class skills and
 * core ability.
 * @param {string} id
 * @param {number} [classLevel=1]
 */
async function chosenClassContext(app, id, classLevel = 1) {
	const kit = internals(app);
	const item = app.preview.items.get(id);
	if (!item) return null;
	const system = item.system;
	const row = system.rows[classLevel - 1] ?? {};
	const core = system.ability(system.coreAbility);
	return {
		rowCaption: t("spycraft.builder.classLevelRow", { level: classLevel }),
		id,
		name: item.name,
		...(await classImage(item)),
		tier: t(`spycraft.tiers.${system.tier}`),
		vitality: t("spycraft.builder.classVitality", { die: system.vitalityDie }),
		skillPoints: t("spycraft.builder.classSkillPoints", { points: system.skillPoints }),
		proficiencies: t("spycraft.builder.classProficiencies", { count: system.proficiencies }),
		row: [
			[t("spycraft.agent.bab"), signed(row.bab ?? 0)],
			...Object.keys(SAVES).map((save) => [t(`spycraft.saves.${save}`), signed(row[save] ?? 0)]),
			[t("spycraft.agent.defense"), signed(row.defense ?? 0)],
			[t("spycraft.agent.initiative"), signed(row.initiative ?? 0)],
			[t("spycraft.agent.wealth"), row.wealth ?? 0],
			[t("spycraft.builder.gearPicks"), row.gear || "—"]
		].map(([label, value]) => ({ label, value })),
		abilities: abilityLine(app, item, row.abilities),
		classSkills: [...system.classSkills].map((key) => t(`spycraft.skills.${key}`)).sort().join(", "),
		coreAbility: system.coreAbility,
		// Only a class that gives this agent its core ability shows it (p30).
		core: Boolean(system.coreAbility) && holdsCore(app, id),
		// What its abilities ask to choose at this class level (M209).
		pickGroups: pickGroupsOf(app, item, classLevel),
		coreDescription: await kit.enrich(`${id}.core`, core?.description)
	};
}

/**
 * Level mode's class: the classes the level may go to (p29, p66–67), the
 * one chosen at its new class level, and its vitality die, rolled at every
 * level but the first (p61, p66).
 */
export async function levelClassContext(app) {
	const kit = internals(app);
	const advancement = app.draft.system.advancement;
	const index = advancement.length - 1;
	const level = index + 1;
	const entry = advancement[index];
	const held = draftItems(app, "class");
	const heldSources = new Set(held.flatMap((item) => [item._stats?.compendiumSource, item.name]).filter(Boolean));
	const before = advancement.slice(0, -1);
	const card = async (cls, action) => {
		const { allowed, unmet } = kit.classEntry(cls);
		const classLevel = before.filter((other) => cls._id && other.class === cls._id).length + 1;
		return {
			...action,
			name: cls.name,
			...(await classImage(cls)),
			tier: t(`spycraft.tiers.${cls.system.tier}`),
			line: t("spycraft.builder.levelClassLine", {
				level: classLevel,
				die: cls.system.vitalityDie ?? "—",
				points: cls.system.skillPoints ?? "—"
			}),
			allowed,
			unmet: unmet.join("; "),
			about: await classAbout(app, cls, cls._id ?? cls.uuid),
			chosen: Boolean(cls._id) && entry.class === cls._id
		};
	};
	// The classes the agent has, then those it may enter at this Career Level: a base class, an expert
	// class from Level 5 (p67). One the agent has isn't offered again.
	const heldCards = await Promise.all(held.map((item) => card(item, { classId: item._id })));
	// One the GC left out of the campaign isn't offered either (p67); a class held already keeps its card.
	const bans = campaignBans();
	const newCards = await Promise.all(kit.catalog.class
		.filter((entry) => !heldSources.has(entry.uuid) && !heldSources.has(entry.name) && !classBanned(bans, entry.name))
		.filter((entry) => level >= tierRules(entry.system.tier).minCareerLevel && (level > 1 || tierRules(entry.system.tier).canBeFirst))
		.map((entry) => card(entry, { uuid: entry.uuid })));
	const row = app.preview.system.levels[index];
	const chosen = row && !row.missing ? await chosenClassContext(app, row.classId, row.classLevel) : null;
	const fragile = activeCampaign().fragile;
	return {
		level,
		heldCards,
		newCards,
		otherPicks: otherClassPicks(app, row?.classId),
		withArt: [...heldCards, ...newCards].some((cls) => cls.art),
		chosen: chosen && {
			...chosen,
			// A class's core ability comes only with the agent's first base and first expert class (p28).
			core: row.classLevel === 1 && holdsCore(app, row.classId),
			vitality: {
				index,
				first: row.first,
				fixed: !row.first && fragile,
				die: row.die,
				roll: entry.vitality || "",
				// A player rolls the die once; the GC may roll again or type the number (p61; F-014).
				canRoll: game.user.isGM || !entry.vitality,
				canType: game.user.isGM,
				gained: row.vitality ?? "—"
			}
		}
	};
}

/** Level mode's attribute point (Table 1.3, p29): +1 to any attribute. */
export function levelAttributesContext(app) {
	const system = app.preview.system;
	const index = app.draft.system.advancement.length - 1;
	const raised = app.draft.system.advancement[index].attribute;
	return {
		index,
		raised,
		attributeOptions: ATTRIBUTES.map((key) => ({ value: key, label: t(`spycraft.attributes.${key}`) })),
		attributes: ATTRIBUTES.map((key) => {
			const score = system.attributes[key].permanent;
			return {
				label: t(`spycraft.attributes.${key}`),
				score,
				mod: signed(system.attributes[key].permanentMod),
				raised: key === raised
			};
		})
	};
}

/**
 * The numbers the review sets side by side, before and after the level.
 * @param {object} system An agent's derived values.
 * @returns {{label: string, value: string}[]}
 */
export function reviewRows(system) {
	const row = (label, value) => ({ label: t(label), value: String(value) });
	return [
		row("spycraft.agent.careerLevel", system.careerLevel),
		row("spycraft.agent.vitality", system.vitality.max),
		row("spycraft.agent.wounds", system.wounds.max),
		row("spycraft.agent.defense", system.defense.total),
		row("spycraft.agent.initiative", signed(system.initiative.total)),
		...Object.keys(SAVES).map((save) => row(`spycraft.saves.${save}`, signed(system.saves[save].total))),
		row("spycraft.agent.bab", signed(system.bab)),
		row("spycraft.agent.knowledge", signed(system.knowledge)),
		row("spycraft.agent.request", signed(system.request)),
		row("spycraft.agent.gearCheck", signed(system.gearCheck)),
		row("spycraft.agent.actionDice", `${system.actionDice.count}d${system.actionDice.die}`),
		row("spycraft.agent.maxRanksShort", system.maxRanks),
		row("spycraft.agent.wealth", system.wealth.total),
		row("spycraft.builder.gearPicks", system.gearPicks || "—"),
		row("spycraft.builder.subplotsAllowed", system.allowances.subplots)
	];
}

/** Level mode's review: the agent before and after the level, and the class abilities it brings. */
export function reviewContext(app) {
	const kit = internals(app);
	const system = app.preview.system;
	const after = reviewRows(system);
	const row = system.levels.at(-1);
	const item = row && !row.missing ? app.preview.items.get(row.classId) : null;
	return {
		rows: after.map((entry, index) => {
			const before = kit.before.rows[index]?.value ?? "—";
			return { ...entry, before, changed: before !== entry.value };
		}),
		abilities: item ? abilityLine(app, item, item.system.rows[row.classLevel - 1]?.abilities) : "—",
		className: item ? `${item.name} ${row.classLevel}` : "—",
		// Past Career Level 20 there's no next level: the review says so (F-013).
		nextXp: system.nextLevel.xp == null ? null : system.nextLevel.xp.toLocaleString(game.i18n.lang)
	};
}
