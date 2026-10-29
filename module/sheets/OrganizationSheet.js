import { membersOf, organizationById, organizationOptions, subsidiariesOf } from "../actions/membership.js";
import { expandOrganization, grantGoalDice, spinOffSubsidiary, unlockTools, useGoalDice } from "../actions/organization.js";
import { CATEGORY_LETTERS, SKILLS } from "../config.js";
import { checkName, checkTitle, money, t } from "../i18n.js";
import { CHECKS } from "../rules/checks-table.js";
import {
	GOALS,
	IMAGE_FACETS,
	IMAGE_LEVELS,
	RATINGS,
	SITES,
	TOOL_CALIBERS,
	TURNING_POINTS,
	imageCheck
} from "../rules/organizations.js";
import { caliberNumeral } from "../rules/wealth.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { clampBesideRail, enrichNotes, listFormData } from "./actor-sheets.js";
import { EditModeMixin } from "./edit-mode.js";
import { categoryLabel } from "./gear-labels.js";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/** The lists edited by index. */
const LISTS = Object.freeze(["goals", "turningPoints", "sites"]);

/** A new entry for each list: the first choice its table doesn't have yet. */
const NEW_ENTRY = Object.freeze({
	goals: (key) => ({ key, means: "" }),
	turningPoints: (key) => ({ key, check: "", details: "" }),
	sites: (key) => ({ key, name: "", operational: true })
});

/** Each list's table. */
const TABLES = Object.freeze({ goals: GOALS, turningPoints: TURNING_POINTS, sites: SITES });

/** The sheet's choice lists, localized once: they don't change while the world is open. */
let fixedLists = null;

/** @returns {object} */
function lists() {
	if (fixedLists) return fixedLists;
	const options = (keys, prefix) => Object.fromEntries(keys.map((key) => [key, t(`${prefix}.${key}`)]));
	fixedLists = {
		goalOptions: options(Object.keys(GOALS), "spycraft.organization.goals"),
		turningPointOptions: options(Object.keys(TURNING_POINTS), "spycraft.organization.turningPoints"),
		siteOptions: options(Object.keys(SITES), "spycraft.organization.sites"),
		levelOptions: Object.fromEntries(Object.entries(IMAGE_LEVELS).map(([key, level]) => [
			key, t("spycraft.organization.levelCost", { level: t(`spycraft.organization.levels.${key}`), cost: level.cost })
		])),
		caliberOptions: Object.fromEntries(TOOL_CALIBERS.map((caliber) => [caliber, caliberNumeral(caliber)])),
		// Every check a Triumphant turning point might support, as "skill.check".
		checkOptions: {
			"": t("spycraft.organization.chooseCheck"),
			...Object.fromEntries(CHECKS.filter((row) => SKILLS[row.skill])
				.map((row) => [`${row.skill}.${row.key}`, checkTitle(row.skill, row.key)])
				.sort((a, b) => a[1].localeCompare(b[1], game.i18n.lang)))
		}
	};
	return fixedLists;
}

/**
 * Why an entry past its Rating is muted (p391–396).
 * @param {string} rating
 * @returns {string}
 */
function inactiveHint(rating) {
	return t("spycraft.organization.inactiveHint", { rating: t(`spycraft.organization.ratings.${rating}`) });
}

/**
 * The Modern organization sheet. An organization (p391–397): its five Ratings
 * and what each unfolds into, its members and subsidiaries, and the leaders'
 * goal dice. Drop an agent or NPC on the sheet to make it a member. The
 * Classic sheet (ClassicOrganizationSheet.js) draws the same context as the
 * book's Organization Record Worksheet.
 */
export class OrganizationSheet extends EditModeMixin(HandlebarsApplicationMixin(ActorSheetV2)) {
	static DEFAULT_OPTIONS = {
		classes: [SYSTEM_ID, "spycraft", "spycraft-actor-window", "spycraft-rail-sheet", "spycraft-organization"],
		position: { width: 680, height: 760 },
		window: { resizable: true },
		form: { submitOnChange: true },
		actions: {
			addEntry: OrganizationSheet.#onAddEntry,
			deleteEntry: OrganizationSheet.#onDeleteEntry,
			openActor: OrganizationSheet.#onOpenActor,
			removeMember: OrganizationSheet.#onRemoveMember,
			toggleLeader: OrganizationSheet.#onToggleLeader,
			grantGoalDice: OrganizationSheet.#onGrantGoalDice,
			expand: OrganizationSheet.#onExpand,
			spinOff: OrganizationSheet.#onSpinOff,
			useGoalDice: OrganizationSheet.#onUseGoalDice,
			unlockTools: OrganizationSheet.#onUnlockTools
		}
	};

	static PARTS = {
		header: { template: templatePath("actor/organization/header.hbs") },
		tabs: { template: templatePath("actor/tab-rail.hbs") },
		power: { template: templatePath("actor/organization/power.hbs"), scrollable: [""] },
		assets: { template: templatePath("actor/organization/assets.hbs"), scrollable: [""] },
		members: { template: templatePath("actor/organization/members.hbs"), scrollable: [""] },
		notes: { template: templatePath("actor/organization/notes.hbs"), scrollable: [""] }
	};

	static TABS = {
		primary: {
			initial: "power",
			labelPrefix: "spycraft.organization.tabs",
			tabs: [
				{ id: "power", icon: "fa-solid fa-chess-king" },
				{ id: "assets", icon: "fa-solid fa-warehouse" },
				{ id: "members", icon: "fa-solid fa-users" },
				{ id: "notes", icon: "fa-solid fa-book-open" }
			]
		}
	};

	static EDIT_MODE_HINT = "spycraft.organization.editMode";

	/**
	 * A new, empty organization opens unlocked.
	 * @override
	 */
	_startsUnlocked() {
		const { goals, turningPoints, sites } = this.actor.system._source;
		return !goals.length && !turningPoints.length && !sites.length;
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const actor = this.actor;
		const system = actor.system;
		return Object.assign(context, {
			actor,
			system,
			isGM: game.user.isGM,
			...lists(),
			...this.#headerContext(system),
			...this.#powerContext(system),
			...this.#assetsContext(system),
			...this.#membersContext(system),
			enrichedNotes: await enrichNotes(actor)
		});
	}

	/**
	 * The identity line, totals, Ratings and warnings above the tabs.
	 * @param {OrganizationModel} system
	 * @returns {object}
	 */
	#headerContext(system) {
		return {
			header: {
				marketValue: money(system.marketValue),
				pool: system.agencyPool ? t(`spycraft.organization.pools.${system.agencyPool}`) : t("spycraft.organization.pools.none"),
				warnings: system.warnings.map(({ key, data }) => t(key, data))
			},
			ratings: RATINGS.map((key) => ({ key, label: t(`spycraft.organization.ratings.${key}`), value: system.ratings[key] }))
		};
	}

	/**
	 * Goals and History (p391–393).
	 * @param {OrganizationModel} system
	 * @returns {object}
	 */
	#powerContext(system) {
		return {
			goals: system.goals.map((goal, index) => ({
				...goal,
				index,
				label: t(`spycraft.organization.goals.${goal.key}`),
				activity: t(`spycraft.organization.activities.${GOALS[goal.key].activity}`),
				inactive: index >= system.ratings.goals
			})),
			// Locked, a column every entry leaves blank is left out.
			goalMeans: system.goals.some((goal) => goal.means),
			goalsLine: t("spycraft.organization.goalsLine", { count: system.goals.length, rating: system.ratings.goals, dice: system.goalDice }),
			goalsInactive: inactiveHint("goals"),
			turningPoints: system.turningPoints.map((point, index) => ({
				...point,
				index,
				label: t(`spycraft.organization.turningPoints.${point.key}`),
				triumphant: point.key === "triumphant",
				supports: checkName(TURNING_POINTS[point.key] ?? point.check),
				inactive: index >= system.ratings.history
			})),
			historyDetails: system.turningPoints.some((point) => point.details),
			historyLine: t("spycraft.organization.historyLine", { count: system.turningPoints.length, rating: system.ratings.history }),
			historyInactive: inactiveHint("history")
		};
	}

	/**
	 * Image, Sites and Tools (p394–396).
	 * @param {OrganizationModel} system
	 * @returns {object}
	 */
	#assetsContext(system) {
		const { caliberOptions } = lists();
		return {
			facets: IMAGE_FACETS.map((facet) => {
				const level = system.image[facet];
				const canvass = this.#imageEffect(imageCheck(system.image, facet, "canvassArea"));
				const research = this.#imageEffect(imageCheck(system.image, facet, "research"));
				return {
					key: facet,
					label: t(`spycraft.organization.facets.${facet}`),
					level,
					levelLabel: t(`spycraft.organization.levels.${level}`),
					canvass,
					research,
					// The Classic sheet has no columns for these, so its Awareness cell names them.
					effects: t("spycraft.organization.worksheet.awarenessHint", { canvass, research }),
					note: system.imageNotes[facet]
				};
			}),
			imageLine: t("spycraft.organization.imageLine", { spent: system.imageSpent, rating: system.ratings.image }),
			picks: [false, true].map((leader) => {
				const picks = system.memberPicks(leader);
				return {
					label: t(leader ? "spycraft.organization.leaders" : "spycraft.organization.members"),
					coverIdentity: picks.coverIdentity || "—",
					legalImmunity: picks.legalImmunity || "—"
				};
			}),
			sites: system.sites.map((site, index) => ({
				...site,
				index,
				label: t(`spycraft.organization.sites.${site.key}`),
				request: t(`spycraft.organization.siteRequests.${site.key}`),
				categories: SITES[site.key].map(categoryLabel).join(", "),
				inactive: index >= system.ratings.sites
			})),
			siteNames: system.sites.some((site) => site.name),
			sitesLine: t("spycraft.organization.sitesLine", { count: system.sites.length, rating: system.ratings.sites }),
			sitesInactive: inactiveHint("sites"),
			// Distributed Tools can't go back down (p396); only Calibers from the fixed one up are offered.
			tools: CATEGORY_LETTERS.map((letter) => {
				const floor = system.toolsLocked ? system.toolsFixed[letter] : 0;
				return {
					key: letter,
					label: categoryLabel(letter),
					value: system.tools[letter],
					numeral: caliberNumeral(system.tools[letter]) || "—",
					options: Object.fromEntries(Object.entries(caliberOptions).filter(([caliber]) => Number(caliber) >= floor))
				};
			}),
			toolsLine: t("spycraft.organization.toolsLine", { spent: system.toolsSpent, allowed: system.toolsAllowed })
		};
	}

	/**
	 * The members and their goal dice, and where the organization sits among the others.
	 * @param {OrganizationModel} system
	 * @returns {object}
	 */
	#membersContext(system) {
		const actor = this.actor;
		return {
			goalDiceLabel: t("spycraft.organization.grantDice", { count: system.goalDice }),
			members: membersOf(actor).sort((a, b) => a.name.localeCompare(b.name)).map((member) => ({
				id: member.id,
				name: member.name,
				img: member.img,
				type: t(`TYPES.Actor.${member.type}`),
				leader: member.system.organization.leader,
				editable: member.isOwner,
				// The goal dice the leaders granted it this session (p391).
				goalDice: member.system.organization.goalDice.filter((entry) => entry.count > 0)
					.map((entry) => `${t(`spycraft.organization.goals.${entry.goal}`)} ${entry.count}`).join(", ") || "—",
				spendable: member.isOwner && member.system.organization.goalDice.some((entry) => entry.count > 0)
			})),
			// Only the unlocked sheet offers a choice of parent.
			parentOptions: this.editMode ? organizationOptions({ except: actor.id, none: "spycraft.organization.noParent" }) : [],
			parent: organizationById(system.parentId) ?? null,
			subsidiaries: subsidiariesOf(actor).map((entry) => ({ id: entry.id, name: entry.name }))
		};
	}

	/**
	 * @param {{dc: number, error: number}|null} effect
	 * @returns {string} "DC +10, error +2", or a dash for no change.
	 */
	#imageEffect(effect) {
		if (!effect || (!effect.dc && !effect.error)) return "—";
		return t("spycraft.organization.imageEffect", { dc: effect.dc, error: effect.error });
	}

	/**
	 * The lists come back from the form keyed by index; write them whole.
	 * @override
	 */
	_processFormData(event, form, formData) {
		return listFormData(this.actor, super._processFormData(event, form, formData), LISTS);
	}

	/**
	 * Dropping an agent or NPC makes it a member. It leaves any other
	 * organization, since a character belongs to one at a time (p396).
	 * @override
	 */
	async _onDropActor(event, actor) {
		if (!this.isEditable || !["agent", "npc"].includes(actor?.type)) return null;
		if (!actor.isOwner) {
			ui.notifications.warn(t("spycraft.dice.notOwner", { name: actor.name }));
			return null;
		}
		const previous = organizationById(actor.system.organization.id);
		if (previous && previous !== this.actor) {
			ui.notifications.info(t("spycraft.organization.leftOther", { name: actor.name, other: previous.name }));
		}
		await actor.update({ "system.organization": { id: this.actor.id, leader: false } });
		return actor;
	}

	/** @param {HTMLElement} target @returns {number} */
	static #index(target) {
		return Number(target.closest("[data-index]")?.dataset.index);
	}

	/** @param {HTMLElement} target @returns {Actor|undefined} */
	static #actorOf(target) {
		return game.actors.get(target.closest("[data-actor-id]")?.dataset.actorId);
	}

	static async #onAddEntry(_event, target) {
		const path = target.dataset.list;
		if (!LISTS.includes(path)) return;
		const list = foundry.utils.deepClone(this.actor.system._source[path]);
		const taken = new Set(list.map((entry) => entry.key));
		const keys = Object.keys(TABLES[path]);
		const key = keys.find((entry) => !taken.has(entry)) ?? keys[0];
		await this.actor.update({ [`system.${path}`]: [...list, NEW_ENTRY[path](key)] });
	}

	static async #onDeleteEntry(_event, target) {
		const path = target.dataset.list;
		if (!LISTS.includes(path)) return;
		const index = OrganizationSheet.#index(target);
		const list = this.actor.system._source[path].filter((_, other) => other !== index);
		await this.actor.update({ [`system.${path}`]: list });
	}

	static #onOpenActor(_event, target) {
		OrganizationSheet.#actorOf(target)?.sheet.render(true);
	}

	static async #onRemoveMember(_event, target) {
		const member = OrganizationSheet.#actorOf(target);
		if (!member?.isOwner) return;
		await member.update({ "system.organization": { id: "", leader: false } });
	}

	static async #onToggleLeader(_event, target) {
		const member = OrganizationSheet.#actorOf(target);
		if (!member?.isOwner) return;
		await member.update({ "system.organization.leader": !member.system.organization.leader });
	}

	static async #onGrantGoalDice() {
		await grantGoalDice(this.actor);
	}

	static async #onExpand() {
		await expandOrganization(this.actor);
	}

	static async #onSpinOff() {
		await spinOffSubsidiary(this.actor);
	}

	static async #onUseGoalDice(_event, target) {
		const member = OrganizationSheet.#actorOf(target);
		if (member) await useGoalDice(member);
	}

	static async #onUnlockTools() {
		await unlockTools(this.actor);
	}

	/**
	 * Keep the tab rail in reach.
	 * @override
	 */
	_updatePosition(position) {
		return clampBesideRail(this, super._updatePosition(position));
	}
}
