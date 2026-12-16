import { findCheck } from "../rules/checks-table.js";
import { PROFESSION_POSE, professionPoseApplies, professionPoseModifier } from "../rules/skills.js";
import { t } from "../i18n.js";
import { activeCampaign } from "./campaign.js";
import { registerCheckDialogPart, registerCheckSituation, skillBonusWith, skillChecks } from "./check.js";
import { inDisguise } from "./falsify.js";

/**
 * M58's skill-check side rules that bring a check a bonus from the roll dialog: the Profession bonus in place of a
 * posing or spotting check's own (p148), and the character's surprise bonus on a check made to decide the surprise round
 * (p325). Each is a dialog part (the box, and its modifier for Table 7.1's odds) and a situation that reads the box.
 */

/**
 * The skills whose checks may be made to decide surprise: the team checks of Blend and Sneak (p325), an Ambush with
 * Tactics (p170), and the Notice or Search check that opposes one (p170, p209; F-304).
 */
export const SURPRISE_SKILLS = Object.freeze(["blend", "sneak", "tactics", "notice", "search"]);

/**
 * The Profession bonus in place of a check's own (p148): the best Profession bonus less the check's own with its
 * attribute, or 0 when the pose rule doesn't cover the check or the character hasn't the ranks.
 * @param {Actor} actor
 * @param {string} skill
 * @param {string|null} check
 * @param {string} attribute
 * @returns {number}
 */
export function professionPoseValue(actor, skill, check, attribute) {
	if (!check) return 0;
	return professionPoseModifier(skill, check, {
		professionRanks: actor.system.skills.profession?.ranks ?? 0, professionBonus: skillBonusWith(actor, "profession") ?? -Infinity,
		ownBonus: skillBonusWith(actor, skill, attribute) ?? -Infinity
	}) || 0;
}

/**
 * The character's surprise bonus (Clever, Vigilant, p20–23), or 0.
 * @param {Actor} actor
 * @returns {number}
 */
const surpriseBonus = (actor) => Math.max(0, Number(actor.system.surprise) || 0);

/** The roll dialog's Profession box, shown when a check it offers is a pose or a spot the character has the ranks for. */
const POSE_BOX = {
	applies: ({ actor, skill, checks }) => checks.some((row) => professionPoseApplies(skill, row.key, actor.system.skills.profession?.ranks ?? 0)),
	section: "dialogs/profession-pose.hbs",
	render(_root, { actor, skill, field, chosen }) {
		return {
			label: "profession",
			modifier: () => {
				if (!field("professionPose")?.checked) return 0;
				const { check, attribute } = chosen();
				return check && attribute && findCheck(skill, check) ? professionPoseValue(actor, skill, check, attribute) : 0;
			}
		};
	}
};

/** The roll dialog's surprise box on the checks that may decide surprise, with the character's bonus and paranoid's +4 named (p325, p410). */
const SURPRISE_BOX = {
	applies: ({ skill }) => SURPRISE_SKILLS.includes(skill),
	section: "dialogs/surprise-check.hbs",
	// Paranoid's +4 is for the hiding side's Blend and Sneak checks alone (PARANOID_SURPRISE_CHECKS).
	context: ({ actor, skill }) => ({ bonus: surpriseBonus(actor), paranoid: ["blend", "sneak"].includes(skill) && Boolean(activeCampaign().paranoid.surprise) }),
	// Paranoid's +4 is a campaign modifier the roll adds (checkCampaignModifiers), which the odds don't read.
	render: (_root, { actor, field }) => ({ label: "surprise", modifier: () => (field("surprise")?.checked ? surpriseBonus(actor) : 0) })
};

/** Called during init. */
export function registerCheckSideRules() {
	registerCheckDialogPart(POSE_BOX);
	// Posing as a profession, or spotting a pose, with the box ticked (p148): only in a disguise or cover identity, or
	// against someone in one (M141), and named on the card.
	for (const key of [...PROFESSION_POSE.pose, ...PROFESSION_POSE.spot]) {
		registerCheckSituation(key, (actor, context) => {
			const { form, skill, check, attribute } = context;
			if (!form?.professionPose) return null;
			if (!inDisguise(actor, key, context)) {
				ui.notifications.info(t(PROFESSION_POSE.pose.includes(key) ? "spycraft.check.professionPoseNotWearing" : "spycraft.check.professionPoseNotFacing"));
				return null;
			}
			const value = professionPoseValue(actor, skill, check, attribute);
			return value ? { modifiers: [{ label: "profession", value }], reason: t("spycraft.check.professionPoseLine") } : null;
		}, { everyRoll: true });
	}
	registerCheckDialogPart(SURPRISE_BOX);
	// A check made to decide surprise, typed or not, takes the character's surprise bonus (Clever, Vigilant, p20–23; p325).
	for (const skill of SURPRISE_SKILLS) {
		registerCheckSituation(skillChecks(skill), (actor, { form }) => (form?.surprise && surpriseBonus(actor)
			? { modifiers: [{ label: "surprise", value: surpriseBonus(actor) }] } : null), { everyRoll: true });
	}
}
