import { postNote } from "../chat/cards.js";
import { registerCardNotes } from "../chat/check-card.js";
import { GEAR_TYPES, SKILLS } from "../config.js";
import { signed, t } from "../i18n.js";
import { askAnswerer } from "../queries.js";
import { MISSION_SOURCES } from "../rules/gear.js";
import {
	HIDE_DIE_COST, MARK_SKILLS, SHOOTER_DETAILS, dossierGear, fingerprintsDc, hideable, markSkills, maySizeUp, shooterReading,
	skillReading, specialCharacter, withSizedUp
} from "../rules/sizing-up.js";
import { SYSTEM_ID } from "../system-id.js";
import { rollerDice, spendRollerDice } from "./action-dice.js";
import { refuse } from "./check-results.js";
import { askFields, chooseMany, defaultCheck, rollKnowledgeCheck } from "./check.js";
import { missionNow, registerActionPart } from "./feat-rules.js";
import { actorToken, shownName, targetedActor } from "./scene.js";
import { inLineOfSight } from "./senses.js";

/**
 * M101: sizing people up, the Foundry side (module/rules/sizing-up.js). An action rule's `sizeUp` names what it reads
 * of the character the user targets, and the answer is whispered to the user and the GC:
 * - "skills": Mark (p205) names 3 skills and tells the character's total bonus with each, for someone in sight.
 * - "shooter": Gunslinger's Eye (p184) tells their ranged attack bonus, Initiative bonus and Ranged Combat feats, once
 *   a mission for each character. Whoever answers for them may first spend 1 action die per detail to keep it hidden.
 * - "fingerprints": Digital Fingerprints (Mad Skillz, p39) rolls a Knowledge check at DC 10 + the character's total
 *   Computers bonus, which the dialog doesn't show. Its card says on a success what the Hacker learns.
 * - "gear": Current Dossier (Spookshow, p49) lists a special character's current mission gear.
 */

/** The query a sizer's client sends whoever answers for the target, who may hide details (p184). */
const HIDE_QUERY = `${SYSTEM_ID}.sizeUpHide`;

/** The flag on a Gunslinger's Eye holder that keeps whom they've sized up, and in which mission (p184). */
export const SIZED_UP_FLAG = "sizedUp";

/** How long whoever answers for the target has to decide, in ms. */
const HIDE_TIMEOUT = 2 * 60_000;

/**
 * Who sees what sizing up tells: the user who took the action, and the GC.
 * @returns {string[]} User ids.
 */
const sizerAndGc = () => [...new Set([game.user.id, ...game.users.filter((user) => user.isGM).map((user) => user.id)])];

/**
 * A character's total bonus with a skill, with each of its attributes (module/actions/check.js defaultCheck), as Mark
 * tells it.
 * @param {Actor} actor
 * @param {string} skill
 * @returns {{bonus: number, attribute?: string}[]}
 */
export function skillBonusOf(actor, skill) {
	if (!actor?.system?.skills?.[skill] || actor.system.skills[skill].available === false) return [];
	return skillReading(SKILLS[skill].attributes.map((attribute) => ({ attribute, bonus: defaultCheck(actor, skill, null, attribute).bonus })));
}

/**
 * The best of a character's total bonuses with a skill: Digital Fingerprints' DC reads it (p39).
 * @param {Actor} actor
 * @param {string} skill
 * @returns {number}
 */
export function bestSkillBonus(actor, skill) {
	const bonuses = skillBonusOf(actor, skill).map((entry) => entry.bonus);
	return bonuses.length ? Math.max(...bonuses) : 0;
}

/**
 * What Gunslinger's Eye reads of a character (p184): their ranged attack bonus (an agent's or an NPC's), their Initiative
 * bonus and how many Ranged Combat feats they hold.
 * @param {Actor} actor
 * @returns {{ranged: number, initiative: number, rangedFeats: number}}
 */
export function shooterNumbers(actor) {
	const system = actor.system ?? {};
	return {
		ranged: Number(system.attack?.ranged ?? system.attackBonus?.ranged) || 0,
		initiative: Number(system.initiative?.total) || 0,
		rangedFeats: actor.items.filter((item) => item.type === "feat" && item.system.tree === "rangedCombat").length
	};
}

/**
 * The character the user targets, other than the actor, or a warning.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Actor|false}
 */
function sizedUpTarget(actor, rule) {
	const target = targetedActor();
	if (!target || target === actor) return refuse("spycraft.sizingUp.noTarget", { action: rule.label || rule.text });
	return target;
}

/* -------------------------------------------- */
/*  Mark (p205)                                  */
/* -------------------------------------------- */

/**
 * Mark's target, in the holder's line of sight when both are on the canvas, and the 3 skills named. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {Promise<{target: Actor, skills: string[]}|false>}
 */
async function prepareSkills(actor, rule) {
	const target = sizedUpTarget(actor, rule);
	if (!target) return false;
	const [from, to] = [actorToken(actor), actorToken(target)];
	if (from && to && !inLineOfSight(from, to)) return refuse("spycraft.sizingUp.mark.notInSight", { name: shownName(target) });
	const keys = Object.keys(SKILLS);
	const options = [{ value: "", label: "—" }, ...keys.map((key) => ({ value: key, label: t(`spycraft.skills.${key}`) }))
		.sort((a, b) => a.label.localeCompare(b.label))];
	const form = await askFields({
		title: rule.label || rule.text, icon: "fa-solid fa-magnifying-glass",
		hint: t("spycraft.sizingUp.mark.hint", { name: shownName(target), count: MARK_SKILLS }),
		fields: Array.from({ length: MARK_SKILLS }, (_, index) => ({
			name: `skill${index}`, label: t("spycraft.sizingUp.mark.skill", { number: index + 1 }), options
		})),
		ok: t("spycraft.sizingUp.mark.ok")
	});
	if (!form) return false;
	const { skills, problem } = markSkills(Object.values(form), keys);
	if (problem) return refuse(`spycraft.sizingUp.mark.${problem}`, { count: MARK_SKILLS });
	return { target, skills };
}

/**
 * Whisper the bonuses.
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{target: Actor, skills: string[]}} state
 */
async function runSkills(actor, _rule, { target, skills }) {
	const lines = skills.map((skill) => {
		const reading = skillBonusOf(target, skill);
		const name = t(`spycraft.skills.${skill}`);
		if (!reading.length) return t("spycraft.sizingUp.mark.none", { skill: name });
		const bonuses = reading.map(({ attribute, bonus }) => (attribute
			? t("spycraft.sizingUp.mark.withAttribute", { bonus: signed(bonus), attribute: t(`spycraft.attributesAbbr.${attribute}`) })
			: signed(bonus))).join(", ");
		return t("spycraft.sizingUp.mark.line", { skill: name, bonuses });
	});
	await postNote(actor, t("spycraft.sizingUp.mark.read", { name: actor.name, target: shownName(target), lines: lines.join("; ") }),
		{ whisper: sizerAndGc() });
}

/* -------------------------------------------- */
/*  Gunslinger's Eye (p184)                      */
/* -------------------------------------------- */

/**
 * Gunslinger's Eye's target, if the holder hasn't sized them up this mission. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {{target: Actor}|false}
 */
function prepareShooter(actor, rule) {
	const target = sizedUpTarget(actor, rule);
	if (!target) return false;
	if (!maySizeUp(actor.getFlag(SYSTEM_ID, SIZED_UP_FLAG), missionNow(), target.uuid)) {
		return refuse("spycraft.sizingUp.shooter.again", { name: shownName(target) });
	}
	return { target };
}

/**
 * The answerer's side: offer the details to keep hidden, at 1 action die each, and spend the dice for those picked.
 * @param {{target: string, sizer: string}} data
 * @returns {Promise<string[]>} The details kept hidden.
 */
async function answerHide({ target: uuid, sizer }) {
	const target = fromUuidSync(uuid);
	if (!target) return [];
	const dice = rollerDice(target).value;
	if (dice < HIDE_DIE_COST) return [];
	const picked = await chooseMany({
		title: t("spycraft.sizingUp.shooter.hideTitle", { name: shownName(target) }), icon: "fa-solid fa-eye-slash",
		hint: t("spycraft.sizingUp.shooter.hideHint", { name: shownName(target), sizer, dice }),
		entries: SHOOTER_DETAILS.map((key) => ({ id: key, label: t(`spycraft.sizingUp.shooter.details.${key}`) })),
		ok: t("spycraft.sizingUp.shooter.hideOk")
	});
	const hidden = hideable([...(picked ?? [])], dice);
	if (!hidden.length) return [];
	return (await spendRollerDice(target, hidden.length * HIDE_DIE_COST)) === false ? [] : hidden;
}

/**
 * Size the target up: they may hide details first. Their answer is kept with the holder, for once a mission.
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{target: Actor}} state
 */
async function runShooter(actor, _rule, { target }) {
	const hidden = await askAnswerer(target, HIDE_QUERY, answerHide, { target: target.uuid, sizer: actor.name }, {
		timeout: HIDE_TIMEOUT, waiting: t("spycraft.sizingUp.shooter.waiting", { name: shownName(target) }), fallback: []
	});
	const kept = Array.isArray(hidden) ? hidden.filter((key) => SHOOTER_DETAILS.includes(key)) : [];
	await actor.setFlag(SYSTEM_ID, SIZED_UP_FLAG, withSizedUp(actor.getFlag(SYSTEM_ID, SIZED_UP_FLAG), missionNow(), target.uuid));
	const lines = shooterReading(shooterNumbers(target), kept).map(({ key, value }) => t("spycraft.sizingUp.shooter.line", {
		detail: t(`spycraft.sizingUp.shooter.details.${key}`),
		value: value === null ? t("spycraft.sizingUp.shooter.hidden") : key === "rangedFeats" ? String(value) : signed(value)
	}));
	await postNote(actor, t("spycraft.sizingUp.shooter.read", { name: actor.name, target: shownName(target), lines: lines.join("; ") }),
		{ whisper: sizerAndGc() });
}

/* -------------------------------------------- */
/*  Digital Fingerprints (p39)                   */
/* -------------------------------------------- */

/**
 * Digital Fingerprints' Knowledge check, at DC 10 + the targeted user's total Computers bonus. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {{target: Actor, dc: number, bonus: number}|false}
 */
function prepareFingerprints(actor, rule) {
	const target = sizedUpTarget(actor, rule);
	if (!target) return false;
	const bonus = bestSkillBonus(target, "computers");
	return { target, bonus, dc: fingerprintsDc(bonus) };
}

/**
 * Roll the check; its card says on a success what the Hacker learns (fingerprintNotes).
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{target: Actor, dc: number, bonus: number}} state
 */
async function runFingerprints(actor, _rule, { target, dc, bonus }) {
	await rollKnowledgeCheck(actor, {
		fixed: { dc, hint: t("spycraft.sizingUp.fingerprints.dc"), extra: { fingerprints: { name: shownName(target), bonus } } }
	});
}

/**
 * The card's line for Digital Fingerprints: on a success, the user's Computers bonus.
 * @param {object} state
 * @param {object} outcome
 * @returns {string[]}
 */
function fingerprintNotes(state, outcome) {
	const prints = state?.fingerprints;
	if (!prints || !outcome?.success) return [];
	return [t("spycraft.sizingUp.fingerprints.learned", { name: prints.name, bonus: signed(Number(prints.bonus) || 0) })];
}

/* -------------------------------------------- */
/*  Current Dossier (p49)                        */
/* -------------------------------------------- */

/**
 * Current Dossier's subject: a special character. Spends nothing.
 * @param {Actor} actor
 * @param {object} rule
 * @returns {{target: Actor}|false}
 */
function prepareGear(actor, rule) {
	const target = sizedUpTarget(actor, rule);
	if (!target) return false;
	const special = specialCharacter({ type: target.type, category: target.system?.category, promoted: target.system?.promoted,
		partner: target.system?.isPartner });
	if (!special) return refuse("spycraft.sizingUp.gear.notSpecial", { name: shownName(target) });
	return { target };
}

/**
 * Whisper the subject's mission gear.
 * @param {Actor} actor
 * @param {object} _rule
 * @param {{target: Actor}} state
 */
async function runGear(actor, _rule, { target }) {
	const items = target.items.filter((item) => GEAR_TYPES.includes(item.type))
		.map((item) => ({ name: item.name, source: item.system.pick?.source ?? "", quantity: item.system.quantity }));
	const gear = dossierGear(items, { agent: target.type === "agent", missionSources: MISSION_SOURCES });
	const list = gear.map(({ name, count }) => (count > 1 ? `${name} ×${count}` : name)).join(", ");
	await postNote(actor, t(gear.length ? "spycraft.sizingUp.gear.read" : "spycraft.sizingUp.gear.none", {
		name: actor.name, target: shownName(target), list
	}), { whisper: sizerAndGc() });
}

/* -------------------------------------------- */

/** What each `sizeUp` value does. */
const READINGS = {
	skills: { prepare: prepareSkills, run: runSkills },
	shooter: { prepare: prepareShooter, run: runShooter },
	fingerprints: { prepare: prepareFingerprints, run: runFingerprints },
	gear: { prepare: prepareGear, run: runGear }
};

/** Called during init. */
export function registerSizingUp() {
	CONFIG.queries[HIDE_QUERY] = answerHide;
	registerCardNotes(fingerprintNotes);
	registerActionPart({
		field: "sizeUp",
		applies: (rule) => Boolean(READINGS[rule.sizeUp]),
		posts: true,
		prepare: (actor, rule) => READINGS[rule.sizeUp].prepare(actor, rule),
		run: (actor, rule, state) => READINGS[rule.sizeUp].run(actor, rule, state)
	});
}
