import { formDialog } from "../actions/check.js";
import { RATINGS } from "../rules/organizations.js";
import {
	advantageEntry,
	canTwist,
	conflictAction,
	conflictList,
	controlsSide,
	durationLabel,
	flatBonus,
	getConflict,
	groupPairs,
	helperRolls,
	promptStatus,
	readRoll,
	rollForHelper,
	rollForPrompt,
	rollForSide,
	sideCheck,
	sideHelpers,
	sideModifiers,
	sideName,
	sideRoller,
	sideStrategies,
	startConflict,
	suggestedLead
} from "../actions/conflict.js";
import { checkTitle, signed, t } from "../i18n.js";
import { PURSUITS, PURSUIT_TYPES } from "../rules/conflict-play.js";
import { findStrategy } from "../rules/conflict-strategies.js";
import {
	ACCESS,
	APPROACHES,
	CHASE_DISTANCE,
	CHASE_MODES,
	CONFLICT_KEYS,
	CONFLICT_TYPES,
	INTERROGATION_MODIFIERS,
	INTERROGATION_RISK,
	LEAD_MAX,
	MANHUNT_MODIFIERS,
	MANHUNT_RADIUS,
	PUBLICITY,
	ROLES,
	ROOM_GRADES,
	chaseDistance,
	chaseSpeed,
	crisisCheck,
	offeredAdvantages,
	otherSide,
	publicityLimit,
	roleOf,
	roomChoices,
	sideOf,
	splintered
} from "../rules/conflicts.js";
import { CONFLICT_HOOK } from "../settings.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { SingletonApp } from "./SingletonApp.js";

/** Conflicts whose sides' organizations matter: their Strategies or the Prey's Security ask for Ratings. */
const ORG_TYPES = Object.freeze(["infiltration", "manhunt", "seduction"]);

/** Conflicts where cover identities can be shredded or faded (p372, p379, p387). */
const COVER_TYPES = Object.freeze(["brainwashing", "infiltration", "manhunt"]);

/** The roles for a second, third and fourth hunting group in a chain or a hunt (p366, p385). */
const HUNTER_ROLES = Object.freeze(["predator2", "predator3", "predator4"]);

/**
 * Choices for a select, localized under a prefix.
 * @param {string[]} keys
 * @param {string} prefix
 */
const choices = (keys, prefix) => keys.map((key) => ({ value: key, label: t(`${prefix}.${key}`) }));

/**
 * A field of the setup or a side, for the template to draw.
 * @param {string} path  Where it lives in the conflict.
 * @param {string} kind  "number", "select", "checkbox", "text" or "list".
 * @param {*} value
 * @param {object} [extra] label, options, hint.
 */
const field = (path, kind, value, extra = {}) => ({
	path, kind, value: value ?? "", label: t(`spycraft.conflict.fields.${extra.name ?? path.split(".").at(-1)}`), ...extra,
	[kind]: true
});

/**
 * The type's own setup fields.
 * @param {object} conflict
 * @returns {object[]}
 */
function setupFields(conflict) {
	const setup = conflict.setup;
	const s = (key) => `setup.${key}`;
	switch (conflict.type) {
		case "chase":
			return [
				// A chase may run alongside a combat, in step with its rounds (p367).
				field("combat", "select", conflict.combat ?? "", {
					options: [
						{ value: "", label: t("spycraft.conflict.noCombat") },
						...game.combats.filter((combat) => combat.started).map((combat) => ({ value: combat.id, label: combat.scene?.name ?? combat.id }))
					]
				}),
				field(s("room"), "select", setup.room, { options: choices(ROOM_GRADES, "spycraft.conflict.room") }),
				field(s("ships"), "checkbox", setup.ships),
				field(s("smash.side"), "select", setup.smash?.side ?? "", {
					name: "smashSide",
					options: [{ value: "", label: t("spycraft.conflict.nobody") }, ...["a", "b"].map((side) => ({ value: side, label: conflict.sides[side].label }))]
				}),
				field(s("smash.points"), "number", setup.smash?.points ?? 0, { name: "smashPoints" })
			];
		case "brainwashing":
			return [field(s("approach"), "select", setup.approach, { options: choices(Object.keys(APPROACHES.brainwashing), "spycraft.conflict.approaches") })];
		case "hacking":
			return [
				field(s("access"), "select", setup.access, { options: choices(ACCESS, "spycraft.conflict.access") }),
				field(s("security"), "number", setup.security),
				field(s("priorBackDoor"), "number", setup.priorBackDoor, { nullable: true }),
				field(s("silhouettes"), "number", setup.silhouettes),
				field(s("backDoor"), "number", setup.backDoor, { nullable: true })
			];
		case "infiltration":
			return [
				field(s("approach"), "select", setup.approach, { options: choices(Object.keys(APPROACHES.infiltration), "spycraft.conflict.approaches") }),
				field(s("contactMinutes"), "number", setup.contactMinutes)
			];
		case "interrogation":
			return [
				field(s("force"), "select", setup.force, { options: choices(["mental", "physical"], "spycraft.conflict.force") }),
				field(s("risk"), "select", setup.risk, { options: choices(Object.keys(INTERROGATION_RISK), "spycraft.conflict.risk") }),
				field(s("repeat"), "checkbox", setup.repeat),
				...["situation", "hope", "duress", "incentive"].map((group) =>
					field(s(group), "select", setup[group], { options: choices(Object.keys(INTERROGATION_MODIFIERS[group]), `spycraft.conflict.${group}`) })),
				field(s("moneyDoublings"), "number", setup.moneyDoublings),
				field(s("clues"), "number", setup.clues)
			];
		case "manhunt":
			return [
				field(s("radius"), "select", setup.radius, { options: choices(Object.keys(MANHUNT_RADIUS), "spycraft.conflict.radius") }),
				field(s("authority"), "select", setup.authority, { options: choices(Object.keys(PUBLICITY.authority), "spycraft.conflict.authority") }),
				field(s("notoriety"), "select", setup.notoriety, { options: choices(Object.keys(PUBLICITY.notoriety), "spycraft.conflict.notoriety") }),
				field(s("publicity"), "number", setup.publicity),
				field(s("clues"), "number", setup.clues),
				field(s("fakeOuts"), "number", setup.fakeOuts),
				...Object.keys(MANHUNT_MODIFIERS).map((key) =>
					field(s(`modifiers.${key}`), MANHUNT_MODIFIERS[key].per ? "number" : "checkbox", setup.modifiers?.[key] ?? 0, {
						name: key, label: t(`spycraft.conflict.modifiers.${key}`), count: true
					}))
			];
		default:
			return [];
	}
}

/**
 * A side's own fields.
 * @param {object} conflict
 * @param {string} key
 * @returns {object[]}
 */
function sideFields(conflict, key) {
	const side = conflict.sides[key];
	const p = (path) => `sides.${key}.${path}`;
	// Only characters roll; a vehicle's driver rolls for it (p366), and an organization never does (p391).
	const rollers = side.actors.map((uuid) => fromUuidSync(uuid)).filter((actor) => actor?.system?.isCharacter)
		.map((actor) => ({ value: actor.uuid, label: actor.name }));
	const fields = [
		field(p("label"), "text", side.label),
		field(p("roller"), "select", side.roller, { options: [{ value: "", label: t("spycraft.conflict.flatSide") }, ...rollers] }),
		field(p("bonus"), "number", side.bonus, { hint: t("spycraft.conflict.fields.bonusHint") })
	];
	// The side's other characters help its leader with a cooperative check (p93, p365).
	const helpers = rollers.filter((option) => option.value !== side.roller);
	if (helpers.length) {
		fields.push(field(p("helpers"), "multi", "", {
			options: helpers.map((option) => ({ ...option, selected: (side.helpers ?? []).includes(option.value) })),
			hint: t("spycraft.conflict.fields.helpersHint")
		}));
	}
	fields.push(field(p("reserve"), "number", side.reserve ?? 0, { hint: t("spycraft.conflict.fields.reserveHint") }));
	if (conflict.type === "chase") {
		fields.push(
			field(p("stats.acceleration"), "number", side.stats.acceleration, { nullable: true }),
			field(p("stats.turning"), "number", side.stats.turning, { nullable: true }),
			field(p("stats.top"), "number", side.stats.top, { nullable: true }),
			field(p("stats.chaseClass"), "select", side.stats.chaseClass, { options: choices(Object.keys(CHASE_DISTANCE), "spycraft.conflict.chaseClasses") }),
			field(p("stats.mode"), "select", side.stats.mode, { options: choices(Object.keys(CHASE_MODES), "spycraft.conflict.modes") })
		);
	}
	if (conflict.type === "hacking") {
		fields.push(
			field(p("stats.computer"), "number", side.stats.computer, { nullable: true }),
			field(p("software.trace"), "number", side.software?.trace ?? 0, { name: "trace" }),
			field(p("software.probe"), "number", side.software?.probe ?? 0, { name: "probe" })
		);
	}
	if (COVER_TYPES.includes(conflict.type)) fields.push(field(p("covers"), "list", (side.covers ?? []).join(", ")));
	if (ORG_TYPES.includes(conflict.type)) {
		for (const rating of RATINGS) fields.push(field(p(`org.${rating}`), "number", side.org?.[rating], { nullable: true, name: rating }));
	}
	return fields;
}

/**
 * Read a field's input as the value to store.
 * @param {HTMLInputElement|HTMLSelectElement} input
 * @returns {*}
 */
function inputValue(input) {
	const kind = input.dataset.kind;
	if (kind === "checkbox") return input.dataset.count ? (input.checked ? 1 : 0) : input.checked;
	if (kind === "number") {
		if (input.value.trim() === "") return input.dataset.nullable ? null : 0;
		const value = Math.trunc(Number(input.value));
		return Number.isFinite(value) ? value : 0;
	}
	if (kind === "list") return input.value.split(/[,\s]+/).map((part) => Math.trunc(Number(part))).filter((value) => Number.isFinite(value) && value > 0);
	if (kind === "multi") return [...input.selectedOptions].map((option) => option.value);
	if (kind === "select" && input.value === "" && input.dataset.path.endsWith("smash.side")) return null;
	return input.value;
}

/**
 * The window for running Dramatic Conflicts (p365–390): each conflict's
 * Lead and round, the sides' secret Strategies, their rolls, and the
 * Advantages and checks that follow. Everyone can open it; each user only
 * acts for the sides they control, and the GM runs the rounds.
 */
export class ConflictTracker extends SingletonApp {
	static DEFAULT_OPTIONS = {
		id: `${SYSTEM_ID}-conflicts`,
		classes: ["spycraft", "spycraft-conflicts"],
		tag: "section",
		window: { title: "spycraft.conflict.appTitle", icon: "fa-solid fa-chess-knight", resizable: true },
		position: { width: 640, height: "auto" },
		actions: {
			select: ConflictTracker.#onSelect,
			newConflict: ConflictTracker.#onNew,
			pick: ConflictTracker.#onPick,
			reveal: ConflictTracker.#onSimple,
			resolve: ConflictTracker.#onSimple,
			rollOff: ConflictTracker.#onSimple,
			resolvePrompts: ConflictTracker.#onSimple,
			nextRound: ConflictTracker.#onSimple,
			useSuggestedLead: ConflictTracker.#onSimple,
			startChase: ConflictTracker.#onSimple,
			groupReveal: ConflictTracker.#onSimple,
			groupResolve: ConflictTracker.#onSimple,
			groupNext: ConflictTracker.#onSimple,
			roll: ConflictTracker.#onRoll,
			helperRoll: ConflictTracker.#onHelperRoll,
			demandFavor: ConflictTracker.#onDemandFavor,
			settleChange: ConflictTracker.#onSettleChange,
			promptRoll: ConflictTracker.#onPromptRoll,
			promptSkip: ConflictTracker.#onPromptSkip,
			promptSet: ConflictTracker.#onPromptSet,
			applyAdvantages: ConflictTracker.#onApplyAdvantages,
			lead: ConflictTracker.#onLead,
			concede: ConflictTracker.#onConcede,
			end: ConflictTracker.#onEnd,
			delete: ConflictTracker.#onDelete
		}
	};

	static PARTS = {
		main: { template: templatePath("apps/conflict-tracker.hbs") }
	};

	/** The conflict on show. */
	selected = null;

	/**
	 * @param {object[]} list conflictList()
	 * @returns {object|null} The conflict on show, or the first.
	 */
	#chosen(list) {
		const chosen = list.find((entry) => entry.id === this.selected) ?? list[0] ?? null;
		this.selected = chosen?.id ?? null;
		return chosen;
	}

	/**
	 * Open the window on a conflict.
	 * @param {string} [id]
	 */
	static show(id) {
		const app = this.instance ?? new this();
		if (id) app.selected = id;
		return app.render({ force: true });
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		const list = conflictList();
		const conflict = this.#chosen(list);
		const isGM = game.user.isGM;
		return Object.assign(context, {
			isGM,
			tabs: list.map((entry) => ({
				id: entry.id, name: entry.name, type: t(`spycraft.conflict.types.${entry.type}`), active: entry.id === conflict?.id, ended: entry.status === "ended",
				pair: entry.group ? t("spycraft.conflict.pairOf", { order: (entry.group.order ?? 0) + 1, size: entry.group.size ?? 1 }) : ""
			})),
			conflict: conflict ? this.#conflictContext(conflict) : null
		});
	}

	/**
	 * @param {object} conflict
	 * @returns {object}
	 */
	#conflictContext(conflict) {
		const isGM = game.user.isGM;
		const active = conflict.status === "active";
		const step = conflict.step;
		const sides = ROLES.map((role) => this.#sideContext(conflict, sideOf(conflict, role)));
		const winner = conflict.outcome?.winner;
		const suggestion = suggestedLead(conflict);
		// A chain or several hunters run each step for every pair at once (p366, p385).
		const grouped = Boolean(conflict.group);
		const allPairs = grouped ? groupPairs(conflict) : [];
		const pairs = allPairs.filter((pair) => pair.status === "active");
		const context = {
			id: conflict.id,
			name: conflict.name,
			type: t(`spycraft.conflict.types.${conflict.type}`),
			page: CONFLICT_TYPES[conflict.type].page,
			active,
			round: conflict.round,
			step: t(`spycraft.conflict.steps.${step}`),
			lead: conflict.lead,
			track: Array.from({ length: LEAD_MAX + 1 }, (_, index) => ({ value: index, here: index === Math.max(0, Math.min(LEAD_MAX, conflict.lead)) })),
			duration: durationLabel(conflict.duration),
			elapsed: durationLabel(conflict.elapsed),
			paused: conflict.paused,
			sides,
			setupFields: setupFields(conflict),
			info: this.#infoLines(conflict),
			ended: !active,
			winnerText: !active ? (conflict.winner === "none" ? t("spycraft.conflict.noWinner") : t("spycraft.conflict.won", { name: sideName(conflict, conflict.winner) })) : "",
			canReveal: isGM && active && step === "choose" && conflict.picked.a && conflict.picked.b,
			isChoose: active && step === "choose" && !grouped,
			isRoll: active && step === "roll",
			canResolve: isGM && active && step === "roll" && !grouped,
			needsRollOff: isGM && active && step === "roll" && this.#tied(conflict),
			isAdvantages: active && step === "advantages",
			isPrompts: active && step === "prompts",
			canNext: isGM && active && ["outside", "paused"].includes(step) && !grouped,
			group: grouped ? {
				name: conflict.group.name,
				order: t(`spycraft.conflict.pursuitOrder.${conflict.group.kind}`),
				pairs: allPairs.map((pair) => ({ id: pair.id, name: pair.name, lead: pair.lead, step: t(`spycraft.conflict.steps.${pair.step}`), here: pair.id === conflict.id })),
				canReveal: isGM && active && pairs.every((pair) => pair.step === "choose" && pair.picked.a && pair.picked.b),
				isChoose: active && step === "choose",
				canResolve: isGM && active && pairs.some((pair) => pair.step === "roll") && pairs.every((pair) => pair.step !== "choose"),
				canNext: isGM && active && pairs.every((pair) => ["outside", "paused"].includes(pair.step))
			} : null,
			combat: conflict.combat ? t("spycraft.conflict.info.combat") : "",
			changes: (conflict.changes ?? []).filter((entry) => !entry.status).map((entry) => ({ id: entry.id, text: entry.text })),
			isPaused: step === "paused",
			suggested: isGM && active && conflict.round === 1 && step === "choose" && suggestion.lead !== conflict.lead ? suggestion.lead : null,
			impervious: Boolean(suggestion.impervious),
			canChase: isGM && active && conflict.type === "manhunt" && (conflict.applied?.choices?.chase ?? 0) > 0,
			endOptions: [
				{ value: "a", label: conflict.sides.a.label },
				{ value: "b", label: conflict.sides.b.label },
				{ value: "none", label: t("spycraft.conflict.nobody") }
			]
		};
		if (conflict.outcome) {
			context.outcome = t("spycraft.conflict.wonRound", { name: sideName(conflict, winner), margin: conflict.outcome.margin });
			context.advantageCount = conflict.outcome.advantages;
			if (context.isAdvantages && controlsSide(conflict, winner)) {
				const strategy = findStrategy(conflict.type, conflict.strategies[winner]);
				const offered = offeredAdvantages(conflict.type, strategy, roleOf(conflict, winner));
				context.picker = offered.map((key) => ({ key, ...advantageEntry(conflict.type, key, 1) }));
				context.smash = conflict.type === "chase" && conflict.setup.smash?.side === winner && conflict.setup.smash.points > 0;
				if (conflict.type === "chase") {
					const loser = otherSide(winner);
					// Room: the grade to leave the chase in, checked against the picks when applied (p369).
					if (offered.includes("room")) context.roomOptions = choices(roomChoices(conflict.setup.room, 3), "spycraft.conflict.room");
					// Lead: extra points may come off the opponent's Smash (p369).
					if (offered.includes("lead") && conflict.setup.smash?.side === loser) context.smashInstead = conflict.setup.smash.points;
					// Impact: the opponent the winner strikes (p369).
					if (offered.includes("impact")) {
						context.impactOptions = conflict.sides[loser].actors.map((uuid) => fromUuidSync(uuid))
							.filter((actor) => actor && actor.type !== "organization").map((actor) => ({ value: actor.uuid, label: actor.name }));
					}
				}
			}
		}
		if (conflict.applied) {
			context.applied = Object.entries(conflict.applied.choices).map(([key, count]) => advantageEntry(conflict.type, key, count));
		}
		context.prompts = conflict.prompts.map((prompt) => this.#promptContext(conflict, prompt));
		context.canResolvePrompts = isGM && context.isPrompts && context.prompts.every((prompt) => prompt.status);
		return context;
	}

	/**
	 * @param {object} conflict
	 * @returns {boolean} Whether the two rolls are level on result and bonus with no roll-off to settle it.
	 */
	#tied(conflict) {
		const [a, b] = ["a", "b"].map((side) => readRoll(conflict, side));
		return Boolean(a && b && a.result === b.result && a.bonus === b.bonus && conflict.rollOff.a === conflict.rollOff.b);
	}

	/**
	 * One side as the tracker shows it.
	 * @param {object} conflict
	 * @param {string} key
	 */
	#sideContext(conflict, key) {
		const side = conflict.sides[key];
		const role = roleOf(conflict, key);
		const controls = controlsSide(conflict, key);
		const isGM = game.user.isGM;
		const revealed = Boolean(conflict.strategies[key]);
		const strategy = findStrategy(conflict.type, conflict.strategies[key]);
		const roller = sideRoller(conflict, key);
		const roll = conflict.step === "roll" || conflict.outcome ? (conflict.results?.[key] ?? readRoll(conflict, key)) : null;
		const rollStep = conflict.status === "active" && conflict.step === "roll";
		// Helpers roll once the leader has (p93).
		const helpRolls = rollStep ? helperRolls(conflict, key) : new Map();
		const helpers = sideHelpers(conflict, key).map((actor) => {
			const rolled = helpRolls.get(actor.uuid);
			return {
				uuid: actor.uuid,
				name: actor.name,
				roll: rolled ? (rolled.hidden && !isGM ? t("spycraft.conflict.rolledHidden") : t(`spycraft.conflict.help.${rolled.success ? "pass" : "fail"}`, { result: rolled.result })) : "",
				canRoll: rollStep && Boolean(roll) && !rolled && (isGM || actor.isOwner)
			};
		});
		const modifiers = revealed ? sideModifiers(conflict, key) : null;
		const check = revealed ? sideCheck(conflict, key) : null;
		const context = {
			key,
			role: t(`spycraft.conflict.roles.${role}`),
			isPredator: role === "predator",
			label: side.label,
			roller: roller?.name ?? t("spycraft.conflict.flatSideBonus", { bonus: signed(flatBonus(conflict, key)) }),
			members: side.actors.map((uuid) => fromUuidSync(uuid)?.name).filter(Boolean).join(", "),
			controls,
			picked: conflict.picked[key],
			strategy: strategy ? t(`spycraft.conflict.strategies.${strategy.key}`) : "",
			strategyModifier: strategy ? signed(strategy.modifier) : "",
			modifiers: modifiers?.rows.map((row) => ({
				label: t(`spycraft.conflict.modifiers.${row.label}`), value: signed(row.value), error: row.error ? signed(row.error) : ""
			})) ?? [],
			total: modifiers ? signed(modifiers.modifier) : "",
			error: modifiers?.error ? signed(modifiers.error) : "",
			check: check && roller ? `${checkTitle(check.skill, check.check)}${check.attribute ? ` (${t(`spycraft.attributesAbbr.${check.attribute}`)})` : ""}` : "",
			roll: roll ? (roll.hidden && !isGM ? t("spycraft.conflict.rolledHidden") : String(roll.result)) : "",
			critical: roll?.critical && !roll.hidden,
			criticalFailure: roll?.criticalFailure && !roll.hidden,
			rollOff: conflict.rollOff[key],
			canRoll: conflict.status === "active" && conflict.step === "roll" && !roll && (roller ? controls : isGM),
			twists: canTwist(conflict, key) && controls && conflict.step === "roll" && roller
				? CONFLICT_TYPES[conflict.type].twist.map(([skill, attribute], index) => ({
					index, label: `${t(`spycraft.skills.${skill}`)} (${t(`spycraft.attributesAbbr.${attribute}`)})`
				}))
				: [],
			fields: isGM ? sideFields(conflict, key) : [],
			covers: (side.covers ?? []).join(", "),
			canConcede: conflict.status === "active" && controls,
			helpers,
			splintered: splintered(conflict, key),
			reserve: side.reserve ? t("spycraft.conflict.reserveLeft", { count: side.reserve }) : "",
			favors: (side.favors ?? []).length,
			canDemand: conflict.status === "active" && controls && (side.favors ?? []).length > 0
		};
		// Only the side's own users (and the GM) see the Strategies it may pick.
		if (conflict.status === "active" && conflict.step === "choose" && controls) {
			context.options = sideStrategies(conflict, key).map(({ strategy: entry, met, terms }) => ({
				key: entry.key,
				name: t(`spycraft.conflict.strategies.${entry.key}`),
				modifier: signed(entry.modifier),
				skill: entry.skill ? `${t(`spycraft.skills.${entry.skill[0]}`)} (${t(`spycraft.attributesAbbr.${entry.skill[1]}`)})` : "",
				advantages: entry.advantages === "any"
					? t("spycraft.conflict.anyAdvantage")
					: entry.advantages.map((advantage) => t(`spycraft.conflict.advantages.${advantage}`)).join(", "),
				requires: terms.map(({ term, met: termMet }) => `${termMet === false ? "✗" : termMet === null ? "?" : "✓"} ${describeTerm(term)}`).join("; "),
				blocked: met === false,
				unknown: met === null
			}));
		}
		return context;
	}

	/**
	 * A pending check an Advantage called for.
	 * @param {object} conflict
	 * @param {object} prompt
	 */
	#promptContext(conflict, prompt) {
		const controls = controlsSide(conflict, prompt.side);
		const status = promptStatus(conflict, prompt);
		const roll = readRoll(conflict, prompt.side, prompt);
		const saves = prompt.kind === "crisis" ? crisisCheck(conflict, roleOf(conflict, prompt.side)).saves : null;
		return {
			id: prompt.id,
			name: sideName(conflict, prompt.side),
			kind: t(`spycraft.conflict.prompts.${prompt.kind}`),
			dc: prompt.dc,
			arrival: prompt.arrival ? t(`spycraft.conflict.arrival.${prompt.arrival}`) : "",
			status,
			statusLabel: status ? t(`spycraft.conflict.status.${status}`) : t("spycraft.conflict.status.waiting"),
			roll: roll?.result ?? "",
			canRoll: controls && !status && !roll,
			saves: saves ? saves.map((key) => ({ key, label: t(`spycraft.saves.${key}`) })) : null,
			canSkip: controls && !status && ["crisis", "trace", "probe"].includes(prompt.kind),
			isGM: game.user.isGM
		};
	}

	/**
	 * Lines about the state of play: distance, speed, fuel and Smash in a
	 * chase; publicity in a manhunt; back doors and silhouettes in a hack.
	 * @param {object} conflict
	 * @returns {string[]}
	 */
	#infoLines(conflict) {
		const lines = [];
		const setup = conflict.setup;
		if (conflict.type === "chase") {
			const { feet, mismatched } = chaseDistance(["a", "b"].map((side) => conflict.sides[side].stats.chaseClass));
			lines.push(t("spycraft.conflict.info.distance", { feet: feet * Math.max(0, conflict.lead), per: feet }));
			if (mismatched) lines.push(t("spycraft.conflict.info.mismatched"));
			const speed = chaseSpeed(setup.room, ["a", "b"].map((side) => conflict.sides[side].stats.top));
			if (speed != null) lines.push(t("spycraft.conflict.info.speed", { speed }));
			lines.push(t("spycraft.conflict.info.fuel", { minutes: conflict.round - (conflict.step === "choose" ? 1 : 0) }));
			if (setup.smash?.side) lines.push(t("spycraft.conflict.info.smash", { name: conflict.sides[setup.smash.side].label, points: setup.smash.points }));
		}
		if (conflict.type === "manhunt") {
			const limit = publicityLimit(setup.authority, setup.notoriety);
			lines.push(t("spycraft.conflict.info.publicity", { publicity: setup.publicity ?? 0, limit: limit ?? "∞" }));
		}
		if (conflict.type === "hacking" && setup.backDoor != null) lines.push(t("spycraft.conflict.info.backDoor", { lead: setup.backDoor }));
		if (conflict.paused) lines.push(t("spycraft.conflict.info.paused", { rounds: conflict.paused }));
		return lines;
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		// The GM's inputs save as they change.
		for (const input of this.element.querySelectorAll("[data-path]")) {
			input.addEventListener("change", () => {
				const id = this.selected;
				if (id) conflictAction("patch", { id, path: input.dataset.path, value: inputValue(input) });
			});
		}
		// Keep the Advantage total in view as the winner picks.
		const picker = this.element.querySelector(".spycraft-conflict__picker");
		if (picker) {
			const update = () => {
				const total = [...picker.querySelectorAll("li input[type=number]")].reduce((sum, input) => sum + (Number(input.value) || 0), 0);
				const counter = picker.querySelector(".spycraft-conflict__chosen");
				if (counter) counter.textContent = String(total);
			};
			picker.addEventListener("input", update);
			update();
		}
	}

	static #onSelect(_event, target) {
		this.selected = target.dataset.id;
		this.render();
	}

	/** Start a conflict from the actors on the scene, the world's agents and its organizations (GM). */
	static async #onNew() {
		const seen = new Set();
		const candidates = [];
		const add = (actor) => {
			if (!actor || seen.has(actor.uuid) || !["agent", "npc", "vehicle", "organization"].includes(actor.type)) return;
			seen.add(actor.uuid);
			candidates.push({ uuid: actor.uuid, name: actor.name, img: actor.img });
		};
		for (const token of canvas?.scene?.tokens ?? []) add(token.actor);
		for (const actor of game.actors.filter((entry) => entry.type === "agent")) add(actor);
		// An organization on a side gives it its Ratings, as the Prey of an infiltration (p377).
		for (const actor of game.actors.filter((entry) => entry.type === "organization")) add(actor);
		const form = await formDialog("new-conflict", {
			typeOptions: choices(CONFLICT_KEYS, "spycraft.conflict.types"),
			pursuitOptions: choices(PURSUITS, "spycraft.conflict.pursuits"),
			pursuitTypes: PURSUIT_TYPES.map((key) => t(`spycraft.conflict.types.${key}`)).join(", "),
			hunterRoles: HUNTER_ROLES.map((role, index) => ({ value: role, label: t("spycraft.conflict.hunter", { number: index + 2 }) })),
			candidates
		}, t("spycraft.conflict.newTitle"), { label: t("spycraft.conflict.start"), icon: "fa-solid fa-chess-knight", okIcon: "fa-solid fa-flag" });
		if (!form) return;
		const data = foundry.utils.expandObject(form);
		const members = (role) => Object.entries(data.role ?? {}).filter(([, value]) => value === role).map(([index]) => candidates[Number(index)]?.uuid).filter(Boolean);
		const sides = Object.fromEntries([["a", "predator"], ["b", "prey"]].map(([key, role]) => [key, {
			actors: members(role),
			label: data[role]?.label ?? "",
			bonus: Number(data[role]?.bonus) || 0
		}]));
		// More hunting groups make a chain or several hunters after one Prey (p366, p385).
		const hunters = HUNTER_ROLES.map((role) => ({ actors: members(role), label: "", bonus: 0 }));
		const answer = await startConflict({ type: data.type, name: data.name, pursuit: data.pursuit, sides, hunters });
		if (answer?.id) ConflictTracker.show(answer.id);
	}

	static async #onPick(_event, target) {
		await conflictAction("pick", { id: this.selected, side: target.dataset.side, strategy: target.dataset.strategy });
	}

	/** Buttons whose action needs only the conflict. */
	static async #onSimple(_event, target) {
		const answer = await conflictAction(target.dataset.action, { id: this.selected });
		if (answer?.id) ConflictTracker.show(answer.id);
	}

	static async #onRoll(_event, target) {
		const conflict = getConflict(this.selected);
		if (!conflict) return;
		const twist = target.dataset.twist === undefined || target.dataset.twist === "" ? null : Number(target.dataset.twist);
		await rollForSide(conflict, target.dataset.side, twist);
	}

	static async #onHelperRoll(_event, target) {
		const conflict = getConflict(this.selected);
		if (conflict) await rollForHelper(conflict, target.dataset.side, target.dataset.helper);
	}

	static async #onDemandFavor(_event, target) {
		await conflictAction("demandFavor", { id: this.selected, side: target.dataset.side });
	}

	static async #onSettleChange(_event, target) {
		await conflictAction("settleChange", { id: this.selected, change: target.dataset.change, apply: target.dataset.apply === "1" });
	}

	static async #onPromptRoll(_event, target) {
		const conflict = getConflict(this.selected);
		const prompt = conflict?.prompts.find((entry) => entry.id === target.dataset.prompt);
		if (prompt) await rollForPrompt(conflict, prompt, target.dataset.save);
	}

	static async #onPromptSkip(_event, target) {
		await conflictAction("promptSkip", { id: this.selected, prompt: target.dataset.prompt });
	}

	static async #onPromptSet(_event, target) {
		await conflictAction("promptSet", { id: this.selected, prompt: target.dataset.prompt, status: target.dataset.status });
	}

	static async #onApplyAdvantages() {
		const picker = this.element.querySelector(".spycraft-conflict__picker");
		const counts = Object.fromEntries([...picker.querySelectorAll("li input[type=number]")].map((input) => [input.name, Number(input.value) || 0]));
		const spendSmash = Boolean(picker.querySelector("[name=spendSmash]")?.checked);
		// Not "room": that's the Room Advantage's own count input.
		const room = picker.querySelector("[name=roomGrade]")?.value || null;
		const smashInstead = Number(picker.querySelector("[name=smashInstead]")?.value) || 0;
		const impactTarget = picker.querySelector("[name=impactTarget]")?.value ?? "";
		await conflictAction("advantages", { id: this.selected, choices: counts, spendSmash, room, smashInstead, impactTarget });
	}

	/** The GM nudges the Lead by hand. */
	static async #onLead(_event, target) {
		const conflict = getConflict(this.selected);
		if (conflict) await conflictAction("patch", { id: conflict.id, path: "lead", value: conflict.lead + Number(target.dataset.change) });
	}

	static async #onConcede(_event, target) {
		const confirmed = await foundry.applications.api.DialogV2.confirm({
			window: { title: t("spycraft.conflict.concede") },
			content: `<p>${t("spycraft.conflict.concedeConfirm")}</p>`
		});
		if (confirmed) await conflictAction("concede", { id: this.selected, side: target.dataset.side });
	}

	static async #onEnd() {
		const winner = this.element.querySelector("[name=endWinner]")?.value ?? "none";
		await conflictAction("end", { id: this.selected, winner });
	}

	static async #onDelete() {
		const confirmed = await foundry.applications.api.DialogV2.confirm({
			window: { title: t("spycraft.conflict.delete") },
			content: `<p>${t("spycraft.conflict.deleteConfirm")}</p>`
		});
		if (confirmed) await conflictAction("delete", { id: this.selected });
	}
}

/**
 * A requirement in words.
 * @param {object} term
 * @returns {string}
 */
function describeTerm(term) {
	if (term.lead) return t("spycraft.conflict.requires.lead", { min: term.lead[0], max: term.lead[1] });
	if (term.any) return term.any.map(describeTerm).join(t("spycraft.conflict.requires.or"));
	if (term.stat) return t("spycraft.conflict.requires.stat", { stat: t(`spycraft.conflict.stats.${term.stat}`), min: term.min });
	if (term.feat) return t("spycraft.conflict.requires.feat", { name: term.feat });
	if (term.ability) return t("spycraft.conflict.requires.ability", { names: term.ability.join(t("spycraft.conflict.requires.or")) });
	if (term.software) return t(`spycraft.conflict.requires.software.${term.software}`);
	if (term.approach) return t(`spycraft.conflict.approaches.${term.approach}`);
	return "";
}

/** Called during init: keep the window current, and open it once for players drawn into a new conflict. */
export function registerConflictTracker() {
	const opened = new Set();
	Hooks.on(CONFLICT_HOOK, () => {
		ConflictTracker.refresh();
		if (game.user.isGM) return;
		for (const conflict of conflictList()) {
			if (conflict.status !== "active" || opened.has(conflict.id)) continue;
			opened.add(conflict.id);
			if (["a", "b"].some((side) => controlsSide(conflict, side)) && !ConflictTracker.instance) ConflictTracker.show(conflict.id);
		}
	});
	Hooks.once("ready", () => {
		for (const conflict of conflictList()) opened.add(conflict.id);
	});
}
