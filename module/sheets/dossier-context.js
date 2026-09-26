import { itemThreatLevel } from "../actions/dossier.js";
import { personLabel } from "../actions/contacts.js";
import { CONTACT_GRADES, SKILLS } from "../config.js";
import { money, signed, t } from "../i18n.js";
import { CONTACT_CIRCLES, CONTACT_SOURCES, PERSON_KINDS, SPECIALIST_LEVELS, gradeIndex } from "../rules/contacts.js";
import { INTEREST_STRESS_RATE, interestsLeft } from "../rules/interests.js";
import { CROSSROADS_ORDER, CROSSROADS_TITLES, standingKey } from "../rules/mission.js";
import { SUBPLOT_KINDS, crossroadsAllowed, nemesisTier, subplotDc, subplotProgress, surpriseDice } from "../rules/subplots.js";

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
	const progress = subplotProgress(system, { careerLevel: actor?.system.careerLevel ?? 0, standing: actor?.system[standingKey(actor?.system.allegiance)] ?? 0 });
	if (rules.progress === "challenges" || rules.progress === "saves") lines.push(t("spycraft.subplot.progressLine", progress));
	if (rules.progress === "debt") lines.push(t("spycraft.subplot.debtLine", { amount: money(progress.need) }));
	if (rules.progress === "standing") lines.push(t("spycraft.subplot.standingLine", { now: progress.done, target: progress.need }));
	if (system.missionsActive) lines.push(t("spycraft.subplot.missionsLine", { count: system.missionsActive }));
	if (rules.surprise) lines.push(t("spycraft.subplot.surpriseLine", { dice: surpriseDice(system.missionsActive) }));
	if (rules.progress === "climax") lines.push(t("spycraft.subplot.climaxLine", { most: 2 * system.missionsActive }));
	if (rules.progress === "nemesis") lines.push(t("spycraft.subplot.nemesisLine", { tier: nemesisTier(system.missionsActive) }));
	return lines;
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
	return {
		gradeOptions: CONTACT_GRADES.map((grade) => ({ value: grade, label: gradeLabel(grade) })),
		gradeLine: t(system.gainedFrom === "origin" ? "spycraft.contacts.gradeLineOrigin" : "spycraft.contacts.gradeLine", { grade: gradeLabel(system.grade) }),
		sourceOptions: CONTACT_SOURCES.map((source) => ({ value: source, label: t(`spycraft.contacts.sources.${source}`) })),
		circleOptions: ["", ...Object.keys(CONTACT_CIRCLES)].map((circle) => ({ value: circle, label: t(`spycraft.contacts.circles.${circle || "none"}`) })),
		skillOptions: [{ value: "", label: "—" }, ...Object.keys(SKILLS).map((skill) => ({ value: skill, label: t(`spycraft.skills.${skill}`) }))],
		unavailableOptions: ["", "scene", "mission"].map((value) => ({ value, label: t(`spycraft.contacts.availability.${value || "available"}`) })),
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
	return {
		interestLine: t("spycraft.interests.sessionLine", {
			left: interestsLeft(system.interestUses, system.interestLimit), limit: system.interestLimit, rate: INTEREST_STRESS_RATE
		}),
		subplotItems: subplots.map((item) => {
			const rules = SUBPLOT_KINDS[item.system.kind] ?? {};
			return {
				id: item.id,
				name: item.name,
				kind: t(`spycraft.subplot.kinds.${item.system.kind}`),
				active: item.system.active,
				raise: item.system.raise,
				raiseLabel: item.system.raise ? t("spycraft.subplot.raiseLabel", { raise: signed(item.system.raise) }) : t("spycraft.subplot.noRaise"),
				completed: item.system.completed,
				failed: item.system.failed,
				open: item.system.open,
				// The GC keeps his choices secret until they come into play (p55).
				showActive: isGM || item.system.active,
				rollable: (item.system.open && ["challenges", "saves"].includes(rules.progress)) || (isGM && rules.progress === "climax" && item.system.active),
				summary: subplotLines(item).slice(1).join(" · ")
			};
		}),
		contactLine: t("spycraft.contacts.allowanceLine", allowance),
		contactsOver: allowance.over,
		contactItems: contacts.map((item) => ({
			id: item.id,
			name: item.name,
			grade: gradeLabel(item.system.grade),
			circle: item.system.circle ? t(`spycraft.contacts.circles.${item.system.circle}`) : "",
			status: [
				item.system.unavailable ? t(`spycraft.contacts.availability.${item.system.unavailable}`) : "",
				item.system.dodging ? t("spycraft.contacts.dodgingLine", { count: item.system.dodging }) : ""
			].filter(Boolean).join(" · "),
			people: item.system.people.map((person, index) => ({
				index,
				label: personLabel(person),
				ready: person.summoned && !person.withdrawn,
				done: person.summoned && person.withdrawn,
				callable: !person.summoned && !item.system.unavailable && Boolean(person.kind)
			}))
		}))
	};
}
