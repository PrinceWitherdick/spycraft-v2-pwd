import { MISSION_START_ORDER, SCENE_END_ORDER, registerMissionStart, registerSceneEnd } from "./mission-steps.js";
import { cardState, postCheckCard, recordCheckChange, registerCardAction, registerCardNotes } from "../chat/check-card.js";
import { appendControls, flagState, postCard, renderCard, showDice } from "../chat/cards.js";
import { money, parseDc, signed, t, warn } from "../i18n.js";
import { hagglePrice } from "../rules/cash.js";
import { CHECK_UNIT_SECONDS } from "../rules/check-time.js";
import { hasCash, recordCash } from "./cash.js";
import { cardOutcome } from "../rules/check-card.js";
import { checkMode, checkRanges } from "../rules/checks.js";
import { findCheck } from "../rules/checks-table.js";
import {
	CONTACT_CIRCLES,
	PERSON_NPC_GRADE,
	SPECIALIST_LEVELS,
	consultantBonus,
	consultantFee,
	contactCheck,
	contactOutcome,
	responseMinutes
} from "../rules/contacts.js";
import { caliberNumeral } from "../rules/wealth.js";
import { askFields, checkChoices, formDialog, parseCheckChoice, rollSkillCheck } from "./check.js";
import { actorsInPlay } from "./scene.js";
import { currentThreatLevel } from "./threat-level.js";
import { SYSTEM_ID } from "../system-id.js";

/** The flags on a contact a rival's bribe gave (p404; M125), and once it has answered its one summons. */
export const BRIBE_FLAG = "rivalBribe";
const BRIBE_SPENT = "bribeSpent";

/**
 * Calling on contacts (p146, p460–461). The agent picks one of a contact's
 * consultants or specialists on the Dossier tab and makes the
 * Networking/Contact check, whose DC and error range come from Table 2.35.
 * Once the card's result stands, the roller settles it: success brings the
 * person, with a response time; failure leaves the contact out of reach for
 * the scene, an error has it dodging the agent for the mission, and a
 * critical failure loses it for the mission. A consultant then makes one
 * check with his skill; a specialist uses his class ability. Either withdraws
 * after helping, or unused at the end of the scene.
 */

/** The flag on a contact's response card. */
const FLAG = "contactCall";

/**
 * A length of time in words.
 * @param {number} seconds
 * @returns {string}
 */
export function formatDuration(seconds) {
	if (seconds < 60) return t("spycraft.contacts.time.seconds", { count: Math.floor(seconds) });
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return t("spycraft.contacts.time.minutes", { count: minutes });
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	return rest ? t("spycraft.contacts.time.hoursMinutes", { hours, minutes: rest }) : t("spycraft.contacts.time.hours", { count: hours });
}

/**
 * One of a contact's people in words: "Associate consultant (Analysis)".
 * @param {object} person
 * @returns {string}
 */
export function personLabel(person) {
	const kind = person.kind ? t(`spycraft.contacts.kinds.${person.kind}`) : t("spycraft.contacts.kinds.unchosen");
	const what = person.kind === "consultant" ? (person.skill ? t(`spycraft.skills.${person.skill}`) : "") : person.ability;
	const label = `${t(`spycraft.agent.contactGrades.${person.grade}`)} ${kind.toLocaleLowerCase(game.i18n.lang)}`;
	const named = person.name ? `${person.name}, ${label}` : label;
	return what ? `${named} (${what})` : named;
}

/**
 * Change one of a contact's people.
 * @param {Item} contact
 * @param {number} index
 * @param {object} change
 */
async function updatePerson(contact, index, change) {
	const people = foundry.utils.deepClone(contact.system._source.people);
	if (!people[index]) return;
	Object.assign(people[index], change);
	await contact.update({ "system.people": people });
}

/**
 * Make a Networking/Contact check to reach one of a contact's people (p146).
 * @param {Actor} actor
 * @param {Item} contact
 * @param {number} index The person's place in the contact's list.
 * @returns {Promise<ChatMessage|null>}
 */
export async function callContact(actor, contact, index) {
	const system = contact.system;
	const person = system.people[index];
	if (!person) return null;
	if (system.unavailable) return warn(`spycraft.contacts.unavailable.${system.unavailable}`, { name: contact.name });
	if (!person.kind) return warn("spycraft.contacts.chooseKind");
	// Each consultant and specialist comes once a mission (p461).
	if (person.summoned) return warn("spycraft.contacts.alreadySummoned", { person: personLabel(person) });
	const threatLevel = currentThreatLevel();
	const call = contactCheck({
		grade: system.grade, threatLevel, careerLevel: actor.system.careerLevel, dodging: system.dodging, favored: system.favored
	});
	// A rival's bribe (p404; M125) comes without a check, once: after that it declines every summons.
	if (contact.getFlag(SYSTEM_ID, BRIBE_FLAG)) {
		if (contact.getFlag(SYSTEM_ID, BRIBE_SPENT)) return warn("spycraft.contacts.bribeSpent", { name: contact.name });
		await contact.setFlag(SYSTEM_ID, BRIBE_SPENT, true);
		return bringPerson(contact, index, { responseDice: call.responseDice, responseFactor: call.responseFactor }, "success");
	}
	const circle = CONTACT_CIRCLES[system.circle];
	const reason = [
		t("spycraft.contacts.checkReason", { contact: contact.name, person: personLabel(person), time: formatDuration(call.summonSeconds) }),
		circle ? t("spycraft.contacts.circleSynergy", { skill: t(`spycraft.skills.${circle}`) }) : "",
		system.dodging ? t("spycraft.contacts.dodgingLine", { count: system.dodging }) : ""
	].filter(Boolean).join(" ");
	// Table 2.35's error range, a line for the card beside the situations' own, and what the card settles once rolled.
	return rollSkillCheck(actor, "networking", {
		check: "contact",
		dc: call.dc,
		parts: [{
			// Table 2.35's range is settled with its own floors (a favored contact's may be 0, p203; F-092).
			errorToZero: call.errorIncrease,
			reason,
			state: { contact: { item: contact.uuid, person: index, responseDice: call.responseDice, responseFactor: call.responseFactor, settled: false } }
		}]
	});
}

/**
 * Settle a Contact check's card: record what it did to the contact, and on a
 * success roll the response time and post the person's card (p146).
 * @param {ChatMessage} message
 * @param {object} state
 */
async function settleContact(message, state) {
	const link = state.contact;
	const contact = await fromUuid(link.item);
	if (!contact) return warn("spycraft.contacts.gone");
	const outcome = cardOutcome(state);
	const result = contactOutcome(outcome);
	if (!(await recordCheckChange(message, { type: "contact" }))) return warn("spycraft.check.changeRefused");

	const update = {};
	if (result.dodge) update["system.dodging"] = contact.system.dodging + result.dodge;
	if (result.unavailable && contact.system.unavailable !== "mission") update["system.unavailable"] = result.unavailable;
	if (!foundry.utils.isEmpty(update)) await contact.update(update);
	if (!result.summoned) {
		const key = result.unavailable === "mission" ? "spycraft.contacts.lostMission" : "spycraft.contacts.lostScene";
		return postCard(contact.parent, await renderCard("contact-card", {
			title: contact.name,
			lines: [t(key, { name: contact.name }), result.dodge ? t("spycraft.contacts.dodging", { name: contact.name }) : ""].filter(Boolean)
		}));
	}

	return bringPerson(contact, link.person, link, outcome.critical ? "critical" : outcome.threat ? "threat" : "success");
}

/**
 * A contact's person answers (p146): the response time is rolled, and their card posted.
 * @param {Item} contact
 * @param {number} index The person's place in the contact's list.
 * @param {{responseDice: number, responseFactor: number}} call
 * @param {"success"|"threat"|"critical"} cut What the check made, for the response time.
 * @returns {Promise<ChatMessage>}
 */
async function bringPerson(contact, index, call, cut) {
	const actor = contact.parent;
	await updatePerson(contact, index, { summoned: true, withdrawn: false });
	const roll = await new Roll(`${call.responseDice}d6`).evaluate();
	await showDice(roll);
	const minutes = responseMinutes(roll.total, call.responseFactor, cut);
	const person = contact.system.people[index];
	return postCard(actor, await renderCard("contact-card", {
		title: contact.name,
		lines: [
			t("spycraft.contacts.responds", { person: personLabel(person), time: formatDuration(minutes * 60) }),
			...personLines(person)
		]
	}), { rolls: [roll], flags: { [FLAG]: { item: contact.uuid, person: index } } });
}

/**
 * What a consultant or specialist brings, in words (p460–461).
 * @param {object} person
 * @returns {string[]}
 */
function personLines(person) {
	const threatLevel = currentThreatLevel();
	const grade = caliberNumeral(PERSON_NPC_GRADE[person.grade] ?? 2);
	if (person.kind === "consultant") {
		return [t("spycraft.contacts.consultantLine", {
			skill: person.skill ? t(`spycraft.skills.${person.skill}`) : "—",
			bonus: signed(consultantBonus(person.grade, threatLevel)),
			grade
		})];
	}
	const levels = SPECIALIST_LEVELS[person.grade] ?? SPECIALIST_LEVELS.acquaintance;
	return [t("spycraft.contacts.specialistLine", { ability: person.ability || "—", level: threatLevel, grade, base: levels.base, expert: levels.expert })];
}

/**
 * Have a summoned consultant make his check, or a specialist use his
 * ability; either then withdraws (p461).
 * @param {Item} contact
 * @param {number} index
 * @returns {Promise<ChatMessage|null>}
 */
export async function directPerson(contact, index) {
	const actor = contact.parent;
	const person = contact.system.people[index];
	if (!actor || !person) return null;
	if (!person.summoned || person.withdrawn) return warn("spycraft.contacts.notHere", { person: personLabel(person) });
	const reason = t("spycraft.contacts.helping", { person: personLabel(person), contact: contact.name });
	let message;
	if (person.kind === "consultant") {
		if (!person.skill) return warn("spycraft.contacts.chooseSkill");
		message = await rollConsultant(actor, person, reason, Number(contact.getFlag(SYSTEM_ID, "hourlyFee")) || 0);
		if (!message) return null;
	} else {
		message = await postCard(actor, await renderCard("contact-card", { title: contact.name, lines: [reason, ...personLines(person)] }));
	}
	await updatePerson(contact, index, { withdrawn: true });
	return message;
}

/**
 * A consultant's one check (p461): the Threat Level + 8, 12, 16 or 20 by
 * grade, with no result cap. He's an NPC helping the agent, so the agent's
 * dice don't boost him and his threats stay threats.
 * @param {Actor} actor The agent he helps.
 * @param {object} person
 * @param {string} reason
 * @param {number} [hourlyFee=0] What each hour of his help costs (Connected's $100, p34; M138).
 * @returns {Promise<ChatMessage|null>}
 */
async function rollConsultant(actor, person, reason, hourlyFee = 0) {
	const skill = person.skill;
	const bonus = consultantBonus(person.grade, currentThreatLevel());
	const form = await formDialog("consultant", {
		reason,
		bonus: signed(bonus),
		checkOptions: checkChoices(skill)
	}, t("spycraft.check.title", { skill: t(`spycraft.skills.${skill}`) }), { icon: "fa-solid fa-address-book" });
	if (!form) return null;
	const { check: checkKey, attribute } = parseCheckChoice(form.check);
	const row = checkKey ? findCheck(skill, checkKey) : null;
	const { threat, error } = checkRanges({ baseError: row?.error ?? 1 });
	// A paid consultant's fee for the hours the check takes; one whose time varies is the GC's to price (p34; M138).
	const fee = hourlyFee ? consultantFee(row?.time, hourlyFee, CHECK_UNIT_SECONDS) ?? { hours: null, amount: null } : null;
	const roll = await new Roll("1d20").evaluate();
	return postCheckCard(actor, {
		actor: actor.uuid,
		skill,
		check: row?.key ?? null,
		attribute,
		focus: "",
		natural: roll.total,
		bonus,
		modifiers: [{ label: "consultant", value: bonus, applied: true }],
		cap: null,
		threat,
		error,
		dc: parseDc(form.dc),
		take: 0,
		mode: checkMode(row, "active"),
		untrained: false,
		boostable: false,
		threatCost: 1,
		noCritical: true,
		reason,
		...(fee ? { consultantFee: { ...fee, perHour: hourlyFee, paid: false } } : {})
	}, roll);
}

/**
 * A new mission (p146, p461): every contact may be called again, its people
 * come once more, and nobody is dodging anyone. GM only.
 */
export async function startMissionContacts() {
	await eachContact((system) => ({
		"system.people": system._source.people.map((person) => ({ ...person, summoned: false, withdrawn: false })),
		"system.dodging": 0,
		// A contact an Impending Doom holds stays out of play until the Subplot ends (p57; M139).
		"system.unavailable": system.unavailable === "subplot" ? "subplot" : ""
	}));
}

/**
 * The end of a scene (p146, p461): a contact out of reach for the scene is
 * back, and people summoned but not directed withdraw. GM only.
 */
export async function endSceneContacts() {
	await eachContact((system) => {
		const lingering = system._source.people.some((person) => person.summoned && !person.withdrawn);
		if (!lingering && system.unavailable !== "scene") return null;
		return {
			"system.people": system._source.people.map((person) => (person.summoned ? { ...person, withdrawn: true } : person)),
			"system.unavailable": system.unavailable === "scene" ? "" : system.unavailable
		};
	});
}

/**
 * Update every agent's contacts. GM only.
 * @param {(system: object) => object|null} change The update for one contact, or null to leave it.
 */
async function eachContact(change) {
	if (!game.user.isGM) return;
	await Promise.all(actorsInPlay({ allScenes: true, type: "agent" }).map((actor) => {
		const updates = actor.items.filter((item) => item.type === "contact")
			.map((item) => {
				const update = change(item.system);
				return update ? { _id: item.id, ...update } : null;
			})
			.filter(Boolean);
		return updates.length ? actor.updateEmbeddedDocuments("Item", updates) : null;
	}));
}

/**
 * The response card's button: the summoned person helps.
 * @param {ChatMessage} message
 * @param {HTMLElement} html
 */
function activateContactCard(message, html) {
	const call = flagState(message, FLAG);
	if (!call) return;
	const contact = fromUuidSync(call.item);
	const person = contact?.system?.people?.[call.person];
	if (!contact?.isOwner || !person?.summoned || person.withdrawn) return;
	const label = person.kind === "consultant" ? "spycraft.contacts.direct" : "spycraft.contacts.useAbility";
	appendControls(html, [{ action: "direct", label: t(label), icon: "fa-solid fa-handshake" }], "contactAction", () => directPerson(contact, call.person));
}

/**
 * Pay a consultant for his help (Connected's $100 an hour, p34; M138): the fee for the hours the check took, or what
 * the GC names when its time varies, cut by a Streetwise/Haggle check if the player made one (Table 2.46, p164–167).
 * Paid from the agent's ledger, once.
 * @param {ChatMessage} message
 * @param {object} state
 */
async function payConsultant(message, state) {
	const actor = fromUuidSync(state.actor ?? "");
	const fee = state.consultantFee;
	if (!actor || !fee || fee.paid) return warn("spycraft.check.gone");
	const form = await askFields({
		title: t("spycraft.contacts.fee.title"),
		icon: "fa-solid fa-money-bill",
		hint: fee.amount == null ? t("spycraft.contacts.fee.hintVaries", { fee: money(fee.perHour) })
			: t("spycraft.contacts.fee.hint", { fee: money(fee.perHour), hours: fee.hours, amount: money(fee.amount) }),
		fields: [
			{ name: "amount", label: t("spycraft.contacts.fee.amount"), value: fee.amount ?? fee.perHour, min: 0 },
			{ name: "mine", label: t("spycraft.contacts.fee.mine"), value: "" },
			{ name: "theirs", label: t("spycraft.contacts.fee.theirs"), value: "" }
		],
		ok: t("spycraft.contacts.fee.pay")
	});
	if (!form) return null;
	const amount = Math.max(0, Math.trunc(Number(form.amount)) || 0);
	const haggled = form.mine !== "" && form.theirs !== "";
	const price = haggled ? hagglePrice({ streetValue: amount, side: "buyer", result: Number(form.mine), opposed: Number(form.theirs) }).price : amount;
	if (!hasCash(actor, price)) return null;
	if (!(await recordCheckChange(message, { type: "consultantPaid", price }))) return warn("spycraft.check.changeRefused");
	await recordCash(actor, -price, t("spycraft.contacts.fee.reason"));
	return null;
}

/**
 * The fee line on a paid consultant's card.
 * @param {object} state
 * @returns {string[]}
 */
function feeNotes(state) {
	const fee = state?.consultantFee;
	if (!fee) return [];
	if (fee.paid) return [t("spycraft.contacts.fee.paidLine", { price: money(fee.price ?? 0) })];
	return [fee.amount == null ? t("spycraft.contacts.fee.owedVaries", { fee: money(fee.perHour) })
		: t("spycraft.contacts.fee.owed", { amount: money(fee.amount), hours: fee.hours })];
}

/** Called during init. */
export function registerContacts() {
	// Every contact may be called again each mission (p461).
	registerMissionStart(() => startMissionContacts(), { order: MISSION_START_ORDER.resets });
	// Contacts out of reach for the scene come back, and people summoned but not directed withdraw (p146, p461).
	registerSceneEnd(() => endSceneContacts(), { order: SCENE_END_ORDER.contacts });
	registerCardAction("consultantPaid", {
		icon: "fa-solid fa-money-bill",
		label: (state) => (state.consultantFee?.amount == null ? t("spycraft.contacts.fee.payAny") : t("spycraft.contacts.fee.payButton", { amount: money(state.consultantFee.amount) })),
		run: (message, state) => payConsultant(message, state)
	});
	registerCardNotes(feeNotes);
	registerCardAction("contact", {
		icon: "fa-solid fa-address-book",
		label: () => t("spycraft.contacts.settle"),
		run: (message) => settleContact(message, cardState(message))
	});
	Hooks.on("renderChatMessageHTML", activateContactCard);
}
