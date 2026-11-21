import { currentMission, currentReview, seasonCampaign } from "../actions/campaign.js";
import { endReview, promptEvent } from "../actions/events.js";
import { placeDevice } from "../actions/security.js";
import {
	addMissionQuality,
	addNpc,
	awardMission,
	changeMission,
	chargeExposure,
	exposureChoices,
	formatReward,
	isFullSpecialNpc,
	liveNpcs,
	missionTotals,
	postCrucialTask,
	saveMission
} from "../actions/mission.js";
import { addBundleEntry, addBundleItem, reclaimBundle, removeBundleEntry } from "../actions/intel-phase.js";
import { formDialog } from "../actions/check.js";
import { CALIBERS, CATEGORY_LETTERS } from "../config.js";
import { parseDc, qualityName, signed, t } from "../i18n.js";
import { CAMPAIGN_QUALITIES } from "../rules/campaign-qualities.js";
import {
	ACCOMPLISHMENT,
	EXPOSURE,
	EXPOSURE_OBJECTIVES,
	GEAR_RESTRICTIONS,
	OBJECTIVE_GRADES,
	OBJECTIVE_TYPES,
	OBJECTIVE_XP_PER_GRADE,
	RESTRICTED_OPTIONS,
	RESTRICTION_EFFECTS,
	SCENE_XP_LIMIT,
	XP_DISTRIBUTIONS,
	accomplishmentDc,
	complicationXp,
	RESERVE_TIMINGS,
	emptyMission,
	objectiveGrade,
	reserveEntry,
	sceneEntry,
	subplotCounts
} from "../rules/mission.js";
import { SECURITY_DEVICES, deviceNumbers } from "../rules/security.js";
import { wholeNumber } from "../rules/modifiers.js";
import { EVENT_KEYS, REVIEW_CALIBER_FLOOR, reviewAccomplishment, reviewCaliber } from "../rules/events.js";
import { caliberNumeral } from "../rules/wealth.js";
import { categoryOptions } from "../sheets/gear-labels.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { SingletonApp } from "./SingletonApp.js";
import { IntelPhaseApp } from "./IntelPhaseApp.js";
import { bundleContext } from "./intel-phase/bundle-context.js";
import { spycraftDialog } from "../dialogs.js";

/** The ledger's lists of rows, and what a new row holds. */
const NEW_ROWS = Object.freeze({
	objectives: () => ({ id: foundry.utils.randomID(), type: "infiltrate", grade: 2, scene: 1, critical: false, secondary: false, label: "" }),
	gearRestrictions: () => ({ id: foundry.utils.randomID(), key: "onePickPlayer", ignored: false }),
	security: () => ({ id: foundry.utils.randomID(), key: "deadBolt", pr: 2, dice: 1, scene: 1, ignored: false }),
	// The Mission Design worksheet's scene list and reserve events (p432; M125).
	sceneList: () => ({ id: foundry.utils.randomID(), name: "", dramatic: false, notes: "" }),
	reserveEvents: () => ({ id: foundry.utils.randomID(), event: "surpriseCombat", when: "needed", note: "" })
});

/** Lists whose rows the delete button removes. */
const ROW_LISTS = Object.freeze([...Object.keys(NEW_ROWS), "npcs", "qualities"]);

/**
 * @param {object|undefined} indexed Form rows keyed "0", "1"…
 * @returns {object[]} In order.
 */
const rowsOf = (indexed) => Object.entries(indexed ?? {}).sort(([a], [b]) => Number(a) - Number(b)).map(([, row]) => row);

/** A count the GC may leave blank to take it from the agent's sheet: null when blank. */
const wholeOrBlank = (value) => {
	const count = parseDc(value);
	return count === null ? null : Math.max(0, count);
};

/**
 * A review in force, as the ledger shows it (p406): the Caliber it holds picks to, the Accomplishment penalty, and the
 * objectives the team still has to meet in a row.
 * @param {number} caliber The mission's.
 * @returns {string} "" when the team isn't under review.
 */
function reviewText(caliber) {
	const review = currentReview();
	if (!review.dice) return "";
	const penalty = reviewAccomplishment(review.dice);
	return t("spycraft.mission.reviewText", {
		dice: review.dice, caliber: caliberNumeral(reviewCaliber(Math.max(caliber, REVIEW_CALIBER_FLOOR), review.dice)),
		modifier: signed(penalty.modifier), error: penalty.error, streak: review.streak
	});
}

/**
 * The GC's mission ledger (p428–442): design the mission's base XP reward as
 * the book's five steps do, keep it under 750 a scene, charge exposure as it
 * happens, and pay each agent out at the end. Drag NPCs onto it to add them.
 */
export class MissionLedger extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-mission-ledger`,
		classes: ["spycraft", "spycraft-ledger"],
		tag: "form",
		window: { title: "spycraft.mission.appTitle", icon: "fa-solid fa-book-journal-whills", resizable: true },
		position: { width: 820, height: 820 },
		form: { handler: MissionLedger.#onChange, submitOnChange: true, closeOnSubmit: false },
		actions: {
			addRow: MissionLedger.#onAddRow,
			deleteRow: MissionLedger.#onDeleteRow,
			addQuality: MissionLedger.#onAddQuality,
			exposure: MissionLedger.#onExposure,
			award: MissionLedger.#onAward,
			clear: MissionLedger.#onClear,
			openNpc: MissionLedger.#onOpenNpc,
			endReview: () => endReview(),
			placeDevice: MissionLedger.#onPlaceDevice,
			bringReserve: MissionLedger.#onBringReserve,
			postCrucial: (_event, target) => postCrucialTask(Number(target.closest("[data-index]")?.dataset.index)),
			addBundlePick: MissionLedger.#onAddBundlePick,
			addBundleCommon: MissionLedger.#onAddBundleCommon,
			removeBundleEntry: (_event, target) => removeBundleEntry(target.dataset.id),
			openIntelPhase: () => IntelPhaseApp.open()
		}
	};

	static PARTS = {
		main: { template: templatePath("apps/mission-ledger.hbs"), scrollable: [""] }
	};

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const ledger = currentMission();
		const totals = missionTotals(ledger, { projected: true });
		const sceneOptions = Object.fromEntries(Array.from({ length: Math.max(1, ledger.scenes) }, (_, index) => [index + 1, index + 1]));
		const season = new Set(seasonCampaign().qualities);
		const inMission = new Set(ledger.qualities.map((entry) => entry.key));

		return Object.assign(context, {
			ledger,
			sceneOptions,
			caliber: caliberNumeral(totals.caliber),
			threatLevel: totals.threat.value,
			// How the XP is handed out (p442): splitting shows each one's share, and both but the lump sum pay only those beaten or met.
			distributionOptions: Object.fromEntries(XP_DISTRIBUTIONS.map((key) => [key, `spycraft.mission.distributions.${key}`])),
			split: ledger.distribution === "split",
			tracksDone: ledger.distribution !== "lump",
			earned: totals.distributed.earned,
			npcs: liveNpcs(ledger).map((npc, index) => ({ ...npc, index, done: Boolean(npc.done), share: npc.share ?? "", shareXp: totals.distributed.shares.npcs[index] })),
			objectiveTypes: Object.fromEntries(OBJECTIVE_TYPES.map((key) => [key, `spycraft.mission.objectiveTypes.${key}`])),
			gradeOptions: Object.fromEntries(OBJECTIVE_GRADES.map((grade) => [grade, caliberNumeral(grade)])),
			objectives: ledger.objectives.map((objective, index) => ({
				...objective, index, xp: objectiveGrade(objective.grade) * OBJECTIVE_XP_PER_GRADE,
				done: Boolean(objective.done), share: objective.share ?? "", shareXp: totals.distributed.shares.objectives[index],
				// Table 7.6's crucial skill check posts its task from here (p433; M125).
				crucial: objective.type === "crucialSkillCheck"
			})),
			// The Mission Design worksheet's scene list and reserve events (p432; M125).
			sceneList: ledger.sceneList.map((entry, index) => ({ ...entry, index, number: index + 1 })),
			reserveEvents: ledger.reserveEvents.map((entry, index) => ({ ...entry, index })),
			eventOptions: Object.fromEntries(EVENT_KEYS.map((key) => [key, `spycraft.events.names.${key}`])),
			timingOptions: Object.fromEntries(RESERVE_TIMINGS.map((key) => [key, `spycraft.mission.design.timings.${key}`])),
			exposure: EXPOSURE_OBJECTIVES.map((key) => ({
				key,
				label: t(`spycraft.mission.exposure.${key}`),
				xp: signed(EXPOSURE[key].xp),
				recommended: Boolean(EXPOSURE[key].recommended),
				checked: ledger.exposure.includes(key)
			})),
			gearOptions: Object.fromEntries(Object.entries(GEAR_RESTRICTIONS).map(([key, xp]) => [key, `${t(`spycraft.mission.gearRestrictions.${key}`)} (+${xp})`])),
			gearRestrictions: ledger.gearRestrictions.map((entry, index) => {
				const effect = RESTRICTION_EFFECTS[entry.key] ?? {};
				// The GC names the category of each pick a GC's-choice restriction takes, and lists the 12 weapons or Mechanisms (p439).
				const picks = effect.by === "gc" ? Array.from({ length: effect.picks }, (_, pick) => entry.categories?.[pick] ?? "") : [];
				const names = entry.options ?? [];
				return {
					...entry, index, picks,
					options: effect.options ? { text: names.join("; "), count: t("spycraft.mission.optionsOf", { count: names.length, max: RESTRICTED_OPTIONS }) } : null,
					xp: signed(complicationXp(GEAR_RESTRICTIONS[entry.key] ?? 0, entry.ignored))
				};
			}),
			categoryOptions: [{ value: "", label: t("spycraft.mission.playerPick") }, ...categoryOptions()],
			review: reviewText(totals.caliber),
			deviceOptions: Object.entries(SECURITY_DEVICES).flatMap(([group, devices]) => Object.keys(devices).map((key) => ({
				value: key, label: t(`spycraft.mission.devices.${key}`), group: t(`spycraft.mission.deviceGroups.${group}`)
			}))),
			security: ledger.security.map((entry, index) => {
				const device = deviceNumbers(entry.key, entry.pr, { dice: entry.dice });
				const numbers = [
					device?.open != null ? t("spycraft.mission.openDc", { dc: device.open }) : "",
					device?.save ? t("spycraft.mission.damageSave", { bonus: signed(device.save) }) : "",
					device?.awareness ? t("spycraft.mission.awareness", { bonus: signed(device.awareness) }) : "",
					device?.detect != null ? t("spycraft.mission.detectDc", { dc: device.detect }) : "",
					device?.disable != null ? t("spycraft.mission.disableDc", { dc: device.disable }) : ""
				].filter(Boolean).join(" · ");
				return {
					...entry,
					index,
					perDie: Boolean(SECURITY_DEVICES.traps[entry.key]?.perDie),
					numbers,
					xp: signed(complicationXp(device?.xp ?? 0, entry.ignored))
				};
			}),
			timeLimit: ledger.timeLimit,
			qualities: [
				...[...season].map((key) => ({ key, name: qualityName(key), xp: signed(CAMPAIGN_QUALITIES[key].xp), how: t("spycraft.mission.qualitySeason"), season: true })),
				...ledger.qualities.map((entry, index) => ({
					...entry,
					index,
					name: qualityName(entry.key),
					xp: entry.scripted ? signed(CAMPAIGN_QUALITIES[entry.key]?.xp ?? 0) : signed(0),
					how: t(entry.scripted ? "spycraft.mission.qualityScripted" : "spycraft.mission.qualityInPlay")
				}))
			],
			qualityOptions: Object.keys(CAMPAIGN_QUALITIES)
				.filter((key) => !CAMPAIGN_QUALITIES[key].seasons && !season.has(key) && !inMission.has(key))
				.map((key) => ({ value: key, label: `${qualityName(key)} (${signed(CAMPAIGN_QUALITIES[key].xp)} XP${CAMPAIGN_QUALITIES[key].gcDice ? `, ${t("spycraft.campaign.gcDice", { count: CAMPAIGN_QUALITIES[key].gcDice })}` : ""})` }))
				.sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang)),
			// The mission bundle (p431): the items the GC drops here, offered and handed out in the Intel Phase window.
			bundle: bundleContext(ledger.bundle, { missionCaliber: totals.caliber }),
			caliberOptions: CALIBERS.map((caliber) => ({ value: caliber, label: caliberNumeral(caliber) })),
			bundleCaliber: totals.caliber,
			parts: [
				{ label: t("spycraft.mission.parts.npcs"), value: signed(totals.xp.npcs) },
				{ label: t("spycraft.mission.parts.objectives"), value: signed(totals.xp.objectives) },
				...Object.entries(totals.xp.complications).filter(([, value]) => value)
					.map(([key, value]) => ({ label: t(`spycraft.mission.parts.${key}`), value: signed(value) })),
				// A bundle the team hasn't accepted yet costs what it would (p219).
				...(totals.xp.bundle ? [{
					label: t(ledger.bundle.status === "accepted" ? "spycraft.mission.parts.bundle" : "spycraft.bundle.partProjected"),
					value: signed(totals.xp.bundle)
				}] : [])
			],
			base: totals.xp.total,
			sceneTotals: Object.entries(totals.xp.scenes).map(([scene, xp]) => ({ scene, xp, over: xp > SCENE_XP_LIMIT })),
			warnings: [
				...totals.xp.warnings.overScenes.map(({ scene, xp }) => t("spycraft.mission.warnings.overScene", { scene, xp, limit: SCENE_XP_LIMIT })),
				...(totals.xp.warnings.overAverage ? [t("spycraft.mission.warnings.overAverage", { limit: SCENE_XP_LIMIT })] : []),
				...(totals.xp.warnings.secondary ? [t("spycraft.mission.warnings.secondary")] : []),
				...(totals.xp.warnings.gearRestrictions ? [t("spycraft.mission.warnings.gearRestrictions")] : [])
			],
			accomplishmentOptions: Object.fromEntries(Object.keys(ACCOMPLISHMENT).map((key) => [key, `spycraft.mission.accomplishment.${key}`])),
			accomplishmentHint: t("spycraft.mission.accomplishmentHint", { dc: accomplishmentDc(totals.threat.value) }),
			agents: totals.agents.map(({ actor, own, xp, reward }) => ({
				id: actor.id,
				name: actor.name,
				img: actor.img,
				careerLevel: actor.system.careerLevel,
				awarded: actor.system.actionDice.awarded,
				multiplier: xp.multiplier,
				bonus: xp.bonus,
				subplotsXp: xp.subplots,
				// Blank takes the count from the agent's Dossier (subplotCounts); the placeholder shows it.
				active: own.active ?? "",
				completed: own.completed ?? "",
				sheetSubplots: subplotCounts(actor.system.subplotEntries),
				adjustment: own.adjustment ?? 0,
				accomplishment: own.accomplishment ?? "none",
				total: xp.total.toLocaleString(game.i18n.lang),
				reward: formatReward(reward.key, reward.total),
				exposure: (own.exposure ?? []).map((entry) => t(`spycraft.mission.infractions.${entry.group}.${entry.key}`)).join("; ")
			}))
		});
	}

	/** @override */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		// NPCs dragged in from the sidebar or a compendium join the antagonists.
		this.element.addEventListener("dragover", (event) => event.preventDefault());
		this.element.addEventListener("drop", (event) => this.#onDrop(event));
	}

	/**
	 * Add a bundle pick with no item chosen yet, at the Caliber picked beside the button.
	 * @this {MissionLedger}
	 */
	static #onAddBundlePick() {
		const caliber = Number(this.element.querySelector("[data-new-bundle-caliber]")?.value) || 1;
		return addBundleEntry("pick", { caliber });
	}

	/**
	 * Add a Common Item to the bundle, by the name typed beside the button.
	 * @this {MissionLedger}
	 */
	static #onAddBundleCommon() {
		const input = this.element.querySelector("[data-new-bundle-common]");
		return addBundleEntry("common", { name: String(input?.value ?? "").trim() });
	}

	/** @param {DragEvent} event */
	async #onDrop(event) {
		const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
		// Gear dropped on the bundle joins it, or fills the pick it was dropped on (p431).
		const bundleZone = event.target.closest?.("[data-bundle-drop]");
		if (data?.type === "Item" && data.uuid && bundleZone) {
			event.preventDefault();
			const into = event.target.closest?.("[data-bundle-entry]")?.dataset.bundleEntry ?? "";
			await addBundleItem(await fromUuid(data.uuid), into);
			return;
		}
		// A weapon or Mechanism dropped on a restricted-options row joins the GC's list (p439).
		const row = event.target.closest?.("[data-restriction]");
		if (data?.type === "Item" && data.uuid && row) {
			event.preventDefault();
			const item = await fromUuid(data.uuid);
			const index = Number(row.dataset.restriction);
			if (!item?.name) return;
			await changeMission((ledger) => {
				const entry = ledger.gearRestrictions[index];
				if (!entry) return;
				entry.options = [...new Set([...(entry.options ?? []), item.name])].slice(0, RESTRICTED_OPTIONS);
			});
			return;
		}
		if (data?.type !== "Actor" || !data.uuid) return;
		event.preventDefault();
		const actor = await fromUuid(data.uuid);
		// An agent no player owns is a 'full' special NPC (p454).
		if (actor?.type !== "npc" && !isFullSpecialNpc(actor)) return ui.notifications.warn(t("spycraft.mission.onlyNpcs"));
		await addNpc(actor);
	}

	/**
	 * Save whatever changed in the form.
	 * @this {MissionLedger}
	 * @param {SubmitEvent} _event
	 * @param {HTMLFormElement} _form
	 * @param {FormDataExtended} formData
	 */
	static async #onChange(_event, _form, formData) {
		if (!game.user.isGM) return;
		const data = foundry.utils.expandObject(formData.object);
		await changeMission((ledger) => MissionLedger.#applyForm(ledger, data));
	}

	/**
	 * Copy the form's fields onto the ledger.
	 * @param {import("../rules/mission.js").Ledger} ledger Changed in place.
	 * @param {object} data The form's data, expanded.
	 */
	static #applyForm(ledger, data) {
		ledger.name = String(data.name ?? "").trim();
		ledger.scenes = wholeNumber(data.scenes, { min: 1 });
		ledger.dramaticScenes = wholeNumber(data.dramaticScenes);
		ledger.triumph = Boolean(data.triumph);
		if (XP_DISTRIBUTIONS.includes(data.distribution)) ledger.distribution = data.distribution;
		const merge = (list, rows) => list.map((entry, index) => ({ ...entry, ...(rows[index] ?? {}) }));
		// The worksheet's own fields (p428–432; M125).
		if ("plot" in data) ledger.plot = String(data.plot ?? "");
		if ("motivation" in data) ledger.motivation = String(data.motivation ?? "");
		ledger.sceneList = merge(ledger.sceneList, rowsOf(data.sceneList)).map(sceneEntry);
		ledger.reserveEvents = merge(ledger.reserveEvents, rowsOf(data.reserveEvents)).map(reserveEntry);
		// Beaten or met, and a share the GC set when the reward is split (p442); only the fields the form shows change.
		const progress = (entry, row = {}) => ({
			done: "done" in row ? Boolean(row.done) : Boolean(entry.done),
			share: "share" in row ? wholeOrBlank(row.share) : (entry.share ?? null)
		});
		const npcRows = rowsOf(data.npcs);
		const objectiveRows = rowsOf(data.objectives);
		ledger.npcs = merge(ledger.npcs, npcRows).map((npc, index) => ({ ...npc, scene: wholeNumber(npc.scene, { min: 1 }), ...progress(ledger.npcs[index], npcRows[index]) }));
		ledger.objectives = merge(ledger.objectives, objectiveRows).map((objective, index) => ({
			...objective, ...progress(ledger.objectives[index], objectiveRows[index]),
			grade: objectiveGrade(objective.grade), scene: wholeNumber(objective.scene, { min: 1 }),
			critical: Boolean(objective.critical), secondary: Boolean(objective.secondary), label: String(objective.label ?? ""),
			failed: "failed" in (objectiveRows[index] ?? {}) ? Boolean(objectiveRows[index].failed) : Boolean(ledger.objectives[index]?.failed),
			// Told to the team, so the Intel Phase window shows it to the players (module/rules/mission.js briefedObjectives).
			briefed: "briefed" in (objectiveRows[index] ?? {}) ? Boolean(objectiveRows[index].briefed) : Boolean(ledger.objectives[index]?.briefed)
		}));
		ledger.exposure = Object.entries(data.exposure ?? {}).filter(([, on]) => on).map(([key]) => key);
		ledger.gearRestrictions = merge(ledger.gearRestrictions, rowsOf(data.gearRestrictions)).map((entry) => ({
			...entry,
			ignored: Boolean(entry.ignored),
			categories: rowsOf(entry.categories).map((letter) => (CATEGORY_LETTERS.includes(letter) ? letter : "")),
			options: (typeof entry.options === "string" ? entry.options.split(/[;\n]/) : entry.options ?? []).map((name) => String(name).trim()).filter(Boolean)
				.slice(0, RESTRICTED_OPTIONS)
		}));
		ledger.security = merge(ledger.security, rowsOf(data.security)).map((entry) => ({
			...entry, pr: wholeNumber(entry.pr), dice: wholeNumber(entry.dice, { min: 1 }), scene: wholeNumber(entry.scene, { min: 1 }), ignored: Boolean(entry.ignored)
		}));
		ledger.timeLimit = data.timeLimit?.on ? { scene: wholeNumber(data.timeLimit.scene, { min: 1 }), ignored: Boolean(data.timeLimit.ignored) } : null;
		for (const [id, row] of Object.entries(data.agents ?? {})) {
			ledger.agents[id] = {
				...(ledger.agents[id] ?? {}),
				accomplishment: Object.hasOwn(ACCOMPLISHMENT, row.accomplishment) ? row.accomplishment : "none",
				active: wholeOrBlank(row.active),
				completed: wholeOrBlank(row.completed),
				adjustment: Math.trunc(Number(row.adjustment)) || 0
			};
		}
	}

	static async #onAddRow(_event, target) {
		const list = target.dataset.list;
		if (!NEW_ROWS[list]) return;
		await changeMission((ledger) => ledger[list].push(NEW_ROWS[list]()));
	}

	static async #onDeleteRow(_event, target) {
		const list = target.dataset.list;
		const index = Number(target.closest("[data-index]")?.dataset.index);
		if (!ROW_LISTS.includes(list) || !Number.isInteger(index)) return;
		await changeMission((ledger) => {
			ledger[list] = ledger[list].filter((_, other) => other !== index);
		});
	}

	/** Script a quality into the mission, or add it in play for its GC dice (p400, p437). */
	static async #onAddQuality(_event, target) {
		const key = this.element.querySelector("[data-new-quality]")?.value;
		if (key) await addMissionQuality(key, target.dataset.how !== "play");
	}

	static async #onExposure(_event, target) {
		const actor = game.actors.get(target.closest("[data-actor-id]")?.dataset.actorId);
		if (!actor) return;
		const groups = exposureChoices(currentMission());
		const form = await formDialog("exposure", { groups, name: actor.name }, t("spycraft.mission.exposureTitle", { name: actor.name }), {
			label: t("spycraft.mission.charge"), icon: "fa-solid fa-user-secret", okIcon: "fa-solid fa-user-secret"
		});
		const [group, key] = String(form?.infraction ?? "").split(".");
		if (group && key) await chargeExposure(actor, group, key, Boolean(form.preventing));
	}

	static async #onAward() {
		await awardMission();
	}

	/** Start the ledger again without paying anything out. Bundle gear comes back first, while the ledger says who has it. */
	static async #onClear() {
		const confirmed = await spycraftDialog.confirm({
			window: { title: t("spycraft.mission.clear") },
			content: `<p>${t("spycraft.mission.clearConfirm")}</p>`
		}, this);
		if (!confirmed) return;
		await reclaimBundle();
		await saveMission(emptyMission());
	}

	/** Place a ledger row's security device on the map (Table 7.9). */
	static async #onPlaceDevice(_event, target) {
		const entry = currentMission().security[Number(target.closest("[data-index]")?.dataset.index)];
		if (entry) await placeDevice({ key: entry.key, pr: entry.pr, dice: entry.dice });
	}

	/** Bring a reserve event now (p432): the event's own dialog, as the GC Toolkit opens it. */
	static async #onBringReserve(_event, target) {
		const entry = currentMission().reserveEvents[Number(target.closest("[data-index]")?.dataset.index)];
		if (entry?.event) await promptEvent(entry.event);
	}

	static async #onOpenNpc(_event, target) {
		const uuid = target.closest("[data-uuid]")?.dataset.uuid;
		(await fromUuid(uuid))?.sheet?.render(true);
	}
}
