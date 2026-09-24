import { postCheckCard } from "../chat/check-card.js";
import { SKILLS } from "../config.js";
import { parseDc, signed, t, warn } from "../i18n.js";
import { assembleCheck, assembleKnowledgeCheck, automaticSynergy, canTake, checkMode } from "../rules/checks.js";
import { checksFor, findCheck } from "../rules/checks-table.js";
import { checkGearEffect } from "../rules/gear.js";
import { GROUP_ROLE_RULES } from "../rules/group-checks.js";
import { MODIFIER_TYPES, synergyBonus } from "../rules/modifiers.js";
import { templatePath } from "../system-id.js";
import { agentDice, spendAgentDice } from "./action-dice.js";

/**
 * Rolling a skill or Knowledge check for an agent: ask what the roll needs,
 * put the modifiers together, spend any Hail Mary dice, roll, and post the
 * check card.
 */

/** The choice meaning "no scripted check": the skill with one of its attributes (p90). */
const UNTYPED = "";

/** Focus choice for a focus skill check made without the right focus. */
const NO_FOCUS = "";

/**
 * @param {Actor} actor
 * @returns {Record<string, number>} Ranks in every skill, for synergy.
 */
const ranksBySkill = (actor) => Object.fromEntries(Object.entries(actor.system.skills).map(([key, skill]) => [key, skill.ranks]));

/**
 * Options for the synergy choice: every skill with enough ranks to lend a
 * bonus, those the check lists first.
 * @param {Actor} actor
 * @param {string} skill The skill being rolled, which can't lend itself synergy.
 * @param {string[]} listed
 */
function synergyOptions(actor, skill, listed) {
	const ranks = ranksBySkill(actor);
	return Object.keys(SKILLS)
		.filter((key) => key !== skill && synergyBonus(ranks[key]) > 0)
		.map((key) => ({ key, bonus: synergyBonus(ranks[key]), listed: listed.includes(key) }))
		.sort((a, b) => (b.listed - a.listed) || (b.bonus - a.bonus))
		.map(({ key, bonus, listed: isListed }) => ({
			value: key,
			label: `${t(`spycraft.skills.${key}`)} ${signed(bonus)}${isListed ? "" : ` (${t("spycraft.check.notListed")})`}`
		}));
}

/**
 * A skill's checks as choices, each with every attribute it may use, then an
 * untyped check with each of the skill's attributes (p90). Values are
 * "<prefix>check|attribute", with "" for the untyped check.
 * @param {string} skill
 * @param {string} [prefix=""] Put before each value, e.g. "stealth|" to name the skill too.
 * @returns {{value: string, label: string}[]}
 */
export function checkChoices(skill, prefix = "") {
	const option = (check, attribute) => ({
		value: `${prefix}${check}|${attribute}`,
		label: `${check ? t(`spycraft.checks.${check}`) : t("spycraft.check.untyped")} (${t(`spycraft.attributesAbbr.${attribute}`)})`
	});
	return [
		...checksFor(skill).flatMap((row) => row.attributes.map((attribute) => option(row.key, attribute))),
		...SKILLS[skill].attributes.map((attribute) => option(UNTYPED, attribute))
	];
}

/**
 * The modifiers a roll dialog asks for, each named type with its range (p98).
 * An unnamed modifier has no range.
 */
const MODIFIER_FIELDS = {
	discretionary: { type: "discretionary", label: "spycraft.check.types.discretionary" },
	gear: { type: "gear", label: "spycraft.check.types.gear" },
	morale: { type: "morale", label: "spycraft.check.types.morale" },
	extraSynergy: { type: "synergy", label: "spycraft.check.modifiers.extraSynergy", hint: "spycraft.check.extraSynergyHint" },
	unnamed: { label: "spycraft.check.modifiers.unnamed" }
};

/**
 * @param {string[]} names Keys of MODIFIER_FIELDS.
 * @returns {{name: string, label: string, hint?: string, range?: {min: number, max: number}}[]}
 */
const modifierFields = (names) => names.map((name) => {
	const { type, ...field } = MODIFIER_FIELDS[name];
	return { name, ...field, range: MODIFIER_TYPES[type] };
});

/**
 * Show a DialogV2 built from one of the templates in templates/dialogs, with
 * a button that rolls unless told otherwise.
 * @param {string} template
 * @param {object} context
 * @param {string} title
 * @param {object} [options]
 * @param {string} [options.label]  The OK button's label, "Roll" by default.
 * @param {string} [options.icon]   The window's icon.
 * @param {string} [options.okIcon] The OK button's icon, a d20 by default.
 * @returns {Promise<object|null>} The form's values, or null if closed.
 */
export async function formDialog(template, context, title, {
	label = t("spycraft.check.roll"), icon = "fa-solid fa-dice-d20", okIcon = "fa-solid fa-dice-d20"
} = {}) {
	const content = await foundry.applications.handlebars.renderTemplate(templatePath(`dialogs/${template}.hbs`), context);
	return foundry.applications.api.DialogV2.input({
		window: { title, icon },
		classes: ["spycraft", "spycraft-dialog"],
		position: { width: 460 },
		content,
		ok: { label, icon: okIcon },
		rejectClose: false
	});
}

/** @param {unknown} value @returns {number} */
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

/**
 * Roll the d20, or stand in for it when taking 10 or 20.
 * @param {0|10|20} take
 * @returns {Promise<{natural: number, roll: Roll|null}>}
 */
async function rollD20(take) {
	if (take) return { natural: take, roll: null };
	const roll = await new Roll("1d20").evaluate();
	return { natural: roll.total, roll };
}

/**
 * @param {Actor} actor
 * @returns {Record<string, string[]>} Focuses in every focus skill, for synergy limited to some.
 */
const focusesBySkill = (actor) => Object.fromEntries(Object.entries(actor.system.skills)
	.filter(([, skill]) => skill.focuses).map(([key, skill]) => [key, [...skill.focuses]]));

/**
 * The best synergy a check gets without the player choosing (p94).
 * @param {Actor} actor
 * @param {object|null} row
 * @returns {string|null}
 */
const autoSynergy = (actor, row) => automaticSynergy(row, ranksBySkill(actor), focusesBySkill(actor));

/** The dialog's gear choices: the agent's own gear, none, or a kit grade. */
const gearOptions = () => [
	{ value: "auto", label: t("spycraft.check.gearAuto") },
	{ value: "0", label: t("spycraft.check.gearNone") },
	{ value: "1", label: t("spycraft.check.gearHave") },
	...[2, 3].map((grade) => ({ value: String(grade), label: t("spycraft.check.gearKit", { grade }) }))
];

/**
 * What an agent's gear and armor do to a check: a kit's modifier and cap, or
 * the no-gear penalty (p103, p215); armor's check penalty on a check with the
 * ACP tag (p103), and a helmet's on one with the Vision tag (p235).
 * @param {Actor} actor
 * @param {object|null} row
 * @param {string} [gearChoice="auto"] The dialog's gear choice.
 * @returns {{gear: {fails: boolean, name: string}, choices: {kit: number, capBonus: number, armor: number}}}
 */
function gearChoices(actor, row, gearChoice = "auto") {
	const gear = checkGearEffect({ row, kits: actor.system.loadout?.kits ?? {}, choice: gearChoice });
	const tagged = (tag) => Boolean(row?.tags.includes(tag));
	const armor = (tagged("ACP") ? (actor.system.armorCheckPenalty ?? 0) : 0) + (tagged("VIS") ? (actor.system.visionPenalty ?? 0) : 0);
	return { gear, choices: { kit: gear.gear, capBonus: gear.cap, armor } };
}

/**
 * An agent's bonus with a check before rolling, with the usual choices: the
 * focus if they have one, the best listed synergy, and their own gear and
 * armor. Group checks use it to pick a team's roller (p93).
 * @param {Actor} actor
 * @param {string} skill
 * @param {string|null} checkKey
 * @param {string} attribute
 * @returns {{bonus: number, ranks: number}}
 */
export function previewCheck(actor, skill, checkKey, attribute) {
	const data = actor.system.skills[skill];
	const row = checkKey ? findCheck(skill, checkKey) : null;
	const { bonus } = assembleCheck({
		skill: { ...data, focusSkill: SKILLS[skill].focus },
		attributeMod: actor.system.attributes[attribute].mod,
		check: row ?? {},
		ranksBySkill: ranksBySkill(actor),
		choices: {
			mode: checkMode(row),
			hasFocus: (data.focuses?.size ?? 0) > 0,
			synergy: autoSynergy(actor, row),
			...gearChoices(actor, row).choices
		}
	});
	return { bonus, ranks: data.ranks };
}

/**
 * Ask for, then roll, one of an agent's skill checks.
 * @param {Actor} actor
 * @param {string} skill A key of SKILLS.
 * @param {object} [options]
 * @param {string} [options.check]     Preselect a check by key.
 * @param {string} [options.attribute] Preselect its attribute.
 * @param {number|null} [options.dc]   Fill in the DC.
 * @param {{message: string, role: string}} [options.group] The group check this roll belongs to.
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollSkillCheck(actor, skill, { check: preselect, attribute: preselectAttribute, dc: presetDc = null, group } = {}) {
	const config = SKILLS[skill];
	const data = actor.system.skills[skill];
	if (!config || !data) return null;
	const checks = checksFor(skill);
	// A group check's role may rule out taking 10 or 20, or force the mode (p93–94).
	const role = GROUP_ROLE_RULES[group?.role] ?? null;
	const noTake = Boolean(role?.opposed || role?.cooperative);
	const forceMode = role?.mode ?? null;

	// A group check may name no scripted check (""), which is the untyped choice.
	const preselected = preselect === UNTYPED ? null : (checks.find((row) => row.key === preselect) ?? checks[0]);
	const focuses = [...(data.focuses ?? [])];
	const dice = agentDice(actor);
	const firstAttribute = preselected?.attributes[0] ?? config.attributes[0];
	const choiceAttribute = [...(preselected?.attributes ?? config.attributes)].includes(preselectAttribute) ? preselectAttribute : firstAttribute;

	const form = await formDialog("check", {
		checkOptions: checkChoices(skill),
		checkChoice: `${preselected?.key ?? UNTYPED}|${choiceAttribute}`,
		dc: presetDc ?? "",
		noTake,
		forceMode,
		focusSkill: config.focus,
		focusOptions: [...focuses.map((focus) => ({ value: focus, label: focus })), { value: NO_FOCUS, label: t("spycraft.check.noFocus") }],
		focusChoice: focuses.includes(preselected?.focus) ? preselected.focus : (focuses[0] ?? NO_FOCUS),
		hasFortes: (data.fortes?.size ?? 0) > 0,
		modeOptions: { active: "spycraft.check.modes.active", secret: "spycraft.check.modes.secret", passive: "spycraft.check.modes.passive" },
		synergyOptions: [
			{ value: "auto", label: t("spycraft.check.synergyAuto") },
			{ value: "", label: t("spycraft.check.synergyNone") },
			...synergyOptions(actor, skill, preselected?.synergy ?? [])
		],
		gearOptions: gearOptions(),
		modifierFields: modifierFields(["discretionary", "gear", "morale", "extraSynergy", "unnamed"]),
		takeOptions: { 0: "spycraft.check.rollDie", 10: "spycraft.check.take10", 20: "spycraft.check.take20" },
		untrained: data.ranks === 0 || config.focus,
		dice: t("spycraft.check.diceLeft", { value: dice.value, die: dice.die })
	}, t("spycraft.check.title", { skill: t(`spycraft.skills.${skill}`) }));
	if (!form) return null;

	// The chosen check and attribute; an untyped check follows the player's mode choice.
	const [checkKey, attribute] = String(form.check).split("|");
	const row = checkKey ? findCheck(skill, checkKey) : null;
	const mode = forceMode ?? checkMode(row, form.mode);
	const synergy = form.synergy === "auto" ? autoSynergy(actor, row) : (form.synergy || null);
	const take = Number(form.take) || 0;
	const { gear, choices: gearModifiers } = gearChoices(actor, row, form.gearGrade);
	if (gear.fails) {
		warn("spycraft.check.gearFails", { gear: gear.name });
		return null;
	}
	const choices = {
		mode,
		// An empty choice may come back as "" or null.
		hasFocus: Boolean(form.focus),
		forte: Boolean(form.forte),
		synergy,
		discretionary: num(form.discretionary),
		gear: num(form.gear),
		...gearModifiers,
		morale: num(form.morale),
		extraSynergy: num(form.extraSynergy),
		unnamed: num(form.unnamed),
		multitasking: Boolean(form.multitasking),
		resolveRanks: actor.system.skills.resolve.ranks,
		hailMary: { untrained: Boolean(form.hailMaryUntrained), noCap: Boolean(form.hailMaryNoCap), active: Boolean(form.hailMaryActive) },
		take
	};
	const assembled = assembleCheck({
		skill: { ...data, focusSkill: config.focus },
		attributeMod: actor.system.attributes[attribute].mod,
		check: row ?? {},
		ranksBySkill: ranksBySkill(actor),
		choices
	});

	if (take) {
		const allowed = canTake({
			take,
			allowed: row ? row[`take${take}`] : true,
			error: assembled.error,
			tags: row?.tags ?? [],
			mode: assembled.mode,
			opposed: Boolean(role?.opposed),
			cooperative: Boolean(role?.cooperative)
		});
		if (!allowed.allowed) {
			warn(`spycraft.check.cantTake.${allowed.reason}`, { take });
			return null;
		}
		if (allowed.needsApproval) ui.notifications.info(t("spycraft.check.takeNeedsApproval", { take }));
	}
	if (!(await spendAgentDice(actor, assembled.hailMaryCost))) return null;

	const { natural, roll } = await rollD20(take);
	return postCheckCard(actor, {
		actor: actor.uuid,
		skill,
		check: row?.key ?? null,
		attribute,
		focus: config.focus ? (choices.hasFocus ? form.focus : t("spycraft.check.noFocus")) : "",
		...assembled,
		natural,
		take,
		dc: parseDc(form.dc),
		// An ability that doubles action dice rolls 2 per die spent, never more (p65).
		perDie: form.doubled ? 2 : 1,
		...(group ? { group } : {}),
		boosts: [],
		threatDice: 0,
		errorDice: 0
	}, roll);
}

/**
 * Ask for, then roll, an agent's Knowledge check (p101). It's passive, so it
 * goes to the GC blind.
 * @param {Actor} actor
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollKnowledgeCheck(actor) {
	const form = await formDialog("knowledge", {
		synergyOptions: [{ value: "", label: t("spycraft.check.synergyNone") }, ...synergyOptions(actor, null, [])],
		modifierFields: modifierFields(["discretionary", "unnamed"])
	}, t("spycraft.check.knowledge"));
	if (!form) return null;

	const synergy = form.synergy || null;
	const assembled = assembleKnowledgeCheck({
		careerLevel: actor.system.careerLevel,
		intMod: actor.system.attributes.int.mod,
		insight: actor.system.knowledgeInsight,
		synergyRanks: synergy ? actor.system.skills[synergy].ranks : 0,
		choices: { synergy, discretionary: num(form.discretionary), unnamed: num(form.unnamed) }
	});
	const { natural, roll } = await rollD20(0);
	return postCheckCard(actor, {
		actor: actor.uuid,
		knowledge: true,
		attribute: "int",
		...assembled,
		natural,
		take: 0,
		dc: parseDc(form.dc),
		boosts: [],
		threatDice: 0,
		errorDice: 0
	}, roll);
}
