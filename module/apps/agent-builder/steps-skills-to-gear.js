import { AGENT_LOOKS, FEAT_TREES, FOCUS_KINDS, FOCUS_OPTIONS, ORIGIN_TYPES, PROFICIENCIES, SKILLS } from "../../config.js";
import { featChoiceContext } from "../../sheets/feat-pick-options.js";
import { formatList, signed, t } from "../../i18n.js";
import { focusKindOrder } from "../../rules/focus-kinds.js";
import { HEIGHT_WEIGHT, RANDOM_AGE, ageCategory, ageYears, contactMerges, openOriginTrees, originFeatChoices, originFeatTree } from "../../rules/creation.js";
import { PERSONAL_SOURCES, possessionFit, possessionRoom } from "../../rules/gear.js";
import { anotherButton, heldByKey, heldFor, heldKey, pickButton } from "../../rules/gear-picker.js";
import { SIZE_ORDER } from "../../rules/gear-codes.js";
import { choicesTaken, grantsToChoose } from "../../rules/grants.js";
import { standingKey } from "../../rules/mission.js";
import { activeCampaign } from "../../actions/campaign.js";
import { campaignBans } from "../../actions/campaign-bans.js";
import { featFitsChoice } from "../../rules/campaign-qualities.js";
import { boostedFacts, prerequisitesWithBoost } from "../../rules/feat-picks.js";
import { SUBPLOT_KINDS, discreditedDrop } from "../../rules/subplots.js";
import { WEALTH_STATS, caliberNumeral } from "../../rules/wealth.js";
import { featStatus, featTreeLabel } from "../../sheets/feat-labels.js";
import { describeGrant, grantChoiceOptions } from "../../sheets/grant-labels.js";
import { featShown, featSortHeadings, sortFeats } from "./feat-sort.js";
import { internals } from "./internals.js";
import { draftItems } from "./shared.js";
import { firstClassArt } from "./class-art.js";
import { featTreeContext, shownFeatTree, shownStyle, styleOptions } from "../feat-tree-view.js";
import { barredCheck, featRow } from "../feat-catalog.js";
import { SETTINGS, safeSetting } from "../../settings.js";

/**
 * What the character builder's (module/apps/AgentBuilder.js) steps from the
 * skills to the gear need. Each function takes the builder window.
 */

/**
 * @param {string} key An attribute.
 * @param {number} value
 * @returns {string} e.g. "Str −1".
 */
const modifierLabel = (key, value) => `${t(`spycraft.attributesAbbr.${key}`)} ${signed(value)}`;

/** Step 4: ranks, focuses and fortes, weapon proficiencies and contacts (p14, p20, p30, p99–100). */
export function skillsContext(app) {
	const system = app.preview.system;
	const draft = app.draft.system;
	const hasLevel = system.careerLevel >= 1;
	const levelIndex = rankLevelIndex(app);
	const levelRow = system.levels[levelIndex];
	const contacts = draftItems(app, "contact").map((item) => ({
		id: item._id,
		name: item.name,
		...contactMerges(item.system),
		grade: t(`spycraft.agent.contactGrades.${app.preview.items.get(item._id)?.system.grade ?? "acquaintance"}`)
	}));
	// Level mode: the origin's choices the new level brings, such as Reliable's next class skill, which prices this
	// level's ranks (p22), and any left from before.
	const originPicks = app.mode === "level" ? app.draft.items.filter((item) => ORIGIN_TYPES.includes(item.type)).flatMap((item) =>
		grantsToChoose(item.system.grants ?? [], system.careerLevel).map((index) => {
			const grant = item.system.grants[index];
			return {
				itemId: item._id, index, choice: grant.choice,
				summary: `${item.name}: ${describeGrant(grant, system.careerLevel)}`,
				// A skill an earlier choice of the kind took isn't offered again (Contract Professional, p24; F-330).
				choiceOptions: grantChoiceOptions(grant.type).filter(({ value }) => !choicesTaken(item.system.grants, index).has(value))
			};
		})) : [];
	return {
		hasLevel,
		levelIndex,
		originPicks,
		skillPointsLine: app.mode === "level" && levelRow
			? t("spycraft.builder.levelSkillPointsLine", { level: levelRow.careerLevel, spent: levelRow.skillSpent, budget: levelRow.skillPoints })
			: t("spycraft.agent.skillPoints", system.skillPoints),
		skillPointsOver: (app.mode === "level" ? levelRow?.skillRemaining : system.skillPoints.remaining) < 0,
		// Points no level owns (Training, p203; F-195): what's left of them, a rank a point.
		bonusPointsLine: bonusPointsLine(system.skillPoints.bonus),
		maxRanks: system.maxRanks,
		skills: Object.entries(SKILLS).map(([key, config]) => {
			const skill = system.skills[key];
			const { bought, max } = skillRanks(app, key);
			return {
				key,
				label: t(`spycraft.skills.${key}`),
				focus: config.focus,
				classSkill: skill.classSkill,
				cost: skill.cost,
				bought,
				ranks: skill.ranks,
				max,
				atMin: !hasLevel || bought <= 0,
				atMax: !hasLevel || bought >= max,
				bonus: skill.bonuses.map(({ total }) => signed(total)).join("/"),
				overMax: skill.overMax
			};
		}),
		// The free fortes a feat gives beside the free focuses (Depth of Study, p202; F-189).
		focusPoolLine: [t("spycraft.agent.focusPool", system.focusPool), system.fortePool?.total ? t("spycraft.agent.fortePool", system.fortePool) : ""]
			.filter(Boolean).join(" · "),
		focusGroups: Object.entries(FOCUS_OPTIONS).map(([key, options]) => {
			const skill = system.skills[key];
			const known = new Set(draft.skills[key].focuses);
			const fortes = draft.skills[key].fortes.map((forte, index) => ({ ...forte, index }));
			return {
				key,
				label: t(`spycraft.skills.${key}`),
				count: t("spycraft.builder.focusCount", { used: skill.focusesUsed, earned: skill.focusesEarned }),
				fortesLine: fortesLine(skill),
				typed: options.length === 0,
				addLabel: t(key === "profession" ? "spycraft.agent.addProfession" : "spycraft.agent.addFocus"),
				// Drive's set out under Ground, Air and Water, as on the sheets (p126).
				rows: focusKindOrder([...new Set([...options, ...known])], FOCUS_KINDS[key]).map(({ name, kind, first }) => ({
					name,
					kindLabel: first ? t(`spycraft.agent.focusKinds.${kind}`) : "",
					indented: Boolean(kind),
					known: known.has(name),
					fortes: fortes.filter((forte) => forte.focus === name)
				}))
			};
		}),
		proficiencyLine: t("spycraft.builder.proficiencyLine", system.allowances.proficiencies),
		// Those the origin names are held outright, ticked and locked, and a forte where it names one twice (p20; M112).
		proficiencies: PROFICIENCIES.map((key) => {
			const granted = system.proficiencyGrants.held.includes(key);
			const forteGranted = system.proficiencyGrants.fortes.includes(key);
			return {
				key,
				label: t(`spycraft.proficiencies.${key}`),
				taken: granted || draft.proficiencies.includes(key),
				granted,
				forte: forteGranted || draft.proficiencyFortes.includes(key),
				forteGranted
			};
		}),
		contactLine: t("spycraft.builder.contactLine", {
			spent: system.contactAllowance.spent,
			allowed: system.contactAllowance.allowed,
			held: system.originContacts.held,
			granted: system.originContacts.granted
		}),
		contacts
	};
}

/** Ranks are bought at the Career Level being made, with its class's points (p66): Level 1 at creation. */
export function rankLevelIndex(app) {
	return app.mode === "level" ? app.draft.system.advancement.length - 1 : 0;
}

/**
 * A skill's ranks bought at the level being made, and the most it can take there:
 * no more than the maximum rank in all (Table 1.3), counting those bought before.
 * @param {string} key
 * @returns {{bought: number, max: number}}
 */
export function skillRanks(app, key) {
	const levelIndex = rankLevelIndex(app);
	const bought = app.draft.system.skills[key].bought;
	const earlier = bought.slice(0, levelIndex).reduce((sum, ranks) => sum + (ranks ?? 0), 0);
	return { bought: bought[levelIndex] ?? 0, max: Math.max(0, app.preview.system.skills[key].maxRanks - earlier) };
}

/**
 * The skill points no level owns, as the Skills step shows them (Training, Evolved Mind, p80, p203; F-195).
 * @param {{total: number, used: number}} [bonus] The agent's skillPoints.bonus.
 * @returns {string} Empty with none.
 */
function bonusPointsLine(bonus) {
	const total = bonus?.total ?? 0;
	if (!total) return "";
	return t("spycraft.builder.bonusPointsLine", { left: Math.max(0, total - (bonus.used ?? 0)), total });
}

/**
 * The fortes a focus skill's origin gives, and which part of it they go in.
 * @param {object} skill The preview's derived skill.
 * @returns {string}
 */
function fortesLine({ fortesGranted: count, fortesOpen: open, forteLimits: limits = [] }) {
	if (!count) return "";
	if (limits.length) return t("spycraft.builder.fortesLimited", { count, open, limit: limits.join("; ") });
	return t("spycraft.builder.fortesGranted", { count, open });
}

/**
 * Step 5: feats (p172–211): Level 1's, the Specialty's and any class bonus feats, with their prerequisites. They're
 * offered as a table or as a picture of one tree at a time (M164), both from the same rows.
 */
export async function featsContext(app) {
	const kit = internals(app);
	const system = app.preview.system;
	const facts = system.prerequisiteFacts;
	const owned = draftItems(app, "feat");
	// Each feat held, by name: its catalog row's button, pressed, puts it back.
	const ownedIds = new Map(owned.map((feat) => [feat.name.toLowerCase(), feat._id]).reverse());
	const filter = kit.featFilter;
	const bonus = system.allowances.feats.bonus ?? [];
	// A pick of Intense Study's still open reads its trees' prerequisites at a higher career level (p44).
	const open = bonus.filter((slot) => slot.taken < slot.count);
	// A slot's trees take a feat as the agent's derived checks do: a quality may open more trees (featFitsChoice).
	const campaign = activeCampaign();
	// The Specialty's "any … feat" choices and how many the feats taken fill, as the agent's warning counts them.
	const originChoices = builderOriginChoices(app, owned, campaign);
	const treeSeen = new Map();
	// Each tree's facts and open boost, worked out once for the whole catalog.
	const trees = new Map();
	const forTree = (tree) => {
		if (!trees.has(tree)) {
			trees.set(tree, {
				// A feat taken here is taken at the level being gained, or as the agent is made (F-134).
				facts: { ...boostedFacts(facts, tree, system.prerequisiteBoosts), takenAt: app.mode === "level" ? Number(app.draft.level) || 0 : 0 },
				boost: Math.max(0, ...open.filter((slot) => slot.trees.some((key) => featFitsChoice(campaign, tree, key))).map((slot) => slot.careerLevel))
			});
		}
		return trees.get(tree);
	};
	// The rows are the feat tree window's too (module/apps/feat-catalog.js featRow), so the two can't drift apart.
	const held = owned.map((feat) => ({ id: feat._id, name: feat.name }));
	// A feat the GC left out of the campaign reads as barred, unless it's held already (p210).
	const bans = campaignBans();
	const catalog = kit.catalog.feat.map((entry) => {
		const { facts: treeFacts, boost } = forTree(entry.system.tree ?? "");
		const check = barredCheck(prerequisitesWithBoost(entry.requirements, treeFacts, boost).result, entry, bans, ownedIds.has(entry.name.toLowerCase()));
		const row = featRow(entry, check, held);
		return { ...row, hidden: !featShown(row, filter) };
	});
	filter.view ||= safeSetting(SETTINGS.featView, "list") === "tree" ? "tree" : "list";
	const treeView = filter.view === "tree";
	// The tree view shows one tree and puts a feat back only from the detail panel, so every feat taken keeps its trash can.
	const onShownRow = new Set(treeView ? [] : catalog.filter((entry) => entry.heldId && !entry.hidden).map((entry) => entry.heldId));
	return {
		treeView,
		featTree: treeView ? await featTreeStep(app, catalog, open, slotTrees(open, campaign, originChoices)) : null,
		featLine: t("spycraft.agent.taken", system.allowances.feats),
		// Temporary feats may be held on top of the choices, as the rules' own warning allows.
		featsOver: system.allowances.feats.taken > system.allowances.feats.allowed + system.allowances.feats.temporary,
		classFeatsLine: system.allowances.feats.classes ? t("spycraft.builder.classFeats", { count: system.allowances.feats.classes }) : "",
		// The class bonus feats limited to trees, and how many of the feats taken fit each (p38).
		bonusLines: bonus.map((slot) => t("spycraft.builder.bonusFeats", {
			name: slot.className || slot.name, count: slot.count, taken: slot.taken,
			trees: formatList(slot.trees.map(featTreeLabel), "disjunction")
		})),
		originFeats: system.origin.feats.map((text) => {
			const tree = originFeatTree(text);
			const entry = tree ? null : kit.catalog.featsByName.get(text.toLowerCase());
			// The tree's choices fill in order: as many as the feats held fill (originFeatChoices).
			const nth = tree ? (treeSeen.set(tree, (treeSeen.get(tree) ?? 0) + 1), treeSeen.get(tree)) : 0;
			return {
				text,
				tree: tree && featTreeLabel(tree),
				filled: tree ? nth <= (originChoices.find((choice) => choice.tree === tree)?.filled ?? 0) : ownedIds.has(text.toLowerCase()),
				heldId: tree ? "" : ownedIds.get(text.toLowerCase()) ?? "",
				uuid: entry?.uuid ?? ""
			};
		}),
		owned: owned.map((feat) => ({
			id: feat._id,
			name: feat.name,
			treeLabel: featTreeLabel(feat.system.tree),
			choiceLabel: feat.system.choiceTree ? t("spycraft.builder.featFor", { tree: featTreeLabel(feat.system.choiceTree) })
				: system.featChecks[feat._id]?.bonus ? t("spycraft.builder.featBonus", { name: system.featChecks[feat._id].bonus }) : "",
			// One the list shows is put back from its row there. One it doesn't, because a filter hides the row or it has
			// none (a world feat since deleted), from here. The filters keep this in step as they change (onFilterInput).
			listed: onShownRow.has(feat._id),
			...featStatus(system.featChecks[feat._id]),
			// The feat's own option and pick, saved to the draft by name (M209): Weapon Focus's proficiency, from those
			// the agent holds (featChoiceContext); null options make the pick a typed field.
			...featFields(app, feat)
		})),
		filter,
		styleOptions: styleOptions(),
		treeOptions: [{ value: "", label: t("spycraft.builder.allTrees") }, ...FEAT_TREES.map((tree) => ({ value: tree, label: featTreeLabel(tree) }))],
		sorts: featSortHeadings(filter),
		catalog: sortFeats(catalog, filter)
	};
}

/**
 * The Specialty's "any … feat" choices as the agent's warning counts them (originFeatChoices): the draft's feats, fitted
 * to the preview's class bonus feats first, with those granted by name left out.
 * @param {object} app
 * @param {object[]} owned The draft's feats.
 * @param {object} [campaign]
 * @returns {ReturnType<typeof originFeatChoices>}
 */
export function builderOriginChoices(app, owned, campaign = activeCampaign()) {
	const { origin, allowances } = app.preview.system;
	return originFeatChoices(origin.feats, owned.map((feat) => ({ ...feat.system, name: feat.name })), campaign, {
		slots: allowances.feats.bonus ?? [], named: allowances.feats.named ?? []
	});
}

/**
 * An owned feat's option and pick fields for the Feats step, as its sheet offers them (templates/item/feat.hbs).
 * @param {object} app
 * @param {object} feat The draft's feat.
 * @returns {{choice?: object, pick?: object}}
 */
function featFields(app, feat) {
	const system = feat.system;
	const { choiceOptions, pickOptions, pickSelected, pickLabel } = featChoiceContext(app.preview.items.get(feat._id) ?? feat);
	const fields = {};
	if (choiceOptions.length) fields.choice = { name: `items.${feat._id}.system.choice`, value: system.choice ?? "", options: choiceOptions };
	if (system.pickKind) {
		// A Possession pick shows the one item it names (F-153).
		const value = pickOptions === null ? system.pick ?? "" : pickSelected ?? system.pick ?? "";
		fields.pick = { name: `items.${feat._id}.system.pick`, value, label: pickLabel, options: pickOptions ?? [], typed: pickOptions === null };
	}
	return fields;
}

/**
 * The trees an open pick can take a feat from: a class bonus feat slot not yet filled (a campaign quality may open
 * more trees, featFitsChoice), or the Specialty's feat of a tree not yet filled (p22–28, p38).
 * @param {object[]} open The class bonus feat slots still open.
 * @param {object} campaign
 * @param {ReturnType<typeof originFeatChoices>} originChoices The Specialty's feat choices (originFeatChoices).
 * @returns {string[]}
 */
function slotTrees(open, campaign, originChoices) {
	const origin = openOriginTrees(originChoices);
	return FEAT_TREES.filter((tree) => origin.includes(tree) || open.some((slot) => slot.trees.some((key) => featFitsChoice(campaign, tree, key))));
}

/**
 * The tree view's context for the Feats step: the tree chosen, else one an open bonus slot takes, and the detail
 * panel's description, enriched once.
 * @param {object} app
 * @param {object[]} rows The feat table's rows.
 * @param {object[]} open The class bonus feat slots still open.
 * @param {string[]} slots The trees an open pick takes (slotTrees).
 * @returns {Promise<object>}
 */
async function featTreeStep(app, rows, open, slots) {
	const kit = internals(app);
	const filter = kit.featFilter;
	const context = featTreeContext({
		rows,
		graph: kit.catalog.featGraph,
		tree: shownFeatTree(filter.tree, open),
		filter,
		selected: filter.node,
		idPrefix: `${app.id}-feat-tree`,
		slotTrees: slots,
		style: shownStyle(filter.style)
	});
	if (context.detail) {
		const entry = kit.catalog.feat.find((feat) => feat.uuid === context.detail.uuid);
		context.detail.description = await kit.enrich(`feat-tree:${context.detail.uuid}`, entry?.system.description ?? "");
	}
	return context;
}

/** Step 6: Interests (p55), which the GC agrees to. */
export function interestsContext(app) {
	const system = app.preview.system;
	return {
		interests: app.draft.system.interests,
		interestLine: t("spycraft.agent.taken", system.allowances.interests)
	};
}

/** Step 7: Subplots (p55–61), which are optional and the GC may turn down. */
export function subplotsContext(app) {
	const system = app.preview.system;
	return {
		subplotLine: t("spycraft.builder.subplotLine", { open: system.subplotsOpen, allowed: system.allowances.subplots }),
		kindOptions: Object.keys(SUBPLOT_KINDS).map((kind) => ({ value: kind, label: t(`spycraft.subplot.kinds.${kind}`) })),
		subplots: draftItems(app, "subplot").map((item) => ({
			id: item._id,
			name: item.name,
			kind: item.system.kind ?? "custom",
			details: item.system.details ?? "",
			discredited: item.system.kind === "discredited" ? discreditedField(app, item) : null
		}))
	};
}

/**
 * A Discredited Subplot's fall in the builder (p57; M139): the Reputation or Net Worth it costs, charged at Finish.
 * @param {object} app
 * @param {object} item The draft Subplot.
 * @returns {{key: string, label: string, hint: string, min: number, step: number, value: number}}
 */
function discreditedField(app, item) {
	const key = standingKey(app.draft.system.allegiance);
	const rule = discreditedDrop(key, 0, activeCampaign().money);
	return {
		key,
		label: t(`spycraft.subplot.drop.${key}`),
		hint: t("spycraft.builder.discreditedHint"),
		min: rule.min,
		step: rule.step,
		value: Number(item.system.drop) || rule.min
	};
}

/**
 * Step 9: the description, with Table 1.17's age category and Table 1.18's rolls (p62–63), and the book's picture of
 * the first class to take as the agent's portrait, when the GC imported it (class-art.js). Not when gaining a level.
 */
export async function descriptionContext(app) {
	const { first, art } = await firstClassArt(app);
	return { ...descriptionFields(app), portrait: art ? { src: art, checked: Boolean(app.draft.portrait), name: first.name } : null };
}

/** The description step's fields. */
function descriptionFields(app) {
	const details = app.draft.system.details;
	const category = ageCategory(ageYears(details.age));
	const modifiers = Object.entries(category?.modifiers ?? {}).map(([key, value]) => modifierLabel(key, value)).join(", ");
	return {
		details: AGENT_LOOKS.map((key) => ({
			key,
			label: t(`spycraft.agent.details.${key}`),
			value: details[key],
			age: key === "age",
			height: key === "height"
		})),
		ageLine: category
			? t("spycraft.builder.ageLine", { category: t(`spycraft.builder.ageCategories.${category.key}`), modifiers: modifiers || t("spycraft.builder.noModifiers") })
			: "",
		ages: Object.entries(RANDOM_AGE).map(([key, formula]) => ({ key, formula, label: t(`spycraft.builder.randomAge.${key}`, { formula }) })),
		heightRolls: Object.keys(HEIGHT_WEIGHT).map((gender) => ({ gender, label: t(`spycraft.builder.rollHeight.${gender}`) })),
		size: app.draft.system.size,
		sizeOptions: SIZE_ORDER.map((size) => ({ value: size, label: t(`spycraft.sizes.${size}`) }))
	};
}

/**
 * Step 10: gear at creation (p217–219): the Wealth split and what it
 * gives, Possessions and the Lifestyle's personal vehicle, personal Common
 * Items, the load carried, and the starting Reputation or Net Worth.
 */
export async function gearContext(app) {
	const system = app.preview.system;
	const { wealth, loadout } = system;
	const lang = game.i18n.lang;
	const { personal, slots, vehicles } = gearPickState(app);
	// What the gear picker lists is put back from its button there; what it doesn't, such as a world item since deleted,
	// is deleted from here.
	const listed = await internals(app).gearListed();
	const standing = standingKey(system.allegiance);
	const { taken, allowed } = loadout.commonItems;
	const fact = (label, value) => ({ label: t(label), value });
	return {
		// Personal Common Items and the starting Reputation or Net Worth come at creation only (p219).
		creation: app.mode === "create",
		wealthLine: t("spycraft.agent.wealthSummary", wealth),
		wealthOver: wealth.unspent < 0,
		wealthStats: WEALTH_STATS.map((key) => ({ key, label: t(`spycraft.wealth.${key}`), value: app.draft.system.wealth[key] })),
		facts: [
			fact("spycraft.agent.housing", t("spycraft.agent.housingValue", { count: wealth.housing })),
			fact("spycraft.agent.appearance", signed(wealth.appearance)),
			fact("spycraft.agent.vehicle", t("spycraft.agent.vehicleValue", { caliber: caliberNumeral(wealth.vehicle) })),
			...(wealth.alternatives ? [fact("spycraft.agent.alternatives", t("spycraft.agent.alternativesValue", { count: wealth.alternatives }))] : []),
			fact("spycraft.agent.possessions", wealth.possessionPicks),
			fact("spycraft.agent.missionCash", `$${wealth.cash.toLocaleString(lang)}`),
			fact("spycraft.builder.gearPicks", system.gearPicks || "—")
		],
		possessionLine: slots.map((slot) => t(slot.kind ? "spycraft.builder.possessionKindSlot" : "spycraft.builder.possessionSlot", {
			caliber: caliberNumeral(slot.caliber), used: slot.used, count: slot.count, kind: slot.kind ? t(`spycraft.loadout.possessionKinds.${slot.kind}`) : ""
		})).join(" · "),
		possessionsOver: loadout.possessions.unplaced > 0,
		vehicleLine: t("spycraft.builder.vehicleLine", { held: vehicles.held, allowed: vehicles.allowed, caliber: caliberNumeral(vehicles.caliber) }),
		vehiclesOver: vehicles.over > 0,
		sourceOptions: PERSONAL_SOURCES.map((source) => ({ value: source, label: t(`spycraft.pickSources.${source}`) })),
		personal: personal.sort((a, b) => b.system.caliber - a.system.caliber || a.name.localeCompare(b.name, lang)).map((item) => ({
			id: item.id,
			name: item.name,
			type: item.type,
			img: item.img,
			caliber: caliberNumeral(item.system.caliber),
			source: item.system.pick.source,
			sourceLabel: t(`spycraft.pickSources.${item.system.pick.source}`),
			// A vehicle may be a Possession or the Lifestyle's personal vehicle.
			vehicle: item.type === "vehicle",
			listed: listed.has(heldKey(item.type, item.name))
		})),
		commonItems: app.draft.system.gear.commonItems,
		commonItemsLine: t("spycraft.loadout.personalItems", { count: taken.creation, allowed: allowed.creation }),
		commonItemsOver: taken.creation > allowed.creation,
		carryingLine: t("spycraft.loadout.carryingNow", {
			weight: t("spycraft.loadout.weight", { weight: loadout.carrying.weight }),
			load: t(`spycraft.loads.${loadout.carrying.load}`)
		}),
		encumbered: loadout.carrying.load !== "light",
		standing: fact(`spycraft.agent.${standing}`, system[standing].toLocaleString(lang))
	};
}

/** The draft's items held as personal gear. */
const personalItems = (app) => app.preview.items.filter((item) => PERSONAL_SOURCES.includes(item.system.pick?.source));

/**
 * Everything gearPickState's answers depend on, as a string to compare: the gear picker needs no redraw while it's the
 * same, as when a name is typed or a skill rank changes.
 * @returns {string}
 */
export function gearPickSignature(app) {
	const { possessions, vehicles } = app.preview.system.loadout;
	const items = personalItems(app).map((item) => [item.id, item.name, item.system.pick.source, possessionFit(item.system)]);
	return JSON.stringify([items, possessions.slots, vehicles]);
}

/**
 * What the draft holds of the gear picks at creation, and what the gear picker (module/apps/GearPicker.js) shows
 * against each entry: whether it still fits a Possession left open (Table 4.2, p219) or the Lifestyle's personal
 * vehicle (Table 4.1, p218), and its buttons for where it's held.
 * @returns {{personal: Item[], slots: object[], vehicles: object, withinReach: (entry: object, source: string) => boolean,
 *   stateOf: (entry: object) => {fits: boolean, held: boolean,
 *   buttons: {source: string, label: string, pressed: boolean, tooltip: string, itemId: string}[]}, status: () => object[]}}
 */
export function gearPickState(app) {
	const { loadout } = app.preview.system;
	const personal = personalItems(app);
	const slots = loadout.possessions.slots;
	// A held bug, injector or cover identity may sit in a feat Possession of its kind (p210–211).
	const held = personal.filter((item) => item.system.pick.source === "possession").map((item) => possessionFit(item.system));
	// A bug or a cover identity, read from its name, or an injector (the INJ quality) also fits a feat Possession of its
	// kind left open. The room depends only on the kind, so it's worked out once a kind.
	const rooms = new Map();
	const roomOf = (gearKind, injector) => {
		const key = `${gearKind}|${injector}`;
		if (!rooms.has(key)) rooms.set(key, possessionRoom(slots, held, gearKind, injector ? ["INJ"] : []));
		return rooms.get(key);
	};
	const { vehicles } = loadout;
	// At Lifestyle 5 or 10 each vehicle is of a different Caliber, so the room left is the best place still open (Table
	// 4.1 *, p218; M120).
	const vehicleRoom = vehicles.room;
	// Each item held, by type and name: its row's button for where it's held, pressed, puts it back.
	const heldItems = heldByKey(personal);
	const button = (source, label, take, item) => pickButton(source, t(label), item, (pressed) => t(pressed ? "spycraft.builder.unchoose" : take));
	return {
		personal,
		slots,
		vehicles,
		/**
		 * Whether an entry could ever be held as the source given, whatever else is held: its Caliber is no higher than
		 * the best Possession pick of its kind (Table 4.2, p219) or the Lifestyle's personal vehicle (Table 4.1, p218). A
		 * pick that's only full is taken, and the gear step says so (F-007).
		 */
		withinReach(entry, source) {
			if (source === "lifestyle") return Boolean(entry.vehicle) && entry.caliber <= vehicles.caliber;
			return entry.caliber <= possessionRoom(slots, [], entry.nameKind, entry.qualities?.includes("INJ") ? ["INJ"] : []);
		},
		stateOf(entry) {
			const room = roomOf(entry.nameKind, Boolean(entry.qualities?.includes("INJ")));
			const item = heldFor(heldItems, entry);
			return {
				fits: entry.caliber <= room || (entry.vehicle && entry.caliber <= vehicleRoom),
				held: Boolean(item),
				buttons: [
					button("possession", "spycraft.pickSources.possession", "spycraft.builder.takePossession", item),
					...(entry.vehicle ? [button("lifestyle", "spycraft.agent.vehicle", "spycraft.builder.takeVehicle", item)] : []),
					// Two Possessions may be the same item, and the pressed button only puts one back.
					...(item?.system.pick.source === "possession" && entry.caliber <= room
						? [anotherButton("possession", t("spycraft.gearPicker.another"), t("spycraft.gearPicker.anotherHint"))] : [])
				]
			};
		},
		status: () => [
			...slots.map((slot) => ({
				label: t(slot.kind ? "spycraft.builder.possessionKindSlot" : "spycraft.builder.possessionSlot", {
					caliber: caliberNumeral(slot.caliber), used: slot.used, count: slot.count, kind: slot.kind ? t(`spycraft.loadout.possessionKinds.${slot.kind}`) : ""
				}),
				over: slot.used > slot.count
			})),
			{
				label: t("spycraft.gearPicker.vehicleLine", { held: vehicles.held, allowed: vehicles.allowed, caliber: caliberNumeral(vehicles.caliber) }),
				over: vehicles.over > 0
			}
		]
	};
}
