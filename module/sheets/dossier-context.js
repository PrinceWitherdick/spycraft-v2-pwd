import { activeCampaign } from "../actions/campaign.js";
import { cashOf } from "../actions/cash.js";
import { itemThreatLevel, subplotButton } from "../actions/dossier.js";
import { personLabel } from "../actions/contacts.js";
import { standingAmount } from "../actions/gear.js";
import { CONTACT_GRADES, SKILLS } from "../config.js";
import { money, signed, t, unitText } from "../i18n.js";
import { contagionName } from "../actions/hazards.js";
import { heldContagion } from "../actions/impending-doom.js";
import { hidingAmnesia } from "../actions/subplot-play.js";
import { contagion, contagionIds } from "../rules/contagions.js";
import { CONTACT_CIRCLES, CONTACT_SOURCES, PERSON_KINDS, SPECIALIST_LEVELS, THEMED_GRADE, gradeIndex, laterThemes } from "../rules/contacts.js";
import { INTEREST_STRESS_RATE, interestsLeft } from "../rules/interests.js";
import { CROSSROADS_ORDER, CROSSROADS_TITLES, standingKey } from "../rules/mission.js";
import {
	DOOM_FORMS, DOOM_STAKES, SUBPLOT_KINDS, bringsSurprise, crossroadsAllowed, doomComplexityMax, doomContagionFits, doomTimeLeft, nemesisTier, subplotDc,
	subplotProgress, surpriseDice
} from "../rules/subplots.js";

/**
 * What the Subplot and contact sheets and the agent's Dossier tab show
 * (p55–61, p146, p460–461).
 */

/** @param {string} grade @returns {string} */
const gradeLabel = (grade) => t(`spycraft.agent.contactGrades.${grade}`);

/**
 * A Subplot's standing, in lines: whether the GC has it active, its Threat
 * Level and DC, how far it has come, and the kind's own numbers.
 * @param {Item} item
 * @returns {string[]}
 */
function subplotLines(item) {
	const system = item.system;
	const actor = item.parent;
	const rules = SUBPLOT_KINDS[system.kind] ?? {};
	const threatLevel = itemThreatLevel(item);
	const dc = subplotDc(system.kind, threatLevel);
	const lines = [
		t(system.active ? "spycraft.subplot.activeLine" : "spycraft.subplot.inactiveLine"),
		dc === null ? t("spycraft.subplot.threatLine", { level: threatLevel }) : t("spycraft.subplot.threatDcLine", { level: threatLevel, dc })
	];
	const key = standingKey(actor?.system.allegiance);
	const progress = subplotProgress(system, {
		careerLevel: actor?.system.careerLevel ?? 0,
		standing: actor?.system[key] ?? 0,
		cash: actor?.type === "agent" ? cashOf(actor).onHand : null,
		money: activeCampaign().money
	});
	if (rules.progress === "challenges" || rules.progress === "saves") lines.push(t("spycraft.subplot.progressLine", progress));
	if (system.immune) lines.push(t("spycraft.subplot.immuneLine"));
	if (rules.progress === "debt") {
		lines.push(t(progress.done == null ? "spycraft.subplot.debtLine" : "spycraft.subplot.debtCashLine", { amount: money(progress.need), cash: money(progress.done ?? 0) }));
	}
	if (rules.progress === "standing") {
		lines.push(progress.need === null
			? t("spycraft.subplot.dropUncharged")
			: t("spycraft.subplot.standingLine", { now: standingAmount(key, progress.done), target: standingAmount(key, progress.need) }));
	}
	if (system.missionsActive) lines.push(t("spycraft.subplot.missionsLine", { count: system.missionsActive }));
	if (bringsSurprise(system)) lines.push(t("spycraft.subplot.surpriseLine", { dice: surpriseDice(system.missionsActive) }));
	if (rules.progress === "climax") lines.push(t("spycraft.subplot.climaxLine", { most: 2 * system.missionsActive }));
	// An Impending Doom's contagion and time limit (p57; M139).
	if (system.kind === "impendingDoom") {
		const held = heldContagion(item);
		if (held) lines.push(t("spycraft.subplot.doom.heldLine", { contagion: held }));
		const left = doomTimeLeft(system.doom.deadline, game.time.worldTime);
		if (left) lines.push(t("spycraft.subplot.doom.deadlineLeft", { time: unitText(left.count, left.unit) }));
		else if (system.doom.deadline != null && system.open) lines.push(t("spycraft.subplot.doom.deadlinePassed"));
		if (system.doom.lost) lines.push(t("spycraft.subplot.doom.lostLine"));
	}
	if (system.hidden) lines.push(t("spycraft.subplot.amnesia.hiddenLine"));
	if (rules.progress === "conflict") {
		const npc = system.npc ? fromUuidSync(system.npc) : null;
		if (npc) lines.push(t("spycraft.subplot.romanceLine", { name: npc.name }));
	}
	if (rules.progress === "nemesis") {
		const nemesis = system.npc ? fromUuidSync(system.npc) : null;
		lines.push(nemesis
			? t("spycraft.subplot.nemesisNamedLine", { name: nemesis.name, tier: nemesisTier(system.missionsActive) })
			: t("spycraft.subplot.nemesisLine", { tier: nemesisTier(system.missionsActive) }));
	}
	return lines;
}

/**
 * An Impending Doom's form on its sheet (p57–58; M139): the contagions the Threat Level allows (and the one chosen),
 * the time limit left, the stake, and the agent's contacts for a contact at stake.
 * @param {Item} item
 * @returns {object}
 */
function doomContext(item) {
	const doom = item.system.doom;
	const threatLevel = itemThreatLevel(item);
	const ids = contagionIds().filter((id) => id === doom.contagion || doomContagionFits(contagion(id), threatLevel));
	const left = doomTimeLeft(doom.deadline, game.time.worldTime);
	const contacts = item.parent?.items.filter((entry) => entry.type === "contact") ?? [];
	return {
		formOptions: DOOM_FORMS.map((form) => ({ value: form, label: t(`spycraft.subplot.doom.forms.${form}`) })),
		contagion: doom.form === "contagion",
		contagionOptions: [{ value: "", label: t("spycraft.subplot.doom.chooseContagion") },
			...ids.map((id) => ({ value: id, label: contagionName(id) })).sort((a, b) => a.label.localeCompare(b.label, game.i18n.lang))],
		contagionHint: t("spycraft.subplot.doom.contagionHint", { most: doomComplexityMax(threatLevel), level: threatLevel }),
		heldLine: heldContagion(item) ? t("spycraft.subplot.doom.heldLine", { contagion: heldContagion(item) }) : "",
		timed: doom.form !== "force",
		deadlineLine: doom.deadline == null ? t("spycraft.subplot.doom.noDeadline")
			: left ? t("spycraft.subplot.doom.deadlineLeft", { time: unitText(left.count, left.unit) }) : t("spycraft.subplot.doom.deadlinePassed"),
		hasDeadline: doom.deadline != null,
		stakeOptions: ["", ...DOOM_STAKES].map((stake) => ({ value: stake, label: t(stake ? `spycraft.subplot.doom.stakes.${stake}` : "spycraft.subplot.doom.noStake") })),
		contactStake: doom.stake === "contact",
		contactOptions: [{ value: "", label: t("spycraft.subplot.doom.chooseContact") }, ...contacts.map((entry) => ({ value: entry.id, label: entry.name }))],
		lostLine: doom.lost ? t(doom.stakePaid ? "spycraft.subplot.doom.lostPaid" : "spycraft.subplot.doom.lostLine") : ""
	};
}

/**
 * An Amnesia's second Subplot on its sheet, for the GC (p56; M139): the agent's other open Subplots to hide.
 * @param {Item} item
 * @returns {object}
 */
function amnesiaContext(item) {
	const others = item.parent?.items.filter((entry) => entry.type === "subplot" && entry.id !== item.id && entry.system.kind !== "amnesia"
		&& (entry.system.open || entry.id === item.system.hides)) ?? [];
	return {
		hidesOptions: [{ value: "", label: t("spycraft.subplot.amnesia.none") }, ...others.map((entry) => ({ value: entry.id, label: entry.name }))]
	};
}

/**
 * What hides a hidden Subplot, for the GC (p56): an open Amnesia, or none once it was kept for later.
 * @param {Item} item
 * @returns {string}
 */
function hiddenLine(item) {
	const amnesia = hidingAmnesia(item);
	return amnesia ? t("spycraft.subplot.amnesia.hiddenBy", { amnesia: amnesia.name }) : t("spycraft.subplot.amnesia.keptHidden");
}

/**
 * The Subplot sheet.
 * @param {Item} item
 * @returns {object}
 */
export function subplotContext(item) {
	const system = item.system;
	const rules = SUBPLOT_KINDS[system.kind] ?? {};
	const actor = item.parent;
	let crossroadsHint = "";
	let crossroadsBad = false;
	if (system.crossroads) {
		const row = CROSSROADS_TITLES[system.crossroads];
		const allowed = actor ? crossroadsAllowed(system.crossroads, {
			careerLevel: actor.system.careerLevel, completed: actor.system.subplotsCompleted ?? 0, held: actor.system.crossroads
		}).allowed : true;
		crossroadsBad = !allowed;
		crossroadsHint = allowed
			? t("spycraft.subplot.crossroadsRaise", { threat: signed(row.threat) })
			: t("spycraft.subplot.crossroadsNotYet", { level: row.level, subplots: row.subplots });
	}
	return {
		isGM: game.user.isGM,
		doom: system.kind === "impendingDoom" ? doomContext(item) : null,
		amnesia: system.kind === "amnesia" && game.user.isGM ? amnesiaContext(item) : null,
		hiddenLine: system.hidden && game.user.isGM ? hiddenLine(item) : "",
		kindOptions: Object.keys(SUBPLOT_KINDS).map((kind) => ({ value: kind, label: t(`spycraft.subplot.kinds.${kind}`) })),
		kindHint: rules.page ? `${t(`spycraft.subplot.hints.${system.kind}`)} (p${rules.page})` : t("spycraft.subplot.hints.custom"),
		crossroadsOptions: ["", ...CROSSROADS_ORDER].map((key) => ({ value: key, label: t(key ? `spycraft.crossroads.${key}` : "spycraft.subplot.notCrossroads") })),
		crossroadsHint,
		crossroadsBad,
		challenges: rules.progress === "challenges",
		counts: rules.progress === "challenges" || rules.progress === "saves",
		progressLabel: t(rules.progress === "saves" ? "spycraft.subplot.savesWon" : "spycraft.subplot.challengesWon"),
		standing: rules.progress === "standing",
		lines: subplotLines(item)
	};
}

/**
 * The contact sheet.
 * @param {Item} item
 * @returns {object}
 */
export function contactContext(item) {
	const system = item.system;
	const limit = gradeIndex(system.grade) + 1;
	const { tooMany, tooHigh } = system.peopleWarnings;
	// A Networking contact may take a theme of a Contacts feat the agent holds, which starts it at associate (p203–207).
	const themes = laterThemes(item.actor?.system?.rules ?? []);
	const kept = system.themeFeat && !themes.some((entry) => entry.feat === system.themeFeat)
		? [{ value: system.themeFeat, label: t("spycraft.contacts.themeLost", { feat: system.themeFeat }) }] : [];
	return {
		themed: system.gainedFrom === "networking" && (themes.length > 0 || Boolean(system.themeFeat)),
		themeOptions: [{ value: "", label: t("spycraft.contacts.themeNone") }, ...themes.map((entry) => ({
			value: entry.feat, label: t("spycraft.contacts.themeOption", { feat: entry.feat, theme: entry.theme })
		})), ...kept],
		themeHint: t("spycraft.contacts.themeHint", { grade: gradeLabel(THEMED_GRADE) }),
		gradeOptions: CONTACT_GRADES.map((grade) => ({ value: grade, label: gradeLabel(grade) })),
		gradeLine: t(system.gainedFrom === "origin" ? "spycraft.contacts.gradeLineOrigin" : "spycraft.contacts.gradeLine", { grade: gradeLabel(system.grade) }),
		sourceOptions: CONTACT_SOURCES.map((source) => ({ value: source, label: t(`spycraft.contacts.sources.${source}`) })),
		circleOptions: ["", ...Object.keys(CONTACT_CIRCLES)].map((circle) => ({ value: circle, label: t(`spycraft.contacts.circles.${circle || "none"}`) })),
		skillOptions: [{ value: "", label: "—" }, ...Object.keys(SKILLS).map((skill) => ({ value: skill, label: t(`spycraft.skills.${skill}`) }))],
		unavailableOptions: ["", "scene", "mission", "subplot"].map((value) => ({ value, label: t(`spycraft.contacts.availability.${value || "available"}`) })),
		peopleLine: t("spycraft.contacts.peopleLine", { count: system.people.length, limit }),
		peopleBad: tooMany || tooHigh > 0,
		people: system.people.map((person, index) => ({
			...person,
			index,
			label: personLabel(person),
			consultant: person.kind !== "specialist",
			kindOptions: [...(person.kind ? [] : [""]), ...PERSON_KINDS]
				.map((kind) => ({ value: kind, label: t(`spycraft.contacts.kinds.${kind || "unchosen"}`) })),
			abilityHint: t("spycraft.contacts.abilityHint", SPECIALIST_LEVELS[person.grade] ?? SPECIALIST_LEVELS.acquaintance)
		}))
	};
}

/** The Dossier button's icon and label for what it does for a Subplot (subplotButton). */
const SUBPLOT_BUTTONS = Object.freeze({
	roll: { icon: "fa-solid fa-dice-d20", label: "spycraft.subplot.roll" },
	climax: { icon: "fa-solid fa-dice-d20", label: "spycraft.subplot.rollClimax" },
	collectors: { icon: "fa-solid fa-hand-fist", label: "spycraft.subplot.collectors" },
	nemesis: { icon: "fa-solid fa-user-secret", label: "spycraft.subplot.nemesis" },
	discredited: { icon: "fa-solid fa-user-slash", label: "spycraft.subplot.drop.charge" },
	romance: { icon: "fa-solid fa-heart", label: "spycraft.subplot.romanceRound" }
});

/**
 * Whether a Subplot's Dossier entry has a button, and its icon and label.
 * @param {Item} item
 * @returns {{rollable: boolean, rollIcon: string, rollLabel: string}}
 */
function subplotRoll(item) {
	const button = SUBPLOT_BUTTONS[subplotButton(item)];
	return { rollable: Boolean(button), rollIcon: button?.icon ?? "", rollLabel: button ? t(button.label) : "" };
}

/** The record sheet's Subplot cells: three rows of two (p502). */
const SUBPLOT_CELLS = 6;

/**
 * The Dossier tab's Interests, Subplots and contacts.
 * @param {Actor} actor
 * @param {Item[]} subplots In sheet order.
 * @param {Item[]} contacts In sheet order.
 * @returns {object}
 */
export function dossierLists(actor, subplots, contacts) {
	const system = actor.system;
	const isGM = game.user.isGM;
	const allowance = system.contactAllowance;
	// A Subplot an Amnesia hides is the GC's secret until it's revealed (p56; M139).
	const subplotItems = subplots.filter((item) => isGM || !item.system.hidden).map((item) => ({
			id: item.id,
			name: item.name,
			kind: t(`spycraft.subplot.kinds.${item.system.kind}`),
			active: item.system.active,
			raise: item.system.raise,
			raiseLabel: item.system.raise ? t("spycraft.subplot.raiseLabel", { raise: signed(item.system.raise) }) : t("spycraft.subplot.noRaise"),
			completed: item.system.completed,
			failed: item.system.failed,
			open: item.system.open,
			hidden: item.system.hidden,
			// The GC reveals one kept for later himself; an open Amnesia's waits for its memory.
			revealable: item.system.hidden && !hidingAmnesia(item),
			// The GC keeps his choices secret until they come into play (p55).
			showActive: isGM || item.system.active,
			...subplotRoll(item),
			summary: subplotLines(item).slice(1).join(" · ")
	}));
	// The record sheet has three rows of two Subplots (p502); unused cells are drawn blank, and past six an odd Subplot
	// leaves the right column's last cell blank.
	const cells = [...subplotItems];
	while (cells.length < SUBPLOT_CELLS || cells.length % 2) cells.push(null);
	const subplotRows = [];
	for (let i = 0; i < cells.length; i += 2) subplotRows.push(cells.slice(i, i + 2));
	const contactEntries = contacts.map(contactEntry);
	return {
		interestLine: t("spycraft.interests.sessionLine", {
			left: interestsLeft(system.interestUses, system.interestLimit), limit: system.interestLimit, rate: INTEREST_STRESS_RATE
		}),
		// The Modern sheet lists only the Subplots and contacts there are; the Classic sheet draws the record sheet's grid and blocks.
		subplots: subplotItems,
		subplotRows,
		contactLine: t("spycraft.contacts.allowanceLine", allowance),
		contactsOver: allowance.over,
		contacts: contactEntries,
		contactSlots: contactSlots(contactEntries)
	};
}

/** The record sheet's Contact #1–#3 blocks (p502); more contacts than that each get a block of their own. */
const CONTACT_SLOTS = 3;

/**
 * One of a contact's people in its grade's row, where the grade goes without
 * saying: "Dana, consultant (Analysis)".
 * @param {object} person
 * @returns {string}
 */
function personInRow(person) {
	const kind = t(`spycraft.contacts.kinds.${person.kind || "unchosen"}`);
	const what = person.kind === "consultant" ? (person.skill ? t(`spycraft.skills.${person.skill}`) : "") : person.ability;
	const named = person.name ? `${person.name}, ${kind.toLocaleLowerCase(game.i18n.lang)}` : kind;
	return what ? `${named} (${what})` : named;
}

/**
 * One contact: its grade, circle and standing, then a row per grade from
 * acquaintance to partner holding the people the contact introduced at it.
 * Without an item, a blank contact for the record sheet's empty blocks.
 * @param {Item} [item]
 * @param {number} slot Its place in sheet order, from 0.
 * @returns {object}
 */
function contactEntry(item, slot) {
	const system = item?.system;
	const rows = CONTACT_GRADES.map((grade) => ({
		label: gradeLabel(grade),
		reached: Boolean(system) && gradeIndex(grade) <= gradeIndex(system.grade),
		people: (system?.people ?? []).flatMap((person, index) => person.grade === grade ? [{
			index,
			label: personInRow(person),
			tooltip: personLabel(person),
			ready: person.summoned && !person.withdrawn,
			done: person.summoned && person.withdrawn,
			callable: !person.summoned && !system.unavailable && Boolean(person.kind)
		}] : [])
	}));
	return {
		number: slot + 1,
		id: item?.id ?? "",
		name: item?.name ?? "",
		grade: system ? gradeLabel(system.grade) : "",
		circle: system?.circle ? t(`spycraft.contacts.circles.${system.circle}`) : "",
		status: system ? [
			system.unavailable ? t(`spycraft.contacts.availability.${system.unavailable}`) : "",
			system.dodging ? t("spycraft.contacts.dodgingLine", { count: system.dodging }) : ""
		].filter(Boolean).join(" · ") : "",
		rows,
		// The Modern sheet lists them all together, each with their grade.
		people: rows.flatMap((row) => row.people.map((person) => ({ ...person, grade: row.label })))
	};
}

/**
 * The Contacts panel as the record sheet draws it (p502): numbered blocks,
 * each a Name row and a row per grade holding the person the contact
 * introduced at that grade. Rows past the contact's grade, and blocks with no
 * contact, stand blank.
 * @param {object[]} entries The contacts' entries (contactEntry), in sheet order.
 * @returns {object[]}
 */
function contactSlots(entries) {
	const count = Math.max(CONTACT_SLOTS, entries.length);
	return Array.from({ length: count }, (_, slot) => entries[slot] ?? contactEntry(null, slot));
}
