import { postCheckCard } from "../chat/check-card.js";
import { SKILLS } from "../config.js";
import { parseDc, signed, t, warn } from "../i18n.js";
import { assembleCheck, assembleKnowledgeCheck, automaticSynergy, canTake, checkMode } from "../rules/checks.js";
import { checksFor, findCheck } from "../rules/checks-table.js";
import { COVER_LEVELS } from "../rules/combat.js";
import { checkConditions } from "../rules/conditions.js";
import { checkGearEffect } from "../rules/gear.js";
import { GROUP_ROLE_RULES } from "../rules/group-checks.js";
import { MODIFIER_TYPES, synergyBonus } from "../rules/modifiers.js";
import { ANIMAL_CHECKS } from "../rules/npc.js";
import { ALL_THUMBS_ERROR, ALL_THUMBS_TAGS } from "../rules/npc-qualities.js";
import { campaignCheck, campaignDc, campaignDcShift } from "../rules/campaign-qualities.js";
import { IMAGE_CHECKS, IMAGE_FACETS, imageCheck } from "../rules/organizations.js";
import { templatePath } from "../system-id.js";
import { rollerDice, spendRollerDice } from "./action-dice.js";
import { activeCampaign } from "./campaign.js";
import { dispositionFor, targetedNpc } from "./disposition.js";
import { organizationById, organizationOptions } from "./membership.js";

/**
 * Rolling a skill or Knowledge check for an agent or NPC: ask what the roll
 * needs, put the modifiers together, spend any Hail Mary dice, roll, and post
 * the check card. An NPC's skills come from its Competence and the skilled
 * quality (module/rules/npc.js), and its dice from the GC's pool.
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
 * @param {object} [options]
 * @param {string[]} [options.only] The only checks allowed, as for an animal (p447); no untyped check then.
 * @param {string} [options.extraAttribute] An attribute the skill doesn't list that a rule allows for an
 *   untyped check, such as a Dramatic Conflict's Twist (p369).
 * @returns {{value: string, label: string}[]}
 */
export function checkChoices(skill, prefix = "", { only, extraAttribute } = {}) {
	const option = (check, attribute) => ({
		value: `${prefix}${check}|${attribute}`,
		label: `${check ? t(`spycraft.checks.${check}`) : t("spycraft.check.untyped")} (${t(`spycraft.attributesAbbr.${attribute}`)})`
	});
	const rows = checksFor(skill).filter((row) => !only || only.includes(row.key));
	const untyped = [...new Set([...SKILLS[skill].attributes, ...(extraAttribute ? [extraAttribute] : [])])];
	return [
		...rows.flatMap((row) => row.attributes.map((attribute) => option(row.key, attribute))),
		...(only ? [] : untyped.map((attribute) => option(UNTYPED, attribute)))
	];
}

/**
 * What an NPC's qualities do to a check (p447–453): a bonus with the check
 * itself (fearless with Morale, strong-minded with Resist checks, an animal's
 * training with Morale), and all thumbs widening the error range of checks
 * that need a tool or hands. Nothing for an agent.
 * @param {Actor} actor
 * @param {object|null} row
 * @returns {{quality: number, errorIncrease: number}}
 */
function qualityChoices(actor, row) {
	if (actor.type !== "npc") return { quality: 0, errorIncrease: 0 };
	const clumsyHands = actor.system.allThumbs && (row?.tags ?? []).some((tag) => ALL_THUMBS_TAGS.includes(tag));
	return { quality: actor.system.checkBonuses?.[row?.key] ?? 0, errorIncrease: clumsyHands ? ALL_THUMBS_ERROR : 0 };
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
export const modifierFields = (names) => names.map((name) => {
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
 * @param {number} [options.width=460]
 * @returns {Promise<object|null>} The form's values, or null if closed.
 */
export async function formDialog(template, context, title, {
	label = t("spycraft.check.roll"), icon = "fa-solid fa-dice-d20", okIcon = "fa-solid fa-dice-d20", width = 460
} = {}) {
	const content = await foundry.applications.handlebars.renderTemplate(templatePath(`dialogs/${template}.hbs`), context);
	return foundry.applications.api.DialogV2.input({
		window: { title, icon },
		classes: ["spycraft", "spycraft-dialog"],
		position: { width },
		content,
		ok: { label, icon: okIcon },
		rejectClose: false
	});
}

/** @param {unknown} value @returns {number} A number typed into a dialog, or 0. */
export const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

/** @returns {{value: number, label: string}[]} Cover choices for a dialog, by quarters (p347). */
export const coverOptions = () => COVER_LEVELS.map((level, quarters) => ({ value: quarters, label: t(`spycraft.cover.${level}`) }));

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
	// An NPC's gear picks aren't items (p445), so it's taken to have what a check needs unless the GC says otherwise.
	const choice = gearChoice === "auto" && actor.type === "npc" ? "1" : gearChoice;
	const gear = checkGearEffect({ row, kits: actor.system.loadout?.kits ?? {}, choice });
	const tagged = (tag) => Boolean(row?.tags.includes(tag));
	const armor = (tagged("ACP") ? (actor.system.armorCheckPenalty ?? 0) : 0) + (tagged("VIS") ? (actor.system.visionPenalty ?? 0) : 0);
	return { gear, choices: { kit: gear.gear, capBonus: gear.cap, armor } };
}

/**
 * What the agent's conditions do to a check (p342–344).
 * @param {Actor} actor
 * @param {object|null} row
 * @param {string} attribute
 * @returns {{noTake: boolean, choices: {conditions: number, capPenalty: number, skillRule: string|null}}}
 */
function conditionChoices(actor, row, attribute) {
	const effect = checkConditions(actor.system.conditionEffects, { attribute, tags: row?.tags ?? [] });
	return { noTake: effect.noTake, choices: { conditions: effect.modifier, capPenalty: effect.cap, skillRule: effect.rule } };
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
			...gearChoices(actor, row).choices,
			...conditionChoices(actor, row, attribute).choices,
			...qualityChoices(actor, row)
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
 * @param {object} [options.conflict] The Dramatic Conflict this roll belongs to (module/actions/conflict.js):
 *   `{id, round, side, prompt}` to link it, plus the `modifier` and `error` increase the round gives it. A roll
 *   without a `prompt` is the round's opposed check.
 * @param {{modifier: number, error: number}} [options.organization] What building an organization's
 *   investment and value do to its Economy check (Table 2.39, p152).
 * @returns {Promise<ChatMessage|null>}
 */
export async function rollSkillCheck(actor, skill, {
	check: preselect, attribute: preselectAttribute, dc: presetDc = null, group, conflict, organization
} = {}) {
	const config = SKILLS[skill];
	const data = actor.system.skills[skill];
	if (!config || !data) return null;
	if (data.available === false) return warn("spycraft.npc.animalCantUse", { skill: t(`spycraft.skills.${skill}`) });
	// An animal makes only some checks (p447).
	const only = actor.system.animal ? ANIMAL_CHECKS : undefined;
	const checks = checksFor(skill).filter((row) => !only || only.includes(row.key));
	// A group check's role may rule out taking 10 or 20, or force the mode (p93–94). A conflict's round is an opposed check (p365).
	const role = GROUP_ROLE_RULES[group?.role] ?? (conflict && !conflict.prompt ? GROUP_ROLE_RULES.side : null);
	const noTake = Boolean(role?.opposed || role?.cooperative);
	const forceMode = role?.mode ?? null;

	// A group check may name no scripted check (""), which is the untyped choice.
	const preselected = preselect === UNTYPED ? null : (checks.find((row) => row.key === preselect) ?? checks[0]);
	// A conflict's Twist may name an attribute the skill doesn't list (p369).
	const extraAttribute = preselect === UNTYPED && preselectAttribute && !config.attributes.includes(preselectAttribute) ? preselectAttribute : undefined;
	const focuses = [...(data.focuses ?? [])];
	// Each forte by its focus and the part of it studied (p100).
	const fortes = [...(data.fortes ?? [])].map((forte, index) => ({
		value: String(index + 1),
		label: [forte.focus, forte.detail].filter(Boolean).join(": ")
	}));
	const dice = rollerDice(actor);
	const firstAttribute = preselected?.attributes[0] ?? config.attributes[0];
	const allowedAttributes = [...(preselected?.attributes ?? config.attributes), ...(extraAttribute ? [extraAttribute] : [])];
	const choiceAttribute = allowedAttributes.includes(preselectAttribute) ? preselectAttribute : firstAttribute;
	// A check an agent aims at a targeted NPC reads its disposition (p459); villains have none.
	const npc = actor.type === "agent" ? targetedNpc() : null;
	const target = npc && !npc.system.dispositionImmune
		? { name: npc.name, grade: t(`spycraft.disposition.grades.${npc.system.dispositionToward(actor.id)}`) }
		: null;
	const campaign = activeCampaign();
	const dcShift = campaignDcShift(campaign, { medicine: skill === "medicine" });
	// Canvass Area and Research checks aimed at an organization read its Image (Table 6.20, p394).
	const imageTarget = checks.some((row) => Object.hasOwn(IMAGE_CHECKS, row.key)) ? {
		organizationOptions: organizationOptions({ none: "spycraft.organization.noTarget" }),
		facetOptions: IMAGE_FACETS.map((facet) => ({ value: facet, label: t(`spycraft.organization.facets.${facet}`) }))
	} : null;

	const form = await formDialog("check", {
		target,
		imageTarget,
		campaignDc: !dcShift.change ? ""
			: dcShift.minimum === null ? t("spycraft.campaign.dcShift", { change: signed(dcShift.change) })
				: t("spycraft.campaign.dcShiftFloor", { change: signed(dcShift.change), minimum: dcShift.minimum }),
		checkOptions: checkChoices(skill, "", { only, extraAttribute }),
		checkChoice: `${preselected?.key ?? UNTYPED}|${choiceAttribute}`,
		dc: presetDc ?? "",
		noTake,
		forceMode,
		focusSkill: config.focus,
		focusOptions: [...focuses.map((focus) => ({ value: focus, label: focus })), { value: NO_FOCUS, label: t("spycraft.check.noFocus") }],
		focusChoice: focuses.includes(preselected?.focus) ? preselected.focus : (focuses[0] ?? NO_FOCUS),
		// Only one forte counts on a check (p100).
		forteOptions: fortes.length ? [{ value: "", label: t("spycraft.check.noForte") }, ...fortes] : null,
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
	const conditions = conditionChoices(actor, row, attribute);
	if (take && conditions.noTake) {
		warn("spycraft.check.cantTake.shaken", { take });
		return null;
	}
	const quality = qualityChoices(actor, row);
	// Campaign qualities (p408–410) and the target's disposition (p459).
	const scores = Object.fromEntries(Object.entries(actor.system.attributes).map(([key, value]) => [key, value.value]));
	const fromCampaign = campaignCheck(campaign, { skill, attribute, scores });
	const disposition = form.useDisposition ? dispositionFor(actor, npc, skill, row?.key ?? null) : null;
	const targeted = organizationById(form.targetOrganization);
	const image = targeted ? imageCheck(targeted.system.image, form.targetFacet, row?.key ?? null) : null;
	let dc = parseDc(form.dc);
	if (image?.dc && dc === null) ui.notifications.info(t("spycraft.organization.imageDcLater", { change: signed(image.dc) }));
	else if (image && dc !== null) dc += image.dc;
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
		take,
		...conditions.choices,
		...quality,
		// A conflict's Strategy and situation (p365–390).
		conflict: conflict?.modifier ?? 0,
		disposition: disposition?.modifier ?? 0,
		threatIncrease: disposition?.threat ?? 0,
		organization: organization?.modifier ?? 0,
		errorIncrease: quality.errorIncrease + (conflict?.error ?? 0) + (disposition?.error ?? 0) + fromCampaign.errorIncrease
			+ (organization?.error ?? 0) + (image?.error ?? 0),
		campaign: fromCampaign.choices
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
			cooperative: Boolean(role?.cooperative),
			noTake10: fromCampaign.noTake10
		});
		if (!allowed.allowed) {
			warn(`spycraft.check.cantTake.${allowed.reason}`, { take });
			return null;
		}
		if (allowed.needsApproval) ui.notifications.info(t("spycraft.check.takeNeedsApproval", { take }));
	}
	// A Hail Mary's dice pay any shaken surcharge too (p65, p344).
	const hailMaryCost = assembled.hailMaryCost ? await spendRollerDice(actor, assembled.hailMaryCost) : 0;
	if (hailMaryCost === false) return null;

	const { natural, roll } = await rollD20(take);
	return postCheckCard(actor, {
		actor: actor.uuid,
		skill,
		check: row?.key ?? null,
		attribute,
		focus: config.focus ? (choices.hasFocus ? form.focus : t("spycraft.check.noFocus")) : "",
		...assembled,
		hailMaryCost,
		natural,
		take,
		// Cakewalk and comedy of errors move every DC, and bulletproof and gritty Medicine's too (p408–409).
		dc: campaignDc(dc, campaign, { medicine: skill === "medicine" }),
		// Common and rare spectacle move the Triumph (p408, p410), and comedy of errors caps the dice on an error (p408).
		triumphAt: fromCampaign.triumphAt,
		errorLimit: fromCampaign.errorLimit,
		// An ability that doubles action dice rolls 2 per die spent, never more (p65).
		perDie: form.doubled ? 2 : 1,
		// A standard NPC's threats stay threats unless it's a prodigy (p450, p454).
		noCritical: actor.type === "npc" && !actor.system.special && !actor.system.prodigy,
		...(group ? { group } : {}),
		...(conflict ? { conflict: { id: conflict.id, round: conflict.round, side: conflict.side, prompt: conflict.prompt ?? null } } : {})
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
		dc: parseDc(form.dc)
	}, roll);
}
