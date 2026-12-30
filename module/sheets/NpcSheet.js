import { activeCampaign } from "../actions/campaign.js";
import { ruleButtons } from "../actions/feat-rules.js";
import { playerAgents } from "../actions/action-dice.js";
import {
	addDispositionToward, dispositionTargets, questionNpc, removeDispositionToward, rollJoinCombat, rollLoyalty, setDisposition
} from "../actions/disposition.js";
import { campaignRecordContext } from "./campaign-context.js";
import { combatantOf } from "../actions/initiative.js";
import { confirm } from "../actions/check.js";
import { importStatBlock, makeNaturalWeapon } from "../actions/npc.js";
import { bookTable } from "../importer/book-text.js";
import { bookBlocks, withoutTables } from "../rules/book-tables.js";
import { cheatFate, cheatedFate, commandAnimal, feralRage, promoteNpc, rollPresence, spendNpcReputation, stopGuarding, swarmAttack } from "../actions/npc-play.js";
import { movedThisRound } from "../actions/npc-situation.js";
import { ATTRIBUTES, CALIBERS, ORIGIN_TYPES, SKILLS } from "../config.js";
import { CALIBER_KEYS } from "../data-models/npc.js";
import { signed, t } from "../i18n.js";
import { LimitedViewMixin } from "./limited-view.js";
import { cheatFateCost } from "../rules/action-dice.js";
import { DAMAGE_KINDS } from "../rules/damage.js";
import { DISPOSITIONS, DISPOSITION_ORDER } from "../rules/disposition.js";
import { EQUIPMENT_KINDS, NPC_CATEGORIES, attributeShifts, countedGrades, reputationXp, startingEquipment } from "../rules/npc.js";
import {
	ANIMAL_COMMANDS,
	ALTERNATE_IDENTITY,
	ENTRY_QUALITIES,
	NATURAL_ATTACKS,
	NPC_QUALITIES,
	PRESENCE_QUALITIES,
	SEEK_TARGETS,
	SKILLED_LIMIT,
	TERRAINS,
	featLimit,
	mountCapacity,
	naturalAttack,
	qualityXp,
	squadSize
} from "../rules/npc-qualities.js";
import { SIZE_ORDER } from "../rules/gear-codes.js";
import { TIER_OFFSETS, gradeHealth, gradeNumeral, skillGradeBonus } from "../rules/npc-tables.js";
import { formatQuality, formatStatBlock } from "../rules/stat-block.js";
import { REGIONS } from "../rules/talk.js";
import { SYSTEM_ID } from "../system-id.js";
import { RailSheetMixin, actorSheetActions, enrichNotes, healthFormData, interestsFormData, languagesContext, listFormData, typedDeltaFormData, typedHurt } from "./actor-sheets.js";
import { typedHealthConditions } from "../actions/damage.js";
import { bindConditionSearch, combatActions, combatContext, sheetTool } from "./combat-context.js";
import { EditModeMixin } from "./edit-mode.js";
import { KeepTypingMixin } from "../apps/keep-typing.js";
import { membershipContext } from "./membership-context.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/** The quality entry lists edited by index. */
const ENTRY_LISTS = Object.freeze(["qualities", "skilled"]);

/** Items that count as NPC qualities (p449, p452–453). */
const QUALITY_ITEMS = Object.freeze(["feat", ...ORIGIN_TYPES]);

/** @param {string} key @returns {string} A quality's name. */
const qualityLabel = (key) => (NPC_QUALITIES[key] ? t(`spycraft.npc.qualityNames.${key}`) : key);

/**
 * A quality's hint: the book's own description where the GC imported their copy (module/rules/npc-quality-text.js), our
 * words otherwise.
 * @param {string} key
 * @param {Record<string, string>} book The imported descriptions, by key.
 * @returns {string}
 */
const qualityHint = (key, book) => (NPC_QUALITIES[key] ? book[key] || t(`spycraft.npc.qualityHints.${key}`) : "");

/** The sheet's choice lists and names, localized once: they don't change while the world is open. */
let fixedLists = null;

/** @returns {object} */
function lists() {
	if (fixedLists) return fixedLists;
	const gradeOptions = Object.fromEntries(Array.from({ length: 10 }, (_, index) => [index + 1, gradeNumeral(index + 1)]));
	const list = (key, values, prefix) => ({ key, options: values.map((value) => ({ value, label: t(`${prefix}.${value}`) })) });
	fixedLists = {
		gradeOptions,
		wealthOptions: { 0: t("spycraft.npc.none"), ...gradeOptions },
		categoryOptions: Object.fromEntries(NPC_CATEGORIES.map((key) => [key, `spycraft.npc.categories.${key}`])),
		tierOptions: Object.fromEntries(Object.keys(TIER_OFFSETS).map((tier) => [tier, `spycraft.npc.tiers.${tier}`])),
		qualityOptions: ENTRY_QUALITIES.map((key) => ({ value: key, label: qualityLabel(key) }))
			.sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang))
			.reduce((choices, { value, label }) => Object.assign(choices, { [value]: label }), {}),
		// Suggestions for the quality choices that name something from a list.
		choiceLists: [
			list("damageType", Object.keys(DAMAGE_KINDS), "spycraft.damageTypes"),
			list("terrain", TERRAINS, "spycraft.npc.terrains"),
			list("seekTarget", SEEK_TARGETS, "spycraft.npc.seekTargets"),
			list("naturalAttack", Object.keys(NATURAL_ATTACKS), "spycraft.npc.naturalAttacks"),
			{ key: "quality", options: ENTRY_QUALITIES.map((value) => ({ value, label: qualityLabel(value) })) }
		],
		skillNames: Object.fromEntries(Object.keys(SKILLS).map((key) => [key, t(`spycraft.skills.${key}`)])),
		categoryNames: Object.fromEntries(NPC_CATEGORIES.map((key) => [key, t(`spycraft.npc.categories.${key}`)])),
		caliberLabels: CALIBERS.map((caliber) => gradeNumeral(caliber))
	};
	return fixedLists;
}

/** How far an NPC's attributes stand from their starting scores (module/rules/npc.js). @param {object} system The NPC's system data. */
const shiftsOf = (system) => attributeShifts(Object.fromEntries(ATTRIBUTES.map((key) => [key, system.attributes[key].base])), system.category);

/**
 * An NPC's qualities as its stat block writes them (p445), in order: its entries, then the owned feats, Specialty and
 * Talent and the attributes away from 10 that count as qualities. Each comes with the quality's key, for its hint.
 * @param {Actor} actor
 * @returns {{key: string, text: string}[]}
 */
export function npcQualityLines(actor) {
	const system = actor.system;
	const itemNames = (type) => actor.items.filter((item) => item.type === type).map((item) => item.name);
	const shifts = shiftsOf(system);
	const attributes = (above) => ATTRIBUTES.filter((key) => (above ? shifts[key] > 0 : shifts[key] < 0))
		.map((key) => `${t(`spycraft.attributesAbbr.${key}`)} ${system.attributes[key].base}`);
	const listed = (key, names) => (names.length ? [{ key, text: `${qualityLabel(key).toLowerCase()} (${names.join(", ")})` }] : []);
	return [
		...system.qualities.map((entry) => ({ key: entry.key, text: formatQuality(entry, qualityLabel(entry.key).toLowerCase()) })),
		...listed("feat", itemNames("feat")),
		...listed("inferiorAttribute", attributes(false)),
		...listed("specialty", itemNames("specialty")),
		...listed("superiorAttribute", attributes(true)),
		...listed("talented", itemNames("talent"))
	].sort((a, b) => a.text.localeCompare(b.text, game.i18n.lang));
}

/**
 * An NPC written out as a stat block (p445), as the Stat block tab's Copy stat block copies it
 * and the Intel window passes on when it's found out (module/actions/intel.js).
 * @param {Actor} actor
 * @returns {string}
 */
export function npcStatBlock(actor) {
	const system = actor.system;
	const qualities = npcQualityLines(actor).map((line) => line.text);
	return formatStatBlock({
		name: actor.name,
		category: system.category,
		xp: system.xp.total,
		grades: system.grades,
		skilled: system.skilled,
		equipment: system.equipmentCarried ?? system.equipmentCounts,
		qualities
	}, {
		skills: lists().skillNames,
		categories: lists().categoryNames
	});
}

/**
 * What both NPC sheets share (p443–454), registered as neither: the context, actions, form handling and drops. The
 * Stat block tab (npc/build.hbs) builds the NPC the way the book does: grades, attributes, qualities, skilled skills
 * and equipment, with the bonuses each gives at the current Threat Level and the XP reward they add up to. Locked, a
 * sheet reads as text; the title bar's edit switch redraws it with its fields. The NPC file (ModernNpcSheet.js, M203)
 * lays the context out in the agent file's look; the Classic sheet (ClassicNpcSheet.js) as the book's NPC/Animal
 * Record Sheet. Each declares its own parts and tabs.
 */
export class NpcSheet extends LimitedViewMixin(RailSheetMixin(EditModeMixin(KeepTypingMixin(HandlebarsApplicationMixin(ActorSheetV2))))) {
	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "spycraft", "spycraft-actor-window", "spycraft-rail-sheet", "spycraft-npc"],
		position: { width: 720, height: 800 },
		window: { resizable: true },
		form: { submitOnChange: true },
		actions: {
			addQuality: NpcSheet.#onAddQuality,
			deleteQuality: NpcSheet.#onDeleteQuality,
			makeWeapon: NpcSheet.#onMakeWeapon,
			addSkilled: NpcSheet.#onAddSkilled,
			deleteSkilled: NpcSheet.#onDeleteSkilled,
			showEntries: NpcSheet.#onShowEntries,
			copyStatBlock: NpcSheet.#onCopyStatBlock,
			importStatBlock: NpcSheet.#onImportStatBlock,
			joinCombat: NpcSheet.#onJoinCombat,
			loyalty: NpcSheet.#onLoyalty,
			removeDisposition: NpcSheet.#onRemoveDisposition,
			question: NpcSheet.#onQuestion,
			rollPresence: NpcSheet.#onRollPresence,
			captivate: NpcSheet.#onCaptivate,
			command: NpcSheet.#onCommand,
			stopGuard: NpcSheet.#onStopGuard,
			swarm: NpcSheet.#onSwarm,
			feral: NpcSheet.#onFeral,
			promote: NpcSheet.#onPromote,
			cheatFate: NpcSheet.#onCheatFate,
			spendReputation: NpcSheet.#onSpendReputation,
			deleteReputation: NpcSheet.#onDeleteReputation,
			toggleMoved: NpcSheet.#onToggleMoved,
			...actorSheetActions,
			...combatActions
		}
	};

	static EDIT_MODE_HINT = "spycraft.npc.editMode";

	/**
	 * A new, empty NPC opens unlocked: no qualities, skilled skills or items, and its grades where they start.
	 * @override
	 */
	_startsUnlocked() {
		const source = this.actor.system._source;
		const gradeFields = this.actor.system.schema.fields.grades.fields;
		return !source.qualities.length && !source.skilled.length && !this.actor.items.size
			&& Object.entries(source.grades).every(([key, grade]) => grade === gradeFields[key]?.initial);
	}

	/** The book's quality descriptions from the GC's import, read at each render; empty without one. */
	#book = {};

	/**
	 * A quality's hover hint, the book's description or ours, without the tables a description carries (a tooltip can't
	 * hold one). For the Classic sheet's Record too.
	 * @param {string} key
	 * @returns {string}
	 */
	_qualityHint(key) {
		return withoutTables(qualityHint(key, this.#book));
	}

	/** Copy stat block only reads, so anyone who sees the sheet keeps it (M189). */
	static LOOK_ONLY = [...super.LOOK_ONLY, "copyStatBlock"];

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		// A player with Limited ownership sees the NPC's name, picture and looks alone, never its stat block (F-024).
		if (context.limited) return context;
		this.#book = (await bookTable("npcQualities")) ?? {};
		const actor = this.actor;
		const system = actor.system;
		const used = system.threatLevels.used;
		const fixed = lists();
		// The stat block's qualities, which the Classic sheet's Record also lists.
		const qualityLines = npcQualityLines(actor);

		return Object.assign(context, {
			actor,
			system,
			header: this.#headerContext(),
			membership: membershipContext(actor),
			missionLevel: system.threatLevels.met,
			// A crowd's Table 2.7 row (p104).
			crowdSummary: system.crowdRow ? t("spycraft.crowd.summary", { bonus: system.crowdRow.bonus, error: system.crowdRow.error }) : "",
			categoryOptions: fixed.categoryOptions,
			categoryLabel: t(`spycraft.npc.categories.${system.category}`),
			tierOptions: fixed.tierOptions,
			tierLabel: t(`spycraft.npc.tiers.${system.tier}`),
			hasCommander: system.qualities.some((entry) => entry.key === "commander"),
			squadName: system.squad ? game.actors.get(system.squad)?.name ?? "" : "",
			// Their superior, for Morale (Table 2.38, p150; M117): any other agent or NPC. Only the unlocked sheet offers them.
			leaderName: system.leader ? game.actors.get(system.leader)?.name ?? "" : "",
			leaderOptions: this.editMode ? Object.fromEntries(game.actors
				.filter((other) => ["agent", "npc"].includes(other.type) && other !== actor).map((other) => [other.id, other.name])) : {},
			// The squads a commander may lead: the world's NPC groups (p449). Only the unlocked sheet offers them.
			squadOptions: system.commander && this.editMode ? Object.fromEntries(game.actors
				.filter((other) => other.type === "npc" && other !== actor && other.system.group && !other.system.commander)
				.map((other) => [other.id, other.name])) : {},
			gradeOptions: fixed.gradeOptions,
			grades: countedGrades(system.category).map((key) => ({
				key,
				label: t(`spycraft.npc.gradeNames.${key}`),
				grade: system.grades[key],
				numeral: key === "wealth" ? fixed.wealthOptions[system.grades[key]] : gradeNumeral(system.grades[key]),
				options: key === "wealth" ? fixed.wealthOptions : fixed.gradeOptions,
				bonus: this.#gradeBonus(key)
			})),
			attributes: ATTRIBUTES.map((key) => {
				const attribute = system.attributes[key];
				return {
					key,
					label: t(`spycraft.attributesAbbr.${key}`),
					base: attribute.base,
					value: attribute.value,
					talent: attribute.talent ? signed(attribute.talent) : "",
					mod: signed(attribute.mod)
				};
			}),
			// Locked, the box shows only while a superior or inferior attribute moves a score off its start (p450, p453):
			// the book's stat block has no attributes line, and every other NPC's are the starting scores (p454).
			attributesShown: this.editMode || Object.values(shiftsOf(system)).some((shift) => shift !== 0),
			choiceLists: fixed.choiceLists,
			qualities: system.qualities.map((entry, index) => this.#qualityRow(entry, index)),
			qualityOptions: fixed.qualityOptions,
			derivedQualities: this.#derivedQualities(),
			skillOptions: fixed.skillNames,
			skilled: system.skilled.map((entry, index) => ({
				index,
				...entry,
				label: fixed.skillNames[entry.skill] ?? entry.skill,
				numeral: gradeNumeral(entry.grade),
				focusSkill: SKILLS[entry.skill]?.focus ?? false,
				bonus: signed(skillGradeBonus(entry.grade, used))
			})),
			caliberLabels: fixed.caliberLabels,
			equipment: this.#equipmentRows(),
			equipmentShifted: this.#equipmentShifted(),
			ownedItems: actor.items.filter((item) => QUALITY_ITEMS.includes(item.type))
				.sort((a, b) => (a.type.localeCompare(b.type)) || (a.sort - b.sort))
				.map((item) => ({ id: item.id, name: item.name, img: item.img, typeLabel: t(`TYPES.Item.${item.type}`) })),
			originNotes: [...system.origin.feats, ...system.origin.notes],
			reward: this.#rewardRows(),
			qualityLines,
			combatStats: this.#combatStats(),
			play: this.#playContext(),
			reminders: [...new Set(system.qualities.map((entry) => entry.key))].filter((key) => NPC_QUALITIES[key])
				// The tables a description names (Table 7.12 under Natural Attack, p451) drawn under it.
				.map((key) => {
					const text = qualityHint(key, this.#book);
					const blocks = bookBlocks(text);
					return { label: qualityLabel(key), hint: withoutTables(text), blocks, tables: blocks.filter((block) => block.table).map((block) => block.table) };
				}),
			combat: combatContext(actor, await bookTable("gearQualities")),
			knowledge: signed(system.knowledge),
			skills: this.#skillsContext(),
			disposition: this.#dispositionContext(),
			isGM: game.user.isGM,
			enrichedNotes: await enrichNotes(actor)
		});
	}

	/** How the NPC feels about each agent, and what that does (Table 7.14, p459). */
	#dispositionContext() {
		const system = this.actor.system;
		const { nature } = campaignRecordContext(this.actor);
		const grade = (key) => t(`spycraft.disposition.grades.${key}`);
		const range = (entry, kind) => (entry[kind] ? t(`spycraft.disposition.${kind}Range`, { value: entry[kind] }) : "");
		const cell = (entry, kind) => [signed(entry.modifier), range(entry, kind)].filter(Boolean).join(" · ");
		const party = new Set(playerAgents());
		return {
			immune: system.dispositionImmune,
			// A villain's shifts toward characters this scene, instead of a disposition (p460).
			personal: (system.personalShifts ?? []).map((entry) => ({
				name: game.actors.get(entry.actor)?.name ?? entry.actor, level: signed(entry.level)
			})),
			// Black and white's nature (p408), and whether the GC made it immune to bribes (p123).
			nature,
			natureLabel: nature ? t(nature.options[nature.selected] ?? nature.options[""]) : "",
			honorable: system.honorable,
			interests: [...(system.interests ?? [])].join(", "),
			// Its home region, for Communication checks (p125), and the languages it speaks under the Linguistics rule (p126).
			region: system.region ?? "",
			regionOptions: Object.fromEntries([["", t("spycraft.talk.region.none")], ...REGIONS.map((key) => [key, t(`spycraft.dcTables.communication.groups.region.rows.${key}`)])]),
			regionLabel: system.region ? t(`spycraft.dcTables.communication.groups.region.rows.${system.region}`) : t("spycraft.talk.region.none"),
			languages: languagesContext(this.actor),
			gradeOptions: Object.fromEntries(DISPOSITION_ORDER.map((key) => [key, grade(key)])),
			// The agents, then the other NPCs the GC added: every NPC feels something toward each character (p459).
			rows: dispositionTargets(this.actor).map((agent) => {
				const key = system.dispositionToward(agent.id);
				const row = DISPOSITIONS[key];
				const start = system.dispositions.find((entry) => entry.actor === agent.id)?.start;
				return {
					id: agent.id,
					name: agent.name,
					img: agent.img,
					npc: !party.has(agent),
					grade: key,
					start: start && start !== key ? t("spycraft.disposition.startedAt", { grade: grade(start) }) : "",
					intimacy: cell(row.intimacy, "error"),
					fondness: cell(row.fondness, row.fondness.threat ? "threat" : "error"),
					loyalty: row.loyalty,
					combat: `${row.combat.dc ?? t("spycraft.disposition.triumphOnly")} / ${row.combat.join}`,
					priority: `×${Math.round(row.priority * 100) / 100}`
				};
			})
		};
	}

	/**
	 * What the NPC's qualities let it do in play (p400, p447–454): presence
	 * saves, a trained animal's commands, a swarm, a feral rage, promotion and
	 * Reputation, with the toggles and numbers they read.
	 */
	#playContext() {
		const actor = this.actor;
		const system = actor.system;
		const traits = new Set(system.traits ?? []);
		const owner = actor.isOwner;
		const button = (action, label, icon, extra = {}) => ({ action, label, icon, disabled: !owner, ...extra });
		const name = (key) => qualityLabel(key);
		const combat = combatantOf(actor)?.combat;
		const rules = ruleButtons(actor, system.rules ?? []);
		const buttons = [
			...Object.keys(PRESENCE_QUALITIES).filter((key) => traits.has(key)).map((key) => button("rollPresence", t("spycraft.npc.play.presence", { quality: name(key) }),
				"fa-solid fa-ghost", { quality: key, hint: t("spycraft.npc.play.presenceHint", { dc: system.fearDc }) })),
			...(traits.has("captivating") ? [button("captivate", t("spycraft.npc.play.captivate"), "fa-solid fa-heart", { hint: t("spycraft.npc.play.captivateHint") })] : []),
			...Object.keys(ANIMAL_COMMANDS).filter((key) => traits.has(key)).map((key) => button("command", name(key), "fa-solid fa-bullhorn",
				{ quality: key, hint: this._qualityHint(key) })),
			...(system.guard?.scene ? [button("stopGuard", t("spycraft.npc.play.stopGuard"), "fa-solid fa-shield-dog")] : []),
			...(traits.has("swarm") ? [button("swarm", t("spycraft.npc.play.swarm"), "fa-solid fa-bugs", { hint: this._qualityHint("swarm") })] : []),
			...(traits.has("feral") ? [button("feral", t("spycraft.npc.play.feral"), "fa-solid fa-face-angry", {
				hint: this._qualityHint("feral"), disabled: !owner || Boolean(combat && system.feralCombat === combat.id)
			})] : []),
			...(game.user.isGM && system.category !== "special" && !system.promoted
				? [button("promote", t("spycraft.npc.play.promote"), "fa-solid fa-arrow-up", { hint: t("spycraft.npc.play.promoteHint") })] : []),
			// Saving a special NPC from death or capture, once a mission (p400).
			...(game.user.isGM && system.special
				? [button("cheatFate", t("spycraft.npc.play.cheatFate"), "fa-solid fa-person-running", {
					hint: t("spycraft.npc.play.cheatFateHint", { cost: cheatFateCost(actor.system.villain) }), disabled: !owner || cheatedFate(actor)
				})] : []),
			button("spendReputation", t("spycraft.npc.play.reputation"), "fa-solid fa-star-half-stroke", { hint: t("spycraft.npc.reputation.hint") }),
			// Its feats' stances and actions (module/actions/feat-rules.js).
			...rules.map((entry) => button(entry.action, entry.label, entry.icon, {
				ref: entry.ref, hint: entry.active ? `${entry.hint} · ${t("spycraft.featRules.inStance", { stance: entry.label })}` : entry.hint,
				disabled: !owner || Boolean(entry.disabled)
			}))
		];
		const party = playerAgents();
		const agents = [{ value: "", label: t("spycraft.npc.play.nobody") }, ...party.map((agent) => ({ value: agent.id, label: agent.name }))];
		const lines = [];
		if (system.promoted) lines.push(t("spycraft.npc.play.promotedLine"));
		// An animal partner (p203; M96).
		const holder = system.partner ? game.actors.get(system.partner) : null;
		if (holder) lines.push(t("spycraft.npc.play.partnerLine", { name: holder.name }));
		if (cheatedFate(actor)) lines.push(t("spycraft.npc.play.cheatedFateLine"));
		if (system.disguised) lines.push(t("spycraft.npc.play.disguisedLine"));
		const squad = squadSize(traits, party.length);
		if (squad) lines.push(t("spycraft.npc.play.squad", { count: squad }));
		const { senses } = system;
		if (senses?.hearing) lines.push(t("spycraft.npc.play.hearing", { feet: senses.hearing }));
		if (senses?.keenScent) lines.push(t("spycraft.npc.play.scent", { feet: senses.scent }));
		if (senses?.vision) lines.push(t("spycraft.npc.play.vision", { feet: senses.vision }));
		if (senses?.breath) lines.push(t("spycraft.npc.play.breath", { minutes: senses.breath }));
		if (system.foil) lines.push(t("spycraft.npc.play.foil", { modifier: signed(system.foil) }));
		// Burrow, augmented, extended training and alternate identity (p448–449).
		if (system.burrow) lines.push(t("spycraft.npc.play.burrow", { through: signed(system.burrow.through), sealed: signed(system.burrow.sealedUpTo) }));
		if (system.augmented?.length) lines.push(t("spycraft.npc.play.augmented", { items: system.augmented.join(", ") }));
		if (system.extraProficiencies?.length) {
			lines.push(t("spycraft.npc.play.extendedTraining", { proficiencies: system.extraProficiencies.map((key) => t(`spycraft.proficiencies.${key}`)).join(", ") }));
		}
		if (traits.has("alternateIdentity") || system.alternateForm) lines.push(t("spycraft.npc.play.alternateIdentity", { dc: ALTERNATE_IDENTITY.dc, rounds: ALTERNATE_IDENTITY.swapRounds }));
		if (system.guard?.scene) lines.push(t("spycraft.npc.play.guarding"));
		// What a mount carries (p450; M144): 2 a Size smaller, 4 two smaller, and so on.
		if (traits.has("mount")) {
			const smaller = SIZE_ORDER[SIZE_ORDER.indexOf(system.size ?? "M") - 1];
			if (smaller) lines.push(t("spycraft.npc.play.mountCarries", { count: mountCapacity(system.size ?? "M", smaller), size: t(`spycraft.sizes.${smaller}`) }));
		}
		// What the GC's dice and the fight's harm do to the NPC, once in the title bar's menu (p64, p335, p342, p349, p399;
		// M189). Healing and the boost spend the GC's dice, so only the GC is offered them; a standard NPC has no wounds to
		// heal apart from its damage this scene (healWithDice, module/actions/action-dice.js).
		const gc = game.user.isGM;
		const dice = [
			...[...(gc ? ["healVitality", ...(system.special ? ["healWounds"] : []), "boostDefense"] : []), ...(owner ? ["findImprovised"] : [])].map(sheetTool),
			...(gc ? [button("drainLevel", t("spycraft.drain.button"), "fa-solid fa-droplet-slash")] : []),
			...(gc && system.drained > 0 ? [button("recoverLevel", t("spycraft.drain.recoverButton"), "fa-solid fa-droplet")] : [])
		];
		return {
			buttons,
			// The feats' stances and actions as ruleButtons gave them, whether a stance is on and an action's uses with them,
			// for the NPC file's Field tab (ModernNpcSheet).
			rules,
			dice,
			lines,
			alternate: traits.has("alternateIdentity") || system.alternateForm,
			camouflaged: traits.has("camouflaged"),
			terrainLabel: t("spycraft.npc.play.inTerrain", {
				terrains: (system.terrains ?? []).map((key) => (TERRAINS.includes(key) ? t(`spycraft.npc.terrains.${key}`) : key)).join(", ")
			}),
			clumsy: traits.has("clumsy"),
			moved: movedThisRound(actor),
			inCombat: Boolean(combat?.started),
			animal: system.animal,
			agentOptions: agents,
			// Its riders, as many as it carries (p450; M144).
			riderOptions: party.map((agent) => ({ value: agent.id, label: agent.name, selected: (system.rider ?? []).includes(agent.id) })),
			riderRows: Math.min(4, Math.max(2, party.length)),
			construct: system.constructCondition !== null && system.constructCondition !== undefined,
			constructState: system.constructCondition ? t(`spycraft.damage.item.${system.constructCondition}`) : "",
			reputation: system.reputationCosts.map((entry, index) => ({
				index,
				line: t("spycraft.npc.reputation.line", {
					what: entry.label || t("spycraft.npc.reputation.something"), cost: entry.cost, xp: reputationXp(entry.cost),
					exposure: t(`spycraft.mission.exposure.${entry.exposure}`)
				})
			}))
		};
	}

	/** The header: type, Threat Level, XP and anything to check. */
	#headerContext() {
		const system = this.actor.system;
		const { met, used } = system.threatLevels;
		const type = [t(`spycraft.npc.categories.${system.category}`)];
		if (system.promoted) type.push(t("spycraft.npc.promotedTag"));
		if (system.partner) type.push(t("spycraft.npc.partnerTag"));
		if (system.villain !== "standard") type.push(t(`spycraft.npc.villains.${system.villain}`));
		return {
			typeLine: type.join(", "),
			levelLine: t("spycraft.npc.usedLevel", { value: used }),
			levelHint: t("spycraft.npc.usedLevelHint", { met }),
			xpHint: system.xp.perScene ? t("spycraft.npc.xpPerScene", { xp: system.xp.total, mission: system.xp.mission })
				: system.special ? t("spycraft.npc.xpMission", { xp: system.xp.total, mission: system.xp.mission })
					: t("spycraft.npc.xpLine", { xp: system.xp.total }),
			warnings: system.warnings.map(({ key, data = {} }) => t(`spycraft.npc.warnings.${key}`, {
				...data,
				quality: data.quality ? qualityLabel(data.quality) : "",
				attribute: data.attribute ? t(`spycraft.attributesAbbr.${data.attribute}`) : "",
				skill: data.skill ? t(`spycraft.skills.${data.skill}`) : ""
			}))
		};
	}

	/**
	 * What a grade gives at the Threat Level the NPC is built at (Table 7.11).
	 * @param {string} key
	 * @returns {string}
	 */
	#gradeBonus(key) {
		const system = this.actor.system;
		if (key === "wealth") return "";
		if (key === "vitality") {
			const health = gradeHealth(system.grades.vitality, system.threatLevels.used);
			return `${health.vitality}/${health.wounds}`;
		}
		return signed(system.stats[key]);
	}

	/**
	 * One quality entry as the Stat block tab shows it.
	 * @param {{key: string, rank: number, choice: string}} entry
	 * @param {number} index
	 */
	#qualityRow(entry, index) {
		const def = NPC_QUALITIES[entry.key];
		const attack = entry.key === "naturalAttack" ? naturalAttack(entry.choice, entry.rank) : null;
		const naturalType = !attack || attack.action === "linked" ? "" : attack.grapple ? "grapple" : attack.action;
		return {
			index,
			key: entry.key,
			label: qualityLabel(entry.key),
			hint: this._qualityHint(entry.key),
			rankLabel: def?.rank ? t(`spycraft.npc.ranks.${def.rank}`) : "",
			rank: entry.rank,
			minRank: def?.minRank ?? 1,
			maxRank: def?.maxRank ?? def?.max ?? null,
			choice: Boolean(def?.choice),
			list: def?.choice && def.choice !== "text" ? def.choice : null,
			value: entry.choice,
			xp: t("spycraft.npc.xpAmount", { xp: signed(qualityXp(entry)) }),
			// With how it's made (Table 7.12's Attack Type, p451): a Standard Attack, a Kick, or only in a grapple.
			attack: attack ? [naturalType ? t(`spycraft.attack.actions.${naturalType}`) : "", attack.damage, attack.errorThreat, attack.qualities].filter(Boolean).join(" · ") : "",
			// A removable quality's item may be lost, and its quality with it (p450).
			removable: entry.key === "removableQuality",
			lost: Boolean(entry.lost),
			// A poison makes no weapon of its own: its button links it to another attack (p451).
			canMakeWeapon: this.editMode && Boolean(attack?.damage || attack?.action === "linked")
		};
	}

	/**
	 * The qualities other entries stand for (p449–453): the owned feats, Specialty and Talent, the attributes off their
	 * start, and the skilled skills. Each row names its entries, gives a counted quality's limit (featLimit,
	 * SKILLED_LIMIT), and points at the panel that edits them: `entries` matches a data-entries on build.hbs, or on the
	 * Classic Record for its skills (#onShowEntries).
	 */
	#derivedQualities() {
		const system = this.actor.system;
		const { parts } = system.xp;
		const owned = (type) => this.actor.items.filter((item) => item.type === type).sort((a, b) => a.sort - b.sort).map((item) => item.name);
		const rows = [];
		const feats = owned("feat");
		if (feats.length) {
			const max = featLimit(new Set(system.qualities.map((entry) => entry.key)));
			rows.push({ key: "feat", names: feats, max, xp: parts.feats, entries: "items" });
		}
		const specialty = owned("specialty");
		if (specialty.length) rows.push({ key: "specialty", names: specialty, xp: parts.specialty, entries: "items" });
		const talent = owned("talent");
		if (talent.length) rows.push({ key: "talented", names: talent, xp: parts.talent, entries: "items" });
		const shifts = Object.entries(shiftsOf(system)).map(([key, shift]) => ({ key, shift })).filter(({ shift }) => shift);
		if (shifts.length) {
			const up = shifts.some(({ shift }) => shift > 0);
			const down = shifts.some(({ shift }) => shift < 0);
			rows.push({
				key: up ? "superiorAttribute" : "inferiorAttribute",
				label: up && down ? t("spycraft.npc.derivedQualities.attributes") : null,
				names: shifts.map(({ key }) => `${t(`spycraft.attributesAbbr.${key}`)} ${system.attributes[key].base}`),
				xp: parts.attributes,
				entries: "attributes"
			});
		}
		if (system.skilled.length) {
			rows.push({
				key: "skilled",
				names: system.skilled.map((entry) => `${t(`spycraft.skills.${entry.skill}`)} ${gradeNumeral(entry.grade)}`),
				max: SKILLED_LIMIT[system.category],
				xp: parts.skilled,
				entries: "skilled"
			});
		}
		return rows.map((row) => {
			const count = row.names.length;
			const over = row.max !== undefined && count > row.max;
			return {
				key: row.key,
				label: row.label ?? qualityLabel(row.key),
				hint: this._qualityHint(row.key),
				names: row.names.join(", "),
				limit: row.max === undefined ? "" : t(`spycraft.npc.derivedQualities.${over ? "overLimit" : "limit"}`, { count, max: row.max }),
				over,
				xp: t("spycraft.npc.xpAmount", { xp: signed(row.xp) }),
				entries: row.entries,
				goTo: t("spycraft.npc.derivedQualities.goTo", { panel: t(`spycraft.npc.derivedQualities.panels.${row.entries}`) })
			};
		});
	}

	/**
	 * Turns to the panel a derived quality's entries are edited on, the tab first when it's another (the Classic
	 * Record's skills), and moves focus to its heading.
	 * @this {NpcSheet}
	 * @param {PointerEvent} event
	 * @param {HTMLElement} target
	 */
	static #onShowEntries(event, target) {
		const panel = this.element.querySelector(`[data-entries="${target.dataset.panel}"]`);
		if (!panel) return;
		const tab = panel.closest(".tab[data-group='primary']")?.dataset.tab;
		if (tab && tab !== this.tabGroups.primary) this.changeTab(tab, "primary");
		panel.scrollIntoView({ block: "start", behavior: "smooth" });
		const heading = panel.querySelector(".spycraft-heading");
		if (heading) {
			heading.tabIndex = -1;
			heading.focus({ preventScroll: true });
		}
	}

	/** Equipment by kind and Caliber, with what each row adds to the XP reward. */
	#equipmentRows() {
		const system = this.actor.system;
		const start = startingEquipment(system.category, system.group && !system.special);
		return EQUIPMENT_KINDS.map((kind) => ({
			kind,
			label: t(`spycraft.npc.equipmentKinds.${kind}`),
			startLabel: t("spycraft.npc.start", { count: start[kind] }),
			counts: CALIBER_KEYS.map((key, index) => ({ key, value: system.equipment[kind][key], caliber: gradeNumeral(index + 1) })),
			xp: signed(system.xp.gear.kinds[kind].xp)
		}));
	}

	/**
	 * What the NPC carries when big budget or shoe string moves its gear's Calibers (p408, p410; M125), in words: empty
	 * when nothing moves them.
	 * @returns {string}
	 */
	#equipmentShifted() {
		const system = this.actor.system;
		const shift = activeCampaign().caliberShift;
		if (!shift || !system.equipmentCarried) return "";
		const kinds = EQUIPMENT_KINDS.map((kind) => {
			const held = system.equipmentCarried[kind].map((count, index) => (count ? `${count} × ${gradeNumeral(index + 1)}` : "")).filter(Boolean);
			return `${t(`spycraft.npc.equipmentKinds.${kind}`)} ${held.join(", ") || "—"}`;
		});
		return t(shift > 0 ? "spycraft.npc.carriedUp" : "spycraft.npc.carriedDown", { items: kinds.join("; ") });
	}

	/** The XP reward, part by part (p448, p454). */
	#rewardRows() {
		const { xp, special } = this.actor.system;
		const label = (key) => t(`spycraft.npc.rewardParts.${key}`);
		return [
			{ label: label("base"), value: xp.base },
			{ label: label("gear"), value: signed(xp.gear.total) },
			{ label: label("qualities"), value: signed(xp.qualities) },
			...(xp.floored ? [{ label: label("floored"), value: Math.ceil(xp.base / 2) }] : []),
			...(xp.reputation ? [{ label: label("reputation"), value: signed(xp.reputation) }] : []),
			{ label: label("total"), value: xp.total },
			...(special ? [{ label: label(xp.perScene ? "perScene" : "mission"), value: xp.mission }] : [])
		];
	}

	/** The numbers the Combat tab leads with, each by its key, for the NPC file to split between its rail and Field tab. */
	#combatStats() {
		const system = this.actor.system;
		const stat = (key, label, value, tooltip) => ({ key, label, value, tooltip });
		const resistances = Object.entries(system.resistanceMap)
			.map(([type, value]) => `${t(`spycraft.damageTypes.${type}`)} ${value}`).join(", ");
		return [
			stat("defense", t("spycraft.agent.defense"), system.defense.total),
			stat("initiative", t("spycraft.agent.initiative"), signed(system.initiative.total)),
			stat("melee", t("spycraft.agent.melee"), signed(system.attackBonus.melee)),
			stat("ranged", t("spycraft.agent.ranged"), signed(system.attackBonus.ranged)),
			...(system.special ? [] : [stat("damageSave", t("spycraft.npc.stats.damageSave"), signed(system.damageSaveTotal))]),
			...(system.tough ? [stat("tough", t("spycraft.npc.stats.tough"), `${system.toughUsed}/${system.tough}`, t("spycraft.npc.stats.toughUsed", { used: system.toughUsed, tough: system.tough }))] : []),
			stat("speed", t("spycraft.agent.speed"), t("spycraft.agent.feet", { value: system.speed })),
			...(system.flightSpeed ? [stat("flight", t("spycraft.npc.stats.flight"), t("spycraft.agent.feet", { value: system.flightSpeed }))] : []),
			stat("size", t("spycraft.npc.stats.size"), t(`spycraft.sizes.${system.size}`)),
			...(system.dr ? [stat("dr", t("spycraft.npc.stats.dr"), system.dr)] : []),
			...(resistances ? [stat("resistances", t("spycraft.npc.stats.resistances"), resistances)] : []),
			...(system.susceptible.length
				? [stat("susceptible", t("spycraft.npc.stats.susceptible"), system.susceptible.map((type) => (DAMAGE_KINDS[type] ? t(`spycraft.damageTypes.${type}`) : type)).join(", "))]
				: []),
			stat("gcDie", t("spycraft.npc.stats.gcDie"), `d${system.gcDie}`),
			...(system.fearDc ? [stat("fearDc", t("spycraft.npc.stats.fearDc"), system.fearDc)] : []),
			...(system.animal ? [stat("trainingDc", t("spycraft.npc.stats.trainingDc"), system.trainingDc)] : [])
		];
	}

	/** The skills an NPC can use, with the numbers the roll starts from. */
	#skillsContext() {
		const system = this.actor.system;
		return Object.entries(SKILLS).filter(([key]) => system.skills[key].available).map(([key, config]) => {
			const skill = system.skills[key];
			return {
				key,
				label: t(`spycraft.skills.${key}`),
				hint: t(`spycraft.skillHints.${key}`),
				attributes: config.attributes.map((attribute) => t(`spycraft.attributesAbbr.${attribute}`)).join("/"),
				focuses: [...skill.focuses].join(", "),
				ranks: skill.ranks,
				classSkill: skill.classSkill,
				bonus: skill.bonuses.map(({ total }) => signed(total)).join("/"),
				resultCap: skill.resultCap,
				threatRange: skill.threatRange,
				errorRange: skill.errorRange,
				untrained: skill.untrained
			};
		});
	}

	/**
	 * A special NPC's current vitality and wounds are typed in, but stored as
	 * damage taken. Quality and skilled rows come back keyed by index, and are
	 * merged into the stored lists.
	 * @override
	 */
	_processFormData(event, form, formData) {
		// A `data-delta` field takes "+5" and "-7", as the agent file's meters do.
		typedDeltaFormData(this.actor, form, formData);
		// Interests are typed on one line, separated by commas, as an agent's are.
		return interestsFormData(listFormData(this.actor, healthFormData(this.actor, super._processFormData(event, form, formData)), ENTRY_LISTS));
	}

	/**
	 * Vitality or wounds typed down bring their conditions, as a hit's do (p333; F-021).
	 * @override
	 */
	async _processSubmitData(event, form, submitData, options) {
		const hurt = typedHurt(this.actor, submitData);
		await super._processSubmitData(event, form, submitData, options);
		if (hurt) await typedHealthConditions(this.actor);
	}

	/**
	 * An NPC has one Talent and one Specialty at most (p452–453): a new one replaces the old, once the user says so.
	 * @override
	 */
	async _onDropItem(event, item) {
		if (this.actor.isOwner && item.parent?.uuid !== this.actor.uuid && ORIGIN_TYPES.includes(item.type)) {
			const old = this.actor.items.filter((owned) => owned.type === item.type);
			if (old.length) {
				const names = old.map((owned) => owned.name).join(", ");
				if (!(await confirm(t("spycraft.npc.replaceOrigin.title", { old: names }), t("spycraft.npc.replaceOrigin.text", {
					name: this.actor.name, type: t(`TYPES.Item.${item.type}`), old: names, item: item.name
				}), { app: this }))) return null;
				await this.actor.deleteEmbeddedDocuments("Item", old.map((owned) => owned.id));
			}
		}
		return super._onDropItem(event, item);
	}

	/**
	 * Change one of the entry lists.
	 * @param {"qualities"|"skilled"} path
	 * @param {(list: object[]) => object[]} change
	 */
	async #changeList(path, change) {
		const list = foundry.utils.deepClone(this.actor.system._source[path]);
		await this.actor.update({ [`system.${path}`]: change(list) });
	}

	/** @param {HTMLElement} target @returns {number} */
	static #index(target) {
		return Number(target.closest("[data-index]")?.dataset.index);
	}

	static async #onAddQuality() {
		const key = this.element.querySelector("[data-new-quality]")?.value;
		const def = NPC_QUALITIES[key];
		if (!def) return;
		// A foil's modifier starts at +0; everything else at its first rank.
		const rank = key === "foil" ? 0 : 1;
		await this.#changeList("qualities", (list) => [...list, { key, rank, choice: "" }]);
	}

	static async #onDeleteQuality(_event, target) {
		const index = NpcSheet.#index(target);
		await this.#changeList("qualities", (list) => list.filter((_, other) => other !== index));
	}

	static async #onMakeWeapon(_event, target) {
		await makeNaturalWeapon(this.actor, NpcSheet.#index(target));
	}

	static async #onAddSkilled() {
		const taken = new Set(this.actor.system.skilled.map((entry) => entry.skill));
		const skill = Object.keys(SKILLS).find((key) => !taken.has(key) && this.actor.system.skills[key].available) ?? "notice";
		await this.#changeList("skilled", (list) => [...list, { skill, grade: 5, focus: "" }]);
	}

	static async #onDeleteSkilled(_event, target) {
		const index = NpcSheet.#index(target);
		await this.#changeList("skilled", (list) => list.filter((_, other) => other !== index));
	}

	static async #onCopyStatBlock() {
		await game.clipboard.copyPlainText(npcStatBlock(this.actor));
		ui.notifications.info(t("spycraft.npc.copied"));
	}

	static async #onImportStatBlock() {
		await importStatBlock(this.actor);
	}

	/** Question the NPC for what it knows of its masters (p461–462). */
	static async #onQuestion() {
		await questionNpc(this.actor);
	}

	static async #onJoinCombat() {
		await rollJoinCombat(this.actor);
	}

	/** The NPC picks a side among the characters ticked on its Disposition tab (p459). */
	static async #onLoyalty() {
		const ids = [...this.element.querySelectorAll("[data-loyalty]:checked")].map((box) => box.closest("[data-agent-id]")?.dataset.agentId).filter(Boolean);
		await rollLoyalty(this.actor, ids);
	}

	static async #onRemoveDisposition(_event, target) {
		const id = target.closest("[data-agent-id]")?.dataset.agentId;
		if (id) await removeDispositionToward(this.actor, id);
	}

	/**
	 * An NPC or agent dropped on the sheet joins the characters this NPC has a disposition toward (p459).
	 * @override
	 */
	async _onDropActor(event, actor) {
		if (!this.actor.isOwner || !actor || actor.id === this.actor.id) return false;
		if (await addDispositionToward(this.actor, actor)) this.changeTab("disposition", "primary", { force: true });
		return true;
	}

	static async #onRollPresence(_event, target) {
		await rollPresence(this.actor, { quality: target.dataset.quality });
	}

	static async #onCaptivate() {
		await rollPresence(this.actor, { quality: "captivating", action: true });
	}

	static async #onCommand(_event, target) {
		await commandAnimal(this.actor, target.dataset.quality);
	}

	static async #onStopGuard() {
		await stopGuarding(this.actor);
	}

	static async #onSwarm() {
		await swarmAttack(this.actor);
	}

	static async #onFeral() {
		await feralRage(this.actor);
	}

	static async #onPromote() {
		await promoteNpc(this.actor);
	}

	static async #onCheatFate() {
		if (await cheatFate(this.actor)) this.render();
	}

	static async #onSpendReputation() {
		await spendNpcReputation(this.actor);
	}

	static async #onDeleteReputation(_event, target) {
		const index = NpcSheet.#index(target);
		await this.#changeList("reputationCosts", (list) => list.filter((_, other) => other !== index));
	}

	/** The GC's say on whether a clumsy NPC has moved this round (p448), when the move hook couldn't tell. */
	static async #onToggleMoved() {
		const combatant = combatantOf(this.actor);
		if (!combatant?.combat?.started) return;
		await combatant.update({ "system.moved": movedThisRound(this.actor) ? 0 : 1 });
	}

	/**
	 * Disposition selects change the stored list directly, since a shift is
	 * held to 2 grades a mission (p459); the GM may hold Shift to set it outright.
	 * @override
	 */
	async _onRender(context, options) {
		await super._onRender(context, options);
		for (const select of this.element.querySelectorAll("select[data-disposition]")) {
			select.addEventListener("change", async (event) => {
				event.stopPropagation();
				const agentId = select.closest("[data-agent-id]")?.dataset.agentId;
				// The update re-renders the sheet; only a refused or held-back change needs the select put back.
				const set = await setDisposition(this.actor, agentId, select.value, { force: game.user.isGM && this.#forceDisposition });
				if (set !== select.value) this.render();
			});
			select.addEventListener("pointerdown", (event) => {
				this.#forceDisposition = event.shiftKey;
			});
		}
		bindConditionSearch(this);
	}

	/** Whether the GM held Shift while choosing a disposition. */
	#forceDisposition = false;
}
