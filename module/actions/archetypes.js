import { ATTRIBUTES, FOCUS_OPTIONS, PROFICIENCIES } from "../config.js";
import { ARCHETYPES, archetypeByKey } from "../archetypes/index.js";
import { t } from "../i18n.js";
import {
	abilityPicks,
	archetypeClassAt,
	archetypeRaiseAt,
	bestGear,
	nextWanted,
	pickFeat,
	planMissionKit,
	planPossessions,
	planRanks,
	splitWealth
} from "../rules/archetypes.js";
import { namedFeatOption } from "../rules/agent.js";
import { contactsAdded, contactsOwed, ruleContactCount } from "../rules/contacts.js";
import { ruleContactItem } from "./lent-feats.js";
import { mergedContact, originFeatTree } from "../rules/creation.js";
import { PERSONAL_SOURCES, possessionFit } from "../rules/gear.js";
import { gearKindOf } from "../rules/gear-kinds.js";
import { takeSingly } from "../rules/requested-gear.js";
import { toolLimit } from "../rules/organizations.js";
import { SYSTEM_ID } from "../system-id.js";
import { pickCatalog } from "../apps/pack-entries.js";

/**
 * Filling a builder draft from an archetype (module/rules/archetypes.js):
 * Chapter 1's steps at creation, and each Career Level after in level mode,
 * the way module/apps/AgentBuilder.js lets a player make them. What can't be
 * made as planned (a feat whose prerequisites aren't met, a class the agent
 * can't enter yet) is made another way the rules allow, and noted.
 */

/** The actor flag naming the archetype an agent was built from, so later levels and mission picks follow it. */
export const ARCHETYPE_FLAG = "archetype";

/** Items the archetype makes again: the choices of Chapter 1, and personal gear. */
const BUILT_TYPES = Object.freeze(["class", "talent", "specialty", "feat", "contact", "subplot"]);

/** At most this many feats are taken in one go, so a rule that never fills an allowance can't loop. */
const MAX_FEATS = 30;

/**
 * @param {Actor} actor
 * @returns {object|undefined} The archetype an agent was built from.
 */
export const archetypeOf = (actor) => archetypeByKey(actor?.getFlag(SYSTEM_ID, ARCHETYPE_FLAG) ?? "");

/**
 * @param {object} archetype
 * @param {string} path  Under the archetype's en.json entry, such as "interests.golf".
 * @returns {string}
 */
const archetypeText = (archetype, path) => t(`spycraft.archetypes.${archetype.key}.${path}`);

/**
 * What the builder's Concept step shows of each archetype.
 * @param {string} [chosen] The key of the one the draft follows.
 * @returns {object[]}
 */
export function archetypeCards(chosen = "") {
	return ARCHETYPES.map((archetype) => {
		const path = [...new Set(archetype.classes)];
		return {
			key: archetype.key,
			icon: archetype.icon,
			name: t(`spycraft.archetypes.${archetype.key}.name`),
			inspiredBy: t(`spycraft.archetypes.${archetype.key}.inspiredBy`),
			summary: t(`spycraft.archetypes.${archetype.key}.summary`),
			path: path.join(" → "),
			origin: `${archetype.talent} ${archetype.specialty}`,
			chosen: archetype.key === chosen
		};
	});
}

/**
 * @typedef {object} FillContext  What the builder lends the fill.
 * @property {object} draft                      The draft, changed in place.
 * @property {() => object} derive               The draft's derived values, worked out again.
 * @property {(uuid: string) => Promise<object|null>} sourceItem  A compendium or world item's data for the draft.
 * @property {Record<string, object[]>} catalog  The builder's classes, Talents, Specialties and feats.
 * @property {() => Promise<object[]>} gear      What a pick buys, by name, as the gear step offers it (pickCatalog's entries).
 * @property {(cls: object) => {allowed: boolean, unmet: string[]}} canTake  Whether a class may take the level.
 * @property {(item: object) => Promise<number>} rollVitality  Roll a class's vitality die into the chat log.
 * @property {{levels: {attributes: number[]}, fragile: boolean}} campaign
 * @property {() => string} newId
 */

/**
 * @param {Record<string, object[]>} catalog
 * @param {string} type
 * @param {string} name
 * @returns {object|undefined} The entry of that name, the compendium's before the world's.
 */
const named = (catalog, type, name) => catalog[type]?.find((entry) => entry.name.toLowerCase() === String(name).toLowerCase());

/** A note for the builder to show: a localization key and its data. */
const note = (key, data = {}) => ({ key: `spycraft.archetypes.notes.${key}`, data });

/**
 * Build Level 1 (or 0) from an archetype (p13–63), over whatever the draft
 * held: its Chapter 1 choices and personal gear are replaced, and its name and
 * description stay.
 * @param {object} archetype
 * @param {FillContext} context
 * @returns {Promise<{key: string, data: object}[]>} What couldn't be made as planned.
 */
export async function fillCreation(archetype, context) {
	const { draft, catalog } = context;
	const notes = [];
	draft.archetype = archetype.key;
	draft.items = draft.items.filter((item) => !BUILT_TYPES.includes(item.type) && !PERSONAL_SOURCES.includes(item.system?.pick?.source));
	const system = draft.system;
	for (const key of ATTRIBUTES) system.attributes[key].base = archetype.attributes[key];
	system.advancement = [];
	for (const skill of Object.values(system.skills)) {
		skill.bought = [];
		if (Array.isArray(skill.focuses)) skill.focuses = [];
		if (Array.isArray(skill.fortes)) skill.fortes = [];
	}
	Object.assign(system, { proficiencies: [], proficiencyFortes: [], interests: [] });
	Object.assign(system.wealth, { lifestyle: 1, possessions: 1, spendingCash: 1 });
	Object.assign(system.gear, { commonItems: [], primaryWeapon: "", secondaryWeapon: "" });

	// The origin (p19–28).
	for (const type of ["talent", "specialty"]) {
		const entry = named(catalog, type, archetype[type]);
		const data = entry && await context.sourceItem(entry.uuid);
		if (!data) {
			notes.push(note("missing", { name: archetype[type] }));
			continue;
		}
		draft.items.push(data);
	}

	// Career Level 1, in a base class (p28), unless the game starts at Level 0.
	if (draft.startingLevel >= 1) {
		const entry = named(catalog, "class", archetypeClassAt(archetype, 1));
		const data = entry && await context.sourceItem(entry.uuid);
		if (data) {
			data.system.picks = abilityPicks({ abilities: data.system.abilities ?? [], rows: data.system.table ?? [], classLevel: 1, picks: [], wanted: archetype.abilityPicks });
			draft.items.push(data);
			system.advancement = [{ class: data._id, vitality: 0, attribute: "" }];
		} else notes.push(note("missing", { name: archetypeClassAt(archetype, 1) }));
	}

	await fillLevelChoices(archetype, context, notes, { creation: true });

	// Subplots (p55), as many as may be open.
	const allowed = context.derive().allowances.subplots ?? 0;
	for (const subplot of (archetype.subplots ?? []).slice(0, allowed)) {
		draft.items.push({ _id: context.newId(), type: "subplot", name: archetypeText(archetype, `subplots.${subplot.key}.name`),
			system: { kind: subplot.kind, details: archetypeText(archetype, `subplots.${subplot.key}.details`) } });
	}

	// Personal Common Items, as many as the Wisdom score (p219).
	const { commonItems } = context.derive().loadout;
	system.gear.commonItems = nextWanted(archetype.commonItems ?? [], system.gear.commonItems, commonItems.allowed.creation - commonItems.taken.creation)
		.concat(system.gear.commonItems);
	return notes;
}

/**
 * Gain the Career Level level mode has added (p15, p29) as the archetype
 * plans it: its class, vitality die, attribute point, ranks, choices, Wealth
 * and Possessions.
 * @param {object} archetype
 * @param {FillContext} context
 * @returns {Promise<{key: string, data: object}[]>}
 */
export async function fillLevel(archetype, context) {
	const { draft, catalog } = context;
	const notes = [];
	const advancement = draft.system.advancement;
	const level = advancement.length;
	const entry = advancement.at(-1);
	const planned = archetypeClassAt(archetype, level);

	// The class (p29, p66–67): the one planned when the agent may take it, else the level's own.
	let cls = draft.items.find((item) => item.type === "class" && item.name.toLowerCase() === String(planned).toLowerCase());
	if (cls && !context.canTake(cls).allowed) cls = null;
	else if (!cls && planned) {
		const option = named(catalog, "class", planned);
		if (option && context.canTake(option).allowed) {
			cls = await context.sourceItem(option.uuid);
			if (cls) draft.items.push(cls);
		}
	}
	if (!cls) {
		cls = draft.items.find((item) => item._id === entry.class && item.type === "class")
			?? draft.items.find((item) => item.type === "class" && context.canTake(item).allowed);
		if (planned) notes.push(note("classInstead", { planned, name: cls?.name ?? "—" }));
	}
	if (!cls) return [...notes, note("noClass")];
	Object.assign(entry, { class: cls._id, vitality: 0, attribute: archetypeRaiseAt(archetype, level, context.campaign.levels.attributes) });
	const classLevel = advancement.filter((other) => other.class === cls._id).length;
	cls.system.picks = abilityPicks({ abilities: cls.system.abilities ?? [], rows: cls.system.table ?? [], classLevel, picks: cls.system.picks ?? [],
		wanted: archetype.abilityPicks });
	// Each Career Level after the first rolls its vitality die (p61); fragile fixes it instead (p409).
	if (level > 1 && !context.campaign.fragile) entry.vitality = await context.rollVitality(cls);

	await fillLevelChoices(archetype, context, notes, { creation: false });
	return notes;
}

/**
 * What every level asks for (p15): ranks at the level's class prices, the
 * focuses and fortes they bring, proficiencies, contacts, Interests and feats,
 * then the Wealth the level brings with the Possessions and vehicle it buys.
 * @param {object} archetype
 * @param {FillContext} context
 * @param {object[]} notes Added to.
 * @param {{creation: boolean}} options
 */
async function fillLevelChoices(archetype, context, notes, { creation }) {
	const { draft } = context;
	const system = draft.system;
	const levelIndex = Math.max(0, system.advancement.length - 1);

	// Ranks (p30, p66).
	let agent = context.derive();
	const row = agent.levels?.[levelIndex];
	if (row && !row.missing && system.advancement.length) {
		const skills = Object.fromEntries(archetype.skills.map((key) => {
			const held = (system.skills[key].bought ?? []).reduce((sum, ranks) => sum + (ranks ?? 0), 0);
			return [key, { held, max: agent.skills[key].maxRanks, classSkill: row.classSkills.includes(key) }];
		}));
		const bought = planRanks({ priorities: archetype.skills, budget: row.skillRemaining, skills });
		for (const [key, ranks] of Object.entries(bought)) {
			const skill = system.skills[key];
			skill.bought = Array.from({ length: Math.max(skill.bought.length, levelIndex + 1) }, (_, index) => skill.bought[index] ?? 0);
			skill.bought[levelIndex] += ranks;
		}
	}

	fillFocuses(archetype, context);

	// Weapon proficiencies (p30), Interests (p55) and contacts (p20, p146).
	agent = context.derive();
	const { proficiencies, interests } = agent.allowances;
	// Those the origin names are held already, so the allowance goes on the next ones wanted (p20; M112).
	system.proficiencies.push(...nextWanted([...(archetype.proficiencies ?? []), ...PROFICIENCIES],
		[...system.proficiencies, ...(agent.proficiencyGrants?.held ?? [])], proficiencies.allowed - proficiencies.taken));
	const wantedInterests = (archetype.interests ?? []).map((key) => archetypeText(archetype, `interests.${key}`));
	system.interests.push(...nextWanted(wantedInterests, system.interests, interests.allowed - interests.taken));
	const wantedContacts = (archetype.contacts ?? []).map((key) => archetypeText(archetype, `contacts.${key}`));
	const people = draft.items.filter((item) => item.type === "contact").map((item) => item.name);
	const contactName = () => {
		const [name] = nextWanted(wantedContacts, people, 1);
		const chosen = name ?? t("spycraft.agent.contactNumber", { number: people.length + 1 });
		people.push(chosen);
		return chosen;
	};
	for (let open = agent.originContacts.granted - agent.originContacts.held; open > 0; open--) {
		draft.items.push({ _id: context.newId(), type: "contact", name: contactName(), system: mergedContact({ origin: 1 }) });
	}
	for (let open = agent.contactAllowance.allowed - agent.contactAllowance.spent; open > 0; open--) {
		draft.items.push({ _id: context.newId(), type: "contact", name: contactName(), system: mergedContact({ networking: 1 }) });
	}

	// Feats (p172): the Specialty's first (p22–28), then the wishlist.
	const emptyTrees = new Set();
	for (let count = 0; count < MAX_FEATS; count++) {
		agent = context.derive();
		const feats = agent.allowances.feats;
		if (feats.taken >= feats.allowed) break;
		const owned = draft.items.filter((item) => item.type === "feat");
		const ownedNames = owned.map((item) => item.name);
		const facts = agent.prerequisiteFacts;
		// The wishlist's next feat the agent qualifies for, or another when none is; that's noted.
		const pick = (tree, slot = null) => {
			const picked = pickFeat({
				wishlist: archetype.feats, catalog: context.catalog.feat, facts, owned: ownedNames, tree, boosts: agent.prerequisiteBoosts,
				trees: slot?.trees ?? [], careerLevelBoost: slot?.careerLevel ?? 0
			});
			if (picked.fallback && picked.feat) notes.push(note("featInstead", { name: picked.feat.name }));
			return picked.feat;
		};
		let choice = null;
		let tree = "";
		// The Specialty's "any … feat" and every feat the origin or a class ability names (p23, p31).
		for (const text of new Set([...(agent.origin.feats ?? []), ...(feats.named ?? [])])) {
			const textTree = originFeatTree(text);
			if (textTree) {
				if (emptyTrees.has(textTree) || owned.some((item) => item.system.choiceTree === textTree)) continue;
				choice = pick(textTree);
				// With nothing in the tree to take, the choice stays open, and the feat taken instead isn't counted as it.
				if (choice) tree = textTree;
				else {
					emptyTrees.add(textTree);
					notes.push(note("treeOpen", { feat: text }));
				}
				break;
			}
			if (ownedNames.some((name) => name.toLowerCase() === text.toLowerCase())) continue;
			choice = named(context.catalog, "feat", text) ?? null;
			if (choice) break;
		}
		// Past the free choices, a class bonus feat takes a feat of its trees (the Hacker's Gear or Advanced Skill, p38).
		const bonus = feats.bonus ?? [];
		const freeTaken = feats.taken - bonus.reduce((sum, slot) => sum + slot.taken, 0);
		const slot = freeTaken >= (feats.free ?? feats.allowed) ? bonus.find((entry) => entry.taken < entry.count) : null;
		choice ??= pick("", slot);
		const data = choice && await context.sourceItem(choice.uuid);
		if (!data) {
			notes.push(note("featsOpen"));
			break;
		}
		if (tree) data.system.choiceTree = tree;
		// A feat a class ability names for an option takes it, as the builder's own add does (CSI's Examiner, p72).
		const option = namedFeatOption(feats.options, data);
		if (option) Object.assign(data.system, { choice: option, waived: true });
		draft.items.push(data);
	}

	// A feat may bring focuses of its own (Polyglot's, say).
	fillFocuses(archetype, context);

	// A Contacts feat's contact (p203–207), added as the feat's own button adds it, so the agent doesn't start with
	// the sheet asking for it (F-009).
	agent = context.derive();
	const held = () => draft.items.filter((item) => item.type === "contact").map((item) => ({ grantedBy: item.flags?.[SYSTEM_ID]?.grantedBy }));
	for (const rule of contactsOwed(agent.rules ?? [], held())) {
		for (let open = ruleContactCount(rule) - contactsAdded(rule, held()); open > 0; open--) {
			draft.items.push({ _id: context.newId(), ...ruleContactItem(rule) });
		}
	}

	// Wealth (p217, p224), then what it buys.
	agent = context.derive();
	if (agent.wealth.unspent > 0) Object.assign(system.wealth, splitWealth({ current: system.wealth, unspent: agent.wealth.unspent, weights: archetype.wealth }));
	await fillPersonalGear(archetype, context, { creation });
}

/**
 * Focuses (p100): each focus skill's own, then Intelligence's free ones in
 * any of them, from the archetype's lists and then the skill's usual focuses;
 * then the fortes the origin gives, in the skill's first focus (p20).
 * @param {object} archetype
 * @param {FillContext} context
 */
function fillFocuses(archetype, context) {
	const system = context.draft.system;
	const focusOrder = Object.keys(FOCUS_OPTIONS);
	const wanted = (key) => [...(archetype.focuses?.[key] ?? []), ...FOCUS_OPTIONS[key]];
	// Deriving the agent is costly, so it's only done again when focuses were added.
	let agent = context.derive();
	let added = 0;
	for (const key of focusOrder) {
		const skill = agent.skills[key];
		const add = nextWanted(wanted(key), system.skills[key].focuses, (skill.focusesEarned ?? 0) - (skill.focusesUsed ?? 0));
		system.skills[key].focuses.push(...add);
		added += add.length;
	}
	if (added) agent = context.derive();
	const open = agent.focusPool?.remaining ?? 0;
	let pool = open;
	for (let round = 0; pool > 0 && round < 10; round++) {
		for (const key of focusOrder) {
			if (pool <= 0) break;
			const [focus] = nextWanted(wanted(key), system.skills[key].focuses, 1);
			if (!focus) continue;
			system.skills[key].focuses.push(focus);
			pool--;
		}
	}
	if (pool < open) agent = context.derive();
	for (const key of focusOrder) {
		const [focus] = system.skills[key].focuses;
		for (let open = agent.skills[key].fortesOpen ?? 0; open > 0 && focus; open--) system.skills[key].fortes.push({ focus, detail: "" });
	}
}

/**
 * Possessions are what the agent owns, not what they carry: whatever of the
 * ones just added would load them past a light load stays at home, heaviest
 * first (p219–220). Weapons and armor go along, since the agent means to use them.
 * @param {object[]} added The Possessions just added to the draft.
 * @param {FillContext} context
 */
function leaveAtHome(added, context) {
	const { carrying } = context.derive().loadout;
	let over = carrying.weight - carrying.capacity.light;
	if (over <= 0) return;
	const weightOf = (data) => (Number(data.system.weight) || 0) * (Number(data.system.quantity) || 1);
	const spare = added.filter((data) => !["weapon", "armor"].includes(data.type) && data.system.carried !== false && weightOf(data) > 0)
		.sort((a, b) => weightOf(b) - weightOf(a));
	for (const data of spare) {
		if (over <= 0) break;
		data.system.carried = false;
		over -= weightOf(data);
	}
}

/**
 * Possessions (Table 4.2, p219) and the Lifestyle's personal vehicle (Table
 * 4.1, p218) from the archetype's wishlists, at the best Caliber that fits;
 * the first two weapons fill the Primary and Secondary Weapon boxes.
 * @param {object} archetype
 * @param {FillContext} context
 * @param {{creation: boolean}} options
 */
async function fillPersonalGear(archetype, context, { creation }) {
	const { draft } = context;
	const agent = context.derive();
	const catalog = await context.gear();
	const personal = draft.items.filter((item) => PERSONAL_SOURCES.includes(item.system?.pick?.source));
	const held = personal.filter((item) => item.system.pick.source === "possession");
	const chosen = planPossessions({
		// A feat's Possession of one kind takes only a bug, injector or cover identity (p210–211).
		slots: agent.loadout.possessions.slots,
		held: held.map((item) => possessionFit(item.system)),
		wishlist: (archetype.possessions ?? []).filter((name) => !catalog.some((entry) => entry.vehicle && entry.name === name)),
		owned: personal.map((item) => item.name),
		catalog: catalog.filter((entry) => !entry.vehicle && entry.type !== "mechanism")
	});
	const added = [];
	const keep = (data, source) => {
		if (!data) return;
		data.system.pick = { ...data.system.pick, source };
		draft.items.push(data);
		added.push(data);
	};
	// Fetched together, kept in the order chosen. One that fills a feat's slot given singly comes as that many: Bug
	// Basics' 1 bug, as planPossessions counted it (p210; F-276).
	const slots = agent.loadout.possessions.slots.map((slot) => ({ ...slot }));
	for (const data of await Promise.all(chosen.map((entry) => context.sourceItem(entry.uuid)))) {
		if (data) takeSingly(data, slots, gearKindOf(data.system.gearKind ?? "", data.name).itemKind);
		keep(data, "possession");
	}
	if (chosen.length) leaveAtHome(added, context);

	const { vehicles } = agent.loadout;
	const vehicleCatalog = catalog.filter((entry) => entry.vehicle);
	const taken = new Set();
	// One personal vehicle: Lifestyle 5's and 10's extra ones are taken in place of other options, and are lost again
	// at the next Lifestyle (Table 4.1), so that choice is left to the player.
	for (let open = Math.min(1, vehicles?.allowed ?? 0) - (vehicles?.held ?? 0); open > 0; open--) {
		const owned = draft.items.filter((item) => item.type === "vehicle").map((item) => item.name);
		const entry = (archetype.vehicles ?? []).filter((name) => !owned.includes(name))
			.map((name) => bestGear(name, vehicleCatalog, vehicles.caliber, taken)).find(Boolean);
		if (!entry) break;
		taken.add(entry);
		keep(await context.sourceItem(entry.uuid), "lifestyle");
	}

	// The weapons kept, in the record sheet's boxes (p501), when the player hasn't chosen.
	if (creation) {
		const weapons = draft.items.filter((item) => item.type === "weapon" && PERSONAL_SOURCES.includes(item.system?.pick?.source));
		draft.system.gear.primaryWeapon ||= weapons[0]?._id ?? "";
		draft.system.gear.secondaryWeapon ||= weapons[1]?._id ?? "";
	}
}

/**
 * The mission kit button's action, for a window showing an agent (the agent sheet, the picks window).
 * @this {{actor: Actor}}
 * @returns {Promise<Item[]>}
 */
export function missionKitAction() {
	return applyMissionKit(this.actor);
}

/**
 * Take the archetype's mission gear with the picks the agent has left (p220–221):
 * each wanted item at the best Caliber the mission and its Tools allow, a
 * class pick from its own category, or a Charisma pick from the categories
 * it may draw on. What's already held isn't taken again.
 * @param {Actor} actor
 * @returns {Promise<Item[]>} The gear taken.
 */
export async function applyMissionKit(actor) {
	const archetype = archetypeOf(actor);
	if (!archetype) return [];
	const system = actor.system;
	const { loadout } = system;
	const { categories, charisma } = loadout.picks;
	const open = Object.fromEntries(categories.map((entry) => [entry.key, Math.max(0, entry.class - entry.spent)]));
	const catalog = (await pickCatalog()).filter((entry) => entry.type !== "mechanism");
	const plan = planMissionKit({
		open,
		charisma: { count: Math.max(0, charisma.bonus - charisma.used), categories: charisma.categories },
		limit: (category) => Math.min(loadout.missionCaliber, toolLimit(system.toolLimits, category)),
		wishlist: archetype.missionKit ?? [],
		// Possessions and the Lifestyle vehicle count too: a kit or gun the agent owns isn't picked again at a lower grade.
		// One left at home doesn't: it won't be on the mission.
		owned: actor.items.filter((item) => item.system.pick?.source !== "possession" || item.system.carried !== false).map((item) => item.name),
		catalog,
		// The picks left in all, which a gear restriction lowers below the categories' own (p439; F-056).
		total: Math.max(0, loadout.picks.total.allowed - loadout.picks.total.spent)
	});
	const documents = await Promise.all(plan.map(({ entry }) => fromUuid(entry.uuid)));
	const items = [];
	for (const [index, { entry, category }] of plan.entries()) {
		const document = documents[index];
		if (!document) continue;
		const data = game.items.fromCompendium(document);
		data.system.pick = { ...data.system.pick, source: "mission", category: entry.type === "kit" ? category : "" };
		items.push(data);
	}
	if (!items.length) {
		ui.notifications.info(t("spycraft.archetypes.kitNone"));
		return [];
	}
	const created = await actor.createEmbeddedDocuments("Item", items);
	ui.notifications.info(t("spycraft.archetypes.kitTaken", { count: created.length, names: created.map((item) => item.name).join(", ") }));
	return created;
}
